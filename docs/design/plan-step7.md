# Plan — Bước 7: Nối v3 vào live + bàn giao UI (US7)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: bước 6
**Spec**: `specs/005-gameplay-v3/spec.md` §US7.
**Đạt khi**: `--ruleset cho-noi-v3` chạy được ở live; `POST /commitment` hoạt động; snapshot v3 đầy đủ; tài liệu bàn giao UI.

## Phạm vi

**Chỉ backend + dữ liệu.** **Không sửa `chonoi/web/`** — thư mục đó thuộc agent khác (`feat/market-characters`), sửa vào sẽ xung đột.

## Điểm vào thật trong `live.py`

| Chỗ | Dòng | Việc |
|---|---|---|
| `LiveGame.__init__` | 54-55 | `if (features or {}).get("vision"): tuning = apply_vision(...)` → dispatch theo `ruleset_version` |
| `do_POST` | 578 | thêm nhánh `/commitment` |
| `main` args | 703-712 | thêm `--ruleset` |
| `FEATURES_PATH` nạp | cuối `main` | chọn `live-features.json` hay `live-features-v3.json` |

## Việc phải làm

| # | Việc | Tệp |
|---|---|---|
| 7.1 | `--ruleset {v2,v3}`, mặc định `v2`; v3 nạp `live-features-v3.json` | `chonoi/live.py` |
| 7.2 | `LiveGame.__init__`: dispatch `apply_ruleset` (v2→`apply_vision`, v3→`apply_v3`) | `chonoi/live.py` |
| 7.3 | `POST /commitment` body `{action, id}`, action ∈ accept/decline/release | `chonoi/live.py` |
| 7.4 | Snapshot v3 đầy đủ: `board`, `commitments`, `market`, `queue`, `customer_type` | `chonoi/sim/*.py` (kiểm lại) |
| 7.5 | Tài liệu bàn giao UI | `docs/design/ui-contract.md` (mới) |
| 7.6 | Test live v3 + endpoint | `tests/test_live_v3.py` (mới) |

## Chi tiết

**`--ruleset`**: `choices=("v2","v3")`, mặc định `"v2"` (giữ hành vi hiện tại). `v3` → `load_features(VERSION_V3)`.

**`apply_ruleset(tuning, features)`**: helper trong `rulesets.py` dispatch theo `features["ruleset_version"]`. Dùng cho cả live và headless.

**`POST /commitment`**:
```python
elif path == "/commitment":
    body = json.loads(raw.decode("utf-8") or "{}")
    if not isinstance(body, dict) or set(body) != {"action", "id"}:
        raise ValueError("Cần action và id.")
    self.game.commitment_action(body["action"], body["id"])
```
`LiveGame.commitment_action`: chỉ khi `phase == "gather"` và `waiting_for_start`. `accept`/`decline` gọi `DaySim`; `release` gọi `QuanSim.release_commitment`.

**`ui-contract.md`**: bảng tên trường snapshot, tên sự kiện, endpoint — để Antigravity đọc và dựng giao diện.

## Ràng buộc
- v2 live giữ nguyên hành vi (mặc định `v2`). **Golden phải PASS.**
- Không sửa `chonoi/web/`. Không bump `SAVE_VERSION`. Không sửa `runner.py`.
- **Không dùng `git checkout --`**; sao lưu bằng `cp`.

## Kiểm chứng
```bash
python3 -m unittest discover -s tests -p test_golden_baseline.py -v
PYTHONPATH=tests:. python3 -m unittest discover -s tests
bash .agents/skills/pre-push-check/check.sh
```
Thử tay: `python3 -m chonoi.live --mode day --ruleset cho-noi-v3 --port 0` mở được; `GET /state` có `ruleset_version: cho-noi-v3`; `POST /commitment` accept → ví tăng cọc; snapshot có `board`/`commitments`/`market`; live v2 vẫn chạy như cũ.

## Rủi ro
| # | Rủi ro | Cách né |
|---|---|---|
| R1 | Live v3 làm vỡ v2 | Mặc định `v2`; test cả hai |
| R2 | Đụng `chonoi/web/` | Không sửa |
| R3 | Endpoint sai pha gây lỗi khó hiểu | Kiểm pha, trả lỗi rõ |
| R4 | `rules_hash` đổi làm save cũ không mở | Đã chặn sẵn bằng `rules_hash`; test save v2 dưới v3 → lỗi rõ |
