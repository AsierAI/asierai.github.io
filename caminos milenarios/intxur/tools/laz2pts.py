#!/usr/bin/env python
"""laz2pts.py — LAZ originales -> binario compacto de los puntos del recorte (Intxur).

Genera una sola vez, fuera del navegador:
    data/laz_recorte.bin   puntos del recorte, en 3 bloques: suelo | hierba | arboles
    data/laz_recorte.json  recuentos, offsets y tamano de registro

Formato por punto (little-endian):
    suelo   : px u16, pz u16, py u16, R u8, G u8, B u8              (9 bytes)
    hierba  : px u16, pz u16, py u16, R u8, G u8, B u8, clase u8   (10 bytes; clase 3 o 4)
    arboles : px u16, pz u16, py u16, R u8, G u8, B u8              (9 bytes)
    px = (x_este + half) * 50 (pasos de 2 cm) · pz = (z_sur + half) * 50 · py = (cota - zbase) * 100 cm

Uso:  python tools/laz2pts.py --laz-dir data/laz --out-dir data --cx 569535.2 --cy 4774049.6 --half 600 --zbase 430 --stride 4
"""
import argparse
import glob
import json
import os

import laspy
import numpy as np


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--laz-dir', required=True)
    ap.add_argument('--out-dir', required=True)
    ap.add_argument('--cx', type=float, required=True)
    ap.add_argument('--cy', type=float, required=True)
    ap.add_argument('--half', type=float, default=600.0)
    ap.add_argument('--zbase', type=float, default=430.0)
    ap.add_argument('--stride', type=int, default=4, help='conservar 1 de cada N puntos de cada bloque (p.ej. 2 = mitad)')
    a = ap.parse_args()

    xs, ys, zs, cs, rs, gs, bs = [], [], [], [], [], [], []
    for f in sorted(glob.glob(os.path.join(a.laz_dir, '*.laz'))):
        las = laspy.read(f)
        x = np.asarray(las.x) - a.cx
        y = np.asarray(las.y) - a.cy
        m = (np.abs(x) <= a.half) & (np.abs(y) <= a.half)
        c = np.asarray(las.classification)
        m &= (c >= 2) & (c <= 5)
        xs.append(x[m]); ys.append(y[m]); zs.append(np.asarray(las.z)[m] - a.zbase); cs.append(c[m])
        rs.append((np.asarray(las.red) >> 8)[m]); gs.append((np.asarray(las.green) >> 8)[m]); bs.append((np.asarray(las.blue) >> 8)[m])
        print(os.path.basename(f), '->', int(m.sum()), 'pts utiles')
    x = np.concatenate(xs); y = np.concatenate(ys); z = np.concatenate(zs)
    c = np.concatenate(cs); r = np.concatenate(rs); g = np.concatenate(gs); b = np.concatenate(bs)

    # x,z en unidades de 2 cm (half=600 m -> 0..60000 cabe en u16); y (cota) en cm
    px = np.round((x + a.half) * 50).astype('<u2')
    pz = np.round((-y + a.half) * 50).astype('<u2')       # y = norte -> z = -y (sur)
    py = np.round(z * 100).astype('<u2')
    assert px.max() < 65535 and pz.max() < 65535 and py.min() >= 0 and py.max() < 65535, (px.max(), pz.max(), py.min(), py.max())

    out_root = os.path.join(a.out_dir, 'laz_recorte')
    meta = {'magic': 'MURU_PTS1', 'stride': a.stride, 'half': a.half, 'xz_unit': 0.02, 'y_unit': 0.01, 'zbase': a.zbase,
            'coords': f'x=este, z=sur (m) = u16*0.02 - {a.half}; cota (m) = {a.zbase} + py*0.01', 'bloques': {}}
    offset = 0
    with open(out_root + '.bin', 'wb') as fh:
        for name, sel, stride in [('suelo', c == 2, 9), ('hierba', (c == 3) | (c == 4), 10), ('arboles', c == 5, 9)]:
            idx = np.where(sel)[0][::a.stride]                       # submuestreo uniforme opcional
            n = int(len(idx))
            rec = np.zeros((n, stride), dtype=np.uint8)
            rec[:, 0:2] = px[idx].view(np.uint8).reshape(-1, 2)
            rec[:, 2:4] = pz[idx].view(np.uint8).reshape(-1, 2)
            rec[:, 4:6] = py[idx].view(np.uint8).reshape(-1, 2)
            rec[:, 6] = r[idx]; rec[:, 7] = g[idx]; rec[:, 8] = b[idx]
            if name == 'hierba':
                rec[:, 9] = c[idx].astype(np.uint8)
            fh.write(rec.tobytes())
            meta['bloques'][name] = {'n': n, 'offset': offset, 'stride': stride}
            offset += n * stride
            print(f'{name}: {n} pts ({n * stride:,} bytes)')
    meta['bytes'] = offset
    with open(out_root + '.json', 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, indent=1)
    print('escrito', out_root + '.bin', f'{offset / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
