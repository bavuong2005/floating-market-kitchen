# Kiểm tra bản local M2–M6

| Mốc | Đã thực hiện | Còn kiểm tra |
|---|---|---|
| M2 | Edge xác nhận hai bếp nấu song song, pause giữ cả hai bộ đếm, chọn đúng ô quầy, giao sai bàn giữ món và giao đúng bàn được. Live thử quầy đầy, bấm lặp, giải phóng món gắn với khách rời đi, Món hẹn đợi bàn sạch, thành công bằng món nấu trước, thiếu hàng và bỏ qua. Seed 1, thưởng 15k trên món giá 60k. | Các nhánh quầy đầy và Món hẹn đợi bàn sạch được kiểm tra bằng test mô phỏng live. |
| M3 | Edge có tín hiệu nhạc ở cả hai pha. Kênh Nhạc im lặng sau khi tắt tiếng, phụ đề giao món vẫn hiện và tải lại giữ tùy chọn. Hai sự kiện chuông cùng tick phát ra tín hiệu với đỉnh 0,086, mỗi bếp hiện một phụ đề dù nhận lại cùng hai sự kiện. | Chưa nghe bằng tai nghe để cân mức âm. |
| M4 | Ảnh PNG và clip 1280×720 từ live seed 1. Kiểm thêm bố cục 1024×576. Clip sông có bắt cá, clip quán có lấy món, giao nhầm, giao đúng và dọn bàn. | Dáng bưng món đi dọc dùng sprite bưng hiện tại. |
| M5 | Edge đi hết 5 ngày bằng chuột và bàn phím ở seed 7, nhận Món hẹn ngày 2, bỏ qua ngày 3, đóng ca giỏ rỗng và đối chiếu bảng tiền 0k. Fixture rút buổi sáng còn 1,5 giây. Mô phỏng live thử seed 1, 7, 33 và kiểm tra nâng cấp đệm ghế có hiệu lực ngày sau. | Chiến dịch Edge dùng nhánh giỏ rỗng. Báo cáo M1 có lượt phục vụ Ngày 1. |
| M6 | Unit test 171 đạt, 4 bỏ qua. Headless gather/quan/day giữ đầu ra giống từng byte. Edge đã thử mất mạng rồi kết nối lại, pause/resume, chơi lại và tải lại với atlas phụ bị thiếu. Đo 3,5 giây khi ghi clip 1280×720 trên Intel Core i7-12700H, sông 127 FPS và quán 143 FPS trong một lượt. | Chưa đo trên Firefox vì môi trường kiểm tra không có Firefox. |

## Ảnh và video từ Edge

| Cảnh | PNG 1280×720 | PNG 1024×576 | Clip |
|---|---|---|---|
| Sông | [PNG](m4-river-1280x720.png) | [PNG](m4-river-1024x576.png) | [WebM](m4-river-1280x720.webm) |
| Quán | [PNG](m4-restaurant-1280x720.png) | [PNG](m4-restaurant-1024x576.png) | [WebM](m4-restaurant-1280x720.webm) |
| Ngày 5 | [Tổng kết](m5-campaign-summary.png) | | |

## Chạy lại hai cảnh mẫu

```sh
python -m chonoi.live --mode gather --seed 1 --scenario docs/proof/m4-river-scenario.json --port 8881
python -m chonoi.live --mode quan --seed 1 --scenario docs/proof/m4-restaurant-scenario.json --port 8882
```

Để chạy cả kịch bản nghiệm thu Windows, mở thêm hai server sau rồi chạy script PowerShell từ gốc dự án. Dùng `PYTHONUTF8=1` nếu terminal Windows dùng bảng mã cũ.

```powershell
$env:PYTHONPATH = "."
python docs/proof/run-acceptance-campaign.py
python -X utf8 -m chonoi.live --mode quan --seed 1 --scenario docs/proof/m2-two-stoves-scenario.json --port 8884
./docs/proof/check-live-visuals.ps1 -CampaignPort 8883 -PracticePort 8884
```

Trong cảnh sông, bấm **Vào chơi ngay**, rồi dùng **Space** khi cá vào tầm. Trong cảnh quán, đứng gần B2 rồi bấm **E** để lấy món chín. **V** mở cài đặt âm lượng.

Hai cảnh dùng các atlas trong `chonoi/web/assets/`. Các tệp JSON bên cạnh PNG chứa tọa độ sprite.

Sau khi chủ dự án duyệt hai cảnh mẫu, bổ sung `dishes-atlas.png` (bốn món còn thiếu) và `vy-steps-atlas.png` (sáu khung đi ngang và bưng món). Đã thấy hình gỏi bông súng từ atlas mới hiển thị trên đơn gọi trong cảnh quán live. Kiểm tra tự động xác nhận kích thước PNG, tọa độ manifest và mười lượt gọi vẽ sprite.

`vy-service-atlas.png` bổ sung chu kỳ đi lên, dáng đi xuống với đổi chân bằng đối xứng và hai dáng thao tác ở bàn. Kiểm tra JavaScript xác nhận sự kiện `served` và `table_cleaned` chọn đúng sprite theo phía bàn. Kịch bản Edge ghi hai thao tác trong clip quán.

## Chạy lại kiểm tra headless

```sh
bash .agents/skills/pre-push-check/check.sh
python -m chonoi.headless --mode day --days 5 --seed 1 --ticks 120000 --out day.jsonl
```

Dòng cuối có `reason: "days_complete"` và `days_completed: 5`. SHA-256 của hai lượt chạy là `8a4f9282b5eee42b8dc1790c542e135a68e8b617d0b328841a1f11a9024d2684`.
