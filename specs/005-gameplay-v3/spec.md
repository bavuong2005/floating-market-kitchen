# Feature Specification: cho-noi-v3 — Vòng hợp đồng

**Feature Branch**: `feat/gameplay-v3` (chưa tạo) · thư mục `specs/005-gameplay-v3/`
**Created**: 2026-12-28 · **Status**: Draft v2 (đã sửa theo [tổng hợp review chéo](../../docs/design/spec-review-summary.md))
**Input**: [Đối chiếu hai thiết kế](../../docs/design/cross-review.md) · [Alpha](../../docs/design/gameplay-alpha.md) · [Beta](../../docs/design/gameplay-beta.md)
**Phụ thuộc**: `game.contract.json` và ruleset `cho-noi-v2` **giữ nguyên từng byte**. Gameplay mới chỉ chạy dưới `cho-noi-v3`.

> Mọi số dưới đây là **giả thuyết khởi điểm**: phải nằm trong dữ liệu (`chonoi/live-features-v3.json`), tinh chỉnh sau playtest, không hard-code trong luật. 60 tick/s. Ca sáng và ca tối đều 180 s = 10 800 tick.

## Vấn đề

Vòng chơi hiện tại là "sáng nhặt đồ, tối bán hàng": hai pha gần như rời nhau, và cả hai đều là bài toán tối ưu đã giải xong nên không còn quyết định có giá. Spec này định nghĩa **vòng hợp đồng**: sáng nhận đơn → săn đúng thứ đã hứa → tối trả nợ → uy tín quyết định ngày mai ai dám đặt hàng.

Năm nguyên tắc:
1. Mỗi cơ chế phải trả lời được: **quyết định gì / dựa trên thông tin gì / chọn sai mất gì**.
2. Không thêm pha vào máy trạng thái `gather → quan → shop` (`day.py:3-4`). Quyết định đầu ngày dùng đúng chỗ `choose_special_order` và `select_route` đang đứng.
3. Mọi ngẫu nhiên qua `Streams` (`chonoi/rng.py`), luồng mới có tên riêng, **không tiêu thụ luồng cũ theo thứ tự khác**.
4. Nội dung đơn có **tác giả** (catalog viết sẵn), **thuần hàm theo `(ngày, uy tín)`** — không dùng RNG cho nội dung, nên cùng ngày + cùng uy tín → cùng bảng bất kể seed.
5. Mọi nhánh v3 trong code dùng chung (`fish.py`, `gather.py`, `quan.py`) phải **gate theo `ruleset_version`**, để v2 đi đúng nhánh cũ và rút đúng luồng cũ theo đúng thứ tự.

## User Scenarios & Testing *(mandatory)*

### US1 — Đường ống ruleset v3 và tương thích byte (P0, chặn mọi story)
Thêm ruleset `cho-noi-v3` song song với `cho-noi-v2`; contract và v2 không đổi một byte.
**Independent Test**: chạy headless contract/v2/v3 cùng seed, so byte với golden `f15bf94`.
**Acceptance**:
1. `chonoi/live-features-v3.json` tồn tại, `ruleset_version: "cho-noi-v3"`, là bản sao **đầy đủ** `vision` của v2 (kể cả khóa `vision.fish` kiểu dash — xem US1.7) cộng các khối mới ở §Requirements.
2. `chonoi/rulesets.py` có `VERSION_V3` và hàm `apply_v3(tuning, features)` **riêng**; `apply_vision` giữ nguyên hành vi cho v2; dispatch theo `ruleset_version`. `--ruleset cho-noi-v3` chạy được ở cả `gather`, `quan`, `day`.
3. `--mode gather|quan|day` **không** `--ruleset` cho ra byte **giống hệt** golden `f15bf94`; `--ruleset cho-noi-v2` cũng vậy.
4. Mọi trường snapshot mới (`board`, `commitments`, `market`, `customer_type`) **chỉ được chèn khi `ruleset_version == "cho-noi-v3"`**; v2/contract giữ nguyên dict cũ (`runner.py:85` gộp vô điều kiện nên phải gate tại `sim.snapshot()`).
5. Có **cơ chế golden**: sinh output `contract`/`v2` cho `gather|quan|day` từ `f15bf94` thành fixture `tests/fixtures/golden/`, thêm test so byte; mở rộng `.agents/skills/pre-push-check/check.sh` chạy cả `day`.
6. Save: giữ `SAVE_VERSION = 1` cho cả hai ruleset (không bump hằng toàn cục); thêm `ruleset_version` vào payload làm lớp phòng thủ thứ hai bên cạnh `rules_hash` (`live.py:89`); mở save lệch ruleset → lỗi rõ ràng.
7. v3 **phải giữ khóa `vision`** trong `tuning`, vì `runner.py:32,34` chỉ bật kho cá thể + độ tươi khi `tuning.get("vision")` tồn tại; bỏ khóa này làm độ tươi tắt âm thầm.

### US2 — Sổ đơn buổi sáng (P0)
Trước khi xuống sông, người chơi nhận tối đa 2 đơn trong 3 thẻ; nhận đơn là cam kết có tiền cọc và tiền phạt.
**Independent Test**: live `python3 -m chonoi.live --mode day` dừng ở `waiting_for_start` pha `gather`; gửi lệnh nhận đơn; đọc `commitment_offered` / `commitment_accepted`. Headless: xem US2.7.
**Acceptance**:
1. Bảng đơn **thuần hàm theo `(ngày, uy tín)`**: `board = [thẻ hợp lệ sắp theo (-tier, id)][: board_size − board_shrink]`, trong đó "hợp lệ" = `from_day ≤ ngày` và `tiers[thẻ.tier].min_reputation ≤ uy tín`. **Sắp hạng cao trước** để uy tín cao thật sự mở đơn tốt hơn (US6.1). Cùng ngày + cùng uy tín → cùng bảng, **bất kể seed**.
2. Nhận tối đa `max_by_day[Ngày]` đơn (Ngày 1 = 1 để dạy vòng lặp; các Ngày khác = `max_commitments` = 2, hoặc 3 nếu mua `contract_book`). Nhận quá số → lỗi, không đổi trạng thái.
3. Đơn đã nhận sinh **một khách hẹn đại diện cho cả đơn** ở ca tối (không nở thành `portions` khách riêng — ca tối chỉ tiêu một công thức cho mỗi đơn, nên `portions` chỉ là số suất ghi trên thẻ/HUD). Mỗi đơn gán **một slot riêng** theo thứ tự nhận: đơn 1 = `early`, đơn 2 = `mid`, đơn 3 = `late` (không dùng `first_tick`/`gap_ticks` dùng chung).
4. Nhận đơn: `money += deposit` ngay. Giao đúng: `money += payout − deposit` (cọc đã trừ sẵn, không cộng hai lần). Trượt/nhả: `money −= penalty`, giữ cọc.
5. Đơn không nhận biến mất khi bắt đầu xuống sông (`declined`), không phạt.
6. Nếu bảng có ít thẻ hợp lệ hơn `board_size`: hiện ít hơn, không lỗi.
7. **Chính sách headless**: headless v3 mặc định nhận `min(max_commitments, số thẻ hợp lệ)` thẻ đầu theo thứ tự `(-tier, id)`, chốt ngay ở tick 0 (không có cổng chờ). Scenario có thể ghi `commitments.accept` để chọn tay, **theo Ngày**: `{"1": ["O1"], "2": ["O5"]}` — vì bảng phụ thuộc `(ngày, uy tín)` nên một danh sách dùng chung mọi Ngày sẽ vỡ khi uy tín đổi hạng. Nhờ vậy test headless tất định và chạy được nhiều Ngày.

### US3 — Cá chạy và rình (P0)
Cá có trạng thái đọc được; bấm khi cá cảnh giác là **trượt** và cá chạy, xua cá xung quanh; đứng yên thì cá nguôi.
**Independent Test**: scenario cá cố định + input kịch bản; đọc `fish_caught` / `strike_miss` / `fish_fled`.
**Acceptance**:
1. Mọi loài cá có chuỗi `calm → warning → flee → calm`, tham số riêng mỗi loài trong `fish_behavior`. Đây là nhánh **chỉ v3**; v2 giữ nhánh `dash` cũ.
2. `calm → warning` khi người chơi **đang di chuyển** (`inp.move` khác 0) và vào `notice_radius`. Đứng yên trong `notice_radius` thì cá **vẫn `calm`**.
3. `warning → flee` sau `warning_ticks`. **Đứng yên làm đồng hồ `warning_ticks` đứng lại**; đứng yên đủ `calm_ticks` (đếm từ lúc người chơi dừng) → về `calm` ("cá nguôi").
4. `flee` kéo dài `flee_ticks`, tốc độ `fish_speed × flee_speed_mult`; **không nguôi dù đứng yên**; hết `flee` về `calm`.
5. Bấm `catch` khi cá `calm` trong `catch_radius` → `fish_caught`, cá thể sinh với độ tươi **100**.
6. Bấm `catch` khi cá `warning` trong `catch_radius` → **`strike_miss`** + cá vào `flee`; mọi cá trong `noise_radius` cũng vào `flee` `noise_flee_ticks`. **Không bắt được, không mất hàng đã có.** Đây là vùng rủi ro.
7. Bấm khi cá `flee`, hoặc không có cá trong tầm → `strike_miss` (không phát `catch_missed` cũ ở v3).
8. Dạy Ngày 1 bằng `fish_behavior` dài hơn (`warning_ticks` và `calm_ticks` nhân `day1_patience_mult`), **không** dùng "cửa sổ bắt" — khái niệm đó không tồn tại.
9. `alert_fish` nhận thêm tham số `moving: bool` lấy từ `inp.move` (**không** dùng `self.vel` vì `ramp_velocity` còn dư vận tốc khi nhả phím). `swim` phải loại **cả `dash` và `flee`** khỏi đổi hướng ngẫu nhiên.

### US4 — Chợ tan và thặng dư (P1)
Thuyền chợ ghé bến trong cửa sổ; cập bến kịp thì bán được nguyên liệu dư, lỡ thì không.
**Independent Test**: `--mode day` với input cập bến trước/sau `departure_ticks`; đọc `market_sold`.
**Acceptance**:
1. Thuyền chợ xuất hiện ở `arrival_ticks` (mặc định 3600 = 60 s), rời ở `departure_ticks` (mặc định 9000 = 150 s).
2. Thuyền nằm **trong `dock_radius`** quanh `dock_pos` (không đặt vị trí riêng lệch bến). Bán thặng dư **tự động trong `_finish('docked')`** nếu `arrival_ticks ≤ phase_tick < departure_ticks` — không thêm nút, tránh xung đột với `interact` dùng để cập bến.
3. Bán **phần không bị đơn giữ chỗ**: `giữ chỗ[kind] = Σ_{đơn đã nhận} recipe[dish][kind]` (**một công thức mỗi đơn**, không nhân `portions` — ca tối chỉ tiêu một công thức nên nhân lên sẽ treo hàng); chỉ bán `hold[kind] − giữ chỗ[kind]`. Bán theo **loại**, thứ tự tất định theo `id_key`.
4. Cập bến sau `departure_ticks` → không bán được; buổi vẫn kết thúc bình thường, hàng vẫn sang ca tối.
5. Tiền bán cộng **cả `money` và `earned`** qua đường bàn giao gather→quan (xem §Đường ghi tiền).

### US5 — Ca tối: khan hiếm, ba kiểu khách, nhả đơn (P0)
Cầu lớn hơn công suất nên phải chọn phục vụ ai; ba kiểu khách đọc được bằng mắt; được nhả đơn để cứu ca.
**Independent Test**: `--ruleset cho-noi-v3 --mode quan --practice`; đọc `customer_spawned`, `served`, `commitment_served` / `commitment_missed` / `commitment_broken`.
**Acceptance**:
1. Mỗi kiểu khách đọc `patience_s`, `eat_s`, `tip_rate`, `rep_on_served`, `dish_pool` từ `customer_types[type]`; **per-type thắng** `tuning.quan` (nếu thiếu kiểu thì fallback `tuning.quan`). `tuning_overrides.quan` chỉ còn `customer_interval_s` và `left_reputation_delta`.
2. Kiểu khách chọn bằng **luồng mới** `Streams.get("customer_type")`; `dish_pool` map: `fast` = món có `cook_s` nhỏ nhất trong menu, `favourite` = `vision.guests` khớp ngày, `order` = món của đơn hẹn đang chờ.
3. **Hàng chờ**: khi hết bàn trống, khách vào danh sách chờ thay vì bị bỏ (`quan.py:702-703` hiện `return`). Nhờ vậy cầu mới thật sự lớn hơn công suất và người chơi buộc phải chọn.
4. Khách hẹn: món cố định, **giữ nguyên liệu trước** (tạo ở `_spawn_customer`, tiêu thụ ở `_reserved_ingredients`), đến đúng slot, kiên nhẫn `commitment_patience_s`.
5. **Cửa sổ giao** = `[arrival_tick, arrival_tick + window_ticks)`. Giao trong cửa sổ → `commitment_served`, trả `payout − deposit`. Giao sau `window_ticks` nhưng trước khi khách bỏ đi → `payout × late_ratio − deposit`. `window_ticks` = **1200 tick (20 s)**: phải đủ để nấu tại chỗ món chậm nhất (`lau_mam` 12 s). Nhỏ hơn thì đơn hẹn luôn trễ và thành khoản lỗ. Món chậm vẫn nên nấu trước; pre-cook khớp đơn được gắn vào đơn khi khách đến.
6. Bỏ đi → `commitment_missed`: phạt, uy tín `miss_reputation_delta`, mai bảng hẹn co `board_shrink_on_miss` thẻ.
7. Nhả đơn (`release`): nguyên liệu về kho chung, `commitment_broken`, mất cọc, uy tín `break_reputation_delta`, mai bảng co. Chỉ nhả được khi ca đang chạy.
8. `fresh_min_eff = tiers[đơn.tier].fresh_min`; chỉ khi `fresh_min_eff > 0` mới kiểm. Giao món có độ tươi < `fresh_min_eff` → `commitment_rejected` (phạt ×`stale_penalty_ratio`, uy tín `stale_reputation_delta`). **Chỉ tier 3 có `fresh_min` > 0.**
9. Giá món phục vụ nhân hệ số chất lượng: lưu `dish["fresh_avg_u"]` (trung bình **đơn vị nguyên** `u` của nguyên liệu đã dùng) lúc `start_cooking`, áp `quality_tiers` vào giá lúc giao.
10. `can_close_early` trả False nếu còn bất kỳ đơn nào ở trạng thái chờ/giao (hiện chỉ kiểm `special_order`).

### US6 — Uy tín thành tài nguyên (P1)
Uy tín mở đơn tốt hơn và tăng lượng khách; hai lưỡi.
**Independent Test**: `--mode day --days 5`; đọc `reputation`, `commitment_offered`, `customer_spawned`.
**Acceptance**:
1. Uy tín quyết định hạng đơn nhận được (`commitments.tiers[].min_reputation`).
2. Nhịp khách: `interval_eff = base − (rep − rep0) × traffic_gain_s`, kẹp sàn `interval_floor_s`.
3. Giá khách lẻ: `price × (1 + (rep − rep0) × price_gain)`.
4. `rep0 = reputation_initial = 3.0` (`game.contract.json:326`). Uy tín vẫn giữ nghĩa cũ: + khi có boa, − khi khách bỏ đi; kẹp [0, 5].

### US7 — Tiến trình 5 ngày (P2)
Ngày 1 dạy vòng lặp; ngày sau khó dần; kết thúc theo uy tín.
**Acceptance**:
1. **Hạng đơn do uy tín quyết định, không theo Ngày** (`tiers[].min_reputation` 0 / 3.5 / 4.2). Ngày 1 mở 2 đơn như mọi Ngày; `max_by_day` (Ngày 1 = 1 đơn) là bài dạy cho người mới. Cá sấu **M1** tuần tra [60,24]↔[64,24] (`from_day: 1`), **M2** [85,18]↔[89,18] (`from_day: 3`). Mỗi thẻ đơn có **một** món (không có đơn 2 món).
2. Nâng cấp mới `contract_book` mở đơn thứ 3; các nâng cấp cũ giữ nguyên.
3. Kết thúc chiến dịch dùng `ending` trong `chonoi/vision-story.json`, chọn theo uy tín cuối.

### Edge Cases
- Ngất dưới nước: mất giỏ (`gather.py:256-263`) → **đơn đã nhận tự trượt** (phạt + uy tín), không có nguyên liệu.
- Bảng hẹn không đủ thẻ hợp lệ: hiện ít hơn `board_size`, không lỗi.
- Hai đơn cùng cần một loại nguyên liệu mà giỏ không đủ: người chơi tự chọn, không chặn lúc nhận.
- Nhả đơn khi ca đã đóng: lỗi, không đổi trạng thái.
- Giữ `catch` không tạo thêm lần bắt (input là cạnh lên).
- Cửa sổ chợ tan giao thoa với lúc ngất: buổi kết thúc, không bán được.
- Hết bàn trống: khách vào hàng chờ, không bị bỏ ngay.

## Requirements *(mandatory)*

### Dữ liệu — `chonoi/live-features-v3.json`
Bản sao **đầy đủ** `vision` của v2 (kể cả `vision.fish` kiểu dash, để `apply_vision` vẫn validate được nếu cần), cộng:

```json
"commitments": {
  "max_commitments": 2, "board_size": 3,
  "deposit_ratio": 0.3, "penalty_ratio": 1.0,
  "commitment_patience_s": 45, "late_ratio": 0.7, "window_ticks": 1200,
  "miss_reputation_delta": -0.5, "break_reputation_delta": -0.75,
  "stale_reputation_delta": -0.25, "stale_penalty_ratio": 0.5,
  "board_shrink_on_miss": 1,
  "slots": {"early": [600, 1500], "mid": [2400, 3900], "late": [5400, 7200]},
  "tiers": [
    {"min_reputation": 0.0, "payout_mult": 1.15, "fresh_min": 0},
    {"min_reputation": 3.5, "payout_mult": 1.35, "fresh_min": 0},
    {"min_reputation": 4.2, "payout_mult": 1.60, "fresh_min": 65}
  ],
  "catalog": [
    {"id": "O1", "from_day": 1, "tier": 1, "dish": "goi_bong_sung", "portions": 3, "buyer": "Chú Bảy", "hint": "bụi súng ven bờ"},
    {"id": "O2", "from_day": 1, "tier": 1, "dish": "ca_keo_nuong", "portions": 2, "buyer": "Dì Sáu", "hint": "đáy bùn 22-28"},
    {"id": "O3", "from_day": 1, "tier": 1, "dish": "ca_loc_nuong_trui", "portions": 2, "buyer": "Chú Tư", "hint": "gốc cây chìm 8-20"},
    {"id": "O4", "from_day": 2, "tier": 1, "dish": "ca_keo_nuong", "portions": 3, "buyer": "Dì Sáu", "hint": "thủy triều"},
    {"id": "O5", "from_day": 2, "tier": 2, "dish": "canh_chua_ca_loc", "portions": 2, "buyer": "Chú Bảy", "hint": "cá lóc + bông điên điển"},
    {"id": "O6", "from_day": 3, "tier": 2, "dish": "lau_ca_linh_dien_dien", "portions": 1, "buyer": "Bà Tư", "hint": "cá linh 3-12"},
    {"id": "O7", "from_day": 3, "tier": 2, "dish": "ca_loc_nuong_trui", "portions": 3, "buyer": "Chú Tư", "hint": "gốc cây chìm"},
    {"id": "O8", "from_day": 4, "tier": 3, "dish": "lau_mam", "portions": 1, "buyer": "Chú Bảy", "hint": "cần 4 loại nguyên liệu"},
    {"id": "O9", "from_day": 5, "tier": 3, "dish": "lau_mam", "portions": 2, "buyer": "Dì Sáu", "hint": "cần 4 loại nguyên liệu"}
  ]
},
"fish_behavior": {
  "ca_linh": {"notice_radius": 3.0, "warning_ticks": 30, "calm_ticks": 45, "flee_ticks": 90, "flee_speed_mult": 1.6},
  "ca_loc":  {"notice_radius": 4.0, "warning_ticks": 40, "calm_ticks": 45, "flee_ticks": 90, "flee_speed_mult": 1.6},
  "ca_keo":  {"notice_radius": 2.5, "warning_ticks": 45, "calm_ticks": 45, "flee_ticks": 75, "flee_speed_mult": 1.5}
},
"strike": {"noise_radius": 3.0, "noise_flee_ticks": 45, "day1_patience_mult": 1.5,
           "fresh_calm": 100},
"market": {"arrival_ticks": 3600, "departure_ticks": 9000,
           "price": {"ca_loc": 30, "ca_keo": 25, "ca_linh": 15, "bong_sung": 10, "bong_dien_dien": 12, "keo_neo": 10}},
"customer_types": [
  {"id": "di_cho", "patience_s": 35, "eat_s": 4,  "tip_rate": 0.10, "rep_on_served": 0.1, "dish_pool": "fast"},
  {"id": "quen",   "patience_s": 70, "eat_s": 12, "tip_rate": 0.25, "rep_on_served": 0.3, "dish_pool": "favourite"},
  {"id": "hen",    "patience_s": 50, "eat_s": 8,  "tip_rate": 0.0,  "rep_on_served": 0.2, "dish_pool": "order"}
],
"customer_queue": {"max_waiting": 6},
"quality_tiers": [[90, 1.0], [70, 0.85], [50, 0.7], [0, 0.5]],
"rep_rules": {"traffic_gain_s": 1.5, "price_gain": 0.05, "interval_floor_s": 4},
"tuning_overrides": {
  "gather": {"oxygen_refill_per_tick": 3},
  "quan": {"customer_interval_s": 8, "left_reputation_delta": -0.1}
},
"shop_extra": {"contract_book": [{"level": 1, "price": 220, "max_commitments": 3}]}
```

**Ghi chú dữ liệu:**
- `commitments` **thay** `special_order` trong v3: bỏ khối `special_order` khỏi `live-features-v3.json`. `high-tide` (con nước lớn, ngày 2) **giữ nguyên** như cơ chế riêng của ca tối.
- `market` (sáng) là cơ chế riêng, không liên quan `high-tide` (tối).
- Không có `payout_ratio` toàn cục; công = `floor(base_price × tiers[tier].payout_mult)`.
- `shop_extra` được chép vào `shop.upgrades` trong `apply_v3`; `max_commitments` đọc từ `day.upgrades["contract_book"]`.

### Sự kiện mới (chỉ phát ở v3, additive)
`commitment_offered`, `commitment_accepted`, `commitment_declined`, `commitment_skipped`, `commitment_served`, `commitment_missed`, `commitment_rejected`, `commitment_broken`, `strike_miss`, `fish_fled`, `market_sold`.

`commitment_skipped {day, id, reason}` phát khi một id trong `accept` của scenario không còn trên bảng ngày đó — vì bảng phụ thuộc uy tín **runtime**, mà uy tín tụt dần khi khách bỏ đi (đo được 4.3 → 4.2 → 4.1 → 4.0 qua 4 ngày). Runtime **bỏ qua**, không ném lỗi, để không làm chết cả lượt chạy. Validate tĩnh (catalog + `from_day`) vẫn bắt lỗi scenario gõ sai.

### Snapshot
Thêm trường **mới**, **chỉ khi v3**: `board[]`, `commitments[]`, `market` (`open`, `ticks_left`), `customer_type` trên mỗi khách. v2/contract không đổi byte.

### Checkpoint
Giữ `SAVE_VERSION = 1`; thêm `ruleset_version` vào payload. Reader kiểm `save_version` **và** `rules_hash` như hiện tại (`checkpoint.py:120`); lệch ruleset → lỗi rõ ràng. `commitments`/`market`/`board` là **dict/list thuần**, không phải lớp mới (nếu là lớp phải thêm vào `CLASSES`, `checkpoint.py:19-20`).

### Input
Không thêm nút. "Đang di chuyển" suy từ `inp.move` khác 0 — đúng thông tin input hiện có, **không** dùng `self.vel` (ramp còn dư vận tốc).

### Đường ghi tiền
`GatherSim.money = 0` (`gather.py:105`); `DaySim.money` chỉ cộng con khi `phase == "quan"` (`day.py:113-118`). Tại `_advance` gather→quan (`day.py:258-265`, hiện **không** chuyển `old.money`): thêm `st.money += old.money; st.earned += old.earned`. v2 thì cả hai bằng 0 nên byte không đổi. Cần **cả `earned`** vì `scenario.py:137-138` ép `0 ≤ money ≤ earned` và `_score` dùng `earned` (`runner.py:39`).

### Module đụng tới
| Tệp | Việc |
|---|---|
| `chonoi/live-features-v3.json` (mới) | Dữ liệu v3 |
| `chonoi/rulesets.py` | `VERSION_V3`, `apply_v3()` riêng; `apply_vision` giữ nguyên cho v2; đọc `tuning_overrides` và `shop_extra` |
| `chonoi/sim/commitments.py` (mới) | Sinh bảng thuần hàm, nhận/từ chối/nhả, sổ cọc–phạt |
| `chonoi/sim/market.py` (mới) | Cửa sổ thuyền chợ, bán thặng dư |
| `chonoi/sim/fish.py` | Tổng quát `alert_fish` cho mọi loài (nhánh v3), thêm `flee`, `calm_ticks`; `swim` loại `dash`+`flee` khỏi đổi hướng; **giữ nhánh `dash` cho v2** |
| `chonoi/sim/gather.py` | `alert_fish(..., moving)` từ `inp.move`; `strike_miss`; đứng yên làm cá nguôi; chợ tan trong `_finish('docked')` |
| `chonoi/sim/quan.py` | Hàng chờ, khách theo đơn, ba kiểu khách, nhả đơn, `fresh_avg_u`, `can_close_early` mở rộng |
| `chonoi/sim/day.py` | Mang `commitments`/`market` xuyên ngày, cộng `money`+`earned` |
| `chonoi/live.py` | `POST /commitment`, snapshot gate v3, save |
| `chonoi/checkpoint.py` | `ruleset_version` trong payload |
| `chonoi/headless.py`, `chonoi/scenario.py` | `--ruleset cho-noi-v3`; whitelist `commitments`, `market`, `customer_types`, `commitments.accept` |
| `chonoi/web/hud.js` | Thẻ đơn (hiện `drawDayIntro` ở `:990`, nút `special:accept/decline` ở `:1067-1068`), đồng hồ cửa sổ, HUD thiếu/đủ đơn |
| `chonoi/web/app.js` | Click thẻ đơn (hiện `special:` ở `:895`), gửi lệnh nhận/nhả |
| `chonoi/web/presentation.json` | Bố cục, màu, nhãn |

## Acceptance Criteria (headless JSONL)

1. `test_v3_deterministic` — hai lần `--ruleset cho-noi-v3 --mode day --seed 1 --days 5` → giống hệt từng byte.
2. `test_contract_and_v2_unchanged` — contract/v2 ở gather/quan/day giống hệt golden `f15bf94` (fixture `tests/fixtures/golden/`).
3. `test_commitment_board_deterministic` — cùng ngày + cùng uy tín → cùng bảng **bất kể seed**; uy tín khác → tập hợp lệ khác; hạng khớp uy tín.
4. `test_commitment_ledger` — nhận → `+deposit`; giao → `+payout−deposit`; trượt → `−penalty`; gửi lặp cùng mã hành động không cộng hai lần.
5. `test_strike_calm_and_warning` — bấm khi `calm` → `fish_caught` tươi 100; bấm khi `warning` → `strike_miss` + `fish_fled`, **không bắt**; bấm khi `flee` → `strike_miss`.
6. `test_stand_still_calms` — di chuyển vào `notice_radius` → `warning`; đứng yên → `warning_ticks` đứng lại → về `calm`; `flee` không nguôi.
7. `test_market_surplus` — cập bến trong cửa sổ → `market_sold` + `money` và `earned` cùng tăng đúng; sau `departure` → không bán.
8. `test_night_scarcity` — bot kịch bản một ca: có hàng chờ, cầu > công suất, ít nhất một khách bị bỏ.
9. `test_commitment_night` — đơn đã nhận → khách hẹn đúng món/slot; thiếu nguyên liệu → `commitment_missed`; nhả → `commitment_broken`.
10. `test_fresh_min_tier3` — tier 1–2 (`fresh_min: 0`) không đòi tươi; tier 3 giao món ươn → `commitment_rejected`.
11. `test_reputation_effects` — uy tín đổi hạng đơn, nhịp khách, giá khách lẻ.
12. `test_checkpoint_v3` — lưu/khôi phục ở ranh giới pha → cùng trạng thái; lệch ruleset → lỗi rõ.
13. `test_snapshot_gate` — snapshot v2 **không** có `board`/`commitments`/`market`/`customer_type`; snapshot v3 có.
14. `test_can_close_early_commitments` — còn đơn chờ → `can_close_early` trả False.

Chạy `bash .agents/skills/pre-push-check/check.sh` sau mỗi bước; riêng bước đụng checkpoint chạy thêm `python3 -m unittest discover -s tests -p test_vision_campaign.py -v`.

## Thứ tự triển khai & công sức

| Bước | Việc | Công sức | Đạt khi |
|---|---|---|---|
| 1 | Baseline + golden `f15bf94` + gate snapshot + `apply_v3` rỗng | S (1–2 ngày) | contract/v2 giống hệt golden; `--ruleset cho-noi-v3` chạy được |
| 2 | Bảng đơn thuần hàm + catalog + chính sách headless + sổ cọc–phạt | M (2–3 ngày) | Test #3, #4 qua; bảng tất định bất kể seed |
| 3 | Cá chạy + đứng yên nguôi + `strike_miss` + độ tươi | M (2–3 ngày) | Test #5, #6 qua; chơi thử được ở `--mode gather` |
| 4 | Chợ tan + đường ghi tiền `money`+`earned` | S–M (1–2 ngày) | Test #7 qua; ví và điểm khớp |
| 5 | Ca tối: hàng chờ + ba kiểu khách + nhả đơn + `fresh_avg_u` | L (3–4 ngày) | Test #8, #9, #10 qua; chơi trọn một ca |
| 6 | Uy tín + tiến trình 5 ngày | M (2–3 ngày) | Test #11 qua; chiến dịch 5 ngày |
| 7 | **UI thẻ đơn + đồng hồ cửa sổ + HUD** (`hud.js`, `app.js`) | **M–L (3–4 ngày)** | Success #1 qua; chơi Ngày 1 không cần đọc tài liệu |

Tổng: **14–21 ngày công**, trong đó UI là hạng mục riêng **bắt buộc** cho Success #1.

## Key Entities
- **Commitment (đơn)**: `id, dish, portions, portions_left, buyer, hint, tier, fresh_min, payout, deposit, penalty, slot, status`.
- **Board (bảng hẹn)**: danh sách thẻ mỗi ngày; thuần hàm theo `(ngày, uy tín)`.
- **FishBehavior**: `behavior ∈ calm|warning|flee`, `behavior_ticks`, `vision_speed`.
- **Market**: `open`, `ticks_left`, giá từng loại.
- **CustomerType**: `id, patience_s, eat_s, tip_rate, rep_on_served, dish_pool`.

## Success Criteria
1. Một người mới chơi Ngày 1 xong vòng nhận → săn → giao mà không cần đọc tài liệu.
2. Trong một ca tối bình thường, người chơi **buộc phải** bỏ ít nhất một khách (đo bằng bot kịch bản qua `customer_left`).
3. Người chơi giải thích được vì sao chuyến đi sông dẫn đến thực đơn và tiền boa hôm nay (khảo sát 3 người).
4. Không có thời gian chết dài hơn 5 s mà không có hành động hợp lệ (đo bằng bench/soak).
5. Contract và v2 giống hệt golden `f15bf94` từng byte.

## Clarifications
### Session 2026-12-28 (vòng review chéo)
- Q: Bắt trượt thì mất cá hay vẫn được cá? → A: **Mất cá** (cá chạy + xua cá xung quanh). Bấm khi cá `warning` là trượt; chỉ `calm` mới bắt được (tươi 100).
- Q: Độ tươi là điều kiện cứng hay hệ số giá? → A: **Hệ số giá** cho mọi đơn; **`fresh_min` cứng chỉ cho đơn tier 3**.
- Q: Nội dung đơn sinh bằng RNG hay catalog? → A: **Catalog có tác giả, thuần hàm theo `(ngày, uy tín)`** — không phụ thuộc seed.
- Q: Bán thặng dư ở đâu? → A: **Tự động trong `_finish('docked')`** khi thuyền chợ đang ghé bến.
- Q: Có bump `SAVE_VERSION` không? → A: **Không**; giữ `1`, thêm `ruleset_version` vào payload làm lớp phòng thủ bên cạnh `rules_hash`.
- Q: Cầu > công suất kiểm được không? → A: Có, nhưng phải thêm **hàng chờ**; hiện `quan.py:702-703` chặn spawn khi hết bàn.

## Assumptions
- `live-features-v3.json` là bản sao **đầy đủ** v2 + khối mới; `apply_vision` không đổi cho v2.
- v3 giữ khóa `vision` trong `tuning` để bật kho cá thể + độ tươi (`runner.py:32,34`).
- `fish_per_catch = 1` ở live **giữ nguyên**; không dùng `yield_bonus` (bị `live.py:57-60` ghi đè).
- Không thêm phím mới; "đang di chuyển" suy từ `inp.move`.
- `commitments` thay `special_order`; `high-tide` giữ nguyên.
- Số cân bằng là giả thuyết; playtest mới chốt.
