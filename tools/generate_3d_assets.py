"""
Bộ sinh mô hình 3D điêu khắc chuẩn glTF 2.0 nhị phân (.glb) cho Quán Ăn Chợ Nổi.
Chạy bằng Python thuần (chỉ dùng thư viện chuẩn), xuất ra chonoi/web/assets3d/*.glb
và tự động cập nhật chonoi/web/assets3d/manifest.json.

Đặc điểm kỹ thuật:
- Điêu khắc lưới hữu cơ mịn (Loft Surface, Lathe Profile, Sculpted Chibi Head, Curved Strands, Extruded Fins).
- UV mapping chuẩn cho từng bộ phận (đặc biệt UV mặt trước không biến dạng cho khuôn mặt vẽ tay 512px).
- Tính Smooth Vertex Normals tự động.
- Giữ đúng cấu trúc cây Node cho animation (Body, Head, ArmL, ArmR, LegL, LegR, HandAnchor, Tail, Jaw, Lid, ...).
"""

import json
import math
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "chonoi" / "web" / "assets3d"


# ==============================================================================
# 1. TOÁN HỌC VECTƠ & BỘ TÍCH LŨY LƯỚI (MESH BUILDER)
# ==============================================================================

def v_sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def v_add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def v_scale(a, s):
    return (a[0] * s, a[1] * s, a[2] * s)


def v_cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def v_len(a):
    return math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])


def v_norm(a):
    l = v_len(a)
    if l < 1e-8:
        return (0.0, 1.0, 0.0)
    return (a[0] / l, a[1] / l, a[2] / l)


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def rot_xyz(p, rx, ry, rz):
    x, y, z = p
    if rx:
        cx, sx = math.cos(rx), math.sin(rx)
        y, z = y * cx - z * sx, y * sx + z * cx
    if ry:
        cy, sy = math.cos(ry), math.sin(ry)
        x, z = x * cy + z * sy, -x * sy + z * cy
    if rz:
        cz, sz = math.cos(rz), math.sin(rz)
        x, y = x * cz - y * sz, x * sz + y * cz
    return (x, y, z)


class MeshPart:
    """Một tập tam giác dùng chung một vật liệu, tự tính Smooth Normals."""

    def __init__(self, material_name):
        self.material = material_name
        self.positions = []  # list of (x, y, z)
        self.normals = []    # list of (nx, ny, nz)
        self.uvs = []        # list of (u, v)
        self.indices = []    # list of int

    def add_mesh(self, positions, uvs, indices, smooth=True, pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        px, py, pz = pos
        rx, ry, rz = rot
        sx, sy, sz = scale

        transformed = []
        for x, y, z in positions:
            p = rot_xyz((x * sx, y * sy, z * sz), rx, ry, rz)
            transformed.append((p[0] + px, p[1] + py, p[2] + pz))

        if smooth:
            base = len(self.positions)
            n = len(transformed)
            acc = [[0.0, 0.0, 0.0] for _ in range(n)]
            for i in range(0, len(indices), 3):
                ia, ib, ic = indices[i], indices[i + 1], indices[i + 2]
                fn = v_cross(v_sub(transformed[ib], transformed[ia]), v_sub(transformed[ic], transformed[ia]))
                for idx in (ia, ib, ic):
                    acc[idx][0] += fn[0]
                    acc[idx][1] += fn[1]
                    acc[idx][2] += fn[2]
            self.positions.extend(transformed)
            self.uvs.extend(uvs)
            for nv in acc:
                self.normals.append(v_norm(nv))
            for idx in indices:
                self.indices.append(base + idx)
        else:
            for i in range(0, len(indices), 3):
                ia, ib, ic = indices[i], indices[i + 1], indices[i + 2]
                a, b, c = transformed[ia], transformed[ib], transformed[ic]
                fn = v_norm(v_cross(v_sub(b, a), v_sub(c, a)))
                base = len(self.positions)
                self.positions.extend((a, b, c))
                self.normals.extend((fn, fn, fn))
                self.uvs.extend((uvs[ia], uvs[ib], uvs[ic]))
                self.indices.extend((base, base + 1, base + 2))


# ==============================================================================
# 2. CÔNG CỤ ĐIÊU KHẮC HÌNH HỌC HỮU CƠ (SCULPTING PRIMITIVES)
# ==============================================================================

def ensure_outward_winding(positions, indices):
    """Đảm bảo 100% lưới có thể tích dương (mặt ngoài hướng ra ngoài theo chuẩn CCW glTF)."""
    if not positions or len(indices) < 3:
        return indices
    cx = sum(p[0] for p in positions) / len(positions)
    cy = sum(p[1] for p in positions) / len(positions)
    cz = sum(p[2] for p in positions) / len(positions)
    vol6 = 0.0
    for i in range(0, len(indices), 3):
        a = positions[indices[i]]
        b = positions[indices[i + 1]]
        c = positions[indices[i + 2]]
        ax, ay, az = a[0] - cx, a[1] - cy, a[2] - cz
        bx, by, bz = b[0] - cx, b[1] - cy, b[2] - cz
        cxp, cyp, czp = c[0] - cx, c[1] - cy, c[2] - cz
        vol6 += ax * (by * czp - bz * cyp) + ay * (bz * cxp - bx * czp) + az * (bx * cyp - by * cxp)
    if vol6 < 0.0:
        flipped = []
        for i in range(0, len(indices), 3):
            flipped.extend((indices[i], indices[i + 2], indices[i + 1]))
        return flipped
    return indices


def geo_lathe(profile, segs=22, phi_start=0.0, phi_len=math.tau, scale_x=1.0, scale_z=1.0):
    """Xoay đường cong profile [(r, y), ...] quanh trục Y tạo hình khối mượt có UV."""
    if len(profile) >= 2 and profile[-1][1] < profile[0][1]:
        profile = list(reversed(profile))
    positions, uvs, indices = [], [], []
    rows = len(profile)
    # Tính chiều dài cung để UV V đều đẹp
    arc = [0.0]
    for j in range(1, rows):
        dr = profile[j][0] - profile[j - 1][0]
        dy = profile[j][1] - profile[j - 1][1]
        arc.append(arc[-1] + math.hypot(dr, dy))
    total_arc = max(arc[-1], 1e-6)

    for j, (r, y) in enumerate(profile):
        v = arc[j] / total_arc
        for i in range(segs + 1):
            u = i / segs
            ang = phi_start + u * phi_len
            x = math.sin(ang) * r * scale_x
            z = math.cos(ang) * r * scale_z
            positions.append((x, y, z))
            uvs.append((u, v))

    stride = segs + 1
    for j in range(rows - 1):
        for i in range(segs):
            a = j * stride + i
            b = a + 1
            c = (j + 1) * stride + i
            d = c + 1
            indices.extend((a, b, c, b, d, c))
    return positions, uvs, ensure_outward_winding(positions, indices)


def geo_loft(rings, closed_u=True, cap_start=True, cap_end=True):
    """
    Nối chuỗi vòng mặt cắt rings = [ [(x,y,z), ...], ... ] (cùng số điểm mỗi vòng).
    Dùng cho thân cá, thân ghe rỗng lòng, áo bà ba, cánh hoa, v.v.
    """
    positions, uvs, indices = [], [], []
    n_rings = len(rings)
    n_pts = len(rings[0])
    u_count = n_pts + 1 if closed_u else n_pts

    for j, ring in enumerate(rings):
        v = j / max(1, n_rings - 1)
        for i in range(u_count):
            p = ring[i % n_pts]
            u = i / max(1, u_count - 1)
            positions.append(p)
            uvs.append((u, v))

    for j in range(n_rings - 1):
        for i in range(u_count - 1):
            a = j * u_count + i
            b = a + 1
            c = (j + 1) * u_count + i
            d = c + 1
            indices.extend((a, c, b, b, c, d))

    if cap_start and closed_u and n_pts >= 3:
        ring = rings[0]
        cx = sum(p[0] for p in ring) / n_pts
        cy = sum(p[1] for p in ring) / n_pts
        cz = sum(p[2] for p in ring) / n_pts
        c_idx = len(positions)
        positions.append((cx, cy, cz))
        uvs.append((0.5, 0.0))
        for i in range(n_pts):
            a = i
            b = (i + 1) % n_pts
            indices.extend((c_idx, a, b))

    if cap_end and closed_u and n_pts >= 3:
        ring = rings[-1]
        cx = sum(p[0] for p in ring) / n_pts
        cy = sum(p[1] for p in ring) / n_pts
        cz = sum(p[2] for p in ring) / n_pts
        c_idx = len(positions)
        positions.append((cx, cy, cz))
        uvs.append((0.5, 1.0))
        base = (n_rings - 1) * u_count
        for i in range(n_pts):
            a = base + i
            b = base + ((i + 1) % n_pts)
            indices.extend((c_idx, b, a))

    return positions, uvs, ensure_outward_winding(positions, indices)


def geo_tube_curve(points, radii, radial_segs=10, cap_start=True, cap_end=True, flatten_y=1.0):
    """Quét ống mặt cắt elip dọc theo chuỗi điểm 3D (tóc mái, đuôi khăn, cành cây, tay áo cong)."""
    rings = []
    n = len(points)
    for j in range(n):
        p = points[j]
        if j == 0:
            tangent = v_norm(v_sub(points[1], points[0]))
        elif j == n - 1:
            tangent = v_norm(v_sub(points[-1], points[-2]))
        else:
            tangent = v_norm(v_sub(points[j + 1], points[j - 1]))
        up = (0.0, 1.0, 0.0) if abs(tangent[1]) < 0.92 else (1.0, 0.0, 0.0)
        side = v_norm(v_cross(up, tangent))
        binorm = v_norm(v_cross(tangent, side))
        rad = radii[j]
        rx, ry = (rad, rad * flatten_y) if isinstance(rad, (int, float)) else rad
        ring = []
        for i in range(radial_segs):
            ang = (i / radial_segs) * math.tau
            ca, sa = math.cos(ang) * rx, math.sin(ang) * ry
            ring.append((
                p[0] + side[0] * ca + binorm[0] * sa,
                p[1] + side[1] * ca + binorm[1] * sa,
                p[2] + side[2] * ca + binorm[2] * sa,
            ))
        rings.append(ring)
    return geo_loft(rings, closed_u=True, cap_start=cap_start, cap_end=cap_end)


def geo_sculpted_head(rx=0.29, ry=0.27, rz=0.27, segs_u=28, segs_v=20):
    """
    Điêu khắc đầu nhân vật phong cách chibi Ghibli/Animal Crossing:
    - Trán tròn mịn, má bầu phúng phính dễ thương, cằm thuôn nhẹ.
    - UV ánh xạ trực diện phía trước (u=0.5 tại +Z) giúp texture mặt 512px sắc nét không méo.
    """
    positions, uvs, indices = [], [], []
    for j in range(segs_v + 1):
        v = j / segs_v
        theta = v * math.pi  # 0 = đỉnh đầu, pi = đáy cằm
        st = math.sin(theta)
        ct = math.cos(theta)
        for i in range(segs_u + 1):
            u = i / segs_u
            # phi = 0 tại -Z (sau gáy), pi tại +Z (chính diện khuôn mặt!)
            phi = (u - 0.5) * math.tau
            sp = math.sin(phi)
            cp = math.cos(phi)  # +1 ở chính giữa khuôn mặt (+Z)

            # Điêu khắc má bầu & cằm mềm
            cheek_band = math.exp(-((v - 0.62) / 0.17) ** 2)
            cheek_side = math.exp(-((abs(sp) - 0.58) / 0.36) ** 2) * max(0.0, cp)
            chin_taper = 1.0 - 0.14 * smoothstep((v - 0.72) / 0.28)
            front_flatten = 1.0 - 0.06 * max(0.0, cp) ** 3 * math.exp(-((v - 0.52) / 0.25) ** 2)
            cheek_puff = 1.0 + 0.11 * cheek_band * cheek_side

            x = sp * st * rx * chin_taper * cheek_puff
            y = ct * ry
            z = cp * st * rz * front_flatten * (1.0 + 0.04 * cheek_band * max(0.0, cp))

            # Ánh xạ UV chính diện (u=0.5 tại +Z mặt trước, v_uv=1 ở đỉnh đầu -> v_uv=0 ở đáy cằm để khớp CanvasTexture flipY=true)
            positions.append((x, y, z))
            uvs.append((u, 1.0 - v))

    stride = segs_u + 1
    for j in range(segs_v):
        for i in range(segs_u):
            a = j * stride + i
            b = a + 1
            c = (j + 1) * stride + i
            d = c + 1
            indices.extend((a, c, b, b, c, d))
    return positions, uvs, ensure_outward_winding(positions, indices)


def geo_box(w, h, d, bevel=0.0):
    """Hộp chữ nhật (có tùy chọn vát mép nhẹ cho gỗ mộc)."""
    hw, hh, hd = w / 2.0, h / 2.0, d / 2.0
    if bevel <= 0.0:
        # 6 mặt tách biệt cho UV phẳng đều
        faces = [
            ((0, 0, 1), [(-hw, -hh, hd), (hw, -hh, hd), (hw, hh, hd), (-hw, hh, hd)]),
            ((0, 0, -1), [(hw, -hh, -hd), (-hw, -hh, -hd), (-hw, hh, -hd), (hw, hh, -hd)]),
            ((1, 0, 0), [(hw, -hh, hd), (hw, -hh, -hd), (hw, hh, -hd), (hw, hh, hd)]),
            ((-1, 0, 0), [(-hw, -hh, -hd), (-hw, -hh, hd), (-hw, hh, hd), (-hw, hh, -hd)]),
            ((0, 1, 0), [(-hw, hh, hd), (hw, hh, hd), (hw, hh, -hd), (-hw, hh, -hd)]),
            ((0, -1, 0), [(-hw, -hh, -hd), (hw, -hh, -hd), (hw, -hh, hd), (-hw, -hh, hd)]),
        ]
        positions, uvs, indices = [], [], []
        for _, verts in faces:
            base = len(positions)
            positions.extend(verts)
            uvs.extend(((0, 0), (1, 0), (1, 1), (0, 1)))
            indices.extend((base, base + 1, base + 2, base, base + 2, base + 3))
        return positions, uvs, indices
    # Hộp bo tròn mềm bằng loft 4 tầng
    b = min(bevel, hw * 0.4, hh * 0.4, hd * 0.4)
    def rect_ring(y, rx, rz):
        pts = []
        for sx, sz in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
            for t in (0.0, 0.5, 1.0):
                ang = t * math.pi * 0.5
                cx = sx * (rx - b)
                cz = sz * (rz - b)
                ox = sx * (math.cos(ang) if sx * sz > 0 else math.sin(ang)) * b
                oz = sz * (math.sin(ang) if sx * sz > 0 else math.cos(ang)) * b
                pts.append((cx + ox, y, cz + oz))
        return pts
    rings = [
        rect_ring(-hh, hw - b * 0.6, hd - b * 0.6),
        rect_ring(-hh + b, hw, hd),
        rect_ring(hh - b, hw, hd),
        rect_ring(hh, hw - b * 0.6, hd - b * 0.6),
    ]
    return geo_loft(rings, closed_u=True, cap_start=True, cap_end=True)


def geo_extruded_blade(outline_xz, thickness=0.04, arch_y=0.0):
    """Tạo tấm mỏng 2 mặt có độ cong (lá súng khía rãnh, cánh hoa sen, vây cá, ngói cong)."""
    n = len(outline_xz)
    cx = sum(p[0] for p in outline_xz) / n
    cz = sum(p[1] for p in outline_xz) / n
    max_r = max(math.hypot(p[0] - cx, p[1] - cz) for p in outline_xz) or 1.0
    positions, uvs, indices = [], [], []

    # Tâm trên (0) và tâm dưới (1)
    positions.append((cx, thickness * 0.5 + arch_y, cz))
    uvs.append((0.5, 0.5))
    positions.append((cx, -thickness * 0.5 + arch_y * 0.5, cz))
    uvs.append((0.5, 0.5))

    for x, z in outline_xz:
        r_norm = math.hypot(x - cx, z - cz) / max_r
        drop = -arch_y * (r_norm ** 1.6)
        u = 0.5 + (x - cx) / (2.0 * max_r)
        v = 0.5 + (z - cz) / (2.0 * max_r)
        positions.append((x, thickness * 0.5 + arch_y + drop, z))
        uvs.append((u, v))
        positions.append((x, -thickness * 0.5 + arch_y + drop, z))
        uvs.append((u, v))

    for i in range(n):
        ni = (i + 1) % n
        t0, b0 = 2 + i * 2, 3 + i * 2
        t1, b1 = 2 + ni * 2, 3 + ni * 2
        # Mặt trên
        indices.extend((0, t1, t0))
        # Mặt dưới
        indices.extend((1, b0, b1))
        # Viền cạnh
        indices.extend((t0, t1, b0, t1, b1, b0))

    return positions, uvs, ensure_outward_winding(positions, indices)


def geo_sphere(rx=0.1, ry=0.1, rz=0.1, segs_u=14, segs_v=10):
    profile = []
    for j in range(segs_v + 1):
        th = (j / segs_v) * math.pi
        profile.append((math.sin(th) * rx, math.cos(th) * ry))
    return geo_lathe(profile, segs=segs_u, scale_x=1.0, scale_z=rz / max(rx, 1e-6))


# ==============================================================================
# 3. CÂY SCENE NODE & BỘ XUẤT GLTF 2.0 NHỊ PHÂN (.GLB)
# ==============================================================================

class NodeBuilder:
    def __init__(self, name, pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        self.name = name
        self.pos = pos
        self.rot = rot
        self.scale = scale
        self.parts = {}  # material_name -> MeshPart
        self.children = []

    def part(self, material_name):
        if material_name not in self.parts:
            self.parts[material_name] = MeshPart(material_name)
        return self.parts[material_name]

    def add_child(self, child):
        self.children.append(child)
        return child


def euler_to_quat(rx, ry, rz):
    cx, sx = math.cos(rx * 0.5), math.sin(rx * 0.5)
    cy, sy = math.cos(ry * 0.5), math.sin(ry * 0.5)
    cz, sz = math.cos(rz * 0.5), math.sin(rz * 0.5)
    return [
        sx * cy * cz + cx * sy * sz,
        cx * sy * cz - sx * cy * sz,
        cx * cy * sz + sx * sy * cx,
        cx * cy * cz - sx * sy * sz,
    ]


def hex_to_rgba(hex_color, alpha=1.0):
    r = ((hex_color >> 16) & 255) / 255.0
    g = ((hex_color >> 8) & 255) / 255.0
    b = (hex_color & 255) / 255.0
    # sRGB -> Linear cho glTF PBR baseColorFactor
    def to_lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return [round(to_lin(r), 5), round(to_lin(g), 5), round(to_lin(b), 5), alpha]


MATERIAL_DEFS = {
    # Nhân vật — màu khớp ảnh gốc docs/proof/
    "mat_skin_vy":      (0xf4c8a6, 0.72, 0.0),
    "mat_skin_elder":   (0xebc09e, 0.76, 0.0),
    "mat_skin_tan":     (0xe2ae84, 0.75, 0.0),
    "mat_vy_face":      (0xf4c8a6, 0.68, 0.0),
    "mat_batu_face":    (0xebc09e, 0.72, 0.0),
    "mat_disau_face":   (0xf3c6a4, 0.70, 0.0),
    "mat_chubay_face":  (0xe2ae84, 0.72, 0.0),
    "mat_elder_face":   (0xebc09e, 0.74, 0.0),
    "mat_hair_dark":    (0x2a1f1d, 0.80, 0.0),
    "mat_hair_silver":  (0xdbe0e5, 0.78, 0.0),
    "mat_vy_shirt":     (0xd89238, 0.78, 0.0),  # Áo bà ba vàng nghệ của Út Vy
    "mat_vy_apron":     (0x3a7c7a, 0.80, 0.0),  # Tạp dề xanh ngọc
    "mat_vy_scarf":     (0x2c6e73, 0.82, 0.0),  # Khăn xanh ngọc buộc đầu
    "mat_pants_dark":   (0x382a27, 0.86, 0.0),  # Quần bà ba nâu đen
    "mat_batu_shirt":   (0x5b3f47, 0.84, 0.0),  # Áo bà ba nâu tím Bà Tư
    "mat_batu_scarf":   (0x9a889e, 0.82, 0.0),  # Khăn rằn ca-rô tím trắng
    "mat_disau_shirt":  (0xd4736c, 0.80, 0.0),  # Áo bà ba hồng san hô Dì Sáu
    "mat_disau_flower": (0xe85a4f, 0.55, 0.0),  # Bông hoa cài tóc Dì Sáu
    "mat_chubay_shirt": (0x3e6273, 0.82, 0.0),  # Áo xanh lam xám Chú Bảy
    "mat_elder_shirt":  (0xdcd1bc, 0.84, 0.0),
    "mat_straw":        (0xd9b86c, 0.86, 0.0),  # Nón lá & giỏ lát đan
    "mat_straw_trim":   (0x9c783c, 0.88, 0.0),
    "mat_sandal":       (0x6b452c, 0.85, 0.0),
    "mat_oxy_tank":     (0xe2c044, 0.42, 0.25),
    "mat_metal_dark":   (0x3c4a52, 0.45, 0.45),

    # Sinh vật sông
    "mat_ca_loc":       (0x6a8646, 0.50, 0.06),
    "mat_ca_loc_fin":   (0x4b6333, 0.62, 0.0),
    "mat_ca_linh":      (0xd6e9f5, 0.35, 0.22),
    "mat_ca_linh_fin":  (0x9fc2d6, 0.45, 0.12),
    "mat_ca_keo":       (0xcf9458, 0.46, 0.08),
    "mat_ca_keo_fin":   (0x8e6034, 0.58, 0.0),
    "mat_ca_sau":       (0x4c6b3d, 0.72, 0.04),
    "mat_ca_sau_belly": (0xc4c78a, 0.78, 0.0),
    "mat_ca_sau_ridge": (0x304726, 0.82, 0.0),
    "mat_eye_yellow":   (0xf5c842, 0.25, 0.0),
    "mat_eye_dark":     (0x141210, 0.18, 0.0),
    "mat_tooth":        (0xfff6e0, 0.35, 0.0),
    "mat_alert_gold":   (0xf6c945, 0.35, 0.0),
    "mat_alert_red":    (0xe04f44, 0.35, 0.0),

    # Thực vật & Môi trường
    "mat_leaf_lotus":   (0x6eb856, 0.65, 0.0),
    "mat_petal_pink":   (0xf78bb0, 0.48, 0.0),
    "mat_petal_inner":  (0xffc2d8, 0.46, 0.0),
    "mat_dien_dien":    (0xffd23f, 0.44, 0.0),
    "mat_stem_green":   (0x5ea348, 0.72, 0.0),
    "mat_keo_neo":      (0x92d665, 0.58, 0.0),
    "mat_keo_flower":   (0xfff5b8, 0.50, 0.0),
    "mat_cloud_white":  (0xfff9f2, 0.88, 0.0),
    "mat_window_glow":  (0xffdf85, 0.25, 0.0),
    "mat_roof_thatch":  (0xe2a85b, 0.84, 0.0),
    "mat_roof_coral":   (0xe37b66, 0.78, 0.0),
    "mat_roof_stripe":  (0x528bc2, 0.72, 0.0),
    "mat_bamboo_wall":  (0xd19a5e, 0.82, 0.0),

    # Gỗ, Nhà nổi, Bếp, Đồ dùng (khớp quan.png)
    "mat_wood_plank":   (0xb87a44, 0.78, 0.0),
    "mat_wood_mid":     (0x865331, 0.82, 0.0),
    "mat_wood_dark":    (0x523426, 0.86, 0.0),
    "mat_rope":         (0xcfa868, 0.90, 0.0),
    "mat_float_blue":   (0x28699c, 0.52, 0.08),
    "mat_lantern_glow": (0xffcf6e, 0.30, 0.0),
    "mat_stove_clay":   (0xa65c3e, 0.84, 0.0),
    "mat_stove_stone":  (0x6e6a68, 0.86, 0.05),
    "mat_stove_copper": (0xd48e4c, 0.36, 0.48),
    "mat_stove_hole":   (0x1f1410, 0.95, 0.0),
    "mat_fire_orange":  (0xff7224, 0.30, 0.0),
    "mat_fire_yellow":  (0xffdf5e, 0.25, 0.0),
    "mat_pot_clay":     (0x9a4c34, 0.68, 0.04),
    "mat_pot_steel":    (0xc4cdd2, 0.35, 0.48),
    "mat_ceramic_white":(0xf6f0e2, 0.32, 0.04),
    "mat_ceramic_blue": (0xeaf0f5, 0.30, 0.05),  # Bình gốm hoa văn xanh trắng Lái Thiêu
    "mat_cooler_teal":  (0x3a7d87, 0.45, 0.08),
    "mat_cooler_lid":   (0xdbe8eb, 0.40, 0.04),
    "mat_ice_cube":     (0xbef2ff, 0.14, 0.05),
    "mat_cushion_gold": (0xd9b35b, 0.86, 0.0),

    # Món ăn 3D
    "mat_banana_leaf":  (0x4b8a42, 0.62, 0.0),
    "mat_grilled_fish": (0x8c5024, 0.56, 0.05),
    "mat_grilled_keo":  (0xb86d2a, 0.46, 0.08),
    "mat_chili_red":    (0xe03d2f, 0.40, 0.0),
    "mat_broth_gold":   (0xe89e36, 0.20, 0.02),
    "mat_broth_sour":   (0xe06d2e, 0.20, 0.02),
    "mat_broth_mam":    (0x5e3422, 0.24, 0.02),
    "mat_porridge":     (0xfaf5e8, 0.28, 0.0),
    "mat_shrimp":       (0xeb6740, 0.45, 0.0),
    "mat_goi_pink":     (0xf3d8e2, 0.65, 0.0),
    "mat_herb_green":   (0x54a144, 0.68, 0.0),
    "mat_fish_meat":    (0xf5ebd6, 0.58, 0.0),
}


def export_glb(root_node: NodeBuilder, out_path: Path):
    """Đóng gói cây NodeBuilder thành file .glb (glTF 2.0 binary) chuẩn."""
    buffer_bytes = bytearray()
    buffer_views = []
    accessors = []
    materials = []
    mat_index = {}
    meshes = []
    nodes = []

    def pad4():
        rem = len(buffer_bytes) % 4
        if rem:
            buffer_bytes.extend(b"\x00" * (4 - rem))

    def get_material_idx(name):
        if name in mat_index:
            return mat_index[name]
        color, rough, metal = MATERIAL_DEFS.get(name, (0xcccccc, 0.75, 0.0))
        mat_obj = {
            "name": name,
            "pbrMetallicRoughness": {
                "baseColorFactor": hex_to_rgba(color, 1.0),
                "roughnessFactor": rough,
                "metallicFactor": metal,
            },
        }
        if name in ("mat_lantern_glow", "mat_window_glow", "mat_fire_orange", "mat_fire_yellow", "mat_alert_gold", "mat_alert_red"):
            rgba = hex_to_rgba(color, 1.0)
            mat_obj["emissiveFactor"] = [rgba[0], rgba[1], rgba[2]]
        idx = len(materials)
        materials.append(mat_obj)
        mat_index[name] = idx
        return idx

    def append_accessor(data_bytes, comp_type, count, acc_type, target, min_vals=None, max_vals=None):
        pad4()
        offset = len(buffer_bytes)
        buffer_bytes.extend(data_bytes)
        bv_idx = len(buffer_views)
        buffer_views.append({
            "buffer": 0,
            "byteOffset": offset,
            "byteLength": len(data_bytes),
            "target": target,
        })
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": count,
            "type": acc_type,
        }
        if min_vals is not None:
            acc["min"] = min_vals
            acc["max"] = max_vals
        acc_idx = len(accessors)
        accessors.append(acc)
        return acc_idx

    def visit(nb: NodeBuilder):
        node_idx = len(nodes)
        node_obj = {"name": nb.name}
        if nb.pos != (0, 0, 0):
            node_obj["translation"] = [round(c, 5) for c in nb.pos]
        if nb.rot != (0, 0, 0):
            node_obj["rotation"] = [round(c, 6) for c in euler_to_quat(*nb.rot)]
        if nb.scale != (1, 1, 1):
            node_obj["scale"] = [round(c, 5) for c in nb.scale]
        nodes.append(node_obj)

        if nb.parts:
            prims = []
            for mat_name, part in nb.parts.items():
                if not part.indices:
                    continue
                pos_bytes = bytearray()
                min_p = [1e9, 1e9, 1e9]
                max_p = [-1e9, -1e9, -1e9]
                for x, y, z in part.positions:
                    pos_bytes.extend(struct.pack("<fff", x, y, z))
                    if x < min_p[0]: min_p[0] = x
                    if y < min_p[1]: min_p[1] = y
                    if z < min_p[2]: min_p[2] = z
                    if x > max_p[0]: max_p[0] = x
                    if y > max_p[1]: max_p[1] = y
                    if z > max_p[2]: max_p[2] = z
                norm_bytes = bytearray()
                for nx, ny, nz in part.normals:
                    norm_bytes.extend(struct.pack("<fff", nx, ny, nz))
                uv_bytes = bytearray()
                for u, v in part.uvs:
                    uv_bytes.extend(struct.pack("<ff", u, v))
                use_u32 = len(part.positions) > 65535
                idx_fmt = "<I" if use_u32 else "<H"
                idx_bytes = bytearray()
                for i in part.indices:
                    idx_bytes.extend(struct.pack(idx_fmt, i))

                pos_acc = append_accessor(pos_bytes, 5126, len(part.positions), "VEC3", 34962, min_p, max_p)
                norm_acc = append_accessor(norm_bytes, 5126, len(part.normals), "VEC3", 34962)
                uv_acc = append_accessor(uv_bytes, 5126, len(part.uvs), "VEC2", 34962)
                idx_acc = append_accessor(idx_bytes, 5125 if use_u32 else 5123, len(part.indices), "SCALAR", 34963)
                prims.append({
                    "attributes": {"POSITION": pos_acc, "NORMAL": norm_acc, "TEXCOORD_0": uv_acc},
                    "indices": idx_acc,
                    "material": get_material_idx(mat_name),
                })
            if prims:
                mesh_idx = len(meshes)
                meshes.append({"name": nb.name + "_mesh", "primitives": prims})
                node_obj["mesh"] = mesh_idx

        if nb.children:
            node_obj["children"] = [visit(ch) for ch in nb.children]
        return node_idx

    root_idx = visit(root_node)
    pad4()

    gltf = {
        "asset": {"version": "2.0", "generator": "ChoNoi-3D-Sculptor"},
        "scene": 0,
        "scenes": [{"nodes": [root_idx]}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(buffer_bytes)}],
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(buffer_bytes)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    chunk0 = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    chunk1 = struct.pack("<II", len(buffer_bytes), 0x004E4942) + bytes(buffer_bytes)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(header + chunk0 + chunk1)


# ==============================================================================
# 4. ĐIÊU KHẮC NHÂN VẬT KHỚP 100% TẠO HÌNH GỐC (ÚT VY, BÀ TƯ, DÌ SÁU, CHÚ BẢY)
# ==============================================================================

def add_chibi_head_detail(head_node: NodeBuilder, face_mat, skin_mat, hair_mat, style="vy"):
    # Đầu điêu khắc má bầu mịn + UV chính diện cho mặt vẽ tay 512px
    head_node.part(face_mat).add_mesh(*geo_sculpted_head(0.285, 0.265, 0.270, 32, 24), smooth=True)
    # Hai tai cong mềm & mũi nhỏ xinh
    for side in (-1, 1):
        head_node.part(skin_mat).add_mesh(*geo_sphere(0.052, 0.064, 0.040, 10, 8), pos=(side * 0.275, -0.015, -0.01))
    head_node.part(skin_mat).add_mesh(*geo_sphere(0.024, 0.018, 0.026, 8, 6), pos=(0, -0.028, 0.268))

    # Mũ tóc ôm đỉnh và gáy (ngả hẳn ra sau -0.38 rad để lộ trọn 100% trán, lông mày & mắt!)
    hair_cap = []
    for j in range(11):
        t = j / 10.0
        th = t * math.pi * 0.48
        hair_cap.append((math.sin(th) * 0.298, math.cos(th) * 0.278))
    head_node.part(hair_mat).add_mesh(*geo_lathe(hair_cap, segs=24), pos=(0, 0.018, -0.022), rot=(-0.38, 0, 0))
    # Phủ thêm phần tóc sau gáy gọn đẹp
    head_node.part(hair_mat).add_mesh(*geo_sphere(0.275, 0.23, 0.22, 18, 12), pos=(0, 0.01, -0.095))

    # Hai lọn tóc mái rẽ ngôi giữa vén duyên dáng sang 2 bên thái dương (không che mắt!)
    for side in (-1, 1):
        pts = [
            (side * 0.03, 0.23, 0.16),
            (side * 0.16, 0.19, 0.21),
            (side * 0.25, 0.08, 0.18),
            (side * 0.28, -0.05, 0.10),
            (side * 0.24, -0.15, 0.02),
        ]
        rads = [0.028, 0.044, 0.048, 0.040, 0.020]
        head_node.part(hair_mat).add_mesh(*geo_tube_curve(pts, rads, radial_segs=8, flatten_y=0.65))

    if style == "vy":
        # Búi tóc thấp tròn phía sau gáy
        head_node.part(hair_mat).add_mesh(*geo_sphere(0.145, 0.13, 0.135, 14, 10), pos=(0, -0.09, -0.29))
        # Khăn mỏ quạ xanh ngọc trùm cao phía đỉnh & sau đầu (đúng ảnh gốc vision-ending.png!)
        scarf_profile = [
            (0.02, 0.305), (0.19, 0.285), (0.295, 0.215),
            (0.322, 0.11), (0.305, 0.02),
        ]
        head_node.part("mat_vy_scarf").add_mesh(*geo_lathe(scarf_profile, segs=24), pos=(0, 0.025, -0.045), rot=(-0.48, 0, 0))
        # Vành khăn xanh ngọc vòng cao trên trán
        band_pts = [
            (-0.29, 0.03, 0.02), (-0.22, 0.17, 0.15), (0.0, 0.245, 0.18),
            (0.22, 0.17, 0.15), (0.29, 0.03, 0.02),
        ]
        head_node.part("mat_vy_scarf").add_mesh(*geo_tube_curve(band_pts, [0.036, 0.044, 0.046, 0.044, 0.036], 8, flatten_y=0.6))
        # Hai đuôi khăn xanh ngọc buộc nơ sau gáy
        for side in (-1, 1):
            tail_pts = [(0, -0.02, -0.29), (side * 0.10, -0.08, -0.37), (side * 0.17, -0.16, -0.43)]
            head_node.part("mat_vy_scarf").add_mesh(*geo_tube_curve(tail_pts, [0.042, 0.048, 0.022], 8, flatten_y=0.45))

    elif style == "ba_tu":
        # Tóc bạc búi sau + Khăn rằn ca-rô tím trắng quấn trùm cao lộ rõ tóc mái bạc & mặt hiền hậu (đúng vision-ending.png!)
        head_node.part(hair_mat).add_mesh(*geo_sphere(0.135, 0.125, 0.125, 12, 8), pos=(0, -0.05, -0.28))
        scarf_prof = [
            (0.02, 0.325), (0.21, 0.30), (0.315, 0.22),
            (0.342, 0.10), (0.32, -0.01),
        ]
        head_node.part("mat_batu_scarf").add_mesh(*geo_lathe(scarf_prof, segs=24), pos=(0, 0.028, -0.055), rot=(-0.48, 0, 0))
        # Vành khăn rằn phồng nhẹ viền cao trên tóc mái bạc
        band_pts = [
            (-0.30, 0.02, -0.02), (-0.24, 0.18, 0.13), (0.0, 0.265, 0.16),
            (0.24, 0.18, 0.13), (0.30, 0.02, -0.02),
        ]
        head_node.part("mat_batu_scarf").add_mesh(*geo_tube_curve(band_pts, [0.05, 0.056, 0.056, 0.056, 0.05], 8, flatten_y=0.65))
        knot_pts = [(0, -0.07, -0.29), (-0.12, -0.15, -0.36), (-0.18, -0.24, -0.38)]
        head_node.part("mat_batu_scarf").add_mesh(*geo_tube_curve(knot_pts, [0.058, 0.062, 0.030], 8, flatten_y=0.55))

    elif style == "di_sau":
        # Tóc đen búi cao tròn + cài bông hoa san hô 5 cánh bên tai trái (đúng quan.png!)
        head_node.part(hair_mat).add_mesh(*geo_sphere(0.145, 0.135, 0.135, 14, 10), pos=(0, 0.06, -0.29))
        for i in range(5):
            a = (i / 5.0) * math.tau
            head_node.part("mat_disau_flower").add_mesh(
                *geo_sphere(0.052, 0.048, 0.026, 8, 6),
                pos=(-0.29, 0.05 + math.sin(a) * 0.048, 0.03 + math.cos(a) * 0.048),
                rot=(0, -0.35, 0),
            )
        head_node.part("mat_dien_dien").add_mesh(*geo_sphere(0.028, 0.028, 0.025, 8, 6), pos=(-0.31, 0.05, 0.03))

    elif style == "chu_bay":
        # Tóc đen gọn phía đỉnh đầu, lộ trọn mặt hiền hậu
        head_node.part(hair_mat).add_mesh(*geo_sphere(0.265, 0.14, 0.23, 16, 10), pos=(0, 0.15, -0.05))
    else:
        head_node.part(hair_mat).add_mesh(*geo_sphere(0.11, 0.11, 0.11, 12, 8), pos=(0, 0.04, -0.28))


def add_ao_ba_ba_body(body_node: NodeBuilder, shirt_mat, apron_mat=None, pants_mat="mat_pants_dark", sitting=False):
    # Thân áo bà ba điêu khắc: vai bo tròn -> eo thon nhẹ -> vạt áo xòe mềm
    shirt_profile = [
        (0.255, 0.42), (0.245, 0.50), (0.215, 0.62),
        (0.210, 0.74), (0.228, 0.85), (0.195, 0.92), (0.115, 0.96),
    ]
    body_node.part(shirt_mat).add_mesh(*geo_lathe(shirt_profile, segs=22, scale_x=1.08, scale_z=0.88))
    # Cổ áo chữ V / viền cổ mềm
    body_node.part(shirt_mat).add_mesh(*geo_tube_curve(
        [(-0.10, 0.94, 0.04), (0.0, 0.86, 0.19), (0.10, 0.94, 0.04)],
        [0.026, 0.028, 0.026], 8
    ))
    if apron_mat:
        # Tạp dề xanh ngọc rủ mặt trước + dây đai eo buộc nơ sau lưng
        apron_rings = []
        for j in range(6):
            t = j / 5.0
            y = lerp(0.70, 0.36, t)
            w = lerp(0.17, 0.21, t)
            z = lerp(0.205, 0.238, t)
            ring = []
            for i in range(9):
                u = (i / 8.0 - 0.5) * 2.0
                ang = u * 0.72
                ring.append((math.sin(ang) * w * 1.15, y, math.cos(ang) * z))
            # tạo độ dày nhẹ mặt sau tạp dề
            for i in range(8, -1, -1):
                u = (i / 8.0 - 0.5) * 2.0
                ang = u * 0.72
                ring.append((math.sin(ang) * w * 1.12, y, math.cos(ang) * (z - 0.024)))
            apron_rings.append(ring)
        body_node.part(apron_mat).add_mesh(*geo_loft(apron_rings, closed_u=True, cap_start=True, cap_end=True))
        # Dây đai eo + nơ sau lưng
        belt = [(math.sin(i / 16 * math.tau) * 0.24, 0.69, math.cos(i / 16 * math.tau) * 0.205) for i in range(17)]
        body_node.part(apron_mat).add_mesh(*geo_tube_curve(belt, [0.026] * 17, 6, False, False))
        for side in (-1, 1):
            body_node.part(apron_mat).add_mesh(*geo_sphere(0.06, 0.045, 0.035, 8, 6), pos=(side * 0.06, 0.67, -0.22), rot=(0, side * 0.3, 0))

    if sitting:
        # Tư thế ngồi bàn: phần hông & đùi gập ra trước
        body_node.part(pants_mat).add_mesh(*geo_sphere(0.24, 0.14, 0.22, 14, 10), pos=(0, 0.38, 0.04))
        for side in (-1, 1):
            pts = [(side * 0.11, 0.36, 0.06), (side * 0.12, 0.34, 0.26), (side * 0.12, 0.10, 0.28)]
            body_node.part(pants_mat).add_mesh(*geo_tube_curve(pts, [0.092, 0.088, 0.072], 10))
            body_node.part("mat_sandal").add_mesh(*geo_box(0.11, 0.045, 0.18, bevel=0.015), pos=(side * 0.12, 0.03, 0.31))


def add_character_limbs(body_node: NodeBuilder, shirt_mat, skin_mat, pants_mat="mat_pants_dark", long_sleeve=False, with_legs=True):
    # Tay trái / phải với tay áo phồng & bàn tay tròn mềm
    for name, side in (("ArmL", -1), ("ArmR", 1)):
        arm = body_node.add_child(NodeBuilder(name, pos=(side * 0.255, 0.86, 0.0)))
        sleeve_len = -0.26 if long_sleeve else -0.17
        arm.part(shirt_mat).add_mesh(*geo_tube_curve(
            [(0, 0.02, 0), (side * 0.03, sleeve_len * 0.5, 0.02), (side * 0.04, sleeve_len, 0.03)],
            [0.082, 0.078, 0.068], 10
        ))
        if not long_sleeve:
            arm.part(skin_mat).add_mesh(*geo_tube_curve(
                [(side * 0.04, sleeve_len, 0.03), (side * 0.045, -0.28, 0.04)],
                [0.056, 0.048], 10
            ))
        arm.part(skin_mat).add_mesh(*geo_sphere(0.060, 0.058, 0.056, 10, 8), pos=(side * 0.045, -0.32, 0.05))

    if with_legs:
        for name, side in (("LegL", -1), ("LegR", 1)):
            leg = body_node.add_child(NodeBuilder(name, pos=(side * 0.115, 0.44, 0.0)))
            leg.part(pants_mat).add_mesh(*geo_tube_curve(
                [(0, 0.0, 0), (0, -0.18, 0), (0, -0.35, 0)],
                [0.102, 0.095, 0.084], 12
            ))
            leg.part(skin_mat).add_mesh(*geo_sphere(0.052, 0.045, 0.072, 10, 8), pos=(0, -0.39, 0.03))
            leg.part("mat_sandal").add_mesh(*geo_box(0.11, 0.04, 0.19, bevel=0.015), pos=(0, -0.42, 0.04))


def build_ut_vy_quan_glb():
    root = NodeBuilder("Root")
    body = root.add_child(NodeBuilder("Body"))
    add_ao_ba_ba_body(body, "mat_vy_shirt", apron_mat="mat_vy_apron")
    add_character_limbs(body, "mat_vy_shirt", "mat_skin_vy", long_sleeve=False, with_legs=True)
    head = body.add_child(NodeBuilder("Head", pos=(0, 1.20, 0.01)))
    add_chibi_head_detail(head, "mat_vy_face", "mat_skin_vy", "mat_hair_dark", style="vy")
    body.add_child(NodeBuilder("HandAnchor", pos=(0, 0.84, 0.44)))
    return root


def build_ut_vy_river_glb():
    root = NodeBuilder("Root")
    body = root.add_child(NodeBuilder("Body", pos=(0, -0.72, 0)))
    add_ao_ba_ba_body(body, "mat_vy_shirt", apron_mat="mat_vy_apron")
    add_character_limbs(body, "mat_vy_shirt", "mat_skin_vy", long_sleeve=False, with_legs=True)
    head = body.add_child(NodeBuilder("Head", pos=(0, 1.20, 0.01)))
    add_chibi_head_detail(head, "mat_vy_face", "mat_skin_vy", "mat_hair_dark", style="vy")

    # Giỏ mây đan đeo sau lưng
    basket = body.add_child(NodeBuilder("Basket", pos=(0, 0.68, -0.30)))
    b_prof = [(0.02, -0.16), (0.14, -0.15), (0.18, -0.05), (0.21, 0.14), (0.19, 0.16), (0.16, 0.13), (0.12, -0.10)]
    basket.part("mat_straw").add_mesh(*geo_lathe(b_prof, segs=16))
    basket.part("mat_straw_trim").add_mesh(*geo_tube_curve(
        [(math.sin(i / 14 * math.tau) * 0.21, 0.14, math.cos(i / 14 * math.tau) * 0.21) for i in range(15)],
        [0.022] * 15, 6, False, False
    ))

    # Bình oxy nhỏ gọn bên hông (hiện khi mua nâng cấp oxygen)
    tank = body.add_child(NodeBuilder("OxyTank", pos=(0.24, 0.68, -0.22)))
    t_prof = [(0.01, -0.16), (0.068, -0.14), (0.072, 0.12), (0.04, 0.17), (0.01, 0.18)]
    tank.part("mat_oxy_tank").add_mesh(*geo_lathe(t_prof, segs=12))
    tank.part("mat_metal_dark").add_mesh(*geo_lathe([(0.032, 0.17), (0.032, 0.23), (0.01, 0.24)], segs=10))
    return root


def build_ba_tu_glb():
    root = NodeBuilder("Root")
    body = root.add_child(NodeBuilder("Body"))
    add_ao_ba_ba_body(body, "mat_batu_shirt", apron_mat=None)
    add_character_limbs(body, "mat_batu_shirt", "mat_skin_elder", long_sleeve=True, with_legs=True)
    head = body.add_child(NodeBuilder("Head", pos=(0, 1.18, 0.01)))
    add_chibi_head_detail(head, "mat_batu_face", "mat_skin_elder", "mat_hair_silver", style="ba_tu")
    return root


def build_guest_glb(kind):
    root = NodeBuilder("Root")
    body = root.add_child(NodeBuilder("Body"))
    if kind == "guest_woman":
        add_ao_ba_ba_body(body, "mat_disau_shirt", sitting=True)
        add_character_limbs(body, "mat_disau_shirt", "mat_skin_vy", long_sleeve=False, with_legs=False)
        head = body.add_child(NodeBuilder("Head", pos=(0, 1.18, 0.02)))
        add_chibi_head_detail(head, "mat_disau_face", "mat_skin_vy", "mat_hair_dark", style="di_sau")
    elif kind == "guest_man":
        add_ao_ba_ba_body(body, "mat_chubay_shirt", sitting=True)
        add_character_limbs(body, "mat_chubay_shirt", "mat_skin_tan", long_sleeve=False, with_legs=False)
        head = body.add_child(NodeBuilder("Head", pos=(0, 1.19, 0.02)))
        add_chibi_head_detail(head, "mat_chubay_face", "mat_skin_tan", "mat_hair_dark", style="chu_bay")
        # Nón lá đeo sau lưng (đúng quan.png!)
        hat = body.add_child(NodeBuilder("BackHat", pos=(-0.06, 0.72, -0.26), rot=(-1.28, 0.15, 0.18)))
        hat.part("mat_straw").add_mesh(*geo_lathe([(0.01, 0.24), (0.14, 0.15), (0.31, 0.05), (0.43, 0.0)], segs=20))
        hat.part("mat_straw_trim").add_mesh(*geo_tube_curve(
            [(math.sin(i / 18 * math.tau) * 0.43, 0.0, math.cos(i / 18 * math.tau) * 0.43) for i in range(19)],
            [0.016] * 19, 6, False, False
        ))
    else:
        add_ao_ba_ba_body(body, "mat_elder_shirt", sitting=True)
        add_character_limbs(body, "mat_elder_shirt", "mat_skin_elder", long_sleeve=True, with_legs=False)
        head = body.add_child(NodeBuilder("Head", pos=(0, 1.18, 0.02)))
        add_chibi_head_detail(head, "mat_elder_face", "mat_skin_elder", "mat_hair_silver", style="elder")
    return root


# ==============================================================================
# 5. ĐIÊU KHẮC SINH VẬT SÔNG (CÁ LÓC, CÁ LINH, CÁ KÈO, CÁ SẤU)
# ==============================================================================

def build_fish_glb(kind):
    """Đầu cá hướng +X, đuôi ở -X có khớp Tail xoay quanh trục Y."""
    cfg = {
        "ca_linh": dict(mat="mat_ca_linh", fin="mat_ca_linh_fin", length=0.86, max_h=0.22, max_w=0.11, tail_len=0.30, flat_head=False),
        "ca_loc":  dict(mat="mat_ca_loc",  fin="mat_ca_loc_fin",  length=1.55, max_h=0.25, max_w=0.21, tail_len=0.38, flat_head=True),
        "ca_keo":  dict(mat="mat_ca_keo",  fin="mat_ca_keo_fin",  length=1.18, max_h=0.15, max_w=0.14, tail_len=0.30, flat_head=False),
    }[kind]

    root = NodeBuilder("Root")
    body = root.add_child(NodeBuilder("Body"))

    # Loft thân cá từ mũi (+L/2) về cuống đuôi (-L/2)
    L = cfg["length"]
    rings = []
    segs = 14
    for j in range(15):
        t = j / 14.0  # 0 = mũi, 1 = cuống đuôi
        x = (0.5 - t) * L
        # Đường cong sống lưng tự nhiên
        if t < 0.25:
            u = t / 0.25
            h = cfg["max_h"] * (0.14 + 0.86 * math.sin(u * math.pi * 0.5))
            w = cfg["max_w"] * (0.18 + 0.82 * math.sin(u * math.pi * 0.5))
        else:
            u = (t - 0.25) / 0.75
            h = cfg["max_h"] * (1.0 - 0.78 * (u ** 1.45))
            w = cfg["max_w"] * (1.0 - 0.82 * (u ** 1.35))
        if cfg["flat_head"] and t < 0.28:
            h *= 0.82
            w *= 1.12
        y_center = math.sin(t * math.pi) * 0.025
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            # Bụng tròn hơi phình nhẹ ở dưới
            ry = h * (0.95 if math.sin(ang) > 0 else 1.05)
            ring.append((x, y_center + math.sin(ang) * ry, math.cos(ang) * w))
        rings.append(ring)
    body.part(cfg["mat"]).add_mesh(*geo_loft(rings, closed_u=True, cap_start=True, cap_end=True))

    # Vây lưng mềm mại
    dorsal = [
        (L * 0.16, cfg["max_h"] * 0.75),
        (L * 0.04, cfg["max_h"] * 1.42),
        (-L * 0.28, cfg["max_h"] * 1.25 if kind == "ca_loc" else cfg["max_h"] * 0.85),
        (-L * 0.36, cfg["max_h"] * 0.35),
    ]
    dorsal_xz = [(px, py) for px, py in dorsal]
    body.part(cfg["fin"]).add_mesh(*geo_extruded_blade(dorsal_xz, thickness=0.025), rot=(math.pi / 2, 0, 0))

    # Hai vây ngực 2 bên thân
    for side in (-1, 1):
        pect = [(0, 0), (-0.18 * L, 0.12 * L), (-0.24 * L, 0.04 * L), (-0.06 * L, -0.05 * L)]
        body.part(cfg["fin"]).add_mesh(
            *geo_extruded_blade(pect, thickness=0.02),
            pos=(L * 0.16, -cfg["max_h"] * 0.35, side * cfg["max_w"] * 0.85),
            rot=(side * 0.55, side * 0.25, -0.25),
        )

    # Mắt 2 bên đầu
    for side in (-1, 1):
        body.part("mat_eye_yellow").add_mesh(
            *geo_sphere(cfg["max_h"] * 0.22, cfg["max_h"] * 0.22, cfg["max_h"] * 0.14, 10, 8),
            pos=(L * 0.34, cfg["max_h"] * 0.22, side * cfg["max_w"] * 0.72),
        )
        body.part("mat_eye_dark").add_mesh(
            *geo_sphere(cfg["max_h"] * 0.13, cfg["max_h"] * 0.13, cfg["max_h"] * 0.10, 8, 6),
            pos=(L * 0.36, cfg["max_h"] * 0.22, side * cfg["max_w"] * 0.80),
        )

    # Đuôi có khớp Tail xoay mượt
    tail = root.add_child(NodeBuilder("Tail", pos=(-L * 0.46, 0, 0)))
    tl = cfg["tail_len"]
    th = cfg["max_h"] * 1.15
    if kind == "ca_linh":
        # Đuôi chẻ chữ V thanh thoát
        tail_outline = [(0.02, 0.05), (-tl, th), (-tl * 0.55, 0.0), (-tl, -th), (0.02, -0.05)]
    else:
        # Đuôi quạt tròn mềm của cá lóc / cá kèo
        tail_outline = [(0.02, 0.06), (-tl * 0.65, th * 0.92), (-tl, th * 0.45), (-tl, -th * 0.45), (-tl * 0.65, -th * 0.92), (0.02, -0.06)]
    tail.part(cfg["fin"]).add_mesh(*geo_extruded_blade(tail_outline, thickness=0.028), rot=(math.pi / 2, 0, 0))

    # Dấu cảnh báo 3D trên đầu cá lóc
    alert = root.add_child(NodeBuilder("AlertMark", pos=(L * 0.1, cfg["max_h"] * 1.65 + 0.35, 0)))
    alert.part("mat_alert_gold").add_mesh(*geo_tube_curve([(0, 0.06, 0), (0, 0.34, 0)], [0.055, 0.075], 8))
    alert.part("mat_alert_red").add_mesh(*geo_sphere(0.068, 0.068, 0.068, 8, 6), pos=(0, -0.05, 0))
    return root


def build_ca_sau_glb():
    """Cá sấu miền Tây điêu khắc chi tiết: mõm dài, hàm mở có răng, vảy gai sống lưng, 4 chân cong, đuôi dài."""
    root = NodeBuilder("Root")
    body = root.add_child(NodeBuilder("Body"))

    # Thân cá sấu từ ngực (+0.78) về hông (-0.82)
    rings = []
    for j in range(13):
        t = j / 12.0
        x = lerp(0.78, -0.82, t)
        bell = math.sin(t * math.pi)
        w = 0.24 + 0.16 * bell
        h = 0.17 + 0.10 * bell
        ring = []
        for i in range(14):
            ang = (i / 14) * math.tau
            y = math.sin(ang) * h * (0.72 if math.sin(ang) < 0 else 1.1)
            ring.append((x, y, math.cos(ang) * w))
        rings.append(ring)
    body.part("mat_ca_sau").add_mesh(*geo_loft(rings, closed_u=True, cap_start=True, cap_end=True))

    # Bụng kem nhạt
    body.part("mat_ca_sau_belly").add_mesh(*geo_sphere(0.76, 0.12, 0.30, 14, 8), pos=(0, -0.13, 0))

    # 2 hàng vảy gai điêu khắc dọc sống lưng
    for i in range(8):
        x = lerp(0.62, -0.68, i / 7.0)
        for side in (-0.13, 0.13):
            body.part("mat_ca_sau_ridge").add_mesh(
                *geo_lathe([(0.01, 0.13), (0.06, 0.05), (0.09, 0.0)], segs=6),
                pos=(x, 0.21, side),
            )

    # 4 chân cong có bàn chân
    for sx in (-0.46, 0.44):
        for side in (-1, 1):
            pts = [(sx, -0.05, side * 0.30), (sx - 0.05, -0.18, side * 0.46), (sx + 0.05, -0.25, side * 0.50)]
            body.part("mat_ca_sau").add_mesh(*geo_tube_curve(pts, [0.10, 0.085, 0.075], 8))

    # Đầu & Mõm trên dài thuôn + mũi hếch + mắt vàng nhô cao
    head = root.add_child(NodeBuilder("Head", pos=(0.74, 0.04, 0)))
    snout_rings = []
    for j in range(10):
        t = j / 9.0
        x = t * 1.05
        w = lerp(0.28, 0.11, t ** 0.85)
        h = lerp(0.16, 0.075, t ** 0.7)
        ring = []
        for i in range(12):
            ang = (i / 12) * math.tau
            y = max(-0.02, math.sin(ang) * h) + 0.04
            ring.append((x, y, math.cos(ang) * w))
        snout_rings.append(ring)
    head.part("mat_ca_sau").add_mesh(*geo_loft(snout_rings, closed_u=True, cap_start=True, cap_end=True))
    # Mắt lồi trên trán
    for side in (-1, 1):
        head.part("mat_ca_sau_ridge").add_mesh(*geo_sphere(0.11, 0.10, 0.10, 10, 8), pos=(0.18, 0.21, side * 0.16))
        head.part("mat_eye_yellow").add_mesh(*geo_sphere(0.075, 0.075, 0.06, 10, 8), pos=(0.22, 0.23, side * 0.21))
        head.part("mat_eye_dark").add_mesh(*geo_sphere(0.035, 0.055, 0.035, 8, 6), pos=(0.24, 0.23, side * 0.25))

    # Hàm dưới có khớp Jaw mở rộng + 2 hàng răng nanh nhọn
    jaw = head.add_child(NodeBuilder("Jaw", pos=(0.04, -0.02, 0)))
    jaw_rings = []
    for j in range(9):
        t = j / 8.0
        x = t * 0.96
        w = lerp(0.24, 0.095, t ** 0.85)
        h = lerp(0.10, 0.05, t)
        ring = [(x, min(0.02, math.sin(i / 10 * math.tau) * h) - 0.03, math.cos(i / 10 * math.tau) * w) for i in range(10)]
        jaw_rings.append(ring)
    jaw.part("mat_ca_sau_belly").add_mesh(*geo_loft(jaw_rings, closed_u=True, cap_start=True, cap_end=True))
    for i in range(5):
        tx = 0.20 + i * 0.15
        tz = lerp(0.19, 0.09, i / 4.0)
        for side in (-1, 1):
            jaw.part("mat_tooth").add_mesh(*geo_lathe([(0.006, 0.095), (0.028, 0.0)], segs=5), pos=(tx, 0.0, side * tz))

    # Đuôi dài thuôn có khớp Tail quẫy mạnh
    tail = root.add_child(NodeBuilder("Tail", pos=(-0.78, 0, 0)))
    tail_rings = []
    for j in range(12):
        t = j / 11.0
        x = -t * 1.55
        w = lerp(0.24, 0.025, t ** 0.9)
        h = lerp(0.22, 0.05, t ** 0.85)
        ring = [(x, math.sin(i / 12 * math.tau) * h, math.cos(i / 12 * math.tau) * w) for i in range(12)]
        tail_rings.append(ring)
    tail.part("mat_ca_sau").add_mesh(*geo_loft(tail_rings, closed_u=True, cap_start=True, cap_end=True))
    for i in range(6):
        tx = -0.18 - i * 0.22
        tail.part("mat_ca_sau_ridge").add_mesh(
            *geo_lathe([(0.008, lerp(0.16, 0.07, i / 5.0)), (0.045, 0.0)], segs=5),
            pos=(tx, lerp(0.18, 0.07, i / 5.0), 0),
        )
    return root


# ==============================================================================
# 6. ĐIÊU KHẮC THỰC VẬT, BẾN GHE, NHÀ NỔI ĐẠO CỤ & 7 MÓN ĂN
# ==============================================================================

def build_plant_glb(kind):
    root = NodeBuilder("Root")
    bloom = root.add_child(NodeBuilder("Bloom"))

    if kind == "bong_sung":
        # 2 lá súng lớn có rãnh khía V nổi mặt nước + hoa súng hồng 2 tầng 14 cánh cong (đúng river.png!)
        for idx, (lx, lz, rot_y, sc) in enumerate(((-0.36, 0.14, 0.4, 1.0), (0.38, -0.10, 2.7, 0.9))):
            pts = []
            for i in range(18):
                ang = lerp(0.22, math.tau - 0.22, i / 17.0)
                r = 0.48 * sc
                pts.append((math.cos(ang) * r, math.sin(ang) * r))
            pts.append((0.0, 0.0))  # Khía V đặc trưng lá súng
            bloom.part("mat_leaf_lotus").add_mesh(*geo_extruded_blade(pts, thickness=0.035, arch_y=-0.02), pos=(lx, 0.02, lz), rot=(0, rot_y, 0))
        # Tầng cánh ngoài (8 cánh xòe) & tầng trong (6 cánh khum)
        petal_shape = [(0, 0), (0.085, 0.15), (0.065, 0.34), (0, 0.44), (-0.065, 0.34), (-0.085, 0.15)]
        for i in range(8):
            a = (i / 8.0) * math.tau
            bloom.part("mat_petal_pink").add_mesh(
                *geo_extruded_blade(petal_shape, thickness=0.025, arch_y=0.04),
                pos=(0, 0.08, 0), rot=(0.55, a, 0),
            )
        for i in range(6):
            a = (i / 6.0) * math.tau + 0.26
            bloom.part("mat_petal_inner").add_mesh(
                *geo_extruded_blade(petal_shape, thickness=0.022, arch_y=0.05),
                pos=(0, 0.11, 0), rot=(0.95, a, 0), scale=(0.82, 0.82, 0.82),
            )
        bloom.part("mat_dien_dien").add_mesh(*geo_sphere(0.11, 0.09, 0.11, 10, 8), pos=(0, 0.22, 0))
        root.part("mat_stem_green").add_mesh(*geo_tube_curve([(0, 0.05, 0), (0.08, -1.0, 0), (-0.05, -2.2, 0)], [0.035, 0.04, 0.045], 7))

    elif kind == "bong_dien_dien":
        # Bụi điên điển sum suê mập mạp kiểu Petit Planet: tán lá nổi nâng đỡ + nhiều cành hoa vàng rực rủ xuống
        for lx, lz, ry, sc in ((-0.34, 0.16, 0.3, 0.95), (0.36, -0.14, 2.5, 0.88), (0.04, 0.32, 1.4, 0.78)):
            pts = [(math.cos(lerp(0.18, math.tau - 0.18, i / 14)) * 0.44 * sc, math.sin(lerp(0.18, math.tau - 0.18, i / 14)) * 0.44 * sc) for i in range(15)] + [(0, 0)]
            bloom.part("mat_leaf_lotus").add_mesh(*geo_extruded_blade(pts, 0.036, -0.02), pos=(lx, 0.03, lz), rot=(0, ry, 0))
        root.part("mat_wood_mid").add_mesh(*geo_tube_curve([(0, -1.0, 0), (0, 0.25, 0), (0.04, 0.72, 0)], [0.085, 0.075, 0.055], 8))
        # Tán lá phồng mập phía trên
        for i in range(6):
            a = (i / 6.0) * math.tau
            dx, dz = math.cos(a), math.sin(a)
            bloom.part("mat_keo_neo" if i % 2 == 0 else "mat_leaf_lotus").add_mesh(
                *geo_sphere(0.32, 0.22, 0.28, 12, 8),
                pos=(dx * 0.32, 0.88 + (i % 2) * 0.12, dz * 0.28),
            )
            # Chùm hoa điên điển vàng rực rủ xuống mềm mại
            for k in range(3):
                bloom.part("mat_dien_dien").add_mesh(
                    *geo_sphere(0.12 - k * 0.015, 0.14 - k * 0.015, 0.10, 10, 7),
                    pos=(dx * (0.48 + k * 0.03), 0.72 - k * 0.16, dz * (0.42 + k * 0.02)),
                )
        bloom.part("mat_keo_neo").add_mesh(*geo_sphere(0.34, 0.26, 0.32, 12, 8), pos=(0, 1.06, 0))
    else:
        # Kèo nèo: bụi cọng xanh mướt cong ra xung quanh với lá hình muỗng & nụ hoa vàng nhạt
        leaf_blade = [(0, 0), (0.14, 0.16), (0.12, 0.40), (0, 0.52), (-0.12, 0.40), (-0.14, 0.16)]
        for i in range(7):
            a = (i / 7.0) * math.tau
            dx, dz = math.cos(a), math.sin(a)
            h = 0.75 + (i % 3) * 0.14
            stalk = [(0, -0.1, 0), (dx * 0.12, h * 0.5, dz * 0.10), (dx * 0.30, h, dz * 0.26)]
            bloom.part("mat_keo_neo").add_mesh(*geo_tube_curve(stalk, [0.042, 0.036, 0.026], 7))
            bloom.part("mat_leaf_lotus").add_mesh(
                *geo_extruded_blade(leaf_blade, 0.024, 0.035),
                pos=(dx * 0.28, h - 0.04, dz * 0.24), rot=(0.45, a, 0),
            )
        bloom.part("mat_keo_flower").add_mesh(*geo_sphere(0.10, 0.13, 0.10, 8, 6), pos=(0, 0.92, 0))
        root.part("mat_stem_green").add_mesh(*geo_tube_curve([(0, 0, 0), (0, -1.2, 0)], [0.07, 0.09], 8))
    return root


def build_dock_glb():
    """Bến gỗ phao xanh dương + cọc gỗ buộc dây thừng (đúng vision-ending.png!)."""
    root = NodeBuilder("Root")
    # 2 phao xanh dương nằm ngang dưới sàn bến
    for px in (-0.95, 0.95):
        root.part("mat_float_blue").add_mesh(*geo_lathe([(0.02, -0.78), (0.28, -0.74), (0.29, 0.74), (0.02, 0.78)], segs=14), pos=(px, 0.02, 0), rot=(0, 0, math.pi / 2))
    # Dầm gỗ đỡ & 7 tấm ván sàn gỗ vàng ấm bo cạnh
    root.part("mat_wood_dark").add_mesh(*geo_box(3.8, 0.16, 1.9, bevel=0.03), pos=(0, 0.28, 0))
    for i in range(7):
        root.part("mat_wood_plank").add_mesh(*geo_box(0.46, 0.12, 2.28, bevel=0.025), pos=(-1.56 + i * 0.52, 0.42, 0))
    # Cọc trụ gỗ cắm sâu xuống nước + vòng dây thừng quấn đầu cọc
    for px, pz, top_y in ((-1.75, 0.95, 0.95), (1.75, 0.95, 0.95), (-1.75, -0.95, 1.15), (1.75, -0.95, 1.15)):
        root.part("mat_wood_mid").add_mesh(*geo_lathe([(0.14, -2.6), (0.13, top_y), (0.02, top_y + 0.03)], segs=12), pos=(px, 0, pz))
        for k in range(3):
            ring_pts = [(px + math.cos(i / 12 * math.tau) * 0.155, top_y - 0.16 - k * 0.055, pz + math.sin(i / 12 * math.tau) * 0.155) for i in range(13)]
            root.part("mat_rope").add_mesh(*geo_tube_curve(ring_pts, [0.026] * 13, 6, False, False))
    # Dây thừng nối võng giữa 2 cọc sau
    rope_pts = [(lerp(-1.75, 1.75, i / 10), 0.96 - math.sin(i / 10 * math.pi) * 0.22, -0.95) for i in range(11)]
    root.part("mat_rope").add_mesh(*geo_tube_curve(rope_pts, [0.032] * 11, 7))
    # Cột đèn dầu ấm đầu bến
    root.part("mat_wood_dark").add_mesh(*geo_tube_curve([(-1.75, 1.1, -0.95), (-1.75, 2.35, -0.95), (-1.2, 2.35, -0.95)], [0.065, 0.055, 0.045], 8))
    root.part("mat_lantern_glow").add_mesh(*geo_lathe([(0.02, -0.18), (0.14, -0.10), (0.16, 0.02), (0.13, 0.12), (0.02, 0.18)], segs=12), pos=(-1.22, 2.10, -0.95))
    return root


def build_boat_glb():
    """Ghe tam bản miền Tây điêu khắc vỏ cong rỗng lòng thật sự (mũi vút, be thuyền, 3 ghế, đèn dầu)."""
    root = NodeBuilder("Root")
    # Tạo vỏ thuyền cong dạng chữ U bằng loft mặt cắt từ mũi sau (-1.85) tới mũi trước (+1.85)
    outer_rings = []
    for j in range(15):
        t = j / 14.0
        x = lerp(-1.85, 1.85, t)
        bell = math.sin(t * math.pi) ** 0.72
        half_w = 0.05 + 0.50 * bell
        keel_y = 0.02 + 0.34 * ((2 * t - 1) ** 2)  # 2 mũi vút cong lên!
        gunwale_y = keel_y + 0.12 + 0.32 * bell
        # Mặt cắt hình chữ U có thành dày thật sự (mặt ngoài đi vòng từ be trái -> đáy -> be phải -> lòng trong)
        thick = 0.05
        ring = [
            (x, gunwale_y, -half_w),
            (x, lerp(keel_y, gunwale_y, 0.38), -half_w * 0.82),
            (x, keel_y, -half_w * 0.35),
            (x, keel_y, half_w * 0.35),
            (x, lerp(keel_y, gunwale_y, 0.38), half_w * 0.82),
            (x, gunwale_y, half_w),
            (x, gunwale_y, max(0.01, half_w - thick)),
            (x, keel_y + thick, max(0.01, half_w * 0.35 - thick * 0.5)),
            (x, keel_y + thick, -max(0.01, half_w * 0.35 - thick * 0.5)),
            (x, gunwale_y, -max(0.01, half_w - thick)),
        ]
        outer_rings.append(ring)
    root.part("mat_wood_mid").add_mesh(*geo_loft(outer_rings, closed_u=True, cap_start=True, cap_end=True))

    # 3 tấm ván ngang ngồi trong ghe
    for sx, sw in ((-0.75, 0.78), (0.0, 0.94), (0.75, 0.78)):
        root.part("mat_wood_plank").add_mesh(*geo_box(0.28, 0.06, sw, bevel=0.012), pos=(sx, 0.36, 0))
    # Mái chèo đặt dọc mạn ghe
    root.part("mat_wood_plank").add_mesh(*geo_tube_curve([(-0.9, 0.44, 0.35), (0.85, 0.46, 0.35)], [0.024, 0.024], 7))
    root.part("mat_wood_plank").add_mesh(*geo_box(0.42, 0.03, 0.14, bevel=0.01), pos=(-1.05, 0.44, 0.35))
    # Đèn dầu treo mũi ghe
    root.part("mat_wood_dark").add_mesh(*geo_tube_curve([(1.48, 0.38, 0), (1.58, 1.08, 0), (1.76, 1.05, 0)], [0.03, 0.026, 0.02], 7))
    root.part("mat_lantern_glow").add_mesh(*geo_lathe([(0.02, -0.14), (0.12, -0.04), (0.11, 0.08), (0.02, 0.14)], segs=12), pos=(1.76, 0.90, 0))
    return root


def build_stove_glb(upgraded=False):
    """Bếp lò ông Táo truyền thống miền Tây (đúng y như quan.png!): dáng đồng hồ cát đất nung + 3 ông đầu rau xám."""
    root = NodeBuilder("Root")
    clay_mat = "mat_stove_copper" if upgraded else "mat_stove_clay"
    stone_mat = "mat_stove_copper" if upgraded else "mat_stove_stone"

    # Thân bếp dáng đồng hồ cát điêu khắc Lathe
    stove_prof = [
        (0.02, 0.0), (0.52, 0.0), (0.54, 0.12), (0.46, 0.36),
        (0.40, 0.56), (0.48, 0.76), (0.54, 0.88), (0.46, 0.90), (0.36, 0.62), (0.02, 0.62),
    ]
    root.part(clay_mat).add_mesh(*geo_lathe(stove_prof, segs=20))
    # Vành đá gia cố miệng & đáy bếp (nâng cấp dùng viền đồng sáng)
    for y, r in ((0.06, 0.55), (0.87, 0.545)):
        ring = [(math.sin(i / 18 * math.tau) * r, y, math.cos(i / 18 * math.tau) * r) for i in range(19)]
        root.part(stone_mat).add_mesh(*geo_tube_curve(ring, [0.055] * 19, 8, False, False))

    # 3 Ông đầu rau nhô lên trên miệng bếp (đặc trưng bếp miền Tây!)
    for i in range(3):
        a = (i / 3.0) * math.tau + 0.35
        rx, rz = math.sin(a) * 0.40, math.cos(a) * 0.40
        root.part(stone_mat).add_mesh(*geo_box(0.16, 0.22, 0.18, bevel=0.04), pos=(rx, 0.97, rz), rot=(0, a, 0))

    # Cửa lò than khoét phía trước (+Z)
    root.part("mat_stove_hole").add_mesh(*geo_box(0.42, 0.34, 0.18, bevel=0.05), pos=(0, 0.28, 0.42))
    ember = root.add_child(NodeBuilder("Ember", pos=(0, 0.22, 0.48)))
    ember.part("mat_fire_orange").add_mesh(*geo_sphere(0.18, 0.10, 0.08, 10, 8))

    # Nồi đất đặt trên 3 ông đầu rau + Nắp nồi riêng có khớp Lid
    pot = root.add_child(NodeBuilder("Pot", pos=(0, 0.96, 0)))
    pot_prof = [(0.02, 0.0), (0.30, 0.02), (0.42, 0.14), (0.40, 0.30), (0.44, 0.33), (0.36, 0.33), (0.34, 0.08), (0.02, 0.06)]
    pot.part("mat_pot_steel" if upgraded else "mat_pot_clay").add_mesh(*geo_lathe(pot_prof, segs=18))
    # 2 quai nồi
    for side in (-1, 1):
        pot.part(stone_mat).add_mesh(*geo_tube_curve([(side * 0.40, 0.22, -0.07), (side * 0.49, 0.24, 0), (side * 0.40, 0.22, 0.07)], [0.028, 0.032, 0.028], 6))

    lid = pot.add_child(NodeBuilder("Lid", pos=(0, 0.33, 0)))
    lid.part("mat_stove_copper" if upgraded else "mat_pot_clay").add_mesh(*geo_lathe([(0.43, 0.0), (0.36, 0.08), (0.14, 0.14), (0.02, 0.15)], segs=18))
    lid.part(stone_mat).add_mesh(*geo_sphere(0.065, 0.055, 0.065, 10, 8), pos=(0, 0.18, 0))

    # Ngọn lửa 3D bập bùng dưới đáy nồi
    flames = root.add_child(NodeBuilder("Flames", pos=(0, 0.84, 0)))
    for fx, fz, fh, fm in ((0, 0.12, 0.34, "mat_fire_orange"), (-0.12, 0.05, 0.28, "mat_fire_yellow"), (0.13, 0.04, 0.26, "mat_fire_orange")):
        flames.part(fm).add_mesh(*geo_lathe([(0.01, fh), (0.09, fh * 0.55), (0.13, 0.06), (0.02, 0.0)], segs=8), pos=(fx, 0, fz))

    root.add_child(NodeBuilder("DishAnchor", pos=(0, 1.18, 0)))
    return root


def build_counter_glb():
    root = NodeBuilder("Root")
    root.part("mat_wood_dark").add_mesh(*geo_box(2.44, 0.84, 0.94, bevel=0.04), pos=(0, 0.42, 0))
    root.part("mat_wood_plank").add_mesh(*geo_box(2.62, 0.12, 1.10, bevel=0.035), pos=(0, 0.89, 0))
    # 2 mẹt tre đan tròn đặt sẵn cho 2 ô giữ món
    for idx, sx in enumerate((-0.58, 0.58)):
        root.part("mat_straw").add_mesh(*geo_lathe([(0.02, 0.0), (0.40, 0.0), (0.43, 0.045), (0.39, 0.05), (0.37, 0.02), (0.02, 0.02)], segs=18), pos=(sx, 0.95, 0))
        root.add_child(NodeBuilder(f"SlotAnchor{idx}", pos=(sx, 0.99, 0)))
    return root


def build_table_glb():
    """Bàn gỗ mộc miền Tây + 2 ghế đẩu (khớp chính xác footprint 2.48 x 1.72 từ restaurant-layout.json)."""
    root = NodeBuilder("Root")
    # Mặt bàn gỗ 3 tấm ván bo cạnh
    for i in (-1, 0, 1):
        root.part("mat_wood_plank").add_mesh(*geo_box(1.72, 0.11, 0.39, bevel=0.022), pos=(0, 0.74, i * 0.41))
    # 4 chân bàn có thanh giằng ngang chắc chắn
    for lx in (-0.72, 0.72):
        for lz in (-0.48, 0.48):
            root.part("mat_wood_dark").add_mesh(*geo_box(0.12, 0.72, 0.12, bevel=0.02), pos=(lx, 0.36, lz))
        root.part("mat_wood_mid").add_mesh(*geo_box(0.08, 0.08, 0.96, bevel=0.015), pos=(lx, 0.22, 0))
    root.part("mat_wood_mid").add_mesh(*geo_box(1.44, 0.08, 0.08, bevel=0.015), pos=(0, 0.22, 0))

    # 2 ghế đẩu gỗ thấp (1 ghế phía sau cho khách ngồi, 1 ghế bên cạnh)
    for gx, gz in ((0.0, -0.78), (-1.06, 0.0)):
        root.part("mat_wood_plank").add_mesh(*geo_lathe([(0.02, 0.40), (0.26, 0.40), (0.27, 0.45), (0.02, 0.46)], segs=14), pos=(gx, 0, gz))
        for k in range(4):
            a = k * math.pi / 2 + 0.4
            root.part("mat_wood_dark").add_mesh(*geo_tube_curve([(gx + math.cos(a) * 0.14, 0.40, gz + math.sin(a) * 0.14), (gx + math.cos(a) * 0.18, 0.0, gz + math.sin(a) * 0.18)], [0.036, 0.030], 6))

    # Đệm chiếu cói vàng + lồng đèn nhỏ (hiện cho T1 khi nâng cấp seat)
    up = root.add_child(NodeBuilder("UpgradeSeat"))
    up.part("mat_cushion_gold").add_mesh(*geo_box(0.56, 0.08, 0.48, bevel=0.03), pos=(0.0, 0.48, -0.78))
    up.part("mat_lantern_glow").add_mesh(*geo_lathe([(0.02, 0.0), (0.09, 0.06), (0.09, 0.16), (0.02, 0.20)], segs=10), pos=(-0.60, 0.80, -0.36))

    # Bộ bát đũa bẩn khi table.dirty
    dirty = root.add_child(NodeBuilder("DirtyDishes", pos=(0, 0.80, 0)))
    dirty.part("mat_ceramic_white").add_mesh(*geo_lathe([(0.02, 0.0), (0.16, 0.02), (0.22, 0.09), (0.19, 0.09), (0.13, 0.03), (0.02, 0.02)], segs=14), pos=(-0.18, 0, 0.06))
    dirty.part("mat_ceramic_white").add_mesh(*geo_lathe([(0.02, 0.0), (0.14, 0.02), (0.19, 0.07), (0.16, 0.07), (0.11, 0.03), (0.02, 0.02)], segs=14), pos=(0.20, 0, -0.08))
    dirty.part("mat_wood_dark").add_mesh(*geo_tube_curve([(-0.14, 0.09, 0.14), (0.24, 0.09, -0.04)], [0.014, 0.011], 6))
    dirty.part("mat_wood_dark").add_mesh(*geo_tube_curve([(-0.10, 0.09, 0.18), (0.26, 0.09, -0.01)], [0.014, 0.011], 6))

    root.add_child(NodeBuilder("DishAnchor", pos=(0, 0.80, 0)))
    root.add_child(NodeBuilder("SeatAnchor", pos=(0, 0.08, -0.78)))
    return root


def build_cooler_box_glb():
    """Thùng giữ lạnh xanh cổ vịt mở hé nắp thấy đầy đá viên lấp lánh bên trong (đúng quan.png!)."""
    root = NodeBuilder("Root")
    root.part("mat_cooler_teal").add_mesh(*geo_box(1.16, 0.68, 0.78, bevel=0.05), pos=(0, 0.34, 0))
    # Viền gỗ nâu 4 góc
    root.part("mat_wood_dark").add_mesh(*geo_box(1.22, 0.10, 0.84, bevel=0.02), pos=(0, 0.06, 0))
    root.part("mat_wood_dark").add_mesh(*geo_box(1.22, 0.08, 0.84, bevel=0.02), pos=(0, 0.66, 0))
    # Khóa đồng mặt trước
    root.part("mat_stove_copper").add_mesh(*geo_box(0.22, 0.14, 0.08, bevel=0.02), pos=(0, 0.56, 0.40))
    # Đá viên trắng xanh chất đầy miệng thùng
    for ix, iy, iz in ((-0.32, 0.70, 0.08), (-0.10, 0.73, -0.08), (0.14, 0.72, 0.10), (0.34, 0.70, -0.05), (0.02, 0.76, 0.02), (-0.22, 0.72, -0.14), (0.25, 0.73, -0.12)):
        root.part("mat_ice_cube").add_mesh(*geo_box(0.20, 0.16, 0.18, bevel=0.035), pos=(ix, iy, iz), rot=(ix * 1.4, iz * 2.1, 0.3))
    # Nắp thùng mở hé góc ~40 độ ra sau
    root.part("mat_cooler_lid").add_mesh(*geo_box(1.20, 0.14, 0.82, bevel=0.045), pos=(0, 0.94, -0.26), rot=(-0.68, 0, 0))
    return root


def build_lotus_vase_glb():
    """Bình gốm sứ hoa văn xanh trắng cắm hoa sen hồng & lá sen (2 góc trước quán đúng quan.png!)."""
    root = NodeBuilder("Root")
    vase_prof = [
        (0.02, 0.0), (0.22, 0.0), (0.32, 0.24), (0.35, 0.50),
        (0.26, 0.72), (0.18, 0.84), (0.24, 0.94), (0.21, 0.95), (0.15, 0.80),
    ]
    root.part("mat_ceramic_blue").add_mesh(*geo_lathe(vase_prof, segs=20))
    # 3 lá sen xòe rộng + 2 búp sen hồng vươn cao
    leaf_pts = [(math.cos(lerp(0.18, math.tau - 0.18, i / 14)) * 0.34, math.sin(lerp(0.18, math.tau - 0.18, i / 14)) * 0.34) for i in range(15)] + [(0, 0)]
    for lx, ly, lz, rx, ry in ((-0.28, 1.28, 0.12, 0.35, 0.4), (0.26, 1.34, 0.08, 0.30, -0.5), (0.02, 1.22, -0.24, -0.35, 2.8)):
        root.part("mat_stem_green").add_mesh(*geo_tube_curve([(0, 0.86, 0), (lx * 0.5, (0.86 + ly) * 0.5, lz * 0.5), (lx, ly, lz)], [0.028, 0.024, 0.02], 6))
        root.part("mat_leaf_lotus").add_mesh(*geo_extruded_blade(leaf_pts, 0.025, -0.02), pos=(lx, ly, lz), rot=(rx, ry, 0))
    # Bông sen hồng đỉnh bình
    root.part("mat_stem_green").add_mesh(*geo_tube_curve([(0, 0.86, 0), (0.04, 1.62, 0.04)], [0.03, 0.022], 6))
    petal = [(0, 0), (0.07, 0.14), (0.05, 0.30), (0, 0.38), (-0.05, 0.30), (-0.07, 0.14)]
    for i in range(7):
        a = (i / 7.0) * math.tau
        root.part("mat_petal_pink").add_mesh(*geo_extruded_blade(petal, 0.02, 0.04), pos=(0.04, 1.56, 0.04), rot=(0.82, a, 0))
    return root


def build_flower_pot_glb():
    """Chậu gốm đất nung trồng cây lá xanh & hoa hồng góc sau quán (đúng quan.png!)."""
    root = NodeBuilder("Root")
    pot_prof = [(0.02, 0.0), (0.26, 0.0), (0.36, 0.42), (0.38, 0.72), (0.33, 0.88), (0.38, 0.94), (0.32, 0.94), (0.28, 0.80)]
    root.part("mat_stove_clay").add_mesh(*geo_lathe(pot_prof, segs=18))
    frond = [(0, 0), (0.14, 0.22), (0.11, 0.58), (0, 0.76), (-0.11, 0.58), (-0.14, 0.22)]
    for i in range(7):
        a = (i / 7.0) * math.tau
        root.part("mat_leaf_lotus").add_mesh(*geo_extruded_blade(frond, 0.025, 0.08), pos=(0, 0.94, 0), rot=(0.45, a, 0))
    for i in range(5):
        a = (i / 5.0) * math.tau + 0.3
        root.part("mat_petal_pink").add_mesh(*geo_sphere(0.11, 0.09, 0.11, 8, 6), pos=(math.cos(a) * 0.24, 1.06 + (i % 2) * 0.10, math.sin(a) * 0.24))
    return root


def build_dish_glb(dish_id):
    """7 Món ăn miền Tây điêu khắc chi tiết — dùng chung cho cảnh 3D và 3D Thumbnail Baker."""
    root = NodeBuilder("Root")
    if dish_id == "ca_loc_nuong_trui":
        # Mẹt tre + lá chuối xanh + con cá lóc nướng điêu khắc thật + chén muối ớt + rau thơm
        root.part("mat_straw").add_mesh(*geo_lathe([(0.02, 0.0), (0.44, 0.0), (0.48, 0.05), (0.44, 0.055), (0.40, 0.025), (0.02, 0.025)], segs=20))
        leaf = [(math.cos(i / 14 * math.tau) * 0.40, math.sin(i / 14 * math.tau) * 0.36) for i in range(14)]
        root.part("mat_banana_leaf").add_mesh(*geo_extruded_blade(leaf, 0.018, 0.01), pos=(0, 0.045, 0))
        # Cá nướng điêu khắc cong tự nhiên (không phải hình cầu!)
        fish_rings = []
        for j in range(11):
            t = j / 10.0
            fx = lerp(0.32, -0.34, t)
            bell = math.sin(t * math.pi) ** 0.75
            rx, ry = 0.03 + 0.12 * bell, 0.03 + 0.10 * bell
            fish_rings.append([(fx, 0.12 + math.sin(i / 10 * math.tau) * ry, math.cos(i / 10 * math.tau) * rx) for i in range(10)])
        root.part("mat_grilled_fish").add_mesh(*geo_loft(fish_rings, True, True, True))
        root.part("mat_grilled_fish").add_mesh(*geo_extruded_blade([(0, 0.03), (-0.16, 0.12), (-0.14, -0.12), (0, -0.03)], 0.02), pos=(-0.32, 0.12, 0), rot=(math.pi / 2, 0, 0))
        # Chén muối ớt đỏ & cụm rau thơm
        root.part("mat_ceramic_white").add_mesh(*geo_lathe([(0.02, 0.04), (0.09, 0.05), (0.11, 0.12), (0.09, 0.12), (0.07, 0.06)], segs=12), pos=(0.22, 0, 0.22))
        root.part("mat_chili_red").add_mesh(*geo_sphere(0.075, 0.03, 0.075, 8, 6), pos=(0.22, 0.105, 0.22))
        for rx, rz in ((-0.12, -0.22), (0.08, -0.24), (0.24, -0.16)):
            root.part("mat_herb_green").add_mesh(*geo_sphere(0.065, 0.045, 0.06, 7, 5), pos=(rx, 0.085, rz))

    elif dish_id == "goi_bong_sung":
        # Đĩa sứ trắng + núi gỏi bông súng hồng trắng + 5 con tôm cong đỏ cam + rau thơm
        root.part("mat_ceramic_white").add_mesh(*geo_lathe([(0.02, 0.0), (0.34, 0.01), (0.46, 0.09), (0.42, 0.095), (0.30, 0.035), (0.02, 0.03)], segs=22))
        root.part("mat_goi_pink").add_mesh(*geo_lathe([(0.34, 0.04), (0.31, 0.12), (0.22, 0.21), (0.10, 0.27), (0.01, 0.28)], segs=16))
        for i in range(5):
            a = (i / 5.0) * math.tau
            shrimp_pts = [
                (math.cos(a) * 0.12, 0.22, math.sin(a) * 0.12),
                (math.cos(a + 0.35) * 0.21, 0.19, math.sin(a + 0.35) * 0.21),
                (math.cos(a + 0.70) * 0.18, 0.14, math.sin(a + 0.70) * 0.18),
            ]
            root.part("mat_shrimp").add_mesh(*geo_tube_curve(shrimp_pts, [0.048, 0.042, 0.024], 7))
            root.part("mat_petal_pink").add_mesh(*geo_sphere(0.045, 0.035, 0.045, 7, 5), pos=(math.cos(a + 0.2) * 0.24, 0.12, math.sin(a + 0.2) * 0.24))
        root.part("mat_herb_green").add_mesh(*geo_sphere(0.085, 0.05, 0.085, 8, 6), pos=(0, 0.29, 0))

    elif dish_id == "lau_ca_linh_dien_dien":
        # Nồi lẩu inox có quai + nước dùng vàng cam + hoa điên điển vàng rực + cá linh bạc
        root.part("mat_pot_steel").add_mesh(*geo_lathe([(0.02, 0.0), (0.35, 0.01), (0.43, 0.16), (0.45, 0.27), (0.41, 0.27), (0.38, 0.06), (0.02, 0.05)], segs=22))
        for side in (-1, 1):
            root.part("mat_metal_dark").add_mesh(*geo_tube_curve([(side * 0.42, 0.20, -0.08), (side * 0.51, 0.22, 0), (side * 0.42, 0.20, 0.08)], [0.024, 0.026, 0.024], 6))
        root.part("mat_broth_gold").add_mesh(*geo_lathe([(0.01, 0.23), (0.39, 0.23), (0.39, 0.21), (0.01, 0.21)], segs=20))
        for i in range(7):
            a = (i / 7.0) * math.tau
            root.part("mat_dien_dien").add_mesh(*geo_sphere(0.065, 0.05, 0.06, 7, 5), pos=(math.cos(a) * 0.22, 0.255, math.sin(a) * 0.22))
        root.part("mat_ca_linh").add_mesh(*geo_sphere(0.15, 0.055, 0.075, 10, 6), pos=(0.02, 0.255, -0.02), rot=(0, 0.4, 0))
        root.part("mat_herb_green").add_mesh(*geo_sphere(0.09, 0.045, 0.08, 7, 5), pos=(-0.10, 0.26, 0.12))

    elif dish_id == "canh_chua_ca_loc":
        # Tô sứ sâu lòng + nước canh chua đỏ cam + khứa cá trắng + cà chua đỏ + đậu bắp xanh
        root.part("mat_ceramic_white").add_mesh(*geo_lathe([(0.02, 0.0), (0.24, 0.01), (0.36, 0.12), (0.44, 0.26), (0.40, 0.26), (0.32, 0.09), (0.02, 0.04)], segs=22))
        root.part("mat_broth_sour").add_mesh(*geo_lathe([(0.01, 0.22), (0.38, 0.22), (0.38, 0.20), (0.01, 0.20)], segs=20))
        root.part("mat_fish_meat").add_mesh(*geo_lathe([(0.02, 0.21), (0.14, 0.21), (0.14, 0.27), (0.02, 0.27)], segs=12), pos=(0, 0, 0))
        root.part("mat_chili_red").add_mesh(*geo_sphere(0.08, 0.045, 0.07, 8, 6), pos=(0.18, 0.24, 0.10))
        root.part("mat_herb_green").add_mesh(*geo_tube_curve([(-0.22, 0.24, 0.04), (-0.08, 0.25, 0.18)], [0.036, 0.032], 6))
        root.part("mat_dien_dien").add_mesh(*geo_sphere(0.065, 0.045, 0.065, 7, 5), pos=(-0.12, 0.25, -0.16))

    elif dish_id == "ca_keo_nuong":
        # Đĩa gỗ lá chuối + 3 con cá kèo xiên que nướng vàng bóng
        root.part("mat_wood_mid").add_mesh(*geo_lathe([(0.02, 0.0), (0.38, 0.01), (0.45, 0.06), (0.40, 0.065), (0.02, 0.03)], segs=20))
        leaf = [(math.cos(i / 14 * math.tau) * 0.38, math.sin(i / 14 * math.tau) * 0.34) for i in range(14)]
        root.part("mat_banana_leaf").add_mesh(*geo_extruded_blade(leaf, 0.016, 0.01), pos=(0, 0.045, 0))
        for i in (-1, 0, 1):
            z = i * 0.14
            root.part("mat_grilled_keo").add_mesh(*geo_tube_curve([(-0.26, 0.10, z), (0.0, 0.115, z), (0.24, 0.10, z)], [0.026, 0.052, 0.042], 8))
            root.part("mat_straw").add_mesh(*geo_tube_curve([(-0.34, 0.10, z), (0.34, 0.10, z)], [0.010, 0.010], 5))

    elif dish_id == "lau_mam":
        # Nồi đất nâu đậm đầy ắp topping lẩu mắm đặc sản
        root.part("mat_pot_clay").add_mesh(*geo_lathe([(0.02, 0.0), (0.36, 0.01), (0.46, 0.15), (0.47, 0.29), (0.42, 0.29), (0.38, 0.07), (0.02, 0.05)], segs=22))
        root.part("mat_broth_mam").add_mesh(*geo_lathe([(0.01, 0.25), (0.41, 0.25), (0.41, 0.23), (0.01, 0.23)], segs=20))
        root.part("mat_dien_dien").add_mesh(*geo_sphere(0.085, 0.055, 0.08, 8, 6), pos=(-0.18, 0.28, 0.10))
        root.part("mat_keo_neo").add_mesh(*geo_sphere(0.09, 0.055, 0.085, 8, 6), pos=(0.18, 0.28, -0.10))
        root.part("mat_grilled_keo").add_mesh(*geo_sphere(0.12, 0.055, 0.07, 8, 6), pos=(0.04, 0.28, 0.16))
        root.part("mat_shrimp").add_mesh(*geo_sphere(0.095, 0.055, 0.075, 8, 6), pos=(-0.14, 0.28, -0.14))
        root.part("mat_chili_red").add_mesh(*geo_tube_curve([(0.16, 0.27, 0.12), (0.28, 0.29, 0.20)], [0.026, 0.010], 6))
    else:
        # Tô cháo trắng hành lá
        root.part("mat_ceramic_white").add_mesh(*geo_lathe([(0.02, 0.0), (0.22, 0.01), (0.34, 0.12), (0.38, 0.23), (0.34, 0.23), (0.28, 0.08), (0.02, 0.04)], segs=20))
        root.part("mat_porridge").add_mesh(*geo_lathe([(0.01, 0.20), (0.32, 0.20), (0.32, 0.18), (0.01, 0.18)], segs=18))
        for i in range(6):
            a = i * 1.05
            root.part("mat_herb_green").add_mesh(*geo_box(0.055, 0.018, 0.032), pos=(math.cos(a) * 0.13, 0.21, math.sin(a) * 0.13), rot=(0, a, 0))
    return root


# ==============================================================================
# 7. SINH TOÀN BỘ 28 FILE .GLB & CẬP NHẬT MANIFEST.JSON
# ==============================================================================

def build_palm_tree_glb():
    """Cây dừa miền Tây phong cách Petit Planet: thân cong ấm có ngấn + 12 tàu dừa mập dày xếp 2 tầng + chùm dừa."""
    root = NodeBuilder("Root")
    trunk_pts = [(0.0, 0.0, 0.0), (0.14, 1.3, 0.04), (0.42, 2.7, 0.07), (0.78, 4.1, 0.05), (1.08, 5.4, 0.0)]
    root.part("mat_wood_plank").add_mesh(*geo_tube_curve(trunk_pts, [0.30, 0.25, 0.21, 0.18, 0.15], 12))
    # Các vòng ngấn thân dừa tạo vẻ thủ công rõ nét
    for i in range(1, 7):
        t = i / 7.0
        px = lerp(0.0, 1.05, t ** 1.15)
        py = lerp(0.3, 5.1, t)
        r = lerp(0.28, 0.17, t)
        ring = [(px + math.cos(k / 10 * math.tau) * r, py, math.sin(k / 10 * math.tau) * r) for k in range(11)]
        root.part("mat_wood_mid").add_mesh(*geo_tube_curve(ring, [0.038] * 11, 6, False, False))

    # Chùm 6 trái dừa xanh bóng ở ngọn
    for i in range(6):
        a = (i / 6.0) * math.tau
        root.part("mat_stem_green").add_mesh(*geo_sphere(0.20, 0.23, 0.20, 10, 8), pos=(1.08 + math.cos(a) * 0.25, 5.15, math.sin(a) * 0.25))

    # 12 tàu dừa mập dày xếp 2 tầng (tầng trên vươn cong tươi sáng, tầng dưới rủ mềm đầy đặn)
    for layer, count, length, lift, droop, mat_name in (
        (0, 7, 3.3, 1.15, 1.65, "mat_leaf_lotus"),
        (1, 5, 2.5, 1.45, 0.95, "mat_keo_neo"),
    ):
        for i in range(count):
            a = (i / count) * math.tau + layer * 0.45
            ca, sa = math.cos(a), math.sin(a)
            rings = []
            for j in range(10):
                t = j / 9.0
                dist = t * length
                arch = math.sin(t * math.pi * 0.72) * lift - (t ** 2.1) * droop
                width = 0.10 + math.sin(t * math.pi) * 0.62
                thick = 0.08 + math.sin(t * math.pi) * 0.08
                drop = width * 0.34
                cx, cy, cz = 1.08 + ca * dist, 5.45 + layer * 0.16 + arch, sa * dist
                sx, sz = -sa * width, ca * width
                rings.append([
                    (cx - sx, cy - drop, cz - sz),
                    (cx, cy + thick, cz),
                    (cx + sx, cy - drop, cz + sz),
                    (cx, cy - thick * 0.6, cz),
                ])
            root.part(mat_name).add_mesh(*geo_loft(rings, True, True, True))
    return root


def build_river_hut_glb(style="thatch"):
    """Ngôi nhà chòi ven sông thủ công kiểu Petit Planet: sàn lan can, vách mành tre, cửa sổ phát sáng, mái dày, đèn lồng & chum nước."""
    root = NodeBuilder("Root")
    roof_mat = {"thatch": "mat_roof_thatch", "striped": "mat_roof_stripe", "coral": "mat_roof_coral"}[style]

    # Sàn gỗ trên 6 cọc cắm xuống mép nước
    root.part("mat_wood_plank").add_mesh(*geo_box(5.4, 0.28, 3.8, bevel=0.05), pos=(0, 1.0, 0))
    for px in (-2.4, 0.0, 2.4):
        for pz in (-1.6, 1.6):
            root.part("mat_wood_dark").add_mesh(*geo_lathe([(0.14, -1.6), (0.13, 1.0), (0.02, 1.04)], segs=10), pos=(px, 0, pz))

    # Vách phòng ấm cúng bằng mành tre (lùi về nửa sau sàn, chừa hiên trước rộng!)
    root.part("mat_bamboo_wall").add_mesh(*geo_box(4.6, 2.2, 2.3, bevel=0.06), pos=(0, 2.2, -0.55))
    # Khung cửa ra vào & 2 cửa sổ gỗ phát sáng vàng mật ong
    root.part("mat_wood_dark").add_mesh(*geo_box(1.15, 1.75, 0.14, bevel=0.03), pos=(-0.95, 1.98, 0.62))
    root.part("mat_window_glow").add_mesh(*geo_box(0.86, 1.48, 0.16, bevel=0.02), pos=(-0.95, 2.02, 0.64))
    root.part("mat_wood_dark").add_mesh(*geo_box(1.25, 1.05, 0.14, bevel=0.03), pos=(1.05, 2.25, 0.62))
    root.part("mat_window_glow").add_mesh(*geo_box(0.98, 0.78, 0.16, bevel=0.02), pos=(1.05, 2.25, 0.64))
    # Thanh chữ thập chia ô cửa sổ
    root.part("mat_wood_dark").add_mesh(*geo_box(1.0, 0.07, 0.19), pos=(1.05, 2.25, 0.65))
    root.part("mat_wood_dark").add_mesh(*geo_box(0.07, 0.80, 0.19), pos=(1.05, 2.25, 0.65))

    # 2 cột hiên trước & lan can gỗ ấm áp
    for px in (-2.45, 2.45):
        root.part("mat_wood_mid").add_mesh(*geo_lathe([(0.12, 1.1), (0.11, 3.35), (0.02, 3.38)], segs=10), pos=(px, 0, 1.55))
    root.part("mat_wood_mid").add_mesh(*geo_box(1.8, 0.12, 0.12, bevel=0.02), pos=(-1.55, 1.72, 1.55))
    root.part("mat_wood_mid").add_mesh(*geo_box(1.8, 0.12, 0.12, bevel=0.02), pos=(1.55, 1.72, 1.55))
    for rx in (-2.0, -1.4, -0.8, 0.8, 1.4, 2.0):
        root.part("mat_wood_plank").add_mesh(*geo_box(0.09, 0.58, 0.09), pos=(rx, 1.42, 1.55))

    # Mái dốc dày dặn UV phẳng đều (sọc bạt & lớp mái lá thẳng tắp, có gờ bo tròn 2 mép mái!)
    root.part(roof_mat).add_mesh(*geo_box(6.2, 0.32, 2.95, bevel=0.0), pos=(0, 3.92, 0.85), rot=(0.42, 0, 0))
    root.part(roof_mat).add_mesh(*geo_box(6.2, 0.32, 2.95, bevel=0.0), pos=(0, 3.92, -1.15), rot=(-0.42, 0, 0))
    root.part("mat_wood_mid").add_mesh(*geo_box(6.28, 0.14, 0.16, bevel=0.0), pos=(0, 3.28, 2.22))
    root.part("mat_wood_dark").add_mesh(*geo_lathe([(0.02, -3.15), (0.20, -3.1), (0.20, 3.1), (0.02, 3.15)], segs=10), pos=(0, 4.55, -0.15), rot=(0, 0, math.pi / 2))

    # Đèn lồng ấm treo góc hiên & chum nước đất nung
    root.part("mat_lantern_glow").add_mesh(*geo_sphere(0.24, 0.28, 0.24, 12, 8), pos=(-2.15, 2.85, 1.55))
    root.part("mat_pot_clay").add_mesh(*geo_lathe([(0.02, 0.0), (0.24, 0.02), (0.36, 0.32), (0.32, 0.62), (0.22, 0.72), (0.27, 0.78), (0.02, 0.76)], segs=14), pos=(2.05, 1.14, 1.05))
    return root


def build_cloud_puff_glb():
    """Đám mây 3D kẹo bông mềm mịn kiểu Petit Planet."""
    root = NodeBuilder("Root")
    puffs = [
        (0.0, 0.45, 0.0, 1.45, 1.05, 1.15),
        (-1.25, 0.20, 0.10, 1.12, 0.82, 0.95),
        (1.30, 0.24, -0.05, 1.18, 0.86, 0.98),
        (-0.58, 0.78, -0.12, 0.95, 0.78, 0.85),
        (0.65, 0.72, 0.14, 0.92, 0.74, 0.82),
        (-2.05, 0.04, 0.0, 0.75, 0.56, 0.68),
        (2.12, 0.06, 0.05, 0.78, 0.58, 0.70),
    ]
    for x, y, z, rx, ry, rz in puffs:
        root.part("mat_cloud_white").add_mesh(*geo_sphere(rx, ry, rz, 14, 10), pos=(x, y, z))
    return root


def build_shore_bush_glb():
    """Bụi cây cỏ hoa mập mạp nhiều tầng sắc xanh kiểu Petit Planet / Animal Crossing."""
    root = NodeBuilder("Root")
    root.part("mat_leaf_lotus").add_mesh(*geo_sphere(0.88, 0.62, 0.78, 14, 10), pos=(0, 0.42, 0))
    root.part("mat_keo_neo").add_mesh(*geo_sphere(0.65, 0.50, 0.60, 12, 8), pos=(-0.52, 0.54, 0.22))
    root.part("mat_keo_neo").add_mesh(*geo_sphere(0.62, 0.48, 0.58, 12, 8), pos=(0.56, 0.50, 0.18))
    root.part("mat_leaf_lotus").add_mesh(*geo_sphere(0.54, 0.44, 0.52, 12, 8), pos=(0.08, 0.78, -0.08))
    # Điểm 6 bông hoa pastel vàng - hồng - trắng
    flowers = [(-0.45, 0.88, 0.42, "mat_dien_dien"), (0.48, 0.82, 0.36, "mat_petal_pink"), (0.05, 1.12, 0.24, "mat_keo_flower"), (-0.18, 0.72, 0.62, "mat_petal_inner"), (0.28, 0.68, 0.58, "mat_dien_dien")]
    for fx, fy, fz, fm in flowers:
        root.part(fm).add_mesh(*geo_sphere(0.14, 0.11, 0.14, 8, 6), pos=(fx, fy, fz))
    return root


ASSETS = {
    # Nhân vật (khớp đúng tạo hình gốc)
    "ut_vy_quan":           (build_ut_vy_quan_glb, 1.50),
    "ut_vy_river":          (build_ut_vy_river_glb, 1.50),
    "ba_tu":                (build_ba_tu_glb, 1.46),
    "guest_man":            (lambda: build_guest_glb("guest_man"), 1.48),
    "guest_woman":          (lambda: build_guest_glb("guest_woman"), 1.46),
    "guest_elder":          (lambda: build_guest_glb("guest_elder"), 1.44),
    # Sinh vật sông
    "ca_linh":              (lambda: build_fish_glb("ca_linh"), None),
    "ca_loc":               (lambda: build_fish_glb("ca_loc"), None),
    "ca_keo":               (lambda: build_fish_glb("ca_keo"), None),
    "ca_sau":               (build_ca_sau_glb, None),
    # Thực vật & đạo cụ sông (Petit Planet plush style)
    "bong_dien_dien":       (lambda: build_plant_glb("bong_dien_dien"), None),
    "bong_sung":            (lambda: build_plant_glb("bong_sung"), None),
    "keo_neo":              (lambda: build_plant_glb("keo_neo"), None),
    "palm_tree":            (build_palm_tree_glb, None),
    "river_hut_thatch":     (lambda: build_river_hut_glb("thatch"), None),
    "river_hut_striped":    (lambda: build_river_hut_glb("striped"), None),
    "river_hut_coral":      (lambda: build_river_hut_glb("coral"), None),
    "cloud_puff":           (build_cloud_puff_glb, None),
    "shore_bush":           (build_shore_bush_glb, None),
    "dock":                 (build_dock_glb, None),
    "boat":                 (build_boat_glb, None),
    "boat_delivery":        (build_boat_glb, None),
    # Nội thất quán
    "stove_basic":          (lambda: build_stove_glb(False), None),
    "stove_upgraded":       (lambda: build_stove_glb(True), None),
    "counter":              (build_counter_glb, None),
    "table":                (build_table_glb, None),
    "cooler_box":           (build_cooler_box_glb, None),
    "lotus_vase":           (build_lotus_vase_glb, None),
    "flower_pot":           (build_flower_pot_glb, None),
    # 7 Món ăn đặc sản
    "ca_loc_nuong_trui":    (lambda: build_dish_glb("ca_loc_nuong_trui"), None),
    "goi_bong_sung":        (lambda: build_dish_glb("goi_bong_sung"), None),
    "lau_ca_linh_dien_dien":(lambda: build_dish_glb("lau_ca_linh_dien_dien"), None),
    "canh_chua_ca_loc":     (lambda: build_dish_glb("canh_chua_ca_loc"), None),
    "ca_keo_nuong":         (lambda: build_dish_glb("ca_keo_nuong"), None),
    "lau_mam":              (lambda: build_dish_glb("lau_mam"), None),
    "chao_trang":           (lambda: build_dish_glb("chao_trang"), None),
}


def main():
    # A hand-authored character or prop can replace a generated mesh. Preserve
    # its binding (including aliases) when rebuilding the market scenery.
    target = OUT_DIR / "manifest.json"
    prior = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    manifest_models = {key: spec for key, spec in prior.get("models", {}).items() if spec.get("external")}
    generated = 0
    total_bytes = 0
    for asset_id, (builder, target_h) in ASSETS.items():
        if asset_id in manifest_models:
            continue
        generated += 1
        node = builder()
        filename = f"{asset_id}.glb"
        out_path = OUT_DIR / filename
        export_glb(node, out_path)
        size = out_path.stat().st_size
        total_bytes += size
        entry = {"file": filename, "preservePivot": True}
        if target_h is not None:
            entry["targetHeight"] = target_h
        manifest_models[asset_id] = entry
        print(f"  [GLB] {filename:30s} {size:7d} bytes")

    manifest = {
        "version": 2,
        "notes": prior.get("notes", "Mô hình dựng bằng tools/generate_3d_assets.py."),
        "models": manifest_models,
    }
    target.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Generated {generated} GLB models ({total_bytes / 1024:.1f} KB total).")


if __name__ == "__main__":
    main()
