import { decode, parseCsv, parseReport, isoDay, keyOf } from './parse.js';
import { build, hm } from './model.js';
import { writeXlsx, readXlsx, cellRef } from './xlsx.js';
import S from './strings.js';

const lang = document.documentElement.lang === 'fr' ? 'fr' : 'en', T = S[lang];
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const EXT = location.protocol === 'chrome-extension:', SITE = 'https://mergeattendance.pages.dev';
const MARK = 'merge-attendance/1';

let files, sessions, links, separate, removed, picked, order, sample, resumed, created;
function clear() {
  files = []; sessions = []; links = new Map(); separate = new Set(); removed = new Set(); picked = new Set();
  order = ''; sample = false; resumed = 'none'; created = null;
}
clear();
let seq = 0;
const sent = new Set();

/** Anonymous count: which step was reached, never anything from the files. */
function count(event, answer = '') {
  // Chrome's rules ask for consent: the extension sends nothing but the answer the user clicks.
  if (EXT && event !== 'answer') return;
  if (sample || sent.has(event) || new URLSearchParams(location.search).has('test') || !(EXT || /^https?:$/.test(location.protocol))) return;
  sent.add(event);
  let from = EXT ? 'extension' : new URLSearchParams(location.search).get('src') || '';
  try { from ||= document.referrer && new URL(document.referrer).host !== location.host ? new URL(document.referrer).host : ''; } catch { /* no referrer */ }
  fetch((EXT ? SITE : '') + '/api/use', { method: 'POST', keepalive: true, body: JSON.stringify({ event, answer, lang, from: from.slice(0, 60), resumed }) }).catch(() => {});
}

const hash = bytes => { let h = 0xcbf29ce484222325n; for (const b of bytes) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n); return h.toString(36); };

async function add(list) {
  const errors = [];
  for (const f of list) {
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const id = hash(bytes);
      if (files.some(x => x.id === id) || sessions.some(s => s.id.startsWith(id + '-'))) { errors.push(`${f.name}: ${T.dup}`); continue; }
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
        const book = readXlsx(bytes), saved = Object.values(book).find(r => r[0]?.[0] === MARK);
        if (saved) { restore(saved); continue; }
        let last;
        const rows = Object.values(book).find(r => { try { parseReport(r, f.name); return true; } catch (e) { last = e; return false; } });
        if (!rows) throw last || new Error('unknown');
        files.push({ id, name: f.name, rows });
      } else files.push({ id, name: f.name, rows: parseCsv(decode(bytes)) });
      try { read(files.at(-1)); } catch (e) { files.pop(); throw e; }
    } catch (e) { errors.push(`${f.name}: ${T[e.message] && typeof T[e.message] === 'string' ? T[e.message] : T.unknown}`); }
  }
  $('errors').replaceChildren(...errors.map(t => el('li', { textContent: t })));
  render();
  if (sessions.length > 1) count('table');
}
function read(file) {
  parseReport(file.rows, file.name, order).forEach((s, i) => {
    const id = `${file.id}-${i}`;
    if (!sessions.some(x => x.id === id)) sessions.push({ ...s, id, file: file.id, order: seq++ });
  });
}
function restore(rows) {
  created = rows[0][1];
  const days = (Date.now() - Date.parse(created)) / 864e5;
  resumed = days < 5 ? 'under5' : days < 15 ? '5to14' : 'over14';
  for (const [id, day, title, source, name, email, secs, key] of rows.slice(3)) {
    if (!id) continue;
    let s = sessions.find(x => x.id === id);
    if (!s) sessions.push(s = { id, start: day ? Date.parse(day + 'Z') : null, title, source, order: seq++, entries: [], fromSave: true });
    if (!s.fromSave) continue;
    const e = { name, email, secs: +secs };
    if (s.entries.some(x => keyOf(x) === keyOf(e))) continue;
    s.entries.push(e);
    if (key === '-') removed.add(keyOf(e)); else if (key && key !== keyOf(e)) links.set(keyOf(e), key);
  }
}
const opts = () => ({ links, separate, removed, sameDay: $('sameday').checked, minMinutes: +$('min').value || 0 });
const dayText = ms => ms == null ? '' : new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(ms);

function render() {
  const has = sessions.length > 0;
  $('result').hidden = !has; $('intro').hidden = has; document.body.classList.toggle('working', has);
  if (!has) return;
  const { cols, people, suggestions } = build(sessions, opts());
  $('summary').textContent = T.sum(people.length, cols.length);

  const over = new Set(sessions.flatMap(s => s.entries.filter(e => e.overlap).map(keyOf))).size;
  const guess = sessions.some(s => s.guess) || order;
  const notes = [cols.length === 1 && T.one, guess && T.guess, sessions.some(s => s.start == null) && T.nodate, over && T.overlap(over)].filter(Boolean);
  $('notes').replaceChildren(...notes.map(t => el('li', { textContent: t })));
  $('orderwrap').hidden = !guess;

  $('same').hidden = !suggestions.length;
  $('samelist').replaceChildren(...suggestions.slice(0, 5).map(([a, b]) => {
    const label = p => p.name + (p.email ? ` (${p.email})` : '');
    const main = b.email && !a.email ? b : a, other = main === a ? b : a;
    return el('li', {}, el('span', { textContent: `${label(a)}  ·  ${label(b)}` }),
      el('button', { type: 'button', textContent: T.merge, onclick: () => { links.set(other.key, main.key); render(); } }),
      el('button', { type: 'button', className: 'quiet', textContent: T.keep, onclick: () => { separate.add(a.key + '|' + b.key); render(); } }));
  }), ...(suggestions.length > 5 ? [el('li', { className: 'more', textContent: T.andMore(suggestions.length - 5) })] : []));

  const head = el('tr', {}, el('th', { scope: 'col', className: 'who', textContent: T.name }), el('th', { scope: 'col', className: 'tot', textContent: T.total }), el('th', { scope: 'col', textContent: T.attended }), ...cols.map((c, i) => {
    const input = el('input', { type: 'date', value: isoDay(c.start), title: c.title || T.date });
    input.setAttribute('aria-label', `${T.date} ${i + 1}`);
    input.onchange = () => { c.sessions.forEach(s => { s.start = input.value ? Date.parse(input.value + 'T00:00:00Z') : null; s.guess = false; s.dated = true; }); render(); };
    const x = el('button', { type: 'button', className: 'x', textContent: '×', title: T.removeS, onclick: () => { sessions = sessions.filter(s => !c.sessions.includes(s)); files = files.filter(f => sessions.some(s => s.file === f.id)); render(); } });
    x.setAttribute('aria-label', `${T.removeS} (${i + 1})`);
    return el('th', { scope: 'col', className: 'ses' }, el('span', { className: 'cap' }, `${T.session} ${i + 1}`, x), input);
  }));
  $('thead').replaceChildren(head);
  $('tbody').replaceChildren(...people.map(p => {
    const box = el('input', { type: 'checkbox', checked: picked.has(p.key), onchange: () => { box.checked ? picked.add(p.key) : picked.delete(p.key); $('mergesel').hidden = picked.size < 2; } });
    box.setAttribute('aria-label', T.pick(p.name));
    const x = el('button', { type: 'button', className: 'x', textContent: '×', title: T.remove, onclick: () => { removed.add(p.key); picked.delete(p.key); render(); } });
    x.setAttribute('aria-label', T.removeP(p.name));
    return el('tr', {}, el('th', { scope: 'row', className: 'who' }, el('span', { className: 'in' }, box, el('span', { className: 'nm', title: p.email }, p.name), x)),
      el('td', { className: 'tot', textContent: hm(p.total) }), el('td', { textContent: `${p.attended}/${cols.length}` }),
      ...p.cells.map(s => el('td', { className: s ? '' : 'none', textContent: s ? hm(s) : '–' })));
  }));
  picked = new Set([...picked].filter(k => people.some(p => p.key === k)));
  $('mergesel').hidden = picked.size < 2;
}

function exportXlsx() {
  const { cols, people } = build(sessions, opts());
  const n = cols.length, day = s => ({ v: s / 86400, s: 2 });
  const rows = [[T.name, T.email, ...cols.map((c, i) => isoDay(c.start) || `${T.session} ${i + 1}`), T.total, T.decimal, T.attended, T.absent].map(v => ({ v, s: 1 }))];
  people.forEach((p, i) => {
    const r = i + 1, a = cellRef(2, r), z = cellRef(n + 1, r);
    rows.push([p.name, p.email, ...p.cells.map(s => s ? day(s) : ''), { v: p.total / 86400, f: `SUM(${a}:${z})`, s: 3 },
      { v: p.total / 3600, f: `${cellRef(n + 2, r)}*24`, s: 4 }, { v: p.attended }, { v: n - p.attended }]);
  });
  const root = k => { const seen = new Set(); while (links.has(k) && !seen.has(k)) { seen.add(k); k = links.get(k); } return k; };
  const save = [[MARK, created || new Date().toISOString()], [{ v: T.note, s: 5 }], ['session', 'start', 'title', 'source', 'name', 'email', 'seconds', 'person'].map(v => ({ v, s: 5 }))];
  for (const s of sessions) for (const e of s.entries) {
    const k = root(keyOf(e));
    save.push([s.id, s.start == null ? '' : new Date(s.start).toISOString().slice(0, 19), s.title, s.source, e.name, e.email, String(e.secs), removed.has(k) ? '-' : k]);
  }
  const bytes = writeXlsx([
    { name: T.sheet, freeze: [1, 1], widths: [28, 30, ...cols.map(() => 12), 10, 20, 10, 10], rows },
    { name: T.data, widths: [18, 20, 24, 10, 24, 28, 10, 28], rows: save }]);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  el('a', { href: url, download: `${T.file}.xlsx` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  $('status').textContent = T.saved;
  $('ask').hidden = sample || sent.has('answer');
  count('export');
}

function example() {
  clear(); sample = true;
  const who = [['Amina Diallo', 'amina@example.com'], ['Ben Carter', 'ben@example.com'], ['Chloé Martin', ''], ['Diego Ruiz', 'diego@example.com']];
  const mins = [[120, 118, 95, 0], [120, 64, 120, 117], [112, 0, 120, 120], [120, 120, 88, 120]];
  mins.forEach((m, i) => sessions.push({ id: 'example-' + i, order: seq++, start: Date.UTC(2026, 10, 3 + 7 * i), title: 'Example', source: 'Teams',
    entries: who.map(([name, email], k) => ({ name: name === 'Chloé Martin' && i === 2 ? 'Martin Chloe' : name, email, secs: m[k] * 60 })).filter(e => e.secs) }));
  render();
}

for (const id of ['pick', 'pick2']) $(id).onclick = () => $('file').click();
$('file').onchange = async e => { if (sample) clear(); await add([...e.target.files]); e.target.value = ''; };
$('example').onclick = example;
$('export').onclick = exportXlsx;
$('reset').onclick = () => { if (sample || confirm(T.reset)) { clear(); $('errors').replaceChildren(); $('status').textContent = ''; $('ask').hidden = true; $('order').value = ''; render(); } };
$('min').oninput = $('sameday').onchange = render;
$('order').onchange = () => {
  order = $('order').value;
  const keep = sessions.filter(s => !s.file || s.dated);
  sessions = keep; files.forEach(read); render();
};
$('mergesel').onclick = () => {
  const [first, ...rest] = [...picked].sort((a, b) => a.startsWith('n:') - b.startsWith('n:'));
  rest.forEach(k => links.set(k, first)); picked.clear(); render();
};
document.querySelectorAll('#ask button').forEach(b => b.onclick = () => { count('answer', b.value); $('ask').textContent = T.thanks; });
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
addEventListener('drop', async e => { e.preventDefault(); document.body.classList.remove('drag'); if (e.dataTransfer.files.length) { if (sample) clear(); await add([...e.dataTransfer.files]); } });
// A visit starts outside the site. Automated browsers are left out.
if (!navigator.webdriver && !(document.referrer && new URL(document.referrer).host === location.host)) count('visit');
