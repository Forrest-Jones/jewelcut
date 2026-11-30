import type {CommentRsp, FlairRsp, GameState} from '../shared/api.ts'
import {Endpoint} from '../shared/api.ts'
import type {Diag} from '../shared/puzzle.ts'
import {type Backend, LocalBackend} from './backend.ts'

export class HttpError extends Error {
  status: number
  constructor(status: number, msg: string) {
    super(msg)
    this.status = status
  }
}

export async function call<T>(ep: string, body?: unknown): Promise<T> {
  const rsp = await fetch(ep, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {Accept: 'application/json', 'Content-Type': 'application/json'},
    ...(body === undefined ? {} : {body: JSON.stringify(body)}),
  })
  if (!rsp.ok) {
    const t = await rsp.text().catch(() => '')
    throw new HttpError(rsp.status, `HTTP ${rsp.status}: ${t}`)
  }
  return (await rsp.json()) as T
}

/** Talks to the Devvit server; logged-out viewers fall back to on-device play. */
export class DevvitBackend implements Backend {
  private local: LocalBackend | null = null
  async init(): Promise<GameState> {
    const s = await call<GameState>(Endpoint.Init)
    if (!s.username) {
      this.local = new LocalBackend(s.day, 'jewelcut-guest')
      const l = await this.local.init()
      return {...l, community: s.community, leaderboard: s.leaderboard}
    }
    return s
  }
  async submit(diags: Diag[]): Promise<GameState> {
    if (this.local) return this.local.submit(diags)
    return call<GameState>(Endpoint.Submit, {diags})
  }
}

export const postComment = async (text: string): Promise<boolean> =>
  (await call<CommentRsp>(Endpoint.Comment, {text}).catch(() => ({ok: false})))
    .ok

export const wearFlair = async (): Promise<string | null> =>
  (
    await call<FlairRsp>(Endpoint.Flair, {}).catch(() => ({
      ok: false,
      text: undefined,
    }))
  ).text ?? null
