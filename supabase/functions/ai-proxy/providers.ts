type ReadEnv = (name: string) => string | undefined
type Provider = { url: string; key?: string; model: string }

function gateway(base: string | undefined, key: string | undefined, model: string): Provider | undefined {
  if (!base || !key) return
  try {
    const endpoint = new URL(base)
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password
      || endpoint.search || endpoint.hash) return
    const path = endpoint.pathname.replace(/\/+$/, '')
    endpoint.pathname = path.endsWith('/v1') ? path + '/chat/completions' : path + '/v1/chat/completions'
    return { url: endpoint.href, key, model }
  } catch {
    return
  }
}

export function providers(env: ReadEnv): Provider[] {
  const chain: Provider[] = []
  const free = gateway(env('FREELLMAPI_BASE_URL'), env('FREELLMAPI_API_KEY'), env('FREELLMAPI_MODEL') || 'auto')
  const omni = gateway(env('OMNIROUTE_BASE_URL'), env('OMNIROUTE_API_KEY'), env('OMNIROUTE_MODEL') || 'auto')
  if (free) chain.push(free)
  if (omni) chain.push(omni)
  const gemini = env('GEMINI_API_KEY')
  const groq = env('GROQ_API_KEY')
  const openrouter = env('OPENROUTER_API_KEY')

  if (gemini) chain.push({
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    key: gemini,
    model: 'gemini-2.5-flash-lite',
  })
  if (groq) chain.push({
    url: 'https://api.groq.com/openai/v1/chat/completions',
    key: groq,
    model: 'llama-3.1-8b-instant',
  })
  if (openrouter) chain.push({
    url: 'https://openrouter.ai/api/v1/chat/completions',
    key: openrouter,
    model: 'google/gemma-3-27b-it:free',
  })

  return chain
}

export async function generate(prompt: string, chain: Provider[], send = fetch): Promise<string | null> {
  const deadline = Date.now() + 22500
  for (const provider of chain) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    try {
      const response = await send(provider.url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(Math.min(4500, remaining)),
        headers: {
          'Content-Type': 'application/json',
          ...(provider.key ? { Authorization: 'Bearer ' + provider.key } : {}),
        },
        body: JSON.stringify({
          model: provider.model,
          messages: [
            { role: 'system', content: 'Ajude a organizar estudos para concursos. Responda em português do Brasil.' },
            { role: 'user', content: prompt },
          ],
          max_tokens: 500,
        }),
      })
      if (!response.ok) continue
      const data = await response.json()
      const answer = data.choices?.[0]?.message?.content
      if (typeof answer === 'string' && answer.trim()) return answer.trim()
    } catch {
      // Try the next configured provider without logging the request or its credentials.
    }
  }
  return null
}
