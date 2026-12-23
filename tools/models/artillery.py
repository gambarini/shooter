# ARTILLERY BOSS (item 104) — a siege platform: twice as wide as it is tall, low, square
# shouldered, with a turret and two mortar tubes splayed off it. It is what its own minis
# (siege_mini.py) are shrunk from, and the opposite of the melee boss's tall idol (boss.py):
# item 45's rule is that the two read apart from across the arena.
#
# The turret's sight is the crit core and sits where the crit volume has always been, 1.5 m
# up. The tubes sink into the turret and the side skirts dig in on the windup, then the
# tubes kick on the volley: it lobs, so nothing on it ever aims at the player.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('artillery')
hullo = mirror([(0, -2.1, 1.0), (1.7, -2.1, 1.0), (2.5, -2.0, 0.7), (2.9, -2.2, -0.55), (2.45, -2.3, -1.15), (0, -2.3, -1.15)])
body = mesh('body', [prism(hullo, 4.2)], HULL, root)
back = [(x, y + 4.2, z) for x, y, z in hullo]
# Drawn on the bow: a waterline and a row of chevrons pointing up at the turret.
marks = [((-2.62, -2.2, 0.32), (2.62, -2.2, 0.32))]
for x in (-1.3, 0, 1.3):
    marks += [((x - 0.5, -2.32, -0.72), (x, -2.32, -0.2)), ((x, -2.32, -0.2), (x + 0.5, -2.32, -0.72))]
mesh('edges', [tubes(loop(hullo) + loop(back) + marks, 0.07)], GLOW, body)

TURRET = (0, 0, 1.0)
cap = mirror([(0, -1.5, 2.3), (0.85, -1.5, 2.3), (1.45, -1.6, 1.8), (1.6, -1.7, 1.05), (0, -1.7, 1.05)])
turret = mesh('turret', [prism(cap, 2.9)], HULL, body, TURRET)
mesh('turret_edges', [tubes(loop(cap), 0.06)], GLOW, turret, TURRET)
SIGHT = (0, -1.75, 1.55)
lens = mirror([(0, -1.78, 1.82), (0.5, -1.78, 1.82), (0.78, -1.78, 1.55), (0.5, -1.78, 1.28), (0, -1.78, 1.28)])
core = mesh('core', [shell(lens, (0, -1.92, 1.55), (0, -1.6, 1.55))], CORE, turret, SIGHT)


def side(name, s, outline, hinge, parent, y, depth, r, extra=()):
    o = [(s * x, y, z) for x, z in outline]
    h = (s * hinge[0], 0, hinge[1])
    p = mesh(name, [prism(o, depth)], HULL, parent, h)
    mesh(name + '_edges', [tubes(loop(o) + [((s * a, y - 0.05, b), (s * c, y - 0.05, d)) for a, b, c, d in extra], r)], GLOW, p, h)
    return p


# A tube with a fatter muzzle, leaning out; the line across it is the muzzle's collar.
TUBE = [(0.95, 1.95), (1.5, 1.7), (2.0, 2.72), (2.18, 2.66), (2.34, 2.94), (1.58, 3.34), (1.42, 3.0), (1.5, 2.94)]
SKIRT = [(2.62, 0.62), (3.12, 0.3), (3.6, -0.85), (3.42, -1.5), (2.7, -1.5), (3.05, -0.6)]
tubes_ = [side(f'tube_{n}', s, TUBE, (1.2, 1.8), turret, -0.9, 0.8, 0.06, [(1.5, 2.94, 2.0, 2.72)]) for n, s in (('right', 1), ('left', -1))]
skirts = [side(f'skirt_{n}', s, SKIRT, (2.7, 0.5), body, -1.7, 3.0, 0.06) for n, s in (('right', 1), ('left', -1))]
fits(3.85)   # the hit hull's own lower rim is 3.8 m out at its corners; the tubes never took hits
TL, SL, TU = [tuple(o.location) for o in tubes_], [tuple(o.location) for o in skirts], tuple(turret.location)
AXIS = (0.44, 0.9)   # the way a tube points, x and z


def pose(*frames):
    """(frame, {sink: metres each tube is drawn into the turret; tube, skirt: degrees out;
    turret: metres up; tilt, roll: degrees of turret and hull; low: metres the hull drops;
    sight: height; size; fly: metres the side parts leave by; skew: extra degrees on the left})"""
    d = [(f, dict({'sink': 0, 'tube': 0, 'skirt': 0, 'turret': 0, 'tilt': 0, 'roll': 0, 'low': 0, 'sight': 1, 'size': 1, 'fly': 0, 'skew': 0}, **k)) for f, k in frames]
    out = {body: [(f, {'rotation_euler': (0, R(k['roll']), 0), 'location': (0, 0, -k['low']), 'scale': (k['size'],) * 3}) for f, k in d],
           turret: [(f, {'rotation_euler': (0, R(k['tilt']), 0), 'location': (TU[0], TU[1], TU[2] + k['turret'])}) for f, k in d],
           core: [(f, {'scale': (1, 1, k['sight'])}) for f, k in d]}
    for i, s in enumerate((1, -1)):
        lag = lambda k: k['skew'] if s < 0 else 0
        # `s` swings a tube outward (its mass is above the hinge), `-s` a skirt (below it).
        out[tubes_[i]] = [(f, {'rotation_euler': (0, R(s * (k['tube'] + lag(k))), 0),
                               'location': (TL[i][0] + s * AXIS[0] * (k['fly'] - k['sink']), TL[i][1], TL[i][2] + AXIS[1] * (k['fly'] - k['sink']))}) for f, k in d]
        out[skirts[i]] = [(f, {'rotation_euler': (0, R(-s * (k['skirt'] + lag(k) * 0.4)), 0),
                               'location': (SL[i][0] + s * k['fly'], SL[i][1], SL[i][2])}) for f, k in d]
    return out


# idle — 2.4 s: the tubes hunt, one after the other, and the skirts breathe.
clip('idle', 72, pose((0, {}), (18, {'tube': 3, 'skirt': 3, 'tilt': 1.5}), (36, {'sink': 0.06}), (54, {'tube': 3, 'skirt': 3, 'tilt': -1.5}), (72, {})))
# intro — 0.5 s: packed for transport, then it deploys.
clip('intro', 15, pose((0, {'sink': 1.0, 'tube': -20, 'skirt': -12, 'turret': -0.9, 'sight': 0.05, 'size': 0.4}),
                       (8, {'sink': 0.7, 'skirt': 26, 'turret': 0.15, 'sight': 0.3, 'size': 1.06}), (12, {'sink': -0.15, 'tube': 8, 'skirt': 8, 'sight': 1.4}), (15, {})))
# windup — the last 0.6 s of the reload: it digs in and draws the tubes down.
clip('windup', 18, pose((0, {}), (6, {'skirt': 16, 'low': 0.12, 'sink': 0.2}), (14, {'skirt': 24, 'low': 0.22, 'sink': 0.72, 'tube': -7, 'sight': 1.45}),
                        (18, {'skirt': 24, 'low': 0.22, 'sink': 0.8, 'tube': -8, 'sight': 1.6})))
# attack — the volley's 0.35 s: the tubes shoot out past their rest and drop back.
clip('attack', 10, pose((0, {'skirt': 24, 'low': 0.34, 'sink': 0.8, 'tube': -8, 'sight': 1.7}), (2, {'skirt': 28, 'low': 0.4, 'sink': -0.45, 'tube': 9, 'sight': 1.7}),
                        (5, {'skirt': 12, 'low': 0.15, 'sink': 0.2, 'tube': 2, 'sight': 1.3}), (10, {})))
# stagger — the 1 s phase change, wrecked from its first frame: down on one side, tubes
# hanging. It hauls itself level and overdeploys at the end, which is the enrage.
clip('stagger', 30, pose((0, {'roll': 7, 'low': 0.45, 'tilt': 10, 'tube': 48, 'skew': 26, 'skirt': 30, 'sight': 0.25}),
                         (6, {'roll': 5, 'low': 0.55, 'tilt': -6, 'tube': 58, 'skew': 22, 'skirt': 34, 'sight': 0.2}),
                         (12, {'roll': 7, 'low': 0.5, 'tilt': 7, 'tube': 52, 'skew': 26, 'skirt': 32, 'sight': 0.2}),
                         (20, {'roll': 2, 'low': 0.4, 'tilt': -3, 'tube': 24, 'skew': 8, 'skirt': 20, 'sight': 0.15}),
                         (25, {'sink': -0.4, 'tube': 14, 'skirt': 30, 'turret': 0.2, 'sight': 1.8, 'size': 1.08}), (30, {})))
# death — 0.9 s, the kill's slow-motion: the turret blows off its ring and the hull sinks.
clip('death', 27, pose((0, {'sight': 1.8, 'skirt': 10}), (5, {'turret': 0.5, 'tilt': 8, 'tube': 20, 'skirt': 40, 'fly': 0.3, 'sight': 1.2, 'size': 1.05}),
                       (16, {'turret': 1.7, 'tilt': 34, 'tube': 80, 'skirt': 80, 'fly': 1.3, 'roll': -8, 'low': 0.7, 'sight': 0.08, 'size': 0.8}),
                       (27, {'turret': 2.2, 'tilt': 70, 'tube': 130, 'skirt': 110, 'fly': 2.6, 'roll': -14, 'low': 1.5, 'sight': 0.02, 'size': 0.05})))
export()
