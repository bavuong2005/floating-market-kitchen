# Plan — Bước 6: Uy tín thành tài nguyên (US6)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: bước 5
**Spec**: `specs/005-gameplay-v3/spec.md` §US6.
**Đạt khi**: Test #14–#16 qua; golden contract/v2 byte-identical.

## Cơ chế

Uy tín từ chỉ số chết thành tài nguyên thật, ba tác dụng:

1. **Nhịp khách**: `interval_eff = customer_interval_s − (rep − 3.0) × traffic_gain_s`, kẹp `interval_floor_s`. Uy tín cao → đông hơn.
2. **Giá khách lẻ**: `price × (1 + (rep − 3.0) × price_gain)`, làm tròn `floor`. Uy tín cao → bán đắt hơn.
3. **Mở hạng đơn**: đã có ở bước 2 (`build_board` lọc `min_reputation`).

`rep0 = reputation_initial` (3.0). Dữ liệu: `rep_rules` trong `live-features-v3.json`.

## Quyết định kỹ thuật

1. **`interval_eff` tính mỗi lần spawn**, dùng `self.reputation` hiện tại. Kẹp `interval_floor_s` (4 s) để không âm.
2. **Giá khách lẻ** áp ở `_spawn_customer` khi chọn món: `price_eff = floor(menu[dish].price × (1 + (rep−3.0) × price_gain))`. Chỉ khách lẻ, **không** áp cho khách hẹn (đơn có `payout` riêng).
3. **`max_commitments` từ `contract_book`**: `DaySim` đọc `state.upgrades["contract_book"]` → `max_commitments = 3` thay vì 2. Chỉ v3.

## Việc phải làm

| # | Việc | Tệp |
|---|---|---|
| 6.1 | `apply_v3`: đưa `rep_rules` vào tuning (hiện `None`) | `chonoi/rulesets.py` |
| 6.2 | `interval_eff` theo uy tín, kẹp `interval_floor_s` (`quan.py:1226`) | `chonoi/sim/quan.py` |
| 6.3 | Giá khách lẻ theo uy tín (chỉ khách lẻ, không khách hẹn) | `chonoi/sim/quan.py` |
| 6.4 | `max_commitments` từ `contract_book` khi đã mua (`day.py:173`) | `chonoi/sim/day.py` |
| 6.5 | Test #14–#16 | `tests/test_reputation.py` (mới) |
| 6.6 | Sinh lại golden v3 | `tools/gen_golden.py` |

## Ràng buộc
- v2/contract: không có `rep_rules` → nhịp và giá như cũ. **Golden phải PASS.**
- Không sửa `runner.py`, `SAVE_VERSION`, `chonoi/web/`.
- Uy tín kẹp `[0, 5]` như hiện có.

## Kiểm chứng
```bash
python3 -m unittest discover -s tests -p test_golden_baseline.py -v
PYTHONPATH=tests:. python3 -m unittest discover -s tests
bash .agents/skills/pre-push-check/check.sh
```
Thử tay: rep 3.0 vs 4.5 → nhịp khách khác, giá khách lẻ khác; mua `contract_book` → nhận được 3 đơn; rep 0 → nhịp kẹp sàn, giá thấp.

## Rủi ro
| # | Rủi ro | Cách né |
|---|---|---|
| R1 | Nhịp âm khi uy tín cao | Kẹp `interval_floor_s` |
| R2 | Giá áp cả khách hẹn | Chỉ khách lẻ |
| R3 | v2 lệch byte | Không có `rep_rules` → đường cũ; golden bắt |
