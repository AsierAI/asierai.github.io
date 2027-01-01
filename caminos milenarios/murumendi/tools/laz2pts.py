#!/usr/bin/env python
"""laz2pts.py — LAZ originales (data/laz) -> binario compacto de los puntos del recorte.

Genera una sola vez (fuera del navegador) lo que antes se descomprimia en cada carga:
    data/laz_recorte.bin   puntos del recorte 600x600 m, en 3 bloques: suelo | hierba | arboles
    data/laz_recorte.json  recuentos, offsets y tamano de registro

Formato por punto (little-endian):
    suelo   : px u16, pz u16, py u16, R u8, G u8, B u8              (9 bytes)
    hierba  : px u16, pz u16, py u16, R u8, G u8, B u8, clase u8   (10 bytes; clase 3 o 4)
    arboles : px u16, pz u16, py u16, R u8, G u8, B u8              (9 bytes)
    px = (x_este + 300) * 100 cm · pz = (z_sur + 300) * 100 cm · py = (cota - 560) * 100 cm

Uso:  python tools/laz2pts.py --laz-dir data/laz --out-dir data
"""
import argparse
import glob
import json
import os

import laspy
import numpy as np

CX, CY = 564929.2, 4771303.4     # centro del recorte (UTM 30N)
HALF = 300.0
Z_BASE = 560.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--laz-dir', required=True)
    ap.add_argument('--out-dir', required=True)
    a = ap.parse_args()

    xs, ys, zs, cs, rs, gs, bs = [], [], [], [], [], [], []
    for f in sorted(glob.glob(os.path.join(a.laz_dir, '*.laz'))):
        las = laspy.read(f)
        x = np.asarray(las.x) - CX
        y = np.asarray(las.y) - CY
        m = (np.abs(x) <= HALF) & (np.abs(y) <= HALF)
        c = np.asarray(las.classification)
        m &= (c >= 2) & (c <= 5)
        xs.append(x[m]); ys.append(y[m]); zs.append(np.asarray(las.z)[m] - Z_BASE); cs.append(c[m])
        rs.append((np.asarray(las.red) >> 8)[m]); gs.append((np.asarray(las.green) >> 8)[m]); bs.append((np.asarray(las.blue) >> 8)[m])
        print(os.path.basename(f), '->', int(m.sum()), 'pts utiles')
    x = np.concatenate(xs); y = np.concatenate(ys); z = np.concatenate(zs)
    c = np.concatenate(cs); r = np.concatenate(rs); g = np.concatenate(gs); b = np.concatenate(bs)

    # mundo: x = este, z = sur (positivo al sur)  -> px, pz en cm
    px = np.round((x + HALF) * 100).astype('<u2')
    pz = np.round((-y + HALF) * 100).astype('<u2')      # y = norte -> z = -y
    py = np.round(z * 100).astype('<u2')
    assert px.max() < 60001 and pz.max() < 60001 and py.min() >= 0 and py.max() < 65535, (px.max(), pz.max(), py.min(), py.max())

    out_root = os.path.join(a.out_dir, 'laz_recorte')
    meta = {'magic': 'MURU_PTS1', 'coords': 'x=este, z=sur (m) = u16/100 - 300; cota (m) = 560 + py/100', 'bloques': {}}
    offset = 0
    with open(out_root + '.bin', 'wb') as fh:
        for name, sel, stride in [('suelo', c == 2, 9), ('hierba', (c == 3) | (c == 4), 10), ('arboles', c == 5, 9)]:
            n = int(sel.sum())
            rec = np.zeros((n, stride), dtype=np.uint8)
            rec[:, 0:2] = px[sel].view(np.uint8).reshape(-1, 2)
            rec[:, 2:4] = pz[sel].view(np.uint8).reshape(-1, 2)
            rec[:, 4:6] = py[sel].view(np.uint8).reshape(-1, 2)
            rec[:, 6] = r[sel]; rec[:, 7] = g[sel]; rec[:, 8] = b[sel]
            if name == 'hierba':
                rec[:, 9] = c[sel].astype(np.uint8)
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
