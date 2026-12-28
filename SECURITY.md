# Security Policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.0.x   | ✅        |

## Reporting a vulnerability

Please **do not** open a public issue for security reports.
Use GitHub's [private vulnerability reporting](https://github.com/yogendra-raj-singh/punchreel/security/advisories/new)
or contact the maintainer through their GitHub profile. We aim to acknowledge
reports within 72 hours.

## Security model

PunchReel is a fully local desktop application. It does **not** include
telemetry, analytics, auto-update, or any network client code.

| Surface | Implementation |
| --- | --- |
| Renderer isolation | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true` |
| IPC bridge | A small, fixed allow-list exposed via `contextBridge` in `electron/preload.js` — no arbitrary Node APIs reach the page |
| Content Security Policy | Strict CSP injected at build time (see `vite.config.mjs`): no remote scripts, no inline scripts, `object-src 'none'` |
| Navigation | Child windows and in-app navigation are denied (`setWindowOpenHandler`, `will-navigate`) |
| Permissions | Only microphone, camera, and screen capture permissions are granted, and only from the local UI |
| Filesystem | The main process only writes to the configured save folder (default `Videos/PunchReel`) and its own temp files |
| External tools | ffmpeg is invoked with a fixed argument list; no user-supplied strings are passed into the command line |

### Known trust boundaries

- **ffmpeg** is an optional external dependency used as a fallback screen
  capturer and for MP4 conversion. It is discovered from `PATH`,
  `~/.local/bin`, or WinGet and is not bundled with the app.
- **Screen capture** is inherently privileged: the app reads your screen and
  (when enabled) your microphone/camera. Captured data never leaves your
  machine and is only written to the output file you choose.
- The **global click hook** is a small PowerShell script written to the user's
  temp directory that polls `GetAsyncKeyState` for mouse buttons only; it does
  not log keystrokes.
- The renderer is a trusted local UI. A compromised renderer could abuse the
  exposed `openFile` / `reveal` helpers to open local paths — this is accepted
  as it requires local code execution on your machine already.
