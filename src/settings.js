// Central settings: defaults, presets, themes and persistence.

export const ACCENTS = {
  blue: { label: 'Ocean', from: '#5b8cff', to: '#8b5cf6', rgb: '91, 140, 255' },
  violet: { label: 'Violet', from: '#a855f7', to: '#ec4899', rgb: '168, 85, 247' },
  emerald: { label: 'Emerald', from: '#10b981', to: '#22d3ee', rgb: '16, 185, 129' },
  amber: { label: 'Sunset', from: '#f59e0b', to: '#ef4444', rgb: '245, 158, 11' },
  rose: { label: 'Rose', from: '#fb7185', to: '#f472b6', rgb: '251, 113, 133' },
}

export const THEMES = [
  { value: 'midnight', label: 'Midnight' },
  { value: 'graphite', label: 'Graphite' },
  { value: 'amoled', label: 'AMOLED' },
  { value: 'nord', label: 'Nord' },
]

export const MOTIONS = {
  gentle: { panTau: 0.34, zoomTau: 0.42, zoomInTau: 0.36, zoomOutTau: 0.8 },
  balanced: { panTau: 0.2, zoomTau: 0.26, zoomInTau: 0.22, zoomOutTau: 0.55 },
  snappy: { panTau: 0.12, zoomTau: 0.16, zoomInTau: 0.13, zoomOutTau: 0.32 },
}

export const HOTKEY_PRESETS = {
  default: { label: 'Ctrl+Shift+R / S', toggle: 'CommandOrControl+Shift+R', stop: 'CommandOrControl+Shift+S', short: 'Ctrl+Shift+R' },
  f9: { label: 'F9 / Ctrl+Shift+S', toggle: 'F9', stop: 'CommandOrControl+Shift+S', short: 'F9' },
  f10: { label: 'F10 / Ctrl+Shift+S', toggle: 'F10', stop: 'CommandOrControl+Shift+S', short: 'F10' },
  alt: { label: 'Alt+R / Alt+S', toggle: 'Alt+R', stop: 'Alt+S', short: 'Alt+R' },
}

export const BACKGROUNDS = [
  { value: '#0b0d12', label: 'Ink' },
  { value: '#000000', label: 'Black' },
  { value: '#0f172a', label: 'Navy' },
  { value: '#1c1917', label: 'Stone' },
  { value: '#052e2b', label: 'Forest' },
  { value: '#2a0f1e', label: 'Wine' },
  { value: '#ffffff', label: 'White' },
]

export const DEFAULTS = {
  // capture / output
  aspect: 'screen',
  quality: 'native',
  fps: '30',
  bitrate: 'high',
  codecPreference: 'auto',
  countdown: 3,
  convertToMp4: true,
  background: '#0b0d12',

  // camera
  zoomLevel: 1.9,
  idleDelay: 3,
  followClicks: true,
  zoomTrigger: 'clicks',
  motionPreset: 'balanced',
  followSpeed: 1,
  comfort: 0.5,
  rippleStyle: 'ring',
  cursorSpotlight: false,

  // audio & webcam
  micEnabled: false,
  micDevice: '',
  micVolume: 1,
  internalAudioEnabled: false,
  systemVolume: 1,
  cameraEnabled: false,
  cameraDevice: '',
  cameraPosition: 'bottom-right',
  cameraSize: 0.2,
  cameraShape: 'circle',
  cameraMirror: true,

  // behaviour / personalization
  minimizeOnRecord: true,
  theme: 'midnight',
  accent: 'blue',
  hotkeys: 'default',
  saveFolder: '',
  filePrefix: 'PunchReel',
}

export const PRESETS = {
  balanced: {
    label: 'Balanced',
    hint: 'Everyday demos',
    values: {
      zoomLevel: 1.9,
      idleDelay: 3,
      motionPreset: 'balanced',
      followSpeed: 1,
      zoomTrigger: 'clicks',
      rippleStyle: 'ring',
      cursorSpotlight: false,
      background: '#0b0d12',
      aspect: 'screen',
      quality: 'native',
      fps: '30',
      countdown: 3,
    },
  },
  cinematic: {
    label: 'Cinematic',
    hint: 'Slow, dramatic zooms',
    values: {
      zoomLevel: 2.3,
      idleDelay: 4.5,
      motionPreset: 'gentle',
      followSpeed: 0.8,
      zoomTrigger: 'clicks',
      rippleStyle: 'both',
      cursorSpotlight: true,
      background: '#05070b',
      aspect: '16:9',
      quality: '1080p',
      fps: '60',
      countdown: 3,
    },
  },
  tutorial: {
    label: 'Tutorial',
    hint: 'Quick, readable zooms',
    values: {
      zoomLevel: 1.6,
      idleDelay: 2.5,
      motionPreset: 'snappy',
      followSpeed: 1.3,
      zoomTrigger: 'clicks',
      rippleStyle: 'ring',
      cursorSpotlight: false,
      background: '#0b0d12',
      aspect: 'screen',
      quality: 'native',
      fps: '30',
      countdown: 3,
    },
  },
  shorts: {
    label: 'Shorts',
    hint: '9:16 vertical for Reels',
    values: {
      zoomLevel: 2.0,
      idleDelay: 3,
      motionPreset: 'balanced',
      followSpeed: 1,
      zoomTrigger: 'pause',
      rippleStyle: 'both',
      cursorSpotlight: true,
      background: '#0f172a',
      aspect: '9:16',
      quality: '1080p',
      fps: '60',
      countdown: 3,
    },
  },
}

const STORAGE_KEY = 'punchreel:settings:v2'

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULTS }
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULTS }
    const merged = { ...DEFAULTS, ...parsed }
    // Guard against invalid enum values from older versions.
    if (!ACCENTS[merged.accent]) merged.accent = DEFAULTS.accent
    if (!THEMES.some((t) => t.value === merged.theme)) merged.theme = DEFAULTS.theme
    if (!MOTIONS[merged.motionPreset]) merged.motionPreset = DEFAULTS.motionPreset
    if (!HOTKEY_PRESETS[merged.hotkeys]) merged.hotkeys = DEFAULTS.hotkeys
    const fs = Number(merged.followSpeed)
    merged.followSpeed = Number.isFinite(fs) ? Math.min(2.5, Math.max(0.4, fs)) : DEFAULTS.followSpeed
    merged.micVolume = Math.min(1, Math.max(0, Number(merged.micVolume) || 0))
    merged.systemVolume = Math.min(1, Math.max(0, Number(merged.systemVolume) || 0))
    merged.cameraSize = Math.min(0.4, Math.max(0.1, Number(merged.cameraSize) || 0.2))
    return merged
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch { /* storage unavailable — keep running with in-memory settings */ }
}

export function applyTheme(theme, accent) {
  const root = document.documentElement
  const acc = ACCENTS[accent] || ACCENTS.blue
  root.dataset.theme = THEMES.some((t) => t.value === theme) ? theme : 'midnight'
  root.style.setProperty('--color-accent', acc.from)
  root.style.setProperty('--color-accent-2', acc.to)
  root.style.setProperty('--accent-from', acc.from)
  root.style.setProperty('--accent-to', acc.to)
  root.style.setProperty('--accent-rgb', acc.rgb)
}
