import { createClient } from '@supabase/supabase-js'
import '@fontsource-variable/manrope'
import '@fontsource-variable/fraunces'
import brandMark from './concur-mark.svg'
import studyPages from './study-pages.svg'
import './style.css'

const app = document.querySelector('#app')
let supabase
const sections = ['Visão geral', 'Concursos', 'Agenda', 'Materiais', 'Vídeos', 'Comunidade', 'Tarefas', 'Assistente']
const sectionIcons = [
  '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  '<path d="M5 21h14M12 16v5M7 3h10v6a5 5 0 0 1-10 0ZM7 5H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4"/>',
  '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h3m3 0h2"/>',
  '<path d="M4 19V4h12v15M4 19a2 2 0 0 1 2-2h10m-12 2a2 2 0 0 0 2 2h14V6m-12 2h5m-5 4h5"/>',
  '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3Z"/>',
  '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',
  '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M9 5V3h6v2M8 13l3 3 5-6"/>',
  '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9ZM19 15v6m-3-3h6"/>',
]
const playIcon = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 5.7a.7.7 0 0 1 1.1-.6l10 6.3a.7.7 0 0 1 0 1.2l-10 6.3a.7.7 0 0 1-1.1-.6z"/></svg>'
const number = new Intl.NumberFormat('pt-BR')
const calendar = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeZone: 'UTC' })
let session
let section = sections[0]
let data
let loading = true
let message = ''
let isError = false
let signingUp = false
let pending = false
let assistantAnswer = ''
let assistantStatus
let closeReader

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

function status() {
  return '<p class="notice' + (isError ? ' error' : '') + '" role="' +
    (isError ? 'alert' : 'status') + '">' + escape(message) + '</p>'
}

function empty(text) {
  return '<p class="empty">' + escape(text) + '</p>'
}

function options(rows, name = 'title') {
  return rows.map(row => `<option value="${escape(row.id)}">${escape(row[name])}</option>`).join('')
}

function formatDate(day) {
  return calendar.format(new Date(day))
}

function brand() {
  return `<a class="brand" href="./"><img src="${brandMark}" alt="" width="40" height="40">Concur</a>`
}

function guest() {
  return `<div class="signin">
    <section class="intro">
      ${brand()}
      <div class="intro-copy">
        <h1>Organize seus estudos para concursos</h1>
        <p>Planeje a semana, reúna seus materiais e acompanhe seu progresso até o dia da prova.</p>
      </div>
      <img class="study-pages" src="${studyPages}" alt="" width="530" height="338">
    </section>
    <section class="access">
      <div class="access-inner">
        <h2>${signingUp ? 'Crie sua conta' : 'Entre na sua conta'}</h2>
        ${status()}
        ${supabase ? `<form data-action="auth">
          ${signingUp ? '<label>Nome<input name="name" autocomplete="name" required></label>' : ''}
          <label>E-mail<input name="email" type="email" autocomplete="email" required></label>
          <label>Senha<input name="password" type="password" minlength="6"
            autocomplete="${signingUp ? 'new-password' : 'current-password'}" required></label>
          <button type="submit">${signingUp ? 'Criar conta' : 'Entrar'}</button>
        </form>
        <button class="text-button" data-action="auth-mode">${signingUp ? 'Voltar para o login' : 'Criar uma conta'}</button>`
          : '<p>Configure a URL e a chave pública do Supabase para habilitar o acesso.</p>'}
      </div>
    </section>
  </div>`
}

function dashboard() {
  const minutes = data.sessions.reduce((sum, row) =>
    sum + Math.round((new Date(row.ended_at) - new Date(row.started_at)) / 60000), 0)
  const plan = data.contests.filter(contest => data.enrollments.some(row => row.contest_id === contest.id))
  return `<div class="metrics">
    <article><span>Tempo registrado</span><strong>${number.format(minutes)} min</strong></article>
    <article><span>Sessões de estudo</span><strong>${number.format(data.sessions.length)}</strong></article>
    <article><span>Atividades concluídas</span><strong>${data.agenda.filter(row => row.done).length} / ${data.agenda.length}</strong></article>
  </div>
  <div class="columns">
    <section class="panel"><h2>Registrar estudo</h2>
      ${plan.length ? `<form data-action="study">
        <label>Concurso<select name="contest" required>${options(plan)}</select></label>
        <label>Atividade<input name="category" placeholder="Ex. Revisão de Português" required maxlength="100"></label>
        <label>Duração em minutos<input name="minutes" type="number" min="1" max="1440" required></label>
        <button>Salvar sessão</button>
      </form>` : '<p>Adicione um concurso para registrar sessões de estudo.</p><button data-action="navigate" data-value="Concursos">Ver concursos</button>'}
    </section>
    <section class="panel"><h2>Últimas sessões</h2>
      ${data.sessions.slice(0, 6).map(row => `<div class="list-row"><div><strong>${escape(row.category)}</strong>
        <small>${formatDate(row.started_at)}</small></div>
        <span>${Math.round((new Date(row.ended_at) - new Date(row.started_at)) / 60000)} min</span></div>`).join('')
        || empty('Suas sessões registradas aparecerão aqui.')}
    </section>
  </div>`
}

function contestRows(contests) {
  return contests.map(row => {
    const enrolled = data.enrollments.some(item => item.contest_id === row.id)
    const subjects = data.subjects.filter(subject => subject.contest_id === row.id)
    const date = row.details?.exam_date || row.exam_at
    return `<article class="panel contest">
      <div class="list-row"><div><small>${escape(row.organizer)}</small><h2>${escape(row.title)}</h2>
      <p>${escape(row.role)}${date ? ' · Prova em ' + formatDate(date) : ''}</p></div>
      <button data-action="enroll" data-value="${escape(row.id)}" ${enrolled ? 'disabled' : ''}>
        ${enrolled ? 'No seu plano' : 'Adicionar ao plano'}</button></div>
      ${subjects.length ? `<details><summary>Disciplinas (${subjects.length})</summary>
        <ul>${subjects.map(subject => `<li>${escape(subject.name)}${subject.question_count ? ' · ' + subject.question_count + ' questões' : ''}</li>`).join('')}</ul></details>` : ''}
    </article>`
  }).join('')
}

function visibilityField() {
  return `<label>Visibilidade<select name="visibility">
    <option value="private" selected>Privado</option>
    <option value="public">Público na comunidade</option>
  </select></label>`
}

function contests() {
  return `<section class="panel">
    <details><summary>Adicionar concurso</summary>
      <form data-action="contest-create">
        <label>Nome do concurso<input name="title" required maxlength="150"></label>
        <label>Cargo<input name="role" required maxlength="150"></label>
        ${visibilityField()}
        <button>Criar concurso</button>
      </form>
    </details>
  </section>${contestRows(data.contests) || empty('Você ainda não tem concursos.')}`
}

function checklist(rows, type) {
  const items = rows.map(row => `<div class="list-row">
    <div><strong class="${row.done ? 'done' : ''}">${escape(row.title)}</strong>
    ${row.day ? `<small>${formatDate(row.day)}</small>` : ''}
    ${row.details ? `<small>${escape(row.details)}</small>` : ''}</div>
    <button class="secondary" data-action="${type}" data-value="${escape(row.id)}">${row.done ? 'Reabrir' : 'Concluir'}</button>
  </div>`).join('')
  return items || empty(type === 'agenda' ? 'Adicione um concurso para receber suas atividades na agenda.' : 'Você ainda não criou tarefas.')
}

function sharedAgenda() {
  return `<section class="panel"><h2>${data.sharedLibrary ? 'Agenda compartilhada' : 'Minha agenda'}</h2>
    <details><summary>Adicionar atividade</summary>
      <form data-action="agenda-create">
        <label>Título<input name="title" required maxlength="150"></label>
        <label>Data<input name="day" type="date" required></label>
        <label>Detalhes<textarea name="details" maxlength="1000"></textarea></label>
        ${visibilityField()}
        <button>Adicionar à agenda</button>
      </form>
    </details>
    ${checklist(data.agenda, 'agenda')}
  </section>`
}

function materials(videos = false) {
  return `<section class="panel">
    <h2>${videos ? 'Aulas em vídeo' : 'Biblioteca de PDFs'}</h2>
    <details><summary>${videos ? 'Adicionar vídeo do Drive' : 'Adicionar PDF do Drive'}</summary>
      <form data-action="material-create" data-mime="${videos ? 'video/mp4' : 'application/pdf'}">
        <label>Título<input name="title" required maxlength="180"></label>
        <label>Link do Google Drive<input type="url" name="link" required></label>
        <label>Matéria<input name="subject" maxlength="160"></label>
        <label>Aula<input name="lesson" maxlength="160"></label>
        ${visibilityField()}
        <button>Adicionar à biblioteca</button>
      </form>
    </details>
    <label>${videos ? 'Buscar aulas' : 'Buscar PDFs'}<input id="material-search" type="search" placeholder="Título, matéria ou aula"></label>
    <div id="material-list" class="${videos ? 'course-videos' : ''}">${materialRows('', videos)}</div>
  </section>`
}

function materialRow(row) {
  const id = escape(row.id)
  const video = row.mime_type === 'video/mp4'
  const driveId = /^[\w-]+$/.test(row.drive_file_id ?? '') ? row.drive_file_id : ''
  let actions = ''
  if (row.storage_path) {
    if (!video) {
      actions = `<button data-action="read" data-value="${id}">Ler PDF</button>
        <button class="secondary" data-action="download" data-value="${id}">Baixar</button>`
    }
  }
  if (driveId && !row.storage_path && !video) {
    actions = `<button data-action="drive-preview" data-value="${id}">Ler PDF</button>`
  }
  if (video && driveId) {
    return `<button class="lesson-card" data-action="drive-preview" data-value="${id}">
      <span class="lesson-play">${playIcon}</span><span class="lesson-title">${escape(row.name)}</span>
    </button>`
  }
  return `<div class="list-row"><strong>${escape(row.name)}</strong>
    <div class="material-actions">${actions}</div></div>`
}

function materialRows(filter, videos, rows = data.materials) {
  const subjects = new Map()
  const ungrouped = []
  for (const row of rows) {
    if ((row.mime_type === 'video/mp4') !== videos) continue
    const [subject, ...folders] = row.catalog_path ?? []
    const searchable = [row.name, subject, ...folders].join(' ').toLocaleLowerCase('pt-BR')
    if (!searchable.includes(filter)) continue
    if (!subject) {
      ungrouped.push(materialRow(row))
      continue
    }
    if (!subjects.has(subject)) subjects.set(subject, new Map())
    const lessons = subjects.get(subject)
    const lesson = folders.join(' / ')
    if (!lessons.has(lesson)) lessons.set(lesson, [])
    lessons.get(lesson).push(materialRow(row))
  }
  const wrapRows = rows => videos ? `<div class="lesson-grid">${rows.join('')}</div>` : rows.join('')
  const groups = [...subjects].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([subject, lessons], index) => {
    const content = [...lessons].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([lesson, rows]) =>
      lesson ? `<details ${filter ? 'open' : ''}><summary>${escape(lesson)}</summary>${wrapRows(rows)}</details>` : wrapRows(rows)
    ).join('')
    const open = filter || (videos && index === 0) ? 'open' : ''
    return `<details ${open}><summary>${escape(subject)}</summary>${content}</details>`
  })
  return groups.join('') + (ungrouped.length ? wrapRows(ungrouped) : '')
    || empty(filter ? 'Nenhum material corresponde à busca.' : 'Nenhum material disponível.')
}

function community() {
  const { materials, contests, agenda } = data.community
  return `<div class="community">
    <section class="panel"><h2>PDFs</h2><div class="material-groups">${materialRows('', false, materials)}</div></section>
    <section class="panel"><h2>Vídeos</h2><div class="course-videos material-groups">${materialRows('', true, materials)}</div></section>
    <section class="panel"><h2>Agenda</h2>${agenda.length ? checklist(agenda, 'agenda') : empty('Nenhuma atividade pública.')}</section>
    <section class="panel"><h2>Concursos</h2>${contestRows(contests) || empty('Nenhum concurso público.')}</section>
  </div>`
}

function findMaterial(id) {
  return data.materials.find(row => row.id === id) || data.community.materials.find(row => row.id === id)
}

function openDrivePreview(material) {
  const driveId = material.drive_file_id
  if (!/^[\w-]+$/.test(driveId ?? '')) throw new Error('Link do Google Drive indisponível.')
  const url = `https://drive.google.com/file/d/${driveId}`
  const dialog = document.createElement('dialog')
  dialog.className = 'drive-preview'
  dialog.setAttribute('aria-label', material.name)
  dialog.innerHTML = `<div class="material-actions">
    <form method="dialog"><button>Fechar</button></form>
    <a href="${url}/view" target="_blank" rel="noopener noreferrer">Abrir no Drive</a>
  </div>
  <iframe title="${escape(material.name)}" src="${url}/preview"
    referrerpolicy="no-referrer" allow="autoplay; fullscreen" allowfullscreen></iframe>`
  dialog.addEventListener('close', () => {
    dialog.remove()
    closeReader = undefined
    document.querySelector('[data-action="drive-preview"][data-value="' + CSS.escape(material.id) + '"]')?.focus()
  }, { once: true })
  document.body.append(dialog)
  dialog.showModal()
  closeReader = () => dialog.close()
}

function assistant() {
  if (assistantStatus === null) {
    return '<section class="panel"><p role="status">Verificando disponibilidade do assistente…</p></section>'
  }
  if (!assistantStatus?.configured) {
    return '<section class="panel"><h2>IA não configurada</h2><p>Configure uma chave no Supabase para usar o assistente. A agenda, a biblioteca e as demais ferramentas continuam disponíveis.</p></section>'
  }
  return `<section class="panel"><h2>Assistente de estudo</h2>
    <form data-action="assistant"><label>Pergunta<textarea name="prompt" rows="4" maxlength="2000" required></textarea></label>
    <button>Perguntar</button></form>
    ${assistantAnswer ? `<p class="assistant-answer">${escape(assistantAnswer)}</p>` : ''}
  </section>`
}

function render() {
  app.setAttribute('aria-busy', String(loading))
  if (loading) {
    app.innerHTML = '<p class="loading" role="status">Carregando Concur…</p>'
    return
  }
  if (!session) {
    app.innerHTML = guest()
    return
  }
  let content = '<button data-action="reload">Tentar novamente</button>'
  if (data) {
    const views = {
      'Visão geral': dashboard,
      Concursos: contests,
      Agenda: sharedAgenda,
      Materiais: materials,
      Vídeos: () => materials(true),
      Comunidade: community,
      Assistente: assistant,
      Tarefas: () => `<section class="panel"><form class="inline" data-action="task-create">
        <label>Nova tarefa<input name="title" required maxlength="150"></label><button>Adicionar</button>
        </form>${checklist(data.tasks, 'task')}</section>`,
    }
    content = views[section]()
  }
  app.innerHTML = `<div class="layout">
    <aside>${brand()}
      <nav aria-label="Navegação principal">${sections.map((name, index) => `<button data-action="navigate"
        data-value="${name}" ${section === name ? 'aria-current="page"' : ''}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
          stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${sectionIcons[index]}</svg>
        <span>${name}</span></button>`).join('')}</nav>
      <button class="signout" data-action="logout">Sair da conta</button>
    </aside>
    <div class="workspace"><header class="workspace-heading"><h1>${section}</h1>
      ${data?.profile?.name ? `<p>${escape(data.profile.name)}</p>` : ''}</header>
      ${status()}${content}
    </div>
  </div>`
}

async function value(query) {
  const result = await query
  if (result.error) throw result.error
  return result.data
}

async function requestApi(body, path = '/api') {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + session.access_token,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status })
  return result
}

async function loadAssistantStatus() {
  if (!data || assistantStatus !== undefined) return
  const current = session.user.id
  assistantStatus = null
  const result = await requestApi(undefined, '/api?assistant').catch(() => ({ configured: false }))
  if (session?.user.id !== current || assistantStatus !== null) return
  assistantStatus = result
  if (section === 'Assistente') render()
}

async function loadData() {
  const current = session?.user.id
  if (!current) return
  const next = await requestApi()
  if (session?.user.id === current) data = next
}

async function operate(control, operation) {
  if (pending) return
  pending = true
  if (control) control.disabled = true
  message = ''
  isError = false
  try {
    await operation()
  } catch (error) {
    isError = true
    message = error.message || 'Não foi possível concluir a ação.'
  } finally {
    pending = false
    render()
  }
}

app.addEventListener('submit', event => {
  event.preventDefault()
  const form = new FormData(event.target)
  const action = event.target.dataset.action
  operate(event.submitter, async () => {
    if (action === 'auth') {
      const credentials = { email: form.get('email').trim(), password: form.get('password') }
      if (signingUp) {
        const { data: result, error } = await supabase.auth.signUp({
          ...credentials, options: { data: { full_name: form.get('name').trim() }, emailRedirectTo: location.origin },
        })
        if (error) throw new Error('Não foi possível criar a conta. Confira o e-mail e a senha e tente novamente.')
        if (!result.session) message = 'Confira seu e-mail para confirmar o cadastro.'
      } else {
        const { error } = await supabase.auth.signInWithPassword(credentials)
        if (error) throw new Error('Não foi possível entrar. Confira o e-mail e a senha ou confirme seu cadastro.')
      }
      return
    }
    if (action === 'assistant') {
      const result = await requestApi({ action, prompt: form.get('prompt') })
      assistantStatus = { configured: result.configured }
      assistantAnswer = result.answer || ''
      return
    }
    if (action === 'study') {
      await requestApi({
        action, contest: form.get('contest'), category: form.get('category'),
        minutes: Number(form.get('minutes')),
      })
      message = 'Sessão registrada.'
    }
    if (action === 'contest-create') {
      await requestApi({ action, title: form.get('title'), role: form.get('role'), visibility: form.get('visibility') })
    }
    if (action === 'agenda-create') {
      await requestApi({ action, title: form.get('title'), day: form.get('day'), details: form.get('details'), visibility: form.get('visibility') })
    }
    if (action === 'material-create') {
      const link = new URL(form.get('link'))
      const driveId = link.origin === 'https://drive.google.com'
        ? link.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1]
          || (link.pathname === '/open' ? link.searchParams.get('id') : null)
        : null
      if (!driveId) throw new Error('Informe o link de um arquivo do Google Drive.')
      const subject = form.get('subject').trim()
      const lesson = form.get('lesson').trim()
      const catalogPath = lesson ? [subject || 'Outros materiais', lesson] : subject ? [subject] : []
      await requestApi({
        action, title: form.get('title'), driveId, catalogPath, mime: event.target.dataset.mime,
        visibility: form.get('visibility'),
      })
    }
    if (action === 'task-create') {
      await requestApi({ action, title: form.get('title') })
      message = 'Tarefa adicionada.'
    }
    await loadData()
  })
})

app.addEventListener('input', event => {
  if (event.target.id !== 'material-search') return
  document.querySelector('#material-list').innerHTML = materialRows(event.target.value.trim().toLocaleLowerCase('pt-BR'), section === 'Vídeos')
})

app.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]')
  if (!button) return
  const { action, value: selected } = button.dataset
  if (action === 'drive-preview') {
    const material = findMaterial(selected)
    openDrivePreview(material)
    return
  }
  operate(button, async () => {
    if (action === 'auth-mode') signingUp = !signingUp
    if (action === 'navigate') {
      section = selected
      if (section === 'Assistente') void loadAssistantStatus()
    }
    if (action === 'reload') await loadData()
    if (action === 'logout') await value(supabase.auth.signOut())
    if (action === 'enroll') {
      await requestApi({ action, contest: selected })
      message = 'Concurso adicionado. As atividades do concurso estão na sua agenda.'
      await loadData()
    }
    if (action === 'agenda' || action === 'task') {
      const rows = action === 'agenda' ? [...data.agenda, ...data.community.agenda] : data.tasks
      const row = rows.find(item => item.id === selected)
      await requestApi({ action, id: row.id, done: !row.done })
      await loadData()
    }
    if (action === 'read') {
      const userId = session.user.id
      const material = findMaterial(selected)
      const { openPdfReader } = await import('./pdf-reader.js')
      if (session?.user.id === userId) {
        closeReader = openPdfReader({
          material, userId,
          load: () => value(supabase.storage.from('materiais').download(material.storage_path)),
          onClose: () => {
            closeReader = undefined
            document.querySelector('[data-action="read"][data-value="' + CSS.escape(material.id) + '"]')?.focus()
          },
        })
      }
    }
    if (action === 'download') {
      const row = findMaterial(selected)
      const file = await value(supabase.storage.from('materiais').download(row.storage_path))
      const download = document.createElement('a')
      download.href = URL.createObjectURL(file)
      download.download = row.name
      download.click()
      setTimeout(() => URL.revokeObjectURL(download.href), 30000)
    }
  })
})

async function initialize() {
  render()
  try {
    const response = await fetch('/api?config')
    if (!response.ok) throw new Error('Supabase indisponível.')
    const { url, key } = await response.json()
    supabase = createClient(url, key)
  } catch {
    loading = false
    render()
    return
  }
  supabase.auth.onAuthStateChange((_event, next) => {
    const previousUser = session?.user.id
    session = next
    if (previousUser !== session?.user.id) {
      closeReader?.()
      data = undefined
      assistantAnswer = ''
      assistantStatus = undefined
      section = sections[0]
    }
    loading = Boolean(session && !data)
    render()
    if (loading) {
      setTimeout(async () => {
        try {
          await loadData()
        } catch (error) {
          if (error.status === 403) await supabase.auth.signOut({ scope: 'local' })
          isError = true
          message = error.message
        } finally {
          loading = false
          render()
        }
      }, 0)
    }
  })
}

initialize()
