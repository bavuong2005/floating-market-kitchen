# Quán Ăn Chợ Nổi — Định hướng hoàn thiện và mở rộng

Ngày viết 28/11/2026. Dành cho chủ dự án và AI triển khai.

Tài liệu này đề xuất hướng phát triển từ mã nguồn hiện tại. Các mục bên dưới là công việc tương lai, chưa được đánh dấu hoàn thành. Những con số cân bằng là giả thuyết khởi điểm, cần đo bằng lượt chơi thật trước khi chốt. Đợt rà để viết tài liệu gồm đọc code, dữ liệu và bằng chứng đã có trong repo, chưa có playtest mới.

## 1. Trải nghiệm muốn đạt

Người chơi là Út Vy, cùng Bà Tư gây dựng một quán nhỏ trên sông. Mỗi ngày bắt đầu bằng một cuộc trò chuyện có chuyện để mong đợi. Buổi sáng phải đọc dòng nước, chọn cá, tính oxy và quyết định khi nào nên quay về. Buổi tối biến giỏ nguyên liệu thành thực đơn, xoay bếp, chăm khách và dành dụm để quán thay đổi qua từng ngày.

Ba cảm giác cần giữ xuyên suốt:

- **Chuyến đi có chuyện để kể.** Nhớ được lần men theo bụi súng, đợi cá đi qua, suýt hết oxy rồi về kịp một đơn hẹn.
- **Quán là nơi mình chăm chút.** Khách quen nhận ra mình, đồ mua xuất hiện trong cảnh, bố trí quán làm công việc thuận tay hơn.
- **Ngày mai có điều muốn thử.** Một món mới, một tuyến mới hoặc một người khách có chuyện dang dở.

Chiều sâu nên đến từ những lựa chọn liên hệ với nhau. Chọn đi xa buổi sáng có thể mang về nguyên liệu quý nhưng giảm độ tươi. Chọn món nhanh buổi tối giúp giữ khách nhưng dùng nguyên liệu dành cho món đặc biệt. Mua thùng giữ lạnh hỗ trợ chuyến dài, còn nâng bếp giúp xử lý ca đông.

### Mẫu một ngày đáng chơi

1. Bà nhắc khách quen chiều nay ghé, Út thấy còn thiếu cá cho món người đó thích.
2. Người chơi chọn mang giỏ thường và đi nhánh ven bờ để tìm bông súng trước.
3. Gặp đàn cá đúng loại ở cửa lạch, quyết định đổi hướng dù oxy chỉ còn vừa đủ.
4. Về bến với giỏ chưa đầy nhưng đủ cho thực đơn đã chọn.
5. Ở quán, nấu sẵn món nhanh cho đợt đầu, giữ một bếp cho khách hẹn.
6. Một bàn cần dọn đúng lúc món hẹn chín, người chơi phải quyết định thứ tự.
7. Cuối ngày thấy món nào kiếm tiền, nguyên liệu nào phí và Bà nhận xét đúng việc vừa xảy ra.
8. Mua một cải tiến, nhìn thấy nó được lắp vào quán ở ngày sau.

## 2. Hiện trạng đã có và khoảng trống

Các tệp tham chiếu chính là [luật gather](../chonoi/sim/gather.py), [luật quán](../chonoi/sim/quan.py), [vòng ngày](../chonoi/sim/day.py), [live](../chonoi/live.py), [Canvas](../chonoi/web/index.html), [dữ liệu live](../chonoi/live-features.json) và [hồ sơ nghiệm thu trước](proof/next-release-m2-m6.md).

| Mảng | Đã có trong repo | Khoảng trống đáng giải quyết |
|---|---|---|
| Buổi sáng | Hai lựa chọn xuất phát, oxy, máu, cá bơi, bắt cá gần nhất, rau hồi lại, cá sấu, giỏ và độ tươi theo phiên bản kho | Đọc hành vi cá còn ít, bản đồ ít điểm đáng nhớ, lựa chọn tuyến chủ yếu ở điểm xuất phát |
| Quán | Chọn món nấu, nấu trước, hai bếp, quầy hai ô, khách gọi món, giao món, ăn, thanh toán, dọn bàn | Người chơi chưa tự quyết thực đơn trước ca, khách ít cá tính, chuỗi hành động dễ lặp |
| Tiến trình | Năm kế hoạch ngày, tiền, uy tín, nâng oxy/máu, đệm ghế T1, Món hẹn từ Ngày 2 | Ít thay đổi hữu hình dài hạn, thiếu đích đến cho câu chuyện, chưa có hồ sơ lưu chiến dịch hoàn chỉnh |
| Hình ảnh | Nền sông, atlas cá/rau/nhân vật, nhà nổi mới, hình món, bước chân và cử chỉ | Cần thống nhất tỉ lệ, điểm chân, độ phân giải và kiểm tra tất cả hướng bưng món |
| Thoại | Bà và Út nói chuyện đầu ngày, chữ hiện dần, âm chiptune, sau đó hiện chỉ tiêu | Cấu trúc thoại còn cố định, chân dung cắt từ sprite, chưa phản hồi ngày trước |
| Âm thanh | Hai bản chiptune, âm môi trường và thao tác, cảnh báo, ba mức âm lượng, phụ đề | Chưa có đợt nghe cân âm đầy đủ, nhạc cần phát triển chủ đề và chuyển cảnh |
| Độ bền | Test, mô phỏng tất định, scenario mẫu, benchmark/soak, script kiểm tra Edge | Chưa có luồng lưu/khôi phục chiến dịch và phát hành cho người không dùng terminal |

### Những điều phải rà trước khi thêm cơ chế

- Live hiện dùng `fish_per_catch = 1`, trong khi sản lượng ở hợp đồng còn cá linh 3 và cá kèo 2. Khi cân bản thương mại, phải ghi rõ bộ luật được thử.
- Giỏ hiện có sức chứa 12 theo dữ liệu gather. Kiểm tra đủ chỗ và đủ thời gian cho mục tiêu từng ngày sau thay đổi một lần bắt bằng một con.
- Ngưỡng nổi/lặn, hao oxy và hình nhân vật cần cùng phản ánh một trạng thái server.
- Tên gọi, nhãn người nói và nội dung nên thống nhất Bà Tư — Út Vy trong toàn bộ game.
- R hiện gửi lệnh restart ở giao diện. README có mô tả R về bến, cần sửa sự khác nhau này trước khi đưa người mới chơi.
- Độ tươi có nhiều dạng kho cũ. Tính năng mới phải xác định hỗ trợ kho đếm hay kho cá thể và cách chuyển đổi.

## 3. Ưu tiên đầu tư

P0 là nền tảng cần ổn định trước khi mở rộng. P1 tạo chiều sâu cho bản chơi tiếp theo. P2 dành cho khi vòng chơi chính đã được kiểm chứng.

| Ưu tiên | Hạng mục | Giá trị cho người chơi | Phụ thuộc |
|---|---|---|---|
| P0 | Lưu tiến trình, khôi phục và phím điều khiển rõ | Dám chơi lâu, tránh mất cả chiến dịch | Phiên bản dữ liệu lưu |
| P0 | Sửa tỉ lệ sprite và ổn định input | Điều khiển, chuyển động đáng tin cậy | Manifest và vòng nhận input |
| P0 | Đo lại nhịp một ngày | Biết đoạn nào thực sự vui hoặc kéo dài | Log tóm tắt và playtest |
| P1 | Cá có hành vi, báo trước tình huống bắt | Buổi sáng có kỹ năng học được | Logic cá, hoạt ảnh, tín hiệu âm |
| P1 | Tự chốt thực đơn từ giỏ đồ | Buổi sáng và ca tối liên hệ rõ | Kho, giữ nguyên liệu, khách gọi món |
| P1 | Nâng cấp làm thay đổi cảnh và cách chơi | Có lý do kiếm tiền ngày sau | Catalog, lưu tiến trình |
| P1 | Khách quen và thoại theo diễn biến | Có tình cảm với quán và nhân vật | Dữ liệu thoại, kết quả ngày |
| P1 | Bản hoàn chỉnh 5 ngày, kết thúc có ý nghĩa | Chơi tới đích và muốn chơi lại | Tất cả mục P1 cốt lõi |
| P2 | Bố trí đồ trong các vị trí định sẵn | Tự thiết kế quán vừa tay | Vùng đi lại và tương tác ổn định |
| P2 | Thủy triều, thời tiết nhẹ | Đổi kế hoạch mỗi ngày | Tuyến sông, báo trước, cân bằng |
| P2 | Chế độ tự do và thử thách theo seed | Chơi lại sau khi xong chuyện | Vòng 5 ngày đã tốt |

**Nếu chỉ làm ba cải tiến lớn tiếp theo:** lưu chiến dịch, buổi sáng có cá đọc được hành vi, và tự chọn thực đơn buổi tối. Ba phần này giúp người chơi sở hữu hành trình từ đầu tới cuối.

## 4. P0 — Làm cho bản hiện tại đủ tin cậy

### 4.1. Lưu chiến dịch và tiếp tục

Mục tiêu đầu tiên là đóng game hôm nay rồi mở lại vào đầu ngày hoặc ở màn chuẩn bị ca tối.

- Tự lưu tại đầu ngày và sau khi bàn giao nguyên liệu, trước khi ca tối chạy giờ.
- Lưu sau khi mua nâng cấp thành công để người chơi không mất món vừa mua.
- Dùng nút **Tiếp tục** trên menu, hiển thị ngày, tiền và thời điểm checkpoint trong giao diện.
- Khi tạo lượt mới, cho xem hồ sơ hiện tại và xác nhận ghi đè bằng thao tác trong game.
- Mở màn hình cài đặt hoặc đọc thoại không làm tiến trình bị ghi đè bằng trạng thái tạm.
- Giai đoạn đầu lưu tại ranh giới pha. Nếu đóng giữa ca, báo rõ sẽ chơi lại từ đầu ca vừa lưu.

Đề xuất hồ sơ lưu gồm `save_version`, `ruleset_version`, seed, checkpoint, ngày, tiền, uy tín, nâng cấp, nguyên liệu cá thể, trạng thái Món hẹn, cờ truyện, thống kê và trạng thái RNG cần thiết. Xác định rõ các quầy/bếp/khách rỗng khi checkpoint được tạo.

Lưu trên server local, ghi tệp tạm rồi thay thế nguyên tử, giữ một bản dự phòng. Dùng vùng lưu riêng với hồ sơ có tên, tránh ghi đè fixture hoặc dữ liệu cấu hình. Khi phiên bản thay đổi, có hàm migrate và kiểm tra dữ liệu trước khi chạy sim. Nếu hỏng, cho khôi phục bản dự phòng hoặc bắt đầu lượt mới với thông báo cụ thể.

**Nghiệm thu**

- Tắt tiến trình Python sau khi mua nâng cấp rồi mở lại vẫn có tiền và cấp nâng đúng.
- Tải lại trang và bấm tiếp tục nhiều lần không cộng tiền, phần thưởng hay nhân đôi nguyên liệu.
- Cùng checkpoint và cùng input tạo cùng kết quả gameplay sau khôi phục.
- Dữ liệu lưu cũ được migrate hoặc báo không tương thích có cách khôi phục.
- Nếu có nhiều tab, chỉ một tab được điều khiển một phiên tại một thời điểm, tab còn lại xem trạng thái hoặc nhận thông báo tiếp quản.

### 4.2. Input, focus và trạng thái chờ

- Hiện bảng điều khiển đúng với lệnh đang dùng. Đổi restart sang nút menu có xác nhận hoặc một tổ hợp riêng, tránh nhấn nhầm R mất ngày.
- Khi mất focus hoặc mất kết nối, thả mọi phím đang giữ. Quay lại tab không làm Út tự bơi/chạy tiếp.
- Chốt chính sách single-player khi tab nền. Đề xuất server tự pause sau khi client báo mất focus, có cơ chế ngắt input khi client mất liên lạc.
- Mở menu pause chặn thao tác nấu, giao, mua và thao tác từ nút cũ.
- Gửi lại một yêu cầu mua/nấu sau timeout phải nhận lại kết quả cũ hoặc bị từ chối rõ ràng. Dùng mã hành động khi thao tác có thể bị gửi lại.
- Nút đang gửi hiện trạng thái ngắn, lỗi mạng giữ nguyên lựa chọn để thử lại.

### 4.3. Chỉnh sprite một lần cho có hệ thống

Các lỗi ép ngang idle và bưng món cho thấy đang có tỉ lệ rải rác trong code.

- Manifest khai báo vùng nguồn, kích thước hiển thị chuẩn, điểm chân, điểm đặt món và hướng gốc.
- Cùng một nhân vật dùng một chiều cao chuẩn giữa idle, chạy và bưng món.
- Dáng lặn dùng hướng gốc rõ ràng, góc xoay áp dụng theo vận tốc từ server. Khi dừng, giữ hướng cuối.
- Neo món vào tay theo từng frame. Khi đi lên, món có thể bị thân che một phần theo góc nhìn.
- Tất cả trạng thái bếp dùng chung chân bếp. Hình nồi được đặt ở điểm riêng.

**Nghiệm thu:** một clip quay đủ bốn hướng, đứng lại, bưng, đặt, dọn và đổi bếp, không nhảy chân hoặc thay đổi bề rộng bất thường.

## 5. Buổi sáng — Biến sông thành một nơi đáng khám phá

### 5.1. Cá có hành vi để người chơi học

Giữ một lần bắt lấy một cá thể. Trước khi tăng số loài, làm ba loài hiện có dễ phân biệt bằng chuyển động.

| Loài | Hành vi đề xuất | Điều người chơi học |
|---|---|---|
| Cá linh | Bơi thành nhóm nhỏ, có nhịp lượn và đoạn chậm khi đổi hướng | Canh đón hướng đi, bắt con tách nhóm |
| Cá lóc | Đi đơn, thường gần vùng rong, đứng chậm rồi lao ngắn | Áp sát lúc cá chậm, tránh đuổi sau đuôi |
| Cá kèo | Bơi gần nền đáy hoặc điểm bùn nông, núp ngắn rồi ló ra | Quan sát tín hiệu và chọn thời điểm |

Làm mẫu với cá lóc trước. Một trạng thái **chậm → cảnh giác → lao tránh → bình thường** là đủ cho vòng đầu. Khoảng cách phát hiện, tốc độ, thời gian báo trước và hồi trạng thái đều lấy từ dữ liệu.

Khi cá vào tầm, thay đổi nhẹ sắc viền hoặc nhịp vẫy để báo cơ hội. Người chơi đã yêu cầu bỏ vòng tròn quanh nhân vật, vì vậy tín hiệu nên nằm trên con cá hoặc bằng âm ngắn.

Nếu bấm bắt hụt, có cử chỉ quơ tay ngắn và tiếng nước nhẹ. Không tiêu hao dài khiến người chơi đứng chờ. Khi có nhiều cá trong tầm, ưu tiên ổn định theo khoảng cách rồi ID. Nếu về sau cho chọn mục tiêu, phải hiển thị con đang được nhắm.

**Nghiệm thu**

- Người thử phân biệt được ba kiểu cá sau vài lần gặp.
- Cá không sinh trúng người chơi, nằm trong hình nền hoặc đổi hướng liên tục khó đọc.
- Cá đã bắt biến mất cùng lúc giỏ tăng một ô.
- Ở mật độ cá mục tiêu, còn thời gian trở về an toàn với trang bị đầu game.
- Bắt cá vẫn dùng một phím quen thuộc, người mới có thể thành công sau hướng dẫn ngắn.

### 5.2. Ba vùng sông có địa hình gợi nhớ

Mở rộng từ hai tuyến có sẵn thành ba vùng nhận diện bằng cảnh và nguyên liệu.

| Vùng | Điểm nhận diện | Tài nguyên, áp lực và giá trị |
|---|---|---|
| Ven bến | Cọc ghe, bụi súng, đáy sáng, tiếng mái chèo | Dễ lên mặt nước, nguyên liệu phổ thông, đủ học Ngày 1 |
| Lạch lau | Rễ cây, rong dài, luồng nước hẹp | Cá kèo và rau khác, phải chọn đường vòng, còn đường thoát |
| Vũng sâu | Thân cây chìm, ánh sáng lam, đáy tối hơn | Cá cho món hẹn, chuyến đi cần oxy và lộ trình rõ |

Mỗi vùng cần một điểm vào, một dấu mốc dễ nhớ và một đường lên mặt nước dễ nhận ra. Vùng sâu mở sau khi người chơi đã hiểu oxy, có lời Bà báo trước.

Bản đầu giữ một không gian liền mạch với camera theo Út khi cần. Nếu dùng camera cuộn, UI, hướng quay về bến và báo mặt nước phải hoạt động ở mọi vị trí.

### 5.3. Quyết định quay về và giỏ đồ

- Giỏ hiện từng cá thể. Có thao tác chọn một ô để thả lại nguyên liệu nếu đầy, kèm xác nhận gọn khi vật đó cần cho đơn hẹn.
- Cho ghim tối đa hai mục tiêu nguyên liệu, hiển thị số đủ/thiếu ngay trên HUD.
- Khi đủ nguyên liệu cho thực đơn hoặc Món hẹn, báo một lần và để người chơi tự quyết đi tiếp.
- Có chỉ hướng về bến khi ở xa. Chỉ hướng đi cùng tên bến hoặc cọc mốc, tránh lạm dụng biểu tượng phủ kín mặt sông.
- Khi oxy xuống thấp, giảm nhạc, tăng nhịp báo và giữ chỉ dẫn hướng lên rõ ràng.
- Với việc tự quay về bến bằng phím, cần chốt chi phí thời gian/hao tươi và luật áp dụng. Thử phương án bơi về trực tiếp trước khi thêm dịch chuyển.

### 5.4. Cá sấu có cảnh báo công bằng

Chốt chuỗi **tuần tra → phát hiện → báo chuẩn bị → đuổi ngắn → mất dấu → quay lại**. Trước lúc lao, có đổi tư thế, tiếng nước và dấu hướng.

- Cảnh báo phải xuất hiện trước khi người chơi bị mất máu, kể cả cá sấu vừa từ ngoài camera đi vào.
- Khi trúng, có khoảng bất tử, phản hồi số đồ bị rơi và đường thoát.
- Hạ số vùng nguy hiểm ở đầu game. Nâng thử thách bằng đường đi và nhịp di chuyển thay vì chỉ tăng tốc.
- Không đặt nguyên liệu bắt buộc duy nhất vào điểm có nguy cơ bị chặn hoàn toàn.

### 5.5. Sự kiện sông sau khi hành vi cá đã tốt

Thử một đàn cá đi qua theo giờ có thể học được. Gợn nước và tiếng Bà gợi ý trước, người chơi chọn đợi đàn hay tiếp tục hái.

Sau đó mới thử dòng chảy nhẹ ở một đoạn ngắn. Lực đẩy có giới hạn và tín hiệu rong/ngọn nước chỉ hướng. Đưa thủy triều và mưa vào bản sau nếu chúng tạo lựa chọn tuyến, thời điểm, thực đơn hoặc trang bị có thể hiểu được.

## 6. Ca tối — Cho người chơi vận hành một quán của mình

### 6.1. Chốt thực đơn trước khi mở quán

Đây là tính năng gameplay nên đầu tư đầu tiên phía quán.

- Sau khi cập bến, hiển thị nguyên liệu thực có, món có thể nấu và số phần tối đa.
- Người chơi chọn khoảng 2–3 món trong ca đầu, thêm một vị trí khi tiến trình cho phép.
- Mỗi món có giá bán, thời gian nấu, nguyên liệu và hình rõ ràng.
- Có công cụ dự tính số phần theo món. Nếu hai món dùng chung cá lóc, phần tổng phải trừ cùng một kho.
- Chỉ tiêu Bà đưa đầu ngày trở thành kế hoạch gợi ý và cơ hội thưởng. Thiếu một nguyên liệu vẫn có thể đổi món để cứu ca.
- Món hẹn hiển thị phần nguyên liệu cần giữ riêng. Có thể từ chối giữ với thông báo hệ quả.
- Khách chỉ gọi món đang bán và còn khả năng làm, tính cả món nấu trước chưa gắn đơn.

**Đường dữ liệu cần chốt**

`giỏ bàn giao → menu đã chọn → khả năng phục vụ theo kho → khách đặt → giữ nguyên liệu → nấu → món chín → giao → ăn → trả tiền → bàn bẩn → dọn`

Mỗi bước có chủ sở hữu rõ. Một phần món chỉ ở một nơi. Nếu giữ nguyên liệu cho đơn hẹn, phần đó phải được trừ khỏi số lượng menu thường.

**Nghiệm thu**

- Giỏ chỉ có cá lóc và bông súng vẫn chọn được ca hợp lệ.
- Hai món dùng chung nguyên liệu không tạo đơn vượt số phần có thể nấu.
- Thay menu trước khi mở ca không mất nguyên liệu.
- Đổi menu trong ca, nếu được hỗ trợ sau này, chỉ ảnh hưởng khách chưa đặt.
- Món dự phòng có giá trị rõ ràng và không tạo vòng kiếm tiền vô hạn.

### 6.2. Khách có nhu cầu khác nhau

Bắt đầu với ba kiểu, dùng thông tin nhìn thấy trước khi người chơi quyết định.

| Kiểu khách | Dấu hiệu | Khác biệt tạo quyết định |
|---|---|---|
| Khách đi chợ | Giỏ nhỏ, cử chỉ nhìn giờ | Ít kiên nhẫn, thích món nhanh, ăn nhanh để xoay bàn |
| Khách quen | Gọi tên Út, có hình nhận diện | Một món ưa thích đã biết, thưởng quan hệ khi phục vụ đúng |
| Khách ăn thong thả | Đặt nón, ngồi thư giãn | Chờ lâu hơn nhưng chiếm bàn lâu, trả giá tiêu chuẩn |

Đừng thêm kiểu khách nếu chỉ thay màu thanh kiên nhẫn. Mỗi kiểu cần khác về lựa chọn món, thời điểm nấu hoặc xoay bàn. Bản thử đầu nên giữ tiền boa dự đoán được.

### 6.3. Bếp có thao tác đáng cân nhắc

Trước tiên đánh giá hai bếp + quầy + thực đơn đã đủ bận chưa. Nếu thời gian chờ còn lớn, thử một thao tác canh lửa cho riêng món nướng:

- Món báo một cửa sổ lật cá bằng màu than và tiếng xèo.
- Đứng gần, bấm E một lần để lật, không cần chuỗi phím.
- Làm đúng tăng chất lượng hoặc một khoản thưởng công khai.
- Bỏ lỡ vẫn ra món bình thường trong chế độ thường ở vòng thử đầu.
- Nếu playtest chứng minh có chỗ cho rủi ro, mới thêm mức cháy với báo trước và cách hạ lửa.

Mỗi món chỉ nên có tối đa một thao tác chủ động trong bản đầu. Hai món cùng chín phải có đủ thời gian để xử lý bằng tốc độ đi bộ hiện có.

### 6.4. Chất lượng món và tốc độ phục vụ

Thử ba mức chất lượng dễ giải thích: ngon, thường, nguội. Chất lượng dựa trên độ tươi đầu vào và thời gian từ chín đến giao, sau khi xác nhận dữ liệu kho hỗ trợ.

Không tính độ tươi nguyên liệu đã dùng lần thứ hai lên món đang chín. Khóa giá/điểm chất lượng ở đúng thời điểm được thiết kế và hiển thị lý do thay đổi.

Tiền boa gắn với trải nghiệm từng bàn. Nếu thêm chuỗi phục vụ tốt, chuỗi chỉ tăng thưởng phụ có giới hạn. Một lỗi không xóa tiền món đã kiếm được.

### 6.5. Quầy món và dọn bàn

- Quầy hai ô hiển thị hình, tên ngắn, bàn nhận và thời gian chín còn lại nếu có cơ chế nguội.
- Tại mỗi thời điểm chỉ một mục tiêu E được chọn. Tô sáng đồ đang được tương tác, kèm hành động cụ thể.
- Khi đứng giữa bếp và quầy, ưu tiên theo khoảng cách và giữ mục tiêu đủ ổn định để không nhảy qua lại.
- Khi đang bưng món, E ở bếp trống không mở menu nấu che mất thao tác giao/đặt quầy.
- Bàn bẩn có bát và đũa rõ, khách mới đợi ngoài quán hoặc có thông báo cần bàn sạch.
- Dọn bàn có cử chỉ ngắn, thử khoảng 0,25–0,4 giây. Di chuyển có thể hủy phần hình, phần luật chỉ hoàn tất một lần.

## 7. Tiến trình — Mỗi khoản tiền làm quán thay đổi

### 7.1. Nâng cấp theo lựa chọn

| Nâng cấp | Tác dụng thử nghiệm | Thay đổi nhìn thấy | Ràng buộc cân bằng |
|---|---|---|---|
| Bình oxy | Giữ hai cấp đang có | Bình và dây khác nhẹ | Kiểm tra số chuyến tăng thêm, tránh buộc mua ngay |
| Giỏ rộng | Thêm số ô nhỏ | Giỏ lớn hơn hoặc thêm ngăn | Đi cùng mục tiêu ngày và thời gian |
| Thùng giữ lạnh | Giảm hao tươi phần nguyên liệu trong thùng | Thùng bên quầy, nắp mở khi bàn giao | Sức chứa giới hạn, xác định cách chọn cá thể |
| Bếp cải tiến | Một bếp giảm thời gian hoặc mở thao tác lửa | Lò và ống khói mới | Chọn giữa tốc độ và giữ món ấm |
| Khay giữ ấm | Giảm nguội ở quầy | Khay có nắp, hơi ấm | Chỉ thêm khi cơ chế nguội đã có |
| Đệm ghế | Mở rộng từ T1 hiện tại | Đệm có hình trên đúng bàn | Công khai bàn nào và ngày có hiệu lực |
| Đèn, hoa, bảng hiệu | Mở lựa chọn trang trí | Quán đổi rõ từ xa | Món trang trí thuần hình ảnh ghi rõ điều đó |

Khởi điểm nên cho người chơi thường đủ mua một nâng cấp nhỏ sau Ngày 1 hoặc Ngày 2. Thử giá oxy cấp đầu đang có là 200k với thu nhập thực, rồi so sánh một nâng cấp phía quán cùng tầm giá.

Không dùng doanh thu giả định của người chơi hoàn hảo để đặt giá. Đo lượt mới chơi, lượt trung bình và lượt thành thạo.

### 7.2. Mục tiêu dài hạn có hình ảnh kết thúc

Đề xuất mục tiêu câu chuyện là sửa và mở lại quán nổi của gia đình. Chia thành ba thay đổi dễ nhìn:

1. Quán gọn gàng, có bảng hiệu và khu bếp được sửa.
2. Quán có đèn, khách quen và thực đơn riêng.
3. Một buổi chợ đông làm lễ mở quán, Bà và Út cùng tiếp khách.

Giữ hình nhà nổi hiện có làm nền nghệ thuật. Nếu muốn phiên bản đầu quán cũ hơn, tạo một biến thể vừa đủ và có dữ liệu stage, tránh tháo bỏ nâng cấp người chơi đã mua.

### 7.3. Bố trí quán ở các vị trí định sẵn

Thử ba sơ đồ được thiết kế sẵn hoặc các ô đặt đồ cho bếp/quầy/bàn. Người chơi có thể chọn bếp gần quầy hay gần bàn đông.

Trước khi xác nhận, kiểm tra lối đi tới tất cả bàn và bếp. Các vị trí hợp lệ hiển thị trên sàn, lưu bằng ID vị trí. Dùng cùng tọa độ cho render, va chạm và tương tác.

Chỉ triển khai sau khi test cho thấy bố trí ảnh hưởng quyết định và không tạo sơ đồ vượt trội tuyệt đối.

## 8. Câu chuyện và đối thoại

### 8.1. Hai bà cháu có phản ứng với ngày trước

Giữ đoạn đầu ngày ngắn, khoảng 2–5 lượt thoại. Mỗi đoạn nên có một trong ba việc: nhắc kế hoạch, phản hồi kết quả, hé một chuyện mới.

Ví dụ:

> Bà Tư — Hôm qua con giữ được cá tươi, chú Bảy khen món nướng dữ lắm.
>
> Út Vy — Vậy bữa nay con ghé lạch cũ coi có cá lóc nữa không nghen bà.
>
> Bà Tư — Ghé thì ghé, nhớ chừa đường về. Tối nay mình còn món hẹn của dì Sáu.

Nếu hôm qua giỏ rỗng hoặc có khách bỏ đi, dùng lời khác hỗ trợ người chơi. Đừng khen sai kết quả thật.

### 8.2. Đưa nội dung thoại ra dữ liệu

Đề xuất tệp dữ liệu gồm ID đoạn, ngày, điều kiện, độ ưu tiên, người nói, biểu cảm, văn bản và sự kiện kích hoạt. Biến số chỉ tiêu được chèn qua formatter dùng dữ liệu server.

- Chọn đoạn theo ưu tiên ổn định, có đoạn mặc định nếu thiếu điều kiện.
- Cờ đã xem chỉ được lưu khi qua mốc phù hợp. Tải lại khi đang thoại có thể xem lại mà không phát thưởng.
- Sau đoạn truyện, mở bảng chỉ tiêu vẫn giữ quyền chọn tuyến và Món hẹn.
- Có tốc độ chữ chậm/vừa/nhanh/tức thì, bỏ qua bằng phím và chuột.
- Giảm chuyển động có thể cho chữ hiện ngay. Âm thoại dừng khi bỏ qua, mất focus hoặc câu đã hết.
- Làm chân dung riêng cho Bà và Út với 3 biểu cảm trước. Tên và khuôn mặt đọc được ở 1024×576.

### 8.3. Khách quen với một câu chuyện ngắn

Bắt đầu với hai người có ngoại hình, món thích và đoạn kết riêng. Quan hệ tăng khi phục vụ một lần đủ điều kiện trong ngày, tránh farm bằng thao tác lặp.

Thưởng quan hệ nên mở món, gợi ý tuyến hoặc đồ trang trí. Nếu mở nguyên liệu bắt buộc, phải có con đường thay thế để người chơi không mắc kẹt.

### 8.4. Nhịp câu chuyện 5 ngày

| Ngày | Cơ chế mới chính | Nhịp truyện | Điều người chơi thấy cuối ngày |
|---|---|---|---|
| 1 | Lặn, bắt, nấu, giao, dọn | Hai bà cháu mở lại quán | Có tiền và một thay đổi nhỏ |
| 2 | Món hẹn và chọn menu | Khách quen đầu tiên quay lại | Biết mình thích đi sông hay xoay bếp hơn |
| 3 | Một vùng sông khác | Nghe chuyện món ăn của gia đình | Mở công thức hoặc nguyên liệu mới |
| 4 | Hai bếp và một lần canh lửa | Chuẩn bị buổi chợ đông | Tự chọn nâng cấp cho ngày cuối |
| 5 | Vận dụng các cơ chế đã học | Buổi mở quán có Bà, Út và khách quen | Cảnh kết, báo cáo và mở chơi tự do |

Một ngày thất bại làm giảm phần thưởng hoặc thay thoại, vẫn có đường tới ngày sau. Ngày 5 nên có kết quả theo thành tích mà vẫn kết thúc câu chuyện.

## 9. Hình ảnh — Làm đẹp có chủ đích

### 9.1. Quy chuẩn art cần chốt

- Chọn một mức chi tiết cho nhân vật, vật thể và nền. Giữ cạnh pixel rõ ở kích thước chơi thực tế.
- Dùng bảng màu nhất quán cho gỗ, nước, đèn và màu áo nhân vật. Thử cảnh sáng và tối cạnh nhau.
- Manifest chứa kích thước frame, điểm neo, điểm tay, chu kỳ frame và hướng gốc.
- Lưu bố cục mỗi atlas bằng lưới có vùng đệm. Ưu tiên tọa độ nguyên cho atlas mới, tránh tràn pixel sang ô kế.
- Đặt tên theo vai trò như `vy_carry_south_02`, `guest_elder_eat_01`. Tên trong code, manifest và danh sách asset phải khớp.
- Asset thiếu tải được báo trong công cụ phát triển, giao diện vẫn có hình dự phòng dễ hiểu.

### 9.2. Danh sách asset theo thứ tự giá trị

| Thứ tự | Bộ hình | Mức đầu tiên cần làm |
|---|---|---|
| 1 | Út Vy bưng món đủ hướng | Tối thiểu 3 nhịp/hướng, giữ đúng món trong tay |
| 2 | Bắt hụt, bắt được, hái rau | Cử chỉ ngắn và phản hồi tại vật thể |
| 3 | Khách chờ/ăn/rời bàn | Giữ nguyên nhận diện người, đồ ăn và bát bẩn |
| 4 | Cá chậm, cảnh giác, lao tránh | Làm một loài mẫu rồi kiểm tra trước |
| 5 | Ba biểu cảm Bà và Út | Bình thường, vui, lo nhẹ, chân dung riêng |
| 6 | Nâng cấp quán | Bếp, đệm, thùng lạnh hiện đúng cấp |
| 7 | Dấu mốc sông | Rễ, bụi lau, thân cây, cọc bến riêng cho từng vùng |
| 8 | Cảnh mở/quán đông/kết ngày cuối | Làm khi gameplay và camera đã chốt |

### 9.3. Những chi tiết nhỏ đáng thêm

Sóng tách khi Út bơi nổi, bọt khí chạy theo nhịp lặn, cụm rong đung đưa nhẹ, ánh cá lướt qua đáy. Trong quán có bóng chân, khói đúng bếp đang nấu, món chín nhấp hơi, ánh đèn phản chiếu bị chia thành các dải nước.

Hạn chế hạt và chuyển động khi người chơi bật giảm chuyển động. Tách hiệu ứng trang trí khỏi cảnh báo oxy, món chín và cá sấu để cảnh báo vẫn đọc được.

### 9.4. Quy trình sản xuất bằng imagegen

1. Chọn một ảnh tham chiếu nhân vật và bảng màu chuẩn.
2. Tạo một frame hoặc một bộ ngắn với góc máy, hướng, kích thước và khoảng trống rõ.
3. Kiểm tra tay/chân, nhận diện, alpha và mức chi tiết.
4. Đóng atlas, khai báo manifest, ghép vào sim thật.
5. Chụp 1280×720 và 1024×576, quay clip hành động, xem ở tốc độ thường.
6. Sửa kích thước/điểm neo trước khi làm nhiều frame.
7. Ghi nguồn và cách tạo vào CREDITS.

Tiêu chí duyệt là hình rõ khi chơi thật. Hình phóng lớn đẹp nhưng khó nhận ra món ở ô giỏ cần được chỉnh tiếp.

## 10. Âm thanh và nhạc

### 10.1. Phát triển hai chủ đề đang có

| Bối cảnh | Hướng nhạc | Chuyển đổi |
|---|---|---|
| Menu và sáng sớm | Chủ đề ngắn, gợi cảm giác khởi hành | Nhường khoảng trống cho giọng chiptune |
| Bơi trên mặt | Giai điệu nhẹ, bass gọn, nhịp vừa | Thêm nhạc cụ theo vùng ở bản sau |
| Lặn | Giữ motif, giảm âm cao và nhịp phụ | Crossfade ngắn khi qua ngưỡng |
| Quán vừa mở | Biến thể ấm, tiết tấu rõ | Tăng một lớp khi khách đông |
| Oxy nguy hiểm | Hạ nhạc để nhường tín hiệu | Trở về mức cũ khi an toàn |
| Cuối ngày | Câu kết ngắn theo kết quả | Dừng êm trước thoại |

Hai bản chiptune hiện có là điểm khởi đầu. Phát triển mỗi bản thành vòng 60–90 giây có đoạn thưa/dày. Dùng một motif chung để tạo nhận diện cho game.

### 10.2. Cân âm và ưu tiên

- Thứ tự cần nghe rõ là nguy hiểm, món chín, thao tác thành công, thoại, nhạc và môi trường.
- Khi có thoại, hạ nhạc nhẹ. Giọng Bà trầm, Út sáng, có biến thiên nhỏ theo âm tiết nhưng không nhảy cao độ quá mạnh.
- Hai bếp chín có âm khác nhẹ hoặc lệch nhau đủ để nhận ra, đi cùng nhãn B1/B2.
- Khi nhiều cá bị tác động cùng lúc, giới hạn số tiếng phát trong một khoảng ngắn.
- Pause hoặc tab nền dừng nhạc/âm vòng, resume không phát dồn sự kiện cũ.
- Chỉnh ba mức âm lượng dùng thang nghe hợp lý, lưu riêng và có nút khôi phục mặc định.

**Nghiệm thu bằng nghe thật:** tai nghe và loa laptop, hai bếp cùng chín, oxy thấp khi nhạc đang chạy, thoại dài, tắt âm nhưng giữ phụ đề. Đo tín hiệu xác nhận phát được âm, còn độ dễ chịu và phân biệt âm cần người nghe đánh giá.

## 11. Giao diện và khả năng tiếp cận

### 11.1. Giữ đủ thông tin để quyết định

Buổi sáng ưu tiên oxy, giỏ, số còn thiếu và đường về. Ca tối ưu tiên bàn đang chờ, bếp đang nấu/chín, món trong tay và mục tiêu E. Nhật ký kỹ thuật chỉ mở khi debug.

- Font pixel dùng cho tiêu đề, nhãn ngắn và thoại nếu đọc rõ tiếng Việt. Có tùy chọn font dễ đọc cho nội dung dài.
- Tên món dài được xuống dòng hoặc rút gọn có chủ đích, tránh ép ngang chữ bằng `maxWidth` đến mức khó đọc.
- Thiếu nguyên liệu ghi tên và số thiếu, giao nhầm bàn chỉ đúng bàn cần tới.
- Màu đi cùng hình hoặc chữ cho độ tươi, nguy hiểm và trạng thái bếp.
- Popup bếp/quầy dùng được bằng phím, có focus rõ. Tab và Enter không kích hoạt nút bị che phía dưới.
- Thêm ánh sáng/độ tương phản dễ đọc, giảm rung/chớp và tốc độ thoại.

### 11.2. Hướng dẫn từ hành động thật

Ngày 1 chỉ nhắc việc đang cần. Lặn lần đầu nhắc oxy, có cá trong tầm nhắc bắt, có món chín nhắc lấy. Hướng dẫn biến mất sau khi thành công và có thể xem lại ở sổ tay.

Nếu người chơi đứng yên lâu, gợi một hành động cụ thể gần đó. Tránh nhắc liên tục khi họ đang đọc menu.

## 12. Kinh tế và cân bằng

### 12.1. Lập bảng cân bằng có dữ liệu đầu vào

Mỗi món cần các cột nguyên liệu, số lần thu thập, thời gian di chuyển ước lượng, thời gian nấu, giá, tiền boa kỳ vọng, độ chiếm bếp và độ chiếm bàn.

Mỗi nâng cấp cần giá, tác dụng, ngày có thể mua ở ba mức kỹ năng và tác động tới thu nhập/nguy cơ. Mỗi vùng sông cần mật độ tài nguyên, thời gian di chuyển và độ nguy hiểm.

Tổng tiền ngày tính từ sổ sự kiện:

`tiền cuối = tiền đầu + tiền món + tiền boa + thưởng hẹn + thưởng khác - tiền mua - chi phí đã công khai`

Nếu chưa có chi phí mua nguyên liệu, không gắn nhãn lợi nhuận ròng cho toàn bộ doanh thu.

### 12.2. Ngân sách thời gian

Một buổi hiện có 180 giây theo dữ liệu. Kiểm tra tuyến mẫu bằng thời gian thật:

`đi tới vùng + đợi/áp sát cá + thao tác bắt/hái + lên lấy oxy + quay về ≤ thời gian buổi`

Tính thêm lần bắt hụt của người mới. Với ca tối, kiểm tra thời gian bếp, đường giao, ăn và dọn có đủ phục vụ số khách dự kiến. Nếu nấu món 10 giây mà khách chờ 60 giây, áp lực phải đến từ thứ tự và quãng đi có ý nghĩa.

### 12.3. Mục tiêu playtest ban đầu

Các mức sau dùng để nhận diện vấn đề, không tự động sửa dữ liệu cho đạt số.

- Người mới có lần bắt thành công đầu tiên trong khoảng 30–60 giây kể từ xuống nước.
- Sau mở quán, sớm có khách hợp lệ và một hành động cần làm, mục tiêu khoảng 5–10 giây.
- Không có đoạn trên 10–15 giây mà người chơi chỉ chờ và không còn lựa chọn hữu ích.
- Một nâng cấp nhỏ có thể mua sau 1–2 ngày ở lượt trung bình.
- Người thử giải thích được mình mất khách vì sao, hụt hàng vì sao và lần sau định đổi gì.
- Ít nhất hai cách chọn tuyến/menu mang lại kết quả hợp lý trong cùng ngày.

Đo nhiều seed cho Ngày 2–5 sau khi thay sản lượng cá, vì mục tiêu cũ có thể đòi nhiều lần bắt hơn.

## 13. Kỹ thuật để mở rộng bền

### 13.1. Chia Canvas theo trách nhiệm khi thêm tính năng

Tệp `index.html` đang giữ nhiều logic UI, input, render và âm thanh. Tách dần khi đụng phần tương ứng:

- Điều phối màn hình và input.
- Renderer sông, renderer quán.
- Hội thoại và dữ liệu câu chuyện.
- Âm thanh, dùng lại module chiptune.
- Tải asset và manifest.

Giữ giao diện giữa các phần nhỏ, ví dụ snapshot đầu vào, danh sách hành động đầu ra và hàm draw. Hoàn thành từng phần qua entry point hiện tại, tránh vừa đổi kiến trúc toàn bộ vừa thêm nhiều luật.

### 13.2. Quyết định về live và headless

Hiện một số cải tiến được bật riêng trong live. Bản mở rộng phải có `ruleset_version` rõ ràng cho save và replay.

- Hiệu ứng, nhạc và thoại thuộc client.
- Tiền, kho, menu, chất lượng, spawn, nâng cấp và phần thưởng thuộc sim/server.
- Nếu luật mới cần kiểm thử headless, thêm đường chạy có chọn ruleset. Lệnh cũ vẫn chạy bộ hợp đồng hiện hành.
- Không dùng thời gian máy hoặc `Math.random` quyết định kết quả gameplay. Hiệu ứng trang trí client có thể dùng riêng.
- Dữ liệu cân bằng của tính năng mới cần validate. Thông số lỗi phải được báo trước khi người chơi bắt đầu ca.
- Mọi đổi schema input, snapshot hoặc kho phải nêu cách migrate và cập nhật tài liệu hợp đồng tương ứng.

### 13.3. Phân lớp render, va chạm và trang trí

Sàn, đồ đặt được, nhân vật, hiệu ứng và HUD có thứ tự rõ. Đồ chỉ trang trí ngoài vùng chơi không tạo vật cản vô hình. Khi thêm cột/quầy mới, kiểm tra tọa độ vật cản và sprite cùng khớp.

Sắp thực thể có che khuất bằng điểm chân theo quy ước tọa độ scene. Kiểm tra Út đi sau bàn, cạnh khách và sát bếp ở cả hai cạnh màn.

### 13.4. Phát hành local dễ dùng

Sau khi bản 5 ngày đạt, tạo một gói desktop chạy được bằng thao tác mở game, khởi động server local, mở trang và tắt gọn khi thoát.

Trước khi chọn công nghệ đóng gói, làm một thử nghiệm trên máy Windows sạch để xác định người chơi có cần cài Python hay không. Asset/font/audio đi kèm gói. Dữ liệu lưu ở thư mục có quyền ghi, phân biệt với thư mục cài.

Nếu phát hành trên web về sau, cần thiết kế nơi chạy sim và lưu hồ sơ tương ứng với hosting. Prototype hiện dựa vào Python local server, nên bước này phải có khảo sát kỹ thuật riêng.

## 14. Lộ trình triển khai cho AI

Ước lượng độ lớn dưới đây dùng để chia việc. S là một phần cục bộ, M chạm vài module, L có luật và dữ liệu xuyên pha, XL cần tách thành mẫu trước. Thời gian thực tế phụ thuộc chất lượng asset và số vòng playtest.

| Mốc | Phạm vi bắt buộc | Độ lớn | Tiêu chí để chốt |
|---|---|---|---|
| V0 | Chốt baseline, kiểm tra phím R, focus, tỉ lệ sprite, ghi playtest Ngày 1 | M | Chơi một ngày thật, nêu ba vấn đề lớn nhất bằng bằng chứng |
| V1 | Save checkpoint, menu tiếp tục, phiên bản dữ liệu | L | Tắt/mở game qua hai pha và sau mua đồ vẫn khớp sổ tiền |
| V2 | Một loài cá có hành vi, một vùng sông có dấu mốc | L | Người mới học được nhịp bắt, còn thời gian mang đủ đồ về |
| V3 | Chọn thực đơn, giữ kho và khách theo menu | L | Hai menu hợp lệ từ cùng giỏ, không nhận đơn vượt kho |
| V4 | Một nâng cấp quán hữu hình và hai khách quen | L | Mua đồ thấy tác dụng, phục vụ thay thoại ngày sau |
| V5 | Hoàn thiện art/animation và cân âm cho hai scene | L | Clip đúng bốn hướng, trạng thái bàn/bếp rõ, nghe được cảnh báo |
| V6 | Kịch bản 5 ngày có kết và cân bằng | XL | Chơi hết ở thời gian mặc định, có lựa chọn nâng cấp và kết quả ngày cuối |
| V7 | Gói phát hành local, kiểm thử máy sạch | L | Người khác mở, chơi, lưu và tiếp tục bằng gói bàn giao |

V0–V3 là bản thử tiếp theo nên làm trước. V4–V7 tạo bản game hoàn chỉnh để gửi người ngoài nhóm. Sau V7 mới chốt phạm vi thời tiết, nhiều vùng và chơi tự do.

### Cách nghiệm thu một mốc

1. Đọc các tệp được ảnh hưởng và test hiện có.
2. Ghi rõ hành vi mới, dữ liệu mới và rủi ro chuyển đổi.
3. Dựng mẫu nhỏ qua entry point thật.
4. Chạy test và `pre-push-check` theo AGENTS.
5. Thử phím và chuột trong trình duyệt với seed, viewport và dữ liệu ghi lại.
6. Lưu ảnh/clip nếu đổi hình ảnh, âm mẫu và nhận xét người nghe nếu đổi audio.
7. Chỉ đánh dấu đạt các tiêu chí thực sự đã kiểm chứng. Mục bị chặn phải ghi điều kiện cụ thể và cách hoàn thành.

Không dùng một chiến dịch đã rút thời gian để kết luận nhịp chơi ở thời gian mặc định. Fixture rút ngắn phù hợp kiểm tra chuyển pha và tổng kết.

## 15. Các lát công việc có thể giao ngay

| ID | Công việc | Tệp dự kiến chạm | Bằng chứng cần có |
|---|---|---|---|
| A01 | Đồng bộ mô tả phím, chặn restart nhầm, thả input khi mất focus | README, web input, live | Nhấn nhầm không mất ngày, alt-tab không kẹt phím |
| A02 | Điểm neo và tỉ lệ chuẩn cho tất cả dáng Út | Manifest, pixel-art, renderer | Clip đứng/chạy/bưng bốn hướng cùng điểm chân |
| A03 | Thiết kế và validate schema save đầu pha | Module lưu mới, live, day | Hồ sơ mẫu và kiểm tra hỏng/phiên bản cũ |
| A04 | Auto-save và nút Tiếp tục | Live, menu, dữ liệu lưu | Dừng Python, mở lại, tiếp đúng pha |
| A05 | Cá lóc chậm/cảnh giác/lao tránh | Gather, logic cá, tuning, sprite | Lượt bắt thật có báo trước và kết quả tất định |
| A06 | Một cụm địa hình ven bến | Dữ liệu vùng, river renderer | Camera và đường về không che cá |
| A07 | Chọn menu từ kho và ước lượng số phần | Quan, live, màn trước ca | Hai món tranh nguyên liệu vẫn tính đúng tổng |
| A08 | Khách gọi theo menu đã chốt | Spawn khách, giữ kho | Bán hết món ngừng nhận, món nấu trước vẫn bán |
| A09 | Thùng lạnh hữu hình có giới hạn ô | Catalog, kho cá thể, shop, render | Giảm hao đúng số cá thể, mua có hiệu lực đúng ngày |
| A10 | Thoại dữ liệu theo kết quả ngày trước | Dữ liệu thoại, UI, thống kê | Thành công/thất bại ra lời tương ứng |
| A11 | Hai khách quen, món thích và cờ truyện | Catalog khách, quan, save | Mỗi khách giữ nhận diện và thưởng đúng một lần |
| A12 | Nghe và cân nhạc/SFX/thoại | Audio, chiptune, tùy chọn | Ghi điều kiện nghe và mức chỉnh, hai chuông vẫn rõ |
| A13 | Một ca canh lửa thử nghiệm | Quan, input, data, stove art | Hai bếp vẫn xoay được, bỏ lỡ hiểu được hệ quả |
| A14 | Ngày 5 và cảnh kết | Kịch bản ngày, thoại, summary | Chơi đủ thời gian thường và đóng câu chuyện |
| A15 | Đóng gói local và hướng dẫn mở game | Launcher/package, README | Người thử khác chạy trên máy sạch |

Các đường dẫn là dự kiến. AI phải tận dụng module hiện có và xác định phạm vi trước khi tạo tệp mới.

## 16. Kế hoạch playtest

### Lượt A — Người chưa biết game

Mời khoảng 3–5 người ở vòng đầu. Cho họ mở game và chơi Ngày 1, hạn chế giải thích ngoài game. Ghi lúc họ dừng để hỏi, bấm sai, không hiểu chỉ tiêu, không tìm được bến hoặc không hiểu thao tác E.

Sau lượt chơi hỏi:

- Bạn định kiếm nguyên liệu gì trước, vì sao?
- Khi nào bạn quyết định quay về?
- Món nào bạn chọn nấu trước, vì sao?
- Điều gì làm bạn mất khách hoặc mất hàng?
- Nếu chơi ngày nữa, bạn muốn thử điều gì?

### Lượt B — Người đã hiểu thao tác

Chơi Ngày 2–3 với ít nhất ba seed. So sánh hai tuyến và hai menu. Ghi đủ nguyên liệu, thời gian còn lại, số món phục vụ, khách bỏ đi, nguyên liệu hỏng và tiền mua được.

### Lượt C — Chiến dịch đầy đủ

Chơi đủ 5 ngày ở thời gian mặc định, có lưu/thoát/tiếp tục ở giữa. Ghi điểm nào lặp, món nào không bao giờ muốn chọn và nâng cấp nào mua ngay không cần cân nhắc.

### Telemetry local tối thiểu

Ghi thời gian chơi theo pha, thời điểm bắt đầu/đơn đầu, số lần bắt trúng/hụt, lý do không bắt được, thời gian chờ, các lần hụt E, tiền vào/ra và lựa chọn menu/nâng cấp. Dữ liệu để local, có seed và ruleset, bật xuất khi cần rà.

Chỉ log những điều giải thích quyết định thiết kế. Tách telemetry khỏi RNG để bật/tắt log không đổi kết quả.

## 17. Định nghĩa bản game hoàn chỉnh đầu tiên

- Một chiến dịch 5 ngày có mở đầu, thay đổi trong quán và cảnh kết.
- Người mới học được lặn, bắt, nấu, giao và dọn bằng hướng dẫn trong game.
- Mỗi buổi có ít nhất một quyết định đáng cân nhắc về tuyến, giỏ, menu hoặc thứ tự phục vụ.
- Hai bếp và quầy được dùng hiệu quả, trạng thái món có thể đọc từ cảnh.
- Bà, Út và khách quen giữ nhận diện, lời thoại phản hồi đúng kết quả.
- Có save/continue đáng tin cậy và không mất tiến trình vì phím bấm nhầm.
- Mọi món bán có hình, hoạt ảnh đủ hướng, HUD không che việc đang làm.
- Nhạc, thoại và SFX dễ nghe cùng nhau, tắt âm vẫn có đủ thông tin để chơi.
- Chơi được offline trên môi trường local được hỗ trợ.
- Mục tiêu 60 FPS ở 1280×720 trên máy thử đã công bố, đo cả ca có tải thay vì chỉ menu.
- Headless ruleset cũ còn tương thích, luật mới có kiểm tra đúng với ruleset được phát hành.
- Có bản đóng gói để người thử khác mở game và tiếp tục hồ sơ đã lưu.

## 18. Ý tưởng mở rộng sau bản hoàn chỉnh

Những ý tưởng này có tiềm năng khi phần cốt lõi đã được kiểm chứng:

- **Chợ sáng nổi trên sông.** Một người bán ghé theo lịch, mua nguyên liệu thiếu với biên lợi nhuận thấp, đổi thời gian lấy sự chắc chắn. Dùng điểm bán cố định trước để thử kinh tế.
- **Khách hẹn theo câu chuyện.** Một món gắn với kỷ niệm, phải học tuyến hoặc công thức, mở một đoạn trò chuyện và vật trang trí.
- **Buổi chợ đặc biệt.** Ca có nhịp khách khác, dữ liệu cho biết trước và cho người chơi chuẩn bị thực đơn.
- **Sổ cá và món ăn.** Mở ghi chú từ lần bắt/nấu đầu tiên, cho biết nơi và thói quen đã khám phá.
- **Chế độ thư thả.** Giảm áp lực thời gian có dữ liệu riêng, giữ thao tác bắt/nấu, tách thành tích theo chế độ.
- **Thử thách cùng seed.** Cùng thế giới và điều kiện ban đầu, so kết quả local. Chỉ thêm bảng xếp hạng online khi có nhu cầu và hạ tầng tương ứng.
- **Thủy triều mở đường.** Chỉ một lạch đổi trạng thái trong bản mẫu, có dự báo và đường thoát rõ.
- **Bạn đồng hành phụ quán.** Chọn một công việc hỗ trợ như dọn một bàn theo lịch, khi các lựa chọn nâng cấp đã đủ sâu.

Multiplayer, thế giới rất rộng, nhiều loại trang trại, combat phức tạp và hàng chục công thức sẽ kéo theo nhiều hệ thống mới. Đánh giá từng hướng sau khi người thử muốn chơi lại vòng sông–quán hiện có.

## 19. Chỉ dẫn bàn giao cho AI triển khai

> Đọc AGENTS.md, tài liệu này và các module liên quan. Bắt đầu từ V0, ghi baseline hiện tại rồi thực hiện từng mốc. Dùng dữ liệu cho cân bằng, giữ tương thích hợp đồng/headless cũ và khai báo ruleset cho luật mới. Dựng một loài cá, một đoạn địa hình, một nâng cấp và một khách quen mẫu trước khi mở rộng hàng loạt. Kiểm tra bằng input thật trong lượt chơi thật, chạy pre-push-check sau sửa code. Mỗi mốc phải có kết quả, giới hạn kiểm tra và tiêu chí đạt rõ. Ưu tiên hoàn thiện một ngày chơi có quyết định, sau đó kiểm chứng cả chiến dịch 5 ngày ở thời gian mặc định.
