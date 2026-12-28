# Bằng chứng: nhịp chơi và phản hồi âm thanh

Ngày chạy: 2026-11-21

## Đã làm

- Live chờ nút bắt đầu trước khi tick chạy ở gather, quán và mode Ngày; restart cũng trở về trạng thái chờ.
- Mode Ngày có hai tuyến thu hoạch, ưu tiên món nhanh/lời cao, cháo dự phòng khi không có nguyên liệu, và đóng quán sớm sau khi lịch khách đã bắt đầu, không còn khách/bếp bận hay món chính nấu được.
- Canvas gửi `buy` và `shop_done`; sản lượng một điểm nguyên liệu là 2, thời gian hồi 15 giây.
- Web Audio có ambience theo pha, bọt khí/cảnh báo oxy thấp khi lặn, tiếng xèo, chuông món chín và tiếng bưng/phục vụ.

## Kiểm tra

- `.agents/skills/pre-push-check/check.sh` — PASS; 172 test, bỏ qua 4.
- Determinism gather, seed 1, 600 tick — hai file giống byte, 111279 byte.
- Determinism quan, seed 1, 600 tick — hai file giống byte, 39402 byte.
- Input `--ticks -1` — exit 2.
- Determinism day, seed 1, 600 tick — hai file giống byte; SHA-256 `3E50DD9C7545DAE87893476D3AE215E0A3A3C8726F3DA0644F4AB39069DF9B27`, 121639 byte.
- JavaScript Canvas — 3 script inline được Node `vm.Script` parse thành công.

Âm thanh được tổng hợp bằng Web Audio, chưa có file nhạc/SFX rời; lần này kiểm cú pháp và đường gọi theo event, chưa nghe thử trong trình duyệt.
