from kit import *
import os
# A laptop taken over: red code on the screen, a skullless warning, a broken lock on the keys.
def make(out, prev, tall):
    start(6); alu = metal('alu', (.20, .21, .23), .30, .08, (.05, .05, .05), .05); black = solid('black', (.008, .008, .010), .30, 0, .3); keys = solid('keys', (.012, .012, .014), .42, 0, .2); lit = screen('scr', os.environ['SCREENS'] + '/hacked.png', 2.0); red = glow('red', (1, .04, .03), 5); steel = metal('st', (.80, .82, .86), .14, .1)
    L = empty((.28, 0, .06), (0, 0, -24)); slab(2.0, 1.36, .075, .08, alu, L, (0, 0, 0), .014); slab(1.78, .70, .004, .02, black, L, (0, .22, .0385), 0); slab(.62, .40, .004, .03, black, L, (0, -.42, .0385), 0)
    for r in range(5):
        for k in range(14):
            if r == 4 and 3 < k < 9:
                if k == 4: slab(.62, .105, .020, .018, keys, L, (-.0, .22 - .28 + .0, .048), .004)
                continue
            x = -.81 + k * .1246; y = .50 - r * .14; slab(.104, .115, .020, .016, keys, L, (x, y, .048), .004)
            if (r, k) in ((1, 3), (2, 6), (0, 9), (3, 10), (1, 11)): slab(.112, .123, .004, .016, red, L, (x, y, .0405), 0)
    S = empty((0, .66, .03), (104, 0, 0), L); slab(2.0, 1.34, .045, .06, alu, S, (0, .67, 0), .010); slab(1.93, 1.27, .004, .04, black, S, (0, .67, .0235), 0); w, h = 1.86, 1.16
    s = mesh('scr', [(-w / 2, .67 - h / 2, .0265), (w / 2, .67 - h / 2, .0265), (w / 2, .67 + h / 2, .0265), (-w / 2, .67 + h / 2, .0265)], [(0, 1, 2, 3)], lit, S); uv = s.data.uv_layers.new(name='u')
    for l in s.data.loops: v = s.data.vertices[l.vertex_index].co; uv.data[l.index].uv = (v.x / w + .5, (v.y - .67) / h + .5)
    point((.2, -.55, .75), 20, (1, .06, .05), .3); bits = solid('bits', (.02, .02, .022), .2, 0, .6)
    for _ in range(60): chunk((random.uniform(-1.6, 1.8), random.uniform(-1.6, .3), .014), random.uniform(.008, .03), bits)
    embers(130, glow('em', (1, .08, .05), 18)); floor((.010, .008, .009)); wall((.045, .008, .012))
    area((-3.0, -3.0, 3.6), (.2, 0, .6), 1.6, 130, (.75, .86, 1), 3); area((3.2, -1.6, 2.6), (.3, 0, .6), .7, 150, (.8, .9, 1), 3); area((2.8, 2.2, 2.0), (.2, 0, .8), 1.2, 330, (1, .07, .06), 3); area((-2.6, 2.0, 2.0), (.2, 0, .8), 1, 250, (1, .05, .07), 3, False); area((.4, 2.6, 3.4), (.3, 5, 1.3), 1.2, 330, (1, .05, .06), None, False)
    shoot(out, prev, tall=tall, at=(-.40, -3.35, 1.62), to=(-.52, .1, .70), focus=3.2, fstop=3.2)
