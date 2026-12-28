# Review Bước 1 — ruleset `cho-noi-v3`, golden `f15bf94`, gate snapshot, checkpoint

**Ngày**: 2026-12-28 · **Nhánh**: `feat/gameplay-v3` · **Nền**: `3899f18` (= `main`)
**Phạm vi**: `f03377f`, `53e2101`, `e7260cd` (diff `3899f18..HEAD`)
**Cách review**: đọc diff + **chạy thật** (không chỉ đọc): golden, sinh lại fixture độc lập từ `git archive f15bf94`, so trực tiếp module `rulesets.py` cũ vs mới, inject bug rồi hoàn nguyên, probe các nhánh lỗi của `apply_v3`/checkpoint.
**Không sửa code.** Mọi thử nghiệm phá hoại đã hoàn nguyên; `git status` sạch trước khi ghi tệp này.

## Kết luận nhanh

| Mức | Số lượng |
|---|---|
| BLOCKER | 0 |
| MAJOR | 0 |
| MINOR | 3 |
| NIT | 9 |

**Verdict: PASS có điều kiện** — không có lỗi chặn merge; 3 MINOR nên xử lý trước khi sang bước 2 (cả 3 chỉ kích hoạt khi dữ liệu v3 bị sửa sai hoặc khi viết test bước sau dựa trên giả định sai).

---

## Phần 1 — Bốn điểm chết người: kết quả kiểm chứng

### 1. `apply_vision` sau refactor có đổi hành vi không? — **KHÔNG đổi**

**Đã chạy**: nạp `git show 3899f18:chonoi/rulesets.py` thành module riêng (thay `from .errors` → `from chonoi.errors`), rồi so trực tiếp với `chonoi.rulesets` mới trên `game.contract.json` + `chonoi/live-features.json` thật.

```
equal: True
key order same: True          # json.dumps(sort_keys=False) giống nhau => thứ tự khóa không đổi
old raised BadInput ruleset_version không được hỗ trợ.
new raised BadInput ruleset_version không được hỗ trợ.     # cùng thông điệp
```

Thân hàm `_apply_vision_checked` (`rulesets.py:23-58`) chỉ khác đúng 1 dòng (`:28`, thay hằng `VERSION` bằng `expected_version`). Không đổi thứ tự câu lệnh, không đổi thông điệp lỗi. **Đạt.**

### 2. Golden có thật sự sinh từ `f15bf94` không? — **CÓ, kiểm chứng bằng sinh lại độc lập**

**Đã chạy**: `python3 tools/gen_golden.py --out <scratchpad>/regen` (generator tự `git archive f15bf94` → zip → chạy headless trong bản giải nén), rồi `cmp` với fixture đã commit:

```
SAME contract/day  SAME contract/gather  SAME contract/quan
SAME v2/day        SAME v2/gather        SAME v2/quan
SAME day-stock     SAME quan-stock
```

`manifest.json` ghi `"commit": "f15bf94"`; test `test_manifest_matches_files` assert đúng commit + sha256/bytes từng file.

**Thử phá**: sửa 1 byte trong `tests/fixtures/golden/v2/gather.jsonl` (`"tick"` → `"tock"`) → `FAILED (failures=2)` (cả `test_cases_match_golden` lẫn `test_manifest_matches_files`) → hoàn nguyên bằng `git checkout --`, `git status` sạch. **Đạt — test xanh là thật, không phải xanh giả.**

### 3. Gate snapshot có làm lệch byte v2 không? — **KHÔNG lệch, và gate có tác dụng thật**

**Thử phá 1**: thêm `"injected_probe": 1` **vô điều kiện** vào dict của `GatherSim.snapshot()` → golden đỏ 4 ca (`contract/gather`, `contract/day`, `v2/gather`, `v2/day`), thông điệp chỉ đúng dòng lệch. Hoàn nguyên, `git status` sạch.

**Thử phá 2 (mạnh hơn, chứng minh gate trung tính byte)**: chạy headless v3 với `tuning_overrides`/`shop_extra` làm rỗng (monkeypatch `load_features`, không đụng tệp) → output `v3/day` **giống hệt từng byte** golden `v2/day` (2 821 280 byte). Tức nhánh v3 + hook `_snapshot_v3()` hiện tại **không thêm một byte nào**. **Đạt.**

### 4. Thuộc tính lớp `ruleset_version = None` — **CÓ và đúng là load-bearing**

Có đủ ở 3 sim: `gather.py:50`, `quan.py:32`, `day.py:80`.

**Đã chạy**: dựng `Session("day", v2)`, gỡ `ruleset_version` khỏi `__dict__` của sim + sim con (mô phỏng hồ sơ cũ), pack/unpack rồi `snapshot()`:

```
attr resolves to: None (class attr)   |  child attr: None
snapshot ok, keys: 24
legacy file without key reads: True label: Ngày 1
```

Và chứng minh ngược (xoá thuộc tính lớp lúc runtime): `AttributeError: 'GatherSim' object has no attribute 'ruleset_version'`. Vậy nếu thiếu khai báo lớp, `checkpoint.py:80` + `snapshot()` đúng là vỡ. **Đạt.**

---

## Phần 2 — Phát hiện

### MINOR

#### M1 — `apply_v3` chỉ kiểm kiểu khối cấp 1; typo bên trong ra `KeyError`/`ValueError` thay vì `BadInput`
**Vị trí**: `chonoi/rulesets.py:79-80`

**Bằng chứng (đã chạy)**:
```
1) tuning_overrides = {"gathr": {...}}  -> KeyError 'gathr'
2) tuning_overrides = {"gather": "x"}   -> ValueError (dict.update nhận chuỗi)
   thiếu hẳn khối commitments/market/shop_extra/customer_types -> BadInput  (đúng như test)
```

**Vì sao là vấn đề**: `apply_v3` được thiết kế để "thiếu/sai dữ liệu v3 → `BadInput`" (người dùng thấy lỗi vào-sai sạch sẽ, exit 2). Nhưng khóa mode sai trong `tuning_overrides` (ví dụ gõ `gathr`) hoặc giá trị khối không phải dict sẽ ném `KeyError`/`ValueError` — traceback thô, và ở headless `_Parser` không bắt được thành exit 2. Đây đúng là lớp lỗi mà type-check hiện tại tuyên bố đã chặn.

**Sửa cụ thể**: sau vòng kiểm kiểu, thêm kiểm khóa mode và kiểu khối con:
```python
for mode, block in features["tuning_overrides"].items():
    if mode not in ("gather", "quan") or not isinstance(block, dict):
        raise BadInput("tuning_overrides sai khóa hoặc sai kiểu: " + str(mode))
    result[mode].update(copy.deepcopy(block))
```
Và tương tự kiểm `shop_extra` là `dict[str, list]` trước khi `.update()`.

#### M2 — Thiếu `vision` trong dữ liệu v3 → `apply_v3` đặt marker v3 mà **không có** `vision` (US1.7 hỏng âm thầm)
**Vị trí**: `chonoi/rulesets.py:25-27` (trả sớm) + `:72` (`apply_v3` gọi vào)

**Bằng chứng (đã chạy)**: xoá `vision` khỏi bản sao `live-features-v3.json` rồi `apply_v3`:
```
3) missing vision -> no raise; marker: cho-noi-v3 | vision in result: False | overrides applied: 3
```

**Vì sao là vấn đề**: `_apply_vision_checked` trả về `result` ngay khi `features.get("vision")` rỗng — **trước cả** bước kiểm `ruleset_version`. Với v2 đây là hành vi cũ (vô hại: không có vision thì không có nhánh vision). Với v3 thì khác hẳn: marker `ruleset_version` vẫn được đặt, sim v3 chạy, nhưng `tuning["vision"]` vắng → `runner.py:32,34` **tắt kho cá thể + độ tươi** mà không có lỗi nào. US1.7 nói rõ đây là kiểu hỏng phải tránh ("bỏ khóa này làm độ tươi tắt âm thầm"). Hiện `live-features-v3.json` có `vision` nên chưa xảy ra, nhưng chỉ cần một lần sửa dữ liệu sai là mất im lặng.

**Sửa cụ thể**: trong `apply_v3`, sau `_apply_vision_checked`:
```python
if "vision" not in result:
    raise BadInput("live-features-v3.json thiếu khối vision (US1.7).")
```
(không đụng `apply_vision`/`_apply_vision_checked` để giữ nguyên hành vi v2).

#### M3 — "Dữ liệu trơ" là không đúng: `tuning_overrides`/`shop_extra` đổi hành vi v3 ngay ở bước 1, và **không có golden v3** phủ
**Vị trí**: `chonoi/rulesets.py:70` (docstring) · `docs/design/plan-step1-b.md:102` (B1.5)

**Bằng chứng (đã chạy)**:
- `v3/day` (cùng seed, cùng `--scenario day-stock.json`) khác `v2/day` **815/2237 dòng**; khác biệt đầu tiên ở dòng 1151: v3 phát thêm `no_dish` ở tick 11400 (do `quan.customer_interval_s: 8`).
- Làm rỗng `tuning_overrides` + `shop_extra` → `v3/day` **giống hệt từng byte** `v2/day` (2 821 280 byte).

**Vì sao là vấn đề**: docstring `apply_v3` viết "các khối mới là dữ liệu trơ: chỉ kiểm kiểu rồi gắn vào tuning, chưa luật nào đọc" — sai ở 2 điểm: (a) `commitments`/`market`/… **không** được gắn vào tuning (chỉ kiểm kiểu), (b) `tuning_overrides`/`shop_extra` **có** được áp và **có** đổi hành vi (nhịp khách ca tối, oxy, uy tín khi khách bỏ đi, catalog shop). Giá trị là đúng spec §Requirements (tôi đã so từng khối: 9/9 khối trong spec trùng khít tệp dữ liệu), nên **không phải lỗi hành vi** — nhưng là bẫy cho bước 2–6: người viết test bước 5 rất dễ giả định "v3 bước 1 == v2" và ghim số sai, vì hiện **không có golden v3** nào bắt drift v3.

**Sửa cụ thể**: sửa docstring `rulesets.py:70` cho đúng ("chỉ `tuning_overrides`/`shop_extra` được áp; các khối còn lại kiểm kiểu, chưa luật nào đọc"), và ghi vào đầu bước 2 rằng baseline v3 ≠ baseline v2 (kèm ghi chú thêm golden v3 khi hành vi v3 đã chốt).

### NIT

| # | Vị trí | Phát hiện | Sửa |
|---|---|---|---|
| N1 | `chonoi/rulesets.py:16` | `load_features("cho-noi-v9")` → `KeyError`, không phải `BadInput`/`ValueError` có thông điệp. Không lộ ra CLI (`argparse choices` chặn trước) | `FEATURES_FILES.get(version)` rồi raise `BadInput` |
| N2 | `chonoi/rulesets.py:81` | `shop_extra` ghi đè im lặng id upgrade đã có trong `vision.upgrades` (thử `{"basket": [...]}` → catalog `basket` bị thay hoàn toàn) | Kiểm va chạm id, raise `BadInput` nếu trùng |
| N3 | `chonoi/rulesets.py:75,78` | Thông điệp lỗi nối chuỗi thiếu dấu phân cách (`"...v3." + key` → `v3.commitments`) và không nêu giá trị nhận được | `f"...v3: {key} (nhận {type(...).__name__})"` |
| N4 | `chonoi/live-features-v3.json:78` | `contract_book` không có `desc` (spec cũng vậy), nhưng `ShopSim.catalog()` (`sim/shop.py:45-52`) đẩy nguyên entry ra snapshot → UI bước 7 phải chịu được `desc` vắng | Ghi vào bước 7; hoặc thêm `desc` nếu spec cho phép |
| N5 | `chonoi/live.py:54-55` | `LiveGame.__init__` hard-code `apply_vision(tuning, features)` → truyền features v3 sẽ `BadInput`. Danh sách "ngoài phạm vi" ở `plan-step1-b.md:288-290` chưa nêu điểm này (chỉ nêu `special_order`) | Ghi thêm vào bước 7: `LiveGame` phải dispatch `apply_v3` |
| N6 | `tools/gen_golden.py:119` | `generated_at = now()` phi tất định → mỗi lần sinh lại luôn làm bẩn `manifest.json` (nội dung fixture vẫn tất định) | Chấp nhận, hoặc chỉ ghi `generated_at` khi có cờ |
| N7 | `tests/test_checkpoint_ruleset.py:46` | Test tên `..._without_ruleset_key_still_loads` nhưng body thực tế **có** khóa `ruleset_version: null` (do `write()` luôn ghi). Hình dạng legacy thật (không có khóa) chưa được test — tôi đã kiểm bằng tay: đọc được | Thêm 1 ca dựng body **không có** khóa rồi `read()` |
| N8 | `tests/fixtures/golden/*/gather.jsonl` | mtime 2 tệp gather (20:50) muộn hơn `manifest.generated_at` (20:47:57) → dấu vết ghi lại ngoài đường chuẩn `gen_golden.py` (đường đó sẽ cập nhật manifest). **Nội dung đã kiểm chứng trùng khít** lần sinh lại độc lập từ `f15bf94`, nên không ảnh hưởng đúng đắn | Không cần sửa; nếu muốn sạch dấu vết thì sinh lại toàn bộ 1 lần |
| N9 | `docs/design/plan-step1.md:70` | Plan ghi "7 test PASS" nhưng `test_golden_baseline.py` có **2** test method (1 có 6 `subTest` + 1 manifest). Output thật: `Ran 2 tests` | Sửa con số trong plan (hoặc để nguyên, chỉ là tài liệu) |

---

## Phần 3 — Những điểm khác đã soi (kết quả)

| Điểm cần soi | Kết quả |
|---|---|
| `.gitattributes` + `.gitignore` | Đạt. `tests/fixtures/golden/** text eol=lf`; 9/9 tệp `i/lf w/lf attr/text eol=lf` dù `core.autocrlf=true`; `git check-ignore` trả 1 (không bị ignore); `git ls-files` thấy đủ 9 tệp. Không BOM (`od -c` ra `{ " t`). `chonoi/jsonl.py:23` ghi `newline="\n"` nên output headless là LF trên Windows — golden dùng được đa nền tảng |
| `checkpoint.py` kiểm có điều kiện | Đạt. `body.get("ruleset_version")` + `is not None` (`:123-126`); `SAVE_VERSION` vẫn `= 1` (`:21`), không bump. `ruleset_version` nằm **trong** `body` nên được `fingerprint(body)` bảo vệ (`:141-144`) |
| `runner.py` | **0 dòng sửa** (`git diff 3899f18 HEAD -- chonoi/runner.py` rỗng) |
| Marker rò vào chỗ serialize | Không. `grep -c ruleset_version` trên output v3 `gather/quan/day` = **0/0/0**. Snapshot/end row dựng dict tường minh, không dump `tuning` |
| Vòng import | Không có. `rulesets.py` chỉ import `copy/json/math/pathlib/.errors`; `import chonoi.sim.gather|day|quan` + `chonoi.checkpoint` chạy độc lập OK |
| Hard-code số cân bằng | Không có trong code luật. Chỉ hard-code **tên khóa** (`_V3_DICT_BLOCKS`/`_V3_LIST_BLOCKS`) và dữ liệu đầu vào fixture (`gen_golden.py:32-33` DAY_STOCK/QUAN_STOCK — đây là input test, chấp nhận được) |
| Dữ liệu v3 vs spec | Đạt: 9/9 khối trong `specs/005-gameplay-v3/spec.md` trùng khít `live-features-v3.json` (so bằng máy, không bằng mắt); `vision` + `fish_per_catch` + `counter` + `seat_upgrade` + `practice_stock` giống hệt v2; `special_order` đã bỏ đúng spec |
| Test mới có kiểm cơ chế? | Có. `test_snapshot_gate.py:31-34` gắn stub `_snapshot_v3` vào **instance** rồi chứng minh: v3 nhận `board` của stub, v2 **không** — đây là kiểm cơ chế, không chỉ kiểm "vắng mặt". `test_marker_travels_to_child_sims_of_day` phủ lan marker xuống sim con |
| v3 chạy được 3 mode | Đạt: `gather/quan/day --ruleset cho-noi-v3` exit 0; `day` kết thúc `reason: days_complete`, 22 200 tick; chạy 2 lần cùng seed **trùng byte** |
| Toàn bộ test + pre-push | `check.sh`: PASS, 208 test OK (4 skip), có dòng `day: giống hệt nhau (121639 byte)`. `test_golden_baseline.py`: 2 test OK |

---

## Ba điều quan trọng nhất

1. **Golden là lưới an toàn thật, không phải đồ trang trí.** Sinh lại độc lập từ `git archive f15bf94` cho ra 6/6 fixture trùng byte; sửa 1 byte fixture → đỏ; inject 1 trường vô điều kiện vào `GatherSim.snapshot()` → đỏ 4 ca. Đây là bằng chứng mạnh nhất của bước 1 và nó đứng vững.
2. **`apply_vision` không đổi một byte nào, và gate snapshot trung tính byte.** So trực tiếp module cũ (`git show 3899f18`) với mới: dict bằng nhau, thứ tự khóa bằng nhau, cùng thông điệp `BadInput`. Chạy v3 với `tuning_overrides`/`shop_extra` rỗng cho ra output **giống hệt** golden v2 → hook v3 hiện không thêm byte nào.
3. **Ba MINOR đều nằm ở "lớp phòng thủ dữ liệu", không ở luật chơi**: `apply_v3` chỉ kiểm kiểu cấp 1 (typo mode → `KeyError`), thiếu `vision` làm v3 mất kho cá thể **âm thầm**, và tuyên bố "dữ liệu trơ" sai vì `tuning_overrides` đã đổi nhịp khách ngay bước 1 mà chưa có golden v3 phủ. Sửa cả 3 trước bước 2 để không ai ghim test bước 5 trên giả định sai.

## Một điều Coder làm tốt

**Chọn sinh golden bằng `git archive <commit>` + `manifest.json` có sha256 + test assert `commit == "f15bf94"`.** Đây là chỗ dễ làm ẩu nhất (sinh từ working tree rồi tự khen xanh), và Coder đã làm đúng cách: baseline trở thành bằng chứng tái lập được — tôi tự sinh lại từ commit gốc và trùng byte, nên niềm tin vào golden ở đây là niềm tin có kiểm chứng, không phải niềm tin suông.

---

## Ghi chú về phạm vi review

- Không kiểm UI/`chonoi/web` (ngoài bước 1).
- Không kiểm `live.py --ruleset` (ngoài bước 1, theo `plan-step1.md:79`).
- Các thử nghiệm phá hoại đã hoàn nguyên: `git checkout -- tests/fixtures/golden/v2/gather.jsonl` và `git checkout -- chonoi/sim/gather.py`; `git status --short` rỗng trước khi ghi tệp này.
