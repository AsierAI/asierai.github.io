# -*- coding: utf-8 -*-
"""Convierte los splines (y puertas) dibujados en editor.html (data/edicion_trazado.json) en data/murallas.json.

- Cada spline trae {"capa": "muro" | "foso", "controles": [[x,z]...], "puntos": [[x,z]...]}: se usa "puntos"
  (curva ya muestreada y pegada al terreno), se suaviza, se muestrea cada 3 m y se simplifica (RDP 0,5 m).
- Fusión con lo que ya había en data/murallas.json: una línea actual se sustituye cuando al menos --cobertura (0,5) de sus
  puntos quedan a ≤ --dist m del spline nuevo (o viceversa). Las líneas no cubiertas se conservan. Si el editor no trae
  splines (solo puertas), se conservan todas las líneas actuales.
- Puertas: si el editor envía "puertas": [{x, z, ancho}], se usan esas (sustituyen a las puertas anteriores); si no, se
  conservan las anteriores. Cada puerta se proyecta sobre el muro más cercano (≤ 8 m).

Uso:  python tools/splines_a_murallas.py [--cobertura 0.5] [--dist 14] [--salida data/murallas.json]
"""
import argparse
import json
import math
import os

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))     # carpeta intxur/
DATA = os.path.join(ROOT, 'data')


def resample(P, step=2.0):
    P = np.asarray(P, float)
    if len(P) < 2:
        return P
    seg = np.hypot(*np.diff(P, axis=0).T)
    L = np.concatenate([[0], np.cumsum(seg)])
    if L[-1] < 1e-6:
        return P[:1]
    m = max(2, int(round(L[-1] / step)) + 1)
    s = np.linspace(0, L[-1], m)
    return np.stack([np.interp(s, L, P[:, 0]), np.interp(s, L, P[:, 1])], 1)


def smooth(P, it=2):
    P = P.copy()
    for _ in range(it):
        if len(P) > 2:
            P[1:-1] = 0.25 * P[:-2] + 0.5 * P[1:-1] + 0.25 * P[2:]
    return P


def rdp(P, eps):
    P = np.asarray(P, float)
    if len(P) < 3:
        return P
    a, b = P[0], P[-1]; ab = b - a; L = np.hypot(*ab)
    d = np.hypot(*(P - a).T) if L < 1e-9 else np.abs(ab[0] * (P[:, 1] - a[1]) - ab[1] * (P[:, 0] - a[0])) / L
    i = int(np.argmax(d))
    if d[i] > eps:
        return np.vstack([rdp(P[:i + 1], eps)[:-1], rdp(P[i:], eps)])
    return np.vstack([a, b])


def plen(P):
    P = np.asarray(P, float)
    return float(np.hypot(*np.diff(P, axis=0).T).sum()) if len(P) > 1 else 0.0


def dist_to_polyline(p, P):
    """Distancia mínima de uno o varios puntos a una polilínea P."""
    p = np.atleast_2d(np.asarray(p, float))
    P = np.asarray(P, float)
    d = np.full(len(p), 1e9)
    if len(P) == 1:
        return np.hypot(*(p - P[0]).T)
    for a, b in zip(P[:-1], P[1:]):
        ab = b - a
        L2 = float(np.dot(ab, ab))
        if L2 < 1e-12:
            dd = np.hypot(*(p - a).T)
        else:
            t = np.clip(((p - a) @ ab) / L2, 0, 1)
            q = a + t[:, None] * ab
            dd = np.hypot(*(p - q).T)
        d = np.minimum(d, dd)
    return d


def nearest_on_polyline(p, P):
    p = np.asarray(p, float); P = np.asarray(P, float)
    best = (1e18, None)
    if len(P) == 1:
        return float(np.hypot(*(p - P[0]))), P[0]
    for a, b in zip(P[:-1], P[1:]):
        ab = b - a
        t = np.clip(np.dot(p - a, ab) / max(1e-12, float(np.dot(ab, ab))), 0, 1)
        q = a + t * ab
        dd = float(np.hypot(*(p - q)))
        if dd < best[0]:
            best = (dd, q)
    return best


def centroid(P):
    a = np.asarray(P, float)
    return float(a[:, 0].mean()), float(a[:, 1].mean())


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


def fmt(P):
    return [[round(float(x), 1), round(float(z), 1)] for x, z in P]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cobertura', type=float, default=0.5, help='fracción de la línea actual que debe quedar cerca del spline para sustituirla')
    ap.add_argument('--dist', type=float, default=14.0, help='distancia (m) para considerar que un spline cubre una línea actual')
    ap.add_argument('--salida', default=os.path.join(DATA, 'murallas.json'))
    args = ap.parse_args()

    jpath = os.path.join(DATA, 'edicion_trazado.json')
    if not os.path.exists(jpath):
        print('No existe', jpath, '— dibuja en editor.html y pulsa «Generar resultado».')
        return
    J = json.load(open(jpath, encoding='utf-8'))
    sp_in = J.get('splines') or []
    puertas_in = J.get('puertas')            # None = el editor no las envía (se conservan); [] = borradas todas
    if not sp_in and puertas_in is None:
        print('La edición no trae splines ni puertas.')
        return

    # splines nuevos → polilineas suavizadas y simplificadas
    nuevos = []
    for s in sp_in:
        P = s.get('puntos') or s.get('controles') or []
        if len(P) < 2:
            continue
        W = resample(np.asarray(P, float), 2.0)
        W = smooth(W, 2)
        W = resample(W, 3.0)
        W = rdp(W, 0.5)
        if plen(W) < 5:
            continue
        nuevos.append(dict(capa='foso' if s.get('capa') == 'foso' else 'muro', puntos=fmt(W)))

    # líneas y puertas actuales
    cur = dict(muros=[])
    mpath = os.path.join(DATA, 'murallas.json')
    if os.path.exists(mpath):
        cur = json.load(open(mpath, encoding='utf-8'))
    old_lines = [m for m in cur.get('muros', []) if m.get('tipo') in ('muro', 'empalizada', 'foso')]
    old_gates = [m for m in cur.get('muros', []) if m.get('tipo') == 'puerta']

    replaced = set()
    for i, o in enumerate(old_lines):
        Po = np.asarray(o['puntos'], float)
        if len(Po) < 2:
            continue
        so = resample(Po, 3.0)
        for n in nuevos:
            if n['capa'] != ('foso' if o['tipo'] == 'foso' else 'muro'):
                continue
            cov_o = float(np.mean(dist_to_polyline(so, n['puntos']) <= args.dist))
            cov_n = float(np.mean(dist_to_polyline(n['puntos'], Po) <= args.dist))
            if cov_o >= args.cobertura or cov_n >= args.cobertura:
                replaced.add(i); break
    kept = [o for i, o in enumerate(old_lines) if i not in replaced]
    print('splines nuevos: %d (%s)' % (len(nuevos), ', '.join('%s:%d' % (k, sum(1 for n in nuevos if n['capa'] == k)) for k in ('muro', 'foso'))))
    print('líneas actuales sustituidas: %d de %d ; conservadas: %d' % (len(replaced), len(old_lines), len(kept)))

    order = {'Suroeste': 0, 'Oeste': 1, 'Noroeste': 2, 'Norte': 3, 'Sur': 4, 'Este': 5}
    allm = []
    # ---- fosos
    fosos = [dict(puntos=o['puntos']) for o in kept if o['tipo'] == 'foso'] + [dict(puntos=n['puntos']) for n in nuevos if n['capa'] == 'foso']
    fosos.sort(key=lambda m: centroid(m['puntos'])[0])
    for i, f in enumerate(fosos):
        P = f['puntos']; c = centroid(P)
        nom = 'Foso del extremo SO (corte oeste-suroeste)' if c[0] < -150 else 'Foso del extremo NE'
        allm.append(dict(id='F%d' % (i + 1), tipo='foso', de=compass(P[0], P[-1]), a=compass(P[-1], P[0]), nombre=nom, puntos=P))
    # ---- muros (conservados + nuevos), renumerados M01.. por zona y x
    muros = [dict(nombre=o.get('nombre', ''), nuevo=False, puntos=o['puntos']) for o in kept if o['tipo'] in ('muro', 'empalizada')]
    muros += [dict(nombre='', nuevo=True, puntos=n['puntos']) for n in nuevos if n['capa'] == 'muro']
    muros.sort(key=lambda m: (order[zone(*centroid(m['puntos']))], centroid(m['puntos'])[0], centroid(m['puntos'])[1]))
    for i, m in enumerate(muros):
        m['id'] = 'M%02d' % (i + 1)
        m['tipo'] = 'muro'
        if m['nuevo'] or not m['nombre']:
            m['nombre'] = 'Muralla (%s)' % zone(*centroid(m['puntos']))
        elif m['nombre'].startswith('Empalizada'):
            m['nombre'] = m['nombre'].replace('Empalizada exterior', 'Muralla exterior')
        P = m['puntos']
        m['de'] = compass(P[0], P[-1]); m['a'] = compass(P[-1], P[0])
        del m['nuevo']
        allm.append(m)
    muro_lines = [m for m in allm if m['tipo'] == 'muro']

    # ---- puertas
    if puertas_in is not None:
        gsrc = []
        for i, g in enumerate(puertas_in):
            x, z = float(g.get('x', 0)), float(g.get('z', 0))
            if 'x' not in g and g.get('puntos'):
                x, z = float(g['puntos'][0][0]), float(g['puntos'][0][1])
            an = float(g.get('ancho', 3.0))
            nom = None
            for og in old_gates:
                if np.hypot(og['puntos'][0][0] - x, og['puntos'][0][1] - z) < 2.5:
                    nom = og.get('nombre')
            gsrc.append(dict(x=x, z=z, ancho=an, nombre=nom or ('Puerta %d' % (i + 1))))
    else:
        gsrc = [dict(x=float(g['puntos'][0][0]), z=float(g['puntos'][0][1]), ancho=float(g.get('ancho', 3.0)),
                     nombre=g.get('nombre') or 'Puerta') for g in old_gates]
    for i, g in enumerate(gsrc):
        p = np.asarray([g['x'], g['z']], float)
        best = (1e18, None)
        for m in muro_lines:
            d, q = nearest_on_polyline(p, m['puntos'])
            if d < best[0]:
                best = (d, q)
        pts = [[round(float(best[1][0]), 1), round(float(best[1][1]), 1)]] if (best[1] is not None and best[0] <= 12.0) else [[round(g['x'], 1), round(g['z'], 1)]]
        allm.append(dict(id='P%d' % (i + 1), tipo='puerta', de='', a='', nombre=g['nombre'], ancho=g['ancho'], puntos=pts))

    tot_m = sum(plen(m['puntos']) for m in allm if m['tipo'] == 'muro')
    tot_f = sum(plen(m['puntos']) for m in allm if m['tipo'] == 'foso')
    pl = J.get('plano', {})
    data = dict(
        origen=('Intxur (Albiztur/Tolosa, Gipuzkoa). Trazado redibujado con splines sobre el MDE 1 m en editor.html '
                '(plano de Bertan: centro (%.1f, %.1f) m, ancho %.1f m, giro %.2f°; murallas anteriores como referencia); '
                'splines Catmull-Rom pegados al terreno, suavizados y muestreados cada 3 m con tools/splines_a_murallas.py. '
                'Se sustituyeron %d de las %d líneas anteriores y se añadieron %d splines nuevos; puertas %s.'
                % (pl.get('cx', 0), pl.get('cz', 0), pl.get('ancho', 0), pl.get('giro', 0), len(replaced), len(old_lines), len(nuevos),
                   'enviadas desde el editor' if puertas_in is not None else 'conservadas de la edición anterior')),
        como=('Coordenadas en metros: x = este, z = sur respecto al centro del recorte (UTM 30N 569535.2, 4774049.6). '
              'Cada entrada: id, tipo ("muro" | "foso" | "puerta"), de/a (rumbos de los extremos), nombre y puntos [[x,z],...]. '
              'muro = muralla de piedra y madera; foso = banda azulada llana sobre el eje de la zanja; puerta = punto [[x,z]] con "ancho" (m) '
              'que abre un hueco en el muro más cercano.'),
        muros=allm,
    )
    json.dump(data, open(args.salida, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('escrito %s: %d muros (%.0f m) + %d fosos (%.0f m) + %d puertas ; %d pts' % (
        args.salida, len(muro_lines), tot_m, sum(1 for m in allm if m['tipo'] == 'foso'), tot_f, len(gsrc), sum(len(m['puntos']) for m in allm)))
    for m in allm:
        extra = (' ancho %.1f' % m['ancho']) if m['tipo'] == 'puerta' else ''
        print('  %-4s %-6s %3d pts %6.1f m  %s%s' % (m['id'], m['tipo'], len(m['puntos']), plen(m['puntos']), m['nombre'], extra))


if __name__ == '__main__':
    main()