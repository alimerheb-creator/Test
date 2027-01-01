# Modding Sixth Front

A mod is a single JSON text file. Import it from the main menu with **MODS → IMPORT MOD FILE**, or copy its
text and use **PASTE MOD TEXT**. On Android the import button opens your phone's file picker. Mods are saved
on the device and stay on until you turn them off or remove them.

Mods have full control of the game:

- **Data sections** change or add weapons (with their own 3D models and reload styles), gadgets, projectiles,
  classes, movement, rules, scoring, tanks, teams, bot skill, time of day and weather.
- **A map section** builds a whole new battlefield: its size (up to 6 km across), flags, HQs, buildings,
  roads, props, terrain, a sea with islands, and vegetation, or no flags at all for Team Deathmatch.
- **A battle section** makes the mod a battle type of its own, with a card in the main menu's BATTLE picker
  (the game ships TANKS, AVIATION and NAVAL this way).
- **Scripts** can hook into damage, firing, explosions, projectiles, movement, reloading and scoring to change
  or cancel them. They can also spawn explosions, projectiles and bots, move and heal soldiers, build 3D models
  with collision, add HUD elements, bind keys (with touch buttons on phones), run timers, slow down time and
  save data.

The example mods ship with the game (add them from the MODS screen in one tap) and are in [`mods/`](mods/):

| File | What it shows |
| --- | --- |
| `tank-warfare.sfmod.json` | A battle type (TANKS): its own map, extra tanks created from the engine's tank class, every soldier deploying straight into a tank, and tank bots that push from flag to flag |
| `aviation.sfmod.json` | A battle type (AVIATION) that needs the Jets and Bombers mods: a 3 km map (`map.size`), more aircraft per side, everyone flying, and "sky zones" (flags with a `height`) captured from the air and knocked back by bombing |
| `naval.sfmod.json` | A battle type (NAVAL): a sea map (`map.water`, `map.islands`, `terrain.level`), ships built as new vehicles (hull geometry, physics on the water, turrets, ballistic shells, torpedoes, guided missiles, close-in defence, sinking), submarines (a type with `dives: true`: three depths, `NAV.subOrder(ship, ±1)`, hidden from all but sonar, `NAV.hidden(ship, from)`; a ship's `asw` says whether she hunts them with anti-submarine rockets and `sonarK` scales her sonar), bot captains, ship classes on the deploy screen, and multiplayer support through the vehicle hooks |
| `all-out.sfmod.json` | A battle type (ALL-OUT) that needs Helicopters, Jets, Bombers and Naval: two 3 km maps with `airfields`, `gorges` for rivers and a lake, `towers`; an airbase per side drawn by its script (runway, apron, hangars, control tower, helipads, harbour), `__air.launchSpot(aircraft)` putting helicopters on helipads and jets at the runway's end for a takeoff roll, `g.__harbours` for the ships, your bought planes parked on the apron, swimming, and up to 100 soldiers a side |
| `random-wheel.sfmod.json` | A wheel before every match that picks a map and a game mode: replaces DEPLOY through `api.game`, switches other mods on and off, and carries the mods it needs in a `_pack` field |
| `mode-capture-the-flag.sfmod.json` | Capture the Flag: flag models, carrying, returns and scoring, plus bot roles (attack, defend, hunt) by extending the bot code through `api.game` |
| `mode-king-of-the-hill.sfmod.json` | King of the Hill: a single central point that follows whatever map is loaded |
| `hd-weapons.sfmod.json` | A script for brass that flies out and stays on the ground, barrel smoke after a long burst and reflections on your gun (the guns' detailed models are built into the game, `js/guns.js`) |
| `aggressive-reloads.sfmod.json` | Changing every weapon from a script, extending the viewmodel animation through `api.game`, and undoing it with `api.onDisable` |
| `multiplayer.sfmod.json` | Online play: a lobby screen, a host whose game referees the match, shared hosting (every page runs a share of the bots, on foot and at the wheel of tanks, aircraft and ships that go with them, handed out by the host by what each device can take and who is nearest, and a new host taking over from its own copy of the battle when the host leaves), compact snapshots with interpolation, damage, explosions and kills passed between pages (on the game servers every page connects straight to every other, and the host passes a state on only where two can't), fair-play checks (an event only counts from the page that runs the soldier or vehicle behind it, impossible values are turned away, and the host removes a page that keeps sending them), and vehicles that change hands. It patches the engine through `api.game` only while an online game is running. Pages meet through the public PeerJS server and talk over WebRTC data channels, with the claude.ai room capability (`window.claude.use('room')`) as a fallback. A page opened with `?dedicated=<server>` (see `dedicated/`) hosts that public server for good without playing in it (`game.dedicated`: 30 updates a second, nothing drawn) |
| `jets.sfmod.json` | Aviation battles only (`"battles": ["aviation"]`). Twelve flyable jets added as new vehicles: procedural three.js models (the F-16C, F/A-18F, Su-35S and Su-27 are real models packed with `AIR.unpackMesh`, the F/A-18F with its own textures in `FA18_TEX` (paint, bump and glow maps), each control surface a part turning on its own hinge line, their own gear passed to `finish(..., { cs, gear, controls: false })`; the Su-35S's textures share one atlas and its missiles, `internal: true`, hang straight on the model's pylons from `kit.storeGeo` (`'r27'` is the Su-27's R-27); the Su-27's air brake is a hinge driven by the `brake` channel (`userData: { ch: 'brake', k }`, out with AIR BRAKE). Real models come in versions named `part`, `part@1` and `part@2`: `AIR.tier()` is the close-up version this quality shows (0 the full one on Ultra, 1 the lighter one), `AIR.tierOf(part)` a packed part's own, `AIR.unpackMesh(packed, (part) => keep)` unpacks only the parts you want, and `AIR.withFar(model, farGroup)` swaps the close-up model for the `@2` one past a distance set by the quality (140 m on Low up to 380 m on Ultra, scaled by the camera's zoom)), arcade flight physics, lock-on missiles (heat-seeking and radar, `flareResist`), guided bombs (`guided`: metres they search around their landing point), internal weapon bays that open on launch, stealth (`stealth` 0..1: shorter, slower locks against it), flares, ejecting with a parachute, bot pilots, deploy-screen spawn points and a flight HUD, all by extending the game through `api.game`. Landing: with `gearDown` (or fixed gear) a gentle touchdown on level ground sets `onGround` and the aircraft rolls on its wheels (`__air.gearH(a)`, `__air.groundPitch(a)`); `flaps` add lift and drag, and a `flap` strip cut inboard of each aileron hinges down with them (the `ctl.flap` channel) |
| `bombers.sfmod.json` | Aviation battles only. Eight heavy bombers on the same aircraft core as Jets (whichever loads first installs it, the last one off removes it): bomb bays, a bomb sight, AI gun turrets and a gunner seat, contra-rotating propellers, swing wings (`finish(..., { swing })`: hinged panels that sweep back with speed) and cruise missiles the bots fire from a distance. A battle mod can give the guided weapons more to lock on to with `__air.agmTargets = (team) => [...]` (things with `pos` and `alive`), as Aviation does with its airbases |
| `helicopters.sfmod.json` | Built in (the game installs it and keeps it on, like Career and Armory). Four attack helicopters on the shared aircraft core (`kind: 'heli'`: hover physics from `flight.max/accel/climb/vaccel/yawRate/floor`, `finish(..., { rotors, chin })` for spinning rotors (`rotor(pos, radius, blades, rate, { chord, hub, tips })`: aerofoil blades, a rotor head, a motion-blur disc when fast), `glazed(k, stations, [{ z0, z1, bh, sill, arches, panels }])` for a fuselage with its cockpit glazed into it (loft stations take a seventh number, the top half's own height, for a spine or hump that swells out of the body) and a chin gun that follows the sight, `chin` limits; `AIR.unpackMesh(packed)` unpacks a real model packed like the Black Hawk's, the Apache's and the Mi-24's into geometries by part (the Apache and Mi-24 in three versions, as in Jets), and a weapon with `internal: true` hangs no kit pylons or stores, so a type can put its model's own missiles in `model.stores[weapon]`: each one is hidden as it's fired and shown again when rearmed), plus a battle-wide system: your own helicopter per type, career-gated deploy points, shoulder-launched missiles from infantry, and ground support missions (host-run, synced with the `gs` message; `__air.missionFor(team)` gives the active one, and a finished one emits the `groundSupport` event `{ team, by, kind }`) |
| `armory.sfmod.json` | A currency and an upgrade shop: credits from game events, a new screen on the main menu, saving with `api.store`, per-player weapon stats, attachments on the viewmodel and a live 3D preview |
| `gear.sfmod.json` | Built in. A shop paid from the Career's purse (`g.__career.spend(silver, gold)` takes it, `false` if there isn't enough), a key with a touch button (`api.bindKey`), a thermal view (`g.heatVision = true` makes every soldier glow white-hot; with a CSS filter on `#game`) and `soldier.conceal` (0 to 1: bots spot that soldier from that much less far away) |
| `vehicle-interiors.sfmod.json` | Drawing a second scene over the world (like the gun in your hands) for tank and cockpit interiors, live canvas screens and a render-to-texture gun sight. A real model's cockpit is fitted inside the model: `PITS[typeId]` gives its canopy sill down each side (`[z, y, half-width]`), the windscreen's foot, the panel's top and bottom edges and lean, the floor, the consoles' height, the seat, the stick and throttle, and `LAYOUT[name]` lays out its panel, consoles, HUD, stick, throttle and seat (`f18`, `f16`, `flanker`); the model's own insides go on a material flagged `userData.cockpit`, so they hide in the cockpit view while its canopy frame stays. `HPITS` fits the real helicopters' cabins the same way (no frame of its own) |
| `hd-knife.sfmod.json` | A first-person model built in a script with three.js (a gloved hand and a detailed knife), keyframed melee animations, a motion trail, and chaining a viewmodel patch so other mods can patch it too |
| `mode-gun-game.sfmod.json` | A new game mode: loadouts from a script, kill tracking, a HUD, ending the match |
| `mode-hardpoint.sfmod.json` | A new game mode: moving the single flag around the map |
| `mode-last-stand.sfmod.json` | A new game mode: waves of bots spawned and removed by the script |
| `map-dust-ridge.sfmod.json` | A desert map, including a script that repaints the ground |
| `map-iron-forest.sfmod.json` | A dense forest map with fog |
| `map-old-town.sfmod.json` | A city map with a street grid and 59 destructible buildings |
| `heavy-arsenal.sfmod.json` | New weapons, a custom 3D rifle model, a shell-by-shell shotgun reload, a new class |
| `call-ins.sfmod.json` | Key bindings, raycasts, timers, explosions, spawning and removing bots, HUD text |
| `jetpack.sfmod.json` | Held keys, velocity control, particle effects, a HUD bar, cancelling fall damage |
| `explosive-rounds.sfmod.json` | Reacting to bullet hits, changing damage per shot, saved settings |
| `bullet-time.sfmod.json` | Slow motion |
| `karsa-outskirts.sfmod.json` | A complete new map |
| `team-deathmatch.sfmod.json` | A map section with no flags, plus rules and scoring |
| `night-ops.sfmod.json` | Night lighting, tracer colours, team names and uniforms |
| `moon-gravity.sfmod.json` | Movement and rules |
| `hardcore.sfmod.json` | Rules and tank tuning |
| `vampire-rounds.sfmod.json` | A small event script |

Start your own from [`mods/TEMPLATE.sfmod.json`](mods/TEMPLATE.sfmod.json).

## How mods are applied

- Every section is optional. Only include what you want to change.
- Mods are applied top to bottom in the MODS list. If two mods change the same value, the lower one wins.
  Use the UP and DOWN buttons to reorder.
- Numbers are clamped to safe ranges, and anything invalid is skipped. The MODS screen shows a note for each
  adjusted or ignored setting, and for any script error, so a typo never breaks the game.
- Turning a mod off restores the original values exactly and removes everything its script created
  (hooks, timers, models, HUD elements, keys, slow motion).
- A mod with a `map` section rebuilds the battlefield, so the game restarts by itself when you switch it on or
  off (your mod list is kept).
- Mods take part in the battle type picked on the main menu (see [Battle types](#battle-types)). A mod that is
  switched on but doesn't run in the current battle shows **ON · NOT IN THIS BATTLE** and does nothing.
- The examples that ship with the game update themselves: when the game has a newer version of one you
  installed, the new one replaces it (switched on or off as before).
- Your mod list is saved as a small list of which mods are on (rewritten on every switch) plus one saved copy of
  each mod file (written only when the file changes), so it stays reliable with lots of mods installed. The
  Android app also keeps it in files on the phone. If a mod file that ships with the game can't be read back,
  it is fetched again from the game's mods folder. Another copy of the game open at the same time (a second
  tab) can't overwrite your list: every change starts from the newest saved list.
- Keys starting with `_` are ignored, so you can use `"_comment"` fields for notes.

## File layout

```json
{
  "format": "sixthfront-mod",
  "id": "my-mod",
  "name": "My Mod",
  "version": "1.0",
  "author": "You",
  "description": "One or two sentences shown in the MODS screen.",
  "weapons": {}, "gadgets": {}, "projectiles": {}, "classes": {},
  "movement": {}, "rules": {}, "scoring": {}, "vehicles": {}, "teams": [],
  "difficulty": {}, "atmosphere": {}, "botNames": [], "map": {}, "script": [],
  "battle": {}, "battles": []
}
```

Only `name` is required. `id` defaults to the name. Importing a file with the same id replaces the old
version and keeps its on/off state. Files can be up to 4 MB (the game's own mods, read from its folder, up to 16 MB:
their real 3D models).

## Weapons, gadgets, projectiles and classes

These sections are keyed by id. Use an existing id to change it, or a new id (lowercase letters, digits and
`_`, up to 24 characters) together with `"base"` to create a copy of an existing entry and then change it.

```json
"weapons": {
  "ar": { "rpm": 800 },
  "shotgun": { "base": "smg", "name": "M870 BREACHER", "pellets": 9, "model": "shotgun", "reloadType": "shell" }
}
```

### Weapons

Base game ids: `ar`, `smg`, `lmg`, `sniper`, `pistol`, `coax` (the tank machine gun).

| Field | Range / values | Meaning |
| --- | --- | --- |
| `name` | text, 28 chars | Shown in the HUD and killfeed |
| `kind` | `auto`, `semi`, `bolt` | Fire mode. `bolt` works the bolt (or pump) after every shot |
| `rpm` | 1–3000 | Rounds per minute |
| `dmg` | `[near, far]`, 0–1000 | Damage per bullet at close and long range |
| `range` | `[start, end]` metres | Where damage falls from `near` to `far` |
| `pellets` | 1–20 | Bullets per shot (shotguns) |
| `mag`, `reserve` | 1–1000, 0–9999 | Magazine size and spare ammo |
| `reloadType` | `mag`, `box`, `shell` | How it reloads (see below) |
| `reload` | 0.1–20 s | Tactical reload: a round is still chambered |
| `reloadEmpty` | 0.1–20 s | Reload from empty, which also racks the bolt. If you change `reload` only, this scales with it |
| `shellTime` | 0.05–5 s | `shell` reloads: time per round |
| `shellStart` | 0–5 s | `shell` reloads: time to get ready before the first round |
| `openBolt` | true/false | Fires from an open bolt, so nothing is chambered (belt-fed guns) |
| `cycleDelay` | 0–3 s | For `bolt` guns: when the bolt/pump sound plays after a shot |
| `spreadHip`, `spreadAds` | 0–0.5 rad | Accuracy from the hip and aiming |
| `bloom`, `bloomMax` | 0–0.2, 0–0.5 | Extra spread per shot and its cap |
| `recoil` | `[vertical, horizontal]` 0–0.5 | Kick per shot |
| `adsFov`, `adsTime` | 5–90°, 0.03–2 s | Zoom and time to aim |
| `head` | 1–10 | Headshot multiplier |
| `scope` | true/false | Full-screen sniper scope when aiming |
| `sound` | `rifle`, `smg`, `lmg`, `sniper`, `pistol`, `shotgun`, `heavy` | Gunshot sound |
| `model` | `ar`, `smg`, `lmg`, `sniper`, `pistol`, `shotgun`, or a custom model | First-person model (the built-in ones are detailed models of an M4A1, MP7, M249, AWM, Glock 19 and a pump shotgun) |
| `tracer` | colour, e.g. `"#6dff8a"` | Tracer colour |
| `botRange` | 5–400 m | How far away bots start shooting with it |

#### How reloading works

Reloads are realistic and happen in stages, each with its own animation and sound. Nearby soldiers can hear you.

- **`mag`** (detachable magazine, the default). If a round is still chambered, you get a tactical reload:
  the magazine comes out, a fresh one goes in, and you have 30+1. From empty the old magazine drops to the
  ground and you rack the bolt, which is slower (`reloadEmpty`). Partly used magazines go back into your pouch.
  The fullest one is always loaded next, and the HUD shows each spare magazine as a pip. If you switch weapons
  after the magazine is out, it stays out, and the gun only has the chambered round until you reload.
- **`box`** (belt box, like the LMG). The feed cover opens, the box is swapped and the belt laid in. There is
  no chambered round, and the bolt is charged after running dry.
- **`shell`** (one round at a time, like a pump shotgun). Rounds go in one by one. Pull the trigger to stop
  reloading and fire. If the chamber is empty, the gun pumps a round in first.

Pistols lock their slide back when empty. Bolt-action rifles (`kind: "bolt"`) work the bolt after every shot.

#### Custom weapon models

`model` can be an object that builds the gun from simple shapes. Units are metres. The gun sits in your right
hand at the origin: `-z` points down the barrel, `+y` is up and `+x` is to the right.

```json
"model": {
  "sight": "reflex", "sightY": 0.092, "sightZ": -0.06,
  "muzzle": [0, 0.015, -0.68], "grip": [0, -0.075, 0.07], "fore": [0, -0.03, -0.32],
  "charge": [-0.05, 0.03, -0.2], "boltTravel": 0.08,
  "parts": [
    { "shape": "box", "size": [0.056, 0.05, 0.42], "pos": [0, 0.022, -0.1], "color": "#b39a6b" },
    { "shape": "cylinder", "size": [0.012, 0.26], "pos": [0, 0.015, -0.54], "color": "#303236", "metal": 0.6 },
    { "shape": "box", "size": [0.036, 0.13, 0.07], "pos": [0, -0.1, -0.1], "rot": [10, 0, 0], "role": "mag" },
    { "shape": "box", "size": [0.04, 0.012, 0.022], "pos": [-0.04, 0.03, -0.2], "role": "bolt" }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `parts` | Up to 80 shapes: `shape` (`box`, `cylinder`, `sphere`, `cone`), `size` (box `[w, h, length]`, cylinder `[radius, length]` or `[r1, r2, length]` along z, sphere `[radius]`, cone `[radius, length]` pointing forward), `pos` (centre), `rot` (degrees), `color`, `emissive`, `metal` (0–1), `rough` (0–1), `role` |
| `role` | `mag` (comes out and goes in when reloading), `bolt` (charging handle, pulled back), `slide` (pistol slide, locks back when empty), `pump` (slides with each pump), `cover` (LMG feed cover, opens) |
| `sight`, `sightY`, `sightZ` | `reflex` draws a red-dot sight at that height and depth, `none` draws nothing. Aiming lines your eye up with `sightY` |
| `muzzle` | Where the flash and bullets come from |
| `grip`, `fore` | Where your right and left hands hold it |
| `charge` | Where the left hand grabs to rack the bolt |
| `port` | Where shells are loaded (for `shell` reloads) |
| `boltTravel` | How far the bolt, slide or pump moves (metres) |
| `boltAction` | true makes the `bolt` part lift and turn like a bolt-action rifle |
| `pose` | `rifle` or `pistol`, the reload pose |
| `offset` | `[x, y, z]` shift of the whole gun when not aiming |

### Gadgets

Base ids: `ugl` (40mm launcher), `rpg`, `crate` (supply crate), `c4`. A new gadget keeps the behaviour of
its `base`.

Fields: `name`, `ammo` (0–99), `reload` (seconds between uses), `recharge` (seconds; the ammo refills after
it), `projectile` (a projectile id), `adsFov`.

### Projectiles

Base ids: `grenade`, `ugl`, `rocket`, `shell` (tank cannon), `c4`, `crate`. A new projectile behaves like its
`base` (a copy of `rocket` explodes on impact, a copy of `grenade` bounces and uses a fuse).

Fields: `name`, `speed`, `gravity`, `fuse` (grenades), `bounce` (0–1), `radius` (blast radius, metres),
`dmg` (damage to soldiers at the centre), `structural` (damage to walls), `veh` (damage to tanks),
`direct` (extra damage on a direct hit).

### Classes

Base ids: `assault`, `engineer`, `support`, `recon`. New classes appear on the deploy screen (up to 8), and
bots use them too.

Fields: `name` (16 chars), `primary` and `secondary` (weapon ids), `gadget` (gadget id), `grenades` (0–10),
`blurb` (description), `fastRevive` (revive twice as fast), `autoSpot` (spots whatever is in the scope),
`hidden` (removes the class from the deploy screen).

## Game settings

### `rules`

| Field | Default | Range | Meaning |
| --- | --- | --- | --- |
| `gravity` | 20 | 1–60 | Soldier gravity (m/s²) |
| `playerHealth` | 100 | 1–1000 | Max health for everyone |
| `regenDelay` | 5 | 0–60 | Seconds before health regenerates |
| `regenRate` | 14 | 0–500 | Health per second (0 turns regeneration off) |
| `damageScale` | 1 | 0–10 | Multiplies all damage |
| `bulletDamage` | 0.7 | 0–10 | Multiplies bullet damage to soldiers |
| `headshotScale` | 1 | 0–10 | Multiplies headshot bonuses |
| `explosionScale` | 1 | 0.1–4 | Multiplies blast radius |
| `captureSpeed` | 1 | 0.1–10 | Flag capture speed |
| `bleedSpeed` | 1 | 0–10 | Ticket bleed speed |
| `reviveTime` | 2.4 | 0.2–20 | Seconds to revive (Support: half) |
| `downedTime` | 10 | 1–60 | Seconds a downed soldier can be revived |
| `respawnTime` | 5 | 0.5–60 | Bot redeploy delay |
| `spawnProtection` | 1.5 | 0–10 | Invulnerable seconds after spawning |
| `fallDamage` | true | | Fall damage on or off |
| `infiniteAmmo` | false | | Never run out or reload |
| `friendlyFire` | false | | Bullets and blasts hurt teammates |
| `startTickets` | 0 | 0–5000 | Tickets per side (0 uses the match settings) |

### `movement`

`walk` 4.6, `sprint` 7.3, `crouch` 2.5, `prone` 1.1 (m/s), `adsMul` 0.6 (speed while aiming), `jump` 6.2,
`accel` 55, `airAccel` 9, `slideSpeed` 10, `slideTime` 0.85.

### `scoring`

Points for `kill`, `headshot`, `assist`, `capture`, `neutralize`, `revive`, `resupply`, `vehicle`, `spotAssist`.

### `vehicles`

```json
"vehicles": { "tank": { "name": "MBT-6 ARBITER", "health": 1000, "speed": 11, "reverse": 5, "turnRate": 0.8,
  "turretSpeed": 1.15, "reload": 3.2, "botReload": 4.8, "respawn": 35, "perTeam": 2 } }
```

`perTeam` is 0–2 (0 removes tanks). Matches with fewer than 10 soldiers per side get at most one tank each.

### `teams`

A list of up to two teams: first yours, then the enemy. Fields: `name` (16 chars) and uniform colours
`helmet`, `top`, `pants`, `vest`, `tank`. The HUD always shows friendlies in blue and enemies in red.
A tank's camouflage is set with `tank.setSkin('desert')` (the names are in `game.paint.SKINS`, js/paint.js; 'standard' is made from the team's `tank` colour).

The first team's tank is the M1A2 Abrams model (`js/abrams.js`), the second's the T-90A (`js/t90.js`), both made by `tools/tanks.mjs`: `tank` paints its
body (the tracks, guns, lamps and stowage keep their own colours), and changing it rebuilds the model once for every
tank of that team.

A modern team's soldiers are the real soldier model (`js/trooper.js`). Its uniform shows as it is for Vanguard's own
`top` colour (olive and tan); any other `top` greys the whole uniform and tints it that colour (the amber visor keeps
its own), which is how Onyx is in black. `helmet`, `pants` and `vest` dress the period soldiers only.

For an army of the world wars, `gear` dresses the team in period kit instead of plate carriers and rail helmets:
`brodie` (British), `stahlhelm16` (German, 1916, with the side lugs), `stahlhelm` (German, later), `m1`
(American), `ssh40` (Soviet) or `adrian` (French), with webbing in the `vest` colour, leggings in `puttees` and
a wooden rifle. `camo` (0 to 1) is how much of the camouflage pattern shows on the cloth (period wool: 0.2).

```json
"teams": [ { "name": "TOMMIES", "gear": "brodie", "helmet": "#5b5a3f", "top": "#7a6c47", "pants": "#75684a", "vest": "#9a8a62", "camo": 0.2 } ]
```

### `difficulty`

Tune the bot skill levels `easy`, `normal` and `hard`: `reaction` (`[min, max]` seconds), `aimError`
(radians), `turn` (turn speed), `spreadMul`, `burst` (`[min, max]` rounds) and `dmgMul`.

### `atmosphere`

`preset`: `golden` (the game's own: low warm sun on wet ground), `dusk` (used when you name none), `noon`, `overcast` or `night`. `wet` (0 to 1) makes puddles that mirror what stands round them. Any of these override the preset: colours
`skyTop`, `horizon`, `ground`, `sunColor`, `sunLight`, `hemiSky`, `hemiGround`, `cloudColor`, `cloudLit`;
numbers `sunIntensity`, `hemiIntensity`, `fogNear`, `fogFar`, `clouds` (0–1), `stars` (0–2),
`sunElevation` (degrees), `sunAzimuth` (degrees), `exposure`, `envIntensity`, and `rain`: `1` rain or `2` a storm
(when the player's WEATHER setting is AUTO; it greys the sky, wets the ground and thickens the air). A low sun (10–25 degrees) in front of
the player lays a long glittering path on a sea, and sun shafts show when looking toward a bright sun.

### `botNames`

A list of at least four names that replaces the bot name pool.

## Battle types

The main menu has a BATTLE picker: **NORMAL** (the base game: infantry and tanks on the normal maps), plus one
card for every battle mod, installed or shipped with the game. Picking a card installs and switches on that
mod (and the mods it needs) and restarts on its map.

A battle mod has a `battle` section:

```json
"battle": { "name": "NAVAL", "blurb": "Warships among islands", "tagline": "Shown under the title on the main menu.", "order": 3, "needs": ["jets"] }
```

| Field | Meaning |
| --- | --- |
| `name` | The card's title (16 chars), also shown above the main menu's title |
| `blurb` | One line under it on the card |
| `tagline` | Replaces the paragraph under the game's title while this battle is picked |
| `order` | Position of the card (NORMAL is 0) |
| `needs` | Ids of mods this battle needs. Picking the battle installs (from the game's own mods folder) and switches them on, and they run in this battle even if their `battles` list doesn't name it (another battle mod among them runs as a guest: only its script, not its map, rules or vehicles; ALL-OUT needs Naval for its ships, and the Naval mod sees `api.battle()` isn't `naval` and puts a few ships on the water instead of the whole fleet) |
| `maps` | Up to 8 `{ "id", "name", "blurb" }` shown as a MAP row under the cards. The first is the mod's `map` section; the others are taken from the mod's top-level `maps` section by id |
| `modes` | Up to 8 `{ "id", "name", "blurb", "map" }` shown as a MODE row. A mode's `map` is merged over the picked map, for example `{ "flags": [] }` for a mode without flags |

A battle with maps and modes keeps a top-level `maps` section beside `map`:

```json
"battle": {
  "name": "NAVAL", "blurb": "Warships, three seas",
  "maps": [ { "id": "sapphire-strait", "name": "SAPPHIRE STRAIT" }, { "id": "arctic-passage", "name": "ARCTIC PASSAGE", "blurb": "Pack ice" } ],
  "modes": [ { "id": "conquest", "name": "CONQUEST" }, { "id": "fleet", "name": "FLEET BATTLE", "map": { "flags": [] } } ]
},
"map": { "name": "SAPPHIRE STRAIT", "...": "..." },
"maps": { "arctic-passage": { "name": "ARCTIC PASSAGE", "palette": { "grass": "#e6ecef" }, "atmosphere": { "preset": "overcast" }, "...": "..." } }
```

The player's picks are saved per battle; scripts read them with `api.battleMap()` and `api.battleMode()` (the
ids, or `null` for a battle without choices). Changing either restarts on the new map.

Which switched-on mods run where:

- A battle mod runs only in its own battle (its id is the battle's id).
- A mod with `"battles": ["aviation", "normal"]` runs only in those battles. Jets and Bombers use `["aviation"]`.
- A mod with a `map` section and no `battles` replaces the normal battlefield, so it runs in NORMAL only.
- Every other mod runs in every battle.

Battle mods are applied after all the other mods, so their settings win and their scripts can build on what
the other mods set up (Aviation adds aircraft to the Jets and Bombers mods' aircraft core). Scripts can ask
which battle is on with `api.battle()`.

### Vehicle hooks

Vehicles live in `api.game.vehicles`. The engine's own code reads a few fields from every vehicle (`team`,
`pos`, `yaw`, `alive`, `exists`, `driver`, `health`, `maxHealth`, `input`, `hull`) and calls
`update(dt)`, `damage(amount, attacker, weapon)`, `destroy(attacker, weapon)`, `rayHit(...)`, `pushOut(soldier)`,
`rebuildModel()`, `spawn()`, `enter(soldier)` and `removeDriver(soldier, place)`. A vehicle with `slot` 99 is never
spawned by the engine. Optional extras for vehicles of your own (the Naval mod's ships use all of them):

| Field | Meaning |
| --- | --- |
| `blastDist(x, y, z)` | How far a point is from the hull; explosions use it instead of the distance to `pos` (for long vehicles) |
| `ownHud: true` | The engine doesn't draw its tank sight while you drive it |
| `label` | Short name in the squad list and over its head (default `TANK`) |
| `gunName` | A tank's main gun on the HUD (default `120MM CANNON`) |
| `markerHeight` | Height of that marker above `pos` |
| `mpFlags()`, `mpEncode(arr, offset, q)`, `mpApply(a, b, t, dt, newest, nowMs)` | With the Multiplayer mod: extra state bits, writing fields 6–10 and 12 of the vehicle's snapshot record, and showing a vehicle someone else drives (`a` and `b` are the two records around the drawn moment, `t` the mix) |

During an online game the Multiplayer mod also offers `api.game.__mp` (`live()`, `role()`, `send(tag, data)`,
`on(tag, fn)`) for a mod's own messages, and emits the `mpSession` event when a game starts. `role()` can change in
the middle of a game (a player becomes the host when the host leaves), so ask it each time rather than keeping it.
Every page runs some of the bots: a soldier or vehicle with `mp.remote` is someone else's, and a bot without a
`brain` on your page is run by another game, so code that works on bots should only touch those with a `brain`.
A mod's own messages (`send`) aren't checked for fair play: check what you receive yourself (who sent it is the
first argument your `on` handler gets: the sender's place in the game, 0 for the host).

`api.game.motionBlur` (0–1, default 0) blurs the edges of the picture for a sense of speed; the aircraft set it
while you fly a jet fast, every frame, so set it every frame too if you use it.

Other things the bundled mods share on `api.game`:

| Object | From | Offers |
| --- | --- | --- |
| `__career` | Career (built in: the game installs it and keeps it on) | `deployable(tree, base, team)` (tree `ship`, `air`, `tank` or `gun`; `base` a ship class, aircraft type or crew slot number) gives the crew-slot item going into battle, or `null`; `lineup(tree, team)`; `bonus(tree, item)`, the item's own strengths times its modifications that are on (`hp`, `speed`, `turn`, `turret`, `reload`, `rearm`, `dmg`, `ciws`, `dc`, `crit`, `fire`, `flood`, extra `flares`); `itemName(item)`; `used(tree, itemId)` (what you fought in: its modifications get the RP); `owned(cat, id, team)`; `attOwned(gun, attachment)`, `attEquip(gun)`; `setInfinite(on)` (nothing costs anything; the test mod uses it) |
| `__armory` | Armory (built in) | `ATT` (the attachments), `SLOTS`, `slotsFor(weaponDef)`, `refresh()` (refits your guns now) |
| `__ad` | Naval, Aviation | The C-RAM / Phalanx guns: `mounts`, `provide(fn)` (`fn` returns threats `{ pos, vel, team, kind, local, kill(), hurt?(dmg), aim? }` every frame), `setAlarm('track' \| 'fire' \| 'incoming')` |
| `__sk` | Naval, Aviation | Drone strikes and air strikes: `list` of drones, jets, missiles and bombs in the air, `targets(team)` (what a side may strike), `kinds` |
| `__gt` | Naval, Aviation | Ground targets: `list` (`kind`, `team`, `pos`, `hp`, `alive`), `add({ kind, team, x, z, tickets, respawn })` with kinds `radar`, `fuel`, `hangar`, `command`, `battery`, `cram`. The `groundTargetDestroyed` event says when one goes |

## Maps

The `map` section replaces the battlefield. The playable area is the square from -230 to 230 metres on both
axes (x is east, z is south) unless the map sets its `size`. Anything you leave out keeps the Karsa Valley
default.

```json
"map": {
  "name": "KARSA OUTSKIRTS",
  "hq": [ { "x": 205, "z": 0 }, { "x": -205, "z": 0 } ],
  "flags": [
    { "name": "RAIL DEPOT", "x": 90, "z": 70, "radius": 13 },
    { "name": "CHAPEL", "x": 0, "z": -20, "radius": 14, "town": true }
  ],
  "buildings": [ [-20, -40, 4, 3, 2], [18, -42, 3, 3, 2] ],
  "roads": [ [[250, 0], [90, 70], [0, -20], [-250, 0]] ],
  "props": [ { "type": "container", "x": 84, "z": 56, "color": "#8a3b2a" } ],
  "randomProps": true,
  "terrain": { "seed": 4242, "hills": 1.35, "mountains": 1.1 },
  "vegetation": { "trees": 1.6, "grass": 1.2 }
}
```

| Field | Meaning |
| --- | --- |
| `name` | Map name (24 chars), shown on the menu, scoreboard and end screen |
| `hq` | Exactly two HQs, yours first: `x`, `z` and optional `yaw` in degrees (they face the middle by default) |
| `size` | `play`: half the width of the playable square in metres (100–3000, default 240); `world`: half the width of the terrain out to the horizon; `inner` and `fine`: how far out and how finely (in metres) the detailed terrain mesh goes. Big maps get more trees, a longer view and a wider minimap by themselves |
| `water` | Sea level in metres (−60–60), or `null` for none. Terrain below it is under water: ships float on it, shells splash into it, and nothing grows there |
| `islands` | Up to 40 `[x, z, radius, height]` mounds with ragged coastlines, added on top of the terrain (also handy for big mountains on a dry map). Add a fifth number, `cliff` (0.25–0.95), for a flat-topped mesa with sheer sides: it says how far out the flat top reaches before the edge drops (height up to 400) |
| `gorges` | Up to 12 canyons cut into the land along a winding path: `{ "path": [[x, z], ...], "width": 180, "floor": -12, "wall": 0.62 }`. `path` is 2–32 points, `width` the width at the top (20–600), `floor` the height of the bottom (−80–300: below `water` it fills with a river), `wall` how sheer the sides are (0.25–0.95, like an island's `cliff`). Raise the land with `terrain.level` and cut gorges into it for a plateau with river canyons |
| `airfields` | Up to 16 level strips for runways, aprons and helipads: `{ "x", "z", "length", "width", "yaw" }` (yaw in degrees, length along x at 0; `h` sets the height, otherwise the ground's at the centre). The ground is levelled over the strip and blends back over about 50 m round it, with no trees, bushes or rocks on it. The ALL-OUT battle draws its runways and helipads on them |
| `towers` | Skyscrapers: a number (how many the map gets where there's room for them, on dry, level enough ground clear of the flags, HQs, roads and buildings; `0` for none; leave it out for the usual 8, or 16 on big maps) or a list of up to 40 `[x, z, width, depth, height, style]` (style 0 glass, 1 concrete, 2 dark glass; width and depth 10–60, height 30–400). Explosions at a tower's foot bring it down |
| `alps` | Alpine mountains: `{ "height": 800, "treeline": 440, "snowline": 540, "valleys": [{ "path": [[x, z], ...], "width": 300, "wall": 680 }] }`. Ridged mountains over the whole map (sharp crests, peaks and spurs, up to `height` metres, 0–1200; `scale` 0.3–3 makes them broader, `seed` changes them), cut down to the land below by up to 12 valleys: `width` is the level floor (40–1200), `wall` how far its sides rise to the ridges (40–1500). Spruce forest is painted up the valley walls to a ragged `treeline` (a forest of single crowns, lit by the sun), bare rock and scree on the cliffs and above it, snow on the peaks above `snowline` (the palette's `forest` and `snow` colours). Scripts can ask how thick the forest is anywhere with `world.forestAt(x, z)` and the snow with `world.snowAt(x, z)` (0–1) |
| `fields` | Farmland: open, level ground away from towns, roads, water and rock is painted as a patchwork of fields with hedges and lanes between them: `{ "size": 150, "colors": ["#7f8a4a", "#b8a774"], "hedge": "#384326", "angle": 18 }`. `size` is a field's size in metres (30–600), `colors` up to 8 crop colours, `hedge` the hedgerows' colour, `angle` the grid's turn in degrees |
| `flags` | 0–8 capture points: `name`, `x`, `z`, `radius` (5–400), `height` (how high above the flag its zone reaches, 4–3000: give sky zones a few hundred metres so aircraft capture them), `flat` (radius of flattened ground), `town` (paved square with more cover), `id` (defaults to A, B, C…). An empty list `[]` gives Team Deathmatch: no flags, tickets only drop when soldiers die, and bots hunt the enemy |
| `buildings` | Replaces all buildings. Each is `[x, z, width, depth, floors]`, with width and depth in 2.5 m wall panels (2–8) and 1–5 floors. Up to 80. Every building is destructible |
| `addBuildings` | Same format, added to the existing buildings |
| `roads` | Replaces the roads: a list of roads, each a list of `[x, z]` points |
| `props` | Hand-placed cover (up to 400): `type` (`container`, `barrier`, `sandbags`, `crate`, `wreck`, `ruin`, `block`), `x`, `z`, `rot` (0 or 90 degrees), `color`. A `block` also takes `size` `[w, h, d]` and `y` (height above the ground), for walls, towers and platforms |
| `roofs` | `"flat"` gives every house a flat roof, for a map in the desert; `"tiled"` (the default) puts tiles on most one-storey ones |
| `randomProps` | `false` removes the automatic cover around flags, HQs and across the fields |
| `terrain` | `seed` (any number gives a different landscape), `hills` (0–4), `bumps` (0–4), `mountains` (0–3, the ring around the edge), `valley` (−5–5, a dip through the middle; negative makes a ridge), `level` (−80–80, raises or lowers all of it: below `water` for a sea), `deep` (1–6: more than 8 m under the sea the floor falls away that many times faster, deep water for submarines with the coasts and shallows as they were) |
| `vegetation` | Multipliers for `trees`, `bushes`, `rocks` (0–3) and `grass` (0–2) |
| `palette` | The ground's colours as `#rrggbb`: `grass`, `grass2`, `dirt`, `rock`, `peak` (high ground), `town`, `road`, `sand` (beaches), `seabed`, and for the sea `sea` (deep water) and `shallows` (water over sand), and with `alps` `forest` and `snow`. Desert sand, snow, ... (the map screen follows `grass`) |
| `atmosphere` | Only in a battle mod's maps and modes: the same fields as the top-level `atmosphere` section, applied over it while that map or mode is picked |

Ground is flattened automatically around flags, HQs and buildings. The team with more flags makes the other
side's tickets drain once it holds more than half of them.

## Scripts

`script` is JavaScript, written as one string or a list of lines, that runs when the mod is applied. It gets an
`api` object (and `THREE`, the three.js library). Any error is caught and shown on the MODS screen, and the game
keeps running. Some web hosts block scripts. There, the data sections still apply, and the MODS screen says the
script could not run.

**Who can run scripts.** A script has full access to the game, so it could give endless money, ammo or health. The
game therefore only runs the scripts of its own mods and of mods signed by Sixth Front; the script of any other mod
stays off (its maps, weapons, colours and other data sections still work). To get a script mod approved, send it to
Sixth Front. The owner signs it with `node tools/sign-mod.mjs <key.pem> <mod> <signed mod> [code]`; the key file never
goes into this repository. Changing anything in a signed mod breaks its signature. With a code, the mod stays locked
until that code is typed on the MODS screen. A mod can't take the id of one that comes with the game.

**Limits for unsigned mods.** `infiniteAmmo` only works in signed mods, and the numbers that come close to it have
narrower ranges: `mag` up to 250, `reserve` up to 900, gadget `ammo` up to 12 and `recharge` from 8 s, `grenades` up to
6, `playerHealth` up to 200, `regenDelay` from 2 s, `regenRate` up to 50, `damageScale` from 0.5, `bulletDamage` from
0.35, `spawnProtection` up to 5 s, tank `health` up to 3000, bots' `dmgMul` from 0.4, and no `scoring` value above the
game's own.

```js
// SCAR-H headshots do 50% more damage, and your kills knock nearby enemies into the air
api.filter('damage', (d) => {
  if (d.info.headshot && d.info.weapon === 'SCAR-H BATTLE RIFLE') d.amount *= 1.5;
});
api.on('kill', (e) => {
  if (e.killer !== api.player()) return;
  for (const s of api.alive(1 - e.killer.team)) {
    if (s.pos.distanceTo(e.victim.pos) < 6) api.push(s, 0, 7, 0);
  }
});
```

### Events: `api.on(event, fn)`

| Event | Data |
| --- | --- |
| `matchStart` | the game |
| `tick` | seconds since the last frame (game time, so slower in slow motion) |
| `spawn` | the soldier who spawned |
| `fire` | `{ soldier, gun, weapon }` after a shot |
| `bulletHit` | `{ shooter, weapon, x, y, z, victim, vehicle, headshot, material, normal }` |
| `damage` | `{ victim, attacker, amount, info }` |
| `kill` | `{ victim, killer, weapon, headshot, self }` (the victim is downed or dead) |
| `bleedout` | the soldier who bled out |
| `revive` | `{ soldier, by }` |
| `reload` | `{ soldier, gun, stage }` for each stage: `begin`, `out`, `in`, `charge`, `start`, `shell`, `end` |
| `projectile` | the projectile that was launched (`type`, `pos`, `vel`, `owner`) |
| `explosion` | `{ x, y, z, def, owner, radius }` |
| `crate` | a supply crate that landed |
| `flag` | `{ flag, team, type }` where `type` is `captured` or `neutralized` |
| `enterVehicle`, `exitVehicle` | `{ soldier, vehicle }` |
| `vehicleDamage` | `{ vehicle, amount, attacker }` |
| `vehicleDestroyed` | `{ vehicle, attacker, weapon }` |
| `collapse` | a building that collapsed |
| `score` | `{ pts, label }` when the player scores |
| `matchEnd` | `{ winner }` |

`api.off(event, fn)` removes a listener (`api.on` returns the function to pass).

### Hooks: `api.filter(hook, fn)`

A hook runs before something happens. Your function gets an object it can change, and it can return `false` to
cancel the action.

| Hook | Data you can change | Returning `false` |
| --- | --- | --- |
| `damage` | `amount` (also read `victim`, `attacker`, `info.weapon`, `info.headshot`, `info.explosive`, `info.melee`) | No damage |
| `vehicleDamage` | `amount` (also `vehicle`, `attacker`, `weapon`) | No damage |
| `fire` | `spread`, `dmgMul`, `pellets` (also `soldier`, `gun`, `weapon`, `dir`) | The shot doesn't fire |
| `projectile` | `type` (swap to another projectile id; also `owner`, `pos`, `dir`) | Nothing is launched |
| `explosion` | `x`, `y`, `z`, `radius`, `owner`, `def` | No explosion |
| `moveSpeed` | `speed`, `jump` (for each soldier, every frame) | The soldier can't move |
| `reload` | (read `soldier`, `gun`, `weapon`) | The reload doesn't start |
| `score` | `points`, `label` (also `soldier`) | No points |

### Actions

| Call | Does |
| --- | --- |
| `api.player()`, `api.soldiers()`, `api.alive(team?)`, `api.vehicles()` | The player, all soldiers, living soldiers (optionally of one team), tanks |
| `api.flags()`, `api.tickets()`, `api.time()`, `api.state()` | Objectives, ticket counts, game time, and `menu`/`deploy`/`playing`/`paused`/`ended` |
| `api.heightAt(x, z)` | Ground height |
| `api.battle()`, `api.mapSize()`, `api.water()` | The battle type being played (`normal` or a battle mod's id), `{ play, world }` half-sizes of the map, and the sea level (`null` without water) |
| `api.battleMap()`, `api.battleMode()` | The ids of the map and mode picked for this battle, or `null` |
| `api.raycast(from, dir, maxDist, { ignore })` | Returns `{ hit, x, y, z, distance, soldier, vehicle, terrain, normal }` |
| `api.vec(x, y, z)` | A `THREE.Vector3` |
| `api.teleport(soldier, x, y, z)` | Move a soldier (leave out `y` to land on the ground) |
| `api.push(soldier, vx, vy, vz)`, `api.setVelocity(...)` | Add to or set a soldier's velocity |
| `api.heal(soldier, n)`, `api.setHealth(soldier, n)` | Health |
| `api.damage(soldier, n, attacker, weapon)`, `api.kill(soldier, attacker, weapon, revivable)` | Hurt or kill |
| `api.revive(soldier)` | Revive a downed soldier |
| `api.setClass(soldier, id)`, `api.giveWeapon(soldier, slot, id)`, `api.setGadget(soldier, id)`, `api.refillAmmo(soldier)` | Loadouts (`slot` 0 is primary, 1 is sidearm) |
| `api.spawnBot(team, { classId, name, x, z })`, `api.removeBot(soldier)` | Add or remove bots (up to 96 soldiers) |
| `api.fire(soldier)` | Make a soldier fire their weapon |
| `api.explode(x, y, z, { radius, damage, structural, vehicle, owner, name, size })` | An explosion (`size` is the visual size) |
| `api.projectile(type, owner, pos, dir, speed)` | Launch a grenade, rocket, shell, C-4 or any modded projectile |
| `api.setTickets(team, n)`, `api.endMatch(winner)` | Match control |
| `api.setTimeScale(k)`, `api.timeScale()` | Slow motion or fast forward (0.05–4, resets each match) |
| `api.setAtmosphere({ preset, ... })` | Change lighting and weather during play |
| `api.addModel(parts, pos, { collide, rotY, scale, onGround, shadows })` | Build a 3D object from `box`/`cylinder`/`sphere`/`cone` parts (same part format as weapon models, sizes in metres, plus `opacity`). Leave out `pos.y` to stand it on the ground. With `collide: true`, soldiers, bullets and tanks hit it. Returns a handle with `object`, `move(x, y, z)`, `rotate(degrees)`, `setVisible(v)` and `remove()` |
| `api.effect(kind, x, y, z, { size, color, duration, to })` | `explosion` (the rendered fireball, its size and how long it plays following `size`), `flash`, `smoke`, `fire` (a burst of flame particles), `blaze` (a burning 3D fire standing on `y`: `size` 1 is a 6 m flame, `duration` seconds, 10 if not given), `dust`, `blood`, `sparks`, `debris`, `tracer` (to `{x, y, z}`), `shake`. A script with the game object can also call `game.effects.fireAt(x, y, z, scale, seconds, owner)`: with an owner (a vehicle) the fire dies down once the owner is gone or back in action |
| `api.sound(kind, x, y, z)` | `shot:rifle` (any gunshot sound), `explosion`, `foley:charge` (weapon handling: `out`, `in`, `charge`, `slide`, `bolt`, `pump`, `shell`, `drop`, `cover`, `belt`, `grab`, `release`), `whiz`, `hit`, `hit:head`, `kill`, `capture`, `click`. Leave out the position to play it on the player |
| `api.tone(freq, seconds, wave, volume)` | A synthesised beep |
| `api.vibrate(pattern)` | Phone vibration |
| `api.hud.text(id, text, { x, y, color, size, align })` | Text on screen (`x`, `y` in % of the screen) |
| `api.hud.bar(id, value, { label, color, x, y })` | A bar filled 0–1 |
| `api.hud.remove(id)` | Remove a HUD element |
| `api.bindKey(code, label, onPress, onRelease)` | A key (e.g. `"KeyH"`), plus a touch button with that label on phones. Up to 12 |
| `api.isDown(code)` | Whether a key (or its touch button) is held |
| `api.after(seconds, fn)`, `api.every(seconds, fn)`, `api.cancel(timer)` | Timers in game time |
| `api.onDisable(fn)` | Runs when your mod is switched off or the mod list is re-applied. Use it to undo anything you changed directly through `api.game` (everything made with the API is undone for you) |
| `api.store.get(key, fallback)`, `api.store.set(key, value)` | Data saved on the device for this mod |
| `api.toast(text)`, `api.banner(text, colour)`, `api.award(soldier, points, label)`, `api.log(...)` | Messages and score |
| `api.config`, `api.rules`, `api.game`, `THREE` | The live tables, the whole game object and three.js, for anything else |

Soldiers have `name`, `team` (0 is yours), `health`, `maxHealth`, `state` (`alive`, `downed`, `dead`),
`classId`, `pos` and `vel` (vectors), `yaw`, `pitch`, `onGround`, `vehicle`, `guns`, `gun` (in hand), `stats`
and `isPlayer`, plus `eye(v)` and `forward(v)` which fill a vector with the eye position and look direction.
Guns have `def` (the weapon table entry), `mag`, `chamber`, `rounds`, `reserve`, `reloading` and `stage`.
