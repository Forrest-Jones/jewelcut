import type {GameState} from '../shared/api.ts'
import {
  type AttemptResult,
  cost,
  crosses,
  type Diag,
  diagKey,
  GRADE_EMOJI,
  isDone,
  isEdge,
  MAX_ATTEMPTS,
  metricValue,
  OBJECTIVES,
  type Pt,
  type Puzzle,
  points,
  polyArea,
  puzzleFor,
  shareText,
  solve,
  trianglesOf,
} from '../shared/puzzle.ts'
import type {Platform} from './backend.ts'

const $ = <T extends HTMLElement>(
  sel: string,
  root: ParentNode = document,
): T => root.querySelector(sel) as T
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const HUES = [186, 262, 318, 42, 152, 210, 290, 12, 98]

type Face = number[]

/** Splits the polygon by the current cuts into faces (vertex index lists). */
function faces(n: number, diags: Diag[]): Face[] {
  let fs: Face[] = [Array.from({length: n}, (_, i) => i)]
  for (const [a, b] of diags) {
    const next: Face[] = []
    for (const f of fs) {
      const ia = f.indexOf(a)
      const ib = f.indexOf(b)
      if (ia < 0 || ib < 0) {
        next.push(f)
        continue
      }
      const [lo, hi] = ia < ib ? [ia, ib] : [ib, ia]
      next.push(f.slice(lo, hi + 1), [...f.slice(hi), ...f.slice(0, lo + 1)])
    }
    fs = next
  }
  return fs
}

export async function startGame(
  root: HTMLElement,
  plat: Platform,
): Promise<void> {
  root.innerHTML = TEMPLATE
  const canvas = $<HTMLCanvasElement>('#board', root)
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  let st: GameState
  try {
    st = await plat.backend.init()
  } catch (err) {
    console.warn('init failed', err)
    $('#goal', root).textContent =
      'Could not load today’s gem. Pull to refresh.'
    return
  }
  const p: Puzzle = puzzleFor(st.day)
  const n = p.pts.length
  const obj = OBJECTIVES[p.objective]
  const total = polyArea(p.pts)
  let cuts: Diag[] =
    st.attempts.at(-1)?.diags.map(d => [d[0], d[1]] as Diag) ?? []
  let sel = -1
  let dragTo: Pt | null = null
  let flash: {key: string; until: number} | null = null
  let showJewel = false
  let busy = false
  let sparkles: {
    x: number
    y: number
    vx: number
    vy: number
    life: number
    hue: number
  }[] = []

  $('#pz-num', root).textContent = `#${p.number}`
  $('#pz-name', root).textContent = obj.name
  $('#pz-date', root).textContent =
    p.dateLabel + (st.isToday ? '' : ' · archive')
  $('#goal', root).textContent = obj.goal
  $('#metric-name', root).textContent = obj.metric
  if (p.objective === 'clean')
    $('#metric-unit', root).textContent = 'perimeter = 100'

  // ---------- geometry <-> screen ----------
  let W = 0
  let H = 0
  let S = 0
  let ox = 0
  let oy = 0
  const scr = (q: Pt): Pt => ({x: ox + q.x * S, y: oy - q.y * S})
  function resize(): void {
    const r = canvas.getBoundingClientRect()
    const dpr = Math.min(devicePixelRatio || 1, 2)
    W = r.width
    H = r.height
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    S = (Math.min(W, H) / 2) * 0.86
    ox = W / 2
    oy = H / 2
  }
  new ResizeObserver(() => {
    resize()
    draw()
  }).observe(canvas)

  const P = (): Pt[] => p.pts.map(scr)
  function vertexAt(m: Pt): number {
    const pts = P()
    let best = -1
    let bd = Math.max(22, S * 0.12) ** 2
    pts.forEach((q, i) => {
      const d = (q.x - m.x) ** 2 + (q.y - m.y) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    })
    return best
  }
  function cutAt(m: Pt): number {
    const pts = P()
    let best = -1
    let bd = 14 ** 2
    cuts.forEach(([a, b], i) => {
      const A = pts[a]!
      const B = pts[b]!
      const vx = B.x - A.x
      const vy = B.y - A.y
      const t = Math.max(
        0,
        Math.min(
          1,
          ((m.x - A.x) * vx + (m.y - A.y) * vy) / (vx * vx + vy * vy),
        ),
      )
      const d = (A.x + t * vx - m.x) ** 2 + (A.y + t * vy - m.y) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    })
    return best
  }

  // ---------- state helpers ----------
  const done = (): boolean => isDone(st.attempts)
  const complete = (): boolean => cuts.length === n - 3
  function tryCut(a: number, b: number): void {
    if (a === b) return
    if (isEdge(n, a, b)) {
      hint('That’s already an edge of the gem.')
      return
    }
    const k = diagKey([a, b])
    if (cuts.some(d => diagKey(d) === k)) return
    const hit = cuts.find(d => crosses(d, [a, b]))
    if (hit) {
      flash = {key: diagKey(hit), until: performance.now() + 700}
      buzz()
      hint('Cuts can’t cross. Tap a cut to remove it.')
      return
    }
    cuts.push([Math.min(a, b), Math.max(a, b)])
    tick()
    $('#coach', root).hidden = true
    update()
  }
  function hint(t: string): void {
    const h = $('#hint', root)
    h.textContent = t
    h.classList.remove('show')
    void h.offsetWidth
    h.classList.add('show')
  }
  function buzz(): void {
    if (!reduce) navigator.vibrate?.(30)
    canvas.classList.remove('shake')
    void canvas.offsetWidth
    canvas.classList.add('shake')
  }
  function tick(): void {
    if (!reduce) navigator.vibrate?.(8)
  }

  // ---------- input ----------
  const pos = (e: PointerEvent): Pt => {
    const r = canvas.getBoundingClientRect()
    return {x: e.clientX - r.left, y: e.clientY - r.top}
  }
  let downV = -1
  canvas.addEventListener('pointerdown', e => {
    if (done() || busy) return
    const m = pos(e)
    const v = vertexAt(m)
    if (v >= 0) {
      downV = v
      canvas.setPointerCapture(e.pointerId)
      if (sel >= 0 && sel !== v) {
        tryCut(sel, v)
        sel = -1
        downV = -1
      } else sel = v
    } else {
      const c = cutAt(m)
      if (c >= 0) {
        cuts.splice(c, 1)
        tick()
        update()
      } else sel = -1
    }
    draw()
  })
  canvas.addEventListener('pointermove', e => {
    if (downV < 0) return
    dragTo = pos(e)
    draw()
  })
  canvas.addEventListener('pointerup', e => {
    if (downV >= 0 && dragTo) {
      const v = vertexAt(pos(e))
      if (v >= 0 && v !== downV) {
        tryCut(downV, v)
        sel = -1
      }
    }
    downV = -1
    dragTo = null
    draw()
  })
  // keyboard: arrows choose a corner, Enter/Space picks it
  let kv = 0
  canvas.addEventListener('keydown', e => {
    if (done()) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') kv = (kv + 1) % n
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') kv = (kv + n - 1) % n
    else if (e.key === 'Enter' || e.key === ' ') {
      if (sel >= 0 && sel !== kv) {
        tryCut(sel, kv)
        sel = -1
      } else sel = kv
    } else if (e.key === 'Backspace') {
      cuts.pop()
      update()
    } else return
    e.preventDefault()
    draw()
  })

  $('#undo', root).addEventListener('click', () => {
    cuts.pop()
    sel = -1
    update()
  })
  $('#clear', root).addEventListener('click', () => {
    cuts = []
    sel = -1
    update()
  })
  $('#lock', root).addEventListener('click', () => void lockIn())
  $('#help-btn', root).addEventListener('click', () => open('#help'))
  $('#stats-btn', root).addEventListener('click', () =>
    done() ? open('#end') : open('#help'),
  )
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-close]')) {
    b.addEventListener('click', () =>
      close(b.closest('dialog') as HTMLDialogElement),
    )
  }
  const open = (sel: string): void => {
    const d = $<HTMLDialogElement>(sel, root)
    if (!d.open) d.showModal()
  }
  const close = (d: HTMLDialogElement): void => d.close()

  async function lockIn(): Promise<void> {
    if (!complete() || done() || busy) return
    busy = true
    $<HTMLButtonElement>('#lock', root).disabled = true
    try {
      st = await plat.backend.submit(cuts)
    } catch (err) {
      console.warn(err)
      hint('Could not save that cut. Check your connection.')
      busy = false
      update()
      return
    }
    busy = false
    const a = st.attempts.at(-1) as AttemptResult
    if (a.jewel) burst()
    hint(
      a.jewel
        ? 'You found the jewel: the best possible cut!'
        : `${GRADE_EMOJI[a.grade]} Better than ${a.pct}% of all ${solve(p).count} ways to cut it.`,
    )
    update()
    if (done()) setTimeout(() => showEnd(), a.jewel ? 1300 : 900)
  }

  // ---------- rendering ----------
  function update(): void {
    const c = complete()
    const tris = c ? trianglesOf(n, cuts) : null
    $('#cuts', root).textContent = `${cuts.length}/${n - 3}`
    $('#metric', root).textContent = tris ? metricValue(p, cost(p, tris)) : '—'
    $('#metric-box', root).classList.toggle('ready', !!tris)
    const left = MAX_ATTEMPTS - st.attempts.length
    const pips = $('#pips', root)
    pips.innerHTML = Array.from({length: MAX_ATTEMPTS}, (_, i) => {
      const a = st.attempts[i]
      return `<span class="pip ${a ? 'used' : ''}" title="${a ? `Try ${i + 1}: ${a.pct}%` : 'Unused try'}">${a ? GRADE_EMOJI[a.grade] : ''}</span>`
    }).join('')
    const lock = $<HTMLButtonElement>('#lock', root)
    lock.disabled = !c || done() || busy
    lock.textContent = done()
      ? 'Done for today'
      : c
        ? `Lock in · ${left} ${left === 1 ? 'try' : 'tries'} left`
        : `${n - 3 - cuts.length} more cut${n - 3 - cuts.length === 1 ? '' : 's'}`
    $<HTMLButtonElement>('#undo', root).disabled = !cuts.length || done()
    $<HTMLButtonElement>('#clear', root).disabled = !cuts.length || done()
    $('#controls', root).hidden = done()
    $('#after', root).hidden = !done()
    draw()
  }

  function draw(): void {
    if (!W) return
    ctx.clearRect(0, 0, W, H)
    const pts = P()
    const shown = showJewel && st.jewel ? st.jewel : cuts
    const fs = faces(n, shown)
    const areas = fs.map(f => polyArea(f.map(i => p.pts[i]!)) / total)
    const mx = Math.max(...areas)
    const mn = Math.min(...areas)
    const isComplete = shown.length === n - 3
    // glow
    ctx.save()
    ctx.shadowColor = 'rgba(140,110,255,.55)'
    ctx.shadowBlur = 40
    path(pts)
    ctx.fillStyle = '#1b1240'
    ctx.fill()
    ctx.restore()
    fs.forEach((f, i) => {
      const fp = f.map(k => pts[k]!)
      const cx = fp.reduce((s, q) => s + q.x, 0) / fp.length
      const cy = fp.reduce((s, q) => s + q.y, 0) / fp.length
      const hue = HUES[i % HUES.length]!
      const g = ctx.createLinearGradient(
        cx - S * 0.4,
        cy - S * 0.4,
        cx + S * 0.4,
        cy + S * 0.4,
      )
      g.addColorStop(0, `hsla(${hue},95%,72%,.55)`)
      g.addColorStop(1, `hsla(${hue + 30},90%,40%,.35)`)
      path(fp)
      ctx.fillStyle = g
      ctx.fill()
      // highlight the pieces that drive the score
      const big = isComplete && p.objective !== 'clean' && areas[i] === mx
      const small = isComplete && p.objective === 'even' && areas[i] === mn
      if (big || small) {
        ctx.save()
        ctx.setLineDash([6, 5])
        ctx.lineWidth = 2.5
        ctx.strokeStyle = big ? '#ffd166' : '#7ef9ff'
        path(insetPoly(fp, 5))
        ctx.stroke()
        ctx.restore()
      }
      const share = areas[i]! * 100
      if ((p.objective !== 'clean' || fp.length > 3) && share >= 2.5) {
        const small = share < 8 ? 0.78 : 1
        ctx.fillStyle = 'rgba(255,255,255,.92)'
        ctx.font = `700 ${Math.max(10, S * 0.075 * small)}px ui-rounded, system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(`${(areas[i]! * 100).toFixed(1)}%`, cx, cy)
      }
    })
    // cuts
    const now = performance.now()
    for (const d of shown) {
      const a = pts[d[0]]!
      const b = pts[d[1]]!
      const fl = flash && flash.until > now && flash.key === diagKey(d)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.lineWidth = fl ? 5 : 3
      ctx.strokeStyle = fl
        ? '#ff5c7a'
        : showJewel
          ? '#7ef9ff'
          : 'rgba(255,255,255,.95)'
      ctx.shadowColor = ctx.strokeStyle
      ctx.shadowBlur = 10
      ctx.stroke()
      ctx.shadowBlur = 0
      if (p.objective === 'clean') {
        ctx.fillStyle = 'rgba(10,6,30,.75)'
        const mx2 = (a.x + b.x) / 2
        const my2 = (a.y + b.y) / 2
        const per = perimeter()
        const len =
          (Math.hypot(
            p.pts[d[0]]!.x - p.pts[d[1]]!.x,
            p.pts[d[0]]!.y - p.pts[d[1]]!.y,
          ) /
            per) *
          100
        const t = len.toFixed(1)
        ctx.font = `700 ${Math.max(10, S * 0.06)}px system-ui`
        const w = ctx.measureText(t).width + 10
        ctx.beginPath()
        ctx.roundRect(mx2 - w / 2, my2 - 10, w, 20, 8)
        ctx.fill()
        ctx.fillStyle = '#ffd166'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(t, mx2, my2 + 1)
      }
    }
    // rim
    path(pts)
    ctx.lineWidth = 3
    ctx.strokeStyle = '#b9a6ff'
    ctx.stroke()
    // drag line
    if (downV >= 0 && dragTo) {
      const a = pts[downV]!
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(dragTo.x, dragTo.y)
      ctx.setLineDash([6, 6])
      ctx.lineWidth = 2
      ctx.strokeStyle = '#ffd166'
      ctx.stroke()
      ctx.setLineDash([])
    }
    // corners
    pts.forEach((q, i) => {
      const r = Math.max(9, S * 0.055)
      ctx.beginPath()
      ctx.arc(q.x, q.y, i === sel ? r * 1.35 : r, 0, Math.PI * 2)
      ctx.fillStyle = i === sel ? '#ffd166' : '#f4f0ff'
      ctx.shadowColor = i === sel ? '#ffd166' : '#a58bff'
      ctx.shadowBlur = 14
      ctx.fill()
      ctx.shadowBlur = 0
      if (document.activeElement === canvas && i === kv) {
        ctx.lineWidth = 2
        ctx.strokeStyle = '#7ef9ff'
        ctx.beginPath()
        ctx.arc(q.x, q.y, r * 1.8, 0, Math.PI * 2)
        ctx.stroke()
      }
    })
    // sparkles
    sparkles = sparkles.filter(s => s.life > 0)
    for (const s of sparkles) {
      ctx.globalAlpha = Math.min(1, s.life)
      ctx.fillStyle = `hsl(${s.hue},100%,75%)`
      ctx.beginPath()
      ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
  function perimeter(): number {
    let s = 0
    for (let i = 0; i < n; i++) {
      const a = p.pts[i]!
      const b = p.pts[(i + 1) % n]!
      s += Math.hypot(a.x - b.x, a.y - b.y)
    }
    return s
  }
  function path(pts: Pt[]): void {
    ctx.beginPath()
    for (const [i, q] of pts.entries()) {
      if (i) ctx.lineTo(q.x, q.y)
      else ctx.moveTo(q.x, q.y)
    }
    ctx.closePath()
  }
  function insetPoly(pts: Pt[], d: number): Pt[] {
    const cx = pts.reduce((s, q) => s + q.x, 0) / pts.length
    const cy = pts.reduce((s, q) => s + q.y, 0) / pts.length
    return pts.map(q => {
      const l = Math.hypot(q.x - cx, q.y - cy) || 1
      return {x: q.x + ((cx - q.x) / l) * d, y: q.y + ((cy - q.y) / l) * d}
    })
  }
  function burst(): void {
    if (reduce) return
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2
      const v = 1 + Math.random() * 4
      sparkles.push({
        x: ox,
        y: oy,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 1 + Math.random(),
        hue: 180 + Math.random() * 140,
      })
    }
    const step = (): void => {
      for (const s of sparkles) {
        s.x += s.vx
        s.y += s.vy
        s.vy += 0.04
        s.life -= 0.02
      }
      draw()
      if (sparkles.length) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  // keep the flash animation going while it is visible
  setInterval(() => {
    if (flash && flash.until > performance.now() - 50) draw()
  }, 60)

  // ---------- end card ----------
  function showEnd(): void {
    const at = st.attempts
    const ji = at.findIndex(a => a.jewel)
    $('#end-title', root).textContent =
      ji >= 0
        ? ji === 0
          ? 'Flawless. First-try jewel!'
          : 'Jewel found!'
        : 'Nicely cut.'
    $('#end-row', root).textContent = at
      .map(a => GRADE_EMOJI[a.grade])
      .join(' ')
    const s = solve(p)
    $('#end-sub', root).textContent =
      ji >= 0
        ? `You found the best of ${s.count} possible cuts.`
        : `Best try beat ${Math.max(...at.map(a => a.pct))}% of ${s.count} possible cuts. The jewel scores ${metricValue(p, s.best)}.`
    $('#end-pts', root).textContent = String(points(at))
    const S2 = st.stats
    $('#end-stats', root).innerHTML = [
      ['Played', S2.played],
      ['Jewels', S2.jewels],
      ['Streak', `${S2.streak}🔥`],
      ['Best streak', S2.maxStreak],
    ]
      .map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`)
      .join('')
    const c = st.community
    const comm = $('#end-comm', root)
    if (plat.kind === 'reddit' && c.players > 0) {
      const mxh = Math.max(1, ...c.hist)
      const labels = ['💎 1st try', '💎 2nd try', '💎 3rd try', 'No jewel']
      comm.innerHTML =
        `<h3>Today on this sub · ${c.players} cutter${c.players === 1 ? '' : 's'}, ${Math.round((100 * c.jewels) / c.players)}% found the jewel</h3>` +
        c.hist
          .map(
            (h, i) =>
              `<div class="bar"><span>${labels[i]}</span><i style="--w:${(100 * h) / mxh}%"></i><b>${h}</b></div>`,
          )
          .join('') +
        (st.leaderboard.length
          ? `<h3>Leaderboard</h3><ol class="lb">${st.leaderboard
              .slice(0, 5)
              .map(
                r =>
                  `<li class="${r.name === st.username ? 'me' : ''}"><span>u/${esc(r.name)}</span><b>${r.points}</b></li>`,
              )
              .join(
                '',
              )}</ol>${st.myRank && st.myRank > 5 ? `<p class="muted">You’re #${st.myRank} today.</p>` : ''}`
          : '')
    } else if (plat.kind === 'web') {
      comm.innerHTML = `<p class="muted">Play on Reddit to join the daily leaderboard and see how your sub cut it.</p>`
    } else comm.innerHTML = ''
    $('#comment', root).hidden = !plat.comment || !st.username
    $('#flair', root).hidden = !plat.flair || !st.username
    open('#end')
    countdown()
  }
  function countdown(): void {
    const el = $('#next', root)
    const f = (): void => {
      const ms = (Math.floor(Date.now() / 86400000) + 1) * 86400000 - Date.now()
      const h = Math.floor(ms / 3600000)
      const m = Math.floor((ms % 3600000) / 60000)
      const s2 = Math.floor((ms % 60000) / 1000)
      el.textContent = `Next gem in ${h}:${String(m).padStart(2, '0')}:${String(s2).padStart(2, '0')}`
    }
    f()
    setInterval(f, 1000)
  }
  $('#share', root).addEventListener('click', async () => {
    const r = await plat.share(shareText(p, st.attempts))
    hint(
      r === 'copied'
        ? 'Result copied. Paste it anywhere!'
        : r === 'shared'
          ? 'Shared!'
          : 'Could not share.',
    )
  })
  $('#comment', root).addEventListener('click', async e => {
    const b = e.currentTarget as HTMLButtonElement
    b.disabled = true
    const ok = await plat.comment?.(shareText(p, st.attempts))
    b.textContent = ok ? 'Posted ✓' : 'Could not post'
  })
  $('#flair', root).addEventListener('click', async e => {
    const b = e.currentTarget as HTMLButtonElement
    b.disabled = true
    const t = await plat.flair?.()
    b.textContent = t ? `Wearing: ${t}` : 'Could not set flair'
  })
  $('#reveal', root).addEventListener('click', e => {
    showJewel = !showJewel
    ;(e.currentTarget as HTMLButtonElement).textContent = showJewel
      ? 'Show my cut'
      : 'Show the jewel'
    ;(e.currentTarget as HTMLButtonElement).setAttribute(
      'aria-pressed',
      String(showJewel),
    )
    draw()
  })
  $('#see-board', root).addEventListener('click', () => {
    close($<HTMLDialogElement>('#end', root))
    showJewel = true
    $('#reveal', root).textContent = 'Show my cut'
    draw()
  })
  $('#results', root).addEventListener('click', () => showEnd())

  // first-time coaching
  let seen = false
  try {
    seen = localStorage.getItem('jewelcut:seen') === '1'
    localStorage.setItem('jewelcut:seen', '1')
  } catch {
    /* ignore */
  }
  $('#coach', root).hidden = seen || cuts.length > 0 || done()
  $('#coach-text', root).textContent =
    `Tap one corner, then another, to cut. Make ${n - 3} cuts to split the gem into triangles.`
  $('#hint-line', root).textContent = obj.hint

  resize()
  update()
  if (done()) setTimeout(showEnd, 300)
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
}

const TEMPLATE = /* html */ `
<div class="app">
  <header class="top">
    <div class="brand"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 4h16l6 8-14 17L2 12z" fill="url(#jg)"/><path d="M2 12h28M8 4l4 8 4-8 4 8 4-8M12 12l4 17 4-17" stroke="#fff" stroke-opacity=".55" fill="none"/><defs><linearGradient id="jg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7ef9ff"/><stop offset=".5" stop-color="#8b6bff"/><stop offset="1" stop-color="#ff5cd6"/></linearGradient></defs></svg><b>JewelCut</b></div>
    <div class="pz"><span id="pz-num"></span> · <span id="pz-name"></span><small id="pz-date"></small></div>
    <div class="icons"><button id="stats-btn" class="icon" type="button" aria-label="Results">📊</button><button id="help-btn" class="icon" type="button" aria-label="How to play">?</button></div>
  </header>
  <p id="goal" class="goal"></p>
  <div class="stage">
    <canvas id="board" tabindex="0" aria-label="Today's gem. Tap a corner then another corner to make a cut. Keyboard: arrow keys choose a corner, Enter selects it, Backspace undoes."></canvas>
    <div id="coach" class="coach" hidden><span class="pulse"></span><p id="coach-text"></p></div>
    <div id="hint" class="hint" role="status" aria-live="polite"></div>
  </div>
  <div class="hud">
    <div class="chip"><span>Cuts</span><b id="cuts">0/0</b></div>
    <div class="chip metric" id="metric-box"><span id="metric-name">Score</span><b id="metric">—</b><small id="metric-unit"></small></div>
    <div class="chip"><span>Tries</span><div id="pips" class="pips"></div></div>
  </div>
  <div id="controls" class="controls">
    <button id="undo" class="btn ghost" type="button" aria-label="Undo last cut">↶ Undo</button>
    <button id="clear" class="btn ghost" type="button">Clear</button>
    <button id="lock" class="btn primary" type="button" disabled>Lock in</button>
  </div>
  <div id="after" class="controls" hidden>
    <button id="reveal" class="btn ghost" type="button" aria-pressed="false">Show the jewel</button>
    <button id="results" class="btn primary" type="button">Results</button>
  </div>
</div>

<dialog id="help" aria-labelledby="help-h">
  <h2 id="help-h">How to play</h2>
  <ol class="rules">
    <li><b>Cut the gem into triangles.</b> Tap a corner, then another. Cuts can’t cross.</li>
    <li><b>Chase today’s goal.</b> Each day brings a new gem and one of three goals: Fair, Even or Clean.</li>
    <li><b>Lock in up to 3 times.</b> Each try is ranked against every possible cut. Find the 💎 best one.</li>
  </ol>
  <p class="muted" id="hint-line"></p>
  <details><summary>Why triangles?</summary><p>However you cut it, the pieces always add up to the same whole. Physicists use the same idea: the terms that compute particle collisions tile a geometric “jewel” called the amplituhedron.</p></details>
  <button class="btn primary wide" data-close type="button">Let’s cut</button>
</dialog>

<dialog id="end" aria-labelledby="end-title">
  <button class="x" data-close type="button" aria-label="Close">✕</button>
  <h2 id="end-title"></h2>
  <div id="end-row" class="row"></div>
  <p id="end-sub" class="muted"></p>
  <div class="pts"><b id="end-pts">0</b><span>points</span></div>
  <div id="end-stats" class="grid4"></div>
  <div id="end-comm"></div>
  <div class="end-actions">
    <button id="share" class="btn primary" type="button">Share result</button>
    <button id="comment" class="btn" type="button" hidden>Comment my result</button>
    <button id="flair" class="btn" type="button" hidden>Wear my streak as flair</button>
    <button id="see-board" class="btn ghost" type="button">See the jewel</button>
  </div>
  <p id="next" class="next"></p>
</dialog>
`
