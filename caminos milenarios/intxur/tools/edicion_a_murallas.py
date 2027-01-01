# -*- coding: utf-8 -*-
"""Convierte lo pintado en editor.html (data/edicion_trazado.json + data/edicion_muros.png / edicion_fosos.png)
en data/murallas.json (muros, empalizadas, fosos y puertas) para el visor 3D.

- Muros y empalizadas: se usan los TRAZOS tal como se pintaron (puntos mundo). Con --internos se indica qué trazos
  son el aro interno (muralla de piedra y madera, tipo "muro"); el resto de trazos de muros son defensas exteriores
  de menor entidad, solo empalizadas de madera (tipo "empalizada").
- Fosos: el trazo suele ir y volver sobre la banda; se saca el eje de la MÁSCARA pintada (esqueleto → camino más largo).
- Suavizado, escala opcional (--escala, por defecto 0.985: encoger un poco la red respecto a su centro) y arrimo
  suave a la cresta de relieve del MDE (DoG σ 8/1,5 m, máx. --snap m).
- Puertas (--puertas): lista "x,z,ancho,nombre;..." (si no se pasa, las conocidas por Barandiarán 1957 para esta edición).

Uso:  python tools/edicion_a_murallas.py [--internos 0,1,2] [--snap 2.5] [--escala 0.985] [--puertas "..."]
"""
import argparse
import base64
import io
import json
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, label as ndlabel, sum as ndsum

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))     # carpeta intxur/
DATA = os.path.join(ROOT, 'data')

# Puertas conocidas por las fuentes (Barandiarán 1957; BIC): portillo del SO (lado SE) y accesos laterales SO y NE
# entre cabos de muralla escalonados. x,z en metros (mundo), ancho en metros, nombre.
PUERTAS_DEFECTO = [
    (-239.7, 203.7, 3.0, 'Portillo del SO (lado SE del extremo SO)'),
    (-228.0, 253.0, 3.0, 'Acceso lateral SO (entre cabos de muralla escalonados)'),
    (272.0, -57.0, 3.0, 'Acceso lateral NE (junto al foso NE)'),
]


# ----------------------------------------------------------------------------- utilidades de imagen
def load_mask(json_data, key, filename):
    path = os.path.join(DATA, filename)
    if os.path.exists(path):
        im = Image.open(path)
    else:
        url = (json_data.get('capas') or {}).get(key, '')
        if not url.startswith('data:image/png;base64,'):
            return np.zeros((1200, 1200), bool)
        im = Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1])))
    a = np.asarray(im.convert('RGBA'))
    return a[..., 3] > 40


def thin(mask):
    """Zhang-Suen: máscara booleana → esqueleto de 1 px."""
    img = mask.astype(np.uint8).copy()
    changed = True
    while changed:
        changed = False
        for step in (0, 1):
            P2 = np.roll(img, 1, 0); P3 = np.roll(np.roll(img, 1, 0), -1, 1); P4 = np.roll(img, -1, 1)
            P5 = np.roll(np.roll(img, -1, 0), -1, 1); P6 = np.roll(img, -1, 0); P7 = np.roll(np.roll(img, -1, 0), 1, 1)
            P8 = np.roll(img, 1, 1); P9 = np.roll(np.roll(img, 1, 0), 1, 1)
            nb = [P2, P3, P4, P5, P6, P7, P8, P9]
            Bn = sum(x.astype(int) for x in nb)
            An = sum(((nb[i] == 0) & (nb[(i + 1) % 8] == 1)).astype(int) for i in range(8))
            if step == 0:
                c = (P2 * P4 * P6 == 0) & (P4 * P6 * P8 == 0)
            else:
                c = (P2 * P4 * P8 == 0) & (P2 * P6 * P8 == 0)
            rem = (img == 1) & (Bn >= 2) & (Bn <= 6) & (An == 1) & c
            if rem.any():
                img[rem] = 0
                changed = True
    return img.astype(bool)


def plen(P):
    P = np.asarray(P, float)
    return float(np.hypot(*np.diff(P, axis=0).T).sum()) if len(P) > 1 else 0.0


def resample(P, step=1.5):
    P = np.asarray(P, float)
    if len(P) < 2:
        return P
    seg = np.hypot(*np.diff(P, axis=0).T)
    L = np.concatenate([[0], np.cumsum(seg)])
    if L[-1] < 1e-6:
        return P[:1]
    n = max(2, int(round(L[-1] / step)) + 1)
    s = np.linspace(0, L[-1], n)
    return np.stack([np.interp(s, L, P[:, 0]), np.interp(s, L, P[:, 1])], 1)


def smooth(P, it=2):
    P = P.copy()
    for _ in range(it):
        if len(P) > 2:
            P[1:-1] = 0.25 * P[:-2] + 0.5 * P[1:-1] + 0.25 * P[2:]
    return P


def point_at(P, frac):
    P = np.asarray(P, float)
    seg = np.hypot(*np.diff(P, axis=0).T); L = np.concatenate([[0], np.cumsum(seg)])
    s = frac * L[-1]
    return float(np.interp(s, L, P[:, 0])), float(np.interp(s, L, P[:, 1]))


# ----------------------------------------------------------------------------- eje de un foso a partir de la máscara
def extract_axis(mask, half=600.0, step_final=3.0, min_area=150):
    """Máscara de una banda pintada → eje (esqueleto → camino más largo de cada componente)."""
    import networkx as nx
    lab, n = ndlabel(mask)
    if n == 0:
        return []
    sz = ndsum(mask, lab, range(1, n + 1))
    out = []
    for ci in np.argsort(-sz):
        if sz[ci] < min_area:
            continue
        comp = lab == ci + 1
        comp = ndi_fill(comp)
        sk = thin(comp)
        pts = set(map(tuple, np.argwhere(sk)))
        G = nx.Graph()
        for (y, x) in pts:
            G.add_node((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if (dy or dx) and (y + dy, x + dx) in pts:
                        G.add_edge((y, x), (y + dy, x + dx), weight=math.hypot(dy, dx))
        if len(G) < 5:
            continue
        # dos barridos: el camino más largo entre nodos hoja del esqueleto
        start = next(iter(G.nodes))
        d1 = nx.single_source_dijkstra_path_length(G, start, weight='weight'); a = max(d1, key=d1.get)
        d2, paths = nx.single_source_dijkstra(G, a, weight='weight'); b = max(d2, key=d2.get)
        path = paths[b]
        W = np.array([(x - half, y - half) for y, x in path], float)
        W = resample(W, 1.5)
        W = smooth(W, 4)
        W = resample(W, step_final)
        pts_out = [[round(float(x), 1), round(float(z), 1)] for x, z in W]
        if plen(pts_out) >= 12:
            out.append(pts_out)
    return out


def ndi_fill(comp):
    from scipy import ndimage as ndi
    return ndi.binary_fill_holes(ndi.binary_closing(comp, iterations=1))


# ----------------------------------------------------------------------------- MDE (arrimo suave)
class Terrain:
    def __init__(self):
        base = os.path.join(DATA, 'intxur_dtm.json')
        self.DOG = None
        if not os.path.exists(base):
            return
        meta = json.load(open(base))
        n = meta['cols']; self.half = n * meta['cell'] / 2
        q = np.fromfile(os.path.join(DATA, 'intxur_dtm_1m.bin'), dtype='<u2').reshape(meta['rows'], n).astype(float)
        z = meta['z_base'] + q * meta['z_scale']
        self.DOG = gaussian_filter(z, 8) - gaussian_filter(z, 1.5)

    def sample(self, arr, x, z):
        return map_coordinates(arr, [np.asarray(z, float) + self.half, np.asarray(x, float) + self.half], order=1, mode='nearest')


def snap_line(P, terrain, radius=2.5, sign=1.0, lam=0.16, iters=2):
    """Arrima la polilínea a la cresta (+) o vaguada (-) de DoG sin alejarla más de ~radius del trazo."""
    if terrain.DOG is None or radius <= 0:
        return P
    P = resample(P, 1.5)
    ts = np.arange(-radius, radius + 1e-6, 0.5)
    for _ in range(iters):
        T = np.gradient(P, axis=0)
        L = np.hypot(T[:, 0], T[:, 1]) + 1e-9
        T = T / L[:, None]
        N = np.stack([T[:, 1], -T[:, 0]], 1)
        offs = np.zeros(len(P))
        for i in range(len(P)):
            v = terrain.sample(terrain.DOG, P[i, 0] + N[i, 0] * ts, P[i, 1] + N[i, 1] * ts) * sign - lam * ts * ts
            k = int(np.argmax(v))
            offs[i] = ts[k] * 0.75
        if len(offs) > 4:
            offs = np.convolve(np.pad(offs, 2, mode='edge'), np.ones(5) / 5, 'valid')
        offs = np.clip(offs, -radius, radius)
        P = P + N * offs[:, None]
        P = resample(smooth(P, 1), 1.5)
    return P


# ----------------------------------------------------------------------------- trazos → polilineas
def strokes_to_lines(trazos, capa, mask=None, half=600.0, step_final=3.0, snap=None, terrain=None, sign=1.0, scale=1.0, center=None):
    """Trazos de pintura (puntos mundo) → polilineas suavizadas. Si hay máscara final, se quitan los tramos borrados."""
    out = []
    for st in trazos:
        if st.get('capa') != capa:
            continue
        P = np.asarray(st.get('puntos') or [], float)
        if len(P) < 2:
            continue
        P = resample(P, 1.0)
        if mask is not None:
            runs, keep = [], []
            for x, z in P:
                ix, iz = int(round(x + half)), int(round(z + half))
                ok = 0 <= ix < mask.shape[1] and 0 <= iz < mask.shape[0] and mask[iz, ix]
                if ok:
                    keep.append([x, z])
                else:
                    if len(keep) >= 2:
                        runs.append(np.asarray(keep, float))
                    keep = []
            if len(keep) >= 2:
                runs.append(np.asarray(keep, float))
        else:
            runs = [P]
        for R0 in runs:
            if plen(R0) < 4:
                continue
            if scale != 1.0 and center is not None:                  # escala respecto al centro de la red (después de filtrar por la máscara)
                R0 = center + scale * (R0 - center)
            W = resample(R0, 1.5)
            W = smooth(W, 2)
            if snap and terrain is not None:
                W = snap_line(W, terrain, radius=snap, sign=sign)
            W = resample(W, step_final)
            pts = [[round(float(x), 1), round(float(z), 1)] for x, z in W]
            if plen(pts) >= 5.0:
                out.append(pts)
    return out


# ----------------------------------------------------------------------------- nombres / rumbos
def zone(cx, cz):
    if cx < -315: return 'Oeste'
    if cx < -235: return 'Suroeste'
    if cx < -120: return 'Noroeste' if cz < 110 else 'Oeste'
    if cz < 70: return 'Norte'
    if cz > 150: return 'Sur'
    return 'Este'


def compass(p, q):
    dx, dz = q[0] - p[0], q[1] - p[1]
    ang = math.degrees(math.atan2(dz, dx))
    if -22.5 <= ang < 22.5: return 'E'
    if 22.5 <= ang < 67.5: return 'SE'
    if 67.5 <= ang < 112.5: return 'S'
    if 112.5 <= ang < 157.5: return 'SO'
    if ang >= 157.5 or ang < -157.5: return 'O'
    if -157.5 <= ang < -112.5: return 'NO'
    if -112.5 <= ang < -67.5: return 'N'
    return 'NE'


def centroid(P):
    a = np.asarray(P, float)
    return float(a[:, 0].mean()), float(a[:, 1].mean())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sin-snap', action='store_true')
    ap.add_argument('--snap', type=float, default=2.5, help='arrimo máximo a la cresta del MDE, en m (0 = no arrimar)')
    ap.add_argument('--escala', type=float, default=0.985, help='factor de escala de la red pintada respecto a su centro (1 = sin cambio)')
    ap.add_argument('--internos', default='0,1,2', help='índices de trazo (separados por comas) que forman el aro interno de piedra y madera; '
                                                        'el resto de trazos de muros son empalizadas exteriores')
    ap.add_argument('--puertas', default='', help='puertas "x,z,ancho,nombre;..." (vacío = las de por defecto, conocidas por las fuentes; "ninguna" = sin puertas)')
    ap.add_argument('--salida', default=os.path.join(DATA, 'murallas.json'))
    args = ap.parse_args()

    jpath = os.path.join(DATA, 'edicion_trazado.json')
    if not os.path.exists(jpath):
        print('No existe', jpath, '— pinta primero en editor.html y pulsa «Generar resultado».')
        sys.exit(1)
    J = json.load(open(jpath, encoding='utf-8'))
    muros_mask = load_mask(J, 'muros', 'edicion_muros.png')
    fosos_mask = load_mask(J, 'fosos', 'edicion_fosos.png')
    print('máscaras: muros %d px, fosos %d px' % (int(muros_mask.sum()), int(fosos_mask.sum())))
    trazos = J.get('trazos') or []
    if not trazos:
        print('La edición no trae trazos; vuelve a generar desde editor.html.')
        sys.exit(1)

    snap = 0.0 if args.sin_snap else args.snap
    terrain = Terrain()
    internos = set(int(v) for v in str(args.internos).split(',') if v.strip() != '')

    # centro de la red (para la escala) y nº de trazos de muros
    muro_idx = [i for i, t in enumerate(trazos) if t.get('capa') == 'muros']
    allpts = np.vstack([np.asarray(trazos[i]['puntos'], float) for i in muro_idx])
    center = allpts.mean(0)
    scale = args.escala
    print('centro de la red (%.1f, %.1f); escala %.3f; snap %.1f m; trazos internos: %s' % (center[0], center[1], scale, snap, sorted(internos)))

    # 1) fosos: eje de la máscara pintada
    fosos_pts = extract_axis(fosos_mask)
    # 2) muros internos (piedra y madera) y empalizadas exteriores (solo madera)
    muros_pts, pal_pts = [], []
    for i, st in enumerate(trazos):
        if st.get('capa') != 'muros':
            continue
        only = [st]
        if i in internos:
            muros_pts += strokes_to_lines(only, 'muros', mask=muros_mask, snap=snap, terrain=terrain, sign=+1.0, scale=scale, center=center)
        else:
            pal_pts += strokes_to_lines(only, 'muros', mask=muros_mask, snap=snap, terrain=terrain, sign=+1.0, scale=scale, center=center)

    # ordenar
    order = {'Suroeste': 0, 'Oeste': 1, 'Noroeste': 2, 'Norte': 3, 'Sur': 4, 'Este': 5}
    muros_pts.sort(key=lambda P: (centroid(P)[0], centroid(P)[1]))
    pal_pts.sort(key=lambda P: (order[zone(*centroid(P))], centroid(P)[0], centroid(P)[1]))

    # 3) puertas
    puertas = []
    if args.puertas.strip().lower() != 'ninguna':
        if args.puertas.strip():
            for item in args.puertas.split(';'):
                parts = item.split(',', 3)
                if len(parts) >= 3:
                    puertas.append((float(parts[0]), float(parts[1]), float(parts[2]), parts[3].strip() if len(parts) > 3 else 'Puerta'))
        else:
            puertas = list(PUERTAS_DEFECTO)
        # si el trazado se ha escalado, las puertas giran igual alrededor del centro
        puertas = [(center[0] + scale * (x - center[0]), center[1] + scale * (z - center[1]), an, nom) for x, z, an, nom in puertas]

    allm = []
    for i, P in enumerate(fosos_pts):
        c = centroid(P)
        nom = 'Foso del extremo SO (corte oeste-suroeste)' if c[0] < -150 else 'Foso del extremo NE'
        allm.append(dict(id='F%d' % (i + 1), tipo='foso', de=compass(P[0], P[-1]), a=compass(P[-1], P[0]), nombre=nom, puntos=P))
    for i, (x, z, an, nom) in enumerate(puertas):
        allm.append(dict(id='P%d' % (i + 1), tipo='puerta', de='', a='', nombre=nom, ancho=an, puntos=[[round(x, 1), round(z, 1)]]))
    for i, P in enumerate(muros_pts):
        allm.append(dict(id='M%02d' % (i + 1), tipo='muro', de='', a='', nombre='Muralla del aro interno (%s)' % zone(*centroid(P)), puntos=P))
    for i, P in enumerate(pal_pts):
        z = zone(*centroid(P))
        allm.append(dict(id='E%02d' % (i + 1), tipo='empalizada', de='', a='', nombre='Empalizada exterior (%s)' % z, puntos=P))
    for m in allm:
        if m['tipo'] in ('muro', 'empalizada', 'foso'):
            P = m['puntos']
            m['de'] = compass(P[0], P[-1]); m['a'] = compass(P[-1], P[0])

    tot_m = sum(plen(m['puntos']) for m in allm if m['tipo'] == 'muro')
    tot_e = sum(plen(m['puntos']) for m in allm if m['tipo'] == 'empalizada')
    tot_f = sum(plen(m['puntos']) for m in allm if m['tipo'] == 'foso')
    pl = J.get('plano', {})
    data = dict(
        origen=('Intxur (Albiztur/Tolosa, Gipuzkoa). Trazado pintado a mano sobre el MDE 1 m en editor.html '
                '(plano de Bertan colocado con centro (%.1f, %.1f) m, ancho %.1f m, giro %.2f°), adelgazado y suavizado con '
                'tools/edicion_a_murallas.py (escala %.3f respecto al centro de la red%s). '
                'Aro interno = murallas de piedra y madera; defensas exteriores = empalizadas de madera; puertas = portillo del SO y '
                'accesos laterales SO/NE (Barandiarán 1957).'
                % (pl.get('cx', 0), pl.get('cz', 0), pl.get('ancho', 0), pl.get('giro', 0), scale,
                   ('; arrimo suave a la cresta de relieve del MDE ≤ %.1f m' % snap) if snap > 0 else '')),
        como=('Coordenadas en metros: x = este, z = sur respecto al centro del recorte (UTM 30N 569535.2, 4774049.6). '
              'Cada entrada: id, tipo ("muro" | "empalizada" | "foso" | "puerta"), de/a (rumbos de los extremos), nombre y puntos [[x,z],...]. '
              'muro = muralla de piedra y madera (dos paramentos de losas, relleno y palizada en la coronación); '
              'empalizada = palizada de madera exenta (defensa exterior de menor entidad); '
              'foso = banda azulada llana sobre el eje de la zanja; puerta = punto [[x,z]] con "ancho" (m): abre un hueco en el muro '
              'más cercano y se marcan las jambas y el dintel de madera.'),
        muros=allm,
    )
    json.dump(data, open(args.salida, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('escrito %s: %d muros (%.0f m) + %d empalizadas (%.0f m) + %d fosos (%.0f m) + %d puertas ; %d pts' % (
        args.salida, len(muros_pts), tot_m, len(pal_pts), tot_e, len(fosos_pts), tot_f, len(puertas), sum(len(m['puntos']) for m in allm)))
    for m in allm:
        print('  %-4s %-10s %2d pts %6.1f m  %s' % (m['id'], m['tipo'], len(m['puntos']), plen(m['puntos']), m['nombre']))


if __name__ == '__main__':
    main()