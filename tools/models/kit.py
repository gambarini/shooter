# Shared kit for the enemy blockouts (items 102, 103): one script per type under
# tools/models/ draws the shape and its clips, this module owns what they have in common —
# the material slots, the plate-and-line construction, the clip writer, the size check and
# the export settings. What a model file must BE is CLAUDE.md's "glTF assets" contract.
#
# Every model is designed for the view the game actually shows. A grunt faces the player, so
# parts pointing at the camera foreshorten to nothing, and big lit surfaces bloom to a blob:
# build dark `hull` plates, outline them in thin `glow` tubes, move things in the screen
# plane (Blender X/Z), and judge the result with the `lookdev` scenario, not in Blender.
#
# Mesh count is the budget that matters (each mesh is a draw call per enemy): 3 to 5 per
# type. A left/right pair that moves together is ONE mesh, spread by scaling it.
import bpy, bmesh, math, os, sys
from mathutils import Vector

FPS = 30
R = math.radians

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
        # Any axis but the segment's own: Y, unless the bar runs along it.
        u = d.cross(Vector((1, 0, 0)) if abs(d.y) > 0.99 else Vector((0, 1, 0))).normalized()
        w, i = d.cross(u), len(V)
        for p, k in ((a, r0), (b, r1)):
            V += [p + u * k, p + w * k, p - u * k, p - w * k]
        F += [(i + j, i + (j + 1) % 4, i + 4 + (j + 1) % 4, i + 4 + j) for j in range(4)]
        F += [(i + 3, i + 2, i + 1, i), (i + 4, i + 5, i + 6, i + 7)]
    return V, F


def prism(outline, depth):
    """The outline (front face, any Y per point) extruded straight back by `depth`."""
    n = len(outline)
    return ([tuple(p) for p in outline] + [(x, y + depth, z) for x, y, z in outline],
            [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] +
            [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])


def shell(outline, front, back):
    """A closed faceted plate: the outline fanned to one front point and one back point."""
    n = len(outline)
    return list(outline) + [front, back], ([(i, (i + 1) % n, n) for i in range(n)] +
                                           [((i + 1) % n, i, n + 1) for i in range(n)])


def loop(o):
    return [(o[i], o[(i + 1) % len(o)]) for i in range(len(o))]


def mirror(half):
    """Half an outline as (x, y, z), closed by its mirror image across x = 0."""
    return list(half) + [(-x, y, z) for x, y, z in reversed(half) if x]


def model(name):
    root = bpy.data.objects.new(name, None)
    scene.collection.objects.link(root)
    return root


def fits(radius):
    """Refuse a rest pose that leaves the type's hit radius, measured in the screen plane."""
    bpy.context.view_layer.update()
    for o in scene.objects:
        if o.type != 'MESH': continue
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            r = math.hypot(p.x, p.z)
            if r > radius + 0.06:   # one tube's thickness: outlines sit ON the silhouette
                print(f'{o.name}: {r:.2f} m from the centre, hit radius {radius}', file=sys.stderr)
                sys.stderr.flush()
                os._exit(1)         # Blender swallows a script's exception and exits 0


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


def export():
    out = sys.argv[sys.argv.index('--') + 1]
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', export_yup=True, export_apply=True,
        export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=1,
        export_lights=False, export_cameras=False, export_extras=False, export_skins=False,
        export_draco_mesh_compression_enable=False, export_texcoords=False, export_normals=True,
        export_materials='EXPORT', export_image_format='NONE')
    print('wrote', out)
