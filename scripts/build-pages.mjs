import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const toolsDir = join(root, 'dist', 'tools');
const src = readFileSync(join(toolsDir, 'registry.js'), 'utf8');

const esc = (s = '') => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const grab = (block, key) => {
  const m = block.match(new RegExp('\\b' + key + ":\\s*'((?:[^'\\\\]|\\\\.)*)'"));
  return m ? m[1].replace(/\\'/g, "'") : '';
};

// split registry into per-tool blocks at each slug line
const starts = [...src.matchAll(/slug:\s*'([a-z0-9-]+)'/g)];
const catBlock = src.slice(0, src.indexOf('export const tools'));
const cats = [...catBlock.matchAll(/\{ id: '([a-z]+)', name: '([^']*)', nameBn: '([^']*)', nameHi: '([^']*)' \}/g)]
  .map((m) => ({ id: m[1], name: m[2], nameBn: m[3], nameHi: m[4] }));
const catById = Object.fromEntries(cats.map((c) => [c.id, c]));

const tools = starts.map((m, i) => {
  const block = src.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : src.length);
  return {
    slug: m[1],
    cat: grab(block, 'cat'),
    name: grab(block, 'name'),
    nameBn: grab(block, 'nameBn'),
    nameHi: grab(block, 'nameHi'),
    desc: grab(block, 'desc'),
    descBn: grab(block, 'descBn'),
    descHi: grab(block, 'descHi'),
  };
}).filter((t) => t.slug && t.name);

const head = (title, desc, extra = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${esc(desc)}">
<title>${esc(title)}</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%2016%2016%22%3E%3Crect%20width=%2216%22%20height=%2216%22%20rx=%223%22%20fill=%22%23087f70%22/%3E%3C/svg%3E"><link rel="stylesheet" href="../style.css"><link rel="stylesheet" href="tools.css">
${extra}</head><body>`;

const header = `<header><a class="brand" id="home" href="../index.html"><span class="logo">f<span>\u2197</span></span>FormReady<span class="beta">BETA</span></a>
<div class="headright"><span class="local">\u25c8 Files stay on your device</span><select id="lang" aria-label="Language"></select><a href="../index.html">FormReady \u2197</a></div></header>`;

const footer = `<footer><span>FormReady tools <span class="muted">/</span> Free, browser-only, no uploads.</span><span>Always check the official notice before submitting.</span></footer>`;

/* pdf-lib is fetched on demand by engine.js (ensurePdf), so a page that never touches a PDF
   does not pay 513 KB for it. The self-test page keeps its own copy. */
const scripts = ``;

let written = 0;
for (const t of tools) {
  const sibs = tools.filter((x) => x.cat === t.cat && x.slug !== t.slug);
  const cat = catById[t.cat] || { name: 'Tools' };
  const title = `${t.name} - free, in your browser | FormReady tools`;
  const desc = `${t.desc} No upload, no account, no watermark. Works on a phone.`;
  const ld = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: `FormReady - ${t.name}`,
    description: t.desc,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any browser',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
  })}</script>`;

  const staticMain = `<main id="main">
<h1>${esc(t.name)}</h1>
<p>${esc(t.desc)}</p>
<p class="fine">\u09ac\u09be\u0982\u09b2\u09be: ${esc(t.nameBn)} \u00b7 \u0939\u093f\u0928\u094d\u0926\u0940: ${esc(t.nameHi)}</p>
<h2>How it works</h2>
<ol>
<li>Pick your file, or drop it on the page. It opens in this browser tab and is not sent anywhere.</li>
<li>Set the options and press Run. The result appears below, ready to download.</li>
<li>Check the official notice for size and format rules before you submit the file.</li>
</ol>
<p class="fine">Everything runs inside your browser. Nothing is uploaded, there is no account, and nothing is added to your file.</p>
${sibs.length ? `<h2>More ${esc(cat.name.toLowerCase())} tools</h2><ul>${sibs.map((s) => `<li><a href="${s.slug}.html">${esc(s.name)}</a> - ${esc(s.desc)}</li>`).join('')}</ul>` : ''}
<p><a href="index.html">All FormReady tools</a></p>
</main>`;

  const html = `${head(title, desc, ld)}
${header}
<div class="shell"><nav id="nav" aria-label="Tools"></nav>${staticMain}</div>
${footer}
${scripts}<script>window.__TOOL_SLUG__=${JSON.stringify(t.slug)};</script><script type="module" src="app.js"></script></body></html>`;
  writeFileSync(join(toolsDir, `${t.slug}.html`), html);
  written++;
}
// crawlable link list inside the hub's <main>, replaced by the app on load
const hubPath = join(toolsDir, 'index.html');
let hub = readFileSync(hubPath, 'utf8');
if (hub.includes('<!--static-list-->')) {
  const list = '<h1>Free browser tools</h1><p>Every tool below runs inside your browser. Files are never uploaded.</p>' +
    cats.map((c) => `<h2>${esc(c.name)}</h2><ul>` + tools.filter((x) => x.cat === c.id)
      .map((x) => `<li><a href="${x.slug}.html">${esc(x.name)}</a> - ${esc(x.desc)}</li>`).join('') + '</ul>').join('');
  hub = hub.replace(/<!--static-list-->[\s\S]*<!--\/static-list-->/, '<!--static-list-->' + list + '<!--/static-list-->');
  writeFileSync(hubPath, hub);
}

console.log(`wrote ${written} tool pages`);
console.log(tools.map((t) => t.slug).join(' '));
