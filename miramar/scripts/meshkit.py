"""Mini kit de construccion de mallas para el modelo del Palacio de Miramar.

Trabaja en coordenadas locales del modelo (x = este, y = altura, z = -norte,
origen en el centro del ambito) y usa un marco local (u, v, w) alineado con
el eje mayor del palacio. Todas las caras se acumulan por material para
exportar a GLB, Three.js y CAD sin depender de bibliotecas de modelado.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

W3 = np.array([0.0, 1.0, 0.0])


def hex_to_rgba(h, alpha=1.0):
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (r, g, b, alpha)


@dataclass
class Frame:
    """Marco local (u, v, w) en coordenadas locales del visor."""
    origin: np.ndarray
    U: np.ndarray
    V: np.ndarray

    def __post_init__(self):
        self.origin = np.asarray(self.origin, dtype=float)
        u = np.asarray(self.U, dtype=float)
        v = np.asarray(self.V, dtype=float)
        # (u_east, u_north) -> (x=east, y=up, z=-north)
        self.U3 = np.array([u[0], 0.0, -u[1]])
        self.V3 = np.array([v[0], 0.0, -v[1]])
        self.W3 = W3.copy()

    def p(self, u, v, w):
        return self.origin + self.U3 * u + self.V3 * v + self.W3 * w

    def direction(self, du, dv, dw=0.0):
        return self.U3 * du + self.V3 * dv + self.W3 * dw


class MeshBuilder:
    def __init__(self, materials=None):
        self.materials = dict(materials or {})
        self.buckets = {}

    def add_material(self, name, color, roughness=0.88, metallic=0.0, alpha=1.0):
        self.materials[name] = {"color": color, "roughness": roughness, "metallic": metallic, "alpha": alpha}

    def _bucket(self, mat):
        b = self.buckets.get(mat)
        if b is None:
            b = {"v": [], "f": []}
            self.buckets[mat] = b
        return b

    def add_tri(self, mat, a, b, c):
        bkt = self._bucket(mat)
        base = len(bkt["v"])
        bkt["v"].extend((tuple(map(float, a)), tuple(map(float, b)), tuple(map(float, c))))
        bkt["f"].append((base, base + 1, base + 2))

    def add_quad(self, mat, a, b, c, d):
        bkt = self._bucket(mat)
        base = len(bkt["v"])
        bkt["v"].extend((tuple(map(float, a)), tuple(map(float, b)), tuple(map(float, c)), tuple(map(float, d))))
        bkt["f"].append((base, base + 1, base + 2))
        bkt["f"].append((base, base + 2, base + 3))

    # ---- primitivas en el marco local (u, v, w) ----
    def box_uvw(self, frame, mat, u0, u1, v0, v1, w0, w1):
        u0, u1 = sorted((float(u0), float(u1)))
        v0, v1 = sorted((float(v0), float(v1)))
        w0, w1 = sorted((float(w0), float(w1)))
        P = lambda u, v, w: frame.p(u, v, w)
        # -w
        self.add_quad(mat, P(u0, v0, w0), P(u0, v1, w0), P(u1, v1, w0), P(u1, v0, w0))
        # +w
        self.add_quad(mat, P(u0, v0, w1), P(u1, v0, w1), P(u1, v1, w1), P(u0, v1, w1))
        # -v
        self.add_quad(mat, P(u0, v0, w0), P(u1, v0, w0), P(u1, v0, w1), P(u0, v0, w1))
        # +v
        self.add_quad(mat, P(u0, v1, w0), P(u0, v1, w1), P(u1, v1, w1), P(u1, v1, w0))
        # -u
        self.add_quad(mat, P(u0, v0, w0), P(u0, v0, w1), P(u0, v1, w1), P(u0, v1, w0))
        # +u
        self.add_quad(mat, P(u1, v0, w0), P(u1, v1, w0), P(u1, v1, w1), P(u1, v0, w1))

    def quad_local(self, frame, mat, pts_uvw):
        self.add_quad(mat, *[frame.p(*p) for p in pts_uvw])

    def tri_local(self, frame, mat, a, b, c):
        self.add_tri(mat, frame.p(*a), frame.p(*b), frame.p(*c))

    # ---- primitivas 3D en coordenadas del visor ----
    def box_world(self, mat, c, size):
        cx, cy, cz = c
        sx, sy, sz = size
        x0, x1 = cx - sx / 2, cx + sx / 2
        y0, y1 = cy - sy / 2, cy + sy / 2
        z0, z1 = cz - sz / 2, cz + sz / 2
        f = Frame((0, 0, 0), (1, 0), (0, 1))
        # Frame maps u->x, v->-z; usar directamente esquinas en x,y,z
        P = lambda x, y, z: np.array([x, y, z])
        self.add_quad(mat, P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1))  # bottom (-y)
        self.add_quad(mat, P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0))  # top (+y)
        self.add_quad(mat, P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), P(x1, y0, z0))  # -z
        self.add_quad(mat, P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1))  # +z
        self.add_quad(mat, P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0))  # -x
        self.add_quad(mat, P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1))  # +x

    def prism(self, mat, center, radius, h0, h1, sides=8, rot=math.pi / 8, top=True, bottom=False, axis_u=None, axis_v=None):
        """Prisma regular vertical (octogonal por defecto) en coordenadas del visor."""
        u = np.asarray(axis_u if axis_u is not None else (1, 0, 0), dtype=float)
        v = np.asarray(axis_v if axis_v is not None else (0, 0, -1), dtype=float)
        c = np.asarray(center, dtype=float)
        ring = [c + u * (radius * math.cos(rot + 2 * math.pi * k / sides)) + v * (radius * math.sin(rot + 2 * math.pi * k / sides)) for k in range(sides)]
        for k in range(sides):
            a, b = ring[k], ring[(k + 1) % sides]
            self.add_quad(mat, a + W3 * h0, b + W3 * h0, b + W3 * h1, a + W3 * h1)
        if top:
            p0 = c + W3 * h1
            for k in range(sides):
                self.add_tri(mat, p0, ring[k] + W3 * h1, ring[(k + 1) % sides] + W3 * h1)
        if bottom:
            p0 = c + W3 * h0
            for k in range(sides):
                self.add_tri(mat, p0, ring[(k + 1) % sides] + W3 * h0, ring[k] + W3 * h0)

    def cone(self, mat, center, radius, h0, h1, sides=8, rot=math.pi / 8, axis_u=None, axis_v=None):
        u = np.asarray(axis_u if axis_u is not None else (1, 0, 0), dtype=float)
        v = np.asarray(axis_v if axis_v is not None else (0, 0, -1), dtype=float)
        c = np.asarray(center, dtype=float)
        ring = [c + u * (radius * math.cos(rot + 2 * math.pi * k / sides)) + v * (radius * math.sin(rot + 2 * math.pi * k / sides)) for k in range(sides)]
        apex = c + W3 * h1
        for k in range(sides):
            self.add_tri(mat, ring[k] + W3 * h0, ring[(k + 1) % sides] + W3 * h0, apex)

    def ring_band(self, mat, center, r_in, r_out, h0, h1, sides=8, rot=math.pi / 8, axis_u=None, axis_v=None):
        """Anillo prismatico (por ejemplo alero octogonal) con tapas superior e inferior."""
        u = np.asarray(axis_u if axis_u is not None else (1, 0, 0), dtype=float)
        v = np.asarray(axis_v if axis_v is not None else (0, 0, -1), dtype=float)
        c = np.asarray(center, dtype=float)

        def pt(r, k, h):
            a = rot + 2 * math.pi * k / sides
            return c + u * (r * math.cos(a)) + v * (r * math.sin(a)) + W3 * h

        for k in range(sides):
            k2 = (k + 1) % sides
            # exterior
            self.add_quad(mat, pt(r_out, k, h0), pt(r_out, k2, h0), pt(r_out, k2, h1), pt(r_out, k, h1))
            # interior
            self.add_quad(mat, pt(r_in, k, h0), pt(r_in, k, h1), pt(r_in, k2, h1), pt(r_in, k2, h0))
            # tapa superior
            self.add_quad(mat, pt(r_in, k, h1), pt(r_out, k, h1), pt(r_out, k2, h1), pt(r_in, k2, h1))
            # tapa inferior
            self.add_quad(mat, pt(r_in, k, h0), pt(r_in, k2, h0), pt(r_out, k2, h0), pt(r_out, k, h0))

    def flat_cap(self, mat, center, radius, h, sides=8, rot=math.pi / 8, axis_u=None, axis_v=None, up=True):
        u = np.asarray(axis_u if axis_u is not None else (1, 0, 0), dtype=float)
        v = np.asarray(axis_v if axis_v is not None else (0, 0, -1), dtype=float)
        c = np.asarray(center, dtype=float)
        apex = c + W3 * h
        for k in range(sides):
            a = rot + 2 * math.pi * k / sides
            b = rot + 2 * math.pi * (k + 1) / sides
            p = c + u * (radius * math.cos(a)) + v * (radius * math.sin(a)) + W3 * h
            q = c + u * (radius * math.cos(b)) + v * (radius * math.sin(b)) + W3 * h
            if up:
                self.add_tri(mat, apex, p, q)
            else:
                self.add_tri(mat, apex, q, p)

    def beam_uvw(self, frame, mat, u0, u1, v0, v1, w0, w1):
        self.box_uvw(frame, mat, u0, u1, v0, v1, w0, w1)

    def oriented_box(self, mat, center, ex, ey, ez, sx, sy, sz):
        """Caja orientada: centro, tres ejes unitarios ortogonales y tamanos completos."""
        c = np.asarray(center, dtype=float)
        ex = np.asarray(ex, dtype=float) * (sx / 2.0)
        ey = np.asarray(ey, dtype=float) * (sy / 2.0)
        ez = np.asarray(ez, dtype=float) * (sz / 2.0)
        P = lambda a, b, d: c + ex * a + ey * b + ez * d
        self.add_quad(mat, P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1))
        self.add_quad(mat, P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1))
        self.add_quad(mat, P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1))
        self.add_quad(mat, P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1))
        self.add_quad(mat, P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1))
        self.add_quad(mat, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1))

    def beam_plane(self, frame, mat, s_axis, s_const, n_sign, s1, w1, s2, w2, thickness, depth):
        """Viga en un plano vertical de fachada.

        s_axis: 'u' si el plano es v=cte (fachada norte/sur), 'v' si es u=cte (este/oeste).
        s_const: coordenada fija (v o u).
        n_sign: +1 si la fachada mira a +v/+u, -1 si mira a -v/-u.
        s1,w1,s2,w2: extremos de la viga en el plano (s, w).
        thickness: grosor dentro del plano; depth: saliente hacia fuera.
        """
        ds, dw = s2 - s1, w2 - w1
        L = math.hypot(ds, dw)
        if L < 1e-6:
            return
        # vector unitario en el plano y su perpendicular
        tx, ty = ds / L, dw / L
        nx, ny = -ty, tx
        out = n_sign * 0.07  # ligero desplazamiento para evitar z-fighting
        d_out = abs(depth)
        pts = []
        for (q_s, q_w, off_in, off_out) in (
            (s1 - nx * thickness / 2, w1 - ny * thickness / 2, 0.0, 0.0),
            (s2 - nx * thickness / 2, w2 - ny * thickness / 2, 0.0, 0.0),
            (s2 + nx * thickness / 2, w2 + ny * thickness / 2, 0.0, 0.0),
            (s1 + nx * thickness / 2, w1 + ny * thickness / 2, 0.0, 0.0),
        ):
            # Two layers: interior (at s_const) and exterior (toward viewer)
            p_in = (q_s, s_const, q_w) if s_axis == "u" else (s_const, q_s, q_w)
            pts.append(frame.p(*p_in))
        # We build a beam box with its own local frame: easier using 3D points.
        # Recompute with plane coordinate mapping f(s, n, w).
        def P(s, n, w):
            if s_axis == "u":
                return frame.p(s, s_const + n_sign * (n + out), w)
            return frame.p(s_const + n_sign * (n + out), s, w)

        a1 = P(s1 - nx * thickness / 2, 0.0, w1 - ny * thickness / 2)
        a2 = P(s2 - nx * thickness / 2, 0.0, w2 - ny * thickness / 2)
        a3 = P(s2 + nx * thickness / 2, 0.0, w2 + ny * thickness / 2)
        a4 = P(s1 + nx * thickness / 2, 0.0, w1 + ny * thickness / 2)
        b1 = P(s1 - nx * thickness / 2, d_out, w1 - ny * thickness / 2)
        b2 = P(s2 - nx * thickness / 2, d_out, w2 - ny * thickness / 2)
        b3 = P(s2 + nx * thickness / 2, d_out, w2 + ny * thickness / 2)
        b4 = P(s1 + nx * thickness / 2, d_out, w1 + ny * thickness / 2)
        self.add_quad(mat, a1, a2, a3, a4)  # cara interior
        self.add_quad(mat, b1, b4, b3, b2)  # cara exterior
        self.add_quad(mat, a1, b1, b2, a2)
        self.add_quad(mat, a2, b2, b3, a3)
        self.add_quad(mat, a3, b3, b4, a4)
        self.add_quad(mat, a4, b4, b1, a1)

    def stats(self):
        out = {}
        total_v = total_f = 0
        for mat, b in self.buckets.items():
            nv, nf = len(b["v"]), len(b["f"])
            total_v += nv
            total_f += nf
            out[mat] = {"vertices": nv, "triangles": nf}
        return {"materials": out, "vertices": total_v, "triangles": total_f}
