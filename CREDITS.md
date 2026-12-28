# Quán Ăn Chợ Nổi — Tác giả và ghi nhận

## Người sáng tạo và phát triển dự án

**Chủ dự án Quán Ăn Chợ Nổi**

Định hướng sáng tạo, thiết kế trải nghiệm chơi, lựa chọn phong cách hình ảnh 3D và âm thanh mộc mạc miền Tây, quyết định tính năng, chơi thử và hoàn thiện dự án.

Quán Ăn Chợ Nổi được phát triển thành dự án game cá nhân từ nền tảng một bài thực hành, với bối cảnh sông nước miền Tây và câu chuyện của Bà Tư cùng Út Vy.

## Công cụ hỗ trợ phát triển

- Nhạc nền mộc mạc miền Tây và hiệu ứng âm thanh được tổng hợp bằng Web Audio API trong mã nguồn (`chonoi/web/acoustic-audio.js`), chạy hoàn toàn offline.
- Bộ 30 mô hình Stylized Low-Poly 3D dựng bằng mã nguồn (`chonoi/web/render3d/procedural-models.js`) kèm hỗ trợ nạp mô hình `.glb` tùy chọn qua `chonoi/web/assets3d/manifest.json`.

## Thư viện và tài nguyên bên ngoài

- **Three.js r160.1** (cùng `GLTFLoader` và `BufferGeometryUtils`) — thư viện đồ họa WebGL 3D, giấy phép MIT. Bản giấy phép được lưu tại `chonoi/web/vendor/THREE-LICENSE.txt`. [Trang dự án](https://threejs.org/)
- **CPython 3.11** — môi trường chạy được kèm trong gói Windows. Thông tin giấy phép đi kèm trong thư mục `runtime`.

## Lời cảm ơn

Cảm ơn những người đã chơi thử, góp ý và giúp Quán Ăn Chợ Nổi ngày càng hoàn thiện.
