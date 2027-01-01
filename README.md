# Soundline

**Privacy-first, client-side audio transcription in the browser.**

Soundline is a static React 19 + Vite 8 web application that transcribes MP3 and WAV recordings with word-level timestamps using **TinyASR WebAssembly** and **Silero VAD**. No backend server, Python runtime, database, API key, or external transcription service is required—audio decoding, speech detection, inference, playback, and exports run entirely on your device.

## Table of Contents

- [Features](#features)
- [Supported Languages & Model Packs](#supported-languages--model-packs)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Audio Limits & Validation](#audio-limits--validation)
- [Export Formats](#export-formats)
- [Security & Privacy](#security--privacy)
- [Browser Compatibility](#browser-compatibility)
- [Local Setup & Development](#local-setup--development)
- [Testing & Verification](#testing--verification)
- [Deployment (GitHub Pages)](#deployment-github-pages)
- [Updating Pinned Model Assets](#updating-pinned-model-assets)
- [Troubleshooting](#troubleshooting)
- [Attribution & Licenses](#attribution--licenses)

## Features

- **100% in-browser transcription**: Audio is decoded and transcribed locally inside a dedicated module Web Worker using single-threaded WebAssembly (`tinyasr.wasm`).
- **Word-level timestamp playback**: Click any word in the generated transcript to jump audio playback straight to that moment, with active-word highlighting during playback.
- **Multilingual & RTL-aware UI**: Supports English, Spanish, Hindi, Marathi, and Urdu with automatic text direction (`dir="auto"`) and `lang` attributes on transcript output.
- **Multiple export options**: Copy full text to the clipboard or download results as **TXT**, **SRT** subtitles, or structured **JSON** metadata.
- **Accessible & responsive interface**:
  - Drag-and-drop or file-picker upload with inline audio preview
  - Keyboard-navigable language combobox (`ArrowUp`/`ArrowDown`, `Home`/`End`, type-ahead, `Escape`, `Enter`/`Space`)
  - Dark and light theme toggle
  - In-app "How it works" help dialog and delete-confirmation modal
  - Respects `prefers-reduced-motion`, `prefers-reduced-transparency`, and `forced-colors`
- **Ephemeral session handling**: Transcripts live only in memory, expire automatically after **30 minutes** (also checked on tab visibility/focus changes), and revoke object URLs on cleanup.

## Supported Languages & Model Packs

Languages are grouped into two quantized TinyASR packs alongside a shared Silero Voice Activity Detection (VAD) model and WebAssembly runtime, all pinned to TinyASR commit [`82df8aaa266baacd80f54f80459028dd24e55b31`](https://github.com/dkaraush/tinyasr/tree/82df8aaa266baacd80f54f80459028dd24e55b31).

| Language | Code | Model Pack | Compressed Size | Uncompressed Size |
| --- | --- | --- | --- | --- |
| English | `en` | `en-es-it-pt.tzf.gz` | 32.2 MB (30.7 MiB) | 36.9 MB (35.2 MiB) |
| Spanish | `es` | `en-es-it-pt.tzf.gz` | 32.2 MB (30.7 MiB) | 36.9 MB (35.2 MiB) |
| Hindi | `hi` | `hi-mr-ur.tzf.gz` | 31.8 MB (30.4 MiB) | 42.9 MB (40.9 MiB) |
| Marathi | `mr` | `hi-mr-ur.tzf.gz` | 31.8 MB (30.4 MiB) | 42.9 MB (40.9 MiB) |
| Urdu | `ur` | `hi-mr-ur.tzf.gz` | 31.8 MB (30.4 MiB) | 42.9 MB (40.9 MiB) |

Shared runtime assets:

| Asset | Purpose | Size |
| --- | --- | --- |
| `tinyasr.wasm` | Single-threaded TinyASR WebAssembly runtime | 886 KB (865 KiB) |
| `silero_vad.onnx.gz` | Silero VAD speech detector (compressed) | 1.94 MB (1.85 MiB) / 2.20 MB uncompressed |

- **Initial download**: ~35 MB on first visit (English/Spanish pack + VAD + WASM runtime).
- **Additional pack**: ~32 MB when switching to Hindi, Marathi, or Urdu.
- Verified compressed assets are stored in **Cache Storage** (`soundline-tinyasr-v1`) so repeat visits avoid re-downloading. Clearing browser storage may trigger another download.

## Architecture

```mermaid
flowchart LR
  UI["React UI (main.jsx)"] --> Audio["Preflight & Decode (audio.js)"]
  Audio -->|"16 kHz mono Float32Array (transfer)"| Worker["Web Worker (recognition.worker.js)"]
  Worker --> Assets["Asset Loader & SHA-256 (assets.js)"]
  Assets -->|"Cache hit / local ./tinyasr/ / pinned GitHub"| WASM["TinyASR WASM Engine (engine.js)"]
  WASM -->|"80,000-sample (5 s) chunks"| Worker
  Worker -->|"Progress & validated words"| UI
  UI --> Export["TXT / SRT (srtFormatter.js) / JSON / Clipboard"]
```

### Runtime Flow

1. **Startup**: `App` creates a module Web Worker (`recognition.worker.js`) for the active language pack and passes `./tinyasr/` as the base URL.
2. **Verified Asset Loading**: `assets.js` checks Cache Storage (`soundline-tinyasr-v1`), verifies SHA-256 integrity on every cache hit, fetches with `cache: 'no-store'` from same-origin `./tinyasr/` on miss, and falls back to the pinned GitHub URL for `.gz` assets only if the local fetch fails or fails verification. All gzip streams are decompressed with a 64 MiB upper bound.
3. **Preflight & Decoding**: On submit, `audio.js` parses the raw WAV RIFF chunks or MPEG Layer III frames to validate format, duration, and memory budget before passing bytes to `OfflineAudioContext(1, 1, 16000)` and mixing channels down to mono PCM.
4. **Inference**: The `Float32Array` buffer is transferred (zero-copy) to the worker. `engine.js` feeds audio in `80,000`-sample (5-second) chunks into `tinyasr.wasm`, drains JSON token arrays with schema/bounds checks, and reports progress back to the UI.
5. **Review & Export**: Results stay strictly in React state for up to 30 minutes. Blob URLs power local playback and TXT/SRT/JSON downloads and are revoked on deletion, expiration, or unmount.

## Project Structure

```text
.
├── .github/
│   └── workflows/
│       └── pages.yml                 # GitHub Pages CI/CD (test, prepare, build, deploy)
├── .gitignore                        # Excludes node_modules/, dist/, .env, *.log, *.gz models
├── README.md
├── Start-Soundline.cmd               # Windows launcher (npm ci if needed + Vite dev server)
└── client/
    ├── index.html                    # Entry HTML with theme color and no-referrer policy
    ├── package.json                  # React 19, React DOM 19, Vite 8, @vitejs/plugin-react
    ├── package-lock.json             # Locked dependency graph (Windows native binaries)
    ├── vite.config.js                # Relative base path, build-only CSP, dev/preview headers
    ├── public/
    │   └── tinyasr/
    │       ├── LICENSE.txt           # TinyASR license (Apache 2.0)
    │       ├── NOTICE.txt            # Runtime & model attribution
    │       ├── SILERO-LICENSE.txt    # Silero VAD license (MIT)
    │       ├── tinyasr.wasm          # Checked-in single-threaded WASM runtime
    │       └── *.gz                  # Downloaded by prepare.mjs (gitignored)
    ├── scripts/
    │   └── prepare.mjs               # Verifies/downloads assets & runs 5-language smoke tests
    ├── test/
    │   └── hardening.test.js         # Node unit tests for integrity, cache, audio, SRT, WASM
    └── src/
        ├── main.jsx                  # App state, upload/review views, worker lifecycle, exports
        ├── style.css                 # Glassmorphic dark/light theme & responsive/a11y styles
        ├── components/
        │   ├── Artwork.jsx           # SVG icons, Aurora backdrop, animated SoundOrb
        │   ├── Header.jsx            # Brand bar, help dialog, dark/light theme toggle
        │   └── LanguagePicker.jsx    # Accessible custom combobox/listbox
        └── services/
            ├── assets.js             # Pinned SHA-256 manifest, Cache Storage, bounded gzip
            ├── audio.js              # Strict WAV/MP3 preflight parser & 16 kHz mono decoder
            ├── engine.js             # Safe TinyASR WASM C-API wrapper & token validation
            ├── recognition.worker.js # Module Web Worker boundary with message validation
            └── srtFormatter.js       # Cue splitting & sanitized SRT subtitle generator
```

> **Note:** No backend server exists in this repository—`client/` is the entire application.

## Audio Limits & Validation

To protect browser tabs from malformed files and out-of-memory crashes, recordings are checked both before and after decoding:

| Constraint | Limit / Requirement |
| --- | --- |
| Accepted extensions | `.mp3`, `.wav` (single file per job) |
| Max file size | **50 MiB** (`50 × 1024 × 1024` bytes) |
| Max duration | **10 minutes** (`600` seconds; `9,600,000` samples at `16 kHz`) |
| Max working memory estimate | **256 MiB** (source floats, resampled channels, and mono copy; browser decoder and model memory are additional) |
| Accepted WAV format | Mono or stereo RIFF `WAVE` with PCM (`8`/`16`/`24`/`32`-bit) or IEEE float (`32`-bit), `8–96 kHz` |
| Accepted MP3 format | Standard MPEG Layer III frames (mono or stereo, including VBR, optional ID3v2/ID3v1 tags), `8–96 kHz` |

Ambiguous headers, unsupported codecs, truncated chunks, inconsistent frame parameters, and oversized files are rejected with clear messages before `OfflineAudioContext.decodeAudioData()` runs.

## Export Formats

- **Copy text**: Copies `fullText` to the clipboard (falls back to suggesting TXT download if Clipboard API is unavailable).
- **TXT (`.txt`)**: Plain UTF-8 transcript text (`text/plain;charset=utf-8`).
- **SRT (`.srt`)**: UTF-8 SubRip subtitles (`application/x-subrip;charset=utf-8`). Cues automatically flush when:
  - Silence gap between words exceeds `0.8 s`
  - Cue duration exceeds `5 s`
  - Line length reaches `42` characters
  - A word ends with sentence punctuation (`.`, `!`, `?`, `।`, `؟`, `۔`)
  - Embedded `\r`/`\n` and control characters are stripped/collapsed to prevent cue injection, and non-finite or negative timestamps are rejected/clamped.
- **JSON (`.json`)**: Structured metadata excluding raw audio bytes:

```json
{
  "originalFileName": "sample.wav",
  "engine": "TinyASR",
  "language": "en",
  "durationSeconds": 12.34,
  "status": "completed",
  "words": [
    { "word": "Hello", "start": 0.42, "end": 0.88, "join": false }
  ],
  "fullText": "Hello",
  "expiresAt": "2027-01-01T21:00:00.000Z"
}
```

Downloaded filenames strip path separators, control/bidi-override characters, and forbidden filesystem characters, truncate to 100 characters, prefix Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1–COM9`, `LPT1–LPT9`) with `_`, and fall back to `transcript`.

## Security & Privacy

- **On-device processing**: Audio bytes never leave the browser. Only model asset requests hit the network (same-origin `./tinyasr/`, or pinned `raw.githubusercontent.com` if a `.gz` asset is missing or fails verification).
- **No persistent transcript storage**: Only model assets use Cache Storage. Transcripts and audio blobs reside purely in memory, expire after 30 minutes (enforced via timer, `visibilitychange`, `focus`, and before copy/play actions), and are cleared on refresh or tab close.
- **Cryptographic asset integrity**: `assets.js` and `prepare.mjs` enforce strict asset/pack allowlists, HTTPS origin checks, per-asset size caps, SHA-256 verification via Web Crypto (`crypto.subtle`) before decompressing or caching, gzip header checks, bounded stream reads, and a 64 MiB decompressed-size ceiling. Corrupt Cache Storage entries are evicted automatically.
- **Strict Content Security Policy & headers**:
  - `client/index.html` sets `<meta name="referrer" content="no-referrer">`.
  - `client/vite.config.js` injects a build-only CSP `<meta>` policy (`default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self' https://raw.githubusercontent.com; base-uri 'self'; form-action 'none'`), leaving Vite dev HMR functional.
  - Vite `server` and `preview` send `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Cross-Origin-Resource-Policy: same-origin` (plus `frame-ancestors 'none'` on `preview`).
  - *Hosting note:* GitHub Pages does not allow custom HTTP response headers. If hosting behind a CDN or reverse proxy, mirror the headers defined in `client/vite.config.js`.
- **WASM & Worker hardening**:
  - `engine.js` validates input buffers and language codes, checks `tinyasr_alloc` results for null pointers, alignment, and bounds, bounds C-string reads, frees allocations on error paths, caps `drain()` iterations (`10,000`), and validates parsed JSON token objects and timestamps.
  - `recognition.worker.js` rejects malformed messages, concurrent jobs, cross-origin asset base URLs, unknown packs/languages (`Object.hasOwn`), and invalid or oversized `Float32Array` inputs, while sanitizing unexpected runtime error messages.
  - `tinyasr.wasm` imports only a single host function (`env.now`)—no filesystem or network imports.
- **Supply-chain & CI hygiene**: `.github/workflows/pages.yml` pins all GitHub Actions to commit SHAs, sets `persist-credentials: false`, scopes `permissions` to least privilege (`contents: read` at workflow level; `pages: write` and `id-token: write` only in `deploy`), enforces job `timeout-minutes`, and installs dependencies with `npm ci --ignore-scripts`.
- **External links & UI safety**: React escapes all rendered text (no `dangerouslySetInnerHTML` or `innerHTML`), plain-object lookups use `Object.hasOwn`, filenames strip Unicode bidi-override/control characters, and the `NOTICE.txt` link uses `rel="noopener noreferrer"`.

## Browser Compatibility

Use a modern Chromium, Firefox, or Safari browser supporting:

- **WebAssembly SIMD**
- **Web Audio API** (`OfflineAudioContext`)
- **Module Web Workers**
- **Compression Streams API** (`DecompressionStream('gzip')`)
- **Web Crypto API** (`crypto.subtle` — requires **HTTPS** or **`localhost`**)

> Loading the app shell still requires a page load from HTTP(S); caching model assets does not guarantee full offline startup.

## Local Setup & Development

### Prerequisites

- **Node.js 24** (recommended to match CI and `client/package-lock.json`)
- A modern browser served over `http://localhost` or `https://` (do **not** open `index.html` via `file://`)

### Quick Start (Windows)

Double-click `Start-Soundline.cmd` in the repository root. It installs dependencies with `npm ci` if `node_modules\.bin\vite.cmd` is missing and launches `npm run dev -- --open`.

### Manual Commands

Run from the repository root:

```sh
cd client
npm ci --ignore-scripts
node --test
node scripts/prepare.mjs
npm run build
npm run preview
```

For active development with hot reload:

```sh
cd client
npm run dev
```

During local development, if `.gz` model assets are not yet in `client/public/tinyasr/`, the browser fetches them from the pinned GitHub revision and verifies their SHA-256 digests before use.

## Testing & Verification

| Command (in `client/`) | What It Checks |
| --- | --- |
| `node --test` | Runs `client/test/hardening.test.js`: SHA-256 verification, cache eviction/recovery, corrupt mirror rejection, WAV/MP3 preflight & memory budget limits, invalid asset/origin/size checks, SRT cue-injection/`NaN`/control-char prevention, and WASM engine input guards. |
| `node scripts/prepare.mjs` | Verifies local (or downloaded) `.wasm` and `.gz` assets against pinned SHA-256 digests and runs offline silent-audio recognition smoke tests for all 5 languages (`en`, `es`, `hi`, `mr`, `ur`). |
| `npm run build` | Builds the production bundle into `client/dist/` and injects the build-only CSP `<meta>` tag into `dist/index.html`. |
| `npm audit` | Checks `client/package-lock.json` for known dependency vulnerabilities. |

## Deployment (GitHub Pages)

1. Push the repository root (including `.github/workflows/pages.yml` and `client/public/tinyasr/tinyasr.wasm`) to GitHub.
2. In your repository, go to **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.
3. Push to `main` or `master`, or manually trigger **Publish Soundline** under the **Actions** tab.
4. Once `deploy` succeeds, GitHub Actions prints the live Pages URL.

Pipeline details:
- Uses `windows-latest` for the build job to match the checked-in npm native dependency lockfile.
- Runs `npm ci --ignore-scripts`, `node --test`, `node scripts/prepare.mjs`, and `npm run build`, then uploads and deploys `client/dist`.
- Uses `base: './'` in `client/vite.config.js` so project subdirectories (`https://<user>.github.io/<repo>/`) work without path changes.
- **Important for self-hosting:** Serve `.gz` model files *without* an HTTP `Content-Encoding: gzip` header so the browser receives the exact compressed bytes matching the SHA-256 digests.

## Updating Pinned Model Assets

To upgrade TinyASR or model packs safely:

1. Check out the reviewed upstream TinyASR commit in a clean Git repository and verify its tree.
2. From that checkout, compute the exact SHA-256 digests:

   ```sh
   sha256sum web/tinyasr.wasm models/{en-es-it-pt.tzf,hi-mr-ur.tzf,silero_vad.onnx}.gz
   ```

3. Update all of the following together:
   - `revision` and `ASSET_MANIFEST` hashes (and `maxBytes` if sizes changed) in `client/src/services/assets.js`
   - `client/public/tinyasr/tinyasr.wasm`
   - `client/public/tinyasr/NOTICE.txt` (and license files if changed)
   - The table in this README
4. **Never** derive expected hashes from a live GitHub Pages download.
5. Delete any obsolete local `client/public/tinyasr/*.gz` files, then run `node --test`, `node scripts/prepare.mjs`, and `npm run build`. Any mismatched local file will intentionally stop the build.

## Troubleshooting

| Symptom | Cause / Fix |
| --- | --- |
| `Model verification requires HTTPS or localhost.` | `crypto.subtle` is disabled on `file://` or insecure HTTP origins. Run via `npm run dev`, `npm run preview`, or HTTPS. |
| `This browser needs WebAssembly SIMD support.` | Update to a current browser version that supports WebAssembly SIMD. |
| `Integrity check failed for ...` | A local, cached, or mirror copy did not match the pinned SHA-256 digest. Remove stale files under `client/public/tinyasr/*.gz` and re-run `node scripts/prepare.mjs` (or ensure your server does not apply `Content-Encoding` to `.gz` files). |
| `Cannot verify this recording...` / `10 minutes` / `too much memory` | The file is not standard mono/stereo MP3 (Layer III) or PCM/float32 RIFF WAV, exceeds 50 MiB or 10 minutes, or exceeds the 256 MiB working-memory estimate. Re-encode as mono 16 kHz WAV or shorter MP3. |
| Transcript disappeared after switching back to a tab | Transcripts expire after 30 minutes and are cleared immediately when a suspended/backgrounded tab regains focus or visibility. |
| `Copy unavailable. Download TXT instead.` | Browser denied clipboard access; use the **TXT** download button. |

## Attribution & Licenses

- **TinyASR** by dkaraush and contributors — Apache License 2.0 ([`client/public/tinyasr/LICENSE.txt`](client/public/tinyasr/LICENSE.txt))
  - Upstream: https://github.com/dkaraush/tinyasr/tree/82df8aaa266baacd80f54f80459028dd24e55b31
- **Silero VAD** by Silero Team — MIT License ([`client/public/tinyasr/SILERO-LICENSE.txt`](client/public/tinyasr/SILERO-LICENSE.txt))
  - Upstream: https://github.com/snakers4/silero-vad
- See [`client/public/tinyasr/NOTICE.txt`](client/public/tinyasr/NOTICE.txt) for runtime and model notices. Soundline uses the unmodified single-threaded runtime with its own browser Web Worker.
