import type {AttemptResult, Diag, Stats} from './puzzle.ts'

/** Generic error detail for all responses. */
export type ErrorRsp = {error: string; status: number}

export type Community = {
  players: number
  jewels: number
  /** finishes by attempt: [jewel on 1, jewel on 2, jewel on 3, no jewel] */
  hist: [number, number, number, number]
}
export type LeaderRow = {name: string; points: number}

export type GameState = {
  day: number
  username: string | null
  attempts: AttemptResult[]
  stats: Stats
  community: Community
  leaderboard: LeaderRow[]
  myRank: number | null
  /** Only revealed once the day is finished. */
  jewel: Diag[] | null
  isToday: boolean
}

export type InitRsp = GameState
export type SubmitReq = {diags: Diag[]}
export type SubmitRsp = GameState
export type CommentReq = {text: string}
export type CommentRsp = {ok: boolean; url?: string}
export type FlairRsp = {ok: boolean; text?: string}

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  Init: 'api/init',
  Submit: 'api/submit',
  Comment: 'api/comment',
  Flair: 'api/flair',
  OnAppInstall: 'internal/on/app/install',
  OnMenuNewPost: 'internal/on/menu/new-post',
  OnDailyPost: 'internal/scheduler/daily-post',
} as const

export const EndpointMethod = {
  [Endpoint.Init]: 'GET',
  [Endpoint.Submit]: 'POST',
  [Endpoint.Comment]: 'POST',
  [Endpoint.Flair]: 'POST',
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnMenuNewPost]: 'POST',
  [Endpoint.OnDailyPost]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}
