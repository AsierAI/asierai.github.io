# -*- coding: utf-8 -*-
"""
Comprobación rápida del enrutado: reproduce en Python la misma lógica que js/app.js
(enganche a la arista más cercana + seguimiento de punteros padre hasta la EDAR)
y lanza varias rutas de prueba.
Uso:  python tools/test_route.py
"""
import json, math, os, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

txt = open(os.path.join(ROOT, "js", "caca-data.js"), encoding="utf-8").read()
data = json.loads(txt[txt.index("{"): txt.rindex(";")])
meta = data["meta"]; nodes = data["nodes"]; E = data["edges"]; names = meta["names"]
KX = 111320 * math.cos(math.radians(43.31)); KY = 110540

def dist_m(a, b): return math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY)

def seg_dist(p, a, b):
    px, py = p[0] * KX, p[1] * KY; ax, ay = a[0] * KX, a[1] * KY; bx, by = b[0] * KX, b[1] * KY
    dx, dy = bx - ax, by - ay; L2 = dx * dx + dy * dy
    if L2 == 0: return math.hypot(px - ax, py - ay), 0.0
    t = ((px - ax) * dx + (py - ay) * dy) / L2; t = max(0, min(1, t))
    qx, qy = ax + t * dx, ay + t * dy
    return math.hypot(px - qx, py - qy), t

def nearest_edge(pt):
    best = None
    for i in range(len(E["u"])):
        if E["dir"][i] == 0: continue
        pts = E["geom"][i]
        for j in range(len(pts) - 1):
            d, t = seg_dist(pt, pts[j], pts[j + 1])
            if best is None or d < best[0]: best = (d, i, j, t)
    return best

def route(lon, lat):
    d, ei, j, t = nearest_edge((lon, lat))
    pts = E["geom"][ei]; a, b = pts[j], pts[j + 1]
    snap = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    dr = E["dir"][ei]
    if dr == 1: seg = [snap] + pts[j + 1:]; cur = E["v"][ei]
    else: seg = [snap] + list(reversed(pts[:j + 1])); cur = E["u"][ei]
    path = [(ei, seg)]; guard = 0
    while nodes["parentEdge"][cur] != -1 and guard < 5000:
        pe = nodes["parentEdge"][cur]
        g = E["geom"][pe]
        path.append((pe, g if E["dir"][pe] == 1 else list(reversed(g))))
        cur = nodes["parentNode"][cur]; guard += 1
    total = sum(dist_m(s[k], s[k + 1]) for _, s in path for k in range(len(s) - 1))
    cols = []
    for pe, _ in path:
        if E["kind"][pe] == 0:
            nm = names[E["name"][pe]]
            if not cols or cols[-1] != nm: cols.append(nm)
    bridges = sum(1 for pe, _ in path if E["kind"][pe] == 2)
    return d, nodes["root"][cur], total, cols, bridges

TESTS = {
    "Donostia centro": (-1.9830, 43.3223), "Donostia Gros": (-1.9750, 43.3240),
    "Donostia Antiguo": (-2.0030, 43.3150), "Donostia Altza": (-1.9350, 43.3180),
    "Hernani": (-1.9750, 43.2665), "Astigarraga": (-1.9460, 43.2820),
    "Errenteria": (-1.9000, 43.3130), "Pasaia Donibane": (-1.9270, 43.3255),
    "Lezo": (-1.8990, 43.3210), "Oiartzun": (-1.8560, 43.2980),
    "Gurutze": (-1.84296, 43.30972), "Usurbil": (-2.0500, 43.2690),
    "Lasarte-Oria": (-2.0200, 43.2680), "Urnieta": (-1.9900, 43.2480),
}
if __name__ == "__main__":
    print(f"{'punto':20s} {'snap':>6s}  {'destino':8s} {'km':>6s} {'puentes':>7s}  colectores")
    for label, (lo, la) in TESTS.items():
        d, root, total, cols, br = route(lo, la)
        dest = {0: "Loiola", 1: "Gurutze"}.get(root, str(root))
        print(f"{label:20s} {d:5.0f}m  {dest:8s} {total/1000:6.2f} {br:7d}  " + " > ".join(cols))
