# WASP (item 103) — the stinger is glTF +Y (Blender +Z), exactly where the primitive cone's
# apex was: the game hangs it stinger-down in orbit (so this file is drawn UPSIDE DOWN) and
# points +Y along the dive. That makes two views to design for: the hanging profile from
# the front, and the dive, seen straight down the stinger, where only the X of the four
# wings is left. The wings are therefore spread in depth as well as sideways, and pitched so
# each still shows its face end-on instead of an edge.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('wasp')
abdomen = mirror([(0, -0.24, -0.2), (0.24, -0.16, -0.06), (0.28, -0.14, 0.12), (0.14, -0.1, 0.42), (0, -0.04, 0.84)])
head = mirror([(0, -0.3, -0.24), (0.26, -0.18, -0.32), (0.4, -0.12, -0.72), (0.14, -0.26, -0.6), (0, -0.3, -0.62)])
body = mesh('body', [shell(abdomen, (0, -0.36, 0.08), (0, 0.3, 0.08)), shell(head, (0, -0.42, -0.44), (0, 0.22, -0.44))], HULL, root)
mesh('edges', [tubes(loop(abdomen) + loop(head), 0.035)], GLOW, body)
# Eyes (upside down: more negative z is higher), and the hot tip that a dive points at you.
core = mesh('core', [tubes([((s * 0.07, -0.45, -0.4), (s * 0.25, -0.32, -0.54), (0.025, 0.07)) for s in (1, -1)]
                           + [((0, -0.04, 0.5), (0, -0.04, 0.88), (0.1, 0.015))], 0)], CORE, body)
wing_shells, wing_lines = [], []
for sx in (1, -1):
    for o in ([(0.14, -0.22, -0.24), (0.58, -0.7, -0.5), (0.87, -0.36, -0.2), (0.26, -0.06, -0.08)],
              [(0.14, 0.2, -0.1), (0.56, 0.68, 0.02), (0.82, 0.34, 0.3), (0.26, 0.06, 0.08)]):
        o = [(sx * x, y, z) for x, y, z in o]
        c = sum((Vector(p) for p in o), Vector()) / 4
        wing_shells.append(shell(o, tuple(c + Vector((0, -0.04, 0))), tuple(c + Vector((0, 0.04, 0)))))
        wing_lines += loop(o)
wings = mesh('wings', wing_shells, HULL, root)
mesh('wing_edges', [tubes(wing_lines, 0.03)], GLOW, wings)
fits(0.9)


def pose(*frames):
    """(frame, wing span, wing depth, wing slide toward the stinger in m, abdomen stretch)"""
    return {wings: [(f, {'scale': (w, d, 1), 'location': (0, 0, z)}) for f, w, d, z, _ in frames],
            body: [(f, {'scale': (1, 1, s)}) for f, _, _, _, s in frames]}


clip('move', 6, pose((0, 1, 1, 0, 1), (3, 0.72, 1.15, -0.05, 1), (6, 1, 1, 0, 1)))
# windup — the 0.6 s hover before the dive: wings flare wide and the body coils.
clip('windup', 18, pose((0, 1, 1, 0, 1), (6, 1.35, 1.2, -0.1, 0.8), (18, 1.5, 1.3, -0.16, 0.7)))
# attack — held for the whole dive: wings swept back off the stinger, still a full X end-on.
clip('attack', 6, pose((0, 1.3, 1.2, -0.1, 1), (6, 0.95, 1.1, -0.3, 1.25)))
clip('death', 15, pose((0, 1, 1, 0, 1), (15, 0.2, 0.2, 0.3, 0.3)))
export()
