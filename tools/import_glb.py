#!/usr/bin/env python3
"""
Công cụ nhập mô hình 3D thương mại (.glb từ Tripo3D / Meshy / Hunyuan3D / Rodin / Blender / Mixamo)
vào Quán Ăn Chợ Nổi 3D chỉ bằng 1 lệnh!

Cách dùng:
    python tools/import_glb.py <duong_dan_file.glb> <asset_id> [--height 1.50] [--rot-deg 0] [--y-offset 0]

Ví dụ:
    python tools/import_glb.py ~/Downloads/ut_vy_tripo.glb ut_vy_quan
    python tools/import_glb.py ~/Downloads/ca_loc_meshy.glb ca_loc --rot-deg 90
    python tools/import_glb.py --list
"""

import argparse
import json
import math
import shutil
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "chonoi" / "web" / "assets3d"
MANIFEST_PATH = ASSETS_DIR / "manifest.json"

DEFAULT_HEIGHTS = {
    "ut_vy_quan": 1.50,
    "ut_vy_river": 1.50,
    "ba_tu": 1.46,
    "guest_man": 1.48,
    "guest_woman": 1.46,
    "guest_elder": 1.44,
    "ca_linh": 0.45,
    "ca_loc": 0.55,
    "ca_keo": 0.38,
    "ca_sau": 0.72,
    "palm_tree": 5.8,
    "river_hut_thatch": 4.6,
    "river_hut_striped": 4.6,
    "river_hut_coral": 4.6,
}


def inspect_glb(path: Path) -> dict:
    raw = path.read_bytes()
    if len(raw) < 20 or raw[:4] != b"glTF":
        raise ValueError(f"Tệp không phải định dạng glTF Binary (.glb) hợp lệ: {path}")
    version, total_len = struct.unpack_from("<II", raw, 4)
    if version != 2:
        raise ValueError(f"Chỉ hỗ trợ glTF 2.0, nhận phiên bản {version}")
    chunk_len, chunk_type = struct.unpack_from("<II", raw, 12)
    if chunk_type != 0x4E4F534A:  # JSON
        raise ValueError("Chunk đầu tiên của .glb không phải JSON")
    gltf = json.loads(raw[20 : 20 + chunk_len].decode("utf-8"))

    meshes = gltf.get("meshes", [])
    accessors = gltf.get("accessors", [])
    tris = 0
    for m in meshes:
        for prim in m.get("primitives", []):
            idx_acc = prim.get("indices")
            if idx_acc is not None and idx_acc < len(accessors):
                tris += accessors[idx_acc].get("count", 0) // 3
            else:
                pos_acc = prim.get("attributes", {}).get("POSITION")
                if pos_acc is not None and pos_acc < len(accessors):
                    tris += accessors[pos_acc].get("count", 0) // 3

    anims = [a.get("name", f"clip_{i}") for i, a in enumerate(gltf.get("animations", []))]
    return {
        "bytes": len(raw),
        "meshes": len(meshes),
        "triangles": tris,
        "textures": len(gltf.get("textures", [])),
        "skins": len(gltf.get("skins", [])),
        "animations": anims,
    }


def main():
    parser = argparse.ArgumentParser(description="Nhập model .glb thương mại vào chonoi/web/assets3d/")
    parser.add_argument("src", nargs="?", help="Đường dẫn tới file .glb đầu vào")
    parser.add_argument("asset_id", nargs="?", help="Mã asset cần thay (vd: ut_vy_quan, ba_tu, ca_loc, ca_sau...)")
    parser.add_argument("--height", type=float, default=None, help="Chiều cao chuẩn trong thế giới 3D (mặc định tự chọn theo asset_id)")
    parser.add_argument("--rot-deg", type=float, default=0.0, help="Góc xoay trục Y tính bằng độ (vd: 90, 180, -90 nếu model quay sai hướng)")
    parser.add_argument("--y-offset", type=float, default=0.0, help="Dịch độ cao Y bổ sung (mặc định 0)")
    parser.add_argument("--list", action="store_true", help="Liệt kê toàn bộ asset_id hiện có trong manifest.json")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    models = manifest.setdefault("models", {})

    if args.list or not args.src or not args.asset_id:
        print("Danh sách asset_id có thể thay thế bằng .glb ngoài:")
        for aid, spec in models.items():
            ext = " [EXTERNAL]" if spec.get("external") else ""
            print(f"  - {aid:25s} -> {spec.get('file')} (height={spec.get('targetHeight', 'auto')}){ext}")
        return 0

    src = Path(args.src).expanduser().resolve()
    if not src.exists():
        print(f"Lỗi: không tìm thấy tệp {src}", file=sys.stderr)
        return 2

    info = inspect_glb(src)
    dest = ASSETS_DIR / f"{args.asset_id}.glb"
    shutil.copy2(src, dest)

    height = args.height if args.height is not None else models.get(args.asset_id, {}).get("targetHeight", DEFAULT_HEIGHTS.get(args.asset_id, 1.45))
    entry = {
        "file": dest.name,
        "external": True,
        "preservePivot": False,
        "targetHeight": round(float(height), 3),
    }
    if abs(args.rot_deg) > 1e-4:
        entry["rotationY"] = round(math.radians(args.rot_deg), 5)
    if abs(args.y_offset) > 1e-4:
        entry["yOffset"] = round(float(args.y_offset), 3)
    models[args.asset_id] = entry
    manifest["version"] = 3
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(f"Đã nhập thành công [{args.asset_id}] -> {dest}")
    print(f"  Kích thước : {info['bytes'] / 1024:.1f} KB | Tam giác: {info['triangles']:,} | Textures: {info['textures']}")
    print(f"  Khung xương: {info['skins']} skin | Animations: {info['animations'] or ['(chưa có - dùng animation thủ tục)']}")
    if info["triangles"] > 40000:
        print("  [Lưu ý] Model > 40k tam giác — nên bật tùy chọn Retopo / Low-Poly (~10k–15k tris) trên Tripo/Meshy để giữ 60-144 FPS.")
    if info["bytes"] > 6 * 1024 * 1024:
        print("  [Lưu ý] Tệp > 6 MB — nên xuất texture 1024px WebP/JPEG để tải trang nhanh.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
