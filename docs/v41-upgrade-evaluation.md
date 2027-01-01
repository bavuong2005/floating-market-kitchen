# Đánh giá từng nâng cấp trong chiến dịch v4.1

Đợt kiểm ngày 1 tháng 1 năm 2027 bổ sung phần còn thiếu trong [kiểm kê nghiệm thu](v41-completion-audit.md). Không đổi luật, giá, save hoặc gói v4.1.2.

## Phương pháp

69 chiến dịch vật lý trên seed 1, 7, 42, gồm 54 cặp so sánh và các lượt đối chứng. Mỗi lượt mua đúng một loại nâng cấp qua `shop.buy`, sớm nhất khi đủ tiền và vẫn để dành chi duy trì ngày kế tiếp. Không cấp tiền, kho, dịch chuyển nhân vật, đổi luật hoặc sửa đồng hồ.

- Phối hợp hoạt động, lần lượt chỉ dùng B1 hoặc B2, thử riêng sáu loại cấp 1. Tổng 42 chiến dịch, gồm sáu đối chứng và 36 lượt có mua.
- Lặn sâu, dùng B2, thử riêng oxy và sức bền cấp 1. Tổng chín chiến dịch, ba đối chứng và sáu lượt có mua.
- Phối hợp và lặn sâu, dùng B2, mua tới cấp 2 oxy hoặc sức bền. Tổng 18 chiến dịch, sáu đối chứng và 12 lượt có mua. Giá đầu tư cấp 2 gồm cả cấp 1.

`PhysicalPolicy` có thêm tùy chọn bếp ưu tiên. Mặc định B2 được giữ nguyên. Công cụ `evaluate_upgrades_v41.py` ghi ngày mua, cấp thực đạt, tiền đầu tư, lãi kinh doanh, tiền trong ví, uy tín, số phần giao, thời gian nấu và nguyên liệu bị mất. Tất cả trường hợp dự kiến mua đều mua được tới cấp mục tiêu. Các lượt B2 không mua vẫn khớp lợi nhuận và uy tín của ma trận v4.1 cũ.

Bot nhìn toàn bộ trạng thái và phản ứng đều. Một số hành động thay đổi sau mua đồ vì bot đọc năng lực hoặc tình trạng hiện tại. Đây là so sánh cùng chính sách quyết định, không phải phát lại cùng từng phím. Không suy kết quả thành tỷ lệ thành công hoặc cảm giác của người chơi.

## Kết quả cấp 1

Các khoảng dưới là chênh lệch với lượt cùng seed, chính sách và bếp không mua đồ. Lãi kinh doanh chưa trừ đầu tư. Tiền trong ví đã trừ đầu tư. Phối hợp B1/B2 có cùng khoảng kết quả trừ hàng tủ giữ tươi.

| Nâng cấp | Giá | Chênh lãi kinh doanh | Chênh ví cuối đợt | Điều quan sát được |
|---|---|---|---|---|
| Giỏ rộng | 95 | −33 tới +189 | −128 tới +94 | Tăng sức chứa có thể đổi mẻ mang về và thực đơn. Có seed thu hồi vốn, có seed không. |
| Tủ giữ tươi, B1 | 100 | +41 tới +69 | −59 tới −31 | Tăng thu nhập trong cả ba seed nhưng chưa bù đủ giá mua. |
| Tủ giữ tươi, B2 | 100 | +41 tới +86 | −59 tới −14 | Kết quả thu nhập cao hơn đối chứng, vẫn chưa hoàn vốn trong mẫu này. |
| Bếp nhanh, dùng B1 | 115 | 0 | −115 | Tổng thời gian nấu giảm 26–28,4 giây qua chiến dịch. Bot đều giao được cùng số phần nên chưa chuyển thời gian tiết kiệm thành tiền. |
| Bếp nhanh, dùng B2 | 115 | 0 | −115 | Không tác động B2, đúng mô tả nâng cấp chỉ áp dụng B1. |
| Bàn êm | 65 | 0 | −65 | Bot đã giao sớm, chưa tận dụng được thời gian khách T1 chờ thêm. |
| Oxy, phối hợp | 95 | −60 tới +116 | −155 tới +21 | Bot thay cách đuổi cá khi lượng oxy còn lại khác. Không có lợi ích tài chính đồng đều. |
| Oxy, lặn sâu | 95 | −260 tới 0 | −355 tới −95 | Cùng chính sách bot chưa tận dụng chuyến lặn dài hơn để tăng lợi nhuận. |
| Sức bền, phối hợp | 80 | −3 tới 0 | −83 tới −80 | Một seed giảm một nguyên liệu bị mất, chưa làm tăng ví. |
| Sức bền, lặn sâu | 80 | 0 | −80 | Một seed giảm một nguyên liệu bị mất, phần được giữ chưa tạo thêm doanh thu. |

## Kết quả cấp 2

Oxy tổng giá 260, sức bền tổng giá 225. Trong mẫu phối hợp, oxy cấp 2 có cùng chênh lệch lãi với cấp 1 và ví thấp hơn đối chứng 144–320 tiền. Trong mẫu lặn sâu, ví thấp hơn 260–520 tiền.

Sức bền cấp 2 giảm hai nguyên liệu mất ở seed 7 lặn sâu. Cả ba seed lặn sâu vẫn có cùng lãi kinh doanh với đối chứng và ví thấp hơn 225 tiền. Lượt phối hợp có ví thấp hơn 225–228 tiền. Chưa quan sát được doanh thu bổ sung đủ bù đầu tư cấp 2.

## Quyết định

Giữ giá và luật hiện tại trong gói v4.1.2. Phép thử đã xác nhận lợi ích vận hành cụ thể của bếp B1 và bảo vệ hàng, đồng thời cho thấy hoàn vốn phụ thuộc cách dùng và tình huống. Không dùng riêng số tiền cuối của bot này để cắt giá hoặc tuyên bố mọi món đồ vô ích.

Không hướng dẫn mua tất cả. Người chỉ dùng B2 không hưởng lợi nâng B1, người luôn giao T1 sớm chưa cần thêm thời gian chờ, và đồ mua muộn có ít ngày phát huy hơn. Tủ giữ tươi có thu nhập bổ sung trong mẫu thử. Giỏ và oxy có kết quả khác nhau theo seed. Cấp 2 chưa có bằng chứng hoàn vốn trong các lượt đã chạy.

Yêu cầu về giá trị cảm nhận và thời điểm mua vẫn cần quan sát người chơi thật, đặc biệt lịch dùng hai bếp song song, giao T1 gần hạn và một chuyến lặn chủ động tận dụng oxy. Báo cáo này hoàn tất phép đo tách từng loại trong các chính sách đã nêu, không đóng nghiệm thu toàn bộ giá trị nâng cấp.

## Kiểm thử và tái hiện

Bốn bài kiểm mới xác nhận đối chứng không mua, chỉ mua đúng loại, giữ tiền duy trì, hiệu lực ngày sau, từ chối tham số sai và tách chênh lợi nhuận với chênh ví. Ba bài kiểm bổ sung cho Ghe Dì Sáu xác nhận chỉ thưởng cá thực bán, giới hạn hai con, biên giờ chợ, hàng hỏng và hàng đã giữ không thể bán. Không đổi mã mô phỏng.

Chạy từ thư mục dự án với PYTHONPATH gồm `tests` và thư mục hiện tại.

```powershell
python3 -m tools.evaluate_upgrades_v41 --seeds 1,7,42 --policies mixed --stoves B1,B2 --out dist/qa/upgrades-mixed.json
python3 -m tools.evaluate_upgrades_v41 --seeds 1,7,42 --policies deep --stoves B2 --upgrades oxygen,hp --out dist/qa/upgrades-deep.json
python3 -m tools.evaluate_upgrades_v41 --seeds 1,7,42 --policies mixed,deep --stoves B2 --upgrades oxygen,hp --level 2 --out dist/qa/upgrades-level2.json
```

Dữ liệu đầy đủ ở [proof/v41-upgrades](proof/v41-upgrades/), với `human_results` bằng null. Gói Windows vẫn là bản v4.1.2 đã kiểm tra ở commit `704cefc`.
