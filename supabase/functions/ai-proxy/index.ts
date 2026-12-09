import { generate, providers } from './providers.ts'

const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

Deno.serve(async request => {
  const token = request.headers.get('Authorization')
  if (!token?.startsWith('Bearer ')) return json({ error: 'Autenticação necessária.' }, 401)
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Método indisponível.' }, 405)

  const project = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  if (!project || !anon) return json({ error: 'Autenticação indisponível.' }, 503)
  let user
  try {
    user = await fetch(new URL('/auth/v1/user', project), {
      headers: { Authorization: token, apikey: anon },
      signal: AbortSignal.timeout(4000),
    })
  } catch {
    return json({ error: 'Autenticação indisponível.' }, 503)
  }
  if (!user.ok) return json({ error: 'Sessão inválida.' }, user.status >= 500 ? 503 : 401)

  const chain = providers(name => Deno.env.get(name))
  const configured = chain.length > 0
  if (request.method === 'GET' || !configured) return json({ configured })

  const body = await request.json().catch(() => null)
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt || prompt.length > 2000) return json({ error: 'Escreva uma pergunta de até 2.000 caracteres.' }, 400)
  const answer = await generate(prompt, chain)
  if (answer === null) return json({ error: 'Os provedores de IA estão indisponíveis no momento.' }, 503)
  return json({ configured: true, answer })
})
