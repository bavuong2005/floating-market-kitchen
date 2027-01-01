# Tích hợp tay Vy 04

Nhánh feat/v41-vy-hand-rig tiếp tục từ 42f07a9 của phần học sinh. Chọn gói 04 trong rig-008, giữ nguyên GLB và metadata đã đối chiếu SHA-256. Không dùng lại gói 03. Các worktree nguồn vẫn giữ nguyên.

## Nguồn và thay đổi

- GLB 1.889.996 byte, SHA-256 acdc0d6b0a1617ac091a2dff26bca7337b657e1480b14ccc654b09c1f965bc74.
- Metadata SHA-256 b74d38dc0460911b1f24c3a2d7b2a114399a11ea564cf0596677e337a01858d1.
- 25.984 tam giác, 16.852 đỉnh, 47 xương, 30 khớp ngón, 22 socket. Một mesh, material và atlas JPEG 1536. Không animation clip hoặc morph.
- Chọn consumer rig, pose, contact, face mask và socket phụ kiện từ rig-008. Giữ ánh sáng/shader màu hiện hành, UI v4.1, vòng bình tĩnh của cá và nhóm học sinh mới.
- Hai vai Vy trên sông và trong quán cùng dùng mesh nguồn, mỗi bản sao có xương và biểu cảm riêng. Hoa cài, bình oxy, khuôn mặt và chân dung theo socket đã khai báo.
- Luật mô phỏng, fingerprint và schema save không đổi.

## Kiểm tra

88 bài Node kiểm cả GLB thật và fixture âm tính. Bao gồm xác thực metadata, nguồn node có dấu chấm, inverse bind, trọng số, ngón độc lập, rest-delta, chào ở camera menu/album, chuyển pose, bơi, cầm món, giảm chuyển động và pause. Bài kiểm Python cập nhật trường ngân sách triangles theo metadata 04, tiếp tục kiểm tổng số tam giác thực.

Công cụ check_characters kiểm cả bảy nhân vật qua loader và controller của game. Khoảng chân so sàn trong phép thử từ -0,0033 đến 0,00292 đơn vị. Kiểm pixel và shader thật bằng Chromium WebGL, ở cả High và Low. 13 cảnh UI hiện hành đã qua, có chọn bếp, radio thực đơn, dùng chung nguyên liệu và kết sổ.

qa_v413_vy chạy một trang game ở trạng thái cầm đĩa đã ghi từ mô phỏng thật. Pause bằng phím mở giỏ giữ nguyên 47 xương. Một trang fixture riêng chạy liên tiếp nhận đĩa, mang, giao và dùng muỗng với đạo cụ xuất thật cùng các phương thức QuanScene3D. Fixture không tính là một chiến dịch người chơi.

Ảnh cận cảnh dùng camera kiểm tra riêng. Không dùng các ảnh đó làm bằng chứng FPS. Báo cáo cuối bản phát hành ghi lần kiểm Python/tất định và hiệu năng sau tích hợp.

## Giới hạn

Chưa có nghiệm thu mỹ thuật từ chủ dự án. Các phép thử tự động hiện tại kiểm cấu trúc, chuyển động và các mẫu tiếp xúc đã nêu, chưa chứng minh không va xuyên ở mọi tư thế và mọi góc máy. Khoảng cách muỗng đến miệng và bước quay lớn nhất được ghi trong results.json để truy nguyên. Các model nhân vật giữ kiểu dáng và texture của dự án.
