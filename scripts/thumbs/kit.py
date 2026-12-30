# Shared parts for the thumbnail scenes: materials, shapes, lights, floor and camera.
# Run: python render.py SCENE OUT.png [--prev]   (needs "pip install bpy"; nobody needs this to use the bot)
import bpy, math, random
from mathutils import Vector
D = bpy.data
def start(seed=5):
    random.seed(seed); bpy.ops.wm.read_factory_settings(use_empty=True)
def put(o, m=None, parent=None):
    if o.name not in bpy.context.scene.collection.objects and not o.users_collection: bpy.context.scene.collection.objects.link(o)
    if m: o.data.materials.clear(); o.data.materials.append(m)
    if parent: o.parent = parent
    return o
def empty(loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    o = D.objects.new('e', None); bpy.context.scene.collection.objects.link(o); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; o.parent = parent; return o

# ---- materials
def mat(n):
    m = D.materials.new(n); m.use_nodes = True; t = m.node_tree; return m, t, next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED')
def noise(t, scale, detail=10, rough=.6, stretch=None, coord='Object'):
    tc = t.nodes.new('ShaderNodeTexCoord'); n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
    if stretch:
        mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; t.links.new(tc.outputs[coord], mp.inputs['Vector']); t.links.new(mp.outputs[0], n.inputs['Vector'])
    else: t.links.new(tc.outputs[coord], n.inputs['Vector'])
    return n.outputs[0]
def ranged(t, value, a, b, lo, hi):
    r = t.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b; r.inputs['To Min'].default_value = lo; r.inputs['To Max'].default_value = hi; t.links.new(value, r.inputs['Value']); return r.outputs[0]
def bump(t, value, strength, dist, after=None):
    b = t.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = dist; t.links.new(value, b.inputs['Height'])
    if after: t.links.new(after, b.inputs['Normal'])
    return b.outputs[0]
def ramp(t, value, stops):
    r = t.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
    while len(e) < len(stops): e.new(.5)
    for el, (p, c) in zip(e, stops): el.position = p; el.color = (*c, 1)
    t.links.new(value, r.inputs['Fac']); return r.outputs[0]
# Worn metal: uneven polish, fine scratches, small dents, and dark tarnish in the corners.
def metal(n, base, rough, dents=.22, dirt=(.13, .12, .115), scratch=.10):
    m, t, p = mat(n); p.inputs['Metallic'].default_value = 1
    t.links.new(ranged(t, noise(t, 5, 12, .7), .3, .75, rough * .6, rough * 1.9), p.inputs['Roughness'])
    b1 = bump(t, noise(t, 4, 6, .5, (3, 90, 3)), scratch, .01); t.links.new(bump(t, noise(t, 26, 8), dents, .012, b1), p.inputs['Normal'])
    ao = t.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .10; t.links.new(ramp(t, ao.outputs['AO'], [(.35, dirt), (.8, base)]), p.inputs['Base Color']); return m
def solid(n, base, rough=.4, metallic=0, coat=0, grain=0):
    m, t, p = mat(n); p.inputs['Base Color'].default_value = (*base, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metallic; p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = .04
    if grain: t.links.new(bump(t, noise(t, 160, 4), grain, .004), p.inputs['Normal'])
    return m
def wood(n, dark, pale, rough=.22):
    m, t, p = mat(n); v = noise(t, 2.2, 14, .62, (9, 9, .8)); t.links.new(ramp(t, v, [(.30, dark), (.5, tuple((a + b) / 2 for a, b in zip(dark, pale))), (.72, pale)]), p.inputs['Base Color'])
    t.links.new(ranged(t, v, .3, .7, rough * 1.5, rough * .8), p.inputs['Roughness']); t.links.new(bump(t, v, .12, .01), p.inputs['Normal']); p.inputs['Coat Weight'].default_value = .7; p.inputs['Coat Roughness'].default_value = .08; return m
def glow(n, c, s):
    m, t, p = mat(n); p.inputs['Base Color'].default_value = (0, 0, 0, 1); p.inputs['Emission Color'].default_value = (*c, 1); p.inputs['Emission Strength'].default_value = s; return m
def screen(n, file, s, crack=None):
    m, t, p = mat(n); im = t.nodes.new('ShaderNodeTexImage'); im.image = D.images.load(file); t.links.new(im.outputs[0], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = s; p.inputs['Base Color'].default_value = (.004, .004, .005, 1); p.inputs['Roughness'].default_value = .30; p.inputs['Specular IOR Level'].default_value = .25; return m

# ---- shapes
def mesh(name, v, f, m, parent=None):
    me = D.meshes.new(name); me.from_pydata(v, [], f); me.update(); o = D.objects.new(name, me); put(o, m, parent); fix(o); return o
def active(o):
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
def fix(o):
    active(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
def smooth(o, angle=.55):
    active(o)
    try: bpy.ops.object.shade_auto_smooth(angle=angle)
    except Exception: bpy.ops.object.shade_smooth()
    return o
def bevel(o, w, seg=3, angle=.6):
    b = o.modifiers.new('bv', 'BEVEL'); b.width = w; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = angle; return smooth(o)
# prof: (radius, height) around z
def lathe(prof, m, parent=None, N=256, reed=0, teeth=3):
    v = []; f = []; P = len(prof)
    for i in range(N):
        a = 2 * math.pi * i / N
        for q in prof:
            r = q[0] - (reed if len(q) > 2 and q[2] and (i // teeth) % 2 else 0); v.append((r * math.cos(a), r * math.sin(a), q[1]))
    for i in range(N):
        for j in range(P): f.append((i * P + j, ((i + 1) % N) * P + j, ((i + 1) % N) * P + (j + 1) % P, i * P + (j + 1) % P))
    return smooth(mesh('lathe', v, f, m, parent))
def box(size, loc, m, parent=None, bev=.02, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = size; bpy.ops.object.transform_apply(scale=True); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; put(o, m, parent); return bevel(o, bev) if bev else o
def cyl(r, h, loc, m, parent=None, rot=(0, 0, 0), bev=.01, N=96):
    bpy.ops.mesh.primitive_cylinder_add(vertices=N, radius=r, depth=h); o = bpy.context.object; o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; put(o, m, parent); return bevel(o, bev) if bev else smooth(o)
def ball(r, loc, m, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=r); o = bpy.context.object; o.location = loc; put(o, m, parent); return smooth(o)
# A flat shape with round corners, pushed up along z.
def slab(w, h, d, r, m, parent=None, loc=(0, 0, 0), bev=.012, n=14):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for k in range(n + 1): a = math.radians(a0 + 90 * k / n); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    N = len(pts); v = [(x, y, -d / 2) for x, y in pts] + [(x, y, d / 2) for x, y in pts]
    o = mesh('slab', v, [tuple(range(N)), tuple(range(N, 2 * N))] + [(k, (k + 1) % N, N + (k + 1) % N, N + k) for k in range(N)], m, parent); o.location = loc; return bevel(o, bev, 3, .9) if bev else o
def words(s, size, font, m, ext=.05, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), bev=.006):
    c = D.curves.new('t', 'FONT'); c.body = s; c.font = D.fonts.load(font); c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = ext; c.bevel_depth = bev; c.bevel_resolution = 3
    o = D.objects.new('t', c); bpy.context.scene.collection.objects.link(o); o.data.materials.append(m); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; o.parent = parent; return o
def chunk(loc, s, m, parent=None):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=s, location=loc); o = bpy.context.object
    for v in o.data.vertices: v.co *= random.uniform(.45, 1.25)
    o.scale = (1, random.uniform(.4, .9), random.uniform(.3, .8)); o.rotation_euler = [random.uniform(0, 6) for _ in range(3)]; return put(o, m, parent)
def embers(n, m, x=(-2.2, 1.9), y=(-2.2, 1.6), z=(0, 2.6), s=(.003, .008)):
    for _ in range(n): chunk((random.uniform(*x), random.uniform(*y), random.uniform(*z)), random.uniform(*s), m)

# ---- the room
def floor(base=(.012, .010, .011), lo=.06, hi=.5):
    m, t, p = mat('floor'); p.inputs['Base Color'].default_value = (*base, 1); v = noise(t, 2.2, 12); t.links.new(ranged(t, v, .35, .65, lo, hi), p.inputs['Roughness']); t.links.new(bump(t, v, .25, .03), p.inputs['Normal'])
    bpy.ops.mesh.primitive_plane_add(size=30); return put(bpy.context.object, m)
def wall(base=(.05, .02, .02), y=5):
    m, t, p = mat('back'); p.inputs['Base Color'].default_value = (*base, 1); p.inputs['Roughness'].default_value = .9; bpy.ops.mesh.primitive_plane_add(size=30, location=(0, y, 0), rotation=(math.radians(90), 0, 0)); return put(bpy.context.object, m)
def area(loc, to, size, power, color, sy=None, shine=True):
    l = D.lights.new('a', 'AREA'); l.energy = power; l.color = color; l.size = size
    if sy: l.shape = 'RECTANGLE'; l.size_y = sy
    o = D.objects.new('a', l); bpy.context.scene.collection.objects.link(o); o.visible_camera = False; o.location = loc; o.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); o.visible_glossy = shine; return o
def point(loc, power, color, soft=.05, parent=None):
    l = D.lights.new('p', 'POINT'); l.energy = power; l.color = color; l.shadow_soft_size = soft; o = D.objects.new('p', l); bpy.context.scene.collection.objects.link(o); o.location = loc; o.parent = parent; return o
def shoot(out, prev=False, at=(-.42, -3.55, .50), to=(-.80, 0, 1.06), lens=30, focus=3.35, fstop=2.0, exposure=.35, world=(.02, .022, .03), tall=False, samples=44):
    sc = bpy.context.scene; w = D.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (*world, 1); bg.inputs[1].default_value = .6
    c = D.cameras.new('c'); c.lens = lens; o = D.objects.new('c', c); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = o
    c.dof.use_dof = True; c.dof.focus_distance = focus; c.dof.aperture_fstop = fstop
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 14 if prev else samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 7
    sc.render.resolution_x, sc.render.resolution_y = (1080, 1920) if tall else (1600, 900); sc.render.resolution_percentage = 40 if prev else 100
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Punchy'; sc.view_settings.exposure = exposure; sc.render.filepath = out; bpy.ops.render.render(write_still=True)
