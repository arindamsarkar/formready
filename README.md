# FormReady

Free browser tools for getting a file ready: 140 of them, all running inside your own browser tab. Nothing is uploaded, there is no account, and nothing is added to your file.

![The FormReady tool hub](docs/screenshots/hub.png)

## What is here

- **140 tools** across images, PDF, text, code, audio and video, and everyday numbers. Each one has its own page, works on a phone, and runs offline once the page has loaded.
- **PDF work that usually needs paid software**: compress to a KB limit, merge, split, reorder, rotate, crop, resize, add page numbers, headers, watermarks, Bates numbers, redact for real, flatten forms, lock or unlock, compare, extract pictures, turn pages into images, images into a PDF, PowerPoint into a PDF, and LaTeX into a PDF.
- **Image work for forms**: crop to a KB range or an exact pixel size, rotate and flip, convert format, clean a photographed signature, join a photo and signature sheet, put a screenshot in a device frame, make icons and favicons.
- **Verified exam presets** for photos, signatures, thumb impressions and declarations, and **certificate PDF presets** for category certificates. See below.
- **No build step in the browser**: plain HTML, CSS and ES modules. No framework, no tracking script, no external request once the page is open.

![A tool page](docs/screenshots/tool-page.png)

Every tool is laid out for a phone first: one column, 44px targets, no zoom when a field is focused.

<img src="docs/screenshots/hub-phone.png" alt="The hub on a phone" width="360">

## Verified presets

A preset is only added when a current official notice gives the numbers. Every preset carries the exam, the year, the clause it comes from, a link to the notice, the format, the KB range, the pixel size the portal expects, and the date the rule was last checked. In the app the preset shows all of it, so nobody has to trust a number they cannot see.

- Image presets: SSC GD Constable 2026, WBPSC Clerkship, RRB railway recruitment (CEN 07/2026 and 09/2026), IBPS bank exams, SBI Junior Associate.
- Certificate PDF presets: RRB (under 400 KB) and IBPS (A4, not over 500 KB).
- Where a notice gives a minimum KB, the tool will grow the file to reach it, but never past the pixel size the notice asks for. If it cannot reach the minimum honestly, it says so instead of handing over a file that will be rejected.

![A KB result with the page size kept](docs/screenshots/compress-pdf.png)

Every preset names the notice it came from. Check the notice again before you submit: portals change their rules between cycles, and a preset is only as good as the date on it.

## Privacy

Files are opened and processed in the browser tab. There is no upload, no server, no account and no watermark. The only network traffic is the page itself and its libraries, served from the same site. A few heavy pieces (the PDF engines, the PowerPoint renderer, the LaTeX engine, the colouriser model) are fetched only when a tool that needs them is used.

## Run it locally

Install Node.js 20+ and Python 3, then:

```sh
git clone https://github.com/arindamsarkar/formready.git
cd formready
npm ci
npm run build
python -m http.server 8080 --directory dist
```

Open http://localhost:8080. On Windows use `py` instead of `python` if needed. Do not open `index.html` as a file URL: the PDF modules need HTTP.

`npm run build` copies the libraries into `dist/vendor` and downloads the colouriser model (about 71 MB) once. `npm run pages` regenerates the 140 tool pages from `dist/tools/registry.js`.

## Tests

Open `/tools/selftest.html` after a build. It runs 217 checks in the browser against real files: image sizing, KB ranges, PDF page boxes, presets, ZIP round trips, text and code tools. Each row says pass or fail with the measured value, so a broken tool is visible without reading code.

![Pictures pulled out of a PDF, one row each](docs/screenshots/extract-pictures.png)

![A preset that cannot reach its minimum, and says so](docs/screenshots/exam-preset.png)

## Deploy

The included `Deploy to GitHub Pages` workflow builds and publishes `dist` on every push to `main`, or when run from the Actions tab. For another static host, use `npm ci && npm run build` as the build command and `dist` as the publish directory.

## Honest limits

- Compressing a PDF by rebuilding its pages as pictures removes selectable text, links and form fields. The page box is kept, so the file still prints at its original size, but the text inside becomes an image. The tool says this before you run it.
- A picture cannot be enlarged into detail that was never there. When a KB floor needs an upscale past the notice's pixel size, the tool refuses and explains.
- Very large files are limited by your device's memory, not by an arbitrary count.
- The colouriser downloads a model the first time it is used, so that tool needs a connection once.
- Presets are research, not a guarantee. The official notice always wins.

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before a pull request, and [SECURITY.md](SECURITY.md) to report a problem privately. Presets are only accepted with a current official notice.

## Libraries

pdf-lib (and @cantoo/pdf-lib), pdf.js, fflate, mammoth, mediabunny, svgo, and onnxruntime-web for the colouriser. Licences are kept beside each library in `dist/vendor`. Nothing here is copied from another product.

## Licence

MIT. See [LICENSE](LICENSE).
