# Bàn giao Quán Ăn Chợ Nổi v4.1

Bản ngày 31 tháng 12 năm 2026, nhánh feat/gameplay-v4-1. Chạy bằng gói Windows ChoNoi-Gameplay-v4.1.zip hoặc từ mã nguồn với lệnh sau.

    python3 -m chonoi.live --mode day --ruleset v4.1 --days 5

Hồ sơ riêng tại %LOCALAPPDATA%/ChoNoi/campaign-v41.json. Các bản v2/v3/v4 tiếp tục dùng hồ sơ cũ của mình. Đóng giữa ca sẽ trở lại đầu ca đã lưu.

## 1. Audit hiện trạng

Luật v4 có nền tảng tốt về kho cá thể, chốt mẻ một lần, giữ nguyên liệu cho hẹn, cấp ID và mô phỏng tất định. Những lỗ hổng lớn tập trung ở động lực kiếm tiền, khả năng học bắt cá, độ rõ của UI và liên kết các ngày. Mã v4 có sẵn trong workspace chưa được đưa đầy đủ lên main. Bản này tích hợp prerequisite đã kiểm tra vào worktree riêng trước khi sửa v4.1.

Không sửa rig, skeleton hoặc asset nhân vật đang thuộc công việc khác. Các thay đổi chưa commit tại checkout gốc được giữ nguyên.

## 2. Những nhận xét đã xác minh

- Bỏ cả năm ngày ở v4 vẫn có lãi 0, uy tín 3.00 và kết thúc Bếp vẫn sáng. Điều kiện kết thúc chỉ dựa uy tín đã thưởng cho cách chơi thụ động.
- Ngày 5 có ngân sách 7 phần nhưng ba món, mỗi món tối đa hai phần, chỉ cho sáu phần ở một số món được chuộng. Audit 1000 seed gặp 174 trường hợp cấu hình này.
- Sinh ngẫu nhiên có thể thiếu một loài cá ngay lúc mở ngày. Audit 1000 seed lần lượt thiếu cá lóc 29, cá linh 37, cá kèo 21 lần.
- Bán kính phát hiện cá sấu 20 lớn hơn bán kính bỏ đuổi 16 khiến trạng thái đuổi chập chờn ở khoảng giữa.
- Thời gian nguôi cá ngày 1 bị nhân thành khoảng 1.12 giây. Tín hiệu 3D còn đọc trường trạng thái cũ.
- Đĩa nấu bị khóa vào vé dù bàn khác gọi cùng món. Vé hết hạn có thể làm mất cơ hội cứu phần đã nấu.
- Bộ luật mới đã tắt các nhánh thoại, âm thanh và con nước cũ, khiến bản tích hợp thiếu phản hồi cần thiết.
- Trong khi tích hợp v4.1, test bắt được việc hai bộ xử lý cá cùng chạy và cá vừa nguôi lập tức cảnh giác lại. Đã sửa, có kiểm thử hồi quy.

## 3. Quyết định thiết kế

Áp dụng chi phí duy trì tăng theo ngày, thưởng uy tín bằng boa, hệ số món được chuộng 1.5, rơi hàng rẻ nhất rồi kém tươi nhất, đàn cá khởi đầu có bảo đảm, tin đồn và biến đổi con nước thực sự.

Chi phí được điều chỉnh xuống 0/30/60/90/120 sau mô phỏng. Mức đề xuất 0/50/100/150/200 gây áp lực quá lớn cho hai phần gỏi ven bờ. Khi thiếu tiền, ví giảm tới 0 và uy tín giảm 0.06. Lãi kinh doanh ghi nhận đủ chi phí phát sinh, tránh che khoản thiếu trong kết quả.

Không thêm QTE bảo vệ giỏ vì bơi lên vùng an toàn đã là phản ứng kỹ năng có sẵn. Sức bền mua thêm khả năng giữ nguyên liệu. Không mở Endless hoặc cây mở khóa vĩnh viễn trong bản này. Giới hạn chiến dịch hiện được thiết kế rõ cho năm ngày, mở rộng cần lịch và cân bằng riêng.

## 4. Gameplay đã triển khai

- Finance chung cho các ngày, duy trì kết đúng một lần khi kết thúc ca, mục tiêu cần cả lãi lẫn uy tín.
- Đĩa giao theo món cho bàn đang chờ. Ưu tiên hẹn rồi deadline. Chuyển quyền sở hữu và nguyên liệu bảo lưu theo giao dịch để không nhân đôi món.
- Cứu phần đang nấu, trên bếp, trên tay hoặc quầy khi vé cũ đóng mà vẫn có vé cùng món.
- Modal đọc và chọn đều dừng thời gian. Lệnh chọn món, lấy đĩa, nhả vé và bỏ nguyên liệu được kiểm tra trên trạng thái đang dừng. Không mất oxy, độ tươi hoặc thời gian chờ khách khi đọc.
- Bắt cá kiểm tra trạng thái trước cú bắt, bấm cùng lúc bơi không vượt qua cảnh giác. Ngày 1 nguôi sau 27 tick. Vòng 3D dùng still_ticks và calm_ticks thực.
- Cá sấu giữ trạng thái đuổi ổn định, báo khi bắt đầu đuổi. Rơi hàng theo giá chợ, độ tươi rồi ID. Máu về 0 vẫn mất giỏ.
- Ngày 2 có dòng nước lớn, ngày 3–5 có nước ròng hoặc mùa cá linh. Độ sâu, đàn cá, dòng chảy và hoạt động cá sấu thay đổi thực.
- Ghe Dì Sáu ngày 2 và 4 cộng 27 tiền cho mỗi cá kèo bán đầu tiên, tối đa hai con, trong giờ chợ.

## 5. Thông số trước và sau

| Tham số | v4 | v4.1 |
|---|---|---|
| Chi duy trì năm ngày | 0 | 0, 30, 60, 90, 120 |
| Món được chuộng | ×1.25 | ×1.50 |
| Cá kèo nướng cơ bản | 70 | 105 |
| Hao tươi dưới sông | 0.5 điểm/giây | 0.25 điểm/giây |
| Nguôi cá ngày 1 | khoảng 67 tick | 27 tick, 0.45 giây |
| Thời gian cảnh giác lóc/linh/kèo trước hệ số ngày 1 | 40/30/45 tick | 75/60/60 tick |
| Bán kính thoát đuổi | 16 | 23, luôn lớn hơn bán kính phát hiện |
| Uy tín khách thường | +0.02 | +0.06 |
| Hẹn đúng giờ | +0.10 | +0.16 |
| Món được chuộng | không cộng riêng | +0.03 |
| Món khác nhau ngày 5 | 3 | 4 |
| Giá oxy cấp 1/2 | 200/400 | 95/165 |
| Giá sức bền cấp 1/2 | 250/500 | 80/145 |

Giá và thời gian từng món được tính từ công thức, chất lượng sống, tuổi món đã nấu, hệ số phục vụ và lật cá. Các con số nằm trong live-features-v41.json, kế thừa dữ liệu v4 qua bộ nạp. Kiểm thử xác nhận dữ liệu v4 giữ nguyên.

## 6. Economy và progression

Boa tăng thêm 4/8/12 điểm phần trăm ở uy tín 3.30/3.75/4.20 khi đáp ứng điều kiện giao sớm. Bảng chuẩn bị giải thích các mốc. Uy tín tối đa 5.00.

Ba kết thúc lần lượt cần 4.20 uy tín và lãi 600, 3.10 uy tín và lãi 80, hoặc thử lại. Lãi trừ phí và duy trì, chưa trừ mua tài sản. Tiền trong ví đã trừ mua thiết bị và chỉ trả phần duy trì có thể trả.

Nâng cấp có hiệu lực từ ngày sau, giữ nguyên giới hạn kiểm tra mua. Sức bền bảo vệ thêm một hoặc hai nguyên liệu khỏi mỗi lần va chạm. Bình oxy tăng 30 lên 45 rồi 60 giây. Sáu lượt ghép cặp đã thử, chưa chứng minh hoàn vốn cho mọi nâng cấp. Bản này có chơi lại seed 1 và 7 sau khi kết sổ, tải báo cáo lượt chơi và hồ sơ tách phiên bản.

## 7. UI/UX

Bảng trước ngày có lời thoại, dự báo, ghe mua cá, chi phí, mốc boa và mục tiêu. Bến chốt mẻ có tin đồn, kho tươi, menu khả thi và preview xác nhận một lần. Ca tối hiện bàn phù hợp với món trên tay, deadline, cảnh báo sắp hết giờ và tuổi món. Cuối ngày giải thích phí, duy trì, khoản thiếu, uy tín và kết quả hẹn.

Đã kiểm tra chín trạng thái thật được chụp từ bot di chuyển vật lý. Có thêm kiểm tra modal giỏ dừng đồng hồ, chọn món khi dừng, báo đánh hụt mặt nước, xuất report và năm màn ở 390×844. Không có lỗi JavaScript, HTTP hoặc tràn ngang trong lượt kiểm tra đó. Chưa có phép đo FPS trên điện thoại thật.

## 8. Tái sử dụng v2/v3 và đồ họa

Giữ hệ thống Streams, ID, kho cá thể, độ tươi, cá sấu, va chạm, bếp, lật cá, quầy, bàn và checkpoint. Port lịch con nước từ high-tide.json, sửa loài sinh theo độ sâu. Dùng lại chuông bếp acoustic và thêm hiệu ứng âm thanh theo sự kiện, có mute, âm lượng, giới hạn tần suất và không phát lại sự kiện cũ.

Khôi phục thoại ngắn cho Út Vy, Bà Tư, Dì Sáu, Chú Bảy, Lan và Bé Mai. Thoại mở ngày nhắc kết quả trước, thoại hẹn phân biệt đúng giờ và trễ.

**Đồ họa tiếp tục là Ghibli-inspired Cel-Shaded 3D.** Renderer Three.js giữ mô hình 3D, bóng chia mảng, nét mực màn hình, texture vẽ tay, sông phản chiếu và ánh đèn ấm. Phần tổng hợp trước bị thiếu một nhóm môi trường đã hoàn tất. Bản này khôi phục nhóm đó từ bản bàn giao có checksum. Xem provenance trong proof/v41/visual-provenance.json. Không đổi sang phong cách giao diện dashboard.

## 9. File thay đổi

Danh sách đầy đủ theo Git được lưu tại [changed-files.txt](proof/v41/changed-files.txt). Các nhóm chính gồm rulesets và CLI, campaign/depth/gather/service, live và hồ sơ, v4 UI, renderer môi trường, cấu hình v4.1, thoại, công cụ mô phỏng, kiểm thử và công cụ đóng gói.

## 10. Simulation và playtesting

[Simulation chi tiết](gameplay-v41-simulation.md) gồm 90 lượt trên 15 seed, sáu lượt có nâng cấp và ba phát lại CLI khớp snapshot/end. Kết quả cho thấy đường ven bờ khả thi với lãi thấp, hoạt động cá và hẹn có phần thưởng cao hơn, cả ba kết thúc đều đạt được theo cách chơi tương ứng.

A35 và A36 chưa có dữ liệu người thật. Không tuyên bố đạt 80% hoặc 6/8. Đã có [quy trình thử](playtest-v41.md), CSV ẩn danh, công cụ phân tích, /report gồm seed, lịch sử từng ngày, quyết định, lần bắt/giao đầu tiên và thống kê lý do đánh hụt.

## 11. Hình minh họa

### Sông 3D cel-shaded
![Sông ban ngày](proof/v41/v41-river.jpg)

### Chuẩn bị, thoại và kinh tế
![Chuẩn bị](proof/v41/v41-morning-1.jpg)

### Bến chốt mẻ
![Bến](proof/v41/v41-landing.jpg)

### Chọn món dừng đồng hồ
![Chọn món](proof/v41/v41-cook-picker.jpg)

### Phục vụ trong quán
![Ca tối](proof/v41/v41-hand.jpg)

### Kết quả năm ngày
![Kết sổ](proof/v41/v41-finished.jpg)

### Màn hình hẹp
![Sổ quán điện thoại](proof/v41/v41-shop-mobile.jpg)

## 12. Regression testing

461 unittest chạy thành công, bốn bài được bỏ qua theo điều kiện môi trường. 47 kiểm thử Node thành công. Kết quả cuối được lưu tại proof/v41/pre-push-check.txt, final-node.log, v41-browser-results.json và replays.json. Script pre-push kiểm tra unittest, cùng seed cùng byte ở gather/quan/day và mã thoát 2 cho input sai. Node kiểm tra model, trình tự poll/lệnh, preview, save status, dissolve, phản hồi v4.1 và giới hạn âm thanh. Browser kiểm tra giao diện thật bằng Chromium headless có WebGL. Phép đo bổ sung v4.1.1 xác nhận renderer ANGLE D3D11 trên NVIDIA RTX 3060 Laptop, xem báo cáo cập nhật để biết phạm vi và số liệu.

Gói Windows được dựng bằng runtime CPython 3.11 đã có trong thư viện local. Đã chạy server bằng Python trong thư mục gói, nạp trang và xuống sông trong Chromium. Gói có script Choi Cho Noi.cmd, mã game, asset, contract, license runtime và hướng dẫn.

## 13. Giới hạn còn lại

- A35/A36 và cảm giác vui, độ dễ đọc trên thiết bị thật còn cần playtest người thật.
- Chưa có benchmark GPU điện thoại và chưa chứng minh hoàn vốn riêng cho mọi thiết bị trong năm ngày.
- Endless, công thức mở vĩnh viễn, nhiệm vụ dài và trang trí quán tồn tại qua chiến dịch được để ngoài bản này. Hai thử thách seed đã có thể chơi lại và xuất báo cáo.
- Mô phỏng có thông tin đầy đủ. Không suy kết quả bot thành tỷ lệ thành công của người mới.
- Đây là bản thử nghiệm gameplay đã kiểm thử tự động và trực quan trên Windows. Kiểm tra trên nhiều cấu hình phần cứng vẫn cần thiết trước phát hành rộng.

Chủ dự án tự mở và merge pull request. Bản bàn giao không tự tạo hoặc merge PR.

Bản sửa giao diện và độ trễ tiếp theo được bàn giao ở [v4.1.1](v411-ui-performance-fix.md).
