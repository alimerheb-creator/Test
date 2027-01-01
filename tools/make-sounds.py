#!/usr/bin/env python3
"""Cuts, mixes and packs the real recordings the game plays into sounds/sfx.wav and js/soundbank.js.

    python3 tools/make-sounds.py <folder with the recordings>     (needs ffmpeg and numpy)

The folder holds clones of four public collections (README.md, "Sounds", has the credits):
    guns/   github.com/buddingmonkey/FreeFirearmsSFXLibrary     CC0
    sfx/    github.com/Robj1925/free-sfx-library                CC0
    meta/   github.com/facebookincubator/Meta-open-sound        CC BY 4.0 (the Oculus Audio Pack)
    esc/    github.com/karolpiczak/ESC-50                       CC BY 3.0 (only its ESC-10 helicopters)

sfx.wav is one IMA ADPCM file (4 bits a sample, a block is 256 bytes = 505 samples); every clip starts on a block.
"""
import os, subprocess, sys
import numpy as np

SRC = sys.argv[1]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SR = 48000
HI, LO = 32000, 22050          # the rates clips are kept at
BLOCK, PER = 256, 505
rng = np.random.default_rng(7)
G = 'guns/Master Tracks/'
O = 'meta/corpora/oculus-audio-pack/ogg/'
L = 'sfx/sounds/lavender-cc0-sounds/'
BANG = L + '25-CC0-bang-sfx/'
ROCK = L + '75-cc0-breaking-falling-hit-sfx/bfh1_rock_'

_cache = {}
def load(path, ch=0):
    k = (path, ch)
    if k not in _cache:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(SRC, path), '-af', f'pan=mono|c0=c{ch}', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
        x = np.frombuffer(r.stdout, np.float32).astype(np.float64)
        _cache[k] = x - x.mean()
    return _cache[k]

def cut(path, a, b, ch=0):
    return load(path, ch)[int(a * SR):int(b * SR)].copy()

def shot(path, t, dur, ch=0, pre=0.0015):
    """From the moment the shot near t starts"""
    x = load(path, ch); a = max(0, int((t - 0.06) * SR)); w = np.abs(x[a:a + int(0.12 * SR)])
    i = a + int(np.argmax(w > w.max() * 0.06)) - int(pre * SR)
    y = x[max(0, i):i + int(dur * SR)].copy()
    return y / np.abs(y).max()

def pitch(x, k):
    """k > 1: faster and higher"""
    if k > 1: x = lp(x, 0.45 * SR / k)
    n = int(len(x) / k)
    return np.interp(np.arange(n) * k, np.arange(len(x)), x)

def biquad(x, kind, f, q=0.707, db=0):
    w = 2 * np.pi * f / SR; c, s = np.cos(w), np.sin(w); al = s / 2 / q; A = 10 ** (db / 40)
    if kind == 'lp': b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]
    elif kind == 'hp': b = [(1 + c) / 2, -1 - c, (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]
    else: b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]
    n = 1 << int(np.ceil(np.log2(len(x) + SR // 2)))
    z = np.exp(-2j * np.pi * np.arange(n // 2 + 1) / n)
    H = (b[0] + b[1] * z + b[2] * z * z) / (a[0] + a[1] * z + a[2] * z * z)
    return np.fft.irfft(np.fft.rfft(x, n) * H, n)[:len(x)]
lp = lambda x, f, q=0.707: biquad(x, 'lp', f, q)
hp = lambda x, f, q=0.707: biquad(x, 'hp', f, q)
pk = lambda x, f, q, db: biquad(x, 'pk', f, q, db)

def squash(x, k, release=0.09, cap=20):
    """Brings the quiet tail up toward the loud start (k 0..1), as a microphone with a limiter would"""
    n = 48; m = len(x) // n + 1
    e = np.abs(np.pad(x, (0, m * n - len(x)))).reshape(m, n).max(1)
    r = np.exp(-n / SR / release); env = np.zeros(m); v = 0.0
    for i in range(m): v = max(e[i], v * r); env[i] = v
    env = np.maximum(env / env.max(), 1e-4)
    g = np.minimum(env ** -k, 10 ** (cap / 20))
    return x * np.interp(np.arange(len(x)) / n, np.arange(m), g)

def drive(x, d): return np.tanh(x / np.abs(x).max() * d) / np.tanh(d)

def mix(n, *parts):
    """(sound, loudness, start s) laid over each other, n seconds long"""
    y = np.zeros(int(n * SR))
    for x, g, t in parts:
        a = int(t * SR); x = x[:len(y) - a]; y[a:a + len(x)] += x * g
    return y

def fade(x, out, into=0.0):
    x = x.copy(); n = min(len(x), int(out * SR)); x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    if into: m = int(into * SR); x[:m] *= np.linspace(0, 1, m)
    return x

def decay(x, t, hold=0.0):
    """Dies away to a thousandth in t seconds"""
    s = np.arange(len(x)) / SR
    return x * np.exp(-6.9 * np.maximum(0, s - hold) / t)

def peak(x, p=0.97): return x / np.abs(x).max() * p

def loop(x, a, dur, f=0.25, slack=0.25):
    """A stretch that can go round and round: its end runs over into its start where the two match best"""
    F = int(f * SR); a = int(a * SR); best = (-9, 0)
    head = x[a:a + F]
    for n in range(int((dur - slack) * SR), int((dur + slack) * SR), 12):
        t = x[a + n:a + n + F]
        if len(t) < F: break
        c = np.dot(head, t) / np.sqrt(np.dot(head, head) * np.dot(t, t) + 1e-9)
        if c > best[0]: best = (c, n)
    c, n = best; y = x[a:a + n].copy(); w = np.linspace(0, 1, F)
    # (alike: a straight crossfade; unlike: one that keeps the loudness)
    up, dn = (w, 1 - w) if c > 0.5 else (np.sin(w * np.pi / 2), np.cos(w * np.pi / 2))
    y[:F] = y[:F] * up + x[a + n:a + n + F] * dn
    return y

def even(x, win=0.5, k=0.8):
    """Evens out slow changes of loudness (round and round)"""
    n = int(win * SR); e = np.sqrt(np.convolve(np.concatenate([x[-n:], x, x[:n]]) ** 2, np.ones(n) / n, 'same')[n:-n])
    return x * (e.mean() / e) ** k

# ---------------------------------------------------------------- guns
def gun(near, mid, dur, tail=0.75, thump=0.8, low=0.5, bright=0.0, d=3.0, k=0.45):
    a = squash(hp(shot(*near, 1.2), 45), k, 0.05)                 # the crack, a metre from the muzzle
    # the same gun from further back: only the answer of the ground and the trees, as the microphone hears the
    # bullet's crack and then the blast (two hits)
    b = fade(decay(squash(hp(shot(*mid, 2.2), 70)[int(0.085 * SR):], 0.45, 0.25), dur * 1.5), 0.1, 0.004)
    t = decay(lp(pitch(shot(*near, 1.2), low), 190), 0.3)         # the thump in the chest
    y = mix(dur, (peak(a), 1, 0), (peak(b), tail * 0.42, 0.006), (peak(t), thump, 0))
    if bright: y = pk(y, 3200, 0.8, bright)
    return peak(fade(squash(drive(y, d), 0.18, 0.12), dur * 0.5))

AR, AK, CG, PP, NO, MN, SP = (G + p for p in ('AR-15/D_', 'AK-47/C_', 'Carl Gustav M45_Swedish K/G_', 'PPSh/P_', 'Nova/O_', 'Mosin Nagant/M_', '1917/B_'))
P = lambda p, i, t: (p + f'{i}.wav', t)
clips = {}
def add(name, x, rate=HI): clips[name] = (x, rate)

add('rifle0', gun(P(AR, 31, 7.18), P(AR, 24, 3.94), 0.75, bright=3))
add('rifle1', gun(P(AR, 32, 0.71), P(AR, 24, 0.55), 0.75, bright=3))
add('smg0', gun(P(CG, 31, 3.51), P(CG, 20, 0.35), 0.5, 0.6, 0.55, bright=4, d=2.6))
add('smg1', gun(P(PP, 30, 4.39), P(CG, 20, 5.27), 0.5, 0.6, 0.55, bright=4, d=2.6))
add('lmg0', gun(P(AK, 25, 11.25), P(AK, 31, 0.36), 0.75, 0.75, 0.95, 0.45, bright=1, d=3.4))
add('lmg1', gun(P(AK, 28, 1.10), P(AK, 37, 0.67), 0.75, 0.75, 0.95, 0.45, bright=1, d=3.4))
add('sniper0', gun(P(SP, 23, 4.65), P(SP, 16, 6.98), 1.6, 0.9, 1.0, 0.4, bright=2, d=4))
add('sniper1', gun(P(MN, 21, 31.52), P(MN, 26, 20.13), 1.6, 0.9, 1.0, 0.4, bright=2, d=4))
add('pistol0', gun(('guns/Prepared SFX/1911/A_42P.wav', 5.01), ('guns/Prepared SFX/1911/A_34P.wav', 1.55), 0.55, 0.5, 0.45, 0.5, bright=3, d=2.4))
add('pistol1', gun(('guns/Prepared SFX/Walther PPQ/X_39P.wav', 10.67), ('guns/Prepared SFX/Walther PPQ/X_31P.wav', 5.25), 0.55, 0.5, 0.45, 0.5, bright=3, d=2.4))
add('shotgun0', gun(P(NO, 19, 1.21), P(NO, 14, 7.56), 1.0, 0.85, 1.1, 0.42, bright=1, d=3.8))
add('shotgun1', gun(P(NO, 21, 17.55), P(NO, 16, 1.17), 1.0, 0.85, 1.1, 0.42, bright=1, d=3.8))

def slow(near, mid, k, dur, **kw):
    """A bigger gun: the same recordings slowed down"""
    y = gun(near, mid, dur * k + 0.2, **kw)
    return peak(fade(pitch(y, k)[:int(dur * SR)], dur * 0.5))
add('heavy0', slow(P(SP, 24, 6.74), P(SP, 16, 6.98), 0.7, 0.9, tail=0.8, thump=1.1, low=0.42, bright=3, d=3.6))

# far off: the crack is gone, a dull pop and the echo off the hills stay
def far(src, dur, f, k=1.0):
    x = squash(lp(hp(pitch(shot(*src, dur * k + 0.4), k), 70), f), 0.5, 0.2)
    return peak(fade(drive(x[:int(dur * SR)], 3.5), dur * 0.6))
add('farRifle', far(P(AR, 25, 0.75), 1.3, 2600), LO)
add('farLmg', far(P(AK, 17, 0.36), 1.3, 2200, 0.92), LO)
add('farBig', far(P(MN, 23, 9.9), 1.9, 1900, 0.85), LO)

# ---------------------------------------------------------------- blasts
def rocks(names, n, span, k, lo=0.0):
    y = np.zeros(int((span + 1.5) * SR))
    for _ in range(n):
        x = pitch(peak(load(ROCK + names[rng.integers(len(names))] + '.ogg')), k * rng.uniform(0.75, 1.3))
        t = int((lo + (span - lo) * rng.random() ** 1.5) * SR); x = x[:len(y) - t]
        y[t:t + len(x)] += x * rng.uniform(0.3, 1)
    return peak(y)
FALL = ['falling_01', 'falling_03', 'falling_05', 'falling_08', 'falling_09', 'breaking_01', 'breaking_02']

def blast(bang, near, tail, dur, k):
    a = squash(pitch(shot(*bang, 1.7), k), 0.4, 0.2)                                  # the bang
    b = squash(lp(pitch(shot(*near, 1.0), 0.3), 900), 0.45, 0.2)                     # its weight: a shot, slowed
    c = decay(lp(pitch(shot(*near, 1.0), 0.16), 120), 1.5)                           # what you feel
    t = squash(lp(pitch(shot(*tail, 2.0), 0.5), 1400), 0.5, 0.4)                     # rolling away
    r = hp(rocks(FALL, 26, dur * 0.75, 0.8, 0.35), 250)                              # earth coming down
    y = mix(dur, (peak(a), 0.9, 0), (peak(b), 1, 0), (peak(c), 1.1, 0), (peak(t), 0.55, 0.01), (r, 0.16, 0))
    return peak(fade(drive(y, 2.6), dur * 0.5))
add('blast0', blast((BANG + 'cannon_02.ogg', 0.05), P(NO, 19, 1.21), P(SP, 17, 1.51), 2.7, 0.6))
add('blast1', blast((BANG + 'bang_06.ogg', 0.05), P(SP, 24, 6.74), P(MN, 23, 18.65), 2.7, 0.5))
def farblast():
    t = L + '100-cc0-sfx-2/sfx100v2_thunder_01.ogg'
    a = lp(pitch(shot(BANG + 'cannon_02.ogg', 0.05, 1.7), 0.4), 700)
    b = squash(lp(pitch(shot(*P(NO, 15, 1.10), 2.0), 0.35), 420), 0.5, 0.5)
    y = mix(3.4, (peak(a), 0.8, 0), (peak(b), 1, 0), (peak(lp(load(t)[int(0.7 * SR):], 500)), 0.35, 0.25))
    return peak(fade(drive(y, 1.6), 2.0, 0.008))
add('farBlast', farblast(), LO)
def cannon():
    a = squash(pitch(shot(*P(SP, 23, 4.65), 1.2), 0.55), 0.42, 0.12)
    b = squash(pitch(shot(BANG + 'bang_06.ogg', 0.05, 1.3), 0.75), 0.35, 0.15)
    c = decay(lp(pitch(shot(*P(NO, 21, 17.55), 1.0), 0.2), 130), 0.9)
    t = squash(pitch(shot(*P(SP, 17, 6.31), 1.6), 0.6), 0.5, 0.3)
    y = mix(1.9, (peak(a), 1, 0), (peak(b), 0.7, 0), (peak(c), 1.2, 0), (peak(t), 0.6, 0.004))
    return peak(fade(drive(y, 2.8), 1.1))
add('cannon', cannon())
def launch():
    w = load(O + 'WATRFall_Waterfall_LOOP_01.ogg')[SR * 3:int(SR * 4.3)]             # the motor's roar: water, filtered
    n = len(w); s = np.arange(n) / SR
    roar = lp(hp(w, 300), 4200) * np.minimum(1, s / 0.03) * np.exp(-np.maximum(0, s - 0.25) * 4.2)
    b = squash(pitch(shot(*P(NO, 21, 17.55), 0.8), 0.6), 0.35)
    return peak(fade(drive(mix(1.3, (peak(b), 0.8, 0), (peak(roar), 0.8, 0.004), (peak(lp(pitch(roar, 0.5), 700)), 0.6, 0.004)), 1.8), 0.6))
add('launch', launch())
for i, f in enumerate(('breaking_01', 'breaking_02')):
    y = mix(1.5, (peak(load(ROCK + f + '.ogg')), 0.9, 0), (rocks(FALL, 12, 0.9, 0.8), 0.7, 0.05), (peak(lp(pitch(load(ROCK + f + '.ogg'), 0.45), 400)), 0.7, 0))
    add(f'rubble{i}', peak(fade(drive(squash(y, 0.3), 1.5), 0.7)))
def thunder():
    x = load(L + '100-cc0-sfx-2/sfx100v2_thunder_01.ogg')
    x = drive(x, 2)
    return peak(fade(x[int(0.8 * SR):int(4.9 * SR)], 1.4, 0.01))
add('thunder', thunder(), LO)

# ---------------------------------------------------------------- hands on the gun
def foley(*parts, n, gain=None, k=0.25):
    y = mix(n, *[(peak(hp(cut(p, a, b), 90)), g, t) for p, a, b, g, t in parts])
    return peak(fade(squash(y, k, 0.05, 10), min(0.06, n * 0.3), 0.002))
CLOTH = O + 'CLOTHMvmt_MovementWithGear_OS_0'
add('release', foley((AR + '3.wav', 1.44, 1.62, 1, 0), n=0.18))
add('grab', foley((CLOTH + '2.ogg', 0.06, 0.46, 1, 0), n=0.38))
add('out', foley((AR + '5.wav', 1.22, 1.68, 1, 0), n=0.46))
add('in', foley((AR + '4.wav', 0.98, 1.56, 1, 0), n=0.56))
add('charge', foley((AR + '14.wav', 0.53, 0.86, 1, 0), (AK + '13.wav', 0.15, 0.32, 0.5, 0.14), n=0.36))
add('slide', foley((AR + '13.wav', 1.20, 1.38, 1, 0), n=0.18))
add('bolt', foley((G + 'Savage 10 .300 Blackout/T_9.wav', 0.70, 1.62, 1, 0), n=0.92))
add('pump', foley((NO + '6.wav', 1.02, 1.52, 1, 0), n=0.5))
add('shell', foley((NO + '3.wav', 1.37, 1.80, 1, 0), n=0.42))
add('cover', foley((AK + '12.wav', 0.20, 0.42, 1, 0), (AK + '11.wav', 0.29, 0.5, 0.8, 0.16), n=0.38))
add('belt', foley((AK + '10.wav', 0.21, 0.36, 0.9, 0.24), (CLOTH + '4.ogg', 0.22, 0.5, 0.4, 0), (AK + '13.wav', 0.15, 0.30, 0.8, 0.34), n=0.5))
add('drop', peak(fade(mix(0.3, (peak(load(O + 'METLImpt_MetalObjDrop_OS_01.ogg')), 0.6, 0), (peak(pitch(load(ROCK + 'hit_01.ogg'), 0.8)), 0.6, 0)), 0.12)))
add('empty', foley((AR + '16.wav', 0.365, 0.46, 1, 0), n=0.09))
for i in range(3): add(f'brass{i}', peak(fade(load(O + f'BLLTShel_ShellCasingConcrete_OS_0{i + 1}.ogg')[:int(0.5 * SR)], 0.25)))

# ---------------------------------------------------------------- feet, hits, the body
trim = lambda p, n, g=1: peak(fade(load(p)[:int(n * SR)], n * 0.4))
for i in range(4): add(f'dirt{i}', trim(O + f'FEETHmn_ShoeDirtRun_OS_0{i + 1}.ogg', 0.27), LO)
for i in range(4): add(f'hard{i}', peak(pk(hp(trim(O + f'FEETHmn_ShoeConcreteRun_OS_0{i + 1}.ogg', 0.16), 110), 1800, 0.7, 6)), LO)
for i, j in enumerate((1, 3, 5)): add(f'metal{i}', trim(O + f'METLImpt_MetalHitSurface_OS_0{j}.ogg', 0.32))
for i, f in enumerate(('falling_04', 'falling_07', 'falling_06')): add(f'stone{i}', trim(ROCK + f + '.ogg', 0.22))
for i in range(2): add(f'whiz{i}', peak(fade(hp(pitch(load(O + f'WHSH_WhooshSmall_OS_0{i * 2 + 1}.ogg')[int(0.03 * SR):], 1.15), 700), 0.06, 0.004)))
add('punch', trim(O + 'FGHTImpt_PunchRegular_OS_01.ogg', 0.3), LO)

# ---------------------------------------------------------------- engines and weather, going round
E = 'esc/audio/'
def voice(x, mid, db, cut=75, d=1.6):
    """An engine you can also hear on a phone: its small speaker plays nothing under 200 Hz"""
    return drive(pk(pk(hp(hp(x, cut), cut), mid, 0.6, db), 2600, 0.8, db * 0.6), d)
add('heli', peak(even(loop(voice(load(E + '3-68630-A-40.wav'), 700, 2, 40), 0.6, 3.0)), 0.9), LO)
add('heliIn', peak(even(loop(voice(load(E + '5-177957-A-40.wav'), 900, 14, 80, 2), 0.6, 2.6)), 0.9), LO)
slowcar = load(O + 'VEHCar_CarEngineSlow_LOOP_01.ogg'); fastcar = load(O + 'VEHCar_CarEngineHigh_LOOP_01.ogg')
add('car', peak(loop(voice(np.tile(slowcar, 2), 600, 8), 0.1, 2.6, 0.2, 0.2), 0.9), LO)
def tank():
    a = pitch(np.tile(slowcar, 2), 0.55); m = load(O + 'MACHMisc_MachineGeneric_LOOP_02.ogg')[SR * 2:SR * 9]
    n = min(len(a), len(m)); y = peak(voice(a[:n], 500, 14, 60, 2)) + 0.45 * peak(voice(m[:n], 900, 8, 100))
    return peak(even(loop(y, 0.3, 3.0)), 0.9)
add('tank', tank(), LO)
add('prop', peak(even(loop(voice(np.tile(pitch(fastcar, 0.8), 2), 500, 10, 75, 2), 0.2, 2.4)), 0.9), LO)
def jet():
    w = load(O + 'WATRFall_Waterfall_LOOP_01.ogg')
    low = lp(pitch(w[SR * 4:SR * 8], 0.33), 600); mid = lp(pitch(w[SR * 12:SR * 18], 0.7), 3600); h = lp(hp(load(E + '5-205898-A-40.wav'), 500), 5000)
    n = int(4.6 * SR); y = drive(0.8 * peak(hp(low[:n], 60)) + 0.8 * peak(pk(mid[:n], 900, 0.6, 6)), 2.4) + 0.25 * peak(h[:n])
    return peak(even(loop(y, 0.2, 3.6, 0.4), 0.3, 0.6), 0.9)
add('jet', jet(), LO)
def cram():
    """4,500 rounds a minute: sixty real shots run together, round and round"""
    one = [squash(hp(shot(*s, 0.5), 60), 0.3, 0.04) for s in (P(AK, 25, 11.25), P(AK, 28, 1.10), P(AK, 25, 4.03), P(AK, 28, 7.16))]
    n = int(0.8 * SR); y = np.zeros(n); low = [lp(pitch(x, 0.6), 500) for x in one]
    for i in range(60):
        x = one[rng.integers(4)] * rng.uniform(0.75, 1); w = low[rng.integers(4)] * 0.8; a = int(i / 75 * SR + rng.normal(0, 12))
        for q in (x, w): np.add.at(y, (a + np.arange(len(q))) % n, q)
    return peak(drive(y, 2.2), 0.9)
add('cram', cram())
add('rain', peak(loop(drive(hp(load(O + 'RAINVege_ForestRain_LOOP_01.ogg')[:SR * 12], 200), 4), 5, 4.5, 0.5, 0.1), 0.9), HI)
add('wind', peak(even(loop(pk(lp(load(O + 'WINDVege_LightWindTreesBirds_LOOP_01.ogg')[:SR * 18], 800, 0.6), 400, 0.7, 6), 8, 6.0, 1.0, 0.1), 1.0, 0.6), 0.9), LO)

# ---------------------------------------------------------------- pack
def listen(d):  # each clip on its own
    for name, (x, _) in clips.items():
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', os.path.join(d, name + '.wav')], input=x.astype('<f4').tobytes())
pcm, table, at = [], [], 0
for name, (x, rate) in clips.items():
    if rate != SR:
        x = lp(lp(x, rate * 0.46), rate * 0.46); x = np.interp(np.arange(int(len(x) * rate / SR)) * SR / rate, np.arange(len(x)), x)
    q = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2'); blocks = -(-len(q) // PER)
    pcm.append(np.pad(q, (0, blocks * PER - len(q)))); table.append((name, at, len(q), rate)); at += blocks
os.makedirs(os.path.join(ROOT, 'sounds'), exist_ok=True)
out = os.path.join(ROOT, 'sounds', 'sfx.wav')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(HI), '-ac', '1', '-i', '-', '-c:a', 'adpcm_ima_wav', '-block_size', str(BLOCK), '-trellis', '5', '-fflags', '+bitexact', '-map_metadata', '-1', out], input=np.concatenate(pcm).tobytes(), check=True)
with open(os.path.join(ROOT, 'js', 'soundbank.js'), 'w') as f:
    f.write('// Written by tools/make-sounds.py: where each recording is in sounds/sfx.wav\n// name: [first block, samples, samples a second]\nexport const BANK = {\n')
    f.writelines(f"  {n}: [{a}, {c}, {r}],\n" for n, a, c, r in table)
    f.write('};\n')
sec = sum(c / r for _, _, c, r in table)
print(f'{len(table)} clips, {sec:.1f} s, {os.path.getsize(out) / 1e6:.2f} MB, decoded {sum(c for _, _, c, _ in table) * 4 / 1e6:.1f} MB')
if len(sys.argv) > 2: listen(sys.argv[2])
