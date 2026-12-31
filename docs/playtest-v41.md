# Kiểm thử người chơi A35 và A36

Chưa có dữ liệu người chơi thật trong đợt triển khai này. Hai giả thuyết vẫn chưa được kiểm chứng. Kết quả từ `tools/balance_v41.py` là mô phỏng có thông tin đầy đủ, phản ứng đều và được thiết kế sẵn. Không dùng chúng để suy ra tỷ lệ học chơi hoặc mức độ thích thú của con người.

## Chuẩn bị

- Mời tối thiểu mười người chưa từng chơi cho A35. Dùng mã ẩn danh P01, P02… với sự đồng ý ghi quan sát. Không ghi tên hoặc thông tin liên hệ trong dữ liệu game.
- Trong số đó, lấy ít nhất tám người hoàn tất cả hai lượt seed 1 và seed 7 cho A36. Ghi rõ thứ tự. Thử thêm nhóm thứ tự 7 rồi 1 để kiểm tra ảnh hưởng của việc học qua lượt trước, nhưng phân tích riêng với mục tiêu chuyển 1 sang 7.
- Chạy cùng bản v4.1, cùng thiết bị nhập, chế độ chất lượng và kích thước cửa sổ. Xóa riêng hồ sơ thử hoặc dùng tệp lưu thử mới cho từng người. Giữ thiết lập hỗ trợ tiếp cận mà họ đã chọn.
- Quan sát viên đọc đúng một lời mở đầu. “Bạn điều khiển quán của Vy trong năm ngày. Hãy đọc lời nhắc trên màn hình và thử hoàn thành ngày đầu theo cách bạn muốn.” Không giải thích thao tác bắt cá, giao món hoặc khuyên chọn món.

## A35

Mỗi người bắt đầu seed 1 từ ngày 1. Thành công cần đồng thời hoàn thành ngày 1, bắt ít nhất một con cá thật và giao ít nhất một món cho khách trong game. Quan sát viên ghi mọi lần trợ giúp thao tác vào `help_count`, kể cả nhắc thả phím bơi, nhấn Space, chọn vé, đến bếp hoặc đến đúng bàn. Đọc thông tin mà giao diện đã trình bày thành tiếng cũng được tính là trợ giúp nếu người chơi không tự tìm thấy.

Ghi thời điểm bắt cá đầu tiên, giao món đầu tiên, số lần đánh hụt theo lý do, thời gian đứng yên chờ cá, mất oxy, bị cá sấu đánh và tình huống đọc nhầm hướng dẫn. Đặt mốc quan sát 15 phút thực cho ngày 1 để phát hiện bế tắc. Mốc này là giới hạn của phiên kiểm thử, không thay đổi đồng hồ trong game.

Tỷ lệ thành công không trợ giúp là số người đạt cả ba tiêu chí và không nhận trợ giúp chia cho toàn bộ người mới đã bắt đầu lượt. Người bỏ cuộc vẫn nằm trong mẫu. Mục tiêu A35 là ít nhất 80%. Công bố cỡ mẫu cùng tỷ lệ và các lỗi quan sát, không suy rộng thành kết quả cho toàn bộ người chơi.

## A36

Sau lượt seed 1, mời người chơi mở seed 7 từ một chiến dịch mới. Chỉ nói “Hãy thử thêm lượt này theo cách bạn muốn.” Trước khi xuống sông, ghi món định bán, tuyến đi, lời hẹn nhận và lý do. Sau bảng chuẩn bị và bến chốt mẻ, ghi mọi thay đổi do người chơi tự chọn. Không nêu trước rằng seed mới cần một kế hoạch khác.

Một thay đổi tự nguyện cần có hành động khác có ý nghĩa, chẳng hạn đổi món chính theo món được chuộng, chọn lại tuyến do con nước, thay lời hẹn hoặc giữ nguyên liệu đón khách ghé. Thay đổi do bấm nhầm, thiếu nguyên liệu ngoài ý muốn hoặc lời nhắc từ quan sát viên không tính. Hỏi ngắn sau hành động “Điều gì khiến bạn chọn như vậy?” và ghi nguyên lời giải thích.

Mục tiêu A36 là ít nhất sáu trong tám người đã chơi cả hai seed tự đổi kế hoạch kèm một lý do khớp thông tin trong game. Nếu có nhiều hơn tám người, báo cáo toàn bộ số cặp và tỷ lệ ít nhất 75%, đồng thời giữ kết quả tám người đầu để tránh chọn mẫu sau khi biết kết quả.

## Ghi và phân tích

Tải `/report` sau mỗi lượt để giữ bản sự kiện và kết quả cùng seed. Lưu riêng bản quan sát dạng CSV, một dòng cho mỗi người và mỗi seed. Các cột bắt buộc gồm `participant,seed,new_player,day1_completed,first_catch,first_delivery,help_count,voluntary_change,change_reason`. Giá trị đúng/sai dùng 1/0. `first_catch` và `first_delivery` xác nhận đã xảy ra, thời điểm chi tiết nằm trong báo cáo game và ghi chú quan sát.

Chạy `python3 tools/analyze_playtest_v41.py observations.csv --out observations-result.json`. Công cụ không sinh dữ liệu người chơi. Tệp CSV chỉ có hàng tên cột cho kết quả `unverified` với mẫu bằng không. Không dùng dữ liệu tổng hợp hoặc mô phỏng điền vào tệp quan sát chính thức.

Ngoài hai chỉ tiêu, hỏi người chơi khoản chi nào họ nhớ, vì sao uy tín thay đổi, khi nào họ dám lặn sâu và thông báo nào khó hiểu. Đối chiếu câu trả lời với hành động trong game để quyết định vòng sửa tiếp theo.
