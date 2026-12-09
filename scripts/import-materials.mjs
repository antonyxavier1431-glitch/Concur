import { createHash } from 'node:crypto'
import { open, readdir, readFile, stat } from 'node:fs/promises'
import { basename, join, relative, resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const count = Number(process.env.CONCUR_EXPECTED_PDF_COUNT ?? 138)
const dir = process.env.CONCUR_PDF_DIR
const contest = process.env.CONCUR_CONTEST_ID
const dryRun = process.argv.includes('--dry-run')
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

async function pdfs(root) {
  const paths = []
  const entries = await readdir(root, { withFileTypes: true })
  for (const entry of entries) {
    const path = join(root, entry.name)
    if (entry.isDirectory()) paths.push(...await pdfs(path))
    if (entry.isFile() && /\.pdf$/i.test(entry.name)) paths.push(path)
  }
  return paths
}

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function materialId(contestId, storagePath) {
  const hex = sha256(contestId + '\0' + storagePath)
  const variant = ((parseInt(hex[16], 16) & 3) | 8).toString(16)
  return [hex.slice(0, 8), hex.slice(8, 12), '8' + hex.slice(13, 16),
    variant + hex.slice(17, 20), hex.slice(20, 32)].join('-')
}

async function run() {
  if (!dir) throw new Error('Defina CONCUR_PDF_DIR com o diretório dos PDFs disponíveis.')
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error('CONCUR_EXPECTED_PDF_COUNT deve ser um número inteiro positivo.')
  }
  const root = resolve(dir)
  const files = (await pdfs(root)).sort()
  if (files.length !== count) {
    throw new Error(`Foram encontrados ${files.length} PDFs. A quantidade esperada é ${count}.`)
  }

  for (let index = 0; index < files.length; index++) {
    const file = await open(files[index], 'r')
    const header = Buffer.alloc(5)
    try {
      await file.read(header, 0, header.length, 0)
      if (header.toString() !== '%PDF-') throw new Error(`O arquivo ${index + 1} não tem assinatura PDF.`)
    } finally {
      await file.close()
    }
  }
  console.log(`${count} arquivos PDF encontrados e conferidos.`)
  if (dryRun) return

  if (!contest || !uuid.test(contest)) throw new Error('Defina CONCUR_CONTEST_ID com o UUID do concurso.')
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Vincule SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY ao ambiente.')

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: target, error: targetError } = await supabase.from('contests').select('id')
    .eq('id', contest).maybeSingle()
  if (targetError || !target) throw new Error('Não foi possível confirmar o concurso de destino.')
  const { data: bucket, error: bucketError } = await supabase.storage.getBucket('materiais')
  if (bucketError || !bucket || bucket.public) throw new Error('O bucket materiais precisa existir e ser privado.')

  if (bucket.file_size_limit) {
    for (const filename of files) {
      if ((await stat(filename)).size > Number(bucket.file_size_limit)) {
        throw new Error('Há PDFs acima do limite de tamanho configurado no bucket.')
      }
    }
  }

  const storage = supabase.storage.from('materiais')
  for (const [index, filename] of files.entries()) {
    const bytes = await readFile(filename)
    const fileHash = sha256(bytes)
    const pathHash = sha256(relative(root, filename))
    const storagePath = `catalog/${contest}/${pathHash}-${fileHash}.pdf`
    const { error: uploadError } = await storage.upload(storagePath, bytes, {
      contentType: 'application/pdf',
      upsert: false,
    })
    if (uploadError) {
      const { data: existing, error } = await storage.download(storagePath)
      if (error || sha256(Buffer.from(await existing.arrayBuffer())) !== fileHash) {
        throw new Error(`Falha no upload ou na conferência do PDF ${index + 1} de ${count}.`)
      }
    }
    const { error: metadataError } = await supabase.from('materials').upsert({
      id: materialId(contest, storagePath),
      user_id: null,
      contest_id: contest,
      name: basename(filename),
      storage_path: storagePath,
      size_bytes: bytes.length,
      mime_type: 'application/pdf',
    }, { onConflict: 'id' })
    if (metadataError) throw new Error(`Falha ao registrar o PDF ${index + 1} de ${count}. A importação pode ser retomada.`)
    console.log(`PDF ${index + 1} de ${count} registrado.`)
  }
}

run().catch(error => {
  console.error(error.message?.startsWith('ENOENT') ? 'Diretório de PDFs indisponível.' : error.message)
  process.exitCode = 1
})
