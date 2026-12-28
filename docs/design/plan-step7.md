# Plan — Bước 7: Nối v3 vào live + bàn giao UI (US7)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: bước 6
**Spec**: `specs/005-gameplay-v3/spec.md` §US7.
**Đạt khi**: `--ruleset cho-noi-v3` chạy được ở live; `POST /commitment` hoạt động; snapshot v3 đầy đủ; tài liệu bàn giao UI.

## Phạm vi

**Chỉ backend + dữ liệu.** **Không sửa `chonoi/web/`** — thư mục đó thuộc agent khác (`feat/market-characters`), sửa vào sẽ xung đột.

## Việc phải làm

| # | Việc | Tệp |
|---|---|---|
| 7.1 | `--ruleset` cho live + dispatch `apply_v3` | `chonoi/live.py` |
| 7.2 | `POST /commitment` (accept/decline/release) | `chonoi/live.py` |
| 7.3 | Snapshot v3 đầy đủ: `board`, `commitments`, `market`, `customer_type` | `chonoi/sim/*.py` |
| 7.4 | `commitment_skipped`/`market_sold` vào luồng sự kiện live | `chonoi/live.py` |
| 7.5 | Tài liệu bàn giao UI | `docs/design/ui-contract.md` (mới) |
| 7.6 | Test live v3 + endpoint | `tests/test_live_v3.py` (mới) |

## Quyết định kỹ thuật

1. **`--ruleset` cho live**: `choices=("v2","v3")`, mặc định `v2` (giữ hành vi hiện tại). `v3` nạp `live-features-v3.json`.
2. **`POST /commitment`**: body `{action: "accept"|"decline"|"release", id}`. Chỉ khi `phase == "gather"` và `waiting_for_start`. Trả lỗi rõ nếu sai pha.
3. **Snapshot v3**: đã có `board`/`commitments` từ bước 2; thêm `market {open, ticks_left}` (bước 4) và `customer_type` trên mỗi khách (bước 5). Kiểm lại đủ.
4. **`ui-contract.md`**: liệt kê tên trường snapshot, tên sự kiện, endpoint cho Antigravity đọc.

## Ràng buộc
- v2 live giữ nguyên hành vi (mặc định `v2`). **Golden phải PASS.**
- Không sửa `chonoi/web/`. Không bump `SAVE_VERSION`. Không sửa `runner.py`.

## Kiểm chứng
```bash
python3 -m unittest discover -s tests -p test_golden_baseline.py -v
PYTHONPATH=tests:. python3 -m unittest discover -s tests
bash .agents/skills/pre-push-check/check.sh
```
Thử tay: `python3 -m chonoi.live --mode day --ruleset cho-noi-v3 --port 0` mở được; `GET /state` có `ruleset_version: cho-noi-v3`; `POST /commitment` nhận đơn → ví tăng cọc; snapshot có `board`/`commitments`/`market`.

## Rủi ro
| # | Rủi ro | Cách né |
|---|---|---|
| R1 | Live v3 làm vỡ v2 | Mặc định `v2`; test cả hai |
| R2 | Đụng `chonoi/web/` | Không sửa |
| R3 | Endpoint sai pha gây lỗi khó hiểu | Kiểm pha, trả lỗi rõ |
