# Paints a gun's two pictures from what gun_bake.py saw: python tools/blender/gun_art.py <kind> <folder> [quality]
# 1) the finish: red how light the surface is (shade in the corners, grime, seams, markings), green where it's worn (bright
#    metal on steel and aluminium, scuffs on polymer), blue how much it shines (oil, polish where hands rub it);
# 2) the relief: seams, screws, engraving, the grips' stipple, dents.
# The markings are the game's own, no real maker's.
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint_art import Art, smooth, fbm
S, Y0 = 0.0012, 0.005                                                                                # (guns.js: a real millimetre, the bore's height)
MATS = ['metal', 'poly', 'fde', 'od', 'dark', 'rubber', 'tan', 'olive', 'wood', 'white']
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

class Gun(Art):
    def __init__(A, who, folder):
        super().__init__(who, folder); A.hit = A.G['hit'] > 0.5; A.mat = np.where(A.hit, np.clip(np.round(A.G['ao'][..., 2] * 16).astype(int) - 1, 0, 9), 9); A.pm = A.hit; A.scale = np.ones((A.H, A.W), np.float32) * A.s
        for c in A.L['charts']: x, y = c['at']; w, h = c['size']; A.scale[y:y + h, x:x + w] = A.sc(c)
        A.ink = np.zeros_like(A.groove); A.edges()
        A.far = nd.distance_transform_edt(~A.edge) / A.scale
    def edges(A):
        if not hasattr(A, 'scale'): return
        e = np.zeros((A.H, A.W), bool); P, N, h = A.P, A.N, A.hit
        for ax in (0, 1):
            a = [slice(None)] * 2; b = [slice(None)] * 2; a[ax] = slice(0, -1); b[ax] = slice(1, None); a, b = tuple(a), tuple(b); both = h[a] & h[b] & (A.chart[a] == A.chart[b]); d = P[b] - P[a]; turn = (N[a] * N[b]).sum(-1)
            k = np.array([c['ax'] for c in A.L['charts']])[A.chart[a]]; sg = np.array([c['sg'] for c in A.L['charts']])[A.chart[a]]; dep = np.take_along_axis(d, k[..., None], -1)[..., 0] * sg
            gap = np.abs(dep) > np.maximum(0.0011, 2.2 / A.scale[a]); convex = ((d * (N[b] - N[a])).sum(-1) > 0) & (turn < 0.9); m = both & convex & ~gap; e[a] |= m; e[b] |= m
            e[b] |= both & gap & (dep > 0); e[a] |= both & gap & (dep < 0); e[a] |= h[a] & ~h[b]; e[b] |= h[b] & ~h[a]
        A.edge = e & A.hit
    # ---- drawing in the real gun's millimetres: u forward of the trigger, v up from the bore
    def side(A, left, part='body'): return [c for _, c in A.views(part, 0, -1 if left else 1)]
    def at(A, u, v): return -u * S, Y0 + v * S
    def seam(A, pts, left=None, w=0.7, amount=0.8, part='body', to=None):
        for l in ((True, False) if left is None else (left,)):
            for c in A.side(l, part): A.lines(c, [[A.at(*p) for p in pts]], w * S, amount, to)
    def screw(A, u, v, r=3, left=None, hexa=True, part='body'):
        for l in ((True, False) if left is None else (left,)):
            for c in A.side(l, part):
                im, d, T, k = A.pen(c, 4); z = A.sc(c) * k * S; x, y = T(*A.at(u, v)); d.ellipse([x - r * z, y - r * z, x + r * z, y + r * z], outline=255, width=max(1, round(0.6 * z))); A.lay(c, im, A.groove, 0.9)
                im, d, T, k = A.pen(c, 4); q = r * 0.5 * z
                if hexa: d.polygon([(x + math.cos(i * math.pi / 3) * q, y + math.sin(i * math.pi / 3) * q) for i in range(6)], fill=255)
                else: d.line([(x - r * 0.75 * z, y), (x + r * 0.75 * z, y)], fill=255, width=max(1, round(0.9 * z)))
                A.lay(c, im, A.groove, 1.0)
    def text(A, s, u, v, h, left=True, ink=0.0, part='body', deep=0.8, tilt=0):
        """engraved letters h mm high, starting (left end as you read it) at (u, v), filled with white paint if ink"""
        for c in A.side(left, part):
            if h * A.sc(c) * S < 5.2: ink = 0                                                              # (too small to read: only the engraving)
            k = 4; z = A.sc(c) * k * S; f = ImageFont.truetype(FONT, max(6, int(h * z * 1.32))); x0, y0, x1, y1 = f.getbbox(s); t = Image.new('L', (x1 - x0 + 4, y1 - y0 + 4), 0); ImageDraw.Draw(t).text((2 - x0, 2 - y0), s, font=f, fill=255)
            t = t.transpose(Image.FLIP_TOP_BOTTOM) if left else t.transpose(Image.ROTATE_180)            # (rows run upward; the right side is seen mirrored)
            if tilt: t = t.rotate(-tilt if left else tilt, expand=True)
            im, d, T, k = A.pen(c, k); x, y = T(*A.at(u, v)); im.paste(t, (round(x) if left else round(x) - t.width, round(y))); A.lay(c, im, A.groove, deep * 0.55); A.lay(c, im, A.ink, ink) if ink else None
    def rough(A, poly, left=None, part='body', cell=2.2, amount=1.0, inset=1.5):
        """a moulded stipple inside an outline"""
        for l in ((True, False) if left is None else (left,)):
            for c in A.side(l, part):
                im, d, T, k = A.pen(c); d.polygon([T(*A.at(*p)) for p in poly], fill=255); m = np.zeros_like(A.groove); A.lay(c, im, m); x, y = c['at']; w, h = c['size']
                m = np.minimum(m, smooth(inset * S * 0.5, inset * S, A.far)); n = A.noise(1 / (cell * S), 205, 1); A.stip = np.maximum(getattr(A, 'stip', np.zeros_like(m)), m * amount); A.pebble = smooth(-0.15, 0.35, n)
    def finish(A, quality=74, wear=1.0, dust=1.0):
        hit, mat = A.hit, A.mat; steel = np.isin(mat, [0, 4]); soft = np.isin(mat, [1, 2, 3, 6, 7]); wood = mat == 8; rub = mat == 5
        low = A.noise(7, 21, 3); mid = A.noise(45, 33, 3, 0.6); fine = A.noise(260, 41, 2, 0.7); mm = 0.001
        bad = smooth(-0.1, 0.5, A.noise(14, 51, 3)); reach = (0.3 + 1.9 * bad * smooth(-0.2, 0.55, mid + 0.5 * fine)) * mm * wear * np.where(steel, 1, np.where(wood, 1.3, 0.8))
        # (on the small views an edge is thinner than a point: paint it fainter instead of wider)
        thin = np.clip(reach * 2 * A.scale, 0, 1); rim = smooth(1.25, 0.3, A.far / np.maximum(reach, 0.6 / A.scale)) * thin * (0.35 + 0.65 * smooth(-0.25, 0.3, mid))
        flake = smooth(0.42, 0.62, A.noise(150, 61, 3, 0.7) * 0.85 + 0.3 * bad - A.far * 60) * (A.far < 0.01) * np.where(steel, 0.9, 0.5) * wear; W = np.clip(np.maximum.reduce([rim, flake, A.scr * smooth(0.5, 0.95, A.scr)]), 0, 1)
        W = np.where(rub, W * 0.25, W) * (1 - 0.7 * A.ink)
        crev = smooth(0.05, 0.6, A.crev); line = nd.gaussian_filter(A.groove, 1.0); stip = getattr(A, 'stip', np.zeros_like(W)); peb = getattr(A, 'pebble', np.zeros_like(W))
        R = 0.6 * (1 + 0.08 * low + 0.07 * mid + 0.05 * fine + A.tone); R *= 1 - 0.55 * crev; R *= 1 - 0.6 * np.clip(A.groove, 0, 1) - 0.12 * line; R *= 1 - 0.28 * stip * (1 - peb)
        R += dust * 0.07 * smooth(0.12, 0.35, A.crev) * smooth(0.0, 0.5, mid + 0.4 * fine) * (1 - smooth(0.4, 0.8, A.crev)) * np.where(steel | soft, 1, 0.3)     # dust that stays beside the corners
        R += 0.06 * np.clip(A.scr, 0, 1); R = np.minimum(R, 0.78)
        if wood.any(): g = fbm(A.P[hit] * np.array([260, 120, 9], np.float32), 301, 3, 0.6); q = np.zeros_like(R); q[hit] = g; R = np.where(wood, R * (1 + 0.45 * q), R)
        B = 0.5 + 0.22 * A.noise(18, 111, 3) + 0.16 * mid + 0.12 * (1 - smooth(0, 0.004, A.far)) - 0.25 * crev - 0.2 * np.clip(A.groove, 0, 1) - 0.25 * stip
        H = mm * (-0.38 * A.groove + 0.3 * A.bump + 0.25 * A.plate - 0.05 * W + 0.55 * stip * peb + 0.035 * np.where(soft, fine, 0) + 0.05 * A.noise(30, 95, 2))
        R = np.where(wood | hit, np.minimum(R, 0.78), R); R = np.where(A.ink > 0.02, 0.8 + 0.2 * A.ink, R); rgb = np.stack([R, W, B], -1); ix = nd.distance_transform_edt(~hit, return_distances=False, return_indices=True); rgb = rgb[ix[0], ix[1]]; H = np.where(hit, H, H[ix[0], ix[1]])
        gy, gx = np.gradient(H); gy *= A.scale; gx *= A.scale; edge = nd.binary_dilation(~hit, iterations=1); gx[edge] = gy[edge] = 0; n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
        im = lambda a: Image.fromarray((np.clip(a[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)); f = f'{A.dir}/{A.who}'; im(rgb).save(f + '-finish.jpg', quality=quality, subsampling=0, optimize=True); im(n * 0.5 + 0.5).save(f + '-relief.jpg', quality=quality, subsampling=2, optimize=True)
        print(A.who, A.W, A.H, 'finish', os.path.getsize(f + '-finish.jpg') // 1024, 'KB relief', os.path.getsize(f + '-relief.jpg') // 1024, 'KB')

def ar(A):
    A.seam([(-113, -20.6), (118, -20.6)]); A.seam([(10, 17.5), (118, 17.5)], w=0.5, amount=0.4); A.seam([(-20, -45), (36, -45)], w=0.5, amount=0.5)
    A.text('SF-4K', 110, -48, 7, ink=0.75); A.text('CAL 5.56 MM', 110, -57, 4.2, ink=0.45); A.text('SER. 061 8127', 110, -65, 4.2, ink=0.45); A.text('SAFE', -24, -29, 3.2, ink=0.9); A.text('SEMI', -49, -44.5, 3.2, ink=0.9); A.text('AUTO', -70, -38, 3.2, ink=0.9)
    A.text('VANGUARD ARMS WORKS', 96, 4, 4.6, ink=0.5); A.text('MADE FOR THE SIXTH FRONT', 96, -4, 3.5, ink=0.35); A.text('5.56 MM 1/7', 420, -2, 3.2, left=True)
    for u, v in ((100, 10), (-88, 9)): A.screw(u, v, 2.4)
    for u in (136, 284): A.screw(u, 19, 2.6); A.screw(u, -17, 2.6)
    A.seam([(130, 2), (292, 2)], w=0.9, amount=0.5); 
    for v in (-14, -18.5, 18, 22.5): A.seam([(134, v), (290, v)], w=1.1, amount=0.45)
    A.seam([(-170, 8), (-276, 10)], w=0.9); A.seam([(-276, 10), (-279, -84)], w=0.8, amount=0.6); A.screw(-262, 2, 4.2, hexa=False); A.text('SIXTH', -214, -2, 5.5, deep=0.9)
    A.rough([(-27, -62), (-31, -74), (-28, -86), (-36, -102), (-44, -124), (-50, -137), (-74, -138), (-66, -108), (-56, -70), (-54, -60)])
    A.rough([(140, -18), (290, -17), (290, -23), (140, -24)], cell=3, amount=0.7)
def smg(A):
    A.seam([(147, 11), (-158, 11)], w=0.6, amount=0.5); A.seam([(20, 11), (20, -29)], w=0.8); A.seam([(-100, 11), (-100, -28)], w=0.8); A.seam([(136, -21), (20, -25)], w=0.5, amount=0.4)
    for u, v in ((134, 3), (30, 3), (30, -21), (-28, 3), (-28, -20), (-90, 3), (-150, 2), (-150, -14)): A.screw(u, v, 2.3)
    A.text('SF-46K', 14, -2, 7.5, ink=0.8); A.text('CAL 4.6', 14, -11, 5.6, ink=0.5); A.text('SER. 2219', 14, -19.5, 5.2, ink=0.45)
    A.text('VANGUARD', -104, -4, 6, ink=0.4); A.rough([(-26, -36), (-32, -56), (-31, -74), (-90, -74), (-80, -34)]); A.rough([(118, -32), (66, -32), (64, -36), (118, -37)], cell=2.6, amount=0.7)
    for v in range(-40, 70, 20): A.seam([(-8, v), (10, v)], w=0.8, amount=0.35, part='mag')
    A.seam([(0, 74), (0, -66)], w=0.6, amount=0.3, part='mag'); A.text('40', -4, -58, 6, part='mag', ink=0.5)
def lmg(A):
    A.seam([(245, 12), (-128, 12)], w=0.8, amount=0.6); A.seam([(245, -48), (-118, -48)], w=0.8, amount=0.5); A.seam([(60, -52), (60, 26)], w=0.9); A.seam([(-60, -52), (-60, 12)], w=0.9, amount=0.6)
    for u in (236, 200, 120, 40, 0, -40, -90): A.screw(u, 20, 2.6, hexa=False); A.screw(u, -52, 2.6, hexa=False)
    A.text('SF-249', 50, -4, 11, ink=0.8); A.text('CAL 5.56 MM', 50, -16, 8, ink=0.5); A.text('SER. 0417', 50, -28, 7.2, ink=0.45); A.text('SAFE', -10, -41, 7, ink=0.9); A.text('FIRE', -46, -41, 7, ink=0.9)
    A.rough([(-32, -66), (-62, -66), (-76, -142), (-50, -142)], cell=3); A.seam([(-150, 12), (-400, 14)], w=1.0, amount=0.5); A.screw(-180, -20, 5, hexa=False); A.screw(-402, -90, 5, hexa=False); A.seam([(-240, -4), (-330, -2)], w=1, amount=0.3)
    A.text('100 CARTRIDGES', 48, -47, 9.5, ink=0.85, part='mag'); A.text('5.56 MM LINKED', 48, -71, 9.5, ink=0.85, part='mag'); A.text('LOT 6-061', 48, -94.5, 9, ink=0.7, part='mag'); A.text('VANGUARD ARMS WORKS', 34, 0, 7.5, ink=0.35, part='cover')
    for u in (-20, -95, -205): A.screw(u, 3, 2.6, hexa=False, part='cover')
def sniper(A):
    A.seam([(330, -38), (-90, -38)], w=1.2, amount=0.45); A.seam([(-212, 14), (-430, 18)], w=1.4); A.seam([(-212, 14), (-212, -26)], w=1.4); A.seam([(-300, -96), (-300, 18)], w=1.4); A.seam([(-230, -98), (-230, -40)], w=1.0, amount=0.5)
    for u in (300, 180, 60, -60): A.screw(u, -22, 4.5)
    for u, v in ((-90, -90), (-225, 0), (-225, -84), (-320, 4), (-320, -92), (-420, -40)): A.screw(u, v, 4)
    A.text('SF-338 ARCTIC', 165, 0, 11, ink=0.6); A.text('CAL .338', 30, 0, 9.5, ink=0.45); A.text('SIXTH FRONT', -330, -40, 9, ink=0.0, deep=1.0); A.text('F', -42, -54, 10, ink=0.9); A.text('S', -62, -54, 10, ink=0.9)
    A.rough([(-36, -96), (-72, -98), (-92, -142), (-56, -146)], cell=3.2); A.rough([(320, -45), (120, -45), (120, -58), (320, -58)], cell=3.4, amount=0.8); A.text('5 RDS', 18, 0, 10, part='mag', ink=0.5)
    for v in (-20, 18): A.seam([(-30, v), (32, v)], w=1.0, amount=0.4, part='mag')
def pistol(A):
    A.text('SF-17', 52, -6, 5.2, part='slide', ink=0.75); A.text('9X19', 20, -6, 3.6, part='slide', ink=0.5); A.text('VANGUARD ARMS WORKS', 52, -12.3, 3.3, part='slide', ink=0.4); A.seam([(100, -13.2), (-76, -13.2)], w=0.4, amount=0.5, part='slide'); A.seam([(60, 7), (-38, 7)], w=0.4, amount=0.35, part='slide')
    A.text('SER. 017 3350', 78, -15.5, 3.2, ink=0.45); A.seam([(84, -18), (10, -18)], w=0.5, amount=0.5)
    for u, v in ((4, -17), (-14, -15), (-70, -24), (26, -18)): A.screw(u, v, 1.5)
    A.rough([(-38, -42), (-73, -42), (-80, -82), (-48, -82)], cell=1.5, inset=0.8); A.rough([(42, -28), (38, -28), (38, -38), (43, -38)], cell=1.5, amount=0.7)
    for i, v in enumerate(range(15, 80, 13)): A.screw(-2, v, 1.3, hexa=False, part='mag'); A.text(str(17 - i * 3), -6, v - 1, 2.4, part='mag', ink=0.7)
def shotgun(A):
    A.seam([(118, 14), (-58, 14)], w=0.8, amount=0.5); A.seam([(118, -20), (-36, -20)], w=0.7, amount=0.4)
    for u, v in ((96, -4), (-20, -14), (-20, 4), (60, -24), (-50, 6)): A.screw(u, v, 2.8)
    A.text('SF-12 PUMP', 84, -2, 8.5, ink=0.7); A.text('12 GA 3 IN.', 84, -13, 6.5, ink=0.45); A.text('12 GA', 420, -3, 7, ink=0.35)
    A.rough([(-46, -62), (-78, -76), (-84, -120), (-56, -122)], cell=2.8); A.seam([(-150, 12), (-350, 12)], w=1.0, amount=0.5); A.seam([(-362, 14), (-366, -94)], w=1.0, amount=0.7); A.screw(-330, 8, 4, hexa=False); A.screw(-90, -20, 3.4)
    A.rough([(66, -16), (-62, -16), (-62, 14), (66, 14)], cell=2.6, amount=0.6, part='pump')
def rpg(A):
    for u in (244, 232, 66, -68, -326): A.screw(u, 22, 3.4, hexa=False); A.screw(u, -22, 3.4, hexa=False)
    for u in (200, 150, 110, -110, -180, -250, -300): A.seam([(u, 30), (u, -32)], w=0.6, amount=0.25)
    A.text('SF-7V', 470, -4, 16, ink=0.8); A.text('40 MM LAUNCHER', 395, -3, 11, ink=0.55); A.text('HEAT 85 MM', 690, -4, 15, ink=0.85); A.text('DANGER BACKBLAST', -345, -4, 12, ink=0.9); A.text('LOT 6-88', 655, -22, 10, ink=0.6)
    A.seam([(600, 40), (600, -40)], w=2, amount=0.7); A.seam([(662, 38), (662, -38)], w=2, amount=0.7); A.seam([(570, 38), (570, -38)], w=2); A.text('SAFE', 52, -16, 9, ink=0.9); A.text('FIRE', 8, -16, 9, ink=0.9); A.seam([(-12, -50), (-34, -118)], w=1, amount=0.3)
def stinger(A):
    A.text('GUIDED MISSILE', 740, 2, 13, ink=0.85); A.text('SF-92 VIPER', 526, 8, 15, ink=0.9); A.text('HEAT SEEKING', 526, -20, 12, ink=0.8); A.text('NO STEP', 320, -6, 12, ink=0.8); A.text('COOLANT UNIT', 220, -64, 11, ink=0.7); A.text('DANGER', -62, 0, 15, ink=0.9); A.text('BACKBLAST 60 FT', -214, 0, 15, ink=0.9)
    for u in (760, 556, 346, 110, -36, -192, -404, -590):
        for v in (24, -24): A.screw(u, v, 4, hexa=False)
    A.seam([(300, -46), (-60, -46)], w=1.4, amount=0.5); A.seam([(112, -72), (112, -120)], w=1.5, amount=0.4); A.rough([(-22, -76), (-44, -76), (-64, -142), (-36, -142)], cell=3.6); A.text('IFF', 84, 2, 12, ink=0.8)
    for u in (200, 150, 50, 0): A.screw(u, -60, 3.5)
def kornet(A):
    A.text('SF-133 LANCE', 560, 70, 16, ink=0.9); A.text('ANTI-TANK', 560, 48, 13, ink=0.85); A.text('LASER GUIDED', 560, 28, 13, ink=0.8); A.text('LOT 6-0133', 380, 20, 14, ink=0.8); A.text('27 KG', 380, 0, 14, ink=0.8); A.text('DANGER', -270, 60, 18, ink=0.9); A.text('BACKBLAST', -270, 40, 14, ink=0.9); A.text('NO STEP', -430, 30, 14, ink=0.8)
    A.text('THERMAL SIGHT', 124, 84, 14, ink=0.85); A.text('SF-TS6', 124, 46, 14, ink=0.7)
    for u, v in ((136, 116), (136, 10), (-54, 116), (-54, 10)): A.screw(u, v, 5)
    for u in (540, 400, 240, -240, -400, -536): A.screw(u, 96, 4.5, hexa=False); A.screw(u, -18, 4.5, hexa=False)
    A.seam([(120, 70), (-40, 70)], w=1.4, amount=0.5); A.seam([(120, 36), (-40, 36)], w=1.4, amount=0.5); A.rough([(-20, -50), (-42, -50), (-58, -132), (-34, -132)], cell=4); A.seam([(560, 30), (-540, 30)], w=0.8, amount=0.15)
GUNS = {'ar': ar, 'smg': smg, 'lmg': lmg, 'sniper': sniper, 'pistol': pistol, 'shotgun': shotgun, 'rpg': rpg, 'stinger': stinger, 'kornet': kornet}

if __name__ == '__main__':
    who = sys.argv[1]; A = Gun(who, sys.argv[2]); GUNS[who](A)
    hands = np.exp(-((A.P[..., 2] - 0.05) / 0.16) ** 2); A.scratches(0.3 + hands + 1.0 * (A.far < 0.004), 260, (0.004, 0.04), 0.6, seed=9, flat=0.7); A.finish(int(sys.argv[3]) if len(sys.argv) > 3 else 74)
