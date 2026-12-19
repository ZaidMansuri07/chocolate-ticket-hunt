/* POST /api/count: anonymous daily play counts (see js/stats.js and privacy.html).
   Stores only the day, the event name and a running total. It never stores the
   visitor's IP address, browser details or anything else about them. */
const EVENTS = new Set([
  'open_3d', 'open_2d', 'play', 'bonus_open', 'ad_done', 'idea_form', 'gift_redeem',
  'time_1', 'time_5', 'time_15', 'time_30', 'time_60', 'time_60p'
]);
const SITE = 'https://chocolate-ticket-hunt.pages.dev';

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== SITE) return new Response(null, { status: 403 });
  if (Number(request.headers.get('Content-Length') || 0) > 64) return new Response(null, { status: 413 });
  const event = (await request.text()).trim();
  if (!EVENTS.has(event)) return new Response(null, { status: 400 });
  const day = new Date().toISOString().slice(0, 10); // UTC date
  try {
    await env.DB.prepare(
      'INSERT INTO counts (day, event, n) VALUES (?1, ?2, 1) ' +
      'ON CONFLICT (day, event) DO UPDATE SET n = n + 1'
    ).bind(day, event).run();
  } catch (e) {
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 204 });
}
