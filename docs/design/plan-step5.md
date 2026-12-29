# Plan — Bước 5: Ca tối (hàng chờ, ba kiểu khách, nhả đơn) (US5)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: bước 4
**Spec**: `specs/005-gameplay-v3/spec.md` §US5.
**Đạt khi**: Test #9–#13 qua; golden contract/v2 byte-identical.

## Cơ chế

1. **Hàng chờ**: hết bàn trống → khách vào `waiting`, không bị bỏ. Khi có bàn trống, khách chờ lâu nhất vào trước.
2. **Ba kiểu khách** (`customer_types`): `di_cho` (nhanh, ít boa), `quen` (lâu, nhiều boa, uy tín cao), `hen` (khách hẹn từ đơn). Per-type **thắng** `tuning.quan` cho `patience_s`/`eat_s`/`tip_rate`.
3. **Khách hẹn**: từ đơn đã nhận, món cố định, giữ nguyên liệu, đến theo `slots` (early/mid/late). Giao đúng → `commitment_served` trả `payout − deposit`. Trượt → `commitment_missed` + phạt + uy tín.
4. **`fresh_min_eff`**: `tiers[tier].fresh_min`, chỉ tier 3 > 0 (tier 1–2 = 0).
5. **Chất lượng**: `dish["fresh_avg_u"]` lưu lúc `start_cooking`, áp `quality_tiers` vào giá lúc giao.
6. **`can_close_early`**: trả False khi còn đơn chưa giao.

## Quyết định kỹ thuật

1. **Hàng chờ là mảng `self.queue`** (khách chưa có bàn). Mỗi tick: nếu có bàn trống và có khách chờ → cho vào bàn. Khách chờ **không** mất kiên nhẫn (chờ ở ngoài), hoặc mất chậm hơn — chọn: **không mất kiên nhẫn khi chờ** để tránh ngõ cụt, ghi rõ.
2. **Chọn kiểu khách bằng `Streams.get("customer_type")`** — luồng mới, không đụng luồng cũ.
3. **`dish_pool`**: `fast` = món `cook_s` nhỏ nhất trong menu; `favourite` = `vision.guests` khớp ngày; `order` = món đơn hẹn đang chờ. Không kiểu nào khớp → fallback chọn ngẫu nhiên như cũ.
4. **Khách hẹn sinh từ `commitments` đã `accepted`** ở đầu ca tối; mỗi đơn = 1 khách hẹn (không nở thành `portions` khách riêng — đơn giản hoá, ghi rõ).
5. **`fresh_avg_u`** tính trung bình **đơn vị nguyên `u`** (không float) của `items` đã dùng, lưu vào `dish`.

## Việc phải làm

| # | Việc | Tệp |
|---|---|---|
| 5.1 | Hàng chờ: `self.queue`, đưa vào bàn khi trống | `chonoi/sim/quan.py` |
| 5.2 | `customer_types`: chọn kiểu qua luồng mới, per-type thắng tuning | `chonoi/sim/quan.py` |
| 5.3 | `dish_pool` fast/favourite/order | `chonoi/sim/quan.py` |
| 5.4 | Khách hẹn từ đơn: món cố định, giữ nguyên liệu, slot | `chonoi/sim/quan.py` |
| 5.5 | `commitment_served`/`missed`/`rejected`/`broken`; `payout − deposit` | `chonoi/sim/quan.py`, `chonoi/sim/day.py` |
| 5.6 | `fresh_min_eff` chỉ tier 3; `fresh_avg_u` + `quality_tiers` | `chonoi/sim/quan.py` |
| 5.7 | `can_close_early` False khi còn đơn chờ | `chonoi/sim/quan.py` |
| 5.8 | Test #9–#13 | `tests/test_night_shift.py` (mới) |
| 5.9 | Sinh lại golden v3 | `tools/gen_golden.py` |

## Ràng buộc tương thích
- v2/contract: không có `customer_types`/`commitments` → đường cũ nguyên vẹn, không hàng chờ, không khách hẹn. **Golden phải PASS.**
- Không sửa `runner.py`, `SAVE_VERSION`, `chonoi/web/`. Không thêm nút input.

## Kiểm chứng
```bash
python3 -m unittest discover -s tests -p test_golden_baseline.py -v
PYTHONPATH=tests:. python3 -m unittest discover -s tests
bash .agents/skills/pre-push-check/check.sh
```
Thử tay: hàng chờ khi hết bàn; ba kiểu khách khác patience/boa; khách hẹn giao đúng/trượt/nhả; `fresh_min` tier 3 từ chối món ươn; `can_close_early` False khi còn đơn.

## Rủi ro
| # | Rủi ro | Cách né |
|---|---|---|
| R1 | Hàng chờ gây ngõ cụt (khách chờ mãi) | Không mất kiên nhẫn khi chờ; cap độ dài hàng chờ |
| R2 | Luồng RNG mới đụng luồng cũ | Tên riêng `customer_type`; không gọi trong nhánh v2 |
| R3 | Cọc trả hai lần | Giao trả `payout − deposit` (cọc đã nhận lúc accept) |
| R4 | v2 lệch byte | Gate `ruleset_version`; golden bắt |
