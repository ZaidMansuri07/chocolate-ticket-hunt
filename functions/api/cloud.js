/* POST /api/cloud: automatic cloud backup (see js/cloudsave.js and privacy.html).
   Each device makes a secret player key (28 characters, about 139 random bits) and keeps it
   in its own storage. The server stores only a SHA-256 hash of the key as the row id, the
   save (at most 64 KB), a revision number and the time of the last backup, plus the "best"
   save: the copy with the most progress so far (longest played; on a tie, most earned). A
   backup with less progress (such as after New game) never replaces the best copy, so the
   player can always get it back. No email,
   password, nickname, age, IP address or browser details. Rows not backed up for 180 days
   are deleted.
   {"op":"put","key":K,"base":R,"save":{...}} -> 200 {"rev":R+1,"updated":ms}
       base is the revision this device last saw (0 = none). 409 if another device has backed
       up since then, 410 if the cloud save was deleted, 429 if less than 10 s since the last one.
   {"op":"get","key":K}    -> 200 {"save":{...},"rev":R,"updated":ms,"best":{...}|null,"bestUpdated":ms}
       or 404. best is null when it is the same as save.
   {"op":"delete","key":K} -> 200 {"deleted":true|false}
   Bodies may be sent as text/plain too, so navigator.sendBeacon can back up as a page closes. */
const SITE = 'https://chocolate-ticket-hunt.pages.dev';
const KEYS = new Set(['choc-ticket-hunt-3d-v1', 'choc-ticket-hunt-v1']); // 3D game, classic 2D game
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const KEY_LEN = 28;               // 31^28, about 139 bits
const MAX_SAVE = 64 * 1024;       // bytes of save JSON
const MAX_BODY = MAX_SAVE + 1024;
const MIN_GAP = 10000;            // at least 10 s between backups of one save
const KEEP = 180 * 24 * 60 * 60 * 1000;
const MAX_DB = 400 * 1024 * 1024; // no new cloud saves once the database is this big (D1 free plan: 500 MB)
// Short limits per connection, kept only in this server instance's memory for a minute at
// most and never written to the database.
// Generous, as a whole class at school can share one IP address; the 10 s gap per save is the main limit.
const LIMITS = { put: { n: 120, ms: 60000 }, get: { n: 60, ms: 60000 }, new: { n: 10, ms: 60000 }, delete: { n: 10, ms: 60000 } };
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
const slowDown = wait => json(429, { error: 'slow_down' }, { 'Retry-After': String(wait) });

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
async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function keyHash(key) {
  const norm = typeof key === 'string' ? key.toUpperCase().replace(/[^0-9A-Z]/g, '') : '';
  if (norm.length !== KEY_LEN || [...norm].some(c => !ALPHABET.includes(c))) return null;
  return sha256(norm);
}
// the same checks as a Move save code (functions/api/save.js)
function checkSave(save) {
  if (!isObj(save)) return null;
  const keys = Object.keys(save);
  if (!keys.length || keys.some(k => !KEYS.has(k) || !isObj(save[k]))) return null;
  const s3 = save['choc-ticket-hunt-3d-v1'];
  if (s3 && !isObj(s3.up)) return null;
  const data = JSON.stringify(save);
  return new TextEncoder().encode(data).length > MAX_SAVE ? 'too_large' : data;
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== SITE && origin !== new URL(request.url).origin) return json(403, { error: 'forbidden' });
  const type = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!type.startsWith('application/json') && !type.startsWith('text/plain')) return json(415, { error: 'json_only' });
  let text;
  try { text = await readBody(request); } catch (e) { return json(400, { error: 'bad_request' }); }
  if (text === null) return json(413, { error: 'too_large' });
  let body;
  try { body = JSON.parse(text); } catch (e) { return json(400, { error: 'bad_request' }); }
  if (!isObj(body)) return json(400, { error: 'bad_request' });
  const hash = await keyHash(body.key);
  if (!hash) return json(400, { error: 'bad_key' });
  const now = Date.now(), ip = request.headers.get('CF-Connecting-IP') || '', db = env.DB;
  try {
    if (body.op === 'put') return await put(db, hash, body, ip, now);
    if (body.op === 'get') {
      const wait = tooSoon('get', ip, now);
      if (wait) return slowDown(wait);
      const row = await db.prepare('SELECT save, rev, updated, best, best_updated FROM cloud_saves WHERE key_hash = ?1 AND updated >= ?2').bind(hash, now - KEEP).first();
      if (!row) return json(404, { error: 'not_found' });
      const best = row.best && row.best !== row.save ? row.best : 'null';
      return new Response('{"save":' + row.save + ',"rev":' + row.rev + ',"updated":' + row.updated + ',"best":' + best + ',"bestUpdated":' + (row.best_updated || 0) + '}',
        { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    if (body.op === 'delete') {
      const wait = tooSoon('delete', ip, now);
      if (wait) return slowDown(wait);
      const r = await db.prepare('DELETE FROM cloud_saves WHERE key_hash = ?1').bind(hash).run();
      return json(200, { deleted: r.meta.changes > 0 });
    }
    return json(400, { error: 'bad_request' });
  } catch (e) {
    return json(503, { error: 'busy' });
  }
}

async function put(db, hash, body, ip, now) {
  const data = checkSave(body.save);
  if (!data) return json(400, { error: 'bad_save' });
  if (data === 'too_large') return json(413, { error: 'too_large' });
  // progress of this save, to keep the best copy (see the top of this file)
  const s3 = body.save['choc-ticket-hunt-3d-v1'] || {};
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const played = num(s3.played), earned = num(s3.earned);
  const base = Number.isSafeInteger(body.base) && body.base >= 0 ? body.base : -1;
  if (base < 0) return json(400, { error: 'bad_request' });
  const wait = tooSoon('put', ip, now);
  if (wait) return slowDown(wait);

  // clean up old saves, then update this one if nobody else has backed up since `base`
  const [clean, upd] = await db.batch([
    db.prepare('DELETE FROM cloud_saves WHERE updated < ?1').bind(now - KEEP),
    // SQLite reads every old value before it sets any, so the CASEs compare with the old best
    db.prepare(`UPDATE cloud_saves SET save = ?2, rev = rev + 1, updated = ?3,
        best = CASE WHEN ?6 > best_played OR (?6 = best_played AND ?7 > best_earned) THEN ?2 ELSE best END,
        best_updated = CASE WHEN ?6 > best_played OR (?6 = best_played AND ?7 > best_earned) THEN ?3 ELSE best_updated END,
        best_earned = CASE WHEN ?6 > best_played OR (?6 = best_played AND ?7 > best_earned) THEN ?7 ELSE best_earned END,
        best_played = MAX(best_played, ?6)
      WHERE key_hash = ?1 AND rev = ?4 AND updated <= ?5 RETURNING rev`)
      .bind(hash, data, now, base, now - MIN_GAP, played, earned)
  ]);
  if (upd.results.length) return json(200, { rev: upd.results[0].rev, updated: now });

  const row = await db.prepare('SELECT rev, updated FROM cloud_saves WHERE key_hash = ?1').bind(hash).first();
  if (row) {
    if (row.rev !== base) return json(409, { error: 'conflict', rev: row.rev });
    return slowDown(Math.max(1, Math.ceil((row.updated + MIN_GAP - now) / 1000)));
  }
  if (base > 0) return json(410, { error: 'gone' }); // deleted (or unused for 180 days)
  // a new cloud save
  const waitNew = tooSoon('new', ip, now);
  if (waitNew) return slowDown(waitNew);
  if ((clean.meta && clean.meta.size_after) > MAX_DB) return json(503, { error: 'busy' });
  const ins = await db.prepare(
    'INSERT INTO cloud_saves (key_hash, save, rev, updated, best, best_played, best_earned, best_updated) VALUES (?1, ?2, 1, ?3, ?2, ?4, ?5, ?3) ON CONFLICT (key_hash) DO NOTHING'
  ).bind(hash, data, now, played, earned).run();
  if (ins.meta.changes !== 1) return json(409, { error: 'conflict' });
  return json(200, { rev: 1, updated: now });
}
