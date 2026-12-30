from kit import *
import os
FONT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'Anton.ttf')
# A twin-bell alarm clock, nearly at the hour: running out of time.
def make(out, prev, tall):
    start(12); red = metal('red', (.80, .03, .03), .16, .10, (.2, .01, .01)); chrome = metal('chrome', (.86, .88, .92), .10, .08); face = solid('face', (.88, .86, .80), .35); black = solid('black', (.012, .012, .014), .35, 0, .5); hand = glow('hand', (1, .05, .03), 2.2)
    C = empty((.18, -.1, .92), (90, 0, -14)); lathe([(0, -.24), (.60, -.24), (.70, -.18), (.72, .10), (.70, .15), (.66, .17), (.64, .13), (0, .13)], red, C, 192); lathe([(.60, .13), (.70, .13), (.725, .16), (.715, .19), (.66, .20), (.615, .165)], chrome, C, 192); cyl(.63, .01, (0, 0, .136), face, C, bev=0, N=160)
    for k in range(60):
        a = math.radians(6 * k); big = k % 5 == 0; e = empty((0, 0, 0), (0, 0, 6 * k), C); box((.026 if big else .009, .085 if big else .04, .008), (0, .56 - (.02 if big else 0), .145), black, e, 0)
    for s, a in (('12', 0), ('3', 90), ('6', 180), ('9', 270)): t = math.radians(a); words(s, .20, FONT, black, .006, C, (.415 * math.sin(t), .415 * math.cos(t), .148), (0, 0, 0), .001)
    for ang, l, w in ((3, .30, .045), (30, .45, .032)): e = empty((0, 0, 0), (0, 0, ang), C); box((w, l, .014), (0, l / 2 - .03, .168), black, e, .004)
    e = empty((0, 0, 0), (0, 0, -118), C); box((.014, .60, .010), (0, .22, .186), hand, e, 0); cyl(.045, .03, (0, 0, .185), chrome, C, bev=.008, N=48)
    for s in (-1, 1):
        B = empty((s * .40, .78, -.03), (0, 0, -s * 27), C); e = empty((0, 0, 0), (-90, 0, 0), B); lathe([(0, .25), (.08, .245), (.17, .20), (.235, .12), (.27, .02), (.275, -.01), (.255, -.01), (.22, .10), (.15, .18), (0, .225)], chrome, e, 128); cyl(.022, .26, (0, 0, .10), chrome, e, bev=.004, N=32); ball(.04, (0, .0, .27), chrome, e)
        L = empty((s * .44, -.66, -.02), (0, 0, s * 26), C); e = empty((0, 0, 0), (90, 0, 0), L); lathe([(0, -.05), (.05, -.05), (.045, .10), (.055, .18), (.03, .24), (0, .24)], chrome, e, 64)
    c = D.curves.new('h', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .026; c.bevel_resolution = 8; sp = c.splines.new('POLY'); q = [(.30 * math.cos(math.radians(a)), .92 + .30 * math.sin(math.radians(a)), -.03) for a in range(20, 161, 5)]; sp.points.add(len(q) - 1)
    for u, a in zip(sp.points, q): u.co = (*a, 1)
    o = D.objects.new('h', c); bpy.context.scene.collection.objects.link(o); c.materials.append(chrome); o.parent = C
    embers(150, glow('em', (1, .16, .05), 18)); floor((.012, .009, .010)); wall((.050, .010, .012))
    area((-3.2, -3.0, 3.4), (.1, 0, 1), 1.6, 190, (.85, .92, 1), 3); area((3.0, -2.4, 2.4), (.1, 0, 1), .6, 120, (1, .93, .84), 3); area((3.0, 1.8, 2.0), (0, 0, 1), 1.2, 300, (1, .14, .06), 3); area((-3.0, 1.8, 1.6), (0, 0, 1), 1.0, 220, (1, .10, .06), 3, False); area((.4, 2.4, 3.6), (.2, 5, 1.6), 1.2, 330, (1, .10, .06), None, False); area((-1.2, -5.2, 2.6), (0, 0, 1), 2.4, 110, (1, .97, .94), 1.2)
    shoot(out, prev, tall=tall, at=(-.44, -3.75, .90), to=(-.72, 0, 1.12), focus=3.45, fstop=3.0)
