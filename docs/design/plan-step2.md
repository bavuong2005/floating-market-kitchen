# Plan — Bước 2: Sổ đơn, catalog, chính sách headless, sổ cọc–phạt

**Ngày**: 2026-12-28 · **Nhánh**: `feat/gameplay-v3` · **Nền**: bước 1 đã xong (HEAD `09d6265`)
**Spec**: `specs/005-gameplay-v3/spec.md` §US2, §Requirements, §"Thứ tự triển khai" dòng 2.
**Đạt khi**: Test #3 (bảng tất định bất kể seed) và #4 (sổ cọc–phạt) qua; golden contract/v2 vẫn byte-identical.

## Phạm vi

Làm: bảng đơn thuần hàm, catalog đủ, nhận/từ chối đơn, cọc vào ví, chính sách headless, snapshot `board`/`commitments`, sự kiện mới.
**Không làm**: khách hẹn đến ca tối, giao/trượt đơn, `fresh_min`, nhả đơn (bước 5); cá chạy (bước 3); chợ tan (bước 4).

## Quyết định thiết kế

1. **Bảng là hàm thuần** `build_board(config, day, reputation, shrink=0)`:
   - Lọc `catalog`: `from_day ≤ day` **và** `reputation ≥ tiers[tier-1].min_reputation`.
   - Sắp theo **`(-tier, id)`** — hạng cao trước, để uy tín cao thật sự mở đơn tốt hơn (US6.1), rồi cắt còn `board_size − shrink`.
   - **Không dùng RNG** → cùng `(day, reputation)` cho cùng bảng bất kể seed. Đây là điểm review chéo đã chốt (C3).
   - **Sửa so với bản đầu:** plan đầu ghi sắp `(tier, id)` tăng dần. Sai: với catalog hiện tại, O1–O3 đều hạng 1 từ Ngày 1 nên bảng **luôn** `O1,O2,O3` bất kể uy tín — uy tín không mở được đơn tốt hơn, nghịch US6.1 và AC#3. Sắp `(-tier, id)` thì uy tín 3.6 từ Ngày 2 ra đơn hạng 2 (`O5`…), uy tín 4.2 từ Ngày 4 ra đơn hạng 3 (`O8`…).
2. **Sổ cọc–phạt**:
   - `payout = floor(menu[dish].price × tiers[tier].payout_mult)`
   - `deposit = floor(payout × deposit_ratio)`
   - `penalty = floor(payout × penalty_ratio)`
   - Nhận đơn: `state.money += deposit`, `state.earned += deposit` (cộng **cả hai** để `money ≤ earned` và điểm cuối kỳ đúng).
3. **Chính sách headless**: `headless.py` đặt `tuning["commitments"]["auto_accept"] = True` sau `apply_v3`. `DaySim` tự nhận `min(max_commitments, len(board))` thẻ đầu theo thứ tự `(-tier, id)`.
   - Scenario override **theo Ngày**: `day.commitments.accept = {"1": ["O1"], "2": ["O5"]}`. Không dùng danh sách phẳng cho mọi Ngày — bảng phụ thuộc `(ngày, uy tín)` nên sẽ vỡ khi uy tín đổi hạng (MAJOR-1 của review bước 2).
   - Validate: id phải có trong catalog, số id mỗi Ngày ≤ `max_commitments`, phân biệt "không khai" với "mảng rỗng", **và id phải có `from_day ≤ Ngày` khai** — nếu không, ca `{"3": ["O8"]}` (O8 `from_day: 4`) qua validate rồi chết giữa lượt, tệp ra dở dang.
   - Live **không** đặt cờ → không tự nhận, người chơi chọn.
4. **`apply_v3` đưa `commitments` vào tuning**: `result["commitments"] = copy.deepcopy(features["commitments"])`. Hiện chỉ kiểm kiểu; bước này thêm dòng chép.

## Việc phải làm

| # | Việc | Tệp |
|---|---|---|
| 2.1 | `build_board`, `make_commitment`, hằng số cọc/phạt | `chonoi/sim/commitments.py` (mới) |
| 2.2 | `apply_v3` chép `commitments` vào tuning | `chonoi/rulesets.py` |
| 2.3 | `DaySim`: dựng bảng ở `_start_day`, nhận/từ chối, cọc vào ví, `_snapshot_v3()` trả `board`+`commitments` | `chonoi/sim/day.py` |
| 2.4 | `auto_accept` cho headless | `chonoi/headless.py` |
| 2.5 | Whitelist `commitments` trong `DAY_KEYS` | `chonoi/scenario.py` |
| 2.6 | Sự kiện `commitment_offered`/`accepted`/`declined` | `chonoi/sim/day.py` |
| 2.7 | Test #3, #4 + chính sách headless + scenario override | `tests/test_commitments.py` (mới) |
| 2.8 | Golden v3 (khoá hành vi v3 sau khi chốt) | `tools/gen_golden.py`, `tests/fixtures/golden/v3/` |

## Chi tiết then chốt

**`commitments.py`** (thuần hàm, không I/O):
```python
def tier_min_rep(config, tier):      # tiers[tier-1]["min_reputation"]
def build_board(config, day, reputation, shrink=0) -> list[dict]
def make_commitment(config, card, menu) -> dict   # thêm payout/deposit/penalty/status
```

**`DaySim`**:
- `__init__`: `self.commitments_cfg = tuning.get("commitments")`, `self.board = []`, `self.commitments = []`
- `_start_day`: `self.board = build_board(...)`; `self.commitments = []`; emit `commitment_offered {board}`; nếu `auto_accept` hoặc scenario có `accept` → nhận ngay (emit `commitment_accepted` mỗi thẻ).
- `accept_commitment(card_id)` / `decline_commitment(card_id)`: kiểm trạng thái, cộng cọc, emit sự kiện. Nhận quá `max_commitments` → `BadInput`.
- `_snapshot_v3()`: `{"board": self.board, "commitments": self.commitments}` (chỉ v3, hook đã có từ bước 1).

**Ràng buộc tương thích**:
- v2/contract: `tuning` không có `commitments` → `commitments_cfg is None` → bảng rỗng, không sự kiện mới, snapshot không đổi. **Golden contract/v2 phải PASS.**
- `DayState.money`/`earned` chỉ đổi khi có đơn được nhận (v2 không có) → v2 byte-identical.
- Không thêm nút input. Không bump `SAVE_VERSION`. Không sửa `runner.py`.

## Kiểm chứng

```bash
python3 -m unittest discover -s tests -p test_golden_baseline.py -v   # contract/v2 PASS, v3 PASS
PYTHONPATH=tests:. python3 -m unittest discover -s tests
bash .agents/skills/pre-push-check/check.sh
```

Thử tay:
- Cùng seed, cùng ngày, cùng uy tín → bảng giống hệt; seed khác → **vẫn giống hệt** (hàm thuần).
- Nhận 1 đơn → ví tăng đúng `deposit`, `earned` tăng cùng; nhận lại cùng thẻ → lỗi, không cộng hai lần.
- Nhận quá `max_commitments` → `BadInput`.

## Rủi ro

| # | Rủi ro | Cách né |
|---|---|---|
| R1 | Đụng `DayState`/`_advance` làm lệch byte v2 | Chỉ cộng tiền khi có đơn; golden v2 bắt ngay |
| R2 | Bảng phụ thuộc seed | `build_board` không gọi `Streams`; test so 2 seed khác nhau |
| R3 | Cọc cộng hai lần | Chỉ cộng ở `accept`; giao hàng (bước 5) cộng `payout − deposit` |
| R4 | `auto_accept` rò sang live | Cờ chỉ đặt trong `headless.py`; test khẳng định live không tự nhận |
| R5 | Golden v3 ghim hành vi sai | Sinh v3 golden **sau** khi test #3/#4 xanh |
