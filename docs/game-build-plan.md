# Kế hoạch hoàn thiện Quán Ăn Chợ Nổi

Bản 1.0 là game pixel art chơi đơn trên trình duyệt, chạy local. Người chơi vào vai Út Vy, lên kế hoạch lấy nguyên liệu ban ngày, mở quán buổi tối và dùng tiền nâng cấp cho ngày tiếp theo. Bản phát hành phải chơi được từ menu tới tổng kết 5 ngày. Người mới học luật qua Ngày 1, còn người chơi muốn thử nhanh có thể chọn một ca luyện tập.

## Phạm vi và quyết định triển khai

- Giữ Python làm nguồn sự thật cho luật mô phỏng. Giữ máy chủ local và client web hiện có, với Canvas 2D làm renderer cho bản 1.0. Mã hiện tại tạo context 2D và nạp `pixi.min.js`. Tách renderer và giao diện theo nhu cầu thực tế, giữ điểm vào `chonoi.live` và `chonoi.headless`.
- Phát hành với kho đếm theo contract 1.1 hiện hành, 6 nguyên liệu, 6 món, cá sấu, 2 bếp, 4 bàn, 2 dòng nâng cấp và kế hoạch 5 ngày trong `game.contract.json`. Các con số gameplay lấy từ dữ liệu, kể cả khi hiển thị lên HUD. Phần kho cá thể và độ tươi đã có ở một số module và fixture, nhưng tích hợp version qua CLI và `DaySim` còn thiếu. Chuyển schema kho thành mốc riêng sau 1.0.
- Thêm hướng dẫn trong lúc chơi, mục tiêu ngày, bảng kết quả có số liệu thật, phản hồi âm thanh và hình ảnh, chế độ Luyện tập, cài đặt và thành tích cá nhân lưu trên trình duyệt. Phiên chơi đang dở có thể tạm dừng trong tab khi máy chủ còn chạy. Lưu và tiếp tục phiên qua lần khởi động là phạm vi sau 1.0, cùng với điều khiển cảm ứng, tay cầm và phát hành online.
- Ưu tiên bàn phím trên desktop và laptop. Chuẩn nghiệm thu giao diện là vùng 1280×720 và 1024×576, thêm kiểm tra trên màn hình HiDPI. Chạy toàn bộ bằng asset đi kèm repo và thư viện chuẩn Python.

## Vòng chơi và yêu cầu từng màn

| Màn hoặc trạng thái | Người chơi thấy và làm | Điều kiện chuyển |
|---|---|---|
| Menu | Chơi chiến dịch 5 ngày, Luyện thu thập, Luyện mở quán, Cài đặt và Cách chơi | Chọn mục và tải bộ asset cần cho màn kế tiếp. Luyện mở quán bắt đầu bằng một kho mẫu đủ nấu các món được dạy. |
| Chuẩn bị | Má Tư giao thực đơn, thẻ món có số lượng, bảng nguyên liệu cần và gợi ý độ sâu hoặc vị trí | Bấm Bắt đầu mới chạy đồng hồ ca thu thập. |
| Thu thập | Bơi theo mặt cắt ngang của sông. WASD hoặc phím mũi tên để di chuyển, E để hái hoặc cập bến, Space để bắt cá. HUD hiện thời gian, oxy, máu, sức chứa và số lượng đã lấy so với mục tiêu. | Về vùng bến rồi xác nhận qua tương tác, hết giờ hoặc ngất. Ngất bàn giao kho rỗng và có lời giải thích. |
| Trước giờ mở quán | Xem kho bàn giao, món hiện đủ nguyên liệu và món còn thiếu. Có gợi ý thao tác phục vụ lần đầu. | Bấm Mở quán mới chạy đồng hồ ca tối. |
| Mở quán | Di chuyển nhìn từ trên xuống. Xem món và độ kiên nhẫn ở bàn. Dùng E ở bếp để bắt đầu nấu hoặc lấy món chín, rồi E ở đúng bàn để phục vụ. Thông báo khi thiếu món, sai bàn, khách bỏ đi, nhận tiền hoặc tiền boa. | Khi hết ca, chốt thống kê và chuyển sang kết quả ngày. |
| Kết quả ngày | Số khách phục vụ và bỏ đi, doanh thu, boa, thay đổi uy tín, lý do kết thúc buổi thu thập và tiến độ mục tiêu. | Bấm Tiếp tục để vào tiệm nâng cấp. |
| Tiệm nâng cấp | Xem tiền hiện có, cấp hiện tại, giá và chỉ số cấp kế. Mua bình oxy hoặc đồ bảo hộ theo catalog. Phản hồi mua thành công, thiếu tiền hoặc đạt cấp tối đa. | Bấm Tiếp tục khi đã xem xong hoặc mua xong. Nâng cấp có hiệu lực khi Ngày kế bắt đầu. |
| Tổng kết | Xem số ngày hoàn tất, tổng thu, tiền còn, uy tín, điểm và thành tích theo ngày. Có nút Chơi lại và Về menu. | Chỉ ghi thành tích chiến dịch khi lượt đã hoàn tất. |

**Mục tiêu ngày.** Dùng kế hoạch hiện có làm danh sách lộ trình. Chỉ báo tiến độ nguyên liệu theo số lượng giỏ hiện tại. Khi sang quán, giữ riêng số lượng thực tế mang về và số suất phục vụ theo từng món để tổng kết. Thiếu mục tiêu vẫn sang ngày. **Hướng dẫn Ngày 1** đi theo hành động thật: di chuyển → hái → lặn và bắt → nổi lên hồi oxy → về bến → nấu → bưng → phục vụ. Gợi ý có thể bỏ qua và đọc lại, ưu tiên chỉ dẫn ở gần mục tiêu và dùng cùng phím với bản phát hành. Ba mức phản hồi chính là gợi ý theo ngữ cảnh, cảnh báo khẩn và thông báo kết quả.

**Tạm dừng và chơi lại.** Esc/P tạm dừng, nút Tiếp tục khôi phục từ snapshot xác nhận của máy chủ. Xác nhận trước khi chơi lại hoặc bỏ chiến dịch đang chạy. Khi cửa sổ mất focus, thả các phím giữ và đưa phiên chơi vào tạm dừng; khi quay lại, người chơi tự xác nhận tiếp tục. Menu, hướng dẫn đầu ca và kết quả ngày giữ yên đồng hồ gameplay. Tiệm live cho người chơi đủ thời gian đọc và mua, chỉ đóng khi xác nhận. Headless tiếp tục dùng timeout theo contract.

**Cài đặt và thành tích local.** Lưu âm lượng, phụ đề hiệu ứng, tương phản cao và giảm rung/chớp trong `localStorage`. Lưu điểm tốt nhất và tối đa 10 lượt chiến dịch đã hoàn tất kèm seed và số ngày. Dữ liệu có version, key riêng và fallback khi bị hỏng hoặc trình duyệt chặn lưu. Một lượt hoàn tất ghi đúng một lần cho dù client nhận snapshot lặp. Lấy điểm từ mô phỏng. Chế độ Luyện tập hiển thị kết quả riêng cuối ca.

## Chỉ đạo pixel art

Hình ảnh kể cùng một địa điểm qua hai thời điểm. Buổi sáng nhìn ngang thấy bến gỗ, thuyền, mái nhà ven sông, hàng dừa nước, bông súng và bông điên điển. Dưới mặt nước có bọt khí, dải sáng xiên, rong và đáy phù sa. Buổi tối nhìn từ trên xuống, quán có mái và sàn gỗ, bàn ăn, vùng bếp màu hổ phách và phản chiếu đèn trên nước. Trang trí lấy cảm hứng từ chợ nổi miền Tây. Chọn một thiết kế gốc cho Út Vy, giỏ và trang phục có dấu hiệu nhận ra trong cả hai góc nhìn.

| Thành phần | Quy chuẩn hoặc danh mục tối thiểu |
|---|---|
| Lưới hiển thị | World canvas logic 320×180, tile 16×16 px, scale nguyên và letterbox, `imageSmoothingEnabled = false`. Căn pixel ở bước vẽ cuối cùng, giữ tọa độ mô phỏng và nội suy ở đơn vị gốc. HUD và chữ tiếng Việt ở lớp DOM độc lập, khoảng 16–18 CSS px cho nội dung chính, kiểm tra dấu tiếng Việt. |
| Màu | Chốt bảng 32–48 màu dùng chung. Gợi ý màu neo: mực `#142734`, nước sâu `#124E5A`, nước sáng `#4AA292`, gỗ `#98644D`, đèn `#F5B85A`, cảnh báo `#E87861`. Nền giảm tương phản cục bộ quanh nhân vật. Tín hiệu nguy hiểm có hình hoặc chữ đi cùng màu. |
| Út Vy | Atlas khung 32×32 cho hai góc nhìn. Thu thập có đứng 4 frame, bơi 6 frame, bắt/hái 4 frame và trúng đòn 2 frame. Quán có đi 4 hướng × 4 frame, đứng mỗi hướng và lớp phủ bưng món. Neo chân trong quán, neo thân khi bơi. |
| Sinh vật và cây | Cá linh, cá lóc, cá kèo có dáng phân biệt ở kích thước chơi, mỗi loài 4 frame bơi. Cá sấu có bơi và cảnh báo rượt. Ba loài cây có trạng thái sẵn thu và đã hái. |
| Bối cảnh và đạo cụ | Bộ tile bến/nước/rong và bộ tile sàn/quán; các lớp nền xa, bờ, mặt nước, lòng sông, foreground; bếp có rảnh/đang nấu/món chín, bàn có trống/khách chờ/đang ăn, 3 thiết kế khách dùng lại theo bảng màu. Đặt bàn, bếp, bến và cây theo vị trí snapshot hoặc tuning. |
| Món, HUD và hiệu ứng | 6 icon nguyên liệu, 6 icon món, 2 icon nâng cấp, icon oxy/máu/thời gian/uy tín, khung nút và panel. Có bọt khí, gợn nước, vòng tương tác, hơi bếp, cảnh báo oxy và phản hồi phục vụ. Hiệu ứng ngắn và cường độ thấp, giảm hoặc tắt qua cài đặt. |
| Màn chuyển và âm thanh | Một cảnh nền menu và hai lớp chuyển sáng/tối dùng lại tài sản môi trường. Một vòng âm nền nhẹ cho sông và một vòng cho quán, tín hiệu riêng cho hái/bắt, thiếu oxy, cá sấu, món chín, phục vụ và mua. Dùng hoặc tinh chỉnh hệ âm thanh hiện có, mở audio sau thao tác đầu tiên. |

Xuất PNG trong suốt ở kích thước pixel thật. Lưu atlas và manifest cùng nhóm asset, có kích thước khung, tọa độ cắt, điểm neo, tốc độ frame và tên animation. Dùng ID loài, món và trạng thái từ dữ liệu hiện có để tra asset. Tạo asset bằng vẽ tay hoặc ảnh sinh có chỉnh sửa thủ công trên lưới pixel, có quyền sử dụng phù hợp và ghi nguồn ở `CREDITS.md`. Giữ silhouette, hướng sáng, bước đổ bóng và độ dày viền nhất quán. Mỗi loại nhân vật và đạo cụ trọng yếu phải đọc được bằng hình dáng ngay ở mức zoom chơi thực tế.

**Cửa nghiệm thu mỹ thuật.** Trước khi sản xuất toàn bộ atlas, dựng một cảnh lặn có Út Vy, cá, cây, bến và cá sấu và một cảnh quán có khách, bếp, bàn, món và đèn. Cả hai phải chạy với snapshot thật. Chụp hai ảnh 1280×720 và xem thêm lúc đang chuyển động. Đạt khi sprite sắc nét ở mức zoom nguyên, đường viền ít rung, cảnh đêm vẫn nhìn rõ điểm tương tác, và nhận ra nhân vật/cá sấu/món chín mà không cần bật log. Tinh chỉnh hai cảnh cho tới khi đạt, sau đó dùng chúng làm chuẩn cho các cảnh còn lại. Bản phát hành có asset hoàn chỉnh cho toàn bộ danh mục, gồm cả trạng thái hiếm như trúng đòn và khách bỏ đi.

## Kiến trúc triển khai

- **Mô phỏng.** Tiếp tục dùng `Session`, `DaySim`, `GatherSim`, `QuanSim` và `ShopSim`. Giữ hình chiếu [x, d] cho thu thập và [x, z] cho quán. Tính luật tương tác và lựa mục tiêu ở sim; client hiển thị kết quả từ snapshot hoặc dữ liệu gợi ý do live cung cấp. Camera, phản chiếu và hiệu ứng là trình bày. Sprite, camera và nhịp render độc lập với tick gameplay 60 Hz và RNG.
- **Điều phối live.** Có trạng thái mở ca và trạng thái chờ do server xác nhận. Đóng băng trước Ngày 1 và sau mỗi lần đổi pha cần màn giới thiệu/kết quả. Bước chuyển nội bộ vẫn nguyên tử, live chặn bước tiếp cho đến khi màn tương ứng được xác nhận. Tách dừng do màn chuyển khỏi pause thủ công. Đặt chế độ tiệm chờ xác nhận qua tùy chọn chỉ dùng ở live, mặc định sim/headless giữ timeout hiện có. Thu thập thống kê từng ngày ở live từ các event gốc trên máy chủ ngay khi tick chạy, sau đó lưu bản chốt để client lấy lại dù cửa sổ event đã trôi qua.
- **Điều khiển live.** Duy trì lệnh giữ hướng/giữ phím và lệnh một lần cho mua hoặc đóng tiệm. Tách trạng thái đang giữ khỏi nút nhấn một lần. Snapshot là nguồn xác nhận lệnh đã có tác dụng. Bỏ lệnh cũ khi đổi lượt/pha, vô hiệu hóa thao tác đang chờ, giữ nguyên thứ tự gửi và tránh mua lặp khi phản hồi bị mất. Nếu cần bổ sung metadata cho live, dùng ID lượt và ID sự kiện tăng dần để loại trùng khi poll. Hủy hoặc bỏ qua phản hồi từ lượt cũ khi chơi lại. Thử offline, nối lại và giữ tab nền.
- **Client web.** Tách dần `chonoi/web/index.html` thành shell HTML, CSS, client trạng thái/input, renderer thế giới, UI và audio. Tái sử dụng bộ điều khiển còn đúng và đối chiếu chế độ độc lập trên mỗi lần tách. Dùng DOM cho nút, hộp thoại và HUD để có focus, Tab và Enter. Cảnh quán sắp sprite theo trục dọc và điểm neo. Cảnh sông dùng camera đi theo Út Vy, giới hạn bằng bounds và hiển thị hướng về bến khi bến ngoài khung. Reset nội suy khi đổi pha hoặc lượt. Chuẩn hóa việc tải atlas, báo lỗi có nút thử lại, giữ FPS và log kỹ thuật trong chế độ debug.
- **Thư mục và dữ liệu.** Giữ `chonoi/web/` là gốc static. Đặt mã client, stylesheet và `assets/` dưới gốc này. Bổ sung MIME phù hợp cho manifest, font và audio thực sự dùng, kiểm tra tải offline và đường dẫn sai. Dữ liệu cân bằng trong contract, dữ liệu mỹ thuật/nhãn tiếng Việt ở client, cài đặt/điểm số ở storage riêng. Sửa `CREDITS.md` và hướng dẫn chạy khi hoàn thành.

## Thứ tự triển khai và tiêu chí nghiệm thu

### 0. Chốt đường cơ sở

- Kiểm tra Python có chạy trong môi trường thực thi, khởi động live và chạy các lệnh ở cuối tài liệu. Ghi lại lỗi có sẵn kèm lệnh tái hiện, chụp hình gather, quan và shop, ghi thời gian khung hình trên một trình duyệt desktop. Dùng run một ngày và run 5 ngày để phân biệt lỗi ở lần chuyển pha đầu và lỗi tích lũy.
- Rà `chonoi/live.py` và `index.html` trước khi đổi renderer. Hiện server bắt đầu tick ngay khi khởi động. `pendingBuy`/`pendingShopDone` được gán nhưng `currentInput()` chưa đưa chúng vào payload. Đồng thời kiểm tra cạnh pause, màn kết quả ngày và tổng kết khi pha cuối vẫn là shop. Phím R hiện gọi `/restart`; đồng bộ hướng dẫn phím với hành vi thực tế khi làm menu mới.
- **Đạt khi** có cách tái hiện các lỗi kể trên, ghi nhận baseline test và có ảnh so sánh. Ưu tiên lỗi ngăn mở hoặc kết thúc lượt trước khi thay asset.

### 1. Hoàn thành một ngày chơi với giao diện hiện có

- Sửa vòng đời live và chuyển màn theo snapshot; làm nút Bắt đầu, Mở quán, Tiếp tục, Mua, Tiếp tục sau tiệm, Pause và Chơi lại hoạt động. Xác nhận lệnh mua thành công chỉ trừ tiền một lần. Thêm tổng kết từng ngày và tổng kết lượt từ trạng thái thật.
- Viết kiểm tra hồi quy cho lỗi input và cổng chuyển màn. Bao phủ tình huống thu thập thất bại, không đủ hàng, mua thiếu tiền, cấp tối đa, mua đủ đúng giá, bấm nút nhanh, mất focus và chơi lại sau khi xong.
- **Đạt khi** một lượt live Ngày 1 đi tới tổng kết bằng thao tác thật. Đồng hồ đứng yên khi mở menu/chuyển màn/pause. Mua nâng cấp ở Ngày 1 rồi kiểm tra chỉ số đổi ở Ngày 2 trên lượt nhiều ngày. Cùng seed trước và sau thay đổi live cho kết quả headless giống từng byte khi input và contract giữ nguyên.

### 2. Dựng hai cảnh pixel art tham chiếu

- Tách lớp vẽ world khỏi UI và tải atlas tối thiểu. Dựng camera sông bám nhân vật, lớp chiều sâu và chuyển động nước. Dựng sàn quán, ánh bếp, khách và món chín. Nối animation với trạng thái thật thay vì bộ đếm độc lập cho hành động gameplay.
- **Đạt khi** hai cảnh qua cửa nghiệm thu mỹ thuật. Bắt cá, nấu và phục vụ được trên renderer mới. Resize giữ đúng kích thước pixel, tọa độ và thứ tự che khuất.

### 3. Hoàn thiện bộ hình và giao diện

- Sản xuất các atlas còn lại, cảnh menu, màn chuyển, HUD, thẻ thực đơn và icon từng món. Thay thế các hình tạm trong luồng chính. Thêm dấu hiệu tương tác, cảnh báo oxy/nguy hiểm và thông báo nấu/xong món có nhãn. Đồng bộ âm thanh và phụ đề với event, mỗi event phát tối đa một lần.
- **Đạt khi** toàn bộ nội dung 5 ngày có asset hợp lệ. Menu, intro, gather, quan, kết quả, tiệm, pause và tổng kết dùng chung kiểu chữ, khung và màu. Tab và Enter đi được qua mọi menu, cài đặt tương phản/giảm chuyển động có tác dụng khi chơi.

### 4. Hoàn thiện chiến dịch và luyện tập

- Gắn các mục tiêu, bài hướng dẫn theo hành động, kho mẫu luyện quán, thành tích và cài đặt. Dùng một kịch bản seed cố định để chơi hết 5 ngày, thêm hai seed để kiểm tra biến động cá và khách. Điều chỉnh dữ liệu khi playtest cho thấy ngày thiếu cơ hội bắt loại cá cần thiết hoặc có thời gian chờ dài. Ghi rõ thông số cũ, mới và lý do thay đổi. Chạy lại các fixture liên quan.
- **Đạt khi** có hai người mới hoặc hai lượt quan sát độc lập đi hết Ngày 1 sau hướng dẫn trong game. Có một lượt chiến dịch 5 ngày hoàn tất, một lượt không đạt mục tiêu vẫn tới tổng kết, và hai chế độ luyện tập khởi động riêng. Điểm và cài đặt vẫn đọc đúng sau tải lại.

### 5. Kiểm tra và chốt bản local

- Kiểm tra bàn phím, âm thanh, phụ đề, kích thước màn hình, tỷ lệ phóng đại, mất kết nối, refresh, kho rỗng, hết giờ và chơi lại. Dùng ít nhất một trình duyệt Chromium và một lượt kiểm tra Firefox. Ghi thiết bị, trình duyệt, kích thước, seed và bước tái hiện.
- Đo cảnh sông và cảnh quán thật bằng `requestAnimationFrame` hoặc profiler, 30 giây sau khi tải xong trên máy kiểm thử đã ghi cấu hình. Mục tiêu ở 1280×720: xấp xỉ 60 FPS trên màn 60 Hz, 1% khung chậm nhất tương đương tối thiểu 30 FPS, menu sẵn sàng trong 3 giây khi chạy local. `chonoi.bench` là phép đo tham chiếu riêng, ghi số từ trình duyệt để nghiệm thu đồ họa.
- **Đạt khi** hoàn thành checklist phát hành bên dưới. Cập nhật README với lệnh chạy nhanh, điều khiển và cách chơi chiến dịch/luyện tập. Bàn giao ảnh cảnh sông, cảnh quán và màn tổng kết từ phiên thực. Bản phát hành nằm trong repo local.

## Lệnh kiểm tra

Chạy từ thư mục gốc. Trên PowerShell, dùng `$env:PYTHONPATH = 'tests;.'` rồi chạy phần `python3 -m unittest ...`; dùng `python` nếu đó là tên lệnh của môi trường. Script Bash và cấu hình CLI tự động dùng `python3`, nên kiểm tra lệnh đó riêng trước khi gọi script.

```sh
PYTHONPATH=tests:. python3 -m unittest discover -s tests -v
bash .agents/skills/pre-push-check/check.sh
python3 -m chonoi.headless --mode day --seed 1 --days 5 --ticks 120000 --out out.jsonl
python3 -m chonoi.soak --seed 7 --days 10 --out soak.json
python3 -m chonoi.bench --seed 42 --duration 30 --out bench.json
python3 -m chonoi.live --mode day --days 5 --seed 1
```

Kiểm tra dòng `end` của lượt 5 ngày có `days_completed: 5` và `reason: "days_complete"`. Lượt đó kiểm tra thời gian và chuyển pha tự động. Dùng trình duyệt hoặc fixture có input để nghiệm thu việc bắt cá, phục vụ và mua đồ. Chạy headless ngày hai lần với cùng seed, cùng input và so từng byte. Soak báo số ngày hoàn tất và số lỗi, còn `pre-push-check` bao phủ gather, quan và exit 2 khi đầu vào sai.

## Checklist phát hành

- [ ] Từ clone sạch, một lệnh live chạy được bản chiến dịch. Asset tải đủ và không có yêu cầu CDN.
- [ ] Chơi thật hết 5 ngày, có kết quả từng ngày và tổng kết khớp trạng thái mô phỏng.
- [ ] Hướng dẫn, luyện tập, pause, nâng cấp, replay, cài đặt và điểm cá nhân hoạt động.
- [ ] Cảnh sông và quán qua các tiêu chí mỹ thuật, hiệu năng và bố cục. HUD đọc được, thao tác báo hiệu bằng hình hoặc chữ, phụ đề hiện khi bật.
- [ ] Unit test, headless tất định và trường hợp đầu vào sai qua kiểm tra. Soak hoàn thành, không crash. Ghi lại kết quả màn hình thật và môi trường đo.
- [ ] `README.md` phản ánh đúng hành vi và `CREDITS.md` ghi nguồn các asset thực dùng.

## Handoff cho AI triển khai

Đọc `AGENTS.md`, `game.contract.json`, `chonoi/runner.py`, `chonoi/sim/day.py`, `chonoi/live.py` và `chonoi/web/index.html` trước khi bắt đầu Mốc 0. Thực hiện theo thứ tự mốc. Ở cuối mỗi mốc ghi tệp thay đổi, lệnh kiểm tra cùng kết quả thực tế, bước tái hiện trong trình duyệt và ảnh khi có thay đổi hình ảnh. Dùng tiêu chí “Đạt khi” để quyết định mốc đã hoàn thành. Nếu phải đổi schema hoặc đổi một luật lớn, ghi tác động tới phiên bản hiện tại và cách kiểm chứng trước khi triển khai.
