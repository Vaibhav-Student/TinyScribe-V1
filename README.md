# Soundline

Static React app using TinyASR WebAssembly. No application server, Python, database, API key or external transcription service is needed.

## GitHub Pages

1. Push this project root (including .github/workflows/pages.yml and client/public/tinyasr/tinyasr.wasm) to a GitHub repository.
2. Under Settings → Pages → Build and deployment, set Source to GitHub Actions.
3. Push to main or master, or run Publish Soundline in Actions. The deployment job shows the public URL.

The build downloads two compressed packs and the Silero speech detector from a pinned TinyASR revision, checks recognition for all five languages and publishes client/dist. The Windows build runner matches the checked-in npm native dependency lock. The site uses relative paths so project subdirectories work.

## Local use

Use Node.js 24. On Windows double-click Start-Soundline.cmd, or run these commands from the repository root.

```sh
cd client
npm ci
node --test
node scripts/prepare.mjs
npm run build
npm run preview
```

For development run npm run dev. Use localhost or HTTPS, not a file URL. If the model assets are missing during local development the browser requests them from the pinned GitHub revision.

## Privacy and compatibility

- The first visit requests about 35 MB for English and Spanish. Selecting Hindi, Marathi or Urdu requests another 32 MB. Clearing the browser cache or disabling storage may cause another download.
- Use a modern browser with WebAssembly SIMD, Web Audio, Web Workers and gzip DecompressionStream. Long recordings can exceed memory on low-powered devices. The app accepts one MP3 or WAV up to 50 MiB and 10 minutes. The preflight parser accepts standard Layer III frames and mono/stereo PCM or float32 RIFF WAV. It rejects ambiguous headers, unsupported formats, and estimated audio working sets above 256 MiB. Browser decoder overhead and model memory are additional.
- Only model assets use Cache Storage. Audio decoding, inference, playback and TXT, SRT and JSON exports happen on the device. Refreshing the page loses the transcript. The in-page expiration timer is 30 minutes and may be delayed in suspended tabs.
- The application shell requires a page load. Caching the models does not guarantee offline site startup.
- See client/public/tinyasr/NOTICE.txt for model and runtime attribution.

## Updating the model pins

Check out the reviewed upstream commit in a clean Git repository. Verify its tree and run
`sha256sum web/tinyasr.wasm models/{en-es-it-pt.tzf,hi-mr-ur.tzf,silero_vad.onnx}.gz`
from that checkout. Update the revision, SHA-256 values in client/src/services/assets.js,
runtime and attribution together. Never derive expected values from a Pages download.
Remove obsolete local .gz files before running preparation. A mismatched local file
stops the build. The browser verifies each cache hit and retries a bad local model
response against the pinned upstream. Serve .gz files without HTTP Content-Encoding
so the browser receives the exact compressed bytes.
