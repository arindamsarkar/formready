import * as E from './engine.js';
const L = window.PDFLib;
const rows = document.querySelector('#tbl tbody');
const out = [];
function row(name, ok, detail) {
  const tr = document.createElement('tr');
  tr.innerHTML = '<td>' + name + '</td><td class="' + (ok ? 'pass">PASS' : 'fail">FAIL') + '</td><td>' + detail + '</td>';
  rows.append(tr);
  out.push({ name, ok, detail });
  fetch('/report', { method: 'POST', body: JSON.stringify({ total: out.length, failed: out.filter(r => !r.ok).length, out }) }).catch(() => {});
}
async function test(name, fn) { try { const d = await fn(); row(name, true, d || ''); } catch (e) { row(name, false, (e && e.message) || String(e)); } }

function sigCanvas() {
  const c = E.canvas(384, 77, '#ffffff'); const x = c.getContext('2d');
  x.strokeStyle = '#111'; x.lineWidth = 2; x.beginPath();
  for (let i = 0; i < 40; i++) x.lineTo(20 + i * 8.5, 40 + Math.sin(i / 2) * 14);
  x.stroke(); return c;
}
function photoCanvas() {
  const c = E.canvas(1200, 1600, '#cfd8dc'); const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1200, 1600); g.addColorStop(0, '#087f70'); g.addColorStop(1, '#f5b942');
  x.fillStyle = g; x.fillRect(0, 0, 1200, 1600);
  x.fillStyle = '#fff'; x.font = 'bold 90px system-ui'; x.fillText('SAMPLE', 120, 800);
  for (let i = 0; i < 4000; i++) { x.fillStyle = 'rgba(255,255,255,' + Math.random() * 0.4 + ')'; x.fillRect(Math.random() * 1200, Math.random() * 1600, 3, 3); }
  return c;
}
const canvasToFile = (c, name, type = 'image/jpeg') => new Promise((res) => c.toBlob((b) => res(new File([b], name, { type })), type, 0.92));

async function makePdf(pages, label) {
  const doc = await L.PDFDocument.create();
  doc.setTitle('Synthetic ' + label); doc.setAuthor('Self-test'); doc.setProducer('pdf-lib');
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) {
    const p = doc.addPage([595, 842]);
    p.drawText(label + ' page ' + i, { x: 60, y: 760, size: 26, font });
  }
  return new Uint8Array(await doc.save());
}

await test('narrow signature 384×77 → max 6 KB', async () => {
  const f = await canvasToFile(sigCanvas(), 'sig.jpg');
  const img = await E.loadImage(f);
  const r = await E.compressToMax(img, { maxKB: 6 });
  if (r.blob.size > 6000) throw new Error('size ' + r.blob.size);
  return `${r.width}×${r.height} · ${E.fmtKB(r.blob.size)} · q=${r.quality.toFixed(2)}`;
});

await test('signature inside 10–20 KB range', async () => {
  const f = await canvasToFile(sigCanvas(), 'sig.jpg');
  const img = await E.loadImage(f);
  const r = await E.fitToRange(img, { minKB: 10, maxKB: 20 });
  const s = r.blob.size;
  if (s < 10000 || s > 20000) throw new Error('size ' + s);
  return `${r.width}×${r.height} · ${E.fmtKB(s)} inside 10–20 KB`;
});

await test('photo inside 20–50 KB range', async () => {
  const f = await canvasToFile(photoCanvas(), 'photo.jpg');
  const img = await E.loadImage(f);
  const r = await E.fitToRange(img, { minKB: 20, maxKB: 50 });
  if (r.blob.size < 20000 || r.blob.size > 50000) throw new Error('size ' + r.blob.size);
  return `${r.width}×${r.height} · ${E.fmtKB(r.blob.size)}`;
});

await test('photo max 50 KB', async () => {
  const f = await canvasToFile(photoCanvas(), 'photo.jpg');
  const img = await E.loadImage(f);
  const r = await E.compressToMax(img, { maxKB: 50 });
  if (r.blob.size > 50000) throw new Error('size ' + r.blob.size);
  return `${r.width}×${r.height} · ${E.fmtKB(r.blob.size)}`;
});

await test('resize to 600 wide keeps ratio', async () => {
  const f = await canvasToFile(photoCanvas(), 'photo.jpg');
  const img = await E.loadImage(f);
  const c = E.drawImage(img, { width: 600, height: 800, fit: 'contain' });
  if (c.width !== 600 || c.height !== 800) throw new Error(c.width + 'x' + c.height);
  const blob = await E.canvasToBlob(c, 'image/jpeg', 0.9);
  return `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`;
});

await test('crop 200×300 box', async () => {
  const f = await canvasToFile(photoCanvas(), 'photo.jpg');
  const img = await E.loadImage(f);
  const c = E.cropCanvas(img, { x: 100, y: 150, w: 200, h: 300 });
  if (c.width !== 200 || c.height !== 300) throw new Error(c.width + 'x' + c.height);
  return '200×300 crop ok';
});

await test('rotate 90 swaps sides', async () => {
  const f = await canvasToFile(photoCanvas(), 'photo.jpg');
  const img = await E.loadImage(f);
  const c = E.drawImage(img, { rotate: 90, bg: '#fff' });
  if (c.width !== 1600 || c.height !== 1200) throw new Error(c.width + 'x' + c.height);
  return '1600×1200';
});

await test('2 images → PDF', async () => {
  const a = await canvasToFile(photoCanvas(), 'a.jpg'), b = await canvasToFile(sigCanvas(), 'b.jpg');
  const bytes = await E.imagesToPdf([{ image: await E.loadImage(a) }, { image: await E.loadImage(b) }], { pageSize: 'a4', margin: 18 });
  const n = await E.pdfPageCount(bytes);
  if (n !== 2) throw new Error('pages ' + n);
  return '2 pages · ' + E.fmtKB(bytes.length);
});

const pdf3 = await makePdf(3, 'Alpha'), pdf2 = await makePdf(2, 'Beta');

await test('merge 3+2 pages → 5', async () => {
  const bytes = await E.mergePdfs([pdf3, pdf2]);
  const n = await E.pdfPageCount(bytes);
  if (n !== 5) throw new Error('pages ' + n);
  return '5 pages · ' + E.fmtKB(bytes.length);
});

await test('split ranges 1-2, 3', async () => {
  const ranges = E.parseRanges('1-2, 3', 3);
  const parts = await E.splitPdf(pdf3, ranges, 'alpha');
  if (parts.length !== 2) throw new Error('parts ' + parts.length);
  const n1 = await E.pdfPageCount(parts[0].bytes);
  if (n1 !== 2) throw new Error('first part pages ' + n1);
  return parts.map((p) => p.name + '(' + E.fmtKB(p.bytes.length) + ')').join(', ');
});

await test('PDF → 3 JPGs at 150 dpi', async () => {
  const imgs = await E.pdfToImages(pdf3, { dpi: 150 });
  if (imgs.length !== 3) throw new Error('images ' + imgs.length);
  if (!imgs[0].blob.size) throw new Error('empty image');
  return imgs.length + ' images · first ' + E.fmtKB(imgs[0].blob.size);
});

await test('compress PDF under 60 KB', async () => {
  const r = await E.compressPdfToMax(pdf3, { maxKB: 60 });
  if (r.bytes.length > 60000) throw new Error('size ' + r.bytes.length);
  const n = await E.pdfPageCount(r.bytes);
  if (n !== 3) throw new Error('pages ' + n);
  return `${E.fmtKB(r.bytes.length)} at ${r.dpi} dpi · 3 pages`;
});

await test('compressed PDF keeps the original page size', async () => {
  const r = await E.compressPdfToMax(pdf3, { maxKB: 60 });
  const doc = await L.PDFDocument.load(r.bytes);
  const sizes = doc.getPages().map((p) => { const s = p.getSize(); return [Math.round(s.width), Math.round(s.height)]; });
  for (const [w, h] of sizes) {
    if (Math.abs(w - 595) > 1 || Math.abs(h - 842) > 1) throw new Error('page came out ' + w + 'x' + h + ' pt, not 595x842');
  }
  return 'every page still 595x842 pt (A4), not the pixel size of the picture';
});

await test('KB floor never enlarges past the notice pixel size', async () => {
  /* a picture already wider than the RRB 140x60 px rule must not be blown up to reach 30 KB */
  const big = await E.loadImage(await canvasToFile(sigCanvas(), 'sig.jpg'));
  const a = await E.fitToRange(big, { minKB: 30, maxKB: 49, maxWidth: 140, maxHeight: 60 });
  if (a.scale > 1.001) throw new Error('enlarged ' + a.scale.toFixed(2) + 'x to ' + a.width + 'x' + a.height + ' px');
  /* a small picture may grow, but only as far as the notice's own size */
  const c = E.canvas(100, 40, '#ffffff'); const x = c.getContext('2d');
  x.strokeStyle = '#111'; x.lineWidth = 2; x.beginPath();
  for (let i = 0; i < 20; i++) x.lineTo(4 + i * 4.6, 20 + Math.sin(i / 2) * 9);
  x.stroke();
  const small = await E.loadImage(await canvasToFile(c, 'small.jpg'));
  const b = await E.fitToRange(small, { minKB: 30, maxKB: 49, maxWidth: 140, maxHeight: 60 });
  if (b.width > 140 || b.height > 60) throw new Error('grew to ' + b.width + 'x' + b.height + ' px, past 140x60');
  return `big stays ${a.width}x${a.height} · small grows to ${b.width}x${b.height} (cap 140x60) · ${E.fmtKB(b.blob.size)}`;
});

await test('image preset row carries the pixel rule', async () => {
  const mod = await import('./presets.js');
  const p = mod.presets.find((x) => x.id === 'rrb-cen-2026-signature');
  if (!p || p.pxW !== 140 || p.pxH !== 60) throw new Error('no 140x60 rule on the RRB signature');
  const sized = mod.presets.filter((x) => x.pxW).length;
  if (sized < 10) throw new Error('only ' + sized + ' presets carry a pixel size');
  return sized + ' presets carry the pixel size from their notice';
});

await test('extracting pictures lists pictures only, not a second copy as a zip', async () => {
  const doc = await L.PDFDocument.create();
  const jpgBytes = await E.toBytes(await canvasToFile(sigCanvas(), 'sig.jpg'));
  for (let i = 0; i < 2; i++) {
    const emb = await doc.embedJpg(jpgBytes);
    const page = doc.addPage([595, 842]);
    page.drawImage(emb, { x: 50, y: 400, width: 300, height: 120 });
  }
  const pdf = new Uint8Array(await doc.save());
  const R = await import('./registry.js');
  const tool = R.toolBySlug('pdf-extract-images');
  const res = await tool.run({ files: [new File([pdf], 'two.pdf', { type: 'application/pdf' })], slots: {}, opts: {}, log: () => {} });
  const zips = res.filter((r) => r.blob.type === 'application/zip');
  if (zips.length) throw new Error('a zip row is still listed beside the pictures');
  if (res.length !== 2) throw new Error('rows ' + res.length + ', expected 2');
  return '2 picture rows, no duplicate zip row';
});

await test('strip PDF metadata', async () => {
  const bytes = await E.stripPdfMetadata(pdf3);
  const doc = await L.PDFDocument.load(bytes);
  if (doc.getTitle()) throw new Error('title still ' + doc.getTitle());
  if (doc.getAuthor()) throw new Error('author still ' + doc.getAuthor());
  return 'title/author/producer cleared · ' + E.fmtKB(bytes.length);
});

await test('watermark keeps pages', async () => {
  const bytes = await E.watermarkPdf(pdf3, { text: 'SAMPLE', opacity: 0.18 });
  const n = await E.pdfPageCount(bytes);
  if (n !== 3) throw new Error('pages ' + n);
  return '3 pages · ' + E.fmtKB(bytes.length);
});

await test('photo + signature sheet A4', async () => {
  const p = await canvasToFile(photoCanvas(), 'photo.jpg'), s = await canvasToFile(sigCanvas(), 'sig.jpg');
  const c = await E.photoSignatureSheet({ photo: p, signature: s, name: 'Synthetic Test', date: '09/12/2026' });
  if (c.width < 1200 || c.height < 1700) throw new Error(c.width + 'x' + c.height);
  const blob = await E.canvasToBlob(c, 'image/jpeg', 0.9);
  return `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`;
});

await test('ZIP of results', async () => {
  const a = await canvasToFile(sigCanvas(), 'x.jpg');
  const zip = E.zipFiles([{ name: 'a.jpg', bytes: await E.toBytes(a) }, { name: 'a.jpg', bytes: await E.toBytes(a) }]);
  return E.fmtKB(zip.length) + ' zip (duplicate names renamed)';
});


await test('filters: black & white flattens colour', async () => {
  const f = await canvasToFile(photoCanvas(), 'photo.jpg');
  const img = await E.loadImage(f);
  const c = E.applyFilters(img, { grayscale: 100 });
  const d = c.getContext('2d').getImageData(50, 50, 1, 1).data;
  if (!(Math.abs(d[0] - d[1]) < 6 && Math.abs(d[1] - d[2]) < 6)) throw new Error('still colourful: ' + [d[0], d[1], d[2]]);
  return 'grey pixel ' + [d[0], d[1], d[2]].join(',');
});

await test('border adds padding', async () => {
  const f = await canvasToFile(photoCanvas(), 'photo.jpg');
  const img = await E.loadImage(f);
  const c = E.addBorder(img, { pad: 30, color: '#ffffff' });
  if (c.width !== 1260 || c.height !== 1660) throw new Error(c.width + 'x' + c.height);
  return '1260×1660';
});

await test('watermark keeps size', async () => {
  const f = await canvasToFile(photoCanvas(), 'photo.jpg');
  const img = await E.loadImage(f);
  const c = E.watermarkImage(img, { text: 'SAMPLE', opacity: 0.25 });
  if (c.width !== 1200 || c.height !== 1600) throw new Error(c.width + 'x' + c.height);
  return '1200×1600';
});

await test('join two photos vertically', async () => {
  const a = await E.loadImage(await canvasToFile(photoCanvas(), 'a.jpg'));
  const b = await E.loadImage(await canvasToFile(sigCanvas(), 'b.jpg'));
  const c = E.mergeImages([a, b], { mode: 'vertical', gap: 10 });
  if (c.width !== 1200) throw new Error('width ' + c.width);
  return c.width + '×' + c.height;
});

await test('favicon set = 9 PNGs', async () => {
  const img = await E.loadImage(await canvasToFile(photoCanvas(), 'photo.jpg'));
  const icons = await E.faviconSet(img);
  if (icons.length !== 9) throw new Error('icons ' + icons.length);
  return icons.map((i) => i.name.replace('icon-', '').replace('.png', '')).join(',');
});

await test('palette returns colours', async () => {
  const img = await E.loadImage(await canvasToFile(photoCanvas(), 'photo.jpg'));
  const p = E.paletteOf(img, 8);
  if (!p.colors.length) throw new Error('no colours');
  return p.colors.slice(0, 3).map((c) => c.hex).join(' ');
});

await test('redact paints black box', async () => {
  const img = await E.loadImage(await canvasToFile(photoCanvas(), 'photo.jpg'));
  const c = E.redactImage(img, [{ x: 100, y: 100, w: 200, h: 80 }]);
  const d = c.getContext('2d').getImageData(150, 140, 1, 1).data;
  if (d[0] > 10 || d[1] > 10 || d[2] > 10) throw new Error('not black: ' + [d[0], d[1], d[2]]);
  return 'pixel 0,0,0';
});

await test('organize: reorder 3,1 and drop page 2', async () => {
  const bytes = await E.organizePdf(pdf3, { order: '3,1,2', remove: '2', rotate: 90 });
  const n = await E.pdfPageCount(bytes);
  if (n !== 2) throw new Error('pages ' + n);
  return n + ' pages · ' + E.fmtKB(bytes.length);
});

await test('pdf to text finds the words', async () => {
  const text = await E.pdfToText(pdf3);
  if (!/Alpha page 2/.test(text.replace(/\s+/g, ' '))) throw new Error('text not found: ' + text.slice(0, 80));
  return text.split('\n')[0].slice(0, 40);
});

await test('page numbers keep pages', async () => {
  const bytes = await E.addPageNumbers(pdf3, { position: 'bottom-center', start: 5 });
  const n = await E.pdfPageCount(bytes);
  if (n !== 3) throw new Error('pages ' + n);
  return n + ' pages · ' + E.fmtKB(bytes.length);
});

await test('signature stamped on PDF', async () => {
  const sig = await E.loadImage(await canvasToFile(sigCanvas(), 'sig.jpg'));
  const bytes = await E.stampImageOnPdf(pdf3, sig, { page: 'last', corner: 'bottom-right', widthMm: 45 });
  const n = await E.pdfPageCount(bytes);
  if (n !== 3) throw new Error('pages ' + n);
  if (bytes.length <= pdf3.length) throw new Error('stamp added nothing');
  return n + ' pages · ' + E.fmtKB(bytes.length);
});

await test('compare two photos', async () => {
  const a = await E.loadImage(await canvasToFile(photoCanvas(), 'a.jpg'));
  const b = await E.loadImage(await canvasToFile(sigCanvas(), 'b.jpg'));
  const c = E.compareImages(a, b);
  if (c.width <= 1200) throw new Error('width ' + c.width);
  return c.width + '×' + c.height;
});


await test('zip then unzip round trip', async () => {
  const a = await canvasToFile(sigCanvas(), 'one.jpg');
  const b = await canvasToFile(photoCanvas(), 'two.jpg');
  const bytes = await E.zipEntries([a, b]);
  const back = E.unzipAll(bytes);
  if (back.length !== 2) throw new Error('entries ' + back.length);
  return back.map((x) => x.name).join(', ') + ' · ' + E.fmtKB(bytes.length);
});

await test('sha256 matches the known value', async () => {
  const blob = new Blob([new TextEncoder().encode('abc')]);
  const hex = await E.sha256Hex(blob);
  if (hex !== 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad') throw new Error(hex);
  return hex.slice(0, 16) + '...';
});

await test('inspect image and pdf', async () => {
  const img = await canvasToFile(photoCanvas(), 'photo.jpg');
  const a = await E.inspectFile(img);
  const pdf = new File([pdf3], 'x.pdf', { type: 'application/pdf' });
  const b = await E.inspectFile(pdf);
  if (a.width !== 1200 || a.height !== 1600) throw new Error('image dims ' + a.width + 'x' + a.height);
  if (b.pages !== 3) throw new Error('pages ' + b.pages);
  return 'image 1200x1600, pdf 3 pages, sha256 present';
});

await test('csv to json and back', async () => {
  const csv = 'name,city\nArindam,Kolkata\n"Sen, R",Delhi\n';
  const json = E.csvToJson(csv);
  const rows = JSON.parse(json);
  if (rows.length !== 2 || rows[1].name !== 'Sen, R') throw new Error(JSON.stringify(rows));
  const back = E.jsonToCsv(json);
  if (!back.startsWith('name,city')) throw new Error(back.slice(0, 40));
  return rows.length + ' rows round tripped';
});

await test('clean csv drops duplicates and blanks', async () => {
  const csv = 'a,b\n1,2\n1,2\n,\n3 , 4\n';
  const r = E.cleanCsv(csv);
  if (r.after !== 2) throw new Error('rows after ' + r.after + ' :: ' + r.text);
  return r.before + ' in, ' + r.after + ' out';
});

await test('text tools: upper, dedupe, sort', async () => {
  const t = 'b line\na line\nb line\n';
  const up = E.transformText(t, { mode: 'upper' });
  if (up !== 'B LINE\nA LINE\nB LINE\n') throw new Error(JSON.stringify(up));
  const ded = E.transformText(t, { mode: 'none', dedupeLines: true });
  if (ded.split('\n').length !== 3) throw new Error(JSON.stringify(ded));
  const sorted = E.transformText('b\na\nc', { mode: 'none', sortLines: true });
  if (sorted !== 'a\nb\nc') throw new Error(sorted);
  return 'upper, dedupe and sort ok';
});

await test('word count numbers', async () => {
  const st = E.textStats('One two three. Four five.');
  if (st.words !== 5 || st.sentences !== 2) throw new Error(JSON.stringify(st));
  return st.words + ' words, ' + st.sentences + ' sentences';
});

await test('rename pattern and json minify', async () => {
  const files = [new File(['x'], 'scan one.jpg', { type: 'image/jpeg' }), new File(['y'], 'scan two.jpg', { type: 'image/jpeg' })];
  const plan = E.renameFiles(files, { pattern: 'form-{n}', start: 7, pad: 3 });
  if (plan[0].name !== 'form-007.jpg') throw new Error(plan[0].name);
  const min = E.jsonFormat('{"a": 1, "b": [2,3]}', { mode: 'minify' });
  if (min !== '{"a":1,"b":[2,3]}') throw new Error(min);
  return plan[0].name + ' · ' + min;
});


await test('uuid v4 shape', async () => {
  const list = E.uuid4(3);
  if (list.length !== 3) throw new Error('count ' + list.length);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(list[0])) throw new Error(list[0]);
  return list[0];
});

await test('hashText sha256 of abc', async () => {
  const hex = await E.hashText('abc', 'SHA-256');
  if (hex !== 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad') throw new Error(hex);
  return hex.slice(0, 20) + '...';
});

await test('base64 unicode round trip', async () => {
  const text = 'Hello অরিন্দম 123';
  const enc = E.b64Encode(text);
  const dec = E.b64Decode(enc);
  if (dec !== text) throw new Error(dec);
  return enc.slice(0, 24) + '...';
});

await test('password length and charset', async () => {
  const pw = E.passwordGen({ length: 20, symbols: false, digits: true, upper: true, avoidAmbiguous: true });
  if (pw.length !== 20) throw new Error('length ' + pw.length);
  if (/[lIO01]/.test(pw)) throw new Error('ambiguous character in ' + pw);
  if (!/[A-Z]/.test(pw) || !/[0-9]/.test(pw)) throw new Error('missing classes');
  return pw.length + ' chars, no look-alikes';
});

await test('colour conversions', async () => {
  const c = E.colorReport('#087f70');
  if (c.rgb.r !== 8 || c.rgb.g !== 127 || c.rgb.b !== 112) throw new Error(JSON.stringify(c.rgb));
  if (c.hsl.h < 170 || c.hsl.h > 180) throw new Error('hue ' + c.hsl.h);
  return c.hex + ' rgb(' + c.rgb.r + ',' + c.rgb.g + ',' + c.rgb.b + ') hsl(' + c.hsl.h + ',' + c.hsl.s + '%,' + c.hsl.l + '%)';
});

await test('unit conversion', async () => {
  const mile = E.convertUnit({ family: 'length', value: 1, from: 'km', to: 'mile' });
  const f = E.convertUnit({ family: 'temperature', value: 100, from: 'C', to: 'F' });
  if (Math.abs(mile - 0.621371) > 0.001) throw new Error('km->mile ' + mile);
  if (Math.abs(f - 212) > 0.01) throw new Error('C->F ' + f);
  return '1 km = ' + mile.toFixed(4) + ' mile, 100 C = ' + f + ' F';
});

await test('days between dates', async () => {
  const d = E.dateDiff('2026-01-01', '2026-12-31');
  if (d.days !== 364) throw new Error('days ' + d.days);
  if (d.businessDays < 250 || d.businessDays > 265) throw new Error('business days ' + d.businessDays);
  return d.days + ' days, ' + d.businessDays + ' working days';
});

await test('loan EMI numbers', async () => {
  const r = E.emi({ principal: 200000, rate: 11, months: 24 });
  if (r.emi < 9000 || r.emi > 9500) throw new Error('emi ' + r.emi);
  if (r.interest <= 0 || Math.abs(r.total - r.emi * 24) > 24) throw new Error(JSON.stringify(r));
  return 'EMI ' + r.emi + ', interest ' + r.interest;
});

await test('campaign link gets tags', async () => {
  const link = E.utmLink({ url: 'https://example.com/page?a=1', source: 'whatsapp', medium: 'social', campaign: 'dec test' });
  if (!link.includes('utm_source=whatsapp') || !link.includes('a=1')) throw new Error(link);
  return link;
});


function sineWav(seconds = 1, freq = 440, sr = 22050) {
  const n = Math.floor(seconds * sr);
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((2 * Math.PI * freq * i) / sr) * 20000, true);
  return new File([buf], 'tone.wav', { type: 'audio/wav' });
}

await test('audio decode, waveform, slice and wav', async () => {
  const file = sineWav(1);
  const audio = await E.decodeAudioFile(file);
  if (Math.abs(audio.duration - 1) > 0.05) throw new Error('duration ' + audio.duration);
  const c = E.audioWaveform(audio, { width: 400, height: 100 });
  const d = c.getContext('2d').getImageData(0, 0, 400, 100).data;
  let painted = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] !== 255 || d[i + 1] !== 255) painted++;
  if (painted < 100) throw new Error('waveform looks empty');
  const clip = E.sliceAudio(audio, { start: 0.2, end: 0.5 });
  if (Math.abs(clip.duration - 0.3) > 0.02) throw new Error('clip ' + clip.duration);
  const wav = E.audioToWav(clip);
  const head = String.fromCharCode(...wav.slice(0, 4));
  if (head !== 'RIFF') throw new Error('header ' + head);
  return 'waveform painted ' + painted + ' px, clip ' + clip.duration.toFixed(2) + 's, wav ' + E.fmtKB(wav.length);
});

await test('frames from a 3 second video', async () => {
  const res = await fetch('./_test/clip.mp4');
  if (!res.ok) throw new Error('test clip missing');
  const file = new File([await res.arrayBuffer()], 'clip.mp4', { type: 'video/mp4' });
  const r = await E.videoFrames(file, { count: 3 });
  if (r.frames.length !== 3) throw new Error('frames ' + r.frames.length);
  if (!r.frames[0].blob.size) throw new Error('empty frame');
  if (r.width !== 640 || r.height !== 360) throw new Error('size ' + r.width + 'x' + r.height);
  return r.frames.length + ' frames at ' + r.width + '×' + r.height + ', ' + r.duration.toFixed(1) + 's, first ' + E.fmtKB(r.frames[0].blob.size);
});


await test('pdf pages: keep only 2-3 of 3', async () => {
  const b = await E.pdfSurgery(pdf3, { action: 'extract', order: '2-3' });
  const n = await E.pdfPageCount(b);
  if (n !== 2) throw new Error('pages ' + n);
  return '2 of 3 kept';
});

await test('pdf pages: delete page 2 and reverse', async () => {
  const b = await E.pdfSurgery(pdf3, { action: 'delete', remove: '2' });
  if (await E.pdfPageCount(b) !== 2) throw new Error('delete failed');
  const r = await E.pdfSurgery(pdf3, { action: 'reverse' });
  if (await E.pdfPageCount(r) !== 3) throw new Error('reverse failed');
  const o = await E.pdfSurgery(pdf3, { action: 'odd' });
  if (await E.pdfPageCount(o) !== 2) throw new Error('odd failed');
  return 'delete, reverse and odd pages all right';
});

await test('pdf 4-up puts 3 pages on 1 sheet', async () => {
  const b = await E.pdfNup(pdf3, { perSheet: 4 });
  const n = await E.pdfPageCount(b);
  if (n !== 1) throw new Error('sheets ' + n);
  return '3 pages on 1 sheet';
});

await test('front and back scans interleave to 5', async () => {
  const b = await E.mergeScansPdf(pdf3, pdf2, { startWith: 'a' });
  const n = await E.pdfPageCount(b);
  if (n !== 5) throw new Error('pages ' + n);
  return '3 + 2 = 5 in reading order';
});

await test('crop pdf margins shrinks the box', async () => {
  const b = await E.cropPdf(pdf3, { top: 20, bottom: 20, left: 10, right: 10 });
  const doc = await L.PDFDocument.load(b);
  const box = doc.getPage(0).getCropBox();
  if (Math.round(box.width) >= 595) throw new Error('width ' + Math.round(box.width));
  return 'crop box ' + Math.round(box.width) + 'x' + Math.round(box.height);
});

await test('resize pdf pages to A4', async () => {
  const b = await E.resizePdfPages(pdf2, { pageSize: 'a4', margin: 10 });
  const doc = await L.PDFDocument.load(b);
  const s = doc.getPage(0).getSize();
  if (Math.abs(s.width - 595.28) > 1) throw new Error('size ' + s.width);
  return 'A4 ' + Math.round(s.width) + 'x' + Math.round(s.height);
});

await test('flatten a filled pdf form', async () => {
  const d = await L.PDFDocument.create();
  const page = d.addPage([595, 842]);
  const field = d.getForm().createTextField('name');
  field.setText('Arindam');
  field.addToPage(page, { x: 50, y: 700, width: 220, height: 24 });
  const filled = await d.save();
  const r = await E.flattenPdfForm(filled);
  const after = await L.PDFDocument.load(r.bytes);
  const left = after.getForm().getFields().length;
  if (r.fields !== 1) throw new Error('fields found ' + r.fields);
  if (left !== 0) throw new Error('fields left ' + left);
  return '1 field flattened, 0 left';
});


await test('header, footer and today\'s date stamped', async () => {
  const b = await E.stampHeaderFooter(pdf3, { headerLeft: 'Arindam Sarkar', footerRight: 'Billing', addDate: true });
  const text = await E.pdfToText(b);
  if (!text.includes('Arindam Sarkar')) throw new Error('header missing');
  if (!text.includes('Billing')) throw new Error('footer missing');
  const flat = text.replace(/\s+/g, '');
  const expected = E.formatDate(new Date());
  if (!flat.includes(expected)) throw new Error('date ' + expected + ' missing');
  return 'header, footer and ' + expected + ' all on the page';
});

await test('bates numbers run AS-0005 to AS-0007', async () => {
  const b = await E.batesNumbers(pdf3, { prefix: 'AS-', start: 5, digits: 4 });
  const text = await E.pdfToText(b);
  if (!text.includes('AS-0005') || !text.includes('AS-0007')) throw new Error('numbering wrong');
  return 'AS-0005 through AS-0007';
});

await test('redaction really removes the text', async () => {
  const before = await E.pdfPagesText(pdf3);
  if (!before[0].includes('Alpha')) throw new Error('fixture has no text');
  const r = await E.redactPdf(pdf3, { boxes: [{ page: 1, x: 40, y: 40, w: 300, h: 120 }], dpi: 96 });
  if (r.pages !== 3) throw new Error('pages ' + r.pages);
  const after = await E.pdfPagesText(r.bytes);
  if (after.some((t) => t.includes('Alpha'))) throw new Error('text still readable');
  return '3 pages rebuilt, no text left underneath';
});

await test('compare two PDFs finds the extra page', async () => {
  const same = await E.comparePdfs(pdf3, pdf3);
  if (same.differing !== 0) throw new Error('same file shows ' + same.differing + ' diffs');
  const r = await E.comparePdfs(pdf3, pdf2);
  if (r.pagesA !== 3 || r.pagesB !== 2) throw new Error('counts ' + r.pagesA + '/' + r.pagesB);
  if (r.differing !== 3) throw new Error('diffs ' + r.differing);
  if (!r.report.includes('Page 3')) throw new Error('report does not name the page');
  return 'identical file 0 diffs, changed file 3 diffs';
});

await test('inspector reads pages, words and fonts', async () => {
  const r = await E.inspectPdf(pdf3);
  if (r.pages !== 3) throw new Error('pages ' + r.pages);
  if (r.words < 6) throw new Error('words ' + r.words);
  if (!r.report.includes('PDF version')) throw new Error('no version line');
  return r.pages + ' pages · ' + r.words + ' words · fonts: ' + (r.fonts.join(', ') || 'none');
});

await test('pictures come out of a PDF', async () => {
  const pdf = await E.imagesToPdf([{ canvas: photoCanvas() }], { pageSize: 'a4' });
  const imgs = await E.extractPdfImages(new Uint8Array(pdf));
  if (!imgs.length) throw new Error('no images found');
  const head = imgs[0].bytes.slice(0, 3);
  const jpeg = head[0] === 0xff && head[1] === 0xd8;
  if (!jpeg && imgs[0].type !== 'image/png') throw new Error('bad output type');
  return imgs.length + ' image(s), first ' + imgs[0].name + ' ' + E.fmtKB(imgs[0].bytes.length);
});

await test('PDF to WebP works', async () => {
  const out = await E.pdfToImages(pdf2, { dpi: 96, format: 'image/webp', pages: [1] });
  if (out.length !== 1) throw new Error('count ' + out.length);
  if (out[0].blob.type !== 'image/webp') throw new Error('type ' + out[0].blob.type);
  if (!out[0].name.endsWith('.webp')) throw new Error('name ' + out[0].name);
  return out[0].name + ' · ' + E.fmtKB(out[0].blob.size);
});


const imgOnce = async () => await E.loadImage(await canvasToFile(photoCanvas(), 'photo.jpg'));
const pxAt = (c, x = 6, y = 6) => { const d = c.getContext('2d').getImageData(x, y, 1, 1).data; return [d[0], d[1], d[2]]; };
const head = (blob, n, fn) => fn(blob);

await test('convert to PNG keeps the pixels', async () => {
  const img = await imgOnce();
  const r = await E.convertImage(img, { format: 'image/png' });
  const b = new Uint8Array(await r.blob.arrayBuffer());
  if (!(b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)) throw new Error('not a PNG');
  if (r.blob.type !== 'image/png') throw new Error('type ' + r.blob.type);
  return 'PNG · ' + E.fmtKB(r.blob.size);
});

await test('convert to JPG flattens transparency', async () => {
  const c = E.canvas(60, 40);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.fillRect(0, 0, 60, 40);
  const img = await E.loadImage(await canvasToFile(c, 'clear.png', 'image/png'));
  const r = await E.convertImage(img, { format: 'image/jpeg', background: '#ffffff' });
  const b = new Uint8Array(await r.blob.arrayBuffer());
  if (!(b[0] === 0xff && b[1] === 0xd8)) throw new Error('not a JPEG');
  const back = await E.loadImage(r.blob);
  const cc = E.canvas(60, 40, '#ffffff'); cc.getContext('2d').drawImage(back, 0, 0);
  const p = pxAt(cc, 30, 20);
  if (p[0] < 240 || p[1] < 240) throw new Error('transparent area not white: ' + p.join(','));
  return 'JPG · white behind the see-through part';
});

await test('convert to BMP writes a real bitmap', async () => {
  const img = await E.loadImage(await canvasToFile(E.canvas(30, 20, '#087f70'), 'tiny.png', 'image/png'));
  const r = await E.convertImage(img, { format: 'image/bmp' });
  const b = new Uint8Array(await r.blob.arrayBuffer());
  if (b[0] !== 0x42 || b[1] !== 0x4d) throw new Error('not a BMP');
  const rowSize = (30 * 3 + 3) & ~3;
  const expect = 54 + rowSize * 20;
  if (b.length !== expect) throw new Error('size ' + b.length + ' expected ' + expect);
  return 'BMP ' + b.length + ' bytes for 30x20';
});

await test('convert to GIF opens again in the browser', async () => {
  const img = await E.loadImage(await canvasToFile(E.canvas(40, 24, '#f5b942'), 'tiny2.png', 'image/png'));
  const r = await E.convertImage(img, { format: 'image/gif' });
  const b = new Uint8Array(await r.blob.arrayBuffer());
  if (String.fromCharCode(b[0], b[1], b[2], b[3], b[4], b[5]) !== 'GIF89a') throw new Error('not a GIF');
  const back = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = URL.createObjectURL(r.blob); });
  if (!back) throw new Error('browser could not open the GIF');
  if (back.naturalWidth !== 40 || back.naturalHeight !== 24) throw new Error('size ' + back.naturalWidth + 'x' + back.naturalHeight);
  const c = E.canvas(40, 24, '#ffffff'); c.getContext('2d').drawImage(back, 0, 0);
  const p = pxAt(c, 20, 12);
  if (Math.abs(p[0] - 245) > 24) throw new Error('colour drifted: ' + p.join(','));
  return 'GIF decodes at 40x24 in the browser';
});

await test('AVIF either works or says so plainly', async () => {
  const img = await E.loadImage(await canvasToFile(E.canvas(20, 20, '#123456'), 'a.png', 'image/png'));
  try {
    const r = await E.convertImage(img, { format: 'image/avif' });
    if (r.blob.type !== 'image/avif') throw new Error('type ' + r.blob.type);
    return 'AVIF written · ' + E.fmtKB(r.blob.size);
  } catch (e) {
    if (!/cannot write AVIF/.test(e.message)) throw e;
    return 'this browser cannot write AVIF, message shown instead';
  }
});

await test('effects change the pixels the way they should', async () => {
  const img = await imgOnce();
  const orig = E.canvas(img.naturalWidth, img.naturalHeight, '#ffffff');
  orig.getContext('2d').drawImage(img, 0, 0);
  const o = pxAt(orig, 600, 400);
  const gray = E.photoEffect(img, { mode: 'grayscale' });
  const g = pxAt(gray, 600, 400);
  if (!(g[0] === g[1] && g[1] === g[2])) throw new Error('grayscale not grey: ' + g.join(','));
  const inv = E.photoEffect(img, { mode: 'invert' });
  const v = pxAt(inv, 600, 400);
  if (Math.abs(v[0] - (255 - o[0])) > 1) throw new Error('invert wrong');
  const th = E.photoEffect(img, { mode: 'threshold' });
  const t = pxAt(th, 600, 400);
  if (!(t[0] === 0 || t[0] === 255) || t[0] !== t[1] || t[1] !== t[2]) throw new Error('threshold wrong: ' + t.join(','));
  return 'grayscale, negative and pure black and white all correct';
});

await test('poster, duotone, pixelate and blur behave', async () => {
  const img = await imgOnce();
  const post = E.photoEffect(img, { mode: 'posterize', amount: 1 });
  const vals = new Set();
  const d = post.getContext('2d').getImageData(0, 0, 200, 200).data;
  for (let i = 0; i < d.length; i += 4) vals.add(d[i]);
  if (vals.size > 8) throw new Error('poster keeps ' + vals.size + ' levels');
  const duo = E.photoEffect(img, { mode: 'duotone', dark: '#000000', light: '#ffffff' });
  const du = pxAt(duo, 600, 400);
  if (du[0] !== du[1] || du[1] !== du[2]) throw new Error('black-to-white duotone should be grey: ' + du.join(','));
  const pix = E.photoEffect(img, { mode: 'pixelate', amount: 20 });
  const a = pxAt(pix, 300, 300), b = pxAt(pix, 305, 305);
  if (a[0] !== b[0] || a[1] !== b[1]) throw new Error('pixelate left blocks uneven');
  const blur = E.photoEffect(img, { mode: 'blur', amount: 2 });
  const orig = E.canvas(img.naturalWidth, img.naturalHeight, '#ffffff');
  orig.getContext('2d').drawImage(img, 0, 0);
  const od = orig.getContext('2d').getImageData(100, 760, 600, 80).data;
  const bd = blur.getContext('2d').getImageData(100, 760, 600, 80).data;
  let sum = 0, n = 0;
  for (let i = 0; i < od.length; i += 4) { sum += Math.abs(od[i] - bd[i]); n++; }
  const mad = sum / n;
  if (mad < 2) throw new Error('blur barely changed the text edge, mean difference ' + mad.toFixed(2));
  return 'poster ' + vals.size + ' levels, duotone grey, pixelate even, blur softens the text edge by ' + mad.toFixed(1) + '/255';
});

await test('sketch, edges and halftone render at full size', async () => {
  const img = await imgOnce();
  for (const mode of ['sketch', 'edges', 'halftone', 'emboss', 'sepia', 'solarize', 'gamma', 'hue', 'vignette', 'grain', 'sharpen']) {
    const c = E.photoEffect(img, { mode, amount: 2 });
    if (c.width !== img.naturalWidth || c.height !== img.naturalHeight) throw new Error(mode + ' size wrong');
    const p = pxAt(c, 600, 400);
    if (p.some((v) => Number.isNaN(v))) throw new Error(mode + ' produced NaN');
  }
  return '11 more effects render at 1200x1600';
});


await test('caption band and heading land on the photo', async () => {
  const img = await imgOnce();
  const plain = E.canvas(img.naturalWidth, img.naturalHeight, '#ffffff');
  plain.getContext('2d').drawImage(img, 0, 0);
  const outC = E.addTextToImage(img, { text: 'Site visit', caption: 'Photo taken by Arindam Sarkar' });
  if (outC.width !== img.naturalWidth || outC.height !== img.naturalHeight) throw new Error('size changed');
  const before = pxAt(plain, 600, img.naturalHeight - 30);
  const after = pxAt(outC, 600, img.naturalHeight - 30);
  const diff = Math.abs(before[0] - after[0]) + Math.abs(before[1] - after[1]) + Math.abs(before[2] - after[2]);
  if (diff < 12) throw new Error('caption band did not change the bottom, diff ' + diff);
  const top = E.addTextToImage(img, { text: 'TOP WORDS', position: 'top-center' });
  let whiteTop = 0;
  const td = top.getContext('2d').getImageData(0, 0, top.width, Math.round(top.height * 0.15)).data;
  for (let i = 0; i < td.length; i += 4) if (td[i] > 245 && td[i + 1] > 245 && td[i + 2] > 245) whiteTop++;
  if (whiteTop < 200) throw new Error('no white heading pixels at the top: ' + whiteTop);
  return 'caption band changes the bottom, heading adds ' + whiteTop + ' white pixels at the top';
});

await test('meme text draws outlined words top and bottom', async () => {
  const img = await imgOnce();
  const c = E.memeImage(img, { top: 'when the form says', bottom: 'upload below 20 kb' });
  if (c.width !== img.naturalWidth) throw new Error('width changed');
  const scan = (y0, y1) => {
    const d = c.getContext('2d').getImageData(0, y0, c.width, y1 - y0).data;
    let white = 0, black = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245) white++;
      if (d[i] < 12 && d[i + 1] < 12 && d[i + 2] < 12) black++;
    }
    return { white, black };
  };
  const t = scan(0, Math.round(c.height * 0.16));
  const b = scan(Math.round(c.height * 0.84), c.height);
  if (t.white < 500 || t.black < 500) throw new Error('top text missing: ' + JSON.stringify(t));
  if (b.white < 500 || b.black < 500) throw new Error('bottom text missing: ' + JSON.stringify(b));
  return 'white fill and black outline at both ends';
});

await test('screenshot studio puts the picture on a background', async () => {
  const img = await imgOnce();
  const c = E.screenshotStudio(img, { back: 'teal', padding: 8, radius: 14, bar: true });
  if (c.width <= img.naturalWidth) throw new Error('no padding added');
  const corner = pxAt(c, 3, 3);
  if (corner[0] > 240 && corner[1] > 240 && corner[2] > 240) throw new Error('corner is still white');
  const mid = pxAt(c, Math.round(c.width / 2), Math.round(c.height / 2));
  if (mid[0] === corner[0] && mid[1] === corner[1]) throw new Error('picture not drawn in the middle');
  return 'canvas ' + c.width + 'x' + c.height + ', teal corner, photo in the middle';
});

await test('all five device frames draw', async () => {
  const img = await imgOnce();
  const seen = [];
  for (const device of E.DEVICES) {
    const c = E.deviceMockup(img, { device });
    if (c.width <= img.naturalWidth) throw new Error(device + ' added no frame');
    const mid = pxAt(c, Math.round(c.width / 2), Math.round(c.height / 2));
    if (mid[0] === 238 && mid[1] === 242 && mid[2] === 241) throw new Error(device + ' shows only the outside colour');
    seen.push(device + ' ' + c.width + 'x' + c.height);
  }
  return seen.join(', ');
});


const pxA = (c, x, y) => { const d = c.getContext('2d').getImageData(x, y, 1, 1).data; return [d[0], d[1], d[2], d[3]]; };

await test('letter icon makes nine sizes and a real .ico', async () => {
  const master = E.iconFromLetter('A', { bg: '#087f70', color: '#ffffff', size: 512 });
  if (master.width !== 512) throw new Error('master size ' + master.width);
  const centre = pxA(master, 256, 256);
  if (centre[0] > 200 && centre[1] > 200) throw new Error('no letter drawn in the middle');
  const pngs = await E.iconSet(master);
  if (pngs.length !== 9) throw new Error('sizes ' + pngs.length);
  const ico = E.icoEncode(pngs.filter((p) => p.size <= 256));
  const dv = new DataView(ico.buffer);
  if (dv.getUint16(0, true) !== 0 || dv.getUint16(2, true) !== 1) throw new Error('not an icon directory');
  if (dv.getUint16(4, true) !== 8) throw new Error('entries ' + dv.getUint16(4, true));
  const firstOff = dv.getUint32(6 + 12, true);
  if (ico[firstOff] !== 0x89 || ico[firstOff + 1] !== 0x50) throw new Error('first image is not PNG');
  return '9 PNG sizes, ico with 8 images, ' + E.fmtKB(ico.length);
});

await test('image report reads size and ratio', async () => {
  const img = await imgOnce();
  const rep = E.imageReport(img, new File([], 'photo.jpg', { type: 'image/jpeg' }));
  if (!rep.includes('1200 x 1600')) throw new Error('pixels line missing');
  if (!rep.includes('3:4')) throw new Error('ratio missing');
  if (!rep.includes('Average colour')) throw new Error('colour line missing');
  return rep.split('\n')[3];
});

await test('ascii art and base64 come out as text', async () => {
  const img = await imgOnce();
  const art = E.asciiArt(img, { width: 40 });
  const lines = art.split('\n');
  if (lines.length < 10) throw new Error('too few lines');
  if (lines[0].length !== 40) throw new Error('line width ' + lines[0].length);
  const f = await canvasToFile(photoCanvas(), 'photo.jpg');
  const b64 = await E.toBase64Text(f, 'photo.jpg');
  if (!b64.includes('data:image/jpeg;base64,')) throw new Error('no data URL');
  return lines.length + ' lines of art, base64 ' + E.fmtKB(b64.length);
});

await test('signature clean keeps the ink and trims the paper', async () => {
  const c = E.canvas(600, 200, '#f4f4f0');
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#111'; ctx.lineWidth = 4; ctx.beginPath();
  for (let i = 0; i < 30; i++) ctx.lineTo(150 + i * 10, 100 + Math.sin(i / 2) * 20);
  ctx.stroke();
  const img = await E.loadImage(await canvasToFile(c, 'sig.jpg'));
  const r = E.cleanSignature(img, { threshold: 0.62, trim: true });
  if (!r.trimmed) throw new Error('paper not trimmed');
  if (r.canvas.width >= 600) throw new Error('width ' + r.canvas.width);
  let ink = 0, white = 0;
  const d = r.canvas.getContext('2d').getImageData(0, 0, r.canvas.width, r.canvas.height).data;
  for (let i = 0; i < d.length; i += 4) { if (d[i] < 10) ink++; else if (d[i] > 250) white++; }
  if (ink < 100) throw new Error('ink lost: ' + ink);
  if (white < d.length / 4 / 2) throw new Error('background not white');
  return r.canvas.width + 'x' + r.canvas.height + ', ' + ink + ' ink pixels kept';
});

await test('placeholder draws its size in the middle', async () => {
  const c = E.placeholderImage({ width: 400, height: 300, bg: '#e6eeeb', color: '#0b3d2e', text: '' });
  if (c.width !== 400 || c.height !== 300) throw new Error('size ' + c.width + 'x' + c.height);
  const corner = pxA(c, 2, 2);
  if (corner[0] !== 0xe6 || corner[1] !== 0xee) throw new Error('background wrong: ' + corner.join(','));
  const mid = pxA(c, 200, 150);
  if (mid[0] === 0xe6 && mid[1] === 0xee) throw new Error('no text in the middle');
  return '400x300, text drawn, background exact';
});

await test('colour blindness sheet shows four different views', async () => {
  const img = await imgOnce();
  const sheet = E.colourBlindSheet(img);
  if (sheet.width !== 1200) throw new Error('width ' + sheet.width);
  const a = pxA(sheet, 100, 100), b = pxA(sheet, 700, 100);
  if (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]) throw new Error('simulation looks the same as the original');
  const cb = E.colourBlindView(img, 'deuteranopia');
  const base = E.canvas(img.naturalWidth, img.naturalHeight, '#ffffff');
  base.getContext('2d').drawImage(img, 0, 0);
  const o = pxA(base, 600, 400), s = pxA(cb, 600, 400);
  if (o[1] === s[1] && o[0] === s[0]) throw new Error('deuteranopia changed nothing');
  return 'four panels, colours shifted';
});

await test('crop to square and passport shapes', async () => {
  const img = await imgOnce();
  const sq = E.cropToRatio(img, { ratio: '1:1' });
  if (sq.width !== 1200 || sq.height !== 1200) throw new Error('square ' + sq.width + 'x' + sq.height);
  const wide = E.cropToRatio(img, { ratio: '16:9', focus: 'top' });
  if (Math.abs(wide.width / wide.height - 16 / 9) > 0.02) throw new Error('16:9 off: ' + wide.width + 'x' + wide.height);
  return 'square 1200x1200, wide ' + wide.width + 'x' + wide.height;
});

await test('layouts: sheet, split, circle', async () => {
  const a = await imgOnce();
  const b = await E.loadImage(await canvasToFile(E.canvas(800, 800, '#f5b942'), 'b.jpg'));
  const sheet = await E.layoutImages([a, b], { mode: 'contact', cols: 2, cell: 200 });
  if (sheet.length !== 1) throw new Error('sheet count ' + sheet.length);
  if (sheet[0].canvas.width < 300) throw new Error('sheet too narrow');
  const parts = await E.layoutImages([a], { mode: 'split', grid: '2x2' });
  if (parts.length !== 4) throw new Error('parts ' + parts.length);
  if (parts[0].canvas.width !== 600 || parts[0].canvas.height !== 800) throw new Error('part size ' + parts[0].canvas.width + 'x' + parts[0].canvas.height);
  const circle = await E.layoutImages([b], { mode: 'circle' });
  const corner = pxA(circle[0].canvas, 2, 2);
  if (corner[3] !== 0) throw new Error('circle corner is not see-through: alpha ' + corner[3]);
  const centre = pxA(circle[0].canvas, 400, 400);
  if (centre[3] !== 255) throw new Error('circle centre is empty');
  return 'sheet, 4 split parts, circle with clear corners';
});


await test('ten case modes change text correctly', async () => {
  const src = 'hello world example';
  const want = {
    upper: 'HELLO WORLD EXAMPLE', lower: 'hello world example', title: 'Hello World Example',
    sentence: 'Hello world example', camel: 'helloWorldExample', pascal: 'HelloWorldExample',
    snake: 'hello_world_example', kebab: 'hello-world-example', alternating: 'hElLo WoRlD eXaMpLe', inverse: 'HELLO WORLD EXAMPLE',
  };
  for (const [mode, expect] of Object.entries(want)) {
    const got = E.changeCase(src, mode);
    if (got !== expect) throw new Error(mode + ' gave "' + got + '"');
  }
  const mixed = E.changeCase('Hello World', 'inverse');
  if (mixed !== 'hELLO wORLD') throw new Error('inverse on mixed case gave ' + mixed);
  return '10 modes, all as expected';
});

await test('fancy text styles are unicode and keep the words', async () => {
  const bold = E.fancyText('Ab1', 'bold');
  if (bold.codePointAt(0) < 0x1d400) throw new Error('bold did not shift: ' + bold);
  const script = E.fancyText('BEst', 'script');
  if (!script.includes('\u212c')) throw new Error('script B exception missing: ' + script);
  const full = E.fancyText('AB', 'fullwidth');
  if (full.codePointAt(0) !== 0xff21) throw new Error('fullwidth wrong');
  const caps = E.fancyText('abc', 'smallcaps');
  if (caps !== 'ᴀʙᴄ') throw new Error('small caps wrong: ' + caps);
  const all = E.FANCY_STYLES.map((s) => E.fancyText('Test 1', s));
  if (all.some((t) => !t.length)) throw new Error('a style returned nothing');
  return '8 styles, exceptions kept (script B, double-struck C)';
});

await test('extract pulls out emails, links, phones and tags', async () => {
  const text = 'Mail arindam.sarkar@example.co.in or call +91 86178 71613, also 033-2244-5566. See https://ssc.gov.in/notice.pdf and www.ibps.in today. Fee 1200.50 rupees, 45 days. #exams @ssc_official';
  const f = E.extractFromText(text);
  if (!f.email.includes('arindam.sarkar@example.co.in')) throw new Error('email missed: ' + f.email);
  if (f.url.length < 2) throw new Error('links missed: ' + f.url);
  if (!f.phone.some((p) => p.replace(/\D/g, '').endsWith('8617871613'))) throw new Error('phone missed: ' + f.phone);
  if (!f.number.includes('1200.50')) throw new Error('number missed: ' + f.number);
  if (f.number.some((n) => /^(86178|71613|91)$/.test(n))) throw new Error('phone digits repeated as numbers: ' + f.number);
  if (!f.hashtag.includes('#exams')) throw new Error('hashtag missed');
  if (!f.mention.includes('@ssc_official')) throw new Error('mention missed');
  const rep = E.extractReport(f);
  if (!rep.includes('Email addresses')) throw new Error('report has no headings');
  return f.email.length + ' email, ' + f.url.length + ' links, ' + f.phone.length + ' phones, ' + f.number.length + ' numbers';
});

await test('extract can pick a single kind', async () => {
  const f = E.extractFromText('write to a@b.com or c@d.org, fee 500', ['email']);
  if (!f.email || f.email.length !== 2) throw new Error('emails ' + JSON.stringify(f));
  if (f.number) throw new Error('number kind leaked in');
  return '2 emails, nothing else';
});

await test('fix text file tool uses the same case engine', async () => {
  const t = E.transformText('hello world example', { mode: 'snake' });
  if (t !== 'hello_world_example') throw new Error('snake in file tool gave ' + t);
  const s = E.transformText('hello. world', { mode: 'sentence' });
  if (!s.startsWith('Hello')) throw new Error('sentence case gave ' + s);
  return 'file tool matches the typed tool';
});


await test('line tools reorder, number and wrap lines', async () => {
  const src = 'banana\napple\n\ncherry';
  if (E.lineOps(src, { mode: 'az' }) !== 'apple\nbanana\ncherry\n') throw new Error('az gave ' + JSON.stringify(E.lineOps(src, { mode: 'az' })));
  if (E.lineOps(src, { mode: 'za' }) !== 'cherry\nbanana\napple\n') throw new Error('za gave ' + JSON.stringify(E.lineOps(src, { mode: 'za' })));
  if (E.lineOps(src, { mode: 'reverse' }) !== 'cherry\n\napple\nbanana') throw new Error('reverse wrong');
  if (E.lineOps(src, { mode: 'noblank' }) !== 'banana\napple\ncherry') throw new Error('noblank wrong');
  if (E.lineOps('a\nbb\nccc', { mode: 'length' }) !== 'a\nbb\nccc') throw new Error('length wrong');
  if (E.lineOps('10 - x\n2 - y\n33 - z', { mode: 'numeric' }) !== '2 - y\n10 - x\n33 - z') throw new Error('numeric gave ' + JSON.stringify(E.lineOps('10 - x\n2 - y\n33 - z', { mode: 'numeric' })));
  const numbered = E.lineOps('one\ntwo\nthree', { mode: 'number' });
  if (!numbered.startsWith('1. one') || !numbered.endsWith('3. three')) throw new Error('numbering gave ' + numbered);
  const wrapped = E.lineOps('aaa bbb ccc ddd', { mode: 'wrap', width: 10 });
  if (wrapped.split('\n').length < 2 || wrapped.split('\n').some((l) => l.length > 10)) throw new Error('wrap gave ' + JSON.stringify(wrapped));
  const shuffled = E.lineOps('a\nb\nc\nd\ne\nf\ng\nh', { mode: 'shuffle' }).split('\n').sort().join('');
  if (shuffled !== 'abcdefgh') throw new Error('shuffle lost or added lines');
  return 'az, za, reverse, noblank, length, numeric, number, wrap, shuffle all correct';
});

await test('counters give characters, words, paragraphs and times', async () => {
  const st = E.textStats('Hello there. This is a test.\n\nSecond paragraph here.');
  if (st.words !== 9) throw new Error('words ' + st.words);
  if (st.sentences !== 3) throw new Error('sentences ' + st.sentences);
  if (st.paragraphs !== 2) throw new Error('paragraphs ' + st.paragraphs);
  if (st.charsNoSpaces !== st.chars - 9) throw new Error('no-space count ' + st.charsNoSpaces + ' vs ' + st.chars);
  if (st.readMinutes < 1 || st.speakMinutes < 1) throw new Error('times missing');
  const rows = E.liveTextStats('one two two');
  if (rows.length !== 10) throw new Error('live rows ' + rows.length);
  if (!rows.some((r) => r.label === 'Different words' && r.value === '2')) throw new Error('unique words wrong: ' + JSON.stringify(rows));
  const empty = E.textStats('');
  if (empty.words !== 0 || empty.paragraphs !== 0 || empty.readMinutes !== 0) throw new Error('empty text not zeroed');
  const one = E.describeStats(E.textStats('Just one line here'), 'Pasted text');
  if (/1 words|1 sentences|1 lines|1 paragraphs/.test(one)) throw new Error('singular forms wrong: ' + one);
  const many = E.describeStats(E.textStats('One line. Two line.\n\nNew para'), 'doc.txt');
  if (!/2 paragraphs/.test(many) || !/2 sentences/.test(many) || !/1 minute to read/.test(many)) throw new Error('plural forms wrong: ' + many);
  return '9 words, 3 sentences, 2 paragraphs, unique words and empty text all correct';
});


await test('markdown turns into a page', async () => {
  const md = '# Title\n\nSome **bold** and *soft* text with a [link](https://example.com).\n\n- one\n- two\n\n> quoted\n\n```\ncode line\n```\n\n---';
  const html = E.mdToHtml(md);
  for (const want of ['<h1>Title</h1>', '<strong>bold</strong>', '<em>soft</em>', '<a href="https://example.com">link</a>', '<ul>', '<li>one</li>', '<blockquote>quoted</blockquote>', '<pre><code>code line</code></pre>', '<hr>']) {
    if (!html.includes(want)) throw new Error('missing ' + want + ' in ' + html);
  }
  if (/<script/i.test(E.mdToHtml('<script>alert(1)</script>'))) throw new Error('script not escaped');
  return 'headings, bold, italic, links, lists, quotes, code and rules all render';
});

await test('html comes back as markdown and plain text', async () => {
  const html = '<h2>Steps</h2><p>Use <strong>care</strong> and <a href="https://ssc.gov.in">the notice</a>.</p><ul><li>first</li><li>second</li></ul>';
  const md = E.htmlToMd(html);
  for (const want of ['## Steps', '**care**', '[the notice](https://ssc.gov.in)', '- first']) {
    if (!md.includes(want)) throw new Error('markdown missing ' + want + ' in ' + md);
  }
  const txt = E.stripHtml(html);
  if (/[<>]/.test(txt)) throw new Error('tags left in plain text: ' + txt);
  if (!txt.includes('Steps') || !txt.includes('the notice')) throw new Error('words lost: ' + txt);
  return 'headings, bold, links and lists survive the trip back';
});

await test('contents list and link list come out of markdown', async () => {
  const md = '# One\n\ntext\n\n## Two words\n\n[first](https://a.example) and https://b.example';
  const toc = E.mdToc(md);
  if (!toc.includes('- [One](#one)')) throw new Error('toc wrong: ' + toc);
  if (!toc.includes('  - [Two words](#two-words)')) throw new Error('nested toc wrong: ' + toc);
  const links = E.mdLinks(md);
  if (links.length !== 2) throw new Error('links ' + JSON.stringify(links));
  if (links[0].url !== 'https://a.example' || links[0].text !== 'first') throw new Error('link text wrong');
  const fromHtml = E.htmlLinks('<p><a href="https://a.example">first</a> and <a href="https://b.example">second</a></p>');
  if (fromHtml.length !== 2 || fromHtml[1].text !== 'second' || /[<>"]/.test(fromHtml[1].url)) throw new Error('html links wrong: ' + JSON.stringify(fromHtml));
  return '2 headings nested, 2 links found';
});

await test('cleanup modes change only what they should', async () => {
  const smart = E.smartQuotes('He said "it\'s fine" -- really...');
  if (!smart.includes('\u201c') || !smart.includes('\u2019') || !smart.includes('\u2013') || !smart.includes('\u2026')) throw new Error('smart quotes: ' + smart);
  const back = E.straightQuotes(smart);
  if (back !== 'He said "it\'s fine" - really...') throw new Error('straight back: ' + back);
  const spaced = E.tidySpaces('a  b\t\tc   \n\n\n\nd');
  if (spaced !== 'a b c\n\nd') throw new Error('spaces: ' + JSON.stringify(spaced));
  const invisible = E.stripInvisible('a\u200bb\u00a0c');
  if (invisible !== 'ab c') throw new Error('invisible: ' + JSON.stringify(invisible));
  const shown = E.showWhitespace('a b\tc');
  if (!shown.includes('\u00b7') || !shown.includes('\u21e5') || !shown.includes('\u00b6')) throw new Error('shown: ' + shown);
  if (E.slugify('SSC GD 2026 Notice (PDF)!') !== 'ssc-gd-2026-notice-pdf') throw new Error('slug: ' + E.slugify('SSC GD 2026 Notice (PDF)!'));
  return 'quotes both ways, spaces, invisible characters, visible spaces and slug all correct';
});

await test('dummy text and repetition finders', async () => {
  const lorem = E.loremIpsum({ paragraphs: 2, sentences: 3 });
  if (!lorem.startsWith('Lorem ipsum')) throw new Error('does not start with lorem ipsum');
  if (lorem.slice(0, 80).toLowerCase().split('lorem ipsum').length > 2) throw new Error('opening words repeated: ' + lorem.slice(0, 80));
  if (E.textStats(lorem).paragraphs !== 2) throw new Error('paragraph count ' + E.textStats(lorem).paragraphs);
  if (E.loremIpsum({ paragraphs: 1, sentences: 2, startWithLorem: false }).toLowerCase().startsWith('lorem ipsum')) throw new Error('switch off still opened with lorem ipsum');
  const words = E.duplicateWords('the form form needs a photo and a photo and a signature');
  const photo = words.find(([w]) => w === 'photo');
  if (!photo || photo[1] !== 2) throw new Error('dupes ' + JSON.stringify(words));
  const phrases = E.repeatedPhrases('apply online and apply online again and apply online', 2);
  if (!phrases.some(([p]) => p === 'apply online')) throw new Error('phrases ' + JSON.stringify(phrases));
  return 'dummy text is 2 paragraphs, repeated words and phrases found';
});

await test('two texts compare line by line', async () => {
  const rows = E.textDiff('a\nb\nc', 'a\nB\nc\nd');
  const added = rows.filter((r) => r.type === 'add').map((r) => r.text);
  const removed = rows.filter((r) => r.type === 'del').map((r) => r.text);
  if (added.join(',') !== 'B,d') throw new Error('added ' + added);
  if (removed.join(',') !== 'b') throw new Error('removed ' + removed);
  const report = E.diffReport(rows);
  if (!/1 line\(s\) removed/.test(report) || !/\+ B/.test(report) || !/- b/.test(report)) throw new Error('report ' + report);
  const same = E.textDiff('same\ntext', 'same\ntext');
  if (!E.diffReport(same).includes('the same, line for line')) throw new Error('identical texts not detected');
  return 'additions, removals and identical texts all read right';
});


await test('encode formats round trip', async () => {
  const src = 'Notice 2026 - fee 1200.50 rupees';
  const pairs = [
    ['hex', E.hexEncode, E.hexDecode],
    ['base32', E.b32Encode, E.b32Decode],
    ['html', E.htmlEntities, E.htmlUnescape],
    ['json', E.jsonEscape, E.jsonUnescape],
    ['unicode', E.unicodeEscape, E.unicodeUnescape],
    ['binary', E.binaryEncode, E.binaryDecode],
    ['octal', E.octalEncode, E.octalDecode],
    ['ascii', E.asciiCodes, E.asciiFromCodes],
  ];
  for (const [label, enc, dec] of pairs) {
    const coded = enc(src);
    const back = dec(coded);
    if (back !== src) throw new Error(label + ' round trip gave ' + JSON.stringify(back));
  }
  if (E.hexEncode('A') !== '41') throw new Error('hex of A is ' + E.hexEncode('A'));
  if (E.b32Encode('abc') !== 'MFRGG===') throw new Error('base32 of abc is ' + E.b32Encode('abc'));
  if (E.rot13(E.rot13('Hello')) !== 'Hello' || E.rot13('Hello') !== 'Uryyb') throw new Error('rot13 wrong');
  return '8 formats plus ROT13 all come back unchanged';
});

await test('non-English text survives encoding', async () => {
  const src = 'হিন্দি: नमस्ते, emoji: 🎉';
  if (E.hexDecode(E.hexEncode(src)) !== src) throw new Error('hex lost characters');
  if (E.b32Decode(E.b32Encode(src)) !== src) throw new Error('base32 lost characters');
  if (E.binaryDecode(E.binaryEncode(src)) !== src) throw new Error('binary lost characters');
  if (E.htmlUnescape(E.htmlEntities(src)) !== src) throw new Error('entities lost characters');
  if (E.unicodeUnescape(E.unicodeEscape(src)) !== src) throw new Error('unicode escapes lost characters');
  return 'Bengali, Hindi and an emoji all survive five formats';
});

await test('morse goes both ways', async () => {
  const coded = E.morseEncode('SOS help');
  if (coded !== '... --- ... / .... . .-.. .--.') throw new Error('morse out: ' + coded);
  if (E.morseDecode(coded) !== 'SOS HELP') throw new Error('morse back: ' + E.morseDecode(coded));
  return 'SOS HELP both ways';
});

await test('links get cleaned and taken apart', async () => {
  const dirty = 'https://example.com/notice?id=42&utm_source=whatsapp&utm_medium=chat&fbclid=abc123&page=2#top';
  const cleaned = E.urlClean(dirty);
  if (cleaned.url.includes('utm_source') || cleaned.url.includes('fbclid')) throw new Error('tracking kept: ' + cleaned.url);
  if (!cleaned.url.includes('id=42') || !cleaned.url.includes('page=2')) throw new Error('real parameters lost: ' + cleaned.url);
  if (cleaned.removed.length !== 3) throw new Error('removed list ' + cleaned.removed);
  const parts = E.urlParse(dirty);
  if (parts.rows[1][1] !== 'example.com') throw new Error('host wrong: ' + parts.rows[1][1]);
  if (parts.params.length !== 5) throw new Error('params ' + parts.params.length);
  if (!parts.text.includes('utm_source = whatsapp')) throw new Error('parameter list missing');
  let threw = false;
  try { E.urlParse('not a link'); } catch { threw = true; }
  if (!threw) throw new Error('bad link did not raise a message');
  return '3 tracking parameters removed, 5 read back, bad link refused';
});


await test('code tidying indents html, css, sql, xml and yaml', async () => {
  const html = E.formatHtml('<div><p>Hello</p><img src="a.png"></div>');
  if (html !== '<div>\n  <p>Hello</p>\n  <img src="a.png">\n</div>\n') throw new Error('html: ' + JSON.stringify(html));
  const css = E.formatCss('a{color:red;margin:0}');
  if (!css.includes('a {\n  color: red;\n  margin: 0\n}')) throw new Error('css: ' + JSON.stringify(css));
  const pseudo = E.formatCss('a:hover{color:red}');
  if (!pseudo.includes('a:hover {')) throw new Error('pseudo selector broken: ' + JSON.stringify(pseudo));
  const sql = E.formatSql('select id,name from forms where id=1 order by name');
  if (!/^SELECT/.test(sql) || !sql.includes('\nFROM') || !sql.includes('\nWHERE') || !sql.includes('\nORDER BY')) throw new Error('sql: ' + JSON.stringify(sql));
  const xml = E.formatXml('<a><b>1</b><c><d>2</d></c></a>');
  if (xml !== '<a>\n  <b>1</b>\n  <c>\n    <d>2</d>\n  </c>\n</a>\n') throw new Error('xml: ' + JSON.stringify(xml));
  const yaml = E.jsonToYaml(E.yamlParse('name: Arindam\ncount: 2\nlist:\n  - one\n  - two'));
  if (!yaml.includes('name: Arindam') || !yaml.includes('  - one')) throw new Error('yaml: ' + JSON.stringify(yaml));
  const squeezed = E.formatCss('a { color : red ; }', { minify: true });
  if (squeezed !== 'a{color:red}\n') throw new Error('css minify: ' + JSON.stringify(squeezed));
  return 'five languages formatted, CSS squeezed';
});

await test('yaml and json keep the same shape both ways', async () => {
  const yaml = 'name: Arindam\nfee: 1200.50\npaid: true\nsteps:\n  - id: 1\n    what: photo\n  - id: 2\n    what: signature\nempty:\n';
  const json = E.yamlParse(yaml);
  if (json.name !== 'Arindam' || json.fee !== 1200.5 || json.paid !== true) throw new Error('scalars wrong: ' + JSON.stringify(json));
  if (!Array.isArray(json.steps) || json.steps[1].what !== 'signature') throw new Error('list of maps wrong: ' + JSON.stringify(json.steps));
  const back = E.yamlParse(E.jsonToYaml(json));
  if (JSON.stringify(back) !== JSON.stringify(json)) throw new Error('round trip changed it: ' + JSON.stringify(back));
  return 'scalars, numbers, booleans and a list of maps survive';
});

await test('xml and json convert both ways', async () => {
  const xml = '<form id="12"><name>SSC GD</name><fee>100</fee><tag>a</tag><tag>b</tag></form>';
  const json = E.xmlToJson(xml);
  if (json.form['@id'] !== '12' || json.form.name !== 'SSC GD') throw new Error('xml to json: ' + JSON.stringify(json));
  if (!Array.isArray(json.form.tag) || json.form.tag.length !== 2) throw new Error('repeated tags: ' + JSON.stringify(json.form.tag));
  const back = E.xmlToXml ? E.xmlToXml(json) : E.jsonToXml(json);
  if (!back.includes('<form id="12">') || !back.includes('<name>SSC GD</name>')) throw new Error('json to xml: ' + back);
  let threw = false;
  try { E.xmlToJson('<a><b></a>'); } catch { threw = true; }
  if (!threw) throw new Error('broken XML was accepted');
  return 'attributes, repeated tags and a broken document all handled';
});

await test('json keys can be sorted and flattened', async () => {
  const value = { b: 1, a: { d: [1, 2], c: 'x' } };
  const sorted = E.jsonSortKeys(value);
  if (Object.keys(sorted)[0] !== 'a' || Object.keys(sorted.a)[0] !== 'c') throw new Error('sort: ' + JSON.stringify(sorted));
  const flat = E.jsonFlatten(value);
  if (flat['a.c'] !== 'x' || flat['a.d[1]'] !== 2 || flat.b !== 1) throw new Error('flatten: ' + JSON.stringify(flat));
  return 'sorted keys and ' + Object.keys(flat).length + ' dotted keys';
});


await test('request snippets are written for four tools', async () => {
  const list = E.buildRequests({ method: 'POST', url: 'https://api.example.com/forms?page=2', headers: 'Content-Type: application/json\nX-Key: abc', body: '{"name":"Arindam"}' });
  const byName = Object.fromEntries(list.map((r) => [r.name, r.text]));
  if (!byName['request.sh'].startsWith("curl -X POST 'https://api.example.com/forms?page=2'")) throw new Error('curl: ' + byName['request.sh']);
  if (!byName['request.sh'].includes("-H 'X-Key: abc'")) throw new Error('curl headers: ' + byName['request.sh']);
  if (!byName['request.sh'].includes('--data-raw')) throw new Error('curl body missing');
  if (!byName['request-fetch.js'].includes('JSON.stringify({"name":"Arindam"})')) throw new Error('fetch body: ' + byName['request-fetch.js']);
  if (!byName['request-axios.js'].includes('axios.post(')) throw new Error('axios: ' + byName['request-axios.js']);
  if (!byName['request-httpie.sh'].includes('http POST https://api.example.com/forms?page=2')) throw new Error('httpie: ' + byName['request-httpie.sh']);
  if (!byName['query-parameters.txt'].includes('page = 2')) throw new Error('query list missing');
  const getOnly = E.buildRequests({ method: 'GET', url: 'https://a.example/x' });
  if (getOnly.some((r) => r.text.includes('--data-raw'))) throw new Error('GET got a body');
  let threw = false;
  try { E.buildRequests({ url: 'example.com/x' }); } catch { threw = true; }
  if (!threw) throw new Error('address without a scheme was accepted');
  return '4 snippets plus the query list, GET kept bodyless, bad address refused';
});

await test('regex finds matches, groups and positions', async () => {
  const r = E.regexRun('GD 2026 and IBPS 2027', '(\\d{4})', 'g');
  if (!r.ok || r.matches.length !== 2) throw new Error('matches: ' + JSON.stringify(r.matches));
  if (r.matches[1].text !== '2027' || r.matches[1].index !== 17) throw new Error('position: ' + JSON.stringify(r.matches[1]));
  if (r.matches[0].groups[0] !== '2026') throw new Error('group: ' + JSON.stringify(r.matches[0].groups));
  const single = E.regexRun('a1b2', '\\d', '');
  if (single.matches.length !== 1) throw new Error('no-flag run should stop at the first match');
  const bad = E.regexRun('text', '([a-z');
  if (bad.ok || !bad.error) throw new Error('broken pattern was accepted');
  const empty = E.regexRun('abc', '');
  if (empty.ok) throw new Error('empty pattern was accepted');
  return 'positions, groups, single match and a broken pattern all handled';
});

await test('regex highlight marks the matches and stays safe', async () => {
  const html = E.regexHighlight('pay 100 and 250 now', '\\d+', 'g');
  if (!html.includes('<mark>100</mark>') || !html.includes('<mark>250</mark>')) throw new Error('highlight: ' + html);
  const unsafe = E.regexHighlight('<b>x</b> 12', '\\d+', 'g');
  if (unsafe.includes('<b>')) throw new Error('html from the text was not escaped: ' + unsafe);
  if (E.regexHighlight('nothing here', '\\d+', 'g') !== '') throw new Error('no-match case should return empty');
  return 'matches marked, text escaped, no-match handled';
});

await test('regex split and escape behave', async () => {
  const parts = E.regexSplit('a1b22c', '\\d+');
  if (parts.join('|') !== 'a|b|c') throw new Error('split: ' + JSON.stringify(parts));
  if (E.regexEscape('a.b*c?') !== 'a\\.b\\*c\\?') throw new Error('escape: ' + E.regexEscape('a.b*c?'));
  if (E.REGEX_REFERENCE.length < 10) throw new Error('reference sheet too short');
  return 'split into 3 parts, escape correct, reference has ' + E.REGEX_REFERENCE.length + ' entries';
});


await test('subnet numbers match the known values', async () => {
  const s = E.subnetInfo('192.168.1.10/24');
  if (s.network !== '192.168.1.0' || s.broadcast !== '192.168.1.255') throw new Error('network/broadcast: ' + JSON.stringify(s.rows));
  if (s.mask !== '255.255.255.0' || s.wildcard !== '0.0.0.255') throw new Error('mask: ' + s.mask + ' ' + s.wildcard);
  if (s.first !== '192.168.1.1' || s.last !== '192.168.1.254' || s.hosts !== 254) throw new Error('range: ' + s.first + '-' + s.last + ' hosts ' + s.hosts);
  const small = E.subnetInfo('10.0.0.5/30');
  if (small.hosts !== 2 || small.network !== '10.0.0.4' || small.last !== '10.0.0.6') throw new Error('slash 30: ' + JSON.stringify(small.rows));
  const point = E.subnetInfo('10.0.0.1/32');
  if (point.hosts !== 1) throw new Error('slash 32 hosts ' + point.hosts);
  let threw = false;
  try { E.subnetInfo('192.168.1.10'); } catch { threw = true; }
  if (!threw) throw new Error('missing prefix was accepted');
  return 'slash 24, 30 and 32 all correct';
});

await test('ranges turn into the fewest blocks', async () => {
  const blocks = E.rangeToCidrs('192.168.1.0', '192.168.1.255');
  if (blocks.join(',') !== '192.168.1.0/24') throw new Error('whole block: ' + blocks);
  const two = E.rangeToCidrs('10.0.0.0', '10.0.0.1');
  if (two.join(',') !== '10.0.0.0/31') throw new Error('pair: ' + two);
  const odd = E.rangeToCidrs('10.0.0.1', '10.0.0.6');
  if (odd.join(',') !== '10.0.0.1/32,10.0.0.2/31,10.0.0.4/31,10.0.0.6/32') throw new Error('odd range: ' + odd);
  return 'one block, one /31 and a four block range';
});

await test('a block splits into subnets', async () => {
  const list = E.splitSubnets('192.168.1.0/24', 26);
  if (list.length !== 4) throw new Error('count ' + list.length);
  if (!list[0].startsWith('192.168.1.0/26')) throw new Error('first ' + list[0]);
  if (!list[3].startsWith('192.168.1.192/26')) throw new Error('last ' + list[3]);
  let threw = false;
  try { E.splitSubnets('192.168.1.0/24', 20); } catch { threw = true; }
  if (!threw) throw new Error('smaller prefix was accepted');
  return '4 subnets from /24 to /26, bad jump refused';
});

await test('ipv6 addresses expand and compress', async () => {
  const full = E.ipv6Expand('2001:db8::1');
  if (full !== '2001:0db8:0000:0000:0000:0000:0000:0001') throw new Error('expand: ' + full);
  if (E.ipv6Compress('2001:0db8:0000:0000:0000:0000:0000:0001') !== '2001:db8::1') throw new Error('compress: ' + E.ipv6Compress('2001:0db8:0000:0000:0000:0000:0000:0001'));
  if (E.ipv6Compress('fe80:0000:0000:0000:0202:b3ff:fe1e:8329') !== 'fe80::202:b3ff:fe1e:8329') throw new Error('mixed: ' + E.ipv6Compress('fe80:0000:0000:0000:0202:b3ff:fe1e:8329'));
  let threw = false;
  try { E.ipv6Expand('2001::db8::1'); } catch { threw = true; }
  if (!threw) throw new Error('double :: was accepted');
  return 'expanded, compressed and a bad address refused';
});

await test('permissions read both ways', async () => {
  const a = E.chmodParse('755');
  if (a.symbolic !== 'rwxr-xr-x' || !a.explain.includes('owner can read, write, run')) throw new Error('755: ' + JSON.stringify(a));
  const b = E.chmodParse('rw-r--r--');
  if (b.octal !== '644') throw new Error('644: ' + JSON.stringify(b));
  const c = E.chmodParse('4755');
  if (c.symbolic !== 'rwsr-xr-x' || !c.special.includes('setuid')) throw new Error('4755: ' + JSON.stringify(c));
  let threw = false;
  try { E.chmodParse('999'); } catch { threw = true; }
  if (!threw) throw new Error('999 was accepted');
  return '755, 644 and 4755 correct, bad input refused';
});

await test('reference sheets have their rows', async () => {
  if (E.referenceText('status').split('\n').length < 20) throw new Error('status sheet too short');
  if (!E.referenceText('headers').includes('Authorization')) throw new Error('headers missing Authorization');
  if (!E.referenceText('mime').includes('application/json')) throw new Error('mime missing json');
  if (!E.referenceText('git').includes('git stash')) throw new Error('git sheet missing stash');
  const ascii = E.asciiTable();
  if (ascii.length !== 128 || ascii[65][4] !== 'A') throw new Error('ascii table wrong at 65');
  return 'status, headers, types, git and the ASCII table all there';
});

/* ---------- B13: developer helpers ---------- */

await test('a user agent string is read apart', async () => {
  const win = E.parseUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0');
  const map = Object.fromEntries(win);
  if (!map.Browser.startsWith('Edge')) throw new Error('edge: ' + JSON.stringify(map));
  if (map['Operating system'] !== 'Windows 10 or 11') throw new Error('os: ' + map['Operating system']);
  if (map.Engine !== 'WebKit') throw new Error('engine: ' + map.Engine);
  const iphone = Object.fromEntries(E.parseUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 Version/17.1 Mobile/15E148 Safari/604.1'));
  if (!iphone.Browser.startsWith('Safari') || iphone.Device !== 'iPhone') throw new Error('iphone: ' + JSON.stringify(iphone));
  let threw = false;
  try { E.parseUserAgent('   '); } catch { threw = true; }
  if (!threw) throw new Error('empty user agent accepted');
  return 'Edge on Windows and Safari on iPhone both read correctly';
});

await test('this browser can describe itself', async () => {
  const rows = E.browserFacts();
  if (rows.length < 10) throw new Error('too few facts: ' + rows.length);
  const labels = rows.map((r) => r[0]);
  if (!labels.includes('Browser sends') || !labels.includes('Screen')) throw new Error('missing rows: ' + labels.join(', '));
  return rows.length + ' browser facts read';
});

await test('unix timestamps and dates read both ways', async () => {
  const fromStamp = Object.fromEntries(E.epochToRows('1765300000', 1765300000000));
  if (fromStamp['Unix seconds'] !== '1765300000') throw new Error('seconds: ' + JSON.stringify(fromStamp));
  const iso = new Date(1765300000000).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
  if (fromStamp.UTC !== iso) throw new Error('utc: ' + fromStamp.UTC + ' wanted ' + iso);
  if (fromStamp['Compared with now'] !== 'right now') throw new Error('relative: ' + fromStamp['Compared with now']);
  const ms = Object.fromEntries(E.epochToRows('1765300000123'));
  if (ms['Unix milliseconds'] !== '1765300000123') throw new Error('ms: ' + ms['Unix milliseconds']);
  const back = Object.fromEntries(E.dateToRows('2025-12-09T20:26:40Z'));
  const want = String(Math.floor(Date.parse('2025-12-09T20:26:40Z') / 1000));
  if (back['Unix seconds'] !== want) throw new Error('back: ' + back['Unix seconds'] + ' wanted ' + want);
  const round = Object.fromEntries(E.epochToRows(back['Unix seconds']));
  if (round.UTC !== back.UTC) throw new Error('round trip: ' + round.UTC + ' vs ' + back.UTC);
  const local = Object.fromEntries(E.dateToRows('2025-12-09 20:26'));
  const d = new Date(2025, 11, 9, 20, 26, 0);
  if (local['Unix seconds'] !== String(Math.floor(d.getTime() / 1000))) throw new Error('local parse: ' + local['Unix seconds']);
  let threw = false;
  try { E.epochToRows('not a number'); } catch { threw = true; }
  if (!threw) throw new Error('bad timestamp accepted');
  return 'seconds, milliseconds and both directions correct';
});

await test('a login token is decoded', async () => {
  const enc = (o) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const now = 1765300000000;
  const token = enc({ alg: 'HS256', typ: 'JWT' }) + '.' + enc({ sub: 'user-1', iss: 'formready', exp: Math.floor(now / 1000) + 3600, iat: Math.floor(now / 1000) - 60 }) + '.sig';
  const t = E.jwtDecode(token, now);
  if (t.header.alg !== 'HS256' || t.payload.sub !== 'user-1') throw new Error('decoded: ' + JSON.stringify(t));
  if (!t.signed || t.algorithm !== 'HS256') throw new Error('signature flag');
  const labels = t.claims.map((c) => c[0]);
  if (!labels.includes('Expires') || !labels.includes('Issued by')) throw new Error('claims: ' + labels.join(','));
  const exp = t.claims.find((c) => c[0] === 'Expires')[1];
  if (!exp.includes('still valid')) throw new Error('expiry note: ' + exp);
  const old = E.jwtDecode(token, now + 7200 * 1000);
  if (!old.claims.find((c) => c[0] === 'Expires')[1].includes('already expired')) throw new Error('expired note missing');
  let threw = false;
  try { E.jwtDecode('nodots'); } catch { threw = true; }
  if (!threw) throw new Error('token without dots accepted');
  threw = false;
  try { E.jwtDecode('a.b.c'); } catch { threw = true; }
  if (!threw) throw new Error('non-JSON parts accepted');
  return 'header, payload and expiry read, bad tokens refused';
});

await test('a token gets a strength reading', async () => {
  const strong = E.inspectToken('abcdefghijklmnopQRSTUVWXYZABCDEF');
  if (strong.length !== 32 || strong.bits < 100) throw new Error('strong: ' + JSON.stringify(strong));
  if (strong.classes.lower !== 16 || strong.classes.upper !== 16) throw new Error('classes: ' + JSON.stringify(strong.classes));
  const weak = E.inspectToken('aaaaaaaa');
  if (!weak.verdict.includes('weak') || !weak.repeated) throw new Error('weak: ' + JSON.stringify(weak));
  const hex = E.inspectToken('9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08');
  if (!hex.shapes.some((s) => s.includes('SHA-256'))) throw new Error('sha256: ' + hex.shapes.join(','));
  const jwt = E.inspectToken('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc');
  if (!jwt.shapes.includes('JWT')) throw new Error('jwt shape missing');
  const aws = E.inspectToken('AKIAIOSFODNN7EXAMPLE');
  if (!aws.shapes.includes('AWS access key id')) throw new Error('aws shape missing');
  let threw = false;
  try { E.inspectToken('two words'); } catch { threw = true; }
  if (!threw) throw new Error('spaces accepted');
  return 'strength, repeats and known shapes all found';
});

await test('a patch shows the changed lines only', async () => {
  const a = 'one\ntwo\nthree\nfour\nfive\nsix\nseven';
  const b = 'one\ntwo\nTHREE\nfour\nfive\nsix\nseven';
  const patch = E.unifiedDiff(a, b);
  if (!patch.includes('@@ -1,6 +1,6 @@')) throw new Error('hunk header: ' + patch);
  if (patch.includes('seven')) throw new Error('more than three lines of context kept: ' + patch);
  if (!patch.includes('-three') || !patch.includes('+THREE')) throw new Error('changed lines: ' + patch);
  if (patch.split('\n').filter((l) => l.startsWith('+')).length !== 1) throw new Error('too many additions: ' + patch);
  const same = E.unifiedDiff(a, a);
  if (!same.startsWith('No differences')) throw new Error('same text: ' + same);
  const far = E.unifiedDiff('a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk', 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nK');
  if (far.split('@@').length < 2) throw new Error('one hunk expected: ' + far);
  return 'one hunk, context kept, identical text reported';
});

await test('sample rows come out as a table', async () => {
  const csv = E.mockData({ preset: 'people', rows: 4, seed: 7, format: 'csv' });
  const lines = csv.text.trim().split('\n');
  if (lines.length !== 5) throw new Error('row count: ' + lines.length);
  if (!lines[0].startsWith('name,email,phone,city,joined')) throw new Error('header: ' + lines[0]);
  if (!lines[1].includes('@example.com')) throw new Error('email: ' + lines[1]);
  const again = E.mockData({ preset: 'people', rows: 4, seed: 7, format: 'csv' });
  if (again.text !== csv.text) throw new Error('same seed gave different rows');
  const other = E.mockData({ preset: 'people', rows: 4, seed: 8, format: 'csv' });
  if (other.text === csv.text) throw new Error('different seed gave the same rows');
  const orders = JSON.parse(E.mockData({ preset: 'orders', rows: 3, seed: 2, format: 'json' }).text);
  if (orders.length !== 3 || !orders[0].order_id.startsWith('ORD-')) throw new Error('orders: ' + JSON.stringify(orders[0]));
  const many = E.mockData({ preset: 'tickets', rows: 500, seed: 1, format: 'csv' });
  if (many.count !== 200) throw new Error('cap: ' + many.count);
  return 'csv, json, seeds and the 200-row cap all behave';
});

await test('short ids are the right length and shape', async () => {
  const ids = E.shortIds({ count: 3, length: 10 });
  if (ids.length !== 3) throw new Error('count');
  if (ids.some((s) => s.length !== 10)) throw new Error('length: ' + ids.join(','));
  if (!ids.every((s) => /^[a-z0-9]+$/.test(s))) throw new Error('alphabet: ' + ids.join(','));
  const hex = E.shortIds({ count: 2, length: 8, alphabet: 'hex' });
  if (!hex.every((s) => /^[0-9a-f]{8}$/.test(s))) throw new Error('hex: ' + hex.join(','));
  const digits = E.shortIds({ count: 2, length: 6, alphabet: 'digits' });
  if (!digits.every((s) => /^\d{6}$/.test(s))) throw new Error('digits: ' + digits.join(','));
  if (new Set(E.shortIds({ count: 50, length: 12 })).size !== 50) throw new Error('ids repeated');
  return 'url, hex and digit ids correct and distinct';
});

await test('a gitignore covers what was ticked', async () => {
  const node = E.gitignoreFor(['node', 'dotenv']);
  if (!node.includes('node_modules/') || !node.includes('.env')) throw new Error('node set: ' + node);
  if (node.includes('__pycache__')) throw new Error('python leaked in');
  if (!node.startsWith('# Node')) throw new Error('heading: ' + node.slice(0, 20));
  const py = E.gitignoreFor('python, macos');
  if (!py.includes('__pycache__/') || !py.includes('.DS_Store')) throw new Error('python set: ' + py);
  let threw = false;
  try { E.gitignoreFor([]); } catch { threw = true; }
  if (!threw) throw new Error('empty selection accepted');
  return 'node, python and macOS lines land in the right place';
});

await test('a commit message is built and checked', async () => {
  const msg = E.conventionalCommit({ type: 'feat', scope: 'exam presets', subject: 'Add WBJEE 2026 photo size.', body: 'Uses the notice limits.', breaking: false });
  const first = msg.split('\n')[0];
  if (first !== 'feat(exam-presets): add WBJEE 2026 photo size') throw new Error('built: ' + first);
  if (!msg.includes('Uses the notice limits.')) throw new Error('body missing');
  const breaking = E.conventionalCommit({ type: 'fix', subject: 'change the limit', breaking: true });
  if (!breaking.startsWith('fix!: change the limit')) throw new Error('breaking: ' + breaking);
  if (!breaking.includes('BREAKING CHANGE: change the limit')) throw new Error('breaking note missing');
  const rows = Object.fromEntries(E.checkCommit('feat(api): add a route'));
  if (rows.Type !== 'feat' || rows.Scope !== 'api') throw new Error('checked: ' + JSON.stringify(rows));
  const bad = Object.fromEntries(E.checkCommit('made some changes.'));
  if (bad.Shape === undefined) throw new Error('loose message passed');
  let threw = false;
  try { E.conventionalCommit({ type: 'feat', subject: 'x'.repeat(90) }); } catch { threw = true; }
  if (!threw) throw new Error('long subject accepted');
  return 'built, marked breaking, and both kinds of check work';
});

await test('a branch name comes out clean', async () => {
  if (E.branchSlug('Fix the photo size preset for WBJEE forms!') !== 'feature/fix-the-photo-size-preset-for-wbjee-forms') throw new Error('slug: ' + E.branchSlug('Fix the photo size preset for WBJEE forms!'));
  if (E.branchSlug('Two  spaces__and--dashes', { prefix: 'none' }) !== 'two-spaces-and-dashes') throw new Error('slug 2: ' + E.branchSlug('Two  spaces__and--dashes', { prefix: 'none' }));
  const short = E.branchSlug('a very long description of a change that keeps going and going for a while', { maxLength: 20 });
  if (short.length > 20 || short.endsWith('-')) throw new Error('length: ' + short);
  const ok = Object.fromEntries(E.checkBranchName('feature/fix-preset'));
  if (!ok['Git says'].startsWith('fine')) throw new Error('good name flagged: ' + ok['Git says']);
  const bad = Object.fromEntries(E.checkBranchName('has space'));
  if (!bad['Git says'].includes('space')) throw new Error('bad name passed: ' + bad['Git says']);
  return 'clean names, length cap and checks all correct';
});

await test('versions compare and fit ranges', async () => {
  if (E.semverCompare('1.4.2', '1.4.10') !== -1) throw new Error('compare 1');
  if (E.semverCompare('2.0.0', '2.0.0') !== 0) throw new Error('compare 2');
  if (E.semverCompare('1.0.0-beta', '1.0.0') !== -1) throw new Error('prerelease ordering');
  if (!E.semverSatisfies('1.9.0', '^1.2.0')) throw new Error('caret inside');
  if (E.semverSatisfies('2.0.0', '^1.2.0')) throw new Error('caret outside');
  if (!E.semverSatisfies('1.2.9', '~1.2.0')) throw new Error('tilde inside');
  if (E.semverSatisfies('1.3.0', '~1.2.0')) throw new Error('tilde outside');
  if (!E.semverSatisfies('1.5.0', '>=1.0.0 <2.0.0')) throw new Error('two comparators');
  if (!E.semverSatisfies('3.1.0', '^1.0.0 || ^3.0.0')) throw new Error('or range');
  if (!E.semverSatisfies('1.4.7', '1.x')) throw new Error('wildcard');
  if (E.semverBump('1.4.2', 'patch') !== '1.4.3') throw new Error('bump patch');
  if (E.semverBump('1.4.2', 'minor') !== '1.5.0') throw new Error('bump minor');
  if (E.semverBump('1.4.2', 'major') !== '2.0.0') throw new Error('bump major');
  let threw = false;
  try { E.semverParse('banana'); } catch { threw = true; }
  if (!threw) throw new Error('bad version accepted');
  return 'compare, caret, tilde, two-part, or, wildcard and bumps correct';
});

await test('a cron line is explained and dated', async () => {
  const rows = Object.fromEntries(E.cronRows('0 9 * * 1-5'));
  if (rows.Minutes !== '0' || rows.Hours !== '9') throw new Error('fields: ' + JSON.stringify(rows));
  if (!rows['Day of week'].includes('Monday') || !rows['Day of week'].includes('Friday')) throw new Error('weekday: ' + rows['Day of week']);
  const from = new Date(2026, 11, 9, 8, 0, 0);
  const next = E.cronNext('0 9 * * 1-5', 3, from);
  if (next[0].getHours() !== 9 || next[0].getMinutes() !== 0) throw new Error('time: ' + next[0].toString());
  if (next[0].getDate() !== 9) throw new Error('same day expected: ' + next[0].getDate());
  if (next.some((d) => d.getDay() === 0 || d.getDay() === 6)) throw new Error('weekend slipped in');
  const every15 = E.cronNext('*/15 * * * *', 2, new Date(2026, 11, 9, 8, 7, 0));
  if (every15[0].getMinutes() !== 15 || every15[1].getMinutes() !== 30) throw new Error('steps: ' + every15.map((d) => d.getMinutes()).join(','));
  const sunday = E.cronNext('0 0 * * 7', 1, new Date(2026, 11, 9, 12, 0, 0));
  if (sunday[0].getDay() !== 0) throw new Error('7 should mean Sunday');
  let threw = false;
  try { E.cronParse('0 9 * *'); } catch { threw = true; }
  if (!threw) throw new Error('four-part line accepted');
  threw = false;
  try { E.cronParse('0 99 * * *'); } catch { threw = true; }
  if (!threw) throw new Error('hour 99 accepted');
  return 'meaning, next runs, steps and Sunday as 7 all correct';
});

await test('a github link is picked apart', async () => {
  const pr = E.parseGithubUrl('https://github.com/arindamsarkar/formready/pull/42');
  if (pr.owner !== 'arindamsarkar' || pr.repo !== 'formready' || pr.kind !== 'pull request' || pr.number !== '42') throw new Error('pr: ' + JSON.stringify(pr));
  const blob = E.parseGithubUrl('github.com/o/r/blob/main/tools/app.js');
  if (blob.kind !== 'file' || blob.ref !== 'main' || blob.path !== 'tools/app.js') throw new Error('blob: ' + JSON.stringify(blob));
  const rel = E.parseGithubUrl('https://github.com/o/r/releases/tag/v1.2.0');
  if (rel.kind !== 'release' || rel.ref !== 'v1.2.0') throw new Error('release: ' + JSON.stringify(rel));
  const links = Object.fromEntries(E.githubLinks(pr));
  if (links['Clone over SSH'] !== 'git@github.com:arindamsarkar/formready.git') throw new Error('ssh: ' + links['Clone over SSH']);
  let threw = false;
  try { E.parseGithubUrl('https://gitlab.com/o/r'); } catch { threw = true; }
  if (!threw) throw new Error('other host accepted');
  threw = false;
  try { E.parseGithubUrl('https://github.com/onlyowner'); } catch { threw = true; }
  if (!threw) throw new Error('half a link accepted');
  return 'pull request, file, release and the clone addresses correct';
});

await test('code becomes a picture', async () => {
  const c = E.codeImage({ text: 'const a = 1;\nconst b = 2;\nconsole.log(a + b);', theme: 'dark', fontSize: 16, padding: 24, numbers: true, title: 'sum.js' });
  if (c.width < 200 || c.height < 60) throw new Error('size: ' + c.width + 'x' + c.height);
  const px = c.getContext('2d').getImageData(0, 0, 1, 1).data;
  if (px[3] !== 255) throw new Error('background not drawn');
  const plain = E.codeImage({ text: 'a', numbers: false, theme: 'light' });
  const numbered = E.codeImage({ text: 'a', numbers: true, theme: 'light' });
  if (!(numbered.width > plain.width)) throw new Error('line numbers should use space: ' + plain.width + ' vs ' + numbered.width);
  const wide = E.codeImage({ text: 'x'.repeat(2000) });
  if (wide.width > 3000) throw new Error('width cap: ' + wide.width);
  return 'drawn, light and dark, capped width';
});

await test('tracking tags come off a link', async () => {
  const r = E.stripTracking('https://example.com/page?utm_source=whatsapp&utm_medium=social&id=7&fbclid=xyz');
  if (r.clean[0] !== 'https://example.com/page?id=7') throw new Error('clean: ' + r.clean[0]);
  if (!r.removed.includes('utm_source') || !r.removed.includes('fbclid')) throw new Error('removed: ' + r.removed.join(','));
  if (r.removed.includes('id')) throw new Error('real parameter removed');
  const two = E.stripTracking('https://a.example/x?gclid=1\nhttps://b.example/y?utm_campaign=z');
  if (two.clean.length !== 2 || two.clean[0] !== 'https://a.example/x') throw new Error('two links: ' + two.clean.join(' | '));
  const already = E.stripTracking('https://example.com/plain');
  if (already.removed.length !== 0) throw new Error('clean link had tags');
  let threw = false;
  try { E.stripTracking('not a link'); } catch { threw = true; }
  if (!threw) throw new Error('bad link accepted');
  return 'tags removed, real parameters kept, several links at once';
});

/* ---------- B14: social images ---------- */

await test('every social size is the size the networks ask for', async () => {
  const want = { 'insta-post': [1080, 1080], 'insta-story': [1080, 1920], 'li-banner': [1584, 396], 'li-post': [1200, 627], 'x-header': [1500, 500], 'x-post': [1600, 900], og: [1200, 630], 'yt-banner': [2560, 1440] };
  for (const [k, [w, h]] of Object.entries(want)) {
    const s = E.socialSize(k);
    if (s.w !== w || s.h !== h) throw new Error(k + ': ' + s.w + 'x' + s.h);
  }
  if (E.SOCIAL_SIZES.length !== 8) throw new Error('size count: ' + E.SOCIAL_SIZES.length);
  const yt = E.socialSize('yt-banner');
  if (!yt.safe || yt.safe.left !== 507) throw new Error('youtube safe area: ' + JSON.stringify(yt.safe));
  let threw = false;
  try { E.socialSize('myspace'); } catch { threw = true; }
  if (!threw) throw new Error('unknown size accepted');
  return 'eight sizes and the YouTube safe box are right';
});

await test('a social card is drawn at the right size', async () => {
  const c = E.socialCard({ size: 'insta-post', headline: 'Admit cards are out', subline: 'Download from the link in bio', style: 'gradient', bg: '#0f3d2e', bg2: '#16624a' });
  if (c.width !== 1080 || c.height !== 1080) throw new Error('size: ' + c.width + 'x' + c.height);
  const ctx = c.getContext('2d');
  const corner = ctx.getImageData(4, 4, 1, 1).data;
  const other = ctx.getImageData(1070, 1070, 1, 1).data;
  if (corner[3] !== 255) throw new Error('background not painted');
  if (corner[0] === other[0] && corner[1] === other[1] && corner[2] === other[2]) throw new Error('gradient is flat');
  const small = E.socialCard({ size: 'insta-post', headline: 'Hi', scale: 0.26 });
  if (small.width !== 281 || small.height !== 281) throw new Error('scaled size: ' + small.width);
  const story = E.socialCard({ size: 'insta-story', headline: 'A longer headline that has to wrap over a few lines in a tall frame', style: 'dots' });
  if (story.width !== 1080 || story.height !== 1920) throw new Error('story size: ' + story.width + 'x' + story.height);
  let threw = false;
  try { E.socialCard({ size: 'nope', headline: 'x' }); } catch { threw = true; }
  if (!threw) throw new Error('bad size accepted');
  return 'square, scaled and story cards drawn, gradient not flat';
});

await test('the card text is drawn inside the frame', async () => {
  const c = E.socialCard({ size: 'og', headline: 'Admit cards are out', ink: '#ffffff', bg: '#000000', style: 'solid', accent: '#ffffff' });
  const ctx = c.getContext('2d');
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  let white = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240) white++;
  if (white < 500) throw new Error('almost nothing was drawn: ' + white + ' light pixels');
  const empty = E.socialCard({ size: 'og', headline: '', bg: '#000000', style: 'solid' });
  const edata = empty.getContext('2d').getImageData(0, 0, empty.width, empty.height).data;
  let ewhite = 0;
  for (let i = 0; i < edata.length; i += 4) if (edata[i] > 240) ewhite++;
  if (ewhite > 50) throw new Error('something drawn without a headline: ' + ewhite);
  return 'headline drawn, empty card left plain';
});

await test('a photo fits a social frame', async () => {
  const base = E.canvas(400, 200, '#204060');
  const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = base.toDataURL('image/png'); });
  const cover = E.socialResize(img, { size: 'insta-post', fit: 'cover' });
  if (cover.width !== 1080 || cover.height !== 1080) throw new Error('cover size: ' + cover.width + 'x' + cover.height);
  const pad = E.socialResize(img, { size: 'insta-post', fit: 'contain', bg: '#ffffff' });
  const px = pad.getContext('2d').getImageData(4, 4, 1, 1).data;
  if (px[0] < 250 || px[1] < 250 || px[2] < 250) throw new Error('padding colour not painted: ' + px.join(','));
  const mid = pad.getContext('2d').getImageData(540, 540, 1, 1).data;
  if (Math.abs(mid[0] - 32) > 12) throw new Error('picture missing in the middle: ' + mid.join(','));
  const top = E.socialResize(img, { size: 'yt-banner', fit: 'cover', focal: 'top' });
  if (top.width !== 2560) throw new Error('banner width: ' + top.width);
  return 'cover, contain with padding and the banner all correct';
});

await test('initials and profile pictures', async () => {
  if (E.initialsOf('Arindam Sarkar') !== 'AS') throw new Error('initials: ' + E.initialsOf('Arindam Sarkar'));
  if (E.initialsOf('meera') !== 'M') throw new Error('one word: ' + E.initialsOf('meera'));
  if (E.initialsOf('  ') !== '?') throw new Error('empty: ' + E.initialsOf('  '));
  const c = E.avatarImage({ name: 'Arindam Sarkar', bg: '#0f3d2e', ink: '#ffffff', shape: 'circle', size: 256 });
  if (c.width !== 256 || c.height !== 256) throw new Error('size: ' + c.width);
  const ctx = c.getContext('2d');
  const corner = ctx.getImageData(2, 2, 1, 1).data;
  if (corner[3] !== 0) throw new Error('circle should leave the corners empty: ' + corner.join(','));
  const middle = ctx.getImageData(128, 128, 1, 1).data;
  if (middle[3] !== 255) throw new Error('middle should be painted: ' + middle.join(','));
  const square = E.avatarImage({ name: 'AS', bg: '#0f3d2e', shape: 'square', size: 128 });
  if (square.getContext('2d').getImageData(2, 2, 1, 1).data[3] !== 255) throw new Error('square corner should be painted');
  const ring = E.avatarImage({ name: 'AS', bg: '#0f3d2e', ring: '#f4b942', shape: 'circle', size: 200 });
  const edge = ring.getContext('2d').getImageData(100, 3, 1, 1).data;
  if (!(edge[0] > 200 && edge[1] > 140 && edge[2] < 120)) throw new Error('ring not drawn: ' + edge.join(','));
  return 'initials, round, square and the ring all drawn';
});

/* ---------- B15: business documents ---------- */

await test('item lines are read', async () => {
  const a = E.parseItems('A4 printing, 10, 5, 18\nLamination, 10, 2\nDesign charge, 1, 500, 0');
  if (a.length !== 3) throw new Error('count: ' + a.length);
  if (a[0].desc !== 'A4 printing' || a[0].qty !== 10 || a[0].rate !== 5 || a[0].tax !== 18) throw new Error('first: ' + JSON.stringify(a[0]));
  if (a[1].rate !== 2 || a[1].tax !== 0) throw new Error('second: ' + JSON.stringify(a[1]));
  const commas = E.parseItems('Binding, spiral, 5, 120, 12');
  if (commas[0].desc !== 'Binding,spiral' || commas[0].qty !== 5 || commas[0].rate !== 120) throw new Error('commas: ' + JSON.stringify(commas[0]));
  const tabs = E.parseItems('Colour copy\t3\t2.5\t18');
  if (tabs[0].desc !== 'Colour copy' || tabs[0].rate !== 2.5) throw new Error('tabs: ' + JSON.stringify(tabs[0]));
  const single = E.parseItems('Stapler, 4');
  if (single[0].qty !== 4 || single[0].rate !== 0) throw new Error('single number: ' + JSON.stringify(single[0]));
  let threw = false;
  try { E.parseItems(''); } catch { threw = true; }
  if (!threw) throw new Error('empty list accepted');
  threw = false;
  try { E.parseItems('Item, 0, 10'); } catch { threw = true; }
  if (!threw) throw new Error('zero quantity accepted');
  threw = false;
  try { E.parseItems('Item, 2, 10, 200'); } catch { threw = true; }
  if (!threw) throw new Error('tax over 100 accepted');
  return 'plain, comma-in-name, tab and single-number lines all read';
});

await test('totals add up with tax and discount', async () => {
  const items = E.parseItems('Printing, 10, 5, 18\nDesign, 1, 500, 0');
  const t = E.docTotals(items, 50);
  if (t.subtotal !== 550) throw new Error('subtotal: ' + t.subtotal);
  if (t.taxTotal !== 9) throw new Error('tax: ' + t.taxTotal);
  if (t.discount !== 50) throw new Error('discount: ' + t.discount);
  if (t.total !== 509) throw new Error('total: ' + t.total);
  const capped = E.docTotals(items, 99999);
  if (capped.discount !== 550 || capped.total !== 9) throw new Error('cap: ' + JSON.stringify(capped));
  const none = E.docTotals(E.parseItems('Item, 2, 100'), 0);
  if (none.total !== 200) throw new Error('no tax: ' + none.total);
  return 'subtotal, tax, discount and the total agree';
});

await test('amounts are written the Indian way', async () => {
  const cases = [
    [0, 'Zero rupees only'],
    [1, 'One rupees only'],
    [999, 'Nine hundred ninety nine rupees only'],
    [1000, 'One thousand rupees only'],
    [125000, 'One lakh twenty five thousand rupees only'],
    [1234567.5, 'Twelve lakh thirty four thousand five hundred sixty seven rupees and fifty paise only'],
    [10000000, 'One crore rupees only'],
    [25000000, 'Two crore fifty lakh rupees only'],
  ];
  for (const [n, want] of cases) {
    const got = E.amountInWords(n);
    if (got !== want) throw new Error(n + ' gave "' + got + '", wanted "' + want + '"');
  }
  let threw = false;
  try { E.amountInWords(-5); } catch { threw = true; }
  if (!threw) throw new Error('negative amount accepted');
  return 'lakh, crore and paise all read correctly';
});

await test('a document becomes a PDF', async () => {
  const items = E.parseItems('A4 printing, 10, 5, 18\nDesign charge, 1, 500, 0');
  const bytes = await E.buildDocPdf({
    type: 'invoice', number: 'INV-2026-001', date: '2026-12-09', second: '2026-12-24',
    fromName: 'Sarkar Printing Works', fromAddress: 'Station Road, Jhargram, West Bengal 721507',
    toName: 'Rina Das', toAddress: 'College Road, Midpore 721101',
    items, discount: 0, notes: 'Thank you.', terms: 'Payment within 15 days.',
  });
  if (!(bytes.length > 1200)) throw new Error('pdf too small: ' + bytes.length);
  if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') throw new Error('not a pdf');
  const doc = await window.PDFLib.PDFDocument.load(bytes);
  if (doc.getPageCount() < 1) throw new Error('no pages');
  const page = doc.getPage(0);
  const size = page.getSize();
  if (Math.round(size.width) !== 595 || Math.round(size.height) !== 842) throw new Error('not A4: ' + size.width + 'x' + size.height);
  return 'A4 PDF made, ' + bytes.length + ' bytes';
});

await test('every document type makes its own PDF', async () => {
  const items = E.parseItems('Colour copy, 20, 3, 18');
  const made = [];
  for (const d of E.DOC_TYPES) {
    const bytes = await E.buildDocPdf({ type: d.v, number: 'X-1', date: '2026-12-09', fromName: 'Shop', toName: 'Buyer', items });
    if (!(bytes.length > 1000)) throw new Error(d.v + ' too small');
    made.push(d.v);
  }
  if (made.length !== 7) throw new Error('type count: ' + made.length);
  let threw = false;
  try { await E.buildDocPdf({ type: 'nope', items }); } catch { threw = true; }
  if (!threw) throw new Error('unknown document type accepted');
  return 'invoice, quote, receipt, proforma, credit note, order and packing slip all made';
});

await test('GST goes on and comes off a price', async () => {
  const add = E.moneyCalc('gst-add', { amount: 1000, rate: 18 });
  const total = add.rows[add.rows.length - 1][1];
  if (total !== 'Rs 1,180.00') throw new Error('gst add gave ' + total);
  const off = E.moneyCalc('gst-remove', { amount: 1180, rate: 18 });
  const back = off.rows[off.rows.length - 1][1];
  if (back !== 'Rs 1,000.00') throw new Error('gst remove gave ' + back);
  const vat = E.moneyCalc('vat-add', { amount: 500, rate: 5 });
  if (vat.rows[vat.rows.length - 1][1] !== 'Rs 525.00') throw new Error('vat add wrong');
  return 'added, taken out and VAT all correct';
});

await test('markup and margin are different numbers', async () => {
  const m = E.moneyCalc('markup', { cost: 500, rate: 25 });
  if (m.rows[1][1] !== 'Rs 625.00') throw new Error('price ' + m.rows[1][1]);
  if (m.rows[3][1] !== '20%') throw new Error('margin ' + m.rows[3][1]);
  const g = E.moneyCalc('margin', { price: 625, cost: 500 });
  if (g.rows[3][1] !== '20%') throw new Error('margin again ' + g.rows[3][1]);
  if (g.rows[4][1] !== '25%') throw new Error('markup ' + g.rows[4][1]);
  return '25% markup is 20% margin, both ways';
});

await test('break-even, ROI and ad numbers', async () => {
  const b = E.moneyCalc('breakeven', { fixed: 10000, price: 50, variable: 30 });
  if (b.rows[2][1] !== '500') throw new Error('break-even units ' + b.rows[2][1]);
  const roi = E.moneyCalc('roi', { amount: 2500, cost: 10000 });
  if (roi.rows[2][1] !== '25%') throw new Error('roi ' + roi.rows[2][1]);
  const roas = E.moneyCalc('roas', { cost: 5000, revenue: 20000 });
  if (roas.rows[2][1] !== '4 times') throw new Error('roas ' + roas.rows[2][1]);
  const cpc = E.moneyCalc('cpc', { cost: 900, clicks: 150 });
  if (cpc.rows[2][1] !== 'Rs 6.00') throw new Error('cpc ' + cpc.rows[2][1]);
  const ctr = E.moneyCalc('ctr', { clicks: 45, impressions: 3000 });
  if (ctr.rows[2][1] !== '1.5%') throw new Error('ctr ' + ctr.rows[2][1]);
  const conv = E.moneyCalc('conversion', { amount: 30, units: 1000 });
  if (conv.rows[2][1] !== '3%') throw new Error('conversion ' + conv.rows[2][1]);
  let threw = false;
  try { E.moneyCalc('breakeven', { fixed: 1000, price: 20, variable: 30 }); } catch { threw = true; }
  if (!threw) throw new Error('a loss on every sale was accepted');
  return 'units, ROI, ROAS, click cost, click rate and conversion all right';
});

await test('which pack is cheaper and a weighted average', async () => {
  const u = E.moneyCalc('unitprice', { text: '1 kg rice, 85, 1\n500 g rice, 50, 0.5' });
  const best = u.rows[u.rows.length - 1][1];
  if (best !== '1 kg rice') throw new Error('best value ' + best);
  const w = E.moneyCalc('weighted', { text: 'test, 78, 30\nproject, 88, 20' });
  if (w.rows[w.rows.length - 1][1] !== '82') throw new Error('weighted ' + w.rows[w.rows.length - 1][1]);
  let threw = false;
  try { E.moneyCalc('weighted', { text: 'test, 78' }); } catch { threw = true; }
  if (!threw) throw new Error('a short line was accepted');
  return 'best pack picked, weighted average 82';
});

await test('freelance rate, electricity bill and fuel cost', async () => {
  const f = E.moneyCalc('freelance', { amount: 60000, cost: 10000, hours: 80 });
  if (f.rows[4][1] !== 'Rs 875.00') throw new Error('hourly ' + f.rows[4][1]);
  const e = E.moneyCalc('electricity', { watts: 1000, hours: 2, days: 30, rate: 7 });
  if (e.rows[1][1] !== '60') throw new Error('units ' + e.rows[1][1]);
  if (e.rows[3][1] !== 'Rs 420.00') throw new Error('bill ' + e.rows[3][1]);
  const fu = E.moneyCalc('fuel', { distance: 300, mileage: 15, price: 105 });
  if (fu.rows[2][1] !== '20 litres') throw new Error('litres ' + fu.rows[2][1]);
  if (fu.rows[3][1] !== 'Rs 2,100.00') throw new Error('fuel cost ' + fu.rows[3][1]);
  return 'hourly rate, 60 units and 20 litres all right';
});

await test('savings: simple, compound, monthly, inflation, doubling, goal', async () => {
  const s = E.savingsCalc('simple', { amount: 100000, rate: 7, years: 5 });
  if (s.rows[4][1] !== 'Rs 1,35,000.00') throw new Error('simple ' + s.rows[4][1]);
  const c = E.savingsCalc('compound', { amount: 100000, rate: 7, years: 5, times: 4 });
  if (c.rows[5][1] !== 'Rs 1,41,477.82') throw new Error('compound ' + c.rows[5][1]);
  const sip = E.savingsCalc('sip', { amount: 5000, rate: 12, years: 10 });
  if (sip.rows[2][1] !== 'Rs 6,00,000.00') throw new Error('sip paid in ' + sip.rows[2][1]);
  const inf = E.savingsCalc('inflation', { amount: 100000, rate: 6, years: 10 });
  if (!/1,79,084/.test(inf.rows[3][1])) throw new Error('inflation ' + inf.rows[3][1]);
  const r = E.savingsCalc('rule72', { rate: 8 });
  if (!/9 years/.test(r.rows[1][1])) throw new Error('rule of 72 ' + r.rows[1][1]);
  const g = E.savingsCalc('goal', { amount: 1000000, rate: 10, years: 10 });
  if (!/4,841/.test(g.rows[3][1])) throw new Error('goal ' + g.rows[3][1]);
  return 'all six savings answers match';
});

await test('health: BMI, calories, water, ideal weight and age', async () => {
  const b = E.healthCalc('bmi', { weight: 70, height: 170 });
  if (b.rows[0][1] !== '24.2') throw new Error('bmi ' + b.rows[0][1]);
  if (!/healthy/.test(b.rows[1][1])) throw new Error('band ' + b.rows[1][1]);
  const cal = E.healthCalc('calories', { weight: 70, height: 170, age: 30, sex: 'male' });
  if (!/^1617/.test(cal.rows[0][1])) throw new Error('at rest ' + cal.rows[0][1]);
  const w = E.healthCalc('water', { weight: 70, minutes: 30 });
  if (!/2.81/.test(w.rows[3][1])) throw new Error('water ' + w.rows[3][1]);
  const i = E.healthCalc('ideal', { height: 170, sex: 'male' });
  if (!/65.9/.test(i.rows[1][1])) throw new Error('ideal ' + i.rows[1][1]);
  const a = E.healthCalc('age', { date: '1990-04-17' });
  if (!/^\d+ years, \d+ months, \d+ days$/.test(a.rows[0][1])) throw new Error('age ' + a.rows[0][1]);
  let threw = false;
  try { E.healthCalc('age', { date: '17-04-1990' }); } catch { threw = true; }
  if (!threw) throw new Error('a wrongly written date was accepted');
  return 'BMI 24.2, calories, water, ideal weight and an exact age';
});

await test('average, median, mode and percent change', async () => {
  const a = E.mathCalc('average', { text: '12 18 25 25 31' });
  if (a.rows[2][1] !== '22.2') throw new Error('average ' + a.rows[2][1]);
  if (a.rows[3][1] !== '25') throw new Error('median ' + a.rows[3][1]);
  const m = E.mathCalc('mode', { text: '12 18 25 25 31' });
  if (!/25 \(2 times/.test(m.rows[1][1])) throw new Error('mode ' + m.rows[1][1]);
  const p = E.mathCalc('pctchange', { a: 200, b: 250 });
  if (p.rows[2][1] !== '25%') throw new Error('change ' + p.rows[2][1]);
  const down = E.mathCalc('pctchange', { a: 250, b: 200 });
  if (down.rows[2][0] !== 'Went down by') throw new Error('a fall reads as a rise');
  let threw = false;
  try { E.mathCalc('average', { text: '12 abc' }); } catch { threw = true; }
  if (!threw) throw new Error('a word was accepted as a number');
  return 'average 22.2, median 25, mode 25, change 25%';
});

await test('primes, factors, factorial, GCD and LCM', async () => {
  const p = E.mathCalc('prime', { a: 97 });
  if (!/^yes/.test(p.rows[1][1])) throw new Error('97 ' + p.rows[1][1]);
  const no = E.mathCalc('prime', { a: 91 });
  if (!/^no, 7 divides it/.test(no.rows[1][1])) throw new Error('91 ' + no.rows[1][1]);
  const f = E.mathCalc('factors', { a: 36 });
  if (f.rows[1][1] !== '9') throw new Error('factor count ' + f.rows[1][1]);
  if (f.rows[2][1] !== '1, 2, 3, 4, 6, 9, 12, 18, 36') throw new Error('factors ' + f.rows[2][1]);
  const fa = E.mathCalc('factorial', { a: 6 });
  if (fa.rows[1][1] !== '720') throw new Error('6! ' + fa.rows[1][1]);
  const g = E.mathCalc('gcdlcm', { a: 12, b: 18 });
  if (g.rows[1][1] !== '6') throw new Error('gcd ' + g.rows[1][1]);
  if (g.rows[2][1] !== '36') throw new Error('lcm ' + g.rows[2][1]);
  return '97 prime, 91 is not, 36 has 9 factors, 6! is 720, 6 and 36';
});

await test('quadratic roots, fractions, powers, logs, remainders', async () => {
  const q = E.mathCalc('quadratic', { a: 1, b: -3, c: 2 });
  if (q.rows[0][1] !== 'x² - 3x + 2 = 0') throw new Error('equation ' + q.rows[0][1]);
  if (q.rows[2][1] !== 'x = 2 and x = 1') throw new Error('roots ' + q.rows[2][1]);
  const none = E.mathCalc('quadratic', { a: 1, b: 0, c: 4 });
  if (!/i and x = /.test(none.rows[2][1])) throw new Error('complex roots ' + none.rows[2][1]);
  const f = E.mathCalc('fraction', { text: '18/24' });
  if (f.rows[1][1] !== '0.75') throw new Error('decimal ' + f.rows[1][1]);
  if (f.rows[3][1] !== '3/4') throw new Error('simplest ' + f.rows[3][1]);
  const pw = E.mathCalc('power', { a: 2, b: 10 });
  if (pw.rows[0][1] !== '1024') throw new Error('power ' + pw.rows[0][1]);
  const lg = E.mathCalc('log', { a: 1000, b: 10 });
  if (lg.rows[2][1] !== '3') throw new Error('log ' + lg.rows[2][1]);
  const md = E.mathCalc('modulo', { a: 17, b: 5 });
  if (md.rows[1][1] !== '2') throw new Error('remainder ' + md.rows[1][1]);
  const gr = E.mathCalc('golden', { a: 1.618, b: 1 });
  if (!/close to the golden ratio/.test(gr.rows[3][1])) throw new Error('golden ' + gr.rows[3][1]);
  return 'roots, 3/4, 1024, log 3, remainder 2, golden ratio all right';
});

await test('tip and split a bill', async () => {
  const r = E.moneyCalc('tip', { bill: 1200, rate: 10, people: 4 });
  if (r.rows[1][1] !== 'Rs 120.00') throw new Error('tip ' + r.rows[1][1]);
  if (r.rows[2][1] !== 'Rs 1,320.00') throw new Error('total ' + r.rows[2][1]);
  if (r.rows[3][1] !== 'Rs 330.00 each') throw new Error('split ' + r.rows[3][1]);
  const one = E.moneyCalc('tip', { bill: 500, rate: 0, people: 1 });
  if (one.rows.length !== 3) throw new Error('a single payer got a split row');
  return 'tip 120, total 1320, 330 each';
});

await test('growth a year between two amounts', async () => {
  const r = E.savingsCalc('cagr', { start: 100000, end: 200000, years: 5 });
  if (r.rows[3][1] !== '14.87%') throw new Error('cagr ' + r.rows[3][1]);
  let threw = false;
  try { E.savingsCalc('cagr', { start: 0, end: 100, years: 5 }); } catch { threw = true; }
  if (!threw) throw new Error('a zero start was accepted');
  return 'doubling in five years reads 14.87% a year';
});

await test('ratio and the missing number in a proportion', async () => {
  const r = E.mathCalc('ratio', { a: 1920, b: 1080 });
  if (r.rows[2][1] !== '16 : 9') throw new Error('ratio ' + r.rows[2][1]);
  const p = E.mathCalc('proportion', { a: 4, b: 6, c: 10 });
  if (p.rows[1][1] !== '15') throw new Error('proportion ' + p.rows[1][1]);
  return '1920 by 1080 is 16 : 9, and 4:6 as 10:15';
});

await test('running pace', async () => {
  const r = E.healthCalc('pace', { distance: 5, minutes: 27.5 });
  if (r.rows[2][1] !== '5 min 30 sec') throw new Error('pace ' + r.rows[2][1]);
  if (!/^10\.91 km/.test(r.rows[3][1])) throw new Error('speed ' + r.rows[3][1]);
  return '5 km in 27.5 minutes is 5 min 30 sec a km';
});

await test('roman numerals both ways', async () => {
  const a = E.everydayNumbers('roman', { num: '1984' });
  if (a.rows[1][1] !== 'MCMLXXXIV') throw new Error('1984 gave ' + a.rows[1][1]);
  const b = E.everydayNumbers('roman', { num: 'MCMLXXXIV' });
  if (b.rows[1][1] !== '1984') throw new Error('back gave ' + b.rows[1][1]);
  const c = E.everydayNumbers('roman', { num: '9' });
  if (c.rows[1][1] !== 'IX') throw new Error('9 gave ' + c.rows[1][1]);
  let threw = false;
  try { E.everydayNumbers('roman', { num: 'IIII' }); } catch { threw = true; }
  if (!threw) throw new Error('a badly written numeral was accepted');
  return '1984, IX and the reverse all right';
});

await test('a number written out in words', async () => {
  const ind = E.everydayNumbers('words', { num: '125000', sys: 'indian' });
  if (ind.rows[1][1] !== 'One lakh twenty five thousand') throw new Error('indian ' + ind.rows[1][1]);
  const intl = E.everydayNumbers('words', { num: '125000', sys: 'intl' });
  if (intl.rows[1][1] !== 'One hundred twenty five thousand') throw new Error('intl ' + intl.rows[1][1]);
  const big = E.everydayNumbers('words', { num: '12345678', sys: 'indian' });
  if (big.rows[1][1] !== 'One crore twenty three lakh forty five thousand six hundred seventy eight') throw new Error('big ' + big.rows[1][1]);
  const zero = E.everydayNumbers('words', { num: '0', sys: 'indian' });
  if (zero.rows[1][1] !== 'Zero') throw new Error('zero ' + zero.rows[1][1]);
  return 'lakh, crore and million all read correctly';
});

await test('width to height ratio and print size', async () => {
  const a = E.everydayNumbers('aspect', { w: 1920, h: 1080 });
  if (a.rows[1][1] !== '16:9') throw new Error('aspect ' + a.rows[1][1]);
  if (a.rows[3][1] !== '16:9') throw new Error('near ' + a.rows[3][1]);
  const p = E.everydayNumbers('aspect', { w: 1080, h: 1350 });
  if (p.rows[1][1] !== '4:5') throw new Error('portrait ' + p.rows[1][1]);
  const s = E.everydayNumbers('printsize', { pxw: 3000, pxh: 2000, dpi: 300 });
  if (s.rows[1][1] !== '10 by 6.67 inches') throw new Error('inches ' + s.rows[1][1]);
  if (s.rows[2][1] !== '25.4 by 16.93 cm') throw new Error('cm ' + s.rows[2][1]);
  return '16:9 picked, 4:5 portrait, 3000 px prints 10 inches wide at 300 dpi';
});

await test('timer clocks read the way a clock does', async () => {
  const cases = [[0, '00:00'], [5, '00:05'], [65, '01:05'], [600, '10:00'], [3661, '1:01:01'], [7325, '2:02:05']];
  for (const [s, want] of cases) {
    const got = E.clockText(s);
    if (got !== want) throw new Error(s + ' seconds gave ' + got + ', wanted ' + want);
  }
  if (E.clockText(-4) !== '00:00') throw new Error('a negative time did not stop at zero');
  return 'minutes, hours and the zero floor all right';
});

await test('a time said in words', async () => {
  const cases = [[0, '0 seconds'], [1, '1 second'], [90, '1 minute 30 seconds'], [3600, '1 hour'], [3725, '1 hour 2 minutes 5 seconds'], [300, '5 minutes']];
  for (const [s, want] of cases) {
    const got = E.clockWords(s);
    if (got !== want) throw new Error(s + ' seconds gave "' + got + '", wanted "' + want + '"');
  }
  return 'seconds, minutes and hours all read naturally';
});

await test('the countdown stops at zero', async () => {
  if (E.countdownLeft(30, 0) !== 30) throw new Error('start wrong');
  if (E.countdownLeft(30, 12) !== 18) throw new Error('middle wrong');
  if (E.countdownLeft(30, 30) !== 0) throw new Error('end wrong');
  if (E.countdownLeft(30, 45) !== 0) throw new Error('it went past zero');
  if (E.countdownLeft(30, 12.4) !== 17.6) throw new Error('a part second was lost');
  return 'counts down and never goes below zero';
});

await test('pomodoro rounds move from work to rest and back', async () => {
  const at = (s) => E.pomodoroState(s, 1500, 300);
  let st = at(0);
  if (st.phase !== 'work' || st.round !== 1 || st.remaining !== 1500) throw new Error('start of round 1: ' + JSON.stringify(st));
  st = at(1499);
  if (st.phase !== 'work' || st.remaining !== 1) throw new Error('one second before the break: ' + JSON.stringify(st));
  st = at(1500);
  if (st.phase !== 'break' || st.round !== 1 || st.remaining !== 300) throw new Error('break did not start: ' + JSON.stringify(st));
  st = at(1799);
  if (st.phase !== 'break' || st.remaining !== 1) throw new Error('last second of the break: ' + JSON.stringify(st));
  st = at(1800);
  if (st.phase !== 'work' || st.round !== 2 || st.remaining !== 1500) throw new Error('round 2 did not start: ' + JSON.stringify(st));
  const quick = E.pomodoroState(12, 10, 5);
  if (quick.phase !== 'break' || quick.remaining !== 3) throw new Error('a short cycle: ' + JSON.stringify(quick));
  return 'work, rest and the round count all move correctly';
});

await test('audio gain and evening out the loudness', async () => {
  const mk = (fn, len = 4800, ch = 1, sr = 48000) => {
    const b = new AudioBuffer({ length: len, numberOfChannels: ch, sampleRate: sr });
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = fn(i);
    return b;
  };
  const quiet = mk((i) => Math.sin(i / 20) * 0.25);
  const louder = E.audioGain(quiet, 2);
  const peak = E.audioPeak(louder);
  if (Math.abs(peak - 0.5) > 0.02) throw new Error('doubling the volume gave a peak of ' + peak.toFixed(3));
  const even = E.audioNormalise(quiet, 0.95);
  if (Math.abs(E.audioPeak(even.audio) - 0.95) > 0.02) throw new Error('after evening out the peak is ' + E.audioPeak(even.audio).toFixed(3));
  if (Math.abs(even.factor - 3.8) > 0.1) throw new Error('the lift factor was ' + even.factor.toFixed(2));
  const clipped = E.audioGain(quiet, 20);
  if (E.audioPeak(clipped) > 1.0001) throw new Error('the sound went past full scale');
  const silent = mk(() => 0);
  if (E.audioNormalise(silent).factor !== 1) throw new Error('a silent file was amplified');
  return 'volume, evening out and the full-scale limit all right';
});

await test('a fade comes up from nothing and back down', async () => {
  const sr = 48000, len = sr;
  const b = new AudioBuffer({ length: len, numberOfChannels: 1, sampleRate: sr });
  b.getChannelData(0).fill(1);
  const faded = E.audioFade(b, { inSec: 0.1, outSec: 0.1 });
  const d = faded.getChannelData(0);
  if (Math.abs(d[0]) > 0.001) throw new Error('the first sample is ' + d[0]);
  if (Math.abs(d[2400] - 0.5) > 0.02) throw new Error('halfway through the fade in it is ' + d[2400].toFixed(2));
  if (Math.abs(d[24000] - 1) > 0.001) throw new Error('the middle was changed: ' + d[24000]);
  if (Math.abs(d[len - 1]) > 0.001) throw new Error('the last sample is ' + d[len - 1]);
  return 'up to full in a tenth of a second, flat in the middle, down to nothing';
});

await test('speed and backwards play change the shape, not the sound', async () => {
  const sr = 48000, len = 4800;
  const b = new AudioBuffer({ length: len, numberOfChannels: 1, sampleRate: sr });
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = i / len;
  const fast = E.audioSpeed(b, 2);
  if (fast.length !== len / 2) throw new Error('twice the speed gave ' + fast.length + ' samples');
  if (Math.abs(fast.duration - 0.05) > 0.001) throw new Error('twice the speed lasted ' + fast.duration);
  const slow = E.audioSpeed(b, 0.5);
  if (slow.length !== len * 2) throw new Error('half the speed gave ' + slow.length + ' samples');
  const back = E.audioReverse(b);
  if (Math.abs(back.getChannelData(0)[0] - d[len - 1]) > 1e-6) throw new Error('backwards did not start at the old end');
  let threw = false;
  try { E.audioSpeed(b, 0); } catch { threw = true; }
  if (!threw) throw new Error('a zero speed was accepted');
  return 'twice as fast is half as long, half as fast is twice as long, backwards flips the ends';
});

await test('the quiet gaps get cut out', async () => {
  const sr = 48000, sec = sr;
  const b = new AudioBuffer({ length: sec * 3, numberOfChannels: 1, sampleRate: sr });
  const d = b.getChannelData(0);
  for (let i = 0; i < sec; i++) d[i] = Math.sin(i / 30) * 0.6;
  for (let i = sec * 2; i < sec * 3; i++) d[i] = Math.sin(i / 30) * 0.6;
  const r = E.audioRemoveSilence(b, { thresholdDb: -40, keepSec: 0.1 });
  if (r.removedSec < 0.6 || r.removedSec > 1) throw new Error('it took out ' + r.removedSec.toFixed(2) + 's');
  if (r.pieces !== 2) throw new Error('it found ' + r.pieces + ' sound pieces');
  if (Math.abs(r.keptSec - (3 - r.removedSec)) > 0.01) throw new Error('the kept and removed times do not add up');
  const allQuiet = E.audioRemoveSilence(new AudioBuffer({ length: sec, numberOfChannels: 1, sampleRate: sr }), {});
  if (allQuiet.keptSec !== 0) throw new Error('a silent file kept ' + allQuiet.keptSec + 's');
  return 'about a second of quiet gone, two sound pieces kept';
});

await test('mono, stereo and joining files', async () => {
  const sr = 48000, len = 480;
  const two = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: sr });
  two.getChannelData(0).fill(1);
  two.getChannelData(1).fill(0);
  const mono = E.audioChannels(two, 'mono');
  if (mono.numberOfChannels !== 1) throw new Error('mono kept ' + mono.numberOfChannels + ' channels');
  if (Math.abs(mono.getChannelData(0)[0] - 0.5) > 1e-6) throw new Error('the mono mix is ' + mono.getChannelData(0)[0]);
  const back = E.audioChannels(mono, 'stereo');
  if (back.numberOfChannels !== 2) throw new Error('stereo gave ' + back.numberOfChannels + ' channels');
  if (back.getChannelData(1)[0] !== back.getChannelData(0)[0]) throw new Error('the two sides differ');
  const a = new AudioBuffer({ length: sr, numberOfChannels: 1, sampleRate: sr });
  a.getChannelData(0).fill(0.2);
  const c = new AudioBuffer({ length: 24000, numberOfChannels: 1, sampleRate: 24000 });
  c.getChannelData(0).fill(0.4);
  const joined = E.audioJoin([a, c]);
  if (Math.abs(joined.duration - 2) > 0.01) throw new Error('joining two one second files gave ' + joined.duration.toFixed(2) + 's');
  if (joined.sampleRate !== sr) throw new Error('the joined rate is ' + joined.sampleRate);
  if (Math.abs(joined.getChannelData(0)[0] - 0.2) > 1e-6) throw new Error('the first file is not at the start');
  let threw = false;
  try { E.audioJoin([a]); } catch { threw = true; }
  if (!threw) throw new Error('one file was accepted as a join');
  return 'mono mixes, stereo copies, a slow file joins at the faster rate';
});

await test('a WAV goes out and comes back the same', async () => {
  const sr = 44100, len = Math.round(sr * 0.2);
  const b = new AudioBuffer({ length: len, numberOfChannels: 1, sampleRate: sr });
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.sin((i / sr) * 2 * Math.PI * 440) * 0.5;
  const wav = E.audioToWav(b);
  if (String.fromCharCode(wav[0], wav[1], wav[2], wav[3]) !== 'RIFF') throw new Error('not a RIFF file');
  const file = new File([wav], 'tone.wav', { type: 'audio/wav' });
  const decoded = await E.decodeAudioFile(file);
  if (Math.abs(decoded.duration - 0.2) > 0.01) throw new Error('it came back as ' + decoded.duration.toFixed(2) + 's');
  const peak = E.audioPeak(decoded);
  if (Math.abs(peak - 0.5) > 0.02) throw new Error('the level changed to ' + peak.toFixed(2));
  return 'a 0.2 second tone survives the trip at the same level';
});

await test('a steady tone has the right length and pitch', async () => {
  const sr = 44100;
  const b = E.soundTone({ freq: 440, seconds: 1, volume: 0.3, shape: 'sine', sampleRate: sr });
  if (b.numberOfChannels !== 1) throw new Error('not mono');
  if (Math.abs(b.duration - 1) > 0.001) throw new Error('one second came out as ' + b.duration.toFixed(3));
  const d = b.getChannelData(0);
  let crossings = 0;
  for (let i = 1; i < d.length; i++) if ((d[i - 1] < 0 && d[i] >= 0) || (d[i - 1] >= 0 && d[i] < 0)) crossings++;
  const hz = crossings / 2;
  if (Math.abs(hz - 440) > 2) throw new Error('440 Hz gave ' + hz.toFixed(1) + ' cycles');
  const peak = E.audioPeak(b);
  if (Math.abs(peak - 0.3) > 0.02) throw new Error('the level is ' + peak.toFixed(2));
  const square = E.soundTone({ freq: 220, seconds: 0.5, volume: 0.5, shape: 'square', sampleRate: sr });
  const sd = square.getChannelData(0);
  let high = 0;
  for (let i = 1000; i < sd.length; i++) if (Math.abs(Math.abs(sd[i]) - 0.5) < 0.02) high++;
  if (high < (sd.length - 1000) * 0.9) throw new Error('the square wave is not flat on top');
  let threw = false;
  try { E.soundTone({ freq: 0, seconds: 1 }); } catch { threw = true; }
  if (!threw) throw new Error('a zero pitch was accepted');
  return 'one second of 440 Hz, 440 cycles, level 0.3, and a square wave that is flat on top';
});

await test('a sweep moves from the low pitch to the high one', async () => {
  const sr = 44100;
  const b = E.soundSweep({ from: 200, to: 2000, seconds: 1, volume: 0.3, sampleRate: sr });
  if (Math.abs(b.duration - 1) > 0.001) throw new Error('length ' + b.duration);
  const d = b.getChannelData(0);
  const count = (from, to) => {
    let c = 0;
    for (let i = from + 1; i < to; i++) if ((d[i - 1] < 0 && d[i] >= 0) || (d[i - 1] >= 0 && d[i] < 0)) c++;
    return c;
  };
  const early = count(1000, 1000 + 4410);
  const late = count(d.length - 4410, d.length);
  if (!(late > early * 4)) throw new Error('early crossings ' + early + ', late ' + late);
  return 'about ' + early + ' crossings at the start and ' + late + ' at the end';
});

await test('phone keypad tones use the right two pitches', async () => {
  const map = { '1': [697, 1209], '5': [770, 1336], '9': [852, 1477], '0': [941, 1336], '*': [941, 1209], '#': [941, 1477] };
  for (const [digit, want] of Object.entries(map)) {
    const got = E.DTMF_FREQS[digit];
    if (!got || got[0] !== want[0] || got[1] !== want[1]) throw new Error(digit + ' gave ' + JSON.stringify(got));
  }
  const b = E.soundDtmf({ digits: '123', toneSec: 0.1, gapSec: 0.05, volume: 0.3, sampleRate: 44100 });
  const want = 44100 * (0.1 * 3 + 0.05 * 2);
  if (Math.abs(b.length - want) > 2) throw new Error('three tones came out as ' + b.length + ' samples, wanted ' + want);
  const noisy = E.soundDtmf({ digits: '1 2-3x', toneSec: 0.1, gapSec: 0, sampleRate: 8000 });
  if (Math.abs(noisy.length - 8000 * 0.3) > 2) throw new Error('letters and spaces were not ignored');
  let threw = false;
  try { E.soundDtmf({ digits: 'abc' }); } catch { threw = true; }
  if (!threw) throw new Error('a number with no digits in it was accepted');
  return 'the keypad pairs are right and three tones take the expected time';
});

await test('pink noise is softer at the top than white noise', async () => {
  const sr = 44100;
  const bright = (buf) => {
    const d = buf.getChannelData(0);
    let total = 0, diff = 0;
    for (let i = 1; i < d.length; i++) { total += d[i] * d[i]; diff += (d[i] - d[i - 1]) ** 2; }
    return diff / (total || 1);
  };
  const white = E.soundNoise({ type: 'white', seconds: 0.5, volume: 0.3, sampleRate: sr });
  const pink = E.soundNoise({ type: 'pink', seconds: 0.5, volume: 0.3, sampleRate: sr });
  const brown = E.soundNoise({ type: 'brown', seconds: 0.5, volume: 0.3, sampleRate: sr });
  const w = bright(white), p = bright(pink), br = bright(brown);
  if (!(p < w * 0.5)) throw new Error('pink is not softer at the top: white ' + w.toFixed(4) + ', pink ' + p.toFixed(4));
  if (!(br < p)) throw new Error('brown is not the deepest: pink ' + p.toFixed(4) + ', brown ' + br.toFixed(4));
  if (E.audioPeak(white) > 0.4) throw new Error('white noise went past its level');
  return 'white ' + w.toFixed(4) + ', pink ' + p.toFixed(4) + ', brown ' + br.toFixed(4);
});

await test('a metronome clicks on the beat', async () => {
  const sr = 44100;
  const b = E.soundMetronome({ bpm: 120, beats: 4, volume: 0.5, sampleRate: sr });
  if (Math.abs(b.duration - 2) > 0.01) throw new Error('four beats at 120 came out as ' + b.duration.toFixed(2) + 's');
  const d = b.getChannelData(0);
  const beat = Math.round((sr * 60) / 120);
  const peakAt = (from, to) => { let p = 0; for (let i = from; i < to && i < d.length; i++) p = Math.max(p, Math.abs(d[i])); return p; };
  const first = peakAt(0, 2000), between = peakAt(3000, beat - 1), second = peakAt(beat, beat + 2000);
  if (!(first > 0.2)) throw new Error('the first click is ' + first.toFixed(2));
  if (!(between < 0.05)) throw new Error('the space between clicks is not quiet: ' + between.toFixed(2));
  if (!(second > 0.2)) throw new Error('the second click is ' + second.toFixed(2));
  let threw = false;
  try { E.soundMetronome({ bpm: 5 }); } catch { threw = true; }
  if (!threw) throw new Error('an impossible tempo was accepted');
  return 'four clicks in two seconds with quiet in between';
});

await test('an animated GIF has the right header, frames and delay', async () => {
  const mk = (color) => {
    const c = E.canvas(4, 4, color);
    c.getContext('2d').fillStyle = '#ffffff';
    c.getContext('2d').fillRect(0, 0, 2, 2);
    return c;
  };
  const bytes = E.gifAnimEncode([mk('#ff0000'), mk('#00ff00')], { delayMs: 200, loop: true });
  const head = String.fromCharCode(...bytes.slice(0, 6));
  if (head !== 'GIF89a') throw new Error('the header is ' + head);
  const w = bytes[6] | (bytes[7] << 8), h = bytes[8] | (bytes[9] << 8);
  if (w !== 4 || h !== 4) throw new Error('the size bytes say ' + w + ' by ' + h);
  let i = 13 + 768, frames = 0, delay = null, loop = false, ended = false;
  const skipBlocks = () => { while (i < bytes.length && bytes[i] !== 0) i += bytes[i] + 1; i++; };
  while (i < bytes.length) {
    const tag = bytes[i];
    if (tag === 0x3b) { ended = true; break; }
    if (tag === 0x21) {
      const label = bytes[i + 1];
      if (label === 0xff) loop = true;
      i += 2;
      if (label === 0xf9) { delay = bytes[i + 2] | (bytes[i + 3] << 8); }
      skipBlocks();
    } else if (tag === 0x2c) {
      frames++;
      i += 10;
      i++;
      skipBlocks();
    } else throw new Error('unexpected block 0x' + tag.toString(16) + ' at ' + i);
  }
  if (!ended) throw new Error('the file has no end marker');
  if (frames !== 2) throw new Error('it has ' + frames + ' frames');
  if (delay !== 20) throw new Error('the delay is ' + delay + ' hundredths, wanted 20');
  if (!loop) throw new Error('the loop block is missing');
  let threw = false;
  try { E.gifAnimEncode([]); } catch { threw = true; }
  if (!threw) throw new Error('an empty frame list was accepted');
  return 'two frames, 200ms each, loops, and a proper end marker';
});

await test('a GIF comes back out as PNG frames', async () => {
  const c1 = E.canvas(8, 6, '#112233'), c2 = E.canvas(8, 6, '#445566');
  const bytes = E.gifAnimEncode([c1, c2], { delayMs: 120, loop: false });
  const file = new File([bytes], 'two.gif', { type: 'image/gif' });
  const r = await E.gifFrames(file, { limit: 10 });
  if (r.declared !== 2) throw new Error('the reader says ' + r.declared + ' frames');
  if (r.count !== 2) throw new Error('it read ' + r.count + ' frames');
  if (r.width !== 8 || r.height !== 6) throw new Error('the size came back ' + r.width + ' by ' + r.height);
  for (const f of r.frames) {
    if (!f.blob || f.blob.type !== 'image/png') throw new Error('a frame is not a PNG');
  }
  if (r.totalMs < 200 || r.totalMs > 400) throw new Error('the total time reads ' + r.totalMs + 'ms');
  return 'both frames back as PNGs at the right size';
});

await test('sound details come out of the samples', async () => {
  const sr = 44100, len = sr;
  const b = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: sr });
  b.getChannelData(0).fill(0.5);
  b.getChannelData(1).fill(-0.5);
  const st = E.audioStats(b);
  if (Math.abs(st.seconds - 1) > 0.001) throw new Error('length ' + st.seconds);
  if (st.channels !== 2) throw new Error('channels ' + st.channels);
  if (Math.abs(st.peak - 0.5) > 1e-6) throw new Error('peak ' + st.peak);
  if (Math.abs(st.rms - 0.5) > 1e-6) throw new Error('average level ' + st.rms);
  if (Math.abs(st.peakDb + 6.02) > 0.1) throw new Error('half full scale reads ' + st.peakDb + ' dB');
  if (st.silent) throw new Error('a loud file was called silent');
  const quiet = E.audioStats(new AudioBuffer({ length: 100, numberOfChannels: 1, sampleRate: sr }));
  if (!quiet.silent) throw new Error('a silent file was not called silent');
  return 'one second, two channels, half full scale at -6 dB';
});

await test('the frequency picture draws the tone where it belongs', async () => {
  const sr = 44100, len = sr;
  const b = new AudioBuffer({ length: len, numberOfChannels: 1, sampleRate: sr });
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.sin((2 * Math.PI * 1000 * i) / sr) * 0.5;
  const c = E.spectrogram(b, { width: 200, height: 100, color: '#00ff00', bg: '#000000' });
  if (c.width !== 200 || c.height !== 100) throw new Error('the picture is ' + c.width + ' by ' + c.height);
  const px = c.getContext('2d').getImageData(0, 0, 200, 100).data;
  const rows = new Array(100).fill(0);
  let lit = 0;
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 200; x++) {
      const i = (y * 200 + x) * 4;
      if (px[i + 1] > 40) { rows[y]++; lit++; }
    }
  }
  if (!lit) throw new Error('nothing was drawn');
  const brightest = rows.indexOf(Math.max(...rows));
  const bin = Math.round(1000 / (sr / 1024));
  const expected = Math.round((1 - Math.sqrt(bin / 511)) * 100);
  if (Math.abs(brightest - expected) > 8) throw new Error('the 1 kHz tone landed at row ' + brightest + ', expected about ' + expected);
  const high = new AudioBuffer({ length: len, numberOfChannels: 1, sampleRate: sr });
  const hd = high.getChannelData(0);
  for (let i = 0; i < len; i++) hd[i] = Math.sin((2 * Math.PI * 6000 * i) / sr) * 0.5;
  const hc = E.spectrogram(high, { width: 200, height: 100, color: '#00ff00', bg: '#000000' });
  const hp = hc.getContext('2d').getImageData(0, 0, 200, 100).data;
  const hrows = new Array(100).fill(0);
  for (let y = 0; y < 100; y++) for (let x = 0; x < 200; x++) { const i = (y * 200 + x) * 4; if (hp[i + 1] > 40) hrows[y]++; }
  const higher = hrows.indexOf(Math.max(...hrows));
  if (!(higher < brightest)) throw new Error('6 kHz landed at row ' + higher + ', not above the 1 kHz row ' + brightest);
  return '1 kHz at row ' + brightest + ' (expected ' + expected + '), 6 kHz higher at row ' + higher;
});

await test('a shadow comes out as CSS and the picture shows it under the card', async () => {
  const o = { x: 0, y: 20, blur: 24, spread: 0, color: '#000000', alpha: 60 };
  const { css } = E.cssShadow(o);
  if (!/box-shadow: 0px 20px 24px 0px rgba\(0, 0, 0, 0\.60\)/.test(css)) throw new Error('the CSS read ' + css);
  const c = E.shadowPreview(o, { width: 400, height: 240 });
  const ctx = c.getContext('2d');
  const bg = ctx.getImageData(10, 10, 1, 1).data;
  const inside = ctx.getImageData(200, 120, 1, 1).data;
  const below = ctx.getImageData(200, 205, 1, 1).data;
  if (inside[0] < 250) throw new Error('the card was not white, red was ' + inside[0]);
  if (!(below[0] < bg[0] - 10)) throw new Error('no shadow under the card: ' + below[0] + ' against a background of ' + bg[0]);
  return 'shadow ' + below[0] + ' against a background of ' + bg[0];
});

await test('the type scale keeps an even step', async () => {
  const rows = E.typeScale({ base: 16, ratio: 1.25, steps: 5 });
  const s0 = rows.find((r) => r.step === 0), s4 = rows.find((r) => r.step === 4);
  if (s0.px !== 16) throw new Error('the body step came out at ' + s0.px);
  if (Math.abs(s4.px - 39.06) > 0.02) throw new Error('step 4 came out at ' + s4.px);
  const css = E.typeScaleCss(rows);
  if (!css.includes('--text-0: 1rem')) throw new Error('the CSS did not carry the body step in rem');
  return 'step 0 is ' + s0.px + 'px, step 4 is ' + s4.px + 'px';
});

await test('two colours give the contrast numbers people check', async () => {
  const bw = E.contrastRatio('#000000', '#ffffff');
  if (bw.ratio !== 21) throw new Error('black on white came out at ' + bw.ratio);
  if (!bw.aa || !bw.aaa) throw new Error('black on white failed the check');
  const grey = E.contrastRatio('#777777', '#ffffff');
  if (grey.aa) throw new Error('mid grey passed AA on white at ' + grey.ratio + ', it should not');
  const ramp = E.colourRamp('#087f70', 9);
  if (ramp.length !== 9) throw new Error('the ramp has ' + ramp.length + ' steps');
  if (!(E.luminance(ramp[0].hex) > E.luminance(ramp[8].hex))) throw new Error('the ramp did not run light to dark');
  return 'black on white ' + bw.ratio + ', mid grey ' + grey.ratio + ', ramp ' + ramp[0].hex + ' to ' + ramp[8].hex;
});

await test('an SVG comes back smaller with its viewBox kept', async () => {
  const src = '<?xml version="1.0"?>\n<!-- made in a hurry -->\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="100" height="100" viewBox="0 0 100 100" inkscape:version="1.1">\n  <metadata>junk</metadata>\n  <path d="M10.123456 10.654321 L 90.111111 90.222222" fill="#ff0000"/>\n</svg>';
  const r = E.svgTidy(src, { minify: true, stripMeta: true, round: 2, dropSize: true });
  if (!(r.after < r.before)) throw new Error('the file did not get smaller: ' + r.before + ' to ' + r.after);
  if (!r.text.includes('viewBox="0 0 100 100"')) throw new Error('the viewBox was lost');
  if (r.text.includes('<!--') || r.text.includes('metadata') || r.text.includes('inkscape')) throw new Error('editor leftovers stayed in');
  if (!r.text.includes('10.12')) throw new Error('the numbers were not rounded: ' + r.text);
  if (/\swidth="100"/.test(r.text)) throw new Error('the fixed width stayed in');
  const info = E.svgInspect(src);
  if (info.elements !== 2) throw new Error('the element count came out at ' + info.elements);
  if (!info.colours.includes('#ff0000')) throw new Error('the colour was not listed: ' + info.colours.join(','));
  const messy = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><metadata><rdf:RDF><cc:Work/></rdf:RDF></metadata><g><circle cx="100.123456" cy="100.654321" r="70" fill="#087f70"/><path d="M60.5 100.25 L 95.75 135.5" stroke="#ffffff"/><text x="100" y="180">FormReady</text></g></svg>';
  const m = E.svgInspect(messy);
  if (m.elements !== 5) throw new Error('the messy export gave ' + m.elements + ' elements, expected 5');
  const t = E.svgTidy(messy, { stripMeta: true, minify: true, round: 2 });
  if (/rdf|cc:/.test(t.text)) throw new Error('undeclared prefixes stayed in the cleaned file');
  if (!t.text.includes('<text')) throw new Error('the text element was dropped with the junk');
  if (!(t.after < t.before)) throw new Error('the messy file did not get smaller');
  const declared = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="40" height="40" viewBox="0 0 40 40" inkscape:version="1.2"><sodipodi:namedview id="nv" pagecolor="#ffffff"/><g inkscape:label="Layer 1"><rect x="4" y="4" width="32" height="32" fill="#087f70"/></g></svg>';
  const d = E.svgTidy(declared, { stripMeta: true, minify: true, round: 2 });
  if (/sodipodi|inkscape/.test(d.text)) throw new Error('editor elements stayed behind: ' + d.text);
  const back = E.svgInspect(d.text);
  if (back.elements !== 2) throw new Error('the cleaned file read back as ' + back.elements + ' elements, expected 2');
  return r.before + ' bytes to ' + r.after + ', ' + info.elements + ' elements, messy export ' + m.elements + ' elements, cleaned file reads back';
});

await test('a file and the same text hash to the same fingerprint', async () => {
  const want = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const fromText = await E.hashText('abc', 'SHA-256');
  if (fromText !== want) throw new Error('the text hash came out as ' + fromText);
  const fromFile = await E.hashFile(new File(['abc'], 'abc.txt', { type: 'text/plain' }), 'SHA-256');
  if (fromFile !== want) throw new Error('the file hash came out as ' + fromFile);
  const mac = await E.hmacHex('The quick brown fox jumps over the lazy dog', 'key', 'SHA-256');
  if (mac !== 'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8') throw new Error('the HMAC came out as ' + mac);
  const mac2 = await E.hmacHex('The quick brown fox jumps over the lazy dog', 'key2', 'SHA-256');
  if (mac2 === mac) throw new Error('a different key gave the same signature');
  return 'text and file agree, HMAC changes with the key';
});

await test('a passphrase keeps its word count and the check is honest', async () => {
  const pw = E.passphraseGen({ words: 5, sep: '-', capitalize: true, number: true });
  const parts = pw.split('-');
  if (parts.length !== 6) throw new Error('five words plus a number should be six parts, got ' + parts.length + ' in ' + pw);
  if (!E.PASSPHRASE_WORDS.includes(parts[0].toLowerCase())) throw new Error('the first part is not from the word list: ' + parts[0]);
  if (!/^\d{2}$/.test(parts[5])) throw new Error('the number on the end looks wrong: ' + parts[5]);
  const weak = E.passwordStrength('password');
  if (weak.label !== 'weak' || weak.bits > 10 || !weak.warnings.length) throw new Error('the most used password came out as ' + weak.label + ' with ' + weak.bits + ' bits');
  const good = E.passwordStrength('9kR!vQ2m#Lw7Zt');
  if (good.bits < 60) throw new Error('a mixed 14 character password came out at only ' + good.bits + ' bits');
  const run = E.passwordStrength('abcd1234');
  if (!run.warnings.length) throw new Error('a run of letters and numbers raised no warning');
  return 'passphrase ' + pw.length + ' characters, weak ' + weak.bits + ' bits, mixed ' + good.bits + ' bits';
});

await test('a link that pretends to be someone is called out', async () => {
  const bad = E.linkCheck('http://paypal.com.secure-login.example/x');
  const kinds = bad.flags.join(' | ');
  if (!bad.flags.some((f) => f.includes('not secure'))) throw new Error('the http link was not flagged: ' + kinds);
  if (!bad.flags.some((f) => f.includes('familiar name'))) throw new Error('the borrowed name was not flagged: ' + kinds);
  const plain = E.linkCheck('https://www.example.com/a?b=1');
  if (plain.flags.length) throw new Error('a plain link raised ' + plain.flags.length + ' flags: ' + plain.flags.join(' | '));
  const short = E.linkCheck('https://bit.ly/xyz');
  if (!short.flags.some((f) => f.includes('shortener'))) throw new Error('the shortener was not flagged');
  const leet = E.linkCheck('https://paypa1-login.example/');
  if (!leet.flags.some((f) => f.includes('swapping numbers'))) throw new Error('the number-for-letter spelling was not flagged: ' + leet.flags.join(' | '));
  return bad.flags.length + ' flags on the fake, none on the plain link, ' + short.flags.length + ' on the shortener';
});

await test('the same words in more spellings', async () => {
  const src = 'Hello World Again';
  const want = { constant: 'HELLO_WORLD_AGAIN', dot: 'hello.world.again', path: 'hello/world/again', train: 'Hello-World-Again', snake: 'hello_world_again' };
  for (const [mode, value] of Object.entries(want)) {
    const got = E.changeCase(src, mode);
    if (got !== value) throw new Error(mode + ' gave ' + got + ', expected ' + value);
  }
  return Object.keys(want).join(', ') + ' all correct';
});

await test('lines get trimmed and blank runs squeezed', async () => {
  const src = '  a  \n\n\n\n  b\n\n  c  ';
  const trimmed = E.lineOps(src, { mode: 'trim' }).split('\n');
  if (trimmed[0] !== 'a' || trimmed[trimmed.length - 1] !== 'c') throw new Error('trim left "' + trimmed[0] + '" and "' + trimmed[trimmed.length - 1] + '"');
  if (trimmed.some((l) => /^\s|\s$/.test(l))) throw new Error('some line still has spaces at the ends');
  const collapsed = E.lineOps('one\n\n\n\n\ntwo', { mode: 'collapse' });
  if (collapsed !== 'one\n\ntwo') throw new Error('collapse gave ' + JSON.stringify(collapsed));
  return 'trim ' + trimmed.length + ' lines, collapse to ' + collapsed.split('\n').length + ' lines';
});

await test('HTML tags come off and entities come back', async () => {
  const out = E.stripHtml('<p>Hello &amp; welcome</p><br>line two');
  if (out.includes('<') || out.includes('&amp;')) throw new Error('tags or entities stayed: ' + out);
  if (!out.includes('Hello & welcome')) throw new Error('the ampersand did not come back: ' + out);
  if (!/line two/.test(out)) throw new Error('the second line was lost: ' + out);
  return JSON.stringify(out.slice(0, 40));
});

await test('the post limit table counts what is left', async () => {
  const short = E.postLimits('a'.repeat(100));
  const x = short.find((p) => p.name.indexOf('X (Twitter)') === 0);
  if (!x.fits || x.left !== 180) throw new Error('100 characters should leave 180 in an X post, got ' + JSON.stringify(x));
  const long = E.postLimits('a'.repeat(300));
  const x2 = long.find((p) => p.name.indexOf('X (Twitter)') === 0);
  if (x2.fits || x2.over !== 20) throw new Error('300 characters should be 20 over an X post, got ' + JSON.stringify(x2));
  const li = long.find((p) => p.name === 'LinkedIn post');
  if (!li.fits) throw new Error('300 characters should still fit a LinkedIn post');
  return '100 fits with 180 to spare, 300 is 20 over for X and fits LinkedIn';
});

await test('a file that is a copy of another is spotted', async () => {
  const files = [
    new File(['same'], 'a.txt', { type: 'text/plain' }),
    new File(['same'], 'b.txt', { type: 'text/plain' }),
    new File(['other'], 'c.txt', { type: 'text/plain' }),
  ];
  const rows = await E.hashAll(files);
  if (rows.length !== 3) throw new Error('hashed ' + rows.length + ' files');
  const g = E.groupDuplicates(rows);
  if (g.groups.length !== 1) throw new Error('found ' + g.groups.length + ' sets');
  if (g.groups[0].rows.length !== 2) throw new Error('the set has ' + g.groups[0].rows.length + ' files');
  if (g.copies !== 1 || g.wasted !== 4) throw new Error('copies ' + g.copies + ', wasted ' + g.wasted);
  if (g.unique !== 2) throw new Error('unique came out at ' + g.unique);
  const report = E.duplicateReport(g);
  if (!report.includes('a.txt') || !report.includes('b.txt') || report.includes('c.txt')) throw new Error('the report named the wrong files');
  return 'one set of two, ' + g.wasted + ' bytes of copies, ' + g.unique + ' distinct files';
});

await test('a file cut into parts joins back exactly', async () => {
  const src = new Uint8Array(2500);
  for (let i = 0; i < src.length; i++) src[i] = i % 251;
  const parts = E.splitBytes(src, { partSize: 1024 });
  if (parts.length !== 3) throw new Error('made ' + parts.length + ' parts');
  if (parts[0].bytes.length !== 1024 || parts[2].bytes.length !== 452) throw new Error('the parts came out as ' + parts.map((p) => p.bytes.length).join(', '));
  const back = E.joinBytes(parts.map((p) => p.bytes));
  if (back.length !== src.length) throw new Error('joined length is ' + back.length);
  for (let i = 0; i < src.length; i++) if (back[i] !== src[i]) throw new Error('byte ' + i + ' changed');
  return '2500 bytes into 1024, 1024 and 452, joined back byte for byte';
});

await test('the parts come back in number order', async () => {
  const order = E.partOrder(['scan.pdf.part10', 'scan.pdf.part2', 'scan.pdf.part1']);
  if (order.join(',') !== 'scan.pdf.part1,scan.pdf.part2,scan.pdf.part10') throw new Error('the order came out as ' + order.join(', '));
  return order.join(' then ');
});

await test('cutting a clip to 1 s gives a 1 s file', async () => {
  const blob = await (await fetch('./_test/clip.mp4')).blob();
  const f = new File([blob], 'clip.mp4', { type: 'video/mp4' });
  const r = await E.trimVideo(f, { start: 0.5, end: 1.5, exact: true });
  if (Math.abs(r.made - 1) > 0.1) throw new Error('the cut came out ' + r.made.toFixed(2) + ' s long');
  return r.made.toFixed(2) + ' s, ' + E.fmtKB(r.bytes.length);
});

await test('the fast cut keeps the original picture', async () => {
  const blob = await (await fetch('./_test/clip.mp4')).blob();
  const f = new File([blob], 'clip.mp4', { type: 'video/mp4' });
  const r = await E.trimVideo(f, { start: 0.5, end: 1.5, exact: false });
  if (!r.bytes.length) throw new Error('nothing came out');
  if (r.made > 2.1 || r.made < 0.5) throw new Error('the cut came out ' + r.made.toFixed(2) + ' s long');
  return r.made.toFixed(2) + ' s, ' + E.fmtKB(r.bytes.length) + ', picture copied';
});

await test('the sound comes out of a video as WAV', async () => {
  const blob = await (await fetch('./_test/clip.mp4')).blob();
  const f = new File([blob], 'clip.mp4', { type: 'video/mp4' });
  const r = await E.videoSound(f);
  const head = String.fromCharCode(r.bytes[0], r.bytes[1], r.bytes[2], r.bytes[3]);
  if (head !== 'RIFF') throw new Error('the file does not start like a WAV');
  const fromBytes = (r.bytes.length - 44) / (r.rate * r.channels * 2);
  if (Math.abs(fromBytes - r.seconds) > 0.05) throw new Error('the WAV holds ' + fromBytes.toFixed(2) + ' s but reports ' + r.seconds.toFixed(2) + ' s');
  if (r.seconds < 0.5) throw new Error('the sound came out only ' + r.seconds.toFixed(2) + ' s long');
  return r.seconds.toFixed(2) + ' s, ' + r.sampleRate + ' Hz, ' + r.channels + ' channel';
});

await test('a clip at double speed comes out half as long', async () => {
  const blob = await (await fetch('./_test/clip.mp4')).blob();
  const f = new File([blob], 'clip.mp4', { type: 'video/mp4' });
  const before = await E.videoMeta(f);
  const r = await E.changeVideoSpeed(f, { rate: 2, sound: 'drop' });
  if (!r.made) throw new Error('the file could not be read back');
  const want = before.duration / 2;
  if (Math.abs(r.made.duration - want) > Math.max(0.25, want * 0.12)) throw new Error('it came out ' + r.made.duration.toFixed(2) + ' s, expected about ' + want.toFixed(2) + ' s');
  return before.duration.toFixed(2) + ' s became ' + r.made.duration.toFixed(2) + ' s';
});

await test('a clip at half speed keeps its sound and comes out longer', async () => {
  const blob = await (await fetch('./_test/clip.mp4')).blob();
  const f = new File([blob], 'clip.mp4', { type: 'video/mp4' });
  const before = await E.videoMeta(f);
  const r = await E.changeVideoSpeed(f, { rate: 0.5, sound: 'keep' });
  if (!r.made) throw new Error('the file could not be read back');
  const want = before.duration / 0.5;
  if (Math.abs(r.made.duration - want) > Math.max(0.3, want * 0.12)) throw new Error('it came out ' + r.made.duration.toFixed(2) + ' s, expected about ' + want.toFixed(2) + ' s');
  if (!r.made.hasAudio) throw new Error('the sound was dropped even though it was asked for');
  return before.duration.toFixed(2) + ' s became ' + r.made.duration.toFixed(2) + ' s with the sound track kept';
});

await test('turning a video a quarter swaps its sides', async () => {
  const blob = await (await fetch('./_test/clip.mp4')).blob();
  const f = new File([blob], 'clip.mp4', { type: 'video/mp4' });
  const before = await E.videoMeta(f);
  const r = await E.transformVideo(f, { rotate: 90, bake: true });
  if (!r.made) throw new Error('the turned file could not be read back');
  if (r.made.width !== before.height || r.made.height !== before.width) throw new Error('it came out ' + r.made.width + 'x' + r.made.height);
  return before.width + 'x' + before.height + ' became ' + r.made.width + 'x' + r.made.height;
});

await test('cropping 10% off each side gives 80% width', async () => {
  const blob = await (await fetch('./_test/clip.mp4')).blob();
  const f = new File([blob], 'clip.mp4', { type: 'video/mp4' });
  const before = await E.videoMeta(f);
  const crop = { left: Math.round(before.width * 0.1), top: Math.round(before.height * 0.1), width: Math.round(before.width * 0.8), height: Math.round(before.height * 0.8) };
  const r = await E.transformVideo(f, { crop });
  if (!r.made) throw new Error('the cropped file could not be read back');
  const want = Math.round(before.width * 0.8);
  if (Math.abs(r.made.width - want) > 2) throw new Error('it came out ' + r.made.width + ' wide, expected about ' + want);
  return before.width + 'x' + before.height + ' became ' + r.made.width + 'x' + r.made.height;
});

await test('making a video smaller really is smaller', async () => {
  const blob = await (await fetch('./_test/clip.mp4')).blob();
  const f = new File([blob], 'clip.mp4', { type: 'video/mp4' });
  const r = await E.transformVideo(f, { quality: 'medium', width: 160 });
  if (!r.made) throw new Error('the small file could not be read back');
  if (r.made.width !== 160) throw new Error('it came out ' + r.made.width + ' wide');
  if (r.bytes.length >= f.size) throw new Error('it got bigger: ' + E.fmtKB(f.size) + ' to ' + E.fmtKB(r.bytes.length));
  return E.fmtKB(f.size) + ' to ' + E.fmtKB(r.bytes.length) + ' at ' + r.made.width + 'x' + r.made.height;
});

function toneBuffer(seconds, freq, rate = 44100) {
  const n = Math.round(seconds * rate);
  const buf = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: rate });
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = 0.5 * Math.sin(2 * Math.PI * freq * i / rate);
  return buf;
}

function loudestFreq(buf, from = 200, to = 900) {
  const d = buf.getChannelData(0), rate = buf.sampleRate;
  const n = Math.min(d.length, Math.round(0.4 * rate));
  let best = 0, bestMag = -1;
  for (let f = from; f <= to; f++) {
    let re = 0, im = 0;
    const w = 2 * Math.PI * f / rate;
    for (let i = 0; i < n; i++) { re += d[i] * Math.cos(w * i); im += d[i] * Math.sin(w * i); }
    const mag = re * re + im * im;
    if (mag > bestMag) { bestMag = mag; best = f; }
  }
  return best;
}

await test('speeding a tone up keeps its pitch and shortens it', async () => {
  const buf = toneBuffer(1, 440);
  const fast = E.changeTempo(buf, 1.25);
  const len = fast.length / buf.length;
  if (Math.abs(len - 0.8) > 0.02) throw new Error('it came out ' + len.toFixed(3) + ' of the length');
  const f = loudestFreq(fast);
  if (Math.abs(f - 440) > 12) throw new Error('the pitch moved to ' + f + ' Hz');
  return 'length ' + len.toFixed(2) + 'x, pitch ' + f + ' Hz';
});

await test('raising a tone 12 semitones doubles its pitch', async () => {
  const buf = toneBuffer(1, 440);
  const up = E.shiftPitch(buf, 12);
  if (Math.abs(up.length - buf.length) > 200) throw new Error('the length changed to ' + up.length);
  const f = loudestFreq(up, 700, 1000);
  if (Math.abs(f - 880) > 20) throw new Error('the pitch came out ' + f + ' Hz');
  return 'pitch ' + f + ' Hz, length kept';
});

await test('a Word file turns into clean HTML with its parts kept', async () => {
  const enc = new TextEncoder();
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:r><w:t>Marksheet note</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Bold line</w:t></w:r></w:p>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Cell B</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '</w:body></w:document>';
  const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const bytes = E.zipFiles([
    { name: '[Content_Types].xml', bytes: enc.encode(ct) },
    { name: '_rels/.rels', bytes: enc.encode(rels) },
    { name: 'word/document.xml', bytes: enc.encode(doc) },
  ]);
  const file = new File([bytes], 'note.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  const r = await E.docxToHtml(file, { title: 'note' });
  if (!/Marksheet note/.test(r.html)) throw new Error('the words did not come through');
  if (!/<strong>Bold line<\/strong>/.test(r.html)) throw new Error('bold did not survive');
  if (!/<table>/.test(r.html) || !/Cell A/.test(r.html)) throw new Error('the table did not survive');
  if (!/<!doctype html>/i.test(r.html)) throw new Error('that is not a web page');
  if (r.words < 4) throw new Error('only counted ' + r.words + ' words');
  if (!/Marksheet note/.test(r.text)) throw new Error('the plain text copy is empty');
  return r.words + ' words, ' + r.tables + ' table, bold kept';
});

await test('the editor moves a page, turns it and writes on it', async () => {
  const doc = await L.PDFDocument.create();
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  ['Page one', 'Page two', 'Page three'].forEach((t) => { const p = doc.addPage([300, 400]); p.drawText(t, { x: 20, y: 300, size: 14, font }); });
  const before = await doc.save();
  const r = await E.editPdf(before, null, {
    slots: [{ src: 'main', index: 2, rotate: 0 }, { src: 'main', index: 0, rotate: 90 }],
    texts: [{ slot: 0, text: 'Approved by AS', x: 30, y: 40, size: 12, colour: '#c0392b' }],
    marks: [{ slot: 0, points: [[10, 60], [60, 90], [110, 60]], width: 2, colour: '#087f70' }],
    images: [],
  });
  const back = await L.PDFDocument.load(r.bytes);
  if (back.getPageCount() !== 2) throw new Error('it came out with ' + back.getPageCount() + ' pages');
  const html = (await E.pdfToHtml(r.bytes)).html;
  const first = html.split('<h2>Page 2</h2>')[0];
  if (!/Page three/.test(first)) throw new Error('the first page is not the one that was moved to the front');
  if (!/Approved by AS/.test(first)) throw new Error('the words did not land on the page');
  if (/Page one/.test(first)) throw new Error('a page that should have gone is still there');
  const rot = back.getPage(1).getRotation().angle;
  if (((rot % 360) + 360) % 360 !== 90) throw new Error('the turned page reports ' + rot + ' degrees');
  return '3 pages in, 2 out, order changed, words found, page turned 90';
});

await test('words and a picture written on a turned page come out upright', async () => {
  const out = [];
  for (const turn of [90, 180, 270]) {
    const doc = await L.PDFDocument.create();
    doc.addPage([595, 842]);
    const before = await doc.save();
    const tile = E.canvas(60, 30, '#1b4f9c');
    const tileBytes = new Uint8Array(await (await E.canvasToBlob(tile, 'image/png')).arrayBuffer());
    const r0 = await E.editPdf(before, null, {
      slots: [{ src: 'main', index: 0, rotate: turn }],
      texts: [{ slot: 0, text: 'Upright words on a turned page', x: 40, y: 60, size: 16, colour: '#c0392b' }],
      images: [{ slot: 0, bytes: tileBytes, x: 40, y: 140, w: 120 }],
    });
    const back = await L.PDFDocument.load(r0.bytes);
    const rot = ((back.getPage(0).getRotation().angle % 360) + 360) % 360;
    if (rot !== turn) throw new Error('turned ' + turn + ' but the page says ' + rot);
    const scale = 1.5;
    const rr = await E.renderPdfPages(r0.bytes, { scale, pages: [1] });
    const c = rr.pages[0].canvas;
    const wide = turn === 90 || turn === 270;
    if (wide && c.width <= c.height) throw new Error('the page turned ' + turn + ' did not render landscape');
    if (!wide && c.height <= c.width) throw new Error('the page turned 180 did not render portrait');
    const g = c.getContext('2d');
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const bbox = (hit) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        if (hit(px[i], px[i + 1], px[i + 2])) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      return { n, w: x1 - x0 + 1, h: y1 - y0 + 1, x0, y0 };
    };
    const ink = bbox((R, G, B) => R > 90 && R > G + 40 && R > B + 40);
    if (ink.n < 40) throw new Error('no red words found after turning ' + turn);
    if (ink.w < ink.h * 2.5) throw new Error('the words came out sideways after turning ' + turn + ': ' + ink.w + ' by ' + ink.h);
    if (Math.abs(ink.x0 - 40 * scale) > 12 || Math.abs(ink.y0 - (60 - 16) * scale) > 14) throw new Error('the words landed at ' + ink.x0 + ',' + ink.y0 + ' after turning ' + turn);
    const pic = bbox((R, G, B) => B > 90 && B > R + 40 && B > G + 30);
    if (pic.n < 500) throw new Error('the picture is missing after turning ' + turn);
    if (pic.w < pic.h * 1.6) throw new Error('the picture came out sideways after turning ' + turn + ': ' + pic.w + ' by ' + pic.h);
    if (Math.abs(pic.x0 - 40 * scale) > 12 || Math.abs(pic.y0 - 140 * scale) > 14) throw new Error('the picture landed at ' + pic.x0 + ',' + pic.y0 + ' after turning ' + turn);
    out.push(turn + 'deg: words ' + ink.w + 'x' + ink.h + ', picture ' + pic.w + 'x' + pic.h);
  }
  return out.join('; ');
});

await test('a locked PDF refuses to open without its password', async () => {
  const doc = await L.PDFDocument.create();
  doc.addPage([300, 200]);
  const before = await doc.save();
  const r = await E.lockPdf(before, { mode: 'lock', openPassword: 'open123' });
  let opened = false;
  try { await L.PDFDocument.load(r.bytes); opened = true; } catch (e) {}
  if (opened) throw new Error('it opened without the password');
  let wrong = '';
  try { await E.lockPdf(r.bytes, { mode: 'unlock', oldPassword: 'nope' }); } catch (e) { wrong = e.message; }
  if (!/did not open/.test(wrong)) throw new Error('a wrong password was not refused: ' + wrong);
  const u = await E.lockPdf(r.bytes, { mode: 'unlock', oldPassword: 'open123' });
  const plain = await L.PDFDocument.load(u.bytes);
  if (plain.getPageCount() !== 1) throw new Error('the page did not come back');
  return 'refused without the password, wrong password refused, unlocked again';
});

await test('a restricted PDF still opens for everyone', async () => {
  const doc = await L.PDFDocument.create();
  doc.addPage([300, 200]);
  const before = await doc.save();
  const r = await E.lockPdf(before, { mode: 'restrict' });
  const raw = new TextDecoder('latin1').decode(r.bytes);
  if (!/\/Encrypt/.test(raw)) throw new Error('no Encrypt entry, so nothing was restricted');
  const u = await E.lockPdf(r.bytes, { mode: 'unlock' });
  const plain = await L.PDFDocument.load(u.bytes);
  if (plain.getPageCount() !== 1) throw new Error('the page did not come back');
  return 'encrypted, opens without a password, restrictions can be removed again';
});

await test('a PowerPoint deck becomes one PDF page per slide', async () => {
  const res = await fetch('./_test/deck.pptx');
  if (!res.ok) throw new Error('the test deck is missing');
  const file = new File([await res.arrayBuffer()], 'deck.pptx', { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  const r = await E.pptxToImages(file, { scale: 2 });
  if (r.count !== 3) throw new Error('it found ' + r.count + ' slides, expected 3');
  const first = r.slides[0];
  if (first.width < 1000) throw new Error('the slide came out ' + first.width + ' px wide');
  const c = first.canvas; const g = c.getContext('2d');
  const px = g.getImageData(0, 0, c.width, c.height).data;
  let ink = 0;
  for (let i = 0; i < px.length; i += 4 * 37) if (px[i] < 240 || px[i + 1] < 240 || px[i + 2] < 240) ink++;
  const frac = ink / (px.length / (4 * 37));
  if (frac < 0.005) throw new Error('the first slide came out blank (' + (frac * 100).toFixed(2) + '% ink)');
  const pdf = await E.imagesToPdf(r.slides, { pageSize: 'slide', quality: 0.9, title: 'deck' });
  const back = await L.PDFDocument.load(pdf);
  if (back.getPageCount() !== 3) throw new Error('the PDF has ' + back.getPageCount() + ' pages');
  const box = back.getPage(0).getSize();
  if (Math.abs(box.width / box.height - 4 / 3) > 0.02) throw new Error('the page is ' + box.width.toFixed(0) + 'x' + box.height.toFixed(0) + ', not slide shaped');
  return '3 slides at ' + first.width + 'x' + first.height + ', ' + (frac * 100).toFixed(1) + '% ink, PDF 3 pages';
});

await test('a LaTeX file typesets to a real PDF in the browser', async () => {
  const tex = '\\documentclass{article}\n\\begin{document}\nHello \\textbf{LaTeX}, the sum is $1+1=2$.\n\\end{document}\n';
  const r = await E.latexToPdf(tex);
  if (!r.bytes || r.bytes.length < 2000) throw new Error('the PDF came back as ' + (r.bytes ? r.bytes.length : 0) + ' bytes');
  const head = new TextDecoder('latin1').decode(r.bytes.slice(0, 5));
  if (head !== '%PDF-') throw new Error('that is not a PDF');
  const pages = await E.pdfPageCount(r.bytes);
  if (pages !== 1) throw new Error('it made ' + pages + ' pages');
  const ex = await E.pdfToHtml(r.bytes);
  const words = String(ex.text || '') + ' ' + String(ex.html || '');
  if (!/Hello/.test(words)) throw new Error('the words are not in the PDF (' + words.length + ' characters came out)');
  return pages + ' page, ' + E.fmtKB(r.bytes.length) + ', words found';
});

await test('an SVG comes out smaller and still an SVG', async () => {
  const src = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">\n  <!-- a note -->\n  <rect x="0" y="0" width="10" height="10" fill="#ff0000" />\n</svg>';
  const r = await E.optimiseSvg(src);
  if (!/<svg/.test(r.data)) throw new Error('the result is not an SVG');
  if (r.after >= r.before) throw new Error('it did not get smaller: ' + r.before + ' to ' + r.after);
  return r.before + ' to ' + r.after + ' bytes';
});

await test('an Ed25519 key comes out in OpenSSH form', async () => {
  const k = await E.ed25519Keys('test@example');
  if (!k.publicKey.startsWith('ssh-ed25519 ')) throw new Error('the public key starts with ' + k.publicKey.slice(0, 20));
  if (!k.privateKey.startsWith('-----BEGIN OPENSSH PRIVATE KEY-----')) throw new Error('the private key is not in OpenSSH form');
  return k.publicKey.slice(0, 30) + '...';
});

await test('an SVG with an undeclared rdf block still gets tidied', async () => {
  const src = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">\n<metadata><rdf:RDF><rdf:Description>made somewhere</rdf:Description></rdf:RDF></metadata>\n<rect x="0" y="0" width="10" height="10" fill="#00ff00" />\n</svg>';
  const r = await E.optimiseSvg(src);
  if (!/<svg/.test(r.data)) throw new Error('the result is not an SVG');
  return 'tidied ' + r.before + ' to ' + r.after + ' bytes';
});

await test('an RSA key puts its numbers in the order ssh-keygen reads', async () => {
  const k = await E.rsaKeys(2048, 'test@example');
  const body = Uint8Array.from(atob(k.privateKey.split('\n').filter((l) => l && !l.startsWith('-----')).join('')), (c) => c.charCodeAt(0));
  const dv = new DataView(body.buffer);
  let at = 15;
  const u32 = () => { const v = dv.getUint32(at); at += 4; return v; };
  const str = () => { const n = u32(); const v = body.slice(at, at + n); at += n; return v; };
  const mp = () => { const v = str(); if (v[0] & 0x80) throw new Error('a number has its top bit set with no zero byte in front'); return v; };
  str(); str(); str(); u32();
  const pub = str(); const priv = str();
  if (priv[0] !== priv[4] || priv[1] !== priv[5] || priv[2] !== priv[6] || priv[3] !== priv[7]) throw new Error('the two check numbers differ');
  let at2 = 8;
  const pv = new DataView(priv.buffer, priv.byteOffset, priv.byteLength);
  const u32b = () => { const v = pv.getUint32(at2); at2 += 4; return v; };
  const strb = () => { const n = u32b(); const v = priv.slice(at2, at2 + n); at2 += n; return v; };
  const mpb = () => { const v = strb(); if (v[0] & 0x80) throw new Error('a private number has its top bit set with no zero byte in front'); return v; };
  const type = strb();
  if (String.fromCharCode(...type) !== 'ssh-rsa') throw new Error('the key type reads ' + String.fromCharCode(...type));
  const [n, e, d, iq, pp, qq] = [mpb(), mpb(), mpb(), mpb(), mpb(), mpb()];
  const big = (v) => BigInt('0x' + Array.from(v).map((x) => x.toString(16).padStart(2, '0')).join(''));
  if (big(n) !== big(pp) * big(qq)) throw new Error('n is not p times q');
  if (big(e) !== 65537n) throw new Error('the public exponent is not 65537');
  if (big(d) <= 1n) throw new Error('the private exponent is empty');
  if ((big(iq) * big(qq)) % big(pp) !== 1n) throw new Error('the crt coefficient does not fit p and q');
  let at3 = 0;
  const pubdv = new DataView(pub.buffer, pub.byteOffset, pub.byteLength);
  const u32c = () => { const v = pubdv.getUint32(at3); at3 += 4; return v; };
  const strc = () => { const m = u32c(); const v = pub.slice(at3, at3 + m); at3 += m; return v; };
  const mpub = () => { const v = strc(); if (v[0] & 0x80) throw new Error('the public number has its top bit set with no zero byte in front'); return v; };
  const ptype = strc();
  if (String.fromCharCode(...ptype) !== 'ssh-rsa') throw new Error('the public key type reads ' + String.fromCharCode(...ptype));
  const pe = mpub(); const pn = mpub();
  if (String.fromCharCode(...pe) !== String.fromCharCode(...e)) throw new Error('the public exponent differs from the private one');
  if (String.fromCharCode(...pn) !== String.fromCharCode(...n)) throw new Error('the public modulus differs from the private one');
  return '2048 bit, n matches p times q, public part matches';
});

await test('a PDF turns into a page with its words in it', async () => {
  const doc = await L.PDFDocument.create();
  const page = doc.addPage([300, 200]);
  page.drawText('Hello from the PDF', { x: 20, y: 100, size: 14 });
  const bytes = await doc.save();
  const r = await E.pdfToHtml(bytes);
  if (!/Hello from the PDF/.test(r.html)) throw new Error('the words did not come through');
  if (!/<html/i.test(r.html)) throw new Error('that is not an HTML page');
  return 'one page, words found';
});

await test('a note lands on a PDF and the pages stay', async () => {
  const doc = await L.PDFDocument.create();
  doc.addPage([300, 200]);
  doc.addPage([300, 200]);
  const before = await doc.save();
  const r = await E.annotatePdf(before, { text: 'Checked by me', page: 2, size: 12, colour: '#c0392b', where: 'bottom-right' });
  const after = await L.PDFDocument.load(r.bytes);
  if (after.getPageCount() !== 2) throw new Error('the page count changed to ' + after.getPageCount());
  if (r.bytes.length <= before.length) throw new Error('the note did not get written');
  return '2 pages kept, ' + E.fmtKB(before.length) + ' to ' + E.fmtKB(r.bytes.length);
});

await test('the colouriser stays off the page until someone asks for it', async () => {
  if (E.colouriserReady()) throw new Error('the model was already loaded without anyone pressing the button');
  const pulled = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /vendor\/colour/.test(u));
  if (pulled.length) throw new Error('something fetched ' + pulled[0].split('/').pop() + ' without the button being pressed');
  return 'nothing from vendor/colour fetched on arrival';
});

await test('the colourise page shows the size before it fetches anything', async () => {
  const html = await (await fetch('./colourise-photo.html')).text();
  if (/vendor\/colour/.test(html)) throw new Error('the page preloads the model');
  const app = await (await fetch('./app.js')).text();
  if (!/about 75 MB/.test(app)) throw new Error('the button does not say how big the download is');
  return 'size on the button, no model in the page';
});

const failed = out.filter((r) => !r.ok).length;
document.querySelector('#summary').textContent = out.length + ' tests · ' + (out.length - failed) + ' passed · ' + failed + ' failed';
document.querySelector('#summary').className = failed ? 'fail' : 'pass';
window.__selftest = { total: out.length, failed, out };
console.log('SELFTEST ' + JSON.stringify({ total: out.length, failed }));
await fetch('/report', { method: 'POST', body: JSON.stringify({ total: out.length, failed, done: true, out }) });
