# Plan bước 1 (Planner A) — Baseline + golden `f15bf94` + gate snapshot + `apply_v3` rỗng

Phạm vi: dòng **bước 1** trong `specs/005-gameplay-v3/spec.md:227` ("Baseline + golden `f15bf94` + gate snapshot + `apply_v3` rỗng — S (1–2 ngày)").
Đạt khi: **contract và `cho-noi-v2` giống hệt golden `f15bf94` ở cả `gather|quan|day`**, và **`--ruleset cho-noi-v3` chạy được** (headless).

Nguyên tắc cứng (không thương lượng ở bước này):
- Contract và `cho-noi-v2` **byte-identical** ở cả 3 mode (spec `:29`, `:249`).
- Mọi ngẫu nhiên qua `Streams` (`chonoi/rng.py:10-19`); bước 1 **không tiêu thụ luồng nào** (chỉ dữ liệu + gate).
- Số cân bằng nằm trong dữ liệu (`chonoi/live-features-v3.json`), không hard-code trong luật.
- Chỉ thư viện chuẩn Python.

Kết luận kiểm chứng trước khi plan (đã mở đọc + chạy thật):
- `git diff f15bf94 HEAD -- chonoi/ game.contract.json` **rỗng** → code + contract của `f15bf94` giống hệt `HEAD` hiện tại. Vì vậy golden sinh từ `f15bf94` sẽ bằng đúng output của `HEAD` hôm nay (đã chạy thử `gather`: cả hai 111 279 byte, `cmp` giống hệt).
- `git archive f15bf94 | tar -x` chạy được; `python3 -m chonoi.headless` chạy được trong cây giải nén (cwd = thư mục tạm).
- `JsonlWriter` mở file với `newline="\n"` (`chonoi/jsonl.py:23`) → output chỉ có LF (đã xác nhận 0 ký tự CR).
- `core.autocrlf = true` trên máy này → **rủi ro thật** cho fixture so byte (xem §5 R1).

---

## 1. Thứ tự các bước nhỏ (mỗi bước một việc kiểm chứng được)

| # | Việc | Tệp đụng | Kiểm chứng | Ước lượng |
|---|---|---|---|---|
| 1.1 | Sinh golden từ `f15bf94` + commit fixture | `tools/gen_golden.py` (mới), `tests/fixtures/golden/*.jsonl` (mới), `.gitignore`, `.gitattributes` (mới) | Chạy generator → 6 file hiện ra, `git status` thấy chúng được track | 2 h |
| 1.2 | Test so byte golden | `tests/test_golden.py` (mới) | `python3 -m unittest tests.test_golden -v` PASS trên HEAD | 1 h |
| 1.3 | Mở rộng `check.sh` chạy cả `day` | `.agents/skills/pre-push-check/check.sh` | `bash .agents/skills/pre-push-check/check.sh` PASS, có dòng `day` | 0.5 h |
| 1.4 | `VERSION_V3` + `apply_v3` + `apply_ruleset` | `chonoi/rulesets.py` | unit test mới: `apply_vision` từ chối v3, `apply_v3` nhận v3, `apply_vision` không đổi (test cũ vẫn xanh) | 3 h |
| 1.5 | Dispatch v3 ở headless | `chonoi/headless.py` | `--ruleset cho-noi-v3` chạy `gather|quan|day`, exit 0 | 0.5 h |
| 1.6 | Khung `live-features-v3.json` | `chonoi/live-features-v3.json` (mới) | `apply_v3(load_features_v3())` không lỗi; `--ruleset cho-noi-v3` chạy | 1.5 h |
| 1.7 | Gate snapshot + test | `chonoi/sim/day.py`, `chonoi/sim/quan.py`, `chonoi/sim/gather.py`, `tests/test_snapshot_gate.py` (mới) | v2 không có `board/commitments/market/customer_type`; v3 có; golden v2 vẫn PASS | 2 h |
| 1.8 | `ruleset_version` trong checkpoint | `chonoi/live.py`, `tests/test_checkpoint_v3.py` (mới) | `test_vision_campaign.py` xanh; save lệch ruleset → lỗi rõ | 1.5 h |
| 1.9 | Dispatch v3 ở live (tối thiểu) | `chonoi/live.py` | `python3 -m chonoi.live --mode day --ruleset cho-noi-v3` mở được, `/state` có `ruleset_version` v3 | 1 h |

Tổng ≈ 13 h ≈ 1.5–2 ngày công, khớp mức S của spec.

Thứ tự bắt buộc: 1.1 → 1.2 (phải có golden trước khi sửa code, để mọi bước sau có lưới an toàn) → 1.3 → 1.4 → 1.5 → 1.6 → 1.7 → 1.8 → 1.9. Bước 1.7 phải chạy lại `test_golden` ngay để chứng minh v2 không đổi byte.

---

## 2. Chi tiết từng bước (đủ để code không phải đoán)

### 1.1 — Golden generator + fixture
- **`tools/gen_golden.py`** (mới, stdlib only):
  - Tham số: `--ref` (mặc định `f15bf94`), `--out` (mặc định `tests/fixtures/golden`).
  - Lấy cây nguồn **không đụng working tree**: `subprocess.run(["git","archive",ref], capture_output=True)` → `tarfile.open(fileobj=io.BytesIO(stdout))` giải nén vào `tempfile.mkdtemp()` (dùng `tarfile` thay vì gọi `tar` để chạy được mọi nền, vẫn chỉ stdlib).
  - Đọc `headless_cmd` từ `game.contract.json` **trong cây đã giải nén** (`shlex.split`) — không hard-code.
  - Ma trận cố định (xem §3): `(ruleset, mode) ∈ {contract, v2} × {gather, quan, day}`, `seed=1`, `ticks=600`.
  - Với mỗi ca: chạy `<headless_cmd> --mode <mode> --seed 1 --ticks 600 [--ruleset cho-noi-v2] --out <out>/<tên>.jsonl`, `cwd=<thư mục giải nén>`.
  - In manifest (tên file + số byte + sha256) để audit.
  - **Không bao giờ** sinh từ `HEAD` sau khi có v3 (golden đóng băng ở `f15bf94`, xem §3).
- **`tests/fixtures/golden/`** (mới): 6 file `contract-{gather,quan,day}-s1-t600.jsonl`, `v2-{gather,quan,day}-s1-t600.jsonl` (~40–120 KB/file, tổng ~0.5 MB — chấp nhận được).
- **`.gitignore`**: dòng 4 hiện là `!tests/fixtures/*.jsonl` (chỉ mở cho con trực tiếp). Thêm dòng `!tests/fixtures/golden/*.jsonl` để fixture trong thư mục con không bị `*.jsonl` (dòng 3) nuốt.
- **`.gitattributes`** (mới): `tests/fixtures/golden/*.jsonl text eol=lf` — chống `core.autocrlf=true` biến LF thành CRLF khi checkout (xem §5 R1).
- Kiểm chứng: chạy generator; `git status --short` phải thấy 6 file `??`/`A` (đã track), không bị ignore; `git check-ignore tests/fixtures/golden/contract-gather-s1-t600.jsonl` phải trả rỗng.

### 1.2 — Test so byte golden
- **`tests/test_golden.py`** (mới):
  - Hằng `GOLDEN = <ROOT>/tests/fixtures/golden`, `SEED=1`, `TICKS=600`.
  - `CASES` khớp **đúng** ma trận generator (nếu lệch, test fail để bắt cập nhật cả hai nơi).
  - Với mỗi ca: chạy headless bằng `helpers.headless_cmd()` (`tests/helpers.py:23-32`) ra `Workdir`, đọc bytes, **chuẩn hóa `\r\n`→`\n`** phòng thủ, so với bytes fixture (cũng chuẩn hóa).
  - Lệch → fail kèm dòng khác đầu tiên (`difflib.unified_diff`), để người sửa thấy ngay.
  - Fixture thiếu → fail với thông điệp "chạy `python3 tools/gen_golden.py`".
- Kiểm chứng: PASS ngay trên HEAD (vì `f15bf94` == HEAD). Thử cố ý đổi 1 trường snapshot → test phải đỏ (làm 1 lần rồi hoàn nguyên).

### 1.3 — `check.sh` chạy cả `day`
- `.agents/skills/pre-push-check/check.sh:76`: `for mode in gather quan` → `for mode in gather quan day`. Day chạy được với `--ticks 600` (không cần `--days`, mặc định 1; đã xác nhận tất định 2 lần giống hệt).
- Golden **tự động** được kiểm vì `check.sh:58` chạy `unittest discover` (đã gồm `test_golden.py`). Không cần thêm bước so golden riêng trong script.
- Kiểm chứng: `bash .agents/skills/pre-push-check/check.sh` in `[PASS] Bước 2: tất định mode=day`.

### 1.4 — `VERSION_V3` + `apply_v3` + `apply_ruleset`
- **`chonoi/rulesets.py`**:
  - Thêm `VERSION_V3 = "cho-noi-v3"` cạnh `VERSION` (`:9`).
  - Thêm `load_features_v3()` đọc `live-features-v3.json` (song song `load_features()` ở `:12-13`).
  - **Tách helper**: rút phần thân `apply_vision` từ `:23-50` thành `_apply_vision_config(result, features)`; `apply_vision` (`:16-51`) chỉ còn kiểm `features["ruleset_version"] == VERSION` (`:21-22`) rồi gọi helper. Hành vi `apply_vision` **không đổi** (golden v2 + `test_vision_campaign` + `test_legacy_ruleset` là lưới an toàn).
  - **`apply_v3(tuning, features)`**: kiểm `features["ruleset_version"] == VERSION_V3` (else `BadInput`), `result = copy.deepcopy(tuning)`, gọi `_apply_vision_config` (v3 giữ **đầy đủ** `vision` — bắt buộc theo US1.7 vì `runner.py:32,34` chỉ bật kho cá thể + độ tươi khi `tuning.get("vision")`), rồi:
    - `result["ruleset_version"] = VERSION_V3` — **đây là discriminator** cho gate snapshot (§4). `apply_vision` **không** đặt khóa này.
    - Chép khối dữ liệu mới vào `result`: `commitments`, `market`, `fish_behavior`, `strike`, `customer_types`, `quality_tiers`, `rep_rules` (deepcopy từ `features`).
    - Trộn `features["tuning_overrides"]` vào `result["gather"]`/`result["quan"]`.
    - Trộn `features["shop_extra"]` vào `result["shop"]["upgrades"]` (vd. `contract_book`) — cần để `_validate_day` nhận `day.upgrades.contract_book` (`chonoi/scenario.py:151-156`).
  - **`apply_ruleset(tuning, features)`**: dispatch theo `features["ruleset_version"]`: `VERSION`→`apply_vision`, `VERSION_V3`→`apply_v3`, còn lại → `BadInput`. Dùng chung cho headless và live để không phân nhánh logic ở hai nơi.
- Lưu ý: `validate_tuning` chỉ chạy trên contract thô (`chonoi/contract.py:26`, `:188-223`), không chạy lại sau apply → thêm khóa vào `tuning` hậu-apply là an toàn.
- Kiểm chứng: `test_legacy_ruleset_is_not_modified` (`tests/test_vision_campaign.py:157-161`) vẫn xanh; thêm unit test: `apply_vision` ném `BadInput` với features v3, `apply_v3` ném `BadInput` với features v2, `apply_v3` đặt `ruleset_version` + giữ `vision`.

### 1.5 — Dispatch v3 ở headless
- **`chonoi/headless.py`**:
  - `:21` import thêm `VERSION_V3, apply_v3, load_features_v3` (hoặc `apply_ruleset`).
  - `:48` `choices=("contract", VERSION, VERSION_V3)`.
  - `:77-78` thêm nhánh: `elif a.ruleset == VERSION_V3: tuning = apply_v3(tuning, load_features_v3())`.
- Kiểm chứng: `python3 -m chonoi.headless --mode {gather,quan,day} --seed 1 --ticks 600 --ruleset cho-noi-v3 --out <tmp>` exit 0 (đã xác nhận 3 mode chạy được với contract; v3 chỉ thêm dữ liệu nên cũng chạy).

### 1.6 — Khung `live-features-v3.json`
- **`chonoi/live-features-v3.json`** (mới): bản sao **đầy đủ** `chonoi/live-features.json` với:
  - `ruleset_version: "cho-noi-v3"`.
  - Giữ nguyên `vision` (kể cả `vision.fish` kiểu dash — US1.1), `fish_per_catch`, `counter`, `seat_upgrade`, `practice_stock`.
  - **Bỏ** `special_order` (spec ghi chú dữ liệu, `:166`).
  - Thêm các khối mới đúng spec `:116-162`: `commitments`, `fish_behavior`, `strike`, `market`, `customer_types`, `quality_tiers`, `rep_rules`, `tuning_overrides`, `shop_extra`.
- Bước 1 **chưa** có logic commitments/market — chỉ là khung dữ liệu để `apply_v3` chạy và các bước sau điền.
- Kiểm chứng: `python3 -c "from chonoi.rulesets import load_features_v3, apply_v3; from chonoi.contract import load_contract; apply_v3(load_contract()['tuning'], load_features_v3())"` không lỗi; `--ruleset cho-noi-v3` chạy 3 mode.

### 1.7 — Gate snapshot (chi tiết ở §4)
- `chonoi/sim/day.py:128-134`: sau `s.update(self.child.snapshot())`, nếu v3 thêm `board=[]`, `commitments=[]`, `market={"open": False, "ticks_left": 0}`.
- `chonoi/sim/quan.py:169-193`: nếu v3, mỗi khách thêm `customer_type=None` (**phải `dict(c)` trước khi thêm** — `sort_by_id` trả về chính tham chiếu dict, `chonoi/ids.py:16-17`).
- `chonoi/sim/gather.py:134-153`: bước 1 chưa thêm trường (market hiển thị ở tầng day; gather độc lập sẽ có ở bước 4).
- `tests/test_snapshot_gate.py` (mới): dựng `Session` với tuning v2 (`apply_vision`) và v3 (`apply_v3`), ép spawn 1 khách ở quan, so `snapshot()`; chạy `--mode day` v2/v3 so `board/commitments/market`. Khẳng định v2 **không** có, v3 **có**.
- Kiểm chứng: `test_golden.py` v2 vẫn PASS (chứng minh không phá byte).

### 1.8 — `ruleset_version` trong checkpoint
- **`chonoi/live.py`**:
  - `_save_checkpoint` (`:257-269`): thêm `"ruleset_version": self.features.get("ruleset_version", "contract")` vào `payload` (`:260-261`). Giữ `SAVE_VERSION = 1` (`chonoi/checkpoint.py:21`) — **không** bump hằng.
  - `resume_campaign` (`:271-289`): sau `save_store.read()`, so `payload.get("ruleset_version")` với `self.features.get("ruleset_version","contract")`; lệch → `ValueError("Hồ sơ thuộc ruleset khác …")` rõ ràng.
  - Reader `CheckpointStore.read` (`chonoi/checkpoint.py:120`) **giữ nguyên** (vẫn kiểm `save_version` + `rules_hash`); `rules_hash` (`live.py:89`) đã gồm `features` nên đã chặn lệch ruleset — `ruleset_version` là **lớp phòng thủ thứ hai** theo US1.6.
- `tests/test_checkpoint_v3.py` (mới): save v2 → mở bằng v3 → lỗi rõ; save/khôi phục cùng ruleset → trạng thái bằng nhau.
- Kiểm chứng: `python3 -m unittest discover -s tests -p test_vision_campaign.py -v` xanh (đúng yêu cầu spec `:221` khi đụng checkpoint).

### 1.9 — Dispatch v3 ở live (tối thiểu)
- **`chonoi/live.py`**:
  - `LiveGame.__init__` `:54-55`: thay `if (features or {}).get("vision"): tuning = apply_vision(...)` bằng `if (features or {}).get("vision"): tuning = apply_ruleset(tuning, features)` (dispatch theo `ruleset_version`).
  - `main` (`:700-712`): thêm `--ruleset` `choices=("v2","v3")` mặc định `v2` (giữ hành vi hiện tại); `v3` nạp `live-features-v3.json` thay `FEATURES_PATH` (`:733-734`).
- Bước 1 **chưa** thêm `POST /commitment` (đó là bước 2).
- Kiểm chứng: `python3 -m chonoi.live --mode day --ruleset cho-noi-v3 --port 0` in URL; `GET /state` có `ruleset_version: "cho-noi-v3"` (`live.py:201`).

---

## 3. Cơ chế golden cụ thể

**Mục đích**: đóng băng output `contract`/`v2` của baseline `f15bf94` thành fixture, để mọi thay đổi v3 về sau **không thể** làm lệch byte v2 mà không bị bắt.

**Vì sao sinh từ `f15bf94` chứ không từ `HEAD`**: sau khi thêm code v3, nếu sinh golden từ `HEAD` thì một bug làm đổi output v2 sẽ bị "chụp" luôn vào golden → test xanh giả. Golden phải là **hằng số lịch sử** neo ở commit trước v3. Generator vì thế luôn chạy code + data **trong cây `f15bf94`**, không dùng working tree hiện tại.

**Cách sinh** (reproducible, stdlib):
1. `git archive --format=tar f15bf94` → bytes.
2. `tarfile.open(fileobj=BytesIO(bytes)).extractall(tmpdir)`.
3. Đọc `headless_cmd` từ `tmpdir/game.contract.json`.
4. Với mỗi ca trong ma trận: `subprocess.run([*headless_cmd, "--mode", mode, "--seed","1","--ticks","600", *( ["--ruleset","cho-noi-v2"] if ruleset=="v2" else [] ), "--out", abs_out], cwd=tmpdir, check=True)`.
5. Ghi thẳng vào `tests/fixtures/golden/`; in manifest (byte + sha256).

**Ma trận** (cố định, khớp 1-1 giữa generator và test):
| ruleset | mode | seed | ticks | file |
|---|---|---|---|---|
| contract | gather/quan/day | 1 | 600 | `contract-<mode>-s1-t600.jsonl` |
| cho-noi-v2 | gather/quan/day | 1 | 600 | `v2-<mode>-s1-t600.jsonl` |

600 tick đủ bắt mọi thay đổi hình dạng snapshot (snapshot tick 0 đã chứa đủ trường) và khớp `TICKS` của `check.sh:36`. `day` ở 600 tick chỉ chạy pha gather (duration ~180 s) — chấp nhận được cho bước 1 vì logic quan/shop đã được phủ bởi golden `--mode quan`; ghi rõ giới hạn này trong docstring test.

**Test so byte** (`tests/test_golden.py`): chạy headless **từ working tree hiện tại** với đúng ma trận, so bytes với fixture (chuẩn hóa `\r\n`→`\n`). Lệch → fail + diff dòng đầu.

**Cập nhật golden**: về nguyên tắc **không cập nhật** sau khi có v3. Chỉ chạy lại generator khi cố ý re-baseline (đổi `--ref`, cần thay đổi spec). Generator tồn tại để fixture tái lập được và audit được, không phải để "làm xanh" test khi v2 đã lệch.

---

## 4. Cách gate snapshot mà không phá v2

**Quyết định**: gate **bên trong từng `sim.snapshot()`**, discriminator = `tuning.get("ruleset_version") == VERSION_V3`; **không** gate ở `runner.py:85`.

**Vì sao không gate ở `runner.py:85`**:
- `runner.py:85` là `s.update(sim.snapshot())` gộp vô điều kiện. Muốn gate ở đây, runner phải tự chèn trường — nhưng **`customer_type` là trường con của từng khách** nằm trong mảng `customers` do `QuanSim.snapshot()` sinh (`quan.py:169-193`); runner không thể chèn vào dict con một cách sạch.
- `DaySim.snapshot()` (`day.py:128-134`) lại **lồng** `self.child.snapshot()`; gate trong sim con sẽ tự động "thấm" lên snapshot day. Gate ở runner sẽ phải tự xử lý cả tầng lồng → hai cơ chế chồng nhau.
- Spec US1.4 (`spec.md:30`) chỉ đích danh `sim.snapshot()`.

**Vì sao discriminator là `tuning["ruleset_version"]`**:
- `apply_vision` (v2) **không** đặt khóa này; chỉ `apply_v3` đặt → v2 luôn `None` → gate tắt. Đây là tín hiệu tường minh, không dựa vào "có `commitments` hay không" (gián tiếp, dễ vỡ).
- `DaySim` giữ nguyên `self.tuning` (`day.py:83`) và dựng sim con bằng `t = dict(self.tuning)` (`day.py:180`, `:239`) → `ruleset_version` **tự động** có trong `tuning` của sim con. Vì vậy **không cần đổi chữ ký constructor** của `GatherSim`/`QuanSim`; chúng chỉ cần đọc `tuning.get("ruleset_version")` trong `__init__` (lưu `self.ruleset_version`).

**Điểm chèn cụ thể**:
- `DaySim.snapshot()` (`day.py:128-134`): sau `s.update(self.child.snapshot())`, nếu v3 `s.update({"board": [], "commitments": [], "market": {"open": False, "ticks_left": 0}})`. Đặt ở tầng day vì đây là trạng thái xuyên pha (sáng→tối→shop) mà `DaySim` nắm.
- `QuanSim.snapshot()` (`quan.py:169-193`): nếu v3, khi duyệt khách phải `c = dict(c)` rồi `c["customer_type"] = None` (**bắt buộc copy** vì `sort_by_id` trả về chính tham chiếu dict — `ids.py:16-17`; sửa trực tiếp sẽ làm hỏng state và checkpoint).
- `GatherSim.snapshot()` (`gather.py:134-153`): bước 1 không thêm; `self.ruleset_version` vẫn lưu để bước 3/4 dùng.

**Vì sao v2 vẫn byte-identical**: với v2, điều kiện gate = False → code chạy y như cũ, **không thêm khóa** nào. Khi v3, chỉ **append khóa ở cuối dict** (không đổi thứ tự khóa cũ), nên cả hai trường hợp v2 đều giữ nguyên thứ tự + giá trị. `test_golden.py` là bằng chứng thực nghiệm.

---

## 5. Rủi ro và cách né

| Mã | Rủi ro | Cách né |
|---|---|---|
| **R1** | `core.autocrlf=true`: fixture LF bị checkout thành CRLF → so byte sai dù logic đúng | `.gitattributes` `tests/fixtures/golden/*.jsonl text eol=lf` **và** test chuẩn hóa `\r\n`→`\n` trước khi so. (`JsonlWriter` đã ghi LF thuần — `jsonl.py:23`, đã xác nhận 0 CR.) |
| **R2** | Fixture golden bị `.gitignore` nuốt (`*.jsonl`, `!tests/fixtures/*.jsonl` chỉ mở con trực tiếp) | Thêm `!tests/fixtures/golden/*.jsonl`; kiểm bằng `git check-ignore`. |
| **R3** | Sửa `apply_vision` khi tách helper làm lệch hành vi v2 | Golden v2 + `test_legacy_ruleset` + `test_vision_campaign` chạy ngay sau 1.4; chỉ rút thân hàm, không đổi logic/validate. |
| **R4** | Gate chèn khóa làm đổi **thứ tự** khóa snapshot v2 | Chỉ append cuối dict; điều kiện False ở v2 → không chạm. Golden bắt nếu sai. |
| **R5** | `QuanSim.snapshot` thêm `customer_type` sửa thẳng dict state (do `sort_by_id` trả tham chiếu) | `c = dict(c)` trước khi thêm; kiểm `test_snapshot_gate` + `test_checkpoint_v3` (state không đổi sau snapshot). |
| **R6** | `apply_v3` vô tình tiêu thụ `Streams` hoặc phụ thuộc đồng hồ | `apply_v3` là **hàm thuần dữ liệu**, không đụng `Streams`/`time`. Bước 1 không thêm luồng RNG nào. |
| **R7** | Golden sinh từ `HEAD` sau khi có v3 → đóng băng bug | Generator luôn `git archive <ref=f15bf94>`; tài liệu hóa "không regenerate từ HEAD". |
| **R8** | Lệch ma trận giữa generator và test (thêm/bớt ca) | Khai `CASES` ở một nơi logic chung, hoặc test assert số file == len(CASES); lệch → fail. |
| **R9** | `live-features-v3.json` thiếu khóa mà `apply_vision`/`apply_v3` validate (vision.fish dash, counter, fish_per_catch) | Bản sao **đầy đủ** v2 + khối mới; `apply_v3` gọi chung `_apply_vision_config` nên validate giống hệt v2. |
| **R10** | Checkpoint: thêm `ruleset_version` phá `pack/unpack` hoặc `test_vision_campaign` | `ruleset_version` là chuỗi thuần → `pack` xử lý được; kiểm `test_vision_campaign` xanh; check lệch chỉ khi cả hai có mặt và khác. |
| **R11** | Thứ tự luồng `Streams` (rủi ro cho các bước sau, ghi trước) | Bước 1 không thêm luồng; từ bước 3 mọi luồng mới đặt **tên riêng** (`customer_type`, …) và không chen vào thứ tự luồng cũ (spec nguyên tắc 3, `:17`). |

---

## 6. Cách kiểm chứng cuối bước 1

Lệnh (chạy từ gốc repo):
1. `python3 tools/gen_golden.py` → sinh 6 fixture; `git status --short` thấy chúng được track.
2. `python3 -m unittest tests.test_golden -v` → PASS (contract + v2 × gather/quan/day khớp golden `f15bf94`).
3. `python3 -m unittest tests.test_snapshot_gate -v` → PASS (v2 không có trường mới, v3 có).
4. `python3 -m unittest tests.test_checkpoint_v3 -v` → PASS (lệch ruleset → lỗi rõ).
5. `PYTHONPATH=tests:. python3 -m unittest discover -s tests -v` → toàn bộ xanh (gồm `test_vision_campaign.py`).
6. `python3 -m chonoi.headless --mode {gather,quan,day} --seed 1 --ticks 600 --ruleset cho-noi-v3 --out <tmp>.jsonl` → exit 0 cả 3.
7. `python3 -m chonoi.headless --mode {gather,quan,day} --seed 1 --ticks 600 --out <tmp>.jsonl` → exit 0; so với golden → **giống hệt**.
8. `bash .agents/skills/pre-push-check/check.sh` → `KẾT QUẢ: PASS`, có `[PASS] Bước 2: tất định mode=day`.

Kết quả mong đợi: contract/v2 byte-identical ở cả 3 mode; `--ruleset cho-noi-v3` chạy được; save cũ vẫn đọc được; save lệch ruleset báo lỗi rõ.

---

## 7. Ước lượng thời gian

| Bước | Giờ |
|---|---|
| 1.1 generator + fixture | 2.0 |
| 1.2 test golden | 1.0 |
| 1.3 check.sh day | 0.5 |
| 1.4 rulesets (VERSION_V3/apply_v3/apply_ruleset) | 3.0 |
| 1.5 headless dispatch | 0.5 |
| 1.6 live-features-v3.json | 1.5 |
| 1.7 gate snapshot + test | 2.0 |
| 1.8 checkpoint ruleset_version | 1.5 |
| 1.9 live dispatch tối thiểu | 1.0 |
| **Tổng** | **≈13 h (1.5–2 ngày)** |

Đệm rủi ro R1/R3/R5 (~2 h) đã nằm trong các mục trên. Nếu buộc cắt, ưu tiên 1.1→1.5→1.6→1.7 (lõi "đạt khi"); 1.8/1.9 có thể dời sang đầu bước 2 mà không vi phạm tiêu chí đạt của bước 1 (nhưng nên làm luôn vì rẻ và chặn lỗi save).

---

## Phụ lục — Nơi cần đọc lại khi code

- `chonoi/rulesets.py:9,16-51` — nơi thêm `VERSION_V3`, `apply_v3`, `apply_ruleset`.
- `chonoi/runner.py:29-35,79-86` — `build_sim` + `snapshot` (đọc để hiểu gate **không** đặt ở đây).
- `chonoi/headless.py:21,48,77-78` — dispatch v3.
- `chonoi/sim/day.py:83,113-118,128-134,180,239,255-284` — tuning, money/earned, snapshot, bàn giao.
- `chonoi/sim/quan.py:31-36,169-193` — snapshot khách.
- `chonoi/sim/gather.py:105-107,134-153` — money=0, snapshot.
- `chonoi/checkpoint.py:19-21,120,134-137` — SAVE_VERSION, kiểm đọc, ghi body.
- `chonoi/live.py:52-55,89,201,257-269,271-289,700-712,725-744` — dispatch, save/resume, CLI.
- `chonoi/ids.py:16-17` — `sort_by_id` trả tham chiếu (lý do phải copy).
- `chonoi/jsonl.py:21-26` — writer ghi LF.
- `.gitignore:3-4`, `.agents/skills/pre-push-check/check.sh:58,76`, `tests/helpers.py:23-32`, `tests/test_freshness_frame.py:199-206`.
