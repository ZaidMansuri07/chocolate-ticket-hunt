/* POST /api/save: "Move save" transfer codes (see js/cloudsave.js and privacy.html).
   Make a code:  {"save": {"choc-ticket-hunt-3d-v1": {...}, "choc-ticket-hunt-v1": {...}}}
                 -> 201 {"code": "ABCDE-FGHJK", "expires": <Unix ms>}
   Use a code:   {"code": "ABCDE-FGHJK"}  -> 200 {"save": {...}}, or 404 if it is wrong,
                 used already or older than 24 hours.
   Stores only a SHA-256 hash of the code (never the code), the save and the time it was made.
   A row is deleted when its code is used, and expired rows are deleted on every request.
   No account, name, email, IP address or browser details are stored. */
const SITE = 'https://chocolate-ticket-hunt.pages.dev';
const KEYS = new Set(['choc-ticket-hunt-3d-v1', 'choc-ticket-hunt-v1']); // 3D game, classic 2D game
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0/O or 1/I/L to mix up
const CODE_LEN = 10;          // 31^10 codes, about 49.5 bits
const MAX_SAVE = 64 * 1024;   // bytes of save JSON
const MAX_BODY = MAX_SAVE + 1024;
const TTL = 24 * 60 * 60 * 1000;
const MAX_LIVE = 1000;        // codes waiting at once, for all players together (64 MB at most)
const MAX_PER_MIN = 60;       // new codes per minute, for all players together
// Short cooldowns per connection. They live only in this server instance's memory for
// a minute at most and are never written to the database.
const LIMITS = { make: { n: 3, ms: 60000 }, use: { n: 10, ms: 60000 } };
const recent = new Map();

const json = (status, body, extra) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra }
});
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

function tooSoon(kind, ip, now) {
  if (!ip) return 0;
  if (recent.size > 2000) for (const [k, r] of recent) if (now - r.t > 60000) recent.delete(k);
  const { n, ms } = LIMITS[kind], k = kind + ' ' + ip, r = recent.get(k);
  if (!r || now - r.t > ms) { recent.set(k, { t: now, n: 1 }); return 0; }
  if (r.n >= n) return Math.ceil((r.t + ms - now) / 1000);
  r.n++;
  return 0;
}

// reads at most MAX_BODY bytes, so a huge body is refused without being held in memory
async function readBody(request) {
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY) return null;
  if (!request.body) return '';
  const reader = request.body.getReader(), parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { reader.cancel().catch(() => { }); return null; }
    parts.push(value);
  }
  const buf = new Uint8Array(size);
  let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.byteLength; }
  return new TextDecoder('utf-8', { fatal: true }).decode(buf);
}

function newCode() {
  let code = '';
  while (code.length < CODE_LEN) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 248 && code.length < CODE_LEN) code += ALPHABET[b % 31]; // 248 = 8 * 31: no bias
    }
  }
  return code;
}
async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const cleanUp = (db, now) => db.prepare('DELETE FROM save_transfers WHERE created < ?1').bind(now - TTL);

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== SITE && origin !== new URL(request.url).origin) return json(403, { error: 'forbidden' });
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return json(415, { error: 'json_only' });
  let text;
  try { text = await readBody(request); } catch (e) { return json(400, { error: 'bad_request' }); }
  if (text === null) return json(413, { error: 'too_large' });
  let body;
  try { body = JSON.parse(text); } catch (e) { return json(400, { error: 'bad_request' }); }
  if (!isObj(body) || ('save' in body) === ('code' in body)) return json(400, { error: 'bad_request' });

  const now = Date.now(), ip = request.headers.get('CF-Connecting-IP') || '';
  try {
    return 'save' in body ? await make(env.DB, body.save, ip, now) : await use(env.DB, body.code, ip, now);
  } catch (e) {
    return json(503, { error: 'busy' });
  }
}

async function make(db, save, ip, now) {
  if (!isObj(save)) return json(400, { error: 'bad_save' });
  const keys = Object.keys(save);
  if (!keys.length || keys.some(k => !KEYS.has(k) || !isObj(save[k]))) return json(400, { error: 'bad_save' });
  const s3 = save['choc-ticket-hunt-3d-v1'];
  if (s3 && !isObj(s3.up)) return json(400, { error: 'bad_save' }); // a 3D save always has its upgrade levels
  let data;
  try { data = JSON.stringify(save); } catch (e) { return json(400, { error: 'bad_save' }); }
  if (new TextEncoder().encode(data).length > MAX_SAVE) return json(413, { error: 'too_large' });
  const wait = tooSoon('make', ip, now);
  if (wait) return json(429, { error: 'slow_down' }, { 'Retry-After': String(wait) });

  const [, stats] = await db.batch([
    cleanUp(db, now),
    db.prepare('SELECT COUNT(*) AS live, COALESCE(SUM(created > ?1), 0) AS lastMin FROM save_transfers').bind(now - 60000)
  ]);
  const { live, lastMin } = stats.results[0];
  if (live >= MAX_LIVE || lastMin >= MAX_PER_MIN) return json(503, { error: 'busy' }, { 'Retry-After': '60' });

  for (let i = 0; i < 3; i++) { // a clash with a waiting code is very unlikely; just pick another
    const code = newCode();
    const r = await db.prepare(
      'INSERT INTO save_transfers (code_hash, save, created) VALUES (?1, ?2, ?3) ON CONFLICT (code_hash) DO NOTHING'
    ).bind(await sha256(code), data, now).run();
    if (r.meta.changes === 1) return json(201, { code: code.slice(0, 5) + '-' + code.slice(5), expires: now + TTL });
  }
  return json(503, { error: 'busy' });
}

async function use(db, code, ip, now) {
  const wait = tooSoon('use', ip, now);
  if (wait) return json(429, { error: 'slow_down' }, { 'Retry-After': String(wait) });
  const norm = typeof code === 'string' ? code.toUpperCase().replace(/[^0-9A-Z]/g, '') : '';
  if (norm.length !== CODE_LEN || [...norm].some(c => !ALPHABET.includes(c))) return json(404, { error: 'not_found' });
  // deleting the row and reading it back in one step makes each code work only once
  const [, got] = await db.batch([
    cleanUp(db, now),
    db.prepare('DELETE FROM save_transfers WHERE code_hash = ?1 AND created >= ?2 RETURNING save').bind(await sha256(norm), now - TTL)
  ]);
  const row = got.results[0];
  if (!row) return json(404, { error: 'not_found' });
  return new Response('{"save":' + row.save + '}', { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
