// Reads Teams, Zoom and Google Meet attendance reports. No DOM, no network.
// Columns are recognised by header words in several languages, then by content.

export function decode(bytes) {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  const head = b.subarray(0, 400);
  let odd = 0, even = 0;
  head.forEach((x, i) => { if (x === 0) i % 2 ? odd++ : even++; });
  if (odd > head.length / 5) return new TextDecoder('utf-16le').decode(b);
  if (even > head.length / 5) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
  catch { return new TextDecoder('windows-1252').decode(b); }
}

export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const unquoted = text.slice(0, 20000).replace(/"[^"]*"/g, '');
  const count = c => unquoted.split(c).length;
  const tabs = count('\t'), semis = count(';'), commas = count(',');
  // Teams dates contain commas, so tabs win whenever they are really used.
  const sep = tabs > 5 ? '\t' : semis > commas ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

/** Seconds, or null when the text is not a duration. A bare number is minutes. */
export function parseDuration(s) {
  s = String(s ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^\d+([.,]\d+)?$/.test(s)) return Math.round(parseFloat(s.replace(',', '.')) * 60);
  let m = s.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (m) return +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0);
  let total = 0, found = false;
  const rest = s.replace(/(\d+)\s*([^\d\s.,]+)\.?,?/g, (all, n, u) => {
    const mult = /^(d|j|tag)/.test(u) ? 86400
      : /^(h|std|stunde|u$|uur|ore|ora|tim|godz|ч|小时|小時|時|时|시)/.test(u) ? 3600
      : /^(m|分|분|мин)/.test(u) ? 60
      : /^(s|秒|초|с)/.test(u) ? 1 : 0;
    if (!mult) return all;
    found = true; total += n * mult; return '';
  });
  return found && !rest.trim() ? total : null;
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
function dateParts(s) {
  let m = s.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (m) return { y: +m[1], a: +m[2], b: +m[3], fixed: 'md' };
  m = s.match(/(?:^|\D)(\d{1,2})([-/.])\s?(\d{1,2})\2\s?(\d{4}|\d{2})(?!\d)/);
  if (m) return { y: +m[4] < 100 ? 2000 + +m[4] : +m[4], a: +m[1], b: +m[3], sep: m[2] };
  m = s.match(/([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/);
  if (m && MONTHS.includes(m[1].toLowerCase()))
    return { y: +m[3], a: MONTHS.indexOf(m[1].toLowerCase()) + 1, b: +m[2], fixed: 'md' };
  return null;
}
function timeParts(s) {
  const m = s.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap])?\.?\s?(m)?\.?\s*(?:$|[^\d.])/i);
  if (!m) return null;
  let h = +m[1];
  if (m[4]) h = h % 12 + (/p/i.test(m[4]) ? 12 : 0);
  return h > 23 || +m[2] > 59 ? null : h * 3600 + m[2] * 60 + +(m[3] || 0);
}

/** 'md' or 'dm' for a whole file, and whether that is a guess. */
export function dateOrder(texts) {
  let ampm = false, any = false, slash = false;
  for (const t of texts) {
    const p = dateParts(t);
    if (!p || p.fixed) continue;
    any = true;
    if (p.a > 12) return { order: 'dm', guess: false };
    if (p.b > 12) return { order: 'md', guess: false };
    if (p.sep === '/') slash = true;
    if (/\d\s*[ap]\.?m/i.test(t)) ampm = true;
  }
  return { order: slash && ampm ? 'md' : 'dm', guess: any && slash };
}

/** Milliseconds of the wall-clock time written in the file, or null. */
export function parseDate(s, order = 'md') {
  s = String(s ?? '');
  const p = dateParts(s);
  if (!p) return null;
  const [mo, d] = (p.fixed || order) === 'md' ? [p.a, p.b] : [p.b, p.a];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const rest = s.replace(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?|(\d{1,2})([-/.])\s?(\d{1,2})\5\s?(\d{4}|\d{2})/, ' ');
  return Date.UTC(p.y, mo - 1, d) + (timeParts(rest) ?? 0) * 1000;
}
export const isoDay = ms => ms == null ? '' : new Date(ms).toISOString().slice(0, 10);

const strip = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const H = {
  first: /^(first name|given name|prenom|vorname|nombre$|nome$|voornaam)/,
  last: /^(last name|surname|family name|nom de famille|nachname|apellido|cognome|sobrenome|achternaam)/,
  name: /^(full name|user name|name|display name|participant$|participant name|attendee|nom|nom complet|teilnehmer|vollstandiger name|nombre|nome|naam|volledige naam|imie)/,
  email: /(e-?mail|courriel|correo|adresse electronique|posta)/,
  join: /(join|time joined|first join|premiere participation|premier acces|heure d.arrivee|rejoint|connexion|beitritt|beigetreten|union|entrada|ingresso|deelname)/,
  leave: /(leave|exit|time exited|dernier depart|heure de depart|heure de sortie|verlassen|austritt|salida|saida|uscita|verlaten)/,
  duration: /(duration|time in session|duree|dauer|duracion|duracao|durata|duur)/,
  role: /^(role|rolle|rol$|ruolo|funcao)/,
  waiting: /(waiting room|salle d.attente|warteraum|sala de espera)/,
  attended: /^(attended|a participe|teilgenommen)$/,
  topic: /^(topic|meeting title|sujet|thema|tema)/,
  start: /(start time|heure de debut|startzeit|hora de inicio|ora di inizio|begintijd)/,
  id: /^(meeting id|webinar id|id$|id de reunion|besprechungs-id)/,
  action: /^(user action|action utilisateur|benutzeraktion)/,
};
function headerMap(row) {
  const m = {};
  row.forEach((c, i) => {
    const h = strip(String(c)).toLowerCase().trim();
    if (!h || h.length > 60) return;
    for (const k in H) if (!(k in m) && H[k].test(h)) { m[k] = i; break; }
  });
  // "Nombre"/"Nome" is a first name only next to a surname column.
  if ('first' in m && !('last' in m)) { if (!('name' in m)) m.name = m.first; delete m.first; }
  return m;
}
const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const filled = row => row.filter(c => c !== '').length;

/** Teams sections have fixed columns whatever the language: read them by content. */
function mapByContent(rows) {
  const n = Math.max(...rows.map(r => r.length)), m = { name: 0 };
  const share = (i, f) => rows.filter(r => f(r[i] || '')).length / rows.length;
  const dates = [];
  for (let i = 1; i < n; i++) {
    if (share(i, s => dateParts(s) !== null) > 0.5) dates.push(i);
    else if (!('duration' in m) && share(i, s => parseDuration(s) !== null) > 0.5) m.duration = i;
    else if (!('email' in m) && share(i, isEmail) > 0) m.email = i;
  }
  if (dates.length > 1) { m.join = dates[0]; m.leave = dates[1]; }
  return m;
}

const cleanName = s => String(s || '').replace(/\s+/g, ' ')
  .replace(/\s*\((guest|unverified|external|invite|invité|non vérifié|externe|gast|extern|invitado)\)/gi, '').trim();
export const normName = s => strip(cleanName(s)).toLowerCase().replace(/\([^)]*\)/g, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || strip(String(s || '')).toLowerCase().trim();
export const keyOf = e => e.email ? e.email.toLowerCase() : 'n:' + normName(e.name);

/** Time present in one session. Overlapping devices are counted once. */
function presence(recs) {
  const reported = recs.reduce((t, r) => t + (r.secs ?? 0), 0);
  const iv = recs.filter(r => r.from != null && r.to != null && r.to >= r.from)
    .map(r => [r.from, r.to]).sort((a, b) => a[0] - b[0]);
  if (iv.length !== recs.length || !iv.length) return { secs: reported, overlap: false };
  let sum = 0, union = 0, end = -Infinity;
  for (const [a, b] of iv) {
    sum += b - a;
    if (b > end) { union += b - Math.max(a, end); end = b; }
  }
  const overlap = union < sum - 1000;
  if (!recs.every(r => r.secs != null)) return { secs: Math.round(union / 1000), overlap };
  return overlap ? { secs: Math.min(reported, Math.round(union / 1000)), overlap } : { secs: reported, overlap };
}

/**
 * rows → [{title, start, source, guess, entries: [{name, email, secs, overlap}]}]
 * Throws Error('during' | 'unique' | 'unknown') when the file cannot be used.
 */
export function parseReport(rows, fileName = '', forceOrder = '') {
  const cells = rows.flat();
  const o = dateOrder(cells), order = forceOrder || o.order;
  const guess = o.guess && !forceOrder;
  const d = s => parseDate(s, order);
  const sections = rows.map((r, i) => (/^\d\s?[.．、]\s*\S/.test(r[0] || '') && filled(r) === 1 ? i : -1)).filter(i => i >= 0);

  if (sections.length >= 2) { // Microsoft Teams, any language
    const block = i => {
      const out = [];
      for (let k = sections[i] + 1; k < (sections[i + 1] ?? rows.length); k++) if (filled(rows[k])) out.push(rows[k]);
      return out;
    };
    const summary = block(0), people = block(1).slice(1), log = sections[2] != null ? block(2).slice(1) : [];
    if (!people.length) throw new Error('empty');
    const read = list => {
      const m = mapByContent(list);
      return list.map(r => ({
        name: cleanName(r[m.name]), email: isEmail(r[m.email] || '') ? r[m.email] : '',
        secs: parseDuration(r[m.duration]), from: d(r[m.join]), to: d(r[m.leave]),
      })).filter(r => r.name || r.email);
    };
    const main = group(read(people)), detail = group(log.length ? read(log) : []);
    for (const [k, g] of detail) {
      const p = main.get(k);
      const x = presence(g.recs);
      if (p && x.overlap && x.secs < p.secs) { p.secs = x.secs; p.overlap = true; }
    }
    const start = summary.map(r => d(r[1])).find(x => x != null) ?? d(people[0].find(c => d(c) != null));
    return [{ title: summary[0]?.[1] || '', start, source: 'Teams', guess, entries: finish(main) }];
  }

  const sessions = new Map(); // one per meeting; Zoom's combined export holds several
  let map = null, meta = {}, source = '';
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (filled(r) < 2) { if (filled(r) === 0) map = null; continue; }
    const m = headerMap(r);
    const hasName = 'name' in m || 'last' in m;
    if (hasName && 'action' in m) throw new Error('during');
    if (hasName && ('duration' in m || ('join' in m && 'leave' in m))) {
      map = m;
      if ('first' in m && 'last' in m && !('name' in m)) source ||= 'Meet';
      continue;
    }
    if (!map && ('topic' in m || 'id' in m) && ('start' in m) && rows[i + 1]) {
      meta = { title: rows[i + 1][m.topic] || '', start: d(rows[i + 1][m.start]) };
      source = 'Zoom'; i++; continue;
    }
    // Old Teams reports: "Meeting Title<tab>Course"
    if (!map) {
      if (/title|titre/i.test(r[0])) { meta.title ??= r[1]; source ||= 'Teams'; }
      if (/start time|heure de d/i.test(r[0])) meta.start ??= d(r[1]);
      continue;
    }
    if ('waiting' in map && /^(yes|oui|ja|si|sí|sim)$/i.test(r[map.waiting] || '')) continue;
    if ('attended' in map && /^(no|non|nein)$/i.test(r[map.attended] || '')) continue;
    const name = cleanName('name' in map ? r[map.name] : `${r[map.first] ?? ''} ${r[map.last] ?? ''}`);
    const email = isEmail(r[map.email] || '') ? r[map.email] : '';
    if (!name && !email) continue;
    const from = d(r[map.join]), to = d(r[map.leave]);
    const perRow = 'topic' in map || 'id' in map;
    const start = perRow && 'start' in map ? d(r[map.start]) : null;
    const key = perRow ? [r[map.id], r[map.topic], isoDay(start ?? from)].join('|') : '';
    if (!sessions.has(key)) sessions.set(key, { title: perRow ? r[map.topic] || '' : meta.title || '', start: start ?? meta.start ?? null, recs: [] });
    const s = sessions.get(key);
    if (s.start == null || (!meta.start && start == null && from != null && from < s.start)) s.start = from ?? s.start;
    s.recs.push({ name, email, secs: parseDuration(r[map.duration]), from, to });
  }
  if (!sessions.size) throw new Error('unknown');
  return [...sessions.values()].map(s => ({
    title: s.title, start: s.start ?? parseDate(fileName, order), source: source || 'Zoom', guess,
    entries: finish(group(s.recs)),
  }));
}
function group(recs) {
  const g = new Map();
  for (const r of recs) {
    const k = keyOf(r);
    if (!g.has(k)) g.set(k, { name: r.name || r.email, email: r.email, recs: [] });
    g.get(k).recs.push(r);
  }
  for (const v of g.values()) Object.assign(v, presence(v.recs));
  return g;
}
const finish = g => [...g.values()].map(({ name, email, secs, overlap }) => ({ name, email, secs, overlap }));
