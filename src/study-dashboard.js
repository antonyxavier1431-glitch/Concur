const dateKey = date => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Cuiaba' }).format(date)
const dateLabel = key => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(key + 'T12:00:00Z'))

function shiftDay(day, offset) {
  const date = new Date(day + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function studyCalendar(sessions) {
  const today = dateKey(new Date())
  const minutes = new Map()
  for (const session of sessions) {
    const day = dateKey(new Date(session.started_at))
    const duration = Math.round((new Date(session.ended_at) - new Date(session.started_at)) / 60000)
    if (duration > 0) minutes.set(day, (minutes.get(day) || 0) + duration)
  }

  let best = 0
  let run = 0
  let previous
  for (const day of [...minutes.keys()].sort()) {
    run = previous && shiftDay(previous, 1) === day ? run + 1 : 1
    best = Math.max(best, run)
    previous = day
  }
  let last = minutes.has(today) ? today : shiftDay(today, -1)
  let current = 0
  while (minutes.has(last)) {
    current++
    last = shiftDay(last, -1)
  }

  const sundayOffset = new Date(today + 'T12:00:00Z').getUTCDay()
  const start = shiftDay(today, -sundayOffset - 51 * 7)
  const months = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
  function half(offset) {
    const first = shiftDay(start, offset * 7)
    const cells = Array.from({ length: 26 * 7 }, (_, index) => {
      const day = shiftDay(first, index)
      const value = minutes.get(day) || 0
      const level = value >= 120 ? 4 : value >= 60 ? 3 : value >= 30 ? 2 : value > 0 ? 1 : 0
      return day > today
        ? '<span class="heat-cell future"></span>'
        : `<span class="heat-cell heat-${level}" title="${dateLabel(day)} · ${value} min"></span>`
    }).join('')
    const labels = Array.from({ length: 26 }, (_, week) => {
      const day = shiftDay(first, 7 * week)
      if (week > 0 && day.slice(5, 7) === shiftDay(first, 7 * week - 7).slice(5, 7)) return ''
      return `<span style="grid-column:${week + 1}">${months.format(new Date(day + 'T12:00Z'))}</span>`
    }).join('')
    return `<div class="heat-band"><div class="heat-months">${labels}</div>
      <div class="heat-labels"><span>Seg</span><span>Qua</span><span>Sex</span></div><div class="heat-grid">${cells}</div></div>`
  }
  return `<section class="panel study-calendar"><h2>Dias estudados</h2>
    <p>Sequência atual <strong>${current}</strong> · Melhor <strong>${best}</strong></p>
    <div class="heat-bands" role="img" aria-label="52 semanas de estudo. Sequência atual: ${current} dias. Melhor: ${best} dias.">
      ${half(0)}${half(26)}
    </div>
  </section>`
}

export function todaySummary(data, escape, goal = 0) {
  const today = dateKey(new Date())
  const weeklyStart = shiftDay(today, -6)
  const weeklyMinutes = data.sessions.reduce((total, row) => dateKey(new Date(row.started_at)) >= weeklyStart
    ? total + Math.round((new Date(row.ended_at) - new Date(row.started_at)) / 60000) : total, 0)
  const next = data.agenda.filter(row => row.day >= today && !row.done).slice(0, 3)
  const entered = new Set(data.enrollments.map(row => row.contest_id))
  const weighted = data.subjects.filter(row => entered.has(row.contest_id))
    .sort((a, b) => Number(b.point_weight) - Number(a.point_weight) || a.name.localeCompare(b.name, 'pt-BR'))
  const exam = data.contests.map(row => row.details?.exam_date || row.exam_at?.slice(0, 10)).filter(day => day && day >= today).sort()[0]
  const countdown = exam ? Math.round((new Date(exam + 'T12:00Z') - new Date(today + 'T12:00Z')) / 86400000) : null
  const target = weighted.length && weighted[new Date(today + 'T12:00Z').getUTCDay() % Math.min(weighted.length, 3)]
  return `<section class="panel"><h2>Plano de hoje</h2>
    ${target ? `<p>Priorize <strong>${escape(target.name)}</strong> (peso ${Number(target.point_weight).toLocaleString('pt-BR')}).</p>` : '<p>Adicione um concurso ao plano para receber sugestões por matéria.</p>'}
    ${next.map(item => `<div class="list-row"><strong>${escape(item.title)}</strong><small>${dateLabel(item.day)}</small></div>`).join('')}
    <p><strong>${weeklyMinutes} min</strong> estudados nos últimos sete dias${goal ? ` de ${goal} min da meta` : ''}.${countdown !== null ? ` · ${countdown === 0 ? 'Prova hoje' : `${countdown} dias para a prova`}.` : ''}</p>
  </section>`
}
