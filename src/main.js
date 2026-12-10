import { createClient } from '@supabase/supabase-js'
import '@fontsource-variable/manrope'
import '@fontsource-variable/fraunces'
import brandMark from './concur-mark.svg'
import studyPages from './study-pages.svg'
import { createPractice } from './study-practice.js'
import { studyCalendar, todaySummary } from './study-dashboard.js'
import { exportOwnData, legalLinks, publicPage, settings } from './account.js'
import './style.css'

const app = document.querySelector('#app')
let supabase
const sections = ['Visão geral', 'Concursos', 'Agenda', 'Materiais', 'Vídeos', 'Estudar', 'Tarefas', 'Configurações']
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
let closeReader
let search = ''
let searchCatalogItems = []
let materialPage = 0
const catalogs = {
  pdf: { items: [], total: 0, subjects: [], page: 0, query: '', subject: '', loading: false, error: '', loaded: false, request: 0 },
  video: { items: [], total: 0, subjects: [], page: 0, query: '', subject: '', loading: false, error: '', loaded: false, request: 0 },
}
let catalogSearchTimer
let sidebarCompact = false
let studyStartedAt = 0
let recovering = false
let textMatches = []
let serviceStatus = ''
let reminderChecked = false
function getPreferences() {
  try { return { weekly: 0, reminder: false, ...JSON.parse(localStorage.getItem('concur.preferences.' + session?.user.id)) } }
  catch { return { weekly: 0, reminder: false } }
}
async function remind() {
  if (reminderChecked || !session || !getPreferences().reminder || !practice.due()
      || !('Notification' in window) || Notification.permission !== 'granted') return
  reminderChecked = true
  const key = 'concur.reminder.' + session.user.id
  const today = new Date().toDateString()
  if (localStorage.getItem(key) === today) return
  const registration = await navigator.serviceWorker?.getRegistration()
  if (registration) await registration.showNotification('Concur', { body: 'Você tem revisões pendentes.', tag: 'concur-review' })
  else new Notification('Concur', { body: 'Você tem revisões pendentes.' })
  localStorage.setItem(key, today)
}

const bookmarks = new Map()
const norm = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR')
const practice = createPractice({
  client: () => supabase,
  state: () => ({ session, data, loadData, requestApi }),
  escape,
  notify: (operation, reset) => { if (pending) reset(); else void operate(null, operation) },
})


function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

function status() {
  return '<p class="notice' + (isError ? ' error' : '') + '" role="' +
    (isError ? 'alert' : 'status') + '">' + escape(message) + '</p>'
}

function openFormDialog(returnAction, title, formMarkup) {
  const trigger = document.activeElement
  const dialog = document.createElement('dialog')
  const titleId = 'concur-dialog-' + crypto.randomUUID()
  dialog.className = 'form-dialog'
  dialog.dataset.returnAction = returnAction
  dialog.setAttribute('aria-labelledby', titleId)
  dialog.innerHTML = `<header><h2 id="${titleId}">${escape(title)}</h2>
    <button type="button" class="secondary" data-dialog-close>Fechar</button></header>
    <p data-dialog-status role="status"></p>${formMarkup}`
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close()
  })
  dialog.querySelector('[data-dialog-close]').addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => {
    dialog.remove()
    if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
  }, { once: true })
  app.append(dialog)
  dialog.showModal()
  dialog.querySelector('input, textarea, select, button[type="submit"]')?.focus()
}

function openTaskDialog() {
  openFormDialog('task-dialog', 'Nova tarefa', `<form data-action="task-create">
    <label>Nova tarefa<input name="title" required maxlength="150"></label>
    <button>Adicionar</button></form>`)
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
          ${signingUp ? '<label class="check-field"><input type="checkbox" required name="terms"> <span>Aceito os <a href="/termos/">Termos de Uso</a> e li a <a href="/privacidade/">Política de Privacidade</a>.</span></label>' : ''}
          <button type="submit">${signingUp ? 'Criar conta' : 'Entrar'}</button>
        </form>
        <div class="access-actions"><button class="text-button" data-action="auth-mode">${signingUp ? 'Voltar para o login' : 'Criar uma conta'}</button>
        <a href="/exclusao/">Esqueci a senha</a></div>
        <details><summary>Reenviar confirmação</summary>
          <form data-action="resend"><label>E-mail<input name="email" type="email" required autocomplete="email"></label><button>Reenviar confirmação</button></form>
        </details>${legalLinks}`
          : '<p>Não foi possível conectar ao Concur.</p><button type="button" data-action="initialize">Tentar novamente</button>'}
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
    ${continueStudying()}
    ${todaySummary(data, escape, getPreferences().weekly)}
    <section class="panel"><h2>Registrar estudo</h2>
      ${plan.length ? `<form data-action="study">
        <label>Concurso<select name="contest" required>${options(plan)}</select></label>
        <label>Atividade<input name="category" placeholder="Ex. Revisão de Português" required maxlength="100"></label>
        <label>Duração em minutos<input name="minutes" type="number" min="1" max="1440" required></label>
        <div class="material-actions"><button type="button" class="secondary" data-action="study-timer">${studyStartedAt ? 'Parar cronômetro' : 'Iniciar cronômetro'}</button>
          <button>Salvar sessão</button><span data-session-clock></span></div>
      </form>` : '<p>Adicione um concurso para registrar sessões de estudo.</p><button data-action="navigate" data-value="Concursos">Ver concursos</button>'}
    </section>
    <section class="panel"><h2>Últimas sessões</h2>
      ${data.sessions.slice(0, 6).map(row => `<div class="list-row"><div><strong>${escape(row.category)}</strong>
        <small>${formatDate(row.started_at)}</small></div>
        <span>${Math.round((new Date(row.ended_at) - new Date(row.started_at)) / 60000)} min</span></div>`).join('')
        || empty('Suas sessões registradas aparecerão aqui.')}
    </section>
  </div>${studyCalendar(data.sessions)}`
}

function continueStudying() {
  const material = data.latestBookmark?.material ?? data.materials.find(row => row.id === data.latestBookmark?.material_id)
  const question = practice.last()
  return `<section class="panel"><h2>Continuar estudando</h2>
    ${material ? `<p>${escape(material.name)}</p><button data-action="${material.storage_path ? 'read' : 'drive-preview'}" data-value="${material.id}">Retomar material</button>` : empty('Abra um PDF ou vídeo para retomar por aqui.')}
    ${question ? `<p>${escape(question.prompt.slice(0, 150))}</p><button class="secondary" data-practice="continue-question" data-value="${question.id}">Retomar questão</button>` : ''}
  </section>`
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

function contests() {
  return `<section class="panel">
    <details><summary>Adicionar concurso</summary>
      <form data-action="contest-create">
        <label>Nome do concurso<input name="title" required maxlength="150"></label>
        <label>Cargo<input name="role" required maxlength="150"></label>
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
        <button>Adicionar à agenda</button>
      </form>
    </details>
    ${checklist(data.agenda, 'agenda')}
  </section>`
}

function materials(videos = false) {
  const kind = videos ? 'video' : 'pdf'
  const catalog = catalogs[kind]
  const subjectOptions = catalog.subjects.map(subject => `<option value="${escape(subject.name)}" ${catalog.subject === subject.name ? 'selected' : ''}>${escape(subject.name)}</option>`).join('')
  const pager = catalog.total > 24 ? `<div class="pager">
    <button class="secondary" data-action="catalog-page" data-value="-1" ${catalog.page === 0 || catalog.loading ? 'disabled' : ''}>Anterior</button>
    <span>Página ${catalog.page + 1} / ${Math.ceil(catalog.total / 24)} · ${catalog.total} itens</span>
    <button class="secondary" data-action="catalog-page" data-value="1" ${(catalog.page + 1) * 24 >= catalog.total || catalog.loading ? 'disabled' : ''}>Próxima</button></div>` : `<p class="catalog-count">${catalog.total} itens</p>`
  return `<section class="panel">
    <h2>${videos ? 'Aulas em vídeo' : 'Biblioteca de PDFs'}</h2>
    <details><summary>${videos ? 'Adicionar vídeo do Drive' : 'Adicionar PDF do Drive'}</summary>
      <form data-action="material-create" data-mime="${videos ? 'video/mp4' : 'application/pdf'}">
        <label>Título<input name="title" required maxlength="180"></label>
        <label>Link do Google Drive<input type="url" name="link" required></label>
        <label>Matéria<input name="subject" maxlength="160"></label>
        <label>Aula<input name="lesson" maxlength="160"></label>
        <button>Adicionar à biblioteca</button>
      </form>
    </details>
    ${videos ? '' : `<details><summary>Enviar arquivo PDF</summary><form data-action="pdf-import">
      <label>Arquivo PDF<input type="file" name="file" accept="application/pdf,.pdf" required></label>
      <label>Título<input name="title" required maxlength="180"></label>
      <label>Matéria<input name="subject" maxlength="160"></label>
      <button>Importar PDF</button><small data-import-status role="status"></small>
    </form></details>`}
    <label>${videos ? 'Buscar aulas' : 'Buscar PDFs'}<input id="material-search" type="search" value="${escape(catalog.query)}" placeholder="Título, matéria ou aula"></label>
    <label>Matéria<select id="material-subject"><option value="">Todas as matérias</option>${subjectOptions}</select></label>
    <div id="material-list" class="${videos ? 'course-videos' : ''}" aria-busy="${catalog.loading}">${catalog.loading
      ? '<p class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Carregando catálogo…</p>'
      : catalog.error ? `<p role="alert">${escape(catalog.error)}</p><button data-action="catalog-retry">Tentar novamente</button>`
        : catalog.items.length ? materialRows('', videos, catalog.items) + pager : empty(catalog.query ? 'Nenhum material corresponde à busca.' : 'Nenhum material disponível.')}</div>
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
  const matched = rows.filter(row => (row.mime_type === 'video/mp4') === videos
    && norm([row.name, ...(row.catalog_path || [])].join(' ')).includes(norm(filter)))
  const size = 36
  const pages = Math.ceil(matched.length / size)
  materialPage = Math.max(0, Math.min(materialPage, pages - 1))
  for (const row of matched.slice(materialPage * size, (materialPage + 1) * size)) {
    const [subject, ...folders] = row.catalog_path ?? []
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
  if (!matched.length) return empty(filter ? 'Nenhum material corresponde à busca.' : 'Nenhum material disponível.')
  const controls = pages > 1 ? `<div class="pager"><button class="secondary" data-action="catalog-page" data-value="-1" ${materialPage === 0 ? 'disabled' : ''}>Anterior</button>
    <span>Página ${materialPage + 1} / ${pages} · ${matched.length} itens</span>
    <button class="secondary" data-action="catalog-page" data-value="1" ${materialPage + 1 === pages ? 'disabled' : ''}>Próxima</button></div>` : ''
  return groups.join('') + (ungrouped.length ? wrapRows(ungrouped) : '') + controls
}

function findMaterial(id) {
  return data.materials.find(row => row.id === id)
    ?? catalogs.pdf.items.find(row => row.id === id)
    ?? catalogs.video.items.find(row => row.id === id)
    ?? searchCatalogItems.find(row => row.id === id)
}

async function loadCatalog(videos = section === 'Vídeos') {
  if (!session) return
  const catalog = catalogs[videos ? 'video' : 'pdf']
  const request = ++catalog.request
  catalog.loading = true
  catalog.error = ''
  render()
  try {
    const params = new URLSearchParams({ catalog: videos ? 'video' : 'pdf', page: String(catalog.page) })
    if (catalog.query) params.set('q', catalog.query)
    if (catalog.subject) params.set('subject', catalog.subject)
    const result = await requestApi(null, '/api?' + params.toString())
    if (catalog.request !== request) return
    catalog.items = result.items ?? []
    catalog.total = Number(result.total) || 0
    catalog.subjects = result.subjects ?? []
    catalog.loaded = true
  } catch (error) {
    if (catalog.request !== request) return
    catalog.error = error.message || 'Não foi possível carregar o catálogo.'
  } finally {
    if (catalog.request === request) {
      catalog.loading = false
      render()
    }
  }
}

async function loadBookmark(id) {
  if (bookmarks.has(id)) return bookmarks.get(id)
  const row = await value(supabase.from('study_bookmarks').select('position').eq('material_id', id).maybeSingle()).catch(() => null)
  if (row) bookmarks.set(id, row.position)
  return row?.position ?? null
}

async function saveBookmark(materialId, position) {
  const user = session?.user.id
  if (!user) return
  await value(supabase.from('study_bookmarks').upsert({
    material_id: materialId, user_id: user, position, updated_at: new Date().toISOString(),
  }))
  if (user === session?.user.id) {
    bookmarks.set(materialId, position)
    data.latestBookmark = { material_id: materialId, position }
  }
}

async function openDrivePreview(material) {
  const driveId = material.drive_file_id
  if (!/^[\w-]+$/.test(driveId ?? '')) throw new Error('Link do Google Drive indisponível.')
  const url = `https://drive.google.com/file/d/${driveId}`
  const user = session?.user.id
  const trigger = document.activeElement
  const positionPromise = loadBookmark(material.id)
  const dialog = document.createElement('dialog')
  dialog.className = 'drive-preview'
  dialog.setAttribute('aria-label', material.name)
  dialog.innerHTML = `<div class="material-actions">
    <form method="dialog"><button>Fechar</button></form>
    <a href="${url}/view" target="_blank" rel="noopener noreferrer">Abrir no Drive</a>
    <button type="button" class="secondary" data-drive-retry hidden>Tentar novamente</button>
  </div>
  <form class="bookmark-form">
    <label>${material.mime_type === 'video/mp4' ? 'Minuto marcado' : 'Página marcada'}<input type="number" name="position" min="0" max="100000"></label>
    <button type="submit" class="secondary">Salvar posição</button>
    <small role="status"></small>
  </form>
  <p class="preview-status" data-drive-status role="status"><span class="spinner" aria-hidden="true"></span>Carregando prévia do Drive…</p>
  <small class="preview-hint">A prévia exige uma sessão Google com acesso ao arquivo.</small>
  <div class="preview-frame-slot"></div>`
  const previewStatus = dialog.querySelector('[data-drive-status]')
  const retry = dialog.querySelector('[data-drive-retry]')
  const frameSlot = dialog.querySelector('.preview-frame-slot')
  let loadTimer
  function startPreview() {
    clearTimeout(loadTimer)
    retry.hidden = true
    previewStatus.hidden = false
    previewStatus.classList.remove('error')
    previewStatus.setAttribute('role', 'status')
    previewStatus.innerHTML = '<span class="spinner" aria-hidden="true"></span>Carregando prévia do Drive…'
    const frame = document.createElement('iframe')
    frame.title = material.name
    frame.referrerPolicy = 'no-referrer'
    frame.allow = 'autoplay; fullscreen'
    frame.allowFullscreen = true
    frame.addEventListener('load', () => {
      if (!dialog.open || frameSlot.firstElementChild !== frame) return
      clearTimeout(loadTimer)
      previewStatus.hidden = true
    }, { once: true })
    frame.addEventListener('error', () => {
      if (!dialog.open || frameSlot.firstElementChild !== frame) return
      clearTimeout(loadTimer)
      previewStatus.classList.add('error')
      previewStatus.setAttribute('role', 'alert')
      previewStatus.textContent = 'Não foi possível abrir a prévia. Entre na conta Google que tem acesso e tente novamente.'
      retry.hidden = false
    }, { once: true })
    frameSlot.replaceChildren(frame)
    frame.src = url + '/preview'
    loadTimer = setTimeout(() => {
      if (!dialog.open || frameSlot.firstElementChild !== frame) return
      previewStatus.classList.add('error')
      previewStatus.setAttribute('role', 'alert')
      previewStatus.textContent = 'A prévia não respondeu. Entre na conta Google que tem acesso ao arquivo e tente novamente.'
      retry.hidden = false
    }, 15000)
  }
  retry.addEventListener('click', startPreview)
  dialog.querySelector('.bookmark-form').addEventListener('submit', async event => {
    event.preventDefault()
    if (session?.user.id !== user) return
    const status = dialog.querySelector('.bookmark-form small')
    const input = event.currentTarget.elements.position
    try {
      await saveBookmark(material.id, input.value === '' ? null : input.valueAsNumber)
      status.textContent = 'Posição salva.'
    } catch { status.textContent = 'Não foi possível salvar. Tente novamente.' }
  })
  dialog.addEventListener('close', () => {
    clearTimeout(loadTimer)
    dialog.remove()
    closeReader = undefined
    if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    else document.querySelector('[data-action="drive-preview"][data-value="' + CSS.escape(material.id) + '"]')?.focus()
  }, { once: true })
  document.body.append(dialog)
  dialog.showModal()
  closeReader = () => dialog.close()
  startPreview()
  const position = await positionPromise
  if (dialog.open && session?.user.id === user) {
    dialog.querySelector('.bookmark-form input').value = position ?? ''
    void saveBookmark(material.id, position).catch(() => {})
  }
}

function searchResults() {
  const query = norm(search.trim())
  if (!query) return empty('Busque por título, matéria, aula ou enunciado.')
  const materials = searchCatalogItems
  const questions = practice.questions().filter(row => norm(row.prompt).includes(query))
  const results = [
    ...materials.map(row => `<div class="list-row"><strong>${escape(row.name)}</strong><button class="secondary" data-action="${row.storage_path ? 'read' : 'drive-preview'}" data-value="${row.id}">Abrir</button></div>`),
    ...questions.map(row => `<div class="list-row"><strong>${escape(row.prompt.slice(0, 145))}</strong><button class="secondary" data-practice="continue-question" data-value="${row.id}">Resolver</button></div>`),
  ]
  const pages = Math.ceil(results.length / 30)
  const page = Math.min(materialPage, Math.max(0, pages - 1))
  return `<section class="panel"><h2>Resultados</h2>${results.slice(page * 30, (page + 1) * 30).join('') || empty('Nada encontrado. Tente outro termo.')}
    ${pages > 1 ? `<div class="pager"><button class="secondary" data-action="catalog-page" data-value="-1" ${page === 0 ? 'disabled' : ''}>Anterior</button>
    <span>${page + 1} / ${pages} · ${results.length} itens</span><button class="secondary" data-action="catalog-page" data-value="1" ${page + 1 >= pages ? 'disabled' : ''}>Próxima</button></div>` : ''}</section>`
}

function render() {
  app.setAttribute('aria-busy', String(loading))
  const page = publicPage(location.pathname, brand, status())
  if (page && !recovering) {
    app.innerHTML = page
    if (serviceStatus && location.pathname.startsWith('/status')) app.querySelector('#service-status').textContent = serviceStatus
    return
  }
  if (loading) {
    app.innerHTML = '<p class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Carregando Concur…</p>'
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
      Estudar: practice.view,
      Configurações: () => settings(data.profile, escape, getPreferences()),
      Busca: searchResults,
      Tarefas: () => `<section class="panel"><button data-action="task-dialog">Adicionar tarefa</button>
        ${checklist(data.tasks, 'task')}</section>`,
    }
    content = views[section]()
  }
  app.innerHTML = `<div class="layout ${sidebarCompact ? 'compact' : ''}">
    <aside>${brand()}
      <button class="secondary sidebar-toggle" data-action="sidebar" aria-expanded="${!sidebarCompact}">${sidebarCompact ? 'Expandir' : 'Recolher'} menu</button>
      <nav aria-label="Navegação principal">${sections.map((name, index) => `<button data-action="navigate"
        data-value="${name}" ${section === name ? 'aria-current="page"' : ''}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
          stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${sectionIcons[index] || '<circle cx="12" cy="12" r="8"/><path d="M9 12l2 2 4-4"/>'}</svg>
        <span>${name}</span></button>`).join('')}</nav>
      <button class="signout" data-action="logout">Sair da conta</button>
    </aside>
    <div class="workspace"><header class="workspace-heading"><h1>${section}</h1>
      ${data?.profile?.name ? `<p>${escape(data.profile.name)}</p>` : ''}
      ${data ? `<form class="top-search" data-action="global-search"><label>Na biblioteca e questões<input name="query" type="search" value="${escape(search)}" placeholder="Buscar no Concur" required></label><button class="secondary">Buscar</button></form>` : ''}</header>
      ${status()}${content}
    </div>
  </div>`
  if (session && (section === 'Materiais' || section === 'Vídeos')) {
    const catalog = catalogs[section === 'Vídeos' ? 'video' : 'pdf']
    if (!catalog.loaded && !catalog.loading && !catalog.error) void loadCatalog(section === 'Vídeos')
  }
}

async function value(query) {
  const result = await query
  if (result.error) throw result.error
  return result.data
}

async function requestApi(body, path = '/api') {
  let response
  try {
    response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + session.access_token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Error('A conexão com o Concur demorou demais. Tente novamente.')
  }
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status })
  return result
}

async function loadData() {
  const current = session?.user.id
  if (!current) return
  const next = await requestApi()
  if (session?.user.id === current) data = next
}

async function operate(control, operation) {
  if (pending) return
  const dialog = control?.closest('dialog')
  const returnAction = dialog?.dataset.returnAction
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
    if (dialog?.open && isError) {
      const inlineStatus = dialog.querySelector('[data-dialog-status]')
      if (inlineStatus) {
        inlineStatus.textContent = message
        inlineStatus.setAttribute('role', 'alert')
      }
      if (control) control.disabled = false
      return
    }
    if (dialog?.open) dialog.close()
    render()
    if (returnAction) app.querySelector('[data-action="' + CSS.escape(returnAction) + '"]')?.focus()
  }
}

app.addEventListener('submit', event => {
  event.preventDefault()
  const form = new FormData(event.target)
  const action = event.target.dataset.action
  const practiceAction = event.target.dataset.practice
  if (practiceAction) { void operate(event.submitter, () => practice.submit(practiceAction, form)); return }
  operate(event.submitter, async () => {
    if (action === 'resend' || action === 'recover') {
      if (!supabase) throw new Error('A conexão está indisponível. Recarregue a página e tente novamente.')
      const email = form.get('email').trim()
      const result = action === 'resend'
        ? await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin } })
        : await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin })
      if (result.error) throw new Error(result.error.status === 429 ? 'Aguarde alguns minutos antes de tentar de novo.' : 'Não foi possível solicitar o e-mail agora. Tente novamente.')
      message = action === 'resend' ? 'Se o cadastro estiver pendente, confira o e-mail de confirmação.' : 'Se houver uma conta, confira o link de recuperação no e-mail informado.'
      return
    }
    if (action === 'global-search') {
      search = form.get('query').trim()
      section = 'Busca'
      materialPage = 0
      textMatches = []
      const params = new URLSearchParams({ catalog: 'all', q: search, page: '0' })
      const result = await requestApi(null, '/api?' + params.toString())
      searchCatalogItems = result.items ?? []
      await practice.refresh().catch(() => {})
      return
    }
    if (action === 'study-preferences') {
      let reminder = false
      if (form.has('reminder') && 'Notification' in window) reminder = await Notification.requestPermission() === 'granted'
      localStorage.setItem('concur.preferences.' + session.user.id, JSON.stringify({ weekly: Number(form.get('weekly')), reminder }))
      reminderChecked = false
      void remind().catch(() => {})
      message = form.has('reminder') && !reminder ? 'Meta salva. O navegador não autorizou lembretes.' : 'Preferências salvas.'
      return
    }
    if (action === 'profile-save') {
      await value(supabase.from('profiles').update({ name: form.get('name').trim() }).eq('id', session.user.id))
      await loadData()
      message = 'Perfil atualizado.'
      return
    }
    if (action === 'password-change') {
      await value(supabase.auth.updateUser({ password: form.get('password') }))
      message = 'Senha atualizada.'
      recovering = false
      return
    }
    if (action === 'account-delete') {
      if (form.get('confirm') !== 'EXCLUIR') throw new Error('Digite EXCLUIR para confirmar.')
      const check = await supabase.auth.signInWithPassword({ email: session.user.email, password: form.get('password') })
      if (check.error) throw new Error('Confira a senha para confirmar a exclusão.')
      await value(supabase.rpc('concur_delete_own_account', { confirmation: 'EXCLUIR' }))
      await supabase.auth.signOut({ scope: 'local' })
      message = 'Sua conta foi excluída.'
      return
    }
    if (action === 'auth') {
      const credentials = { email: form.get('email').trim(), password: form.get('password') }
      if (signingUp) {
        if (!form.has('terms')) throw new Error('Aceite os termos para criar a conta.')
        const { data: result, error } = await supabase.auth.signUp({
          ...credentials, options: { data: {
            full_name: form.get('name').trim(), concur_terms_accepted_at: new Date().toISOString(),
          }, emailRedirectTo: location.origin },
        })
        if (error) throw new Error('Não foi possível criar a conta. Confira o e-mail e a senha e tente novamente.')
        if (!result.session) message = 'Confira seu e-mail para confirmar o cadastro.'
      } else {
        const { error } = await supabase.auth.signInWithPassword(credentials)
        if (error) throw new Error('Não foi possível entrar. Confira o e-mail e a senha ou confirme seu cadastro.')
      }
      return
    }
    if (action === 'pdf-import') {
      const { importPdf } = await import('./pdf-import.js')
      message = await importPdf({
        client: supabase, userId: session.user.id, file: form.get('file'),
        title: form.get('title').trim(), subject: form.get('subject').trim(),
        status: event.target.querySelector('[data-import-status]'),
      })
      catalogs.pdf.loaded = false
      searchCatalogItems = []
      await loadData()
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
      await requestApi({ action, title: form.get('title'), role: form.get('role') })
    }
    if (action === 'agenda-create') {
      await requestApi({ action, title: form.get('title'), day: form.get('day'), details: form.get('details') })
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
      })
      catalogs[event.target.dataset.mime === 'video/mp4' ? 'video' : 'pdf'].loaded = false
      searchCatalogItems = []
    }
    if (action === 'task-create') {
      await requestApi({ action, title: form.get('title') })
      message = 'Tarefa adicionada.'
      event.target.closest('dialog')?.close()
    }
    await loadData()
  })
})

app.addEventListener('input', event => {
  if (event.target.id === 'practice-subject') { practice.filter(event.target.value); render(); return }
  if (event.target.id !== 'material-search') return
  const catalog = catalogs[section === 'Vídeos' ? 'video' : 'pdf']
  catalog.query = event.target.value.trim()
  catalog.page = 0
  catalog.loaded = false
  catalog.loading = false
  catalog.request++
  clearTimeout(catalogSearchTimer)
  catalogSearchTimer = setTimeout(() => { void loadCatalog(section === 'Vídeos') }, 250)
})

app.addEventListener('change', event => {
  if (event.target.id !== 'material-subject') return
  const catalog = catalogs[section === 'Vídeos' ? 'video' : 'pdf']
  catalog.subject = event.target.value
  catalog.page = 0
  catalog.loaded = false
  void loadCatalog(section === 'Vídeos')
})

app.addEventListener('click', event => {
  const button = event.target.closest('button[data-action], button[data-practice]')
  if (!button) return
  const { action, value: selected } = button.dataset
  if (button.dataset.practice) {
    void operate(button, async () => { section = 'Estudar'; await practice.click(button.dataset.practice, selected) })
    return
  }
  if (action === 'catalog-page') {
    if (section === 'Busca') {
      materialPage += Number(selected)
      render()
    } else {
      const catalog = catalogs[section === 'Vídeos' ? 'video' : 'pdf']
      catalog.page = Math.max(0, catalog.page + Number(selected))
      catalog.loaded = false
      void loadCatalog(section === 'Vídeos')
    }
    return
  }
  if (action === 'catalog-retry') {
    void loadCatalog(section === 'Vídeos')
    return
  }
  if (action === 'study-timer') {
    if (!studyStartedAt) { studyStartedAt = Date.now(); button.textContent = 'Parar cronômetro'; return }
    const form = new FormData(button.form)
    const minutes = Math.max(1, Math.min(1440, Math.round((Date.now() - studyStartedAt) / 60000)))
    void operate(button, async () => {
      await requestApi({ action: 'study', contest: form.get('contest'), category: form.get('category').trim() || 'Sessão com cronômetro', minutes })
      studyStartedAt = 0
      await loadData()
      message = 'Sessão registrada.'
    })
    return
  }
  if (action === 'drive-preview') {
    const material = findMaterial(selected)
    void openDrivePreview(material).catch(error => { isError = true; message = error.message; render() })
    return
  }
  if (action === 'task-dialog') {
    openTaskDialog()
    return
  }
  if (action === 'initialize') {
    void initialize()
    return
  }
  operate(button, async () => {
    if (action === 'auth-mode') signingUp = !signingUp
    if (action === 'sidebar') sidebarCompact = !sidebarCompact
    if (action === 'export-data') await exportOwnData(supabase, session)
    if (action === 'navigate') {
      section = selected
      materialPage = 0
      if (section === 'Estudar') await practice.refresh()
    }
    if (action === 'reload') await loadData()
    if (action === 'logout') await value(supabase.auth.signOut())
    if (action === 'enroll') {
      await requestApi({ action, contest: selected })
      message = 'Concurso adicionado. As atividades do concurso estão na sua agenda.'
      await loadData()
    }
    if (action === 'agenda' || action === 'task') {
      const rows = action === 'agenda' ? data.agenda : data.tasks
      const row = rows.find(item => item.id === selected)
      await requestApi({ action, id: row.id, done: !row.done })
      await loadData()
    }
    if (action === 'read') {
      const userId = session.user.id
      const material = findMaterial(selected)
      const [{ openPdfReader }, position] = await Promise.all([import('./pdf-reader.js'), loadBookmark(selected)])
      if (session?.user.id === userId) {
        closeReader = openPdfReader({
          material, userId, initialPage: position,
          savePage: page => { if (session?.user.id === userId) void saveBookmark(material.id, page).catch(() => {}) },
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
  loading = true
  message = ''
  isError = false
  render()
  try {
    const response = await fetch('/api?config', { signal: AbortSignal.timeout(12000) })
    if (!response.ok) throw new Error('Supabase indisponível.')
    const { url, key } = await response.json()
    supabase = createClient(url, key)
    serviceStatus = 'Configuração do Concur disponível.'
    const status = document.querySelector('#service-status')
    if (status) status.textContent = 'Configuração do Concur disponível.'
  } catch {
    loading = false
    serviceStatus = 'Configuração indisponível.'
    message = 'Não foi possível conectar ao Concur. Confira a conexão e recarregue a página.'
    isError = true
    render()
    return
  }
  supabase.auth.onAuthStateChange((event, next) => {
    const previousUser = session?.user.id
    session = next
    if (previousUser !== session?.user.id) {
      closeReader?.()
      data = undefined
      practice.clear(next?.user.id)
      bookmarks.clear()
      reminderChecked = false
      studyStartedAt = 0
      section = sections[0]
    }
    if (event === 'PASSWORD_RECOVERY') {
      recovering = true
      section = 'Configurações'
    }
    loading = Boolean(session && !data)
    render()
    if (loading) {
      setTimeout(async () => {
        try {
          await loadData()
          await practice.refresh().catch(() => {})
          void remind().catch(() => {})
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

setInterval(() => {
  practice.tick()
  const timer = document.querySelector('[data-session-clock]')
  if (timer && studyStartedAt) timer.textContent = Math.floor((Date.now() - studyStartedAt) / 1000) + ' s'
}, 1000)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(() => {})
}

initialize()
