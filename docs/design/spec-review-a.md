# Review spec `005-gameplay-v3` — Reviewer B

Ngày 28/12/2026. Phạm vi: `specs/005-gameplay-v3/spec.md` (Draft), đối chiếu `docs/design/cross-review.md`, hai bản thiết kế gốc qua git, và code thật trong worktree `review/spec-a`. Baseline: commit `f15bf94`.

Cách kiểm chứng: đọc code trực tiếp (mọi `file:dòng` dưới đây đã mở và đối chiếu), chạy một lần `python3 -m chonoi.headless --mode gather --seed 1 --ticks 5` để xem snapshot thực tế. **Chưa chạy full `unittest discover`** — phần lớn kết luận dưới đây là suy ra từ code, không phải từ chạy test.

Tổng hợp: **3 BLOCKER, 9 MAJOR, 7 MINOR**.

---

## BLOCKER

### B1. Snapshot thêm trường mới sẽ phá yêu cầu "contract/v2 giống hệt từng byte"
- **Mục spec**: §Snapshot (dòng 149–150), US1.3 (dòng 28), Acceptance #2 (dòng 180).
- **Bằng chứng**: `runner.py:79-86` — `Session.snapshot()` làm `s.update(sim.snapshot())` vô điều kiện. `GatherSim.snapshot` (`gather.py:134-153`), `QuanSim.snapshot` (`quan.py:169-195`), `DaySim.snapshot` (`day.py:128-134`) đều trả dict đầy đủ, và `DaySim.snapshot` lại `s.update(self.child.snapshot())`. Spec viết: *"Thêm trường mới, không đổi nghĩa trường cũ: `board[]`, `commitments[]`, `market`, `customer_type` trên mỗi khách. UI hiện tại tự bỏ qua trường lạ."*
- **Vì sao là vấn đề**: Headless ghi JSONL từ chính `Session.snapshot()`, và gate "giống hệt baseline `f15bf94`" so **byte thô**, không bỏ qua trường lạ. Chỉ cần thêm `board`/`market`/`customer_type` vào `sim.snapshot()` là output của `contract` và `cho-noi-v2` đổi byte ngay, dù giá trị luật không đổi. Lập luận "UI bỏ qua trường lạ" đúng cho trình duyệt nhưng sai cho golden headless. Ngoài ra **chưa có cơ chế golden file**: `tests/test_freshness_frame.py:199` chỉ so hai lần chạy của cùng bản build, còn `.agents/skills/pre-push-check/check.sh` chỉ chạy `gather`/`quan` (không `day`) và cũng chỉ so hai lần chạy. Không có gì so với `f15bf94`.
- **Sửa cụ thể**: (a) Ghi rõ các trường mới **chỉ phát khi ruleset v3** — ví dụ thêm cờ `tuning["ruleset"] == "cho-noi-v3"` (hoặc `features.ruleset_version`) và trong mỗi `snapshot()` chỉ chèn `board`/`commitments`/`market`/`customer_type` khi cờ bật; v2/contract giữ nguyên dict cũ. (b) Bổ sung bước golden: sinh output `contract`/`v2` cho `gather|quan|day` từ `f15bf94` (checkout tạm hoặc `git show` ra file), lưu thành fixture, và thêm test so byte; đồng thời mở rộng `check.sh` chạy cả `day`. Không có hai thứ này thì US1.3/Acceptance #2 không kiểm được.

### B2. Nội dung đơn vừa "không dùng RNG" vừa "seed khác → khác" — mâu thuẫn, và catalog không đủ để code
- **Mục spec**: Nguyên tắc 4 (dòng 18), US2.1 (dòng 35), Acceptance #3 (dòng 181), khối `commitments.catalog` (dòng 119–121).
- **Bằng chứng**: Nguyên tắc 4: *"Nội dung đơn có tác giả (catalog viết sẵn), không sinh bằng RNG"*. US2.1: *"nội dung tất định (cùng seed + ngày → cùng bảng), không dùng RNG cho nội dung"*. Nhưng Acceptance #3 lại: *"cùng seed+ngày → cùng bảng; **seed khác → khác**"*. Catalog trong spec chỉ có **một** phần tử `O1`.
- **Vì sao là vấn đề**: Nếu nội dung không dùng RNG thì seed khác **bắt buộc** cho cùng bảng — Acceptance #3 tự phủ định Nguyên tắc 4/US2.1. Ngoài ra spec không cho quy tắc chọn "đúng 3 thẻ" từ catalog phẳng (chỉ có `from_day`, `tier`), không nói xoay theo ngày thế nào, và không nói cơ chế "không đơn nào cần loại không lấy được hôm đó" (cần tra công thức món với nút/cá có mặt hôm đó — trái với catalog tĩnh). Không thể code nếu phải tự đoán.
- **Sửa cụ thể**: Chọn một hướng và ghi rõ. Đề xuất: bỏ "seed khác → khác"; định nghĩa bảng tất định theo ngày: `board = sorted(catalog lọc from_day<=day và tier.min_reputation<=rep, key=id)` rồi xoay cửa sổ 3 phần tử theo `day`, ghi rõ công thức. Viết đủ catalog tối thiểu 8–10 mục phủ ngày 1–5 và 3 tier, mỗi mục có `id, from_day, tier, dish, portions, buyer, hint`. Nếu muốn "seed khác → khác" thì phải dùng một luồng `Streams` tên riêng (ví dụ `commitment_board`) và sửa Nguyên tắc 4 cho khớp.

### B3. Đường ống ruleset v3 và cá chạy không chạy được mà không phá v2
- **Mục spec**: US1.2 (dòng 27), bảng Module `chonoi/sim/fish.py` (dòng 168), `chonoi/rulesets.py` (dòng 165), US3 (dòng 41–52).
- **Bằng chứng**: `rulesets.py:9` `VERSION = "cho-noi-v2"`; `rulesets.py:21-22` `if features.get("ruleset_version") != VERSION: raise BadInput(...)` — file v3 có `ruleset_version: "cho-noi-v3"` sẽ bị `apply_vision` từ chối ngay. `rulesets.py:27-30` bắt buộc `vision.fish` có `notice_radius, warning_ticks, dash_ticks, rest_ticks, calm_speed, dash_speed`; khối `fish_behavior` của spec (dòng 123–127) dùng `calm_ticks, flee_ticks, flee_speed_mult`, **không** có các khóa cũ. `alert_fish` (`fish.py:128-145`) hiện chỉ chạy **một loài** (`fish.py:131` lọc `item["kind"] != config["kind"]`), dùng trạng thái `dash` (`fish.py:139-141`) và gán `vision_speed` tuyệt đối (`fish.py:144`); `swim` (`fish.py:54`) bỏ đổi hướng khi `behavior == "dash"`. `gather.py:209-210` gọi `alert_fish(self.fish, self.pos, self.t["vision_fish"])` — chỉ truyền vị trí, không truyền "đang di chuyển".
- **Vì sao là vấn đề**: Spec nói "apply_vision giữ nguyên hành vi cho v2" nhưng không định nghĩa hàm dispatch cho v3, không nói `fish_behavior` đi vào `tuning.gather` qua đâu, không nói `flee_speed_mult` (nhân) ánh xạ sang `vision_speed` (tuyệt đối) thế nào, và việc "tổng quát `alert_fish` cho mọi loài + thêm `flee`" nếu viết lại thẳng sẽ **đổi hành vi v2** (v2 đang dùng `dash`/`dash_speed`). Đây đúng là cơ chế lõi được chọn ("cá chạy của Beta"), nên không thể để mơ hồ.
- **Sửa cụ thể**: Ghi rõ: (1) `rulesets.py` thêm `VERSION_V3` và `apply_v3(tuning, features)` riêng; `apply_vision` giữ nguyên cho v2; dispatcher theo `ruleset_version`. (2) `apply_v3` đặt `result["gather"]["fish_behavior"] = features["fish_behavior"]` và (nếu vẫn giữ `vision_fish`) ghi rõ cái nào thắng. (3) Định nghĩa `flee_speed_mult` là hệ số nhân `fish_speed` → `vision_speed = fish_speed * flee_speed_mult` khi `flee`, ngược lại `fish_speed`. (4) `alert_fish` nhận thêm tham số `moving: bool` (hoặc `move`) và **giữ nguyên nhánh `dash` cho v2**, chỉ dùng nhánh `calm|warning|flee` cho v3; `swim` kiểm `behavior in ("dash","flee")` cho v3.

---

## MAJOR

### M1. Bump `SAVE_VERSION` 1→2 là thừa và có rủi ro tương thích; `rules_hash` đã chặn lệch ruleset
- **Mục spec**: §Checkpoint (dòng 152–153), US1.4 (dòng 29).
- **Bằng chứng**: `checkpoint.py:21` `SAVE_VERSION = 1`; `checkpoint.py:120` đã kiểm `body["save_version"] != SAVE_VERSION or body["rules_hash"] != self.rules_hash` → báo "Hồ sơ khác phiên bản luật". `rules_hash` = `fingerprint([tuning, features, days, version])` (`live.py:89`), mà `features` khác nhau giữa v2/v3 → **mở save v2 dưới v3 và ngược lại đã bị từ chối sẵn**.
- **Vì sao là vấn đề**: Spec đòi "SAVE_VERSION 1 → 2; payload thêm `ruleset_version`" nhưng (a) `ruleset_version` trong payload là dư thừa vì `rules_hash` đã phân biệt; (b) `SAVE_VERSION` là hằng dùng chung cho cả đọc lẫn ghi — bump toàn cục lên 2 sẽ khiến **v2 cũng ghi version 2**, và save v1 cũ chỉ đọc được nếu reader nhận cả 1 lẫn 2. Spec chỉ nói "giữ reader cho bản 1 khi chạy v2", không nói cơ chế, và không nói v3 có đọc v1 không.
- **Sửa cụ thể**: Giữ `SAVE_VERSION = 1` cho v2; chỉ ghi `save_version: 2` khi v3 (truyền version theo ruleset), reader nhận `{1,2}` và vẫn dựa `rules_hash` để chặn lệch ruleset. Hoặc đơn giản hơn: **không bump**, chỉ thêm trường `ruleset_version` để thông báo lỗi rõ, vì `rules_hash` đã đủ. Ghi rõ trong spec phương án chọn.

### M2. Ba kiểu khách đụng `tuning_overrides.quan`; không có quy tắc chọn kiểu khách (rủi ro tất định)
- **Mục spec**: US5.1 (dòng 67), khối `customer_types` (dòng 132–136), `tuning_overrides.quan` (dòng 141).
- **Bằng chứng**: Code hiện dùng một bộ tham số chung: `quan.py:103` `patience_ticks_left = patience_s*TICK`, `quan.py:519` `eat_ticks_left = eat_s*TICK`, `quan.py:512` `tip = price * tip_rate`. Spec vừa cho `customer_types[].patience_s/eat_s/tip_rate` vừa cho `tuning_overrides.quan.patience_s:45, eat_s:6` — hai nguồn chồng nhau. Không nói kiểu khách của mỗi lượt spawn do đâu (RNG? theo bàn? theo thứ tự?).
- **Vì sao là vấn đề**: Hai nguồn tham số mâu thuẫn → người code phải tự chọn. Nếu kiểu khách chọn bằng RNG mà không đặt tên luồng, phá Nguyên tắc 3 và làm test tất định bấp bênh.
- **Sửa cụ thể**: Ghi rõ `customer_types` **thắng** `tuning_overrides.quan` cho `patience_s/eat_s/tip_rate` (và bỏ các khóa trùng trong `tuning_overrides.quan`). Định nghĩa chọn kiểu khách tất định, ví dụ theo `(spawn_index % len(customer_types))` hoặc một luồng tên riêng `customer_type`; ghi công thức.

### M3. "Cầu > công suất" không được bảo đảm bởi logic spawn hiện tại
- **Mục spec**: US5.2 (dòng 68), Success Criteria #2 (dòng 203), Acceptance #8 (dòng 186).
- **Bằng chứng**: `quan.py:702-703` — `if not free: return` (không có bàn trống thì **không** spawn, không xếp hàng). `quan.py:423-425` thứ tự pay → leave → spawn.
- **Vì sao là vấn đề**: "Cầu lớn hơn công suất" đòi khách phải dồn/hàng chờ hoặc spawn kể cả khi hết bàn. Với 4 bàn và không hàng chờ, tổng cầu bị chặn trần theo số bàn trống, nên "buộc phải bỏ ít nhất một khách" là hệ quả ngẫu nhiên của tuning, không phải bất biến kiểm được.
- **Sửa cụ thể**: Hoặc thêm hàng chờ (khách `waiting` không cần bàn, hoặc bàn ảo), hoặc cho spawn dù hết bàn và đặt khách vào danh sách chờ; định nghĩa "công suất ước tính" (số món/giây phục vụ được) và cách kiểm "cầu > công suất" trong test.

### M4. Chợ thặng dư "phần không bị đơn giữ chỗ" mâu thuẫn: giữ chỗ là chuyện ca tối
- **Mục spec**: US4.2 (dòng 59), US2.3 (dòng 37).
- **Bằng chứng**: US2.3 nói đơn "nở thành `portions` khách hẹn **ở ca tối**". Nhưng US4.2 bán ở chợ buổi **sáng** "phần không bị đơn giữ chỗ". Việc giữ chỗ nguyên liệu cho khách hẹn xảy ra ở ca tối (`quan.py:197-240` `start_cooking`, `_reserved_ingredients`), không phải buổi sáng.
- **Vì sao là vấn đề**: Buổi sáng không có "phần đơn giữ chỗ" nào để trừ, trừ khi tự tính trước từ đơn đã nhận. Spec không định nghĩa phép tính này, cũng không nói giữ chỗ theo loại hay theo cá thể (v1.2 giữ theo cá thể `id`).
- **Sửa cụ thể**: Định nghĩa ở buổi sáng: `giữ chỗ[kind] = Σ_{đơn đã nhận} recipe[dish][kind] × portions`; chợ chỉ bán `hold[kind] − giữ chỗ[kind]`. Ghi rõ bán theo loại (không theo cá thể) và thứ tự bán tất định (theo `id_key`).

### M5. Ước lượng công sức UI thẻ đơn bị đánh giá thấp và liệt kê sai tệp
- **Mục spec**: bảng Module dòng 175 (`chonoi/web/index.html`, `presentation.json`), Assumptions dòng 219.
- **Bằng chứng**: Thẻ đơn hẹn hiện được **vẽ trong `hud.js`** (`hud.js:993-1069`: `drawDayIntro`, nút `special:accept`/`special:decline`), xử lý click ở `app.js:895` (`sendServiceChoice("/special-order", ...)`). Spec chỉ liệt kê `index.html` và `presentation.json`, không nhắc `hud.js`/`app.js`/`meal-planner.js`.
- **Vì sao là vấn đề**: Mở rộng từ 1 thẻ nhận/bỏ thành **3 thẻ chọn ≤2** là thay đổi UI + logic + test + art thật (cross-review §4.4 cũng cảnh báo). Liệt kê sai tệp khiến ước lượng "một dòng bảng" che mất công thật.
- **Sửa cụ thể**: Thêm `chonoi/web/hud.js`, `chonoi/web/app.js`, `chonoi/web/meal-planner.js` vào bảng Module; ghi rõ hạng mục "art thẻ đơn" là việc riêng và ước lượng theo ngày công UI (tối thiểu 2–3 ngày cho 3 thẻ + đồng hồ cửa sổ + HUD thiếu/đủ đơn).

### M6. "Ngày 1 không cá sấu" mâu thuẫn dữ liệu contract hiện có
- **Mục spec**: US7.1 (dòng 88).
- **Bằng chứng**: `game.contract.json:180-238` có `monsters.spawns` với `M1 ... "from_day": 1` (dòng 214) và `M2 ... "from_day": 3` (dòng 233). `live-features-v3.json` theo spec là "bản sao vision của v2" — `vision` **không** chứa monsters, nên monsters vẫn lấy từ contract.
- **Vì sao là vấn đề**: Nếu v3 không override monsters, Ngày 1 **có** cá sấu M1, trái US7.1. Spec không nói đổi `from_day` của M1.
- **Sửa cụ thể**: Ghi rõ v3 đặt lại `monsters.spawns` (ví dụ `M1.from_day = 2`) trong `live-features-v3.json`/`tuning_overrides`, hoặc sửa US7.1 cho khớp dữ liệu ("Ngày 1 có 1 cá sấu").

### M7. `alert_fish` thiếu thông tin "đang di chuyển"; "cửa sổ bắt" của `day1_window_mult` không định nghĩa
- **Mục spec**: US3.2 (dòng 46), US3.8 (dòng 52).
- **Bằng chứng**: `fish.py:128` `alert_fish(fish, player, config)`; `gather.py:209-210` truyền `self.pos` (vị trí), không truyền `move`/vận tốc. `strike.day1_window_mult: 2.0` (dòng 128) nhưng spec không nói nhân đôi **cái gì** (warning_ticks? notice_radius? thời gian trước khi flee?).
- **Vì sao là vấn đề**: US3.2 cần "đang di chuyển" nhưng hàm hiện không có đầu vào đó; US3.8 cần "cửa sổ bắt" nhưng khái niệm này chưa tồn tại trong code (bắt cá hiện là tức thời + hồi chiêu `catch_cooldown_s`, `gather.py:365`).
- **Sửa cụ thể**: Đổi chữ ký `alert_fish(fish, player, move, config)` (hoặc `moving: bool`) và truyền `inp.move`; định nghĩa "cửa sổ bắt" = `warning_ticks` (thời gian từ `warning` đến `flee`) và ghi rõ `day1_window_mult` nhân vào `warning_ticks` ngày 1.

### M8. Trùng lặp với `special_order` và thuyền `high-tide` sẵn có
- **Mục spec**: US2, US4, US7.1 (nhắc "thủy triều").
- **Bằng chứng**: Đã có `special_order` (`live-features.json:33-42`, `live.py:317-342`, `live.py:381-388`, UI `hud.js:993-1069`). Đã có thuyền "con nước lớn" (`high-tide.json:1-16` với `arrival/departure/boat_pos/dish/portions/reward`, nạp ở `live.py:309-313`, dùng ở `quan.py:449-452` và `gather.py:174-189`).
- **Vì sao là vấn đề**: Spec thêm `commitments` và `market` nhưng **không nói** chúng thay thế hay sống chung với `special_order`/`high-tide`. Nếu v3 sao y features v2, cả hai cơ chế cùng chạy → chồng chéo đơn hẹn và hai "thuyền" khác nhau.
- **Sửa cụ thể**: Ghi rõ `commitments` **thay** `special_order` trong v3 (bỏ khối `special_order` khỏi `live-features-v3.json`); và `market` (sáng) là cơ chế riêng, `high-tide` (tối, ngày 2) giữ hay bỏ — nêu rõ.

### M9. `quality_tiers` cần độ tươi trung bình nguyên liệu nhưng món không lưu nó
- **Mục spec**: US5.8 (dòng 74), khối `quality_tiers` (dòng 137).
- **Bằng chứng**: `start_cooking` (`quan.py:197-240`) đặt `dish["base_price"] = base_price` (giá menu), chỉ đưa danh sách `items` ra **event** `cook_started`, **không** lưu độ tươi nguyên liệu vào `dish` tồn tại trong bếp. Lúc giao (`quan.py:510-519`) chỉ tính tip từ `ready_age` và `fire`, giá giữ nguyên.
- **Vì sao là vấn đề**: "Giá món phục vụ nhân hệ số chất lượng theo độ tươi trung bình nguyên liệu đã dùng" cần độ tươi trung bình tại lúc giao, nhưng dữ liệu đó đã mất sau khi nấu. Không nói hệ số áp lúc nấu hay lúc giao, và "trung bình" tính bằng đơn vị nguyên hay float.
- **Sửa cụ thể**: Lưu `dish["fresh_avg_u"]` (trung bình `u` của `items`) lúc `start_cooking`, áp hệ số `quality_tiers` vào `base_price` lúc giao (`_interact`), tính trung bình bằng số nguyên `u` để tất định.

---

## MINOR

### m1. Tên khóa không nhất quán
- **Mục spec**: US2.1 (`min_rep`), khối `tiers` (`min_reputation`), US6.2/6.3 (`rep0`).
- **Bằng chứng**: US2.1 lọc theo `min_rep` nhưng dữ liệu dùng `tiers[].min_reputation` (dòng 114–117); `rep0` trong công thức US6.2/6.3 không định nghĩa (là `reputation_initial` = 3.0 hay 0?).
- **Sửa**: Thống nhất `min_reputation`; định nghĩa `rep0 = reputation_initial` (3.0).

### m2. Sự kiện `catch_missed` cũ và `strike_miss` mới có thể cùng phát ở v3
- **Mục spec**: §Sự kiện mới (dòng 147), US3.7 (dòng 51).
- **Bằng chứng**: `gather.py:357-358` phát `catch_missed` khi `vision_fish` bật và không có cá trong tầm.
- **Sửa**: Ghi rõ v3 thay `catch_missed` bằng `strike_miss` (không phát cả hai).

### m3. "Đang di chuyển" theo `move` khác 0 lệch với chuyển động thực do ramp
- **Mục spec**: US3.2, §Input (dòng 156).
- **Bằng chứng**: `gather.py:283` `ramp_velocity` khiến vận tốc còn dư khi nhả phím, nhưng `move = (0,0)`.
- **Sửa**: Ghi rõ dùng `move` (input) chứ không dùng vận tốc, và chấp nhận lệch thị giác; hoặc dùng `vel`.

### m4. Mốc bắt đầu đếm `calm_ticks` không rõ
- **Mục spec**: US3.3 (dòng 47).
- **Sửa**: Ghi rõ đếm từ lúc người chơi dừng, hay từ lúc vào `warning`.

### m5. Checkpoint: entity mới phải được khai báo trong `CLASSES` nếu là lớp
- **Mục spec**: §Checkpoint, §Key Entities (Commitment/Board/Market/CustomerType).
- **Bằng chứng**: `checkpoint.py:19-20` chỉ pack/unpack các lớp liệt kê trong `CLASSES`; `pack` ném lỗi với kiểu lạ (`checkpoint.py:54-55`).
- **Sửa**: Nếu Commitment/Board/Market là dataclass, thêm vào `CLASSES`; nếu dùng dict/list thuần thì ghi rõ.

### m6. "Không đơn nào cần loại không lấy được hôm đó" cần kiểm khả năng thu hoạch runtime
- **Mục spec**: Acceptance #3 (dòng 181).
- **Sửa**: Định nghĩa phép kiểm (món có công thức mà mọi `kind` đều có nút/cá hôm đó), hoặc bỏ điều kiện này cho khớp "catalog tĩnh".

### m7. `commitments.first_tick`/`gap_ticks` mang tên dễ nhầm (buổi sáng vs ca tối)
- **Mục spec**: US2.3 (dòng 37), khối `commitments` (dòng 108–109).
- **Sửa**: Đổi thành `night_first_tick`/`night_gap_ticks` hoặc ghi chú rõ đây là tick ca tối; đối chiếu `quan.first_customer_tick` = 120.

---

## 3 điều quan trọng nhất phải sửa trước khi code

1. **B1 — Cổng hóa trường snapshot mới theo v3 + dựng cơ chế golden `f15bf94`.** Không có hai thứ này thì "contract/v2 giống hệt từng byte" (US1.3) vừa bị phá ngay khi thêm `board`/`market`/`customer_type`, vừa không có test nào bắt được.
2. **B2 — Chốt quy tắc bảng đơn tất định và viết đủ catalog.** Đang mâu thuẫn "không RNG" với "seed khác → khác", catalog chỉ 1 mục, thiếu quy tắc chọn 3 thẻ/ngày — không thể code mà không đoán.
3. **B3 — Định nghĩa đường ống ruleset v3 và nhánh cá chạy cho v3 mà giữ nguyên v2.** `apply_vision` đang từ chối `ruleset_version` v3 và validate bộ khóa cá cũ; `alert_fish` viết lại thẳng sẽ đổi hành vi v2.

## 1 điều spec làm tốt

**§"Đường ghi tiền" (dòng 158–159)** chỉ đúng lỗ kỹ thuật thật và trích dẫn chính xác: `GatherSim.money = 0` (`gather.py:105`) và `DaySim.money` chỉ cộng con khi `phase == "quan"` (`day.py:113-114`), nên tiền bán thặng dư buổi sáng sẽ "bốc hơi" nếu không cộng vào `DayState.money` lúc `_advance` gather→quan (`day.py:258-265` hiện không chuyển `old.money`). Đây là điểm spec nắm đúng code và đề xuất đúng chỗ sửa — mở rộng nó cho cả tiền cọc đơn (US2.4) là đủ.
