# pack.py <folder>: the recorded lines (<folder>/plan.json, <folder>/raw/<id>.wav) as the game's voice packs,
# sounds/voice/*.mp3 and index.json. Radio lines go through a radio (narrow band, squashed, all equally loud); the
# films' lines stay clear. A pack is many small MP3s one after another; the index says where each line is.
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, soundfile as sf, imageio_ffmpeg
from scipy.signal import butter, sosfilt, resample_poly

src = sys.argv[1]; out = os.path.join(os.path.dirname(__file__), '..', '..', 'sounds', 'voice'); os.makedirs(out, exist_ok=True)
FF = imageio_ffmpeg.get_ffmpeg_exe(); SR = 16000
plan = [o for o in json.load(open(f'{src}/plan.json')) if os.path.exists(f"{src}/raw/{o['id']}.wav")]

def level(a, db):  # as loud as its loud parts
    n = 400; r = np.sqrt(np.mean(a[:len(a) // n * n].reshape(-1, n) ** 2, 1) + 1e-12); r = r[r > r.max() * 0.15]
    return a * (10 ** (db / 20) / np.sqrt(np.mean(r ** 2)))

def line(o):
    a, r = sf.read(f"{src}/raw/{o['id']}.wav", dtype='float64')
    if o.get('clean'):
        a = level(a, -19); a = np.clip(a, -.97, .97); rate, br, sr = r, '40k', r
    else:
        a = resample_poly(a, 2, 3) if r == 24000 else a; sr = SR
        a = sosfilt(butter(4, [280, 3500], 'bandpass', fs=SR, output='sos'), level(a, -20))
        a = a + 0.5 * sosfilt(butter(1, 1500, 'highpass', fs=SR, output='sos'), a)          # presence
        e = np.sqrt(sosfilt(butter(1, 12, fs=SR, output='sos'), a * a).clip(1e-8)); a = a * (0.1 / (e + 0.02)) ** 0.5   # evens out loud and soft
        a = np.tanh(level(a, -14) * 1.6) / 1.6                                               # a little overdriven
        a = sosfilt(butter(4, 3600, fs=SR, output='sos'), a); rate, br = SR, '16k'
        a = np.clip(level(a, -16.5), -.97, .97)
    p = subprocess.run([FF, '-v', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', br, '-compression_level', '0', '-write_xing', '0', '-id3v2_version', '0', '-write_id3v1', '0', '-map_metadata', '-1', '-f', 'mp3', '-'], input=a.astype('<f4').tobytes(), capture_output=True, check=True)
    return p.stdout, len(a) / sr

def fnv(t):  # (the same sum as in the campaign add-on)
    h = 0x811c9dc5; u = t.encode('utf-16-le')
    for k in range(0, len(u), 2): h = ((h ^ (u[k] | u[k + 1] << 8)) * 0x01000193) & 0xffffffff
    return h
norm = lambda t: re.sub(r"(o['’]clock) (?:high|low|level)\b", r'\1', t, flags=re.I)

with ThreadPoolExecutor(3) as ex: D = list(ex.map(line, plan))
# what every mission may say is pack 0; the missions' own lines go a few missions to a pack
M = {}
for o, d in zip(plan, D): M.setdefault(o['mission'], []).append((o, d))
packs, of, lines = [[]], {}, []
for o in M.pop('COMMON', []): packs[0].append(o)
size = lambda p: sum(len(d[0]) for _, d in p)
packs.append([])
for name, L in M.items():
    if size(packs[-1]) > 150000: packs.append([])
    packs[-1] += L; of[name] = [len(packs) - 1]
for f in os.listdir(out):
    if f.endswith('.mp3'): os.remove(f'{out}/{f}')
names = [f'v{i:02d}.mp3' for i in range(len(packs))]; seen = set(); sec = tot = 0
for i, p in enumerate(packs):
    b = b''
    for o, (d, s) in p:
        k, t = fnv(f"{o['who']}|{norm(o['text'])}"), fnv(norm(o['text']))
        if k in seen: print('twice:', o['key']); continue
        seen.add(k); lines.append([k, t, i, len(b), len(d)]); b += d; sec += s
    open(f'{out}/{names[i]}', 'wb').write(b); tot += len(b)
json.dump(dict(packs=names, of=of, lines=lines), open(f'{out}/index.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(f'{len(lines)} lines, {sec / 60:.1f} min, {len(packs)} packs, {tot / 1e6:.2f} MB, index {os.path.getsize(out + "/index.json") / 1e3:.0f} KB')
