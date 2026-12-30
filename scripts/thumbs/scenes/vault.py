from kit import *
def make(out, prev, tall):
    start(12); steel = metal('steel', (.62, .65, .70), .20, .12); dark = metal('dark', (.12, .13, .155), .30, .2); shiny = metal('shiny', (.90, .92, .95), .12, .08); gold = metal('gold', (1.0, .62, .16), .13, .10, (.35, .16, .03)); brass = metal('brass', (.95, .62, .22), .18)
    # the wall with its round hole, and the lit room behind
    frame = empty((.30, .30, 1.18), (90, 0, 0)); lathe([(1.10, -.55), (1.10, .10), (1.13, .13), (1.30, .13), (1.33, .10), (1.33, .05), (9, .05), (9, -.55)], dark, frame, 256); lathe([(1.36, .04), (1.40, .10), (1.46, .10), (1.50, .04)], steel, frame)
    for i in range(24): a = 2 * math.pi * i / 24; cyl(.030, .05, (1.215 * math.cos(a), 1.215 * math.sin(a), .14), steel, frame, bev=.008, N=24)
    # the door: swung open to the right
    hinge = empty((1.50, .12, 1.18), (0, 0, 131)); door = empty((-1.16, 0, 0), (90, 0, 0), hinge)
    lathe([(0, -.24), (.93, -.24), (.95, -.22), (1.0, -.12), (1.0, -.02), (1.07, .0), (1.07, .10), (1.04, .13), (.92, .13), (.90, .10), (.86, .10), (.84, .13), (0, .13)], steel, door, 256)
    lathe([(0, .12), (.80, .12), (.80, .15), (.78, .17), (.50, .17), (.48, .15), (0, .15)], dark, door, 256)
    for i in range(16): a = 2 * math.pi * (i + .5) / 16; cyl(.05, .34, (.97 * math.cos(a), .97 * math.sin(a), -.07), shiny, door, (0, 90, math.degrees(a)), .012, 40); cyl(.028, .05, (.665 * math.cos(a), .665 * math.sin(a), .17), brass, door, bev=.008, N=24)
    # the back of the door, which is what you see when it stands open: the works that push the bolts out
    lathe([(0, -.23), (.90, -.23), (.90, -.25), (.86, -.27), (.80, -.27), (.78, -.25), (0, -.25)], dark, door, 256); lathe([(0, -.24), (.27, -.24), (.27, -.33), (.24, -.35), (.13, -.35), (.12, -.37), (0, -.37)], brass, door, 128)
    for i in range(8): a = 2 * math.pi * (i + .5) / 8; cyl(.040, .62, (.55 * math.cos(a), .55 * math.sin(a), -.29), shiny, door, (0, 90, math.degrees(a)), .008, 40); box((.12, .16, .09), (.60 * math.cos(a), .60 * math.sin(a), -.285), brass, door, .012, (0, 0, math.degrees(a)))
    for i in range(24): a = 2 * math.pi * i / 24; cyl(.020, .04, (.84 * math.cos(a), .84 * math.sin(a), -.27), shiny, door, bev=.006, N=20)
    wheel = empty((0, 0, .34), (0, 0, 17), door); lathe([(.40, -.03), (.43, -.045), (.46, -.03), (.475, 0), (.46, .03), (.43, .045), (.40, .03), (.385, 0)], brass, wheel, 160)
    cyl(.10, .28, (0, 0, -.06), brass, wheel, bev=.02)
    for i in range(5): a = 72 * i; cyl(.028, .42, (.21 * math.cos(math.radians(a)), .21 * math.sin(math.radians(a)), 0), brass, wheel, (0, 90, a), .004, 32)
    # gold inside and spilling out
    def bar(loc, rot):
        o = box((.40, .17, .11), loc, gold, None, 0, rot)
        for v in o.data.vertices:
            if v.co.z > 0: v.co.x *= .84; v.co.y *= .72
        return bevel(o, .012)
    for row, (n, z) in enumerate(((4, .055), (3, .168), (2, .281), (1, .394))):
        for i in range(n): bar((-.02 + (i - (n - 1) / 2) * .43, -.62 + random.uniform(-.01, .01), z), (0, 0, random.uniform(-3, 3)))
    bar((-.98, -.95, .055), (0, 0, 32)); bar((.88, -1.08, .055), (0, 0, -24))
    def coin(loc, rot):
        e = empty(loc, rot); lathe([(0, -.012), (.10, -.012), (.105, -.008), (.105, .012), (.10, .016), (.09, .016), (.088, .010), (0, .010)], gold, e, 64, .003, 1)
    for _ in range(46): d = random.uniform(.2, 1.35); a = random.uniform(-3.0, .1); coin((.0 + d * math.cos(a) * 1.15, -.75 + d * math.sin(a) * .62, random.uniform(.014, .05)), (random.uniform(-14, 14), random.uniform(-14, 14), random.uniform(0, 360)))
    inside = solid('inside', (.30, .17, .05), .6); bpy.ops.mesh.primitive_plane_add(size=6, location=(.3, 2.8, 1.2), rotation=(math.radians(90), 0, 0)); put(bpy.context.object, inside)
    for r in range(5):
        for i in range(7): o = box((.36, .3, .13), (-.75 + i * .38, 1.9, .55 + r * .30), gold, None, .012); 
        box((3.0, .5, .03), (.3, 1.95, .47 + r * .30), dark, None, .005)
    area((.3, 1.2, 2.6), (.3, 1.9, .9), 1.4, 190, (1, .72, .30), None, False); area((.3, .75, 1.3), (-.1, -2.5, .1), .9, 210, (1, .62, .20), None, False)
    embers(90, glow('em', (1, .55, .12), 14))
    floor((.014, .012, .010)); 
    area((-3.4, -3.0, 3.4), (.2, 0, 1.0), 1.6, 210, (.70, .84, 1), 3); area((.6, -4.2, 2.9), (2.1, -.8, 1.2), .9, 170, (.90, .95, 1), 3); area((-1.0, -5.0, 2.4), (.2, 0, 1), 2.0, 80, (1, .92, .82), 1.2)
    shoot(out, prev, tall=tall, at=(-.52, -4.75, 1.05), to=(-.46, 0, 1.10), lens=30, focus=4.5, fstop=3.0, world=(.012, .016, .026))
