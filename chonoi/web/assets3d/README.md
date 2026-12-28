# Hướng dẫn thay mô hình 3D (.glb) cho Quán Ăn Chợ Nổi

Mặc định game tự dựng toàn bộ 30 mô hình 3D phong cách Stylized Low-Poly bằng code nên chạy ngay mà không cần thêm file.

Nếu sau này bạn muốn thay bất kỳ nhân vật, con cá, bếp, bàn hay món ăn nào bằng mô hình 3D tự làm (Blender) hoặc tạo từ công cụ AI 3D (Meshy, Tripo, v.v.):

1. Xuất mô hình dưới dạng **`.glb`** (glTF nhị phân) và chép vào thư mục `chonoi/web/assets3d/`.
2. Mở `chonoi/web/assets3d/manifest.json` và khai báo trong mục `"models"`:

```json
{
  "version": 1,
  "models": {
    "ca_loc": { "file": "ca_loc.glb", "targetHeight": 0.9, "rotationY": 0 },
    "ut_vy_quan": { "file": "ut_vy.glb", "targetHeight": 1.75, "rotationY": 0 }
  }
}
```

3. Tải lại trang trình duyệt — game tự nạp mô hình `.glb`, tự căn chỉnh chiều cao (`targetHeight`) và đặt tâm đáy chạm sàn (`y = 0`), đồng thời tự chụp lại ảnh icon 3D trên HUD cho món đó. Nếu file lỗi hoặc thiếu, game tự quay về bản dựng mặc định mà không treo.

## Danh sách `assetId` được hỗ trợ
- **Nhân vật**: `ut_vy_quan`, `ut_vy_river`, `ba_tu`, `guest_man`, `guest_woman`, `guest_elder`
- **Sinh vật sông**: `ca_linh`, `ca_loc`, `ca_keo`, `ca_sau`
- **Thực vật & Đạo cụ sông**: `bong_dien_dien`, `bong_sung`, `keo_neo`, `dock`, `boat`
- **Nội thất quán**: `stove_basic`, `stove_upgraded`, `counter`, `table`, `cooler_box`, `boat_delivery`
- **7 Món ăn**: `ca_loc_nuong_trui`, `goi_bong_sung`, `lau_ca_linh_dien_dien`, `canh_chua_ca_loc`, `ca_keo_nuong`, `lau_mam`, `chao_trang`
