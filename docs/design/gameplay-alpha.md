# Thiết kế lại vòng chơi — Quán Ăn Chợ Nổi

**Tác giả:** Designer Alpha · **Nhánh:** `design/alpha` · **Ngày:** 28/12/2026
**Phạm vi:** chỉ thiết kế. Không sửa mã, không chạy server live. Mọi số cân bằng dưới đây là **giả thuyết khởi điểm**, phải đo bằng headless + playtest trước khi chốt.

---

## 0. Tóm tắt một trang

Chẩn đoán: vòng chơi hiện tại không thiếu *nội dung*, nó thiếu **quyết định có giá**. Buổi sáng là "nhặt đủ số", ca tối là "giữ nhịp", và hai pha không ràng buộc nhau.

Hướng chọn: **"Chợ nổi giữ chữ"** — biến một ngày thành **một bộ lời hứa**:

1. **Sổ đơn** (sáng sớm): người chơi nhận tối đa 2 đơn hàng có nguyên liệu, tiền công, tiền phạt và hạn giao. Chọn đơn nào là quyết định, chọn sai là mất tiền + uy tín.
2. **Săn có nhịp + chợ tan** (buổi sáng): cá có tín hiệu đọc được và cửa sổ bắt; bắt đúng nhịp cho hàng tươi hơn; thuyền chợ rời bến lúc 150 s nên "thêm một con hay về ngay" thành canh bạc thật.
3. **Ca tối trả nợ** (buổi tối): cầu lớn hơn công suất, ba kiểu khách đọc được bằng mắt, đơn hàng là khách hẹn đến theo giờ. Người chơi phải chọn ai được dùng bếp trước.

Sợi chỉ xuyên suốt: **uy tín** từ chỉ số chết thành tài nguyên thật — nó mở đơn tốt hơn và tăng lượng khách (tiền nhiều hơn, áp lực nhiều hơn).

---

## 1. Chẩn đoán — kiểm chứng bằng mã

### 1.1. Sáu điểm gốc

| # | Nhận định | Kết luận | Dẫn chứng |
|---|---|---|---|
| 1 | Sáng là *nhặt*, không phải *săn* | **Đúng**, và còn tệ hơn: cá có hành vi nhưng luật bắt không đọc hành vi | `chonoi/sim/gather.py:351-366` (`_try_catch`) chỉ kiểm hồi chiêu, mặt nước, bán kính; chọn cá gần nhất theo `_nearest_in_radius` (`gather.py:323-334`). Bán kính 2.0, hồi chiêu 0.5 s (`game.contract.json:72-73`). `alert_fish` (`chonoi/sim/fish.py:128-145`) cho `ca_loc` chuỗi calm→warning→dash, nhưng `_try_catch` **không hề đọc `behavior`** → tín hiệu chỉ để trang trí. Cá đổi hướng ngẫu nhiên mỗi 120 tick (`fish.py:54-55`), bơi 1.5 (`game.contract.json:130`). |
| 2 | Ca tối ấn định món, không có đánh đổi | **Đúng một phần** — cần sửa | Headless/contract: `tuning.day_plan` ấn định món từng ngày (`game.contract.json:385-454`, `chonoi/sim/day.py:156-165`). **Nhưng live có chọn thực đơn**: `choose_menu` (`chonoi/live.py:389-394`) → `select_menu` (`chonoi/sim/quan.py:271-282`), tối đa 3 ô (`live-features.json:4`). Vấn đề là lựa chọn **bị kho quyết định**: chỉ chọn được món đủ ≥1 suất (`menu_options`, `quan.py:265-269`), giá cố định, không có cầu/giá để đánh đổi → bài toán một biến "lời/nguyên liệu". `order_style` quick/profit là công tắc **toàn ca** (`quan.py:752-757`), không phải quyết định từng khách. `day_plan.ingredients` phát ra như mục tiêu (`day.py:165-173`) nhưng không được cưỡng chế ở đâu; nó chỉ được kiểm chính tả (`chonoi/contract.py:154-156`). |
| 3 | Khách không khác nhau | **Đúng** | `patience_s` 60 cho mọi khách (`game.contract.json:318`); chỉ khác nhờ đệm T1 +10 s (`live-features.json:31`) và khách quen +10/+15 s (`live-features.json:23-26`). 4 bàn (`game.contract.json:275-304`), 2 bếp (`259-274`), 1 tay (`carry_limit` = 1, `321`, **không dùng ở đâu**). Ước lượng công suất: bếp→bàn xa nhất (2,8)→(13,6) ≈ 11,2 đơn vị, đi 4.0 → 2,8 s/lượt; mỗi khách cần 1 chuyến bưng + 1 chuyến dọn ≈ 8,4 s → ~21 khách/ca. Cầu tối đa: `first_customer_tick` 120, `customer_interval_s` 15 (`305-306`), ca 180 s → 12 khách. **Dư 1,75×** → không có áp lực chọn ai. |
| 4 | Hai pha rời nhau | **Đúng một phần** | Có 3 cầu nối yếu: Món hẹn (`live.py:307-324`), thuyền Dì Sáu ngày 2 (`chonoi/high-tide.json`), độ tươi. Nhưng Món hẹn do **dữ liệu ấn định theo ngày** (`live-features.json:33-42`), không phải do kết quả tối hôm trước → tối không gửi gì ngược lại sáng. |
| 5 | Nâng cấp chỉ là hệ số | **Đúng** | 8 mục, tổng 2.010 tiền: oxygen 200/400, hp 250/500 (`game.contract.json:455-483`), basket 120, cooler 160, stove 180 (`live-features.json:14-18`), seat = 200 (`live.py:61-66`). Không mục nào đổi *cách chơi*. |
| 6 | Thời gian chết | **Đúng** | Nấu 4-12 s (`game.contract.json:331-384`), ăn 10 s (`319`), rau mọc lại 15 s (`51`), cá nghỉ 150 tick (`live-features.json:7`), hồi oxy 5 s (`45`: 1800/6 = 300 tick). Không có quyết định nào trong lúc chờ. |

### 1.2. Những điểm brief bỏ sót

7. **Uy tín là chỉ số chết.** `reputation` chỉ được dùng cho điểm (`chonoi/runner.py:38-39`), cộng khi có boa và trừ khi khách bỏ đi (`quan.py:542`, `684-686`). Nó **không** ảnh hưởng giá, nhịp khách, đơn hàng hay kiên nhẫn. Đây là tài nguyên sẵn có nhất để làm xương sống mà đang bị bỏ phí.

8. **Độ tươi đã tồn tại và đã tự phạt, nhưng vô hình.** Giỏ hao 0.5/s (`game.contract.json:15`, `chonoi/sim/freshness.py:225-241`). Cá bắt ở giây thứ `t` của ca 180 s về bến còn `100 − 0.5×(180−t)`; ươn (<30) nếu `t < 40 s`. Nghĩa là **bất cứ thứ gì bắt trong 40 giây đầu đều hỏng trước khi cập bến**, mà người chơi không thấy gì ngoài sự kiện `spoiled`. Một luật đã có, đang phạt âm thầm, không gắn với quyết định nào.

9. **Thặng dư vô giá trị.** Shop không mua gì (`chonoi/sim/shop.py:11` ghi rõ "out_of_stock dành cho mở rộng Chợ"). Đồ dư chỉ nặng giỏ. Cây nâng cấp 2.010 tiền, một ngày kiếm ~600-1.200 (12 khách × giá 40-200) → **hết tiêu sau 2-3 ngày**, sau đó tiền không còn mục đích.

10. **`carry_limit` và `burn_s` khai báo nhưng không dùng** (`game.contract.json:320-321`; `contract.py:174` chặn `burn_s` khác null). `carry_limit` là chỗ nối sẵn cho nâng cấp "bưng hai món".

11. **Không có tiền buổi sáng.** `GatherSim.money = 0` (`gather.py:105`) và `DaySim.money` chỉ cộng con khi `phase == "quan"` (`day.py:113-118`). Nếu thiết kế mới thêm thu nhập buổi sáng, **phải sửa chỗ bàn giao**, nếu không tiền bốc hơi.

12. **Oxy không ràng buộc đường đi.** Bản đồ x 0-100, d 0-30 (`game.contract.json:21-30`) → chéo ≈ 104 đơn vị. Một hơi 30 s × 4.0 = 120 đơn vị → **bơi hết bản đồ trong một hơi**. Oxy chỉ ràng buộc *số lần lặn*, không ràng buộc *đi đâu*. Đây là lý do "đọc dòng nước, chọn tuyến" không thành quyết định.

13. **`day_plan` là hệ thống treo ở live.** Phát ra như mục tiêu rồi bị `select_menu` ghi đè (`quan.py:281-282`). Một trong hai phải chết hoặc phải được nâng thành thứ có sức nặng.

---

## 2. Ba hướng khác nhau về bản chất

Ba hướng dưới đây khác nhau ở **thứ người chơi tối ưu**, **kiểu thất bại**, và **loại nội dung phải sản xuất**. Không phải ba bản vá của cùng một ý.

### Hướng A — "Thị trường sống" (đầu cơ)

**Ý tưởng cốt lõi:** giá và cầu biến động mỗi ngày, loan báo bằng tin đồn buổi sáng (Bà Tư, bạn hàng). Người chơi *đầu cơ*: đoán món nào đắt, săn nguyên liệu cho món đó. Buổi tối có **co giãn giá**: bán cùng một món nhiều lần thì giá tụt; đa dạng thì thưởng. Tiền là thứ duy nhất được tối ưu.

- **Sửa triệu chứng:** #2 (không chọn bán gì), #4 (hai pha rời), #5 (tiến trình), một phần #6.
- **Chi phí:** **L**. Cần bảng giá động, tin đồn, UI so sánh, và phá vỡ giả định "giá món cố định" trong `menu` (`game.contract.json:331-384`) — đụng cả `score`, `paid`, `base_price`, và mọi test cân bằng.
- **Rủi ro:** cảm giác "bảng tính"; người chơi mới không đọc nổi vì sao hôm nay cá rẻ; tất định khó giữ nếu giá phụ thuộc lịch sử bán (phải lưu chuỗi, phải qua `Streams`).
- **Tái dùng:** `menu`/giá, `day_plan` (thành dự báo cầu), Shop (thành nơi bán thặng dư), `paid`.

### Hướng B — "Tay nghề dưới nước" (thực thi)

**Ý tưởng cốt lõi:** buổi sáng thành game kỹ năng (cá có hành vi đọc được, canh nhịp, dòng chảy, thể lực); buổi tối thành game nhịp (nấu nhiều bước, bày đĩa, bưng hai tay). Người chơi tối ưu *độ chính xác dưới áp lực*.

- **Sửa triệu chứng:** #1, #3, #6.
- **Chi phí:** **L**, chủ yếu ở tầng web (hoạt ảnh, cảm giác, âm) + cân bằng độ khó. Sim đã tick 60 Hz nên làm được, nhưng tốn animation/atlas.
- **Rủi ro:** khó/trợ năng; và **không thêm quyết định**, chỉ thêm thực thi — chủ dự án than "chán" (thiếu quyết định), không than "dễ".
- **Tái dùng:** `fish.py` (đã có `alert_fish`), `quan.py` (canh lửa đã có `fire_due`), toàn bộ tầng feedback Phase 1.

### Hướng C — "Chợ nổi giữ chữ" (cam kết & uy tín)

**Ý tưởng cốt lõi:** một ngày là **một bộ lời hứa**. Sáng sớm nhận đơn; buổi sáng săn đúng thứ đã hứa; buổi tối trả nợ; uy tín là vốn liếng quyết định ngày mai ai dám đặt hàng. Người chơi tối ưu *chữ tín*, không chỉ tiền.

- **Sửa triệu chứng:** #2, #3, #4, #5, một phần #1 và #6.
- **Chi phí:** **M**. Tái dùng `special_order` (đã có đủ máy trạng thái), `guests`, `reputation`, `day_plan`, `tide`/`boat` (`high-tide.json`), `freshness`, `shop`.
- **Rủi ro:** cần nội dung (thẻ đơn, thoại); refactor `special_order` đơn→danh sách; đổi dữ liệu làm hỏng `rules_hash` của checkpoint (mục 8).
- **Tái dùng:** nhiều nhất trong ba hướng, và không phá giả định giá cố định.

### Chọn hướng nào

**Chọn C.** Lý do:

1. Nó là hướng duy nhất sửa **cả hai** gốc bệnh: pha rời nhau (#4) và uy tín chết (#7). A sửa #4 bằng giá, B không sửa #4.
2. Tái dùng nhiều mã nhất (`special_order`, `guests`, `tide`, `freshness`), đúng ràng buộc "không viết lại sim".
3. Giữ giá món cố định → không đụng `score`, `paid`, `base_price`, không phá test cân bằng.
4. Tất định dễ giữ: đơn hàng là **bảng dữ liệu có tác giả** (như `vision.guests`), không cần RNG cho nội dung; RNG mới chỉ dùng cho tín hiệu cá (luồng mới).

C mượn **một** mảnh của B (cửa sổ bắt) vì không có nó thì buổi sáng vẫn là "nhặt" — nhưng đó là mảnh phụ, không phải lõi. C không mượn gì của A.

---

## 3. Hướng chọn — cơ chế cụ thể

### 3.0. Nguyên tắc

- Mỗi cơ chế phải trả lời được: **quyết định gì / dựa trên thông tin gì / chọn sai thì mất gì**.
- Không thêm pha mới vào máy trạng thái `gather → quan → shop` (`day.py:3-4`). Sổ đơn là quyết định **trước khi xuống sông**, dùng đúng chỗ `choose_special_order` và `select_route` đang đứng (`live.py:381-387`, `471-478`).
- Mọi số nằm trong dữ liệu; mọi ngẫu nhiên qua `Streams` (`chonoi/rng.py:15-19`).

### 3.1. Vòng lặp mới

```
Sáng sớm  : 3 thẻ đơn → nhận ≤2 → chọn tuyến
Sáng      : săn theo đơn (tín hiệu + cửa sổ bắt) → chợ tan 150 s → cập bến
Bến       : nhìn kho thật, đủ/thiếu từng đơn → (tuỳ chọn) bán thặng dư cho thuyền chợ
Tối       : chọn thực đơn (đơn hàng tự vào thực đơn) → khách lẻ + khách hẹn → triage
Đêm       : trả đơn / trượt đơn → uy tín → Shop mua năng lực mới
```

### 3.2. C1 — Sổ đơn (Order book)

**Động từ:** nhận / bỏ đơn (trước khi xuống sông).

**Dữ liệu:** 3 thẻ đơn mỗi ngày, có tác giả, lọc theo `min_rep` và `from_day`. Không dùng RNG cho nội dung → tất định và viết kịch bản được.

**Cách một đơn chạy:** đơn = `{dish, portions, buyer, hint, tier, min_rep}`. Khi nhận, đơn **nở thành `portions` khách hẹn**: mỗi suất là một khách đến vào tick `order_first_tick + k × order_gap` (mặc định 600 + k×900, tức 10 s + k×15 s). Mỗi suất trả `floor(price × payout_ratio)`; trượt một suất trả `floor(price × penalty_ratio)` và mất uy tín.

**Vì sao là quyết định:**

| | Nội dung |
|---|---|
| **Quyết định** | Nhận 2 trong 3 đơn nào (hoặc 1, hoặc 0). |
| **Thông tin** | Món, số suất, nguyên liệu + **gợi ý vùng/độ sâu**, tiền công, tiền phạt, tên người mua, và kho còn lại từ hôm qua (kèm độ tươi). |
| **Cái giá chọn sai** | Nhận hai đơn cùng cần `ca_loc` (vùng sâu 8-20, có cá sấu) → hoặc bỏ 1 đơn (−tiền phạt, −0.5 uy tín/suất) hoặc ở dưới nước tới 150 s → mất thuyền chợ + hàng nguội. |

**Xung đột nguyên liệu là có tác giả, không ngẫu nhiên.** Ví dụ ngày 3: `canh_chua_ca_loc` (ca_loc 1 + bong_dien_dien 1) và `ca_loc_nuong_trui` (ca_loc 1) — cùng cần cá lóc.

**Bảng đơn khởi điểm** (số là giả thuyết; `payout_ratio` 1.25, `penalty_ratio` 1.0):

| Ngày | Tier | Đơn | Suất | Nguyên liệu | Công | Phạt/suất |
|---|---|---|---|---|---|---|
| 1 | 1 | goi_bong_sung | 3 | bong_sung 6 | 50/suất | 40 |
| 1 | 1 | ca_keo_nuong | 2 | ca_keo 4 (đáy bùn 22-28) | 87/suất | 70 |
| 1 | 1 | ca_loc_nuong_trui | 2 | ca_loc 2 (gốc cây chìm 8-20) | 75/suất | 60 |
| 2 | 1-2 | ca_keo_nuong | 3 | ca_keo 6 (thủy triều) | 87/suất | 70 |
| 2 | 2 | canh_chua_ca_loc | 2 | ca_loc 2 + bong_dien_dien 2 | 112/suất | 90 |
| 3 | 2 | lau_ca_linh_dien_dien | 1 | ca_linh 3 + bong_dien_dien 1 | 150 | 120 |
| 3 | 2 | ca_loc_nuong_trui | 3 | ca_loc 3 | 75/suất | 60 |
| 4 | 3 | lau_mam | 1 | ca_linh 2 + ca_keo 1 + keo_neo 1 + bong_dien_dien 1 | 250 | 200 |
| 5 | 3 | lau_mam | 2 | (như trên) ×2 | 250/suất | 200 |

Số đơn được nhận: **1 ở ngày 1, 2 từ ngày 2** (`orders.slots_by_day`). Ngày 1 chỉ 1 đơn để dạy vòng "nhận → săn → giao", không dạy bằng lời.

### 3.3. C2 — Săn có nhịp + chợ tan

Ba mảnh, đều dữ liệu hoá, đều tái dùng mã có sẵn.

**(a) Cửa sổ bắt (grip window) — kỹ năng → độ tươi**

Mỗi loài có chuỗi trạng thái đọc được, mở rộng từ `alert_fish` (`fish.py:128-145`) cho cả 3 loài:

```
calm → tell (tín hiệu: gợn nước / cá khựng lại / bùn bật lên) → grip (cửa sổ bắt) → dash (không bắt được) → rest → calm
```

Luật bắt (`_try_catch`, `gather.py:351-366`):

| Bắt lúc | Kết quả | Độ tươi |
|---|---|---|
| `grip` | `fish_caught` | **100** |
| `calm` / `rest` | `fish_caught` (vẫn được, cho người mới) | **70** |
| `tell` | `fish_caught` | 70 |
| `dash` | `catch_missed` reason `late`, **oxy −1 s** | — |

Nghĩa là: không có cửa sổ nào làm người mới thất bại cứng, nhưng **canh đúng nhịp thì hàng tươi hơn 30 điểm** — và độ tươi quyết định tiền (mục 3.5). Bấm bừa khi cá đang lao thì mất oxy.

**(b) Chợ tan (market close) — canh bạc "thêm một con hay về ngay"**

Thuyền chợ ghé bến từ `market_arrival` 3600 (60 s) tới `market_departure` 9000 (150 s), dùng đúng khuôn `tide`/`boat_pos` của `high-tide.json`.

- Cập bến **trong cửa sổ**: bán được **thặng dư** (phần không bị đơn giữ chỗ) theo bảng `market_price` (ca_loc 30, ca_keo 25, ca_linh 15, bong_sung 10, bong_dien_dien 12, keo_neo 10).
- Cập bến **sau 150 s**: không bán được; vẫn kết thúc buổi, vẫn giữ hàng cho tối.

Vì sao là quyết định: bán ở bến là **tiền chắc, giá thấp**; giữ cho tối là **giá 100% nhưng phải có khách gọi và phải có công suất bếp**. Ở lại săn thêm thì mất cả hai, cộng thêm hàng nguội (0.5/s).

**(c) Oxy là ngân sách thời gian, không phải đồng hồ treo**

Chỉ đổi dữ liệu: `oxygen_refill_per_tick` 6 → **3** (hồi đầy 1800 đơn vị mất 600 tick = 10 s thay vì 5 s). Giữ `oxygen_max_s` 30, `hp_max` 3, `choke_interval_ticks` 60.

Hệ quả: một chu kỳ lặn = 30 s dưới nước + 10 s nổi = 40 s; ca 180 s → **4,5 chu kỳ**. Nổi lên trở thành chi phí thật, và mốc chợ tan 150 s cắt ngang chu kỳ thứ tư → "đi thêm một chuyến hay về kịp thuyền" là câu hỏi có giá.

### 3.4. C3 — Ca tối trả nợ (Triage)

**(a) Cầu lớn hơn công suất.** Chỉ đổi dữ liệu: `customer_interval_s` 15 → **8**, `eat_s` 10 → **6**, `patience_s` 60 → **45**, `left_reputation_delta` −0.5 → **−0.1** (khách lẻ bỏ đi không nên là án tử; trượt đơn mới nặng). Cộng 2-3 khách hẹn → cầu ~24-25/ca so với công suất ~21 → **buộc phải bỏ ai đó**.

**(b) Ba kiểu khách đọc được bằng mắt** (`quan.customer_types`, dữ liệu):

| Kiểu | Dấu hiệu | Kiên nhẫn | Ăn | Món | Boa | Uy tín khi phục vụ |
|---|---|---|---|---|---|---|
| Khách đi chợ | giỏ nhỏ, nhìn giờ | 35 s | 4 s | món nhanh/rẻ | 10% | +0.1 |
| Khách quen | gọi tên Út | 70 s | 12 s | món ưa thích cố định | 25% | +0.3 |
| Khách hẹn | thẻ đơn trên tay | 50 s | 8 s | đúng món trong đơn | 0% | +0.2/suất |

Mỗi kiểu **đổi một lựa chọn**, không chỉ đổi thanh kiên nhẫn: khách đi chợ nhả bàn nhanh (tốt cho thông lượng), khách quen giữ bàn lâu nhưng trả uy tín, khách hẹn trả tiền đơn nhưng trượt là phạt. Vì chỉ có 2 bếp và 1 tay, câu hỏi thật là **cho ai vào bếp trước** — và `cook_choice` (`quan.py:331-350`) đã cho phép chọn bếp + món thủ công trong live, nên không cần động từ mới.

**(c) Uy tín thành tài nguyên thật.**

| Tác dụng | Công thức (dữ liệu) | Ý nghĩa |
|---|---|---|
| Mở tier đơn | `orders.catalog[].min_rep` (3.0 / 3.5 / 4.0) | Uy tín thấp = chỉ còn đơn rẻ |
| Nhịp khách | `interval_eff = 8 − (rep − 3.0) × 1.5` giây | Uy tín cao = đông hơn = nhiều tiền hơn + áp lực hơn |
| Giá khách lẻ | `price × (1 + (rep − 3.0) × 0.05)` | Uy tín cao = bán đắt hơn 10% ở mức 5.0 |

Đây là **hai lưỡi**: uy tín cao vừa là phần thưởng vừa là bản án (đông khách hơn). Người chơi giỏi phải chọn *dừng* nhận đơn để giữ nhịp — một quyết định mới ở tầng chiến lược.

### 3.5. Phản hồi (hình / âm / chữ)

| Cơ chế | Hình | Âm | Chữ |
|---|---|---|---|
| Sổ đơn | 3 thẻ ở màn chợ sớm: icon món, chấm ●●● cho suất, đồng hồ đỏ nếu hạn tối nay, dấu ✓ khi đủ nguyên liệu | tiếng "cạch" khi ghim thẻ, chuông chợ khi thuyền tới | Bà Tư: "Chú Bảy tới tối nay, còn thiếu hai con cá lóc" (sinh từ trạng thái đơn) |
| Tín hiệu cá | gợn nước lan trên con cá (`tell`), viền sáng + cá khựng (`grip`) | tiếng nước nhỏ khi `tell`, "tách" khi vào `grip` | nhãn ngắn "Cá lóc khựng lại!" chỉ ở lần gặp đầu |
| Chợ tan | thuyền chợ tiến vào bến, đếm ngược trên cột bến | tiếng mái chèo + chuông rời bến | "Thuyền chợ còn 30 giây" |
| Trượt đơn | thẻ đơn gạch chéo đỏ | trống dù thấp | "Chú Bảy đi rồi. Mất 120 đồng và một chút uy tín." |
| Uy tín | thanh uy tín có vạch tier; khách mới xuất hiện/không xuất hiện theo tier | nhạc đổi khi lên/xuống tier | "Hàng xóm bắt đầu tin mình" |

**Giá đơn theo chất lượng** (`orders.quality_tiers`): độ tươi trung bình nguyên liệu đã dùng ≥90 → ×1.0, 70-89 → ×0.85, 50-69 → ×0.7, <50 → ×0.5. Đây là sợi dây nối nhịp bắt buổi sáng với tiền buổi tối.

### 3.6. Thất bại và hậu quả

| Thất bại | Tức thời | Ngày sau |
|---|---|---|
| Ngất dưới nước | mất **toàn bộ giỏ** (`gather.py:256-263`) → **đơn tự trượt** | −tiền phạt, −uy tín/suất, mất tier |
| Trượt 1 suất đơn | −tiền phạt, −0.5 uy tín | đơn tier cao hơn biến mất |
| Khách hẹn bỏ đi | −0.1 uy tín (khách lẻ) hoặc −0.5 (khách hẹn) | nhịp khách chậm lại |
| Hàng hỏng | `spoiled`, không nấu được (`quan.py:555-577`) | đơn thiếu nguyên liệu |
| Uy tín sụp < 2.5 | chỉ còn đơn tier 1, khách thưa | phải gây lại bằng món rẻ |

Ngất giờ đây **đắt hơn hẳn**: trước chỉ mất giỏ, giờ còn mất một lời hứa. Đó là hậu quả mà vòng chơi cũ không có.

### 3.7. Đường tiến trình

| Ngày | Dạy gì | Mở khoá | Áp lực |
|---|---|---|---|
| 1 | nhận đơn → săn → giao | 1 đơn, tier 1, không cá sấu | thấp |
| 2 | thủy triều + khách quen | 2 đơn, đàn cá kèo (`high-tide.json`) | trung bình |
| 3 | xung đột nguyên liệu | tier 2 (rep 3.5), cá sấu thứ hai (`from_day: 3`) | cao |
| 4 | triage thật | tier 3 (rep 4.0), `chuong_don` (thấy 2 khách sắp tới) | cao |
| 5 | tổng kết | `lau_mam` 2 suất, kết thúc theo uy tín | đỉnh |

Nâng cấp **đổi cách chơi** (không chỉ hệ số):

| Nâng cấp | Hiệu ứng | Loại |
|---|---|---|
| `chuong_don` | hiện 2 khách sắp tới + món của họ → nấu trước | thông tin |
| `ban_them` | thêm bàn T5 | công suất |
| `quay_ban` (sau) | `carry_limit` 1 → 2 (dùng khóa đã khai báo) | công suất tay |
| `thung_lanh` | giảm hao tươi → **giờ ảnh hưởng tiền** qua tier chất lượng | chất lượng |
| oxygen / hp / basket / stove / seat | giữ nguyên như tier đầu | hệ số |

---

## 4. Bốn câu hỏi bắt buộc

### 4.1. Buổi sáng đổi thế nào

- **Trước khi xuống sông:** 3 thẻ đơn, nhận ≤2, chọn tuyến (bến / luồng sâu). Tuyến giờ có lý do: gợi ý vùng trong thẻ đơn nói nguyên liệu nằm đâu.
- **Trong sông:** cá có `tell` và `grip`; bắt đúng nhịp = hàng tươi 100, bắt lúc cá calm = 70, bắt lúc cá lao = mất 1 s oxy. HUD hiện **thiếu/đủ từng đơn** (không chỉ tổng giỏ).
- **Nổi lên:** tốn 10 s để hồi đầy (thay vì 5 s) → mỗi lần nổi là một khoản chi thời gian.
- **Bến:** 60-150 s có thuyền chợ; cập bến trong cửa sổ thì bán được thặng dư. Sau 150 s thì không.
- **Kết buổi:** giỏ (kèm độ tươi) bàn giao cho tối, như hiện nay (`day.py:255-265`).

### 4.2. Ca tối đổi thế nào

- **Trước ca:** chọn thực đơn ≤3 món như hiện tại, nhưng **món trong đơn tự động vào thực đơn và không chiếm ô** — nếu không, đơn tự trượt ngay từ cửa.
- **Trong ca:** cầu (24-25) > công suất (~21). Ba kiểu khách, ba mức kiên nhẫn/boa/uy tín. Khách hẹn đến theo tick đã hẹn. Người chơi chọn ai vào bếp trước; bỏ ai đó là mất tiền, trượt khách hẹn là mất uy tín.
- **Giá đơn:** `base_price` của món trong đơn nhân với tier chất lượng theo độ tươi trung bình nguyên liệu đã dùng (mục 3.5).
- **Kết ca:** mỗi suất đơn → `order_fulfilled` hoặc `order_missed`; uy tín cập nhật; kết quả vào `day_results` (`live.py:344-379`).

### 4.3. Hai pha nối với nhau ra sao

Bốn sợi dây, ba sợi là mới:

1. **Lời hứa** (mới): đơn nhận buổi sáng = khách hẹn buổi tối = tiền + uy tín ngày mai.
2. **Độ tươi** (mới có sức nặng): nhịp bắt buổi sáng = chất lượng = giá đơn buổi tối.
3. **Thặng dư** (mới): bán chắc ở bến hay giữ cho tối — quyết định phân bổ rủi ro.
4. **Tiền → năng lực** (sửa #5): tiền mua `chuong_don`/`ban_them`, tức mua *thông tin* và *công suất*, không chỉ hệ số.

Và chiều ngược: tối trả đơn → uy tín → **sáng mai nhận được đơn gì**. Đây là mắt xích mà vòng chơi cũ hoàn toàn thiếu.

### 4.4. Qua nhiều ngày ra sao

- Ngày 1-2: học vòng lặp, 1→2 đơn, tier 1.
- Ngày 3: xung đột nguyên liệu + cá sấu thứ hai buộc phải chọn giữa hai đơn.
- Ngày 4-5: tier 3, cầu đỉnh, nâng cấp thông tin/công suất phải đã mua.
- Kết thúc: uy tín ≥ 4.0 → kết tốt; < 2.5 → kết xấu (dùng `ending` trong `chonoi/vision-story.json`).
- Chơi lại: bộ đơn có tác giả + tier theo uy tín tạo đường chơi khác nhau (đơn nào nhận trước).

---

## 5. Thay đổi dữ liệu / cấu hình

**Nguyên tắc tương thích:** toàn bộ gameplay mới nằm trong **ruleset mới `cho-noi-v3`** (`chonoi/live-features-v3.json`), nạp qua `apply_vision` (`chonoi/rulesets.py:59-94`). Như vậy:

- `game.contract.json` **không đổi giá trị** → mode contract byte-identical, test cũ không vỡ.
- `chonoi/live-features.json` **không đổi** → `--ruleset cho-noi-v2` byte-identical.
- `cho-noi-v3` = bản sao v2 + các khối dưới đây.

### 5.1. Khối mới trong `live-features-v3.json`

```json
"ruleset_version": "cho-noi-v3",
"vision": {
  "orders": {
    "slots_by_day": [1, 2, 2, 2, 2],
    "offer_count": 3,
    "payout_ratio": 1.25,
    "penalty_ratio": 1.0,
    "rep_per_portion": 0.2,
    "rep_per_missed": -0.5,
    "first_tick": 600,
    "gap_ticks": 900,
    "quality_tiers": [[90, 1.0], [70, 0.85], [50, 0.7], [0, 0.5]],
    "catalog": [
      {"id": "O1", "from_day": 1, "tier": 1, "min_rep": 0,
       "dish": "goi_bong_sung", "portions": 3, "buyer": "Chú Bảy",
       "hint": "bụi súng ven bờ"}
    ]
  },
  "customer_types": [
    {"id": "di_cho", "patience_s": 35, "eat_s": 4, "tip_rate": 0.10,
     "rep_on_served": 0.1, "sprite": "guest_market", "dish_pool": "fast"},
    {"id": "quen", "patience_s": 70, "eat_s": 12, "tip_rate": 0.25,
     "rep_on_served": 0.3, "sprite": "guest_regular", "dish_pool": "favourite"},
    {"id": "hen", "patience_s": 50, "eat_s": 8, "tip_rate": 0.0,
     "rep_on_served": 0.2, "sprite": "guest_buyer", "dish_pool": "order"}
  ],
  "fish_behavior": {
    "ca_linh": {"notice_radius": 3.5, "tell_ticks": 36, "grip_ticks": 30,
                "dash_ticks": 42, "rest_ticks": 120,
                "calm_speed": 0.7, "dash_speed": 3.6},
    "ca_loc":  {"notice_radius": 4.0, "tell_ticks": 40, "grip_ticks": 30,
                "dash_ticks": 48, "rest_ticks": 150,
                "calm_speed": 0.55, "dash_speed": 4.2},
    "ca_keo":  {"notice_radius": 3.0, "tell_ticks": 30, "grip_ticks": 36,
                "dash_ticks": 36, "rest_ticks": 90,
                "calm_speed": 0.8, "dash_speed": 3.2}
  },
  "market": {
    "arrival_ticks": 3600, "departure_ticks": 9000,
    "boat_pos": [6, 0], "radius": 1.5,
    "price": {"ca_loc": 30, "ca_keo": 25, "ca_linh": 15,
              "bong_sung": 10, "bong_dien_dien": 12, "keo_neo": 10}
  },
  "rep_rules": {
    "traffic_gain_s": 1.5, "price_gain": 0.05,
    "tiers": [[4.0, 3], [3.5, 2], [0, 1]]
  }
},
"tuning_overrides": {
  "gather": {"oxygen_refill_per_tick": 3},
  "quan": {"customer_interval_s": 8, "eat_s": 6, "patience_s": 45,
           "left_reputation_delta": -0.1}
},
"shop_extra": {
  "chuong_don": [{"level": 1, "price": 300, "upcoming": 2}],
  "ban_them":  [{"level": 1, "price": 350, "table": "T5"}]
}
```

`tuning_overrides` được `apply_vision` chép đè lên bản sao `tuning` — đúng khuôn hiện có cho `gather.fish_yield` (`rulesets.py:92-93`), nên contract gốc không bị sửa.

### 5.2. Khối bổ sung trong `game.contract.json` (chỉ **thêm**, không sửa giá trị)

Chỉ cần nếu muốn headless contract mode cũng hiểu trường mới (không bắt buộc):

```json
"tuning": {
  "orders": {"slots_by_day": [0,0,0,0,0]},
  "quan": {"customer_types": []},
  "gather": {"fish_behavior": {}}
}
```

Thiếu/khối rỗng ⇒ hành vi y như hiện nay. Đây là đường tương thích cho `contract_version 1.1`.

### 5.3. Module bị đụng

| Tệp | Việc |
|---|---|
| `chonoi/rulesets.py` | Nạp + validate v3; `apply_vision` nhận v2 và v3; áp `tuning_overrides`, `shop_extra` |
| `chonoi/sim/fish.py` | `alert_fish` → `update_behavior` có trạng thái `grip`; hàm `catch_state(fish)` cho `_try_catch` |
| `chonoi/sim/gather.py` | `_try_catch` đọc trạng thái + độ tươi theo nhịp; `_try_market` (bán thặng dư ở bến); `self.money` cộng dồn; snapshot thêm `market`, `orders`, `behavior` |
| `chonoi/sim/quan.py` | `special_order` → `special_orders` (danh sách); `customer_types`; nhịp/giá theo uy tín; giá đơn theo tier chất lượng; `upcoming` cho `chuong_don`; bàn T5 |
| `chonoi/sim/day.py` | Cộng tiền buổi sáng khi đổi pha (`_advance`, dòng 255-265); truyền `orders` sang gather/quan; giữ trạng thái đơn xuyên pha |
| `chonoi/sim/shop.py` | Không đổi mã nếu `chuong_don`/`ban_them` chỉ là dữ liệu; đổi nếu cần hiệu ứng đặc biệt |
| `chonoi/live.py` | `POST /orders` (nhận/bỏ), snapshot `orders`/`market`/`upcoming`, `--ruleset` |
| `chonoi/checkpoint.py` | `rules_hash` + `save_version` (mục 8) |
| `chonoi/scenario.py` | Thêm khóa scenario cho test (`orders`, `market`, `customer_types`) vào `GATHER_KEYS`/`QUAN_KEYS` |
| `chonoi/contract.py` | Validate khối mới (không bắt buộc, nhưng nên) |
| `chonoi/web/index.html` | Thẻ đơn, gợn/grip, thuyền chợ, sprite 3 kiểu khách, thanh độ tươi, vạch uy tín |

---

## 6. Kiểm thử được (tất định)

Tất cả chạy bằng headless `--mode day --ruleset cho-noi-v3 --seed N --out x.jsonl`, so **byte** giữa hai lần cùng seed + cùng input. Test đặt trong `tests/test_orders_alpha.py` (mới) và bổ sung vào `tests/test_pacing_features.py`.

| # | Test | Cách chứng minh |
|---|---|---|
| 1 | Tất định đơn hàng | Cùng seed + cùng lựa chọn nhận → 2 file JSONL giống hệt byte; bộ 3 thẻ đơn giống hệt |
| 2 | Nhận đơn → khách hẹn | Nhận O1 (3 suất) → đúng 3 `customer_arrived` với `dish_id` của đơn, đúng tick `600, 1500, 2400` |
| 3 | Trượt đơn | Cập bến với giỏ rỗng → 3 `order_missed`, money −120, rep −1.5, và **ngày sau không còn thẻ tier 2** |
| 4 | Cửa sổ bắt | Dựng cá ở từng trạng thái bằng scenario; bắt lúc `grip` → `fresh` 100; lúc `calm` → 70; lúc `dash` → `catch_missed` reason `late` + oxy −60 tick |
| 5 | Chợ tan | Cập bến tick 8999 → có `market_sold`; tick 9001 → không có; money khác đúng bằng giá thặng dư |
| 6 | Oxy là ngân sách | Từ oxy 0, nổi lên → đúng 600 tick mới đầy (1800/3) |
| 7 | Tier chất lượng | Giao đơn với độ tươi trung bình 95 / 75 / 55 → `paid.base_price` = ×1.0 / ×0.85 / ×0.7 |
| 8 | Triage | Scenario 5 khách chờ + 1 bếp → chỉ N khách được phục vụ; số bỏ đi đúng; rep delta đúng |
| 9 | Uy tín mở tier | rep 3.4 → không có thẻ tier 2; rep 3.5 → có |
| 10 | Uy tín đổi nhịp | rep 3.0 → interval 8 s; rep 4.0 → 6.5 s (đếm `customer_arrived`) |
| 11 | Tương thích v2 | `--ruleset cho-noi-v2` cho **byte giống baseline trước khi sửa** (lưu golden) |
| 12 | Tương thích contract | `--mode day` (contract) byte giống baseline |
| 13 | Checkpoint | Lưu giữa ngày có đơn → resume → đơn/uy tín/tiền/kho giống hệt |
| 14 | Không có đồng hồ hệ thống | Grep tĩnh: `chonoi/sim/**` không import `time`, không gọi `random` trực tiếp (chỉ `Streams`) |

Bổ sung `.agents/skills/pre-push-check/check.sh`: hiện chỉ so tất định `gather`/`quan` (dòng 69-91); thêm cặp `day --ruleset cho-noi-v3` (kế hoạch M6 đã đề xuất việc này, `docs/game-next-release-plan.md:109`).

---

## 7. Thứ tự triển khai

Mỗi bước nhỏ, tự đứng được, có tiêu chí đạt. Effort: S ≤ 0,5 ngày, M ≤ 2 ngày, L > 2 ngày (ước lượng cho một người quen repo).

| Bước | Việc | Đạt khi | Effort |
|---|---|---|---|
| B0 | Dựng `live-features-v3.json` (bản sao v2), `--ruleset cho-noi-v3`, lưu golden v2 + contract | v2 và contract byte-identical với baseline | S |
| B1 | Chỉ dữ liệu: `oxygen_refill_per_tick` 3, `customer_interval_s` 8, `eat_s` 6, `patience_s` 45, `left_reputation_delta` −0.1 | Headless day v3 chạy; đo được tỉ lệ cầu/công suất ~1,1-1,2 | S |
| B2 | Sổ đơn 1 suất, 1 slot: thẻ đơn, nhận/bỏ, khách hẹn, `order_fulfilled`/`order_missed`, tiền phạt, uy tín | Test #2, #3 xanh; ngày 1 chỉ 1 đơn | M |
| B3 | 2 slot + xung đột nguyên liệu + tier theo uy tín | Test #9 xanh; ngày 3 có 2 đơn tranh `ca_loc` | M |
| B4 | Cửa sổ bắt + tín hiệu + độ tươi theo nhịp | Test #4 xanh; HUD có gợn/grip | M |
| B5 | Thuyền chợ + bán thặng dư + cộng tiền buổi sáng | Test #5 xanh; `day.money` tăng đúng ở pha gather | S-M |
| B6 | Ba kiểu khách + cầu > công suất + uy tín đổi nhịp/giá | Test #8, #10 xanh | M |
| B7 | Tier chất lượng lên giá đơn | Test #7 xanh | S |
| B8 | Nâng cấp năng lực: `chuong_don`, `ban_them` | Mua → thấy 2 khách sắp tới; bàn T5 đón khách | M |
| B9 | Checkpoint (migration/version) + docs + playtest 5 ngày | Test #13 xanh; chiến dịch 5 ngày chạy hết, ghi số thật | S |

B0-B2 là **bản chơi được**: chỉ với sổ đơn, vòng chơi đã có quyết định có giá.

---

## 8. Điều sẽ làm hỏng tất định hoặc phá tương thích

**Tất định**

1. **Dùng `time` hoặc `random` trực tiếp.** Sim hiện sạch (`chonoi/sim/**` chỉ dùng `Streams`). Mọi thứ mới phải qua `Streams.get("<tên mới>")`.
2. **Rút từ luồng RNG cũ.** `Streams` tách theo tên (`rng.py:15-19`) nên **thêm luồng mới thì an toàn**, nhưng rút thêm từ `customer_dish`/`fish_spawn` ở chỗ mới sẽ **dịch toàn bộ chuỗi sau đó** → byte đổi. Tín hiệu cá phải dùng luồng mới, ví dụ `fish_behavior:<id>`.
3. **Duyệt set/dict không sắp.** Luôn `sort_by_id`/`id_key` (`chonoi/ids.py`). `_held_ids` trả `set` — chỉ dùng để kiểm thành viên, đừng duyệt để sinh sự kiện.
4. **So sánh float ở ngưỡng.** Độ tươi phải giữ số nguyên 240 đơn vị/điểm (`chonoi/inventory.py:20`). Tier chất lượng phải so bằng `u`, không bằng `fresh` float.
5. **Chia thời gian theo giây thực.** Mọi timer phải là tick nguyên; `ramp_velocity` (`chonoi/sim/ramp.py`) đã là mẫu đúng.

**Tương thích**

6. **`rules_hash` của checkpoint** = `fingerprint([tuning, features, days, version])` (`live.py:89`), và đọc đòi bằng đúng (`checkpoint.py:214-215`). **Sửa `live-features.json` sẽ làm mọi hồ sơ chiến dịch cũ không đọc được.** Vì vậy gameplay mới phải nằm ở **file v3 riêng**; hồ sơ v2 chỉ mở bằng `--ruleset cho-noi-v2`. Nếu muốn mở chéo, phải thêm `ruleset_version` vào `body` và viết migration (đắt hơn, để sau).
7. **`QuanSim.special_order` (dict) → `special_orders` (list)** phá việc unpack hồ sơ cũ (thuộc tính khác tên) và mọi chỗ `live.py` đọc `special_order`. Đường an toàn: giữ thuộc tính cũ làm `property` trả phần tử đầu, hoặc chấp nhận chỉ hồ sơ v3.
8. **`day_plan.ingredients`** bị validate bằng Σ công thức × suất (`contract.py:154-156`, `scenario.py:174-176`). Đổi món trong `day_plan` mà quên `ingredients` → `BadInput` (mã 2) ngay khi nạp.
9. **`scenario.py` từ chối khóa lạ** (`GATHER_KEYS`/`QUAN_KEYS`, dòng 22-32). Test muốn dựng cảnh có đơn/thuyền/kiểu khách phải thêm khóa vào đúng tập, nếu không mọi scenario test sẽ trả mã 2.
10. **Sự kiện:** thêm sự kiện mới thì an toàn (client bỏ qua trường lạ), nhưng **đổi payload cũ** (`paid`, `fish_caught`, `customer_left`, `gather_end`) làm vỡ `chonoi/web/index.html` và golden headless. Chỉ **thêm trường**.
11. **Tiền buổi sáng bị nuốt:** `DaySim.money` chỉ cộng con khi `phase == "quan"` (`day.py:113-118`). Thêm thu nhập ở bến mà không sửa `_advance` → tiền biến mất, và `0 ≤ money ≤ earned` trong `scenario.py` có thể vỡ.
12. **`apply_vision` đòi `ruleset_version == VERSION`** (`rulesets.py:64-65`). Thêm v3 phải làm hàm nhận cả hai, nếu không `--ruleset cho-noi-v2` chết theo.
13. **`_spawn_customer` rút `customer_dish`** (`quan.py:757`). Thêm kiểu khách làm đổi tập món ứng viên → dịch chuỗi RNG → byte đổi. Chấp nhận (đã khai báo) hoặc dùng luồng mới cho việc chọn kiểu khách.
14. **`can_close_early`** (`quan.py:140-157`) không biết đơn hàng. Nếu không sửa, ca có đơn đang chờ vẫn bị đóng sớm → đơn trượt oan.
15. **`carry_limit` 1 → 2** đụng `hand` ở `_interact`, `service_action`, `snapshot`, `_available` (`quan.py:287-317`, `454-521`, `555-577`). Để bước sau, không gộp vào bản đầu.

**Không làm (cố ý)**

- Không thêm pha mới vào `gather → quan → shop`.
- Không đổi giá món, không co giãn giá (đó là hướng A).
- Không thêm dependency, không dùng đồng hồ hệ thống trong luật.
- Không sửa `game.contract.json` giá trị; mọi cân bằng mới nằm ở `live-features-v3.json`.
- Không viết lại sim: `special_order`, `guests`, `tide`, `freshness`, `shop` được tái dùng.

---

## 9. Câu hỏi còn mở (cho vòng cross-review)

1. Đơn hàng nên nở thành N khách hẹn, hay thành 1 khách gọi N suất? (Bản này chọn N khách để tái dùng `_spawn_customer`.)
2. Bán thặng dư ở bến có nên khoá khi hàng đang bị đơn giữ chỗ, hay chỉ cảnh báo?
3. Uy tín tăng nhịp khách có làm người chơi giỏi bị phạt nặng? Cần đo bằng headless trước khi chốt `traffic_gain_s`.
4. Ngưỡng tier chất lượng (90/70/50) có quá khắt khe với ca 180 s + hao 0.5/s? Có thể phải hạ còn 80/60/40.
