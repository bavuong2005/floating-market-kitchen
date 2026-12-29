# Quán Ăn Chợ Nổi — Hành trình lớn lên

Mở **index.html** bằng trình duyệt để xem album ngoại tuyến. Tệp **00-hanh-trinh.jpg** ghép ba giai đoạn để lưu hoặc in. Bấm một ảnh trong album để xem bản gốc, tải ảnh và xem nguồn. Phím trái, phải chuyển ảnh, Esc đóng ảnh.

## Những mốc được giữ

| Thư mục | Nội dung | Nguồn và thời gian |
| --- | --- | --- |
| 01-pixel | 8 ảnh 2D pixel | Chụp lại từ gói dist/ChoNoi-ConNuocLon.zip còn lưu ngày 29/11/2026 |
| 02-khoi-3d | 8 ảnh 3D ban đầu | Sao chép nguyên vẹn từ dist/old*.jpg và dist/baseline, có thời gian sửa tệp ngày 27/12/2026 |
| 03-hien-tai | 17 ảnh 3D hiện tại | Chụp ngày 29/12/2026 từ nhánh feat/market-characters, gồm bảy nhân vật |
| 04-dau-tich | 4 ảnh pixel gốc sớm hơn | Sao chép từ docs/proof, thời gian tệp ngày 21/11 và 28/11/2026 |
| 05-moc-git | 3 ảnh mốc Git đầu tiên | Chụp lại commit f15bf94, thời điểm commit 28/12/2026 11:22:45 GMT+7 |

Ngày tháng từ tệp và gói phát hành phản ánh những bản còn tìm được trên máy. Lịch sử Git hiện tại bắt đầu ngày 28/12/2026. Không có commit riêng cho toàn bộ từng thay đổi trong tháng 11 và ngày 27/12.

Các ảnh chụp lại chạy đúng mã và tài nguyên của bản lưu, dùng chế độ demo để chọn cảnh. Góc máy, độ phân giải và trạng thái có thể khác giữa các giai đoạn. Gameplay v3 đang được phát triển ở nhánh riêng.

Tệp PNG và JPG trong các thư mục mốc là bản gốc được sao chép, không chỉnh sửa. Tệp WebP là ảnh xem trước. manifest.json ghi đường dẫn nguồn ban đầu, kích thước, mã SHA-256 và cách tạo từng ảnh. album-data trong index.html nhúng cùng dữ liệu để album hoạt động khi mở trực tiếp từ ổ đĩa.

## Thêm kỷ niệm sau này

1. Tạo một thư mục mới theo số thứ tự và tên mốc. Giữ nguyên các ảnh đã có.
2. Chụp các cảnh quen thuộc ở menu, bến, dưới sông và quán tối. Thêm ảnh riêng khi có nhân vật hoặc hoạt cảnh mới.
3. Ghi ngày chụp, nhánh và commit, kích thước ảnh, đường dẫn nguồn vào manifest.json. Ghi rõ nếu dựng lại bản cũ hoặc ảnh đã chỉnh sửa.
4. Khi cập nhật giao diện album, đồng bộ dữ liệu nhúng trong index.html với manifest.json. Ảnh gốc vẫn xem được ngay trong từng thư mục.

Font Nunito dùng giấy phép SIL Open Font License, bản giấy phép nằm ở OFL.txt. Album không cần mạng, Python hay máy chủ game.

