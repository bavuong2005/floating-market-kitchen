# Mesh học sinh v1 · bản A-pose không xương

Dùng hai GLB ở đây làm nguồn rig. +Y lên, +Z trước, một đơn vị từ đế tới đỉnh, (0,0,0) giữa hộp bao hai đế ở 2,5% chiều cao dưới cùng. Ma trận node của nữ đã nướng (Z ×1,2). Giữ dáng gốc, tay tròn, giày, tóc, đồng phục, khăn đỏ, mắt và miệng trên atlas. Không có skin, clip, morph hay shader mặt. Mỗi bản có 15.600 tam giác (+108 so Mai), JPEG 1536² 4:4:4, một primitive, một vật liệu nhám .87 như Mai. Không dùng normal map hay MR 4K của nguồn.

Dựng lại từ root student-008 với Blender 4.5.17 LTS factory, CPython 3.12.16, numpy 2.3.5, Pillow 13.0.0, Node 26.15 và sharp 0.35.6 đã có. Đặt $blender và $py theo coordination.md, NODE_PATH trỏ node_modules của runtime. Chọn thư mục trống riêng, không ghi lại outbox.

~~~powershell
$out = '.tmp-student-008/repro'
New-Item -ItemType Directory -Path $out
$homePy = $env:PYTHONHOME
$env:PYTHONHOME = $null
$env:PYTHONPATH = $null
foreach($sex in 'nam','nu') {
  & $blender --background --factory-startup --threads 3 --python-exit-code 1 --python tools/student_decimate.py -- "hoc_sinh_$sex" $out 15600
  if ($LASTEXITCODE) { throw 'Blender' }
}
$env:PYTHONHOME = $homePy
& $py tools/student_pack.py $out
& $py tests/student_mesh.py $out
node tools/student_compare.cjs $out
~~~

Nối đúng các vị trí trùng, giữ UV theo góc, loại 4 tam giác suy biến của mỗi nguồn trước khi làm mượt và giảm có trọng số. Ưu tiên vùng tay chân, mặt. Chuyển pháp tuyến gốc cùng hướng, tách lại tại đường UV, chỉnh các điểm UV lệch mảng và nén albedo gốc. Giữ thứ tự vertex của GLB đã phát hành khi trao đổi chỉ mục, gộp theo POSITION để tìm láng giềng xuyên seam. Kiểm lại cùng weight cho đỉnh tách tại seam, cẩn thận với tóc dài sau cánh tay, mép váy và cổ áo. metrics.json đếm cạnh qua các lát ngang, không bảo đảm quad loop hay biến dạng khi gắn xương.

Ảnh PNG hàng trên nguồn, dưới dẫn xuất. Từ trái qua phải là trước, 3/4, nghiêng, lưng, cận mặt, cận áo và kiểm khối xám. Raster CPU trực giao cùng ánh sáng, chỉ dùng màu gốc và normal đỉnh. Mặt nạ hình chiếu trùng ≥99,76% (IoU) ở các góc đo. Còn khác biệt nhỏ ở nếp áo, mép mắt, miệng và cạnh tóc khi phóng lớn. Không dùng ảnh này thay cho kiểm trong game hay duyệt mỹ thuật. Kiểm biến dạng thuộc actors-v1.
