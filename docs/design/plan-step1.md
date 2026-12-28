# Plan chính thức — Bước 1 của `specs/005-gameplay-v3/spec.md`

**Ngày**: 2026-12-28 · **Nhánh**: `feat/gameplay-v3` · **Nền**: `3899f18` (= `main`) · **Baseline golden**: `f15bf94`
**Nguồn**: [Plan B](plan-step1-b.md) là nền, sau khi đối chiếu với [Plan A](plan-step1-a.md) và kiểm chứng bằng chạy thật.

**Phạm vi**: dòng 1 bảng "Thứ tự triển khai" (spec:227) — *Baseline + golden `f15bf94` + gate snapshot + `apply_v3` rỗng. S (1–2 ngày). Đạt khi: contract/v2 giống hệt golden; `--ruleset cho-noi-v3` chạy được.*

## Vì sao chọn Plan B làm nền

| Điểm tranh chấp | Plan A | Plan B | Kiểm chứng bằng chạy thật | Chốt |
|---|---|---|---|---|
| Ca golden `quan` | không `--inventory` | có `--inventory quan-stock.json` | `--mode quan --ticks 600` không kho → **chỉ 1 `no_dish`, 0 khách** | **B** — golden A không phủ được ca tối |
| Ca golden `day` | 600 tick | 30 000 tick + `day-stock.json` | 30 000 tick → 7 `customer_arrived`, 3 `phase_start`, `shop_end`, `quan_end` | **B** — A chỉ phủ pha gather |
| Thuộc tính sim mới vs hồ sơ cũ | không nêu | khai báo **thuộc tính lớp** | `checkpoint.py:80` `obj.__dict__.update(...)`; hồ sơ cũ thiếu khóa → `AttributeError` | **B** |
| `live.py --ruleset` | làm ở bước 1.9 | để ngoài phạm vi | `live.py:702-711` không có `--ruleset`; thêm là +0,5–1 ngày | **B** — vượt mức S |
| Manifest + sha256 | chỉ in ra | ghi `manifest.json`, test assert `commit == f15bf94` | — | **B** |
| `CHONOI_CONTRACT` trong env | không nêu | test tự xoá khỏi env | `headless.py:75` đọc biến này | **B** |

Hai plan **đồng ý** ở các quyết định cốt lõi: gate snapshot đặt trong từng `sim.snapshot()` (không ở `runner.py`), marker là `tuning["ruleset_version"]` do `apply_v3` đặt, `.gitattributes` `eol=lf`, `.gitignore` phải mở cho thư mục golden.

## Quyết định đã chốt

1. **Golden sinh từ `f15bf94` bằng `git archive`**, không từ working tree — baseline là bằng chứng, không phải giả định.
2. **Sáu ca**: `{contract, v2} × {gather, quan, day}`. Ca `quan` có `--inventory`, ca `day` chạy trọn Ngày với `--scenario day-stock.json`.
3. **Gate snapshot trong `sim.snapshot()`** qua hook `_snapshot_v3()`, bật bởi marker `tuning["ruleset_version"]`. `runner.py` **không sửa dòng nào**.
4. **`apply_v3` dùng chung `_apply_vision_checked`** với `apply_vision` (chép nguyên văn thân hàm), nên v3 tự giữ khóa `vision` (US1.7).
5. **Checkpoint**: giữ `SAVE_VERSION = 1`, thêm `ruleset_version` vào `body` với kiểm **có điều kiện** (`is not None`) để hồ sơ v2 cũ vẫn đọc được.
6. **`live.py` chỉ sửa 1 dòng** (`:89`) cho checkpoint. `--ruleset` cho live để bước 7.

## Chín bước nhỏ

| Bước | Việc | Kiểm chứng | Ước lượng |
|---|---|---|---|
| B1.1 | `tools/gen_golden.py` + sinh 6 fixture + `manifest.json` | Chạy 2 lần → trùng sha256 | 2–3 h |
| B1.2 | `tests/test_golden_baseline.py` so byte 6 ca + manifest | PASS trên code chưa sửa; cố ý sửa 1 byte → FAIL | 1–2 h |
| B1.3 | `check.sh` chạy cả `day` | In dòng `day: giống hệt nhau` | 15 ph |
| B1.4 | `rulesets.py`: `VERSION_V3`, `load_features(version)`, `_apply_vision_checked`, `apply_v3`, `is_v3` | Golden **vẫn PASS** sau refactor | 2–3 h |
| B1.5 | `chonoi/live-features-v3.json` khung dữ liệu | `apply_v3` nạp được | 1–2 h |
| B1.6 | `headless.py`: `--ruleset cho-noi-v3` + dispatch | 3 mode × v3 exit 0 | 30 ph |
| B1.7 | Gate snapshot: marker + `self.ruleset_version` + hook `_snapshot_v3()` | `test_snapshot_gate` PASS; golden vẫn PASS | 1–2 h |
| B1.8 | `checkpoint.py` + `live.py:89`: `ruleset_version` trong payload | `test_vision_campaign.py` PASS | 1 h |
| B1.9 | Chạy toàn bộ kiểm chứng cuối | Xem §Kiểm chứng | 1 h |

Tổng **9–15 h** ≈ 1,5–2 ngày, khớp mức S.

## Ràng buộc cứng

- Contract và `cho-noi-v2` **byte-identical** ở cả 3 mode. Golden là lưới an toàn.
- Bước 1 **không thêm RNG nào** — không tiêu thụ luồng `Streams`.
- Không hard-code số cân bằng; số nằm trong `live-features-v3.json`.
- Chỉ thư viện chuẩn Python.
- `apply_vision` không đổi hành vi một byte nào — chỗ dễ vỡ nhất.

## Rủi ro chính

| # | Rủi ro | Cách né |
|---|---|---|
| R1 | Refactor `apply_vision` làm lệch v2 | Golden sinh **trước**; chép thân hàm nguyên văn; chạy golden sau **mỗi** lần sửa |
| R2 | Golden sinh từ code hiện tại thay vì `f15bf94` | `git archive f15bf94` + `manifest.json` + test assert commit |
| R3 | Golden quá ngắn → không phủ ca tối | Ca `day` trọn Ngày + ca `quan` có kho |
| R4 | Thuộc tính sim mới làm hồ sơ cũ hỏng | Khai báo **thuộc tính lớp** `ruleset_version = None` |
| R5 | Sai thứ tự luồng `Streams` | Bước 1 không thêm RNG |
| R6 | Test golden chạy với contract khác | Xoá `CHONOI_CONTRACT` khỏi env trong test |
| R7 | Windows newline/BOM làm lệch byte | Mọi I/O nhị phân; `shutil.copyfile`; đọc `"rb"` |
| R8 | Fixture ~6 MB vào git | Chấp nhận; nếu chủ dự án phản đối thì chuyển gzip ở quyết định riêng |

## Kiểm chứng cuối bước 1

```bash
python3 -m unittest discover -s tests -p test_golden_baseline.py -v   # 2 test PASS (6 ca subTest + manifest)
python3 -m chonoi.headless --mode gather --seed 1 --ticks 600 --ruleset cho-noi-v3 --out a.jsonl  # exit 0
python3 -m chonoi.headless --mode day --seed 1 --days 1 --ticks 30000 --ruleset cho-noi-v3 --out b.jsonl  # exit 0
PYTHONPATH=tests:. python3 -m unittest discover -s tests -v            # toàn bộ xanh
bash .agents/skills/pre-push-check/check.sh                            # PASS, có dòng day
```

## Ngoài phạm vi bước 1

1. `live.py --ruleset` (chơi v3 trên trình duyệt) → bước 7.
2. Logic `commitments`/`market`/`fish_behavior`/`customer_types` → bước 2–6. Ở bước 1 chúng chỉ được **kiểm kiểu**, chưa luật nào đọc. **Nhưng không phải "dữ liệu trơ" toàn bộ**: `tuning_overrides` và `shop_extra` **được áp vào tuning ngay bước 1** và có đổi hành vi — `customer_interval_s` 15→8 làm nhịp khách ca tối khác, đo được v3/day khác v2/day 815/2237 dòng. Vì vậy **v3 bước 1 không bằng v2 bước 1**, và chưa có golden v3 để khoá drift này. Bước 2 phải thêm golden v3 khi hành vi v3 chốt.
3. `special_order` bị bỏ khỏi dữ liệu v3 nhưng `live.py:317` vẫn đọc → ghi vào bước 7.
4. `quality_tiers`/`rep_rules`/`customer_types` nằm top-level, chưa đưa vào `tuning` → bước 5/6 quyết.
