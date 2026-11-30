import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo, Server} from 'node:net'
import {after, before, beforeEach, test} from 'node:test'
import {type Context, redis, runWithContext} from '@devvit/web/server'
import {Endpoint, type ErrorRsp, type GameState} from '../shared/api.ts'
import {
  diagsOf,
  EPOCH_DAY,
  puzzleFor,
  solve,
  todayDay,
} from '../shared/puzzle.ts'
import {onReq} from './server.ts'

// --- tiny in-memory redis ---
const kv = new Map<string, string>()
const hs = new Map<string, Map<string, string>>()
const zs = new Map<string, Map<string, number>>()
const r = redis as unknown as Record<string, unknown>
const saved: Record<string, unknown> = {}
const fake: Record<string, unknown> = {
  get: async (k: string) => kv.get(k),
  set: async (k: string, v: string) => {
    kv.set(k, v)
    return 'OK'
  },
  hGetAll: async (k: string) => Object.fromEntries(hs.get(k) ?? []),
  hIncrBy: async (k: string, f: string, v: number) => {
    const h = hs.get(k) ?? new Map()
    hs.set(k, h)
    const n = Number(h.get(f) ?? 0) + v
    h.set(f, String(n))
    return n
  },
  zAdd: async (k: string, ...m: {member: string; score: number}[]) => {
    const z = zs.get(k) ?? new Map()
    zs.set(k, z)
    for (const x of m) z.set(x.member, x.score)
    return m.length
  },
  zRange: async (k: string, a: number, b: number) =>
    [...(zs.get(k) ?? new Map()).entries()]
      .sort((x, y) => y[1] - x[1])
      .slice(a, b + 1)
      .map(([member, score]) => ({member, score})),
  zRank: async (k: string, m: string) => {
    const s = [...(zs.get(k) ?? new Map()).entries()].sort(
      (x, y) => x[1] - y[1],
    )
    const i = s.findIndex(e => e[0] === m)
    return i < 0 ? undefined : i
  },
  zCard: async (k: string) => zs.get(k)?.size ?? 0,
}

let server: Server
let url: string
let user: string | undefined = 'alice'
let postData: {day: number} | undefined

before(async () => {
  for (const k of Object.keys(fake)) {
    saved[k] = r[k]
    r[k] = fake[k]
  }
  server = createServer(async (req, rsp) => {
    await runWithContext(
      {
        appName: 'jewelcut',
        postId: 't3_123',
        userId: 't2_1',
        username: user,
        postData,
        subredditName: 'jewelcut_dev',
      } as unknown as Context,
      () => onReq(req, rsp),
    )
  })
  await new Promise<void>(res => server.listen(0, '127.0.0.1', () => res()))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(async () => {
  for (const k of Object.keys(saved)) r[k] = saved[k]
  await new Promise<void>(res => server.close(() => res()))
})
beforeEach(() => {
  kv.clear()
  hs.clear()
  zs.clear()
  user = 'alice'
  postData = undefined
})

const post = (ep: string, body: unknown): Promise<Response> =>
  fetch(`${url}/${ep}`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  })

test('init returns a fresh state for today', async () => {
  const rsp = await fetch(`${url}/${Endpoint.Init}`)
  assert.equal(rsp.status, 200)
  const s = (await rsp.json()) as GameState
  assert.equal(s.day, todayDay())
  assert.equal(s.username, 'alice')
  assert.deepEqual(s.attempts, [])
  assert.equal(s.jewel, null)
})

test('jewel on first try finishes the day, scores 150 and updates stats + leaderboard', async () => {
  const day = todayDay()
  const p = puzzleFor(day)
  const best = diagsOf(p.pts.length, solve(p).bestTris)
  const s = (await (
    await post(Endpoint.Submit, {diags: best})
  ).json()) as GameState
  assert.equal(s.attempts.length, 1)
  assert.equal(s.attempts[0]?.jewel, true)
  assert.equal(s.stats.streak, 1)
  assert.equal(s.community.players, 1)
  assert.equal(s.community.hist[0], 1)
  assert.deepEqual(s.leaderboard, [{name: 'alice', points: 150}])
  assert.equal(s.myRank, 1)
  assert.ok(s.jewel)
  // further submissions are ignored
  const again = (await (
    await post(Endpoint.Submit, {diags: best})
  ).json()) as GameState
  assert.equal(again.attempts.length, 1)
})

test('three non-jewel tries end the day', async () => {
  const day = todayDay()
  const p = puzzleFor(day)
  const n = p.pts.length
  const fan = Array.from({length: n - 3}, (_, i) => [0, i + 2])
  const bestKey = JSON.stringify(
    diagsOf(n, solve(p).bestTris)
      .map(d => d.join('-'))
      .sort(),
  )
  let found = null as null | number[][]
  for (let k = 0; k < n && !found; k++) {
    const f = Array.from({length: n - 3}, (_, i) =>
      [k, (k + i + 2) % n].sort((a, b) => a - b),
    )
    if (JSON.stringify(f.map(d => d.join('-')).sort()) !== bestKey) found = f
  }
  const diags = found ?? fan
  let s: GameState | undefined
  for (let i = 0; i < 3; i++)
    s = (await (await post(Endpoint.Submit, {diags})).json()) as GameState
  assert.equal(s?.attempts.length, 3)
  assert.equal(s?.community.hist[3], 1)
  assert.ok(s?.jewel)
})

test('rejects crossing cuts and logged-out submits', async () => {
  const bad = await post(Endpoint.Submit, {
    diags: [
      [0, 2],
      [1, 3],
      [0, 4],
      [0, 5],
    ],
  })
  assert.equal(bad.status, 400)
  user = undefined
  const anon = await post(Endpoint.Submit, {diags: [[0, 2]]})
  assert.equal(anon.status, 401)
})

test('archive posts keep their own day and future days are refused', async () => {
  postData = {day: EPOCH_DAY}
  const s = (await (await fetch(`${url}/${Endpoint.Init}`)).json()) as GameState
  assert.equal(s.day, EPOCH_DAY)
  postData = {day: todayDay() + 5}
  const f = await post(Endpoint.Submit, {diags: [[0, 2]]})
  assert.equal(f.status, 400)
})

test('comment only accepts the generated share card', async () => {
  const rsp = await post(Endpoint.Comment, {text: 'buy my stuff'})
  assert.equal(rsp.status, 400)
  assert.deepEqual<ErrorRsp>((await rsp.json()) as ErrorRsp, {
    error: 'finish the puzzle first',
    status: 400,
  })
})

test('404 and wrong method', async () => {
  assert.equal((await fetch(url)).status, 404)
  assert.equal((await fetch(`${url}/${Endpoint.Submit}`)).status, 404)
})
