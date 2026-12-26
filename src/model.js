// Turns sessions into one row per person. No DOM, no network.
import { keyOf, normName, isoDay } from './parse.js';

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
    p = c;
  }
  return p[b.length];
}

/** links: Map(key → key chosen by the user). separate: Set("a|b") the user refused. */
export function build(sessions, { links = new Map(), separate = new Set(), removed = new Set(), sameDay = false, minMinutes = 0 } = {}) {
  // Someone signed in one week and a guest the next: same exact name, one known email.
  const byName = new Map();
  for (const s of sessions) for (const e of s.entries) if (e.email) {
    const n = normName(e.name);
    if (!byName.has(n)) byName.set(n, new Set());
    byName.get(n).add(keyOf(e));
  }
  const root = k => { const seen = new Set(); while (links.has(k) && !seen.has(k)) { seen.add(k); k = links.get(k); } return k; };
  const resolve = e => {
    let k = keyOf(e);
    if (!e.email && !links.has(k)) { const c = byName.get(normName(e.name)); if (c?.size === 1) k = [...c][0]; }
    return root(k);
  };
  const sorted = [...sessions].sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity) || a.order - b.order);
  const cols = [];
  for (const s of sorted) {
    const last = cols.at(-1);
    if (sameDay && last && s.start != null && isoDay(last.start) === isoDay(s.start)) last.sessions.push(s);
    else cols.push({ start: s.start, title: s.title, sessions: [s] });
  }
  const people = new Map();
  cols.forEach((c, i) => c.sessions.forEach(s => s.entries.forEach(e => {
    const k = resolve(e);
    if (removed.has(k)) return;
    if (!people.has(k)) people.set(k, { key: k, name: '', email: '', names: new Set(), cells: Array(cols.length).fill(0) });
    const p = people.get(k);
    p.names.add(e.name);
    if (e.email && (!p.email || keyOf(e) === k)) p.email = e.email;
    if (!p.name || keyOf(e) === k) p.name = e.name;
    p.cells[i] += e.secs;
  })));
  const list = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  for (const p of list) {
    p.total = p.cells.reduce((a, b) => a + b, 0);
    p.attended = p.cells.filter(s => s > 0 && s >= minMinutes * 60).length;
  }
  const suggestions = [];
  const sig = p => normName(p.name), sortSig = p => sig(p).split(' ').sort().join(' ');
  const feats = list.map(p => [p, sig(p), sortSig(p)]);
  if (list.length <= 1500) for (let i = 0; i < feats.length; i++) for (let j = i + 1; j < feats.length; j++) {
    const [a, na, sa] = feats[i], [b, nb, sb] = feats[j];
    if (separate.has(a.key + '|' + b.key)) continue;
    const close = sa === sb || (Math.min(na.length, nb.length) >= 7 && lev(na, nb) <= (Math.min(na.length, nb.length) >= 10 ? 2 : 1));
    // Two people seen in the same session are rarely the same one, unless the names match exactly.
    const together = a.cells.some((x, c) => x > 0 && b.cells[c] > 0);
    if (close && (!together || sa === sb)) suggestions.push([a, b]);
  }
  return { cols, people: list, suggestions };
}
export const hm = secs => { const m = Math.round(secs / 60); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
