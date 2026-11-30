/** JewelCut core: deterministic daily puzzles, triangulation math and scoring.
 * Shared by the Reddit client, the Devvit server (authoritative scoring) and
 * the standalone web build. */

export type Pt = {x: number; y: number}
export type Diag = [number, number]
export type Tri = [number, number, number]
export type Objective = 'fair' | 'even' | 'clean'
export type Grade = 'jewel' | 'green' | 'yellow' | 'orange' | 'red'

export const MAX_ATTEMPTS = 3
/** Puzzle #1 is this UTC day (launch: Mon Nov 30, 2026). */
export const EPOCH_DAY = Date.UTC(2026, 10, 30) / 86400000

export const OBJECTIVES: Record<
  Objective,
  {name: string; goal: string; metric: string; hint: string}
> = {
  fair: {
    name: 'Fair Cut',
    goal: 'Make the largest piece as small as possible.',
    metric: 'Largest piece',
    hint: 'Big pieces hide near long edges. Cut them off early.',
  },
  even: {
    name: 'Even Cut',
    goal: 'Make the largest and smallest pieces as close in size as possible.',
    metric: 'Size spread',
    hint: 'Avoid fans from one corner: they make slivers.',
  },
  clean: {
    name: 'Clean Cut',
    goal: 'Use the least total cutting length.',
    metric: 'Cut length',
    hint: 'Short cuts win, but the shortest first cut can trap you later.',
  },
}

export type Puzzle = {
  day: number
  number: number
  dateLabel: string
  objective: Objective
  pts: Pt[]
}

export function todayDay(now = Date.now()): number {
  return Math.floor(now / 86400000)
}

export function dayLabel(day: number): string {
  return new Date(day * 86400000).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SIZES = [7, 7, 8, 8, 9, 8, 9]
const OBJ_CYCLE: Objective[] = ['fair', 'clean', 'even']

export function puzzleFor(day: number): Puzzle {
  const idx = day - EPOCH_DAY
  const objective = OBJ_CYCLE[((idx % 3) + 3) % 3] as Objective
  const n = SIZES[((idx % 7) + 7) % 7] as number
  const r = rng(day * 2654435761 + 1013904223)
  let pts: Pt[] = []
  for (let tries = 0; tries < 50; tries++) {
    const w = Array.from({length: n}, () => 0.55 + r() * 0.9)
    const sum = w.reduce((a, b) => a + b, 0)
    const rot = r() * Math.PI * 2
    const rx = 0.82 + r() * 0.16
    const ry = 0.62 + r() * 0.3
    const tilt = r() * Math.PI
    let acc = rot
    pts = w.map(wi => {
      acc += (wi / sum) * Math.PI * 2
      const k = 0.9 + r() * 0.1
      const x = Math.cos(acc) * rx * k
      const y = Math.sin(acc) * ry * k
      return {
        x: x * Math.cos(tilt) - y * Math.sin(tilt),
        y: x * Math.sin(tilt) + y * Math.cos(tilt),
      }
    })
    if (isConvex(pts) && minInteriorAngle(pts) > 0.35) break
  }
  // normalise into [-1, 1] box, centred
  const xs = pts.map(p => p.x)
  const ys = pts.map(p => p.y)
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2
  const s = Math.max(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  )
  pts = pts.map(p => ({x: ((p.x - cx) / s) * 2, y: ((p.y - cy) / s) * 2}))
  return {day, number: idx + 1, dateLabel: dayLabel(day), objective, pts}
}

export const cross = (o: Pt, a: Pt, b: Pt): number =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

export function isConvex(pts: Pt[]): boolean {
  const n = pts.length
  for (let i = 0; i < n; i++) {
    if (cross(pts[i]!, pts[(i + 1) % n]!, pts[(i + 2) % n]!) <= 0) return false
  }
  return true
}

function minInteriorAngle(pts: Pt[]): number {
  const n = pts.length
  let m = Math.PI
  for (let i = 0; i < n; i++) {
    m = Math.min(m, angleAt(pts[i]!, pts[(i + n - 1) % n]!, pts[(i + 1) % n]!))
  }
  return Math.PI - m
}

export function angleAt(v: Pt, a: Pt, b: Pt): number {
  const ux = a.x - v.x
  const uy = a.y - v.y
  const wx = b.x - v.x
  const wy = b.y - v.y
  const c = (ux * wx + uy * wy) / (Math.hypot(ux, uy) * Math.hypot(wx, wy))
  return Math.acos(Math.max(-1, Math.min(1, c)))
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y)

export const triArea = (pts: Pt[], t: Tri): number =>
  Math.abs(cross(pts[t[0]]!, pts[t[1]]!, pts[t[2]]!)) / 2

export function polyArea(pts: Pt[]): number {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!
    const q = pts[(i + 1) % pts.length]!
    a += p.x * q.y - q.x * p.y
  }
  return Math.abs(a) / 2
}

export const diagKey = (d: Diag): string =>
  `${Math.min(d[0], d[1])}-${Math.max(d[0], d[1])}`

export function isEdge(n: number, i: number, j: number): boolean {
  const d = Math.abs(i - j)
  return d === 1 || d === n - 1
}

/** In a convex polygon two diagonals cross iff their endpoints interleave. */
export function crosses(a: Diag, b: Diag): boolean {
  const [a0, a1] = [Math.min(...a), Math.max(...a)]
  const [b0, b1] = [Math.min(...b), Math.max(...b)]
  if (a0 === b0 || a0 === b1 || a1 === b0 || a1 === b1) return false
  return (a0 < b0 && b0 < a1) !== (a0 < b1 && b1 < a1)
}

/** Triangles of a complete triangulation, or null if diags are not one. */
export function trianglesOf(n: number, diags: Diag[]): Tri[] | null {
  if (diags.length !== n - 3) return null
  const keys = new Set<string>()
  for (const d of diags) {
    if (d[0] === d[1] || d[0] < 0 || d[1] < 0 || d[0] >= n || d[1] >= n)
      return null
    if (isEdge(n, d[0], d[1])) return null
    keys.add(diagKey(d))
  }
  if (keys.size !== n - 3) return null
  for (let i = 0; i < diags.length; i++)
    for (let j = i + 1; j < diags.length; j++)
      if (crosses(diags[i]!, diags[j]!)) return null
  const has = (i: number, j: number): boolean =>
    isEdge(n, i, j) || keys.has(diagKey([i, j]))
  const tris: Tri[] = []
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++)
        if (has(i, j) && has(j, k) && has(i, k)) tris.push([i, j, k])
  return tris.length === n - 2 ? tris : null
}

/** All triangulations of the convex polygon 0..n-1 (Catalan(n-2) of them). */
export function allTriangulations(n: number): Tri[][] {
  const memo = new Map<string, Tri[][]>()
  const rec = (i: number, j: number): Tri[][] => {
    if (j - i < 2) return [[]]
    const key = `${i},${j}`
    const hit = memo.get(key)
    if (hit) return hit
    const out: Tri[][] = []
    for (let k = i + 1; k < j; k++) {
      for (const L of rec(i, k))
        for (const R of rec(k, j)) out.push([...L, ...R, [i, k, j]])
    }
    memo.set(key, out)
    return out
  }
  return rec(0, n - 1)
}

export function diagsOf(n: number, tris: Tri[]): Diag[] {
  const s = new Map<string, Diag>()
  for (const t of tris)
    for (const [a, b] of [
      [t[0], t[1]],
      [t[1], t[2]],
      [t[0], t[2]],
    ] as Diag[])
      if (!isEdge(n, a, b))
        s.set(diagKey([a, b]), [Math.min(a, b), Math.max(a, b)])
  return [...s.values()]
}

/** Cost: lower is better for every objective. */
export function cost(p: Puzzle, tris: Tri[]): number {
  const total = polyArea(p.pts)
  if (p.objective === 'clean') {
    let per = 0
    const n = p.pts.length
    for (let i = 0; i < n; i++) per += dist(p.pts[i]!, p.pts[(i + 1) % n]!)
    let len = 0
    for (const [a, b] of diagsOf(n, tris)) len += dist(p.pts[a]!, p.pts[b]!)
    return (len / per) * 100
  }
  const areas = tris.map(t => (triArea(p.pts, t) / total) * 100)
  const mx = Math.max(...areas)
  return p.objective === 'fair' ? mx : mx - Math.min(...areas)
}

/** Human value of the metric (percent of area, or degrees). */
export function metricValue(p: Puzzle, c: number): string {
  return p.objective === 'clean' ? `${c.toFixed(1)}` : `${c.toFixed(1)}%`
}

export type Solved = {
  costs: number[]
  best: number
  worst: number
  bestTris: Tri[]
  count: number
}

const cache = new Map<number, Solved>()
export function solve(p: Puzzle): Solved {
  const hit = cache.get(p.day)
  if (hit) return hit
  const all = allTriangulations(p.pts.length)
  const costs = all.map(t => cost(p, t))
  let bi = 0
  costs.forEach((c, i) => {
    if (c < costs[bi]!) bi = i
  })
  const sorted = [...costs].sort((a, b) => a - b)
  const s: Solved = {
    costs: sorted,
    best: sorted[0]!,
    worst: sorted[sorted.length - 1]!,
    bestTris: all[bi]!,
    count: all.length,
  }
  cache.set(p.day, s)
  return s
}

export type AttemptResult = {
  diags: Diag[]
  cost: number
  pct: number
  grade: Grade
  jewel: boolean
}

const EPS = 1e-9
export function grade(p: Puzzle, diags: Diag[]): AttemptResult | null {
  const tris = trianglesOf(p.pts.length, diags)
  if (!tris) return null
  const s = solve(p)
  const c = cost(p, tris)
  const jewel = c <= s.best + EPS
  const worse = s.costs.filter(x => x > c + EPS).length
  const pct = jewel ? 100 : Math.round((100 * worse) / Math.max(1, s.count - 1))
  const g: Grade = jewel
    ? 'jewel'
    : pct >= 90
      ? 'green'
      : pct >= 60
        ? 'yellow'
        : pct >= 30
          ? 'orange'
          : 'red'
  return {
    diags: diags.map(d => [d[0], d[1]] as Diag),
    cost: c,
    pct,
    grade: g,
    jewel,
  }
}

export const GRADE_EMOJI: Record<Grade, string> = {
  jewel: '💎',
  green: '🟩',
  yellow: '🟨',
  orange: '🟧',
  red: '🟥',
}

export const JEWEL_BONUS = [50, 30, 15]

export function points(attempts: AttemptResult[]): number {
  if (!attempts.length) return 0
  const best = Math.max(...attempts.map(a => a.pct))
  const ji = attempts.findIndex(a => a.jewel)
  return best + (ji >= 0 ? (JEWEL_BONUS[ji] ?? 0) : 0)
}

export function isDone(attempts: AttemptResult[]): boolean {
  return attempts.length >= MAX_ATTEMPTS || attempts.some(a => a.jewel)
}

export function shareText(p: Puzzle, attempts: AttemptResult[]): string {
  const row = attempts.map(a => GRADE_EMOJI[a.grade]).join('')
  const ji = attempts.findIndex(a => a.jewel)
  const head = `JewelCut #${p.number} · ${OBJECTIVES[p.objective].name}`
  const res = ji >= 0 ? `💎 in ${ji + 1}/${MAX_ATTEMPTS}` : `X/${MAX_ATTEMPTS}`
  return `${head}\n${row}  ${res} · ${points(attempts)} pts`
}

/** Updates streak stats when a day is finished. */
export type Stats = {
  played: number
  jewels: number
  streak: number
  maxStreak: number
  lastDay: number
  total: number
}
export const emptyStats = (): Stats => ({
  played: 0,
  jewels: 0,
  streak: 0,
  maxStreak: 0,
  lastDay: -1,
  total: 0,
})
export function finishDay(
  st: Stats,
  day: number,
  attempts: AttemptResult[],
): Stats {
  const s = {...st}
  s.played++
  if (attempts.some(a => a.jewel)) s.jewels++
  s.total += points(attempts)
  if (day > s.lastDay) {
    s.streak = s.lastDay === day - 1 ? s.streak + 1 : 1
    s.lastDay = day
  }
  s.maxStreak = Math.max(s.maxStreak, s.streak)
  return s
}
