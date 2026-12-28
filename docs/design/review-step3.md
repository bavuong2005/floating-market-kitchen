# Review Bước 3 — Cá chạy và rình (US3)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: `d0e3aea` (plan bước 3)
**Phạm vi**: `bdc4ba6` (code + test), `de6b368` (golden v3). Diff: `d0e3aea..HEAD` — 6 tệp, không có `chonoi/web/`.
**Cách review**: đọc diff + **chạy thật** (5 điểm chết người, 14 ca probe độc lập không dùng test của Coder, 6 lần inject bug rồi hoàn nguyên — 1 vào `snapshot()`, 5 vào luật), chạy toàn bộ test + `test_golden_baseline.py` + `check.sh`.
**Không sửa code.** Mọi thử nghiệm phá hoại đã hoàn nguyên; `git status` sạch trước khi ghi tệp này.

## Kết luận nhanh

| Mức | Số lượng |
|---|---|
| BLOCKER | 0 |
| MAJOR | 1 (theo dõi, **không chặn merge** — xem MAJOR-1) |
| MINOR | 4 |
| NIT | 7 |

**Verdict: PASS có điều kiện.** Cơ chế cốt lõi đúng spec và đúng plan; contract/v2 vẫn byte-identical; test mới là test thật (đỏ khi inject bug), trừ đúng một chỗ (MINOR-1). Điều kiện để đóng US3: gán chỗ cho US3.8 (MAJOR-1) và thêm test cho nhánh `swim` loại `flee` (MINOR-1). Cả hai đều rẻ.

---

## Phần 1 — Năm điểm chết người: kết quả kiểm chứng

### 1. `alert_fish` cũ có bị sửa không? — **ĐẠT**

So thân hàm `alert_fish` giữa `git show 26f63c8:chonoi/sim/fish.py` và bản hiện tại (tách hàm theo `def`, so từng dòng): **giống hệt**, khác duy nhất 2 dòng trống nối thêm ở cuối (thân hàm 18 dòng như cũ). Chuỗi `dash` của v2 nguyên vẹn.

### 2. Contract/v2 byte-identical? + inject bug — **ĐẠT**

`test_golden_baseline.py`: 4/4 OK (contract + v2 + v3). Inject trường vô điều kiện vào `GatherSim.snapshot()` (`gather.py:160`, thêm `s["_probe_injected"] = 1` ngay trước `return s`):

```
FAILED (failures=6)   # cả contract, v2, v3 đều đỏ
```

Hoàn nguyên `git checkout -- chonoi/sim/gather.py` → 4/4 OK lại, `git status --short` rỗng. Vậy golden là lưới thật.

### 3. Chỉ `calm` mới bắt được? — **ĐẠT**

Probe độc lập (không qua test của Coder):

```
P1 calm + catch     -> ['fish_caught']  hold fresh=100  cd=30
P2 warning + catch  -> ['strike_miss','fish_fled'] reason=not_calm  hold giữ nguyên  cd=0
P3 flee + catch     -> ['strike_miss']  fish vẫn flee  hold=[]
P9 không có cá      -> ['strike_miss'] reason=no_target  (KHÔNG có catch_missed)
```

v3 không phát `catch_missed` lẫn `strike_miss` (R3 đóng). v2 giữ nguyên: catch khi cá `warning` vẫn bắt được (`fish_caught`) vì v2 không có cổng `calm` — đúng hành vi cũ.

### 4. Đứng yên làm cá nguôi? — **ĐẠT**

Gọi thẳng `alert_fish_v3` với cá `warning`, `ca_loc` (`warning_ticks` 40, `calm_ticks` 45):

```
still 1..44: behavior=warning  behavior_ticks=40 (ĐỨNG LẠI)  still_ticks tăng 1..44
still 45   : behavior=calm     behavior_ticks=0  still_ticks=0
```

Đi lại 1 tick sau khi đứng yên: `still_ticks` về 0, `behavior_ticks` = 39 (chạy tiếp từ chỗ cũ, không reset). Đúng US3.3.

### 5. `flee` không nguôi dù đứng yên? — **ĐẠT**

Cá `flee` (`flee_ticks` 90) đứng yên: `calm` xuất hiện đúng ở tick thứ **90**, không sớm hơn, `still_ticks` luôn 0. Đúng US3.4.

### Điểm chết thêm — `moving` lấy từ `inp.move` (R2)

Đẩy 1 tick rồi nhả: `self.vel` còn dư (0.67 → 0.56 → 0.44 → 0.33) nhưng cá **vẫn `warning`, đồng hồ đứng lại** (`behavior_ticks` 45, `still_ticks` 1→2→3). Nếu code dùng `self.vel`, cá đã `flee`. Inject `moving = ... inp.move` → `... self.vel` làm `test_stand_still_calms_warning_fish_in_sim` đỏ (`35 != 40`) → test canh đúng đường này.

---

## Phần 2 — Phát hiện

### MAJOR

#### MAJOR-1 — US3.8 (`day1_patience_mult`) chưa làm và **không bước nào nhận**

**Vị trí**: `chonoi/live-features-v3.json:63` (dữ liệu có `day1_patience_mult: 1.5`), `specs/005-gameplay-v3/spec.md:58` (US3.8), `specs/005-gameplay-v3/spec.md:227-235` (bảng thứ tự triển khai), `docs/design/plan-step3.md:34-44`.

**Bằng chứng (đã chạy)**: `grep -rn day1_patience_mult` toàn repo chỉ ra **dữ liệu + spec**, không có dòng code nào đọc. Bảng triển khai: bước 3 ghi "Cá chạy + đứng yên nguôi + `strike_miss` + độ tươi … Đạt khi: Test #5, #6", bước 4 = chợ tan, bước 5 = ca tối, bước 6 = uy tín + tiến trình 5 ngày, bước 7 = UI. Không dòng nào nhắc US3.8.

**Vì sao là vấn đề**: đây là mục acceptance **của chính US3** (dạy Ngày 1 bằng `warning_ticks`/`calm_ticks` dài hơn) nhưng bị bỏ rơi giữa hai tài liệu: plan bước 3 không có, spec thì có. Nếu không ai nhận, US3 sẽ được đánh dấu xong mà thiếu một nửa ý "Ngày 1 dạy vòng lặp" (US7.1) — và Ngày 1 hiện khó **y như** Ngày 5 ở đúng chỗ người chơi mới cần dễ nhất. **Không chặn merge bước 3** vì plan đã chốt phạm vi và chủ dự án duyệt plan đó (`d0e3aea`).

**Sửa cụ thể**: gán US3.8 cho một bước (đề xuất bước 6 — nơi đã làm "tiến trình 5 ngày") và ghi vào plan của bước đó; hoặc làm ngay tại bước 3 với ~6 dòng: trong `GatherSim.step` chọn bộ thông số hiệu lực `eff = {k: {**cfg, "warning_ticks": cfg["warning_ticks"] * m, "calm_ticks": cfg["calm_ticks"] * m} for k, cfg in fish_behavior.items()}` với `m = strike["day1_patience_mult"] if self.day == 1 else 1`, truyền `eff` vào `alert_fish_v3`. **Không phải sinh lại golden**: ca `v3/day` dùng `random_fish: false`, ca `v3/gather` có người chơi đứng yên ở `(2.0, 0.0)` nên snapshot chỉ chứa `behavior="calm"` — không tick nào của `behavior_ticks` lộ ra golden (đã kiểm: golden v3 gather có `{calm: 504, None: 9}`, và đúng **một** sự kiện `fish_spawned`, không có `strike_miss`/`fish_fled`/`fish_caught`).

### MINOR

#### MINOR-1 — `swim` loại `flee` khỏi đổi hướng **không có test nào canh**

**Vị trí**: `chonoi/sim/fish.py:54` (thay đổi thật), `docs/design/plan-step3.md:31,40` (việc 3.3), `specs/005-gameplay-v3/spec.md:59` (US3.9).

**Bằng chứng (đã chạy)**: inject `f.get("behavior") not in ("dash", "flee")` → `f.get("behavior") != "dash"` (tức trả lại bug: cá `flee` bị đổi hướng ngẫu nhiên):

```
Ran 14 tests ... OK
```

**Vì sao là vấn đề**: đây là một trong 3 dòng code thật của bước 3 và là mục US3.9, nhưng không test nào đỏ khi nó biến mất. Cùng nhóm: không test nào kiểm **cá `flee` bơi nhanh thật** (`flee_speed_mult`) bằng quãng đường — các test chỉ so giá trị `vision_speed`, tức kiểm dữ liệu chứ không kiểm `swim` dùng nó. Ba inject khác đều bị bắt (xem Phần 3), nên đây là lỗ duy nhất.

**Sửa cụ thể**: thêm 1 ca vào `tests/test_fish_behavior.py`:
```python
def test_swim_does_not_turn_fleeing_fish(self):
    g = v3_tuning()["gather"]
    f = [{"id": "F1", "kind": "ca_loc", "pos": [30.0, 15.0], "heading_deg": 0.0,
          "age_ticks": int(g["fish_turn_ticks"]), "behavior": "flee", "behavior_ticks": 90,
          "vision_speed": 2.4}]
    swim(f, g, Streams(1))
    self.assertEqual(f[0]["heading_deg"], 0.0)          # không đổi hướng
    self.assertAlmostEqual(f[0]["pos"][0], 30.0 + 2.4 / 60.0)   # bơi đúng tốc độ flee
```
(đối chứng: cùng cá với `behavior="calm"` phải **đổi** `heading_deg`.)

#### MINOR-2 — Cá trúng đòn bấm trượt chỉ `flee` 45 tick, không phải `flee_ticks` của loài

**Vị trí**: `chonoi/sim/gather.py:401-406` (`other is fish` dùng chung nhánh với cá trong `noise_radius`), đối chiếu `specs/005-gameplay-v3/spec.md:56` và `docs/design/plan-step3.md:89-94`.

**Bằng chứng (đã chạy)**: cá `ca_loc` (`flee_ticks` 90) đang `warning`, bấm `catch`:

```
sau strike_miss: behavior=flee  behavior_ticks=44   (noise_flee_ticks=45, flee_ticks loài=90)
số tick tới khi calm: 44
```

**Vì sao là vấn đề**: spec US3.6 viết "**strike_miss** + cá vào `flee`; mọi cá trong `noise_radius` **cũng** vào `flee` `noise_flee_ticks`" — đọc theo câu chữ thì cá trúng đi theo chuỗi `flee` của loài (90/90/75), chỉ cá xung quanh mới 45. Code (và plan) cho **tất cả** 45. Hệ quả cân bằng: "vùng rủi ro" nhẹ hơn spec một nửa — cá vừa bị chọc chỉ chạy 0,75 s rồi `calm` lại, bắt lại được rất nhanh; và mọi loài bị xử như nhau bất kể `flee_ticks`. Đây là **mâu thuẫn spec ↔ plan** (plan mới hơn và đã được duyệt), không phải Coder tự chế.

**Sửa cụ thể**: chốt với chủ dự án rồi sửa **một trong hai**: (a) code: tách nhánh — cá trúng `behavior_ticks = fish_behavior[kind]["flee_ticks"]`, cá xung quanh `noise_flee_ticks`; hoặc (b) spec: thêm vào US3.6 "cá trúng cũng vào `flee` `noise_flee_ticks`". Nếu chọn (a) thì sửa cả `plan-step3.md:89-94`.

#### MINOR-3 — `apply_v3` chỉ kiểm **kiểu** `fish_behavior`/`strike`, không kiểm trường bên trong

**Vị trí**: `chonoi/rulesets.py:85-94` vs cách v2 kiểm chặt `vision.fish` ở `chonoi/rulesets.py:36-40`.

**Bằng chứng (đã chạy)**: `apply_v3` chấp nhận `fish_behavior = {"ca_loc": {}}`; lỗi chỉ nổ **giữa lượt chơi** ở `fish.py:166` (`KeyError: 'notice_radius'`). Đối chứng: v2 ném `BadInput("Thông số hành vi cá phải lớn hơn 0: …")` ngay lúc nạp.

**Vì sao là vấn đề**: `headless.py` hứa "mã thoát 2 = đầu vào sai kiểm trước khi ghi đầu ra"; với v3, một lỗi gõ trong `live-features-v3.json` (ví dụ thiếu `calm_ticks`, hoặc `flee_speed_mult: "1.6"`) làm chết giữa ca với tệp ra dở dang thay vì `BadInput` sạch. Kèm theo: không kiểm `fish_behavior` có phủ đủ loài trong `fish_depths`/`fish_yield` (`ca_linh`, `ca_loc`, `ca_keo`).

**Sửa cụ thể**: trong `apply_v3`, sau khi kiểm kiểu dict, lặp từng loài và kiểm `notice_radius`, `warning_ticks`, `calm_ticks`, `flee_ticks`, `flee_speed_mult` là số hữu hạn > 0 (dùng lại đúng kiểu kiểm của `_apply_vision_checked:37-40`); kiểm `set(fish_behavior) == set(result["gather"]["fish_depths"])`; kiểm `strike["noise_radius"]`, `strike["noise_flee_ticks"]` > 0.

#### MINOR-4 — Luật "cá gần nhất quyết định" không có trong spec: cá `flee` gần hơn **chặn** cá `calm`

**Vị trí**: `chonoi/sim/gather.py:393-400` (`_nearest_in_radius` rồi mới xét `calm`), đối chiếu `specs/005-gameplay-v3/spec.md:55`.

**Bằng chứng (đã chạy)**: `catch_radius` 2.0; F1 `flee` cách 0.5, F2 `calm` cách 1.5:

```
['strike_miss','fish_fled']  reason=not_calm  fish_id=F1  | F2 sau đó: flee
```

**Vì sao là vấn đề**: spec US3.5 đọc thẳng ("bấm khi cá `calm` trong `catch_radius` → `fish_caught`) bị vi phạm trong ca này, và cá `calm` đang trong tầm còn bị xua luôn. Cách chọn "gần nhất" là hợp lý và khớp `_nearest_in_radius` của v2, nhưng nó là **quyết định thiết kế chưa được ghi**, và về gameplay nó cho phép một con cá đang chạy "chắn" con cá dễ bắt tới 1,5 s.

**Sửa cụ thể**: thêm 1 câu vào US3.5 ("nếu nhiều cá trong `catch_radius`, **cá gần nhất** quyết định") — hoặc nếu chủ dự án muốn ưu tiên `calm`, đổi `_nearest_in_radius` thành lọc `calm` trước rồi mới chọn gần nhất (khi đó phải thêm test và sinh lại golden v3 nếu có ca bấm `catch`).

### NIT

| # | Vị trí | Phát hiện | Sửa |
|---|---|---|---|
| N1 | `chonoi/live-features-v3.json:64` | `strike.fresh_calm: 100` là **dữ liệu chết**: độ tươi 100 đến từ `freshness.initial` mặc định (`chonoi/sim/freshness.py:50`, contract không có khối `freshness`). Không ai đọc `fresh_calm` | Hoặc đọc nó khi tạo cá thể cá (`_try_catch_v3`), hoặc xóa khỏi dữ liệu + spec:147 để bước sau không tưởng đã nối |
| N2 | `chonoi/sim/gather.py:370-372` | `_try_catch_v3` chạy **kể cả khi `_fish_live` False**. Đã chạy: scenario `random_fish: false` + v3 + bấm `catch` → `strike_miss/no_target`; v2 cùng ca **im lặng** | Cân nhắc gate `if not self._fish_live: return` cho đối xứng, hoặc ghi rõ khác biệt là chủ ý |
| N3 | `chonoi/sim/gather.py:396-407` | `strike_miss` **không** đặt `catch_cd_ticks` (đã chạy: `cd=0` sau trượt; spam 5 lần liên tiếp chỉ ra `strike_miss`). **Không tìm được lỗ hổng**: cú trượt không kéo dài `flee` (guard `!= "flee"`), không cho gì, và trượt `no_target` còn **xua cá calm quanh đó** → tự phạt. Vẫn lệch với lần bắt thành công (30 tick) | Chốt và ghi vào spec/plan: "trượt không có hồi chiêu" (khuyến nghị) — nếu chủ dự án muốn có, dùng `strike["miss_cooldown_ticks"]` trong dữ liệu |
| N4 | `chonoi/sim/gather.py:401-406` | Bấm khi **không có cá trong `catch_radius`** vẫn xua mọi cá trong `noise_radius` (đã chạy: F1 cách 3.0 = `noise_radius`, `catch_radius` 2.0 → `strike_miss/no_target` + `fish_fled`). US3.7 chỉ nói `strike_miss` | Có trong plan đã duyệt nên không phải lỗi Coder; nên thêm 1 câu vào US3.7 để spec không hở |
| N5 | `specs/005-gameplay-v3/spec.md:59` | US3.9 vẫn viết "`alert_fish` nhận thêm tham số `moving`", trong khi code thêm **hàm mới** `alert_fish_v3` (quyết định #1 của plan). Tài liệu lệch code | Sửa US3.9 theo plan: "v3 dùng `alert_fish_v3`; `alert_fish` của v2 không đổi" (bước 2 đã có tiền lệ Coder tự sửa spec) |
| N6 | `chonoi/sim/gather.py:151-154` | `snapshot()` chỉ lộ `behavior`, không lộ `behavior_ticks`/`still_ticks`. UI bước 7 muốn vẽ đồng hồ "cá sắp chạy" thì không có dữ liệu; hồ sơ checkpoint cũng không mang trạng thái cá (checkpoint chỉ lưu `Session` ca ngày) | Ghi vào bước 7; nếu cần, thêm vào `_snapshot_v3()` (đang rỗng, `gather.py:162-164`) |
| N7 | `chonoi/sim/gather.py:403-405` + `chonoi/sim/fish.py:158-160` | Bẫy tiềm ẩn: `_try_catch_v3` đặt `behavior="flee"` cho **mọi** cá trong `noise_radius` mà không kiểm loài có trong `fish_behavior`; `alert_fish_v3` lại **bỏ qua** loài không khai (`continue`) → cá đó kẹt `flee` vĩnh viễn và không bao giờ bắt được. Hiện **không với tới được** vì `fish_depths`/`fish_yield` chỉ có đúng 3 loài đã khai (đã thử loài lạ `ca_rong`: chết ngay ở `swim`, `KeyError: 'ca_rong'`) | Nếu sau này thêm loài thứ 4: hoặc chỉ xua loài có khai, hoặc cho `alert_fish_v3` trả loài không khai về `calm` |

---

## Phần 3 — Các điểm soi khác (kết quả)

| Câu hỏi | Kết quả |
|---|---|
| `strike_miss` không hồi chiêu có phải lỗ hổng? | **Không**. Đã thử spam 5 lần liên tiếp: cú trượt không kéo dài `flee` (guard `!= "flee"`), không cho cá/hàng, và trượt `no_target` còn xua cá `calm` gần đó → spam là tự phạt. Chỉ là lệch với lần bắt thành công (N3) |
| v3 có phát `catch_missed` lẫn `strike_miss`? | **Không**. v3 `return` trước nhánh cũ; mọi ca probe chỉ thấy `strike_miss` (P1–P3, P9, P11) |
| Vòng xua cá có tất định? | **Có**: `for other in sort_by_id(self.fish)`; chạy cùng scenario 2 lần ra event **giống hệt**; `check.sh` xác nhận `gather/quan/day` cùng seed ra cùng byte (111279 / 39402 / 121639 byte) |
| `moving` lấy từ đâu? | **`inp.move`** (`gather.py:222`). Đã chứng minh bằng probe (vel còn dư 0.67→0.33 mà cá vẫn đứng đồng hồ) và bằng inject (đỏ test #6) |
| `swim` loại `flee` có vô hại với v2? | **Có**: v2 không bao giờ sinh `behavior="flee"` (chỉ `alert_fish` sinh `dash`); golden v2 byte-identical. Nhưng nhánh này **không có test** (MINOR-1) |
| Test mới có ghim bug? | **Không**. Đọc 14 ca: không ca nào khẳng định hành vi sai; ca `test_v2_keeps_dash_chain` còn ghim đúng khác biệt v2 (cảnh báo khi đứng yên) và v3 |
| Test mới có phải test xanh giả? | **Không** (trừ MINOR-1). 5 inject vào luật: `moving`←`self.vel` → 1 đỏ; bỏ dòng đóng băng đồng hồ → 2 đỏ; bỏ cổng `calm` → 3 đỏ; v3 gọi `alert_fish` cũ → 2 đỏ + 1 lỗi; bỏ `flee` khỏi `swim` → **0 đỏ** |
| Golden `day` (`random_fish: false`) không phủ hành vi cá — unit test có bù? | **Có, gần đủ**. Golden `v3/gather` cũng chỉ phủ `calm` (người chơi đứng yên ở `(2.0, 0.0)`, sự kiện duy nhất là `fish_spawned`, `{calm: 504, None: 9}`), nên toàn bộ máy trạng thái chỉ có unit test canh — và unit test đã được kiểm là load-bearing. Thiếu đúng nhánh `swim`+`flee` (MINOR-1) |
| Golden v3 sinh lại có đúng phạm vi? | **Có**. 60 dòng `v3/gather.jsonl` đổi, chỉ 2 loại thay đổi: (a) thêm `behavior` cho cả 3 loài (trước chỉ `ca_loc` có), (b) vị trí `ca_loc` đổi vì tốc độ `calm` đổi 0.55 (`vision.fish.calm_speed`) → 1.5 (`fish_speed`). `v3/day`, `v3/quan` y hệt; manifest chỉ đổi sha của `gather` |
| `chonoi/web/` có bị đụng? | **Không**. Diff `d0e3aea..HEAD` chỉ có `chonoi/rulesets.py`, `chonoi/sim/fish.py`, `chonoi/sim/gather.py`, `tests/test_fish_behavior.py`, `tests/fixtures/golden/v3/{gather.jsonl,manifest.json}` |
| Bất biến khác | `runner.py` 0 dòng; `SAVE_VERSION = 1`; `apply_vision` không đụng; `live.py`/`headless.py` 0 dòng; không bump gì |
| Toàn bộ test + `check.sh` | **261 test OK** (4 skip); `check.sh` PASS cả 3 bước |

---

## Ba điều quan trọng nhất

1. **Cơ chế cốt lõi đúng và đã được kiểm bằng chạy thật, không dựa vào test của Coder**: chỉ `calm` bắt được; `warning`/`flee`/không cá → `strike_miss` (không lẫn `catch_missed`); đứng yên đóng băng đồng hồ `warning` rồi nguôi đúng `calm_ticks`; `flee` nguôi đúng `flee_ticks` và không nguôi sớm; `moving` lấy từ `inp.move` chứ không phải `self.vel`. Contract/v2 vẫn byte-identical (golden 4/4), và golden đã chứng minh là lưới thật bằng inject trường vào `snapshot()` → 6 ca đỏ.
2. **US3.8 (`day1_patience_mult`) là mục bị bỏ rơi, không phải mục bị trễ**: dữ liệu có, spec có, nhưng không dòng code nào đọc và **không bước nào trong bảng triển khai nhận**. Không chặn merge bước 3 (plan đã chốt phạm vi, chủ dự án duyệt), nhưng phải gán chỗ ngay, nếu không US3 sẽ được đóng mà thiếu đúng phần "dạy Ngày 1" — và đây là phần rẻ (khoảng 6 dòng, không phải sinh lại golden).
3. **Hai lỗ nhỏ nhưng thật**: (a) nhánh `swim` loại `flee` khỏi đổi hướng — một trong 3 dòng code thật của bước 3 — **không có test nào canh** (inject bug vẫn xanh 14/14); (b) cá trúng đòn bấm trượt chỉ `flee` 45 tick thay vì `flee_ticks` của loài (90/90/75), làm "vùng rủi ro" nhẹ hơn spec một nửa — đây là mâu thuẫn spec ↔ plan cần chủ dự án chốt.

## Một điều Coder làm tốt

**Giữ đúng ranh giới v2 và tự chứng minh bằng dữ liệu, không bằng lời.** Coder không sửa một dòng nào trong `alert_fish` (tôi so từng dòng với `26f63c8`), đặt toàn bộ hành vi mới vào hàm riêng, gate bằng `ruleset_version`, rồi sinh lại golden v3 **đúng một ca** và ghi rõ trong commit message vì sao `day`/`quan` không đổi (một ca `day` dùng `random_fish: false`, ca `quan` không đụng cá) — tôi đã kiểm lại từng điểm đó và đúng. Test mới cũng không phải test trang trí: 4 trong 5 inject vào luật của tôi làm chúng đỏ (chỉ nhánh `swim`+`flee` là lọt, MINOR-1), kể cả inject mô phỏng đúng cái bẫy `self.vel` mà plan gọi tên ở R2.

---

## Ghi chú về phạm vi review

- Không kiểm UI/`chonoi/web`, không kiểm `live.py --ruleset` (bước 7). Vì vậy mục "chơi thử được ở `--mode gather`" của bảng triển khai (spec:231) hiện chỉ đạt ở headless — `live.py` vẫn chỉ gọi `apply_vision`, đúng như đã hoãn ở `plan-step1.md:79`.
- Probe và inject chạy trong scratchpad của phiên, không ghi vào repo. Inject đã hoàn nguyên: `git checkout -- chonoi/sim/{fish,gather}.py`; `git status --short` rỗng trước khi ghi tệp này.
