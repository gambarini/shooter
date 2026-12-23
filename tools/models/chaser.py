# CHASER blockout (roadmap item 102) — the model is built by this script, not by hand, so
# the asset is reproducible from the repo: `make models` runs it headless and quantizes the
# export into assets/. It is a BLOCKOUT: a shape that obeys the asset contract (CLAUDE.md,
# "Code conventions" → glTF assets) with the right node and clip names, so the pipeline
# lands now and final art replaces it later as a new versioned file with no code change.
#
#   blender -b --factory-startup --python tools/models/chaser.py -- out.glb
#
# Blender is Z-up with -Y as "front"; the exporter's +Y-up conversion maps -Y to glTF +Z,
# which is the direction three.js's yaw (`atan2(dx, dz)`) points at the player.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *


def face(half):
    """Half an outline as (x, z), mirrored, folded back from the face's centre ridge."""
    h = [(x, -0.85 + 0.55 * x, z) for x, z in half]
    return h + [(-x, y, z) for x, y, z in reversed(h) if x]


root = bpy.data.objects.new('chaser', None)
scene.collection.objects.link(root)

# THE MASK. The silhouette is designed for ONE view: a chaser always faces the player, so
# anything pointing at the camera foreshortens to nothing, and any big lit surface blooms to
# a blob (item 102's first two blockouts were "a circle with a ball inside"). So the front
# is a face, everything that moves moves in the screen plane, and every plate is a dark
# `hull` outlined in thin `glow` tubes: lines keep their shape through the bloom.
brow = face([(0, 0.62), (0.38, 0.86), (1.08, 1.42), (1.02, 0.5), (0.82, -0.08), (0.42, -0.3), (0, -0.18)])
# The throat is part of the head's mesh and never moves. It fills the gap the jaw opens, so
# the head stays one piece instead of showing the arena through its mouth.
throat = [(-0.6, -0.2, -0.1), (0.6, -0.2, -0.1), (0.42, -0.2, -1.12), (-0.42, -0.2, -1.12)]
body = mesh('body', [shell(brow, (0, -1.12, 0.22), (0, 0.75, 0.3)),
                     shell(throat, (0, -0.4, -0.6), (0, 0.5, -0.5))], HULL, root)
mesh('edges', [tubes(loop(brow), 0.05)], GLOW, body)

# The V eye: two slanted slits, thick outside, pinched at the nose. The `core` slot.
core = mesh('core', [tubes([((s * 0.13, -1.17, 0.1), (s * 0.8, -0.68, 0.5), (0.045, 0.13)) for s in (1, -1)], 0)],
            CORE, body)

# The jaw: its own plate, so it can DROP, with two fangs on its rim.
JAW = (0, 0, -0.35)
chin = face([(0, -0.42), (0.4, -0.54), (0.76, -0.3), (0.62, -0.86), (0.2, -1.28), (0, -1.2)])
jaw = mesh('jaw', [shell(chin, (0, -1.02, -0.8), (0, 0.35, -0.6))], HULL, body, JAW)
fangs = [((s * 0.4, -0.72, -0.56), (s * 0.34, -0.78, -0.2), (0.09, 0.01)) for s in (1, -1)]
mesh('jaw_edges', [tubes(loop(chin) + fangs, 0.05)], GLOW, jaw, JAW)


def blade(name, s):
    """A forked cheek blade, swept out and back, hinged at the cheek."""
    o = [(s * 0.9, -0.3, 0.34), (s * 1.85, 0.15, 0.62), (s * 1.2, -0.1, 0.0), (s * 1.5, 0.1, -0.42), (s * 0.8, -0.35, -0.14)]
    hinge = (s * 0.85, -0.3, 0.1)
    b = mesh(name, [shell(o, (s * 1.1, -0.35, 0.12), (s * 1.1, 0.1, 0.12))], HULL, body, hinge)
    mesh(name + '_edges', [tubes(loop(o), 0.04)], GLOW, b, hinge)
    return b


blade_r, blade_l = blade('blade_right', 1), blade('blade_left', -1)


JL, BL = tuple(jaw.location), tuple(body.location)


def pose(*frames):
    """Each frame: (frame, jaw drop in m, blade flare in degrees, lunge in m, eye height)."""
    return {jaw: [(f, {'location': (JL[0], JL[1], JL[2] - drop)}) for f, drop, _, _, _ in frames],
            blade_r: [(f, {'rotation_euler': (0, R(-a), 0)}) for f, _, a, _, _ in frames],
            blade_l: [(f, {'rotation_euler': (0, R(a), 0)}) for f, _, a, _, _ in frames],
            body: [(f, {'location': (BL[0], BL[1] - fwd, BL[2])}) for f, _, _, fwd, _ in frames],
            core: [(f, {'scale': (1, 1, eye)}) for f, _, _, _, eye in frames]}


# idle — 2 s: a slow breath.
clip('idle', 60, pose((0, 0, 0, 0, 1), (30, 0.06, 6, 0, 0.9), (60, 0, 0, 0, 1)))
# move — 0.6 s loop: the jaw chomps and the blades beat as it runs.
clip('move', 18, pose((0, 0.02, 0, 0, 1), (9, 0.22, 14, 0, 1), (18, 0.02, 0, 0, 1)))
# attack — 0.6 s, the contact cooldown: jaw wide, eyes flared, lunge, snap shut.
clip('attack', 18, pose((0, 0.02, 0, 0, 1), (4, 0.6, 30, 0.3, 1.35), (8, 0, -8, 0.35, 1.35), (18, 0.02, 0, 0, 1)))
# death — 0.5 s: the face comes apart and the eyes go out. In the file per the contract;
# item 102 does not drive it (a kill removes the enemy on the frame it dies).
clip('death', 15, pose((0, 0, 0, 0, 1), (15, 1.0, 60, -0.4, 0.1)))

export()
