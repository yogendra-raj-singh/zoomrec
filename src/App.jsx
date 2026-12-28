import React, { useEffect, useRef, useState } from 'react'
import { Panel, SectionLabel, Slider, Segmented, Toggle, ChoiceGrid, Swatches, Select } from './components/ui.jsx'
import { useRecorder } from './useRecorder.js'
import {
  DEFAULTS,
  PRESETS,
  ACCENTS,
  THEMES,
  BACKGROUNDS,
  HOTKEY_PRESETS,
  loadSettings,
  saveSettings,
  applyTheme,
} from './settings.js'

function fmtTime(s) {
  const total = Math.floor(s)
  const m = String(Math.floor(total / 60)).padStart(2, '0')
  const sec = String(total % 60).padStart(2, '0')
  return `${m}:${sec}`
}

function fmtSize(bytes) {
  if (!bytes && bytes !== 0) return ''
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function baseName(p) {
  if (!p) return ''
  return p.split(/[\\/]/).pop()
}

function Logo() {
  return (
    <div className="logo-badge w-9 h-9 rounded-[11px] flex items-center justify-center">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 8V6a2 2 0 0 1 2-2h2" />
        <path d="M20 8V6a2 2 0 0 0-2-2h-2" />
        <path d="M4 16v2a2 2 0 0 0 2 2h2" />
        <path d="M20 16v2a2 2 0 0 1-2 2h-2" />
        <circle cx="12" cy="12" r="3.2" />
      </svg>
    </div>
  )
}

function SourcePicker({ open, sources, selected, onPick, onClose, onRefresh }) {
  if (!open) return null
  const screens = sources.filter((s) => s.kind === 'screen')
  const windows = sources.filter((s) => s.kind === 'window')
  const Item = ({ s }) => {
    const active = selected && selected.id === s.id
    return (
      <button
        type="button"
        onClick={() => onPick(s)}
        className={`btn-focus group relative rounded-xl overflow-hidden text-left border transition-all ${
          active
            ? 'border-[color:var(--color-accent)] shadow-[0_0_0_3px_var(--accent-soft)]'
            : 'border-[color:var(--color-line)] hover:border-[color:var(--color-line-strong)] hover:bg-[rgba(255,255,255,0.03)]'
        }`}
      >
        <div className="aspect-video bg-[#0a0d13] flex items-center justify-center overflow-hidden">
          {s.thumbnail ? (
            <img src={s.thumbnail} alt="" className="w-full h-full object-cover" draggable="false" />
          ) : (
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#5f6779" strokeWidth="1.6">
              <rect x="3" y="4" width="18" height="12" rx="2" />
              <path d="M8 20h8" />
            </svg>
          )}
        </div>
        <div className="flex items-center gap-2 px-2.5 py-2">
          <span className="text-[12px] text-[color:var(--color-text)] truncate flex-1">{s.name}</span>
          <span className="text-[10px] uppercase tracking-wider text-[color:var(--color-faint)]">
            {s.resolution || 'Screen'}
          </span>
        </div>
        {active ? (
          <span className="accent-dot absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 13 4 4L19 7" /></svg>
          </span>
        ) : null}
      </button>
    )
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[rgba(4,6,10,0.72)] backdrop-blur-[3px] fade-in" onClick={onClose}>
      <div className="panel w-full max-w-[760px] max-h-[86vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-[color:var(--color-line)]">
          <div>
            <div className="text-[15px] font-semibold">Choose what to record</div>
            <div className="text-[12px] text-[color:var(--color-faint)] mt-0.5">Pick the screen to capture — the camera zooms toward your cursor on it.</div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onRefresh} className="btn-focus h-8 px-3 rounded-lg text-[12px] text-[color:var(--color-muted)] hover:text-[color:var(--color-text)] border border-[color:var(--color-line)] hover:bg-[rgba(255,255,255,0.04)] transition-colors">Refresh</button>
            <button type="button" onClick={onClose} className="btn-focus h-8 w-8 rounded-lg text-[color:var(--color-muted)] hover:text-[color:var(--color-text)] border border-[color:var(--color-line)] hover:bg-[rgba(255,255,255,0.04)] transition-colors" aria-label="Close">✕</button>
          </div>
        </div>
        <div className="overflow-y-auto p-5 space-y-5">
          {screens.length ? (
            <div>
              <SectionLabel>Entire screens</SectionLabel>
              <div className="grid grid-cols-2 gap-3">{screens.map((s) => <Item key={s.id} s={s} />)}</div>
            </div>
          ) : null}
          {windows.length ? (
            <div>
              <SectionLabel hint={`${windows.length} open`}>Windows</SectionLabel>
              <div className="grid grid-cols-2 gap-3">{windows.map((s) => <Item key={s.id} s={s} />)}</div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

// True while the preview should be painted on screen. The compositing canvas
// keeps running for recording, but is detached from the compositor (display:none)
// whenever the window is minimized/hidden or, while recording, another app has focus.
function usePreviewOnScreen(recording) {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden)
  const [focused, setFocused] = useState(() => (typeof document !== 'undefined' && document.hasFocus ? document.hasFocus() : true))
  useEffect(() => {
    const onVis = () => {
      setHidden(document.hidden)
      setFocused(document.hidden ? false : (document.hasFocus ? document.hasFocus() : true))
    }
    const onFocus = () => { setFocused(true); setHidden(document.hidden) }
    const onBlur = () => setFocused(false)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [])
  return !hidden && (!recording || focused)
}

function PreviewCard({ rec, settings }) {
  const live = rec.capturing
  const previewOnScreen = usePreviewOnScreen(rec.recording)
  const hotkey = (HOTKEY_PRESETS[settings.hotkeys] || HOTKEY_PRESETS.default).short
  const zoomLabel = settings.zoomTrigger === 'off'
    ? 'Zoom off'
    : settings.zoomTrigger === 'pause'
      ? `${settings.zoomLevel.toFixed(1)}× zoom on cursor pause`
      : `${settings.zoomLevel.toFixed(1)}× zoom on activity`
  return (
    <Panel className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="relative flex-1 min-h-0 checker flex items-center justify-center p-4">
        <div className="relative max-w-full max-h-full flex items-center justify-center">
          <canvas
            ref={rec.canvasRef}
            className={`max-w-full max-h-full rounded-[10px] ring-1 ring-[color:var(--color-line-strong)] shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] transition-opacity ${live ? 'opacity-100' : 'opacity-0'} ${previewOnScreen ? '' : 'hidden'}`}
            style={{ maxHeight: '100%', maxWidth: '100%' }}
          />
          {live && !previewOnScreen ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8">
              <div className="text-[13px] font-medium text-[color:var(--color-text)]">Preview paused</div>
              <div className="text-[12px] text-[color:var(--color-muted)] mt-1 max-w-[280px] leading-relaxed">
                {rec.recording ? 'Recording continues in the background without drawing the preview.' : 'Bring this window back to see the live preview.'}
              </div>
            </div>
          ) : null}
          {!live ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8">
              <div className="w-14 h-14 rounded-2xl bg-[color:var(--accent-soft)] border border-[color:var(--color-accent)]/25 flex items-center justify-center mb-4">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2.5" y="4" width="19" height="13" rx="2.5" />
                  <path d="M8 20.5h8" />
                  <circle cx="12" cy="10.5" r="2.6" />
                </svg>
              </div>
              <div className="text-[15px] font-medium text-[color:var(--color-text)]">Live preview</div>
              <div className="text-[13px] text-[color:var(--color-muted)] mt-1 max-w-[300px] leading-relaxed">
                {rec.selectedSource ? 'Press Start recording — the camera zooms in on what you do.' : 'Choose a screen to begin.'}
              </div>
              {rec.selectedSource ? (
                <button
                  type="button"
                  onClick={() => rec.startCapture()}
                  className="btn-focus mt-4 h-9 px-4 rounded-lg text-[13px] font-medium bg-[rgba(255,255,255,0.06)] hover:bg-[rgba(255,255,255,0.10)] border border-[color:var(--color-line-strong)] transition-colors"
                >
                  Show live preview
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="absolute top-4 left-4 flex items-center gap-2">
          {rec.recording ? (
            <span className="flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-[rgba(255,77,79,0.16)] border border-[rgba(255,77,79,0.4)] text-[11px] font-semibold tracking-wide text-[#ff8b8d]">
              <span className="w-2 h-2 rounded-full bg-[#ff4d4f] rec-dot" /> REC {fmtTime(rec.elapsed)}
            </span>
          ) : live ? (
            <span className="flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-[rgba(16,185,129,0.12)] border border-[rgba(16,185,129,0.3)] text-[11px] font-semibold tracking-wide text-[#5eead4]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34d399]" /> LIVE
            </span>
          ) : null}
        </div>
        <div className="absolute top-4 right-4 flex items-center gap-2">
          <span className="h-7 px-2.5 rounded-full bg-[rgba(7,9,13,0.72)] border border-[color:var(--color-line)] text-[11px] font-semibold tabular-nums text-[color:var(--color-text)] flex items-center gap-1.5 backdrop-blur">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent)" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4M8.5 11h5M11 8.5v5" /></svg>
            {rec.liveZoom.toFixed(2)}×
          </span>
        </div>
      </div>

      <div className="border-t border-[color:var(--color-line)] px-4 py-3 flex items-center gap-3 bg-[rgba(10,13,19,0.6)]">
        <button
          type="button"
          onClick={rec.toggleRecording}
          disabled={!rec.selectedSource || rec.starting}
          className={`btn-focus h-10 px-4 rounded-xl text-[13px] font-semibold flex items-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
            rec.recording
              ? 'bg-[rgba(255,77,79,0.16)] text-[#ff8b8d] border border-[rgba(255,77,79,0.45)] hover:bg-[rgba(255,77,79,0.24)]'
              : 'btn-primary text-white'
          }`}
        >
          {rec.recording ? (
            <><span className="w-2.5 h-2.5 rounded-[2px] bg-[#ff4d4f]" /> Stop recording</>
          ) : rec.starting ? (
            <><span className="w-2.5 h-2.5 rounded-full bg-white/80 animate-pulse" /> Starting in {rec.countdown}…</>
          ) : (
            <><span className="w-2.5 h-2.5 rounded-full bg-white" /> Start recording</>
          )}
        </button>

        <div className="flex-1 min-w-0">
          {rec.result ? (
            <div className="flex items-center gap-2.5 min-w-0 fade-in">
              <span className="shrink-0 w-6 h-6 rounded-full bg-[rgba(16,185,129,0.15)] border border-[rgba(16,185,129,0.35)] flex items-center justify-center">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 13 4 4L19 7" /></svg>
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-medium truncate">{baseName(rec.result.path)}</div>
                <div className="text-[11px] text-[color:var(--color-faint)] tabular-nums truncate" title={rec.result.dir || ''}>
                  {fmtSize(rec.result.size)} · {fmtTime(rec.result.duration || 0)} · saved to {rec.result.dir ? baseName(rec.result.dir) : 'Videos/PunchReel'}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-2 shrink-0">
                <button type="button" onClick={() => window.api?.openFile(rec.result.path)} className="btn-focus h-8 px-3 rounded-lg text-[12px] text-[color:var(--color-text)] bg-[rgba(255,255,255,0.06)] hover:bg-[rgba(255,255,255,0.10)] border border-[color:var(--color-line)] transition-colors">Play</button>
                <button type="button" onClick={() => window.api?.reveal(rec.result.path)} className="btn-focus h-8 px-3 rounded-lg text-[12px] text-[color:var(--color-text)] bg-[rgba(255,255,255,0.06)] hover:bg-[rgba(255,255,255,0.10)] border border-[color:var(--color-line)] transition-colors">Open folder</button>
              </div>
            </div>
          ) : rec.error ? (
            <div className="text-[12px] text-[#ff8b8d] truncate">{rec.error}</div>
          ) : (
            <div className="text-[12px] text-[color:var(--color-faint)] truncate">
              {rec.recording
                ? `Recording — press ${settings.hotkeys === 'default' ? 'Ctrl+Shift+S' : hotkey + ' again'} or Stop to finish`
                : rec.capturing
                  ? `Following your cursor · ${zoomLabel}`
                  : 'Ready when you are'}
            </div>
          )}
        </div>

        <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-[color:var(--color-faint)] shrink-0">
          <kbd className="px-1.5 py-0.5 rounded bg-[rgba(255,255,255,0.06)] border border-[color:var(--color-line)] font-sans">{hotkey}</kbd>
          <span>start / stop</span>
        </div>
      </div>
    </Panel>
  )
}

function CameraPreview({ stream, mirror, shape }) {
  const videoRef = useRef(null)
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    if (v.srcObject !== stream) v.srcObject = stream || null
    if (stream) { try { v.play().catch(() => {}) } catch { /* ignore */ } }
  }, [stream])
  const circle = shape === 'circle'
  return (
    <div className="relative rounded-xl overflow-hidden border border-[color:var(--color-line)] bg-[#070a0f] aspect-video flex items-center justify-center">
      {stream ? (
        <>
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className={`object-cover ${circle ? 'w-[82%] h-[82%] rounded-full' : 'w-[90%] h-[86%] rounded-[14px]'} ring-2 ring-[color:var(--color-accent)] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.9)]`}
            style={mirror ? { transform: 'scaleX(-1)' } : undefined}
          />
          <span className="absolute top-2 left-2 h-5 px-2 rounded-full bg-[rgba(7,9,13,0.72)] border border-[color:var(--color-line)] text-[10px] font-semibold tracking-wide text-[color:var(--color-text)] flex items-center gap-1.5 backdrop-blur">
            <span className="w-1.5 h-1.5 rounded-full bg-[#34d399]" /> CAMERA LIVE
          </span>
        </>
      ) : (
        <div className="text-[11px] text-[color:var(--color-faint)] px-4 text-center">Starting camera…</div>
      )}
    </div>
  )
}

const TABS = [
  { id: 'capture', label: 'Capture' },
  { id: 'camera', label: 'Camera' },
  { id: 'media', label: 'Media' },
  { id: 'output', label: 'Output' },
  { id: 'style', label: 'Style' },
]

function PresetRow({ onApply }) {
  return (
    <div>
      <SectionLabel hint="one click setup">Presets</SectionLabel>
      <ChoiceGrid
        cols={2}
        options={Object.entries(PRESETS).map(([id, p]) => ({ value: id, label: p.label }))}
        value={null}
        onChange={onApply}
      />
      <div className="text-[11px] text-[color:var(--color-faint)] mt-1.5">Presets tune zoom, motion and canvas — your theme and hotkeys stay as they are.</div>
    </div>
  )
}

function SettingsPanel({ rec, settings, update, applyPreset, resetSettings }) {
  const [tab, setTab] = useState('capture')
  const locked = rec.recording || rec.starting
  const src = rec.selectedSource
  const [savedDir, setSavedDir] = useState('')

  useEffect(() => {
    let alive = true
    window.api?.getVideosDir?.().then((d) => { if (alive && d) setSavedDir(d) }).catch(() => {})
    return () => { alive = false }
  }, [])

  const chooseFolder = async () => {
    const dir = await window.api?.chooseFolder?.()
    if (dir) update('saveFolder', dir)
  }

  const saveDir = settings.saveFolder || savedDir || 'Videos › PunchReel'

  return (
    <Panel className="h-full flex flex-col overflow-hidden">
      <div className="px-4 pt-4 pb-3 space-y-3 shrink-0 border-b border-[color:var(--color-line)]">
        {/* source card */}
        <div className="flex items-center gap-3 rounded-xl border border-[color:var(--color-line)] bg-[rgba(255,255,255,0.025)] p-2">
          <div className="w-[64px] h-[38px] rounded-lg bg-[#0a0d13] overflow-hidden shrink-0 flex items-center justify-center border border-[color:var(--color-line)]">
            {src?.thumbnail ? (
              <img src={src.thumbnail} alt="" className="w-full h-full object-cover" draggable="false" />
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5f6779" strokeWidth="1.7"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8" /></svg>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium truncate">{src ? src.name : 'No source chosen'}</div>
            <div className="text-[11px] text-[color:var(--color-faint)] truncate">
              {rec.capturing ? `Capturing${rec.captureFps ? ` · ${rec.captureFps} fps` : ''}` : src?.resolution || 'Capture starts when you record'}
            </div>
          </div>
          <button
            type="button"
            disabled={locked}
            onClick={rec.openPicker}
            className="btn-focus h-8 px-2.5 rounded-lg text-[11px] font-medium text-[color:var(--color-text)] bg-[rgba(255,255,255,0.06)] hover:bg-[rgba(255,255,255,0.10)] border border-[color:var(--color-line)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >Change</button>
        </div>

        {/* tabs */}
        <div className="grid grid-cols-5 gap-1 rounded-xl bg-[rgba(255,255,255,0.04)] border border-[color:var(--color-line)] p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`btn-focus h-8 rounded-lg text-[12px] font-medium transition-colors ${
                tab === t.id ? 'tab-active' : 'text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]'
              }`}
            >{t.label}</button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {tab === 'capture' ? (
          <>
            <PresetRow onApply={applyPreset} />
            <div className="soft-divider" />
            <div className="space-y-4">
              <SectionLabel hint="output canvas">Aspect ratio</SectionLabel>
              <ChoiceGrid
                cols={3}
                disabled={locked}
                value={settings.aspect}
                onChange={(v) => update('aspect', v)}
                options={[
                  { value: 'screen', label: 'Full screen' },
                  { value: '16:9', label: '16:9' },
                  { value: '16:10', label: '16:10' },
                  { value: '4:3', label: '4:3' },
                  { value: '1:1', label: '1:1' },
                  { value: '9:16', label: '9:16' },
                ]}
              />
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Quality</div>
                <Segmented
                  options={[
                    { label: '720p', value: '720p' },
                    { label: '1080p', value: '1080p' },
                    { label: '1440p', value: '1440p' },
                    { label: 'Native', value: 'native' },
                  ]}
                  value={settings.quality}
                  disabled={locked}
                  onChange={(v) => update('quality', v)}
                />
              </div>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Frame rate</div>
                <ChoiceGrid
                  cols={4}
                  disabled={locked}
                  value={settings.fps}
                  onChange={(v) => update('fps', v)}
                  options={[
                    { value: '24', label: '24 fps' },
                    { value: '30', label: '30 fps' },
                    { value: '48', label: '48 fps' },
                    { value: '60', label: '60 fps' },
                  ]}
                />
              </div>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Countdown before recording</div>
                <Segmented
                  options={[
                    { label: 'Off', value: 0 },
                    { label: '3-2-1', value: 3 },
                    { label: '5 sec', value: 5 },
                  ]}
                  value={settings.countdown}
                  disabled={locked}
                  onChange={(v) => update('countdown', v)}
                />
              </div>
            </div>
          </>
        ) : null}

        {tab === 'camera' ? (
          <>
            <div className="space-y-4">
              <SectionLabel hint="motion feel">Auto zoom</SectionLabel>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">When to zoom</div>
                <Segmented
                  options={[
                    { label: 'On clicks', value: 'clicks' },
                    { label: 'Cursor pause', value: 'pause' },
                    { label: 'Off', value: 'off' },
                  ]}
                  value={settings.zoomTrigger}
                  disabled={locked}
                  onChange={(v) => update('zoomTrigger', v)}
                />
                <div className="text-[11px] text-[color:var(--color-faint)] mt-1.5">
                  {settings.zoomTrigger === 'clicks'
                    ? 'Each click pushes the camera in and centers it where you clicked.'
                    : settings.zoomTrigger === 'pause'
                      ? 'Resting the mouse zooms in on it; moving on glides back out.'
                      : 'Camera stays at the full view — recording only.'}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Motion feel</div>
                <Segmented
                  options={[
                    { label: 'Gentle', value: 'gentle' },
                    { label: 'Balanced', value: 'balanced' },
                    { label: 'Snappy', value: 'snappy' },
                  ]}
                  value={settings.motionPreset}
                  disabled={locked}
                  onChange={(v) => update('motionPreset', v)}
                />
              </div>
              <Slider
                label="Zoom strength"
                value={settings.zoomLevel}
                min={1.2}
                max={3}
                step={0.1}
                disabled={locked || settings.zoomTrigger === 'off'}
                onChange={(v) => update('zoomLevel', v)}
                format={(v) => `${v.toFixed(1)}×`}
              />
              <div>
                <Slider
                  label="Camera follow speed"
                  value={settings.followSpeed}
                  min={0.4}
                  max={2.5}
                  step={0.05}
                  disabled={locked || settings.zoomTrigger === 'off'}
                  onChange={(v) => update('followSpeed', v)}
                  format={(v) => (v <= 0.65 ? 'Slow' : v >= 1.9 ? 'Fast' : v >= 1.35 ? 'Quick' : v <= 0.85 ? 'Calm' : `${v.toFixed(2)}×`)}
                />
                <div className="text-[11px] text-[color:var(--color-faint)] -mt-1">
                  How fast the camera catches up to your cursor and zooms.
                </div>
              </div>
              <Slider
                label="Zoom-out after no activity"
                value={settings.idleDelay}
                min={1}
                max={6}
                step={0.1}
                disabled={locked || settings.zoomTrigger === 'off'}
                onChange={(v) => update('idleDelay', v)}
                format={(v) => `${v.toFixed(1)} s`}
              />
              <Slider
                label="Focus dead-zone"
                value={settings.comfort}
                min={0.2}
                max={0.8}
                step={0.05}
                disabled={locked || settings.zoomTrigger !== 'clicks'}
                onChange={(v) => update('comfort', v)}
                format={(v) => (v <= 0.3 ? 'Tight' : v >= 0.7 ? 'Wide' : `${Math.round(v * 100)}%`)}
              />
              <Toggle
                label="Follow mouse while zoomed"
                hint="Only pans when the cursor leaves the comfort box"
                checked={settings.followClicks}
                disabled={locked || settings.zoomTrigger === 'off'}
                onChange={(v) => update('followClicks', v)}
              />
            </div>
            <div className="soft-divider" />
            <div className="space-y-4">
              <SectionLabel hint="on-click feedback">Overlays</SectionLabel>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Click ripple style</div>
                <ChoiceGrid
                  cols={4}
                  disabled={locked}
                  value={settings.rippleStyle}
                  onChange={(v) => update('rippleStyle', v)}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'ring', label: 'Ring' },
                    { value: 'dot', label: 'Dot' },
                    { value: 'both', label: 'Both' },
                  ]}
                />
              </div>
              <Toggle
                label="Cursor spotlight"
                hint="Soft halo around your pointer while zoomed"
                checked={settings.cursorSpotlight}
                disabled={locked}
                onChange={(v) => update('cursorSpotlight', v)}
              />
            </div>
          </>
        ) : null}

        {tab === 'media' ? (
          <>
            <div className="space-y-4">
              <SectionLabel hint="mixed into the video">Audio</SectionLabel>
              <Toggle
                label="Microphone"
                hint="Record your voice while narrating"
                checked={settings.micEnabled}
                disabled={locked}
                onChange={(v) => { update('micEnabled', v); rec.refreshDevices?.() }}
              />
              {settings.micEnabled ? (
                <>
                  <div>
                    <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Microphone device</div>
                    <Select
                      value={settings.micDevice}
                      disabled={locked}
                      ariaLabel="Microphone device"
                      onChange={(v) => update('micDevice', v)}
                      options={[
                        { value: '', label: 'System default' },
                        ...rec.devices.mics.map((d, i) => ({ value: d.deviceId, label: d.label || `Microphone ${i + 1}` })),
                      ]}
                    />
                  </div>
                  <Slider
                    label="Mic volume"
                    value={settings.micVolume}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(v) => update('micVolume', v)}
                    format={(v) => `${Math.round(v * 100)}%`}
                  />
                </>
              ) : null}
              <Toggle
                label="System audio (internal)"
                hint="Capture your computer's sound via loopback"
                checked={settings.internalAudioEnabled}
                disabled={locked}
                onChange={(v) => update('internalAudioEnabled', v)}
              />
              {settings.internalAudioEnabled ? (
                <Slider
                  label="System audio volume"
                  value={settings.systemVolume}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => update('systemVolume', v)}
                  format={(v) => `${Math.round(v * 100)}%`}
                />
              ) : null}
              {(settings.micEnabled || settings.internalAudioEnabled) ? (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[12px] text-[color:var(--color-muted)]">Input level</span>
                    <span className="text-[11px] text-[color:var(--color-faint)]">{rec.capturing ? 'live' : 'starts with preview'}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[rgba(255,255,255,0.08)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-100"
                      style={{ width: `${Math.round(rec.audioLevel * 100)}%`, background: 'linear-gradient(90deg, var(--accent-from), var(--accent-to))' }}
                    />
                  </div>
                </div>
              ) : null}
              {rec.mediaError ? <div className="text-[11px] text-[#ff8b8d] leading-snug">{rec.mediaError}</div> : null}
            </div>
            <div className="soft-divider" />
            <div className="space-y-4">
              <SectionLabel hint="picture-in-picture">Webcam</SectionLabel>
              <Toggle
                label="Show webcam overlay"
                hint="Webcam bubble drawn into the recording"
                checked={settings.cameraEnabled}
                disabled={locked}
                onChange={(v) => { update('cameraEnabled', v); rec.refreshDevices?.() }}
              />
              {settings.cameraEnabled ? (
                <>
                  <CameraPreview stream={rec.cameraStream} mirror={settings.cameraMirror} shape={settings.cameraShape} />
                  <div>
                    <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Camera device</div>
                    <Select
                      value={settings.cameraDevice}
                      disabled={locked}
                      ariaLabel="Camera device"
                      onChange={(v) => update('cameraDevice', v)}
                      options={[
                        { value: '', label: 'System default' },
                        ...rec.devices.cameras.map((d, i) => ({ value: d.deviceId, label: d.label || `Camera ${i + 1}` })),
                      ]}
                    />
                  </div>
                  <div>
                    <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Position</div>
                    <ChoiceGrid
                      cols={2}
                      value={settings.cameraPosition}
                      onChange={(v) => update('cameraPosition', v)}
                      options={[
                        { value: 'top-left', label: 'Top left' },
                        { value: 'top-right', label: 'Top right' },
                        { value: 'bottom-left', label: 'Bottom left' },
                        { value: 'bottom-right', label: 'Bottom right' },
                      ]}
                    />
                  </div>
                  <Slider
                    label="Overlay size"
                    value={settings.cameraSize}
                    min={0.1}
                    max={0.4}
                    step={0.01}
                    onChange={(v) => update('cameraSize', v)}
                    format={(v) => `${Math.round(v * 100)}%`}
                  />
                  <div>
                    <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Shape</div>
                    <Segmented
                      options={[
                        { label: 'Circle', value: 'circle' },
                        { label: 'Rounded', value: 'rounded' },
                      ]}
                      value={settings.cameraShape}
                      onChange={(v) => update('cameraShape', v)}
                    />
                  </div>
                  <Toggle
                    label="Mirror camera"
                    hint="Flip horizontally like a selfie view"
                    checked={settings.cameraMirror}
                    onChange={(v) => update('cameraMirror', v)}
                  />
                </>
              ) : null}
            </div>
            <div className="text-[11px] text-[color:var(--color-faint)] leading-snug">
              Mic and system audio are mixed together and saved into the same MP4 as AAC audio.
            </div>
          </>
        ) : null}

        {tab === 'output' ? (
          <>
            <div className="space-y-4">
              <SectionLabel hint="encoding">Video</SectionLabel>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Codec preference</div>
                <ChoiceGrid
                  cols={4}
                  disabled={locked}
                  value={settings.codecPreference}
                  onChange={(v) => update('codecPreference', v)}
                  options={[
                    { value: 'auto', label: 'Auto' },
                    { value: 'h264', label: 'H.264' },
                    { value: 'vp9', label: 'VP9' },
                    { value: 'av1', label: 'AV1' },
                  ]}
                />
                <div className="text-[11px] text-[color:var(--color-faint)] mt-1.5">Auto picks the fastest hardware encoder available.</div>
              </div>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Bitrate</div>
                <Segmented
                  options={[
                    { label: 'Compact', value: 'standard' },
                    { label: 'High', value: 'high' },
                    { label: 'Ultra', value: 'ultra' },
                  ]}
                  value={settings.bitrate}
                  disabled={locked}
                  onChange={(v) => update('bitrate', v)}
                />
              </div>
              <Toggle
                label="Convert to H.264 MP4"
                hint="Most compatible file when the encoder fallback is used"
                checked={settings.convertToMp4}
                disabled={locked}
                onChange={(v) => update('convertToMp4', v)}
              />
            </div>
            <div className="soft-divider" />
            <div className="space-y-4">
              <SectionLabel hint="canvas letterbox">Background</SectionLabel>
              <Swatches
                disabled={locked}
                options={BACKGROUNDS}
                value={settings.background}
                onChange={(v) => update('background', v)}
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-[color:var(--color-muted)]">Custom color</span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-[color:var(--color-faint)]">{settings.background}</span>
                  <input
                    type="color"
                    value={settings.background}
                    disabled={locked}
                    onChange={(e) => update('background', e.target.value)}
                    className="w-7 h-7 rounded-md bg-transparent border border-[color:var(--color-line-strong)] cursor-pointer p-0.5"
                    aria-label="Custom background color"
                  />
                </div>
              </div>
            </div>
            <div className="soft-divider" />
            <div className="space-y-4">
              <SectionLabel hint="where files go">Saving</SectionLabel>
              <div className="rounded-xl border border-[color:var(--color-line)] bg-[rgba(255,255,255,0.025)] p-2.5">
                <div className="text-[11px] text-[color:var(--color-faint)] mb-1">Destination folder</div>
                <div className="text-[12px] text-[color:var(--color-text)] break-all leading-snug">{saveDir}</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={chooseFolder}
                  className="btn-focus h-9 rounded-lg text-[12px] font-medium text-[color:var(--color-text)] bg-[rgba(255,255,255,0.06)] hover:bg-[rgba(255,255,255,0.10)] border border-[color:var(--color-line)] transition-colors"
                >Choose folder</button>
                <button
                  type="button"
                  disabled={!settings.saveFolder}
                  onClick={() => update('saveFolder', '')}
                  className="btn-focus h-9 rounded-lg text-[12px] font-medium text-[color:var(--color-text)] bg-[rgba(255,255,255,0.06)] hover:bg-[rgba(255,255,255,0.10)] border border-[color:var(--color-line)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >Use default</button>
              </div>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">File name prefix</div>
                <input
                  type="text"
                  value={settings.filePrefix}
                  maxLength={40}
                  onChange={(e) => update('filePrefix', e.target.value)}
                  placeholder="PunchReel"
                  className="w-full h-9 px-3 rounded-lg bg-[rgba(255,255,255,0.05)] border border-[color:var(--color-line)] text-[12px] text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-accent)]"
                />
              </div>
            </div>
            <div className="soft-divider" />
            <Toggle
              label="Minimize while recording"
              hint="Keeps this window out of the video"
              checked={settings.minimizeOnRecord}
              disabled={locked}
              onChange={(v) => update('minimizeOnRecord', v)}
            />
          </>
        ) : null}

        {tab === 'style' ? (
          <>
            <div className="space-y-4">
              <SectionLabel hint="personalization">Appearance</SectionLabel>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Theme</div>
                <ChoiceGrid
                  cols={2}
                  value={settings.theme}
                  onChange={(v) => update('theme', v)}
                  options={THEMES}
                />
              </div>
              <div>
                <div className="text-[12px] text-[color:var(--color-muted)] mb-1.5">Accent color</div>
                <Swatches
                  options={Object.entries(ACCENTS).map(([id, a]) => ({
                    value: id,
                    label: a.label,
                    background: `linear-gradient(135deg, ${a.from}, ${a.to})`,
                  }))}
                  value={settings.accent}
                  onChange={(v) => update('accent', v)}
                />
                <div className="text-[11px] text-[color:var(--color-faint)] mt-1.5">Also tints the click ripple and cursor spotlight in recordings.</div>
              </div>
            </div>
            <div className="soft-divider" />
            <div className="space-y-4">
              <SectionLabel hint="keyboard">Hotkeys</SectionLabel>
              <ChoiceGrid
                cols={2}
                value={settings.hotkeys}
                onChange={(v) => update('hotkeys', v)}
                options={Object.entries(HOTKEY_PRESETS).map(([id, h]) => ({ value: id, label: h.label }))}
              />
              <div className="text-[11px] text-[color:var(--color-faint)]">
                The first key starts / stops a recording, the second stops it from anywhere.
              </div>
            </div>
            <div className="soft-divider" />
            <button
              type="button"
              onClick={resetSettings}
              className="btn-focus w-full h-9 rounded-lg text-[12px] font-medium text-[color:var(--color-muted)] hover:text-[color:var(--color-text)] bg-[rgba(255,255,255,0.04)] hover:bg-[rgba(255,255,255,0.08)] border border-[color:var(--color-line)] transition-colors"
            >Reset all settings to defaults</button>
          </>
        ) : null}
      </div>

      <div className="border-t border-[color:var(--color-line)] px-4 py-3 flex items-center gap-2 text-[11px] text-[color:var(--color-faint)]">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></svg>
        <span className="truncate">{settings.saveFolder ? `Saves to ${settings.saveFolder}` : 'Saves to Videos › PunchReel'}</span>
      </div>
    </Panel>
  )
}

export default function App() {
  const [settings, setSettings] = useState(() => loadSettings())
  const [pickerOpen, setPickerOpen] = useState(false)
  const update = (k, v) => setSettings((s) => ({ ...s, [k]: v }))
  const applyPreset = (name) => {
    const p = PRESETS[name]
    if (!p) return
    setSettings((s) => ({ ...s, ...p.values }))
  }
  const resetSettings = () => setSettings((s) => ({
    ...DEFAULTS,
    // keep personal appearance choices out of the reset? Reset everything except theme prefs.
    theme: s.theme,
    accent: s.accent,
    hotkeys: s.hotkeys,
  }))
  const rec = useRecorder(settings)
  const recWithPicker = { ...rec, openPicker: () => setPickerOpen(true) }

  // persist + live-apply appearance and shortcuts
  useEffect(() => { saveSettings(settings) }, [settings])
  useEffect(() => { applyTheme(settings.theme, settings.accent) }, [settings.theme, settings.accent])
  useEffect(() => { window.api?.setShortcuts?.(settings.hotkeys) }, [settings.hotkeys])

  return (
    <div className="h-full flex flex-col px-6 pt-5 pb-5 gap-4">
      <header className="flex items-center gap-3 shrink-0">
        <Logo />
        <div>
          <div className="text-[16px] font-semibold leading-tight tracking-[-0.01em]">PunchReel</div>
          <div className="text-[12px] text-[color:var(--color-muted)] leading-tight mt-0.5">Auto-zoom screen recorder — smooth camera, zero editing</div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="h-7 px-2.5 rounded-full bg-[rgba(255,255,255,0.04)] border border-[color:var(--color-line)] text-[11px] text-[color:var(--color-muted)] flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#34d399]" /> Everything stays on your PC
          </span>
        </div>
      </header>

      <div className="flex-1 min-h-0 grid gap-4" style={{ gridTemplateColumns: 'minmax(0, 1fr) 348px' }}>
        <PreviewCard rec={rec} settings={settings} />
        <SettingsPanel
          rec={recWithPicker}
          settings={settings}
          update={update}
          applyPreset={applyPreset}
          resetSettings={resetSettings}
        />
      </div>

      <SourcePicker
        open={pickerOpen}
        sources={rec.sources}
        selected={rec.selectedSource}
        onPick={(s) => { rec.pickSource(s); setPickerOpen(false) }}
        onClose={() => setPickerOpen(false)}
        onRefresh={rec.refreshSources}
      />
    </div>
  )
}
