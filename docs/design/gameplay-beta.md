# Quán Ăn Chợ Nổi — Thiết kế lại gameplay (Designer Beta)

Ngày 28/12/2026. Bản Beta, làm độc lập với Designer Alpha. Tài liệu này chỉ để thiết kế; không sửa mã.

Mục tiêu: vòng chơi hiện tại "ban ngày nhặt đồ ăn, ban đêm bán hàng" quá chán. Tài liệu chẩn đoán bằng mã hiện có, đề ba hướng khác nhau về bản chất, chọn một hướng và mô tả đủ chi tiết để người khác code được.

---

## 0. Tóm tắt một trang

**Hướng chọn: "Đơn hẹn & Dấu nước" (commitment loop).**

Mỗi ngày bắt đầu bằng một **bảng hẹn**: 2–3 đơn cụ thể (món, số suất, nguyên liệu, độ tươi tối thiểu, cửa sổ giao trong ca tối, tiền công, tiền cọc, tiền phạt). Người chơi nhận tối đa 2 đơn. Nhận là có tiền cọc ngay, nhưng khóa một cửa sổ tối và hứng phạt nếu trễ.

Buổi sáng trở thành **đi săn theo mục tiêu**: mỗi ngày sông có 3 **dấu nước** (vùng nào đang nhiều cá gì), cá có trạng thái đọc được (bình thường → cảnh giác → bỏ chạy), và cú bắt có **cửa sổ thời điểm** 0.35 giây. Bắt trượt làm cá bỏ chạy và tiếng động xua cá xung quanh.

Ca tối trở thành **thực hiện hợp đồng**: đơn hẹn thành khách thật tới đúng cửa sổ, giữ nguyên liệu trước, đòi độ tươi tối thiểu lúc giao, và cạnh tranh với khách vãng lai. Người chơi có thể **nhả hàng** của đơn hẹn để bán cho khách vãng lai — mất cọc, mất uy tín, mai bảng hẹn co lại.

Ba cơ chế cốt lõi: (1) bảng hẹn có cọc/phạt, (2) dấu nước + cửa sổ bắt, (3) đơn hẹn thành khách thật có cửa sổ giao và độ tươi.

Điểm mạnh của hướng này: nó **mở rộng thứ đã có** (Món hẹn `special_order`, khách quen `guests`, độ tươi, thùng lạnh, ghe chợ ngày 2) chứ không đắp thêm minigame lạ; mọi số nằm trong dữ liệu; mọi ngẫu nhiên đi qua `Streams`; hợp đồng cũ và ruleset `cho-noi-v2` giữ nguyên từng byte.

---

## 1. Chẩn đoán — kiểm chứng 6 điểm

Kết luận ngắn: **4 điểm đúng, 1 điểm đúng nhưng cần sửa cách diễn đạt, 1 điểm đúng nhưng lý do sâu hơn "chờ đợi"**. Kèm 8 điều bỏ sót.

| # | Điểm | Kết luận | Bằng chứng trong mã |
|---|---|---|---|
| 1 | Buổi sáng là *nhặt*, không phải *săn* | **Đúng**, nhưng có 2 ngoại lệ thật (cá sấu, con nước lớn) | `_try_catch` (`chonoi/sim/gather.py:351–366`) chỉ kiểm hồi chiêu + đang dưới nước, rồi lấy cá gần nhất qua `_nearest_in_radius` (`gather.py:323–334`). `catch_radius` 2.0, `catch_cooldown_s` 0.5 (`game.contract.json:72–73`). Không ngắm, không canh thời điểm, không kiểm tra kỹ năng. Hái rau `_try_harvest` (`gather.py:336–349`) cũng chỉ cần ở mặt nước + nút gần nhất trong `interact_radius` 2.0. Cá bơi ngẫu nhiên: `swim` đổi hướng mỗi `fish_turn_ticks` 120 (`chonoi/sim/fish.py:47–83`). Chỉ **một loài** có phản ứng: `alert_fish` (`fish.py:128–145`) áp cho `vision.fish.kind = ca_loc` (`chonoi/live-features.json:5–8`), gồm cảnh giác 40 tick → lao 48 tick → nghỉ 150 tick. Oxy `_oxygen_and_breath` (`gather.py:238–267`): −1/tick dưới nước, +6/tick ở mặt nước, tối đa 1800 tick (30 s); hồi từ 0 lên đầy chỉ 300 tick = 5 s, nên oxy là **ngân sách tầm đi**, không phải quyết định có giá. |
| 2 | Ca tối không có quyết định vì `day_plan` ấn định món | **Đúng một nửa — phải sửa** | Ở live v2 người chơi **có** chọn thực đơn: `select_menu` (`chonoi/sim/quan.py:271–282`), `POST /menu` (`chonoi/live.py:641–643`), `continue_phase` bắt buộc chọn trước khi mở ca (`live.py:497–517`), và `select_menu` **ghi đè** `plan_dishes` (`quan.py:282`). `day_plan` (`game.contract.json:385–454`, `DaySim._plan_for` `chonoi/sim/day.py:156–165`) chỉ còn là bộ lọc headless (`day.py:241–247`) và nguồn Món hẹn (`live.py:317–322`). Vấn đề thật: **lựa chọn tồn tại nhưng chỉ có một đáp án tốt** — chỉ món có ≥1 suất nguyên liệu mới chọn được (`quan.py:276–278`), khách chỉ gọi trong menu, và 4 bàn / 2 bếp / khách 15 s / kiên nhẫn 60 s cho ra một thứ tự tối ưu. |
| 3 | Khách không khác nhau | **Đúng** | `patience_s` 60 cho mọi khách (`game.contract.json:318`); `_spawn_customer` (`quan.py:690–788`) chỉ khác nhau ở đơn vị món và bonus của 2 khách quen Chú Bảy (+10 s) / Dì Sáu (+15 s) (`live-features.json:23–26`), cộng `order_style` quick/profit đổi cách chọn món. Không kiểu khách nào đổi nhịp tới, thời gian chiếm bàn, giá hay hành vi. 4 bàn, 2 bếp (`contract:259–304`), `carry_limit` 1 (`contract:321`), quầy 2 ô (`live-features.json:30`). |
| 4 | Hai pha gần như rời nhau | **Đúng**, có 3 cầu mảnh | Cầu hiện có: (a) giỏ → kho (`day.py:255–265`), (b) tiền → nâng cấp shop (`chonoi/sim/shop.py:55–86`, `day.py:178–189`), (c) Món hẹn cố định theo ngày từ `live-features.json:33–42`, trạng thái tính lúc mở ca (`live.py:307–343`). **Không có gì ở ca tối đổi được buổi sáng hôm sau**, và không có gì ở buổi sáng đổi được tập khách ca tối ngoài chuyện "kho có đủ không". |
| 5 | Nâng cấp chỉ là hệ số | **Đúng**, và còn tệ hơn: có một lựa chọn bị code tự quyết | Oxy +15/+30 s (`contract:458–468`), Máu +1/+2 (`contract:470–481`), giỏ 16 ô (`live-features.json:15`), thùng lạnh 4 ô hao ×0.5 (`16`, `19`), bếp B1 nấu ×0.8 (`17`, `20`), đệm T1 +10 s (`31`). Không cái nào thêm động từ hay quyết định. Thùng lạnh gần nhất với một quyết định ("giữ lạnh món nào"), nhưng **code tự chọn 4 cá thể id nhỏ nhất**: `_decay_stock` (`quan.py:584–621`, dòng `cooled = {item["id"] for item in sort_by_id(self.stock)[:slots]}`). Người chơi không chọn. |
| 6 | Thời gian chết | **Đúng**, nhưng nguyên nhân chính là *thiếu việc có ích*, không chỉ *thiếu nút bấm* | `cook_s` 3–12 s = 180–720 tick (`contract:331–384`); `eat_s` 10 s (`319`); khách cách nhau 15 s (`306`); kiên nhẫn 60 s (`318`); đi bộ 4.0 trên phòng 16×10 (`242–256`) nên băng phòng ~4 s. Với `carry_limit` 1 và 2 bếp, người chơi thường đứng chờ nồi hoặc chờ khách. |

### 1.1. Tám điều brief bỏ sót

1. **Độ tươi đang là đồng hồ ẩn, không phải quyết định.** Giỏ hao 0.5/s (`contract:13–18`, `chonoi/sim/freshness.py:139–155`): món bắt ở giây 0 còn 10 điểm tươi khi hết 180 s → dưới ngưỡng ươn 30. Vậy game **âm thầm ép** chuyến đi ngắn, nhưng vì mọi món hao như nhau nên không có lựa chọn "giữ món nào". Ở quán hao 0.25/s → 280 s mới ươn, dài hơn ca 180 s, nên độ tươi **gần như không bao giờ cắn** trong ca tối.
2. **Cấu trúc độ sâu–loài đã là một thang rủi ro nhưng chưa ai dùng.** `fish_depths`: cá linh 3–12, cá lóc 8–20, cá kèo 22–28 (`contract:139–152`). Đi sâu chỉ để có loài, không có phần thưởng riêng; oxy tiêu đều.
3. **Giỏ không bao giờ là ràng buộc.** Giỏ 12 ô (`contract:48`) trong khi nhu cầu ngày 1 là 3 cá lóc + 6 bông súng = 9 món (`contract:385–395`). Chuyến đi không phải bài toán xếp đồ.
4. **Live bắt 1 con/cú** (`live-features.json:29`, `chonoi/rulesets.py:50`), nên ngày 1 cần 3 cú bắt cá lóc ở độ sâu 8–20: chi phí là **di chuyển**, không phải kỹ năng.
5. **Shop là menu 10 s với 2 nâng cấp gốc** (`contract:455–483`, `shop.py:37`), không có lý do ghé ngoài tiêu tiền.
6. **Tuyến sâu là quyết định duy nhất của buổi sáng, và chỉ một lần.** `route_choices` (`contract:52–71`), áp ở `begin` (`live.py:480–496`): tốn 8 s oxy, xuất phát ở [44,10].
7. **Thất bại không có răng.** Ngất mất giỏ (`gather.py:256–264`) nhưng ngày vẫn chạy bằng cháo dự phòng (`contract:329`), uy tín chỉ −0.5 mỗi khách bỏ đi (`contract:325`). Thất bại là mất điểm, không phải đổi kế hoạch.
8. **Không có ký ức.** `day_results` chỉ nuôi thoại (`live.py:190–200`); game không nhớ hôm qua bán món gì, phục vụ ai, đi tuyến nào.

---

## 2. Ba hướng khác nhau về bản chất

Ba hướng dưới đây khác nhau ở **loại kỹ năng** mà người chơi phải dùng: tay (A), đầu (B), tim (C). Không phải ba bản vá cùng loại.

| | **A. Đọc nước** (kỹ năng thực thi) | **B. Đơn hẹn & Dấu nước** (cam kết/kinh tế) — **CHỌN** | **C. Người quen trên sông** (quan hệ/truyện) |
|---|---|---|---|
| Ý tưởng cốt lõi | Biến cả hai pha thành game kỹ năng: bắt cá 2 bước (ngắm/thả lưới có cửa sổ), cá có 3 kiểu hành vi đọc được, nước chảy đổi bản đồ mỗi ngày; nấu có canh lửa cho mọi món nướng, bưng 2 món có thanh thăng bằng. | Đầu ngày nhận **đơn hẹn cụ thể** (món, suất, độ tươi, cửa sổ giao, cọc, phạt). Buổi sáng săn đúng mục tiêu theo **dấu nước** mỗi ngày. Ca tối giao đơn cho khách thật, cạnh tranh khách vãng lai, được phép phá đơn để cứu ca. | 3 nhân vật quen có cung 3 bước qua nhiều ngày; mỗi bước mở một luật mới (Chú Bảy dạy nướng → mở canh lửa; Dì Sáu đòi món cần nguyên liệu chỉ có khi nước lớn). Sông có mùa; khách nhớ mặt. |
| Sửa triệu chứng nào | #1, #3, #6 | #1, #2, #3, #4, #5, #6 | #3, #4, #6 (một phần), không sửa #1 |
| Chi phí | **L**: động từ mới, hoạt ảnh mới, âm mới, cân bằng cảm giác, rất nhiều playtest | **M**: tái dùng Món hẹn, khách quen, độ tươi, thùng lạnh, ghe chợ; thêm 2 module nhỏ + luật trong 2 sim có sẵn | **M–L**: nặng nội dung (thoại, chân dung, điều kiện), hệ thống vẫn nông nếu chỉ đổi thoại |
| Rủi ro | Phụ thuộc cảm giác; dễ gây ức chế; chi phí UI/asset lớn; nếu playtest không vui thì mất nhiều công | Dễ thành bảng tính nếu phản hồi yếu; cần HUD rõ; phải cân cọc/phạt kỹ | Nội dung nhiều, cơ chế có thể không sâu; khó đo "vui" bằng test |
| Tái dùng được gì | `alert_fish`, cửa sổ canh lửa `fire.window_ticks`, con nước lớn `high-tide.json`, quầy | `special_order`, `guests`, `freshness.py`, `cooler`, `high-tide.json` (ghe chợ), `checkpoint.py`, `day_plan` | `guests`, `vision-story.json`, `day_results` |

**Vì sao chọn B:** nó sửa nhiều triệu chứng nhất trên mỗi đồng công, dùng lại đúng những thứ dự án đã có (Món hẹn là mầm của đơn hẹn; khách quen là mầm của khách theo đơn; độ tươi là mầm của yêu cầu tươi; thùng lạnh là mầm của "giữ món nào"), và **không thêm động từ mới** nên không phá cảm giác điều khiển hiện tại. A và C có thể ghép sau như lớp trang trí cho B (A cho cú bắt, C cho khách quen), nhưng một mình chúng không nối được hai pha.

---

## 3. Hướng chọn — cơ chế cụ thể

Tên nội bộ: **"Đơn hẹn & Dấu nước"**. Người chơi là Út Vy, Bà Tư môi giới đơn.

### 3.1. Cơ chế 1 — Bảng hẹn (đầu ngày, trước khi xuống sông)

**Động từ:** nhận / từ chối từng đơn (click hoặc phím 1/2/3, `POST /commitment`).

**Thông tin người chơi thấy trên thẻ đơn:**
- Món + hình, số suất.
- Nguyên liệu cần (suy từ công thức) và số còn thiếu so với giỏ hiện tại.
- **Độ tươi tối thiểu lúc giao** (`fresh_min`).
- **Cửa sổ giao** trong ca tối: sớm (10–25 s), giữa (40–65 s), muộn (90–120 s).
- Tiền công, **tiền cọc** (trả ngay khi nhận), **tiền phạt** (nếu trễ).
- Ba biểu tượng **dấu nước** của ngày (mục 3.2) để tự đánh giá khả thi.

**Luật sinh bảng hẹn (tất định):** `Streams.get(f"commitments:{day}")`. Mỗi ngày sinh `board_size` 3 đơn. Món ứng viên = món trong menu mà **mọi loại nguyên liệu đều lấy được hôm nay** (loại có trong `fish_depths` hoặc `nodes`), trọng số ×2 cho món dùng loại nguyên liệu là dấu nước chủ đạo. Luôn có đúng 1 đơn "gắng" dùng loại không chủ đạo để tạo lựa chọn. Hạng đơn theo uy tín:

| Hạng | Uy tín | Suất | `fresh_min` | Hệ số công | Cọc | Phạt | Cửa sổ |
|---|---|---|---|---|---|---|---|
| 1 | ≥ 0 | 1–2 | 45 | ×1.15 | 30% | 50% | cả ba |
| 2 | ≥ 3.5 | 2–3 | 55 | ×1.35 | 35% | 60% | giữa/muộn |
| 3 | ≥ 4.2 | 3–4 | 65 | ×1.60 | 40% | 70% | giữa/muộn |

**Quyết định:** nhận đơn nào trong 3, tối đa `max_commitments` = 2 (3 nếu mua `contract_book`). **Cái giá chọn sai:** nhận đơn bất khả thi → mất cọc và phạt tối đa 70% công; nhận quá nhiều → không đủ 2 bếp/1 tay để giao đúng cửa sổ.

**Ví dụ số (ngày 1, uy tín 3.0 → hạng 1):**
- `ca_loc_nuong_trui` (giá 60) ×1 suất: công 69, cọc 20, phạt 34.
- `goi_bong_sung` (giá 40) ×2 suất: công 92, cọc 27, phạt 46.
- Một khách vãng lai cùng món trả 60 + boa 12 = 72. Vậy đơn hẹn **thắng** khách vãng lai khi giao được (89 so với 72) — nên "phá đơn" chỉ hợp lý khi đơn đã không cứu được (mục 3.3).

**Phản hồi:** thẻ lật + tiếng đóng dấu "Nhận" màu mực đỏ; tiếng đồng xu khi nhận cọc; thẻ bị từ chối trượt khỏi bảng lúc bấm Bắt đầu.

### 3.2. Cơ chế 2 — Dấu nước & cửa sổ bắt (buổi sáng)

**Dấu nước:** mỗi ngày 3 vùng (tái dùng `vision.regions`: ven bến x15/d7, lạch lau x47/d16, gốc cây chìm x78/d24 — `live-features.json:9–13`) nhận một **kiểu dấu** từ `Streams.get(f"signs:{day}")`:

| Kiểu dấu | Tác dụng (dữ liệu) | Người chơi học được |
|---|---|---|
| `dan_dong` (đàn đông) | +2 cá đầu ca ở vùng, trọng số sinh ×2.0, cá đổi hướng nhanh hơn ×0.75 | Bắt nhanh, nhiều cá, nhưng cá khó theo |
| `ca_lang` (cá lặng) | −1 cá, cửa sổ bắt ×1.5, bán kính phát hiện ×0.8 | Bắt chậm, chắc ăn |
| `nuoc_duc` (nước đục) | Chỉ thấy cá trong 4 đơn vị, sản lượng +1/con | Rủi ro mò, nhưng lời hơn |

Dấu nước hiện trên bảng hẹn (3 biểu tượng) và trong sông (bọt, lau lay, màu nước). Đây là **thông tin để chọn vùng**, thay cho tuyến sâu/bờ chỉ chọn một lần.

**Hành vi cá (mở rộng `alert_fish` cho mọi loài, `fish.py:128–145`):** mỗi loài có `notice_radius` / `warning_ticks` / `flee_ticks` / tốc độ riêng trong dữ liệu. Chuỗi trạng thái: `calm → notice → flee → calm`. Cá lóc nhạy nhất (báo 40 tick), cá kèo chậm nhất.

**Cửa sổ bắt (vẫn một phím `catch`):**
- Khi cá gần nhất vào `catch_radius` 2.0 **và** đang `calm`, mở cửa sổ `strike.window_ticks` = 21 tick (0.35 s). Ngày 1 nhân đôi cửa sổ (`day1_window_mult` 2.0) để dạy.
- Bấm trong cửa sổ → bắt như hiện tại.
- Bấm ngoài cửa sổ → `strike_miss`: cá vào `flee` 90 tick (1.5 s) ở ×1.6 tốc độ, và **tiếng động** làm mọi cá trong `noise_radius` 3.0 vào `flee` 45 tick. Cá không mất, chỉ khó bắt hơn.
- **Tiếp cận chậm:** bơi với độ lớn `move` < 0.5 ("lặn nhẹ") không kích hoạt `notice`; bơi hết tốc trong `notice_radius` 4.0 thì cá bỏ chạy trước khi vào tầm.

**Quyết định:** đi vùng nào theo dấu nước và đơn đã nhận; bắt con nào (chọn gần nhất theo `id_key` như hiện tại, nhưng giờ có thể chờ con đúng loài); bấm lúc nào; bơi nhanh hay chậm. **Cái giá sai:** bắt trượt → mất 1.5 s + xua cá xung quanh; tiếp cận ồn → cá chạy, tốn oxy đuổi; đi sai vùng → không đủ nguyên liệu cho đơn, mất cọc.

**Phản hồi:** viền cá sáng lên trong cửa sổ; tiếng "plip" ngắn; bắt trượt dùng hiệu ứng `catch_missed` đã có (90 ms, không rung — Phase 1); cá bỏ chạy để lại vệt bọt.

**Tất định:** cửa sổ tính bằng tick, không dùng RNG; hành vi cá không dùng RNG (hướng tính bằng `atan2`).

### 3.3. Cơ chế 3 — Đơn hẹn thành khách thật (ca tối)

**Biến đơn thành khách:** đầu ca, mỗi đơn đã nhận sinh một khách đặc biệt:
- Tới đúng cửa sổ (`slots` trong dữ liệu: sớm 600–1500 tick, giữa 2400–3900, muộn 5400–7200 trên ca 10800 tick).
- Món cố định, không gọi món khác; **giữ nguyên liệu trước** (tái dùng logic `special_order` trong `_available`, `quan.py:555–583`, mở rộng thành danh sách).
- Kiên nhẫn `commitment_patience_s` 45 s (ngắn hơn khách thường 60 s).
- **Độ tươi lúc giao:** món phải có `min_fresh` ≥ `fresh_min` của đơn. Ghi `min_fresh` của các cá thể đã dùng vào món lúc `start_cooking` (`quan.py:219–236` đã có `event_items` chứa nguyên liệu đã dùng).
- Giao trong cửa sổ → công đầy đủ + cọc đã nhận. Giao trễ nhưng trước khi bỏ đi → công ×`late_ratio` 0.7.
- Bỏ đi → `commitment_missed`: phạt, uy tín −0.5, **mai bảng hẹn còn 2 đơn**.
- Giao món ươn → khách từ chối (`commitment_rejected`): phạt ×0.5, uy tín −0.25, đơn thành bỏ lỡ.

**Cạnh tranh khách vãng lai:** khách vãng lai vẫn tới mỗi 15 s và **không** được dùng nguyên liệu đơn hẹn đang giữ. Người chơi có thể **nhả hàng** (`POST /commitment` choice `release`): nguyên liệu về kho chung để bán cho khách vãng lai, đơn thành `broken`: mất cọc (đã nhận nên cuối ngày là âm), uy tín −0.75, mai bảng còn 2 đơn. Nhả chỉ nên xảy ra khi đơn đã không cứu được (trễ cửa sổ hoặc ươn) — đúng vai trò "nước cờ cứu ca".

**Quyết định:** nấu đơn nào trước; có nấu trước (pre-cook) đặt quầy 2 ô cho cửa sổ sau không; có nhả đơn để bán khách vãng lai không; dùng cá thể nào cho món nào (cá thể tươi nhất cho đơn có `fresh_min` cao). **Cái giá sai:** trễ cửa sổ → mất 30% công; để ươn → khách từ chối + phạt; nhả sai → mất cọc + uy tín + bảng hẹn co lại.

**Ngân sách độ tươi (số cụ thể):** `fresh = 100 − 0.5·t_sáng − 0.25·t_tối`. Ví dụ đơn `fresh_min` 55, giao ở giây 60 của ca tối → cá phải bắt trước giây 50 của buổi sáng. Đơn `fresh_min` 65 → bắt trước giây 30. Đây là lý do người chơi phải **bắt món của đơn hẹn sau cùng, gần bến**, thay vì nhặt bừa.

### 3.4. Đường tiến trình

| Ngày | Bảng hẹn | Cơ chế mới | Điều người chơi thấy cuối ngày |
|---|---|---|---|
| 1 | 2 đơn hạng 1 | Dấu nước + cửa sổ bắt (cửa sổ ×2) | Tiền cọc, một đơn giao đúng |
| 2 | 3 đơn hạng 1 | Ghe chợ (tái dùng `high-tide.json`) thành đơn hẹn tập thể | Đơn trễ đầu tiên, bảng hẹn co lại |
| 3 | 3 đơn, 1 hạng 2 | `nuoc_duc` xuất hiện | Phải chọn giữa 2 đơn |
| 4 | 3 đơn, 1 hạng 3 | Đơn 2 món, `fresh_min` 65 | Cần thùng lạnh hoặc chuyến ngắn |
| 5 | Buổi chợ đông | 3 đơn + ghe chợ + khách quen | Tổng kết: đơn giao / trễ / phá |

Thất bại không kết thúc chiến dịch: uy tín chạm đáy 0, bảng hẹn co còn 2 đơn, cháo dự phòng vẫn còn (`contract:329`), nên luôn có đường hồi.

---

## 4. Bốn câu hỏi bắt buộc

**Buổi sáng đổi thế nào.** Từ "bơi tới cá, bấm Space" thành "đọc dấu nước, chọn vùng theo đơn đã nhận, tiếp cận chậm, bấm đúng cửa sổ, và về bến đúng lúc để món còn đủ tươi". Quyết định mới: vùng, thứ tự bắt, tốc độ tiếp cận, thời điểm về. Thông tin để quyết: dấu nước (biết trước), đơn hẹn (biết trước), độ tươi từng món trong giỏ (HUD có), oxy. Giá của sai: cá chạy, mất thời gian, nguyên liệu ươn → mất cọc.

**Ca tối đổi thế nào.** Từ "nấu → bưng → dọn theo một thứ tự tối ưu" thành "điều phối 2 cửa sổ giao + khách vãng lai trên 2 bếp, 1 tay, 4 bàn". Quyết định mới: thứ tự nấu, nấu trước cho cửa sổ sau, dùng cá thể nào, nhả đơn nào. Thông tin: thẻ đơn + đồng hồ cửa sổ + `fresh_min` + kho. Giá của sai: trễ (−30% công), ươn (từ chối + phạt), nhả (mất cọc + uy tín).

**Hai pha nối ra sao.** Bảng hẹn là cầu **hai chiều**: nó sinh ra mục tiêu buổi sáng (loại cá, số lượng, độ tươi) và sinh ra khách ca tối (món, cửa sổ, công). Kết quả ca tối quay lại đầu ngày sau qua uy tín → hạng đơn, và qua số đơn bị lỡ → kích thước bảng. Đây là vòng kín đầu tiên của game: hôm nay giao đúng thì mai có đơn lời hơn.

**Qua nhiều ngày ra sao.** Bảng hẹn khó dần theo 3 hạng; dấu nước đổi mỗi ngày nên không có chiến thuật cố định; nâng cấp đổi vai từ "hệ số" thành "chìa khóa": thùng lạnh mở đơn `fresh_min` cao, giỏ 16 mở đơn 3 loại, bếp B1 mở đơn 2 món trong một cửa sổ, `contract_book` mở đơn thứ 3. Ngày 5 là buổi chợ đông dùng hết các cơ chế.

---

## 5. Thay đổi dữ liệu và cấu hình

**Nguyên tắc:** không sửa `game.contract.json` và không sửa `chonoi/live-features.json`. Thêm ruleset mới `chonoi/live-features-v3.json` (`ruleset_version: "cho-noi-v3"`) chứa bản sao `vision` của v2 cộng hai khối mới. Nhờ vậy contract mode và v2 giữ nguyên từng byte, save v2 vẫn mở được.

**Khối mới `commitments`:**

```json
{
  "max_commitments": 2,
  "board_size": 3,
  "tiers": [
    {"min_reputation": 0.0, "portions": [1,2], "fresh_min": 45, "payout_ratio": 1.15,
     "deposit_ratio": 0.30, "penalty_ratio": 0.50, "slots": ["early","mid","late"]},
    {"min_reputation": 3.5, "portions": [2,3], "fresh_min": 55, "payout_ratio": 1.35,
     "deposit_ratio": 0.35, "penalty_ratio": 0.60, "slots": ["mid","late"]},
    {"min_reputation": 4.2, "portions": [3,4], "fresh_min": 65, "payout_ratio": 1.60,
     "deposit_ratio": 0.40, "penalty_ratio": 0.70, "slots": ["mid","late"]}
  ],
  "slots": {"early": [600,1500], "mid": [2400,3900], "late": [5400,7200]},
  "late_ratio": 0.7,
  "commitment_patience_s": 45,
  "miss_reputation_delta": -0.5,
  "break_reputation_delta": -0.75,
  "stale_reputation_delta": -0.25,
  "stale_penalty_ratio": 0.5,
  "board_shrink_on_miss": 1
}
```

**Khối mới `signs` và `strike`:**

```json
{
  "signs": {
    "regions": ["shore","reed","deep"],
    "types": {
      "dan_dong": {"density_bonus": 2, "spawn_weight_mult": 2.0, "turn_ticks_mult": 0.75},
      "ca_lang":  {"density_bonus": -1, "strike_window_mult": 1.5, "notice_radius_mult": 0.8},
      "nuoc_duc": {"vision_radius": 4.0, "yield_bonus": 1, "density_bonus": 0}
    }
  },
  "strike": {"window_ticks": 21, "day1_window_mult": 2.0, "flee_ticks": 90,
             "flee_speed_mult": 1.6, "noise_radius": 3.0, "noise_flee_ticks": 45,
             "slow_move_threshold": 0.5},
  "fish_behavior": {
    "ca_linh": {"notice_radius": 3.0, "warning_ticks": 30, "flee_ticks": 90},
    "ca_loc":  {"notice_radius": 4.0, "warning_ticks": 40, "flee_ticks": 90},
    "ca_keo":  {"notice_radius": 2.5, "warning_ticks": 45, "flee_ticks": 75}
  }
}
```

**Nâng cấp mới trong `shop.upgrades` của v3:** `contract_book` [{level 1, price 220, max_commitments 3}].

**Module đụng tới:**

| Tệp | Việc |
|---|---|
| `chonoi/rulesets.py` | thêm `VERSION_V3`, `apply_commitments(tuning, features)`; `apply_vision` giữ nguyên cho v2 |
| `chonoi/sim/commitments.py` (mới) | sinh bảng hẹn, nhận/từ chối/nhả, xếp cửa sổ, sổ cọc–phạt |
| `chonoi/sim/signs.py` (mới) | sinh dấu nước theo ngày, áp lên `fish_initial` / trọng số sinh / hành vi |
| `chonoi/sim/gather.py` | cửa sổ bắt + `flee`/tiếng động trong `_try_catch` (`351–366`); áp dấu nước khi dựng cá |
| `chonoi/sim/fish.py` | tổng quát hóa `alert_fish` cho mọi loài, thêm trạng thái `flee` |
| `chonoi/sim/quan.py` | khách theo đơn (cửa sổ, món cố định, `fresh_min`, `late_ratio`, từ chối), giữ nguyên liệu, nhả đơn |
| `chonoi/sim/day.py` | mang `commitments` xuyên ngày; sinh bảng ở `_start_day`; truyền qua `_kwargs_for` |
| `chonoi/live.py` | `POST /commitment`, trường snapshot mới, `meta`, payload save |
| `chonoi/checkpoint.py` | payload thêm `commitments`; `SAVE_VERSION` 1 → 2, vẫn đọc được bản 1 khi chạy v2 |
| `chonoi/scenario.py` | whitelist `commitments`, `signs` nếu fixture cần |
| `chonoi/headless.py` | thêm `--ruleset cho-noi-v3` |
| `chonoi/web/index.html`, `chonoi/web/presentation.json` | thẻ đơn, nhãn "đơn hẹn" trên bàn, đồng hồ cửa sổ, viền cá, dải HUD đơn |

**Sự kiện mới (chỉ phát ở v3, additive):** `commitment_offered`, `commitment_accepted`, `commitment_declined`, `commitment_ready`, `commitment_served`, `commitment_missed`, `commitment_rejected`, `commitment_broken`, `strike_hit`, `strike_miss`, `fish_fled`, `sign_scouted`.

**Trường snapshot mới:** `board[]`, `commitments[]` (mỗi đơn: `dish`, `portions_left`, `fresh_min`, `slot`, `payout`, `deposit`, `penalty`, `status`), `signs[]`, `strike` (`open`, `ticks_left`). UI hiện tại tự bỏ qua trường lạ nên không vỡ.

---

## 6. Kiểm thử tất định cần viết

1. `test_commitment_board_deterministic` — cùng seed+ngày → bảng hẹn giống hệt (so JSON); seed khác → khác; không đơn nào chứa loại nguyên liệu không lấy được hôm đó; hạng khớp uy tín.
2. `test_commitment_ledger_idempotent` — nhận → tiền + cọc; giao → tiền + công; gửi lặp cùng `X-Chonoi-Action` không cộng hai lần (tái dùng dedup ở `live.py:595–605`); trễ → −phạt; so ví với sổ tay.
3. `test_strike_window` — input kịch bản: bấm trong cửa sổ → `fish_caught`; bấm lệch 1 tick → `strike_miss` + `fish_fled`, không bắt; chạy hai lần → cùng byte.
4. `test_signs_change_spawns` — seed S, ngày D, dấu `dan_dong` → số cá/trọng số đúng số kỳ vọng; `ca_lang` → cửa sổ ×1.5; chứng minh luồng `fish_turn` không bị đổi thứ tự tiêu thụ.
5. `test_fresh_min_rejects_stale` — cá thể tươi 40 (< 55) giao cho đơn hạng 2 → `commitment_rejected`, không tiền, có phạt; tươi 65 → giao được.
6. `test_phase_bridge` — nhận đơn lúc sáng → ca tối có khách đơn đúng món/suất/cửa sổ; thiếu nguyên liệu → `commitment_missed` lúc mở ca + phạt; mai bảng còn 2 đơn.
7. `test_break_commitment` — nhả hàng cho khách vãng lai → `commitment_broken`, khách vãng lai trả tiền, cọc mất, uy tín −0.75, mai bảng −1.
8. `test_v3_determinism_bytes` — hai lần `--ruleset cho-noi-v3 --mode day --seed 1 --days 5` → giống hệt từng byte.
9. `test_contract_and_v2_unchanged` — golden file cho contract/v2 ở gather/quan/day giống hệt baseline trước khi sửa (lưu ở `tests/fixtures/golden/`).
10. `test_checkpoint_v3` — lưu/khôi phục v3 ở ranh giới pha → cùng trạng thái; save v2 dưới v3 → lỗi rõ; save v3 dưới v2 → lỗi rõ.
11. `test_no_dead_time` — bench/soak đo tick không có hành động hợp lệ (không khách chờ, không nồi chín, không cửa sổ đơn); mục tiêu < 20% ca, đo bằng bot kịch bản.

Chạy thêm `bash .agents/skills/pre-push-check/check.sh` sau mỗi bước; riêng bước đụng checkpoint thì chạy `python3 -m unittest discover -s tests -p test_vision_campaign.py -v`.

---

## 7. Thứ tự triển khai

| Bước | Nội dung | Công sức | Tiêu chí đạt |
|---|---|---|---|
| 1 | Đường ống: file v3, `rulesets.VERSION_V3`, `--ruleset`, đường save riêng, module rỗng | S (0.5–1 ngày) | `--ruleset cho-noi-v3` chạy được; contract và v2 giống hệt baseline từng byte |
| 2 | Bảng hẹn: sinh đơn, nhận/từ chối, sự kiện, snapshot, test 1–2 | M (1–2 ngày) | Bảng tất định; sổ cọc–phạt khớp; UI đọc được JSON |
| 3 | Dấu nước + cửa sổ bắt + `flee`/tiếng động, test 3–4 | M (2–3 ngày) | Test kịch bản bắt đúng/sai qua; tỉ lệ bắt theo vùng khác nhau đo được |
| 4 | Khách theo đơn: cửa sổ, `fresh_min`, `late_ratio`, nhả đơn, test 5–7 | L (2–4 ngày) | Test cầu pha và phá đơn qua; chơi trọn một ngày end-to-end |
| 5 | Tiến trình: hạng đơn, bảng co, ký ức khách, `contract_book`, HUD/âm, playtest | M (2–3 ngày) | Chiến dịch 5 ngày có ít nhất 1 đơn giao và 1 đơn phá; bảng đổi theo kết quả |

Tổng: khoảng 8–13 ngày công. Bước 1–2 có thể chơi thử ngay (bảng hẹn + đơn hẹn tĩnh) trước khi làm bước 3.

---

## 8. Điều sẽ làm hỏng tất định hoặc phá tương thích

1. **Dùng `random` toàn cục hoặc đồng hồ hệ thống** trong module mới → phá byte-identical. Mọi ngẫu nhiên phải qua `Streams` với tên riêng (`commitments:{day}`, `signs:{day}`).
2. **Tiêu thụ luồng có sẵn theo thứ tự mới** (`customer_dish`, `fish_spawn`, `fish_turn`) → đổi chuỗi của v2 và contract. Luồng mới phải là luồng mới.
3. **Lặp set/dict không sắp** → thứ tự sự kiện đổi giữa các lần chạy. Luôn `sorted` hoặc `sort_by_id`.
4. **So sánh độ tươi bằng float** → lệch ngưỡng. Dùng đơn vị nguyên 240 và `spoiled_below_u` (`freshness.py:52`).
5. **Thêm động từ input không đăng ký trong `buttons_for`** (`chonoi/inputs.py:31–33`) → contract v1.1 từ chối. Nếu thêm nút, chỉ mở cho v3.
6. **Thêm khóa scenario không whitelist** (`scenario.py:26–32`) → `BadInput`. Phải thêm vào `GATHER_KEYS` / `DAY_KEYS`.
7. **Đổi nghĩa `day_plan`** → golden headless đổi. Cổng bằng ruleset, không sửa hành vi contract.
8. **Đổi `fish_yield` / `fish_per_catch`** → cân bằng live và test cũ đổi (`rulesets.py:50`).
9. **Đổi hình dạng payload checkpoint mà không tăng `SAVE_VERSION`** (`checkpoint.py:21`) → `pack`/`unpack` đọc nhầm lớp. Tăng lên 2 và giữ reader cho bản 1.
10. **Lưu `commitments` trong `_save_checkpoint` nhưng quên `resume_campaign`** (`live.py:257–290`) → mất đơn khi khôi phục.
11. **UI tự đếm cửa sổ bằng đồng hồ thật** → lệch sim. Cửa sổ phải đọc từ snapshot tick.
12. **Đổi nghĩa trường snapshot cũ** (ví dụ `patience_ticks_left`) → vỡ UI. Chỉ thêm trường mới.
13. **`rules_hash`** (`live.py:89`) tính cả `features` → sửa `live-features.json` làm save cũ không mở được. Vì vậy phải dùng file v3 riêng và đường save riêng.

---

## 9. Phụ lục — bảng số dùng trong thiết kế

| Đại lượng | Giá trị | Nguồn |
|---|---|---|
| Tick | 60/s, ca 180 s = 10800 tick | `contract:12`, `20`, `241` |
| Oxy | 30 s, hồi 6/tick, ngất sau 3 lần ngạt | `contract:44–47` |
| Giỏ | 12 ô (live 16) | `contract:48`, `live-features.json:15` |
| Bắt cá | bán kính 2.0, hồi chiêu 0.5 s | `contract:72–73` |
| Độ tươi | đầu 100, giỏ −0.5/s, quán −0.25/s, ươn < 30 | `contract:13–18` |
| Khách | 4 bàn, 2 bếp, tới mỗi 15 s, kiên nhẫn 60 s, ăn 10 s | `contract:259–319` |
| Boa | 20% nếu kiên nhẫn ≥ 50% | `contract:322–323` |
| Uy tín | 3.0, [0, 5], khách bỏ −0.5 | `contract:325–328` |
| Nấu | 3–12 s | `contract:331–384` |
| Shop | 600 tick, 2 nâng cấp gốc + 4 nâng cấp v2 | `contract:455–483`, `live-features.json:14–18` |
