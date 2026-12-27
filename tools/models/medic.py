# MEDIC (item 44) — a hovering quad drone. The job is to be picked out of a crowd at a glance,
# so the white cross IS the core and fills the middle of the front view; the four booms around
# it make a silhouette nothing else has. They sit in the screen plane and turn in it. A quarter
# turn maps the booms onto themselves, which is what lets the healing spin loop.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('medic')
C = math.cos(R(22.5))
octagon = [(0.5 * math.cos(R(22.5 + 45 * i)) / C, -0.1, 0.5 * math.sin(R(22.5 + 45 * i)) / C) for i in range(8)]
body = mesh('body', [shell(octagon, (0, -0.2, 0), (0, 0.42, 0))], HULL, root)
mesh('edges', [tubes(loop(octagon), 0.03)], GLOW, body)
a, w = 0.36, 0.12   # the cross: arm length, half width


def slab(x0, z0, x1, z1):
    return prism([(x0, -0.28, z0), (x1, -0.28, z0), (x1, -0.28, z1), (x0, -0.28, z1)], 0.1)


core = mesh('core', [slab(-w, -a, w, a), slab(-a, -w, -w, w), slab(w, -w, a, w)], CORE, body)
pods, booms, rims = [], [], []
for i in range(4):
    c, s = math.cos(R(45 + 90 * i)), math.sin(R(45 + 90 * i))
    x, z = 0.735 * c, 0.735 * s
    ring = [(x + 0.2 * math.cos(R(60 * k + 45 + 90 * i)), 0, z + 0.2 * math.sin(R(60 * k + 45 + 90 * i))) for k in range(6)]
    pods.append(shell(ring, (x, -0.08, z), (x, 0.12, z)))
    booms.append(((0.4 * c, 0.05, 0.4 * s), (0.6 * c, 0, 0.6 * s), (0.08, 0.05)))
    rims += loop(ring)
arms = mesh('arms', pods + [tubes(booms, 0)], HULL, root)
mesh('arm_edges', [tubes(rims, 0.028)], GLOW, arms)
fits(0.95)

clip('move', 30, {arms: [(0, {'rotation_euler': (0, R(-8), 0)}), (15, {'rotation_euler': (0, R(8), 0)}), (30, {'rotation_euler': (0, R(-8), 0)})],
                  body: [(0, {'scale': (1, 1, 1)}), (30, {'scale': (1, 1, 1)})]})
# attack — it heals: the booms spin, and the body with its cross beats once per quarter turn.
clip('attack', 12, {arms: [(0, {'rotation_euler': (0, 0, 0)}), (12, {'rotation_euler': (0, R(90), 0)})],
                    body: [(0, {'scale': (1, 1, 1)}), (4, {'scale': (1.16, 1, 1.16)}), (12, {'scale': (1, 1, 1)})]})
clip('death', 15, {arms: [(0, {'rotation_euler': (0, 0, 0), 'scale': (1, 1, 1)}), (15, {'rotation_euler': (0, R(140), 0), 'scale': (1.5, 1, 1.5)})],
                   body: [(0, {'scale': (1, 1, 1)}), (15, {'scale': (0.2, 0.2, 0.2)})]})
export()
