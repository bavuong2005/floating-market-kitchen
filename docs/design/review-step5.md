# Review Bước 5 — Ca tối: hàng chờ, ba kiểu khách, nhả đơn (US5)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: `63f7992` (review bước 4)
**Phạm vi**: `d56caef` (code + test), `7ae96ed` (golden v3), `8c5d2f2` (chú thích test) — cộng `fce336f` (vá MAJOR-1 của bước 4) nằm trong cùng khoảng diff. Diff `63f7992..HEAD` — 13 tệp, **không có** `chonoi/web/`, `runner.py`, `checkpoint.py`, `live.py`, `headless.py`, `scenario.py` (đã kiểm bằng `git diff --name-only`).
**Cách review**: đọc diff + `plan-step5.md` + US5 + `review-step4.md`, rồi **chạy thật**: 5 điểm chết người, 8 nhóm probe độc lập (không dùng test của Coder), 1 lần inject bug rồi hoàn nguyên **bằng `cp`**, chạy toàn bộ test + `test_golden_baseline.py` + `check.sh`.
**Không sửa code.** Bản sao lưu nằm trong scratchpad của phiên; `git status --short` rỗng trước khi ghi tệp này.

## Kết luận nhanh

| Mức | Số lượng |
|---|---|
| BLOCKER | 1 |
| MAJOR | 3 |
| MINOR | 6 |
| NIT | 6 |

**Verdict: KHÔNG ĐẠT — có 1 BLOCKER chặn merge.** Sổ cọc–phạt (không trả cọc hai lần), hàng chờ không ngõ cụt, tách luồng RNG và tương thích byte contract/v2 đều **đúng** (đã kiểm bằng chạy thật, không dựa vào test của Coder). Nhưng `start_cooking` **nổ `ZeroDivisionError`** khi nấu món dự phòng `chao_trang` (công thức rỗng) dưới v3 — đường `cook_choice` mà `live.py:424` gọi — và ba lỗ MAJOR về kinh tế đơn hẹn: cửa sổ giao 5 s ngắn hơn `cook_s` 6–12 s trong khi **không thể nấu trước**, nguyên liệu của đơn **không được bảo vệ** khỏi khách lẻ trước giờ hẹn, và giữ chỗ chợ `recipe × portions` trong khi ca tối chỉ tiêu **một** công thức.

---

## Phần 1 — Năm điểm chết người: kết quả kiểm chứng

### 1. Contract/v2 byte-identical? + inject bug — **ĐẠT**

`test_golden_baseline.py`: **4/4 OK** (contract + v2 + v3). Inject trường vô điều kiện vào `QuanSim.snapshot()` (`quan.py:221`, thêm `s["_probe_injected"] = 1` ngay trước khối `if self.ruleset_version == VERSION_V3`):

```
FAILED (failures=6)   # contract, v2 gather/quan/day, v3 day/gather/quan đều đỏ
```

Hoàn nguyên **bằng `cp`** từ `scratchpad/bak/quan.py` → 4/4 OK lại, `git status --short` rỗng. Golden là lưới thật.

Golden v3 sinh lại **đúng phạm vi**: so từng snapshot theo `(tick, phase)` cũ↔mới — **0 khóa bị xoá**, **1 khóa mới duy nhất `queue`** (1080 snapshot), phần còn lại chỉ đổi *giá trị* (`customers`, `money`, `earned`, `score`, `reputation`, `commitments`, `board`, `tables`, `can_close_early`) và **mọi** dòng đổi đều ở pha `quan`/`shop` — **pha gather y nguyên** (dòng đổi đầu tiên ở index 1093, pha `quan`). `v3/gather.jsonl` không đổi sha; contract/v2 không có tệp nào trong diff.

### 2. Hàng chờ không ngõ cụt? — **ĐẠT**

Ca đầy đủ (4 bàn, kho đầy, người chơi **không phục vụ ai**, 10 800 tick):

```
scheduled 23 | id vào bàn 14 | id rời đi 23 | giao nhau 14 | hợp 23   (không khách nào mất tích)
rời đi: patience 10, closing 10, queue_full 3
queue cuối 0 | khách chờ có patience_ticks_left? False
```

- Hết bàn → vào `queue` (không bị bỏ); bàn trống → khách chờ **lâu nhất vào trước** (FIFO): queue `[C2,C3,C4]` → khi bàn trống C2 vào, queue còn `[C3,C4,C5,C6,C7]`.
- Khách chờ **không** mất kiên nhẫn (không có `patience_ticks_left`); hết ca `_close_queue` giải phóng, không trừ uy tín.
- Vượt cap → `customer_left reason=queue_full` (có log, không mất tích).

### 3. Cọc không trả hai lần? — **ĐẠT**

Giao đúng hạn (O1, `goi_bong_sung`): `money 13 → 46`, tăng **33 = payout 46 − deposit 13**; tổng ví = `payout`. Giao trễ (O3): `money 20 → 48`, tăng **28 = floor(69×0.7) − 20**; tổng = `payout × late_ratio`. `sim.money == sim.earned` ở cả hai ca. Khách hẹn **không** đi tiếp chu trình ăn/`paid` (không có sự kiện `paid` trùng).

### 4. Luồng RNG mới không đụng luồng cũ? — **ĐẠT**

`customer_type` là luồng riêng: tiêu `customer_type` **không** đổi state của `customer_dish` (đã đo `getstate()` trước/sau). Luồng `customer_dish` chỉ bị tiêu khi `dish_pool` không khớp (fallback ngẫu nhiên như cũ), không tiêu thêm. `Streams.get` seed theo `(seed, tên)` nên tạo luồng mới không lệch luồng khác.

### 5. v2 không có hàng chờ/khách hẹn? — **ĐẠT**

v2 `QuanSim`: `queue == []`, `queue_cap == 0`, `customer_types == []`, `commitments == []`, `commitment_spawns == []`; snapshot **không** có `queue`, khách **không** có `customer_type`; 1 bàn + cầu vượt → khách bị bỏ như cũ (`customer_arrived` 1, `customer_left` []). Golden v2/contract 4/4.

---

## Phần 2 — Phát hiện

### BLOCKER

#### BLOCKER-1 — Nấu món dự phòng `chao_trang` (công thức rỗng) dưới v3 **nổ `ZeroDivisionError`**

**Vị trí**: `chonoi/sim/quan.py:594` — `dish["fresh_avg_u"] = sum(self._units[item["id"]] for item in items) // len(items)`. Đường chạm: `QuanSim.cook_choice` (`quan.py:698-717`) → `start_cooking(..., base_price=...)` (`quan.py:560-603`), mà `live.py:424` gọi thẳng `cook_choice`. `chao_trang` có `recipe: {}` trong `game.contract.json`; `DaySim._build_quan` **ép** `allow_fallback=True` (`day.py:356`), nên món dự phòng có thật trong ca tối của Ngày.

**Bằng chứng (đã chạy)**: `DaySim` v3, ca sáng cập bến với giỏ **rỗng** (đúng Edge Case của spec: "Ngất dưới nước: mất giỏ"), ca tối `random_customers: True`:

```
khách C1: dish_id=chao_trang, reserved=[]      (đường dự phòng trong _seat_customer_v3)
cooking_menu chao_trang: {'recipe': {}, 'cook_s': 3, 'price': 10, 'can_cook': True, 'waiting': 1}
cook_choice('B1', 'chao_trang') -> ZeroDivisionError: integer division or modulo by zero
start_cooking(stove, C1, base_price=10) -> ZeroDivisionError (cùng chỗ)
đối chứng v2: start_cooking -> ('cook_started', {... 'dish_id': 'chao_trang' ...})   # không nổ
```

`_pick_freshest({})` trả `[]` (mọi điều kiện trên công thức rỗng đều đúng), `_reserved_ingredients` trả `[]`, rồi `sum([]) // len([])` → chia 0. Đường auto-cook trong `_interact` không chạm vì `base_price=None` → `start_cooking` trả `None` sớm (`quan.py:582-584`), nên **headless không bắt được**; chỉ test tay/`live` mới thấy.

**Vì sao là BLOCKER**: đây là ngoại lệ **không bắt** trên đường chơi thật (`POST /cook` → `cook_choice`), ở đúng tình huống mà spec coi là bình thường (mất giỏ dưới nước rồi vào ca tối), và là **hồi quy của bước 5** (v2 không có nhánh `fresh_avg_u` nên không nổ).

**Sửa cụ thể** (1 dòng): chỉ tính khi có nguyên liệu —

```python
dish["fresh_avg_u"] = (sum(self._units[item["id"]] for item in items) // len(items)) if items else None
```

`_quality_price` và `_settle_commitment` đã chịu `fresh_u is None` (giữ giá gốc / bỏ kiểm `fresh_min`), nên không cần sửa chỗ khác. Kèm 1 test: `cook_choice('chao_trang')` với giỏ rỗng không ném, `dish["fresh_avg_u"] is None`.

### MAJOR

#### MAJOR-1 — Cửa sổ giao 5 s **ngắn hơn** `cook_s` 6–12 s, và **không thể nấu trước** → nhánh "giao đúng hạn" chết với 8/9 thẻ catalog

**Vị trí**: `chonoi/sim/quan.py:332-333` (`window_end = commitment_arrival + window_ticks`, `late = phase_tick >= window_end`); `quan.py:760` (`serve_dish` đòi `dish["order_id"] == customer["id"]`); `quan.py:704-709` (`cook_choice` khi chưa có khách thì `order_id = None`). Dữ liệu: `window_ticks: 300` (5 s) so với `cook_s` 4/6/8/10/12 s.

**Bằng chứng (đã chạy)**:

```
O1 goi_bong_sung   cook_s=4  -> giao nhanh nhất: late=False, amount 33 (=46-13)
O3 ca_loc_nuong_trui cook_s=6 -> giao nhanh nhất: late=True,  amount 28 (=floor(69*0.7)-20)
Nấu TRƯỚC khi khách hẹn tới: cook_started order_id=None -> bưng -> hand order_id=None
  khách hẹn tới (C1, ca_loc_nuong_trui, reserved) -> giao món đã nấu trước -> []   (không giao được)
```

Tức là: muốn đúng hạn phải **bắt đầu nấu đúng tick khách tới** và món phải `cook_s < 5 s`; catalog chỉ có O1 (4 s) thoả. 8/9 thẻ còn lại **luôn** trễ → `payout × 0.7`. Test của Coder (`tests/test_night_shift.py:269`) **né** đúng chỗ này bằng cách gán lại `customer["commitment_arrival"]`, nên test xanh mà nhánh thật không chạy được.

**Vì sao là MAJOR, không chỉ là cân bằng**: coder tự báo "cửa sổ ngắn, buộc pre-cook" — nhưng **pre-cook bất khả thi trong code** (`serve_dish` buộc `order_id` trùng id khách, mà khách chưa tồn tại thì `order_id` là `None`). Nên đây là **lỗ cơ chế**, không phải số liệu cần playtest. Hệ quả kinh tế: giao trễ (48 cho O3) **thấp hơn** một khách lẻ cùng món (66–75), tức nhận đơn là **lỗ** so với phục vụ khách lẻ.

**Sửa cụ thể** (chọn 1):
- (a) Nới dữ liệu: `window_ticks` ≥ `max(cook_s) × 60 + biên đi lại` (ví dụ 1 200 tick = 20 s) — rẻ, giữ nguyên luật; hoặc
- (b) Cho phép nấu trước: khi khách hẹn vào bàn, nếu có phần đã nấu sẵn đúng món thì gán `order_id` cho phần đó (đúng ý "buộc pre-cook"), tức thêm một nhánh trong `_seat_commitment_v3` trước khi giữ nguyên liệu.
- Dù chọn cách nào, thêm 1 test **không** sửa `commitment_arrival`: giao nhanh nhất có thể → khẳng định hành vi mong muốn (hiện là `late=True`, sau khi sửa phải là `late=False`).

#### MAJOR-2 — Nguyên liệu của đơn **không được bảo vệ** trước giờ hẹn: khách lẻ lấy mất → `commitment_missed(no_ingredients)` vô cớ

**Vị trí**: `chonoi/sim/quan.py:441-456` (`_seat_commitment_v3` chỉ giữ nguyên liệu **lúc khách hẹn vào bàn**, tức tick `arrival`); `quan.py:409-415` (`_seat_customer_v3` cho khách lẻ giữ từ **kho chung**); `quan.py:938-960` (`_available` chỉ trừ phần khách **đang có mặt** giữ). Chợ sáng có giữ chỗ (`market.py:25-33`) nhưng ca tối **không** có cơ chế tương ứng.

**Bằng chứng (đã chạy)** — nhận O3 (`ca_loc_nuong_trui`, recipe `{ca_loc: 1}`), giỏ đúng mức tối thiểu cho đơn (1 `ca_loc`):

```
seed 1: C1 (quen)  vào bàn ăn ca_loc_nuong_trui -> O3 no_ingredients -> missed
seed 2: C1 (quen)  ...                          -> O3 no_ingredients -> missed
seed 3: C1 (quen)  ...                          -> O3 no_ingredients -> missed
seed 4: C1 (quen)  ...                          -> O3 no_ingredients -> missed
seed 5: C1 (di_cho) ...                         -> O3 no_ingredients -> missed
seed 6: C1 (hen)   ...                          -> O3 no_ingredients -> missed
```

6/6 seed: khách lẻ đầu tiên (tick 120, trước slot 600) giữ mất nguyên liệu duy nhất, khách hẹn tới thì `_pick_freshest` trả `None` → đơn trượt ngay, **phạt + uy tín** dù người chơi đã săn đúng cá và giữ hàng qua chợ. Người chơi **không có cách nào phòng**: khách lẻ tự vào bàn, không thể nấu trước (MAJOR-1), không có cơ chế "khoá" nguyên liệu.

**Sửa cụ thể**: giữ nguyên liệu của đơn **ngay khi ca tối mở** (trong `_plan_commitment_spawns`/`__init__`), không phải lúc khách tới — ví dụ thêm `self.commitment_reserve` = `{kind: n}` và trừ nó trong `_available()` cho khách lẻ (đơn hẹn dùng phần dự trữ đó, không dùng `_pick_freshest` trên kho chung). Kèm 1 test: giỏ đúng mức tối thiểu + khách lẻ tới trước slot → đơn vẫn giao được.

#### MAJOR-3 — Giữ chỗ chợ tính `recipe × portions` nhưng ca tối chỉ tiêu **một** công thức → hàng bị **treo**, công không nhân `portions`

**Vị trí**: `chonoi/sim/market.py:31-32` (`n * c["portions"]`) so với `chonoi/sim/quan.py:448` (`recipe` của **một** công thức) và `chonoi/sim/commitments.py:61` (`payout = floor(price × mult)` — **không** nhân `portions`). Gốc: `plan-step5.md` quyết định 4 ("một đơn = 1 khách hẹn, không nở thành `portions` khách") trái US2.3.

**Bằng chứng (đã chạy)** — nhận O1 (`goi_bong_sung`, `portions: 3`, recipe `{bong_sung: 2}`), giỏ 6 `bong_sung`, cập bến trong cửa sổ chợ:

```
reserved_for -> {'bong_sung': 6}      market_sold -> []           (chợ không bán được gì)
giỏ sang ca tối: 6 bong_sung          khách hẹn giữ: 2 bong_sung
còn lại 4 bong_sung KHÔNG bán được, KHÔNG dùng   | payout 46 = giá món 40 × 1.15 (không nhân 3 suất)
```

**Vì sao là MAJOR**: đơn 3 suất bị **phạt hai lần** — chợ không bán được 4 con cá (mất tiền mặt) mà công vẫn bằng đơn 1 suất. Người chơi tối ưu sẽ chỉ nhận đơn `portions: 1` (O6, O8) → nội dung catalog phần lớn thành bẫy. Đây không phải lỗi code đơn lẻ mà là **mâu thuẫn giữa quyết định 4 của plan và US2.3/US4.3** — phải chốt lại: hoặc nở `portions` khách hẹn (đúng US2.3, công nhân `portions`), hoặc đổi giữ chỗ chợ thành `recipe × 1` cho khớp.

### MINOR

#### MINOR-1 — Ví **âm** sau khi trượt/nhả đơn: phá bất biến `0 ≤ money ≤ earned` mà phần còn lại của code giả định

**Vị trí**: `chonoi/sim/quan.py:302-304` (`_miss_commitment`), `quan.py:550-552` (`release_commitment`), `quan.py:323-326` (món ươn bị từ chối) — trừ `penalty` **vô điều kiện**. Đối chiếu `chonoi/scenario.py:4,139-141` ("`0 ≤ money ≤ earned`", có kiểm cho tiền đầu kỳ) và `ShopSim` (mua bằng `money`).

**Bằng chứng (đã chạy)**: trượt O3 → `money -49`, `earned -49` (deposit 20 − penalty 69); trượt O1+O3 → `money -82`; từ chối món ươn O8 → `money -160`. Không có chỗ nào kẹp 0 hay mô hình "nợ".

**Vì sao vẫn ghi**: luật `money −= penalty` là **đúng spec** (xem Phần 3, điểm 1), nhưng để ví âm là một quyết định thiết kế **chưa được chốt**: HUD bước 7 sẽ hiện số âm, shop chỉ đơn giản là không mua được, và bất biến `0 ≤ money` đã ghi trong `scenario.py` bị phá lúc chạy.

**Sửa cụ thể**: chọn và ghi vào spec: (a) kẹp `money = max(0, money)` khi phạt (mất ít hơn `penalty` nếu ví không đủ — đơn giản, hợp túi người chơi), hoặc (b) giữ âm và **sửa** `scenario.py`/spec thành "money có thể âm = nợ", kèm luật shop rõ ràng. Khuyến nghị (a).

#### MINOR-2 — Khách trong hàng chờ **biến mất không log** khi bếp không nấu được món nào

**Vị trí**: `chonoi/sim/quan.py:474-485` (`_seat_from_queue` pop khỏi queue rồi gọi `_seat_customer_v3`), `quan.py:392-401` và `quan.py:409-413` (nhánh `return` sớm, chỉ phát `no_dish` **một lần** cho cả ca).

**Bằng chứng (đã chạy)**: 1 bàn, queue `['C2','C3']`, rút sạch kho rồi để bàn trống:

```
sự kiện: customer_left C8, customer_left C9, customer_left C1, no_dish
queue còn ['C5','C6','C7'] | id đã mất: ['C2','C3']      <- không có customer_left cho C2/C3
```

**Vì sao là vấn đề**: khách đã **hiện** trong snapshot `queue` (UI bước 7 vẽ ra) rồi biến mất không sự kiện → log không tái dựng được, và test `test_queue_is_capped_by_data` (đếm `arrived + queue + queue_full`) chỉ không bắt được vì ca đó kho đầy.

**Sửa cụ thể**: trong `_seat_from_queue`, nếu `_seat_customer_v3` không đặt được khách thì phát `customer_left reason="no_dish"` (dùng `_drop_customer` sẵn có) — 2 dòng.

#### MINOR-3 — Khách **lẻ** có thể là kiểu `hen` (`dish_pool: "order"`) → khách vãng lai gọi đúng món của hợp đồng

**Vị trí**: `chonoi/sim/quan.py:262-266` (`_choose_customer_type` bốc từ **cả ba** kiểu), `quan.py:279-283` (`dish_pool "order"` trả món của đơn đã nhận). Spec US5 gọi `hen` là "khách hẹn từ đơn".

**Bằng chứng (đã chạy)**: seed 1–3, ca đầy đủ, không phục vụ: `{'quen': 16, 'di_cho': 16, 'hen': 14}` — 14/46 khách **vãng lai** mang kiểu `hen`. Hệ quả kép: (a) khách vãng lai giữ nguyên liệu của đơn (góp phần vào MAJOR-2), (b) `tip_rate 0.0` nên khách vãng lai kiểu `hen` không boa, và UI không phân biệt được với khách hẹn thật.

**Sửa cụ thể**: loại kiểu có `dish_pool == "order"` khỏi pool bốc cho khách lẻ (`self._walkin_types = [t for t in customer_types if t["dish_pool"] != "order"]`), hoặc thêm cờ dữ liệu `walkin: false` cho `hen`.

#### MINOR-4 — Khách hẹn **không** đánh dấu bàn bẩn, khách lẻ thì có

**Vị trí**: `chonoi/sim/quan.py:318` (`_settle_commitment` xoá khách khỏi `self.customers`) so với `quan.py:934-935` (`_pay_customers` thêm `dirty_tables`).

**Bằng chứng (đã chạy)**: sau khi giao đơn hẹn: `dirty_tables == set()`, bàn `T1` **trong `_free_tables()` ngay**; sau khách lẻ: `dirty_tables == {'T1'}`, bàn không dùng lại được.

**Vì sao**: người chơi được "rửa bàn miễn phí" cho mọi khách hẹn — một lợi thế không có trong spec, và làm sai nhịp công suất ca tối (đúng thứ US5 muốn đo).

**Sửa cụ thể**: trong `_settle_commitment`, sau khi xoá khách: `if self.require_table_cleanup: self.dirty_tables.add(customer["table_id"])`.

#### MINOR-5 — `customer_types[].rep_on_served` được **kiểm lúc nạp nhưng không luật nào đọc**

**Vị trí**: `chonoi/rulesets.py:125` (kiểm `rep_on_served`), không có chỗ đọc trong `quan.py` (`grep -rn rep_on_served` → chỉ 1 dòng ở `rulesets.py`). US5.1 liệt kê nó trong danh sách mỗi kiểu khách **đọc**.

**Bằng chứng**: `grep` toàn repo chỉ ra dòng kiểm; uy tín ca tối chỉ đổi qua `tip_reputation` (`quan.py:924-925`), `miss/break/stale_*_delta`.

**Vì sao vẫn ghi**: US5.1 nói per-type **thắng** `tuning.quan` cho `rep_on_served`; hiện `hen` có `tip_rate 0.0` nên phục vụ khách hẹn **không** đổi uy tín — trái tinh thần "quen uy tín cao". Có thể để bước 6 (US6) làm, nhưng phải ghi rõ trong spec/plan, không để dữ liệu chết.

**Sửa cụ thể**: hoặc đọc `rep_on_served` khi phục vụ (`_pay_customers`: `self.reputation += ctype["rep_on_served"]`), hoặc ghi vào `plan-step6.md` "`rep_on_served` là việc của bước 6".

#### MINOR-6 — Slot của khách hẹn chỉ dùng **đầu khoảng**; `slots[*][1]` là dữ liệu chết

**Vị trí**: `chonoi/sim/quan.py:247-249` (`arrival = slots[name][0]`). Dữ liệu: `early [600, 1500]`, `mid [2400, 3900]`, `late [5400, 7200]`.

**Bằng chứng**: `grep -n "slots\[" chonoi/sim/quan.py` → chỉ `[0]`; `[1]` không được đọc ở đâu. Cửa sổ giao cũng bắt đầu từ `arrival` **kể cả khi khách phải xếp hàng** (khách hẹn vào queue được `_spawn_commitments` thêm **không** qua cap), nên xếp hàng ăn mất cửa sổ.

**Sửa cụ thể**: hoặc dùng `[1]` làm biên (rải khách hẹn trong slot theo `Streams`), hoặc bỏ phần tử thứ hai khỏi dữ liệu và ghi vào plan "slot là một tick".

### NIT

| # | Vị trí | Phát hiện | Sửa |
|---|---|---|---|
| N1 | `chonoi/sim/quan.py:225-233` | `queue` vào snapshot v3 **ngoài** danh sách trường của spec §Snapshot (`board`, `commitments`, `market`, `customer_type`). v2 không bị ảnh hưởng (đã kiểm) | Thêm `queue[]` vào §Snapshot của spec |
| N2 | `chonoi/sim/quan.py:80` | `self.commitments = list(commitments or [])` là **bản sao danh sách** (docstring ghi "THAM CHIẾU tới DaySim"): trạng thái ghi ngược được, nhưng **append** sau khi dựng `QuanSim` thì không thấy. Hôm nay không với tới được (nhận đơn chỉ ở pha gather) | Sửa docstring, hoặc giữ nguyên list và đọc qua `DaySim` |
| N3 | `chonoi/sim/quan.py:1066-1068` | `_customers_leave` gọi `_miss_commitment(self._commitment_by_id(...))` **không** kiểm `None` → `TypeError` nếu khách scenario mang `commitment_id` lạ | Thêm `if commit is not None` như `_settle_commitment` |
| N4 | `chonoi/sim/quan.py:274-278` | `dish_pool "favourite"` không bỏ qua khách đã gặp (`guests_seen`) → món của khách quen cũ có thể được chọn lại | Thêm điều kiện `guest["id"] not in self.guests_seen` |
| N5 | `chonoi/sim/quan.py:339-342` | `commitment_served.amount` **không** nhân `quality_tiers` (chỉ khách lẻ nhân, `quan.py:889-890`); US5.9 viết "giá món phục vụ" chung | Chốt trong spec: đơn hẹn dùng `fresh_min` (US5.8) chứ không nhân hệ số chất lượng |
| N6 | `chonoi/sim/quan.py:366-439` | `_seat_customer_v3` **bỏ qua** `order_style` (`default_service_style: "quick"` trong contract) — `dish_pool` của kiểu thắng | Ghi 1 dòng vào plan: "v3: `dish_pool` thay `order_style` cho khách lẻ" |

---

## Phần 3 — Ba điểm Coder tự báo

### 1. "Mất cọc" (US5.6/5.7) vs "giữ cọc" (§Đường ghi tiền/US2.4) — **Coder ĐÚNG, spec sai chữ**

US2.4 (`spec.md:42`) là **quy tắc sổ** rõ ràng: "Trượt/nhả: `money −= penalty`, **giữ cọc**", và AC#4 (`spec.md:211`) cũng ghi "trượt → `−penalty`". US5.6/5.7 viết "mất cọc" là **văn kể**, không phải công thức. Code theo US2.4 → đúng.

**Hệ quả kinh tế (đã đo)**: `penalty_ratio = 1.0` nên `penalty = payout`; giữ cọc 0.3 → **lỗ ròng = 0.7 × payout** mỗi lần trượt, và ví **âm** nếu chưa kiếm đủ (MINOR-1). Ví dụ O3: nhận +20, trượt −69 → `money = −49`. O8: `−160`. Nếu "mất cọc" theo nghĩa đen (mất 0.3, không phạt thêm) thì lỗ ròng = 0 — nhẹ hơn nhiều.

**Sửa**: giữ code, **sửa chữ** US5.6/5.7 thành "giữ cọc, trừ `penalty`", và chốt chính sách ví âm (MINOR-1). Nếu muốn "mất cọc" đúng nghĩa thì hạ `penalty_ratio` xuống ~0.3 và bỏ cộng cọc — nhưng đó là đổi luật, phải làm ở bước 6 chứ không phải sửa lén ở bước 5.

### 2. `window_ticks` 300 tick (5 s) < `cook_s` 6–12 s — **không phải chỉ là cân bằng: nhánh "đúng hạn" KHÔNG CHẠM TỚI ĐƯỢC**

Đã kiểm bằng chạy thật (MAJOR-1): nấu trước **bất khả thi** vì `serve_dish` buộc `order_id` trùng id khách hẹn, mà khách chưa tới thì `cook_choice` tạo `order_id = None`; giao món nấu trước cho khách hẹn trả `[]` (không giao được). Nên "buộc pre-cook" **không thực hiện được** với code hiện tại; chỉ O1 (`cook_s 4`) giao đúng hạn được, và chỉ khi bắt đầu nấu đúng tick khách tới. 8/9 thẻ catalog **luôn** trễ → `payout × 0.7` → thấp hơn khách lẻ cùng món. Đây là lỗ cơ chế + lỗ kinh tế, phải sửa (nới `window_ticks` hoặc cho gán phần nấu sẵn), không thể đẩy sang playtest.

### 3. `customer_queue.max_waiting: 6` — **chấp nhận được nhưng phải chốt vào spec, không để trong code**

Đo được: ca đầy đủ (4 bàn, 8 s/khách, 180 s) → 23 lượt khách, người chơi không phục vụ: 3 khách bị trả về `queue_full`, 6 khách còn trong hàng lúc đóng ca. Tức cap **có tác dụng thật** (không phải số chết) và là thứ tạo ra "cầu > công suất" của Test #8. `6 = 1.5 × số bàn` là hợp lý về mặt UI (hàng chờ phải vẽ được). Vấn đề: spec **thiếu số này** và plan chỉ ghi "cap độ dài hàng chờ" (R1) — số cân bằng phải nằm trong dữ liệu **và** trong spec. Sửa: thêm `customer_queue` vào §Requirements của spec + 1 dòng vào plan ("6 = 1.5 × tables, tinh chỉnh sau playtest"), và ghi rõ khách hẹn **không** chịu cap.

---

## Phần 4 — Các điểm soi khác (kết quả)

| Câu hỏi | Kết quả |
|---|---|
| Snapshot thêm `queue` có phá v2? | **Không.** v2: `"queue" in snapshot()` False; golden v2/contract 4/4; inject trường vô điều kiện → 6 ca đỏ (lưới thật) |
| Hết ca mà đơn chưa giao → `commitment_missed reason=closing`; 3 test cũ cập nhật kỳ vọng có ghim bug? | **Không ghim bug.** Hành vi đúng US5.6 (khách bỏ đi → trượt). `test_commitments.py`/`test_market.py` cập nhật `money = deposit − penalty` và **đặt trước uy tín** `3.6 − miss_reputation_delta` để giữ nguyên điều test muốn kiểm (hạng đơn theo uy tín, cọc cộng dồn) — chấp nhận được, đã đọc cả 3 ca |
| `fresh_avg_u` tính bằng đơn vị nguyên `u`? | **Đúng**: `sum(units) // len(items)` → `int` (đo `type(...) is int`), so `fresh_min × FRESH_SCALE` và `quality_tiers` cũng bằng `u` |
| `fresh_min` chỉ tier 3 đòi? | **Đúng**: O8 tier 3 fresh 60 → `commitment_rejected`; O8 fresh 70 → `commitment_served`; O3 tier 1 fresh 60 → `commitment_served` |
| `can_close_early` False khi còn đơn? | **Đúng**: còn đơn `accepted` → False; hết đơn + kho rỗng → True; thêm `self.queue` vào điều kiện sớm |
| Test mới có ghim bug? | **Không** (đọc cả 23 ca). Nhưng `test_serve_inside_window_pays_payout_minus_deposit` (`test_night_shift.py:269`) **né** MAJOR-1 bằng cách gán lại `commitment_arrival` — không phải ghim bug, nhưng làm test xanh trong khi nhánh thật không chạy được |
| `chonoi/web/`, `runner.py`, `SAVE_VERSION`, `live.py` bị đụng? | **Không.** `git diff --name-only 63f7992..HEAD` không có tệp nào trong số đó; `checkpoint.py:21 SAVE_VERSION = 1`. Đã thử thêm: `pack`/`unpack` giữ **danh tính** `commitment_spawns[i]["commitment"] is commitments[j]` (memo theo `id`), `release_commitment` chạy đúng sau khi unpack, snapshot trước/sau trùng khớp |
| Tất định? | **Có.** `--mode day --ruleset cho-noi-v3 --seed 1 --ticks 600` hai lần → cùng md5; `check.sh` xác nhận gather/quan/day cùng seed ra cùng byte |
| Toàn bộ test + `check.sh` | **308 test OK** (4 skip); `test_golden_baseline.py` **4/4 OK**; `check.sh` **PASS** cả 3 bước |

---

## Ba điều quan trọng nhất

1. **BLOCKER-1: `cook_choice("chao_trang")` nổ `ZeroDivisionError` dưới v3** (`quan.py:594`, chia cho `len(items)` khi công thức rỗng). Đây là đường `POST /cook` của `live.py:424`, và tình huống kích hoạt (giỏ rỗng vào ca tối) là Edge Case **bình thường** của spec. v2 không nổ → hồi quy của bước 5. Sửa 1 dòng (`if items else None`).
2. **Đơn hẹn hiện là khoản lỗ, không phải khoản lãi, vì hai lỗ cơ chế**: (a) cửa sổ giao 5 s < `cook_s` 6–12 s **và** không thể nấu trước (`serve_dish` buộc `order_id` trùng id khách) → 8/9 thẻ luôn trễ → `payout × 0.7` thấp hơn khách lẻ; (b) nguyên liệu của đơn **không được bảo vệ** trước giờ hẹn — khách lẻ lấy mất, đơn trượt vô cớ (6/6 seed với giỏ tối thiểu). Cộng thêm (c) giữ chỗ chợ `recipe × portions` nhưng ca tối chỉ tiêu một công thức → 4/6 con cá bị treo cho đơn O1.
3. **Phần đúng thì đúng thật, đã kiểm bằng chạy thật chứ không dựa vào test của Coder**: sổ cọc không trả hai lần (giao đúng → tổng ví = `payout`; giao trễ → `payout × late_ratio`); hàng chờ không ngõ cụt (FIFO, không mất kiên nhẫn, `queue_full` có log, 23/23 khách không mất tích); `customer_type` là luồng RNG riêng không đụng `customer_dish`; v2/contract byte-identical (golden 4/4 + inject làm đỏ 6 ca); golden v3 sinh lại đúng phạm vi (chỉ thêm khóa `queue`, pha gather y nguyên); `fresh_avg_u` nguyên `u`, `fresh_min` chỉ tier 3, `can_close_early` đúng; checkpoint v3 giữ danh tính tham chiếu.

## Một điều Coder làm tốt

**Đóng trọn bốn phát hiện của review bước 4 và giữ kỷ luật kiểm dữ liệu lúc nạp cho các khối mới.** Trong cùng khoảng diff này, Coder đã vá MAJOR-1 của bước 4 đúng cách (giữ chỗ chợ tính **lúc bán** qua tham chiếu sống `market_commitments`, không đóng băng — có test `test_commitment_accepted_mid_shift_is_respected`), gom vị từ cửa sổ thành **một** hàm `market_open` dùng chung cho đường bán và snapshot (MINOR-1) kèm test biên `3599/3600/8999/9000`, và thêm `_check_commitments` để `portions` sai ra `BadInput` lúc nạp thay vì `KeyError` giữa ca (MINOR-2). Bước 5 tiếp tục đúng khuôn đó: `_check_customer_types`/`_check_quality_tiers`/`_check_customer_queue` kiểm dữ liệu mới ngay lúc nạp (id duy nhất, `dish_pool` thuộc ba nhóm luật biết, số hữu hạn), và `customer_queue` được đưa vào `_V3_DICT_BLOCKS` chứ không hard-code trong luật. Đây là thứ tự đúng: lỗi dữ liệu chết ở cửa vào, không nổ giữa ca. (Tiếc là đúng một phép chia trong `start_cooking` lọt lưới — BLOCKER-1.)

---

## Ghi chú về phạm vi review

- Không kiểm UI/`chonoi/web`, không kiểm `live.py --ruleset` (bước 7). US5 hôm nay chỉ chơi được ở headless + gọi API trực tiếp; `live.py` vẫn chỉ gọi `apply_vision`, đúng như đã hoãn từ `plan-step1.md`.
- Không kiểm US6/US7 (uy tín thành tài nguyên, tiến trình 5 ngày) — chưa có code; chỉ ghi MINOR-5 về `rep_on_served`.
- Probe và inject chạy trong scratchpad của phiên, không ghi vào repo. Inject hoàn nguyên **bằng `cp`** từ `scratchpad/bak/quan.py`; `git status --short` rỗng trước khi ghi tệp này.
