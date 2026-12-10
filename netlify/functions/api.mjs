import { createClient } from '@supabase/supabase-js'

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const isUuid = value => typeof value === 'string' && uuid.test(value)
const reply = (data, status = 200) => Response.json(data, {
  status,
  headers: { 'Cache-Control': 'no-store' },
})

function publicKey(key) {
  if (!key) return false
  if (key.startsWith('sb_publishable_')) return true
  try {
    return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon'
  } catch {
    return false
  }
}

async function assistantRequest(url, key, token, prompt) {
  try {
    const response = await fetch(new URL('/functions/v1/ai-proxy', url), {
      method: prompt === undefined ? 'GET' : 'POST',
      headers: { Authorization: token, apikey: key, 'Content-Type': 'application/json' },
      ...(prompt === undefined ? {} : { body: JSON.stringify({ prompt }) }),
      signal: AbortSignal.timeout(prompt === undefined ? 2500 : 26000),
    })
    if (response.status === 404 || response.status === 502) return { configured: false }
    if (!response.ok) throw new Error('Edge Function unavailable')
    return await response.json()
  } catch {
    if (prompt === undefined) return { configured: false }
    throw new Error('Edge Function unavailable')
  }
}

export default async function api(request) {
  const token = request.headers.get('authorization')
  const params = new URL(request.url).searchParams
  const configRequest = request.method === 'GET' && params.has('config')
  if (!configRequest && !token?.startsWith('Bearer ')) {
    return reply({ error: 'Entre na sua conta.' }, 401)
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
    || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !publicKey(key)) return reply({ error: 'Supabase indisponível.' }, 503)
  if (configRequest) return reply({ url, key })
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: token } },
  })

  try {
    const auth = await supabase.auth.getUser(token.slice(7))
    if (auth.error || !auth.data.user) {
      const upstream = !auth.error?.status || auth.error.status >= 500
      return upstream
        ? reply({ error: 'Autenticação temporariamente indisponível.' }, 503)
        : reply({ error: 'Sessão expirada ou inválida.' }, 401)
    }

    if (!auth.data.user.email_confirmed_at) {
      return reply({ error: 'Confirme seu e-mail para acessar o Concur.' }, 403)
    }

    if (request.method === 'GET') {
      if (params.has('assistant')) return reply(await assistantRequest(url, key, token))
      if (params.has('catalog')) {
        const kind = params.get('catalog')
        const pageText = params.get('page') ?? '0'
        const term = (params.get('q') ?? '').trim()
        const subject = (params.get('subject') ?? '').trim()
        const page = Number(pageText)
        if (!['pdf', 'video', 'all'].includes(kind) || !/^\d+$/.test(pageText)
          || !Number.isSafeInteger(page) || page > 10000 || term.length > 240 || subject.length > 160) {
          return reply({ error: 'Confira os filtros do catálogo.' }, 400)
        }
        const { data, error } = await supabase.rpc('concur_catalog', {
          file_kind: kind, search_term: term, selected_subject: subject, page_number: page,
        })
        if (error) return reply({ error: 'Não foi possível carregar o catálogo. Tente novamente.' }, 503)
        return reply(data)
      }
      const queries = {
        sharedLibrary: supabase.rpc('concur_has_access'),
        latestBookmark: supabase.from('study_bookmarks')
          .select('material_id,position,materials(id,name,storage_path,mime_type,drive_file_id,catalog_path)')
          .order('updated_at', { ascending: false }).limit(1).maybeSingle(),
        profile: supabase.from('profiles').select('name').eq('id', auth.data.user.id).maybeSingle(),
        contests: supabase.from('contests').select('id,title,role,organizer,exam_at,duration_minutes,details').order('title'),
        subjects: supabase.from('contest_subjects').select('id,contest_id,name,question_count,point_weight').order('name'),
        enrollments: supabase.from('user_contests').select('contest_id'),
        agenda: supabase.from('agenda_items').select('id,day,title,details,template_key,agenda_progress(done)').order('day'),
        sessions: supabase.from('study_sessions').select('category,started_at,ended_at').order('started_at', { ascending: false }),
        tasks: supabase.from('tasks').select('id,title,done').order('created_at', { ascending: false }),
      }
      const entries = await Promise.all(Object.entries(queries).map(async ([name, query]) => {
        const { data, error } = await query
        if (error) throw error
        return [name, data]
      }))
      const result = Object.fromEntries(entries)
      if (result.latestBookmark) {
        const { materials, ...bookmark } = result.latestBookmark
        result.latestBookmark = { ...bookmark, material: materials }
      }
      result.agenda = result.agenda.map(({ agenda_progress, template_key, ...item }) => ({
        ...item,
        title: template_key ? item.title.replace(' e discursiva', '') : item.title,
        done: agenda_progress?.[0]?.done ?? false,
      }))
      return reply({ ...result, materials: [] })
    }

    if (request.method !== 'POST') return reply({ error: 'Método indisponível.' }, 405)
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return reply({ error: 'Dados inválidos.' }, 400)
    const { action, id, contest, done, minutes } = body
    if (action === 'assistant') {
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
      if (!prompt || prompt.length > 2000) return reply({ error: 'Escreva uma pergunta de até 2.000 caracteres.' }, 400)
      try {
        return reply(await assistantRequest(url, key, token, prompt))
      } catch {
        return reply({ error: 'O assistente está temporariamente indisponível.' }, 503)
      }
    }
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const category = typeof body.category === 'string' ? body.category.trim() : ''
    const details = typeof body.details === 'string' ? body.details.trim() : ''
    let query
    if (action === 'contest-create' && title && title.length <= 150
      && typeof body.role === 'string' && body.role.trim() && body.role.length <= 150) {
      query = supabase.from('contests').insert({ title, role: body.role.trim() })
    } else if (action === 'enroll' && isUuid(contest)) {
      query = supabase.from('user_contests').insert({ contest_id: contest })
    } else if (action === 'study' && isUuid(contest) && category && category.length <= 100
      && Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440) {
      const ended = Date.now()
      query = supabase.from('study_sessions').insert({
        contest_id: contest, category, started_at: new Date(ended - minutes * 60000).toISOString(),
        ended_at: new Date(ended).toISOString(),
      })
    } else if (action === 'task-create' && title && title.length <= 150) {
      query = supabase.from('tasks').insert({ title })
    } else if (action === 'agenda-create' && title && title.length <= 150 && details.length <= 1000
      && typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day)) {
      query = supabase.from('agenda_items').insert({ title, day: body.day, details: details || null })
    } else if (action === 'material-create' && title && title.length <= 180
      && ['application/pdf', 'video/mp4'].includes(body.mime)
      && typeof body.driveId === 'string' && /^[A-Za-z0-9_-]{10,150}$/.test(body.driveId)
      && Array.isArray(body.catalogPath) && body.catalogPath.length <= 2
      && body.catalogPath.every(part => typeof part === 'string' && part.trim() && part.length <= 160)) {
      query = supabase.from('materials').insert({
        name: title,
        drive_file_id: body.driveId,
        mime_type: body.mime,
        storage_path: '',
        catalog_path: body.catalogPath.map(part => part.trim()),
      })
    } else if (action === 'agenda' && isUuid(id) && typeof done === 'boolean') {
      query = supabase.from('agenda_progress').upsert({
        agenda_id: id, user_id: auth.data.user.id, done,
      }, { onConflict: 'agenda_id,user_id' }).select('agenda_id').maybeSingle()
    } else if (action === 'task' && isUuid(id) && typeof done === 'boolean') {
      query = supabase.from('tasks').update({ done }).eq('id', id).select('id').maybeSingle()
    } else {
      return reply({ error: 'Confira os dados informados.' }, 400)
    }
    const { data, error } = await query
    if (error) throw error
    if ((action === 'agenda' || action === 'task') && !data) {
      return reply({ error: 'Item não encontrado.' }, 404)
    }
    return reply({ ok: true })
  } catch (error) {
    if (error.message === 'Limite do plano atingido') return reply({ error: error.message }, 409)
    if (error.code === '23505') return reply({ error: 'Este item já existe.' }, 409)
    if (error.code === '23503') return reply({ error: 'Item não encontrado.' }, 404)
    if (error.code === '22008') return reply({ error: 'Confira a data informada.' }, 400)
    return reply({ error: 'Não foi possível acessar os dados do Concur.' }, 502)
  }
}
