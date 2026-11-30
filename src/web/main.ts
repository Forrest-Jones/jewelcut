import {LocalBackend} from '../client/backend.ts'
import {startGame} from '../client/ui.ts'
import {EPOCH_DAY, todayDay} from '../shared/puzzle.ts'

// ?n=12 replays puzzle #12 (past puzzles only)
const q = new URLSearchParams(location.search)
const nParam = Number(q.get('n'))
const day =
  Number.isInteger(nParam) &&
  nParam >= 1 &&
  EPOCH_DAY + nParam - 1 <= todayDay()
    ? EPOCH_DAY + nParam - 1
    : todayDay()

void startGame(document.getElementById('root') as HTMLElement, {
  kind: 'web',
  backend: new LocalBackend(day),
  async share(text) {
    const full = `${text}\n${location.origin}${location.pathname}`
    try {
      if (navigator.share) {
        await navigator.share({text: full})
        return 'shared'
      }
    } catch {
      /* fall through to clipboard */
    }
    try {
      await navigator.clipboard.writeText(full)
      return 'copied'
    } catch {
      return 'failed'
    }
  },
})
