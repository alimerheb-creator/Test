# Puts the guns' painted pictures in the game: js/gunart.js. python tools/blender/gun_pack.py <folder>
import base64, json, os, sys
d = sys.argv[1]; out = {}; r = lambda a: [round(v, 5) for v in a]
for k in ('ar', 'smg', 'lmg', 'sniper', 'pistol', 'shotgun', 'rpg', 'stinger', 'kornet'):
    if not os.path.exists(f'{d}/{k}-finish.jpg'): continue
    L = json.load(open(f'{d}/{k}.json')); pic = lambda n: 'data:image/jpeg;base64,' + base64.b64encode(open(f'{d}/{k}-{n}.jpg', 'rb').read()).decode()
    out[k] = dict(w=L['w'], h=L['h'], s=round(L['s'], 3), views=[dict(part=c['part'], ax=c['ax'], sg=c['sg'], lo=r(c['lo']), at=c['at'], k=c['k'], **({'hi': r(c['hi'])} if c.get('box') else {})) for c in L['charts']], finish=pic('finish'), relief=pic('relief'))
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'js', 'gunart.js')
open(p, 'w').write('// The guns\' painted surfaces, made in Blender for this game (tools/blender/gun_bake.py, gun_art.py, gun_pack.py; used by\n// gunpaint.js). views: where each part\'s view from a side lies on the picture (s * k points a metre)\nexport const GUN_ART = ' + json.dumps(out, separators=(',', ':')) + ';\n'); print(os.path.getsize(p) // 1024, 'KB')
