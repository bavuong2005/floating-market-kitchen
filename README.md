# Quán Ăn Chợ Nổi

Game Full 3D trên trình duyệt (WebGL / Three.js offline). Theo chân Út Vy đi hái rau, lặn bắt cá ban ngày và mở quán nhà nổi phục vụ khách buổi tối. Dùng tiền kiếm được để nâng cấp cho ngày tiếp theo.

## Chơi

Cần Python 3, dùng thư viện chuẩn. Chạy từ thư mục gốc:

```sh
python3 -m chonoi.live --mode day
```

Mở địa chỉ in ra trong trình duyệt. Dùng WASD để di chuyển, E để tương tác, Space để bắt cá, Shift+R để chơi lại sau khi xác nhận, Esc hoặc P để tạm dừng. Bơi tới bến rồi bấm E để bàn giao. Có thể chạy riêng phần thu thập với `--mode gather` hoặc phần quán với `--mode quan`.

## Phát triển

Sau khi sửa `game.contract.json` hoặc `chonoi/live-features.json`, dừng và chạy lại máy chủ live để nạp thông số mới. Tải lại trang chỉ kết nối lại với máy chủ hiện tại.

- Chiến dịch 5 ngày: `python3 -m chonoi.live --mode day --days 5`.
- Live dùng ruleset `cho-noi-v2`, có lưu đầu pha và nút Tiếp tục. Hồ sơ Windows ở `%LOCALAPPDATA%/ChoNoi/campaign.json`. Đóng giữa ca sẽ bắt đầu lại từ checkpoint.
- Trước ca tối, chọn tối đa ba món từ nguyên liệu mang về. Khách gọi theo menu, quầy giữ món, E lật cá khi bếp báo.
- Nâng cấp giỏ, thùng lạnh và bếp có hiệu lực từ ngày sau. Bấm một ô giỏ để thả nguyên liệu có xác nhận.
- Luyện quán với kho mẫu: `python3 -m chonoi.live --mode quan --practice --seed 1`.
- Luyện lặn: `python3 -m chonoi.live --mode gather --practice --seed 1`.
- Phím **V** mở cài đặt âm lượng và giảm chuyển động. Trong quán, dùng **E** ở quầy để đặt món hoặc lấy món. Nếu có hai món, dùng chuột hoặc phím **1/2** để chọn.

```sh
PYTHONPATH=tests:. python3 -m unittest discover -s tests -v
python3 -m chonoi.headless --mode day --seed 1 --days 1 --ticks 30000 --out out.jsonl
python3 -m chonoi.bench --seed 42 --duration 30 --out bench.json
python3 -m chonoi.soak --seed 7 --days 1 --out soak.json
```

Trên PowerShell, dùng `$env:PYTHONPATH = 'tests;.'` trước lệnh unittest. Dùng `python` nếu đó là tên lệnh Python trên máy.

Headless mặc định giữ luật hợp đồng. Thêm `--ruleset cho-noi-v2` để kiểm tra luật mới. Xem [ruleset và checkpoint](docs/vision-ruleset-and-save.md).

Tạo gói Windows bằng `python tools/build_local_release.py` trên CPython 3.11 Windows. Giải nén `dist/ChoNoi-Windows.zip`, mở `Choi Cho Noi.cmd` để chơi mà không cần cài Python.

Luật chơi nằm trong [chonoi/sim](chonoi/sim), giao diện trong [chonoi/web](chonoi/web) và dữ liệu cân bằng trong [game.contract.json](game.contract.json). Xem [hợp đồng mô phỏng](docs/contracts/README.md) và [nguồn thư viện](CREDITS.md).
