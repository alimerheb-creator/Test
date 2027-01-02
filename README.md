# Sixth Front

A browser-based, Battlefield-style combined-arms shooter built with [three.js](https://threejs.org/).
Nearly everything you see (terrain, buildings, soldiers, tanks, textures) is generated in code; what you hear is
real recordings, 1 MB in all.

It is an original game inspired by large-scale Conquest shooters. It is not affiliated with EA or DICE
and uses none of their assets.

## Android app

A ready-to-install APK is in [`apk/SixthFront.apk`](apk/SixthFront.apk) (about 0.8 MB, works offline).

1. Download the APK on your phone.
2. Open it and allow "Install unknown apps" for your browser or file manager when Android asks.
3. Launch **Sixth Front**. It runs full-screen in landscape. The back button pauses, and from the main menu it exits.

Needs Android 7.0 or newer with OpenGL ES 3.0 (almost every phone from the last several years). It is
signed with the debug key in `android/debug.keystore` (password `android`), so future builds from this repo
install as updates. For a Play Store release, sign with your own key instead.

To rebuild it yourself (Ubuntu/Debian; no Android Studio or Gradle needed):

```bash
sudo apt-get install aapt dalvik-exchange zipalign apksigner android-sdk-platform-23 default-jdk nodejs npm
npm install
npm run build:apk        # writes android/build/SixthFront.apk
```

`npm run build:web` alone produces the same offline web build (single bundled script, local fonts) in
`android/build/assets/www`, which you can host anywhere.

## Windows app

A ready-to-run Windows program is in [`exe/SixthFront.exe`](exe/SixthFront.exe) (about 10 MB, nothing to
install, works offline except for multiplayer).

1. Download `SixthFront.exe` and double-click it. It is not signed, so the first time Windows may say
   "Windows protected your PC": click **More info**, then **Run anyway**.
2. The game opens in its own window, maximized. **F11** switches to full screen and back.

It plays in the Microsoft Edge WebView2 Runtime, which comes with Windows 11 and up-to-date Windows 10. Without
it, the game opens in your web browser instead (keep the little Sixth Front box open while you play). Your
progress is kept in `%LOCALAPPDATA%\SixthFront`; delete that folder to start over. Windows 10 or 11, 64-bit.

To rebuild it yourself (Linux, macOS or Windows with Git Bash; needs Node and Go 1.24 or newer, no C compiler):

```bash
npm install
npm run build:exe        # writes windows/build/SixthFront.exe
```

`npm run release` builds both apps and copies them to `apk/SixthFront.apk` and `exe/SixthFront.exe`; the
iPhone app is built by GitHub (below). Every release ships all three together.

## iPhone and iPad app

The iOS app is in [`ipa/SixthFront.ipa`](ipa/SixthFront.ipa) (about 2 MB, works offline except for multiplayer).
GitHub builds it on a Mac from the same game files every time the game changes
([`.github/workflows/ios.yml`](.github/workflows/ios.yml)), and tests it on an iPhone and an iPad simulator: the app
starts a battle by itself and reports its sound, frame rate and any script error every 5 seconds; the screenshots and
reports go into [`ios/test/`](ios/test/). The game's sound plays with the silent switch (or the mute button) on, from
your first tap, and comes back by itself after a call, Siri or another app.

Apple only lets signed apps onto an iPhone, and signing needs an Apple account, so the file is unsigned: install it
with a sideloading tool that signs it with your own Apple ID.

1. On a computer, install **Sideloadly** (Windows or Mac) or **AltStore**.
2. Connect the iPhone or iPad with a cable, open Sideloadly, drop `SixthFront.ipa` in, type your Apple ID and press
   **Start**.
3. On the iPhone: **Settings → General → VPN & Device Management**, tap your Apple ID and **Trust** it. On iOS 16 and
   newer also switch on **Settings → Privacy & Security → Developer Mode** (the phone restarts).
4. Open **Sixth Front**. It runs full screen in landscape, keeps the screen on, and saves on the device.

With a free Apple ID an installed app runs for 7 days before it has to be signed again (AltStore and Sideloadly can
refresh it automatically); a paid Apple Developer account makes it a year. Needs iOS 15 or newer.

No computer at hand? Play it in Safari: put the game on GitHub Pages (see *Play it in a browser*), open it on the
iPhone, then **Share → Add to Home Screen**. It then opens full screen from its own icon.

To build the app yourself on a Mac: `npm install`, `brew install xcodegen`, then `bash ios/build-ipa.sh` (writes
`ios/build/SixthFront.ipa`; `ios/` holds the Swift app that runs the game).

## Play it in a browser

ES modules need to be served over HTTP (opening `index.html` straight from disk won't work):

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Any static file server works (`npx serve`, GitHub Pages, etc.). three.js is loaded from the jsDelivr CDN.

To put the game online for anyone: in the repository on GitHub, open **Settings → Pages**, choose **Deploy from a
branch**, pick this branch and the **/ (root)** folder, and save. The game then plays at
`https://<user>.github.io/<repository>/` (the repository has to be public, or on a paid plan).

## What's in it

- **Conquest on Karsa Valley**: 5 capture points (A–E), two team HQs, tickets that drain on deaths and
  bleed faster for the side holding fewer flags.
- **Houses** of three kinds: plaster over bricks (coming off in places), bare brick with stone round the windows, and
  concrete panels with coloured balconies. One-storey ones mostly have tiled roofs you can stand on, with chimneys and
  gutters. The rooms are furnished: shops with full shelves and
  drinks fridges, diners with a bar and booths, waiting rooms, offices, homes with kitchens and bedrooms, and stores. The
  furniture stops bullets, breaks in explosions and goes with the wall or floor it stands at; lamps light the rooms. Every quality setting
  has the same houses; the small things are drawn only when you are near.
- **Destruction**: every building is made of wall, floor and stair panels with hit points. Rockets,
  40mm grenades, C-4 and tank shells blow holes in walls, upper floors lose their support, and when
  enough of the ground floor is gone the whole building collapses on anyone inside.
- **Stamina and breathing**: about ten seconds of sprinting leaves you out of breath: you can't sprint until you have
  your breath back, you are heard panting, and your sights rise and fall with your breathing (more with a scope, less
  crouched or prone). Aiming, hold **Shift** to hold your breath and steady a shot for a few seconds.
- **Shell shock**: a blast close to you rings your ears, dulls every sound to a thud and blurs your eyes for a few
  seconds; the closer it was, the longer it lasts.
- **Forests on the hills** round the battlefield (HIGH graphics and up).
- **Weather**: rain and storms (WEATHER in the settings: AUTO, where a grey sky often rains and a clear one now
  and then, or always CLEAR, RAIN or STORM). Rain falls in slanting streaks round you, splashes on the ground and the
  sea, and streams past a fast plane in long lines; the ground goes dark and glossy with puddles standing in the flat
  places, mirroring the sky; the light goes soft and grey with hardly a shadow, and you see less far. A storm brings
  wind, harder rain, lightning that lights up the whole sky and thunder rolling in after it. You hear the rain, duller
  under a roof, and it stops when you go indoors.
- **Skyscrapers** on every map, in every kind of battle (infantry, tanks, aviation, naval): clusters of glass, dark
  bronze and concrete towers, 50 to 280 metres tall, some set back near the top, with plant rooms, masts and red
  lights for the aircraft, lit windows at night, and some already burning when the battle starts. Their lobbies stand
  on pillars, so you can run and drive through underneath, and aircraft fly between them (and crash into them). Hits
  set their floors on fire. Explosives at the foot of one bring it down: three C-4 charges stuck to it (or tank shells,
  rockets, a bomb) and it shudders, leans and sinks slowly into a rolling cloud of its own dust, sparks spraying out of
  the crush, glass glittering down the face, slabs tumbling off it, the ground shaking under you, and leaves a smoking
  heap of rubble. Anyone under it is crushed. The map shows them; Career Mode's historical missions don't have them.
- **Soldiers**: a real 3D model of a modern soldier (rail helmet with an amber visor and a mask, plate carrier and
  pouches, radio, knee pads), given a skeleton for the game. They walk, run, crouch, kneel, go prone propped on
  their elbows with the rifle along the ground, bring the rifle up to the shoulder to fight and carry it at the low
  ready when they run, and fall when they're shot (on their back, front or side, the rifle dropping beside them).
  Vanguard wear olive and tan, Onyx black. The full model close up, a lighter one further off and a simple one far
  away (all the far ones in one go), so a battle full of them draws faster than the old blocky soldiers did. Career
  Mode's historical missions keep their period soldiers.
- **Four classes**
  - Assault: M4K carbine, underbarrel 40mm launcher, 2 frags
  - Engineer: VX-9 PDW, RPG-7V (wrecks tanks and walls)
  - Support: KR-250 LMG, supply crates (health and ammo), revives twice as fast
  - Recon: SR-338 bolt-action with a scope that auto-spots, C-4 charges
- **Missiles you carry**: every class also takes a launcher on its back, picked on the deploy screen. The **STINGER**
  looks for heat: aim it at a plane or helicopter, wait for LOCKED and the solid tone, and it chases its target by
  itself (flares can fool it). The **KORNET** follows a laser: it flies to whatever is in your sight until it hits, and
  two of them stop a tank. `4` or the **MISSILE** button takes one out, and again swaps to the other.
- **Call in a car**: `H` or **CAR** drops an unarmed car by parachute where you stand: a Humvee, a pickup, a buggy or
  a cargo truck. It can be switched off under SPECIAL OPTIONS.
- **Keyboard and mouse everywhere**: also on iPads and Android tablets with one connected, with the controls you know
  from Counter-Strike and Half-Life. Touch the screen to get the touch buttons back.
- **The guns in your hands** are modelled in detail from the real guns' measurements: the carbine is an M4A1 with
  flat dark earth furniture, a front sight base, an A2 flash hider and a holographic sight; the PDW an MP7 with its
  magazine in the grip, the foregrip let down and a red dot; the LMG an M249 with its belt rising from the pouch
  into the feed cover, the carry handle, heat shield and folded bipod; the sniper rifle an AWM in its green
  thumbhole stock with a big scope; the sidearm a Glock 19; the shotgun a pump gun with a ghost-ring sight; the
  RPG-7V with its wooden heat guards, optical sight and a PG-7V rocket; the 40mm launcher an M203 under the
  carbine. Their magazines, bolts, slides, pumps and the M249's feed cover (hinged at the front, like the real one)
  move as you reload, and the armory's attachments fit them.
- **Tanks**: drivable MBT with a stabilised turret, 120mm cannon, coaxial MG, third-person and gunner
  zoom views. Tanks crush walls, trees and soldiers. Bots drive them too. Both sides' tanks are the
  game's own detailed models, made in code by `tools/tanks.mjs` from the real tanks' measurements: Vanguard's the
  **M1A2 Abrams** (its angled cheek armour, gunner's sight and commander's viewer, both roof machine guns, the
  bustle rack with its kit, armoured skirts, exhaust grilles, seven road wheels and 78 track links a side) and Onyx's
  the **T-90A** (the wedge of reactive armour round the turret, Shtora's two red eyes, smoke launchers, the
  commander's machine gun, fuel cells, fuel drums and log, six road wheels and 82 links a side), each in its side's
  paint with mud low down and shade baked into every corner. The running gear moves: the links run round the wheels as
  the tank drives, the wheels, idlers and sprockets turn, each side by how far its track has rolled (in a turn the
  outer one further, turning on the spot one forward and one back), for every tank you see close up, other players'
  too. The turret and gun turn and elevate as you aim and the shell leaves the real muzzle. A destroyed tank burns out
  into its own wreck: the Abrams with its turret knocked askew, a track thrown and wheels off, the T-90 with its turret
  blown off and lying across the back. Each comes in three versions: the full model close up on Ultra (about 29,000
  triangles), a lighter one close up on Low, Medium and High (about 11,000 and 12,100) and a simple one far away (about
  2,900, its running gear still): past 60 m on Low, 85 m on Medium, 120 m on High and 200 m on Ultra (zoomed in
  through a sight it counts as nearer).
- **Soldiers**: modelled with shaped limbs and joints, a plate carrier with magazine pouches, radio and
  assault pack, a helmet with headset and NVG mount, camouflage on the uniform, and a carbine with optic, magazine
  and foregrip. They shoulder the rifle when fighting and carry it at low ready when running or with no enemy
  about; knees bend as they walk, crouch (kneeling on one knee) and crawl. When they die their knees give way and
  they fall back, forward or to the side, limbs loose, and the rifle drops beside them.
- **AI squads**: up to 20 v 20 bots with reaction time, aim error, burst fire, strafing, grenades,
  anti-tank rockets, reviving downed teammates and dropping supply crates. Three skill levels.
- **Real sounds**: guns, blasts, tank cannon, magazines and bolts, steps, falling brass, engines, rotors, rain, wind and
  thunder are recordings of the real thing. Close up you hear the crack of the gun, from far off a dull pop and its
  echo, and sound takes its time: a blast 340 m away is heard a second after you see it.
- **Realistic reloading**: magazines physically come out and go in, and every stage has its own sound. A
  tactical reload keeps the chambered round (30+1), while an empty reload drops the magazine on the ground and
  racks the bolt. Partly used magazines go back in your pouch (shown as pips on the HUD), and a magazine that
  came out stays out if you switch weapons. The LMG opens its feed cover to swap belt boxes, and shotguns load
  one shell at a time (fire to interrupt). Bolt-action rifles work the bolt after every shot, pistol slides
  lock back when empty, and you can hear enemies reloading nearby.
- **Battlefield staples**: downed state and revives, squads with squad spawning, spotting, suppression,
  bullet damage falloff, headshots, hitmarkers, killfeed, score popups, scoreboard, minimap, full map,
  sliding, prone, out-of-bounds timer. **SOLDIER OUTLINES** (on unless you switch it off in the settings): a rim of
  light round every soldier, warm on the enemy and cool on your side, that turns into a glow at a distance, so
  people are easier to spot against the ground. Getting into a vehicle or a seat (and out of it) the view moves
  there instead of jumping. Bullets do 70% of their old damage to soldiers (a rifle takes about six
  body hits up close), so you have time to see where you're being shot from.
- **Painted guns**: every gun in your hands has its own painted surface (js/gunpaint.js, js/gunart.js): edges worn to bare
  steel, scuffed polymer, a stippled grip, wood grain, screws, seams and stamped markings. A gun's pieces are one mesh, so it
  costs fewer draw calls than a plain one; Low uses half-size pictures with no relief. Armory finishes go on over the wear.
- **Vehicle paint**: VEHICLE PAINT in the settings picks the camouflage of the tank or Black Hawk you drive: standard,
  woodland, desert, winter, urban, digital, midnight or veteran. Looks only, it never changes how a vehicle fights. Each
  vehicle has one painted picture (js/paint.js, js/paintart.js) that does for every skin: chips down to bare metal on the
  edges, panel lines, bolts, streaks, mud. On LOW it's half the size and without the relief, and costs no more than before.
- **In your hands**: tactical gloves (coyote brown with dark cuffs and palms) and camouflage sleeves of woven cloth, the support arm reaching in from the lower left, and flat dark earth furniture (handguard, stock, grip, magazine) on the assault rifles. A mod's army uniform replaces the camouflage with its own colour.
- **Barrel smoke**: each shot leaves a faint puff at the muzzle, and a barrel heated by a long burst smokes afterwards, thin wisps curling up past the sights.
- **Graphics**: a gritty grade (a firmer contrast curve, cooler shadows and warmer lights), fine grit on the ground close to you, HDR rendering with ambient occlusion (from Medium up: soft shadowing in corners, under vehicles and where things meet the ground), sunlit haze (distant ground glows toward the sun), cloud shadows drifting over the land, heat haze shimmering behind jet engines and round explosions, sunlight glowing through leaves and grass when you look toward it, bullet holes in walls, crates, rock, metal and the ground, spent cases flying out of the ejection port (red shells from the shotgun), tank tracks pressed into the dirt behind every tank, soft contact shadows under distant soldiers and tanks (beyond the reach of the sun's shadows), ships of weathered steel (rust weeping down the sides, plate seams, a stained waterline, non-skid decks), ships trailing a wake of broken foam that spreads and fades behind them, bloom, sun glare and lens ghosts, ACES tone mapping with colour grading,
  film grain and vignette, image-based reflections (the weapon in your hands too: rounded machined edges, bead-blasted steel and stippled polymer, rail teeth, ports, sights, muzzle devices and butt pads, gloved fingers round the grip, a muzzle flash that lights the gun), ground that varies in big drier and greener patches instead of repeating, weathered and mud-spattered tanks with skirts, road wheels and tracks, plank crates, normal-mapped walls and ground, wind-blown grass and trees,
  textured smoke, MSAA (FXAA edge smoothing on Medium, where there is no MSAA, with a light sharpening after it) and soft shadows. The picture is kept clear: a light bloom only on what's really bright, a thin sunlit haze, a small sun glare, and the air clear enough to see well over a kilometre on the ground and several in the air. On a phone or tablet each quality has a budget of pixels (a big iPad's screen at full sharpness is more than its graphics can fill 60 times a second: Medium draws about 1.5 million pixels there), Medium leaves out the ambient occlusion and the traced reflections of the hills in the sea, the shadows are filtered more cheaply, the HUD is drawn at no more than about two million pixels with hard shadows behind its text, and the resolution steps down further (to 55%) and sooner when the frames come slowly. From Medium up: firs made of sprays of needles and broadleaf trees of
  leaf clusters (with barked trunks and shadows the shape of the foliage), weathered and lichened boulders;
  buildings with window frames and sills, glass that reflects the sky, mullions, shutters, string courses,
  cornices and coping, a darker plinth, dressed stone at the corners, iron balconies, downpipes and air
  conditioners, water tanks and aerials on the roofs (all of it goes with the wall it is on); explosions with a
  simulated fireball (burning gas that swells, rolls up and darkens into a cloud of soot, lit by the sun and the sky of the
  moment, jets of earth shot out of the ground; about 10 m across for a shell and three times that for a 2,000 lb bomb), a ring of dust blown out
  along the ground, sparks and embers, a column of smoke that hangs for a while and a scorch mark left behind, and
  broken lumps of masonry or earth flying out trailing dust; fires: a burning flame, hot yellow at its root and dark
  red at its tips, its tongues each leaping up and sinking back on their own and bending in the draught, the tips
  flickering out and back, embers flying up off it, on every destroyed tank and every aircraft wreck as long as it
  lies there and where a bomb hit the ground, each as big as what is burning (a bomber's wreck burns biggest).
  Presets: Auto, Low, Medium, High, Ultra (Auto picks Medium on phones and High on desktop). Kept light: soldiers
  more than 60 m away (further through a scope) are drawn as one merged figure each, all of them in a handful of
  draws, not six jointed parts apiece, and the sun's shadows are redrawn every second frame (every frame when you're
  moving fast).
- **Cockpits, tank and ship's bridge you can work** (Vehicle Interiors): the switches, buttons and levers are where
  they are in the real thing and do their real job. The jets that are real 3D models have their own cockpits, built
  inside the model's own canopy and frame (its rough insides hidden, nothing doubled) to its measurements, and laid
  out like the real one: the **F/A-18F** front seat with its left and right DDIs high either side of the up-front
  keypad, the MPCD map below, the master arm panel with A/A and A/G and the emergency jettison, the gear and hook
  handles, the engine and fuel display, the fire and LOCK/SHOOT lights on the glare shield, twin throttles, a centre
  stick with the weapon select (AMRAAM, Sidewinder, gun) and the NACES seat, the back seat's officer behind you; the
  **F-16C** with its bubble canopy and no bow at all, the keypad and data display under the HUD on its pedestal,
  airspeed, altimeter, a live radar warning scope, the attitude ball over the heading between two small MFDs, the
  side stick on the right console and the ACES II seat leaning back 30 degrees; the **Su-35S** with its two big
  MFI-35 screens; the **Su-27** with its turquoise panel of round dials, a small radar screen and twin throttles; the
  Flankers' K-36 seat with its two handles. The real Mi-24 and Apache keep their own canopy frames over the cockpit
  fitted inside them. A modern fighter has well over a hundred: three screens, each
  ringed by twenty option buttons, with five pages to pick from (RDR radar with range and RWS/TWS mode, SMS stores
  with weapon select, HSD a map of the zones and aircraft, ADI attitude with speed, altitude and heading, ENG the
  engine and fuel), brightness and a swap button; the up-front keypad under the HUD with its data display (tune the
  radios, pick a steerpoint, A-A and A-G master modes); sixteen caution lights that come on with what is happening
  (engine fire, hydraulics, a missile launched at you, radar lock, stall, gear down too fast, fuel low...) with the
  MASTER CAUTION and WARNING lights and a lamp test; standby airspeed, altimeter, climb and compass; switch and knob
  panels down both consoles (screen, keypad, radar and HUD power, the radar warning receiver, the cabin lights,
  countermeasures on AUTO to fire flares at a missile launch, fuel, start, lights, trim, canopy, oxygen and more);
  the landing gear handle, flaps and master arm; the trim hat, pickle and management switches on the stick; and on
  the throttle the air brake, the DOGFIGHT switch (straight to the gun) and the countermeasures switch. The ejection
  handle is between your knees (pull it twice). The cabins are painted metal plates with their seams and screw
  heads in relief, and the sun casts their shadows (the canopy bow sweeping across the panel as you turn). The Cold
  War jets have round dials instead of screens, all of them live (airspeed, altitude, climb, rpm, compass), and the
  switches of their day. WW1 and WW2
  fighters have their own cockpits: the guns' breeches in front of you with their charging handles (yank one to
  clear a jammed, overheated gun), the brass magneto switch that cuts the engine, the reflector gunsight with its
  switch, flaps, the undercarriage lever, the gun safety. Bombers: gear, flaps, lights, bomb arming, the bail-out
  alarm bell. Helicopters: master arm, flares, weapons, lights. The tank: main gun / coax, the laser rangefinder,
  the smoke grenade launchers, the fire suppression, the hatch. A warship's bridge (C in a ship): the helm (helm
  orders hold until you change them), the engine telegraph, the radar screen, weapons, HE/AP, damage control,
  decoys and smoke, the rudder angle indicator and speed log over the windows, the officer of the watch and a
  lookout. A submarine's control room (C in a submarine), inside the curved pressure hull under its pipes and
  valves: the ship control panel (a live display of depth, ordered depth, heading, speed, trim and the water under
  the keel, depth and heading gauges, DIVE, SURFACE, a guarded EMERGENCY BLOW, AHEAD / ASTERN and the helmsman's
  yoke), the sonar waterfall and contact list to port, fire control to starboard (the tactical plot with your
  torpedoes running, a lamp per tube, TORP / MSL, FIRE, countermeasures, damage control, SCOPE to raise the
  periscope), the two periscopes behind you and the crew at their stations; deep down the lights go red. On a phone tap a control (the PANEL button looks down at the panel); on a computer hold ALT and click
  (the head tips down to the panel). Every control has a key too (its tooltip says which).
- **Mobile controls**: virtual stick, drag-to-look, and a context button that appears when you can act
  (hold to **revive** a downed teammate with a progress ring, enter or exit a tank, detonate C-4). There are
  also buttons for prone, sprint (latches on), map and scoreboard, plus aim assist, optional auto-fire,
  vibration, and adjustable look sensitivity and button size. When you're down, a button lets you give up
  and redeploy.

## Career Mode

**CAREER MODE** on the main menu is a story campaign for each kind of battle: infantry, tanks, aviation and
naval. Each one runs from the First World War through the Second and the Cold War to the present day, in four chapters. A
mission picks its own battle, map, armies and weather, puts you in your seat and plays out a script: radio
calls (spoken by recorded voices over the radio, each speaker with a voice of their own; RADIO VOICE switches them
off), objectives, waves, and the crew or section fighting beside
you. Finishing a mission opens the next one and pays research points, silver and gold into the RESEARCH
screen, with up to three stars for how well it went. Fail a mission and the next try at it goes a little easier on you,
each time, up to four times; win it and it goes back to normal.

- **Aviation**: ten missions in each of the four wars.
  **1914–1918**: **THE FOKKER SCOURGE**, Immelmann's wingman in an Eindecker, diving on the B.E.2cs from behind
  where the observer can't shoot; **THE AIRSHIP OVER CUFFLEY**, a B.E.2c at night over London with the new
  incendiary bullets: spraying SL 11's length does nothing, a whole drum into one place sets her alight, and London
  watches her fall; **BLOODY APRIL**, Sopwith Pups escorting B.E.2s over Arras against Richthofen's red Albatros;
  **THE GOTHAS**, the long climb after the daylight bombers over the City (nobody shot one down that day);
  **BALLOON BUSTERS** over Ypres; **THE DAWN RAID**, Bishop alone over a German aerodrome, catching the Albatros as
  they lift off; **THE RED BARON**; **THE PIAVE**, Baracca's SPADs strafing the Austro-Hungarian columns at the
  pontoon bridges, low through the ground fire; **CHÂTEAU-THIERRY**, the 94th Aero's SPADs keeping JG I's Fokker
  D.VIIs off the American balloons; **AMIENS**, S.E.5as with Cooper bombs on the field guns and the Somme bridges.
  **1939–1945**: **THEIR FINEST HOUR**; **PEARL HARBOR**, Welch and Taylor's P-40s up from Haleiwa against the Vals
  over battleship row; **MIDWAY**, an SBD of Scouting Six following the destroyer Arashi to the Kidō Butai and
  diving on the Kaga, the radioman firing aft; **DAMBUSTERS**; **THE FLYING TANK**, Il-2s laying PTAB bomblets along
  the panzer columns at Kursk, the gunner holding off the Focke-Wulfs; the B-17 missions (**BANDITS AT SIX**,
  **BOMBS AWAY**, **STRAGGLER**, **LITTLE FRIENDS**); **THE SWALLOW**, an Me 262 of JG 7 with R4M rockets against a
  box of Fortresses, then home to an airfield the Mustangs are circling.
  **The Cold War**: **MIG ALLEY**, McConnell's Sabre against the MiG-15s, never across the Yalu, with twenty minutes
  of fuel; **OPERATION FOCUS**, a Mirage under the radar to Bir Gifgafa, bombs on the runway and the cannon on the
  MiGs parked in rows; **OPERATION BOLO**, Olds's Phantoms (no gun, just missiles) pretending to be F-105s until the
  MiG-21s come up through the cloud; **THUD RIDGE**, an F-105D down the ridge to the Thai Nguyen steel works through
  the SA-2s and the 57 mm guns, MiG-17s waiting; **SANDY ONE**, a Skyraider over Roger Locher after 23 days on the
  run, clearing the guns round him and covering the Jolly Green in the hover; **MANSOURA**, an Egyptian MiG-21
  against the Phantoms and Neshers coming for the runway; **GULF OF SIDRA**, an F-14 that mustn't fire first, until
  the Su-22 does; **MOLE CRICKET 19**, an F-16 over the Bekaa with Python 3s; **SAN CARLOS**, a Sea Harrier cutting
  off the Daggers and Skyhawks before they reach the ships; and **ELEVEN DAYS OF CHRISTMAS**.
  **Since 1991**: **TASK FORCE NORMANDY**, Apaches fifty feet over the desert, Hellfires on the radars at H-hour;
  **THE FIRST NIGHT**, an F-117 over Baghdad with two laser-guided bombs, the whole city's guns firing blind;
  **WILD WEASEL**; **HOG HEAVEN**, an A-10 on the Republican Guard's dug-in tanks under the oil smoke;
  **ALLIED FORCE**, an F-15C with AMRAAMs against the MiG-29s heading for Tuzla; **HORSE SOLDIERS**; **ANACONDA**,
  Apaches over Hell's Halfpipe in the Shahi-Kot, never hovering where the RPGs can find you; **ODYSSEY DAWN**, a B-2
  with sixteen JDAMs down a row of hardened aircraft shelters; **THE RED SEA**, a Super Hornet against a swarm of
  Shahed drones and cruise missiles; and **VAMPIRE, VAMPIRE**.
  Thirty more aircraft for them, each at real size with its own engine, guns and markings, from the Fokker E.III
  to the F-117: the B.E.2c, Albatros D.III, Pup, Nieuport 17, SPAD XIII, Fokker D.VII, S.E.5a and Gotha; the P-40,
  Zero, Val, Dauntless, Il-2 and Me 262; the F-86, MiG-15, MiG-17, F-4C and F-4E, F-105, A-1, Mirage III, Nesher,
  Dagger, F-14 (its wings sweep with speed), Su-22, MiG-23, Sea Harrier and A-4; and the Shahed drone. Missiles
  are as good as they were: the 1960s Sidewinder has to be fired from behind and mostly misses, the AIM-9L locks
  head-on; and bombs, rockets and missiles are one load a sortie.
- **Tanks**: ten missions in each of the four wars.
  **1914–1918**: **FLERS**, the first tanks in history, D17 "Dinnaken" up the High Street (its engine stalls now and
  then); **BERRY-AU-BAC**, the French Schneiders across open ground under the German guns; **BULLECOURT**, Mark IIs in
  the snow crushing gaps in the wire for the Australians; **FRAY BENTOS**, ditched in a shell hole and holding out
  for three days; **CAMBRAI**, and the first tank-against-tank fight at Villers-Bretonneux; **HAMEL**, Monash's
  93 minutes, crushing the machine-gun posts in Vaire Wood and the village under your tracks; **SOISSONS**, the
  Renault FTs in the wheat; **MUSICAL BOX**, a Whippet alone behind the lines at Amiens, machine-gunning a field
  battery and a camp; **SAINT-MIHIEL**, Patton's FTs.
  **1939–1945**: **STONNE**, the Char B1 "Eure" in the village; **RASEINIAI**, one KV-2 holding a German division's
  road for a day, and the pioneers who come at night with charges for the tracks; **MTSENSK**, Katukov's T-34
  ambushes against Guderian's panzers; **STEEL, STEEL, STEEL** at Prokhorovka; **SUPERCHARGE** at El Alamein; **HOLD
  THE CROSSROADS** in Normandy; **FIREFLY**, the Sherman Firefly in the orchard waiting for Wittmann's Tigers to come
  side-on; **ARRACOURT**, Shermans in the fog against the new Panthers; **BREAKTHROUGH TO BASTOGNE**; **COLOGNE
  CATHEDRAL**, a Pershing round the side streets of the bombed city to the Panther in the square.
  **The Cold War**: **THE BOWLING ALLEY**, Pershings at night on the Taegu road; **THE HOOK**, Centurions dug in on a
  Korean ridge firing over the infantry; **ASAL UTTAR**, Indian Centurions hidden in the sugar cane and the Pattons
  bogged in the flooded fields; **CHAWINDA**, one Pakistani regiment against an armoured division; **ABU-AGEILA**,
  Sharon's night attack in the Sinai; **THE VALLEY OF TEARS**; **BASANTAR**, the Poona Horse across the minefields;
  **THE CHINESE FARM**, Sagger teams in the irrigation ditches; **DEZFUL**, the Iranian armoured division in the
  Iraqi trap; **SULTAN YACOUB**, Israeli tanks cut off in a Lebanese valley at night.
  **Since 1991**: **KHAFJI**, Qatari and Saudi tanks in the streets; **73 EASTING**; **MEDINA RIDGE**, M1A1s
  against the Republican Guard's dug-in tanks at long range; **BASRA**, Challengers on the canal bank; **OBJECTIVE
  PEACH**, the Euphrates bridge and the night counter-attack; **THUNDER RUN**, up Highway 8 into Baghdad; **FALLUJAH**,
  Abrams with the Marines against the strongpoints; **WADI SALUKI**, Merkavas against Hezbollah's Kornet teams on
  the ridges; **MOSUL**, holding the hospital until the relief column gets through car bombs and drones; and a last
  stand in Karsk.
  Each era's tanks have their own models (their road wheels turning and their track plates running as they drive),
  guns (fast and flat-shooting in the modern ones, slow and arching in the old ones) and armour (front, side and
  rear), the infantry on both sides carry their own era's weapons and
  wear their own uniforms, machine-gun posts can be crushed under the tracks, and the earth ramps give you a
  hull-down position where only your turret shows. Winter missions cover the map in snow, desert missions turn
  it into sand and stony ridges, the town missions build a city of flat-roofed houses or bombed ruins. An enemy
  crew can't mend a holed tank in the middle of a fight; yours still patches itself up slowly when it's left alone.
- **Naval**: ten missions in each of the four wars.
  **1914–1918**: **HELIGOLAND BIGHT**, Beatty's battlecruisers storming into the Bight after Tyrwhitt's destroyers;
  **U-9**, Weddigen's submarine sinking Aboukir, Hogue and Cressy one after another as each stops for the last;
  **CORONEL**, Cradock's old cruisers against von Spee at sunset; **EMDEN BEACHED AND KNOCKED OUT**, HMAS Sydney at
  the Cocos Islands; **THE FALKLAND ISLANDS**, Invincible and Inflexible running down Scharnhorst and Gneisenau;
  **THE DOGGER BANK**, Lion's damage control while Blücher is finished off; **THE RUN TO THE SOUTH** at Jutland;
  **THE Q-SHIP**, Campbell's Farnborough taking the torpedo, the panic party in the boat, the hidden guns behind the
  screens; **ZEEBRUGGE**, Vindictive alongside the mole under the guns while the blockships go into the canal; **THE
  PREMUDA RAID**.
  **1939–1945**: **THE RIVER PLATE**; **DUNKIRK**, HMS Gallant alongside the East Mole loading troops under the
  Stukas; **CAPE MATAPAN**, Warspite's guns at point-blank range on the Italian cruisers in the searchlight;
  **THE MIGHTY HOOD**; **SINK THE BISMARCK**; **WASHINGTON AND KIRISHIMA**, Lee's radar-directed sixteen-inch guns off
  Savo Island while the Japanese shell the South Dakota; **CONVOY ONS 5**, a corvette's radar, Asdic and Hedgehog
  in the night the wolf packs broke; **NORTH CAPE**, the Scharnhorst run down in the Arctic dark; **SMALL BOYS,
  ATTACK**; **THE SHIP THAT WOULD NOT DIE**, the destroyer Laffey on the radar picket line off Okinawa under
  twenty-two kamikaze attacks; **BATTLESHIP ROW**, a seaman of the USS Nevada at Pearl Harbor on the morning of 7
  December 1941: walk the whole ship (her decks, ladders, turrets and the bridge deck are solid underfoot), talk to
  her crew (the officer of the deck, the band and the colour guard mustering for colours, the deck division
  holystoning the teak, the gun crews, a lookout), then general quarters: up the ladders to your .50-caliber machine
  gun and shoot down the Vals and Zeros diving on the row while the band finishes the anthem.
  **The Cold War**: **THE YANGTZE INCIDENT**, Amethyst's night escape past the batteries; **THE SITTING DUCKS**, US
  destroyers anchored off Wolmi-do as bait for the Inchon guns; **BLACK SATURDAY**, practice depth charges on a
  Soviet submarine off Cuba that turns out to carry a nuclear torpedo; **THE GULF OF TONKIN**, USS Maddox and the
  torpedo boats; **THE BROWN WATER NAVY**, a river patrol boat on the Mekong; **LATAKIA**, the first missile battle at
  sea, Israeli Sa'ar boats against Syrian Ossas; **OPERATION TRIDENT**; **CONQUEROR AND THE BELGRANO**, a nuclear
  submarine's World War Two torpedoes; **BOMB ALLEY**, HMS Broadsword with Coventry off Pebble Island; **PRAYING
  MANTIS**.
  **Since 1991**: **THE BUBIYAN TURKEY SHOOT**, Lynx helicopters' Sea Skuas on the Iraqi fast attack craft; **SEA DART
  AND THE SILKWORM**, HMS Gloucester saving USS Missouri; **THE BATTLESHIP**, Missouri's guns, and Iraqi soldiers on
  Faylaka surrendering to a drone; **THE CRAB WAR**, ramming North Korean boats back over the Northern Limit Line;
  **INS HANIT**, a C-802 from Beirut and the fight to save the ship; **THE LIFEBOAT**, the Maersk Alabama's
  lifeboat and the SEAL snipers; **DAWN OF THE GULF OF ADEN**, Korean commandos retaking the Samho Jewelry;
  **NINE HOURS IN THE RED SEA**, USS Carney against cruise missiles and drones from Yemen; **THE LAST DITCH**, a
  destroyer's Phalanx as the very last defence; **SURFACE ACTION GROUP**; **THE SILENT SERVICE**, in the attack
  submarine USS Minnesota: periscope depth, a convoy's transports torpedoed one by one, then deep and quiet while
  the escorts hunt you with anti-submarine rockets (with the control room to work yourself).
- **Infantry**: ten missions in each of the four wars.
  **1914–1918**: **MONS**, the regulars of the BEF on the canal bank, fifteen aimed rounds a minute against the
  German columns, Dease's Vickers gun at the Nimy bridge, then the order to retire; **ANZAC COVE**, out of the boats
  at dawn on the wrong beach, up the scrub-covered cliffs to Plugge's Plateau, and Mustafa Kemal's counter-attack;
  **FORT VAUX**, sandbag barricades in the dark galleries under the fort against grenades and flamethrowers, and
  Raynal's last pigeon; **OVER THE TOP** on the first day of the Somme; **THE CREEPING BARRAGE** at Vimy Ridge;
  **CAPORETTO**, with Rommel's mountain troops through the mist up Monte Matajur: get above the Italian positions
  and they surrender; **PASSCHENDAELE**, the duckboards and the mud (it slows you down) to the concrete pillboxes on
  the Meetcheele spur, bombs through the loopholes; **KAISERSCHLACHT**, a German stormtrooper through the fog past
  the British outposts to storm Manchester Hill; **BELLEAU WOOD**, across the wheat field (lie down in it and you're
  hard to hit) into the wood; **SERGEANT YORK**, behind the German lines to a battalion headquarters, the machine
  guns on the ridge, Lieutenant Endriss's bayonet charge, and the prisoners marched back.
  **1939–1945**: **THE RAATE ROAD**, Finnish ski troops in the snowy forest blowing up the Soviet column's field
  kitchens and blocking the breakout; **EDSON'S RIDGE**, a night on Guadalcanal under the flares, banzai charges, and
  the fall back to the last knoll; **PAVLOV'S HOUSE**; **MONTE CASSINO**, the Poles on Point 593 and up to the ruined
  abbey, the flag on the rubble and the Kraków trumpet call; **PEGASUS BRIDGE**, out of the glider at 00:16, the
  pillbox, "Ham and Jam", the PIAT against the tank at the T-junction and Lord Lovat's piper; **BRÉCOURT MANOR**;
  **A BRIDGE TOO FAR**, Frost's paratroopers in the houses at Arnhem bridge against Gräbner's armoured cars and
  half-tracks; **THE BOIS JACQUES**; **IWO JIMA**, up Suribachi's black ash with satchel charges for the caves, and the
  flag on the crater rim; **THE REICHSTAG**, across the Königsplatz and into the building, holding the hall while
  the Victory Banner goes up.
  **The Cold War**: **FOX HILL** at the Chosin Reservoir at thirty below, the bugles in the night and the Corsairs at
  dawn; **PORK CHOP HILL**, up behind the barrage to the bunkers on the crest; **DIEN BIEN PHU**, Bigeard's
  paratroopers on Éliane 2; **IA DRANG**, the Hueys into LZ X-Ray, the lost platoon and "Broken Arrow"; **LONG TAN**,
  in the rubber trees in the monsoon rain, the ammunition drop and the APCs at dusk; **AMMUNITION HILL**, trench by
  trench in the night; **HUE CITY**; **GOOSE GREEN**, the gorse gully under Darwin Hill; **MOUNT TUMBLEDOWN**, sangar
  to sangar in the crags and the bayonet charge; **HILL 3234**, the 9th Company's twelve hours in Afghanistan.
  **Since 1991**: **MEDAK POCKET**, UN peacekeepers who may only fire back, and a roadblock where you mustn't fire at
  all; **BLACK HAWK DOWN**, to the crash site in Mogadishu, the night round the wreck and the Mogadishu Mile;
  **TAKUR GHAR**, out of a burning Chinook onto a snowy summit; **NASIRIYAH**, the Saddam Canal bridge and the wounded;
  **DEBECKA PASS**, Javelins against T-55s; **FALLUJAH**, house by house, and the Hell House; **SANGIN**, the district
  centre under siege; **WANAT**, ammunition up to Topside; **KAMDESH**, taking Combat Outpost Keating back;
  **NEPTUNE SPEAR**, the raid on bin Laden's house in Abbottabad in 2011 as it happened: the night flight in by stealth
  Black Hawk through night-vision goggles (N flips them up), the first bird coming down in the animal pen with its
  tail on the wall, breaching charges on the locked doors and gates (E), the guest house and the courier, the
  three-storey house cleared floor by floor up its stairs, the computers and drives bagged, the wreck blown up and out
  to the field before the Pakistani jets, against a clock of time on target; then the President's address to the
  nation from the East Room that night, in his own words; **MOSUL**, drones dropping grenades, a car bomb, and the
  ruins of the al-Nuri mosque. And a what-if, open from the start: **BRING HIM HOME**, a night free-fall jump from a
  transport onto the roof of a building a militia holds (you fly it yourself: WASD or the stick tracks you across the
  sky, SPACE or JUMP pulls the ripcord below 1,500 feet, then you steer the square canopy, and pointed at the infrared
  strobe on the roof you're held on a glide path down to it), the roof door blown, the building cleared floor by floor
  down its stairs, a captured American soldier cut free in his cell, and the square held until a Black Hawk lands for
  him; then his homecoming, a short 3D film: the transport landing out of the sunrise, its ramp coming down, the
  honour guard and the families with their flags, and his little girl running to him.
  The ground is made for each battle: hills, ridges and mountains raised, canals and trenches dug with water in
  them, jungle and elephant grass, a rubber plantation, Flanders mud with flooded shell holes, black volcanic ash, a
  bombed city, walled compounds; illumination flares light the night battles. Every army wears its own uniform
  and headgear (the Pickelhaube, the Brodie, the Adrian, the Stahlhelm, slouch hats and kabalaks, the M1, the
  SSh-40, Japanese and Chinese helmets and fur caps, pith helmets, red berets, UN blue helmets, turbans, and modern
  helmets and plate carriers) and carries its own weapons, each with its own first-person model: the Lee-Enfield,
  Lebel, Gewehr 98, Springfield, M1917, Carcano, Mauser, Arisaka, Mosin-Nagant, Chauchat, Lewis, MG 08/15, MP 18,
  Suomi, PPSh, Thompson, Sten, Bren, BAR, DP-27, Type 96, M1 Garand, M1 carbine, MP 40, MG 42, MAT-49, Owen, Uzi,
  FN FAL and SLR, GPMG, M16, M60, AK-47, AK-74, RPK, PKM, C7, M4, L85, M249 and M240, with PIATs, LAWs, AT4s,
  SMAWs, Javelins, M79s and satchel charges. Men charging or firing on the run hit less often than men lying in a
  trench, and each time you are hit and carried back the mission goes a little easier on you. In the ground missions
  before 1991 the map's shipping containers and concrete barriers are gone.

## Battle types

The **BATTLE** picker on the main menu chooses what kind of battle you fight. Each one is a mod with its own map;
picking a card installs and switches it on for you and restarts on its map. Aviation and Naval also offer a
**MAP** and a **MODE** row under the cards.

- **NORMAL**: the base game, infantry and tanks on Karsa Valley (or a map mod you switched on), with attack
  helicopters flying ground support (see below).
- **TANKS** (Tank Warfare): everyone commands a tank (or an attack helicopter), up to 10 a side, on Iron Steppe, a wide open map of farms,
  a rail depot and the crossroads town of Karsk. Deploy at your HQ or a flag you hold and you start in a tank.
- **AVIATION**: an air war on 3 km maps (about six times the normal one): **Highlands** (mountains and green
  valleys), **Dune Sea** (desert dunes and mesas), **Fjordland** (fjords, glaciers and snowy peaks) and **Sea
  Canyons** (sheer, layered cliffs standing in the sea with narrow channels between them, made for flying low between
  the walls, with a low afternoon sun straight down the channels) and **Pine Gorge** (a pine-forested plateau cut by
  a river canyon a hundred metres deep, with its two forks, waterfalls pouring off the rim and four stone arch bridges
  you can fly under), **Alps** (a deep valley winding down the middle between sharp mountains carpeted in spruce up
  to the tree line, bare rock and snow on the peaks, banks of cloud hanging against the slopes, two side valleys
  crossing it and a turquoise river with villages along it; the airbases sit in broad basins at either end) and
  **Schweinfurt** (the bombers' map: patchwork farmland with hedges and lanes, villages
  with red roofs and church spires, the town on its river, the ball-bearing works with their sawtooth halls and
  chimneys, a reservoir in the hills held back by a masonry dam with two towers, and a deck of cloud below the
  bombers). The land is full of detail when you fly low: pine forests along the rims and on the mesa tops,
  crags and ledges with pines growing out of them on the cliff faces, layered rock with moss in its cracks, boulders
  at the foot of the cliffs, waterfalls with spray and mist lying in the channels. Everyone
  flies the jets and bombers (the Jets and Bombers mods only run here), up to 10 aircraft a side, about four jets
  to every bomber. Twenty aircraft: for Vanguard the F-16C, F/A-18F, F-35A and F-22A fighters, the A-10C and
  F-15E for ground attack, and the B-17G, B-52H, B-1B and B-2A bombers; for Onyx the MiG-29, Su-27, Su-35S and
  Su-57, the Su-25 and Su-34, and the Lancaster, Tu-95MS, Tu-22M3 and Tu-160. Onyx aircraft carry the red star and
  Russian side numbers on the nose, in their real schemes: the MiG-29's grey with grey-green blotches, the Su-35S's
  grey-blue, the Su-57's digital blue-grey (camouflage is drawn crisp on every aircraft); the Su-27 wears the
  Ukrainian Air Force's digital camouflage instead, squares of three blue-greys over a pale belly, with a blue "24"
  on the nose and no stars; the Flankers have their engines wide apart under a broad flat body, the long spine behind the
  cockpit and the fins on booms outboard of the engines, the MiG-29 its fins canted out. Every one of them, and
  the AH-1Z, Ka-52, Mi-8AMTSH and both Little Bird helicopters, and the 48 planes, drones and missiles of the
  campaign (from the Sopwith Camel to the F-117), is a real 3D model made for this game in Blender (`tools/planes`):
  panel lines, rivets, wear, soot, moving flaps, doors and turrets, and a one-piece version far away. The **F-35A, F-22A, Su-57 and B-2A
  are stealthy**: enemy missiles lock on to them slower and only from closer. **Radar missiles** (AIM-120, R-77)
  reach about twice as far as heat seekers and fall for flares less often; **guided bombs** (JDAM, KAB) glide
  onto an enemy vehicle or installation near where they would have landed; the modern bombers carry **cruise
  missiles** (JASSM, Kh-101, Kh-22) that lock on from about two kilometres, and the **B-1B, Tu-22M3 and Tu-160
  sweep their wings back** as they speed up. **Flight is real physics**: thrust along the nose, lift square to the
  airflow that grows with the square of the speed and with the angle of attack until the wing stalls, drag (a huge
  air brake with the jet broadside to the air), gravity, and a velocity that can stop and go backwards; the
  controls turn the nose against the airframe's own stability, which swings the nose into the airflow. A
  fly-by-wire system keeps the angle of attack under the stall and the load under the g limit, so the tightest
  turns come near corner speed, a hard turn bleeds speed, and the engines (about 1 g of thrust, 1.4 g in
  afterburner) can't hold a vertical climb for ever. **No buttons for manoeuvres: they come out of the physics.**
  In the **Su-27, Su-35S, Su-57, MiG-29 and F-22A** a sharp, hard pull from level flight at a moderate speed
  (flick the aim far up above the nose, or snap the stick back) overrides the limiter, and you fly **Pugachev's
  Cobra**: the nose rears up past vertical while the jet slides on along its path and the air brakes it hard (from
  400 km/h to about 200 in two seconds), then comes back down as you let go, so a chaser overshoots and a missile
  closing in can lose you. Hold the pull in the
  thrust-vectoring Su-35S, Su-57 or F-22A and the nose keeps going right over, the **Kulbit**. In any jet, climb
  straight up with the throttle back until the speed runs out: it stops, slides back on its tail, and the airflow
  swings the nose down through the vertical like a bell's clapper into a dive, the **Kvochur Bell**. The HUD names
  the manoeuvre while you fly it. Bots throw a Cobra at whoever sits on their tail. **You feel the g**: the jet is
  heavy, its rolls build up rather than snap and a hard pull slides it along its old path and bleeds its speed; hold
  a hard pull (over about 6 g) and the edges of the picture grey out, clearing as you ease off (push hard negative
  and they go red); the picture shakes with the load, harder in a Cobra, and the airframe groans and buffets.
  **Damage** goes to
  the part that is hit: shoot a **wing** and it breaks off (with its engines and missiles), tumbles down burning
  and the aircraft rolls toward the missing wing and spins in; a shot-off **fin** or **tailplane** leaves it flying
  but hard to control, and hits around the cockpit hurt most. Damaged aircraft trail grey, then black smoke, then
  burn with a streaming flame. **Flares** come out the way each aircraft really dispenses them: the Flankers and
  MiG-29 fan them up and out of the tail, the US fighters drop short bursts from under the fuselage, the A-10 and
  Su-25 ripple long strings to both sides, bombers lay big "angel wing" fans and helicopters fire them sideways,
  each one burning white-hot with a thick smoke trail. The canopies are tinted glass (gold on the F-16, F-22,
  F-35 and Su-57) over a cockpit with the pilot in helmet, visor and oxygen mask, the ejection seat, the glare
  shield and the HUD. The chase camera frames every jet the same way, the whole aircraft in the lower half of the
  screen with its fins just under the aiming point (the F/A-18's twin fins no longer fill the view). The **sea** is
  drawn by its own shader: waves at three scales, the sky, clouds and cliffs mirrored in it, the sun's glittering
  path, turquoise shallows and surf along the shore. Looking toward the sun you see **sun shafts** past the cliffs
  and wings. **Afterburners** burn as glowing plumes with shock diamonds, cannon **tracers** fly out as white-hot
  streaks (a glowing dot when seen from right behind) with a **muzzle flash**, and the rounds throw up spray from
  the water and dust from the ground. A jet skimming the sea throws up spray, the edges of the picture blur at
  speed, and long white **contrails** stream off the wingtips of fast jets. Pull hard (a steep climb, a tight turn)
  and **vapour** boils up over the wings, a dense white cloud rolling back over them and tearing off behind. The HUD
  has a **compass radar** (heading-up, with the view ahead as a pale wedge and every aircraft as an arrow, red the
  enemy and blue your side), the **pilot's name** over each aircraft, and a **top view of your aircraft** whose
  wings, tail and fuselage turn yellow, orange and red as they are hit (a part shot off is dashed). On a phone the
  **buttons change when you fly**: the soldier's buttons give way to the aircraft's own, the weapons by name (GUN,
  MISSILE, BOMBS, ROCKETS, ATGM... with what's left), FLARES, CAMERA, ZOOM (BOMB SIGHT with bombs) and SPOT, and
  EJECT moves up next to the pause button. A **throttle slider** sits on the left (the top is
  afterburner), the fire button is a big round button with rounds on it, you steer by dragging anywhere, and the
  minimap makes room for the radar. Modes:
  **Conquest** (sky zones: fly through one to take it, bomb one the enemy holds to knock it back), **Air
  Superiority** (no zones, shoot down their air force) and **Ground Strike** (bomb the enemy airbase's radar,
  fuel depot, hangars, command bunker and C-RAM sites; every one lost costs tickets). **Your spawns:** each
  aircraft in your crew is yours alone and comes back at your airbase about 6 seconds after you lose it (ejecting
  counts as losing it). With **1 aircraft** in your crew you get **3 spawns** in it; with **2**, the first gets
  **2** and the second **1**; with **3 or 4**, each gets **1**. The deploy list shows how many each one has left
  ("2 SPAWNS LEFT", "BACK IN 4 S"). Every airbase is guarded by
  **C-RAM** guns. Nobody aims them: they open up by themselves on air attacks only (enemy jets flying low, and
  the bombs, rockets and missiles they release) and on the **drone strikes** each side sends at the other's
  airbase about once a minute. When your side's guns engage something incoming near you, or a strike comes for
  you, the base alarm sounds like the real one over a base's loudspeakers: a wailing siren with an echo, then
  "INCOMING, INCOMING, INCOMING". A slow beep means an enemy C-RAM is tracking you, a fast one that it's firing.
  Its radar can't pick an aircraft out of the ground clutter: fly below about 50 m and it only finds you once you're
  within a few hundred metres (a message tells you you're under the radar). It takes a moment to lock on before it
  fires, and a fast jet crossing its sights or hugging the ground is hard for it to hit; one flying straight at it
  high up, or a slow one, takes the full stream.
  Your own sound: **LOAD REAL SOUND** next to C-RAM ALARM in the main menu's settings (pick AVIATION or NAVAL first;
  MP3, M4A or WAV under 2.5 MB; **BUILT-IN** goes back, **TEST** plays it). Signed in, **SHARE WITH EVERYONE** then
  puts it on the game servers and every player hears it in place of the siren and voice. The first account to share
  one owns it: only that account can change it or **STOP SHARING**. Offline, a recording in the game's
  [`sounds/`](sounds/) folder (`cram-alarm.mp3`) plays instead, if there is one.
- **NAVAL**: battleships (Iowa / Sovetsky Soyuz: nine 406 mm guns in three turrets that fire together, eight
  Harpoons, four Phalanx guns), cruisers (Ticonderoga / Slava), destroyers (Arleigh Burke / Sovremenny), frigates
  (Constellation / Grigorovich), corvettes (Freedom LCS / Buyan-M), patrol boats and attack submarines
  (Virginia / Yasen: six heavyweight torpedoes from the bow tubes, four missiles that launch from periscope depth),
  nine ships a side. A submarine dives a step at a time (Z down, SHIFT up; DIVE and SURFACE on a phone): SURFACED,
  PERISCOPE DEPTH (9 m, where the periscope and the missiles work: hold AIM for the periscope) and DEEP (30 m, as
  far as the sea floor allows). Under water she is hidden from everything but sonar, which hears her closer in
  when she's deep and slow and further out when she goes fast; no missile can lock on to her. Destroyers,
  frigates, corvettes and cruisers hunt her by themselves: when their sonar holds her they fire salvoes of
  anti-submarine rockets that dive into the sea and go off at her depth. Her torpedoes launch from depth and
  climb to their running depth. Under the surface the camera goes with her: a blue-green haze that darkens the
  deeper she goes, shafts of sunlight slanting down, specks drifting in the water, the waves overhead seen from
  below with the sky through Snell's window, and the hulls of the ships above. Maps: **Sapphire Strait**
  (rocky islands), **Iron Harbor** (a grey port between two coasts), **Arctic Passage** (pack ice and
  icebergs) and **North Sea** (open water, grey swell). Modes: **Conquest** (buoys), **Fleet Battle** (no flags, sink the enemy fleet) and **Strike** (shell
  the enemy's shore installations while their coastal batteries shoot back). Pick your ship on the deploy
  screen. W/S set the engine telegraph and A/D the rudder, you aim with the mouse (or a drag) and the guns
  elevate themselves to land where you aim. 1/2/3 switch between guns, torpedoes (a dashed line shows where they
  will run) and anti-ship missiles (hold the sight on a ship or shore target to lock). **G** (NADE) switches HE
  and AP shells, right mouse (AIM) gives binoculars. Hits start **fires**, **flood** compartments (the ship
  settles and lists) and knock out the **engine**, **rudder** or **guns** for a while; **R** (RELOAD) calls the
  damage control party. About once a minute each side sends a **drone strike** (a swarm of one-way attack
  drones that dive onto a ship) or an **air strike** (two strike jets that release missiles and bombs) at the
  other. The bigger ships' **Phalanx CIWS** guns take them on by themselves, the strike jets included, with the
  same alarms and sound as the C-RAM; they leave enemy ships' shells and missiles alone.
  **Missile defence.** Every ship, the patrol boat included, has **decoy launchers** (Space, DECOY on a phone):
  chaff and flare rockets out to both sides that pull most of the missiles coming for you onto the decoys (three
  salvos, one back every 20 s). **V** (SMOKE) lays a **smoke screen**: for 16 s nobody can lock a missile on you,
  missiles already flying at you lose you, and the enemy loses sight of you beyond a few hundred metres (45 s to
  get it back). Missiles also miss sometimes, more often against small, fast boats. Bot captains do the same.
- **ALL-OUT**: everything at once. Infantry, tanks, helicopters, jets, bombers and warships in one battle, with up
  to **100 soldiers a side** (SOLDIERS PER SIDE: 25, 50, 75 or 100; 50 by default on a phone or tablet), on two maps
  about 3 km across with seven flags:
  - **Twin Rivers**: a navigable river on the east opening into a lake, a shallow one on the west, farms and
    villages, and a downtown of skyscrapers in the middle.
  - **Harbour City**: the sea all along the east, a river from an inland lake out to it, and a skyscraper city on
    the coast.

  Each side has an **airbase** at its end of the map: **two parallel runways**, 9L and 9R, with a **taxiway** beside
  them where jets and bombers **wait their turn in line**, nose to tail. Each time the line moves they taxi up one
  place; the one at the front holds short until a runway is clear, then turns onto it, lines up and rolls down it
  with its wheels down, lifts off and climbs away. **Both runways are used at once**: the first plane takes the far
  one, the next turns onto the near one as soon as the first is across it, and the two take off side by side. Nobody
  crosses the near runway behind a jet taking off from it (its jet blast would blow you over) or while one is coming
  in to land on it, and a runway with anything on it or landing on it waits until it's clear. The tower tells you how
  many are ahead of you, when you're holding short, which runway you're lining up on and when you're cleared; while
  you wait nothing can hit you. The line takes about six jets or four bombers: when it's full a bot waits on foot and your
  plane waits on the apron, GET IN showing TAXIWAY FULL. There's an apron with
  hangars, fuel tanks and a control tower, eight **helipads** right beside the HQ you spawn at, 50 to 170 m away (the
  helicopters stand on them and come back **20 seconds** after one is lost; two transports and two of each attack
  helicopter a side), and a **harbour** with a pier where your ships put to sea (a destroyer, a frigate, a corvette
  and two patrol boats a side, crewed by bots now and then). **Land back at your own base** (on either runway or the
  taxiway or the apron, wheels down and slow; a helicopter on its helipads) and nothing can hit you there (nor can you fire): after
  a moment the aircraft is repaired, rearmed and its flares refilled, ready to take off again. Your own jets and
  bombers, the ones you've bought, stand **parked on the apron**: walk up and press **E** (GET IN) and the view moves
  into the cockpit as it joins the line on the taxiway (online too: your game asks the host for it first). Or pick your jet, bomber, helicopter or ship on the deploy screen.
  Humvees, buggies, pickups and trucks stand in a row in front of each HQ and one at every flag for whoever holds it
  (the map marks them CAR; bots drive them to flags far away, but leave two in the row for you; `H` calls one in by
  parachute; offline only so far). In deep water soldiers swim. Online, two ALL-OUT servers take 16 players each; the bots fill each side up to 100,
  and a player joining takes a bot's place (an ALL-OUT game is a lot to send: the host needs a good connection).

### Matchmaking: you fight your own level

Your **battle rank** in a battle type is the highest rank (I to V) in your crew slots for it. The bots on both
sides then use only what's within one rank of it, so beginners meet beginners:

- **Naval:** with only the patrol boat (rank I) the fleets are patrol boats and corvettes; a corvette brings in
  frigates and destroyers; a battleship captain meets destroyers, cruisers and battleships. Submarines (rank III,
  researched after the frigate) come in from rank III up.
- **Aviation:** a beginner's F-16C (or MiG-29) meets MiG-29s, Su-27s, Su-25s, Lancasters and Mi-24s, not Su-57s
  and F-22As; the stealth fighters and modern bombers only show up once you fly rank III and IV.
- **Tanks:** the bot tanks carry the armour, speed and gun of tanks within one rank of yours (an M1A2 or T-90M
  crew meets M1A1s, T-80Us and the like); attack helicopters only show up if they're within the range too.

The battle shows your rank when it starts (BATTLE RANK II · BOTS RANK I–III). Online, the host's rank is the
game's, and the games list shows each game's rank so you can pick one near your level.

### Tank smoke

Every tank carries two salvos of **smoke grenades** (V, SMOKE on a phone): a wall of smoke in front that missiles
can't lock through, and the helicopters' and jets' missiles already flying at you lose you. The cover lasts 12 s
while you stay near the cloud; a salvo comes back every 40 s. Bot crews fire theirs when a missile comes for them.

### Helicopters and ground support

Attack helicopters are built into the game (the **Helicopters** mod, always on) and fly in NORMAL, TANK and
AVIATION battles: the **AH-1Z Viper** and **AH-64E Apache** for Vanguard, the **Mi-24V Hind** and **Ka-52 Alligator**
(two rotors on one mast, no tail rotor) for Onyx. Research and buy them in the AIRCRAFT tree, put one in a crew slot,
and it shows up on the deploy screen as HELI. Each has a chin gun that follows your sight, guided anti-tank missiles
(Hellfire, Shturm, Vikhr: hold the sight on a tank or installation until it locks, then fire) and rocket pods.

- **Flying.** The mouse (or a drag) aims the gun and turns the nose; W/S (the stick) fly forward and back, A/D
  sideways; Shift/Z, the mouse wheel or the UP/DOWN buttons on a phone climb and descend. Let go and it hovers. It
  keeps a few metres off the ground and lifts over the hills ahead by itself.
- **What they look like.** Every rotor has real blades, wide at the root and narrowing to a swept tip with a white
  tip stripe, drooping under their own weight at rest, on a rotor head with its blade grips, pitch links and
  swashplate; spinning, the blades turn into a faint motion blur (a smear behind each blade over a clear disc), not a
  grey shadow. Military helicopters wear flat, matte paint. The attack helicopters' cockpits are glazed into the
  fuselage itself (the metal stops at the sills and the glass swells up from there over the crew, framed, with the
  instrument panels inside), not a glass bubble set on top of it; their engines sit in one housing on the shoulders
  (the Apache's in its nacelles on pylons, with the avionics bays down its sides). The Black Hawk and the Mi-8 have
  their windscreens and side windows, and the Little Bird's whole front is the glass bubble with the pilots in it.
- **The F/A-18F Super Hornet is a real 3D model** too (Jets, Vanguard): "FA-18F Super Hornet" by pjedvaj from
  CGTrader, the two-seat Super Hornet with its own textures, the Navy's light grey with the Jolly Rogers' black fins and their markings, the panel lines sunk by its
  bump map and the formation lights glowing from its glow map. The canopy glass covers the pilot and the weapons
  systems officer behind; the leading- and trailing-edge flaps, ailerons, all-moving tailplanes and rudders each turn
  on their own hinge line; the air brake on its back and the spoilers on its wing roots swing up with AIR BRAKE (B);
  its landing gear comes down with G (GEAR on a phone); it carries its drop tanks; and its own stores hang on its
  pylons: AIM-9X Sidewinders on the wingtips, AIM-120D AMRAAMs outboard and GBU-16 Paveway laser-guided bombs in
  between, each gone from its pylon when fired. About 31,500 triangles on Ultra.
- **The Su-35S Flanker-E is a real 3D model** too (Jets, Onyx): "SU35S" from CGTrader, slimmed from about
  190,000 triangles to about 49,000 on Ultra, with its textures packed into one image so nearly all of it draws at
  once. Its grey-blue paint with the red stars and the "07" on the nose, the canopy glass with the pilot under it,
  the flaperons, leading-edge flaps, all-moving tailplanes and rudders each turning on its own hinge, its own
  landing gear and doors (down with G, GEAR on a phone), the afterburners lighting in its own nozzles, and the
  game's R-77s and R-73s hanging straight from its pylons and wingtip rails, each one gone from its rail when it's
  fired.
- **The Su-27 Flanker is the Su-35S model with the Su-27's own touches** (Jets, Onyx): the big air brake on its
  back behind the cockpit, which swings up with AIR BRAKE (B); R-27ER radar missiles and R-73s on its pylons and
  wingtip rails; and the Ukrainian digital camouflage with a blue "24" on the nose and no national markings. About
  50,000 triangles on Ultra.
- **The F-16C Fighting Falcon is a real 3D model** too (Jets, Vanguard): "F16" from CGTrader, a SolidWorks part read
  straight from the shapes the file keeps for showing itself, about 68,000 triangles on Ultra. It wears the F-16's
  greys with the game's panel lines and roundels; its gold-tinted bubble canopy covers the pilot; the flaperons,
  leading-edge flaps, all-moving tailplanes and rudder each turn on their own hinge; the afterburner lights in its
  own nozzle; its landing gear comes down with G (GEAR on a phone); and its own AMRAAMs on the wingtips, Sidewinders
  and two pairs of Mavericks are each gone from the rail when fired.
- **The Black Hawk is the game's own detailed model**, made in code by `tools/blackhawk.mjs` from the real one's
  measurements: the glazed cockpit with its panel, seats and pilots, both cabin doors slid open on the troop seats
  inside, the gunners' windows, the engines with their intakes and exhaust suppressors, the rotor head, wheels, fin and
  tailplane. Its main and tail rotors spin (blurring when fast), and the game's own door guns (with their gunners) sit in
  its gunners' windows; on a door gun you look out from close behind it.
- **The AH-64E Apache is a real 3D model** too, about 17,000 triangles on Ultra plus its rotors: the tandem cockpits with
  the gunner and pilot under the glass, the textured airframe painted olive drab, the stub wings, the main and tail
  rotors (spinning and blurring like the others), the M230 chain gun under the cockpits that turns and elevates to
  follow your aim, and the model's own Hellfires (four on each outer launcher) and rocket pods, each Hellfire
  vanishing from its rail as it's fired.
- **The Mi-24V Hind is a real 3D model** too (Onyx): "Mi-24 Gunship (Rigged)" by Chris Kuhn, about 34,000 triangles on
  Ultra plus its rotors: the stepped tandem canopies with the gunner and pilot under them, the five-blade main rotor
  and the tail rotor (spinning and blurring like the others), the nose gun turret that turns and elevates to follow
  your aim, and the stub wings with the Shturm missile tubes at their tips and the S-8 rocket pods, the missiles and
  rockets leaving the model's own launchers.
- **Detail settings.** Every real model comes in three versions: the full one close up on Ultra, a lighter one close
  up on Low, Medium and High, and a simple one for far away (aircraft past 140 m on Low, 190 m on Medium, 260 m on
  High and 380 m on Ultra; a zoomed-in view counts as nearer). In triangles (full / lighter / far): F-16C 68,500 /
  25,200 / 5,800; F/A-18F 31,500 / 12,800 / 2,300; Su-35S 49,000 / 26,800 / 8,400; Su-27 49,900 / 27,600 / 8,300;
  Mi-24V 33,600 / 20,100 / 2,900 and AH-64E 17,200 / 9,700 / 1,300 (their rotors on top); UH-60M 10,800 /
  5,900 / 1,800; M1A2 Abrams 28,600 / 11,000 / 2,900; T-90A 29,400 / 12,100 / 2,900 (with their moving wheels and track
  links).
- **Ground support missions.** Every so often your side's helicopters are called in: DESTROY ENEMY ARMOUR or CLEAR
  ENEMY INFANTRY at a flag (or, in an Aviation battle, knock out an installation). The mission, its progress and a
  countdown show at the top of the flight HUD with a marker over the area. Kills made from the air inside the area
  count; finish it and the enemy loses **15 tickets**. The bot pilots fly the missions too.
- **Danger.** Enemy infantry fire shoulder-launched **Stinger** and **Igla** missiles (flares help), engineers fire
  RPGs, tank crews put their cannon on helicopters hovering low, and the airbases' C-RAM guns shred anything slow, or high and in their sights (go in low and fast).
- **What the attack helicopters go for.** Tanks first, then installations and infantry; enemy helicopters only when
  they come close. Each crew flies its own way and changes it now and then: hovering at a distance and sidestepping,
  circling the target nose-on, strafing runs (in fast, break away, come round again) or popping up from low behind
  cover to fire and dropping back down. With nothing to hit they patrol spots of their own, and every helicopter
  steers clear of the others, friend or foe (sideways apart, one climbing and one dropping). Nothing at the enemy's own HQ (its air defence covers it, and no shooting soldiers as they spawn).
- **Transport helicopters** (NORMAL and TANK battles): a **UH-60M Black Hawk** for Vanguard (an M134 minigun in one
  gunner's window, an M240H with its ammo can and belt in the other) and a **Mi-8AMTSh** for Onyx (two PKTs), flown
  by bots. Each lands on its **helipad** (a painted H in a circle, 40 to 70 m out from its HQ) and waits **20 seconds** with its doors open (longer
  while you're running over to it): walk up and press **E** (BOARD on a phone). Or pick it on the deploy screen
  (**HELI · UH-60M · DOOR GUN**) to start aboard, on a door gun if one is free, wherever it is. You take a **door gun** if one is free, seen from behind it: the mouse (a drag)
  aims it, FIRE shoots. Otherwise you sit in the open door with your own weapon (a sniper rifle works well). Bots
  climb in too. It flies out to the fight, circles it slowly (about 12 m/s, 30 m up) side-on, turning so your door
  faces the fight, while the door guns and everyone in the doors shoot at the enemy below (the rounds go where the
  crosshair is; right mouse zooms the sight), lands short of the flag for 10 seconds to let everyone out, and goes back for more. **E** gets you
  out: stepping down on the ground, jumping when low, with a parachute when high.
- **Little Birds:** an **MH-6M Little Bird** for Vanguard and an **MD 530F** for Onyx, small and quick, with no
  door guns: four soldiers ride **outside on the benches over the skids**, two a side, and shoot with their own
  weapons (BOARD at its pad, or **MH-6M · SKID BENCH** on the deploy screen). Each transport crew picks its own
  route out (often round a flank), how wide and low it circles and how long it waits, so the two sides never fly
  the same pattern. The transports, the Little Birds included, always have a crew: when one is waiting, the bot
  nearest its HQ takes it, so they're always flying their rounds. If it's shot down, everyone aboard
  goes down with it. Seen from outside, the camera stays out of walls and hills (it comes in closer instead).

### Gear: heat vision and camouflage

**GEAR** on the main menu and the deploy screen (the **Gear** mod, built in) sells, for the Career's silver:

- **Heat vision** (20,000 SL): press **N** (HEAT on a phone) on foot or riding in a helicopter for 12 seconds of
  thermal sight: the world goes dark grey and every soldier glows white-hot, easy to pick out in shadow, smoke,
  bushes and at a distance. It then recharges for 20 seconds (a bar at the top shows it).
- **Camouflage suits**: DESERT, URBAN and SNOW (4,000 SL, seen 12% later), TIGER STRIPE (8,000 SL, 18%) and the
  GHILLIE SUIT (16,000 SL, 28%, and 36% crouched or lying down). Bots spot you from that much less far away, and
  your sleeves change to the suit. WOODLAND is the standard issue.

### Career and research

Progression works like War Thunder Mobile and is built into the game: the **Career** and **Armory** mods are
installed and switched on by themselves (with the Helicopters mod) and can't be switched off. Press **RESEARCH** on the main menu (the gold
button in the top-right corner, or the one next to DEPLOY), the deploy screen or the battle report for the research trees: **SHIPS**, **AIRCRAFT** and **TANKS** for each side (VANGUARD and ONYX), and
**WEAPONS**. Which side you fight for is yours to pick: **YOUR SIDE** on the deploy screen (VANGUARD or ONYX)
starts the match again on that side, with its jets, ships and tanks from your lineup (it's remembered; online
games and Career Mode missions pick the side themselves). Next to the back button, **DAILY TASKS** lists today's three tasks (see below). Each tree has a column per rank (I to V) with lines from each vehicle to the next; locked ones
are red, a premium vehicle sits in the gold row at the top, and your **crew slots** run along the bottom.

- **Earning.** You start with a patrol boat, an F-16C (or MiG-29), an M60A3 (or T-62M) and the standard guns, and
  0 research points (RP), silver and gold. Winning battles pays RP, silver and gold (a lost battle pays a quarter;
  the big naval and aviation battles pay more); the after-action report lists where it all went.
- **Research.** Pick a vehicle and press RESEARCH THIS (the one with the star): the RP from that tree's battles
  (naval for ships, aviation for aircraft, tank battles for tanks, infantry battles for guns) goes into it, shown
  on its card as ★ 622/840. Anything left over is free RP, which you can put into anything. Researched means you
  can buy it with silver; premium vehicles are bought straight away with gold and pay 50% more.
- **Crew slots.** Only what's in your crew slots goes into battle, and you always use **your own** ship, aircraft
  or tank (the bots never take it; it's back a few seconds after it's sunk, shot down or knocked out). In tank
  battles the four class cards are your four crew slots. For guns, the slots are each class's gun and the sidearm.
- **Modifications and attachments.** Every vehicle has modifications (hull, turbines, rudder, loading drill, fast
  rearming, Phalanx Block 1B, damage control, spall liners; engine, airframe, controls, flares; composite armour,
  engine, tracks, loader, turret drive, APFSDS) and every gun has the Armory's attachments (suppressor, compensator,
  muzzle brake, barrels, grips, magazines, laser, ammunition, finishes). What you fight in researches its next one
  with its own RP (tap one to research it next, tap again to finish it with free RP), then buy it with silver and
  switch it on or equip it.
- **Aircraft.** Fighters, then attack and strike aircraft, then two lines of bombers. VANGUARD: F-16C → F/A-18F →
  F-35A → F-22A; A-10C → F-15E; B-17G → B-52H → B-2A; B-1B. ONYX: MiG-29 → Su-27 → Su-35S → Su-57; Su-25 → Su-34;
  Lancaster → Tu-95MS → Tu-160; Tu-22M3. Helicopters: AH-1Z → AH-64E and Mi-24V → Ka-52. The deploy screen lists the
  aircraft you have bought. A helicopter flown in a NORMAL or TANK battle puts half that battle's RP into the
  AIRCRAFT tree. Plus the F-15C Eagle and the F-117A Nighthawk.
- **The older wars' aircraft.** The aircraft tree has an era switch: MODERN, COLD WAR, WW2 and WW1, each with its own
  tree and crew slots, and the AVIATION battle flies the era open there (everyone, bots included, flies that war's
  aircraft; no C-RAM guns or drone strikes before the modern era). COLD WAR: F-86F → F-4C → F-14A → F-16A Netz;
  A-1H Skyraider → F-105D → B-52D; Sea Harrier → Mirage III → F-4E · MiG-15 → MiG-17 → MiG-21 → MiG-23; A-4C →
  Dagger; Su-22. WW2: P-40B → Spitfire → P-51D; SBD Dauntless → Il-2; B-17G · Bf 109E → Bf 109G → Fw 190A → Me 262;
  Zero → Val; He 111. WW1: Pup → Nieuport 17 → Camel → S.E.5a; B.E.2c → S.E.5a with bombs; SPAD XIII · Eindecker →
  Albatros → Dr.I → D.VII; Gotha (and the Red Baron's red triplane, premium).
- **Daily tasks.** Three a day, new ones at midnight: win a battle, kill soldiers, destroy tanks, shoot down
  aircraft, sink ships, capture objectives, score points, destroy targets from a helicopter or complete a ground
  support mission. Each pays RP, silver (and some gold) the moment it's done; the pinned RESEARCH button shows how
  many you've finished.
- **Ships.** Patrol boat → corvette → frigate; destroyer → cruiser → battleship (rank V).
- **Tanks.** VANGUARD: M60A3 Patton, M1 Abrams, M1A1, M1A2 SEPv3 (premium M1A1 HC Click-Bait). ONYX: T-62M, T-72B,
  T-80U, T-90M (premium T-72B3). Each rank has more armour, speed, a faster reload and a harder-hitting gun.
- **Guns.** M4K, AK-12, SCAR-H, MCX Spear; VX-9, MP5A3, KRISS Vector, FN P90; Remington 870, Saiga-12K; KR-250,
  M249, PKP, XM250; SR-338, Mk 14 EBR, AWM, Barrett M82A1; P-19, Glock 17, Desert Eagle; premium HK416.

For testing there is a separate mod that is **not** part of the game:
[`extras/infinite-everything.sfmod.json`](extras/infinite-everything.sfmod.json). The game only runs
it signed with the owner's key and unlocked with its code (see "Who can run scripts" in MODDING.md), so this copy does nothing
by itself. Signed: the RESEARCH screen shows ∞ RP, silver and gold (what you unlock stays unlocked), and in battle you, your ship and
your aircraft take no damage and never run out of ammo, missiles, torpedoes, bombs or flares. Remove it to play
normally.

## Build Map: your own battlefields

**BUILD MAP** on the main menu makes a map of your own from the game's parts, and gives it an **ID** when you release it,
so anyone can play it.

- **NEW MAP** asks for a name, the land (grass, hills, desert, snow, island), the time (day, sunset, cloudy, night), the
  size and how many wild trees there are. Then you fly over the land and build.
- **Parts**: walls, windows, doorways, low walls, floors, stairs, pillars and blocks in four materials; four sizes of
  house and two towers (they come apart in battle like all the others); sandbags, road blocks, crates, containers,
  wrecks, barrels, tyres and ammo chests; trees and rocks; one to six flags and the two bases. Walls and floors snap
  together and on top of each other. The number at the top says how full the map is: the limit keeps every map light
  enough for a phone.
- **On a computer**: click to place (hold to draw a row), right click deletes, **R** turns, **F** changes the material,
  **E** moves a part, **Q** picks the same part, **Z** undoes, **Space** and **C** go up and down, **Shift** is faster,
  the wheel and **1–5** pick parts, **Tab** frees the mouse. **On a phone or tablet**: the buttons on the right.
- Maps save by themselves. **PLAY IT** starts a battle on the map; **BACK TO BUILDING** in the pause menu returns.
  The map also shows up in NORMAL's MAP row, so it can be played in every NORMAL mode.
- **RELEASE** puts the map on the game's server and gives it an ID such as 1234-5678-9012. Others type it under **BUILD
  MAP → PLAY BY ID**. You can release changes later under the same ID. Released maps show your player name.
- **Online**: host a game on a map you released, and friends who join get a **GET THIS MAP AND JOIN** button.
- Releasing and playing by ID need the apps (Android, Windows, iPhone/iPad): the claude.ai page can't reach the server.
  Building and playing your own maps works everywhere.

A map is plain data (`js/mapformat.js` checks every one, in the game and on the server), never a script. The server keeps
them in a Durable Object, [`server/src/maps.js`](server/src/maps.js).

## Account and tutorial

The first time the game starts it asks you to **sign in** or **create an account** (email, password and a username),
or to **PLAY AS GUEST**. Your username is yours: nobody else can take it (big or small letters don't make a different
name), and it is the name everyone sees in online games and on the scoreboard. **ACCOUNT** on the main menu changes it
or signs you out. **Sign in with Google** shows up once the servers have a Google sign-in key (see below). Sign in
with Apple needs a paid Apple developer account, so it is not there.

Then the **TUTORIAL**: a short battle that teaches the basics one step at a time (look, walk, sprint, jump, crouch,
aim, shoot, reload, throw a grenade, take a flag); each step ends when you have done it, and the enemy holds back
until you have your flag. **SKIP TUTORIAL** (in the pause menu on a computer) ends it; **TUTORIAL** on the main menu
plays it again.

Accounts are kept on the game servers (a Durable Object, [`server/src/accounts.js`](server/src/accounts.js)):
passwords are stored only as salted PBKDF2 hashes, and too many wrong passwords lock an account for 15 minutes.
To turn on Google sign-in, make an OAuth client (type *Web application*) in the Google Cloud console with the
redirect URI `https://sixthfront.ali-merheb.workers.dev/v2/auth/google/callback`, and add its ID and secret as the
repository secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; the next servers deploy picks them up.

## Multiplayer

Press **MULTIPLAYER** on the main menu. One player hosts a game and
gets a 4-letter code; anyone else joins with the code and picks a side. The host's game referees the flags, the
tickets and the buildings, the bots are shared out between everyone's games (**shared hosting**, below), everyone
plays their own soldier, and tanks, jets, bombers and ships are driven by whoever gets in. Up to 8 players. It works
in every battle type: the host's battle decides, and if you have a different one picked, the game room shows a button
that switches over and joins again by itself.

**Servers are always open for every battle type**: **INFANTRY**, **TANKS**, **AVIATION** and **NAVAL**, as many of
each as players fill (INFANTRY 1, INFANTRY 2, ...; up to 99 of each, 8 players in each), and **ALL-OUT 1** and
**ALL-OUT 2** (16 players each, bots making up 100 a side). The SERVERS list shows how
many of each are running and how many people are on them. Press JOIN and you go into the fullest one with room (the
game switches to that battle type first if needed); when they are all full, a new one opens. In an empty server you
start the battle yourself and everyone who comes after joins you; when a round ends the next one starts by itself 15
seconds later. If the player hosting leaves (or their game stops, for example the app goes to the background), the
player who has been in longest takes over within a few seconds and the battle goes on: the same round, clock, tickets,
flags and score.
**Dedicated servers:** with an always-on machine (a free Oracle Cloud VM; see `dedicated/README.md`), the game itself
runs there without a screen and hosts INFANTRY 1, TANKS 1, AVIATION 1, NAVAL 1 and ALL-OUT 1 and 2 around the clock,
like Roblox servers: you never host, you just join; the bots fight on when nobody is in, and the server keeps going
when you leave. If that machine is down, the servers fall back to a player hosting.
The SERVERS list is a server browser: every server with a game going on its own line (players, map, mode, in battle or
between rounds; the fullest first), the next empty ones of each battle type, tabs for the battle types and how many
people are playing. **QUICK MATCH** takes you to the fullest server with room for the battle type you have picked.

**Shared hosting.** Every player's game runs a share of the bots, not just the host's. How many depends on the
device: a PC 20 to 48 by its processor, a phone or tablet 12, fewer while its frames slow down, and none while the
game is in the background. The host hands each game the bots nearest that player, so the fights around you run on
your own device: your hits on those bots count at once, and theirs on you. It works in every battle type, with the
vehicles too: a tank, an aircraft in flight or a ship under way with a bot at the wheel and nobody else aboard goes
to a player's game with its bot, and that game drives it, aims it and fires it (a tank counts as 3 bots of the share,
an aircraft 4, a ship 6). It goes back to the host when it is wrecked, lands or sinks, or its bot dies or gets out.
Transport helicopters, submarines, players' own vehicles and bots waiting to respawn stay with the host: a bot that
dies goes back to the host, which brings it back. Every game keeps a copy of the whole battle, so when the host
leaves, the next player takes over as referee and nothing restarts. On the servers it's the one who has been in
longest; in a claude.ai room it's the first in the player list. Every player's game also connects straight to every
other player's, not only to the host's, so if the host's game stalls, everyone else still sees each other while a new
host takes over. A game on a weak connection (playing through the servers, or with its connection backed up) runs no
bots and sends only its own soldier. The ONLINE line shows HOST on the host's game and how many bots run on yours
(· 7 BOTS HERE, or · 7 BOTS (2 VEHICLES) HERE). Games through the PeerJS fallback (below) still go through the host
and end with it. This is online protocol 3: games from before version 1.62 play among themselves.

**Fair play.** Each game decides the hits on its own soldiers, and no game can speak for a soldier or vehicle it
doesn't run: a death, a hit, a blast or a launch only counts from the game that runs the soldier (or vehicle) behind
it. Every game also turns away what no fair game would send: a hit or a blast far bigger than any weapon's, more
damage a second than a gun can do, too many blasts or launches, a soldier outside a vehicle moving faster than
120 m/s, or a tank or ship faster than 60 m/s or an aircraft faster than 450 m/s (the player's own, or a bot's their
game runs; not when it spawns, launches or is wrecked). The host keeps count, and a player whose game keeps doing it
is removed from the game and kept out of it.
It is still a game run by its players' devices: it can't tell a player who aims very well from one who cheats at
aiming.

**Chat**: in battle press **ENTER**, type and press ENTER again (TAB switches between everyone and your team only,
ESC closes it); on a phone or tablet press **CHAT** at the top. Lines show above the minimap for a few seconds, your
side's names in blue and the other side's in red, with who joined and who left. The game room has its own chat box,
and MUTE there hides everyone else's lines.

Anyone can also host their own game with a 4-letter code: it shows in the OPEN GAMES list, and friends join with the
code, from the Android, Windows or iPhone and iPad app, a browser copy of the game or the game's claude.ai page.

**Public servers.** Sixth Front's own servers (`server/`, on Cloudflare Workers) keep the list of open games every
copy of the game sees and introduce the players: each player's game then connects **straight to every other
player's game** (WebRTC), and the host passes a player's state on only to those who can't connect to them directly,
so the servers carry almost nothing and Cloudflare's free plan goes a long way. A player whose network won't make a direct connection (some mobile and company networks) plays
through the servers instead (the ONLINE line says VIA SERVER); with a TURN key set (below), Cloudflare's TURN relay
carries those players instead (1,000 GB a month free). The referee runs in the host's game and the bots in
everyone's; when the host leaves, the servers name the player who has been in longest as the new host (`N`) and
everyone connects to that game, and a host that goes quiet for 7 seconds is let go when a player asks (`k{}`). A
dropped connection comes back by itself.

The servers deploy from `.github/workflows/servers.yml` whenever `server/` changes (it needs the repository secret
`CLOUDFLARE_API_TOKEN`, made from Cloudflare's "Edit Cloudflare Workers" token template). For the TURN relay, make a
TURN key in the Cloudflare dashboard (Realtime, TURN Server) and add its id and token as the repository secrets
`TURN_KEY_ID` and `TURN_KEY_TOKEN`; the next deploy passes them to the servers. They are at
`https://sixthfront.ali-merheb.workers.dev` (`SERVERS` in the Multiplayer mod's public-servers section; a page can try
another with `localStorage['sixthfront.mp.server']`). To run them on your computer: `npx wrangler dev` in `server/`.

When the servers can't be reached, the game falls back to connecting players directly: they find each other through
the free public PeerJS server and connect over WebRTC (some strict mobile and company networks block that), and on the
claude.ai page, to the page's own room, which only people the page is shared with can use. To try it on one
computer, open the page with `?mplocal` in two tabs of the same browser.

## Mods

**Built into the game**: everything realistic that started as a mod is part of the game now, always on and not on
the MODS screen: jets, bombers, helicopters, the vehicle interiors, HD weapons and knife, the heavy arsenal, commander
call-ins, multiplayer, the Career and Career Mode, and the TANKS, AVIATION and NAVAL battles. The NORMAL battle's other
maps (Karsa Outskirts, Dust Ridge, Iron Forest, Old Town) and modes (Team Deathmatch, Capture the Flag, King of the
Hill, Hardpoint) are picked under the battle cards on the main menu, one map and one mode at a time. (They ship in the
game's own folder and are read from it at every start, so they take none of the phone's storage.) The MODS screen
keeps the mods that change the rules for fun: Explosive Rounds, Jetpack, Moon Gravity, Bullet Time, Vampire Rounds,
Random Wheel, Gun Game, Last Stand, Hardcore, Night Ops and Aggressive Reloads.

Open **MODS** on the main menu to import a mod file, paste mod text, or add one of those. Mods have full control of the
game:

- Change or add weapons (with their own 3D models and reload styles), gadgets, projectiles and classes, and
  change movement, rules, scoring, tanks, team names and uniforms, bot skill, time of day and weather.
- Build whole new maps up to 6 km across: flags, HQs, destructible buildings, roads, props, terrain, seas with
  islands and vegetation, or no flags at all for Team Deathmatch.
- Add whole battle types with their own card on the main menu.
- Run scripts that hook into damage, firing, explosions, projectiles, movement, reloading and scoring, and that
  can spawn explosions and bots, move soldiers, build 3D objects with collision, add HUD elements, bind keys
  (with touch buttons on phones), run timers, save data and slow down time.

Bundled examples: the three battle types (Tank Warfare, Aviation, Naval), Multiplayer (online play with friends), Jets (twelve, from the F-16C and MiG-29 to the F-22A and Su-57) and Bombers (eight, from the B-17 and Lancaster to
the B-2A and Tu-160) for Aviation battles, Career
(research and buy ships, aircraft and guns), Armory (earn credits from kills and upgrade your guns with
suppressors and more), Vehicle Interiors (sit inside tanks and the
cockpits of jets, bombers and helicopters), Random Wheel (a random map and game mode before every match), HD Weapons (reflections, flying brass and barrel smoke),
HD Knife (a real hand holding a detailed knife), Aggressive Reloads, five game modes (Capture the Flag, King of the
Hill, Gun Game, Hardpoint, Last Stand) plus Team Deathmatch, four extra maps (Dust Ridge, Iron Forest, Old Town,
Karsa Outskirts), Heavy Arsenal, Commander Call-ins (airstrikes and reinforcements), Jetpack, Explosive Rounds,
Bullet Time, Night Ops, Moon Gravity, Hardcore and Vampire Rounds. The
format and the whole script API are documented in [MODDING.md](MODDING.md), and
[`mods/TEMPLATE.sfmod.json`](mods/TEMPLATE.sfmod.json) is a starting point for your own.

## Controls

| Key | Action |
| --- | --- |
| W A S D | Move |
| Shift | Sprint (aiming: hold your breath) |
| C / Ctrl | Crouch (while sprinting: slide) |
| Z | Prone |
| Space | Jump |
| Left / right mouse | Fire / aim down sights |
| R | Reload |
| 1 / 2 / 3, mouse wheel | Primary / sidearm / gadget |
| G | Frag grenade |
| V or F | Knife (from behind: takedown) |
| Q | Spot enemy |
| E | Enter / exit tank, board / get out of a transport helicopter, hold to revive |
| N | Heat vision (bought in GEAR) |
| Tab / M | Scoreboard / full map |
| Esc or P | Pause |

In a tank: W/S throttle, A/D steer, mouse aims the turret, 1 cannon, 2 coax MG, right mouse to zoom, V smoke grenades,
R laser rangefinder, X fire suppression, C the commander's seat.
In a ship (Naval): W/S engine telegraph, A/D rudder, Space decoys, V smoke screen, R damage control, G HE/AP shells, C
the bridge. In a submarine: Z dive, SHIFT surface, right mouse the periscope, 1 torpedoes (aimed with the bow), 2
missiles, C the control room.
On a phone or tablet the buttons at the side are named for what they do in whatever you're in, and the ones that do
nothing there are hidden: in a tank CANNON, MG, SMOKE, CAMERA and ZOOM; in a ship REPAIR, DECOYS, SMOKE, AMMO (HE or
AP shells), CAMERA and ZOOM (DIVE, SURFACE and SCOPE in a submarine); in an aircraft its weapons by name, FLARES,
CAMERA and ZOOM; riding in the back of a helicopter only FIRE and ZOOM on a door gun.
**Landing** a jet, bomber or propeller aircraft: lower the **landing gear (G)** and the **flaps (N)**, slow down,
and fly it gently onto the runway (or any flat, level ground: a road, a field), wings level and not nose first.
The flaps run down on the wings, give more lift and more drag (you can fly slower); the HUD shows GEAR DOWN and FLAPS
in green, and warns GEAR UP low and slow. On the wheels it rolls instead of crashing: throttle right back (or the air
brake) brakes, the rudder steers the nose wheel, J (EJECT) gets you out once it stops, and full throttle takes off
again. Coming down too hard, too fast, a wing low, on a slope or in the water, or with the gear up, it crashes.
On a phone: the **GEAR** and **FLAPS** buttons beside the throttle slider (lit green while they're down).
In an aircraft's cockpit: G landing gear, N flaps, B air brake, L lights, H master arm, I magnetos (propeller
aircraft); hold ALT to free the mouse and click the cockpit's switches, buttons and levers (on a phone, tap them).
In a helicopter: the mouse aims the gun and turns, W/S forward and back, A/D sideways, Shift/Z or the wheel up and
down, 1/2/3 weapons, Space flares, E ejects.
In a jet or bomber (Jets and Bombers mods): the mouse steers, W/S throttle, A/D roll, Q/E rudder (yaw the nose left
and right for fine aiming), 1/2/3 weapons, Space flares, F spots, J ejects. A jet's spine swells out of its fuselage
and the airframe's skin wraps the front of each engine nozzle, so only the metal nozzle shows behind it. Every aircraft's ailerons, elevators and
rudder move with the controls (cut from the wing, the tailplane and the fin, and shot off with them). The Cobra is a sharp, hard pull: flick the mouse far up (or snap the stick back) from level flight
in a Su-27, Su-35S, Su-57, MiG-29 or F-22A. On a phone: drag anywhere to steer (a quick, long swipe up throws a
Cobra), the slider on the left is the throttle, the big round button fires, and the buttons are named for flying
(GUN / MISSILE / BOMBS, FLARES, CAMERA, ZOOM, SPOT, EJECT at the top left), and the RUDDER slider at the bottom
yaws the nose: drag it left or right like the throttle, and when you let go it eases back to the middle. STEER beside
it switches the steering in flight: AIM (drag), STICK, TILT. On its side an aircraft sinks: hold it up on a knife edge
with top rudder (the nose held above its path), as in the real thing. With TILT (GYRO) on a
phone or tablet you fly by tilting it, as if it were the plane seen from behind: left and right to roll, the top away
from you (the screen turned up to the sky) to climb and toward you to dive (INVERT PITCH swaps them) (LEVEL at the top right
takes the way you hold it as level; on an iPhone or iPad the app reads the motion sensor itself and passes it to the game; it reads the phone the same however far you tilt it, back past upright
too; the sensor's jitter is filtered out while you hold steady without slowing quick moves, it's gentle near the middle
for fine aiming, and TILT SENSITIVITY in the flight settings makes it LOW, NORMAL or HIGH). With STICK or TILT a swipe left or right yaws the nose (held as far as you swipe,
centred when you let go). Set FLIGHT CONTROLS to JOYSTICK in the settings (main menu or pause) to fly with W/S/A/D or the on-screen
stick instead: Shift/Z or the mouse wheel for throttle (THR buttons on phones), the mouse or a drag to look around (on a phone, up and down),
and INVERT PITCH if you prefer pulling back to climb. C switches between the outside view and the cockpit (Vehicle Interiors mod; in a tank it takes the
commander's seat, in a helicopter the pilot's seat behind the gunner, beside the co-pilot in the Ka-52).
With C-4 selected, right mouse detonates.

**Touch, keyboard or controller.** On a phone or tablet the touch buttons stay until you press a key of a real keyboard
or use a controller; then it plays as on a computer, and a finger on the screen brings the touch buttons back. A mouse
alone doesn't switch it, and keys pressed while a finger is on the screen work along with it.

**Controller** (Xbox, PlayStation or a phone controller, in every version):

| Button | On foot | Flying |
| --- | --- | --- |
| Left / right stick | Move / look | Fly / aim |
| RT / LT | Fire / aim down sights | Fire / zoom |
| A / B | Jump / crouch | Flares / camera |
| X | Reload; use, drive, hold to revive | Hold: get out or eject |
| Y | Next weapon | Next weapon |
| LB / RB | Spot / grenade | Throttle down / up |
| Left / right stick pressed | Sprint / knife | Air brake / spot |
| Arrows up, right, down, left | Missile, gadget, prone, call a car | Gear, right rudder, flaps, left rudder |
| Start / back | Pause / scoreboard | Pause / scoreboard |

In the menus the stick or the arrows go from button to button, A presses, B goes back, LB and RB change a setting.

## Code layout

The game is split into small ES modules under `js/`:

| File | What it does |
| --- | --- |
| `main.js` | Entry point and loading screen |
| `account.js` | Signing in, creating an account, the username |
| `tutorial.js` | The first-start tutorial |
| `game.js` | Renderer, match lifecycle, main loop, camera modes |
| `config.js` | Teams, map layout, weapons, classes, scoring, AI difficulty |
| `world.js` | Heightmap terrain, sky, lighting, trees/rocks/props, collision grid and raycasts |
| `buildings.js` | Destructible buildings, their roofs, dressing and rooms, collapse logic, rubble |
| `weather.js` | Rain and storms: the falling drops, splashes, wet ground, lightning and thunder |
| `towers.js` | Skyscrapers: placing them, their facades, fires, the collapse (dust, sparks, falling slabs) and rubble |
| `soldier.js` | Soldier movement physics, health/downed state; the modern soldier's skeleton and poses, the period soldiers' models |
| `trooper.js` | The modern soldier: the 3D model with its skin weights in three versions, and its texture |
| `weapons.js` | Guns, hitscan bullets, projectiles, explosions, crates, melee, spotting |
| `vehicles.js` | Tank driving, turret, cannon, roadkill and wall crushing |
| `ai.js` | Bot brains for infantry and tank crews |
| `player.js` | First-person controller, viewmodels, tank camera, death camera |
| `guns.js` | The first-person guns, modelled in detail (side profiles, turned parts, rails, sights) |
| `conquest.js` | Flags, capture, tickets, scoring, spawns, revives |
| `hud.js` | HUD, minimap, markers, crosshair, scoreboard, full map |
| `ui.js` | Main menu, deploy screen, pause and after-action report |
| `input.js` | Keyboard, mouse (pointer lock) and touch |
| `pad.js` | Game controllers: presses the same keys and mouse buttons, and works the menus |
| `audio.js` | Sound: real recordings near and far, engines, weather; the same made from noise until they're loaded |
| `soundbank.js` | Where each recording is in `sounds/sfx.wav` (both written by `tools/make-sounds.py`) |
| `effects.js` | Particles, tracers, debris, flashes, camera shake; the rendered explosion played on a quad that faces you and the burning 3D fires |
| `explosion.js` | The explosion's frames packed into one sheet (WebP) and the fire's flame mesh, from the player's files |
| `textures.js` | Procedural textures, the world-space UV material and what houses are made of |
| `util.js` | Math, noise and geometry helpers |
| `post.js` | HDR post-processing: bloom, lens flare, tone mapping, grading, damage effects |
| `grass.js` | GPU-instanced grass that follows the camera |
| `mapformat.js` | What a map built in the game may hold: the parts, their sizes and limits, and the check every map goes through (the server uses it too) |
| `builder.js` | The map builder: flying, placing, snapping, undo, the part pictures |
| `mymaps.js` | The BUILD MAP screen: your maps, playing, releasing, playing by ID |
| `ownmap.js` | Turns a built map into the game's map tables |
| `mods.js` | Mod loader: validation, maps, custom weapon models, applying/undoing mods, script hooks and API |

The Android wrapper lives in `android/`: `MainActivity.java` hosts the game in a full-screen WebView and
serves the bundled files from inside the APK, `prepare-web.mjs` builds the offline bundle, and
`build-apk.sh` compiles, packages and signs the APK.
The Windows wrapper lives in `windows/`: a small Go program with the same offline bundle packed inside. It
serves the game on `127.0.0.1:47613` (a fixed address, so saves are found again) and shows it in a WebView2
window; `build-exe.sh` builds it. On Linux or macOS, `cd windows && go run .` after `npm run build:exe` serves
the same files and prints the address to open in a browser.

Fonts (Big Shoulders Stencil, Saira Semi Condensed, IBM Plex Mono) are under the SIL Open Font License;
the license texts are in `android/fonts/`.

## Credits

The real 3D models, converted and slimmed for the game:

- **F-16C Fighting Falcon**: "F16", a SolidWorks model on CGTrader uploaded by taylor-eudora (the file itself last
  saved by "Greg" in 2012), under CGTrader's Royalty Free License.
- **Su-35S Flanker-E** (and the Su-27, made from it): "SU35S" by sa893537, a free model on CGTrader
  (https://www.cgtrader.com/free-3d-models/aircraft/military-aircraft/su35s), under CGTrader's Royalty Free License.
- **Mi-24V Hind**: "Mi-24 Gunship (Rigged)" by Chris Kuhn, blend #83502 on Blend Swap
  (https://www.blendswap.com/blends/view/83502), under the Creative Commons Attribution 3.0 licence
  (https://creativecommons.org/licenses/by/3.0/). Changed for the game: converted, slimmed into three versions,
  repainted and split into its moving parts (rotors, gun turret).
- **The modern soldier**: "A soldier mercenary with helmet and yellow visor" by ShaderMussolini on Sloyd
  (https://www.sloyd.ai/free-3d-models/model/a-soldier-mercenary-with-helmet-and-yellow-visor-bdzudph4),
  under the Creative Commons Attribution 4.0 licence (https://creativecommons.org/licenses/by/4.0/). Changed for
  the game: given a skeleton and skin weights, slimmed into three versions (one already posed for far away), its
  texture made smaller, and recoloured black for Onyx.
- **F/A-18F Super Hornet**: "FA-18F Super Hornet" by pjedvaj, a free model on CGTrader (model #2216599), under
  CGTrader's Royalty Free License. Changed for the game: converted, slimmed into three versions, split into its moving
  parts (control surfaces, air brake, landing gear, stores) and given its cockpit inside its own canopy.
- **AH-64E Apache**: "Apache AH-64D" by SalamSadeq, a free model on CGTrader (model #4268591), under CGTrader's
  Royalty Free License. Changed for the game: converted, slimmed into three versions, painted olive drab and split
  into its moving parts (rotors, chain gun, Hellfires).
- **The fire**: "Fire v001" by Achisan, a free model on CGTrader (model #2336673), under CGTrader's Royalty Free
  License. Changed for the game: simplified from about 62,000 triangles to 3,200, given a flame shader and sized by
  the damage.
- **Furniture and wall photos**: sofas, chairs, tables, cupboards, kitchen things and other objects in the rooms, and the
  photos of plaster, brick and floors, from Poly Haven (https://polyhaven.com), public domain (CC0 1.0). Changed for the
  game: slimmed down, their colours and shade baked onto one picture. The shop goods and their brands are our own.
- **The explosions** are our own: a simulation of burning gas, soot and thrown-up earth (`tools/blasts/sim.py`).

The sounds (`sounds/sfx.wav`) are real recordings, cut, mixed and packed for the game by `tools/make-sounds.py`. All of
them may be used in a game that is sold:

- **Guns, reloading, and the guns inside the blasts and cannon**: the Free Firearm Sound Library by Ben Jaszczak and
  others (https://github.com/buddingmonkey/FreeFirearmsSFXLibrary), public domain (CC0 1.0).
- **Bangs, falling rock, thunder**: "25 CC0 bang / firework SFX", "75 CC0 breaking / falling / hit SFX" and "100 CC0 SFX
  #2" by rubberduck on OpenGameArt, from https://github.com/Robj1925/free-sfx-library, public domain (CC0 1.0).
- **Steps, brass, metal hits, car engine, rain, wind, waterfall (in the jets' roar)**: the Oculus Audio Pack by Meta
  Platforms, Inc. (https://github.com/facebookincubator/Meta-open-sound), under the Creative Commons Attribution 4.0
  licence (https://creativecommons.org/licenses/by/4.0/). Changed for the game: cut, filtered and mixed.
- **Helicopters**: recordings by bwav, senorstudy and Spankous on Freesound (CC0), from the ESC-10 part of ESC-50 by
  Karol J. Piczak (https://github.com/karolpiczak/ESC-50), under the Creative Commons Attribution 3.0 licence
  (https://creativecommons.org/licenses/by/3.0/). Changed for the game: filtered and made to loop.
- **Voices** (`sounds/voice`, made by `tools/voices`): nobody's real voice. Spoken by Chatterbox Turbo by Resemble AI
  (https://github.com/resemble-ai/chatterbox), MIT licence, in voices invented by Kokoro-82M
  (https://huggingface.co/hexgrad/Kokoro-82M), Apache 2.0 licence, then put through a radio. They carry Chatterbox's
  inaudible "made by AI" watermark. The C++ version reads them with minimp3 (https://github.com/lieff/minimp3), public
  domain (CC0 1.0).

The paint of those three (panel lines, rivets, scratches, chips, rain streaks, camouflage) is made in Blender for this
game too (`tools/blender/paint_bake.py`, `paint_art.py`), and so are the gloved hands (`hand.py`, `hand_bake.py`) and the
guns' worn metal, grips, wood and markings (`gun_export.mjs`, `gun_bake.py`, `gun_art.py`, `gun_pack.py`; the maker on them is
made up).
The M1A2 Abrams, the T-90A and the UH-60M Black Hawk are the game's own, modelled in code (`tools/tanks.mjs`,
`tools/t90.mjs`, `tools/blackhawk.mjs`). Up to version 1.79.0 they were other people's models, one of them (the T-90) for
non-commercial use only; the Godot edition in `godot/` still has those three, so that edition must stay free:
"T-90 with moving turret and barrel" by kuyongcreates on Printables
(https://www.printables.com/model/1042956-t-90-with-moving-turret-and-barrel), itself a remix of "3D design t-90 sliced" on
Tinkercad, under the Creative Commons Attribution-NonCommercial 4.0 licence
(https://creativecommons.org/licenses/by-nc/4.0/), converted, put back together, slimmed and painted for the game;
"UH-60 Blackhawk" from done3d.com; and an M1 Abrams by Felipe.

