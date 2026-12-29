# Hợp đồng UI — gameplay v3 (`cho-noi-v3`) bàn giao cho Antigravity

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nguồn**: đọc code thật ở `chonoi/live.py`,
`chonoi/sim/{day,quan,gather,commitments,market}.py`, `chonoi/live-features-v3.json`.

Tài liệu này CHỈ mô tả backend đã có. **Không sửa `chonoi/web/`** trong nhánh này — thư mục đó thuộc
agent khác (`feat/market-characters`). Antigravity đọc bảng dưới để dựng giao diện trong nhánh của mình.

Mọi trường v3 chỉ xuất hiện khi `snapshot.ruleset_version == "cho-noi-v3"`. Live v2 (mặc định) **không
có** các trường/sự kiện này và `POST /commitment` bị từ chối.

## 1. Endpoint mới

### `POST /commitment`

Body JSON đúng **đúng hai khóa**: `{"action": <str>, "id": <str>}`.

| `action` | Pha hợp lệ | Gọi luật | Hiệu ứng |
|---|---|---|---|
| `accept` | `phase == "gather"` **và** `started == false` (màn chờ xuống sông) | `DaySim.accept_commitment` | Thẻ → `accepted`, cộng `deposit` vào `money` **và** `earned`; phát `commitment_accepted` |
| `decline` | như `accept` | `DaySim.decline_commitment` | Thẻ → `declined`, không đổi tiền; phát `commitment_declined` |
| `release` | `phase == "quan"`, ca đang chạy (`started == true`, không `paused`, chưa `finished`) | `QuanSim.release_commitment` | Đơn → `broken`, trừ `penalty` (giữ cọc), uy tín `break_reputation_delta`; phát `customer_left(reason="released")` + `commitment_broken` |

Lỗi (sai pha, sai action, thẻ không có trên bảng, nhận quá `max_commitments`, nhả đơn đã đóng ca) →
**HTTP 400** `{"error": "<câu tiếng Việt>"}`, trạng thái không đổi, server không sập.
Thành công → `HTTP 200` `{"ok": true}` (gửi lặp cùng `X-Chonoi-Action` → `{"ok":true,"replayed":true}`).
`POST /commitment` cũng nhận header chống lặp `X-Chonoi-Action` / `X-Chonoi-Client` như các endpoint khác.

## 2. Trường snapshot v3

`GET /state` trả snapshot chung (`tick`, `phase`, `money`, `earned`, `reputation`, `events`, …) cộng:

| Trường | Có ở pha | Kiểu / ghi chú |
|---|---|---|
| `board[]` | gather + quan | Mảng **thẻ đơn** (bảng hẹn của Ngày), xem §2.1 |
| `commitments[]` | gather + quan | Mảng **đơn đã nhận** (cùng trường với thẻ + `status`), xem §2.1 |
| `market` | **chỉ pha gather của `--mode day`** | `{open: bool, ticks_left: int}` — cửa sổ chợ tan. `ticks_left = 0` khi `open == false`. `--mode gather` riêng lẻ **không** có chợ |
| `queue[]` | **chỉ quan** | Khách đang chờ bàn: `{id, customer_type, arrived_tick}` |
| `customers[].customer_type` | quan | `"di_cho"` / `"quen"` / `"hen"`. Ở v2 khóa này **vắng mặt** (không phải `null`) — dùng `== null`/truthy check |

`board`/`commitments` do `DaySim` chèn nên có suốt Ngày; `market` do `GatherSim` chèn (chỉ pha sáng);
`queue` do `QuanSim` chèn (chỉ ca tối).

### 2.1 Thẻ đơn (`board[]` và `commitments[]`)

| Khóa | Kiểu | Nghĩa |
|---|---|---|
| `id` | str | Mã thẻ, vd `"O1"` |
| `from_day` | int | Ngày nhỏ nhất thẻ xuất hiện |
| `tier` | int | Hạng 1–3 (hạng cao trả nhiều hơn, đòi độ tươi cao hơn) |
| `dish` | str | `dish_id` món phải giao |
| `portions` | int | Số suất (dùng cho HUD thiếu/đủ) |
| `buyer` | str | Tên người mua (nhãn thẻ) |
| `hint` | str | Gợi ý nơi bắt nguyên liệu |
| `payout` | int | Tiền công khi giao đúng hạn |
| `deposit` | int | Cọc cộng vào ví lúc `accept` |
| `penalty` | int | Tiền phạt khi trượt/nhả/hàng cũ |
| `status` | str | Xem bảng trạng thái dưới |

**Trạng thái thật trong code**:
- Thẻ trên `board[]`: `offered` → `accepted` hoặc `declined`.
- Đơn trong `commitments[]`: `accepted` → `served` / `missed` / `rejected` / `broken`.

> Lưu ý cho Antigravity: `waiting` và `serving` **không** phải trạng thái của thẻ đơn. Chúng là trạng
> thái của tính năng "món hẹn" riêng (`snapshot.special_order.status`), không thuộc `board`/`commitments`.

## 3. Sự kiện mới (trong `snapshot.events[]`)

Mỗi dòng event: `{type: "event", tick, phase, day, name, data}`. `data` chính xác đọc từ code:

| `name` | `data` chính | Phát khi |
|---|---|---|
| `commitment_offered` | `{board: [thẻ…]}` | Đầu Ngày (tick 0 pha sáng), bảng hẹn mở |
| `commitment_accepted` | `{id, dish, payout, deposit, penalty}` | Người chơi nhận đơn |
| `commitment_declined` | `{id}` | Người chơi bỏ đơn |
| `commitment_skipped` | `{day, id, reason}` | Chỉ khi **scenario chọn tay** (hoặc headless `auto_accept`) chọn id đã rơi khỏi bảng; live để người chơi tự chọn nên **không** phát |
| `customer_arrived` (đơn hẹn) | `{order_id, table_id, dish_id, customer_type, commitment_id, prepared}` | Khách hẹn vào bàn. **Đây là sự kiện "đơn đến", không có tên `commitment_arrival`** |
| `customer_arrived` (khách thường) | `{order_id, table_id, dish_id, customer_type}` (v3) / `{order_id, table_id, dish_id}` (v2) | Khách lẻ vào bàn — **cùng tên sự kiện**. Chỉ khách hẹn mới có `commitment_id` + `prepared`; lọc bằng `data.commitment_id !== undefined` |
| `commitment_served` | `{id, dish, amount, payout, deposit, late, fresh_avg_u}` | Giao đúng đơn; `late` = giao trễ cửa sổ. `amount` xem công thức ngay dưới |
| `commitment_missed` | `{id, dish, reason, penalty, penalty_applied, reputation}`; `reason ∈ "no_ingredients"|"patience"|"closing"` | Đơn trượt: thiếu nguyên liệu (kể cả ngất mất giỏ) / khách hết kiên nhẫn / hết ca |
| `commitment_rejected` | `{id, dish, fresh_avg_u, fresh_min, penalty, penalty_applied, reputation}` | Giao hàng quá cũ (dưới `fresh_min` của hạng) |
| `commitment_broken` | `{id, penalty, penalty_applied, reputation}` | Người chơi nhả đơn giữa ca tối |
| `customer_left` | `{order_id, table_id, reason, reputation}`; `reason ∈ "released"|"patience"|"closing"|"queue_full"` | Khách rời quán. `reason == "released"` là do `POST /commitment release` |
| `strike_miss` | `{reason, pos, fish_id?}`; `reason ∈ "not_calm"|"no_target"` | Bấm bắt khi cá không `calm`/không có cá |
| `fish_fled` | `{fish_id}` | Cá bị xua vào trạng thái `flee` (do đòn trượt) |
| `market_sold` | `{items: {kind: count}, earned}` | Bán thặng dư giỏ cho thuyền chợ lúc cập bến |

**`commitment_served.amount` — hai trường hợp** (`quan.py`, `late_ratio` trong dữ liệu = 0.7):

| `late` | `amount` |
|---|---|
| `false` | `data.payout − data.deposit` |
| `true` | `floor(data.payout × late_ratio) − data.deposit` |

`data.payout` luôn là **payout GỐC** (chưa trừ trễ), nên khi `late == true` thì
`amount != data.payout − data.deposit`. UI hiện "nhận được" phải dùng `data.amount`, đừng tự tính lại.

> `commitment_arrival` **không tồn tại** như một sự kiện. "Đơn đến" là `customer_arrived` có khóa
> `commitment_id`. Trường `commitment_arrival` chỉ là một **khóa trên khách** (`customers[]`), lưu tick
> hẹn để tính cửa sổ giao.

## 4. Gợi ý UI tối thiểu

1. **Màn chợ sớm — 3 thẻ đơn**: đọc `board[]`, vẽ mỗi thẻ gồm icon `dish`, chấm/badge số `portions`,
   nhãn `buyer`, `tier`, và hai nút **Nhận** (`POST /commitment {action:"accept"}`) / **Bỏ**
   (`action:"decline"`). Nút chỉ bật khi `phase=="gather" && !started`. (Thẻ KHÔNG có trường hạn chót;
   cửa sổ giao nằm trong dữ liệu `commitments.slots`/`window_ticks`, không lộ ra snapshot.)
2. **HUD thiếu/đủ từng đơn**: với mỗi đơn `accepted`, so `portions` với số nguyên liệu đang có trong
   `hold`/`stock` theo **`snapshot.meta.menu[dish].recipe`** (menu nằm ở `meta`, **không** ở gốc snapshot);
   hiện "thiếu N" / "đủ" để người chơi biết có giao được không.
3. **Viền cá khi `calm`**: trong `snapshot.fish[]`, mỗi cá có `behavior ∈ "calm"|"warning"|"flee"`.
   Chỉ cá `calm` mới bắt được (US3.5) — vẽ viền/ánh sáng khác cho `calm` để người chơi nhận biết.
4. **Đồng hồ chợ tan**: ở pha gather, `market.open` + `market.ticks_left` → thanh đếm ngược; khi
   `open==true` hiện biểu tượng thuyền chợ ghé bến. (Snapshot `market` chỉ có `open`/`ticks_left`,
   **không** có bảng giá và UI **không** đọc được giá bán: giá nằm trong `live-features-v3.json` khối
   `market.price`, mà server chỉ phục vụ tệp trong `chonoi/web/`. Muốn hiện giá phải thêm trường vào
   snapshot `market` — việc của backend, chưa làm.)
5. **Nhãn kiểu khách**: mỗi khách/queue có `customer_type`; gắn nhãn `di_cho` (đi chợ), `quen` (khách
   quen), `hen` (khách hẹn) để phân biệt hành vi (kiên nhẫn, tip, món ưa thích).
6. **Nút Nhả đơn** trong ca tối: hiện trên thẻ đơn `accepted` khi `phase=="quan"` và ca đang chạy
   (`POST /commitment {action:"release"}`).

## 5. Không đổi

- v2 là mặc định (`--ruleset v2` / không truyền). Snapshot v2 **không** có `board`, `commitments`,
  `market`, `queue`; `/commitment` trả 400.
- Không thêm nút input mới; không đổi `SAVE_VERSION` hay `runner.py`.
