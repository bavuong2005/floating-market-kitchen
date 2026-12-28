# Ruleset chiến dịch và hồ sơ lưu

## Chạy

```sh
python -m chonoi.live --mode day --days 5
python -m chonoi.headless --mode day --days 5 --ruleset cho-noi-v2 --seed 7 --ticks 120000 --out campaign.jsonl
python -m unittest discover -s tests -p test_vision_campaign.py -v
python tools/build_local_release.py
```

Live đọc `live-features.json` và dùng `cho-noi-v2`. Headless mặc định dùng hợp đồng cũ. Cờ ruleset tạo bản sao tuning, bật kho cá thể, hành vi cá, nâng cấp và các quy tắc quán của v2. Các lựa chọn menu/nấu thủ công có API Python và HTTP riêng. Bộ kiểm tra gọi cùng các hàm luật để xác nhận thao tác.

Thông số mới nằm trong `vision` của `chonoi/live-features.json`. Nội dung truyện nằm trong `chonoi/vision-story.json`. Sửa dữ liệu cần khởi động lại server.

## Checkpoint

Hồ sơ mặc định nằm ở `%LOCALAPPDATA%/ChoNoi/campaign.json` trên Windows. Có thể chỉ định `--save đường-dẫn.json` để thử độc lập. Scenario CLI không tự dùng hồ sơ mặc định.

Game lưu đầu lượt, khi chuyển pha và sau khi mua nâng cấp. Đóng giữa ca sẽ trở về checkpoint đầu ca. Menu có nút Tiếp ngày và yêu cầu xác nhận khi ghi đè bằng lượt mới.

Hồ sơ có `save_version`, dấu vân tay của tuning/ruleset, nhãn ngày/pha/tiền, đồ thị trạng thái và checksum. Các đối tượng được phục hồi từ danh sách lớp đã định sẵn. Có giữ tham chiếu chung giữa ví ngày và Shop, giữa sim con và RNG/ID, giữa món ở bếp/quầy và đơn đang phục vụ.

Ghi qua tệp tạm, flush/fsync rồi thay thế. Bản trước đã kiểm checksum được giữ dưới đuôi `.backup`. Nếu tệp chính hỏng, thử bản dự phòng. Phiên bản hoặc tuning khác được báo rõ, giữ tệp cũ để khôi phục với đúng bản game. Chưa có dữ liệu phát hành ở phiên bản save cũ để migrate.

## API mới

| API | Dữ liệu | Điều kiện |
|---|---|---|
| POST /resume | object rỗng | Phiên ở màn chờ hoặc đã pause |
| POST /menu | `{"dishes":["ca_loc_nuong_trui","goi_bong_sung"]}` | Trước mở ca, đủ nguyên liệu và không quá số ô |
| POST /discard | `{"item_id":"I1"}` | Gather đang chạy, đúng ID còn trong giỏ |
| POST /focus | object rỗng | Tab đang điều khiển thả phím và pause |
| POST /heartbeat | object rỗng | Gia hạn quyền điều khiển của tab |
| GET /report | | Thống kê local, seed, ruleset, kết quả ngày |

Client gửi `X-Chonoi-Client` để tránh hai cửa sổ cùng điều khiển, và `X-Chonoi-Action` để nhận lại kết quả yêu cầu đã thành công. Các POST được xử lý lần lượt. Khi tab mất liên lạc, server thả input và pause sau thời hạn ngắn. Các đồng hồ này chỉ điều phối live, kết quả sim vẫn dựa trên tick và Streams.

## Quy tắc v2

- Một lần bắt cho một cá thể với độ tươi riêng.
- Cá lóc chậm, cảnh giác, lao tránh rồi nghỉ theo thông số dữ liệu.
- Cá mới sinh giữ khoảng cách với người chơi.
- Menu chọn tối đa ba món. Số phần trên thẻ là khả năng tối đa của từng công thức, kho chung được giữ theo từng đơn thật.
- Nguyên liệu của Món hẹn được bảo vệ trước khi khách ngồi. Món nấu trước phù hợp có thể gắn vào đơn.
- Thùng lạnh giữ bốn cá thể theo thứ tự ID, tự chuyển sang nguyên liệu tiếp theo khi cá thể cũ được dùng. Hao tươi giảm một nửa, tính bằng đơn vị nguyên theo tick.
- Giỏ rộng áp dụng ngày sau. Bếp cải tiến rút thời gian B1 còn 80%.
- Cá lóc nướng có một cửa sổ lật cá. Bấm đúng thêm boa, bỏ lỡ vẫn ra món thường.
- Món để quá thời gian giữ ấm làm giảm phần boa. Tiền món đã khóa vẫn được giữ.
- Chú Bảy và Dì Sáu có ngoại hình, món thích, kiên nhẫn và tên riêng. Mỗi người ghé tối đa một lần một ca đủ điều kiện. Được thanh toán mới được ghi vào phản hồi ngày sau.

## Gói Windows

`dist/ChoNoi-Windows.zip` chứa game, asset/font, CPython 3.11, thư viện chuẩn và giấy phép runtime. Giải nén rồi mở `Choi Cho Noi.cmd`. Launcher mở cổng local ngẫu nhiên và trình duyệt, in địa chỉ để có thể mở lại.

Đóng launcher bằng Ctrl+C sau khi chơi. Hồ sơ ở thư mục người dùng nên giữ được khi thay thư mục cài hoặc giải nén bản mới.

Kiểm tra gói tối thiểu cần chạy runtime từ thư mục khác và PATH không có Python, sau đó thử HTTP, asset và save bằng chính runtime đó. Việc thử trên máy Windows sạch và người chơi mới là các phép thử riêng, cần ghi đúng điều kiện khi nghiệm thu.
