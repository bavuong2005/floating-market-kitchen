# Quán Ăn Chợ Nổi · Kế hoạch nâng cấp trải nghiệm

**Trải nghiệm đích.** Buổi sáng, Út Vy nhìn thấy con cá lóc giật mình, quyết định đuổi thêm một nhịp hay ngoi lên. Buổi tối, nghe chuông B2 dù đang dọn T1, nhìn đĩa và biết ngay ai đang chờ. Cuối ngày, người chơi giải thích được vì sao chuyến đi sông của mình dẫn đến thực đơn và tiền boa hôm nay. Dùng ba tình huống đó để quyết định hiệu ứng nào đáng giữ.

## Cơ sở thiết kế

| Đã có trong dự án | Việc cần giải quyết |
|---|---|
| Python điều khiển mô phỏng theo tick. Trình duyệt lấy trạng thái qua HTTP, vẽ bằng Canvas 2D trong vòng requestAnimationFrame. PixiJS được nạp cục bộ. | Poll kết thúc rồi hẹn lần tiếp theo sau 24 ms. Một sự kiện có thể xuất hiện trong nhiều phản hồi. Hiệu ứng phải dùng cùng kết quả sim, chạy đúng một lần và độc lập với tần số vẽ. |
| Trong index.html, updateParticles trừ tuổi theo dt nhưng cộng vị trí và giảm rung theo frame. frame() đặt phép dịch camera trước cả drawGather/drawQuan và nhiều lớp UI. | Chỉnh quỹ đạo trên màn 60/120 Hz và giữ điểm bấm cố định khi nhân vật trúng đòn. |
| Sông có nền vẽ sẵn, ba mốc cảnh quan, hai tuyến khởi hành, cá lóc báo động rồi lao. Quán có hai bếp, quầy hai ô, kho cá thể, món hẹn, khách quen, bàn bẩn. | Làm rõ chi phí oxy của từng tuyến và nguyên liệu dùng chung giữa các món. Số phần tối đa tính riêng từng món dễ làm người chơi dự trù thừa. |
| Có nhà nổi, dáng đi và bưng dọc, khách ăn theo nhân vật, chân dung thoại, Tiny5, hai chủ đề nhạc, âm nền, chuông món chín, phụ đề và tuỳ chọn dễ đọc. | Trong ảnh lưu vision-restaurant-1024x576.png, thông tin cạnh hai khách ở mép sàn tranh chỗ với nhãn bàn. Ảnh vision-river-day-1.png cho thấy nền trời và mặt nước đã giàu chi tiết. Ưu tiên phân cấp độ sáng và chữ. |

Mốc đối chiếu lịch sử trong [biên bản V0–V7](docs/proof/vision-implementation-status.md) là 188 test chạy, 4 bỏ qua, một chiến dịch Edge seed 1 kết thúc với 926 điểm. Có ngày bot ngất rồi bán cháo. Đây là bằng chứng luồng chơi chạy tới kết thúc. Muốn đánh giá độ khó, phải ghi cả chiến thuật và nguyên nhân thất bại. Khi triển khai, lấy số đo mới trên cùng máy trước khi sửa.

**Phong cách tham chiếu.** Học cách *Dave the Diver* nối đồ đánh bắt ban ngày với việc phục vụ buổi tối. Áp dụng vào kho nguyên liệu và món Việt. Học cách *Stardew Valley* gắn việc thường ngày với người dân quen mặt. Ở quán của Vy, người chơi nhận ra Chú Bảy từ chân dung, món ưa thích và lượt ghé sau. Tạo hình, giao diện và giai điệu dùng chất liệu riêng của miền Tây. [Dave the Diver — MINTROCKET](https://store.steampowered.com/app/1868140/DAVE_THE_DIVER/) · [Stardew Valley — ConcernedApe](https://www.stardewvalley.net/)

**Bảng màu định hướng.** Nước sâu `#183744`, nước gần mặt `#398A82`, lá súng `#75985A`, gỗ tối `#563A32`, gỗ sáng `#AD7649`, ánh đèn `#F1B956`, chữ ngà `#FFF2D2`, cảnh báo `#D75C54`. Dùng bảng này cho UI, hiệu ứng và các mảng vẽ mới. Giữ sắc da, khăn và màu món ăn trong atlas gốc. Dùng đường viền tối một pixel nguồn cho vật tương tác, giảm tương phản ở hậu cảnh. Tên món và cảnh báo luôn có chữ hoặc hình riêng.

## Quy trình nghiệm thu cho cả năm phase

Trước Phase 1, dùng save thử riêng, chạy bộ kiểm tra và lưu baseline ở thư mục riêng dưới `docs/proof/improvement/`. Ghi commit nếu có, trạng thái workspace, phiên bản Python/trình duyệt, kích thước viewport, DPR, seed và input. Lưu đầu ra chuẩn của cả contract và v2 để so sau thay đổi. Tạo hai ảnh đối chứng từ lượt chơi live. Các ảnh cũ chỉ để đối chiếu lịch sử.

Sau **mỗi** phase, chạy đủ bốn bước bên dưới, ghi lệnh, mã thoát, kết quả, giới hạn và đường dẫn bằng chứng ngay dưới phase. Sửa và chạy lại mọi bước bị ảnh hưởng trước khi đánh dấu ô tương ứng.

1. Chạy build theo `build_cmd` trong `game.contract.json` (hiện là `true`), rồi kiểm tra cú pháp thực bằng `python3 -m compileall -q chonoi tools tests`. Trên Windows dựng gói thực bằng CPython 3.11 với `python3 tools/build_local_release.py`. Thử mở trang từ gói ở cổng riêng.
2. Kiểm tra tĩnh JS bằng `node --check` cho các tệp JS do dự án sửa và từng script nội tuyến thực thi trong index.html, trích ra tệp tạm UTF-8. Parse các JSON đã đổi. Chạy linter của repo nếu được cấu hình khi triển khai. Hiện CI chỉ có build và unittest.
3. Chạy `bash .agents/skills/pre-push-check/check.sh` và test hồi quy riêng của phase. Script bao gồm unittest, kiểm tra tất định và mã thoát 2. Khi sửa ruleset/save, chạy thêm `python3 -m unittest discover -s tests -p test_vision_campaign.py -v`. Dùng `PYTHONPATH=tests:.` trong Bash hoặc `$env:PYTHONPATH='tests;.'` trong PowerShell cho unittest.
4. Trên server live, thực hiện ca thử của phase bằng phím/chuột, quan sát lỗi JS, HTTP và hành vi runtime. Dùng harness Edge hiện có trong `docs/proof/`. Dữ liệu dựng sẵn chỉ thiết lập điểm bắt đầu. Các bước bắt, nấu, giao và dọn phải đi qua input thật. Bằng chứng gắn với đúng phiên và ruleset.

## Phase 1 · Game feel và phản hồi thao tác

- [x] Phase 1 đạt nghiệm thu

**Kết quả triển khai 28/11/2026.** Đã sửa phản hồi theo thời gian, giới hạn 96 hạt, neo chữ tại bàn, prime và chống phát lại theo số lần xuất hiện. tools/check_web.cjs kiểm tra cú pháp đầy đủ, hai sự kiện cùng tick và 30/60/120 Hz. phase-1/live-actions.json ghi bắt hụt, cá sấu cắn, pause/resume và peak âm 0,0578. Pre-push đầu phase chạy 188 bài, 4 bỏ qua. Bộ cuối được chạy lại sau các sửa phát sinh. Ảnh đối chứng nằm trong baseline và phase-1. Pose giữ góc lặn hiện có.

**Mục tiêu.** Theo nhịp bắt cá của Dave the Diver, người chơi phân biệt được chạm, hụt và bị tấn công ngay ở vị trí hành động. Bên quán, ưu tiên nhận biết đúng bếp và bàn giữa nhiều sự kiện đồng thời.

**Tệp.** Sửa `chonoi/web/index.html` ở poll, checkEventsForFX, processSfxFromEvents và frame. Tạo `chonoi/web/feedback.js` cho vòng đời hiệu ứng và `chonoi/web/presentation.json` cho số đo trình bày. Dùng lại phép chiếu của hai cảnh và atlas hiện có. Thêm ca hồi quy vào harness khi cơ chế lọc sự kiện thay đổi.

| Sự kiện xác nhận | Tín hiệu tại chỗ | Giá trị thử đầu tiên |
|---|---|---|
| fish_caught | Cá biến vào giỏ theo luật hiện có, bọt bật ra tại vị trí vừa bắt, ô nhận cá sáng một nhịp | 6–8 hạt, 140–220 ms, giữ pose tay 40 ms, rung riêng cảnh 1 px trong 65 ms |
| catch_missed | Cử động tay thu về, hai bọt tan ngay đầu tay | 90 ms, không rung, gộp báo hụt trong 200 ms |
| Mất máu do cá sấu | Lùi hình nhân vật theo hướng tránh rồi trả về vị trí sim, nháy đường viền | Dịch tối đa 2 px, giữ pose 55 ms, rung cảnh tối đa 3 px trong 110 ms |
| dish_ready | Nắp nồi nhấc nhẹ, hơi nước và ký hiệu chín bám đúng B1/B2 | 2 px, 120 ms, ký hiệu giữ cho tới khi lấy món |
| served / table_cleaned / paid | Đĩa chạm mặt bàn, khăn quét hoặc tiền boa nổi tại đúng bàn | Pose 160–250 ms, chữ tiền nổi 12 px trong 450 ms |

Pixel trong bảng là pixel logic ở bố cục tham chiếu 1280×720. Tính vận tốc theo px/s, tuổi theo ms, suy giảm rung theo thời gian. Chặn dt sau khi tab ngủ. Chiếu neo thế giới sang màn hình một lần trước khi vẽ hạt, giữ lớp HUD ngoài transform rung. Hitstop chỉ giữ pose/FX cục bộ. Input, oxy, khách và đồng hồ server vẫn tiến bình thường. Rời vị trí sẽ huỷ pose phục vụ. Reduced motion bỏ rung và dịch nhân vật, thay bằng đổi viền.

Một lần poll nhận cả đuôi sự kiện. Prime im lặng lúc mở, reset theo phiên/restart/resume. Phân biệt các sự kiện cùng tick bằng dữ liệu định danh và thứ tự xuất hiện của các bản ghi trùng nhau. Tránh lưu lịch sử vô hạn. Dùng lại đường phát phụ đề/âm thanh cho cùng sự kiện. Lấy điểm bắt từ mẫu vị trí gần nhất của cá hoặc Vy, lấy điểm boa từ table_id.

**Đạt khi** cùng input có cùng kho, ví, tick logic và sự kiện trước/sau. Phát lại hai snapshot chồng lặp chứa hai sự kiện cùng tick, mỗi sự kiện hiện/phát đúng một lần. Trong lượt thật bắt được, bắt hụt, bị cắn, bật tạm dừng khi rung và phục vụ một bàn. Đo quãng đi hạt và thời gian pose bằng dt giả lập 30/60/120 Hz, sai lệch tối đa 1 px và một frame của mỗi tần số. Bật giảm chuyển động vẫn nhận biết đủ kết quả.

## Phase 2 · Pixel UI/UX cho sông và nhà nổi

- [x] Phase 2 đạt nghiệm thu

**Kết quả triển khai 28/11/2026.** Đã thu HUD còn 72 px, mở rộng nhà nổi, dùng chung hình chữ nhật nút, hỗ trợ phím hướng trong menu bếp và thêm bảng kho. Có ảnh hai cỡ màn, phase-2/dpr2.png và live-actions.json xác nhận nấu bằng bàn phím, DPR 2. Sau lần lỗi ghép bố cục, đã khôi phục script, kiểm tra đủ thẻ đóng và chạy lại hai cảnh. Kiểm tra cú pháp hiện nằm trong tools/check_web.cjs để chặn hồi quy này.

**Mục tiêu.** Học cách Stardew Valley đặt công cụ và tài nguyên trong những ô có vị trí ổn định. Mắt người chơi đi từ cá đến giỏ, hoặc từ bong bóng gọi món đến bàn. HUD để dành vùng trung tâm cho hành động.

**Tệp.** Sửa `chonoi/web/index.html` ở fit, drawGather, drawQuan, menu bếp, thoại, pause và vùng nhận input. Tạo `chonoi/web/ui-layout.js` để trả về các hình chữ nhật dùng chung cho vẽ, focus và hit-test. Mở rộng `presentation.json`. Dùng `dishes-atlas.json`, `dialogue-portraits-atlas.json`, Tiny5 và font dễ đọc đang có. Mở rộng `docs/proof/check-live-visuals.ps1` cho kiểm tra bố cục.

**Bố cục.** Dùng lưới 4 px, lề 12 px, khoảng cách 8 px. Ở 1280×720 dành tối đa 72 px cho thanh trên và 64 px cho giỏ/phím dưới. Ở 1024×576 giữ oxy, giờ, món cầm và yêu cầu khách trong một hàng hoặc cụm sát mép. Đưa kho chi tiết vào bảng mở theo ý muốn. Tính vùng sân chơi sau khi chia HUD rồi mới chiếu sàn, bếp, bến và nhân vật. Tách tâm hiển thị sprite khỏi điểm tương tác của sim.

**Nhãn và điều khiển.** Bong bóng đơn gồm hình món, tên, mã bàn, dấu chờ/đang ăn. Đặt lần lượt phía trên, lệch trái rồi lệch phải theo vùng trống. Nếu va nhau, giữ nhãn của bàn đang tương tác và thu nhãn phụ còn hình + mã bàn. Phụ đề có vùng riêng. Dùng Tiny5 cho số/nhãn ngắn, font dễ đọc cho thoại dài khi bật tuỳ chọn. Đo bằng measureText sau khi font tải, thử “lẩu cá linh điên điển”. Dùng chung hitbox tối thiểu 36×36 CSS px, viền focus sáng hai lớp. Menu bếp hỗ trợ phím hướng, Enter, Esc và chuột. Khi modal mở, phím E và di chuyển không lọt xuống sân. Trả focus về đúng thao tác sau khi đóng.

**Đạt khi** ở cả hai kích thước, DPR 1 và 2, hai bếp chuyển idle/cooking/ready vẫn thấy trọn miệng bếp, giỏ đủ tải vẫn đọc được ô đang chọn, bong bóng không che mặt khách mục tiêu. Lưu ảnh sông, quán đông và menu bếp. Dùng riêng bàn phím rồi riêng chuột để chọn món và pause/resume. Thử tương phản cao, font dễ đọc, phụ đề, tên món dài và mất focus khi giữ phím. Chữ thường trên nền bảng đạt tương phản ít nhất 4,5:1.

## Phase 3 · Quyết định đầu ngày và cân bằng thực đơn

- [x] Phase 3 đạt nghiệm thu

**Kết quả triển khai 28/11/2026.** Đã có ghim món, giá/nguyên liệu thiếu, chi phí oxy từng tuyến, dự trù theo kho rảnh và số món đã nấu. Hai test mới kiểm tra snapshot chỉ đọc và ca nguyên liệu lẻ. phase-3/deep-live.json xác nhận ghim và chọn tuyến sâu bằng chuột rồi bắt cá. compare_routes.py ghi sáu lượt ở ticks mặc định qua LiveGame và lưu input. Seed 1 tuyến bờ có 170k doanh thu và 40k boa, tuyến sâu 130k và 32k, seed 19 bot gặp cá sấu và phải bán cháo. Đây là kết quả chính sách tự động. Luật cân bằng v2 giữ nguyên. Đã sửa lỗi live bị kẹt khi kho có nguyên liệu lẻ nhưng không đủ công thức.

**Mục tiêu.** Nối chuyến lặn với một quyết định kinh doanh như Dave the Diver. Người chơi có thể định bán món gì, thấy cái giá của việc đổi ý và ứng biến khi chỉ đem về một phần nguyên liệu.

**Tệp.** Sửa `chonoi/live.py` để cung cấp dữ liệu dự trù chỉ đọc, `chonoi/sim/quan.py` nếu cần dùng chung phép tính nguyên liệu khả dụng, `chonoi/web/index.html` cho chốt ngày, giỏ, chọn thực đơn và tổng kết. Đọc công thức từ `game.contract.json`, món hẹn và nâng cấp từ `chonoi/live-features.json`. Test trong `tests/test_pacing_features.py`, `tests/test_vision_campaign.py`. Đối chiếu `chonoi/rulesets.py`, `chonoi/checkpoint.py`, `chonoi/headless.py` trước khi thay đổi dữ liệu luật.

**Quyết định cụ thể.** Sau đối thoại của Bà và Vy, ngay trên màn chốt hiện có, cho ghim một món vào giỏ. Thẻ món hiện nguyên liệu còn thiếu và tiền bán cơ bản. Thẻ tuyến bờ/sâu hiện vị trí xuất phát, chi phí oxy đúng theo route_choices và món hẹn nếu có. Cho đổi/bỏ ghim tự do. Chỉ tiêu ngày vẫn hiện riêng. Ở bến cho thấy thực đơn nào làm được từ chuyến này. Kho trống vẫn chọn cháo hoặc đóng sớm. Tối cho thử ưu tiên món nhanh hay món lời cao trong tối đa ba ô thực đơn hiện có.

**Thuật toán dự trù.** Mỗi lần thay thứ tự, sao kho khả dụng, loại cá thể ươn và nguyên liệu đang giữ cho đơn khác bằng logic sim hiện có. Với từng món theo ưu tiên, cấp một suất nếu đủ, trừ trên bản sao, lặp vòng cho đến khi hết suất khả thi. Cho biết số suất khả thi cùng lúc và nguyên liệu giới hạn. Ví dụ với hai món giả định cùng cần một bông súng, kho chỉ có một bông thì tổng dự trù tối đa là một suất. Suất có sẵn trên quầy tính riêng. Server vẫn kiểm tra lại lúc nhận đơn và POST /cook. Ghim là ý định giao diện theo ngày, reset đúng lúc qua ngày/chơi mới. Giữ lời thoại ngắn theo kết quả thật, ví dụ “Còn thiếu một bông súng mới đủ phần thứ hai”.

**Cân bằng bằng dữ liệu.** Baseline và bản mới cùng chạy hai chiến thuật bờ/món nhanh và sâu/món hẹn trên seeds 1, 7, 19 với input ghi lại, thời lượng mặc định. Ghi giây tới lần bắt đầu tiên, oxy thấp nhất, số phần thật/số dự trù, doanh thu, boa, lượt ngất, thời gian bếp rảnh và nguyên nhân. Mục tiêu ngày 1 của kịch bản nhập môn là có hành động thu hoạch trong 30 giây và phục vụ được một suất từ đồ tự kiếm. Tuyến sâu phải có ít nhất một tình huống quan sát được đáng đổi oxy để hoàn thành thêm suất hoặc món hẹn. Điều chỉnh hướng dẫn, dự báo và bố trí nhãn trước. Nếu cần đổi xác suất, giá, oxy hay thưởng, ghi trước/sau, khai báo ruleset mới riêng, giữ CLI contract, v2, fingerprint và khả năng mở save cũ. Kiểm tra đường chọn ruleset thực tế từ launcher/live/headless. Điều chỉnh thuần dự báo dùng nguyên v2.

**Đạt khi** dự trù khớp kho với món dùng chung nguyên liệu, kho rỗng, cá ươn, đơn giữ trước và phần đã nấu. Thử thay ưu tiên, nấu trước khi có khách, giao đúng bàn, đợi ăn, dọn rồi đón khách tiếp theo. Bảng so sánh sáu lượt ghi rõ hồ sơ đầu vào và thể hiện ít nhất một quyết định đổi món có lợi. Ghim/xem dự trù nhiều lần không trừ kho, chạy đồng hồ sớm hoặc thay đổi sự kiện của cùng input. Save v2 cũ tiếp tục được.

## Phase 4 · Hai cảnh mẫu, ánh sáng và âm thanh 8-bit

- [x] Phase 4 đạt nghiệm thu

**Kết quả triển khai 28/11/2026.** Có phase-4/river.png, quan.png, hai ảnh 1024 và hai WebM với track VP8/Opus được xác nhận trong media-tracks.json. Kịch bản quán chạy hai bếp, lật cá, giao cho Chú Bảy rồi dọn T1. Đã thêm hai âm cao độ chuông theo bếp, gợn nước, bọt khi lặn và hơi nồi bằng Canvas. Các atlas hiện có được dùng cho hai mẫu. Chưa kiểm âm sắc qua loa/tai nghe vật lý. Không phát sinh bộ ảnh sản xuất hàng loạt.

**Mục tiêu.** Học Dave the Diver ở cách phân tầng nước, học Stardew Valley ở khả năng nhận ra một địa điểm qua sắc sáng và âm nền. Buổi sáng lấy ánh phản trên nước làm điểm sáng. Buổi tối dồn ánh đèn vào chỗ trao đĩa. Một tiếng chuông phải giúp người chơi tìm đúng bếp.

**Tệp.** Sửa `chonoi/web/pixel-art.js`, `chonoi/web/index.html`, `chonoi/web/chiptune.js`, `presentation.json`. Chỉ thêm frame thật sự cần vào atlas PNG + manifest dưới `chonoi/web/assets/`. Ưu tiên `river-background`, `floating-house-atlas`, `restaurant-atlas` và `vision-props-atlas`. Kiểm tra `vy-carry-vertical-atlas` và các atlas khách ăn. Cập nhật `CREDITS.md` nếu có tài nguyên mới cần ghi công.

**Mẫu sông.** Chụp lúc Vy lặn gần rễ, cá lóc sắp lao, trên mặt còn thấy ghe. Dùng ba lớp giá trị sáng, cụm lá và rễ xếp thành khoảng trống cho thân cá. Hai frame gợn mặt nước ở 4 Hz, bọt 1–3 px phát 2–4 hạt/s. Dùng đúng surface_depth từ snapshot để chuyển pose và âm lọc. Dáng nổi đứng, bơi ngang, lặn và hướng quay phải khớp chuyển động.

**Mẫu quán.** Một bếp đang nấu, một bếp chín, có khách chờ và Vy bưng món qua bàn. Neo đáy từng frame bếp về cùng chân bếp, lưu bù riêng trong manifest nếu vùng cắt khác nhau. Giữ tỉ lệ nguồn ở cả bốn hướng bưng. Dải sáng đèn vàng sau silhouette, hơi nồi tối đa ba cụm, bóng chân cố định xuống sàn. Khách giữ đúng diện mạo khi đợi, ăn, rời bàn. So cả frame đứng/chạy xuống, tránh xen idle khi giữ S.

**Âm thanh.** Dùng bus và hai bài chiptune sẵn có. Tạo hai biến thể chuông bằng cùng âm sắc, B2 cao hơn B1 một quãng ba, phụ đề ghi mã bếp. Ưu tiên chuông và cảnh báo oxy trên tiếng xèo. Thử hạ nhạc 4 dB trong 180 ms khi chuông reo, hồi 250 ms. Khi hai bếp chín gần nhau, phát đủ hai nốt, cách tối thiểu 70 ms. Bám sự kiện đã xác nhận ở Phase 1. Chuyển lọc âm sông bằng ramp khoảng 120 ms tại ngưỡng lặn, giữ lời thoại Bà/Vy nghe tách biệt và slider, mute, pause, phụ đề hoạt động. Giá trị âm là điểm xuất phát để thử trong bản phối.

**Cổng sản xuất.** Dựng đúng hai cảnh mẫu trên luồng chơi live, lưu mỗi cảnh một PNG và clip có tiếng 1280×720, thêm ảnh 1024×576. Trong clip sông phải thấy bắt cá và giỏ đổi. Trong clip quán phải thấy bếp đổi trạng thái, giao đĩa, khách ăn và bàn cần dọn. Xem lại ảnh/clip để kiểm tra neo, che khuất và liên hệ âm–hình. Sửa mẫu, chụp lại đến khi qua rồi mới nhân rộng cùng quy chuẩn cho sprite cần chỉnh.

**Đạt khi** hai bộ bằng chứng đạt cổng trên, vị trí đáy bếp lệch tối đa 1 px logic giữa ba trạng thái, không méo tỉ lệ nhân vật, chữ không đè khách, mute vẫn báo đúng bếp bằng hình và phụ đề. Kiểm tra track âm có tín hiệu, ghi timestamp chuông so với dish_ready (mục tiêu dưới 150 ms sau khi client nhận event, trừ khoảng lệch có chủ đích của nốt thứ hai). Nếu chưa nghe trên loa thật, ghi rõ giới hạn về âm sắc.

## Phase 5 · Kiểm thử toàn chiến dịch, hiệu năng và phát hành

- [x] Phase 5 đạt nghiệm thu

**Kết quả triển khai 28/11/2026.** 190 test chạy, 186 đạt và 4 bỏ qua theo điều kiện hợp đồng cũ. Cả sáu cặp ruleset/mode lặp đúng byte. Chiến dịch Edge seed 1 hoàn thành năm ngày ở thời lượng mặc định với 1.163 điểm, có thưởng món hẹn 15k và mua nâng cấp. Đã tiếp tục checkpoint ngày 3 sau sửa ca nguyên liệu lẻ và checkpoint ngày 5 sau lỗi chuyển màn của script QA. P95 CPU vẽ sông/quán 1,1/1,3 ms; p95 khoảng cách frame 13,7/8,7 ms. Mười vòng pause/mute không còn oscillator mới sau một giây. ZIP đã dựng lại, chạy bằng runtime đóng gói trong đường dẫn có khoảng trắng và PATH sạch. Biên bản đầy đủ tại docs/proof/improvement/results.md. Giới hạn còn lại là thử nghe trên thiết bị vật lý, máy Windows độc lập và người chơi mới.

**Mục tiêu.** Giữ nhịp bắt–nấu–giao rõ như hai game tham chiếu đến tận ngày 5, kể cả lúc hai bếp và nhiều bàn cùng đổi trạng thái.

**Tệp.** Tái dùng `docs/proof/verify-vision-sample.ps1`, `docs/proof/verify-vision-campaign.ps1`, `docs/proof/check-live-visuals.ps1`, `tests/test_live_release.py` và `tools/build_local_release.py`. Ghi biên bản tại `docs/proof/improvement/results.md`. Chỉ tối ưu điểm nóng đã đo trong index.html, feedback.js, pixel-art.js hoặc chiptune.js.

**Đo.** Cùng máy, trình duyệt và viewport 1280×720, ghi 60 giây chơi sau 10 giây làm nóng cho từng cảnh, cùng seed và đoạn input. Tách thời gian CPU vẽ frame, khoảng cách hai frame, chi phí poll và số hạt/voice đang sống. Mục tiêu p95 CPU vẽ ≤12 ms, p95 khoảng cách frame ≤20 ms trên màn 60 Hz khi tab ở foreground. So trước/sau trên cùng thiết bị. Giới hạn 96 hạt sống, ưu tiên hạt thông báo trên hơi/bọt nền. Chỉ cache hậu cảnh nếu trace cho thấy tốn thời gian. Sau mười vòng menu–chơi–pause, số timer, listener và nguồn âm hoạt động trở về mức nền trong 1 giây sau khi tắt âm/đóng cảnh, trừ bus dùng chung có chủ đích.

**Ma trận nghiệm thu.**

| Ca thử | Điều kiện đạt |
|---|---|
| CLI contract, v2 và bất kỳ ruleset mới | Chạy đôi cùng seed ở gather/quan/day, so byte đầu ra từng cặp. Với contract và v2 cũ, so thêm baseline trước sửa có cùng contract, input và tham số. Tham số sai trả mã 2. |
| Save và tương tác | Dùng save thử tạo từ bản trước, tiếp tục ở đầu ca, mua nâng cấp, qua ngày, đóng/mở server rồi kiểm tra ví, kho và chọn món. Thử pause, mất focus, hai tab và gửi lặp một thao tác mua/nấu. |
| Chiến dịch live | Seed 1, thời gian mặc định, năm ngày bằng input trình duyệt, kể cả chốt món, phục vụ, dọn, mua và kết thúc. Có lượt định tuyến sâu và lượt bờ, ít nhất một món hẹn. Thử tay trắng bằng ca riêng. Lưu log và /report, phân biệt ca fixture với chiến dịch. |
| Đồ họa và audio | Hai cỡ màn Phase 2, thu phóng/DPR, giảm chuyển động, tương phản cao, đổi font, mute/phụ đề, tên tiếng Việt dài. Kết hợp ảnh với log sự kiện. Đọc lại clip và ghi hạn chế thiết bị nghe/màn hình. |
| Gói gửi người chơi | Zip Windows từ CPython 3.11. Giải nén vào đường dẫn có khoảng trắng, chạy launcher bằng runtime đóng gói với PATH không có Python ngoài, mở game, tải manifest/ảnh/font/JS/config, bắt cá, lưu và tiếp tục. Ghi SHA-256, lỗi console/HTTP, số test pass/skip và lý do skip. |

**Đạt khi** đủ năm hàng trên và cổng chung đều xanh. Ghi p50/p95, cách đo và thiết bị trong biên bản. Nếu hụt ngân sách, xác định frame đắt nhất, sửa, đo lại cùng kịch bản. Phân biệt kết quả tự động với nhận xét người chơi thật. Chỉ đánh dấu phase cuối sau khi kiểm tra ZIP vừa dựng.
