# M0 — Kiểm tra đường cơ sở

Trạng thái: đang làm. Còn nghiệm thu hình và âm thanh trong trình duyệt.

- Cấu hình local: `surface_depth = 1.5`, seed 1.
- Baseline `bash .agents/skills/pre-push-check/check.sh`: 167 đạt, 1 lỗi, 4 bỏ qua. Kịch bản kiểm tra ngất đặt cá ở đúng 1,5 m, tức vùng nổi. Headless gather/quan cùng seed cho đầu ra giống từng byte. `--ticks -1` trả mã 2.
- Sau khi cho kịch bản tính độ sâu cá và tick bắt theo cấu hình: 168 đạt, 4 bỏ qua. Hai cặp đầu ra headless vẫn trùng từng byte, giữ nguyên số byte của baseline. Mã thoát sai đầu vào vẫn là 2.
- API live mode day, cổng 8874: gửi xuống tại bến và đợi snapshot. `at_surface` đổi sang false ở 1,567 m, đổi lại true ở 1,433 m sau khi gửi hướng lên. `POST /restart` trả lượt về tick 0 và tăng `run_id`.
- API live mode quan, cổng 8875: giữ `pause:true` qua nhiều tick không kích hoạt lần thứ hai. `phase_tick` và thời gian ca đứng yên. Nhả rồi bấm lại tiếp tục được.
- Nghiệm thu bổ sung bằng cửa sổ trình duyệt riêng cổng 8877, seed 1: đã quan sát cảnh lặn, quán có khách, màn pause và tiệm sau khi đóng ca. Hai snapshot cách nhau 350 ms khi pause cho thấy thời gian ca, B2 đang nấu còn 236 tick và độ kiên nhẫn ở T1/T2 đều đứng yên.
- Ảnh quan sát ở kích thước cửa sổ desktop, chưa có bộ ảnh chuẩn 1280×720. Chưa kiểm tra âm phát ra bằng tai nghe hoặc bản ghi âm khi bơi qua ngưỡng và chơi lại.
