// Maps released from the game's map builder (js/mymaps.js): the server keeps each one under an ID of twelve digits, and
// whoever types that ID in gets the map. One Durable Object keeps them all in its SQLite database. A map is plain data
// and goes through the same check as in the game (js/mapformat.js), so nothing but known parts and numbers is ever kept
// or handed out.
//
//   POST /v3/maps          {map}        -> { code, key }   release a map. The key stays on the device that built it
//   POST /v3/maps/<code>   {map, key}   -> { code }        release its changes, under the same ID
//   GET  /v3/maps/<code>                -> { map, rev }
// Errors: { error: code } with code one of bad_map, no_map, wrong_key, too_big, too_many.
import { DurableObject } from 'cloudflare:workers';
import { cleanMap, PARTS } from '../../js/mapformat.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400' };
const json = (body, status = 200) => Response.json(body, { status, headers: { ...CORS, 'cache-control': 'no-store' } });
const err = (code, status = 400) => json({ error: code }, status);
const MAX_BYTES = 80000;
const HOUR = 3600000;
const LIMIT = { new: 20, change: 60, get: 400 };   // an hour, from one address
const EMPTY = new Set(['flag', 'base0', 'base1', 'clear']);
const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));

export class Maps extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS maps (code TEXT PRIMARY KEY, key TEXT, body TEXT, rev INTEGER, created INTEGER, changed INTEGER, plays INTEGER)');
    this.hits = new Map();   // address -> { at, new, change, get }
  }

  // too much from one address within the hour?
  _over(ip, what) {
    const now = Date.now();
    if (this.hits.size > 20000) for (const [k, h] of this.hits) if (now - h.at > HOUR) this.hits.delete(k);
    let h = this.hits.get(ip);
    if (!h || now - h.at > HOUR) this.hits.set(ip, (h = { at: now, new: 0, change: 0, get: 0 }));
    return ++h[what] > LIMIT[what];
  }

  _row(code) { return this.sql.exec('SELECT * FROM maps WHERE code = ?', code).toArray()[0] || null; }

  _code() {
    for (;;) {
      const r = crypto.getRandomValues(new Uint8Array(12));
      let c = '';
      r.forEach((b, i) => { c += i ? b % 10 : 1 + (b % 9); });
      if (!this._row(c)) return c;
    }
  }

  async fetch(req) {
    const m = /^\/v3\/maps(?:\/(\d{12}))?$/.exec(new URL(req.url).pathname);
    if (!m) return err('no_map', 404);
    const code = m[1] || '', ip = req.headers.get('cf-connecting-ip') || 'local';
    if (req.method === 'GET') {
      if (this._over(ip, 'get')) return err('too_many', 429);
      const row = code && this._row(code);
      if (!row) return err('no_map', 404);
      this.sql.exec('UPDATE maps SET plays = plays + 1 WHERE code = ?', code);
      return json({ map: JSON.parse(row.body), rev: row.rev });
    }
    if (req.method !== 'POST') return err('no_map', 405);
    if (this._over(ip, code ? 'change' : 'new')) return err('too_many', 429);
    if (Number(req.headers.get('content-length') || 0) > MAX_BYTES) return err('too_big', 413);
    const text = await req.text();
    if (text.length > MAX_BYTES) return err('too_big', 413);
    let q = null;
    try { q = JSON.parse(text); } catch (e) { /* not JSON */ }
    const map = q && cleanMap(q.map);
    if (!map || !map.parts.some((p) => PARTS[p[0]] && !EMPTY.has(p[0]))) return err('bad_map');
    const body = JSON.stringify(map), now = Date.now();
    if (code) {
      const row = this._row(code);
      if (!row) return err('no_map', 404);
      if (typeof q.key !== 'string' || (await sha256(q.key)) !== row.key) return err('wrong_key', 403);
      this.sql.exec('UPDATE maps SET body = ?, rev = rev + 1, changed = ? WHERE code = ?', body, now, code);
      return json({ code });
    }
    const key = hex(crypto.getRandomValues(new Uint8Array(24))), hash = await sha256(key), c = this._code();
    this.sql.exec('INSERT INTO maps (code, key, body, rev, created, changed, plays) VALUES (?, ?, ?, 1, ?, ?, 0)', c, hash, body, now, now);
    return json({ code: c, key });
  }
}
