import { tools, cats, toolBySlug } from './registry.js';
import { presets, pdfPresets } from './presets.js';
import * as E from './engine.js';

const UI = {
  en: { tagline: 'Free browser tools. Files never leave your device.', allTools: 'All tools', pick: 'Choose files', drop: 'Drop files here', or: 'or drag them in',
    run: 'Run', running: 'Working…', results: 'Results', download: 'Download', downloadAll: 'Download all as ZIP', remove: 'Remove', clear: 'Clear',
    noFiles: 'Add a file first.', addFirst: 'Add your files above to start.', privacy: 'Files are processed in this browser. Nothing is uploaded.',
    notice: 'Official notice', openNotice: 'Open notice', verified: 'Checked', back: 'Back to FormReady', crop: 'Drag a box on the photo to choose the crop.',
    cropNone: 'No crop selected yet - the whole photo will be used.', size: 'Size', warn: 'Note', how: 'How it works',
    redactHint: 'Drag a box over what you want to hide.', findTool: 'Find a tool', noToolMatch: 'No tool matches that. Try another word.' },
  bn: { tagline: 'ফ্রি ব্রাউজার টুল। ফাইল ডিভাইস ছাড়ে না।', allTools: 'সব টুল', pick: 'ফাইল বাছুন', drop: 'এখানে ফাইল ছাড়ুন', or: 'বা টেনে এনে ছাড়ুন',
    run: 'চালান', running: 'কাজ চলছে…', results: 'ফলাফল', download: 'ডাউনলোড', downloadAll: 'সব ZIP-এ ডাউনলোড', remove: 'সরান', clear: 'সব সরান',
    noFiles: 'আগে একটা ফাইল দিন।', addFirst: 'শুরু করতে উপরে ফাইল দিন।', privacy: 'ফাইল এই ব্রাউজারেই প্রসেস হয়। কিছুই আপলোড হয় না।',
    notice: 'সরকারি বিজ্ঞপ্তি', openNotice: 'বিজ্ঞপ্তি খুলুন', verified: 'যাচাই', back: 'FormReady-তে ফিরুন', crop: 'ছবির উপর বক্স টেনে ক্রপ বাছুন।',
    cropNone: 'কোনো ক্রপ বাছা হয়নি - পুরো ছবি নেওয়া হবে।', size: 'সাইজ', warn: 'খেয়াল রাখুন', how: 'কীভাবে কাজ করে',
    redactHint: 'যেটা ঢাকতে চান তার উপর বক্স টানুন।', findTool: 'টুল খুঁজুন', noToolMatch: 'এই শব্দে কোনো টুল মেলেনি। অন্য শব্দ লিখুন।' },
  hi: { tagline: 'फ्री ब्राउज़र टूल। फ़ाइल डिवाइस से बाहर नहीं जाती।', allTools: 'सारे टूल', pick: 'फ़ाइल चुनें', drop: 'यहाँ फ़ाइल छोड़ें', or: 'या खींचकर छोड़ें',
    run: 'चलाएँ', running: 'काम चल रहा है…', results: 'नतीजे', download: 'डाउनलोड', downloadAll: 'सब ZIP में डाउनलोड', remove: 'हटाएँ', clear: 'सब हटाएँ',
    noFiles: 'पहले फ़ाइल दें।', addFirst: 'शुरू करने के लिए ऊपर फ़ाइल दें।', privacy: 'फ़ाइल इसी ब्राउज़र में बनती है। कुछ अपलोड नहीं होता।',
    notice: 'सरकारी सूचना', openNotice: 'सूचना खोलें', verified: 'जाँचा', back: 'FormReady पर वापस', crop: 'तस्वीर पर बॉक्स खींचकर क्रॉप चुनें।',
    cropNone: 'कोई क्रॉप नहीं चुना - पूरी तस्वीर लगेगी।', size: 'साइज़', warn: 'ध्यान दें', how: 'यह कैसे काम करता है',
    redactHint: 'जो छिपाना है उस पर बॉक्स खींचें।', findTool: 'टूल खोजें', noToolMatch: 'इस शब्द से कोई टूल नहीं मिला। दूसरा शब्द लिखें।' },
};
let lang = new URLSearchParams(location.search).get('lang') || localStorage.getItem('fr-lang') || 'en';
if (['en', 'bn', 'hi'].includes(new URLSearchParams(location.search).get('lang'))) localStorage.setItem('fr-lang', new URLSearchParams(location.search).get('lang'));
const t = (k) => (UI[lang] && UI[lang][k]) || UI.en[k];
document.documentElement.lang = lang;

const state = { files: [], slots: {}, cropRect: null, results: [], tool: null, busy: false, kept: {} };
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const localName = (tool) => (lang === 'bn' && tool.nameBn) || (lang === 'hi' && tool.nameHi) || tool.name;
const localDesc = (tool) => (lang === 'bn' && tool.descBn) || (lang === 'hi' && tool.descHi) || tool.desc;

function currentSlug() {
  const q = new URLSearchParams(location.search).get('tool');
  if (q) return q;
  const m = location.pathname.match(/([a-z0-9-]+)\.html$/);
  if (m && m[1] !== 'index' && m[1] !== 'selftest') return m[1];
  return window.__TOOL_SLUG__ || '';
}

function sidebar() {
  const nav = $('#nav'); nav.innerHTML = '';
  let tg = document.getElementById('navtoggle');
  if (!tg) {
    tg = el('button', null, t('allTools') + ' \u25be');
    tg.id = 'navtoggle';
    tg.setAttribute('aria-expanded', 'false');
    tg.onclick = () => {
      const open = nav.classList.toggle('open');
      tg.setAttribute('aria-expanded', String(open));
    };
    nav.parentNode.insertBefore(tg, nav);
  }
  const box = el('div', 'searchwrap');
  const search = el('input');
  search.type = 'search'; search.id = 'navsearch'; search.placeholder = t('findTool');
  search.setAttribute('aria-label', t('findTool'));
  box.append(search);
  nav.append(box);
  const all = el('a', 'navlink' + (currentSlug() ? '' : ' active'), t('allTools'));
  all.href = 'index.html';
  nav.append(all);
  for (const c of cats) {
    nav.append(el('div', 'navcat', (lang === 'bn' && c.nameBn) || (lang === 'hi' && c.nameHi) || c.name));
    for (const tool of tools.filter((x) => x.cat === c.id)) {
      const a = el('a', 'navlink' + (currentSlug() === tool.slug ? ' active' : ''), localName(tool));
      a.href = tool.slug + '.html';
      a.onclick = (e) => { e.preventDefault(); go(tool.slug); };
      a.dataset.words = (localName(tool) + ' ' + localDesc(tool)).toLowerCase();
      nav.append(a);
    }
  }
  search.oninput = () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    let lastCat = null;
    let catHas = false;
    for (const node of [...nav.children]) {
      if (node.classList.contains('navcat')) {
        if (lastCat) lastCat.style.display = catHas ? '' : 'none';
        lastCat = node; catHas = false;
        if (!q) node.style.display = '';
      } else if (node.classList.contains('navlink')) {
        const hit = !q || (node.dataset.words || '').includes(q);
        node.style.display = hit ? '' : 'none';
        if (hit && q) { shown++; catHas = true; }
      }
    }
    if (lastCat) lastCat.style.display = !q || catHas ? '' : 'none';
    if (q) all.style.display = 'none';
    else all.style.display = '';
    const old = nav.querySelector('.nohits');
    if (old) old.remove();
    if (q && !shown) nav.append(el('p', 'nohits fine', t('noToolMatch')));
  };
}

function go(slug) {
  history.pushState({}, '', slug ? slug + '.html' : 'index.html');
  state.files = []; state.slots = {}; state.cropRect = null; state.results = []; state.pdfBoxes = [];
  render();
}

function suggestFor(file) {
  const n = (file.name || '').toLowerCase(), ty = file.type || '';
  if (ty === 'application/pdf' || n.endsWith('.pdf')) return ['compress-pdf', 'merge-pdf', 'split-pdf', 'pdf-to-jpg', 'pdf-to-text', 'organize-pdf', 'remove-metadata', 'watermark-pdf'];
  if (ty.startsWith('image/')) return ['compress-image', 'resize-image', 'crop-image', 'convert-image', 'exam-presets', 'images-to-pdf', 'redact-image', 'file-inspector'];
  if (ty.startsWith('video/')) return ['video-frames', 'audio-clip', 'audio-waveform'];
  if (ty.startsWith('audio/')) return ['audio-waveform', 'audio-clip'];
  if (n.endsWith('.zip')) return ['unzip', 'file-inspector'];
  if (n.endsWith('.csv')) return ['csv-clean', 'csv-json', 'file-inspector'];
  if (n.endsWith('.json')) return ['json-format', 'csv-json', 'file-inspector'];
  if (n.endsWith('.txt') || n.endsWith('.md')) return ['text-tools', 'word-count', 'file-inspector'];
  return ['file-inspector', 'zip-files', 'rename-files'];
}

function hub() {
  const main = $('#main'); main.innerHTML = '';
  const intro = el('div', 'hubintro');
  intro.append(el('h1', null, 'Free file tools'), el('p', null, t('tagline')));
  main.append(intro);
  const searchWrap = el('div', 'searchwrap hubsearch');
  const search = el('input');
  search.type = 'search'; search.id = 'hubsearch'; search.placeholder = t('findTool');
  search.setAttribute('aria-label', t('findTool'));
  searchWrap.append(search);
  main.append(searchWrap);
  const pick = el('div', 'drop suggestdrop');
  pick.append(el('p', 'muted', 'Drop any file here and I will suggest the tools that fit.'));
  const btn = el('button', 'primary', t('pick'));
  const input = el('input'); input.type = 'file'; input.hidden = true;
  btn.onclick = () => input.click();
  const outBox = el('div', 'suggest');
  const show = (file) => {
    outBox.innerHTML = '';
    if (!file) return;
    outBox.append(el('strong', null, file.name));
    const grid = el('div', 'suggestgrid');
    for (const slug of suggestFor(file)) {
      const tool = toolBySlug(slug); if (!tool) continue;
      const a = el('a', 'suggestlink', localName(tool));
      a.href = slug + '.html';
      a.onclick = (e) => { e.preventDefault(); go(slug); };
      grid.append(a);
    }
    outBox.append(grid);
  };
  input.onchange = () => show(input.files[0]);
  pick.ondragover = (e) => { e.preventDefault(); pick.classList.add('over'); };
  pick.ondragleave = () => pick.classList.remove('over');
  pick.ondrop = (e) => { e.preventDefault(); pick.classList.remove('over'); show(e.dataTransfer.files[0]); };
  pick.append(btn, input);
  main.append(pick, outBox);
  for (const c of cats) {
    const sec = el('section', 'hubsec');
    sec.append(el('h2', null, (lang === 'bn' && c.nameBn) || (lang === 'hi' && c.nameHi) || c.name));
    const grid = el('div', 'grid');
    for (const tool of tools.filter((x) => x.cat === c.id)) {
      const card = el('a', 'card');
      card.href = tool.slug + '.html';
      card.onclick = (e) => { e.preventDefault(); go(tool.slug); };
      card.append(el('h3', null, localName(tool)), el('p', null, localDesc(tool)));
      grid.append(card);
    }
    sec.append(grid); main.append(sec);
  }
  const noHits = el('p', 'nohits fine', t('noToolMatch'));
  noHits.style.display = 'none';
  main.append(noHits, privacyBox());
  search.oninput = () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const sec of main.querySelectorAll('.hubsec')) {
      let any = false;
      for (const card of sec.querySelectorAll('.card')) {
        const hit = !q || (card.textContent || '').toLowerCase().includes(q);
        card.style.display = hit ? '' : 'none';
        if (hit) { any = true; shown++; }
      }
      sec.style.display = any ? '' : 'none';
    }
    noHits.style.display = q && !shown ? '' : 'none';
  };
}

function fileRow(f, i) {
  const row = el('div', 'filerow');
  row.append(el('span', 'fname', f.name), el('span', 'fsize', E.fmtKB(f.size)));
  const rm = el('button', 'linkbtn', t('remove'));
  rm.onclick = () => { state.files.splice(i, 1); render(); };
  row.append(rm);
  return row;
}

function presetInfo(tool) {
  const sel = document.querySelector('[name=preset]');
  const box = document.querySelector('#presetinfo'); if (!sel || !box) return;
  const list = (tool && tool.slug === 'compress-pdf') ? pdfPresets : presets;
  const p = list.find((x) => x.id === sel.value);
  box.innerHTML = '';
  if (!p) return;
  box.append(el('strong', null, p.exam + ' · ' + p.minKB + '–' + p.maxKB + ' KB ' + (p.kind === 'signature' ? 'signature' : p.kind === 'photo' ? 'photo' : '')));
  box.append(el('p', null, p.notice));
  if (p.url) { const a = el('a', null, t('openNotice') + ' ↗'); a.href = p.url; a.target = '_blank'; a.rel = 'noopener'; box.append(a); }
  box.append(el('p', 'muted', p.note));
  if (p.verified) box.append(el('p', 'fine', t('verified') + ': ' + p.verified));
  const custom = p.id === 'custom';
  for (const n of ['minKB', 'maxKB']) {
    const inp = document.querySelector('[name=' + n + ']');
    if (inp) { const row = inp.closest('.field'); if (row) row.style.display = custom ? '' : 'none'; }
  }
  if (!custom) {
    const maxInp = document.querySelector('[name=maxKB]'), minInp = document.querySelector('[name=minKB]');
    if (maxInp) maxInp.value = p.maxKB;
    if (minInp) minInp.value = p.minKB || '';
  }
}

function mountCrop(container) {
  const wrap = el('div', 'cropwrap');
  const hint = el('p', 'muted', t('crop'));
  const stage = el('div', 'cropstage');
  const canvas = el('canvas'); canvas.className = 'cropcanvas';
  const box = el('div', 'cropbox'); box.hidden = true;
  stage.append(canvas, box);
  wrap.append(hint, stage);
  container.append(wrap);
  const f = state.files[0];
  if (!f) { hint.textContent = t('addFirst'); return; }
  const img = new Image();
  img.onload = () => {
    const maxW = Math.min(520, stage.clientWidth || 520);
    const scale = Math.min(1, maxW / img.naturalWidth);
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    let start = null;
    const toLocal = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) }; };
    stage.onpointerdown = (e) => { start = toLocal(e); stage.setPointerCapture(e.pointerId); };
    stage.onpointermove = (e) => {
      if (!start) return;
      const p = toLocal(e);
      const x = Math.min(start.x, p.x), y = Math.min(start.y, p.y);
      const w = Math.abs(p.x - start.x), h = Math.abs(p.y - start.y);
      box.hidden = false;
      Object.assign(box.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      state.cropRect = { x: Math.round(x / scale), y: Math.round(y / scale), w: Math.round(w / scale), h: Math.round(h / scale) };
      hint.textContent = state.cropRect.w + ' × ' + state.cropRect.h + ' px';
    };
    stage.onpointerup = () => { start = null; if (state.cropRect && state.cropRect.w < 4) state.cropRect = null; };
  };
  img.src = URL.createObjectURL(f);
}

function mountRedact(container) {
  const wrap = el('div', 'cropwrap');
  const hint = el('p', 'muted', t('redactHint'));
  const stage = el('div', 'cropstage');
  const canvas = el('canvas'); canvas.className = 'cropcanvas';
  const layer = el('div', 'cropstage'); layer.style.position = 'absolute'; layer.style.inset = '0'; layer.style.pointerEvents = 'none';
  stage.append(canvas, layer);
  const clear = el('button', 'secondary', t('clear'));
  clear.onclick = () => { state.boxes = []; layer.innerHTML = ''; hint.textContent = t('redactHint'); };
  wrap.append(hint, stage, clear);
  container.append(wrap);
  state.boxes = state.boxes || [];
  const f = state.files[0];
  if (!f) { hint.textContent = t('addFirst'); return; }
  const img = new Image();
  img.onload = () => {
    const maxW = Math.min(520, stage.clientWidth || 520);
    const scale = Math.min(1, maxW / img.naturalWidth);
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const b of state.boxes) {
      const d = el('div', 'cropbox');
      Object.assign(d.style, { left: b.x * scale + 'px', top: b.y * scale + 'px', width: b.w * scale + 'px', height: b.h * scale + 'px', background: 'rgba(0,0,0,.75)', borderColor: '#000' });
      layer.append(d);
    }
    if (state.boxes.length) hint.textContent = state.boxes.length + ' box(es) hidden';
    let start = null, live = null;
    const toLocal = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) }; };
    stage.onpointerdown = (e) => { start = toLocal(e); live = el('div', 'cropbox'); live.style.background = 'rgba(0,0,0,.75)'; live.style.borderColor = '#000'; layer.append(live); };
    stage.onpointermove = (e) => {
      if (!start || !live) return;
      const p = toLocal(e);
      const x = Math.min(start.x, p.x), y = Math.min(start.y, p.y);
      const w = Math.abs(p.x - start.x), h = Math.abs(p.y - start.y);
      Object.assign(live.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    };
    stage.onpointerup = (e) => {
      if (!start || !live) return;
      const p = toLocal(e);
      const x = Math.min(start.x, p.x), y = Math.min(start.y, p.y);
      const w = Math.abs(p.x - start.x), h = Math.abs(p.y - start.y);
      start = null;
      if (w < 4 || h < 4) { live.remove(); live = null; return; }
      state.boxes.push({ x: Math.round(x / scale), y: Math.round(y / scale), w: Math.round(w / scale), h: Math.round(h / scale) });
      live = null;
      hint.textContent = state.boxes.length + ' box(es) hidden';
    };
  };
  img.src = URL.createObjectURL(f);
}

function mountPdfRedact(container) {
  const hint = el('p', 'muted', 'Drag a box over anything private. Use the arrows to move between pages.');
  container.append(hint);
  const f = state.files[0];
  if (!f) { hint.textContent = t('addFirst'); return; }
  state.pdfBoxes = state.pdfBoxes || [];
  let page = 1, total = 0, ptPerPx = 1;
  const bar = el('div', 'pdfbar');
  const prev = el('button', 'secondary', '\u25c0');
  const next = el('button', 'secondary', '\u25b6');
  const count = el('span', 'fine', '');
  const clear = el('button', 'linkbtn', 'Clear boxes');
  bar.append(prev, count, next, clear);
  const stage = el('div', 'cropstage');
  const canvas = el('canvas'); canvas.className = 'cropcanvas';
  const layer = el('div', 'cropstage'); layer.style.position = 'absolute'; layer.style.inset = '0'; layer.style.pointerEvents = 'none';
  stage.append(canvas, layer);
  container.append(bar, stage);
  clear.onclick = () => { state.pdfBoxes = state.pdfBoxes.filter((b) => b.page !== page); draw(); };

  const draw = () => {
    layer.innerHTML = '';
    for (const b of state.pdfBoxes.filter((x) => x.page === page)) {
      const d = el('div', 'cropbox');
      Object.assign(d.style, { left: (b.x / ptPerPx) + 'px', top: (b.y / ptPerPx) + 'px', width: (b.w / ptPerPx) + 'px', height: (b.h / ptPerPx) + 'px', background: '#000000', borderColor: '#000' });
      layer.append(d);
    }
    const n = state.pdfBoxes.filter((x) => x.page === page).length;
    hint.textContent = n ? (n === 1 ? '1 box' : n + ' boxes') + ' on this page. Total: ' + state.pdfBoxes.length + '.' : 'Drag a box over anything private.';
  };

  const render = async () => {
    count.textContent = 'Page ' + page + ' of ' + total;
    const bytes = await E.toBytes(f);
    const first = await E.renderPdfPages(bytes, { scale: 1, pages: [page] });
    const ptWidth = first.pages[0].canvas.width;
    const target = Math.min(520, container.clientWidth || 520);
    const again = await E.renderPdfPages(bytes, { scale: Math.min(3, target / ptWidth), pages: [page] });
    const c = again.pages[0].canvas;
    canvas.width = c.width; canvas.height = c.height;
    canvas.getContext('2d').drawImage(c, 0, 0);
    ptPerPx = ptWidth / c.width;
    draw();
  };

  E.toBytes(f).then((bytes) => E.pdfPageCount(bytes)).then((n) => { total = n; return render(); }).catch((e) => { hint.textContent = 'Could not read this PDF: ' + e.message; });

  prev.onclick = () => { if (page > 1) { page--; render(); } };
  next.onclick = () => { if (page < total) { page++; render(); } };

  let start = null, live = null;
  const toLocal = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) }; };
  stage.onpointerdown = (e) => { start = toLocal(e); live = el('div', 'cropbox'); live.style.background = '#000000'; live.style.borderColor = '#000'; layer.append(live); };
  stage.onpointermove = (e) => {
    if (!start || !live) return;
    const p = toLocal(e);
    Object.assign(live.style, { left: Math.min(start.x, p.x) + 'px', top: Math.min(start.y, p.y) + 'px', width: Math.abs(p.x - start.x) + 'px', height: Math.abs(p.y - start.y) + 'px' });
  };
  stage.onpointerup = (e) => {
    if (!start || !live) return;
    const p = toLocal(e);
    const x = Math.min(start.x, p.x), y = Math.min(start.y, p.y);
    const w = Math.abs(p.x - start.x), h = Math.abs(p.y - start.y);
    start = null; live.remove(); live = null;
    if (w < 4 || h < 4) return;
    state.pdfBoxes.push({ page, x: x * ptPerPx, y: y * ptPerPx, w: w * ptPerPx, h: h * ptPerPx });
    draw();
  };
}

function mountColourise(container) {
  const box = el('div', 'panel colouriser');
  const line = el('p', 'muted', '');
  const btn = el('button', 'primary', 'Download the colouriser (about 75 MB, use Wi-Fi)');
  btn.type = 'button';
  const settle = () => {
    if (E.colouriserReady()) {
      line.textContent = 'The colouriser is here, and it stays for next time. Pick a photo below and press Run.';
      btn.style.display = 'none';
    }
  };
  btn.onclick = async () => {
    btn.disabled = true;
    btn.textContent = 'Starting';
    try {
      await E.loadColouriser((got, total) => {
        const pct = Math.round((got / total) * 100);
        btn.textContent = 'Downloading ' + pct + '%';
        line.textContent = (got / 1048576).toFixed(1) + ' of ' + (total / 1048576).toFixed(0) + ' MB. Keep this page open until it finishes.';
      });
      settle();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Try the download again';
      line.textContent = err && err.message ? err.message : 'The download did not finish.';
    }
  };
  box.append(line, btn);
  container.append(box);
  settle();
}

function mountPdfEdit(container) {
  const f = state.files[0];
  const hint = el('p', 'muted', '');
  container.append(hint);
  if (!f) { hint.textContent = t('addFirst'); return; }
  const key = f.name + ':' + f.size;
  if (!state.pdfEdit || state.pdfEdit.key !== key) state.pdfEdit = { key, slots: [], texts: [], marks: [], images: [], extraBytes: null };
  const S = state.pdfEdit;
  const sizes = { main: [], extra: [] };
  let sel = 0, mode = 'text', pending = null, stroke = null, ptScale = 1, ready = false;

  const bar = el('div', 'pdfbar');
  const mk = (label) => { const b = el('button', 'secondary', label); b.type = 'button'; return b; };
  const leftBtn = mk('Move left'), rightBtn = mk('Move right'), rotBtn = mk('Turn the page'), delBtn = mk('Remove the page');
  bar.append(leftBtn, rightBtn, rotBtn, delBtn);
  const addRow = el('div', 'pdfbar');
  const addBtn = mk('Add pages from another PDF');
  const addInput = el('input'); addInput.type = 'file'; addInput.accept = 'application/pdf'; addInput.hidden = true;
  addRow.append(addBtn, addInput);
  const modes = el('div', 'pdfbar');
  const textBtn = mk('Write words'), drawBtn = mk('Draw with a pen'), picBtn = mk('Put a picture');
  const picInput = el('input'); picInput.type = 'file'; picInput.accept = 'image/png,image/jpeg'; picInput.hidden = true;
  modes.append(textBtn, drawBtn, picBtn, picInput);
  const row = el('div', 'fields');
  const wl = el('label', 'field widefield'); wl.append(el('span', null, 'What to write'));
  const textInput = el('input'); textInput.type = 'text'; textInput.placeholder = 'for example Checked and approved'; wl.append(textInput);
  const sl = el('label', 'field'); sl.append(el('span', null, 'Text size'));
  const sizeInput = el('input'); sizeInput.type = 'number'; sizeInput.value = '16'; sl.append(sizeInput);
  row.append(wl, sl);
  const strip = el('div', 'edstrip');
  const stage = el('div', 'cropstage');
  const canvas = el('canvas'); canvas.className = 'cropcanvas';
  stage.append(canvas);
  container.append(bar, addRow, modes, row, strip, stage);

  const paint = () => {
    const g = canvas.getContext('2d');
    for (const t of S.texts.filter((x) => x.slot === sel)) {
      g.save(); g.fillStyle = t.colour || '#c0392b'; g.font = (t.size * ptScale) + 'px Helvetica, Arial, sans-serif'; g.fillText(t.text, t.x * ptScale, t.y * ptScale); g.restore();
    }
    for (const m of S.marks.filter((x) => x.slot === sel)) {
      if (m.points.length < 2) continue;
      g.save(); g.strokeStyle = m.colour || '#c0392b'; g.lineWidth = (m.width || 2) * ptScale; g.lineCap = 'round'; g.beginPath();
      g.moveTo(m.points[0][0] * ptScale, m.points[0][1] * ptScale);
      for (const p of m.points.slice(1)) g.lineTo(p[0] * ptScale, p[1] * ptScale);
      g.stroke(); g.restore();
    }
    for (const im of S.images.filter((x) => x.slot === sel)) {
      g.save(); g.strokeStyle = '#087f70'; g.setLineDash([4, 3]); g.strokeRect(im.x * ptScale, im.y * ptScale, im.w * ptScale, im.w * 0.6 * ptScale); g.restore();
    }
  };
  const say = () => {
    const what = mode === 'text' ? 'Click on the page where the words should go.' : mode === 'draw' ? 'Drag on the page to draw.' : pending ? 'Click on the page to drop the picture.' : 'Choose a picture, then click on the page.';
    hint.textContent = 'Page ' + (sel + 1) + ' of ' + S.slots.length + '. ' + what;
  };
  const thumbs = async () => {
    strip.innerHTML = '';
    for (let i = 0; i < S.slots.length; i++) {
      const b = el('button', 'thumb' + (i === sel ? ' on' : ''));
      b.type = 'button';
      const c = el('canvas'); c.width = 62; c.height = 82;
      b.append(c, el('span', 'fine', String(i + 1)));
      b.onclick = () => { sel = Math.max(0, Math.min(S.slots.length - 1, i)); thumbs(); stageRender(); };
      strip.append(b);
      const slot = S.slots[i];
      (async () => {
        try {
          const src = slot.src === 'extra' ? S.extraBytes : await E.toBytes(f);
          const r = await E.renderPdfPages(src, { scale: 1, pages: [slot.index + 1] });
          const cc = r.pages[0].canvas;
          const k = Math.min(62 / cc.width, 82 / cc.height);
          const g = c.getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, 62, 82);
          g.drawImage(cc, (62 - cc.width * k) / 2, (82 - cc.height * k) / 2, cc.width * k, cc.height * k);
        } catch (e) {}
      })();
    }
  };
  const stageRender = async () => {
    const slot = S.slots[sel];
    if (!slot) { hint.textContent = 'No pages left. Add a PDF again.'; return; }
    const info = (slot.src === 'extra' ? sizes.extra : sizes.main)[slot.index];
    if (!info) return;
    const target = Math.min(520, container.clientWidth || 520);
    const k = target / (info.rotation % 180 === 0 ? info.width : info.height);
    const r = await E.renderPdfPages(slot.src === 'extra' ? S.extraBytes : await E.toBytes(f), { scale: k, pages: [slot.index + 1] });
    const src = r.pages[0].canvas;
    const deg = ((slot.rotate || 0) % 360 + 360) % 360;
    let out = src;
    if (deg) {
      const swap = deg % 180 !== 0;
      out = document.createElement('canvas');
      out.width = swap ? src.height : src.width;
      out.height = swap ? src.width : src.height;
      const g = out.getContext('2d');
      g.translate(out.width / 2, out.height / 2); g.rotate((deg * Math.PI) / 180);
      g.drawImage(src, -src.width / 2, -src.height / 2);
    }
    canvas.width = out.width; canvas.height = out.height;
    canvas.getContext('2d').drawImage(out, 0, 0);
    ptScale = k;
    paint(); say();
  };
  const load = async () => {
    sizes.main = await E.pdfPageSizes(await E.toBytes(f));
    if (!S.slots.length) S.slots = sizes.main.map((x, i) => ({ src: 'main', index: i, rotate: 0 }));
    ready = true;
    await thumbs(); await stageRender();
  };
  load().catch((e) => { hint.textContent = 'Could not read this PDF: ' + e.message; });

  const setMode = (m) => { mode = m; say(); };
  textBtn.onclick = () => setMode('text');
  drawBtn.onclick = () => setMode('draw');
  picBtn.onclick = () => picInput.click();
  picInput.onchange = async () => { const pf = picInput.files[0]; if (!pf) return; pending = new Uint8Array(await pf.arrayBuffer()); setMode('pic'); };
  const swapMarks = (a, b) => {
    for (const list of [S.texts, S.marks, S.images]) for (const it of list) { if (it.slot === a) it.slot = b; else if (it.slot === b) it.slot = a; }
  };
  leftBtn.onclick = () => { if (sel > 0) { const t = S.slots[sel - 1]; S.slots[sel - 1] = S.slots[sel]; S.slots[sel] = t; swapMarks(sel - 1, sel); sel--; thumbs(); stageRender(); } };
  rightBtn.onclick = () => { if (sel < S.slots.length - 1) { const t = S.slots[sel + 1]; S.slots[sel + 1] = S.slots[sel]; S.slots[sel] = t; swapMarks(sel, sel + 1); sel++; thumbs(); stageRender(); } };
  rotBtn.onclick = () => { const s0 = S.slots[sel]; if (s0) { s0.rotate = (((s0.rotate || 0) + 90) % 360); stageRender(); } };
  delBtn.onclick = () => {
    if (S.slots.length < 2) { hint.textContent = 'That is the only page. Add another PDF first.'; return; }
    S.slots.splice(sel, 1);
    S.texts = S.texts.filter((t) => t.slot !== sel).map((t) => (t.slot > sel ? { ...t, slot: t.slot - 1 } : t));
    S.marks = S.marks.filter((m) => m.slot !== sel).map((m) => (m.slot > sel ? { ...m, slot: m.slot - 1 } : m));
    S.images = S.images.filter((im) => im.slot !== sel).map((im) => (im.slot > sel ? { ...im, slot: im.slot - 1 } : im));
    sel = Math.max(0, sel - 1);
    thumbs(); stageRender();
  };
  addBtn.onclick = () => addInput.click();
  addInput.onchange = async () => {
    const af = addInput.files[0]; if (!af) return;
    try {
      S.extraBytes = new Uint8Array(await af.arrayBuffer());
      sizes.extra = await E.pdfPageSizes(S.extraBytes);
      const before = S.slots.length;
      for (let i = 0; i < sizes.extra.length; i++) S.slots.push({ src: 'extra', index: i, rotate: 0 });
      sel = before;
      await thumbs(); await stageRender();
    } catch (e) { hint.textContent = 'That file could not be read: ' + e.message; }
  };

  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * (canvas.width / r.width);
    const y = (e.clientY - r.top) * (canvas.height / r.height);
    return { x: x / ptScale, y: y / ptScale };
  };
  canvas.onpointerdown = (e) => {
    if (!ready) return;
    const p = at(e);
    if (mode === 'text') {
      const text = String(textInput.value || '').trim();
      if (!text) { hint.textContent = 'Type the words first, then click the page.'; return; }
      S.texts.push({ slot: sel, text, x: p.x, y: p.y, size: Number(sizeInput.value) || 16, colour: '#c0392b' });
      paint(); hint.textContent = 'Added "' + text.slice(0, 40) + '" to page ' + (sel + 1) + '.';
    } else if (mode === 'draw') {
      stroke = { slot: sel, points: [[p.x, p.y]], width: 2, colour: '#c0392b' };
      S.marks.push(stroke);
    } else if (mode === 'pic' && pending) {
      S.images.push({ slot: sel, bytes: pending, x: p.x, y: p.y, w: 120 });
      pending = null; paint(); hint.textContent = 'Picture dropped on page ' + (sel + 1) + '.';
    }
  };
  canvas.onpointermove = (e) => { if (!stroke) return; const p = at(e); stroke.points.push([p.x, p.y]); paint(); };
  canvas.onpointerup = () => { if (stroke) { stroke = null; say(); } };
  canvas.onpointerleave = () => { if (stroke) { stroke = null; say(); } };
}

function mountPresent(container) {
  const hint = el('p', 'muted', 'Pick a PDF, then use the arrow keys or the buttons. F goes full screen, Esc comes back.');
  const pick = el('button', 'primary', t('pick'));
  const input = el('input'); input.type = 'file'; input.accept = 'application/pdf'; input.hidden = true;
  pick.onclick = () => input.click();
  const bar = el('div', 'pdfbar');
  const prev = el('button', 'secondary', '\u25c0');
  const next = el('button', 'secondary', '\u25b6');
  const count = el('span', 'fine', '');
  const full = el('button', 'secondary', 'Full screen');
  bar.append(prev, count, next, full);
  const stage = el('div', 'presentstage');
  const img = el('img'); img.className = 'presentimg'; img.alt = 'PDF page';
  stage.append(img);
  container.append(hint, pick, input, bar, stage);
  let pages = [], page = 1;
  const show = () => {
    if (!pages.length) return;
    img.src = pages[page - 1];
    count.textContent = 'Page ' + page + ' of ' + pages.length;
  };
  const step = (d) => { const n = page + d; if (n >= 1 && n <= pages.length) { page = n; show(); } };
  prev.onclick = () => step(-1);
  next.onclick = () => step(1);
  full.onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else stage.requestFullscreen?.(); };
  input.onchange = async () => {
    const f = input.files[0]; if (!f) return;
    hint.textContent = 'Opening ' + f.name + '…';
    try {
      const bytes = await E.toBytes(f);
      const { pages: rendered } = await E.renderPdfPages(bytes, { scale: 1.6 });
      pages = await Promise.all(rendered.map(async (p) => URL.createObjectURL(await E.canvasToBlob(p.canvas, 'image/jpeg', 0.9))));
      page = 1; show();
      hint.textContent = f.name + ' · ' + pages.length + ' pages. Arrow keys move, F is full screen.';
    } catch (e) { hint.textContent = 'Could not open this PDF: ' + e.message; }
  };
  document.addEventListener('keydown', (e) => {
    if (!pages.length) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') step(1);
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') step(-1);
    if (e.key === 'f' || e.key === 'F') full.click();
  });
}

let timerCleanup = null;

function mountTimers(container) {
  const wrap = el('div', 'timerwrap');
  const tabs = el('div', 'timertabs');
  const panes = {};
  const tabBtns = {};
  const names = [['countdown', 'Countdown'], ['stopwatch', 'Stopwatch'], ['pomodoro', 'Pomodoro']];
  for (const [key, label] of names) {
    const b = el('button', 'secondary timertab', label);
    b.onclick = () => {
      for (const k of Object.keys(panes)) panes[k].hidden = k !== key;
      for (const k of Object.keys(tabBtns)) tabBtns[k].classList.toggle('on', k === key);
    };
    tabBtns[key] = b;
    tabs.append(b);
  }
  const show = (key) => { for (const k of Object.keys(panes)) panes[k].hidden = k !== key; for (const k of Object.keys(tabBtns)) tabBtns[k].classList.toggle('on', k === key); };
  const beep = (twice) => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ac = new Ctx();
      const go = (when, dur, freq) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, ac.currentTime + when);
        g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + when + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + when + dur);
        o.connect(g); g.connect(ac.destination);
        o.start(ac.currentTime + when); o.stop(ac.currentTime + when + dur + 0.05);
      };
      go(0, 0.35, 880);
      if (twice) go(0.45, 0.45, 660);
      setTimeout(() => ac.close?.(), 1600);
    } catch (e) { /* no sound, the screen still says it */ }
  };

  // countdown
  const cd = el('div', 'timerpane');
  const cdDisplay = el('div', 'timerdisplay', '00:30');
  const cdSub = el('p', 'timersub', 'Set the time, then press Start.');
  const cdRow = el('div', 'timerrow');
  const mk = (labelText, val, min, max) => {
    const lab = el('label', null, labelText);
    const inp = el('input'); inp.type = 'number'; inp.min = String(min); inp.max = String(max); inp.value = String(val);
    lab.append(inp);
    return [lab, inp];
  };
  const [cdMinLab, cdMin] = mk('Minutes', 0, 0, 600);
  const [cdSecLab, cdSec] = mk('Seconds', 30, 0, 59);
  cdRow.append(cdMinLab, cdSecLab);
  const cdBtns = el('div', 'timerbtns');
  const cdStart = el('button', 'primary', 'Start');
  const cdReset = el('button', 'secondary', 'Reset');
  cdBtns.append(cdStart, cdReset);
  cd.append(cdDisplay, cdSub, cdRow, cdBtns);
  panes.countdown = cd;

  let cdTotal = 30000, cdBase = 0, cdFrom = 0, cdRunning = false, cdDone = false;
  const cdRead = () => Math.min(600, Math.max(0, Number(cdMin.value) || 0)) * 60000 + Math.min(59, Math.max(0, Number(cdSec.value) || 0)) * 1000;
  const cdPaint = () => {
    const left = E.countdownLeft(cdTotal / 1000, (cdRunning ? (Date.now() - cdFrom) / 1000 + cdBase / 1000 : cdBase / 1000));
    cdDisplay.textContent = E.clockText(left);
    return left;
  };
  const cdStop = () => { if (!cdRunning) return; cdBase = cdBase + (Date.now() - cdFrom); cdRunning = false; cdStart.textContent = 'Start'; };
  cdStart.onclick = () => {
    if (cdRunning) { cdStop(); cdSub.textContent = 'Paused at ' + cdDisplay.textContent + '.'; return; }
    if (cdDone) { cdBase = 0; cdDone = false; }
    if (cdBase === 0) cdTotal = cdRead();
    if (cdTotal <= 0) { cdSub.textContent = 'Set a time above first.'; return; }
    cdFrom = Date.now(); cdRunning = true; cdStart.textContent = 'Pause';
    cdSub.textContent = 'Counting down from ' + E.clockText(cdTotal / 1000) + '.';
  };
  cdReset.onclick = () => {
    cdRunning = false; cdDone = false; cdBase = 0; cdStart.textContent = 'Start';
    cdTotal = cdRead(); cdDisplay.textContent = E.clockText(cdTotal / 1000);
    cdSub.textContent = 'Reset to ' + E.clockWords(cdTotal / 1000) + '.';
  };
  cdMin.oninput = cdSec.oninput = () => { if (!cdRunning && !cdDone && cdBase === 0) { cdTotal = cdRead(); cdDisplay.textContent = E.clockText(cdTotal / 1000); } };

  // stopwatch
  const sw = el('div', 'timerpane');
  const swDisplay = el('div', 'timerdisplay', '00:00.0');
  const swSub = el('p', 'timersub', 'Press Start, then Lap to mark a moment.');
  const swBtns = el('div', 'timerbtns');
  const swStart = el('button', 'primary', 'Start');
  const swLap = el('button', 'secondary', 'Lap');
  const swReset = el('button', 'secondary', 'Reset');
  swBtns.append(swStart, swLap, swReset);
  const swList = el('ol', 'timerlaps');
  sw.append(swDisplay, swSub, swBtns, swList);
  panes.stopwatch = sw;

  let swBase = 0, swFrom = 0, swRunning = false, swLaps = [];
  const swText = (ms) => {
    const secs = Math.floor(ms / 1000), tenths = Math.floor((ms % 1000) / 100);
    const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
    const body = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + tenths;
    return h ? h + ':' + body : body;
  };
  const swPaint = () => {
    const ms = swRunning ? swBase + (Date.now() - swFrom) : swBase;
    swDisplay.textContent = swText(ms);
    return ms;
  };
  swStart.onclick = () => {
    if (swRunning) { swBase += Date.now() - swFrom; swRunning = false; swStart.textContent = 'Start'; swSub.textContent = 'Stopped at ' + swDisplay.textContent + '.'; }
    else { swFrom = Date.now(); swRunning = true; swStart.textContent = 'Stop'; swSub.textContent = 'Running. Lap marks a split without stopping.'; }
  };
  swLap.onclick = () => {
    const ms = swRunning ? swBase + (Date.now() - swFrom) : swBase;
    if (!ms) { swSub.textContent = 'Start the watch first.'; return; }
    swLaps.push(ms);
    const prev = swLaps.length > 1 ? swLaps[swLaps.length - 2] : 0;
    const li = el('li', null, swText(ms) + '  (split ' + ((ms - prev) / 1000).toFixed(1) + ' s)');
    swList.append(li);
    swSub.textContent = 'Lap ' + swLaps.length + ' at ' + swDisplay.textContent + '.';
  };
  swReset.onclick = () => {
    swRunning = false; swBase = 0; swLaps = []; swStart.textContent = 'Start';
    swList.innerHTML = ''; swDisplay.textContent = '00:00.0'; swSub.textContent = 'Back to zero.';
  };

  // pomodoro
  const pm = el('div', 'timerpane');
  const pmDisplay = el('div', 'timerdisplay', '25:00');
  const pmSub = el('p', 'timersub', 'Work 25 minutes, rest 5, and the rounds count up.');
  const pmRow = el('div', 'timerrow');
  const [pmWorkLab, pmWork] = mk('Work minutes', 25, 1, 180);
  const [pmRestLab, pmRest] = mk('Rest minutes', 5, 1, 60);
  pmRow.append(pmWorkLab, pmRestLab);
  const pmBtns = el('div', 'timerbtns');
  const pmStart = el('button', 'primary', 'Start');
  const pmReset = el('button', 'secondary', 'Reset');
  pmBtns.append(pmStart, pmReset);
  pm.append(pmDisplay, pmSub, pmRow, pmBtns);
  panes.pomodoro = pm;

  let pmBase = 0, pmFrom = 0, pmRunning = false, pmLastPhase = 'work';
  const pmPaint = () => {
    const elapsed = ((pmRunning ? pmBase + (Date.now() - pmFrom) : pmBase)) / 1000;
    const st = E.pomodoroState(elapsed, (Number(pmWork.value) || 25) * 60, (Number(pmRest.value) || 5) * 60);
    pmDisplay.textContent = E.clockText(st.remaining);
    const label = st.phase === 'work' ? 'Working, round ' + st.round : 'Resting after round ' + st.round;
    if (st.phase !== pmLastPhase) { pmLastPhase = st.phase; beep(true); }
    if (pmRunning) pmSub.textContent = label + '.';
    return st;
  };
  pmStart.onclick = () => {
    if (pmRunning) { pmBase += Date.now() - pmFrom; pmRunning = false; pmStart.textContent = 'Start'; pmSub.textContent = 'Paused.'; return; }
    pmFrom = Date.now(); pmRunning = true; pmStart.textContent = 'Pause';
    pmPaint();
  };
  pmReset.onclick = () => {
    pmRunning = false; pmBase = 0; pmLastPhase = 'work'; pmStart.textContent = 'Start';
    pmDisplay.textContent = E.clockText((Number(pmWork.value) || 25) * 60);
    pmSub.textContent = 'Back to the start of round 1.';
  };
  pmWork.oninput = pmRest.oninput = () => { if (!pmRunning && pmBase === 0) pmDisplay.textContent = E.clockText((Number(pmWork.value) || 25) * 60); };

  const tick = () => {
    if (cdRunning) {
      const left = cdPaint();
      if (left <= 0) {
        cdRunning = false; cdDone = true; cdBase = cdTotal; cdStart.textContent = 'Start';
        cdDisplay.textContent = '00:00'; cdSub.textContent = 'Time is up.'; beep(true);
      }
    }
    if (swRunning) swPaint();
    if (pmRunning) pmPaint();
  };
  const iv = setInterval(tick, 100);
  timerCleanup = () => clearInterval(iv);

  container.append(tabs, cd, sw, pm);
  show('countdown');
  cdTotal = cdRead();
  cdDisplay.textContent = E.clockText(cdTotal / 1000);
}

function privacyBox() { const p = el('div', 'privacybar'); p.append(el('span', null, '◈ ' + t('privacy'))); return p; }

function render() {
  if (timerCleanup) { try { timerCleanup(); } catch (e) {} timerCleanup = null; }
  sidebar();
  const tool = toolBySlug(currentSlug());
  state.tool = tool;
  if (!tool) { hub(); document.title = 'FormReady tools'; return; }
  document.title = localName(tool) + ' · FormReady';
  const main = $('#main'); main.innerHTML = '';

  const head = el('div', 'toolhead');
  head.append(el('h1', null, localName(tool)), el('p', 'muted', localDesc(tool)));
  if (tool.warn) head.append(el('p', 'warn', '⚠ ' + tool.warn));
  main.append(head);

  const panel = el('div', 'panel');
  if (tool.custom === 'present') { main.append(panel); mountPresent(panel); main.append(privacyBox()); return; }
  if (tool.custom === 'timers') { main.append(panel); mountTimers(panel); main.append(privacyBox()); return; }
  if (tool.slots) {
    for (const s of tool.slots) {
      const box = el('div', 'slot');
      box.append(el('label', null, s.label));
      const input = el('input'); input.type = 'file'; input.accept = tool.accept;
      const label = el('span', 'fine', state.slots[s.id] ? state.slots[s.id].name : '');
      input.onchange = () => { state.slots[s.id] = input.files[0]; label.textContent = input.files[0] ? input.files[0].name : ''; };
      box.append(input, label);
      panel.append(box);
    }
  }
  if (!tool.noFiles && (!tool.slots || tool.alsoFiles)) {
    const drop = el('div', 'drop');
    drop.append(el('div', 'dropicon', '↥'), el('p', null, t('drop') + ' - ' + t('or')));
    const btn = el('button', 'primary', t('pick'));
    const input = el('input'); input.type = 'file'; input.accept = tool.fileAccept || tool.accept; input.multiple = tool.multiple !== false; input.hidden = true;
    btn.onclick = () => input.click();
    input.onchange = () => { state.files = input.multiple ? [...state.files, ...input.files] : [input.files[0]]; state.cropRect = null; render(); };
    drop.append(btn, input);
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); const list = [...e.dataTransfer.files]; state.files = input.multiple ? [...state.files, ...list] : [list[0]]; state.cropRect = null; render(); };
    panel.append(drop);
    const list = el('div'); list.id = 'filelist';
    if (state.files.length) state.files.forEach((f, i) => list.append(fileRow(f, i)));
    else list.append(el('p', 'muted', t('addFirst')));
    panel.append(list);
  }

  let livePaint = null;
  let textBox = null;
  if (tool.textInput) {
    const box = el('label', 'field widefield');
    box.append(el('span', null, tool.textInput === true ? 'Text' : tool.textInput));
    const ta = el('textarea'); ta.name = 'text'; ta.rows = 6; ta.placeholder = tool.textPlaceholder || '';
    if (state.kept[tool.slug] && state.kept[tool.slug].text != null) ta.value = state.kept[tool.slug].text;
    const rememberText = () => {
      if (!state.kept[tool.slug]) state.kept[tool.slug] = {};
      state.kept[tool.slug].text = ta.value;
    };
    ta.addEventListener('input', rememberText);
    ta.addEventListener('change', rememberText);
    box.append(ta);
    panel.append(box);
    textBox = box;
    if (tool.live) {
      const live = el('div', 'livebox'); live.id = 'livebox';
      const paint = () => {
        const rows = tool.live(ta.value) || [];
        live.innerHTML = '';
        for (const r of rows) {
          if (r.html) { const block = el('div', 'liveblock'); block.innerHTML = r.value; live.append(block); continue; }
          const cell = el('div', 'livecell');
          cell.append(el('strong', null, String(r.value)), el('span', 'fine', r.label));
          live.append(cell);
        }
      };
      ta.addEventListener('input', paint);
      paint();
      livePaint = paint;
      panel.append(live);
    }
  }
  if (tool.textPair) {
    for (const idx of [1, 2]) {
      const box = el('label', 'field widefield');
      box.append(el('span', null, tool.textPair[idx - 1] || (idx === 1 ? 'First text' : 'Second text')));
      const ta = el('textarea'); ta.name = 'text' + idx; ta.rows = 5; ta.placeholder = tool.textPlaceholder || '';
      box.append(ta); panel.append(box);
    }
  }
  if (tool.custom === 'crop') { const c = el('div'); panel.append(c); mountCrop(c); }
  if (tool.custom === 'redact') { const c = el('div'); panel.append(c); mountRedact(c); }
  if (tool.custom === 'pdfredact') { const c = el('div'); panel.append(c); mountPdfRedact(c); }
  if (tool.custom === 'pdfedit') { const c = el('div'); panel.append(c); mountPdfEdit(c); }
  if (tool.custom === 'colourise') { const c = el('div'); panel.append(c); mountColourise(c); }

  if (tool.fields && tool.fields.length) {
    const form = el('div', 'fields');
    const onlyFor = [];
    let modeSelect = null;
    for (const f of tool.fields) {
      const row = el('label', 'field' + (f.wide ? ' widefield' : ''));
      row.append(el('span', null, f.label));
      let input;
      if (f.type === 'select') {
        input = el('select'); input.name = f.name;
        for (const o of f.options) { const op = el('option', null, o.label); op.value = o.v; if (o.v === f.value) op.selected = true; input.append(op); }
        input.onchange = () => presetInfo(tool);
      } else if (f.type === 'check') { input = el('input'); input.type = 'checkbox'; input.name = f.name; if (f.value) input.checked = true; }
      else if (f.type === 'color') { input = el('input'); input.type = 'color'; input.name = f.name; input.value = f.value || '#ffffff'; }
      else { input = el('input'); input.type = f.type === 'number' ? 'number' : (f.secret ? 'password' : 'text'); input.name = f.name; if (f.value != null) input.value = f.value; if (f.placeholder) input.placeholder = f.placeholder; }
      const kept = (state.kept[tool.slug] || {})[f.name];
      if (kept != null) {
        if (f.type === 'check') input.checked = !!kept;
        else input.value = kept;
      }
      const remember = () => {
        if (f.secret) return;
        if (!state.kept[tool.slug]) state.kept[tool.slug] = {};
        state.kept[tool.slug][f.name] = f.type === 'check' ? input.checked : input.value;
      };
      input.addEventListener('change', remember);
      input.addEventListener('input', remember);
      row.append(input); form.append(row);
      if (f.name === 'mode') modeSelect = input;
      if (f.showFor) onlyFor.push([row, f.showFor]);
    }
    panel.append(form);
    if (onlyFor.length) {
      const applyMode = () => {
        const m = modeSelect ? modeSelect.value : '';
        for (const [row, list] of onlyFor) row.style.display = list.indexOf(m) >= 0 ? '' : 'none';
        if (textBox && tool.textFor) textBox.style.display = tool.textFor.indexOf(m) >= 0 ? '' : 'none';
      };
      if (modeSelect) modeSelect.addEventListener('change', applyMode);
      applyMode();
    }
    if (tool.fields.some((f) => f.name === 'preset')) { const info = el('div', 'presetinfo'); info.id = 'presetinfo'; panel.append(info); }
  }
  // a live panel can depend on the fields too, so repaint when any of them changes
  if (livePaint) {
    for (const inp of panel.querySelectorAll('input, select, textarea')) {
      inp.addEventListener('input', livePaint);
      inp.addEventListener('change', livePaint);
    }
  }

  const run = el('button', 'primary wide', t('run'));
  run.onclick = () => doRun(tool);
  panel.append(run);
  const prog = el('div', 'prog'); prog.id = 'prog'; prog.append(el('i'));
  panel.append(prog);
  const status = el('p', 'status'); status.id = 'status'; panel.append(status);
  const results = el('div', 'results'); results.id = 'results'; panel.append(results);
  main.append(panel, privacyBox());
  presetInfo(tool);
}

async function doRun(tool) {
  if (state.busy) return;
  const status = $('#status'), results = $('#results');
  results.innerHTML = '';
  if (tool.slots && !tool.alsoFiles) { if (!Object.keys(state.slots).length) { status.textContent = t('noFiles'); return; } }
  else if (!tool.textInput && !tool.textPair && !tool.noFiles && !state.files.length) { status.textContent = t('noFiles'); return; }
  const opts = {};
  for (const f of tool.fields || []) {
    const input = document.querySelector('[name="' + f.name + '"]'); if (!input) continue;
    opts[f.name] = f.type === 'check' ? input.checked : input.value;
  }
  if (tool.textInput) { const ta = document.querySelector('[name=text]'); opts.text = ta ? ta.value : ''; }
  if (tool.textPair) {
    const t1 = document.querySelector('[name=text1]'), t2 = document.querySelector('[name=text2]');
    opts.text1 = t1 ? t1.value : ''; opts.text2 = t2 ? t2.value : '';
  }
  if (tool.custom === 'crop') opts.cropRect = state.cropRect;
  if (tool.custom === 'redact') opts.boxes = state.boxes || [];
  if (tool.custom === 'pdfredact') opts.boxes = state.pdfBoxes || [];
  if (tool.custom === 'pdfedit') opts.edit = state.pdfEdit || null;
  state.busy = true; status.className = 'status'; status.textContent = t('running');
  /* A real progress line: a bar that fills as work is done, plus the seconds it has been running, so a
     slow scan on a phone looks like work rather than a stuck page. */
  const prog = $('#prog'), fill = prog ? prog.querySelector('i') : null;
  const t0 = performance.now();
  let lastMsg = t('running'), determinate = false;
  const secs = () => ((performance.now() - t0) / 1000).toFixed(1) + ' s';
  const paintStatus = () => { status.textContent = lastMsg + ' · ' + secs(); };
  if (prog) prog.className = 'prog on indet'; if (fill) fill.style.width = '';
  paintStatus();
  const timer = setInterval(paintStatus, 200);
  const log = (m, frac) => {
    lastMsg = m;
    if (typeof frac === 'number' && fill) {
      determinate = true;
      if (prog) prog.className = 'prog on';
      fill.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
    } else if (!determinate && prog) { prog.className = 'prog on indet'; }
    paintStatus();
  };
  try {
    const out = await tool.run({ files: state.files, slots: state.slots, opts, log });
    let total = 0; for (const r of out) total += r.blob.size;
    clearInterval(timer);
    if (prog) prog.className = 'prog on done'; if (fill) fill.style.width = '100%';
    status.className = 'status ok';
    status.textContent = '✓ ' + (out.length === 1 ? '1 file ready' : out.length + ' files ready') + ' · ' + E.fmtKB(total) + ' · nothing left your device · ' + secs();
    await showResults(out);
  } catch (err) {
    clearInterval(timer);
    if (prog) prog.className = 'prog';
    status.className = 'status bad';
    status.textContent = '✕ ' + (err && err.message ? err.message : String(err));
  } finally { state.busy = false; }
}

async function thumb(blob) {
  if (blob.type === 'application/pdf') {
    try {
      const { pages } = await E.renderPdfPages(new Uint8Array(await blob.arrayBuffer()), { scale: 0.6, pages: [1] });
      const src = pages[0].canvas, c = el('canvas'); c.className = 'thumb';
      c.width = 120; c.height = Math.round((src.height / src.width) * 120);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      return c;
    } catch { return el('div', 'thumb icon', 'PDF'); }
  }
  if (blob.type.startsWith('image/')) {
    const img = new Image(); img.className = 'thumb'; img.src = URL.createObjectURL(blob);
    await new Promise((r) => { img.onload = r; img.onerror = r; });
    return img;
  }
  const ext = (blob.type.split('/')[1] || 'file').toUpperCase();
  return el('div', 'thumb icon', blob.type.includes('zip') ? 'ZIP' : ext === 'PLAIN' ? 'TXT' : ext.slice(0, 4));
}

async function showResults(list) {
  const box = $('#results'); box.innerHTML = '';
  state.results = list;
  if (!list.length) return;
  box.append(el('h2', null, t('results') + ' (' + list.length + ')'));
  for (const r of list) {
    const row = el('div', 'result');
    row.append(await thumb(r.blob));
    const meta = el('div', 'rmeta');
    meta.append(el('strong', null, r.name), el('span', 'fine', r.note || E.fmtKB(r.blob.size)));
    if (r.sizeRule) {
      const kb = r.blob.size / 1024, lo = r.sizeRule.minKB || 0, hi = r.sizeRule.maxKB;
      const inside = kb >= lo - 0.06 && kb <= hi + 0.06;
      const range = (lo && lo < hi) ? lo + '-' + hi + ' KB' : 'under ' + hi + ' KB';
      const v = el('span', 'verdict ' + (inside ? 'ok' : 'bad'));
      v.textContent = inside
        ? '✓ ' + E.fmtKB(r.blob.size) + ', ' + (lo ? 'inside ' + range : 'under the ' + hi + ' KB limit') + ' - this is what the form wants'
        : '✕ ' + E.fmtKB(r.blob.size) + ', ' + (kb > hi ? 'over' : 'under') + ' ' + range +
          (kb > hi ? ' - the smallest this picture can get is ' + (r.smallestKB || Math.round(kb)) + ' KB. Crop it closer, or start from a sharper original.' : ' - it could not be brought up to the minimum; a larger original will work.');
      meta.append(v);
    }
    if (r.dimRule && r.px) {
      const d = r.dimRule, rw = r.px[0], rh = r.px[1];
      const near = (a, b) => Math.abs(a - b) <= Math.max(2, b * 0.08);
      const meets = d.rule === 'min' ? (rw >= d.w && rh >= d.h) : (near(rw, d.w) && near(rh, d.h));
      const line = el('span', 'verdict ' + (meets ? 'ok' : 'warn'));
      if (meets && d.rule === 'min') line.textContent = '✓ ' + rw + '×' + rh + ' px, at or above the ' + d.w + '×' + d.h + ' px the notice asks for';
      else if (meets) line.textContent = '✓ ' + rw + '×' + rh + ' px, about the ' + d.w + '×' + d.h + ' px the portal expects';
      else if (d.rule === 'min') line.textContent = '! ' + rw + '×' + rh + ' px is under the ' + d.w + '×' + d.h + ' px the notice asks for. Scan it again larger: a picture cannot be enlarged to a size that was never in it.';
      else line.textContent = '! This file is ' + rw + '×' + rh + ' px and the notice gives about ' + d.w + '×' + d.h + ' px. Check the pixel size before uploading, or start from a crop at that size.';
      if (d.capped && d.underMin) line.textContent += ' It was not enlarged past ' + d.w + '×' + d.h + ' px to reach the minimum size in KB.';
      meta.append(line);
    }
    const dl = el('button', 'secondary', t('download'));
    dl.onclick = () => E.download(r.blob, r.name);
    meta.append(dl);
    if (r.blob.type === 'text/plain') {
      const cp = el('button', 'linkbtn', 'Copy text');
      cp.onclick = async () => {
        try { await navigator.clipboard.writeText(await r.blob.text()); cp.textContent = 'Copied'; }
        catch { cp.textContent = 'Copy failed, use Download'; }
      };
      meta.append(cp);
    }
    row.append(meta);
    if (r.blob.type === 'text/plain' && r.blob.size < 6000) {
      const pre = el('pre', 'txtpreview', '');
      pre.textContent = (await r.blob.text()).slice(0, 1200);
      row.append(pre);
    }
    box.append(row);
    if (state.tool && state.tool.bigPreview && r.blob.type.startsWith('image/')) {
      const big = new Image(); big.className = 'bigpreview'; big.alt = r.name; big.src = URL.createObjectURL(r.blob);
      box.append(big);
    }
  }
  if (list.length > 1) {
    const all = el('button', 'primary wide', t('downloadAll'));
    all.onclick = async () => {
      const entries = [];
      for (const r of list) entries.push({ name: r.name, bytes: await E.toBytes(r.blob) });
      const pv = document.querySelector('[name=preset]');
      const zn = state.tool && state.tool.slug === 'exam-presets' && pv && pv.value
        ? 'formready-' + pv.value + '.zip'
        : 'formready-' + ((state.tool && state.tool.slug) || 'results') + '.zip';
      E.download(E.toBlob(E.zipFiles(entries), 'application/zip'), zn);
    };
    box.append(all);
  }
}

async function runDemo() {
  const tool = state.tool; if (!tool) return;
  if (tool.slots) {
    state.slots.photo = await E.syntheticFile('photo');
    state.slots.signature = await E.syntheticFile('signature');
    render();
  } else {
    const kind = tool.accept.startsWith('video/') ? 'video'
      : tool.accept.startsWith('audio/') ? 'video'
      : tool.accept.includes('pdf') && !tool.fileAccept ? 'pdf'
      : tool.accept.includes('.csv') ? 'csv'
      : tool.accept.includes('.txt') ? 'text'
      : ['compress-image', 'exam-presets', 'crop-image', 'unzip', 'rename-files', 'zip-files'].includes(tool.slug) ? 'signature'
      : 'photo';
    state.files = [await E.syntheticFile(kind)];
    if (['merge-images', 'compare-images'].includes(tool.slug)) {
      const extra = await E.syntheticFile('signature');
      state.files.push(extra);
      if (tool.slug === 'compare-images') state.slots.b = extra;
    }
    if (tool.custom === 'crop') state.cropRect = { x: 20, y: 15, w: 320, h: 50 };
    if (tool.custom === 'redact') state.boxes = [{ x: 110, y: 150, w: 300, h: 110 }];
    render();
  }
  await doRun(state.tool);
}

function setLang(l) { lang = l; localStorage.setItem('fr-lang', l); render(); }
window.addEventListener('popstate', render);
document.addEventListener('DOMContentLoaded', () => {
  const sel = $('#lang');
  for (const [code, label] of [['en', 'English'], ['bn', 'বাংলা'], ['hi', 'हिन्दी']]) {
    const o = el('option', null, label); o.value = code; if (code === lang) o.selected = true; sel.append(o);
  }
  sel.onchange = () => setLang(sel.value);
  const home = $('#home'); if (home) home.href = '../index.html';
  render();
  if (new URLSearchParams(location.search).get('demo')) setTimeout(runDemo, 50);
});

/* ---- motion: scroll reveals, header, press feedback ---- */
(() => {
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SEL = '.file,.result,.settings,.drop,.intro,.privacy,.layout>aside,.queuehead,.empty,.presetinfo,.card,.quickcard';
  const io = (!reduce && 'IntersectionObserver' in window) ? new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -6% 0px' }) : null;
  let i = 0;
  const mark = () => {
    document.querySelectorAll(SEL).forEach((el) => {
      if (el.dataset.rv) return;
      el.dataset.rv = '1';
      if (reduce || !io) { el.classList.add('in'); return; }
      el.classList.add('reveal');
      el.style.transitionDelay = Math.min((i++ % 6) * 45, 270) + 'ms';
      io.observe(el);
    });
  };
  const start = () => { mark(); };
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
  setTimeout(start, 400);
  if ('MutationObserver' in window) new MutationObserver(() => mark()).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('scroll', () => {
    const h = document.querySelector('header');
    if (h) h.classList.toggle('stuck', window.scrollY > 12);
  }, { passive: true });
})();

/* ---- theme preview: ?theme=a|b|c loads a design direction on top ---- */
(() => {
  const th = new URLSearchParams(location.search).get('theme');
  if (!th || !/^[abc]$/.test(th)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = (location.pathname.includes('/tools/') ? '../' : '') + 'theme-' + th + '.css';
  document.head.append(l);
})();

/* the hub has its own search; drop the duplicate in the sidebar */
if (document.querySelector('#hubsearch')) { const n = document.querySelector('#navsearch'); if (n && n.closest('.searchwrap')) n.closest('.searchwrap').remove(); }
