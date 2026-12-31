// Maps built in the game (BUILD MAP), as the battlefield sees them: a map's land, sky, flags, houses and parts go into
// the same tables that the game's own maps fill (config.js), before the world is built
import { MAP, TERRAIN, VEGETATION, FLAGS, HQS, BUILDINGS, ROADS, MAP_PROPS } from './config.js';
import { yawTo } from './util.js';
import { PARTS, SIZES, cleanMap } from './mapformat.js';

export const OWN_MAP = 'own-map';   // the mod a map is played as

const WILD = { none: { trees: 0, bushes: 0, rocks: 0 }, some: { trees: 0.45, bushes: 0.7, rocks: 0.5 }, lots: { trees: 1.8, bushes: 1.6, rocks: 1.1 } };
const LAND = {
  grass: { terrain: { hills: 0.2, bumps: 0.25, mountains: 0.75, valley: 0 } },
  hills: { terrain: { hills: 1.15, bumps: 0.6, mountains: 1.1, valley: 0.5 } },
  desert: {
    terrain: { hills: 0.32, bumps: 0.3, mountains: 0.8, valley: 0 }, trees: 0.15, bushes: 0.35, rocks: 2, grass: 0, dry: true,
    palette: { grass: '#c9a874', grass2: '#bd9a66', dirt: '#b08a5a', rock: '#a08466', peak: '#b89a78', town: '#c4a67c', road: '#8f7a60' },
    sky: { skyTop: '#4d86c4', horizon: '#e6d2ae', ground: '#b89b70', hemiSky: '#e3ddcf', hemiGround: '#a1835a', clouds: 0.12 },
  },
  snow: {
    terrain: { hills: 0.35, bumps: 0.35, mountains: 1.1, valley: 0 }, bushes: 0.3, grass: 0, snow: 0.95, dry: true,
    palette: { grass: '#dfe6ec', grass2: '#d2dbe4', dirt: '#c3ccd4', rock: '#8d9299', peak: '#eef2f6', town: '#c9d0d6', road: '#9aa0a5' },
    sky: { skyTop: '#7f9cbc', horizon: '#dbe4ec', ground: '#c9d2da', hemiGround: '#aab6c2', clouds: 0.7 },
  },
  island: { terrain: { hills: 0.2, bumps: 0.25, mountains: 0, valley: 0, level: -15 }, water: 0, grass: 0.9 },
};
const SKY = { day: 'noon', sunset: 'golden', cloudy: 'overcast', night: 'night' };

// The mod that puts a map on (its land and sky are looked up here, by the version of the game that plays it)
export function ownMod(map) {
  const L = LAND[map.land] || LAND.grass;
  return {
    format: 'sixthfront-mod', id: OWN_MAP, name: map.name, version: '1',
    description: 'A map built in the game. Pick it on the main menu, or change it under BUILD MAP.',
    map: { size: { play: SIZES[map.size] || SIZES.medium }, own: map },
    atmosphere: { preset: SKY[map.time] || 'noon', ...(map.time === 'day' && L.sky ? L.sky : {}), ...(L.dry ? { rain: 0 } : {}) },
  };
}

export function applyOwnMap(raw) {
  const map = cleanMap(raw);
  if (!map) return false;
  const L = LAND[map.land], play = SIZES[map.size], W = WILD[map.nature], of = (k) => map.parts.filter((p) => p[0] === k);
  MAP.name = map.name; MAP.randomProps = false; MAP.own = map;
  Object.assign(TERRAIN, L.terrain, { seed: map.seed, islands: [], gorges: [], airfields: [] });
  TERRAIN.palette = L.palette || undefined;
  TERRAIN.water = L.water ?? null;
  if (map.land === 'island') TERRAIN.islands = [[0, 0, play * 1.75, 22, 0.86]];
  VEGETATION.trees = W.trees * (L.trees ?? 1); VEGETATION.bushes = W.bushes * (L.bushes ?? 1);
  VEGETATION.rocks = W.rocks * (L.rocks ?? 1); VEGETATION.grass = L.grass ?? 1;
  MAP.snow = L.snow || 0;
  FLAGS.splice(0, FLAGS.length, ...of('flag').map((p, i) => {
    const id = String.fromCharCode(65 + i);
    return { id, name: `POINT ${id}`, x: p[1], z: p[2], radius: 13, flat: 0, town: false };
  }));
  const b0 = of('base0')[0], b1 = of('base1')[0];
  [[b0, b1], [b1, b0]].forEach(([b, to], i) => { HQS[i] = { x: b[1], z: b[2], yaw: yawTo(to[1] - b[1], to[2] - b[2]) }; });
  const houses = [], towers = [];
  for (const p of map.parts) {
    const D = PARTS[p[0]], odd = p[4] % 2 === 1;
    if (D.house) houses.push([p[1], p[2], odd ? D.house[1] : D.house[0], odd ? D.house[0] : D.house[1], D.house[2], p[5]]);
    if (D.tower) towers.push([p[1], p[2], odd ? D.tower[1] : D.tower[0], odd ? D.tower[0] : D.tower[1], D.tower[2], p[5]]);
  }
  BUILDINGS.splice(0, BUILDINGS.length, ...houses);
  TERRAIN.towers = towers;
  ROADS.splice(0, ROADS.length);
  MAP_PROPS.splice(0, MAP_PROPS.length);
  return true;
}
