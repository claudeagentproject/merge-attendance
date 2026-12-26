// Invented data only: no real attendance report is stored here.
const utf16 = s => { const b = new Uint8Array(2 + s.length * 2); b[0] = 0xff; b[1] = 0xfe; for (let i = 0; i < s.length; i++) { b[2 + 2 * i] = s.charCodeAt(i) & 255; b[3 + 2 * i] = s.charCodeAt(i) >> 8; } return b; };
const L = {
  en: { sum: ['1. Summary', 'Meeting title', 'Attended participants', 'Start time', 'End time', 'Meeting duration'], h2: '2. Participants', c2: 'Name\tFirst Join\tLast Leave\tIn-Meeting Duration\tEmail\tParticipant ID (UPN)\tRole', h3: '3. In-Meeting Activities', c3: 'Name\tJoin Time\tLeave Time\tDuration\tEmail\tRole', d: (m, d, t) => `${m}/${d}/26, ${t > 12 ? t - 12 : t}:00:00 ${t > 11 ? 'PM' : 'AM'}`, u: (h, m) => `${h}h ${m}m 0s`, role: 'Presenter' },
  fr: { sum: ['1. Résumé', 'Titre de la réunion', 'Participants présents', 'Heure de début', 'Heure de fin', 'Durée de la réunion'], h2: '2. Participants', c2: 'Nom\tPremière participation\tDernier départ\tDurée de la réunion\tE-mail\tID du participant (UPN)\tRôle', h3: '3. Activités pendant la réunion', c3: 'Nom\tHeure de participation\tHeure de départ\tDurée\tE-mail\tRôle', d: (m, d, t) => `${String(d).padStart(2, 0)}/${String(m).padStart(2, 0)}/2026, ${String(t).padStart(2, 0)}:00:00`, u: (h, m) => `${h} h ${m} min 0 s`, role: 'Présentateur' },
  de: { sum: ['1. Zusammenfassung', 'Besprechungstitel', 'Teilgenommene Personen', 'Startzeit', 'Endzeit', 'Besprechungsdauer'], h2: '2. Teilnehmer', c2: 'Name\tErster Beitritt\tLetztes Verlassen\tDauer\tE-Mail\tTeilnehmer-ID (UPN)\tRolle', h3: '3. Aktivitäten', c3: 'Name\tBeitrittszeit\tVerlassen um\tDauer\tE-Mail\tRolle', d: (m, d, t) => `${d}.${m}.26, ${String(t).padStart(2, 0)}:00:00`, u: (h, m) => `${h} Std. ${m} Min. 0 Sek.`, role: 'Referent' },
  ja: { sum: ['1. 要約', '会議のタイトル', '出席した参加者', '開始時刻', '終了時刻', '会議の長さ'], h2: '2. 参加者', c2: '名前\t最初の参加\t最後の退出\t会議の長さ\tメール\t参加者 ID (UPN)\t役割', h3: '3. 会議中の活動', c3: '名前\t参加時刻\t退出時刻\t期間\tメール\t役割', d: (m, d, t) => `2026/${m}/${d} ${t}:00:00`, u: (h, m) => `${h} 時間 ${m} 分 0 秒`, role: '発表者' },
};
/** people: [name, email, [[from, to], ...]] in whole hours */
export function teams(lang, title, m, d, people) {
  const l = L[lang], all = people.flatMap(p => p[2].flat()), dur = p => p[2].reduce((t, [a, b]) => t + b - a, 0);
  const out = [l.sum[0], `${l.sum[1]}\t${title}`, `${l.sum[2]}\t${people.length}`, `${l.sum[3]}\t${l.d(m, d, Math.min(...all))}`, `${l.sum[4]}\t${l.d(m, d, Math.max(...all))}`, `${l.sum[5]}\t${l.u(2, 0)}`, '', l.h2, l.c2];
  for (const p of people) out.push([p[0], l.d(m, d, p[2][0][0]), l.d(m, d, p[2].at(-1)[1]), l.u(dur(p), 0), p[1], p[1], l.role].join('\t'));
  out.push('', l.h3, l.c3);
  for (const p of people) for (const [a, b] of p[2]) out.push([p[0], l.d(m, d, a), l.d(m, d, b), l.u(b - a, 0), p[1], l.role].join('\t'));
  return utf16(out.join('\r\n'));
}
