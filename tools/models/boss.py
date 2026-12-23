# MELEE BOSS (item 104) — a horned idol with one eye: tall, spiked, and all blades, against
# the ARTILLERY's wide low platform (artillery.py). The eye is the crit core and sits dead
# centre, where the crit volume has always been. Two scythe mandibles hang closed under it;
# they swing wide on the volley's windup and snap shut as it fires, so the tell is the
# silhouette changing shape and not only a glow.
#
# Rigid parts, though a boss may be skinned: every piece is a hard plate, so bones would
# bend nothing. A boss is alone on screen, so it can afford more meshes than a grunt.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('boss')
crown = mirror([(0, -0.9, 2.95), (0.3, -0.9, 1.75), (0.8, -0.9, 2.5), (0.98, -0.9, 1.45), (1.45, -0.8, 1.05),
                (1.3, -0.8, 0.2), (1.05, -0.8, -0.75), (0.5, -0.9, -1.5), (0, -0.95, -2.0)])
body = mesh('body', [shell(crown, (0, -1.35, 0), (0, 1.3, 0.2))], HULL, root)
# Drawn on the plate: a heavy brow over the eye, and gill slits down the cheeks.
brow = [((s * 1.12, -1.12, 0.95), (0, -1.5, 0.42)) for s in (1, -1)]
gills = [((s * a, -1.25, z), (s * b, -1.3, z - 0.32)) for s in (1, -1) for a, b, z in ((0.72, 0.36, -0.72), (0.52, 0.24, -1.08))]
mesh('edges', [tubes(loop(crown) + brow + gills, 0.07)], GLOW, body)

EYE = (0, -1.4, 0)
lid = mirror([(0, -1.42, 0.22), (0.86, -1.3, 0.64), (0.62, -1.3, -0.12), (0, -1.42, -0.55)])
core = mesh('core', [shell(lid, (0, -1.56, 0), (0, -1.3, 0))], CORE, body, EYE)
slit = [(0, -1.7, 0.2), (0.13, -1.66, -0.12), (0, -1.7, -0.5), (-0.13, -1.66, -0.12)]
pupil = mesh('pupil', [prism(slit, 0.1)], HULL, core, EYE)


def side(name, s, outline, hinge, y, depth, r):
    o = [(s * x, y, z) for x, z in outline]
    h = (s * hinge[0], 0, hinge[1])
    p = mesh(name, [prism(o, depth)], HULL, body, h)
    mesh(name + '_edges', [tubes(loop(o), r)], GLOW, p, h)
    return p


HORN = [(1.3, 0.72), (2.05, 0.7), (2.6, 1.42), (1.95, 1.22), (1.32, 1.28)]
SCYTHE = [(1.2, 0.4), (2.1, 0.35), (2.62, -0.6), (2.3, -1.65), (1.3, -2.55), (0.3, -2.92),
          (1.15, -1.95), (1.62, -1.05), (1.5, -0.4), (1.2, -0.2)]
horns = [side(f'horn_{n}', s, HORN, (1.3, 1.0), -0.5, 0.5, 0.06) for n, s in (('right', 1), ('left', -1))]
jaws = [side(f'jaw_{n}', s, SCYTHE, (1.4, 0.1), -0.75, 0.45, 0.07) for n, s in (('right', 1), ('left', -1))]
fits(3.0)
HL, JL = [tuple(o.location) for o in horns], [tuple(o.location) for o in jaws]


def pose(*frames):
    """(frame, {jaw, horn: degrees out; eye: height; roll: degrees; at: (x, z) of the head;
    size; fly: metres the side parts leave by; skew: degrees the left side lags the right})"""
    d = [(f, dict({'jaw': 0, 'horn': 0, 'eye': 1, 'roll': 0, 'at': (0, 0), 'size': 1, 'fly': 0, 'skew': 0}, **k)) for f, k in frames]
    out = {body: [(f, {'rotation_euler': (0, R(k['roll']), 0), 'location': (k['at'][0], 0, k['at'][1]), 'scale': (k['size'],) * 3}) for f, k in d],
           core: [(f, {'scale': (1, 1, k['eye'])}) for f, k in d]}
    # A turn about Blender's Y is clockwise seen from the front: `-s` swings a part outward.
    for i, s in enumerate((1, -1)):
        lag = lambda k: k['skew'] if s < 0 else 0
        out[jaws[i]] = [(f, {'rotation_euler': (0, R(-s * (k['jaw'] + lag(k))), 0),
                             'location': (JL[i][0] + s * k['fly'], JL[i][1], JL[i][2] - 0.5 * k['fly'])}) for f, k in d]
        out[horns[i]] = [(f, {'rotation_euler': (0, R(-s * (k['horn'] - lag(k))), 0),
                              'location': (HL[i][0] + s * k['fly'], HL[i][1], HL[i][2] + 0.6 * k['fly'])}) for f, k in d]
    return out


# idle — 2 s: the mandibles work and the head sways as it closes in.
clip('idle', 60, pose((0, {}), (15, {'jaw': 5, 'roll': 2}), (30, {'jaw': 1, 'horn': 3}), (45, {'jaw': 5, 'roll': -2}), (60, {})))
# intro — 0.5 s: it unfolds out of the materialize flash.
clip('intro', 15, pose((0, {'jaw': -22, 'horn': -40, 'eye': 0.05, 'size': 0.35}), (8, {'jaw': 46, 'horn': 18, 'eye': 0.3, 'size': 1.08}),
                       (12, {'jaw': 20, 'horn': 6, 'eye': 1.3}), (15, {})))
# windup — the last 0.5 s of the reload: a clench, then everything opens and the eye widens.
clip('windup', 15, pose((0, {}), (3, {'jaw': -5, 'horn': -4, 'eye': 0.6}), (10, {'jaw': 38, 'horn': 14, 'eye': 1.35}), (15, {'jaw': 48, 'horn': 18, 'eye': 1.5})))
# attack — 0.35 s after the volley leaves: it snaps shut and settles.
clip('attack', 10, pose((0, {'jaw': 48, 'horn': 18, 'eye': 1.5}), (3, {'jaw': -9, 'horn': -8, 'eye': 0.7, 'size': 1.05}), (6, {'jaw': 6, 'horn': 3, 'eye': 1.1}), (10, {})))
# stagger — the 1 s phase change, broken from its first frame: head lolling, one mandible
# hanging lower than the other. It throws itself open at the end, which is the enrage.
clip('stagger', 30, pose((0, {'roll': 14, 'jaw': 24, 'horn': -22, 'eye': 0.25, 'skew': 26, 'at': (0.15, -0.25)}),
                         (6, {'roll': -11, 'jaw': 30, 'horn': -26, 'eye': 0.2, 'skew': 22, 'at': (-0.15, -0.35)}),
                         (12, {'roll': 9, 'jaw': 26, 'horn': -24, 'eye': 0.2, 'skew': 24, 'at': (0.12, -0.3)}),
                         (19, {'roll': -6, 'jaw': 12, 'horn': -30, 'eye': 0.15, 'skew': 10, 'at': (0, -0.4)}),
                         (25, {'jaw': 58, 'horn': 24, 'eye': 1.7, 'size': 1.1}), (30, {})))
# death — 0.9 s, the kill's slow-motion: the blades come off, the eye goes out, it folds up.
clip('death', 27, pose((0, {'jaw': 20, 'eye': 1.6}), (5, {'jaw': 62, 'horn': 30, 'eye': 1.2, 'fly': 0.35, 'roll': 5, 'size': 1.06}),
                       (16, {'jaw': 105, 'horn': 70, 'eye': 0.08, 'fly': 1.5, 'roll': 16, 'at': (0, -0.7), 'size': 0.8}),
                       (27, {'jaw': 150, 'horn': 110, 'eye': 0.02, 'fly': 3.0, 'roll': 34, 'at': (0, -1.8), 'size': 0.05})))
export()
