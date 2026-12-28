# Tổng hợp review spec `005-gameplay-v3`

Ngày 28/12/2026. Người phân xử: V-LLM. Nguồn:
[Review A](../../game-cho-noi-spec-review-a/docs/design/spec-review-a.md) · [Review B](../../game-cho-noi-spec-review-b/docs/design/spec-review-b.md) ·
[Rebuttal A](../../game-cho-noi-spec-review-a/docs/design/spec-review-a-rebuttal.md) · [Rebuttal B](../../game-cho-noi-spec-review-b/docs/design/spec-review-b-rebuttal.md)

Hai reviewer làm độc lập, rồi đọc bài nhau và phản hồi. Tổng: **A 3 BLOCKER / 9 MAJOR / 7 MINOR**, **B 4 BLOCKER / 15 MAJOR / 10 MINOR**. Mọi điểm dưới đây đã được tôi **kiểm chứng lại bằng code**, không chép nguyên văn.

---

## 1. Kết luận ngắn

Spec có **6 lỗi chặn code** (gộp từ 7 BLOCKER của hai bên, trừ 1 trùng) và nhiều chỗ thiếu quyết định. Hai reviewer **bổ sung nhau tốt**: A bắt được lỗi kiến trúc mà B bỏ sót, B bắt được lỗi thiết kế mà A bỏ sót.

**Lỗi nặng nhất về thiết kế (B, M18):** spec của tôi làm mềm cơ chế cá chạy đến mức mất chính nó — cú bấm đầu tiên luôn trúng, nên "bấm trượt thì cá chạy" bị đảo thành "cá chạy rồi mới trượt". Đây là đảo ngược quyết định bạn đã chốt.

**Lỗi nặng nhất về kiến trúc (A, B1):** thêm trường snapshot là phá byte contract/v2 ngay, và **không có test nào bắt được** vì repo chưa có cơ chế golden.

---

## 2. Phân xử tranh chấp giữa A và B

| Tranh chấp | A nói | B nói | Kiểm chứng | Phán quyết |
|---|---|---|---|---|
| `checkpoint.py` dẫn dòng | chỗ kiểm ở `:120` | `:41` | `:41` nằm trong `pack()`, `:120` mới kiểm `save_version` | **A đúng** về dòng; **B đúng** về kết luận (bump hằng phá save v2 cũ) |
| v3 có trượt validate khóa cá? | Có, vì `fish_behavior` thiếu khóa cũ | Không, vì v3 là bản sao `vision` v2 nên vẫn đủ khóa | `rulesets.py:26` validate `features["vision"]["fish"]`; spec buộc v3 sao `vision` | **B đúng** về cơ chế. Nhưng **A đúng** về hệ quả: `vision_fish` (dash) và `fish_behavior` (flee) cùng tồn tại → xung đột, phải dispatch |
| Giữ chỗ nguyên liệu ở đâu | `start_cooking`/`_reserved_ingredients` | `_spawn_customer` (`quan.py:774`) | `quan.py:774` tạo `"reserved": reserved`; `_reserved_ingredients` ở `:352` chỉ **tiêu thụ** | **B đúng** về vị trí; **A đúng** về kết luận (giữ chỗ là chuyện tối) |
| `high-tide.json` nạp ở đâu | `live.py:309-313` | `live.py:73-75` | Nạp thật ở `:74-75`; `:309-311` chỉ gán `sim.child.tide` | **B đúng** |
| `live.py` dẫn dòng ghi đè `fish_yield` | spec ghi `57-61` | sửa thành `56-60` | Khối ghi đè là `57-60` | **A đúng** (B dư dòng 56) |
| `rules_hash` có đủ chặn lệch ruleset? | Đủ, bump là thừa | Đủ nhưng nên giữ `ruleset_version` làm lớp phòng thủ | `live.py:89` hash gồm `features`; `version` là `contract_version`, giống nhau ở v2/v3 | **Cả hai đúng**: hash đủ hôm nay, nhưng chỉ dựa `features` — giữ `ruleset_version` là phòng thủ đúng |
| "Cầu > công suất" kiểm được không? | Không phải bất biến | Kiểm được bằng thực nghiệm | `quan.py:702-703` `if not free: return` | **B đúng**: không phải bất biến cấu trúc, nhưng đo được qua `customer_left` |

Không có tranh chấp nào mà một bên hoàn toàn sai. Cả hai đều dẫn code thật; khác nhau ở tầng (cơ chế vs hệ quả) và ở độ chính xác dòng.

---

## 3. Sáu lỗi chặn code — phải sửa trước khi viết dòng nào

| # | Lỗi | Bên | Bằng chứng | Sửa |
|---|---|---|---|---|
| **C1** | Trường snapshot mới phá byte contract/v2, không có test bắt | A-B1, B-M15 | `runner.py:85` `s.update(sim.snapshot())` vô điều kiện; `grep golden` trong `tests/` **rỗng** | Gate mọi trường mới theo `ruleset_version == "cho-noi-v3"`; dựng golden `f15bf94` cho `gather\|quan\|day`; mở rộng `check.sh` chạy cả `day` |
| **C2** | `apply_vision` từ chối thẳng `cho-noi-v3` | A-B3 | `rulesets.py:21-22` | Thêm `VERSION_V3` + `apply_v3()` riêng; `apply_vision` giữ nguyên cho v2 |
| **C3** | Bảng đơn vừa "không RNG" vừa "seed khác → khác" | A-B2, B-B4 | Spec tự mâu thuẫn; catalog chỉ 1 mục `O1` | Bỏ "seed khác → khác"; bảng thuần hàm theo `(ngày, uy tín)`; catalog đủ 8–10 mục |
| **C4** | `fresh_min` tier 2 = 55 trái luật "chỉ tier 3" | B-B1 | Spec dòng 116 vs US5#7 + Clarifications | Tier 2 `fresh_min: 0`; đọc `fresh_min` **theo tier của đơn** |
| **C5** | "Cửa sổ bắt" không tồn tại, `day1_window_mult` nhân cái gì không rõ | B-B2 | US3#5–7 theo trạng thái, không có cửa sổ; `strike` thiếu `window_ticks` | Chốt mô hình trạng thái, bỏ `day1_window_mult`, dạy Ngày 1 bằng `warning_ticks` dài hơn |
| **C6** | Cá chạy bị pha loãng — cú bấm đầu luôn trúng | B-M18 | US3#5–6 cho bắt ở `calm` **và** `warning` | `warning` thành **vùng rủi ro**: bấm ở đó → `strike_miss` + cá `flee`. Tươi 100 chỉ khi `calm` |

**C6 là lỗi thiết kế nặng nhất**: nó đảo ngược đúng thứ bạn chọn từ Beta.

---

## 4. Phát hiện còn lại phải đưa vào spec

| Mã | Nội dung | Bên |
|---|---|---|
| D1 | `SAVE_VERSION` không bump hằng toàn cục; giữ `1`, thêm `ruleset_version` vào payload làm lớp phòng thủ | A-M1, B-B3 |
| D2 | "Cầu > công suất" cần **hàng chờ** hoặc spawn dù hết bàn (`quan.py:702-703` hiện chặn) | A-M3 |
| D3 | `slots` theo đơn (early/mid/late); `first_tick`/`gap_ticks` dùng chung gây 6 khách dồn 10/25/40 s | B-M11 |
| D4 | `boat_pos` phải trùng `dock_pos`; bán thặng dư tự động trong `_finish('docked')` | B-M13 |
| D5 | Đường ghi tiền cộng **cả `money` và `earned`** (`scenario.py:137-138` ép `money ≤ earned`; `_score` dùng `earned`) | B-M16 |
| D6 | `can_close_early` phải trả False khi còn đơn chờ | B-M17 |
| D7 | Chính sách headless nhận đơn (vì `waiting_for_start` chỉ có ở live) | B-M5 |
| D8 | `payout_ratio` và `tiers[].payout_mult` chồng nhau | B-M7 |
| D9 | Cọc cộng hai lần: nhận `+deposit`, giao `+payout−deposit` | B-M8 |
| D10 | `patience_s`/`eat_s`/`tip_rate`: per-type thắng, bỏ khỏi `tuning_overrides.quan` | B-M9, A-M2 |
| D11 | `dish_pool` ("fast"/"favourite"/"order") chưa map sang món; chọn kiểu khách cần luồng tên riêng | B-M10 |
| D12 | `apply_vision` không đọc `tuning_overrides`; `vision.fish` xung đột `fish_behavior` | B-M14 |
| D13 | Gate mọi nhánh v3 trong `fish/gather/quan` để v2 đi đúng luồng cũ | B-M15 |
| D14 | `alert_fish` cần `move` (không dùng `self.vel` vì ramp); `swim` phải loại cả `flee` khỏi đổi hướng | A-M7, B-m5, B-m6 |
| D15 | UI thẻ đơn nằm ở `hud.js:990-1068` + `app.js:895`, không phải `index.html`; là hạng mục riêng ≥3–4 ngày | A-M5, B-M19 |
| D16 | `commitments` phải nói rõ thay hay sống chung với `special_order` và `high-tide` | A-M8 |
| D17 | `quality_tiers` cần `dish["fresh_avg_u"]` lưu lúc `start_cooking` (hiện chỉ ra event) | A-M9 |
| D18 | v3 phải **giữ khóa `vision`** trong tuning, nếu không độ tươi tắt âm thầm (`runner.py:32,34`) | B-m4 |
| D19 | `rep0 = reputation_initial = 3.0`; thống nhất `min_reputation` | A-m1, B-m2 |
| D20 | Thêm mục "Thứ tự & công sức" (spec hiện thiếu hoàn toàn) | B-M19 |

---

## 5. Thứ tự sửa

1. **C1–C2** (nền móng): gate snapshot + golden + `apply_v3`. Không có hai thứ này thì mọi thứ sau đều không kiểm được.
2. **C6 + C4 + C5** (lõi săn): chốt `warning` là vùng rủi ro, `fresh_min` theo tier, bỏ cửa sổ bắt.
3. **C3 + D7** (dữ liệu đơn): bảng thuần hàm, catalog đủ, chính sách headless.
4. **D1–D20**: phần còn lại, gộp vào một lượt viết lại spec.

---

## 6. Điều cả hai cùng khen

§"Đường ghi tiền" — cả A và B đều chọn là điểm spec nắm đúng code nhất (`gather.py:105`, `day.py:113-118`). B bổ sung: phải cộng **cả `earned`**, không chỉ `money`.

## 7. Điều tôi học được từ vòng review này

Chẩn đoán gốc của tôi sai ở điểm 2 (tưởng ca tối không cho chọn thực đơn), và spec tôi viết sai ở 6 chỗ chặn code. Cả hai lần đều do **suy luận từ đọc code mà không chạy** — B chạy full test suite (193 OK) nên bắt được hành vi runtime mà A và tôi đều bỏ sót. Vòng review chéo này đáng giá: nếu code thẳng từ spec đầu tiên, ít nhất 6 lỗi chặn sẽ nổ ra giữa chừng.
