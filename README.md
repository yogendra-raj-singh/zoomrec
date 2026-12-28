<p align="center">
  <img src="electron/icon.png" width="96" alt="PunchReel logo" />
</p>

<h1 align="center">PunchReel</h1>

<p align="center">
  <b>A Windows screen recorder with a cinematic auto-zoom camera that follows your cursor and clicks.</b><br/>
  Stop recording, share the clip — no editing, no post-production.
</p>

<p align="center">
  <a href="https://github.com/yogendra-raj-singh/punchreel/releases/latest">
    <img src="https://img.shields.io/github/v/release/yogendra-raj-singh/punchreel?style=flat-square" alt="latest release" />
  </a>
  <a href="https://github.com/yogendra-raj-singh/punchreel/blob/main/LICENSE">
    <img src="https://img.shields.io/github/license/yogendra-raj-singh/punchreel?style=flat-square" alt="MIT license" />
  </a>
  <img src="https://img.shields.io/badge/platform-Windows-0078D6?style=flat-square" alt="Windows" />
  <img src="https://img.shields.io/badge/stack-Electron%20%7C%20React%20%7C%20WebCodecs-5b8cff?style=flat-square" alt="Electron, React, WebCodecs" />
  <a href="https://github.com/yogendra-raj-singh/punchreel/stargazers">
    <img src="https://img.shields.io/github/stars/yogendra-raj-singh/punchreel?style=flat-square" alt="stars" />
  </a>
</p>

🌐 **[Website](https://punchreel.sandboxes.club)** · ⬇️ **[Download for Windows](https://github.com/yogendra-raj-singh/punchreel/releases/latest)** · 📚 [Docs](#how-it-works)

![PunchReel interface](docs/screenshot.png)

## Why PunchReel?

Recording a quick demo usually means recording full-screen video and then spending
time in an editor adding zoom-ins on every click. PunchReel does that live while
recording:

- **Click to zoom** — every click centres the virtual camera on that spot and zooms in smoothly.
- **Follow the cursor** — while zoomed in, the camera pans gently to keep the pointer in a comfortable focus box.
- **Idle zoom-out** — after a few quiet seconds the camera glides back to the full-screen overview.
- **Crisp text** — native-resolution 1:1 full-frame draw, so UI text stays pixel sharp.
- **One file out** — hardware H.264 encoded MP4 (AAC stereo audio, optional webcam PiP) saved straight to `Videos/PunchReel`.

Everything runs locally on your machine. No accounts, no uploads, no telemetry.

## Features

| | |
| --- | --- |
| 🎥 **Screen capture** | Native Chromium desktop capture, DXGI Desktop Duplication (ffmpeg `ddagrab`) fallback, GDI last resort |
| 🖱️ **Auto-zoom camera** | Click zoom, cursor-pause zoom, smooth exponential easing, pan-speed cap, strict screen clamping |
| 🎙️ **Audio** | Microphone + Windows loopback system audio, live level meter, mixed to AAC 48 kHz stereo |
| 🧑 **Webcam overlay** | Picture-in-picture webcam, circle or rounded shape, mirror, position and size |
| 🖼️ **Aspect ratios** | Full screen, 16:9, 16:10, 4:3, 1:1, 9:16 (Shorts / Reels) |
| 📐 **Quality** | 720p / 1080p / 1440p / Native, 24–60 fps, compact / high / ultra bitrate |
| 🔠 **Encoder choice** | Auto (hardware H.264 preferred), H.264, VP9, AV1 — WebCodecs → MP4 via `mp4-muxer` |
| 💾 **Streamed output** | MP4 written to disk in 2 MB chunks, so RAM stays flat on long recordings |
| 🎨 **Style** | 4 themes, 5 accents, click ripple styles, cursor spotlight, background swatches |
| ⭐ **Presets** | Balanced, Cinematic, Tutorial, Shorts — one-click looks |
| ⌨️ **Hotkeys** | Configurable global start/stop (`Ctrl+Shift+R/S`, `F9`, `F10`, `Alt+R/S`) |

## Install

**Option 1 — Download the portable app (recommended)**

Grab `PunchReel 1.0.0.exe` from the [latest release](https://github.com/yogendra-raj-singh/punchreel/releases/latest)
and double-click it. Nothing to install. (Windows 10/11, x64.)

**Option 2 — Run from source**

Requirements: Node.js 20+ and, optionally, [ffmpeg](https://ffmpeg.org/) on `PATH`
(or in `~/.local/bin`, or installed via WinGet) for the fallback capture path and
MP4 remuxing.

```bash
git clone https://github.com/yogendra-raj-singh/punchreel.git
cd punchreel
npm install
npm start          # build UI + launch the desktop app
```

To create the portable exe yourself:

```bash
npm run dist       # outputs release/PunchReel 1.0.0.exe
```

## How to record

1. Pick the screen under **Capture source** (the whole monitor is captured at its native resolution).
2. Optional: click **Show live preview** to see the auto-zoom camera react to your mouse.
3. Press **Start recording** (or the global hotkey). A countdown runs, then the window minimises while recording.
4. Click through whatever you are demonstrating. Each click zooms in; moving the pointer nudges the focus box; after 3 s of quiet the camera eases out.
5. Stop with the hotkey or the Stop button. The MP4 is saved with **Play** / **Open folder** buttons in the app.

> When the window is minimised (or another app has focus while recording), the
> live preview is detached from the screen automatically; recording continues
> in the background and the preview returns when you come back.

## Settings overview

| Tab | Options |
| --- | --- |
| **Capture** | Quick presets, aspect ratio, quality (720p / 1080p / 1440p / Native), frame rate (24 / 30 / 48 / 60 fps), countdown (Off / 3-2-1 / 5 s) |
| **Camera** | Zoom trigger (clicks / cursor pause / off), motion feel (Gentle / Balanced / Snappy), zoom strength, zoom-out delay, focus dead-zone, follow-mouse toggle, click ripple style, cursor spotlight |
| **Media** | Microphone, system audio loopback, volumes, webcam overlay (position, size, shape, mirror) |
| **Output** | Codec preference (Auto / H.264 / VP9 / AV1), bitrate, H.264 MP4 conversion, background colour, destination folder, filename prefix, minimise while recording |
| **Style** | 4 themes, 5 accent colours, 4 hotkey presets |

All settings are saved automatically in the app's local storage.

## How it works

```
electron/main.js       window, capture processes, cursor + click tracking, IPC, saving, ffmpeg
electron/preload.js    locked-down contextBridge API (window.api)
src/App.jsx            UI shell (React + Tailwind)
src/useRecorder.js     capture pipeline, audio graph, WebCodecs encoding, MP4 muxing
src/camera.js          AutoCamera (virtual camera) + frame compositor
src/settings.js        defaults, presets, themes, persistence
vite.config.mjs        build config + production Content-Security-Policy
scripts/screenshot.js  README screenshot generator
```

**Pipeline**

1. **Capture** — Chromium native desktop capture (`getDisplayMedia` +
   `MediaStreamTrackProcessor`) delivers GPU `VideoFrame`s. If the OS/VM blocks
   it, the main process falls back to ffmpeg: DXGI Desktop Duplication
   (`ddagrab`, 4:4:4 MJPEG) and finally GDI (`gdigrab`).
2. **Compose** — `drawFrame()` draws the source into a CPU-backed 2D canvas
   through the virtual camera transform, then adds spotlight, webcam PiP and
   click ripples.
3. **Encode** — WebCodecs `VideoEncoder` (hardware H.264 preferred, quality rate
   control when supported; VP9/AV1 fallbacks), audio mixed in a Web Audio graph
   and encoded to AAC/Opus.
4. **Mux & save** — `mp4-muxer` streams 2 MB chunks over IPC to the main process,
   which appends them straight to the output file, then optionally remuxes with
   ffmpeg for broad playback.

**Performance & memory**

- The compositing canvas is CPU-backed (`willReadFrequently`), keeping the GPU
  process ~400 MB lighter at native resolution.
- The MP4 is written to disk incrementally, so RAM does not grow with recording length.
- Frame IPC is backpressure-limited to two frames in flight.
- If your saved codec preference is software VP9/AV1 (no hardware encoder), the
  encoder itself uses several hundred MB extra — hardware H.264 (the Auto default)
  is the lightest option.

## Self-test

```bash
npm run selftest   # capture → record 7 s → save → report
```

Prints `SELFTEST_RESULT {"ok":true,...}` when the full pipeline works on your machine.

## Security & privacy

- Local-only: no network requests, no telemetry, no auto-updater.
- Sandboxed renderer, `contextIsolation`, no Node integration, strict CSP,
  navigation denied, fixed IPC allow-list. See [SECURITY.md](SECURITY.md) for the
  full security model and how to report vulnerabilities.
- **Code signing**: release builds are Authenticode signed (SHA-256, RFC 3161
  timestamp). To sign your own build, create a certificate and run
  `npm run sign` (or `npm run dist:signed`):
  - `./scripts/make-dev-cert.ps1` creates a local self-signed cert in `~/.punchreel`
    (trusted only on machines where you install its `.cer`), or
  - set `ZR_CERT_PFX` + `ZR_CERT_PASS` (or `ZR_CERT_SHA1`) to use a real
    Authenticode certificate from your CA.
  See `scripts/sign.js` for details.

## Roadmap

- [ ] macOS and Linux capture backends
- [ ] Custom zoom keyframes / click-to-zoom on selected monitor regions
- [ ] Caption overlay and annotation tools
- [ ] Direct export presets for Shorts / Reels / GIF
- [ ] Localisation

## Contributing

Issues and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). If PunchReel
saves you editing time, a ⭐ helps others find it.

## License

[MIT](LICENSE) © PunchReel contributors
