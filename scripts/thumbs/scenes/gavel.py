from kit import *
def make(out, prev, tall):
    start(9); w = wood('mahogany', (.035, .007, .003), (.23, .055, .018), .2); brass = metal('brass', (.95, .62, .22), .16); chip = wood('chip', (.12, .035, .012), (.45, .20, .08), .6)
    g = empty((.22, 0, .93), (0, 20, -24))
    # head: along x. The handle goes back and to the right.
    head = lathe([(0, -.62), (.31, -.62), (.355, -.595), (.36, -.52), (.335, -.47), (.30, -.44), (.29, -.40), (.335, -.35), (.36, -.25), (.365, 0), (.36, .25), (.335, .35), (.29, .40), (.30, .44), (.335, .47), (.36, .52), (.355, .595), (.31, .62), (0, .62)], w, g)
    for z in (-.42, .42): lathe([(.27, z - .045), (.318, z - .04), (.325, z), (.318, z + .04), (.27, z + .045)], brass, g)
    lathe([(.30, -.09), (.372, -.085), (.382, -.06), (.382, .06), (.372, .085), (.30, .09)], brass, g)
    h = empty((0, 0, 0), (0, 90, 0), g); lathe([(0, .3), (.075, .3), (.085, .42), (.105, .5), (.07, .56), (.062, .8), (.075, 1.4), (.10, 1.9), (.115, 2.1), (.09, 2.2), (.12, 2.26), (.10, 2.38), (0, 2.4)], w, h, 96)
    # the block it hits, split by the blow
    for side, dx, rot in ((-1, -.035, 3.2), (1, .045, -4.0)):
        b = empty((.02 + dx, -.05, 0), (0, rot, 0)); half = lathe([(0, 0), (.80, 0), (.83, .03), (.83, .10), (.78, .145), (.74, .16), (.74, .215), (.70, .245), (0, .245)], w, b, 256)
        c = box((3, 3, 2), (side * -1.5, 0, 0), chip, b, 0)
        active(c); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.subdivide(number_cuts=26); bpy.ops.object.mode_set(mode='OBJECT')
        for v in c.data.vertices:
            if abs(v.co.x - side * 1.5) < .01: v.co.x += .05 * math.sin(v.co.y * 9) + .035 * math.sin(v.co.y * 27 + 1) + .02 * math.sin(v.co.z * 21)
        m = half.modifiers.new('cut', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = c; m.solver = 'EXACT'; c.hide_render = True
    hot = glow('hot', (1, .33, .05), 26); core = box((.07, 1.36, .05), (.02, -.05, .06), hot, None, 0)
    point((.0, -.45, .42), 34, (1, .5, .16), .06); point((.1, .2, .4), 16, (1, .45, .12), .08)
    for _ in range(80):
        a = random.uniform(0, 6.28); d = random.uniform(.25, 1.5); chunk((.05 + d * math.cos(a), -.1 + d * math.sin(a) * .8, .25 + random.uniform(0, 1.0) * (1.4 - d * .7)), random.choice([.012, .018, .026, .04]), chip)
    for _ in range(50): chunk((random.uniform(-1.6, 1.5), random.uniform(-1.4, .6), .015), random.uniform(.010, .035), chip)
    embers(120, glow('em', (1, .33, .05), 22))
    floor((.010, .011, .016)); wall((.018, .026, .055))
    area((-3.2, -3.0, 3.6), (0, 0, 1), 1.6, 230, (.80, .90, 1), 3); area((2.9, -2.6, 2.4), (0, 0, 1), .6, 95, (1, .93, .85), 3); area((3.0, 1.8, 2.2), (0, 0, 1.1), 1.2, 300, (.25, .45, 1), 3); area((-3.0, 1.8, 1.8), (0, 0, 1), 1.0, 200, (.2, .4, 1), 3, False)
    area((.6, 2.4, 3.6), (.4, 5, 1.6), 1.2, 260, (.15, .32, 1), None, False); area((-1.2, -5.2, 3.0), (0, 0, 1.0), 2.4, 190, (1, .95, .9), 1.2)
    shoot(out, prev, tall=tall, at=(-.36, -3.05, .66), to=(-.62, 0, .82), focus=2.85, fstop=2.6)
