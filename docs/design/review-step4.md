# Review Bước 4 — Chợ tan và thặng dư (US4)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: `8e88215` (plan bước 4)
**Phạm vi**: `b8bab33` (code + test), `6a365b2` (golden v3). Diff `8e88215..HEAD` — 11 tệp, **không có** `chonoi/web/`, `runner.py`, `checkpoint.py`, `live.py`, `headless.py` (đã kiểm bằng `git diff --name-only`).
**Cách review**: đọc diff + plan + US4 + `review-step3.md`, rồi **chạy thật**: 5 điểm chết người, ~40 ca probe độc lập (không dùng test của Coder), 10 lần inject bug rồi hoàn nguyên **bằng `cp`** (không `git checkout --`), chạy toàn bộ test + `test_golden_baseline.py` + `check.sh`.
**Không sửa code.** Mọi thử nghiệm phá hoại đã hoàn nguyên bằng `cp` từ bản sao lưu trong scratchpad; `git status --short` rỗng trước khi ghi tệp này.

## Kết luận nhanh

| Mức | Số lượng |
|---|---|
| BLOCKER | 0 |
| MAJOR | 1 (theo dõi, **không chặn merge** — xem MAJOR-1) |
| MINOR | 4 |
| NIT | 6 |

**Verdict: PASS có điều kiện.** Cơ chế US4 đúng spec và đúng plan ở cả 5 điểm chết người; contract/v2 vẫn byte-identical; golden v3 sinh lại đúng phạm vi (chỉ 1080 dòng `day`, chỉ thêm khóa `market`, không đổi giá trị nào khác). Điều kiện để đóng US4: (a) vá MAJOR-1 **trước khi bước 7 nối nhận đơn vào live**, (b) thêm 1 ca test cho biên `departure` của đường bán (MINOR-1), (c) kiểm `portions` lúc nạp (MINOR-2). Cả ba đều rẻ.

---

## Phần 1 — Năm điểm chết người: kết quả kiểm chứng

### 1. Contract/v2 byte-identical? + inject bug — **ĐẠT**

`test_golden_baseline.py`: **4/4 OK** (contract + v2 + v3). Inject trường vô điều kiện vào `GatherSim.snapshot()` (`gather.py:167`, thêm `s["_probe_injected"] = 1` ngay trước khối `if self.ruleset_version == VERSION_V3`):

```
FAILED (failures=6)   # contract, v2, v3 day/gather/quan đều đỏ
```

Hoàn nguyên **bằng `cp`** từ bản sao lưu → 4/4 OK lại, `git status --short` rỗng. Golden là lưới thật.

### 2. Không bán phần giữ chỗ? — **ĐẠT**

Probe độc lập trên `GatherSim._finish('docked')`, cửa sổ thật `[3600, 9000)`:

```
reserved={'ca_loc': 3} hold=3 -> sold=None earned=0          (toàn giỏ giữ chỗ)
reserved={'ca_loc': 2} hold=3 -> sold={'ca_loc': 1} earned=30
reserved={'ca_loc': 5} hold=3 -> sold=None earned=0          (giữ chỗ > giỏ -> kẹp 0)
reserved={'ca_loc':2,'bong_sung':2} hold=3+1 -> sold={'ca_loc': 1} earned=30
```

### 3. Cửa sổ thời gian đúng? — **ĐẠT**

**Dữ liệu thật** (`chonoi/live-features-v3.json`): `arrival_ticks = 3600`, `departure_ticks = 9000` — **không phải** 3000/9500. (3000 và 9500 là hai điểm *ngoài* cửa sổ mà plan dùng làm ví dụ thử tay ở `plan-step4.md:90-91`; tôi vẫn thử cả hai, và thử thêm đúng hai biên.)

```
tick= 2999 in_window=False events=['gather_end']            hold_left=3
tick= 3599 in_window=False events=['gather_end']            hold_left=3
tick= 3600 in_window=True  events=['market_sold','gather_end'] sold=1 earned=30
tick= 4000 in_window=True  events=['market_sold','gather_end'] sold=1 earned=30
tick= 8999 in_window=True  events=['market_sold','gather_end'] sold=1 earned=30
tick= 9000 in_window=False events=['gather_end']            hold_left=3
tick= 9500 in_window=False events=['gather_end']            hold_left=3
tick= 3000 in_window=False events=['gather_end']            hold_left=3
```

Biên đúng nửa mở `[arrival, departure)`. Headless xác nhận lại: cập bến tick 8999 → `market_sold`; tick 9000 → không (khớp `docs/design/gameplay-alpha.md:409`).

### 4. Tiền cộng cả `money` và `earned`? — **ĐẠT**

Headless `--mode day --ruleset cho-noi-v3`, cùng scenario/seed, chỉ khác có cập bến hay không:

```
không cập bến: money=20 earned=20 score=320
cập bến 4000 : money=50 earned=50 score=350 sold=[{'items': {'ca_loc': 1}, 'earned': 30}]
chênh money=30 earned=30 score=30     (đúng bằng tiền bán, không cộng đôi, không rò)
```

`money == earned` ở mọi ca (cọc 20 + bán 30 = 50). Đường `_advance` gather→quan (`day.py:370-374`) cộng đúng một lần.

### 5. v2 không bán? — **ĐẠT**

`'market' in tuning v2 = False`, `'market' in tuning.gather v2 = False` (`chonoi/live-features.json` **không có** khối `market`; `apply_vision` chỉ chép các khối vision). Cập bến tick 4000 với v2: `events=['gather_end']`, `market_earned=0`, snapshot không có `market`. Headless `--mode day --ruleset cho-noi-v2` cập bến tick 4000: **không** `market_sold`, `money=0`, `earned=0`, `gather_end reason=docked`.

---

## Phần 2 — Phát hiện

### MAJOR

#### MAJOR-1 — `market_reserved` đóng băng lúc dựng ca sáng: nhận đơn **giữa ca sáng** thì chợ bán mất hàng giữ chỗ

**Vị trí**: `chonoi/sim/day.py:292-294` (`_gather_tuning` tính `reserved_for(self.commitments, …)` **một lần**, lúc `_build_gather`), `chonoi/sim/day.py:164-183` (`accept_commitment` **không có cổng pha**), `chonoi/sim/gather.py:328` (`_sell_market` đọc `self.t["market_reserved"]` đã đóng băng).

**Bằng chứng (đã chạy)**: `DaySim` v3, scenario `accept: {"1": []}` (không nhận đơn lúc mở bảng), giỏ 3 `ca_loc`, cập bến tick 4000, **rồi** gọi `sim.accept_commitment("O3")` (món `ca_loc_nuong_trui` × 2 suất → cần 2 `ca_loc`):

```
reserved lúc dựng ca sáng = {}
bảng lúc gather: [('O1','offered'), ('O2','offered'), ('O3','offered')]
sau khi nhận O3: reserved trong child = {}   (đúng phải là {'ca_loc': 2})
bán={'items': {'ca_loc': 3}, 'earned': 90}
inv sang ca tối=[]                            (đơn O3 cần 2 ca_loc)
money=110 earned=110 commitments=[('O3','accepted')]
```

Chợ bán **cả 3** `ca_loc`, ca tối nhận giỏ rỗng trong khi sổ đơn có một đơn đã nhận cần 2 `ca_loc` → US4.3 ("chỉ bán `hold − giữ chỗ`") bị phá, và khi US5 lên thì đơn đó chắc chắn `commitment_missed` (mất cọc + uy tín).

**Vì sao là vấn đề chứ không phải giả định**: bảng đơn **có mặt trong snapshot pha gather** — probe: `phase=gather, board=[('O1','offered'),('O2','offered'),('O3','offered')]` (cũng thấy trong golden `v3/day`: mọi snapshot pha gather mang `board` + `commitments`). Tức UI bước 7 có đủ dữ liệu để vẽ bảng và cho người chơi nhận đơn **trong lúc đi sông**, và `accept_commitment` là API công khai không kiểm pha. Hôm nay **chưa với tới được** (headless chỉ nhận đơn lúc mở bảng ở `_open_board`, `live.py` chưa nối `accept`) nên **không chặn merge bước 4** — nhưng đây là bẫy đã lên đạn cho bước 7.

**Sửa cụ thể** (chọn 1, đều rẻ):
- (a) Tính lại giữ chỗ **lúc bán** thay vì lúc dựng ca: `GatherSim` nhận thêm `market_reserved` dạng *callable* hoặc `DaySim` cập nhật `self.child.t["market_reserved"] = reserved_for(...)` ngay trong `accept_commitment` khi `self.phase == "gather"` (1 dòng, cùng chỗ đã cộng cọc).
- (b) Chặn pha: `accept_commitment` ném `BadInput` nếu `self.phase != "gather"` **đầu ca** — nhưng cần một mốc "đã xuống sông" thì mới đủ; (a) an toàn hơn.
- Kèm 1 test: nhận đơn sau khi `GatherSim` đã dựng → cập bến trong cửa sổ → phần giữ chỗ của đơn mới **không** bị bán.

### MINOR

#### MINOR-1 — Biên `departure_ticks` của đường **bán** không có test nào canh; vị từ cửa sổ bị lặp ở 2 chỗ

**Vị trí**: `chonoi/sim/gather.py:326` (điều kiện bán) và `chonoi/sim/gather.py:180` (điều kiện snapshot) — hai bản sao của cùng một vị từ; `tests/test_market.py:146-154` (`test_dock_after_departure_sells_nothing` chỉ thử `departure + 500`).

**Bằng chứng (đã chạy)**: đổi **chỉ** điều kiện bán thành `arrival <= tick <= departure` (bao gồm `departure`):

```
test_market.py: Ran 15 tests ... OK        <- KHÔNG bắt được
test_golden_baseline.py: 4/4 OK            <- golden cũng không bắt
probe với bug: tick=9000 -> ['market_sold','gather_end'] market_earned=30   <- hành vi SAI
```

Đã hoàn nguyên bằng `cp`; `git status` rỗng.

**Vì sao là vấn đề**: biên `departure` là một nửa định nghĩa cửa sổ (US4.4 "cập bến sau `departure_ticks` → không bán") và là mốc mà `gameplay-alpha.md:409` chốt (8999 bán / 9001 không). Test hiện chỉ canh biên `arrival` (inject bỏ kiểm `arrival` → 1 ca đỏ, tức biên đó có canh). Vị từ lặp 2 chỗ là **nguyên nhân** của lỗ: sửa một chỗ thì test snapshot vẫn xanh nên lỗi lọt.

**Sửa cụ thể**: (a) thêm 1 ca `dock_tick=self.departure` và 1 ca `self.departure - 1` vào `GatherMarketTests`; (b) gom vị từ thành một hàm thuần trong `market.py`, ví dụ `def is_open(market, tick) -> bool: return market["arrival_ticks"] <= tick < market["departure_ticks"]`, rồi cả `_sell_market` lẫn `_snapshot_v3` gọi nó — hết đường lệch.

#### MINOR-2 — `commitments.catalog[].portions` (bước 4 mới đọc) **không được kiểm lúc nạp** → `KeyError`/`TypeError` giữa ca, hoặc bán khống im lặng

**Vị trí**: `chonoi/sim/market.py:21` (`n * c["portions"]`), đối chiếu `chonoi/rulesets.py:70-87` (`_check_market` — Coder **đã** thêm kiểm cho `market`, tốt) và `chonoi/rulesets.py:107-115` (không có `_check_commitments` tương ứng).

**Bằng chứng (đã chạy)** — nạp features đã sửa trong bộ nhớ rồi `apply_v3` + `reserved_for`:

```
thiếu portions      -> KeyError: 'portions'
portions = '2'      -> TypeError: unsupported operand type(s) for +: 'int' and 'str'
portions = 0        -> apply_v3 OK, reserved={'ca_loc': 0}      (bán khống: mất hàng giữ chỗ)
portions = -2       -> apply_v3 OK, reserved={'ca_loc': -2}     (bán nhiều hơn thặng dư)
portions = 2.5      -> apply_v3 OK, reserved={'ca_loc': 2.5} -> sold={'ca_loc': 0.5}, earned=15.0
                       nhưng remove_sold bỏ NGUYÊN 1 con -> tiền nửa con, giỏ mất 1 con
```

**Vì sao là vấn đề**: đúng loại lỗi mà `review-step3.md` MINOR-3 đã bắt và Coder đã sửa **cho `market`** nhưng chưa cho `commitments` — trong khi bước 4 là **bước đầu tiên** đọc `portions` (bước 2 chỉ đọc `id/dish/tier/from_day`). Hậu quả: `headless.py` hứa "exit 2 = đầu vào sai kiểm trước khi ghi đầu ra", nhưng một lỗi gõ trong `live-features-v3.json` sẽ nổ giữa ca với tệp ra dở dang, hoặc tệ hơn: **sai luật im lặng** (bán mất hàng đã hứa cho đơn).

**Sửa cụ thể**: thêm `_check_commitments(features["commitments"], result["menu"])` trong `apply_v3`, kiểm mỗi thẻ `catalog`: `id` str khác rỗng & duy nhất, `dish` ∈ `result["menu"]`, `tier` ∈ `tiers[].tier`, `from_day` int ≥ 1, **`portions` int ≥ 1**; và `max_commitments`/`board_size` int ≥ 1. (Rẻ: ~12 dòng, cùng khuôn `_check_market`.)

#### MINOR-3 — `--mode gather` v3 **không có chợ**, trong khi spec §Snapshot viết "`market` … chỉ khi v3" không giới hạn mode

**Vị trí**: `chonoi/rulesets.py:115` (market nằm ở **cấp cao nhất** tuning, không vào `tuning.gather`), `chonoi/sim/day.py:292-294` (chỉ `DaySim` mới đẩy vào `tuning.gather`), đối chiếu `specs/005-gameplay-v3/spec.md:175` và `plan-step4.md:9-16`.

**Bằng chứng (đã chạy)**: `--mode gather --ruleset cho-noi-v3 --seed 1 --ticks 600` → 61 snapshot, **không** snapshot nào có `market`; event chỉ `fish_spawned`. `apply_v3` vẫn có `tuning["market"]`, nhưng `GatherSim` đọc `self.t = tuning["gather"]`.

**Vì sao là vấn đề**: đây **không** phải lỗi code — plan đã chốt "chợ thuộc vòng Ngày" và quyết định đó **hợp lý** (ở gather mode độc lập không có sổ đơn nên `reserved = {}` → bán sạch giỏ = máy in tiền). Nhưng spec §Snapshot lại viết chung chung, và bảng triển khai ở spec:231 lại gọi `--mode gather` là chỗ "chơi thử được" — nên người đọc spec sẽ tưởng phải thấy chợ ở đó, còn người playtest gather mode sẽ **không bao giờ** gặp cơ chế này.

**Sửa cụ thể**: sửa **spec** (rẻ nhất, đúng ý plan): "§Snapshot: `market` (`open`, `ticks_left`) chỉ xuất hiện trong vòng Ngày (`--mode day`) — chợ thuộc ca sáng của Ngày vì cần sổ đơn để tính giữ chỗ". Nếu chủ dự án muốn playtest được ở gather mode thì phải thêm cờ `--market` riêng, **không** bật mặc định.

#### MINOR-4 — Spec §Đường ghi tiền chỉ định chuyển `old.money`/`old.earned`; code chỉ chuyển `market_earned`, để `GatherSim.money/earned` thành thuộc tính chết

**Vị trí**: `chonoi/sim/gather.py:116-119` (`self.money = 0`, `self.earned = 0` **không bao giờ được ghi**; tiền chợ vào `self.market_earned`), `chonoi/sim/day.py:370-374`, đối chiếu `specs/005-gameplay-v3/spec.md:186`.

**Bằng chứng (đã chạy)**: `grep -n "self\.money\|self\.earned" chonoi/sim/gather.py` → chỉ 2 dòng khởi tạo. Hành vi **hiện tại trùng khớp** (chênh tiền có/không cập bến = đúng 30, xem điểm chết người #4) nên đây không phải lỗi hành vi.

**Vì sao vẫn ghi**: spec đã chốt một đường ghi tiền (`st.money += old.money; st.earned += old.earned`); code đi đường khác mà **không cập nhật spec**, và để lại hai thuộc tính `GatherSim.money/earned` luôn bằng 0 — bất kỳ ai đọc `sim.money` trên một `GatherSim` (UI bước 7 muốn hiện tiền trong lúc đi sông, hoặc một bước sau vô tình ghi tiền vào gather) sẽ thấy 0.

**Sửa cụ thể**: hoặc (a) trong `_sell_market` ghi **cả** `self.money += earned; self.earned += earned` rồi `_advance` chuyển `old.money`/`old.earned` như spec (bớt một khái niệm, khớp spec, vẫn không cộng đôi vì `_advance` chỉ chạy một lần), hoặc (b) giữ `market_earned` và sửa `spec.md:186` thành "thêm `st.money += old.market_earned`…" + ghi rõ `GatherSim.money/earned` là thuộc tính chết. Khuyến nghị (b) — ít rủi ro hơn, vì (a) đụng đường tiền của mọi mode.

### NIT

| # | Vị trí | Phát hiện | Sửa |
|---|---|---|---|
| N1 | `chonoi/sim/gather.py:180-182` | `ticks_left` = 0 **cả trước `arrival`** lẫn **sau `departure`** → UI không phân biệt "chưa mở" và "đã đóng", cũng không vẽ được đếm ngược "chợ mở sau X". Đã chạy: tick 0/3599 → `{open: False, ticks_left: 0}`; tick 3600 → 5400; tick 8999 → 1 | Thêm `opens_in` (0 khi đã mở/đã đóng) hoặc đổi `ticks_left` thành `None` khi chưa mở. Không phải lỗi — docstring đã ghi "0 khi chợ đóng" |
| N2 | `chonoi/sim/day.py:292` | `isinstance(self.tuning.get("market"), dict)` là kiểm **thừa**: `ruleset_version == VERSION_V3` đã bảo đảm `apply_v3` đặt `market` (và `_check_market` bắt buộc nó là dict). Vô hại (còn chặn được tuning v3 dựng tay) | Giữ hoặc bỏ, nếu bỏ thì ghi 1 dòng lý do |
| N3 | `chonoi/rulesets.py:85-87` | `_check_market` cho phép `price` là **float**; tiền bán khi đó thành số lẻ (đã chạy: `sell_surplus(['ca_loc'], {'ca_loc': 12.5}, {}) -> ({'ca_loc': 1}, 12.5)`) → `money`/`earned`/`score` lẻ trong output, lệch mọi chỗ đang so sánh tiền bằng int | Đổi kiểm thành `type(value) is int and value > 0` (dữ liệu hiện tại đều int), hoặc `math.floor` khi cộng tiền |
| N4 | `chonoi/sim/market.py:53-56` | `remove_sold` nhánh cá thể đọc `it["id"]` → `KeyError` nếu cá thể thiếu `id`; id **trùng** thì bỏ theo *tập id* nên có thể bỏ nhiều hơn số đã bán (đã chạy: 3 món id `I1,I1,I2`, bán 2 → còn `I2`, tức bỏ 2 — đúng; nhưng bán 1 cũng bỏ 2). Hiện **không với tới được**: `build_hold_items` luôn cấp `id` duy nhất | Không cần sửa; nếu muốn chắc, dùng `drop = []` theo đúng số lượng thay vì `set` id |
| N5 | `docs/design/plan-step4.md:20` | Plan viết `g["market"] = features.market`, code dùng `self.tuning["market"]` (xem Phần 3). Coder đã ghi lý do trong docstring `rulesets.py:97-99` và `day.py:280-282` nhưng **plan không được cập nhật** | Thêm 1 dòng vào plan: "4.2 điều chỉnh: `DaySim` không có `features`; `market` vào tuning qua `apply_v3`" |
| N6 | `chonoi/sim/market.py:14-22` | Giữ chỗ = `recipe × portions` (đúng US4.3). US5.4 chỉ nói khách hẹn "giữ nguyên liệu trước", **không** nói nhân `portions` → bước 5 rất dễ giữ `recipe` cho một đơn 3 suất, khi đó chợ đã bán mất phần chênh | Ghi vào `plan-step5.md`: giữ chỗ ca tối phải cùng công thức `recipe × portions`, hoặc sửa US4.3/US5.4 cho khớp |
| N7 | `specs/005-gameplay-v3/spec.md:66` | Không có thực thể "thuyền chợ" nào trong sim để UI vẽ (chỉ có `market.open`). Spec nói thuyền nằm trong `dock_radius` **không có vị trí riêng** nên cách biểu diễn bằng cửa sổ là **hợp spec**, nhưng bước 7 cần biết để vẽ thuyền tĩnh ở bến khi `open` | Ghi 1 dòng vào `plan-step7.md`: thuyền chợ = sprite tĩnh ở `dock_pos` khi `market.open` |

---

## Phần 3 — Các điểm soi khác (kết quả)

| Câu hỏi | Kết quả |
|---|---|
| Cách sửa của Coder cho plan 4.2 (`DaySim` không có `features`) | **Đúng và cần thiết.** `grep -n "features" chonoi/sim/day.py` → **rỗng**: `DaySim` chỉ có `self.tuning`. Đưa `market` vào output của `apply_v3` rồi đọc `self.tuning["market"]` là **đúng tiền lệ bước 2** (`commitments` cũng ở cấp cao nhất) và giữ `apply_vision`/v2 sạch. Gate `ruleset_version == VERSION_V3` + `isinstance(...)` vẫn giữ v2 nguyên byte |
| `market_reserved` tính lúc dựng ca sáng — nhận đơn giữa ca? | **Lỗ thật** → MAJOR-1 (đã chứng minh: bán cả 3 `ca_loc`, ca tối nhận giỏ rỗng) |
| `remove_sold` xoá đúng cá thể (id nhỏ nhất trước)? | **Đúng.** Unit: `[I10,I2,I7]` bán 2 → còn `I10`. Headless giỏ cá thể `[I9,I3,I7]` + giữ chỗ 2 `ca_loc` → `market_sold {ca_loc: 1}`, `gather_end` giữ `I7,I9` (bán `I3`, id nhỏ nhất). `sorted(..., key=id_key)` ≡ `sort_by_id` |
| `ticks_left` định nghĩa có nhất quán? | **Nhất quán trong code** (cùng vị từ với `open`), nhưng **mơ hồ cho UI** (N1). Đã kiểm: 3600 → 5400 = `departure − arrival`; 8999 → 1; 9000 → 0 |
| Test mới có **ghim bug** không? | **Không.** Đọc cả 15 ca: không ca nào khẳng định hành vi sai. `test_gather_mode_v3_has_no_market_key` ghim **quyết định thiết kế** (day-only) chứ không ghim bug; `test_dock_inside_window_sells_surplus` có `assertEqual(sold["earned"], 30)` kèm chú thích "dữ liệu hiện tại" — chấp nhận được. Số kỳ vọng còn lại đều suy từ dữ liệu |
| Test mới có phải test xanh giả? | **Không** (trừ đúng 1 biên — MINOR-1). 9 inject vào luật: bỏ giữ chỗ → 4 đỏ; không bỏ hàng đã bán khỏi giỏ → 2; bỏ cộng `earned` → 2; `reserved_for` tính cả `offered` → 1; bán id **lớn** nhất → 1; bỏ kiểm `arrival` → 1; `market_reserved` luôn rỗng → 2; snapshot luôn `open` → 2; `ticks_left` không kẹp 0 → 1. Riêng **biên `departure` của đường bán → 0 đỏ** |
| `chonoi/web/` có bị đụng? | **Không.** `git diff --name-only 8e88215..HEAD` không có tệp nào trong `chonoi/web/` |
| `runner.py`/`SAVE_VERSION` có bị sửa? | **Không.** Không có trong diff; `checkpoint.py:21 SAVE_VERSION = 1`. `pack()` dùng `vars(value)` cho lớp đã khai nên `GatherSim.market_earned` (int) **tự** vào hồ sơ, không cần thêm vào `CLASSES`, không cần bump. `market` là dict thuần — đúng `spec.md:181` |
| Golden v3 sinh lại có đúng phạm vi? | **Có.** So từng dòng `v3/day.jsonl` cũ↔mới: 2241 dòng, **1080 dòng đổi**, và **mọi** dòng đổi chỉ có đúng một khác biệt: thêm khóa `market`, **không** khóa nào bị xoá/đổi giá trị. `market` chỉ có ở pha gather (540 `open` + 540 `closed` = đúng 5400 tick cửa sổ / bước snapshot 10). `v3/gather.jsonl` và `v3/quan.jsonl` **không** đổi (sha trong manifest y nguyên) |
| Golden có `market_sold` không? | **Không** (`grep -c market_sold` = 0 ở cả 3 ca v3) — scenario golden không cập bến, nên toàn bộ đường bán chỉ có unit test + probe canh |
| Tất định? | **Có.** Headless `--mode day` v3 chạy 2 lần cùng seed → **cùng byte** (981345 / 2061479 / 2065916 / 890840 byte ở 4 scenario). `check.sh` xác nhận gather/quan/day cùng seed ra cùng byte |
| Toàn bộ test + `check.sh` | **281 test OK** (4 skip); `test_golden_baseline.py` **4/4 OK**; `check.sh` **PASS** cả 3 bước |

---

## Ba điều quan trọng nhất

1. **US4 đúng spec ở cả 5 điểm chết người, và đã kiểm bằng chạy thật chứ không dựa vào test của Coder**: bán đúng phần `hold − giữ chỗ`; cửa sổ nửa mở `[3600, 9000)` đúng từng tick biên (3599/3600/8999/9000); tiền vào **cả** `money` và `earned` (chênh có/không cập bến = đúng 30, `money == earned`, score +30); v2/contract byte-identical (golden 4/4, và golden đã chứng minh là lưới thật bằng inject trường vào `snapshot()` → 6 ca đỏ); cá thể bán đúng `id` nhỏ nhất. Golden v3 sinh lại **đúng phạm vi**: 1080 dòng `day` chỉ thêm khóa `market`, không đổi giá trị nào khác, `gather`/`quan` y nguyên.
2. **MAJOR-1 là lỗ thật nhưng chưa với tới được hôm nay**: `market_reserved` đóng băng lúc dựng ca sáng, nên nhận đơn **giữa ca sáng** khiến chợ bán mất hàng giữ chỗ (đã chứng minh: bán cả 3 `ca_loc`, ca tối nhận giỏ rỗng cho đơn cần 2 `ca_loc`). Bảng đơn **đã có** trong snapshot pha gather nên bước 7 rất dễ mở đúng đường này — phải vá **trước** khi nối `accept` vào live (sửa 1 dòng trong `accept_commitment` là đủ).
3. **Hai lỗ nhỏ nhưng thật, đều rẻ**: (a) biên `departure` của đường **bán** không có test nào canh — inject `<= departure` vẫn xanh 15/15 và golden 4/4 — vì vị từ cửa sổ bị **lặp ở hai chỗ** (`_sell_market` và `_snapshot_v3`); (b) `commitments.catalog[].portions` là dependency **mới** của bước 4 nhưng không được kiểm lúc nạp: thiếu → `KeyError` giữa ca, `portions: 0`/`-2` → bán khống hàng đã hứa **im lặng**, `portions: 2.5` → bán nửa con mà bỏ nguyên một con khỏi giỏ.

## Một điều Coder làm tốt

**Tự đối chiếu plan với code rồi sửa plan sai thay vì bám lấy plan.** Plan 4.2 viết `g["market"] = features.market` — `DaySim` không có `features`; Coder nhận ra, đưa `market` vào output `apply_v3` (đúng tiền lệ `commitments` của bước 2) và **ghi lý do ngay tại chỗ đọc** (`rulesets.py:97-99`, `day.py:280-282`), chứ không nhét một thuộc tính `features` giả vào `DaySim` cho khớp giấy. Cùng tinh thần đó, Coder thêm `_check_market` để lỗi gõ dữ liệu ra `BadInput` lúc nạp thay vì `KeyError` giữa ca — đúng bài học MINOR-3 của review bước 3, và là việc plan không yêu cầu. (Tiếc là chưa làm nốt cho `portions` — MINOR-2.)

---

## Ghi chú về phạm vi review

- Không kiểm UI/`chonoi/web`, không kiểm `live.py --ruleset` (bước 7). Vì vậy US4 hôm nay chỉ chơi được ở headless; `live.py` vẫn chỉ gọi `apply_vision`, đúng như đã hoãn từ `plan-step1.md`.
- Không kiểm US5 (ca tối giữ nguyên liệu cho đơn) — chưa có code; chỉ ghi cảnh báo N6 về công thức giữ chỗ giữa US4.3 và US5.4.
- Probe và inject chạy trong scratchpad của phiên, không ghi vào repo. Inject hoàn nguyên **bằng `cp`** từ `scratchpad/bak/{gather,day,market,rulesets}.py`; `git status --short` rỗng trước khi ghi tệp này.
