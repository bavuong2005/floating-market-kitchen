# Phản hồi review B — Reviewer A

Ngày 28/12/2026. Đọc `git show review/spec-b:docs/design/spec-review-b.md`, đối chiếu lại code trong worktree `review/spec-a` cho mọi điểm B nêu. Chỉ ghi file này; không sửa spec, không sửa file của B.

Tóm tắt đối chiếu: **đồng ý 18 (8 lỗi tôi bỏ sót + 10 trùng/bổ khuyết), bác bỏ 4, bổ sung 9**. B nhìn ra vài lỗi tôi bỏ sót (đáng chú ý: `fresh_min` tier 2, chính sách headless, va chạm slot ca tối, vị trí thuyền chợ, đường `earned`), nhưng có 3 chỗ dẫn bằng chứng sai và 1 chỗ hiểu quá rộng.

---

## 1. Đồng ý — phát hiện của B đúng, tôi bỏ sót

### B1. `fresh_min` tier 2 = 55 mâu thuẫn US5#7 — **ĐÚNG, tôi bỏ sót**
- **Đã kiểm chứng**: `specs/005-gameplay-v3/spec.md:116` đúng là `{"min_reputation": 3.5, "payout_mult": 1.35, "fresh_min": 55}`, trong khi US5#7 (dòng 73) viết *"Đơn tier 1–2 **không** đòi `fresh_min`"* và Clarifications (dòng 211) chốt *"`fresh_min` cứng chỉ cho đơn tier 3"*.
- **Vì sao tôi bỏ sót**: tôi chỉ soi tên khóa (`min_rep` vs `min_reputation`), không đối chiếu **giá trị** `fresh_min` với luật tier. B đúng: đây là mâu thuẫn dữ liệu–acceptance, không phải chi tiết.

### B4. Bảng đơn "tất định" nhưng test đòi "seed khác → khác" — **ĐÚNG (trùng B2 của tôi)**
- Trùng với BLOCKER B2 của tôi; B nêu đúng cùng chỗ (`spec.md:35` vs `:181`). Không có gì để bác bỏ.

### M5. Headless không có chính sách nhận đơn — **ĐÚNG, tôi bỏ sót**
- **Đã kiểm chứng**: `waiting_for_start` chỉ có ở `chonoi/live.py:86` và `live.py:113` (trong `_reset`); `chonoi/headless.py` chạy `run(...)` liên tục, không có cổng chờ, không có `POST /commitment`. US2 IT (dòng 33) lại mô tả luồng live, còn test #1 (dòng 179) chạy **headless** `--days 5`. Đây là lỗ hổng thật: headless v3 nhận đơn nào thì chưa ai định nghĩa.

### M11. Mọi đơn dùng chung `first_tick`/`gap_ticks` → va chạm slot, quá tải — **ĐÚNG, tôi bỏ sót**
- **Đã kiểm chứng**: `spec.md:109` `"first_tick": 600, "gap_ticks": 900` là một cặp dùng chung, không có `slots` theo đơn. US2#3 (dòng 37) cho khách đến `first_tick + k×gap_ticks` → 2 đơn × 3 suất dồn vào 600/1500/2400 tick. Với 4 bàn, 2 bếp, `carry_limit` 1, đây đúng là "bắt người mới trả giá quá sớm" — tôi chỉ nêu chung chung ở M3 (cầu > công suất) mà không chỉ ra **cơ chế** gây quá tải.

### M13. Vị trí thuyền chợ không trùng bến; "cập bến" lại kết thúc buổi — **ĐÚNG, tôi bỏ sót**
- **Đã kiểm chứng**: `spec.md:130` `"boat_pos": [6, 0], "radius": 1.5`; contract `dock_pos [2,0], dock_radius 3` (`game.contract.json:31–35`). Khoảng cách [2,0]–[6,0] = 4 > 1.5 và > 3. `gather.py:196–199`: `interact` trong `_in_dock()` → `_finish("docked")`. Vậy đứng ở bến [2,0] không bán được, mà tới [6,0] thì đã rời bến. Tôi hoàn toàn bỏ sót điểm hình học này.

### M16. Đường ghi tiền bỏ sót `earned`; `scenario.py` ép `money ≤ earned` — **ĐÚNG, tôi bỏ sót (và làm yếu điểm tôi khen)**
- **Đã kiểm chứng**: `scenario.py:136–138` — `money, earned = b.get(...)`; `if money > earned: raise BadInput("day: cần 0 ≤ money ≤ earned ...")`. `runner.py:39` `_score = earned + ...`. `day.py:266–270` cộng cả `money` lẫn `earned` khi quan→shop.
- **Vì sao quan trọng**: tôi khen §"Đường ghi tiền" là điểm spec làm tốt nhất, nhưng B chỉ ra nó **chưa đủ**: chỉ cộng `money` mà không `earned` sẽ (a) mất tiền buổi sáng trong điểm, (b) làm `scenario` round-trip `money > earned` → `BadInput` mã 2. B làm sắc điểm tôi khen; tôi nhận.

### M17. `can_close_early` chỉ biết một `special_order` — **ĐÚNG, tôi bỏ sót**
- **Đã kiểm chứng**: `quan.py:147–148` chỉ kiểm `self.special_order["status"] == "waiting"`. Khi đơn thành danh sách `commitments[]`, kiểm tra này bỏ sót → đóng quán sớm (`day.py:139–146`) làm đơn trượt oan.

### M18. Cơ chế cá chạy bị pha loãng — **ĐÚNG, tôi bỏ sót (và đây là điểm thiết kế nặng nhất B thấy)**
- **Đã kiểm chứng**: US3#5–#7 (dòng 49–51): `calm`→tươi 100, `warning`→tươi 70, chỉ `flee`/không cá mới `strike_miss`. Tức cú bấm đầu tiên **luôn** trúng. Tiêu đề US3 (dòng 42) lại hứa *"bấm trượt thì cá chạy"*. Vậy "bắt trượt → cá chạy" (chọn từ Beta, cross-review §3.1) bị đảo thành "cá chạy → mới trượt", gần về bản Alpha mềm. Tôi chỉ nêu cơ chế (M7) mà không thấy hệ quả **triết lý thất bại** bị đảo.

### M7, M10, M9, M14, M15, m4, m6, m7, m8, m10 — **ĐÚNG, trùng hoặc bổ khuyết**
- M7 (`payout_ratio` 1.25 vs `tiers[].payout_mult`): đúng, tôi bỏ sót.
- M10 (`dish_pool` "fast/favourite/order" không map sang món): đúng; tôi chỉ nêu "chọn kiểu khách" ở M2, không nêu `dish_pool`.
- M9/M14/M15: trùng M2/B3 của tôi (ba kiểu khách chồng `tuning_overrides`, `apply_vision` không đọc `tuning_overrides`, gate v3 trong code chung).
- m4/m6/m7/m8/m10: đúng; m6 (swim phải loại `flee` khỏi đổi hướng) tôi đã gói trong B3, các mục còn lại tôi bỏ sót.

---

## 2. Bác bỏ — phát hiện của B mà tôi cho là sai

### P1. B3 dẫn `checkpoint.py:41` là **sai dòng**; chỗ kiểm thật ở `checkpoint.py:120`
- **B viết**: *"`checkpoint.py:41` từ chối khi `body["save_version"] != SAVE_VERSION`"*.
- **Kiểm chứng**: `sed -n '39,42p' chonoi/checkpoint.py` cho:
  ```
  39	        if key in memo:
  40	            return {"ref": memo[key]}
  41	        index = len(nodes)
  42	        keepalive.append(value)
  ```
  Dòng 41 nằm trong `pack()`, **không** có kiểm `save_version`. Chỗ kiểm thật là `checkpoint.py:120`:
  ```
  120	                if body["save_version"] != SAVE_VERSION or body["rules_hash"] != self.rules_hash:
  121	                    raise ValueError("Hồ sơ khác phiên bản luật. Giữ lại tệp để khôi phục bằng phiên bản cũ.")
  ```
- **Kết luận**: B đúng về *nội dung* B3 nhưng **dẫn sai bằng chứng** — B không đọc đúng dòng, nên lập luận "phá hồ sơ v2" dựa trên một dòng không tồn tại.

### P2. B3 hiểu sai: `rules_hash` **đã** chặn lệch ruleset, không cần thêm cơ chế phát hiện
- **B viết**: *"Cần bổ sung: ghi `ruleset_version` vào payload và từ chối khi lệch"*, ngụ ý code hiện **không** phân biệt được save v2 với v3.
- **Kiểm chứng**: `live.py:89` `self.save_store = CheckpointStore(save_path, fingerprint([tuning, features, days, version]))`. `rules_hash` tính cả `features`, mà `features` khác nhau giữa v2/v3 → **mở save v2 dưới v3 (và ngược lại) đã bị `checkpoint.py:120` từ chối sẵn** qua nhánh `body["rules_hash"] != self.rules_hash`.
- **Kết luận**: B sai ở chỗ coi đây là lỗ hổng phát hiện. Cái còn thiếu chỉ là: (a) `SAVE_VERSION` là hằng dùng chung nên bump toàn cục sẽ khiến **v2 cũng ghi 2**, và (b) thông báo lỗi chưa nói rõ "lệch ruleset". Đây là vấn đề **tương thích hằng số**, không phải "thiếu cơ chế phát hiện". B's fix vẫn chạy nhưng dư một bước.

### P3. m4 — "v3 phải giữ khóa `vision`" **không phải khuyết điểm của spec**
- **B viết**: *"nếu v3 không set `tuning["vision"]`, độ tươi tắt âm thầm"* — đặt giả thiết v3 **có thể** không có `vision`.
- **Kiểm chứng**: spec đã **bắt buộc** v3 là bản sao vision: §Requirements (dòng 103) *"Bản sao `vision` của v2, cộng các khối mới"*, §Assumptions (dòng 216) *"`live-features-v3.json` là bản sao v2 + khối mới"*, và `apply_vision` hiện set `result["vision"]` (`rulesets.py:46`).
- **Kết luận**: giả thiết của B bị spec loại trừ. `tuning["vision"]` sẽ được set, nên `runner.py:32/34` truyền `contract_version="1.2"` và độ tươi bật. Đây là **ca kiểm hồi quy nên thêm**, không phải lỗi spec. B hiểu rộng quá.

### P4. m1 — bản sửa `live.py:56-60` của B **cũng sai dòng**; khối ghi đè thật là `live.py:57-60`
- **B viết**: *"Khối ghi đè `fish_yield` thực tế ở `live.py:56–60`"*.
- **Kiểm chứng**: `sed -n '54,62p' chonoi/live.py`:
  ```
  56	        fish_per_catch = (features or {}).get("fish_per_catch")
  57	        if mode in ("gather", "day") and fish_per_catch is not None:
  58	            gather = tuning["gather"]
  59	            fish_yield = dict.fromkeys(gather["fish_yield"], fish_per_catch)
  60	            tuning = {**tuning, "gather": {**gather, "fish_yield": fish_yield}}
  61	        seat = (features or {}).get("seat_upgrade")
  ```
  Khối **ghi đè** là 57–60; dòng 56 chỉ là lệnh lấy `fish_per_catch`, dòng 61 là `seat` (không liên quan).
- **Kết luận**: spec ghi `live.py:57-61` (dư dòng 61); B sửa thành `56-60` (dư dòng 56). Cả hai đều lệch; đúng là `live.py:57-60`. B đúng hướng nhưng chưa chính xác.

---

## 3. Bổ sung — B đúng, tôi thêm chi tiết/cách sửa tốt hơn

### S1. B1 — sửa `fresh_min` tier 2, nhưng phải đọc `fresh_min` **theo tier**, không dùng biến toàn cục
- B đề xuất đặt tier 2 `fresh_min: 0`. Đồng ý. Bổ sung: `commitment_rejected` (US5#7) phải tra `tiers[tier].fresh_min` của **đơn đó**, không dùng một `fresh_min` chung; nếu không, tier 1 (`fresh_min: 0`) vẫn có thể bị chặn nhầm. Ghi rõ: *"`fresh_min_eff = tiers[đơn.tier].fresh_min`; chỉ khi `fresh_min_eff > 0` mới kiểm."*

### S2. B2 + M18 — cách sửa tốt hơn: biến `warning` thành **vùng rủi ro**
- B đề xuất hoặc bỏ `day1_window_mult`, hoặc thêm `window_ticks`. Tôi bổ sung hướng thứ ba **giữ đúng quyết định chọn Beta**: cho `warning` là vùng rủi ro — bấm ở `warning` → `strike_miss` + cá `flee` (thay vì tươi 70). Khi đó "bấm trượt thì cá chạy" mới đúng tiêu đề US3, và "đứng yên cho cá nguôi" thành đường lấy tươi 100. Nếu giữ tươi 70 ở `warning` thì **bắt buộc** sửa tiêu đề US3 và Clarifications, nếu không spec tự mâu thuẫn.
- Kèm theo: `alert_fish` phải nhận `move` (không dùng `self.vel` vì ramp 6 tick, `gather.py:283`).

### S3. B3 — cách sửa gọn hơn: **không bump hằng toàn cục**, dựa `rules_hash`
- B đề xuất v2 ghi 1 / v3 ghi 2 + reader nhận `{1,2}` + kiểm `ruleset_version`. Đồng ý hướng, nhưng bổ sung: vì `rules_hash` (`live.py:89`, `checkpoint.py:120`) **đã** phân biệt ruleset, có thể **giữ `SAVE_VERSION = 1` cho cả hai** và chỉ thêm `ruleset_version` vào payload để thông báo lỗi rõ. Đơn giản hơn, ít rủi ro hơn việc đổi hằng đọc/ghi.

### S4. M5 — chính sách headless cụ thể
- B đề xuất "nhận `min(max_commitments, số thẻ hợp lệ)` thẻ đầu theo `(tier, id)`". Bổ sung: thêm khóa scenario `commitments.accept: [id...]` để chọn tay, và ghi rõ headless **không** phát `commitment_offered/accepted` qua cổng chờ mà chốt ngay ở tick 0 (để test #1 tất định). US2 IT phải chuyển sang chạy `python3 -m chonoi.live --mode day` cho phần chọn đơn.

### S5. M11 + M12 — slots theo đơn + định nghĩa cửa sổ giao
- B đề xuất `slots {early, mid, late}` (lấy lại Beta). Bổ sung định nghĩa cửa sổ giao mà B nêu ở M12: *"cửa sổ giao = `[arrival_tick, arrival_tick + window_ticks)`; giao trong đó = `served`; giao sau `window_ticks` nhưng trước khi bỏ đi = `late_ratio`"*, với `window_ticks` là hằng trong dữ liệu (ví dụ 300).

### S6. M16 — đường ghi tiền phải cộng **cả `money` và `earned`**
- B đúng. Bổ sung chỗ sửa chính xác: trong `DaySim._advance` nhánh gather→quan (`day.py:258–265`, hiện **không** chuyển `old.money`), thêm `st.money += old.money; st.earned += old.earned` (v2 cả hai bằng 0 nên byte không đổi). Đây là cách sửa an toàn cho cả tương thích lẫn điểm số.

### S7. M13 — thuyền chợ phải nằm trong `dock_radius` và bán tự động
- B đúng. Bổ sung: đặt `boat_pos` **trùng** `dock_pos` (hoặc trong `dock_radius`), và bán thặng dư **tự động trong `_finish('docked')`** nếu `arrival_ticks ≤ phase_tick < departure_ticks` — không thêm nút, tránh xung đột với `interact` đang dùng để cập bến.

### S8. Bỏ sót của B: **trường snapshot mới phá byte v2** (B1 của tôi) — B không thấy
- B có M15 (gate v3 trong code chung) nhưng **không** nêu việc thêm `board`/`commitments`/`market`/`customer_type` vào `sim.snapshot()` sẽ đổi byte v2: `runner.py:79–86` `s.update(sim.snapshot())` vô điều kiện, và golden so **byte thô**. Đây là BLOCKER độc lập với M15; cách sửa: chỉ chèn trường mới khi cờ ruleset v3 bật, cộng cơ chế golden `f15bf94` (hiện chưa có: `tests/test_freshness_frame.py:199` chỉ so hai lần chạy cùng build).

### S9. Bổ sung cho M8 (cọc): không phải "ăn cọc hai lần" mà là **câu chữ mơ hồ**
- B đọc *"trả công đầy đủ + cọc đã nhận"* thành trả thêm cọc lần nữa. Tôi cho rằng đây là **mơ hồ**, không chắc là bug: kinh tế đặt cọc tự nhiên là "cọc là tạm ứng", giao thì nhận nốt `payout − deposit`. Bổ sung cách sửa dứt điểm: *"Nhận: `money += deposit`. Giao đúng: `money += payout − deposit`. Trượt/nhả: `money −= penalty`, giữ cọc."* — khớp cả US2#4 lẫn test #4.

---

## 4. Chẩn đoán chung — 3 việc lớn nhất phải sửa, theo thứ tự

Sau khi đọc B, tôi đổi thứ tự ưu tiên so với bài gốc của mình: vấn đề **cơ chế bắt cá** nặng hơn tôi tưởng (B1+B2+M18), và **tương thích byte/tất định** phải gộp cả trường snapshot lẫn save.

1. **Chốt cơ chế bắt cá + `fresh_min` theo tier (B1, B2, M18).**
   Đây là lõi "săn" và đang có ba lỗi chồng: `fresh_min` tier 2 = 55 trái US5#7 (B1); "cửa sổ bắt" vừa không tồn tại vừa bị `day1_window_mult` nhân đôi (B2); và cú bấm đầu luôn trúng nên "bấm trượt → cá chạy" của Beta bị đảo thành Alpha mềm (M18). Phải chốt mô hình trạng thái, đặt tier 2 `fresh_min: 0`, và biến `warning` thành vùng rủi ro để giữ triết lý thất bại đã chọn.

2. **Giữ contract/v2 nguyên byte và v3 tất định (B1 của tôi, B3, B4, M15).**
   Gồm bốn việc không tách rời: (a) **gate trường snapshot mới theo v3** — B bỏ sót, nhưng đây là BLOCKER vì `runner.py:79–86` gộp vô điều kiện và golden so byte thô; (b) dựng cơ chế **golden `f15bf94`** (hiện chưa có test nào so với baseline); (c) `SAVE_VERSION` không bump hằng toàn cục, dựa `rules_hash` đã có (`live.py:89`, `checkpoint.py:120`); (d) gate mọi nhánh v3 trong `fish/gather/quan` để v2 đi đúng luồng cũ theo đúng thứ tự. Cộng thêm B4: bỏ "seed khác → khác" và định nghĩa bảng đơn thuần hàm theo `(ngày, uy tín)`.

3. **Chính sách headless + catalog đủ + đường ghi tiền `money`/`earned` (M5, M6, M16).**
   Không có ba thứ này thì khối test v3 không chạy được: headless phải có chính sách nhận đơn (M5) vì `waiting_for_start` chỉ có ở live; catalog phải đủ 8–10 mục (M6) và bỏ mâu thuẫn "đúng 3" vs "ít hơn 3"; và `_advance` gather→quan phải cộng **cả** `money` lẫn `earned` (M16), nếu không tiền chợ tan bốc hơi khỏi điểm và `scenario.py:136–138` có thể ném `BadInput`.

**Một điều B làm tốt hơn tôi**: B chạy full `unittest discover` (193 test OK, skipped=4) làm baseline, trong khi tôi chỉ chạy một lần headless gather — nên các kết luận của B về hành vi runtime (ví dụ m4 với `--ruleset cho-noi-v2`) có cơ sở chạy thật mà tôi chưa có.
