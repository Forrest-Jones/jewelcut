import {requestExpandedMode} from '@devvit/web/client'
import type {GameState} from '../shared/api.ts'
import {Endpoint} from '../shared/api.ts'
import {
  GRADE_EMOJI,
  isDone,
  OBJECTIVES,
  points,
  puzzleFor,
  todayDay,
} from '../shared/puzzle.ts'
import {call} from './api.ts'
import {drawPreview} from './preview.ts'

const btn = document.getElementById('start-btn') as HTMLButtonElement
btn.addEventListener('click', ev => requestExpandedMode(ev, 'game'))

function render(day: number, s?: GameState): void {
  const p = puzzleFor(day)
  const o = OBJECTIVES[p.objective]
  ;(document.getElementById('sp-num') as HTMLElement).textContent =
    `#${p.number} · ${p.dateLabel}`
  ;(document.getElementById('sp-goal') as HTMLElement).textContent =
    `${o.name}: ${o.goal}`
  drawPreview(document.getElementById('sp-gem') as HTMLCanvasElement, p)
  const meta = document.getElementById('sp-meta') as HTMLElement
  if (!s) return
  const bits: string[] = []
  if (s.community.players)
    bits.push(
      `${s.community.players} cutter${s.community.players === 1 ? '' : 's'} today`,
    )
  if (s.stats.streak) bits.push(`your streak ${s.stats.streak}🔥`)
  meta.textContent = bits.join(' · ')
  if (isDone(s.attempts)) {
    btn.textContent = `${s.attempts.map(a => GRADE_EMOJI[a.grade]).join('')}  ${points(s.attempts)} pts · See results`
  } else if (s.attempts.length) btn.textContent = 'Continue cutting'
}

render(todayDay())
call<GameState>(Endpoint.Init)
  .then(s => render(s.day, s))
  .catch(err => console.warn('splash init', err))
