# -*- coding: utf-8 -*-
"""
Construye la red de saneamiento enrutable de Donostialdea a partir de datos reales:
  - Aguas del Anarbe (AGASA) via GeoServer WFS publico (geoserver.geostreet.eu): red de alta
  - Redes municipales de Donostia, Errenteria, Oiartzun, Hernani, Urnieta, Usurbil, Lezo y Pasaia
Salida: js/caca-data.js  (window.CACA_DATA = {...})
"""
import json, collections, math, os, sys, heapq, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "wfs")
OUT_JS = os.path.join(ROOT, "js", "caca-data.js")
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
T0 = time.time()
def log(*a): print(f"[{time.time()-T0:5.1f}s]", *a, flush=True)

def load(n):
    with open(os.path.join(RAW, n + ".geojson"), encoding="utf-8") as f:
        return json.load(f)["features"]

# ---------- geo helpers ----------
LAT0 = 43.31
KX = 111320.0 * math.cos(math.radians(LAT0))
KY = 110540.0
def xy(lon, lat): return (lon * KX, lat * KY)
def dist_m(a, b):
    return math.hypot((a[0]-b[0]) * KX, (a[1]-b[1]) * KY)
def seg_dist(p, a, b):
    px, py = p[0] * KX, p[1] * KY
    ax, ay = a[0] * KX, a[1] * KY
    bx, by = b[0] * KX, b[1] * KY
    dx, dy = bx-ax, by-ay
    L2 = dx*dx + dy*dy
    if L2 == 0: return math.hypot(px-ax, py-ay), 0.0
    t = ((px-ax)*dx + (py-ay)*dy) / L2
    t = max(0.0, min(1.0, t))
    qx, qy = ax + t*dx, ay + t*dy
    return math.hypot(px-qx, py-qy), t
def polyline_length_m(pts):
    return sum(dist_m(pts[i], pts[i+1]) for i in range(len(pts)-1))

class DSU:
    def __init__(self, n): self.p = list(range(n))
    def find(self, x):
        p = self.p
        while p[x] != x:
            p[x] = p[p[x]]; x = p[x]
        return x
    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.p[ra] = rb; return True
        return False

def parts_of(feat):
    g = feat.get("geometry")
    if not g: return []
    t = g["type"]; c = g["coordinates"]
    if t == "LineString": return [c]
    if t == "MultiLineString": return c
    return []

# =====================================================================
# 1. RED DE ALTA (AGASA)
# =====================================================================
log("Cargando red de alta...")
alta_raw = [f for f in load("alta") if f.get("geometry")]
pozos = load("pozos_alta")

def num(v):
    try:
        if v is None or v == "": return None
        return float(str(v).replace(",", "."))
    except Exception:
        return None
def valid_z(v, lo=-30.0, hi=400.0):
    return v if (v is not None and lo <= v <= hi) else None

# cota de fondo (invert) y de tapa por pozo, para completar cotas que falten en las aristas
pz_info = {}
for p in pozos:
    pp = p["properties"]; code = pp.get("clave_campo")
    if code and code not in pz_info:
        pz_info[code] = {"fondo": valid_z(num(pp.get("cota_fondo"))), "tapa": valid_z(num(pp.get("cota_tapa")))}
pz_codes = set(pz_info.keys())

SYS_CODE = {"SISTEMA_URUMEA": 0, "SISTEMA_HERRERA": 1, "SISTEMA_SANTA_CATALINA": 2, "OTROS": 3, None: 3, "EDAR_EMISARIO": 4}

alta_edges = []
alta_skip = collections.Counter()
for f in alta_raw:
    p = f["properties"]
    ts = p.get("tipo_saneamiento"); sis = p.get("sistema"); tc = p.get("tipo_conducto")
    if ts in ("AGUAS_PLUVIALES", "FUERA_DE_SERVICIO", "ALIVIO", "DESAGUE"):
        alta_skip[ts] += 1; continue
    if sis == "EDAR_EMISARIO":
        alta_skip["EDAR_EMISARIO"] += 1; continue
    if tc == "OTROS":
        alta_skip["OTROS"] += 1; continue
    code_a = p.get("elemento_inicio") if p.get("elemento_inicio") in pz_codes else None
    code_b = p.get("elemento_fin") if p.get("elemento_fin") in pz_codes else None
    z_i = valid_z(num(p.get("cota_inicial")))
    z_f = valid_z(num(p.get("cota_final")))
    if z_i is None and code_a: z_i = pz_info[code_a]["fondo"]
    if z_f is None and code_b: z_f = pz_info[code_b]["fondo"]
    is_imp = 1 if tc == "IMPULSION" else 0
    for part in parts_of(f):
        if len(part) < 2: continue
        pts = [(round(q[0], 6), round(q[1], 6)) for q in part]
        alta_edges.append({
            "pts": pts, "name": p.get("denominacion_colector") or "Colector sin nombre",
            "sys": SYS_CODE.get(sis, 3), "layer": 0, "kind": "alta",
            "typ": ts or "", "tipo_c": tc or "", "diam": p.get("diametro") or p.get("anchura") or 0,
            "muni": (p.get("municipio") or "").replace("DONOSTI", "Donostia").title(),
            "gid": p.get("gid"),
            "code_a": code_a, "code_b": code_b,
            "long": p.get("longitud"),
            "z_i": z_i, "z_f": z_f, "tc": is_imp,   # tc: 1 = impulsión (bombeo), 0 = gravedad
        })
log("alta edges:", len(alta_edges), "descartados:", dict(alta_skip))

# =====================================================================
# 2. REDES MUNICIPALES
# =====================================================================
MUNI_LAYERS = [
    ("donostia_fecal", "Donostia", 1, "donostia"),
    ("donostia_unitario", "Donostia", 2, "donostia"),
    ("errenteria_fecales", "Errenteria", 1, None),
    ("errenteria_unitario", "Errenteria", 2, None),
    ("oiartzun_fecales", "Oiartzun", 1, None),
    ("oiartzun_unitario", "Oiartzun", 2, None),
    ("hernani_fecal", "Hernani", 1, None),
    ("hernani_unitaria", "Hernani", 2, None),
    ("urnieta_fecales", "Urnieta", 1, None),
    ("usurbil_fecales", "Usurbil", 1, None),
    ("usurbil_unitarias", "Usurbil", 2, None),
    ("lezo_fecales", "Lezo", 1, None),
    ("lezo_unitarias", "Lezo", 2, None),
    ("lezo_colector", "Lezo", 3, None),
    ("pasaia_unitaria", "Pasaia", 2, None),
    ("pasaia_conduccion_fecal", "Pasaia", 1, None),
    ("pasaia_colector", "Pasaia", 3, None),
]
muni_edges = []
for (fn, muni, layer, idmode) in MUNI_LAYERS:
    fs = load(fn)
    cnt = 0
    for f in fs:
        p = f["properties"]
        if idmode == "donostia":
            na, nb = p.get("nodini"), p.get("nodfin")
            z_i = valid_z(num(p.get("cotaco")))
            z_f = valid_z(num(p.get("cotfin")))
            is_imp = 1 if "impulsi" in (p.get("tiptrm") or "").lower() else 0
        else:
            na = nb = None; z_i = z_f = None; is_imp = 0
        for part in parts_of(f):
            if len(part) < 2: continue
            pts = [(round(q[0], 6), round(q[1], 6)) for q in part]
            muni_edges.append({
                "pts": pts, "name": "", "sys": 5, "layer": layer, "kind": "muni",
                "muni": muni, "src": fn, "na": na, "nb": nb, "gid": p.get("gid"),
                "diam": p.get("secdiam") or p.get("diametroa") or 0,
                "z_i": z_i, "z_f": z_f, "tc": is_imp,
            })
            cnt += 1
    log(f"  {fn}: {len(fs)} feats -> {cnt} edges")
log("muni edges total:", len(muni_edges))

# =====================================================================
# 3. NODOS: clustering por codigos y proximidad
# =====================================================================
log("Clustering de nodos...")
all_edges = alta_edges + muni_edges
E = len(all_edges)
end_pts = []
for e in all_edges:
    end_pts.append(e["pts"][0]); end_pts.append(e["pts"][-1])
dsu = DSU(2 * E)

by_code = collections.defaultdict(list)
for i, e in enumerate(all_edges):
    if e["kind"] == "alta":
        if e.get("code_a"): by_code["A:" + e["code_a"]].append(2*i)
        if e.get("code_b"): by_code["A:" + e["code_b"]].append(2*i+1)
    elif e.get("src", "").startswith("donostia"):
        by_code["D:" + e["na"]].append(2*i)
        by_code["D:" + e["nb"]].append(2*i+1)
MAX_CODE_GAP = 8.0   # dos extremos con el mismo codigo deben estar a <= 80 m (evita codigos genericos/erroneos)
n_code_ok = 0; n_code_rej = 0
for k, lst in by_code.items():
    for a in range(len(lst)):
        for b in range(a+1, len(lst)):
            i, j = lst[a], lst[b]
            d = dist_m(end_pts[i], end_pts[j])
            if d <= MAX_CODE_GAP:
                if dsu.union(i, j): n_code_ok += 1
            else:
                n_code_rej += 1
n_code_unions = n_code_ok
log("enlaces por codigo aceptados:", n_code_ok, "| rechazados por distancia:", n_code_rej)

TOL_ALTA = 1.5
TOL_MUNI = 1.2
TOL_CROSS = 3.0
CELL = 3.0
grid = collections.defaultdict(list)
end_xy = [xy(*p) for p in end_pts]
for k, (x, y) in enumerate(end_xy):
    grid[(int(math.floor(x / CELL)), int(math.floor(y / CELL)))].append(k)

def family(k):
    e = all_edges[k // 2]
    if e["kind"] == "alta": return ("A", "")
    return ("M", e["muni"])

prox_unions = 0
for k, (x, y) in enumerate(end_xy):
    gx, gy = int(math.floor(x / CELL)), int(math.floor(y / CELL))
    fk = family(k)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for k2 in grid.get((gx+dx, gy+dy), ()):
                if k2 <= k: continue
                f2 = family(k2)
                if fk[0] == "A" and f2[0] == "A": tol = TOL_ALTA
                elif fk[0] == "M" and f2[0] == "M" and fk[1] == f2[1]: tol = TOL_MUNI
                else: tol = TOL_CROSS
                x2, y2 = end_xy[k2]
                if (x-x2)**2 + (y-y2)**2 <= tol*tol:
                    if dsu.union(k, k2): prox_unions += 1
log("uniones por codigo:", n_code_unions, "| uniones por proximidad:", prox_unions)

root_to_node = {}
node_xy = []; node_ll = []
def node_of_endpoint(k):
    r = dsu.find(k)
    nid = root_to_node.get(r)
    if nid is None:
        nid = len(node_xy); root_to_node[r] = nid
        lon, lat = end_pts[k]
        node_xy.append(end_xy[k]); node_ll.append((lon, lat))
    return nid
for i, e in enumerate(all_edges):
    e["u"] = node_of_endpoint(2*i)
    e["v"] = node_of_endpoint(2*i+1)
    e["len"] = round(polyline_length_m(e["pts"]), 2)
log("nodos:", len(node_xy), "edges:", len(all_edges))

# =====================================================================
# 4. DESTINOS Y PUENTES EN LA RED DE ALTA
# =====================================================================
EDAR_LOIOLA = (-1.9636, 43.3006)
EDAR_LOIOLA_LLEGADA = (-1.9645, 43.3013)
EDAR_GURUTZE = (-1.8518451, 43.3087979)

alta_nids = set()
for e in alta_edges: alta_nids.add(e["u"]); alta_nids.add(e["v"])
def nearest_node(nids, target):
    tx, ty = xy(*target); best = None
    for n in nids:
        x, y = node_xy[n]; d = (x-tx)**2 + (y-ty)**2
        if best is None or d < best[0]: best = (d, n)
    return best[1], math.sqrt(best[0])

target_loiola, d_loi = nearest_node(alta_nids, EDAR_LOIOLA_LLEGADA)
target_gurutze, d_gur = nearest_node(alta_nids, EDAR_GURUTZE)
log("target Loiola nodo", target_loiola, "dist", round(d_loi,1), "m | target Gurutze nodo", target_gurutze, "dist", round(d_gur,1), "m")

def alta_components():
    adjA = collections.defaultdict(list)
    for e in alta_edges:
        u, v = e["u"], e["v"]
        if u == v: continue
        adjA[u].append((v, e)); adjA[v].append((u, e))
    comp = {}; cid = 0
    for s in alta_nids:
        if s in comp: continue
        comp[s] = cid; st = [s]
        while st:
            n = st.pop()
            for m, _ in adjA[n]:
                if m not in comp: comp[m] = cid; st.append(m)
        cid += 1
    return comp, cid
acomp, naComp = alta_components()
acomp_nodes = collections.defaultdict(set)
for n, c in acomp.items(): acomp_nodes[c].add(n)
c_loi = acomp[target_loiola]; c_gur = acomp[target_gurutze]
log("componentes alta:", naComp, "| tamaños top:", sorted((len(v) for v in acomp_nodes.values()), reverse=True)[:8],
    "| comp Loiola nodos:", len(acomp_nodes[c_loi]), "| comp Gurutze nodos:", len(acomp_nodes[c_gur]))

NGRID = 40.0
node_grid = collections.defaultdict(list)
for n in alta_nids:
    x, y = node_xy[n]
    node_grid[(int(math.floor(x/NGRID)), int(math.floor(y/NGRID)))].append(n)

def nearest_node_in_set(n, candidates_set, max_r=80.0):
    x, y = node_xy[n]; cx, cy = int(math.floor(x/NGRID)), int(math.floor(y/NGRID))
    best = None
    steps = int(math.ceil(max_r / NGRID))
    for r in range(0, steps+1):
        if best is not None and best[0] < (r-1) * NGRID: break
        for gx in range(cx-r, cx+r+1):
            for gy in range(cy-r, cy+r+1):
                if max(abs(gx-cx), abs(gy-cy)) != r: continue
                for m in node_grid.get((gx, gy), ()):
                    if m == n or m not in candidates_set: continue
                    d = (node_xy[m][0]-x)**2 + (node_xy[m][1]-y)**2
                    if best is None or d < best[0]: best = (d, m)
    if best is None: return None
    d = math.sqrt(best[0])
    return (d, best[1]) if d <= max_r else None

bridges = []
def add_bridge(n1, n2, layer=9, sys_code=3, name="conexión estimada", kind="bridge"):
    e = {"pts": [node_ll[n1], node_ll[n2]], "name": name, "sys": sys_code, "layer": layer,
         "kind": kind, "u": n1, "v": n2, "len": round(dist_m(node_ll[n1], node_ll[n2]), 2),
         "muni": "", "diam": 0, "gid": None, "z_i": None, "z_f": None, "tc": 0}
    bridges.append(e); return e

attached = set(acomp_nodes[c_loi]) | set(acomp_nodes[c_gur])
MAX_ALTA_GAP = 60.0
for pass_no in range(3):
    added = 0
    for c in list(acomp_nodes.keys()):
        if c in (c_loi, c_gur): continue
        cnodes = acomp_nodes[c]
        if cnodes & attached: continue
        best = None
        for n in cnodes:
            r = nearest_node_in_set(n, attached, MAX_ALTA_GAP)
            if r and (best is None or r[0] < best[0]): best = (r[0], n, r[1])
        if best:
            d, n1, n2 = best
            add_bridge(n1, n2, layer=9, sys_code=acomp.get(n2, 3))
            attached |= cnodes; attached.add(n1); attached.add(n2)
            added += 1
            log(f"  puente alta {d:.1f} m: comp {c} ({len(cnodes)} nodos)")
    if added == 0: break
rest = [c for c in acomp_nodes if not (acomp_nodes[c] & attached)]
log("puentes alta:", len(bridges), "| comps alta sin adjuntar:", len(rest), "| nodos:", sum(len(acomp_nodes[c]) for c in rest))

# =====================================================================
# 5. GRAFO COMBINADO + PUENTES MUNICIPAL -> ALTA
# =====================================================================
edges = all_edges + bridges
AG_CELL = 60.0
alta_grid = collections.defaultdict(list)
def add_to_grid(idx, pts, grid, cell):
    xs = [xy(*p)[0] for p in pts]; ys = [xy(*p)[1] for p in pts]
    for gx in range(int(math.floor(min(xs)/cell)), int(math.floor(max(xs)/cell))+1):
        for gy in range(int(math.floor(min(ys)/cell)), int(math.floor(max(ys)/cell))+1):
            grid[(gx, gy)].append(idx)
for i, e in enumerate(edges):
    if e["kind"] == "alta": add_to_grid(i, e["pts"], alta_grid, AG_CELL)

def get_edge(idx):
    return edges[idx] if idx < len(edges) else extra_edges[idx - len(edges)]

def nearest_alta_point(pt, max_r=70.0):
    x, y = xy(*pt); cx, cy = int(math.floor(x/AG_CELL)), int(math.floor(y/AG_CELL))
    best = None; seen = set()
    steps = int(math.ceil(max_r / AG_CELL)) + 1
    for r in range(0, steps+1):
        if best is not None and best[0] < (r-1) * AG_CELL: break
        for gx in range(cx-r, cx+r+1):
            for gy in range(cy-r, cy+r+1):
                if max(abs(gx-cx), abs(gy-cy)) != r: continue
                for ei in alta_grid.get((gx, gy), ()):
                    if ei in seen: continue
                    seen.add(ei)
                    e = get_edge(ei); pts = e["pts"]
                    for j in range(len(pts)-1):
                        d, t = seg_dist(pt, pts[j], pts[j+1])
                        if best is None or d < best[0]: best = (d, ei, j, t)
    if best is None or best[0] > max_r: return None
    return best

def muni_components(edge_list):
    adjM = collections.defaultdict(list)
    mnodes = set()
    for i, e in enumerate(edge_list):
        if e["kind"] != "muni": continue
        u, v = e["u"], e["v"]; mnodes.add(u); mnodes.add(v)
        if u != v: adjM[u].append(v); adjM[v].append(u)
    comp = {}; cid = 0
    for s in mnodes:
        if s not in comp:
            comp[s] = cid; st = [s]
            while st:
                n = st.pop()
                for m in adjM[n]:
                    if m not in comp: comp[m] = cid; st.append(m)
            cid += 1
    comps = collections.defaultdict(list)
    for n, c in comp.items(): comps[c].append(n)
    return comp, comps

mcomp, mcomps = muni_components(edges)
log("componentes municipal:", len(mcomps), "| top:", sorted((len(v) for v in mcomps.values()), reverse=True)[:10])

extra_edges = []
def add_extra(e):
    idx = len(edges) + len(extra_edges)
    extra_edges.append(e)
    if e["kind"] == "alta": add_to_grid(idx, e["pts"], alta_grid, AG_CELL)
    return e

def bridge_muni_component_to_alta(nodes, max_r=70.0):
    best = None
    for n in nodes:
        r = nearest_alta_point(node_ll[n], max_r)
        if r and (best is None or r[0] < best[0]): best = (r[0], n, r[1], r[2], r[3])
    if best is None: return None
    d, n, ei, j, t = best
    e = get_edge(ei); pts = e["pts"]
    a, b = pts[j], pts[j+1]
    proj = (round(a[0] + (b[0]-a[0])*t, 6), round(a[1] + (b[1]-a[1])*t, 6))
    nid = len(node_xy); node_xy.append(xy(*proj)); node_ll.append(proj)
    left_pts = pts[:j+1] + [proj]; right_pts = [proj] + pts[j+1:]
    L1 = polyline_length_m(left_pts); L2 = polyline_length_m(right_pts)
    e2 = dict(e)
    zi, zf = e.get("z_i"), e.get("z_f")
    if zi is not None and zf is not None and (L1 + L2) > 0:
        zp = round(zi + (zf - zi) * (L1 / (L1 + L2)), 2)
        e["z_f"] = zp; e2["z_i"] = zp
    else:
        e["z_f"] = None; e2["z_i"] = None
    e["pts"] = left_pts; e["v"] = nid; e["len"] = round(L1, 2)
    e2["pts"] = right_pts; e2["u"] = nid; e2["len"] = round(L2, 2)
    add_extra(e2)
    bn = {"pts": [proj, node_ll[n]], "name": "acometida", "sys": e["sys"], "layer": 9, "kind": "bridge",
          "u": nid, "v": n, "len": round(d, 2), "muni": "", "diam": 0, "gid": None,
          "z_i": None, "z_f": None, "tc": 0}
    add_extra(bn)
    return (d, nid, n)

# --- pass 1: componentes municipal -> arista de alta mas cercana
MAX_MUNI_GAP = 60.0
dist_hist = collections.Counter()
attached_muni_nodes = set()
pending = dict(mcomps)
done = 0
for c, nodes in list(pending.items()):
    r = bridge_muni_component_to_alta(nodes, MAX_MUNI_GAP)
    if r:
        d, nid, n = r
        b = 5 if d <= 5 else 10 if d <= 10 else 20 if d <= 20 else 40 if d <= 40 else 60
        dist_hist[b] += 1
        attached_muni_nodes |= set(nodes)
        del pending[c]; done += 1
log("municipal pass1 (a alta <=60m):", done, "| histograma:", dict(sorted(dist_hist.items())), "| pendientes:", len(pending))

# --- pass 2..n: componentes municipal pendientes -> nodos ya adjuntos (municipal o alta) mas cercanos
attached_all = set(attached) | attached_muni_nodes
def nearest_node_in_set_global(n, candidates_set, max_r=100.0):
    x, y = node_xy[n]; best = None
    for m in candidates_set:
        if m == n: continue
        d = (node_xy[m][0]-x)**2 + (node_xy[m][1]-y)**2
        if best is None or d < best[0]: best = (d, m)
    if best is None: return None
    d = math.sqrt(best[0])
    return (d, best[1]) if d <= max_r else None

for pass_no in range(4):
    added = 0
    # usar indice espacial simple para attached_all
    AGRID = 50.0
    ag = collections.defaultdict(list)
    for m in attached_all:
        x, y = node_xy[m]; ag[(int(math.floor(x/AGRID)), int(math.floor(y/AGRID)))].append(m)
    def nearest_attached(n, max_r=120.0):
        x, y = node_xy[n]; cx, cy = int(math.floor(x/AGRID)), int(math.floor(y/AGRID))
        best = None; steps = int(math.ceil(max_r / AGRID))
        for r in range(0, steps+1):
            if best is not None and best[0] < (r-1)*AGRID: break
            for gx in range(cx-r, cx+r+1):
                for gy in range(cy-r, cy+r+1):
                    if max(abs(gx-cx), abs(gy-cy)) != r: continue
                    for m in ag.get((gx, gy), ()):
                        if m == n: continue
                        d = (node_xy[m][0]-x)**2 + (node_xy[m][1]-y)**2
                        if best is None or d < best[0]: best = (d, m)
        if best is None: return None
        d = math.sqrt(best[0]); return (d, best[1]) if d <= max_r else None
    for c, nodes in list(pending.items()):
        best = None
        for n in nodes:
            r = nearest_attached(n, 120.0)
            if r and (best is None or r[0] < best[0]): best = (r[0], n, r[1])
        if best:
            d, n1, n2 = best
            e = {"pts": [node_ll[n1], node_ll[n2]], "name": "conexión estimada", "sys": 3, "layer": 9,
                 "kind": "bridge", "u": n1, "v": n2, "len": round(d, 2), "muni": "", "diam": 0, "gid": None,
                 "z_i": None, "z_f": None, "tc": 0}
            add_extra(e)
            attached_all |= set(nodes); attached_all.add(n1); attached_all.add(n2)
            del pending[c]; added += 1
    log(f"municipal pass{pass_no+2} (a red adjunta <=120m):", added, "| pendientes:", len(pending))
    if added == 0: break

# diagnostico de pendientes por municipio
src_of_node = {}
for e in all_edges:
    if e["kind"] == "muni":
        src_of_node[e["u"]] = (e["muni"], e["src"]); src_of_node[e["v"]] = (e["muni"], e["src"])
pend_stats = collections.Counter()
for c, nodes in pending.items():
    mu = src_of_node.get(nodes[0], ("?","?"))
    pend_stats[(mu[0], mu[1])] += 1
log("pendientes por municipio/fuente:", dict(pend_stats), "| total comps:", len(pending), "| nodos:", sum(len(v) for v in pending.values()))

edges_final = edges + extra_edges
log("aristas finales:", len(edges_final), "| nodos finales:", len(node_xy))

# =====================================================================
# 6. DIJKSTRA MULTI-FUENTE
# =====================================================================
log("Dijkstra hacia EDAR...")
N = len(node_xy)
adj = [[] for _ in range(N)]
for i, e in enumerate(edges_final):
    u, v = e["u"], e["v"]
    if u == v: continue
    f = 1.0
    if e["kind"] == "bridge": f = 1.6
    elif e["layer"] == 0: f = 0.75
    elif e["layer"] == 3: f = 0.9
    w = max(0.5, e["len"]) * f
    e["w"] = w
    adj[u].append((v, i, w)); adj[v].append((u, i, w))

INF = float("inf")
dist = [INF] * N
parent_node = [-1] * N
parent_edge = [-1] * N
pq = []
for tgt in (target_loiola, target_gurutze):
    dist[tgt] = 0.0
    heapq.heappush(pq, (0.0, tgt))
while pq:
    d, n = heapq.heappop(pq)
    if d > dist[n] + 1e-9: continue
    for m, ei, w in adj[n]:
        nd = d + w
        if nd < dist[m] - 1e-9:
            dist[m] = nd; parent_node[m] = n; parent_edge[m] = ei
            heapq.heappush(pq, (nd, m))
reached = sum(1 for n in range(N) if dist[n] < INF)
log("nodos alcanzados por Dijkstra:", reached, "/", N)

# =====================================================================
# 7. EXPORTAR
# =====================================================================
log("Exportando...")
names = []; name_idx = {}
def nid_of(name):
    if name not in name_idx:
        name_idx[name] = len(names); names.append(name)
    return name_idx[name]

edge_out = {k: [] for k in ("u", "v", "layer", "sys", "name", "len", "geom", "muni", "kind", "gid", "dir", "zi", "zf", "tc")}
KIND_CODE = {"alta": 0, "muni": 1, "bridge": 2}
NONE_Z = -9999
for i, e in enumerate(edges_final):
    u, v = e["u"], e["v"]
    edge_out["u"].append(u); edge_out["v"].append(v)
    edge_out["layer"].append(e["layer"]); edge_out["sys"].append(e["sys"])
    edge_out["name"].append(nid_of(e["name"]) if e.get("name") else -1)
    edge_out["len"].append(round(e["len"], 1))
    edge_out["geom"].append([[round(p[0], 6), round(p[1], 6)] for p in e["pts"]])
    edge_out["muni"].append(e.get("muni", ""))
    edge_out["kind"].append(KIND_CODE[e["kind"]])
    edge_out["gid"].append(e.get("gid"))
    edge_out["zi"].append(round(e["z_i"], 2) if e.get("z_i") is not None else NONE_Z)
    edge_out["zf"].append(round(e["z_f"], 2) if e.get("z_f") is not None else NONE_Z)
    edge_out["tc"].append(int(e.get("tc", 0) or 0))
    du, dv = dist[u], dist[v]
    if du < INF and dv < INF and u != v:
        d = 1 if dv < du else -1
    else:
        d = 0
    edge_out["dir"].append(d)

# root por nodo (0 Loiola, 1 Gurutze, -1 sin destino)
roots = [-2] * N
def root_calc(n):
    chain = []; x = n
    while roots[x] == -2:
        if parent_node[x] == -1:
            roots[x] = 0 if x == target_loiola else (1 if x == target_gurutze else -1)
            break
        chain.append(x); x = parent_node[x]
    r = roots[x]
    for y in chain: roots[y] = r
for n in range(N):
    if roots[n] == -2: root_calc(n)

nodes_out = {
    "xy": [[round(node_ll[i][0], 6), round(node_ll[i][1], 6)] for i in range(N)],
    "parentNode": parent_node,
    "parentEdge": parent_edge,
    "dist": [round(d, 1) if d < INF else -1 for d in dist],
    "root": roots,
}

def feats_simple(fname, fields):
    out = []
    for f in load(fname):
        g = f.get("geometry")
        if not g or g["type"] != "Point": continue
        p = f["properties"]; item = {}
        for k in fields:
            v = p.get(k)
            if isinstance(v, str): v = v.strip()
            item[k] = v
        item["ll"] = [round(g["coordinates"][0], 6), round(g["coordinates"][1], 6)]
        out.append(item)
    return out

facilities = {
    "bombeos": feats_simple("bombeos", ["denominacion", "clave_campo", "municipio", "direccion", "tipo", "observaciones",
                                         "caudal_maximo_bombeo", "caudal_unitario", "altura_geometrica", "numero_bombas",
                                         "potencia_unitaria", "cota_fondo", "cota_rotura", "cota_mdt", "cota_alivio",
                                         "punto_rotura", "sistema", "ano_entrada_servicio"]),
    "tanques": feats_simple("tanques", ["denominacion", "clave_campo", "municipio", "tipo", "sistema", "cota_mdt",
                                         "cota_fondo", "cota_tubo_llegada", "cota_alivio", "ano_entrada_servicio",
                                         "dimensiones_camara", "dimensiones_planta", "observaciones"]),
    "aliviaderos": feats_simple("aliviaderos", ["denominacion", "clave_campo", "municipio", "observaciones", "sistema",
                                                 "cota_mdt", "cota_alivio", "responsable", "dimensiones"]),
    "depuradoras": feats_simple("depuradoras", ["denominacion", "municipio", "direccion", "ano_entrada_servicio", "cota_mdt", "observaciones"]),
    "vertidos": feats_simple("vertidos", ["clave_campo", "municipio", "sistema", "observaciones"]),
}
# cámaras / arquetas / pozos de rotura de carga (fin de las impulsiones): tipo_registro u observaciones con "rotura"
_rot_fields = ["clave_campo", "tipo_registro", "denominacion_colector", "municipio", "cota_tapa", "cota_fondo", "cota_mdt",
               "observaciones", "dimensiones_interiores"]
_rot_all = feats_simple("pozos_alta", _rot_fields)
facilities["roturas"] = [r for r in _rot_all
                         if "rotura" in str(r.get("tipo_registro") or "").lower()
                         or "rotura" in str(r.get("observaciones") or "").lower()]
log("roturas de carga en pozos_alta:", len(facilities["roturas"]))

# malla de altitudes del terreno (OpenTopoData: EU-DEM 25 m / SRTM 30 m) para la línea de terreno del perfil
dem = None
dem_path = os.path.join(ROOT, "data", "raw", "dem_grid.json")
if os.path.exists(dem_path):
    dem = json.load(open(dem_path, encoding="utf-8"))
    log("DEM cargado:", dem["nx"], "x", dem["ny"])
else:
    log("AVISO: no hay dem_grid.json; el perfil usará solo cotas del SIG")

# ---------- emisario: EDAR Loiola -> rio Urumea -> tunel costero -> submarino -> difusores ----------
def deg_dis(o1, o2, o3=None): pass
osm = json.load(open(os.path.join(ROOT, "data", "raw", "osm_urumea_coast.json"), encoding="utf-8"))
ways = {e["id"]: e for e in osm["elements"]}
chain_ids = [24513381, 157768909, 157768922, 157768926, 157768911, 157768913]
river = []
for wid in chain_ids:
    for p in ways[wid]["geometry"]:
        pt = (round(p["lon"], 6), round(p["lat"], 6))
        if not river or river[-1] != pt: river.append(pt)
# punto del rio mas cercano al EDAR
ex, ey = xy(*EDAR_LOIOLA)
best_i = min(range(len(river)), key=lambda i: (xy(*river[i])[0]-ex)**2 + (xy(*river[i])[1]-ey)**2)
# cortar el rio a la altura de la desembocadura (primer punto con lat >= 43.3219 tras best_i)
cut_i = best_i
while cut_i < len(river)-1 and river[cut_i][1] < 43.3219: cut_i += 1
river_part = river[best_i:cut_i+1]
tunnel_start = (-1.9607, 43.3198)
land = [EDAR_LOIOLA] + river_part + [tunnel_start]
# tunel terrestre real (gid 10707) y emisario submarino real (gid 1493 + difusores 3963..3969)
def gid_coords(gid):
    for f in alta_raw:
        if f["properties"].get("gid") == gid:
            c = f["geometry"]["coordinates"]
            return [(round(q[0], 6), round(q[1], 6)) for q in (parts_of(f)[0])]
    return None
tunnel = gid_coords(10707)
submarine = gid_coords(1493)
diff_segs = [gid_coords(g) for g in range(3963, 3970)]
diff_segs = [s for s in diff_segs if s]
diff_segs.sort(key=lambda s: s[0][1])
diffusers = []
for s in diff_segs:
    for pt in s:
        if not diffusers or diffusers[-1] != pt: diffusers.append(pt)
# unir tramos
def chain_len(pts):
    return round(polyline_length_m(pts), 1)
full_outfall = []
for part in (land, tunnel, submarine, diffusers):
    if not part: continue
    if full_outfall and full_outfall[-1] == part[0]: part = part[1:]
    full_outfall += part
outfall = {
    "land": [list(p) for p in land], "tunnel": [list(p) for p in tunnel] if tunnel else [],
    "submarine": [list(p) for p in submarine] if submarine else [], "diffusers": [list(p) for p in diffusers],
    "full": [list(p) for p in full_outfall],
    "len_land": chain_len(land), "len_tunnel": chain_len(tunnel) if tunnel else 0,
    "len_submarine": chain_len(submarine) if submarine else 0, "len_diffusers": chain_len(diffusers),
}
log("emisario: tierra", outfall["len_land"], "m | tunel", outfall["len_tunnel"], "m | submarino", outfall["len_submarine"], "m | difusores", outfall["len_diffusers"], "m")

meta = {
    "n_nodes": N, "n_edges": len(edges_final),
    "target_loiola": target_loiola, "target_gurutze": target_gurutze,
    "edar_loiola": list(EDAR_LOIOLA), "edar_loiola_llegada": list(EDAR_LOIOLA_LLEGADA), "edar_gurutze": list(EDAR_GURUTZE),
    "names": names,
}
data = {"meta": meta, "nodes": nodes_out, "edges": edge_out, "facilities": facilities, "outfall": outfall, "dem": dem}
os.makedirs(os.path.dirname(OUT_JS), exist_ok=True)
with open(OUT_JS, "w", encoding="utf-8") as f:
    f.write("// Datos reales de saneamiento de Donostialdea\n")
    f.write("// Fuentes: Aguas del Anarbe (GeoServer publico anarbe.geostreet.eu), Ayto. Donostia (geozerbitzuak)\n")
    f.write("window.CACA_DATA = ")
    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")
log("escrito", OUT_JS, round(os.path.getsize(OUT_JS)/1e6, 2), "MB")
log("OK")

