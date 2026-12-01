// Splitwiser — shared group-trip expenses. Plain JavaScript, no build step.
import { firebaseConfig } from './config.js';
import { COUNTRIES, AIRPORT_UTC } from './data.js';

/* ================= constants & helpers ================= */
const CATS = {
  flight: { l: 'Flight', g: 'travel', c: '#2f6fde' }, transport: { l: 'Transport', g: 'travel', c: '#7653d6' },
  stay: { l: 'Hotel', g: 'stays', c: '#0e8a78' }, food: { l: 'Food', g: 'spend', c: '#e2412b' },
  activity: { l: 'Activity', g: 'spend', c: '#c97f00' }, shopping: { l: 'Shopping', g: 'spend', c: '#c23d8a' },
  other: { l: 'Other', g: 'spend', c: '#6b7280' }
};
const DETAILS = {
  flight: [['airline', 'Airline'], ['flightNo', 'Flight no.'], ['from', 'From (airport code)'], ['fromTerminal', 'Departure terminal'], ['to', 'To (airport code)'], ['toTerminal', 'Arrival terminal'],
    ['depart', 'Departs (local time)', 'datetime-local'], ['arrive', 'Arrives (local time)', 'datetime-local'], ['gate', 'Gate'], ['ref', 'Booking / reservation no.'], ['pnr', 'Airline booking code (PNR)'], ['seats', 'Seats'], ['fromName', 'From airport name'], ['toName', 'To airport name']],
  transport: [['from', 'From'], ['to', 'To'], ['depart', 'Departs', 'datetime-local'], ['ref', 'Booking ref']],
  activity: [['depart', 'Date and time', 'datetime-local'], ['place', 'Place or address'], ['ref', 'Booking ref']],
  stay: [['checkIn', 'Check-in date', 'date'], ['checkInTime', 'Check-in time', 'time'], ['checkOut', 'Check-out date', 'date'], ['checkOutTime', 'Check-out time', 'time'], ['address', 'Address'], ['ref', 'Reservation no.'], ['room', 'Room type'], ['phone', 'Hotel phone']]
};
const KEEP_FILES_DAYS = 365; // photos and PDFs are deleted this many days after the trip's end date
const filesUntilFor = end => isDate(end) ? Date.parse(end + 'T23:59:59+08:00') + KEEP_FILES_DAYS * 864e5 : null;
const filesExpired = t => !!t?.filesUntil && Date.now() > t.filesUntil;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = n => Math.round(n * 100) / 100;
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
};
function dshort(s) { if (!/^\d{4}-\d{2}-\d{2}/.test(s || '')) return ''; const [, m, d] = s.slice(0, 10).split('-'); return +d + ' ' + MON[+m - 1]; }
function dlong(s) { if (!isDate(s)) return 'No date'; const d = new Date(s + 'T00:00:00'); return WD[d.getDay()] + ' ' + dshort(s) + ' ' + s.slice(0, 4); }
function hm(s) { return s && s.length > 10 ? s.slice(11, 16) : ''; }
function drange(a, b) {
  if (!isDate(a)) return ''; if (!isDate(b) || a === b) return dshort(a) + ' ' + a.slice(0, 4);
  const [ya, ma] = a.split('-'), [yb, mb] = b.split('-'); const da = +a.slice(8), db = +b.slice(8);
  if (ya === yb && ma === mb) return da + '–' + db + ' ' + MON[+ma - 1] + ' ' + ya;
  if (ya === yb) return dshort(a) + ' – ' + dshort(b) + ' ' + ya; return dshort(a) + ' ' + ya + ' – ' + dshort(b) + ' ' + yb;
}
function nights(a, b) { if (!isDate(a) || !isDate(b)) return 0; return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }
function fmt(n, cur) {
  if (n == null || n === '' || isNaN(n)) return '—'; cur = (cur || 'SGD').toUpperCase();
  if (cur === 'SGD') return (n < 0 ? '-' : '') + 'S$' + Math.abs(n).toLocaleString('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  try { return new Intl.NumberFormat('en-SG', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' }).format(n); } catch (e) { return cur + ' ' + Number(n).toFixed(2); }
}
const num = v => { if (v == null || v === '') return null; const n = Number(String(v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : null; };
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); }
const httpsOnly = u => /^https:\/\//.test(u) ? u : '#';
// No links anywhere in Splitwiser: web addresses are removed from anything typed, pasted or read from a screenshot,
// and every piece of text is shown as plain text (never clickable).
const LINK_RE = /(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S*|(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S*/gi; // same test as the database rules
const hasLink = v => typeof v === 'string' && new RegExp(LINK_RE.source, 'i').test(v);
const stripLinks = v => String(v).replace(LINK_RE, '').replace(/[ \t]{2,}/g, ' ').trim();
function cleanLinks(v) {
  if (typeof v === 'string') return hasLink(v) ? stripLinks(v) : v;
  if (Array.isArray(v)) return v.map(cleanLinks);
  if (v && typeof v === 'object' && !(v instanceof Blob)) { const o = {}; for (const k in v) o[k] = cleanLinks(v[k]); return o; }
  return v;
}
// Every save goes through here, so links can't be stored even if they slip past the input check.
function guardStore(st) {
  const w = (fn, idx) => fn && ((...a) => { for (const i of idx) a[i] = cleanLinks(a[i]); return fn.apply(st, a); });
  // every entry records who logged it (their sign-in id), which the database rules use to lock it to them
  const stamp = fn => fn && ((t, id, d) => fn(t, id, { ...d, byUid: d?.byUid || st.uid }));
  return Object.assign({}, st, { setItem: w(stamp(st.setItem), [2]), updItem: w(st.updItem, [2]), createTrip: w(st.createTrip, [1, 3]), updTrip: w(st.updTrip, [1]), setInfo: w(st.setInfo, [1]), requestJoin: w(st.requestJoin, [1]) });
}
// Seat and check-in ticks are personal: kept on each person's own phone.
const myFl = id => (ls.get('tt-fl-' + S.tripId, {}) || {})[id] || {};
function setMyFl(id, p) { const all = ls.get('tt-fl-' + S.tripId, {}) || {}; all[id] = { ...(all[id] || {}), ...p }; ls.set('tt-fl-' + S.tripId, all); }
// Each entry can only be changed or deleted by the person who logged it, or by the trip creator.
// Flights (and the trip's dates and head count) can only be set or changed by the trip creator.
const canEditItem = it => isOwner() || (it?.cat !== 'flight' && !!it?.byUid && it.byUid === S.uid);
const loggedBy = it => members().find(m => m.uid && m.uid === it?.byUid)?.name || (it?.by ? nameOf(it.by) : 'someone');
const lockNote = it => `<p class="small muted" style="margin:0">Added by ${esc(loggedBy(it))}. Only they or the trip creator can change it.</p>`;
function newPassword() { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; const r = crypto.getRandomValues(new Uint8Array(8)); return [...r].map(x => a[x % a.length]).join(''); }

/* ================= state ================= */
const S = {
  store: null, uid: null, ready: false, view: 'home',
  trips: ls.get('tt-trips2', []), tripId: null, trip: null, items: [], itemsLoaded: false, requests: [],
  tab: ls.get('tt-tab', 'overview'), showSGD: true,
  wiping: {}, edit: null, back: null, stmt: { who: '', cat: '', q: '', newest: true }, unsub: [], reqSubs: {}, imgCache: {}, wiz: null, pw: null
};
const members = () => S.trip?.members || [];
const active = () => members().filter(m => !m.left);
const nameOf = id => members().find(m => m.id === id)?.name || 'Someone';
const myId = () => members().find(m => m.uid && m.uid === S.uid)?.id || '';
const isOwner = () => !!S.trip && S.trip.owner === S.uid;
const curList = () => Object.keys(S.trip?.rates || {});
function perSGD(cur, ov) { if (!cur || cur === 'SGD') return 1; const r = Number(ov) || Number(S.trip?.rates?.[cur]); return r > 0 ? r : null; }
function toSGD(amt, cur, ov) { const r = perSGD(cur, ov); return r && amt != null ? amt / r : null; }
function defDate() { return today(); }
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const expenses = () => S.items.filter(i => i.cat !== 'payment');
const itemDate = i => i.date || i.details?.checkIn || (i.details?.depart || '').slice(0, 10) || '';
function saveTrips() { ls.set('tt-trips2', S.trips); }
function upsertTrip(e) { const i = S.trips.findIndex(x => x.id === e.id); if (i < 0) S.trips.push(e); else S.trips[i] = { ...S.trips[i], ...e }; saveTrips(); }

/* ================= money maths ================= */
function shares(it, sgd) {
  const ids = members().map(m => m.id); const sp = it.split || { mode: 'equal' }; const out = {};
  if (sp.mode === 'custom') {
    const c = sp.custom || {}; let sum = 0; for (const id of ids) sum += Number(c[id]) || 0; if (sum <= 0) return out;
    for (const id of ids) { const v = Number(c[id]) || 0; if (v) out[id] = sgd * v / sum; } return out;
  }
  const who = (sp.ids && sp.ids.length ? sp.ids : active().map(m => m.id)).filter(id => ids.includes(id)); if (!who.length) return out;
  for (const id of who) out[id] = sgd / who.length; return out;
}
function ledger() {
  const b = {}; for (const m of members()) b[m.id] = { paid: 0, share: 0, net: 0 };
  let missing = 0, total = 0; const cats = {}, byCur = {};
  for (const it of S.items) {
    if (it.cat === 'payment') { const a = Number(it.amount) || 0; if (b[it.from]) b[it.from].net += a; if (b[it.to]) b[it.to].net -= a; continue; }
    const amt = Number(it.amount); if (!(amt > 0)) continue;
    byCur[it.cur || 'SGD'] = (byCur[it.cur || 'SGD'] || 0) + amt;
    const sgd = toSGD(amt, it.cur, it.rate); if (sgd == null) { missing++; continue; }
    total += sgd; cats[it.cat] = (cats[it.cat] || 0) + sgd;
    if (it.split?.mode === 'none' || !b[it.paidBy]) continue;
    b[it.paidBy].paid += sgd; b[it.paidBy].net += sgd;
    const sh = shares(it, sgd); for (const id in sh) if (b[id]) { b[id].share += sh[id]; b[id].net -= sh[id]; }
  }
  return { b, missing, total, cats, byCur };
}
export function settle(b) {
  const ids = Object.keys(b); const c = {}; let sum = 0;
  for (const id of ids) { c[id] = Math.round(b[id].net * 100); sum += c[id]; }
  if (sum && ids.length) { const big = ids.reduce((x, y) => Math.abs(c[y]) > Math.abs(c[x]) ? y : x); c[big] -= sum; }
  const cr = [], dr = []; for (const id of ids) { if (c[id] > 0) cr.push([id, c[id]]); else if (c[id] < 0) dr.push([id, -c[id]]); }
  cr.sort((x, y) => y[1] - x[1]); dr.sort((x, y) => y[1] - x[1]); const out = []; let i = 0, j = 0;
  while (i < dr.length && j < cr.length) {
    const a = Math.min(dr[i][1], cr[j][1]); if (a > 0) out.push({ from: dr[i][0], to: cr[j][0], amount: a / 100 });
    dr[i][1] -= a; cr[j][1] -= a; if (!dr[i][1]) i++; if (!cr[j][1]) j++;
  }
  return out;
}

/* ================= reading photos on the phone (free) ================= */
const normText = raw => String(raw || '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .replace(/[，]/g, ',').replace(/[．]/g, '.').replace(/[￥]/g, '¥').replace(/[：]/g, ':')
  .replace(/\\(?=\s?\d)/g, '¥') // the photo reader often reads ¥ as a backslash
  .replace(/\b\d\d(\d\d)(?=\s*年)/g, (m, yy) => +m >= 2000 && +m <= 2100 ? m : '20' + yy); // a misread year like 9626年
export function parseReceipt(raw, fallbackCur) {
  const t = normText(raw); const lines = t.split(/\n+/).map(l => l.trim()).filter(Boolean);
  let cur = '';
  if (/[¥円]/.test(t)) cur = /元|RMB|CNY/.test(t) ? 'CNY' : 'JPY'; else if (/[₩원]|KRW/.test(t)) cur = 'KRW'; else if (/S\$|SGD/.test(t)) cur = 'SGD';
  else if (/NT\$|TWD/.test(t)) cur = 'TWD'; else if (/HK\$|HKD/.test(t)) cur = 'HKD'; else if (/฿|THB|บาท/.test(t)) cur = 'THB'; else if (/\bRM\b|MYR/.test(t)) cur = 'MYR';
  // no currency printed: prices with cents (12.50) can't be yen or won, so use Singapore dollars
  if (!cur) cur = (t.match(/\b\d{1,5}\.\d{2}\b/g) || []).length >= 2 && ['JPY', 'KRW', 'TWD', 'VND', 'IDR'].includes(fallbackCur) ? 'SGD' : (fallbackCur || 'SGD');
  const zeroDec = ['JPY', 'KRW', 'TWD', 'VND', 'IDR'].includes(cur);
  const amountsIn = l => {
    if (/(tel|phone|fax|電話|전화|〒|no\.|#|card|カード|카드번호|reg|invoice|receipt\s*no|伝票|번호)/i.test(l) && !/(total|合計|합계|금액)/i.test(l)) return [];
    const out = []; const re = /(?:^|[^\d:\/\-])((?:\d{1,3}(?:[,.]\d{3})+|\d+)(?:\.\d{1,2})?)(?![\d:\/\-%])/g; let m;
    while ((m = re.exec(l))) {
      let s = m[1]; if (zeroDec) s = s.replace(/[,.](?=\d{3}(\D|$))/g, ''); else s = s.replace(/,(?=\d{3})/g, '');
      const v = Number(s); if (isFinite(v) && v > 0 && v < 1e9) out.push(v);
    }
    return out;
  };
  const strong = /(grand\s*total|total|amount\s*due|balance\s*due|合\s*計|お会計|ご請求|総\s*計|税込|お支払|합\s*계|총\s*액|결제\s*금액|받을\s*금액|청구\s*금액|总\s*计|合\s*计|實\s*收|实\s*收|应\s*付)/i;
  const weak = /(sub\s*total|小\s*計|小\s*计|お預|預り|お釣|釣銭|change|cash|tendered|현금|거스름|받은|找零)/i;
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; if (!strong.test(l) || (weak.test(l) && !/(grand|合計|합계)/i.test(l))) continue;
    let a = amountsIn(l); if (!a.length && lines[i + 1]) a = amountsIn(lines[i + 1]);
    if (a.length) { const v = Math.max(...a); if (best == null || v >= best) best = v; }
  }
  if (best == null) {
    const all = []; for (const l of lines) { if (weak.test(l)) continue; for (const v of amountsIn(l)) if (!(v >= 1900 && v <= 2100 && Number.isInteger(v))) all.push(v); }
    if (all.length) best = Math.max(...all);
  }
  const date = findDates(t)[0] || null;
  const time = (t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/) || []).slice(1, 3);
  const title = (lines.find(l => /[A-Za-z\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]{2,}/.test(l) && !strong.test(l) && !/(receipt|領収|영수증|tel|date|日付)/i.test(l)) || '').slice(0, 60);
  // the things bought: lines with a name and a price, leaving out totals, tax, payment and change
  const items = []; const stop = lines.findIndex(l => strong.test(l) || /sub\s*total|小\s*計|小\s*计|합\s*계/i.test(l));
  for (const l of stop >= 0 ? lines.slice(0, stop) : lines) { // items come before the subtotal/total
    if (/\b\d{1,2}:\d{2}\b|\d{1,4}[\/.\-年]\d{1,2}[\/.\-月]\d{1,4}/.test(l)) continue; // date/time lines
    if (strong.test(l) || weak.test(l) || /(tax|gst|vat|svc|service|tel|phone|visa|master|amex|card|subtotal|rounding|消費税|税|対象|부가세|봉사료|카드|找零)/i.test(l)) continue;
    const m = l.match(/^(.*?[A-Za-z\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af].*?)\s+[¥$₩]?\s*((?:\d{1,3}(?:[,.]\d{3})+|\d+)(?:\.\d{1,2})?)\s*$/);
    if (m && m[1].replace(/[^A-Za-z\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/g, '').length >= 2) items.push(m[1].replace(/\s{2,}/g, ' ').trim() + ' ' + m[2]);
  }
  return { amount: best, cur, date, time: time.length ? pad(+time[0]) + ':' + time[1] : '', title, items: items.slice(0, 15) };
}
const MONRE = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?';
function findDates(t) {
  const out = []; const push = (y, m, d, idx) => { m = +m; d = +d; if (m >= 1 && m <= 12 && d >= 1 && d <= 31) out.push({ v: y + '-' + pad(m) + '-' + pad(d), idx }); };
  let m; let re = /(20\d{2})\s*[\/.\-年]\s*(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/g; while ((m = re.exec(t))) push(m[1], m[2], m[3], m.index);
  re = new RegExp(MONRE + '\\s*(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(20\\d{2})', 'gi'); while ((m = re.exec(t))) push(m[3], MON.indexOf(m[1].slice(0, 3)) + 1, m[2], m.index);
  re = new RegExp('(\\d{1,2})\\s+' + MONRE + ',?\\s*(20\\d{2})', 'gi'); while ((m = re.exec(t))) push(m[3], MON.indexOf(m[2].slice(0, 3).replace(/^./, c => c.toUpperCase())) + 1, m[1], m.index);
  re = /\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](20\d{2})\b/g; while ((m = re.exec(t))) push(m[3], m[2], m[1], m.index);
  return out.sort((a, b) => a.idx - b.idx).map(x => x.v);
}
// Booking screenshots (trip.com, airline apps, emails). The phone reads columns separately,
// so times, airports and flight numbers are collected in order and paired up per date block.
export function parseFlights(raw) {
  const t = normText(raw); const lines = t.split(/\n/).map(l => l.trim());
  const ref = (t.match(/Booking\s*(?:No\.?|number|ref(?:erence)?|ID)\s*[:#]?\s*([A-Z0-9]{5,})/i) || [])[1] || '';
  const pnr = (t.match(/(?:PNR|Airline\s*(?:booking\s*)?(?:ref(?:erence)?|code)|Booking\s*code|Record\s*locator|Confirmation\s*(?:code|number))\s*[:#]?\s*([A-Z0-9]{5,8})\b/i) || [])[1] || '';
  const blocks = []; let cur = null; const hdr = new RegExp('^\\W*' + MONRE + '\\s*(\\d{1,2}),?\\s*(20\\d{2})', 'i');
  for (const l of lines) {
    const h = l.match(hdr); if (h) { cur = { y: +h[3], m: MON.indexOf(h[1].slice(0, 3)) + 1, d: +h[2], lines: [] }; blocks.push(cur); continue; }
    if (!cur) { const d = findDates(l)[0]; if (d && /(depart|flight|date)/i.test(l)) { cur = { y: +d.slice(0, 4), m: +d.slice(5, 7), d: +d.slice(8), lines: [] }; blocks.push(cur); continue; } }
    if (cur) cur.lines.push(l);
  }
  if (!blocks.length) blocks.push({ y: new Date().getFullYear(), m: 0, d: 0, lines });
  const legs = [];
  // Phone text readers often see 8 as B, 0 as O, 5 as S or 1 as I/l inside flight numbers (e.g. "CAB26" for CA826).
  const fixNo = n => n.replace(/[OBSIlZ]/g, c => ({ O: '0', B: '8', S: '5', I: '1', l: '1', Z: '2' }[c]));
  const addDay = v => { const d = new Date(v.slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) + v.slice(10); };
  for (const b of blocks) {
    const times = [], airports = [], flights = []; let dm = b.m, dd = b.d, dy = b.y;
    const mdRe = new RegExp('^' + MONRE + '\\s*(\\d{1,2})$', 'i');
    b.lines.forEach((l, j) => {
      const md = l.match(mdRe); if (md) { const m = MON.indexOf(md[1].slice(0, 3)) + 1; dy = m < b.m ? b.y + 1 : b.y; dm = m; dd = +md[2]; return; }
      const day = dm ? dy + '-' + pad(dm) + '-' + pad(dd) : '';
      const tm = l.match(/(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)(?!\s*[hm]\b)(?:\s|$)/); const tmv = tm && !/\d+h\s*\d*m/.test(l) ? pad(+tm[1]) + ':' + tm[2] : '';
      if (tmv) times.push({ t: tmv, d: day, j });
      const ap = l.match(/(?:^|\s|\d)([A-Z]{3})\s+([A-Z][A-Za-z.'\- ]{2,}?)(?:\s+(T\s?\d+[A-Z]?|Terminal\s*\d+))?\s*[>›]?\s*$/);
      if (ap && !/(Air|Airways|Airlines|class|Economy|Business)\b/.test(ap[2])) airports.push({ code: ap[1], name: ap[2].trim().replace(/\s+Intl\.?$/, ' International').replace(/(\w)lntl\.?$/, '$1 International'), term: (ap[3] || '').replace(/Terminal\s*/i, 'T').replace(/\s/g, ''), t: tmv, d: day, j });
      if (!/(Airbus|Boeing|Embraer|ATR|Bombardier|aircraft)/i.test(l)) {
        const fl = l.match(/([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,3})\s+([A-Z][A-Z0-9]|[0-9][A-Z])\s?([0-9OBSIlZ]{1,4})\b/);
        if (fl && /\d/.test(fl[3]) && /(Air|Airways|Airlines|Aviation|Jet|Scoot|AirAsia|Cathay|Lines|Express|Peach|Jin|Jeju|T'way|ANA|JAL|Pacific)/i.test(fl[1] + ' ' + l))
          flights.push({ airline: fl[1].replace(/^(?:[a-z@&]\s+)/, '').replace(/^Air(?=[A-Z])/, 'Air '), no: fl[2] + fixNo(fl[3]), cabin: (l.match(/(Economy|Premium Economy|Business|First)/i) || [])[1] || '', j });
      }
    });
    // Each flight sits between its departure airport (above) and arrival airport (below). If the text was read
    // column by column instead, fall back to pairing airports and times in order.
    const near = flights.map(f => ({ dep: [...airports].reverse().find(a => a.j < f.j), arr: airports.find(a => a.j > f.j) }));
    const positional = flights.length && near.every(x => x.dep && x.arr && x.dep.t && x.arr.t);
    flights.forEach((f, i) => {
      const dep = positional ? near[i].dep : airports[2 * i], arr = positional ? near[i].arr : airports[2 * i + 1];
      const td = positional ? dep : times[2 * i], ta = positional ? arr : times[2 * i + 1];
      const depart = td && td.d && td.t ? td.d + 'T' + td.t : '';
      let arrive = ta && ta.d && ta.t ? ta.d + 'T' + ta.t : '';
      if (depart && arrive) { const a = utcMs(arrive, arr?.code), d = utcMs(depart, dep?.code); if (a != null && d != null && a <= d) arrive = addDay(arrive); }
      legs.push({
        airline: f.airline, flightNo: f.no, from: dep?.code || '', fromName: dep?.name || '', fromTerminal: dep?.term || '',
        to: arr?.code || '', toName: arr?.name || '', toTerminal: arr?.term || '', depart, arrive, ref, pnr, cabin: f.cabin
      });
    });
  }
  return legs;
}
// Hotel bookings (trip.com, Booking.com, Agoda, hotel emails), usually read from several screenshots joined together.
const CUR_TOKENS = [[/S\$|\bSGD\b/i, 'SGD'], [/\bJPY\b|円/i, 'JPY'], [/\bKRW\b|₩|원/i, 'KRW'], [/\bCNY\b|\bRMB\b|元/i, 'CNY'], [/HK\$|\bHKD\b/i, 'HKD'], [/NT\$|\bTWD\b/i, 'TWD'],
  [/\bMYR\b|\bRM\s?\d/i, 'MYR'], [/\bTHB\b|฿|บาท/i, 'THB'], [/\bVND\b|₫/i, 'VND'], [/\bIDR\b|\bRp\s?\d/i, 'IDR'], [/\bPHP\b|₱/i, 'PHP'], [/\bAUD\b|A\$/i, 'AUD'], [/\bEUR\b|€/i, 'EUR'], [/\bGBP\b|£/i, 'GBP'], [/US\$|\bUSD\b/i, 'USD'], [/[¥￥]/, 'JPY']];
function curIn(l) { for (const [re, c] of CUR_TOKENS) if (re.test(l)) return c; return ''; }
function moneyIn(l, cur) {
  const zero = ['JPY', 'KRW', 'TWD', 'VND', 'IDR'].includes(cur); const out = []; let m;
  const re = /(?:^|[^\d.,])(\d{1,3}(?:[,，]\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d:\/%])/g;
  while ((m = re.exec(l))) { const v = Number(m[1].replace(/[,，]/g, '') + (m[2] && !zero ? '.' + m[2] : '')); if (v > 0 && v < 1e9 && !(Number.isInteger(v) && v >= 1900 && v <= 2100 && !m[2])) out.push(v); }
  return out;
}
export function parseHotel(raw, big = []) {
  const t = normText(raw); const lines = t.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const label = /(booking|reservation|confirm|policy|check|cancel|contact|rules|info|itinerary|thank|your |details|total|price|paid|order|status|night|room|guest|trip\.com|agoda|expedia|airbnb|ご予約|予約|확인|預訂|订单)/i;
  let name = (lines.find(l => /(hotel|inn|resort|hostel|suites|ryokan|residence|lodge|villa|apartment|ホテル|旅館|호텔|리조트|酒店|飯店|饭店)/i.test(l) && l.length < 70 && !label.test(l)) || '').replace(/[>›]\s*$/, '').trim();
  // the hotel name is usually the biggest text on the page
  const nameLike = l => l && l.length >= 3 && l.length < 70 && !label.test(l) && !/\d{3,}|@|[¥$₩]/.test(l) && (l.match(/[A-Za-z\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/g) || []).length >= l.replace(/\s/g, '').length * .7;
  const bigName = big.map(b => normText(b).trim()).find(nameLike);
  if (bigName && (!name || /(hotel|inn|resort|hostel|ryokan|ホテル|旅館|호텔|酒店)/i.test(bigName))) name = bigName.replace(/[>›]\s*$/, '').trim();
  // no "hotel" in the name (e.g. "Maison Glad Jeju"): the first plain name-like line before the check-in details
  if (!name) { const before = t.search(/check[\s-]*in|チェックイン|체크인|入住/i); name = (lines.find(l => (before < 0 || t.indexOf(l) < before) && l.length >= 3 && l.length < 60 && !label.test(l) && !/\d{3,}|@/.test(l) && (l.match(/[A-Za-z\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/g) || []).length >= l.replace(/\s/g, '').length * .7) || '').trim(); }
  // dates: the first date after "check-in", and the first date after "check-out" that is later than check-in
  const ds = findDates(t); let checkIn = '', checkOut = '';
  const ci = t.search(/check[\s-]*in|チェックイン|체크인|入住/i), co = t.search(/check[\s-]*out|チェックアウト|체크아웃|退房/i);
  if (ci >= 0) checkIn = findDates(t.slice(ci))[0] || ''; if (co >= 0) checkOut = findDates(t.slice(co)).find(d => !checkIn || d > checkIn) || '';
  const sorted = [...new Set(ds)].sort(); if (!checkIn && sorted.length) checkIn = sorted[0]; if (!checkOut) checkOut = sorted.find(d => d > checkIn) || '';
  const nn = +(t.match(/(\d{1,2})\s*(?:nights?|泊|박|晚)/i) || [])[1];
  if (checkIn && !checkOut && nn > 0) { const d = new Date(checkIn + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + nn); checkOut = d.toISOString().slice(0, 10); }
  // times: "After 15:00 / from 15:00 / 15:00以降" is check-in; "Before 11:00 / until 11:00 / 11:00まで" is check-out
  const TM = '([01]?\\d|2[0-3])[:：]([0-5]\\d)'; const hhmm = m => pad(+m[1]) + ':' + m[2];
  const pick = res => { for (const re of res) { const m = t.match(re); if (m) return hhmm(m); } return ''; };
  let checkInTime = pick([new RegExp('(?:after|from|since|earliest)\\s*:?\\s*' + TM, 'i'), new RegExp(TM + '\\s*(?:以降|から|부터|之后|以後)'), new RegExp('(?:check[\\s-]*in|チェックイン|체크인|入住)\\s*(?:time)?\\s*[:：]?\\s*' + TM, 'i')]);
  let checkOutTime = pick([new RegExp('(?:before|until|by|latest|no later than)\\s*:?\\s*' + TM, 'i'), new RegExp(TM + '\\s*(?:まで|이전|까지|之前|以前)'), new RegExp('(?:check[\\s-]*out|チェックアウト|체크아웃|退房)\\s*(?:time)?\\s*[:：]?\\s*' + TM, 'i')]);
  if (!checkInTime && ci >= 0) { const m = t.slice(ci, co > ci ? co : ci + 120).match(new RegExp(TM)); if (m) checkInTime = hhmm(m); }
  if (!checkOutTime && co >= 0) { const m = t.slice(co, co + 120).match(new RegExp(TM)); if (m && hhmm(m) !== checkInTime) checkOutTime = hhmm(m); }
  const ref = (t.match(/(?:(?:Booking|Reservation|Confirmation|Order|Itinerary)\s*(?:No\.?|number|ID|#|code)|予約番号|確認番号|예약\s*번호|订单号|預訂編號)\s*[:#：]?\s*([A-Z0-9][A-Z0-9.\-]{4,})/i) || [])[1]?.replace(/[.\-]+$/, '') || '';
  const address = (lines.find(l => /(\d.*(street|st\.|road|rd\.|avenue|ave|-ku|ku,|chome|丁目|ward|市|区|구|로\s?\d|길|dong|jeju|tokyo|chiba)|(-si|-gu|-ro|-gil|-dong)\b.*\d|address)/i.test(l) && !/(check|booking|total|price)/i.test(l)) || '').replace(/^address\s*[:：]?\s*/i, '').slice(0, 120);
  // total cost: prefer "total" lines; amount and currency on the same line or the next one
  const strong = /(grand\s*total|total|amount\s*paid|you\s*paid|paid\s*online|payment\s*amount|price\s*paid|合計|総額|お支払(い)?金額|총\s*(결제\s*)?금액|결제\s*금액|합계|总价|总额|總額|訂單金額)/i;
  const skip = /(per\s*night|\/\s*night|avg|average|nightly|deposit|discount|saved|coupon|points|tax(es)?\s*(and|&)\s*fees?\s*(not|excl)|room\s*rate)/i;
  let amount = null, cur = '', bestTotal = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; if (!strong.test(l) || skip.test(l)) continue; const isTotal = /total|合計|総額|합계|总|總/i.test(l);
    for (const src of [l, lines[i + 1] || '']) {
      const c = curIn(src) || curIn(l); const vs = moneyIn(src.replace(/^.*?(total|paid|amount|price|合計|総額|금액|합계|总价|总额)/i, ''), c); if (!vs.length) continue;
      const v = Math.max(...vs); if ((isTotal && !bestTotal) || (isTotal === bestTotal && (amount == null || v > amount))) { amount = v; cur = c || cur; bestTotal = isTotal; } break;
    }
  }
  const roomRe = /\b(twin|double|single|triple|quad|family|suite|deluxe|superior|standard|executive|premier|king|queen|bunk|dorm(itory)?|japanese[- ]style|western[- ]style)\b|和室|洋室|ツイン|ダブル|シングル|トリプル|スイート|트윈|더블|싱글|스위트|패밀리|双床|大床|套房/i;
  const notRoom = /(policy|cancel|price|total|tax|fee|paid|booking|confirm|details|¥|\$|₩|bed\s*type)/i;
  // a "Room type: ..." line wins; otherwise the first line naming a kind of room
  const labelled = lines.map(l => l.match(/^(?:room\s*type|room|客室タイプ|部屋タイプ|お部屋|객실\s*유형|객실|房型)\s*[:：]?\s+(.{3,80})$/i)).find(Boolean);
  let room = (labelled ? labelled[1] : (lines.find(l => roomRe.test(l) && l.length < 90 && !notRoom.test(l)) || '')).replace(/\s{3,}.*$/, '').replace(/[>›]\s*$/, '').trim();
  const nRooms = +(t.match(/(\d{1,2})\s*(?:rooms?\b|室|객실|間)/i) || [])[1]; if (room && nRooms > 1 && !/×\s*\d/.test(room)) room += ' ×' + nRooms;
  return { title: name.slice(0, 80), checkIn, checkInTime, checkOut, checkOutTime, ref, address, room: room.slice(0, 80), amount, cur: cur || null };
}
let tessLoad = null;
// Add-on libraries (receipt reading, Excel, PDF, zip) load only when needed, from one CDN, and only if their
// fingerprint matches the exact published version: a tampered copy is refused by the browser.
const LIBS = {pdf: ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e'],pdfw: ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js', 'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2'],tess: ['https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F'],xlsx: ['https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw'],zip: ['https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG'],h2c: ['https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', 'sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H'],jspdf: ['https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js', 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk']};
function loadScript(lib, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]); const [src, sri] = LIBS[lib];
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.integrity = sri; s.crossOrigin = 'anonymous'; s.referrerPolicy = 'no-referrer'; s.onload = () => res(window[globalName]); s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
}
// Clean a photo up before reading it: make small text bigger, grey, and stretch the contrast.
async function prepForOCR(blob) {
  try {
    const bmp = await createImageBitmap(blob); const s = Math.min(3, Math.max(1, 1800 / bmp.width));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, n = c.width * c.height, g = new Float32Array(n), hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) { const v = .299 * p[i * 4] + .587 * p[i * 4 + 1] + .114 * p[i * 4 + 2]; g[i] = v; hist[v | 0]++; }
    let lo = 0, hi = 255, a = 0; for (; lo < 255 && (a += hist[lo]) < n * .01; lo++); a = 0; for (; hi > 0 && (a += hist[hi]) < n * .01; hi--);
    const r = Math.max(1, hi - lo); let sum = 0;
    for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(255, (g[i] - lo) * 255 / r)); g[i] = v; sum += v; }
    const inv = sum / n < 110; // dark-mode screenshot: make it dark text on light
    for (let i = 0; i < n; i++) { const v = inv ? 255 - g[i] : g[i]; p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v; p[i * 4 + 3] = 255; }
    x.putImageData(d, 0, 0); return await new Promise(res => c.toBlob(b => res(b || blob), 'image/png'));
  } catch (e) { return blob; }
}
// Reads photos. Mode '6' reads the page as one block, which keeps prices on the same line as the item
// (the default mode often skips a receipt's price column). Returns the text and the lines with their text size.
async function readImages(blobs, lang, onProgress, psm = '6') {
  const T = await (tessLoad ||= loadScript('tess', 'Tesseract').catch(e => { tessLoad = null; throw e; }));
  let cur = 0; const w = await T.createWorker(lang, 1, { logger: m => { if (m.status === 'recognizing text') onProgress(cur, blobs.length, Math.round(m.progress * 100)); } });
  try {
    await w.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1' });
    const out = [];
    for (; cur < blobs.length; cur++) {
      const { data } = await w.recognize(await prepForOCR(blobs[cur]), {}, { text: true, blocks: true });
      const lines = []; for (const b of data.blocks || []) for (const pa of b.paragraphs || []) for (const l of pa.lines || []) lines.push({ t: (l.text || '').trim(), h: (l.bbox?.y1 - l.bbox?.y0) || 0 });
      out.push({ text: data.text || '', lines });
    }
    return out;
  } finally { w.terminate(); }
}
async function readImage(blob, lang, onProgress) { return (await readImages([blob], lang, (i, n, p) => onProgress(p)))[0].text; }
// PDFs: booking confirmations usually contain real text, which is read exactly (no guessing).
// Pages that are just a scanned picture are turned into images for the photo reader.
let pdfLoad = null;
async function pdfRead(blob, maxPages = 6) {
  const lib = await (pdfLoad ||= (async () => { await loadScript('pdfw', 'pdfjsWorker'); return loadScript('pdf', 'pdfjsLib'); })().catch(e => { pdfLoad = null; throw e; }));
  lib.GlobalWorkerOptions.workerSrc = LIBS.pdfw[0];
  const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/', cMapPacked: true }).promise;
  const texts = [], lines = [], images = [];
  try {
    for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
      const pg = await doc.getPage(i); const tc = await pg.getTextContent(); const rows = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue; const [a, b, c2, d, x, y] = it.transform; const h = Math.hypot(c2, d) || it.height || 10;
        let r = rows.find(r => Math.abs(r.y - y) < Math.max(2, Math.min(r.h, h) * .5)); if (!r) rows.push(r = { y, h, parts: [] }); r.h = Math.max(r.h, h); r.parts.push({ x, s: it.str, w: it.width || 0 });
      }
      rows.sort((a, b) => b.y - a.y);
      const ls = rows.map(r => { r.parts.sort((a, b) => a.x - b.x); let out = '', end = null; for (const q of r.parts) { const gap = end == null ? 0 : q.x - end; if (gap > r.h * 1.5) out += '   '; else if (gap > r.h * .2 && !/\s$/.test(out) && !/^\s/.test(q.s)) out += ' '; out += q.s; end = q.x + q.w; } return { t: out.trim(), h: r.h }; });
      if (ls.map(l => l.t).join('').length < 25) {
        const vp = pg.getViewport({ scale: 2 }); const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
        await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; images.push(await new Promise(r => cv.toBlob(r, 'image/jpeg', .9)));
      } else { texts.push(ls.map(l => l.t).join('\n')); lines.push(...ls); }
    }
  } finally { doc.destroy(); }
  return { texts, lines, images };
}
// Reads any mix of photos and PDFs. Returns the text of each file plus the biggest lines (likely names/titles).
async function readFiles(files, lang, onProgress, psm = '6') {
  const texts = [], lines = []; const imgs = []; let i = 0;
  for (const f of files) {
    if (isPdfFile(f)) { onProgress(i, files.length, 0); const r = await pdfRead(f); texts.push(...r.texts); lines.push(...r.lines); imgs.push(...r.images); }
    else imgs.push(f); i++;
  }
  if (imgs.length) for (const r of await readImages(imgs, lang, (k, n, p) => onProgress(Math.min(files.length - 1, i - imgs.length + k), files.length, p), psm)) { texts.push(r.text); lines.push(...r.lines); }
  const big = [...lines].filter(l => l.t).sort((a, b) => b.h - a.h).slice(0, 6).map(l => l.t);
  return { texts, big, hadImages: imgs.length > 0 };
}
function ocrLang(curs) { const l = ['eng']; if (curs.includes('JPY')) l.push('jpn'); if (curs.includes('KRW')) l.push('kor'); if (curs.includes('CNY') || curs.includes('TWD') || curs.includes('HKD')) l.push(curs.includes('CNY') ? 'chi_sim' : 'chi_tra'); return l.slice(0, 3).join('+'); }

/* ================= exchange rates ================= */
async function fetchRates(curs) {
  curs = curs.filter(c => c !== 'SGD'); if (!curs.length) return { rates: {}, note: '' };
  try {
    const j = await (await fetch('https://open.er-api.com/v6/latest/SGD')).json(); if (j.result !== 'success') throw 0;
    const rates = {}; for (const c of curs) if (j.rates[c]) rates[c] = Number(j.rates[c].toPrecision(5));
    return { rates, note: `Rates from ExchangeRate-API, ${String(j.time_last_update_utc || '').slice(5, 16)}.` };
  } catch (e) {
    try {
      const j = await (await fetch('https://api.frankfurter.app/latest?from=SGD&to=' + curs.join(','))).json();
      const rates = {}; for (const c of curs) if (j.rates?.[c]) rates[c] = Number(Number(j.rates[c]).toPrecision(5));
      return { rates, note: `Rates from the European Central Bank, ${j.date}.` };
    } catch (x) { return null; }
  }
}

/* ================= images ================= */
async function shrink(file, max, q) {
  try {
    const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', q));
  } catch (e) { return file; }
}
const blobURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
async function imageForStore(blob) {
  for (const [mx, q] of [[1400, .7], [1100, .6], [850, .5]]) { const u = await blobURL(await shrink(blob, mx, q)); if (!u.startsWith('data:image/jpeg;base64,')) return null; if (u.length < 700000) return u; }
  return null;
}
const MAX_PDF = 5 * 1024 * 1024;
const isPdfFile = f => /pdf$/i.test(f.type || '') || /\.pdf$/i.test(f.name || '');
// Every entry can carry photos and PDFs. Older entries used a single `img` id.
function filesOf(it) {
  const fs = Array.isArray(it?.files) ? it.files.filter(f => f && f.id) : [];
  if (it?.img && !fs.some(f => f.id === it.img)) fs.unshift({ id: it.img, mime: 'image/jpeg', name: 'Photo', parts: 1 });
  return fs;
}
const canDelFile = f => isOwner() || (!!f?.by && f.by === S.uid);
const fileCount = it => filesOf(it).length + (it?.pend || []).length;
// Only real photos (re-drawn as JPG on the phone) and real PDFs (checked by their first bytes) are accepted.
const okFileType = f => /^image\//.test(f?.type || '') && !/svg/i.test(f.type) || isPdfFile(f);
async function pendFrom(fl) {
  if (isPdfFile(fl)) {
    let head = ''; try { head = String.fromCharCode(...new Uint8Array(await fl.slice(0, 5).arrayBuffer())); } catch (e) { }
    return head === '%PDF-' ? { blob: new Blob([fl], { type: 'application/pdf' }), name: fl.name || 'Document.pdf', mime: 'application/pdf' } : null;
  }
  if (!okFileType(fl)) return null;
  const b = await shrink(fl, 1800, .85); return b && b !== fl && b.type === 'image/jpeg' ? { blob: b, name: fl.name || 'Photo', mime: 'image/jpeg' } : null;
}
async function storeFiles(tid, pend) {
  const out = [];
  for (const p of pend || []) {
    let data, mime = p.mime;
    if (mime === 'application/pdf') { if (p.blob.size > MAX_PDF) { toast(`${p.name} is over 5 MB, so it wasn’t saved.`); continue; } data = await blobURL(new Blob([p.blob], { type: 'application/pdf' })); if (!data.startsWith('data:application/pdf;base64,')) continue; }
    else { data = await imageForStore(p.blob); mime = 'image/jpeg'; if (!data) continue; }
    out.push(S.store.putFile(tid, { data, mime, name: p.name }));
  }
  return out;
}
// Turns a stored file back into a photo or PDF. Anything that isn't a genuine JPG or PDF is refused,
// so a file disguised as a ticket can never run inside Splitwiser.
function dataToBlob(u, want) {
  const m = /^data:(image\/jpeg|application\/pdf);base64,([A-Za-z0-9+/=]*)$/.exec(typeof u === 'string' ? u : ''); if (!m || (want && m[1] !== want)) return null;
  let bin; try { bin = atob(m[2]); } catch (e) { return null; }
  const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  const real = m[1] === 'application/pdf' ? bin.startsWith('%PDF-') : a[0] === 0xFF && a[1] === 0xD8;
  return real ? new Blob([a], { type: m[1] }) : null;
}
function openFile(meta) {
  const pdf = meta.mime === 'application/pdf';
  openSheet(`<div class="form"><h2>${esc(meta.name || (pdf ? 'PDF' : 'Photo'))}</h2><p class="status busy" id="fvst" style="margin:0">Opening…</p><div id="fvbody"></div><div class="actions"><span class="sp"></span><button class="btn primary" data-act="close">Done</button></div></div>`, async sh => {
    let d = null; try { d = await S.store.getFile(S.tripId, meta); } catch (e) { }
    if (!sh.isConnected) return; const st = sh.querySelector('#fvst'); st.className = 'muted small';
    if (!d) { st.textContent = 'This file was deleted (photos and files are kept for 1 year), or you need signal to open it.'; return; }
    const blob = dataToBlob(d, pdf ? 'application/pdf' : 'image/jpeg'); if (!blob) { st.textContent = 'This file isn’t a normal photo or PDF, so it wasn’t opened.'; return; }
    const url = URL.createObjectURL(blob); const name = (meta.name || (pdf ? 'ticket.pdf' : 'photo.jpg')).replace(/[\\/:*?"<>|]+/g, '');
    st.textContent = '';
    sh.querySelector('#fvbody').innerHTML = `${blob.type.startsWith('image/') ? `<img class="full" alt="${esc(name)}" src="${url}">` : `<p style="margin:0">PDF, ${Math.max(1, Math.round(blob.size / 1024))} KB</p>`}<div class="row" style="margin-top:10px"><a class="btn red" href="${url}" target="_blank" rel="noopener">${pdf ? 'Open PDF' : 'Open full size'}</a><button class="btn" id="fvsave">Save or share</button></div>`;
    sh.querySelector('#fvsave').onclick = () => saveFile(blob, name || 'file');
  });
}
function filesList(it) {
  const fs = filesOf(it); if (!fs.length) return '';
  return `<h3 class="fh">Tickets & files</h3><div class="files">${fs.map((f, i) => f.mime === 'application/pdf' ? `<button type="button" class="filechip" data-file="${i}"><b>PDF</b>${esc(f.name || 'Document')}</button>` : `<button type="button" class="filethumb" data-file="${i}" aria-label="Open photo"><img alt="" data-img="${esc(f.id)}"></button>`).join('')}</div>`;
}
function wireFiles(sh, it) { const fs = filesOf(it); sh.querySelectorAll('[data-file]').forEach(b => { b.onclick = () => openFile(fs[+b.dataset.file]); }); }
// Pending (not yet saved) attachments editor, used in the booking form and the Log form.
function attachEditor(el, keep, add, drop, onChange, canDel = () => true) {
  const chip = (f, attr, src) => f.mime === 'application/pdf' ? `<span class="filechip"><b>PDF</b>${esc(f.name || 'Document')}<button type="button" class="x2" ${attr} aria-label="Remove">×</button></span>`
    : `<span class="filethumb"><img alt="" ${src}><button type="button" class="x2" ${attr} aria-label="Remove">×</button></span>`;
  const draw = () => {
    el.innerHTML = `<div class="files">${keep.map((f, i) => chip(f, canDel(f) ? `data-rk="${i}"` : 'hidden', `data-img="${esc(f.id)}"`)).join('')}${add.map((p, i) => chip(p, `data-ra="${i}"`, `src="${URL.createObjectURL(p.blob)}"`)).join('')}</div>
    ${keep.length + add.length < 8 ? `<label class="btn" style="margin-top:8px">Attach photo, screenshot or PDF<input type="file" accept="image/*,application/pdf" multiple hidden></label>` : ''}
    <p class="muted small" style="margin:6px 0 0">Photos and PDFs (up to 5 MB) are only visible to people in this trip, and are deleted 1 year after the trip ends. Only the person who added a file, or the trip creator, can remove it.</p>`;
    hydrateImgs(el);
    const inp = el.querySelector('input[type=file]');
    if (inp) inp.onchange = e => { const fs = [...e.target.files]; e.target.value = ''; addFiles(fs); };
    S.dropTarget = { el, add: addFiles };
  };
  const addFiles = async list => {
    let bad = 0;
    for (const fl of [...list].slice(0, Math.max(0, 8 - keep.length - add.length))) {
      if (isPdfFile(fl) && fl.size > MAX_PDF) { toast(`${fl.name} is over 5 MB. Try a smaller PDF or a screenshot.`); continue; }
      const pb = await pendFrom(fl); if (pb) add.push(pb); else bad++;
    }
    if (bad) toast('Only photos and PDFs can be added.'); draw(); onChange && onChange();
  };
  el.onclick = e => {
    const k = e.target.closest('[data-rk]'), a = e.target.closest('[data-ra]');
    if (k) { drop && drop.push(keep[+k.dataset.rk]); keep.splice(+k.dataset.rk, 1); draw(); } else if (a) { add.splice(+a.dataset.ra, 1); draw(); }
  };
  draw(); return draw;
}
function hydrateImgs(root) {
  for (const el of root.querySelectorAll('img[data-img]')) {
    const id = el.dataset.img; if (S.imgCache[id]) { el.src = S.imgCache[id]; continue; }
    S.store.getImg(S.tripId, id).then(d => {
      if (typeof d === 'string' && d.startsWith('data:image/jpeg;base64,')) { S.imgCache[id] = d; el.src = d; }
      else if (d == null) { const n = document.createElement('p'); n.className = 'muted small'; n.textContent = 'File deleted (photos and PDFs are kept until 1 year after the trip ends).'; el.replaceWith(n); }
    }).catch(() => { });
  }
}

/* ================= data store (Firebase) ================= */
async function firebaseStore(cfg) {
  const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [{ initializeApp }, A, F] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]);
  const app = initializeApp(cfg); const auth = A.getAuth(app);
  const user = await new Promise((res, rej) => { const un = A.onAuthStateChanged(auth, u => { if (u) { un(); res(u); } }); A.signInAnonymously(auth).catch(e => { if (!auth.currentUser) rej(e); }); });
  let db; try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); } catch (e) { db = F.getFirestore(app); }
  const { doc, collection, onSnapshot, setDoc, getDoc, getDocFromServer, deleteDoc, updateDoc, getDocs, query, where } = F;
  const bg = p => { p.catch(e => { console.error(e); toast(e?.code === 'permission-denied' ? 'Not allowed. Only approved people can change this trip.' : 'Couldn’t save. It will retry when you have signal.'); }); };
  const T = id => doc(db, 'trips', id);
  return {
    uid: user.uid,
    newId: () => doc(collection(db, 'trips')).id,
    isCreator: async () => { try { return (await getDocFromServer(doc(db, 'creators', user.uid))).exists(); } catch (e) { return false; } },
    becomeCreator: code => setDoc(doc(db, 'creators', user.uid), { code, at: Date.now() }),
    async createTrip(id, trip, pw, info) { await setDoc(T(id), trip); await setDoc(doc(db, 'trips', id, 'private', 'join'), { pw }); await setDoc(doc(db, 'trips', id, 'public', 'info'), info); },
    subTrip: (id, cb, err) => onSnapshot(T(id), s => cb(s.exists() ? { ...s.data(), id } : null), err),
    subItems: (id, cb, err) => onSnapshot(collection(db, 'trips', id, 'items'), s => cb(s.docs.map(d => ({ ...d.data(), id: d.id }))), err),
    subRequests: (id, cb) => onSnapshot(collection(db, 'trips', id, 'requests'), s => cb(s.docs.map(d => ({ ...d.data(), uid: d.id }))), () => cb([])),
    subMyRequest: (id, cb) => onSnapshot(doc(db, 'trips', id, 'requests', user.uid), s => cb(s.exists() ? s.data() : null), () => cb(null)),
    getInfo: async id => { try { const s = await getDocFromServer(doc(db, 'trips', id, 'public', 'info')); return s.exists() ? s.data() : null; } catch (e) { return null; } },
    async requestJoin(id, name, pw) { const r = doc(db, 'trips', id, 'requests', user.uid); await deleteDoc(r).catch(() => { }); await setDoc(r, { name, pw, at: Date.now(), status: 'pending' }); },
    cancelRequest: id => deleteDoc(doc(db, 'trips', id, 'requests', user.uid)).catch(() => { }),
    setRequest: (id, u, status) => bg(updateDoc(doc(db, 'trips', id, 'requests', u), { status })),
    delRequest: (id, u) => bg(deleteDoc(doc(db, 'trips', id, 'requests', u))),
    getPw: async id => { const s = await getDoc(doc(db, 'trips', id, 'private', 'join')); return s.exists() ? s.data().pw : ''; },
    setPw: (id, pw) => bg(setDoc(doc(db, 'trips', id, 'private', 'join'), { pw })),
    setInfo: (id, info) => bg(setDoc(doc(db, 'trips', id, 'public', 'info'), info)),
    updTrip: (id, d) => bg(updateDoc(T(id), d)),
    async deleteTrip(id, items, reqs) {
      for (const i of items) {
        await deleteDoc(doc(db, 'trips', id, 'items', i.id)).catch(() => { });
        for (const f of [...(i.files || []), ...(i.img ? [{ id: i.img, parts: 1 }] : [])]) for (let p = 0; p < (f.parts || 1); p++) await deleteDoc(doc(db, 'trips', id, 'imgs', p ? f.id + '-' + p : f.id)).catch(() => { });
      }
      for (const r of reqs) await deleteDoc(doc(db, 'trips', id, 'requests', r.uid)).catch(() => { });
      await deleteDoc(doc(db, 'trips', id, 'private', 'join')).catch(() => { }); await deleteDoc(doc(db, 'trips', id, 'public', 'info')).catch(() => { });
      await deleteDoc(T(id));
    },
    setItem: (tid, id, d) => { const r = id ? doc(db, 'trips', tid, 'items', id) : doc(collection(db, 'trips', tid, 'items')); bg(setDoc(r, d)); return r.id; },
    updItem: (tid, id, d) => bg(updateDoc(doc(db, 'trips', tid, 'items', id), d)),
    delItem: (tid, id) => bg(deleteDoc(doc(db, 'trips', tid, 'items', id))),
    // Large files (PDFs) are split across several documents of up to 700 KB each.
    putFile(tid, { data, mime, name }) {
      const r = doc(collection(db, 'trips', tid, 'imgs')); const C = 700000; const parts = Math.max(1, Math.ceil(data.length / C)); const at = Date.now(); name = String(name || '').slice(0, 80);
      bg(setDoc(r, { d: data.slice(0, C), mime, name, parts, at, by: user.uid }));
      for (let i = 1; i < parts; i++) bg(setDoc(doc(db, 'trips', tid, 'imgs', r.id + '-' + i), { d: data.slice(i * C, (i + 1) * C), at, by: user.uid }));
      return { id: r.id, mime, name, parts, by: user.uid };
    },
    async getFile(tid, m) {
      const s = await getDoc(doc(db, 'trips', tid, 'imgs', m.id)); if (!s.exists()) return null; let d = s.data().d; const n = s.data().parts || 1;
      for (let i = 1; i < n; i++) { const p = await getDoc(doc(db, 'trips', tid, 'imgs', m.id + '-' + i)); if (!p.exists()) return null; d += p.data().d; }
      return d;
    },
    delFile(tid, m) { bg(deleteDoc(doc(db, 'trips', tid, 'imgs', m.id))); for (let i = 1; i < (m.parts || 1); i++) bg(deleteDoc(doc(db, 'trips', tid, 'imgs', m.id + '-' + i))); },
    // Trip creator only: delete every photo/PDF in a trip and clear the references on entries.
    async wipeFiles(tid) {
      const f = await getDocs(collection(db, 'trips', tid, 'imgs')); for (const d of f.docs) await deleteDoc(d.ref).catch(() => { });
      const it = await getDocs(collection(db, 'trips', tid, 'items'));
      for (const d of it.docs) { const x = d.data(); if ((x.files && x.files.length) || x.img) await updateDoc(d.ref, { files: [], img: null }).catch(() => { }); }
      return f.size;
    },
    // Clears this phone's offline copy of trip data (it re-downloads only what the person can still see).
    clearCache: async () => { try { await F.terminate(db); await F.clearIndexedDbPersistence(db); } catch (e) { } setTimeout(() => location.reload(), 1500); },
    getImg: async (tid, id) => { const s = await getDoc(doc(db, 'trips', tid, 'imgs', id)); return s.exists() ? s.data().d : null; },
    delImg: (tid, id) => bg(deleteDoc(doc(db, 'trips', tid, 'imgs', id)))
  };
}

/* ================= opening trips ================= */
// When someone is removed (or a trip is deleted), their phone drops its saved copy of the trip too.
function lostAccess(id) {
  stopTrip(); upsertTrip({ id, state: 'removed' }); S.view = 'home'; S.tripId = null; S.imgCache = {}; S.items = []; S.trip = null;
  try { localStorage.removeItem('tt-fl-' + id); } catch (e) { }
  render(); toast('You no longer have access to that trip.'); S.store.clearCache?.();
}
function stopTrip() { S.unsub.forEach(u => u()); S.unsub = []; }
function openTrip(id) {
  stopTrip(); S.tripId = id; S.trip = null; S.items = []; S.itemsLoaded = false; S.requests = []; S.edit = null; S.pw = null;
  if (!id) { S.view = 'home'; render(); return; }
  S.view = 'trip'; ls.set('tt-last', id);
  let reqSub = null;
  S.unsub.push(S.store.subTrip(id, t => {
    if (!t || !(t.memberUids || []).includes(S.uid)) { lostAccess(id); return; }
    S.trip = t; upsertTrip({ id, name: t.name, start: t.start, end: t.end, state: 'member', own: t.owner === S.uid, filesUntil: t.filesUntil || null, filesWiped: !!t.filesWiped });
    if (t.owner === S.uid && filesExpired(t) && !t.filesWiped && !S.wiping[id]) { S.wiping[id] = true; S.store.wipeFiles(id).then(() => S.store.updTrip(id, { filesWiped: true })).catch(() => { S.wiping[id] = false; }); }
    if (t.owner === S.uid && !reqSub) { reqSub = S.store.subRequests(id, r => { S.requests = r.filter(x => x.status === 'pending'); render(true); }); S.unsub.push(reqSub); }
    render(true);
  }, () => lostAccess(id)));
  S.unsub.push(S.store.subItems(id, its => { S.items = its; S.itemsLoaded = true; render(true); }, () => { S.itemsLoaded = true; render(true); }));
  render(); scrollTo(0, 0);
}
function watchPending() {
  for (const t of S.trips.filter(x => x.state === 'pending')) {
    if (S.reqSubs[t.id]) continue;
    S.reqSubs[t.id] = S.store.subMyRequest(t.id, r => {
      if (r?.status === 'approved') { S.reqSubs[t.id]?.(); delete S.reqSubs[t.id]; upsertTrip({ id: t.id, state: 'member' }); toast(`You’re in: ${t.name || 'trip'} approved`); if (S.view === 'home') openTrip(t.id); }
      else if (r?.status === 'declined') { upsertTrip({ id: t.id, state: 'declined' }); if (S.view === 'home') render(); }
    });
  }
}
// When the creator opens the app, delete photos/PDFs of their trips that ended over a year ago.
function sweepExpired() {
  for (const t of S.trips.filter(x => x.own && x.state === 'member' && x.filesUntil && Date.now() > x.filesUntil && !x.filesWiped)) {
    if (S.wiping[t.id]) continue; S.wiping[t.id] = true;
    S.store.wipeFiles(t.id).then(() => { S.store.updTrip(t.id, { filesWiped: true }); upsertTrip({ id: t.id, filesWiped: true }); }).catch(() => { S.wiping[t.id] = false; });
  }
}
function inviteLink(id) { return location.origin + location.pathname.replace(/index\.html$/, '') + '?join=' + id; }

/* ================= render ================= */
const ICONS = {
  overview: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  statement: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3"/>',
  log: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  owes: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
  trip: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3 3 0 0 1 0 6M18 14c1.9.7 3 2.6 3 6"/>'
};
const TABS = [['overview', 'Overview'], ['statement', 'Statement'], ['log', 'Log'], ['owes', 'Owes'], ['trip', 'People']];
function setTab(t) { if (S.tab === 'log' && t !== 'log') S.edit = null; S.tab = t; ls.set('tt-tab', t); scrollTo(0, 0); render(); scrollTo(0, 0); }
try { history.scrollRestoration = 'manual'; } catch (e) { }
function render(fromData) {
  const inTrip = S.ready && S.view === 'trip';
  document.body.classList.toggle('hasnav', inTrip);
  $('#nav').innerHTML = inTrip ? TABS.map(([k, l]) => `<button class="${k === S.tab ? 'on' : ''}" data-tab="${k}" aria-current="${k === S.tab ? 'page' : 'false'}"><svg viewBox="0 0 24 24">${ICONS[k]}</svg>${l}${k === 'trip' && S.requests.length ? `<i class="badge">${S.requests.length}</i>` : ''}</button>`).join('') : '';
  $('#top').innerHTML = header();
  if (fromData && S.view === 'trip' && S.tab === 'log' && $('#f')) return; // keep a half-filled form
  if (fromData && S.view === 'wizard') return;
  const main = $('#main'); let h;
  if (!S.ready) h = statusView();
  else if (S.view === 'wizard') h = '';
  else if (S.view === 'home' || !S.tripId) h = homeView();
  else if (!S.trip) h = `<p class="muted" style="margin-top:20px">Loading trip…</p>`;
  else h = S.tab === 'overview' ? overviewView() : S.tab === 'statement' ? statementView() : S.tab === 'log' ? '' : S.tab === 'owes' ? owesView() : peopleView();
  main.innerHTML = `<div class="pad">${h}</div>`;
  if (S.ready && S.view === 'wizard') mountWizard(main.firstElementChild);
  if (S.ready && S.view === 'trip' && S.trip && S.tab === 'log') mountLog(main.firstElementChild);
  if (S.view === 'trip' && S.tab === 'statement' && S.trip) wireStatement();
  hydrateImgs(main);
}
function header() {
  const t = S.trip;
  if (S.view === 'wizard') return `<div class="pad"><h1>New trip</h1><p>Step ${S.wiz.step} of 6 · ${['Name and dates', 'Countries and currencies', 'Who’s going', 'Flights', 'Hotels', 'Check and confirm'][S.wiz.step - 1]}</p><div class="steps">${[1, 2, 3, 4, 5, 6].map(i => `<i class="${i <= S.wiz.step ? 'on' : ''}"></i>`).join('')}</div></div>`;
  if (S.view !== 'trip' || !t) return `<div class="pad"><h1>Splitwiser</h1><p>Shared trip spending, flights and hotels in one place.</p></div>`;
  const me = myId();
  return `<div class="pad"><div class="hrow"><div><button class="back" data-act="home">‹ All trips</button><h1>${esc(t.name)}</h1><p>${esc(drange(t.start, t.end))} · ${active().length} of ${Number(t.pax) || 0} people${me ? ' · you are ' + esc(nameOf(me)) : ''}</p></div></div></div>`;
}
function statusView() {
  if (S.configMissing) return `<h2>Almost ready</h2><p>This copy of Splitwiser isn’t connected to a database yet. Add your Firebase settings to <b>config.js</b>.</p>`;
  if (S.failed) return `<h2>Can’t connect</h2><p class="muted">${esc(S.failed)}</p><button class="btn primary" onclick="location.reload()">Try again</button>`;
  return `<p class="muted" style="margin-top:20px">Connecting…</p>`;
}

/* ---------- Home: pick, create or join ---------- */
function homeView() {
  const list = [...S.trips].sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  const card = t => {
    if (t.state === 'member') return `<button class="trip on" data-act="pick" data-id="${esc(t.id)}"><b>${esc(t.name || 'Trip')}</b><span class="muted small">${esc(drange(t.start, t.end)) || 'No dates'}</span></button>`;
    const msg = t.state === 'pending' ? 'Waiting for the trip creator to approve you' : t.state === 'declined' ? 'Your request was declined' : 'You were removed from this trip';
    return `<div class="trip"><b>${esc(t.name || 'Trip')}</b><span class="muted small">${msg}</span><div class="actions"><button class="linkbtn" data-act="forget" data-id="${esc(t.id)}">${t.state === 'pending' ? 'Cancel request' : 'Remove from list'}</button></div></div>`;
  };
  return `<h2>Your trips</h2><div class="trips">${list.map(card).join('') || '<div class="empty">No trips yet. Create one, or join with the link and password from the trip creator.</div>'}</div>
  <div class="row" style="margin-top:14px"><button class="btn red" data-act="create">Create a trip</button><button class="btn" data-act="join">Join a trip</button></div>
  ${S.trips.some(t => t.own && t.state === 'member') ? `<h2>Photos & files</h2><p class="small muted" style="margin:0 0 8px">Photos and PDFs in trips you created are deleted automatically 1 year after each trip ends. To download a trip’s files first, open it and go to People.</p><button class="btn danger" data-act="wipeall">Delete photos & files in all my trips</button>` : ''}
  <h2>Install on your phone</h2><p class="small muted">iPhone: open this page in Safari → Share → Add to Home Screen. Android: Chrome menu (⋮) → Install app. Open the app from your home screen before joining a trip, so you stay signed in to it.</p>`;
}
function joinSheet(code) {
  openSheet(`<form class="form" id="jf"><h2>Join a trip</h2><p class="muted small" style="margin:0" id="jinfo">Ask the trip creator for the link (or code) and the trip password.</p>
  <label>Trip link or code<input name="code" autocomplete="off" value="${esc(code || '')}"></label>
  <label>Your name<input name="name" maxlength="40" autocomplete="name"></label>
  <label>Trip password<input name="pw" autocomplete="off"></label>
  <p class="err" id="jerr"></p><div class="actions"><span class="sp"></span><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" id="jgo">Ask to join</button></div></form>`, sh => {
    const f = sh.querySelector('#jf'); const idOf = v => (String(v).match(/(?:join=)?([A-Za-z0-9]{16,40})/) || [])[1];
    const info = async () => { const id = idOf(f.elements.code.value); if (!id) return; const i = await S.store.getInfo(id); if (i) sh.querySelector('#jinfo').textContent = `Joining “${i.name}”${i.ownerName ? ', created by ' + i.ownerName : ''}.`; };
    f.elements.code.onchange = info; if (code) info();
    f.onsubmit = async e => {
      e.preventDefault(); const err = sh.querySelector('#jerr'); err.textContent = '';
      const id = idOf(f.elements.code.value), name = f.elements.name.value.trim(), pw = f.elements.pw.value.trim();
      if (!id) { err.textContent = 'Paste the trip link or code.'; return; } if (!name) { err.textContent = 'Add your name so the creator knows who you are.'; return; } if (!pw) { err.textContent = 'Enter the trip password.'; return; }
      if (S.trips.some(t => t.id === id && t.state === 'member')) { closeSheet(); openTrip(id); return; }
      const b = sh.querySelector('#jgo'); b.disabled = true; b.textContent = 'Sending…';
      try {
        const i = await S.store.getInfo(id); await S.store.requestJoin(id, name, pw);
        upsertTrip({ id, name: i?.name || 'Trip', state: 'pending' }); watchPending(); closeSheet(); render(); toast('Request sent. You’ll get in once the creator approves.');
      } catch (x) { b.disabled = false; b.textContent = 'Ask to join'; err.textContent = x?.code === 'permission-denied' ? 'Wrong password, or that trip doesn’t exist.' : 'Couldn’t send. Check your signal and try again.'; }
    };
  });
}

/* ---------- Create-trip wizard ---------- */
function startWizard() { S.wiz = { step: 1, name: '', start: '', end: '', countries: [], rates: {}, rateNote: '', pax: 4, myName: '', pw: newPassword(), bookings: [], q: '' }; S.view = 'wizard'; render(); scrollTo(0, 0); }
function wizCurs() { return [...new Set(S.wiz.countries.map(c => COUNTRIES.find(x => x.c === c)?.cur).filter(Boolean))].filter(c => c !== 'SGD'); }
function mountWizard(root) {
  const w = S.wiz; let body = '';
  if (w.step === 1) body = `<div class="form"><label>Trip name<input name="name" value="${esc(w.name)}" placeholder="Anything you like, e.g. Chiikawa Xmas & Jeju NY" maxlength="60"></label>
    <div class="row"><label>Start<input type="date" name="start" value="${esc(w.start)}"></label><label>End<input type="date" name="end" value="${esc(w.end)}"></label></div></div>`;
  if (w.step === 2) body = `<p class="muted small">Pick every country on the trip. Their currencies are added with today’s rate, which you can change.</p>
    <input id="cq" type="search" placeholder="Search countries" value="${esc(w.q)}" style="margin-top:6px"><div class="chipgrid" id="cgrid"></div>
    <h2>Currencies</h2><div id="crates" class="form"></div><p class="small muted" id="cnote">${esc(w.rateNote)}</p>`;
  if (w.step === 3) body = `<div class="form"><label>How many people (including you)</label><div class="stepper"><button type="button" class="x" data-d="-1" aria-label="Fewer">−</button><b id="paxn">${w.pax}</b><button type="button" class="x" data-d="1" aria-label="More">+</button></div>
    <p class="muted small" style="margin:0">Only this many people can be in the trip. You can change it later.</p>
    <label>Your name<input name="myName" value="${esc(w.myName)}" maxlength="40" autocomplete="name"></label>
    <label>Trip password<input name="pw" value="${esc(w.pw)}" maxlength="30" autocomplete="off"></label>
    <p class="muted small" style="margin:0">Friends need the link <b>and</b> this password to ask to join, and you approve each person. Send the password separately from the link.</p></div>`;
  if (w.step === 4 || w.step === 5) {
    const kind = w.step === 4 ? 'flight' : 'stay'; const list = w.bookings.map((b, i) => ({ b, i })).filter(x => x.b.cat === kind);
    body = `<p class="muted small">${kind === 'flight' ? 'Add your booking PDF or screenshots (trip.com, airline app or email) and the flights are read on your phone, or type them in. A PDF from the confirmation email reads best. Check terminals and times after reading.' : 'Add one booking at a time: its PDF (reads best) or all its screenshots together (up to 6). The hotel name, room type, check-in and check-out dates and times, booking number and total cost are read. Each room type you book becomes a room under the same hotel.'} You can skip this and add them later.</p>
    <div class="scan"><label class="btn red">Read screenshots or PDF<input type="file" id="wocr" accept="image/*,application/pdf" multiple hidden></label><button type="button" class="btn" id="wadd">Type it in</button></div><p class="status" id="wstat" style="margin-top:8px"></p>
    <div class="bk" style="margin-top:10px">${list.map(({ b, i }) => bookingCard(b, `data-wi="${i}"`)).join('') || `<div class="empty">No ${kind === 'flight' ? 'flights' : 'hotels'} added yet.</div>`}</div>`;
  }
  if (w.step === 6) {
    const fl = w.bookings.filter(b => b.cat === 'flight'), ho = w.bookings.filter(b => b.cat === 'stay');
    body = `<p class="muted small">Check everything before you create the trip. After this, only you (the creator) can change the dates, the number of people and the flights.</p>
    <dl class="kv"><dt>Trip</dt><dd>${esc(w.name)}</dd><dt>Dates</dt><dd>${esc(drange(w.start, w.end) || 'Not set')}</dd><dt>People</dt><dd>${Number(w.pax)} including you</dd><dt>Currencies</dt><dd>${esc(['SGD', ...wizCurs()].join(', '))}</dd><dt>Trip password</dt><dd>${esc(w.pw)}</dd></dl>
    <h2>Flights</h2><div class="bk">${fl.map(b => bookingCard(b, 'disabled')).join('') || '<div class="empty">No flights added.</div>'}</div>
    <h2>Hotels</h2><div class="bk">${ho.map(b => bookingCard(b, 'disabled')).join('') || '<div class="empty">No hotels added.</div>'}</div>
    <label class="confirm${w.ok ? ' ok' : ''}"><input type="checkbox" id="wok" ${w.ok ? 'checked' : ''}> I’ve checked the trip dates, number of people and flights, and they’re correct.</label>`;
  }
  root.innerHTML = body + `<p class="err" id="werr"></p><div class="wfoot"><button class="btn" id="wback">${w.step === 1 ? 'Cancel' : 'Back'}</button><button class="btn primary" id="wnext">${w.step === 6 ? 'Create trip' : 'Next'}</button></div>`;
  if (w.step === 6) root.querySelector('#wok').onchange = e => { w.ok = e.target.checked; e.target.closest('.confirm').classList.toggle('ok', w.ok); if (w.ok) err(''); };
  const q = s => root.querySelector(s); const err = m => { q('#werr').textContent = m; };
  const keep = () => { for (const el of root.querySelectorAll('input[name]')) if (el.name in w) w[el.name] = el.value; };
  if (w.step === 2) {
    const grid = () => {
      const s = w.q.trim().toLowerCase(); const list = COUNTRIES.filter(c => !s || c.n.toLowerCase().includes(s) || c.cur.toLowerCase() === s);
      q('#cgrid').innerHTML = list.map(c => `<button type="button" class="${w.countries.includes(c.c) ? 'on' : ''}" data-c="${c.c}">${esc(c.n)} <span>${c.cur}</span></button>`).join('') || '<p class="muted small">No match.</p>';
    };
    const rates = () => { const cs = wizCurs(); q('#crates').innerHTML = cs.map(c => `<div class="crow"><b>${c}</b><span>1 SGD =</span><input data-r="${c}" inputmode="decimal" value="${esc(w.rates[c] ?? '')}" placeholder="rate" aria-label="${c} rate"><span></span></div>`).join('') || '<p class="muted small" style="margin:0">Pick a country above.</p>'; };
    const refresh = async () => {
      const need = wizCurs().filter(c => !(w.rates[c] > 0)); if (!need.length) return; q('#cnote').textContent = 'Getting today’s rates…';
      const r = await fetchRates(need); if (S.wiz !== w || w.step !== 2) return;
      if (r) { Object.assign(w.rates, r.rates); w.rateNote = r.note + ' Change them to match your card or money changer.'; } else w.rateNote = 'Couldn’t get today’s rates. Type them in (how many of each currency you get for 1 SGD).';
      q('#cnote').textContent = w.rateNote; rates();
    };
    q('#cq').oninput = e => { w.q = e.target.value; grid(); };
    q('#cgrid').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; const c = b.dataset.c; w.countries = w.countries.includes(c) ? w.countries.filter(x => x !== c) : [...w.countries, c]; grid(); rates(); refresh(); };
    q('#crates').oninput = e => { const r = e.target.dataset.r; if (r) w.rates[r] = num(e.target.value); };
    grid(); rates(); refresh();
  }
  if (w.step === 3) root.querySelector('.stepper').onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; w.pax = Math.max(1, Math.min(50, w.pax + +b.dataset.d)); q('#paxn').textContent = w.pax; };
  if (w.step === 4 || w.step === 5) {
    const kind = w.step === 4 ? 'flight' : 'stay';
    q('#wadd').onclick = () => bookingSheet(kind, {}, d => { w.bookings.push(d); render(); });
    root.querySelector('.bk').onclick = e => { const c = e.target.closest('[data-wi]'); if (!c) return; const i = +c.dataset.wi; bookingSheet(kind, w.bookings[i], d => { w.bookings[i] = d; render(); }, () => { w.bookings.splice(i, 1); render(); }); };
    q('#wocr').onchange = async e => {
      const fls = [...e.target.files]; e.target.value = ''; if (!fls.length) return;
      const got = await scanBooking(kind, fls, q('#wstat'), wizCurs()); if (S.wiz !== w) return;
      for (const d of got) w.bookings.push(d); if (got.length) render();
    };
  }
  q('#wback').onclick = () => { keep(); if (w.step === 1) { S.wiz = null; S.view = 'home'; render(); } else { w.step--; render(); scrollTo(0, 0); } };
  q('#wnext').onclick = async () => {
    keep();
    if (w.step === 1) { if (!w.name.trim()) return err('Give the trip a name.'); if (w.start && w.end && w.end < w.start) return err('The end date is before the start date.'); }
    if (w.step === 2) { for (const c of wizCurs()) if (!(w.rates[c] > 0)) return err(`Add a rate for ${c}: how many ${c} for 1 SGD.`); }
    if (w.step === 3) { if (!w.myName.trim()) return err('Add your name.'); if (w.pw.trim().length < 6) return err('Use a password of at least 6 characters.'); if (hasLink(w.pw)) return err('The password can’t be a link.'); }
    if (w.step < 6) { w.ok = false; w.step++; render(); scrollTo(0, 0); return; }
    if (!w.ok) return err('Tick the box to confirm the dates, people and flights are correct.');
    const btn = q('#wnext'); btn.disabled = true; btn.textContent = 'Creating…';
    try { await createTrip(w); } catch (x) { console.error(x); btn.disabled = false; btn.textContent = 'Create trip'; err('Couldn’t create the trip. You need signal for this step. Try again.'); }
  };
}
async function createTrip(w) {
  const id = S.store.newId(); const me = { id: 'p' + uid(), name: w.myName.trim(), uid: S.uid };
  const rates = {}; for (const c of wizCurs()) rates[c] = w.rates[c];
  const trip = { name: w.name.trim(), start: w.start || '', end: w.end || '', filesUntil: filesUntilFor(w.end), countries: w.countries, rates, pax: w.pax, owner: S.uid, memberUids: [S.uid], members: [me], at: Date.now() };
  await S.store.createTrip(id, trip, w.pw.trim(), { name: trip.name, ownerName: me.name });
  for (const b of w.bookings) {
    const { pend, ...d } = b; const files = await storeFiles(id, pend); if (Number(d.amount) > 0 && !d.paidBy) d.paidBy = me.id;
    S.store.setItem(id, null, { ...d, files, img: null, by: me.id, at: Date.now() });
  }
  upsertTrip({ id, name: trip.name, start: trip.start, end: trip.end, state: 'member' });
  S.wiz = null; S.tab = 'trip'; ls.set('tt-tab', 'trip'); openTrip(id); toast('Trip created. Now invite your group.');
}

/* ---------- bookings: cards, forms, scanning, detail sheets ---------- */
function flightHead(b) { const d = b.details || {}; return [d.airline, d.flightNo].filter(Boolean).join(' ') || b.title || 'Flight'; }
function bookingCard(b, attrs) {
  const d = b.details || {};
  if (b.cat === 'flight') return `<button class="bkc" style="--c:${CATS.flight.c}" ${attrs}><div class="t">${esc(flightHead(b))}</div>
    <div class="leg">${legRow(hm(d.depart), [d.from, d.fromTerminal].filter(Boolean).join(' '), dshort(d.depart || b.date))}${legRow(hm(d.arrive), [d.to, d.toTerminal].filter(Boolean).join(' '), dshort(d.arrive))}</div>
    <div class="chips2">${d.ref ? `<span>Booking ${esc(d.ref)}</span>` : ''}${d.gate ? `<span>Gate ${esc(d.gate)}</span>` : ''}${b.id ? `<span class="${myFl(b.id).seatDone ? 'ok' : ''}">${myFl(b.id).seatDone ? 'Seat picked' : 'Seat not picked'}</span><span class="${myFl(b.id).checkinDone ? 'ok' : ''}">${myFl(b.id).checkinDone ? 'Checked in' : 'Not checked in'}</span>` : ''}${fileCount(b) ? `<span class="ok">${fileCount(b) > 1 ? fileCount(b) + ' files' : 'Ticket attached'}</span>` : ''}</div></button>`;
  if (b.cat === 'stay') { const n = nights(d.checkIn, d.checkOut); return `<button class="bkc" style="--c:${CATS.stay.c}" ${attrs}><div class="t">${esc(b.title || 'Hotel')}</div><div class="nightband"><b>${esc(dshort(d.checkIn) || 'Dates TBC')}${d.checkInTime ? ' ' + esc(d.checkInTime) : ''}${d.checkOut ? ' → ' + esc(dshort(d.checkOut)) + (d.checkOutTime ? ' ' + esc(d.checkOutTime) : '') : ''}</b>${n ? `<span class="muted">${n} night${n > 1 ? 's' : ''}</span>` : ''}</div><div class="sub">${[d.address, d.ref ? 'Reservation ' + d.ref : '', fileCount(b) ? (fileCount(b) > 1 ? fileCount(b) + ' files' : '1 file') : ''].filter(Boolean).map(esc).join(' · ')}</div></button>`; }
  return `<button class="bkc" style="--c:${(CATS[b.cat] || CATS.transport).c}" ${attrs}><div class="t">${esc(b.title)}</div><div class="sub">${esc([d.place || '', d.from && d.to ? d.from + ' → ' + d.to : '', d.depart ? dshort(d.depart) + ' ' + hm(d.depart) : (b.date ? dshort(b.date) : ''), d.ref ? 'Ref ' + d.ref : '', fileCount(b) ? (fileCount(b) > 1 ? fileCount(b) + ' tickets/files' : 'Ticket attached') : ''].filter(Boolean).join(' · '))}</div></button>`;
}
function legRow(time, place, date) { return `<span class="tm">${esc(time || '--:--')}</span><span class="pl">${esc(place || '')}</span><span class="dt">${esc(date)}</span>`; }
function bookingFromFlight(f) { return { cat: 'flight', title: [f.flightNo, f.from && f.to ? f.from + ' → ' + f.to : ''].filter(Boolean).join(' '), date: (f.depart || '').slice(0, 10), time: hm(f.depart), amount: null, cur: 'SGD', rate: null, paidBy: '', split: { mode: 'none', ids: [], custom: {} }, details: Object.fromEntries(Object.entries(f).filter(([, v]) => v)), notes: '' }; }
function bookingFromHotel(h) { return { cat: 'stay', title: h.title || 'Hotel', date: h.checkIn || '', time: '', amount: h.amount || null, cur: h.cur || 'SGD', rate: null, paidBy: h.amount ? myId() : '', split: h.amount ? { mode: 'equal', ids: [], custom: {} } : { mode: 'none', ids: [], custom: {} }, details: Object.fromEntries(Object.entries({ checkIn: h.checkIn, checkInTime: h.checkInTime, checkOut: h.checkOut, checkOutTime: h.checkOutTime, address: h.address, ref: h.ref, room: h.room }).filter(([, v]) => v)), notes: '' }; }
// Reads screenshots and/or PDFs. Hotels: everything picked is one booking, read together.
// Flights: each file can hold several legs; repeats across files are merged.
const MAX_SHOTS = 6;
const fieldsFound = h => [h.title, h.checkIn, h.checkOut, h.ref, h.amount, h.room].filter(Boolean).length;
async function scanBooking(kind, files, st, curs) {
  files = [...(files || [])].filter(f => isPdfFile(f) || (/^image\//.test(f.type || '') && !/svg/i.test(f.type))).slice(0, MAX_SHOTS);
  if (!files.length) { st.className = 'status'; st.textContent = 'Pick screenshots or PDFs.'; return []; }
  const big = files.find(f => isPdfFile(f) && f.size > MAX_PDF); if (big) { st.className = 'status'; st.textContent = `${big.name} is over 5 MB. Try a smaller PDF or screenshots.`; return []; }
  // what gets attached: each PDF as it is, each screenshot as a photo
  const pend = []; for (const f of files) pend.push(await pendFrom(f)); // same order as files
  if (!pend.some(Boolean)) { st.className = 'status'; st.textContent = 'Couldn’t open those files. Try screenshots saved as photos, or a PDF.'; return []; }
  const n = files.length, lang = ocrLang(curs || []);
  st.className = 'status busy'; st.textContent = `Reading ${n > 1 ? n + ' files' : files[0] && isPdfFile(files[0]) ? 'the PDF' : 'the screenshot'} on your phone… (first time downloads the reader)`;
  const prog = (i, all, p) => { st.textContent = all > 1 ? `Reading file ${i + 1} of ${all}… ${p}%` : `Reading… ${p}%`; };
  try {
    if (kind === 'flight') {
      const per = []; for (const f of files) per.push(await readFiles([f], lang, prog));
      let legs = mergeLegs(per.map(r => r.texts.join('\n')));
      if (!legs.length && per.some(r => r.hadImages)) { const again = []; for (const f of files) again.push(await readFiles([f], lang, prog, '3')); legs = mergeLegs(again.map(r => r.texts.join('\n'))); }
      st.className = 'status'; st.textContent = legs.length ? `Found ${legs.length} flight${legs.length > 1 ? 's' : ''}. Tap each to check the times and terminals.` : 'Couldn’t find flights in that. Try the booking PDF, clearer screenshots, or type them in.';
      return legs.map(x => ({ ...bookingFromFlight(x.l), pend: [...x.shots].map(i => pend[i]).filter(Boolean) }));
    }
    let r = await readFiles(files, lang, prog); let h = parseHotel(r.texts.join('\n'), r.big);
    if (fieldsFound(h) < 4 && r.hadImages) { const r2 = await readFiles(files, lang, prog, '3'); const h2 = parseHotel(r2.texts.join('\n'), r2.big); if (fieldsFound(h2) > fieldsFound(h)) h = h2; }
    st.className = 'status';
    const got = [h.title && 'name', h.room && 'room type', h.checkIn && 'check-in', h.checkOut && 'check-out', h.ref && 'booking no.', h.amount && 'total cost'].filter(Boolean);
    st.textContent = got.length ? `Read the ${got.join(', ')}. Tap the hotel to check everything.` : 'Couldn’t read much from that. Tap the new hotel to fill it in.';
    return [{ ...bookingFromHotel(h), pend: pend.filter(Boolean) }];
  } catch (x) { console.warn(x); st.className = 'status'; st.textContent = 'Couldn’t read those here (needs signal the first time). Please type it in.'; return []; }
}
function mergeLegs(texts) {
  const all = parseFlights(texts.join('\n')); const legs = [];
  texts.forEach((tx, i) => { for (const l of parseFlights(tx).filter(l => l.flightNo)) { const same = legs.find(x => x.l.flightNo === l.flightNo && (x.l.depart || '').slice(0, 10) === (l.depart || '').slice(0, 10)); if (same) { same.shots.add(i); for (const k in l) if (!same.l[k] && l[k]) same.l[k] = l[k]; } else legs.push({ l, shots: new Set([i]) }); } });
  for (const x of legs) { x.l.ref = x.l.ref || all[0]?.ref || ''; x.l.pnr = x.l.pnr || all[0]?.pnr || ''; }
  return legs;
}
function bookingSheet(kind, b, onSave, onDelete) {
  const add = [...((b && b.pend) || [])]; b = JSON.parse(JSON.stringify({ ...(b || {}), pend: undefined })); const d = b.details || {}; const keep = filesOf(b);
  const fields = DETAILS[kind];
  openSheet(`<form class="form" id="bf" novalidate><h2>${kind === 'flight' ? 'Flight' : kind === 'stay' ? 'Hotel' : kind === 'activity' ? 'Activity' : 'Transport'}</h2>
  ${kind !== 'flight' ? `<label>${kind === 'stay' ? 'Hotel name' : 'What'}<input name="title" value="${esc(b.title || '')}"></label>` : ''}
  <div class="row">${fields.map(([k, l, ty]) => `<label>${l}<input data-d="${k}" type="${ty || 'text'}" value="${esc(ty === 'datetime-local' ? String(d[k] || '').slice(0, 16) : d[k] || '')}" ${kind === 'flight' && (k === 'from' || k === 'to') ? 'maxlength="40" style="text-transform:uppercase"' : ''}></label>`).join('')}</div>
  ${costBox(b, kind)}
  <label>Notes<textarea name="notes" rows="2">${esc(b.notes || '')}</textarea></label><div id="batt"></div>
  <p class="err" id="berr"></p><div class="actions">${onDelete ? '<button type="button" class="btn danger" id="bdel">Remove</button>' : ''}<span class="sp"></span><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary">Save</button></div></form>`, sh => {
    const del = sh.querySelector('#bdel'); if (del) del.onclick = () => { closeSheet(); onDelete(); };
    attachEditor(sh.querySelector('#batt'), keep, add, null, null, f => !S.trip || canDelFile(f));
    sh.querySelector('#bf').onsubmit = e => {
      e.preventDefault(); const det = {}; for (const x of sh.querySelectorAll('[data-d]')) { let v = x.value.trim(); if (kind === 'flight' && (x.dataset.d === 'from' || x.dataset.d === 'to')) v = v.toUpperCase(); if (v) det[x.dataset.d] = v; }
      const title = kind === 'flight' ? [det.flightNo, det.from && det.to ? det.from + ' → ' + det.to : ''].filter(Boolean).join(' ') : (sh.querySelector('[name=title]').value.trim());
      if (!title) { sh.querySelector('#berr').textContent = kind === 'flight' ? 'Add at least the flight number.' : 'Add a name.'; return; }
      const date = kind === 'stay' ? det.checkIn || '' : (det.depart || '').slice(0, 10);
      const amt = num(sh.querySelector('[name=bamt]').value); const cost = amt > 0 ? { amount: amt, cur: sh.querySelector('[name=bcur]').value, paidBy: sh.querySelector('[name=bpaid]')?.value || '', split: whoSplit(sh) } : { amount: null, split: { mode: 'none', ids: [], custom: {} } };
      if (kind === 'stay') { const who = [...sh.querySelectorAll('[name=bwho]')]; if (who.length) det.who = who.filter(x => x.checked).map(x => x.value); if (b.details?.shareAll) det.shareAll = true; }
      closeSheet(); onSave({ cat: kind, amount: null, cur: 'SGD', rate: null, paidBy: '', split: { mode: 'none', ids: [], custom: {} }, ...b, ...cost, title, date, time: kind === 'stay' ? '' : hm(det.depart), details: det, notes: sh.querySelector('[name=notes]').value.trim(), files: keep, pend: add });
    };
  });
}
// Cost fields on a booking: total, currency, who paid and whether to split it equally between everyone.
// Hotel rooms: the cost is split between the people staying in that room. Everything else: split equally or not at all.
function whoSplit(sh) {
  const who = [...sh.querySelectorAll('[name=bwho]')];
  if (who.length) { const ids = who.filter(x => x.checked).map(x => x.value); return ids.length ? { mode: 'equal', ids, custom: {} } : { mode: 'none', ids: [], custom: {} }; }
  return sh.querySelector('[name=bsplit]')?.checked ? { mode: 'equal', ids: [], custom: {} } : { mode: 'none', ids: [], custom: {} };
}
function costBox(b, kind) {
  const curs = [...new Set([...(S.wiz ? ['SGD', ...wizCurs()] : [...curList(), 'SGD']), ...(b.cur ? [b.cur] : [])])];
  const payers = S.wiz ? [] : active(); const paid = b.paidBy || myId();
  if (kind === 'stay' && payers.length) {
    const ids = b.details?.who?.length ? b.details.who : b.split?.mode === 'equal' && b.split.ids?.length ? b.split.ids : payers.map(m => m.id);
    return `<fieldset><legend>Room cost (optional)</legend><div class="row"><label>Amount<input name="bamt" inputmode="decimal" value="${Number(b.amount) > 0 ? esc(b.amount) : ''}" placeholder="0"></label>
    <label>Currency<select name="bcur">${curs.map(c => `<option ${c === (b.cur || curs[0]) ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    <label>Paid by<select name="bpaid">${payers.map(m => `<option value="${esc(m.id)}" ${m.id === paid ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
    <p class="small" style="margin:6px 0 2px"><b>Who’s staying in this room?</b> ${b.details?.shareAll ? 'This hotel’s total is shared by everyone staying there, so the cost is shared with the other rooms.' : 'The room cost is split between them.'}</p>
    <div class="who">${payers.map(m => `<label class="tog"><input type="checkbox" name="bwho" value="${esc(m.id)}" ${ids.includes(m.id) ? 'checked' : ''}> ${esc(m.name)}</label>`).join('')}</div></fieldset>`;
  }
  return `<fieldset><legend>Total cost (optional)</legend><div class="row"><label>Amount<input name="bamt" inputmode="decimal" value="${Number(b.amount) > 0 ? esc(b.amount) : ''}" placeholder="0"></label>
    <label>Currency<select name="bcur">${curs.map(c => `<option ${c === (b.cur || curs[0]) ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    ${payers.length ? `<label>Paid by<select name="bpaid">${payers.map(m => `<option value="${esc(m.id)}" ${m.id === paid ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>` : '<p class="muted small" style="margin:0">Paid by you.</p>'}
    <label class="tog"><input type="checkbox" name="bsplit" ${!b.split || b.split.mode !== 'none' || !(Number(b.amount) > 0) ? 'checked' : ''}> Split equally between everyone</label>
    ${kind === 'stay' ? '<p class="muted small" style="margin:4px 0 0">After people join, open the room to pick who’s staying in it.</p>' : ''}</fieldset>`;
}
// in a trip: add bookings from screenshots, review, save
async function addBookingsInTrip(kind, files) {
  const st = { className: '', textContent: '' }; toast(files.length > 1 ? `Reading ${files.length} files…` : 'Reading…');
  const got = await scanBooking(kind, files, st, curList()); toast(st.textContent);
  if (!got.length) { bookingSheet(kind, {}, d => saveBooking(d)); return; }
  const review = () => openSheet(`<div class="form"><h2>Check ${got.length > 1 ? 'these' : 'this'}</h2><p class="muted small" style="margin:0">Read from your screenshots. Tap to check and fix anything, then add.</p><div class="bk" id="rv">${got.map((b, i) => bookingCard(b, `data-ri="${i}"`)).join('')}</div>
    <div class="actions"><span class="sp"></span><button class="btn" data-act="close">Cancel</button><button class="btn primary" id="radd">Add ${got.length > 1 ? 'all' : ''}</button></div></div>`, sh => {
    sh.querySelector('#rv').onclick = e => { const c = e.target.closest('[data-ri]'); if (!c) return; const i = +c.dataset.ri; bookingSheet(kind, got[i], d => { got[i] = d; review(); }, () => { got.splice(i, 1); if (got.length) review(); }); };
    sh.querySelector('#radd').onclick = async () => { closeSheet(); for (const b of got) await saveBooking(b); toast(`Added ${got.length} ${kind === 'flight' ? 'flight' : 'hotel'}${got.length > 1 ? 's' : ''}`); };
  });
  review();
}
async function saveBooking(b, id) {
  const { pend, ...d } = b; const files = [...filesOf(d), ...(await storeFiles(S.tripId, pend))];
  return S.store.setItem(S.tripId, id || null, { ...d, files, img: null, by: myId(), at: d.at || Date.now(), upd: Date.now() });
}
function utcMs(local, code) { if (!local || local.length < 16) return null; const off = AIRPORT_UTC[String(code || '').toUpperCase()]; const t = Date.parse(local.slice(0, 16) + ':00Z'); if (isNaN(t)) return null; return off == null ? Date.parse(local.slice(0, 16)) : t - off * 36e5; }
function flightSheet(it) {
  const d = it.details || {}; const fno = (d.flightNo || '').replace(/\s/g, '');
  const ap = (code, name, term, time) => `<div class="ap"><span class="tm">${esc(hm(time) || '--:--')}</span><div><b>${esc(code || '—')}${term ? ' · ' + esc(term.startsWith('T') ? 'Terminal ' + term.slice(1) : term) : ''}</b><div class="muted small">${esc(name || '')}${time ? ' · ' + esc(dlong(time.slice(0, 10))) : ''}</div></div></div>`;
  const rows = [['Booking / reservation no.', d.ref], ['Airline booking code (PNR)', d.pnr], ['Seats', d.seats], ['Cabin', d.cabin], ['Gate', d.gate]].filter(r => r[1]);
  const cost = Number(it.amount) > 0 ? fmt(Number(it.amount), it.cur) : '';
  openSheet(`<div class="form"><h2>${esc(flightHead(it))}</h2>
    ${ap(d.from, d.fromName, d.fromTerminal, d.depart)}${ap(d.to, d.toName, d.toTerminal, d.arrive)}
    <dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}${cost ? `<dt>Cost</dt><dd>${cost}</dd>` : ''}</dl>
    ${isOwner() ? `<label class="gate">Gate (fill in once it’s announced)<input id="gate" value="${esc(d.gate || '')}" maxlength="8"></label>` : ''}
    <div class="checks"><label><input type="checkbox" id="seat" ${myFl(it.id).seatDone ? 'checked' : ''}> I’ve picked my seat</label><label><input type="checkbox" id="chk" ${myFl(it.id).checkinDone ? 'checked' : ''}> I’ve checked in online</label></div>
    <p class="small muted" style="margin:0">These two ticks are just for you, on this phone.${isOwner() ? '' : ' Only the trip creator can change flight details.'}</p>
    <p class="small muted" style="margin:0">Online check-in usually opens 24–48 hours before departure. Gates are usually announced a few hours before.</p>
    <div class="row">${fno ? `<a class="btn" href="https://www.flightradar24.com/data/flights/${encodeURIComponent(fno.toLowerCase())}" target="_blank" rel="noopener">Live status & gate</a><a class="btn" href="https://www.google.com/search?q=${encodeURIComponent((d.airline || '') + ' ' + fno + ' online check in')}" target="_blank" rel="noopener">Find online check-in</a>` : ''}</div>
    <div class="row"><button class="btn" id="ics">Add to calendar</button>${isOwner() ? '<button class="btn" id="fedit">Edit or add cost</button>' : ''}</div>
    ${filesList(it)}
    <div class="actions"><span class="sp"></span><button class="btn primary" data-act="close">Done</button></div></div>`, sh => {
    wireFiles(sh, it);
    const mine = p => { setMyFl(it.id, p); if (S.view === 'trip' && S.tab === 'overview') render(); };
    sh.querySelector('#seat').onchange = e => mine({ seatDone: e.target.checked });
    sh.querySelector('#chk').onchange = e => mine({ checkinDone: e.target.checked });
    const gate = sh.querySelector('#gate'); if (gate) gate.onchange = e => { S.store.updItem(S.tripId, it.id, { details: { ...d, gate: e.target.value.trim() } }); d.gate = e.target.value.trim(); };
    sh.querySelector('#ics').onclick = () => downloadICS(it);
    const fe = sh.querySelector('#fedit'); if (fe) fe.onclick = () => { closeSheet(); editItem(it); };
  });
}
const staying = it => { const sp = it.split || {}; if (!(Number(it.amount) > 0) && sp.mode !== 'equal') return ''; if (sp.mode === 'none') return 'Not split'; return sp.mode === 'equal' && sp.ids?.length ? sp.ids.map(nameOf).join(', ') : 'Everyone'; };
const roomWho = r => r.details?.who?.length ? r.details.who : (r.split?.mode === 'equal' && r.split.ids?.length ? r.split.ids : active().map(m => m.id));
const hotelShared = g => g.rooms.length > 1 && g.rooms.every(r => r.details?.shareAll);
// Apply the hotel's choice to every room: by room (each room's people) or the whole total shared by everyone staying there.
async function setHotelMode(g, all) {
  if (!g.rooms.every(canEditItem)) return toast('Only the trip creator, or whoever added all these rooms, can change this.');
  const everyone = [...new Set(g.rooms.flatMap(roomWho))];
  for (const r of g.rooms) {
    const who = roomWho(r); const ids = all ? everyone : who;
    await S.store.updItem(S.tripId, r.id, { details: { ...(r.details || {}), who, shareAll: !!all }, split: Number(r.amount) > 0 ? { mode: 'equal', ids, custom: {} } : r.split || { mode: 'none', ids: [], custom: {} } });
  }
  toast(all ? 'The hotel total is now shared by everyone staying there.' : 'Each room is now split between the people in it.');
}
const itemLabel = i => (i.title || CATS[i.cat]?.l || '') + (i.cat === 'stay' && i.details?.room ? ' · ' + i.details.room : '');
// One card per hotel, with each room type booked under it.
const hotelKey = s => (s.title || 'hotel').toLowerCase().replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]+/g, '');
function hotelGroups(stays) { const gs = []; for (const s of stays) { let g = gs.find(g => g.k === hotelKey(s)); if (!g) gs.push(g = { k: hotelKey(s), rooms: [] }); g.rooms.push(s); } return gs; }
function hotelGroupCard(g) {
  const r0 = g.rooms[0], ds = g.rooms.map(r => r.details || {}); const ins = ds.map(d => d.checkIn).filter(Boolean).sort(), outs = ds.map(d => d.checkOut).filter(Boolean).sort();
  const first = ds.find(d => d.checkIn === ins[0]) || {}, last = ds.find(d => d.checkOut === outs[outs.length - 1]) || {};
  const n = nights(ins[0], outs[outs.length - 1]); const addr = ds.map(d => d.address).find(Boolean) || '';
  const totals = {}; for (const r of g.rooms) if (Number(r.amount) > 0) totals[r.cur] = (totals[r.cur] || 0) + Number(r.amount);
  const sameDates = r => (r.details?.checkIn || '') === (ins[0] || '') && (r.details?.checkOut || '') === (outs[outs.length - 1] || '');
  return `<div class="hgroup"><div class="hg-h"><div class="t">${esc(r0.title || 'Hotel')}</div>
    <div class="nightband"><b>${esc(dshort(ins[0]) || 'Dates TBC')}${first.checkInTime ? ' ' + esc(first.checkInTime) : ''}${outs.length ? ' → ' + esc(dshort(outs[outs.length - 1])) + (last.checkOutTime ? ' ' + esc(last.checkOutTime) : '') : ''}</b>${n ? `<span>${n} night${n > 1 ? 's' : ''}</span>` : ''}</div>
    ${addr ? `<div class="sub">${esc(addr)}</div>` : ''}</div>
    ${g.rooms.map(r => `<button class="hg-room" data-act="hotel" data-id="${esc(r.id)}"><span class="rt">${esc(r.details?.room || 'Room')}${sameDates(r) ? '' : ` <span class="muted">${esc(dshort(r.details?.checkIn))}–${esc(dshort(r.details?.checkOut))}</span>`}</span>
      <span class="rw">${esc((r.details?.shareAll ? roomWho(r).map(nameOf).join(', ') : staying(r)) || (r.details?.ref ? 'No. ' + r.details.ref : 'Tap to add cost and who’s staying'))}${filesOf(r).length ? ' · ' + filesOf(r).length + ' file' + (filesOf(r).length > 1 ? 's' : '') : ''}</span>
      <span class="ra">${Number(r.amount) > 0 ? esc(fmt(Number(r.amount), r.cur)) : ''}</span></button>`).join('')}
    ${g.rooms.length > 1 ? `<div class="hg-mode"><div class="seg">${[['room', 'Split by room'], ['all', 'Share hotel total']].map(([v, l]) => `<button type="button" data-act="hmode" data-v="${v}" data-id="${esc(r0.id)}" class="${(v === 'all') === hotelShared(g) ? 'on' : ''}">${l}</button>`).join('')}</div>
      <p class="muted small" style="margin:6px 0 0">${hotelShared(g) ? (() => { const ppl = [...new Set(g.rooms.flatMap(roomWho))]; return `All rooms added up and shared equally by ${esc(ppl.map(nameOf).join(', '))}${Object.keys(totals).length ? ' (' + Object.entries(totals).map(([c, v]) => esc(fmt(v / Math.max(1, ppl.length), c))).join(' + ') + ' each)' : ''}.`; })() : 'Each room’s cost is split between the people staying in it.'}</p></div>` : ''}
    <div class="hg-f"><span>${g.rooms.length} room${g.rooms.length > 1 ? 's' : ''}${Object.keys(totals).length ? ' · Total ' + Object.entries(totals).map(([c, v]) => esc(fmt(v, c))).join(' + ') : ''}</span><button class="linkbtn" data-act="addroom" data-id="${esc(r0.id)}">+ Add room</button></div></div>`;
}
function hotelSheet(it) {
  const d = it.details || {}; const n = nights(d.checkIn, d.checkOut);
  const rows = [['Check-in', d.checkIn ? dlong(d.checkIn) + (d.checkInTime ? ', from ' + d.checkInTime : '') : ''], ['Check-out', d.checkOut ? dlong(d.checkOut) + (d.checkOutTime ? ', by ' + d.checkOutTime : '') : ''], ['Nights', n || ''], ['Address', d.address], ['Reservation no.', d.ref], ['Room type', d.room], ['Staying', staying(it)], ['Phone', d.phone], ['Cost', Number(it.amount) > 0 ? fmt(Number(it.amount), it.cur) + (it.paidBy ? ', paid by ' + nameOf(it.paidBy) : '') : ''], ['Notes', it.notes]].filter(r => r[1]);
  const q = encodeURIComponent([it.title, d.address].filter(Boolean).join(' '));
  openSheet(`<div class="form"><h2>${esc(it.title)}</h2><dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <div class="row"><a class="btn" href="https://www.google.com/maps/search/?api=1&query=${q}" target="_blank" rel="noopener">Open in Maps</a>${canEditItem(it) ? '<button class="btn" id="hedit">Edit or add cost</button>' : ''}</div>${canEditItem(it) ? '' : lockNote(it)}
    ${filesList(it)}
    <div class="actions"><span class="sp"></span><button class="btn primary" data-act="close">Done</button></div></div>`, sh => { wireFiles(sh, it); const e = sh.querySelector('#hedit'); if (e) e.onclick = () => { closeSheet(); editItem(it); }; });
}
function transportSheet(it) {
  const d = it.details || {};
  const rows = [['Place', d.place], ['From', d.from], ['To', d.to], [it.cat === 'activity' ? 'When' : 'Departs', d.depart ? dlong(d.depart.slice(0, 10)) + ' ' + hm(d.depart) : (it.date ? dlong(it.date) + (it.time ? ' ' + it.time : '') : '')], ['Booking ref', d.ref], ['Cost', Number(it.amount) > 0 ? fmt(Number(it.amount), it.cur) : ''], ['Notes', it.notes]].filter(r => r[1]);
  openSheet(`<div class="form"><h2>${esc(it.title || CATS[it.cat]?.l || 'Transport')}</h2><dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${filesList(it) || (canEditItem(it) ? '<p class="muted small" style="margin:0">No ticket attached. Tap Edit to add a PDF or screenshot.</p>' : '')}${canEditItem(it) ? '' : lockNote(it)}
    <div class="actions">${canEditItem(it) ? '<button class="btn" id="tedit">Edit, add ticket or cost</button>' : ''}<span class="sp"></span><button class="btn primary" data-act="close">Done</button></div></div>`, sh => { wireFiles(sh, it); const e = sh.querySelector('#tedit'); if (e) e.onclick = () => { closeSheet(); editItem(it); }; });
}
function downloadICS(it) {
  const d = it.details || {}; const s = utcMs(d.depart, d.from); if (s == null) { toast('Add the departure time first.'); return; }
  const e = utcMs(d.arrive, d.to) || s + 2 * 36e5; const z = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const txt = v => String(v || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const name = flightHead(it);
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Splitwiser//EN', 'BEGIN:VEVENT', 'UID:' + it.id + '@splitwiser', 'DTSTAMP:' + z(Date.now()), 'DTSTART:' + z(s), 'DTEND:' + z(e),
    'SUMMARY:' + txt(`${name} ${d.from || ''}→${d.to || ''}`), 'LOCATION:' + txt([d.fromName || d.from, d.fromTerminal].filter(Boolean).join(' ')),
    'DESCRIPTION:' + txt([d.ref && 'Booking ' + d.ref, d.pnr && 'PNR ' + d.pnr, d.seats && 'Seats ' + d.seats].filter(Boolean).join('\n')),
    'BEGIN:VALARM', 'TRIGGER:-PT24H', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(`Online check-in for ${name} should be open. Check in and pick seats.`), 'END:VALARM',
    'BEGIN:VALARM', 'TRIGGER:-PT3H', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(`Head to the airport for ${name}`), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = (d.flightNo || 'flight').replace(/\W/g, '') + '.ics'; document.body.appendChild(a); a.click(); a.remove();
}
function viewItem(it) {
  if (it.cat === 'flight') return flightSheet(it); if (it.cat === 'stay') return hotelSheet(it); if (it.cat === 'transport' || it.cat === 'activity') return transportSheet(it);
  const amt = Number(it.amount); const sgd = toSGD(amt, it.cur, it.rate); const sp = it.split || {};
  const who = sp.mode === 'none' ? 'Not split' : sp.mode === 'custom' ? Object.keys(sp.custom || {}).filter(k => Number(sp.custom[k])).map(nameOf).join(', ') : (sp.ids?.length ? sp.ids : active().map(m => m.id)).map(nameOf).join(', ');
  const rows = [['Category', CATS[it.cat]?.l || 'Other'], ['Date', it.date ? dlong(it.date) + (it.time ? ' ' + it.time : '') : ''], ['Amount', amt > 0 ? fmt(amt, it.cur) + (it.cur && it.cur !== 'SGD' && sgd != null ? ' ≈ ' + fmt(sgd, 'SGD') : '') : ''],
    ['Paid by', it.paidBy ? nameOf(it.paidBy) : ''], ['Split between', who], ['Notes', it.notes]].filter(r => r[1]);
  openSheet(`<div class="form"><h2>${esc(it.title || CATS[it.cat]?.l || 'Entry')}</h2><dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${filesList(it)}${lockNote(it)}
    <div class="actions"><span class="sp"></span><button class="btn primary" data-act="close">Done</button></div></div>`, sh => wireFiles(sh, it));
}
function editItem(it) { if (!canEditItem(it)) return viewItem(it); S.back = S.tab; S.edit = it; S.tab = 'log'; ls.set('tt-tab', 'log'); render(); scrollTo(0, 0); }

/* ---------- Overview ---------- */
function reminders(flights) {
  const now = Date.now(); const out = [];
  for (const f of flights) {
    const d = f.details || {}; const t = utcMs(d.depart, d.from); if (t == null || t < now) continue; const h = (t - now) / 36e5; const n = flightHead(f);
    const my = myFl(f.id); if (h <= 48 && !my.checkinDone) out.push(`<b>Check in online for ${esc(n)}</b>: departs ${esc(dshort(d.depart))} ${esc(hm(d.depart))}${d.fromTerminal ? ' from ' + esc(d.fromTerminal) : ''}. Online check-in is usually open now.`);
    else if (h <= 24 * 7 && !my.seatDone) out.push(`<b>Pick your seats for ${esc(n)}</b> (departs ${esc(dshort(d.depart))}).`);
  }
  return out.slice(0, 3);
}
function overviewView() {
  const { total, byCur, missing, cats, b } = ledger(); const mem = active();
  const its = expenses(); const key = i => (i.details?.depart || itemDate(i)) + (i.time || '');
  const flights = its.filter(i => i.cat === 'flight').sort((a, c) => key(a).localeCompare(key(c)));
  const trans = its.filter(i => i.cat === 'transport').sort((a, c) => key(a).localeCompare(key(c)));
  const acts = its.filter(i => i.cat === 'activity').sort((a, c) => key(a).localeCompare(key(c)));
  const stays = its.filter(i => i.cat === 'stay').sort((a, c) => itemDate(a).localeCompare(itemDate(c)));
  const me = myId(); const mine = me && b[me] ? b[me].share : null;
  let h = '';
  if (isOwner() && S.requests.length) h += `<button class="note wide" data-tab="trip">${S.requests.length} ${S.requests.length > 1 ? 'people are' : 'person is'} asking to join. Tap to review.</button>`;
  for (const r of reminders(flights)) h += `<div class="remind">${r}</div>`;
  h += `<div class="hero"><span class="muted small">Total spent so far</span><div class="big">${fmt(total, 'SGD')}</div>
  <div class="cur">${Object.entries(byCur).map(([c, v]) => `<span>${esc(fmt(v, c))}</span>`).join('') || '<span>Nothing logged yet</span>'}</div>
  <div class="stats"><div class="stat"><span class="muted small">Per person (avg)</span><b>${fmt(mem.length ? total / mem.length : 0, 'SGD')}</b></div><div class="stat"><span class="muted small">${mine != null ? 'Your share' : 'Entries'}</span><b>${mine != null ? fmt(mine, 'SGD') : its.filter(i => Number(i.amount) > 0).length}</b></div></div>
  ${missing ? `<p class="small" style="color:var(--neg);margin:10px 0 0">${missing} entr${missing > 1 ? 'ies have' : 'y has'} no exchange rate, so not counted.</p>` : ''}</div>`;
  h += `<div class="sech"><h2>Flights</h2>${isOwner() ? `<label class="linkbtn">+ Screenshots/PDF<input type="file" accept="image/*,application/pdf" multiple hidden data-scan="flight"></label><button class="linkbtn" data-act="addbk" data-k="flight">+ Type</button>` : '<span class="muted small">Set by the trip creator</span>'}</div>`;
  h += flights.length ? `<div class="bk">${flights.map(f => bookingCard(f, `data-act="flight" data-id="${esc(f.id)}"`)).join('')}</div>` : `<div class="empty">No flights yet.${isOwner() ? '' : ' The trip creator adds them.'}</div>`;
  h += `<div class="sech"><h2>Trains & transport</h2><button class="linkbtn" data-act="addbk" data-k="transport">+ Add</button></div>`;
  h += trans.length ? `<div class="bk">${trans.map(f => bookingCard(f, `data-act="transport" data-id="${esc(f.id)}"`)).join('')}</div>` : `<div class="empty">No trains or transfers yet. Add one with its PDF or screenshot ticket.</div>`;
  h += `<div class="sech"><h2>Activities & tickets</h2><button class="linkbtn" data-act="addbk" data-k="activity">+ Add</button></div>`;
  h += acts.length ? `<div class="bk">${acts.map(f => bookingCard(f, `data-act="activity" data-id="${esc(f.id)}"`)).join('')}</div>` : `<div class="empty">No activities yet. Add one with its PDF or screenshot ticket, e.g. a theme park, museum or show.</div>`;
  h += `<div class="sech"><h2>Hotels</h2><label class="linkbtn">+ Screenshots/PDF<input type="file" accept="image/*,application/pdf" multiple hidden data-scan="stay"></label><button class="linkbtn" data-act="addbk" data-k="stay">+ Type</button></div>`;
  h += stays.length ? `<div class="bk">${hotelGroups(stays).map(hotelGroupCard).join('')}</div>` : `<div class="empty">No hotels yet. Add each booking (PDF or screenshots); different room types at the same hotel are grouped together.</div>`;
  const ck = Object.keys(CATS).filter(k => cats[k] > 0);
  if (ck.length) { const mx = Math.max(...ck.map(k => cats[k])); h += `<h2>Where it went</h2><div class="bars">${ck.sort((a, c) => cats[c] - cats[a]).map(k => `<div class="bar" style="--c:${CATS[k].c}"><span>${CATS[k].l}</span><i style="width:${Math.max(2, cats[k] / mx * 100)}%"></i><b>${fmt(cats[k], 'SGD')}</b></div>`).join('')}</div>`; }
  return h + '<p style="height:8px"></p>';
}

/* ---------- Statement ---------- */
function statementView() {
  const f = S.stmt;
  return `<div class="filters"><select id="sf-who" aria-label="Person"><option value="">Everyone</option>${members().map(m => `<option value="${esc(m.id)}" ${f.who === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
  <select id="sf-cat" aria-label="Category"><option value="">All categories</option>${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${f.cat === k ? 'selected' : ''}>${c.l}</option>`).join('')}<option value="payment" ${f.cat === 'payment' ? 'selected' : ''}>Transfers</option></select>
  <input id="sf-q" type="search" placeholder="Search entries" value="${esc(f.q)}"></div>
  <div class="actions" style="margin-top:6px"><span class="small muted" id="sf-count"></span><span class="sp"></span><label class="tog small"><input type="checkbox" id="sf-sgd" ${S.showSGD ? 'checked' : ''}> SGD</label><button class="linkbtn" id="sf-order">${f.newest ? 'Newest first' : 'Oldest first'}</button></div>
  <div class="stmt" id="stmt"></div>`;
}
function wireStatement() {
  const f = S.stmt; const draw = () => { $('#stmt').innerHTML = statementRows(); };
  $('#sf-who').onchange = e => { f.who = e.target.value; draw(); }; $('#sf-cat').onchange = e => { f.cat = e.target.value; draw(); };
  $('#sf-q').oninput = e => { f.q = e.target.value; draw(); }; $('#sf-order').onclick = e => { f.newest = !f.newest; e.target.textContent = f.newest ? 'Newest first' : 'Oldest first'; draw(); };
  $('#sf-sgd').onchange = e => { S.showSGD = e.target.checked; draw(); };
  draw();
}
function involved(i) { return i.cat === 'payment' ? [i.from, i.to] : [i.paidBy, ...(i.split?.mode === 'custom' ? Object.keys(i.split.custom || {}) : (i.split?.ids || []))]; }
function statementRows() {
  const f = S.stmt; const q = f.q.trim().toLowerCase();
  const rows = S.items.filter(i => {
    if (f.cat === 'payment') { if (i.cat !== 'payment') return false; } else if (i.cat === 'payment') return false;
    if (f.cat && f.cat !== 'payment' && i.cat !== f.cat) return false;
    if (i.cat !== 'payment' && !(Number(i.amount) > 0)) return false;
    if (f.who && !involved(i).includes(f.who)) return false;
    if (q && !(String(i.title || '') + ' ' + String(i.notes || '') + ' ' + (CATS[i.cat]?.l || '')).toLowerCase().includes(q)) return false;
    return true;
  });
  rows.sort((a, c) => (itemDate(a) + (a.time || '') + String(a.at || '')).localeCompare(itemDate(c) + (c.time || '') + String(c.at || '')));
  let run = 0; const dayEnd = {}; const withRun = rows.map(i => { const s = i.cat === 'payment' ? Number(i.amount) : toSGD(Number(i.amount), i.cur, i.rate); if (i.cat !== 'payment' && s != null) run += s; dayEnd[itemDate(i)] = run; return { i, s }; });
  const total = run; if (f.newest) withRun.reverse(); const filtered = f.who || f.cat || f.q;
  const cnt = $('#sf-count'); if (cnt) cnt.textContent = `${rows.length} entr${rows.length === 1 ? 'y' : 'ies'}`;
  if (!rows.length) return `<div class="empty" style="margin-top:12px">${S.items.length ? 'Nothing matches.' : 'No spending logged yet. Tap Log to add the first one.'}</div>`;
  let h = '', last = null;
  for (const { i, s } of withRun) {
    const d = itemDate(i); if (d !== last) { h += `<div class="dayh"><span>${esc(dlong(d))}</span>${filtered ? '' : `<span>${fmt(dayEnd[d], 'SGD')} to date</span>`}</div>`; last = d; }
    if (i.cat === 'payment') { h += `<button class="tx pay" data-act="payinfo" data-id="${esc(i.id)}"><span class="d">${esc(nameOf(i.from))} paid ${esc(nameOf(i.to))}</span><span class="a">${fmt(Number(i.amount), 'SGD')}</span><span class="m">Transfer</span><span class="s"></span></button>`; continue; }
    const sp = i.split || {}; const n = sp.mode === 'custom' ? Object.values(sp.custom || {}).filter(v => Number(v) > 0).length : (sp.ids?.length || active().length);
    const who = sp.mode === 'none' ? 'Not split' : `${nameOf(i.paidBy)} paid · ${sp.mode === 'custom' ? 'custom split' : 'split ' + n}`;
    h += `<button class="tx" data-act="edit" data-id="${esc(i.id)}" style="--c:${(CATS[i.cat] || CATS.other).c}"><span class="d"><span class="tag"></span>${esc(itemLabel(i))}</span><span class="a">${fmt(Number(i.amount), i.cur)}</span>
    <span class="m">${esc((CATS[i.cat] || CATS.other).l)} · ${esc(who)}${filesOf(i).length ? ' · ' + (filesOf(i).length > 1 ? filesOf(i).length + ' files' : filesOf(i)[0].mime === 'application/pdf' ? 'PDF' : 'photo') : ''}</span><span class="s">${i.cur !== 'SGD' && S.showSGD ? (s == null ? 'no rate' : '≈ ' + fmt(s, 'SGD')) : ''}</span></button>`;
  }
  return h + (f.cat === 'payment' ? '' : `<div class="tot"><span>${filtered ? 'Total shown' : 'Trip total'}</span><span>${fmt(total, 'SGD')}</span></div>`);
}

/* ---------- Owes ---------- */
function owesView() {
  const { b, missing, total } = ledger(); const tx = settle(b);
  let h = '<h2>Who owes whom</h2><p class="small muted" style="margin:-4px 0 10px">Everything so far, in SGD. Settle these once the trip ends.</p>';
  h += tx.length ? `<div class="settle">${tx.map(x => `<div class="tix"><div class="who">${esc(nameOf(x.from))}<span>pays</span>${esc(nameOf(x.to))}</div><div class="amt">${fmt(x.amount, 'SGD')}</div><button class="btn" data-act="settle" data-from="${esc(x.from)}" data-to="${esc(x.to)}" data-amt="${x.amount}">Mark as paid</button></div>`).join('')}</div>`
    : `<div class="square">${expenses().some(i => Number(i.amount) > 0) ? 'Everyone is square.' : 'Nothing owed yet.'}</div>`;
  if (missing) h += `<div class="note">${missing} entr${missing > 1 ? 'ies are' : 'y is'} left out because the currency has no rate.</div>`;
  h += `<div class="row" style="margin-top:12px"><button class="btn" data-act="copysum">Copy summary</button><button class="btn" data-act="sharesum">Share summary</button></div>`;
  h += `<h2>Each person</h2><table><thead><tr><th>Name</th><th>Paid</th><th>Share</th><th>Balance</th></tr></thead><tbody>${members().filter(m => !m.left || Math.abs(b[m.id].net) > 0.004 || b[m.id].paid).map(m => { const x = b[m.id]; const n = r2(x.net); return `<tr><td>${esc(m.name)}${m.left ? ' <span class="muted">(left)</span>' : ''}</td><td>${fmt(x.paid, 'SGD')}</td><td>${fmt(x.share, 'SGD')}</td><td class="${n > 0.004 ? 'pos' : n < -0.004 ? 'neg' : ''}">${n > 0.004 ? 'gets ' + fmt(n, 'SGD') : n < -0.004 ? 'owes ' + fmt(-n, 'SGD') : 'square'}</td></tr>`; }).join('')}</tbody></table>
  <p class="small muted">Trip spend ${fmt(total, 'SGD')}. Rates: ${esc(Object.entries(S.trip.rates || {}).map(([c, r]) => `1 SGD = ${r} ${c}`).join(', ') || 'SGD only')}.</p>`;
  return h;
}
function summaryText() {
  const { b, total, missing } = ledger(); const tx = settle(b);
  return [`${S.trip.name} — settle-up (SGD)`, `Trip spend: ${fmt(total, 'SGD')}`, '', ...(tx.length ? tx.map(x => `${nameOf(x.from)} pays ${nameOf(x.to)} ${fmt(x.amount, 'SGD')}`) : ['Everyone is square.']), '',
    ...members().map(m => { const x = b[m.id]; const n = r2(x.net); return `${m.name}: paid ${fmt(x.paid, 'SGD')}, share ${fmt(x.share, 'SGD')}, ${n > 0.004 ? 'gets ' + fmt(n, 'SGD') : n < -0.004 ? 'owes ' + fmt(-n, 'SGD') : 'square'}`; }),
    `Rates: ${Object.entries(S.trip.rates || {}).map(([c, r]) => `1 SGD = ${r} ${c}`).join(', ') || 'SGD only'}`,
    ...(missing ? [`(${missing} entr${missing > 1 ? 'ies' : 'y'} left out: no exchange rate)`] : [])].join('\n');
}

/* ---------- People & trip settings ---------- */
function peopleView() {
  const t = S.trip; const own = isOwner(); const act = active();
  let h = '';
  if (own && S.requests.length) h += `<h2>Asking to join</h2><div class="bk">${S.requests.map(r => `<div class="req"><div><b>${esc(r.name)}</b><div class="muted small">Asked ${esc(new Date(r.at || 0).toLocaleString('en-SG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</div></div><div class="actions"><button class="btn" data-act="decline" data-u="${esc(r.uid)}">Decline</button><button class="btn primary" data-act="approve" data-u="${esc(r.uid)}">Approve</button></div></div>`).join('')}</div>`;
  if (own) h += `<h2>Invite</h2><p class="small muted" style="margin:0 0 8px">Send the link, then the password in a separate message. You approve everyone who asks.</p>
    <div class="code">${esc(inviteLink(t.id))}</div><div class="pwrow"><span class="muted small">Password</span><b id="pwv">${S.pw ? esc(S.pw) : '••••••'}</b><button class="linkbtn" data-act="showpw">${S.pw ? 'Change' : 'Show'}</button></div>
    <div class="row"><button class="btn red" data-act="share">Share invite link</button><button class="btn" data-act="copycode">Copy code</button></div>`;
  h += `<h2>People <span class="muted small">${act.length} of ${Number(t.pax) || 0}</span></h2><div class="people">${members().map(m => {
    const tag = m.uid === t.owner ? 'Trip creator' : m.left ? 'Removed' : m.uid ? 'Joined' : 'Added by creator (no app)';
    return `<div class="person ${m.left ? 'gone' : ''}"><div><b>${esc(m.name)}</b>${m.uid === S.uid ? ' <span class="muted small">(you)</span>' : ''}<div class="muted small">${tag}</div></div>${own && m.uid !== t.owner ? `<div class="actions"><button class="linkbtn" data-act="rename" data-id="${esc(m.id)}">Rename</button>${m.left ? '' : `<button class="linkbtn danger" data-act="kick" data-id="${esc(m.id)}">Remove</button>`}</div>` : ''}</div>`;
  }).join('')}</div>`;
  if (own) h += `<div class="row" style="margin-top:10px"><button class="btn" data-act="addperson" ${act.length >= t.pax ? 'disabled' : ''}>Add someone without the app</button><button class="btn" data-act="tripedit">Trip details & currencies</button></div>${act.length >= t.pax ? '<p class="small muted">The trip is full. Raise the number of people in Trip details to add more.</p>' : ''}`;
  h += `<h2>Currencies</h2><p class="small">${esc(Object.entries(t.rates || {}).map(([c, r]) => `1 SGD = ${r} ${c}`).join(' · ') || 'SGD only')}</p>`;
  if (own) h += `<h2>Records</h2><p class="small muted" style="margin:0 0 8px">Download everything: statement, who owes whom, flights and hotels.</p><div class="row"><button class="btn" data-act="pdf">Download PDF</button><button class="btn" data-act="xlsx">Download Excel</button></div><p class="status" id="expst" style="margin-top:6px"></p>
    <h2>Photos & files</h2><p class="small muted" style="margin:0 0 8px">Only people in this trip can open its receipt photos, screenshots and PDF tickets. ${t.filesUntil ? `They’re deleted automatically on <b>${esc(dlong(new Date(t.filesUntil).toISOString().slice(0, 10)))}</b>, 1 year after the trip ends.` : 'Add an end date in Trip details so they’re deleted automatically 1 year after the trip.'} Entries, amounts and who owes whom are kept. Downloads are saved on your phone, not online.</p>
    <div class="row"><button class="btn" data-act="zipfiles" ${S.items.some(i => filesOf(i).length) ? '' : 'disabled'}>Download all photos & files (.zip)</button><button class="btn danger" data-act="delphotos" ${S.items.some(i => filesOf(i).length) ? '' : 'disabled'}>Delete them all now</button></div><p class="status" id="zipst" style="margin-top:6px"></p>`;
  h += `<h2>This phone</h2><div class="actions"><button class="linkbtn" data-act="home">Switch trip</button><button class="linkbtn" data-act="forget" data-id="${esc(t.id)}">Remove trip from this phone</button>${own ? '<button class="linkbtn danger" data-act="deltrip">Delete trip for everyone</button>' : ''}</div>`;
  return h;
}
function approveSheet(r) {
  const t = S.trip; const act = active(); const slots = members().filter(m => !m.uid || m.left);
  const full = act.length >= t.pax;
  openSheet(`<form class="form" id="af"><h2>Approve ${esc(r.name)}?</h2>
    <label>Add them as<select name="as">${full ? '' : `<option value="">A new person: ${esc(r.name)}</option>`}${slots.map(m => `<option value="${esc(m.id)}">${esc(m.name)} (${m.left ? 'removed before' : 'already on the trip, no app'})</option>`).join('')}</select></label>
    <p class="muted small" style="margin:0">Pick an existing name if this is someone rejoining on a new phone, or a person you added earlier.</p>
    ${full && !slots.length ? '<p class="err">The trip is full. Raise the number of people in Trip details first.</p>' : ''}
    <p class="err" id="aerr"></p><div class="actions"><span class="sp"></span><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" ${full && !slots.length ? 'disabled' : ''}>Approve</button></div></form>`, sh => {
    sh.querySelector('#af').onsubmit = e => {
      e.preventDefault(); const as = e.target.elements.as.value; let mem = members().map(m => ({ ...m }));
      if (as) { const m = mem.find(x => x.id === as); if (m.uid && !m.left && m.uid !== r.uid) { sh.querySelector('#aerr').textContent = 'That person already has the app.'; return; } m.uid = r.uid; delete m.left; }
      else { if (act.length >= t.pax) { sh.querySelector('#aerr').textContent = 'The trip is full.'; return; } mem.push({ id: 'p' + uid(), name: r.name.slice(0, 40), uid: r.uid }); }
      const uids = [...new Set([...(t.memberUids || []), r.uid])];
      if (uids.length > t.pax) { sh.querySelector('#aerr').textContent = 'The trip is full. Raise the number of people first.'; return; }
      S.store.updTrip(t.id, { members: mem, memberUids: uids }); S.store.setRequest(t.id, r.uid, 'approved'); closeSheet(); toast(`${r.name} can now see and add to the trip`);
    };
  });
}
function kick(id) {
  const t = S.trip; const m = members().find(x => x.id === id); if (!m) return;
  openSheet(`<div class="form"><h2>Remove ${esc(m.name)}?</h2><p style="margin:0">They lose access straight away.${S.items.some(i => involved(i).includes(id)) ? ' Their past entries stay, so the balances still add up.' : ''}</p><div class="actions"><span class="sp"></span><button class="btn" data-act="close">Cancel</button><button class="btn danger" id="kgo">Remove</button></div></div>`, sh => {
    sh.querySelector('#kgo').onclick = () => {
      const used = S.items.some(i => involved(i).includes(id));
      const mem = used ? members().map(x => x.id === id ? { ...x, uid: null, left: true } : x) : members().filter(x => x.id !== id);
      S.store.updTrip(t.id, { members: mem, memberUids: (t.memberUids || []).filter(u => u !== m.uid) });
      if (m.uid) S.store.delRequest(t.id, m.uid); closeSheet(); toast(`${m.name} removed`);
    };
  });
}
function tripEditSheet() {
  const t = S.trip; const e = { countries: [...(t.countries || [])], rates: { ...(t.rates || {}) }, pax: t.pax, q: '' };
  const curs = () => [...new Set([...e.countries.map(c => COUNTRIES.find(x => x.c === c)?.cur), ...Object.keys(e.rates)].filter(c => c && c !== 'SGD'))];
  openSheet(`<form class="form" id="te" novalidate><h2>Trip details</h2><label>Trip name<input name="name" value="${esc(t.name)}" maxlength="60"></label>
    <div class="row"><label>Start<input type="date" name="start" value="${esc(t.start || '')}"></label><label>End<input type="date" name="end" value="${esc(t.end || '')}"></label></div>
    <label>Number of people</label><div class="stepper"><button type="button" class="x" data-d="-1">−</button><b id="paxn">${e.pax}</b><button type="button" class="x" data-d="1">+</button></div>
    <fieldset><legend>Countries</legend><input id="cq" type="search" placeholder="Search countries"><div class="chipgrid" id="cgrid"></div></fieldset>
    <fieldset><legend>Currencies</legend><div id="crates" class="form"></div><button type="button" class="linkbtn" id="rfetch">Use today’s rates</button><p class="small muted" id="cnote" style="margin:0"></p></fieldset>
    <p class="confirm" id="tconf" hidden></p><p class="err" id="terr"></p><div class="actions"><span class="sp"></span><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" id="tsave">Save</button></div></form>`, sh => {
    const q = s => sh.querySelector(s);
    const grid = () => { const s = q('#cq').value.trim().toLowerCase(); q('#cgrid').innerHTML = COUNTRIES.filter(c => e.countries.includes(c.c) || (s && c.n.toLowerCase().includes(s))).map(c => `<button type="button" class="${e.countries.includes(c.c) ? 'on' : ''}" data-c="${c.c}">${esc(c.n)} <span>${c.cur}</span></button>`).join(''); };
    const rates = () => { q('#crates').innerHTML = curs().map(c => `<div class="crow"><b>${c}</b><span>1 SGD =</span><input data-r="${c}" inputmode="decimal" value="${esc(e.rates[c] ?? '')}" aria-label="${c} rate"><span></span></div>`).join('') || '<p class="muted small" style="margin:0">SGD only.</p>'; };
    q('.stepper').onclick = ev => { const b = ev.target.closest('[data-d]'); if (!b) return; e.pax = Math.max(Math.max(1, active().length, (t.memberUids || []).length), Math.min(50, e.pax + +b.dataset.d)); q('#paxn').textContent = e.pax; };
    q('#cq').oninput = grid; q('#cgrid').onclick = ev => { const b = ev.target.closest('[data-c]'); if (!b) return; const c = b.dataset.c; e.countries = e.countries.includes(c) ? e.countries.filter(x => x !== c) : [...e.countries, c]; grid(); rates(); };
    q('#crates').oninput = ev => { const r = ev.target.dataset.r; if (r) e.rates[r] = num(ev.target.value); };
    q('#rfetch').onclick = async () => { q('#cnote').textContent = 'Getting today’s rates…'; const r = await fetchRates(curs()); if (r) { Object.assign(e.rates, r.rates); q('#cnote').textContent = r.note + ' Changing a rate updates every entry that uses it.'; rates(); } else q('#cnote').textContent = 'Couldn’t get rates right now.'; };
    grid(); rates();
    q('#te').onsubmit = ev => {
      ev.preventDefault(); const f = ev.target; const name = f.elements.name.value.trim(); if (!name) { q('#terr').textContent = 'Give the trip a name.'; return; }
      const rs = {}; for (const c of curs()) { if (!(e.rates[c] > 0)) { q('#terr').textContent = `Add a rate for ${c}.`; return; } rs[c] = e.rates[c]; }
      const start = f.elements.start.value || '', end = f.elements.end.value || ''; const fu = filesUntilFor(end);
      if (start && end && end < start) { q('#terr').textContent = 'The end date is before the start date.'; return; }
      const ch = []; if (start !== (t.start || '') || end !== (t.end || '')) ch.push(`Dates: ${drange(t.start, t.end) || 'not set'} → ${drange(start, end) || 'not set'}`);
      if (e.pax !== t.pax) ch.push(`Number of people: ${t.pax} → ${e.pax}`);
      if (ch.length && e.confirmed !== ch.join('|')) {
        e.confirmed = ch.join('|'); const c = q('#tconf'); c.hidden = false; q('#terr').textContent = '';
        c.innerHTML = `<b>Please confirm</b><br>${ch.map(esc).join('<br>')}<br><span class="muted small">Everyone in the trip will see the change.</span>`; q('#tsave').textContent = 'Confirm and save'; return;
      }
      S.store.updTrip(t.id, { name, start, filesUntil: fu, filesWiped: fu && Date.now() > fu ? !!t.filesWiped : false, pax: e.pax, countries: e.countries, rates: rs });
      S.store.setInfo(t.id, { name, ownerName: nameOf(myId()) }); closeSheet(); toast('Trip saved');
    };
  });
}

/* ---------- Log tab (entry form) ---------- */
function mountLog(root) {
  const t = S.trip; const mem = members(); const act = active(); const pre = S.edit || {}; const editing = !!pre.id;
  const it = JSON.parse(JSON.stringify(Object.assign({ cat: 'food', title: '', date: defDate(), time: nowHM(), amount: '', cur: curList()[0] || 'SGD', rate: null, paidBy: myId() || act[0]?.id || '', split: { mode: 'equal', ids: act.map(m => m.id), custom: {} }, details: {}, notes: '', img: null }, pre)));
  if (!it.split || !it.split.mode) it.split = { mode: 'equal', ids: act.map(m => m.id), custom: {} };
  if (editing && it.split.mode === 'none' && !(Number(it.amount) > 0) && (it.cat === 'flight' || it.cat === 'stay' || it.cat === 'transport')) it.split = { mode: 'equal', ids: act.map(m => m.id), custom: {} }, it.paidBy = it.paidBy || myId() || act[0]?.id || '';
  it.split.custom = it.split.custom || {}; it.split.ids = it.split.ids?.length ? it.split.ids : act.map(m => m.id); it.details = it.details || {}; if (!CATS[it.cat]) it.cat = 'other';
  const keep = filesOf(it), add = [], drop = [];
  const curs = [...new Set([...curList(), 'SGD', it.cur].filter(Boolean))];
  const payers = mem.filter(m => !m.left || m.id === it.paidBy);
  root.innerHTML = `${editing ? `<div class="editing"><span>Editing: ${esc(it.title || 'entry')}</span><button class="linkbtn" id="fcancel">Cancel</button></div>` : `<div class="scan"><label class="btn red">Read receipt<input type="file" id="ocr" accept="image/*,application/pdf" multiple hidden></label><label class="btn">Take photo<input type="file" id="ocrcam" accept="image/*" capture="environment" hidden></label></div><p class="status" id="ocrstat" style="margin-top:8px">Pick receipt photos or PDFs (several if one receipt is long) and the total, date, currency and items are filled in for you to check. Tip: photograph the receipt flat, in good light, filling the screen.</p>`}
  <form class="form" id="f" novalidate style="margin-top:14px">
  <div class="seg" id="fcat">${Object.entries(CATS).filter(([k]) => k !== 'flight' || isOwner() || it.cat === 'flight').map(([k, c]) => `<button type="button" data-c="${k}" class="${k === it.cat ? 'on' : ''}">${c.l}</button>`).join('')}</div>
  <label>What was it<input name="title" value="${esc(it.title)}" placeholder="e.g. Dinner at Ichiran" autocomplete="off"></label>
  <div class="row"><label>Amount<input name="amount" inputmode="decimal" value="${esc(it.amount ?? '')}" placeholder="0"></label><label>Currency<select name="cur">${curs.map(c => `<option ${c === it.cur ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new">Other…</option></select></label></div>
  <div class="rateline" id="rateline"></div>
  <div class="row"><label>Date<input type="date" name="date" value="${esc(isDate(it.date) ? it.date : '')}"></label><label>Time<input type="time" name="time" value="${esc(it.time || '')}"></label></div>
  <label id="paidwrap">Paid by<select name="paidBy">${payers.map(m => `<option value="${esc(m.id)}" ${m.id === it.paidBy ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
  <fieldset><legend>Split</legend><div class="seg" id="fmode">${[['equal', 'Equally'], ['custom', 'Custom amounts'], ['none', 'Don’t split']].map(([k, l]) => `<button type="button" data-m="${k}" class="${it.split.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="splitbox"></div></fieldset>
  <div id="detbox"></div>
  <label>Notes<textarea name="notes" rows="2">${esc(it.notes || '')}</textarea></label>
  <div class="imgrow" id="imgrow"></div>
  <p class="err" id="ferr"></p>
  <div class="actions" id="facts">${editing ? '<button type="button" class="btn danger" id="fdel">Delete</button>' : ''}<span class="sp"></span><button class="btn primary" id="fsave">${editing ? 'Save changes' : 'Save entry'}</button></div></form>`;
  const f = root.querySelector('#f'); const F = n => f.elements[n]; const amount = () => num(F('amount').value); const q = s => root.querySelector(s);
  function rateline() {
    const cur = F('cur').value; const el = q('#rateline'); if (cur === 'SGD' || cur === '__new') { if (cur === 'SGD') el.innerHTML = ''; return; }
    const tr = Number(t.rates?.[cur]) || ''; const v = it.rate || tr;
    el.innerHTML = `<span>1 SGD =</span><input name="rate" inputmode="decimal" value="${esc(v)}" aria-label="Exchange rate"><span>${esc(cur)}</span><b id="conv"></b>${!tr ? '<span>(new currency, saved to the trip)</span>' : ''}`;
    F('rate').oninput = () => { it.rate = num(F('rate').value); conv(); }; conv();
  }
  function conv() { const el = q('#conv'); if (!el) return; const a = amount(), r = num(F('rate')?.value); el.textContent = a && r ? '≈ ' + fmt(a / r, 'SGD') : ''; }
  function collectSplit() {
    if (it.split.mode === 'equal') it.split.ids = [...root.querySelectorAll('#splitbox input[data-who]:checked')].map(x => x.dataset.who);
    if (it.split.mode === 'custom') for (const x of root.querySelectorAll('#splitbox input[data-cid]')) it.split.custom[x.dataset.cid] = num(x.value);
  }
  const curNow = () => { const c = F('cur').value; if (c !== '__new') return c; const n = (F('newcur')?.value || '').toUpperCase(); return /^[A-Z]{3}$/.test(n) ? n : 'SGD'; };
  function splitbox() {
    const el = q('#splitbox'); const m = it.split.mode; q('#paidwrap').style.display = m === 'none' ? 'none' : '';
    if (m === 'none') { el.innerHTML = '<p class="muted small" style="margin:0">Logged for the record only, e.g. each person paid their own flight. Not added to anyone’s balance.</p>'; return; }
    if (m === 'equal') {
      el.innerHTML = `<div class="who-pick">${act.map(x => `<label><input type="checkbox" data-who="${esc(x.id)}" ${it.split.ids.includes(x.id) ? 'checked' : ''}>${esc(x.name)}</label>`).join('')}</div><p class="muted small" id="each" style="margin:0"></p>`;
      const upd = () => { collectSplit(); const a = amount(), n = it.split.ids.length; q('#each').textContent = a && n ? `${fmt(a / n, curNow())} each across ${n}` : ''; };
      el.onchange = upd; upd(); return;
    }
    el.innerHTML = `<div class="custom">${act.map(x => `<span>${esc(x.name)}</span><input data-cid="${esc(x.id)}" inputmode="decimal" value="${esc(it.split.custom[x.id] ?? '')}" placeholder="0" aria-label="${esc(x.name)} share">`).join('')}</div><p class="muted small" id="left" style="margin:0"></p>`;
    const upd = () => { collectSplit(); const a = amount() || 0; let s = 0; for (const x of act) s += Number(it.split.custom[x.id]) || 0; const l = r2(a - s); const c = curNow(); q('#left').textContent = Math.abs(l) < 0.01 ? 'Adds up.' : l > 0 ? `${fmt(l, c)} still to assign` : `${fmt(-l, c)} over the total`; };
    el.oninput = upd; upd();
  }
  function collectDet() { for (const x of root.querySelectorAll('#detbox [data-d]')) it.details[x.dataset.d] = x.value.trim(); }
  function detbox() {
    const el = q('#detbox'); const ds = DETAILS[it.cat]; if (!ds) { el.innerHTML = ''; return; }
    el.innerHTML = `<fieldset><legend>${CATS[it.cat].l} details</legend><div class="row">${ds.map(([k, l, ty]) => `<label>${l}<input data-d="${k}" type="${ty || 'text'}" value="${esc(ty === 'datetime-local' ? String(it.details[k] || '').slice(0, 16) : it.details[k] || '')}"></label>`).join('')}</div></fieldset>`;
  }
  let imgrow = () => { };
  q('#fcat').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; collectDet(); it.cat = b.dataset.c; root.querySelectorAll('#fcat button').forEach(x => x.classList.toggle('on', x === b)); detbox(); };
  q('#fmode').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; collectSplit(); it.split.mode = b.dataset.m; root.querySelectorAll('#fmode button').forEach(x => x.classList.toggle('on', x === b)); splitbox(); };
  F('cur').onchange = () => {
    if (F('cur').value === '__new') { q('#rateline').innerHTML = `<span>Code</span><input name="newcur" maxlength="3" placeholder="e.g. THB" aria-label="Currency code" style="width:80px;text-transform:uppercase"><span>1 SGD =</span><input name="rate" inputmode="decimal" aria-label="Exchange rate">`; return; }
    it.rate = null; rateline(); splitbox();
  };
  F('amount').oninput = () => { conv(); q('#splitbox').dispatchEvent(new Event(it.split.mode === 'custom' ? 'input' : 'change')); };
  rateline(); splitbox(); detbox(); imgrow = attachEditor(q('#imgrow'), keep, add, drop, null, canDelFile);
  const cancel = q('#fcancel'); if (cancel) cancel.onclick = () => { const b = S.back || 'statement'; S.edit = null; setTab(b === 'log' ? 'statement' : b); };
  const ocrIn = async e => {
    const fls = [...e.target.files].slice(0, Math.max(1, 8 - keep.length - add.length)); e.target.value = ''; if (!fls.length) return; const st = q('#ocrstat');
    const readable = []; for (const fl of fls) { if (isPdfFile(fl) && fl.size > MAX_PDF) { toast(`${fl.name} is over 5 MB.`); continue; } const pb = await pendFrom(fl); if (!pb) continue; add.push(pb); readable.push(isPdfFile(fl) ? pb.blob : pb.blob); }
    imgrow(); if (!readable.length) { toast('Only photos and PDFs can be read.'); return; }
    const c = F('cur').value; st.className = 'status busy'; st.textContent = 'Reading on your phone… (first time downloads the reader)';
    try {
      const lang = ocrLang(c === '__new' ? curList() : [c, ...curList()]); const prog = (i, n, p) => { st.textContent = n > 1 ? `Reading ${i + 1} of ${n}… ${p}%` : `Reading… ${p}%`; };
      let rd = await readFiles(readable, lang, prog); let r = parseReceipt(rd.texts.join('\n'), c === '__new' ? 'SGD' : c);
      if (r.amount == null && rd.hadImages) { rd = await readFiles(readable, lang, prog, '3'); const r2 = parseReceipt(rd.texts.join('\n'), c === '__new' ? 'SGD' : c); if (r2.amount != null) r = r2; }
      if (r.amount != null) F('amount').value = r.amount;
      if (r.cur && ![...F('cur').options].some(o => o.value === r.cur)) F('cur').insertAdjacentHTML('afterbegin', `<option>${esc(r.cur)}</option>`);
      if (r.cur) { F('cur').value = r.cur; it.rate = null; rateline(); }
      F('date').value = r.date || today(); F('time').value = r.time || nowHM();
      if (r.title && !F('title').value) F('title').value = r.title;
      if (r.items?.length && !F('notes').value.trim()) F('notes').value = 'Items: ' + r.items.join(', ');
      conv(); splitbox();
      st.className = 'status'; st.textContent = r.amount != null ? `Found ${fmt(r.amount, r.cur)}${r.items?.length ? ` and ${r.items.length} item${r.items.length > 1 ? 's' : ''} (in Notes)` : ''}. Please check it matches the receipt.` : 'Couldn’t spot the total. Please type it in.';
    } catch (x) { console.warn(x); st.className = 'status'; st.textContent = 'Couldn’t read that here (needs signal the first time). Please type the details.'; }
  };
  const o1 = q('#ocr'), o2 = q('#ocrcam'); if (o1) o1.onchange = ocrIn; if (o2) o2.onchange = ocrIn;
  const back = () => { const b = S.back || 'statement'; S.edit = null; setTab(b === 'log' ? 'statement' : b); };
  const del = q('#fdel');
  if (del) del.onclick = () => {
    q('#facts').innerHTML = `<span>Delete this entry for everyone?</span><span class="sp"></span><button type="button" class="btn" id="fkeep">Keep</button><button type="button" class="btn danger" id="fdel2">Delete</button>`;
    q('#fkeep').onclick = () => { S.edit = S.items.find(x => x.id === it.id) || null; render(); };
    q('#fdel2').onclick = () => { S.store.delItem(S.tripId, it.id); for (const f of filesOf(it)) if (canDelFile(f)) S.store.delFile(S.tripId, f); toast('Deleted'); back(); };
  };
  f.onsubmit = async e => {
    e.preventDefault(); const err = q('#ferr'); err.textContent = ''; collectDet(); collectSplit();
    let cur = F('cur').value;
    if (cur === '__new') { cur = String(F('newcur')?.value || '').trim().toUpperCase(); if (!/^[A-Z]{3}$/.test(cur)) { err.textContent = 'Enter a 3-letter currency code, like THB.'; return; } }
    const a = amount(); const rate = cur === 'SGD' ? null : num(F('rate')?.value);
    const title = F('title').value.trim() || (it.cat === 'flight' ? [it.details.airline, it.details.flightNo].filter(Boolean).join(' ') : '');
    if (!title) { err.textContent = 'Give it a short name.'; return; }
    if (a != null && a < 0) { err.textContent = 'Amount can’t be negative.'; return; }
    if (a && cur !== 'SGD' && !(rate > 0)) { err.textContent = `Add the exchange rate: how many ${cur} for 1 SGD.`; return; }
    if (a && it.split.mode !== 'none') {
      if (!F('paidBy').value) { err.textContent = 'Who paid?'; return; }
      if (it.split.mode === 'equal' && !it.split.ids.length) { err.textContent = 'Pick at least one person to split with.'; return; }
      if (it.split.mode === 'custom') { let s = 0; for (const x of act) s += Number(it.split.custom[x.id]) || 0; if (Math.abs(s - a) > 0.01) { err.textContent = 'Custom amounts need to add up to the total.'; return; } }
    }
    const tr = Number(t.rates?.[cur]); const newRate = cur !== 'SGD' && rate > 0 && !tr ? rate : null;
    const btn = q('#fsave'); btn.disabled = true; btn.textContent = 'Saving…';
    for (const f of drop) S.store.delFile(S.tripId, f);
    const files = [...keep, ...(await storeFiles(S.tripId, add))];
    const custom = {}; for (const x of mem) { const v = Number(it.split.custom[x.id]); if (v) custom[x.id] = v; }
    const details = {}; for (const k in it.details) if (it.details[k] !== '' && it.details[k] != null) details[k] = typeof it.details[k] === 'boolean' ? it.details[k] : String(it.details[k]);
    if (it.cat === 'stay') { const od = it.details || {}; if (od.shareAll) { details.shareAll = true; details.who = od.who || []; } else if (it.split.mode === 'equal') details.who = it.split.ids.filter(id => mem.some(x => x.id === id)); else if (od.who) details.who = od.who; }
    const doc = {
      cat: it.cat, title, date: F('date').value || (it.cat === 'stay' ? details.checkIn || '' : (details.depart || '').slice(0, 10)), time: F('time').value || '', amount: a, cur, rate: rate > 0 && rate !== tr && !newRate ? rate : null,
      paidBy: F('paidBy').value || '', split: a ? { mode: it.split.mode, ids: it.split.ids.filter(id => mem.some(x => x.id === id)), custom } : { mode: 'none', ids: [], custom: {} },
      details, notes: F('notes').value.trim(), files, img: null, by: it.by || myId(), byUid: it.byUid || S.uid, at: it.at || Date.now(), upd: Date.now()
    };
    if (newRate) S.store.updTrip(t.id, { rates: Object.assign({}, t.rates || {}, { [cur]: newRate }) });
    S.store.setItem(S.tripId, editing ? it.id : null, doc);
    toast(editing ? 'Saved' : `Saved: ${title}${a ? ' ' + fmt(a, cur) : ''}`);
    if (editing) back(); else { S.edit = null; render(); scrollTo(0, 0); }
  };
}

/* ---------- export: Excel + PDF (trip creator) ---------- */
function rowsFor() {
  const exp = expenses().filter(i => Number(i.amount) > 0).sort((a, c) => (itemDate(a) + (a.time || '')).localeCompare(itemDate(c) + (c.time || '')));
  const pays = S.items.filter(i => i.cat === 'payment').sort((a, c) => (a.date || '').localeCompare(c.date || ''));
  const flights = expenses().filter(i => i.cat === 'flight').sort((a, c) => String(a.details?.depart || a.date).localeCompare(String(c.details?.depart || c.date)));
  const stays = expenses().filter(i => i.cat === 'stay').sort((a, c) => itemDate(a).localeCompare(itemDate(c)));
  const splitText = i => i.split?.mode === 'none' ? 'Not split' : i.split?.mode === 'custom' ? Object.entries(i.split.custom || {}).map(([k, v]) => `${nameOf(k)} ${v}`).join(', ') : (i.split?.ids?.length ? i.split.ids : active().map(m => m.id)).map(nameOf).join(', ');
  return { exp, pays, flights, stays, splitText };
}
async function saveFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android|iPhone|iPad/.test(navigator.userAgent)) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
const fileBase = () => (S.trip.name || 'trip').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'trip';
async function exportExcel(st) {
  st.className = 'status busy'; st.textContent = 'Building the spreadsheet…';
  try {
    const X = await loadScript('xlsx', 'XLSX');
    const { b, total } = ledger(); const tx = settle(b); const { exp, pays, flights, stays, splitText } = rowsFor(); const t = S.trip;
    const wb = X.utils.book_new(); const add = (name, rows, widths) => { const ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = widths.map(w => ({ wch: w })); X.utils.book_append_sheet(wb, ws, name); };
    add('Summary', [[t.name], [drange(t.start, t.end)], ['People', active().map(m => m.name).join(', ')], ['Trip spend (SGD)', r2(total)], [], ['Settle up', '', 'SGD'], ...tx.map(x => [nameOf(x.from) + ' pays', nameOf(x.to), x.amount]), [],
      ['Exchange rates (per 1 SGD)'], ...Object.entries(t.rates || {}).map(([c, r]) => [c, r]), [], ['Exported', new Date().toLocaleString('en-SG')]], [28, 22, 14]);
    add('Balances', [['Name', 'Paid (SGD)', 'Share (SGD)', 'Balance (SGD)'], ...members().map(m => [m.name + (m.left ? ' (left)' : ''), r2(b[m.id].paid), r2(b[m.id].share), r2(b[m.id].net)])], [22, 14, 14, 14]);
    add('Statement', [['Date', 'Time', 'Category', 'Description', 'Paid by', 'Split between', 'Amount', 'Currency', 'Rate (per SGD)', 'SGD', 'Notes'],
      ...exp.map(i => { const s = toSGD(Number(i.amount), i.cur, i.rate); return [itemDate(i), i.time || '', CATS[i.cat]?.l || '', i.title, i.split?.mode === 'none' ? '' : nameOf(i.paidBy), splitText(i), Number(i.amount), i.cur, i.cur === 'SGD' ? 1 : perSGD(i.cur, i.rate), s == null ? '' : r2(s), i.notes || '']; }),
      [], ['', '', '', 'Total', '', '', '', '', '', r2(total)]], [11, 7, 11, 32, 12, 30, 12, 9, 13, 12, 30]);
    add('Transfers', [['Date', 'From', 'To', 'SGD'], ...pays.map(p => [p.date, nameOf(p.from), nameOf(p.to), Number(p.amount)])], [11, 18, 18, 12]);
    add('Flights', [['Flight', 'From', 'Terminal', 'Departs', 'To', 'Terminal', 'Arrives', 'Booking no.', 'PNR', 'Seats', 'Cost', 'Currency'],
      ...flights.map(f => { const d = f.details || {}; return [flightHead(f), d.from || '', d.fromTerminal || '', (d.depart || '').replace('T', ' '), d.to || '', d.toTerminal || '', (d.arrive || '').replace('T', ' '), d.ref || '', d.pnr || '', d.seats || '', Number(f.amount) || '', Number(f.amount) ? f.cur : '']; })], [18, 7, 9, 17, 7, 9, 17, 20, 10, 10, 10, 9]);
    add('Hotels', [['Hotel', 'Check-in', 'Check-out', 'Nights', 'Address', 'Reservation no.', 'Cost', 'Currency'],
      ...stays.map(s => { const d = s.details || {}; return [s.title, d.checkIn || '', d.checkOut || '', nights(d.checkIn, d.checkOut) || '', d.address || '', d.ref || '', Number(s.amount) || '', Number(s.amount) ? s.cur : '']; })], [32, 11, 11, 7, 36, 18, 10, 9]);
    const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
    await saveFile(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileBase() + '.xlsx');
    st.className = 'status'; st.textContent = 'Excel file ready.';
  } catch (e) { console.error(e); st.className = 'status'; st.textContent = 'Couldn’t build the file. You need signal the first time.'; }
}
async function zipFiles(st) {
  st.className = 'status busy'; st.textContent = 'Collecting photos and files…';
  try {
    const Z = await loadScript('zip', 'JSZip'); const zip = new Z(); let n = 0, miss = 0; const used = {};
    const items = expenses().filter(i => filesOf(i).length).sort((a, c) => itemDate(a).localeCompare(itemDate(c)));
    for (const it of items) for (const f of filesOf(it)) {
      const d = await S.store.getFile(S.tripId, f).catch(() => null); if (!d) { miss++; continue; }
      const ext = f.mime === 'application/pdf' ? '.pdf' : '.jpg'; const base = `${itemDate(it) || 'no-date'} ${it.title || CATS[it.cat]?.l || 'entry'} - ${String(f.name || 'file').replace(/\.(pdf|jpe?g|png|heic|webp)$/i, '')}`.replace(/[\\/:*?"<>|]+/g, '').slice(0, 90);
      let nm = base + ext, k = 2; while (used[nm]) nm = `${base} (${k++})${ext}`; used[nm] = 1;
      const zb = dataToBlob(d, f.mime === 'application/pdf' ? 'application/pdf' : 'image/jpeg'); if (!zb) { miss++; continue; } zip.file(nm, zb); n++; st.textContent = `Collecting… ${n}`;
    }
    if (!n) { st.className = 'status'; st.textContent = 'No files to download.'; return; }
    const blob = await zip.generateAsync({ type: 'blob' });
    await saveFile(new Blob([blob], { type: 'application/zip' }), fileBase() + '-photos-and-files.zip');
    st.className = 'status'; st.textContent = `Downloaded ${n} file${n === 1 ? '' : 's'}${miss ? ` (${miss} couldn’t be found)` : ''}.`;
  } catch (e) { console.error(e); st.className = 'status'; st.textContent = 'Couldn’t build the download. You need signal for this.'; }
}
function reportHTML() {
  const t = S.trip; const { b, total, byCur } = ledger(); const tx = settle(b); const { exp, pays, flights, stays, splitText } = rowsFor();
  const tr = (cells, cls) => `<tr class="pb ${cls || ''}">${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
  return `<div class="rp"><h1 class="pb">${esc(t.name)}</h1><p class="pb">${esc(drange(t.start, t.end))} · ${esc(active().map(m => m.name).join(', '))}</p>
  <div class="pb rbig"><span>Trip spend</span><b>${fmt(total, 'SGD')}</b><span>${esc(Object.entries(byCur).map(([c, v]) => fmt(v, c)).join(' · '))}</span></div>
  <h2 class="pb">Settle up (SGD)</h2><table>${tx.length ? tx.map(x => tr([`${esc(nameOf(x.from))} pays ${esc(nameOf(x.to))}`, fmt(x.amount, 'SGD')])).join('') : tr(['Everyone is square', ''])}</table>
  <h2 class="pb">Each person</h2><table>${tr(['Name', 'Paid', 'Share', 'Balance'], 'th')}${members().map(m => tr([esc(m.name), fmt(b[m.id].paid, 'SGD'), fmt(b[m.id].share, 'SGD'), fmt(r2(b[m.id].net), 'SGD')])).join('')}</table>
  ${flights.length ? `<h2 class="pb">Flights</h2><table>${tr(['Flight', 'Departs', 'Arrives', 'Booking'], 'th')}${flights.map(f => { const d = f.details || {}; return tr([esc(flightHead(f)), esc(`${d.from || ''} ${d.fromTerminal || ''} ${dshort(d.depart)} ${hm(d.depart)}`), esc(`${d.to || ''} ${d.toTerminal || ''} ${dshort(d.arrive)} ${hm(d.arrive)}`), esc([d.ref, d.pnr].filter(Boolean).join(' / '))]); }).join('')}</table>` : ''}
  ${stays.length ? `<h2 class="pb">Hotels</h2><table>${tr(['Hotel and room', 'Dates', 'Staying', 'Reservation', 'Cost'], 'th')}${stays.map(s => { const d = s.details || {}; return tr([esc(itemLabel(s)), esc(`${dshort(d.checkIn)} – ${dshort(d.checkOut)}`), esc(staying(s)), esc(d.ref || ''), Number(s.amount) ? fmt(Number(s.amount), s.cur) : '']); }).join('')}</table>` : ''}
  <h2 class="pb">Statement</h2><table>${tr(['Date', 'Description', 'Paid by / split', 'Amount', 'SGD'], 'th')}${exp.map(i => { const s = toSGD(Number(i.amount), i.cur, i.rate); return tr([esc(dshort(itemDate(i))), esc(i.title), esc((i.split?.mode === 'none' ? '' : nameOf(i.paidBy) + ' · ') + splitText(i)), fmt(Number(i.amount), i.cur), s == null ? '—' : fmt(s, 'SGD')]); }).join('')}${tr(['', '<b>Total</b>', '', '', `<b>${fmt(total, 'SGD')}</b>`])}</table>
  ${pays.length ? `<h2 class="pb">Transfers</h2><table>${pays.map(p => tr([esc(dshort(p.date)), `${esc(nameOf(p.from))} paid ${esc(nameOf(p.to))}`, fmt(Number(p.amount), 'SGD')])).join('')}</table>` : ''}
  <p class="pb rnote">Rates per 1 SGD: ${esc(Object.entries(t.rates || {}).map(([c, r]) => `${c} ${r}`).join(', ') || 'SGD only')}. Exported ${esc(new Date().toLocaleString('en-SG'))} from Splitwiser.</p></div>`;
}
async function exportPDF(st) {
  st.className = 'status busy'; st.textContent = 'Building the PDF…';
  const box = document.createElement('div'); box.className = 'rpbox'; box.innerHTML = reportHTML(); document.body.appendChild(box);
  try {
    const [h2c, jsp] = await Promise.all([loadScript('h2c', 'html2canvas'), loadScript('jspdf', 'jspdf')]);
    const el = box.firstElementChild; const W = el.offsetWidth; const pageH = Math.floor(W * 297 / 210) - 60; const top0 = el.getBoundingClientRect().top;
    const breaks = [...el.querySelectorAll('.pb')].map(x => x.getBoundingClientRect().bottom - top0).sort((a, c) => a - c);
    const total = el.scrollHeight; const canvas = await h2c(el, { scale: 2, backgroundColor: '#ffffff', windowWidth: W });
    const pdf = new jsp.jsPDF({ unit: 'pt', format: 'a4' }); const pw = pdf.internal.pageSize.getWidth(); const k = pw / W; let start = 0, page = 0;
    while (start < total - 1) {
      let cut = Math.max(...breaks.filter(x => x > start + 40 && x <= start + pageH), 0); if (!cut || total - start <= pageH) cut = Math.min(total, start + pageH);
      const slice = document.createElement('canvas'); slice.width = canvas.width; slice.height = Math.ceil((cut - start) * 2);
      slice.getContext('2d').drawImage(canvas, 0, start * 2, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
      if (page++) pdf.addPage(); pdf.addImage(slice.toDataURL('image/jpeg', .92), 'JPEG', 0, 24, pw, (cut - start) * k);
      pdf.setFontSize(8); pdf.setTextColor(140); pdf.text(`${page}`, pw - 30, pdf.internal.pageSize.getHeight() - 16);
      start = cut;
    }
    await saveFile(pdf.output('blob'), fileBase() + '.pdf'); st.className = 'status'; st.textContent = 'PDF ready.';
  } catch (e) { console.error(e); st.className = 'status'; st.textContent = 'Couldn’t build the PDF. You need signal the first time.'; }
  finally { box.remove(); }
}

/* ---------- sheets ---------- */
function openSheet(html, mount) {
  closeSheet(); const r = $('#sheetroot'); r.innerHTML = `<div class="scrim" id="scrim"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  const sc = $('#scrim'); sc.addEventListener('mousedown', e => { if (e.target === sc) closeSheet(); }); document.body.style.overflow = 'hidden';
  hydrateImgs(r); mount && mount(r.querySelector('.sheet'));
}
function closeSheet() { $('#sheetroot').innerHTML = ''; document.body.style.overflow = ''; }
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#scrim')) closeSheet(); });

/* ---------- clicks ---------- */
document.addEventListener('input', e => {
  const el = e.target; if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || /^(file|date|datetime-local|checkbox|radio|number)$/.test(el.type)) return;
  if (hasLink(el.value)) { el.value = stripLinks(el.value); toast('Links can’t be added to Splitwiser. Only photos and PDFs.'); }
}, true);
const droppedFiles = dt => [...(dt?.files || [])];
function takeFiles(list) {
  const t = S.dropTarget; if (!t || !t.el.isConnected) { toast('Open an entry or booking first, then paste or drop the photo or PDF.'); return; }
  const ok = list.filter(okFileType); if (ok.length < list.length) toast('Only photos and PDFs can be added.'); if (ok.length) t.add(ok);
}
document.addEventListener('paste', e => { const fs = droppedFiles(e.clipboardData); if (!fs.length) return; e.preventDefault(); takeFiles(fs); });
document.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', e => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; e.preventDefault(); takeFiles(droppedFiles(e.dataTransfer)); });
document.addEventListener('change', e => {
  const sc = e.target.closest?.('input[data-scan]'); if (!sc) return; const fls = [...sc.files]; sc.value = ''; if (fls.length) addBookingsInTrip(sc.dataset.scan, fls);
});
document.addEventListener('click', async e => {
  const nb = e.target.closest('[data-tab]'); if (nb && S.view === 'trip') { const t = nb.dataset.tab; if (t === 'log') { S.edit = null; S.back = null; } setTab(t); return; }
  const a = e.target.closest('[data-act]'); if (!a) return; const act = a.dataset.act; const t = S.trip;
  if (act === 'close') { e.preventDefault(); closeSheet(); }
  else if (act === 'home') { stopTrip(); S.tripId = null; S.trip = null; S.view = 'home'; render(); scrollTo(0, 0); }
  else if (act === 'pick') { if (!ls.get('tt-tab', '') || ls.get('tt-tab') === 'trip') S.tab = 'overview'; openTrip(a.dataset.id); }
  else if (act === 'create') {
    if (ls.get('tt-creator', false) || await S.store.isCreator()) { ls.set('tt-creator', true); startWizard(); return; }
    openSheet(`<form class="form" id="cf"><h2>Creator code</h2><p class="muted small" style="margin:0">Creating trips is limited to people with the creator code, so strangers can’t use this app. You only need to enter it once on this phone.</p><label>Creator code<input name="code" autocomplete="off"></label><p class="err" id="cerr"></p><div class="actions"><span class="sp"></span><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" id="cgo">Unlock</button></div></form>`, sh => {
      sh.querySelector('#cf').onsubmit = async ev => {
        ev.preventDefault(); const code = ev.target.elements.code.value.trim(); if (!code) return; const b = sh.querySelector('#cgo'); b.disabled = true;
        try { await S.store.becomeCreator(code); ls.set('tt-creator', true); closeSheet(); startWizard(); }
        catch (x) { b.disabled = false; sh.querySelector('#cerr').textContent = x?.code === 'permission-denied' ? 'That code isn’t right.' : 'Couldn’t check the code. Check your signal.'; }
      };
    });
  }
  else if (act === 'join') joinSheet('');
  else if (act === 'forget') {
    const id = a.dataset.id; const e2 = S.trips.find(x => x.id === id); if (e2?.state === 'pending') S.store.cancelRequest(id);
    S.reqSubs[id]?.(); delete S.reqSubs[id]; S.trips = S.trips.filter(x => x.id !== id); saveTrips();
    if (S.tripId === id) { stopTrip(); S.tripId = null; S.trip = null; S.view = 'home'; } render(); toast('Removed from this phone');
  }
  else if (act === 'share') {
    const url = inviteLink(t.id); const text = `Join "${t.name}" on Splitwiser to log trip spending. I’ll send the password separately.`;
    if (navigator.share) { try { await navigator.share({ title: 'Splitwiser', text, url }); } catch (x) { } }
    else { try { await navigator.clipboard.writeText(text + ' ' + url); toast('Invite link copied'); } catch (x) { toast('Copy the link above'); } }
  }
  else if (act === 'copycode') { try { await navigator.clipboard.writeText(t.id); toast('Trip code copied'); } catch (x) { toast(t.id); } }
  else if (act === 'showpw') {
    if (!S.pw) { try { S.pw = await S.store.getPw(t.id); render(); } catch (x) { toast('Couldn’t load the password. Check your signal.'); } return; }
    openSheet(`<form class="form" id="pf"><h2>Change trip password</h2><p class="muted small" style="margin:0">People already in the trip stay in. Only new requests need the new password.</p><label>New password<input name="pw" value="${esc(S.pw)}" maxlength="30" autocomplete="off"></label><p class="err" id="perr"></p><div class="actions"><span class="sp"></span><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary">Save</button></div></form>`, sh => {
      sh.querySelector('#pf').onsubmit = ev => { ev.preventDefault(); const v = ev.target.elements.pw.value.trim(); if (v.length < 6) { sh.querySelector('#perr').textContent = 'At least 6 characters.'; return; } S.store.setPw(t.id, v); S.pw = v; closeSheet(); render(); toast('Password changed'); };
    });
  }
  else if (act === 'approve') { const r = S.requests.find(x => x.uid === a.dataset.u); if (r) approveSheet(r); }
  else if (act === 'decline') { S.store.setRequest(t.id, a.dataset.u, 'declined'); toast('Request declined'); }
  else if (act === 'kick') kick(a.dataset.id);
  else if (act === 'rename' || act === 'addperson') {
    const m = act === 'rename' ? members().find(x => x.id === a.dataset.id) : null;
    openSheet(`<form class="form" id="nf"><h2>${m ? 'Rename' : 'Add someone without the app'}</h2>${m ? '' : '<p class="muted small" style="margin:0">For someone who won’t use the app, e.g. a parent. Others log what they pay and owe.</p>'}<label>Name<input name="n" value="${esc(m?.name || '')}" maxlength="40"></label><div class="actions"><span class="sp"></span><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary">Save</button></div></form>`, sh => {
      sh.querySelector('#nf').onsubmit = ev => {
        ev.preventDefault(); const n = ev.target.elements.n.value.trim(); if (!n) return;
        const mem = m ? members().map(x => x.id === m.id ? { ...x, name: n } : x) : [...members(), { id: 'p' + uid(), name: n, uid: null }];
        if (!m && active().length >= t.pax) { toast('The trip is full'); return; }
        S.store.updTrip(t.id, { members: mem }); closeSheet();
      };
    });
  }
  else if (act === 'tripedit') tripEditSheet();
  else if (act === 'deltrip') {
    openSheet(`<div class="form"><h2>Delete “${esc(t.name)}”?</h2><p style="margin:0">Every entry, receipt and booking is deleted for everyone. Download a PDF or Excel copy first if you want a record.</p><div class="actions"><span class="sp"></span><button class="btn" data-act="close">Keep</button><button class="btn danger" id="dgo">Delete for everyone</button></div></div>`, sh => {
      sh.querySelector('#dgo').onclick = async () => { const id = t.id; const its = S.items, rq = S.requests; stopTrip(); closeSheet(); try { await S.store.deleteTrip(id, its, rq); } catch (x) { } S.trips = S.trips.filter(x => x.id !== id); saveTrips(); S.tripId = null; S.trip = null; S.view = 'home'; render(); toast('Trip deleted'); };
    });
  }
  else if (act === 'delphotos') {
    const withF = S.items.filter(i => filesOf(i).length); const n = withF.reduce((a, i) => a + filesOf(i).length, 0);
    openSheet(`<div class="form"><h2>Delete all photos & files?</h2><p style="margin:0">This deletes ${n} attached file${n === 1 ? '' : 's'} (photos, screenshots and PDFs) from “${esc(t.name)}” for everyone. Entries and amounts stay. This can’t be undone.</p><div class="actions"><span class="sp"></span><button class="btn" data-act="close">Keep</button><button class="btn danger" id="dpgo">Delete them</button></div></div>`, sh => {
      sh.querySelector('#dpgo').onclick = async () => { closeSheet(); toast('Deleting…'); try { await S.store.wipeFiles(t.id); toast('Photos & files deleted'); } catch (x) { toast('Couldn’t delete everything. Check your signal and try again.'); } };
    });
  }
  else if (act === 'zipfiles') zipFiles($('#zipst'));
  else if (act === 'wipeall') {
    const own = S.trips.filter(x => x.own && x.state === 'member');
    openSheet(`<div class="form"><h2>Delete photos & files in all your trips?</h2><p style="margin:0">This deletes every receipt photo, screenshot and PDF ticket in the ${own.length} trip${own.length === 1 ? '' : 's'} you created on this phone, for everyone. Expenses, amounts and who owes whom stay. This can’t be undone, so download them first if you want to keep them.</p><div class="actions"><span class="sp"></span><button class="btn" data-act="close">Keep</button><button class="btn danger" id="wago">Delete them</button></div></div>`, sh => {
      sh.querySelector('#wago').onclick = async () => { closeSheet(); let n = 0, bad = 0; toast('Deleting…'); for (const x of own) { try { n += await S.store.wipeFiles(x.id); } catch (e) { bad++; } } toast(bad ? `Deleted some files; ${bad} trip${bad > 1 ? 's' : ''} couldn’t be reached. Try again with signal.` : `Deleted ${n} file${n === 1 ? '' : 's'} across ${own.length} trip${own.length === 1 ? '' : 's'}`); };
    });
  }
  else if (act === 'pdf') exportPDF($('#expst'));
  else if (act === 'xlsx') exportExcel($('#expst'));
  else if (act === 'addroom') { const r = S.items.find(i => i.id === a.dataset.id); if (!r) return; const d = r.details || {};
    const g = hotelGroups(S.items.filter(i => i.cat === 'stay')).find(g => g.rooms.some(x => x.id === r.id)); const shared = !!g && hotelShared(g);
    bookingSheet('stay', { title: r.title, cur: r.cur, details: { checkIn: d.checkIn, checkInTime: d.checkInTime, checkOut: d.checkOut, checkOutTime: d.checkOutTime, address: d.address, phone: d.phone, ...(shared ? { shareAll: true } : {}) } },
      async x => {
        if (!shared) return saveBooking(x);
        // hotel total is shared: the new room's people join everyone already staying there
        const everyone = [...new Set([...g.rooms.flatMap(roomWho), ...(x.details?.who || [])])]; const sp = { mode: 'equal', ids: everyone, custom: {} };
        if (Number(x.amount) > 0) x.split = sp; await saveBooking(x); let missed = 0;
        for (const rm of g.rooms) if (Number(rm.amount) > 0) { if (canEditItem(rm)) await S.store.updItem(S.tripId, rm.id, { split: sp }); else missed++; }
        if (missed) toast('Room added. Ask the trip creator to tap “Share hotel total” again so the other rooms include the new people.');
      }); }
  else if (act === 'hmode') { const g = hotelGroups(S.items.filter(i => i.cat === 'stay')).find(g => g.rooms.some(x => x.id === a.dataset.id)); if (g && (a.dataset.v === 'all') !== hotelShared(g)) setHotelMode(g, a.dataset.v === 'all'); }
  else if (act === 'addbk') { if (a.dataset.k === 'flight' && !isOwner()) return toast('Only the trip creator can add flights.'); bookingSheet(a.dataset.k, {}, d => saveBooking(d)); }
  else if (act === 'flight' || act === 'hotel' || act === 'transport' || act === 'activity') { const it = S.items.find(i => i.id === a.dataset.id); if (it) ({ flight: flightSheet, hotel: hotelSheet, transport: transportSheet, activity: transportSheet })[act](it); }
  else if (act === 'edit') { const it = S.items.find(i => i.id === a.dataset.id); if (it) (canEditItem(it) ? editItem : viewItem)(it); }
  else if (act === 'payinfo') {
    const p = S.items.find(i => i.id === a.dataset.id); if (!p) return;
    openSheet(`<div class="form"><h2>Transfer</h2><p style="margin:0">${esc(nameOf(p.from))} paid ${esc(nameOf(p.to))} ${fmt(Number(p.amount), 'SGD')} on ${esc(dlong(p.date))}.</p>${canEditItem(p) ? '' : lockNote(p)}<div class="actions">${canEditItem(p) ? '<button class="btn danger" id="pundo">Undo transfer</button>' : ''}<span class="sp"></span><button class="btn" data-act="close">Close</button></div></div>`, sh => {
      const u = sh.querySelector('#pundo'); if (u) u.onclick = () => { S.store.delItem(S.tripId, p.id); closeSheet(); toast('Transfer removed'); };
    });
  }
  else if (act === 'settle') {
    const from = a.dataset.from, to = a.dataset.to, amt = Number(a.dataset.amt);
    openSheet(`<div class="form"><h2>Record a transfer</h2><p style="margin:0">${esc(nameOf(from))} paid ${esc(nameOf(to))}</p><label>Amount in SGD<input id="pamt" inputmode="decimal" value="${amt.toFixed(2)}"></label><p class="err" id="perr"></p><div class="actions"><span class="sp"></span><button class="btn" data-act="close">Cancel</button><button class="btn primary" id="psave">Record</button></div></div>`, sh => {
      sh.querySelector('#psave').onclick = () => { const v = num(sh.querySelector('#pamt').value); if (!(v > 0)) { sh.querySelector('#perr').textContent = 'Enter an amount.'; return; } S.store.setItem(S.tripId, null, { cat: 'payment', from, to, amount: r2(v), cur: 'SGD', date: today(), by: myId(), at: Date.now() }); closeSheet(); toast('Transfer recorded'); };
    });
  }
  else if (act === 'copysum') { const s = summaryText(); try { await navigator.clipboard.writeText(s); toast('Summary copied'); } catch (x) { openSheet(`<div class="form"><h2>Summary</h2><textarea rows="12" readonly>${esc(s)}</textarea><div class="actions"><span class="sp"></span><button class="btn" data-act="close">Close</button></div></div>`); } }
  else if (act === 'sharesum') { const s = summaryText(); if (navigator.share) { try { await navigator.share({ title: t.name, text: s }); } catch (x) { } } else { try { await navigator.clipboard.writeText(s); toast('Summary copied'); } catch (x) { } } }
});

/* ================= start ================= */
addEventListener('offline', () => toast('Offline: entries save on this phone and sync later'));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
(async () => {
  if (window.top !== window.self) { document.body.textContent = 'Open Splitwiser directly, not inside another website.'; return; }
  render();
  try {
    if (window.__TT_STORE) S.store = guardStore(window.__TT_STORE); // used by automated tests
    else if (!firebaseConfig.apiKey || !firebaseConfig.projectId) { S.configMissing = true; render(); return; }
    else S.store = guardStore(await firebaseStore(firebaseConfig));
  } catch (e) { console.error(e); S.failed = e?.code === 'auth/operation-not-allowed' ? 'Anonymous sign-in is off. Turn it on in Firebase → Authentication → Sign-in method.' : 'Check your signal and try again.'; render(); return; }
  S.uid = S.store.uid; S.ready = true; watchPending(); sweepExpired();
  const join = new URLSearchParams(location.search).get('join');
  if (join) { history.replaceState(null, '', location.pathname); if (S.trips.some(t => t.id === join && t.state === 'member')) { openTrip(join); return; } S.view = 'home'; render(); joinSheet(join); return; }
  const last = ls.get('tt-last', null);
  if (last && S.trips.some(t => t.id === last && t.state === 'member')) openTrip(last); else { S.view = 'home'; render(); }
})();
