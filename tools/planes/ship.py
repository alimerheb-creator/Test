# ship.py <built> [planes…]: the period planes built by make.py into mods/planes/, a file each, for the missions that fly them.
# A plane that's only another coat of paint keeps the shape of the one it's painted on ("base").
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import fleet, era
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); out = os.path.join(root, 'mods', 'planes'); os.makedirs(out, exist_ok=True); src = sys.argv[1]; tot = 0
base = {k: v['base'] for k, v in fleet.FLEET.items() if v.get('base')}
for n in sys.argv[2:] or [f[:-5] for f in sorted(os.listdir(src)) if f.endswith('.json') and f[:-5] not in ('mh6m', 'md530f')]:  # (those two are in the helicopters mod)
    D = json.load(open(f'{src}/{n}.json')); b = base.get(n)
    if b:
        B = json.load(open(f'{src}/{b}.json')); assert B['bin'] == D['bin'], f'{n}: another shape than {b}'; D = dict(base=b, paint=D['paint'], **({} if D['relief'] == B['relief'] else dict(relief=D['relief'])))
    t = json.dumps(D, separators=(',', ':')); open(f'{out}/{n}.json', 'w').write(t); tot += len(t); print(n, len(t) // 1024, 'KB', '(paint only)' if b else '')
print('together', tot // 1024, 'KB')
