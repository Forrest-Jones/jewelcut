import type {Puzzle} from '../shared/puzzle.ts'

/** Static, uncut preview of the day's gem. */
export function drawPreview(c: HTMLCanvasElement, p: Puzzle): void {
  const r = c.getBoundingClientRect()
  const dpr = Math.min(devicePixelRatio || 1, 2)
  const W = r.width || 160
  const H = r.height || 160
  c.width = W * dpr
  c.height = H * dpr
  const x = c.getContext('2d') as CanvasRenderingContext2D
  x.setTransform(dpr, 0, 0, dpr, 0, 0)
  const S = (Math.min(W, H) / 2) * 0.86
  const pts = p.pts.map(q => ({x: W / 2 + q.x * S, y: H / 2 - q.y * S}))
  x.beginPath()
  for (const [i, q] of pts.entries()) {
    if (i) x.lineTo(q.x, q.y)
    else x.moveTo(q.x, q.y)
  }
  x.closePath()
  const g = x.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#7ef9ff')
  g.addColorStop(0.5, '#8b6bff')
  g.addColorStop(1, '#ff5cd6')
  x.shadowColor = 'rgba(140,110,255,.8)'
  x.shadowBlur = 24
  x.fillStyle = g
  x.globalAlpha = 0.85
  x.fill()
  x.globalAlpha = 1
  x.shadowBlur = 0
  x.lineWidth = 2
  x.strokeStyle = 'rgba(255,255,255,.8)'
  x.stroke()
  for (const q of pts) {
    x.beginPath()
    x.arc(q.x, q.y, 3.5, 0, Math.PI * 2)
    x.fillStyle = '#fff'
    x.fill()
  }
}
