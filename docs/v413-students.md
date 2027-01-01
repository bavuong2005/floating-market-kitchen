# Tích hợp nhóm học sinh vào v4.1

Nhánh `feat/v41-student-integration` tiếp tục từ `79ef5f2`. Chọn hai GLB, adapter actors-v1 từ rig-008 và hành vi từ student-008. Giữ backend và UI v4.1 hiện tại. Không sửa luật, đơn hàng, phần thưởng, schema hoặc fingerprint save.

## Nội dung

Hai học sinh ghé bến trong giờ phục vụ, có khung xương, bước đi, nhìn, chớp mắt và phản ứng với Vy cầm đĩa. Nhận diện khách đặt hẹn qua guest_id. Phản ứng giao món đọc serve_targets v4.1, hỗ trợ đĩa chuyển từ vé cùng món. Đây là nhân vật trang trí, không thêm khách hoặc tiền vào mô phỏng.

Tải GLB một lần mỗi loại, chia sẻ geometry/atlas, tách xương và material mỗi bản sao. Thu hồi về pool khi đổi cảnh hoặc lượt chơi. `?students=0` tắt phần trang trí và không tải asset học sinh. Thiếu asset học sinh vẫn vào được game.

## Kiểm tra

- 478 bài Python, 4 bỏ qua theo môi trường. Pre-push kiểm tất định ba mode và đầu vào sai đều qua.
- 74 bài Node qua, gồm hai GLB thực, 360 frame mỗi loại, clone, trọng số, pose, pause, giảm chuyển động, shader và thu hồi.
- Chromium WebGL thực với High/Low, bật/tắt/404, ba kích thước màn hình. Không lỗi JavaScript hoặc HTTP ngoài 404 được chủ động tạo.
- Tạm dừng bằng phím mở giỏ giữ sim tick, chân và xương. 40 vòng khởi tạo/thu hồi renderer trở về 0 actor active và pool một mỗi loại. Số vé và tiền của server không đổi.
- Ảnh cận cảnh dùng camera kiểm tra riêng trong cùng ánh sáng. Ảnh toàn cảnh dùng camera chơi thật.

[Log và ảnh kiểm tra](proof/v413/) lưu bằng chứng. Node đọc header JPEG để kiểm cấu trúc. Trình duyệt kiểm pixel và shader thật.

## Hiệu năng và giới hạn

Trên RTX 3060 Laptop với ANGLE WebGL2, học sinh thêm 8 draw call và 32.030 tam giác ở cảnh đo, từ 174 lên 182 call. Các lượt High có CPU work p95 6–8,8 ms khi bật, 4,3–5,6 ms khi tắt. Low có p95 4,3–4,6 ms khi bật. Đây là phép đo cục bộ, chưa đo GPU time hoặc điện thoại. Một lượt có sao chép tệp nền nên dùng dữ liệu cuối bản phát hành để so sánh.

Chưa có kiểm nhận mỹ thuật của chủ dự án hoặc kết quả người chơi A35/A36. Quần áo còn nếp gấp nhỏ như gói nguồn. Tay học sinh là dạng đơn giản, không có ngón độc lập. Hướng renderer cel-shaded 3D và texture vẽ tay được giữ nguyên.
