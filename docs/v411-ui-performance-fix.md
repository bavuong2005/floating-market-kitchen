# Bản sửa giao diện và độ trễ v4.1.1

Đây là bản cập nhật của gameplay v4.1, giữ nguyên ruleset và hồ sơ v4.1. Nhánh sửa là `fix/v41-performance-select-sync`, dựa trên e0cfddc. Không thay asset nhân vật, shader, ánh sáng, viền hay chất liệu Cel-Shaded 3D.

## Những gì đã sửa

- Thay danh sách thả xuống ở bến bằng ba lựa chọn radio hiển thị đồng thời. Chuột, bàn phím, dấu chọn và dữ liệu gửi lên game cùng dùng một trạng thái.
- Sửa nhãn xác nhận bị giữ ở “Nghỉ bán” khi người chơi tăng số phần và quay lại thực đơn. Đổi lựa chọn sẽ vô hiệu hóa xác nhận cho đến khi xem trước lại.
- Dự tính hiển thị rõ một phần cháo trắng hoặc nghỉ bán. Bảng nguyên liệu bám theo khi cuộn trên cửa sổ rộng. Màn hình hẹp dành thêm chiều ngang cho mô tả và nút tăng giảm 44 px.
- Cập nhật trạng thái trong lúc chơi sau mỗi 50 ms cộng thời gian nhận/xử lý phản hồi. Chỉ có một yêu cầu trạng thái đang chạy. Khi tạm dừng hoặc ở bảng quyết định, khoảng nghỉ là 250 ms. Tab ẩn ngừng đọc trạng thái và gửi điều khiển định kỳ.
- Cảnh nền phía sau menu và lúc tạm dừng giới hạn 15 khung hình/giây. Tốc độ mô phỏng và tốc độ dựng cảnh khi chơi giữ nguyên. Không gửi điều khiển định kỳ khi đang tạm dừng.

## Đo trước và sau

Chromium headless, WebGL2 qua ANGLE D3D11 trên NVIDIA GeForce RTX 3060 Laptop, vùng dựng 1280 × 720, chất lượng Cao. Hai fixture từ lượt chơi mô phỏng seed 1. Mỗi cảnh được mở bằng server mới và đo ba lần cho mỗi phiên bản, có làm nóng trước khi lấy mẫu. Mỗi cửa sổ đo dài 3,5 giây. Khi chơi phải xác nhận đồng hồ tiến lên. Khi mở túi đồ phải xác nhận đồng hồ đứng yên.

Các số dưới là trung vị của ba lượt. Thời gian xử lý khung hình đo ở JavaScript bao gồm gửi lệnh dựng hình, chưa phải thời gian GPU.

| Chỉ số | Trước | Sau |
|---|---|---|
| Khoảng nhận trạng thái ở sông | 201 ms | 56 ms |
| Khoảng nhận trạng thái trong quán | 201 ms | 62 ms |
| Số khung nền trong 3,5 giây mở túi đồ | 505 | 50 |
| Khoảng khung hình khi chơi, cả hai cảnh | 6,9 ms | 6,9 ms |
| p95 khoảng khung hình khi chơi, cả hai cảnh | 7,1 ms | 7,1 ms |
| Xử lý khung sông, trung vị / p95 | 1,8 / 3,0 ms | 1,5 / 2,3 ms |
| Xử lý khung trong quán, trung vị / p95 | 1,9 / 3,4 ms | 3,2 / 4,7 ms |
| Yêu cầu trạng thái đồng thời tối đa | 1 | 1 |

Nhịp cập nhật vị trí đã nhanh hơn. Số lần dựng nền khi mở túi giảm khoảng 90%. FPS khi chơi trên cấu hình đo gần như giữ nguyên. Chi phí JavaScript trong quán tăng trong đợt đo này, nên chưa thể kết luận có cải thiện FPS hoặc giảm mọi loại giật. Chưa đo trực tiếp trên thiết bị và phiên chơi mà người dùng báo lag. Các con số này không chứng minh hiệu năng điện thoại, thời gian GPU hay độ trễ đầu vào toàn hệ thống.

Dữ liệu từng lượt ở [bằng chứng](proof/v411/). Có thể tạo fixture bằng `python3 -m tools.capture_v41_fixtures` rồi chạy `node tools/qa_v41_perf.cjs`. Đặt `QA_BASELINE=1` để phục vụ v4.js tại commit e0cfddc trong cùng phép đo. Công cụ browser cần Playwright và Chromium local, đường dẫn trình duyệt lấy từ CHONOI_CHROME.

## Kiểm tra

- 461 bài unittest được chạy, 4 bài bỏ qua theo điều kiện môi trường, không có bài lỗi.
- 48 kiểm thử Node thành công, kiểm tra cú pháp web thành công.
- Pre-push PASS, cùng seed cho byte giống nhau ở gather, quan và day, đầu vào ticks âm trả mã 2.
- Chín cảnh browser desktop và năm cảnh màn hình 390 × 844, không tràn ngang hoặc ghi nhận lỗi JavaScript/HTTP. Kiểm tra dừng đồng hồ khi mở túi và lệnh nấu từ modal vẫn thành công.
- Kiểm tra radio bằng chuột, phím mũi tên, đổi số phần, vô hiệu hóa preview và xác nhận cháo trắng thật. Lệnh gửi không kèm phần ăn từ thực đơn cũ.
- Gói ZIP giải nén được, 159 tệp game khớp nguồn. Python 3.11 trong gói chạy được trang chuẩn bị và xuống sông với WebGL, không ghi nhận lỗi tải tài nguyên.

## Bàn giao

Tệp `ChoNoi-Gameplay-v4.1.1.zip` được dựng từ nhánh sửa. Giải nén toàn bộ và mở `Choi Cho Noi.cmd`. Không cần cài Python. Launcher vẫn dùng ruleset v4.1 để giữ tương thích hồ sơ. SHA-256 và số byte ở [package.json](proof/v411/package.json).

Đây là bản sửa những lỗi vừa xác nhận. Việc đánh giá toàn bộ UI và độ mượt trên thiết bị của người chơi vẫn còn cần kiểm tra thực tế. Các giới hạn gameplay và playtest người thật được ghi trong [bàn giao v4.1](gameplay-v41-handoff.md).

![Ba phương án mở quán](proof/v411/v41-landing-choices.jpg)
