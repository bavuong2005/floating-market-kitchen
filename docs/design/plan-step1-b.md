# Plan kỹ thuật — Bước 1 của `specs/005-gameplay-v3/spec.md`

**Người viết**: Planner B · **Ngày**: 2026-12-28 · **Nhánh**: `feat/gameplay-v3` (nền `3899f18` = `main`, baseline `f15bf94`)
**Phạm vi**: dòng 1 của bảng "Thứ tự triển khai" (spec:227) — *"Baseline + golden `f15bf94` + gate snapshot + `apply_v3` rỗng — S (1–2 ngày) — Đạt khi: contract/v2 giống hệt golden; `--ruleset cho-noi-v3` chạy được"*.
**KHÔNG làm ở bước này**: logic `commitments`/`market`/`fish_behavior`/`customer_types` (bước 2–6), UI (bước 7), `live.py --ruleset` (xem §7, câu hỏi mở).

---

## 0. Điều đã kiểm chứng trước khi lên plan

| Khẳng định | Bằng chứng (đã mở đọc) |
|---|---|
| `chonoi/` và `game.contract.json` **giống hệt** giữa `f15bf94` và `HEAD`; chỉ `check.sh` khác (1 khối `encoding="utf-8"`) | `git diff --stat f15bf94 HEAD -- chonoi/ game.contract.json` → rỗng; `git diff f15bf94 HEAD -- .agents/skills/pre-push-check/check.sh` |
| Repo **chưa có** cơ chế golden | `tests/fixtures/` chỉ có 7 fixture contract/scenario/inventory; không có thư mục `golden/` |
| `apply_vision` từ chối v3 | `chonoi/rulesets.py:21-22` (`if features.get("ruleset_version") != VERSION: raise`) |
| `load_features()` không có tham số, đọc `live-features.json` | `chonoi/rulesets.py:12-13`; người gọi không tham số: `chonoi/launcher.py:17`, `tests/test_high_tide.py:13`, `tests/test_vision_campaign.py:21` |
| Runner gộp `sim.snapshot()` **vô điều kiện** | `chonoi/runner.py:85` |
| `--ruleset` chỉ tồn tại ở headless | `chonoi/headless.py:48`; `chonoi/live.py:702-711` **không** có `--ruleset` |
| `SAVE_VERSION = 1`; `CheckpointStore` chỉ nhận `(path, rules_hash)` | `chonoi/checkpoint.py:21`, `:104-106`; nơi dựng duy nhất: `chonoi/live.py:89` |
| `gather.hold` dạng đếm (chuỗi kind) hợp lệ ở contract 1.1 | `chonoi/scenario.py:212-216`; `game.contract.json` có `contract_version: 1.1` |
| `quan --inventory` nhận file `{"items": {kind: n}}` | `chonoi/headless.py:86`; mẫu ở `tests/test_freshness_frame.py:192` |
| Một Ngày trọn vẹn = 10 800 (gather) + 10 800 (quan) + 600 (shop) = **22 200 tick**; chạy 30 000 tick mất ~1,8 s, ra ~2,9–3,5 MB | chạy thật `python3 -m chonoi.headless --mode day --seed 1 --days 1 --ticks 30000` |
| `quan --ticks 600` **không** có kho → chỉ có `no_dish`, 0 khách; có `--inventory` → 1 `customer_arrived` | chạy thật (xem §3.2) |

**Hệ quả thiết kế**: vì `chonoi/` hiện giống hệt `f15bf94`, golden sinh *hôm nay* và golden sinh *từ `f15bf94`* phải trùng nhau — nhưng plan vẫn sinh **từ `f15bf94` bằng `git archive`** (§3.1) để baseline là bằng chứng, không phải giả định.

---

## 1. Thứ tự các bước nhỏ

Nguyên tắc thứ tự: **golden có trước, mọi thay đổi code có sau**. Golden là lưới an toàn cho chính bước refactor `apply_vision` ở B1.4 — nếu làm ngược, refactor hỏng v2 sẽ không có gì bắt.

| Bước | Việc | Kiểm chứng được | Ước lượng |
|---|---|---|---|
| **B1.1** | `tools/gen_golden.py` + sinh 6 fixture golden từ `f15bf94` + `manifest.json` | Chạy generator 2 lần → 6 file trùng sha256 | 2–3 h |
| **B1.2** | `tests/test_golden_baseline.py` so byte 6 ca + 2 fixture scenario/inventory | Test PASS trên code chưa sửa; cố ý sửa 1 byte trong fixture → test FAIL | 1–2 h |
| **B1.3** | Mở rộng `check.sh` chạy cả `day` | `bash .agents/skills/pre-push-check/check.sh` in dòng `day: giống hệt nhau` | 15 ph |
| **B1.4** | `rulesets.py`: `VERSION_V3`, `load_features(version)`, tách `_apply_vision_checked`, `apply_v3`, `is_v3` | Golden test **vẫn PASS** sau refactor (v2 byte-identical) | 2–3 h |
| **B1.5** | `chonoi/live-features-v3.json` khung dữ liệu | `apply_v3` nạp được, không `BadInput` | 1–2 h |
| **B1.6** | `headless.py`: `--ruleset cho-noi-v3` + dispatch | 3 mode × v3 exit 0; contract/v2 vẫn khớp golden | 30 ph |
| **B1.7** | Gate snapshot: marker `tuning["ruleset_version"]`, `self.ruleset_version` trong 3 sim, hook `_snapshot_v3()` | `test_snapshot_gate` (stub) PASS; golden vẫn PASS | 1–2 h |
| **B1.8** | `checkpoint.py` + `live.py:89`: `ruleset_version` trong payload | `test_vision_campaign.py` PASS; save v3 đọc bằng v2 → lỗi rõ | 1 h |
| **B1.9** | Chạy toàn bộ kiểm chứng cuối bước | §6 | 1 h |

Tổng: **9–15 h** ≈ 1,5–2 ngày công → khớp "S (1–2 ngày)" ở spec:227.

---

## 2. Chi tiết từng bước

### B1.1 — Sinh golden từ `f15bf94`

**Tệp mới**: `tools/gen_golden.py` (thư viện chuẩn: `argparse`, `hashlib`, `json`, `pathlib`, `shutil`, `subprocess`, `tempfile`, `zipfile`).
**Tệp sinh ra**: `tests/fixtures/golden/{contract,v2}/{gather,quan,day}.jsonl` + `tests/fixtures/golden/manifest.json` + `tests/fixtures/golden/day-stock.json` + `tests/fixtures/golden/quan-stock.json`.

Cơ chế (chi tiết ở §3.1). Không sửa file code nào ở bước này.

### B1.2 — Test so byte

**Tệp mới**: `tests/test_golden_baseline.py`.
Dùng `tests/helpers.py:23-32` (`headless_cmd()`, `Workdir`, `ROOT`) nhưng **tự gọi `subprocess.run`** thay vì `helpers.run_headless` để truyền `env` đã xoá `CHONOI_CONTRACT` (lý do ở §5, R6). 6 `subTest`, mỗi ca: chạy headless với `cwd=ROOT`, `--out` trong `Workdir`, đọc golden bằng `open(..., "rb").read()` rồi `assertEqual` trên `bytes`; khi lệch, in **số dòng đầu tiên khác nhau** + 200 ký tự đầu của dòng đó (dùng `bytes.splitlines()`), để người sửa biết lệch ở đâu thay vì chỉ thấy "khác".
Thêm 1 test đọc `manifest.json`, khẳng định `commit == "f15bf94"` và sha256 của từng fixture khớp file trên đĩa (chống sửa tay fixture).

### B1.3 — `check.sh` chạy cả `day`

`.agents/skills/pre-push-check/check.sh:76`: `for mode in gather quan; do` → `for mode in gather quan day; do`.
Không đổi gì khác: `TICKS=600` (dòng 36) chạy được cho `day` (exit 0, ~0,1 s). Bước 3 (đầu vào sai, dòng 96-107) giữ nguyên `gather`.
Ghi chú: khối vàng "so byte với golden" **không** đặt ở đây mà ở Bước 1 của script (dòng 58 chạy `unittest discover`) — tránh nhân đôi nguồn sự thật.

### B1.4 — `chonoi/rulesets.py`

1. Thêm hằng: `VERSION_V3 = "cho-noi-v3"` ngay dưới `VERSION` (`rulesets.py:9`).
2. `load_features()` (`:12-13`) → `load_features(version=VERSION)`:
   ```python
   FEATURES_FILES = {VERSION: "live-features.json", VERSION_V3: "live-features-v3.json"}
   def load_features(version=VERSION):
       return json.loads(Path(__file__).with_name(FEATURES_FILES[version]).read_text(encoding="utf-8"))
   ```
   Giữ **nguyên** chữ ký không tham số cho `launcher.py:17`, `tests/test_high_tide.py:13`, `tests/test_vision_campaign.py:21`.
3. Tách thân `apply_vision` thành `_apply_vision_checked(tuning, features, expected_version)` — **chép nguyên văn** dòng 17-50, chỉ thay `:21-22` thành `if features.get("ruleset_version") != expected_version: raise BadInput("ruleset_version không được hỗ trợ.")`. `apply_vision(tuning, features)` còn 2 dòng: `return _apply_vision_checked(tuning, features, VERSION)`. Không đổi thứ tự câu lệnh, không đổi thông điệp lỗi.
4. `apply_v3(tuning, features)`:
   - `result = _apply_vision_checked(tuning, features, VERSION_V3)` → tự động giữ `result["vision"]` (`:46-47`), `vision_fish` (`:49`), `fish_yield` (`:50`), `shop.upgrades` từ `vision.upgrades` (`:48`). Đây chính là US1.7 (v3 **phải** giữ khóa `vision` để `runner.py:32,34` bật kho cá thể + độ tươi).
   - `tuning_overrides`: với mỗi `mode` trong `features.get("tuning_overrides", {})`, `result[mode].update(copy.deepcopy(block))` (spec:190).
   - `shop_extra`: `result["shop"]["upgrades"].update(copy.deepcopy(features["shop_extra"]))` (spec:169). `ShopSim.catalog()` (`chonoi/sim/shop.py:45-60`) duyệt theo `sorted(self.t["upgrades"])` nên id lạ `contract_book` an toàn; `_apply_active_upgrades` (`chonoi/sim/gather.py:117-126`) sẽ chép `max_commitments` vào tuning gather khi mua — vô hại ở bước 1 (không ai đọc), bước 6 đọc `day.upgrades["contract_book"]` (spec:169).
   - Kiểm kiểu tối thiểu cho khối mới (`commitments`, `fish_behavior`, `strike`, `market`, `rep_rules`, `tuning_overrides`, `shop_extra` phải là `dict`; `customer_types`, `quality_tiers` phải là `list`) → `BadInput`. **Chỉ kiểm kiểu**, không kiểm dải số (số còn tinh chỉnh, spec:8).
   - Cuối cùng: `result["ruleset_version"] = VERSION_V3` (marker cho B1.7).
5. Thêm `def is_v3(tuning) -> bool: return tuning.get("ruleset_version") == VERSION_V3`.

**Tệp test mới**: `tests/test_rulesets_v3.py` — (a) `apply_vision` cho tuning **giống hệt** trước/sau refactor trên `live-features.json` thật (so `==` dict), (b) `apply_v3(tuning, load_features(VERSION))` → `BadInput`, (c) `apply_v3` giữ `tuning["vision"]` và có `tuning["ruleset_version"] == VERSION_V3`, (d) `tuning_overrides`/`shop_extra` đã vào `result["gather"]`/`result["quan"]`/`result["shop"]["upgrades"]`.

**Ràng buộc**: `apply_vision` không được đổi hành vi một byte nào — đây là chỗ dễ vỡ nhất, golden B1.2 là lưới.

### B1.5 — `chonoi/live-features-v3.json`

Bản sao **đầy đủ** `chonoi/live-features.json` (giữ `vision` kể cả `vision.fish` kiểu dash — `rulesets.py:26-30` validate các khóa `notice_radius|warning_ticks|dash_ticks|rest_ticks|calm_speed|dash_speed`), sửa 2 chỗ:
- `"ruleset_version": "cho-noi-v3"`;
- bỏ khối `special_order` (spec:166);
- thêm nguyên văn các khối ở spec:116-162: `commitments`, `fish_behavior`, `strike`, `market`, `customer_types`, `quality_tiers`, `rep_rules`, `tuning_overrides`, `shop_extra`.

**Bắt buộc giữ** `fish_per_catch` và `counter` (dù không nằm trong `vision`): `_apply_vision_checked` đọc `features["fish_per_catch"]` (`rulesets.py:50`) và `features.get("counter")` (`:47`) — thiếu `fish_per_catch` là `KeyError`, không phải `BadInput`.

Ở bước 1 các khối mới là **dữ liệu trơ**: không dòng code nào đọc chúng, nên "rỗng về logic" đúng như brief.

### B1.6 — `chonoi/headless.py`

- `:21` import thêm `VERSION_V3, apply_v3` (và `load_features` đã có).
- `:48` → `p.add_argument("--ruleset", choices=("contract", VERSION, VERSION_V3), default="contract")`.
- `:77-78` → dispatch:
  ```python
  if a.ruleset == VERSION:
      tuning = apply_vision(tuning, load_features(VERSION))
  elif a.ruleset == VERSION_V3:
      tuning = apply_v3(tuning, load_features(VERSION_V3))
  ```
- `:84` `load_scenario(a.scenario, a.mode, tuning)` không đổi — scenario hợp lệ với v2 cũng hợp lệ với v3 vì v3 chỉ *thêm* khóa vào tuning.

### B1.7 — Gate snapshot (chi tiết ở §4)

- `chonoi/sim/gather.py`: thêm `ruleset_version = None` (thuộc tính lớp) + trong `__init__` cạnh `:51-52`: `self.ruleset_version = tuning.get("ruleset_version")`; trong `snapshot()` (`:134-153`): sau khi dựng dict `s`, `if self.ruleset_version == VERSION_V3: s.update(self._snapshot_v3())`, `return s`; thêm `def _snapshot_v3(self): return {}` (chỗ điền ở bước 2/3).
- `chonoi/sim/quan.py`: y hệt, cạnh `:33-36` (`self.t`, `self.vision`), hook trong `snapshot()` (`:169-193`) — nơi này sẽ chèn `customer_type` **bên trong** `customers[]` (bước 5).
- `chonoi/sim/day.py`: y hệt, cạnh `:83`; hook trong `snapshot()` (`:128-134`) — nơi này sẽ chèn `board`/`commitments`/`market` (bước 2/4). Marker tự lan xuống sim con vì `_gather_tuning()` (`day.py:180`) và `_build_quan()` (`day.py:239`) đều `dict(self.tuning)`.
- Import `VERSION_V3` từ `..rulesets` trong 3 file sim. Kiểm vòng import: `rulesets.py` chỉ import `copy/json/math/pathlib/.errors` (`:3-7`) → **không** có vòng.
- **Bước 1 chưa thêm trường nào**; thêm test `test_snapshot_gate` trong file mới `tests/test_snapshot_gate.py` theo mô tả §4.3.

### B1.8 — Checkpoint

- `chonoi/checkpoint.py`:
  - `CheckpointStore.__init__(self, path, rules_hash, ruleset_version=None)` (`:104-106`).
  - `write()` (`:136-137`): thêm `"ruleset_version": self.ruleset_version` vào `body` — nằm **trong** `body` nên được checksum (`fingerprint(body)`, `:138`) bảo vệ.
  - `read()` (`:120-121`): sau dòng kiểm `save_version`/`rules_hash`, thêm:
    ```python
    saved_ruleset = body.get("ruleset_version")
    if saved_ruleset is not None and saved_ruleset != self.ruleset_version:
        raise ValueError("Hồ sơ thuộc ruleset khác (" + str(saved_ruleset) + "). Giữ lại tệp để khôi phục bằng phiên bản cũ.")
    ```
    **Vì sao `is not None`**: hồ sơ v2 do code hiện tại ghi ra **không có** khóa này; kiểm cứng sẽ làm người chơi mất chiến dịch đang dở. `rules_hash` (`live.py:89`) vẫn là lớp chặn chính (hash gồm cả `features`), nên đây đúng nghĩa "lớp phòng thủ thứ hai" (spec:32) chứ không phải lớp duy nhất.
  - Giữ `SAVE_VERSION = 1` (`:21`) cho cả hai ruleset — **không** bump (spec:178).
- `chonoi/live.py:89`: truyền thêm `self.features.get("ruleset_version", "contract")` làm đối số thứ ba. Đây là **thay đổi duy nhất** ở `live.py` trong bước 1 (1 dòng).
- `tests/test_vision_campaign.py:60` gọi `CheckpointStore(path, "different-rules")` → tham số mới có mặc định `None`, vẫn `raise ValueError` như test mong đợi.
- Test mới `test_checkpoint_ruleset_mismatch`: ghi hồ sơ với `ruleset_version="cho-noi-v3"`, đọc bằng store `ruleset_version="cho-noi-v2"` → `ValueError` chứa `"ruleset"`.

### B1.9 — Kiểm chứng cuối bước 1

Xem §6.

---

## 3. Cơ chế golden cụ thể

### 3.1 Sinh fixture từ `f15bf94`

`tools/gen_golden.py` làm 6 việc, không dựa vào trạng thái working tree:

1. `git archive --format=zip -o <tmp>/baseline.zip f15bf94` (subprocess, `cwd=ROOT`).
2. `zipfile.ZipFile(...).extractall(<tmp>/baseline)` — có `game.contract.json`, `chonoi/`, `tests/` đúng như baseline, **không** kéo `.git`, không tạo worktree (tránh rác `.git/worktrees`; repo này đang là worktree của repo khác nên càng phải tránh).
3. Chạy từng ca bằng `sys.executable -m chonoi.headless ...` với `cwd=<tmp>/baseline`, `env` = `os.environ` **đã xoá `CHONOI_CONTRACT`** (nếu không, test dùng contract khác sẽ sinh golden sai — xem `chonoi/headless.py:75`).
4. Chép output sang `tests/fixtures/golden/<ruleset>/<mode>.jsonl` bằng **chế độ nhị phân** (`shutil.copyfile`) để không đổi newline/BOM trên Windows.
5. Ghi `manifest.json`: `{"commit": "f15bf94", "generated_at": ..., "cases": [{"file", "mode", "ruleset", "args", "sha256", "bytes"}]}` — **không** ghi đường dẫn tạm (không tất định).
6. `shutil.rmtree(<tmp>)` trong `finally`.

Cờ CLI: `--commit f15bf94` (mặc định), `--out tests/fixtures/golden` (mặc định), `--only <mode>` để sinh lại lẻ. Không có cờ nào khác — tránh 2 nguồn sự thật.

**Chạy lại khi cần cập nhật golden**: chỉ khi baseline đổi (tức là khi *cố ý* chọn commit nền mới). Quy trình: `python3 tools/gen_golden.py --commit <hash-mới>` → xem `git diff --stat tests/fixtures/golden/` → commit riêng, message nêu rõ baseline mới. **Không bao giờ** sinh lại golden để "làm test xanh" (AGENTS.md: "Sửa luật, không sửa test cho xanh" — `check.sh:116`).

### 3.2 Sáu ca golden

Tất cả dùng `--seed 1 --snapshot-every 10` (ghim tường minh, không phụ thuộc giá trị mặc định `headless.py:52`).

| File | Mode | Ruleset | Tham số thêm | Vì sao |
|---|---|---|---|---|
| `contract/gather.jsonl` | gather | contract | — (600 tick) | Đúng lệnh chuẩn AGENTS.md; có `fish_spawned`, snapshot `fish[]`, `nodes[]`, `monsters[]` |
| `contract/quan.jsonl` | quan | contract | `--inventory quan-stock.json` (600 tick) | Không kho thì chỉ có `no_dish`, 0 khách (đã đo); có kho → 1 `customer_arrived`, snapshot có `stock`/`customers` |
| `contract/day.jsonl` | day | contract | `--days 1 --ticks 30000 --scenario day-stock.json` | Một Ngày trọn (22 200 tick): `day_start`→`day_plan`→`gather_end`→`quan_end`→`shop_end`; đo được 7 `customer_arrived` (contract) / 1 (v2, có `spoiled`) |
| `v2/gather.jsonl` | gather | cho-noi-v2 | — | Nhánh `vision` (kho cá thể, `vision_fish`) |
| `v2/quan.jsonl` | quan | cho-noi-v2 | `--inventory quan-stock.json` | Nhánh `vision` ca tối |
| `v2/day.jsonl` | day | cho-noi-v2 | `--days 1 --ticks 30000 --scenario day-stock.json` | Nhánh `vision` xuyên Ngày + `freshness` (`spoiled`) |

Fixture phụ (đều là JSON nhỏ, chép vào `tests/fixtures/golden/`):
- `day-stock.json` = `{"gather": {"hold": ["ca_loc","ca_loc","bong_sung","bong_dien_dien"], "random_fish": false}}` — `hold` dạng **chuỗi kind** vì contract 1.1 (`scenario.py:212-216`).
- `quan-stock.json` = `{"items": {"ca_loc": 2, "bong_sung": 2, "bong_dien_dien": 2}}` — định dạng `read_inventory` v1.1 (`headless.py:86`, mẫu `tests/test_freshness_frame.py:192`).

Tổng dung lượng đo thật: **≈ 6,0 MB** (hai file `day` chiếm ~5,7 MB), thời gian chạy cả 6 ca ≈ 4–5 s. Đây là chi phí đã biết; lưu **plain JSONL** (không gzip) để `cmp`/`diff` được bằng tay và để test chỉ cần so `bytes` — đổi sang gzip là một quyết định riêng, không nằm trong bước 1.

### 3.3 Test so byte

`tests/test_golden_baseline.py`:
```python
CASES = [("contract", "gather", [...]), ("contract", "quan", [...]), ("contract", "day", [...]),
         ("v2", "gather", [...]), ("v2", "quan", [...]), ("v2", "day", [...])]
```
Mỗi ca: `subprocess.run([*headless_cmd(), *args, "--out", out], cwd=ROOT, env=env_without_CHONOI_CONTRACT)` → `assertEqual(returncode, 0)` → `assertEqual(open(out,"rb").read(), open(golden,"rb").read())`. Lệch → `assertEqual` trên `splitlines()` để pytest/unittest chỉ ra dòng đầu tiên khác.

---

## 4. Gate snapshot mà không phá v2

### 4.1 Chọn chỗ: trong `sim.snapshot()`, không phải `runner.py`

Spec US1.4 (spec:30) buộc gate tại `sim.snapshot()`. Tôi **đồng ý** và lý do kỹ thuật đứng sau nó mạnh hơn lý do spec nêu:

- `customer_type` là trường **lồng trong** `customers[]` (`chonoi/sim/quan.py:192`). `runner.Session.snapshot()` (`runner.py:79-86`) chỉ `s.update(sim.snapshot())` ở mức **khóa cấp 1** — nó không với tới phần tử bên trong mảng. Nếu gate ở runner, bước 5 buộc phải viết lại cơ chế.
- `DaySim.snapshot()` (`day.py:128-134`) cũng gộp snapshot sim con; `board`/`commitments`/`market` thuộc `DayState` (spec:196) nên điểm chèn tự nhiên là `DaySim`.
- Gate ở sim nghĩa là `runner.py` **không bị sửa một dòng nào** → nhánh v2 đi qua `s.update(sim.snapshot())` y như hôm nay, byte-identical **theo cấu trúc**, không phải theo niềm tin.

### 4.2 Cơ chế chèn có điều kiện

- Marker: `apply_v3` đặt `tuning["ruleset_version"] = "cho-noi-v3"` (B1.4). v2/contract **không** có khóa này (`apply_vision` giữ nguyên `:16-51`) → `tuning` v2 không đổi hình dạng.
- Mỗi sim đọc marker **một lần** trong `__init__`: `self.ruleset_version = tuning.get("ruleset_version")` rồi so với `VERSION_V3`. Không thêm tham số constructor → **không** đụng `runner.build_sim` (`runner.py:29-35`), `_kwargs_for` (`day.py:61-63`), `_build_gather` (`:216-230`), `_build_quan` (`:232-253`), và mọi test dựng sim trực tiếp.
- Lan xuống sim con miễn phí: `_gather_tuning()` (`day.py:180`) và `_build_quan()` (`:239`) đều `dict(self.tuning)` nên marker đi theo.
- Mẫu code trong mỗi `snapshot()`:
  ```python
  s = { ...nguyên văn dict cũ... }
  if self.ruleset_version == VERSION_V3:
      s.update(self._snapshot_v3())   # bước 1: return {}
  return s
  ```
  Base dict **không bị chạm**; hook `_snapshot_v3()` là chỗ duy nhất các bước sau thêm trường. `DaySim._snapshot_v3()` sau này gọi `self.child._snapshot_v3()` nếu cần gộp.

### 4.3 Test `test_snapshot_gate` ở bước 1

Vì bước 1 chưa có trường v3 nào, test phải kiểm **cơ chế**, không chỉ kiểm "vắng mặt":
1. Dựng `Session("quan", tuning_v2, {}, 1)` và `Session("quan", tuning_v3, {}, 1)`; `assertNotIn` `board|commitments|market` ở snapshot v2; `assertNotIn("customer_type", customers[i])` nếu có khách.
2. Gắn stub: `sim._snapshot_v3 = lambda: {"board": []}` (instance attribute) → snapshot **v3** có `board`, snapshot **v2** vẫn không. Đây là bằng chứng cơ chế hoạt động.
3. Lặp lại cho `gather` và `day` (với `day`, stub trên `DaySim`).

---

## 5. Rủi ro và cách né

| # | Rủi ro | Vì sao nguy | Cách né |
|---|---|---|---|
| **R1** | Refactor `apply_vision` → `_apply_vision_checked` đổi hành vi v2 | Đây là đường duy nhất v2 đi qua; một typo là vỡ 5 acceptance criterion | Golden sinh **trước** (B1.1–B1.2), chép thân hàm **nguyên văn**, chạy golden test sau **mỗi** lần sửa `rulesets.py`; không đổi thứ tự câu lệnh/thông điệp lỗi |
| **R2** | Golden sinh từ code hiện tại thay vì `f15bf94` | Baseline giả: test xanh nhưng không chứng minh gì | Generator `git archive f15bf94` (§3.1) + `manifest.json` ghi commit + sha256; test assert `commit == "f15bf94"` |
| **R3** | Golden quá ngắn → không phủ đường ca tối | `quan --ticks 600` không kho → 0 khách (đã đo); drift trong `quan.py` sẽ lọt | Ca `day` chạy **trọn Ngày** (22 200 tick) + `day-stock.json`; ca `quan` có `--inventory` |
| **R4** | Thêm thuộc tính vào sim/Session làm hồ sơ cũ không đọc được | `unpack` chỉ `obj.__dict__.update(...)` (`checkpoint.py:80`) → thiếu khóa là `AttributeError` khi dùng | Khai báo **thuộc tính lớp** `ruleset_version = None` trên `GatherSim`/`QuanSim`/`DaySim`; đọc bằng `getattr`/thuộc tính lớp |
| **R5** | Sai thứ tự luồng `Streams` | Đổi thứ tự `get()` làm v2 lệch chuỗi → vỡ byte | Bước 1 **không thêm RNG nào**. Quy ước cho bước sau: luồng mới có tên riêng (`rng.py:15-19`), và **không** gọi `Streams.get()` trong nhánh v2 |
| **R6** | Test golden chạy với contract khác | `CHONOI_CONTRACT` (`headless.py:75`) hoặc `--scenario` lẫn vào → so sai | Test tự dựng `env` đã xoá `CHONOI_CONTRACT`; không dùng `helpers.run_headless` (nó kế thừa env, `helpers.py:29-32`) |
| **R7** | Windows: newline/BOM làm lệch byte | `open(..., "w")` mặc định `\r\n` và code page | Mọi I/O nhị phân; generator `shutil.copyfile`; test đọc `"rb"` |
| **R8** | Marker `tuning["ruleset_version"]` rò vào chỗ serialize tuning | Nếu có, chỉ ảnh hưởng v3 (v2 không có khóa) nhưng vẫn là mùi | Đã soát: `contract.py` validate trên **file** contract chứ không trên tuning; snapshot/end row không chứa tuning; `missing_day_keys` dùng `.get` (`day.py:45-58`) |
| **R9** | `apply_v3` chạy trên file v2 (hoặc ngược lại) | `_apply_vision_checked` sẽ raise, nhưng thông điệp "ruleset_version không được hỗ trợ" khó hiểu | Dispatch ở `headless.py:77-78` truyền `load_features(<đúng version>)`; thêm test: `apply_v3(tuning, load_features(VERSION))` → `BadInput` |
| **R10** | Fixture ~6 MB vào git | Repo phình, mỗi clone nặng thêm | Chấp nhận ở bước 1 (một lần); nếu chủ dự án phản đối, chuyển sang `.jsonl.gz` + `gzip.decompress` trong test — quyết định riêng, không tự làm |
| **R11** | `live.py` vẫn nạp `live-features.json` (v2) | Người chơi live không thấy v3; dễ tưởng bước 1 hỏng | Ghi rõ ngoài phạm vi (§7); `live.py` chỉ sửa **1 dòng** (`:89`) cho checkpoint |

---

## 6. Kiểm chứng cuối bước 1

Chạy theo thứ tự, từ `D:/study/personal-things/floating-market-kitchen-gameplay`:

```bash
# 1. Golden: contract/v2 phải giống hệt f15bf94 từng byte
python3 -m unittest discover -s tests -p test_golden_baseline.py -v      # PASS 2 test (6 ca subTest + manifest)

# 2. v3 chạy được ở cả 3 mode
python3 -m chonoi.headless --mode gather --seed 1 --ticks 600 --ruleset cho-noi-v3 --out out-v3-g.jsonl   # exit 0
python3 -m chonoi.headless --mode quan   --seed 1 --ticks 600 --ruleset cho-noi-v3 --out out-v3-q.jsonl   # exit 0
python3 -m chonoi.headless --mode day    --seed 1 --days 1 --ticks 30000 --ruleset cho-noi-v3 --out out-v3-d.jsonl  # exit 0, reason days_complete

# 3. v3 tất định
python3 -m chonoi.headless --mode day --seed 1 --days 1 --ticks 30000 --ruleset cho-noi-v3 --out a.jsonl
python3 -m chonoi.headless --mode day --seed 1 --days 1 --ticks 30000 --ruleset cho-noi-v3 --out b.jsonl
cmp a.jsonl b.jsonl                                                      # không in gì

# 4. Hồi quy checkpoint
python3 -m unittest discover -s tests -p test_vision_campaign.py -v      # PASS toàn bộ

# 5. Toàn bộ test + pre-push (gồm cả `day` trong Bước 2)
PYTHONPATH=tests:. python3 -m unittest discover -s tests -v
bash .agents/skills/pre-push-check/check.sh                              # KẾT QUẢ: PASS, có dòng "day: giống hệt nhau"

# 6. Test đơn vị của bước 1 (apply_v3, gate snapshot, checkpoint ruleset)
python3 -m unittest discover -s tests -p test_rulesets_v3.py -v
python3 -m unittest discover -s tests -p test_snapshot_gate.py -v
```

**Kết quả mong đợi**:
- Golden: 6/6 ca PASS, `manifest.commit == "f15bf94"`.
- v3: 3/3 mode exit 0; `day` kết thúc `reason: days_complete`; hai lần chạy trùng byte.
- contract/v2: **không** lệch một byte so với trước khi sửa (golden chứng minh).
- `check.sh`: PASS, dòng `day: giống hệt nhau (N byte)` xuất hiện.
- `test_vision_campaign.py`: PASS (checkpoint vẫn round-trip; hồ sơ cũ vẫn đọc được).
- Snapshot v2 **không** có `board`/`commitments`/`market`/`customer_type`; stub `_snapshot_v3` chứng minh cơ chế gate hoạt động.

---

## 7. Ngoài phạm vi bước 1 — câu hỏi mở cho người điều phối

1. **`live.py` chưa có `--ruleset`** (`live.py:702-711`). US1.2 nói "`--ruleset cho-noi-v3` chạy được ở cả `gather`, `quan`, `day`" — hiểu là **headless**. Nếu ý spec là live cũng phải chơi được v3 ngay ở bước 1, cần thêm `--ruleset` cho `live.py` + `LiveGame` dispatch (`live.py:54-55`) — **+0,5–1 ngày** và vượt phạm vi "S (1–2 ngày)". Tôi đề nghị để bước 7 (UI) hoặc một bước riêng.
2. **`special_order` bị bỏ khỏi dữ liệu v3** nhưng `live.py:317` vẫn đọc `features.get("special_order", {})` → khi live chuyển sang v3 (bước 7) sẽ nhận `{}`. Không phải việc của bước 1, nhưng nên ghi vào spec/bước 7.
3. **`quality_tiers`, `rep_rules`, `customer_types`** nằm ở **top-level** `live-features-v3.json` (spec:151-157) nhưng `apply_v3` ở bước 1 chỉ kiểm kiểu, chưa đưa vào `tuning`. Bước 5/6 sẽ quyết định đưa vào `tuning["quan"]`/`tuning["commitments"]` hay đọc thẳng từ `features`. Plan bước 1 **không** chốt hộ.
