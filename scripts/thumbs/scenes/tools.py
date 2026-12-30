from kit import *
# Two big gears and a wrench: how to do it, how it works.
def gear(R, n, h, m, hub, loc, turn):
    G = empty(loc, (90, 0, turn)); v = []; N = n * 8
    for z in (-h / 2, h / 2):
        for i in range(N): a = 2 * math.pi * i / N; k = i % 8; r = R if k in (1, 2, 3) else R * .86 if k in (5, 6, 7) else R * (.935 if k == 4 else .93); v.append((r * math.cos(a), r * math.sin(a), z))
    f = [tuple(range(N - 1, -1, -1)), tuple(range(N, 2 * N))] + [(i, (i + 1) % N, (i + 1) % N + N, i + N) for i in range(N)]; o = mesh('g', v, f, m, G); bevel(o, .010)
    lathe([(R * .40, h / 2 - .001), (R * .72, h / 2 - .001), (R * .70, h / 2 + .012), (R * .42, h / 2 + .012)], hub, G, 160); cyl(R * .24, h + .10, (0, 0, .02), hub, G, bev=.02); cyl(R * .12, .03, (0, 0, h / 2 + .085), solid('hole', (.01, .01, .012), .3), G, bev=.006)
    for k in range(6): a = math.radians(60 * k + 12); cyl(R * .055, .05, (R * .56 * math.cos(a), R * .56 * math.sin(a), h / 2 + .02), m, G, bev=.008, N=6)
    return G
def make(out, prev, tall):
    start(9); steel = metal('steel', (.56, .60, .66), .20, .14); orange = metal('orange', (.95, .34, .04), .22, .12, (.25, .06, .01)); dark = metal('dark', (.15, .16, .18), .28, .15); chrome = metal('chrome', (.86, .88, .92), .10, .08)
    gear(.74, 14, .22, orange, dark, (.42, .10, 1.34), 4); gear(.52, 10, .22, steel, dark, (-.55, .04, .66), 12)
    W = empty((-.02, -.40, .98), (90, 38, 0)); shape = []
    for a in range(48, 313, 6): shape.append((.235 * math.cos(math.radians(a + 90)) , .235 * math.sin(math.radians(a + 90)) + .86))
    jaw = [(-.11, 1.12), (-.11, .86), (-.055, .775), (.055, .775), (.11, .86), (.11, 1.12)]
    pts = [p for p in reversed(shape)]; pts = pts + jaw if pts[-1][0] < 0 else pts + jaw[::-1]; n = len(pts); h = .11
    o = mesh('w', [(x, y, -h / 2) for x, y in pts] + [(x, y, h / 2) for x, y in pts], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)], chrome, W); fix(o); bevel(o, .014)
    box((.17, 1.35, .085), (0, .02, 0), chrome, W, .03); box((.075, 1.0, .10), (0, .02, 0), dark, W, .01); lathe([(.11, -.055), (.21, -.055), (.225, -.04), (.225, .04), (.21, .055), (.11, .055)], chrome, empty((0, -.80, 0), (0, 0, 0), W), 96)
    embers(120, glow('em', (1, .5, .15), 14)); floor((.011, .011, .013)); wall((.016, .035, .060))
    area((-3.2, -3.0, 3.4), (.1, 0, 1.1), 1.6, 200, (.85, .93, 1), 3); area((3.0, -2.4, 2.4), (.1, 0, 1.1), .6, 140, (1, .93, .84), 3); area((3.0, 1.8, 2.0), (0, 0, 1), 1.2, 320, (1, .5, .15), 3); area((-3.0, 1.8, 1.6), (0, 0, 1), 1.0, 260, (.15, .5, 1), 3, False); area((.4, 2.4, 3.6), (.2, 5, 1.6), 1.2, 300, (.10, .36, 1), None, False); area((-1.2, -5.2, 2.6), (0, 0, 1.1), 2.4, 160, (1, .97, .94), 1.2)
    shoot(out, prev, tall=tall, at=(-.52, -4.0, .92), to=(-.78, 0, 1.14), focus=3.75, fstop=3.2)
