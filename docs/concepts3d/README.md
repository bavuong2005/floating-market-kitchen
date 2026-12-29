# Kho Ảnh Tham Chiếu & Concept Chuyển Đổi Sang Model 3D (`.glb`)

Thư mục này tổng hợp đầy đủ **ảnh concept 3D sẵn sàng upload (Image-to-3D)** và **ảnh tham chiếu gốc của game** để tạo bộ model `.glb` chuẩn phong cách **Petit Planet / Animal Crossing** rồi nhập vào game bằng `python tools/import_glb.py`.

---

## 1. Ảnh sẵn sàng đưa thẳng vào Tripo3D / Hunyuan3D / Meshy (9 ảnh đã tạo xong!)

| Ưu tiên | Asset ID | Nhân vật / Sinh vật | Ảnh concept 3D sạch (nền phẳng) | Ảnh tham chiếu gốc | Lệnh nhập vào game |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P0** | `ut_vy_quan` / `ut_vy_river` | **Út Vy** (khăn xanh ngọc, áo bà ba vàng nghệ, tạp dề xanh) | [ut_vy_concept.jpg](ut_vy_concept.jpg) | [ref_characters_ending.png](references/ref_characters_ending.png) | `python tools/import_glb.py <file.glb> ut_vy_quan` |
| **P0** | `ba_tu` | **Bà Tư** (tóc bạc, khăn rằn ca-rô tím trắng, áo bà ba nâu mận) | [ba_tu_concept.jpg](ba_tu_concept.jpg) | [ref_characters_ending.png](references/ref_characters_ending.png) | `python tools/import_glb.py <file.glb> ba_tu` |
| **P0** | `guest_woman` | **Dì Sáu** (áo bà ba hồng san hô, hoa 5 cánh bên tai) | [di_sau_concept.jpg](di_sau_concept.jpg) | [ref_quan.png](references/ref_quan.png) | `python tools/import_glb.py <file.glb> guest_woman` |
| **P0** | `guest_man` | **Chú Bảy** (áo bà ba xanh đá xắn tay, nón lá đeo sau lưng) | [chu_bay_concept.jpg](chu_bay_concept.jpg) | [ref_guests_cooler.png](references/ref_guests_cooler.png), [ref_quan.png](references/ref_quan.png) | `python tools/import_glb.py <file.glb> guest_man` |
| **P0** | `guest_elder` | **Khách lớn tuổi phụ** (tóc bạc búi thấp, áo bà ba xanh cốm) | [guest_elder_concept.jpg](guest_elder_concept.jpg) | [ref_guests_cooler.png](references/ref_guests_cooler.png) | `python tools/import_glb.py <file.glb> guest_elder` |
| **P0** | `ca_loc` | **Cá Lóc** (vảy xanh rêu đốm vàng, vây lưng dài) | [ca_loc_concept.jpg](ca_loc_concept.jpg) | [ref_river.png](references/ref_river.png) | `python tools/import_glb.py <file.glb> ca_loc` |
| **P0** | `ca_sau` | **Cá Sấu Năm Chèo** (vảy gai lưng xanh rêu, mắt vàng) | [ca_sau_concept.jpg](ca_sau_concept.jpg) | [ref_river.png](references/ref_river.png) | `python tools/import_glb.py <file.glb> ca_sau` |
| **Mới** | `guest_young_woman` *(thêm mới)* | **Chị Lan** (gái trẻ ~20 tuổi, tóc ngang vai kẹp nơ đào, áo bà ba tím lavender) | [chi_lan_concept.jpg](chi_lan_concept.jpg) | Đồng bộ style `ut_vy_concept.jpg` | *(thêm vào `manifest.json` + pool khách trong `quan-scene.js` khi nhập `.glb`)* |
| **Mới** | `guest_girl_mai` *(thêm mới)* | **Bé Mai** (gái trẻ ~18–20 tuổi, tóc tết 2 bím nơ xanh ngọc, áo cổ tròn cam mơ) | [be_mai_concept.jpg](be_mai_concept.jpg) | Đồng bộ style `ut_vy_concept.jpg` | *(thêm vào `manifest.json` + pool khách trong `quan-scene.js` khi nhập `.glb`)* |

---

## 2. Danh sách còn lại cần tạo (dùng ảnh tham chiếu gốc + Prompt chuẩn)

### Nhóm P1 — Cá & Thực vật sông

| Asset ID | Đối tượng | Ảnh tham chiếu gốc | Prompt chuẩn |
| :--- | :--- | :--- | :--- |
| `ca_linh` | **Cá Linh** | [ref_river.png](references/ref_river.png) | `Cute stylized 3D Mekong silver carp fish, Petit Planet / Animal Crossing style, horizontal facing right, glossy eyes, pearlescent silver-aqua scales, delicate pale-blue translucent fins and forked tail, hand-painted PBR` |
| `ca_keo` | **Cá Kèo** | [ref_river.png](references/ref_river.png) | `Cute stylized 3D elongated Mekong goby fish, Petit Planet style, horizontal facing right, amber eyes, warm golden-bronze speckled slender body, translucent dorsal and fan tail fins, hand-painted PBR` |
| `bong_dien_dien` | **Bụi Bông Điên Điển** | [ref_river.png](references/ref_river.png) | `Cute stylized 3D tropical yellow sesbania flower shrub floating on small cluster of lily pads, Petit Planet / Animal Crossing style, drooping golden-yellow blossom clusters, plush rounded green foliage, hand-painted PBR` |
| `bong_sung` | **Bông Súng Hồng** | [ref_river.png](references/ref_river.png) | `Cute stylized 3D pink water lily blooming on two notched green lily pads, Petit Planet style, layered pastel coral-pink petals, golden stamen center, hand-painted PBR` |

### Nhóm P2 — Đạo cụ & 7 Món Ăn Đặc Sản (tùy chọn nâng cấp thêm)
- **Đạo cụ nhà nổi**: `stove_basic`, `stove_upgraded` (bếp lò ông Táo đất nung), `cooler_box` (thùng đá xanh mở nắp), `lotus_vase` (bình gốm Lái Thiêu cắm sen), `flower_pot`, `boat` (ghe tam bản), `river_hut_thatch`, `river_hut_striped`, `river_hut_coral`. Tham chiếu: [ref_quan.png](references/ref_quan.png), [ref_guests_cooler.png](references/ref_guests_cooler.png).
- **7 món ăn**: `ca_loc_nuong_trui`, `goi_bong_sung`, `lau_ca_linh_dien_dien`, `canh_chua_ca_loc`, `ca_keo_nuong`, `lau_mam`, `chao_trang`.

---

## 3. Quy chuẩn xuất `.glb` để lắp vào game không lỗi
- **Định dạng**: `.glb` (glTF 2.0 binary).
- **Số tam giác**: 8.000 – 18.000 tris/nhân vật, 3.000 – 8.000 tris/cá & đạo cụ.
- **Texture**: nhúng sẵn PBR (`1024x1024`), engine tự bảo toàn texture của họa sĩ và tự hòa ánh sáng IBL + Toon-SSS.
- **Khung xương & Animation**: Nếu bật Auto-Rig (Tripo3D / Meshy / Mixamo) với clip tên chứa `idle`, `walk`, `swim`, `sit`, `eat`, engine tự động phát bằng `THREE.AnimationMixer`.
- **Nhập vào game**: xem hướng dẫn đầy đủ tại [../3d-asset-pipeline.md](../3d-asset-pipeline.md).
