# FormReady

Batch-resize photos, signatures, and PDFs to a file-size limit, entirely in your browser. No account, document upload, or paid API.

[Open FormReady](https://arindamsarkar.github.io/formready/) · [Report a problem](https://github.com/arindamsarkar/formready/issues)

![FormReady showing three successfully prepared synthetic files and the ready-file ZIP button](docs/screenshots/batch.webp)

## Prepare a batch

1. Choose your files or use **Try a sample batch** to practice.
2. Check each file's group, limit, and optional image dimensions. Rename or switch the group for a signature if auto-detection guessed wrong.
3. Select **Prepare all files**. The summary separates files ready to download from ones that need attention.
4. Preview the ready files, then download them individually or as a ZIP. Fix any flagged rows and run the batch again as needed.

Only files with a ready result are included in the ZIP. Check that the portal accepts the result before submitting.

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

## Contributing
Please use synthetic files in issues and tests. Never commit personal documents or secrets. Translation contributions are welcome in dist/app.js. The new batch outcome currently has English, Bengali, and Hindi copy; other interfaces display an English fallback. Vendor assets can be rebuilt with scripts/vendor.mjs. No telemetry or external processing services should be introduced without explicit user-facing consent.

## License
MIT for original project code. Third-party packages retain their own licenses in dist/vendor. FormReady is a temporary name pending rebranding.
