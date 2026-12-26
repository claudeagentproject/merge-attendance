// Small .xlsx reader and writer, enough for attendance tables.
import { zipSync, unzipSync, strToU8, strFromU8 } from './fflate.js';
const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const col = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
export const cellRef = (c, r) => col(c) + (r + 1);

/** sheets: [{name, widths, freeze:[cols,rows], rows:[[value | {v,f,s}]]}]. Styles: 1 bold, 2 [h]:mm, 3 bold [h]:mm, 4 0.00, 5 grey */
export function writeXlsx(sheets) {
  const files = {};
  const put = (n, s) => { files[n] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s); };
  const NS = 'http://schemas.openxmlformats.org/', main = `xmlns="${NS}spreadsheetml/2006/main"`;
  put('[Content_Types].xml', `<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  put('_rels/.rels', `<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  put('xl/workbook.xml', `<workbook ${main} xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`);
  put('xl/_rels/workbook.xml.rels', `<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  put('xl/styles.xml', `<styleSheet ${main}><numFmts count="1"><numFmt numFmtId="164" formatCode="[h]:mm"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF6B7280"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" applyFont="1" applyNumberFormat="1"/><xf numFmtId="2" applyNumberFormat="1"/><xf fontId="2" applyFont="1"/></cellXfs></styleSheet>`);
  sheets.forEach((sh, i) => {
    const rows = sh.rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => {
      const o = c !== null && typeof c === 'object' ? c : { v: c };
      if (o.v === '' || o.v == null) return '';
      const a = `r="${cellRef(x, y)}"${o.s ? ` s="${o.s}"` : ''}`;
      return typeof o.v === 'number' ? `<c ${a}>${o.f ? `<f>${esc(o.f)}</f>` : ''}<v>${o.v}</v></c>`
        : `<c ${a} t="inlineStr"><is><t xml:space="preserve">${esc(o.v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const [fx, fy] = sh.freeze || [0, 0];
    const pane = fx || fy ? `<sheetViews><sheetView workbookViewId="0"><pane${fx ? ` xSplit="${fx}"` : ''}${fy ? ` ySplit="${fy}"` : ''} topLeftCell="${cellRef(fx, fy)}" activePane="${fx && fy ? 'bottomRight' : fx ? 'topRight' : 'bottomLeft'}" state="frozen"/></sheetView></sheetViews>` : '';
    const cols = sh.widths ? `<cols>${sh.widths.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    put(`xl/worksheets/sheet${i + 1}.xml`, `<worksheet ${main}>${pane}${cols}<sheetData>${rows}</sheetData></worksheet>`);
  });
  return zipSync(files);
}

const unesc = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (a, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e] ?? a);
const texts = x => [...x.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => unesc(m[1])).join('');

/** → {sheetName: rows of strings}. Dates and durations are turned back into text. */
export function readXlsx(bytes) {
  let size = 0;
  const z = unzipSync(bytes, { filter: f => { if (!/\.(xml|rels)$/.test(f.name)) return false; size += f.originalSize; if (size > 2e8) throw new Error('unknown'); return true; } });
  const get = n => z[n] ? strFromU8(z[n]) : '';
  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]));
  const styles = get('xl/styles.xml'), fmts = {};
  for (const m of styles.matchAll(/<numFmt\s[^>]*>/g)) fmts[m[0].match(/numFmtId="(\d+)"/)?.[1]] = unesc(m[0].match(/formatCode="([^"]*)"/)?.[1] || '');
  const xf = [...(styles.match(/<cellXfs[\s\S]*?<\/cellXfs>/)?.[0] || '').matchAll(/<xf\b[^>]*>/g)].map(m => +(m[0].match(/numFmtId="(\d+)"/)?.[1] || 0));
  const kind = s => {
    const id = xf[s] ?? 0, f = (fmts[id] || '').replace(/"[^"]*"|\[\$[^\]]*\]/g, '');
    if (id >= 14 && id <= 17 || id === 22 || /[yd]/i.test(f)) return 'date';
    return id >= 18 && id <= 21 || id >= 45 && id <= 47 || /h/i.test(f) ? 'time' : '';
  };
  const rels = Object.fromEntries([...get('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)].map(m => [m[0].match(/\sId="([^"]*)"/)?.[1], m[0].match(/Target="([^"]*)"/)?.[1]]));
  const out = {};
  for (const m of get('xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)) {
    const target = rels[m[0].match(/r:id="([^"]*)"/)?.[1]] || '';
    const xml = get(target[0] === '/' ? target.slice(1) : 'xl/' + target), rows = [];
    for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row = [];
      for (const c of (r[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = c[1].match(/r="([A-Z]+)/)?.[1];
        const x = ref ? [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : row.length;
        const t = c[1].match(/\bt="(\w+)"/)?.[1], v = c[2]?.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1];
        let val = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? texts(c[2] || '') : unesc(v ?? '');
        if (!t || t === 'n') {
          const k = v != null ? kind(+(c[1].match(/\bs="(\d+)"/)?.[1] || 0)) : '';
          if (k === 'date' || (k === 'time' && +v >= 1000)) val = new Date(Math.round((+v - 25569) * 86400) * 1000).toISOString().slice(0, 19).replace('T', ' ');
          else if (k === 'time') { const s = Math.round(v * 86400); val = [s / 3600 | 0, (s / 60 | 0) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':'); }
        }
        while (row.length < x) row.push('');
        row[x] = val.trim();
      }
      rows.push(row);
    }
    out[unesc(m[0].match(/name="([^"]*)"/)?.[1] || '')] = rows;
  }
  return out;
}
