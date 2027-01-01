# Bàn giao tích hợp v4.1.4

Đã đối chiếu sáu worktree 007/008 và gom các chức năng đã triển khai về cùng checkout gameplay-v41. Bản này tiếp tục v4.1.3, bổ sung phần giao diện các luật cũ và album còn nằm riêng. Các biến thể cũ dùng để tham chiếu được giữ trong kho lịch sử.

## Mở game

Gói ChoNoi-Gameplay-v4.1.4.zip có runtime Windows CPython 3.11. Giải nén rồi mở Choi Cho Noi.cmd để chơi chiến dịch v4.1 năm ngày. Cùng gói có launcher v2, v3, v4 và album đồ họa ngoại tuyến. Chỉ mở một phiên cho cùng hồ sơ.

Mã nguồn nằm trên nhánh feat/v414-full-integration. Gói ChoNoi-v4.1.4-Art-Sources.zip chứa nguồn mỹ thuật, model gốc và các recipe chỉnh sửa. Gói nguồn không cần thiết để chơi.

## Đã hợp nhất từ các worktree

| Worktree | Kết quả trong bản tích hợp |
|---|---|
| coder2-007 | Checkpoint có giới hạn byte/node, kiểm dữ liệu trước khi thay bản dự phòng, xử lý lỗi ghi và trạng thái lưu đã có trong nhánh tích hợp. Giữ các sửa v4.1 tiếp theo. |
| integration-007 | Cử chỉ chào đúng hướng lòng bàn tay, chuyển động giảm và chuyển pose đã nằm trong consumer hiện hành cùng các kiểm thử legacy và rig mới. |
| rig-008 | Tay Vy 04, metadata, socket, mặt nạ da, điều khiển ngón, tiếp xúc đạo cụ và hai model học sinh có xương đã được kích hoạt. Nguồn Blender và recipe đã gom về art-source. |
| student-008 | Hai học sinh, chuyến ghé bến, bước lên xuống, nhường Vy, nhìn người nhận món, chào và vòng đời renderer đã ghép. Giữ bản xử lý serve_targets của v4.1 và dọn cảnh khi đổi pha. |
| ta-007 | Nguồn tay 03 được tiếp nối bởi nguồn 04 trong rig-008. Bản đang chạy dùng 04. Nguồn và bằng chứng 03 vẫn được bảo toàn để truy nguyên. |
| visual-008 | Đã bổ sung app/HUD v2/v3, lịch hẹn nhiều ngôn ngữ, stick cảm ứng, thứ tự Tab, chữ lớn, tương phản, cài đặt tạm dừng, bảng hiệu và icon. Giữ các phần UI v4.1 và môi trường đã tích hợp. Album mới được gom và kèm trong ZIP. |

Đối chiếu 944 lượt tệp runtime qua sáu worktree, không còn đường dẫn runtime nguồn bị thiếu ở checkout tích hợp. [Danh mục](proof/v414/worktree-runtime-inventory.json) ghi SHA-256 nguồn và bản hiện hành cho từng đường dẫn. Đây là đối chiếu tệp. Các kiểm thử hành vi và trình bày được ghi riêng bên dưới.

Khi nhiều worktree chứa cùng mã nền v4 hoặc nhiều đời của một asset, bản mới đã kiểm được giữ làm bản hoạt động. Các mã sim cũ được tiếp nối bằng luật v4.1. Giữ sáu worktree lưu trữ và bản dự phòng để bảo toàn nguồn, log, thử nghiệm và video lịch sử.

## Nhân vật và hình ảnh

Dàn nhân vật đang dùng gồm Út Vy, Bà Tư, Lan, Bé Mai, Dì Sáu, Chú Bảy, bà khách, học sinh nam và học sinh nữ. Học sinh có vai trò ghé bến theo thiết kế gốc. Album nhân vật chính vẫn gồm bảy nhân vật có tên trong CAST.

Giữ renderer cel-shaded 3D, ánh sáng và các sửa vật liệu hiện hành. Album lịch sử chứa 72 ảnh với 72 ảnh thu nhỏ, có ghi phiên bản và nguồn ảnh. Không dùng ảnh lịch sử làm bằng chứng hình ảnh mới của v4.1.4.

## Kiểm thử đã chạy

- 480 bài Python, bốn bài bỏ qua theo môi trường, không lỗi. Kiểm tất định gather/quan/day và đầu vào sai đều qua.
- 91 bài Node qua, bao gồm nhãn, stick, quy tắc chọn món, đồng bộ request, rig và học sinh. Kiểm cú pháp web và bảy nhân vật chính qua.
- Bộ trình duyệt v4.1 kiểm 13 trạng thái từ chuẩn bị ngày đến kết thúc. Radio, preview/commit, nguyên liệu dùng chung, bếp trong modal và tổng kết qua.
- Bản giải nén từ ZIP chạy bằng CPython 3.11 đi kèm. v2/v3/v4 đều được mở thật ở High/Low. v2/v3 kiểm Tab, vào ca bằng bàn phím, dừng trong cài đặt, đổi chữ lớn và hủy điều khiển cảm ứng. v3 kiểm mở/đóng lịch hẹn bằng L/Escape. Thao tác cảm ứng được mô phỏng trên desktop.
- Bản ZIP v4.1 kiểm WebGL, từ sáng xuống sông, mở giỏ dừng mô phỏng, đóng giỏ và tạo save riêng. Không ghi nhận lỗi JavaScript hoặc HTTP trong các lượt kiểm này.
- Đọc checkpoint tạo bằng gói v4.1.3 qua runtime gói v4.1.4. Snapshot bằng nhau và byte hồ sơ giữ nguyên khi đọc.
- Học sinh được kiểm High/Low với bật/tắt/thiếu asset, pause và 40 vòng thu hồi renderer. Hai skeleton có 20 và 25 joint, được tải trong cảnh thật.
- Album mở bằng file cục bộ và giải mã thành công toàn bộ 144 ảnh trong danh mục.
- ZIP qua CRC, 335 tệp game, dữ liệu và album khớp byte với checkout. Gói nguồn mỹ thuật cũng được kiểm CRC và SHA-256 từng tệp theo manifest.

Log và ảnh tại [proof/v414](proof/v414/). Thông tin kích thước, checksum ZIP và các tệp đóng gói tại [archive-files.json](proof/v414/archive-files.json).

## Giới hạn còn cần biết

Đợt này hoàn tất tích hợp những chức năng đã được triển khai trong các worktree. Endless, mở khóa vĩnh viễn và chuỗi nhiệm vụ dài chưa có implementation hoàn chỉnh trong các nguồn đó. Chiến dịch phát hành vẫn là năm ngày.

Chưa có dữ liệu người chơi A35/A36 hoặc nghiệm thu mỹ thuật của chủ dự án. Chưa đo lại hiệu năng trên đúng phiên máy từng báo lag. Mức Low có chi phí CPU tăng trong phép đo v4.1.3, xem báo cáo phiên bản đó. Không công bố đã hết lag trên mọi máy. Đợt này chưa chạy lại toàn bộ pipeline Blender từ tài nguyên thô.

Nhánh tích hợp được push để chủ dự án mở PR theo AGENTS.md. Main và các thay đổi ở checkout gốc được giữ nguyên.
