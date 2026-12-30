from kit import *
import os
# A stack of official papers with a red stamp coming down: rules, taxes, new laws.
def make(out, prev, tall):
    start(14); page = solid('page', (.80, .78, .73), .7); brass = metal('brass', (.92, .62, .24), .16, .14, (.28, .13, .03)); wd = wood('wd', (.09, .025, .012), (.30, .10, .04)); rub = solid('rub', (.28, .01, .012), .5); art = screen('art', os.environ['SCREENS'] + '/paper.png', .55)
    for i in range(26): e = empty((.22 + random.uniform(-.03, .03), .1 + random.uniform(-.03, .03), .012 + i * .0125), (0, 0, -20 + random.uniform(-4, 4))); slab(1.62, 2.02, .010, .01, page, e, (0, 0, 0), 0)
    P = empty((.22, .1, .345), (0, 0, -20)); w, h = 1.62, 2.02; slab(w, h, .010, .01, page, P, (0, 0, -.006), 0); s = mesh('p', [(-w / 2, -h / 2, .0005), (w / 2, -h / 2, .0005), (w / 2, h / 2, .0005), (-w / 2, h / 2, .0005)], [(0, 1, 2, 3)], art, P); uv = s.data.uv_layers.new(name='u')
    for l in s.data.loops: v = s.data.vertices[l.vertex_index].co; uv.data[l.index].uv = (v.x / w + .5, v.y / h + .5)
    S = empty((.66, -.22, .80), (8, 16, -14)); box((.98, .46, .075), (0, 0, -.15), rub, S, .012); box((1.04, .52, .12), (0, 0, -.05), wd, S, .03); lathe([(0, 0), (.20, 0), (.21, .03), (.14, .06), (.12, .08)], brass, S, 128); lathe([(.12, .08), (.085, .14), (.075, .24), (.10, .36), (.155, .47), (.18, .58), (.165, .69), (.10, .77), (0, .79)], wd, S, 128)
    embers(130, glow('em', (1, .30, .08), 16)); floor((.012, .010, .009)); wall((.045, .020, .012))
    area((-3.2, -3.0, 3.4), (.1, 0, .8), 1.6, 170, (.88, .94, 1), 3); area((3.0, -2.4, 2.6), (.1, 0, .8), .6, 120, (1, .92, .82), 3); area((3.0, 1.8, 2.0), (0, 0, .8), 1.2, 300, (1, .30, .10), 3); area((-3.0, 1.8, 1.6), (0, 0, .8), 1.0, 200, (1, .28, .08), 3, False); area((.4, 2.4, 3.6), (.2, 5, 1.6), 1.2, 330, (1, .24, .07), None, False); area((-1.2, -5.2, 2.6), (0, 0, .8), 2.4, 90, (1, .97, .94), 1.2)
    shoot(out, prev, tall=tall, at=(-.44, -3.5, 1.55), to=(-.68, 0, .84), focus=3.4, fstop=3.2)
