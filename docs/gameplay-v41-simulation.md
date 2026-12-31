# Mô phỏng gameplay v4.1

## Phương pháp

90 chiến dịch hoàn chỉnh, 15 seed × 6 chính sách. Bot đi bằng input di chuyển, bắt cá, tương tác và lệnh quyết định chuẩn. Không dịch chuyển nhân vật, cấp kho hoặc tăng tiền. Bot nhìn toàn bộ trạng thái, phản ứng đều và biết công thức. Kết quả đo khả năng vận hành của luật. Trải nghiệm con người cần được đo riêng.

Các seed gồm 1, 7, 42, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14. Mỗi lượt có năm ngày. Lãi đã trừ chi phí duy trì được ghi nhận và phí hẹn. Lãi chưa trừ tiền mua nâng cấp. Các lượt chính không mua nâng cấp.

| Chính sách | Lãi thấp nhất | Trung bình | Cao nhất | Khoảng uy tín | Quán quen / Bếp sáng / Thử lại | Số lần trúng cá sấu |
|---|---:|---:|---:|---|---|---:|
| Ven bờ | 117 | 160.5 | 229 | 3.60–3.72 | 0 / 15 / 0 | 0 |
| Lặn sâu | 1121 | 1511.9 | 1921 | 4.08–4.59 | 11 / 4 / 0 | 22 |
| Món được chuộng | 1205 | 1524.5 | 1870 | 4.17–4.80 | 14 / 1 / 0 | 16 |
| Hẹn trước | 993 | 1248.1 | 1444 | 4.51–4.92 | 15 / 0 / 0 | 2 |
| Phối hợp | 985 | 1264.8 | 1541 | 4.21–5.00 | 15 / 0 / 0 | 5 |
| Bỏ hoạt động | −300 | −300 | −300 | 2.76 | 0 / 0 / 15 | 0 |

## Đọc kết quả

- Ven bờ có lãi thấp, ít rủi ro và đủ kết thúc Bếp vẫn sáng ở cả 15 seed. Hai phần gỏi mỗi ngày chưa đủ đạt kết thúc cao nhất.
- Lặn sâu và món được chuộng có doanh thu cao hơn, đồng thời chịu va chạm nhiều hơn. Không có một chiến thuật cá đứng đầu ở mọi seed.
- Hoàn thành hẹn và phối hợp hoạt động đạt kết thúc cao nhất ở cả 15 seed với bot có thông tin đầy đủ. Đây là bằng chứng tính khả thi của chiến dịch.
- Bỏ hoạt động cả năm ngày cho lãi −300, uy tín 2.76 và kết thúc thử lại. Ví luôn dừng ở 0 khi thiếu chi phí.
- Không có lỗi lệnh hoặc lỗi điều hướng trong 90 lượt. Cả ba kết thúc đều xuất hiện trong ma trận.

Dữ liệu theo từng ngày, lượng phục vụ, thời gian cập bến, va chạm và cá bắt được nằm trong [simulation-results.json](proof/v41/simulation-results.json).

## Mốc v4 để đối chiếu

18 lượt v4 trên seed 1, 7, 42 dùng cùng công cụ hiện tại, dữ liệu ở [v4-comparison.json](proof/v41/v4-comparison.json). Lãi ven bờ lần lượt 384/402/398, lặn sâu 486/469/704, món được chuộng 545/569/1120, hẹn 1142/804/1059, phối hợp 853/836/1039. Bỏ hoạt động luôn cho 0 tiền và 3.00 uy tín. Không lượt nào đạt 4.20 uy tín trong mẫu này.

So sánh này là benchmark toàn hệ thống. Nhiều tham số cùng thay đổi, nên không quy toàn bộ chênh lệch cho một sửa đổi. Bot cũng điều chỉnh kế hoạch theo dự báo và giá của từng bộ luật.

## Phát lại qua CLI

Ba trace seed 1, 7, 42 được ghi input và quyết định rồi phát lại bằng chonoi.headless. Snapshot cuối và bản ghi end khớp hoàn toàn. Các lượt lần lượt tốn 59022, 58148 và 59234 tick, gồm thời gian di chuyển, chờ và phục vụ. Kết quả lưu tại [replays.json](proof/v41/replays.json).

## Nâng cấp

Sáu lượt ghép cặp deep/mixed trên seed 1, 7, 42 đã mua tổng 475–485 tiền. Bình oxy tăng thời gian lặn và sức bền giảm mất hàng hoạt động từ ngày tiếp theo. Bot này dùng B2, trong khi nâng bếp tác động B1. Kết quả chưa đủ để khẳng định mọi nâng cấp đều hoàn vốn trong năm ngày. Có lượt mua thiết bị giảm lãi và có lượt tăng lãi. Chi tiết nằm trong [equipment-results.json](proof/v41/equipment-results.json).

| Seed | Chính sách | Lãi không mua | Lãi có mua | Tiền mua thiết bị |
|---|---|---:|---:|---:|
| 1 | deep | 1571 | 1530 | 485 |
| 1 | mixed | 1263 | 1203 | 475 |
| 7 | deep | 1121 | 1121 | 485 |
| 7 | mixed | 1461 | 1547 | 475 |
| 42 | deep | 1780 | 1520 | 485 |
| 42 | mixed | 1247 | 1422 | 475 |

Lãi kinh doanh trong bảng chưa trừ đầu tư, ví cuối lượt đã trừ tiền mua. Đầu tư mua lợi ích vận hành và sức chịu rủi ro. Giá trị cảm nhận của từng nâng cấp còn cần người chơi thật đánh giá.

## Tái hiện

Chạy từ thư mục dự án với PYTHONPATH gồm tests và thư mục hiện tại.


    python3 tools/balance_v41.py --seeds 1,7,42,2,3,4,5,6,8,9,10,11,12,13,14 --out dist/qa/v41-matrix.json
    python3 tools/balance_v41.py --seeds 7 --policies mixed --trace dist/qa/replay-7 --verify-trace --out dist/qa/replay-7-result.json

A35 và A36 chưa được kiểm chứng. Thu dữ liệu theo [playtest-v41.md](playtest-v41.md). Công cụ phân tích không tự sinh dữ liệu người chơi.
