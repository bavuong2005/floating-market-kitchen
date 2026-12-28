# AGENTS.md — Quán Ăn Chợ Nổi

## Lệnh

- Chơi: `python3 -m chonoi.live --mode day` rồi mở địa chỉ in ra.
- Test: `PYTHONPATH=tests:. python3 -m unittest discover -s tests -v`. Trên PowerShell, đặt `$env:PYTHONPATH = 'tests;.'` trước khi chạy unittest.
- Headless: `python3 -m chonoi.headless --mode gather --seed 1 --ticks 600 --out out.jsonl`. Có thể đổi mode thành `quan` hoặc `day`.
- Chạy `bash .agents/skills/pre-push-check/check.sh` sau khi sửa code và trước mỗi lần push. Script chạy unit test, so đầu ra headless cùng seed và kiểm tra mã thoát khi đầu vào sai.

## Nhánh và pull request

- **Không commit thẳng lên `main`.** Mỗi tính năng hoặc bản cập nhật hoàn tất nằm trên **một nhánh riêng**, đặt tên theo loại việc: `feat/<tên-ngắn>`, `fix/<tên-ngắn>`, `docs/<tên-ngắn>`, `refactor/<tên-ngắn>`.
- Commit xong trên nhánh thì **push nhánh đó** (không push `main`), rồi chủ dự án tự mở pull request để merge vào `main`. Việc tạo và merge PR là thao tác của chủ dự án, không tự làm.
- Một nhánh = một việc. Xong việc thì để nguyên nhánh cho PR, không gộp thêm việc khác vào.
- Trước khi push, chạy `bash .agents/skills/pre-push-check/check.sh`.

## Quy ước

- Luật chơi ở `chonoi/sim/`, giao diện ở `chonoi/web/`, thông số ở `game.contract.json` và dữ liệu. Đọc thông số từ dữ liệu thay vì hard-code trong luật.
- Dùng `Streams` trong `chonoi/rng.py` cho số ngẫu nhiên. Giữ mô phỏng độc lập với đồng hồ hệ thống.
- Dùng `IdAllocator` để cấp ID và `ids.sort_by_id` để sắp thực thể.
- Kiểm tra tương thích CLI, sự kiện và schema kho khi thay đổi khung mô phỏng. Tài liệu tham chiếu ở `docs/contracts/` và `specs/`.
- Chọn món thủ công chỉ dùng trong lượt chơi trình duyệt. `live.py` trả menu bếp qua `/state`, còn `POST /cook` kiểm tra lại nguyên liệu và vị trí trước khi bắt đầu nấu.
- `live.py` đọc `fish_per_catch` từ `chonoi/live-features.json` để mỗi sprite cá bắt được cho một con trong lượt chơi trình duyệt. Headless dùng sản lượng theo hợp đồng.
- Ruleset `cho-noi-v2` đọc từ `live-features.json`, dùng kho cá thể và được bật trong live. Headless chỉ bật bằng `--ruleset cho-noi-v2`; mặc định vẫn dùng hợp đồng cũ.
- Hồ sơ checkpoint là JSON có phiên bản, checksum và bản dự phòng, giữ tham chiếu sim/RNG/ID. Kiểm tra bằng `python3 -m unittest discover -s tests -p test_vision_campaign.py -v` sau khi đổi schema hoặc luật ngày.
- Gói Windows được dựng bằng CPython 3.11 với `python3 tools/build_local_release.py`, xuất `dist/ChoNoi-Windows.zip`.
