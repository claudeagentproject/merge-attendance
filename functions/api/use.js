// Counts visits and completed steps. Stores a day, a step and coarse context.
// No IP address, no browser details, no identifier, nothing from the reports.
const ok = { event: ['visit', 'table', 'export', 'answer'], answer: ['', 'first', '5to14', 'other'], lang: ['en', 'fr'], resumed: ['none', 'under5', '5to14', 'over14'] };
export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('origin') || 'x:';
  const ours = new URL(origin).host === new URL(request.url).host || (env.EXTENSION_ID && origin === 'chrome-extension://' + env.EXTENSION_ID);
  if (!ours) return new Response(null, { status: 403 });
  let b;
  const text = await request.text();
  if (text.length > 400) return new Response(null, { status: 413 });
  try { b = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }
  for (const k in ok) if (!ok[k].includes(b[k])) return new Response(null, { status: 400 });
  const from = String(b.from || '').replace(/[^\w.-]/g, '').slice(0, 60);
  const day = new Date().toISOString().slice(0, 10);
  // Counted from midnight: the expiry must not reveal the time of the visit.
  const expiration = Date.parse(day) / 1000 + 90 * 86400;
  await env.COUNT.put(`${day}:${crypto.randomUUID()}`, '', { expiration, metadata: { event: b.event, answer: b.answer, lang: b.lang, resumed: b.resumed, from } });
  return new Response(null, { status: 204 });
}
