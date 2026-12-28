# Contributing to PunchReel

Thanks for wanting to help! Issues and pull requests are welcome.

## Development setup

Requirements: **Node.js 20+**, Windows 10/11, and optionally **ffmpeg** on
`PATH` (or in `~/.local/bin`, or installed via WinGet).

```bash
git clone https://github.com/yogendra-raj-singh/punchreel.git
cd punchreel
npm install
npm run dev:web      # UI only in a browser (fast iteration)
npm start            # build UI + launch the Electron app
```

## Useful scripts

| Script | What it does |
| --- | --- |
| `npm run dev:web` | Vite dev server on http://localhost:5199 |
| `npm start` | Build the UI and launch the desktop app |
| `npm run selftest` | Automated capture → record → save smoke test (7 s clip) |
| `npm run screenshot` | Regenerates `docs/screenshot.png` for the README |
| `npm run dist` | Build the portable Windows `.exe` into `release/` |

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Keep changes focused; describe what and why in the PR.
3. Run `npm run selftest` and make sure it reports `"ok":true`.
4. Do not add network calls, telemetry, or bundled binaries.
5. Follow the existing style: no semicolons, 2-space indent, functional React
   components, no TypeScript/JSX changes out of scope.

## Good first issues

- Cross-platform capture backends (macOS / Linux)
- Additional export presets (GIF, WebM, vertical short-form variants)
- Editor-free caption overlay
- UI localization
