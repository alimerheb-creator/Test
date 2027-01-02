# The campaign's planes of the two world wars and the Cold War, drawn with kit.py like fleet.py's. Their markings are
# painted on their skins (paint.py's mark).
import math, numpy as np
from kit import hull, net, rot
import paint as P
from paint import two, rgb, mark, where
from fleet import plane, soft, pylon, FLEET

WINGT, WINGB, FIN, SIDE = ('wingT', 'wingtip'), ('wingB',), ('finT', 'finB', 'fintip'), ('fus', 'cab')
def paintjob(name, base, paint, **o):
    """the same plane in other colours: only its picture is made"""
    FLEET[name] = dict(FLEET[base], base=base, paint=dict(FLEET[base]['paint'], **paint), **o)
def stubs(k, x, y, z, n=6, dz=.21, drop=0.0, r=.036, l=.13, back=.11):
    for i in range(n): k.tube([(x - .05, y - drop * i, z + i * dz), (x + .03, y - drop * i, z + i * dz + .03), (x + .03 + l * .35, y - .02 - drop * i, z + i * dz + back)], r, 6, paint='burnt', name='exh')
def rudder(z0, lean, col): return where(FIN, lambda x, y, z, a, b, c: z > z0 + lean * y, col)
def nose(z1, col, names=SIDE + ('nac',)): return where(names, lambda x, y, z, a, b, c: z < z1, col)
def ring(z0, z1, col, names=SIDE): return where(names, lambda x, y, z, a, b, c: (z > z0) & (z < z1), col)
PROPP = dict(panels=dict(all=(1.15, .7), fus=(1.0, .62)), seam=.008, line=.3, deep=.28, chips=.8, wear=1.1)

# ---- P-51D Mustang
@plane('p51d', cuts=[-.9, 2.2], dz=.5, glass=(0.3, 0.34, 0.36), data=dict(glassA=.26, nozzles=[], lights=[[5.62, .06, -.5], [0, 1.0, 5.15]]),
    paint=dict(PROPP, camo=lambda p, n: (np.ones((len(p), 3)) * rgb(0xb3b7bb), .33), metal=.72, chips=0, wear=.85, line=.36, frame=0x9a9ea2, soot=[((.55, .2, -2.0), (.25, .3, 2.2), .75, 0x2a2624)],
        over=[nose(-3.58, 0xa3221b), where(('fus', 'cab'), lambda x, y, z, a, b, c: (np.abs(x) < .2) & (b > .55) & (z > -3.58) & (z < -1.1), 0x3f4228, .85, 0), rudder(4.18, .26, 0xa3221b), mark('side', (2.35, .13), .62, P.starbar, SIDE, .0), mark('top', (3.75, -.35), .95, P.starbar, WINGT, 0), mark('bot', (3.75, -.35), .95, P.starbar, WINGB, 0)]))
def p51d(k):
    k.old = dict(mask=True); F = hull([(-4.42, .33, .385, -.285, None), (-4.15, .395, .46, -.38, None), (-3.5, .455, .535, -.49, .04, 2.3, 2.3), (-2.6, .485, .61, -.55, .06, 2.4, 2.4), (-1.7, .49, .665, -.57, .08, 2.4, 2.5), (-1.0, .49, .7, -.56, .1, 2.3, 2.5), (-.2, .48, .7, -.54, .1, 2.3, 2.5), (.7, .455, .66, -.5, .1, 2.2, 2.4), (1.8, .385, .58, -.41, .12, 2.1, 2.2), (3.0, .285, .52, -.25, .16), (4.1, .175, .47, -.05, .22), (4.9, .09, .42, .13, .28), (5.25, .035, .36, .22, .29)])
    op = [(-1.3, .07), (-1.02, .2), (-.5, .265), (.2, .265), (.8, .19), (1.32, .06)]; k.skin(F, 20, z1=-.75 + 2.2, name='cab', open=op, k=1.3); k.skin(F, 20, z0=1.45)
    k.canopy(F, op, [(-1.3, .69), (-1.0, .93), (-.68, 1.11), (-.1, 1.18), (.5, 1.09), (1.32, .68)], arches=(-.68,), seats=[(-.2, .98)], e=2.3, frame=.045, hud=False, bulge=.06)
    S = hull([(-.5, .27, -.6, -.87, None, 2.6, 2.6), (-.2, .32, -.52, -.99, None, 2.6, 2.4), (.8, .345, -.42, -1.05, None, 2.5, 2.3), (1.8, .31, -.34, -.94, None, 2.4, 2.2), (2.7, .2, -.24, -.68, None), (3.2, .09, -.2, -.4, None)], True).rake(-.5, .5, ky=.35, y0=-.75); k.skin(S, 20, name='scoop'); k.inlet(S, -.5, .5, .025, seg=20, paint='dark', fan='fins')
    C = hull([(-4.3, .13, -.25, -.43, None, 2.4, 2.4), (-3.7, .19, -.3, -.56, None, 2.5, 2.4), (-2.9, .12, -.44, -.6, None)], True); k.skin(C, 14, name='chin'); k.inlet(C, -4.3, .3, .02, seg=14, paint='dark', fan='black')
    k.wing([(.2, -.47, -2.35, 3.25, .14), (.5, -.44, -2.1, 3.0, .15), (1.05, -.4, -1.76, 2.56, .15), (5.3, .03, -1.0, 1.32, .11), (5.62, .06, -.86, 1.08, .09)], 'wing', cs=[('flap', .14, .55, .78), ('ail', .56, .96, .8)], n=7, prof=(.56, .95))
    k.wing([(.08, .33, 3.52, 1.5, .1), (2.28, .36, 4.1, .88, .09), (2.45, .365, 4.24, .6, .08)], 'stab', cs=[('elev', .08, .97, .66)], n=3); k.wing([(0, .42, 2.0, 3.2, .02), (0, .74, 3.34, 1.9, .06), (0, 1.5, 4.02, 1.2, .08), (0, 1.76, 4.24, .8, .07)], 'fin', cs=[('rud', .3, .98, .66)], n=4)
    stubs(k, .47, .2, -3.52, 6, .215); k.box((.49, .2, -2.95), (.05, .12, 1.45), paint='steel', b=.015, name='exh')
    for x in (2.0, 2.25, 2.5): k.gun((x, -.28 + (x - 2) * .1, -1.5 + (x - 2) * .18), .34, r=.02, jacket=.7)
    k.tube([(3.6, -.13, -.9), (3.6, -.25, -.95), (3.6, -.27, -1.35)], .012, 5, paint='steel'); k.blade((0, .66, 1.5), .5, .09, .1, .2, one=True)
    k.prop('a', [(0, .05, -4.52)], 1.68, 4, 1, .15, hub=(.335, .66), spin='red', back=.1)

# ---- Messerschmitt Bf 109G and E
def b109(k, g):
    k.old = dict(mask=True); F = hull([(-4.2, .29, .3, -.27, None), (-3.9, .355, .385, -.36, None), (-3.2, .42, .5, -.46, .03, 2.1, 2.2), (-2.3, .445, .58, -.5, .05, 2.2, 2.3), (-1.3, .44, .62, -.52, .06, 2.3, 2.4), (-.5, .43, .64, -.5, .06, 2.3, 2.4), (.3, .41, .67, -.46, .06, 2.3, 2.4), (1.3, .355, .59, -.37, .08, 2.2, 2.2), (2.6, .245, .5, -.19, .14), (3.9, .125, .43, .04, .23), (4.75, .03, .34, .17, .26)])
    op = [(-1.22, .06), (-1.0, .17), (-.55, .235), (0, .235), (.35, .16), (.62, .05)]; k.skin(F, 20, z1=.9, name='cab', open=op, k=1.3); k.skin(F, 20, z0=.9)
    k.canopy(F, op, [(-1.22, .63), (-.84, .87), (-.45, .975), (.1, .96), (.62, .7)], arches=(-.84, -.2, .3) if g else (-.84, -.5, .0, .33), seats=[(-.45, .82)], e=3.2, frame=.04 if g else .055, hud=False, bulge=0)
    O = hull([(-3.25, .17, -.36, -.56, None, 2.6, 2.6), (-2.9, .21, -.38, -.63, None, 2.6, 2.5), (-2.2, .17, -.42, -.6, None, 2.5, 2.4), (-1.8, .06, -.46, -.54, None)], True); k.skin(O, 16, name='chin'); k.inlet(O, -3.25, .3, .02, seg=16, paint='dark', fan='fins')
    T = [(.2, -.44, -1.5, 2.2, .14), (.7, -.4, -1.42, 2.06, .14), (4.5, -.14, -.86, 1.2, .11)]; k.wing(T + ([(4.8, -.12, -.76, .95, .1), (4.93, -.11, -.62, .6, .08)] if g else [(4.85, -.115, -.8, 1.06, .09)]), 'wing', cs=[('flap', .14, .6, .76), ('ail', .62, .95, .78), ('lef', .58, .94, .13, 'le')], n=7, prof=(.55, .93))
    k.wing([(.07, .48, 3.36, 1.15, .1), (1.5, .5, 3.74, .78, .09), (1.63, .505, 3.9, .5, .08)], 'stab', cs=[('elev', .08, .95, .62)], n=3); k.wing([(0, .36, 2.8, 1.9, .03), (0, .55, 3.3, 1.45, .07), (0, 1.15, 3.66, 1.12, .08), (0, 1.38, 3.84, .84, .08), (0, 1.47, 4.06, .46, .06)], 'fin', cs=[('rud', .25, .95, .6)], n=4)
    R = hull([(-1.15, .3, -.36, -.56, None, 4, 4, 1.6), (-.7, .33, -.34, -.62, None, 4, 4, 1.6), (0, .31, -.32, -.54, None, 4, 4, 1.6), (.35, .28, -.36, -.42, None, 4, 4, 1.6)], True); k.skin(R, 16, name='rad'); k.inlet(R, -1.15, .3, .02, seg=16, paint='dark', fan='fins')
    stubs(k, .425, .13, -3.35, 6, .2, r=.033); k.box((.435, .2, -2.85), (.04, .03, 1.3), paint='steel', b=.01, name='exh'); k.turn((-.5, .22, -2.55), [(-.34, .1), (-.36, .125), (-.1, .135), (.35, .1), (.55, 0)], 14, paint='skin', name='chin', one=True); k.turn((-.5, .22, -2.89), [(.02, 0), (0, .1)], 12, paint='black', one=True)
    if g: k.ball((.27, .5, -1.85), (.15, .13, .4), 14, 8, paint='skin', name='chin')
    for y in (.1,): k.tube([(.12, .44, -3.4), (.12, .44, -3.75)], .024, 6, paint='dark')
    if not g: k.gun((2.55, -.25, -1.1), .3, r=.028, jacket=.8); k.tube([(.1, .2, 3.9), (.9, .46, 3.85)], .022, 6, paint='skin', name='strut')
    k.blade((0, .66, .75), .42, .1, .1, .2, one=True); k.tube([(0, 1.05, .82), (0, 1.38, 3.86)], .006, 3, paint='wire', one=True); k.tube([(-3.2, -.25, -.9), (-3.2, -.28, -1.3)], .012, 5, paint='steel', one=True)
    k.tube([(0, -.02, 4.1), (0, -.3, 4.3)], .03, 6, paint='steel', one=True); k.turn((0, -.34, 4.34), [(-.04, .06), (-.03, .11), (.03, .11), (.04, .06)], 12, paint='rubber', axis='x', one=True)
    k.prop('a', [(0, .02, -4.28)], 1.5, 3, 1, .17 if g else .15, hub=(.295, .6), spin='black', back=.1)
LUFT = dict(PROPP, chips=.6)
def mottle(top, t2, side, f=.55, seed=3):
    """splinter-edged greys on top, the sides pale and mottled"""
    a = two(top, side, blotch=t2, f=.3, cut=.5, seed=seed, edge=.45, soft=.12, hard=.015)
    def c(p, n):
        b, r = a(p, n); w = (P.step(.56, .66, P.noise(p, 2.6, seed + 40, 2)) * P.step(-.25, .1, n[:, 1]) * P.step(-.15, .1, p[:, 1]) * (np.abs(n[:, 0]) > .35) * .55)[:, None]; return b * (1 - w) + rgb(t2) * w, r
    return c
@plane('bf109g', cuts=[-.9, 1.9], dz=.5, glass=(0.3, 0.34, 0.36), data=dict(glassA=.26, nozzles=[], lights=[[4.93, -.11, -.4], [0, .9, 4.6]]),
    paint=dict(LUFT, camo=mottle(0x6b7176, 0x4c5157, 0xa3b0ba), frame=0x53585e, soot=[((.5, .12, -1.7), (.25, .3, 2.0), .7, 0x26221f)],
        over=[nose(-3.05, 0xc9a42a), ring(2.95, 3.3, 0xd6d6d0), mark('side', (2.15, .12), .42, P.balken, SIDE), mark('top', (3.35, -.6), .46, P.balkenout, WINGT), mark('bot', (3.35, -.6), .46, P.balken, WINGB)]))
def bf109g(k): b109(k, True)
@plane('bf109e', cuts=[-.9, 1.9], dz=.5, glass=(0.3, 0.34, 0.36), data=dict(glassA=.26, nozzles=[], lights=[[4.9, -.11, -.4], [0, .9, 4.6]]),
    paint=dict(LUFT, camo=two(0x4d5743, 0x9fb3bd, blotch=0x6c7566, f=.3, cut=.5, seed=6, edge=.5, soft=.08, hard=.01), frame=0x454f3d, soot=[((.5, .12, -1.7), (.25, .3, 2.0), .7, 0x26221f)],
        over=[nose(-2.95, 0xc9a42a), rudder(3.98, .12, 0xc9a42a), mark('side', (2.15, .12), .44, P.balken, SIDE), mark('top', (3.35, -.6), .46, P.balken, WINGT), mark('bot', (3.35, -.6), .5, P.balken, WINGB)]))
def bf109e(k): b109(k, False)

# ---- Focke-Wulf Fw 190A-8
@plane('fw190a', cuts=[-.9, 1.9], dz=.5, glass=(0.3, 0.34, 0.36), data=dict(glassA=.26, nozzles=[], lights=[[5.2, -.1, -.4], [0, .95, 4.45]]),
    paint=dict(LUFT, camo=mottle(0x666c72, 0x484d54, 0xa3b0ba, seed=11), frame=0x4d5258, soot=[((.62, -.05, -1.5), (.3, .55, 2.2), .75, 0x26221f)],
        over=[ring(2.15, 2.6, 0x9e231c), mark('side', (1.4, .14), .44, P.balken, SIDE), mark('top', (3.6, -.6), .48, P.balkenout, WINGT), mark('bot', (3.6, -.6), .48, P.balken, WINGB), where(('cab',), lambda x, y, z, a, b, c: (z < -3.05) & (y < -.25), 0xc9a42a)]))
def fw190a(k):
    k.old = dict(mask=True); F = hull([(-4.02, .5, .5, -.5, None), (-3.9, .57, .57, -.57, None), (-3.6, .635, .64, -.64, None), (-3.0, .655, .665, -.655, None), (-2.2, .62, .68, -.63, None, 2, 2.1), (-1.3, .55, .7, -.58, .06, 2, 2.3), (-.4, .5, .72, -.53, .08, 2.1, 2.4), (.6, .44, .7, -.46, .1, 2.1, 2.3), (1.8, .345, .6, -.33, .13, 2.1, 2.2), (3.1, .22, .51, -.13, .2), (4.0, .125, .46, .04, .26), (4.45, .05, .4, .17, .29)])
    op = [(-1.05, .07), (-.8, .19), (-.35, .26), (.3, .25), (.9, .17), (1.35, .05)]; k.skin(F, 24, z1=1.5, name='cab', open=op, k=1.3); k.skin(F, 24, z0=1.5); k.inlet(F, -4.02, .5, .05, end=(0, 0, .5), seg=24, paint='dark', fan='black', one=True)
    for i in range(12): a = i / 12 * 2 * math.pi; k.box((math.cos(a) * .31, math.sin(a) * .31, -3.82), (.34, .085, .012), paint='steel', r=(0, 0, math.degrees(a)), name='fan', one=True)
    k.radial(0, 0, -3.6, .5, 9); k.canopy(F, op, [(-1.05, .7), (-.72, .96), (-.4, 1.08), (.05, 1.1), (.6, 1.0), (1.35, .69)], arches=(-.72,), seats=[(-.2, .92)], e=2.4, frame=.05, hud=False, bulge=.05)
    for i in range(7): k.tube([(.5, .12 - i * .1, -2.35 + abs(i - 2) * .02), (.63 - max(0, i - 3) * .03, .1 - i * .1, -2.1 + abs(i - 2) * .02)], .04, 6, paint='burnt', name='exh')
    k.wing([(.2, -.46, -1.72, 2.5, .15), (.7, -.42, -1.55, 2.3, .15), (4.75, -.13, -.88, 1.3, .11), (5.08, -.11, -.76, 1.0, .1), (5.24, -.1, -.58, .6, .08)], 'wing', cs=[('flap', .1, .58, .79), ('ail', .6, .95, .79)], n=7, prof=(.55, .93))
    k.wing([(.07, .45, 3.24, 1.25, .1), (1.62, .47, 3.72, .8, .09), (1.77, .475, 3.9, .5, .08)], 'stab', cs=[('elev', .08, .95, .64)], n=3); k.wing([(0, .38, 2.6, 1.95, .03), (0, .62, 3.16, 1.45, .07), (0, 1.3, 3.62, 1.05, .08), (0, 1.47, 3.8, .78, .07)], 'fin', cs=[('rud', .2, .97, .62)], n=4)
    for x, l in ((.95, .42), (2.15, .62)): k.gun((x, -.36 + (x - .95) * .07, -1.42 + (x - .95) * .1), l, r=.026, jacket=.5)
    k.tube([(.13, .62, -2.9), (.13, .645, -3.25)], .022, 6, paint='dark'); k.ball((.16, .6, -2.2), (.13, .12, .5), 12, 7, paint='skin', name='cab'); k.tube([(-4.3, -.14, -.9), (-4.3, -.14, -1.35)], .012, 5, paint='steel', one=True)
    k.tube([(0, -.02, 3.9), (0, -.32, 4.05)], .03, 6, paint='steel', one=True); k.turn((0, -.36, 4.1), [(-.05, .07), (-.035, .14), (.035, .14), (.05, .07)], 12, paint='rubber', axis='x', one=True); k.tube([(0, 1.02, 1.0), (0, 1.47, 3.85)], .006, 3, paint='wire', one=True)
    k.prop('a', [(0, 0, -4.14)], 1.65, 3, -1, .17, hub=(.27, .55), spin='black', back=.1)

# ---- Supermarine Spitfire Mk I
RAF = P.rings((.98, 0xc9a42a), (.79, 0x22315c), (.5, 0xd9d8cf), (.25, 0x9a2420)); RAFB = P.rings((.98, 0x22315c), (.4, 0x9a2420)); RAFU = P.rings((.98, 0x22315c), (.66, 0xd9d8cf), (.33, 0x9a2420)); FLASH = P.stripes(0x9a2420, 0xd9d8cf, 0x22315c)
@plane('spitfire', cuts=[-.9, 2.0], dz=.5, glass=(0.3, 0.34, 0.36), data=dict(glassA=.26, nozzles=[], lights=[[5.5, .08, -.3], [0, .6, 4.85]]),
    paint=dict(PROPP, camo=two(0x685a3b, 0xaeb79c, blotch=0x3d4a30, f=.42, cut=.5, seed=14, edge=-.1, soft=.04, hard=.012), frame=0x4e4f33, soot=[((.5, .14, -1.8), (.22, .28, 2.0), .65, 0x2a2624), ((3.0, -.1, -1.2), (.9, .3, .5), .35, 0x2a2624)],
        over=[mark('side', (2.1, .14), .37, RAF, SIDE), mark('side', (3.95, .78), .3, FLASH, FIN), mark('top', (3.7, -.4), .58, RAFB, WINGT), mark('bot', (3.7, -.45), .52, RAFU, WINGB), ring(3.0, 3.22, 0xaeb79c)]))
def spitfire(k):
    k.old = dict(mask=True); F = hull([(-4.3, .29, .315, -.265, None), (-4.0, .355, .39, -.36, None), (-3.3, .42, .47, -.47, .0, 2.2, 2.2), (-2.4, .445, .55, -.53, .02, 2.3, 2.2), (-1.5, .45, .62, -.55, .04, 2.3, 2.1), (-.6, .44, .66, -.54, .06, 2.2, 2.0), (.3, .42, .7, -.49, .08, 2.1, 2.0), (1.3, .35, .6, -.39, .1, 2, 2), (2.6, .24, .49, -.2, .15), (3.8, .135, .41, .01, .22), (4.55, .07, .36, .14, .26), (4.92, .025, .31, .2, .26)])
    op = [(-1.15, .06), (-.9, .18), (-.45, .245), (.1, .24), (.5, .15), (.78, .05)]; k.skin(F, 20, z1=1.1, name='cab', open=op, k=1.3); k.skin(F, 20, z0=1.1)
    k.canopy(F, op, [(-1.15, .65), (-.8, .9), (-.45, 1.04), (-.05, 1.05), (.35, .93), (.78, .68)], arches=(-.78, .2), seats=[(-.25, .86)], e=2.3, frame=.045, hud=False, bulge=.07)
    k.wing(soft([(.2, -.5, -1.72, 2.62, .14), (1.0, -.42, -1.6, 2.5, .14), (2.4, -.25, -1.42, 2.28, .13), (3.6, -.12, -1.16, 1.88, .11), (4.6, 0, -.82, 1.28, .09), (5.2, .06, -.52, .74, .08), (5.56, .08, -.18, .18, .07)], 14), 'wing', cs=[('flap', .1, .5, .8), ('ail', .53, .9, .8)], n=0, prof=(.54, .93))
    k.wing(soft([(.05, .33, 3.5, 1.35, .1), (.8, .335, 3.62, 1.18, .09), (1.35, .34, 3.84, .84, .08), (1.68, .345, 4.2, .28, .07)], 8), 'stab', cs=[('elev', .08, .88, .62)], n=0); k.wing(soft([(0, .34, 3.1, 1.75, .03), (0, .5, 3.4, 1.52, .07), (0, .95, 3.68, 1.24, .08), (0, 1.3, 3.96, .82, .07), (0, 1.5, 4.3, .28, .05)], 9), 'fin', cs=[('rud', .2, .9, .58)], n=0)
    R = hull([(-.95, .22, -.46, -.66, None, 4, 4, 1.62), (-.6, .25, -.42, -.74, None, 4, 4, 1.62), (.1, .24, -.38, -.68, None, 4, 4, 1.62), (.5, .2, -.38, -.5, None, 4, 4, 1.62)], True); k.skin(R, 14, name='rad', one=False); k.inlet(R, -.95, .3, .02, seg=14, paint='dark', fan='fins')
    for i in range(3): k.tube([(.4, .14, -3.3 + i * .42), (.5, .13, -3.18 + i * .42), (.52, .1, -2.98 + i * .42)], .045, 7, paint='burnt', name='exh')
    for x in (2.05, 2.4, 3.2, 3.55): k.tube([(x, -.3 + (x - 2) * .1, -1.38 + (x - 2) * .14), (x, -.3 + (x - 2) * .1, -1.5 + (x - 2) * .2)], .024, 6, paint='dark')
    k.blade((0, .68, .85), .55, .12, .05, .15, one=True); k.tube([(4.7, -.05, -.6), (4.7, -.15, -.6), (4.7, -.16, -.95)], .01, 5, paint='steel'); k.ball((0, 1.02, -.7), (.03, .05, .02), 8, 5, paint='dark', one=True)
    k.tube([(0, .04, 4.0), (0, -.2, 4.2)], .025, 6, paint='steel', one=True); k.turn((0, -.24, 4.24), [(-.04, .06), (-.03, .11), (.03, .11), (.04, .06)], 12, paint='rubber', axis='x', one=True)
    k.prop('a', [(0, .025, -4.36)], 1.6, 3, 1, .13, hub=(.29, .58), spin='black', back=.1)
