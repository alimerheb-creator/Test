# Puts the painted pictures in the game: js/paintart.js
#   python tools/blender/paint_pack.py <folder>
import base64, json, os, sys
d = sys.argv[1]; out = {}
for who in ('abrams', 't90', 'uh60m'):
    L = json.load(open(f'{d}/{who}.json')); pic = lambda k: 'data:image/jpeg;base64,' + base64.b64encode(open(f'{d}/{who}-{k}.jpg', 'rb').read()).decode()
    out[who] = dict(w=L['w'], h=L['h'], s=round(L['s'], 4), views=[dict(part=c['part'], ax=c['ax'], sg=c['sg'], lo=[round(v, 4) for v in c['lo']], at=c['at'], mir=c['mir'], both=bool(c.get('both'))) for c in L['charts']], finish=pic('finish'), relief=pic('relief'))
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'js', 'paintart.js')
open(p, 'w').write('// The paint of the Abrams, the T-90 and the Black Hawk, made in Blender for this game (tools/blender/paint_bake.py, paint_art.py,\n// paint_pack.py; used by paint.js). views: where each part\'s view from a side lies on the picture (s points a metre)\nexport const PAINT_ART = ' + json.dumps(out, separators=(',', ':')) + ';\n'); print(os.path.getsize(p) // 1024, 'KB')
