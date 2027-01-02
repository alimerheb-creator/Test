# missions.py <campaign source>: which period planes each mission flies (by the names in its code and in what it calls), written into
# the source's own list between its marks
import re, sys
p = sys.argv[1]; s = open(p, encoding='utf8').read(); ids = sys.argv[2:]
L = s.split('\n'); heads = [i for i, l in enumerate(L) if re.match(r'(async )?function |const |let |CM\.|class |\(\(\) ', l)] + [len(L)]; C = {}; M = []
for a, b in zip(heads, heads[1:]):
    t = '\n'.join(L[a:b]); m = re.match(r'(?:async )?function\*? *(\w+)|(?:const|let) (\w+)|(CM\.\w+) = ', L[a])
    if L[a].startswith('CM.add(') and re.search(r"\bid: '([\w-]+)'", t): M.append((re.search(r"\bid: '([\w-]+)'", t).group(1), t)); continue
    if L[a].startswith('CM.airTypes.push') or 'function eraTypes' in L[a]: continue
    if m: C[m.group(1) or m.group(2) or m.group(3)] = t
SAME = dict(se5ab='se5a', stuka='ju87', kamikaze='zero', skyhawk='a4'); ids += list(SAME)
use = {k: {i for i in ids if re.search(r"['\"]%s['\"]" % i, t)} for k, t in C.items()}; calls = {k: {q for q in re.findall(r'(?<![.\w])(?:CM\.)?\w+(?=\()', t) if q in C and q != k} for k, t in C.items()}
for k, t in C.items():
    if 'const KINDS = {' in t: use[k] = set()  # (the navy's planes: each mission names its own)
out = {}
for id, t in M:
    got = {i for i in ids if re.search(r"['\"]%s['\"]" % i, t)}; todo = {q for q in re.findall(r'(?<![.\w])(?:CM\.)?\w+(?=\()', t) if q in C and not re.search(r'(?:const|let|function) %s\b' % re.escape(q), t)}; seen = set()
    while todo: q = todo.pop(); seen.add(q); got |= use[q]; todo |= calls[q] - seen
    got = {SAME.get(i, i) for i in got}
    if re.search(r'NX\.(seaSkimmer|cruise)\(', t): got.add('ascm')
    if id == 'air-mod-3': got.discard('zero')  # (a number on the radio)
    if got: out[id] = sorted(got)
a, b = '// <planes of each mission>', '// </planes of each mission>'; i, j = s.index(a), s.index(b); body = 'const FLIES = {\n' + ''.join(f"  '{k}': '{' '.join(v)}',\n" for k, v in out.items()) + '};\n'
open(p, 'w', encoding='utf8').write(s[:i] + a + '\n' + body + s[j:]); print(len(out), 'missions'); [print(k, ' '.join(v)) for k, v in out.items()]
