import {once} from 'node:events'
import type {IncomingMessage, ServerResponse} from 'node:http'
import {context, reddit, redis} from '@devvit/web/server'
import type {
  PartialJsonValue,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared'
import {
  type CommentReq,
  type CommentRsp,
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type FlairRsp,
  type GameState,
  type SubmitReq,
} from '../shared/api.ts'
import {
  type Diag,
  diagsOf,
  emptyStats,
  finishDay,
  grade,
  isDone,
  MAX_ATTEMPTS,
  OBJECTIVES,
  points,
  puzzleFor,
  solve,
  todayDay,
} from '../shared/puzzle.ts'
import {
  addScore,
  getAttempts,
  getCommunity,
  getLeaderboard,
  getRank,
  getStats,
  kDayPost,
  recordFinish,
  setAttempts,
  setStats,
} from './db.ts'

type AnyRsp =
  | GameState
  | CommentRsp
  | FlairRsp
  | UiResponse
  | TriggerResponse
  | ErrorRsp

export async function onReq(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  try {
    await route(reqMsg, rspMsg)
  } catch (err) {
    const msg = `server error; ${err instanceof Error ? err.stack : err}`
    console.error(msg)
    writeJson<ErrorRsp>(500, {error: 'server error', status: 500}, rspMsg)
  }
}

async function route(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  const endpoint = reqMsg.url?.slice(1).split('?')[0] as Endpoint
  const method = EndpointMethod[endpoint]

  let rsp: AnyRsp
  if (method !== reqMsg.method) {
    rsp = {error: 'not found', status: 404}
  } else {
    switch (endpoint) {
      case Endpoint.Init:
        rsp = await state(postDay())
        break
      case Endpoint.Submit:
        rsp = await routeSubmit(await readJson<SubmitReq>(reqMsg))
        break
      case Endpoint.Comment:
        rsp = await routeComment(await readJson<CommentReq>(reqMsg))
        break
      case Endpoint.Flair:
        rsp = await routeFlair()
        break
      case Endpoint.OnMenuNewPost: {
        const post = await createDailyPost(todayDay(), true)
        rsp = {
          showToast: {text: 'Today’s JewelCut is live.', appearance: 'success'},
          navigateTo: post,
        }
        break
      }
      case Endpoint.OnAppInstall:
      case Endpoint.OnDailyPost:
        await createDailyPost(todayDay(), false)
        rsp = {}
        break
      default:
        endpoint satisfies never
        rsp = {error: 'not found', status: 404}
        break
    }
  }

  writeJson<PartialJsonValue>('status' in rsp ? rsp.status : 200, rsp, rspMsg)
}

/** The puzzle day a post is bound to (archive posts keep their own day). */
function postDay(): number {
  const d = (context.postData as {day?: unknown} | undefined)?.day
  return typeof d === 'number' && Number.isInteger(d) ? d : todayDay()
}

async function state(day: number): Promise<GameState> {
  const user = context.username ?? null
  const attempts = user ? await getAttempts(day, user) : []
  const p = puzzleFor(day)
  const done = isDone(attempts)
  return {
    day,
    username: user,
    attempts,
    stats: user ? await getStats(user) : emptyStats(),
    community: await getCommunity(day),
    leaderboard: await getLeaderboard(day),
    myRank: user ? await getRank(day, user) : null,
    jewel: done ? diagsOf(p.pts.length, solve(p).bestTris) : null,
    isToday: day === todayDay(),
  }
}

function cleanDiags(raw: unknown): Diag[] | null {
  if (!Array.isArray(raw) || raw.length > 20) return null
  const out: Diag[] = []
  for (const d of raw) {
    if (!Array.isArray(d) || d.length !== 2) return null
    const [a, b] = d
    if (!Number.isInteger(a) || !Number.isInteger(b)) return null
    out.push([a as number, b as number])
  }
  return out
}

async function routeSubmit(req: SubmitReq): Promise<GameState | ErrorRsp> {
  const user = context.username
  if (!user) return {error: 'log in to save your score', status: 401}
  const day = postDay()
  if (day > todayDay()) return {error: 'not yet', status: 400}
  const diags = cleanDiags(req?.diags)
  if (!diags) return {error: 'bad cuts', status: 400}
  const p = puzzleFor(day)
  const attempts = await getAttempts(day, user)
  if (isDone(attempts)) return state(day)
  const res = grade(p, diags)
  if (!res) return {error: 'that is not a full triangulation', status: 400}
  attempts.push(res)
  await setAttempts(day, user, attempts.slice(0, MAX_ATTEMPTS))
  if (isDone(attempts)) {
    await setStats(user, finishDay(await getStats(user), day, attempts))
    await recordFinish(day, attempts)
    await addScore(day, user, points(attempts))
  }
  return state(day)
}

async function routeComment(req: CommentReq): Promise<CommentRsp | ErrorRsp> {
  const user = context.username
  const postId = context.postId
  if (!user || !postId) return {error: 'log in first', status: 401}
  const attempts = await getAttempts(postDay(), user)
  if (!isDone(attempts)) return {error: 'finish the puzzle first', status: 400}
  // Only the generated share card is allowed, never arbitrary text.
  const text = String(req?.text ?? '').slice(0, 300)
  if (!/^JewelCut #\d+/.test(text)) return {error: 'bad text', status: 400}
  const c = await reddit.submitComment({id: postId, text, runAs: 'USER'})
  return {ok: true, url: c.permalink}
}

async function routeFlair(): Promise<FlairRsp | ErrorRsp> {
  const user = context.username
  const sub = context.subredditName
  if (!user || !sub) return {error: 'log in first', status: 401}
  const s = await getStats(user)
  const text = `💎 ${s.jewels} · 🔥 ${s.streak}-day streak`
  await reddit.setUserFlair({
    subredditName: sub,
    username: user,
    text,
    backgroundColor: '#3b1d8f',
    textColor: 'light',
  })
  return {ok: true, text}
}

async function createDailyPost(day: number, force: boolean): Promise<string> {
  const existing = await redis.get(kDayPost(day))
  if (existing && !force) return existing
  const p = puzzleFor(day)
  const o = OBJECTIVES[p.objective]
  const post = await reddit.submitCustomPost({
    title: `JewelCut #${p.number} · ${o.name} · ${p.dateLabel}`,
    postData: {day},
    textFallback: {
      text: `Today's gem: ${o.goal} Open this post on the Reddit app or new Reddit to play.`,
    },
  })
  await redis.set(kDayPost(day), post.url)
  return post.url
}

async function readJson<T>(reqMsg: IncomingMessage): Promise<T> {
  const chunks: Uint8Array[] = []
  reqMsg.on('data', chunk => chunks.push(chunk))
  await once(reqMsg, 'end')
  const s = `${Buffer.concat(chunks)}`
  return (s ? JSON.parse(s) : {}) as T
}

function writeJson<T extends PartialJsonValue>(
  status: number,
  json: Readonly<T>,
  rsp: ServerResponse,
): void {
  const body = JSON.stringify(json)
  const len = Buffer.byteLength(body)
  rsp.writeHead(status, {
    'Content-Length': len,
    'Content-Type': 'application/json',
  })
  rsp.end(body)
}
