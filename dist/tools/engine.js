/* FormReady tools engine - browser-only file operations.
   Libraries: pdf-lib (global PDFLib), pdf.js (ESM), fflate (ESM). No network calls, no uploads. */
import { zipSync, unzipSync, strToU8 } from '../vendor/fflate.js';

/* The PDF libraries are the heaviest thing here, so they are fetched only when a tool that
   needs them runs. Everything else stays instant on a phone. */
let pdfjs = null;
let L = null;
let pdfReady = null;
function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = () => res(window.PDFLib);
    s.onerror = () => rej(new Error('The PDF library could not be loaded. Check your connection and try again.'));
    document.head.append(s);
  });
}
export function pdfLoaded() { return !!(pdfjs && L); }
export function ensurePdf() {
  if (!pdfReady) pdfReady = (async () => {
    const jobs = [];
    if (!pdfjs) jobs.push(import('../vendor/pdf.mjs').then((m) => {
      pdfjs = m;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.mjs', import.meta.url).href;
    }));
    if (!L) jobs.push((window.PDFLib ? Promise.resolve(window.PDFLib) : loadScript(new URL('../vendor/pdf-lib.min.js', import.meta.url).href)).then((lib) => { L = lib; }));
    await Promise.all(jobs);
    return true;
  })();
  return pdfReady;
}
export const MAX_PAGES = 40;

export const kb = (n) => Math.round(n * 1000);
export const fmtKB = (bytes) => (bytes / 1000).toFixed(bytes < 10000 ? 1 : 0) + ' KB';

export async function toBytes(blob) { return new Uint8Array(await blob.arrayBuffer()); }
export function toBlob(bytes, type = 'application/octet-stream') { return new Blob([bytes], { type }); }

export async function loadImage(src) {
  const url = src instanceof Blob ? URL.createObjectURL(src) : src;
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Cannot read this image.')); img.src = url; });
    return img;
  } finally { if (src instanceof Blob) setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

export function canvas(w, h, bg) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d');
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
  return c;
}

export function canvasToBlob(c, type = 'image/jpeg', quality = 0.9) {
  return new Promise((res) => c.toBlob((b) => res(b), type, quality));
}

/* Draw an image onto a canvas with fit mode, rotation and flips. */
export function drawImage(img, { width, height, fit = 'contain', bg = '#ffffff', rotate = 0, flipH = false, flipV = false } = {}) {
  const srcW = img.naturalWidth || img.width, srcH = img.naturalHeight || img.height;
  const rot = ((rotate % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const boxW = Math.round(width || (swap ? srcH : srcW));
  const boxH = Math.round(height || (swap ? srcW : srcH));
  const c = canvas(boxW, boxH, fit === 'stretch' ? null : bg);
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.translate(boxW / 2, boxH / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  const availW = swap ? boxH : boxW, availH = swap ? boxW : boxH;
  const s = fit === 'cover' ? Math.max(availW / srcW, availH / srcH) : Math.min(availW / srcW, availH / srcH);
  const dw = srcW * s, dh = srcH * s;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
  if (fit !== 'cover' && bg) { /* background already filled */ }
  return c;
}

export function cropCanvas(img, rect, { scale = 1, format = 'image/jpeg', quality = 0.92, bg = '#ffffff' } = {}) {
  const sx = Math.round(rect.x * scale), sy = Math.round(rect.y * scale);
  const sw = Math.max(1, Math.round(rect.w * scale)), sh = Math.max(1, Math.round(rect.h * scale));
  const c = canvas(sw, sh, format === 'image/jpeg' ? bg : null);
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return c;
}

/* Binary-search JPEG quality at a given scale to land under target bytes. */
async function bestQualityAt(c, targetBytes, type) {
  if (type === 'image/png' || type === 'image/webp') {
    const b = await canvasToBlob(c, type, 1);
    return b.size <= targetBytes ? { blob: b, quality: 1 } : null;
  }
  let lo = 0.2, hi = 0.96, best = null;
  for (let i = 0; i < 8; i++) {
    const q = (lo + hi) / 2;
    const b = await canvasToBlob(c, type, q);
    if (b.size <= targetBytes) { best = { blob: b, quality: q }; lo = q; } else hi = q;
  }
  return best;
}

/* Compress an image to a maximum KB, downscaling only when quality alone cannot reach it. */
export async function compressToMax(img, { maxKB, format = 'image/jpeg', rotate = 0, bg = '#ffffff', onStep } = {}) {
  const target = Math.floor(kb(maxKB) * 0.97);
  const srcW = img.naturalWidth || img.width, srcH = img.naturalHeight || img.height;
  let scale = 1;
  for (let pass = 0; pass < 24 && scale > 0.08; pass++) {
    const c = drawImage(img, { width: Math.round(srcW * scale), height: Math.round(srcH * scale), fit: 'stretch', rotate, bg });
    const hit = await bestQualityAt(c, target, format);
    onStep?.({ scale, bytes: hit?.blob.size });
    if (hit) return { blob: hit.blob, width: c.width, height: c.height, quality: hit.quality, scale };
    scale *= 0.88;
  }
  const c = drawImage(img, { width: Math.max(1, Math.round(srcW * scale)), height: Math.max(1, Math.round(srcH * scale)), fit: 'stretch', rotate, bg });
  const blob = await canvasToBlob(c, format, 0.2);
  return { blob, width: c.width, height: c.height, quality: 0.2, scale, overLimit: blob.size > kb(maxKB) };
}

/* Land inside a KB range (e.g. signature 10-20 KB), growing the image if it is too small.
   maxWidth/maxHeight cap the enlargement at the picture size the notice asks for, so a file can never
   reach the KB floor by growing past the size the portal checks. */
export async function fitToRange(img, { minKB = 0, maxKB, format = 'image/jpeg', rotate = 0, bg = '#ffffff', maxWidth = 0, maxHeight = 0 } = {}) {
  const max = Math.floor(kb(maxKB) * 0.97), min = Math.ceil(kb(minKB || 0) * 1.02);
  const srcW = img.naturalWidth || img.width, srcH = img.naturalHeight || img.height;
  const capScale = (maxWidth > 0 && maxHeight > 0) ? Math.max(1, Math.min(maxWidth / srcW, maxHeight / srcH)) : Infinity;
  let best = null, scale = 1, capped = false;
  const grow = (s, factor) => {
    const next = Math.min(s * factor, capScale);
    if (next <= s + 1e-6) { capped = true; return s; }   /* the cap is reached: growing further would break the pixel rule */
    return next;
  };
  const result = (r) => ({ ...r, underMin: r.blob.size < min, capped, srcW, srcH, capScale });
  for (let up = 0; up < 9; up++) {
    const w = Math.round(srcW * scale), h = Math.round(srcH * scale);
    const c = drawImage(img, { width: w, height: h, fit: 'stretch', rotate, bg });
    if (format !== 'image/jpeg') {
      const b = await canvasToBlob(c, format, 1);
      if (b.size <= max && b.size >= min) return result({ blob: b, width: w, height: h, quality: 1, scale });
      best = b.size > max ? best : { blob: b, width: w, height: h, quality: 1, scale };
      if (b.size < min) { const nx = grow(scale, 1.25); if (nx === scale) break; scale = nx; continue; }
      scale *= 0.85; continue;
    }
    /* highest quality that still fits under max */
    const hit = await bestQualityAt(c, max, format);
    if (hit && hit.blob.size >= min) return result({ blob: hit.blob, width: w, height: h, quality: hit.quality, scale });
    if (hit) best = { blob: hit.blob, width: w, height: h, quality: hit.quality, scale };
    if (!hit) { scale *= 0.8; continue; }            /* too big even at low quality: shrink */
    const nx = grow(scale, 1.3);                      /* too small: grow, but never past the notice's size */
    if (nx === scale) break;
    scale = nx;
  }
  if (best) return result(best);
  /* nothing fitted even after shrinking: take the smallest honest attempt instead of the full size */
  const small = Math.min(320, Math.round(srcW * scale));
  const c2 = drawImage(img, { width: small, height: Math.round((srcH / srcW) * small), fit: 'stretch', rotate, bg });
  const tiny = await canvasToBlob(c2, format, 0.45);
  const fallback = { blob: tiny, width: small, height: Math.round((srcH / srcW) * small), quality: 0.45, scale: small / srcW };
  return tiny.size <= max ? result(fallback) : result({ ...fallback, overLimit: true });
}

/* ---------- PDF ---------- */
export async function pdfPageCount(bytes) {
  await ensurePdf();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const n = doc.numPages; await doc.destroy(); return n;
}

export async function renderPdfPages(bytes, { scale = 2, pages = null, onPage } = {}) {
  await ensurePdf();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const total = doc.numPages;
  const list = pages || Array.from({ length: Math.min(total, MAX_PAGES) }, (_, i) => i + 1);
  const out = [];
  for (const n of list) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale });
    const c = canvas(vp.width, vp.height, '#ffffff');
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    out.push({ page: n, canvas: c });
    onPage?.(n, total);
  }
  await doc.destroy();
  return { pages: out, total };
}

export async function imagesToPdf(items, { pageSize = 'a4', margin = 0, quality = 0.92, title = '' } = {}) {
  await ensurePdf();
  const doc = await L.PDFDocument.create();
  if (title) doc.setTitle(title);
  const A4 = [595.28, 841.89];
  for (const it of items) {
    const img = it.canvas || drawImage(it.image, { fit: 'stretch' });
    const jpg = await canvasToBlob(img, 'image/jpeg', quality);
    const emb = await doc.embedJpg(await toBytes(jpg));
    let pw, ph;
    if (pageSize === 'a4') { pw = A4[0]; ph = A4[1]; }
    else if (pageSize === 'a4-landscape') { pw = A4[1]; ph = A4[0]; }
    else { pw = emb.width + margin * 2; ph = emb.height + margin * 2; }
    const page = doc.addPage([pw, ph]);
    const availW = pw - margin * 2, availH = ph - margin * 2;
    const s = Math.min(availW / emb.width, availH / emb.height);
    const w = emb.width * s, h = emb.height * s;
    page.drawImage(emb, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  }
  return doc.save();
}

let PPTX_LIB = null, PPTX_SHOT = null;
async function pptxLibs() {
  if (!PPTX_LIB) PPTX_LIB = await import('../vendor/pptxjs.js');
  if (!PPTX_SHOT) PPTX_SHOT = await import('../vendor/modern-screenshot.mjs');
  if (!document.getElementById('pptxcss')) {
    const link = document.createElement('link');
    link.id = 'pptxcss'; link.rel = 'stylesheet';
    link.href = new URL('../vendor/pptxjs.css', import.meta.url).href;
    document.head.append(link);
    await new Promise((r) => { link.onload = r; link.onerror = r; setTimeout(r, 3000); });
  }
  return { lib: PPTX_LIB, shot: PPTX_SHOT };
}

export async function pptxToImages(file, { scale = 2, onStep } = {}) {
  const { lib, shot } = await pptxLibs();
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-20000px;top:0;width:1200px;background:#fff;';
  document.body.append(holder);
  try {
    const viewer = new lib.PptxViewer(holder, { mode: 'list' });
    await viewer.load(file);
    const wraps = [...holder.querySelectorAll('.pptxjs-slide-wrap')];
    if (!wraps.length) throw new Error('No slides were found in that file.');
    const slides = [];
    for (let i = 0; i < wraps.length; i++) {
      if (onStep) onStep(i + 1, wraps.length);
      const c = await shot.domToCanvas(wraps[i], { scale, backgroundColor: '#ffffff' });
      slides.push({ canvas: c, blob: await canvasToBlob(c, 'image/png'), width: c.width, height: c.height });
    }
    return { slides, count: slides.length };
  } finally { holder.remove(); }
}

export async function pptxToPdf(file, { scale = 2, onStep } = {}) {
  const r = await pptxToImages(file, { scale, onStep });
  const bytes = await imagesToPdf(r.slides, { pageSize: 'slide', quality: 0.9, title: String(file.name || 'slides').replace(/\.pptx$/i, '') });
  return { bytes, count: r.count };
}

let LATEX_WORKER = null;
async function latexWorker(onStep) {
  if (LATEX_WORKER) return LATEX_WORKER;
  if (onStep) onStep('Starting the LaTeX engine');
  const w = new Worker(new URL('../vendor/latex/swiftlatexpdftex.js', import.meta.url));
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('The LaTeX engine took too long to start.')), 180000);
    w.onmessage = (ev) => {
      const d = ev.data || {};
      if (d.result === 'ok' && !d.cmd) { clearTimeout(t); w.onmessage = null; resolve(); }
    };
    w.onerror = (ev) => { clearTimeout(t); reject(new Error('The LaTeX engine could not start: ' + String(ev.message || 'unknown error'))); };
  });
  w.postMessage({ cmd: 'settexliveurl', url: new URL('../texlive/', import.meta.url).href });
  LATEX_WORKER = w;
  return w;
}

export async function latexToPdf(source, { onStep } = {}) {
  const tex = String(source || '');
  if (!/\\documentclass/.test(tex)) throw new Error('That file has no \\documentclass line, so it is not a complete LaTeX document.');
  const w = await latexWorker(onStep);
  if (onStep) onStep('Typesetting');
  w.postMessage({ cmd: 'writefile', url: 'main.tex', src: tex });
  w.postMessage({ cmd: 'setmainfile', url: 'main.tex' });
  const res = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('The LaTeX engine did not finish in time.')), 180000);
    w.onmessage = (ev) => {
      const d = ev.data || {};
      if (d.cmd !== 'compile') return;
      clearTimeout(t); w.onmessage = null; resolve(d);
    };
    w.postMessage({ cmd: 'compilelatex' });
  });
  const log = String(res.log || '');
  if (res.status !== 0 || !res.pdf) {
    const tail = log.split('\n').filter((l) => l.trim()).slice(-8).join('\n');
    throw new Error('LaTeX could not typeset this file.' + (tail ? '\n\n' + tail : ''));
  }
  return { bytes: new Uint8Array(res.pdf), log };
}

let ORT_MOD = null, COLOUR_SESSION = null;
const COLOUR_MODEL_BYTES = 56619279;

async function ortLib() {
  if (!ORT_MOD) {
    const m = await import('../vendor/colour/ort.mjs');
    m.env.wasm.wasmPaths = new URL('../vendor/colour/', import.meta.url).href;
    m.env.wasm.numThreads = 1;
    m.env.logLevel = 'error';
    ORT_MOD = m;
  }
  return ORT_MOD;
}

export function colouriserReady() { return !!COLOUR_SESSION; }

export async function loadColouriser(onProgress) {
  if (COLOUR_SESSION) return true;
  const ort = await ortLib();
  const res = await fetch(new URL('../vendor/colour/ddcolor-int8.onnx', import.meta.url).href);
  if (!res.ok) throw new Error('The colouriser file could not be read from this site.');
  const total = Number(res.headers.get('content-length')) || COLOUR_MODEL_BYTES;
  const chunks = [];
  let got = 0;
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      if (onProgress) onProgress(got, total);
    }
  } else {
    const buf = new Uint8Array(await res.arrayBuffer());
    chunks.push(buf); got = buf.length;
    if (onProgress) onProgress(got, total);
  }
  const bytes = new Uint8Array(got);
  let off = 0;
  for (const c of chunks) { bytes.set(c, off); off += c.length; }
  COLOUR_SESSION = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  return true;
}

const srgbToLinear = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const linearToSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

function rgbToLab(r, g, b) {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.950456;
  const Y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.088754;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labToRgb(L, a, b) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.950456, Y = inv(fy), Z = inv(fz) * 1.088754;
  const R = X * 3.2406 + Y * -1.5372 + Z * -0.4986;
  const G = X * -0.9689 + Y * 1.8758 + Z * 0.0415;
  const B = X * 0.0557 + Y * -0.2040 + Z * 1.0570;
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(linearToSrgb(Math.max(0, Math.min(1, v))) * 255)));
  return [clamp(R), clamp(G), clamp(B)];
}

export async function colouriseImage(file, { onProgress, onStep } = {}) {
  if (onStep) onStep('Loading the colouriser');
  await loadColouriser(onProgress);
  const ort = await ortLib();
  if (onStep) onStep('Reading the picture');
  const url = URL.createObjectURL(file);
  let img;
  try { img = await loadImage(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const big = canvas(W, H);
  const bg = big.getContext('2d');
  bg.drawImage(img, 0, 0);
  const src = bg.getImageData(0, 0, W, H);
  const Lfull = new Float32Array(W * H);
  const small = canvas(512, 512);
  const sg = small.getContext('2d');
  sg.drawImage(img, 0, 0, 512, 512);
  const sd = sg.getImageData(0, 0, 512, 512).data;
  const input = new Float32Array(3 * 512 * 512);
  for (let i = 0, p = 0; i < 512 * 512; i++, p += 4) {
    const L = rgbToLab(sd[p] / 255, sd[p + 1] / 255, sd[p + 2] / 255)[0];
    const grey = labToRgb(L, 0, 0);
    input[i] = grey[0] / 255;
    input[512 * 512 + i] = grey[1] / 255;
    input[2 * 512 * 512 + i] = grey[2] / 255;
  }
  for (let i = 0, p = 0; i < W * H; i++, p += 4) {
    Lfull[i] = rgbToLab(src.data[p] / 255, src.data[p + 1] / 255, src.data[p + 2] / 255)[0];
  }
  if (onStep) onStep('Colouring, this takes a few seconds');
  const feeds = {};
  feeds[COLOUR_SESSION.inputNames[0]] = new ort.Tensor('float32', input, [1, 3, 512, 512]);
  const out = await COLOUR_SESSION.run(feeds);
  const ab = out[COLOUR_SESSION.outputNames[0]];
  const abData = ab.data;
  const abCanvas = canvas(512, 512);
  const ag = abCanvas.getContext('2d');
  const abImg = ag.createImageData(512, 512);
  for (let i = 0; i < 512 * 512; i++) {
    abImg.data[i * 4] = Math.max(0, Math.min(255, Math.round(abData[i] + 128)));
    abImg.data[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(abData[512 * 512 + i] + 128)));
    abImg.data[i * 4 + 2] = 0;
    abImg.data[i * 4 + 3] = 255;
  }
  ag.putImageData(abImg, 0, 0);
  const scaled = canvas(W, H);
  const scg = scaled.getContext('2d');
  scg.imageSmoothingEnabled = true;
  scg.drawImage(abCanvas, 0, 0, W, H);
  const abFull = scg.getImageData(0, 0, W, H).data;
  const outCanvas = canvas(W, H);
  const og = outCanvas.getContext('2d');
  const outImg = og.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const a = abFull[i * 4] - 128;
    const b = abFull[i * 4 + 1] - 128;
    const rgb = labToRgb(Lfull[i], a, b);
    outImg.data[i * 4] = rgb[0];
    outImg.data[i * 4 + 1] = rgb[1];
    outImg.data[i * 4 + 2] = rgb[2];
    outImg.data[i * 4 + 3] = 255;
  }
  og.putImageData(outImg, 0, 0);
  if (onStep) onStep('Saving');
  const blob = await canvasToBlob(outCanvas, 'image/jpeg', 0.92);
  return { blob, canvas: outCanvas, width: W, height: H };
}

export async function mergePdfs(byteArrays) {
  await ensurePdf();
  const out = await L.PDFDocument.create();
  for (const b of byteArrays) {
    const src = await L.PDFDocument.load(b, { ignoreEncryption: true });
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return out.save();
}

export function parseRanges(text, total) {
  const out = [];
  for (const part of String(text).split(',')) {
    const p = part.trim(); if (!p) continue;
    const m = p.match(/^(\d+)\s*(?:-\s*(\d+))?$/);
    if (!m) throw new Error('Use page numbers like 1-3, 5, 8-10.');
    const a = parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : a;
    if (a < 1 || b > total || a > b) throw new Error('Page range ' + p + ' is outside 1-' + total + '.');
    out.push({ from: a, to: b });
  }
  if (!out.length) throw new Error('Enter at least one page or range.');
  return out;
}

export async function splitPdf(bytes, ranges, baseName = 'document') {
  await ensurePdf();
  const src = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = [];
  for (const r of ranges) {
    const doc = await L.PDFDocument.create();
    const idx = [];
    for (let i = r.from; i <= r.to; i++) idx.push(i - 1);
    const pages = await doc.copyPages(src, idx);
    pages.forEach((p) => doc.addPage(p));
    out.push({ name: baseName + '-p' + r.from + (r.to !== r.from ? '-' + r.to : '') + '.pdf', bytes: await doc.save() });
  }
  return out;
}

export async function pdfToImages(bytes, { dpi = 150, format = 'image/jpeg', quality = 0.9, pages = null, onPage } = {}) {
  const scale = dpi / 72;
  const { pages: rendered } = await renderPdfPages(bytes, { scale, pages, onPage });
  const out = [];
  const ext = format === 'image/png' ? '.png' : format === 'image/webp' ? '.webp' : '.jpg';
  for (const p of rendered) out.push({ name: 'page-' + String(p.page).padStart(2, '0') + ext, blob: await canvasToBlob(p.canvas, format, quality), page: p.page });
  return out;
}

/* Rasterising PDF compression: renders each page, rebuilds the PDF, steps down until under the limit.
   Every rebuilt page keeps the source page's own box in points (an A4 page stays 595x842 pt), so the
   file still prints at actual size; only the picture inside the page gets coarser. */
export async function compressPdfToMax(bytes, { maxKB, quality = 0.75, onStep, onPage } = {}) {
  await ensurePdf();
  const target = Math.floor(kb(maxKB) * 0.97);
  const ladders = [[150, 0.8], [120, 0.7], [110, 0.6], [96, 0.6], [96, 0.5], [80, 0.5], [72, 0.45], [60, 0.4], [50, 0.35]];
  let last = null;
  for (let pass = 0; pass < ladders.length; pass++) {
    const [dpi, q] = ladders[pass];
    const scale = dpi / 72;
    const { pages } = await renderPdfPages(bytes, { scale, onPage: (n, total) => onPage?.({ pass: pass + 1, passes: ladders.length, page: n, total, dpi }) });
    const doc = await L.PDFDocument.create();
    let box = null;
    for (const p of pages) {
      const jpg = await canvasToBlob(p.canvas, 'image/jpeg', q);
      const emb = await doc.embedJpg(await toBytes(jpg));
      const wPt = Math.round((p.canvas.width / scale) * 100) / 100, hPt = Math.round((p.canvas.height / scale) * 100) / 100;
      const page = doc.addPage([wPt, hPt]);
      page.drawImage(emb, { x: 0, y: 0, width: wPt, height: hPt });
      if (!box) box = [wPt, hPt];
    }
    const out = await doc.save();
    last = { bytes: out, dpi, quality: q, pageBox: box };
    onStep?.({ pass: pass + 1, passes: ladders.length, dpi, quality: q, size: out.length, pageBox: box });
    if (out.length <= target) return { ...last, overLimit: false };
  }
  return { ...last, overLimit: true };
}

export async function stripPdfMetadata(bytes, { title = '', author = '', subject = '', keywords = '' } = {}) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  doc.setTitle(title); doc.setAuthor(author); doc.setSubject(subject); doc.setKeywords(keywords ? keywords.split(',') : []);
  doc.setProducer(''); doc.setCreator('');
  return doc.save();
}

export async function watermarkPdf(bytes, { text = 'SAMPLE', opacity = 0.18, size = 60, rotation = 45, color = [0.85, 0.1, 0.1] } = {}) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(L.StandardFonts.HelveticaBold);
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: width / 2 - (tw / 2) * Math.cos((rotation * Math.PI) / 180),
      y: height / 2 - size / 3,
      size, font, rotate: L.degrees(rotation), opacity,
      color: L.rgb(color[0], color[1], color[2]),
    });
  }
  return doc.save();
}

/* ---------- Photo + signature sheet ---------- */
export async function photoSignatureSheet({ photo, signature, name = '', date = '', dpi = 150, signatureBox = [520, 150] } = {}) {
  const A4 = [8.27, 11.69];
  const c = canvas(A4[0] * dpi, A4[1] * dpi, '#ffffff');
  const ctx = c.getContext('2d');
  const S = dpi; /* px per inch */
  ctx.fillStyle = '#111'; ctx.font = 'bold ' + Math.round(0.22 * S) + 'px system-ui, sans-serif';
  ctx.fillText('Photo & Signature sheet', 0.9 * S, 1.1 * S);
  ctx.font = Math.round(0.14 * S) + 'px system-ui, sans-serif'; ctx.fillStyle = '#555';
  if (name) ctx.fillText(name, 0.9 * S, 1.4 * S);
  if (date) ctx.fillText('Date: ' + date, 0.9 * S + 3.2 * S, 1.4 * S);

  /* photo box 35x45 mm */
  const pw = 1.378 * S, ph = 1.772 * S;
  const blockW = pw + 0.8 * S + signatureBox[0];
  const px = Math.max(0.9 * S, (A4[0] * S - blockW) / 2), py = 2.1 * S;
  ctx.strokeStyle = '#bbb'; ctx.setLineDash([6, 6]); ctx.strokeRect(px, py, pw, ph); ctx.setLineDash([]);
  if (photo) {
    const img = await loadImage(photo);
    const cov = drawImage(img, { width: pw, height: ph, fit: 'cover' });
    ctx.drawImage(cov, px, py);
  } else { ctx.fillStyle = '#f4f4f4'; ctx.fillRect(px, py, pw, ph); }
  ctx.fillStyle = '#888'; ctx.font = Math.round(0.1 * S) + 'px system-ui, sans-serif';
  ctx.fillText('Photo 35 × 45 mm', px, py + ph + 0.25 * S);

  /* signature box */
  const sw = signatureBox[0], sh = signatureBox[1], sx = px + pw + 0.8 * S, sy = py + ph - sh;
  ctx.strokeStyle = '#bbb'; ctx.setLineDash([6, 6]); ctx.strokeRect(sx, sy, sw, sh); ctx.setLineDash([]);
  if (signature) {
    const sig = await loadImage(signature);
    const fit = drawImage(sig, { width: sw, height: sh, fit: 'contain', bg: '#ffffff' });
    ctx.drawImage(fit, sx, sy);
  }
  ctx.fillStyle = '#888'; ctx.fillText('Signature', sx, sy + sh + 0.25 * S);

  ctx.fillStyle = '#999'; ctx.font = Math.round(0.09 * S) + 'px system-ui, sans-serif';
  ctx.fillText('Printed from FormReady - check the official notice for exact photo and signature rules.', 0.9 * S, A4[1] * S - 0.7 * S);
  return c;
}



/* ---------- image extras ---------- */
export function applyFilters(img, { brightness = 100, contrast = 100, saturation = 100, grayscale = 0, sepia = 0, blur = 0, invert = 0 } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w, h, '#ffffff'), ctx = c.getContext('2d');
  const parts = [];
  if (brightness !== 100) parts.push(`brightness(${brightness}%)`);
  if (contrast !== 100) parts.push(`contrast(${contrast}%)`);
  if (saturation !== 100) parts.push(`saturate(${saturation}%)`);
  if (grayscale) parts.push(`grayscale(${grayscale}%)`);
  if (sepia) parts.push(`sepia(${sepia}%)`);
  if (invert) parts.push(`invert(${invert}%)`);
  if (blur) parts.push(`blur(${blur}px)`);
  if (parts.length) ctx.filter = parts.join(' ');
  ctx.drawImage(img, 0, 0);
  return c;
}

export function addBorder(img, { pad = 24, color = '#ffffff', shadow = false } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w + pad * 2, h + pad * 2, color), ctx = c.getContext('2d');
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4; }
  ctx.drawImage(img, pad, pad);
  return c;
}

export function watermarkImage(img, { text = 'SAMPLE', opacity = 0.25, size = null, rotation = -30, color = '#ffffff' } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w, h, '#ffffff'), ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const fs = size || Math.max(18, Math.round(Math.min(w, h) * 0.09));
  ctx.save();
  ctx.globalAlpha = opacity; ctx.fillStyle = color;
  ctx.font = '700 ' + fs + 'px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.translate(w / 2, h / 2); ctx.rotate((rotation * Math.PI) / 180);
  const tw = ctx.measureText(text).width;
  const stepX = tw + fs * 2, stepY = fs * 3.4;
  for (let y = -h; y < h; y += stepY) for (let x = -w; x < w; x += stepX) ctx.fillText(text, x, y);
  ctx.restore();
  return c;
}

export function mergeImages(images, { mode = 'vertical', gap = 12, bg = '#ffffff', cols = 2, cellW = 900 } = {}) {
  const dims = images.map((i) => ({ w: i.naturalWidth || i.width, h: i.naturalHeight || i.height }));
  let c;
  if (mode === 'horizontal') {
    const H = Math.max(...dims.map((d) => d.h));
    const W = dims.reduce((a, d) => a + Math.round((d.w * H) / d.h), 0) + gap * (images.length - 1);
    c = canvas(W, H, bg);
    let x = 0;
    images.forEach((img, i) => { const h = H, w = Math.round((dims[i].w * H) / dims[i].h); c.getContext('2d').drawImage(img, x, 0, w, h); x += w + gap; });
  } else if (mode === 'vertical') {
    const W = Math.max(...dims.map((d) => d.w));
    const H = dims.reduce((a, d) => a + Math.round((d.h * W) / d.w), 0) + gap * (images.length - 1);
    c = canvas(W, H, bg);
    let y = 0;
    images.forEach((img, i) => { const w = W, h = Math.round((dims[i].h * W) / dims[i].w); c.getContext('2d').drawImage(img, 0, y, w, h); y += h + gap; });
  } else {
    const rows = Math.ceil(images.length / cols);
    const cellH = Math.round(cellW * 1.0);
    c = canvas(cols * cellW + gap * (cols - 1), rows * cellH + gap * (rows - 1), bg);
    images.forEach((img, i) => {
      const r = Math.floor(i / cols), k = i % cols;
      const fit = drawImage(img, { width: cellW, height: cellH, fit: 'contain', bg });
      c.getContext('2d').drawImage(fit, k * (cellW + gap), r * (cellH + gap));
    });
  }
  return c;
}

export async function faviconSet(img) {
  const sizes = [16, 32, 48, 64, 128, 180, 192, 256, 512];
  const out = [];
  for (const s of sizes) {
    const c = drawImage(img, { width: s, height: s, fit: 'cover' });
    out.push({ name: 'icon-' + s + '.png', blob: await canvasToBlob(c, 'image/png') });
  }
  return out;
}

export function paletteOf(img, n = 8) {
  const c = drawImage(img, { width: 160, height: 160, fit: 'stretch' });
  const data = c.getContext('2d').getImageData(0, 0, 160, 160).data;
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] & 0xf8, g = data[i + 1] & 0xf8, b = data[i + 2] & 0xf8;
    const k = (r << 16) | (g << 8) | b;
    buckets.set(k, (buckets.get(k) || 0) + 1);
  }
  const top = [...buckets.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  const hex = (k) => '#' + k.toString(16).padStart(6, '0');
  const strip = canvas(n * 120, 140, '#ffffff'), ctx = strip.getContext('2d');
  top.forEach(([k, count], i) => {
    ctx.fillStyle = hex(k); ctx.fillRect(i * 120, 0, 120, 110);
    ctx.fillStyle = '#111'; ctx.font = '14px system-ui'; ctx.fillText(hex(k), i * 120 + 8, 130);
  });
  return { colors: top.map(([k, count]) => ({ hex: hex(k), count })), strip };
}

export function compareImages(a, b, { gap = 16, bg = '#ffffff' } = {}) {
  const W = Math.max(a.naturalWidth || a.width, b.naturalWidth || b.width);
  const H = Math.max(a.naturalHeight || a.height, b.naturalHeight || b.height);
  const c = canvas(W * 2 + gap, H, bg), ctx = c.getContext('2d');
  ctx.drawImage(a, 0, 0, W, H);
  ctx.drawImage(b, W + gap, 0, W, H);
  return c;
}

export function redactImage(img, boxes, { color = '#000000' } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w, h, '#ffffff'), ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  ctx.fillStyle = color;
  for (const b of boxes || []) ctx.fillRect(Math.round(b.x), Math.round(b.y), Math.max(1, Math.round(b.w)), Math.max(1, Math.round(b.h)));
  return c;
}

/* ---------- PDF extras ---------- */
export async function organizePdf(bytes, { order = '', remove = '', rotate = 0 } = {}) {
  await ensurePdf();
  const src = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const drop = new Set();
  for (const r of remove ? parseRanges(remove, total) : []) for (let i = r.from; i <= r.to; i++) drop.add(i);
  let idx;
  if (order && order.trim()) {
    idx = [];
    for (const r of parseRanges(order, total)) for (let i = r.from; i <= r.to; i++) if (!drop.has(i)) idx.push(i - 1);
  } else {
    idx = Array.from({ length: total }, (_, i) => i).filter((i) => !drop.has(i + 1));
  }
  if (!idx.length) throw new Error('Every page was removed. Check the page numbers.');
  const out = await L.PDFDocument.create();
  const pages = await out.copyPages(src, idx);
  pages.forEach((p, i) => {
    if (rotate) p.setRotation(L.degrees((p.getRotation().angle + rotate) % 360));
    out.addPage(p);
  });
  return out.save();
}

const MM = 2.834645669;
const PAGE_SIZES = { a4: [595.28, 841.89], a4l: [841.89, 595.28], letter: [612, 792], a5: [419.53, 595.28] };

export async function pdfSurgery(bytes, { action = 'reorder', order = '', remove = '', duplicate = '', rotate = 0 } = {}) {
  await ensurePdf();
  const src = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const idxOf = (text) => {
    const list = [];
    for (const r of parseRanges(text, total)) for (let i = r.from; i <= r.to; i++) list.push(i - 1);
    return list;
  };
  const all = Array.from({ length: total }, (_, i) => i);
  let idx;
  if (action === 'extract') idx = idxOf(order);
  else if (action === 'delete') { const drop = new Set(idxOf(remove)); idx = all.filter((i) => !drop.has(i)); }
  else if (action === 'odd') idx = all.filter((i) => i % 2 === 0);
  else if (action === 'even') idx = all.filter((i) => i % 2 === 1);
  else if (action === 'reverse') idx = all.slice().reverse();
  else if (action === 'duplicate') idx = all.concat(idxOf(duplicate));
  else { const drop = new Set(idxOf(remove)); idx = (order.trim() ? idxOf(order) : all).filter((i) => !drop.has(i)); }
  if (!idx.length) throw new Error('No pages left. Check the page numbers.');
  const out = await L.PDFDocument.create();
  const pages = await out.copyPages(src, idx);
  pages.forEach((p) => {
    if (rotate) p.setRotation(L.degrees((p.getRotation().angle + rotate) % 360));
    out.addPage(p);
  });
  return out.save();
}

export async function pdfNup(bytes, { perSheet = 2, booklet = false, margin = 18, gap = 10 } = {}) {
  await ensurePdf();
  const src = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = src.getPages();
  const n = pages.length;
  if (!n) throw new Error('That PDF has no pages.');
  const per = Math.max(2, Math.min(9, perSheet));
  const cols = per <= 2 ? 2 : per <= 4 ? 2 : 3;
  const rows = Math.ceil(per / cols);
  const out = await L.PDFDocument.create();
  const embedded = await out.embedPages(pages);
  let order = embedded.map((_, i) => i);
  if (booklet) order = order.slice(0, Math.ceil(n / 2) * 2);
  const [pw, ph] = PAGE_SIZES.a4l;
  const cellW = (pw - margin * 2 - gap * (cols - 1)) / cols;
  const cellH = (ph - margin * 2 - gap * (rows - 1)) / rows;
  if (booklet) {
    const half = Math.ceil(order.length / 2);
    for (let i = 0; i < half; i++) {
      const left = order[i], right = order[order.length - 1 - i];
      const page = out.addPage([pw, ph]);
      [[left, 0], [right, 1]].forEach(([pi, slot]) => {
        const emb = embedded[pi];
        if (!emb) return;
        const k = Math.min(cellW / emb.width, cellH / emb.height);
        const w = emb.width * k, h = emb.height * k;
        page.drawPage(emb, { x: margin + slot * (cellW + gap) + (cellW - w) / 2, y: margin + (cellH - h) / 2, width: w, height: h });
      });
    }
  } else {
    for (let s = 0; s < order.length; s += per) {
      const page = out.addPage([pw, ph]);
      order.slice(s, s + per).forEach((pi, k) => {
        const emb = embedded[pi];
        const cx = k % cols, cy = rows - 1 - Math.floor(k / cols);
        const k2 = Math.min(cellW / emb.width, cellH / emb.height);
        const w = emb.width * k2, h = emb.height * k2;
        page.drawPage(emb, { x: margin + cx * (cellW + gap) + (cellW - w) / 2, y: margin + cy * (cellH + gap) + (cellH - h) / 2, width: w, height: h });
      });
    }
  }
  return out.save();
}

export async function mergeScansPdf(aBytes, bBytes, { startWith = 'a' } = {}) {
  await ensurePdf();
  const a = await L.PDFDocument.load(aBytes, { ignoreEncryption: true });
  const b = await L.PDFDocument.load(bBytes, { ignoreEncryption: true });
  const na = a.getPageCount(), nb = b.getPageCount();
  const out = await L.PDFDocument.create();
  const steps = [];
  for (let i = 0; i < Math.max(na, nb); i++) {
    const pair = startWith === 'a' ? [['a', i], ['b', i]] : [['b', i], ['a', i]];
    for (const [which, k] of pair) {
      if (which === 'a' && k < na) steps.push(['a', k]);
      if (which === 'b' && k < nb) steps.push(['b', k]);
    }
  }
  for (const [which, k] of steps) {
    const [p] = await out.copyPages(which === 'a' ? a : b, [k]);
    out.addPage(p);
  }
  return out.save();
}

export async function cropPdf(bytes, { top = 0, bottom = 0, left = 0, right = 0 } = {}) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  for (const p of doc.getPages()) {
    const { width, height } = p.getSize();
    const x = left * MM, y = bottom * MM;
    const w = width - (left + right) * MM, h = height - (top + bottom) * MM;
    if (w < 20 || h < 20) throw new Error('Those margins are bigger than the page itself.');
    p.setCropBox(x, y, w, h);
  }
  return doc.save();
}

export async function resizePdfPages(bytes, { pageSize = 'a4', fit = 'fit', margin = 0 } = {}) {
  await ensurePdf();
  const src = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = src.getPages();
  if (!pages.length) throw new Error('That PDF has no pages.');
  const out = await L.PDFDocument.create();
  const embedded = await out.embedPages(pages);
  embedded.forEach((emb) => {
    let pw, ph;
    if (pageSize === 'keep') { pw = emb.width + margin * 2 * MM; ph = emb.height + margin * 2 * MM; }
    else if (pageSize === 'auto') { const land = emb.width > emb.height; [pw, ph] = land ? PAGE_SIZES.a4l : PAGE_SIZES.a4; }
    else [pw, ph] = PAGE_SIZES[pageSize] || PAGE_SIZES.a4;
    const availW = pw - margin * 2 * MM, availH = ph - margin * 2 * MM;
    const k = fit === 'stretch' ? null : Math.min(availW / emb.width, availH / emb.height);
    const w = k ? emb.width * k : availW, h = k ? emb.height * k : availH;
    const page = out.addPage([pw, ph]);
    page.drawPage(emb, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  });
  return out.save();
}

export async function flattenPdfForm(bytes) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const count = form.getFields().length;
  if (count) form.flatten();
  return { bytes: await doc.save(), fields: count };
}

export async function pdfToText(bytes, { onPage } = {}) {
  await ensurePdf();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const line = content.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
    out.push('--- Page ' + n + ' ---\n' + line);
    onPage?.(n, doc.numPages);
  }
  await doc.destroy();
  return out.join('\n\n');
}

export async function addPageNumbers(bytes, { position = 'bottom-center', start = 1, size = 10 } = {}) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  const pages = doc.getPages();
  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const label = String(start + i);
    const tw = font.widthOfTextAtSize(label, size);
    const x = position.includes('left') ? 36 : position.includes('right') ? width - 36 - tw : (width - tw) / 2;
    const y = position.startsWith('top') ? height - 36 : 24;
    page.drawText(label, { x, y, size, font, color: L.rgb(0.15, 0.15, 0.15) });
  });
  return doc.save();
}

export async function stampImageOnPdf(bytes, image, { page = 'last', corner = 'bottom-right', widthMm = 45, marginMm = 12 } = {}) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const img = (image && typeof image === 'object' && (image.getContext || image.naturalWidth)) ? image : await loadImage(image);
  const c = drawImage(img, { fit: 'contain', bg: '#ffffff' });
  const png = await canvasToBlob(c, 'image/png');
  const emb = await doc.embedPng(await toBytes(png));
  const pages = doc.getPages();
  const targets = page === 'all' ? pages : page === 'first' ? [pages[0]] : [pages[pages.length - 1]];
  const MM = 72 / 25.4;
  const w = widthMm * MM, h = (emb.height / emb.width) * w, m = marginMm * MM;
  for (const p of targets) {
    const { width, height } = p.getSize();
    const x = corner.includes('left') ? m : width - w - m;
    const y = corner.includes('top') ? height - h - m : m;
    p.drawImage(emb, { x, y, width: w, height: h });
  }
  return doc.save();
}

/* ---------- B2: stamps, redaction, inspectors ---------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(d = new Date(), fmt = 'dd-mm-yyyy') {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  const mon = MONTHS[d.getMonth()];
  return fmt === 'dd/mm/yyyy' ? `${dd}/${mm}/${yyyy}`
    : fmt === 'dd Mon yyyy' ? `${dd} ${mon} ${yyyy}`
    : fmt === 'Mon dd, yyyy' ? `${mon} ${dd}, ${yyyy}`
    : `${dd}-${mm}-${yyyy}`;
}

export async function stampHeaderFooter(bytes, { headerLeft = '', headerRight = '', footerLeft = '', footerRight = '', addDate = false, dateFormat = 'dd-mm-yyyy', size = 9, skipFirst = false } = {}) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  const date = addDate ? formatDate(new Date(), dateFormat) : '';
  const m = 36;
  const col = L.rgb(0.22, 0.22, 0.22);
  doc.getPages().forEach((page, i) => {
    if (skipFirst && i === 0) return;
    const { width, height } = page.getSize();
    const put = (text, right, top) => {
      if (!text) return;
      const tw = font.widthOfTextAtSize(text, size);
      page.drawText(text, { x: right ? width - m - tw : m, y: top ? height - m : m, size, font, color: col });
    };
    let hr = headerRight, fr = footerRight;
    if (date) {
      if (!hr) hr = date;
      else if (!fr) fr = date;
      else fr = fr + '  \u00b7  ' + date;
    }
    put(headerLeft, false, true);
    put(hr, true, true);
    put(footerLeft, false, false);
    put(fr, true, false);
  });
  return doc.save();
}

export async function batesNumbers(bytes, { prefix = '', suffix = '', start = 1, digits = 6, position = 'bottom-right', size = 9, skipFirst = false } = {}) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  const m = 36;
  doc.getPages().forEach((page, i) => {
    if (skipFirst && i === 0) return;
    const { width, height } = page.getSize();
    const label = prefix + String(start + i).padStart(digits, '0') + suffix;
    const tw = font.widthOfTextAtSize(label, size);
    const x = position.includes('left') ? m : position.includes('right') ? width - m - tw : (width - tw) / 2;
    const y = position.startsWith('top') ? height - m : m;
    page.drawText(label, { x, y, size, font, color: L.rgb(0.1, 0.1, 0.1) });
  });
  return doc.save();
}

/* Real redaction: every page is rendered, the boxes are burnt into the picture, and the
   PDF is rebuilt from pictures, so the hidden words are not sitting underneath as text. */
export async function redactPdf(bytes, { boxes = [], dpi = 150, pages = null } = {}) {
  await ensurePdf();
  if (!boxes.length) throw new Error('Draw at least one box over the part you want to hide.');
  const scale = dpi / 72;
  const { pages: rendered } = await renderPdfPages(bytes, { scale, pages });
  const doc = await L.PDFDocument.create();
  for (const p of rendered) {
    const wPt = p.canvas.width / scale, hPt = p.canvas.height / scale;
    const ctx = p.canvas.getContext('2d');
    ctx.fillStyle = '#000000';
    for (const b of boxes) {
      if (b.page && b.page !== p.page) continue;
      ctx.fillRect(b.x * scale, b.y * scale, b.w * scale, b.h * scale);
    }
    const jpg = await canvasToBlob(p.canvas, 'image/jpeg', 0.92);
    const emb = await doc.embedJpg(await toBytes(jpg));
    const page = doc.addPage([wPt, hPt]);
    page.drawImage(emb, { x: 0, y: 0, width: wPt, height: hPt });
  }
  const out = await doc.save();
  return { bytes: out, pages: rendered.length, boxes: boxes.length };
}

export async function pdfPagesText(bytes) {
  await ensurePdf();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    out.push(content.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim());
  }
  await doc.destroy();
  return out;
}

export async function comparePdfs(aBytes, bBytes) {
  const [a, b] = [await pdfPagesText(aBytes), await pdfPagesText(bBytes)];
  const lines = [];
  const max = Math.max(a.length, b.length);
  const diffs = [];
  for (let i = 0; i < max; i++) {
    const at = a[i], bt = b[i];
    if (at == null) diffs.push({ page: i + 1, kind: 'only in second file' });
    else if (bt == null) diffs.push({ page: i + 1, kind: 'only in first file' });
    else if (at !== bt) {
      const aw = at.split(' '), bw = bt.split(' ');
      let first = 0;
      while (first < aw.length && first < bw.length && aw[first] === bw[first]) first++;
      let tail = 0;
      while (tail < aw.length - first && tail < bw.length - first && aw[aw.length - 1 - tail] === bw[bw.length - 1 - tail]) tail++;
      const aMid = aw.slice(first, aw.length - tail).join(' ');
      const bMid = bw.slice(first, bw.length - tail).join(' ');
      diffs.push({ page: i + 1, kind: 'text differs', a: aMid.slice(0, 220), b: bMid.slice(0, 220) });
    }
  }
  lines.push('First file: ' + a.length + ' page(s)');
  lines.push('Second file: ' + b.length + ' page(s)');
  lines.push(diffs.length ? diffs.length + ' page(s) differ' : 'The text on every page matches.');
  for (const d of diffs) {
    lines.push('');
    lines.push('Page ' + d.page + ': ' + d.kind);
    if (d.a != null) lines.push('  first file : ' + (d.a || '(nothing here)'));
    if (d.b != null) lines.push('  second file: ' + (d.b || '(nothing here)'));
  }
  lines.push('');
  lines.push('This compares the text, not the look. A changed logo or a moved picture will not show up here.');
  return { report: lines.join('\n'), differing: diffs.length, pagesA: a.length, pagesB: b.length };
}

export async function inspectPdf(bytes) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const pdfjsDoc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const header = String.fromCharCode(...bytes.slice(0, 8)).replace(/\s+$/, '');
  const sizes = new Map();
  const fonts = new Set();
  let words = 0, chars = 0;
  const images = [];
  for (let n = 1; n <= pdfjsDoc.numPages; n++) {
    const page = await pdfjsDoc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const key = Math.round(vp.width) + ' x ' + Math.round(vp.height) + ' pt';
    sizes.set(key, (sizes.get(key) || 0) + 1);
    const tc = await page.getTextContent();
    for (const st of Object.values(tc.styles || {})) if (st.fontFamily) fonts.add(st.fontFamily);
    const text = tc.items.map((i) => i.str).join(' ');
    const w = text.trim() ? text.trim().split(/\s+/).length : 0;
    words += w; chars += text.length;
  }
  await pdfjsDoc.destroy();
  for (const page of doc.getPages()) {
    const res = page.node.Resources();
    const xo = res && res.lookup(L.PDFName.of('XObject'), L.PDFDict);
    if (!xo) continue;
    for (const [, ref] of xo.entries()) {
      const s = doc.context.lookup(ref);
      if (!s || !s.dict) continue;
      const sub = s.dict.get(L.PDFName.of('Subtype'));
      if (!sub || sub.toString() !== '/Image') continue;
      const f = s.dict.get(L.PDFName.of('Filter'));
      const filter = f ? (f.toString().replace(/[[\]/]/g, '')) : 'none';
      const w = s.dict.get(L.PDFName.of('Width'));
      const h = s.dict.get(L.PDFName.of('Height'));
      images.push((w ? w.toString() : '?') + ' x ' + (h ? h.toString() : '?') + ' · ' + filter);
    }
  }
  const meta = {
    Title: doc.getTitle(), Author: doc.getAuthor(), Subject: doc.getSubject(),
    Keywords: doc.getKeywords(), Creator: doc.getCreator(), Producer: doc.getProducer(),
  };
  let attachments = 0;
  try {
    const names = doc.catalog.lookup(L.PDFName.of('Names'), L.PDFDict);
    const ef = names && names.lookup(L.PDFName.of('EmbeddedFiles'), L.PDFDict);
    if (ef) { const arr = ef.lookup(L.PDFName.of('Names'), L.PDFArray); if (arr) attachments = Math.floor(arr.size() / 2); }
  } catch {}
  const lines = [];
  lines.push('Pages: ' + doc.getPageCount());
  lines.push('File size: ' + fmtKB(bytes.length));
  lines.push('PDF version: ' + (header.startsWith('%PDF-') ? header.slice(5) : 'unknown'));
  lines.push('Encrypted: ' + (doc.isEncrypted ? 'yes' : 'no'));
  lines.push('Words: ' + words + ' · characters: ' + chars);
  lines.push('');
  lines.push('Page sizes:');
  for (const [k, v] of sizes) lines.push('  ' + k + ' (' + v + ' page' + (v === 1 ? '' : 's') + ')');
  lines.push('');
  lines.push('Fonts used: ' + (fonts.size ? [...fonts].join(', ') : 'none found (the pages may be pictures)'));
  lines.push('');
  lines.push('Pictures: ' + images.length);
  for (const i of images.slice(0, 20)) lines.push('  ' + i);
  if (images.length > 20) lines.push('  ... and ' + (images.length - 20) + ' more');
  lines.push('');
  lines.push('Attachments: ' + attachments);
  lines.push('');
  lines.push('Document properties:');
  for (const [k, v] of Object.entries(meta)) lines.push('  ' + k + ': ' + (v && String(v).trim() ? String(v) : '(empty)'));
  return { report: lines.join('\n'), pages: doc.getPageCount(), images: images.length, words, fonts: [...fonts] };
}

export async function extractPdfImages(bytes) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = [];
  const seen = new Set();
  let pageNo = 0;
  for (const page of doc.getPages()) {
    pageNo++;
    const res = page.node.Resources();
    const xo = res && res.lookup(L.PDFName.of('XObject'), L.PDFDict);
    if (!xo) continue;
    let k = 0;
    for (const [, ref] of xo.entries()) {
      const s = doc.context.lookup(ref);
      if (!s || !s.dict) continue;
      const sub = s.dict.get(L.PDFName.of('Subtype'));
      if (!sub || sub.toString() !== '/Image') continue;
      k++;
      const key = ref.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      const raw = s.contents;
      if (!raw || !raw.length) continue;
      const f = s.dict.get(L.PDFName.of('Filter'));
      const filter = f ? f.toString() : '';
      const W = s.dict.get(L.PDFName.of('Width'));
      const H = s.dict.get(L.PDFName.of('Height'));
      const width = W ? +W.toString() : 0, height = H ? +H.toString() : 0;
      const tag = 'p' + pageNo + '-image' + k;
      try {
        if (filter.includes('DCTDecode')) {
          out.push({ name: tag + '.jpg', bytes: raw, type: 'image/jpeg' });
        } else if (filter.includes('FlateDecode') && width && height) {
          const ds = new DecompressionStream('deflate');
          const buf = await new Response(new Blob([raw]).stream().pipeThrough(ds)).arrayBuffer();
          const px = new Uint8Array(buf);
          const cs = s.dict.get(L.PDFName.of('ColorSpace'));
          let csName = cs ? cs.toString() : '/DeviceRGB';
          let n = csName.includes('Gray') ? 1 : csName.includes('CMYK') ? 4 : 3;
          const c = canvas(width, height, '#ffffff');
          const ctx = c.getContext('2d');
          const imgData = ctx.createImageData(width, height);
          const need = width * height * n;
          if (px.length >= need) {
            for (let i = 0, j = 0; i < width * height; i++) {
              const o = i * n;
              let r, g, b;
              if (n === 1) { r = g = b = px[o]; }
              else if (n === 4) { const cc = px[o] / 255, m = px[o + 1] / 255, y = px[o + 2] / 255, kk = px[o + 3] / 255; r = 255 * (1 - cc) * (1 - kk); g = 255 * (1 - m) * (1 - kk); b = 255 * (1 - y) * (1 - kk); }
              else { r = px[o]; g = px[o + 1]; b = px[o + 2]; }
              imgData.data[j++] = r; imgData.data[j++] = g; imgData.data[j++] = b; imgData.data[j++] = 255;
            }
            ctx.putImageData(imgData, 0, 0);
            out.push({ name: tag + '.png', bytes: await toBytes(await canvasToBlob(c, 'image/png')), type: 'image/png' });
          }
        }
      } catch {}
    }
  }
  return out;
}

/* ---------- B3: image formats and effects ---------- */
export function bmpEncode(c) {
  const w = c.width, h = c.height;
  const data = c.getContext('2d').getImageData(0, 0, w, h).data;
  const rowSize = (w * 3 + 3) & ~3;
  const pixelSize = rowSize * h;
  const buf = new Uint8Array(54 + pixelSize);
  const dv = new DataView(buf.buffer);
  buf[0] = 0x42; buf[1] = 0x4d;
  dv.setUint32(2, buf.length, true);
  dv.setUint32(10, 54, true);
  dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true);
  dv.setInt32(22, h, true);
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 24, true);
  dv.setUint32(34, pixelSize, true);
  dv.setInt32(38, 2835, true);
  dv.setInt32(42, 2835, true);
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * w * 4;
    let off = 54 + y * rowSize;
    for (let x = 0; x < w; x++) {
      const i = src + x * 4;
      buf[off++] = data[i + 2]; buf[off++] = data[i + 1]; buf[off++] = data[i];
    }
  }
  return buf;
}

function lzwEncode(px, minCodeSize = 8) {
  const clear = 1 << minCodeSize, end = clear + 1;
  let codeSize = minCodeSize + 1, next = end + 1;
  const dict = new Map();
  const bytes = [];
  let cur = 0, bits = 0;
  const emit = (code) => {
    cur |= code << bits; bits += codeSize;
    while (bits >= 8) { bytes.push(cur & 0xff); cur >>= 8; bits -= 8; }
  };
  emit(clear);
  let prefix = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = px[i], key = (prefix << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next === (1 << codeSize) + 1 && codeSize < 12) codeSize++;
    } else {
      emit(clear); dict.clear(); codeSize = minCodeSize + 1; next = end + 1;
    }
    prefix = k;
  }
  emit(prefix); emit(end);
  if (bits > 0) bytes.push(cur & 0xff);
  return bytes;
}

export function gifEncode(c) {
  const w = c.width, h = c.height;
  const data = c.getContext('2d').getImageData(0, 0, w, h).data;
  const px = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) px[i] = ((data[i * 4] >> 5) << 5) | ((data[i * 4 + 1] >> 5) << 2) | (data[i * 4 + 2] >> 6);
  const out = [];
  for (const ch of 'GIF89a') out.push(ch.charCodeAt(0));
  const u16 = (v) => { out.push(v & 0xff, (v >> 8) & 0xff); };
  u16(w); u16(h);
  out.push(0xf7, 0, 0);
  for (let i = 0; i < 256; i++) {
    out.push(Math.round(((i >> 5) & 7) * 255 / 7), Math.round(((i >> 2) & 7) * 255 / 7), Math.round((i & 3) * 255 / 3));
  }
  out.push(0x2c); u16(0); u16(0); u16(w); u16(h); out.push(0);
  out.push(8);
  const body = lzwEncode(px, 8);
  for (let i = 0; i < body.length; i += 255) {
    const chunk = body.slice(i, i + 255);
    out.push(chunk.length);
    for (const b of chunk) out.push(b);
  }
  out.push(0, 0x3b);
  return new Uint8Array(out);
}

export async function convertImage(img, { format = 'image/png', quality = 0.92, background = '#ffffff' } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const keepsAlpha = format === 'image/png' || format === 'image/webp' || format === 'image/avif';
  if (!keepsAlpha) { ctx.fillStyle = background; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(img, 0, 0);
  if (format === 'image/bmp') return { blob: new Blob([bmpEncode(c)], { type: 'image/bmp' }), width: w, height: h, ext: 'bmp' };
  if (format === 'image/gif') return { blob: new Blob([gifEncode(c)], { type: 'image/gif' }), width: w, height: h, ext: 'gif' };
  const blob = await canvasToBlob(c, format, quality);
  if (!blob || blob.type !== format) {
    throw new Error('This browser cannot write ' + format.split('/')[1].toUpperCase() + '. Try JPG, PNG or WebP.');
  }
  return { blob, width: w, height: h, ext: format === 'image/jpeg' ? 'jpg' : format.split('/')[1] };
}

function convolve(src, kernel, divisor = 1, offset = 0) {
  const w = src.width, h = src.height;
  const sctx = src.getContext('2d');
  const s = sctx.getImageData(0, 0, w, h);
  const out = sctx.createImageData(w, h);
  const k = kernel, side = Math.sqrt(k.length) | 0, half = (side - 1) / 2;
  const sd = s.data, od = out.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let ky = 0; ky < side; ky++) {
        for (let kx = 0; kx < side; kx++) {
          const px = Math.min(w - 1, Math.max(0, x + kx - half));
          const py = Math.min(h - 1, Math.max(0, y + ky - half));
          const i = (py * w + px) * 4, kv = k[ky * side + kx];
          r += sd[i] * kv; g += sd[i + 1] * kv; b += sd[i + 2] * kv;
        }
      }
      const o = (y * w + x) * 4;
      od[o] = Math.max(0, Math.min(255, r / divisor + offset));
      od[o + 1] = Math.max(0, Math.min(255, g / divisor + offset));
      od[o + 2] = Math.max(0, Math.min(255, b / divisor + offset));
      od[o + 3] = 255;
    }
  }
  const outCanvas = canvas(w, h);
  outCanvas.getContext('2d').putImageData(out, 0, 0);
  return outCanvas;
}

function boxBlur(src, radius) {
  let cur = src;
  for (let i = 0; i < 2; i++) cur = convolve(cur, Array(9).fill(1), 9);
  if (radius > 1) { const again = boxBlur(cur, radius - 1); return again; }
  return cur;
}

export const EFFECTS = ['grayscale', 'sepia', 'invert', 'threshold', 'posterize', 'solarize', 'duotone', 'gamma', 'hue', 'pixelate', 'vignette', 'grain', 'halftone', 'emboss', 'edges', 'sharpen', 'blur', 'sketch'];

export function photoEffect(img, { mode = 'grayscale', amount = 1, dark = '#0b3d2e', light = '#f5b942' } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const base = canvas(w, h, '#ffffff');
  base.getContext('2d').drawImage(img, 0, 0);
  if (mode === 'blur') return boxBlur(base, Math.max(1, Math.round(amount)));
  if (mode === 'pixelate') {
    const block = Math.max(2, Math.round(amount));
    const small = canvas(Math.max(1, Math.round(w / block)), Math.max(1, Math.round(h / block)));
    const sctx = small.getContext('2d');
    sctx.imageSmoothingEnabled = true;
    sctx.drawImage(base, 0, 0, small.width, small.height);
    const out = canvas(w, h);
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = false;
    octx.drawImage(small, 0, 0, w, h);
    return out;
  }
  if (mode === 'sketch') {
    const gray = photoEffect(base, { mode: 'grayscale' });
    const inv = canvas(w, h, '#ffffff');
    const ictx = inv.getContext('2d');
    ictx.drawImage(gray, 0, 0);
    const id = ictx.getImageData(0, 0, w, h);
    for (let i = 0; i < id.data.length; i += 4) { id.data[i] = 255 - id.data[i]; id.data[i + 1] = 255 - id.data[i + 1]; id.data[i + 2] = 255 - id.data[i + 2]; }
    ictx.putImageData(id, 0, 0);
    const blurred = boxBlur(inv, 2);
    const out = canvas(w, h);
    const octx = out.getContext('2d');
    octx.drawImage(gray, 0, 0);
    const g = octx.getImageData(0, 0, w, h), bd = blurred.getContext('2d').getImageData(0, 0, w, h);
    for (let i = 0; i < g.data.length; i += 4) {
      for (let k = 0; k < 3; k++) {
        const a = g.data[i + k], b = bd.data[i + k];
        g.data[i + k] = Math.min(255, b === 255 ? 255 : (a * 255) / (255 - b));
      }
    }
    octx.putImageData(g, 0, 0);
    return out;
  }
  if (mode === 'vignette') {
    const out = canvas(w, h);
    const octx = out.getContext('2d');
    octx.drawImage(base, 0, 0);
    const g = octx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,' + Math.min(0.9, 0.25 + amount * 0.2) + ')');
    octx.fillStyle = g;
    octx.fillRect(0, 0, w, h);
    return out;
  }
  if (mode === 'halftone') {
    const out = canvas(w, h, '#ffffff');
    const octx = out.getContext('2d');
    const gray = photoEffect(base, { mode: 'grayscale' });
    const gd = gray.getContext('2d').getImageData(0, 0, w, h).data;
    const step = Math.max(4, Math.round(amount) * 3);
    octx.fillStyle = '#ffffff'; octx.fillRect(0, 0, w, h);
    octx.fillStyle = '#111111';
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const i = ((y + (step >> 1)) * w + (x + (step >> 1))) * 4;
        const v = gd[i] / 255;
        const r = (1 - v) * step * 0.7;
        if (r > 0.4) { octx.beginPath(); octx.arc(x + step / 2, y + step / 2, r, 0, Math.PI * 2); octx.fill(); }
      }
    }
    return out;
  }
  if (mode === 'emboss') return convolve(base, [-2, -1, 0, -1, 1, 1, 0, 1, 2], 1, 0);
  if (mode === 'edges') {
    const gray = photoEffect(base, { mode: 'grayscale' });
    const c = convolve(gray, [-1, -1, -1, -1, 8, -1, -1, -1, -1], 1, 0);
    return c;
  }
  if (mode === 'sharpen') {
    const k = [0, -1, 0, -1, 5, -1, 0, -1, 0];
    const s = convolve(base, k, 1, 0);
    if (amount >= 1) return s;
    const out = canvas(w, h);
    const octx = out.getContext('2d');
    octx.drawImage(base, 0, 0);
    octx.globalAlpha = amount;
    octx.drawImage(s, 0, 0);
    return out;
  }
  const ctx = base.getContext('2d');
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  const a = Math.max(0, Math.min(1, amount));
  const dk = hexToRgb(dark), lt = hexToRgb(light);
  const levels = Math.max(2, Math.round(2 + amount * 4));
  const gamma = Math.max(0.2, amount);
  const hueDeg = Math.round(amount) % 360;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (mode === 'grayscale') { r = g = b = lum; }
    else if (mode === 'sepia') {
      const nr = Math.min(255, 0.393 * r + 0.769 * g + 0.189 * b);
      const ng = Math.min(255, 0.349 * r + 0.686 * g + 0.168 * b);
      const nb = Math.min(255, 0.272 * r + 0.534 * g + 0.131 * b);
      r = nr; g = ng; b = nb;
    } else if (mode === 'invert') { r = 255 - r; g = 255 - g; b = 255 - b; }
    else if (mode === 'threshold') { const v = lum >= 128 ? 255 : 0; r = g = b = v; }
    else if (mode === 'posterize') {
      const q = (v2) => Math.round(Math.round((v2 / 255) * (levels - 1)) * 255 / (levels - 1));
      r = q(r); g = q(g); b = q(b);
    } else if (mode === 'solarize') {
      const s = (v2) => (v2 > 128 ? 255 - v2 : v2);
      r = s(r); g = s(g); b = s(b);
    } else if (mode === 'duotone') {
      const t = lum / 255;
      r = dk.r + (lt.r - dk.r) * t; g = dk.g + (lt.g - dk.g) * t; b = dk.b + (lt.b - dk.b) * t;
    } else if (mode === 'gamma') {
      const f = (v2) => 255 * Math.pow(v2 / 255, 1 / gamma);
      r = f(r); g = f(g); b = f(b);
    } else if (mode === 'hue') {
      const hsl = rgbToHsl({ r, g, b });
      const shifted = { h: (hsl.h + hueDeg / 360) % 1, s: hsl.s, l: hsl.l };
      const rgb = hslToRgb(shifted);
      r = rgb.r; g = rgb.g; b = rgb.b;
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  if (mode === 'grain') {
    const amt = 10 + a * 40;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * amt * 2;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
  }
  ctx.putImageData(im, 0, 0);
  return base;
}

function hslToRgb({ h, s, l }) {
  const f = (n) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return { r: f(0), g: f(8), b: f(4) };
}

/* ---------- B4: image studio ---------- */
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

export function addTextToImage(img, { text = '', caption = '', position = 'bottom-center', size = null, color = '#ffffff', captionBg = '#000000', captionColor = '#ffffff', shadow = true, font = 'bold' } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  let bottom = h;
  if (caption) {
    const fs = Math.round(Math.max(14, Math.min(w, h) * 0.055));
    ctx.font = (font === 'normal' ? '' : 'bold ') + fs + 'px system-ui, -apple-system, Segoe UI, sans-serif';
    const lines = wrapText(ctx, caption, w * 0.9);
    const pad = Math.round(fs * 0.6);
    const boxH = lines.length * fs * 1.25 + pad * 2;
    ctx.fillStyle = captionBg;
    ctx.globalAlpha = 0.82;
    ctx.fillRect(0, h - boxH, w, boxH);
    ctx.globalAlpha = 1;
    ctx.fillStyle = captionColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, w / 2, h - boxH + pad + fs * 0.7 + i * fs * 1.25));
    bottom = h - boxH;
  }
  if (text) {
    const fs = size ? +size : Math.round(Math.min(w, h) * 0.09);
    ctx.font = 'bold ' + fs + 'px system-ui, -apple-system, Segoe UI, sans-serif';
    const lines = wrapText(ctx, text, w * 0.9);
    const lineH = fs * 1.18;
    const blockH = lines.length * lineH;
    const margin = Math.round(fs * 0.5);
    const vertical = position.split('-')[0];
    let y = vertical === 'top' ? margin + fs * 0.8 : vertical === 'middle' ? (bottom - blockH) / 2 + fs * 0.8 : bottom - margin - blockH + fs * 0.8;
    ctx.textAlign = position.endsWith('left') ? 'left' : position.endsWith('right') ? 'right' : 'center';
    ctx.textBaseline = 'alphabetic';
    const x = position.endsWith('left') ? margin : position.endsWith('right') ? w - margin : w / 2;
    if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = Math.max(2, fs * 0.12); ctx.shadowOffsetY = Math.max(1, fs * 0.05); }
    ctx.fillStyle = color;
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineH));
    ctx.shadowColor = 'transparent';
  }
  return c;
}

export const SCREEN_BACKS = ['teal', 'sunset', 'slate', 'paper', 'night', 'mint'];

export function screenshotStudio(img, { back = 'teal', padding = 8, radius = 14, shadow = true, bar = false } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const pad = Math.round((Math.max(4, Math.min(30, +padding)) / 100) * w);
  const barH = bar ? Math.round(Math.max(26, w * 0.045)) : 0;
  const c = canvas(w + pad * 2, h + pad * 2 + barH);
  const ctx = c.getContext('2d');
  const grads = {
    teal: ['#087f70', '#0f3d3a'], sunset: ['#f5b942', '#d1495b'], slate: ['#33415c', '#1b2233'],
    paper: ['#f7f5ef', '#e3ded2'], night: ['#12161f', '#05070a'], mint: ['#d8f3e6', '#9fd8c4'],
  };
  const g = grads[back] || grads.teal;
  const lg = ctx.createLinearGradient(0, 0, c.width, c.height);
  lg.addColorStop(0, g[0]); lg.addColorStop(1, g[1]);
  ctx.fillStyle = lg;
  ctx.fillRect(0, 0, c.width, c.height);
  const x = pad, y = pad + barH;
  if (shadow) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = Math.round(w * 0.04); ctx.shadowOffsetY = Math.round(w * 0.015); }
  roundRect(ctx, x, y, w, h, (Math.min(60, Math.max(0, +radius)) / 100) * Math.min(w, h) * 0.2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  if (shadow) ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, (Math.min(60, Math.max(0, +radius)) / 100) * Math.min(w, h) * 0.2);
  ctx.clip();
  ctx.drawImage(img, x, y, w, h);
  ctx.restore();
  if (bar) {
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    roundRect(ctx, x, pad, w, barH, barH * 0.35);
    ctx.fill();
    const r = barH * 0.16;
    ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => {
      ctx.beginPath(); ctx.fillStyle = col;
      ctx.arc(x + barH * 0.6 + i * barH * 0.55, pad + barH / 2, r, 0, Math.PI * 2); ctx.fill();
    });
  }
  return c;
}

export function memeImage(img, { top = '', bottom = '', size = null, color = '#ffffff', outline = '#000000' } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const draw = (text, atBottom) => {
    if (!text) return;
    let fs = size ? +size : Math.round(w * 0.1);
    const font = (s) => 'bold ' + s + 'px Impact, "Arial Black", "Helvetica Neue", sans-serif';
    ctx.font = font(fs);
    while (fs > 12 && wrapText(ctx, text.toUpperCase(), w * 0.92).length > (atBottom ? 3 : 2)) { fs -= 2; ctx.font = font(fs); }
    const lines = wrapText(ctx, text.toUpperCase(), w * 0.92);
    const lineH = fs * 1.1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, fs * 0.11);
    ctx.strokeStyle = outline;
    ctx.fillStyle = color;
    const startY = atBottom ? h - lines.length * lineH - Math.round(h * 0.03) : Math.round(h * 0.03);
    lines.forEach((l, i) => {
      const y = startY + i * lineH;
      ctx.strokeText(l, w / 2, y);
      ctx.fillText(l, w / 2, y);
    });
  };
  draw(top, false);
  draw(bottom, true);
  return c;
}

export const DEVICES = ['browser', 'laptop', 'phone', 'windows', 'macos'];

function drawCover(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale, dh = ih * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

export function deviceMockup(img, { device = 'browser', back = '#eef2f1', padding = 6 } = {}) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const pad = Math.round((Math.max(2, Math.min(20, +padding)) / 100) * Math.max(iw, ih));
  const drawScreen = (ctx, x, y, w, h, r) => {
    ctx.save();
    roundRect(ctx, x, y, w, h, r);
    ctx.clip();
    drawCover(ctx, img, x, y, w, h);
    ctx.restore();
  };

  if (device === 'phone') {
    const bodyW = iw + pad * 2;
    const bodyH = Math.round((bodyW * 19.5) / 9);
    const cw = bodyW + pad * 2, ch = bodyH + pad * 2;
    const c = canvas(cw, ch, back);
    const ctx = c.getContext('2d');
    const bezel = Math.round(bodyW * 0.035);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = Math.round(bodyW * 0.06); ctx.shadowOffsetY = Math.round(bodyW * 0.02);
    roundRect(ctx, pad, pad, bodyW, bodyH, bodyW * 0.09);
    ctx.fillStyle = '#141a20';
    ctx.fill();
    ctx.restore();
    drawScreen(ctx, pad + bezel, pad + bezel, bodyW - bezel * 2, bodyH - bezel * 2, bodyW * 0.07);
    const nw = Math.round(bodyW * 0.26), nh = Math.round(bodyW * 0.055);
    ctx.fillStyle = '#141a20';
    roundRect(ctx, pad + (bodyW - nw) / 2, pad + bezel + Math.round(bodyW * 0.018), nw, nh, nh / 2);
    ctx.fill();
    return c;
  }

  if (device === 'laptop') {
    const screenW = iw + pad * 2, screenH = ih + pad * 2;
    const baseH = Math.round(screenW * 0.032);
    const cw = screenW + pad * 2, ch = screenH + baseH + pad * 2;
    const c = canvas(cw, ch, back);
    const ctx = c.getContext('2d');
    const bezel = Math.round(pad * 0.85);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = Math.round(screenW * 0.02); ctx.shadowOffsetY = Math.round(screenW * 0.008);
    roundRect(ctx, pad, pad, screenW, screenH, Math.round(screenW * 0.02));
    ctx.fillStyle = '#20262d';
    ctx.fill();
    ctx.restore();
    drawScreen(ctx, pad + bezel, pad + bezel, iw, ih, Math.round(screenW * 0.008));
    const baseW = screenW + pad, baseX = pad - pad / 2;
    ctx.fillStyle = '#2b333d';
    roundRect(ctx, baseX, pad + screenH, baseW, baseH, Math.round(baseH * 0.45));
    ctx.fill();
    const lipW = Math.round(baseW * 0.14), lipH = Math.max(2, Math.round(baseH * 0.18));
    ctx.fillStyle = '#454f5b';
    roundRect(ctx, baseX + (baseW - lipW) / 2, pad + screenH + baseH - lipH, lipW, lipH, lipH / 2);
    ctx.fill();
    return c;
  }

  const barH = Math.round(Math.max(26, iw * 0.045));
  const bezel = Math.max(6, Math.round(pad * 0.6));
  const bodyW = iw + pad * 2, bodyH = ih + barH + bezel * 2;
  const cw = bodyW + pad * 2, ch = bodyH + pad * 2;
  const c = canvas(cw, ch, back);
  const ctx = c.getContext('2d');
  const bodyCol = device === 'windows' ? '#f3f3f3' : device === 'macos' ? '#e9e9ec' : '#1f2933';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = Math.round(iw * 0.03); ctx.shadowOffsetY = Math.round(iw * 0.01);
  roundRect(ctx, pad, pad, bodyW, bodyH, 12);
  ctx.fillStyle = bodyCol;
  ctx.fill();
  ctx.restore();

  if (device === 'browser') {
    ctx.fillStyle = '#2b3540';
    roundRect(ctx, pad, pad, bodyW, barH + 10, 12);
    ctx.fill();
    ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => {
      ctx.beginPath(); ctx.fillStyle = col;
      ctx.arc(pad + 18 + i * 18, pad + barH / 2, 5.5, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = '#46525f';
    roundRect(ctx, pad + 78, pad + barH * 0.26, Math.max(60, bodyW * 0.34), barH * 0.48, barH * 0.24);
    ctx.fill();
  } else if (device === 'macos') {
    ctx.fillStyle = '#dcdce0';
    roundRect(ctx, pad, pad, bodyW, barH + 8, 12);
    ctx.fill();
    ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => {
      ctx.beginPath(); ctx.fillStyle = col;
      ctx.arc(pad + 20 + i * 18, pad + barH / 2 + 2, 6, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = '#5b5b63';
    ctx.font = 'bold ' + Math.round(barH * 0.4) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Document', pad + bodyW / 2, pad + barH / 2 + 2);
  } else {
    ctx.fillStyle = '#e4e4e4';
    roundRect(ctx, pad, pad, bodyW, barH + 8, 12);
    ctx.fill();
    ctx.fillStyle = '#333';
    ctx.font = 'bold ' + Math.round(barH * 0.4) + 'px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('Document', pad + 16, pad + barH / 2 + 2);
    ctx.fillStyle = '#555';
    ['\u2013', '\u25a1', '\u00d7'].forEach((sym, i) => {
      ctx.fillText(sym, pad + bodyW - 24 - i * 30, pad + barH / 2 + 2);
    });
  }
  drawScreen(ctx, pad + 1, pad + barH + bezel, bodyW - 2, ih, 6);
  return c;
}

/* ---------- B5: icons, info, layouts ---------- */
export function iconFromLetter(text, { bg = '#087f70', color = '#ffffff', size = 512, radius = 22, font = 'system-ui' } = {}) {
  const s = Math.max(16, Math.min(1024, +size || 512));
  const c = canvas(s, s);
  const ctx = c.getContext('2d');
  const r = (Math.min(50, Math.max(0, +radius)) / 100) * s;
  roundRect(ctx, 0, 0, s, s, r);
  const lg = ctx.createLinearGradient(0, 0, s, s);
  lg.addColorStop(0, bg);
  lg.addColorStop(1, shade(bg, -0.18));
  ctx.fillStyle = lg;
  ctx.fill();
  const glyph = String(text || 'A').slice(0, 2);
  let fs = Math.round(s * (glyph.length > 1 ? 0.42 : 0.56));
  ctx.font = 'bold ' + fs + 'px ' + font + ', "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  while (fs > 8 && ctx.measureText(glyph).width > s * 0.78) { fs -= Math.max(1, Math.round(s * 0.01)); ctx.font = 'bold ' + fs + 'px ' + font + ', "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyph, s / 2, s / 2 + fs * 0.04);
  return c;
}

function shade(hex, amt) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) * (1 + amt));
  const g = clamp(((n >> 8) & 255) * (1 + amt));
  const b = clamp((n & 255) * (1 + amt));
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

export function icoEncode(items) {
  const head = new Uint8Array(6 + items.length * 16);
  const dv = new DataView(head.buffer);
  dv.setUint16(0, 0, true);
  dv.setUint16(2, 1, true);
  dv.setUint16(4, items.length, true);
  let offset = head.length;
  items.forEach((it, i) => {
    const p = 6 + i * 16;
    head[p] = it.size >= 256 ? 0 : it.size;
    head[p + 1] = it.size >= 256 ? 0 : it.size;
    head[p + 2] = 0;
    head[p + 3] = 0;
    dv.setUint16(p + 4, 1, true);
    dv.setUint16(p + 6, 32, true);
    dv.setUint32(p + 8, it.bytes.length, true);
    dv.setUint32(p + 12, offset, true);
    offset += it.bytes.length;
  });
  const total = offset;
  const buf = new Uint8Array(total);
  buf.set(head, 0);
  let at = head.length;
  for (const it of items) { buf.set(it.bytes, at); at += it.bytes.length; }
  return buf;
}

export async function iconSet(img, { sizes = [16, 32, 48, 64, 128, 180, 192, 256, 512], square = true } = {}) {
  const pngs = [];
  for (const s of sizes) {
    const c = square ? drawImage(img, { width: s, height: s, fit: 'cover' }) : drawImage(img, { width: s });
    pngs.push({ size: s, bytes: await toBytes(await canvasToBlob(c, 'image/png')) });
  }
  return pngs;
}

export function asciiArt(img, { width = 80 } = {}) {
  const w = Math.max(20, Math.min(200, +width || 80));
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const h = Math.max(1, Math.round(((ih * w) / iw) * 0.5));
  const small = canvas(w, h);
  small.getContext('2d').drawImage(img, 0, 0, w, h);
  const d = small.getContext('2d').getImageData(0, 0, w, h).data;
  const ramp = ' .:-=+*#%@';
  const lines = [];
  for (let y = 0; y < h; y++) {
    let line = '';
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      line += ramp[Math.min(ramp.length - 1, Math.round((1 - lum) * (ramp.length - 1)))];
    }
    lines.push(line);
  }
  return lines.join('\n');
}

export function imageReport(img, file) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w, h);
  c.getContext('2d').drawImage(img, 0, 0);
  const d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const colours = new Set();
  let r = 0, g = 0, b = 0, clear = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i]; g += d[i + 1]; b += d[i + 2];
    if (d[i + 3] < 250) clear++;
    if (i % 400 === 0) colours.add((d[i] >> 3) + ',' + (d[i + 1] >> 3) + ',' + (d[i + 2] >> 3));
  }
  const px = w * h;
  const mean = [Math.round(r / px), Math.round(g / px), Math.round(b / px)];
  const hex = '#' + mean.map((v) => v.toString(16).padStart(2, '0')).join('');
  const gcd = (a, b2) => (b2 ? gcd(b2, a % b2) : a);
  const gg = gcd(w, h) || 1;
  const lines = [];
  lines.push('Name: ' + (file && file.name ? file.name : 'image'));
  lines.push('Type: ' + (file && file.type ? file.type : 'unknown'));
  lines.push('Size on disk: ' + (file && file.size ? fmtKB(file.size) : 'unknown'));
  lines.push('Pixels: ' + w + ' x ' + h + ' (' + (px / 1000).toFixed(px > 999999 ? 0 : 1) + ' thousand pixels)');
  lines.push('Aspect ratio: ' + (w / gg) + ':' + (h / gg) + ' (' + (w / h).toFixed(3) + ')');
  lines.push('Average colour: ' + hex + ' · rgb(' + mean.join(', ') + ')');
  lines.push('Colours seen (sampled): about ' + colours.size * 8);
  lines.push('See-through pixels: ' + (clear ? Math.round((clear / px) * 100) + '%' : 'none'));
  if (file && file.lastModified) lines.push('Last changed on this device: ' + new Date(file.lastModified).toLocaleString());
  lines.push('');
  lines.push('A phone photo also carries EXIF data (camera, date, sometimes GPS). This page reads the picture itself and does not decode EXIF, so nothing hidden is shown here.');
  return lines.join('\n');
}

export async function toBase64Text(blob, name = 'image') {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  const url = 'data:' + (blob.type || 'application/octet-stream') + ';base64,' + btoa(bin);
  return 'File: ' + name + '\nType: ' + blob.type + '\nBytes: ' + blob.size + '\n\n' + url + '\n';
}

export function cleanSignature(img, { threshold = 0.6, trim = true, pad = 8, ink = '#000000' } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const src = canvas(w, h, '#ffffff');
  const sctx = src.getContext('2d');
  sctx.fillStyle = '#ffffff'; sctx.fillRect(0, 0, w, h);
  sctx.drawImage(img, 0, 0);
  const im = sctx.getImageData(0, 0, w, h);
  const d = im.data;
  const t = Math.max(0.05, Math.min(0.95, +threshold));
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      const isInk = lum < t;
      if (isInk) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      const v = isInk ? 0 : 255;
      d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
    }
  }
  sctx.putImageData(im, 0, 0);
  if (trim && maxX > minX && maxY > minY) {
    const cw = maxX - minX + 1 + pad * 2, chh = maxY - minY + 1 + pad * 2;
    const out = canvas(cw, chh, '#ffffff');
    out.getContext('2d').drawImage(src, minX - pad, minY - pad, cw, chh, 0, 0, cw, chh);
    return { canvas: out, trimmed: true, ink: maxX - minX + 1 };
  }
  return { canvas: src, trimmed: false, ink: 0 };
}

export function placeholderImage({ width = 800, height = 600, bg = '#e6eeeb', color = '#0b3d2e', text = '', radius = 0, grid = false } = {}) {
  const w = Math.max(16, Math.min(4000, +width || 800));
  const h = Math.max(16, Math.min(4000, +height || 600));
  const c = canvas(w, h, bg);
  const ctx = c.getContext('2d');
  if (grid) {
    ctx.strokeStyle = 'rgba(0,0,0,.08)';
    ctx.lineWidth = Math.max(1, Math.round(Math.min(w, h) / 400));
    for (let x = 0; x < w; x += Math.max(16, w / 16)) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += Math.max(16, h / 16)) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  }
  const label = text || w + ' × ' + h;
  let fs = Math.round(Math.min(w, h) * 0.18);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold ' + fs + 'px system-ui, -apple-system, Segoe UI, sans-serif';
  while (fs > 8 && ctx.measureText(label).width > w * 0.86) { fs -= 2; ctx.font = 'bold ' + fs + 'px system-ui, -apple-system, Segoe UI, sans-serif'; }
  ctx.fillText(label, w / 2, h / 2);
  if (+radius > 0) {
    const r = (Math.min(50, +radius) / 100) * Math.min(w, h) * 0.5;
    const out = canvas(w, h);
    const octx = out.getContext('2d');
    roundRect(octx, 0, 0, w, h, r);
    octx.clip();
    octx.drawImage(c, 0, 0);
    return out;
  }
  return c;
}

const CB_MATRICES = {
  protanopia: [[0.567, 0.433, 0], [0.558, 0.442, 0], [0, 0.242, 0.758]],
  deuteranopia: [[0.625, 0.375, 0], [0.7, 0.3, 0], [0, 0.3, 0.7]],
  tritanopia: [[0.95, 0.05, 0], [0, 0.433, 0.567], [0, 0.475, 0.525]],
};

export function colourBlindView(img, kind = 'protanopia') {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const m = CB_MATRICES[kind] || CB_MATRICES.protanopia;
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    d[i] = Math.max(0, Math.min(255, m[0][0] * r + m[0][1] * g + m[0][2] * b));
    d[i + 1] = Math.max(0, Math.min(255, m[1][0] * r + m[1][1] * g + m[1][2] * b));
    d[i + 2] = Math.max(0, Math.min(255, m[2][0] * r + m[2][1] * g + m[2][2] * b));
  }
  ctx.putImageData(im, 0, 0);
  return c;
}

export function colourBlindSheet(img) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const cell = Math.round(w / 2);
  const scale = cell / w;
  const ch = Math.round(h * scale);
  const c = canvas(cell * 2, ch * 2, '#ffffff');
  const ctx = c.getContext('2d');
  const put = (source, x, y, label) => {
    ctx.drawImage(source, x, y, cell, ch);
    ctx.fillStyle = 'rgba(0,0,0,.62)';
    const lh = Math.max(18, Math.round(ch * 0.09));
    ctx.fillRect(x, y, cell, lh);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold ' + Math.round(lh * 0.6) + 'px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 10, y + lh / 2);
  };
  put(img, 0, 0, 'As it is');
  put(colourBlindView(img, 'protanopia'), cell, 0, 'Red-blind (protanopia)');
  put(colourBlindView(img, 'deuteranopia'), 0, ch, 'Green-blind (deuteranopia)');
  put(colourBlindView(img, 'tritanopia'), cell, ch, 'Blue-blind (tritanopia)');
  return c;
}

export function cropToRatio(img, { ratio = '1:1', focus = 'center' } = {}) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const parts = String(ratio).split(':').map(Number);
  const target = (parts[0] || 1) / (parts[1] || 1);
  let cw = w, ch = h;
  if (w / h > target) cw = Math.round(h * target);
  else ch = Math.round(w / target);
  const x = focus === 'left' ? 0 : focus === 'right' ? w - cw : Math.round((w - cw) / 2);
  const y = focus === 'top' ? 0 : focus === 'bottom' ? h - ch : Math.round((h - ch) / 2);
  const c = canvas(cw, ch, '#ffffff');
  c.getContext('2d').drawImage(img, x, y, cw, ch, 0, 0, cw, ch);
  return c;
}

export async function layoutImages(items, { mode = 'contact', cols = 3, gap = 12, bg = '#ffffff', radius = 0, cell = 400, grid = '2x2' } = {}) {
  if (mode === 'split') {
    const [gx, gy] = String(grid).split('x').map((n) => Math.max(1, +n || 1));
    const res = [];
    for (const it of items) {
      const w = it.naturalWidth || it.width, h = it.naturalHeight || it.height;
      const tw = Math.floor(w / gx), th = Math.floor(h / gy);
      for (let y = 0; y < gy; y++) {
        for (let x = 0; x < gx; x++) {
          const c = canvas(tw, th);
          c.getContext('2d').drawImage(it, x * tw, y * th, tw, th, 0, 0, tw, th);
          res.push({ canvas: c, name: 'part-' + (y * gx + x + 1) });
        }
      }
    }
    return res;
  }
  if (mode === 'circle' || mode === 'rounded') {
    const res = [];
    for (const it of items) {
      const w = it.naturalWidth || it.width, h = it.naturalHeight || it.height;
      const s = Math.min(w, h);
      const c = canvas(s, s);
      const ctx = c.getContext('2d');
      if (mode === 'circle') { ctx.beginPath(); ctx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2); }
      else roundRect(ctx, 0, 0, s, s, (Math.min(50, +radius) / 100) * s);
      ctx.clip();
      ctx.drawImage(it, (w - s) / 2, (h - s) / 2, s, s, 0, 0, s, s);
      res.push({ canvas: c, name: mode });
    }
    return res;
  }
  const cw = Math.max(40, +cell || 400);
  const scale = Math.min(1, cw / Math.max(...items.map((i) => i.naturalWidth || i.width)));
  const sizes = items.map((i) => ({ w: Math.round((i.naturalWidth || i.width) * scale), h: Math.round((i.naturalHeight || i.height) * scale) }));
  if (mode === 'sprite') {
    const tw = sizes.reduce((a, s) => a + s.w, 0);
    const th = Math.max(...sizes.map((s) => s.h));
    const c = canvas(tw, th, bg);
    let x = 0;
    items.forEach((it, i) => { c.getContext('2d').drawImage(it, x, Math.round((th - sizes[i].h) / 2), sizes[i].w, sizes[i].h); x += sizes[i].w; });
    return [{ canvas: c, name: 'sprite' }];
  }
  const n = items.length;
  const useCols = Math.max(1, Math.min(n, +cols || 3));
  const rows = Math.ceil(n / useCols);
  const cellW = Math.max(...sizes.map((s) => s.w));
  const cellH = Math.max(...sizes.map((s) => s.h));
  const c = canvas(useCols * cellW + (useCols + 1) * gap, rows * cellH + (rows + 1) * gap, bg);
  const ctx = c.getContext('2d');
  items.forEach((it, i) => {
    const cx = gap + (i % useCols) * (cellW + gap);
    const cy = gap + Math.floor(i / useCols) * (cellH + gap);
    ctx.drawImage(it, cx + Math.round((cellW - sizes[i].w) / 2), cy + Math.round((cellH - sizes[i].h) / 2), sizes[i].w, sizes[i].h);
  });
  return [{ canvas: c, name: 'sheet' }];
}
/* ---------- B6: text tools ---------- */
const capWord = (w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w);

export function changeCase(text, mode = 'upper') {
  const t = String(text == null ? '' : text);
  const tokens = t.trim().split(/[^0-9A-Za-z\u00c0-\u024f]+/).filter(Boolean);
  if (mode === 'upper') return t.toUpperCase();
  if (mode === 'lower') return t.toLowerCase();
  if (mode === 'title') return t.replace(/\S+/g, capWord);
  if (mode === 'sentence') {
    const lower = t.toLowerCase();
    return lower.replace(/(^\s*[a-z\u00c0-\u024f]|[.!?]\s+[a-z\u00c0-\u024f])/g, (m) => m.toUpperCase());
  }
  if (mode === 'camel') return tokens.map((w, i) => (i === 0 ? w.toLowerCase() : capWord(w))).join('');
  if (mode === 'pascal') return tokens.map(capWord).join('');
  if (mode === 'snake') return tokens.map((w) => w.toLowerCase()).join('_');
  if (mode === 'kebab') return tokens.map((w) => w.toLowerCase()).join('-');
  if (mode === 'constant') return tokens.map((w) => w.toUpperCase()).join('_');
  if (mode === 'dot') return tokens.map((w) => w.toLowerCase()).join('.');
  if (mode === 'path') return tokens.map((w) => w.toLowerCase()).join('/');
  if (mode === 'train') return tokens.map(capWord).join('-');
  if (mode === 'alternating') { let i = 0; return t.replace(/[a-z\u00c0-\u024f]/gi, (c) => (i++ % 2 ? c.toUpperCase() : c.toLowerCase())); }
  if (mode === 'inverse') return t.replace(/[a-zA-Z\u00c0-\u024f]/g, (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()));
  return t;
}

const FANCY = {
  bold: { up: 0x1d400, low: 0x1d41a, dig: 0x1d7ce },
  italic: { up: 0x1d434, low: 0x1d44e, dig: 0, lowExcept: { h: '\u210e' } },
  script: {
    up: 0x1d49c, low: 0x1d4b6, dig: 0,
    upExcept: { B: '\u212c', E: '\u2130', F: '\u2131', H: '\u210b', I: '\u2110', L: '\u2112', M: '\u2133', R: '\u211b' },
    lowExcept: { e: '\u212f', g: '\u210a', o: '\u2134' },
  },
  double: { up: 0x1d538, low: 0x1d552, dig: 0x1d7d8, upExcept: { C: '\u2102', H: '\u210d', N: '\u2115', P: '\u2119', Q: '\u211a', R: '\u211d', Z: '\u2124' } },
  mono: { up: 0x1d670, low: 0x1d68a, dig: 0x1d7f6 },
  circled: { up: 0x24b6, low: 0x24d0, dig: 0 },
  fullwidth: { up: 0xff21, low: 0xff41, dig: 0xff10 },
  smallcaps: { map: { a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ꜰ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 'ꜱ', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ' } },
};

export const FANCY_STYLES = ['bold', 'italic', 'script', 'double', 'mono', 'circled', 'fullwidth', 'smallcaps'];

export function fancyText(text, style = 'bold') {
  const conf = FANCY[style] || FANCY.bold;
  if (conf.map) return String(text == null ? '' : text).toLowerCase().replace(/[a-z]/g, (c) => conf.map[c] || c);
  let out = '';
  for (const ch of String(text == null ? '' : text)) {
    const code = ch.codePointAt(0);
    if (ch >= 'A' && ch <= 'Z') {
      const ex = conf.upExcept && conf.upExcept[ch];
      out += ex || String.fromCodePoint(conf.up + (code - 65));
    } else if (ch >= 'a' && ch <= 'z') {
      const ex = conf.lowExcept && conf.lowExcept[ch];
      out += ex || String.fromCodePoint(conf.low + (code - 97));
    } else if (ch >= '0' && ch <= '9' && conf.dig) {
      out += String.fromCodePoint(conf.dig + (code - 48));
    } else out += ch;
  }
  return out;
}

export const EXTRACT_KINDS = ['email', 'url', 'number', 'phone', 'hashtag', 'mention'];

export function extractFromText(text, kinds = EXTRACT_KINDS) {
  const t = String(text == null ? '' : text);
  const found = {};
  const uniq = (list) => [...new Set(list.map((v) => v.replace(/[.,;:]$/, '')))];
  if (kinds.includes('email')) found.email = uniq(t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []);
  if (kinds.includes('url')) found.url = uniq(t.match(/(?:https?:\/\/|www\.)[^\s<>"')]+/gi) || []);
  if (kinds.includes('phone')) {
    const raw = t.match(/(?:\+?\d[\d\s().-]{7,16}\d)/g) || [];
    found.phone = uniq(raw.filter((p) => { const digits = p.replace(/\D/g, ''); return digits.length >= 10 && digits.length <= 13; }));
  }
  if (kinds.includes('number')) {
    // when phone numbers are also being pulled out, do not list their digits again as plain numbers
    let rest = t;
    for (const p of (found.phone || [])) rest = rest.split(p).join(' ');
    found.number = uniq((rest.match(/(?<![\w.])\d+(?:[.,]\d+)?/g) || []));
  }
  if (kinds.includes('hashtag')) found.hashtag = uniq(t.match(/#[\w\u0900-\u097f]+/g) || []);
  if (kinds.includes('mention')) found.mention = uniq(t.match(/(?<![\w.])@[A-Za-z0-9_.]+/g) || []);
  return found;
}

export function extractReport(found) {
  const names = { email: 'Email addresses', url: 'Links', phone: 'Phone numbers', number: 'Numbers', hashtag: 'Hashtags', mention: 'Mentions' };
  const lines = [];
  for (const k of EXTRACT_KINDS) {
    if (!found[k]) continue;
    lines.push(names[k] + ' (' + found[k].length + ')');
    if (!found[k].length) lines.push('  nothing found');
    for (const v of found[k]) lines.push('  ' + v);
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}
/* ---------- synthetic sample files (for "try a sample") ---------- */
export async function syntheticFile(kind) {
  await ensurePdf();
  if (kind === 'pdf') {
    const doc = await L.PDFDocument.create();
    const font = await doc.embedFont(L.StandardFonts.Helvetica);
    for (let i = 1; i <= 3; i++) {
      const p = doc.addPage([595, 842]);
      p.drawText('Sample document - page ' + i, { x: 60, y: 760, size: 24, font });
      p.drawRectangle({ x: 60, y: 560, width: 460, height: 160, borderColor: L.rgb(0.04, 0.5, 0.44), borderWidth: 2 });
      p.drawText('Synthetic page for testing only.', { x: 60, y: 520, size: 13, font });
    }
    const bytes = await doc.save();
    return new File([bytes], 'sample-3-pages.pdf', { type: 'application/pdf' });
  }
  if (kind === 'video' || kind === 'audio') {
    const res = await fetch('./_test/clip.mp4');
    if (!res.ok) throw new Error('Add your own audio or video file for this tool.');
    const buf = await res.arrayBuffer();
    return new File([buf], 'sample-clip.mp4', { type: 'video/mp4' });
  }
  if (kind === 'text') {
    const t = '  hello   world  \nsecond line\n\n\nsecond line\nThird LINE with extra   spaces\n';
    return new File([new TextEncoder().encode(t)], 'sample-notes.txt', { type: 'text/plain' });
  }
  if (kind === 'csv') {
    const t = 'name,city,amount\nArindam,Kolkata,100\nArindam,Kolkata,100\n,Ranchi,50\n  Sen,Delhi,75 \n';
    return new File([new TextEncoder().encode(t)], 'sample-table.csv', { type: 'text/csv' });
  }
  if (kind === 'signature') {
    const c = canvas(384, 77, '#ffffff'), x = c.getContext('2d');
    x.strokeStyle = '#111'; x.lineWidth = 2; x.beginPath();
    for (let i = 0; i < 40; i++) x.lineTo(20 + i * 8.5, 40 + Math.sin(i / 2) * 14);
    x.stroke();
    const b = await canvasToBlob(c, 'image/jpeg', 0.92);
    return new File([b], 'sample-signature.jpg', { type: 'image/jpeg' });
  }
  const c = canvas(1200, 1600, '#cfd8dc'), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1200, 1600);
  g.addColorStop(0, '#087f70'); g.addColorStop(1, '#f5b942');
  x.fillStyle = g; x.fillRect(0, 0, 1200, 1600);
  x.fillStyle = '#ffffff'; x.font = 'bold 96px system-ui'; x.fillText('SAMPLE', 110, 820);
  x.font = '32px system-ui'; x.fillText('synthetic photo for testing', 110, 890);
  const b = await canvasToBlob(c, 'image/jpeg', 0.92);
  return new File([b], 'sample-photo.jpg', { type: 'image/jpeg' });
}




/* ---------- media (B5) ---------- */
export async function videoFrames(file, { count = 6, format = 'image/jpeg', quality = 0.9, onStep } = {}) {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.preload = 'auto'; v.muted = true; v.playsInline = true; v.src = url;
  try {
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('Cannot read this video in the browser.')); });
    const dur = v.duration;
    if (!isFinite(dur) || dur <= 0) throw new Error('This video has no readable duration.');
    const n = Math.min(30, Math.max(1, count));
    const frames = [];
    for (let i = 0; i < n; i++) {
      const t = Math.min(dur - 0.05, (dur * (i + 0.5)) / n);
      await new Promise((res) => { v.onseeked = () => res(); v.currentTime = t; });
      const c = canvas(v.videoWidth, v.videoHeight);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      frames.push({ name: 'frame-' + String(i + 1).padStart(2, '0') + (format === 'image/png' ? '.png' : '.jpg'), blob: await canvasToBlob(c, format, quality), at: t });
      onStep?.(i + 1, n);
    }
    return { frames, width: v.videoWidth, height: v.videoHeight, duration: dur };
  } finally { URL.revokeObjectURL(url); }
}

export async function decodeAudioFile(file) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const buf = await file.arrayBuffer();
    return await ctx.decodeAudioData(buf.slice(0));
  } catch (e) {
    throw new Error('Cannot decode this audio in the browser.');
  } finally { ctx.close(); }
}

export function audioWaveform(audioBuffer, { width = 1200, height = 260, color = '#087f70', bg = '#ffffff' } = {}) {
  const data = audioBuffer.getChannelData(0);
  const c = canvas(width, height, bg), ctx = c.getContext('2d');
  const step = Math.max(1, Math.floor(data.length / width));
  ctx.fillStyle = color;
  for (let x = 0; x < width; x++) {
    let min = 1, max = -1;
    for (let i = 0; i < step; i++) {
      const v = data[x * step + i] || 0;
      if (v < min) min = v; if (v > max) max = v;
    }
    const y1 = (1 + min) * height / 2, y2 = (1 + max) * height / 2;
    ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
  }
  return c;
}

export function sliceAudio(audioBuffer, { start = 0, end = null } = {}) {
  const sr = audioBuffer.sampleRate;
  const s = Math.max(0, Math.floor(start * sr));
  const e = Math.min(audioBuffer.length, Math.floor((end == null ? audioBuffer.duration : end) * sr));
  if (e <= s) throw new Error('The end time must be after the start time.');
  const out = new AudioBuffer({ length: e - s, numberOfChannels: audioBuffer.numberOfChannels, sampleRate: sr });
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) out.copyToChannel(audioBuffer.getChannelData(ch).slice(s, e), ch);
  return out;
}

export function audioToWav(audioBuffer) {
  const ch = audioBuffer.numberOfChannels, sr = audioBuffer.sampleRate, len = audioBuffer.length;
  const bytes = 44 + len * ch * 2;
  const buf = new ArrayBuffer(bytes), view = new DataView(buf);
  const str = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); view.setUint32(4, bytes - 8, true); str(8, 'WAVE');
  str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, ch, true);
  view.setUint32(24, sr, true); view.setUint32(28, sr * ch * 2, true); view.setUint16(32, ch * 2, true); view.setUint16(34, 16, true);
  str(36, 'data'); view.setUint32(40, len * ch * 2, true);
  const chans = [];
  for (let c = 0; c < ch; c++) chans.push(audioBuffer.getChannelData(c));
  let off = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, chans[c][i]));
      view.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      off += 2;
    }
  }
  return new Uint8Array(buf);
}

/* ---------- utilities, developer, design, business (B4) ---------- */
export function uuid4(n = 1) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(crypto.randomUUID ? crypto.randomUUID() : fallbackUuid());
  return out;
}
function fallbackUuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
}

export async function hashText(text, algo = 'SHA-256') {
  const buf = await crypto.subtle.digest(algo, new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function b64Encode(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
export function b64Decode(text) {
  const bin = atob(String(text).replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function passwordGen({ length = 16, symbols = true, digits = true, upper = true, avoidAmbiguous = false } = {}) {
  let pool = 'abcdefghijkmnopqrstuvwxyz';
  if (!avoidAmbiguous) pool += 'l';
  if (upper) pool += 'ABCDEFGHJKLMNPQRSTUVWXYZ' + (avoidAmbiguous ? '' : 'IO');
  if (digits) pool += '23456789' + (avoidAmbiguous ? '' : '01');
  if (symbols) pool += '!@#$%^&*-_=+?';
  const n = Math.min(128, Math.max(6, +length || 16));
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  const chars = [];
  for (let i = 0; i < n; i++) chars.push(pool[bytes[i] % pool.length]);
  const classes = ['abcdefghijkmnopqrstuvwxyz' + (avoidAmbiguous ? '' : 'l')];
  if (upper) classes.push('ABCDEFGHJKLMNPQRSTUVWXYZ' + (avoidAmbiguous ? '' : 'IO'));
  if (digits) classes.push('23456789' + (avoidAmbiguous ? '' : '01'));
  if (symbols) classes.push('!@#$%^&*-_=+?');
  for (let pass = 0; pass < 2; pass++) {
    const extra = crypto.getRandomValues(new Uint8Array(classes.length * 2));
    classes.forEach((cls, ci) => {
      if (chars.some((ch) => cls.includes(ch))) return;
      chars[extra[ci * 2] % chars.length] = cls[extra[ci * 2 + 1] % cls.length];
    });
  }
  return chars.join('');
}

export function hexToRgb(hex) {
  const h = String(hex).replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) throw new Error('Use a hex colour like #087f70.');
  return { r: parseInt(full.slice(0, 2), 16), g: parseInt(full.slice(2, 4), 16), b: parseInt(full.slice(4, 6), 16) };
}
export function rgbToHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}
export function colorReport(hex) {
  const rgb = hexToRgb(hex), hsl = rgbToHsl(rgb);
  return { hex: '#' + String(hex).replace('#', '').toLowerCase(), rgb, hsl };
}

export function cssGradient({ from = '#087f70', to = '#f5b942', angle = 135, type = 'linear' } = {}) {
  return type === 'radial'
    ? `background: radial-gradient(circle, ${from}, ${to});`
    : `background: linear-gradient(${angle}deg, ${from}, ${to});`;
}

const UNITS = {
  length: { mm: 0.001, cm: 0.01, m: 1, km: 1000, inch: 0.0254, ft: 0.3048, mile: 1609.344 },
  mass: { mg: 1e-6, g: 0.001, kg: 1, tonne: 1000, oz: 0.0283495, lb: 0.453592 },
};
export function convertUnit({ value, from, to, family }) {
  const v = Number(value);
  if (!isFinite(v)) throw new Error('Enter a number to convert.');
  if (family === 'temperature') {
    const c = from === 'C' ? v : from === 'F' ? (v - 32) * 5 / 9 : v - 273.15;
    return to === 'C' ? c : to === 'F' ? c * 9 / 5 + 32 : c + 273.15;
  }
  const table = UNITS[family];
  if (!table || !table[from] || !table[to]) throw new Error('Pick two units from the same list.');
  return (v * table[from]) / table[to];
}

export function dateDiff(a, b) {
  const d1 = new Date(a), d2 = new Date(b);
  if (isNaN(d1) || isNaN(d2)) throw new Error('Pick two valid dates.');
  const ms = d2 - d1, days = Math.round(ms / 86400000);
  const years = Math.floor(days / 365.25);
  return { days, weeks: Math.floor(days / 7), months: Math.floor(days / 30.44), years, businessDays: businessDaysBetween(d1, d2) };
}
function businessDaysBetween(a, b) {
  let n = 0; const d = new Date(a); d.setHours(12, 0, 0, 0);
  const end = new Date(b); end.setHours(12, 0, 0, 0);
  const sign = end >= d ? 1 : -1;
  while (sign > 0 ? d < end : d > end) { d.setDate(d.getDate() + sign); const w = d.getDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}

export function emi({ principal, rate, months }) {
  const p = Number(principal), r = Number(rate) / 1200, n = Number(months);
  if (!(p > 0) || !(n > 0)) throw new Error('Enter the loan amount and the number of months.');
  const emiValue = r === 0 ? p / n : (p * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  const total = emiValue * n;
  return { emi: Math.round(emiValue), total: Math.round(total), interest: Math.round(total - p) };
}

export function utmLink({ url, source, medium, campaign, term, content }) {
  if (!url || !/^https?:\/\//i.test(url)) throw new Error('Enter a full link starting with http:// or https://');
  const u = new URL(url);
  const add = { utm_source: source, utm_medium: medium, utm_campaign: campaign, utm_term: term, utm_content: content };
  for (const [k, v] of Object.entries(add)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

/* ---------- files, data and text ---------- */
export async function zipEntries(files) {
  const entries = [];
  for (const f of files) entries.push({ name: f.name, bytes: await toBytes(f) });
  return zipFiles(entries);
}

export function unzipAll(bytes) {
  const out = [];
  const files = unzipSync(new Uint8Array(bytes));
  for (const name of Object.keys(files)) {
    const data = files[name];
    if (!data || !data.length) continue;
    if (name.endsWith('/')) continue;
    out.push({ name, blob: toBlob(data) });
  }
  return out;
}

export async function sha256Hex(blob) {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function inspectFile(file) {
  const info = { name: file.name, size: file.size, type: file.type || 'unknown' };
  const ext = extName(file.name);
  if (file.type.startsWith('image/')) {
    const img = await loadImage(file);
    info.width = img.naturalWidth; info.height = img.naturalHeight;
  } else if (file.type === 'application/pdf' || ext === 'pdf') {
    info.pages = await pdfPageCount(await toBytes(file));
  }
  if (file.size < 8 * 1024 * 1024) info.sha256 = await sha256Hex(file);
  return info;
}

/* small RFC4180 reader */
export function parseCsv(text, delimiter = ',') {
  const rows = []; let row = [], field = '', quoted = false;
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r[0] || '').trim() !== '');
}

export function toCsv(rows, delimiter = ',') {
  const esc = (v) => { const s = v == null ? '' : String(v); return /["\n\r,;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return rows.map((r) => r.map(esc).join(delimiter)).join('\n');
}

export function csvToJson(text, delimiter = ',') {
  const rows = parseCsv(text, delimiter);
  if (!rows.length) throw new Error('No rows found in this CSV.');
  const head = rows[0].map((h) => h.trim());
  const out = rows.slice(1).map((r) => { const o = {}; head.forEach((h, i) => { o[h] = r[i] ?? ''; }); return o; });
  return JSON.stringify(out, null, 2);
}

export function jsonToCsv(text, delimiter = ',') {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('This is not valid JSON: ' + e.message); }
  const arr = Array.isArray(data) ? data : [data];
  if (!arr.length) throw new Error('The JSON has no rows.');
  const head = [...new Set(arr.flatMap((o) => Object.keys(o)))];
  const rows = [head, ...arr.map((o) => head.map((h) => (o[h] && typeof o[h] === 'object' ? JSON.stringify(o[h]) : o[h] ?? '')))];
  return toCsv(rows, delimiter);
}

export function cleanCsv(text, { dedupe = true, dropEmpty = true, trim = true, delimiter = ',' } = {}) {
  let rows = parseCsv(text, delimiter);
  const before = Math.max(0, rows.length - 1);
  if (trim) rows = rows.map((r) => r.map((c) => c.trim()));
  if (dropEmpty) rows = rows.filter((r, i) => i === 0 || r.some((c) => c !== ''));
  if (dedupe) {
    const seen = new Set(); const out = [rows[0]];
    for (const r of rows.slice(1)) { const k = r.join('\u0001'); if (!seen.has(k)) { seen.add(k); out.push(r); } }
    rows = out;
  }
  const after = Math.max(0, rows.length - 1);
  return { text: toCsv(rows, delimiter), before, after };
}

export function transformText(text, { mode = 'trim', find = '', replace = '', sortLines = false, dedupeLines = false } = {}) {
  let t = text;
  if (['upper', 'lower', 'title', 'sentence', 'sentences', 'camel', 'pascal', 'snake', 'kebab', 'alternating', 'inverse'].includes(mode)) t = changeCase(t, mode === 'sentences' ? 'sentence' : mode);
  if (mode === 'trim' || mode === 'clean') t = t.split('\n').map((l) => l.trim()).join('\n');
  if (mode === 'clean') t = t.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n');
  if (find) t = t.split(find).join(replace);
  if (sortLines) t = t.split('\n').sort((a, b) => a.localeCompare(b)).join('\n');
  if (dedupeLines) { const seen = new Set(); t = t.split('\n').filter((l) => { if (seen.has(l)) return false; seen.add(l); return true; }).join('\n'); }
  return t;
}

export function textStats(text) {
  const t = String(text == null ? '' : text);
  const words = (t.match(/\S+/g) || []).length;
  const chars = t.length;
  const charsNoSpaces = t.replace(/\s/g, '').length;
  const sentences = (t.match(/[^.!?]+[.!?]+/g) || []).length || (words ? 1 : 0);
  const paragraphs = t.trim() ? t.trim().split(/\n\s*\n/).filter((b) => b.trim()).length : 0;
  const lines = t ? t.split('\n').length : 0;
  const nonEmptyLines = t ? t.split('\n').filter((l) => l.trim()).length : 0;
  const uniqueWords = new Set((t.toLowerCase().match(/[\p{L}\p{N}']+/gu) || [])).size;
  return {
    words, chars, charsNoSpaces, sentences, paragraphs, lines, nonEmptyLines, uniqueWords,
    readMinutes: words ? Math.max(1, Math.round(words / 200)) : 0,
    speakMinutes: words ? Math.max(1, Math.round(words / 130)) : 0,
  };
}

/* live counter rows for the text counter tool: label plus formatted value */
export function liveTextStats(text) {
  const st = textStats(text);
  const mins = (m) => (m ? m + (m === 1 ? ' minute' : ' minutes') : '0 minutes');
  return [
    { label: 'Characters', value: String(st.chars) },
    { label: 'Characters, no spaces', value: String(st.charsNoSpaces) },
    { label: 'Words', value: String(st.words) },
    { label: 'Different words', value: String(st.uniqueWords) },
    { label: 'Sentences', value: String(st.sentences) },
    { label: 'Paragraphs', value: String(st.paragraphs) },
    { label: 'Lines', value: String(st.lines) },
    { label: 'Lines with something on them', value: String(st.nonEmptyLines) },
    { label: 'Reading time', value: mins(st.readMinutes) },
    { label: 'Speaking time', value: mins(st.speakMinutes) },
  ];
}

/* one plain sentence describing a text's size, with singular and plural kept straight */
export function describeStats(st, label = 'Text') {
  const p = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  return label + ': ' + p(st.words, 'word', 'words') + ', ' + p(st.chars, 'character', 'characters') + ' (' + st.charsNoSpaces + ' without spaces), '
    + p(st.uniqueWords, 'different word', 'different words') + ', ' + p(st.sentences, 'sentence', 'sentences') + ', '
    + p(st.paragraphs, 'paragraph', 'paragraphs') + ', ' + p(st.lines, 'line', 'lines') + ', about '
    + (st.readMinutes ? p(st.readMinutes, 'minute', 'minutes') : 'no time') + ' to read, '
    + (st.speakMinutes ? p(st.speakMinutes, 'minute', 'minutes') : 'no time') + ' to say out loud';
}

/* line-shape operations: ordering, numbering and wrapping */
export function lineOps(text, { mode = 'none', width = 0 } = {}) {
  const t = String(text == null ? '' : text);
  const lines = t.split('\n');
  const trimEnds = (list) => list.map((l) => l.replace(/\s+$/, ''));
  let out = lines;
  // blank lines carry no order, so a sort keeps them together at the end instead of scattering them
  const solid = lines.filter((l) => l.trim());
  const blanks = lines.filter((l) => !l.trim());
  if (mode === 'az') out = [...solid].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })).concat(blanks);
  else if (mode === 'za') out = [...solid].sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' })).concat(blanks);
  else if (mode === 'length') out = [...solid].sort((a, b) => a.trim().length - b.trim().length).concat(blanks);
  else if (mode === 'numeric') out = [...solid].sort((a, b) => {
    const na = parseFloat(a.replace(/[^\d.-]/g, '')), nb = parseFloat(b.replace(/[^\d.-]/g, ''));
    if (Number.isNaN(na) && Number.isNaN(nb)) return 0;
    if (Number.isNaN(na)) return 1;
    if (Number.isNaN(nb)) return -1;
    return na - nb;
  }).concat(blanks);
  else if (mode === 'reverse') out = [...lines].reverse();
  else if (mode === 'shuffle') {
    out = [...lines];
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  } else if (mode === 'noblank') out = lines.filter((l) => l.trim());
  else if (mode === 'number') {
    const pad = String(lines.length).length;
    let n = 0;
    out = lines.map((l) => (l.trim() ? String(++n).padStart(pad, ' ') + '. ' + l : l));
  } else if (mode === 'trimend') out = trimEnds(lines);
  else if (mode === 'trim') out = lines.map((l) => l.trim());
  else if (mode === 'collapse') {
    out = [];
    for (const l of lines) {
      if (!l.trim() && out.length && !out[out.length - 1].trim()) continue;
      out.push(l);
    }
  }
  else if (mode === 'wrap') {
    const w = Math.max(10, Math.min(200, Number(width) || 72));
    out = [];
    for (const l of lines) {
      if (!l.trim()) { out.push(''); continue; }
      let cur = '';
      for (const word of l.split(/\s+/)) {
        if (!cur) cur = word;
        else if ((cur + ' ' + word).length <= w) cur += ' ' + word;
        else { out.push(cur); cur = word; }
      }
      if (cur) out.push(cur);
    }
  }
  return out.join('\n');
}

/* ---------- markdown and text cleanup (B8) ---------- */

export function slugify(text) {
  return String(text == null ? '' : text)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'section';
}

/* a small markdown reader: headings, lists, quotes, code, rules, links, bold, italics */
export function mdToHtml(md) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
  const lines = String(md == null ? '' : md).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0, list = null;
  const closeList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      const buf = []; i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      i++; closeList(); out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>'); continue;
    }
    if (!line.trim()) { closeList(); i++; continue; }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) { closeList(); out.push('<h' + h[1].length + '>' + inline(h[2]) + '</h' + h[1].length + '>'); i++; continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\S]*$/.test(line) && line.replace(/[\s\-*_]/g, '') === '') { closeList(); out.push('<hr>'); i++; continue; }
    if (/^\s*>/.test(line)) {
      closeList(); const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push('<blockquote>' + inline(buf.join(' ')) + '</blockquote>'); continue;
    }
    const ul = line.match(/^\s*[-*+]\s+(.*)$/), ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ul || ol) {
      const want = ul ? 'ul' : 'ol';
      if (list !== want) { closeList(); out.push('<' + want + '>'); list = want; }
      out.push('<li>' + inline((ul || ol)[1]) + '</li>'); i++; continue;
    }
    closeList();
    const buf = [line]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*>|\s*[-*+]\s|\s*\d+[.)]\s)/.test(lines[i])) buf.push(lines[i++]);
    out.push('<p>' + inline(buf.join(' ')) + '</p>');
  }
  closeList();
  return out.join('\n') + '\n';
}

function htmlDoc(html) {
  const doc = new DOMParser().parseFromString(String(html == null ? '' : html), 'text/html');
  doc.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
  return doc;
}

/* web page markup back to markdown */
export function htmlToMd(html) {
  const doc = htmlDoc(html);
  const walk = (node) => {
    let s = '';
    for (const child of node.childNodes) {
      if (child.nodeType === 3) { s += child.nodeValue.replace(/\s+/g, ' '); continue; }
      if (child.nodeType !== 1) continue;
      const tag = child.tagName.toLowerCase();
      const inner = walk(child);
      if (/^h[1-6]$/.test(tag)) s += '\n\n' + '#'.repeat(Number(tag[1])) + ' ' + inner.trim() + '\n\n';
      else if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article') s += '\n\n' + inner.trim() + '\n\n';
      else if (tag === 'br') s += '  \n';
      else if (tag === 'strong' || tag === 'b') s += '**' + inner.trim() + '**';
      else if (tag === 'em' || tag === 'i') s += '*' + inner.trim() + '*';
      else if (tag === 'code' && (!child.parentNode || child.parentNode.tagName.toLowerCase() !== 'pre')) s += '`' + inner.trim() + '`';
      else if (tag === 'pre') s += '\n\n```\n' + child.textContent.replace(/\n+$/, '') + '\n```\n\n';
      else if (tag === 'a') s += '[' + inner.trim() + '](' + (child.getAttribute('href') || '') + ')';
      else if (tag === 'img') s += '![' + (child.getAttribute('alt') || '') + '](' + (child.getAttribute('src') || '') + ')';
      else if (tag === 'li') s += '- ' + inner.trim() + '\n';
      else if (tag === 'ul' || tag === 'ol') s += '\n\n' + inner.trim() + '\n\n';
      else if (tag === 'blockquote') s += '\n\n> ' + inner.trim().replace(/\n/g, '\n> ') + '\n\n';
      else if (tag === 'hr') s += '\n\n---\n\n';
      else if (tag === 'td' || tag === 'th') s += inner.trim() + ' | ';
      else if (tag === 'tr') s += '\n| ' + inner.trim();
      else s += inner;
    }
    return s;
  };
  return walk(doc.body).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/* just the words from a web page, no tags */
export function stripHtml(html) {
  const doc = htmlDoc(html);
  doc.querySelectorAll('br,p,div,li,h1,h2,h3,h4,h5,h6,tr,blockquote,pre,section,article').forEach((n) => n.append('\n'));
  return doc.body.textContent.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/* a clickable contents list built from the headings */
export function mdToc(md) {
  const items = [];
  for (const line of String(md == null ? '' : md).split('\n')) {
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (m) items.push({ level: m[1].length, text: m[2].trim() });
  }
  if (!items.length) return '';
  const base = items.reduce((a, b) => Math.min(a, b.level), 6);
  return items.map((it) => '  '.repeat(Math.max(0, it.level - base)) + '- [' + it.text + '](#' + slugify(it.text) + ')').join('\n') + '\n';
}

/* every link in the text, markdown style or plain */
export function mdLinks(md) {
  const t = String(md == null ? '' : md);
  const seen = new Set(); const rows = [];
  for (const m of t.matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)) {
    if (seen.has(m[2])) continue; seen.add(m[2]); rows.push({ text: m[1].trim() || m[2], url: m[2] });
  }
  for (const m of t.matchAll(/(?<![(<\w])(https?:\/\/[^\s)>\]]+)/g)) {
    if (seen.has(m[1])) continue; seen.add(m[1]); rows.push({ text: '', url: m[1] });
  }
  return rows;
}

/* the links on a page, taken from the markup rather than guessed with a pattern */
export function htmlLinks(html) {
  const doc = htmlDoc(html);
  const rows = [];
  const seen = new Set();
  for (const a of doc.querySelectorAll('a[href]')) {
    const url = a.getAttribute('href').trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    rows.push({ text: a.textContent.replace(/\s+/g, ' ').trim(), url });
  }
  return rows;
}

/* typographic quotes and dashes in, or back out again */
export function smartQuotes(text) {
  return String(text == null ? '' : text)
    .replace(/(^|[\s([{])"/g, '$1\u201c').replace(/"/g, '\u201d')
    .replace(/(^|[\s([{])'/g, '$1\u2018').replace(/'/g, '\u2019')
    .replace(/---/g, '\u2014').replace(/--/g, '\u2013').replace(/\.\.\./g, '\u2026');
}

export function straightQuotes(text) {
  return String(text == null ? '' : text)
    .replace(/[\u2018\u2019\u201a\u201b\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...');
}

/* tidy spacing without touching the words */
export function tidySpaces(text, { removeBreaks = false } = {}) {
  let t = String(text == null ? '' : text).replace(/\u00a0/g, ' ');
  t = t.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').replace(/^ | $/g, '')).join('\n');
  t = t.replace(/\n{3,}/g, '\n\n');
  if (removeBreaks) t = t.replace(/\n+/g, ' ').replace(/ {2,}/g, ' ');
  return t;
}

/* invisible characters people paste in from the web */
export function stripInvisible(text) {
  return String(text == null ? '' : text)
    .replace(/[\u200b-\u200d\u2060\ufeff\u00ad\u180e]/g, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/\u00a0/g, ' ');
}

/* spaces and tabs made visible so a layout problem can be seen */
export function showWhitespace(text) {
  return String(text == null ? '' : text)
    .replace(/\t/g, '\u21e5')
    .replace(/\u00a0/g, '\u2423')
    .replace(/ /g, '\u00b7')
    .replace(/$/gm, '\u00b6');
}

const LOREM_WORDS = ('lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ' +
  'enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit ' +
  'voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt ' +
  'mollit anim id est laborum').split(' ');

export function loremIpsum({ paragraphs = 3, sentences = 4, startWithLorem = true } = {}) {
  const pcount = Math.max(1, Math.min(20, Number(paragraphs) || 3));
  const scount = Math.max(1, Math.min(20, Number(sentences) || 4));
  // the word list starts with the classic opening; skip it unless it was asked for, so the switch means something
  let n = startWithLorem ? 5 : 12;
  const word = () => LOREM_WORDS[n++ % LOREM_WORDS.length];
  const sentence = () => {
    const len = 6 + Math.floor(Math.random() * 8);
    const words = Array.from({ length: len }, word);
    const s = words.join(' ');
    return s.charAt(0).toUpperCase() + s.slice(1) + '.';
  };
  const blocks = [];
  for (let p = 0; p < pcount; p++) {
    const ss = Array.from({ length: scount }, sentence);
    if (p === 0 && startWithLorem) ss[0] = 'Lorem ipsum dolor sit amet, ' + ss[0].charAt(0).toLowerCase() + ss[0].slice(1);
    blocks.push(ss.join(' '));
  }
  return blocks.join('\n\n') + '\n';
}

/* words used more than once, commonest first */
export function duplicateWords(text, limit = 40) {
  const counts = new Map();
  for (const w of (String(text == null ? '' : text).toLowerCase().match(/[\p{L}\p{N}'\u0900-\u097f]+/gu) || [])) {
    if (w.length < 3) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return [...counts.entries()].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit);
}

/* phrases of a few words that keep coming back */
export function repeatedPhrases(text, size = 3, limit = 30) {
  const words = (String(text == null ? '' : text).toLowerCase().match(/[\p{L}\p{N}'\u0900-\u097f]+/gu) || []);
  const counts = new Map();
  for (let i = 0; i + size <= words.length; i++) {
    const phrase = words.slice(i, i + size).join(' ');
    counts.set(phrase, (counts.get(phrase) || 0) + 1);
  }
  return [...counts.entries()].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit);
}

/* line by line comparison of two texts */
export function textDiff(a, b) {
  const A = String(a == null ? '' : a).replace(/\r\n?/g, '\n').split('\n');
  const B = String(b == null ? '' : b).replace(/\r\n?/g, '\n').split('\n');
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { rows.push({ type: 'same', text: A[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { rows.push({ type: 'del', text: A[i] }); i++; }
    else { rows.push({ type: 'add', text: B[j] }); j++; }
  }
  while (i < n) rows.push({ type: 'del', text: A[i++] });
  while (j < m) rows.push({ type: 'add', text: B[j++] });
  return rows;
}

export function diffReport(rows) {
  const added = rows.filter((r) => r.type === 'add').length;
  const removed = rows.filter((r) => r.type === 'del').length;
  const head = added + removed === 0
    ? 'The two texts are the same, line for line.\n'
    : added + ' line(s) added, ' + removed + ' line(s) removed.\n';
  const body = rows.map((r) => (r.type === 'same' ? '  ' : r.type === 'add' ? '+ ' : '- ') + r.text).join('\n');
  return head + '\n' + body + '\n';
}

/* ---------- encode and decode (B9) ---------- */

const utf8 = (s) => new TextEncoder().encode(String(s == null ? '' : s));
const fromUtf8 = (bytes) => new TextDecoder().decode(new Uint8Array(bytes));

export function b32Encode(text) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = utf8(text);
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  while (out.length % 8) out += '=';
  return out;
}

export function b32Decode(text) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(text || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  const bytes = [];
  let bits = 0, value = 0;
  for (const ch of clean) {
    value = (value << 5) | alphabet.indexOf(ch); bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return fromUtf8(bytes);
}

export function hexEncode(text) {
  return [...utf8(text)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexDecode(text) {
  const clean = String(text || '').replace(/[^0-9a-fA-F]/g, '');
  if (clean.length % 2) throw new Error('Hex needs an even number of digits.');
  const bytes = [];
  for (let i = 0; i < clean.length; i += 2) bytes.push(parseInt(clean.slice(i, i + 2), 16));
  return fromUtf8(bytes);
}

export function htmlEntities(text) {
  // walk by whole characters so an emoji becomes one entity instead of two broken halves
  let out = '';
  for (const c of String(text == null ? '' : text)) {
    const cp = c.codePointAt(0);
    if (c === '&') out += '&amp;';
    else if (c === '<') out += '&lt;';
    else if (c === '>') out += '&gt;';
    else if (c === '"') out += '&quot;';
    else if (c === "'") out += '&#39;';
    else if (cp > 0x7e) out += '&#' + cp + ';';
    else out += c;
  }
  return out;
}

export function htmlUnescape(text) {
  const doc = new DOMParser().parseFromString('<body>' + String(text == null ? '' : text) + '</body>', 'text/html');
  return doc.body.textContent;
}

export function jsonEscape(text) {
  return JSON.stringify(String(text == null ? '' : text)).slice(1, -1);
}

export function jsonUnescape(text) {
  const raw = String(text == null ? '' : text).trim();
  const body = raw.startsWith('"') && raw.endsWith('"') ? raw : '"' + raw.replace(/\\?"/g, '\\"') + '"';
  try { return JSON.parse(body); } catch { throw new Error('That does not look like an escaped JSON string.'); }
}

export function unicodeEscape(text) {
  return [...String(text == null ? '' : text)].map((c) => {
    const cp = c.codePointAt(0);
    if (cp > 0xffff) {
      const v = cp - 0x10000;
      return '\\u' + (0xd800 + (v >> 10)).toString(16).padStart(4, '0') + '\\u' + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0');
    }
    return cp > 0x7e || cp < 0x20 ? '\\u' + cp.toString(16).padStart(4, '0') : c;
  }).join('');
}

export function unicodeUnescape(text) {
  return String(text == null ? '' : text)
    .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

export function rot13(text) {
  return String(text == null ? '' : text).replace(/[a-zA-Z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
  K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
  U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-',
  '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-', '"': '.-..-.',
  '$': '...-..-', '@': '.--.-.',
};

export function morseEncode(text) {
  return String(text == null ? '' : text).toUpperCase().split('\n').map((line) => line.split(' ')
    .map((word) => [...word].map((c) => MORSE[c] || '').filter(Boolean).join(' '))
    .filter(Boolean).join(' / ')).join('\n');
}

export function morseDecode(text) {
  const rev = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
  return String(text == null ? '' : text).trim().split('\n').map((line) => line.split(/\s*\/\s*/)
    .map((word) => word.trim().split(/\s+/).map((code) => rev[code] || '').join(''))
    .join(' ')).join('\n');
}

export function binaryEncode(text) {
  return [...utf8(text)].map((b) => b.toString(2).padStart(8, '0')).join(' ');
}

export function binaryDecode(text) {
  const bits = String(text || '').replace(/[^01]/g, '');
  if (!bits.length || bits.length % 8) throw new Error('Binary needs groups of eight 0s and 1s.');
  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return fromUtf8(bytes);
}

export function octalEncode(text) {
  return [...utf8(text)].map((b) => b.toString(8).padStart(3, '0')).join(' ');
}

export function octalDecode(text) {
  const groups = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!groups.length) throw new Error('Nothing to decode.');
  const bytes = groups.map((g) => {
    const n = parseInt(g, 8);
    if (Number.isNaN(n) || n > 255) throw new Error('"' + g + '" is not an octal byte.');
    return n;
  });
  return fromUtf8(bytes);
}

export function asciiCodes(text) {
  return [...String(text == null ? '' : text)].map((c) => c.codePointAt(0)).join(' ');
}

export function asciiFromCodes(text) {
  const nums = String(text || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (!nums.length || nums.some((n) => Number.isNaN(n))) throw new Error('Give me numbers separated by spaces.');
  return String.fromCodePoint(...nums);
}

/* the parts of a link, spelled out */
export function urlParse(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new Error('That does not look like a full link. Include https:// at the start.'); }
  const params = [...u.searchParams.entries()];
  const rows = [
    ['Protocol', u.protocol.replace(':', '')],
    ['Host', u.hostname],
    ['Port', u.port || 'default'],
    ['Path', u.pathname],
    ['Fragment', u.hash ? u.hash.slice(1) : 'none'],
    ['Query parameters', params.length ? String(params.length) : 'none'],
  ];
  const body = rows.map(([k, v]) => k + ': ' + v).join('\n')
    + (params.length ? '\n\n' + params.map(([k, v]) => '  ' + k + ' = ' + v).join('\n') : '') + '\n';
  return { rows, params, text: body, url: u };
}

/* drop the tracking rubbish that gets copied along with a link */
export function urlClean(raw) {
  const src = String(raw || '').trim();
  let u;
  try { u = new URL(src); } catch { throw new Error('That does not look like a full link. Include https:// at the start.'); }
  const junk = /^(utm_|ga_|fbclid$|gclid$|dclid$|msclkid$|yclid$|twclid$|igshid$|mc_cid$|mc_eid$|_ga$|ref$|referrer$|source$|si$|spm$|scid$)/i;
  const removed = [];
  for (const key of [...u.searchParams.keys()]) {
    if (junk.test(key)) { removed.push(key); u.searchParams.delete(key); }
  }
  const clean = u.toString();
  return { url: clean, removed, text: clean + '\n' + (removed.length ? '\nRemoved: ' + removed.join(', ') + '\n' : '\nNothing to remove.\n') };
}

/* ---------- formatters and data conversion (B10) ---------- */

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

export function formatHtml(html, { minify = false } = {}) {
  const src = String(html == null ? '' : html).replace(/\r\n?/g, '\n');
  if (minify) return src.replace(/>\s+</g, '><').replace(/[ \t]{2,}/g, ' ').trim() + '\n';
  const tokens = mergeInline(src.replace(/>\s+</g, '><').split(/(<[^>]+>)/).filter((t) => t.trim()));
  let depth = 0;
  const out = [];
  for (const tok of tokens) {
    if (/^<\//.test(tok)) { depth = Math.max(0, depth - 1); out.push('  '.repeat(depth) + tok); }
    else if (/^</.test(tok)) {
      out.push('  '.repeat(depth) + tok);
      const name = (tok.match(/^<\s*([a-zA-Z0-9-]+)/) || [])[1];
      const complete = /^<([a-zA-Z0-9-]+)[^>]*>[\s\S]*<\/\1>$/.test(tok);
      if (name && !complete && !VOID_TAGS.has(name.toLowerCase()) && !/\/>$/.test(tok) && !/^<!/.test(tok)) depth++;
    } else out.push('  '.repeat(depth) + tok.trim());
  }
  return out.join('\n') + '\n';
}

/* <p>Hello</p> reads better on one line than split over three */
function mergeInline(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i];
    const text = tokens[i + 1];
    const close = tokens[i + 2];
    if (/^<[a-zA-Z]/.test(open) && !/\/>$/.test(open) && text && !/^</.test(text) && close && /^<\//.test(close)) {
      const name = (open.match(/^<\s*([a-zA-Z0-9-]+)/) || [])[1];
      if (close.toLowerCase() === ('</' + String(name).toLowerCase() + '>')) {
        out.push(open + text.trim() + close);
        i += 2;
        continue;
      }
    }
    out.push(tokens[i]);
  }
  return out;
}

export function formatXml(xml, { minify = false } = {}) {
  const src = String(xml == null ? '' : xml).replace(/\r\n?/g, '\n');
  if (minify) return src.replace(/>\s+</g, '><').replace(/[ \t]{2,}/g, ' ').trim() + '\n';
  const tokens = mergeInline(src.replace(/>\s+</g, '><').split(/(<[^>]+>)/).filter((t) => t.trim()));
  let depth = 0;
  const out = [];
  for (const tok of tokens) {
    if (/^<\//.test(tok)) { depth = Math.max(0, depth - 1); out.push('  '.repeat(depth) + tok); }
    else if (/^</.test(tok)) {
      out.push('  '.repeat(depth) + tok);
      const complete = /^<([a-zA-Z0-9-]+)[^>]*>[\s\S]*<\/\1>$/.test(tok);
      if (!complete && !/\/>$/.test(tok) && !/^<[?!]/.test(tok)) depth++;
    } else out.push('  '.repeat(depth) + tok.trim());
  }
  return out.join('\n') + '\n';
}

export function formatCss(css, { minify = false } = {}) {
  const src = String(css == null ? '' : css).replace(/\/\*[\s\S]*?\*\//g, '');
  if (minify) return src.replace(/\s+/g, ' ').replace(/\s*([{};:,>+])\s*/g, '$1').replace(/;}/g, '}').trim() + '\n';
  const flat = src.replace(/\s+/g, ' ').replace(/\s*{\s*/g, ' {\n').replace(/;\s*/g, ';\n').replace(/\s*}\s*/g, '\n}\n');
  let depth = 0;
  return flat.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    if (l.startsWith('}')) depth = Math.max(0, depth - 1);
    // a declaration reads better with a space after the colon; selectors must keep theirs
    const isDeclaration = !l.endsWith('{') && !l.startsWith('}') && !l.startsWith('@') && l.includes(':');
    const body = isDeclaration ? l.replace(':', ': ') : l;
    const line = '  '.repeat(depth) + body;
    if (l.endsWith('{')) depth++;
    return line;
  }).join('\n') + '\n';
}

const SQL_BREAKS = ['FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'JOIN', 'UNION ALL', 'UNION', 'VALUES', 'SET', 'ON'];

export function formatSql(sql, { minify = false } = {}) {
  let t = String(sql == null ? '' : sql).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (minify) return t + '\n';
  t = t.replace(/\b(select|from|where|and|or|group by|order by|insert into|update|delete from|set|values|join|left join|right join|inner join|on|as|limit|offset|having|union all|union)\b/gi, (m) => m.toUpperCase());
  for (const kw of SQL_BREAKS) t = t.replace(new RegExp(' ' + kw, 'g'), '\n' + kw);
  return t.replace(/\n{2,}/g, '\n').trim() + '\n';
}

/* ---------- a small YAML reader and writer, enough for config files ---------- */

function yamlScalar(raw) {
  const t = String(raw).trim();
  if (!t.length) return '';
  if (t === 'null' || t === '~') return null;
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  if (/^-?\d*\.\d+$/.test(t)) return parseFloat(t);
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  if (t.startsWith('[') && t.endsWith(']')) return t.slice(1, -1).split(',').map((v) => v.trim()).filter(Boolean).map(yamlScalar);
  return t;
}

export function yamlParse(text) {
  const lines = [];
  for (const line of String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim() || /^\s*#/.test(line) || /^---\s*$/.test(line)) continue;
    lines.push({ indent: line.match(/^ */)[0].length, text: line.trim() });
  }
  let idx = 0;
  const parseBlock = (indent) => {
    if (idx >= lines.length) return null;
    const isList = /^-(\s|$)/.test(lines[idx].text);
    if (isList) {
      const arr = [];
      while (idx < lines.length && lines[idx].indent === indent && /^-(\s|$)/.test(lines[idx].text)) {
        const rest = lines[idx].text.replace(/^-\s*/, '');
        idx++;
        if (!rest) arr.push(idx < lines.length && lines[idx].indent > indent ? parseBlock(lines[idx].indent) : null);
        else if (/^[^:]+:\s?/.test(rest)) {
          const obj = {};
          const m = rest.match(/^([^:]+):\s*(.*)$/);
          const key = String(yamlScalar(m[1]));
          obj[key] = m[2] ? yamlScalar(m[2]) : (idx < lines.length && lines[idx].indent > indent ? parseBlock(lines[idx].indent) : null);
          while (idx < lines.length && lines[idx].indent > indent) {
            const mm = lines[idx].text.match(/^([^:]+):\s*(.*)$/);
            if (!mm) { idx++; continue; }
            const at = lines[idx].indent;
            idx++;
            obj[String(yamlScalar(mm[1]))] = mm[2] ? yamlScalar(mm[2]) : (idx < lines.length && lines[idx].indent > at ? parseBlock(lines[idx].indent) : null);
          }
          arr.push(obj);
        } else arr.push(yamlScalar(rest));
      }
      return arr;
    }
    const obj = {};
    while (idx < lines.length && lines[idx].indent === indent) {
      const m = lines[idx].text.match(/^([^:]+):\s*(.*)$/);
      if (!m) { idx++; continue; }
      const at = lines[idx].indent;
      idx++;
      obj[String(yamlScalar(m[1]))] = m[2] ? yamlScalar(m[2]) : (idx < lines.length && lines[idx].indent > at ? parseBlock(lines[idx].indent) : null);
    }
    return obj;
  };
  return parseBlock(lines.length ? lines[0].indent : 0);
}

export function jsonToYaml(value, indent = 0) {
  const pad = '  '.repeat(indent);
  const needsQuote = (s) => /^$|^[\s]|[:#?*&!|>'"%@`{}[\],]|\s$|^(true|false|null|~|-?\d+(\.\d+)?)$/i.test(s);
  const scalar = (v) => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'number') return String(v);
    const s = String(v);
    return needsQuote(s) ? JSON.stringify(s) : s;
  };
  if (Array.isArray(value)) {
    if (!value.length) return pad + '[]\n';
    return value.map((v) => {
      if (v && typeof v === 'object') return pad + '- ' + jsonToYaml(v, indent + 1).replace(/^\s+/, '');
      return pad + '- ' + scalar(v) + '\n';
    }).join('');
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (!keys.length) return pad + '{}\n';
    return keys.map((k) => {
      const v = value[k];
      if (v && typeof v === 'object' && ((Array.isArray(v) && v.length) || (!Array.isArray(v) && Object.keys(v).length))) {
        return pad + k + ':\n' + jsonToYaml(v, indent + 1);
      }
      if (Array.isArray(v)) return pad + k + ': []\n';
      if (v && typeof v === 'object') return pad + k + ': {}\n';
      return pad + k + ': ' + scalar(v) + '\n';
    }).join('');
  }
  return pad + scalar(value) + '\n';
}

/* ---------- XML and JSON ---------- */

export function xmlToJson(xml) {
  const doc = new DOMParser().parseFromString(String(xml == null ? '' : xml), 'application/xml');
  const err = doc.querySelector('parsererror');
  if (err) throw new Error('That XML has a problem: ' + err.textContent.replace(/\s+/g, ' ').slice(0, 120));
  const toValue = (el) => {
    const obj = {};
    for (const a of el.attributes) obj['@' + a.name] = a.value;
    const kids = [...el.children];
    if (!kids.length) {
      const text = el.textContent.trim();
      if (!Object.keys(obj).length) return text;
      if (text) obj['#text'] = text;
      return obj;
    }
    for (const kid of kids) {
      const v = toValue(kid);
      if (obj[kid.tagName] === undefined) obj[kid.tagName] = v;
      else if (Array.isArray(obj[kid.tagName])) obj[kid.tagName].push(v);
      else obj[kid.tagName] = [obj[kid.tagName], v];
    }
    return obj;
  };
  return { [doc.documentElement.tagName]: toValue(doc.documentElement) };
}

export function jsonToXml(value, rootName = 'root') {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const build = (name, v, indent) => {
    const pad = '  '.repeat(indent);
    if (v === null || v === undefined) return pad + '<' + name + '/>\n';
    if (typeof v !== 'object') return pad + '<' + name + '>' + esc(v) + '</' + name + '>\n';
    if (Array.isArray(v)) return v.map((item) => build(name, item, indent)).join('');
    const attrs = Object.entries(v).filter(([k]) => k.startsWith('@')).map(([k, val]) => ' ' + k.slice(1) + '="' + esc(val) + '"').join('');
    const inner = Object.entries(v).filter(([k]) => !k.startsWith('@'));
    const textNode = inner.find(([k]) => k === '#text');
    const kids = inner.filter(([k]) => k !== '#text');
    if (!kids.length) return pad + '<' + name + attrs + '>' + (textNode ? esc(textNode[1]) : '') + '</' + name + '>\n';
    return pad + '<' + name + attrs + '>\n' + kids.map(([k, val]) => build(k, val, indent + 1)).join('') + pad + '</' + name + '>\n';
  };
  const body = (value && typeof value === 'object' && !Array.isArray(value)) ? value : { [rootName]: value };
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + Object.entries(body).map(([k, v]) => build(k, v, 0)).join('');
}

/* ---------- JSON extras ---------- */

export function jsonSortKeys(value) {
  if (Array.isArray(value)) return value.map(jsonSortKeys);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort((a, b) => a.localeCompare(b)).reduce((acc, k) => { acc[k] = jsonSortKeys(value[k]); return acc; }, {});
  }
  return value;
}

export function jsonFlatten(value, prefix = '', out = {}) {
  if (Array.isArray(value)) {
    value.forEach((v, i) => jsonFlatten(v, prefix ? prefix + '[' + i + ']' : '[' + i + ']', out));
    if (!value.length && prefix) out[prefix] = '[]';
    return out;
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (!keys.length && prefix) out[prefix] = '{}';
    for (const k of keys) jsonFlatten(value[k], prefix ? prefix + '.' + k : k, out);
    return out;
  }
  out[prefix] = value;
  return out;
}

/* ---------- request snippets and regex (B11) ---------- */

export function parseHeaderLines(text) {
  const rows = [];
  for (const line of String(text == null ? '' : text).split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf(':');
    if (i < 1) continue;
    rows.push([t.slice(0, i).trim(), t.slice(i + 1).trim()]);
  }
  return rows;
}

export function buildRequests({ method = 'GET', url = '', headers = '', body = '' } = {}) {
  const m = String(method || 'GET').toUpperCase();
  const target = String(url || '').trim();
  if (!target) throw new Error('Put in the address you want to call first.');
  if (!/^https?:\/\//i.test(target)) throw new Error('The address should start with http:// or https://');
  const head = parseHeaderLines(headers);
  const payload = String(body || '').trim();
  let parsed = null;
  if (payload) { try { parsed = JSON.parse(payload); } catch { parsed = null; } }
  const hasBody = payload.length > 0 && m !== 'GET' && m !== 'HEAD';
  const out = [];

  const curlLines = ["curl -X " + m + " '" + target + "'"];
  for (const [k, v] of head) curlLines.push("  -H '" + k + ": " + v.replace(/'/g, "'\\''") + "'");
  if (hasBody) curlLines.push("  --data-raw '" + payload.replace(/'/g, "'\\''") + "'");
  out.push({ name: 'request.sh', text: curlLines.join(' \\\n') + '\n', note: 'cURL' });

  const fetchHead = head.length ? '  headers: { ' + head.map(([k, v]) => JSON.stringify(k) + ': ' + JSON.stringify(v)).join(', ') + ' },\n' : '';
  const fetchBody = hasBody ? '  body: ' + (parsed ? 'JSON.stringify(' + JSON.stringify(parsed) + ')' : JSON.stringify(payload)) + ',\n' : '';
  const fetchText = 'const res = await fetch(' + JSON.stringify(target) + ', {\n  method: ' + JSON.stringify(m) + ',\n' + fetchHead + fetchBody + '});\nif (!res.ok) throw new Error("HTTP " + res.status);\nconst data = await res.json();\n';
  out.push({ name: 'request-fetch.js', text: fetchText, note: 'fetch' });

  const axArgs = [JSON.stringify(target)];
  if (hasBody) axArgs.push(parsed ? JSON.stringify(parsed) : JSON.stringify(payload));
  const axOpts = head.length ? '{ headers: { ' + head.map(([k, v]) => JSON.stringify(k) + ': ' + JSON.stringify(v)).join(', ') + ' } }' : '';
  if (axOpts) axArgs.push(axOpts);
  const axMethod = m.toLowerCase() === 'delete' ? 'delete' : m.toLowerCase();
  const axText = 'import axios from "axios";\n\nconst { data } = await axios.' + axMethod + '(' + axArgs.join(', ') + ');\n';
  out.push({ name: 'request-axios.js', text: axText, note: 'axios' });

  const httpParts = ['http ' + m + ' ' + target];
  for (const [k, v] of head) httpParts.push(k + ':' + v);
  if (hasBody) httpParts.push("<<< '" + payload.replace(/'/g, "'\\''") + "'");
  out.push({ name: 'request-httpie.sh', text: httpParts.join(' ') + '\n', note: 'HTTPie' });

  if (target.includes('?')) {
    const u = new URL(target);
    const params = [...u.searchParams.entries()];
    if (params.length) out.push({ name: 'query-parameters.txt', text: params.map(([k, v]) => k + ' = ' + v).join('\n') + '\n', note: params.length + ' parameter(s) in the address' });
  }
  return out;
}

/* ---------- regular expressions ---------- */

export function regexRun(text, pattern, flags = 'g') {
  const src = String(pattern == null ? '' : pattern);
  if (!src) return { ok: false, error: 'Type a pattern first.', matches: [] };
  let re;
  try { re = new RegExp(src, String(flags || '').replace(/[^gimsuy]/g, '')); }
  catch (e) { return { ok: false, error: e.message.replace(/^Invalid regular expression:\s*/, 'Invalid pattern: '), matches: [] }; }
  const subject = String(text == null ? '' : text);
  const matches = [];
  if (re.global) {
    let guard = 0;
    for (const m of subject.matchAll(re)) {
      matches.push({ text: m[0], index: m.index, groups: m.slice(1) });
      if (++guard > 5000) break;
      if (m[0] === '') re.lastIndex++;
    }
  } else {
    const m = re.exec(subject);
    if (m) matches.push({ text: m[0], index: m.index, groups: m.slice(1) });
  }
  return { ok: true, error: '', matches, re };
}

export function regexSplit(text, pattern, flags = '') {
  const r = regexRun(text, pattern, String(flags || '').replace('g', ''));
  if (!r.ok) throw new Error(r.error);
  return String(text == null ? '' : text).split(r.re).map((s) => s);
}

export function regexEscape(text) {
  return String(text == null ? '' : text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* the highlighted text, as safe html, for the live tester */
export function regexHighlight(text, pattern, flags = 'g') {
  const subject = String(text == null ? '' : text);
  const r = regexRun(subject, pattern, flags);
  if (!r.ok || !r.matches.length) return '';
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let out = '', at = 0;
  for (const m of r.matches) {
    if (m.index < at) continue;
    out += esc(subject.slice(at, m.index)) + '<mark>' + esc(m.text) + '</mark>';
    at = m.index + m.text.length;
  }
  out += esc(subject.slice(at));
  return out;
}

export const REGEX_REFERENCE = [
  ['.', 'any single character'],
  ['\\d', 'a digit, \\D anything but a digit'],
  ['\\w', 'a letter, digit or underscore, \\W the opposite'],
  ['\\s', 'a space, tab or line break, \\S the opposite'],
  ['^', 'the start of the text, or of a line with the m flag'],
  ['$', 'the end of the text, or of a line with the m flag'],
  ['*', 'zero or more of the thing before it'],
  ['+', 'one or more of the thing before it'],
  ['?', 'zero or one, or makes the thing before it lazy'],
  ['{2,5}', 'between two and five times'],
  ['[abc]', 'any one of a, b or c'],
  ['[^abc]', 'any character except a, b or c'],
  ['(abc)', 'a group you can read back'],
  ['(?:abc)', 'a group you do not want to read back'],
  ['a|b', 'a or b'],
  ['\\b', 'a word boundary'],
  ['(?=abc)', 'a lookahead: what follows must match'],
  ['(?<=abc)', 'a lookbehind: what comes before must match'],
];

/* ---------- addresses, permissions and reference sheets (B12) ---------- */

const ipParts = (ip) => {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) throw new Error('An IPv4 address has four numbers, like 192.168.1.10');
  return parts.map((p) => {
    if (!/^\d{1,3}$/.test(p)) throw new Error('"' + p + '" is not a number between 0 and 255.');
    const n = Number(p);
    if (n > 255) throw new Error('"' + p + '" is bigger than 255.');
    return n;
  });
};

const ipToInt = (ip) => ipParts(ip).reduce((acc, n) => (acc * 256) + n, 0);
const intToIp = (n) => [24, 16, 8, 0].map((shift) => Math.floor(n / Math.pow(2, shift)) % 256).join('.');

export function explainIpv4(ip) {
  const parts = ipParts(ip);
  const value = ipToInt(ip);
  const isPrivate = /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
  const isLoop = /^127\./.test(ip);
  return [
    ['Address', parts.join('.')],
    ['Binary', parts.map((n) => n.toString(2).padStart(8, '0')).join('.')],
    ['Hex', parts.map((n) => '0x' + n.toString(16).padStart(2, '0')).join('.')],
    ['As one number', String(value)],
    ['Range', isLoop ? 'this computer only' : isPrivate ? 'private network' : 'public address'],
  ];
}

export function subnetInfo(cidr) {
  const raw = String(cidr || '').trim();
  const [ip, prefixRaw] = raw.split('/');
  if (prefixRaw === undefined) throw new Error('Add the prefix length after a slash, like 192.168.1.10/24');
  const prefix = Number(prefixRaw);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) throw new Error('The prefix after the slash goes from 0 to 32.');
  const maskInt = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const netInt = (ipToInt(ip) & maskInt) >>> 0; // keep it unsigned, bit maths goes negative above 2^31
  const broadcast = (netInt | (~maskInt >>> 0)) >>> 0;
  const size = Math.pow(2, 32 - prefix);
  const usable = prefix >= 31 ? size : size - 2;
  return {
    cidr: intToIp(netInt) + '/' + prefix,
    mask: intToIp(maskInt),
    wildcard: intToIp(~maskInt >>> 0),
    network: intToIp(netInt),
    broadcast: intToIp(broadcast),
    first: intToIp(prefix >= 31 ? netInt : netInt + 1),
    last: intToIp(prefix >= 31 ? broadcast : broadcast - 1),
    hosts: usable,
    prefix,
    rows: [
      ['Network', intToIp(netInt)],
      ['Broadcast', intToIp(broadcast)],
      ['Subnet mask', intToIp(maskInt)],
      ['Wildcard', intToIp(~maskInt >>> 0)],
      ['First usable', intToIp(prefix >= 31 ? netInt : netInt + 1)],
      ['Last usable', intToIp(prefix >= 31 ? broadcast : broadcast - 1)],
      ['Usable addresses', String(usable)],
      ['Prefix', '/' + prefix],
    ],
  };
}

export function rangeToCidrs(start, end) {
  let a = ipToInt(start), b = ipToInt(end);
  if (a > b) { const t = a; a = b; b = t; }
  const out = [];
  while (a <= b && out.length < 256) {
    let prefix = 32;
    while (prefix > 0) {
      const size = Math.pow(2, 32 - (prefix - 1));
      if (a % size !== 0) break;
      if (a + size - 1 > b) break;
      prefix--;
    }
    out.push(intToIp(a) + '/' + prefix);
    a += Math.pow(2, 32 - prefix);
  }
  return out;
}

export function splitSubnets(cidr, newPrefix) {
  const info = subnetInfo(cidr);
  const target = Number(newPrefix);
  if (!Number.isInteger(target) || target <= info.prefix || target > 32) {
    throw new Error('The new prefix has to be bigger than ' + info.prefix + ' and no more than 32.');
  }
  const count = Math.pow(2, target - info.prefix);
  if (count > 256) throw new Error('That would be ' + count + ' subnets. Pick a smaller jump, up to 256.');
  const size = Math.pow(2, 32 - target);
  const base = ipToInt(info.network);
  const out = [];
  for (let i = 0; i < count; i++) {
    const net = base + i * size;
    out.push(intToIp(net) + '/' + target + '  (' + intToIp(net) + ' to ' + intToIp(net + size - 1) + ')');
  }
  return out;
}

export function ipv6Expand(ip) {
  const raw = String(ip || '').trim().toLowerCase();
  if (!raw.includes(':')) throw new Error('That is not an IPv6 address.');
  const halves = raw.split('::');
  if (halves.length > 2) throw new Error('An IPv6 address has only one :: in it.');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && left.length !== 8) throw new Error('A full IPv6 address has eight groups.');
  const groups = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right];
  return groups.map((g) => {
    if (!/^[0-9a-f]{1,4}$/.test(g)) throw new Error('"' + g + '" is not a group of hex digits.');
    return g.padStart(4, '0');
  }).join(':');
}

export function ipv6Compress(ip) {
  const full = ipv6Expand(ip).split(':').map((g) => g.replace(/^0+/, '') || '0');
  let bestAt = -1, bestLen = 0;
  for (let i = 0; i < full.length; i++) {
    if (full[i] !== '0') continue;
    let j = i;
    while (j < full.length && full[j] === '0') j++;
    if (j - i > bestLen) { bestLen = j - i; bestAt = i; }
    i = j - 1;
  }
  if (bestLen < 2) return full.join(':');
  return full.slice(0, bestAt).join(':') + '::' + full.slice(bestAt + bestLen).join(':');
}

const BIT_VALUE = { r: 4, w: 2, x: 1 };

function describePerms(sets) {
  const names = ['owner', 'group', 'everyone else'];
  return sets.map((s, i) => {
    const can = [];
    if (s[0] === 'r') can.push('read');
    if (s[1] === 'w') can.push('write');
    if (s[2] === 'x') can.push('run');
    return names[i] + ' can ' + (can.length ? can.join(', ') : 'do nothing');
  }).join('\n');
}

export function chmodParse(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) throw new Error('Type permissions like 755 or rwxr-xr-x.');
  if (/^[0-7]{3,4}$/.test(raw)) {
    const digits = raw.padStart(4, '0');
    const special = Number(digits[0]);
    const sets = digits.slice(1).split('').map((d) => {
      const n = Number(d);
      return (n & 4 ? 'r' : '-') + (n & 2 ? 'w' : '-') + (n & 1 ? 'x' : '-');
    });
    const symbolic = sets.map((s, i) => {
      const bit = i === 0 ? 4 : i === 1 ? 2 : 1;
      const set = (special & bit) !== 0;
      if (i === 2) return s[0] + s[1] + (set ? (s[2] === 'x' ? 't' : 'T') : s[2]);
      return s[0] + s[1] + (set ? (s[2] === 'x' ? 's' : 'S') : s[2]);
    }).join('');
    const bits = [];
    if (special & 4) bits.push('setuid');
    if (special & 2) bits.push('setgid');
    if (special & 1) bits.push('sticky');
    return { octal: special ? digits : digits.slice(1), symbolic, special: bits.length ? bits.join(', ') : 'none', explain: describePerms(sets) };
  }
  if (/^[rwxstST-]{9}$/.test(raw)) {
    const sets = [raw.slice(0, 3), raw.slice(3, 6), raw.slice(6, 9)];
    const octal = sets.map((set) => {
      const v = (BIT_VALUE[set[0]] || 0) + (BIT_VALUE[set[1]] || 0) + (BIT_VALUE[set[2]] || 0);
      return String(v + (set[2] === 's' || set[2] === 't' ? 1 : 0));
    }).join('');
    const bits = [];
    if (/[sS]/.test(sets[0])) bits.push('setuid');
    if (/[sS]/.test(sets[1])) bits.push('setgid');
    if (/[tT]/.test(sets[2])) bits.push('sticky');
    const specialDigit = (/[sS]/.test(sets[0]) ? 4 : 0) + (/[sS]/.test(sets[1]) ? 2 : 0) + (/[tT]/.test(sets[2]) ? 1 : 0);
    return {
      octal: specialDigit ? String(specialDigit) + octal : octal,
      symbolic: raw,
      special: bits.length ? bits.join(', ') : 'none',
      explain: describePerms(sets.map((s) => s.replace(/[sStT]/g, (c) => (c === c.toLowerCase() ? 'x' : '-')))),
    };
  }
  throw new Error('Use three or four octal digits (755) or nine letters (rwxr-xr-x).');
}

export const HTTP_STATUS = [
  [100, 'Continue', 'the client should carry on with the request'],
  [200, 'OK', 'the request worked'],
  [201, 'Created', 'something new was made'],
  [204, 'No Content', 'it worked and there is nothing to send back'],
  [301, 'Moved Permanently', 'the address has changed for good'],
  [302, 'Found', 'a temporary redirect'],
  [304, 'Not Modified', 'use the copy you already have'],
  [400, 'Bad Request', 'the request was malformed'],
  [401, 'Unauthorized', 'who you are is not known or the token is wrong'],
  [403, 'Forbidden', 'we know who you are, and you may not do this'],
  [404, 'Not Found', 'no such page or record'],
  [405, 'Method Not Allowed', 'that method is not supported here'],
  [408, 'Request Timeout', 'the client took too long'],
  [409, 'Conflict', 'it clashes with the current state'],
  [413, 'Payload Too Large', 'the upload is too big'],
  [415, 'Unsupported Media Type', 'that file or body type is not accepted'],
  [422, 'Unprocessable Content', 'it parsed, but the values are wrong'],
  [429, 'Too Many Requests', 'slow down, rate limited'],
  [500, 'Internal Server Error', 'the server broke'],
  [502, 'Bad Gateway', 'an upstream service answered badly'],
  [503, 'Service Unavailable', 'down or overloaded for now'],
  [504, 'Gateway Timeout', 'an upstream service did not answer in time'],
];

export const HTTP_HEADERS = [
  ['Accept', 'request', 'which response types the client will take'],
  ['Authorization', 'request', 'the token or key proving who is calling'],
  ['Cache-Control', 'both', 'how long a response may be kept'],
  ['Content-Type', 'both', 'what the body is, for example application/json'],
  ['Content-Length', 'both', 'size of the body in bytes'],
  ['Cookie', 'request', 'cookies sent to the server'],
  ['Set-Cookie', 'response', 'cookies the server wants stored'],
  ['ETag', 'response', 'a fingerprint of this version of the resource'],
  ['Location', 'response', 'where to go next, used with redirects and 201'],
  ['Origin', 'request', 'which site the call came from, used by CORS'],
  ['Referer', 'request', 'the page that led here'],
  ['User-Agent', 'request', 'the browser or client name'],
  ['X-Forwarded-For', 'request', 'the original address behind a proxy'],
  ['Retry-After', 'response', 'how long to wait before trying again'],
];

export const MIME_TYPES = [
  ['json', 'application/json'], ['pdf', 'application/pdf'], ['zip', 'application/zip'],
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['gif', 'image/gif'], ['svg', 'image/svg+xml'],
  ['webp', 'image/webp'], ['mp3', 'audio/mpeg'], ['mp4', 'video/mp4'], ['csv', 'text/csv'],
  ['txt', 'text/plain'], ['html', 'text/html'], ['css', 'text/css'], ['js', 'text/javascript'],
  ['xml', 'application/xml'], ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['woff2', 'font/woff2'], ['form', 'application/x-www-form-urlencoded'],
];

export const GIT_COMMANDS = [
  ['git status', 'what has changed and what is staged'],
  ['git diff', 'the exact lines you changed'],
  ['git add -p', 'choose changes hunk by hunk'],
  ['git commit -m "message"', 'save the staged changes'],
  ['git log --oneline -10', 'the last ten commits, one line each'],
  ['git switch -c branch', 'make a new branch and go to it'],
  ['git switch main', 'go back to main'],
  ['git pull --rebase', 'bring in remote work and put yours on top'],
  ['git push -u origin branch', 'send a branch up for the first time'],
  ['git restore file', 'throw away local changes to a file'],
  ['git reset --soft HEAD~1', 'undo the last commit, keep the changes'],
  ['git stash', 'put work aside for a moment'],
  ['git stash pop', 'bring stashed work back'],
  ['git remote -v', 'which remotes are set up'],
  ['git blame file', 'who last touched each line'],
];

export function asciiTable() {
  const rows = [];
  for (let i = 0; i < 128; i++) {
    const ch = i < 32 || i === 127 ? (i === 127 ? 'DEL' : 'control') : String.fromCharCode(i);
    rows.push([String(i), i.toString(16).toUpperCase().padStart(2, '0'), i.toString(8).padStart(3, '0'), i.toString(2).padStart(8, '0'), ch]);
  }
  return rows;
}

export function referenceText(kind) {
  if (kind === 'status') return HTTP_STATUS.map(([c, n, d]) => c + '  ' + n + '  - ' + d).join('\n') + '\n';
  if (kind === 'headers') return HTTP_HEADERS.map(([n, s, d]) => n.padEnd(18) + s.padEnd(9) + d).join('\n') + '\n';
  if (kind === 'mime') return MIME_TYPES.map(([e, m]) => '.' + e.padEnd(8) + m).join('\n') + '\n';
  if (kind === 'git') return GIT_COMMANDS.map(([c, d]) => c.padEnd(32) + d).join('\n') + '\n';
  return asciiTable().map((r) => r[0].padStart(3) + '  ' + r[1] + '  ' + r[2] + '  ' + r[3] + '  ' + r[4]).join('\n') + '\n';
}

export function renameFiles(files, { pattern = '{name}', start = 1, pad = 3 } = {}) {
  return files.map((f, i) => {
    const n = String(start + i).padStart(pad, '0');
    const base = baseName(f.name), ext = extName(f.name);
    const out = pattern
      .replace(/\{name\}/g, base)
      .replace(/\{n\}/g, n)
      .replace(/\{ext\}/g, ext);
    return { name: out.includes('.') ? out : out + '.' + ext, file: f };
  });
}

export function jsonFormat(text, { mode = 'pretty' } = {}) {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('This is not valid JSON: ' + e.message); }
  const out = mode === 'minify' ? JSON.stringify(data) : JSON.stringify(data, null, 2);
  return out;
}

export function zipFiles(entries) {
  const obj = {};
  const used = new Set();
  for (const e of entries) {
    let name = e.name, i = 1;
    while (used.has(name)) { const dot = e.name.lastIndexOf('.'); name = dot > 0 ? e.name.slice(0, dot) + '-' + i + e.name.slice(dot) : e.name + '-' + i; i++; }
    used.add(name);
    obj[name] = new Uint8Array(e.bytes || []);
  }
  return zipSync(obj, { level: 6 });
}

export function download(data, name, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : toBlob(data, type);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function baseName(name = 'file') { return name.replace(/\.[^.]+$/, '') || 'file'; }
export function extName(name = '') { const m = name.match(/\.([^.]+)$/); return m ? m[1].toLowerCase() : ''; }

/* ---------- developer helpers (B13) ---------- */

const b13pad = (x) => String(x).padStart(2, '0');
const b13days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const b13months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function localStamp(d) {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return d.getFullYear() + '-' + b13pad(d.getMonth() + 1) + '-' + b13pad(d.getDate()) + ' ' +
    b13pad(d.getHours()) + ':' + b13pad(d.getMinutes()) + ':' + b13pad(d.getSeconds()) +
    ' (UTC' + sign + b13pad(Math.floor(Math.abs(off) / 60)) + ':' + b13pad(Math.abs(off) % 60) + ')';
}

export function relativeFrom(ms, now = Date.now()) {
  const diff = ms - now, abs = Math.abs(diff);
  if (abs < 45000) return 'right now';
  let unit;
  if (abs < 5400000) { const n = Math.round(abs / 60000); unit = n + (n === 1 ? ' minute' : ' minutes'); }
  else if (abs < 172800000) { const n = Math.round(abs / 3600000); unit = n + (n === 1 ? ' hour' : ' hours'); }
  else if (abs < 2592000000) { const n = Math.round(abs / 86400000); unit = n + (n === 1 ? ' day' : ' days'); }
  else { const n = Math.round(abs / 2592000000); unit = n + (n === 1 ? ' month' : ' months'); }
  return diff > 0 ? 'in ' + unit : unit + ' ago';
}

export function stampLine(d) {
  return b13days[d.getDay()] + ', ' + d.getDate() + ' ' + b13months[d.getMonth()] + ' ' + d.getFullYear() +
    ' at ' + b13pad(d.getHours()) + ':' + b13pad(d.getMinutes());
}

export function stampRows(d, now = Date.now()) {
  const ms = d.getTime();
  return [
    ['Your time', localStamp(d)],
    ['UTC', d.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC')],
    ['Day', b13days[d.getDay()] + ', ' + d.getDate() + ' ' + b13months[d.getMonth()] + ' ' + d.getFullYear()],
    ['Unix seconds', String(Math.floor(ms / 1000))],
    ['Unix milliseconds', String(ms)],
    ['Compared with now', relativeFrom(ms, now)],
  ];
}

export function epochToRows(input, now = Date.now()) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) throw new Error('Put a Unix timestamp in first, like 1765300000.');
  if (!/^-?\d{1,16}$/.test(raw)) throw new Error('A Unix timestamp is only digits, like 1765300000 or 1765300000000.');
  const n = Number(raw);
  const ms = raw.replace('-', '').length >= 13 ? n : n * 1000;
  const d = new Date(ms);
  if (isNaN(d.getTime())) throw new Error('That timestamp is too far away to read.');
  return stampRows(d, now);
}

export function dateToRows(input, now = Date.now()) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) throw new Error('Put a date in first, like 2026-12-09 or 2026-12-09 21:30.');
  let t = raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) t += 'T00:00:00';
  else if (/^\d{4}-\d{2}-\d{2} \d{1,2}:\d{2}(:\d{2})?$/.test(t)) t = t.replace(' ', 'T');
  const d = new Date(t);
  if (isNaN(d.getTime())) throw new Error('That date did not read. Try 2026-12-09, 2026-12-09 21:30 or 2026-12-09T21:30:00Z.');
  return stampRows(d, now);
}

const B13_UA = [
  [/Edg\/([\d.]+)/, 'Edge'], [/OPR\/([\d.]+)/, 'Opera'], [/SamsungBrowser\/([\d.]+)/, 'Samsung Internet'],
  [/Firefox\/([\d.]+)/, 'Firefox'], [/Chrome\/([\d.]+)/, 'Chrome'], [/Version\/([\d.]+)[^)]*Safari/, 'Safari'],
];

export function parseUserAgent(ua) {
  const s = String(ua == null ? '' : ua).trim();
  if (!s) throw new Error('Paste a user agent string first.');
  let browser = 'not one of the common ones', version = '';
  for (const [re, label] of B13_UA) {
    const m = s.match(re);
    if (m) { browser = label; version = m[1].split('.')[0]; break; }
  }
  const android = s.match(/Android\s([\d.]+)/);
  const os = /Windows NT 10/.test(s) ? 'Windows 10 or 11'
    : /Windows NT 6\.3/.test(s) ? 'Windows 8.1'
    : /Windows NT 6\.1/.test(s) ? 'Windows 7'
    : /Windows/.test(s) ? 'Windows'
    : android ? 'Android ' + android[1]
    : /iPhone|iPad|iPod/.test(s) ? 'iOS'
    : /Mac OS X/.test(s) ? 'macOS'
    : /CrOS/.test(s) ? 'Chrome OS'
    : /Linux/.test(s) ? 'Linux'
    : 'not stated';
  const engine = /Firefox\//.test(s) ? 'Gecko' : /AppleWebKit/.test(s) ? 'WebKit' : /Trident/.test(s) ? 'Trident' : 'not stated';
  const device = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android phone or tablet' : /Mobile/.test(s) ? 'phone' : 'desktop or laptop';
  return [
    ['Browser', browser + (version ? ' ' + version : '')],
    ['Engine', engine],
    ['Operating system', os],
    ['Device', device],
    ['Touch likely', /Mobile|Android|iPhone|iPad/.test(s) ? 'yes' : 'no'],
    ['Full string', s],
  ];
}

export function browserFacts() {
  const n = navigator, s = screen;
  const rows = [
    ['Browser sends', n.userAgent],
    ['Platform', n.platform || 'not stated'],
    ['Languages', (n.languages && n.languages.length ? n.languages : [n.language]).join(', ')],
    ['Time zone', (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || 'not stated'],
    ['Screen', s.width + ' × ' + s.height + ', ' + (s.colorDepth || 24) + '-bit colour'],
    ['Window', window.innerWidth + ' × ' + window.innerHeight],
    ['Pixel ratio', String(window.devicePixelRatio || 1)],
    ['CPU cores', n.hardwareConcurrency ? String(n.hardwareConcurrency) : 'not shared'],
    ['Memory', n.deviceMemory ? 'about ' + n.deviceMemory + ' GB' : 'not shared'],
    ['Touch points', String(n.maxTouchPoints || 0)],
    ['Cookies allowed', n.cookieEnabled ? 'yes' : 'no'],
    ['Do Not Track', n.doNotTrack === '1' ? 'on' : 'off'],
  ];
  if (n.connection && n.connection.effectiveType) rows.push(['Connection', n.connection.effectiveType + (n.connection.downlink ? ', about ' + n.connection.downlink + ' Mbps' : '')]);
  return rows;
}

export function b64urlToText(part) {
  const s = String(part).replace(/-/g, '+').replace(/_/g, '/');
  const padded = s + '='.repeat((4 - (s.length % 4)) % 4);
  let bin;
  try { bin = atob(padded); } catch { throw new Error('This part is not base64 text.'); }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function jwtDecode(token, now = Date.now()) {
  const raw = String(token == null ? '' : token).trim().replace(/^Bearer\s+/i, '');
  if (!raw) throw new Error('Paste the token first.');
  const parts = raw.split('.');
  if (parts.length < 2) throw new Error('A token like this has three parts separated by dots. This one has ' + parts.length + '.');
  let header, payload;
  try { header = JSON.parse(b64urlToText(parts[0])); } catch { throw new Error('The first part did not read as JSON. Check the token was copied whole.'); }
  try { payload = JSON.parse(b64urlToText(parts[1])); } catch { throw new Error('The middle part did not read as JSON. Check the token was copied whole.'); }
  const when = (sec) => {
    const d = new Date(Number(sec) * 1000);
    return localStamp(d) + ' · ' + relativeFrom(d.getTime(), now);
  };
  const claims = [];
  if (payload.iss != null) claims.push(['Issued by', String(payload.iss)]);
  if (payload.sub != null) claims.push(['About', String(payload.sub)]);
  if (payload.aud != null) claims.push(['For', Array.isArray(payload.aud) ? payload.aud.join(', ') : String(payload.aud)]);
  if (payload.exp != null) claims.push(['Expires', when(payload.exp) + (Number(payload.exp) * 1000 < now ? ' · already expired' : ' · still valid')]);
  if (payload.nbf != null) claims.push(['Starts working', when(payload.nbf)]);
  if (payload.iat != null) claims.push(['Made at', when(payload.iat)]);
  if (payload.jti != null) claims.push(['Token id', String(payload.jti)]);
  return { header, payload, claims, signed: parts.length === 3 && !!parts[2], algorithm: header.alg || 'not stated' };
}

export function inspectToken(text) {
  const s = String(text == null ? '' : text).trim();
  if (!s) throw new Error('Paste the token or key first.');
  if (/\s/.test(s)) throw new Error('A token has no spaces in it, so this looks like more than one word.');
  const classes = { lower: 0, upper: 0, digits: 0, symbols: 0 };
  for (const ch of s) {
    if (/[a-z]/.test(ch)) classes.lower++;
    else if (/[A-Z]/.test(ch)) classes.upper++;
    else if (/[0-9]/.test(ch)) classes.digits++;
    else classes.symbols++;
  }
  const pool = (classes.lower ? 26 : 0) + (classes.upper ? 26 : 0) + (classes.digits ? 10 : 0) + (classes.symbols ? 33 : 0);
  const bits = Math.round(s.length * Math.log2(pool || 1));
  const shapes = [];
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) shapes.push('UUID');
  if (/^ey[A-Za-z0-9_-]+\.ey[A-Za-z0-9_-]+\./.test(s)) shapes.push('JWT');
  if (/^[0-9a-f]{32}$/i.test(s)) shapes.push('32-character hex, like an MD5 hash');
  if (/^[0-9a-f]{40}$/i.test(s)) shapes.push('40-character hex, like a SHA-1 hash');
  if (/^[0-9a-f]{64}$/i.test(s)) shapes.push('64-character hex, like a SHA-256 hash');
  if (/^(AKIA|ASIA)[0-9A-Z]{16}$/.test(s)) shapes.push('AWS access key id');
  if (/^(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})$/.test(s)) shapes.push('GitHub token');
  if (/^(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}$/.test(s)) shapes.push('Stripe key');
  if (/^xox[baprs]-[A-Za-z0-9-]{10,}$/.test(s)) shapes.push('Slack token');
  if (/^AIza[0-9A-Za-z_-]{35}$/.test(s)) shapes.push('Google API key');
  const verdict = bits < 40 ? 'weak for a secret' : bits < 70 ? 'okay for a short-lived token' : bits < 100 ? 'strong' : 'very strong';
  return { length: s.length, classes, pool, bits, shapes, verdict, repeated: /(.)\1{3,}/.test(s) };
}

export function unifiedDiff(a, b, context = 3) {
  const rows = textDiff(a, b);
  const items = [];
  let aLine = 1, bLine = 1;
  for (const r of rows) {
    items.push({ type: r.type, text: r.text, a: r.type === 'add' ? null : aLine, b: r.type === 'del' ? null : bLine });
    if (r.type !== 'add') aLine++;
    if (r.type !== 'del') bLine++;
  }
  const changed = [];
  items.forEach((it, i) => { if (it.type !== 'same') changed.push(i); });
  if (!changed.length) return 'No differences. The two texts match line for line.\n';
  const groups = [];
  for (const idx of changed) {
    const last = groups[groups.length - 1];
    if (last && idx - last[last.length - 1] <= context * 2 + 1) last.push(idx);
    else groups.push([idx]);
  }
  const out = [];
  for (const g of groups) {
    const start = Math.max(0, g[0] - context), end = Math.min(items.length - 1, g[g.length - 1] + context);
    const slice = items.slice(start, end + 1);
    const firstA = slice.find((s) => s.a != null), firstB = slice.find((s) => s.b != null);
    const aStart = firstA ? firstA.a : 0, bStart = firstB ? firstB.b : 0;
    const aCount = slice.filter((s) => s.type !== 'add').length;
    const bCount = slice.filter((s) => s.type !== 'del').length;
    out.push('@@ -' + aStart + ',' + aCount + ' +' + bStart + ',' + bCount + ' @@');
    for (const s of slice) out.push((s.type === 'same' ? ' ' : s.type === 'add' ? '+' : '-') + s.text);
  }
  return out.join('\n') + '\n';
}

function b13rand(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MOCK_FIRST = ['Aarav', 'Meera', 'Rohan', 'Priya', 'Kabir', 'Ananya', 'Vikram', 'Sneha', 'Dev', 'Ishita', 'Arjun', 'Nisha', 'Farhan', 'Tara', 'Omkar', 'Lakshmi', 'Yusuf', 'Divya', 'Nikhil', 'Ritu', 'Sam', 'Nora', 'Marco', 'Lena'];
const MOCK_LAST = ['Sharma', 'Iyer', 'Patel', 'Nair', 'Bose', 'Menon', 'Gupta', 'Rao', 'Khan', 'Das', 'Verma', 'Joshi', 'Pillai', 'Reddy', 'Singh', 'Kulkarni', 'Ahmed', 'Shetty', 'Silva', 'Weber', 'Tanaka', 'Kaur'];
const MOCK_CITY = ['Kolkata', 'Mumbai', 'Bengaluru', 'Delhi', 'Chennai', 'Hyderabad', 'Pune', 'Jaipur', 'Lucknow', 'Kochi', 'Ahmedabad', 'Guwahati', 'Bhopal', 'Nagpur', 'Indore', 'Surat'];
const MOCK_ITEM = ['Steel bottle', 'Desk lamp', 'Cotton shirt', 'Notebook set', 'Phone stand', 'Canvas bag', 'Wall clock', 'Tea sampler', 'Desk organiser', 'USB cable'];
const MOCK_COMPANY = ['Blue Harbor', 'Northline', 'Sundial Works', 'Rivet Labs', 'Green Ferry', 'Pallet Co', 'Orbit Studio', 'Cedar Point'];
const MOCK_STATUS = ['paid', 'pending', 'shipped', 'refunded', 'cancelled'];
const MOCK_SUBJECT = ['Cannot log in', 'Invoice copy needed', 'Wrong address on order', 'Refund not received', 'Reset link expired'];

export function mockData({ preset = 'people', rows = 10, seed = 1, format = 'csv' } = {}) {
  const rand = b13rand(seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const n = Math.min(200, Math.max(1, Math.floor(Number(rows)) || 10));
  const day = () => {
    const d = new Date(Date.now() - int(0, 400) * 86400000);
    return d.getFullYear() + '-' + b13pad(d.getMonth() + 1) + '-' + b13pad(d.getDate());
  };
  const person = () => { const f = pick(MOCK_FIRST), l = pick(MOCK_LAST); return { f, l, name: f + ' ' + l }; };
  const data = [];
  for (let i = 0; i < n; i++) {
    const p = person();
    if (preset === 'orders') {
      data.push({
        order_id: 'ORD-' + (1000 + i + int(0, 9)),
        date: day(),
        customer: p.name,
        item: pick(MOCK_ITEM),
        amount: (int(199, 4999) / 100).toFixed(2),
        status: pick(MOCK_STATUS),
      });
    } else if (preset === 'companies') {
      const co = pick(MOCK_COMPANY) + ' ' + (i + 1);
      data.push({
        company: co,
        domain: co.toLowerCase().replace(/[^a-z0-9]+/g, '') + '.example',
        city: pick(MOCK_CITY),
        people: String(int(2, 400)),
        founded: String(int(1985, 2024)),
      });
    } else if (preset === 'tickets') {
      data.push({
        ticket_id: 'TCK-' + (500 + i),
        opened: day(),
        subject: pick(MOCK_SUBJECT),
        raised_by: p.name,
        priority: pick(['low', 'normal', 'high']),
        status: pick(['open', 'waiting', 'closed']),
      });
    } else {
      data.push({
        name: p.name,
        email: (p.f + '.' + p.l + (i + 1) + '@example.com').toLowerCase(),
        phone: '+91 9' + String(int(100000000, 999999999)),
        city: pick(MOCK_CITY),
        joined: day(),
      });
    }
  }
  const cols = Object.keys(data[0]);
  if (format === 'json') return { text: JSON.stringify(data, null, 2) + '\n', cols, count: n };
  const cell = (v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  const text = [cols.join(',')].concat(data.map((row) => cols.map((c) => cell(row[c])).join(','))).join('\n') + '\n';
  return { text, cols, count: n };
}

export function shortIds({ count = 5, length = 12, alphabet = 'url' } = {}) {
  const pools = {
    url: 'abcdefghijkmnopqrstuvwxyz23456789',
    mixed: 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789',
    digits: '0123456789',
    hex: '0123456789abcdef',
  };
  const pool = pools[alphabet] || pools.url;
  const n = Math.min(200, Math.max(1, Math.floor(Number(count)) || 5));
  const len = Math.min(64, Math.max(4, Math.floor(Number(length)) || 12));
  const out = [];
  for (let i = 0; i < n; i++) {
    const bytes = crypto.getRandomValues(new Uint8Array(len));
    let s = '';
    for (let j = 0; j < len; j++) s += pool[bytes[j] % pool.length];
    out.push(s);
  }
  return out;
}

const GITIGNORE_SETS = {
  node: ['# Node', 'node_modules/', 'npm-debug.log*', 'yarn-error.log*', '.pnpm-store/', 'coverage/'],
  python: ['# Python', '__pycache__/', '*.py[cod]', '.venv/', 'venv/', '*.egg-info/', '.pytest_cache/'],
  macos: ['# macOS', '.DS_Store', '._*'],
  windows: ['# Windows', 'Thumbs.db', 'Desktop.ini'],
  vscode: ['# Editors', '.vscode/', '*.code-workspace'],
  jetbrains: ['# JetBrains', '.idea/', '*.iml'],
  java: ['# Java', '*.class', 'target/', '*.jar'],
  go: ['# Go', '*.exe', '*.test', 'vendor/'],
  rust: ['# Rust', 'target/'],
  php: ['# PHP', 'vendor/', 'composer.lock'],
  dotenv: ['# Secrets', '.env', '.env.*', '!.env.example'],
  logs: ['# Logs and temp files', '*.log', 'tmp/', '*.tmp'],
};

export function gitignoreFor(keys) {
  const list = Array.isArray(keys) ? keys : String(keys || '').split(',');
  const picked = list.map((k) => String(k).trim()).filter((k) => GITIGNORE_SETS[k]);
  if (!picked.length) throw new Error('Tick at least one kind of project first.');
  return picked.map((k) => GITIGNORE_SETS[k].join('\n')).join('\n\n') + '\n';
}

export const COMMIT_TYPES = ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert'];

export function conventionalCommit({ type = 'feat', scope = '', subject = '', body = '', breaking = false } = {}) {
  const t = String(type).trim();
  if (!COMMIT_TYPES.includes(t)) throw new Error('Type must be one of: ' + COMMIT_TYPES.join(', ') + '.');
  let s = String(subject == null ? '' : subject).trim().replace(/\s+/g, ' ');
  if (!s) throw new Error('Write the short description of the change.');
  if (s.length > 72) throw new Error('Keep the description under 72 characters. This one is ' + s.length + '.');
  s = s.replace(/[.!]+$/, '');
  s = s.charAt(0).toLowerCase() + s.slice(1);
  const sc = String(scope == null ? '' : scope).trim().replace(/\s+/g, '-');
  const head = t + (sc ? '(' + sc + ')' : '') + (breaking ? '!' : '') + ': ' + s;
  const parts = [head];
  const b = String(body == null ? '' : body).trim();
  if (b) parts.push('', b);
  if (breaking) parts.push('', 'BREAKING CHANGE: ' + (b ? b.split('\n')[0] : s));
  return parts.join('\n') + '\n';
}

export function checkCommit(message) {
  const text = String(message == null ? '' : message).trim();
  if (!text) throw new Error('Paste a commit message first.');
  const first = text.split('\n')[0].trim();
  const m = first.match(/^([A-Za-z]+)(?:\(([^)]*)\))?(!)?:\s*(.+)$/);
  const rows = [];
  if (!m) {
    rows.push(['Shape', 'not the usual type(scope): summary']);
    rows.push(['How to fix', 'Start with feat: , fix: or docs: and then a short summary.']);
  } else {
    rows.push(['Type', m[1] + (COMMIT_TYPES.includes(m[1]) ? '' : ' (not a usual type)')]);
    if (m[2]) rows.push(['Scope', m[2]]);
    rows.push(['Summary', m[4] + ' (' + m[4].length + ' characters)']);
    if (m[3]) rows.push(['Breaking change', 'yes, marked with !']);
  }
  if (first.length > 72) rows.push(['First line too long', first.length + ' characters, over 72']);
  if (/[.!]$/.test(first)) rows.push(['Full stop', 'the summary usually ends without one']);
  if (m && /^[A-Z]/.test(m[4])) rows.push(['Capitals', 'the summary usually starts in lower case']);
  return rows;
}

export function branchSlug(text, { prefix = 'feature', maxLength = 50 } = {}) {
  let s = String(text == null ? '' : text).trim().toLowerCase();
  if (!s) throw new Error('Describe the work first.');
  s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-');
  if (!s) throw new Error('That description has no letters or numbers to use.');
  const pre = prefix && prefix !== 'none' ? prefix + '/' : '';
  const room = Math.max(10, (Math.floor(Number(maxLength)) || 50) - pre.length);
  if (s.length > room) s = s.slice(0, room).replace(/-[^-]*$/, '');
  return pre + s;
}

export function checkBranchName(name) {
  const n = String(name == null ? '' : name).trim();
  if (!n) throw new Error('Paste a branch name first.');
  const bad = [];
  if (/\s/.test(n)) bad.push('it has a space');
  if (/[~^:?*[\\]/.test(n)) bad.push('it has one of ~ ^ : ? * [ \\');
  if (/\.\./.test(n)) bad.push('it has two dots in a row');
  if (/^[./]/.test(n)) bad.push('it starts with a dot or a slash');
  if (/[/.]$/.test(n)) bad.push('it ends with a slash or a dot');
  if (/\.lock$/.test(n)) bad.push('it ends with .lock');
  if (/@\{/.test(n)) bad.push('it has @{');
  if (n === '@') bad.push('it is just @');
  return [
    ['Length', n.length + ' characters'],
    ['Git says', bad.length ? 'not allowed, because ' + bad.join(' and ') : 'fine to use'],
    ['Style', /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/.test(n) ? 'clean lowercase with dashes' : 'works, but lowercase words joined with dashes read better'],
  ];
}

export function semverParse(v) {
  const s = String(v == null ? '' : v).trim().replace(/^v/i, '');
  const m = s.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/);
  if (!m) throw new Error('That is not a version like 1.2.3: ' + v);
  return { major: +m[1], minor: m[2] === undefined ? 0 : +m[2], patch: m[3] === undefined ? 0 : +m[3], pre: m[4] || '', build: m[5] || '' };
}

export function semverCompare(a, b) {
  const A = semverParse(a), B = semverParse(b);
  for (const k of ['major', 'minor', 'patch']) if (A[k] !== B[k]) return A[k] < B[k] ? -1 : 1;
  if (A.pre === B.pre) return 0;
  if (!A.pre) return 1;
  if (!B.pre) return -1;
  return A.pre < B.pre ? -1 : 1;
}

function comparatorOk(version, comp) {
  const c = String(comp).trim();
  if (!c || c === '*' || c === 'x' || c === 'X') return true;
  const m = c.match(/^(\^|~|>=|<=|>|<|=)?\s*(.+)$/);
  const op = m[1] || '=';
  const target = m[2].trim();
  if (/[xX*]/.test(target) && /^[0-9xX*]+(\.[0-9xX*]+)*$/.test(target)) {
    const parts = target.split('.').map((p) => (/^\d+$/.test(p) ? +p : null));
    const V = semverParse(version);
    if (parts[0] != null && V.major !== parts[0]) return false;
    if (parts[1] != null && V.minor !== parts[1]) return false;
    if (parts[2] != null && V.patch !== parts[2]) return false;
    return true;
  }
  const t = semverParse(target);
  const cmp = semverCompare(version, target);
  if (op === '=') return cmp === 0;
  if (op === '>') return cmp > 0;
  if (op === '>=') return cmp >= 0;
  if (op === '<') return cmp < 0;
  if (op === '<=') return cmp <= 0;
  if (op === '^') {
    if (cmp < 0) return false;
    if (t.major > 0) return semverCompare(version, (t.major + 1) + '.0.0') < 0;
    if (t.minor > 0) return semverCompare(version, '0.' + (t.minor + 1) + '.0') < 0;
    return semverCompare(version, '0.0.' + (t.patch + 1)) < 0;
  }
  if (op === '~') {
    if (cmp < 0) return false;
    return semverCompare(version, t.major + '.' + (t.minor + 1) + '.0') < 0;
  }
  return false;
}

export function semverSatisfies(version, range) {
  const r = String(range == null ? '' : range).trim();
  if (!r) throw new Error('Put a range like ^1.2.0 or >=1.0.0 <2.0.0.');
  semverParse(version);
  return r.split('||').some((part) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    const list = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if ((w === '>' || w === '>=' || w === '<' || w === '<=') && words[i + 1]) { list.push(w + words[i + 1]); i++; }
      else list.push(w);
    }
    return list.every((c) => comparatorOk(version, c));
  });
}

export function semverBump(version, part = 'patch') {
  const v = semverParse(version);
  if (part === 'major') return (v.major + 1) + '.0.0';
  if (part === 'minor') return v.major + '.' + (v.minor + 1) + '.0';
  if (part === 'patch') return v.major + '.' + v.minor + '.' + (v.patch + 1);
  if (part === 'prerelease') return v.major + '.' + v.minor + '.' + v.patch + '-1';
  throw new Error('Pick major, minor, patch or prerelease.');
}

export function cronParse(expr) {
  const parts = String(expr == null ? '' : expr).trim().split(/\s+/);
  if (parts.length !== 5) throw new Error('A cron line has five parts: minute hour day-of-month month day-of-week. This one has ' + parts.length + '.');
  const named = (v, names) => {
    if (!names) return Number(v);
    const i = names.findIndex((x) => x.toLowerCase().startsWith(String(v).toLowerCase()));
    return i >= 0 ? i : Number(v);
  };
  const field = (spec, min, max, names, label) => {
    const set = new Set();
    for (const chunk of String(spec).split(',')) {
      const bits = chunk.split('/');
      const step = bits[1] === undefined ? 1 : Number(bits[1]);
      if (!Number.isFinite(step) || step < 1) throw new Error('The step in "' + chunk + '" is not a whole number.');
      let lo, hi;
      if (bits[0] === '*' || bits[0] === '?') { lo = min; hi = max; }
      else if (bits[0].includes('-')) { const ab = bits[0].split('-'); lo = named(ab[0], names); hi = named(ab[1], names); }
      else { lo = named(bits[0], names); hi = bits[1] === undefined ? lo : max; }
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo < min || hi > max || lo > hi) {
        throw new Error('The ' + label + ' part "' + chunk + '" should be between ' + min + ' and ' + max + '.');
      }
      for (let v = lo; v <= hi; v += step) set.add(v);
    }
    if (!set.size) throw new Error('The ' + label + ' part "' + spec + '" is empty.');
    return set;
  };
  const minute = field(parts[0], 0, 59, null, 'minute');
  const hour = field(parts[1], 0, 23, null, 'hour');
  const day = field(parts[2], 1, 31, null, 'day of month');
  const month = field(parts[3], 1, 12, b13months, 'month');
  const weekday = field(parts[4], 0, 7, b13days, 'day of week');
  if (weekday.has(7)) weekday.add(0);
  return { minute, hour, day, month, weekday, domAny: parts[2] === '*' || parts[2] === '?', dowAny: parts[4] === '*' || parts[4] === '?' };
}

function cronMatches(c, d) {
  if (!c.minute.has(d.getMinutes()) || !c.hour.has(d.getHours()) || !c.month.has(d.getMonth() + 1)) return false;
  const domOk = c.day.has(d.getDate());
  const dowOk = c.weekday.has(d.getDay());
  if (c.domAny && c.dowAny) return true;
  if (c.domAny) return dowOk;
  if (c.dowAny) return domOk;
  return domOk || dowOk;
}

export function cronNext(expr, count = 5, from = new Date()) {
  const c = cronParse(expr);
  const want = Math.min(20, Math.max(1, Math.floor(Number(count)) || 5));
  const out = [];
  const d = new Date(from.getTime());
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  const limit = 60 * 24 * 366 * 2;
  for (let i = 0; i < limit && out.length < want; i++) {
    if (cronMatches(c, d)) out.push(new Date(d.getTime()));
    d.setMinutes(d.getMinutes() + 1);
  }
  if (!out.length) throw new Error('That schedule does not run in the next two years. Check the day and month parts.');
  return out;
}

export function cronRows(expr) {
  const c = cronParse(expr);
  const list = (set, names, everyLabel) => {
    const vals = [...set].sort((a, b) => a - b);
    if (!names && vals.length > 12) return everyLabel;
    return vals.map((v) => (names ? names[v] : String(v))).join(', ');
  };
  const rows = [
    ['Minutes', list(c.minute, null, 'every minute')],
    ['Hours', list(c.hour, null, 'every hour')],
    ['Day of month', list(c.day, null, 'every day')],
    ['Month', list(c.month, b13months, 'every month')],
    ['Day of week', list(c.weekday, b13days, 'every day')],
  ];
  return rows;
}

export function parseGithubUrl(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) throw new Error('Paste a GitHub link first.');
  let u;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { throw new Error('That does not look like a link.'); }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'github.com') throw new Error('That link is on ' + host + ', not github.com.');
  const seg = u.pathname.split('/').filter(Boolean);
  if (seg.length < 2) throw new Error('A GitHub link needs an owner and a repository, like github.com/owner/repo.');
  const owner = seg[0], repo = seg[1].replace(/\.git$/, '');
  const rest = seg.slice(2);
  const k = rest[0] || '';
  let kind = 'repository', number = '', ref = '', path = '';
  if (k === 'issues' || k === 'pull' || k === 'discussions') {
    kind = k === 'pull' ? 'pull request' : k === 'issues' ? 'issue' : 'discussion';
    number = rest[1] || '';
  } else if (k === 'blob' || k === 'tree') {
    kind = k === 'blob' ? 'file' : 'folder';
    ref = rest[1] || '';
    path = rest.slice(2).join('/');
  } else if (k === 'commit') { kind = 'commit'; ref = rest[1] || ''; }
  else if (k === 'releases') { kind = rest[1] === 'tag' ? 'release' : 'releases list'; ref = rest[2] || ''; }
  else if (k === 'compare') { kind = 'comparison'; ref = rest.slice(1).join('/'); }
  else if (k === 'actions') kind = 'actions';
  else if (k === 'pulls') kind = 'pull requests list';
  else if (k) kind = k;
  return { owner, repo, kind, number, ref, path, host: 'github.com' };
}

export function githubLinks(info) {
  const base = info.owner + '/' + info.repo;
  return [
    ['Repository', 'https://github.com/' + base],
    ['Clone over HTTPS', 'https://github.com/' + base + '.git'],
    ['Clone over SSH', 'git@github.com:' + base + '.git'],
    ['Issues', 'https://github.com/' + base + '/issues'],
    ['Pull requests', 'https://github.com/' + base + '/pulls'],
    ['Latest release', 'https://github.com/' + base + '/releases/latest'],
    ['Raw file on main', 'https://raw.githubusercontent.com/' + base + '/main/' + (info.path || 'README.md')],
  ];
}

export function codeImage({ text, theme = 'dark', fontSize = 15, padding = 28, numbers = true, title = '' } = {}) {
  const src = String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/\t/g, '  ');
  const lines = src.length ? src.split('\n') : [''];
  const fs = Math.min(40, Math.max(9, Math.floor(Number(fontSize)) || 15));
  const pad = Math.min(120, Math.max(8, Math.floor(Number(padding)) || 28));
  const lh = Math.round(fs * 1.6);
  const font = fs + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, "Courier New", monospace';
  const mctx = canvas(8, 8).getContext('2d');
  mctx.font = font;
  const digits = String(lines.length).length;
  const gutter = numbers ? Math.round(digits * fs * 0.65 + fs * 1.4) : 0;
  const longest = lines.reduce((w, l) => Math.max(w, mctx.measureText(l.slice(0, 400)).width), 0);
  const width = Math.min(3000, Math.ceil(longest + gutter + pad * 2));
  const barH = title ? Math.round(fs * 2.4) : 0;
  const height = Math.min(4000, Math.ceil(lines.length * lh + pad * 2 + barH));
  const pal = {
    dark: { bg: '#0f1a28', bar: '#16263a', text: '#e9eff7', gutter: '#5f7691', dot: '#3a4d66', title: '#a9bdd4' },
    light: { bg: '#fbfcfd', bar: '#eef1f5', text: '#16202c', gutter: '#9aa7b6', dot: '#cfd7e0', title: '#5b6a7d' },
  };
  const p = pal[theme] || pal.dark;
  const c = canvas(width, height, p.bg);
  const ctx = c.getContext('2d');
  if (title) {
    ctx.fillStyle = p.bar;
    ctx.fillRect(0, 0, width, barH);
    ctx.fillStyle = p.dot;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(pad + i * (fs * 0.95), barH / 2, fs * 0.26, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = p.title;
    ctx.font = Math.round(fs * 0.95) + 'px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(title).slice(0, 90), pad + fs * 2.6, barH / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.font = font;
  lines.forEach((line, i) => {
    const y = barH + pad + lh * i + Math.round(fs * 1.05);
    if (y > height) return;
    if (numbers) {
      ctx.fillStyle = p.gutter;
      ctx.textAlign = 'right';
      ctx.fillText(String(i + 1), pad + gutter - fs * 0.8, y);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = p.text;
    ctx.fillText(line.slice(0, 400), pad + gutter, y);
  });
  return c;
}

const TRACKING_PARAMS = [/^utm_/i, /^gclid$/i, /^dclid$/i, /^fbclid$/i, /^msclkid$/i, /^yclid$/i, /^twclid$/i, /^ttclid$/i, /^li_fat_id$/i, /^s_kwcid$/i, /^mc_cid$/i, /^mc_eid$/i, /^igshid$/i, /^_hsenc$/i, /^_hsmi$/i, /^mkt_tok$/i, /^vero_id$/i, /^oly_anon_id$/i, /^oly_enc_id$/i, /^wickedid$/i];

export function stripTracking(input) {
  const lines = String(input == null ? '' : input).split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw new Error('Paste a link first.');
  const clean = [];
  const gone = [];
  for (const line of lines) {
    let u;
    try { u = new URL(line); } catch { throw new Error('That is not a full link: ' + line.slice(0, 60)); }
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.some((re) => re.test(key))) { gone.push(key); u.searchParams.delete(key); }
    }
    clean.push(u.toString());
  }
  return { clean, removed: [...new Set(gone)] };
}

/* ---------- social image helpers (B14) ---------- */

export const SOCIAL_SIZES = [
  { v: 'insta-post', label: 'Instagram post', w: 1080, h: 1080 },
  { v: 'insta-story', label: 'Instagram story or reel cover', w: 1080, h: 1920, safe: { top: 250, bottom: 330, left: 64, right: 64 } },
  { v: 'li-banner', label: 'LinkedIn profile banner', w: 1584, h: 396, safe: { top: 60, bottom: 60, left: 320, right: 60 } },
  { v: 'li-post', label: 'LinkedIn post', w: 1200, h: 627 },
  { v: 'x-header', label: 'X header', w: 1500, h: 500, safe: { top: 50, bottom: 50, left: 60, right: 60 } },
  { v: 'x-post', label: 'X post', w: 1600, h: 900 },
  { v: 'og', label: 'Link preview (OG image)', w: 1200, h: 630 },
  { v: 'yt-banner', label: 'YouTube channel banner', w: 2560, h: 1440, safe: { top: 508, bottom: 508, left: 507, right: 507 } },
];

export function socialSize(key) {
  const s = SOCIAL_SIZES.find((x) => x.v === key);
  if (!s) throw new Error('Pick a size first.');
  return s;
}

function b14fit(ctx, text, { maxWidth, maxLines, start, min, weight, family }) {
  const fam = family || 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  let size = Math.round(start);
  const floor = Math.max(8, Math.round(min));
  for (;;) {
    ctx.font = weight + ' ' + size + 'px ' + fam;
    const lines = wrapText(ctx, text, maxWidth);
    const tooWide = lines.some((l) => ctx.measureText(l).width > maxWidth + 1);
    if ((lines.length <= maxLines && !tooWide) || size <= floor) {
      return { size, lines: lines.slice(0, maxLines), font: ctx.font };
    }
    size = Math.max(floor, size - Math.max(1, Math.round(size * 0.05)));
  }
}

function b14guides(ctx, s, k) {
  if (!s.safe) return;
  const x = s.safe.left * k, y = s.safe.top * k;
  const w = (s.w - s.safe.left - s.safe.right) * k, h = (s.h - s.safe.top - s.safe.bottom) * k;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = Math.max(1, 3 * k);
  ctx.setLineDash([16 * k, 11 * k]);
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

export function socialCard({
  size = 'insta-post', headline = '', subline = '', bg = '#0f3d2e', bg2 = '#14523c',
  style = 'solid', ink = '#ffffff', accent = '#f4b942', align = 'left', logo = '',
  logoPos = 'bottom', guides = false, scale = 1,
} = {}) {
  const s = socialSize(size);
  const k = Math.max(0.08, Math.min(1, Number(scale) || 1));
  const W = Math.round(s.w * k), H = Math.round(s.h * k);
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  if (style === 'gradient') {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, bg); g.addColorStop(1, bg2 || bg);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = bg;
  }
  ctx.fillRect(0, 0, W, H);
  if (style === 'dots') {
    const step = Math.max(10, Math.round(W * 0.045));
    const r = Math.max(1, step * 0.075);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    for (let y = step; y < H; y += step) for (let x = step; x < W; x += step) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  } else if (style === 'grid') {
    const step = Math.max(12, Math.round(W * 0.06));
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = Math.max(1, k * 2);
    for (let x = step; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = step; y < H; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }
  const pad = Math.round(Math.min(W, H) * 0.085);
  const safeW = s.safe ? (s.w - s.safe.left - s.safe.right) * k : W;
  const contentW = Math.max(40, Math.min(W - pad * 2, safeW * 0.94));
  const cx = align === 'center' ? W / 2 : pad;
  ctx.textAlign = align === 'center' ? 'center' : 'left';
  const base = Math.min(W, H);

  const head = headline && String(headline).trim()
    ? b14fit(ctx, String(headline).trim(), { maxWidth: contentW, maxLines: s.h > s.w ? 6 : 4, start: base * 0.15, min: base * 0.045, weight: '800' })
    : null;
  const sub = subline && String(subline).trim()
    ? b14fit(ctx, String(subline).trim(), { maxWidth: contentW, maxLines: 3, start: base * 0.06, min: base * 0.022, weight: '500' })
    : null;
  const logoText = logo && String(logo).trim() ? String(logo).trim() : '';
  const logoSize = Math.max(10, Math.round(base * 0.036));

  const barH = Math.max(4, Math.round(base * 0.012));
  const barW = Math.max(28, Math.round(contentW * 0.13));
  const gap = Math.round(base * 0.045);
  const headLh = head ? Math.round(head.size * 1.16) : 0;
  const subLh = sub ? Math.round(sub.size * 1.45) : 0;
  const blockH = (head ? barH + gap + head.lines.length * headLh : 0) + (sub ? gap * 0.7 + sub.lines.length * subLh : 0);
  const logoRoom = logoText ? logoSize + gap * 0.7 : 0;
  const topLimit = pad + (logoText && logoPos === 'top' ? logoRoom : 0);
  const bottomLimit = H - pad - (logoText && logoPos === 'bottom' ? logoRoom : 0);
  let y = Math.round(topLimit + Math.max(0, (bottomLimit - topLimit - blockH) / 2));

  if (head) {
    ctx.fillStyle = accent;
    const bx = align === 'center' ? cx - barW / 2 : cx;
    roundRect(ctx, bx, y, barW, barH, barH / 2);
    ctx.fill();
    y += barH + gap;
    ctx.fillStyle = ink;
    ctx.font = head.font;
    ctx.textBaseline = 'alphabetic';
    for (const line of head.lines) { ctx.fillText(line, cx, y + head.size * 0.82); y += headLh; }
  }
  if (sub) {
    y += gap * 0.7;
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.82;
    ctx.font = sub.font;
    for (const line of sub.lines) { ctx.fillText(line, cx, y + sub.size * 0.8); y += subLh; }
    ctx.globalAlpha = 1;
  }
  if (logoText) {
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.92;
    ctx.font = '700 ' + logoSize + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    ctx.textAlign = 'left';
    const ly = logoPos === 'top' ? pad + logoSize : H - pad;
    ctx.fillText(logoText.slice(0, 40), pad, ly);
    ctx.globalAlpha = 1;
  }
  if (guides) b14guides(ctx, s, k);
  return c;
}

export function socialResize(img, { size = 'insta-post', fit = 'cover', focal = 'center', bg = '#ffffff', guides = false } = {}) {
  const s = socialSize(size);
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) throw new Error('That picture could not be read.');
  const c = canvas(s.w, s.h, fit === 'cover' ? null : bg);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  if (fit === 'cover') {
    const sc = Math.max(s.w / iw, s.h / ih);
    const dw = iw * sc, dh = ih * sc;
    const fx = focal === 'left' ? 0 : focal === 'right' ? 1 : 0.5;
    const fy = focal === 'top' ? 0 : focal === 'bottom' ? 1 : 0.5;
    ctx.drawImage(img, -(dw - s.w) * fx, -(dh - s.h) * fy, dw, dh);
  } else {
    const sc = Math.min(s.w / iw, s.h / ih);
    const dw = iw * sc, dh = ih * sc;
    ctx.drawImage(img, (s.w - dw) / 2, (s.h - dh) / 2, dw, dh);
  }
  if (guides) b14guides(ctx, s, 1);
  return c;
}

export function initialsOf(text) {
  const words = String(text == null ? '' : text).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = words[0][0] || '';
  const last = words.length > 1 ? words[words.length - 1][0] || '' : '';
  return (first + last).toUpperCase().slice(0, 2);
}

export function avatarImage({ img = null, name = '', bg = '#0f3d2e', ink = '#ffffff', ring = '', shape = 'circle', size = 512 } = {}) {
  const n = Math.min(2000, Math.max(64, Math.floor(Number(size)) || 512));
  const c = canvas(n, n);
  const ctx = c.getContext('2d');
  const ringW = ring ? Math.round(n * 0.045) : 0;
  const inset = ringW;
  const box = n - inset * 2;
  const radius = shape === 'square' ? 0 : shape === 'rounded' ? Math.round(box * 0.18) : box / 2;
  ctx.save();
  roundRect(ctx, inset, inset, box, box, radius);
  ctx.clip();
  if (img) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih) throw new Error('That picture could not be read.');
    const sc = Math.max(box / iw, box / ih);
    const dw = iw * sc, dh = ih * sc;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, inset - (dw - box) / 2, inset - (dh - box) / 2, dw, dh);
  } else {
    ctx.fillStyle = bg;
    ctx.fillRect(inset, inset, box, box);
    const label = initialsOf(name);
    ctx.fillStyle = ink;
    ctx.font = '700 ' + Math.round(box * (label.length > 1 ? 0.42 : 0.5)) + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, n / 2, n / 2 + box * 0.02);
  }
  ctx.restore();
  if (ring) {
    ctx.save();
    ctx.strokeStyle = ring;
    ctx.lineWidth = ringW;
    roundRect(ctx, ringW / 2, ringW / 2, n - ringW, n - ringW, shape === 'square' ? 0 : shape === 'rounded' ? Math.round((n - ringW) * 0.18) : (n - ringW) / 2);
    ctx.stroke();
    ctx.restore();
  }
  return c;
}

/* ---------- business documents (B15) ---------- */

export const DOC_TYPES = [
  { v: 'invoice', label: 'Tax invoice', title: 'TAX INVOICE', numberLabel: 'Invoice number', dateLabel: 'Invoice date', secondLabel: 'Due date' },
  { v: 'quote', label: 'Quote', title: 'QUOTATION', numberLabel: 'Quote number', dateLabel: 'Quote date', secondLabel: 'Valid until' },
  { v: 'receipt', label: 'Receipt', title: 'RECEIPT', numberLabel: 'Receipt number', dateLabel: 'Date', secondLabel: 'Received on' },
  { v: 'proforma', label: 'Proforma invoice', title: 'PROFORMA INVOICE', numberLabel: 'Proforma number', dateLabel: 'Date', secondLabel: 'Valid until' },
  { v: 'credit-note', label: 'Credit note', title: 'CREDIT NOTE', numberLabel: 'Credit note number', dateLabel: 'Date', secondLabel: 'Against invoice' },
  { v: 'purchase-order', label: 'Purchase order', title: 'PURCHASE ORDER', numberLabel: 'Order number', dateLabel: 'Order date', secondLabel: 'Delivery by' },
  { v: 'packing-slip', label: 'Packing slip', title: 'PACKING SLIP', numberLabel: 'Slip number', dateLabel: 'Date', secondLabel: 'Order number', noMoney: true },
];

export function docType(key) {
  const t = DOC_TYPES.find((d) => d.v === key);
  if (!t) throw new Error('Pick what kind of document first.');
  return t;
}

function isNumField(s) {
  return /^-?\d{1,9}(\.\d{1,3})?$/.test(String(s).replace(/[Rs₹,\s]/g, ''));
}

export function parseItems(text) {
  const lines = String(text == null ? '' : text).split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw new Error('Add at least one line of items, like: A4 printing, 10, 5, 18');
  const items = [];
  for (const line of lines) {
    const sep = line.includes('\t') ? '\t' : line.includes('|') ? '|' : ',';
    const fields = line.split(sep).map((s) => s.trim());
    const nums = [];
    let i = fields.length - 1;
    while (i >= 1 && nums.length < 3 && isNumField(fields[i])) { nums.unshift(Number(String(fields[i]).replace(/[Rs₹,\s]/g, ''))); i--; }
    const desc = fields.slice(0, i + 1).join(sep === '\t' ? ' ' : sep).trim();
    if (!desc) throw new Error('One line has numbers but no item name: ' + line.slice(0, 40));
    let qty = 1, rate = 0, tax = 0;
    if (nums.length === 3) { qty = nums[0]; rate = nums[1]; tax = nums[2]; }
    else if (nums.length === 2) { qty = nums[0]; rate = nums[1]; }
    else if (nums.length === 1) { qty = nums[0]; }
    if (!(qty > 0)) throw new Error('Quantity has to be more than zero: ' + desc.slice(0, 40));
    if (rate < 0) throw new Error('Rate cannot be negative: ' + desc.slice(0, 40));
    if (tax < 0 || tax > 100) throw new Error('Tax percent should be between 0 and 100: ' + desc.slice(0, 40));
    items.push({ desc, qty, rate, tax });
  }
  return items;
}

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function docTotals(items, discount = 0) {
  const rows = items.map((it) => {
    const amount = round2(it.qty * it.rate);
    return { ...it, amount, taxAmount: round2((amount * it.tax) / 100) };
  });
  const subtotal = round2(rows.reduce((s, r) => s + r.amount, 0));
  const taxTotal = round2(rows.reduce((s, r) => s + r.taxAmount, 0));
  const disc = round2(Math.max(0, Math.min(Number(discount) || 0, subtotal)));
  return { rows, subtotal, taxTotal, discount: disc, total: round2(subtotal - disc + taxTotal) };
}

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function twoWords(n) {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10), o = n % 10;
  return TENS[t] + (o ? ' ' + ONES[o] : '');
}

function threeWords(n) {
  const h = Math.floor(n / 100), r = n % 100;
  return (h ? ONES[h] + ' hundred' + (r ? ' ' : '') : '') + (r ? twoWords(r) : '');
}

export function amountInWords(amount) {
  const n = round2(amount);
  if (!Number.isFinite(n) || n < 0) throw new Error('That amount cannot be written out.');
  const rupees = Math.floor(n);
  const paise = Math.round((n - rupees) * 100);
  if (!rupees && !paise) return 'Zero rupees only';
  const parts = [];
  let left = rupees;
  const crore = Math.floor(left / 10000000); left -= crore * 10000000;
  const lakh = Math.floor(left / 100000); left -= lakh * 100000;
  const thousand = Math.floor(left / 1000); left -= thousand * 1000;
  if (crore) parts.push(threeWords(crore) + ' crore');
  if (lakh) parts.push(twoWords(lakh) + ' lakh');
  if (thousand) parts.push(twoWords(thousand) + ' thousand');
  if (left) parts.push(threeWords(left));
  let out = parts.join(' ').replace(/\s+/g, ' ').trim();
  out = out.charAt(0).toUpperCase() + out.slice(1) + ' rupees';
  if (paise) out += ' and ' + twoWords(paise) + ' paise';
  return out + ' only';
}

function pdfSafe(s) {
  return String(s == null ? '' : s)
    .replace(/[\u20b9]/g, 'Rs ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2026]/g, '...')
    .replace(/[^\t\n\r\x20-\x7e\xa0-\xff]/g, '?');
}

function pdfWrap(font, text, size, maxWidth) {
  const words = pdfSafe(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (font.widthOfTextAtSize(test, size) > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

const money = (n) => (Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function buildDocPdf({
  type = 'invoice', number = '', date = '', second = '', fromName = '', fromAddress = '',
  toName = '', toAddress = '', items = [], discount = 0, notes = '', terms = '',
} = {}) {
  await ensurePdf();
  const kind = docType(type);
  const list = Array.isArray(items) ? items : parseItems(items);
  if (!list.length) throw new Error('Add at least one item first.');
  const t = docTotals(list, discount);
  const doc = await L.PDFDocument.create();
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  const bold = await doc.embedFont(L.StandardFonts.HelveticaBold);
  const PW = 595.28, PH = 841.89, M = 45;
  const right = PW - M;
  const grey = L.rgb(0.42, 0.46, 0.5), ink = L.rgb(0.09, 0.13, 0.16), line = L.rgb(0.8, 0.84, 0.87);
  let page = doc.addPage([PW, PH]);
  let y = PH - M;

  const text = (s, x, yy, { size = 9.5, f = font, color = ink, align = 'left' } = {}) => {
    const str = pdfSafe(s);
    const w = f.widthOfTextAtSize(str, size);
    page.drawText(str, { x: align === 'right' ? x - w : x, y: yy, size, font: f, color });
    return w;
  };

  const header = () => {
    page.drawRectangle({ x: M, y: y - 4, width: 6, height: 26, color: L.rgb(0.06, 0.42, 0.34) });
    text(fromName || 'Your business', M + 14, y + 8, { size: 15, f: bold });
    let ay = y - 10;
    for (const l of pdfWrap(font, fromAddress, 9, 230).slice(0, 3)) { text(l, M + 14, ay, { size: 9, color: grey }); ay -= 11; }
    text(kind.title, right, y + 10, { size: 12, f: bold, align: 'right' });
    let ry = y - 6;
    const rightRows = [
      [kind.numberLabel, number || '-'],
      [kind.dateLabel, date || '-'],
      [kind.secondLabel, second || '-'],
    ];
    for (const [k, v] of rightRows) {
      const vw = font.widthOfTextAtSize(pdfSafe(v), 9.5);
      text(v, right, ry, { size: 9.5, align: 'right' });
      text(k, right - vw - 8, ry, { size: 8.5, color: grey, align: 'right' });
      ry -= 12;
    }
    y = Math.min(ay, ry) - 8;
    page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 1, color: line });
    y -= 22;
    text(kind.v === 'purchase-order' || kind.v === 'packing-slip' ? 'Supplier' : 'Billed to', M, y, { size: 8.5, color: grey });
    y -= 13;
    text(toName || 'Customer name', M, y, { size: 10.5, f: bold });
    y -= 12;
    for (const l of pdfWrap(font, toAddress, 9, 240).slice(0, 3)) { text(l, M, y, { size: 9, color: grey }); y -= 11; }
    y -= 12;
  };

  header();

  const cols = kind.noMoney
    ? [['Item', M, 'left'], ['Quantity', right, 'right']]
    : [['Item', M, 'left'], ['Qty', 352, 'right'], ['Rate', 420, 'right'], ['Tax', 470, 'right'], ['Amount', right, 'right']];
  const tableHead = () => {
    page.drawRectangle({ x: M - 6, y: y - 4, width: right - M + 12, height: 18, color: L.rgb(0.94, 0.96, 0.97) });
    for (const [label, x, align] of cols) text(label, x, y, { size: 8.5, f: bold, color: grey, align });
    y -= 18;
  };
  tableHead();
  const rowH = 17;
  for (const r of t.rows) {
    if (y < M + 210) {
      page = doc.addPage([PW, PH]);
      y = PH - M;
      header();
      tableHead();
    }
    const nameLines = pdfWrap(font, r.desc, 9.5, kind.noMoney ? right - M - 70 : 200);
    text(nameLines[0], M, y, { size: 9.5 });
    if (!kind.noMoney) {
      text(String(r.qty), 352, y, { size: 9.5, align: 'right' });
      text(money(r.rate), 420, y, { size: 9.5, align: 'right' });
      text(r.tax ? r.tax + '%' : '-', 470, y, { size: 9.5, align: 'right' });
      text(money(r.amount), right, y, { size: 9.5, align: 'right' });
    } else {
      text(String(r.qty), right, y, { size: 9.5, align: 'right' });
    }
    y -= 12;
    for (const extra of nameLines.slice(1, 3)) { text(extra, M, y, { size: 9, color: grey }); y -= 11; }
    y -= rowH - 12;
    page.drawLine({ start: { x: M, y: y + 4 }, end: { x: right, y: y + 4 }, thickness: 0.5, color: L.rgb(0.9, 0.92, 0.94) });
  }

  if (!kind.noMoney) {
    y -= 6;
    const totalRow = (label, value, opts = {}) => {
      const size = opts.size || 9.5;
      text(label, 400, y, { size, color: opts.color || grey, f: opts.f || font, align: 'right' });
      text(value, right, y, { size, f: opts.f || font, align: 'right' });
      y -= opts.gap || 14;
    };
    totalRow('Subtotal', 'Rs ' + money(t.subtotal));
    if (t.discount) totalRow('Discount', '- Rs ' + money(t.discount));
    if (t.taxTotal) totalRow('Tax', 'Rs ' + money(t.taxTotal));
    page.drawLine({ start: { x: 330, y: y + 9 }, end: { x: right, y: y + 9 }, thickness: 0.8, color: line });
    totalRow('Total', 'Rs ' + money(t.total), { size: 12, f: bold, color: ink, gap: 20 });
    for (const l of pdfWrap(bold, amountInWords(t.total), 9, right - M)) {
      text(l, M, y, { size: 9, color: grey });
      y -= 12;
    }
    y -= 6;
  } else {
    y -= 8;
    const count = t.rows.reduce((s, r) => s + r.qty, 0);
    text('Total items: ' + count, right, y, { size: 9.5, f: bold, align: 'right' });
    y -= 18;
  }

  const block = (label, body) => {
    if (!String(body || '').trim()) return;
    y -= 6;
    text(label, M, y, { size: 8.5, f: bold, color: grey });
    y -= 12;
    for (const l of pdfWrap(font, body, 9, right - M)) { text(l, M, y, { size: 9 }); y -= 12; }
  };
  block('Notes', notes);
  block('Terms', terms);

  return doc.save();
}

/* ---------- calculators (B16) ---------- */

const b16num = (v, name) => {
  const raw = String(v == null ? '' : v).replace(/[,\s₹]/g, '');
  if (raw === '') throw new Error('Put a number in ' + name + '.');
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(name + ' should be a number.');
  return n;
};
const b16r = (n, d = 2) => Math.round((n + Number.EPSILON) * Math.pow(10, d)) / Math.pow(10, d);
const b16inr = (n) => 'Rs ' + b16r(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const b16pct = (n) => b16r(n) + '%';

export function moneyCalc(mode, o = {}) {
  const rows = [];
  let working = '';
  switch (mode) {
    case 'gst-add': {
      const base = b16num(o.amount, 'the amount'), rate = b16num(o.rate, 'the GST rate');
      const tax = (base * rate) / 100;
      rows.push(['Amount before tax', b16inr(base)], ['GST at ' + b16pct(rate), b16inr(tax)], ['Total to charge', b16inr(base + tax)]);
      working = 'GST = amount × rate ÷ 100, then add it to the amount.';
      break;
    }
    case 'gst-remove': {
      const total = b16num(o.amount, 'the total'), rate = b16num(o.rate, 'the GST rate');
      const base = total / (1 + rate / 100);
      rows.push(['Total paid', b16inr(total)], ['GST inside it', b16inr(total - base)], ['Amount before tax', b16inr(base)]);
      working = 'Base = total ÷ (1 + rate ÷ 100). The GST is what is left over.';
      break;
    }
    case 'vat-add': {
      const base = b16num(o.amount, 'the amount'), rate = b16num(o.rate, 'the VAT rate');
      const tax = (base * rate) / 100;
      rows.push(['Amount before VAT', b16inr(base)], ['VAT at ' + b16pct(rate), b16inr(tax)], ['Total to charge', b16inr(base + tax)]);
      working = 'VAT = amount × rate ÷ 100, then add it to the amount.';
      break;
    }
    case 'discount': {
      const price = b16num(o.amount, 'the price'), off = b16num(o.rate, 'the discount percent');
      const cut = (price * off) / 100;
      rows.push(['Marked price', b16inr(price)], ['Discount at ' + b16pct(off), '- ' + b16inr(cut)], ['You pay', b16inr(price - cut)]);
      working = 'Discount = price × percent ÷ 100.';
      break;
    }
    case 'markup': {
      const cost = b16num(o.cost, 'the cost'), up = b16num(o.rate, 'the markup percent');
      const price = cost * (1 + up / 100);
      rows.push(['Cost', b16inr(cost)], ['Selling price at ' + b16pct(up) + ' markup', b16inr(price)], ['Profit', b16inr(price - cost)], ['Margin on the price', b16pct(((price - cost) / price) * 100)]);
      working = 'Price = cost × (1 + markup ÷ 100). Margin is profit ÷ price, a different number from markup.';
      break;
    }
    case 'margin': {
      const price = b16num(o.price, 'the selling price'), cost = b16num(o.cost, 'the cost');
      if (price <= 0) throw new Error('The selling price has to be more than zero.');
      const profit = price - cost;
      rows.push(['Selling price', b16inr(price)], ['Cost', b16inr(cost)], ['Profit', b16inr(profit)], ['Margin', b16pct((profit / price) * 100)], ['Markup on cost', b16pct((profit / cost) * 100)]);
      working = 'Margin = profit ÷ selling price × 100. Markup = profit ÷ cost × 100.';
      break;
    }
    case 'profit': {
      const revenue = b16num(o.revenue, 'the money coming in'), cost = b16num(o.cost, 'the cost');
      const profit = revenue - cost;
      rows.push(['Money in', b16inr(revenue)], ['Money out', b16inr(cost)], [profit >= 0 ? 'Profit' : 'Loss', b16inr(Math.abs(profit))], ['Margin', revenue ? b16pct((profit / revenue) * 100) : 'no money in yet']);
      working = 'Profit = money in - money out. Margin = profit ÷ money in × 100.';
      break;
    }
    case 'breakeven': {
      const fixed = b16num(o.fixed, 'the fixed cost'), price = b16num(o.price, 'the price per unit'), variable = b16num(o.variable, 'the cost per unit');
      const each = price - variable;
      if (each <= 0) throw new Error('The price per unit has to be more than the cost per unit, or nothing ever breaks even.');
      const units = Math.ceil(fixed / each);
      rows.push(['Fixed cost to cover', b16inr(fixed)], ['Money left from each sale', b16inr(each)], ['Units to sell', String(units)], ['Money in at that point', b16inr(units * price)]);
      working = 'Break-even units = fixed cost ÷ (price - cost per unit), rounded up.';
      break;
    }
    case 'roi': {
      const gain = b16num(o.amount, 'the gain'), cost = b16num(o.cost, 'the money put in');
      if (cost === 0) throw new Error('The money put in cannot be zero.');
      rows.push(['Gain', b16inr(gain)], ['Money put in', b16inr(cost)], ['Return on investment', b16pct((gain / cost) * 100)], ['For every Re 1 put in', b16inr(gain / cost) + ' came back']);
      working = 'ROI = gain ÷ money put in × 100.';
      break;
    }
    case 'roas': {
      const revenue = b16num(o.revenue, 'the money the ads brought in'), spend = b16num(o.cost, 'the ad spend');
      if (spend === 0) throw new Error('The ad spend cannot be zero.');
      rows.push(['Ads brought in', b16inr(revenue)], ['Ad spend', b16inr(spend)], ['Return on ad spend', b16r(revenue / spend) + ' times'], ['For every Re 1 of ads', b16inr(revenue / spend) + ' came back']);
      working = 'ROAS = money from ads ÷ ad spend. It is not profit, because the cost of the goods is not counted.';
      break;
    }
    case 'cpc': {
      const spend = b16num(o.cost, 'the ad spend'), clicks = b16num(o.clicks, 'the number of clicks');
      if (clicks === 0) throw new Error('The number of clicks cannot be zero.');
      rows.push(['Ad spend', b16inr(spend)], ['Clicks', String(clicks)], ['Cost per click', b16inr(spend / clicks)]);
      working = 'Cost per click = ad spend ÷ clicks.';
      break;
    }
    case 'cpm': {
      const spend = b16num(o.cost, 'the ad spend'), views = b16num(o.impressions, 'the number of views');
      if (views === 0) throw new Error('The number of views cannot be zero.');
      rows.push(['Ad spend', b16inr(spend)], ['Views', String(views)], ['Cost per thousand views', b16inr((spend / views) * 1000)]);
      working = 'Cost per thousand views = ad spend ÷ views × 1000.';
      break;
    }
    case 'ctr': {
      const clicks = b16num(o.clicks, 'the number of clicks'), views = b16num(o.impressions, 'the number of views');
      if (views === 0) throw new Error('The number of views cannot be zero.');
      rows.push(['Clicks', String(clicks)], ['Views', String(views)], ['Click-through rate', b16pct((clicks / views) * 100)]);
      working = 'Click-through rate = clicks ÷ views × 100.';
      break;
    }
    case 'conversion': {
      const done = b16num(o.amount, 'the number who did it'), visits = b16num(o.units, 'the number of visitors');
      if (visits === 0) throw new Error('The number of visitors cannot be zero.');
      rows.push(['People who did it', String(done)], ['Visitors', String(visits)], ['Conversion rate', b16pct((done / visits) * 100)]);
      working = 'Conversion rate = people who did it ÷ visitors × 100.';
      break;
    }
    case 'tip': {
      const bill = b16num(o.bill, 'the bill amount'), pct = o.rate === '' || o.rate == null ? 10 : b16num(o.rate, 'the tip percent');
      const people = Math.max(1, Math.round(o.people ? b16num(o.people, 'how many people') : 1));
      const tip = (bill * pct) / 100, total = bill + tip;
      rows.push(['Bill', b16inr(bill)], ['Tip at ' + b16pct(pct), b16inr(tip)], ['Total to pay', b16inr(total)]);
      if (people > 1) rows.push(['Split between ' + people, b16inr(total / people) + ' each']);
      working = 'Tip = bill × percent ÷ 100. Total = bill + tip. Split divides the total by the number of people.';
      break;
    }
    case 'commission': {
      const sale = b16num(o.amount, 'the sale amount'), rate = b16num(o.rate, 'the commission percent');
      const fee = (sale * rate) / 100;
      rows.push(['Sale amount', b16inr(sale)], ['Commission at ' + b16pct(rate), b16inr(fee)], ['Left for the seller', b16inr(sale - fee)]);
      working = 'Commission = sale × rate ÷ 100.';
      break;
    }
    case 'unitprice': {
      const lines = String(o.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.length) throw new Error('Add one line per pack, like: 1 kg rice, 85, 1');
      const list = lines.map((line) => {
        const parts = line.split(/[,|\t]/).map((x) => x.trim());
        if (parts.length < 3) throw new Error('Each line needs a name, a price and a quantity: ' + line.slice(0, 40));
        const price = b16num(parts[parts.length - 2], 'the price in "' + line.slice(0, 30) + '"');
        const qty = b16num(parts[parts.length - 1], 'the quantity in "' + line.slice(0, 30) + '"');
        if (qty <= 0) throw new Error('Quantity has to be more than zero: ' + line.slice(0, 30));
        return { name: parts.slice(0, parts.length - 2).join(' '), price, qty, each: price / qty };
      });
      list.sort((a, b) => a.each - b.each);
      for (const it of list) rows.push([it.name, b16inr(it.each) + ' for each (pack ' + b16inr(it.price) + ' for ' + it.qty + ')']);
      rows.push(['Best value', list[0].name]);
      working = 'Price for each = pack price ÷ quantity. The list is sorted from cheapest to dearest.';
      break;
    }
    case 'weighted': {
      const lines = String(o.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.length) throw new Error('Add one line per item, like: test, 78, 30');
      let sum = 0, weights = 0;
      for (const line of lines) {
        const parts = line.split(/[,|\t]/).map((x) => x.trim());
        if (parts.length < 3) throw new Error('Each line needs a name, a value and a weight: ' + line.slice(0, 40));
        const v = b16num(parts[parts.length - 2], 'the value'), w = b16num(parts[parts.length - 1], 'the weight');
        sum += v * w; weights += w;
        rows.push([parts.slice(0, parts.length - 2).join(' '), 'value ' + v + ', weight ' + w]);
      }
      if (weights === 0) throw new Error('The weights add up to zero.');
      rows.push(['Weighted average', b16r(sum / weights)]);
      working = 'Weighted average = the values times their weights, added up, then divided by the weights added up.';
      break;
    }
    case 'freelance': {
      const want = b16num(o.amount, 'the monthly money you want'), costs = b16num(o.cost, 'the monthly costs'), hours = b16num(o.hours, 'the billable hours a month');
      if (hours <= 0) throw new Error('Billable hours have to be more than zero.');
      const need = want + costs;
      rows.push(['Money you want each month', b16inr(want)], ['Costs each month', b16inr(costs)], ['You have to bill', b16inr(need)], ['Billable hours a month', String(hours)], ['Hourly rate', b16inr(need / hours)], ['Day rate (8 hours)', b16inr((need / hours) * 8)]);
      working = 'Hourly rate = (money you want + costs) ÷ billable hours. Only count hours you can really bill.';
      break;
    }
    case 'electricity': {
      const watts = b16num(o.watts, 'the watts'), hours = b16num(o.hours, 'the hours a day'), days = b16num(o.days, 'the days'), rate = b16num(o.rate, 'the rate for one unit');
      const units = (watts * hours * days) / 1000;
      rows.push(['Load', watts + ' watts for ' + hours + ' hours a day'], ['Units used (kWh)', b16r(units, 3)], ['Rate for one unit', b16inr(rate)], ['Cost', b16inr(units * rate)]);
      working = 'Units = watts × hours × days ÷ 1000. Cost = units × rate for one unit.';
      break;
    }
    case 'fuel': {
      const km = b16num(o.distance, 'the distance'), mileage = b16num(o.mileage, 'the mileage'), price = b16num(o.price, 'the price for a litre');
      if (mileage <= 0) throw new Error('Mileage has to be more than zero.');
      const litres = km / mileage;
      rows.push(['Distance', b16r(km) + ' km'], ['Mileage', mileage + ' km for a litre'], ['Fuel needed', b16r(litres) + ' litres'], ['Cost', b16inr(litres * price)], ['Cost for each km', b16inr((litres * price) / km)]);
      working = 'Litres = distance ÷ mileage. Cost = litres × price for a litre.';
      break;
    }
    default:
      throw new Error('Pick what to work out first.');
  }
  return { rows: rows.map(([k, v]) => [k, String(v)]), working };
}

export function savingsCalc(mode, o = {}) {
  const rows = [];
  let working = '';
  switch (mode) {
    case 'simple': {
      const p = b16num(o.amount, 'the money'), r = b16num(o.rate, 'the yearly rate'), t = b16num(o.years, 'the years');
      const interest = (p * r * t) / 100;
      rows.push(['Money put in', b16inr(p)], ['Rate', b16pct(r) + ' a year'], ['Time', t + (t === 1 ? ' year' : ' years')], ['Interest', b16inr(interest)], ['You get back', b16inr(p + interest)]);
      working = 'Simple interest = money × rate × years ÷ 100. The interest is the same every year.';
      break;
    }
    case 'compound': {
      const p = b16num(o.amount, 'the money'), r = b16num(o.rate, 'the yearly rate'), t = b16num(o.years, 'the years');
      const times = o.times ? b16num(o.times, 'the times it is added a year') : 1;
      if (times <= 0) throw new Error('The times a year has to be more than zero.');
      const amount = p * Math.pow(1 + r / 100 / times, times * t);
      rows.push(['Money put in', b16inr(p)], ['Rate', b16pct(r) + ' a year'], ['Added', times === 1 ? 'once a year' : times + ' times a year'], ['Time', t + (t === 1 ? ' year' : ' years')], ['Interest', b16inr(amount - p)], ['You get back', b16inr(amount)]);
      working = 'Amount = money × (1 + rate ÷ times) ^ (times × years). Interest is added to the money and then earns too.';
      break;
    }
    case 'sip': {
      const monthly = b16num(o.amount, 'the monthly amount'), r = b16num(o.rate, 'the yearly rate'), t = b16num(o.years, 'the years');
      const i = r / 12 / 100, n = Math.round(t * 12);
      const fv = i > 0 ? monthly * ((Math.pow(1 + i, n) - 1) / i) * (1 + i) : monthly * n;
      rows.push(['Every month', b16inr(monthly)], ['Years', String(t)], ['Money you put in', b16inr(monthly * n)], ['Expected value', b16inr(fv)], ['Gain', b16inr(fv - monthly * n)]);
      working = 'Value = monthly × ((1 + i) ^ months - 1) ÷ i × (1 + i), where i is the yearly rate ÷ 12 ÷ 100. It is an estimate: real returns move up and down.';
      break;
    }
    case 'cagr': {
      const start = b16num(o.start, 'the money at the start'), end = b16num(o.end, 'the money at the end'), yrs = b16num(o.years, 'the years');
      if (start <= 0) throw new Error('The starting amount has to be more than zero.');
      if (yrs <= 0) throw new Error('The years have to be more than zero.');
      const rate = (Math.pow(end / start, 1 / yrs) - 1) * 100;
      rows.push(['Money at the start', b16inr(start)], ['Money at the end', b16inr(end)], ['Years', String(yrs)], ['Growth a year', b16pct(rate)], ['Money made', b16inr(end - start)]);
      working = 'Growth a year = ((end ÷ start) to the power of 1 ÷ years, minus 1) × 100. This is the steady yearly rate that would take you from the first amount to the second.';
      break;
    }
    case 'inflation': {
      const amount = b16num(o.amount, 'the amount'), r = b16num(o.rate, 'the inflation rate'), t = b16num(o.years, 'the years');
      const future = amount * Math.pow(1 + r / 100, t);
      const worth = amount / Math.pow(1 + r / 100, t);
      rows.push(['Amount today', b16inr(amount)], ['Inflation', b16pct(r) + ' a year'], ['Years', String(t)], ['The same things will cost', b16inr(future)], ['What today\'s money will be worth', b16inr(worth)]);
      working = 'Future cost = amount × (1 + rate ÷ 100) ^ years. What money is worth later is the same sum the other way round.';
      break;
    }
    case 'rule72': {
      const r = b16num(o.rate, 'the yearly rate');
      if (r <= 0) throw new Error('The rate has to be more than zero.');
      rows.push(['Rate', b16pct(r) + ' a year'], ['Money doubles in about', b16r(72 / r) + ' years'], ['Three times in about', b16r(114 / r) + ' years']);
      working = 'Rule of 72: years to double = 72 ÷ rate. It is a quick estimate, best between 5% and 15%.';
      break;
    }
    case 'goal': {
      const target = b16num(o.amount, 'the target amount'), r = b16num(o.rate, 'the yearly rate'), t = b16num(o.years, 'the years');
      const i = r / 12 / 100, n = Math.round(t * 12);
      if (n <= 0) throw new Error('The years have to be more than zero.');
      const monthly = i > 0 ? (target * i) / ((Math.pow(1 + i, n) - 1) * (1 + i)) : target / n;
      rows.push(['Target', b16inr(target)], ['In', t + (t === 1 ? ' year' : ' years')], ['Rate', b16pct(r) + ' a year'], ['Put away each month', b16inr(monthly)], ['You put in altogether', b16inr(monthly * n)]);
      working = 'Monthly = target × i ÷ ((1 + i) ^ months - 1) ÷ (1 + i). It is an estimate: real returns move up and down.';
      break;
    }
    default:
      throw new Error('Pick what to work out first.');
  }
  return { rows: rows.map(([k, v]) => [k, String(v)]), working };
}

const b16bmiBand = (bmi) => {
  if (bmi < 16) return 'severely underweight';
  if (bmi < 18.5) return 'underweight';
  if (bmi < 25) return 'a healthy weight';
  if (bmi < 30) return 'overweight';
  if (bmi < 35) return 'obese (class 1)';
  if (bmi < 40) return 'obese (class 2)';
  return 'obese (class 3)';
};

export function healthCalc(mode, o = {}) {
  const rows = [];
  let working = '';
  switch (mode) {
    case 'bmi': {
      const kg = b16num(o.weight, 'the weight in kg'), cm = b16num(o.height, 'the height in cm');
      if (cm <= 0) throw new Error('Height has to be more than zero.');
      const m = cm / 100;
      const bmi = kg / (m * m);
      rows.push(['BMI', b16r(bmi, 1)], ['This is', b16bmiBand(bmi)], ['Healthy weight for this height', b16r(18.5 * m * m, 1) + ' kg to ' + b16r(24.9 * m * m, 1) + ' kg']);
      working = 'BMI = weight in kg ÷ (height in metres × height in metres). The bands are the World Health Organization ones for adults.';
      break;
    }
    case 'calories': {
      const kg = b16num(o.weight, 'the weight in kg'), cm = b16num(o.height, 'the height in cm'), age = b16num(o.age, 'the age');
      const male = o.sex !== 'female';
      const bmr = 10 * kg + 6.25 * cm - 5 * age + (male ? 5 : -161);
      const levels = [['Sitting most of the day', 1.2], ['Light movement, 1-3 days a week', 1.375], ['Moderate, 3-5 days a week', 1.55], ['Hard, 6-7 days a week', 1.725]];
      rows.push(['Body at rest needs', b16r(bmr) + ' calories a day']);
      for (const [label, f] of levels) rows.push([label, b16r(bmr * f) + ' calories a day']);
      working = 'At rest = 10 × weight + 6.25 × height - 5 × age ' + (male ? '+ 5' : '- 161') + '. Each row multiplies that by how much you move. A rough guide, not medical advice.';
      break;
    }
    case 'water': {
      const kg = b16num(o.weight, 'the weight in kg'), mins = o.minutes ? b16num(o.minutes, 'the exercise minutes') : 0;
      const base = kg * 35, extra = mins * 12;
      rows.push(['Weight', kg + ' kg'], ['Base', b16r(base / 1000, 2) + ' litres a day'], [mins ? 'Exercise adds' : 'Exercise', b16r(extra / 1000, 2) + ' litres for ' + mins + ' minutes'], ['Altogether', b16r((base + extra) / 1000, 2) + ' litres a day']);
      working = 'About 35 ml for each kg, plus roughly 12 ml for each minute of exercise. Hot weather and illness need more. Ask a doctor if you have a heart or kidney condition.';
      break;
    }
    case 'ideal': {
      const cm = b16num(o.height, 'the height in cm');
      const male = o.sex !== 'female';
      const base = (male ? 50 : 45.5) + 2.3 * (cm / 2.54 - 60);
      rows.push(['Height', b16r(cm, 1) + ' cm'], ['A rough ideal weight', b16r(base, 1) + ' kg'], ['A usual range', b16r(base * 0.9, 1) + ' kg to ' + b16r(base * 1.1, 1) + ' kg']);
      working = 'A rough guide for adults: 50 kg (45.5 kg for women) plus 2.3 kg for each inch over 5 feet. Muscle, frame and age all matter, so treat it as a pointer only.';
      break;
    }
    case 'pace': {
      const km = b16num(o.distance, 'the distance in km'), mins = b16num(o.minutes, 'the time in minutes');
      if (km <= 0) throw new Error('The distance has to be more than zero.');
      if (mins <= 0) throw new Error('The time has to be more than zero.');
      const perKm = mins / km;
      const mm = Math.floor(perKm), ss = Math.round((perKm - mm) * 60);
      const speed = km / (mins / 60);
      const per5k = perKm * 5;
      rows.push(['Distance', b16r(km, 2) + ' km'], ['Time', b16r(mins, 2) + ' minutes'], ['Pace for each km', mm + ' min ' + String(ss).padStart(2, '0') + ' sec'], ['Speed', b16r(speed, 2) + ' km an hour'], ['At this pace, 5 km takes', Math.floor(per5k) + ' min ' + String(Math.round((per5k - Math.floor(per5k)) * 60)).padStart(2, '0') + ' sec']);
      working = 'Pace = time ÷ distance. Speed = distance ÷ time in hours.';
      break;
    }
    case 'age': {
      const birth = String(o.date || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) throw new Error('Put the birth date as 1990-04-17.');
      const b = new Date(birth + 'T00:00:00');
      if (isNaN(b.getTime())) throw new Error('That birth date did not read.');
      const now = new Date();
      if (b > now) throw new Error('That date is in the future.');
      let years = now.getFullYear() - b.getFullYear();
      let months = now.getMonth() - b.getMonth();
      let days = now.getDate() - b.getDate();
      if (days < 0) { months--; days += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
      if (months < 0) { years--; months += 12; }
      const totalDays = Math.floor((now - b) / 86400000);
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const next = new Date(now.getFullYear(), b.getMonth(), b.getDate());
      if (next < today) next.setFullYear(now.getFullYear() + 1);
      const toNext = Math.round((next - today) / 86400000);
      rows.push(['Age', years + ' years, ' + months + ' months, ' + days + ' days'], ['Days lived', totalDays.toLocaleString('en-IN')], ['Weeks lived', Math.floor(totalDays / 7).toLocaleString('en-IN')], ['Next birthday in', toNext + (toNext === 1 ? ' day' : ' days')]);
      working = 'Counted from the birth date to today, in your own time zone.';
      break;
    }
    default:
      throw new Error('Pick what to work out first.');
  }
  return { rows: rows.map(([k, v]) => [k, String(v)]), working };
}

export function mathCalc(mode, o = {}) {
  const rows = [];
  let working = '';
  const nums = () => {
    const list = String(o.text || '').split(/[\s,;]+/).filter(Boolean).map((x) => {
      const n = Number(x);
      if (!Number.isFinite(n)) throw new Error('"' + x + '" is not a number.');
      return n;
    });
    if (!list.length) throw new Error('Put some numbers in first, separated by spaces or commas.');
    return list;
  };
  switch (mode) {
    case 'average': {
      const list = nums();
      const sum = list.reduce((a, b) => a + b, 0);
      const sorted = [...list].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
      const mean = sum / list.length;
      const sd = Math.sqrt(list.reduce((s, n) => s + (n - mean) ** 2, 0) / list.length);
      rows.push(['How many numbers', String(list.length)], ['Total', String(b16r(sum, 4))], ['Average', String(b16r(mean, 4))], ['Median', String(b16r(median, 4))], ['Smallest', String(sorted[0])], ['Largest', String(sorted[sorted.length - 1])], ['Spread (standard deviation)', String(b16r(sd, 4))]);
      working = 'Average = total ÷ how many. Median is the middle one once they are in order. Spread is how far the numbers usually sit from the average.';
      break;
    }
    case 'mode': {
      const list = nums();
      const counts = new Map();
      for (const n of list) counts.set(n, (counts.get(n) || 0) + 1);
      const most = Math.max(...counts.values());
      const winners = [...counts.entries()].filter(([, c]) => c === most).map(([n]) => n);
      rows.push(['How many numbers', String(list.length)], ['Appears most often', most === 1 ? 'nothing repeats, every number appears once' : winners.join(', ') + ' (' + most + ' times each)']);
      working = 'The mode is the number that appears most often.';
      break;
    }
    case 'pctchange': {
      const from = b16num(o.a, 'the first number'), to = b16num(o.b, 'the second number');
      if (from === 0) throw new Error('The first number cannot be zero.');
      const change = ((to - from) / Math.abs(from)) * 100;
      rows.push(['From', String(from)], ['To', String(to)], [change >= 0 ? 'Went up by' : 'Went down by', b16pct(Math.abs(change))], ['Difference', String(b16r(to - from, 4))]);
      working = 'Change = (to - from) ÷ from × 100.';
      break;
    }
    case 'prime': {
      const n = Math.round(b16num(o.a, 'the number'));
      if (n < 0) throw new Error('Use a whole number of zero or more.');
      let isPrime = n > 1, factor = 0;
      for (let i = 2; i * i <= n; i++) { if (n % i === 0) { isPrime = false; factor = i; break; } }
      rows.push(['Number', String(n)], ['Prime?', isPrime ? 'yes, nothing divides it except 1 and itself' : n < 2 ? 'no, 0 and 1 are not primes' : 'no, ' + factor + ' divides it']);
      if (factor) rows.push(['That is', String(n / factor) + ' × ' + factor]);
      working = 'A number is prime when no number from 2 up to its square root divides it exactly.';
      break;
    }
    case 'factors': {
      const n = Math.round(b16num(o.a, 'the number'));
      if (n < 1) throw new Error('Use a whole number of 1 or more.');
      const found = [];
      for (let i = 1; i * i <= n; i++) if (n % i === 0) { found.push(i); if (i !== n / i) found.push(n / i); }
      found.sort((x, y) => x - y);
      rows.push(['Number', String(n)], ['How many factors', String(found.length)], ['Factors', found.slice(0, 60).join(', ') + (found.length > 60 ? ' ...' : '')]);
      working = 'Every number that divides it exactly, from 1 up.';
      break;
    }
    case 'factorial': {
      const n = Math.round(b16num(o.a, 'the number'));
      if (n < 0 || n > 170) throw new Error('Use a whole number between 0 and 170.');
      let v = 1;
      for (let i = 2; i <= n; i++) v *= i;
      rows.push(['Number', String(n)], [n + '!', n <= 20 ? String(v) : v.toExponential(10)]);
      working = 'Multiply every whole number from 1 up to that number. Above 20 the answer is shown in shorthand because it gets very long.';
      break;
    }
    case 'gcdlcm': {
      const a = Math.abs(Math.round(b16num(o.a, 'the first number'))), b = Math.abs(Math.round(b16num(o.b, 'the second number')));
      if (!a || !b) throw new Error('Both numbers have to be more than zero.');
      const g = (x, y) => (y ? g(y, x % y) : x);
      const gcd = g(a, b);
      rows.push(['Numbers', a + ' and ' + b], ['Largest number that divides both', String(gcd)], ['Smallest number both divide', String((a * b) / gcd)]);
      working = 'The largest common divisor comes from repeated remainders. The smallest common multiple = both numbers multiplied, divided by that divisor.';
      break;
    }
    case 'quadratic': {
      const a = b16num(o.a, 'a'), b = b16num(o.b, 'b'), c = b16num(o.c, 'c');
      if (a === 0) throw new Error('a cannot be zero, or it is not a quadratic.');
      const d = b * b - 4 * a * c;
      const sign = (v, first) => (v < 0 ? (first ? '- ' : '- ') + b16r(Math.abs(v), 6) : (first ? '' : '+ ') + b16r(v, 6));
      const ax = (a === 1 ? '' : a === -1 ? '-' : b16r(a, 6)) + 'x²';
      rows.push(['Equation', ax + ' ' + sign(b, false) + 'x ' + sign(c, false) + ' = 0'], ['Discriminant', String(b16r(d, 6))]);
      if (d > 0) rows.push(['Roots', 'x = ' + b16r((-b + Math.sqrt(d)) / (2 * a), 6) + ' and x = ' + b16r((-b - Math.sqrt(d)) / (2 * a), 6)]);
      else if (d === 0) rows.push(['Root', 'x = ' + b16r(-b / (2 * a), 6) + ' (the same root twice)']);
      else rows.push(['Roots', 'x = ' + b16r(-b / (2 * a), 6) + ' + ' + b16r(Math.sqrt(-d) / (2 * a), 6) + 'i and x = ' + b16r(-b / (2 * a), 6) + ' - ' + b16r(Math.sqrt(-d) / (2 * a), 6) + 'i']);
      working = 'x = (-b ± the square root of (b² - 4ac)) ÷ 2a. When b² - 4ac is below zero the roots are complex numbers.';
      break;
    }
    case 'fraction': {
      const raw = String(o.text || '').trim();
      const m = raw.match(/^(-?\d+)\s*\/\s*(\d+)$/);
      if (!m) throw new Error('Write the fraction like 3/4.');
      const top = Number(m[1]), bottom = Number(m[2]);
      if (!bottom) throw new Error('The bottom number cannot be zero.');
      const g = (x, y) => (y ? g(y, x % y) : x);
      const gcd = g(Math.abs(top), bottom) || 1;
      rows.push(['Fraction', top + '/' + bottom], ['As a decimal', String(b16r(top / bottom, 6))], ['As a percent', b16pct((top / bottom) * 100)], ['Simplest form', (top / gcd) + '/' + (bottom / gcd)]);
      working = 'Divide the top by the bottom. Simplest form divides both by their largest common divisor.';
      break;
    }
    case 'power': {
      const base = b16num(o.a, 'the base'), exp = b16num(o.b, 'the power');
      const v = Math.pow(base, exp);
      rows.push([base + ' to the power ' + exp, String(b16r(v, 8)) + (Math.abs(v) >= 1e15 ? ' (' + v.toExponential(6) + ')' : '')]);
      if (base >= 0) rows.push(['The ' + exp + 'th root of ' + base, String(b16r(Math.pow(base, 1 / exp), 8))]);
      working = 'A power multiplies the base by itself that many times. A root asks what number, multiplied by itself, gives the base.';
      break;
    }
    case 'log': {
      const v = b16num(o.a, 'the number'), base = o.b ? b16num(o.b, 'the base') : 10;
      if (v <= 0) throw new Error('The number has to be more than zero.');
      if (base <= 0 || base === 1) throw new Error('The base has to be more than zero and not 1.');
      rows.push(['Number', String(v)], ['Base', String(base)], ['Logarithm', String(b16r(Math.log(v) / Math.log(base), 8))], ['Natural logarithm', String(b16r(Math.log(v), 8))]);
      working = 'The logarithm is the power you raise the base to, to get the number.';
      break;
    }
    case 'modulo': {
      const a = b16num(o.a, 'the first number'), b = b16num(o.b, 'the second number');
      if (!b) throw new Error('The second number cannot be zero.');
      const q = Math.trunc(a / b);
      rows.push(['Numbers', a + ' and ' + b], ['Remainder', String(a - q * b)], ['Whole times', String(q)]);
      working = 'The remainder is what is left after taking the second number out as many whole times as possible.';
      break;
    }
    case 'ratio': {
      const a = b16num(o.a, 'the first number'), b = b16num(o.b, 'the second number');
      if (!b) throw new Error('The second number cannot be zero.');
      const g = (x, y) => (y ? g(y, x % y) : x);
      const whole = Math.abs(a) >= 1 && Math.abs(b) >= 1 && Number.isInteger(a) && Number.isInteger(b);
      const gcd = whole ? g(Math.abs(a), Math.abs(b)) || 1 : 0;
      rows.push(['Ratio', b16r(a, 4) + ' to ' + b16r(b, 4)], ['As a decimal', String(b16r(a / b, 6))]);
      if (whole) rows.push(['Simplest whole numbers', (a / gcd) + ' : ' + (b / gcd)]);
      rows.push(['For every 100 on the first', String(b16r((b / a) * 100, 2)) + ' on the second']);
      working = 'A ratio compares two amounts. Dividing both by their largest common divisor gives the smallest whole numbers.';
      break;
    }
    case 'proportion': {
      const a = b16num(o.a, 'the first number'), b = b16num(o.b, 'the second number'), c = b16num(o.c, 'the third number');
      if (!a) throw new Error('The first number cannot be zero.');
      const x = (b * c) / a;
      rows.push(['If ' + b16r(a, 4) + ' gives ' + b16r(b, 4), 'then ' + b16r(c, 4) + ' gives ' + b16r(x, 4)], ['The missing number', String(b16r(x, 6))]);
      working = 'When two pairs are in the same proportion, the missing number = second × third ÷ first.';
      break;
    }
    case 'golden': {
      const a = b16num(o.a, 'the first number'), b = b16num(o.b, 'the second number');
      if (!b) throw new Error('The second number cannot be zero.');
      const ratio = Math.abs(a / b), golden = (1 + Math.sqrt(5)) / 2;
      const off = (Math.abs(ratio - golden) / golden) * 100;
      rows.push(['Ratio', String(b16r(ratio, 6))], ['Golden ratio', String(b16r(golden, 6))], ['Difference', b16pct(off)], ['Verdict', off < 2 ? 'close to the golden ratio' : 'not close to the golden ratio']);
      working = 'The golden ratio is about 1.618034. A ratio within 2% of it is called close here.';
      break;
    }
    default:
      throw new Error('Pick what to work out first.');
  }
  return { rows: rows.map(([k, v]) => [k, String(v)]), working };
}

const b17ones = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const b17tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const b17under100 = (n) => (n < 20 ? b17ones[n] : b17tens[Math.floor(n / 10)] + (n % 10 ? ' ' + b17ones[n % 10] : ''));
const b17under1000 = (n) => {
  const h = Math.floor(n / 100), rest = n % 100;
  return (h ? b17ones[h] + ' hundred' + (rest ? ' ' : '') : '') + (rest ? b17under100(rest) : '');
};
export function numberWords(n, indian = true) {
  n = Math.round(n);
  if (n < 0) throw new Error('Use a number of zero or more.');
  if (n > 99999999999) throw new Error('That number is too big for this tool.');
  if (n === 0) return 'zero';
  const units = indian ? [[10000000, 'crore'], [100000, 'lakh'], [1000, 'thousand']] : [[1000000000, 'billion'], [1000000, 'million'], [1000, 'thousand']];
  const parts = [];
  let left = n;
  for (const [size, name] of units) {
    const q = Math.floor(left / size);
    if (q > 0) { parts.push((q < 1000 ? b17under1000(q) : numberWords(q, indian)) + ' ' + name); left -= q * size; }
  }
  if (left > 0) parts.push(b17under1000(left));
  return parts.join(' ');
}

const b17romanPairs = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function toRoman(n) {
  n = Math.round(n);
  if (n < 1 || n > 3999) throw new Error('Roman numerals here go from 1 to 3999.');
  let out = '', left = n;
  for (const [v, sym] of b17romanPairs) { while (left >= v) { out += sym; left -= v; } }
  return out;
}
export function fromRoman(text) {
  const s = String(text || '').trim().toUpperCase();
  if (!/^[IVXLCDM]+$/.test(s)) throw new Error('That does not look like a roman numeral.');
  const val = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = val[s[i]], next = val[s[i + 1]] || 0;
    total += cur < next ? -cur : cur;
  }
  if (toRoman(total) !== s) throw new Error('"' + s + '" is not written the usual way.');
  return total;
}

export function everydayNumbers(mode, o = {}) {
  const rows = [];
  let working = '';
  switch (mode) {
    case 'roman': {
      const raw = String(o.num || '').trim();
      if (!raw) throw new Error('Put a number or a roman numeral in first.');
      if (/^\d+$/.test(raw)) {
        const n = Number(raw);
        rows.push(['Number', String(n)], ['In roman numerals', toRoman(n)]);
        working = 'Roman numerals build from 1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4 and 1, taking the biggest that still fits each time.';
      } else {
        const n = fromRoman(raw);
        rows.push(['Roman numerals', raw.toUpperCase()], ['As a number', String(n)]);
        working = 'A smaller symbol in front of a bigger one is taken away; otherwise the symbols are added up.';
      }
      break;
    }
    case 'words': {
      const raw = String(o.num || '').trim().replace(/,/g, '');
      if (!/^-?\d+$/.test(raw)) throw new Error('Put a whole number in first, like 125000.');
      const n = Number(raw);
      const indian = o.sys !== 'intl';
      rows.push(['Number', n.toLocaleString(indian ? 'en-IN' : 'en-US')], ['In words', numberWords(n, indian).replace(/^./, (c) => c.toUpperCase())]);
      working = indian ? 'Read in the Indian way: thousand, lakh, then crore.' : 'Read in the international way: thousand, million, then billion.';
      break;
    }
    case 'aspect': {
      const w = b16num(o.w, 'the width'), h = b16num(o.h, 'the height');
      if (w <= 0 || h <= 0) throw new Error('Width and height both have to be more than zero.');
      const g = (x, y) => (y ? g(y, x % y) : x);
      const div = g(Math.round(w), Math.round(h)) || 1;
      const simple = Math.round(w) / div + ':' + Math.round(h) / div;
      const ratio = w / h;
      const common = [[1, 1], [4, 3], [3, 2], [16, 9], [21, 9], [5, 4], [9, 16], [3, 4], [2, 3], [9, 21]];
      let near = '';
      for (const [a, b] of common) if (Math.abs(ratio - a / b) / (a / b) < 0.01) near = a + ':' + b;
      rows.push(['Size', Math.round(w) + ' by ' + Math.round(h)], ['Ratio', simple], ['As a decimal', String(b16r(ratio, 4))], ['Well known ratio', near || 'none of the usual ones']);
      if (w > h) rows.push(['Landscape or portrait', 'landscape']); else if (h > w) rows.push(['Landscape or portrait', 'portrait']); else rows.push(['Landscape or portrait', 'square']);
      working = 'The ratio is the width and the height divided by the largest number that goes into both. A well known ratio is one within 1% of 16:9, 4:3, 3:2, 21:9, 5:4, 1:1 or their portrait turns.';
      break;
    }
    case 'printsize': {
      const pw = b16num(o.pxw, 'the width in pixels'), ph = b16num(o.pxh, 'the height in pixels'), dpi = b16num(o.dpi, 'the dots per inch');
      if (pw <= 0 || ph <= 0) throw new Error('The pixel sizes have to be more than zero.');
      if (dpi <= 0) throw new Error('The dots per inch have to be more than zero.');
      const iw = pw / dpi, ih = ph / dpi;
      rows.push(['Pixels', Math.round(pw) + ' by ' + Math.round(ph)], ['At ' + b16r(dpi, 0) + ' dots an inch', b16r(iw, 2) + ' by ' + b16r(ih, 2) + ' inches'], ['In centimetres', b16r(iw * 2.54, 2) + ' by ' + b16r(ih * 2.54, 2) + ' cm'], ['Pixels for a 10 cm wide print', Math.round((10 / 2.54) * dpi) + ' pixels wide'], ['Pixels for a 15 cm wide print', Math.round((15 / 2.54) * dpi) + ' pixels wide']);
      working = 'Inches = pixels ÷ dots per inch. Centimetres = inches × 2.54. For print, 300 dots an inch is the usual standard.';
      break;
    }
    default:
      throw new Error('Pick what to work out first.');
  }
  return { rows: rows.map(([k, v]) => [k, String(v)]), working };
}

const b18pad = (n) => String(n).padStart(2, '0');
export const clockText = (secs) => {
  const s = Math.max(0, Math.ceil(Number(secs) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? h + ':' + b18pad(m) + ':' + b18pad(sec) : b18pad(m) + ':' + b18pad(sec);
};
export const clockWords = (secs) => {
  const s = Math.max(0, Math.round(Number(secs) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const bits = [];
  if (h) bits.push(h + (h === 1 ? ' hour' : ' hours'));
  if (m) bits.push(m + (m === 1 ? ' minute' : ' minutes'));
  if (sec || !bits.length) bits.push(sec + (sec === 1 ? ' second' : ' seconds'));
  return bits.join(' ');
};
export const countdownLeft = (totalSec, elapsedSec) => Math.max(0, (Number(totalSec) || 0) - (Number(elapsedSec) || 0));
export const pomodoroState = (elapsedSec, workSec = 1500, breakSec = 300) => {
  const work = Math.max(1, Number(workSec) || 1500), rest = Math.max(1, Number(breakSec) || 300);
  const cycle = work + rest;
  const elapsed = Math.max(0, Number(elapsedSec) || 0);
  const round = Math.floor(elapsed / cycle) + 1;
  const within = elapsed % cycle;
  const onWork = within < work;
  return { phase: onWork ? 'work' : 'break', round, remaining: onWork ? work - within : cycle - within };
};

/* ---------- audio editing (B19) ---------- */
const b19buf = (length, channels, sampleRate) => new AudioBuffer({ length: Math.max(1, length), numberOfChannels: channels, sampleRate });
const b19copy = (buf) => {
  const out = b19buf(buf.length, buf.numberOfChannels, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).slice(0), c);
  return out;
};
export const audioPeak = (buf) => {
  let peak = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
  }
  return peak;
};
export function audioGain(buf, factor) {
  const f = Math.max(0, Number(factor) || 0);
  const out = b19copy(buf);
  for (let c = 0; c < out.numberOfChannels; c++) {
    const d = out.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = Math.max(-1, Math.min(1, d[i] * f));
  }
  return out;
}
export function audioFade(buf, { inSec = 0, outSec = 0 } = {}) {
  const out = b19copy(buf);
  const sr = buf.sampleRate, len = buf.length;
  const fin = Math.min(len, Math.max(0, Math.round((Number(inSec) || 0) * sr)));
  const fout = Math.min(len, Math.max(0, Math.round((Number(outSec) || 0) * sr)));
  for (let c = 0; c < out.numberOfChannels; c++) {
    const d = out.getChannelData(c);
    for (let i = 0; i < fin; i++) d[i] *= i / fin;
    for (let i = 0; i < fout; i++) d[len - 1 - i] *= i / fout;
  }
  return out;
}
export function audioReverse(buf) {
  const out = b19buf(buf.length, buf.numberOfChannels, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    for (let i = 0; i < src.length; i++) dst[i] = src[src.length - 1 - i];
  }
  return out;
}
export function audioSpeed(buf, factor) {
  const f = Number(factor);
  if (!(f > 0)) throw new Error('The speed has to be more than zero.');
  const len = Math.max(1, Math.round(buf.length / f));
  const out = b19buf(len, buf.numberOfChannels, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const pos = i * f, i0 = Math.floor(pos), frac = pos - i0;
      const a = src[i0] || 0, b = src[i0 + 1] == null ? a : src[i0 + 1];
      dst[i] = a + (b - a) * frac;
    }
  }
  return out;
}
export function audioNormalise(buf, target = 0.95) {
  const peak = audioPeak(buf);
  if (!peak) return { audio: b19copy(buf), factor: 1, peak: 0 };
  const factor = Math.min(50, target / peak);
  return { audio: audioGain(buf, factor), factor, peak };
}
export function audioRemoveSilence(buf, { thresholdDb = -40, keepSec = 0.1 } = {}) {
  const sr = buf.sampleRate, len = buf.length, ch = buf.numberOfChannels;
  const thresh = Math.pow(10, (Number(thresholdDb) || -40) / 20);
  const win = Math.max(1, Math.round(sr * 0.02));
  const pad = Math.max(0, Math.round((Number(keepSec) || 0) * sr));
  const ranges = [];
  for (let start = 0; start < len; start += win) {
    const end = Math.min(len, start + win);
    let loud = false;
    for (let c = 0; c < ch && !loud; c++) {
      const d = buf.getChannelData(c);
      for (let i = start; i < end; i++) { if (Math.abs(d[i]) >= thresh) { loud = true; break; } }
    }
    if (!loud) continue;
    const from = Math.max(0, start - pad), to = Math.min(len, end + pad);
    const last = ranges[ranges.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else ranges.push([from, to]);
  }
  if (!ranges.length) return { audio: b19buf(1, ch, sr), removedSec: len / sr, keptSec: 0 };
  const total = ranges.reduce((n, [a, b]) => n + (b - a), 0);
  const out = b19buf(total, ch, sr);
  let at = 0;
  for (let c = 0; c < ch; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    at = 0;
    for (const [a, b] of ranges) { dst.set(src.slice(a, b), at); at += b - a; }
  }
  return { audio: out, removedSec: (len - total) / sr, keptSec: total / sr, pieces: ranges.length };
}
export function audioChannels(buf, mode) {
  if (mode === 'mono') {
    const out = b19buf(buf.length, 1, buf.sampleRate);
    const dst = out.getChannelData(0);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const src = buf.getChannelData(c);
      for (let i = 0; i < src.length; i++) dst[i] += src[i] / buf.numberOfChannels;
    }
    return out;
  }
  if (buf.numberOfChannels >= 2) {
    const out = b19buf(buf.length, 2, buf.sampleRate);
    out.copyToChannel(buf.getChannelData(0).slice(0), 0);
    out.copyToChannel(buf.getChannelData(1).slice(0), 1);
    return out;
  }
  const out = b19buf(buf.length, 2, buf.sampleRate);
  out.copyToChannel(buf.getChannelData(0).slice(0), 0);
  out.copyToChannel(buf.getChannelData(0).slice(0), 1);
  return out;
}
export function audioResample(buf, targetSr) {
  const target = Math.max(1, Math.round(Number(targetSr) || buf.sampleRate));
  if (target === buf.sampleRate) return b19copy(buf);
  const ratio = buf.sampleRate / target;
  const len = Math.max(1, Math.round(buf.length / ratio));
  const out = b19buf(len, buf.numberOfChannels, target);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const pos = i * ratio, i0 = Math.floor(pos), frac = pos - i0;
      const a = src[i0] || 0, b = src[i0 + 1] == null ? a : src[i0 + 1];
      dst[i] = a + (b - a) * frac;
    }
  }
  return out;
}
export function audioJoin(buffers) {
  const list = (buffers || []).filter(Boolean);
  if (list.length < 2) throw new Error('Add at least two files to join.');
  const sr = Math.max(...list.map((b) => b.sampleRate));
  const chans = Math.max(...list.map((b) => b.numberOfChannels));
  const parts = list.map((b) => {
    let a = b;
    if (b.sampleRate !== sr) a = audioResample(b, sr);
    if (a.numberOfChannels < chans) a = audioChannels(a, chans === 1 ? 'mono' : 'stereo');
    return a;
  });
  const total = parts.reduce((n, b) => n + b.length, 0);
  const out = b19buf(total, chans, sr);
  for (let c = 0; c < chans; c++) {
    const dst = out.getChannelData(c);
    let at = 0;
    for (const b of parts) { dst.set(b.getChannelData(c).slice(0), at); at += b.length; }
  }
  return out;
}

/* ---------- sound generator (B20) ---------- */
export const DTMF_FREQS = { '1': [697, 1209], '2': [697, 1336], '3': [697, 1477], '4': [770, 1209], '5': [770, 1336], '6': [770, 1477], '7': [852, 1209], '8': [852, 1336], '9': [852, 1477], '*': [941, 1209], '0': [941, 1336], '#': [941, 1477] };
const b20wave = (shape, phase) => {
  const p = phase - Math.floor(phase);
  if (shape === 'square') return p < 0.5 ? 1 : -1;
  if (shape === 'triangle') return 4 * Math.abs(p - 0.5) - 1;
  if (shape === 'sawtooth') return 2 * p - 1;
  return Math.sin(2 * Math.PI * p);
};
const b20buffer = (samples, sampleRate) => {
  const out = new AudioBuffer({ length: Math.max(1, samples.length), numberOfChannels: 1, sampleRate });
  out.copyToChannel(samples.length ? samples : new Float32Array(1), 0);
  return out;
};
const b20ramp = (data, sampleRate) => {
  const n = Math.min(Math.floor(sampleRate * 0.004), Math.floor(data.length / 2));
  for (let i = 0; i < n; i++) { const g = i / n; data[i] *= g; data[data.length - 1 - i] *= g; }
  return data;
};
export function soundTone({ freq = 440, seconds = 1, volume = 0.3, shape = 'sine', sampleRate = 44100 } = {}) {
  const f = Number(freq), secs = Number(seconds), vol = Number(volume);
  if (!(f > 0) || f > 20000) throw new Error('The frequency has to be between 1 and 20000 Hz.');
  if (!(secs > 0) || secs > 120) throw new Error('The length has to be between 0 and 120 seconds.');
  const sr = Number(sampleRate) || 44100;
  const n = Math.round(sr * secs);
  const data = new Float32Array(n);
  for (let i = 0; i < n; i++) data[i] = b20wave(shape, (f * i) / sr) * vol;
  return b20buffer(b20ramp(data, sr), sr);
}
export function soundSweep({ from = 200, to = 2000, seconds = 1, volume = 0.3, sampleRate = 44100 } = {}) {
  const f0 = Number(from), f1 = Number(to), secs = Number(seconds), vol = Number(volume);
  if (!(f0 > 0) || !(f1 > 0)) throw new Error('Both frequencies have to be more than zero.');
  if (!(secs > 0) || secs > 120) throw new Error('The length has to be between 0 and 120 seconds.');
  const sr = Number(sampleRate) || 44100;
  const n = Math.round(sr * secs);
  const data = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const f = f0 + (f1 - f0) * (i / n);
    phase += f / sr;
    data[i] = Math.sin(2 * Math.PI * phase) * vol;
  }
  return b20buffer(b20ramp(data, sr), sr);
}
export function soundDtmf({ digits = '123', toneSec = 0.12, gapSec = 0.06, volume = 0.3, sampleRate = 44100 } = {}) {
  const text = String(digits || '').replace(/[^0-9*#]/g, '');
  if (!text) throw new Error('Type the digits to dial first, using 0-9, star and hash.');
  const sr = Number(sampleRate) || 44100;
  const tone = Math.max(0.02, Number(toneSec) || 0.12), gap = Math.max(0, Number(gapSec) || 0);
  const per = Math.round(sr * tone), pause = Math.round(sr * gap);
  const data = new Float32Array(per * text.length + pause * (text.length - 1));
  let at = 0;
  for (let d = 0; d < text.length; d++) {
    const [lo, hi] = DTMF_FREQS[text[d]];
    for (let i = 0; i < per; i++) {
      const t = i / sr;
      data[at + i] = (Math.sin(2 * Math.PI * lo * t) + Math.sin(2 * Math.PI * hi * t)) * 0.5 * volume;
    }
    at += per + (d < text.length - 1 ? pause : 0);
  }
  return b20buffer(data, sr);
}
export function soundNoise({ type = 'white', seconds = 1, volume = 0.3, sampleRate = 44100 } = {}) {
  const secs = Number(seconds), vol = Number(volume);
  if (!(secs > 0) || secs > 120) throw new Error('The length has to be between 0 and 120 seconds.');
  const sr = Number(sampleRate) || 44100;
  const n = Math.round(sr * secs);
  const data = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, brown = 0;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed / 0x7fffffff) * 2 - 1; };
  for (let i = 0; i < n; i++) {
    const w = rnd();
    if (type === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      const p = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
      data[i] = p * vol;
    } else if (type === 'brown') {
      brown = (brown + 0.02 * w) / 1.02;
      data[i] = brown * 3.5 * vol;
    } else {
      data[i] = w * vol;
    }
  }
  return b20buffer(b20ramp(data, sr), sr);
}
export function soundMetronome({ bpm = 100, beats = 8, volume = 0.5, sampleRate = 44100 } = {}) {
  const rate = Number(bpm), count = Math.max(1, Math.round(Number(beats) || 8));
  if (!(rate >= 20) || rate > 300) throw new Error('The tempo has to be between 20 and 300 beats a minute.');
  const sr = Number(sampleRate) || 44100;
  const per = sr * (60 / rate);
  const n = Math.round(per * count);
  const data = new Float32Array(n);
  const click = Math.round(sr * 0.03);
  for (let b = 0; b < count; b++) {
    const start = Math.round(b * per);
    const freq = b === 0 ? 1600 : 1000;
    for (let i = 0; i < click && start + i < n; i++) {
      const t = i / sr;
      data[start + i] += Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 90) * volume;
    }
  }
  return b20buffer(data, sr);
}
export function soundGen(mode, o = {}) {
  if (mode === 'sweep') return soundSweep(o);
  if (mode === 'dtmf') return soundDtmf(o);
  if (mode === 'noise') return soundNoise(o);
  if (mode === 'metronome') return soundMetronome(o);
  return soundTone(o);
}

/* ---------- animated GIF, GIF frames, media details (B21) ---------- */
export function gifAnimEncode(canvases, { delayMs = 200, loop = true } = {}) {
  const list = (canvases || []).filter(Boolean);
  if (!list.length) throw new Error('Add at least one picture.');
  const w = list[0].width, h = list[0].height;
  if (!(w > 0 && h > 0)) throw new Error('The picture size is missing.');
  if (w > 2000 || h > 2000) throw new Error('Keep each side under 2000 pixels for a GIF.');
  const delay = Math.max(2, Math.round((Number(delayMs) || 200) / 10));
  const out = [];
  for (const ch of 'GIF89a') out.push(ch.charCodeAt(0));
  const u16 = (v) => { out.push(v & 0xff, (v >> 8) & 0xff); };
  u16(w); u16(h);
  out.push(0xf7, 0, 0);
  for (let i = 0; i < 256; i++) {
    out.push(Math.round(((i >> 5) & 7) * 255 / 7), Math.round(((i >> 2) & 7) * 255 / 7), Math.round((i & 3) * 255 / 3));
  }
  if (loop) {
    out.push(0x21, 0xff, 0x0b);
    for (const ch of 'NETSCAPE2.0') out.push(ch.charCodeAt(0));
    out.push(0x03, 0x01, 0x00, 0x00, 0x00);
  }
  for (const c of list) {
    const data = c.getContext('2d').getImageData(0, 0, w, h).data;
    const px = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) px[i] = ((data[i * 4] >> 5) << 5) | ((data[i * 4 + 1] >> 5) << 2) | (data[i * 4 + 2] >> 6);
    out.push(0x21, 0xf9, 0x04, 0x04);
    u16(delay);
    out.push(0x00, 0x00);
    out.push(0x2c); u16(0); u16(0); u16(w); u16(h); out.push(0);
    out.push(8);
    const body = lzwEncode(px, 8);
    for (let i = 0; i < body.length; i += 255) {
      const chunk = body.slice(i, i + 255);
      out.push(chunk.length);
      for (const b of chunk) out.push(b);
    }
    out.push(0);
  }
  out.push(0x3b);
  return new Uint8Array(out);
}
export async function gifFrames(file, { limit = 60 } = {}) {
  if (typeof ImageDecoder === 'undefined') throw new Error('This browser cannot read GIF frames. Chrome, Edge or Safari 16 and newer can.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const decoder = new ImageDecoder({ data: bytes, type: 'image/gif' });
  await decoder.tracks.ready;
  const track = decoder.tracks.selectedTrack;
  const declared = track.frameCount || 1;
  const count = Math.min(Number(limit) || 60, declared);
  const frames = [];
  let width = 0, height = 0, total = 0;
  for (let i = 0; i < count; i++) {
    const { image } = await decoder.decode({ frameIndex: i });
    width = image.displayWidth || width;
    height = image.displayHeight || height;
    const c = canvas(width, height, '#ffffff');
    c.getContext('2d').drawImage(image, 0, 0);
    frames.push({ blob: await canvasToBlob(c, 'image/png'), index: i, ms: image.duration ? Math.round(image.duration / 1000) : 0 });
    total += image.duration ? image.duration / 1000 : 0;
    image.close?.();
  }
  decoder.close?.();
  return { frames, width, height, count, totalMs: Math.round(total), declared };
}
export function audioStats(buffer) {
  const ch = buffer.numberOfChannels, sr = buffer.sampleRate, len = buffer.length;
  let peak = 0, sum = 0, n = 0;
  for (let c = 0; c < ch; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += d[i] * d[i]; n++; }
  }
  const rms = n ? Math.sqrt(sum / n) : 0;
  const db = (v) => (v > 0 ? Math.round(20 * Math.log10(v) * 10) / 10 : null);
  return { seconds: len / sr, sampleRate: sr, channels: ch, peak, peakDb: db(peak), rms, rmsDb: db(rms), silent: peak === 0 };
}
const b21fft = (re, im) => {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; const u = im[i]; im[i] = im[j]; im[j] = u; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
};
export function spectrogram(buffer, { width = 900, height = 280, color = '#0f766e', bg = '#0b1f24' } = {}) {
  const sr = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const N = 1024;
  const cols = Math.max(1, Math.min(1200, Math.round(width)));
  const c = canvas(cols, height, bg), ctx = c.getContext('2d');
  const hop = Math.max(1, Math.floor(Math.max(1, data.length - N) / cols));
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let x = 0; x < cols; x++) {
    const start = Math.min(Math.max(0, data.length - N), x * hop);
    for (let i = 0; i < N; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
      re[i] = (data[start + i] || 0) * w; im[i] = 0;
    }
    b21fft(re, im);
    for (let y = 0; y < height; y++) {
      const frac = 1 - y / height;
      const bin = Math.min(N / 2 - 1, Math.max(0, Math.round(Math.pow(frac, 2) * (N / 2 - 1))));
      const mag = Math.sqrt(re[bin] * re[bin] + im[bin] * im[bin]) / (N / 4);
      if (mag <= 0) continue;
      const level = Math.max(0, Math.min(1, 1 + Math.log10(mag) / 2.2));
      if (level < 0.02) continue;
      ctx.globalAlpha = level;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.globalAlpha = 1;
  return c;
}

export function videoInfo(file, { at = 0.2 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'auto'; v.muted = true; v.playsInline = true; v.src = url;
    const done = (fn, arg) => { URL.revokeObjectURL(url); fn(arg); };
    v.onerror = () => done(reject, new Error('This browser cannot play this video, so its details cannot be read.'));
    v.onloadedmetadata = () => {
      const info = { width: v.videoWidth, height: v.videoHeight, seconds: v.duration, poster: null };
      const grab = () => {
        try {
          const c = canvas(info.width, info.height, '#000000');
          c.getContext('2d').drawImage(v, 0, 0, info.width, info.height);
          canvasToBlob(c, 'image/png').then((blob) => { info.poster = blob; done(resolve, info); }, () => done(resolve, info));
        } catch (e) { done(resolve, info); }
      };
      v.onseeked = grab;
      try { v.currentTime = Math.min(Math.max(0, at), Math.max(0, (v.duration || 0) - 0.05)); } catch (e) { grab(); }
    };
  });
}

/* ---------------- Design: CSS effects, type, colour, SVG ---------------- */

export function cssShadow({ x = 0, y = 14, blur = 32, spread = 0, color = '#0f3d2e', alpha = 18, inset = false } = {}) {
  const rgb = hexToRgb(color);
  const a = Math.min(100, Math.max(0, Number(alpha) || 0)) / 100;
  const rgba = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${a.toFixed(2)})`;
  const css = `box-shadow: ${inset ? 'inset ' : ''}${Math.round(Number(x) || 0)}px ${Math.round(Number(y) || 0)}px ${Math.max(0, Math.round(Number(blur) || 0))}px ${Math.round(Number(spread) || 0)}px ${rgba};`;
  return { css, rgba };
}

export function shadowPreview({ x = 0, y = 14, blur = 32, spread = 0, color = '#0f3d2e', alpha = 18, inset = false } = {}, { width = 640, height = 340, radius = 16 } = {}) {
  const c = canvas(width, height, '#f4f6f4');
  const ctx = c.getContext('2d');
  const w = 240, h = 150;
  const cx = Math.round((width - w) / 2), cy = Math.round((height - h) / 2);
  const rgb = hexToRgb(color);
  const a = Math.min(100, Math.max(0, Number(alpha) || 0)) / 100;
  const bl = Math.max(0, Number(blur) || 0), sp = Number(spread) || 0;
  if (!inset) {
    ctx.save();
    if (bl > 0) ctx.filter = 'blur(' + bl / 2 + 'px)';
    ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${a})`;
    roundRect(ctx, cx + (Number(x) || 0) - sp, cy + (Number(y) || 0) - sp, w + sp * 2, h + sp * 2, radius + sp);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, cx, cy, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,61,46,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (inset) {
    ctx.save();
    roundRect(ctx, cx, cy, w, h, radius);
    ctx.clip();
    if (bl > 0) ctx.filter = 'blur(' + bl / 2 + 'px)';
    ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${a})`;
    ctx.lineWidth = Math.max(4, sp * 2 || 8);
    ctx.beginPath();
    ctx.rect(cx - 30, cy - 30, w + 60, h + 60);
    ctx.stroke();
    ctx.restore();
  }
  return c;
}

export function cssGlass({ blur = 14, tint = '#ffffff', alpha = 30, radius = 18, border = 1 } = {}) {
  const rgb = hexToRgb(tint);
  const o = Math.min(100, Math.max(0, Number(alpha) || 0)) / 100;
  const b = Math.max(0, Math.round(Number(blur) || 0));
  return [
    'background: rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', ' + o.toFixed(2) + ');',
    'backdrop-filter: blur(' + b + 'px);',
    '-webkit-backdrop-filter: blur(' + b + 'px);',
    'border: ' + Math.max(0, Math.round(Number(border) || 0)) + 'px solid rgba(255, 255, 255, 0.4);',
    'border-radius: ' + Math.max(0, Math.round(Number(radius) || 0)) + 'px;',
  ].join('\n');
}

export function glassPreview({ blur = 14, tint = '#ffffff', alpha = 30, radius = 18, border = 1 } = {}, { width = 640, height = 340 } = {}) {
  const c = canvas(width, height);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, width, height);
  g.addColorStop(0, '#0f766e');
  g.addColorStop(1, '#f59e0b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  const blobs = [[0.25, 0.3, 0.26, '#22d3ee'], [0.72, 0.66, 0.3, '#a78bfa'], [0.56, 0.18, 0.2, '#fb7185']];
  for (const [bx, by, br, col] of blobs) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(bx * width, by * height, br * width, 0, Math.PI * 2);
    ctx.fill();
  }
  const pw = Math.round(width * 0.62), ph = Math.round(height * 0.56);
  const px = Math.round((width - pw) / 2), py = Math.round((height - ph) / 2);
  const back = document.createElement('canvas');
  back.width = width;
  back.height = height;
  back.getContext('2d').drawImage(c, 0, 0);
  ctx.save();
  roundRect(ctx, px, py, pw, ph, radius);
  ctx.clip();
  ctx.filter = 'blur(' + Math.max(0, Number(blur) || 0) + 'px)';
  ctx.drawImage(back, 0, 0);
  ctx.filter = 'none';
  const rgb = hexToRgb(tint);
  const o = Math.min(100, Math.max(0, Number(alpha) || 0)) / 100;
  ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${o})`;
  ctx.fillRect(px, py, pw, ph);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = Math.max(0, Number(border) || 0);
  roundRect(ctx, px, py, pw, ph, radius);
  ctx.stroke();
  return c;
}

export const TYPE_RATIOS = [
  { v: 1.125, label: '1.125 (minor second)' },
  { v: 1.2, label: '1.2 (minor third)' },
  { v: 1.25, label: '1.25 (major third)' },
  { v: 1.333, label: '1.333 (perfect fourth)' },
  { v: 1.414, label: '1.414 (augmented fourth)' },
  { v: 1.5, label: '1.5 (perfect fifth)' },
  { v: 1.618, label: '1.618 (golden ratio)' },
];

export const FONT_STACKS = [
  { v: 'system', label: 'System sans', css: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { v: 'georgia', label: 'Georgia serif', css: "Georgia, 'Times New Roman', serif" },
  { v: 'helvetica', label: 'Helvetica / Arial', css: "'Helvetica Neue', Helvetica, Arial, sans-serif" },
  { v: 'verdana', label: 'Verdana', css: "Verdana, Geneva, sans-serif" },
  { v: 'trebuchet', label: 'Trebuchet MS', css: "'Trebuchet MS', 'Lucida Grande', sans-serif" },
  { v: 'times', label: 'Times', css: "'Times New Roman', Times, serif" },
  { v: 'palatino', label: 'Palatino', css: "'Palatino Linotype', Palatino, 'Book Antiqua', serif" },
  { v: 'courier', label: 'Courier mono', css: "'Courier New', Courier, monospace" },
];

export function fontStack(key) {
  const f = FONT_STACKS.find((x) => x.v === key);
  return f ? f.css : FONT_STACKS[0].css;
}

export function typeScale({ base = 16, ratio = 1.25, steps = 5, remBase = 16 } = {}) {
  const b = Number(base) || 16;
  const r = Number(ratio) || 1.25;
  const n = Math.max(1, Math.min(9, Math.round(Number(steps) || 5)));
  const rb = Number(remBase) || 16;
  const rows = [];
  for (let i = -1; i <= n; i++) {
    const px = b * Math.pow(r, i);
    rows.push({
      step: i,
      px: Math.round(px * 100) / 100,
      pxInt: Math.round(px),
      rem: Math.round((px / rb) * 1000) / 1000,
    });
  }
  return rows;
}

export function typeScaleCss(rows) {
  return ':root {\n' + rows.map((r) => '  --text-' + r.step + ': ' + r.rem + 'rem; /* ' + r.pxInt + 'px */').join('\n') + '\n}\n';
}

export function typeScalePreview(rows, { width = 720, height = 460, stack = 'system' } = {}) {
  const c = canvas(width, height, '#ffffff');
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f3d2e';
  ctx.textBaseline = 'alphabetic';
  let y = 54;
  for (const r of rows) {
    const size = Math.max(9, Math.min(64, r.px));
    ctx.font = '600 ' + size + 'px ' + fontStack(stack);
    ctx.fillStyle = '#0f3d2e';
    ctx.fillText('Step ' + r.step + ' - ' + r.pxInt + 'px', 28, y);
    ctx.font = '400 ' + Math.max(11, Math.min(16, size * 0.5)) + 'px ' + fontStack(stack);
    ctx.fillStyle = '#6b7a75';
    ctx.fillText(r.rem + 'rem', width - 130, y);
    y += Math.max(size * 1.25, 26);
    if (y > height - 30) break;
  }
  return c;
}

export function typePairCss({ heading = 'georgia', body = 'system' } = {}) {
  return 'h1, h2, h3 {\n  font-family: ' + fontStack(heading) + ';\n}\n\nbody, p, li {\n  font-family: ' + fontStack(body) + ';\n}\n';
}

export function typePairPreview({ heading = 'georgia', body = 'system', headingSize = 40, bodySize = 17 } = {}, { width = 900, height = 300 } = {}) {
  const c = canvas(width, height, '#ffffff');
  const ctx = c.getContext('2d');
  const hs = Math.max(18, Math.min(72, Number(headingSize) || 40));
  const bs = Math.max(11, Math.min(28, Number(bodySize) || 17));
  ctx.fillStyle = '#0f3d2e';
  ctx.font = '700 ' + hs + 'px ' + fontStack(heading);
  ctx.fillText('Heading in ' + (FONT_STACKS.find((f) => f.v === heading) || FONT_STACKS[0]).label, 40, 70 + hs * 0.6);
  ctx.font = '400 ' + bs + 'px ' + fontStack(body);
  ctx.fillStyle = '#3c4a46';
  const lines = wrapText(ctx, 'Body text in ' + (FONT_STACKS.find((f) => f.v === body) || FONT_STACKS[0]).label + '. A pair like this is easy to read: the heading carries the shape, the body stays quiet and lets the words do the work.', width - 80);
  let y = 70 + hs * 0.6 + bs * 2.6;
  for (const line of lines) {
    if (y > height - 20) break;
    ctx.fillText(line, 40, y);
    y += bs * 1.6;
  }
  return c;
}

export function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const k = Math.max(0, Math.min(1, Number(t) || 0));
  const m = (x, y) => Math.round(x + (y - x) * k);
  return '#' + [m(A.r, B.r), m(A.g, B.g), m(A.b, B.b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

export function colourRamp(hex, count = 9) {
  const n = Math.max(3, Math.min(11, Math.round(Number(count) || 9)));
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const col = t < 0.5 ? mixHex(hex, '#ffffff', (0.5 - t) * 1.5) : mixHex(hex, '#000000', (t - 0.5) * 1.5);
    out.push({ at: Math.round(t * 100), hex: col });
  }
  return out;
}

export function rampPreview(steps, { width = 900, height = 220 } = {}) {
  const c = canvas(width, height, '#ffffff');
  const ctx = c.getContext('2d');
  const n = steps.length;
  const cell = width / n;
  steps.forEach((s, i) => {
    ctx.fillStyle = s.hex;
    ctx.fillRect(Math.round(i * cell), 0, Math.ceil(cell), height - 34);
    ctx.fillStyle = '#0f3d2e';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(s.hex, Math.round(i * cell) + 10, height - 12);
  });
  return c;
}

export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a, b) {
  const l1 = luminance(a), l2 = luminance(b);
  const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
  const ratio = (hi + 0.05) / (lo + 0.05);
  return {
    ratio: Math.round(ratio * 100) / 100,
    aa: ratio >= 4.5,
    aaa: ratio >= 7,
    aaLarge: ratio >= 3,
    aaaLarge: ratio >= 4.5,
  };
}

function hslToHex(h, s, l) {
  const S = s / 100, L = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

export function colourHarmony(hex, kind = 'complementary') {
  const { h, s, l } = rgbToHsl(hexToRgb(hex));
  const at = (dh) => hslToHex((h + dh + 360) % 360, s, l);
  if (kind === 'analogous') return [at(-30), at(0), at(30)];
  if (kind === 'triadic') return [at(0), at(120), at(240)];
  if (kind === 'split') return [at(0), at(150), at(210)];
  if (kind === 'tetradic') return [at(0), at(90), at(180), at(270)];
  return [at(0), at(180)];
}

export function swatchStrip(hexes, { width = 900, height = 220 } = {}) {
  const c = canvas(width, height, '#ffffff');
  const ctx = c.getContext('2d');
  const n = hexes.length;
  const cell = width / n;
  hexes.forEach((hx, i) => {
    ctx.fillStyle = hx;
    ctx.fillRect(Math.round(i * cell), 0, Math.ceil(cell), height - 34);
    ctx.fillStyle = '#0f3d2e';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(hx, Math.round(i * cell) + 10, height - 12);
  });
  return c;
}

export function svgFixPrefixes(text) {
  let s = String(text || '');
  const declared = new Set(['xml', 'xmlns', 'xlink', 'xml:space']);
  for (const m of s.matchAll(/xmlns:([A-Za-z][\w.-]*)=/g)) declared.add(m[1]);
  const used = new Set();
  for (const m of s.matchAll(/<\/?([A-Za-z][\w.-]*):[A-Za-z][\w.-]*/g)) used.add(m[1]);
  for (const m of s.matchAll(/\s([A-Za-z][\w.-]*):[A-Za-z][\w.-]*="/g)) used.add(m[1]);
  const bad = [...used].filter((p) => !declared.has(p));
  for (const p of bad) {
    const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s.replace(new RegExp('<' + esc + ':[\\w.-]+[^>]*/>', 'g'), '');
    s = s.replace(new RegExp('<' + esc + ':[\\w.-]+[\\s\\S]*?</' + esc + ':[\\w.-]+>', 'g'), '');
    s = s.replace(new RegExp('\\s' + esc + ':[\\w.-]+="[^"]*"', 'g'), '');
  }
  return { text: s, removed: bad };
}

function parseSvgDoc(src) {
  const first = new DOMParser().parseFromString(src, 'image/svg+xml');
  if (!first.querySelector('parsererror')) return first;
  const second = new DOMParser().parseFromString(svgFixPrefixes(src).text, 'image/svg+xml');
  if (!second.querySelector('parsererror')) return second;
  const bad = second.querySelector('parsererror');
  throw new Error('This SVG could not be read: ' + (bad.textContent || '').trim().split('\n')[0]);
}

export function svgInspect(text) {
  const src = String(text || '');
  if (!/<svg[\s>]/i.test(src)) throw new Error('That does not look like an SVG. It needs an <svg> tag.');
  const doc = parseSvgDoc(src);
  const svg = doc.documentElement;
  const all = svg.querySelectorAll('*');
  const tags = {};
  const colours = {};
  for (const el of all) {
    const tag = el.tagName;
    tags[tag] = (tags[tag] || 0) + 1;
    for (const attr of ['fill', 'stroke', 'stop-color', 'flood-color', 'color']) {
      const v = (el.getAttribute(attr) || '').trim().toLowerCase();
      if (v && v !== 'none' && v !== 'currentcolor' && /^(#|rgb)/.test(v)) colours[v] = (colours[v] || 0) + 1;
    }
  }
  const vb = (svg.getAttribute('viewBox') || '').trim();
  return {
    width: (svg.getAttribute('width') || '').trim(),
    height: (svg.getAttribute('height') || '').trim(),
    viewBox: vb,
    elements: all.length,
    tags,
    colours: Object.keys(colours),
    textCount: (tags.text || 0) + (tags.tspan || 0),
    bytes: new TextEncoder().encode(src).length,
  };
}

export function svgTidy(text, { minify = true, stripMeta = true, round = 2, dropSize = false } = {}) {
  let s = String(text || '');
  if (!/<svg[\s>]/i.test(s)) throw new Error('That does not look like an SVG. It needs an <svg> tag.');
  const before = new TextEncoder().encode(s).length;
  s = s.replace(/<\?xml[\s\S]*?\?>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!DOCTYPE[^>]*>/gi, '');
  if (stripMeta) {
    s = svgFixPrefixes(s).text;
    s = s.replace(/<metadata[\s\S]*?<\/metadata>/gi, '');
    for (const p of ['inkscape', 'sodipodi', 'sketch', 'adobe', 'illustrator', 'figma', 'dc', 'cc', 'rdf']) {
      s = s.replace(new RegExp('<' + p + ':[\\w.-]+[^>]*/>', 'g'), '');
      s = s.replace(new RegExp('<' + p + ':[\\w.-]+[\\s\\S]*?</' + p + ':[\\w.-]+>', 'g'), '');
      s = s.replace(new RegExp('\\s' + p + ':[\\w.-]+="[^"]*"', 'g'), '');
    }
    s = s.replace(/\s(?:inkscape|sodipodi|sketch|adobe|illustrator|figma|serif):[a-zA-Z-]+="[^"]*"/g, '');
    s = s.replace(/\sxmlns:(?:inkscape|sodipodi|sketch|adobe|illustrator|figma|dc|cc|rdf|serif)="[^"]*"/g, '');
    s = s.replace(/\sdata-name="[^"]*"/g, '');
  }
  const digits = Math.max(0, Math.min(4, Math.round(Number(round))));
  if (digits < 4) {
    const factor = Math.pow(10, digits);
    s = s.replace(/="([^"]*)"/g, (m, val) => {
      if (!/\d\.\d/.test(val)) return m;
      return '="' + val.replace(/-?\d+\.\d+/g, (num) => String(Math.round(parseFloat(num) * factor) / factor)) + '"';
    });
  }
  if (dropSize) s = s.replace(/<svg([^>]*?)\swidth="[^"]*"/i, '<svg$1').replace(/<svg([^>]*?)\sheight="[^"]*"/i, '<svg$1');
  if (minify) {
    s = s.replace(/>\s+</g, '><').replace(/\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }
  const after = new TextEncoder().encode(s).length;
  return { text: s, before, after };
}

export async function svgToPng(text, { width = 800, bg = '' } = {}) {
  let src = svgFixPrefixes(String(text || '')).text;
  const info = svgInspect(src);
  if (!/<svg[^>]*\sxmlns=/i.test(src)) src = src.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  let w = Number(info.width) || 0;
  let h = Number(info.height) || 0;
  if ((!w || !h) && info.viewBox) {
    const p = info.viewBox.split(/[\s,]+/).map(Number);
    if (p.length === 4 && isFinite(p[2]) && isFinite(p[3])) { w = w || p[2]; h = h || p[3]; }
  }
  w = w || 600;
  h = h || 400;
  const target = Math.max(16, Math.min(4000, Math.round(Number(width) || 800)));
  const scale = target / w;
  const img = await loadImage(new Blob([src], { type: 'image/svg+xml' }));
  const c = canvas(Math.round(w * scale), Math.round(h * scale), bg || null);
  const ctx = c.getContext('2d');
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/* ---------------- Security helpers: file hash, HMAC, passphrases, strength, link check ---------------- */

export async function hashFile(file, algo = 'SHA-256') {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest(algo, buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hmacHex(text, key, algo = 'SHA-256') {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(String(key == null ? '' : key)), { name: 'HMAC', hash: algo }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(String(text == null ? '' : text)));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const PASSPHRASE_WORDS = ('apple anchor arrow autumn basket beacon bicycle blanket bottle branch bridge bucket butter cabin candle canvas carpet castle cedar chalk cherry circle cliff cloud copper cotton crayon cricket crystal daisy desert dolphin dragon drawer drift eagle ember engine fabric falcon feather fence ferry fiddle field flint flower forest fossil fountain garden garlic ginger glacier globe granite grape gravel guitar hammer harbor hazel helmet heron hill honey horizon hunter island ivory jacket jasmine jungle kettle kitten ladder lagoon lantern lemon leopard letter lily linen lizard lobster locker lotus magnet mango maple marble market meadow melon mirror mitten monkey morning moss mountain muffin mustard needle nickel noodle north nutmeg oasis ocean olive onion orange orbit orchard otter oyster paddle palace pantry paper parrot peach peanut pebble pepper petal piano pickle pillow pilot pine planet plum pocket pollen pond poppy potato powder prairie pumpkin puzzle quartz quill rabbit radish raven ribbon river robin rocket rosemary rubber ruby saddle salmon sandal satin school season shadow shell shelter silver skipper slate sled smoke snail socket sofa solar sparrow spice spider spinach spring spruce squash squirrel stable star statue steam stone storm stream sugar summer sunset swan sweater syrup table tablet tailor temple thistle thunder ticket tiger timber toast tomato torch tortoise tower trail train tulip tunnel turtle umbrella valley vanilla velvet violin violet wagon walnut weather wheat whistle willow window winter wolf wonder wood wool yellow zebra zephyr').split(' ');

export function passphraseGen({ words = 4, sep = '-', capitalize = false, number = false } = {}) {
  const n = Math.max(3, Math.min(10, Math.round(Number(words) || 4)));
  const list = PASSPHRASE_WORDS;
  const bytes = crypto.getRandomValues(new Uint32Array(n + 1));
  const picked = [];
  for (let i = 0; i < n; i++) {
    let w = list[bytes[i] % list.length];
    if (capitalize) w = w.charAt(0).toUpperCase() + w.slice(1);
    picked.push(w);
  }
  let s = picked.join(sep);
  if (number) s += sep + ((bytes[n] % 90) + 10);
  return s;
}

const COMMON_PASSWORDS = ['password', 'password1', 'password123', '123456', '12345678', '123456789', '12345', '1234567', 'qwerty', 'qwerty123', 'letmein', 'welcome', 'admin', 'iloveyou', 'monkey', 'dragon', 'football', 'abc123', '111111', 'sunshine', 'princess', 'indian', 'india123', 'india@123', 'master', 'shadow', 'superman', 'trustno1'];

function humanSeconds(sec) {
  if (!isFinite(sec) || sec > 3.15e9) return 'longer than a hundred years at that speed';
  if (sec < 1) return 'less than a second';
  if (sec < 60) return Math.round(sec) + ' seconds';
  if (sec < 3600) return Math.round(sec / 60) + ' minutes';
  if (sec < 86400) return Math.round(sec / 3600) + ' hours';
  if (sec < 3.15e7) return Math.round(sec / 86400) + ' days';
  return Math.round(sec / 3.15e7) + ' years';
}

export function passwordStrength(pw) {
  const s = String(pw == null ? '' : pw);
  if (!s) throw new Error('Type the password you want to check.');
  const warnings = [];
  let pool = 0;
  if (/[a-z]/.test(s)) pool += 26;
  if (/[A-Z]/.test(s)) pool += 26;
  if (/[0-9]/.test(s)) pool += 10;
  if (/[^A-Za-z0-9]/.test(s)) pool += 33;
  let bits = s.length * Math.log2(Math.max(2, pool));
  const lower = s.toLowerCase();
  if (COMMON_PASSWORDS.includes(lower)) {
    bits = Math.min(bits, 8);
    warnings.push('This is one of the most tried passwords there is, so it is guessed first.');
  }
  if (/^(.)\1+$/.test(s)) {
    bits = Math.min(bits, 10);
    warnings.push('It is one character repeated.');
  } else if (/(.)\1{2,}/.test(s)) {
    bits -= 10;
    warnings.push('Some characters repeat three times or more.');
  }
  if (/0123|1234|2345|3456|4567|5678|6789|abcd|qwer|asdf|zxcv/i.test(s)) {
    bits -= 12;
    warnings.push('It has a run of letters or numbers in order.');
  }
  if (/^\d+$/.test(s)) {
    bits -= 8;
    warnings.push('It is only numbers.');
  }
  if (/(19|20)\d\d/.test(s)) {
    bits -= 8;
    warnings.push('It carries a year, which is easy to try.');
  }
  if (/^[a-z]+$/.test(s) && s.length < 12) warnings.push('It is only lower-case letters.');
  bits = Math.max(0, Math.round(bits));
  const label = bits < 40 ? 'weak' : bits < 60 ? 'fair' : bits < 80 ? 'strong' : 'very strong';
  const guesses = Math.pow(2, bits);
  const perSecond = 1e10;
  return {
    bits,
    label,
    warnings,
    guesses,
    seconds: guesses / perSecond,
    guessText: humanSeconds(guesses / perSecond),
  };
}

const SHORTENERS = ['bit.ly', 't.co', 'goo.gl', 'tinyurl.com', 'ow.ly', 'is.gd', 'buff.ly', 'rebrand.ly', 'cutt.ly', 'rb.gy', 'shorturl.at', 't.ly', 'tiny.cc', 'tiny.one', 'bit.do', 'adf.ly'];
const KNOWN_NAMES = ['paypal', 'paytm', 'phonepe', 'google', 'gmail', 'facebook', 'amazon', 'sbi', 'hdfc', 'icici', 'netflix', 'microsoft', 'apple', 'whatsapp', 'instagram', 'flipkart', 'irctc', 'upi', 'axis', 'kotak', 'aadhaar', 'epfo'];

export function linkCheck(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) throw new Error('Paste a link first.');
  let u;
  try {
    u = new URL(s);
  } catch (e) {
    throw new Error('That is not a full link. It has to start with http:// or https://');
  }
  const flags = [];
  const host = u.hostname.toLowerCase();
  const parts = host.split('.');
  if (u.protocol !== 'https:') flags.push('It is not secure (http, not https), so anything typed on that page can be read on the way.');
  if (u.username || u.password) flags.push('The link carries a user name in front of the address, a trick for making a strange site look familiar.');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) flags.push('The address is a bare number (an IP address) instead of a name.');
  if (host.includes('xn--')) flags.push('The address uses encoded characters, which can hide a lookalike spelling.');
  if (SHORTENERS.includes(host)) flags.push('This is a link shortener, so the real address stays hidden until it opens.');
  if (parts.length >= 5) flags.push('The address has ' + parts.length + ' parts, more than an ordinary site.');
  if (u.port && u.port !== '80' && u.port !== '443') flags.push('It asks for an unusual port (' + u.port + ').');
  if (s.length > 200) flags.push('The link is very long (' + s.length + ' characters), which is often used to bury the end.');
  if (/%[0-9a-f]{2}%[0-9a-f]{2}%[0-9a-f]{2}/i.test(s)) flags.push('It is heavily encoded, which can hide where it really goes.');
  const middle = parts.slice(0, Math.max(0, parts.length - 2)).join('.');
  const inMiddle = KNOWN_NAMES.find((b) => middle.includes(b));
  if (inMiddle) flags.push('A familiar name ("' + inMiddle + '") sits in the middle of the address, not at the end where the real site would put it.');
  const unleet = host.replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e').replace(/5/g, 's').replace(/7/g, 't');
  const spelled = KNOWN_NAMES.find((b) => unleet.includes(b) && !host.includes(b));
  if (spelled) flags.push('The address spells "' + spelled + '" only after swapping numbers for letters, which is a common trick.');
  return {
    flags,
    host,
    secure: u.protocol === 'https:',
    parts: parts.length,
    length: s.length,
  };
}


/* ---------------- Post length limits (B24) ---------------- */

export const POST_LIMITS = [
  { name: 'X (Twitter) post', limit: 280 },
  { name: 'SMS as one message', limit: 160 },
  { name: 'Search result description', limit: 160 },
  { name: 'WhatsApp status text', limit: 700 },
  { name: 'Instagram caption', limit: 2200 },
  { name: 'LinkedIn post', limit: 3000 },
  { name: 'YouTube title', limit: 100 },
  { name: 'YouTube description', limit: 5000 },
  { name: 'Facebook post', limit: 63206 },
];

export function postLimits(text) {
  const chars = String(text == null ? '' : text).length;
  return POST_LIMITS.map((p) => ({
    name: p.name,
    limit: p.limit,
    chars,
    fits: chars <= p.limit,
    over: Math.max(0, chars - p.limit),
    left: Math.max(0, p.limit - chars),
  }));
}

/* ---------------- File helpers: copies, splitting, joining (B25) ---------------- */

export async function hashAll(files, algo = 'SHA-256', onStep) {
  const rows = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (onStep) onStep('Reading ' + f.name);
    const hex = await hashFile(f, algo);
    rows.push({ index: i, name: f.name, size: f.size, hex, file: f });
  }
  return rows;
}

export function groupDuplicates(rows) {
  const by = new Map();
  for (const r of rows) {
    const key = r.hex + ':' + r.size;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(r);
  }
  const groups = [];
  let wasted = 0;
  let copies = 0;
  for (const list of by.values()) {
    if (list.length < 2) continue;
    groups.push({ hex: list[0].hex, size: list[0].size, rows: list });
    wasted += list[0].size * (list.length - 1);
    copies += list.length - 1;
  }
  groups.sort((a, b) => b.size * (b.rows.length - 1) - a.size * (a.rows.length - 1));
  return { groups, wasted, copies, total: rows.length, unique: rows.length - copies };
}

export function duplicateReport(g) {
  const lines = [
    'Files looked at: ' + g.total,
    'Files that are copies of another file here: ' + g.copies,
    'Space those copies take: ' + fmtKB(g.wasted),
    '',
  ];
  if (!g.groups.length) {
    lines.push('No two files here are the same.');
    return lines.join('\n') + '\n';
  }
  g.groups.forEach((grp, i) => {
    lines.push('Set ' + (i + 1) + ': ' + grp.rows.length + ' copies of one file, ' + fmtKB(grp.size) + ' each');
    grp.rows.forEach((r, j) => lines.push('  ' + r.name + (j === 0 ? '   (first one, kept)' : '')));
    lines.push('  fingerprint: ' + grp.hex);
    lines.push('');
  });
  return lines.join('\n') + '\n';
}

export function splitBytes(bytes, { partSize = 5 * 1024 * 1024 } = {}) {
  const size = Math.max(1024, Math.floor(Number(partSize) || 5 * 1024 * 1024));
  const parts = [];
  let index = 1;
  for (let off = 0; off < bytes.length; off += size) {
    parts.push({ index: index++, bytes: bytes.subarray(off, Math.min(bytes.length, off + size)) });
  }
  if (!parts.length) parts.push({ index: 1, bytes: bytes.subarray(0, 0) });
  return parts;
}

export function joinBytes(parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

export function partOrder(names) {
  const num = (n) => {
    const m = String(n).match(/(\d+)(?!.*\d)/);
    return m ? parseInt(m[1], 10) : 0;
  };
  return [...names].sort((a, b) => num(a) - num(b));
}

/* ---------- video (B27) ---------- */
let MB_LIB = null;
async function mbLib() {
  if (!MB_LIB) MB_LIB = await import('../vendor/mediabunny.min.mjs');
  return MB_LIB;
}

export async function videoMeta(file) {
  const M = await mbLib();
  const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
  try {
    const duration = await input.computeDuration();
    const tracks = await input.getTracks();
    const v = tracks.find((t) => t.type === 'video');
    const a = tracks.find((t) => t.type === 'audio');
    return {
      duration,
      width: v ? await v.getDisplayWidth() : 0,
      height: v ? await v.getDisplayHeight() : 0,
      hasVideo: !!v,
      hasAudio: !!a,
    };
  } finally { try { await input.dispose(); } catch (e) {} }
}

export async function bytesDuration(bytes, type) {
  const M = await mbLib();
  const blob = new Blob([bytes], { type: type || 'video/mp4' });
  const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
  try { return await input.computeDuration(); } finally { try { await input.dispose(); } catch (e) {} }
}

export async function trimVideo(file, { start = 0, end = null, exact = false, onProgress = null } = {}) {
  const M = await mbLib();
  const info = await videoMeta(file);
  const s = Math.max(0, Math.min(start, Math.max(0, info.duration - 0.05)));
  const e = end == null || !isFinite(end) ? info.duration : Math.min(end, info.duration);
  if (!(e > s + 0.02)) throw new Error('The end has to come after the start.');
  const webm = /\.webm$/i.test(file.name || '') || /webm/i.test(file.type || '');
  const format = webm ? new M.WebMOutputFormat() : new M.Mp4OutputFormat();
  const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
  const output = new M.Output({ format, target: new M.BufferTarget() });
  try {
    const conv = await M.Conversion.init({
      input, output, trim: { start: s, end: e },
      ...(exact ? { video: { forceTranscode: true } } : { copy: { trim: 'expand' } }),
    });
    if (!conv.isValid) {
      const why = (conv.discardedTracks || []).map((d) => d.reason).filter(Boolean).join(', ');
      throw new Error('This video cannot be cut as it is' + (why ? ' (' + why + ')' : '') + '.');
    }
    if (onProgress) conv.onProgress = (p) => onProgress(Math.max(0, Math.min(1, p)));
    await conv.execute();
    const bytes = new Uint8Array(output.target.buffer);
    if (!bytes.length) throw new Error('Nothing came out of the cut. Try a different range.');
    const type = webm ? 'video/webm' : 'video/mp4';
    let made = e - s;
    try { made = await bytesDuration(bytes, type); } catch (err) {}
    return { bytes, type, start: s, end: e, total: info.duration, made, copied: !exact };
  } finally { try { await input.dispose(); } catch (e) {} }
}

export async function changeVideoSpeed(file, { rate = 2, sound = 'keep', onProgress = null } = {}) {
  const M = await mbLib();
  const info = await videoMeta(file);
  const r = Number(rate);
  if (!(r >= 0.25 && r <= 4)) throw new Error('Pick a speed between 0.25x and 4x.');
  let webm = /\.webm$/i.test(file.name || '') || /webm/i.test(file.type || '');
  let switched = false;
  if (sound !== 'drop' && !webm) {
    let aacOk = false;
    try {
      const probe = await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
      aacOk = !!(probe && probe.supported);
    } catch (e) { aacOk = false; }
    if (!aacOk) { webm = true; switched = true; }
  }
  const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
  const output = new M.Output({ format: webm ? new M.WebMOutputFormat() : new M.Mp4OutputFormat(), target: new M.BufferTarget() });
  const video = {
    forceTranscode: true,
    process: (sample) => {
      sample.setTimestamp(sample.timestamp / r);
      sample.setDuration(sample.duration / r);
      return sample;
    },
  };
  let audio;
  if (sound === 'drop') audio = { discard: true };
  else {
    audio = {
      forceTranscode: true,
      codec: webm ? 'opus' : 'aac',
      process: (sample) => {
        const frames = sample.numberOfFrames;
        const channels = sample.numberOfChannels;
        const sr = sample.sampleRate;
        const outFrames = Math.max(1, Math.round(frames / r));
        const inter = new Float32Array(outFrames * channels);
        const one = new Float32Array(frames);
        for (let c = 0; c < channels; c++) {
          sample.copyTo(one, { planeIndex: c, format: 'f32-planar' });
          for (let i = 0; i < outFrames; i++) {
            const pos = i * r;
            const i0 = Math.min(frames - 1, Math.floor(pos));
            const i1 = Math.min(frames - 1, i0 + 1);
            const frac = pos - i0;
            inter[i * channels + c] = one[i0] * (1 - frac) + one[i1] * frac;
          }
        }
        return new M.AudioSample({ data: inter, format: 'f32', numberOfChannels: channels, sampleRate: sr, timestamp: sample.timestamp / r });
      },
    };
  }
  try {
    const conv = await M.Conversion.init({ input, output, video, audio, showWarnings: false });
    if (!conv.isValid) {
      const why = (conv.discardedTracks || []).map((d) => d.reason).filter(Boolean).join(', ');
      throw new Error('This video cannot be re-timed as it is' + (why ? ' (' + why + ')' : '') + '.');
    }
    if (onProgress) conv.onProgress = (p) => onProgress(Math.max(0, Math.min(1, p)));
    await conv.execute();
    const bytes = new Uint8Array(output.target.buffer);
    if (!bytes.length) throw new Error('Nothing came out. Try a different speed.');
    const type = webm ? 'video/webm' : 'video/mp4';
    let made = null;
    try { made = await videoMeta(new Blob([bytes], { type })); } catch (e) {}
    return { bytes, type, made, before: info, rate: r, sound, switched };
  } finally { try { await input.dispose(); } catch (e) {} }
}

export async function transformVideo(file, { rotate = 0, flip = false, crop = null, width = null, height = null, quality = null, bake = false, onProgress = null } = {}) {
  const M = await mbLib();
  const info = await videoMeta(file);
  const webm = /\.webm$/i.test(file.name || '') || /webm/i.test(file.type || '');
  const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
  const output = new M.Output({ format: webm ? new M.WebMOutputFormat() : new M.Mp4OutputFormat(), target: new M.BufferTarget() });
  const video = {};
  if (rotate) video.rotate = rotate;
  if (flip) video.flip = true;
  if (crop) video.crop = crop;
  if (width) video.width = Math.round(width);
  if (height) video.height = Math.round(height);
  if (width || height) video.fit = 'contain';
  if (quality) video.quality = new M.Quality(quality);
  if (bake) video.allowTransformationMetadata = false;
  if (bake || crop || width || height || quality) video.forceTranscode = true;
  try {
    const conv = await M.Conversion.init({ input, output, video, audio: {}, showWarnings: false });
    if (!conv.isValid) {
      const why = (conv.discardedTracks || []).map((d) => d.reason).filter(Boolean).join(', ');
      throw new Error('This video cannot be changed as it is' + (why ? ' (' + why + ')' : '') + '.');
    }
    if (onProgress) conv.onProgress = (p) => onProgress(Math.max(0, Math.min(1, p)));
    await conv.execute();
    const bytes = new Uint8Array(output.target.buffer);
    if (!bytes.length) throw new Error('Nothing came out. Try different settings.');
    const type = webm ? 'video/webm' : 'video/mp4';
    let made = null;
    try { made = await videoMeta(new Blob([bytes], { type })); } catch (e) {}
    return { bytes, type, made, before: info };
  } finally { try { await input.dispose(); } catch (e) {} }
}

export async function joinVideos(files, { onProgress = null } = {}) {
  const M = await mbLib();
  const parts = [];
  for (const f of files) {
    const input = new M.Input({ source: new M.BlobSource(f), formats: M.ALL_FORMATS });
    const tracks = await input.getTracks();
    const v = tracks.find((t) => t.type === 'video');
    if (!v) throw new Error('One of the files has no picture in it: ' + f.name);
    parts.push({ input, v, a: tracks.find((t) => t.type === 'audio'), duration: await input.computeDuration() });
  }
  const codec = parts[0].v.codec;
  if (parts.some((p) => p.v.codec !== codec)) throw new Error('All the videos have to use the same picture format. Convert the odd one out first.');
  const withAudio = parts.every((p) => p.a);
  const aCodec = withAudio ? parts[0].a.codec : null;
  if (withAudio && parts.some((p) => p.a.codec !== aCodec)) throw new Error('All the videos have to use the same sound format. Convert the odd one out first.');
  const output = new M.Output({ format: new M.Mp4OutputFormat(), target: new M.BufferTarget() });
  const vs = new M.EncodedVideoPacketSource(codec);
  output.addVideoTrack(vs, { decoderConfig: await parts[0].v.getDecoderConfig() });
  let as = null;
  if (withAudio) {
    as = new M.EncodedAudioPacketSource(aCodec);
    output.addAudioTrack(as, { decoderConfig: await parts[0].a.getDecoderConfig() });
  }
  try {
    await output.start();
    let offset = 0, done = 0;
    const total = parts.reduce((n, p) => n + p.duration, 0);
    for (const part of parts) {
      const vsink = new M.EncodedPacketSink(part.v);
      const first = await vsink.getFirstPacket();
      const base = first ? first.timestamp : 0;
      let lastV = offset;
      for await (const pkt of vsink.packets()) {
        const ts = Math.max(offset, pkt.timestamp - base + offset);
        await vs.add(pkt.clone({ timestamp: ts }));
        lastV = Math.max(lastV, ts + (pkt.duration || 0));
        if (onProgress) { done += pkt.duration || 0; onProgress(Math.min(0.98, done / Math.max(total, 0.01))); }
      }
      if (as) {
        for await (const pkt of new M.EncodedPacketSink(part.a).packets()) {
          await as.add(pkt.clone({ timestamp: Math.max(offset, pkt.timestamp - base + offset) }));
        }
      }
      offset = lastV + 0.001;
    }
    await output.finalize();
    const bytes = new Uint8Array(output.target.buffer);
    if (!bytes.length) throw new Error('Nothing came out of the join.');
    let made = null;
    try { made = await videoMeta(new Blob([bytes], { type: 'video/mp4' })); } catch (e) {}
    return { bytes, type: 'video/mp4', made, total };
  } finally { for (const p of parts) { try { await p.input.dispose(); } catch (e) {} } }
}

/* ---------- sound stretching (B29) ---------- */
function hann(n) { const w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); return w; }

function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inverse ? 2 : -2) * Math.PI / len;
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
        const ur = re[i + k], ui = im[i + k];
        const xr = re[i + k + half], xi = im[i + k + half];
        const vr = xr * wr - xi * wi, vi = xr * wi + xi * wr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + half] = ur - vr; im[i + k + half] = ui - vi;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

function princarg(x) { return x - 2 * Math.PI * Math.round(x / (2 * Math.PI)); }

function stretchChannels(chans, factor, sampleRate) {
  const N = 1024, Ha = 256;
  const Hs = Math.max(1, Math.round(Ha * factor));
  const inLen = chans[0].length;
  const outLen = Math.ceil(inLen * factor) + N;
  const win = hann(N);
  const out = chans.map(() => new Float32Array(outLen));
  const wsum = new Float32Array(outLen);
  for (let c = 0; c < chans.length; c++) {
    const ch = chans[c];
    const prev = new Float64Array(N), acc = new Float64Array(N);
    const re = new Float64Array(N), im = new Float64Array(N);
    let inPos = 0, outPos = 0, first = true;
    while (inPos + N <= inLen && outPos + N <= outLen) {
      for (let i = 0; i < N; i++) { re[i] = ch[inPos + i] * win[i]; im[i] = 0; }
      fft(re, im, false);
      for (let k = 0; k <= N / 2; k++) {
        const mag = Math.hypot(re[k], im[k]);
        const ph = Math.atan2(im[k], re[k]);
        if (first) acc[k] = ph;
        else {
          const expected = 2 * Math.PI * k * Ha / N;
          const delta = princarg(ph - prev[k] - expected);
          acc[k] += (expected + delta) * (Hs / Ha);
        }
        prev[k] = ph;
        const cr = Math.cos(acc[k]) * mag, ci = Math.sin(acc[k]) * mag;
        re[k] = cr; im[k] = ci;
        if (k > 0 && k < N / 2) { re[N - k] = cr; im[N - k] = -ci; }
      }
      fft(re, im, true);
      for (let i = 0; i < N; i++) {
        out[c][outPos + i] += re[i] * win[i];
        if (c === 0) wsum[outPos + i] += win[i] * win[i];
      }
      first = false;
      inPos += Ha; outPos += Hs;
    }
  }
  for (let c = 0; c < out.length; c++) {
    const dst = out[c];
    for (let i = 0; i < outLen; i++) if (wsum[i] > 1e-6) dst[i] /= wsum[i];
  }
  return out;
}

function resampleLinear(ch, ratio) {
  const len = Math.max(1, Math.floor(ch.length / ratio));
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const x = i * ratio, i0 = Math.floor(x), f = x - i0;
    out[i] = (ch[i0] || 0) * (1 - f) + (ch[Math.min(i0 + 1, ch.length - 1)] || 0) * f;
  }
  return out;
}

function bufferFrom(chans, sampleRate) {
  const buf = new AudioBuffer({ length: chans[0].length, numberOfChannels: chans.length, sampleRate });
  for (let c = 0; c < chans.length; c++) buf.copyToChannel(chans[c], c);
  return buf;
}

function channelList(audioBuffer) {
  const list = [];
  for (let c = 0; c < audioBuffer.numberOfChannels; c++) list.push(audioBuffer.getChannelData(c));
  return list;
}

function fitLength(chans, want) {
  return chans.map((ch) => {
    if (ch.length === want) return ch;
    const out = new Float32Array(want);
    out.set(ch.subarray(0, Math.min(ch.length, want)));
    return out;
  });
}

export function shiftPitch(audioBuffer, semitones) {
  const ratio = Math.pow(2, semitones / 12);
  if (Math.abs(semitones) < 0.01) return audioBuffer;
  const moved = channelList(audioBuffer).map((ch) => resampleLinear(ch, ratio));
  const back = fitLength(stretchChannels(moved, ratio, audioBuffer.sampleRate), audioBuffer.length);
  return bufferFrom(back, audioBuffer.sampleRate);
}

export function changeTempo(audioBuffer, factor) {
  if (!(factor > 0.05)) throw new Error('The speed has to be a positive number.');
  if (Math.abs(factor - 1) < 0.01) return audioBuffer;
  const want = Math.max(1, Math.round(audioBuffer.length / factor));
  const stretched = fitLength(stretchChannels(channelList(audioBuffer), 1 / factor, audioBuffer.sampleRate), want);
  return bufferFrom(stretched, audioBuffer.sampleRate);
}

export async function videoSound(file) {
  const buf = await decodeAudioFile(file);
  return { bytes: audioToWav(buf), seconds: buf.duration, rate: buf.sampleRate, channels: buf.numberOfChannels };
}

/* ---------- B30: svg, ssh keys, pdf to html, pdf notes ---------- */
let SVGO_LIB = null;
async function svgoLib() { if (!SVGO_LIB) SVGO_LIB = await import('../vendor/svgo.browser.js'); return SVGO_LIB; }

let mammothMod = null;
async function mammothLib() {
  if (!mammothMod) {
    await import('../vendor/mammoth.browser.js');
    mammothMod = globalThis.mammoth;
  }
  if (!mammothMod) throw new Error('The Word reader did not load. Reload the page and try again.');
  return mammothMod;
}

const DOCX_STYLE = 'body{font-family:Georgia,"Times New Roman",serif;max-width:44rem;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#1c1c1c}' +
  'h1,h2,h3,h4{font-family:system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.25;margin:1.6rem 0 .5rem}' +
  'h1{font-size:1.7rem}h2{font-size:1.35rem}h3{font-size:1.15rem}' +
  'p{margin:.6rem 0}ul,ol{margin:.6rem 0 .6rem 1.4rem}' +
  'table{border-collapse:collapse;width:100%;margin:1rem 0}td,th{border:1px solid #bbb;padding:.35rem .5rem;text-align:left;vertical-align:top}' +
  'img{max-width:100%;height:auto}blockquote{border-left:3px solid #087f70;margin:1rem 0;padding:.2rem 0 .2rem 1rem;color:#444}' +
  '.title{font-size:1.9rem;margin-bottom:.2rem}.subtitle{color:#555;margin-top:0}' +
  '@media print{body{max-width:none;margin:0;padding:0}}';

export async function docxToHtml(file, { title = 'Word document' } = {}) {
  const m = await mammothLib();
  const arrayBuffer = await file.arrayBuffer();
  let res;
  try {
    res = await m.convertToHtml({ arrayBuffer }, {
      includeDefaultStyleMap: true,
      styleMap: [
        "p[style-name='Title'] => h1.title:fresh",
        "p[style-name='Subtitle'] => p.subtitle:fresh",
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
        "p[style-name='Quote'] => blockquote:fresh",
      ],
    });
  } catch (e) {
    throw new Error('That file could not be read as a Word document. Save it as .docx and try again.');
  }
  const body = String((res && res.value) || '').trim();
  if (!body) throw new Error('There was no text in that document.');
  const text = body
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|li|tr|blockquote|div)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n').trim();
  const safeTitle = String(title).replace(/[<>&]/g, ' ');
  const html = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%2016%2016%22%3E%3Crect%20width=%2216%22%20height=%2216%22%20rx=%223%22%20fill=%22%23087f70%22/%3E%3C/svg%3E">\n<title>' +
    safeTitle + '</title>\n<style>' + DOCX_STYLE + '</style>\n</head>\n<body>\n' + body + '\n</body>\n</html>\n';
  const warnings = ((res && res.messages) || []).filter((x) => x && (x.type === 'error' || x.type === 'warning')).map((x) => String(x.message)).slice(0, 4);
  return {
    html, text,
    words: text.split(/\s+/).filter(Boolean).length,
    headings: (body.match(/<h[1-6][\s>]/gi) || []).length,
    images: (body.match(/<img[\s>]/gi) || []).length,
    tables: (body.match(/<table[\s>]/gi) || []).length,
    lists: (body.match(/<[uo]l[\s>]/gi) || []).length,
    warnings,
  };
}

let cryptLibMod = null;
async function cryptLib() {
  if (!cryptLibMod) cryptLibMod = await import('../vendor/pdf-lib-crypt.esm.min.js');
  return cryptLibMod;
}

export async function pdfPageSizes(bytes) {
  await ensurePdf();
  const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPages().map((pg) => {
    const { width, height } = pg.getSize();
    const rotation = ((pg.getRotation().angle % 360) + 360) % 360;
    return { width, height, rotation };
  });
}

function pdfPoint(x, y, size, rot) {
  const W = size.width, H = size.height;
  if (rot === 90) return { px: y, py: x };
  if (rot === 180) return { px: W - x, py: y };
  if (rot === 270) return { px: W - y, py: H - x };
  return { px: x, py: H - y };
}

export async function editPdf(mainBytes, extraBytes, plan = {}) {
  await ensurePdf();
  const main = await L.PDFDocument.load(mainBytes, { ignoreEncryption: true });
  const extra = extraBytes ? await L.PDFDocument.load(extraBytes, { ignoreEncryption: true }) : null;
  const slots = (plan.slots || []).filter((s) => s && (s.src === 'extra' ? extra : main));
  const use = slots.length ? slots : main.getPageIndices().map((i) => ({ src: 'main', index: i, rotate: 0 }));
  const out = await L.PDFDocument.create();
  const sizes = [];
  for (const s of use) {
    const from = s.src === 'extra' ? extra : main;
    const [pg] = await out.copyPages(from, [s.index]);
    out.addPage(pg);
    const cur = ((pg.getRotation().angle % 360) + 360) % 360;
    const rot = ((cur + (s.rotate || 0)) % 360 + 360) % 360;
    if (rot !== cur) pg.setRotation(L.degrees(rot));
    const { width, height } = pg.getSize();
    sizes.push({ width, height, rotation: rot });
  }
  const pages = out.getPages();
  const font = await out.embedFont(L.StandardFonts.Helvetica);
  const colour = (hex) => { const c = hexToRgb(hex || '#c0392b'); return L.rgb(c.r / 255, c.g / 255, c.b / 255); };
  for (const t of plan.texts || []) {
    const pg = pages[t.slot]; const size = sizes[t.slot];
    if (!pg || !size) continue;
    const text = String(t.text || '').slice(0, 400);
    if (!text.trim()) continue;
    const { px, py } = pdfPoint(t.x, t.y, size, size.rotation);
    const opts = { x: px, y: py, size: Math.max(6, Math.min(96, Number(t.size) || 14)), font, color: colour(t.colour) };
    if (size.rotation) opts.rotate = L.degrees(size.rotation);
    pg.drawText(text, opts);
  }
  for (const m of plan.marks || []) {
    const pg = pages[m.slot]; const size = sizes[m.slot];
    if (!pg || !size) continue;
    const pts = (m.points || []).map((pt) => pdfPoint(pt[0], pt[1], size, size.rotation));
    for (let i = 1; i < pts.length; i++) {
      pg.drawLine({
        start: { x: pts[i - 1].px, y: pts[i - 1].py }, end: { x: pts[i].px, y: pts[i].py },
        thickness: Math.max(0.5, Math.min(24, Number(m.width) || 2)), color: colour(m.colour), lineCap: L.LineCapStyle.Round,
      });
    }
  }
  for (const im of plan.images || []) {
    const pg = pages[im.slot]; const size = sizes[im.slot];
    if (!pg || !size) continue;
    const b = im.bytes;
    const png = b && b[0] === 0x89 && b[1] === 0x50;
    const img = png ? await out.embedPng(b) : await out.embedJpg(b);
    const w = Math.max(12, Number(im.w) || 120);
    const h = (img.height / img.width) * w;
    const anchor = pdfPoint(im.x, im.y + h, size, size.rotation);
    const opts = { x: anchor.px, y: anchor.py, width: w, height: h };
    if (size.rotation) opts.rotate = L.degrees(size.rotation);
    pg.drawImage(img, opts);
  }
  const bytes = await out.save();
  return { bytes, pages: out.getPageCount() };
}

export async function lockPdf(bytes, opts = {}) {
  const mode = opts.mode || 'lock';
  const { PDFDocument } = await cryptLib();
  if (mode === 'unlock') {
    let doc = null;
    try { doc = await PDFDocument.load(bytes); }
    catch (e) {
      const pass = String(opts.oldPassword || '');
      try { doc = await PDFDocument.load(bytes, { password: pass }); }
      catch (e2) {
        if (pass) throw new Error('That password did not open this PDF. Check it and try again.');
        throw new Error('This PDF needs its password before I can open it. Type it and try again.');
      }
    }
    const outBytes = await doc.save();
    return { bytes: outBytes, mode: 'unlock', pages: doc.getPageCount() };
  }
  let doc = null;
  try { doc = await PDFDocument.load(bytes); }
  catch (e) { throw new Error('This PDF is already locked. Use "take a password off" with its password first.'); }
  let user = '';
  let owner = '';
  const permissions = {};
  if (mode === 'restrict') {
    permissions.printing = opts.allowPrinting ? 'highResolution' : false;
    permissions.copying = !!opts.allowCopying;
    permissions.modifying = false;
    permissions.annotating = false;
    permissions.fillingForms = true;
    permissions.contentAccessibility = true;
    permissions.documentAssembly = false;
    const r = crypto.getRandomValues(new Uint8Array(24));
    owner = b64(r).replace(/[^A-Za-z0-9]/g, '');
  } else {
    user = String(opts.openPassword || '');
    if (!user) throw new Error('Type the password you want to put on this PDF.');
    if (user.length < 4) throw new Error('Use at least 4 characters, so it is worth having.');
    owner = user + '-owner-' + user.length;
    permissions.printing = 'highResolution';
    permissions.copying = true;
    permissions.modifying = true;
    permissions.annotating = true;
    permissions.fillingForms = true;
    permissions.contentAccessibility = true;
    permissions.documentAssembly = true;
  }
  doc.encrypt({ userPassword: user, ownerPassword: owner, permissions });
  const outBytes = await doc.save();
  return { bytes: outBytes, mode, pages: doc.getPageCount() };
}

export async function optimiseSvg(text) {
  const m = await svgoLib();
  const opts = { multipass: true, floatPrecision: 2 };
  let res = null;
  try { res = m.optimize(text, opts); }
  catch (e) {
    const tidy = text.replace(/<metadata[\s\S]*?<\/metadata>/gi, '').replace(/<rdf:RDF[\s\S]*?<\/rdf:RDF>/gi, '');
    try { res = m.optimize(tidy, opts); }
    catch (e2) { throw new Error('This SVG cannot be read (' + String(e2.message || e2).slice(0, 90) + '). Open it in a vector editor and save it again.'); }
  }
  if (!res || !res.data) throw new Error('This does not look like SVG I can read.');
  return { data: res.data, before: text.length, after: res.data.length };
}

let ED_LIB = null;
async function edLib() {
  if (!ED_LIB) {
    ED_LIB = await import('../vendor/ed25519.js');
    if (ED_LIB.hashes) ED_LIB.hashes.sha512 = async (msg) => new Uint8Array(await crypto.subtle.digest('SHA-512', msg));
  }
  return ED_LIB;
}

const u32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; };
function sshString(v) {
  const s = v instanceof Uint8Array ? v : new TextEncoder().encode(String(v));
  const out = new Uint8Array(4 + s.length);
  out.set(u32(s.length), 0); out.set(s, 4);
  return out;
}
function sshJoin(list) {
  const n = list.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const b of list) { out.set(b, o); o += b.length; }
  return out;
}
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
function wrapB64(text, width = 70) {
  const lines = [];
  for (let i = 0; i < text.length; i += width) lines.push(text.slice(i, i + width));
  return lines.join('\n');
}
function sshPrivateFile(sections, pubBlob, comment) {
  const check = crypto.getRandomValues(new Uint8Array(4));
  let body = sshJoin([check, check, ...sections, sshString(comment)]);
  const pad = (8 - (body.length % 8)) % 8;
  if (pad) {
    const p = new Uint8Array(pad);
    for (let i = 0; i < pad; i++) p[i] = i + 1;
    body = sshJoin([body, p]);
  }
  const magic = new TextEncoder().encode('openssh-key-v1\0');
  const file = sshJoin([magic, sshString('none'), sshString('none'), sshString(''), u32(1), sshString(pubBlob), sshString(body)]);
  const b = b64(file);
  return '-----BEGIN OPENSSH PRIVATE KEY-----\n' + wrapB64(b) + '\n-----END OPENSSH PRIVATE KEY-----\n';
}

export async function ed25519Keys(comment = '') {
  const ed = await edLib();
  const pair = ed.keygenAsync ? await ed.keygenAsync() : ed.keygen();
  const priv = pair.secretKey, pub = pair.publicKey;
  const pubBlob = sshJoin([sshString('ssh-ed25519'), sshString(pub)]);
  const sections = [sshString('ssh-ed25519'), sshString(pub), sshString(sshJoin([priv, pub]))];
  const privFile = sshPrivateFile(sections, pubBlob, comment);
  return { publicKey: 'ssh-ed25519 ' + b64(pubBlob) + (comment ? ' ' + comment : ''), privateKey: privFile, type: 'ed25519' };
}

function derLen(n) {
  if (n < 0x80) return new Uint8Array([n]);
  const bytes = [];
  let v = n;
  while (v > 0) { bytes.unshift(v & 0xff); v >>= 8; }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}
function derInt(bytes) {
  let i = 0;
  while (i < bytes.length - 1 && bytes[i] === 0) i++;
  let v = bytes.slice(i);
  if (v[0] & 0x80) v = sshJoin([new Uint8Array([0]), v]);
  return sshJoin([new Uint8Array([0x02]), derLen(v.length), v]);
}
function derSeq(list) {
  const body = joinBytes(list);
  return sshJoin([new Uint8Array([0x30]), derLen(body.length), body]);
}
function mpint(bytes) {
  let b = bytes;
  let i = 0;
  while (i < b.length - 1 && b[i] === 0) i++;
  b = b.slice(i);
  if (b[0] & 0x80) b = sshJoin([new Uint8Array([0]), b]);
  return sshString(b);
}

function fromB64Url(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export async function rsaKeys(bits = 2048, comment = '') {
  const kp = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const n = fromB64Url(jwk.n), e = fromB64Url(jwk.e), d = fromB64Url(jwk.d);
  const p = fromB64Url(jwk.p), q = fromB64Url(jwk.q), dp = fromB64Url(jwk.dp), dq = fromB64Url(jwk.dq), qi = fromB64Url(jwk.qi);
  const pubBlob = sshJoin([sshString('ssh-rsa'), mpint(e), mpint(n)]);
  const sections = [sshString('ssh-rsa'), mpint(n), mpint(e), mpint(d), mpint(qi), mpint(p), mpint(q)];
  const privFile = sshPrivateFile(sections, pubBlob, comment);
  return { publicKey: 'ssh-rsa ' + b64(pubBlob) + (comment ? ' ' + comment : ''), privateKey: privFile, type: 'rsa-' + bits };
}

function escHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

export async function pdfToHtml(bytes) {
  await ensurePdf();
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const pages = [];
  for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    let html = '', line = '';
    for (const it of content.items) {
      if (it.str) line += it.str;
      if (it.hasEOL) { if (line.trim()) html += '<p>' + escHtml(line.trim()) + '</p>\n'; line = ''; }
    }
    if (line.trim()) html += '<p>' + escHtml(line.trim()) + '</p>\n';
    pages.push('<h2>Page ' + n + '</h2>\n' + (html || '<p class="empty">No words found on this page.</p>'));
  }
  await doc.destroy();
  const head = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>From a PDF</title>'
    + '<style>body{font:16px/1.6 system-ui,sans-serif;max-width:42rem;margin:2rem auto;padding:0 1rem;color:#1c2024}'
    + 'h1{font-size:1.5rem}h2{font-size:.8rem;text-transform:uppercase;letter-spacing:1px;color:#73838a;margin-top:2rem}'
    + '.empty{color:#73838a}</style></head><body>\n<h1>Text from the PDF</h1>\n';
  return { html: head + pages.join('\n') + '\n</body></html>\n', pages: doc.numPages };
}

export async function annotatePdf(bytes, { text = '', size = 18, colour = '#111111', page = 1, where = 'top-left' } = {}) {
  await ensurePdf();
  const clean = String(text || '').trim();
  if (!clean) throw new Error('Type the note you want to add.');
  const doc = await L.PDFDocument.load(bytes);
  const pages = doc.getPages();
  const idx = Math.min(Math.max(1, page), pages.length) - 1;
  const pg = pages[idx];
  const { width, height } = pg.getSize();
  const fs = Math.max(6, Math.min(72, Number(size) || 18));
  const lines = clean.split('\n').slice(0, 20);
  const rgb = [parseInt(colour.slice(1, 3), 16) / 255, parseInt(colour.slice(3, 5), 16) / 255, parseInt(colour.slice(5, 7), 16) / 255];
  const margin = 36;
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  const blockH = lines.length * fs * 1.25;
  const top = where.startsWith('top');
  const right = where.endsWith('right');
  let y = top ? height - margin - fs : margin + blockH - fs;
  for (const line of lines) {
    const w = font.widthOfTextAtSize(line, fs);
    const x = right ? Math.max(margin, width - margin - w) : margin;
    pg.drawText(line, { x, y, size: fs, font, color: L.rgb(rgb[0], rgb[1], rgb[2]) });
    y -= fs * 1.25;
  }
  const out = await doc.save();
  return { bytes: out, pages: pages.length, onPage: idx + 1 };
}

