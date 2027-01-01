# -*- coding: utf-8 -*-
"""Reajusta (refit) las líneas de data/murallas.json a las marcas de relieve del MDE y las deja limpias.

- Parte del trazado actual (p. ej. el pintado a mano en editor.html) como guía, pero lo reajusta con libertad:
  programación dinámica a lo largo de la normal de cada muestra (paso 2 m) maximizando
  signo·DoG(σ 8/1,5 m) − λ·t² con penalización de suavidad μ·(Δt)²; varias iteraciones.
  Muros y empalizadas → crestas de relieve (+DoG). Fosos → vaguada/zanja (−DoG, DoG 13/3 m); además, el eje de los
  fosos se fija con los puntos medidos en perfiles del DTM (fondo de zanja), no con la guía pintada.
- Limpieza: suavizado gaussiano a lo largo de la línea + simplificación RDP (pocos puntos de control ≈ spline).
- Uniones: si el extremo de un muro está a <5 m del extremo de otro muro, se hacen coincidir.
- Puertas: se proyectan sobre la línea del muro/empalizada más cercano para que el hueco quede bien centrado.

Uso:  python tools/refit_murallas.py [--salida data/murallas.json] [--guia data/murallas.json] [--solo-fosos]
"""
import argparse
import json
import math
import os

import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))     # carpeta intxur/
DATA = os.path.join(ROOT, 'data')

# Eje de los fosos medido en perfiles del DTM (fondo de la zanja; ver MORFOLOGIA.md):
# Foso SO completo por el norte (arranca en (-377, 62), como en el terreno) y acortado por el otro extremo: la base sur
# se corta bastante antes (antes llegaba hasta (-164, 281)); ahora termina en (-240, 279).
FOSO_SO = [(-377, 62), (-377, 72), (-379, 82), (-383, 94), (-388, 110), (-390, 128), (-389, 142), (-387, 155),
           (-386, 170), (-383, 182), (-381, 191), (-376, 199), (-369, 207), (-363, 213), (-358, 223), (-351, 233),
           (-343, 240), (-330, 247), (-320, 251), (-310, 254), (-300, 257), (-290, 261), (-280, 264), (-270, 269),
           (-260, 274), (-250, 277), (-240, 279)]
FOSO_NE = [(148, 93), (179, 61), (211, 29), (252, -10), (266, -26), (280, -46), (290, -64), (294, -80),
           (295, -98), (294, -118), (294, -138), (295, -155), (296, -172)]


class Terrain:
    def __init__(self):
        meta = json.load(open(os.path.join(DATA, 'intxur_dtm.json')))
        n = meta['cols']; self.half = n * meta['cell'] / 2
        q = np.fromfile(os.path.join(DATA, 'intxur_dtm_1m.bin'), dtype='<u2').reshape(meta['rows'], n).astype(float)
        z = meta['z_base'] + q * meta['z_scale']
        self.DOG = gaussian_filter(z, 8) - gaussian_filter(z, 1.5)
        self.DOGM = gaussian_filter(z, 13) - gaussian_filter(z, 3.0)

    def sample(self, arr, x, z):
        return map_coordinates(arr, [np.asarray(z, float) + self.half, np.asarray(x, float) + self.half], order=1, mode='nearest')


def resample(P, step=2.0):
    P = np.asarray(P, float)
    seg = np.hypot(*np.diff(P, axis=0).T)
    L = np.concatenate([[0], np.cumsum(seg)])
    m = max(2, int(round(L[-1] / step)) + 1)
    s = np.linspace(0, L[-1], m)
    return np.stack([np.interp(s, L, P[:, 0]), np.interp(s, L, P[:, 1])], 1)


def smooth_poly(P, sigma_m=6.0, step=2.0):
    P = resample(P, step)
    sig = sigma_m / step
    x = gaussian_filter1d(P[:, 0], sig, mode='nearest'); z = gaussian_filter1d(P[:, 1], sig, mode='nearest')
    x[0], z[0], x[-1], z[-1] = P[0, 0], P[0, 1], P[-1, 0], P[-1, 1]
    return np.stack([x, z], 1)


def normals(P):
    T = np.gradient(P, axis=0)
    L = np.hypot(T[:, 0], T[:, 1]) + 1e-9
    T = T / L[:, None]
    return np.stack([T[:, 1], -T[:, 0]], 1)


def dp_offsets(terrain, P, sign, R, lam, mu, dog, step=0.5):
    """Desplazamiento óptimo por muestra a lo largo de la normal (DP: unario + suavidad)."""
    N = normals(P)
    k = int(round(2 * R / step)) + 1
    ts = np.linspace(-R, R, k)
    S = np.zeros((len(P), k))
    for i in range(len(P)):
        S[i] = sign * terrain.sample(dog, P[i, 0] + N[i, 0] * ts, P[i, 1] + N[i, 1] * ts) - lam * ts * ts
    V = S[0].copy(); back = np.zeros((len(P), k), int)
    for i in range(1, len(P)):
        M = V[None, :] - mu * (ts[:, None] - ts[None, :]) ** 2
        back[i] = np.argmax(M, axis=1)
        V = S[i] + M[np.arange(k), back[i]]
    idx = np.zeros(len(P), int); idx[-1] = int(np.argmax(V))
    for i in range(len(P) - 1, 0, -1):
        idx[i - 1] = back[i, idx[i]]
    return ts[idx], N


def refit_line(terrain, pts, sign=1.0, R=6.0, lam=0.012, mu=0.08, iters=3, damp=0.8, dog=None, sm=4.0):
    P = resample(pts, 2.0)
    for _ in range(iters):
        offs, N = dp_offsets(terrain, P, sign, R, lam, mu, terrain.DOG if dog is None else dog)
        offs = gaussian_filter(offs, 1.5, mode='nearest') * damp
        P = P + N * offs[:, None]
        P = smooth_poly(P, sm, 2.0)
        P = resample(P, 2.0)
    return P


def band_center_offsets(terrain, P, R=7.0, dog=None, minv=0.15, frac=0.45):
    """Para cada muestra: centro (media ponderada) de la banda positiva contigua de DoG alrededor de su máximo.
    Devuelve el desplazamiento a lo largo de la normal y las normales."""
    dog = terrain.DOG if dog is None else dog
    N = normals(P)
    ts = np.arange(-R, R + 1e-6, 0.5)
    offs = np.zeros(len(P))
    for i in range(len(P)):
        v = terrain.sample(dog, P[i, 0] + N[i, 0] * ts, P[i, 1] + N[i, 1] * ts)
        k = int(np.argmax(v))
        if v[k] < minv:
            continue
        thr = max(minv, frac * v[k])
        lo = k
        while lo > 0 and v[lo - 1] > thr:
            lo -= 1
        hi = k
        while hi < len(ts) - 1 and v[hi + 1] > thr:
            hi += 1
        w = np.clip(v[lo:hi + 1], 0, None)
        c = float(np.sum(ts[lo:hi + 1] * w) / max(1e-9, np.sum(w)))
        offs[i] = c * min(1.0, v[k] / 0.6)
    return offs, N


def center_refit(terrain, pts, R=7.0, iters=4, damp=0.85, sm=6.0):
    """Reencaja la línea en el CENTRO de la marca de relieve (banda positiva de DoG) en vez de en su borde."""
    P = resample(pts, 2.0)
    for _ in range(iters):
        offs, N = band_center_offsets(terrain, P, R=R)
        offs = np.clip(offs, -R * 0.8, R * 0.8)
        offs = gaussian_filter1d(offs, 2.0, mode='nearest') * damp
        P = P + N * offs[:, None]
        P = smooth_poly(P, sm, 2.0)
        P = resample(P, 2.0)
    return P


def rdp(P, eps):
    P = np.asarray(P, float)
    if len(P) < 3:
        return P
    a, b = P[0], P[-1]; ab = b - a; L = np.hypot(*ab)
    if L < 1e-9:
        d = np.hypot(*(P - a).T)
    else:
        d = np.abs(ab[0] * (P[:, 1] - a[1]) - ab[1] * (P[:, 0] - a[0])) / L
    i = int(np.argmax(d))
    if d[i] > eps:
        return np.vstack([rdp(P[:i + 1], eps)[:-1], rdp(P[i:], eps)])
    return np.vstack([a, b])


def clean_curve(P, sm=10.0, eps=0.9, max_seg=35.0):
    """Curva limpia: suavizado fuerte + simplificación RDP + puntos intermedios si un tramo queda muy largo."""
    Q = smooth_poly(P, sm, 2.0)
    C = rdp(Q, eps)
    out = [C[0]]
    for a, b in zip(C[:-1], C[1:]):
        L = np.hypot(*(b - a))
        nseg = max(1, int(math.ceil(L / max_seg)))
        for k in range(1, nseg + 1):
            out.append(a + (b - a) * (k / nseg))
    return np.asarray(out)


def proj_point(p, P):
    P = np.asarray(P, float)
    best = (1e9, None)
    p = np.asarray(p, float)
    for a, b in zip(P[:-1], P[1:]):
        ab = b - a
        t = np.clip(np.dot(p - a, ab) / max(1e-9, np.dot(ab, ab)), 0, 1)
        q = a + t * ab
        d = float(np.hypot(*(p - q)))
        if d < best[0]:
            best = (d, q)
    return best


def fmt(C):
    return [[round(float(x), 1), round(float(z), 1)] for x, z in C]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--guia', default=os.path.join(DATA, 'murallas.json'))
    ap.add_argument('--salida', default=os.path.join(DATA, 'murallas.json'))
    ap.add_argument('--solo-fosos', action='store_true', help='solo recalcula los fosos (deja muros/empalizadas tal cual)')
    ap.add_argument('--solo-internos-y-fosos', action='store_true',
                    help='solo recalcula los fosos y los muros indicados en --internos (centro de la marca); el resto queda tal cual')
    ap.add_argument('--internos', default='M01,M02,M03',
                    help='ids de los muros del aro interno que se reencajan en el CENTRO de la banda de relieve (resto: refit a cresta, como antes)')
    args = ap.parse_args()
    internos = set(s.strip() for s in args.internos.split(',') if s.strip())

    M = json.load(open(args.guia, encoding='utf-8'))
    T = Terrain()
    out = dict(M); lineas = []
    ni = no = 0
    for m in M['muros']:
        d = dict(m)
        if m['tipo'] == 'puerta':
            lineas.append(d); continue
        if m['tipo'] == 'foso':
            c = (np.mean([p[0] for p in m['puntos']]), np.mean([p[1] for p in m['puntos']]))
            pts = FOSO_SO if c[0] < -150 else FOSO_NE
            C = clean_curve(np.asarray(pts, float), sm=7.0, eps=0.7, max_seg=45.0)
        elif args.solo_fosos:
            lineas.append(d); continue
        elif m['id'] in internos:
            P = center_refit(T, m['puntos'], R=7.0, iters=4, sm=6.0)
            C = clean_curve(P, sm=12.0, eps=1.0, max_seg=35.0)
        elif args.solo_internos_y_fosos:
            lineas.append(d); continue
        else:
            P = refit_line(T, m['puntos'], sign=+1.0, R=7.0, lam=0.008, mu=0.06, iters=3, sm=4.0)
            C = clean_curve(P, sm=10.0, eps=0.9, max_seg=35.0)
        ni += len(m['puntos']); no += len(C)
        print('  %-4s %-10s %3d -> %2d pts' % (m['id'], m['tipo'], len(m['puntos']), len(C)))
        d['puntos'] = fmt(C)
        lineas.append(d)

    # unir extremos de muros casi coincidentes (<5 m)
    muros = [d for d in lineas if d['tipo'] == 'muro']
    for a in muros:
        for b in muros:
            if a is b:
                continue
            for ka in (0, -1):
                pa = np.asarray(a['puntos'][ka], float)
                for kb in (0, -1):
                    pb = np.asarray(b['puntos'][kb], float)
                    if np.hypot(*(pa - pb)) < 5.0:
                        a['puntos'][ka] = list(b['puntos'][kb])
    # puertas: proyectar sobre la línea más cercana (muro/empalizada) y actualizar su nombre/zona no hace falta
    for g in lineas:
        if g['tipo'] != 'puerta':
            continue
        p = np.asarray(g['puntos'][0], float)
        best = (1e9, None, None)
        for m in lineas:
            if m['tipo'] not in ('muro', 'empalizada'):
                continue
            d, q = proj_point(p, m['puntos'])
            if d < best[0]:
                best = (d, q, m)
        if best[1] is not None and best[0] < 6.0:
            g['puntos'] = fmt([best[1]])
            print('  puerta %s -> %s (%.1f m de su trazo) sobre %s' % (g['id'], g['puntos'][0], best[0], best[2]['id']))

    out['muros'] = lineas
    out['origen'] = (M.get('origen', '') + ' Reajuste final con tools/refit_murallas.py: líneas reajustadas a las marcas de relieve del MDE '
                     '(DP sobre DoG, muros/empalizadas a crestas; fosos medidos en perfiles del DTM) y simplificadas a splines con pocos puntos.').strip()
    json.dump(out, open(args.salida, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('escrito %s: %d -> %d pts en muros/empalizadas/fosos' % (args.salida, ni, no))
    tot = {}
    for m in lineas:
        P = np.asarray(m['puntos'], float)
        L = float(np.hypot(*np.diff(P, axis=0).T).sum()) if len(P) > 1 else 0.0
        tot[m['tipo']] = (tot.get(m['tipo'], (0, 0.0))[0] + 1, tot.get(m['tipo'], (0, 0.0))[1] + L)
    for k, (nn, L) in tot.items():
        print('  %-10s %2d  %6.0f m' % (k, nn, L))


if __name__ == '__main__':
    main()