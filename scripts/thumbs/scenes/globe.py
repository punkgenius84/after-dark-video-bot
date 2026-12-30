from kit import *
import os
# The world at night with light lines round it: news and big changes. The land is made up of dots from a public-domain outline in land.txt.
def make(out, prev, tall):
    start(15); sea = metal('sea', (.012, .035, .085), .16, .06, (.01, .02, .05), .02); lit = glow('lit', (.35, .75, 1), 4.5); ring = glow('ring', (1, .55, .15), 9); chrome = metal('c', (.7, .73, .78), .14, .1)
    G = empty((.20, 0, 1.12), (30, 0, -4)); R = .80; ball(R, (0, 0, 0), sea, G); rows = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'land.txt')).read().split('\n'); n = len(rows); v = []; f = []
    for i, row in enumerate(rows):
        la = math.radians(90 - (i + .5) * 180 / n); step = max(1, round(1 / max(.12, math.cos(la))))
        for k in range(0, len(row), step):
            if row[k] != '#': continue
            lo = math.radians(-180 + (k + .5) * 360 / len(row)); c = Vector((math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la))); e = Vector((-math.sin(lo), math.cos(lo), 0)); u = c.cross(e); b = len(v); q = c * (R + .006); s = .0125
            v += [tuple(q + s * (math.cos(a) * e + math.sin(a) * u)) for a in [math.pi * j / 3 for j in range(6)]]; f.append(tuple(range(b, b + 6)))
    mesh('land', v, f, lit, G)
    for tilt, r in ((22, 1.00), (-34, .94)):
        T = empty((.20, 0, 1.12), (tilt, tilt * .5, 0)); bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=.007, major_segments=240, minor_segments=10); o = bpy.context.object; put(o, ring, T)
        for a in (20, 140, 250): ball(.024, (r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), 0), ring, T)
    embers(150, glow('em', (.3, .65, 1), 16)); floor((.008, .010, .015)); wall((.008, .024, .062))
    area((-3.2, -3.0, 3.4), (.1, 0, 1.1), 1.6, 150, (.8, .9, 1), 3); area((3.0, 1.8, 2.4), (.2, 0, 1.1), 1.2, 520, (.15, .5, 1), 3); area((-3.0, 1.8, 1.6), (.2, 0, 1), 1.0, 300, (.15, .45, 1), 3, False); area((.4, 2.4, 3.6), (.2, 5, 1.6), 1.2, 330, (.08, .30, 1), None, False)
    shoot(out, prev, tall=tall, at=(-.42, -3.75, 1.0), to=(-.70, 0, 1.14), focus=3.0, fstop=3.5)
