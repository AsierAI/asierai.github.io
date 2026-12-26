#!/usr/bin/env python
"""Modelo arquitectonico interpretativo del Palacio de Miramar (Donostia).

Genera una malla 3D por materiales a partir de la huella OSM del palacio
(way 184853018) y de las alturas LiDAR (torre al oeste, cubiertas de 37-41 m,
pico de la torre en torno a 50,8 m). No es un levantamiento: es una
reconstruccion volumetrica reconocible (zocalo de piedra, ladrillo, cubiertas
de teja, gabletes de entramado, galerias de madera, torre octogonal).

Salidas:
  data/processed/palace_mesh.npz   -> mallas por material en coordenadas del visor
  data/processed/palace.json       -> materiales, estadisticas y puntos de interes
  data/processed/palace.glb        -> copia GLB independiente del palacio

Uso:  .venv\\Scripts\\python scripts\\build_palace.py
"""
from __future__ import annotations

import json
import math
import time
from pathlib import Path

import mapbox_earcut as earcut
import numpy as np
from shapely.geometry import Polygon

from geo_utils import BBOX_UTM, CENTER_UTM, DEM, PALACE_UTM, PROCESSED, ROOT, load_osm, lonlat_to_utm
from meshkit import Frame, MeshBuilder, hex_to_rgba

Z_REF = 0.0
MODEL_CX, MODEL_CY = CENTER_UTM
# Centro de la huella OSM del palacio y ejes locales (calculados en el analisis).
PALACE_C = np.array([581228.96327955, 4796242.90904575])
PALACE_ANGLE_DEG = -28.4
GROUND_Z = 24.2          # cota de referencia del zocalo del palacio
STONE_H = 4.0            # altura del zocalo de piedra

MATERIALS = {
    "brick":       {"color": "#9b4b36", "roughness": 0.92, "metallic": 0.0},
    "brick_dark":  {"color": "#84402d", "roughness": 0.92, "metallic": 0.0},
    "stone":       {"color": "#8c897b", "roughness": 0.95, "metallic": 0.0},
    "stone_dark":  {"color": "#706d62", "roughness": 0.95, "metallic": 0.0},
    "stone_light": {"color": "#c9bea6", "roughness": 0.9, "metallic": 0.0},
    "cream":       {"color": "#e3d8c1", "roughness": 0.9, "metallic": 0.0},
    "timber":      {"color": "#4a2d1d", "roughness": 0.85, "metallic": 0.0},
    "timber_light": {"color": "#6a432b", "roughness": 0.85, "metallic": 0.0},
    "roof_tile":   {"color": "#a74a31", "roughness": 0.86, "metallic": 0.0},
    "roof_dark":   {"color": "#7f3527", "roughness": 0.88, "metallic": 0.0},
    "roof_slate":  {"color": "#3d4248", "roughness": 0.78, "metallic": 0.05},
    "glass":       {"color": "#20313b", "roughness": 0.18, "metallic": 0.35},
    "frame":       {"color": "#e7ddc8", "roughness": 0.8, "metallic": 0.0},
    "door":        {"color": "#3b2a20", "roughness": 0.8, "metallic": 0.0},
    "terracotta":  {"color": "#b35c3a", "roughness": 0.9, "metallic": 0.0},
    "metal_dark":  {"color": "#2e3034", "roughness": 0.45, "metallic": 0.7},
    "verdigris":   {"color": "#5c7c6d", "roughness": 0.7, "metallic": 0.2},
}

WALL_DEFAULT = "brick"


# --------------------------------------------------------------------------- #
#  Utilidades geometricas                                                     #
# --------------------------------------------------------------------------- #

def add_slab(mb, frame, mat, pts_uvw, thickness=0.22):
    """Losa de cubierta: cara superior + canto + cara inferior a partir de 4 puntos."""
    P = [frame.p(*p) for p in pts_uvw]
    p0, p1, p2, p3 = P
    n = np.cross(p1 - p0, p2 - p0)
    ln = float(np.linalg.norm(n))
    if ln < 1e-9:
        return
    n = n / ln
    if n[1] < 0:
        n = -n
    B = [p - n * thickness for p in P]
    # cara superior (orden original)
    mb.add_quad(mat, P[0], P[1], P[2], P[3])
    # cara inferior invertida
    mb.add_quad(mat, B[0], B[3], B[2], B[1])
    # cantos
    for i in range(4):
        a, b = P[i], P[(i + 1) % 4]
        c, d = B[(i + 1) % 4], B[i]
        mb.add_quad(mat, a, c, d, b)


def add_band(mb, frame, mat, u0, u1, v0, v1, w0, w1, protrude=0.05):
    mb.box_uvw(frame, mat, u0 - protrude, u1 + protrude, v0 - protrude, v1 + protrude, w0, w1)


def add_window(mb, frame, face, const, s_center, w_center, width=1.05, height=1.85,
               frame_mat="frame", glass_mat="glass", sill_mat="stone_light",
               frame_w=0.11, frame_out=0.045, glass_out=0.065):
    """Ventana sobre un muro plano. face: n/s/e/w; const: v (n/s) o u (e/w)."""
    sign = {"n": 1, "s": -1, "e": 1, "w": -1}[face]

    def box(mat, s0, s1, w0, w1, d0, d1):
        if face in ("n", "s"):
            a, b = sorted((const + sign * d0, const + sign * d1))
            mb.box_uvw(frame, mat, s0, s1, a, b, w0, w1)
        else:
            a, b = sorted((const + sign * d0, const + sign * d1))
            mb.box_uvw(frame, mat, a, b, s0, s1, w0, w1)

    hw, hh = width / 2.0, height / 2.0
    # marco
    box(frame_mat, s_center - hw - frame_w, s_center + hw + frame_w,
        w_center - hh - frame_w, w_center + hh + frame_w, 0.0, frame_out)
    # vidrio
    box(glass_mat, s_center - hw, s_center + hw, w_center - hh, w_center + hh,
        frame_out, glass_out)
    # parteluces
    m = 0.032
    box(frame_mat, s_center - m, s_center + m, w_center - hh, w_center + hh,
        glass_out, glass_out + 0.02)
    box(frame_mat, s_center - hw, s_center + hw, w_center - m, w_center + m,
        glass_out, glass_out + 0.02)
    # alfeizar
    if sill_mat:
        box(sill_mat, s_center - hw - 0.20, s_center + hw + 0.20,
            w_center - hh - 0.22, w_center - hh - 0.11, 0.0, 0.15)


def add_windows(mb, frame, b, faces, spacing=3.3, levels=None, width=1.05, height=1.85):
    """Reparte ventanas uniformemente en las fachadas indicadas."""
    if levels is None:
        levels = [2.35, 6.55, 10.35]
    eave = b["eave"]
    for face in faces:
        if face in ("n", "s"):
            s0, s1 = b["u0"], b["u1"]
            const = b["v1"] if face == "n" else b["v0"]
        else:
            s0, s1 = b["v0"], b["v1"]
            const = b["u1"] if face == "e" else b["u0"]
        L = s1 - s0
        if L < 2.0:
            continue
        margin = min(1.35, max(0.75, L * 0.18))
        span = max(0.1, L - 2 * margin)
        count = max(1, int(span / spacing) + 1)
        if count == 1:
            pos = [(s0 + s1) / 2.0]
        else:
            step = span / (count - 1)
            pos = [s0 + margin + i * step for i in range(count)]
        for lvl in levels:
            if lvl + height / 2.0 + 0.22 > eave - 0.18:
                continue
            if lvl - height / 2.0 < 0.75:
                continue
            for s in pos:
                add_window(mb, frame, face, const, s, lvl, width, height)


def gable_params(b, face):
    if face in ("e", "w"):
        s0, s1 = b["v0"], b["v1"]
        const = b["u1"] if face == "e" else b["u0"]
        s_axis, n_sign = "v", (1 if face == "e" else -1)
    else:
        s0, s1 = b["u0"], b["u1"]
        const = b["v1"] if face == "n" else b["v0"]
        s_axis, n_sign = "u", (1 if face == "n" else -1)
    return s0, s1, const, s_axis, n_sign


def add_gable_face(mb, frame, b, face, style="timber", window=True):
    """Gablete triangular (ladrillo visto o entramado claro con vigas oscuras)."""
    s0, s1, const, s_axis, n_sign = gable_params(b, face)
    eave, ridge = b["eave"], b["ridge"]
    s_mid = (s0 + s1) / 2.0
    width = s1 - s0
    H = ridge - eave
    mat = "cream" if style == "timber" else "brick_dark"
    if face in ("e", "w"):
        mb.tri_local(frame, mat, (const, s0, eave), (const, s1, eave), (const, s_mid, ridge))
    else:
        mb.tri_local(frame, mat, (s0, const, eave), (s1, const, eave), (s_mid, const, ridge))

    if style == "timber":
        T = 0.16
        D = 0.075
        # zapata inferior
        mb.beam_plane(frame, "timber", s_axis, const, n_sign, s0 + 0.05, eave + 0.10,
                      s1 - 0.05, eave + 0.10, T, D)
        # dos postes laterales y tornapuntas
        for sgn in (-1, 1):
            sp = s_mid + sgn * 0.24 * width
            h_side = eave + 0.44 * H
            mb.beam_plane(frame, "timber", s_axis, const, n_sign, sp, eave + 0.06,
                          sp, h_side, T, D)
            mb.beam_plane(frame, "timber", s_axis, const, n_sign,
                          s_mid + sgn * 0.24 * width, eave + 0.12 * H,
                          s_mid, eave + 0.42 * H, 0.14, D)
        # tirante horizontal
        mb.beam_plane(frame, "timber", s_axis, const, n_sign,
                      s_mid - 0.27 * width, eave + 0.44 * H,
                      s_mid + 0.27 * width, eave + 0.44 * H, T, D)
        # montante central bajo la ventana
        w_win = eave + 0.67 * H
        win_w = min(0.86, 0.16 * width)
        win_h = min(1.02, 0.24 * H)
        if window:
            mb.beam_plane(frame, "timber", s_axis, const, n_sign, s_mid, eave + 0.05,
                          s_mid, w_win - win_h / 2.0 - 0.12, T, D)
            mb.beam_plane(frame, "timber", s_axis, const, n_sign, s_mid, w_win + win_h / 2.0 + 0.12,
                          s_mid, ridge - 0.18, 0.14, D)
            add_window(mb, frame, face, const, s_mid, w_win, win_w, win_h,
                       frame_mat="timber", glass_mat="glass", sill_mat=None,
                       frame_w=0.065, frame_out=0.07, glass_out=0.09)
        else:
            mb.beam_plane(frame, "timber", s_axis, const, n_sign, s_mid, eave + 0.05,
                          s_mid, ridge - 0.18, T, D)
    else:
        if window and H > 2.2:
            w_win = eave + 0.40 * H
            add_window(mb, frame, face, const, s_mid, w_win, min(0.9, 0.17 * width), min(1.05, 0.3 * H),
                       frame_mat="frame", glass_mat="glass", sill_mat="stone_light",
                       frame_w=0.07, frame_out=0.055, glass_out=0.08)


def add_gable_block(mb, frame, name, u0, u1, v0, v1, eave, ridge, ridge_axis="u",
                    wall=WALL_DEFAULT, stone_h=STONE_H, gable_style="timber",
                    window_faces=("n", "s", "e", "w"), windows=True, spacing=3.3,
                    levels=None, foundation=2.6, roof_mat="roof_tile", overhang=0.58,
                    win_width=1.05, win_height=1.85, gable_faces=None, roof_thickness=0.22,
                    bands=True, window=True):
    """Volumen de planta rectangular con cubierta a dos aguas y gabletes."""
    b = {"name": name, "u0": float(u0), "u1": float(u1), "v0": float(v0), "v1": float(v1),
         "eave": float(eave), "ridge": float(ridge), "ridge_axis": ridge_axis}
    # zocalo de piedra
    if stone_h > 0:
        mb.box_uvw(frame, "stone", u0, u1, v0, v1, -foundation, stone_h)
    # cuerpo de ladrillo
    if eave > stone_h:
        mb.box_uvw(frame, wall, u0, u1, v0, v1, stone_h, eave)
    if bands:
        if stone_h > 0:
            add_band(mb, frame, "stone_light", u0, u1, v0, v1, stone_h - 0.10, stone_h + 0.10, protrude=0.055)
        add_band(mb, frame, "stone_light", u0, u1, v0, v1, eave - 0.13, eave + 0.09, protrude=0.09)
    # huecos
    if windows:
        add_windows(mb, frame, b, window_faces, spacing=spacing, levels=levels,
                    width=win_width, height=win_height)
    # gabletes
    if gable_faces is None:
        gable_faces = ("w", "e") if ridge_axis == "u" else ("s", "n")
    for face in gable_faces:
        add_gable_face(mb, frame, b, face, style=gable_style, window=window)
    # cubierta
    if ridge_axis == "u":
        vm = (v0 + v1) / 2.0
        half = (v1 - v0) / 2.0
        slope = (ridge - eave) / half
        we = eave - overhang * slope
        ua, ub = u0 - overhang, u1 + overhang
        van, vbs = v1 + overhang, v0 - overhang
        north = [(ua, van, we), (ua, vm, ridge), (ub, vm, ridge), (ub, van, we)]
        south = [(ua, vbs, we), (ub, vbs, we), (ub, vm, ridge), (ua, vm, ridge)]
        add_slab(mb, frame, roof_mat, north, roof_thickness)
        add_slab(mb, frame, roof_mat, south, roof_thickness)
        mb.box_uvw(frame, "roof_dark", ua, ub, vm - 0.19, vm + 0.19, ridge - 0.12, ridge + 0.16)
        # alero: tabla de madera bajo el borde
        mb.box_uvw(frame, "timber", ua, ub, van - 0.04, van + 0.06, we - 0.30, we - 0.04)
        mb.box_uvw(frame, "timber", ua, ub, vbs - 0.06, vbs + 0.04, we - 0.30, we - 0.04)
    else:
        um = (u0 + u1) / 2.0
        half = (u1 - u0) / 2.0
        slope = (ridge - eave) / half
        we = eave - overhang * slope
        va, vb = v0 - overhang, v1 + overhang
        ues, uws = u1 + overhang, u0 - overhang
        east = [(ues, va, we), (ues, vb, we), (um, vb, ridge), (um, va, ridge)]
        west = [(uws, vb, we), (uws, va, we), (um, va, ridge), (um, vb, ridge)]
        add_slab(mb, frame, roof_mat, east, roof_thickness)
        add_slab(mb, frame, roof_mat, west, roof_thickness)
        mb.box_uvw(frame, "roof_dark", um - 0.19, um + 0.19, va, vb, ridge - 0.12, ridge + 0.16)
        mb.box_uvw(frame, "timber", ues - 0.04, ues + 0.06, va, vb, we - 0.30, we - 0.04)
        mb.box_uvw(frame, "timber", uws - 0.06, uws + 0.04, va, vb, we - 0.30, we - 0.04)
    return b


def add_chimney(mb, frame, u, v, w_base, height=2.3, width=0.95, mat="brick", pots=2, orient="u"):
    """Chimenea de ladrillo con cornisa de piedra y sombreretes ceramicos."""
    w0 = w_base - 1.3
    w1 = w_base + height
    mb.box_uvw(frame, mat, u - width / 2, u + width / 2, v - width / 2, v + width / 2, w0, w1)
    mb.box_uvw(frame, "stone_light", u - width / 2 - 0.14, u + width / 2 + 0.14,
               v - width / 2 - 0.14, v + width / 2 + 0.14, w1, w1 + 0.18)
    mb.box_uvw(frame, "stone_dark", u - width / 2 - 0.05, u + width / 2 + 0.05,
               v - width / 2 - 0.05, v + width / 2 + 0.05, w1 - 0.12, w1)
    if pots > 0:
        center_ground = frame.p(u, v, 0.0)
        for k in range(pots):
            off = (k - (pots - 1) / 2.0) * 0.42
            uu, vv = (u + off, v) if orient == "u" else (u, v + off)
            c = frame.p(uu, vv, 0.0)
            mb.prism("terracotta", c, 0.17, w1 + 0.18, w1 + 0.72, sides=8, rot=math.pi / 8,
                     axis_u=frame.U3, axis_v=frame.V3, top=True)


def add_chimney_row(mb, frame, b, fracs=(0.28, 0.72), height=2.2, pots=2, width=0.95):
    if b["ridge_axis"] == "u":
        vm = (b["v0"] + b["v1"]) / 2.0
        for f in fracs:
            add_chimney(mb, frame, b["u0"] + f * (b["u1"] - b["u0"]), vm, b["ridge"], height, width, pots=pots, orient="u")
    else:
        um = (b["u0"] + b["u1"]) / 2.0
        for f in fracs:
            add_chimney(mb, frame, um, b["v0"] + f * (b["v1"] - b["v0"]), b["ridge"], height, width, pots=pots, orient="v")


def add_cross_gable(mb, frame, name, uc, width, v_existing, side, eave, ridge, depth=4.2, embed=1.4,
                    wall=WALL_DEFAULT, levels=None, spacing=2.6, gable_style="timber", foundation=2.6):
    """Gablete que sobresale de una fachada norte (side=+1) o sur (side=-1)."""
    u0, u1 = uc - width / 2.0, uc + width / 2.0
    if side > 0:
        v0, v1 = v_existing - embed, v_existing + depth
        front = "n"
    else:
        v0, v1 = v_existing - depth, v_existing + embed
        front = "s"
    return add_gable_block(mb, frame, name, u0, u1, v0, v1, eave, ridge, ridge_axis="v",
                           wall=wall, gable_style=gable_style, window_faces=(front,),
                           spacing=spacing, levels=levels or [2.35, 6.55, 10.35],
                           foundation=foundation, win_width=1.0, win_height=1.85)


# --------------------------------------------------------------------------- #
#  Torres, galerias y elementos singulares                                    #
# --------------------------------------------------------------------------- #

def add_window_tower(mb, frame, tu, tv, half, levels=(6.6, 10.6, 14.4)):
    for lvl in levels:
        for face, const, s_axis in (("n", tv + half, "u"), ("s", tv - half, "u"),
                                    ("e", tu + half, "v"), ("w", tu - half, "v")):
            for off in (-1.95, 1.95):
                sc = (tu + off) if s_axis == "u" else (tv + off)
                add_window(mb, frame, face, const, sc, lvl, 0.95, 1.85,
                           frame_mat="frame", glass_mat="glass", sill_mat="stone_light")


def add_octagon_band(mb, mat, center, U3, V3, radius, h0, h1, sides=8, rot=math.pi / 8, lift=0.055, width_frac=0.78):
    """Banda de paneles (vidrio o madera) sobre las caras de un prisma octogonal."""
    for k in range(sides):
        am = rot + (k + 0.5) * 2 * math.pi / sides
        apo = radius * math.cos(math.pi / sides)
        n = U3 * math.cos(am) + V3 * math.sin(am)
        tg = -U3 * math.sin(am) + V3 * math.cos(am)
        chord = 2 * radius * math.sin(math.pi / sides)
        c = center + n * (apo + lift)
        hw = chord * width_frac / 2.0
        p0 = c - tg * hw + np.array([0, h0, 0])
        p1 = c + tg * hw + np.array([0, h0, 0])
        p2 = c + tg * hw + np.array([0, h1, 0])
        p3 = c - tg * hw + np.array([0, h1, 0])
        mb.add_quad(mat, p0, p1, p2, p3)


def add_tower(mb, frame, tu=-42.35, tv=14.0, half=4.25):
    """Torreon occidental: fuste cuadrado de ladrillo, galeria octogonal y chapitel."""
    # fuste
    mb.box_uvw(frame, "stone", tu - half, tu + half, tv - half, tv + half, -3.0, STONE_H)
    mb.box_uvw(frame, "brick_dark", tu - half, tu + half, tv - half, tv + half, STONE_H, 19.15)
    for w0, w1, pr in ((STONE_H - 0.11, STONE_H + 0.12, 0.075), (10.1, 10.3, 0.06), (17.15, 17.45, 0.075)):
        add_band(mb, frame, "stone_light", tu - half, tu + half, tv - half, tv + half, w0, w1, protrude=pr)
    # pequeñas bandas verticales de piedra en las esquinas (sugieren sillares)
    for su in (-1, 1):
        for sv in (-1, 1):
            cu = tu + su * (half - 0.15)
            cv = tv + sv * (half - 0.15)
            mb.box_uvw(frame, "stone_light", cu - 0.22, cu + 0.22, cv - 0.22, cv + 0.22,
                       STONE_H + 0.2, 17.15)
    add_window_tower(mb, frame, tu, tv, half)
    # remate del fuste (balcon corrido)
    mb.ring_band("stone_light", frame.p(tu, tv, 0.0), 4.9, 5.35, 18.72, 18.98,
                 sides=8, rot=math.pi / 8, axis_u=frame.U3, axis_v=frame.V3)
    # galeria octogonal
    c = frame.p(tu, tv, 0.0)
    mb.prism("cream", c, 4.95, 18.95, 21.35, sides=8, rot=math.pi / 8, top=True, bottom=False,
             axis_u=frame.U3, axis_v=frame.V3)
    # ventanales oscuros y carpinteria de madera
    for h0, h1 in ((19.35, 20.95),):
        add_octagon_band(mb, "glass", c, frame.U3, frame.V3, 4.95, h0, h1, lift=0.06, width_frac=0.74)
    for h0, h1 in ((19.08, 19.34), (20.94, 21.24)):
        add_octagon_band(mb, "timber", c, frame.U3, frame.V3, 4.98, h0, h1, lift=0.075, width_frac=0.94)
    # montantes en las ochos esquinas
    for k in range(8):
        ang = math.pi / 8 + k * 2 * math.pi / 8
        radial = frame.U3 * math.cos(ang) + frame.V3 * math.sin(ang)
        tang = -frame.U3 * math.sin(ang) + frame.V3 * math.cos(ang)
        pc = c + radial * 5.02 + np.array([0, 20.15, 0])
        mb.oriented_box("timber", pc, radial, np.array([0, 1, 0]), tang, 0.20, 2.42, 0.18)
    # alero y chapitel octogonal de pizarra
    mb.ring_band("roof_slate", c, 4.85, 5.86, 21.28, 21.64, sides=8, rot=math.pi / 8,
                 axis_u=frame.U3, axis_v=frame.V3)
    mb.cone("roof_slate", c, 5.80, 21.56, 26.05, sides=8, rot=math.pi / 8,
            axis_u=frame.U3, axis_v=frame.V3)
    # pinaculo y veleta
    mb.prism("metal_dark", c, 0.075, 26.0, 27.05, sides=6, rot=0.0, top=True,
             axis_u=frame.U3, axis_v=frame.V3)
    mb.oriented_box("metal_dark", c + np.array([0, 26.55, 0]),
                    frame.U3, np.array([0, 1, 0]), frame.V3, 0.62, 0.05, 0.05)
    # pequenos gabletes en las cuatro caras principales de la galeria
    for ang in (0, math.pi / 2, math.pi, -math.pi / 2):
        radial = frame.U3 * math.cos(ang) + frame.V3 * math.sin(ang)
        tang = -frame.U3 * math.sin(ang) + frame.V3 * math.cos(ang)
        apo = 4.95 * math.cos(math.pi / 8)
        base = c + radial * (apo + 0.25) + np.array([0, 21.55, 0])
        # tejadillo triangular
        p0 = base - tang * 0.72 - radial * 0.20
        p1 = base + tang * 0.72 - radial * 0.20
        apex = base + radial * 0.55 + np.array([0, 1.05, 0])
        mb.add_tri("roof_slate", p0, p1, apex)
        mb.add_tri("roof_slate", p1, p0, apex - radial * 0.12)
        # frente claro con ventanita
        f0 = base - tang * 0.58 + np.array([0, 0.02, 0]) + radial * 0.02
        f1 = base + tang * 0.58 + np.array([0, 0.02, 0]) + radial * 0.02
        fa = base + radial * 0.42 + np.array([0, 0.86, 0])
        mb.add_tri("cream", f0, f1, fa)
    return {"u": tu, "v": tv, "top_h": 27.05}


def add_veranda(mb, frame, u0, u1, v_face, depth=2.5, level=4.35, top_at_wall=9.55, drop=0.95, posts=6):
    """Galeria de madera de dos alturas adosada a la fachada norte."""
    vo = v_face + depth
    # forjado de madera
    mb.box_uvw(frame, "timber_light", u0, u1, v_face, vo, level, level + 0.24)
    mb.box_uvw(frame, "timber", u0 - 0.1, u1 + 0.1, vo - 0.12, vo + 0.04, level - 0.06, level + 0.10)
    # pies derechos
    us = [u0 + i * (u1 - u0) / (posts - 1) for i in range(posts)]
    for u in us:
        mb.box_uvw(frame, "timber", u - 0.095, u + 0.095, vo - 0.095, vo + 0.095, 0.10, top_at_wall - drop - 0.12)
    # barandilla: larguero, pasamanos y balaustres
    rail_top = level + 1.08
    mb.box_uvw(frame, "timber", u0, u1, vo - 0.075, vo + 0.075, rail_top, rail_top + 0.13)
    mb.box_uvw(frame, "timber", u0, u1, vo - 0.06, vo + 0.06, level + 0.40, level + 0.50)
    n_bal = max(2, int((u1 - u0) / 0.33))
    for i in range(n_bal + 1):
        u = u0 + i * (u1 - u0) / n_bal
        if i in (0, n_bal) or all(abs(u - up) > 0.18 for up in us):
            mb.box_uvw(frame, "timber_light", u - 0.028, u + 0.028, vo - 0.035, vo + 0.035, level + 0.50, rail_top)
    # barandillas laterales
    for ue in (u0, u1):
        mb.box_uvw(frame, "timber", ue - 0.075, ue + 0.075, v_face, vo, rail_top, rail_top + 0.13)
        mb.box_uvw(frame, "timber", ue - 0.06, ue + 0.06, v_face, vo, level + 0.40, level + 0.50)
        for k in range(1, 7):
            vv = v_face + k * (vo - v_face) / 7
            mb.box_uvw(frame, "timber_light", ue - 0.028, ue + 0.028, vv - 0.03, vv + 0.03, level + 0.50, rail_top)
    # cobertizo de la galeria (vertiente hacia el norte)
    v_eave = vo + 0.48
    we = top_at_wall - drop - 0.12
    slab = [(u0 - 0.42, v_face, top_at_wall + 0.04), (u0 - 0.42, v_eave, we - 0.08),
            (u1 + 0.42, v_eave, we - 0.08), (u1 + 0.42, v_face, top_at_wall + 0.04)]
    add_slab(mb, frame, "roof_slate", slab, 0.14)
    mb.box_uvw(frame, "timber", u0 - 0.44, u1 + 0.44, v_eave - 0.05, v_eave + 0.07, we - 0.27, we - 0.02)


def add_prism_uw(mb, frame, mat, poly, v0, v1):
    """Extruye un poligono de Shapely en el plano (u, w) entre v0 y v1."""
    rings = [np.asarray(poly.exterior.coords)[:-1]]
    for r in poly.interiors:
        rings.append(np.asarray(r.coords)[:-1])
    verts = np.vstack(rings)
    ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
    tri = earcut.triangulate_float64(verts, ends).reshape(-1, 3)
    for a, b, c in tri:
        # cara norte (+v)
        mb.tri_local(frame, mat, (verts[a][0], v1, verts[a][1]), (verts[b][0], v1, verts[b][1]), (verts[c][0], v1, verts[c][1]))
        mb.tri_local(frame, mat, (verts[a][0], v0, verts[a][1]), (verts[c][0], v0, verts[c][1]), (verts[b][0], v0, verts[b][1]))
    # caras laterales
    for ring in rings:
        n = len(ring)
        for i in range(n):
            x0, w0 = ring[i]
            x1, w1 = ring[(i + 1) % n]
            a = (x0, v0, w0); b = (x1, v0, w1); c = (x1, v1, w1); d = (x0, v1, w0)
            mb.quad_local(frame, mat, (a, b, c, d))


def add_gatehouse(mb, frame, uc=63.2, v0=20.7, v1=23.1):
    """Puerta monumental de piedra con arco de medio punto, al este del palacio."""
    outer = Polygon([(uc - 3.1, -2.4), (uc + 3.1, -2.4), (uc + 3.1, 6.15), (uc - 3.1, 6.15)])
    # hueco: rectangulo + semicirculo
    r = 1.85
    spring = 3.95
    ang = np.linspace(0, math.pi, 25)
    arch = [(uc + r * math.cos(a), spring + r * math.sin(a)) for a in ang]
    opening = Polygon([(uc - r, -2.4), (uc + r, -2.4), (uc + r, spring)] + [tuple(p) for p in arch] + [(uc - r, spring)])
    if not opening.is_valid:
        opening = opening.buffer(0)
    wall = outer.difference(opening)
    add_prism_uw(mb, frame, "stone", wall, v0, v1)
    # dovelas y clave en la cara norte
    for k in range(9):
        a = math.pi * (k + 0.5) / 9
        r_in, r_out = r + 0.02, r + 0.52
        p_in = (uc + r_in * math.cos(a), spring + r_in * math.sin(a))
        p_out = (uc + r_out * math.cos(a), spring + r_out * math.sin(a))
        w = 0.07
        q = [(p_out[0] - w, v1 + 0.04, p_out[1]), (p_out[0] + w, v1 + 0.04, p_out[1]),
             (p_in[0] + w, v1 + 0.04, p_in[1]), (p_in[0] - w, v1 + 0.04, p_in[1])]
        mb.quad_local(frame, "stone_light", (q[0], q[1], q[2], q[3]))
    # jambas y remate
    for sgn in (-1, 1):
        uu = uc + sgn * (r + 0.28)
        mb.box_uvw(frame, "stone_light", uu - 0.22, uu + 0.22, v1, v1 + 0.07, -1.6, spring + 0.1)
    mb.box_uvw(frame, "stone_light", uc - 3.28, uc + 3.28, v0 - 0.10, v1 + 0.10, 6.12, 6.40)
    mb.box_uvw(frame, "stone_light", uc - 3.2, uc + 3.2, v0 - 0.04, v1 + 0.04, 4.05, 4.28)
    # clave
    mb.box_uvw(frame, "cream", uc - 0.28, uc + 0.28, v1 + 0.02, v1 + 0.10, spring + r - 0.10, spring + r + 0.55)
    # puerta de hierro forjado (barrotes)
    for k in range(11):
        uu = uc - r + 0.2 + k * (2 * r - 0.4) / 10
        mb.box_uvw(frame, "metal_dark", uu - 0.035, uu + 0.035, v0 + 0.8, v0 + 0.9, -0.6, spring + 1.0)
    for hh in (0.9, 2.5, 3.7):
        mb.box_uvw(frame, "metal_dark", uc - r + 0.15, uc + r - 0.15, v0 + 0.8, v0 + 0.9, hh, hh + 0.09)


def add_palace_ground(mb, frame):
    """Terraza de piedra y escalinata delantera (norte) para asentar el palacio."""
    # plataforma bajo la fachada norte
    mb.box_uvw(frame, "stone", -46.5, 58.0, 21.2, 28.8, -2.8, 0.18)
    mb.box_uvw(frame, "stone_light", -46.7, 58.2, 28.62, 29.18, -0.35, 0.32)
    # escalinata central (hacia el jardin)
    for i in range(4):
        w0 = 0.18 - i * 0.17
        v1 = 29.18 + i * 0.44
        mb.box_uvw(frame, "stone_light", 2.0, 9.5, 29.18 if i == 0 else 28.62 + i * 0.44, v1, -2.8, w0)
    # balaustrada sencilla en los extremos de la terraza
    for ua, ub in ((-46.3, -44.8), (56.0, 57.8)):
        mb.box_uvw(frame, "stone_light", ua, ub, 28.62, 28.98, 0.3, 1.1)
    # murete-jardin en el lado oeste de la terraza
    mb.box_uvw(frame, "stone", -47.6, -46.5, 14.0, 29.0, -2.0, 0.75)


# --------------------------------------------------------------------------- #
#  Conjunto principal                                                         #
# --------------------------------------------------------------------------- #

def build():
    t0 = time.time()
    dem = DEM()
    osm = load_osm()
    # comprobar que la huella OSM existe y su centro coincide con el esperado
    pal = next((e for e in osm["elements"] if e.get("type") == "way" and e.get("id") == 184853018), None)
    if pal is not None:
        pts = np.array([lonlat_to_utm(p["lon"], p["lat"]) for p in pal["geometry"]])
        if not (abs(pts[:, 0].mean() - PALACE_C[0]) < 8 and abs(pts[:, 1].mean() - PALACE_C[1]) < 8):
            print("Aviso: el centroide OSM del palacio difiere del esperado; se mantiene el marco local.")

    ang = math.radians(PALACE_ANGLE_DEG)
    U = np.array([math.cos(ang), math.sin(ang)])
    V = np.array([-U[1], U[0]])
    ox = PALACE_C[0] - MODEL_CX
    oz = -(PALACE_C[1] - MODEL_CY)
    frame = Frame((ox, GROUND_Z, oz), U, V)

    mb = MeshBuilder()
    for name, m in MATERIALS.items():
        mb.add_material(name, m["color"], m.get("roughness", 0.9), m.get("metallic", 0.0))

    blocks = {}

    # --- 1. zona oeste: ala baja de servicio ---
    blocks["oeste_ala"] = add_gable_block(
        mb, frame, "oeste_ala", -57.0, -42.0, -6.0, 12.0, 8.4, 11.9, ridge_axis="u",
        wall="brick", gable_style="timber", spacing=3.4, levels=[2.35, 6.3], foundation=2.8)
    add_chimney(mb, frame, -51.0, 3.0, 11.9, height=1.9, pots=2)

    # --- 2. cuerpo principal oeste (con torreon) ---
    west_main = add_gable_block(
        mb, frame, "oeste_principal", -42.0, -4.0, -7.0, 21.5, 12.6, 17.3, ridge_axis="u",
        wall="brick", gable_style="timber", spacing=3.25, levels=[2.35, 6.55, 10.35], foundation=3.0)
    add_chimney_row(mb, frame, west_main, fracs=(0.32, 0.68), height=2.35, pots=2)
    add_chimney(mb, frame, -8.5, 7.2, 17.3, height=2.1, pots=2)

    # gabletes norte (hacia el mar) del cuerpo oeste
    blocks["oeste_gable_n1"] = add_cross_gable(mb, frame, "oeste_gable_n1", -33.5, 5.4, 21.5, +1, 11.9, 17.05)
    blocks["oeste_gable_n2"] = add_cross_gable(mb, frame, "oeste_gable_n2", -22.0, 5.4, 21.5, +1, 11.9, 17.05)
    blocks["oeste_gable_n3"] = add_cross_gable(mb, frame, "oeste_gable_n3", -10.8, 5.0, 21.5, +1, 11.9, 16.95)
    # gabletes sur (hacia el parque)
    blocks["oeste_gable_s1"] = add_cross_gable(mb, frame, "oeste_gable_s1", -31.0, 5.2, -7.0, -1, 12.0, 17.0)
    blocks["oeste_gable_s2"] = add_cross_gable(mb, frame, "oeste_gable_s2", -15.0, 5.2, -7.0, -1, 12.0, 17.0)

    # --- 3. cuerpo de enlace central ---
    link = add_gable_block(
        mb, frame, "enlace", -4.0, 18.0, -1.5, 13.0, 10.2, 14.0, ridge_axis="u",
        wall="brick", gable_style="timber", spacing=3.25, levels=[2.35, 6.55], foundation=3.0)
    add_chimney_row(mb, frame, link, fracs=(0.5,), height=2.0, pots=2)
    blocks["enlace_gable_n"] = add_cross_gable(mb, frame, "enlace_gable_n", 6.5, 5.2, 13.0, +1, 9.7, 13.9)

    # --- 4. cuerpo principal este ---
    east_main = add_gable_block(
        mb, frame, "este_principal", 34.0, 56.0, 6.0, 23.5, 12.0, 16.1, ridge_axis="u",
        wall="brick", gable_style="timber", spacing=3.2, levels=[2.35, 6.55, 10.35], foundation=2.8)
    add_chimney_row(mb, frame, east_main, fracs=(0.30, 0.70), height=2.2, pots=2)
    blocks["este_gable_n1"] = add_cross_gable(mb, frame, "este_gable_n1", 41.8, 5.2, 23.5, +1, 11.4, 15.9)
    blocks["este_gable_n2"] = add_cross_gable(mb, frame, "este_gable_n2", 51.0, 4.8, 23.5, +1, 11.4, 15.8)
    blocks["este_gable_s1"] = add_cross_gable(mb, frame, "este_gable_s1", 45.5, 5.2, 6.0, -1, 11.4, 15.8)

    # --- 5. enlace bajo este y ala sur ---
    blocks["este_enlace"] = add_gable_block(
        mb, frame, "este_enlace", 18.0, 35.0, 4.0, 8.6, 8.1, 11.2, ridge_axis="u",
        wall="brick", gable_style="brick", spacing=3.2, levels=[2.35, 6.1], foundation=2.8,
        window_faces=("n", "s", "w"))
    blocks["sur_ala"] = add_gable_block(
        mb, frame, "sur_ala", 18.0, 34.0, -16.2, -4.0, 9.4, 12.8, ridge_axis="v",
        wall="brick", gable_style="timber", spacing=3.1, levels=[2.35, 6.55], foundation=2.8)
    add_chimney(mb, frame, 26.0, -10.0, 12.8, height=1.9, pots=2)

    # --- 6. ala este (vuelo largo norte-sur) ---
    east_wing = add_gable_block(
        mb, frame, "este_ala", 42.0, 65.0, -32.7, 8.0, 9.4, 12.7, ridge_axis="v",
        wall="brick", gable_style="timber", spacing=3.5, levels=[2.35, 6.55], foundation=2.8)
    add_chimney(mb, frame, 53.5, -22.0, 12.7, height=2.15, pots=2, orient="v")
    add_chimney(mb, frame, 53.5, -4.0, 12.7, height=2.0, pots=2, orient="v")
    add_chimney(mb, frame, 53.5, -29.0, 12.7, height=1.8, pots=1, orient="v")

    # --- 7. torreon occidental ---
    tower = add_tower(mb, frame, tu=-42.35, tv=14.0, half=4.25)

    # --- 8. galeria de madera en la fachada norte ---
    add_veranda(mb, frame, -6.8, 3.4, 21.5, depth=2.45, level=4.35, top_at_wall=9.55, drop=0.95, posts=6)

    # --- 9. terraza y escalinata ---
    add_palace_ground(mb, frame)

    # --- 10. portada monumental al este ---
    add_gatehouse(mb, frame, uc=63.3, v0=20.6, v1=23.0)
    # muro bajo de union con el ala este
    mb.box_uvw(frame, "stone", 64.25, 64.95, 7.6, 20.7, -1.6, 3.55)
    mb.box_uvw(frame, "stone_light", 64.12, 65.08, 7.6, 20.8, 3.5, 3.78)

    # --- estadisticas y exportacion ---
    stats = mb.stats()
    out = {}
    for mat, b in mb.buckets.items():
        out[f"v_{mat}"] = np.asarray(b["v"], dtype=np.float32).reshape(-1, 3)
        out[f"f_{mat}"] = np.asarray(b["f"], dtype=np.int32).reshape(-1, 3)
    np.savez_compressed(PROCESSED / "palace_mesh.npz", **out)

    # bounds
    all_v = np.vstack([np.asarray(b["v"]) for b in mb.buckets.values() if b["v"]])
    mn = all_v.min(axis=0)
    mx = all_v.max(axis=0)

    # hitos para el visor (coordenadas del visor)
    ulen = np.array([U[0], -U[1]]) / np.linalg.norm(U)  # (u_east, u_north) unit
    def w_xy(u, v):
        e = PALACE_C[0] + U[0] * u + V[0] * v
        n = PALACE_C[1] + U[1] * u + V[1] * v
        return [round(float(e - MODEL_CX), 2), round(float(-(n - MODEL_CY)), 2)]
    meta = {
        "name": "Palacio de Miramar",
        "subtitle": "Modelo arquitectonico interpretativo (huella OSM + LiDAR 2017)",
        "created": time.strftime("%Y-%m-%d"),
        "frame": {
            "center_utm": [float(PALACE_C[0]), float(PALACE_C[1])],
            "angle_deg": PALACE_ANGLE_DEG,
            "ground_z": GROUND_Z,
            "origin_viewer": [round(ox, 3), GROUND_Z, round(oz, 3)],
            "u_axis_utm": [float(U[0]), float(U[1])],
            "v_axis_utm": [float(V[0]), float(V[1])],
        },
        "materials": {k: {"color": v["color"], "roughness": v.get("roughness", 0.9), "metallic": v.get("metallic", 0.0)} for k, v in MATERIALS.items()},
        "blocks": {k: {kk: (vv if not isinstance(vv, np.generic) else float(vv)) for kk, vv in v.items()} for k, v in blocks.items()},
        "tower": tower,
        "bounds_viewer": {"min": mn.round(2).tolist(), "max": mx.round(2).tolist()},
        "stats": stats,
        "landmarks_viewer": {
            "palace": w_xy(-4.0, 8.0),
            "tower": w_xy(-42.35, 14.0),
            "veranda": w_xy(-1.7, 24.0),
            "gardens": w_xy(10.0, 55.0),
        },
    }
    (PROCESSED / "palace.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Palacio: {stats['vertices']:,} vertices, {stats['triangles']:,} triangulos, {len(mb.buckets)} materiales")
    print(f"Bounds visor: min {mn.round(1).tolist()} max {mx.round(1).tolist()}")
    print(f"Salida: {PROCESSED / 'palace_mesh.npz'} ({((PROCESSED / 'palace_mesh.npz').stat().st_size) / 1024:.0f} kB) en {time.time()-t0:.1f}s")
    return meta, mb


def main():
    build()


if __name__ == "__main__":
    main()
