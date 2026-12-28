# Triển khai định hướng mở rộng

Ngày 28/11/2026. Đã triển khai xuyên V0–V7, giữ các phần mở rộng sau V7 ở danh sách định hướng. Bảng dưới phân biệt phần đã chạy và điều kiện kiểm chứng còn thiếu.

## Kết quả theo mốc

| Mốc | Kết quả triển khai và kiểm tra | Giới hạn |
|---|---|---|
| V0 | Sửa restart thành Shift+R kèm xác nhận. Đồng bộ hướng dẫn. Input được thả khi mất focus, server pause khi mất liên lạc. Ngày 1 đã đi sông và phục vụ bằng phím/chuột thật. | Chưa có người chơi mới ngoài agent tham gia. |
| V1 | JSON checkpoint có phiên bản, checksum, ghi nguyên tử và bản dự phòng. Có Tiếp tục trên menu. Test khôi phục so khớp RNG, ID, ví chung với Shop, đồ và sự kiện. Lượt Edge đã đọc lại checkpoint ở đầu ca sau khi mở server mới. | Checkpoint ở đầu pha và sau mua đồ, đóng giữa ca chơi lại từ checkpoint. |
| V2 | Một loài mẫu là cá lóc có chậm/cảnh giác/lao tránh/nghỉ. Ba dấu mốc sông theo dữ liệu. Bắt hụt có phản hồi, ô giỏ có thả đồ. | Vùng mới hiện là dấu mốc cảnh quan, chưa có địa hình cản đường hoặc camera cuộn. |
| V3 | Menu tối đa ba món chọn từ kho thật. Khách giữ nguyên liệu theo đơn, hai món dùng chung kho không được nhận vượt. Bảo vệ nguyên liệu Món hẹn trước lúc khách ngồi. Có cửa sổ lật cá, món nguội giảm boa. | Thẻ số phần là tối đa của từng món riêng, không phải tổng số phần của cả menu. |
| V4 | Giỏ rộng, thùng lạnh bốn ô, B1 nhanh hơn, đệm T1 có hiệu lực ngày sau. Thùng và đệm có hình. Chú Bảy/Dì Sáu có tên, ngoại hình, món thích và phản hồi ngày sau. | Thùng tự chọn bốn cá thể đầu theo ID. |
| V5 | Có atlas bưng dọc sáu khung, điểm chân chuẩn hóa, sắp che khuất theo chân. Chân dung ba biểu cảm, tốc độ chữ và font dễ đọc. Nhạc có đoạn thưa/dày, audio mẫu quay kèm clip. | Chưa có người nghe bằng tai nghe đánh giá âm sắc và mức âm. |
| V6 | Chiến dịch Edge seed 1 tới Ngày 5, điểm 926, thời lượng gather/quan giữ 180 giây. Có tổng kết và đoạn kết. Đã mua giỏ rộng/thùng lạnh. | Bot ngất và bán cháo ở một số ngày. Đây là kiểm tra hoàn tất luồng, cần người chơi mới để đánh giá cân bằng và độ vui. |
| V7 | Có ZIP Windows kèm CPython 3.11, asset/font, launcher và giấy phép runtime. Runtime đã chạy headless, HTTP và tạo checkpoint từ thư mục tạm với PATH không có Python cài đặt. | Chưa thử trên một máy Windows sạch độc lập. |

## Baseline và lỗi phát hiện

Baseline có chiến dịch 5 ngày, hai bếp/quầy, thoại và atlas. Chưa có hồ sơ chiến dịch, menu chọn theo giỏ hoặc ruleset riêng.

Ba lỗi đã xử lý trong đợt này:

1. README mô tả R về bến nhưng code khởi động lại toàn lượt. Đã chuyển sang Shift+R và xác nhận.
2. E ở bếp có thể tự nấu khi snapshot menu chưa kịp cập nhật. Luồng live hiện yêu cầu chọn món rõ ràng.
3. Tiếp tục từ menu lúc ca đã pause bị từ chối. Đã cho khôi phục checkpoint từ trạng thái đó.

Windows cũng cho phép hai server cùng bind một cổng khi tái sử dụng địa chỉ. Server live hiện chặn tái sử dụng địa chỉ trên Windows để tránh hai phiên cùng phục vụ một địa chỉ.

## Kiểm tra tự động

- 188 bài chạy, 184 đạt và 4 bỏ qua theo bộ test hiện có.
- Hợp đồng headless cũ vẫn tất định, gather 111279 byte và quan 39402 byte với seed 1.
- Ruleset v2 day chạy hai lần seed 7, 120000 tick, cùng byte và hoàn thành 5 ngày ở tick 111000.
- SHA-256 v2 ở lượt kiểm tra đã ghi là `7ddfd4b615e9aad748db17bcf9d2124ed3710e2e7cbf5107e8a868f65397a5e6`.
- Kết quả bộ kiểm tra được lưu ở [vision-checks/pre-push-check.txt](vision-checks/pre-push-check.txt).

## Lượt chơi Edge ở thời gian mặc định

Chạy server seed 1, 5 ngày, không đổi duration trong tuning. Script đọc snapshot để quyết định và điều khiển qua sự kiện bàn phím/chuột của trình duyệt. Khi đủ đồ hoặc cần quay về, bơi về bến và bấm E. Ca tối được đóng sớm bằng luật hiện có nếu đã xong việc.

Lượt đầu Ngày 1 bắt đủ ba cá lóc và sáu bông súng. Sau một lần đóng/mở server để sửa lỗi đã phát hiện, tiếp tục từ checkpoint ca tối. Bảng kết quả Ngày 1 cuối lượt có 7 phần gồm 3 cá nướng, 3 gỏi và 1 cháo dự phòng, doanh thu 310k, boa 68k. Mua thùng lạnh 160k và giỏ rộng 120k. Các ngày sau thử cả nhánh ngất, cháo dự phòng, bỏ lỡ hẹn và tiếp tục tới hết chiến dịch. Không coi kết quả của bot là bằng chứng người mới thấy game dễ hoặc vui.

Các tệp thực tế:

- [Báo cáo tiền và từng ngày](vision-real-campaign-report.json)
- [Nhật ký kiểm tra](vision-real-campaign-log.json)
- [Ảnh kết thúc](vision-ending.png)
- [Tổng kết Ngày 5](vision-summary.png)
- [Cảnh sông Ngày 2](vision-river-day-2.png)

Tái hiện bằng `python -m chonoi.live --mode day --days 5 --seed 1 --port 8896 --save đường-dẫn-hồ-sơ-thử.json`, rồi chạy `docs/proof/verify-vision-campaign.ps1 -GamePort 8896`.

## Cảnh mẫu riêng cho art và thao tác mới

Fixture định nghĩa bối cảnh Ngày 3, có ba nâng cấp đã mua và kho mẫu. Khách tới theo lịch thật. Dùng phím E chọn cá nướng, lật cá trong cửa sổ, lấy món và giao cho Chú Bảy. Dì Sáu tới lượt kế tiếp. Clip có cả kênh nhạc, môi trường và hiệu ứng từ Web Audio.

- [Hai khách quen và thùng lạnh](vision-guests-and-cooler.png)
- [Bố cục 1024×576](vision-restaurant-1024x576.png)
- [Clip có âm thanh](vision-guests-fire-audio.webm)

Tái hiện bằng `PYTHONPATH=. python docs/proof/vision-sample-server.py --port 8898`, rồi `docs/proof/verify-vision-sample.ps1 -GamePort 8898`.

## Phạm vi chưa thể xác nhận thay cho người chơi

Gói `dist/ChoNoi-Windows.zip` có SHA-256 `3d16571e09b57c7c864a44a269bcbf9b8d1c1c76d98d11d3d153ad0da708032a`. PNG chân dung, manifest bưng dọc, font Tiny5 và chiptune đã được yêu cầu qua HTTP bằng chính runtime trong gói.

Các vòng thử với 3–5 người mới, nghe tai nghe/loa laptop và thử máy Windows sạch cần có người hoặc thiết bị tương ứng. Đợt này chỉ có kiểm tra tự động và Edge trên máy phát triển. Các đề xuất sau V7 như thời tiết, chợ sáng, nhiều người chơi và thế giới rộng vẫn là hướng mở rộng trong tài liệu thiết kế.
