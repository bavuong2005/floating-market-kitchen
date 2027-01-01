# Bàn giao tích hợp v4.1.3

Bản Windows cho chiến dịch năm ngày, tiếp tục toàn bộ luật v4.1 và các sửa v4.1.1/v4.1.2. Đợt này tích hợp các phần nhân vật cần thiết từ kho 007/008, giữ hướng Ghibli-inspired Cel-Shaded 3D. Không thay đổi giá nâng cấp, luật kinh tế hoặc fingerprint save.

## Gói chơi

Giải nén ChoNoi-Gameplay-v4.1.3.zip rồi mở Choi Cho Noi.cmd. Có sẵn CPython 3.11, dùng ngoại tuyến. BUILD-INFO.json và BAN-GIAO.txt trong ZIP ghi phiên bản, cách chơi và giới hạn. Hồ sơ tiếp tục nằm tại %LOCALAPPDATA%/ChoNoi/campaign-v41.json. Các bản ZIP cũ vẫn giữ riêng.

ZIP dài 23.936.781 byte. SHA-256 là 06133322bc81df08d5bc70ae60738f0ff9244cb94ddbcf5654e00d87f5c1264b. Bản đặt tại thư mục dist của checkout gốc và checkout gameplay-v41 có cùng checksum.

## Trải nghiệm và tích hợp

- Giữ radio đồng bộ ở bến, xử lý cháo/nghỉ bán không kéo theo thực đơn cũ, kiểm nguyên liệu dùng chung và preview/commit từ máy chủ.
- Giữ bố cục sáng/bến gọn, tổng hợp đúng giờ/trễ/lỡ/hủy hẹn, phân biệt lời/lỗ/hòa vốn và ngữ cảnh ngày cuối.
- Hai học sinh có skeleton, biểu cảm và hành vi ghé bến. Phản ứng theo vé/serve_targets v4.1, không thêm đơn hoặc phần thưởng. Tách xương và material từng bản sao, pool khi đổi cảnh, chịu được thiếu asset tùy chọn.
- Vy dùng bộ tay 04 đã xác minh GLB/metadata, ngón độc lập, socket đạo cụ và phụ kiện. Giữ ánh sáng hiện hành, vòng bình tĩnh của cá và các sửa UI hiện tại.
- Sáu worktree cũ và các bản khôi phục vẫn được bảo toàn. Không chép đè toàn bộ nguồn cũ vào game mới.

Chi tiết ở [học sinh](v413-students.md), [tay Vy](v413-vy-rig.md), [sửa UI và kết sổ](v412-preparation-summary.md) cùng [kho worktree](worktree-consolidation.md).

## Thiết kế, kinh tế và progression

[Báo cáo gameplay v4.1](gameplay-v41-handoff.md) ghi audit, nhận xét đã xác minh, lựa chọn thiết kế, tham số trước/sau, hệ thống v2/v3 tái sử dụng và thay đổi core loop. [Kiểm kê nghiệm thu](v41-completion-audit.md) giữ trạng thái của mốc v4.1.1 cùng các cập nhật tiếp theo để truy nguyên.

[Đánh giá nâng cấp](v41-upgrade-evaluation.md) có 69 chiến dịch và 54 cặp so sánh, tách từng loại, B1/B2 và các cấp oxy/sức bền. Giá nâng cấp giữ nguyên. Lợi ích thao tác, giảm rủi ro và hoàn vốn tiền mặt được ghi riêng. Một số nâng cấp chưa hoàn vốn trong năm ngày dưới chính sách bot.

## Kiểm thử

Bộ hồi quy gồm Python, Node, tất định ba mode và đầu vào sai. Kiểm save giữ fingerprint v4.1.1/v4.1.2. Các kết quả cuối, kiểm gói và checksum ở [bằng chứng phát hành](proof/v413-release/).

- 479 bài Python, 4 bỏ qua theo môi trường, không lỗi. 88 bài Node qua. Kiểm cú pháp web qua.
- Cùng seed cho cùng byte ở gather/quan/day. Ticks âm trả mã 2.
- Hai chiến dịch vật lý mixed seed 1 và 7 hoàn tất năm ngày, lãi kinh doanh lần lượt 1.263 và 1.461. Đây là bot có thông tin đầy đủ, không tính là dữ liệu người chơi.
- ZIP qua CRC và 174 tệp mã/dữ liệu/asset/credits/contract khớp từng byte với nguồn. Chạy launcher từ ZIP giải nén bằng runtime CPython 3.11 của gói, tạo hồ sơ kiểm tra riêng.
- Chromium mở bản giải nén thật, xác nhận ruleset v4.1, xuống sông, pause giỏ và ghi save. Không lỗi JavaScript hoặc HTTP trong lượt đó.
- Tạo checkpoint sau lệnh xuống sông bằng gói v4.1.2 rồi resume bằng interpreter của ZIP v4.1.3. Snapshot bằng nhau và tệp save không bị sửa khi đọc. Fingerprint vẫn là 62b99bb0dc00f3818b52a6e1f0eaab996f67c8ee5affc57597e52f4e2e492e77. Không dùng hồ sơ cá nhân đang chơi.

Chromium WebGL kiểm 13 cảnh desktop, chọn bếp/nấu trong modal, radio bằng bàn phím, thiếu nguyên liệu dùng chung, preview/commit và kết sổ. Nhóm học sinh được kiểm High/Low với bật/tắt/404, màn hình 1366×768, 390×844 và 844×390, pause và 40 vòng thu hồi renderer. Các kích thước hẹp được mô phỏng trên desktop.

Rig Vy được kiểm từ GLB thật qua loader của game, cấu trúc và trường hợp metadata sai, ngón độc lập, chuyển pose, chào ở camera menu/album, bơi, mang/giao đĩa, dùng muỗng, giảm chuyển động và pause. Trang kiểm đạo cụ dùng các phương thức QuanScene3D và model thật, chạy liên tiếp từng frame. Đây là fixture kiểm trình bày riêng.

## Hiệu năng

So mã v4.1.2 tại 704cefc với bản tích hợp, ba lượt mỗi cảnh sông/quán và mỗi mức High/Low, ANGLE WebGL2 trên RTX 3060 Laptop, buffer 1280×720. Mỗi mẫu có 3,5 giây chơi và 3,5 giây mở giỏ sau warm-up. Không chạy mô phỏng hay sao chép gói nền trong ma trận đo cuối.

| Cảnh và mức | CPU work p95 v4.1.2 | CPU work p95 tích hợp |
|---|---|---|
| Sông High | 8,9–9,1 ms | 5,0–7,1 ms |
| Quán High | 2,2–6,9 ms | 4,7–5,6 ms |
| Sông Low | 2,6–3,0 ms | 3,7–6,6 ms |
| Quán Low | 2,4–3,3 ms | 6,0–7,1 ms |

Nhịp rAF p95 của bản tích hợp trong các mẫu từ 7,0 đến 13,8 ms. Tối đa một request state được theo dõi cùng lúc. Mở giỏ giữ sim tick và giảm nhịp vẽ xuống khoảng 50 frame trong 3,5 giây. Cảnh quán tăng từ 174 lên 182 draw call, thêm khoảng 32 nghìn tam giác do học sinh.

Các mẫu có dao động và Low tăng chi phí CPU sau tích hợp. Không suy kết quả này thành cải thiện FPS chung hoặc phép đo thời gian GPU. Chưa đo điện thoại hoặc đúng phiên từng báo lag. Chất lượng 3D Nhẹ và tùy chọn query students=0 vẫn có để giảm tải trang trí.

## Ảnh kiểm tra

![Chuẩn bị buổi sáng](proof/v413-release/morning.jpg)

![Bến chọn thực đơn và nguyên liệu](proof/v413-release/landing.jpg)

![Vy với bộ tay 04 trong ánh sáng quán](proof/v413-vy/inspection-high.jpg)

![Học sinh tại bến, camera kiểm tra riêng](proof/v413/students-high-inspection.jpg)

![Kết sổ chiến dịch](proof/v413-release/finished.jpg)

## Mã nguồn và bảo toàn

Học sinh ở nhánh feat/v41-student-integration, commit 42f07a9. Tay Vy ở feat/v41-vy-hand-rig, commit 5c85f65. Nhánh feat/v413-windows-package tiếp tục cả hai và chứa công cụ đóng gói, kiểm bản phát hành cùng báo cáo này. [Danh sách tệp thay đổi từ mốc gameplay v4.1](proof/v413-release/changed-files.txt) gồm các sửa v4.1.1 trở đi.

Những phần 007/008 được chọn đã qua kiểm lại trong tổ hợp hiện tại. Các thử nghiệm riêng, cache và đề xuất ngoài phạm vi vẫn lưu ở kho worktree. ZIP dự phòng worktree chuyển sang ổ C đã so SHA-256, vị trí mới có trong legacy-worktrees.location.json tại kho ở ổ D. Sáu worktree gốc vẫn còn. Chưa có bản sao ngoài thiết bị.

## Phần còn chờ và phần mở rộng

- A35/A36 chưa có dữ liệu người thật. Kịch bản, instrumentation và công cụ phân tích đã có. Không công bố đạt 80% hoặc 6/8.
- Chưa có nghiệm thu mỹ thuật từ chủ dự án. Kiểm rig và tiếp xúc bao phủ các mẫu được ghi, chưa bảo đảm mọi tư thế đều không va xuyên.
- Endless, mở khóa vĩnh viễn và chuỗi nhiệm vụ dài thuộc phần mở rộng đã ghi nhận trong yêu cầu gốc. Bản này giữ chiến dịch năm ngày.
- Các nhánh được push để chủ dự án mở và merge PR. Main và WIP ở checkout gốc giữ nguyên.
