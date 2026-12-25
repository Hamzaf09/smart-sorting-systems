"""Synthetix (project 6, formerly Pustache Sorter) - parametric 3D model (millimetres, Z up).
Outputs per-part binary STL, one merged assembly STL, and parts.json for the web viewer.
Pure numpy; no CAD kernel needed.  Run:  python3 src/pustache_cad.py
"""
import json
import math
import os
import struct
import numpy as np

OUT = os.path.join(os.path.dirname(__file__), '..', '3d')
CX = CY = 220.0                       # tube / chute axis
BANG = [36, 72, 144, 108]              # cup angles around the chute axis (deg)
RC = 190.0                             # bin arc radius
TX = 180.0                             # feed-tube axis (slider carries a cap from TX to CX)
CAP_D, CAP_H = 30.0, 14.0              # ASSUMED cap size: measure real caps before building
BORE = CAP_D + 2.0                     # must stay below sqrt(D^2 + H^2) so a cap cannot flip
assert BORE < math.hypot(CAP_D, CAP_H)


# ---------------------------------------------------------------- mesh helpers
def _fix(V, F):
    V = np.asarray(V, float)
    F = np.asarray(F, int)
    vol = np.einsum('ij,ij->i', V[F[:, 0]], np.cross(V[F[:, 1]], V[F[:, 2]])).sum() / 6
    if vol < 0:
        F = F[:, [0, 2, 1]]
    return V, F


def box(x, y, z, dx, dy, dz):
    V = [[x, y, z], [x + dx, y, z], [x + dx, y + dy, z], [x, y + dy, z],
         [x, y, z + dz], [x + dx, y, z + dz], [x + dx, y + dy, z + dz], [x, y + dy, z + dz]]
    F = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4],
         [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]]
    return _fix(V, F)


def lathe(profile, center=(0, 0, 0), axis='z', n=48):
    """Revolve a closed (r, c) polygon around the axis. axis in x|y|z."""
    P = np.asarray(profile, float)
    k = len(P)
    V = []
    for i in range(n):
        t = 2 * math.pi * i / n
        ct, st = math.cos(t), math.sin(t)
        for r, c in P:
            a, b = r * ct, r * st
            if axis == 'z':
                V.append([a, b, c])
            elif axis == 'y':
                V.append([a, c, b])
            else:
                V.append([c, a, b])
    V = np.asarray(V) + np.asarray(center, float)
    F = []
    for i in range(n):
        j = (i + 1) % n
        for m in range(k):
            m2 = (m + 1) % k
            a, b, c, d = i * k + m, j * k + m, j * k + m2, i * k + m2
            F += [[a, b, c], [a, c, d]]
    # degenerate triangles (profile points on the axis) are harmless for STL viewers
    return _fix(V, F)


def cyl(cx, cy, z0, h, r, axis='z', n=40):
    if axis == 'z':
        return lathe([(0, 0), (r, 0), (r, h), (0, h)], (cx, cy, z0), 'z', n)
    return lathe([(0, 0), (r, 0), (r, h), (0, h)], (cx, cy, z0), axis, n)


def prism(profile, w0, w1, mapper):
    """Convex 2-D profile (u, v) extruded across w in [w0, w1]; mapper(u, v, w) -> xyz."""
    n = len(profile)
    V = [mapper(u, v, w0) for u, v in profile] + [mapper(u, v, w1) for u, v in profile]
    F = []
    for i in range(1, n - 1):
        F += [[0, i, i + 1], [n, n + i + 1, n + i]]
    for i in range(n):
        j = (i + 1) % n
        F += [[i, j, n + j], [i, n + j, n + i]]
    return _fix(V, F)


def merge(meshes):
    Vs, Fs, off = [], [], 0
    for V, F in meshes:
        Vs.append(V)
        Fs.append(F + off)
        off += len(V)
    return np.vstack(Vs), np.vstack(Fs)


def write_stl(path, mesh, name='part'):
    V, F = mesh
    tri = V[F]
    nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    ln = np.linalg.norm(nrm, axis=1)
    keep = ln > 1e-9
    nrm = nrm[keep] / ln[keep][:, None]
    tri = tri[keep]
    with open(path, 'wb') as f:
        f.write(name.encode()[:80].ljust(80, b' '))
        f.write(struct.pack('<I', len(tri)))
        for nv, t in zip(nrm, tri):
            f.write(struct.pack('<12fH', *nv, *t.reshape(-1), 0))


# ---------------------------------------------------------------- the design
PARTS = []   # dicts: id, name, group, color, alpha, make, qty, note, meshes


def part(pid, name, group, color, make, meshes, alpha=1.0, qty=1, note=''):
    if isinstance(meshes, tuple):
        meshes = [meshes]
    PARTS.append(dict(id=pid, name=name, group=group, color=color, alpha=alpha, make=make, qty=qty, note=note, mesh=merge(meshes)))


def servo(x, y, z, dx=44, dy=24, dz=42):
    return [box(x, y, z, dx, dy, dz), box(x - 10, y, z + 0.62 * dz, dx + 20, dy, 3.5)]


def cup_center(i):
    a = math.radians(BANG[i])
    return CX + RC * math.cos(a), CY + RC * math.sin(a)


def build():
    P = part
    # structure
    P('base', 'Base plate', 'Frame', '#c9a26b', '6 mm plywood / laser cut', box(-20, 120, 0, 480, 360, 20), note='480 x 360 x 20 mm')
    P('board', 'Red backboard', 'Frame', '#c0392b', 'Laser cut / 3D print panels', box(0, 140, 20, 440, 20, 520), note='440 x 520 x 20 mm')
    P('shelf_top', 'Top shelf', 'Frame', '#f4f6f8', '6 mm acrylic / plywood',
      [box(0, 140, 460, 160, 140, 12), box(200, 140, 460, 240, 140, 12), box(160, 140, 460, 40, 60, 12), box(160, 240, 460, 40, 40, 12)], note='40 x 40 mm hole for the feed tube')
    P('shelf_mid', 'Middle shelf', 'Frame', '#f4f6f8', '6 mm acrylic / plywood', box(120, 140, 180, 200, 140, 12), note='carries chute servo S2')
    P('braces', 'Shelf braces', 'Frame', '#b9c1c9', '2020 aluminium profile / 16 mm square rod',
      [box(10, 260, 20, 16, 16, 440), box(414, 260, 20, 16, 16, 440), box(26, 264, 452, 388, 8, 8)], qty=3)
    # feed + slider
    R = BORE / 2
    P('tube', 'Feed tube', 'Cap entry', '#e08a2a', '3D print / PVC pipe',
      lathe([(R, 409), (R + 2, 409), (R + 2, 585), (R, 585)], (TX, CY, 0), 'z'), alpha=0.45, note='bore 32 mm = 30 mm cap + 2 mm, so a flat cap cannot flip; holds about 12 caps')
    P('deck', 'Slider deck + rails', 'Cap entry', '#dfe5ec', '3D print / 4 mm acrylic',
      [box(36, 160, 390, 166, 95, 4), box(238, 160, 390, 18, 95, 4), box(202, 160, 390, 36, 42, 4), box(202, 238, 390, 36, 17, 4),
       box(100, 237, 394, 136, 3, 14), box(100, 200, 394, 136, 3, 14), box(236, 200, 394, 3, 40, 14)], alpha=0.6, note='36 x 36 mm drop hole above the light box; bolts to the backboard')
    P('slider', 'Cap slider + rack', 'Cap entry', '#ff7a00', '3D print',
      [box(104, 204, 394, 60, 32, 12), box(40, 214, 394, 64, 12, 8)], note='12 mm thick (cap is 14 mm) so it pushes one cap only; stroke 41 mm; drawn at HOME')
    P('slider_servo', 'Slider servo + pinion', 'Cap entry', '#2a6fdb', 'MG90S micro servo',
      [box(72, 233, 362, 23, 12, 28), box(67, 233, 378, 33, 12, 3), cyl(84, 239, 394, 8, 13)], note='pinion radius 13 mm: 180 deg = 41 mm')
    # light box
    P('chamber', 'Light box (matte white)', 'Detection', '#ffffff', 'White PLA / acrylic, matte inside',
      [box(197, 197, 340, 3, 46, 50), box(240, 197, 340, 3, 46, 50), box(200, 197, 340, 40, 3, 50),
       box(200, 240, 382, 40, 3, 8), box(200, 240, 340, 3, 3, 42), box(237, 240, 340, 3, 3, 42), box(203, 240, 340, 34, 3, 4)], alpha=0.35, note='40 x 40 mm inside; side walls let the LED light through')
    P('leds', 'LED strips (2)', 'Detection', '#fff7b0', '5 V white LED strip', [box(192, 200, 362, 4, 40, 24), box(244, 200, 362, 4, 40, 24)], qty=2)
    P('ir_chamber', 'IR break-beam pair', 'Detection', '#202226', 'IR LED + phototransistor', [box(187, 213.5, 346, 10, 13, 10), box(243, 213.5, 346, 10, 13, 10)], qty=2, note='beam 7 mm above the gate, so it sees a flat cap')
    P('camera', 'Camera', 'Detection', '#1c1f24', 'Pi Camera v2 / USB webcam',
      [box(200, 334, 345, 46, 32, 34), lathe([(0, 0), (9, 0), (9, -14), (0, -14)], (220, 334, 362), 'y', 28)])
    P('cam_arm', 'Camera arm', 'Detection', '#b9c1c9', '3D print / aluminium bar', [box(266, 160, 355, 14, 206, 14), box(246, 350, 355, 20, 16, 14)], note='passes beside the light box; lens about 10 cm from the cap')
    # gate + chute
    P('g1_servo', 'Gate servo', 'Sorting', '#2a6fdb', 'MG90S micro servo', [box(184, 160, 321, 23, 28, 12), cyl(199, 188, 327, 9, 3, 'y', 20)], note='shaft lies on the gate hinge')
    P('g1_flap', 'Gate flap', 'Sorting', '#ff7a00', '3D print', [box(197, 199, 336, 46, 42, 4), cyl(199, 197, 333, 46, 2.5, 'y', 20)])
    P('s2_servo', 'Chute servo S2', 'Sorting', '#2a6fdb', 'MG90S micro servo (metal gear)', [box(208.5, 214, 192, 23, 12, 42)], note='shaft up; horn carries the chute')
    P('s2_hub', 'Chute hub / horn', 'Sorting', '#c8cdd2', '3D print', lathe([(0, 0), (14, 0), (14, 14), (0, 14)], (CX, CY, 234), 'z'))

    def zf(r):
        return 260 - (110.0 / 190.0) * r

    def mp(u, v, wv):          # chute at HOME angle 90 deg (points along +Y)
        return (CX - wv, CY + u, v)
    floor = prism([(-21, zf(-21) - 4), (145, zf(145) - 4), (145, zf(145)), (-21, zf(-21))], -22, 22, mp)
    wall = [prism([(-21, zf(-21) - 4), (145, zf(145) - 4), (145, zf(145) + 16), (-21, zf(-21) + 16)], w, w + 3, mp) for w in (-25, 22)]
    P('chute', 'Swing chute', 'Sorting', '#3b4a63', '3D print, smooth finish', [floor] + wall, note='width 44 mm, slope 30 deg, drawn at HOME (90 deg); sweeps 36-144 deg')
    # bins
    cols = ['#e74c3c', '#2ecc71', '#3498db', '#8a949e']
    nm = ['RED', 'GREEN', 'BLUE', 'OTHER']
    prof = [(0, 20), (42, 20), (46, 106), (56, 120), (53, 120), (43.2, 106), (39, 23), (0, 23)]
    for i in range(4):
        cx, cy = cup_center(i)
        P(f'bin_{nm[i].lower()}', f'{nm[i]} bin', 'Collection', cols[i], '3D print / plastic cup + funnel lip', lathe(prof, (cx, cy, 0), 'z', 56), alpha=0.5, note=f'chute angle {BANG[i]} deg')
        a = math.radians(BANG[i])
        ux, uy = math.cos(a), math.sin(a)
        P(f'ir_{nm[i].lower()}', f'IR drop-confirm ({nm[i]})', 'Collection', '#202226', 'IR break-beam pair',
          [box(cx + d * ux - 5, cy + d * uy - 5, 120, 10, 10, 14) for d in (58, -58)], qty=2, note='clipped to its own bin lip')
    # electronics
    P('pi', 'Raspberry Pi 4', 'Electronics', '#2d9b57', 'Raspberry Pi 4 (2 GB)', [box(20, 160, 472, 86, 56, 7), box(86, 164, 479, 20, 14, 16), box(86, 184, 479, 20, 14, 16)])
    P('arduino', 'Arduino Uno', 'Electronics', '#0a8f9f', 'Arduino Uno', box(280, 160, 472, 74, 50, 8))
    P('breadboard', 'Breadboard / terminal block', 'Electronics', '#e9ecef', 'Half-size breadboard', box(290, 220, 472, 80, 45, 8))
    P('psu', '5 V supplies (2)', 'Electronics', '#aab3bc', '5 V 3 A adapters', [box(368, 160, 472, 28, 50, 34), box(402, 160, 472, 28, 50, 34)], qty=2, note='one for Pi + Arduino, one for servos')
    P('estop', 'Emergency stop switch', 'Electronics', '#e01b24', 'Latching mushroom switch', [box(415, 430, 20, 38, 38, 22), cyl(434, 449, 42, 8, 8), cyl(434, 449, 50, 10, 15)], note='cuts servo power')


def main():
    os.makedirs(os.path.join(OUT, 'downloads', 'parts'), exist_ok=True)
    build()
    allm, out = [], []
    for i, p in enumerate(PARTS, 1):
        V, F = p['mesh']
        write_stl(os.path.join(OUT, 'downloads', 'parts', f'{i:02d}_{p["id"]}.stl'), p['mesh'], p['name'])
        allm.append(p['mesh'])
        out.append(dict(id=p['id'], name=p['name'], group=p['group'], color=p['color'], alpha=p['alpha'], make=p['make'], qty=p['qty'], note=p['note'],
                        v=[round(float(x), 2) for x in V.reshape(-1)], f=[int(x) for x in F.reshape(-1)]))
    write_stl(os.path.join(OUT, 'downloads', 'Synthetix_assembly.stl'), merge(allm), 'Synthetix assembly')
    with open(os.path.join(OUT, 'parts.json'), 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    with open(os.path.join(OUT, 'downloads', 'Synthetix_BOM.csv'), 'w') as f:
        f.write('No,Part,Group,Qty,Make / buy,Note\n')
        for i, p in enumerate(PARTS, 1):
            f.write(f'{i},"{p["name"]}",{p["group"]},{p["qty"]},"{p["make"]}","{p["note"]}"\n')
    V = np.vstack([p['mesh'][0] for p in PARTS])
    print(len(PARTS), 'parts; bbox mm', V.min(0).round(0), V.max(0).round(0))


if __name__ == '__main__':
    main()
