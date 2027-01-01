# Kiểm kê nghiệm thu v4.1

Đối chiếu ngày 1 tháng 1 năm 2027 với yêu cầu gốc `GAMEPLAY V4.1 – COMPREHENSIVE GAME DESIGN REVISION & UI/UX INTEGRATION` do chủ dự án cung cấp. Mốc game được kiểm là `eedb532`, tức v4.1.1. Nhánh kiểm kê bắt đầu từ `6d5faf0`, chỉ bổ sung công cụ và báo cáo lưu trữ worktree.

## Kết luận

Luật chơi chính của v4.1 đã có triển khai và bằng chứng tự động. Gói v4.1.1 có thể chơi được. Chưa đủ bằng chứng để tuyên bố hoàn thành toàn bộ yêu cầu nghiệm thu. Cần sửa các điểm báo cáo/UI bên dưới và kiểm chứng riêng giá trị từng nâng cấp. Kết quả mô phỏng không thay thế dữ liệu A35/A36.

Đã kiểm lại cảnh sông và quán thực trong Chromium. Renderer vẫn là Three.js 3D với bóng chia mảng và texture vẽ tay, giữ hướng Ghibli-inspired Cel-Shaded 3D. Xác nhận kỹ thuật này không đồng nghĩa mọi tư thế nhân vật, bố cục và chi tiết mỹ thuật đã được nghiệm thu. Không có đổi renderer trong lần kiểm kê này.

## Cách đọc trạng thái

- **Đã kiểm tra** có mã và bài kiểm tra hoặc bằng chứng chạy tương ứng. Chỉ áp dụng trong phạm vi được nêu.
- **Cần hoàn thiện** đã có hệ thống nhưng còn lỗi hoặc thiếu bằng chứng cụ thể.
- **Chờ người chơi/thiết bị** có kịch bản và dữ liệu máy, thiếu phép đo thực tế cần thiết.
- **Để sau có ghi nhận** là đề xuất mở rộng tùy chọn trong yêu cầu gốc. Không tính thành tính năng đã triển khai.

## Đối chiếu yêu cầu

| Mục gốc | Trạng thái | Bằng chứng và phần còn lại |
|---|---|---|
| 2, audit trước thay đổi | Đã kiểm tra | `gameplay-v41-handoff.md` và mã v4 so với v4.1 ghi các vấn đề đã xác minh. Giữ nguyên dữ liệu v4 qua `test_legacy_parameters_are_unchanged`. |
| 3.1, hoạt động chủ động có giá trị | Đã kiểm tra trong mô phỏng | Sáu chính sách trên 15 seed trong `proof/v41/simulation-results.json`. Bỏ hoạt động không đạt kết thúc an toàn, ven bờ vẫn khả thi. Chạy lại seed 1 và 7 trong lần kiểm kê này. Bot có thông tin đầy đủ. |
| 3.2, duy trì và dòng tiền | Đã kiểm tra | `CampaignV4.advance_service`, `finance_view`, cấu hình 0/30/60/90/120. Kiểm thử ví không âm, điều kiện kết thúc cần lãi và uy tín. |
| 3.2, uy tín tạo lợi ích kinh tế | Đã kiểm tra | `quote_service`, `tipView`, mốc boa 3.30/3.75/4.20. Kiểm thử boa giao sớm và trường hợp không đủ điều kiện. |
| 3.3, món được chuộng | Đã kiểm tra trong mô phỏng | Hệ số 1.5 từ cấu hình. Chính sách featured/deep/mixed có kết quả khác nhau theo seed trong ma trận hiện có. Chưa suy ra một lựa chọn tối ưu cho người thật. |
| 3.3, rủi ro cá sấu | Đã kiểm tra | Rơi món rẻ nhất rồi kém tươi, bán kính thoát lớn hơn phát hiện. `test_crocodile_drops_cheapest_then_stalest_and_preserves_order`. Không triển khai QTE, dùng phản ứng bơi về vùng an toàn. |
| 3.3 và 5.5, tin đồn/khách ghé | Đã kiểm tra | `open_context`, `ServiceV4.make_offer`, bến hiển thị tin đồn. `test_walkup_rechecks_stock_without_changing_offer`, kiểm tra hết hạn và kho được bảo lưu. |
| 3.4, bắt cá ngày 1 | Đã kiểm tra bằng mã và browser | 27 tick, 0.45 giây. `test_calm_ring_uses_authoritative_still_ticks`, `test_move_and_catch_cannot_bypass_warning`. Browser xác nhận đánh hụt trên mặt nước có phản hồi. Mức dễ học còn chờ A35. |
| 3.5, giao đĩa cùng loại món | Đã kiểm tra | Mười bài trong `test_service_v41.py` kiểm chuyển phần, ưu tiên hẹn/deadline, cấm giao khác món, cứu phần khi vé cũ hết hạn và không nhân đôi nguyên liệu. |
| 3.6, pause và modal | Đã kiểm tra | Tất cả modal v4.1 dừng thời gian. Browser mở giỏ giữ sim tick/oxy, chọn món rồi bắt đầu nấu thành công. Có kiểm thử lệnh khi pause và chuyển ngày không kẹt pause. |
| 3.6, phản hồi thất bại | Cần hoàn thiện | Toast và thoại từng hẹn phân biệt đúng giờ/trễ. Báo cáo tổng hợp chưa đếm hẹn đúng giờ/trễ. Nhận xét chung coi lãi bằng 0 là chi nhiều hơn thu, chưa xử lý ngày cuối hợp lý. |
| 3.7, con nước và sự kiện ngày | Đã kiểm tra | `river_v41.py` đổi độ sâu, đàn cá, dòng nước hoặc cá sấu theo lịch. Dự báo trước ngày. Kiểm thử tác động thực và sinh đủ loài. |
| 3.7, Ghe Dì Sáu | Đã kiểm tra bằng mã | Ngày 2/4, tối đa hai cá kèo, thêm 27 tiền/con trong giờ chợ. Dữ liệu và planner có cùng điều kiện. Cần mở rộng kiểm thử riêng các biên thưởng này. |
| 4.1, thoại nhân vật | Cần hoàn thiện | Sáu nhân vật có thoại trong `vision-story-v41.json`. Thoại ngày trước có trường hợp viết “lời” trước số âm. Nhận xét ngày cuối vẫn nói dành dụm cho ngày mai. |
| 4.2, audio | Đã kiểm tra luồng sự kiện | `v41-audio.js`, `acoustic-audio.js`, `test_v41_ui.mjs`. Có chuông bếp, cảnh báo, mute/âm lượng và hạn tần suất. Chưa có kiểm nhận cảm nhận âm thanh của người chơi. |
| 4.3, phản hồi hành động | Đã kiểm tra phần chức năng | `v41-ui.js`, `v4-events.js`, `feel3d.js`, kiểm thử UI/event/audio. Chất lượng cảm xúc còn cần quan sát người chơi. |
| 5.1, chuẩn bị ngày | Cần hoàn thiện bố cục | Có dự báo, lời hẹn, chi phí, lối đi, thực đơn và mục tiêu. Ở 1366×768, thoại và nội dung dài đẩy phần thực đơn xuống dưới nếp cuộn. Cần giảm tải nội dung mặc định và giữ quyết định chính dễ tìm. |
| 5.2, UI kinh tế/uy tín | Cần hoàn thiện ngữ cảnh | Mốc boa, nguyên nhân thay đổi và mục tiêu đã có. Màn kết sổ còn dùng lời nhắc duy trì hôm nay/ngày mai không phù hợp sau chiến dịch. |
| 5.3, UI bắt cá | Đã kiểm tra chức năng | Vòng bình tĩnh dùng trạng thái thật, hướng dẫn theo mục tiêu, cảnh báo oxy/cá sấu. Chưa có dữ liệu người mới tự hiểu. |
| 5.4, UI quán | Đã kiểm tra phần chức năng | Vé, deadline, giờ hẹn, bếp, tuổi món, bàn giao cùng món có UI. Ảnh ở trạng thái thật và chọn nấu khi pause đã kiểm. Cần thử tải ngày đông khách trên thiết bị yếu hơn. |
| 5.5, bến chốt mẻ | Cần hoàn thiện hướng dẫn | Ba radio đồng bộ và preview/commit một lần đã qua browser. Kho, độ tươi, số phần, bán dư, tin đồn có hiển thị. Cần phản hồi dùng chung nguyên liệu ngay khi chọn nhiều món, trước khi bấm xem trước. |
| 5.6, cuối ngày | Cần hoàn thiện | Có nguồn thu, phí, duy trì, lãi, uy tín, đơn và lời nhận xét. Thiếu tổng hợp hẹn đúng giờ/trễ và diễn giải công bằng cho hòa vốn. Ngày cuối có ngữ cảnh kinh tế của ngày chưa mở. |
| 6.1, năm ngày và ending | Đã kiểm tra trong mô phỏng | Bốn món ngày 5 cho phép đủ bảy phần. Ba kết thúc đã đạt qua chính sách tương ứng. Có kiểm thử nhiều seed và replay CLI khớp snapshot/end. |
| 6.2, nâng cấp | Cần thêm bằng chứng | Mua và hiệu lực ngày sau đã kiểm. Sáu lượt mua nhiều loại lẫn nhau chưa tách được giá trị từng loại, bot hiện ưu tiên B2 nên không đo được đầy đủ nâng B1. Cần thí nghiệm từng nâng cấp và công bố chi phí cơ hội. |
| 6.3, meta progression | Để sau có ghi nhận | Có chơi lại seed 1/7 và xuất report. Endless, cây nhiệm vụ, công thức/đặc quyền vĩnh viễn, trang trí xuyên chiến dịch chưa triển khai. Yêu cầu gốc cho phép giữ phạm vi năm ngày và ghi phần mở rộng. |
| 7, balancing | Đã có nền, còn phần nâng cấp | Ma trận 90 chiến dịch và sáu lượt thiết bị hiện có, ba replay thật CLI. Cần bổ sung thử từng nâng cấp, không dùng thay đổi tổng lợi nhuận của nhiều món đồ để gán tác dụng một món. |
| 8, A35 và A36 | Chờ người chơi | Kịch bản, CSV ẩn danh, `/report`, công cụ phân tích và kiểm thử mẫu rỗng đã có. Chưa có dữ liệu chứng minh 80% hoặc 6/8. |
| 8–9, regression và save | Đã kiểm tra trong môi trường local | 466 bài Python, 4 bỏ qua theo môi trường, 48 bài Node. Chín cảnh desktop và năm kích thước màn hình hẹp không ghi nhận lỗi JS/HTTP hoặc tràn ngang. Khôi phục và lỗi ghi save có kiểm thử. |
| Hiệu năng và thiết bị | Chờ đo bổ sung | v4.1.1 đã tăng nhịp nhận state và giảm dựng nền khi pause. Benchmark RTX 3060 Laptop giữ FPS chơi tương đương, chi phí JS trong quán có tăng. Chưa đo đúng phiên người dùng báo lag hay GPU điện thoại. |
| Hướng đồ họa | Đã xác nhận renderer, chưa nghiệm thu toàn bộ mỹ thuật | Ảnh sông/quán hiện tại dùng đúng renderer 3D đã giữ. Rig/tay Vy 03 và nhóm học sinh còn ở kho 007/008. Chưa kích hoạt vào bản chơi hoặc tuyên bố đã hoàn tất. |

## Những việc ưu tiên tiếp theo

1. Sửa phản hồi cuối ngày, đếm đúng giờ/trễ/hủy/lỡ hẹn, diễn giải hòa vốn/lỗ và ngữ cảnh ngày cuối. Thêm kiểm thử tự động cho từng nhánh.
2. Làm gọn phần chuẩn bị và bến theo quyết định người chơi cần đưa ra. Thêm cảnh báo tổng nguyên liệu dùng chung và khả năng nấu, giữ preview của server là bước xác nhận cuối. Kiểm tra bàn phím, màn hình hẹp, cuộn và giữ lựa chọn.
3. Đo từng nâng cấp bằng kịch bản có cơ hội sử dụng đúng tác dụng, rồi so các lượt ghép cặp trong chiến dịch. Giữ phân biệt lợi ích thao tác, giảm rủi ro và hoàn vốn tiền mặt.
4. Kiểm nhận riêng phần nhân vật từ kho lưu trữ, bắt đầu từ tiêu chí và patch đã bàn giao. Không thay toàn bộ game bằng bản cũ. Chỉ đưa asset được xác minh vào nhánh riêng.
5. Đóng gói sau khi kiểm thử lại thay đổi. Bàn giao ghi đúng phần đã kiểm và còn chờ người chơi/thiết bị.

## Bằng chứng lần kiểm kê

Thư mục `proof/v41-completion-audit/` giữ kết quả chạy lại, bảng tóm tắt chiến dịch và ảnh hiện trạng trước khi sửa. Ảnh không được dùng làm bằng chứng FPS. Dữ liệu mô phỏng được đánh dấu `human_results` bằng null.

Các ảnh sông/quán xác nhận renderer và các ảnh chuẩn bị/cuối ngày giúp tái hiện vấn đề bố cục, nội dung. Không sửa luật, asset hoặc gói v4.1.1 trong nhánh kiểm kê.

## Cập nhật sau kiểm kê

[v4.1.2](v412-preparation-summary.md) đã sửa các lỗi phản hồi cuối ngày, tổng hợp hẹn, bố cục chuẩn bị và tổng nguyên liệu dùng chung nêu trên. Bảng đối chiếu trong tài liệu này giữ hiện trạng mốc v4.1.1 để truy nguyên. Báo cáo v4.1.2 ghi bằng chứng chạy lại và giới hạn còn lại.

[Đánh giá từng nâng cấp](v41-upgrade-evaluation.md) bổ sung 69 chiến dịch, 54 cặp so sánh, tách sáu loại và hai bếp. Có kết quả riêng cấp 2 oxy/sức bền. Chưa chứng minh mọi món đồ hoàn vốn hoặc có giá trị cảm nhận tốt cho người chơi thật. Ghe Dì Sáu có thêm ba bài kiểm biên thưởng.
