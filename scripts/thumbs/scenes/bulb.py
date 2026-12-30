from kit import *
# A light bulb about to go: for ideas, science and how things work.
def make(out, prev, tall):
    start(2); m, t, p = mat('glass'); p.inputs['Transmission Weight'].default_value = 1; p.inputs['Roughness'].default_value = 0; p.inputs['IOR'].default_value = 1.12; p.inputs['Base Color'].default_value = (1, .97, .92, 1); p.inputs['Coat Weight'].default_value = 1
    brass = metal('brass', (.92, .66, .30), .18, .15); dark = solid('d', (.02, .02, .022), .3); wire = glow('w', (1, .42, .08), 90); steel = metal('s', (.7, .7, .72), .2, .1)
    B = empty((.16, 0, 1.02), (0, 14, 0)); prof = [(0, 1.08), (.14, 1.07), (.30, 1.02), (.45, .92), (.56, .77), (.60, .58), (.575, .40), (.50, .22), (.40, .05), (.31, -.12), (.255, -.28), (.24, -.36)]; inner = [(r - .014 if r else 0, z - .014) for r, z in reversed(prof)]; lathe(prof + inner, m, B, 192)
    scr = [(.0, -.92), (.09, -.92), (.13, -.86)]; z = -.84
    while z < -.40: scr += [(.215, z), (.245, z + .03), (.215, z + .06)]; z += .072
    lathe(scr + [(.265, -.40), (.275, -.33), (.25, -.30), (0, -.30)], brass, B, 160); cyl(.10, .06, (0, 0, -.93), dark, B, bev=.02)
    lathe([(0, -.30), (.10, -.30), (.085, -.1), (.05, .12), (.03, .18), (0, .19)], solid('stem', (.35, .33, .3), .1, 0, 1), B, 64)
    for s in (-1, 1): 
        c = D.curves.new('r', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .009; sp = c.splines.new('POLY'); q = [(s * .03, 0, .1), (s * .06, 0, .3), (s * .20, 0, .62)]; sp.points.add(2)
        for u, a in zip(sp.points, q): u.co = (*a, 1)
        o = D.objects.new('r', c); bpy.context.scene.collection.objects.link(o); c.materials.append(steel); o.parent = B
    c = D.curves.new('f', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .0085; c.bevel_resolution = 4; sp = c.splines.new('POLY'); q = [(-.20 + .40 * i / 240, .028 * math.sin(i * .62), .62 + .10 * math.sin(math.pi * i / 240) + .028 * math.cos(i * .62)) for i in range(241)]; sp.points.add(240)
    for u, a in zip(sp.points, q): u.co = (*a, 1)
    o = D.objects.new('f', c); bpy.context.scene.collection.objects.link(o); c.materials.append(wire); o.parent = B
    point((.30, 0, 1.68), 46, (1, .55, .18), .1); embers(180, glow('em', (1, .48, .10), 18)); floor((.010, .010, .013)); wall((.020, .030, .055))
    area((-3.0, -2.8, 3.2), (.1, 0, 1.1), .9, 170, (.75, .87, 1), 3); area((3.0, -1.6, 2.6), (.1, 0, 1.1), .5, 170, (.85, .93, 1), 3); area((3.0, 1.8, 2.0), (0, 0, 1), 1.2, 200, (.25, .5, 1), 3); area((-3.0, 1.8, 1.6), (0, 0, 1), 1.0, 150, (.2, .45, 1), 3, False); area((.4, 2.4, 3.4), (.2, 5, 1.5), 1.2, 240, (.14, .32, 1), None, False)
    shoot(out, prev, tall=tall, at=(-.40, -3.45, .98), to=(-.64, 0, 1.12), focus=3.35, fstop=2.8)
