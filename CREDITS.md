# Quán Ăn Chợ Nổi — Tác giả và ghi nhận

## Người sáng tạo và phát triển dự án

**Chủ dự án Quán Ăn Chợ Nổi**

Định hướng sáng tạo, thiết kế trải nghiệm chơi, lựa chọn phong cách hình ảnh 3D và âm thanh mộc mạc miền Tây, quyết định tính năng, chơi thử và hoàn thiện dự án.

Quán Ăn Chợ Nổi được phát triển thành dự án game cá nhân từ nền tảng một bài thực hành, với bối cảnh sông nước miền Tây và câu chuyện của Bà Tư cùng Út Vy.

## Công cụ hỗ trợ phát triển

- Nhạc nền mộc mạc miền Tây và hiệu ứng âm thanh được tổng hợp bằng Web Audio API trong mã nguồn (`chonoi/web/acoustic-audio.js`), chạy hoàn toàn offline.
- Bảy model nhân vật có màu do chủ dự án cung cấp từ quy trình tạo model 3D. Bản dùng trong game được giảm lưới, chiếu texture và gắn khung xương bằng tools/build_characters.py. Chuyển động và biểu cảm được dựng trong mã nguồn của game.
- Bản v4.1.3 tích hợp tay Vy 04 và hai học sinh từ các gói rig-008/student-008 của dự án. Hồ sơ nguồn và kiểm tra được ghi trong docs/v413-vy-rig.md và docs/v413-students.md. Atlas và GLB của các gói được giữ nguyên.
- Đạo cụ, sinh vật và mô hình dự phòng được dựng bằng mã nguồn, nạp qua chonoi/web/assets3d/manifest.json.

## Thư viện và tài nguyên bên ngoài

- **Nunito** do The Nunito Project Authors phát triển, giấy phép SIL Open Font License 1.1. Font và giấy phép được giữ ở chonoi/web/fonts, dùng ngoại tuyến cho giao diện.

- **Three.js r160.1** (cùng `GLTFLoader` và `BufferGeometryUtils`) — thư viện đồ họa WebGL 3D, giấy phép MIT. Bản giấy phép được lưu tại `chonoi/web/vendor/THREE-LICENSE.txt`. [Trang dự án](https://threejs.org/)
- **CPython 3.11** — môi trường chạy được kèm trong gói Windows. Thông tin giấy phép đi kèm trong thư mục `runtime`.

## Lời cảm ơn

Cảm ơn những người đã chơi thử, góp ý và giúp Quán Ăn Chợ Nổi ngày càng hoàn thiện.
