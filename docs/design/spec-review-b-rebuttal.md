# Rebuttal — Reviewer B phản hồi Reviewer A

**Người viết:** Reviewer B · **Nhánh:** `review/spec-b` · **Ngày:** 28/12/2026
**Đối tượng:** `docs/design/spec-review-a.md` (đọc qua `git show review/spec-a:docs/design/spec-review-a.md`).
**Nguyên tắc:** mọi phản bác dưới đây đều kèm `file:dòng` đã mở lại trong worktree này. Tôi không sửa spec, không sửa file của A.

A làm rất sát code. Trong 3 BLOCKER / 9 MAJOR / 7 MINOR của A, tôi **đồng ý 9 điểm** (§1); **bác bỏ 4 điểm** dẫn chứng/diễn đạt sai, cộng 1 lỗi nhãn nhỏ (§2); và **bổ sung 7 điểm** A đúng nhưng thiếu chi tiết sửa (§3).

---

## 1. Đồng ý — A đúng và tôi đã bỏ sót

- **A-B1 (snapshot trường mới phá byte v2 + thiếu cơ chế golden).** Đây là phát hiện **tôi bỏ sót hoàn toàn**; M15 của tôi chỉ nói chung "code dùng chung rủi ro tất định", không chỉ ra `snapshot`. Tôi xác nhận lại: `runner.py:85` `s.update(sim.snapshot())` là vô điều kiện; `grep -rn "golden\|f15bf94" tests/ .agents/` **không có kết quả**; `tests/fixtures/` chỉ có fixture contract/scenario, **không có** thư mục golden; `check.sh:75` chỉ chạy `for mode in gather quan` và `cmp -s` hai lần chạy. A đúng: chưa có gì so với `f15bf94`.
- **A-M3 (cầu > công suất không được bảo đảm).** Tôi bỏ sót. Xác nhận `quan.py:702-703` `if not free: return` — hết bàn trống thì **không spawn**, không có hàng chờ. Và `quan.py:423-425` đúng thứ tự `_pay_customers` → `_customers_leave` → `_spawn_customer`.
- **A-M4 (chợ "phần đơn giữ chỗ" là chuyện ca tối).** Tôi bỏ sót; M13 của tôi chỉ nói `boat_pos` lệch bến. A đúng về bản chất: giữ chỗ nguyên liệu là cơ chế ca tối.
- **A-M6 (Ngày 1 có cá sấu M1).** Tôi bỏ sót. Xác nhận `game.contract.json:214` `"from_day": 1` cho M1 và `:233` `"from_day": 3` cho M2; `vision` trong `live-features.json` **không** có `monsters`, nên monsters vẫn lấy từ `tuning.gather.monsters` (`gather.py:102`). Đã thấy M1 xuất hiện trong snapshot gather Ngày 1 khi chạy contract.
- **A-M8 (trùng lặp `special_order` + `high-tide`).** Tôi bỏ sót. Xác nhận `high-tide.json:10-15` có `boat_pos/arrival/departure/dish/portions/reward`, dùng ở `quan.py:449` (`_at_boat`) và `gather.py:174-189` (tide). Spec không nói `commitments`/`market` thay hay sống chung.
- **A-M9 (`quality_tiers` cần độ tươi trung bình nhưng món không lưu).** Tôi chỉ có m8 (so bằng đơn vị `u`), nông hơn. A đúng: `quan.py:227` chỉ đặt `dish["base_price"]`, danh sách `items` chỉ ra **event** `cook_started` (`quan.py:228,236`), không lưu `fresh_avg` vào `dish` trong bếp; lúc giao `quan.py:510` đọc lại `base_price` cũ.
- **A-m2 (`catch_missed` cũ và `strike_miss` mới cùng phát).** Tôi bỏ sót. Xác nhận `gather.py:357-358` phát `catch_missed` khi `vision_fish` bật và không có cá trong tầm.
- **A-m4 (mốc đếm `calm_ticks` không rõ).** Tôi bỏ sót. Đây là lỗ hổng định nghĩa thật trong US3#3.
- **Ý chính của A-M1 (`rules_hash` đã chặn lệch ruleset → bump `SAVE_VERSION` là thừa).** Tôi có B3 nhưng A sắc hơn ở chỗ chỉ ra `rules_hash = fingerprint([tuning, features, days, version])` (`live.py:89`) và `checkpoint.py:120` đã kiểm `save_version` **hoặc** `rules_hash`. A đúng: `features` khác nhau giữa v2/v3 nên save lệch ruleset **đã** bị từ chối sẵn.

---

## 2. Bác bỏ — A sai hoặc dẫn chứng sai

- **A-B3 (một phần): A gộp nhầm "validate khóa cá" với "từ chối v3".** A viết: *"`rulesets.py:27-30` bắt buộc `vision.fish` có `notice_radius, warning_ticks, dash_ticks, rest_ticks, calm_speed, dash_speed`; khối `fish_behavior` của spec dùng `calm_ticks, flee_ticks, flee_speed_mult`, **không** có các khóa cũ"* — ngụ ý v3 sẽ trượt validate khóa cá. **Sai:** `rulesets.py:26` lấy `fish = config["fish"]`, tức validate `features["vision"]["fish"]`. Spec dòng 103 nói v3 là *"bản sao `vision` của v2"*, nên `vision.fish` của v3 **vẫn đủ** các khóa cũ → **qua** validate. Lý do v3 bị từ chối **duy nhất** là `ruleset_version != VERSION` (`rulesets.py:21-22`), **không** phải khóa cá. `fish_behavior` là khối mới tách biệt, không đi qua nhánh validate đó.
- **A-M4 (dẫn chứng sai vị trí, kết luận đúng).** A viết giữ chỗ *"xảy ra ở ca tối (`quan.py:197-240` `start_cooking`, `_reserved_ingredients`)"*. **Sai:** giữ chỗ xảy ra lúc **`_spawn_customer`** — `quan.py:774` `"reserved": reserved` (tính ở `quan.py:762-769`); còn `start_cooking` **tiêu thụ** phần giữ chỗ qua `_reserved_ingredients`, mà hàm này ở **`quan.py:352`**, nằm ngoài khoảng 197–240. Kết luận "giữ chỗ là chuyện tối" đúng, nhưng dẫn chứng trỏ nhầm hàm/dòng.
- **A-M8 (dẫn chứng "nạp" sai dòng).** A viết high-tide *"nạp ở `live.py:309-313`"*. **Sai:** JSON `high-tide.json` được **nạp** ở `live.py:73-75` (`self.high_tide = json.loads(...)`); `live.py:309-311` chỉ là chỗ **gán** `sim.child.tide = self.high_tide` trong `_prepare_features`.
- **A-M3 (diễn đạt quá tay).** A kết luận "buộc phải bỏ ít nhất một khách" là *"hệ quả ngẫu nhiên của tuning, **không phải bất biến kiểm được**"*. **Quá:** nó không phải **bất biến cấu trúc**, nhưng **kiểm được bằng thực nghiệm** — `customer_left` do hết kiên nhẫn vẫn phát, và Acceptance #8 chạy bot kịch bản đếm được. Nên sửa thành "không phải bất biến, chỉ là kỳ vọng tuning cần test xác nhận", chứ không phải "không kiểm được".
- **Nhãn sai (nhỏ).** Dòng 1 file A ghi `# Review spec 005-gameplay-v3 — Reviewer B`, trong khi đây là file của **Reviewer A** (worktree `review/spec-a`). Không ảnh hưởng nội dung, nhưng gây nhầm khi đối chiếu.

---

## 3. Bổ sung — A đúng, tôi thêm chi tiết/cách sửa tốt hơn

- **A-M1:** A đúng `rules_hash` đã chặn lệch ruleset. Tôi thêm **hai** điều A bỏ sót:
  (a) `version` trong `fingerprint([tuning, features, days, version])` là **`contract_version`** (đang `"1.1"`), **giống nhau** cho v2 và v3 — thành phần phân biệt **chỉ là `features`**. Nếu ai đó "chuẩn hoá" features (ví dụ chỉ copy `vision`), `rules_hash` có thể **trùng** và chặn hỏng. Vì vậy **giữ `ruleset_version` trong payload như lớp phòng thủ thứ hai**, không phải "dư thừa" như A nói.
  (b) Nếu vẫn chọn bump thì **không được** đổi hằng số toàn cục: `checkpoint.py:21` `SAVE_VERSION = 1` dùng chung cho cả đọc lẫn ghi (`:120` đọc, `:136` ghi). Phải làm `SAVE_VERSION` **theo ruleset** (v2 = 1, v3 = 2) + reader nhận `{1, 2}`.
- **A-M5:** A đúng về `hud.js`/`app.js`/`meal-planner.js` (`hud.js:990` `drawDayIntro`, `:1067-1068` nút `special:accept/decline`, `app.js:895`). Tôi thêm **mâu thuẫn nội bộ** A không nêu: §Assumptions dòng 219 nói "UI mới ... spec này chỉ ràng buộc dữ liệu và sự kiện", nhưng Success #1 dòng 202 và US2/US5 **đòi** tương tác nhận/nhả đơn → spec vừa phủ nhận vừa đòi UI. Đây là lỗi mâu thuẫn, không chỉ lỗi ước lượng.
- **A-M7:** A đúng `alert_fish` thiếu "đang di chuyển". Tôi thêm: **không dùng `self.vel`** vì `ramp_velocity` còn dư vận tốc khi nhả phím (`gather.py:283`, `ramp_max_ticks` 6) → phải truyền **`inp.move`**; và `swim` (`fish.py:54`) phải loại **cả `flee`** khỏi đổi hướng ngẫu nhiên, nếu không cá "chạy" mà vẫn đổi hướng lung tung.
- **A-m7:** A chỉ nói tên `first_tick`/`gap_ticks` dễ nhầm. Tôi thêm **vấn đề thật** (M11): spec dùng **một cặp chung** `first_tick: 600, gap_ticks: 900` cho **mọi** đơn (spec dòng 109) → nhận 2 đơn × 3 suất = 6 khách hẹn cùng đổ vào 600/1500/2400 tick → với 4 bàn/2 bếp/1 tay là **quá tải chắc chắn**, không chỉ là tên khó đọc. Cần `slots` theo đơn (early/mid/late như Beta).
- **A-M6 (cách sửa chưa khả thi):** A đề xuất override `monsters.spawns` "trong `live-features-v3.json`/`tuning_overrides`". Nhưng spec's `tuning_overrides` chỉ có `gather`/`quan` (dòng 139-142) và `apply_vision` (`rulesets.py:16-51`) **không đọc** `tuning_overrides` lẫn `monsters`. Muốn override phải **mở rộng cả cơ chế override lẫn `apply_vision`** — A không nêu.
- **A-B2:** A đúng về mâu thuẫn "không RNG" vs "seed khác → khác" và catalog thiếu. Tôi thêm **chính sách headless** (M5): `waiting_for_start` chỉ có ở `live.py` (`:86` trong `__init__`, `:113` trong `_reset`); `headless.py` chạy `run(...)` liên tục, **không** có cổng chờ, **không** có `POST /commitment`. Nên test #1 (`--mode day --seed 1 --days 5` **headless**) **không tất định** nếu spec không định nghĩa "headless nhận đơn mặc định thế nào".
- **A-B1 (thiếu một ràng buộc ngược):** A đúng phải gate trường snapshot theo v3. Tôi thêm **m4**: v3 vẫn phải **giữ khóa `vision`** trong `tuning`, vì `runner.py:32,34` chỉ truyền `contract_version="1.2"` (bật kho cá thể + độ tươi) khi `tuning.get("vision")`; nếu v3 bỏ `vision` để "gọn", độ tươi **tắt âm thầm** (contract là `"1.1"`, `game.contract.json:2`).

---

## 4. Chẩn đoán chung — 3 việc lớn nhất phải sửa, theo thứ tự

Sau khi đọc A, thứ tự ưu tiên của tôi **đổi** so với review B ban đầu: cái chặn nền móng (tương thích byte) phải đứng trước cái chặn tính năng.

1. **Cổng byte-identity + cơ chế golden `f15bf94` (A-B1, hợp nhất với M15 của tôi).** Đây là việc **số một** vì nó vừa dễ phá (chỉ cần thêm `board`/`market`/`customer_type` vào `sim.snapshot()` là `contract`/`v2` đổi byte ngay — `runner.py:85`) vừa **không có lưới an toàn nào bắt được** (không có golden file; `check.sh:75` chỉ chạy `gather/quan` và chỉ so hai lần chạy). Phải: (a) gate mọi trường snapshot mới theo `ruleset_version == "cho-noi-v3"`; (b) sinh golden `contract`/`v2` cho `gather|quan|day` từ `f15bf94` thành fixture và thêm test so byte; (c) mở rộng `check.sh` chạy cả `day`. Không có (b)+(c) thì US1#3 và Acceptance #2 là **không kiểm được**.

2. **Đường ống ruleset v3 + nhánh cá v3 giữ nguyên v2 (A-B3, hợp nhất với M14/m5/m6 của tôi).** Đứng nhì vì `apply_vision` **từ chối thẳng** `ruleset_version: "cho-noi-v3"` (`rulesets.py:21-22`) → **không có gì của v3 chạy được** cho tới khi sửa. Phải: `VERSION_V3` + `apply_v3()` riêng; `apply_vision` giữ nguyên cho v2; `alert_fish` nhận thêm `moving` (từ `inp.move`, không phải `self.vel`) và **giữ nhánh `dash` cho v2**, chỉ dùng `calm|warning|flee` cho v3; `swim` loại `dash` **và** `flee` khỏi đổi hướng; định nghĩa `flee_speed_mult` (nhân `fish_speed`) ánh xạ sang `vision_speed`. Lưu ý phản bác ở §2: v3 **không** trượt validate khóa cá miễn là còn `vision.fish` kiểu v2.

3. **Chốt dữ liệu đơn + tất định bảng + chính sách headless (A-B2 + B4/M5/M6 của tôi), kèm `fresh_min` theo tier (B1 của tôi).** Đứng ba vì nó chặn US2 và toàn bộ khối test v3, nhưng **sau** khi (1) và (2) xong mới code được. Phải gộp một lần: (a) bỏ "seed khác → khác" khỏi test #3 (mâu thuẫn "không dùng RNG"); (b) định nghĩa bảng thuần hàm theo `(ngày, uy tín)` + xoay cửa sổ 3 thẻ; (c) viết catalog đủ 8–10 mục phủ ngày 1–5 và 3 tier; (d) định nghĩa **chính sách headless nhận đơn mặc định**; (e) sửa `fresh_min` tier 2 về `0` cho khớp US5#7/Clarification ("chỉ tier 3 đòi tươi").

**Điều cả hai bên cùng xác nhận tốt:** §"Đường ghi tiền" (spec dòng 158-159) — cả A và tôi đều chọn nó là điểm spec nắm đúng code (`gather.py:105`, `day.py:113-118`). Tôi chỉ thêm rằng phải cộng **cả `earned`** (không chỉ `money`) vì `scenario.py:137-138` ép `0 ≤ money ≤ earned` và `_score` dùng `earned` (M16 của tôi) — A không nêu điểm `earned` này.
