const tabs = ['Questões', 'Simulado', 'Caderno de erros', 'Revisões', 'Flashcards', 'Anotações', 'Edital', 'Estatísticas']
const stages = [1, 7, 30, 60]
const clock = seconds => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')

export function createPractice({ client, state, escape, notify }) {
  let tab = tabs[0]
  let selectedSubject = ''
  let question
  let started
  let grade
  let records
  let mock
  let userId
  const tutor = new Map()
  const subjects = () => state().data.subjects

  async function read(query) {
    const { data, error } = await query
    if (error) throw new Error('Não foi possível acessar seus estudos. Tente novamente.')
    return data
  }

  async function refresh() {
    const db = client()
    const queries = {
      questions: db.from('ai_questions').select('id,prompt:question,subject_id,options,correct_answer,explanation,source_page').not('question', 'is', null).order('id'),
      errors: db.from('error_notebook').select('id,question,wrong_answer,correct_rule,question_id').order('created_at', { ascending: false }),
      review: db.from('review_queue').select('id,error_id,due_at,success_count').order('due_at'),
      cards: db.from('flashcards').select('id,subject_id,topic_id,front,back,due_at,miss_count').order('due_at'),
      notes: db.from('notes').select('id,title,body,subject_id,topic_id').order('created_at', { ascending: false }),
      topics: db.from('topics').select('id,subject_id,title').order('sort_order').order('title'),
      completed: db.from('topic_progress').select('topic_id,done'),
      attempts: db.from('question_attempts').select('id,question_id,correct').order('created_at', { ascending: false }),
      mocks: db.from('simulados').select('id,title,score,taken_at').eq('status', 'done').order('taken_at', { ascending: false }),
    }
    const id = state().session?.user.id
    const result = await Promise.all(Object.entries(queries).map(async ([key, query]) => [key, await read(query)]))
    if (id && state().session?.user.id === id) records = Object.fromEntries(result)
  }

  const subjectOptions = () => subjects().map(x => `<option value="${escape(x.id)}" ${x.id === selectedSubject ? 'selected' : ''}>${escape(x.name)}</option>`).join('')
  const topicOptions = () => (records?.topics ?? []).map(t => `<option value="${t.id}">${escape(subjects().find(s => s.id === t.subject_id)?.name)} · ${escape(t.title)}</option>`).join('')
  const empty = message => `<p class="empty">${message}</p>`
  const nowSeconds = () => Math.min(86400, Math.max(0, Math.round((Date.now() - started) / 1000)))
  const remember = id => { try { localStorage.setItem('concur.question.' + userId, id) } catch {} }
  function activate(id) {
    question = records.questions.find(row => row.id === id)
    if (!question) return
    started = Date.now()
    grade = undefined
    selectedSubject = question.subject_id || ''
    remember(id)
  }
  function last() {
    try { return records?.questions.find(row => row.id === localStorage.getItem('concur.question.' + userId)) } catch { return undefined }
  }
  function clear(id) {
    userId = id
    records = undefined
    tab = tabs[0]
    selectedSubject = ''
    question = grade = mock = undefined
    tutor.clear()
  }
  function choices(item, formAction) {
    return `<form data-practice="${formAction}" class="question-choices">
      ${item.options.map((answer, index) => `<label><input type="radio" name="answer" value="${index}" required><span>${escape(answer)}</span></label>`).join('')}
      <button>${formAction === 'mock-answer' ? 'Avançar' : 'Responder'}</button>
    </form>`
  }

  function questionView() {
    const list = records.questions.filter(row => !selectedSubject || row.subject_id === selectedSubject)
    return `<div class="practice-tools">
      <label>Matéria<select id="practice-subject"><option value="">Todas as matérias</option>${subjectOptions()}</select></label>
      <button data-practice="next-question" ${list.length ? '' : 'disabled'}>Praticar</button>
    </div>
    ${question ? `<div class="question-body"><p><strong>${escape(question.prompt)}</strong></p>
      ${grade ? `<p class="notice ${grade.correct ? '' : 'error'}">${grade.correct ? 'Correto.' : 'Erro registrado.'} ${escape(grade.explanation)} <strong>${escape(grade.answer)}</strong></p>
       <button data-practice="next-question">Próxima questão</button>`
       : `<p aria-label="Tempo da questão" data-practice-clock>${clock(nowSeconds())}</p>${choices(question, 'answer')}`}
      ${question.source_page ? `<small>Página ${question.source_page}</small>` : ''}</div>`
      : empty(list.length ? 'Escolha a matéria e comece a praticar.' : 'Adicione questões próprias para começar.')}
    <details><summary>Adicionar questão</summary>
      <form data-practice="question-create">
        <label>Matéria<select name="subject" required><option value="">Selecione</option>${subjectOptions()}</select></label>
        <label>Enunciado<textarea name="prompt" required maxlength="10000"></textarea></label>
        <label>Alternativas, uma por linha<textarea name="options" required maxlength="8000"></textarea></label>
        <label>Número da alternativa correta<input name="correct" type="number" min="1" max="8" required></label>
        <label>Comentário do gabarito<textarea name="explanation" required maxlength="4000"></textarea></label>
        <label>Página da fonte<input name="page" type="number" min="1" max="100000"></label>
        <button>Salvar questão</button>
      </form>
    </details>`
  }
  function mockView() {
    if (mock && !mock.finished) {
      const item = mock.items[mock.index]
      return `<p>Questão ${mock.index + 1} / 70 · <span data-mock-clock>${clock(Math.max(0, Math.ceil((mock.deadline - Date.now()) / 1000)))}</span></p>
      <p><strong>${escape(item.prompt)}</strong></p>${choices(item, 'mock-answer')}
      <button class="secondary" data-practice="mock-finish">Finalizar agora</button>`
    }
    return `<p>70 questões. Específicos valem 1,75. Abaixo de 40, atenção ao corte.</p>
      ${mock?.finished ? `<p class="notice ${mock.score < 40 ? 'error' : ''}">Nota: <strong>${mock.score} / 100</strong>${mock.score < 40 ? ' · Abaixo do mínimo' : ''}</p>
        <details><summary>Gabarito comentado</summary>${mock.items.map((row, index) => `<div class="list-row"><div><strong>${index + 1}. ${escape(row.prompt)}</strong><p>${escape(row.correct_answer)} · ${escape(row.explanation)}</p></div></div>`).join('')}</details>` : ''}
      <form data-practice="mock-start">
        <label>Concurso<select name="contest" required><option value="">Selecione</option>
        ${state().data.contests.filter(row => row.details?.objective_questions === 70).map(row => `<option value="${row.id}">${escape(row.title)}</option>`).join('')}</select></label>
        <button>Iniciar simulado</button>
      </form>
      ${records.mocks.map(item => `<div class="list-row"><strong>${escape(item.title)}</strong><span>${Number(item.score)} pontos</span></div>`).join('')}`
  }
  function errorRows() {
    return records.errors.map(row => `<details ${tutor.has(row.id) ? 'open' : ''}><summary>${escape(row.question || 'Questão registrada')}</summary>
      <p>Resposta: ${escape(row.wrong_answer)}</p><p>Revise: ${escape(row.correct_rule)}</p>
      <button class="secondary" data-practice="tutor" data-value="${row.id}">Explicar erro</button>
      ${tutor.has(row.id) ? `<p class="assistant-answer">${escape(tutor.get(row.id))}</p>` : ''}
    </details>`).join('') || empty('Erros nas questões entram aqui automaticamente.')
  }
  function reviewRows() {
    const due = records.review.filter(row => new Date(row.due_at) <= new Date())
    return due.map(item => {
      const error = records.errors.find(row => row.id === item.error_id)
      return `<details><summary>${escape(error?.question || 'Revisão agendada')}</summary>
        <p>${escape(error?.correct_rule)}</p>
        <div class="material-actions"><button data-practice="review-again" data-value="${item.id}">Rever amanhã</button>
        <button data-practice="review-known" data-value="${item.id}">Lembrei</button></div>
      </details>`
    }).join('') || empty('Nenhuma revisão vencida.')
  }
  function writing(cards) {
    const list = cards ? records.cards : records.notes
    return `<details><summary>${cards ? 'Novo flashcard' : 'Nova anotação'}</summary>
      <form data-practice="${cards ? 'card-create' : 'note-create'}">
        <label>Matéria<select name="subject"><option value="">Sem matéria</option>${subjectOptions()}</select></label>
        <label>Tópico<select name="topic"><option value="">Sem tópico</option>${topicOptions()}</select></label>
        <label>${cards ? 'Frente' : 'Título'}<input name="front" required maxlength="180"></label>
        <label>${cards ? 'Verso' : 'Anotação'}<textarea name="back" required maxlength="10000"></textarea></label>
        <button>Salvar</button>
      </form>
    </details>${list.map(row => `<details><summary>${escape(cards ? row.front : row.title)}</summary>
      <p>${escape(cards ? row.back : row.body)}</p></details>`).join('') || empty(cards ? 'Adicione um flashcard para revisar.' : 'Guarde suas anotações por matéria e tópico.')}`
  }
  function syllabus() {
    const completed = new Set(records.completed.filter(row => row.done).map(row => row.topic_id))
    return `<details><summary>Adicionar tópico</summary><form data-practice="topic-create">
      <label>Matéria<select name="subject" required><option value="">Selecione</option>${subjectOptions()}</select></label>
      <label>Tópico<input name="title" required maxlength="180"></label><button>Salvar tópico</button></form></details>
      <details><summary>Adicionar matéria</summary><form data-practice="subject-create">
      <label>Concurso<select name="contest" required><option value="">Selecione</option>${state().data.contests.map(row => `<option value="${row.id}">${escape(row.title)}</option>`).join('')}</select></label>
      <label>Matéria<input name="title" required maxlength="180"></label>
      <label>Peso<input name="weight" type="number" step=".25" min=".25" max="20" value="1" required></label>
      <button>Salvar matéria</button></form></details>
      ${subjects().map(subject => {
        const topics = records.topics.filter(row => row.subject_id === subject.id)
        const done = topics.filter(row => completed.has(row.id)).length
        return topics.length ? `<details><summary>${escape(subject.name)} <small>${done} de ${topics.length}</small></summary>
          ${topics.map(row => `<div class="list-row"><span>${escape(row.title)}</span><button class="secondary" data-practice="topic-toggle" data-value="${row.id}">${completed.has(row.id) ? 'Reabrir' : 'Concluir'}</button></div>`).join('')}</details>` : ''
      }).join('') || empty('Adicione tópicos para acompanhar o edital.')}`
  }
  function statistics() {
    const lessons = new Map(records.questions.map(row => [row.id, row.subject_id]))
    const totals = new Map()
    for (const attempt of records.attempts) {
      const subject = lessons.get(attempt.question_id)
      if (!subject) continue
      const row = totals.get(subject) || { total: 0, correct: 0 }
      row.total++
      row.correct += Number(attempt.correct)
      totals.set(subject, row)
    }
    return `<h2>Acertos por matéria</h2>${[...totals].map(([id, row]) => `<div class="list-row">
      <strong>${escape(subjects().find(s => s.id === id)?.name)}</strong>
      <span>${row.correct} / ${row.total} · ${Math.round(row.correct / row.total * 100)}%</span></div>`).join('') || empty('Responda a questões para ter estatísticas.')}
      <h2>Histórico de simulados</h2>${records.mocks.map(row => `<div class="list-row">
        <strong>${escape(new Date(row.taken_at).toLocaleDateString('pt-BR'))}</strong><span>${Number(row.score)} pontos</span></div>`).join('') || empty('Nenhum simulado concluído.')}`
  }
  function view() {
    if (!records) return '<button data-practice="practice-load">Carregar estudos</button>'
    const content = {
      Questões: questionView, Simulado: mockView, 'Caderno de erros': errorRows, Revisões: reviewRows,
      Flashcards: () => writing(true), Anotações: () => writing(false), Edital: syllabus, Estatísticas: statistics,
    }
    return `<div class="study-tabs" aria-label="Ferramentas">${tabs.map(label => `<button class="secondary" data-practice="tab" data-value="${label}" aria-pressed="${tab === label}">${label}</button>`).join('')}</div>
    <section class="panel"><h2>${tab}</h2>${content[tab]()}</section>`
  }

  async function finishMock() {
    if (!mock || mock.finished) return
    const progress = mock
    const score = progress.items.reduce((n, row, index) =>
      n + (row.correct_answer === progress.answers[index] ? row.weight : 0), 0)
    const { error } = await client().from('simulados').insert({
      id: progress.id, contest_id: progress.contest, title: 'Simulado de 70 questões', score, status: 'done',
    })
    if (error && error.code !== '23505') throw new Error('Não foi possível salvar o simulado. Tente novamente.')
    progress.score = score
    progress.finished = true
    await refresh()
  }

  async function submit(action, form) {
    const db = client()
    const get = name => String(form.get(name) ?? '').trim()
    if (action === 'question-create') {
      const options = get('options').split(/\r?\n/).map(value => value.trim()).filter(Boolean)
      const correct = options[Number(get('correct')) - 1]
      if (options.length < 2 || options.length > 8 || !correct || new Set(options).size !== options.length) throw new Error('Informe 2 a 8 alternativas distintas e a posição da correta.')
      await read(db.from('ai_questions').insert({ subject_id: get('subject'), question: get('prompt'), options,
        correct_answer: correct, explanation: get('explanation'), model: 'manual', source_page: Number(get('page')) || null }))
    } else if (action === 'answer') {
      if (!question || grade) return
      const [result] = await read(db.rpc('concur_answer_question', { question_id_input: question.id,
        chosen: question.options[Number(get('answer'))], seconds_spent: nowSeconds() }))
      grade = result
    } else if (action === 'mock-start') {
      const contest = state().data.contests.find(row => row.id === get('contest') && row.details?.objective_questions === 70)
      if (!contest) throw new Error('Escolha um concurso com formato de 70 questões.')
      const weights = new Map(subjects().filter(row => row.contest_id === contest.id).map(row => [row.id, Number(row.point_weight)]))
      const pool = records.questions.filter(row => weights.has(row.subject_id)).map(row => ({ ...row, weight: weights.get(row.subject_id) }))
      const basic = pool.filter(row => row.weight === 1)
      const specific = pool.filter(row => row.weight === 1.75)
      if (basic.length < 30 || specific.length < 40) throw new Error('Adicione 30 questões de peso 1 e 40 questões específicas de peso 1,75 antes de iniciar.')
      mock = { id: crypto.randomUUID(), contest: contest.id,
        items: [...basic.slice(0, 30), ...specific.slice(0, 40)], index: 0, answers: [],
        deadline: Date.now() + (contest.duration_minutes ?? 270) * 60000 }
    } else if (action === 'mock-answer') {
      if (!mock || mock.finished) return
      if (Date.now() >= mock.deadline) return finishMock()
      mock.answers[mock.index] = mock.items[mock.index].options[Number(get('answer'))]
      if (mock.index === 69) await finishMock()
      else mock.index++
    } else if (action === 'note-create' || action === 'card-create') {
      const topic = records.topics.find(row => row.id === get('topic'))
      const linked = { subject_id: topic?.subject_id || get('subject') || null, topic_id: topic?.id || null }
      if (action === 'card-create') await read(db.from('flashcards').insert({ ...linked, front: get('front'), back: get('back') }))
      else await read(db.from('notes').insert({ ...linked, title: get('front'), body: get('back') }))
    } else if (action === 'topic-create') {
      await read(db.from('topics').insert({ subject_id: get('subject'), title: get('title') }))
    } else if (action === 'subject-create') {
      await read(db.from('contest_subjects').insert({ contest_id: get('contest'), name: get('title'), area: 'Estudos', point_weight: Number(get('weight')) }))
      await state().loadData()
    }
    await refresh()
  }

  async function click(action, id) {
    if (action === 'practice-load') return refresh()
    if (action === 'tab') { if (tabs.includes(id)) tab = id; return }
    if (action === 'continue-question') { tab = tabs[0]; activate(id); return }
    if (action === 'next-question') {
      const list = records.questions.filter(row => !selectedSubject || row.subject_id === selectedSubject)
      activate(list[(list.findIndex(row => row.id === question?.id) + 1) % list.length]?.id)
      return
    }
    if (action === 'mock-finish') return finishMock()
    if (action === 'tutor') {
      const row = records.errors.find(item => item.id === id)
      if (!row) return
      const prompt = ('Explique o erro em português e dê um exemplo curto, com base no gabarito. Questão: '
        + row.question + ' Resposta marcada: ' + row.wrong_answer + ' Gabarito: ' + row.correct_rule).slice(0, 1950)
      const result = await state().requestApi({ action: 'assistant', prompt }).catch(() => null)
      tutor.set(id, result?.answer || 'Tutor indisponível no momento. Use a explicação do gabarito acima.')
      return
    }
    if (action === 'topic-toggle') {
      const done = records.completed.some(row => row.topic_id === id && row.done)
      await read(client().from('topic_progress').upsert({ topic_id: id, user_id: userId, done: !done }))
    } else if (action === 'review-again' || action === 'review-known') {
      const row = records.review.find(item => item.id === id)
      if (!row) return
      const count = action === 'review-known' ? row.success_count + 1 : 0
      const days = stages[Math.min(count, stages.length - 1)]
      await read(client().from('review_queue').update({ success_count: count, due_at: new Date(Date.now() + days * 86400000).toISOString() }).eq('id', id))
    }
    await refresh()
  }

  function tick() {
    const questionClock = document.querySelector('[data-practice-clock]')
    if (questionClock) questionClock.textContent = clock(nowSeconds())
    const mockClock = document.querySelector('[data-mock-clock]')
    if (mockClock && mock && !mock.finished) {
      mockClock.textContent = clock(Math.max(0, Math.ceil((mock.deadline - Date.now()) / 1000)))
      if (Date.now() >= mock.deadline && !mock.expired) {
        mock.expired = true
        notify(finishMock, () => { mock.expired = false })
      }
    }
  }
  return { clear, refresh, view, submit, click, tick, last, due: () => records?.review.filter(row => new Date(row.due_at) <= new Date()).length ?? 0, questions: () => records?.questions ?? [],
    filter: value => { selectedSubject = value; question = grade = undefined } }
}
