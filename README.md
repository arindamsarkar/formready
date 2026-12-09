# FormReady (working name)

An open-source, browser-only batch file preparation tool. No installed app, account, document upload, or paid API required.

## Run locally (Windows, macOS, Linux)

Install Node.js 20+ and Python 3, then run:

```sh
git clone https://github.com/arindamsarkar/formready.git
cd formready
npm ci
npm run build
python -m http.server 8080 --directory dist
```

Open http://localhost:8080. On Windows use `py` instead of `python` if needed. Do not open index.html as a file URL: PDF modules need HTTP.

## Deploy on GitHub Pages

In the repository settings, open **Pages** and set **Source** to **GitHub Actions**.
The included `Deploy to GitHub Pages` workflow builds and publishes `dist` on pushes
to `main`, or when run manually from the Actions tab. It installs dependencies with
`npm ci` and runs `npm run build`, so the PDF and ZIP libraries are included in the
site without committing generated vendor files. No API keys or external hosting
account are needed. The deployed site is viewable by anyone.

For another static host, use `npm ci && npm run build` as the build command and
`dist` as the publish directory. Uploading the unbuilt `dist` directory will not work.

## Features
- Mixed PDF/JPG/PNG/WebP batches: no file-count limit, 200 MB each; the real cap is your device memory. ZIP downloads stream and auto-split into 100 MB parts.
- Document/photo/signature groups; different per-file limits, measured in decimal KB.
- Image format conversion, quality search, optional dimensions with white letterboxing.
- Structure-preserving PDF rewrite; optional image-based compression for larger PDFs.
- Previews, individual downloads, ZIP with collision-safe filenames and JSON size report.
- Synthetic 22-file sample batch, accessible responsive layout, ten core-interface languages including RTL Arabic.
- All dependencies served locally; files are processed in browser memory.

## Honest limits
This is an MVP, not a guarantee of acceptance by any portal. Review readability and check the receiving website's rules. A size limit is strict (output is below, not equal to the limit). The UI flags impossible limits. Image-based PDF compression removes selectable text, links, forms and accessibility structure; it must be enabled explicitly. PDFs recognized as digitally signed are not rewritten. Encrypted/damaged PDFs are rejected. PDF rasterization is limited to 40 pages. Processing large batches can use substantial memory, especially on mobile. Core interface translations are initial drafts; advanced explanatory text and errors currently fall back to English. Manual cropping, saved presets, comprehensive localization and real-device compatibility testing remain planned.


## Free tools hub (`dist/tools/`)

A second page set, reachable from the header ("Free tools"), holds single-purpose tools that share one engine (`dist/tools/engine.js`). Everything runs in the browser: no upload, no account, no paid API.

Current tools (49), all in the browser:
- Images: resize, crop, rotate/flip, compress to a KB limit or range, images to PDF, photo + signature sheet, convert, adjust (brightness, contrast, colour, blur), border, watermark, join photos, favicon set, colour palette, compare two photos, hide part of a photo.
- PDF: merge, split, compress to a KB limit, PDF to JPG, remove metadata, watermark, reorder/remove pages and rotate, PDF to text, page numbers, stamp a signature image.
- Files: make a ZIP, open a ZIP, inspect a file (size, type, dimensions, page count, SHA-256), rename a batch.
- Data: CSV to JSON and JSON to CSV, clean a CSV, format JSON.
- Text: fix text (case, spaces, sort and de-duplicate lines, find and replace), count words.
- Audio and video: still frames from a video (ZIP), waveform image of any audio or video, cut a section or convert to WAV.
- Everyday: password generator, unit converter, days between dates.
- Developer: UUIDs, text hashing (SHA-1/256/512), Base64, URL encoding.
- Design: colour values (HEX, RGB, HSL), CSS gradient with preview.
- Business: loan EMI, campaign (UTM) link builder.
- Exam forms: exam presets (see below).

Text-only tools take typed input instead of a file; everything still runs in the browser.

### Exam presets
`dist/tools/presets.js` holds notice-specific, versioned presets. Each one names the exam, year, the official notice and the exact rule, plus the date it was checked. Two are verified today:
- SSC GD Constable 2026, notice sections 8.4-8.7: signature uploaded as a JPEG of 10-20 KB; the photograph is captured live on the portal, so there is no photo file to prepare.
- IBPS 2026-27 calendar: JPEG photograph 20-50 KB plus live capture, with each exam notice giving the final specification.

Add a preset only with a current official notice and its link. Do not add brand-wide presets such as "SSC photo" or "bank form" without one.

### KB targeting
`compressToMax` binary-searches JPEG quality at each scale and downscales only when quality alone cannot reach the limit, so small files such as a 384x77 signature reach a 6 KB limit instead of failing. `fitToRange` also handles a minimum (for example 10-20 KB) and enlarges the image when the file is too small for the lower bound.

### Self-test
`dist/tools/selftest.html` runs 47 checks and prints a pass/fail summary at the top when it finishes on synthetic files (a 384x77 signature, a 1200x1600 photo, 3-page and 2-page PDFs) and prints PASS/FAIL per check. Serve `dist` over HTTP and open `/tools/selftest.html`.

### What the media tools deliberately leave out
The browser can only read media it can play: MP4/H.264 and WebM video, WAV/MP3/AAC audio. There is no MP3 encoder and no video re-encoder, because the free options (lamejs, ffmpeg.wasm) would add tens of megabytes to a page that promises to work offline on a phone, and every paid API is out of scope. So: frames out of a video yes, editing a video or making an MP3 no. Audio output is WAV, which is large but honest.

### Each tool has its own page
Every tool is served at its own URL, `tools/<slug>.html`, generated from the registry by `npm run pages` (`scripts/build-pages.mjs`). The page carries a plain HTML title, description, how-to and links to the other tools in its category, so search engines can index it without running any JavaScript; the app then takes over in the browser and the page behaves exactly like the hub. Navigation inside the site swaps pages without a reload, and every URL is a real file, so reloading or sharing a link lands on the right tool.

### Adding a tool
Add an entry to `dist/tools/registry.js` with a slug, category, name (English, Bengali, Hindi), description, accepted file types, a `fields` array for its options, and a `run()` that returns `[{name, blob, note}]`. The page, navigation and result list are generated from the registry, so no HTML is needed. Reuse `engine.js` helpers rather than new dependencies; dependencies must be free and bundled locally by `scripts/vendor.mjs`.

## Contributing
Please use synthetic files in issues and tests. Never commit personal documents or secrets. Translation contributions are welcome in dist/app.js. Vendor assets can be rebuilt with scripts/vendor.mjs. No telemetry or external processing services should be introduced without explicit user-facing consent.

## License
MIT for original project code. Third-party packages retain their own licenses in dist/vendor. FormReady is a temporary name pending rebranding.
