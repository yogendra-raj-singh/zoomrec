// AutoCamera — cinematic auto-zoom + motion stabilization.
// A virtual camera that keeps the cursor inside a comfortable focus box,
// zooms in on clicks, eases back out when the user goes quiet, and never
// shows anything outside the captured screen.

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)

export class AutoCamera {
  constructor(options = {}) {
    this.zoomLevel = options.zoomLevel ?? 1.9 // how far to zoom in while active
    this.idleDelay = options.idleDelay ?? 3 // seconds without a click before zooming out
    this.followClicks = options.followClicks ?? true
    this.zoomTrigger = options.zoomTrigger ?? 'clicks' // clicks | pause | off
    // Motion shaping: exponential smoothing with frame-rate independent rates.
    this.panTau = options.panTau ?? 0.2 // seconds for the pan to settle (~0.6s to 95%)
    this.zoomTau = options.zoomTau ?? 0.26 // seconds for the zoom to settle
    this.zoomInTau = options.zoomInTau ?? 0.22 // gentle push-in
    this.zoomOutTau = options.zoomOutTau ?? 0.55 // slow, cinematic glide back to full screen
    this.comfort = options.comfort ?? 0.5 // cursor dead-zone as a fraction of the view half-size
    this.maxPanSpeed = options.maxPanSpeed ?? 1400 // source px per second cap
    this.reset(1920, 1080, 1920, 1080)
  }

  reset(srcW, srcH, outW, outH) {
    this.srcW = srcW
    this.srcH = srcH
    this.outW = outW
    this.outH = outH
    // Cover-fit: the output is always filled with screen content (no letterbox bars).
    this.baseScale = Math.max(outW / srcW, outH / srcH)
    this.cx = srcW / 2
    this.cy = srcH / 2
    this.zoom = 1
    this.tx = this.cx
    this.ty = this.cy
    this.tzoom = 1
    this.cursor = { x: srcW / 2, y: srcH / 2 }
    this.hasCursor = false
    this.lastClick = -1e9
    this.lastActivity = -1e9
    this.lastMove = -1e9
    this.now = 0
    this.pulse = 0
  }

  /** Size of the source region visible at a given zoom (in source pixels). */
  viewRect(zoom) {
    return {
      w: this.outW / (this.baseScale * zoom),
      h: this.outH / (this.baseScale * zoom),
    }
  }

  /** Map a global cursor sample (DIPs inside a display) to source pixels. */
  mapCursor(cursor, sourceSize) {
    if (!cursor) return null
    const b = cursor.displayBounds
    if (b && b.width > 0 && b.height > 0 && sourceSize) {
      return {
        x: (cursor.tx / b.width) * sourceSize.w,
        y: (cursor.ty / b.height) * sourceSize.h,
      }
    }
    const s = cursor.scale || 1
    return { x: cursor.tx * s, y: cursor.ty * s }
  }

  clampTarget() {
    const { w, h } = this.viewRect(this.tzoom)
    this.tx = w >= this.srcW ? this.srcW / 2 : clamp(this.tx, w / 2, this.srcW - w / 2)
    this.ty = h >= this.srcH ? this.srcH / 2 : clamp(this.ty, h / 2, this.srcH - h / 2)
  }

  /** Push the focus box only when the cursor leaves the comfortable interior. */
  followCursor(x, y) {
    if (this.tzoom <= 1.01) return
    const { w, h } = this.viewRect(this.tzoom)
    const limX = w * 0.5 * this.comfort
    const limY = h * 0.5 * this.comfort
    let nx = this.tx
    let ny = this.ty
    const dx = x - this.tx
    if (dx > limX) nx = x - limX
    else if (dx < -limX) nx = x + limX
    const dy = y - this.ty
    if (dy > limY) ny = y - limY
    else if (dy < -limY) ny = y + limY
    if (nx !== this.tx || ny !== this.ty) {
      this.tx = nx
      this.ty = ny
      this.clampTarget()
    }
  }

  setCursor(x, y) {
    const prev = this.cursor
    const moved = !prev || Math.abs(prev.x - x) > 0.5 || Math.abs(prev.y - y) > 0.5
    this.cursor = { x, y }
    this.lastActivity = this.now
    if (moved) this.lastMove = this.now
    if (!this.hasCursor) {
      // First sample: adopt it without yanking the camera.
      this.hasCursor = true
      return
    }
    this.followCursor(x, y)
  }

  onClick(x, y) {
    if (x != null && y != null) {
      this.cursor = { x, y }
      this.hasCursor = true
    }
    // Use the camera's own clock (advanced by update(dt)). External timestamps
    // can be on a different timeline after a reset, which broke idle zoom-out.
    this.lastClick = this.now
    this.lastActivity = this.now
    this.pulse = 1
    if (this.zoomTrigger === 'off') return
    if (this.followClicks || this.zoomTrigger === 'pause' || this.zoomTrigger === 'clicks') {
      this.tzoom = this.zoomLevel
      if (x != null && y != null) {
        this.tx = x
        this.ty = y
      }
      this.clampTarget()
    }
  }

  update(dt) {
    dt = clamp(dt, 0.001, 0.05)
    this.now += dt
    this.pulse *= Math.exp(-dt * 6)

    if (this.zoomTrigger === 'off') {
      // Zoom disabled — always show the full view.
      if (this.tzoom !== 1) {
        this.tzoom = 1
        this.tx = this.srcW / 2
        this.ty = this.srcH / 2
      }
    } else {
      const quiet = this.now - this.lastActivity
      // "Cursor pause" trigger: when the mouse rests, push in on where it rests.
      if (
        this.zoomTrigger === 'pause' &&
        this.hasCursor &&
        quiet > 0.55 &&
        quiet < Math.max(this.idleDelay, 0.9)
      ) {
        this.tzoom = this.zoomLevel
        this.tx = this.cursor.x
        this.ty = this.cursor.y
        this.clampTarget()
      }
      // Quiet for `idleDelay` seconds (or a click happened with follow disabled)
      // → glide back out to the full-screen overview.
      const idle = this.zoomTrigger === 'pause'
        ? quiet > Math.max(this.idleDelay, 0.9)
        : this.now - this.lastClick > this.idleDelay
      if (idle || (!this.followClicks && this.zoomTrigger !== 'pause')) {
        if (this.tzoom !== 1) {
          this.tzoom = 1
          this.tx = this.srcW / 2
          this.ty = this.srcH / 2
        }
      }
    }

    // Exponential (never overshooting) easing, frame-rate independent.
    // Zoom out glides noticeably softer than zoom in.
    const zoomingOut = this.tzoom < this.zoom
    const panTau = zoomingOut ? this.zoomOutTau * 0.6 : this.panTau
    const zoomTau = zoomingOut ? this.zoomOutTau : this.zoomInTau
    const kp = 1 - Math.exp(-dt / panTau)
    const kz = 1 - Math.exp(-dt / zoomTau)

    let sx = (this.tx - this.cx) * kp
    let sy = (this.ty - this.cy) * kp
    const step = Math.hypot(sx, sy)
    const maxStep = this.maxPanSpeed * dt
    if (step > maxStep) {
      sx *= maxStep / step
      sy *= maxStep / step
    }
    this.cx += sx
    this.cy += sy

    this.zoom += (this.tzoom - this.zoom) * kz
    this.zoom = clamp(this.zoom, 1, 4)
    if (Math.abs(this.tzoom - this.zoom) < 0.0006) this.zoom = this.tzoom

    // Keep the visible region strictly inside the source frame.
    const { w, h } = this.viewRect(this.zoom)
    if (w >= this.srcW) this.cx = this.srcW / 2
    else this.cx = clamp(this.cx, w / 2, this.srcW - w / 2)
    if (h >= this.srcH) this.cy = this.srcH / 2
    else this.cy = clamp(this.cy, h / 2, this.srcH - h / 2)

    return this.view()
  }

  view() {
    const scale = this.baseScale * this.zoom
    return {
      scale,
      tx: this.outW / 2 - this.cx * scale,
      ty: this.outH / 2 - this.cy * scale,
      cx: this.cx,
      cy: this.cy,
      zoom: this.zoom,
      baseScale: this.baseScale,
    }
  }
}

/** Draw one composited frame of the source with the current camera view. */
export function drawFrame(ctx, source, cam, opts = {}) {
  const { width, height } = ctx.canvas
  const view = cam.view()
  const bg = opts.background || '#0b0d12'
  ctx.save()
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  // Full-frame 1:1 path: no resampling at all, so text stays pixel-crisp.
  if (Math.abs(view.scale - 1) < 0.004 && Math.abs(view.tx) < 0.5 && Math.abs(view.ty) < 0.5) {
    ctx.drawImage(source, 0, 0, width, height)
  } else {
    ctx.translate(view.tx, view.ty)
    ctx.scale(view.scale, view.scale)
    ctx.drawImage(source, 0, 0, cam.srcW, cam.srcH)
  }
  ctx.restore()

  const rgb = opts.accentRgb || '91, 140, 255'

  // cursor spotlight — soft halo around the pointer while zoomed
  if (opts.spotlight && cam.hasCursor) {
    const x = view.tx + cam.cursor.x * view.scale
    const y = view.ty + cam.cursor.y * view.scale
    const rad = 26 * view.zoom
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.strokeStyle = `rgba(${rgb}, 0.5)`
    ctx.lineWidth = 2.4 * view.zoom
    ctx.shadowColor = `rgba(${rgb}, 0.55)`
    ctx.shadowBlur = 14 * view.zoom
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x, y, rad * 0.34, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(${rgb}, 0.16)`
    ctx.fill()
    ctx.restore()
  }

  // webcam picture-in-picture overlay
  const cpi = opts.camera
  if (cpi && cpi.source && cpi.source.readyState >= 2 && cpi.source.videoWidth > 0) {
    const src = cpi.source
    const size = Math.max(0.1, Math.min(0.4, cpi.size || 0.2))
    const margin = Math.min(width, height) * 0.025
    const base = Math.min(width, height) * size
    const circle = cpi.shape !== 'rounded'
    const w = circle ? base : base * 1.35
    const h = base
    const pos = cpi.position || 'bottom-right'
    const x = pos.includes('left') ? margin : width - w - margin
    const y = pos.includes('top') ? margin : height - h - margin
    const radius = circle ? w / 2 : Math.min(w, h) * 0.16
    ctx.save()
    ctx.beginPath()
    if (circle) ctx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2)
    else if (ctx.roundRect) ctx.roundRect(x, y, w, h, radius)
    else ctx.rect(x, y, w, h)
    ctx.save()
    ctx.clip()
    // cover-fit the webcam image inside the shape
    const s = Math.max(w / src.videoWidth, h / src.videoHeight)
    const dw = src.videoWidth * s
    const dh = src.videoHeight * s
    const dx = x + (w - dw) / 2
    const dy = y + (h - dh) / 2
    if (cpi.mirror) {
      ctx.translate(x + w / 2, 0)
      ctx.scale(-1, 1)
      ctx.translate(-(x + w / 2), 0)
    }
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(src, dx, dy, dw, dh)
    ctx.restore()
    ctx.strokeStyle = `rgba(${rgb}, 0.95)`
    ctx.lineWidth = Math.max(2, base * 0.022)
    if (circle) ctx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2)
    else if (ctx.roundRect) ctx.roundRect(x, y, w, h, radius)
    else ctx.rect(x, y, w, h)
    ctx.stroke()
    ctx.restore()
  }

  // click ripples
  const style = opts.rippleStyle || 'ring'
  if (style !== 'none' && opts.ripples && opts.ripples.length) {
    const now = performance.now()
    ctx.save()
    for (const r of opts.ripples) {
      const age = (now - r.t0) / 1000
      if (age > 0.55) continue
      const p = age / 0.55
      const x = view.tx + r.x * view.scale
      const y = view.ty + r.y * view.scale
      if (style === 'ring' || style === 'both') {
        const radius = (9 + 30 * p) * view.zoom
        ctx.beginPath()
        ctx.arc(x, y, radius, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(${rgb}, ${(1 - p) * 0.9})`
        ctx.lineWidth = 3 * view.zoom
        ctx.stroke()
      }
      if (style === 'dot' || style === 'both') {
        const dotR = (style === 'both' ? 4 : 6) * view.zoom
        ctx.beginPath()
        ctx.arc(x, y, dotR, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${rgb}, ${(1 - p) * 0.85})`
        ctx.fill()
      }
    }
    ctx.restore()
  }
}
