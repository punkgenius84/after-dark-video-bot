from kit import *
import os
# A heavy padlock hanging on a chain. Whole and lit blue: safe.
def make(out, prev, tall):
    start(3); brass = metal('brass', (.95, .60, .18), .15, .16, (.28, .13, .03)); steel = metal('steel', (.74, .77, .82), .15, .12); black = solid('b', (.01, .01, .012), .3); chain = metal('chain', (.42, .45, .50), .22, .25)
    P = empty((.14, -.1, .94), (84, 0, -16)); slab(1.18, .98, .44, .13, brass, P, (0, 0, 0), .05); slab(1.0, .80, .012, .09, steel, P, (0, 0, .224), .005)
    cyl(.175, .05, (0, .05, .236), brass, P, bev=.012); cyl(.095, .02, (0, .075, .262), black, P, bev=.004); box((.062, .20, .02), (0, -.035, .262), black, P, .004)
    for x in (-.40, .40):
        for y in (-.31, .31): cyl(.032, .02, (x, y, .235), steel, P, bev=.006, N=32)
    c = D.curves.new('s', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .098; c.bevel_resolution = 12; sp = c.splines.new('POLY'); pts = [(.36, .40, 0), (.36, .66, 0)] + [(.36 * math.cos(math.radians(a)), .66 + .38 * math.sin(math.radians(a)), 0) for a in range(5, 180, 5)] + [(-.36, .66, 0), (-.36, .40, 0)]; sp.points.add(len(pts) - 1)
    for q, a in zip(sp.points, pts): q.co = (*a, 1)
    o = D.objects.new('s', c); bpy.context.scene.collection.objects.link(o); c.materials.append(steel); o.parent = P
    def link(loc, rot):
        c = D.curves.new('l', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .062; c.bevel_resolution = 8; sp = c.splines.new('POLY'); q = []
        for a in range(0, 360, 10): r = math.radians(a); q.append((.135 * math.cos(r), .135 * math.sin(r) + (.12 if math.sin(r) >= 0 else -.12), 0))
        sp.points.add(len(q) - 1)
        for u, a in zip(sp.points, q): u.co = (*a, 1)
        sp.use_cyclic_u = True; o = D.objects.new('l', c); bpy.context.scene.collection.objects.link(o); c.materials.append(chain); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]
    for i in range(-7, 8): x = .12 + i * .335; link((x, .12, 1.88 + .035 * i * i * .55), (90 if i % 2 else 0, 90 + i * 4.4 * -1, 0) if i % 2 else (0, 90 - i * 4.4, 0))
    point((.1, -.9, .5), 8, (.2, .55, 1), .3); embers(130, glow('em', (.15, .5, 1), 18)); floor((.009, .011, .016)); wall((.010, .028, .070))
    area((-3.2, -3.0, 3.4), (.1, 0, 1), 1.6, 190, (.85, .92, 1), 3); area((3.0, -2.4, 2.4), (.1, 0, 1), .6, 110, (1, .93, .84), 3); area((3.0, 1.8, 2.0), (0, 0, 1), 1.2, 340, (.12, .42, 1), 3); area((-3.0, 1.8, 1.6), (0, 0, 1), 1.0, 220, (.1, .4, 1), 3, False); area((.4, 2.4, 3.4), (.2, 5, 1.5), 1.2, 330, (.08, .3, 1), None, False); area((-1.2, -5.2, 2.6), (0, 0, 1), 2.4, 130, (1, .97, .94), 1.2)
    shoot(out, prev, tall=tall, at=(-.42, -3.55, .86), to=(-.68, 0, 1.12), focus=3.25, fstop=2.6)
