// Maps built in the game (BUILD MAP): what a map is made of, and the check every map goes through. A map is plain data
// (a name, a kind of land and a list of parts), never code. The game and the game server (server/src/maps.js) share this
// file, so a map that the server keeps for an ID is one that the game can build.
//
//   { v: 1, name, land, time, size, nature, seed, by, parts: [[kind, x, z, y, r, look], ...] }
//
// x and z are the middle of the part and y its foot, in metres; r is how many quarter turns it's turned; look picks one of
// its colours or sizes.
export const LANDS = { grass: 'GRASS', hills: 'HILLS', desert: 'DESERT', snow: 'SNOW', island: 'ISLAND' };
export const TIMES = { day: 'DAY', sunset: 'SUNSET', cloudy: 'CLOUDY', night: 'NIGHT' };
export const SIZES = { small: 110, medium: 170, big: 240 };   // half the side of the battlefield
export const NATURE = { none: 'NONE', some: 'SOME', lots: 'LOTS' };

// size: across, up, deep. snap: the grid its middle stands on. tile: lines up with the walls and floors next to it.
// ground: always stands on the ground. cost: how much of the map's space it takes (what it costs a weak device). max: how
// many a map can have. looks: how many colours or sizes there are
export const PARTS = {
  wall: { name: 'WALL', tab: 'build', size: [4.3, 3, 0.3], snap: 2, tile: true, cost: 1, looks: 4 },
  win: { name: 'WINDOW', tab: 'build', size: [4.3, 3, 0.3], snap: 2, tile: true, cost: 2, looks: 4 },
  door: { name: 'DOORWAY', tab: 'build', size: [4.3, 3, 0.3], snap: 2, tile: true, cost: 2, looks: 4 },
  half: { name: 'LOW WALL', tab: 'build', size: [4.3, 1.1, 0.3], snap: 2, tile: true, cost: 1, looks: 4 },
  floor: { name: 'FLOOR', tab: 'build', size: [4, 0.3, 4], snap: 2, tile: true, cost: 1, looks: 4 },
  stair: { name: 'STAIRS', tab: 'build', size: [4, 3.3, 4], snap: 2, tile: true, cost: 3, looks: 4 },
  pillar: { name: 'PILLAR', tab: 'build', size: [0.6, 3, 0.6], snap: 1, tile: true, cost: 1, looks: 4 },
  block: { name: 'BIG BLOCK', tab: 'build', size: [4, 3, 4], snap: 2, tile: true, cost: 1, looks: 4 },
  house1: { name: 'SMALL HOUSE', tab: 'houses', house: [3, 2, 1], snap: 0.5, ground: true, cost: 12, max: 30, looks: 5 },
  house2: { name: 'HOUSE', tab: 'houses', house: [4, 3, 2], snap: 0.5, ground: true, cost: 25, max: 30, looks: 5 },
  house3: { name: 'BIG HOUSE', tab: 'houses', house: [6, 4, 2], snap: 0.5, ground: true, cost: 40, max: 20, looks: 5 },
  house4: { name: 'FLATS', tab: 'houses', house: [5, 4, 4], snap: 0.5, ground: true, cost: 60, max: 12, looks: 5 },
  tower1: { name: 'TOWER', tab: 'houses', tower: [18, 18, 49.4], snap: 1, ground: true, cost: 30, max: 12, looks: 3 },
  tower2: { name: 'SKYSCRAPER', tab: 'houses', tower: [24, 24, 95], snap: 1, ground: true, cost: 40, max: 8, looks: 3 },
  bags: { name: 'SANDBAGS', tab: 'cover', size: [3.2, 0.95, 0.8], snap: 0.5, cost: 1 },
  barrier: { name: 'ROAD BLOCK', tab: 'cover', size: [3, 0.93, 0.6], snap: 0.5, cost: 1 },
  crate: { name: 'CRATE', tab: 'cover', size: [1.2, 1.2, 1.2], snap: 0.5, cost: 1, looks: 3 },
  cont: { name: 'CONTAINER', tab: 'cover', size: [6.06, 2.6, 2.44], snap: 0.5, cost: 2, looks: 6 },
  car: { name: 'OLD CAR', tab: 'cover', size: [4.3, 1.45, 1.8], snap: 0.5, cost: 3, max: 60, looks: 4 },
  barrel: { name: 'BARREL', tab: 'cover', size: [0.54, 0.86, 0.54], snap: 0.5, cost: 1, looks: 4 },
  tyres: { name: 'TYRES', tab: 'cover', size: [0.6, 0.66, 0.6], snap: 0.5, cost: 1 },
  chest: { name: 'AMMO CHEST', tab: 'cover', size: [1, 0.5, 0.6], snap: 0.5, cost: 1 },
  fir: { name: 'FIR TREE', tab: 'nature', tree: true, snap: 0.5, ground: true, cost: 2, max: 200, looks: 3 },
  leaf: { name: 'TREE', tab: 'nature', tree: true, snap: 0.5, ground: true, cost: 2, max: 200, looks: 3 },
  rock: { name: 'ROCK', tab: 'nature', rock: true, snap: 0.5, ground: true, cost: 2, max: 150, looks: 3 },
  flag: { name: 'FLAG', tab: 'game', snap: 1, ground: true, cost: 0, max: 8 },
  base0: { name: 'YOUR BASE', tab: 'game', snap: 1, ground: true, cost: 0, max: 1 },
  base1: { name: 'ENEMY BASE', tab: 'game', snap: 1, ground: true, cost: 0, max: 1 },
  // (nothing to see: it keeps the wild trees and rocks away, what deleting one of them leaves)
  clear: { name: 'CLEARED', tab: '', snap: 0.1, ground: true, cost: 0, max: 200 },
};
export const TABS = { build: 'WALLS', houses: 'HOUSES', cover: 'COVER', nature: 'NATURE', game: 'FLAGS' };
export const SPACE = 1000;       // how much fits on a map
export const MAX_PARTS = 900;
export const BASE_CLEAR = 22;    // nothing stands this near the middle of a base (soldiers and tanks start there)
export const TREE_SIZE = [1, 1.45, 0.65], ROCK_SIZE = [1.3, 2.6, 4.6];

export const cleanName = (s, max = 24) => String(s || '').toUpperCase().replace(/[^A-Z0-9 .,'!?&+-]/g, '').replace(/\s+/g, ' ').trim().slice(0, max).trim();
export const spaceOf = (parts) => { let n = 0; for (const p of parts) n += PARTS[p[0]].cost; return n; };
// an ID is twelve digits, written 1234-5678-9012
export const cleanCode = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length === 12 ? d : ''; };
export const showCode = (c) => String(c || '').replace(/(\d{4})(\d{4})(\d{4})/, '$1-$2-$3');

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const pick = (v, table, d) => (typeof v === 'string' && has(table, v) ? v : d);
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);

// The map with everything unknown left out and every number inside its limits, or null when it isn't one
export function cleanMap(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.parts)) return null;
  const size = pick(m.size, SIZES, 'medium'), lim = SIZES[size] - 4, count = {}, parts = [];
  let space = 0;
  for (const p of m.parts.slice(0, MAX_PARTS + 2)) {
    if (!Array.isArray(p) || typeof p[0] !== 'string' || !has(PARTS, p[0])) continue;
    const D = PARTS[p[0]], x = num(p[1], -lim, lim), z = num(p[2], -lim, lim), y = num(p[3], -60, 160);
    if (x === null || z === null || y === null) continue;
    const r = num(p[4], 0, 3) | 0, look = num(p[5], 0, (D.looks || 1) - 1) | 0;
    if (D.max && (count[p[0]] | 0) >= D.max) continue;
    if (space + D.cost > SPACE || (parts.length >= MAX_PARTS && D.max !== 1)) continue;
    count[p[0]] = (count[p[0]] | 0) + 1; space += D.cost;
    parts.push([p[0], Math.round(x * 10) / 10, Math.round(z * 10) / 10, D.ground ? 0 : Math.round(y * 100) / 100, r, look]);
  }
  for (const [k, s] of [['base0', 1], ['base1', -1]]) if (!count[k]) parts.push([k, 0, s * Math.round(lim * 0.82), 0, 0, 0]);
  return {
    v: 1, name: cleanName(m.name) || 'MY MAP', land: pick(m.land, LANDS, 'grass'), time: pick(m.time, TIMES, 'day'), size,
    nature: pick(m.nature, NATURE, 'some'), seed: (num(m.seed, 0, 9999) | 0), by: cleanName(m.by, 16), parts,
  };
}
