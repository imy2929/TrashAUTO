# Finishing pass for generated props (palcade:tripo-asset-optimize).
#   blender -b --python tools/finish_glb.py -- in.glb out.glb [--tex 1024] [--ao 0.6] [--edge 0.12] [--preview out.png]
# Static props: joins the meshes, bakes AO and a convex-edge mask on the model's own UVs (Cycles, CPU),
# composites them into the base colour (AO multiply, thin edge highlight), resizes the textures, makes the
# material double sided and exports a self-contained GLB.
# Rigged models (--rigged): keeps skeleton, weights and clips untouched; only resizes textures.
import bpy, sys, math
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[0], args[1]
def opt(name, default):
    return type(default)(args[args.index(name) + 1]) if name in args else default
TEX = opt('--tex', 1024)
AO_K = opt('--ao', 0.6)
EDGE_K = opt('--edge', 0.12)
PREVIEW = opt('--preview', '')
RIGGED = '--rigged' in args

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == 'MESH']

def tri_count():
    return sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)

def bounds():
    cs = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    lo = Vector(map(min, zip(*cs))); hi = Vector(map(max, zip(*cs)))
    return lo, hi

def resize_images(limit):
    for im in bpy.data.images:
        if im.size[0] == 0:
            continue
        longest = max(im.size)
        if longest > limit:
            k = limit / longest
            im.scale(max(1, int(im.size[0] * k)), max(1, int(im.size[1] * k)))

lo, hi = bounds()
print(f'SOURCE tris={tri_count()} size={hi.x-lo.x:.2f}x{hi.y-lo.y:.2f}x{hi.z-lo.z:.2f} meshes={len(meshes)} images={[(i.name, tuple(i.size)) for i in bpy.data.images]}')

if RIGGED:
    resize_images(TEX)
    for m in bpy.data.materials:
        m.use_backface_culling = False
    bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_animations=True, export_skins=True)
    print('FINISHED rigged', dst, 'actions', [a.name for a in bpy.data.actions])
    sys.exit(0)

# ---- join into one object
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
meshes = [obj]
me = obj.data
# remove doubles that only differ by a hair (keeps UV seams: they are split per loop, not per vertex)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0002)
bpy.ops.mesh.delete_loose()
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode='OBJECT')

mat = obj.active_material
nodes = mat.node_tree.nodes
links = mat.node_tree.links
bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
base_link = bsdf.inputs['Base Color'].links[0] if bsdf.inputs['Base Color'].links else None
base_img = base_link.from_node.image if base_link and base_link.from_node.type == 'TEX_IMAGE' else None
if base_img is None:
    raise SystemExit('PROBLEM: no base colour texture')

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 48
scene.cycles.use_denoising = False
scene.render.bake.margin = 8
BAKE = 1024

def bake_emit(name, build):
    """Bakes a shader built by build(nodes, links) -> output socket, as emission, into a new image. Returns an HxW float array."""
    img = bpy.data.images.new(name, BAKE, BAKE, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    tex = nodes.new('ShaderNodeTexImage'); tex.image = img
    emit = nodes.new('ShaderNodeEmission')
    out = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
    old = out.inputs['Surface'].links[0].from_socket
    links.new(build(), emit.inputs['Color'])
    links.new(emit.outputs[0], out.inputs['Surface'])
    nodes.active = tex
    bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type='EMIT')
    links.new(old, out.inputs['Surface'])
    arr = np.array(img.pixels[:], dtype=np.float32).reshape(BAKE, BAKE, 4)[:, :, 0]
    nodes.remove(tex); nodes.remove(emit)
    return arr

size = max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z)

def ao_shader():
    ao = nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = size * 0.18
    return ao.outputs['AO']

def edge_shader():
    # convex edges: the bevelled normal leaves the true normal, and pointiness says the spot sticks out
    bevel = nodes.new('ShaderNodeBevel'); bevel.samples = 8
    bevel.inputs['Radius'].default_value = size * 0.012
    geo = nodes.new('ShaderNodeNewGeometry')
    dot = nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    links.new(bevel.outputs['Normal'], dot.inputs[0]); links.new(geo.outputs['Normal'], dot.inputs[1])
    inv = nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
    links.new(dot.outputs['Value'], inv.inputs[1])
    gain = nodes.new('ShaderNodeMath'); gain.operation = 'MULTIPLY'; gain.inputs[1].default_value = 6.0; gain.use_clamp = True
    links.new(inv.outputs[0], gain.inputs[0])
    convex = nodes.new('ShaderNodeMath'); convex.operation = 'GREATER_THAN'; convex.inputs[1].default_value = 0.52
    links.new(geo.outputs['Pointiness'], convex.inputs[0])
    mul = nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
    links.new(gain.outputs[0], mul.inputs[0]); links.new(convex.outputs[0], mul.inputs[1])
    return mul.outputs[0]

ao = bake_emit('bake_ao', ao_shader)
edge = bake_emit('bake_edge', edge_shader)
print(f'BAKE ao mean={ao.mean():.3f} min={ao.min():.3f} edge mean={edge.mean():.4f}')
if ao.mean() < 0.05:
    raise SystemExit('PROBLEM: AO bake is empty')

# ---- composite into the base colour (sRGB values; AO as a multiply layer, edge as a thin screen layer)
if max(base_img.size) != BAKE:
    base_img.scale(BAKE, BAKE)
px = np.array(base_img.pixels[:], dtype=np.float32).reshape(BAKE, BAKE, 4)
ao_n = np.clip((ao - 0.25) / 0.75, 0, 1)            # keep open surfaces at full brightness
shade = 1.0 - AO_K * (1.0 - ao_n)
rgb = px[:, :, :3] * shade[:, :, None]
e = np.clip(edge, 0, 1)[:, :, None] * EDGE_K
rgb = 1.0 - (1.0 - rgb) * (1.0 - e)
px[:, :, :3] = np.clip(rgb, 0, 1)
px[:, :, 3] = 1.0
base_img.pixels.foreach_set(px.ravel())
base_img.pack()

resize_images(TEX)
for im in bpy.data.images:
    if im is not base_img and im.size[0] > TEX // 2 and im.users:
        im.scale(TEX // 2, TEX // 2)   # normal / ORM maps at half size
for m in bpy.data.materials:
    m.use_backface_culling = False

# ---- validate geometry
import bmesh
bm = bmesh.new(); bm.from_mesh(me)
degenerate = sum(1 for f in bm.faces if f.calc_area() < 1e-10)
bm.free()
lo, hi = bounds()
print(f'FINISHED tris={tri_count()} size={hi.x-lo.x:.2f}x{hi.y-lo.y:.2f}x{hi.z-lo.z:.2f} degenerate={degenerate} uv_layers={len(me.uv_layers)}')
if degenerate > tri_count() * 0.02:
    print('PROBLEM: many degenerate faces')

bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=True, export_image_format='JPEG', export_apply=True)

if PREVIEW:
    # re-import the exported file into an empty scene and render it, to check the real result
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=dst)
    sc = bpy.context.scene
    ms = [o for o in sc.objects if o.type == 'MESH']
    cs = [o.matrix_world @ Vector(c) for o in ms for c in o.bound_box]
    lo = Vector(map(min, zip(*cs))); hi = Vector(map(max, zip(*cs)))
    c = (lo + hi) / 2; r = (hi - lo).length / 2
    cam_d = bpy.data.cameras.new('cam'); cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam)
    cam.location = c + Vector((r * 1.5, -r * 2.0, r * 1.5))
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    sun_d = bpy.data.lights.new('sun', 'SUN'); sun_d.energy = 3.0; sun = bpy.data.objects.new('sun', sun_d); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.57, 0.6, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    sc.render.engine = 'BLENDER_WORKBENCH' if False else 'CYCLES'
    sc.cycles.samples = 24; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    sc.render.resolution_x = 480; sc.render.resolution_y = 400
    sc.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print('PREVIEW', PREVIEW)
