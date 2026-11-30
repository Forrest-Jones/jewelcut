import {redis} from '@devvit/web/server'
import type {Community, LeaderRow} from '../shared/api.ts'
import {type AttemptResult, emptyStats, type Stats} from '../shared/puzzle.ts'

const kAttempts = (day: number, user: string): string => `att:${day}:${user}`
const kStats = (user: string): string => `stats:${user}`
const kComm = (day: number): string => `comm:${day}`
const kLb = (day: number): string => `lb:${day}`
export const kDayPost = (day: number): string => `post:${day}`

export async function getAttempts(
  day: number,
  user: string,
): Promise<AttemptResult[]> {
  const raw = await redis.get(kAttempts(day, user))
  return raw ? (JSON.parse(raw) as AttemptResult[]) : []
}
export async function setAttempts(
  day: number,
  user: string,
  a: AttemptResult[],
): Promise<void> {
  await redis.set(kAttempts(day, user), JSON.stringify(a))
}

export async function getStats(user: string): Promise<Stats> {
  const raw = await redis.get(kStats(user))
  return raw ? {...emptyStats(), ...(JSON.parse(raw) as Stats)} : emptyStats()
}
export async function setStats(user: string, s: Stats): Promise<void> {
  await redis.set(kStats(user), JSON.stringify(s))
}

export async function getCommunity(day: number): Promise<Community> {
  const h = await redis.hGetAll(kComm(day))
  const n = (k: string): number => Number(h[k] ?? 0)
  return {
    players: n('players'),
    jewels: n('jewels'),
    hist: [n('h0'), n('h1'), n('h2'), n('h3')],
  }
}
export async function recordFinish(
  day: number,
  attempts: AttemptResult[],
): Promise<void> {
  const ji = attempts.findIndex(a => a.jewel)
  await redis.hIncrBy(kComm(day), 'players', 1)
  if (ji >= 0) await redis.hIncrBy(kComm(day), 'jewels', 1)
  await redis.hIncrBy(kComm(day), `h${ji >= 0 ? ji : 3}`, 1)
}

/** Points plus a tiny tiebreak so earlier finishers rank higher. */
export async function addScore(
  day: number,
  user: string,
  pts: number,
  now = Date.now(),
): Promise<void> {
  const secs = Math.max(0, Math.floor(now / 1000) - day * 86400)
  await redis.zAdd(kLb(day), {member: user, score: pts + 1 - secs / 1e7})
}
export async function getLeaderboard(day: number): Promise<LeaderRow[]> {
  const rows = await redis.zRange(kLb(day), 0, 9, {by: 'rank', reverse: true})
  return rows.map(r => ({name: r.member, points: Math.floor(r.score)}))
}
export async function getRank(
  day: number,
  user: string,
): Promise<number | null> {
  const r = await redis.zRank(kLb(day), user)
  if (r === undefined) return null
  const n = await redis.zCard(kLb(day))
  return n - r
}
