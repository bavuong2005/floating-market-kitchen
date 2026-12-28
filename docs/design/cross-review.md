# Cross-review — hai thiết kế gameplay (Alpha vs Beta)

Ngày 28/12/2026. Người đối chiếu: V-LLM (người soạn brief). Nguồn:
[Alpha](../../game-cho-noi-design-alpha/docs/design/gameplay-alpha.md) · [Beta](../../game-cho-noi-design-beta/docs/design/gameplay-beta.md)

Hai designer làm độc lập, cùng brief, không thấy bài nhau. Mọi khẳng định kỹ thuật dưới đây đã được tôi **kiểm chứng lại bằng code trong repo chính**, không chép nguyên văn.

---

## 1. Kết luận ngắn

Hai bên **hội tụ độc lập vào cùng một hướng**: biến mỗi ngày thành một **vòng hợp đồng** (nhận đơn → săn đúng thứ đã hứa → tối trả nợ → uy tín quyết định ngày mai). Đây là tín hiệu mạnh: hai người không thấy nhau mà chọn cùng lõi.

Cả hai cũng **cùng bác bỏ một điểm trong chẩn đoán của tôi** (điểm 2 — "ca tối ấn định món"): đúng là live v2 **đã có** `select_menu`. Tôi đã kiểm chứng: `quan.py:271-282`, `live.py:389-394`, và `select_menu` ghi đè `plan_dishes` ở `quan.py:282`. Vấn đề thật không phải "không được chọn" mà là "lựa chọn chỉ có một đáp án tốt".

Hai bên cũng hội tụ về **đường tương thích**: gameplay mới nằm trong ruleset riêng `cho-noi-v3`, giữ `game.contract.json` và `cho-noi-v2` nguyên từng byte.

**Khác biệt cốt lõi nằm ở triết lý thất bại**: Alpha thiết kế *mềm* (bắt trượt vẫn được cá, chỉ mất độ tươi), Beta thiết kế *cứng* (bắt trượt là cá chạy + xua cá xung quanh).

**Quyết định của chủ dự án (28/12/2026):** lấy **cơ chế cá chạy của Beta**, và lấy **độ tươi thành hệ số giá của Alpha** — hai thứ này độc lập, không phải chọn phe. Phần "tiếp cận chậm" của Beta không chạy được với input digital, thay bằng **đứng yên thì cá nguôi** (xem 3.1).

---

## 2. Kiểm chứng chéo — cái gì đúng

| Khẳng định | Bên | Kết quả kiểm chứng |
|---|---|---|
| `_try_catch` không đọc hành vi cá | Alpha + Beta | **Đúng.** `gather.py:351-366` chỉ kiểm hồi chiêu, mặt nước, bán kính; `alert_fish` (`fish.py:128-145`) chỉ để trang trí |
| Live đã cho chọn thực đơn | Alpha + Beta | **Đúng.** `select_menu` `quan.py:271-282`, gọi từ `live.py:393` |
| `carry_limit` khai báo nhưng không dùng | Alpha | **Đúng.** `game.contract.json:321`, không có chỗ đọc |
| Thùng lạnh tự chọn 4 cá thể id nhỏ nhất | Beta | **Đúng.** `quan.py:592`: `sort_by_id(self.stock)[:slots]` — người chơi không chọn |
| Cây nâng cấp ~2.010 tiền | Alpha | **Đúng.** oxygen 200/400 + hp 250/500 + basket 120 + cooler 160 + stove 180 + seat 200 (= giá oxygen cấp 1, `live.py:61-66`) |
| Ca tối 180 s, khách mỗi 15 s, kiên nhẫn 60 s, ăn 10 s | Beta | **Đúng.** `duration_s` 180, `customer_interval_s` 15, `patience_s` 60, `eat_s` 10 |
| Oxy 30 s không ràng buộc đường đi | Alpha | **Đúng.** bản đồ x 0-100, d 0-30, chéo ≈104; một hơi 30 s × 4.0 = 120 đơn vị |
| Độ tươi ở quán gần như không cắn | Beta | **Đúng.** quán hao 0.25/s → 280 s mới ươn, dài hơn ca 180 s |

Không bên nào bịa số. Cả hai đều làm việc nghiêm túc.

---

## 3. Khác biệt và bên nào đúng hơn

### 3.1. Triết lý thất bại khi bắt cá — **ĐÃ CHỐT: lấy Beta, sửa cách tiếp cận**

| | Alpha | Beta |
|---|---|---|
| Bắt trượt | Vẫn được cá, độ tươi 70 thay vì 100 | Cá `flee` 90 tick ×1.6 tốc độ, tiếng động xua cá trong bán kính 3.0 |
| Hệ quả | Không chặn người mới | Mất cá + mất thời gian |

**Đánh giá ban đầu của tôi (sai, đã ghi lại):** tôi lập luận "chủ dự án than *chán* chứ không than *dễ*, nên chọn bản mềm". Lập luận đó quá gọn. Cơ chế cá chạy **không chỉ làm khó** — nó tạo quyết định thật (đuổi tiếp hay bỏ, chờ hay liều bấm), và cảm giác chơi mới là sản phẩm cần đánh giá. Thêm nữa, cá chạy làm **oxy có ý nghĩa**: trượt một cú là mất thời gian, nên "đi thêm chuyến hay về" thành câu hỏi có giá — sửa luôn lỗ "oxy không ràng buộc đường đi".

**Chủ dự án chốt:** lấy cá chạy của Beta. Độ tươi thành hệ số giá của Alpha vẫn giữ cho cú bắt **trúng** — hai cơ chế độc lập, không loại trừ nhau.

#### Sửa phần "tiếp cận chậm" — đứng yên thì cá nguôi

Beta thiết kế *"bơi chậm (`move` < 0.5) để cá không phát hiện"*. Input hiện tại là digital (`app.js:617`, `inputs.py` chuẩn hóa), độ lớn chỉ 0 hoặc 1 → **không chạy được**. Nếu để nguyên, cá phát hiện ở bán kính 4.0 rồi chạy sau 0.5–0.75 s, trong khi bơi 4.0/s từ 4.0 xuống tầm bắt 2.0 mất 0.5 s → người chơi tới đúng lúc cá vừa chạy.

Thay bằng luật chạy được với WASD:

| Trạng thái | Điều kiện chuyển | Ghi chú |
|---|---|---|
| `calm` | Người chơi **đang di chuyển** và vào `notice_radius` 4.0 | Đứng yên trong 4.0 thì cá vẫn bình tĩnh |
| `warning` | Sau `warning_ticks` (30–45 tick) | **Đứng yên làm đồng hồ này đứng lại** |
| `calm` (trở lại) | Người chơi đứng yên đủ `calm_ticks` (45 tick = 0.75 s) | "Cá nguôi" |
| `flee` | Bấm bắt trượt, hoặc hết `warning_ticks` | Chạy `flee_ticks` 90 tick, **không nguôi dù đứng yên** |

Nhịp chơi thành **rình**: bơi tới → cá cảnh giác → dừng lại → cá nguôi → nhích thêm → bấm đúng cửa sổ. Chờ có giá vì cá vẫn bơi trong lúc bạn đứng yên, có thể ra khỏi tầm.

Số cân bằng nằm trong dữ liệu (`notice_radius`, `warning_ticks`, `calm_ticks`, `flee_ticks`), tinh chỉnh sau playtest. Ngày 1 nhân đôi cửa sổ bắt (giữ ý `day1_window_mult` của Beta) để dạy.

### 3.2. Độ tươi là gì — **Alpha đúng hơn, nhưng Beta có một điểm mạnh**

- Alpha: độ tươi → **hệ số giá** (≥90 ×1.0, 70-89 ×0.85, 50-69 ×0.7, <50 ×0.5). Mềm, không bao giờ chặn giao hàng.
- Beta: độ tươi → **điều kiện cứng** (`fresh_min`). Ươn là khách từ chối + phạt.

**Đánh giá:** hệ số giá (Alpha) an toàn hơn vì không tạo ngõ cụt. Nhưng Beta đúng ở chỗ nhận ra `fresh_min` **buộc người chơi bắt món của đơn sau cùng, gần bến** — đó là một quyết định thứ tự thật trong buổi sáng. Cách tốt nhất: **dùng hệ số giá của Alpha làm mặc định, thêm `fresh_min` của Beta như yêu cầu riêng của đơn hạng cao** (đơn tier 3 mới đòi tươi, đơn tier 1 thì không).

### 3.3. Thặng dư — **chỉ Alpha giải quyết**

Alpha thêm **chợ tan** (thuyền chợ 60-150 s, bán thặng dư giá thấp). Beta không nói gì về thặng dư.

**Đánh giá:** Alpha đúng. Cả hai đều phát hiện "thặng dư vô giá trị", nhưng chỉ Alpha sửa. Không sửa chỗ này thì người chơi vẫn có lý do bỏ qua một nửa nội dung buổi sáng.

### 3.4. Ca tối — **Alpha đúng hơn về áp lực, Beta đúng hơn về cơ chế cứu ca**

- Alpha: cầu 24-25 > công suất ~21, ba kiểu khách (đi chợ/quen/hẹn) khác kiên nhẫn, thời gian ăn, boa, uy tín → **buộc phải bỏ ai đó**.
- Beta: khách hẹn cạnh tranh khách vãng lai + cơ chế **nhả đơn** (`release`) để cứu ca.

**Đánh giá:** Alpha giải đúng gốc "không có quyết định trong ca tối" bằng cách tạo **khan hiếm công suất**. Beta không tạo khan hiếm, nên ca tối vẫn có thể giải xong. Nhưng cơ chế **nhả đơn** của Beta là một nước cờ hay — nó cho người chơi đường thoát khi đã lỡ, thay vì ngồi nhìn đơn trượt. **Kết hợp: khan hiếm của Alpha + nhả đơn của Beta.**

### 3.5. Nội dung đơn — **Alpha đúng hơn**

- Alpha: **catalog đơn có tác giả** (bảng viết sẵn theo ngày/tier), không dùng RNG cho nội dung → tất định, viết kịch bản được, dạy được.
- Beta: sinh đơn từ `Streams.get(f"commitments:{day}")` với trọng số.

**Đánh giá:** Alpha đúng hơn cho dự án này. Lý do: repo có test headless so byte và có `vision-story.json` viết kịch bản tay; nội dung có tác giả khớp với cách dự án đang làm (`vision.guests`, `day_plan`). Sinh đơn ngẫu nhiên khó kiểm soát tiến trình dạy học.

### 3.6. Dấu nước — **Beta có ý hay nhưng đắt**

Beta thêm 3 kiểu dấu nước mỗi ngày (đàn đông/cá lặng/nước đục) để chọn vùng. Alpha thay bằng **gợi ý vùng trên thẻ đơn**.

**Đánh giá:** cùng mục đích (cho biết nên đi đâu), nhưng Alpha rẻ hơn nhiều vì không cần hệ thống mới. Beta's `nuoc_duc` (chỉ thấy cá trong 4 đơn vị) còn đòi thay đổi hiển thị. Đây là thứ **hoãn lại** — làm sau khi lõi chạy.

---

## 4. Lỗi kỹ thuật tìm được (đã kiểm chứng)

Đây là phần quan trọng nhất của cross-review: chỗ thiết kế **sẽ không chạy được** nếu code như viết.

### 4.1. Beta — `slow_move_threshold` không hoạt động với input hiện tại — **ĐÃ GIẢI**

Beta thiết kế *"bơi với độ lớn `move` < 0.5 ('lặn nhẹ') không kích hoạt `notice`"*.

Kiểm chứng `chonoi/inputs.py`: `state.move` là vector **đã chuẩn hóa** `(x, d)`. Với WASD digital, độ lớn là **0 hoặc 1**, không bao giờ 0.5. Không có phím đi chậm, không có analog.

→ Cơ chế "tiếp cận chậm" của Beta **không kích hoạt được** trừ khi thêm phím giữ mới (ví dụ Shift) và đăng ký trong `buttons_for` (`inputs.py:31-33`).

**Cách giải đã chốt:** thay bằng **đứng yên thì cá nguôi** (mục 3.1) — dùng đúng thông tin input có sẵn (đang di chuyển hay không), không thêm phím, không cần analog.

### 4.2. Beta — `nuoc_duc: yield_bonus +1` bị ghi đè trong live

Beta cho dấu `nuoc_duc` **+1 sản lượng/con**.

Kiểm chứng `live.py:57-61` và `rulesets.py:50`: ở live, `fish_yield` bị **ghi đè toàn bộ** thành `fish_per_catch` = 1 cho mọi loài (`live-features.json:29`).

→ `yield_bonus` của Beta sẽ **không có tác dụng** trong chế độ live — đúng chế độ người chơi thật dùng. Beta không phát hiện chỗ này.

### 4.3. Alpha — `market_price` bán thặng dư cần đường ghi tiền mới

Alpha cho bán thặng dư ở bến với `market_price`. Nhưng `GatherSim.money = 0` (`gather.py:105`) và `DaySim.money` chỉ cộng con khi `phase == "quan"` (`day.py:113-118`).

→ Alpha **có** nhắc điểm này ở mục 1.2 (#11 "Không có tiền buổi sáng") và nói phải sửa chỗ bàn giao. Đây là **điểm cộng cho Alpha**: nó tự phát hiện và tự cảnh báo. Nhưng bản thiết kế chưa nói rõ sửa thế nào — cần bổ sung: cộng tiền bán thặng dư vào `state.money` lúc `_advance` từ gather sang quan.

### 4.4. Cả hai — thẻ đơn cần màn hình trước khi xuống sông

Cả hai đặt bảng đơn ở chỗ `choose_special_order` (`live.py:381-387`) và `select_route` (`live.py:471-478`). Đây là chỗ **đúng** — `waiting_for_start` đã là cổng chặn trước khi xuống sông.

Nhưng cả hai đều cần **UI mới** (thẻ đơn, chọn nhận/bỏ). Hiện `choose_special_order` chỉ là một hộp thoại nhận/bỏ **một** đơn. Mở rộng thành **3 thẻ chọn ≤2** là thay đổi UI thật, không phải chỉ thêm dữ liệu. Cả hai đều đánh giá thấp phần này: Alpha ghi "chi phí M", Beta ghi bước 2 là "M (1-2 ngày)" — nhưng đó là UI + logic + test, chưa tính art thẻ đơn.

### 4.5. Cả hai — `rules_hash` và save

Cả hai đều nói dùng file v3 riêng. Beta nói rõ hơn: `rules_hash` (`live.py:89`) tính cả `features`, nên sửa `live-features.json` sẽ làm save cũ không mở được. Beta đúng và chi tiết hơn ở điểm này.

Nhưng Beta đề xuất **`SAVE_VERSION` 1 → 2** và nói *"vẫn đọc được bản 1 khi chạy v2"*. Đây là chỗ cần cẩn thận: nếu v3 ghi save version 2, còn v2 ghi version 1, thì **một save v3 mở dưới v2 phải báo lỗi rõ**, không được đọc nhầm. Beta có nêu ở test #10 nhưng chưa nói cơ chế phát hiện. Cần bổ sung: ghi `ruleset_version` vào payload và từ chối khi lệch.

---

## 5. Bản tổng hợp đề xuất

Lấy lõi của Alpha (đúng mục tiêu "chán" hơn), thêm 2 mảnh của Beta (nhả đơn, `fresh_min` cho tier cao), bỏ 2 mảnh của Beta bị lỗi kỹ thuật (đi chậm, yield bonus).

| Thành phần | Lấy từ | Lý do |
|---|---|---|
| Sổ đơn có tác giả, 3 thẻ, nhận ≤2 | Alpha | Tất định, dạy được, khớp cách repo làm nội dung |
| **Cá chạy khi bấm trượt + xua cá xung quanh** | Beta | Tạo quyết định thật: đuổi hay bỏ, chờ hay liều |
| **Đứng yên thì cá nguôi** (thay bơi chậm) | Mới | Chạy được với input digital, nhịp "rình" hợp bối cảnh |
| Độ tươi → hệ số giá cho cú bắt trúng | Alpha | Mềm, không tạo ngõ cụt |
| Chợ tan bán thặng dư | Alpha | Sửa lỗ "thặng dư vô giá trị" |
| Khan hiếm công suất ca tối (cầu > công suất) | Alpha | Gốc của "không có quyết định tối" |
| Ba kiểu khách | Alpha | Tạo triage thật |
| Uy tín thành tài nguyên (mở tier, nhịp khách) | Alpha | Sửa chỉ số chết |
| **Nhả đơn để cứu ca** | Beta | Đường thoát khi đã lỡ, tránh ngõ cụt |
| **`fresh_min` chỉ cho đơn tier 3** | Beta | Buộc thứ tự bắt thật, nhưng không phạt người mới |
| Oxy hồi 6 → 3 (10 s) | Alpha | Làm "nổi lên" thành chi phí thật; cộng với cá chạy thì oxy thành ngân sách thật |
| Ruleset `cho-noi-v3` riêng | Cả hai | Giữ contract + v2 nguyên byte |

**Bỏ:** dấu nước 3 kiểu (Beta) — hoãn; bơi chậm (Beta) — thay bằng đứng yên; yield bonus (Beta) — bị ghi đè ở live; sinh đơn bằng RNG (Beta) — thay bằng catalog có tác giả (Alpha).

---

## 6. Thứ tự làm đề xuất

| Bước | Việc | Công sức | Đạt khi |
|---|---|---|---|
| 1 | Baseline + gate xanh (đã có commit `f15bf94`) | S | 193 test đạt, pre-push PASS |
| 2 | Đường ống v3: file riêng, `--ruleset`, save riêng | S | contract + v2 giống hệt baseline từng byte |
| 3 | Sổ đơn + UI thẻ đơn + test tất định | M | Bảng tất định, sổ cọc-phạt khớp |
| 4 | Cá chạy + đứng yên thì cá nguôi + độ tươi thành hệ số giá | M | Test bắt trượt → cá chạy; đứng yên → cá nguôi; giá đổi theo tươi |
| 5 | Chợ tan + đường ghi tiền buổi sáng | M | Bán thặng dư cộng đúng ví, không bốc hơi |
| 6 | Ca tối: khan hiếm + ba kiểu khách + nhả đơn | L | Chơi trọn một ngày, phải bỏ ít nhất một khách |
| 7 | Uy tín thành tài nguyên + tiến trình 5 ngày | M | Chiến dịch 5 ngày, uy tín đổi bảng đơn |

Ước lượng tổng: **9-14 ngày công** — hai bên ước 8-13 (Beta) và ~10 bước (Alpha), tức khá nhất quán.

---

## 7. Điều cần chủ dự án quyết

1. ~~**Triết lý thất bại**: mềm (Alpha) hay cứng (Beta)?~~ **Đã chốt 28/12/2026:** lấy cá chạy của Beta + độ tươi thành giá của Alpha, tiếp cận bằng "đứng yên thì cá nguôi".
2. **Có giữ `day_plan` không?** Cả hai đều biến nó thành thứ phụ. Nếu bỏ hẳn thì headless contract phải có đường riêng.
3. **Có đầu tư art thẻ đơn không?** Đây là chi phí cả hai đều đánh giá thấp.

Không có quyết định nào ở trên cần sửa code ngay. Bước tiếp theo hợp lý là viết spec cho bước 2-3.
