# Contributing

Thanks for helping. FormReady is a static site: plain HTML, CSS and ES modules. No framework, no build step in the browser, no server, no upload.

## Run it

```sh
npm ci
npm run build          # vendors the libraries into dist/vendor and downloads the colouriser model once
npm run pages          # regenerates the 140 tool pages from dist/tools/registry.js
python -m http.server 8080 --directory dist
```

Then open http://localhost:8080/tools/index.html. The PDF tools need HTTP, not a file:// URL.

## Where things live

- `dist/tools/registry.js`: one object per tool. Fields, options, and the `run` function that does the work.
- `dist/tools/engine.js`: the shared engine. Image, PDF, text, archive and media operations.
- `dist/tools/app.js`: the page shell. File drop, form rendering, results, progress, verdicts.
- `dist/tools/presets.js`: the verified exam and certificate presets.
- `scripts/build-pages.mjs`: generates the per-tool HTML from the registry.
- `dist/tools/selftest.html`: 217 checks that run in the browser against real files.

## Adding a tool

1. Check the registry first. If an existing tool can do the job with one more mode, add the mode instead of a near-identical page.
2. Add the entry to `registry.js` with `slug`, `cat`, `name`, `desc`, `accept`, `fields`, and `run`.
3. Add a self-test in `selftest.js` that measures the output, not just that it exists.
4. Run `npm run pages`, open the page, run the tool on a real file, and look at the result.
5. Keep it browser-only. No network calls, no accounts, no paid API, no watermark.

## Preset rules

A preset is only accepted with a current official notice. It must record the exam, the year, the clause or section, a link to the notice, the format, the KB range, the pixel size if the notice publishes one, and the date it was checked. If a notice publishes no pixel size, the preset leaves it empty. Do not invent one, and do not copy numbers from coaching sites.

## Before you open a pull request

- `npm run build` passes and `/tools/selftest.html` shows every row green.
- The tool was driven in a real browser on a real file, at 1280px and at 390px.
- No console errors, no horizontal scroll on a phone, tap targets at least 44px, fields at least 16px.
- Nothing copied from another product, no new paid dependency, no upload path.

Use the pull request template.
