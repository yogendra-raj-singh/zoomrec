# PunchReel — Brand & Design Spec

## Assets
| Asset | Path | Notes |
| --- | --- | --- |
| Logo mark | `img/logo.png` | gradient rounded-square icon with zoom glyph (app icon) |
| UI screenshot — Capture | `img/shot-capture.png` | real build, 1468×975 |
| UI screenshot — Camera | `img/shot-camera.png` | real build |
| UI screenshot — Media | `img/shot-media.png` | real build |
| UI screenshot — Output | `img/shot-output.png` | real build |
| UI screenshot — Style | `img/shot-style.png` | real build |

## Fonts (self-hosted, OFL)
- Display: **Instrument Serif** (400, italic) — editorial headlines
- UI / body: **Space Grotesk** variable (400–700)
- Labels / mono: **JetBrains Mono** (500–700)

## Color tokens
| Token | Value |
| --- | --- |
| `--paper` | `#F2EEE6` |
| `--paper-2` | `#E9E4D9` |
| `--ink` | `#12110E` |
| `--ink-soft` | `#5C574C` |
| `--accent` | `#FF4D1F` (signal vermilion) |
| `--line` | `rgba(18,17,14,.14)` |
| `--dark` | `#0C0D0F` |
| `--dark-2` | `#14161A` |
| `--paper-on-dark` | `#EDE8DD` |

## Typography scale
- `h1`: `clamp(48px, 8.4vw, 128px)` Instrument Serif 400, line-height .92, tracking -.02em
- `h2`: `clamp(34px, 5vw, 68px)` Instrument Serif 400
- `h3`: 18–22px Space Grotesk 600
- body: 15–18px Space Grotesk 400, line-height 1.6
- label: 11–12px JetBrains Mono 500, uppercase, tracking .14em

## Spacing / Grid
- 8px base unit; section rhythm `clamp(72px, 10vw, 132px)`
- 12-column grid, container `min(1240px, 100% - 40px)`

## Radius & shadow
- Images/frames: 10px, buttons: 4px, small tags: pill
- One elevated shadow for screenshots: `0 30px 80px -30px rgba(18,17,14,.45)`

## Motion
- Easing `cubic-bezier(.16,1,.3,1)`, 300–700ms, reveal-on-scroll fade + 16px rise
- Marquees and hover underlines; honours `prefers-reduced-motion`

## Design Read
- artifact: marketing landing page (redesign/overhaul)
- audience: Windows developers, creators and technical writers recording demos
- visual-language: Swiss editorial on warm paper — Instrument Serif headlines, hairline rules, mono metadata, one vermilion accent, dark interlude for screenshots/security
- dials: visual-variance 7 · motion-intensity 4 · information-density 4 · asset-dependence 9 · brand-fidelity 8
