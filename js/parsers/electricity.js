// Rule-based electricity bill parser (no AI). Pure: text in -> fields out.
import { toISODate } from '../core/csv.js';

const NUM = '([0-9][0-9,]*(?:\\.[0-9]+)?)';
const num = (s) => { const n = parseFloat(String(s).replace(/,/g, '')); return Number.isFinite(n) ? n : null; };

/** Fix common OCR noise and Devanagari digits before parsing. */
export function normalizeText(t) {
  return String(t || '')
    .replace(/[\u0966-\u096F]/g, (c) => String(c.charCodeAt(0) - 0x0966))
    .replace(/\r/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/(\d{1,2})\s*-\s*([A-Za-z]{3,9})\s*-\s*(\d{2,4})/g, '$1-$2-$3')
    .replace(/(?<=\d)[Oo](?=[\d,.])/g, '0').replace(/(?<=[\d,.])[Oo](?=\d)/g, '0')
    .replace(/(?<=\d)[lI](?=\d)/g, '1')
    .replace(/k\s*V\s*A\s*h/gi, 'kVAh').replace(/k\s*W\s*h/gi, 'kWh')
    .replace(/Rs\.?|INR|₹/g, '₹ ');
}

// Pluggable DISCOM parsers: detect + extra label patterns tried BEFORE the generic ones.
export const DISCOMS = [
  {
    id: 'msedcl', name: 'MSEDCL', state: 'Maharashtra',
    detect: /maharashtra state electricity|msedcl|mahavitaran|mahadiscom|महावितरण/i,
    consumer: [/consumer\s*(?:no|number)\.?\s*[:\-]?\s*(\d{9,12})/i, /ग्राहक\s*(?:क्रमांक|क्र)\.?\s*[:\-]?\s*(\d{9,12})/i, /\bMREG\s+(\d{9,12})\b/i],
    kwh: [/billed\s+units?\s*\(?kwh\)?\s*[:=\-]?\s*NUM/i, /(?:एकूण\s*)?युनिट[^\d\n]{0,12}NUM/i],
  },
  { id: 'bescom', name: 'BESCOM', state: 'Karnataka', detect: /bangalore electricity|bescom/i, consumer: [/\bRR\s*(?:no|number)\.?\s*[:\-]?\s*([A-Z0-9]{5,14})/i, /account\s*id\s*[:\-]?\s*(\d{8,12})/i], kwh: [/consumption\s*\(?kwh\)?\s*[:=\-]?\s*NUM/i] },
  { id: 'tangedco', name: 'TANGEDCO / TNPDCL', state: 'Tamil Nadu', detect: /tamil\s*nadu\s*(?:generation|power)|tangedco|tnpdcl|tneb/i, consumer: [/service\s*(?:connection\s*)?(?:no|number)\.?\s*[:\-]?\s*([0-9\-/ ]{8,18})/i], kwh: [/units\s*consumed\s*\(?kwh\)?\s*[:=\-]?\s*NUM/i] },
  { id: 'tpddl', name: 'TPDDL / BSES', state: 'Delhi', detect: /tata\s*power\s*delhi|tpddl|bses\s*(?:rajdhani|yamuna)/i, consumer: [/\bCA\s*(?:no|number)\.?\s*[:\-]?\s*(\d{8,12})/i] },
  { id: 'uppcl', name: 'UPPCL', state: 'Uttar Pradesh', detect: /uttar\s*pradesh\s*power|uppcl|pvvnl|dvvnl|mvvnl|puvvnl/i, consumer: [/account\s*(?:no|number)\.?\s*[:\-]?\s*(\d{8,14})/i] },
  { id: 'pspcl', name: 'PSPCL', state: 'Punjab', detect: /punjab\s*state\s*power|pspcl/i, consumer: [/account\s*(?:no|number)\.?\s*[:\-]?\s*([A-Z0-9]{8,14})/i] },
  { id: 'guvnl', name: 'GUVNL group (DGVCL/MGVCL/PGVCL/UGVCL)', state: 'Gujarat', detect: /guvnl|dgvcl|mgvcl|pgvcl|ugvcl|gujarat\s*urja/i, consumer: [/consumer\s*(?:no|number)\.?\s*[:\-]?\s*([A-Z0-9]{6,14})/i] },
];

const GENERIC = {
  consumer: [/consumer\s*(?:no|number|id)\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{5,17})/i, /(?:service|account|CA|RR)\s*(?:no|number)\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{5,17})/i],
  meter: [/meter\s*(?:no|number|sl\.?\s*no)\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{3,17})/i, /मीटर\s*(?:क्रमांक|क्र)\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{5,17})/i],
  kvah: [/(?:billed|consumption|units?|energy|apparent)[^\n\d]{0,30}\(?kvah\)?\s*[:=\-]?\s*NUM/i, /kvah[^\n\d]{0,25}NUM/i],
  kwh: [/(?:active\s*energy|billed\s*units?|units?\s*consumed|energy\s*consumption|consumption|import)[^\n\dk]{0,20}\(?kwh\)?\s*[:=\-]?\s*NUM/i, /(?:active\s*energy)[^\n\d]{0,25}NUM\s*kwh/i, /\bkwh\b(?!\s*h)[^\n\d]{0,25}NUM/i, /NUM\s*kwh\b/i],
  pf: [/(?:average\s*)?power\s*factor[^\d\n]{0,25}(1(?:\.0+)?|0?\.\d{1,3})/i, /\bP\.?F\.?\s*[:=\-]?\s*(1(?:\.0+)?|0?\.\d{1,3})/i],
  maxDemand: [/(?:max(?:imum)?\s*demand|recorded\s*(?:max\s*)?demand|billing\s*demand|actual\s*md|\bMD\b)[^\d\n]{0,25}NUM\s*(?:kva)?/i],
  contractDemand: [/contract(?:ed)?\s*(?:demand|load)[^\d\n]{0,25}NUM/i, /sanctioned\s*(?:demand|load)[^\d\n]{0,25}NUM/i, /मंज[ुू]र\s*भार[^\d\n]{0,15}NUM/i],
  amount: [/(?:total\s*(?:bill\s*)?amount(?:\s*payable)?|net\s*(?:amount\s*)?payable|amount\s*payable|total\s*payable|current\s*bill\s*amount)[^\d\n]{0,25}NUM/i, /(?:दे[यप]क\s*रक्कम|पूर्णांक\s*दे[यप]क)[^\d\n]{0,20}NUM/i, /\bPay\s+(?:₹|R[se]\.?)\s*NUM/i],
  energyCharges: [/energy\s*charges?[^\d\n]{0,25}NUM/i],
  demandCharges: [/(?:demand|fixed)\s*charges?[^\d\n]{0,25}NUM/i],
  pfPenalty: [/(?:power\s*factor|P\.?F\.?)\s*(?:penalty|surcharge)[^\d\n]{0,25}NUM/i, /(?:low|poor)\s*PF\s*(?:penalty|charges?)[^\d\n]{0,25}NUM/i],
  pfIncentive: [/(?:power\s*factor|P\.?F\.?)\s*(?:incentive|rebate)[^\d\n]{0,25}NUM/i],
  todPeakUnits: [/(?:peak|ToD\s*peak|evening\s*peak)[^\n\d]{0,30}\(?kwh\)?[^\d\n]{0,12}NUM/i, /(?:peak\s*hours?)[^\n\d]{0,25}units?[^\d\n]{0,12}NUM/i],
  dgUnits: [/(?:DG|D\.G\.|generator)[^\n\d]{0,30}units?[^\d\n]{0,12}NUM/i],
};
const withNum = (r) => new RegExp(r.source.replace(/NUM/g, NUM), r.flags);

function firstMatch(text, pats) {
  for (const p of pats) { const m = withNum(p).exec(text); if (m) return m[1]; }
  return null;
}
const MON = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const DATE = `(\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[ -]${MON}[ -,]*\\d{2,4})`;

export function extractPeriod(text) {
  const pats = [
    new RegExp(`(?:billing|bill)\\s*(?:period|cycle)[^\\d\\n]{0,15}${DATE}\\s*(?:to|-|–|till|upto)\\s*${DATE}`, 'i'),
    new RegExp(`from\\s*(?:date)?\\s*[:\\-]?\\s*${DATE}\\s*to\\s*(?:date)?\\s*[:\\-]?\\s*${DATE}`, 'i'),
    new RegExp(`${DATE}\\s*(?:to|–)\\s*${DATE}`, 'i'),
  ];
  for (const p of pats) {
    const m = p.exec(text);
    if (m) { const a = toISODate(m[1]), b = toISODate(m[2]); if (a && b && a <= b) return { start: a, end: b }; }
  }
  // Marathi MSEDCL reading-date fallback: मागील रिडिंग दिनांक (start) -> चालू/चालु रिडिंग दिनांक (end)
  const prevM = new RegExp(`(?:मागील|prev(?:ious)?)\\s*(?:रिडिंग|रिढिंग|रीडिंग|reading)\\s*(?:दिनांक|date)?[^\\d\\n]{0,12}${DATE}`, 'i').exec(text);
  const currM = new RegExp(`(?:चालू|चालु|curr(?:ent)?)\\s*(?:रिडिंग|रिढिंग|रीडिंग|reading)\\s*(?:दिनांक|date)?[^\\d\\n]{0,12}${DATE}`, 'i').exec(text);
  if (prevM && currM) {
    const a = toISODate(prevM[1]), b = toISODate(currM[1]);
    if (a && b && a <= b) return { start: a, end: b };
  }
  // Single billing month fallback (e.g. "JUN-2022" in MSEDCL bill header)
  const MONS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const bm = new RegExp(`(?:bill\\s*month|माहे|पुरवठा\\s*देयक)[^A-Za-z\\d\\n]{0,12}(${MON})[\\s\\-]*(\\d{4})`, 'i').exec(text)
    || new RegExp(`\\b(${MON})-(20\\d{2})\\b`, 'i').exec(text.slice(0, 450));
  if (bm) {
    const m = MONS[bm[1].slice(0, 3).toLowerCase()], y = Number(bm[2]);
    if (m >= 1 && m <= 12 && y >= 2000 && y <= 2100) {
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const mm = String(m).padStart(2, '0');
      return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(last).padStart(2, '0')}` };
    }
  }
  return null;
}

export function detectDiscom(text) { return DISCOMS.find((d) => d.detect.test(text)) || null; }

/**
 * Parse an electricity bill. Returns {discom, fields, confidence, flags}.
 * confidence: 1 = labelled match, 0.6 = derived / weak.
 */
export function parseElectricity(rawText) {
  const text = normalizeText(rawText);
  const d = detectDiscom(text);
  const fields = {}, confidence = {}, flags = [];
  const get = (key, extra) => {
    const v = firstMatch(text, [...(extra || []), ...(GENERIC[key] || [])]);
    return v;
  };
  const setNum = (key, extra) => { const v = get(key, extra); const n = v == null ? null : num(v); if (n != null) { fields[key] = n; confidence[key] = 1; } };
  fields.discom = d ? d.id : 'generic'; fields.state = d ? d.state : null;
  const cn = get('consumer', d ? d.consumer : []); if (cn) { fields.consumerNo = cn.replace(/\s+/g, '').trim(); confidence.consumerNo = 1; }
  const mt = get('meter'); if (mt) { fields.meter = mt; confidence.meter = 1; }
  const per = extractPeriod(text); if (per) { fields.periodStart = per.start; fields.periodEnd = per.end; confidence.periodStart = confidence.periodEnd = 1; }
  setNum('kwh', d && d.kwh); setNum('kvah');
  // kWh must come from a kWh line; if the kWh regex accidentally grabbed the kVAh value, drop it.
  if (fields.kwh != null && fields.kvah != null && fields.kwh === fields.kvah && !/active|kwh\s*[:=]/i.test(text)) { delete fields.kwh; delete confidence.kwh; }
  let pf = get('pf'); if (pf != null) { pf = parseFloat(pf); if (pf > 1) pf = pf / 100; if (pf > 0 && pf <= 1) { fields.pf = pf; confidence.pf = 1; } }
  for (const k of ['maxDemand', 'contractDemand', 'amount', 'energyCharges', 'demandCharges', 'pfPenalty', 'pfIncentive', 'todPeakUnits', 'dgUnits']) setNum(k);
  if ('maxDemand' in fields) { fields.maxDemandKva = fields.maxDemand; confidence.maxDemandKva = confidence.maxDemand; delete fields.maxDemand; delete confidence.maxDemand; }
  if ('contractDemand' in fields) { fields.contractDemandKva = fields.contractDemand; confidence.contractDemandKva = confidence.contractDemand; delete fields.contractDemand; delete confidence.contractDemand; }

  // MSEDCL reading-row self-check: "<curr> <prev> [mf/ocr] <units> <adj> <total>" where (curr - prev) == units & units + adj == total
  if (fields.kwh == null && d && d.id === 'msedcl') {
    for (const line of text.split('\n')) {
      const m = /\b(\d{2,7})\s+(\d{2,7})\s+[^\n]{0,16}?(\d{1,6})\s+(\d{1,5})\s+(\d{1,6})\b/.exec(line);
      if (m) {
        const curr = +m[1], prev = +m[2], units = +m[3], adj = +m[4], tot = +m[5];
        if (curr > prev && units > 0 && (curr - prev) === units && (units + adj) === tot) {
          fields.kwh = tot; confidence.kwh = 0.85; break;
        }
      }
      // Second strict self-check: middle unit box smudged by table border, e.g. "2510 2459 ... 0 51" where curr - prev == tot
      const m2 = /\b(\d{3,7})\s+(\d{3,7})\s+[^\n]{0,20}\b0\s+(\d{1,6})\b/.exec(line);
      if (m2) {
        const curr = +m2[1], prev = +m2[2], tot = +m2[3];
        if (curr > prev && tot > 0 && (curr - prev) === tot) {
          fields.kwh = tot; confidence.kwh = 0.75; break;
        }
      }
    }
  }

  // INDIA BILL RULE: carbon uses kWh only.
  if (fields.kwh == null) {
    if (fields.kvah != null) {
      if (fields.pf != null) { fields.kwh = Math.round(fields.kvah * fields.pf * 100) / 100; fields.kwhDerived = true; confidence.kwh = 0.6; flags.push('kwh_derived'); }
      else flags.push('only_kvah');
    } else flags.push('no_energy');
  }
  if (fields.pf != null && fields.pf < 0.95) flags.push('low_pf');
  if (!per) flags.push('no_period');
  if (fields.kwh != null && fields.kvah != null && fields.kwh > fields.kvah * 1.001) flags.push('kwh_gt_kvah');
  return { discom: d ? d.id : 'generic', discomName: d ? d.name : 'Generic', fields, confidence, flags };
}

/** Overall confidence 0..1 for a parse. */
export function overallConfidence(p) {
  const need = ['periodStart', 'kwh', 'consumerNo', 'amount'];
  const got = need.filter((k) => p.fields[k] != null).length;
  let c = got / need.length;
  if (p.fields.kwhDerived) c -= 0.15;
  return Math.max(0, Math.min(1, c));
}
