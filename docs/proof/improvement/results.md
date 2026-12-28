# Kết quả nâng cấp Quán Ăn Chợ Nổi

Ngày kiểm tra 28/11/2026. Python 3.11.9, Windows, Edge headless qua CDP. Workspace đầu lượt có nhiều tệp chưa được Git theo dõi, HEAD chưa cung cấp commit baseline. Save QA dùng đường dẫn riêng trong thư mục này.

## Những gì đã thay đổi

- Hạt và chữ nổi chạy theo thời gian, có chuyển đổi đơn vị theo tỉ lệ cảnh. Rung giới hạn vào thế giới. Phản hồi bắt, hụt, mất máu, món chín và tiền boa có vị trí tương ứng. Sự kiện đầu ca được phát và snapshot chồng lặp được khử theo số lần xuất hiện.
- HUD hai hàng cao 72 px, giỏ sát đáy, quán có thêm diện tích cho nhà nổi. Bảng kho mở bằng nút Kho. Bong bóng món có mã bàn hoặc tên khách, chọn vị trí tránh nhãn khác. Phím hướng và Enter chọn được món trong bếp.
- Ghim món từ đầu ngày, thấy giá và nguyên liệu thiếu. Dự trù chia nguyên liệu dùng chung theo thứ tự món, giữ nguyên kho thật. Snapshot live cung cấp kho rảnh và các món đã nấu.
- Chuông B1/B2 có cao độ khác nhau, các chuông gần nhau cách tối thiểu 70 ms. Có gợn mặt nước, bọt lặn và hơi nồi. Thông số ở presentation.json. Âm nhạc dùng hệ thống chiptune hiện có.
- Ca có nguyên liệu lẻ nhưng chưa đủ bất kỳ công thức nào được chọn cháo hoặc đóng sớm. Lỗi này được phát hiện tại ngày 3 của lượt live, có test hồi quy riêng.

## Kiểm tra tự động và tương thích

Bộ cuối chạy 190 test, 186 đạt và 4 bỏ qua theo điều kiện của bộ hiện có. Một bài trong test_day_mode.py bỏ qua khi hợp đồng đã có khóa v1.1. Ba bài trong test_quan_p2.py dành cho giới hạn kho trước v1.1 bỏ qua vì hợp đồng hiện tại đã hỗ trợ các nguyên liệu đó. Pre-push-check đạt, đầu ra gather 111279 byte và quan 39402 byte lặp cùng seed giống nhau, tham số ticks âm trả mã 2. Đã compileall và dựng ZIP Windows bằng runtime 3.11.

tools/check_web.cjs kiểm tra đủ thẻ script đóng, cú pháp mọi script dự án, JSON cấu hình, đuôi sự kiện chồng lặp, sự kiện trùng cùng tick, chuyển động 30/60/120 Hz, kho dùng chung và giới hạn nhãn. Máy không có node trong PATH, bài này được thực thi bằng Node REPL với vm.Script và assert của Node.

Headless v2 năm ngày seed 7, 120000 tick có SHA-256 trước/sau cùng là `7ddfd4b615e9aad748db17bcf9d2124ed3710e2e7cbf5107e8a868f65397a5e6`. Luật mô phỏng và giá cân bằng v2 giữ nguyên. Các trường dự trù chỉ bổ sung cho HTTP live. Bộ test checkpoint cũ gồm 12 bài đã chạy đạt.

## Input thật và hình ảnh

phase-1/live-actions.json ghi cá sấu cắn, bắt hụt, pause/resume và tín hiệu bus effects có peak 0,0578. phase-2/live-actions.json ghi nấu bằng phím hướng/Enter và kiểm tra DPR 2 ở 1024×576. Các mẫu nấu/giao/dọn khác sử dụng chuột để chọn món.

phase-3/deep-live.json ghi ghim cá lóc nướng trui, chọn tuyến sâu và bắt được một con qua input trình duyệt. phase-3/routes.json so sáu lượt seed 1/7/19 qua bộ điều khiển LiveGame với thời lượng tick mặc định. Các file inputs tương ứng ghi lệnh, bao gồm chọn món thủ công. Đây là phép so chính sách tự động được chạy nhanh theo tick.

Ở seed 1, tuyến bờ gom thêm súng phục vụ bốn suất, nhận doanh thu 170k và boa 40k. Tuyến sâu lấy được đồ đầu tiên ở 0,1 giây và phục vụ ba suất, nhận 130k và 32k. Seed 19, cả hai chính sách gặp cá sấu và phải dùng cháo. Kết quả chưa thay thế đánh giá độ vui của người chơi mới.

phase-4 chứa hai PNG 1280×720, hai ảnh 1024×576 và hai WebM. Clip sông ghi bắt cá và giỏ đổi. Clip quán ghi hai bếp, lật cá, giao Chú Bảy, khách ăn và dọn T1. Đã kiểm tra clip có track VP8/Opus. Đồ họa mẫu dùng atlas đang có và hiệu ứng Canvas. Các asset hàng loạt chưa phát sinh trong đợt này.

## Hiệu năng và gói Windows

Đo mỗi cảnh 60 giây sau 10 giây làm nóng ở 1280×720, DPR 1. Lần đầu cảnh quán bị Edge hạ tần suất khi chạy nền. Đã thêm cờ tắt throttling cho harness QA, đưa trang lên foreground và đo lại. Các JSON performance hiện lưu lượt đo lại.

| Cảnh | CPU vẽ p50 / p95 | Khoảng cách frame p50 / p95 | Poll p50 / p95 |
|---|---|---|---|
| Sông | 0,5 / 1,1 ms | 7,0 / 13,7 ms | 2,9 / 8,3 ms |
| Quán | 0,7 / 1,3 ms | 6,9 / 8,7 ms | 4,0 / 8,9 ms |

Đây là kết quả Edge headless trên máy hiện tại. Mẫu frame được giữ trong bộ đệm giới hạn. phase-5/voice-lifecycle.json xác nhận mười vòng pause/mute, sau khi tắt tiếng một giây còn 0 oscillator mới hoạt động. Các nguồn âm nền dùng chung nằm ngoài tập nguồn nhạc/SFX tạo trong phép thử này.

tools/verify_local_release.py đã giải nén ZIP vào đường dẫn có khoảng trắng, dùng PATH chỉ có Windows/System32. Runtime đóng gói tải được HTML, ba mô-đun JS mới, JSON, PNG, manifest, font và nhạc. Đã bắt một con cá qua HTTP, tạo rồi tiếp tục checkpoint. Kết quả ở phase-5/portable.json.

## Chiến dịch live và giới hạn

Lượt Edge seed 1 dùng phím/chuột, giữ thời lượng mặc định. Đã nhận và hoàn thành món hẹn ngày 2, nhận thưởng 15k. Server được mở lại một lần từ checkpoint đầu ca ngày 3 sau khi sửa ca thiếu nguyên liệu. Chiến dịch đã hoàn tất năm ngày với 1.163 điểm. Sau lần script QA bấm đóng quán cùng lúc chuyển màn ở ngày 5, đã tiếp tục từ checkpoint shop ngày 5 và kiểm tra kết thúc. Báo cáo /report và ảnh tổng kết nằm trong phase-5. Báo cáo cuối giữ đủ số liệu cả năm ngày; log vòng điều khiển cuối chỉ ghi đoạn tiếp tục ngày 5.

Âm sắc chưa được nghe qua loa hoặc tai nghe vật lý. Gói đã thử bằng môi trường PATH sạch trên máy hiện tại. Chưa có lượt thử ở máy Windows độc lập hoặc nhóm người chơi mới. Các phép đo tự động dùng để xác nhận hành vi và ngân sách kỹ thuật.

SHA-256 của ZIP cuối là 70328aef19bff29baf9c1e3cf0001b10febc23b095bc8e4881b68aafb8a8402b.
