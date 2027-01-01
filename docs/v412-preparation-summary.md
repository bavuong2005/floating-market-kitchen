# Bàn giao v4.1.2

Bản sửa tiếp theo của v4.1.1, thực hiện sau [kiểm kê yêu cầu gốc](v41-completion-audit.md). Gói chơi là `dist/ChoNoi-Gameplay-v4.1.2.zip`. Giải nén toàn bộ, mở `Choi Cho Noi.cmd`. Launcher tiếp tục dùng ruleset v4.1 và hồ sơ `campaign-v41.json`.

## Đã sửa

- Chuẩn bị buổi sáng đặt dự báo và lời nhắn cạnh nhau trên cửa sổ rộng. Lời nhắn bổ sung và giải thích chi tiết có thể mở khi cần. Ví, chi duy trì, uy tín và mốc boa tiếp theo vẫn hiển thị trực tiếp.
- Bến dành phần chính cho thực đơn và giỏ hàng. Chọn nhiều món dùng chung nguyên liệu hoặc chọn bán số đã dành cho bếp sẽ hiện tổng còn thiếu ngay. Khả năng nấu từng món được tính sau khi chừa phần cho những món khác.
- Thiếu phần cho lời hẹn đang giữ và vượt giới hạn mẻ đều có lời nhắc tại chỗ. Preview của máy chủ vẫn kiểm tra chính thức, commit vẫn cần đúng bản preview đã duyệt và chỉ chốt mẻ một lần.
- Preview ghi riêng khoản Dì Sáu mua thêm nếu có. Khoản đó đã nằm trong tổng tiền bán ở chợ.
- Sổ cuối ngày đếm hẹn giao đúng giờ, giao trễ, lỡ và hủy. Kết sổ chiến dịch cộng đủ cả năm ngày, tránh tính ngày cuối hai lần. Mốc lưu cũ thiếu dữ liệu giờ giao được ghi rõ, không tự coi là đúng giờ.
- Nhận xét phân biệt lời, lỗ, vừa bù chi phí và trường hợp không nhận hẹn. Lời nhắc sáng hôm sau không còn gọi số tiền âm là tiền lời. Ngày cuối dùng lời kết phù hợp.
- Màn kết thúc bỏ lời nhắc duy trì/ngày kế tiếp, hiện kết quả mục tiêu uy tín và lợi nhuận.

## Giữ tương thích

Luật mô phỏng, kinh tế, cấu hình v4.1, shader và asset nhân vật giữ nguyên. Lần sửa này tập trung trình bày và phản hồi. Renderer tiếp tục hướng Ghibli-inspired Cel-Shaded 3D.

Thoại cũ tham gia fingerprint hồ sơ. Nội dung phản hồi mới được tách sang `presentation-v41.json`, đọc bởi `presentation_v41.py`, không tham gia fingerprint hoặc graph checkpoint. `v41_results` chỉ được bổ sung trong `/state` của live. Không đổi schema checkpoint, sự kiện hoặc CLI gameplay.

Đã dùng gói Windows v4.1.1 đã giao để tạo một hồ sơ riêng, rồi đọc và tiếp tục bằng mã mới. Hai bản cùng fingerprint `62b99bb0dc00f3818b52a6e1f0eaab996f67c8ee5affc57597e52f4e2e492e77`. Có kiểm thử hồi quy giữ fingerprint và xác nhận đọc UI không đổi trạng thái sim. Không thử lên hồ sơ cá nhân đang dùng.

## Kiểm tra

- 471 bài Python, 4 bỏ qua theo điều kiện môi trường, không có bài lỗi.
- 49 bài Node thành công, kiểm tra cú pháp web thành công.
- Pre-push kiểm cùng seed ra cùng byte ở gather/quan/day, ticks âm trả mã 2.
- 13 cảnh Chromium desktop và 10 lượt viewport hẹp 390×844. Không ghi nhận lỗi JavaScript, HTTP hoặc tràn ngang trong các lượt đó. Đây là mô phỏng kích thước màn hình trong trình duyệt desktop.
- Cảnh bến ngày 4 dùng checkpoint từ bot di chuyển vật lý, có ba cá lóc. Chọn hai phần cá nướng và hai phần canh báo thiếu một cá lóc trước khi preview. Giảm phần sẽ cập nhật lại lời nhắc.
- Kiểm lại radio bằng chuột/bàn phím, vô hiệu hóa preview sau chỉnh sửa và commit cháo trắng không kèm phần thực đơn cũ. Kiểm nấu từ modal đang pause và túi giữ nguyên sim tick/oxy.
- ZIP kiểm toàn vẹn, 163 tệp mã/dữ liệu/asset/credits/contract khớp nguồn đóng gói. Chạy launcher từ ZIP giải nén bằng CPython 3.11 đi kèm, tạo save riêng.
- Chạy WebGL từ thư mục gói, xuống sông và mở/đóng túi. Không ghi nhận lỗi tải tài nguyên hoặc JavaScript.

Bằng chứng nằm trong [proof/v412](proof/v412/). Công cụ chụp fixture có thêm bến từng ngày. `qa_v41_browser.cjs` kiểm bố cục và tương tác, `qa_release_browser.cjs` kiểm gói đã giải nén, `smoke_release_v4.py --ruleset v4.1` kiểm ZIP và launcher.

## Hình đã kiểm

![Chuẩn bị buổi sáng](proof/v412/v41-morning-1.jpg)

![Bến và giỏ hàng](proof/v412/v41-landing.jpg)

![Tổng nguyên liệu dùng chung](proof/v412/v41-landing-shared-stock.jpg)

![Kết quả lời hẹn cả chiến dịch](proof/v412/v41-finished.jpg)

## Phạm vi còn lại

Đây là bản sửa UI và phản hồi sau kiểm kê. Chưa tuyên bố hoàn thành toàn bộ nghiệm thu v4.1.

- Chưa có số liệu người thật cho A35/A36.
- Chưa đo đúng thiết bị/phiên chơi từng báo lag, GPU điện thoại hoặc thời gian GPU. Không công bố cải thiện FPS từ lần sửa này.
- Chưa có thí nghiệm tách riêng giá trị và hoàn vốn từng nâng cấp.
- Tay Vy 03 còn lỗi chất lượng và tương thích trong hồ sơ 008. Nhóm học sinh có bản bàn giao riêng nhưng chưa kiểm lại tổ hợp hiện tại. Giữ nguyên asset đang chơi, chưa ghép các phần này vào ZIP. Các nguồn và bằng chứng vẫn ở kho lưu trữ đã xác minh.
- Endless, mở khóa vĩnh viễn và chuỗi nhiệm vụ dài vẫn thuộc phần mở rộng đã ghi nhận.

Nhánh sửa là `fix/v41-preparation-summary`, dựa trên nhánh kiểm kê. Chủ dự án mở và merge PR.

Đợt [đánh giá nâng cấp sau đó](v41-upgrade-evaluation.md) đã bổ sung thí nghiệm tách từng loại mà không đổi gói chơi này. Kết quả có cả lợi ích vận hành và trường hợp chưa hoàn vốn.
