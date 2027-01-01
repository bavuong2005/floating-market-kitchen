# Sắp xếp worktree và bảo toàn phần việc cũ

Trạng thái hiện hành nằm trong [bàn giao tích hợp v4.1.4](v414-full-integration.md). Bảng phía dưới ghi lại mốc lưu trữ v4.1.1. Các phần học sinh, tay Vy, giao diện v2/v3 và album đã được tích hợp tiếp sau mốc đó.

Đã chuyển sáu worktree 007/008 từ `.tmp-runtime` sang `dist/worktree-archive/2027-01-01/worktrees/`. Các worktree được khóa quản lý bằng Git, vẫn giữ nguyên nhánh và thay đổi chưa commit. Không xóa nội dung để thu hồi dung lượng. Vì vậy `git worktree list` vẫn hiển thị sáu đường dẫn lưu trữ. Khóa Git không làm các tệp chỉ đọc.

## Nơi làm việc hiện tại

Tiếp tục công việc trong `D:/study/personal-things/floating-market-kitchen/.tmp-runtime/gameplay-v41`. Nhánh bàn giao game v4.1.1 là `fix/v41-performance-select-sync`, commit `eedb532`. Nhánh `docs/worktree-consolidation` dựa trên commit đó và bổ sung công cụ, kiểm thử, hồ sơ lưu trữ. Không đổi mã game hoặc gói ZIP v4.1.1.

Checkout gốc trên `feat/brand-mark-favicon` vẫn giữ nguyên các thay đổi đang có. Không tự checkout lại, reset, clean hoặc merge `main`. Các nhánh game vẫn chờ chủ dự án mở và merge PR.

## Tình trạng tích hợp

| Phần việc | Đối chiếu và xử lý |
|---|---|
| coder2-007 | `checkpoint.py`, `v4-save-status.js` và `test_checkpoint_reliability.py` khớp bản v4.1.1. Không chép đè bằng backend v4 cũ. Giữ toàn bộ hồ sơ và log trong kho lưu trữ. |
| integration-007 | Có phần C1-W/H và các đề xuất tích hợp lịch sử ngoài phạm vi v4.1. Lưu snapshot riêng, không gộp toàn bộ diff cũ vào mã hiện tại. |
| visual-008 | Năm tệp UI `v4.css`, `v4.js`, `v4-panels.js`, `ui-dialog.js`, `ui-save.js` khớp commit tích hợp `bf870e1`. Những sửa tiếp theo của v4.1/v4.1.1 được giữ nguyên. Album, bằng chứng và phần lịch sử còn riêng được bảo toàn. |
| rig-008 | Có module rig và gói actors-v1 cho học sinh. Hồ sơ `vy-03-review.md` và `results/rig/audit.md` còn nêu chất lượng tay Vy chưa được nghiệm thu. Chưa thay asset active. |
| student-008 | Có mesh-v1, hành vi nhóm học sinh và hai patch đề xuất. Gói rig đã được thử trong phiên riêng, chưa được xác minh lại trong tổ hợp v4.1.1 hiện tại. Chưa bật vào bản chơi đã giao. |
| ta-007 | Giữ nguồn Blender, GLB, manifest và bằng chứng tay Vy 03 để tiếp tục kiểm nhận. Không suy việc lưu trữ thành đã nghiệm thu mỹ thuật. |

Các khác biệt theo đường dẫn mã nguồn với v4.1.1 được ghi trong [inventory.json](proof/worktree-consolidation/inventory.json). Khác biệt với một bản cũ không tự chứng minh đó là tính năng còn thiếu.

## Ba lớp bảo toàn

1. Sáu thư mục gốc được chuyển nguyên trạng vào khu lưu trữ. Các nhánh cũ không bị di chuyển HEAD.
2. Mỗi worktree có một commit khôi phục tại `refs/archive/2027-01-01/<tên-worktree>`, tạo qua index tạm. Index và nhánh gốc của từng phiên được giữ nguyên. Snapshot Git chứa phần mã và tài liệu đã chọn, không chứa toàn bộ cache, staging và bằng chứng bị ignore.
3. `dist/worktree-archive/2027-01-01/legacy-worktrees.zip` chứa đủ 14.600 tệp, kể cả tệp ẩn, asset, staging, video, log và tệp bị Git ignore. Dữ liệu trùng được lưu một lần theo SHA-256. Đã đọc lại toàn bộ 9.161 đối tượng riêng biệt, kiểm kích thước và SHA-256, rồi đối chiếu danh sách và SHA-256 từng tệp nguồn trước khi chuyển.

Tệp ZIP dài 1.856.759.925 byte. SHA-256 là `ae39345af89971f8ef862ea9b2c717cd2d9da51b86742f018eb2a176e6290693`. Tệp `legacy-worktrees.manifest.json` cạnh ZIP ghi chi tiết từng tệp và thư mục trống. ZIP này dùng công cụ bên dưới để khôi phục cấu trúc thư mục, vì bên trong được sắp theo nội dung đã loại trùng.

Các thư mục, ZIP và recovery ref hiện nằm trên máy này. Chúng chưa được tải lên dịch vụ lưu trữ bên ngoài. Nhánh tài liệu được push chỉ chứa công cụ và bằng chứng kiểm tra gọn. Đây chưa phải một bản sao dự phòng ngoài thiết bị.

## Khôi phục

Có thể mở trực tiếp thư mục đã chuyển để đọc nguồn và bằng chứng. Những script lịch sử dùng đường dẫn tuyệt đối `.tmp-runtime/<tên-cũ>` cần đổi sang đường dẫn lưu trữ tương ứng hoặc đưa worktree về vị trí cũ trước khi chạy. Không sửa lại bằng chứng lịch sử để làm chúng trông như vừa được chạy ở đường dẫn mới.

Ví dụ sau chạy từ checkout `gameplay-v41`. Công cụ cần Python 3.11 trở lên. `--help` mô tả các lệnh.

```powershell
python3 tools/archive_worktrees.py verify ../../dist/worktree-archive/2027-01-01/legacy-worktrees.zip
python3 tools/archive_worktrees.py restore ../../dist/worktree-archive/2027-01-01/legacy-worktrees.zip student-008 ../../dist/recovered-student-008
```

Lệnh restore chỉ nhận thư mục đích chưa tồn tại và không ghi đè nơi đang làm việc. Con trỏ `.git` gốc được trả thành `RECOVERY-GITLINK.txt` để tránh gắn nhầm checkout. Bản khôi phục là thư mục thường, chứa cả nội dung mà snapshot Git có thể không chứa.

Nếu cần tiếp tục đúng worktree cũ, có thể mở khóa rồi chuyển lại. Chọn đường dẫn đích chưa tồn tại.

```powershell
git worktree unlock ../../dist/worktree-archive/2027-01-01/worktrees/student-008
git worktree move ../../dist/worktree-archive/2027-01-01/worktrees/student-008 ../student-008
```

Không cần xóa bản lưu trữ để dùng snapshot Git trên một nhánh mới. Ví dụ tạo worktree từ `refs/archive/2027-01-01/student-008`, rồi bổ sung các asset/bằng chứng cần thiết từ ZIP. Recovery ref là snapshot công việc đang dở, chưa phải nhánh phát hành.

## Kiểm tra

Đã khôi phục thử toàn bộ 752 tệp của coder2-007 sang thư mục mới, kiểm SHA-256 từng tệp và xác nhận không kích hoạt con trỏ Git cũ. Thư mục thử do đợt này tạo đã được xóa sau khi kiểm. Xem [restore-check.json](proof/worktree-consolidation/restore-check.json).

Công cụ có năm bài kiểm thử cho loại trùng nội dung, khôi phục binary và log bị ignore, từ chối ghi đè, phát hiện archive hỏng, đường dẫn vượt phạm vi và lỗi đọc thư mục. Pre-push chạy toàn bộ unittest, kiểm tất định ba mode và mã thoát đầu vào sai. Log cuối ở [thư mục bằng chứng](proof/worktree-consolidation/).

## Cập nhật vị trí bản sao

ZIP dự phòng đã chuyển sang C:/Users/ASUS/.codex/visualizations/2026/12/31/01a2cb07-199b-7ea3-aa38-c5c6284c850f/runtime-cache/legacy-worktrees-2027-01-01.zip để có chỗ đóng gói. Đã so SHA-256 nguồn và đích trước khi bỏ ZIP ở vị trí cũ. Kích thước và checksum giữ nguyên. Tệp dist/worktree-archive/2027-01-01/legacy-worktrees.location.json ghi vị trí mới. Các ví dụ verify/restore phía trên cần dùng đường dẫn ZIP mới. Manifest, recovery ref và sáu worktree vẫn ở ổ D. Đây vẫn là bản sao trên cùng máy.

Nhánh feat/v41-student-integration chọn gói actors-v1 từ rig-008 và hành vi từ student-008. Chi tiết ở [báo cáo học sinh](v413-students.md). Nội dung kho lưu trữ giữ nguyên.
