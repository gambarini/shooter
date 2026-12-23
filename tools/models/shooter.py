# SHOOTER (item 103) — a hovering gun-eye: a four-point star with a slit pupil, inside a
# targeting reticle. The charge telegraph is the eye opening (the slit swells to a full
# lens) while the reticle spins and closes on it, so "about to fire" reads as an aim locking.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

root = model('shooter')
star = mirror([(x, -0.3 + 0.4 * x, z) for x, z in
               [(0, 1.27), (0.34, 0.62), (1.22, 0.2), (1.22, -0.2), (0.34, -0.62), (0, -1.27)]])
body = mesh('body', [shell(star, (0, -0.5, 0), (0, 0.75, 0))], HULL, root)
mesh('edges', [tubes(loop(star), 0.05)], GLOW, body)
lens = mirror([(0, -0.68, 0.13), (0.5, -0.62, 0), (0, -0.68, -0.13)])
core = mesh('core', [shell(lens, (0, -0.78, 0), (0, -0.55, 0))], CORE, body)
# Four corner brackets, identical every quarter turn, so a 90 degree spin loops seamlessly.
K = 0.8
corners = [s for sx in (1, -1) for sz in (1, -1) for s in
           (((sx * K, -0.62, sz * 0.42), (sx * K, -0.62, sz * K)), ((sx * K, -0.62, sz * K), (sx * 0.42, -0.62, sz * K)))]
reticle = mesh('reticle', [tubes(corners, 0.045)], GLOW, root)
fits(1.3)


def pose(*frames):
    """(frame, reticle turn in degrees, reticle size, pupil width, pupil height, kick back in m)"""
    return {reticle: [(f, {'rotation_euler': (0, R(a), 0), 'scale': (s, 1, s)}) for f, a, s, _, _, _ in frames],
            core: [(f, {'scale': (w, 1, h)}) for f, _, _, w, h, _ in frames],
            body: [(f, {'location': (0, k, 0)}) for f, _, _, _, _, k in frames]}


clip('move', 60, pose((0, 0, 1, 1, 1, 0), (30, 45, 1, 1, 1.4, 0), (60, 90, 1, 1, 1, 0)))
# windup — scrubbed by the 0.4 s charge: the last frame is the shot.
clip('windup', 12, pose((0, 0, 1, 1, 1, 0), (12, 180, 0.72, 1.2, 4.2, -0.1)))
# attack — the recoil after the shot: the eye snaps shut and the reticle springs back out.
clip('attack', 8, pose((0, 0, 1.15, 1.2, 4.2, 0.35), (3, 0, 1.1, 1.1, 0.4, 0.2), (8, 0, 1, 1, 1, 0)))
clip('death', 15, pose((0, 0, 1, 1, 1, 0), (15, 120, 1.6, 0.1, 0.1, 0.4)))
export()
