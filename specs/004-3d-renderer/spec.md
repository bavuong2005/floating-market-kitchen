# SPEC-3D-001 — Chuyển Đổi Full 3D (Quán Ăn Chợ Nổi)

## Quyết định thiết kế đã chốt

1. **Full 3D 100%**: Toàn bộ môi trường, nhân vật, cá, quái, rau, nhà nổi, nội thất, 7 món ăn, icon HUD (chụp từ model 3D) và chân dung hội thoại (3D Live Portrait Bust) đều đồng bộ 3D; không pha trộn sprite 2D pixel.
2. **Giữ nguyên 100% luật mô phỏng (`chonoi/sim/`)**:
   - Sông (`gather`): Mặt cắt ngang 3D sâu (`[x, d]` -> `X = x, Y = -d, Z = 0`, hậu cảnh `Z < 0`, tiền cảnh `Z > 0`).
   - Quán (`quan`): Diorama 3/4 3D (`[x, z]` -> `X = x, Y = 0, Z = bounds.z[1] - z`), giữ nguyên chiều điều khiển `WASD`.
   - Giữ nguyên 190 unit test, tính tất định headless và file lưu chiến dịch `campaign.json`.
3. **Nền tảng**: Three.js r160.1 WebGL hoàn toàn offline trong `chonoi/web/vendor/`, phục vụ qua `chonoi/live.py` và đóng gói `dist/ChoNoi-Windows.zip`.
4. **Phong cách & Pipeline Asset 2 Tầng**: Stylized Low-Poly 3D dựng sẵn bằng code (`render3d/procedural-models.js`) + cổng nạp drop-in `.glb` (`assets3d/manifest.json` + `GLTFLoader`).
5. **HUD & Hội thoại hiện đại**: Bỏ font pixel `Tiny5`, font sạch dễ đọc >= 18px, tương phản >= 4.5:1, **3D Thumbnail Baker** tự chụp icon món/nguyên liệu từ model 3D, **3D Live Portrait Bust** cho Bà Tư & Út Vy trong khung hội thoại.
6. **Camera 3D**: Mặc định góc chuẩn khớp `WASD`, hỗ trợ cuộn chuột zoom nhẹ và giữ chuột phải nghiêng ngắm nhà nổi (tự đàn hồi êm về góc chuẩn khi thả chuột hoặc nhấn phím di chuyển).
7. **Âm thanh mộc mạc ấm áp (`acoustic-audio.js`)**: Web Audio API tổng hợp âm sắc đàn dây gảy/gỗ miền Tây, tiếng nước, bộ lọc dưới nước, lửa nướng, chuông đồng `B1`/`B2`.
8. **Dọn bỏ 2D cũ & Gói Trọn Vẹn**: Chế độ 3D duy nhất với 2 preset `3D Cao` / `3D Nhẹ` cho laptop không card rời; ánh sáng chuyển sắc theo đồng hồ trong ca (bình minh → trưa; chạng vạng → đêm) và nhà nổi tiến hóa qua 5 ngày + các nâng cấp đã mua.
