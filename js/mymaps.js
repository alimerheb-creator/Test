// BUILD MAP on the main menu: the maps you built and the ones you got by ID. Building one, playing one, and releasing it:
// the game server keeps the map and gives it an ID (twelve digits) that anyone can type in to play it.
import { KV, NORMAL_MAPS } from './mods.js';
import { esc, saveSettings } from './util.js';
import { OWN_MAP, ownMod } from './ownmap.js';
import { LANDS, TIMES, SIZES, NATURE, SPACE, cleanMap, cleanName, cleanCode, showCode, spaceOf } from './mapformat.js';

const $ = (id) => document.getElementById(id);
const KEY = 'sixthfront.mymaps', NEXT = 'sixthfront.next', MAX_MAPS = 40;
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
const clean = (e) => {
  const map = e && cleanMap(e.map);
  return map && typeof e.id === 'string' ? { id: e.id, map, mine: e.mine !== false, code: cleanCode(e.code), key: typeof e.key === 'string' ? e.key : '', changed: !!e.changed } : null;
};
export function loadMaps() {
  const a = parse(KV.get(KEY));
  return (Array.isArray(a) ? a : []).map(clean).filter(Boolean);
}
const store = (list) => KV.set(KEY, JSON.stringify(list.slice(0, MAX_MAPS)));
export function saveMap(entry) {
  const list = loadMaps(), i = list.findIndex((e) => e.id === entry.id);
  if (i >= 0) list[i] = entry; else list.unshift(entry);
  return store(list);
}

// A different map needs a fresh start of the game: what it goes on with then ({ go: 'build' | 'play' | 'maps' | 'join', id })
export function setNext(next) { KV.set(NEXT, JSON.stringify({ ...next, at: Date.now() })); }
export function takeNext() {
  const n = parse(KV.get(NEXT));
  if (n) KV.remove(NEXT);
  return n && Math.abs(Date.now() - n.at) < 120000 ? n : {};
}

const newId = () => 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
const SAY = {
  network: 'No connection to the game server. Map IDs work in the Android, Windows and iPhone/iPad apps, with internet.',
  no_map: 'There is no map with that ID.', bad_map: 'The server could not read this map.', wrong_key: 'This map was released from another device.',
  too_many: 'That was a lot of maps in a short time. Try again in a few minutes.', too_big: 'This map is too big to release.',
};

export class MyMaps {
  constructor(game, ui) {
    this.game = game; this.ui = ui;
    this.busy = false;
    const opts = (id, table) => { $(id).innerHTML = Object.keys(table).map((k) => `<option value="${k}">${typeof table[k] === 'string' ? table[k] : k.toUpperCase()}</option>`).join(''); };
    opts('mb-land', LANDS); opts('mb-time', TIMES); opts('mb-size', SIZES); opts('mb-nature', NATURE);
    const on = (id, fn) => $(id).addEventListener('click', () => { game.audio.unlock(); game.audio.click(); fn(); });
    on('btn-build', () => this.open());
    on('mb-new', () => this.form(true));
    on('mb-cancel', () => this.form(false));
    on('mb-start', () => this.create());
    on('mb-get', () => this.playCode($('mb-code').value));
    on('mb-back', () => ui.show('main'));
    $('mb-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.playCode($('mb-code').value); });
    $('mb-list').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-do]');
      if (!b || this.busy) return;
      game.audio.click();
      const m = loadMaps().find((x) => x.id === b.dataset.id);
      if (m) this['do_' + b.dataset.do](m, b);
    });
    // (on the pause menu while you try out a map of your own)
    on('btn-back-build', () => { const n = this.testing(); if (n) this.build(n.id); });
  }

  open() { this.ui.show('build'); this.form(false); this.say(''); this.render(); }

  say(text, bad = false) { const m = $('mb-msg'); m.textContent = text; m.classList.toggle('error', bad); }

  form(on) {
    $('mb-form').hidden = !on;
    $('mb-new').hidden = on;
    if (!on) return;
    $('mb-name').value = '';
    $('mb-land').value = 'grass'; $('mb-time').value = 'day'; $('mb-size').value = 'medium'; $('mb-nature').value = 'some';
  }

  render() {
    const list = loadMaps();
    $('mb-list').innerHTML = list.length ? list.map((e) => {
      const m = e.map, id = esc(e.id), btn = (act, text, cls = 'ghost') => `<button class="btn ${cls} small" data-do="${act}" data-id="${id}">${text}</button>`;
      const info = [LANDS[m.land], m.size.toUpperCase(), `${Math.round((spaceOf(m.parts) / SPACE) * 100)}% FULL`, !e.mine && m.by && `BY ${m.by}`].filter(Boolean).join(' · ');
      return `<li class="mod-item ${e.code ? 'ok' : ''}">
        <div class="mod-top"><span class="mod-name">${esc(m.name)}</span><span class="mod-status">${e.code ? 'ID ' + showCode(e.code) : 'NOT RELEASED'}</span></div>
        <p class="mod-meta">${esc(info)}</p>
        <div class="mod-buttons">${btn('play', 'PLAY', 'primary')}${e.mine ? btn('build', 'BUILD') : ''}${e.mine && (!e.code || e.changed) ? btn('release', e.code ? 'RELEASE CHANGES' : 'RELEASE') : ''}${e.code ? btn('copy', 'COPY ID') : ''}${btn('del', 'DELETE', 'ghost danger')}</div>
      </li>`;
    }).join('') : '<li class="mod-empty">No maps yet. Press NEW MAP to build your first one.</li>';
  }

  create() {
    if (loadMaps().length >= MAX_MAPS) { this.say(`You can keep ${MAX_MAPS} maps. Delete one first.`, true); return; }
    const size = $('mb-size').value, far = Math.round(SIZES[size] * 0.8), mid = Math.round(SIZES[size] * 0.45);
    const map = cleanMap({
      name: cleanName($('mb-name').value) || `MY MAP ${loadMaps().filter((e) => e.mine).length + 1}`,
      land: $('mb-land').value, time: $('mb-time').value, size, nature: $('mb-nature').value, seed: Math.floor(Math.random() * 10000),
      parts: [['base0', 0, far, 0, 0, 0], ['base1', 0, -far, 0, 0, 0], ['flag', -mid, 0, 0, 0, 0], ['flag', 0, 0, 0, 0, 0], ['flag', mid, 0, 0, 0, 0]],
    });
    const e = { id: newId(), map, mine: true, code: '', key: '', changed: false };
    saveMap(e);
    this.build(e.id);
  }

  _restart(next) {
    setNext(next);
    this.ui.showRestart();
    setTimeout(() => location.reload(), 60);
  }

  build(id) { this._restart({ go: 'build', id }); }
  do_build(e) { this.build(e.id); }

  // Puts the map on as the NORMAL battle's map and starts a match on it (join: only puts it on; the online game that is
  // played on it is joined after the restart, see mods/multiplayer.sfmod.json)
  play(e, join = false) {
    const g = this.game, mods = g.mods;
    mods.add(JSON.stringify(ownMod(e.map)));
    for (const o of NORMAL_MAPS) if (mods.list.some((m) => m.id === o.id && m.enabled)) mods.setEnabled(o.id, false);
    mods.setEnabled(OWN_MAP, true);
    g.settings.battleType = 'normal';
    saveSettings(g.settings, true);
    if (join) { this._restart({ go: 'join', id: e.id }); return; }
    if (!g.building && !mods.mapChanged()) { g.testMap = e.mine ? { id: e.id } : null; this.ui.renderBattles(); g.startMatch(); return; }
    this._restart({ go: 'play', id: e.id });
  }
  do_play(e) { this.play(e); }

  // the map of yours you are trying out, if you are on one
  testing() { return this.game.testMap || null; }

  async _api(path, body) {
    const g = this.game;
    let r, j = {};
    try {
      r = await fetch(`${g.account.base()}/v3/maps${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
    } catch (e) { throw new Error('network'); }
    try { j = await r.json(); } catch (e) { /* not from the server */ }
    if (!r.ok) throw new Error(SAY[j.error] ? j.error : 'network');
    return j;
  }

  async _work(text, fn) {
    if (this.busy) return;
    this.busy = true;
    this.say(text);
    try { await fn(); } catch (e) { this.say(SAY[e.message] || SAY.network, true); }
    this.busy = false;
  }

  do_release(e) {
    if (!e.map.parts.some((p) => !['flag', 'base0', 'base1', 'clear'].includes(p[0]))) { this.say('Build something on it first.', true); return; }
    this._work('Releasing the map…', async () => {
      const map = { ...e.map, by: cleanName(this.game.settings.playerName, 16) };
      let out;
      try { out = await this._api(e.code ? '/' + e.code : '', { map, key: e.key }); }
      catch (err) { if (err.message !== 'no_map' || !e.code) throw err; out = await this._api('', { map }); }  // (the server lost it: a new ID)
      e.code = cleanCode(out.code) || e.code; e.key = out.key || e.key; e.changed = false;
      saveMap(e);
      this.render();
      this.say(`${e.map.name} is out. Its ID is ${showCode(e.code)}: friends press BUILD MAP, type the ID and play.`);
    });
  }

  async do_copy(e) {
    const code = showCode(e.code);
    try { await navigator.clipboard.writeText(code); this.say(`Copied: ${code}`); } catch (err) { this.say(`The ID is ${code}`); }
  }

  do_del(e, b) {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'SURE?'; return; }
    store(loadMaps().filter((x) => x.id !== e.id));
    this.render();
    this.say(`${e.map.name} is deleted from this device.${e.code ? ' Whoever has its ID can still play it.' : ''}`);
  }

  playCode(text) {
    const code = cleanCode(text);
    if (!code) { this.say('An ID has 12 digits, like 1234-5678-9012.', true); return; }
    this._work('Getting the map…', async () => { this.play(await this.get(code)); });
  }

  // The released map with that ID, kept in your list. fresh: as it is on the server, also when it is one of your own
  async get(code, fresh = false) {
    const map = cleanMap((await this._api('/' + cleanCode(code))).map);
    if (!map) throw new Error('bad_map');
    const old = loadMaps().find((e) => e.code === cleanCode(code));
    const e = old ? (old.mine ? old : { ...old, map }) : { id: newId(), map, mine: false, code: cleanCode(code), key: '', changed: false };
    saveMap(e);
    return fresh ? { ...e, map } : e;
  }

  why(err) { return SAY[err && err.message] || SAY.network; }

  // The ID that gives others exactly this map, or '' when it isn't released (or was changed since)
  codeOf(map) {
    const s = JSON.stringify(map.parts), e = loadMaps().find((x) => x.code && !x.changed && JSON.stringify(x.map.parts) === s);
    return e ? e.code : '';
  }
}
