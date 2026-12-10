import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/build/pdf.min.mjs'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

function normalize(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim()
}

export function openPdfReader({ material, userId, load, onClose, initialPage, savePage }) {
  const dialog = document.createElement('dialog')
  dialog.className = 'pdf-reader'
  dialog.setAttribute('aria-labelledby', 'pdf-title')
  dialog.innerHTML = `
    <div class="pdf-header">
      <h2 id="pdf-title"></h2>
      <button type="button" data-close autofocus>Fechar</button>
    </div>
    <div class="pdf-toolbar">
      <fieldset disabled>
        <legend>Navegação e zoom</legend>
        <button type="button" data-prev aria-label="Página anterior">‹</button>
        <label>Página<input data-page type="number" min="1" value="1"></label>
        <span data-total></span>
        <button type="button" data-next aria-label="Próxima página">›</button>
        <button type="button" data-less aria-label="Diminuir zoom">−</button>
        <button type="button" data-fit aria-label="Ajustar à largura">100%</button>
        <button type="button" data-more aria-label="Aumentar zoom">+</button>
      </fieldset>
      <form data-search>
        <label>Buscar no PDF<input data-query type="search" required maxlength="160" disabled></label>
        <button type="submit" disabled>Buscar</button>
        <button type="button" data-previous-match disabled aria-label="Resultado anterior">‹</button>
        <button type="button" data-next-match disabled aria-label="Próximo resultado">›</button>
      </form>
    </div>
    <p data-results role="status"></p>
    <div class="pdf-viewport" tabindex="0" aria-label="Área de leitura">
      <p data-status role="status"><span class="spinner" aria-hidden="true"></span>Carregando PDF…</p>
      <button type="button" data-retry hidden>Tentar novamente</button>
      <canvas hidden></canvas>
    </div>`

  const find = selector => dialog.querySelector(selector)
  const viewport = find('.pdf-viewport')
  const canvas = find('canvas')
  const status = find('[data-status]')
  const retry = find('[data-retry]')
  const results = find('[data-results]')
  const pageInput = find('[data-page]')
  const previous = find('[data-prev]')
  const next = find('[data-next]')
  const less = find('[data-less]')
  const more = find('[data-more]')
  const fit = find('[data-fit]')
  const previousMatch = find('[data-previous-match]')
  const nextMatch = find('[data-next-match]')
  const progressKey = JSON.stringify(['concur.pdf', userId, material.id])
  const texts = new Map()
  let saved
  try {
    saved = JSON.parse(localStorage.getItem(progressKey))
  } catch {
    // Reading remains available when local storage is blocked.
  }
  let page = 1
  let zoom = Number.isFinite(saved?.zoom) ? Math.min(3, Math.max(.5, saved.zoom)) : 1
  let documentPdf
  let loadingTask
  let renderTask
  let renderVersion = 0
  let searchVersion = 0
  let matches = []
  let matchIndex = 0
  let closed = false

  function setStatus(message, isLoading = false) {
    status.replaceChildren()
    if (isLoading) {
      const spinner = document.createElement('span')
      spinner.className = 'spinner'
      spinner.setAttribute('aria-hidden', 'true')
      status.append(spinner, document.createTextNode(' '))
    }
    status.append(document.createTextNode(message))
  }

  async function showPage(requested = page) {
    if (!Number.isInteger(requested)) requested = page
    page = Math.min(documentPdf.numPages, Math.max(1, requested))
    const current = page
    const version = ++renderVersion
    renderTask?.cancel()
    pageInput.value = page
    previous.disabled = page <= 1
    next.disabled = page >= documentPdf.numPages
    less.disabled = zoom <= .5
    more.disabled = zoom >= 3
    fit.textContent = Math.round(zoom * 100) + '%'
    retry.hidden = true
    setStatus('Carregando página…', true)
    canvas.hidden = true
    try {
      const source = await documentPdf.getPage(current)
      if (closed || version !== renderVersion) return
      const original = source.getViewport({ scale: 1 })
      const view = source.getViewport({ scale: Math.max(1, viewport.clientWidth - 32) / original.width * zoom })
      const pixels = Math.min(window.devicePixelRatio || 1, 4096 / Math.max(view.width, view.height))
      canvas.width = Math.max(1, Math.floor(view.width * pixels))
      canvas.height = Math.max(1, Math.floor(view.height * pixels))
      canvas.style.width = view.width + 'px'
      canvas.style.height = view.height + 'px'
      renderTask = source.render({ canvas, viewport: view, transform: [pixels, 0, 0, pixels, 0, 0] })
      await renderTask.promise
      if (closed || version !== renderVersion) return
      canvas.setAttribute('aria-label', 'Página ' + current + ' de ' + documentPdf.numPages)
      canvas.hidden = false
        setStatus('')
      viewport.scrollTo(0, 0)
      try {
        localStorage.setItem(progressKey, JSON.stringify({ page: current, zoom }))
      } catch {
        // Reading remains available when local storage is blocked.
      }
    } catch (error) {
      if (!closed && version === renderVersion && error.name !== 'RenderingCancelledException') {
        setStatus('Não foi possível exibir esta página.')
        retry.hidden = false
      }
    }
  }

  function changeZoom(amount) {
    zoom = Math.round(Math.min(3, Math.max(.5, zoom + amount)) * 100) / 100
    void showPage()
  }

  function showMatch(index) {
    matchIndex = index
    previousMatch.disabled = index === 0
    nextMatch.disabled = index === matches.length - 1
    results.textContent = `Página encontrada ${index + 1} de ${matches.length} · página ${matches[index]}`
    void showPage(matches[index])
  }

  find('[data-search]').addEventListener('submit', async event => {
    event.preventDefault()
    const query = normalize(find('[data-query]').value)
    const version = ++searchVersion
    matches = []
    previousMatch.disabled = true
    nextMatch.disabled = true
    if (!query) {
      results.textContent = 'Digite um termo para buscar.'
      return
    }
    results.textContent = 'Buscando no PDF…'
    let hasText = false
    const found = []
    try {
      for (let index = 1; index <= documentPdf.numPages; index++) {
        if (closed || version !== searchVersion) return
        if (!texts.has(index)) {
          const source = await documentPdf.getPage(index)
          const text = await source.getTextContent()
          texts.set(index, normalize(text.items.map(item => item.str ?? '').join(' ')))
        }
        const text = texts.get(index)
        hasText ||= Boolean(text)
        if (text.includes(query)) found.push(index)
      }
      if (closed || version !== searchVersion) return
      matches = found
      if (matches.length) showMatch(0)
      else results.textContent = hasText
        ? 'Nenhuma página contém esse termo.'
        : 'Este PDF não tem texto pesquisável. A navegação continua disponível.'
    } catch {
      if (!closed && version === searchVersion) results.textContent = 'Não foi possível buscar neste PDF.'
    }
  })

  previous.addEventListener('click', () => { void showPage(page - 1) })
  next.addEventListener('click', () => { void showPage(page + 1) })
  pageInput.addEventListener('change', () => { void showPage(pageInput.valueAsNumber) })
  less.addEventListener('click', () => changeZoom(-.25))
  more.addEventListener('click', () => changeZoom(.25))
  fit.addEventListener('click', () => { zoom = 1; void showPage() })
  previousMatch.addEventListener('click', () => showMatch(matchIndex - 1))
  nextMatch.addEventListener('click', () => showMatch(matchIndex + 1))
  find('[data-close]').addEventListener('click', () => dialog.close())
  retry.addEventListener('click', () => {
    retry.hidden = true
    if (documentPdf) {
      void showPage()
      return
    }
    void loadingTask?.destroy().catch(() => {})
    loadingTask = undefined
    void initialize()
  })
  dialog.addEventListener('close', () => {
    closed = true
    renderTask?.cancel()
    void loadingTask?.destroy().catch(() => {})
    dialog.remove()
    if (documentPdf) savePage?.(page)
    onClose()
  }, { once: true })

  find('#pdf-title').textContent = material.name
  document.body.append(dialog)
  dialog.showModal()

  async function initialize() {
    retry.hidden = true
    setStatus('Carregando PDF…', true)
    try {
      const file = await load()
      if (closed) return
      const bytes = await file.arrayBuffer()
      if (closed) return
      const assets = import.meta.env.BASE_URL + 'pdf-assets/'
      loadingTask = getDocument({
        data: new Uint8Array(bytes),
        cMapUrl: assets + 'cmaps/',
        cMapPacked: true,
        standardFontDataUrl: assets + 'standard_fonts/',
        wasmUrl: assets + 'wasm/',
        iccUrl: assets + 'iccs/',
        isEvalSupported: false,
      })
      documentPdf = await loadingTask.promise
      if (closed) return
      pageInput.max = documentPdf.numPages
      find('[data-total]').textContent = '/ ' + documentPdf.numPages
      find('fieldset').disabled = false
      find('[data-query]').disabled = false
      find('[type="submit"]').disabled = false
      await showPage(initialPage || saved?.page)
    } catch {
      if (!closed) {
        setStatus('Não foi possível abrir o PDF. Confira seu acesso ao material.')
        retry.hidden = false
      }
    }
  }
  void initialize()
  return () => dialog.close()
}
