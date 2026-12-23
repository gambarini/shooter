# MINI (item 103) — one of the splitter's shards, hatched: a tall kite with a single eye.
# It is a fast, one-shot target seen in threes, so it is a silhouette and nothing more:
# upright and pointed, where the siege mini is low and flat (item 72 — the two broods must
# never be mistaken for each other).
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('mini')
kite = mirror([(0, -0.2, 0.68), (0.2, -0.12, 0.26), (0.52, 0.05, 0.3), (0.26, -0.1, -0.16), (0, -0.2, -0.68)])
body = mesh('body', [shell(kite, (0, -0.32, 0.05), (0, 0.32, 0.05))], HULL, root)
mesh('edges', [tubes(loop(kite), 0.04)], GLOW, body)
eye = mirror([(0, -0.36, 0.26), (0.13, -0.32, 0.08), (0, -0.36, -0.14)])
core = mesh('core', [shell(eye, (0, -0.42, 0.06), (0, -0.26, 0.06))], CORE, body)
fits(0.7)


def pose(*frames):
    """(frame, roll in degrees, forward in m, width, eye size)"""
    return {body: [(f, {'rotation_euler': (0, R(a), 0), 'location': (0, -fwd, 0), 'scale': (w, 1, 1)}) for f, a, fwd, w, _ in frames],
            core: [(f, {'scale': (e, 1, e)}) for f, _, _, _, e in frames]}


clip('move', 12, pose((0, -16, 0, 1, 1), (6, 16, 0, 1, 1), (12, -16, 0, 1, 1)))
clip('attack', 18, pose((0, 0, 0, 1, 1), (4, 0, 0.25, 1.5, 1.6), (8, 0, 0.1, 0.8, 1), (18, -16, 0, 1, 1)))
clip('death', 15, pose((0, 0, 0, 1, 1), (15, 180, 0, 0.1, 0.1)))
export()
