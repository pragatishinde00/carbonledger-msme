// Browser-only: file -> text pipeline. Files never leave the browser.
import { loadScript, loadCsvLibs, sha256 } from '../ui/dom.js?v=20261220b';
import { parseElectricity, overallConfidence } from './electricity.js?v=20261220b';
import { parseFuel, overallFuelConfidence } from './fuel.js?v=20261220b';
import { detectColumns } from '../core/csv.js?v=20261220b';

const abs = (p) => new URL('../../vendor/' + p, import.meta.url).href;
let pdfjs, ocr, ocrLang;

async function getPdfjs() {
  if (!pdfjs) { pdfjs = await import(abs('pdfjs/pdf.min.mjs')); pdfjs.GlobalWorkerOptions.workerSrc = abs('pdfjs/pdf.worker.min.mjs'); }
  return pdfjs;
}
/** Tesseract runs inside its own Web Worker, so the page never freezes. */
export async function getOcr(lang = 'eng', onProgress) {
  await loadScript('tesseract/tesseract.min.js');
  if (ocr && ocrLang === lang) { ocr.__cb = onProgress; return ocr; }
  if (ocr) await ocr.terminate();
  const holder = { __cb: onProgress };
  const statusText = {
    'loading tesseract core': 'Loading scanner…',
    'initializing tesseract': 'Starting scanner…',
    'loading language traineddata': 'Loading language pack…',
    'initializing api': 'Preparing OCR…',
    'recognizing text': 'Reading text…',
  };
  ocr = await window.Tesseract.createWorker(lang, 1, {
    workerPath: abs('tesseract/worker.min.js'), corePath: abs('tesseract'), langPath: abs('tesseract/lang'), gzip: true,
    logger: (m) => { if (ocr && ocr.__cb && statusText[m.status]) ocr.__cb(m.progress || 0, statusText[m.status]); }, workerBlobURL: false,
  });
  ocr.__cb = onProgress; ocrLang = lang; return ocr;
}

/** Grayscale + smooth percentile contrast stretch (keeps thin digits and Devanagari matras sharp). */
export function preprocess(canvas) {
  const ctx = canvas.getContext('2d'), img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
  const hist = new Uint32Array(256);
  const pxCount = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = d[i + 1] = d[i + 2] = g;
    hist[g]++;
  }
  let acc = 0, lo = 0, hi = 255;
  const loT = pxCount * 0.01, hiT = pxCount * 0.99;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= loT) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= pxCount - hiT) { hi = i; break; } }
  const span = Math.max(20, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, Math.round(((d[i] - lo) / span) * 255)));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0); return canvas;
}
async function fileToCanvas(file, maxW = 2200) {
  const bmp = await createImageBitmap(file);
  // Use integer upscaling for small screenshots (e.g. 447px -> 4x, 660px -> 3x) to avoid fractional blur on thin digits.
  let s = 1;
  if (bmp.width < 1400) s = Math.max(2, Math.min(4, Math.floor(2000 / bmp.width)));
  s = Math.min(s, maxW / bmp.width);
  if (bmp.height * s > 5000) s = 5000 / bmp.height;
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height); return c;
}
async function ocrCanvas(canvas, opts) {
  const w = await getOcr(opts.lang || 'eng', opts.onProgress);
  const r = await w.recognize(canvas); return r.data.text;
}

/** PDF -> {text, usedOcr, previewCanvas} */
async function pdfToText(buf, opts) {
  const lib = await getPdfjs();
  const doc = await lib.getDocument({ data: buf.slice(0) }).promise;
  let text = ''; const pages = Math.min(doc.numPages, 6);
  for (let p = 1; p <= pages; p++) {
    const page = await doc.getPage(p), tc = await page.getTextContent();
    const rows = new Map();
    for (const it of tc.items) { if (!it.str.trim()) continue; const y = Math.round(it.transform[5] / 3); (rows.get(y) || rows.set(y, []).get(y)).push(it); }
    text += [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, its]) => its.sort((a, b) => a.transform[4] - b.transform[4]).map((i) => i.str).join(' ')).join('\n') + '\n';
  }
  const page1 = await doc.getPage(1), vp = page1.getViewport({ scale: 1.6 });
  const canvas = document.createElement('canvas'); canvas.width = vp.width; canvas.height = vp.height;
  await page1.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  let usedOcr = false;
  if (text.replace(/\s/g, '').length < 40) { // scanned PDF: no text layer
    usedOcr = true; text = '';
    for (let p = 1; p <= pages; p++) {
      const pg = await doc.getPage(p), v = pg.getViewport({ scale: 2.2 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
      await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; text += (await ocrCanvas(preprocess(c), opts)) + '\n';
    }
  }
  return { text, usedOcr, preview: canvas };
}

export function classify(text, name = '') {
  if (/\b(kwh|kvah|consumer\s*(no|number)|billing\s*period|power\s*factor|electricity|msedcl|mahadiscom|mahavitaran|bescom|tangedco|tnpdcl|tneb|tpddl|bses|uppcl|pvvnl|dvvnl|mvvnl|puvvnl|pspcl|guvnl|dgvcl|mgvcl|pgvcl|ugvcl|wbsedcl|cesc|27160000|mreg\s+\d{8,12})\b/i.test(text)) return 'electricity';
  if (/वीज|देयक|महावितरण|युनिट|रिडिंग|ग्राहक\s*(?:क्रमांक|क्र)|बिजली|उपभोक्ता/i.test(text)) return 'electricity';
  if (/\b(diesel|hsd|petrol|lpg|png|furnace\s*oil|litre|ltr|scm|fuel)\b/i.test(text)) return 'fuel';
  if (/electric|bill|mseb|msedcl|bescom|tangedco|power/i.test(name)) return 'electricity';
  return 'unknown';
}

/**
 * Process one File. Returns {name, size, sha256, kind: 'electricity'|'fuel'|'ledger'|'unknown', text, parsed, confidence, previewCanvas?, previewUrl?, usedOcr, rows?, headers?, columns?}
 */
export async function processFile(file, opts = {}) {
  const buf = await file.arrayBuffer(), hash = await sha256(buf), ext = (file.name.split('.').pop() || '').toLowerCase();
  const out = { name: file.name, size: file.size, mime: file.type, sha256: hash, usedOcr: false, flags: [] };
  if (['csv', 'tsv', 'txt'].includes(ext) && !/bill|invoice/i.test(file.name) && (ext !== 'txt')) {
    const { Papa } = await loadCsvLibs(); const r = Papa.parse(new TextDecoder().decode(buf), { skipEmptyLines: true });
    return ledgerResult(out, r.data);
  }
  if (['xlsx', 'xls'].includes(ext)) {
    const { XLSX } = await loadCsvLibs(); const wb = XLSX.read(buf, { type: 'array', cellDates: false });
    const sheet = wb.Sheets[wb.SheetNames[0]]; const data = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', dateNF: 'yyyy-mm-dd' });
    return ledgerResult(out, data.filter((r) => r.some((c) => String(c).trim() !== '')));
  }
  let text = '';
  if (ext === 'pdf' || file.type === 'application/pdf') {
    const r = await pdfToText(buf, opts); text = r.text; out.usedOcr = r.usedOcr; out.previewCanvas = r.preview;
  } else if (file.type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(ext)) {
    const c = await fileToCanvas(file); out.previewCanvas = c.cloneNode ? (() => { const p = document.createElement('canvas'); p.width = c.width; p.height = c.height; p.getContext('2d').drawImage(c, 0, 0); return p; })() : c;
    const pre = preprocess(c);
    text = await ocrCanvas(pre, opts); out.usedOcr = true;
    // Hybrid fallback: when Hindi/Marathi OCR misses numeric fields like kWh (Devanagari script can confuse table digits),
    // run an English-only digit pass on the same preprocessed image and fill only missing fields.
    if ((opts.lang || 'eng') !== 'eng' && classify(text, file.name) === 'electricity') {
      const p0 = parseElectricity(text);
      if (p0.fields.kwh == null || p0.fields.amount == null || p0.fields.consumerNo == null) {
        const engText = await ocrCanvas(pre, { ...opts, lang: 'eng' });
        const pe = parseElectricity(engText);
        if (pe.fields.kwh != null || pe.fields.amount != null || pe.fields.consumerNo != null) {
          out.__engParsed = pe;
          out.textAlt = engText;
        }
      }
    }
  } else if (ext === 'txt') { text = new TextDecoder().decode(buf); }
  else { out.kind = 'unknown'; out.text = ''; out.flags.push('unsupported_file'); return out; }
  out.text = text; out.kind = classify(text, file.name);
  if (out.kind === 'electricity') {
    out.parsed = parseElectricity(text);
    if (out.__engParsed) {
      const ep = out.__engParsed;
      for (const k of ['kwh', 'kvah', 'pf', 'amount', 'consumerNo', 'meter', 'periodStart', 'periodEnd', 'contractDemandKva', 'maxDemandKva']) {
        if (out.parsed.fields[k] == null && ep.fields[k] != null) {
          out.parsed.fields[k] = ep.fields[k];
          out.parsed.confidence[k] = ep.confidence[k];
        }
      }
      if (out.parsed.fields.kwh != null) out.parsed.flags = out.parsed.flags.filter((f) => f !== 'no_energy' && f !== 'only_kvah');
      if (out.parsed.fields.periodStart != null) out.parsed.flags = out.parsed.flags.filter((f) => f !== 'no_period');
      delete out.__engParsed;
    }
    out.confidence = overallConfidence(out.parsed);
  }
  else if (out.kind === 'fuel') { out.parsed = parseFuel(text); out.confidence = overallFuelConfidence(out.parsed); }
  else { out.flags.push('unrecognised'); out.confidence = 0; }
  if (out.usedOcr) out.confidence = Math.min(out.confidence || 0, 0.9);
  return out;
}
function ledgerResult(out, data) {
  out.kind = 'ledger'; const headerIdx = Math.max(0, data.findIndex((r) => detectColumns(r.map(String)).missing.length <= 4));
  out.headers = data[headerIdx].map(String); out.rows = data.slice(headerIdx + 1); out.columns = detectColumns(out.headers); out.confidence = 1 - out.columns.missing.length / 7;
  return out;
}
