from kit import *
# A row of glass candles that crash or climb, with a thick arrow through them.
def make(out, prev, tall, mood='crash'):
    start(17); down = mood == 'crash'; hue = (1, .03, .02) if down else (.05, 1, .22)
    m, t, p = mat('bar'); p.inputs['Base Color'].default_value = (*[c * .6 + .01 for c in hue], 1); p.inputs['Roughness'].default_value = .12; p.inputs['Metallic'].default_value = .35; p.inputs['Coat Weight'].default_value = 1; p.inputs['Emission Color'].default_value = (*hue, 1); p.inputs['Emission Strength'].default_value = .30
    dark = metal('dark', (.10, .11, .13), .28, .15); steel = metal('steel', (.75, .77, .8), .16, .12); arrow = metal('arrow', (.95, .10, .07) if down else (.16, .85, .30), .20, .12, (.25, .01, .01) if down else (.01, .18, .05))
    tops = [2.15, 1.80, 1.95, 1.35, 1.05, .62] if down else [.55, .80, .70, 1.15, 1.45, 2.05]
    for i, h in enumerate(tops):
        x = -.72 + i * .40; y = -.05 + i * (-.10 if down else .02); odd = (i == 2); body = max(.32, h * .42)
        box((.27, .27, body), (x, y, h - body / 2), dark if odd else m, None, .025); cyl(.018, body + .5, (x, y, h - body / 2), steel, None, (0, 0, 0), .003, 24)
    pts = [(-1.05, 2.45), (-.35, 1.98), (-.05, 2.12), (.45, 1.42), (.72, 1.55), (1.24, .62)] if down else [(-1.05, .42), (-.45, .92), (-.15, .74), (.38, 1.42), (.62, 1.28), (1.12, 2.10)]
    c = D.curves.new('a', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .062; c.bevel_resolution = 8; c.use_fill_caps = True; sp = c.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for q, (x, z) in zip(sp.points, pts): q.co = (x, -.62, z, 1)
    o = D.objects.new('a', c); bpy.context.scene.collection.objects.link(o); c.materials.append(arrow)
    for x, z in pts[1:-1]: ball(.064, (x, -.62, z), arrow)
    (x0, z0), (x1, z1) = pts[-2], pts[-1]; a = math.atan2(z1 - z0, x1 - x0); bpy.ops.mesh.primitive_cone_add(vertices=64, radius1=.20, radius2=0, depth=.40); h = bpy.context.object; h.location = (x1 + .12 * math.cos(a), -.62, z1 + .12 * math.sin(a)); h.rotation_euler = (0, math.pi / 2 - a, 0); put(h, arrow); bevel(h, .012)
    if down:
        for _ in range(70): d = random.uniform(0, 1.0); g = random.uniform(-3.0, .1); chunk((1.30 + d * math.cos(g) * .8, -.62 + random.uniform(-.5, .5), .06 + abs(d * math.sin(g)) * .8), random.choice([.012, .02, .03, .05]), dark)
        point((1.45, -.75, .35), 22, hue, .1)
    embers(150, glow('em', (1, .18, .03) if down else (.3, 1, .4), 20)); floor((.012, .010, .011)); wall((.05, .012, .014) if down else (.010, .045, .024))
    side = (1, .10, .05) if down else (.1, 1, .35)
    area((-3.2, -3.2, 3.6), (0, 0, 1), 1.6, 210, (.82, .91, 1), 3); area((3.0, -2.6, 2.6), (.2, 0, 1), .6, 120, (1, .94, .86), 3); area((3.0, 1.8, 2.0), (0, 0, 1), 1.2, 260, side, 3); area((-3.0, 1.8, 1.6), (0, 0, 1), 1.0, 170, side, 3, False); area((.4, 2.4, 3.6), (.2, 5, 1.5), 1.2, 260, side, None, False); area((-1.2, -5.2, 2.6), (0, 0, 1), 2.4, 120, (1, .97, .94), 1.2)
    shoot(out, prev, tall=tall, at=(-.50, -4.95, .88), to=(-.68, 0, 1.24) if down else (-.62, 0, 1.30), focus=4.45, fstop=3.0)
