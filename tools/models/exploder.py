# EXPLODER (item 103) — a walking hazard sign: three blades around a hot core, the
# radiation trefoil. Nothing else in the arena spins about the line of sight, so it reads
# as "bomb" at any range. The fuse spreads and spins the blades while the core swells.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('exploder')


def at(r, deg, y):
    return (r * math.cos(R(deg)), y, r * math.sin(R(deg)))


blades, lines = [], []
for a in (90, 210, 330):
    o = [at(0.46, a - 27, -0.3), at(0.98, a - 31, -0.05), at(1.08, a, -0.05), at(0.98, a + 31, -0.05), at(0.46, a + 27, -0.3)]
    blades.append(shell(o, at(0.76, a, -0.32), at(0.76, a, 0.3)))
    lines += loop(o)
ring = [at(0.4, a, -0.12) for a in range(30, 390, 60)]
body = mesh('body', blades + [shell(ring, (0, -0.16, 0), (0, 0.4, 0))], HULL, root)
mesh('edges', [tubes(lines, 0.05)], GLOW, body)
bulb = [at(0.27, a, -0.4) for a in range(0, 360, 60)]
core = mesh('core', [shell(bulb, (0, -0.6, 0), (0, -0.15, 0))], CORE, root)
fits(1.1)


def pose(*frames):
    """(frame, blade turn in degrees, blade spread, core size)"""
    return {body: [(f, {'rotation_euler': (0, R(a), 0), 'scale': (s, 1, s)}) for f, a, s, _ in frames],
            core: [(f, {'scale': (c, 1, c)}) for f, _, _, c in frames]}


# move — one third of a turn, which the trefoil's symmetry makes a seamless loop.
clip('move', 24, pose((0, 0, 1, 1), (12, 60, 1, 1.25), (24, 120, 1, 1)))
# windup — scrubbed by the fuse: it spins faster and faster until the blast on the last frame.
clip('windup', 16, pose((0, 0, 1, 1), (6, 60, 1.05, 1.4), (11, 180, 1.14, 1.9), (16, 420, 1.28, 2.6)))
clip('death', 15, pose((0, 0, 1, 1), (15, 240, 1.7, 0.1)))
export()
