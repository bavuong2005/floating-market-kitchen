# Quán Ăn Chợ Nổi — Kế hoạch nâng cấp bản chơi local

Tài liệu này bàn giao công việc cho AI triển khai. [Kế hoạch 1.0](game-build-plan.md) cung cấp bối cảnh, còn tài liệu này xác định thứ tự cho lần nâng cấp tiếp theo dựa trên mã hiện tại.

- **M0 đã được chấp nhận theo xác nhận của chủ dự án.** Đã thử mô phỏng, pause lúc có đơn và chuyển vào tiệm. Hồ sơ M0 ghi các mục kiểm tra hình và âm chưa thực hiện. [Bằng chứng M0](proof/next-release-m0.md)
- **M1 đã đạt.** Đã thử ba nhánh và hoàn tất một ca có chọn món bằng chuột. [Bằng chứng M1](proof/next-release-m1.md)
- **Đã chạy nghiệm thu bản local M2–M6 trên Edge và headless.** Có ảnh và clip hai cảnh, lượt kiểm tra hai bếp và quầy, cùng tổng kết chiến dịch fixture 5 ngày. Hồ sơ ghi giới hạn của lượt kiểm tra âm và chiến dịch. [Kết quả M2–M6](proof/next-release-m2-m6.md)

## Bản chơi cần đạt

Người chơi chọn việc đáng làm trước khi xuống sông, đổi kế hoạch khi thiếu oxy hoặc gặp cá sấu, rồi dùng những gì mang về để xoay hai bếp và bốn bàn. Khi quán đông, nhìn cảnh chơi phải biết bàn nào đang chờ, bếp nào đã chín, món đang bưng và bàn nào cần dọn. Tiếng nước, bếp và chén đũa vừa tạo không khí vừa giúp người chơi nhận ra việc cần làm.

**Tính năng chủ đạo là Món hẹn.** Trước buổi sáng có thể nhận một đơn đặc biệt với món, nguyên liệu và tiền công công khai. Người chơi có lý do để đi luồng sâu hoặc đổi tuyến tùy nguyên liệu còn thiếu. Buổi tối, đơn xuất hiện dưới dạng khách thật. Người chơi vẫn phải chọn nấu, bưng và giao như mọi món khác. Giữ lựa chọn bỏ qua để người mới có thể chơi theo nhịp thường.

### Hiện trạng cần giữ

| Hạng mục | Đã có trong repo | Việc tiếp theo |
|---|---|---|
| Buổi sáng | Hai tuyến, oxy, cá sấu, bến, giỏ đồ, nền sông và sprite theo trạng thái | Chỉ dẫn ngắn trong lúc chơi, dễ đọc mục tiêu, lời giải thích khi mất hàng hoặc hết oxy |
| Ca tối | Nhà nổi, hai bếp, chọn món bằng E, nấu trước, khách gọi món, dáng ăn theo loại khách, dọn bàn bằng E | Làm rõ ưu tiên, giảm đi vòng và thêm chỗ đặt món tạm để dùng cả hai bếp |
| Hình ảnh | Hai atlas chính, hai sprite khách ăn bổ sung, nền sông, Tiny5, neo chân bếp | Hoàn thiện hình món, bộ bước chân và phân lớp nhà nổi. Bỏ hình tạm theo từng cảnh mẫu |
| Âm thanh | Web Audio tổng hợp, tiếng nấu, chuông món chín, tiếng phục vụ, phụ đề và bật/tắt | Tách âm nền theo nơi, cải thiện tiếng tác vụ, thêm âm lượng và sửa đồng bộ với pause/ngưỡng nổi |
| Tiến trình | Kế hoạch 5 ngày, nâng cấp và màn chuyển pha có sẵn | Đi qua luồng thật để kiểm chứng, cho người chơi luyện riêng một ca và xem báo cáo sau ca |

**Phạm vi bản này:** desktop, chơi đơn, chạy local, asset đi kèm repo. Thời tiết ảnh hưởng gameplay, lưu giữa ngày, nhiều người chơi và điều khiển cảm ứng để sau. Giữ Python mô phỏng và Canvas hiện tại. Chia module khi một mốc cần sửa khu vực đó, tránh tách toàn bộ giao diện trước khi có tính năng chơi được.

## Cách triển khai

Thứ tự là **M0 → M1 → M2 → M3 → M4 → M5 → M6**. M0–M3 tạo bản chơi Ngày 1 để đưa người khác thử sớm. Chỉ mở rộng asset và nội dung khi mô hình ca chơi đã qua nghiệm thu. Sau mỗi mốc ghi commit hoặc tài liệu bằng chứng với lệnh đã chạy, kết quả thực tế, seed, kích thước màn và cách tái hiện.

### M0 — Chốt đường cơ sở và sửa lỗi đồng bộ

1. Đọc `AGENTS.md`, `game.contract.json`, tài liệu hợp đồng và các tệp được nêu trong mốc tiếp theo. Chạy live ở mode `day` và `quan`. Ghi hình hoặc chụp cảnh sông, quán có khách, và tiệm ở 1280×720. Rà các mục trong kế hoạch cũ bằng cách chơi qua luồng thật.
2. Ghi lại baseline unit test, headless và mã thoát đầu vào sai. Lần kiểm tra trước từng có ba lỗi fixture gather khi đổi `surface_depth`. Giá trị trong file hiện tại lúc viết là `1.5`, nên chạy lại để biết lỗi nào còn. Nếu fixture chỉ muốn kiểm tra bắt cá/ngạt, dựng vị trí theo ngưỡng của contract mà fixture đang dùng. Giữ bài riêng kiểm tra đúng sát ngưỡng. Giữ nguyên cấu hình chơi của người dùng trong quá trình làm sạch kiểm tra.
3. Dùng `player.at_surface` cho sprite, âm thanh và cảnh báo. Fallback cho snapshot thiếu cờ lấy `meta.surface_depth`. Bỏ ngưỡng `0.5` riêng trong `updateAmbience()`. Giải thích trong README rằng phải khởi động lại server để đọc cấu hình đã sửa.
4. Rà luồng `/input`, trạng thái `started`/`paused`, cửa sổ event và đổi pha trong `live.py`. Xác nhận giữ Esc/P không lặp lệnh. Khi đổi lượt hoặc pha, xóa trạng thái hiển thị và input cũ. Nếu hệ âm thanh hiện tại bắt trùng sau replay/reconnect, dùng định danh lượt và số thứ tự event ở tầng live.

**Đạt khi:** bơi qua ngưỡng và nổi lại thì sprite, oxy và âm phản hồi cùng trạng thái. Pause giữ nguyên thời gian, nồi và kiên nhẫn của khách. Chơi lại không phát lại chuỗi chuông cũ. Baseline có kết quả thực tế và lý do cho từng lỗi tồn tại.

### M1 — Nhịp Ngày 1 và tín hiệu trong quán

**Trước khi rời bến:** màn chọn tuyến hiện nhóm nguyên liệu dự kiến, hướng đi và độ sâu liên quan. Cho người chơi chủ động bấm bắt đầu. Các gợi ý Ngày 1 xuất hiện theo hành động thật: hái → bắt → nổi hồi oxy → cập bến → chọn món → lấy món → phục vụ → dọn bàn. Được bỏ qua, mỗi gợi ý chỉ dạy một thao tác.

**Khi mở quán:** hiển thị kho và số món đủ nguyên liệu. Nếu kho rỗng, hỏi người chơi có muốn bật suất cháo dự phòng hay đóng ca. Kiểm tra luật dự phòng hiện có trong `quan.py` trước khi đổi. Một ca trống cần có đường thoát rõ, và một người muốn học vẫn phải nấu, bưng, phục vụ và dọn được trọn vòng. Khi không còn công việc có ích, cho đóng sớm và chốt doanh thu đúng một lần.

**Khi đang bán:** hiện đúng một gợi ý E cho mục tiêu tương tác được server chọn, bao gồm chọn món, lấy, giao và dọn. Nồi đang nấu hiện phần tiến độ, nồi chín có dấu hiệu thường trực, bàn chờ giữ hình và tên món, bàn bẩn có ký hiệu và bát đũa. Bưng tới nhầm bàn thì báo bàn phù hợp nếu món đã gắn đơn. Menu chọn món có tên, lượng đang có/cần, số giây, khách đang chờ món đó nếu có, click hoặc Tab/Enter chọn, Esc đóng.

**Rà nhịp chơi:** chơi Ngày 1 ba lần với tuyến gần, tuyến sâu và giỏ rỗng. Ghi số lần đứng chờ mà không có quyết định hữu ích, số lần không hiểu E làm gì và thời gian từ mở ca tới đơn đầu. Nếu nồi đang nấu mà người chơi thường chỉ đợi, ưu tiên M2 và tinh chỉnh thời gian giữa các lượt khách theo playtest. Đưa mọi thay đổi cân bằng vào dữ liệu với số cũ, số mới và lý do.

**Đạt khi:** một người mới làm xong vòng nấu–giao–dọn bằng gợi ý trong màn chơi. Kho rỗng vẫn có thể học hoàn chỉnh hoặc đóng ca. T1 bẩn chỉ chặn T1, các bàn sạch còn lại vẫn đón khách. Có bằng chứng từ ít nhất một lượt điều khiển thật, gồm cả bấm chuột trong menu bếp.

### M2 — Hai bếp có ý nghĩa và thêm Món hẹn

Tách thành hai thay đổi có thể kiểm tra độc lập. Làm quầy đặt món trước để sửa luồng tay bưng, sau đó làm đơn đặc biệt qua hai pha.

#### M2a. Quầy đặt món

- Đặt một quầy nhỏ cạnh vùng bếp nhưng tách khỏi bán kính E của bếp ở vị trí đứng mặc định. Vị trí, số ô và bán kính lấy từ dữ liệu live. Thử ban đầu với **2 ô**. Vẽ viền và món trên từng ô.
- E khi đang bưng sẽ đặt vào ô trống đầu tiên. E khi tay trống mở lựa chọn nếu có hai món, lấy ngay nếu chỉ có một. Khi quầy đầy, tay giữ món và có thông báo. Chỉ một thao tác hợp lệ được chốt mỗi lần gửi lệnh.
- Cùng một món chỉ ở một nơi: bếp, quầy, tay hoặc đã giao. Giữ `dish_id`, `order_id` và giá khi chuyển. Món nấu trước trên quầy tham gia danh sách món bán được như món ở bếp. Nếu khách bỏ đi, giải phóng món gắn đơn theo cùng luật đang dùng cho bếp/tay. Nồi và người chơi không đổi trạng thái nếu thao tác thất bại.
- Thêm phần snapshot live cho quầy và gợi ý tương tác. Chọn mục tiêu gần nhất bằng tiêu chí hiện có trong sim, bổ sung thứ tự ưu tiên ổn định nếu cùng khoảng cách. Chốt snapshot bằng khóa của server như luồng `/cook`.

#### M2b. Món hẹn

- Từ Ngày 2, trước khi bắt đầu thu thập, hiện **tối đa một** thẻ Món hẹn có nút Nhận/Bỏ qua. Thẻ ghi công thức, độ sâu/tuyến phù hợp và tiền thưởng. Lấy món từ catalog hiện có và kiểm tra nguyên liệu có thể thu được ngày đó. Khởi điểm cân bằng là **thưởng thêm 25% giá gốc**. Ghi thông số thưởng, ngày mở khóa và danh sách món hợp lệ vào dữ liệu, rồi tinh chỉnh sau playtest.
- Khi nhận, danh sách mục tiêu ban sáng chỉ rõ số còn thiếu theo giỏ hiện tại. Qua đêm, kiểm tra kho bàn giao bằng cùng quy tắc đủ nguyên liệu đang dùng trong quán. Thiếu nguyên liệu thì thẻ báo lý do và tiếp tục ca thường. Đơn hẹn không khóa tiến trình.
- Đủ nguyên liệu thì khách hẹn được ưu tiên ở lượt đến hợp lệ đầu tiên có bàn sạch. Gắn cờ và chỉ giữ nguyên liệu khi khách thật sự ngồi. Nếu đã có món nấu trước cùng loại thì gắn món đó vào đơn. Dồn tiền thưởng vào lúc thanh toán, hiện riêng với tiền boa. Khách không đến nếu đã hết ca. Giữ lịch khách, kiểm tra hợp lệ và trả tiền trong server.
- Đơn hẹn có trạng thái nhỏ đủ để bàn giao giữa hai pha: chưa chọn → bỏ qua/đã nhận → thiếu hàng/chờ đến → đang phục vụ → hoàn thành/bỏ lỡ. Reset vào ngày mới hoặc khi chơi lại. Dùng `Streams` nếu cần chọn ngẫu nhiên.

**Đạt khi:** hai bếp có thể nấu song song, đặt tạm và lấy đúng món từ quầy. Thử quầy đầy, sai bàn, khách bỏ đi và bấm lặp. Thử đơn hẹn thành công, thiếu hàng, chưa có bàn sạch, dùng món nấu trước, và bỏ qua. Tiền, kho và món không bị nhân đôi trong bất kỳ nhánh nào.

### M3 — Âm thanh giúp chơi và làm rõ không gian

| Lớp | Phạm vi thực hiện |
|---|---|
| Mặt sông | Vòng nước vỗ nhẹ, thuyền xa thưa. Có tiếng lên/xuống nước theo trạng thái thật |
| Dưới nước | Lọc bớt âm cao, thêm bọt khí. Nhịp cảnh báo tăng khi oxy thấp hơn, đi cùng biểu tượng và phụ đề. Ngắt cảnh báo khi nổi hoặc tạm dừng |
| Nhà nổi | Vòng nước nhẹ quanh sàn gỗ, tiếng khách rất nhỏ, tiếng bếp chỉ kéo dài trong lúc có nồi đang nấu |
| Tác vụ | Cá quẫy/hái rau, chuông món chín kèm số bếp, đặt món, thu tiền, chén đũa khi dọn bàn. Chuông và cảnh báo có âm sắc khác nhau |
| Nhạc | Một đoạn ngắn khi mở menu hoặc chuyển ca. Chỉ thêm nhạc nền dài nếu thử nghe thấy còn đủ khoảng cho tiếng báo |

- Trong `chonoi/web`, tách lớp audio ra module nếu có thể làm độc lập. Tạo ba mức âm lượng **Nhạc / Môi trường / Hiệu ứng** và nút tắt tiếng chung. Lưu tùy chọn và phụ đề riêng trong storage, có mặc định khi dữ liệu lỗi.
- AudioContext chỉ mở sau thao tác đầu tiên. Fade khi đổi pha, lặn, trở về menu hoặc pause. Dừng tiếng lặp khi rời pha, tránh tạo lại node theo mỗi snapshot. Khi nhiều hiệu ứng trùng lúc, ưu tiên nguy hiểm rồi món chín, giảm âm nền nhẹ. Sự kiện nhiều bếp chín cùng tick vẫn xác định đúng từng bếp.
- Dùng Web Audio cho cảnh báo và hiệu ứng dự phòng. Nếu thêm loop hoặc âm mẫu, lưu tệp đã nén dưới `chonoi/web/assets/audio/`, ghi nguồn và quyền sử dụng trong `CREDITS.md`. Game chạy offline và vẫn chơi được khi một âm mẫu lỗi.

**Đạt khi:** chơi thử bằng tai nghe và một lượt tắt âm. Nghe phân biệt được cảnh báo oxy, chuông chín và dọn bàn. Tắt âm vẫn đọc được phụ đề cần thiết. Pause, resume, refresh và replay không làm âm chồng hoặc phát trễ từ pha cũ. Không có tiếng rè khi hai bếp chín cùng lúc.

### M4 — Hình ảnh và chuyển động ở hai cảnh thật

1. **Làm mẫu trước.** Cảnh sông có Út Vy lặn, cá gần và đường lên mặt nước. Cảnh nhà nổi có một bàn gọi món, một bàn đang ăn, một bàn chờ dọn và một bếp chín. Dùng snapshot và input thật. Chụp ảnh 1280×720 và quay đoạn ngắn ở mỗi cảnh trước khi sản xuất phần còn lại.
2. **Hoàn thiện trạng thái theo độ quan trọng.** Làm hình riêng cho các món còn dùng đĩa vẽ tạm, gồm gỏi bông súng, lẩu cá linh điên điển, cá kèo nướng và cháo dự phòng. Dùng cùng ID món xuyên menu, bong bóng trên đầu, tay và bàn. Thêm bộ bước chân cho Út Vy ở quán, gồm trái/phải, lên/xuống, nhịp mang món và cử chỉ đặt món/dọn. Thêm cử chỉ gắp/nhai nhẹ cho từng loại khách nếu cần. Mỗi khách giữ màu áo và hình dáng từ lúc ngồi đến lúc ăn.
3. **Phân lớp và điểm neo.** Nhà nổi có sàn, mái nhẹ, cột, phao và phản chiếu đèn trên nước. Neo chân bếp/nhân vật theo manifest. Sắp nhân vật và bàn theo vị trí chân khi cần che khuất. HUD ở ngoài vùng chơi. Không gian sáng và tối có bảng màu riêng nhưng giữ cùng bảng nhận diện gỗ, nước và đèn. Sông có gợn mặt, bọt, rong và khúc bờ để nhớ hướng; đáy sông không che các con cá.
4. **Hiển thị và công cụ asset.** Giữ render pixel sắc cạnh, căn tọa độ khi vẽ. Tách khung ảnh, điểm neo, nhịp frame và thứ tự hướng trong manifest. Atlas bổ sung là hợp lệ nếu không phải sửa bừa tọa độ ô cũ. Với nút, popup và nội dung nhỏ, ưu tiên DOM nếu Canvas gây khó focus hoặc khó đọc. Thử ở 1024×576 và 1280×720. Cho tắt rung/chớp và giảm chuyển động.

**Đạt khi:** người xem đoạn chơi thử phân biệt được hành động của nhân vật và trạng thái bàn/bếp mà không cần nhìn log. Khách nữ/bà lão không đổi thành ông chú, Út Vy không chớp sang idle giữa hai snapshot, chân bếp không nhảy khi đổi ảnh. Không có hình món sai ở bàn hoặc HUD đè bếp. Hai cảnh mẫu phải qua cửa này trước khi làm thêm toàn bộ frame.

### M5 — Tiến trình và lý do chơi lại

- Dùng chiến dịch 5 ngày có sẵn. Nhịp đề xuất: Ngày 1 học thao tác, Ngày 2 thử Món hẹn, Ngày 3–4 đòi hỏi xoay 2 bếp và dọn bàn đúng lúc, Ngày 5 tổng kết những gì đã học. Tăng yêu cầu và cơ hội theo dữ liệu, thử nhiều seed để tránh ngày đòi món mà hầu như không có nguyên liệu.
- Ưu tiên nâng cấp tạo lựa chọn thật. Sau khi kiểm tra bình oxy/đồ bảo hộ hiện có, thử **một** nâng cấp phía quán là đệm ghế cho bàn T1. Giá khởi điểm đề xuất bằng giá cấp đầu của bình oxy, hiệu ứng tăng **10 giây** kiên nhẫn ở T1 từ ngày sau. Người chơi chọn hỗ trợ chuyến lặn hoặc giảm áp lực khi xoay bếp. Đọc giá và hiệu ứng từ catalog, hiển thị rõ bàn được hưởng. Giữ cách dọn bàn bằng một lần E.
- Bảng cuối ngày lấy dữ liệu thật ở server thay vì đọc lại 40 event gần nhất. Ghi nguyên liệu mang về, món đã phục vụ, khách bỏ đi, tiền món, tiền boa, thưởng Món hẹn và thay đổi uy tín. Thêm lượt luyện quán có kho mẫu chạy cùng luật thật, luyện sông dùng seed cố định và gợi ý. Thành tích có khóa theo lượt hoàn tất để tải lại không ghi trùng.

**Đạt khi:** chơi hết 5 ngày, mua nâng cấp có hiệu lực đúng ngày, qua ngày được dù bỏ lỡ đơn hẹn, và thống kê khớp sổ tiền mô phỏng. Có một lượt luyện quán để thử nấu–giao–dọn ngay, không cần đi lại buổi sáng.

### M6 — Nghiệm thu bản local

- Kiểm tra bằng bàn phím và chuột ở Chromium. Thử thêm Firefox cho font, audio và Canvas nếu môi trường có sẵn. Chơi một lượt Ngày 1, một lượt giỏ rỗng và một chiến dịch 5 ngày. Ghi seed, kích thước cửa sổ, thao tác và kết quả. Quay cảnh chuyển dáng, chân bếp và dọn bàn nếu các phần đó đổi.
- Đo FPS ở hai cảnh khi có cá hoặc khách, âm và hiệu ứng. Mục tiêu gần 60 FPS trên máy thử ở 1280×720. Ghi máy và kết quả trước khi kết luận có đạt. Kiểm tra offline, pause khi đang nấu, tải lại, tab nền, thiếu asset và bấm nhanh hai lần.
- Chạy `bash .agents/skills/pre-push-check/check.sh` cho unit test, headless gather/quan cùng seed và đầu vào sai. Chạy thêm headless mode `day` hai lần cùng input/seed nếu đụng chuyển pha. Luật mới dành cho live cần có bài kiểm tra live riêng, vì headless mặc định giữ hành vi theo hợp đồng hiện tại. Cập nhật README, CREDITS và ghi bằng chứng nghiệm thu.

## Nơi bắt đầu trong mã

| Tác vụ | Tệp nên đọc trước |
|---|---|
| Ngưỡng oxy, tuyến sông | `chonoi/sim/gather.py`, `game.contract.json`, phần gather và audio trong `chonoi/web/index.html` |
| Bếp, món nấu trước, đặt/giao món, dọn bàn | `chonoi/sim/quan.py` (`cook_choice`, `_interact`, `_spawn_customer`), `chonoi/live.py` (`state_json`, `cook`), Canvas quán và menu chọn món |
| Chuyển ngày và Món hẹn | `chonoi/sim/day.py`, `chonoi/runner.py`, `chonoi/sim/shop.py` |
| Atlas, hướng đi và điểm neo | `chonoi/web/pixel-art.js`, `chonoi/web/assets/`, `drawUtVy`, `drawAnimatedStove`, `drawAnimatedTable` trong `index.html` |

**Quy ước cho AI triển khai:** giữ các sửa đổi người dùng đang có. Mô phỏng quyết định kết quả, client hiển thị và gửi lệnh. Ưu tiên thêm luật ở live và tái sử dụng luồng mô phỏng hiện có. Nếu cần đổi contract công khai hoặc schema kho, ghi rõ lý do và kiểm tra tương thích trước. Mọi số liệu balance nằm trong dữ liệu. Giữ đầu ra tất định với cùng seed/input. Nêu rõ mốc nào đã chơi thử trên trình duyệt và mốc nào mới qua kiểm tra mã.

**Ý tưởng để dành sau M6:** thử đàn cá đi ngang theo cụm ở một khung giờ có thể học được. Báo trước bằng gợn nước hoặc dấu đàn cá, để người chơi quyết định vòng lại đón đàn hay về bến. Dựng một mẫu với loài cá hiện có trước khi thêm bản đồ hoặc thời tiết. Chỉ đưa vào bản tiếp theo nếu playtest cho thấy buổi sáng vẫn dễ đoán sau khi đã có Món hẹn.

## Đoạn lệnh bàn giao

> Đọc `AGENTS.md` và `docs/game-next-release-plan.md`. Bắt đầu từ M0. Làm lần lượt theo mốc và chỉ đánh dấu xong khi có bằng chứng đạt. Giữ những thay đổi hiện có và tương thích headless. Với hình ảnh, chốt hai cảnh mẫu trong lượt chơi thật rồi mới sản xuất thêm asset. Sau M3, báo bản Ngày 1 đã chơi được tới đâu, kèm lỗi còn lại và kết quả kiểm tra, rồi tiếp tục các mốc sau.
