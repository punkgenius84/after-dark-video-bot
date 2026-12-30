from kit import *
def make(out, prev, tall):
    start(21); gold = metal('gold', (1.0, .66, .24), .14, .06, (.4, .2, .05)); steel = metal('lid', (.52, .60, .74), .20, .05, (.2, .2, .22), .16); pcb = solid('pcb', (.004, .012, .022), .42, 0, 0, .15); blackp = solid('pkg', (.010, .012, .016), .35, 0, .3, .25)
    blue = glow('blue', (.03, .42, 1), 16); core = glow('core', (.10, .62, 1), 34); board = empty((.25, .2, .62), (52, 0, 0)); B = empty((0, 0, 0), (0, 0, 28), board)
    slab(6.4, 5.4, .06, .1, pcb, B, (0, 0, -.12))
    slab(1.72, 1.72, .10, .06, blackp, B, (0, 0, -.03)); slab(1.36, 1.36, .09, .10, steel, B, (0, 0, .055), .02); slab(.80, .80, .02, .04, blackp, B, (0, 0, .102), .004)
    # the lit heart: rings and points, like a drawing of a qubit
    for r, w in ((.335, .012), (.235, .010), (.13, .012)): lathe([(r - w, .112), (r + w, .112), (r + w, .126), (r - w, .126)], core, B, 128)
    ball(.055, (0, 0, .125), core, B)
    for i in range(6): a = math.radians(60 * i + 15); ball(.026, (.335 * math.cos(a), .335 * math.sin(a), .122), core, B); box((.205, .008, .010), (.235 * math.cos(a), .235 * math.sin(a), .117), core, B, 0, (0, 0, math.degrees(a)))
    n = 17
    for s in range(4):
        e = empty((0, 0, 0), (0, 0, 90 * s), B)
        for i in range(n):
            y = (i - (n - 1) / 2) * .092; box((.20, .040, .022), (.93, y, -.050), gold, e, .005); L = .30 + (1 - abs(y) / .76) * 1.15; lit = random.random() < .62; m = blue if lit else gold; k = (.55 if y > 0 else -.55) * (abs(y) / .75 + .15)
            box((L, .013 if lit else .017, .012), (1.03 + L / 2, y, -.086), m, e, 0); q = random.uniform(.45, 1.1); box((q * 1.02, .013 if lit else .017, .012), (1.03 + L + q * .707 / 2, y + (1 if y >= 0 else -1) * q * .707 / 2, -.086), m, e, 0, (0, 0, 45 if y >= 0 else -45))
            cyl(.026, .014, (1.03 + L + q * .72, y + (1 if y >= 0 else -1) * q * .72, -.085), m, e, bev=0, N=24)
    parts = solid('cap', (.05, .035, .022), .4); tin = metal('tin', (.8, .8, .82), .2, .05)
    for _ in range(90):
        x, y = random.uniform(-3, 3), random.uniform(-2.5, 2.5)
        if abs(x) < 1.15 and abs(y) < 1.15: continue
        r = random.choice([0, 90]); box((.10, .055, .045), (x, y, -.065), parts, B, .006, (0, 0, r)); d = .05; 
        for sd in (-1, 1): box((.022, .057, .047), (x + (sd * d if r == 0 else 0), y + (sd * d if r else 0), -.065), tin, B, .004, (0, 0, r))
    # a padlock, broken open by it
    lock = empty((.44, -.50, 1.40), (78, -14, -20)); lb = metal('lockbody', (.95, .60, .17), .15, .14, (.3, .14, .03)); slab(.74, .60, .27, .09, lb, lock, (0, 0, 0), .03); cyl(.082, .02, (0, .03, .138), blackp, lock, bev=.004); box((.052, .20, .02), (0, -.07, .138), blackp, lock, .004)
    sh = empty((0, .30, 0), (0, 0, 0), lock); c = D.curves.new('sh', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .058; c.bevel_resolution = 10; sp = c.splines.new('POLY'); pts = [(.22, -.10, 0), (.22, .24, 0)] + [(.22 * math.cos(math.radians(a)), .24 + .24 * math.sin(math.radians(a)), 0) for a in range(6, 180, 6)] + [(-.22, .24, 0), (-.22, .16, 0)]; sp.points.add(len(pts) - 1)
    for q, a in zip(sp.points, pts): q.co = (*a, 1)
    o = D.objects.new('sh', c); bpy.context.scene.collection.objects.link(o); c.use_fill_caps = True; c.materials.append(steel); o.parent = sh; sh.rotation_euler = (0, math.radians(-26), math.radians(-13)); sh.location = (.03, .335, 0)
    for _ in range(26): chunk((.10 + random.uniform(-.5, .4), -.45 + random.uniform(-.3, .2), 1.75 + random.uniform(-.2, .5)), random.uniform(.008, .026), lb)
    point((.25, -.25, .98), 26, (.12, .55, 1), .15); point((.25, .1, .75), 10, (.2, .6, 1), .1)
    embers(140, glow('em', (.10, .50, 1), 18)); wall((.010, .030, .070), 6)
    area((-3.2, -2.6, 3.8), (.2, 0, 1), 1.6, 120, (.35, .62, 1), 3); area((3.2, -2.2, 3.0), (.3, 0, 1.2), .7, 170, (1, .82, .62), 3); area((2.4, 2.6, 3.0), (.2, 0, 1), 1.4, 300, (.10, .40, 1), 3); area((-1.0, -5.0, 2.8), (.3, 0, 1.2), 2.0, 70, (.45, .68, 1), 1.2)
    shoot(out, prev, tall=tall, at=(-.46, -3.75, 1.62), to=(-.74, 0, 1.24), focus=3.45, fstop=2.2, world=(.008, .016, .035))
