import { useCallback, useEffect, useRef, useState } from 'react'
import { AutoCamera, drawFrame } from './camera.js'
import { ACCENTS, MOTIONS } from './settings.js'
import { Muxer, ArrayBufferTarget, StreamTarget } from 'mp4-muxer'

function applyCameraSettings(cam, s) {
  cam.zoomLevel = s.zoomLevel
  cam.idleDelay = s.idleDelay
  cam.followClicks = s.followClicks
  cam.zoomTrigger = s.zoomTrigger || 'clicks'
  cam.comfort = typeof s.comfort === 'number' ? s.comfort : 0.5
  const m = MOTIONS[s.motionPreset] || MOTIONS.balanced
  // Follow speed scales every easing time constant: faster = smaller tau.
  const speed = Math.min(2.5, Math.max(0.4, Number(s.followSpeed) || 1))
  const k = 1 / speed
  cam.panTau = m.panTau * k
  cam.zoomTau = m.zoomTau * k
  cam.zoomInTau = m.zoomInTau * k
  cam.zoomOutTau = m.zoomOutTau * k
  cam.maxPanSpeed = 1400 * speed
}

export const ASPECT_RATIOS = {
  screen: null, // match the captured screen exactly (full screen, no crop)
  '16:9': 16 / 9,
  '16:10': 16 / 10,
  '1:1': 1,
  '9:16': 9 / 16,
}

// Width/height of any drawable source (VideoFrame, ImageBitmap, video, canvas).
function mediaSize(m) {
  if (!m) return null
  const w = m.displayWidth || m.videoWidth || m.width || 0
  const h = m.displayHeight || m.videoHeight || m.height || 0
  return w > 0 && h > 0 ? { w, h } : null
}

export function parseDims(res) {
  const m = /(\d+)\s*[×x]\s*(\d+)/.exec(res || '')
  if (!m) return null
  const w = Number(m[1])
  const h = Number(m[2])
  return w > 0 && h > 0 ? { w, h } : null
}

export function aspectFor(settings, source, bitmap) {
  const named = ASPECT_RATIOS[settings.aspect]
  if (named) return named
  const dims = parseDims(source?.resolution)
  if (dims) return dims.w / dims.h
  if (bitmap && bitmap.width > 0 && bitmap.height > 0) return bitmap.width / bitmap.height
  return 16 / 9
}

export function outputSize(quality, aspect, sourceDims) {
  // Native: exact physical pixels of the captured screen (no scaling at all).
  if (String(quality) === 'native' && sourceDims && sourceDims.w > 0 && sourceDims.h > 0) {
    let w = Math.round(sourceDims.w)
    let h = Math.round(sourceDims.h)
    w -= w % 2
    h -= h % 2
    return { w, h }
  }
  const h0 = Number(String(quality).replace('p', '')) || 1080
  const a = aspect
  let w, h
  if (a >= 1) {
    h = h0
    w = Math.round(h * a)
  } else {
    w = h0
    h = Math.round(w / a)
  }
  w -= w % 2
  h -= h % 2
  return { w, h }
}

function pickMime() {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4;codecs=avc1.640028',
    'video/mp4;codecs=avc1',
    'video/mp4',
  ]
  for (const c of candidates) {
    try {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(c)) return c
    } catch { /* ignore */ }
  }
  return ''
}

export function useRecorder(settings) {
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  const canvasRef = useRef(null)
  const camRef = useRef(new AutoCamera())
  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const tickRef = useRef(null)
  const elapsedRef = useRef(null)
  const ripplesRef = useRef([])
  const cursorRef = useRef(null)
  const sourceMetaRef = useRef(null)
  const simTimeRef = useRef(0)
  const lastFrameRef = useRef(0)
  const frameCountRef = useRef(0)
  const recordingRef = useRef(false)
  const capturingRef = useRef(false)
  const startingRef = useRef(false)
  const finalizeRef = useRef(null)
  const finalizeStreamedRef = useRef(null)
  const stopRecordingRef = useRef(null)
  const bitmapRef = useRef(null)
  const pendingBufRef = useRef(null)
  const decodingRef = useRef(false)
  const firstFrameRef = useRef(null)
  const fpsRef = useRef({ count: 0, t0: 0, value: 0 })
  const encoderRef = useRef(null)
  const muxerRef = useRef(null)
  const muxTargetRef = useRef(null)
  const recTokenRef = useRef(null)
  // audio graph
  const audioCtxRef = useRef(null)
  const audioProcessorRef = useRef(null)
  const audioStreamsRef = useRef([])
  const audioNodesRef = useRef([])
  const micGainRef = useRef(null)
  const sysGainRef = useRef(null)
  const analyserRef = useRef(null)
  const audioEncoderRef = useRef(null)
  const audioMuxCodecRef = useRef(null)
  const audioLastTsRef = useRef(-1)
  const audioMeterTimeRef = useRef(0)
  // webcam
  const cameraStreamRef = useRef(null)
  const cameraVideoRef = useRef(null)
  const firstTsRef = useRef(0)
  const encFrameRef = useRef(0)
  const droppedRef = useRef(0)
  const lastEncRef = useRef(0)
  const recStartRef = useRef(0)
  const stoppingRef = useRef(false)
  const codecMuxRef = useRef('avc')
  const newFrameRef = useRef(false)
  const lastDrawKeyRef = useRef('')
  const streamRef = useRef(null)
  const readerRef = useRef(null)
  const usingStreamRef = useRef(false)

  const [sources, setSources] = useState([])
  const [selectedSource, setSelectedSource] = useState(null)
  const [capturing, setCapturing] = useState(false)
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [liveZoom, setLiveZoom] = useState(1)
  const [captureFps, setCaptureFps] = useState(0)
  const [countdown, setCountdown] = useState(0)
  const [hasFfmpeg, setHasFfmpeg] = useState(true)
  const [devices, setDevices] = useState({ mics: [], cameras: [] })
  const [audioLevel, setAudioLevel] = useState(0)
  const [mediaError, setMediaError] = useState(null)
  const [cameraStream, setCameraStream] = useState(null)

  const api = window.api || null

  // ---------- sources ----------
  const refreshSources = useCallback(async () => {
    if (!api?.getSources) return
    try {
      const list = await api.getSources()
      setSources(list)
      setSelectedSource((prev) => {
        const still = prev && list.find((s) => s.id === prev.id)
        return still || list.find((s) => s.primary) || list[0] || null
      })
    } catch (e) {
      setError('Could not list screens: ' + String(e))
    }
  }, [api])

  const [output, setOutput] = useState({ w: 1920, h: 1080 })
  const selectedSourceRef = useRef(null)
  selectedSourceRef.current = selectedSource

  // ---------- canvas sizing ----------
  const applyCanvasSize = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const s = settingsRef.current
    const sz = mediaSize(bitmapRef.current)
    const dims = parseDims(selectedSourceRef.current?.resolution) || sz
    const { w, h } = outputSize(s.quality, aspectFor(s, selectedSourceRef.current, bitmapRef.current), dims)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    setOutput((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    const cam = camRef.current
    applyCameraSettings(cam, s)
    if (cam.srcW) cam.reset(cam.srcW, cam.srcH, w, h)
  }, [])

  // ---------- video encoding (WebCodecs → MP4) ----------
  const encodeCanvas = useCallback((canvas) => {
    const enc = encoderRef.current
    if (!enc || enc.state !== 'configured') return
    try {
      const now = performance.now()
      const targetFps = Number(settingsRef.current.fps) || 60
      if (now - lastEncRef.current < (1000 / targetFps) - 1.5) return
      if (enc.encodeQueueSize > 3) { droppedRef.current++; return }
      lastEncRef.current = now
      if (!firstTsRef.current) firstTsRef.current = now
      const ts = Math.round((now - firstTsRef.current) * 1000)
      const vf = new VideoFrame(canvas, { timestamp: ts })
      enc.encode(vf, { keyFrame: encFrameRef.current % 90 === 0 })
      vf.close()
      encFrameRef.current++
    } catch (e) {
      if (!encodeCanvas._warned) { encodeCanvas._warned = true; console.log('encode error: ' + e.message) }
    }
  }, [])

  // ---------- render ----------
  const renderNow = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    // Hidden window and not recording: nothing to show, skip the whole composite.
    if (document.hidden && !recordingRef.current) { lastFrameRef.current = 0; return }
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
    const now = performance.now()
    const dt = lastFrameRef.current ? (now - lastFrameRef.current) / 1000 : 1 / 60
    lastFrameRef.current = now
    const cam = camRef.current
    const bmp = bitmapRef.current
    const sz = mediaSize(bmp)
    if (!sz) return
    if (cam.srcW !== sz.w || cam.srcH !== sz.h) {
      cam.reset(sz.w, sz.h, canvas.width, canvas.height)
    }
    const s = settingsRef.current
    applyCameraSettings(cam, s)
    cam.update(dt)
    simTimeRef.current += dt

    const ripples = ripplesRef.current
    const cutoff = now - 600
    if (ripples.length && ripples[0].t0 < cutoff) {
      ripplesRef.current = ripples.filter((r) => r.t0 >= cutoff)
    }
    const rippleStyle = s.rippleStyle || 'ring'
    const activeRipples = rippleStyle !== 'none' ? ripplesRef.current : []
    const accent = ACCENTS[s.accent] || ACCENTS.blue

    // Only composite when something actually changed (new source frame, camera
    // motion, ripple animation, or canvas resize). While everything is still
    // this skips the expensive full-canvas resample, keeping CPU free and lag low.
    const drawKey = `${canvas.width}x${canvas.height}|${cam.zoom.toFixed(4)}|${cam.cx.toFixed(1)}|${cam.cy.toFixed(1)}`
    const needDraw = newFrameRef.current || activeRipples.length > 0 || drawKey !== lastDrawKeyRef.current
    if (needDraw) {
      newFrameRef.current = false
      lastDrawKeyRef.current = drawKey
      const camVideo = cameraVideoRef.current
      drawFrame(ctx, bmp, cam, {
        ripples: activeRipples,
        rippleStyle,
        accentRgb: accent.rgb,
        spotlight: !!s.cursorSpotlight,
        background: s.background,
        camera: s.cameraEnabled && camVideo && camVideo.readyState >= 2 && camVideo.videoWidth
          ? {
              source: camVideo,
              position: s.cameraPosition,
              size: s.cameraSize,
              shape: s.cameraShape,
              mirror: s.cameraMirror,
            }
          : null,
      })
    }
    frameCountRef.current++
    if (recordingRef.current) encodeCanvas(canvas)
    if (frameCountRef.current % 12 === 0 && !document.hidden) setLiveZoom(cam.zoom)
  }, [])

  // ---------- frame ingestion ----------
  const pump = useCallback(async () => {
    if (decodingRef.current) return
    const buf = pendingBufRef.current
    if (!buf) return
    pendingBufRef.current = null
    decodingRef.current = true
    try {
      const blob = new Blob([buf], { type: 'image/jpeg' })
      const bmp = await createImageBitmap(blob)
      const old = bitmapRef.current
      bitmapRef.current = bmp
      newFrameRef.current = true
      if (old && old.close) old.close()
      if (!firstFrameRef.current) firstFrameRef.current = bmp
      const f = fpsRef.current
      f.count++
      const now = performance.now()
      if (!f.t0) f.t0 = now
      if (now - f.t0 > 700) {
        f.value = (f.count / (now - f.t0)) * 1000
        f.count = 0
        f.t0 = now
        setCaptureFps(Math.round(f.value))
      }
      if (capturingRef.current) renderNow()
    } catch (e) { if (!pump._w) { pump._w = 1; console.log('input error ' + (e && e.stack || e)) } }
    decodingRef.current = false
    if (pendingBufRef.current) pump()
  }, [renderNow])

  const tick = useCallback(() => {
    try { renderNow() } catch (e) { if (!tick._w) { tick._w = 1; console.log('render error ' + (e && e.stack || e)) } }
  }, [renderNow])

  const startTick = useCallback(() => {
    if (tickRef.current) return
    lastFrameRef.current = 0
    tickRef.current = setInterval(tick, 1000 / 60)
  }, [tick])

  const stopTick = useCallback(() => {
    if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null }
  }, [])

  // ---------- devices, audio & webcam ----------
  const refreshDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return
      const list = await navigator.mediaDevices.enumerateDevices()
      setDevices({
        mics: list.filter((d) => d.kind === 'audioinput'),
        cameras: list.filter((d) => d.kind === 'videoinput'),
      })
    } catch { /* ignore */ }
  }, [])

  // Encode one mixed audio block (already stereo 48 kHz) into the muxer.
  const encodeAudioBlock = useCallback((input) => {
    const enc = audioEncoderRef.current
    if (!enc || enc.state !== 'configured' || !recordingRef.current) return
    if (!firstTsRef.current) return
    const frames = input.length
    const sr = input.sampleRate || 48000
    const channels = 2
    const data = new Float32Array(frames * channels)
    const ch0 = input.getChannelData(0)
    const ch1 = input.numberOfChannels > 1 ? input.getChannelData(1) : ch0
    data.set(ch0, 0)
    data.set(ch1, frames)
    // Audio timestamps start at 0 and advance by the block duration. (The muxer
    // rejects the first audio chunk unless its timestamp is exactly 0.)
    const blockUs = Math.round((frames / sr) * 1_000_000)
    let ts = audioLastTsRef.current < 0 ? 0 : audioLastTsRef.current + blockUs
    if (ts <= audioLastTsRef.current) ts = audioLastTsRef.current + 1
    audioLastTsRef.current = ts
    try {
      const ad = new AudioData({
        format: 'f32-planar',
        sampleRate: sr,
        numberOfFrames: frames,
        numberOfChannels: channels,
        timestamp: ts,
        data,
      })
      enc.encode(ad)
      ad.close()
    } catch (e) {
      if (!encodeAudioBlock._w) { encodeAudioBlock._w = 1; console.log('audio encode error: ' + (e?.message || e)) }
    }
  }, [])

  const stopAudio = useCallback(() => {
    const proc = audioProcessorRef.current
    audioProcessorRef.current = null
    if (proc) { try { proc.onaudioprocess = null; proc.disconnect() } catch {} }
    for (const s of audioStreamsRef.current) {
      try { s.getTracks().forEach((t) => t.stop()) } catch {}
    }
    audioStreamsRef.current = []
    for (const n of audioNodesRef.current) { try { n.disconnect() } catch {} }
    audioNodesRef.current = []
    micGainRef.current = null
    sysGainRef.current = null
    analyserRef.current = null
    const ctx = audioCtxRef.current
    audioCtxRef.current = null
    if (ctx) { try { ctx.close() } catch {} }
    setAudioLevel(0)
  }, [])

  const startAudio = useCallback(async () => {
    stopAudio()
    const s = settingsRef.current
    const wantMic = !!s.micEnabled
    const wantSys = !!s.internalAudioEnabled
    if (!wantMic && !wantSys) { setMediaError(null); return }
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) throw new Error('Web Audio is not available')
      const ctx = new AC({ sampleRate: 48000 })
      audioCtxRef.current = ctx
      if (ctx.state === 'suspended') { try { await ctx.resume() } catch {} }
      const proc = ctx.createScriptProcessor(4096, 2, 2)
      proc.channelCount = 2
      proc.channelCountMode = 'explicit'
      proc.channelInterpretation = 'speakers'
      audioProcessorRef.current = proc
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyserRef.current = analyser
      const silent = ctx.createGain()
      silent.gain.value = 0
      proc.connect(silent)
      silent.connect(ctx.destination)
      audioNodesRef.current.push(silent)
      proc.onaudioprocess = (ev) => {
        try {
          const input = ev.inputBuffer
          // output silent so nothing loops back into the speakers
          for (let c = 0; c < ev.outputBuffer.numberOfChannels; c++) ev.outputBuffer.getChannelData(c).fill(0)
          // level meter (throttled)
          const now = performance.now()
          if (now - audioMeterTimeRef.current > 90) {
            audioMeterTimeRef.current = now
            const ch = input.getChannelData(0)
            let sum = 0
            let n = 0
            for (let i = 0; i < ch.length; i += 16) { sum += ch[i] * ch[i]; n++ }
            setAudioLevel(Math.min(1, Math.sqrt(sum / Math.max(1, n)) * 4))
          }
          encodeAudioBlock(input)
        } catch (e) { if (!proc._w) { proc._w = 1; console.log('audio proc error: ' + (e?.message || e)) } }
      }

      // Microphone
      if (wantMic) {
        try {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access unavailable')
          const constraints = {
            audio: {
              ...(s.micDevice ? { deviceId: { exact: s.micDevice } } : {}),
              echoCancellation: true,
              noiseSuppression: true,
            },
            video: false,
          }
          const stream = await navigator.mediaDevices.getUserMedia(constraints)
          audioStreamsRef.current.push(stream)
          const src = ctx.createMediaStreamSource(stream)
          const gain = ctx.createGain()
          gain.gain.value = typeof s.micVolume === 'number' ? s.micVolume : 1
          src.connect(gain)
          gain.connect(proc)
          gain.connect(analyser)
          micGainRef.current = gain
          audioNodesRef.current.push(src, gain)
        } catch (e) {
          setMediaError('Microphone: ' + (e?.message || String(e)))
        }
      }

      // System / internal audio via Electron loopback
      if (wantSys) {
        try {
          if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('System audio capture unavailable')
          if (api?.selectDisplaySource) {
            await api.selectDisplaySource(selectedSourceRef.current?.sourceId || null)
          }
          const stream = await navigator.mediaDevices.getDisplayMedia({ video: false, audio: true })
          // Some builds may still hand back a video track; release it if so.
          try { stream.getVideoTracks().forEach((t) => t.stop()) } catch {}
          const audioTracks = stream.getAudioTracks()
          if (!audioTracks.length) {
            try { stream.getTracks().forEach((t) => t.stop()) } catch {}
            throw new Error('No system audio track was provided')
          }
          audioStreamsRef.current.push(stream)
          const audioOnly = new MediaStream(audioTracks)
          const src = ctx.createMediaStreamSource(audioOnly)
          const gain = ctx.createGain()
          gain.gain.value = typeof s.systemVolume === 'number' ? s.systemVolume : 1
          src.connect(gain)
          gain.connect(proc)
          gain.connect(analyser)
          sysGainRef.current = gain
          audioNodesRef.current.push(src, gain)
        } catch (e) {
          setMediaError('System audio: ' + (e?.message || String(e)))
        }
      }
      refreshDevices()
    } catch (e) {
      setMediaError('Audio: ' + (e?.message || String(e)))
      stopAudio()
    }
  }, [api, encodeAudioBlock, refreshDevices, stopAudio])

  const stopCamera = useCallback(() => {
    const stream = cameraStreamRef.current
    cameraStreamRef.current = null
    if (stream) { try { stream.getTracks().forEach((t) => t.stop()) } catch {} }
    const v = cameraVideoRef.current
    if (v) { try { v.srcObject = null } catch {} }
    setCameraStream(null)
  }, [])

  const startCamera = useCallback(async () => {
    stopCamera()
    const s = settingsRef.current
    if (!s.cameraEnabled) return
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access unavailable')
      const video = {
        ...(s.cameraDevice ? { deviceId: { exact: s.cameraDevice } } : {}),
        width: { ideal: 1280 },
        height: { ideal: 720 },
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false })
      cameraStreamRef.current = stream
      let v = cameraVideoRef.current
      if (!v) {
        v = document.createElement('video')
        v.muted = true
        v.playsInline = true
        v.autoplay = true
        cameraVideoRef.current = v
      }
      v.srcObject = stream
      try { await v.play() } catch { /* ignore */ }
      setCameraStream(stream)
      refreshDevices()
    } catch (e) {
      setMediaError('Camera: ' + (e?.message || String(e)))
    }
  }, [refreshDevices, stopCamera])

  // ---------- capture ----------
  const stopStreamCapture = useCallback(() => {
    const reader = readerRef.current
    readerRef.current = null
    if (reader) { try { reader.cancel() } catch {} }
    const stream = streamRef.current
    streamRef.current = null
    if (stream) { try { stream.getTracks().forEach((t) => t.stop()) } catch {} }
    const old = bitmapRef.current
    if (old && typeof old.close === 'function') { try { old.close() } catch {} }
    bitmapRef.current = null
    usingStreamRef.current = false
  }, [])

  const stopCapture = useCallback(() => {
    stopTick()
    pendingBufRef.current = null
    decodingRef.current = false
    stopStreamCapture()
    stopAudio()
    stopCamera()
    if (api?.stopCapture) api.stopCapture()
    capturingRef.current = false
    setCapturing(false)
    setCaptureFps(0)
  }, [api, stopTick, stopStreamCapture, stopAudio, stopCamera])

  // Preferred pipeline: Chromium's native desktop capture (GPU: DXGI / WGC),
  // read as VideoFrames through MediaStreamTrackProcessor. No JPEG encode/decode,
  // no IPC copy per frame, no ffmpeg process — much lower CPU while recording.
  const startStreamCapture = useCallback(async (src, fps) => {
    const md = navigator.mediaDevices
    const TP = window.MediaStreamTrackProcessor
    if (!md || !md.getUserMedia || !TP || !src?.sourceId) {
      throw new Error('desktop stream capture not available')
    }
    // Prefer the modern getDisplayMedia path (main process's setDisplayMediaRequestHandler
    // hands back the exact screen); fall back to the legacy chromeMediaSource constraint.
    let stream = null
    if (md.getDisplayMedia && api?.selectDisplaySource) {
      try {
        await api.selectDisplaySource(src.sourceId)
        const g = await md.getDisplayMedia({ video: { frameRate: { ideal: fps } }, audio: false })
        if (g.getVideoTracks()[0]) stream = g
        else { try { g.getTracks().forEach((t) => t.stop()) } catch {} }
      } catch (e) {
        console.log('getDisplayMedia failed: ' + (e?.message || String(e)))
      }
    }
    if (!stream) {
      stream = await md.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: src.sourceId,
            maxFrameRate: fps,
          },
        },
      })
    }
    const track = stream.getVideoTracks()[0]
    if (!track) { try { stream.getTracks().forEach((t) => t.stop()) } catch {} throw new Error('no video track') }
    // Keep detail sharp for text instead of smoothing it away.
    try { track.contentHint = 'detail' } catch { /* ignore */ }
    const processor = new TP({ track })
    streamRef.current = stream
    readerRef.current = processor.readable.getReader()
    usingStreamRef.current = true

    const reader = readerRef.current
    ;(async () => {
      try {
        while (readerRef.current === reader) {
          const { value: frame, done } = await reader.read()
          if (done) break
          if (readerRef.current !== reader) { try { frame.close() } catch {} break }
          const old = bitmapRef.current
          bitmapRef.current = frame
          newFrameRef.current = true
          if (old && old !== frame && typeof old.close === 'function') { try { old.close() } catch {} }
          const f = fpsRef.current
          f.count++
          const now = performance.now()
          if (!f.t0) f.t0 = now
          if (now - f.t0 > 700) {
            f.value = (f.count / (now - f.t0)) * 1000
            f.count = 0
            f.t0 = now
            setCaptureFps(Math.round(f.value))
          }
          if (capturingRef.current) renderNow()
        }
      } catch (e) {
        console.log('stream read ended: ' + (e?.message || String(e)))
      }
    })()
    return true
  }, [renderNow])

  const startCapture = useCallback(async (source) => {
    const src = source || selectedSource
    if (!src) { setError('Pick a screen first.'); return false }
    try {
      setError(null)
      stopCapture()
      sourceMetaRef.current = src
      firstFrameRef.current = null
      fpsRef.current = { count: 0, t0: 0, value: 0 }
      const targetFps = Number(settingsRef.current.fps) || 30
      const captureFpsTarget = targetFps >= 60 ? 60 : targetFps
      let started = false
      if (src.sourceId) {
        try {
          await startStreamCapture(src, captureFpsTarget)
          started = true
        } catch (e) {
          console.log('native stream capture failed, falling back to ffmpeg: ' + (e?.message || String(e)))
        }
      }
      let usedFfmpeg = false
      if (!started) {
        if (!api?.startCapture) { setError('Screen capture is not available.'); return false }
        const res = await api.startCapture({ displayId: src.displayId, fps: captureFpsTarget, displayIndex: src.displayIndex })
        if (!res?.ok) {
          setError(res?.error || 'Could not start screen capture')
          return false
        }
        usedFfmpeg = true
      }
      const waitForFrame = async (limit) => {
        const t0 = performance.now()
        while (!bitmapRef.current && performance.now() - t0 < limit) {
          await new Promise((r) => setTimeout(r, 40))
        }
        return !!bitmapRef.current
      }
      let gotFrame = await waitForFrame(usedFfmpeg ? 3200 : 5000)
      // If the GPU (ddagrab) capture produced no frames, retry with classic GDI capture.
      if (!gotFrame && usedFfmpeg) {
        console.log('capture produced no frames — retrying with gdigrab')
        const res = await api.startCapture({ displayId: src.displayId, fps: captureFpsTarget, forceGdigrab: true })
        if (res?.ok) gotFrame = await waitForFrame(5000)
      }
      const sz = mediaSize(bitmapRef.current)
      if (!sz) {
        setError('No frames arrived from the screen capture.')
        stopStreamCapture()
        if (api?.stopCapture) api.stopCapture()
        return false
      }
      const canvas = canvasRef.current
      const s0 = settingsRef.current
      const exact = outputSize(s0.quality, aspectFor(s0, src, bitmapRef.current), sz)
      if (canvas.width !== exact.w || canvas.height !== exact.h) {
        canvas.width = exact.w
        canvas.height = exact.h
      }
      setOutput((prev) => (prev.w === exact.w && prev.h === exact.h ? prev : exact))
      camRef.current.reset(sz.w, sz.h, canvas.width, canvas.height)
      camRef.current.lastActivity = -1e9
      capturingRef.current = true
      setCapturing(true)
      startTick()
      // Bring up mic / system audio / webcam (best-effort; they never block video).
      await Promise.allSettled([startAudio(), startCamera()])
      return true
    } catch (e) {
      console.log('capture error: ' + (e?.name || '') + ' ' + (e?.message || String(e)))
      setError('Screen capture failed: ' + (e?.message || String(e)))
      return false
    }
  }, [api, selectedSource, startTick, stopCapture, startStreamCapture, stopStreamCapture, startAudio, startCamera])

  const pickSource = useCallback(async (src) => {
    setSelectedSource(src)
    if (capturingRef.current) {
      const pc = recordingRef.current
      await startCapture(src)
      if (pc) setError('Changed screen — stop and start recording again to apply it.')
    }
  }, [startCapture, setError])

  // ---------- recording ----------
  const finalizeRecording = useCallback(async (buf, mime, duration) => {
    try {
      const res = await api.saveRecording({
        data: buf,
        mime,
        duration,
        codec: codecMuxRef.current,
        audioCodec: audioMuxCodecRef.current || undefined,
        convertToMp4: settingsRef.current.convertToMp4,
        dir: settingsRef.current.saveFolder || undefined,
        prefix: settingsRef.current.filePrefix || 'PunchReel',
      })
      if (api.restore) api.restore()
      if (res?.ok) setResult({ ...res, mime, duration, at: Date.now() })
      else setError('Saving failed: ' + (res?.error || 'unknown error'))
    } catch (e) {
      setError('Saving failed: ' + String(e))
    }
    setRecording(false)
    recordingRef.current = false
    stoppingRef.current = false
  }, [api])

  // Streaming finalize: the MP4 was written to disk chunk by chunk, so the
  // renderer never holds the full recording in memory.
  const finalizeStreamed = useCallback(async (token, duration) => {
    try {
      const s = settingsRef.current
      const res = await api.recordingFinish(token, {
        mime: 'video/mp4',
        duration,
        codec: codecMuxRef.current,
        audioCodec: audioMuxCodecRef.current || undefined,
        convertToMp4: s.convertToMp4,
      })
      if (api.restore) api.restore()
      if (res?.ok) setResult({ ...res, mime: 'video/mp4', duration, at: Date.now() })
      else setError('Saving failed: ' + (res?.error || 'unknown error'))
    } catch (e) {
      setError('Saving failed: ' + String(e))
    }
    setRecording(false)
    recordingRef.current = false
    stoppingRef.current = false
  }, [api])

  const stopRecording = useCallback(() => {
    if (!recordingRef.current || stoppingRef.current) return
    stoppingRef.current = true
    recordingRef.current = false
    if (api?.restore) api.restore()
    if (elapsedRef.current) { clearInterval(elapsedRef.current); elapsedRef.current = null }
    const dur = (performance.now() - recStartRef.current) / 1000
    const enc = encoderRef.current
    const muxer = muxerRef.current
    const target = muxTargetRef.current
    const token = recTokenRef.current
    ;(async () => {
      try {
        if (enc && enc.state === 'configured') await enc.flush()
        try { enc?.close() } catch {}
        encoderRef.current = null
        const aenc = audioEncoderRef.current
        audioEncoderRef.current = null
        if (aenc) {
          try { if (aenc.state === 'configured') await aenc.flush() } catch {}
          try { aenc.close() } catch {}
        }
        if (muxer && token) {
          muxer.finalize()
          muxerRef.current = null
          recTokenRef.current = null
          console.log('encoded frames=' + encFrameRef.current + ' dropped=' + droppedRef.current + ' (streamed to disk)')
          await finalizeStreamedRef.current?.(token, dur)
        } else if (muxer && target) {
          muxer.finalize()
          const buf = new Uint8Array(target.buffer)
          muxerRef.current = null
          muxTargetRef.current = null
          console.log('encoded frames=' + encFrameRef.current + ' dropped=' + droppedRef.current + ' bytes=' + buf.byteLength)
          await finalizeRef.current?.(buf, 'video/mp4', dur)
        } else {
          setRecording(false)
          recordingRef.current = false
          stoppingRef.current = false
        }
      } catch (e) {
        console.log('finalize error: ' + String(e))
        setError('Encoding failed: ' + String(e))
        if (recTokenRef.current) { try { api?.recordingCancel?.(recTokenRef.current) } catch {} ; recTokenRef.current = null }
        setRecording(false)
        stoppingRef.current = false
      }
    })()
  }, [api])

  stopRecordingRef.current = stopRecording

  const startRecording = useCallback(async () => {
    if (recordingRef.current || startingRef.current) return
    startingRef.current = true
    try {
      setResult(null)
      setError(null)
      if (!capturingRef.current) {
        const ok = await startCapture()
        if (!ok) { startingRef.current = false; return }
      }
      const canvas = canvasRef.current
      const s = settingsRef.current
      applyCanvasSize()

      const countdownSteps = Math.max(0, Number(s.countdown) || 0)
      for (let i = countdownSteps; i > 0; i--) {
        setCountdown(i)
        await new Promise((r) => setTimeout(r, 650))
      }
      setCountdown(0)

      if (typeof VideoFrame === 'undefined' || typeof VideoEncoder === 'undefined') {
        throw new Error('WebCodecs is not available')
      }
      const w = canvas.width
      const h = canvas.height
      const targetFps = Number(s.fps) || 60
      // High-bitrate profile so text stays crisp, especially at native resolution.
      const qualityMult = s.bitrate === 'standard' ? 0.7 : s.bitrate === 'ultra' ? 1.4 : 1
      const bitrate = (() => {
        let base
        if (String(s.quality) === 'native') {
          base = Math.round(Math.min(80_000_000, Math.max(20_000_000, w * h * targetFps * 0.22)))
        } else if (s.quality === '1440p') base = 28_000_000
        else if (s.quality === '1080p') base = 18_000_000
        else base = 10_000_000
        return Math.round(Math.min(100_000_000, base * qualityMult))
      })()
      // H.264 hardware encoders are not present on every PC. Try software-friendly
      // H.264 profiles first, then fall back to VP9 / AV1 (still muxed to MP4).
      const candidates = [
        // Levels 5.1/5.0/4.2 first so native (e.g. 1920x1200) and 60 fps fit.
        { codec: 'avc1.640033', mux: 'avc', avc: { format: 'avc' } },
        { codec: 'avc1.640032', mux: 'avc', avc: { format: 'avc' } },
        { codec: 'avc1.64002a', mux: 'avc', avc: { format: 'avc' } },
        { codec: 'avc1.4d0032', mux: 'avc', avc: { format: 'avc' } },
        { codec: 'avc1.640028', mux: 'avc', avc: { format: 'avc' } },
        { codec: 'avc1.4d0028', mux: 'avc', avc: { format: 'avc' } },
        { codec: 'avc1.42e01e', mux: 'avc', avc: { format: 'avc' } },
        { codec: 'avc1.42001f', mux: 'avc', avc: { format: 'avc' } },
        { codec: 'vp09.00.51.08', mux: 'vp9' },
        { codec: 'vp09.00.41.08', mux: 'vp9' },
        { codec: 'vp09.00.10.08', mux: 'vp9' },
        { codec: 'vp09.00.11.08', mux: 'vp9' },
        { codec: 'av01.0.12M.08', mux: 'av1' },
        { codec: 'av01.0.08M.08', mux: 'av1' },
      ]
      let muxer = null
      let enc = null
      let selected = null
      let lastErr = ''
      // Try hardware-accelerated encoders first (much lower CPU / no recording lag),
      // then fall back to software.
      const pref = s.codecPreference || 'auto'
      const usable = pref === 'h264' ? candidates.filter((c) => c.mux === 'avc')
        : pref === 'vp9' ? candidates.filter((c) => c.mux === 'vp9')
        : pref === 'av1' ? candidates.filter((c) => c.mux === 'av1')
        : candidates
      const avcCands = usable.filter((c) => c.mux === 'avc')
      const otherCands = usable.filter((c) => c.mux !== 'avc')
      const passes = [
        { hw: 'prefer-hardware', list: avcCands }, // hardware H.264 (fastest, compatible)
        { hw: null, list: avcCands }, // software H.264
        { hw: 'prefer-hardware', list: otherCands }, // hardware VP9/AV1
        { hw: null, list: otherCands }, // software VP9/AV1
      ]
      // Prefer 'quality' rate control for sharper recordings, but fall back to
      // 'realtime' when the hardware encoder only supports that mode.
      outer: for (const { hw, list } of passes) {
        for (const latencyMode of ['quality', 'realtime']) {
          for (const cand of list) {
            const cfg = {
              codec: cand.codec,
              width: w,
              height: h,
              bitrate,
              framerate: targetFps,
              latencyMode,
              ...(hw ? { hardwareAcceleration: hw } : {}),
              ...(cand.avc ? { avc: cand.avc } : {}),
            }
            try {
              const sup = await VideoEncoder.isConfigSupported(cfg)
              if (!sup.supported) { console.log('enc unsupported: ' + cand.codec + ' ' + (hw || 'sw') + ' ' + latencyMode); continue }
              const e = new VideoEncoder({
                output: (chunk, meta) => {
                  try { if (muxer) muxer.addVideoChunk(chunk, meta) } catch (err) { console.log('mux error ' + err.message) }
                },
                error: (err) => { console.log('encoder error: ' + err.message); setError('Encoder error: ' + err.message) },
              })
              e.configure(cfg)
              enc = e
              selected = { ...cand, hardware: hw || 'default', latencyMode }
              break outer
            } catch (err) {
              lastErr = err?.message || String(err)
              console.log('enc failed: ' + cand.codec + ' ' + (hw || 'sw') + ' ' + latencyMode + ' -> ' + lastErr)
              try { enc?.close() } catch {}
              enc = null
            }
          }
        }
      }
      if (!enc || !selected) {
        throw new Error('No video encoder is available on this PC (tried H.264, VP9 and AV1)' + (lastErr ? ': ' + lastErr : ''))
      }
      console.log('video encoder: ' + selected.codec + ' (' + selected.mux + ', ' + selected.hardware + ', ' + selected.latencyMode + ') at ' + w + 'x' + h + '@' + targetFps + ' ' + Math.round(bitrate / 1e4) / 100 + ' Mbps')
      // Audio: encode the mixed mic + system stream to AAC (or Opus fallback).
      let audioCfg = null
      if (audioCtxRef.current && (micGainRef.current || sysGainRef.current) && typeof AudioEncoder !== 'undefined') {
        for (const [acodec, muxCodec] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
          try {
            const cfg = { codec: acodec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }
            const sup = await AudioEncoder.isConfigSupported(cfg)
            if (sup.supported) { audioCfg = { cfg, muxCodec }; break }
          } catch { /* try next */ }
        }
      }
      audioMuxCodecRef.current = audioCfg ? audioCfg.muxCodec : null
      audioLastTsRef.current = -1

      // Stream muxed MP4 chunks straight to disk so RAM stays flat no matter
      // how long the recording runs. Fall back to in-memory only if unavailable.
      let target = null
      let token = null
      if (api?.recordingBegin) {
        try {
          const begun = await api.recordingBegin({
            dir: s.saveFolder || undefined,
            prefix: s.filePrefix || 'PunchReel',
            mime: 'video/mp4',
          })
          if (begun?.ok) token = begun.token
        } catch { token = null }
      }
      if (token) {
        const t = token
        const streamTarget = new StreamTarget({
          chunked: true,
          chunkSize: 2 * 1024 * 1024,
          onData: (data, position) => {
            if (recTokenRef.current === t) api.recordingWrite(t, data, position)
          },
        })
        muxer = new Muxer({
          target: streamTarget,
          video: { codec: selected.mux, width: w, height: h, frameRate: targetFps },
          ...(audioCfg ? { audio: { codec: audioCfg.muxCodec, numberOfChannels: 2, sampleRate: 48000 } } : {}),
          fastStart: false,
        })
        recTokenRef.current = token
      } else {
        target = new ArrayBufferTarget()
        muxer = new Muxer({
          target,
          video: { codec: selected.mux, width: w, height: h, frameRate: targetFps },
          ...(audioCfg ? { audio: { codec: audioCfg.muxCodec, numberOfChannels: 2, sampleRate: 48000 } } : {}),
          fastStart: 'in-memory',
        })
      }
      codecMuxRef.current = selected.mux
      encoderRef.current = enc
      muxerRef.current = muxer
      muxTargetRef.current = target
      if (audioCfg) {
        try {
          const ae = new AudioEncoder({
            output: (chunk, meta) => {
              try { if (muxerRef.current) muxerRef.current.addAudioChunk(chunk, meta) } catch (err) { console.log('audio mux error ' + err.message) }
            },
            error: (err) => console.log('audio encoder error: ' + err.message),
          })
          ae.configure(audioCfg.cfg)
          audioEncoderRef.current = ae
          console.log('audio encoder: ' + audioCfg.cfg.codec + ' 48kHz stereo')
        } catch (e) {
          console.log('audio encoder init failed: ' + (e?.message || e))
          audioEncoderRef.current = null
        }
      }
      firstTsRef.current = 0
      encFrameRef.current = 0
      droppedRef.current = 0
      lastEncRef.current = 0
      stoppingRef.current = false
      recStartRef.current = performance.now()
      camRef.current.lastActivity = -1e9
      camRef.current.tzoom = 1
      recordingRef.current = true
      setRecording(true)
      setElapsed(0)
      renderNow()
      elapsedRef.current = setInterval(() => {
        setElapsed((performance.now() - recStartRef.current) / 1000)
      }, 100)
      if (s.minimizeOnRecord && api?.minimize && !api?.isSelftest) {
        setTimeout(() => { if (recordingRef.current) api.minimize() }, 450)
      }
    } catch (e) {
      setError('Recording failed: ' + (e?.message || String(e)))
      setRecording(false)
      recordingRef.current = false
      if (recTokenRef.current) {
        try { api?.recordingCancel?.(recTokenRef.current) } catch {}
        recTokenRef.current = null
      }
    } finally {
      startingRef.current = false
    }
  }, [api, applyCanvasSize, startCapture, renderNow])

  finalizeRef.current = finalizeRecording
  finalizeStreamedRef.current = finalizeStreamed

  const toggleRecording = useCallback(() => {
    if (recordingRef.current) stopRecording()
    else startRecording()
  }, [startRecording, stopRecording])

  // ---------- wiring ----------
  useEffect(() => {
    applyCanvasSize()
    refreshSources()
    refreshDevices()
    api?.hasFfmpeg?.().then((v) => setHasFfmpeg(!!v)).catch(() => {})
  }, [applyCanvasSize, refreshSources, refreshDevices, api])

  // Live volume sliders update the audio graph immediately.
  useEffect(() => {
    if (micGainRef.current) micGainRef.current.gain.value = Number(settings.micVolume) || 0
    if (sysGainRef.current) sysGainRef.current.gain.value = Number(settings.systemVolume) || 0
  }, [settings.micVolume, settings.systemVolume])

  // Turning mic / system audio / camera on-off restarts just that source so the
  // Media tab preview and level meter work even before screen capture starts.
  const mediaSigRef = useRef('')
  useEffect(() => {
    const sig = [settings.micEnabled, settings.micDevice, settings.internalAudioEnabled, settings.cameraEnabled, settings.cameraDevice].join('|')
    if (mediaSigRef.current === sig) return
    mediaSigRef.current = sig
    Promise.allSettled([startAudio(), startCamera()])
  }, [settings.micEnabled, settings.micDevice, settings.internalAudioEnabled, settings.cameraEnabled, settings.cameraDevice, startAudio, startCamera])

  useEffect(() => {
    if (!recordingRef.current) applyCanvasSize()
  }, [settings.aspect, settings.quality, selectedSource, applyCanvasSize])

  useEffect(() => {
    if (!api?.onCursor) return
    const offCursor = api.onCursor((c) => {
      cursorRef.current = c
      const cam = camRef.current
      if (!cam.srcW) return
      const mapped = cam.mapCursor(c, { w: cam.srcW, h: cam.srcH })
      if (mapped) cam.setCursor(mapped.x, mapped.y, simTimeRef.current)
    })
    const offClick = api.onClick(() => {
      const cam = camRef.current
      const c = cursorRef.current
      if (!c || !cam.srcW) return
      const mapped = cam.mapCursor(c, { w: cam.srcW, h: cam.srcH })
      if (mapped) {
        cam.onClick(mapped.x, mapped.y, simTimeRef.current)
        ripplesRef.current.push({ x: mapped.x, y: mapped.y, t0: performance.now() })
      }
    })
    const offFrame = api.onFrame((buf) => {
      pendingBufRef.current = buf
      pump()
    })
    const offToggle = api.onToggleRecording((action) => {
      if (action === 'stop') stopRecording()
      else toggleRecording()
    })
    return () => { offCursor?.(); offClick?.(); offFrame?.(); offToggle?.() }
  }, [api, pump, stopRecording, toggleRecording])

  useEffect(() => () => {
    stopTick()
    if (elapsedRef.current) clearInterval(elapsedRef.current)
    try { audioProcessorRef.current && (audioProcessorRef.current.onaudioprocess = null) } catch {}
    try { audioStreamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop())) } catch {}
    try { cameraStreamRef.current && cameraStreamRef.current.getTracks().forEach((t) => t.stop()) } catch {}
    api?.stopCapture?.()
  }, [stopTick, api])

  // ---------- selftest ----------
  const selftestRanRef = useRef(false)
  const fnRef = useRef({})
  fnRef.current = { startCapture, startRecording, stopRecording }
  useEffect(() => {
    if (!api?.isSelftest || selftestRanRef.current) return
    selftestRanRef.current = true
    ;(async () => {
      const report = { ok: false }
      try {
        console.log('selftest: start')
        if (typeof AudioEncoder !== 'undefined') {
          for (const c of ['mp4a.40.2', 'opus']) {
            try {
              const sup = await AudioEncoder.isConfigSupported({ codec: c, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })
              console.log('selftest: audio codec ' + c + ' supported=' + sup.supported)
            } catch (e) { console.log('selftest: audio codec ' + c + ' error=' + (e?.message || e)) }
          }
        }
        await new Promise((r) => setTimeout(r, 800))
        const list = await api.getSources()
        const src = list[0]
        if (!src) { api.selftestDone({ ok: false, error: 'no screen source' }); return }
        console.log('selftest: source', src.name, src.resolution)
        setSelectedSource(src)
        const ok = await fnRef.current.startCapture(src)
        console.log('selftest: captured', ok, 'frame', mediaSize(bitmapRef.current)?.w, mediaSize(bitmapRef.current)?.h)
        if (!ok) { api.selftestDone({ ok: false, error: 'capture failed' }); return }
        await new Promise((r) => setTimeout(r, 800))
        await fnRef.current.startRecording()
        console.log('selftest: recording', recordingRef.current)
        await new Promise((r) => setTimeout(r, 7000))
        const stats = await api.captureStats()
        report.captureFps = stats.fps
        console.log('selftest: recorded frames=' + encFrameRef.current + ' dropped=' + droppedRef.current)
        fnRef.current.stopRecording()
        const t0 = performance.now()
        while (performance.now() - t0 < 25000) {
          await new Promise((r) => setTimeout(r, 200))
          if (!recordingRef.current) break
        }
        await new Promise((r) => setTimeout(r, 3000))
        report.ok = true
        report.captureFrames = stats.frames
        console.log('selftest: done ' + JSON.stringify(report))
        api.selftestDone(report)
      } catch (e) {
        console.log('selftest error: ' + String(e))
        api.selftestDone({ ok: false, error: String(e) })
      }
    })()
  }, [api])

  return {
    canvasRef,
    sources,
    selectedSource,
    capturing,
    recording,
    starting: countdown > 0,
    countdown,
    elapsed,
    result,
    error,
    liveZoom,
    output,
    captureFps,
    hasFfmpeg,
    devices,
    audioLevel,
    mediaError,
    cameraStream,
    refreshDevices,
    refreshSources,
    pickSource,
    startCapture,
    stopCapture,
    startRecording,
    stopRecording,
    toggleRecording,
    setError,
    bitmapRef,
  }
}
