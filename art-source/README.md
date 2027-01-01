# Nguồn chỉnh sửa nhân vật đã gom

Thư mục này dành cho chỉnh sửa mỹ thuật. Game chạy các GLB đã xuất trong chonoi/web/assets3d. Gói Windows chỉ cần các tài nguyên runtime đó.

## Út Vy

vy-hands-008-04/source/vy_hands.blend là bản nguồn 04 được dùng cho tay Vy đang phát hành. Cùng thư mục có atlas, điều khiển ngón, pose, hiệu chuẩn socket và timeline. scripts chứa recipe Blender và công cụ kiểm từ worktree rig-008. candidate giữ GLB cùng metadata tương ứng.

ta0/copies giữ hai GLB tham chiếu để dựng lại. Các tệp lớn này có trong gói nguồn mỹ thuật riêng ở dist, được loại khỏi Git để tránh nhân đôi tài nguyên thô trong lịch sử.

Có thể mở trực tiếp bản blend để chỉnh mesh, armature và trọng số. Recipe finalize_source yêu cầu nguồn chưa finalize. Hãy làm việc trên bản sao thư mục mới khi dựng lại, giữ nguyên candidate đã phát hành để so sánh. Những script kiểm lịch sử có thể cần thêm các video hoặc ảnh từ kho worktree cũ. Đợt tích hợp này không chạy lại toàn bộ pipeline Blender.

## Học sinh

pupils/raw chứa hai GLB gốc, pupils/mesh-v1 chứa mesh đã giảm và pupils/actors-v1 chứa hai model có xương đang dùng trong game. Các GLB đều có thể nhập vào Blender để chỉnh sửa.

student_decimate.py, student_pack.py và student_glb.py giữ recipe tạo mesh. skin.py, surface.py và intake.json giữ nguồn rig ban đầu. Đã sửa đường dẫn nhập để đọc các thư mục bên cạnh. Các bước sửa deformation tiếp theo trong các review của rig-008 vẫn được bảo toàn trong kho lịch sử. actors-v1 là đầu ra cuối được chọn.

raw là tài nguyên lớn có trong gói nguồn mỹ thuật riêng. recipe.md là hồ sơ lịch sử, các lệnh trong đó dùng đường dẫn worktree lúc tạo.

## Đối chiếu

manifest.json ghi SHA-256 cho từng tệp đã gom và nguồn gốc. Gói nguồn có cả tài nguyên thô. Không cần cài Blender hay tải gói nguồn để chơi game.
