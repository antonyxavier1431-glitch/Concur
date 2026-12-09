import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/build/pdf.min.mjs'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export async function importPdf({ client, file, userId, subject, title, status }) {
  if (!file || file.size === 0 || file.size > 20 * 1024 * 1024) throw new Error('Escolha um PDF de até 20 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('O arquivo escolhido não parece ser um PDF.')
  const loader = getDocument({
    data: bytes.slice(),
    cMapUrl: import.meta.env.BASE_URL + 'pdf-assets/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: import.meta.env.BASE_URL + 'pdf-assets/standard_fonts/',
    wasmUrl: import.meta.env.BASE_URL + 'pdf-assets/wasm/',
    isEvalSupported: false,
  })
  const id = crypto.randomUUID()
  const storagePath = userId + '/' + id + '.pdf'
  const storage = client.storage.from('materiais')
  const pages = []
  try {
    status.textContent = 'Lendo PDF…'
    const pdf = await loader.promise
    const maxPages = Math.min(pdf.numPages, 300)
    for (let page = 1; page <= maxPages; page++) {
      status.textContent = `Lendo página ${page} de ${maxPages}…`
      const source = await pdf.getPage(page)
      const text = await source.getTextContent()
      const content = text.items.map(row => row.str ?? '').join(' ').trim().slice(0, 20000)
      if (content) pages.push({ material_id: id, page, content })
    }
    status.textContent = 'Salvando na biblioteca privada…'
    const upload = await storage.upload(storagePath, file, { contentType: 'application/pdf', upsert: false })
    if (upload.error) throw new Error('Não foi possível guardar o PDF. Confira a conexão e tente novamente.')
    const record = await client.from('materials').insert({
      id, name: title, storage_path: storagePath, mime_type: 'application/pdf',
      size_bytes: file.size, catalog_path: subject ? [subject] : [],
    })
    if (record.error) {
      await storage.remove([storagePath])
      throw new Error('Não foi possível adicionar o PDF à biblioteca.')
    }
    let indexed = 0
    for (let offset = 0; offset < pages.length; offset += 15) {
      const result = await client.from('material_chunks').insert(pages.slice(offset, offset + 15))
      if (result.error) break
      indexed += Math.min(15, pages.length - offset)
    }
    if (indexed !== pages.length) return `PDF salvo. Busca disponível em ${indexed} páginas; parte do texto não foi indexada.`
    if (!indexed) return 'PDF salvo. Ele não possui texto extraível para a busca.'
    return `PDF salvo e busca habilitada em ${indexed} páginas${pdf.numPages > maxPages ? ' (primeiras 300 páginas processadas)' : ''}.`
  } catch (error) {
    if (['PasswordException','InvalidPDFException'].includes(error.name)) throw new Error('Não foi possível ler o arquivo. Envie um PDF válido e sem senha.')
    throw error
  } finally { await loader.destroy().catch(() => {}) }
}
