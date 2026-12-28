// PunchReel — main process
// Window, screen capture via ffmpeg (gdigrab → MJPEG stream), global cursor and
// click tracking, saving recordings and MP4 conversion.
const { app, BrowserWindow, ipcMain, desktopCapturer, screen, dialog, globalShortcut, shell, session } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { spawn, spawnSync } = require('child_process')

const isSelftest = process.argv.includes('--selftest')
const isDev = process.argv.includes('--dev')

// Windows Graphics Capture (the Win11 24H2+ default) fails in remote/VM sessions.
// Force Chromium's DXGI desktop-duplication capturer so the native stream works everywhere.
if (process.platform === 'win32') {
  // (WGC left enabled — only falls back if unavailable)
}

let win = null
let cursorTimer = null
let clickProc = null
let lastClickAt = 0
let lastCursor = null
let cap = null // active ffmpeg capture
let selectedDisplaySourceId = null // used to hand system-audio loopback the right screen

const SOI = Buffer.from([0xff, 0xd8])
const EOI = Buffer.from([0xff, 0xd9])

// ---------- ffmpeg ----------
function findFfmpeg() {
  const candidates = []
  const local = path.join(os.homedir(), '.local', 'bin', 'ffmpeg.exe')
  if (fs.existsSync(local)) candidates.push(local)
  const winget = path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'WinGet', 'Packages')
  if (fs.existsSync(winget)) {
    for (const d of fs.readdirSync(winget)) {
      if (/ffmpeg/i.test(d)) {
        const root = path.join(winget, d)
        for (const sub of fs.readdirSync(root)) {
          const bin = path.join(root, sub, 'bin', 'ffmpeg.exe')
          if (fs.existsSync(bin)) candidates.push(bin)
        }
      }
    }
  }
  candidates.push('ffmpeg')
  for (const c of candidates) {
    try {
      const r = spawnSync(c, ['-version'], { timeout: 4000, windowsHide: true })
      if (r.status === 0) return c
    } catch { /* ignore */ }
  }
  return null
}

let ffmpegPathCache
function ffmpegPath() {
  if (ffmpegPathCache === undefined) ffmpegPathCache = findFfmpeg()
  return ffmpegPathCache
}

// ddagrab = GPU-backed DXGI Desktop Duplication capture. Much lighter on the CPU
// than GDI (gdigrab), and available in ffmpeg 6+ Windows builds.
let ddagrabCache
function hasDdagrab() {
  if (ddagrabCache !== undefined) return ddagrabCache
  const ff = ffmpegPath()
  if (!ff) return (ddagrabCache = false)
  try {
    const r = spawnSync(ff, ['-hide_banner', '-filters'], { timeout: 4000, windowsHide: true, encoding: 'utf8' })
    ddagrabCache = /\bddagrab\b/.test(r.stdout || '')
  } catch {
    ddagrabCache = false
  }
  return ddagrabCache
}

// ---------- global mouse click hook (PowerShell, no native modules) ----------
function startClickHook() {
  try {
    const psPath = path.join(os.tmpdir(), 'punchreel-mouse.ps1')
    const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class PunchReelMouse {
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
}
"@
$lPrev = $false; $rPrev = $false
while ($true) {
  $l = ([PunchReelMouse]::GetAsyncKeyState(1) -band 0x8000) -ne 0
  $r = ([PunchReelMouse]::GetAsyncKeyState(2) -band 0x8000) -ne 0
  if ($l -and -not $lPrev) { [Console]::Out.WriteLine("L"); [Console]::Out.Flush() }
  if ($r -and -not $rPrev) { [Console]::Out.WriteLine("R"); [Console]::Out.Flush() }
  $lPrev = $l; $rPrev = $r
  Start-Sleep -Milliseconds 6
}
`
    fs.writeFileSync(psPath, script, 'utf8')
    clickProc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psPath], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    clickProc.stdout.on('data', (chunk) => {
      const txt = chunk.toString()
      for (const line of txt.split(/\r?\n/)) {
        if (line.trim() === 'L' || line.trim() === 'R') {
          const now = performance.now()
          if (now - lastClickAt > 60) {
            lastClickAt = now
            if (win && !win.isDestroyed()) win.webContents.send('punchreel:click', line.trim())
          }
        }
      }
    })
    clickProc.on('error', () => { clickProc = null })
  } catch { clickProc = null }
}

function stopClickHook() {
  if (clickProc) { try { clickProc.kill() } catch {} clickProc = null }
}

// ---------- cursor polling ----------
function startCursorLoop() {
  stopCursorLoop()
  cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed()) return
    const pt = screen.getCursorScreenPoint()
    const displays = screen.getAllDisplays()
    let disp = displays.find((d) => pt.x >= d.bounds.x && pt.x < d.bounds.x + d.bounds.width && pt.y >= d.bounds.y && pt.y < d.bounds.y + d.bounds.height)
    if (!disp) disp = displays[0]
    const payload = {
      x: pt.x, y: pt.y,
      tx: pt.x - disp.bounds.x,
      ty: pt.y - disp.bounds.y,
      scale: disp.scaleFactor,
      displayBounds: disp.bounds,
      displayId: disp.id,
    }
    if (!lastCursor || lastCursor.tx !== payload.tx || lastCursor.ty !== payload.ty || lastCursor.displayId !== payload.displayId) {
      lastCursor = payload
      win.webContents.send('punchreel:cursor', payload)
    }
  }, 16)
}

function stopCursorLoop() {
  if (cursorTimer) { clearInterval(cursorTimer); cursorTimer = null }
}

// ---------- window ----------
function createWindow() {
  const wa = screen.getPrimaryDisplay().workAreaSize
  const envW = Number(process.env.ZR_W) || 0
  const envH = Number(process.env.ZR_H) || 0
  const width = envW || Math.min(1180, Math.max(940, Math.round(wa.width * 0.75)))
  const height = envH || Math.min(780, Math.max(620, Math.round(wa.height * 0.8)))
  win = new BrowserWindow({
    width,
    height,
    x: process.env.ZR_X ? Number(process.env.ZR_X) : 24,
    y: process.env.ZR_Y ? Number(process.env.ZR_Y) : 18,
    minWidth: Math.min(920, wa.width - 40),
    minHeight: Math.min(580, wa.height - 40),
    backgroundColor: '#0b0e14',
    show: false,
    autoHideMenuBar: true,
    title: 'PunchReel',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      backgroundThrottling: false,
    },
  })
  win.setMenuBarVisibility(false)
  // The UI is fully local: never navigate away or open child windows.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => { e.preventDefault() })

  if (isDev) {
    win.loadURL('http://localhost:5199')
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  win.webContents.on('console-message', (e, ...rest) => {
    const message = e?.message ?? rest[1]
    if ((isSelftest || process.env.ZR_DEBUG) && message && !/Security Warning/.test(message)) {
      console.log('[renderer]', message)
    }
  })
  win.once('ready-to-show', () => {
    if (!isSelftest || process.env.ZR_SHOW) win.show()
    if (process.env.ZR_DEBUG) console.log('window bounds', JSON.stringify(win.getBounds()), 'workArea', JSON.stringify(screen.getPrimaryDisplay().workArea), 'scale', screen.getPrimaryDisplay().scaleFactor)
  })
  win.on('closed', () => { win = null })
}

// ---------- screen capture through ffmpeg ----------
function startFfmpegCapture({ displayId, fps = 60, displayIndex, forceGdigrab }) {
  const ff = ffmpegPath()
  if (!ff) return { ok: false, error: 'ffmpeg was not found on this PC. Install ffmpeg to record.' }
  const displays = screen.getAllDisplays()
  const disp = displays.find((d) => d.id === displayId) || screen.getPrimaryDisplay()
  const sc = disp.scaleFactor || 1
  // Convert the display's DIP bounds to physical pixels so capture grabs exactly
  // that monitor, at any DPI scale and on any monitor in a multi-screen setup.
  let phys = null
  try { phys = screen.dipToScreenRect(null, disp.bounds) } catch { phys = null }
  const offX = Math.round(phys ? phys.x : disp.bounds.x * sc)
  const offY = Math.round(phys ? phys.y : disp.bounds.y * sc)
  const w = Math.round(phys ? phys.width : disp.bounds.width * sc)
  const h = Math.round(phys ? phys.height : disp.bounds.height * sc)
  stopFfmpegCapture()

  // Prefer GPU Desktop Duplication (ddagrab) for the primary display; secondary
  // displays use GDI so the DXGI output index can never pick the wrong monitor.
  const primaryId = screen.getPrimaryDisplay().id
  const isPrimary = disp.id === primaryId
  const useDda = !forceGdigrab && isPrimary && hasDdagrab()

  let args
  if (useDda) {
    const filter = `ddagrab=0:framerate=${fps}:draw_mouse=1,hwdownload,format=bgra,format=yuvj444p`
    args = [
      '-hide_banner', '-loglevel', 'error', '-nostdin',
      '-filter_complex', filter,
      '-an', '-c:v', 'mjpeg', '-q:v', '2', '-pix_fmt', 'yuvj444p',
      '-f', 'image2pipe', '-',
    ]
  } else {
    args = [
      '-hide_banner', '-loglevel', 'error', '-nostdin',
      '-f', 'gdigrab',
      '-framerate', String(fps),
      '-draw_mouse', '1',
      '-offset_x', String(offX),
      '-offset_y', String(offY),
      '-video_size', `${w}x${h}`,
      '-i', 'desktop',
      '-c:v', 'mjpeg', '-q:v', '2', '-pix_fmt', 'yuvj444p',
      '-f', 'image2pipe', '-',
    ]
  }
  const proc = spawn(ff, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const state = { proc, buf: Buffer.alloc(0), frames: 0, startedAt: Date.now(), fps: 0, err: '', mode: useDda ? 'ddagrab' : 'gdigrab', inFlight: 0 }
  if (process.env.ZR_DEBUG) console.log('capture engine: ' + state.mode)
  cap = state

  proc.stderr.on('data', (d) => {
    const s = d.toString()
    state.err = (state.err + s).slice(-800)
  })
  proc.stdout.on('data', (chunk) => {
    state.buf = state.buf.length ? Buffer.concat([state.buf, chunk]) : chunk
    if (state.buf.length > 8 * 1024 * 1024) state.buf = state.buf.slice(-1024 * 1024)
    while (true) {
      const s = state.buf.indexOf(SOI)
      if (s < 0) { if (state.buf.length > 2) state.buf = state.buf.slice(-2); break }
      const e = state.buf.indexOf(EOI, s + 2)
      if (e < 0) {
        if (s > 0) state.buf = state.buf.slice(s)
        break
      }
      const frame = state.buf.subarray(s + 2, e) // include SOI/EOI back in sender
      const full = state.buf.subarray(s, e + 2)
      state.buf = state.buf.slice(e + 2)
      state.frames++
      if (state.frames % 30 === 0) {
        const el = (Date.now() - state.startedAt) / 1000
        state.fps = state.frames / el
      }
      if (win && !win.isDestroyed()) {
        // Backpressure: at most 2 frames in flight so a slow renderer never
        // lets the IPC queue grow into a huge RAM backlog.
        if (state.inFlight < 2) {
          state.inFlight++
          win.webContents.send('punchreel:frame', Buffer.from(full))
        }
      }
      if (cap !== state) break
    }
  })
  proc.on('error', (e) => { state.err += String(e) })
  proc.on('exit', () => {
    if (cap === state) cap = null
  })
  return { ok: true, width: w, height: h, scaleFactor: sc, ffmpeg: ff, engine: state.mode }
}

function stopFfmpegCapture() {
  if (cap) {
    try { cap.proc.kill() } catch { /* ignore */ }
    cap = null
  }
}

// ---------- IPC ----------
ipcMain.on('punchreel:is-selftest', (e) => { e.returnValue = isSelftest })

ipcMain.on('punchreel:frame-ack', () => {
  if (cap && cap.inFlight > 0) cap.inFlight--
})

ipcMain.handle('punchreel:sources', async () => {
  const displays = screen.getAllDisplays()
  let capSources = []
  try {
    capSources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 480, height: 300 } })
  } catch { /* ignore */ }
  const thumbOf = (s) => (s && s.thumbnail && !s.thumbnail.isEmpty() ? s.thumbnail.toDataURL() : null)
  return displays.map((d, i) => {
    const sc = d.scaleFactor || 1
    const match = capSources.find((s) => String(s.display_id) === String(d.id)) || capSources[i] || capSources[0] || null
    return {
      id: `display:${d.id}`,
      displayId: d.id,
      displayIndex: i,
      sourceId: match?.id || null,
      name: d.label ? `${d.label}` : displays.length > 1 ? `Display ${i + 1}` : 'Entire screen',
      kind: 'screen',
      resolution: `${Math.round(d.bounds.width * sc)}×${Math.round(d.bounds.height * sc)}`,
      thumbnail: thumbOf(match) || thumbOf(capSources[i]) || thumbOf(capSources[0]),
      displayBounds: d.bounds,
      scaleFactor: sc,
      primary: d.id === screen.getPrimaryDisplay().id,
    }
  })
})

ipcMain.handle('punchreel:display-info', () => {
  const d = screen.getPrimaryDisplay()
  return { bounds: d.bounds, scaleFactor: d.scaleFactor, id: d.id, size: d.size }
})

ipcMain.handle('punchreel:capture-start', (_e, opts) => {
  try {
    const res = startFfmpegCapture(opts || {})
    return res
  } catch (e) {
    return { ok: false, error: String(e) }
  }
})

ipcMain.handle('punchreel:capture-stop', () => {
  stopFfmpegCapture()
  return true
})

ipcMain.handle('punchreel:capture-stats', () => ({ frames: cap?.frames || 0, fps: cap?.fps || 0, err: cap?.err || '' }))

ipcMain.handle('punchreel:has-ffmpeg', () => !!ffmpegPath())

function targetDir(customDir) {
  let dir = path.join(app.getPath('videos'), 'PunchReel')
  if (customDir && typeof customDir === 'string') {
    try {
      fs.mkdirSync(customDir, { recursive: true })
      dir = customDir
    } catch { /* fall back to Videos/PunchReel */ }
  }
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function buildRawPath({ dir: customDir, prefix, mime }) {
  const dir = targetDir(customDir)
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
  const ext = mime && mime.includes('mp4') ? 'mp4' : 'webm'
  const cleanPrefix = String(prefix || 'PunchReel').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 40) || 'PunchReel'
  return { dir, rawPath: path.join(dir, `${cleanPrefix}-${stamp}.${ext}`) }
}

async function finalizeRecordingFile(rawPath, { duration, convertToMp4, codec, audioCodec, mime }) {
  const dir = path.dirname(rawPath)
  const ext = (mime && mime.includes('mp4')) || /\.mp4$/i.test(rawPath) ? 'mp4' : 'webm'
  let finalPath = rawPath
  let converted = false
  // Convert WebM input, or a non-H.264 MP4 (VP9/AV1 fallback encoder), to a widely
  // playable H.264/AAC MP4 when ffmpeg is available and conversion is enabled.
  const needsH264 = (ext === 'webm' || (codec && codec !== 'avc'))
  const needsAudioFix = !!(audioCodec && audioCodec !== 'aac')
  if (convertToMp4 && (needsH264 || needsAudioFix)) {
    const ffmpeg = ffmpegPath()
    if (ffmpeg) {
      const base = rawPath.replace(/\.(webm|mp4)$/, '')
      const mp4Path = base + '.h264.mp4'
      // Keep the video stream untouched when only the audio codec needs fixing.
      const videoArgs = needsH264
        ? ['-map', '0:v:0', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p']
        : ['-map', '0:v:0', '-c:v', 'copy']
      const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', rawPath, ...videoArgs, '-map', '0:a:0?', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', mp4Path]
      const res = await new Promise((resolve) => {
        const p = spawn(ffmpeg, args, { windowsHide: true })
        let err = ''
        p.stderr.on('data', (d) => { err += d.toString() })
        p.on('close', (code) => resolve({ code, err }))
        p.on('error', (e) => resolve({ code: 1, err: String(e) }))
      })
      if (res.code === 0 && fs.existsSync(mp4Path)) {
        try { fs.unlinkSync(rawPath) } catch {}
        const finalMp4 = base + '.mp4'
        try { if (fs.existsSync(finalMp4)) fs.unlinkSync(finalMp4) } catch {}
        try { fs.renameSync(mp4Path, finalMp4) } catch { finalPath = mp4Path }
        finalPath = fs.existsSync(finalMp4) ? finalMp4 : mp4Path
        converted = true
      } else if (res.err) {
        console.log('mp4 convert failed: ' + res.err.slice(-400))
      }
    }
  }
  const stat = fs.statSync(finalPath)
  return { ok: true, path: finalPath, size: stat.size, converted, duration, dir }
}

// ---------- streaming recording to disk (bounded RAM) ----------
let recSeq = 0
const recFiles = new Map()

ipcMain.handle('punchreel:recording-begin', async (_e, opts = {}) => {
  try {
    const { dir, rawPath } = buildRawPath({ dir: opts.dir, prefix: opts.prefix, mime: opts.mime || 'video/mp4' })
    const token = `rec-${Date.now()}-${++recSeq}`
    const fd = fs.openSync(rawPath, 'w+')
    recFiles.set(token, { fd, rawPath, dir, position: 0, bytes: 0 })
    return { ok: true, token, path: rawPath }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
})

ipcMain.on('punchreel:recording-write', (_e, token, data, position) => {
  const f = recFiles.get(token)
  if (!f || !data) return
  try {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength)
    fs.writeSync(f.fd, buf, 0, buf.length, position)
    f.bytes += buf.length
    if (position + buf.length > f.position) f.position = position + buf.length
  } catch (e) {
    console.log('recording write error: ' + (e?.message || String(e)))
  }
})

ipcMain.handle('punchreel:recording-finish', async (_e, token, opts = {}) => {
  const f = recFiles.get(token)
  if (!f) return { ok: false, error: 'Recording session not found' }
  recFiles.delete(token)
  try { fs.closeSync(f.fd) } catch {}
  try {
    return await finalizeRecordingFile(f.rawPath, opts)
  } catch (e) {
    return { ok: false, error: String(e) }
  }
})

ipcMain.handle('punchreel:recording-cancel', (_e, token) => {
  const f = recFiles.get(token)
  if (!f) return true
  recFiles.delete(token)
  try { fs.closeSync(f.fd) } catch {}
  try { fs.unlinkSync(f.rawPath) } catch {}
  return true
})

ipcMain.handle('punchreel:save-recording', async (_e, { data, mime, duration, convertToMp4, codec, audioCodec, dir: customDir, prefix }) => {
  try {
    const { rawPath } = buildRawPath({ dir: customDir, prefix, mime })
    fs.writeFileSync(rawPath, Buffer.from(data))
    return await finalizeRecordingFile(rawPath, { duration, convertToMp4, codec, audioCodec, mime })
  } catch (e) {
    return { ok: false, error: String(e) }
  }
})

ipcMain.handle('punchreel:select-display-source', (_e, sourceId) => {
  selectedDisplaySourceId = sourceId || null
  return true
})

ipcMain.handle('punchreel:reveal', (_e, filePath) => {
  if (filePath && fs.existsSync(filePath)) shell.showItemInFolder(filePath)
  return true
})

ipcMain.handle('punchreel:open-file', (_e, filePath) => {
  if (filePath && fs.existsSync(filePath)) shell.openPath(filePath)
  return true
})

ipcMain.handle('punchreel:get-videos-dir', () => path.join(app.getPath('videos'), 'PunchReel'))

ipcMain.handle('punchreel:choose-folder', async () => {
  try {
    const res = await dialog.showOpenDialog(win || undefined, {
      title: 'Choose where recordings are saved',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: app.getPath('videos'),
    })
    if (res.canceled || !res.filePaths?.length) return null
    return res.filePaths[0]
  } catch { return null }
})

// ---------- configurable global hotkeys ----------
const HOTKEY_PRESETS = {
  default: { toggle: 'CommandOrControl+Shift+R', stop: 'CommandOrControl+Shift+S' },
  f9: { toggle: 'F9', stop: 'CommandOrControl+Shift+S' },
  f10: { toggle: 'F10', stop: 'CommandOrControl+Shift+S' },
  alt: { toggle: 'Alt+R', stop: 'Alt+S' },
}

function applyShortcuts(preset) {
  const p = HOTKEY_PRESETS[preset] || HOTKEY_PRESETS.default
  try { globalShortcut.unregisterAll() } catch { /* ignore */ }
  const registered = {}
  try {
    registered.toggle = !!globalShortcut.register(p.toggle, () => {
      if (win && !win.isDestroyed()) win.webContents.send('punchreel:toggle-recording', 'toggle')
    })
    registered.stop = !!globalShortcut.register(p.stop, () => {
      if (win && !win.isDestroyed()) win.webContents.send('punchreel:toggle-recording', 'stop')
    })
  } catch { /* ignore */ }
  return { ok: true, preset: HOTKEY_PRESETS[preset] ? preset : 'default', ...registered }
}

ipcMain.handle('punchreel:set-shortcuts', (_e, preset) => applyShortcuts(preset))

ipcMain.handle('punchreel:minimize', () => { if (win) win.minimize() })
ipcMain.handle('punchreel:restore', () => { if (win) { win.restore(); win.show(); win.focus() } })
ipcMain.handle('punchreel:quit', () => { app.quit() })

// ---------- selftest cursor driver ----------
function runSelftestCursorDrive() {
  const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class ZRMv {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
}
"@
$w = [ZRMv]::GetSystemMetrics(0)
$h = [ZRMv]::GetSystemMetrics(1)
Start-Sleep -Milliseconds 800
for ($i = 0; $i -lt 300; $i++) {
  $x = [int]($w*0.5 + $w*0.28*[Math]::Cos($i/16.0))
  $y = [int]($h*0.5 + $h*0.24*[Math]::Sin($i/16.0))
  [void][ZRMv]::SetCursorPos($x, $y)
  if ($i -eq 80 -or $i -eq 170) {
    [ZRMv]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
    Start-Sleep -Milliseconds 40
    [ZRMv]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
  }
  Start-Sleep -Milliseconds 28
}
`
  const p = path.join(os.tmpdir(), 'punchreel-selftest-cursor.ps1')
  fs.writeFileSync(p, ps, 'utf8')
  return spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', p], { windowsHide: true, stdio: 'ignore' })
}

// ---------- app lifecycle ----------
app.whenReady().then(() => {
  createWindow()
  startCursorLoop()
  startClickHook()

  // Allow mic/camera/display-capture and hand getDisplayMedia the exact screen
  // plus Windows loopback system audio.
  try {
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(['media', 'display-capture', 'audioCapture', 'videoCapture'].includes(permission))
    })
    session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
      try {
        if (request.videoRequested) {
          const sources = await desktopCapturer.getSources({ types: ['screen'] })
          const source = sources.find((s) => s.id === selectedDisplaySourceId) || sources[0]
          if (source) callback({ video: source, audio: request.audioRequested ? 'loopback' : undefined })
          else callback(null)
        } else if (request.audioRequested) {
          // Audio-only loopback: does not touch the video capturer at all.
          callback({ audio: 'loopback' })
        } else {
          callback(null)
        }
      } catch {
        callback(null)
      }
    })
  } catch (e) {
    console.log('display media handler setup failed: ' + e.message)
  }

  applyShortcuts('default')

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  if (isSelftest) {
    setTimeout(() => {
      try {
        const proc = runSelftestCursorDrive()
        setTimeout(() => { try { proc.kill() } catch {} }, 16000)
      } catch (e) { console.log('selftest cursor drive failed', e) }
    }, 1500)
  }
})

app.on('will-quit', () => {
  stopCursorLoop()
  stopClickHook()
  stopFfmpegCapture()
  for (const f of recFiles.values()) { try { fs.closeSync(f.fd) } catch {} }
  recFiles.clear()
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  app.quit()
})

ipcMain.on('punchreel:selftest-done', (_e, result) => {
  console.log('SELFTEST_RESULT ' + JSON.stringify(result))
  setTimeout(() => app.quit(), 400)
})
