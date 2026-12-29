# Review Bước 7 — Nối v3 vào live + bàn giao UI (US7)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Commit bước 7**: `f01f607`
**Phạm vi**: `git diff 17581e3..HEAD` — 5 tệp: `chonoi/headless.py`, `chonoi/live.py`, `chonoi/rulesets.py`,
`docs/design/ui-contract.md`, `tests/test_live_v3.py`. **Không có** `chonoi/web/`, `chonoi/runner.py`,
`chonoi/checkpoint.py`, `chonoi/inputs.py` (kiểm bằng `git show --name-only f01f607`).
**Cách review**: đọc `plan-step7.md`, `ui-contract.md`, §US7, `review-step6.md`, rồi **chạy thật**: 5 điểm
chết người, 6 probe độc lập (không dùng test của Coder), 2 lần inject bug rồi hoàn nguyên **bằng `cp`**,
chạy `test_golden_baseline.py`, toàn bộ 338 test và `check.sh`.
**Không sửa code.** `git status --short` rỗng trước và sau khi review; bản sao lưu `live.py` nằm trong scratchpad.

## Kết luận nhanh

| Mức | Số lượng |
|---|---|
| BLOCKER | 0 |
| MAJOR | 1 |
| MINOR | 7 |
| NIT | 7 |

**Verdict: ĐẠT về chức năng, nhưng PHẢI vá MAJOR-1 trước khi mở PR.** Năm điểm chết người đều qua bằng
chạy thật: `chonoi/web/` không bị chạm, v2 live giữ nguyên hành vi, live v3 chạy được, `/commitment` đúng
pha ở cả ba action, golden 4/4. `ui-contract.md` **chính xác về tên sự kiện, tên trường snapshot và
payload** — kể cả điểm Coder tự nêu (`commitment_arrival` không phải sự kiện, chỉ là khóa trên khách) —
nhưng có **ba chỗ sai/thiếu** đủ để Antigravity code sai: công thức `commitment_served.amount` khi giao
trễ, vị trí `menu` cho HUD thiếu/đủ, và `customer_arrived` của khách thường. MAJOR-1 là **mất hồ sơ
chiến dịch của ruleset kia** khi chơi v3 day trên cùng `campaign.json`.

---

## Phần 1 — Năm điểm chết người: kết quả kiểm chứng

### 1. `chonoi/web/` có bị sửa không? — **KHÔNG. ĐẠT**

```
$ git diff 3899f18 HEAD -- chonoi/web/ | wc -l
0
$ git show --name-only --format= f01f607
chonoi/headless.py
chonoi/live.py
chonoi/rulesets.py
docs/design/ui-contract.md
tests/test_live_v3.py
```

`chonoi/inputs.py` cũng không đổi (`git diff --stat 3899f18 HEAD -- chonoi/inputs.py` rỗng) → tài liệu
§5 "không thêm nút input mới" đúng.

### 2. v2 live giữ nguyên hành vi? — **ĐẠT**

Chạy thật `LiveServer` với `features` v2 (probe `probe_live.py`), `--mode day`:

```
[v2] GET /state 200 ruleset='cho-noi-v2' board=False commitments=False market=False queue=False phase=gather
[v2] event names=['day_plan', 'day_start', 'phase_start']
[v2] accept O1 -> (400, {'error': 'Đơn hẹn chỉ có ở chế độ day với ruleset cho-noi-v3.'})
[v2] server alive after errors: GET /state 200
```

Đường dẫn snapshot **không đổi một dòng** (diff `live.py` chỉ thêm `apply_ruleset`, endpoint, `--ruleset`,
và cách nạp `features`); `load_features(VERSION)` đọc đúng `chonoi/live-features.json` như
`FEATURES_PATH` cũ. `tests/test_live_release.py` (live v2) vẫn xanh trong 338 test.

### 3. Live v3 chạy được? — **ĐẠT**

CLI thật (`probe_cli.py`, đọc URL in ra rồi GET `/state`):

```
--mode day --ruleset cho-noi-v3    -> ruleset='cho-noi-v3' board=True market=True phase=gather
--mode day --ruleset v3            -> ruleset='cho-noi-v3' board=True market=True phase=gather
--mode day --ruleset v2            -> ruleset='cho-noi-v2' board=False market=False phase=gather
--mode day --ruleset cho-noi-v2    -> ruleset='cho-noi-v2' board=False market=False phase=gather
--mode gather --ruleset v3         -> ruleset='cho-noi-v3' board=False market=False phase=gather
--ruleset v4                       -> exit 2 (argparse: invalid choice)
--mode quan --ruleset v3           -> mở được server (in URL)
```

`/state` v3 có `ruleset_version`, `board` (O1,O2,O3), `commitments`, `market`, và `commitment_offered`
trong `events`. Đẩy thật 10.800 tick pha sáng + 4.000 tick ca tối bằng `LiveGame._tick_once` (đúng đường
tick của live, không phải test): không lỗi, ca tối có `queue`, `board` vẫn còn, `market` biến mất đúng như
tài liệu.

### 4. `POST /commitment` đúng pha? — **ĐẠT**

| Tình huống | Kết quả chạy thật |
|---|---|
| v2, mọi action | 400 "Đơn hẹn chỉ có ở chế độ day với ruleset cho-noi-v3." |
| v3 accept O1 (pha gather, chưa start) | 200 `{"ok":true}`, `money` +13 = `deposit`, `earned` +13 |
| v3 accept O1 lần hai | 400 "đơn O1 không nhận được (trạng thái accepted)" |
| v3 accept O99 | 400 "đơn không có trên bảng: O99" |
| v3 accept O3 **sau** `/start` | 400 "Chỉ nhận hoặc bỏ đơn trước khi xuống sông." |
| v3 release O1 khi còn pha gather | 400 "Chỉ nhả đơn khi ca tối đang chạy." |
| v3 release O1 khi ca tối **đang chạy thật** | 200; `O1 → broken`; `money 37 → 0`, `reputation 3.0 → 2.25`; phát `commitment_broken` |
| v3 release O1 khi `session.paused` | 400 "Chỉ nhả đơn khi ca tối đang chạy." |
| v3 release O1 lần hai (đã broken) | 400 "đơn O1 không nhả được (trạng thái broken)" |
| body thiếu `id` / thừa khóa / action lạ | 400 "Cần action và id." / "action phải là accept, decline hoặc release." |
| header chống lặp `X-Chonoi-Action` | lần 2 → 200 `{"ok":true,"replayed":true}` |

Sau mọi lỗi, `GET /state` vẫn 200 — server không sập, trạng thái không đổi. Coder **tách `release` ra
khỏi điều kiện `waiting_for_start` là ĐÚNG**: `release` cần điều kiện ngược lại (`started == true`), và
tôi đã chạy cả hai phía của điều kiện đó.

### 5. Golden contract/v2 byte-identical? — **ĐẠT**

```
$ python3 -m unittest discover -s tests -p test_golden_baseline.py -v
test_cases_match_golden ... ok
test_manifest_matches_files ... ok
test_v3_cases_match_golden ... ok
test_v3_manifest_matches_files ... ok
Ran 4 tests in 4.585s — OK
```

Toàn bộ suite: `Ran 338 tests in 65.965s — OK (skipped=4)`. `check.sh`: PASS cả 3 bước (unit test, tất
định 3 mode, exit 2 khi `--ticks -1`).

---

## Phần 2 — `ui-contract.md`: kiểm từng khẳng định

Đây là tài liệu Antigravity sẽ code theo, nên tôi `grep` từng tên và đối chiếu payload với code.

### 2.1 Tên sự kiện — **TẤT CẢ CÓ THẬT**

| Tên trong tài liệu | Có trong code | Ghi chú |
|---|---|---|
| `commitment_offered` | `day.py:219` | `{board: [thẻ…]}` đúng |
| `commitment_accepted` | `day.py:193-195` | `{id, dish, payout, deposit, penalty}` đúng |
| `commitment_declined` | `day.py:203` | `{id}` đúng |
| `commitment_skipped` | `day.py:233-234` | `{day, id, reason}` đúng, chỉ nhánh `auto_accept`/scenario → live không phát |
| `customer_arrived` (đơn hẹn) | `quan.py:603-607` | `{order_id, table_id, dish_id, customer_type, commitment_id, prepared}` đúng |
| `commitment_served` | `quan.py:467-469` | đúng khóa, **sai công thức `amount`** (MINOR-1) |
| `commitment_missed` | `quan.py:424-426` | đúng |
| `commitment_rejected` | `quan.py:455-458` | đúng |
| `commitment_broken` | `quan.py:688-690` | đúng |
| `strike_miss` | `gather.py:442-446` | `{reason, pos, fish_id?}`, `reason ∈ not_calm/no_target` đúng |
| `fish_fled` | `gather.py:460` | `{fish_id}` đúng |
| `market_sold` | `gather.py:337` | `{items, earned}` đúng |

`commitment_arrival`: **Coder nói đúng**. `grep -rn commitment_arrival chonoi/` chỉ ra hai chỗ, cả hai đều
là **khóa trên khách** (`quan.py:459` đọc `customer.get("commitment_arrival")`, `quan.py:598` ghi khóa vào
`customer`), không có chỗ nào phát event tên đó. Tài liệu §3 ghi đúng điều này.

### 2.2 Tên trường snapshot — **ĐÚNG, trừ vị trí `menu`**

`board`, `commitments` (`day.py:150-160`), `market.{open,ticks_left}` (`gather.py:182-183`, `ticks_left`
= 0 khi `open == false` — xác nhận bằng giá trị thật `{'open': False, 'ticks_left': 0}` ở tick 0),
`queue[].{id,customer_type,arrived_tick}` (`quan.py:240-242`), `customers[].customer_type`
(`quan.py:213-215`) — tất cả có thật, đúng kiểu. `board`/`commitments` có ở cả hai pha (xác nhận bằng
chạy thật: `board in quan: True`), `market` chỉ pha sáng, `queue` chỉ ca tối — đúng tài liệu.

Thẻ đơn: `{**card, payout, deposit, penalty, status}` với `card` từ catalog (`commitments.py:62-66`) →
đủ 11 khóa tài liệu liệt kê, **không có trường hạn chót** — khẳng định §4.1 đúng. Trạng thái đúng: bảng
`offered → accepted/declined` (`day.py:189,202`), sổ đơn `accepted → served/missed/rejected/broken`
(`quan.py:419,454,466,683`); `waiting`/`serving` đúng là của `special_order.status`, không phải của thẻ.

**Sai**: `menu[dish].recipe` (MINOR-2) — `menu` **không** nằm ở gốc snapshot.

### 2.3 Payload — **đúng, trừ ba chỗ**

MINOR-1 (`commitment_served.amount`), MINOR-3 (`customer_arrived` của khách thường), NIT-4
(`customer_left` không có trong bảng sự kiện). Chi tiết ở Phần 4.

---

## Phần 3 — Các điểm khác

**`--ruleset` nhận cả `v2/v3` lẫn `cho-noi-v2/cho-noi-v3` — có gây nhầm không?** Nhầm nhẹ, có thật
(MINOR-6): `chonoi/headless.py:48` chỉ nhận `("contract", "cho-noi-v2", "cho-noi-v3")`, nên
`--ruleset v3` chạy được ở live nhưng **exit 2** ở headless; ngược lại live không có `contract` (mặc định
`v2`). Hai cửa vào cùng một hệ luật mà tập giá trị khác nhau là bẫy cho script và tài liệu.

**`release` tách khỏi `waiting_for_start` — đúng** (xem 1.4). Điều kiện đọc là
`phase != "quan" or waiting_for_start or paused or done` → lỗi, tức chỉ cho nhả khi ca tối **đang chạy**.

**Rủi ro `campaign.json` dùng chung — KHÔNG chấp nhận được ở dạng hiện tại** (MAJOR-1). Coder báo "dời
thành `.backup`", nhưng thực tế **mất hẳn** hồ sơ của ruleset kia sau lần ghi thứ hai, trong khi thông báo
lỗi hứa "Giữ lại tệp để khôi phục bằng phiên bản cũ".

**`test_live_v3.py` có ghim bug không?** **Không.** Hai lần inject trên `live.py` (hoàn nguyên bằng `cp`,
`git status --short` rỗng sau đó):

- Gỡ `or session.paused` khỏi guard `release` → `Ran 7 tests … OK` ⇒ test **không** phủ ca nhả đơn khi
  pause (MINOR-5, lỗ hổng phủ, không phải bug bị ghim).
- Gỡ `or not self.waiting_for_start` khỏi guard `accept` → `FAILED (failures=1)` ở
  `test_accept_rejects_wrong_phase_and_unknown_card` ⇒ test pha sáng là thật, không vacuous.

Test `test_release_breaks_commitment_during_shift` dựng ca tối bằng tay (`sim.phase = "quan"`,
`sim.child = sim._build_quan({})`), tôi đã thay bằng **đường thật** (10.800 tick pha sáng → ca tối) và
`release` vẫn 200 — nên "ghim bug" không xảy ra, chỉ là test hơi "trắng" hơn đường thật.

**`runner.py`, `SAVE_VERSION`** — `runner.py` không bị chạm; `checkpoint.py:21 SAVE_VERSION = 1` không
đổi. `checkpoint.py` có đổi (+7/−1) nhưng từ commit `e7260cd` (bước trước), không phải bước 7: thêm tham
số `ruleset_version` và chặn đọc hồ sơ khác ruleset.

---

## Phần 4 — Danh sách phát hiện

### MAJOR-1 — v3 day ghi đè và **xoá hẳn** hồ sơ chiến dịch v2 trên cùng `campaign.json`

**Vị trí**: `chonoi/live.py:784-786` (đường dẫn mặc định không phân biệt ruleset),
`chonoi/checkpoint.py:139-159` (`write` dời tệp cũ sang `.backup` rồi ghi đè), `checkpoint.py:121-126`
(thông báo lỗi).

**Bằng chứng đã chạy** (`probe_save_loss.py`, `--save` trỏ vào một tệp duy nhất):

```
1. v2 write      -> primary cho-noi-v2
2. v3 write      -> primary cho-noi-v3 | backup cho-noi-v2
3. v3 write again-> primary cho-noi-v3 | backup cho-noi-v3
4. v2 reopen     -> save_error: Không đọc được hồ sơ. Hồ sơ khác phiên bản luật. Giữ lại tệp để khôi phục bằng phiên bản cũ.
   => v2 campaign still recoverable? False
```

**Vì sao**: bước 7 mở đường chơi v3 day trong live, mà cả hai ruleset dùng **một** đường dẫn mặc định
`%LOCALAPPDATA%/ChoNoi/campaign.json`. Lần ghi v3 đầu chỉ dời hồ sơ v2 sang `.backup`; lần ghi v3 **thứ
hai** dời chính tệp v3 cũ đè lên `.backup`, xoá hồ sơ v2. Người chơi v2 nhiều ngày mất chiến dịch **im
lặng**, và thông báo lỗi nói ngược lại ("Giữ lại tệp để khôi phục bằng phiên bản cũ") nên họ không biết
phải làm gì.

**Sửa cụ thể**: tách đường dẫn theo ruleset —
`save_path = ... / "ChoNoi" / f"campaign-{features.get('ruleset_version', 'contract')}.json"`, hoặc
`campaign.json` cho v2 và `campaign-v3.json` cho v3. Nếu muốn giữ một tệp: `CheckpointStore.write` phải
**từ chối ghi** khi `self.path` tồn tại và `body.ruleset_version` của tệp khác `self.ruleset_version`
(ném `ValueError` để `save_error` báo đúng), thay vì dời sang `.backup`. Rẻ nhất và đủ: tách tên tệp.

### MINOR-1 — `ui-contract.md` §3: `commitment_served.amount = payout − deposit` sai khi giao trễ

**Vị trí**: `docs/design/ui-contract.md:78`; code `chonoi/sim/quan.py:462-469`.

**Bằng chứng**: `payout = floor(commit["payout"] * late_ratio) if late else commit["payout"]`,
`amount = payout - commit["deposit"]`, nhưng event trả `"payout": commit["payout"]` (**payout gốc**).
Test có sẵn khẳng định đúng điều này và đang xanh — `tests/test_night_shift.py:380`:
`self.assertEqual(served["amount"], math.floor(payout * CFG["late_ratio"]) - deposit)`.

**Vì sao**: khi `late == true`, `data.amount != data.payout - data.deposit`. UI hiện "nhận được" theo công
thức tài liệu sẽ **báo thừa tiền** đúng bằng phần phạt trễ (`payout × (1 − late_ratio)`).

**Sửa**: ghi `amount = payout_hiệu_lực − deposit`, với `payout_hiệu_lực = floor(data.payout × late_ratio)`
khi `late == true`, ngược lại `= data.payout`.

### MINOR-2 — `ui-contract.md` §4.2: `menu[dish].recipe` không nằm ở gốc snapshot

**Vị trí**: `docs/design/ui-contract.md:96-97`; code `chonoi/live.py:476` (`meta.update({"menu": …})`).

**Bằng chứng**: `grep -n '"menu"' chonoi/sim/{gather,quan,day}.py` không có khóa `menu` trong snapshot
của sim; `menu` chỉ nằm trong `snap["meta"]["menu"]`.

**Vì sao**: HUD thiếu/đủ là hạng mục UI số 2; Antigravity đọc `snapshot.menu` sẽ thấy `undefined` và
không dựng được.

**Sửa**: ghi rõ `snapshot.meta.menu[dish].recipe`.

### MINOR-3 — `ui-contract.md` §3: `customer_arrived` còn phát cho khách **thường**, không có `commitment_id`/`prepared`

**Vị trí**: `docs/design/ui-contract.md:77`; code `chonoi/sim/quan.py:567-568`.

**Bằng chứng** (chạy thật ca tối v3, `probe_evening.py`):
`customer_arrived data: {'order_id': 'C1', 'table_id': 'T1', 'dish_id': 'chao_trang', 'customer_type': 'quen'}`
— không có `commitment_id`, không có `prepared`.

**Vì sao**: tài liệu trình bày `customer_arrived` như thể **luôn** là đơn hẹn. UI lọc
`data.commitment_id !== undefined` thì đúng, nhưng UI đọc `data.prepared`/`data.commitment_id` không kiểm
tra sẽ hiểu sai khách thường là khách hẹn.

**Sửa**: thêm một dòng: khách thường phát cùng tên với `{order_id, table_id, dish_id, customer_type}`
(v3) hoặc `{order_id, table_id, dish_id}` (v2); chỉ khách hẹn mới có `commitment_id` + `prepared`.

### MINOR-4 — `ui-contract.md` §4.4: giá chợ nằm ở tệp trình duyệt **không đọc được**

**Vị trí**: `docs/design/ui-contract.md:100-102`.

**Bằng chứng**: `chonoi/live-features-v3.json:65-66` có `market.price`, nhưng server chỉ phục vụ tệp trong
`WEB_DIR = chonoi/web/` (`live.py:600-611`), và `ls chonoi/web/` không có tệp features nào.

**Vì sao**: tài liệu bảo UI "giá bán nằm trong `live-features-v3.json` khối `market.price`" — Antigravity
không thể `fetch` tệp đó, nên không dựng được bảng giá và sẽ đi tìm một endpoint không tồn tại.

**Sửa**: hoặc bỏ câu đó, hoặc ghi rõ "UI **không** có giá bán; muốn hiện giá phải thêm trường vào
snapshot `market` (việc của backend, chưa làm)".

### MINOR-5 — `tests/test_live_v3.py` không phủ guard `release` khi pause, và không khẳng định `customer_left`

**Vị trí**: `tests/test_live_v3.py:94-107`.

**Bằng chứng**: gỡ `or session.paused` khỏi guard `release` (`live.py:421`) → `Ran 7 tests … OK`. Chạy
thật thì pause vẫn phải 400 (tôi đã kiểm: `release while paused -> 400`).

**Vì sao**: guard đúng nhưng không có lưới; lần refactor sau gỡ nhầm sẽ không ai biết. `customer_left`
(`quan.py:675-681`, `reason="released"`) cũng là sự kiện tài liệu §1 hứa phát mà test không khẳng định.

**Sửa**: thêm một ca: dựng ca tối, `game.session.paused = True`, `assertRaises(ValueError)` khi
`release`; và một ca có khách hẹn đã vào bàn để khẳng định `customer_left` với `reason == "released"`.

### MINOR-6 — Hai cửa vào cùng hệ luật nhận tập `--ruleset` khác nhau

**Vị trí**: `chonoi/live.py:750-751` vs `chonoi/headless.py:48`.

**Bằng chứng**: `--mode day --ruleset v3` ở live chạy được; `python3 -m chonoi.headless --ruleset v3` →
exit 2 (`invalid choice`). Live không nhận `contract`, headless mặc định `contract`.

**Vì sao**: script/tài liệu dùng `v3` chạy được ở live, chết ở headless; và hai mặc định khác nhau
(`v2` vs `contract`) dễ bị đọc thành "cùng một thứ".

**Sửa**: cho headless nhận cùng bộ alias (`v2`/`v3`), hoặc bỏ alias ở live và chỉ dùng tên đầy đủ; ghi
rõ mặc định khác nhau trong `--help` của cả hai.

### MINOR-7 — Cổng `features["vision"]` trong `LiveGame.__init__` làm guard "thiếu vision" của `apply_v3` không bao giờ chạy từ live

**Vị trí**: `chonoi/live.py:54-55`; `chonoi/rulesets.py:217-221`; `chonoi/live.py:202`.

**Bằng chứng** (chạy thật, `probe_gate.py`, features v3 bỏ khóa `vision`):
`snapshot ruleset_version: cho-noi-v3 | board present: False | sim.ruleset_version: None`.

**Vì sao**: `apply_v3` có guard riêng cho ca thiếu `vision` (để không chạy âm thầm bằng luật contract),
nhưng live chỉ gọi `apply_ruleset` khi `features.get("vision")` truthy → guard đó **không bao giờ chạy từ
live**, và `snap["ruleset_version"]` lấy từ `features` chứ không từ `tuning` → snapshot **nói dối** là v3
trong khi sim chạy contract. Chỉ xảy ra với tệp dữ liệu hỏng, nên không phải BLOCKER, nhưng đúng loại lỗi
"âm thầm" mà bước 1 đã cố chặn.

**Sửa**: gọi `apply_ruleset(tuning, features)` vô điều kiện khi có `features`
(`apply_vision`/`_apply_vision_checked` đã tự trả sớm khi thiếu `vision`, nên v2 không đổi hành vi), hoặc
lấy `snap["ruleset_version"]` từ `tuning.get("ruleset_version", "contract")`.

### NIT-1 — `FEATURES_PATH` thành hằng chết trong `live.py`

`chonoi/live.py:43` giờ chỉ còn `tests/test_live_release.py:8` dùng. Xoá hoặc chuyển sang `rulesets`.

### NIT-2 — Docstring đầu `live.py` chưa cập nhật

`chonoi/live.py:1-20` liệt kê endpoint nhưng **không** có `POST /commitment` và `--ruleset`. Chính tệp
này tự nhận là tài liệu API; để lệch là nguồn sai cho người sau.

### NIT-3 — `ui-contract.md` §1: phản hồi replay không phải `{"ok": true}`

Chạy thật: lần lặp có header `X-Chonoi-Action` trả `{"ok":true,"replayed":true}`. Tài liệu chỉ ghi
`{"ok": true}`. UI so sánh `body.ok` thì vẫn đúng, nhưng nên ghi đủ.

### NIT-4 — `customer_left` (reason `"released"`) không có trong bảng sự kiện §3

`quan.py:675-681` phát `{order_id, table_id, reason, reputation}` khi `release` có khách/hàng chờ. §1 có
nhắc tên nhưng §3 (nơi Antigravity tra payload) không liệt kê. Đây là sự kiện cũ (v2 cũng có), nên chỉ là
thiếu chú thích, không phải sai.

### NIT-5 — §2: `customers[].customer_type` ở v2 là **không có khóa**, không phải `null`

`quan.py:213-215` chỉ chèn `customer_type` khi v3; v2 thì khóa **vắng mặt**. Tài liệu ghi "(hoặc `null` ở
v2)" — UI đọc `c.customer_type === null` sẽ sai, phải dùng `== null`/truthy check.

### NIT-6 — `accept`/`decline` không kiểm `session.paused`

`live.py:413` chỉ kiểm `phase`, `waiting_for_start`, `done`. Vô hại vì `paused` chỉ bật khi đã start
(`lose_focus`, `live.py:301-306`), nhưng nêu ra để đồng bộ với nhánh `release`.

### NIT-7 — §2: `market` còn cần `--mode day`

`--mode gather --ruleset v3` cho `ruleset_version = cho-noi-v3` nhưng **không** có `market` (chợ thuộc
vòng Ngày). Tài liệu ghi "Có ở pha: chỉ gather" mà không nói điều kiện `--mode day`.

---

## Ba điều quan trọng nhất

1. **MAJOR-1 — tách đường dẫn hồ sơ theo ruleset trước khi mở PR.** Chơi v3 day đang **xoá hẳn** hồ sơ
   chiến dịch v2 sau lần ghi thứ hai, kèm thông báo lỗi nói ngược lại. Sửa rẻ (`campaign-{ruleset}.json`)
   và chặn được mất dữ liệu người chơi.
2. **Ba chỗ `ui-contract.md` sẽ làm Antigravity code sai**: công thức `commitment_served.amount` khi giao
   trễ (MINOR-1), vị trí `menu` cho HUD thiếu/đủ (MINOR-2), `customer_arrived` của khách thường (MINOR-3).
   Tài liệu này là **hợp đồng**, không phải ghi chú — sai ở đây tốn cả một vòng code của agent khác.
3. **Phủ test chưa theo kịp guard**: `release` khi pause và `customer_left` không có ca nào (MINOR-5);
   inject gỡ guard vẫn 7/7 xanh. Guard đúng hôm nay, nhưng không có lưới cho lần refactor sau.

## Một điều Coder làm tốt

**Không tự bịa sự kiện cho tài liệu.** Chỗ dễ sai nhất của bước này là "đơn đến" — Coder đã kiểm tới nơi
tới chốn, ghi đúng rằng `commitment_arrival` **chỉ là khóa trên khách**, sự kiện thật là `customer_arrived`
kèm `commitment_id`, và còn ghi rõ `waiting`/`serving` thuộc `special_order` chứ không thuộc thẻ đơn. Tôi
`grep` lại từng tên: đúng cả ba. Đó là loại trung thực giúp agent khác code đúng.

---

## Verdict

**ĐẠT về chức năng — chưa nên merge khi MAJOR-1 còn đó.** 0 BLOCKER, 1 MAJOR (mất hồ sơ ruleset kia),
7 MINOR (3 trong số đó là lỗi thật của `ui-contract.md`), 7 NIT. Năm điểm chết người đều qua bằng chạy
thật, golden 4/4, 338 test OK, `check.sh` PASS, `chonoi/web/` và `runner.py` không bị chạm, `SAVE_VERSION`
không đổi. `ui-contract.md` **chính xác về tên** nhưng cần vá MINOR-1/2/3/4 trước khi giao Antigravity.
