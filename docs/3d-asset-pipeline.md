# Quy trình Nâng Cấp Model 3D Chuẩn Game Thương Mại (Hướng 1 — Petit Planet Pipeline)

Engine 3D của **Quán Ăn Chợ Nổi** (`chonoi/web/render3d/`) đã sẵn sàng nạp trực tiếp các file `.glb` chất lượng cao xuất từ **Tripo3D**, **Meshy**, **Hunyuan3D**, **Rodin**, **Blender** hoặc **Mixamo**:

- **Tự giữ nguyên texture PBR của họa sĩ** (Albedo, Normal, Roughness, AO) — không bao giờ ghi đè bằng texture thủ tục.
- **Tự nhận diện `SkinnedMesh` + phát `AnimationMixer`** (`idle`, `walk`, `swim`, `sit`, `eat`, `chase` tự động khớp theo tên clip).
- **Tự áp dụng ánh sáng IBL môi trường + Toon-SSS + ánh xà cừ vảy cá + Soft Bloom** để hòa màu 100% với cảnh sông & quán nổi.

---

## Bước 1: Tạo file `.glb` trong 1 phút (Tripo3D / Meshy / Hunyuan3D)

Các công cụ AI 3D Mesh Generator (đều có gói miễn phí):
- **Tripo3D** (`tripo3d.ai`) — rất mạnh về nhân vật chibi kiểu *Petit Planet* / *Animal Crossing*, có luôn **Auto-Rig & Animation** (Idle / Walk / Swim).
- **Hunyuan3D 2.0** (`3d.hunyuan.tencent.com`) — miễn phí, chất lượng mesh + texture vẽ tay rất sắc nét.
- **Meshy** (`meshy.ai`) — hỗ trợ Stylize + Auto-Rig + xuất `.glb` 10k–15k tam giác.

> **Cấu hình xuất khuyên dùng**: Format **GLB**, Polycount **8.000 – 18.000 triangles**, Texture **1024px**, PBR **ON**. Nếu dùng Tripo/Meshy Auto-Rig cho nhân vật người, chọn xuất kèm clip `Idle` + `Walk`.

### Ảnh Concept 3D dựng sẵn (Upload thẳng vào Image-to-3D)
- **Dì Sáu (`guest_woman`)**: [di_sau_concept.jpg](concepts3d/di_sau_concept.jpg)
- **Cá Lóc (`ca_loc`)**: [ca_loc_concept.jpg](concepts3d/ca_loc_concept.jpg)
- **Cá Sấu (`ca_sau`)**: [ca_sau_concept.jpg](concepts3d/ca_sau_concept.jpg)

### Prompt chuẩn (Dán trực tiếp vào Text-to-3D hoặc tạo ảnh trước rồi Image-to-3D)

- **Út Vy (`ut_vy_quan` & `ut_vy_river`)**:
  > `Cute 3D chibi Vietnamese girl, 2.5-head HoYoverse Petit Planet / Animal Crossing style, symmetrical A-pose, dark brown hair parted in middle with low back bun, folded teal-green Vietnamese head scarf tied in back, golden-ochre ao ba ba silk shirt, teal waist apron, dark loose pants, flat brown sandals, warm hand-painted matte PBR clay texture, clean topology`
- **Bà Tư (`ba_tu`)**:
  > `Cute 3D chibi Vietnamese grandmother, 2.5-head Petit Planet / Animal Crossing style, symmetrical A-pose, kind smiling face, silver hair bun, purple-white checkered khan ran scarf wrapped neatly around head, plum-brown long-sleeve ao ba ba shirt, dark trousers, hand-painted matte PBR texture`
- **Chú Bảy (`guest_man`)**:
  > `Cute 3D chibi Mekong Vietnamese uncle, 2.5-head Petit Planet style, symmetrical A-pose, friendly warm smile, slate-blue rolled-sleeve shirt, traditional woven conical non la straw hat hanging on upper back, dark pants, hand-painted PBR texture`
- **Cá Linh (`ca_linh`)**:
  > `Cute stylized 3D Mekong silver carp fish, Petit Planet / Animal Crossing art style, horizontal facing right, glossy eyes, pearlescent silver-aqua scales, delicate pale-blue translucent fins and forked tail, hand-painted PBR texture`
- **Cá Kèo (`ca_keo`)**:
  > `Cute stylized 3D elongated Mekong goby fish, Petit Planet art style, horizontal facing right, big amber eyes, warm golden-bronze speckled slender body, delicate translucent dorsal and fan tail fins, hand-painted PBR texture`

---

## Bước 2: Thả model vào game chỉ bằng 1 lệnh

Sau khi tải file `.glb` về máy, chạy:

```bash
python tools/import_glb.py "C:\Users\ASUS\Downloads\ut_vy.glb" ut_vy_quan
python tools/import_glb.py "C:\Users\ASUS\Downloads\ut_vy.glb" ut_vy_river
python tools/import_glb.py "C:\Users\ASUS\Downloads\ba_tu.glb" ba_tu
python tools/import_glb.py "C:\Users\ASUS\Downloads\ca_loc.glb" ca_loc --rot-deg 90
```

- Lệnh tự kiểm tra định dạng glTF 2.0, số tam giác, texture, khung xương & danh sách animation, tự sao chép vào `chonoi/web/assets3d/` và cập nhật `manifest.json`.
- Nếu nhân vật/cá quay ngang hoặc quay lưng trong game, chỉ cần chạy lại với `--rot-deg 90`, `--rot-deg -90` hoặc `--rot-deg 180`.
- Xem toàn bộ `asset_id` có thể thay thế: `python tools/import_glb.py --list`.

---

## Bước 3: Mở game & xem kết quả ngay

Chạy `python -m chonoi.live --mode day` và bấm `Ctrl + Shift + R` trên trình duyệt. Toàn bộ luật chơi, lưu checkpoint, HUD, ánh sáng IBL và shader nước tự động đồng bộ với model mới.
