# SPLITTER (item 103) — two half-shells that only just meet: the zigzag seam leaves three
# pockets, and in each sits a green shard, the brood it releases when it dies. It breathes
# by parting the halves, and bites by yawning wide and slamming them shut.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('splitter')
SEAM = [(0.08, 1.42), (0.34, 0.88), (0.07, 0.45), (0.4, 0), (0.07, -0.45), (0.34, -0.88), (0.08, -1.42)]
RIM = [(0.7, -1.26), (1.22, -0.76), (1.45, 0), (1.22, 0.76), (0.7, 1.26)]


def half(name, s):
    o = [(s * x, -0.45 + 0.4 * x, z) for x, z in SEAM + RIM]
    h = mesh(name, [shell(o, (s * 0.8, -0.62, 0), (s * 0.7, 0.8, 0))], HULL, root)
    mesh(name + '_edges', [tubes(loop(o), 0.05)], GLOW, h)
    return h


right, left = half('right', 1), half('left', -1)
shard = lambda z, w, h: shell([(0, -0.3, z + h), (w, -0.3, z), (0, -0.3, z - h), (-w, -0.3, z)], (0, -0.44, z), (0, -0.1, z))
core = mesh('core', [shard(0.88, 0.17, 0.27), shard(0, 0.22, 0.33), shard(-0.88, 0.17, 0.27)], CORE, root)
fits(1.5)


def pose(*frames):
    """(frame, gap opened per side in m, halves tilted in degrees, shard width)"""
    return {right: [(f, {'location': (g, 0, 0), 'rotation_euler': (0, R(a), 0)}) for f, g, a, _ in frames],
            left: [(f, {'location': (-g, 0, 0), 'rotation_euler': (0, R(-a), 0)}) for f, g, a, _ in frames],
            core: [(f, {'scale': (c, 1, 1)}) for f, _, _, c in frames]}


clip('move', 36, pose((0, 0, 0, 1), (18, 0.13, 3, 1.35), (36, 0, 0, 1)))
# attack — 0.6 s, the contact cooldown: yawn, then slam.
clip('attack', 18, pose((0, 0.05, 0, 1), (5, 0.5, 14, 1.9), (9, -0.05, 0, 0.8), (18, 0, 0, 1)))
clip('death', 15, pose((0, 0, 0, 1), (15, 1.2, 50, 2.2)))
export()
