# Review Bước 6 — Uy tín thành tài nguyên (US6)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: `7be4e4c` (sửa plan bước 7)
**Phạm vi**: `53aaf61` (code + test), `1be0cb7` (golden v3). Diff `7be4e4c..HEAD` — 7 tệp: `chonoi/rulesets.py`, `chonoi/sim/day.py`, `chonoi/sim/quan.py`, `tests/fixtures/golden/v3/{day.jsonl,manifest.json}`, `tests/test_night_shift.py`, `tests/test_reputation.py`. **Không có** `chonoi/web/`, `runner.py`, `live.py`, `checkpoint.py` (đã kiểm bằng `git diff --name-only`); `checkpoint.py:21 SAVE_VERSION = 1` không đổi.
**Cách review**: đọc diff + `plan-step6.md` + §US6 + `review-step5.md`, rồi **chạy thật**: 5 điểm chết người, 5 nhóm probe độc lập (không dùng test của Coder), 1 lần inject bug rồi hoàn nguyên **bằng `cp`**, chạy toàn bộ test + `test_golden_baseline.py` + `test_vision_campaign.py` + `check.sh`.
**Không sửa code.** Bản sao lưu nằm trong scratchpad của phiên; `git status --short` rỗng trước khi ghi tệp này.

## Kết luận nhanh

| Mức | Số lượng |
|---|---|
| BLOCKER | 0 |
| MAJOR | 0 |
| MINOR | 6 |
| NIT | 8 |

**Verdict: ĐẠT — không có BLOCKER/MAJOR, 5 điểm chết người đều qua bằng chạy thật.** Công thức nhịp và giá khớp spec từng số, khách hẹn không bị đổi giá, `contract_book` mở đúng đơn thứ 3, v2/contract byte-identical (golden 4/4 + inject làm đỏ 6 ca). Sáu MINOR đều là **lỗ hổng thiết kế/tài liệu/kiểm dữ liệu**, không phải lỗi tiền hay lỗi sập: giá khách lẻ áp **lúc giao** chứ không phải lúc khách vào (lệch plan 6.3), `served.base_price` ≠ `paid.base_price`, `_check_rep_rules` cho phép `price_gain` tạo **giá âm**, lịch đến **re-phase** khi uy tín đổi giữa ca, `test_queue_is_capped_by_data` chạy trên tuning đã sửa, và plan vẫn ghi sai số hiệu test. Nên vá MINOR-3 và MINOR-6 (rẻ) trước khi mở PR.

---

## Phần 1 — Năm điểm chết người: kết quả kiểm chứng

### 1. Contract/v2 byte-identical? + inject bug — **ĐẠT**

`test_golden_baseline.py`: **4/4 OK** (contract + v2 + v3). Inject trường vô điều kiện vào `QuanSim.snapshot()` (`quan.py:230-231`, thêm `s["_probe_injected"] = 1` ngay trước khối `if self.ruleset_version == VERSION_V3: s.update(self._snapshot_v3())`):

```
FAILED (failures=6)   # contract, v2 gather/quan/day, v3 day/gather/quan đều đỏ
```

Hoàn nguyên **bằng `cp`** từ `scratchpad/bak/quan.py` → 4/4 OK lại, `git status --short` rỗng. Golden là lưới thật.

**Phạm vi golden v3 sinh lại — đúng, hẹp**: so từng dòng cũ↔mới, `day.jsonl` **2243 dòng = 2243 dòng**, chỉ **6 dòng đổi**, tất cả ở pha `quan`:

```
cũ: event no_dish  tick 11400  (phase_tick 600)
mới: event no_dish tick 11445  (phase_tick 645)   + 5 snapshot 11400..11440 dời lên một dòng
```

Đây **chính là** hệ quả của bước 6: `commitment_missed` O1 ở `phase_tick 600` làm uy tín `3.0 → 2.5`, nên `interval_eff` đổi `480 → 525` tick **ngay trong tick đó** (`_customers_leave` chạy trước `_spawn_customer`, `quan.py:949-954`), lượt khách thứ hai dời từ 600 sang 645. `v3/gather.jsonl` và `v3/quan.jsonl` **không đổi sha**. Không có khóa snapshot nào bị thêm/xoá.

### 2. Nhịp theo uy tín đúng công thức? — **ĐẠT**

`_reputation_interval_ticks()` (`quan.py:370`) so với công thức viết lại độc lập `max(floor, base − (rep − rep0) × gain) × TICK`, `base = 8 s` (override v3), `gain = 1.5 s`, `floor = 4 s`, `rep0 = 3.0`:

| rep | code | công thức | thô (s) |
|---|---|---|---|
| 0.0 | 750 | 750 | 12.500 |
| 2.0 | 570 | 570 | 9.500 |
| 3.0 | 480 | 480 | 8.000 |
| 4.5 | 345 | 345 | 5.750 |
| 5.0 | 300 | 300 | 5.000 |

**Khớp cả 5 mức.** Kiểm thêm bằng hành vi (ghim `left_reputation_delta = 0`, không phục vụ, 10 800 tick): số lượt spawn = số tick "đến hạn" theo công thức, đúng từng lượt — rep 0.0 → **15** lượt, rep 3.0 → **23**, rep 4.5 → **31** (đếm `customer_arrived` + `customer_left(queue_full)` + `customer_left(closing)`). Uy tín cao thật sự đông hơn.

### 3. Giá khách lẻ theo uy tín, khách hẹn KHÔNG đổi? — **ĐẠT**

Khách lẻ (`lau_ca_linh_dien_dien`, menu 120, nguyên liệu tươi ~99.5 → hệ số chất lượng 1.0), đọc `paid.base_price`:

| rep | paid.base_price | kỳ vọng `floor(120 × (1+(rep−3)×0.05))` | tip |
|---|---|---|---|
| 0.0 | 102 | 102 | 25 |
| 2.0 | 114 | 114 | 28 |
| 3.0 | 120 | 120 | 30 |
| 4.5 | 129 | 129 | 32 |
| 5.0 | 132 | 132 | 33 |

Khách hẹn O1 (`goi_bong_sung`): `commitment_served.amount = 33` **y hệt** ở rep 3.0 và 4.5 (`payout 46 − deposit 13`). Đường khách hẹn đi qua `_settle_commitment` (`quan.py:1040-1042`) và **return sớm**, không chạm `_reputation_price`. Đúng R2.

### 4. `contract_book` mở 3 đơn? — **ĐẠT**

```
chưa mua        : _max_commitments=2  sổ=['O1','O2']
đã mua (cấp 1)  : _max_commitments=3  sổ=['O1','O2']      (accept 2 thẻ)
đã mua + accept 3 thẻ: sổ=['O1','O2','O3']
mua basket      : _max_commitments=2  sổ=['O1','O2']
chưa mua + accept 3 thẻ -> BadInput: đã nhận đủ 2 đơn   (lỗi không đổi trạng thái)
```

Entry dữ liệu: `shop_extra.contract_book = [{"level": 1, "price": 220, "max_commitments": 3}]`. `_max_commitments()` (`day.py:163`) đọc `state.upgrades["contract_book"]`, lấy `upgrade_entry(...)["max_commitments"]`, và `accept_commitment` lẫn nhánh `auto_accept` (`day.py:224`) dùng **cùng** số này.

### 5. v2 không đổi? — **ĐẠT**

`apply_vision` (v2/contract) **không** có `rep_rules`; `QuanSim.rep_rules is None` (`quan.py:71`); `_reputation_interval_ticks()` trả `int(round(15 × 60)) = 900` tick (base v2 15 s) và `_reputation_price(60) = 60`, `_reputation_price(40) = 40` ở rep 4.5. Đường cũ nguyên vẹn; bằng chứng byte là golden contract/v2 (mục 1).

---

## Phần 2 — Phát hiện

### MINOR

#### MINOR-1 — Giá khách lẻ áp **lúc giao**, không phải lúc khách vào: lệch plan 6.3 và **không cập nhật spec/plan**

**Vị trí**: `chonoi/sim/quan.py:1043-1049` (`price = event[1]["base_price"]` rồi `_reputation_price(price)` trong `_interact`). Plan: `plan-step6.md:20` — "Giá khách lẻ **áp ở `_spawn_customer`** khi chọn món". Spec §US6.3 (`spec.md:92`) chỉ ghi công thức, **không** ghi thời điểm áp.

**Bằng chứng (đã chạy)** — ghim uy tín tay ngay trước khi giao, món `lau_ca_linh_dien_dien` (menu 120, `fresh_avg_u` 23 880 → hệ số chất lượng 1.0 nên không lẫn):

```
rep lúc VÀO=3.0 giao=4.5 -> paid.base_price=129  (giá theo lúc VÀO=120, theo lúc GIAO=129)
rep lúc VÀO=4.5 giao=3.0 -> paid.base_price=120  (giá theo lúc VÀO=129, theo lúc GIAO=120)
```

Cơ chế thật (không ghim tay): cho 4 khách hết kiên nhẫn bỏ đi → uy tín `3.0 → 2.6`; khách kế vào sau được trả theo uy tín đã tụt — `paid.base_price = 166` cho món menu 200 (hệ số `0.98 × 0.85`), không phải giá par 200. Ca ghim tay ở trên mới **phân biệt được lúc vào vs lúc giao**; cơ chế thật chỉ cho thấy uy tín tụt giữa ca **đổi giá thật**, còn chiều "theo lúc giao" là kết luận từ ca ghim tay + đọc code (`_reputation_price` gọi trong `_interact`, dùng `self.reputation` hiện tại).

**Vì sao là vấn đề**: đây là một **quyết định thiết kế** đổi so với plan mà chỉ được ghi trong **thông điệp commit** và một comment code — không có trong `spec.md`/`plan-step6.md`, nên người đọc tài liệu tham chiếu (AGENTS.md: "Tài liệu tham chiếu ở `docs/contracts/` và `specs/`") sẽ hiểu sai. Hệ quả hành vi: uy tín tụt giữa ca làm **mọi khách đang chờ** trả rẻ hơn, kể cả khách đã vào từ lúc uy tín cao.

**Vì sao KHÔNG phải bug tiền**: `_pay_customers` (`quan.py:1077`) đọc đúng `customer["base_price"]` đã áp, nên tiền vào ví khớp giá đã tính; không có đường nào áp hai lần hay bỏ sót.

**Sửa cụ thể** (chọn 1, rồi ghi vào spec):
- (a) **Giữ code** (rẻ, hợp chỗ "trả tiền thì tính tiền"), thêm 1 dòng vào §US6.3: "áp tại thời điểm giao món, theo uy tín hiện tại; `base_price` của khách là `None` cho tới lúc giao" và sửa `plan-step6.md:20`. **Khuyến nghị (a).**
- (b) Làm đúng plan: tính giá lúc `_spawn_customer`, lưu vào `customer["base_price"]`; khi đó phải đổi `_pay_customers`/`_interact` để không tính lại, và sửa `test_walkin_price_scales_with_reputation` (test này đang **ghim** ngữ nghĩa "lúc giao" — xem Phần 4).

#### MINOR-2 — `served.base_price` ≠ `paid.base_price`: log/HUD bước 7 sẽ thấy hai giá cho cùng một món

**Vị trí**: `quan.py:1043-1060` — `serve_dish` trả `("served", {**dish})` với `base_price` **gốc** (giá menu), còn `customer.update(base_price=price)` mới là giá sau uy tín + chất lượng.

**Bằng chứng (đã chạy)**: rep 4.5, món menu 120 → `served.base_price = 120` nhưng `paid.base_price = 129`. Ở v2 hai sự kiện **luôn bằng nhau** (không có nhánh v3); ở bước 5 chúng bằng nhau với món tươi (hệ số chất lượng 1.0). **Bước 6 làm lệch thành chuẩn** ở mọi rep ≠ 3.0.

**Vì sao là vấn đề**: UI bước 7 vẽ giá từ `served` sẽ hiện sai giá; log không tái dựng được số tiền từ một sự kiện.

**Sửa cụ thể** (1 dòng): sau khi tính xong, gán lại vào sự kiện — `event[1]["base_price"] = price` trước `return event` (hoặc bỏ `base_price` khỏi `served` và để `paid` là nguồn duy nhất, ghi vào spec §Sự kiện).

#### MINOR-3 — `_check_rep_rules` cho phép `price_gain` tạo **giá ÂM**: giao khách bị **trừ tiền**

**Vị trí**: `chonoi/rulesets.py:157-169` (`_check_rep_rules`) chỉ kiểm `price_gain ≥ 0`; `quan.py:384-393` (`_reputation_price`) không kẹp sàn.

**Bằng chứng (đã chạy)** — `apply_v3` với `price_gain` đổi trong dữ liệu:

```
price_gain=0.05 (dữ liệu thật): rep 0.0 -> giá món 40 = 34
price_gain=0.34: nạp OK -> rep 0.0 -> giá món 40 = -1   <-- ÂM
price_gain=0.50: nạp OK -> rep 0.0 -> giá món 40 = -20  <-- ÂM
```

**Vì sao là vấn đề**: `_pay_customers` cộng thẳng `price + tip` vào ví → phục vụ khách **làm mất tiền**, và tip âm thì `if tip > 0` chặn luôn uy tín. Đây đúng loại lỗi mà `_check_market`/`_check_commitments` sinh ra để chặn ("lỗi gõ dữ liệu phải ra `BadInput` lúc nạp", review bước 3 MINOR-3, bước 4 MINOR-2). `0.5` là gõ nhầm rất dễ từ `0.05`.

**Sửa cụ thể** (2 dòng, trong `_check_rep_rules` — truyền thêm `tuning` hoặc `reputation_min`/`reputation_initial`):

```python
if 1 + (reputation_min - reputation_initial) * rules["price_gain"] <= 0:
    raise BadInput("rep_rules.price_gain làm giá khách lẻ âm ở uy tín thấp nhất")
```

Kèm 1 ca trong `RepRulesDataTests`.

#### MINOR-4 — Lịch đến **re-phase** khi uy tín đổi giữa ca: khoảng cách thật ≠ `interval_eff`

**Vị trí**: `quan.py:1258-1259` — `due = ... (self.phase_tick - first) % interval == 0`, với `interval` tính lại **mỗi tick** từ uy tín hiện tại.

**Bằng chứng (đã chạy)**:

```
(a) rep 3.0 -> 2.5 tại tick 600 (như golden v3 day):
    lượt đến: 120, 645        -> lượt đáng lẽ ở 600 bị DỜI 45 tick
(b) gọi thật release_commitment("O1") tại tick 601 (commitment_broken, break_reputation_delta -0.75):
    release -> customer_left(released) + commitment_broken, rep 3.0 -> 2.25
    lượt đến: 120, 600, 668   -> cách nhau 68 tick = 1.13 s, trong khi interval_eff = 548 tick = 9.1 s
    gap đo được: [480, 68, 548, ...]
```

Tức là: uy tín đổi **đúng/sát** một lượt đến thì lượt kế bị dời tới **một interval** hoặc bị **dồn** xuống còn ~1/8 interval. Với dữ liệu thật, `break_reputation_delta = -0.75` là mức đổi lớn nhất, nên (b) **với tới được bằng API công khai** (nhả đơn ngay sau khi khách vào).

**Vì sao là vấn đề**: US6.2 nói "nhịp khách" là `interval_eff`; khi uy tín đổi, khoảng cách giữa hai khách liên tiếp **không** còn bằng `interval_eff` — nó theo pha cố định `first + k×interval`. Không sập, không mất khách (đã đếm: số lượt = số tick đến hạn), nhưng là artifact của cách chọn mốc.

**Sửa cụ thể**: neo vào **lượt đến trước** thay vì pha cố định — thêm `self._next_customer_tick`, khởi tạo `first`, mỗi lần spawn đặt `self._next_customer_tick = phase_tick + interval_eff`; `due = phase_tick >= self._next_customer_tick`. Khi đó uy tín đổi chỉ **co/giãn** nhịp về sau, không dời/dồn lượt đã hẹn. Kèm 1 test: đổi `sim.reputation` ngay sau một lượt đến → khoảng cách lượt kế **đúng** `interval_eff` mới.

#### MINOR-5 — `test_queue_is_capped_by_data` giờ chạy trên **tuning đã sửa** (`left_reputation_delta = 0`)

**Vị trí**: `tests/test_night_shift.py:107-113` (pin trong `QueueTests.setUp`), ca `tests/test_night_shift.py:150-162`.

**Bằng chứng (đã chạy)** — chạy lại đúng phép đếm của test với hai cấu hình:

```
left_reputation_delta= 0  : scheduled=10 arrived=2 queue=6 queue_full=2 tổng=10  PASS
left_reputation_delta=-0.1: scheduled=10 arrived=2 queue=5 queue_full=2 tổng= 9  FAIL
```

Tức là **pin là cần thiết** (không pin thì công thức đếm sai vì nhịp đã đổi), và test **vẫn đo đúng CAP hàng chờ** (queue ≤ cap, `queue_full` có log).

**Vì sao vẫn ghi**: test tuyên bố "**Không khách nào mất tích**" (`test_night_shift.py:160`) nhưng giờ chỉ kiểm được tính chất đó **khi uy tín đứng yên** — đúng cấu hình không còn là cấu hình chạy thật. Phép đếm theo công thức cũng **không phân biệt** "ít lượt spawn vì nhịp dài ra" với "một khách bị mất log", nên lưới an toàn cho lỗi mất khách yếu đi đúng chỗ bước 6 vừa làm nhịp phụ thuộc uy tín.

**Sửa cụ thể**: giữ pin cho ca cap, **thêm 1 ca** chạy tuning thật (không pin) và kiểm bằng **danh tính id**: gom id từ `customer_arrived`, `customer_left(queue_full)`, `customer_left(closing)` và `snapshot()["queue"]` → mọi id xuất hiện phải xuất hiện trong ít nhất một tập (không id nào biến mất). Cách này không cần công thức `scheduled`.

#### MINOR-6 — Tài liệu lệch code: plan ghi sai số hiệu test, sai chỗ áp giá, sai kết quả kiểm tay ở rep 0

**Vị trí**: `docs/design/plan-step6.md`:
- dòng 5 và dòng 31: "**Test #14–#16**" — **spec chỉ có #1–#14** (`spec.md:209-224`), và uy tín là **#11** (`test_reputation_effects`). Plan sai; Coder đúng (docstring `tests/test_reputation.py:3` ghi "Test #11").
- dòng 20: "áp ở `_spawn_customer`" — code áp lúc giao (MINOR-1).
- dòng 45: "rep 0 → **nhịp kẹp sàn**, giá thấp" — **sai**: rep 0 cho `interval = 12.5 s` = **750 tick**, không chạm sàn (đo ở mục 2).
- Ngoài ra §US6 Independent Test (`spec.md:88`) đọc **`customer_spawned`** — sự kiện này **không tồn tại** trong code (sự kiện thật là `customer_arrived`; cùng lỗi chữ ở US5 `spec.md:73`).

**Vì sao là vấn đề**: plan là tài liệu tham chiếu cho bước sau; ba chỗ sai này sẽ làm người review bước 7 đối chiếu nhầm. Repo đã có tiền lệ sửa plan theo code (`0a4e70e docs: correct the step 6 plan against the code`) — bước này chưa làm.

**Sửa cụ thể**: sửa 4 chỗ trên (Test #11; áp giá lúc giao; rep 0 = 12.5 s không kẹp; `customer_spawned` → `customer_arrived`), cùng 1 dòng vào `spec.md` §US6.3 cho thời điểm áp giá.

### NIT

| # | Vị trí | Phát hiện | Sửa |
|---|---|---|---|
| N1 | `chonoi/live-features-v3.json:74` | `interval_floor_s: 4` là **dữ liệu chết** với dữ liệu hiện tại: interval thô nhỏ nhất là **5.0 s** tại rep 5.0 (dư 1.0 s) — R1 ("nhịp âm khi uy tín cao") **không chạm tới được**. Coder đã ghi đúng trong `test_interval_is_clamped_at_floor` | Ghi 1 dòng vào plan/spec: "sàn 4 s là lưới an toàn, không chạm với dữ liệu hiện tại; test dùng gain dựng riêng" |
| N2 | `chonoi/sim/day.py:163-175` | `_max_commitments` đọc `state.upgrades` thay vì `state.active_upgrades` → **hiệu lực NGAY** khi cấp đổi (đo: `2 → 3` mà không dựng Ngày mới), khác `basket`/`stove` (chờ `active_upgrades`). Docstring ghi "từ Ngày sau như các nâng cấp khác" là **sai cơ chế**. Hôm nay không với tới được (mua chỉ ở pha shop, sau khi bảng đã mở) | Đọc `active_upgrades` cho khớp hệ thống, hoặc sửa docstring nói rõ "đọc cấp đã mua, không qua active" |
| N3 | `chonoi/rulesets.py:226-231` | `shop_extra.contract_book[].max_commitments` **không kiểm kiểu** lúc nạp; `_max_commitments` lặng lẽ bỏ qua giá trị sai. Đo: `max_commitments = "3"` (chuỗi) → nạp OK, `_max_commitments = 2` | Kiểm `type(...) is int and > 0` cho entry `shop_extra` có khóa `max_commitments` → `BadInput` |
| N4 | `chonoi/rulesets.py:157-169` | `rep_rules` **không chặn khóa lạ** (đo: thêm `typo_key` → nạp OK) | Kiểm tập khóa đúng `{"traffic_gain_s","price_gain","interval_floor_s"}` |
| N5 | `chonoi/rulesets.py:167-169` | `interval_floor_s > customer_interval_s` không bị chặn → rep0 **hết trung tính**. Đo: floor 20 s, base 8 s → interval tại rep0 = **1200** tick (base 480) | Kiểm `interval_floor_s <= customer_interval_s` |
| N6 | `chonoi/rulesets.py:167-169`, `quan.py:383` | `interval_floor_s > 0` nhưng `× 60` **làm tròn về 0 tick** → `ZeroDivisionError`. Đo: floor 0.001 + gain 10.0 → `interval_ticks = 0` → `ZeroDivisionError: integer modulo by zero`. Cần **hai** giá trị sai nên khó xảy ra | Kiểm `interval_floor_s * TICK >= 1`, hoặc `max(1, int(round(...)))` ở `_reputation_interval_ticks` |
| N7 | `quan.py:1048-1054` | Hệ số uy tín **nhân cả tip** (`tip = floor(price × tip_rate)` sau khi đã áp uy tín): tip 25 → 33 từ rep 0.0 lên 5.0, nên tổng thu nhập nhạy hơn hệ số giá. Và thứ tự `uy_tín → chất_lượng` (floor hai lần) **thấp hơn 1 đồng** so với thứ tự ngược ở nhiều món (đo: menu 25, r 0.075, q 1.25 → 32 vs 33) | Ghi cả hai vào §US6.3 (tip theo giá; thứ tự nhân) để người cân bằng biết |
| N8 | `tests/fixtures/golden/v3/day.jsonl` | Golden v3 **không phủ** `_reputation_price`: kịch bản `day-stock.json` không phục vụ khách nào (chỉ `no_dish`), nên phần giá chỉ có unit test che | Thêm 1 ca golden có bot phục vụ 1 khách lẻ, hoặc ghi rõ trong plan "giá khách lẻ do unit test che" |

---

## Phần 3 — Ba điểm Coder tự báo (đánh giá)

### 1. Ca 2 "chưa đạt" vì công thức kẹp **sàn** — **Coder ĐÚNG, đề của bước này sai hướng**

Đo lại toàn dải `rep ∈ [0, 5]` bước 0.1: interval thô nhỏ nhất **5.0 s** (rep 5.0), lớn nhất **12.5 s** (rep 0.0). Sàn 4 s **không bao giờ chạm** (dư 1.0 s). Vì vậy "uy tín thấp → nhịp dài ra" là **đúng công thức spec** (`base − (rep − rep0) × gain` với `rep < rep0` cho hiệu dương), không phải lỗi kẹp sàn.

**Đánh giá thiết kế**: công thức **hợp lý** — tuyến tính, đối xứng quanh `rep0 = 3.0`, cho uy tín tác dụng thật cả hai chiều (rep 5.0: 8 s → 5 s, **+60 %** lượng khách; rep 0.0: 8 s → 12.5 s, **−36 %**). Đo bằng hành vi: 31 lượt (rep 4.5) vs 23 (3.0) vs 15 (0.0) trong 180 s. **Hai lưu ý thiết kế**:
- (a) Chiều uy tín thấp làm ca **dễ hơn** (ít khách hơn → ít nghẽn hơn). Đây là hệ quả tự nhiên của "hai lưỡi", nhưng nó **làm yếu áp lực "cầu > công suất" của US5** đúng với người chơi đang chơi dở — nên chốt trong spec là "cố ý" hay siết lại.
- (b) Sàn 4 s là **dữ liệu chết** hôm nay (N1): nếu muốn R1 có nghĩa thật thì hạ sàn xuống dưới 5 s (vd. 3 s) hoặc tăng `traffic_gain_s`; còn nếu giữ thì ghi rõ "lưới an toàn".

### 2. "Plan 6.3 sai" (áp giá ở `_spawn_customer` vs `_interact`) — **Coder đúng về chỗ code, nhưng chưa sửa tài liệu**

Cách sửa của Coder (áp lúc giao, trong `_interact`) **nhất quán với thiết kế sẵn có**: khách lẻ v3 sinh ra với `base_price: None` (`quan.py:553`) và giá chỉ được biết lúc phục vụ — đúng như đường v2 (v2 cũng tính giá lúc giao, chỉ khác là không có hệ số uy tín/chất lượng). Nên **không phải bug**, và **không cần thêm trường trạng thái** vào khách.

Nhưng: (i) plan vẫn ghi `_spawn_customer` (MINOR-6); (ii) hệ quả "uy tín tụt giữa ca → khách đang chờ trả rẻ hơn" **chưa được chốt** ở spec (MINOR-1); (iii) `served.base_price` thành giá cũ (MINOR-2). Sửa đúng là: **giữ code, sửa plan + spec**, và vá MINOR-2.

### 3. "Spec chỉ có #1–#14, uy tín là #11 chứ không phải #14–#16" — **Coder ĐÚNG**

Đã kiểm `specs/005-gameplay-v3/spec.md:209-224`: danh sách Acceptance Criteria **đúng 14 mục**, `#11 = test_reputation_effects — uy tín đổi hạng đơn, nhịp khách, giá khách lẻ`. Không có #14–#16. Plan `plan-step6.md:5,31` sai. Bảng "Thứ tự triển khai" (`spec.md:235`) cũng ghi bước 6 "Đạt khi: Test #11 qua".

---

## Phần 4 — Các điểm soi khác (kết quả)

| Câu hỏi | Kết quả |
|---|---|
| Giá theo uy tín **lúc giao** → uy tín tụt giữa ca làm khách sau trả rẻ hơn: **lỗi?** | **Không phải lỗi tiền** (tiền khớp giá đã tính), nhưng là **quyết định thiết kế chưa chốt** (MINOR-1). Đo: 4 khách bỏ đi → rep `3.0 → 2.6`; khách kế trả theo 2.6 chứ không phải 3.0 |
| Test mới có **ghim bug**? | **Không ghim bug.** Đọc cả 13 ca. Nhưng `test_walkin_price_scales_with_reputation` **ghim ngữ nghĩa "áp lúc giao"** — một quyết định **chưa có cơ sở trong spec**; nếu chọn phương án (b) của MINOR-1 thì phải sửa ca này. `test_interval_is_clamped_at_floor` dùng gain dựng riêng (10.0) để chạm sàn — đúng cách, và nó **ghi đúng** rằng dữ liệu thật không chạm sàn |
| `test_queue_is_capped_by_data` còn đo đúng thứ nó tuyên bố? | **Có cho phần cap**; pin là **cần thiết** (đo: không pin → 9 ≠ 10). Nhưng tính chất "không khách nào mất tích" giờ chỉ kiểm với uy tín đứng yên (MINOR-5) |
| `chonoi/web/`, `runner.py`, `SAVE_VERSION`, `live.py` bị đụng? | **Không.** `git diff --name-only 7be4e4c..HEAD` không có tệp nào trong số đó; `checkpoint.py:21 SAVE_VERSION = 1`; `live.py:40,55` vẫn `apply_vision` (v2) |
| Golden v3 sinh lại đúng phạm vi? | **Có**: 6/2243 dòng đổi, tất cả pha `quan`, chỉ là `no_dish` dời 600 → 645 + 5 snapshot dời chỗ; `gather`/`quan` sha y nguyên (mục 1) |
| Tất định? | **Có.** `check.sh` bước 2: gather/quan/day cùng seed ra cùng byte |
| Toàn bộ test + golden + campaign + `check.sh` | **329 test OK** (4 skip); `test_golden_baseline.py` **4/4 OK**; `test_vision_campaign.py` **12/12 OK**; `check.sh` **PASS** cả 3 bước |
| `_check_rep_rules` chặn thiếu khối? | **Có**: bỏ hẳn `rep_rules` → `BadInput: Thiếu hoặc sai kiểu dữ liệu v3: rep_rules` |

---

## Ba điều quan trọng nhất

1. **Giá khách lẻ áp lúc GIAO, không phải lúc khách vào — code chạy đúng nhưng lệch plan 6.3 và spec không chốt.** Đo sạch (ghim uy tín tay, `fresh_avg_u` cho hệ số chất lượng 1.0): rep vào 3.0/giao 4.5 → trả 129; rep vào 4.5/giao 3.0 → trả 120. Hệ quả thật: uy tín tụt giữa ca làm khách đang chờ trả rẻ hơn. Cách sửa của Coder **hợp lý** (khách lẻ vốn có `base_price = None` tới lúc phục vụ), nhưng phải ghi vào `spec.md` §US6.3 + sửa `plan-step6.md:20`, và vá MINOR-2 (`served.base_price` 120 ≠ `paid.base_price` 129).
2. **`_check_rep_rules` có lỗ hổng cho phép giá ÂM**: `price_gain = 0.34` (gõ nhầm dễ từ 0.05) **qua cửa nạp** và cho giá món 40 = **−1** ở rep 0 → phục vụ khách **trừ tiền**. Đây đúng loại lỗi mà repo đã hai lần bắt ở bước 3/4 (`BadInput` lúc nạp); sửa 2 dòng (`1 + (reputation_min − reputation_initial) × price_gain > 0`).
3. **Phần lõi thì đúng thật, đã kiểm bằng chạy thật chứ không dựa vào test của Coder**: công thức nhịp khớp từng số ở rep 0/2/3/4.5/5 và cho đúng số lượt khách (15/23/31); giá khách lẻ khớp `floor(price × (1 + (rep−3) × 0.05))` ở 5 mức; khách hẹn **không** đổi giá (33 ở cả 3.0 và 4.5); `contract_book` mở đúng 3 đơn và không đụng nâng cấp khác; v2/contract byte-identical (golden 4/4, inject làm đỏ **6 ca**, hoàn nguyên bằng `cp`); golden v3 sinh lại đúng phạm vi (6/2243 dòng, chỉ pha `quan`); `check.sh` PASS. Ba điểm Coder tự báo **đều đúng** (ca 2 không chạm sàn; plan 6.3 sai chỗ; spec chỉ có #1–#14, uy tín là #11).

## Một điều Coder làm tốt

**Giữ kỷ luật "lỗi dữ liệu chết ở cửa vào" và nói thẳng chỗ mình lệch plan.** `_check_rep_rules` (`rulesets.py:157`) kiểm đúng thứ luật thật sự đọc — kể cả `interval_floor_s > 0` với lý do viết rõ ("nhịp khách dùng làm số chia của lịch đến (`% interval`), nên `0` làm nổ `ZeroDivisionError` giữa ca") — và `rep_rules` được đưa vào `_V3_DICT_BLOCKS` chứ không hard-code trong luật; ca `RepRulesDataTests` phủ cả 5 kiểu giá trị sai. Quan trọng hơn: Coder **không** im lặng làm theo plan sai — báo rõ ba chỗ lệch (ca 2 không chạm sàn, plan 6.3 sai chỗ áp giá, số hiệu test), và với ca 2 còn **viết thẳng vào docstring test** rằng "với dữ liệu thật (gain 1.5, base 8 s, rep tối đa 5.0) sàn 4 s CHƯA BAO GIỜ chạm" thay vì dựng một ca giả để test xanh. Đó đúng là thứ giúp review này kiểm được nhanh. (Tiếc là hai lỗ hổng kiểm dữ liệu còn lại — `price_gain` âm giá và `shop_extra.max_commitments` sai kiểu — vẫn lọt lưới: MINOR-3, N3.)

---

## Ghi chú về phạm vi review

- Không kiểm UI/`chonoi/web`, không kiểm `live.py --ruleset` (bước 7). Bước 6 hôm nay chạy được ở headless + gọi API trực tiếp; `live.py` vẫn `apply_vision` (v2), đúng như đã hoãn.
- Không kiểm US7 phần "tiến trình 5 ngày" ngoài `contract_book` (US7.2) — đó là bước 7; chỉ kiểm `_max_commitments` và luồng mua → nhận.
- Probe và inject chạy trong scratchpad của phiên, không ghi vào repo. Inject hoàn nguyên **bằng `cp`** từ `scratchpad/bak/quan.py`; `git status --short` rỗng trước khi ghi tệp này.
