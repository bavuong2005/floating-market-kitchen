# Spec Review B — `specs/005-gameplay-v3/spec.md`

**Người review:** Reviewer B (độc lập với Reviewer A) · **Nhánh:** `review/spec-b` · **Ngày:** 28/12/2026
**Baseline kiểm chứng:** commit `f15bf94`; chạy `PYTHONPATH=tests:. python -m unittest discover -s tests` → **193 test OK (skipped=4)**.
Mọi dẫn chứng `file:dòng` dưới đây đã đọc trực tiếp trong worktree này. Chỗ nào chưa kiểm chứng sẽ ghi rõ.

**Tóm tắt:** Spec đúng hướng (lõi vòng hợp đồng của Alpha + cá chạy/nhả đơn của Beta) và có một điểm rất tốt (§Đường ghi tiền). Nhưng nó còn **4 lỗi chặn code** (mâu thuẫn dữ liệu/acceptance, phá tương thích save v2, thiếu định nghĩa cơ chế bắt cá, mâu thuẫn tất định bảng đơn) và nhiều chỗ thiếu quyết định khiến coder phải tự đoán.

---

## BLOCKER

### B1. `fresh_min` của tier 2 mâu thuẫn với US5#7 và Clarifications
- **Mục spec:** §Requirements (khối `commitments.tiers`), US5#7, Clarifications.
- **Bằng chứng:** dữ liệu tier 2 là `{"min_reputation": 3.5, "payout_mult": 1.35, "fresh_min": 55}` (spec dòng 116). Nhưng US5#7 (dòng 73) viết *"Đơn tier 1–2 **không** đòi `fresh_min`"*, và Clarifications (dòng 211) chốt *"`fresh_min` cứng chỉ cho đơn tier 3"*. Test #10 (dòng 188) cũng khẳng định *"tier 1–2 không đòi tươi"*.
- **Vì sao là vấn đề:** Nếu code theo dữ liệu, tier 2 sẽ từ chối món ươn < 55 → test #10 fail; nếu code theo US5#7 thì dữ liệu `fresh_min: 55` là chết và không ai biết dùng. Coder buộc phải chọn một bên — đó là quyết định thiết kế, không phải chi tiết code.
- **Sửa cụ thể:** đặt `fresh_min` của tier 2 về `0` (khớp "chỉ tier 3 đòi"):
  ```json
  {"min_reputation": 0.0, "payout_mult": 1.15, "fresh_min": 0},
  {"min_reputation": 3.5, "payout_mult": 1.35, "fresh_min": 0},
  {"min_reputation": 4.2, "payout_mult": 1.60, "fresh_min": 65}
  ```

### B2. Cơ chế "cửa sổ bắt" mâu thuẫn nội bộ và thiếu tham số
- **Mục spec:** US3#5–#8, khối `strike`.
- **Bằng chứng:** US3#5–#7 (dòng 49–51) định nghĩa bắt cá **theo trạng thái**: `calm`→tươi 100, `warning`→tươi 70, `flee`→`strike_miss`. Tức **không có cửa sổ thời gian**. Nhưng US3#8 (dòng 52) lại viết *"Ngày 1 nhân đôi cửa sổ bắt (`day1_window_mult`)"*, và khối `strike` (dòng 128–129) có `day1_window_mult` nhưng **không có `window_ticks`** (Beta có `window_ticks: 21`, beta dòng 51).
- **Vì sao là vấn đề:** Không tồn tại "cửa sổ" nào để nhân đôi. Nếu bắt thành công ở cả `calm` và `warning`, thì `day1_window_mult` vô nghĩa; nếu có cửa sổ, thì US3#5–#7 sai. Coder không thể code US3 mà không tự phát minh lại cơ chế.
- **Sửa cụ thể:** chọn dứt điểm một trong hai. Đề xuất giữ mô hình trạng thái (đúng tinh thần cross-review §3.1) và **bỏ `day1_window_mult` khỏi `strike`**, thay bằng dạy Ngày 1 qua `fish_behavior` (Ngày 1 dùng `warning_ticks`/`calm_ticks` dài hơn). Nếu muốn giữ "cửa sổ", phải thêm `"window_ticks": 21` vào `strike` và viết lại US3#5–#7 thành "bấm trong `window_ticks` kể từ lúc vào `catch_radius`".

### B3. `SAVE_VERSION` 1 → 2 phá hồ sơ v2 đang có, như viết thì không "giữ reader bản 1" được
- **Mục spec:** §Checkpoint (dòng 153), US1#4.
- **Bằng chứng:** `chonoi/checkpoint.py:21` `SAVE_VERSION = 1`; `checkpoint.py:41` từ chối khi `body["save_version"] != SAVE_VERSION`. `write()` (dòng 135–136) ghi `save_version = SAVE_VERSION`.
- **Vì sao là vấn đề:** Nếu đổi hằng số thành `2`, thì (a) hồ sơ v2 cũ trên đĩa (đang là `1`) bị từ chối ngay khi mở bằng v2 mới, và (b) mọi hồ sơ v2 mới sẽ ghi `2`. Câu "Giữ reader cho bản 1 khi chạy v2" **không thể** thực hiện bằng một hằng số duy nhất. Đây là phá tương thích save v2 — trái với Assumptions (dòng 216) và US1#4.
- **Sửa cụ thể:** làm `SAVE_VERSION` phụ thuộc ruleset và cho reader nhận tập phiên bản:
  - v2 ghi/đọc `save_version = 1`; v3 ghi/đọc `2`.
  - reader chấp nhận `{1, 2}` rồi kiểm `body["ruleset_version"]` khớp ruleset đang chạy, lệch → lỗi rõ.
  - Thay §Checkpoint bằng: *"v2 giữ `SAVE_VERSION = 1`; v3 dùng `SAVE_VERSION = 2`. Reader nhận cả hai và đối chiếu `ruleset_version`; lệch → `ValueError`."*

### B4. Bảng đơn "tất định" nhưng test lại đòi "seed khác → khác"
- **Mục spec:** US2#1, test #3.
- **Bằng chứng:** US2#1 (dòng 35) *"nội dung **tất định** (cùng seed + ngày → cùng bảng), **không dùng RNG cho nội dung**"*. Test #3 (dòng 181) *"cùng seed+ngày → cùng bảng; **seed khác → khác**"*.
- **Vì sao là vấn đề:** Nếu nội dung không dùng RNG thì seed **không thể** làm bảng khác đi. Hai yêu cầu loại trừ nhau; coder không biết bảng chọn 3 thẻ từ catalog theo tiêu chí gì (thứ tự cố định? xoay vòng? lọc theo uy tín?).
- **Sửa cụ thể:** bỏ "seed khác → khác" khỏi test #3, và định nghĩa chọn thẻ **thuần hàm theo (ngày, uy tín)**: *"Bảng = 3 mục đầu của `catalog` thoả `from_day ≤ ngày` và `tier.min_reputation ≤ uy tín`, sắp theo `(tier, id)`, cắt `board_size − board_shrink`."* Khi đó test #3 chỉ kiểm "cùng ngày+uy tín → cùng bảng" và "uy tín khác → tập hợp lệ khác".

---

## MAJOR

### M5. Test "độc lập" của US2 chạy headless nhưng dựa vào hành vi chỉ có ở live; headless không có chính sách nhận đơn
- **Mục spec:** US2 Independent Test (dòng 33), test #1/#3.
- **Bằng chứng:** dòng 33 *"`--ruleset cho-noi-v3 --mode day` dừng ở `waiting_for_start` pha `gather`; gửi lệnh nhận đơn"*. `waiting_for_start` chỉ tồn tại ở `chonoi/live.py` (`live.py:86` trong `__init__`, `live.py:113` trong `_reset`); `chonoi/headless.py` chạy `run(...)` liên tục, **không có** cổng chờ và không có `POST /commitment`. Test #1 (dòng 179) lại chạy `--ruleset cho-noi-v3 --mode day --seed 1 --days 5` **headless**.
- **Vì sao là vấn đề:** Không có người chơi thì headless nhận đơn nào? 0? tất cả? Test #1 không thể tất định nếu chính sách này chưa định nghĩa.
- **Sửa cụ thể:** thêm mục **"Chính sách headless"**: *"Headless v3 mặc định nhận `min(max_commitments, số thẻ hợp lệ)` thẻ đầu theo thứ tự `(tier, id)`; scenario có thể ghi `commitments.accept: [id...]` để chọn tay."* Sửa US2 IT thành chạy `python3 -m chonoi.live --mode day` (live) cho phần chọn đơn.

### M6. Catalog chỉ có 1 mục nhưng cần 3 thẻ/ngày × 5 ngày; thiếu trường `min_rep`; "sinh đúng 3 thẻ" mâu thuẫn Edge "ít hơn 3 thẻ"
- **Mục spec:** US2#1, Edge Cases (dòng 94), khối `commitments.catalog`.
- **Bằng chứng:** catalog (dòng 119–121) chỉ có **một** mục `O1`. US2#1 đòi *"sinh đúng 3 thẻ từ `commitments.catalog` lọc theo `from_day` và `min_rep`"*, nhưng mục `O1` **không có** trường `min_rep` (chỉ `tiers` có `min_reputation`). Edge (dòng 94) lại cho phép *"hiện ít hơn 3 thẻ"*.
- **Vì sao là vấn đề:** Không đủ nội dung để dựng bảng; "lọc theo `min_rep`" trỏ tới trường không tồn tại; và "đúng 3" vs "ít hơn 3" là hai hành vi khác nhau.
- **Sửa cụ thể:** bổ sung catalog đủ cho 5 ngày (≥ 8–10 mục, mỗi mục có `tier`), và định nghĩa: *"thẻ hợp lệ = `from_day ≤ ngày` và `tiers[tier].min_reputation ≤ uy tín`; hiển thị `min(board_size − board_shrink, số thẻ hợp lệ)`."* Ghi rõ `min_rep` suy từ `tier`, không phải trường riêng.

### M7. Hai hệ số công chồng nhau: `payout_ratio` (1.25) và `tiers[].payout_mult` (1.15/1.35/1.60)
- **Mục spec:** khối `commitments` (dòng 108), US5#4.
- **Bằng chứng:** dòng 108 có `"payout_ratio": 1.25`; dòng 115–117 có `payout_mult` 1.15/1.35/1.60. US5#4 chỉ nói "trả công đầy đủ".
- **Vì sao là vấn đề:** Công = `price × payout_ratio × payout_mult`? Hay chỉ một? Chênh lệch lớn (1.25×1.60 = 2.0 vs 1.60).
- **Sửa cụ thể:** bỏ `payout_ratio` khỏi khối, chỉ dùng `tiers[].payout_mult`; hoặc định nghĩa rõ `payout = floor(base_price × payout_ratio × tiers[tier].payout_mult)`.

### M8. Sổ cọc–phạt: cọc bị cộng hai lần (nhận + giao)
- **Mục spec:** US2#4 (dòng 38), US5#4 (dòng 70), test #4 (dòng 182).
- **Bằng chứng:** US2#4 *"Nhận đơn trả **tiền cọc** ngay (`deposit_ratio`), cộng vào ví."* US5#4 *"Giao khách hẹn trong cửa sổ → `commitment_served`, trả công đầy đủ **+ cọc đã nhận**."* test #4 *"nhận → +cọc; giao → +công"*.
- **Vì sao là vấn đề:** "+ cọc đã nhận" đọc như trả thêm cọc lần nữa, nhưng test #4 chỉ cộng `công`. Nếu code theo US5#4, người chơi ăn cọc hai lần.
- **Sửa cụ thể:** thống nhất: *"Nhận: `money += deposit`. Giao đúng: `money += payout − deposit` (cọc đã trừ sẵn). Trượt/nhả: `money −= penalty`, giữ cọc."* Sửa US5#4 thành "trả nốt phần công còn lại sau cọc".

### M9. `patience_s`/`eat_s`/`tip_rate` theo kiểu khách mâu thuẫn với `tuning_overrides.quan`
- **Mục spec:** US5#1, khối `customer_types` (dòng 132–136), `tuning_overrides.quan` (dòng 141).
- **Bằng chứng:** `customer_types` cho mỗi kiểu `patience_s` (35/70/50) và `eat_s` (4/12/8); nhưng `tuning_overrides.quan` đặt `"customer_interval_s": 8, "eat_s": 6, "patience_s": 45`. Code hiện dùng `self.t["patience_s"]` và `self.t["eat_s"]` toàn cục (`quan.py:773`, `quan.py:519`).
- **Vì sao là vấn đề:** Hai nguồn cho cùng một đại lượng. Không rõ cái nào thắng, và `tip_rate` cũng vừa toàn cục (contract) vừa theo kiểu.
- **Sửa cụ thể:** bỏ `patience_s`/`eat_s` khỏi `tuning_overrides.quan`; quy định **per-type thắng**, `tuning_overrides.quan` chỉ còn `customer_interval_s` và `left_reputation_delta`. Ghi rõ: *"`patience_s`/`eat_s`/`tip_rate` đọc từ `customer_types[type]`; nếu thiếu kiểu thì fallback `tuning.quan`."*

### M10. `dish_pool` ("fast"/"favourite"/"order") và cách chọn kiểu khách chưa định nghĩa
- **Mục spec:** US5#1, `customer_types`.
- **Bằng chứng:** dòng 133–135 dùng `"dish_pool": "fast"/"favourite"/"order"` nhưng không nói map sang món nào; cũng không nói **kiểu khách được chọn bằng gì** (luồng RNG nào).
- **Vì sao là vấn đề:** Không code được việc chọn món theo kiểu khách; nếu dùng lại luồng `customer_dish` (`quan.py:757`) theo thứ tự khác thì phải khai báo để giữ tất định.
- **Sửa cụ thể:** định nghĩa: *"`fast` = món có `cook_s` nhỏ nhất trong menu; `favourite` = `vision.guests` khớp ngày; `order` = món của đơn hẹn đang chờ. Kiểu khách chọn bằng luồng mới `Streams.get('customer_type')`."*

### M11. Mọi đơn dùng chung `first_tick`/`gap_ticks` → 2 đơn × 3 suất đổ vào cùng 10/25/40 s → quá tải chắc chắn
- **Mục spec:** US2#3 (dòng 37), khối `commitments` (dòng 109), US7#1.
- **Bằng chứng:** dòng 109 `"first_tick": 600, "gap_ticks": 900` là **một cặp dùng chung**, không có `slots` theo đơn (Beta có `slots` early/mid/late, beta dòng 28). US2#3: khách đến `first_tick + k×gap_ticks`.
- **Vì sao là vấn đề:** Nhận 2 đơn (mỗi đơn 3 suất) → 6 khách hẹn cùng đến ở 600/1500/2400 tick. Với 4 bàn, 2 bếp, 1 tay (`carry_limit` 1), đây là **ngõ cụt**: không thể phục vụ, trượt hàng loạt, uy tín sụp — đúng kiểu "bắt người mới trả giá quá sớm".
- **Sửa cụ thể:** thêm `slots` theo đơn (lấy lại của Beta): `"slots": {"early": [600,1500], "mid": [2400,3900], "late": [5400,7200]}`; mỗi đơn gán một slot khác nhau theo thứ tự nhận (đơn 1 = early, đơn 2 = mid). Bỏ `first_tick`/`gap_ticks` dùng chung.

### M12. "Cửa sổ giao" của khách hẹn không có định nghĩa (US5#3–#4)
- **Mục spec:** US5#3, US5#4.
- **Bằng chứng:** dòng 69 *"đến đúng cửa sổ"*, dòng 70 *"Giao khách hẹn trong cửa sổ"* — nhưng spec đã bỏ `slots` của Beta, nên "cửa sổ" không có biên.
- **Vì sao là vấn đề:** Không biết "trong cửa sổ" là bao nhiêu tick; không biết "trễ nhưng trước khi bỏ đi" đo từ đâu.
- **Sửa cụ thể:** định nghĩa: *"Cửa sổ giao = `[arrival_tick, arrival_tick + window_ticks)`; giao trong đó = `served`; giao trong `commitment_patience_s` nhưng sau `window_ticks` = `late_ratio`."* Nêu rõ hằng `window_ticks` (ví dụ 300) trong dữ liệu.

### M13. Vị trí thuyền chợ ([6,0], bán kính 1.5) không trùng bến ([2,0], bán kính 3); "cập bến" lại kết thúc buổi
- **Mục spec:** US4#1–#4, khối `market` (dòng 130).
- **Bằng chứng:** `market.boat_pos [6,0], radius 1.5` (dòng 130) vs contract `dock_pos [2,0], dock_radius 3` (`game.contract.json:31–35`). `gather.py:196–199`: `interact` trong `_in_dock()` → `_finish("docked")`. Khoảng cách [2,0]–[6,0] = 4 > 1.5 và > 3.
- **Vì sao là vấn đề:** Người chơi đứng ở bến [2,0] **không** nằm trong bán kính thuyền [6,0] → không bán được; còn muốn tới [6,0] thì phải rời bến (không kết thúc buổi) → mâu thuẫn với "cập bến". Không rõ nút nào để bán (`interact`? tự động khi ở gần thuyền?).
- **Sửa cụ thể:** đặt `boat_pos` **trùng** `dock_pos` (hoặc nằm trong `dock_radius`), và quy định: *"Bán thặng dư xảy ra tự động trong `_finish('docked')` nếu `arrival_ticks ≤ phase_tick < departure_ticks`."* Bỏ `boat_pos`/`radius` riêng hoặc dùng làm điểm vẽ.

### M14. `apply_vision` không xử lý `tuning_overrides`; `vision.fish` (dash) xung đột với `fish_behavior` (flee)
- **Mục spec:** US1#1–#2, §Requirements, bảng module `chonoi/rulesets.py`.
- **Bằng chứng:** `chonoi/rulesets.py:16–51` (`apply_vision`) **không hề** đọc `tuning_overrides`; nó chỉ copy `vision`, `shop.upgrades`, `gather.vision_fish`, `gather.fish_yield`. Nó **bắt buộc** `vision.fish` có `dash_ticks/rest_ticks/calm_speed/dash_speed` (dòng 27–30) và gán `result["gather"]["vision_fish"] = fish` (dòng 49). Vì v3 là "bản sao vision của v2", v3 vẫn còn `vision.fish` kiểu dash, trong khi `fish_behavior` mới dùng `flee`.
- **Vì sao là vấn đề:** `tuning_overrides` sẽ là dữ liệu chết nếu không thêm code áp nó (spec nói "áp override" nhưng không nói sửa `apply_vision`). Và `gather` sẽ nhận **hai** nguồn hành vi cá (`vision_fish` và `fish_behavior`) — không rõ cái nào điều khiển.
- **Sửa cụ thể:** ghi rõ: *"`apply_vision` đọc thêm `features['tuning_overrides']` chép đè lên `tuning`; v3 **bỏ** `vision.fish`, `apply_vision` chỉ validate `vision.fish` khi `ruleset_version == cho-noi-v2`; v3 dùng `fish_behavior`."*

### M15. Rủi ro tất định ở code dùng chung (fish/gather/quan) chưa được xử lý
- **Mục spec:** Nguyên tắc #3 (dòng 17), US1#3, test #2.
- **Bằng chứng:** `alert_fish`/`swim` (`fish.py:47–145`), `_try_catch` (`gather.py:351–366`), `_spawn_customer` (`quan.py:690–788`, dùng `customer_dish` ở dòng 757) đều là code **dùng chung** cho v2 và v3. Nguyên tắc #3 chỉ nói "luồng mới tên riêng", không nói cách rẽ nhánh trong code chung.
- **Vì sao là vấn đề:** Nếu `alert_fish` tổng quát hoá làm đổi hành vi khi config là `vision_fish` của v2, hoặc `_spawn_customer` đổi tập món ứng viên (thêm `customer_types`), thì **byte v2 đổi** → vỡ test #2 và baseline. `Streams.get` tách luồng theo tên (`rng.py:15–19`) nên luồng mới an toàn, nhưng **thứ tự rút trong luồng cũ** thì không.
- **Sửa cụ thể:** thêm mục: *"Mọi nhánh v3 trong fish/gather/quan phải gated bằng `if features.get('ruleset_version') == 'cho-noi-v3'` (hoặc sự hiện diện của khóa `fish_behavior`/`customer_types`); v2 phải đi đúng nhánh cũ, rút đúng luồng cũ theo đúng thứ tự."*

### M16. Đường ghi tiền bỏ sót `earned`; `scenario.py` ép `money ≤ earned`; điểm số dùng `earned`
- **Mục spec:** §Đường ghi tiền (dòng 158–159).
- **Bằng chứng:** spec chỉ nói cộng vào `DayState.money`. Nhưng `scenario.py:137–138` ép `0 ≤ money ≤ earned`; `runner.py` tính `_score = earned + ...` (dòng 39). `DaySim._advance` (day.py:266–270) cộng cả `money` và `earned` khi quan→shop.
- **Vì sao là vấn đề:** Tiền chợ tan cộng vào `money` mà không vào `earned` → (a) điểm cuối kỳ thiếu tiền buổi sáng; (b) nếu checkpoint/scenario round-trip `money > earned` thì `BadInput` mã 2.
- **Sửa cụ thể:** sửa §Đường ghi tiền thành: *"Tại `_advance` gather→quan: `st.money += old.money; st.earned += old.earned` (v2 thì cả hai bằng 0 nên byte không đổi)."*

### M17. `can_close_early` chỉ biết một `special_order`; refactor sang danh sách đơn phải mở rộng
- **Mục spec:** US5#6 (nhả đơn), Edge Cases, bảng module `chonoi/sim/quan.py`.
- **Bằng chứng:** `quan.py:147–148` chỉ kiểm `self.special_order["status"] == "waiting"`. Nếu đơn thành danh sách (`commitments[]`), kiểm tra này bỏ sót các đơn còn chờ → đóng quán sớm (`shop_done`, `day.py:139–146`) làm đơn trượt oan.
- **Vì sao là vấn đề:** Ngõ cụt/thua oan khi người chơi bấm đóng sớm dù còn đơn chưa giao.
- **Sửa cụ thể:** thêm vào bảng module: *"`can_close_early` trả False nếu còn bất kỳ `commitments[]` ở trạng thái chờ/giao."*

### M18. Cơ chế cá chạy bị pha loãng: "bấm trượt" không còn gây cá chạy
- **Mục spec:** US3 (tiêu đề + #5–#7).
- **Bằng chứng:** Tiêu đề US3 (dòng 42) *"bấm trượt thì cá chạy và xua cá xung quanh"*. Nhưng #5–#6 cho bắt thành công ở `calm` (100) và `warning` (70); #7 chỉ `strike_miss` khi cá **đã** `flee`. Cá chỉ vào `flee` sau `warning_ticks` khi đang di chuyển, hoặc sau một lần trượt trước đó.
- **Vì sao là vấn đề:** Cú bắt đầu tiên luôn thành công (calm hoặc warning). Tức "bắt trượt → cá chạy" (quyết định đã chốt lấy từ Beta, cross-review §3.1) bị đảo thành "cá chạy → mới trượt". Cơ chế cứng của Beta bị làm mềm gần như về bản Alpha — mất đúng phần "quyết định thật" mà cross-review dùng để chọn Beta.
- **Sửa cụ thể:** cho `warning` là **vùng rủi ro**: bấm ở `warning` → `strike_miss` + cá `flee` (thay vì tươi 70). Khi đó mới có "bấm trượt thì cá chạy"; "đứng yên cho cá nguôi" trở thành đường lấy tươi 100. Nếu muốn giữ tươi 70, phải bỏ tuyên bố "bấm trượt thì cá chạy" ở tiêu đề US3 và ghi rõ trong Clarifications.

### M19. Không có ước lượng công sức/phân kỳ; UI thẻ đơn bị đánh giá thấp
- **Mục spec:** toàn spec (không có mục thứ tự triển khai/effort), §Assumptions (dòng 219), Success Criteria #1.
- **Bằng chứng:** Spec **không có** mục effort (Alpha §7, Beta §7, cross-review §6 đều có). Assumptions (dòng 219) *"UI mới ... spec này chỉ ràng buộc dữ liệu và sự kiện"*, nhưng Success #1 (dòng 202) *"Một người mới chơi Ngày 1 xong vòng nhận → săn → giao mà không cần đọc tài liệu"* và US2/US5 đòi tương tác nhận/nhả đơn → **cần UI**. cross-review §4.4 đã cảnh báo cả hai bên đánh giá thấp UI thẻ đơn.
- **Vì sao là vấn đề:** Không có effort thì không lập kế hoạch được; và mâu thuẫn "không làm UI" vs "success cần UI" khiến phạm vi phình.
- **Sửa cụ thể:** thêm mục **"Thứ tự & công sức"** (theo cross-review §6 nhưng tách UI thẻ đơn thành bước riêng, ghi rõ ≥ 3–4 ngày cho UI + logic + test), và sửa Assumptions thành *"spec ràng buộc dữ liệu/sự kiện; UI thẻ đơn là hạng mục riêng, **bắt buộc** cho Success #1, ước lượng M–L."*

---

## MINOR

- **m1. Dẫn `live.py:57-61` lệch 1 dòng.** Khối ghi đè `fish_yield` thực tế ở `live.py:56–60` (dòng 56 là `fish_per_catch = ...`). Sửa thành `live.py:56-60`.
- **m2. `rep0` không định nghĩa.** US6#2–#3 (dòng 81–82) dùng `rep0` nhưng dữ liệu không có; nên chốt `rep0 = reputation_initial = 3.0` (`game.contract.json:326`).
- **m3. `checkpoint.CLASSES` có thể thiếu kiểu mới.** Nếu `commitments`/`market` là object (không phải dict/list), `pack()` ném "Không lưu được kiểu" (`checkpoint.py:52–55`). Nên quy định chúng là dict/list thuần, hoặc thêm vào `CLASSES` (`checkpoint.py:19–20`).
- **m4. v3 phải giữ khóa `vision` để bật kho cá thể 1.2.** `runner.py:32`/`:34` chỉ truyền `contract_version="1.2"` khi `tuning.get("vision")`; nếu v3 không set `tuning["vision"]`, độ tươi **tắt âm thầm** dù `game.contract.json` là `"1.1"` (`game.contract.json:2`). Đã kiểm chứng: `--ruleset cho-noi-v2` cho `hold` cá thể `fresh: 99.975`; contract thuần thì `hold` là kho đếm.
- **m5. `alert_fish` cần `move`/vận tốc để biết "đang di chuyển".** Hiện `alert_fish(fish, player, config)` chỉ nhận `pos` (`fish.py:128`, gọi ở `gather.py:210`). US3#2 cần độ lớn `move` — phải truyền thêm `inp.move` (không dùng `self.vel` vì ramp 6 tick, `ramp_max_ticks`).
- **m6. Hướng chạy của cá `flee` chưa định nghĩa; `swim` phải loại `flee` khỏi đổi hướng.** `fish.py:54` chỉ loại `dash` khỏi đổi hướng; nếu `flee` vẫn đổi hướng ngẫu nhiên thì cá không chạy thẳng. Thêm `and f.get("behavior") != "flee"` (inert với v2).
- **m7. `shop_extra` hợp nhất vào `shop.upgrades` thế nào; `contract_book` áp dụng ở đâu.** `apply_vision` chỉ merge `vision.upgrades` (`rulesets.py:48`). Cần nói rõ `shop_extra` được chép vào `shop.upgrades`, và `max_commitments` đọc từ `day.upgrades["contract_book"]` ở đâu.
- **m8. `quality_tiers` phải so bằng đơn vị nguyên `u`, không bằng float `fresh`** (Alpha §8 #4; `freshness.py:19`, `spoiled_below_u`). Spec không nêu.
- **m9. Edge "bấm `catch` lặp trong cùng tick"** — input là cạnh lên (`inputs.py:47–48`, `pressed`), nên "lặp" chỉ có thể là giữ phím; nên ghi rõ "giữ `catch` không tạo thêm lần bắt".
- **m10. Whitelist scenario chưa liệt kê.** Bảng module ghi "whitelist khóa mới" nhưng không nêu tên; `scenario.py:22/28/31` (`GATHER_KEYS`/`DAY_KEYS`/`QUAN_KEYS`) sẽ trả `BadInput` mã 2 nếu thiếu. Nên liệt kê: `commitments`, `market`, `customer_types`.

---

## 3 điều quan trọng nhất phải sửa trước khi code

1. **Chốt cơ chế bắt cá và `fresh_min` theo tier (B1, B2, M18).** Đây là lõi "săn" và là nơi spec vừa mâu thuẫn dữ liệu vừa mâu thuẫn acceptance. Không chốt thì US3 không code được và test #5/#6/#10 không xác định.
2. **Chốt tính tất định của bảng đơn + chính sách headless + catalog (B4, M5, M6).** Test #1/#3 chạy headless nên nếu không có chính sách nhận đơn và catalog đủ, toàn bộ khối test v3 không chạy được.
3. **Sửa `SAVE_VERSION` và đường ghi tiền `money`/`earned` (B3, M16).** Nếu không, bản v3 sẽ phá hồ sơ v2 đang có và làm "bốc hơi" tiền chợ tan / lệch điểm — đúng hai lỗi mà chính spec đặt ra để tránh.

## 1 điều spec làm tốt

**§Đường ghi tiền** (dòng 158–159): spec **tự phát hiện và chỉ đúng chỗ** tiền buổi sáng sẽ bốc hơi — dẫn chính xác `GatherSim.money = 0` (`gather.py:105`) và `DaySim.money` chỉ cộng con khi `phase == "quan"` (`day.py:113–118`), rồi chỉ đúng điểm sửa (`_advance` gather→quan). Đây là chỗ duy nhất spec vừa cụ thể vừa đúng với code, và nó khớp với cảnh báo của Alpha (cross-review §4.3). Cách ly ruleset `cho-noi-v3` để giữ contract/v2 nguyên byte cũng là chiến lược tương thích đúng.
