# Review lại Bước 2 — sửa MAJOR-1: `accept` khóa theo Ngày

**Ngày**: 2026-12-28 · **Nhánh**: `feat/gameplay-v3` · **Nền**: `054b51e` (review bước 2)
**Phạm vi**: `f8dc162` (spec + plan), `e272626` (sửa code + test). Diff: `054b51e..HEAD`.
**Cách review**: đọc diff + **chạy thật** 12 ca headless độc lập (không dùng test của Coder), inject bug rồi hoàn nguyên, chạy toàn bộ test + `check.sh` + soak.
**Không sửa code.** Mọi thử nghiệm phá hoại đã hoàn nguyên; `git status` sạch trước khi ghi tệp này.

## Kết luận nhanh

| Mức | Số lượng |
|---|---|
| BLOCKER | 0 |
| MAJOR | 0 (**MAJOR-1 cũ đã ĐÓNG**) |
| MINOR | 2 |
| NIT | 5 |

**Verdict: PASS** — MAJOR-1 đã đóng bằng chạy thật, MINOR-1 cũ đã đóng, không có lỗi chặn merge. Hai MINOR còn lại nhỏ (1 kiểm tĩnh + 1 dòng tài liệu) nên sửa trước bước 5.

---

## Phần 1 — Năm điểm bắt buộc: kết quả kiểm chứng

Tất cả chạy độc lập bằng `python3 -m chonoi.headless` từ scratchpad, không qua test của Coder.

### 1. Ca MAJOR-1 gốc — **ĐÓNG**

`--days 3`, uy tín 4.3, `accept {"1":["O1"],"2":["O5"]}`:

```
rc=0   days=[1,2,3]   accepted=[(1,'O1'), (2,'O5'), (3,'O5'), (3,'O6')]
END=days_complete/3
```

Ngày 3 không khai khóa → rơi xuống `auto_accept` (O5,O6), đúng tài liệu. Trước khi sửa, đúng ca này chết `rc=2` ở Ngày 3 với tệp ra chỉ có Ngày 1–2.

### 2. Danh sách phẳng — **ĐẠT**

`accept: ["O1"]` → `rc=2`, `out_exists=False`, thông điệp: *"day.commitments.accept phải là object theo Ngày, ví dụ {"1": ["O1"], "2": ["O5"]} — bảng đơn phụ thuộc (ngày, uy tín) nên không dùng một danh sách phẳng cho mọi Ngày"*. Lỗi chặn trước khi ghi đầu ra.

### 3. `accept: {"1": []}` — **ĐẠT**

`rc=0`, `accepted=[]`, `money=0`, `commitment_offered` vẫn phát. Không rơi xuống `auto_accept` (đối chứng: `accept: {}` → vẫn nhận O1,O2).

### 4. Golden contract/v2 — **ĐẠT**

`test_golden_baseline.py`: 4/4 OK (contract + v2 đủ 6 ca byte-identical `f15bf94`, v3 đủ 3 ca). Hành vi `auto_accept` Ngày 1 không đổi nên golden v3 không phải sinh lại.

### 5. Bất biến — **ĐẠT**

| Bất biến | Kết quả |
|---|---|
| `runner.py` 0 dòng sửa | Đạt — không có trong diff `054b51e..HEAD` |
| `SAVE_VERSION = 1` | Đạt (`checkpoint.py:21`, không đụng) |
| `apply_vision` không đụng | Đạt — `rulesets.py` không có dòng nào trong diff |
| `build_board` không RNG | Đạt — `commitments.py` chỉ thêm docstring; import vẫn chỉ `math` + `BadInput` |
| `live.py`, `headless.py` không đổi | Đạt — 0 dòng |

Toàn bộ: **244 test OK** (4 skip), `check.sh` PASS, soak `--days 2` chạy sạch (crashes 0).

### Test mới có thật sự phủ `_start_day` Ngày 2+? — **CÓ, đã chứng minh bằng inject bug**

Inject `key = str(self.day)` → `key = "1"` trong `_open_board` (mô phỏng lại đúng MAJOR-1: dùng khóa Ngày 1 cho mọi Ngày):

```
FAIL: test_multi_day_accept_by_day_and_high_reputation
FAIL: test_multi_day_accept_by_day_two_days
FAILED (failures=2)
```

Hoàn nguyên `git checkout -- chonoi/sim/day.py`, `git status` sạch. Vậy hai test nhiều Ngày là **load-bearing**, không phải test trang trí. Đường `_start_day` Ngày 2+ cũng được phủ ở tầng unit (`test_multi_day_board_follows_reputation_and_deposits_accumulate` đi qua `shop_done` → `_start_day(2)` → `_open_board`), không chỉ `build_board`.

---

## Phần 2 — Phát hiện

### MINOR

#### MINOR-1 — Validate chưa kiểm `from_day` tĩnh: khai đơn bất khả thi vẫn qua validate, chết giữa lượt với tệp ra dở dang

**Vị trí**: `chonoi/scenario.py:214-227` (validate) vs `chonoi/sim/day.py:209-213` (kiểm lúc chạy)

**Bằng chứng (đã chạy)**:

```
[s1] --days 3, accept {"1":["O1"],"3":["O8"]}
     rc=2  out_exists=True  rows=29        # Ngày 1–2 đã ghi ra tệp
     "day.commitments.accept: đơn O8 không có trên bảng Ngày 3 (O1, O2, O3)"
[s2] --days 2, accept {"1":["O1"],"2":["O5"]}, rep 3.0
     rc=2  out_exists=True  rows=14
```

O8 có `from_day: 4` → khai ở Ngày 3 là **bất khả thi tĩnh** (không phụ thuộc uy tín), vậy mà validate cho qua. Ca s2 thì phụ thuộc uy tín lúc chạy nên không kiểm tĩnh được — nhưng s1 thì kiểm được.

**Vì sao là vấn đề**: `headless.py:3` ghi "mã thoát 2 = đầu vào sai (kiểm TRƯỚC khi ghi đầu ra)". Với Ngày ≥ 2, lỗi này rơi vào lúc chạy → tệp ra **dở dang** (đủ Ngày 1–2, thiếu Ngày 3) và người dùng phải tự đoán tệp có tin được không. (Lưu ý công bằng: đây không phải loại lỗi mới — `chonoi/sim/quan.py:122` cũng ném `BadInput` giữa lượt khi dựng `QuanSim`; nhưng sửa được phần tĩnh thì nên sửa.)

**Sửa cụ thể** — trong `_validate_day_commitments`, thêm kiểm tĩnh theo `from_day`:
```python
by_id = {card["id"]: card for card in cfg["catalog"]}
...
        for cid in ids:
            if by_id[cid]["from_day"] > int(key):
                raise BadInput(f"day.commitments.accept[{key!r}]: đơn {cid} chỉ có từ Ngày "
                               f"{by_id[cid]['from_day']}")
```
(Tùy chọn, chỉ đúng cho khóa "1": kiểm thêm `day.reputation >= tier_min_rep` vì uy tín Ngày 1 đã biết ở validate.)

#### MINOR-2 — `plan-step2.md:27` còn bullet danh sách phẳng, mâu thuẫn với bullet ngay trên và với code

**Vị trí**: `docs/design/plan-step2.md:25` (mới, đúng) và `:27` (cũ, chưa xóa)

**Bằng chứng (đọc)**:
```
:25  - Scenario override **theo Ngày**: `day.commitments.accept = {"1": ["O1"], "2": ["O5"]}`. ...
:27  - Scenario ghi `commitments.accept: [id...]` thì dùng danh sách đó thay chính sách mặc định.
```
`:27` là dạng cũ — code hiện **từ chối** dạng này (`scenario.py:208-212`).

**Vì sao là vấn đề**: plan là tài liệu người làm bước 5–7 đọc. Hai bullet cách nhau 2 dòng nói ngược nhau; ai tin `:27` sẽ viết scenario phẳng và nhận exit 2.

**Sửa**: xóa dòng 27 (hoặc thay bằng "Không khai khóa Ngày nào → Ngày đó rơi xuống `auto_accept` ở headless; live không tự nhận").

### NIT

| # | Vị trí | Phát hiện | Sửa |
|---|---|---|---|
| N1 | `chonoi/scenario.py:230-233` | `_day_key` chặn khóa ngoài 1–5, nhưng `DaySim` chạy được Ngày 6+ (`soak.py:3` ví dụ `--days 10`; `day.py:240-242` lặp D1–D5 từ Ngày 6). Chỉ headless mới kẹp `--days` 1–5. Nếu soak/live sau này nhận scenario thì override Ngày 6+ không diễn đạt được | Cho khóa ≥ 1 và bỏ qua khóa > `days`, hoặc ghi rõ giới hạn 1–5 là của headless |
| N2 | `specs/005-gameplay-v3/spec.md:45` | US2.7 chưa nói "Ngày không khai khóa thì rơi xuống `auto_accept`". Bẫy thật: scenario chỉ khai `{"2":["O5"]}` → Ngày 1 headless tự nhận O1,O2, cuối lượt `money=earned=73` (đã chạy) | Thêm 1 câu vào US2.7 |
| N3 | `tests/test_commitments.py:137` | `assertEqual([c["id"] for c in low], ["O1","O2","O3"])` (Ngày 2, uy tín 3.0) vẫn ghim danh sách theo dữ liệu — cùng loại MINOR-3 cũ, chỉ còn ở Ngày 2 | Đổi sang kiểm tính chất như khối Ngày 1 đã sửa (`:150-158`) |
| N4 | `chonoi/scenario.py:215`, `chonoi/sim/day.py:168,206` | `contract_book` (max_commitments 3) **chưa nối** ở đâu; cả validate lẫn luật đọc `max_commitments` gốc (2). Hiện nhất quán, nhưng khi nối nâng cấp (US2.2/US7.2) phải sửa **cả ba chỗ**, nếu không validate sẽ từ chối oan 3 đơn/ngày | Ghi vào bước 6/7; hoặc validate đọc thêm `day.upgrades` khi có |
| N5 | `chonoi/headless.py:3` | Câu "mã thoát 2 ... kiểm TRƯỚC khi ghi đầu ra" không còn đúng tuyệt đối: lỗi lúc chạy (MINOR-1, và `quan.py:122` có sẵn) vẫn ghi tệp dở dang | Sửa thành "đầu vào sai phát hiện lúc dựng sim → 2 trước khi ghi; lỗi luật giữa lượt → 2 với tệp ra dở dang" |

---

## Phần 3 — Những điểm soi thêm (kết quả)

| Câu hỏi | Kết quả |
|---|---|
| Sửa MAJOR-1 có tạo lỗ hổng mới? | Không có lỗ hổng nghiêm trọng. Hai điểm còn lại: MINOR-1 (thiếu kiểm `from_day` tĩnh) và N1 (khóa 1–5). Không có đường nào làm v2/contract đổi byte |
| Ngày không khai khóa thì sao — có nhất quán? | **Nhất quán với tài liệu**: headless → `auto_accept`; live → không nhận gì (live không có cờ). Khác biệt này là chủ ý (live người chơi tự chọn). Nhưng spec chưa ghi (N2) |
| Validate mới có chặn nhầm ca hợp lệ? | Không, với dữ liệu hiện tại. Đã chạy: `{"1":["O1","O2"]}` (= đúng `max_commitments`) → rc 0; `{"1":["O1"],"2":["O1"]}` (cùng thẻ hai Ngày) → rc 0; `{"1":[]}` → rc 0; `{"1":["O1"],"2":["O5"]}` → rc 0. Chặn nhầm chỉ xảy ra khi `contract_book` được nối (N4) |
| Khóa `accept` giới hạn 1–5 có hợp lý với `--days` 1–5? | Hợp lý ở tầng CLI headless (cùng kẹp 1–5), nhưng hẹp hơn `DaySim` (N1) |
| Test mới có phủ `_start_day` Ngày 2+? | Có, cả unit lẫn headless; chứng minh bằng inject bug (`key="1"` → 2 test đỏ) |
| Có test nào **ghim bug**? | Không có test mới nào ghim hành vi sai. Còn 1 chỗ ghim **dữ liệu** (N3, Ngày 2) — không phải ghim bug |
| Test có phải "test xanh giả"? | Không — 2 test nhiều Ngày đỏ khi inject bug, nên chúng thật sự canh đúng đường |
| Khác: `apply_v3`/`build_board`/`headless` có bị đụng ngoài phạm vi? | Không. Diff chỉ có `scenario.py`, `sim/day.py`, docstring `sim/commitments.py`, docs, tests |

---

## Ba điều quan trọng nhất

1. **MAJOR-1 đã đóng thật**: ca gốc (`--days 3`, uy tín 4.3, `accept` theo Ngày) giờ exit 0 và đủ 3 Ngày; danh sách phẳng bị chặn ở validate với thông điệp hướng dẫn; `{"1": []}` phân biệt được với "không khai". Tôi tự chạy lại từ đầu, không dựa vào test của Coder.
2. **Hai test nhiều Ngày là load-bearing**: inject `key = "1"` (mô phỏng lại đúng MAJOR-1) làm đúng 2 test đỏ. Đây là bằng chứng mạnh nhất rằng lỗi cũ không thể quay lại mà không bị bắt.
3. **Còn 1 lỗ tĩnh + 1 dòng tài liệu sai**: validate chưa kiểm `from_day` nên `{"3":["O8"]}` vẫn chết giữa lượt với tệp ra dở dang (MINOR-1), và `plan-step2.md:27` còn bullet danh sách phẳng mâu thuẫn với dòng 25 (MINOR-2). Cả hai đều sửa rất rẻ.

## Một điều Coder làm tốt

**Sửa đúng gốc, không vá triệu chứng, và viết test canh đúng đường đã vỡ.** Chọn khóa theo Ngày là cách duy nhất giữ được "bảng thuần hàm theo (ngày, uy tín)" mà vẫn chọn tay được; kèm theo là validate chặt hơn (catalog, `max_commitments`, phân biệt "không khai" với "mảng rỗng"), thông điệp lỗi nêu **Ngày và bảng thật** khi lệch, và hai test nhiều Ngày mà tôi đã kiểm chứng là đỏ khi inject lại lỗi cũ. Đáng chú ý là Coder còn tự sửa spec/plan (`f8dc162`) thay vì để tài liệu lệch code.

---

## Ghi chú về phạm vi review

- Không kiểm UI/`chonoi/web`, không kiểm `live.py --ruleset` (bước 7).
- Thử nghiệm phá hoại đã hoàn nguyên: `git checkout -- chonoi/sim/day.py`; `git status --short` rỗng trước khi ghi tệp này.
- Các probe (12 ca headless, soak, sinh lại golden) chạy trong scratchpad của phiên, không ghi vào repo.
