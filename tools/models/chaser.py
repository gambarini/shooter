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
import bpy, bmesh, math, sys
from mathutils import Vector

out = sys.argv[sys.argv.index('--') + 1]
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS


def material(name, rgb):
    # Slot materials: the game REPLACES these by name on load (hull / core / glow), so
    # their values only matter in Blender's viewport. No textures, ever — an embedded image
    # becomes a blob: URL in GLTFLoader, which the CSP's img-src does not allow.
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    return m


HULL, CORE, GLOW = material('hull', (0.1, 0.04, 0.09)), material('core', (1, 0.18, 0.53)), material('glow', (1, 0.18, 0.53))


def mesh(name, parts, mat, parent, pivot=(0, 0, 0)):
    """One object from (verts, faces) parts, given in model space, hinged at `pivot`."""
    pv, verts, faces = Vector(pivot), [], []
    for V, F in parts:
        faces += [tuple(i + len(verts) for i in f) for f in F]
        verts += [tuple(Vector(v) - pv) for v in V]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    b = bmesh.new()
    b.from_mesh(me)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(me)
    b.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.parent = parent
    at, q = pv, parent
    while q:
        at, q = at - q.location, q.parent
    o.location = at
    return o


def tubes(segments, r):
    """Thin four-sided bars, one per (from, to[, (r_from, r_to)]) segment."""
    V, F = [], []
    for s in segments:
        a, b = Vector(s[0]), Vector(s[1])
        r0, r1 = s[2] if len(s) > 2 else (r, r)
        d = (b - a).normalized()
        u = d.cross(Vector((0, 1, 0))).normalized()   # no segment here runs along Y
        w, i = d.cross(u), len(V)
        for p, k in ((a, r0), (b, r1)):
            V += [p + u * k, p + w * k, p - u * k, p - w * k]
        F += [(i + j, i + (j + 1) % 4, i + 4 + (j + 1) % 4, i + 4 + j) for j in range(4)]
        F += [(i + 3, i + 2, i + 1, i), (i + 4, i + 5, i + 6, i + 7)]
    return V, F


def shell(outline, front, back):
    """A closed faceted plate: the outline fanned to one front point and one back point."""
    n = len(outline)
    return list(outline) + [front, back], ([(i, (i + 1) % n, n) for i in range(n)] +
                                           [((i + 1) % n, i, n + 1) for i in range(n)])


def loop(o):
    return [(o[i], o[(i + 1) % len(o)]) for i in range(len(o))]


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


# ---------------------------------------------------------------- clips
# Rigid-part (node) animation only — no armature, no skinning. One NLA track per clip per
# object; the exporter's NLA_TRACKS mode merges same-named tracks across objects into one
# glTF animation per clip. Every clip starts and ends on the same pose so the game can loop
# or scrub it from any point.
def key(obj, frame, **channels):
    for path, value in channels.items():
        setattr(obj, path, value)
        obj.keyframe_insert(data_path=path, frame=frame)


def clip(name, frames, keys):
    for obj, poses in keys.items():
        if obj.animation_data is None:
            obj.animation_data_create()
        obj.animation_data.action = None
        rest = {'location': tuple(obj.location), 'rotation_euler': tuple(obj.rotation_euler), 'scale': tuple(obj.scale)}
        for f, ch in poses:
            key(obj, f, **ch)
        act = obj.animation_data.action
        act.name = f'{obj.name}.{name}'
        for fc in getattr(act, 'fcurves', []):
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
        track = obj.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, act)
        obj.animation_data.action = None
        for k, v in rest.items():
            setattr(obj, k, v)
    return frames


R = math.radians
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

bpy.ops.export_scene.gltf(
    filepath=out, export_format='GLB', export_yup=True, export_apply=True,
    export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=1,
    export_lights=False, export_cameras=False, export_extras=False, export_skins=False,
    export_draco_mesh_compression_enable=False, export_texcoords=False, export_normals=True,
    export_materials='EXPORT', export_image_format='NONE')
print('wrote', out)
