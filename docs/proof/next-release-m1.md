# M1 — Nhịp Ngày 1 và tương tác quán

Trạng thái: đạt nghiệm thu M1. Phần ảnh ở 1280×720 và nghe âm của M0 được theo dõi riêng.

- Giao diện chọn tuyến chờ xác nhận. Luồng kho rỗng có bán cháo dự phòng và đóng ca. Thêm gợi ý Ngày 1 điều khiển bằng H, gợi ý tương tác lấy từ server, chỉ dẫn bàn đúng, thông báo món chín, và Tab/Enter cho menu bếp.
- Kiểm tra mô phỏng live, seed 1: kho rỗng đóng ca phát đúng một `quan_end` rồi sang tiệm. Nhánh bán cháo đi qua chọn món, bếp chín, lấy, nhắc đúng bàn khi đi nhầm, giao và dọn.
- Trình duyệt riêng, localhost:8876, seed 1: thấy chọn tuyến, bấm Enter và E cập bến tay trắng, thấy hai lựa chọn rồi mở quán bán cháo bằng chuột. Giao diện ca tối hiện hướng dẫn chọn món tại bếp. Đã đưa nhân vật tới B2 qua API. Dừng thao tác cửa sổ khi phát hiện người dùng đang điều khiển.
- Kiểm tra cú pháp Canvas đạt. `pre-push-check`: 168 bài đạt, 4 bỏ qua. Headless gather/quan trùng từng byte giữa hai lượt và giữ số byte M0. Đầu vào âm trả mã 2.
- Nghiệm thu bổ sung trên live cổng 8877, seed 1: chọn luồng sâu trong trình duyệt, thấy vị trí bắt đầu sâu 10 m và còn 22 giây oxy. Lệnh di chuyển và bắt của API live đưa về 1 cá lóc. Tuyến ven bờ dùng lệnh di chuyển/hái để đưa về 2 bông súng. Nhánh giỏ rỗng đã thử trên trình duyệt cổng 8876.
- Dùng API live để di chuyển tới điểm tương tác. Trên trình duyệt, nhấn E tại B2, click gỏi bông súng, nhấn P rồi tiếp tục, nhấn E lấy món và giao T1. Sau khi khách trả 40k, nhấn E dọn bàn. Click Đóng quán sớm và thấy tiệm còn đúng 40k. Menu hiển thị 2/2 bông súng và 1 đơn chờ. Từ lúc mở ca đến khách đầu tiên là 120 tick, tương đương 2 giây mô phỏng.
- Quan sát thấy dòng nguyên liệu lẩu mắm tràn khung và phụ đề che hướng dẫn khi trùng thời điểm. Đã giới hạn chiều rộng dòng và tạm ẩn hướng dẫn trong lúc có phụ đề.
