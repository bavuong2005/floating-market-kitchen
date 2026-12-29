# Review toàn nhánh `feat/gameplay-v3` — lỗi tích hợp trước khi mở PR

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` @ `b1b61d6` · **Nền**: `3899f18` (= `main`)
**Phạm vi**: `git diff 3899f18..HEAD` — 53 commit, 58 tệp, +14 832 / −38 dòng.
**Cách review**: đọc spec + 7 plan + 7 review từng bước, rồi **chạy thật** những thứ chỉ hiện khi ghép 7 bước:
golden, toàn bộ suite, `check.sh`, headless 5 Ngày v3 (2 lần, so byte), 6 probe độc lập dựng thẳng
`DaySim`/`QuanSim` (không dùng test của Coder), 1 lần **inject lỗi dữ liệu** rồi hoàn nguyên bằng `cp`.
**Không sửa code.** `git status --short` rỗng trước và sau khi review.

## Kết luận nhanh

| Mức | Số lượng |
|---|---|
| BLOCKER | 0 |
| MAJOR | 5 |
| MINOR | 6 |
| NIT | 3 |

**Verdict: CHƯA sẵn sàng mở PR.** Nền tảng vững — contract/v2 byte-identical, 342 test xanh, `check.sh`
PASS, v3 5 Ngày tất định từng byte, checkpoint giữ danh tính tham chiếu — nhưng **hai cơ chế của spec
không được nối** (`board_shrink_on_miss`, "nhả đơn trả nguyên liệu về kho chung") và **lưới chống drift
của cả nhánh chỉ phủ đường thất bại**, nên cả hai lỗi đó không thể bị bắt bằng CI hiện tại.

---

## Phần 1 — Kiểm chứng bắt buộc: kết quả chạy thật

| Lệnh | Kết quả |
|---|---|
| `python3 -m unittest discover -s tests -p test_golden_baseline.py -v` | `Ran 4 tests — OK` (contract + v2 + v3, cả manifest) |
| `PYTHONPATH=tests:. python3 -m unittest discover -s tests` | `Ran 342 tests in 68.7s — OK (skipped=4)` |
| `bash .agents/skills/pre-push-check/check.sh` | `KẾT QUẢ: PASS` — 342 test, tất định gather/quan/day, `--ticks -1` → exit 2 |
| `--mode day --seed 1 --days 5 --ticks 120000 --ruleset cho-noi-v3` (2 lần) | `EXIT=0`, 11 207 dòng, **giống hệt từng byte** giữa hai lần |

**Đọc `/tmp/branchreview/full5.jsonl`** (bản đầy đủ ở scratchpad `detail.py`):

```
Ngày 1  day_plan {ca_loc_nuong_trui:3, goi_bong_sung:3}   board O1,O2,O3   accepted O1,O2
        gather_end time (giỏ rỗng)   commitment_missed O1 no_ingredients (penalty 46, applied 37)
        commitment_missed O2 no_ingredients (penalty 80, applied 0)   customer_left C1 patience
        quan_end money −37, earned −37, reputation 2.5
Ngày 2..5  lặp y hệt: 2 đơn nhận, 2 đơn trượt, uy tín 2.0 → 0.9 → 0.3 → 0
end: reason days_complete, money 0, earned 0, reputation 0, score 0
```

Không Ngày nào **chết** (không crash, không kẹt, `days_complete` đúng 5). Nhưng cũng **không Ngày nào
thành công**: 0 `commitment_served`, 0 `market_sold`, 0 `paid`, 0 `queue`. Chiến dịch tham chiếu kết thúc
ở uy tín 0 và điểm 0 — xem MINOR-6 (nguyên nhân là chính sách bot, không phải luật).

---

## Phần 2 — Danh sách phát hiện

### MAJOR-1 — `board_shrink_on_miss` chưa được nối: trượt đơn **không** làm bảng mai co

**Vị trí**: `chonoi/sim/day.py:217-218` (nơi gọi), `chonoi/sim/commitments.py:35-48` (hàm có tham số
`shrink`), dữ liệu `chonoi/live-features-v3.json:39`.

**Bằng chứng đã chạy** (probe `probe_a.py`, phần C — `DaySim` 2 Ngày, Ngày 1 nhận O1, không nhặt gì):

```
day1 board: ['O1','O2','O3']  accepted: ['O1']
commitment_missed O1 reason=no_ingredients reputation=2.5      (miss_reputation_delta −0.5)
day2 board: ['O1','O2','O3']   <-- phải còn 2 thẻ nếu board_shrink được áp
```

`grep -rn board_shrink chonoi/` → **chỉ** `commitments.py:48` (đọc `config["board_size"] - shrink`) và
`live-features-v3.json:39`. `day.py:218` gọi `build_board(cfg, self.day, self.state.reputation)` — không
truyền `shrink`, và **không chỗ nào trong luật đếm số lần trượt/nhả** để truyền vào. Tham số `shrink` chỉ
được dùng trong `tests/test_commitments.py:120-124`.

**Vì sao**: spec US5.6 ("mai bảng hẹn co `board_shrink_on_miss` thẻ") và US5.7 ("mai bảng co") là **hai
nửa của một hình phạt kép** — trượt đơn phải vừa mất tiền/uy tín, vừa mất cơ hội mai. Hiện chỉ nửa đầu
chạy. Hệ quả tích hợp: uy tín là kênh duy nhất làm bảng đổi, nên `board_shrink_on_miss` là **dữ liệu
chết** và người chơi trượt 3 đơn liên tiếp vẫn thấy y nguyên 3 thẻ hạng 1 mỗi sáng. Đây đúng loại lỗi
mà review từng bước không thấy: bước 2 viết hàm có tham số, bước 5 viết luật phạt, không bước nào nối
hai đầu.

**Sửa cụ thể**: thêm bộ đếm trên `DaySim` (vd. `self.shrink_next = 0`), cộng
`commitments.board_shrink_on_miss` mỗi lần `commitment_missed`/`commitment_broken` được ghi vào sổ của
Ngày (chỗ dễ nhất: `QuanSim` gọi ngược qua tham chiếu sổ, hoặc `DaySim` đọc `status` của sổ sau
`_advance`), rồi truyền `shrink=self.shrink_next` vào `build_board` ở `_open_board` và reset về 0 sau khi
dùng. Kèm một test 2 Ngày: trượt 1 đơn Ngày 1 → Ngày 2 bảng còn `board_size − 1` thẻ.

### MAJOR-2 — Nhả đơn **trước khi khách hẹn tới bàn** không trả nguyên liệu về kho chung

**Vị trí**: `chonoi/sim/quan.py:658-691` (`release_commitment`), `chonoi/sim/quan.py:1179-1181`
(`_held_ids` đọc `commitment_reserves`), `chonoi/sim/quan.py:590` và `:877` (hai chỗ DUY NHẤT pop
`commitment_reserves`).

**Bằng chứng đã chạy** (probe `probe_g.py`, `DaySim` v3, nhận O1 = `goi_bong_sung` portions 3, giỏ 4 bông
súng + 1 cá lóc, ca tối mở, nhả ở tick 100 — trước slot `early` = 600):

```
giữ chỗ đầu ca: {'O1': ['I1','I2']}
kho khả dụng: {'bong_sung': 2, 'ca_loc': 1}      held: ['I1','I2']
release: [('commitment_broken', {...})]
giữ chỗ SAU release: {'O1': ['I1','I2']}          <-- KHÔNG được pop
kho khả dụng SAU release: {'bong_sung': 2, 'ca_loc': 1}   <-- phải là 4
held SAU release: ['I1','I2']
```

Đối chứng: nếu nhả **sau** khi khách đã vào bàn (700 tick), `_available()` đúng là `{'bong_sung': 4,
'ca_loc': 1}` — vì `_seat_commitment_v3` đã pop `commitment_reserves` ở `:590`. Vậy lỗi nằm đúng trong
cửa sổ `[mở ca, arrival)`.

**Vì sao**: spec US5.7 nói rõ "nguyên liệu về kho chung". Trong cửa sổ đó, hai id nguyên liệu bị
`_held_ids()` loại khỏi mọi lần chọn của khách lẻ, và `_available()` trừ chúng khỏi `menu_options`/
`cooking_menu` → **nguyên liệu mất tích tới hết ca**, dù người chơi đã chịu phạt tiền + uy tín. Đường
live chạm được: `POST /commitment {action:"release"}` hợp lệ ngay từ tick 0 của ca tối
(`live.py:433` chỉ đòi `phase == "quan"`, `started`, không `paused`). Test hiện có
(`tests/test_night_shift.py:420-438`) chạy `run(quan, CFG["slots"]["early"][0])` = đúng 600 tick, tức
khách **đã** vào bàn, nên không phủ cửa sổ này — lỗ hổng phủ, không phải bug bị ghim.

**Sửa cụ thể**: thêm `self.commitment_reserves.pop(commit_id, None)` vào `release_commitment` (cạnh
`self._untag_prepared(commit_id)` ở `:686`). Kèm test: nhả ở tick 100 → `_available()` phải bằng tổng kho.

### MAJOR-3 — Spec và code lệch nhau ở **hai** chỗ cốt lõi của vòng đơn, spec không được cập nhật

**Vị trí**: `specs/005-gameplay-v3/spec.md:41` (US2.3) và `:67` (US4.3) so với
`chonoi/sim/quan.py:245-259` (`_plan_commitment_spawns`) và `chonoi/sim/market.py:25-38` (`reserved_for`).

**Bằng chứng đã chạy**:

- US2.3 nói "đơn đã nhận **nở thành `portions` khách hẹn**". Code: `_plan_commitment_spawns` sinh **một**
  `pending` cho mỗi đơn (`:256-258`), và docstring tự ghi "KHÔNG nở thành `portions` khách riêng (đơn giản
  hoá)". Probe `probe_b.py`: đơn O1 `portions: 3` → ca tối chỉ có **1** `customer_arrived` và chỉ tiêu
  **1** công thức (`{'bong_sung': 2}`) cho cả 3 suất.
- US4.3 nói "giữ chỗ[kind] = Σ recipe[dish][kind] **× portions**". Code: `reserved_for` cộng `recipe` × 1.
  Probe `probe_a.py` phần D: `reserved_for([O1 portions=3])` → `{'bong_sung': 2}`; giỏ 6 bông súng → chợ
  bán 4, giữ 2.

**Vì sao**: cả hai là quyết định **có lý** (review-step5 MAJOR-3 và quyết định 4 giải thích: ca tối chỉ
tiêu một công thức/đơn, nên giữ `× portions` làm hàng bị treo). Nhưng **spec — nguồn chân lý của nhánh —
vẫn ghi `× portions` và "nở thành portions khách"**. Đây là nợ tài liệu ở tầng tích hợp: người đọc spec
(và agent UI đọc `portions` để làm HUD thiếu/đủ) sẽ hiểu sai bản chất cơ chế. Chú thích trong code thì
đúng, nhưng spec không nhắc.

**Sửa cụ thể**: sửa US2.3 thành "một khách hẹn đại diện cho cả đơn; `portions` chỉ là số suất ghi trên
thẻ/HUD"; sửa US4.3 thành "giữ chỗ = Σ recipe[dish][kind] (một công thức mỗi đơn)". Hoặc, nếu muốn giữ
spec, đổi code — nhưng phải chọn một, đừng để lệch.

### MAJOR-4 — Golden v3 — lưới chống drift của **cả nhánh** — chỉ phủ đường THẤT BẠI

**Vị trí**: `tests/fixtures/golden/v3/{day,gather,quan}.jsonl`, `tests/test_golden_baseline.py:50-58`.

**Bằng chứng đã chạy** (đếm sự kiện trong fixture):

```
v3/day.jsonl     commitment_accepted 2 · commitment_missed 2 · commitment_declined 1
                 customer_arrived 1 · customer_left 1 · no_dish 1 · gather_end 1 · quan_end 1
                 => KHÔNG có commitment_served, market_sold, paid, queue, commitment_broken, commitment_rejected
v3/gather.jsonl  fish_spawned 1        => KHÔNG có fish_caught, strike_miss, fish_fled
v3/quan.jsonl    customer_arrived 2    => KHÔNG có paid, served, commitment_served
```

**Vì sao**: golden là thứ duy nhất chạy **qua CLI thật** (`subprocess`, đúng đường `headless.py`), nên nó
là lưới tích hợp của nhánh. Ba ca v3 hiện tại không đi qua **một** đường thành công nào của bước 4/5/6:
chợ tan bán hàng, cá `calm` bị bắt, khách hẹn được phục vụ, khách vào hàng chờ, đơn bị nhả/hàng cũ bị
trả lại. Nghĩa là hồi quy ở các đường đó **không làm golden đỏ**; chỉ unit test bắt. Đây chính là lý do
MAJOR-1 và MAJOR-2 sống sót qua 7 vòng review: không lưới nào chạy chúng ở tầng CLI.

**Sửa cụ thể**: thêm **một** ca v3 `day` dùng `--inputs` (frames: cập bến trong cửa sổ chợ + vài lần
`catch` + `interact` ở bếp/bàn) và một `--scenario` có `day.commitments.accept` chọn được đơn, để fixture
có `market_sold`, `fish_caught`, `commitment_served`, `paid`. Sinh lại bằng
`python3 tools/gen_golden.py --v3 --commit <hash>`. Không đụng golden contract/v2.

### MAJOR-5 — US7.1 (tiến trình 5 Ngày) chỉ đúng một phần: 3/5 mục không có trong code

**Vị trí**: `specs/005-gameplay-v3/spec.md:98` so với `chonoi/sim/day.py:163-174`
(`_max_commitments`), `chonoi/sim/commitments.py:35-48` (`build_board`), dữ liệu `commitments.catalog`.

**Bằng chứng đã chạy** (probe `probe_a.py` phần B, duyệt Ngày 1–5 × uy tín 0.0–5.0):

| Mục US7.1 | Thực tế |
|---|---|
| "Ngày 1: **1 đơn**, tier 1" | `max_commitments` = 2 cho **mọi** Ngày; headless Ngày 1 nhận **2** đơn (`commitment_accepted` ×2 trong `full5.jsonl`) |
| "Ngày 3+: tier 2" | Không theo Ngày mà theo **uy tín**: tier 2 cần `min_reputation` 3.5. Ở uy tín 3.0, bảng Ngày 2–5 **vẫn** `O1,O2,O3` (đo được) |
| "Ngày 4–5: tier 3" | tier 3 cần uy tín 4.2; chỉ đạt nếu người chơi **lên** uy tín, không phải vì sang Ngày 4 |
| "đơn **2 món**" | Không tồn tại: mỗi thẻ catalog có đúng một `dish`; `Commitment` (spec §Key Entities) cũng một `dish` |
| "cá sấu M1 `from_day:1`, M2 `from_day:3`" | **Đúng** (`game.contract.json` spawns + `gather.py` lọc `from_day`) |

**Vì sao**: đây đúng mẫu "mục bị bỏ rơi giữa các bước" mà lần này là **ba** mục cùng lúc. Không mục nào
được plan-step2/6/7 nhắc, và review-step6 ghi "US7 phần tiến trình 5 Ngày là việc của bước 7" — bước 7
chỉ làm `contract_book` (US7.2) rồi đóng. Hệ quả người chơi: Ngày 1 không còn là "bài dạy một đơn" như
spec hứa, và độ khó không tăng theo Ngày mà tăng theo uy tín — mà uy tín **tụt** khi trượt đơn
(3.0 → 2.0 → 0.9 → 0.3 → 0 qua 5 Ngày trong `full5.jsonl`), tức càng chơi càng **dễ** thấy đơn hạng thấp.

**Sửa cụ thể**: hoặc (a) thêm `commitments.max_by_day: {"1": 1, "2": 2, "3": 2, "4": 2, "5": 2}` đọc
trong `_max_commitments`, và một khóa `tier_by_day` để `build_board` lọc thêm theo Ngày; hoặc (b) sửa
US7.1 theo thực tế ("Ngày 1 mở 2 đơn; hạng đơn do uy tín quyết định") và **bỏ** "đơn 2 món" khỏi spec.
Chọn (b) rẻ hơn nhưng mất bài dạy Ngày 1.

### MINOR-1 — `customer_types[].rep_on_served` vẫn là **dữ liệu chết**

`chonoi/rulesets.py:136` kiểm kiểu nó, nhưng `grep -rn rep_on_served chonoi/*.py chonoi/sim/*.py` → không
có chỗ nào **đọc** để đổi uy tín. Spec US5.1 (`:75`) liệt kê nó trong danh sách mỗi kiểu khách **đọc**;
review-step5 MINOR-5 đề nghị "để bước 6 làm", plan-step6 không nhắc và bước 6 không làm. Hiện `hen` có
`tip_rate: 0.0` nên **phục vụ khách hẹn không đổi uy tín** — trái tinh thần "quen uy tín cao".
**Sửa**: `self.reputation += ctype["rep_on_served"]` (kẹp `[rep_min, rep_max]`) trong `_pay_customers`/nhánh
giao đơn hẹn, hoặc xóa khỏi dữ liệu + spec.

### MINOR-2 — `day_result.money` thiếu tiền đơn hẹn và tiền chợ

`chonoi/live.py:355-392` (`_record_day_event`) xử lý `paid`, `boat_paid`, `served`, `customer_left`,
`quan_end` — **không** xử lý `commitment_served` (tiền đơn hẹn) và `market_sold` (tiền chợ). Hai luồng
tiền này vẫn vào ví (`DaySim._advance`), nên `snapshot.money`/`summary.money` **đúng**; chỉ
`day_result.money` (HUD tổng kết Ngày) bị **thiếu**. **Sửa**: thêm hai nhánh
`elif name in ("commitment_served", "market_sold"): result["money"] += data["amount" if ... else "earned"]`.

### MINOR-3 — Dữ liệu hỏng trong `live-features-v3.json` ra `KeyError` + **exit 1**, không phải `BadInput` + exit 2

**Bằng chứng đã chạy** (inject rồi hoàn nguyên bằng `cp`, `git status` sạch):

```
bỏ commitments.max_commitments -> Traceback ... day.py:169 KeyError: 'max_commitments'   EXIT=1
probe_d.py: slots, tiers, board_size, deposit_ratio, penalty_ratio, miss_reputation_delta,
            fish_behavior.ca_loc.calm_ticks            -> KeyError (không phải BadInput)
            window_ticks, late_ratio, commitment_patience_s, strike.noise_radius -> không lỗi (chỉ nổ khi chạm)
```

`headless.py:3` hứa "mã thoát 2 = đầu vào sai (kiểm TRƯỚC khi ghi đầu ra)". `apply_v3` chỉ kiểm **kiểu
khối** (`_V3_DICT_BLOCKS`) và vài trường bên trong (`_check_market`/`_check_commitments`/…), không kiểm
các khóa mà luật đọc sau. Đây là lỗ hổng của chính kỷ luật mà review-step4/5 tuyên bố đã dựng. **Sửa**:
mở rộng `_check_commitments` kiểm đủ `max_commitments/board_size/deposit_ratio/penalty_ratio/tiers/slots/
window_ticks/late_ratio/*_reputation_delta`, và `_check_fish_behavior` cho 5 khóa mỗi loài.

### MINOR-4 — `commitments.slots[name][1]` là dữ liệu chết

`_plan_commitment_spawns` (`quan.py:258`) chỉ dùng `slots[name][0]` (điểm đến); giá trị thứ hai
(`[600,1500]`, `[2400,3900]`, `[5400,7200]`) không được đọc ở đâu. Spec US2.3 chỉ nói "gán một slot
riêng", nên không sai — nhưng dữ liệu hai phần tử gợi ý một cửa sổ không tồn tại. **Sửa**: đổi thành số
đơn (`"early": 600`) hoặc dùng giá trị thứ hai làm hạn cuối.

### MINOR-5 — `strike.fresh_calm` là dữ liệu chết

`grep -rn fresh_calm chonoi/` → chỉ có trong `live-features-v3.json:64`. US3.5 nói "cá thể sinh với độ tươi
**100**", nhưng code lấy `freshness.initial` (`gather.py` → `make_fresh_item`). Hiện `initial` cũng = 100
nên hành vi đúng **do may**, không do dữ liệu. **Sửa**: đọc `strike.fresh_calm` khi tạo cá thể, hoặc xóa
khóa khỏi dữ liệu.

### MINOR-6 — Không có đường chạy tự động nào chứng minh vòng chơi **thành công** end-to-end

`--mode day --days 5 --ruleset cho-noi-v3` mặc định (`auto_accept`) ra 0 `commitment_served`,
0 `market_sold`, 0 `paid`, uy tín 0, điểm 0 (xem Phần 1). Nguyên nhân là chính sách bot (nhận 2 đơn rồi
không đi nhặt gì), **không** phải lỗi luật — nhưng nghĩa là tiêu chí thành công #2 của spec ("người chơi
buộc phải bỏ ít nhất một khách, đo bằng bot kịch bản qua `customer_left`") và #3 chưa có lệnh chạy lại
được trong repo. **Sửa**: thêm một scenario + `--inputs` mẫu (hoặc một `tools/playthrough_v3.py`) chạy
5 Ngày có giao đơn, để PR có bằng chứng vòng chơi trọn vẹn.

### NIT-1 — `quan_end` mang `money`/`earned` **âm**

`_apply_penalty` (`quan.py:401-413`) kẹp theo **ví Ngày** (`wallet_money + money`) nhưng trừ vào
`self.money` của ca → `self.money` xuống âm. `full5.jsonl`: `quan_end money −37, earned −37` mỗi Ngày.
Hiện live chỉ dùng `reputation`/`rep_delta` từ `quan_end` (`live.py:390-392`) nên vô hại; log sai dấu vẫn
là bẫy cho người đọc JSONL. **Sửa**: ghi `wallet_money + self.money` vào event, hoặc trừ vào `wallet_money`
trước.

### NIT-2 — `_record_day_event` có nhánh `boat_paid` trùng

`chonoi/live.py:354` và `:364` — nhánh thứ hai không bao giờ chạy. **Có từ nền `3899f18`**, không phải
nhánh này; ghi ra để lần dọn sau biết.

### NIT-3 — `FEATURES_PATH` vẫn là hằng chết

`chonoi/live.py:43` chỉ còn `tests/test_live_release.py` dùng (đã ghi ở review-step7 NIT-1, còn nguyên).

---

## Phần 3 — Những gì đã kiểm và **đúng** (để công bằng)

- **Tương thích v2/contract**: golden 4/4 PASS; `apply_v3` là hàm riêng, `apply_vision` không đổi; mọi
  trường snapshot mới gate theo `ruleset_version` (`day.py:150`, `gather.py:167`, `quan.py:213/240`).
- **Đường ghi tiền**: giao đơn đúng → tổng ví = `payout` (probe `probe_b`: cọc 13 + nhận 33 = 46 = payout);
  cọc không cộng hai lần; tiền chợ vào **cả** `money` và `earned` (`day.py:398-400`).
- **Chợ tôn trọng giữ chỗ nhận GIỮA ca sáng** (MAJOR-1 của bước 4 đã vá đúng): probe `probe_f` — nhận O1
  **sau** khi ca sáng đã dựng, rồi cập bến ở tick 3650 → chợ bán 4/6 bông súng, giữ đúng 2. Tham chiếu
  sống `market_commitments is sim.commitments` → `True`.
- **Checkpoint v3**: `pack`/`unpack` giữ danh tính tham chiếu `sim.commitments[0] is
  sim.child.commitments[0]` → `True` sau khôi phục; giao đơn sau khôi phục ghi đúng `served` vào sổ Ngày
  (probe `probe_c`).
- **Tất định**: v3 5 Ngày giống hệt từng byte giữa hai lần chạy; `check.sh` PASS cả 3 bước.
- **Hồ sơ chiến dịch tách theo ruleset** (`live.py:49-58`): MAJOR-1 của review-step7 đã vá.

---

## Ba điều quan trọng nhất

1. **MAJOR-1 và MAJOR-2 — hai cơ chế spec có mà luật không có.** `board_shrink_on_miss` là dữ liệu chết
   (trượt đơn không làm bảng mai co), và nhả đơn trước khi khách hẹn tới bàn **làm mất nguyên liệu tới
   hết ca**. Cả hai đều chạm được từ live, và cả hai đều là hình phạt người chơi phải chịu **thêm** sau
   khi đã mất tiền + uy tín. Sửa đều rẻ (một bộ đếm + một `pop`).
2. **MAJOR-4 — lưới chống drift chỉ phủ đường thất bại.** Golden v3 không có một dòng `commitment_served`,
   `market_sold`, `fish_caught` hay `paid` nào. Đây là **nguyên nhân gốc** khiến MAJOR-1/2 sống qua 7 vòng
   review từng bước: mọi thứ chỉ được kiểm bằng unit test dựng tay, không bằng đường CLI thật. Thêm một
   ca golden có input là việc đáng làm **trước** khi mở PR.
3. **MAJOR-3 và MAJOR-5 — spec đang nói sai về chính sản phẩm.** Spec vẫn ghi "đơn nở thành `portions`
   khách hẹn" và "giữ chỗ × portions" (code làm khác, có lý), và US7.1 hứa ba thứ không tồn tại (Ngày 1
   một đơn, hạng theo Ngày, đơn 2 món). Spec là nguồn chân lý cho agent UI ở nhánh khác — để lệch là giao
   sai hợp đồng.

## Trải nghiệm người chơi sau 7 bước: vòng chơi có hết "chán" chưa?

**Có tiến bộ thật, nhưng chưa đủ, và ba lỗ hổng ở trên ăn thẳng vào chỗ mới.**
Cái mới hoạt động đúng khi chơi tay: bảng 3 thẻ buộc phải chọn (và chọn sai thì mất tiền thật), cá
`warning`/`flee` biến việc bắt cá từ "bấm là được" thành **rình** — đây là thay đổi lớn nhất về cảm giác
chơi, chợ tan cho một quyết định **thời điểm** (cập bến sớm để bán dư hay ở lại nhặt thêm), ba kiểu khách
+ hàng chờ buộc phải bỏ khách, và nhả đơn là van an toàn. Bốn nguồn căng thẳng đó là thật.

Nhưng còn ba chỗ vẫn tẻ nhạt:
- **Ngày 1 không còn là bài dạy**: người mới nhận 2 đơn ngay, mà spec định 1 (MAJOR-5). Bài dạy duy nhất
  còn lại là `day1_patience_mult` của cá.
- **Vòng lặp không đổi hình dạng giữa các Ngày**: vì hạng đơn theo uy tín chứ không theo Ngày, và uy tín
  **tụt** khi trượt (đo được 3.0 → 0 qua 5 Ngày), người chơi yếu càng chơi càng thấy **cùng ba thẻ hạng 1**
  — mất cảm giác tiến bộ. Bảng co sau khi trượt (MAJOR-1) lẽ ra là lực đẩy ngược lại; nó chưa chạy.
- **Chợ tan chỉ có một thuyền, một cửa sổ, không có giá thay đổi** — sau Ngày 1 nó là thao tác cố định
  ("cập bến trong [60 s, 150 s]"), không còn là quyết định. Đây là chỗ dễ thêm biến thể nhất cho lần sau.

Tóm lại: 7 bước đã biến "sáng nhặt – tối bán" thành **"sáng hứa – tối trả nợ"**, và đó là thay đổi đúng
hướng. Nhưng hình phạt **kép** (mất cơ hội mai) và bài dạy Ngày 1 — hai thứ giữ cho vòng lặp có nhịp —
chưa có trong code, nên sau 5 Ngày trải nghiệm vẫn phẳng dần thay vì căng dần.

---

## Verdict

**CHƯA sẵn sàng mở PR.** 0 BLOCKER, **5 MAJOR**, 6 MINOR, 3 NIT. Nền tảng kỹ thuật tốt (golden 4/4,
342 test, `check.sh` PASS, v3 tất định từng byte, v2/contract nguyên vẹn, checkpoint đúng) nhưng:

- phải vá **MAJOR-1** (`board_shrink_on_miss`) và **MAJOR-2** (nhả đơn trả nguyên liệu) — hai cơ chế spec
  có mà luật không có, cả hai chạm được từ live;
- phải thêm **một ca golden v3 có đường thành công** (MAJOR-4) trước khi tin vào lưới CI;
- phải chốt **spec theo code** hoặc ngược lại ở MAJOR-3, và quyết US7.1 (MAJOR-5) — làm hay bỏ hẳn.

Xong bốn việc đó thì phần còn lại là MINOR/NIT, không chặn merge.
