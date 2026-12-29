# Mô hình 3D và chuyển động nhân vật

Game nạp mô hình GLB từ manifest.json, gồm bảy nhân vật có màu do chủ dự án cung cấp và các đạo cụ dựng bằng tools/generate_3d_assets.py. Bộ nhân vật dùng chung hình học và texture giữa các bản sao, đồng thời giữ khung xương và biểu cảm độc lập.

| Nhân vật | Tệp đóng gói trong characters/ | Asset ID |
| --- | --- | --- |
| Út Vy | ut_vy.glb | ut_vy_quan, ut_vy_river |
| Bà Tư | ba_tu.glb | ba_tu |
| Dì Sáu | di_sau.glb | guest_woman |
| Chú Bảy | chu_bay.glb | guest_man |
| Bà khách | guest_elder.glb | guest_elder |
| Lan | guest_lan.glb | guest_young_woman |
| Bé Mai | guest_mai.glb | guest_girl_mai |

Lan cùng lứa Út Vy. Mai là trẻ nhỏ, có kích thước, ghế đệm và cử chỉ riêng. Cảnh sông của Vy thêm bình oxy. Trang phục của Vy có xương tạp dề, Lan và Mai có xương tóc.

## Xem nhân vật

Chạy python3 -m chonoi.live --mode day rồi mở địa chỉ máy chủ kèm ?demo=album để xoay nhân vật và thử Đứng, Chào, Đi bộ, Mừng. ?demo=cast xem cả quán. ?demo=cast&focus=ut_vy_quan có nút Bưng món để xem Vy đưa đĩa cho Lan. Các cảnh demo dùng dữ liệu xem thử riêng.

Animation được tính trực tiếp trên xương bởi render3d/character-motion.js. Các GLB này không chứa clip animation nhúng. Chân được giải IK để tiếp xúc sàn, tay theo đĩa và muỗng, chuyển cử chỉ nội suy quaternion. Shader mặt điều khiển chớp mắt, miệng và má. Mỗi nhân vật có xương ngón tay gộp thành hai đốt và ngón cái mở.

Menu và hộp thoại dùng cùng model với cảnh chơi. Có tùy chọn giảm chuyển động, chất lượng thấp và chế độ tương phản cao. Tài nguyên được nạp từ máy, với model thủ tục dự phòng nếu GLB thiếu hoặc tải lỗi.

## Dựng lại từ model nguồn

Cần đủ bảy GLB nguồn có màu trong docs/concepts3d với tên ut_vy.glb, ba_tu.glb, di_sau.glb, chu_bay.glb, guest_elder.glb, guest_lan.glb và guest_mai.glb. Công cụ đọc GLB A-pose theo mốc riêng của bộ model này. Model nguồn mới cần đo lại mốc và kiểm tra trọng số.

~~~powershell
python -m venv dist/character-env
dist/character-env/Scripts/python.exe -m pip install -r tools/requirements-characters.txt
dist/character-env/Scripts/python.exe tools/build_characters.py
# Có thể dựng một nhân vật
dist/character-env/Scripts/python.exe tools/build_characters.py ut_vy
node tools/check_characters.mjs
node tools/check_web.cjs
~~~

Công cụ tạo vỏ kín, giảm lưới, tạo UV, chiếu màu và gắn trọng số xương. Đầu ra vào chonoi/web/assets3d/characters. Game đóng gói chỉ cần đầu ra, không cần thư viện dựng model hay các GLB nguồn lớn. Sinh lại đạo cụ bằng tools/generate_3d_assets.py vẫn giữ các mục external trong manifest.

## Thay tài nguyên khác

Khai file, targetHeight và rotationY trong mục models của manifest. preservePivot giữ gốc đã chuẩn hóa. Đối với GLB khác có animation nhúng, AssetRegistry hỗ trợ AnimationMixer, clone skeleton và giữ texture PBR. Model chưa có rig tương ứng cần thêm ánh xạ và animation phù hợp.

Các nhóm còn lại gồm ca_linh, ca_loc, ca_keo, ca_sau, thực vật sông, dock, boat, bếp, quầy, bàn, thùng lạnh, ghe giao hàng và bảy món ăn. Danh sách đầy đủ nằm trong manifest.json.
