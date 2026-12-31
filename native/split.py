# Cuts the C that Static Hermes writes for the game into pieces that compile side by side:
#   split.py <unit.c> <out folder> <name> <pieces>
import os, re, sys
src, out, name, count = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
s = open(src, encoding='utf8', errors='surrogateescape').read()
os.makedirs(out, exist_ok=True)
def put(f, t):
    p = os.path.join(out, f)
    b = t if isinstance(t, bytes) else t.encode('utf8', 'surrogateescape')
    if os.path.exists(p) and open(p, 'rb').read() == b: return
    open(p, 'wb').write(b)
s = re.sub(r'^// [^\n]*\n', '', s, flags=re.M)
i = re.search(r'^static SHLegacyValue _0_\w*\(SHRuntime \*shr\) \{\n', s, re.M).start()
last = [m.start() for m in re.finditer(r'^static SHLegacyValue _\d+_[^\n;]*\{\n', s, re.M)]
end = s.find('\n}\n', last[-1]) + 3
decl, body, tail = s[:i], s[i:end], s[end:]
P = 'sf_' + name
fn = lambda t: re.sub(r'\bstatic SHLegacyValue (_\d+_)', r'SHLegacyValue \1', t)
# names: shared by the pieces, but not with the other unit
names = sorted(set(re.findall(r'^static SHLegacyValue (_\d+_\w*)\(', decl, re.M)), key=len)
decl = fn(decl)
for k in ('s_source_locations', 's_function_info_table'):
    decl = re.sub(r'^static (const )?(\w+) ' + k + r'\[\];', r'extern \1\2 ' + k + '[];', decl, flags=re.M)
decl = decl.replace('static uint32_t unit_index;', 'extern uint32_t unit_index;')
unit = re.search(r'^struct UnitData \{.*?^\};\n', tail, re.M | re.S).group(0)
getters = re.findall(r'^\w+ \*get_\w+\(SHUnit \*unit\) \{.*?^\}\n', tail, re.M | re.S)
for g in getters: tail = tail.replace(g, '')
tail = tail.replace(unit, '')
defs = re.findall(r'^#define CREATE_THIS_UNIT[^\n]*\n', tail, re.M)
for k in ('unit_index', 's_source_locations', 's_function_info_table'): decl = f'#define {k} {P}_{k}\n' + decl
if name != 'sixth': decl = ''.join(f'#define {k} {name}{k}\n' for k in names) + decl
decl += unit + ''.join('static inline ' + g for g in getters)
for k in ('s_source_locations', 's_function_info_table'): tail = re.sub(r'^static ((?:const )?\w+ ' + k + r'\[\])', r'\1', tail, flags=re.M)
# the text of the game goes in as a file, not as a list of numbers
m = re.search(r'^static const char s_ascii_pool\[\] = \{(.*?)\};\n', tail, re.M | re.S)
pool = m.group(1)
vals = re.sub(r'/\*.*?\*/', '', pool, flags=re.S) if '/*' in pool else pool
raw = bytearray()
for t in re.findall(r"'(?:\\.[0-7]*|\\x[0-9a-fA-F]+|[^\\])'|-?\d+", vals):
    if t[0] != "'": raw.append(int(t) & 255); continue
    c = t[1:-1]
    raw.append(ord(c) if c[0] != '\\' else {'n': 10, 't': 9, 'r': 13, '\\': 92, "'": 39, '"': 34, '0': 0, 'a': 7, 'b': 8, 'f': 12, 'v': 11, '?': 63}[c[1]] if len(c) == 2 else int(c[2:], 16) if c[1] == 'x' else int(c[1:], 8))
put('strings.bin', bytes(raw))
sym = f'{P}_strings'
put('strings.S', f'''#ifdef __APPLE__
#define S(x) _##x
.const
#else
#define S(x) x
.section .rodata,"a"
#endif
.globl S({sym})
.balign 16
S({sym}):
.incbin "{os.path.abspath(out)}/strings.bin"
.byte 0
''' if True else '')
tail = tail.replace(m.group(0), f'extern const char {sym}[];\n#define s_ascii_pool {sym}\n')
put('unit.h', decl)
starts = [m.start() for m in re.finditer(r'^static SHLegacyValue _\d+_[^\n;]*\{\n', body, re.M)] + [len(body)]
size = len(body) / count
pieces, at = [], 0
for a, b in zip(starts, starts[1:]):
    if b >= size * (len(pieces) + 1) or b == len(body): pieces.append(body[at:b]); at = b
for n, p in enumerate(pieces): put(f'p{n:02}.c', '#include "unit.h"\n' + fn(p))
put('tail.c', '#include "unit.h"\nuint32_t unit_index;\n' + tail)
for f in os.listdir(out):
    if re.match(r'p\d+\.c$', f) and int(f[1:-2]) >= len(pieces): os.remove(os.path.join(out, f))
print(f'{name}: {len(pieces)} pieces, {len(raw)} bytes of text')
