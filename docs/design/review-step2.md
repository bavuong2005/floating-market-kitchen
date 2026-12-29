# Review Bước 2 — Sổ đơn, catalog, chính sách headless, sổ cọc–phạt

**Ngày**: 2026-12-28 · **Nhánh**: `feat/gameplay-v3` · **Nền**: `0fb9e84` (plan sửa sort key)
**Phạm vi**: `c862959` (code + test), `6a388de` (golden v3), `0fb9e84` (sửa plan), `cd6a62d` (sửa sort key), `8858dec` (sinh lại manifest v3). Diff chính: `a119d59..HEAD` (code bước 2), `0fb9e84..HEAD` (sửa sort key + golden).
**Cách review**: đọc diff + **chạy thật**; inject bug rồi hoàn nguyên; sinh lại golden v3 độc lập từ `cd6a62d`; probe các nhánh lỗi của scenario override.
**Không sửa code.** Mọi thử nghiệm phá hoại đã hoàn nguyên; `git status` sạch trước khi ghi tệp này.

## Kết luận nhanh

| Mức | Số lượng |
|---|---|
| BLOCKER | 0 |
| MAJOR | 1 |
| MINOR | 5 |
| NIT | 4 |

**Verdict: PASS có điều kiện** — tiêu chí bước 2 (Test #3, #4; golden contract/v2 byte-identical) **đạt**, đã kiểm bằng chạy thật. Một MAJOR nằm ở scenario override nhiều Ngày (chỉ headless): nên sửa trước bước 5 vì bước 5 sẽ dựa vào đúng đường này để test ca tối.

---

## Phần 1 — Năm điểm chết người: kết quả kiểm chứng

### 1. Contract/v2 byte-identical? — **ĐẠT, golden là lưới thật**

- `test_golden_baseline.py`: 4/4 OK (contract + v2 đủ 6 ca, v3 đủ 3 ca).
- **Thử phá**: chèn `s["injected_probe"] = 1` **vô điều kiện** vào `DaySim.snapshot()` (`chonoi/sim/day.py:141-149`) → đỏ đúng 3 ca `day` (`contract/day`, `v2/day`, `v3/day`) → hoàn nguyên `git checkout -- chonoi/sim/day.py`, `git status` sạch.

### 2. `build_board` không dùng RNG? — **ĐẠT**

- `chonoi/sim/commitments.py` chỉ import `math` + `BadInput`; không `Streams`, không giờ hệ thống.
- Chạy thật: cùng `(day=2, rep=3.6)` gọi lặp → `['O5','O1','O2']` giống hệt; headless seed 1/7/12345 ra cùng bảng (test `test_board_is_identical_for_any_seed`).

### 3. Uy tín thật sự mở hạng cao? — **ĐẠT, đúng lỗi đã sửa**

Dữ liệu thật, `board_size = 3`:

```
day=2 rep=3.6 -> [('O5',2), ('O1',1), ('O2',1)]     # hạng 2 đứng đầu
day=4 rep=4.3 -> [('O8',3), ('O5',2), ('O6',2)]     # hạng 3 đứng đầu
day=2 rep=3.0 -> [('O1',1), ('O2',1), ('O3',1)]
day=4 rep=4.0 -> [('O5',2), ('O6',2), ('O7',2)]     # dưới ngưỡng 4.2: chưa có hạng 3
```

### 4. Cọc không cộng hai lần? — **ĐẠT**

- O1: `payout = floor(40 × 1.15) = 46`, `deposit = floor(46 × 0.3) = 13`; nhận → `money = earned = 13`; nhận lại cùng thẻ → `BadInput`, tiền không đổi.
- Multi-day (chạy tay `--days 3`): mỗi Ngày nhận lại 1 thẻ → `money/earned` = 13/26/39, cộng dồn đúng, không nhảy.

### 5. `auto_accept` không rò sang live? — **ĐẠT (ở trạng thái hiện tại)**

- `grep auto_accept` chỉ có `chonoi/headless.py:83` (đặt cờ) và `chonoi/sim/day.py:202` (đọc cờ); `chonoi/live.py` vẫn chỉ gọi `apply_vision` (v3 live chưa nối — bước 7).
- `apply_v3` **deepcopy** `commitments` (`rulesets.py:90`) nên đặt cờ trên `tuning` **không** làm bẩn `features`; gọi lại `apply_v3` trên cùng `features` vẫn không có cờ. Kiểm bằng chạy: `features has auto_accept: False`, `fresh apply_v3 has auto_accept: False`.

---

## Phần 2 — Phát hiện

### MAJOR

#### MAJOR-1 — Scenario `day.commitments.accept` làm chạy headless nhiều Ngày vỡ giữa đường (exit 2, đầu ra dở dang)

**Vị trí**: `chonoi/sim/day.py:112` (đọc override), `:200-201` (`picks = self.accept_override`); `chonoi/scenario.py:187-201` (validate)

**Bằng chứng (đã chạy)** — scenario `{"day": {"reputation": 4.3, "commitments": {"accept": ["O1"]}}, "quan": {"time_left_ticks": 1}}`, `--ruleset cho-noi-v3 --days 3`:

```
rc=2   stderr: đầu vào sai: đơn không có trên bảng: O1
day_start days: [1, 2]   rows: 29      # Ngày 3 chết; tệp ra chỉ có Ngày 1–2
```

Ngày 3 uy tín 4.3 → bảng cắt còn `O5,O6,O7` (hạng 2) → O1 rơi khỏi `board_size` 3 → `_card()` ném `BadInput`.

**Vì sao là vấn đề**: `accept_override` là **một danh sách dùng cho MỌI Ngày**, trong khi bảng phụ thuộc `(day, reputation)`. Scenario hợp lệ (qua validate) chạy `--days ≥ 2` với uy tín đủ mở hạng cao sẽ chết giữa lượt, tệp ra dở dang. Đây đúng là đường bước 5 sẽ dùng để test ca tối nhiều Ngày. US2.7 chỉ nói "chọn tay", không có ngữ nghĩa theo Ngày, nên hiện **không có cách** diễn đạt "chỉ nhận O1 Ngày 1".

**Sửa cụ thể** — chọn một:
1. Cho `accept` theo Ngày: `"accept": {"1": ["O1"], "2": ["O5"]}` (validate khóa là số Ngày), hoặc
2. Bỏ qua id không có trên bảng Ngày đó (không ném; phát event cảnh báo), hoặc
3. Validate lại ở đầu Ngày và fallback về chính sách `auto_accept`.

Kèm một test `--days 3` + override + uy tín cao (xem MINOR-4).

### MINOR

#### MINOR-1 — `accept` không được đối chiếu catalog/`max_commitments`; `accept: []` bị hiểu thành "không khai"

**Vị trí**: `chonoi/scenario.py:187-201`; `chonoi/sim/day.py:112,200`

**Bằng chứng (đã chạy)**:
- `accept: ["O1","O2","O3"]` (3 id > `max_commitments` 2) → validate **qua**, chết lúc dựng sim: `rc=2 "đã nhận đủ 2 đơn"`.
- `accept: []` (ý "không nhận") → `ov.get("accept") or []` falsy → rơi xuống nhánh `auto_accept`: chạy thật nhận `O1,O2`.

**Vì sao là vấn đề**: lỗi đầu vào nên chặn ở validate (exit 2 **trước** khi ghi đầu ra), không phải lúc chạy; và danh sách rỗng tường minh bị nuốt im lặng — bẫy cho test bước 5 muốn kiểm "không có đơn nào".

**Sửa**: trong `_validate_day_commitments`, kiểm `set(acc) <= {c["id"] for c in tuning["commitments"]["catalog"]}` và `len(acc) <= max_commitments`; phân biệt "không có khóa" với "mảng rỗng" bằng `"accept" in c`.

#### MINOR-2 — Sắp `(-tier, id)` làm O4 thành dữ liệu chết; Ngày 2 uy tín 3.0 ra bảng y hệt Ngày 1

**Vị trí**: `chonoi/sim/commitments.py:30-45` + `chonoi/live-features-v3.json` (`board_size: 3`, catalog)

**Bằng chứng (đã chạy)** — duyệt day 1–5 × rep 0.0–5.0, `board_size` 3:

```
day 2 distinct boards: [('O1','O2','O3'), ('O5','O1','O2')]
day 3 distinct boards: [('O1','O2','O3'), ('O5','O6','O7')]
ids ever on board: O1,O2,O3,O5,O6,O7,O8,O9      # O4 KHÔNG BAO GIỜ
```

**Vì sao là vấn đề**: O4 (`from_day: 2`, hạng 1) không bao giờ hiện; tiến trình Ngày 2 (US7.1) không thấy được cho tới khi uy tín ≥ 3.5, và từ 3.5 thì O1–O3 biến mất. Không phải lỗi code (sửa sort key là đúng), nhưng là hệ quả dữ liệu cần quyết trước playtest: `board_size` 3 + hạng cao trước khiến thẻ hạng 1 sau O1–O3 không bao giờ lọt.

**Sửa**: nâng `board_size`, hoặc xếp xen hạng, hoặc bỏ/thay O4 trong catalog. Ghi vào plan bước 6.

#### MINOR-3 — `test_reputation_unlocks_higher_tiers` ghim đúng hạn chế dữ liệu mà docstring nói "không phải hành vi cần ghim"

**Vị trí**: `tests/test_commitments.py:103-130` (đặc biệt `:127-130`)

**Bằng chứng (đọc)**: docstring `:106-107` viết "Ngày 1 ... đó là hạn chế dữ liệu, không phải hành vi cần ghim", rồi `:128-130` lại khẳng định `board(1, rep) == ["O1","O2","O3"]` cho rep 0.0/3.0/4.2/5.0. Nếu sau này thêm một thẻ hạng 2 `from_day: 1` (thay đổi dữ liệu **hợp lệ**), test đỏ dù hành vi đúng — đúng kiểu "ghim hạn chế dữ liệu".

**Sửa**: bỏ vòng lặp `:128-130`, hoặc đổi thành kiểm **tính chất** (mọi thẻ trả về thỏa `from_day ≤ 1` và `reputation ≥ min_reputation`) thay vì kiểm danh sách.

#### MINOR-4 — Golden v3 chỉ `--days 1`: không test nào phủ sổ đơn Ngày 2+

**Vị trí**: `tests/fixtures/golden/v3/manifest.json` (ca day: `--days 1`); `tests/test_commitments.py` (mọi ca headless đều `--days 1`)

**Bằng chứng (đã chạy)**: chạy tay `--days 3` không override → Ngày 2,3 mở bảng mới, cọc cộng dồn 13/26/39 — đúng. Nhưng đường `_start_day → _open_board` ở Ngày 2+ (dựng bảng theo uy tín cuối Ngày trước, reset `commitments`, declined mỗi Ngày) **không có test nào**, và đúng đường này chứa MAJOR-1.

**Đánh giá**: test unit hiện tại **không bù đắp đủ** — `build_board` thuần hàm được phủ, nhưng tích hợp nhiều Ngày thì không. **Sửa**: thêm ca golden `v3/day2` (`--days 2`, cùng seed) hoặc một test unit chạy `DaySim` qua 2 Ngày.

#### MINOR-5 — Spec vẫn ghi sort `(tier, id)` sau khi plan sửa thành `(-tier, id)`

**Vị trí**: `specs/005-gameplay-v3/spec.md:39` (US2.1), `:45` (US2.7); `docs/design/plan-step2.md:24` (quyết định 3)

**Bằng chứng (đọc)**: code (`commitments.py:45`) và plan §1 dùng `(-tier, id)`; spec US2.1/US2.7 và plan quyết định 3 vẫn ghi `(tier, id)`.

**Vì sao là vấn đề**: spec là nguồn nghiệm thu (AC#3). Người làm bước 5–7 đọc spec sẽ tưởng code sai và "sửa" ngược về `(tier, id)` — đúng lỗi `0fb9e84` vừa sửa.

**Sửa**: cập nhật spec US2.1/US2.7 + `plan-step2.md:24` thành `(-tier, id)` (hoặc nói rõ "bảng đã sắp hạng cao trước; nhận `max_commitments` thẻ đầu").

### NIT

| # | Vị trí | Phát hiện | Sửa |
|---|---|---|---|
| N1 | `tests/test_commitments.py:29-30` | `FAST` định nghĩa nhưng không dùng ở đâu | Xóa, hoặc dùng cho ca nhiều Ngày (MINOR-4) |
| N2 | `tests/test_commitments.py:7-8` vs `:69,86-91` | Docstring khẳng định "mọi số kỳ vọng tính lại từ dữ liệu", nhưng danh sách id bảng hard-code | Nói rõ "id lấy từ catalog fixture", hoặc tính từ catalog |
| N3 | `tests/test_commitments.py:298-304` | `test_commitments_scenario_rejected_without_v3` chạy **contract** (không `--ruleset`), nhãn "v2" gây hiểu nhầm; nhánh v2 không có ca riêng | Thêm ca `--ruleset cho-noi-v2` |
| N4 | `chonoi/sim/commitments.py:50` | `dish["price"]`, `config["board_size"]`, `card["from_day"]` truy cập trực tiếp → `KeyError` nếu dữ liệu thiếu khóa, trong khi `_tier` ném `BadInput` — không nhất quán lớp lỗi dữ liệu | Dùng `dish.get("price")` + `BadInput`, hoặc validate khối `commitments` kỹ hơn trong `apply_v3` |

---

## Phần 3 — Những điểm khác đã soi (kết quả)

| Điểm cần soi | Kết quả |
|---|---|
| `DayState.money`/`earned` chỉ đổi khi có đơn được nhận → v2 không bị ảnh hưởng? | Đạt. `accept_commitment` chỉ gọi từ `_open_board` khi `commitments_cfg` truthy (v3); golden v2 PASS |
| `apply_v3` đúng **1 dòng** chép `commitments`? `apply_vision` không đổi? | Đạt. `rulesets.py:90` đúng 1 dòng code + docstring; `apply_vision` không có dòng nào đổi (diff chỉ 2 khối trong `apply_v3`) |
| `runner.py` có bị sửa? | **Không** — `git diff a119d59 HEAD -- chonoi/runner.py` rỗng |
| `SAVE_VERSION` có bị bump? | **Không** — vẫn `1` (`chonoi/checkpoint.py:21`) |
| Snapshot v3 có `board`/`commitments`; v2 **không**? | Đạt. Golden v3 day có cả hai; `test_snapshot_gate.py` stub `_snapshot_v3` trên **instance** chứng minh gate chạy thật (v2 không lộ) |
| Sự kiện `commitment_offered`/`accepted`/`declined` đúng lúc, không trùng? | Đạt. Golden v3 day: `commitment_offered` 1 lần tick 0, `accepted` ×2 tick 0, `declined` O3 tick 10800 (cùng tick `gather_end`, **trước** `phase_start`). Multi-day: 1 offered/Ngày, không trùng |
| `DAY_KEYS` whitelist: `day.commitments` bị từ chối với contract/v2 (exit 2), nhận với v3? | Đạt. `scenario.py:29`; contract + `day.commitments` → exit 2 ("chỉ dùng với ruleset cho-noi-v3"); v3 nhận (`test_scenario_accept_overrides_policy`) |
| Đơn không nhận tự thành `declined` khi rời pha gather? | Đạt. `day.py:210-215` gọi trong nhánh gather của `_advance` (kể cả ngất) |
| Hard-code số cân bằng thay vì đọc từ dữ liệu? | Không. `commitments.py` đọc hết từ config; `day.py` dùng `cfg["max_commitments"]`; headless chỉ đặt cờ boolean |
| Checkpoint với `board`/`commitments` | Đạt (đọc code): `pack()` lưu `vars(DaySim)` nên list/dict thuần vào hồ sơ, không cần `CLASSES` mới. Chưa có test lưu/khôi phục giữa Ngày v3 (AC#12, bước sau) — **chưa kiểm chứng bằng chạy** |
| Golden v3 có tái lập được không? | Đạt. Tự sinh lại `python3 tools/gen_golden.py --v3 --commit cd6a62d` → 3/3 tệp **trùng byte** fixture đã commit; manifest ghi hash đầy đủ `cd6a62d...` (không ghi "HEAD") |
| Dữ liệu `commitments` vs spec | Đạt: khối số, `tiers`, `slots`, catalog 9 thẻ trùng khít spec; `special_order` đã bỏ khỏi v3 |
| Toàn bộ test + pre-push | Đạt: 237 test OK (4 skip); `bash .agents/skills/pre-push-check/check.sh` PASS |

---

## Ba điều quan trọng nhất

1. **MAJOR-1**: scenario `day.commitments.accept` là danh sách dùng chung mọi Ngày, nên chạy nhiều Ngày với uy tín mở hạng cao sẽ vỡ giữa đường (exit 2, đầu ra dở dang). Sửa trước bước 5, vì bước 5 sẽ dựa vào đúng đường này.
2. **MINOR-1**: validate `accept` chưa đối chiếu catalog/`max_commitments`, và `accept: []` bị hiểu thành "không khai" (chạy thật: tự nhận `O1,O2`). Đây là bẫy trực tiếp cho test ca tối.
3. **MINOR-2**: sửa sort key `(-tier, id)` là đúng và có kiểm chứng (rep 3.6 → hạng 2, rep 4.3 → hạng 3), nhưng nó làm O4 thành dữ liệu chết và Ngày 2 uy tín 3.0 ra bảng y hệt Ngày 1 — cần quyết `board_size`/catalog trước playtest.

## Một điều Coder làm tốt

**Sửa lỗi sort key một cách trung thực và để lại bằng chứng kiểm chứng được.** Commit `0fb9e84` nói thẳng plan đầu sai (`(tier, id)` làm uy tín vô nghĩa), sửa thành `(-tier, id)`, và hành vi mới được kiểm bằng dữ liệu thật chứ không chỉ bằng test: day=2 rep=3.6 ra O5 hạng 2, day=4 rep=4.3 ra O8 hạng 3. Cùng với việc golden v3 ghi hash thật và tôi tự sinh lại từ `cd6a62d` ra trùng byte, đây là chỗ dễ làm ẩu nhất mà Coder đã làm đúng.

---

## Ghi chú về phạm vi review

- Không kiểm UI/`chonoi/web`, không kiểm `live.py --ruleset` (bước 7).
- Thử nghiệm phá hoại đã hoàn nguyên: `git checkout -- chonoi/sim/day.py`; `git status --short` rỗng trước khi ghi tệp này.
- Các thử nghiệm sinh lại golden và probe chạy trong thư mục scratchpad của phiên, không ghi vào repo.
