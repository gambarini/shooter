# SIEGE MINI (item 103) — the ARTILLERY's deployment: its parent shrunk to a crab: a wide,
# low amber hull with a visor slit and the boss's two raised barrels splayed off its
# shoulders. Flat and wide on purpose, against the splitter mini's tall kite (item 72).
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('siege_mini')
hullo = mirror([(0, -0.3, 0.2), (0.26, -0.3, 0.14), (0.66, -0.34, -0.1), (0.5, -0.36, -0.36), (0, -0.36, -0.3)])
barrels = [[(s * x, y, z) for x, y, z in [(0.16, -0.2, 0.14), (0.34, -0.2, 0.06), (0.56, -0.26, 0.38), (0.4, -0.26, 0.48)]] for s in (1, -1)]
body = mesh('body', [prism(hullo, 0.7)] + [prism(b, 0.2) for b in barrels], HULL, root)
mesh('edges', [tubes(loop(hullo) + loop(barrels[0]) + loop(barrels[1]), 0.035)], GLOW, body)
core = mesh('core', [tubes([((-0.24, -0.42, -0.06), (0.24, -0.42, -0.06), (0.06, 0.06))], 0)], CORE, body)
fits(0.7)


def pose(*frames):
    """(frame, roll in degrees, hop in m, forward in m, height)"""
    return {body: [(f, {'rotation_euler': (0, R(a), 0), 'location': (0, -fwd, h), 'scale': (1, 1, s)}) for f, a, h, fwd, s in frames]}


clip('move', 12, pose((0, -4, 0, 0, 1), (3, 0, 0.05, 0, 1.06), (6, 4, 0, 0, 1), (9, 0, 0.05, 0, 1.06), (12, -4, 0, 0, 1)))
clip('attack', 18, pose((0, 0, 0, 0, 1), (4, 0, 0.1, 0.25, 1.35), (8, 0, -0.05, 0.1, 0.7), (18, -4, 0, 0, 1)))
clip('death', 15, pose((0, 0, 0, 0, 1), (15, 40, -0.2, 0, 0.1)))
export()
