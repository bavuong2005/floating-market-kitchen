# Quán Ăn Chợ Nổi — Hành trình lớn lên

Mở [album ngoại tuyến](index.html) trong trình duyệt. Trang mặc định hiển thị ảnh V4. Chọn ảnh để phóng lớn, tải bản gốc hoặc xem nguồn. Dùng phím trái, phải hay vuốt để chuyển ảnh trong nhóm đang xem. Esc đóng ảnh. [Bản ghép bốn đời](00-hanh-trinh-v1-v4.jpg) dùng để lưu hoặc in. [Bản ghép ba đời đầu](00-hanh-trinh.jpg) được giữ nguyên.

## Bốn mốc mỹ thuật và hai nhóm tư liệu

V1–V4 mô tả hình ảnh của game qua từng đời. Các luật chơi v2, v3 và v4 đều có thể dùng mỹ thuật V4. Sảnh, sân khấu nhân vật và đối thoại trong bộ ảnh mới là của tuyến mặc định. Sổ hẹn thuộc tuyến v3. Hành trình từ chọn khách đến thu chi và kết thúc dùng tuyến v4.

| Mốc | Thư mục | Ảnh | Nguồn |
|---|---|---:|---|
| V1 | 01-pixel | 8 | Bản 2D pixel chụp lại từ gói ChoNoi-ConNuocLon lưu ngày 29/11/2026 |
| V2 | 02-khoi-3d | 8 | Ảnh 3D ban đầu từ dist/old*.jpg và dist/baseline ngày 27/12/2026 |
| V3 | 03-hien-tai | 17 | Nhánh feat/market-characters ngày 29/12/2026, gồm bảy nhân vật |
| V4 | [06-v4-hien-tai](06-v4-hien-tai/) | 32 | Quán nổi Út Vy, bản đang làm trên feat/ui-art-008, nền 9ec8ec3cef52, chụp 31/12/2026 |
| Tư liệu | 04-dau-tich | 4 | Ảnh pixel từ docs/proof ngày 21 và 28/11/2026 |
| Tư liệu | 05-moc-git | 3 | Chụp lại mốc Git đầu tiên f15bf94 ngày 28/12/2026 |

72 ảnh gốc. Tên thư mục lịch sử 03-hien-tai được giữ để các liên kết cũ vẫn mở được. Mốc V4 tiếp nối bộ trời xanh ngày 30/12/2026. Thư mục V4 chỉ chứa ảnh đang dùng và thư mục con thumb dành cho ảnh WebP. Các ảnh V4 cũ ngày 30/12 được tách khỏi album đang xem, có bản dự phòng riêng trong hồ sơ bàn giao.

Ảnh JPG và PNG gốc không chỉnh sửa. Các dòng “Lượt chơi” lấy từ một ngày liên tục với seed 1. “Cảnh thử” dùng game qua máy chủ thật cùng tình huống QA dựng riêng. Ảnh di động dùng Chromium mô phỏng cảm ứng. Mốc chụp cũ lấy theo gói và tệp còn lưu, góc máy và tình huống các đời có thể khác nhau.

## Cập nhật

Giữ đúng các mốc lịch sử. Ghi tên, đường dẫn gốc, chú thích, kích thước và SHA-256 của từng ảnh trong [manifest](manifest.json). Đồng bộ dữ liệu nhúng album-data để xem được khi mở từ ổ đĩa. Font Nunito dùng [SIL Open Font License](OFL.txt). Trang không cần mạng, Python hoặc máy chủ game.
