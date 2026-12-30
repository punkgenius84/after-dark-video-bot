from kit import *
import os
def make(out, prev, tall):
    start(4); body = metal('frame', (.62, .60, .60), .16, .05, (.2, .2, .2), .03); black = solid('black', (.006, .006, .007), .08, 0, 1); lit = screen('screen', os.environ['SCREEN'], 2.1)
    P = empty((.10, 0, 1.12), (84, 0, 0)); T = empty((0, 0, 0), (0, 17, -10), P)
    W, H = 1.06, 2.16; slab(W, H, .115, .165, body, T, bev=.022); slab(W - .035, H - .035, .124, .150, black, T, bev=.006)
    # the lit part, a hair above the glass
    w, h, r = W - .10, H - .10, .125; pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for k in range(15): a = math.radians(a0 + 90 * k / 14); pts.append((cx + r * math.cos(a), cy + r * math.sin(a), .0635))
    s = mesh('lit', pts, [tuple(range(len(pts)))], lit, T); uv = s.data.uv_layers.new(name='u')
    for l in s.data.loops: v = s.data.vertices[l.vertex_index].co; uv.data[l.index].uv = (v.x / w + .5, v.y / h + .5)
    slab(.27, .075, .004, .036, black, T, (0, H / 2 - .125, .066), 0)
    for y, l in ((.42, .20), (.12, .20)): slab(.03, l, .05, .012, body, T, (-W / 2 - .008, y, 0), .006)
    slab(.03, .30, .05, .012, body, T, (W / 2 + .008, .3, 0), .006)
    # a hook through the glass: somebody is fishing
    steel = metal('steel', (.80, .82, .86), .14, .1); c = D.curves.new('hook', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .042; c.bevel_resolution = 8; sp = c.splines.new('NURBS')
    path = [(.02, .02, 2.2), (.02, .02, 1.2), (.02, .02, .35), (0, 0, -.05), (-.10, 0, -.36), (-.36, 0, -.46), (-.60, 0, -.30), (-.64, 0, .02)]; sp.points.add(len(path) - 1)
    for q, a in zip(sp.points, path): q.co = (*a, 1)
    sp.use_endpoint_u = True; sp.order_u = 4; sp.resolution_u = 24; k = D.objects.new('hook', c); bpy.context.scene.collection.objects.link(k); c.materials.append(steel); hk = empty((1.02, -.55, .98), (0, 8, 10)); k.parent = hk
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=.075, radius2=0, depth=.26); t = bpy.context.object; t.location = (-.645, 0, .14); t.rotation_euler = (0, math.radians(-3), 0); put(t, steel, hk); smooth(t)
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=.04, radius2=0, depth=.20); t = bpy.context.object; t.location = (-.585, 0, -.02); t.rotation_euler = (0, math.radians(148), 0); put(t, steel, hk); smooth(t)
    glass = solid('bits', (.03, .03, .035), .05, 0, 1)
    for _ in range(46): chunk((random.uniform(-1.3, 1.7), random.uniform(-1.5, .4), .012), random.uniform(.008, .03), glass)
    embers(110, glow('em', (1, .06, .05), 16))
    floor((.012, .008, .010)); wall((.055, .010, .016))
    area((-3.2, -3.0, 3.4), (0, 0, 1.1), 1.4, 190, (.85, .92, 1), 3); area((3.4, -1.2, 2.4), (.2, 0, 1.1), .6, 150, (.75, .87, 1), 3); area((2.8, 2.0, 1.8), (0, 0, 1.1), 1.2, 330, (1, .08, .08), 3); area((-2.8, 1.8, 1.8), (0, 0, 1.1), 1.0, 260, (1, .06, .10), 3, False)
    area((.5, 2.4, 3.4), (.3, 5, 1.5), 1.2, 330, (1, .05, .07), None, False)
    shoot(out, prev, tall=tall, at=(-.42, -3.35, .98), to=(-.66, 0, 1.12), focus=3.25, fstop=3.2)
