import * as E from './engine.js';
import { presets, pdfPresets } from './presets.js';

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const FORMATS = [
  { v: 'image/jpeg', label: 'JPG' }, { v: 'image/png', label: 'PNG' }, { v: 'image/webp', label: 'WebP' },
];
const presetOptions = presets.map((p) => ({ v: p.id, label: p.label }));

export const cats = [
  { id: 'image', name: 'Images', nameBn: 'ছবি', nameHi: 'तस्वीरें' },
  { id: 'pdf', name: 'PDF', nameBn: 'পিডিএফ', nameHi: 'पीडीएफ' },
  { id: 'media', name: 'Audio & video', nameBn: 'অডিও ও ভিডিও', nameHi: 'ऑडियो और वीडियो' },
  { id: 'utilities', name: 'Everyday', nameBn: 'প্রতিদিনের', nameHi: 'रोज़मर्रा' },
  { id: 'dev', name: 'Developer', nameBn: 'ডেভেলপার', nameHi: 'डेवलपर' },
  { id: 'design', name: 'Design', nameBn: 'ডিজাইন', nameHi: 'डिज़ाइन' },
  { id: 'business', name: 'Business', nameBn: 'ব্যবসা', nameHi: 'बिज़नेस' },
  { id: 'files', name: 'Files', nameBn: 'ফাইল', nameHi: 'फ़ाइलें' },
  { id: 'data', name: 'Data', nameBn: 'ডেটা', nameHi: 'डेटा' },
  { id: 'text', name: 'Text', nameBn: 'লেখা', nameHi: 'टेक्स्ट' },
  { id: 'forms', name: 'Exam forms', nameBn: 'পরীক্ষার ফর্ম', nameHi: 'परीक्षा फॉर्म' },
];

function out(name, blob, note) { return { name, blob, note }; }
function pdfBytes(bytes, name, note) { return out(name, E.toBlob(bytes, 'application/pdf'), note); }

export const tools = [
  /* ---------------- IMAGES ---------------- */
  {
    slug: 'resize-image', cat: 'image', name: 'Resize image', nameBn: 'ছবির মাপ বদলান', nameHi: 'तस्वीर का साइज़ बदलें',
    desc: 'Set a width, height or both. Keeps the shape, pads to a frame, or fills it.',
    descBn: 'চওড়া/উচ্চতা দিন। অনুপাত রাখুন, সাদা ফ্রেমে বসান বা ভরে দিন।',
    descHi: 'चौड़ाई/ऊँचाई दें। अनुपात रखें, सफ़ेद फ्रेम में बैठाएँ या भरें।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'width', label: 'Width (px)', type: 'number', placeholder: 'e.g. 600' },
      { name: 'height', label: 'Height (px)', type: 'number', placeholder: 'e.g. 800' },
      { name: 'fit', label: 'Fit', type: 'select', value: 'contain', options: [{ v: 'contain', label: 'Fit inside (white padding)' }, { v: 'cover', label: 'Fill and crop edges' }, { v: 'stretch', label: 'Stretch' }] },
      { name: 'format', label: 'Format', type: 'select', value: 'image/jpeg', options: FORMATS },
      { name: 'maxKB', label: 'Also compress to max KB (optional)', type: 'number', placeholder: 'e.g. 50' },
      { name: 'bg', label: 'Padding colour', type: 'color', value: '#ffffff' },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        let w = opts.width ? +opts.width : 0, h = opts.height ? +opts.height : 0;
        if (!w && !h) throw new Error('Enter a width or a height.');
        const ratio = img.naturalHeight / img.naturalWidth;
        if (w && !h) h = Math.round(w * ratio);
        if (h && !w) w = Math.round(h / ratio);
        let c = E.drawImage(img, { width: w, height: h, fit: opts.fit, bg: opts.bg });
        let blob = await E.canvasToBlob(c, opts.format, 0.92);
        let note = `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`;
        if (opts.maxKB) {
          const r = await E.compressToMax(c, { maxKB: +opts.maxKB, format: opts.format, bg: opts.bg });
          blob = r.blob; note = `${r.width}×${r.height} · ${E.fmtKB(blob.size)} (limit ${opts.maxKB} KB)`;
        }
        res.push(out(E.baseName(f.name) + '-' + c.width + 'x' + c.height + '.' + EXT[opts.format], blob, note));
      }
      return res;
    },
  },
  {
    slug: 'crop-image', cat: 'image', name: 'Crop image', nameBn: 'ছবি ক্রপ করুন', nameHi: 'तस्वीर क्रॉप करें',
    desc: 'Drag a box on the photo and keep only that part. One photo at a time.',
    descBn: 'ছবির উপর বক্স টেনে শুধু ওই অংশ রাখুন। একবারে একটা ছবি।',
    descHi: 'फ़ोटो पर बॉक्स खींचकर सिर्फ़ वही हिस्सा रखें। एक बार में एक तस्वीर।',
    accept: 'image/*', multiple: false, custom: 'crop',
    fields: [
      { name: 'format', label: 'Format', type: 'select', value: 'image/jpeg', options: FORMATS },
      { name: 'maxKB', label: 'Also compress to max KB (optional)', type: 'number' },
    ],
    async run({ files, opts }) {
      const f = files[0]; const img = await E.loadImage(f);
      if (!opts.cropRect) throw new Error('Drag a box on the preview first.');
      const c = E.cropCanvas(img, opts.cropRect, { format: opts.format, bg: '#ffffff' });
      let blob = await E.canvasToBlob(c, opts.format, 0.92);
      let note = `cropped to ${c.width}×${c.height} · ${E.fmtKB(blob.size)}`;
      if (opts.maxKB) { const r = await E.compressToMax(c, { maxKB: +opts.maxKB, format: opts.format, bg: '#ffffff' }); blob = r.blob; note = `${r.width}×${r.height} · ${E.fmtKB(blob.size)} (limit ${opts.maxKB} KB)`; }
      return [out(E.baseName(f.name) + '-crop.' + EXT[opts.format], blob, note)];
    },
  },
  {
    slug: 'rotate-image', cat: 'image', name: 'Rotate & flip', nameBn: 'ঘোরান ও উল্টান', nameHi: 'घुमाएँ और पलटें',
    desc: 'Turn a sideways scan upright, or mirror it.',
    descBn: 'বাঁকা স্ক্যান সোজা করুন বা মিরর করুন।',
    descHi: 'तिरछा स्कैन सीधा करें या मिरर करें।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'rotate', label: 'Rotate', type: 'select', value: '90', options: [{ v: '90', label: '90° clockwise' }, { v: '180', label: '180°' }, { v: '270', label: '90° anticlockwise' }] },
      { name: 'flipH', label: 'Mirror left-right', type: 'check' },
      { name: 'flipV', label: 'Flip upside down', type: 'check' },
      { name: 'format', label: 'Format', type: 'select', value: 'image/jpeg', options: FORMATS },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const c = E.drawImage(img, { rotate: +opts.rotate, flipH: opts.flipH, flipV: opts.flipV, bg: '#ffffff' });
        const blob = await E.canvasToBlob(c, opts.format, 0.92);
        res.push(out(E.baseName(f.name) + '-rotated.' + EXT[opts.format], blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  {
    slug: 'compress-image', cat: 'image', name: 'Compress photo to KB', nameBn: 'ছবি KB-তে ছোট করুন', nameHi: 'फ़ोटो को KB में छोटा करें',
    desc: 'Hit an exact KB limit, or a range like 10–20 KB. Shrinks only when quality alone is not enough.',
    descBn: 'ঠিক KB সীমা বা ১০–২০ KB-এর মতো রেঞ্জে আনুন।',
    descHi: 'ठीक KB सीमा या 10–20 KB जैसी रेंज में लाएँ।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'preset', label: 'Exam preset (optional)', type: 'select', value: '', options: [{ v: '', label: 'No preset - my own numbers' }, ...presetOptions.filter((p) => p.v !== 'custom')] },
      { name: 'maxKB', label: 'Maximum KB', type: 'number', value: 50 },
      { name: 'minKB', label: 'Minimum KB (optional)', type: 'number', placeholder: 'e.g. 10' },
      { name: 'format', label: 'Format', type: 'select', value: 'image/jpeg', options: FORMATS },
    ],
    async run({ files, opts }) {
      const preset = presets.find((p) => p.id === opts.preset);
      const maxKB = preset ? preset.maxKB : +opts.maxKB;
      const minKB = preset ? preset.minKB : (+opts.minKB || 0);
      const format = preset ? preset.format : opts.format;
      if (!maxKB) throw new Error('Enter a maximum KB.');
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const px = (preset && preset.pxW && preset.pxH) ? { maxWidth: preset.pxW, maxHeight: preset.pxH } : {};
        const r = minKB ? await E.fitToRange(img, { minKB, maxKB, format, ...px })
          : await E.compressToMax(img, { maxKB, format });
        const grew = r.scale > 1.05 ? ` · enlarged ${r.scale.toFixed(1)}x to reach ${minKB} KB` : '';
        const note = `${r.width}×${r.height}` + (minKB ? ` · target ${minKB}-${maxKB} KB` : ` · limit ${maxKB} KB`) + grew;
        const name = (preset ? preset.id : E.baseName(f.name) + '-small') + '.' + EXT[format];
        const item = out(name, r.blob, note);
        item.sizeRule = { minKB, maxKB };
        item.px = [r.width, r.height];
        if (preset && preset.pxW && preset.pxH) item.dimRule = { w: preset.pxW, h: preset.pxH, rule: preset.pxRule || 'preferred', srcW: r.srcW, srcH: r.srcH, capped: !!r.capped, underMin: !!r.underMin };
        if (r.overLimit) item.smallestKB = Math.round(r.blob.size / 1024);
        res.push(item);
      }
      return res;
    },
  },
  {
    slug: 'images-to-pdf', cat: 'image', name: 'Images to PDF', nameBn: 'ছবি থেকে PDF', nameHi: 'तस्वीरों से PDF',
    desc: 'One photo or scan per page. Drag them in the order you want.',
    descBn: 'প্রতি পাতায় একটা ছবি। যে ক্রমে চান সেভাবে দিন।',
    descHi: 'हर पन्ने पर एक तस्वीर। जिस क्रम में चाहें दें।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'pageSize', label: 'Page size', type: 'select', value: 'a4', options: [{ v: 'a4', label: 'A4 portrait' }, { v: 'a4-landscape', label: 'A4 landscape' }, { v: 'fit', label: 'Page fits the image' }] },
      { name: 'margin', label: 'Margin (pt)', type: 'number', value: 18 },
      { name: 'quality', label: 'Image quality', type: 'select', value: '0.92', options: [{ v: '0.92', label: 'High' }, { v: '0.8', label: 'Medium' }, { v: '0.65', label: 'Small file' }] },
    ],
    async run({ files, opts, log }) {
      const items = [];
      for (const f of files) { log('Reading ' + f.name); items.push({ image: await E.loadImage(f) }); }
      const bytes = await E.imagesToPdf(items, { pageSize: opts.pageSize, margin: +opts.margin, quality: +opts.quality });
      return [pdfBytes(bytes, 'images-' + items.length + '-pages.pdf', items.length + ' page(s) · ' + E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'photo-signature-sheet', cat: 'image', name: 'Photo + signature sheet', nameBn: 'ছবি + সই শিট', nameHi: 'फ़ोटो + हस्ताक्षर शीट',
    desc: 'Print your photo and signature together on one A4 sheet.',
    descBn: 'এক A4 পাতায় ছবি আর সই একসাথে প্রিন্ট করুন।',
    descHi: 'एक A4 पन्ने पर फ़ोटो और हस्ताक्षर साथ प्रिंट करें।',
    accept: 'image/*', multiple: false, slots: [{ id: 'photo', label: 'Photo' }, { id: 'signature', label: 'Signature' }],
    fields: [
      { name: 'name', label: 'Name (optional)', type: 'text' },
      { name: 'date', label: 'Date (optional)', type: 'text' },
      { name: 'format', label: 'Save as', type: 'select', value: 'image/jpeg', options: [{ v: 'image/jpeg', label: 'JPG' }, { v: 'image/png', label: 'PNG' }] },
    ],
    async run({ slots, opts }) {
      const c = await E.photoSignatureSheet({ photo: slots.photo, signature: slots.signature, name: opts.name, date: opts.date });
      const blob = await E.canvasToBlob(c, opts.format, 0.92);
      return [out('photo-signature-sheet.' + EXT[opts.format], blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`)];
    },
  },

  /* ---------------- IMAGES (B4 studio) ---------------- */
  {
    slug: 'photo-text', cat: 'image', name: 'Write on a photo', nameBn: 'ছবির উপর লিখুন', nameHi: 'तस्वीर पर लिखें',
    desc: 'Put a heading on the picture and a caption band along the bottom, the way notice boards and forms expect.',
    descBn: 'ছবির উপরে শিরোনাম আর নিচে ক্যাপশন বসান, নোটিশ বোর্ড বা ফর্মের মতো।',
    descHi: 'तस्वीर पर शीर्षक और नीचे कैप्शन पट्टी लगाएँ, जैसे नोटिस बोर्ड या फ़ॉर्म में होता है।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'text', label: 'Heading on the picture', type: 'text', placeholder: 'e.g. Site visit, 9 December' },
      { name: 'position', label: 'Where the heading sits', type: 'select', value: 'bottom-center', options: [
        { v: 'top-left', label: 'Top left' }, { v: 'top-center', label: 'Top centre' }, { v: 'top-right', label: 'Top right' },
        { v: 'middle-left', label: 'Middle left' }, { v: 'middle-center', label: 'Middle' }, { v: 'middle-right', label: 'Middle right' },
        { v: 'bottom-left', label: 'Bottom left' }, { v: 'bottom-center', label: 'Bottom centre' }, { v: 'bottom-right', label: 'Bottom right' },
      ] },
      { name: 'caption', label: 'Caption band at the bottom', type: 'text', placeholder: 'e.g. Photo taken by Arindam Sarkar' },
      { name: 'captionBg', label: 'Band colour', type: 'color', value: '#000000' },
      { name: 'captionColor', label: 'Caption text colour', type: 'color', value: '#ffffff' },
      { name: 'color', label: 'Heading colour', type: 'color', value: '#ffffff' },
      { name: 'size', label: 'Heading size (blank for automatic)', type: 'number' },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const c = E.addTextToImage(img, { text: opts.text, caption: opts.caption, position: opts.position, size: opts.size ? +opts.size : null, color: opts.color, captionBg: opts.captionBg, captionColor: opts.captionColor });
        const blob = await E.canvasToBlob(c, 'image/jpeg', 0.92);
        res.push(out(E.baseName(f.name) + '-written.jpg', blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  {
    slug: 'screenshot-studio', cat: 'image', name: 'Make a screenshot look good', nameBn: 'স্ক্রিনশট সুন্দর করুন', nameHi: 'स्क्रीनशॉट सुंदर बनाएँ',
    desc: 'Put a screenshot on a coloured background with padding, rounded corners and a soft shadow, ready for a report or a post.',
    descBn: 'স্ক্রিনশটকে রঙিন ব্যাকগ্রাউন্ডে বসান, প্যাডিং, গোল কোণা আর নরম ছায়াসহ - রিপোর্ট বা পোস্টের জন্য।',
    descHi: 'स्क्रीनशॉट को रंगीन बैकग्राउंड पर रखें, पैडिंग, गोल कोने और नरम छाया के साथ - रिपोर्ट या पोस्ट के लिए।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'back', label: 'Background', type: 'select', value: 'teal', options: [
        { v: 'teal', label: 'Teal' }, { v: 'sunset', label: 'Sunset' }, { v: 'slate', label: 'Slate' }, { v: 'mint', label: 'Mint' }, { v: 'paper', label: 'Paper' }, { v: 'night', label: 'Night' },
      ] },
      { name: 'padding', label: 'Space around it (%)', type: 'number', value: 8 },
      { name: 'radius', label: 'Rounded corners', type: 'number', value: 14 },
      { name: 'bar', label: 'Add a window bar with three dots', type: 'select', value: 'no', options: [{ v: 'no', label: 'No' }, { v: 'yes', label: 'Yes' }] },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const c = E.screenshotStudio(img, { back: opts.back, padding: +opts.padding, radius: +opts.radius, bar: opts.bar === 'yes' });
        const blob = await E.canvasToBlob(c, 'image/png');
        res.push(out(E.baseName(f.name) + '-studio.png', blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  {
    slug: 'meme-maker', cat: 'image', name: 'Meme text', nameBn: 'মিম লেখা', nameHi: 'मीम टेक्स्ट',
    desc: 'Big outlined words at the top and bottom of a picture.',
    descBn: 'ছবির উপরে-নিচে বড় সাদা লেখা কালো ধারসহ।',
    descHi: 'तस्वीर के ऊपर-नीचे बड़ा सफ़ेद लिखा, काली धार के साथ।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'top', label: 'Top words', type: 'text', placeholder: 'e.g. WHEN THE FORM SAYS' },
      { name: 'bottom', label: 'Bottom words', type: 'text', placeholder: 'e.g. UPLOAD BELOW 20 KB' },
      { name: 'size', label: 'Text size (blank for automatic)', type: 'number' },
      { name: 'color', label: 'Text colour', type: 'color', value: '#ffffff' },
      { name: 'outline', label: 'Outline colour', type: 'color', value: '#000000' },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const c = E.memeImage(img, { top: opts.top, bottom: opts.bottom, size: opts.size ? +opts.size : null, color: opts.color, outline: opts.outline });
        const blob = await E.canvasToBlob(c, 'image/jpeg', 0.92);
        res.push(out(E.baseName(f.name) + '-meme.jpg', blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  {
    slug: 'device-mockup', cat: 'image', name: 'Put a screenshot in a device', nameBn: 'স্ক্রিনশট ডিভাইসে বসান', nameHi: 'स्क्रीनशॉट डिवाइस में लगाएँ',
    desc: 'Frame a picture inside a browser window, a laptop, a phone, a Windows window or a Mac window.',
    descBn: 'ছবিকে ব্রাউজার, ল্যাপটপ, ফোন, উইন্ডোজ বা ম্যাক উইন্ডোর ভিতরে বসান।',
    descHi: 'तस्वीर को ब्राउज़र, लैपटॉप, फ़ोन, विंडोज़ या मैक विंडो के अंदर लगाएँ।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'device', label: 'Frame', type: 'select', value: 'browser', options: [
        { v: 'browser', label: 'Browser window' }, { v: 'laptop', label: 'Laptop' }, { v: 'phone', label: 'Phone' }, { v: 'windows', label: 'Windows window' }, { v: 'macos', label: 'Mac window' },
      ] },
      { name: 'back', label: 'Outside colour', type: 'color', value: '#eef2f1' },
      { name: 'padding', label: 'Frame thickness (%)', type: 'number', value: 6 },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const c = E.deviceMockup(img, { device: opts.device, back: opts.back, padding: +opts.padding });
        const blob = await E.canvasToBlob(c, 'image/png');
        res.push(out(E.baseName(f.name) + '-' + opts.device + '.png', blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  /* ---------------- IMAGES (B5 icons and info) ---------------- */
  {
    slug: 'app-icon', cat: 'image', name: 'Icon from a letter or emoji', nameBn: 'অক্ষর বা ইমোজি থেকে আইকন', nameHi: 'अक्षर या इमोजी से आइकन',
    desc: 'Type one letter or paste an emoji and get a full icon set: nine PNG sizes plus a Windows .ico, zipped.',
    descBn: 'একটি অক্ষর লিখুন বা ইমোজি দিন, পুরো আইকন সেট পাবেন: নয়টি PNG মাপ আর একটি .ico, ZIP-এ।',
    descHi: 'एक अक्षर लिखें या इमोजी दें, पूरा आइकन सेट मिलेगा: नौ PNG साइज़ और एक .ico, ZIP में।',
    accept: 'image/*', multiple: false, noFiles: true,
    textInput: 'Letter or emoji (one or two characters)',
    textPlaceholder: 'A',
    fields: [
      { name: 'bg', label: 'Background colour', type: 'color', value: '#087f70' },
      { name: 'color', label: 'Letter colour', type: 'color', value: '#ffffff' },
      { name: 'radius', label: 'Rounded corners (%)', type: 'number', value: 22 },
    ],
    async run({ opts }) {
      const glyph = (opts.text || 'A').trim().slice(0, 2) || 'A';
      const master = E.iconFromLetter(glyph, { bg: opts.bg, color: opts.color, size: 512, radius: +opts.radius });
      const pngs = await E.iconSet(master);
      const ico = E.icoEncode(pngs.filter((p) => p.size <= 256));
      const entries = pngs.map((p) => ({ name: 'icon-' + p.size + '.png', bytes: p.bytes }));
      entries.push({ name: 'favicon.ico', bytes: ico });
      const zip = E.zipFiles(entries);
      const res = [out('app-icon.zip', E.toBlob(zip, 'application/zip'), pngs.length + ' PNG icons plus favicon.ico · ' + E.fmtKB(zip.length))];
      const big = pngs[pngs.length - 1];
      res.push(out('icon-512.png', E.toBlob(big.bytes, 'image/png'), '512 x 512 preview'));
      return res;
    },
  },
  {
    slug: 'image-info', cat: 'image', name: 'What is inside this image', nameBn: 'এই ছবিতে কী আছে', nameHi: 'इस तस्वीर में क्या है',
    desc: 'Pixels, aspect ratio, size on disk, average colour, see-through areas, plus a base64 copy and an ASCII art version.',
    descBn: 'পিক্সেল, অনুপাত, ফাইলের মাপ, গড় রঙ, স্বচ্ছ অংশ, সাথে base64 কপি আর ASCII ছবি।',
    descHi: 'पिक्सेल, अनुपात, फ़ाइल का आकार, औसत रंग, पारदर्शी हिस्से, साथ में base64 कॉपी और ASCII तस्वीर।',
    accept: 'image/*', multiple: false,
    fields: [
      { name: 'asciiWidth', label: 'ASCII width (characters)', type: 'number', value: 90 },
      { name: 'base64', label: 'Also make a base64 text file', type: 'select', value: 'yes', options: [{ v: 'yes', label: 'Yes' }, { v: 'no', label: 'No, it can be huge' }] },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const img = await E.loadImage(f);
      const res = [];
      const report = E.imageReport(img, f);
      const rb = E.toBlob(new TextEncoder().encode(report), 'text/plain');
      res.push(out(E.baseName(f.name) + '-info.txt', rb, 'dimensions, ratio, colour · ' + E.fmtKB(rb.size)));
      const art = E.asciiArt(img, { width: +opts.asciiWidth || 90 });
      const ab = E.toBlob(new TextEncoder().encode(art), 'text/plain');
      res.push(out(E.baseName(f.name) + '-ascii.txt', ab, art.split('\n').length + ' lines of ASCII art'));
      if (opts.base64 === 'yes') {
        const b64 = await E.toBase64Text(f, f.name);
        const bb = E.toBlob(new TextEncoder().encode(b64), 'text/plain');
        res.push(out(E.baseName(f.name) + '-base64.txt', bb, 'data URL · ' + E.fmtKB(bb.size)));
      }
      return res;
    },
  },
  {
    slug: 'signature-clean', cat: 'image', name: 'Clean a photographed signature', nameBn: 'ছবি তোলা সই পরিষ্কার করুন', nameHi: 'खींची हुई तस्वीर से हस्ताक्षर साफ़ करें',
    desc: 'Turn a phone photo of a signature into black ink on pure white, trimmed to the ink, ready for a form.',
    descBn: 'ফোনে তোলা সইয়ের ছবিকে সাদা কাগজে কালো কালিতে বদলান, কালির মাপে কাটা, ফর্মের জন্য তৈরি।',
    descHi: 'फ़ोन से खींची हस्ताक्षर की तस्वीर को सफ़ेद कागज़ पर काली स्याही में बदलें, स्याही के नाप पर कटा, फ़ॉर्म के लिए तैयार।',
    accept: 'image/*', multiple: false,
    fields: [
      { name: 'threshold', label: 'Ink sensitivity (0.2 light pencil, 0.8 dark pen)', type: 'number', value: 0.62 },
      { name: 'trim', label: 'Trim the empty paper away', type: 'select', value: 'yes', options: [{ v: 'yes', label: 'Yes' }, { v: 'no', label: 'No' }] },
      { name: 'format', label: 'Save as', type: 'select', value: 'image/png', options: [{ v: 'image/png', label: 'PNG (sharpest)' }, { v: 'image/jpeg', label: 'JPG (smaller)' }] },
    ],
    warn: 'A signature cut to pure black and white cannot be shaded. If the pen was faint, raise the sensitivity and check the result before sending it anywhere.',
    async run({ files, opts }) {
      const f = files[0];
      const img = await E.loadImage(f);
      const r = E.cleanSignature(img, { threshold: +opts.threshold || 0.62, trim: opts.trim === 'yes' });
      const blob = await E.canvasToBlob(r.canvas, opts.format, 0.92);
      const ext = opts.format === 'image/png' ? 'png' : 'jpg';
      return [out(E.baseName(f.name) + '-clean.' + ext, blob, `${r.canvas.width}×${r.canvas.height}` + (r.trimmed ? ' · trimmed to the ink' : '') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'placeholder', cat: 'image', name: 'Blank placeholder image', nameBn: 'ফাঁকা প্লেসহোল্ডার ছবি', nameHi: 'खाली प्लेसहोल्डर तस्वीर',
    desc: 'A plain image of any size with your words in the middle, for a mock-up or a missing photo slot.',
    descBn: 'যে কোনো মাপের সাধারণ ছবি, মাঝখানে আপনার লেখা - মক-আপ বা খালি জায়গার জন্য।',
    descHi: 'किसी भी साइज़ की सादी तस्वीर, बीच में आपका लिखा - मॉक-अप या खाली जगह के लिए।',
    accept: 'image/*', multiple: false, noFiles: true,
    textInput: 'Words in the middle (leave empty to show the size)',
    textPlaceholder: '800 × 600',
    fields: [
      { name: 'width', label: 'Width in pixels', type: 'number', value: 800 },
      { name: 'height', label: 'Height in pixels', type: 'number', value: 600 },
      { name: 'bg', label: 'Background', type: 'color', value: '#e6eeeb' },
      { name: 'color', label: 'Text colour', type: 'color', value: '#0b3d2e' },
      { name: 'radius', label: 'Rounded corners (%)', type: 'number', value: 0 },
      { name: 'grid', label: 'Faint grid lines', type: 'select', value: 'no', options: [{ v: 'no', label: 'No' }, { v: 'yes', label: 'Yes' }] },
    ],
    async run({ opts }) {
      const c = E.placeholderImage({ width: +opts.width, height: +opts.height, bg: opts.bg, color: opts.color, text: (opts.text || '').trim(), radius: +opts.radius, grid: opts.grid === 'yes' });
      const blob = await E.canvasToBlob(c, 'image/png');
      return [out('placeholder-' + c.width + 'x' + c.height + '.png', blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`)];
    },
  },
  {
    slug: 'colour-blind-check', cat: 'image', name: 'Colour blindness check', nameBn: 'রঙ দেখার পরীক্ষা', nameHi: 'रंग दृष्टि जाँच',
    desc: 'See a chart or a poster the way red-blind, green-blind and blue-blind readers see it, all four in one image.',
    descBn: 'একটি চার্ট বা পোস্টার লাল-অন্ধ, সবুজ-অন্ধ আর নীল-অন্ধ চোখে কেমন দেখায় - চারটি একসাথে।',
    descHi: 'कोई चार्ट या पोस्टर लाल-अंध, हरे-अंध और नीले-अंध पाठकों को कैसा दिखता है - चारों एक तस्वीर में।',
    accept: 'image/*', multiple: false,
    fields: [],
    warn: 'This is a good enough check for charts and posters, not a medical test.',
    async run({ files }) {
      const f = files[0];
      const img = await E.loadImage(f);
      const c = E.colourBlindSheet(img);
      const blob = await E.canvasToBlob(c, 'image/png');
      return [out(E.baseName(f.name) + '-colour-check.png', blob, `${c.width}×${c.height} · four views · ${E.fmtKB(blob.size)}`)];
    },
  },
  {
    slug: 'layout-studio', cat: 'image', name: 'Join, split or shape photos', nameBn: 'ছবি জোড়া, ভাগ বা আকৃতি দিন', nameHi: 'तस्वीरें जोड़ें, बाँटें या आकार दें',
    desc: 'Contact sheet, sprite strip, split into a grid, circle crop or rounded corners, all in one tool.',
    descBn: 'কনট্যাক্ট শিট, স্প্রাইট স্ট্রিপ, গ্রিডে ভাগ, গোল ক্রপ বা গোল কোণা - সব এক টুলে।',
    descHi: 'कॉन्टैक्ट शीट, स्प्राइट स्ट्रिप, ग्रिड में बाँटना, गोल क्रॉप या गोल कोने - सब एक टूल में।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', value: 'contact', options: [
        { v: 'contact', label: 'Contact sheet (grid of all photos)' }, { v: 'sprite', label: 'Sprite strip (side by side, no gaps)' },
        { v: 'split', label: 'Split one photo into a grid' }, { v: 'circle', label: 'Circle crop' }, { v: 'rounded', label: 'Rounded corners' },
      ] },
      { name: 'cols', label: 'Columns (contact sheet)', type: 'number', value: 3 },
      { name: 'cell', label: 'Largest cell width in pixels', type: 'number', value: 400 },
      { name: 'gap', label: 'Gap in pixels', type: 'number', value: 12 },
      { name: 'grid', label: 'Grid to split into', type: 'select', value: '2x2', options: [{ v: '2x2', label: '2 x 2' }, { v: '3x3', label: '3 x 3' }, { v: '2x3', label: '2 x 3' }, { v: '4x4', label: '4 x 4' }, { v: '1x2', label: '1 x 2 (top and bottom)' }, { v: '2x1', label: '2 x 1 (left and right)' }] },
      { name: 'radius', label: 'Corner roundness (%)', type: 'number', value: 25 },
      { name: 'bg', label: 'Background', type: 'color', value: '#ffffff' },
    ],
    async run({ files, opts }) {
      const items = [];
      for (const f of files) items.push(await E.loadImage(f));
      const made = await E.layoutImages(items, { mode: opts.mode, cols: +opts.cols, gap: +opts.gap, cell: +opts.cell, bg: opts.bg, radius: +opts.radius, grid: opts.grid });
      const res = [];
      for (const m of made) {
        const blob = await E.canvasToBlob(m.canvas, m.canvas.width * m.canvas.height > 2000000 || opts.mode === 'circle' || opts.mode === 'rounded' ? 'image/png' : 'image/jpeg', 0.92);
        const ext = blob.type === 'image/png' ? 'png' : 'jpg';
        res.push(out(E.baseName(files[0].name) + '-' + m.name + '.' + ext, blob, `${m.canvas.width}×${m.canvas.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  {
    slug: 'crop-ratio', cat: 'image', name: 'Crop to a fixed shape', nameBn: 'নির্দিষ্ট অনুপাতে কাটুন', nameHi: 'तय अनुपात में काटें',
    desc: 'Square, 4:3, 16:9, portrait, or a passport 35x45, from the middle, the top or the bottom.',
    descBn: 'বর্গাকার, ৪:৩, ১৬:৯, খাড়া, বা পাসপোর্ট ৩৫x৪৫ - মাঝ, উপর বা নিচ থেকে।',
    descHi: 'वर्ग, 4:3, 16:9, खड़ा, या पासपोर्ट 35x45 - बीच, ऊपर या नीचे से।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'ratio', label: 'Shape', type: 'select', value: '1:1', options: [
        { v: '1:1', label: 'Square (1:1)' }, { v: '4:3', label: 'Photo (4:3)' }, { v: '3:4', label: 'Portrait (3:4)' },
        { v: '16:9', label: 'Wide (16:9)' }, { v: '9:16', label: 'Story (9:16)' }, { v: '3:2', label: 'Camera (3:2)' }, { v: '35:45', label: 'Passport (35:45)' },
      ] },
      { name: 'focus', label: 'Which part to keep', type: 'select', value: 'center', options: [{ v: 'center', label: 'The middle' }, { v: 'top', label: 'The top' }, { v: 'bottom', label: 'The bottom' }, { v: 'left', label: 'The left' }, { v: 'right', label: 'The right' }] },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const c = E.cropToRatio(img, { ratio: opts.ratio, focus: opts.focus });
        const blob = await E.canvasToBlob(c, 'image/jpeg', 0.92);
        res.push(out(E.baseName(f.name) + '-cropped.jpg', blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  /* ---------------- PDF ---------------- */
  {
    slug: 'merge-pdf', cat: 'pdf', name: 'Merge PDFs', nameBn: 'PDF জোড়া লাগান', nameHi: 'PDF जोड़ें',
    desc: 'Join several PDFs into one, in the order you add them.',
    descBn: 'কয়েকটা PDF একসাথে করুন, যে ক্রমে দেবেন সেই ক্রমে।',
    descHi: 'कई PDF एक साथ करें, जिस क्रम में देंगे उसी में।',
    accept: 'application/pdf', multiple: true,
    fields: [{ name: 'sort', label: 'Order', type: 'select', value: 'added', options: [{ v: 'added', label: 'Order I added them' }, { v: 'name', label: 'File name A–Z' }] }],
    async run({ files, opts }) {
      const list = opts.sort === 'name' ? [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : files;
      const arr = [];
      for (const f of list) arr.push(await E.toBytes(f));
      const bytes = await E.mergePdfs(arr);
      return [pdfBytes(bytes, 'merged.pdf', list.length + ' PDFs joined · ' + E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'split-pdf', cat: 'pdf', name: 'Split PDF', nameBn: 'PDF ভাগ করুন', nameHi: 'PDF अलग करें',
    desc: 'Pull out pages or ranges into separate files.',
    descBn: 'পাতা বা রেঞ্জ আলাদা ফাইলে বের করুন।',
    descHi: 'पन्ने या रेंज अलग फ़ाइलों में निकालें।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'ranges', label: 'Pages (e.g. 1-3, 5, 8-10)', type: 'text', value: '1' },
      { name: 'pack', label: 'Output', type: 'select', value: 'each', options: [{ v: 'each', label: 'One file per range' }, { v: 'one', label: 'One file with everything' }] },
    ],
    async run({ files, opts }) {
      const f = files[0]; const bytes = await E.toBytes(f);
      const total = await E.pdfPageCount(bytes);
      const ranges = E.parseRanges(opts.ranges, total);
      const parts = await E.splitPdf(bytes, ranges, E.baseName(f.name));
      if (opts.pack === 'one' && parts.length > 1) {
        const merged = await E.mergePdfs(parts.map((p) => p.bytes));
        return [pdfBytes(merged, E.baseName(f.name) + '-selected.pdf', parts.length + ' ranges · ' + E.fmtKB(merged.length))];
      }
      return parts.map((p) => pdfBytes(p.bytes, p.name, E.fmtKB(p.bytes.length)));
    },
  },
  {
    slug: 'compress-pdf', cat: 'pdf', name: 'Compress PDF to KB', nameBn: 'PDF KB-তে ছোট করুন', nameHi: 'PDF को KB में छोटा करें',
    desc: 'Bring a PDF under a KB limit by rebuilding its pages as images.',
    descBn: 'পাতাগুলো ছবি করে PDF নির্দিষ্ট KB-র নিচে আনুন।',
    descHi: 'पन्नों को तस्वीर बनाकर PDF को तय KB से नीचे लाएँ।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'preset', label: 'Certificate preset (optional)', type: 'select', value: '', options: [{ v: '', label: 'No preset - my own limit' }, ...pdfPresets.map((p) => ({ v: p.id, label: p.label }))] },
      { name: 'maxKB', label: 'Maximum KB', type: 'number', value: 200 },
    ],
    warn: 'This turns pages into images: selectable text, links and form fields are lost. Check readability before uploading.',
    async run({ files, opts, log }) {
      const f = files[0]; const bytes = await E.toBytes(f);
      const p = pdfPresets.find((x) => x.id === opts.preset);
      const maxKB = p ? p.maxKB : +opts.maxKB;
      const r = await E.compressPdfToMax(bytes, {
        maxKB,
        onPage: (s) => log(`Attempt ${s.pass} of up to ${s.passes} · page ${s.page} of ${s.total} at ${s.dpi} dpi`, (s.pass - 1 + s.page / s.total) / s.passes),
        onStep: (s) => log(`Attempt ${s.pass} of up to ${s.passes} · ${s.dpi} dpi · ${E.fmtKB(s.size)}`, s.pass / s.passes),
      });
      const name = p ? p.id + '.pdf' : E.baseName(f.name) + '-small.pdf';
      const box = r.pageBox ? ` · page kept at ${Math.round(r.pageBox[0])}×${Math.round(r.pageBox[1])} pt` : '';
      const item = pdfBytes(r.bytes, name, `${E.fmtKB(r.bytes.length)} at ${r.dpi} dpi` + box);
      item.sizeRule = { minKB: p ? p.minKB : 0, maxKB };
      return [item];
    },
  },
  {
    slug: 'pdf-to-jpg', cat: 'pdf', name: 'PDF to images (JPG, PNG, WebP)', nameBn: 'PDF থেকে ছবি (JPG, PNG, WebP)', nameHi: 'PDF से तस्वीरें (JPG, PNG, WebP)',
    desc: 'Turn PDF pages into images, or a ZIP of images. One page at high resolution makes a clean screenshot.',
    descBn: 'PDF-এর পাতা ছবিতে, বা ছবিগুলোর ZIP। একটি পাতা বেশি রেজোলিউশনে নিলে পরিষ্কার স্ক্রিনশট হয়।',
    descHi: 'PDF के पन्ने तस्वीरों में, या तस्वीरों की ZIP। एक पन्ना ज़्यादा रेज़ोल्यूशन पर साफ़ स्क्रीनशॉट देता है।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'dpi', label: 'Resolution', type: 'select', value: '150', options: [{ v: '96', label: '96 dpi (screen)' }, { v: '150', label: '150 dpi' }, { v: '200', label: '200 dpi (sharp)' }, { v: '300', label: '300 dpi (print, or a screenshot)' }] },
      { name: 'format', label: 'Format', type: 'select', value: 'image/jpeg', options: [{ v: 'image/jpeg', label: 'JPG' }, { v: 'image/png', label: 'PNG' }, { v: 'image/webp', label: 'WebP' }] },
      { name: 'pages', label: 'Pages (blank for all)', type: 'text', placeholder: 'e.g. 1 or 1-3,5' },
    ],
    async run({ files, opts, log }) {
      const f = files[0]; const bytes = await E.toBytes(f);
      const total = await E.pdfPageCount(bytes);
      const list = opts.pages && opts.pages.trim() ? E.parseRanges(opts.pages, total).flatMap((r) => { const a = []; for (let i = r.from; i <= r.to; i++) a.push(i); return a; }) : null;
      const imgs = await E.pdfToImages(bytes, { dpi: +opts.dpi, format: opts.format, pages: list, onPage: (n, t) => log(`Page ${n} of ${t}`, t ? n / t : undefined) });
      /* one row per image only: the page's own "Download all" already zips them, and a zip row here
         would be counted and sized twice. */
      return imgs.map((i) => out(i.name, i.blob, E.fmtKB(i.blob.size)));
    },
  },
  {
    slug: 'remove-metadata', cat: 'pdf', name: 'Remove metadata', nameBn: 'মেটাডেটা মুছুন', nameHi: 'मेटाडेटा हटाएँ',
    desc: 'Strip hidden camera, location and document details. Works on photos and PDFs.',
    descBn: 'ক্যামেরা, লোকেশন আর ডকুমেন্টের লুকানো তথ্য মুছুন। ছবি ও PDF-এ।',
    descHi: 'कैमरा, लोकेशन और दस्तावेज़ की छिपी जानकारी हटाएँ। तस्वीरों और PDF पर।',
    accept: 'image/*,application/pdf', multiple: true,
    fields: [],
    async run({ files }) {
      const res = [];
      for (const f of files) {
        if (f.type === 'application/pdf' || E.extName(f.name) === 'pdf') {
          const bytes = await E.stripPdfMetadata(await E.toBytes(f));
          res.push(pdfBytes(bytes, E.baseName(f.name) + '-clean.pdf', 'title, author, producer and XMP cleared · ' + E.fmtKB(bytes.length)));
        } else {
          const img = await E.loadImage(f);
          const c = E.drawImage(img, { fit: 'stretch', bg: '#ffffff' });
          const isPng = f.type === 'image/png';
          const blob = await E.canvasToBlob(c, isPng ? 'image/png' : 'image/jpeg', 0.95);
          res.push(out(E.baseName(f.name) + '-clean.' + (isPng ? 'png' : 'jpg'), blob, 'EXIF, camera and GPS removed · ' + E.fmtKB(blob.size)));
        }
      }
      return res;
    },
  },
  {
    slug: 'watermark-pdf', cat: 'pdf', name: 'Watermark PDF', nameBn: 'PDF-এ ওয়াটারমার্ক', nameHi: 'PDF पर वॉटरमार्क',
    desc: 'Stamp text such as SAMPLE or DRAFT across every page.',
    descBn: 'প্রতিটা পাতায় SAMPLE বা DRAFT-এর মতো লেখা বসান।',
    descHi: 'हर पन्ने पर SAMPLE या DRAFT जैसा टेक्स्ट लगाएँ।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'text', label: 'Watermark text', type: 'text', value: 'SAMPLE' },
      { name: 'opacity', label: 'Opacity', type: 'select', value: '0.18', options: [{ v: '0.10', label: 'Light' }, { v: '0.18', label: 'Medium' }, { v: '0.30', label: 'Strong' }] },
      { name: 'size', label: 'Text size', type: 'number', value: 60 },
      { name: 'rotation', label: 'Angle', type: 'select', value: '45', options: [{ v: '45', label: '45°' }, { v: '0', label: 'Flat' }, { v: '-45', label: '-45°' }] },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const bytes = await E.watermarkPdf(await E.toBytes(f), { text: opts.text || 'SAMPLE', opacity: +opts.opacity, size: +opts.size, rotation: +opts.rotation });
      return [pdfBytes(bytes, E.baseName(f.name) + '-watermarked.pdf', E.fmtKB(bytes.length))];
    },
  },

  /* ---------------- FORMS ---------------- */
  {
    slug: 'exam-presets', cat: 'forms', name: 'Exam photo & signature', nameBn: 'পরীক্ষার ছবি ও সই', nameHi: 'परीक्षा फ़ोटो और हस्ताक्षर',
    desc: 'Pick a verified exam notice and get a file that matches its KB rule.',
    descBn: 'যাচাই করা বিজ্ঞপ্তি বেছে নিন, তার KB নিয়মে ফাইল তৈরি হবে।',
    descHi: 'सत्यापित सूचना चुनें, उसके KB नियम में फ़ाइल बनेगी।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'preset', label: 'Exam', type: 'select', value: presets[0].id, options: presetOptions },
      { name: 'minKB', label: 'Minimum KB (custom profile only)', type: 'number' },
      { name: 'maxKB', label: 'Maximum KB (custom profile only)', type: 'number' },
    ],
    async run({ files, opts }) {
      const p = presets.find((x) => x.id === opts.preset) || presets[0];
      const minKB = p.id === 'custom' ? (+opts.minKB || 0) : p.minKB;
      const maxKB = p.id === 'custom' ? +opts.maxKB : p.maxKB;
      if (!maxKB) throw new Error('Enter a maximum KB for the custom profile.');
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const px = (p.pxW && p.pxH) ? { maxWidth: p.pxW, maxHeight: p.pxH } : {};
        const r = await E.fitToRange(img, { minKB, maxKB, format: p.format, ...px });
        const ok = !r.overLimit && r.blob.size >= E.kb(minKB) && r.blob.size <= E.kb(maxKB);
        const grew = r.scale > 1.05 ? ` · enlarged ${r.scale.toFixed(1)}x to reach ${minKB} KB` : '';
        const item = out(p.id + '.jpg', r.blob, `${r.width}×${r.height}` + grew);
        item.sizeRule = { minKB, maxKB };
        item.px = [r.width, r.height];
        if (p.pxW && p.pxH) item.dimRule = { w: p.pxW, h: p.pxH, rule: p.pxRule || 'preferred', srcW: r.srcW, srcH: r.srcH, capped: !!r.capped, underMin: !!r.underMin };
        if (!ok && r.blob.size > E.kb(maxKB)) item.smallestKB = Math.round(r.blob.size / 1024);
        res.push(item);
      }
      return res;
    },
  },
  /* ---------------- IMAGES (B2) ---------------- */
  {
    slug: 'convert-image', cat: 'image', name: 'Convert image (JPG, PNG, WebP, GIF, BMP)', nameBn: 'ছবির ফরম্যাট বদলান (JPG, PNG, WebP, GIF, BMP)', nameHi: 'तस्वीर का फ़ॉर्मैट बदलें (JPG, PNG, WebP, GIF, BMP)',
    desc: 'Change a photo from one format to another, one file or a whole batch.',
    descBn: 'ছবিকে এক ফরম্যাট থেকে আরেকটায় নিন, একটা বা অনেকগুলো একসাথে।',
    descHi: 'तस्वीर को एक फ़ॉर्मैट से दूसरे में लें, एक या ढेर सारी एक साथ।',
    accept: 'image/*', multiple: true,
    warn: 'GIF and BMP are old formats: GIF keeps only 256 colours, so photos look flat, and BMP files are very large. Use WebP or PNG unless a form asks for the old one. An AVIF file can be opened here and saved as any of these; writing a new AVIF is not something browsers can do yet, so it is not offered.',
    fields: [
      { name: 'format', label: 'Convert to', type: 'select', value: 'image/webp', options: [
        { v: 'image/jpeg', label: 'JPG' }, { v: 'image/png', label: 'PNG' }, { v: 'image/webp', label: 'WebP' },
        { v: 'image/gif', label: 'GIF' }, { v: 'image/bmp', label: 'BMP' },
      ] },
      { name: 'quality', label: 'Quality', type: 'select', value: '0.9', options: [{ v: '0.95', label: 'Best' }, { v: '0.9', label: 'High' }, { v: '0.75', label: 'Smaller' }, { v: '0.6', label: 'Smallest' }] },
      { name: 'bg', label: 'Background where the picture is see-through', type: 'color', value: '#ffffff' },
    ],
    async run({ files, opts, log }) {
      const res = [];
      for (const f of files) {
        log('Converting ' + f.name);
        const img = await E.loadImage(f);
        const r = await E.convertImage(img, { format: opts.format, quality: +opts.quality, background: opts.bg });
        res.push(out(E.baseName(f.name) + '.' + r.ext, r.blob, `${r.width}×${r.height} · ${E.fmtKB(r.blob.size)}`));
      }
      /* no zip row: "Download all" zips the listed files, and a zip row would double the count and size */
      return res;
    },
  },
  {
    slug: 'photo-effects', cat: 'image', name: 'Photo effects', nameBn: 'ছবির ইফেক্ট', nameHi: 'तस्वीर के इफ़ेक्ट',
    desc: 'Eighteen looks in one place: black and white, sepia, poster, duotone, sketch, halftone, emboss, traced edges, grain, vignette and more.',
    descBn: 'এক জায়গায় আঠারোটি রূপ: সাদা-কালো, সেপিয়া, পোস্টার, ডুওটোন, স্কেচ, হাফটোন, এমবস, ধার, দানা, ভিনিয়েট আরও।',
    descHi: 'एक जगह अठारह रूप: श्याम-श्वेत, सेपिया, पोस्टर, डुओटोन, स्केच, हाफ़टोन, एम्बॉस, किनारे, दाने, विनेट और भी।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'mode', label: 'Effect', type: 'select', value: 'grayscale', options: [
        { v: 'grayscale', label: 'Black and white' }, { v: 'sepia', label: 'Old photo (sepia)' }, { v: 'invert', label: 'Negative' },
        { v: 'threshold', label: 'Pure black and white' }, { v: 'posterize', label: 'Poster colours' }, { v: 'solarize', label: 'Solarise' },
        { v: 'duotone', label: 'Two colours' }, { v: 'gamma', label: 'Brighten or darken' }, { v: 'hue', label: 'Shift the colours' },
        { v: 'pixelate', label: 'Pixelate' }, { v: 'vignette', label: 'Dark corners' }, { v: 'grain', label: 'Film grain' },
        { v: 'halftone', label: 'Newsprint dots' }, { v: 'emboss', label: 'Emboss' }, { v: 'edges', label: 'Trace the edges' },
        { v: 'sharpen', label: 'Sharpen' }, { v: 'blur', label: 'Blur' }, { v: 'sketch', label: 'Pencil sketch' },
      ] },
      { name: 'amount', label: 'Strength', type: 'number', value: 1 },
      { name: 'dark', label: 'Two colours: dark end', type: 'color', value: '#0b3d2e' },
      { name: 'light', label: 'Two colours: light end', type: 'color', value: '#f5b942' },
      { name: 'format', label: 'Save as', type: 'select', value: 'image/jpeg', options: FORMATS },
    ],
    async run({ files, opts, log }) {
      const res = [];
      for (const f of files) {
        log('Working on ' + f.name);
        const img = await E.loadImage(f);
        const c = E.photoEffect(img, { mode: opts.mode, amount: +opts.amount || 1, dark: opts.dark, light: opts.light });
        const blob = await E.canvasToBlob(c, opts.format, 0.92);
        res.push(out(E.baseName(f.name) + '-' + opts.mode + '.' + EXT[opts.format], blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  {
    slug: 'image-filters', cat: 'image', name: 'Adjust photo', nameBn: 'ছবি ঠিক করুন', nameHi: 'तस्वीर सुधारें',
    desc: 'Brightness, contrast, colour and blur for a dull scan.',
    descBn: 'অন্ধকার স্ক্যান উজ্জ্বল, স্পষ্ট বা রঙিন করুন।',
    descHi: 'फीके स्कैन को चमकीला, साफ़ या रंगीन करें।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'brightness', label: 'Brightness %', type: 'number', value: 100 },
      { name: 'contrast', label: 'Contrast %', type: 'number', value: 100 },
      { name: 'saturation', label: 'Colour %', type: 'number', value: 100 },
      { name: 'grayscale', label: 'Black & white %', type: 'number', value: 0 },
      { name: 'blur', label: 'Blur (px)', type: 'number', value: 0 },
      { name: 'format', label: 'Save as', type: 'select', value: 'image/jpeg', options: FORMATS },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const c = E.applyFilters(img, { brightness: +opts.brightness, contrast: +opts.contrast, saturation: +opts.saturation, grayscale: +opts.grayscale, blur: +opts.blur });
        const blob = await E.canvasToBlob(c, opts.format, 0.92);
        res.push(out(E.baseName(f.name) + '-adjusted.' + EXT[opts.format], blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  {
    slug: 'image-border', cat: 'image', name: 'Add border', nameBn: 'বর্ডার দিন', nameHi: 'बॉर्डर लगाएँ',
    desc: 'White or coloured padding around a photo, optional soft shadow.',
    descBn: 'ছবির চারপাশে সাদা বা রঙিন মার্জিন, চাইলে হালকা ছায়া।',
    descHi: 'तस्वीर के चारों ओर सफ़ेद या रंगीन मार्जिन, चाहें तो हल्की छाया।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'pad', label: 'Border width (px)', type: 'number', value: 24 },
      { name: 'color', label: 'Border colour', type: 'color', value: '#ffffff' },
      { name: 'shadow', label: 'Soft shadow', type: 'check' },
      { name: 'format', label: 'Save as', type: 'select', value: 'image/jpeg', options: FORMATS },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const c = E.addBorder(img, { pad: +opts.pad, color: opts.color, shadow: opts.shadow });
        const blob = await E.canvasToBlob(c, opts.format, 0.92);
        res.push(out(E.baseName(f.name) + '-border.' + EXT[opts.format], blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  {
    slug: 'watermark-image', cat: 'image', name: 'Watermark photo', nameBn: 'ছবিতে ওয়াটারমার্ক', nameHi: 'तस्वीर पर वॉटरमार्क',
    desc: 'Repeat text such as your name or "sample" across a photo.',
    descBn: 'নাম বা "sample" লেখা ছবি জুড়ে বসান।',
    descHi: 'नाम या "sample" लिखा हुआ तस्वीर पर बिछाएँ।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'text', label: 'Text', type: 'text', value: 'SAMPLE' },
      { name: 'opacity', label: 'Opacity', type: 'select', value: '0.25', options: [{ v: '0.12', label: 'Light' }, { v: '0.25', label: 'Medium' }, { v: '0.45', label: 'Strong' }] },
      { name: 'size', label: 'Text size (px, blank = auto)', type: 'number' },
      { name: 'color', label: 'Colour', type: 'color', value: '#ffffff' },
      { name: 'format', label: 'Save as', type: 'select', value: 'image/jpeg', options: FORMATS },
    ],
    async run({ files, opts }) {
      const res = [];
      for (const f of files) {
        const img = await E.loadImage(f);
        const c = E.watermarkImage(img, { text: opts.text || 'SAMPLE', opacity: +opts.opacity, size: opts.size ? +opts.size : null, color: opts.color });
        const blob = await E.canvasToBlob(c, opts.format, 0.92);
        res.push(out(E.baseName(f.name) + '-marked.' + EXT[opts.format], blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`));
      }
      return res;
    },
  },
  {
    slug: 'merge-images', cat: 'image', name: 'Join photos', nameBn: 'ছবি জোড়া লাগান', nameHi: 'तस्वीरें जोड़ें',
    desc: 'Stack scans one below another, side by side, or as a grid.',
    descBn: 'স্ক্যানগুলো উপর-নিচ, পাশাপাশি বা গ্রিডে সাজান।',
    descHi: 'स्कैन को ऊपर-नीचे, अगल-बगल या ग्रिड में रखें।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'mode', label: 'Layout', type: 'select', value: 'vertical', options: [{ v: 'vertical', label: 'One below another' }, { v: 'horizontal', label: 'Side by side' }, { v: 'grid', label: 'Grid' }] },
      { name: 'gap', label: 'Gap (px)', type: 'number', value: 12 },
      { name: 'cols', label: 'Grid columns', type: 'number', value: 2 },
      { name: 'bg', label: 'Background', type: 'color', value: '#ffffff' },
      { name: 'format', label: 'Save as', type: 'select', value: 'image/jpeg', options: FORMATS },
    ],
    async run({ files, opts }) {
      if (files.length < 2) throw new Error('Add at least two images.');
      const imgs = [];
      for (const f of files) imgs.push(await E.loadImage(f));
      const c = E.mergeImages(imgs, { mode: opts.mode, gap: +opts.gap, cols: +opts.cols, bg: opts.bg });
      const blob = await E.canvasToBlob(c, opts.format, 0.92);
      return [out('joined-' + files.length + '-photos.' + EXT[opts.format], blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`)];
    },
  },
  {
    slug: 'favicon-set', cat: 'image', name: 'Favicon set from a picture', nameBn: 'ছবি থেকে ফ্যাভিকন সেট', nameHi: 'तस्वीर से फ़ेविकॉन सेट',
    desc: 'Nine PNG icons from 16 to 512 px plus a Windows .ico, zipped, for a website or app.',
    descBn: '১৬ থেকে ৫১২ পিক্সেল, নয়টা PNG আইকন, ZIP-এ।',
    descHi: '16 से 512 पिक्सेल, नौ PNG आइकन, ZIP में।',
    accept: 'image/*', multiple: false,
    fields: [],
    async run({ files }) {
      const img = await E.loadImage(files[0]);
      const icons = await E.faviconSet(img);
      const entries = [];
      for (const i of icons) entries.push({ name: i.name, bytes: await E.toBytes(i.blob) });
      const pngs = await E.iconSet(img, { sizes: [16, 32, 48, 64, 128, 256] });
      entries.push({ name: 'favicon.ico', bytes: E.icoEncode(pngs) });
      const zip = E.zipFiles(entries);
      const res = [out('favicons.zip', E.toBlob(zip, 'application/zip'), icons.length + ' PNG icons plus favicon.ico · ' + E.fmtKB(zip.length))];
      for (const i of icons.slice(-2)) res.push(out(i.name, i.blob, E.fmtKB(i.blob.size)));
      return res;
    },
  },
  {
    slug: 'palette', cat: 'image', name: 'Colour palette', nameBn: 'রঙের প্যালেট', nameHi: 'रंग पैलेट',
    desc: 'Pull the main colours out of a photo or logo.',
    descBn: 'ছবি বা লোগো থেকে প্রধান রঙগুলো বের করুন।',
    descHi: 'तस्वीर या लोगो के मुख्य रंग निकालें।',
    accept: 'image/*', multiple: false,
    fields: [{ name: 'n', label: 'How many colours', type: 'number', value: 8 }],
    async run({ files, opts }) {
      const img = await E.loadImage(files[0]);
      const { colors, strip } = E.paletteOf(img, Math.min(12, Math.max(3, +opts.n || 8)));
      const png = await E.canvasToBlob(strip, 'image/png');
      const txt = colors.map((c, i) => (i + 1) + '. ' + c.hex).join('\n') + '\n';
      return [
        out('palette.png', png, colors.length + ' colours'),
        out('palette.txt', E.toBlob(new TextEncoder().encode(txt), 'text/plain'), 'hex codes'),
      ];
    },
  },
  {
    slug: 'compare-images', cat: 'image', name: 'Compare two photos', nameBn: 'দুই ছবি মেলান', nameHi: 'दो तस्वीरें मिलाएँ',
    desc: 'Put two photos side by side on one image.',
    descBn: 'দুইটা ছবি পাশাপাশি একসাথে দেখুন।',
    descHi: 'दो तस्वीरें अगल-बगल एक साथ देखें।',
    accept: 'image/*', multiple: false, alsoFiles: true, slots: [{ id: 'b', label: 'Second photo' }],
    fields: [{ name: 'format', label: 'Save as', type: 'select', value: 'image/jpeg', options: FORMATS }],
    async run({ files, slots, opts }) {
      if (!files[0] || !slots.b) throw new Error('Add both photos.');
      const a = await E.loadImage(files[0]), b = await E.loadImage(slots.b);
      const c = E.compareImages(a, b);
      const blob = await E.canvasToBlob(c, opts.format, 0.92);
      return [out('comparison.' + EXT[opts.format], blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`)];
    },
  },
  {
    slug: 'redact-image', cat: 'image', name: 'Hide part of a photo', nameBn: 'ছবির অংশ ঢাকুন', nameHi: 'तस्वीर का हिस्सा छिपाएँ',
    desc: 'Drag black boxes over an ID number, address or anything private.',
    descBn: 'আইডি নম্বর, ঠিকানা বা গোপন অংশে কালো বক্স টেনে দিন।',
    descHi: 'आईडी नंबर, पता या निजी हिस्से पर काला बॉक्स खींचें।',
    accept: 'image/*', multiple: false, custom: 'redact',
    fields: [{ name: 'format', label: 'Save as', type: 'select', value: 'image/jpeg', options: FORMATS }],
    async run({ files, opts }) {
      if (!opts.boxes || !opts.boxes.length) throw new Error('Drag at least one box on the photo.');
      const img = await E.loadImage(files[0]);
      const c = E.redactImage(img, opts.boxes);
      const blob = await E.canvasToBlob(c, opts.format, 0.92);
      return [out(E.baseName(files[0].name) + '-hidden.' + EXT[opts.format], blob, opts.boxes.length + ' box(es) hidden · ' + E.fmtKB(blob.size))];
    },
  },

  /* ---------------- PDF (B2) ---------------- */
  {
    slug: 'organize-pdf', cat: 'pdf', name: 'PDF pages: reorder, keep, delete', nameBn: 'PDF-এর পাতা: সাজান, রাখুন, বাদ দিন', nameHi: 'PDF के पन्ने: क्रम, रखें, हटाएँ',
    desc: 'Reorder pages, keep only the ones you pick, drop the rest, take odd or even pages, reverse, duplicate, or rotate.',
    descBn: 'পাতার ক্রম বদলান, শুধু বাছাই করা পাতা রাখুন, বাকি বাদ দিন, জোড় বা বিজোড় নিন, উল্টে দিন, নকল করুন বা ঘোরান।',
    descHi: 'पन्नों का क्रम बदलें, चुने हुए पन्ने रखें, बाकी हटाएँ, सम या विषम लें, उलटें, दोहराएँ या घुमाएँ।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'action', label: 'What to do', type: 'select', value: 'reorder', options: [
        { v: 'reorder', label: 'Reorder (and remove)' },
        { v: 'extract', label: 'Keep only these pages' },
        { v: 'delete', label: 'Delete these pages' },
        { v: 'odd', label: 'Keep odd pages (1, 3, 5...)' },
        { v: 'even', label: 'Keep even pages (2, 4, 6...)' },
        { v: 'reverse', label: 'Reverse the order' },
        { v: 'duplicate', label: 'Duplicate these pages' },
      ] },
      { name: 'order', label: 'Pages (reorder or keep)', type: 'text', placeholder: 'e.g. 3,1,2 or 2-4,1' },
      { name: 'remove', label: 'Pages to remove', type: 'text', placeholder: 'e.g. 2, 5-6' },
      { name: 'duplicate', label: 'Pages to duplicate', type: 'text', placeholder: 'e.g. 1, 3' },
      { name: 'rotate', label: 'Rotate every page', type: 'select', value: '0', options: [{ v: '0', label: 'No rotation' }, { v: '90', label: '90 degrees' }, { v: '180', label: '180 degrees' }, { v: '270', label: '270 degrees' }] },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const bytes = await E.pdfSurgery(await E.toBytes(f), { action: opts.action, order: opts.order, remove: opts.remove, duplicate: opts.duplicate, rotate: +opts.rotate });
      const n = await E.pdfPageCount(bytes);
      return [pdfBytes(bytes, E.baseName(f.name) + '-pages.pdf', (n === 1 ? '1 page' : n + ' pages') + ' · ' + E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'pdf-to-text', cat: 'pdf', name: 'PDF to text', nameBn: 'PDF থেকে লেখা', nameHi: 'PDF से टेक्स्ट',
    desc: 'Pull the written text out of a PDF into a plain text file.',
    descBn: 'PDF-এর লেখা বের করে সাধারণ টেক্সট ফাইলে নিন।',
    descHi: 'PDF का लिखा हुआ टेक्स्ट सादी फ़ाइल में निकालें।',
    accept: 'application/pdf', multiple: false,
    fields: [],
    warn: 'Works on PDFs with real text. A scan or photo of a page has no text layer and will come out empty.',
    async run({ files, log }) {
      const f = files[0];
      const text = await E.pdfToText(await E.toBytes(f), { onPage: (n, t) => log('Reading page ' + n + ' of ' + t) });
      const blob = E.toBlob(new TextEncoder().encode(text), 'text/plain');
      return [out(E.baseName(f.name) + '.txt', blob, text.replace(/---.*?---/g, '').trim().length + ' characters · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'page-numbers', cat: 'pdf', name: 'Add page numbers', nameBn: 'পাতা নম্বর দিন', nameHi: 'पन्ना नंबर लगाएँ',
    desc: 'Number the pages, starting from any number.',
    descBn: 'যেকোনো সংখ্যা থেকে পাতা নম্বর দিন।',
    descHi: 'किसी भी संख्या से पन्ना नंबर लगाएँ।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'position', label: 'Position', type: 'select', value: 'bottom-center', options: [{ v: 'bottom-center', label: 'Bottom centre' }, { v: 'bottom-right', label: 'Bottom right' }, { v: 'bottom-left', label: 'Bottom left' }, { v: 'top-right', label: 'Top right' }] },
      { name: 'start', label: 'First number', type: 'number', value: 1 },
      { name: 'size', label: 'Text size', type: 'number', value: 10 },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const bytes = await E.addPageNumbers(await E.toBytes(f), { position: opts.position, start: +opts.start, size: +opts.size });
      return [pdfBytes(bytes, E.baseName(f.name) + '-numbered.pdf', E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'sign-pdf', cat: 'pdf', name: 'Put a signature on a PDF', nameBn: 'PDF-এ সই বসান', nameHi: 'PDF पर हस्ताक्षर लगाएँ',
    desc: 'Stamp a signature image in a corner of the first, last or every page.',
    descBn: 'সইয়ের ছবি প্রথম, শেষ বা সব পাতার কোণে বসান।',
    descHi: 'हस्ताक्षर की तस्वीर पहले, आख़िरी या हर पन्ने के कोने पर लगाएँ।',
    accept: 'image/*', multiple: false, alsoFiles: true, fileAccept: 'application/pdf', slots: [{ id: 'signature', label: 'Signature image' }],
    fields: [
      { name: 'page', label: 'Which page', type: 'select', value: 'last', options: [{ v: 'last', label: 'Last page' }, { v: 'first', label: 'First page' }, { v: 'all', label: 'Every page' }] },
      { name: 'corner', label: 'Corner', type: 'select', value: 'bottom-right', options: [{ v: 'bottom-right', label: 'Bottom right' }, { v: 'bottom-left', label: 'Bottom left' }, { v: 'top-right', label: 'Top right' }, { v: 'top-left', label: 'Top left' }] },
      { name: 'widthMm', label: 'Signature width (mm)', type: 'number', value: 45 },
    ],
    warn: 'This adds a visible signature image. It is not a digital signature certificate.',
    async run({ files, slots, opts }) {
      if (!files[0] || !slots.signature) throw new Error('Add the PDF and the signature image.');
      const bytes = await E.stampImageOnPdf(await E.toBytes(files[0]), slots.signature, { page: opts.page, corner: opts.corner, widthMm: +opts.widthMm });
      return [pdfBytes(bytes, E.baseName(files[0].name) + '-signed.pdf', E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'pdf-nup', cat: 'pdf', name: 'Several pages on one sheet', nameBn: 'এক পাতায় কয়েকটি পাতা', nameHi: 'एक शीट पर कई पन्ने',
    desc: 'Put 2, 4, 6 or 9 pages on one A4 sheet, or make a booklet that folds in the middle.',
    descBn: 'এক A4 পাতায় ২, ৪, ৬ বা ৯টি পাতা বসান, বা মাঝখানে ভাঁজ করার বুকলেট বানান।',
    descHi: 'एक A4 शीट पर 2, 4, 6 या 9 पन्ने रखें, या बीच में मोड़ने वाली बुकलेट बनाएँ।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'perSheet', label: 'Pages per sheet', type: 'select', value: '2', options: [{ v: '2', label: '2' }, { v: '4', label: '4' }, { v: '6', label: '6' }, { v: '9', label: '9' }] },
      { name: 'booklet', label: 'Booklet (fold in the middle)', type: 'select', value: 'no', options: [{ v: 'no', label: 'No, just N-up' }, { v: 'yes', label: 'Yes, booklet order' }] },
      { name: 'margin', label: 'Margin (mm)', type: 'number', value: 12 },
      { name: 'gap', label: 'Space between pages (mm)', type: 'number', value: 8 },
    ],
    warn: 'Booklet order is for printing double-sided and folding. Print one copy on plain paper first and check the order before the real run.',
    async run({ files, opts }) {
      const f = files[0];
      const bytes = await E.pdfNup(await E.toBytes(f), { perSheet: +opts.perSheet, booklet: opts.booklet === 'yes', margin: +opts.margin, gap: +opts.gap });
      const n = await E.pdfPageCount(bytes);
      return [pdfBytes(bytes, E.baseName(f.name) + (opts.booklet === 'yes' ? '-booklet.pdf' : '-nup.pdf'), (n === 1 ? '1 sheet' : n + ' sheets') + ' · ' + E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'pdf-merge-scans', cat: 'pdf', name: 'Join front and back scans', nameBn: 'সামনের ও পিছনের স্ক্যান জোড়া দিন', nameHi: 'आगे और पीछे के स्कैन जोड़ें',
    desc: 'Two PDFs from a single-sided scanner, one with all the front sides and one with all the backs. This puts them in reading order.',
    descBn: 'একটি স্ক্যানারে সামনের সব পাতা এক PDF-এ আর পিছনের সব পাতা আরেক PDF-এ। এটি দুটিকে পড়ার ক্রমে সাজায়।',
    descHi: 'एक स्कैनर से आगे के सारे पन्ने एक PDF में और पीछे के सारे पन्ने दूसरे में। यह उन्हें पढ़ने के क्रम में लगाता है।',
    accept: 'application/pdf', multiple: true,
    fields: [
      { name: 'startWith', label: 'First file is', type: 'select', value: 'a', options: [{ v: 'a', label: 'Front sides' }, { v: 'b', label: 'Back sides' }] },
    ],
    async run({ files, opts }) {
      if (files.length !== 2) throw new Error('Add exactly two PDFs: one with the fronts, one with the backs.');
      const bytes = await E.mergeScansPdf(await E.toBytes(files[0]), await E.toBytes(files[1]), { startWith: opts.startWith });
      const n = await E.pdfPageCount(bytes);
      return [pdfBytes(bytes, 'fronts-and-backs.pdf', (n === 1 ? '1 page' : n + ' pages') + ' · ' + E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'pdf-crop', cat: 'pdf', name: 'Crop PDF margins', nameBn: 'PDF-এর মার্জিন কাটুন', nameHi: 'PDF का मार्जिन काटें',
    desc: 'Trim a margin off every page, for a scan with a wide dark border or a page with too much white space.',
    descBn: 'প্রতিটি পাতা থেকে মার্জিন কেটে নিন, কালো ধারের স্ক্যান বা বেশি সাদা জায়গার পাতার জন্য।',
    descHi: 'हर पन्ने से मार्जिन काटें, काली धार वाले स्कैन या ज़्यादा सफ़ेद जगह वाले पन्ने के लिए।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'top', label: 'Cut from top (mm)', type: 'number', value: 0 },
      { name: 'bottom', label: 'Cut from bottom (mm)', type: 'number', value: 0 },
      { name: 'left', label: 'Cut from left (mm)', type: 'number', value: 0 },
      { name: 'right', label: 'Cut from right (mm)', type: 'number', value: 0 },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const bytes = await E.cropPdf(await E.toBytes(f), { top: +opts.top, bottom: +opts.bottom, left: +opts.left, right: +opts.right });
      return [pdfBytes(bytes, E.baseName(f.name) + '-cropped.pdf', E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'pdf-resize', cat: 'pdf', name: 'Resize PDF pages', nameBn: 'PDF পাতার মাপ বদলান', nameHi: 'PDF पन्नों का साइज़ बदलें',
    desc: 'Fit every page onto A4, A5 or Letter, or add a margin around the pages as they are.',
    descBn: 'প্রতিটি পাতা A4, A5 বা Letter-এ বসান, বা পাতার চারপাশে মার্জিন যোগ করুন।',
    descHi: 'हर पन्ने को A4, A5 या Letter पर बैठाएँ, या पन्नों के चारों ओर मार्जिन जोड़ें।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'pageSize', label: 'Page size', type: 'select', value: 'a4', options: [{ v: 'a4', label: 'A4 (portrait)' }, { v: 'a4l', label: 'A4 landscape' }, { v: 'letter', label: 'Letter' }, { v: 'a5', label: 'A5' }, { v: 'auto', label: 'A4, turning landscape pages' }, { v: 'keep', label: 'Keep size, add margin only' }] },
      { name: 'fit', label: 'Fit', type: 'select', value: 'fit', options: [{ v: 'fit', label: 'Fit whole page (no cutting)' }, { v: 'stretch', label: 'Stretch to fill' }] },
      { name: 'margin', label: 'Margin (mm)', type: 'number', value: 0 },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const bytes = await E.resizePdfPages(await E.toBytes(f), { pageSize: opts.pageSize, fit: opts.fit, margin: +opts.margin });
      const n = await E.pdfPageCount(bytes);
      return [pdfBytes(bytes, E.baseName(f.name) + '-resized.pdf', (n === 1 ? '1 page' : n + ' pages') + ' · ' + E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'pdf-flatten', cat: 'pdf', name: 'Flatten a PDF form', nameBn: 'PDF ফর্ম ফ্ল্যাট করুন', nameHi: 'PDF फ़ॉर्म फ़्लैट करें',
    desc: 'Turn filled-in form boxes into ordinary page content, so the answers stay put and the next person cannot edit them.',
    descBn: 'ভরা ফর্মের ঘরগুলো সাধারণ পাতার অংশ করে দিন, যাতে উত্তর ঠিক থাকে আর পরের কেউ বদলাতে না পারে।',
    descHi: 'भरे हुए फ़ॉर्म बॉक्स को आम पन्ने का हिस्सा बना दें, ताकि जवाब जस के तस रहें और अगला कोई बदल न सके।',
    accept: 'application/pdf', multiple: false,
    fields: [],
    warn: 'After flattening, the form cannot be filled or edited again. Keep your original file.',
    async run({ files }) {
      const f = files[0];
      const r = await E.flattenPdfForm(await E.toBytes(f));
      const note = r.fields ? r.fields + ' form fields flattened · ' + E.fmtKB(r.bytes.length) : 'No form fields found, saved as it was';
      return [pdfBytes(r.bytes, E.baseName(f.name) + '-flat.pdf', note)];
    },
  },
  {
    slug: 'pdf-header-footer', cat: 'pdf', name: 'Header, footer and date', nameBn: 'হেডার, ফুটার ও তারিখ', nameHi: 'हेडर, फ़ुटर और तारीख़',
    desc: 'Print a line at the top or bottom of every page, with the date if you want it.',
    descBn: 'প্রতিটি পাতার উপরে বা নিচে এক লাইন ছাপুন, চাইলে তারিখসহ।',
    descHi: 'हर पन्ने के ऊपर या नीचे एक पंक्ति छापें, चाहें तो तारीख़ के साथ।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'headerLeft', label: 'Header, left', type: 'text', placeholder: 'e.g. Arindam Sarkar' },
      { name: 'headerRight', label: 'Header, right', type: 'text', placeholder: 'e.g. Billing sheet' },
      { name: 'footerLeft', label: 'Footer, left', type: 'text', placeholder: 'e.g. Internal' },
      { name: 'footerRight', label: 'Footer, right', type: 'text', placeholder: 'e.g. Page' },
      { name: 'addDate', label: 'Add today\'s date', type: 'select', value: 'no', options: [{ v: 'no', label: 'No' }, { v: 'yes', label: 'Yes, in the top right' }] },
      { name: 'dateFormat', label: 'Date format', type: 'select', value: 'dd-mm-yyyy', options: [{ v: 'dd-mm-yyyy', label: '09-12-2026' }, { v: 'dd/mm/yyyy', label: '09/12/2026' }, { v: 'dd Mon yyyy', label: '09 Dec 2026' }, { v: 'Mon dd, yyyy', label: 'Dec 09, 2026' }] },
      { name: 'size', label: 'Text size', type: 'number', value: 9 },
      { name: 'skipFirst', label: 'Leave the first page alone', type: 'select', value: 'no', options: [{ v: 'no', label: 'No' }, { v: 'yes', label: 'Yes' }] },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const bytes = await E.stampHeaderFooter(await E.toBytes(f), {
        headerLeft: opts.headerLeft, headerRight: opts.headerRight, footerLeft: opts.footerLeft, footerRight: opts.footerRight,
        addDate: opts.addDate === 'yes', dateFormat: opts.dateFormat, size: +opts.size || 9, skipFirst: opts.skipFirst === 'yes',
      });
      const n = await E.pdfPageCount(bytes);
      return [pdfBytes(bytes, E.baseName(f.name) + '-headed.pdf', (n === 1 ? '1 page' : n + ' pages') + ' stamped · ' + E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'pdf-bates', cat: 'pdf', name: 'Bates numbering', nameBn: 'বেটস নম্বরিং', nameHi: 'बेट्स नंबरिंग',
    desc: 'Put the same running number on every page, the way law firms and records offices do.',
    descBn: 'প্রতিটি পাতায় একই ধরনের ক্রমিক নম্বর দিন, আইন সংস্থা বা রেকর্ড অফিসের মতো।',
    descHi: 'हर पन्ने पर एक जैसा चलता नंबर लगाएँ, जैसे वकील और रिकॉर्ड दफ़्तर करते हैं।',
    accept: 'application/pdf', multiple: false,
    fields: [
      { name: 'prefix', label: 'Before the number', type: 'text', placeholder: 'e.g. AS-' },
      { name: 'suffix', label: 'After the number', type: 'text', placeholder: 'e.g. -2026' },
      { name: 'start', label: 'Start at', type: 'number', value: 1 },
      { name: 'digits', label: 'Digits', type: 'select', value: '6', options: [{ v: '4', label: '4 (0001)' }, { v: '6', label: '6 (000001)' }, { v: '8', label: '8 (00000001)' }] },
      { name: 'position', label: 'Where', type: 'select', value: 'bottom-right', options: [{ v: 'bottom-right', label: 'Bottom right' }, { v: 'bottom-left', label: 'Bottom left' }, { v: 'bottom-center', label: 'Bottom centre' }, { v: 'top-right', label: 'Top right' }] },
      { name: 'size', label: 'Text size', type: 'number', value: 9 },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const bytes = await E.batesNumbers(await E.toBytes(f), { prefix: opts.prefix, suffix: opts.suffix, start: +opts.start || 1, digits: +opts.digits, position: opts.position, size: +opts.size || 9 });
      const n = await E.pdfPageCount(bytes);
      const last = (opts.prefix || '') + String((+opts.start || 1) + n - 1).padStart(+opts.digits, '0') + (opts.suffix || '');
      return [pdfBytes(bytes, E.baseName(f.name) + '-bates.pdf', 'last number ' + last + ' · ' + E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'pdf-redact', cat: 'pdf', name: 'Black out parts of a PDF', nameBn: 'PDF-এর অংশ কালো করুন', nameHi: 'PDF का हिस्सा काला करें',
    desc: 'Draw a box over anything private and the words underneath are gone for good, not just covered.',
    descBn: 'যা গোপন তার উপর বক্স আঁকুন, নিচের লেখা চিরতরে চলে যায়, শুধু ঢাকা পড়ে না।',
    descHi: 'जो गोपनीय है उस पर बॉक्स बनाएँ, नीचे का लिखा हमेशा के लिए चला जाता है, सिर्फ़ ढकता नहीं।',
    accept: 'application/pdf', multiple: false, custom: 'pdfredact',
    warn: 'Redacting turns the pages into pictures so the hidden words cannot be copied back out. Keep your original file; the text in the new file cannot be searched or selected.',
    fields: [
      { name: 'dpi', label: 'Sharpness', type: 'select', value: '150', options: [{ v: '150', label: '150 dpi (normal)' }, { v: '200', label: '200 dpi (sharper, bigger file)' }] },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const boxes = (opts.boxes || []).filter((b) => b.w > 2 && b.h > 2);
      const r = await E.redactPdf(await E.toBytes(f), { boxes, dpi: +opts.dpi || 150 });
      return [pdfBytes(r.bytes, E.baseName(f.name) + '-redacted.pdf', (r.boxes === 1 ? '1 box' : r.boxes + ' boxes') + ' burnt in over ' + (r.pages === 1 ? '1 page' : r.pages + ' pages') + ' · ' + E.fmtKB(r.bytes.length))];
    },
  },
  {
    slug: 'pdf-compare', cat: 'pdf', name: 'Compare two PDFs', nameBn: 'দুটি PDF মিলিয়ে দেখুন', nameHi: 'दो PDF मिलाएँ',
    desc: 'Check whether two versions of a document say the same thing, page by page.',
    descBn: 'একটি নথির দুটি সংস্করণ একই কথা বলে কি না, পাতা ধরে ধরে দেখুন।',
    descHi: 'किसी दस्तावेज़ के दो संस्करण एक जैसी बात कहते हैं या नहीं, पन्ने दर पन्ने देखें।',
    accept: 'application/pdf', multiple: true,
    fields: [],
    warn: 'This compares the text. A changed picture, logo or signature will not show up here.',
    async run({ files }) {
      if (files.length !== 2) throw new Error('Add exactly two PDFs to compare.');
      const r = await E.comparePdfs(await E.toBytes(files[0]), await E.toBytes(files[1]));
      const blob = E.toBlob(new TextEncoder().encode(r.report), 'text/plain');
      return [out('comparison.txt', blob, (r.differing ? r.differing + ' page(s) differ' : 'no differences') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'pdf-inspector', cat: 'pdf', name: 'What is inside this PDF', nameBn: 'এই PDF-এ কী আছে', nameHi: 'इस PDF में क्या है',
    desc: 'Page count, size, version, fonts, pictures, word count, attachments and document properties.',
    descBn: 'পাতার সংখ্যা, মাপ, সংস্করণ, ফন্ট, ছবি, শব্দসংখ্যা, সংযুক্তি ও নথির তথ্য।',
    descHi: 'पन्नों की गिनती, साइज़, वर्शन, फ़ॉन्ट, तस्वीरें, शब्द संख्या, अटैचमेंट और दस्तावेज़ की जानकारी।',
    accept: 'application/pdf', multiple: false,
    fields: [],
    async run({ files }) {
      const f = files[0];
      const r = await E.inspectPdf(await E.toBytes(f));
      const blob = E.toBlob(new TextEncoder().encode(r.report), 'text/plain');
      return [out(E.baseName(f.name) + '-report.txt', blob, r.pages + ' pages · ' + r.words + ' words · ' + r.images + ' pictures')];
    },
  },
  {
    slug: 'pdf-extract-images', cat: 'pdf', name: 'Take the pictures out of a PDF', nameBn: 'PDF থেকে ছবি বের করুন', nameHi: 'PDF से तस्वीरें निकालें',
    desc: 'Pull every picture out of a PDF as a separate image file.',
    descBn: 'PDF-এর প্রতিটি ছবি আলাদা ফাইলে বের করুন।',
    descHi: 'PDF की हर तस्वीर अलग फ़ाइल में निकालें।',
    accept: 'application/pdf', multiple: false,
    fields: [],
    warn: 'Pictures saved as JPEG come out exactly as they went in. Pictures saved as raw or compressed bitmaps are rebuilt as PNG and may look slightly different.',
    async run({ files, log }) {
      const f = files[0];
      log('Looking through the pages…');
      const imgs = await E.extractPdfImages(await E.toBytes(f));
      if (!imgs.length) throw new Error('No pictures found in this PDF. Text and drawn shapes do not count as pictures.');
      /* one row per picture. The page's "Download all" zips exactly these, so adding a zip row as well
         would report one file too many and twice the size. */
      return imgs.map((i) => out(i.name, E.toBlob(i.bytes, i.type), E.fmtKB(i.bytes.length)));
    },
  },
  {
    slug: 'pdf-present', cat: 'pdf', name: 'Show a PDF full screen', nameBn: 'PDF পুরো পর্দায় দেখান', nameHi: 'PDF पूरी स्क्रीन पर दिखाएँ',
    desc: 'Read a PDF like a slideshow, one page at a time, with the arrow keys.',
    descBn: 'PDF স্লাইডশোর মতো পড়ুন, একবারে এক পাতা, তীর চিহ্ন দিয়ে।',
    descHi: 'PDF को स्लाइड शो की तरह पढ़ें, एक बार में एक पन्ना, तीर कुंजियों से।',
    accept: 'application/pdf', multiple: false, custom: 'present', noRun: true,
    fields: [],
  },
  /* ---------------- FILES (B3) ---------------- */
  {
    slug: 'zip-files', cat: 'files', name: 'Make a ZIP', nameBn: 'ZIP বানান', nameHi: 'ZIP बनाएँ',
    desc: 'Bundle any files into one ZIP, in the order you add them.',
    descBn: 'যেকোনো ফাইল একসাথে এক ZIP-এ বাঁধুন।',
    descHi: 'कोई भी फ़ाइलें एक ZIP में बाँधें।',
    accept: '*/*', multiple: true,
    fields: [{ name: 'name', label: 'ZIP file name', type: 'text', value: 'files.zip' }],
    async run({ files, opts }) {
      const bytes = await E.zipEntries(files);
      return [out((opts.name || 'files.zip').replace(/\.zip$/i, '') + '.zip', E.toBlob(bytes, 'application/zip'), files.length + ' files · ' + E.fmtKB(bytes.length))];
    },
  },
  {
    slug: 'unzip', cat: 'files', name: 'Open a ZIP', nameBn: 'ZIP খুলুন', nameHi: 'ZIP खोलें',
    desc: 'Take a ZIP apart and download what is inside.',
    descBn: 'ZIP খুলে ভিতরের ফাইলগুলো নামান।',
    descHi: 'ZIP खोलकर अंदर की फ़ाइलें डाउनलोड करें।',
    accept: '.zip,application/zip,application/x-zip-compressed', multiple: false,
    fields: [],
    async run({ files }) {
      const list = E.unzipAll(await E.toBytes(files[0]));
      if (!list.length) throw new Error('This ZIP is empty or unreadable.');
      return list.slice(0, 50).map((f) => out(f.name, f.blob, E.fmtKB(f.blob.size)));
    },
  },
  {
    slug: 'file-inspector', cat: 'files', name: 'Inspect a file', nameBn: 'ফাইল পরীক্ষা করুন', nameHi: 'फ़ाइल जाँचें',
    desc: 'Size, type, image size or PDF page count, and the SHA-256 fingerprint.',
    descBn: 'সাইজ, ধরন, ছবির মাপ বা PDF পাতার সংখ্যা, আর SHA-256।',
    descHi: 'साइज़, क़िस्म, तस्वीर का नाप या PDF पन्ने, और SHA-256।',
    accept: '*/*', multiple: true,
    fields: [],
    async run({ files, log }) {
      const lines = [];
      for (const f of files) {
        log('Reading ' + f.name);
        const i = await E.inspectFile(f);
        lines.push([i.name, '  size: ' + i.size + ' bytes (' + E.fmtKB(i.size) + ')', '  type: ' + i.type,
          i.width ? '  image: ' + i.width + ' x ' + i.height + ' px' : '', i.pages ? '  pages: ' + i.pages : '',
          i.sha256 ? '  sha256: ' + i.sha256 : '  sha256: skipped (over 8 MB)'].filter(Boolean).join('\n'));
      }
      const text = lines.join('\n\n') + '\n';
      const blob = E.toBlob(new TextEncoder().encode(text), 'text/plain');
      return [out('file-report.txt', blob, files.length + ' file(s) described')];
    },
  },
  {
    slug: 'rename-files', cat: 'files', name: 'Rename a batch', nameBn: 'একসাথে নাম বদলান', nameHi: 'झुंड में नाम बदलें',
    desc: 'Number files in order and get them back as a ZIP. Use {name}, {n}, {ext}.',
    descBn: 'ক্রম অনুযায়ী নম্বর দিন, ZIP-এ ফেরত পান। {name}, {n}, {ext} ব্যবহার করুন।',
    descHi: 'क्रम से नंबर दें, ZIP में वापस पाएँ। {name}, {n}, {ext} इस्तेमाल करें।',
    accept: '*/*', multiple: true,
    fields: [
      { name: 'pattern', label: 'Name pattern', type: 'text', value: 'document-{n}' },
      { name: 'start', label: 'Start number', type: 'number', value: 1 },
      { name: 'pad', label: 'Digits', type: 'number', value: 3 },
    ],
    async run({ files, opts }) {
      const plan = E.renameFiles(files, { pattern: opts.pattern || 'file-{n}', start: +opts.start || 1, pad: +opts.pad || 3 });
      const entries = [];
      for (const p of plan) entries.push({ name: p.name, bytes: await E.toBytes(p.file) });
      const zip = E.zipFiles(entries);
      return [out('renamed.zip', E.toBlob(zip, 'application/zip'), plan.length + ' files · first: ' + plan[0].name)];
    },
  },

  /* ---------------- DATA (B3) ---------------- */
  {
    slug: 'csv-json', cat: 'data', name: 'CSV and JSON', nameBn: 'CSV ও JSON', nameHi: 'CSV और JSON',
    desc: 'Turn a CSV into JSON, or JSON into a CSV table.',
    descBn: 'CSV থেকে JSON, বা JSON থেকে CSV টেবিল।',
    descHi: 'CSV से JSON, या JSON से CSV टेबल।',
    accept: '.csv,.json,.txt,text/csv,application/json,text/plain', multiple: false,
    fields: [{ name: 'dir', label: 'Direction', type: 'select', value: 'csv2json', options: [{ v: 'csv2json', label: 'CSV to JSON' }, { v: 'json2csv', label: 'JSON to CSV' }] }],
    async run({ files, opts }) {
      const text = await files[0].text();
      const base = E.baseName(files[0].name);
      if (opts.dir === 'csv2json') {
        const json = E.csvToJson(text);
        const blob = E.toBlob(new TextEncoder().encode(json), 'application/json');
        return [out(base + '.json', blob, JSON.parse(json).length + ' rows · ' + E.fmtKB(blob.size))];
      }
      const csv = E.jsonToCsv(text);
      const blob = E.toBlob(new TextEncoder().encode(csv), 'text/csv');
      return [out(base + '.csv', blob, (csv.split('\n').length - 1) + ' rows · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'csv-clean', cat: 'data', name: 'Clean a CSV', nameBn: 'CSV পরিষ্কার করুন', nameHi: 'CSV साफ़ करें',
    desc: 'Drop duplicate and empty rows, trim spaces, and see the count.',
    descBn: 'ডুপ্লিকেট ও ফাঁকা সারি বাদ দিন, স্পেস ঠিক করুন।',
    descHi: 'डुप्लिकेट और खाली पंक्तियाँ हटाएँ, स्पेस ठीक करें।',
    accept: '.csv,.txt,text/csv,text/plain', multiple: false,
    fields: [
      { name: 'dedupe', label: 'Remove duplicate rows', type: 'check', value: true },
      { name: 'dropEmpty', label: 'Remove empty rows', type: 'check', value: true },
      { name: 'trim', label: 'Trim spaces', type: 'check', value: true },
    ],
    async run({ files, opts }) {
      const text = await files[0].text();
      const r = E.cleanCsv(text, { dedupe: !!opts.dedupe, dropEmpty: !!opts.dropEmpty, trim: !!opts.trim });
      const blob = E.toBlob(new TextEncoder().encode(r.text), 'text/csv');
      return [out(E.baseName(files[0].name) + '-clean.csv', blob, r.before + ' rows in, ' + r.after + ' rows out · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'json-format', cat: 'data', name: 'Format JSON', nameBn: 'JSON সাজান', nameHi: 'JSON सुधारें',
    desc: 'Pretty-print a JSON file, or squeeze it onto one line.',
    descBn: 'JSON সুন্দরভাবে সাজান বা এক লাইনে ছোট করুন।',
    descHi: 'JSON सुंदर ढंग से सजाएँ या एक लाइन में छोटा करें।',
    accept: '.json,.txt,application/json,text/plain', multiple: false, textInput: 'Your JSON (or pick a file)',
    textPlaceholder: 'paste JSON here, or choose a file',
    fields: [{ name: 'mode', label: 'Output', type: 'select', value: 'pretty', options: [
      { v: 'pretty', label: 'Readable (indented)' }, { v: 'minify', label: 'One line (small)' },
      { v: 'sortkeys', label: 'Keys in alphabetical order' }, { v: 'flatten', label: 'Flatten into dotted keys' },
    ] }],
    async run({ files, opts }) {
      const text = files.length ? await files[0].text() : (opts.text || '');
      if (!text.trim()) throw new Error('Paste some JSON or pick a file first.');
      const base = files.length ? E.baseName(files[0].name) : 'data';
      let outText, note;
      if (opts.mode === 'sortkeys' || opts.mode === 'flatten') {
        let parsed;
        try { parsed = JSON.parse(text); } catch { throw new Error('That is not valid JSON. Check the brackets and commas.'); }
        outText = JSON.stringify(opts.mode === 'sortkeys' ? E.jsonSortKeys(parsed) : E.jsonFlatten(parsed), null, 2) + '\n';
        note = opts.mode === 'sortkeys' ? 'keys sorted · ' : 'flattened to ' + Object.keys(JSON.parse(outText)).length + ' keys · ';
      } else {
        outText = E.jsonFormat(text, { mode: opts.mode });
        note = 'valid JSON · ';
      }
      const blob = E.toBlob(new TextEncoder().encode(outText), 'application/json');
      const suffix = { minify: '-min.json', pretty: '-pretty.json', sortkeys: '-sorted.json', flatten: '-flat.json' }[opts.mode] || '.json';
      return [out(base + suffix, blob, note + E.fmtKB(blob.size))];
    },
  },

  /* ---------------- TEXT (B3) ---------------- */
  {
    slug: 'text-tools', cat: 'text', name: 'Fix text', nameBn: 'লেখা ঠিক করুন', nameHi: 'टेक्स्ट सुधारें',
    desc: 'Change case, trim spaces, sort or de-duplicate lines, find and replace.',
    descBn: 'বড়/ছোট হাতের অক্ষর, স্পেস, লাইন সাজানো, খোঁজা-বদলানো।',
    descHi: 'छोटे/बड़े अक्षर, स्पेस, पंक्तियाँ क्रम में, खोजें-बदलें।',
    accept: '.txt,.csv,.md,.json,text/plain,text/csv', multiple: false, textInput: 'Your text (or pick a file below)',
    textPlaceholder: 'paste text here, or choose a file',
    fields: [
      { name: 'mode', label: 'Change', type: 'select', value: 'clean', options: [{ v: 'clean', label: 'Tidy spaces and blank lines' }, { v: 'upper', label: 'UPPER CASE' }, { v: 'lower', label: 'lower case' }, { v: 'title', label: 'Title Case' }, { v: 'sentence', label: 'Sentence case' }, { v: 'snake', label: 'snake_case' }, { v: 'kebab', label: 'kebab-case' }, { v: 'none', label: 'No case change' }] },
      { name: 'find', label: 'Find', type: 'text' },
      { name: 'replace', label: 'Replace with', type: 'text' },
      { name: 'sortLines', label: 'Sort lines A to Z', type: 'check' },
      { name: 'dedupeLines', label: 'Remove repeated lines', type: 'check' },
      { name: 'lineOrder', label: 'Lines', type: 'select', value: 'none', options: [
        { v: 'none', label: 'Leave the order alone' }, { v: 'az', label: 'Sort A to Z' }, { v: 'za', label: 'Sort Z to A' },
        { v: 'length', label: 'Sort shortest line first' }, { v: 'numeric', label: 'Sort by the number on each line' },
        { v: 'reverse', label: 'Turn the order around' }, { v: 'shuffle', label: 'Shuffle the lines' },
        { v: 'noblank', label: 'Drop blank lines' }, { v: 'number', label: 'Number the lines' },
        { v: 'trimend', label: 'Strip spaces at the end of lines' },
        { v: 'trim', label: 'Trim spaces at both ends of each line' },
        { v: 'collapse', label: 'Squeeze repeated blank lines into one' },
        { v: 'wrap', label: 'Wrap long lines' },
      ] },
      { name: 'width', label: 'Wrap at (characters)', type: 'number', value: 72, min: 10, max: 200 },
    ],
    async run({ files, opts }) {
      const text = files.length ? await files[0].text() : (opts.text || '');
      if (!text.trim()) throw new Error('Pick a file or paste some text first.');
      const cased = E.transformText(text, { mode: opts.mode, find: opts.find, replace: opts.replace, sortLines: !!opts.sortLines, dedupeLines: !!opts.dedupeLines });
      const outText = E.lineOps(cased, { mode: opts.lineOrder || 'none', width: opts.width });
      const blob = E.toBlob(new TextEncoder().encode(outText), 'text/plain');
      const name = files.length ? E.baseName(files[0].name) + '-fixed.txt' : 'text-fixed.txt';
      return [out(name, blob, outText.length + ' characters · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'word-count', cat: 'text', name: 'Count words', nameBn: 'শব্দ গুনুন', nameHi: 'शब्द गिनें',
    desc: 'Words, characters, sentences and reading time for any text file.',
    descBn: 'শব্দ, অক্ষর, বাক্য আর পড়ার সময়।',
    descHi: 'शब्द, अक्षर, वाक्य और पढ़ने का समय।',
    accept: '.txt,.csv,.md,text/plain,text/csv', multiple: true, textInput: 'Your text (or pick files below)',
    textPlaceholder: 'paste text here, or choose files',
    fields: [],
    async run({ files, opts }) {
      const lines = [];
      if (!files.length) {
        const st = E.textStats(opts.text || '');
        if (!st.chars) throw new Error('Paste some text or pick a file first.');
        lines.push(E.describeStats(st, 'Pasted text'));
      }
      for (const f of files) {
        const st = E.textStats(await f.text());
        lines.push(E.describeStats(st, f.name));
      }
      const text = lines.join('\n') + '\n';
      return [out('word-count.txt', E.toBlob(new TextEncoder().encode(text), 'text/plain'), lines.length + (lines.length === 1 ? ' item' : ' items') + ' counted')];
    },
  },
  /* ---------------- TEXT (B6) ---------------- */
  {
    slug: 'change-case', cat: 'text', name: 'Change the case of your text', nameBn: 'লেখার হাত বদলান', nameHi: 'लिखे का केस बदलें',
    desc: 'Fourteen ways at once: UPPER, lower, Title Case, Sentence case, camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, dot.case, path/case, Train-Case, aLtErNaTiNg and iNVERSE.',
    descBn: 'একসাথে দশ রকম: বড় হাত, ছোট হাত, শিরোনাম, বাক্য, camelCase, PascalCase, snake_case, kebab-case, aLtErNaTiNg আর উল্টো হাত।',
    descHi: 'एक साथ दस तरह: बड़े अक्षर, छोटे अक्षर, शीर्षक, वाक्य, camelCase, PascalCase, snake_case, kebab-case, aLtErNaTiNg और उलटा।',
    accept: 'text/plain', multiple: false, noFiles: true, textInput: 'Your text',
    textPlaceholder: 'paste or type here',
    fields: [
      { name: 'mode', label: 'Change to', type: 'select', value: 'upper', options: [
        { v: 'upper', label: 'UPPER CASE' }, { v: 'lower', label: 'lower case' }, { v: 'title', label: 'Title Case' },
        { v: 'sentence', label: 'Sentence case' }, { v: 'camel', label: 'camelCase' }, { v: 'pascal', label: 'PascalCase' },
        { v: 'snake', label: 'snake_case' }, { v: 'kebab', label: 'kebab-case' }, { v: 'constant', label: 'CONSTANT_CASE' },
        { v: 'dot', label: 'dot.case' }, { v: 'path', label: 'path/case' }, { v: 'train', label: 'Train-Case' },
        { v: 'alternating', label: 'aLtErNaTiNg' }, { v: 'inverse', label: 'iNVERSE the case' },
      ] },
    ],
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Type or paste some text first.');
      const changed = E.changeCase(src, opts.mode);
      const blob = E.toBlob(new TextEncoder().encode(changed), 'text/plain');
      const words = changed.trim() ? changed.trim().split(/\s+/).length : 0;
      return [out('case-' + opts.mode + '.txt', blob, words + (words === 1 ? ' word' : ' words') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'fancy-text', cat: 'text', name: 'Fancy text for posts', nameBn: 'পোস্টের জন্য ফ্যান্সি লেখা', nameHi: 'पोस्ट के लिए फ़ैंसी टेक्स्ट',
    desc: 'Eight decorative styles made of ordinary unicode characters, so they paste anywhere without a special font.',
    descBn: 'সাধারণ ইউনিকোড অক্ষরে আটটি সাজানো স্টাইল, যে কোনো জায়গায় পেস্ট করা যায়, আলাদা ফন্ট লাগে না।',
    descHi: 'आम यूनिकोड अक्षरों से आठ सजीले स्टाइल, कहीं भी पेस्ट हों, अलग फ़ॉन्ट नहीं चाहिए।',
    accept: 'text/plain', multiple: false, noFiles: true, textInput: 'Your text',
    textPlaceholder: 'type here',
    fields: [
      { name: 'style', label: 'Style', type: 'select', value: 'bold', options: [
        { v: 'bold', label: 'Bold' }, { v: 'italic', label: 'Italic' }, { v: 'script', label: 'Script' }, { v: 'double', label: 'Double struck' },
        { v: 'mono', label: 'Monospace' }, { v: 'circled', label: 'Circled' }, { v: 'fullwidth', label: 'Wide' }, { v: 'smallcaps', label: 'Small caps' },
      ] },
      { name: 'all', label: 'Show all eight at once', type: 'select', value: 'no', options: [{ v: 'no', label: 'No, just the one I picked' }, { v: 'yes', label: 'Yes, all eight' }] },
    ],
    warn: 'These styles are ordinary unicode characters, so they copy and paste anywhere. Screen readers may read them oddly, so keep the real words somewhere too.',
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Type or paste some text first.');
      let body;
      if (opts.all === 'yes') body = E.FANCY_STYLES.map((s) => s + ':\n' + E.fancyText(src, s)).join('\n\n') + '\n';
      else body = E.fancyText(src, opts.style) + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('fancy-' + (opts.all === 'yes' ? 'all' : opts.style) + '.txt', blob, src.length + ' characters in · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'extract-text', cat: 'text', name: 'Pick out emails, links and numbers', nameBn: 'ইমেল, লিংক আর নম্বর বেছে নিন', nameHi: 'ईमेल, लिंक और नंबर छाँटें',
    desc: 'Drop in a page of messy text and get the email addresses, links, phone numbers, plain numbers, hashtags and mentions listed neatly.',
    descBn: 'এলোমেলো লেখা দিন, ইমেল, লিংক, ফোন নম্বর, সংখ্যা, হ্যাশট্যাগ আর মেনশন পরিষ্কার তালিকায় পান।',
    descHi: 'उलझा हुआ लिखा डालें, ईमेल, लिंक, फ़ोन नंबर, संख्या, हैशटैग और मेंशन साफ़ सूची में मिलें।',
    accept: 'text/plain', multiple: false, noFiles: true, textInput: 'Paste the text',
    textPlaceholder: 'paste a message, a page or a list here',
    fields: [
      { name: 'kinds', label: 'What to pick out', type: 'select', value: 'all', options: [
        { v: 'all', label: 'Everything' }, { v: 'email', label: 'Email addresses only' }, { v: 'url', label: 'Links only' },
        { v: 'phone', label: 'Phone numbers only' }, { v: 'number', label: 'Numbers only' }, { v: 'hashtag', label: 'Hashtags only' }, { v: 'mention', label: 'Mentions only' },
      ] },
    ],
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Paste some text first.');
      const kinds = opts.kinds === 'all' ? E.EXTRACT_KINDS : [opts.kinds];
      const found = E.extractFromText(src, kinds);
      const total = Object.values(found).reduce((a, l) => a + l.length, 0);
      if (!total) throw new Error('Nothing of that kind was found in this text.');
      const report = E.extractReport(found);
      const blob = E.toBlob(new TextEncoder().encode(report), 'text/plain');
      return [out('extracted.txt', blob, total + (total === 1 ? ' item' : ' items') + ' found · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'text-counters', cat: 'text', name: 'Count words and characters as you type', nameBn: 'লিখলেই শব্দ আর অক্ষর গুনুন', nameHi: 'लिखते ही शब्द और अक्षर गिनें',
    desc: 'Live counts for anything you paste: characters with and without spaces, words, different words, sentences, paragraphs, lines, plus reading and speaking time.',
    descBn: 'পেস্ট করলেই সাথে সাথে গোনা: অক্ষর, স্পেস ছাড়া অক্ষর, শব্দ, আলাদা শব্দ, বাক্য, প্যারা, লাইন, পড়ার ও বলার সময়।',
    descHi: 'पेस्ट करते ही गिनती: अक्षर, बिना स्पेस अक्षर, शब्द, अलग शब्द, वाक्य, पैराग्राफ़, पंक्तियाँ, पढ़ने और बोलने का समय।',
    accept: 'text/plain', multiple: false, noFiles: true, textInput: 'Your text',
    textPlaceholder: 'start typing or paste here, the counts move as you go',
    fields: [],
    live: (text) => E.liveTextStats(text),
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Type or paste some text first.');
      const st = E.textStats(src);
      const rows = [
        'Characters: ' + st.chars,
        'Characters without spaces: ' + st.charsNoSpaces,
        'Words: ' + st.words,
        'Different words: ' + st.uniqueWords,
        'Sentences: ' + st.sentences,
        'Paragraphs: ' + st.paragraphs,
        'Lines: ' + st.lines + ' (' + st.nonEmptyLines + ' with something on them)',
        'Reading time: about ' + st.readMinutes + ' min',
        'Speaking time: about ' + st.speakMinutes + ' min',
        '',
        'How it fits the usual limits:',
        ...E.postLimits(src).map((p) => '- ' + p.name + ' (' + p.limit + '): ' + (p.fits ? 'fits, ' + p.left + ' to spare' : p.over + ' over')),
      ];
      const blob = E.toBlob(new TextEncoder().encode(rows.join('\n') + '\n'), 'text/plain');
      return [out('text-counts.txt', blob, st.words + (st.words === 1 ? ' word' : ' words') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'markdown-studio', cat: 'text', name: 'Write markdown and see the page', nameBn: 'মার্কডাউন লিখে পেজ দেখুন', nameHi: 'मार्कडाउन लिखें और पेज देखें',
    desc: 'Type markdown and the finished page appears underneath as you go. Save the result as a ready HTML page.',
    descBn: 'মার্কডাউন লিখলে নিচেই তৈরি পেজ দেখা যায়। ফলাফল তৈরি HTML পেজ হিসেবে সেভ করুন।',
    descHi: 'मार्कडाउन लिखते ही नीचे तैयार पेज दिखता है। नतीजा तैयार HTML पेज के रूप में सेव करें।',
    accept: 'text/plain', multiple: false, noFiles: true, textInput: 'Your markdown',
    textPlaceholder: '# Heading\n\nSome **bold** text and a [link](https://example.com).\n\n- one\n- two',
    fields: [],
    live: (text) => [{ label: 'Live preview', value: text.trim() ? E.mdToHtml(text) : '<p class="fine">Nothing typed yet.</p>', html: true }],
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Type some markdown first.');
      const body = E.mdToHtml(src);
      const first = (src.match(/^#\s+(.+)$/m) || [])[1] || 'Markdown page';
      const title = first.replace(/[<>&"]/g, '');
      const page = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>'
        + title + '</title>\n<style>\nbody{font:16px/1.65 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:44rem;margin:2.5rem auto;padding:0 1.1rem;color:#1c2024}\nh1,h2,h3{line-height:1.25}\npre{background:#f4f6f8;padding:12px;border-radius:8px;overflow:auto}\ncode{font-family:ui-monospace,Menlo,monospace;font-size:.92em}\nblockquote{border-left:3px solid #087f70;margin:0;padding-left:14px;color:#4a5560}\nimg{max-width:100%;height:auto}\n</style>\n</head>\n<body>\n'
        + body + '</body>\n</html>\n';
      const blob = E.toBlob(new TextEncoder().encode(page), 'text/html');
      return [out('page.html', blob, E.textStats(src).words + ' words of markdown · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'html-to-markdown', cat: 'text', name: 'Turn a web page into Markdown or plain text', nameBn: 'ওয়েব পেজকে মার্কডাউন বা সাধারণ লেখায়', nameHi: 'वेब पेज को मार्कडाउन या सादे टेक्स्ट में',
    desc: 'Paste page source or a copied article and get clean Markdown, a list of its links, a contents list from its headings, or just the words with no tags.',
    descBn: 'পেজের সোর্স পেস্ট করুন, পান পরিষ্কার মার্কডাউন, লিংকের তালিকা, শিরোনামের সূচি, বা ট্যাগ ছাড়া শুধু লেখা।',
    descHi: 'पेज का सोर्स पेस्ट करें, पाएँ साफ़ मार्कडाउन, लिंक की सूची, शीर्षकों की विषय-सूची, या बिना टैग सिर्फ़ टेक्स्ट।',
    accept: 'text/plain,text/html', multiple: false, noFiles: true, textInput: 'Paste the HTML or markdown',
    textPlaceholder: '<h1>Title</h1><p>Some text with a <a href="https://example.com">link</a>.</p>',
    fields: [
      { name: 'mode', label: 'Give me', type: 'select', value: 'markdown', options: [
        { v: 'markdown', label: 'Markdown from this HTML' }, { v: 'text', label: 'Plain text, no tags' },
        { v: 'links', label: 'A list of the links' }, { v: 'toc', label: 'A contents list from the headings' },
      ] },
    ],
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Paste some HTML or markdown first.');
      if (opts.mode === 'markdown') {
        const md = E.htmlToMd(src);
        if (!md.trim()) throw new Error('No text came out of that HTML.');
        const blob = E.toBlob(new TextEncoder().encode(md), 'text/markdown');
        return [out('page.md', blob, E.textStats(md).words + ' words · ' + E.fmtKB(blob.size))];
      }
      if (opts.mode === 'text') {
        const txt = E.stripHtml(src);
        if (!txt.trim()) throw new Error('No text came out of that HTML.');
        const blob = E.toBlob(new TextEncoder().encode(txt), 'text/plain');
        return [out('page-text.txt', blob, E.textStats(txt).words + ' words · ' + E.fmtKB(blob.size))];
      }
      if (opts.mode === 'links') {
        const rows = src.includes('<') ? E.htmlLinks(src) : E.mdLinks(src);
        if (!rows.length) throw new Error('No links found in this text.');
        const body = rows.map((r) => (r.text ? r.text + ' - ' : '') + r.url).join('\n') + '\n';
        const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
        return [out('links.txt', blob, rows.length + (rows.length === 1 ? ' link' : ' links') + ' found')];
      }
      const toc = E.mdToc(src);
      if (!toc.trim()) throw new Error('No markdown headings found. Headings start with #.');
      const blob = E.toBlob(new TextEncoder().encode(toc), 'text/plain');
      const n = toc.trim().split('\n').length;
      return [out('contents.md', blob, n + (n === 1 ? ' heading' : ' headings') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'text-cleanup', cat: 'text', name: 'Clean up and inspect text', nameBn: 'লেখা পরিষ্কার ও পরীক্ষা করুন', nameHi: 'टेक्स्ट साफ़ करें और जाँचें',
    desc: 'Curly quotes in or out, double spaces squeezed, invisible characters stripped, spaces made visible, a web address slug, repeated words and phrases found.',
    descBn: 'বাঁকা কোটেশন, বাড়তি স্পেস, অদৃশ্য অক্ষর, দৃশ্যমান স্পেস, স্লাগ, বারবার আসা শব্দ ও বাক্যাংশ।',
    descHi: 'घुमावदार कोट, अतिरिक्त स्पेस, अदृश्य अक्षर, दिखते स्पेस, स्लग, बार-बार आने वाले शब्द और वाक्यांश।',
    accept: 'text/plain', multiple: false, noFiles: true, textInput: 'Your text',
    textPlaceholder: 'paste the text you want to tidy',
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', value: 'smart', options: [
        { v: 'smart', label: 'Use curly quotes and dashes' }, { v: 'straight', label: 'Use plain quotes and dashes' },
        { v: 'spaces', label: 'Squeeze double spaces' }, { v: 'oneLine', label: 'Join everything into one line' },
        { v: 'invisible', label: 'Remove invisible characters' }, { v: 'show', label: 'Show the spaces and line ends' },
        { v: 'html', label: 'Take the HTML tags off' },
        { v: 'slug', label: 'Make a web address slug' }, { v: 'dupes', label: 'Find words used more than once' },
        { v: 'phrases', label: 'Find phrases that repeat' },
      ] },
      { name: 'size', label: 'Phrase length (words)', type: 'number', value: 3, min: 2, max: 8 },
    ],
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Paste some text first.');
      let body, name, note;
      if (opts.mode === 'smart') { name = 'curly-quotes.txt'; body = E.smartQuotes(src); note = 'quotes and dashes made typographic'; }
      else if (opts.mode === 'straight') { name = 'plain-quotes.txt'; body = E.straightQuotes(src); note = 'quotes and dashes made plain'; }
      else if (opts.mode === 'spaces') { name = 'tidied.txt'; body = E.tidySpaces(src); note = 'double spaces squeezed'; }
      else if (opts.mode === 'oneLine') { name = 'one-line.txt'; body = E.tidySpaces(src, { removeBreaks: true }) + '\n'; note = 'line breaks removed'; }
      else if (opts.mode === 'invisible') { name = 'cleaned.txt'; body = E.stripInvisible(src); note = 'invisible characters removed'; }
      else if (opts.mode === 'show') { name = 'whitespace.txt'; body = E.showWhitespace(src); note = 'spaces shown as dots, line ends as paragraph marks'; }
      else if (opts.mode === 'html') { name = 'no-tags.txt'; body = E.stripHtml(src); note = 'tags removed, entities turned back into characters'; }
      else if (opts.mode === 'slug') { name = 'slug.txt'; body = E.slugify(src) + '\n'; note = 'ready to use in a link'; }
      else if (opts.mode === 'dupes') {
        const rows = E.duplicateWords(src);
        if (!rows.length) throw new Error('No word appears more than once in this text.');
        name = 'repeated-words.txt';
        body = rows.map(([w, c]) => w + ' - ' + c + ' times').join('\n') + '\n';
        note = rows.length + ' repeated word(s)';
      } else {
        const rows = E.repeatedPhrases(src, Number(opts.size) || 3);
        if (!rows.length) throw new Error('No phrase repeats in this text.');
        name = 'repeated-phrases.txt';
        body = rows.map(([p, c]) => '"' + p + '" - ' + c + ' times').join('\n') + '\n';
        note = rows.length + ' repeated phrase(s) of ' + (Number(opts.size) || 3) + ' words';
      }
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out(name, blob, note + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'lorem-ipsum', cat: 'text', name: 'Dummy text for a layout', nameBn: 'লেআউটের জন্য নকল লেখা', nameHi: 'लेआउट के लिए नकली टेक्स्ट',
    desc: 'Placeholder paragraphs in Latin, the right length for testing a page or a form without real content.',
    descBn: 'পেজ বা ফর্ম পরীক্ষার জন্য সঠিক দৈর্ঘ্যের ল্যাটিন নকল প্যারা।',
    descHi: 'पेज या फ़ॉर्म जाँचने के लिए सही लंबाई का लैटिन नकली पैराग्राफ़।',
    accept: 'text/plain', multiple: false, noFiles: true,
    fields: [
      { name: 'paragraphs', label: 'Paragraphs', type: 'number', value: 3, min: 1, max: 20 },
      { name: 'sentences', label: 'Sentences in each', type: 'number', value: 4, min: 1, max: 20 },
      { name: 'start', label: 'Start with "Lorem ipsum"', type: 'check', value: true },
    ],
    async run({ opts }) {
      const text = E.loremIpsum({ paragraphs: Number(opts.paragraphs) || 3, sentences: Number(opts.sentences) || 4, startWithLorem: !!opts.start });
      const blob = E.toBlob(new TextEncoder().encode(text), 'text/plain');
      const st = E.textStats(text);
      return [out('dummy-text.txt', blob, st.words + ' words · ' + st.paragraphs + ' paragraphs · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'text-diff', cat: 'text', name: 'Compare two pieces of text', nameBn: 'দুই লেখা মিলিয়ে দেখুন', nameHi: 'दो टेक्स्ट की तुलना करें',
    desc: 'Paste an old version and a new one and see exactly which lines were added and which were taken out.',
    descBn: 'পুরনো আর নতুন লেখা পেস্ট করুন, দেখুন কোন লাইন যোগ হয়েছে আর কোনটা গেছে।',
    descHi: 'पुराना और नया टेक्स्ट पेस्ट करें, देखें कौन सी पंक्ति जुड़ी और कौन हटी।',
    accept: 'text/plain', multiple: false, noFiles: true,
    textPair: ['The old text', 'The new text'],
    textPlaceholder: 'paste here',
    fields: [
      { name: 'mode', label: 'How to show it', type: 'select', value: 'lines', options: [
        { v: 'lines', label: 'Line by line, with + and - marks' },
        { v: 'patch', label: 'As a patch file (unified diff)' },
      ] },
    ],
    async run({ opts }) {
      const a = opts.text1 || '', b = opts.text2 || '';
      if (!a.trim() && !b.trim()) throw new Error('Paste the old text and the new text first.');
      const rows = E.textDiff(a, b);
      const added = rows.filter((r) => r.type === 'add').length;
      const removed = rows.filter((r) => r.type === 'del').length;
      const patch = opts.mode === 'patch';
      const body = patch ? E.unifiedDiff(a, b) : E.diffReport(rows);
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      const note = added + removed === 0 ? 'no differences' : added + ' added, ' + removed + ' removed';
      return [out(patch ? 'changes.patch' : 'differences.txt', blob, note + ' · ' + E.fmtKB(blob.size))];
    },
  },
  /* ---------------- EVERYDAY (B4) ---------------- */
  {
    slug: 'password', cat: 'utilities', name: 'Make a password', nameBn: 'পাসওয়ার্ড বানান', nameHi: 'पासवर्ड बनाएँ',
    desc: 'A random password or a word passphrase made in this browser, or an honest check of a password you already use.',
    descBn: 'এই ব্রাউজারেই র‍্যান্ডম পাসওয়ার্ড বা শব্দের পাসফ্রেজ, বা আপনার পুরনো পাসওয়ার্ড কত শক্ত তার সৎ হিসেব।',
    descHi: 'इसी ब्राउज़र में यादृच्छिक पासवर्ड या शब्दों का पासफ़्रेज़, या पुराने पासवर्ड की ईमानदार जाँच।',
    accept: '', multiple: false, noFiles: true, textInput: 'The password to check', textFor: ['strength'],
    textPlaceholder: 'type the password you want to check',
    fields: [
      { name: 'mode', label: 'What you need', type: 'select', wide: true, value: 'password', options: [
        { v: 'password', label: 'A random password' },
        { v: 'passphrase', label: 'A passphrase of words' },
        { v: 'strength', label: 'Check a password I already use' },
      ] },
      { name: 'length', label: 'Length', type: 'number', value: 16, showFor: ['password'] },
      { name: 'symbols', label: 'Include symbols', type: 'check', value: true, showFor: ['password'] },
      { name: 'digits', label: 'Include numbers', type: 'check', value: true, showFor: ['password'] },
      { name: 'upper', label: 'Include capitals', type: 'check', value: true, showFor: ['password'] },
      { name: 'avoidAmbiguous', label: 'Avoid look-alike characters', type: 'check', value: true, showFor: ['password'] },
      { name: 'words', label: 'How many words', type: 'number', value: 4, showFor: ['passphrase'] },
      { name: 'sep', label: 'Between the words', type: 'select', value: '-', showFor: ['passphrase'], options: [
        { v: '-', label: 'Dash' }, { v: '.', label: 'Dot' }, { v: '_', label: 'Underscore' }, { v: ' ', label: 'Space' },
      ] },
      { name: 'capitalize', label: 'Start each word with a capital', type: 'check', showFor: ['passphrase'] },
      { name: 'number', label: 'Add a number at the end', type: 'check', showFor: ['passphrase'] },
    ],
    warn: 'Everything here happens in this browser. The check is a rough estimate of how many guesses a password would take, not a test of whether it has leaked.',
    async run({ opts }) {
      const mode = opts.mode || 'password';
      const enc = (t) => E.toBlob(new TextEncoder().encode(t), 'text/plain');
      if (mode === 'strength') {
        const r = E.passwordStrength(opts.text || '');
        const lines = [
          'How strong: ' + r.label,
          'Roughly ' + r.bits + ' bits of guessing room',
          'A fast attacker trying ten thousand million guesses a second would need ' + r.guessText,
          '',
          r.warnings.length ? 'Worth fixing:' : 'Nothing obvious to fix in the pattern.',
          ...r.warnings.map((w) => '- ' + w),
          '',
          'The password itself is not written into this file.',
        ];
        return [out('password-check.txt', enc(lines.join('\n') + '\n'), r.label + ' · about ' + r.bits + ' bits')];
      }
      if (mode === 'passphrase') {
        const sep = opts.sep == null ? '-' : opts.sep;
        const pw = E.passphraseGen({ words: +opts.words, sep, capitalize: !!opts.capitalize, number: !!opts.number });
        return [out('passphrase.txt', enc(pw + '\n'), pw.length + ' characters · ' + pw.split(sep).length + ' parts')];
      }
      const pw = E.passwordGen({ length: +opts.length, symbols: !!opts.symbols, digits: !!opts.digits, upper: !!opts.upper, avoidAmbiguous: !!opts.avoidAmbiguous });
      return [out('password.txt', enc(pw + '\n'), pw.length + ' characters')];
    },
  },
  {
    slug: 'unit-convert', cat: 'utilities', name: 'Convert units', nameBn: 'একক বদলান', nameHi: 'इकाई बदलें',
    desc: 'Length, weight and temperature, in either direction. Units: m, cm, mm, km, inch, ft, mile, kg, g, mg, tonne, oz, lb, C, F, K.',
    descBn: 'দৈর্ঘ্য, ওজন আর তাপমাত্রা, দুই দিকেই।',
    descHi: 'लंबाई, वज़न और तापमान, दोनों तरफ़।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'family', label: 'What', type: 'select', value: 'length', options: [{ v: 'length', label: 'Length' }, { v: 'mass', label: 'Weight' }, { v: 'temperature', label: 'Temperature' }] },
      { name: 'value', label: 'Value', type: 'number', value: 1 },
      { name: 'from', label: 'From unit', type: 'text', value: 'm' },
      { name: 'to', label: 'To unit', type: 'text', value: 'ft' },
    ],
    async run({ opts }) {
      const v = E.convertUnit({ family: opts.family, value: opts.value, from: String(opts.from).trim(), to: String(opts.to).trim() });
      const line = opts.value + ' ' + opts.from + ' = ' + (Math.round(v * 10000) / 10000) + ' ' + opts.to + '\n';
      return [out('conversion.txt', E.toBlob(new TextEncoder().encode(line), 'text/plain'), line.trim())];
    },
  },
  {
    slug: 'date-diff', cat: 'utilities', name: 'Days between dates', nameBn: 'দুই তারিখের ফারাক', nameHi: 'तारीखों का अंतर',
    desc: 'Days, weeks, months and working days between two dates.',
    descBn: 'দুই তারিখের মধ্যে দিন, সপ্তাহ, মাস আর কাজের দিন।',
    descHi: 'दो तारीखों के बीच दिन, हफ़्ते, महीने और काम के दिन।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'from', label: 'From (YYYY-MM-DD)', type: 'text', value: '2026-01-01' },
      { name: 'to', label: 'To (YYYY-MM-DD)', type: 'text', value: '2026-12-31' },
    ],
    async run({ opts }) {
      const d = E.dateDiff(opts.from, opts.to);
      const text = opts.from + ' to ' + opts.to + '\n' + d.days + ' days, ' + d.weeks + ' weeks, about ' + d.months + ' months, ' + d.businessDays + ' working days\n';
      return [out('date-difference.txt', E.toBlob(new TextEncoder().encode(text), 'text/plain'), d.days + ' days, ' + d.businessDays + ' working days')];
    },
  },

  /* ---------------- DEVELOPER (B4) ---------------- */
  {
    slug: 'uuid', cat: 'dev', name: 'Make UUIDs and short ids', nameBn: 'UUID ও ছোট আইডি বানান', nameHi: 'UUID और छोटी आईडी बनाएँ',
    desc: 'Random identifiers, one per line: standard v4 UUIDs, short ids for links and filenames, or hex and digit strings.',
    descBn: 'র‍্যান্ডম আইডি, প্রতি লাইনে একটা: v4 UUID, লিংক-ফাইলের ছোট আইডি, বা হেক্স-ডিজিট।',
    descHi: 'रैंडम आईडी, हर लाइन में एक: v4 UUID, लिंक और फाइल के लिए छोटी आईडी, या हेक्स और अंक।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'kind', label: 'Kind', type: 'select', value: 'uuid', options: [
        { v: 'uuid', label: 'UUID v4 (36 characters with dashes)' }, { v: 'short', label: 'Short id (letters and numbers)' },
        { v: 'hex', label: 'Random hex' }, { v: 'digits', label: 'Random digits' },
      ] },
      { name: 'n', label: 'How many', type: 'number', value: 5 },
      { name: 'len', label: 'Length for short ids, hex and digits', type: 'number', value: 12 },
    ],
    async run({ opts }) {
      const list = opts.kind === 'uuid'
        ? E.uuid4(Math.min(200, Math.max(1, +opts.n || 1)))
        : E.shortIds({ count: +opts.n || 5, length: +opts.len || 12, alphabet: opts.kind === 'hex' ? 'hex' : opts.kind === 'digits' ? 'digits' : 'url' });
      const blob = E.toBlob(new TextEncoder().encode(list.join('\n') + '\n'), 'text/plain');
      return [out(opts.kind === 'uuid' ? 'uuids.txt' : 'ids.txt', blob, list.length + ' ids, first: ' + list[0])];
    },
  },
  {
    slug: 'hash-text', cat: 'dev', name: 'Hash text or a file', nameBn: 'টেক্সট বা ফাইলের হ্যাশ', nameHi: 'टेक्स्ट या फ़ाइल का हैश',
    desc: 'SHA-1, SHA-256 or SHA-512 fingerprint of some text, a signature made with a secret key, or a fingerprint of any file you drop in.',
    descBn: 'লেখার SHA-1, SHA-256 বা SHA-512, গোপন চাবি দিয়ে সই, বা যেকোনো ফাইলের ফিঙ্গারপ্রিন্ট।',
    descHi: 'टेक्स्ट का SHA-1, SHA-256 या SHA-512, गुप्त कुंजी से हस्ताक्षर, या किसी भी फ़ाइल की फ़िंगरप्रिंट।',
    accept: '*', multiple: false, textInput: 'Text to hash', textFor: ['text', 'hmac'],
    textPlaceholder: 'type or paste the text here',
    fields: [
      { name: 'mode', label: 'What to hash', type: 'select', wide: true, value: 'text', options: [
        { v: 'text', label: 'Some text' },
        { v: 'hmac', label: 'Text signed with a key (HMAC)' },
        { v: 'file', label: 'A file' },
      ] },
      { name: 'algo', label: 'Hash', type: 'select', value: 'SHA-256', options: [{ v: 'SHA-1', label: 'SHA-1' }, { v: 'SHA-256', label: 'SHA-256' }, { v: 'SHA-512', label: 'SHA-512' }] },
      { name: 'key', label: 'Secret key', type: 'text', placeholder: 'the key you and the other side share', showFor: ['hmac'] },
    ],
    warn: 'A hash proves a file has not changed. It is not encryption and it cannot be undone. HMAC signs with a shared key, so anyone with the same key can sign too.',
    async run({ files, opts }) {
      const algo = opts.algo || 'SHA-256';
      const short = algo.toLowerCase().replace('-', '');
      const mode = opts.mode || 'text';
      const enc = (t) => E.toBlob(new TextEncoder().encode(t), 'text/plain');
      if (mode === 'file') {
        const f = files && files[0];
        if (!f) throw new Error('Drop a file first, or pick one of the text modes.');
        const hex = await E.hashFile(f, algo);
        const sizeText = f.size < 1000 ? f.size + ' bytes' : E.fmtKB(f.size);
        const body = 'File: ' + f.name + '\nSize: ' + sizeText + '\n' + algo + ': ' + hex + '\n';
        return [out(E.baseName(f.name) + '-' + short + '.txt', enc(body), hex.slice(0, 24) + '...')];
      }
      if (mode === 'hmac') {
        const key = opts.key || '';
        if (!key) throw new Error('Type the shared key first. The same key gives the same signature every time.');
        const hex = await E.hmacHex(opts.text || '', key, algo);
        const body = 'HMAC-' + algo + '\nKey length: ' + key.length + ' characters\nSignature: ' + hex + '\n';
        return [out('hmac-' + short + '.txt', enc(body), hex.slice(0, 24) + '...')];
      }
      const hex = await E.hashText(opts.text || '', algo);
      return [out(short + '.txt', enc(hex + '\n'), hex.slice(0, 24) + '...')];
    },
  },
  {
    slug: 'base64', cat: 'dev', name: 'Base64', nameBn: 'Base64', nameHi: 'Base64',
    desc: 'Encode text to Base64, or decode it back.',
    descBn: 'লেখাকে Base64 করুন বা ফেরত আনুন।',
    descHi: 'टेक्स्ट को Base64 करें या वापस लाएँ।',
    accept: '', multiple: false, noFiles: true, textInput: 'Text',
    fields: [{ name: 'dir', label: 'Direction', type: 'select', value: 'encode', options: [{ v: 'encode', label: 'Text to Base64' }, { v: 'decode', label: 'Base64 to text' }] }],
    async run({ opts }) {
      const res = opts.dir === 'encode' ? E.b64Encode(opts.text || '') : E.b64Decode(opts.text || '');
      const blob = E.toBlob(new TextEncoder().encode(res), 'text/plain');
      return [out(opts.dir === 'encode' ? 'encoded.txt' : 'decoded.txt', blob, res.slice(0, 40) + (res.length > 40 ? '...' : ''))];
    },
  },
  {
    slug: 'url-codec', cat: 'dev', name: 'Encode, clean and check a link', nameBn: 'লিংক এনকোড, পরিষ্কার আর পরীক্ষা', nameHi: 'लिंक एनकोड, साफ़ और जाँच',
    desc: 'Percent-encode text for a URL, decode it back, clean tracking off a link, take one apart, or look a link over before you open it.',
    descBn: 'URL-এর জন্য লেখা এনকোড বা ডিকোড করুন, লিংক থেকে ট্র্যাকিং সরান, লিংক ভাগ করুন, বা খোলার আগে দেখে নিন।',
    descHi: 'URL के लिए टेक्स्ट एनकोड या डिकोड करें, लिंक से ट्रैकिंग हटाएँ, लिंक तोड़ें, या खोलने से पहले जाँचें।',
    accept: '', multiple: false, noFiles: true, textInput: 'Text or link',
    textPlaceholder: 'text to encode, or a full link to clean, take apart or check',
    fields: [{ name: 'dir', label: 'What to do', type: 'select', value: 'encode', options: [
      { v: 'encode', label: 'Encode text for a link' }, { v: 'decode', label: 'Decode a link back to text' },
      { v: 'clean', label: 'Remove tracking from a link' }, { v: 'parse', label: 'Take a link apart' },
      { v: 'check', label: 'Look a link over before opening it' },
    ] }],
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Type some text or paste a link first.');
      if (opts.dir === 'clean') {
        const res = E.urlClean(src);
        const blob = E.toBlob(new TextEncoder().encode(res.text), 'text/plain');
        return [out('clean-link.txt', blob, (res.removed.length ? res.removed.length + ' tracking parameter(s) removed' : 'nothing to remove') + ' · ' + E.fmtKB(blob.size))];
      }
      if (opts.dir === 'parse') {
        const res = E.urlParse(src);
        const blob = E.toBlob(new TextEncoder().encode(res.text), 'text/plain');
        return [out('link-parts.txt', blob, res.rows[1][1] + ' · ' + res.params.length + ' parameter(s) · ' + E.fmtKB(blob.size))];
      }
      if (opts.dir === 'check') {
        const r = E.linkCheck(src);
        const lines = [
          'Link: ' + src.trim(),
          'Address: ' + r.host,
          'Secure: ' + (r.secure ? 'yes, it uses https' : 'no, it uses http'),
          'Parts in the address: ' + r.parts,
          'Length: ' + r.length + ' characters',
          '',
          r.flags.length ? 'What stands out:' : 'Nothing stands out in the address itself.',
          ...r.flags.map((f) => '- ' + f),
          '',
          r.flags.length ? 'Treat it with care until you know who sent it and why.' : 'A clean address does not make a page safe. Only open links you were expecting.',
        ];
        return [out('link-check.txt', E.toBlob(new TextEncoder().encode(lines.join('\n') + '\n'), 'text/plain'), r.flags.length ? r.flags.length + ' thing(s) to look at' : 'nothing stands out')];
      }
      const res = opts.dir === 'encode' ? encodeURIComponent(src) : decodeURIComponent(src);
      const blob = E.toBlob(new TextEncoder().encode(res), 'text/plain');
      return [out('url-text.txt', blob, res.slice(0, 60))];
    },
  },

  {
    slug: 'encode-decode', cat: 'dev', name: 'Encode and decode text', nameBn: 'লেখা এনকোড ও ডিকোড', nameHi: 'टेक्स्ट एनकोड और डिकोड',
    desc: 'Ten formats in one place: base32, hex, HTML entities, JSON escapes, unicode escapes, ROT13, morse, binary, octal and character codes. Each one goes both ways.',
    descBn: 'এক জায়গায় দশ ফরম্যাট: base32, hex, HTML এন্টিটি, JSON এস্কেপ, ইউনিকোড, ROT13, মোর্স, বাইনারি, অক্টাল, ক্যারেক্টার কোড। দুদিকেই চলে।',
    descHi: 'एक जगह दस फ़ॉर्मैट: base32, hex, HTML एंटिटी, JSON एस्केप, यूनिकोड, ROT13, मोर्स, बाइनरी, ऑक्टल, कैरेक्टर कोड। दोनों तरफ़ चलते हैं।',
    accept: '', multiple: false, noFiles: true, textInput: 'Your text',
    textPlaceholder: 'paste the text to encode, or the code to decode',
    fields: [
      { name: 'codec', label: 'Format', type: 'select', value: 'hex', options: [
        { v: 'hex', label: 'Hex' }, { v: 'base32', label: 'Base32' }, { v: 'html', label: 'HTML entities' },
        { v: 'json', label: 'JSON escapes' }, { v: 'unicode', label: 'Unicode escapes' }, { v: 'rot13', label: 'ROT13' },
        { v: 'morse', label: 'Morse code' }, { v: 'binary', label: 'Binary' }, { v: 'octal', label: 'Octal' },
        { v: 'ascii', label: 'Character codes' },
      ] },
      { name: 'dir', label: 'Direction', type: 'select', value: 'encode', options: [
        { v: 'encode', label: 'Text into code' }, { v: 'decode', label: 'Code back into text' },
      ] },
    ],
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.length) throw new Error('Type or paste something first.');
      const enc = opts.dir !== 'decode';
      const map = {
        hex: [E.hexEncode, E.hexDecode, 'hex.txt'],
        base32: [E.b32Encode, E.b32Decode, 'base32.txt'],
        html: [E.htmlEntities, E.htmlUnescape, 'entities.txt'],
        json: [E.jsonEscape, E.jsonUnescape, 'json-escaped.txt'],
        unicode: [E.unicodeEscape, E.unicodeUnescape, 'unicode-escaped.txt'],
        rot13: [E.rot13, E.rot13, 'rot13.txt'],
        morse: [E.morseEncode, E.morseDecode, 'morse.txt'],
        binary: [E.binaryEncode, E.binaryDecode, 'binary.txt'],
        octal: [E.octalEncode, E.octalDecode, 'octal.txt'],
        ascii: [E.asciiCodes, E.asciiFromCodes, 'codes.txt'],
      };
      const [encodeFn, decodeFn, name] = map[opts.codec] || map.hex;
      const res = enc ? encodeFn(src) : decodeFn(src);
      if (!res.length) throw new Error('Nothing came out. Check the code you pasted.');
      const blob = E.toBlob(new TextEncoder().encode(res), 'text/plain');
      return [out(name, blob, (enc ? 'encoded' : 'decoded') + ' · ' + res.length + ' characters · ' + E.fmtKB(blob.size))];
    },
  },

  {
    slug: 'code-format', cat: 'dev', name: 'Tidy up code', nameBn: 'কোড সাজান', nameHi: 'कोड सजाएँ',
    desc: 'Indent HTML, CSS, SQL, XML or YAML so it can be read, or squeeze it onto fewer lines.',
    descBn: 'HTML, CSS, SQL, XML বা YAML পড়ার মতো সাজান, বা কম লাইনে ছোট করুন।',
    descHi: 'HTML, CSS, SQL, XML या YAML पढ़ने लायक सजाएँ, या कम लाइनों में छोटा करें।',
    accept: '', multiple: false, noFiles: true, textInput: 'Paste the code',
    textPlaceholder: '<div><p>Hello</p></div>   or   select * from forms where id=1',
    fields: [
      { name: 'lang', label: 'Language', type: 'select', value: 'html', options: [
        { v: 'html', label: 'HTML' }, { v: 'css', label: 'CSS' }, { v: 'sql', label: 'SQL' }, { v: 'xml', label: 'XML' }, { v: 'yaml', label: 'YAML' },
      ] },
      { name: 'squeeze', label: 'Squeeze onto fewer lines', type: 'check' },
    ],
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Paste some code first.');
      const minify = !!opts.squeeze;
      const ext = { html: 'html', css: 'css', sql: 'sql', xml: 'xml', yaml: 'yaml' }[opts.lang] || 'txt';
      let res;
      if (opts.lang === 'html') res = E.formatHtml(src, { minify });
      else if (opts.lang === 'css') res = E.formatCss(src, { minify });
      else if (opts.lang === 'sql') res = E.formatSql(src, { minify });
      else if (opts.lang === 'xml') res = E.formatXml(src, { minify });
      else {
        const value = E.yamlParse(src);
        if (value == null) throw new Error('No YAML found in that text.');
        res = E.jsonToYaml(value);
      }
      const blob = E.toBlob(new TextEncoder().encode(res), 'text/plain');
      const lines = res.trim().split('\n').length;
      return [out('tidied.' + ext, blob, lines + (lines === 1 ? ' line' : ' lines') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'data-convert', cat: 'data', name: 'Switch between data formats', nameBn: 'ডেটা ফরম্যাট বদলান', nameHi: 'डेटा फ़ॉर्मैट बदलें',
    desc: 'YAML to JSON, JSON to YAML, XML to JSON, or JSON to XML, with the structure kept.',
    descBn: 'YAML থেকে JSON, JSON থেকে YAML, XML থেকে JSON, বা JSON থেকে XML, গঠন অটুট রেখে।',
    descHi: 'YAML से JSON, JSON से YAML, XML से JSON, या JSON से XML, ढाँचा बना रहे।',
    accept: '', multiple: false, noFiles: true, textInput: 'Paste the data',
    textPlaceholder: 'name: Arindam\nexams:\n  - SSC GD\n  - IBPS',
    fields: [
      { name: 'dir', label: 'Direction', type: 'select', value: 'yaml2json', options: [
        { v: 'yaml2json', label: 'YAML to JSON' }, { v: 'json2yaml', label: 'JSON to YAML' },
        { v: 'xml2json', label: 'XML to JSON' }, { v: 'json2xml', label: 'JSON to XML' },
      ] },
    ],
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Paste some data first.');
      const needJson = () => {
        try { return JSON.parse(src); } catch { throw new Error('That is not valid JSON. Check the brackets and commas.'); }
      };
      let res, name, mime = 'text/plain', note;
      if (opts.dir === 'yaml2json') {
        const value = E.yamlParse(src);
        if (value == null) throw new Error('No YAML found in that text.');
        res = JSON.stringify(value, null, 2) + '\n'; name = 'data.json'; mime = 'application/json'; note = 'read as YAML';
      } else if (opts.dir === 'json2yaml') {
        res = E.jsonToYaml(needJson()); name = 'data.yaml'; note = 'read as JSON';
      } else if (opts.dir === 'xml2json') {
        res = JSON.stringify(E.xmlToJson(src), null, 2) + '\n'; name = 'data.json'; mime = 'application/json'; note = 'read as XML';
      } else {
        res = E.jsonToXml(needJson(), 'data'); name = 'data.xml'; mime = 'application/xml'; note = 'read as JSON';
      }
      const blob = E.toBlob(new TextEncoder().encode(res), mime);
      return [out(name, blob, note + ' · ' + E.fmtKB(blob.size))];
    },
  },

  {
    slug: 'request-builder', cat: 'dev', name: 'Write a request for me', nameBn: 'রিকোয়েস্ট লিখে দিন', nameHi: 'रिक्वेस्ट लिखें',
    desc: 'Fill in a method, an address, the headers and the body once, and get the same call written for cURL, fetch, axios and HTTPie.',
    descBn: 'একবার পদ্ধতি, ঠিকানা, হেডার আর বডি দিন, একই কল cURL, fetch, axios আর HTTPie-তে লিখে পাবেন।',
    descHi: 'एक बार तरीका, पता, हेडर और बॉडी दें, वही कॉल cURL, fetch, axios और HTTPie में लिखा मिले।',
    accept: '', multiple: false, noFiles: true,
    textPair: ['Headers, one per line (for example Content-Type: application/json)', 'Body (JSON or form data, leave empty for a GET)'],
    textPlaceholder: 'one header per line',
    fields: [
      { name: 'method', label: 'Method', type: 'select', value: 'GET', options: [
        { v: 'GET', label: 'GET' }, { v: 'POST', label: 'POST' }, { v: 'PUT', label: 'PUT' }, { v: 'PATCH', label: 'PATCH' }, { v: 'DELETE', label: 'DELETE' },
      ] },
      { name: 'url', label: 'Address', type: 'text', placeholder: 'https://api.example.com/forms' },
    ],
    async run({ opts }) {
      const list = E.buildRequests({ method: opts.method, url: opts.url, headers: opts.text1, body: opts.text2 });
      return list.map((r) => out(r.name, E.toBlob(new TextEncoder().encode(r.text), 'text/plain'), r.note + ' · ' + r.text.split('\n').length + ' lines'));
    },
  },
  {
    slug: 'regex-studio', cat: 'dev', name: 'Test a regular expression', nameBn: 'রেগুলার এক্সপ্রেশন পরীক্ষা', nameHi: 'रेगुलर एक्सप्रेशन जाँचें',
    desc: 'Type a pattern and watch the matches light up in your text, then copy the list of matches, split the text on the pattern, or escape text into a safe pattern.',
    descBn: 'প্যাটার্ন লিখুন, লেখার মধ্যে মিলগুলো জ্বলে উঠবে; তারপর মিলের তালিকা কপি করুন, প্যাটার্নে ভাগ করুন, বা লেখা থেকে নিরাপদ প্যাটার্ন বানান।',
    descHi: 'पैटर्न लिखें, टेक्स्ट में मैच चमक उठेंगे; फिर मैच की सूची कॉपी करें, पैटर्न पर बाँटें, या टेक्स्ट से सुरक्षित पैटर्न बनाएँ।',
    accept: '', multiple: false, noFiles: true, textInput: 'Your text',
    textPlaceholder: 'paste the text to search in',
    fields: [
      { name: 'pattern', label: 'Pattern', type: 'text', placeholder: '\\d{4}' },
      { name: 'flags', label: 'Flags', type: 'text', value: 'g' },
      { name: 'action', label: 'What to give me', type: 'select', value: 'matches', options: [
        { v: 'matches', label: 'The list of matches' }, { v: 'split', label: 'The text split on the pattern' },
        { v: 'escape', label: 'The text escaped into a pattern' }, { v: 'reference', label: 'A pattern reference sheet' },
      ] },
    ],
    live: (text) => {
      const pattern = (document.querySelector('[name=pattern]') || {}).value || '';
      const flags = (document.querySelector('[name=flags]') || {}).value || 'g';
      if (!pattern.trim()) return [{ label: 'Matches', value: '0' }, { label: 'Tip', value: 'Type a pattern above' }];
      const r = E.regexRun(text, pattern, flags);
      if (!r.ok) return [{ label: 'Pattern problem', value: r.error }];
      const rows = [{ label: 'Matches', value: String(r.matches.length) }];
      const withGroups = r.matches.find((m) => m.groups.length);
      if (withGroups) rows.push({ label: 'Groups in the first match', value: withGroups.groups.map((g) => g === undefined ? '-' : g).join(' | ') });
      rows.push({ label: 'Your text with the matches marked', value: E.regexHighlight(text, pattern, flags) || '<p class="fine">No matches in this text yet.</p>', html: true });
      return rows;
    },
    async run({ opts }) {
      const src = opts.text || '';
      const pattern = (opts.pattern || '').trim();
      if (opts.action === 'reference') {
        const body = E.REGEX_REFERENCE.map(([p, d]) => p.padEnd(10) + '  ' + d).join('\n') + '\n';
        const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
        return [out('regex-reference.txt', blob, E.REGEX_REFERENCE.length + ' patterns explained')];
      }
      if (!src.trim()) throw new Error('Paste the text you want to search first.');
      if (opts.action === 'escape') {
        const body = E.regexEscape(src) + '\n';
        const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
        return [out('escaped-pattern.txt', blob, 'safe to paste into a pattern')];
      }
      if (!pattern) throw new Error('Type a pattern first.');
      if (opts.action === 'split') {
        const parts = E.regexSplit(src, pattern, opts.flags);
        const body = parts.map((p, i) => (i + 1) + '. ' + p).join('\n') + '\n';
        const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
        return [out('split-parts.txt', blob, parts.length + ' part(s)')];
      }
      const r = E.regexRun(src, pattern, opts.flags);
      if (!r.ok) throw new Error(r.error);
      if (!r.matches.length) throw new Error('That pattern does not match anything in this text.');
      const body = r.matches.map((m, i) => (i + 1) + '. "' + m.text + '" at position ' + m.index + (m.groups.length ? '  groups: ' + m.groups.map((g) => g === undefined ? '-' : g).join(', ') : '')).join('\n') + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('matches.txt', blob, r.matches.length + ' match(es)')];
    },
  },

  {
    slug: 'ip-tools', cat: 'dev', name: 'Work out an IP address', nameBn: 'আইপি অ্যাড্রেস বের করুন', nameHi: 'आईपी पता निकालें',
    desc: 'Explain an address in binary and hex, show the network, broadcast, mask and usable range for a CIDR block, turn a range into CIDR blocks, split a block into subnets, or tidy up an IPv6 address.',
    descBn: 'অ্যাড্রেসের বাইনারি-হেক্স, CIDR ব্লকের নেটওয়ার্ক-ব্রডকাস্ট-মাস্ক-রেঞ্জ, রেঞ্জ থেকে CIDR, সাবনেট ভাগ, IPv6 সাজানো।',
    descHi: 'पता बाइनरी और हेक्स में, CIDR ब्लॉक का नेटवर्क, ब्रॉडकास्ट, मास्क और रेंज, रेंज से CIDR, सबनेट में बाँटना, IPv6 सुधारना।',
    accept: '', multiple: false, noFiles: true, textInput: 'Address or block',
    textPlaceholder: '192.168.1.10/24   or   10.0.0.1',
    fields: [
      { name: 'mode', label: 'What to work out', type: 'select', value: 'subnet', options: [
        { v: 'subnet', label: 'Details of a block (network, mask, range)' }, { v: 'explain', label: 'One address in binary and hex' },
        { v: 'range', label: 'CIDR blocks for an address range' }, { v: 'split', label: 'Split a block into subnets' },
        { v: 'v6', label: 'Tidy up an IPv6 address' },
      ] },
      { name: 'extra', label: 'End address, or the new prefix for splitting', type: 'text', placeholder: '10.0.0.255  or  26' },
    ],
    async run({ opts }) {
      const src = (opts.text || '').trim();
      const extra = (opts.extra || '').trim();
      if (!src) throw new Error('Put an address in first.');
      let body, note;
      if (opts.mode === 'explain') {
        body = E.explainIpv4(src).map(([k, v]) => k + ': ' + v).join('\n') + '\n';
        note = 'one address explained';
      } else if (opts.mode === 'subnet') {
        const info = E.subnetInfo(src);
        body = info.rows.map(([k, v]) => k + ': ' + v).join('\n') + '\n';
        note = info.hosts + ' usable addresses';
      } else if (opts.mode === 'range') {
        if (!extra) throw new Error('Put the last address of the range in the second box.');
        const list = E.rangeToCidrs(src, extra);
        body = list.join('\n') + '\n';
        note = list.length + ' block(s)';
      } else if (opts.mode === 'split') {
        if (!extra) throw new Error('Put the new prefix in the second box, like 26.');
        const list = E.splitSubnets(src, extra);
        body = list.join('\n') + '\n';
        note = list.length + ' subnet(s)';
      } else {
        const full = E.ipv6Expand(src);
        body = 'Full: ' + full + '\nShort: ' + E.ipv6Compress(src) + '\n';
        note = 'eight groups, tidied';
      }
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('address.txt', blob, note + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'chmod-calc', cat: 'dev', name: 'File permissions in numbers and letters', nameBn: 'ফাইলের অনুমতি সংখ্যা ও অক্ষরে', nameHi: 'फ़ाइल अनुमतियाँ अंकों और अक्षरों में',
    desc: 'Turn 755 into rwxr-xr-x, or rw-r--r-- into 644, and see in plain words who may do what.',
    descBn: '755 থেকে rwxr-xr-x, বা rw-r--r-- থেকে 644, আর সহজ কথায় কে কী করতে পারে।',
    descHi: '755 से rwxr-xr-x, या rw-r--r-- से 644, और सरल शब्दों में कौन क्या कर सकता है।',
    accept: '', multiple: false, noFiles: true, textInput: 'Permissions',
    textPlaceholder: '755  or  rwxr-xr-x',
    fields: [],
    async run({ opts }) {
      const r = E.chmodParse(opts.text);
      const body = 'Octal: ' + r.octal + '\nSymbolic: ' + r.symbolic + '\nSpecial bits: ' + r.special + '\n\n' + r.explain + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('permissions.txt', blob, r.octal + ' · ' + r.symbolic)];
    },
  },
  {
    slug: 'reference-sheet', cat: 'dev', name: 'Reference sheets', nameBn: 'রেফারেন্স তালিকা', nameHi: 'संदर्भ सूचियाँ',
    desc: 'HTTP status codes, request and response headers, file types, the git commands worth remembering, and the ASCII table, ready to save or copy.',
    descBn: 'HTTP স্ট্যাটাস কোড, হেডার, ফাইল টাইপ, দরকারি git কমান্ড, ASCII টেবিল, সেভ বা কপি করার জন্য।',
    descHi: 'HTTP स्टेटस कोड, हेडर, फ़ाइल प्रकार, काम के git कमांड, ASCII टेबल, सेव या कॉपी के लिए।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'kind', label: 'Which sheet', type: 'select', value: 'status', options: [
        { v: 'status', label: 'HTTP status codes' }, { v: 'headers', label: 'HTTP headers' }, { v: 'mime', label: 'File types (MIME)' },
        { v: 'git', label: 'Git commands' }, { v: 'ascii', label: 'ASCII table' },
      ] },
    ],
    async run({ opts }) {
      const body = E.referenceText(opts.kind);
      const names = { status: 'http-status.txt', headers: 'http-headers.txt', mime: 'file-types.txt', git: 'git-commands.txt', ascii: 'ascii-table.txt' };
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out(names[opts.kind] || 'reference.txt', blob, body.trim().split('\n').length + ' lines · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'playground', cat: 'dev', name: 'Try a bit of HTML, CSS and JavaScript', nameBn: 'HTML, CSS, JS চালিয়ে দেখুন', nameHi: 'HTML, CSS और JavaScript आज़माएँ',
    desc: 'Type a page and see it run straight away in a sealed box. Nothing leaves your browser and nothing on your device is touched.',
    descBn: 'পেজ লিখুন, সাথে সাথে বন্ধ বাক্সে চালতে দেখুন। কিছুই ব্রাউজার ছাড়ে না।',
    descHi: 'पेज लिखें, तुरंत बंद डिब्बे में चलता देखें। कुछ भी ब्राउज़र से बाहर नहीं जाता।',
    accept: '', multiple: false, noFiles: true, textInput: 'Your HTML, CSS and JavaScript',
    textPlaceholder: '<h1>Hello</h1>\n<script>document.querySelector("h1").textContent = "Hello " + new Date().getFullYear()</script>',
    fields: [],
    live: (text) => {
      if (!text.trim()) return [{ label: 'Preview', value: '<p class="fine">Type a little HTML above and it runs here.</p>', html: true }];
      const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data: blob:; frame-src \'none\'; form-action \'none\'; base-uri \'none\'">';
      const doc = '<!doctype html><meta charset="utf-8">' + csp + '<style>body{font:14px system-ui,sans-serif;margin:10px;color:#1c2024}</style>' + text;
      const safe = doc.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
      return [{ label: 'Preview', value: '<iframe class="playframe" sandbox="allow-scripts allow-forms" srcdoc="' + safe + '"></iframe>', html: true }];
    },
    async run({ opts }) {
      const src = opts.text || '';
      if (!src.trim()) throw new Error('Type a little HTML first.');
      const doc = '<!doctype html>\n<!-- Exported from the FormReady playground. The sealed preview lived only inside the tool. Opened on its own, this file runs as an ordinary web page: it can load files and pictures from other sites and send things out, exactly like any other HTML file. -->\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>Playground page</title>\n<style>\nbody{font:16px/1.5 system-ui,sans-serif;margin:2rem;color:#1c2024}\n</style>\n</head>\n<body>\n' + src + '\n</body>\n</html>\n';
      const blob = E.toBlob(new TextEncoder().encode(doc), 'text/html');
      return [out('playground.html', blob, 'ready to open in a browser · ' + E.fmtKB(blob.size))];
    },
  },

  /* ---------------- DESIGN (B4) ---------------- */
  {
    slug: 'color-info', cat: 'design', name: 'Colour values', nameBn: 'রঙের মান', nameHi: 'रंग के मान',
    desc: 'Pick a colour and get HEX, RGB and HSL, a light-to-dark set of the same colour, how two colours read against each other, or a matching palette.',
    descBn: 'রঙ বাছুন, HEX, RGB, HSL পান, সেই রঙের হালকা থেকে গাঢ় ধারা, দুই রঙের পড়ার মাপ, বা মিলিয়ে যাওয়া রঙের সেট।',
    descHi: 'रंग चुनें और HEX, RGB, HSL पाएँ, उसी रंग का हल्के से गहरा क्रम, दो रंगों की पठनीयता, या मिलता-जुलता पैलेट।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'mode', label: 'What you need', type: 'select', wide: true, value: 'values', options: [
        { v: 'values', label: 'The values of one colour' },
        { v: 'ramp', label: 'The same colour, light to dark' },
        { v: 'contrast', label: 'How two colours read together' },
        { v: 'harmony', label: 'Colours that go with it' },
      ] },
      { name: 'color', label: 'Colour', type: 'color', value: '#087f70' },
      { name: 'color2', label: 'Second colour (the background)', type: 'color', value: '#ffffff', showFor: ['contrast'] },
      { name: 'count', label: 'How many steps', type: 'number', value: 9, showFor: ['ramp'] },
      { name: 'kind', label: 'Kind of match', type: 'select', value: 'complementary', showFor: ['harmony'], options: [
        { v: 'complementary', label: 'Opposite' },
        { v: 'analogous', label: 'Neighbours' },
        { v: 'triadic', label: 'Three evenly spaced' },
        { v: 'split', label: 'Opposite, split in two' },
        { v: 'tetradic', label: 'Four evenly spaced' },
      ] },
    ],
    async run({ opts }) {
      const enc = (t, type) => E.toBlob(new TextEncoder().encode(t), type);
      const mode = opts.mode || 'values';
      if (mode === 'ramp') {
        const steps = E.colourRamp(opts.color || '#087f70', +opts.count || 9);
        const css = ':root {\n' + steps.map((s, i) => '  --shade-' + i + ': ' + s.hex + ';').join('\n') + '\n}\n';
        const png = await E.canvasToBlob(E.rampPreview(steps), 'image/png');
        return [
          out('shades.css', enc(css, 'text/css'), steps.length + ' steps'),
          out('shades.txt', enc(steps.map((s) => s.hex).join('\n') + '\n', 'text/plain'), 'light to dark'),
          out('shades.png', png, steps.length + ' steps drawn out'),
        ];
      }
      if (mode === 'contrast') {
        const a = opts.color || '#087f70';
        const b = opts.color2 || '#ffffff';
        const r = E.contrastRatio(a, b);
        const verdict = (ok) => (ok ? 'passes' : 'fails');
        const lines = [
          'Text colour: ' + a,
          'Background: ' + b,
          'Contrast: ' + r.ratio + ' to 1',
          'Small text (AA, 4.5): ' + verdict(r.aa),
          'Small text (AAA, 7): ' + verdict(r.aaa),
          'Large text (AA, 3): ' + verdict(r.aaLarge),
          'Large text (AAA, 4.5): ' + verdict(r.aaaLarge),
        ];
        const png = await E.canvasToBlob(E.swatchStrip([a, b], { width: 600, height: 220 }), 'image/png');
        return [
          out('contrast.txt', enc(lines.join('\n') + '\n', 'text/plain'), r.ratio + ' to 1'),
          out('contrast-swatch.png', png, 'the two colours side by side'),
        ];
      }
      if (mode === 'harmony') {
        const hexes = E.colourHarmony(opts.color || '#087f70', opts.kind || 'complementary');
        const css = ':root {\n' + hexes.map((hx, i) => '  --tone-' + (i + 1) + ': ' + hx + ';').join('\n') + '\n}\n';
        const png = await E.canvasToBlob(E.swatchStrip(hexes), 'image/png');
        return [
          out('palette.css', enc(css, 'text/css'), hexes.join(' ')),
          out('palette.txt', enc(hexes.join('\n') + '\n', 'text/plain'), hexes.length + ' colours'),
          out('palette-swatch.png', png, hexes.length + ' colours drawn out'),
        ];
      }
      const c = E.colorReport(opts.color || '#087f70');
      const text = c.hex + '\nRGB: ' + c.rgb.r + ', ' + c.rgb.g + ', ' + c.rgb.b + '\nHSL: ' + c.hsl.h + 'deg, ' + c.hsl.s + '%, ' + c.hsl.l + '%\n';
      const sw = E.canvas(600, 300, c.hex);
      const png = await E.canvasToBlob(sw, 'image/png');
      return [
        out('colour.png', png, c.hex),
        out('colour.txt', enc(text, 'text/plain'), 'HEX, RGB and HSL'),
      ];
    },
  },
  {
    slug: 'css-gradient', cat: 'design', name: 'Gradient', nameBn: 'গ্রেডিয়েন্ট', nameHi: 'ग्रेडिएंट',
    desc: 'Two colours into CSS you can paste, with a preview image.',
    descBn: 'দুই রঙ থেকে CSS আর প্রিভিউ ছবি।',
    descHi: 'दो रंगों से CSS और प्रीव्यू तस्वीर।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'from', label: 'From', type: 'color', value: '#087f70' },
      { name: 'to', label: 'To', type: 'color', value: '#f5b942' },
      { name: 'angle', label: 'Angle', type: 'number', value: 135 },
      { name: 'type', label: 'Type', type: 'select', value: 'linear', options: [{ v: 'linear', label: 'Linear' }, { v: 'radial', label: 'Radial' }] },
    ],
    async run({ opts }) {
      const css = E.cssGradient({ from: opts.from, to: opts.to, angle: +opts.angle, type: opts.type });
      const c = E.canvas(600, 300), ctx = c.getContext('2d');
      const g = opts.type === 'radial'
        ? ctx.createRadialGradient(300, 150, 10, 300, 150, 340)
        : (() => { const a = (+opts.angle || 0) * Math.PI / 180; const dx = Math.cos(a) * 300, dy = Math.sin(a) * 150; return ctx.createLinearGradient(300 - dx, 150 - dy, 300 + dx, 150 + dy); })();
      g.addColorStop(0, opts.from); g.addColorStop(1, opts.to);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 600, 300);
      const png = await E.canvasToBlob(c, 'image/png');
      return [
        out('gradient.png', png, opts.from + ' to ' + opts.to),
        out('gradient.css', E.toBlob(new TextEncoder().encode(css + '\n'), 'text/css'), css),
      ];
    },
  },

  /* ---------------- BUSINESS (B4) ---------------- */
  {
    slug: 'loan-emi', cat: 'business', name: 'Loan EMI', nameBn: 'লোনের EMI', nameHi: 'लोन की EMI',
    desc: 'Monthly payment, total payment and total interest.',
    descBn: 'মাসিক কিস্তি, মোট দেওয়া আর মোট সুদ।',
    descHi: 'महीने की किस्त, कुल भुगतान और कुल ब्याज।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'principal', label: 'Loan amount', type: 'number', value: 200000 },
      { name: 'rate', label: 'Yearly interest %', type: 'number', value: 11 },
      { name: 'months', label: 'Months', type: 'number', value: 24 },
    ],
    async run({ opts }) {
      const r = E.emi({ principal: opts.principal, rate: opts.rate, months: opts.months });
      const text = 'Loan ' + opts.principal + ' at ' + opts.rate + '% for ' + opts.months + ' months\nEMI: ' + r.emi + '\nTotal paid: ' + r.total + '\nTotal interest: ' + r.interest + '\n';
      return [out('emi.txt', E.toBlob(new TextEncoder().encode(text), 'text/plain'), 'EMI ' + r.emi + ', interest ' + r.interest)];
    },
  },
  {
    slug: 'utm-builder', cat: 'business', name: 'Campaign link', nameBn: 'ক্যাম্পেইন লিংক', nameHi: 'कैंपेन लिंक',
    desc: 'Add tracking tags to a link so you can see what brought visitors, or take those tags off a link someone shared with you.',
    descBn: 'লিংকে ট্র্যাকিং ট্যাগ লাগান, বা কেউ পাঠানো লিংক থেকে ট্যাগ ছাড়িয়ে নিন।',
    descHi: 'लिंक पर ट्रैकिंग टैग लगाएँ, या किसी के भेजे लिंक से टैग हटाएँ।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'A link to clean up (one per line)',
    textPlaceholder: 'https://example.com/page?utm_source=whatsapp&utm_medium=social&fbclid=abc',
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', value: 'build', options: [
        { v: 'build', label: 'Add tracking tags' }, { v: 'clean', label: 'Take tracking tags off' },
      ] },
      { name: 'url', label: 'Your link (for adding tags)', type: 'text', placeholder: 'https://example.com/page' },
      { name: 'source', label: 'Source (e.g. whatsapp)', type: 'text', value: 'whatsapp' },
      { name: 'medium', label: 'Medium (e.g. social)', type: 'text', value: 'social' },
      { name: 'campaign', label: 'Campaign name', type: 'text' },
    ],
    async run({ opts }) {
      if (opts.mode === 'clean') {
        const r = E.stripTracking((opts.text || '').trim() || opts.url);
        const body = r.clean.join('\n') + '\n\n' + (r.removed.length ? 'Tags taken off: ' + r.removed.join(', ') + '\n' : 'Nothing to take off, the link was already clean.\n');
        const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
        return [out('clean-links.txt', blob, (r.removed.length ? r.removed.length + ' tag(s) removed' : 'already clean') + ' · ' + r.clean.length + ' link(s)')];
      }
      const link = E.utmLink({ url: opts.url, source: opts.source, medium: opts.medium, campaign: opts.campaign });
      return [out('campaign-link.txt', E.toBlob(new TextEncoder().encode(link + '\n'), 'text/plain'), link.slice(0, 70))];
    },
  },
  /* ---------------- MEDIA (B5) ---------------- */
  {
    slug: 'video-frames', cat: 'media', name: 'Photos from a video', nameBn: 'ভিডিও থেকে ছবি', nameHi: 'वीडियो से तस्वीरें',
    desc: 'Grab still frames spread across a video and download them as a ZIP.',
    descBn: 'ভিডিও থেকে কয়েকটা ফ্রেম ছবি নিন, ZIP-এ নামান।',
    descHi: 'वीडियो से कुछ फ़्रेम तस्वीरें निकालें, ZIP में डाउनलोड करें।',
    accept: 'video/*', multiple: false,
    fields: [
      { name: 'count', label: 'How many frames', type: 'number', value: 6 },
      { name: 'format', label: 'Save as', type: 'select', value: 'image/jpeg', options: [{ v: 'image/jpeg', label: 'JPG' }, { v: 'image/png', label: 'PNG' }] },
    ],
    warn: 'The browser can only read video formats it can play (MP4/H.264, WebM). Other files are refused rather than guessed at.',
    async run({ files, opts, log }) {
      const r = await E.videoFrames(files[0], { count: +opts.count, format: opts.format, onStep: (i, n) => log('Frame ' + i + ' of ' + n, n ? i / n : undefined) });
      /* frames only: "Download all" zips them, so a zip row would count and size them twice */
      return r.frames.map((f) => out(f.name, f.blob, 'at ' + f.at.toFixed(1) + 's · ' + E.fmtKB(f.blob.size)));
    },
  },
  {
    slug: 'audio-waveform', cat: 'media', name: 'Sound picture', nameBn: 'শব্দের ছবি', nameHi: 'आवाज़ की तस्वीर',
    desc: 'A waveform image of any audio file, for a video thumbnail or a check.',
    descBn: 'অডিও ফাইলের ওয়েভফর্ম ছবি।',
    descHi: 'ऑडियो फ़ाइल की वेवफ़ॉर्म तस्वीर।',
    accept: 'audio/*,video/*', multiple: false,
    fields: [{ name: 'color', label: 'Wave colour', type: 'color', value: '#087f70' }],
    async run({ files, opts }) {
      const audio = await E.decodeAudioFile(files[0]);
      const c = E.audioWaveform(audio, { color: opts.color });
      const png = await E.canvasToBlob(c, 'image/png');
      const secs = Math.round(audio.duration * 10) / 10;
      return [out(E.baseName(files[0].name) + '-wave.png', png, secs + 's · ' + audio.numberOfChannels + ' channel(s) · ' + E.fmtKB(png.size))];
    },
  },
  {
    slug: 'audio-clip', cat: 'media', name: 'Edit audio', nameBn: 'অডিও সম্পাদনা', nameHi: 'ऑडियो संपादन',
    desc: 'Cut a section, fade it in or out, change the volume or the speed, play it backwards, even out the loudness, cut the quiet gaps, switch mono or stereo, or join several files, saved as WAV.',
    descBn: 'একটা অংশ কাটুন, শুরুতে বা শেষে ফেড করুন, আওয়াজ বা গতি বদলান, উল্টো চালান, জোরে-সমান করুন, চুপ থাকা অংশ বাদ দিন, মোনো বা স্টেরিও করুন, বা কয়েকটা ফাইল জোড়া দিন, WAV-এ সেভ হবে।',
    descHi: 'एक हिस्सा काटें, शुरू या अंत में फ़ेड करें, आवाज़ या गति बदलें, उलटा चलाएँ, आवाज़ बराबर करें, खामोश हिस्से हटाएँ, मोनो या स्टीरियो करें, या कई फ़ाइलें जोड़ें, WAV में सेव होगा।',
    accept: 'audio/*,video/*', multiple: true,
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', wide: true, value: 'trim', options: [
        { v: 'trim', label: 'Cut a section' },
        { v: 'fade', label: 'Fade in and out' },
        { v: 'volume', label: 'Make it louder or quieter' },
        { v: 'speed', label: 'Change the speed' },
        { v: 'reverse', label: 'Play it backwards' },
        { v: 'normalise', label: 'Even out the loudness' },
        { v: 'silence', label: 'Cut the quiet gaps' },
        { v: 'channels', label: 'Mono or stereo' },
        { v: 'join', label: 'Join files end to end' },
      ] },
      { name: 'start', label: 'Start (seconds)', type: 'number', value: 0, showFor: ['trim'] },
      { name: 'end', label: 'End (seconds, blank = to the end)', type: 'number', showFor: ['trim'] },
      { name: 'fadeIn', label: 'Fade in for (seconds)', type: 'number', value: 1, showFor: ['fade'] },
      { name: 'fadeOut', label: 'Fade out for (seconds)', type: 'number', value: 1, showFor: ['fade'] },
      { name: 'volume', label: 'Volume (100 = unchanged)', type: 'number', value: 150, showFor: ['volume'] },
      { name: 'speed', label: 'Speed (100 = unchanged)', type: 'number', value: 125, showFor: ['speed'] },
      { name: 'thresholdDb', label: 'Treat as quiet below (dB)', type: 'number', value: -40, showFor: ['silence'] },
      { name: 'keepSec', label: 'Keep this much around each sound (seconds)', type: 'number', value: 0.1, showFor: ['silence'] },
      { name: 'chans', label: 'Save as', type: 'select', value: 'mono', showFor: ['channels'], options: [{ v: 'mono', label: 'Mono (one channel)' }, { v: 'stereo', label: 'Stereo (two channels)' }] },
    ],
    warn: 'Output is WAV (uncompressed, large). MP3 encoding needs a paid or very heavy library, so it is left out on purpose.',
    async run({ files, opts }) {
      const mode = opts.mode || 'trim';
      if (mode === 'join') {
        if (!files || files.length < 2) throw new Error('Add two or more files, in the order you want them joined.');
        const bufs = [];
        for (const f of files) bufs.push(await E.decodeAudioFile(f));
        const joined = E.audioJoin(bufs);
        const wav = E.audioToWav(joined);
        return [out('joined.wav', E.toBlob(wav, 'audio/wav'), files.length + ' files · ' + joined.duration.toFixed(1) + 's · ' + E.fmtKB(wav.length))];
      }
      const audio = await E.decodeAudioFile(files[0]);
      let result = audio, note = '';
      if (mode === 'trim') {
        const end = opts.end === '' || opts.end == null ? null : +opts.end;
        result = E.sliceAudio(audio, { start: +opts.start || 0, end });
        note = 'cut · ';
      } else if (mode === 'fade') {
        result = E.audioFade(audio, { inSec: +opts.fadeIn || 0, outSec: +opts.fadeOut || 0 });
        note = 'faded ' + (+opts.fadeIn || 0) + 's in, ' + (+opts.fadeOut || 0) + 's out · ';
      } else if (mode === 'volume') {
        const pct = +opts.volume || 100;
        result = E.audioGain(audio, pct / 100);
        note = 'volume ' + pct + '% · ';
      } else if (mode === 'speed') {
        const pct = +opts.speed || 100;
        result = E.audioSpeed(audio, pct / 100);
        note = 'speed ' + pct + '% · ';
      } else if (mode === 'reverse') {
        result = E.audioReverse(audio);
        note = 'reversed · ';
      } else if (mode === 'normalise') {
        const r = E.audioNormalise(audio, 0.95);
        result = r.audio;
        note = r.peak ? 'loudness evened, peak was ' + Math.round(r.peak * 100) + '% · ' : 'already silent · ';
      } else if (mode === 'silence') {
        const r = E.audioRemoveSilence(audio, { thresholdDb: +opts.thresholdDb || -40, keepSec: +opts.keepSec || 0 });
        result = r.audio;
        note = 'took out ' + r.removedSec.toFixed(1) + 's of quiet · ';
      } else if (mode === 'channels') {
        result = E.audioChannels(audio, opts.chans === 'stereo' ? 'stereo' : 'mono');
        note = (opts.chans === 'stereo' ? 'stereo' : 'mono') + ' · ';
      } else {
        throw new Error('Pick what to do first.');
      }
      const wav = E.audioToWav(result);
      return [out(E.baseName(files[0].name) + '-' + mode + '.wav', E.toBlob(wav, 'audio/wav'), note + result.duration.toFixed(1) + 's · ' + E.fmtKB(wav.length))];
    },
  },
  /* ---------------- DEVELOPER TOOLS (B13) ---------------- */
  {
    slug: 'browser-info', cat: 'dev', name: 'What your browser shows a site', nameBn: 'আপনার ব্রাউজার সাইটকে কী দেখায়', nameHi: 'आपका ब्राउज़र साइट को क्या दिखाता है',
    desc: 'See the details your browser hands to every website, or read a user agent string and find out which browser, system and device it came from.',
    descBn: 'আপনার ব্রাউজার প্রতিটি সাইটকে যে তথ্য দেয় তা দেখুন, বা ইউজার এজেন্ট থেকে ব্রাউজার-সিস্টেম-ডিভাইস চিনুন।',
    descHi: 'देखें आपका ब्राउज़र हर साइट को क्या बताता है, या यूज़र एजेंट से ब्राउज़र, सिस्टम और डिवाइस पहचानें।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'A user agent string (only for the second choice)',
    textPlaceholder: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
    fields: [
      { name: 'mode', label: 'What to show', type: 'select', value: 'this', options: [
        { v: 'this', label: 'This browser, right now' }, { v: 'ua', label: 'Read a user agent string' },
      ] },
    ],
    async run({ opts }) {
      const rows = opts.mode === 'ua' ? E.parseUserAgent(opts.text) : E.browserFacts();
      const body = rows.map(([k, v]) => k.padEnd(18) + '  ' + v).join('\n') + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out(opts.mode === 'ua' ? 'user-agent.txt' : 'browser.txt', blob, rows.length + ' details · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'timestamp', cat: 'dev', name: 'Unix time and dates', nameBn: 'ইউনিক্স সময় ও তারিখ', nameHi: 'यूनिक्स समय और तारीख',
    desc: 'Turn a Unix timestamp into a readable date in your time zone, or turn a date into Unix seconds and milliseconds.',
    descBn: 'ইউনিক্স টাইমস্ট্যাম্পকে আপনার সময় অনুযায়ী তারিখে বদলান, বা তারিখ থেকে সেকেন্ড-মিলিসেকেন্ড নিন।',
    descHi: 'यूनिक्स टाइमस्टैम्प को अपने समय क्षेत्र की तारीख में बदलें, या तारीख से सेकंड और मिलीसेकंड निकालें।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'Timestamp or date',
    textPlaceholder: '1765300000   or   2026-12-09 21:30',
    fields: [
      { name: 'mode', label: 'What you have', type: 'select', value: 'now', options: [
        { v: 'now', label: 'Right now' }, { v: 'from', label: 'A Unix timestamp' }, { v: 'to', label: 'A date or time' },
      ] },
    ],
    async run({ opts }) {
      const rows = opts.mode === 'from' ? E.epochToRows(opts.text) : opts.mode === 'to' ? E.dateToRows(opts.text) : E.stampRows(new Date());
      const body = rows.map(([k, v]) => k.padEnd(18) + '  ' + v).join('\n') + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('time.txt', blob, rows[3][1] + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'jwt-decode', cat: 'dev', name: 'Read a login token', nameBn: 'লগইন টোকেন পড়ুন', nameHi: 'लॉगिन टोकन पढ़ें',
    desc: 'Paste a JSON web token and see the header and the claims inside it, with the expiry written as a date. The signature is not checked, and nothing is sent anywhere.',
    descBn: 'JSON ওয়েব টোকেন পেস্ট করুন, ভেতরের হেডার ও দাবিগুলো দেখুন, মেয়াদ তারিখে দেখুন। সই যাচাই হয় না, কিছু পাঠানো হয় না।',
    descHi: 'JSON वेब टोकन पेस्ट करें, अंदर का हेडर और दावे देखें, समय-सीमा तारीख में देखें। हस्ताक्षर जाँचा नहीं जाता, कुछ भेजा नहीं जाता।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'Paste the token',
    textPlaceholder: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature',
    fields: [],
    async run({ opts }) {
      const t = E.jwtDecode(opts.text);
      const body = 'HEADER\n' + JSON.stringify(t.header, null, 2) + '\n\nPAYLOAD\n' + JSON.stringify(t.payload, null, 2) + '\n'
        + (t.claims.length ? '\nCLAIMS\n' + t.claims.map(([k, v]) => k.padEnd(15) + '  ' + v).join('\n') + '\n' : '')
        + '\nNOTE\nThe signature was not checked, so this only shows what the token says. Algorithm: ' + t.algorithm
        + (t.algorithm === 'none' ? ' (unsigned, treat it as untrusted).' : '.') + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('token.txt', blob, (t.claims.length ? t.claims.length + ' claims' : 'no time claims') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'token-inspector', cat: 'dev', name: 'Check a token or key', nameBn: 'টোকেন বা কী পরীক্ষা করুন', nameHi: 'टोकन या कुंजी जाँचें',
    desc: 'Paste an API key, secret or token and see how long it is, what it is made of, how much guessing it would take, and whether it looks like a known kind.',
    descBn: 'API কী বা টোকেন পেস্ট করুন, দেখুন কত লম্বা, কী দিয়ে তৈরি, আন্দাজ করা কত কঠিন, আর চেনা কোনো ধরন কি না।',
    descHi: 'API कुंजी या टोकन पेस्ट करें, देखें कितना लंबा है, किससे बना है, अनुमान लगाना कितना कठिन है, और क्या यह जानी-पहचानी किस्म है।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'Paste the token or key',
    textPlaceholder: 'sk_test_... or a 32-character hex string',
    fields: [],
    async run({ opts }) {
      const r = E.inspectToken(opts.text);
      const rows = [
        ['Length', r.length + ' characters'],
        ['Made of', r.classes.lower + ' small letters, ' + r.classes.upper + ' capitals, ' + r.classes.digits + ' digits, ' + r.classes.symbols + ' symbols'],
        ['Rough guessing work', 'about ' + r.bits + ' bits, which is ' + r.verdict],
        ['Looks like', r.shapes.length ? r.shapes.join(', ') : 'no common shape'],
      ];
      if (r.repeated) rows.push(['Repeat', 'a character repeats four times or more, which real random keys rarely do']);
      rows.push(['Reminder', 'any key you paste here has been on screen. If it is live, change it.']);
      const body = rows.map(([k, v]) => k.padEnd(22) + '  ' + v).join('\n') + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('token-check.txt', blob, r.length + ' characters · ' + r.verdict)];
    },
  },
  {
    slug: 'mock-data', cat: 'data', name: 'Make sample data', nameBn: 'নমুনা ডেটা বানান', nameHi: 'नमूना डेटा बनाएँ',
    desc: 'Fill a table with made-up people, orders, companies or support tickets, as CSV or JSON, for testing a sheet or a form.',
    descBn: 'পরীক্ষার জন্য ভুয়ো মানুষ, অর্ডার, কোম্পানি বা টিকিটের টেবিল CSV বা JSON-এ বানান।',
    descHi: 'जाँच के लिए नकली लोग, ऑर्डर, कंपनी या टिकट की टेबल CSV या JSON में बनाएँ।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'preset', label: 'What kind of rows', type: 'select', value: 'people', options: [
        { v: 'people', label: 'People: name, email, phone, city, joined' },
        { v: 'orders', label: 'Orders: id, date, customer, item, amount, status' },
        { v: 'companies', label: 'Companies: name, domain, city, people, founded' },
        { v: 'tickets', label: 'Support tickets: id, opened, subject, raised by, priority, status' },
      ] },
      { name: 'rows', label: 'How many rows', type: 'number', value: 10 },
      { name: 'seed', label: 'Seed (same seed, same rows)', type: 'number', value: 1 },
      { name: 'format', label: 'Format', type: 'select', value: 'csv', options: [{ v: 'csv', label: 'CSV' }, { v: 'json', label: 'JSON' }] },
    ],
    async run({ opts }) {
      const r = E.mockData({ preset: opts.preset, rows: +opts.rows, seed: +opts.seed, format: opts.format });
      const json = opts.format === 'json';
      const blob = E.toBlob(new TextEncoder().encode(r.text), json ? 'application/json' : 'text/plain');
      return [out(opts.preset + '-sample.' + (json ? 'json' : 'csv'), blob, r.count + ' rows, ' + r.cols.length + ' columns · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'gitignore', cat: 'dev', name: 'Make a .gitignore', nameBn: 'একটা .gitignore বানান', nameHi: '.gitignore बनाएँ',
    desc: 'Tick the kinds of files in your project and get a .gitignore that keeps junk and secrets out of your commits.',
    descBn: 'প্রজেক্টে কোন ধরনের ফাইল আছে টিক দিন, কমিট থেকে আবর্জনা আর গোপন ফাইল বাদ রাখার .gitignore পান।',
    descHi: 'प्रोजेक्ट में किस तरह की फाइलें हैं चुनें, कमिट से कचरा और गोपनीय फाइलें बाहर रखने वाला .gitignore पाएँ।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'node', label: 'Node / JavaScript', type: 'check', value: true },
      { name: 'python', label: 'Python', type: 'check', value: false },
      { name: 'macos', label: 'macOS files', type: 'check', value: true },
      { name: 'windows', label: 'Windows files', type: 'check', value: false },
      { name: 'vscode', label: 'VS Code settings', type: 'check', value: true },
      { name: 'jetbrains', label: 'JetBrains settings', type: 'check', value: false },
      { name: 'java', label: 'Java', type: 'check', value: false },
      { name: 'go', label: 'Go', type: 'check', value: false },
      { name: 'rust', label: 'Rust', type: 'check', value: false },
      { name: 'php', label: 'PHP', type: 'check', value: false },
      { name: 'dotenv', label: '.env secret files', type: 'check', value: true },
      { name: 'logs', label: 'Logs and temp files', type: 'check', value: true },
    ],
    async run({ opts }) {
      const keys = Object.keys(opts).filter((k) => opts[k] === true || opts[k] === 'true');
      const body = E.gitignoreFor(keys);
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('.gitignore', blob, keys.length + ' sets · ' + (body.split('\n').length - 1) + ' lines')];
    },
  },
  {
    slug: 'commit-helper', cat: 'dev', name: 'Write a commit message', nameBn: 'কমিট মেসেজ লিখুন', nameHi: 'कमिट संदेश लिखें',
    desc: 'Build a tidy commit message in the usual type(scope): summary shape, or check a message you already wrote.',
    descBn: 'চেনা type(scope): সারাংশ ছাঁচে কমিট মেসেজ বানান, বা লেখা মেসেজ পরীক্ষা করুন।',
    descHi: 'जाने-पहचाने type(scope): सारांश ढाँचे में कमिट संदेश बनाएँ, या लिखा हुआ संदेश जाँचें।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'The change in one short line, or a message to check',
    textPlaceholder: 'add exam photo preset for WBJEE 2026',
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', value: 'build', options: [
        { v: 'build', label: 'Build a message' }, { v: 'check', label: 'Check a message' },
      ] },
      { name: 'type', label: 'Type', type: 'select', value: 'feat', options: E.COMMIT_TYPES.map((t) => ({ v: t, label: t })) },
      { name: 'scope', label: 'Scope (optional)', type: 'text', placeholder: 'exam-presets' },
      { name: 'body', label: 'Longer note (optional)', type: 'text' },
      { name: 'breaking', label: 'This breaks something', type: 'check', value: false },
    ],
    async run({ opts }) {
      if (opts.mode === 'check') {
        const rows = E.checkCommit(opts.text);
        const body = rows.map(([k, v]) => k.padEnd(18) + '  ' + v).join('\n') + '\n';
        const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
        return [out('commit-check.txt', blob, rows.length + ' checks')];
      }
      const msg = E.conventionalCommit({ type: opts.type, scope: opts.scope, subject: opts.text, body: opts.body, breaking: !!opts.breaking });
      const blob = E.toBlob(new TextEncoder().encode(msg), 'text/plain');
      return [out('commit-message.txt', blob, msg.split('\n')[0].length + ' characters in the first line')];
    },
  },
  {
    slug: 'branch-name', cat: 'dev', name: 'Name a branch', nameBn: 'ব্রাঞ্চের নাম দিন', nameHi: 'ब्रांच का नाम दें',
    desc: 'Turn a description of the work into a clean branch name, or check that a branch name will be accepted.',
    descBn: 'কাজের বর্ণনা থেকে পরিষ্কার ব্রাঞ্চ নাম বানান, বা নামটা গ্রহণযোগ্য কি না দেখুন।',
    descHi: 'काम के विवरण से साफ ब्रांच नाम बनाएँ, या जाँचें कि नाम स्वीकार होगा या नहीं।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'What the work is, or a branch name to check',
    textPlaceholder: 'Fix the photo size preset for WBJEE forms',
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', value: 'make', options: [
        { v: 'make', label: 'Make a branch name' }, { v: 'check', label: 'Check a branch name' },
      ] },
      { name: 'prefix', label: 'Prefix', type: 'select', value: 'feature', options: [
        { v: 'feature', label: 'feature/' }, { v: 'fix', label: 'fix/' }, { v: 'chore', label: 'chore/' }, { v: 'docs', label: 'docs/' }, { v: 'none', label: 'No prefix' },
      ] },
      { name: 'maxLength', label: 'Longest name', type: 'number', value: 50 },
    ],
    async run({ opts }) {
      if (opts.mode === 'check') {
        const rows = E.checkBranchName(opts.text);
        const body = rows.map(([k, v]) => k.padEnd(12) + '  ' + v).join('\n') + '\n';
        const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
        return [out('branch-check.txt', blob, rows[1][1].slice(0, 40))];
      }
      const name = E.branchSlug(opts.text, { prefix: opts.prefix, maxLength: +opts.maxLength });
      const blob = E.toBlob(new TextEncoder().encode(name + '\n'), 'text/plain');
      return [out('branch-name.txt', blob, name.length + ' characters')];
    },
  },
  {
    slug: 'semver', cat: 'dev', name: 'Compare versions', nameBn: 'ভার্সন মিলিয়ে দেখুন', nameHi: 'वर्ज़न तुलना करें',
    desc: 'See which of two versions is newer, check whether a version fits a range like ^1.2.0, or work out the next version after a release.',
    descBn: 'দুই ভার্সনের মধ্যে কোনটা নতুন দেখুন, ^1.2.0-এর মতো রেঞ্জে পড়ে কি না দেখুন, বা পরের ভার্সন বের করুন।',
    descHi: 'दो वर्ज़न में कौन नया है देखें, ^1.2.0 जैसी रेंज में आता है या नहीं जाँचें, या अगला वर्ज़न निकालें।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'The version',
    textPlaceholder: '1.4.2',
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', value: 'compare', options: [
        { v: 'compare', label: 'Compare with another version' }, { v: 'range', label: 'Check it against a range' }, { v: 'bump', label: 'Work out the next version' },
      ] },
      { name: 'other', label: 'The other version, or the range', type: 'text', placeholder: '2.0.0   or   ^1.2.0   or   >=1.0.0 <2.0.0' },
      { name: 'part', label: 'Which number to raise', type: 'select', value: 'patch', options: [
        { v: 'major', label: 'Major' }, { v: 'minor', label: 'Minor' }, { v: 'patch', label: 'Patch' }, { v: 'prerelease', label: 'Pre-release' },
      ] },
    ],
    async run({ opts }) {
      const v = String(opts.text || '').trim();
      if (!v) throw new Error('Put a version in first, like 1.4.2.');
      let rows;
      if (opts.mode === 'compare') {
        const other = String(opts.other || '').trim();
        if (!other) throw new Error('Put the second version in the other box.');
        const c = E.semverCompare(v, other);
        rows = [
          ['First', v],
          ['Second', other],
          ['Newer', c === 0 ? 'they are the same version' : c > 0 ? v + ' is newer' : other + ' is newer'],
          ['Sort order', c === 0 ? 'equal' : c > 0 ? v + ' comes after ' + other : v + ' comes before ' + other],
        ];
      } else if (opts.mode === 'range') {
        const range = String(opts.other || '').trim();
        if (!range) throw new Error('Put a range in the other box, like ^1.2.0.');
        const ok = E.semverSatisfies(v, range);
        rows = [['Version', v], ['Range', range], ['Fits', ok ? 'yes, it fits' : 'no, it is outside the range']];
      } else {
        const next = E.semverBump(v, opts.part);
        rows = [['Now', v], ['Next ' + opts.part, next], ['Tag to make', 'v' + next]];
      }
      const body = rows.map(([k, x]) => k.padEnd(12) + '  ' + x).join('\n') + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('version.txt', blob, rows[rows.length - 1][1])];
    },
  },
  {
    slug: 'cron-helper', cat: 'dev', name: 'Read a cron schedule', nameBn: 'ক্রন সময়সূচি পড়ুন', nameHi: 'क्रॉन शेड्यूल पढ़ें',
    desc: 'Type a five-part cron line and see what each part means, with the next few times it will run in your time zone.',
    descBn: 'পাঁচ অংশের ক্রন লাইন লিখুন, প্রতিটি অংশের মানে আর আপনার সময়ে পরের কয়েকবার কখন চলবে দেখুন।',
    descHi: 'पाँच हिस्सों वाली क्रॉन लाइन लिखें, हर हिस्से का मतलब और अपने समय में अगली कुछ बार कब चलेगी देखें।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'The cron line',
    textPlaceholder: '*/15 9-18 * * 1-5',
    fields: [
      { name: 'mode', label: 'What to show', type: 'select', value: 'both', options: [
        { v: 'both', label: 'Meaning and next runs' }, { v: 'explain', label: 'Only the meaning' }, { v: 'next', label: 'Only the next runs' },
      ] },
      { name: 'count', label: 'How many next runs', type: 'number', value: 5 },
    ],
    async run({ opts }) {
      const expr = String(opts.text || '').trim();
      if (!expr) throw new Error('Put a cron line in first, like 0 9 * * 1-5.');
      const parts = [];
      if (opts.mode !== 'next') {
        const rows = E.cronRows(expr);
        parts.push('WHAT EACH PART MEANS', rows.map(([k, v]) => k.padEnd(14) + '  ' + v).join('\n'));
      }
      let next = [];
      if (opts.mode !== 'explain') {
        next = E.cronNext(expr, +opts.count || 5);
        parts.push('NEXT RUNS IN YOUR TIME ZONE', next.map((d, i) => (i + 1) + '. ' + E.stampLine(d)).join('\n'));
      }
      const body = parts.join('\n\n') + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('schedule.txt', blob, next.length ? 'next: ' + E.stampLine(next[0]) : 'meaning only')];
    },
  },
  {
    slug: 'github-url', cat: 'dev', name: 'Pick apart a GitHub link', nameBn: 'গিটহাব লিংক ভাগ করুন', nameHi: 'GitHub लिंक समझें',
    desc: 'Paste a GitHub link and see the owner, repository, and whether it points at an issue, a pull request, a file or a release, plus the clone addresses.',
    descBn: 'গিটহাব লিংক পেস্ট করুন, দেখুন মালিক, রিপো, আর সেটা ইস্যু, পুল রিকোয়েস্ট, ফাইল বা রিলিজ কোথায় যায়, সাথে ক্লোন ঠিকানা।',
    descHi: 'GitHub लिंक पेस्ट करें, मालिक, रिपॉजिटरी और यह इश्यू, पुल रिक्वेस्ट, फाइल या रिलीज़ किस ओर है देखें, साथ में क्लोन पते।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'The GitHub link',
    textPlaceholder: 'https://github.com/owner/repo/pull/42',
    fields: [],
    async run({ opts }) {
      const info = E.parseGithubUrl(opts.text);
      const rows = [
        ['Owner', info.owner],
        ['Repository', info.repo],
        ['Points at', info.kind + (info.number ? ' #' + info.number : '') + (info.ref ? ' ' + info.ref : '') + (info.path ? ' · ' + info.path : '')],
      ];
      const body = 'WHAT THIS LINK IS\n' + rows.map(([k, v]) => k.padEnd(16) + '  ' + v).join('\n')
        + '\n\nADDRESSES YOU CAN USE\n' + E.githubLinks(info).map(([k, v]) => k.padEnd(22) + '  ' + v).join('\n') + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('github-link.txt', blob, info.owner + '/' + info.repo + ' · ' + info.kind)];
    },
  },
  {
    slug: 'code-image', cat: 'design', name: 'Turn code into an image', nameBn: 'কোডকে ছবি বানান', nameHi: 'कोड को तस्वीर बनाएँ',
    desc: 'Paste code or text and get a clean picture of it, with line numbers, for a slide, a post or a bug report.',
    descBn: 'কোড বা লেখা পেস্ট করুন, লাইন নম্বরসহ পরিষ্কার ছবি পান - স্লাইড, পোস্ট বা বাগ রিপোর্টের জন্য।',
    descHi: 'कोड या टेक्स्ट पेस्ट करें, लाइन नंबर के साथ साफ तस्वीर पाएँ - स्लाइड, पोस्ट या बग रिपोर्ट के लिए।',
    accept: 'image/*', multiple: false, noFiles: true, bigPreview: true,
    textInput: 'Your code or text',
    textPlaceholder: 'const total = items.reduce((a, b) => a + b, 0);',
    fields: [
      { name: 'theme', label: 'Colours', type: 'select', value: 'dark', options: [{ v: 'dark', label: 'Dark' }, { v: 'light', label: 'Light' }] },
      { name: 'fontSize', label: 'Text size', type: 'number', value: 15 },
      { name: 'padding', label: 'Space around the text', type: 'number', value: 28 },
      { name: 'numbers', label: 'Line numbers', type: 'check', value: true },
      { name: 'title', label: 'Small title on top (optional)', type: 'text', placeholder: 'engine.js' },
    ],
    async run({ opts }) {
      if (!String(opts.text || '').trim()) throw new Error('Paste the code or text first.');
      const c = E.codeImage({ text: opts.text, theme: opts.theme, fontSize: +opts.fontSize, padding: +opts.padding, numbers: !!opts.numbers, title: opts.title });
      const blob = await E.canvasToBlob(c, 'image/png');
      return [out('code-image.png', blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`)];
    },
  },
  /* ---------------- SOCIAL IMAGES (B14) ---------------- */
  {
    slug: 'social-image', cat: 'design', name: 'Social post image', nameBn: 'সোশ্যাল পোস্টের ছবি', nameHi: 'सोशल पोस्ट की तस्वीर',
    desc: 'Type a headline and get a correctly sized picture for Instagram, LinkedIn, X, a link preview or a YouTube banner, with the safe area marked when it matters.',
    descBn: 'হেডলাইন লিখুন, ইনস্টাগ্রাম-লিঙ্কডইন-X-লিংক প্রিভিউ-ইউটিউবের সঠিক মাপের ছবি পান, দরকারে নিরাপদ জায়গা দাগ দেওয়া।',
    descHi: 'हेडलाइन लिखें, इंस्टाग्राम, लिंक्डइन, X, लिंक प्रीव्यू या यूट्यूब बैनर के सही माप की तस्वीर पाएँ, ज़रूरत पर सुरक्षित जगह अंकित।',
    accept: 'image/*', multiple: false, noFiles: true, bigPreview: true,
    textInput: 'The headline',
    textPlaceholder: 'Admit cards are out',
    fields: [
      { name: 'size', label: 'Size', type: 'select', wide: true, value: 'insta-post', options: E.SOCIAL_SIZES.map((s) => ({ v: s.v, label: s.label + ' ' + s.w + '×' + s.h })) },
      { name: 'subline', label: 'Smaller line under it (optional)', type: 'text', placeholder: 'Download from the link in bio' },
      { name: 'style', label: 'Background', type: 'select', value: 'gradient', options: [
        { v: 'solid', label: 'One colour' }, { v: 'gradient', label: 'Two colours, blended' },
        { v: 'dots', label: 'Dots' }, { v: 'grid', label: 'Grid lines' },
      ] },
      { name: 'bg', label: 'Background colour', type: 'color', value: '#0f3d2e' },
      { name: 'bg2', label: 'Second background colour', type: 'color', value: '#16624a' },
      { name: 'accent', label: 'Small bar colour', type: 'color', value: '#f4b942' },
      { name: 'ink', label: 'Text colour', type: 'color', value: '#ffffff' },
      { name: 'align', label: 'Text lines up', type: 'select', value: 'left', options: [{ v: 'left', label: 'To the left' }, { v: 'center', label: 'In the middle' }] },
      { name: 'logo', label: 'Small name in a corner (optional)', type: 'text', placeholder: 'FormReady' },
      { name: 'logoPos', label: 'Where that name goes', type: 'select', value: 'bottom', options: [{ v: 'bottom', label: 'Bottom left' }, { v: 'top', label: 'Top left' }] },
      { name: 'guides', label: 'Draw the safe area guide', type: 'check', value: false },
      { name: 'format', label: 'File type', type: 'select', value: 'image/jpeg', options: [
        { v: 'image/jpeg', label: 'JPG (smaller file)' }, { v: 'image/png', label: 'PNG (sharpest text)' },
      ] },
    ],
    live: (text) => {
      const val = (n) => { const el = document.querySelector('[name=' + n + ']'); return el ? el.value : ''; };
      const tick = (n) => { const el = document.querySelector('[name=' + n + ']'); return !!(el && el.checked); };
      const c = E.socialCard({
        size: val('size') || 'insta-post', headline: (text || '').trim() || 'Your headline', subline: val('subline'),
        bg: val('bg'), bg2: val('bg2'), style: val('style'), ink: val('ink'), accent: val('accent'),
        align: val('align'), logo: val('logo'), logoPos: val('logoPos'), guides: tick('guides'), scale: 0.26,
      });
      return [{ label: 'Preview', value: '<img class="livepreview" alt="preview" src="' + c.toDataURL('image/png') + '">', html: true }];
    },
    async run({ opts }) {
      const head = String(opts.text || '').trim();
      if (!head) throw new Error('Type the headline first.');
      const c = E.socialCard({
        size: opts.size, headline: head, subline: opts.subline, bg: opts.bg, bg2: opts.bg2, style: opts.style,
        ink: opts.ink, accent: opts.accent, align: opts.align, logo: opts.logo, logoPos: opts.logoPos, guides: !!opts.guides,
      });
      const jpg = opts.format !== 'image/png';
      const blob = await E.canvasToBlob(c, jpg ? 'image/jpeg' : 'image/png', 0.92);
      const size = E.socialSize(opts.size);
      return [out(size.v + '-' + size.w + 'x' + size.h + (jpg ? '.jpg' : '.png'), blob, `${size.w}×${size.h} · ${E.fmtKB(blob.size)}`)];
    },
  },
  {
    slug: 'social-resize', cat: 'image', name: 'Fit a photo to a social size', nameBn: 'ছবি সোশ্যাল মাপে বসান', nameHi: 'तस्वीर को सोशल माप में बैठाएँ',
    desc: 'Crop or pad a photo to the exact size Instagram, LinkedIn, X, a link preview or a YouTube banner wants, and pick which part of the picture stays.',
    descBn: 'ছবি ঠিক মাপে কাটুন বা সাদা জায়গায় বসান, আর ছবির কোন অংশ থাকবে বেছে নিন।',
    descHi: 'तस्वीर को सही माप में काटें या खाली जगह में बैठाएँ, और तय करें तस्वीर का कौन सा हिस्सा रहे।',
    accept: 'image/*', multiple: false, bigPreview: true,
    fields: [
      { name: 'size', label: 'Size', type: 'select', wide: true, value: 'insta-post', options: E.SOCIAL_SIZES.map((s) => ({ v: s.v, label: s.label + ' ' + s.w + '×' + s.h })) },
      { name: 'fit', label: 'How to fit it', type: 'select', value: 'cover', options: [
        { v: 'cover', label: 'Fill the frame and cut the edges' }, { v: 'contain', label: 'Keep the whole picture and pad around it' },
      ] },
      { name: 'focal', label: 'Which part to keep (when filling)', type: 'select', value: 'center', options: [
        { v: 'center', label: 'The middle' }, { v: 'top', label: 'The top' }, { v: 'bottom', label: 'The bottom' },
        { v: 'left', label: 'The left' }, { v: 'right', label: 'The right' },
      ] },
      { name: 'bg', label: 'Colour around the picture (when padding)', type: 'color', value: '#ffffff' },
      { name: 'guides', label: 'Draw the safe area guide', type: 'check', value: false },
      { name: 'format', label: 'File type', type: 'select', value: 'image/jpeg', options: [
        { v: 'image/jpeg', label: 'JPG (smaller file)' }, { v: 'image/png', label: 'PNG' },
      ] },
    ],
    async run({ files, opts }) {
      const img = await E.loadImage(files[0]);
      const c = E.socialResize(img, { size: opts.size, fit: opts.fit, focal: opts.focal, bg: opts.bg, guides: !!opts.guides });
      const jpg = opts.format !== 'image/png';
      const blob = await E.canvasToBlob(c, jpg ? 'image/jpeg' : 'image/png', 0.92);
      const size = E.socialSize(opts.size);
      return [out(E.baseName(files[0].name) + '-' + size.w + 'x' + size.h + (jpg ? '.jpg' : '.png'), blob, `${size.w}×${size.h} · ${E.fmtKB(blob.size)}`)];
    },
  },
  {
    slug: 'profile-picture', cat: 'image', name: 'Profile picture', nameBn: 'প্রোফাইল ছবি', nameHi: 'प्रोफ़ाइल तस्वीर',
    desc: 'Make a square profile picture from a photo or from initials, round, rounded or square, with or without a coloured ring.',
    descBn: 'ছবি বা নামের আদ্যক্ষর থেকে বর্গাকার প্রোফাইল ছবি বানান - গোল, গোল কোণা বা চারকোনা, রঙিন রিং সহ বা ছাড়া।',
    descHi: 'तस्वीर या नाम के अक्षरों से चौकोर प्रोफ़ाइल तस्वीर बनाएँ - गोल, गोल कोने या चौकोर, रंगीन रिंग के साथ या बिना।',
    accept: 'image/*', multiple: false, bigPreview: true,
    textInput: 'Initials or a name (used when no picture is picked)',
    textPlaceholder: 'Arindam Sarkar',
    fields: [
      { name: 'shape', label: 'Shape', type: 'select', value: 'circle', options: [
        { v: 'circle', label: 'Round' }, { v: 'rounded', label: 'Rounded square' }, { v: 'square', label: 'Square' },
      ] },
      { name: 'size', label: 'Pixels across', type: 'number', value: 512 },
      { name: 'bg', label: 'Background (for initials)', type: 'color', value: '#0f3d2e' },
      { name: 'ink', label: 'Letters colour', type: 'color', value: '#ffffff' },
      { name: 'ringOn', label: 'Coloured ring around it', type: 'check', value: false },
      { name: 'ring', label: 'Ring colour', type: 'color', value: '#f4b942' },
    ],
    async run({ files, opts }) {
      const file = files && files[0];
      const img = file ? await E.loadImage(file) : null;
      if (!img && !String(opts.text || '').trim()) throw new Error('Pick a picture, or type initials to use instead.');
      const c = E.avatarImage({ img, name: opts.text, bg: opts.bg, ink: opts.ink, ring: opts.ringOn ? opts.ring : '', shape: opts.shape, size: +opts.size || 512 });
      const blob = await E.canvasToBlob(c, 'image/png');
      return [out('profile-' + c.width + '.png', blob, `${c.width}×${c.height} · ${E.fmtKB(blob.size)}`)];
    },
  },
  /* ---------------- BUSINESS DOCUMENTS (B15) ---------------- */
  {
    slug: 'doc-maker', cat: 'business', name: 'Invoice, quote or receipt', nameBn: 'ইনভয়েস, কোটেশন বা রসিদ', nameHi: 'इनवॉइस, कोटेशन या रसीद',
    desc: 'Fill in your details and the items once, and get a clean A4 PDF: tax invoice, quote, receipt, proforma invoice, credit note, purchase order or packing slip. The total is written out in words the Indian way.',
    descBn: 'একবার নিজের তথ্য ও জিনিসগুলো লিখুন, পরিষ্কার A4 PDF পান: ট্যাক্স ইনভয়েস, কোটেশন, রসিদ, প্রফর্মা, ক্রেডিট নোট, পারচেজ অর্ডার বা প্যাকিং স্লিপ। মোট টাকা কথায়ও লেখা থাকে।',
    descHi: 'एक बार अपनी जानकारी और सामान लिखें, साफ A4 PDF पाएँ: टैक्स इनवॉइस, कोटेशन, रसीद, प्रोफ़ॉर्मा, क्रेडिट नोट, परचेज़ ऑर्डर या पैकिंग स्लिप। कुल रकम शब्दों में भी लिखी होती है।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'Items, one per line: name, quantity, rate, tax percent',
    textPlaceholder: 'A4 printing, 10, 5, 18\nLamination, 10, 2, 18\nDesign charge, 1, 500, 0',
    warn: 'The PDF writes amounts as "Rs" because the standard PDF fonts have no rupee sign. Nothing is uploaded, and there is no watermark.',
    fields: [
      { name: 'type', label: 'What kind of document', type: 'select', wide: true, value: 'invoice', options: E.DOC_TYPES.map((d) => ({ v: d.v, label: d.label })) },
      { name: 'fromName', label: 'Your business name', type: 'text', placeholder: 'Sarkar Printing Works' },
      { name: 'fromAddress', label: 'Your address', type: 'text', placeholder: 'Station Road, Jhargram, West Bengal 721507' },
      { name: 'toName', label: 'Customer name', type: 'text', placeholder: 'Rina Das' },
      { name: 'toAddress', label: 'Customer address', type: 'text', placeholder: 'College Road, Midnapore 721101' },
      { name: 'number', label: 'Document number', type: 'text', placeholder: 'INV-2026-001' },
      { name: 'date', label: 'Date (blank means today)', type: 'text', placeholder: '2026-12-09' },
      { name: 'second', label: 'Due date or valid until', type: 'text', placeholder: '2026-12-24' },
      { name: 'discount', label: 'Discount in rupees (optional)', type: 'number', placeholder: '0' },
      { name: 'notes', label: 'Note to the customer (optional)', type: 'text' },
      { name: 'terms', label: 'Terms (optional)', type: 'text', placeholder: 'Payment within 15 days. Goods once sold are not taken back.' },
    ],
    async run({ opts }) {
      const items = E.parseItems(opts.text);
      const kind = E.docType(opts.type);
      const date = String(opts.date || '').trim() || new Date().toISOString().slice(0, 10);
      const bytes = await E.buildDocPdf({
        type: opts.type, number: opts.number, date, second: opts.second,
        fromName: opts.fromName, fromAddress: opts.fromAddress, toName: opts.toName, toAddress: opts.toAddress,
        items, discount: +opts.discount || 0, notes: opts.notes, terms: opts.terms,
      });
      const t = E.docTotals(items, +opts.discount || 0);
      const name = kind.v + '-' + (String(opts.number || '').trim().replace(/[^A-Za-z0-9._-]+/g, '-') || 'document') + '.pdf';
      return [out(name, E.toBlob(bytes, 'application/pdf'), items.length + ' item(s) · total Rs ' + t.total.toFixed(2) + ' · ' + E.fmtKB(bytes.length))];
    },
  },
  /* ---------------- CALCULATORS (B16) ---------------- */
  {
    slug: 'money-calc', cat: 'business', name: 'Money and price calculator', nameBn: 'টাকা আর দামের হিসাব', nameHi: 'पैसे और कीमत का हिसाब',
    desc: 'GST, discount, markup, margin, profit, break-even, ROI, ad costs, commission, unit price, freelance rate, electricity bill and fuel cost, all in one place.',
    descBn: 'GST, ছাড়, markup, margin, লাভ, break-even, ROI, বিজ্ঞাপনের খরচ, কমিশন, প্রতি ইউনিট দাম, ফ্রিল্যান্স রেট, বিদ্যুতের বিল আর পেট্রলের খরচ, সব এক জায়গায়।',
    descHi: 'GST, छूट, मार्कअप, मार्जिन, मुनाफ़ा, ब्रेक-ईवन, ROI, विज्ञापन खर्च, कमीशन, प्रति यूनिट कीमत, फ्रीलांस रेट, बिजली बिल और पेट्रोल खर्च, सब एक जगह।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'One line per item: name, then two numbers',
    textPlaceholder: '1 kg rice, 85, 1\n500 g dal, 70, 0.5\n\nFor weighted marks: test, 78, 30',
    textFor: ['unitprice', 'weighted'],
    fields: [
      { name: 'mode', label: 'What to work out', type: 'select', wide: true, value: 'gst-add', options: [
        { v: 'gst-add', label: 'GST: add it to a price' },
        { v: 'gst-remove', label: 'GST: take it out of a price' },
        { v: 'vat-add', label: 'VAT: add it to a price' },
        { v: 'discount', label: 'Discount on a price' },
        { v: 'markup', label: 'Markup from cost' },
        { v: 'margin', label: 'Margin on a sale' },
        { v: 'profit', label: 'Profit and loss' },
        { v: 'breakeven', label: 'Break-even units' },
        { v: 'roi', label: 'Return on investment' },
        { v: 'roas', label: 'Ad return (ROAS)' },
        { v: 'cpc', label: 'Cost per click' },
        { v: 'cpm', label: 'Cost per 1000 views' },
        { v: 'ctr', label: 'Click rate (CTR)' },
        { v: 'conversion', label: 'Conversion rate' },
        { v: 'commission', label: 'Commission' },
        { v: 'tip', label: 'Tip and split a bill' },
        { v: 'unitprice', label: 'Which pack is cheaper' },
        { v: 'weighted', label: 'Weighted average' },
        { v: 'freelance', label: 'Freelance hourly rate' },
        { v: 'electricity', label: 'Electricity bill' },
        { v: 'fuel', label: 'Petrol or diesel cost' },
      ] },
      { name: 'amount', label: 'Amount in rupees', type: 'number', showFor: ['gst-add', 'gst-remove', 'vat-add', 'discount', 'commission'] },
      { name: 'grate', label: 'GST or VAT percent', type: 'number', value: 18, showFor: ['gst-add', 'gst-remove', 'vat-add'] },
      { name: 'drate', label: 'Discount percent', type: 'number', value: 10, showFor: ['discount'] },
      { name: 'crate', label: 'Commission percent', type: 'number', value: 5, showFor: ['commission'] },
      { name: 'bill', label: 'Bill amount in rupees', type: 'number', showFor: ['tip'] },
      { name: 'tipPct', label: 'Tip percent', type: 'number', value: 10, showFor: ['tip'] },
      { name: 'people', label: 'How many people', type: 'number', value: 1, showFor: ['tip'] },
      { name: 'mrate', label: 'Markup percent', type: 'number', value: 25, showFor: ['markup'] },
      { name: 'gain', label: 'Money you gained', type: 'number', showFor: ['roi'] },
      { name: 'didit', label: 'How many did it', type: 'number', showFor: ['conversion'] },
      { name: 'visitors', label: 'How many visited', type: 'number', showFor: ['conversion'] },
      { name: 'want', label: 'Money you want each month', type: 'number', showFor: ['freelance'] },
      { name: 'costs', label: 'Your costs each month', type: 'number', showFor: ['freelance'] },
      { name: 'hours', label: 'Billable hours a month', type: 'number', value: 80, showFor: ['freelance'] },
      { name: 'cost', label: 'Cost or money spent', type: 'number', showFor: ['markup', 'margin', 'profit', 'roas', 'cpc', 'cpm', 'roi'] },
      { name: 'price', label: 'Selling price for one', type: 'number', showFor: ['margin', 'breakeven'] },
      { name: 'revenue', label: 'Money that came in', type: 'number', showFor: ['profit', 'roas'] },
      { name: 'fixed', label: 'Fixed cost to cover', type: 'number', showFor: ['breakeven'] },
      { name: 'variable', label: 'Cost for one unit', type: 'number', showFor: ['breakeven'] },
      { name: 'clicks', label: 'Clicks', type: 'number', showFor: ['cpc', 'ctr'] },
      { name: 'impressions', label: 'Views or impressions', type: 'number', showFor: ['cpm', 'ctr'] },
      { name: 'watts', label: 'Watts', type: 'number', value: 1000, showFor: ['electricity'] },
      { name: 'ehours', label: 'Hours used a day', type: 'number', value: 2, showFor: ['electricity'] },
      { name: 'edays', label: 'Days in the month', type: 'number', value: 30, showFor: ['electricity'] },
      { name: 'erate', label: 'Rate for one unit (Rs)', type: 'number', value: 7, showFor: ['electricity'] },
      { name: 'distance', label: 'Distance in km', type: 'number', showFor: ['fuel'] },
      { name: 'mileage', label: 'Mileage (km per litre)', type: 'number', value: 15, showFor: ['fuel'] },
      { name: 'fprice', label: 'Price for a litre (Rs)', type: 'number', showFor: ['fuel'] },
    ],
    async run({ opts }) {
      const map = {
        'gst-add': { amount: 'amount', rate: 'grate' },
        'gst-remove': { amount: 'amount', rate: 'grate' },
        'vat-add': { amount: 'amount', rate: 'grate' },
        discount: { amount: 'amount', rate: 'drate' },
        commission: { amount: 'amount', rate: 'crate' },
        tip: { bill: 'bill', rate: 'tipPct', people: 'people' },
        markup: { cost: 'cost', rate: 'mrate' },
        margin: { price: 'price', cost: 'cost' },
        profit: { cost: 'cost', revenue: 'revenue' },
        breakeven: { fixed: 'fixed', price: 'price', variable: 'variable' },
        roi: { amount: 'gain', cost: 'cost' },
        roas: { cost: 'cost', revenue: 'revenue' },
        cpc: { cost: 'cost', clicks: 'clicks' },
        cpm: { cost: 'cost', impressions: 'impressions' },
        ctr: { clicks: 'clicks', impressions: 'impressions' },
        conversion: { amount: 'didit', units: 'visitors' },
        unitprice: {},
        weighted: {},
        freelance: { amount: 'want', cost: 'costs', hours: 'hours' },
        electricity: { watts: 'watts', hours: 'ehours', days: 'edays', rate: 'erate' },
        fuel: { distance: 'distance', mileage: 'mileage', price: 'fprice' },
      }[opts.mode] || {};
      const args = { text: opts.text };
      for (const [key, field] of Object.entries(map)) args[key] = opts[field];
      const r = E.moneyCalc(opts.mode, args);
      const body = r.rows.map(([k, v]) => k + '\n  ' + v).join('\n') + '\n\nHOW THIS IS WORKED OUT\n' + r.working + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('working.txt', blob, r.rows[r.rows.length - 1][1] + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'savings-calc', cat: 'business', name: 'Savings and interest calculator', nameBn: 'সঞ্চয় আর সুদের হিসাব', nameHi: 'बचत और ब्याज का हिसाब',
    desc: 'See what a deposit grows to with simple or compound interest, what a monthly saving adds up to, what inflation does to a price, and what you need to save for a goal.',
    descBn: 'সরল বা চক্রবৃদ্ধি সুদে জমা কত হবে, মাসে মাসে জমানো টাকা কত হবে, মুদ্রাস্ফীতি দামে কী করে, আর লক্ষ্যে পৌঁছাতে কত জমাতে হবে, দেখে নিন।',
    descHi: 'साधारण या चक्रवृद्धि ब्याज में जमा कितना बढ़ेगा, हर महीने की बचत कितनी होगी, महंगाई दाम का क्या करती है, और लक्ष्य तक पहुँचने के लिए कितना बचाना है, देखें।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'mode', label: 'What to work out', type: 'select', wide: true, value: 'compound', options: [
        { v: 'simple', label: 'Simple interest' },
        { v: 'compound', label: 'Compound interest' },
        { v: 'sip', label: 'Monthly saving (SIP)' },
        { v: 'inflation', label: 'What inflation does to a price' },
        { v: 'cagr', label: 'Growth a year between two amounts' },
        { v: 'rule72', label: 'How long to double (rule of 72)' },
        { v: 'goal', label: 'Save for a goal' },
      ] },
      { name: 'amount', label: 'Amount in rupees', type: 'number', showFor: ['simple', 'compound', 'inflation'] },
      { name: 'monthly', label: 'Money you put in each month', type: 'number', showFor: ['sip'] },
      { name: 'target', label: 'Money you want at the end', type: 'number', showFor: ['goal'] },
      { name: 'start', label: 'Money at the start', type: 'number', showFor: ['cagr'] },
      { name: 'end', label: 'Money at the end', type: 'number', showFor: ['cagr'] },
      { name: 'rate', label: 'Rate a year (percent)', type: 'number', value: 7, showFor: ['simple', 'compound', 'sip', 'inflation', 'rule72', 'goal'] },
      { name: 'years', label: 'Years', type: 'number', value: 10, showFor: ['simple', 'compound', 'sip', 'inflation', 'goal', 'cagr'] },
      { name: 'times', label: 'Times a year interest is added', type: 'number', value: 4, showFor: ['compound'] },
    ],
    async run({ opts }) {
      const args = { rate: opts.rate, years: opts.years, times: opts.times };
      if (opts.mode === 'sip') args.amount = opts.monthly;
      else if (opts.mode === 'goal') args.amount = opts.target;
      else if (opts.mode === 'cagr') { args.start = opts.start; args.end = opts.end; }
      else args.amount = opts.amount;
      const r = E.savingsCalc(opts.mode, args);
      const body = r.rows.map(([k, v]) => k + '\n  ' + v).join('\n') + '\n\nHOW THIS IS WORKED OUT\n' + r.working + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('savings.txt', blob, r.rows[r.rows.length - 1][1] + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'health-calc', cat: 'utilities', name: 'Health calculator', nameBn: 'স্বাস্থ্যের হিসাব', nameHi: 'सेहत का हिसाब',
    desc: 'Work out BMI, daily calories, how much water to drink, a rough ideal weight, and an exact age in years, months and days.',
    descBn: 'BMI, দিনে ক্যালরি, কত জল খাবেন, মোটামুটি আদর্শ ওজন, আর বছর-মাস-দিনে ঠিক বয়স বের করুন।',
    descHi: 'BMI, रोज़ की कैलोरी, कितना पानी पिएँ, लगभग आदर्श वज़न, और साल-महीने-दिन में सही उम्र निकालें।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'mode', label: 'What to work out', type: 'select', wide: true, value: 'bmi', options: [
        { v: 'bmi', label: 'BMI' },
        { v: 'calories', label: 'Calories a day' },
        { v: 'water', label: 'Water a day' },
        { v: 'ideal', label: 'Ideal weight' },
        { v: 'pace', label: 'Running or walking pace' },
        { v: 'age', label: 'Age from a birth date' },
      ] },
      { name: 'weight', label: 'Weight in kg', type: 'number', value: 65, showFor: ['bmi', 'calories', 'water'] },
      { name: 'height', label: 'Height in cm', type: 'number', value: 170, showFor: ['bmi', 'calories', 'ideal'] },
      { name: 'age', label: 'Age in years', type: 'number', value: 30, showFor: ['calories'] },
      { name: 'sex', label: 'Sex', type: 'select', value: 'male', showFor: ['calories', 'ideal'], options: [{ v: 'male', label: 'Male' }, { v: 'female', label: 'Female' }] },
      { name: 'minutes', label: 'Exercise minutes a day', type: 'number', value: 0, showFor: ['water'] },
      { name: 'distance', label: 'Distance in km', type: 'number', showFor: ['pace'] },
      { name: 'pmins', label: 'Time in minutes', type: 'number', showFor: ['pace'] },
      { name: 'date', label: 'Birth date (like 1990-04-17)', type: 'text', showFor: ['age'] },
    ],
    async run({ opts }) {
      const args = Object.assign({}, opts);
      if (opts.mode === 'pace') args.minutes = opts.pmins;
      const r = E.healthCalc(opts.mode, args);
      const body = r.rows.map(([k, v]) => k + '\n  ' + v).join('\n') + '\n\nHOW THIS IS WORKED OUT\n' + r.working + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('health.txt', blob, r.rows[0][1] + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'math-calc', cat: 'utilities', name: 'Number calculator', nameBn: 'সংখ্যার হিসাব', nameHi: 'संख्या का हिसाब',
    desc: 'Average, median and spread, the number that repeats most, percentage change, primes, factors, factorials, GCD and LCM, quadratic roots, fractions, powers, logarithms and remainders.',
    descBn: 'গড়, মধ্যমান আর ছড়ানো, সবচেয়ে বেশি আসা সংখ্যা, শতাংশ পরিবর্তন, মৌলিক সংখ্যা, উৎপাদক, ফ্যাক্টোরিয়াল, গসাগু ও লসাগু, দ্বিঘাতের মূল, ভগ্নাংশ, ঘাত, লগারিদম আর ভাগশেষ।',
    descHi: 'औसत, माध्यक और फैलाव, सबसे ज़्यादा आने वाली संख्या, प्रतिशत बदलाव, अभाज्य संख्याएँ, गुणनखंड, फैक्टोरियल, म.स. और ल.स., द्विघात के मूल, भिन्न, घात, लघुगणक और शेषफल।',
    accept: '', multiple: false, noFiles: true,
    textInput: 'Numbers separated by spaces or commas (or one fraction like 3/4)',
    textPlaceholder: '12 18 25 25 31\n\nFor a fraction: 18/24',
    textFor: ['average', 'mode', 'fraction'],
    fields: [
      { name: 'mode', label: 'What to work out', type: 'select', wide: true, value: 'average', options: [
        { v: 'average', label: 'Average, median and spread' },
        { v: 'mode', label: 'Number that repeats most' },
        { v: 'pctchange', label: 'Percentage change' },
        { v: 'prime', label: 'Is it a prime number' },
        { v: 'factors', label: 'Factors of a number' },
        { v: 'factorial', label: 'Factorial' },
        { v: 'gcdlcm', label: 'GCD and LCM' },
        { v: 'quadratic', label: 'Quadratic equation roots' },
        { v: 'fraction', label: 'Fraction to decimal and percent' },
        { v: 'power', label: 'Power and root' },
        { v: 'log', label: 'Logarithm' },
        { v: 'modulo', label: 'Remainder' },
        { v: 'ratio', label: 'Ratio between two numbers' },
        { v: 'proportion', label: 'Missing number in a proportion' },
        { v: 'golden', label: 'Golden ratio check' },
      ] },
      { name: 'from', label: 'From', type: 'number', showFor: ['pctchange'] },
      { name: 'to', label: 'To', type: 'number', showFor: ['pctchange'] },
      { name: 'n1', label: 'First number', type: 'number', showFor: ['gcdlcm', 'modulo', 'power', 'golden', 'ratio', 'proportion'] },
      { name: 'n2', label: 'Second number', type: 'number', showFor: ['gcdlcm', 'modulo', 'power', 'golden', 'ratio', 'proportion'] },
      { name: 'n3', label: 'Third number', type: 'number', showFor: ['proportion'] },
      { name: 'pn', label: 'The number', type: 'number', showFor: ['prime', 'factors', 'factorial', 'log'] },
      { name: 'lb', label: 'Base (leave empty for 10)', type: 'number', showFor: ['log'] },
      { name: 'qa', label: 'a (the x² number)', type: 'number', value: 1, showFor: ['quadratic'] },
      { name: 'qb', label: 'b (the x number)', type: 'number', value: -3, showFor: ['quadratic'] },
      { name: 'qc', label: 'c (the plain number)', type: 'number', value: 2, showFor: ['quadratic'] },
    ],
    async run({ opts }) {
      const map = {
        pctchange: { a: 'from', b: 'to' },
        prime: { a: 'pn' },
        factors: { a: 'pn' },
        factorial: { a: 'pn' },
        log: { a: 'pn', b: 'lb' },
        quadratic: { a: 'qa', b: 'qb', c: 'qc' },
        gcdlcm: { a: 'n1', b: 'n2' },
        modulo: { a: 'n1', b: 'n2' },
        power: { a: 'n1', b: 'n2' },
        golden: { a: 'n1', b: 'n2' },
        ratio: { a: 'n1', b: 'n2' },
        proportion: { a: 'n1', b: 'n2', c: 'n3' },
      }[opts.mode] || {};
      const args = { text: opts.text };
      for (const [key, field] of Object.entries(map)) args[key] = opts[field];
      const r = E.mathCalc(opts.mode, args);
      const body = r.rows.map(([k, v]) => k + '\n  ' + v).join('\n') + '\n\nHOW THIS IS WORKED OUT\n' + r.working + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('answer.txt', blob, r.rows[r.rows.length - 1][1] + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'everyday-numbers', cat: 'utilities', name: 'Everyday numbers', nameBn: 'রোজকার সংখ্যা', nameHi: 'रोज़मर्रा की संख्याएँ',
    desc: 'Roman numerals both ways, a number written out in words, the ratio between a width and a height, and what a pixel size prints at.',
    descBn: 'রোমান সংখ্যা দুই দিকেই, সংখ্যা কথায় লেখা, প্রস্থ আর উচ্চতার অনুপাত, আর পিক্সেল মাপে ছাপা কত বড় হবে।',
    descHi: 'रोमन अंक दोनों तरफ़, संख्या शब्दों में, चौड़ाई और ऊँचाई का अनुपात, और पिक्सेल का छपाई में माप।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'mode', label: 'What to work out', type: 'select', wide: true, value: 'roman', options: [
        { v: 'roman', label: 'Roman numerals' },
        { v: 'words', label: 'A number in words' },
        { v: 'aspect', label: 'Width to height ratio' },
        { v: 'printsize', label: 'Print size from pixels' },
      ] },
      { name: 'num', label: 'Number, or roman numerals', type: 'text', placeholder: '1984 or MCMLXXXIV', showFor: ['roman', 'words'] },
      { name: 'sys', label: 'Read numbers the', type: 'select', value: 'indian', showFor: ['words'], options: [{ v: 'indian', label: 'Indian way (lakh, crore)' }, { v: 'intl', label: 'International way (million, billion)' }] },
      { name: 'w', label: 'Width', type: 'number', showFor: ['aspect'] },
      { name: 'h', label: 'Height', type: 'number', showFor: ['aspect'] },
      { name: 'pxw', label: 'Width in pixels', type: 'number', showFor: ['printsize'] },
      { name: 'pxh', label: 'Height in pixels', type: 'number', showFor: ['printsize'] },
      { name: 'dpi', label: 'Dots per inch', type: 'number', value: 300, showFor: ['printsize'] },
    ],
    async run({ opts }) {
      const r = E.everydayNumbers(opts.mode, opts);
      const body = r.rows.map(([k, v]) => k + '\n  ' + v).join('\n') + '\n\nHOW THIS IS WORKED OUT\n' + r.working + '\n';
      const blob = E.toBlob(new TextEncoder().encode(body), 'text/plain');
      return [out('answer.txt', blob, r.rows[r.rows.length - 1][1] + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'timers', cat: 'utilities', name: 'Timers', nameBn: 'টাইমার', nameHi: 'टाइमर',
    desc: 'A countdown that beeps when it reaches zero, a stopwatch with laps, and a pomodoro clock that counts your work rounds.',
    descBn: 'শূন্যে পৌঁছালে শব্দ করা কাউন্টডাউন, ল্যাপসহ স্টপওয়াচ, আর কাজের রাউন্ড গোনা পোমোডোরো ঘড়ি।',
    descHi: 'शून्य पर पहुँचने पर बीप करने वाला काउंटडाउन, लैप वाला स्टॉपवॉच, और काम के राउंड गिनने वाली पोमोडोरो घड़ी।',
    accept: '', multiple: false, custom: 'timers', noRun: true, noFiles: true,
    fields: [],
  },
  {
    slug: 'sound-generator', cat: 'media', name: 'Make a sound', nameBn: 'শব্দ বানান', nameHi: 'आवाज़ बनाएँ',
    desc: 'A steady tone, a sweep from one pitch to another, phone keypad tones for a number, white, pink or brown noise, or a metronome at any tempo, saved as WAV.',
    descBn: 'একটানা টোন, এক পিচ থেকে আরেকটায় সুইপ, নম্বরের ফোনের বোতামের শব্দ, সাদা-গোলাপি-বাদামি নয়েজ, বা যেকোনো টেম্পোতে মেট্রোনোম, WAV-এ সেভ হবে।',
    descHi: 'एक लगातार टोन, एक सुर से दूसरे तक स्वीप, किसी नंबर के फ़ोन बटन की आवाज़, सफ़ेद-गुलाबी-भूरा शोर, या किसी भी गति पर मेट्रोनोम, WAV में सेव होगा।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'mode', label: 'What to make', type: 'select', wide: true, value: 'tone', options: [
        { v: 'tone', label: 'A steady tone' },
        { v: 'sweep', label: 'A sweep from one pitch to another' },
        { v: 'dtmf', label: 'Phone keypad tones' },
        { v: 'noise', label: 'White, pink or brown noise' },
        { v: 'metronome', label: 'A metronome' },
      ] },
      { name: 'freq', label: 'Pitch (Hz)', type: 'number', value: 440, showFor: ['tone'] },
      { name: 'shape', label: 'Sound shape', type: 'select', value: 'sine', showFor: ['tone'], options: [{ v: 'sine', label: 'Smooth (sine)' }, { v: 'square', label: 'Square' }, { v: 'triangle', label: 'Triangle' }, { v: 'sawtooth', label: 'Sawtooth' }] },
      { name: 'from', label: 'Start pitch (Hz)', type: 'number', value: 200, showFor: ['sweep'] },
      { name: 'to', label: 'End pitch (Hz)', type: 'number', value: 2000, showFor: ['sweep'] },
      { name: 'digits', label: 'Digits to dial (0-9, star, hash)', type: 'text', value: '12345', showFor: ['dtmf'] },
      { name: 'toneSec', label: 'Each tone for (seconds)', type: 'number', value: 0.12, showFor: ['dtmf'] },
      { name: 'gapSec', label: 'Gap between tones (seconds)', type: 'number', value: 0.06, showFor: ['dtmf'] },
      { name: 'noiseType', label: 'Which noise', type: 'select', value: 'white', showFor: ['noise'], options: [{ v: 'white', label: 'White, even at every pitch' }, { v: 'pink', label: 'Pink, softer at the top' }, { v: 'brown', label: 'Brown, deep rumble' }] },
      { name: 'bpm', label: 'Beats a minute', type: 'number', value: 100, showFor: ['metronome'] },
      { name: 'beats', label: 'How many beats', type: 'number', value: 8, showFor: ['metronome'] },
      { name: 'seconds', label: 'Length (seconds)', type: 'number', value: 2, showFor: ['tone', 'sweep', 'noise'] },
      { name: 'volume', label: 'Volume (0.3 is gentle)', type: 'number', value: 0.3, showFor: ['tone', 'sweep', 'dtmf', 'noise', 'metronome'] },
    ],
    warn: 'Output is WAV (uncompressed). MP3 needs a paid or very heavy library, so it is left out on purpose.',
    async run({ opts }) {
      const mode = opts.mode || 'tone';
      const vol = opts.volume === '' || opts.volume == null ? 0.3 : +opts.volume;
      const secs = +opts.seconds || 2;
      let audio, name, note;
      if (mode === 'sweep') {
        audio = E.soundSweep({ from: +opts.from, to: +opts.to, seconds: secs, volume: vol });
        name = 'sweep-' + opts.from + '-' + opts.to + 'hz.wav';
        note = 'sweeping ' + opts.from + ' Hz to ' + opts.to + ' Hz · ';
      } else if (mode === 'dtmf') {
        audio = E.soundDtmf({ digits: opts.digits, toneSec: +opts.toneSec, gapSec: +opts.gapSec, volume: vol });
        const digits = String(opts.digits || '').replace(/[^0-9*#]/g, '');
        name = 'keypad-' + digits.slice(0, 12) + '.wav';
        note = digits.length + ' tones · ';
      } else if (mode === 'noise') {
        audio = E.soundNoise({ type: opts.noiseType, seconds: secs, volume: vol });
        name = (opts.noiseType || 'white') + '-noise.wav';
        note = (opts.noiseType || 'white') + ' noise · ';
      } else if (mode === 'metronome') {
        audio = E.soundMetronome({ bpm: +opts.bpm, beats: +opts.beats, volume: vol });
        name = 'metronome-' + opts.bpm + 'bpm.wav';
        note = opts.beats + ' beats at ' + opts.bpm + ' a minute · ';
      } else {
        audio = E.soundTone({ freq: +opts.freq, seconds: secs, volume: vol, shape: opts.shape });
        name = 'tone-' + opts.freq + 'hz.wav';
        note = opts.shape + ' at ' + opts.freq + ' Hz · ';
      }
      const wav = E.audioToWav(audio);
      return [out(name, E.toBlob(wav, 'audio/wav'), note + audio.duration.toFixed(2) + 's · ' + E.fmtKB(wav.length))];
    },
  },
  {
    slug: 'gif-studio', cat: 'media', name: 'GIF studio', nameBn: 'GIF স্টুডিও', nameHi: 'GIF स्टूडियो',
    desc: 'Turn several pictures into an animated GIF with the speed and width you choose, pull the frames back out of a GIF as PNG files, or just read what a GIF is made of.',
    descBn: 'কয়েকটা ছবি থেকে নিজের গতি আর মাপে অ্যানিমেটেড GIF বানান, GIF থেকে ফ্রেম PNG করে নিন, বা GIF-এর ভেতরের খবর দেখুন।',
    descHi: 'कई तस्वीरों से अपनी गति और चौड़ाई में एनिमेटेड GIF बनाएँ, GIF से फ़्रेम PNG में निकालें, या GIF के अंदर की जानकारी देखें।',
    accept: 'image/*', multiple: true,
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', wide: true, value: 'make', options: [
        { v: 'make', label: 'Pictures into an animated GIF' },
        { v: 'frames', label: 'A GIF back into PNG frames' },
        { v: 'info', label: 'What is inside a GIF' },
      ] },
      { name: 'delay', label: 'Each frame shows for (milliseconds)', type: 'number', value: 200, showFor: ['make'] },
      { name: 'width', label: 'Width in pixels (0 keeps the size)', type: 'number', value: 480, showFor: ['make'] },
      { name: 'loop', label: 'Play it over and over', type: 'check', value: true, showFor: ['make'] },
    ],
    async run({ files, opts }) {
      const mode = opts.mode || 'make';
      if (mode === 'make') {
        if (!files || !files.length) throw new Error('Add the pictures in the order you want them to play.');
        const w = Math.round(Number(opts.width) || 0);
        const canvases = [];
        let outW = 0, outH = 0;
        for (const f of files) {
          const img = await E.loadImage(f);
          const scale = w > 0 ? w / (img.naturalWidth || img.width) : 1;
          const cw = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
          const chh = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
          if (!outW) { outW = cw; outH = chh; }
          const c = E.canvas(outW, outH, '#ffffff');
          c.getContext('2d').drawImage(img, 0, 0, outW, outH);
          canvases.push(c);
        }
        const bytes = E.gifAnimEncode(canvases, { delayMs: +opts.delay || 200, loop: opts.loop !== false });
        return [out('animation.gif', E.toBlob(bytes, 'image/gif'), canvases.length + ' frames · ' + outW + '×' + outH + ' · ' + (+opts.delay || 200) + 'ms each · ' + E.fmtKB(bytes.length))];
      }
      if (!files || !files.length) throw new Error('Add a GIF first.');
      const r = await E.gifFrames(files[0], { limit: mode === 'info' ? 400 : 200 });
      if (mode === 'info') {
        const per = r.count ? Math.round(r.totalMs / r.count) : 0;
        const body = 'File: ' + files[0].name + '\nSize: ' + r.width + ' by ' + r.height + ' pixels\nFrames: ' + r.declared + '\nShown for: ' + per + ' ms each, ' + (r.totalMs / 1000).toFixed(2) + ' seconds in all\nLoops: ' + (r.declared > 1 ? 'plays as an animation' : 'a still picture') + '\n';
        return [out('gif-details.txt', E.toBlob(new TextEncoder().encode(body), 'text/plain'), r.declared + ' frames · ' + r.width + '×' + r.height + ' · ' + per + 'ms each')];
      }
      const entries = [];
      for (const fr of r.frames) entries.push({ name: 'frame-' + String(fr.index + 1).padStart(3, '0') + '.png', bytes: await E.toBytes(fr.blob) });
      const zip = E.zipFiles(entries);
      const res = [out('gif-frames.zip', E.toBlob(zip, 'application/zip'), r.count + ' PNG frames · ' + r.width + '×' + r.height + ' · ' + E.fmtKB(zip.length))];
      res.push(out('frame-001.png', r.frames[0].blob, 'first frame · ' + E.fmtKB(r.frames[0].blob.size)));
      return res;
    },
  },
  {
    slug: 'media-info', cat: 'media', name: 'What is inside a sound or video', nameBn: 'শব্দ বা ভিডিওর ভেতরের খবর', nameHi: 'आवाज़ या वीडियो के अंदर की जानकारी',
    desc: 'Length, sample rate, channels and loudness for a sound with a picture of its frequencies, or size, length and a poster frame for a video.',
    descBn: 'শব্দের দৈর্ঘ্য, স্যাম্পল রেট, চ্যানেল আর জোরালো ভাব, সঙ্গে ফ্রিকোয়েন্সির ছবি; ভিডিওর মাপ, দৈর্ঘ্য আর একটা পোস্টার ছবি।',
    descHi: 'आवाज़ की लंबाई, सैंपल रेट, चैनल और तेज़ी, साथ में आवृत्तियों की तस्वीर; वीडियो का माप, लंबाई और एक पोस्टर फ़्रेम।',
    accept: 'audio/*,video/*', multiple: false,
    fields: [
      { name: 'mode', label: 'What to look at', type: 'select', wide: true, value: 'audio', options: [
        { v: 'audio', label: 'A sound file' },
        { v: 'video', label: 'A video file' },
      ] },
    ],
    warn: 'A video is only read if this browser can play it (MP4/H.264, WebM). The frame rate is not readable in the browser, so it is left out rather than guessed.',
    async run({ files, opts }) {
      const f = files && files[0];
      if (!f) throw new Error('Add a file first.');
      const mode = opts.mode || 'audio';
      if (mode === 'video') {
        const v = await E.videoInfo(f);
        const lines = ['File: ' + f.name, 'Size: ' + v.width + ' by ' + v.height + ' pixels', 'Length: ' + v.seconds.toFixed(2) + ' seconds', 'File size: ' + E.fmtKB(f.size)];
        let audio = null;
        try { audio = E.audioStats(await E.decodeAudioFile(f)); } catch (e) { audio = null; }
        if (audio) lines.push('Sound: ' + audio.channels + ' channel(s) at ' + audio.sampleRate + ' Hz, peak ' + Math.round(audio.peak * 100) + '%');
        else lines.push('Sound: none that this browser can decode, or no sound track.');
        const res = [out('video-details.txt', E.toBlob(new TextEncoder().encode(lines.join('\n') + '\n'), 'text/plain'), v.width + '×' + v.height + ' · ' + v.seconds.toFixed(1) + 's')];
        if (v.poster) res.push(out('poster.png', v.poster, 'one frame from the video · ' + E.fmtKB(v.poster.size)));
        return res;
      }
      const audio = await E.decodeAudioFile(f);
      const st = E.audioStats(audio);
      const spec = E.spectrogram(audio, { width: 900, height: 280 });
      const png = await E.canvasToBlob(spec, 'image/png');
      const lines = [
        'File: ' + f.name,
        'Length: ' + st.seconds.toFixed(2) + ' seconds',
        'Sample rate: ' + st.sampleRate + ' Hz',
        'Channels: ' + st.channels + (st.channels === 1 ? ' (mono)' : st.channels === 2 ? ' (stereo)' : ''),
        'Loudest point: ' + Math.round(st.peak * 100) + '%' + (st.peakDb == null ? '' : ' (' + st.peakDb + ' dB)'),
        'Average level: ' + Math.round(st.rms * 100) + '%' + (st.rmsDb == null ? '' : ' (' + st.rmsDb + ' dB)'),
        st.silent ? 'This file is silent all the way through.' : (st.peak > 0.99 ? 'This file touches the top, so it may be clipping.' : 'No clipping found.'),
        'File size: ' + E.fmtKB(f.size),
      ];
      return [
        out('sound-details.txt', E.toBlob(new TextEncoder().encode(lines.join('\n') + '\n'), 'text/plain'), st.seconds.toFixed(2) + 's · ' + st.sampleRate + ' Hz · ' + st.channels + 'ch'),
        out('frequencies.png', png, 'a picture of the frequencies · ' + E.fmtKB(png.size)),
      ];
    },
  },
  {
    slug: 'video-trim', cat: 'media', name: 'Cut a piece out of a video', nameBn: 'ভিডিওর একটা অংশ কেটে নিন', nameHi: 'वीडियो का एक हिस्सा काटें',
    desc: 'Give a start and an end and keep only that part. The picture is copied frame for frame, so it stays as sharp as the original and the cut is quick.',
    descBn: 'শুরু আর শেষ দিন, শুধু সেই অংশটা রাখুন। ছবি ফ্রেম ধরে ধরে কপি হয়, তাই ঝাপসা হয় না আর কাজও দ্রুত।',
    descHi: 'शुरुआत और अंत दें, सिर्फ़ वही हिस्सा रखें। तस्वीर फ़्रेम दर फ़्रेम कॉपी होती है, इसलिए धुँधली नहीं होती और काम तेज़ है।',
    accept: 'video/*', multiple: false,
    warn: 'The cut lands on the nearest frame, so it can be a fraction of a second off. A long video takes a little while. Nothing is uploaded.',
    fields: [
      { name: 'start', label: 'Start at (seconds)', type: 'number', value: 0 },
      { name: 'end', label: 'End at (seconds, blank means the end)', type: 'text', placeholder: 'leave blank to go to the end' },
      { name: 'exact', label: 'How exact', type: 'select', wide: true, value: 'fast', options: [
        { v: 'fast', label: 'Fast and untouched (the cut may run a little long)' },
        { v: 'exact', label: 'Exact to the frame (the picture is re-encoded once)' },
      ] },
    ],
    async run({ files, opts, log }) {
      const f = files[0];
      const s = Math.max(0, Number(opts.start) || 0);
      const raw = String(opts.end == null ? '' : opts.end).trim();
      const e = raw === '' ? null : Number(raw);
      if (e != null && !(e > s)) throw new Error('The end has to come after the start.');
      const exact = (opts.exact || 'fast') === 'exact';
      const r = await E.trimVideo(f, { start: s, end: e, exact, onProgress: (p) => log && log((exact ? 'Cutting and re-encoding… ' : 'Cutting the video… ') + Math.round(p * 100) + '%') });
      const ext = r.type === 'video/webm' ? 'webm' : 'mp4';
      const blob = E.toBlob(r.bytes, r.type);
      const asked = (r.end - r.start).toFixed(2);
      const got = r.made.toFixed(2);
      const note = (Math.abs(r.made - (r.end - r.start)) < 0.06 ? asked + ' s' : got + ' s (you asked for ' + asked + ' s, the cut landed on the nearest frame)')
        + ' of the original ' + r.total.toFixed(2) + ' s · ' + E.fmtKB(blob.size);
      return [out(E.baseName(f.name) + '-cut.' + ext, blob, note)];
    },
  },
  {
    slug: 'video-sound', cat: 'media', name: 'Take the sound out of a video', nameBn: 'ভিডিওর শব্দটা আলাদা করুন', nameHi: 'वीडियो की आवाज़ अलग निकालें',
    desc: 'Pull the audio track out of a video as a WAV file you can edit, upload or transcribe.',
    descBn: 'ভিডিওর অডিও ট্র্যাকটা WAV ফাইলে বার করুন, যা এডিট করা, আপলোড করা বা লেখায় বদলানো যায়।',
    descHi: 'वीडियो का ऑडियो ट्रैक WAV फ़ाइल में निकालें, जिसे एडिट, अपलोड या ट्रांसक्राइब किया जा सके।',
    accept: 'video/*', multiple: false,
    warn: 'The sound comes out as WAV, which is uncompressed, so the file is bigger than the video was. Nothing is uploaded.',
    fields: [],
    async run({ files }) {
      const f = files[0];
      const r = await E.videoSound(f);
      const blob = E.toBlob(r.bytes, 'audio/wav');
      return [out(E.baseName(f.name) + '.wav', blob, r.seconds.toFixed(2) + ' s · ' + r.rate + ' Hz · ' + r.channels + ' channel' + (r.channels === 1 ? '' : 's') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'video-rotate', cat: 'media', name: 'Turn or mirror a video', nameBn: 'ভিডিও ঘোরান বা উল্টান', nameHi: 'वीडियो घुमाएँ या पलटें',
    desc: 'A phone video that came out sideways: turn it a quarter, half or three quarters, or mirror it, without touching the picture quality.',
    descBn: 'ফোনে আড়াআড়ি হয়ে যাওয়া ভিডিও: এক চতুর্থাংশ, অর্ধেক বা তিন চতুর্থাংশ ঘোরান, বা আয়নার মতো উল্টান, ছবির মান না কমিয়ে।',
    descHi: 'फ़ोन में तिरछा बना वीडियो: एक चौथाई, आधा या तीन चौथाई घुमाएँ, या आईने की तरह पलटें, तस्वीर की गुणवत्ता बिना घटाए।',
    accept: 'video/*', multiple: false,
    warn: 'By default the turn is written as a note inside the file, which is instant and loses nothing. Some old players ignore that note; pick the second option to burn the turn into the picture instead.',
    fields: [
      { name: 'angle', label: 'Turn', type: 'select', value: '90', options: [
        { v: '90', label: 'A quarter turn right' },
        { v: '180', label: 'Half turn' },
        { v: '270', label: 'A quarter turn left' },
        { v: '0', label: 'Do not turn it' },
      ] },
      { name: 'flip', label: 'Mirror it left to right', type: 'check' },
      { name: 'how', label: 'How', type: 'select', wide: true, value: 'note', options: [
        { v: 'note', label: 'Fast: written as a note in the file (no quality loss)' },
        { v: 'bake', label: 'Safe: burned into the picture (re-encoded once)' },
      ] },
    ],
    async run({ files, opts, log }) {
      const f = files[0];
      const rotate = Number(opts.angle) || 0;
      const flip = !!opts.flip;
      if (!rotate && !flip) throw new Error('Pick a turn or the mirror first.');
      const bake = (opts.how || 'note') === 'bake';
      const r = await E.transformVideo(f, { rotate, flip, bake, onProgress: (p) => log && log('Turning the video… ' + Math.round(p * 100) + '%') });
      const ext = r.type === 'video/webm' ? 'webm' : 'mp4';
      const blob = E.toBlob(r.bytes, r.type);
      const size = r.made ? r.made.width + 'x' + r.made.height : '';
      return [out(E.baseName(f.name) + '-turned.' + ext, blob, (rotate ? rotate + ' degrees' : '') + (rotate && flip ? ' and ' : '') + (flip ? 'mirrored' : '') + (size ? ' · now ' + size : '') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'video-crop', cat: 'media', name: 'Crop a video', nameBn: 'ভিডিও ক্রপ করুন', nameHi: 'वीडियो क्रॉप करें',
    desc: 'Cut away the edges of a video: trim a strip off the sides or the top, or take out a subject and leave the rest.',
    descBn: 'ভিডিওর ধার কেটে ফেলুন: পাশ বা উপর থেকে ফালি বাদ দিন, বা বিষয়টা রেখে বাকিটা বাদ দিন।',
    descHi: 'वीडियो के किनारे काटें: किनारे या ऊपर से पट्टी हटाएँ, या विषय रखकर बाकी हटा दें।',
    accept: 'video/*', multiple: false,
    warn: 'Cropping re-encodes the picture once, so the file is rebuilt. The sound is copied over untouched.',
    fields: [
      { name: 'left', label: 'Cut from the left (%)', type: 'number', value: 0 },
      { name: 'right', label: 'Cut from the right (%)', type: 'number', value: 0 },
      { name: 'top', label: 'Cut from the top (%)', type: 'number', value: 0 },
      { name: 'bottom', label: 'Cut from the bottom (%)', type: 'number', value: 0 },
    ],
    async run({ files, opts, log }) {
      const f = files[0];
      const pct = (v) => Math.min(45, Math.max(0, Number(v) || 0));
      const l = pct(opts.left), r = pct(opts.right), t = pct(opts.top), b = pct(opts.bottom);
      if (!l && !r && !t && !b) throw new Error('Say how much to cut off at least one side.');
      const info = await E.videoMeta(f);
      const crop = {
        left: Math.round(info.width * l / 100),
        top: Math.round(info.height * t / 100),
        width: Math.max(16, Math.round(info.width * (100 - l - r) / 100)),
        height: Math.max(16, Math.round(info.height * (100 - t - b) / 100)),
      };
      const out2 = await E.transformVideo(f, { crop, onProgress: (p) => log && log('Cropping the video… ' + Math.round(p * 100) + '%') });
      const ext = out2.type === 'video/webm' ? 'webm' : 'mp4';
      const blob = E.toBlob(out2.bytes, out2.type);
      const size = out2.made ? out2.made.width + 'x' + out2.made.height : '';
      return [out(E.baseName(f.name) + '-cropped.' + ext, blob, (size ? 'now ' + size : 'cropped') + ' from ' + info.width + 'x' + info.height + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'video-compress', cat: 'media', name: 'Make a video smaller', nameBn: 'ভিডিও ছোট করুন', nameHi: 'वीडियो छोटा करें',
    desc: 'Bring a video down to a size that will send on WhatsApp or upload in a form, by lowering the quality a little and the size if you want.',
    descBn: 'ভিডিওর মাপ কমিয়ে হোয়াটসঅ্যাপে পাঠানোর বা ফর্মে আপলোড করার মতো করুন, গুণ একটু কমিয়ে আর চাইলে মাপও ছোট করে।',
    descHi: 'वीडियो का आकार कम करें ताकि व्हाट्सएप पर जाए या फ़ॉर्म में अपलोड हो, गुणवत्ता थोड़ी घटाकर और चाहें तो माप भी छोटा करके।',
    accept: 'video/*', multiple: false,
    warn: 'This re-encodes the picture, so it takes about as long as the video plays. The sound is copied over untouched.',
    fields: [
      { name: 'level', label: 'How much smaller', type: 'select', wide: true, value: 'medium', options: [
        { v: 'light', label: 'A little smaller, still sharp' },
        { v: 'medium', label: 'Clearly smaller, fine for a phone screen' },
        { v: 'strong', label: 'Much smaller, softer picture' },
        { v: 'smallest', label: 'As small as it will go' },
      ] },
      { name: 'maxwidth', label: 'Widest side (px, blank keeps the size)', type: 'text', placeholder: 'for example 720' },
    ],
    async run({ files, opts, log }) {
      const f = files[0];
      const quality = ({ light: 'high', medium: 'medium', strong: 'low', smallest: 'very-low' })[opts.level || 'medium'] || 'medium';
      const raw = String(opts.maxwidth == null ? '' : opts.maxwidth).trim();
      const info = await E.videoMeta(f);
      let width = null;
      if (raw !== '') {
        const w = Number(raw);
        if (!(w > 0)) throw new Error('The width has to be a number of pixels.');
        if (w < info.width) width = w;
      }
      const r = await E.transformVideo(f, { quality, width, onProgress: (p) => log && log('Making it smaller… ' + Math.round(p * 100) + '%') });
      const ext = r.type === 'video/webm' ? 'webm' : 'mp4';
      const blob = E.toBlob(r.bytes, r.type);
      const saved = f.size > 0 ? Math.round((1 - blob.size / f.size) * 100) : 0;
      const size = r.made ? ' · ' + r.made.width + 'x' + r.made.height : '';
      return [out(E.baseName(f.name) + '-small.' + ext, blob, E.fmtKB(f.size) + ' to ' + E.fmtKB(blob.size) + (saved > 0 ? ' (' + saved + '% smaller)' : '') + size)];
    },
  },
  {
    slug: 'video-join', cat: 'media', name: 'Join videos into one', nameBn: 'ভিডিও জুড়ে এক করুন', nameHi: 'वीडियो जोड़कर एक बनाएँ',
    desc: 'Put several videos together into one file, in the order you add them. The picture is copied, not re-encoded.',
    descBn: 'কয়েকটা ভিডিও একসাথে একটা ফাইলে জুড়ুন, যেভাবে যোগ করছেন সেই ক্রমে। ছবি কপি হয়, আবার এনকোড হয় না।',
    descHi: 'कई वीडियो एक साथ एक फ़ाइल में जोड़ें, जिस क्रम में जोड़ें उसी में। तस्वीर कॉपी होती है, दोबारा एनकोड नहीं।',
    accept: 'video/*', multiple: true,
    warn: 'All the videos have to use the same picture and sound format, which phone videos usually do. If one does not fit, convert it first.',
    fields: [],
    async run({ files, log }) {
      if (files.length < 2) throw new Error('Add at least two videos to join.');
      const r = await E.joinVideos(files, { onProgress: (p) => log && log('Joining… ' + Math.round(p * 100) + '%') });
      const blob = E.toBlob(r.bytes, r.type);
      const made = r.made ? r.made.duration.toFixed(2) + ' s' : '';
      return [out('joined.mp4', blob, files.length + ' videos' + (made ? ' · ' + made : '') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'audio-pitch', cat: 'media', name: 'Change the pitch of a sound', nameBn: 'শব্দের পিচ বদলান', nameHi: 'आवाज़ की पिच बदलें',
    desc: 'Make a voice or a tone higher or lower without making it longer or shorter. Handy for a thin voice, a deep one, or matching a note.',
    descBn: 'গলা বা সুরের পিচ উঁচু বা নিচু করুন, লম্বা বা ছোট না করে। সরু গলা, মোটা গলা, বা সুর মেলাতে কাজে লাগে।',
    descHi: 'आवाज़ या सुर को ऊँचा या नीचा करें, लंबा या छोटा किए बिना। पतली आवाज़, गहरी आवाज़, या सुर मिलाने में काम आता है।',
    accept: 'audio/*', multiple: false,
    warn: 'Saved as WAV, which is uncompressed. Large shifts sound strained, as they do in any editor.',
    fields: [
      { name: 'semitones', label: 'How far (semitones, minus is lower)', type: 'number', value: 2 },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const semis = Number(opts.semitones);
      if (!isFinite(semis) || semis === 0) throw new Error('Say how many semitones up or down.');
      if (Math.abs(semis) > 12) throw new Error('Keep it within 12 semitones each way.');
      const buf = await E.decodeAudioFile(f);
      const moved = E.shiftPitch(buf, semis);
      const blob = E.toBlob(E.audioToWav(moved), 'audio/wav');
      return [out(E.baseName(f.name) + (semis > 0 ? '-up' : '-down') + '.wav', blob, (semis > 0 ? '+' : '') + semis + ' semitones · ' + moved.duration.toFixed(2) + ' s · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'audio-tempo', cat: 'media', name: 'Speed a sound up or slow it down', nameBn: 'শব্দ দ্রুত বা ধীর করুন', nameHi: 'आवाज़ तेज़ या धीमी करें',
    desc: 'Change how long a recording takes without changing the pitch, so a voice keeps its natural tone when it is hurried along or stretched out.',
    descBn: 'রেকর্ডিং কত সময় নেবে তা বদলান, পিচ না বদলে, যাতে তাড়াহুড়ো বা টেনে লম্বা করলেও গলার স্বাভাবিক সুর থাকে।',
    descHi: 'रिकॉर्डिंग कितनी देर की है यह बदलें, पिच बदले बिना, ताकि जल्दी या खींचकर लंबा करने पर भी आवाज़ का स्वाभाविक सुर रहे।',
    accept: 'audio/*', multiple: false,
    warn: 'Saved as WAV, which is uncompressed. Big changes sound wobbly, as they do in any editor.',
    fields: [
      { name: 'speed', label: 'Speed (2 is twice as fast)', type: 'number', value: 1.25 },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const speed = Number(opts.speed);
      if (!isFinite(speed) || speed <= 0) throw new Error('The speed has to be a positive number.');
      if (speed < 0.5 || speed > 2) throw new Error('Keep the speed between 0.5 and 2.');
      const buf = await E.decodeAudioFile(f);
      const moved = E.changeTempo(buf, speed);
      const blob = E.toBlob(E.audioToWav(moved), 'audio/wav');
      return [out(E.baseName(f.name) + '-' + String(speed).replace('.', '_') + 'x.wav', blob, buf.duration.toFixed(2) + ' s to ' + moved.duration.toFixed(2) + ' s · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'svg-optimise', cat: 'design', name: 'Tidy up an SVG', nameBn: 'SVG ছোট ও পরিষ্কার করুন', nameHi: 'SVG छोटा और साफ़ करें',
    desc: 'Squeeze the junk out of an SVG file so it loads faster, and see how much smaller it got.',
    descBn: 'SVG ফাইলের বাড়তি অংশ চেপে ছোট করুন যাতে দ্রুত খোলে, আর দেখুন কতটা ছোট হল।',
    descHi: 'SVG फ़ाइल का फ़ालतू हिस्सा दबाकर छोटा करें ताकि जल्दी खुले, और देखें कितना छोटा हुआ।',
    accept: '.svg,image/svg+xml', multiple: false,
    warn: 'The shapes stay the same; only the writing inside the file gets tidier. Keep the original until you have opened the new one.',
    fields: [],
    async run({ files }) {
      const f = files[0];
      const text = await f.text();
      if (!/<svg/i.test(text)) throw new Error('This file does not look like an SVG.');
      const r = await E.optimiseSvg(text);
      const blob = E.toBlob(new TextEncoder().encode(r.data), 'image/svg+xml');
      const saved = r.before > 0 ? Math.round((1 - r.after / r.before) * 100) : 0;
      return [out(E.baseName(f.name) + '-small.svg', blob, E.fmtKB(r.before) + ' to ' + E.fmtKB(r.after) + (saved > 0 ? ' (' + saved + '% smaller)' : '') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'ssh-keys', cat: 'dev', name: 'Make an SSH key', nameBn: 'SSH কী বানান', nameHi: 'SSH कुंजी बनाएँ',
    desc: 'Make a fresh SSH key pair in this browser: a private key to keep and a public key to paste into a server or a Git host.',
    descBn: 'এই ব্রাউজারেই নতুন SSH কী জোড়া বানান: গোপন কী নিজের কাছে রাখুন, পাবলিক কী সার্ভার বা গিট সাইটে দিন।',
    descHi: 'इसी ब्राउज़र में नई SSH कुंजी जोड़ी बनाएँ: निजी कुंजी अपने पास रखें, सार्वजनिक कुंजी सर्वर या गिट साइट पर डालें।',
    accept: '', multiple: false, noFiles: true,
    warn: 'The key is made inside this page and never sent anywhere. Save the private key somewhere safe; anyone who has it can log in as you.',
    fields: [
      { name: 'kind', label: 'Kind of key', type: 'select', wide: true, value: 'ed25519', options: [
        { v: 'ed25519', label: 'Ed25519 (modern, short, the usual choice)' },
        { v: 'rsa-2048', label: 'RSA 2048 (for old servers)' },
        { v: 'rsa-4096', label: 'RSA 4096 (slower, very compatible)' },
      ] },
      { name: 'comment', label: 'Label for the key (optional)', type: 'text', placeholder: 'for example arindam@laptop' },
    ],
    async run({ opts, log }) {
      const kind = opts.kind || 'ed25519';
      const comment = String(opts.comment || '').trim();
      if (log) log('Making the key…');
      const r = kind === 'ed25519' ? await E.ed25519Keys(comment) : await E.rsaKeys(Number(kind.split('-')[1]), comment);
      const pub = E.toBlob(new TextEncoder().encode(r.publicKey + '\n'), 'text/plain');
      const priv = E.toBlob(new TextEncoder().encode(r.privateKey), 'application/octet-stream');
      return [
        out('id_' + r.type + '.pub', pub, 'the public key, paste this into the server'),
        out('id_' + r.type, priv, 'the private key, keep this file safe'),
      ];
    },
  },
  {
    slug: 'pdf-to-html', cat: 'pdf', name: 'Turn a PDF into a web page', nameBn: 'PDF থেকে ওয়েব পেজ', nameHi: 'PDF से वेब पेज',
    desc: 'Pull the words out of a PDF into a plain HTML page, one paragraph after another, ready to put on a site.',
    descBn: 'PDF-এর লেখা টেনে সরল HTML পেজে আনুন, এক প্যারাগ্রাফের পর আরেক, সাইটে বসানোর জন্য তৈরি।',
    descHi: 'PDF का लिखा हुआ सादे HTML पेज में निकालें, एक पैराग्राफ़ के बाद दूसरा, साइट पर लगाने के लिए तैयार।',
    accept: 'application/pdf', multiple: false,
    warn: 'This keeps the words and the reading order, not the layout. Pictures, columns and tables come out as plain text.',
    fields: [],
    async run({ files }) {
      const f = files[0];
      const r = await E.pdfToHtml(await E.toBytes(f));
      const blob = E.toBlob(new TextEncoder().encode(r.html), 'text/html');
      return [out(E.baseName(f.name) + '.html', blob, r.pages + (r.pages === 1 ? ' page' : ' pages') + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'pdf-note', cat: 'pdf', name: 'Add a note to a PDF', nameBn: 'PDF-এ নোট যোগ করুন', nameHi: 'PDF में नोट जोड़ें',
    desc: 'Type a line and put it on any page, in any corner, so a form goes back with your remark on it.',
    descBn: 'এক লাইন লিখে যেকোনো পাতার যেকোনো কোণে বসান, যাতে ফর্ম আপনার মন্তব্যসহ ফেরত যায়।',
    descHi: 'एक पंक्ति लिखकर किसी भी पन्ने के किसी भी कोने में लगाएँ, ताकि फ़ॉर्म आपकी टिप्पणी के साथ वापस जाए।',
    accept: 'application/pdf', multiple: false,
    warn: 'The note sits on top of the page as real text, so it can be selected and copied. The rest of the page is left as it was.',
    fields: [
      { name: 'text', label: 'The note', type: 'text', placeholder: 'for example Please check page 2' },
      { name: 'page', label: 'Which page', type: 'number', value: 1 },
      { name: 'where', label: 'Where on the page', type: 'select', value: 'top-left', options: [
        { v: 'top-left', label: 'Top left' }, { v: 'top-right', label: 'Top right' },
        { v: 'bottom-left', label: 'Bottom left' }, { v: 'bottom-right', label: 'Bottom right' },
      ] },
      { name: 'size', label: 'Text size', type: 'number', value: 16 },
      { name: 'colour', label: 'Colour', type: 'color', value: '#c0392b' },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const r = await E.annotatePdf(await E.toBytes(f), {
        text: opts.text, size: Number(opts.size) || 16, colour: opts.colour || '#111111',
        page: Number(opts.page) || 1, where: opts.where || 'top-left',
      });
      const blob = E.toBlob(r.bytes, 'application/pdf');
      return [out(E.baseName(f.name) + '-noted.pdf', blob, 'note on page ' + r.onPage + ' of ' + r.pages + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'video-speed', cat: 'media', name: 'Speed a video up or down', nameBn: 'ভিডিওর গতি বাড়ান বা কমান', nameHi: 'वीडियो की गति बढ़ाएँ या घटाएँ',
    desc: 'Make a clip play faster or slower, so a long recording fits a minute or a quick demo is easy to follow.',
    descBn: 'ক্লিপটি দ্রুত বা ধীরে চালান, যাতে লম্বা রেকর্ডিং এক মিনিটে ধরে বা দ্রুত ডেমো বোঝা সহজ হয়।',
    descHi: 'क्लिप को तेज़ या धीमा चलाएँ, ताकि लंबी रिकॉर्डिंग एक मिनट में आ जाए या तेज़ डेमो समझना आसान हो।',
    accept: 'video/*', multiple: false,
    warn: 'The picture is re-encoded, so a little quality is lost. Sound kept at a new speed rises or falls in pitch, like a tape played faster; choose no sound if that matters.',
    fields: [
      { name: 'rate', label: 'Speed', type: 'select', wide: true, value: '2', options: [
        { v: '0.5', label: 'Half speed (0.5x, slower and longer)' },
        { v: '0.75', label: 'A little slower (0.75x)' },
        { v: '1.5', label: 'A little faster (1.5x)' },
        { v: '2', label: 'Double speed (2x, half as long)' },
        { v: '3', label: 'Triple speed (3x)' },
        { v: '4', label: 'Four times (4x, very quick)' },
      ] },
      { name: 'sound', label: 'Sound', type: 'select', value: 'keep', options: [
        { v: 'keep', label: 'Keep the sound (pitch goes up or down)' },
        { v: 'drop', label: 'No sound' },
      ] },
    ],
    async run({ files, opts, progress }) {
      const f = files[0];
      const r = await E.changeVideoSpeed(f, { rate: Number(opts.rate) || 2, sound: opts.sound || 'keep', onProgress: progress });
      const blob = E.toBlob(r.bytes, r.type);
      const before = r.before && r.before.duration ? r.before.duration : null;
      const after = r.made && r.made.duration ? r.made.duration : null;
      const base = E.baseName(f.name);
      const ext = r.type === 'video/webm' ? '.webm' : '.mp4';
      let note = (before && after ? before.toFixed(2) + ' s became ' + after.toFixed(2) + ' s · ' : '') + E.fmtKB(blob.size);
      if (r.switched) note += ' · saved as .webm because this browser cannot encode AAC sound';
      return [out(base + '-' + String(r.rate).replace('.', '_') + 'x' + ext, blob, note)];
    },
  },
  {
    slug: 'word-to-html', cat: 'files', name: 'Word file to clean HTML', nameBn: 'Word ফাইল থেকে পরিষ্কার HTML', nameHi: 'Word फ़ाइल से साफ़ HTML',
    desc: 'The closest free thing to Word to PDF: turn a .docx into a tidy web page that keeps headings, bold, lists, tables and pictures. Open it and print to PDF if you need a PDF.',
    descBn: 'Word to PDF-এর সবচেয়ে কাছের ফ্রি উপায়: .docx ফাইলকে পরিষ্কার ওয়েব পেজে বদলান, শিরোনাম, বোল্ড, তালিকা, টেবিল ও ছবি সহ। PDF দরকার হলে খুলে প্রিন্ট করুন।',
    descHi: 'Word to PDF के सबसे क़रीब मुफ़्त तरीका: .docx को साफ़ वेब पेज में बदलें, शीर्षक, बोल्ड, सूची, टेबल और तस्वीरें साथ रहें। PDF चाहिए तो खोलकर प्रिंट करें।',
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', multiple: false,
    warn: 'It keeps the words, headings, bold and italic, lists, tables, links and pictures. It loses the exact page layout: fonts, margins, headers, footers and page breaks come out plain. For a PDF, open the file it gives you and use your browser print, then save as PDF.',
    fields: [
      { name: 'plain', label: 'Also give me a plain text copy', type: 'check' },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const base = E.baseName(f.name);
      const r = await E.docxToHtml(f, { title: base });
      const htmlBlob = E.toBlob(new TextEncoder().encode(r.html), 'text/html');
      const bits = [];
      if (r.headings) bits.push(r.headings + ' heading' + (r.headings === 1 ? '' : 's'));
      if (r.tables) bits.push(r.tables + ' table' + (r.tables === 1 ? '' : 's'));
      if (r.lists) bits.push(r.lists + ' list' + (r.lists === 1 ? '' : 's'));
      if (r.images) bits.push(r.images + ' picture' + (r.images === 1 ? '' : 's'));
      const note = (bits.length ? bits.join(', ') + ' · ' : '') + r.words + ' words · ' + E.fmtKB(htmlBlob.size);
      const results = [out(base + '.html', htmlBlob, note)];
      if (opts.plain) results.push(out(base + '.txt', E.toBlob(new TextEncoder().encode(r.text + '\n'), 'text/plain'), r.words + ' words of plain text'));
      return results;
    },
  },
  {
    slug: 'powerpoint-to-pdf', cat: 'pdf', name: 'PowerPoint to PDF', nameBn: 'PowerPoint থেকে PDF', nameHi: 'PowerPoint से PDF',
    desc: 'Turn a .pptx into a PDF where every slide fills its page. Each slide can also come out as a PNG picture.',
    descBn: '.pptx ফাইলকে PDF বানান, প্রতিটি স্লাইড এক পাতা জুড়ে। চাইলে প্রতিটি স্লাইড PNG ছবি হিসেবেও পাবেন।',
    descHi: '.pptx को PDF बनाएँ, हर स्लाइड एक पूरा पन्ना। चाहें तो हर स्लाइड PNG तस्वीर के रूप में भी मिलेगी।',
    accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', multiple: false,
    warn: 'Each slide is drawn as a picture inside the PDF, so the words are not selectable or searchable. Text, bullets, tables, pictures and common charts come through. SmartArt, animations, 3D effects, embedded video and unusual fonts can look different or go missing.',
    fields: [
      { name: 'png', label: 'Also give me each slide as a PNG picture', type: 'check' },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const base = E.baseName(f.name);
      const r = await E.pptxToImages(f, { scale: 2 });
      const pdfBytes = await E.imagesToPdf(r.slides, { pageSize: 'slide', quality: 0.9, title: base });
      const pdfBlob = E.toBlob(pdfBytes, 'application/pdf');
      const note = r.count + ' slide' + (r.count === 1 ? '' : 's') + ' · ' + E.fmtKB(pdfBlob.size) + ' · each slide is a picture';
      const results = [out(base + '.pdf', pdfBlob, note)];
      if (opts.png) for (let i = 0; i < r.slides.length; i++) {
        results.push(out(base + '-slide-' + (i + 1) + '.png', r.slides[i].blob, r.slides[i].width + '×' + r.slides[i].height + ' picture'));
      }
      return results;
    },
  },
  {
    slug: 'latex-to-pdf', cat: 'pdf', name: 'LaTeX to PDF', nameBn: 'LaTeX থেকে PDF', nameHi: 'LaTeX से PDF',
    desc: 'Typeset a .tex file with a real LaTeX engine running inside this browser and get the PDF back.',
    descBn: 'এই ব্রাউজারেই চলা আসল LaTeX ইঞ্জিন দিয়ে .tex ফাইল টাইপসেট করুন আর PDF নিয়ে নিন।',
    descHi: 'इसी ब्राउज़र में चलने वाले असली LaTeX इंजन से .tex फ़ाइल टाइपसेट करें और PDF लें।',
    accept: '.tex,text/x-tex,text/plain', multiple: false,
    warn: 'Nothing downloads until you press Run. The first run fetches the engine (1.8 MB), the LaTeX format file (6 MB) and only the packages your file asks for; everything is kept for next time. One file at a time: a \\input or \\include of another file will not find it.',
    fields: [],
    async run({ files, log }) {
      const f = files[0];
      const tex = await f.text();
      if (log) log('Starting the LaTeX engine, this is the slow first time');
      const r = await E.latexToPdf(tex, { onStep: (m) => { if (log) log(m); } });
      const blob = E.toBlob(r.bytes, 'application/pdf');
      const pages = await E.pdfPageCount(r.bytes);
      const warns = (r.log.match(/Warning/g) || []).length;
      const note = pages + ' page' + (pages === 1 ? '' : 's') + ' · ' + E.fmtKB(blob.size) + (warns ? ' · ' + warns + ' warning' + (warns === 1 ? '' : 's') + ' in the log' : '');
      return [out(E.baseName(f.name) + '.pdf', blob, note)];
    },
  },
  {
    slug: 'colourise-photo', cat: 'image', name: 'Colourise an old photo', nameBn: 'পুরনো ছবিতে রং দিন', nameHi: 'पुरानी तस्वीर में रंग भरें',
    desc: 'A real colourising network runs here in the page and guesses believable colours for a black and white photo.',
    descBn: 'আসল রঙ করার নেটওয়ার্ক এই পাতাতেই চলে, সাদা-কালো ছবিতে বিশ্বাসযোগ্য রং আন্দাজ করে।',
    descHi: 'असली रंग भरने वाला नेटवर्क इसी पन्ने पर चलता है और सफ़ेद-काली तस्वीर में भरोसेमंद रंग का अंदाज़ा लगाता है।',
    accept: 'image/*', multiple: false, custom: 'colourise',
    warn: 'The colouriser is a neural network that runs here on your device, and nothing is uploaded. It is not downloaded when you open this page: press the button above to fetch it, about 75 MB, so use Wi-Fi. It is kept afterwards. The colours are a plausible guess, not the colours the photo really had, and faces and clothes can come out wrong.',
    fields: [],
    async run({ files, log }) {
      if (!E.colouriserReady()) throw new Error('Press the download button above first: the colouriser is not here yet.');
      const f = files[0];
      if (log) log('Colouring');
      const r = await E.colouriseImage(f, { onStep: (m) => { if (log) log(m); } });
      const blob = r.blob;
      return [out(E.baseName(f.name) + '-colour.jpg', blob, r.width + '×' + r.height + ' · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'pdf-editor', cat: 'pdf', name: 'Edit a PDF', nameBn: 'PDF সম্পাদনা করুন', nameHi: 'PDF संपादित करें',
    desc: 'Move, remove, turn and add pages, write words on a page, draw a mark, or drop a picture in, then save.',
    descBn: 'পাতা সরান, মুছুন, ঘোরান, নতুন পাতা যোগ করুন, লেখা লিখুন, দাগ টানুন বা ছবি বসান, তারপর সেভ করুন।',
    descHi: 'पन्ने आगे-पीछे करें, हटाएँ, घुमाएँ, नए पन्ने जोड़ें, लिखें, निशान बनाएँ या तस्वीर लगाएँ, फिर सहेजें।',
    accept: 'application/pdf', multiple: false, custom: 'pdfedit',
    warn: 'Everything happens on this page. What you write or draw sits on top of the page as real text and lines, and the original words and pictures are left as they were.',
    fields: [],
    async run({ files, opts }) {
      const f = files[0];
      const plan = opts.edit;
      if (!plan || !plan.slots || !plan.slots.length) throw new Error('Open the PDF and make your changes first.');
      const r = await E.editPdf(await E.toBytes(f), plan.extraBytes || null, { slots: plan.slots, texts: plan.texts, marks: plan.marks, images: plan.images });
      const blob = E.toBlob(r.bytes, 'application/pdf');
      const bits = [];
      const n = (c, one, many) => c + ' ' + (c === 1 ? one : many);
      if (plan.texts.length) bits.push(n(plan.texts.length, 'note', 'notes'));
      if (plan.marks.length) bits.push(n(plan.marks.length, 'mark', 'marks'));
      if (plan.images.length) bits.push(n(plan.images.length, 'picture', 'pictures'));
      const note = n(r.pages, 'page', 'pages') + (bits.length ? ', ' + bits.join(', ') : '') + ' · ' + E.fmtKB(blob.size);
      return [out(E.baseName(f.name) + '-edited.pdf', blob, note)];
    },
  },
  {
    slug: 'pdf-lock', cat: 'pdf', name: 'Lock or unlock a PDF', nameBn: 'PDF লক বা আনলক করুন', nameHi: 'PDF लॉक या अनलॉक करें',
    desc: 'Put a password on a PDF, take one off, or mark it so reader apps skip printing and copying.',
    descBn: 'PDF-এ পাসওয়ার্ড দিন, সরান, বা সবাই খুলতে পারলেও ছাপা ও কপি বন্ধ করুন।',
    descHi: 'PDF पर पासवर्ड लगाएँ, हटाएँ, या सबके लिए खुलता रहे पर छापना और कॉपी करना बंद करें।',
    accept: 'application/pdf', multiple: false,
    warn: 'The password is typed here and never leaves this page. It stops a casual reader, but a short one can be broken by free tools, so use a longer one for anything private. The printing and copying setting is a request to reader apps, not a lock.',
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', wide: true, value: 'lock', options: [
        { v: 'lock', label: 'Put a password on it' },
        { v: 'unlock', label: 'Take a password off' },
        { v: 'restrict', label: 'Mark it: no print or copy' },
      ] },
      { name: 'newPass', label: 'The password to open it', type: 'text', secret: true, placeholder: 'at least 4 characters', showFor: ['lock'] },
      { name: 'oldPass', label: 'The password it has now', type: 'text', secret: true, placeholder: 'leave empty if it already opens without one', showFor: ['unlock'] },
      { name: 'allowPrint', label: 'Still allow printing', type: 'check', showFor: ['restrict'] },
      { name: 'allowCopy', label: 'Still allow copying text', type: 'check', showFor: ['restrict'] },
    ],
    async run({ files, opts }) {
      const f = files[0];
      const r = await E.lockPdf(await E.toBytes(f), {
        mode: opts.mode || 'lock', openPassword: opts.newPass || '', oldPassword: opts.oldPass || '',
        allowPrinting: !!opts.allowPrint, allowCopying: !!opts.allowCopy,
      });
      const blob = E.toBlob(r.bytes, 'application/pdf');
      const base = E.baseName(f.name);
      if (r.mode === 'unlock') return [out(base + '-no-password.pdf', blob, 'password gone, ' + r.pages + ' pages · ' + E.fmtKB(blob.size))];
      if (r.mode === 'restrict') {
        const bits = [opts.allowPrint ? 'printing allowed' : 'printing off', opts.allowCopy ? 'copying allowed' : 'copying off'];
        return [out(base + '-restricted.pdf', blob, 'opens for everyone, ' + bits.join(', ') + ' · ' + E.fmtKB(blob.size))];
      }
      return [out(base + '-locked.pdf', blob, 'asks for the password to open · ' + E.fmtKB(blob.size))];
    },
  },
  {
    slug: 'css-effects', cat: 'design', name: 'CSS effects', nameBn: 'CSS এফেক্ট', nameHi: 'CSS इफ़ेक्ट',
    desc: 'Get the CSS for a soft box shadow or a frosted glass panel, with a picture of how it will look.',
    descBn: 'নরম বক্স শ্যাডো বা কাচের মতো ঝাপসা প্যানেলের CSS পান, সঙ্গে কেমন দেখাবে তার ছবি।',
    descHi: 'नरम बॉक्स शैडो या काँच जैसे धुँधले पैनल का CSS पाएँ, साथ में दिखने का चित्र।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'mode', label: 'What to make', type: 'select', wide: true, value: 'shadow', options: [
        { v: 'shadow', label: 'A box shadow' },
        { v: 'glass', label: 'A frosted glass panel' },
      ] },
      { name: 'sx', label: 'Shift right (px)', type: 'number', value: 0, showFor: ['shadow'] },
      { name: 'sy', label: 'Shift down (px)', type: 'number', value: 14, showFor: ['shadow'] },
      { name: 'sblur', label: 'Softness (px)', type: 'number', value: 32, showFor: ['shadow'] },
      { name: 'sspread', label: 'Spread (px)', type: 'number', value: 0, showFor: ['shadow'] },
      { name: 'scolor', label: 'Shadow colour', type: 'color', value: '#0f3d2e', showFor: ['shadow'] },
      { name: 'salpha', label: 'How strong (0 to 100)', type: 'number', value: 18, showFor: ['shadow'] },
      { name: 'sinset', label: 'Push the shadow inside the box', type: 'check', showFor: ['shadow'] },
      { name: 'gblur', label: 'Frost amount (px)', type: 'number', value: 14, showFor: ['glass'] },
      { name: 'gtint', label: 'Tint colour', type: 'color', value: '#ffffff', showFor: ['glass'] },
      { name: 'galpha', label: 'Tint strength (0 to 100)', type: 'number', value: 30, showFor: ['glass'] },
      { name: 'gradius', label: 'Corner roundness (px)', type: 'number', value: 18, showFor: ['glass'] },
      { name: 'gborder', label: 'Edge line (px)', type: 'number', value: 1, showFor: ['glass'] },
    ],
    warn: 'The preview is drawn the same way the CSS asks for, so it shows what the browser will do. Paste the CSS into your own page to be sure of the final look.',
    async run({ opts }) {
      const enc = (t) => E.toBlob(new TextEncoder().encode(t + '\n'), 'text/css');
      if ((opts.mode || 'shadow') === 'glass') {
        const o = { blur: +opts.gblur, tint: opts.gtint || '#ffffff', alpha: +opts.galpha, radius: +opts.gradius, border: +opts.gborder };
        const css = E.cssGlass(o);
        const png = await E.canvasToBlob(E.glassPreview(o), 'image/png');
        return [
          out('glass.css', enc(css), 'frosted panel CSS'),
          out('glass-preview.png', png, 'the panel over a colourful picture'),
        ];
      }
      const o = { x: +opts.sx || 0, y: +opts.sy || 0, blur: +opts.sblur || 0, spread: +opts.sspread || 0, color: opts.scolor || '#0f3d2e', alpha: +opts.salpha, inset: !!opts.sinset };
      const { css } = E.cssShadow(o);
      const png = await E.canvasToBlob(E.shadowPreview(o), 'image/png');
      return [
        out('shadow.css', enc(css), css),
        out('shadow-preview.png', png, 'the shadow under a white card'),
      ];
    },
  },
  {
    slug: 'typography', cat: 'design', name: 'Type scale and font pairing', nameBn: 'লেখার মাপ আর ফন্টের জোড়', nameHi: 'टाइप स्केल और फ़ॉन्ट जोड़ी',
    desc: 'Work out a steady set of text sizes from one base size, or try a heading font against a body font and keep the CSS.',
    descBn: 'একটা বেস মাপ থেকে টেক্সটের ধাপেধাপে মাপ বের করুন, বা হেডিং আর বডি ফন্টের জোড় দেখে CSS রাখুন।',
    descHi: 'एक बेस साइज़ से टेक्स्ट के क्रमिक साइज़ निकालें, या हेडिंग और बॉडी फ़ॉन्ट की जोड़ी देखकर CSS रखें।',
    accept: '', multiple: false, noFiles: true,
    fields: [
      { name: 'mode', label: 'What to work out', type: 'select', wide: true, value: 'scale', options: [
        { v: 'scale', label: 'A set of text sizes' },
        { v: 'pair', label: 'A heading font with a body font' },
      ] },
      { name: 'base', label: 'Body text size (px)', type: 'number', value: 16, showFor: ['scale'] },
      { name: 'ratio', label: 'How far each step grows', type: 'select', value: '1.25', showFor: ['scale'], options: E.TYPE_RATIOS.map((r) => ({ v: String(r.v), label: r.label })) },
      { name: 'steps', label: 'How many steps above the body', type: 'number', value: 5, showFor: ['scale'] },
      { name: 'heading', label: 'Heading font', type: 'select', value: 'georgia', showFor: ['pair'], options: E.FONT_STACKS.map((f) => ({ v: f.v, label: f.label })) },
      { name: 'body', label: 'Body font', type: 'select', value: 'system', showFor: ['pair'], options: E.FONT_STACKS.map((f) => ({ v: f.v, label: f.label })) },
    ],
    async run({ opts }) {
      const enc = (t, type) => E.toBlob(new TextEncoder().encode(t + '\n'), type);
      if ((opts.mode || 'scale') === 'pair') {
        const css = E.typePairCss({ heading: opts.heading, body: opts.body });
        const png = await E.canvasToBlob(E.typePairPreview({ heading: opts.heading, body: opts.body }), 'image/png');
        return [
          out('fonts.css', enc(css, 'text/css'), 'heading and body font CSS'),
          out('font-pair.png', png, 'the two fonts side by side'),
        ];
      }
      const rows = E.typeScale({ base: +opts.base, ratio: +opts.ratio, steps: +opts.steps });
      const css = E.typeScaleCss(rows);
      const table = rows.map((r) => 'step ' + r.step + ': ' + r.pxInt + 'px (' + r.rem + 'rem)').join('\n');
      const png = await E.canvasToBlob(E.typeScalePreview(rows), 'image/png');
      return [
        out('type-scale.css', enc(css, 'text/css'), rows.length + ' steps'),
        out('type-scale.txt', enc(table, 'text/plain'), 'each step in px and rem'),
        out('type-scale.png', png, 'every step drawn at its own size'),
      ];
    },
  },
  {
    slug: 'svg-toolkit', cat: 'design', name: 'SVG tidy and convert', nameBn: 'SVG সাজান আর বদলান', nameHi: 'SVG सुधारें और बदलें',
    desc: 'Clean up an SVG so it is smaller, read what is inside one, or turn it into a PNG at the width you pick.',
    descBn: 'SVG ছোট করে সাজান, ভেতরে কী আছে দেখুন, বা নিজের মাপে PNG বানান।',
    descHi: 'SVG को छोटा और साफ़ करें, अंदर की जानकारी देखें, या अपनी चौड़ाई में PNG बनाएँ।',
    accept: '.svg,image/svg+xml,text/plain', multiple: false, textInput: 'Your SVG (or pick a file)',
    textPlaceholder: '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg>',
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', wide: true, value: 'tidy', options: [
        { v: 'tidy', label: 'Clean it up and make it smaller' },
        { v: 'inspect', label: 'What is inside it' },
        { v: 'png', label: 'Turn it into a PNG' },
      ] },
      { name: 'round', label: 'Round numbers to this many decimals', type: 'number', value: 2, showFor: ['tidy'] },
      { name: 'minify', label: 'Squeeze the spacing', type: 'check', value: true, showFor: ['tidy'] },
      { name: 'strip', label: 'Remove editor leftovers (metadata, editor tags)', type: 'check', value: true, showFor: ['tidy'] },
      { name: 'dropSize', label: 'Remove fixed width and height (keeps the viewBox)', type: 'check', showFor: ['tidy'] },
      { name: 'pngWidth', label: 'PNG width (px)', type: 'number', value: 800, showFor: ['png'] },
      { name: 'pngBg', label: 'Background (leave empty for see-through)', type: 'color', value: '#ffffff', showFor: ['png'] },
    ],
    async run({ files, opts }) {
      const text = files && files.length ? await files[0].text() : (opts.text || '');
      if (!text.trim()) throw new Error('Paste an SVG or pick a .svg file first.');
      const name = files && files.length ? E.baseName(files[0].name) : 'drawing';
      const mode = opts.mode || 'tidy';
      const enc = (t, type) => E.toBlob(new TextEncoder().encode(t), type);
      if (mode === 'inspect') {
        const info = E.svgInspect(text);
        const tags = Object.keys(info.tags).sort((a, b) => info.tags[b] - info.tags[a]).map((t) => t + ' x' + info.tags[t]).join(', ');
        const lines = [
          'Size: ' + (info.width || 'not set') + ' by ' + (info.height || 'not set'),
          'viewBox: ' + (info.viewBox || 'not set'),
          'Elements: ' + info.elements,
          'Most used: ' + tags,
          'Text elements: ' + info.textCount,
          'Colours used: ' + (info.colours.length ? info.colours.join(', ') : 'none written in'),
          'File size: ' + E.fmtKB(info.bytes),
        ];
        return [out(name + '-svg-details.txt', enc(lines.join('\n') + '\n', 'text/plain'), info.elements + ' elements · ' + E.fmtKB(info.bytes))];
      }
      if (mode === 'png') {
        const bg = String(opts.pngBg || '').trim();
        const c = await E.svgToPng(text, { width: +opts.pngWidth || 800, bg: bg && bg !== 'none' ? bg : '' });
        const png = await E.canvasToBlob(c, 'image/png');
        return [out(name + '.png', png, c.width + '×' + c.height + ' · ' + E.fmtKB(png.size))];
      }
      const r = E.svgTidy(text, { minify: opts.minify !== false, stripMeta: opts.strip !== false, round: +opts.round, dropSize: !!opts.dropSize });
      const saved = r.before - r.after;
      const pct = r.before ? Math.round((saved / r.before) * 100) : 0;
      const note = E.fmtKB(r.before) + ' to ' + E.fmtKB(r.after) + ' (' + pct + '% smaller)';
      return [
        out(name + '-clean.svg', enc(r.text, 'image/svg+xml'), note),
        out(name + '-size.txt', enc('Before: ' + r.before + ' bytes\nAfter: ' + r.after + ' bytes\nSaved: ' + saved + ' bytes (' + pct + '%)\n', 'text/plain'), note),
      ];
    },
  },

  {
    slug: 'find-duplicates', cat: 'files', name: 'Find files that are copies', nameBn: 'একই ফাইল খুঁজুন', nameHi: 'एक जैसी फ़ाइलें खोजें',
    desc: 'Drop a pile of files and see which ones are exact copies of each other, how much space they waste, and get one copy of each.',
    descBn: 'অনেক ফাইল দিন, দেখুন কোনগুলো হুবহু এক, কত জায়গা নষ্ট হচ্ছে, আর প্রতিটির একটা করে কপি নিন।',
    descHi: 'ढेर सारी फ़ाइलें डालें, देखें कौन सी बिल्कुल एक जैसी हैं, कितनी जगह बर्बाद है, और हर एक की एक कॉपी लें।',
    accept: '*/*', multiple: true,
    fields: [],
    warn: 'Files are compared by their SHA-256 fingerprint, so a copy that was opened and saved again with a different timestamp still matches, but a re-saved photo with new pixels does not.',
    async run({ files, log }) {
      if (!files.length) throw new Error('Add the files you want to compare.');
      const rows = await E.hashAll(files, 'SHA-256', log);
      const g = E.groupDuplicates(rows);
      const report = E.duplicateReport(g);
      const res = [out('duplicates.txt', E.toBlob(new TextEncoder().encode(report), 'text/plain'), g.groups.length + (g.groups.length === 1 ? ' set' : ' sets') + ' · ' + E.fmtKB(g.wasted) + ' of copies')];
      if (g.groups.length) {
        const drop = new Set();
        for (const grp of g.groups) for (const r of grp.rows.slice(1)) drop.add(r.index);
        const entries = [];
        for (const r of rows) if (!drop.has(r.index)) entries.push({ name: r.name, bytes: await E.toBytes(r.file) });
        const zip = E.zipFiles(entries);
        res.push(out('without-copies.zip', E.toBlob(zip, 'application/zip'), 'one copy of each · ' + entries.length + ' files · ' + E.fmtKB(zip.length)));
      }
      return res;
    },
  },
  {
    slug: 'split-file', cat: 'files', name: 'Split a big file or join it back', nameBn: 'বড় ফাইল ভাগ করুন বা জোড়া দিন', nameHi: 'बड़ी फ़ाइल बाँटें या जोड़ें',
    desc: 'Cut a file into parts small enough to send, or put the parts back together into the one original file.',
    descBn: 'পাঠানোর মতো ছোট ছোট ভাগে ফাইল কাটুন, বা ভাগগুলো জোড়া দিয়ে আবার এক ফাইল বানান।',
    descHi: 'भेजने लायक छोटे हिस्सों में फ़ाइल काटें, या हिस्सों को जोड़कर फिर एक फ़ाइल बनाएँ।',
    accept: '*/*', multiple: true,
    fields: [
      { name: 'mode', label: 'What to do', type: 'select', wide: true, value: 'split', options: [
        { v: 'split', label: 'Cut one file into parts' },
        { v: 'join', label: 'Join the parts back into one file' },
      ] },
      { name: 'partMB', label: 'Size of each part (MB)', type: 'number', value: 5, showFor: ['split'] },
      { name: 'joinedName', label: 'Name for the joined file', type: 'text', placeholder: 'photo.jpg', showFor: ['join'] },
    ],
    warn: 'Parts are numbered in their names and joined in that order, so keep the names as they come. Joining puts the bytes back exactly as they were, nothing is rebuilt or compressed.',
    async run({ files, opts }) {
      if (!files.length) throw new Error('Add the file first.');
      const enc = (t) => E.toBlob(new TextEncoder().encode(t), 'text/plain');
      if ((opts.mode || 'split') === 'join') {
        if (files.length < 2) throw new Error('Add at least two parts to join.');
        const order = E.partOrder(files.map((f) => f.name));
        const byName = new Map(files.map((f) => [f.name, f]));
        const pieces = [];
        const lines = ['Joining ' + order.length + ' parts in this order:'];
        for (const n of order) {
          const f = byName.get(n);
          const bytes = await E.toBytes(f);
          pieces.push(bytes);
          lines.push('  ' + n + '  ' + E.fmtKB(bytes.length));
        }
        const bytes = E.joinBytes(pieces);
        const guess = E.baseName(order[0]).replace(/\.part\d+$/i, '').replace(/[-_.]part[-_.]?\d+$/i, '');
        const name = (opts.joinedName || '').trim() || (guess && guess !== E.baseName(order[0]) ? guess : 'joined-file.bin');
        lines.push('', 'Joined size: ' + E.fmtKB(bytes.length));
        const ext = (name.match(/\.([^.]+)$/) || [])[1] || '';
        const types = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', zip: 'application/zip', txt: 'text/plain', csv: 'text/csv', mp4: 'video/mp4', mp3: 'audio/mpeg', wav: 'audio/wav' };
        return [
          out(name, E.toBlob(bytes, types[ext.toLowerCase()] || 'application/octet-stream'), pieces.length + ' parts · ' + E.fmtKB(bytes.length)),
          out('join-report.txt', enc(lines.join('\n') + '\n'), 'the order the parts were used'),
        ];
      }
      const f = files[0];
      const bytes = await E.toBytes(f);
      const partSize = Math.max(0.001, Number(opts.partMB) || 5) * 1024 * 1024;
      const parts = E.splitBytes(bytes, { partSize });
      if (parts.length > 100) throw new Error('That would make ' + parts.length + ' parts. Use a larger part size.');
      const entries = parts.map((p) => ({ name: f.name + '.part' + p.index, bytes: p.bytes }));
      const zip = E.zipFiles(entries);
      const lines = [f.name + ' is ' + E.fmtKB(bytes.length) + ', cut into ' + parts.length + (parts.length === 1 ? ' part' : ' parts') + ':', ''];
      for (const p of parts) lines.push('  ' + f.name + '.part' + p.index + '  ' + E.fmtKB(p.bytes.length));
      lines.push('', 'Join them back with the same tool, in this order.');
      return [
        out(E.baseName(f.name) + '-parts.zip', E.toBlob(zip, 'application/zip'), parts.length + (parts.length === 1 ? ' part' : ' parts') + ' · ' + E.fmtKB(zip.length)),
        out(E.baseName(f.name) + '-parts.txt', enc(lines.join('\n') + '\n'), 'what each part holds'),
      ];
    },
  },

];

export const toolBySlug = (s) => tools.find((t) => t.slug === s) || null;
