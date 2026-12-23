# BULWARK (item 103) — a hunched guard behind a tower shield. The plate is gameplay, so it
# has its own two slots: `plate` (the lit slab) and `plate_glow` (its outline), which the
# game flashes on a block and puts out in the stagger. It hinges on one side like a door:
# shut, it hides the lit chest; open, the outline is gone from the front and the chest
# shows. The reactor on the back is where the crit volume has always been.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('bulwark')
PLATE, PLATE_GLOW = material('plate', (0.1, 0.05, 0.01)), material('plate_glow', (1, 0.7, 0.28))
torso = mirror([(0, -0.5, 1.0), (0.45, -0.5, 1.2), (0.98, -0.5, 0.95), (0.92, -0.5, 0.1), (0.62, -0.5, -0.4),
                (0.85, -0.5, -1.2), (0.34, -0.5, -1.2), (0.22, -0.5, -0.66), (0, -0.5, -0.62)])
back = [(x, 0.5, z) for x, _, z in torso]
body = mesh('body', [prism(torso, 1.0)], HULL, root)
mesh('edges', [tubes(loop(torso) + loop(back), 0.045)], GLOW, body)
hexa = [(0.4 * math.cos(R(a)), 0.62, 0.4 * math.sin(R(a))) for a in range(0, 360, 60)]
chest = mirror([(0, -0.56, 0.55), (0.42, -0.56, 0.3), (0, -0.56, -0.35)])
mesh('core', [shell(hexa, (0, 0.5, 0), (0, 0.78, 0)), shell(chest, (0, -0.66, 0.15), (0, -0.5, 0.15))], CORE, body)

HINGE = (-1.1, -0.86, 0)
slab = mirror([(0, -0.88, 1.24), (0.78, -0.88, 1.3), (1.12, -0.86, 0.95), (1.12, -0.86, -0.6), (0.66, -0.88, -1.28), (0, -0.88, -1.36)])
plate = mesh('plate', [shell(slab, (0, -1.02, 0), (0, -0.78, 0))], PLATE, body, HINGE)
# The visor slit and a chevron, drawn on the slab: what makes it a shield and not a door.
marks = [((-0.62, -1.02, 0.62), (0.62, -1.02, 0.62)), ((-0.7, -1.02, 0.2), (0, -1.06, -0.5)), ((0, -1.06, -0.5), (0.7, -1.02, 0.2))]
mesh('plate_edges', [tubes(loop(slab) + marks, 0.05)], PLATE_GLOW, plate, HINGE)
fits(1.6)
PL = tuple(plate.location)


def pose(*frames):
    """(frame, body roll in degrees, body forward in m, crouch in m, plate open in degrees, plate forward in m)"""
    return {body: [(f, {'rotation_euler': (0, R(a), 0), 'location': (0, -fwd, -c)}) for f, a, fwd, c, _, _ in frames],
            plate: [(f, {'rotation_euler': (0, 0, -R(o)), 'location': (PL[0], PL[1] - p, PL[2])}) for f, _, _, _, o, p in frames]}


# move — a stomp from foot to foot.
clip('move', 30, pose((0, -3, 0, 0, 0, 0), (7, 0, 0, 0.07, 0, 0), (15, 3, 0, 0, 0, 0), (22, 0, 0, 0.07, 0, 0), (30, -3, 0, 0, 0, 0)))
# windup — the 1 s warning: it sinks and draws the shield in, then braces.
clip('windup', 30, pose((0, 0, 0, 0, 0, 0), (12, 0, -0.2, 0.16, 0, -0.04), (22, 4, -0.3, 0.2, 0, -0.04), (26, -4, -0.3, 0.2, 0, -0.04), (30, 0, -0.1, 0.2, 0, 0)))
# attack — the charge: shield thrust out, held.
clip('attack', 27, pose((0, 0, 0, 0.1, 0, 0), (4, 0, 0.15, 0.08, 0, 0.25), (27, 0, 0.15, 0.08, 0, 0.25)))
# stagger — the 1.5 s punish window. Frame 0 is already open: the shield is down from the
# first frame of the state, and the picture must never say otherwise.
clip('stagger', 45, pose((0, 6, 0, 0.1, 80, 0), (4, -8, -0.1, 0.16, 118, 0), (9, 5, -0.05, 0.14, 100, 0),
                         (25, -4, -0.05, 0.14, 104, 0), (45, 3, 0, 0.1, 100, 0)))
clip('death', 15, pose((0, 0, 0, 0, 0, 0), (15, 25, -0.3, 0.8, 150, 0.4)))
export()
