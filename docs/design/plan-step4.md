# Plan — Bước 4: Chợ tan và thặng dư (US4)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: bước 3 đóng (HEAD `5fc3130`)
**Spec**: `specs/005-gameplay-v3/spec.md` §US4.
**Đạt khi**: Test #7 (bán thặng dư trong cửa sổ) và #8 (ngoài cửa sổ không bán) qua; golden contract/v2 byte-identical.

## Cơ chế

Thuyền chợ ghé bến trong cửa sổ `[arrival_ticks, departure_ticks)` = `[3600, 9000)` tick (60–150 s). Cập bến trong cửa sổ → bán **thặng dư** theo `market.price`. Ngoài cửa sổ → không bán, vẫn giữ hàng cho tối.

**Thặng dư** = giỏ − phần **giữ chỗ** cho đơn đã nhận:
```
reserved[kind] = Σ_{đơn accepted} recipe[dish][kind] × portions
sellable[kind] = max(0, hold[kind] − reserved[kind])
```
Bán theo **loại** (không theo cá thể), thứ tự `sorted(kind)` để tất định.

## Quyết định kỹ thuật

1. **`DaySim` truyền phần giữ chỗ vào `tuning.gather`** trước khi dựng `GatherSim`: `g["market"] = features.market`, `g["market_reserved"] = reserved`. Chỉ v3.
2. **`GatherSim._finish('docked')` bán** nếu có `market` trong tuning và `arrival ≤ phase_tick < departure`. Ghi `self.market_earned` (int) và phát `market_sold {items: {kind: n}, earned}`.
3. **`DaySim._advance` gather→quan** cộng `old.market_earned` vào **cả** `st.money` và `st.earned` (để `money ≤ earned` và điểm cuối kỳ đúng).
4. **Bán theo loại**: với kho cá thể (v1.2), chọn cá thể có `id` nhỏ nhất trước (`sort_by_id`) để tất định.

## Việc phải làm

| # | Việc | Tệp |
|---|---|---|
| 4.1 | `_sell_surplus(hold, market, reserved)` thuần hàm | `chonoi/sim/market.py` (mới) |
| 4.2 | `DaySim._gather_tuning`: chèn `market` + `market_reserved` khi v3 | `chonoi/sim/day.py` |
| 4.3 | `GatherSim._finish('docked')`: bán, ghi `market_earned`, phát `market_sold` | `chonoi/sim/gather.py` |
| 4.4 | `DaySim._advance` gather→quan: cộng `market_earned` vào money+earned | `chonoi/sim/day.py` |
| 4.5 | Snapshot v3: `market {open, ticks_left}` | `chonoi/sim/gather.py` `_snapshot_v3` |
| 4.6 | Test #7, #8 + giữ chỗ + kho cá thể | `tests/test_market.py` (mới) |
| 4.7 | Sinh lại golden v3 | `tools/gen_golden.py` |

## Chi tiết

**`market.py`:**
```python
def reserved_for(commitments, menu):
    out = {}
    for c in commitments:
        if c["status"] != "accepted": continue
        for kind, n in menu[c["dish"]]["recipe"].items():
            out[kind] = out.get(kind, 0) + n * c["portions"]
    return out

def sell_surplus(hold, price, reserved):
    """Trả (items_bán, tiền). Bán theo loại, thứ tự sorted(kind)."""
    counts = {}
    for item in hold:                      # hold có thể là str hoặc dict cá thể
        kind = item["kind"] if isinstance(item, dict) else item
        counts[kind] = counts.get(kind, 0) + 1
    sold, earned = {}, 0
    for kind in sorted(counts):
        n = max(0, counts[kind] - reserved.get(kind, 0))
        if n and kind in price:
            sold[kind] = n
            earned += n * price[kind]
    return sold, earned
```

**`GatherSim._finish`** — thêm trước `events.append(("gather_end", ...))`:
```python
if reason == "docked" and "market" in self.t:
    m = self.t["market"]
    if m["arrival_ticks"] <= self.phase_tick < m["departure_ticks"]:
        sold, earned = sell_surplus(self.hold, m["price"], self.t.get("market_reserved", {}))
        if sold:
            self.market_earned = earned
            events.append(("market_sold", {"items": sold, "earned": earned}))
```
`self.market_earned = 0` khởi tạo trong `__init__`.

**Ràng buộc tương thích:**
- v2/contract: `tuning.gather` không có `market` → không bán, `market_earned` 0, `_advance` cộng 0. **Golden contract/v2 phải PASS.**
- Không thêm nút input. Không bump `SAVE_VERSION`. Không sửa `runner.py`. Không đụng `chonoi/web/`.

## Kiểm chứng

```bash
python3 -m unittest discover -s tests -p test_golden_baseline.py -v
PYTHONPATH=tests:. python3 -m unittest discover -s tests
bash .agents/skills/pre-push-check/check.sh
```

Thử tay:
- Cập bến ở tick 4000 với giỏ `{ca_loc: 3}` và reserved `{ca_loc: 2}` → bán 1 `ca_loc`, `earned` 30, `market_sold` phát.
- Cập bến ở tick 9500 (sau departure) → không bán, không `market_sold`.
- Cập bến ở tick 3000 (trước arrival) → không bán.
- Giỏ toàn hàng giữ chỗ → bán 0, không phát `market_sold`.
- v2: không có `market` → không bán.

## Rủi ro

| # | Rủi ro | Cách né |
|---|---|---|
| R1 | Cộng tiền sai (chỉ `money`, không `earned`) | Cộng cả hai; test so `money == earned` |
| R2 | Bán cả phần giữ chỗ | Test reserved = toàn giỏ → bán 0 |
| R3 | v2 lệch byte | `market` không có trong tuning v2; golden bắt |
| R4 | Kho cá thể bán không tất định | `sort_by_id` |
| R5 | Coder ghim bug vào test | Soi tên test/docstring |
