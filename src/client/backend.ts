import type {GameState} from '../shared/api.ts'
import {
  type AttemptResult,
  type Diag,
  diagsOf,
  emptyStats,
  finishDay,
  grade,
  isDone,
  MAX_ATTEMPTS,
  puzzleFor,
  type Stats,
  solve,
  todayDay,
} from '../shared/puzzle.ts'

export interface Backend {
  init(): Promise<GameState>
  submit(diags: Diag[]): Promise<GameState>
}

export type Platform = {
  kind: 'reddit' | 'web'
  backend: Backend
  share(text: string): Promise<'shared' | 'copied' | 'failed'>
  comment?: (text: string) => Promise<boolean>
  flair?: () => Promise<string | null>
  toast?: (text: string) => void
}

/** Plays entirely on-device. Used by the web build and for logged-out Redditors. */
export class LocalBackend implements Backend {
  readonly day: number
  readonly prefix: string
  constructor(day = todayDay(), prefix = 'jewelcut') {
    this.day = day
    this.prefix = prefix
  }
  private get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(`${this.prefix}:${k}`)
      return v ? (JSON.parse(v) as T) : d
    } catch {
      return d
    }
  }
  private set(k: string, v: unknown): void {
    try {
      localStorage.setItem(`${this.prefix}:${k}`, JSON.stringify(v))
    } catch {
      /* storage unavailable: keep playing in memory */
    }
  }
  private mem = new Map<string, unknown>()
  private load<T>(k: string, d: T): T {
    return (this.mem.get(k) as T) ?? this.get(k, d)
  }
  private save(k: string, v: unknown): void {
    this.mem.set(k, v)
    this.set(k, v)
  }
  private state(): GameState {
    const attempts = this.load<AttemptResult[]>(`att:${this.day}`, [])
    const p = puzzleFor(this.day)
    const done = isDone(attempts)
    return {
      day: this.day,
      username: null,
      attempts,
      stats: {...emptyStats(), ...this.load<Stats>('stats', emptyStats())},
      community: {players: 0, jewels: 0, hist: [0, 0, 0, 0]},
      leaderboard: [],
      myRank: null,
      jewel: done ? diagsOf(p.pts.length, solve(p).bestTris) : null,
      isToday: this.day === todayDay(),
    }
  }
  async init(): Promise<GameState> {
    return this.state()
  }
  async submit(diags: Diag[]): Promise<GameState> {
    const attempts = this.load<AttemptResult[]>(`att:${this.day}`, [])
    if (isDone(attempts)) return this.state()
    const r = grade(puzzleFor(this.day), diags)
    if (!r) throw Error('not a full triangulation')
    attempts.push(r)
    this.save(`att:${this.day}`, attempts.slice(0, MAX_ATTEMPTS))
    if (isDone(attempts)) {
      const st = {...emptyStats(), ...this.load<Stats>('stats', emptyStats())}
      this.save('stats', finishDay(st, this.day, attempts))
    }
    return this.state()
  }
}
