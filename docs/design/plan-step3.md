# Plan — Bước 3: Cá chạy và rình (US3)

**Ngày**: 2026-12-29 · **Nhánh**: `feat/gameplay-v3` · **Nền**: bước 2 đã đóng (HEAD `26f63c8`)
**Spec**: `specs/005-gameplay-v3/spec.md` §US3.
**Đạt khi**: Test #5 (bắt `calm` → tươi 100; `warning`/`flee` → `strike_miss`) và #6 (đứng yên làm cá nguôi) qua; golden contract/v2 vẫn byte-identical.

## Cơ chế (đã chốt với chủ dự án)

```
calm → (đang di chuyển + vào notice_radius) → warning
warning → (đứng yên đủ calm_ticks) → calm          # "cá nguôi"
warning → (hết warning_ticks) → flee
flee → (hết flee_ticks) → calm                     # KHÔNG nguôi dù đứng yên
```

**Bắt cá (v3):**
| Cá đang | Bấm `catch` | Kết quả |
|---|---|---|
| `calm` | trong `catch_radius` | `fish_caught`, cá thể tươi **100** |
| `warning` | trong `catch_radius` | **`strike_miss`** + cá vào `flee` + xua cá trong `noise_radius` |
| `flee` | trong `catch_radius` | **`strike_miss`** |
| không có | — | **`strike_miss`** |

Điểm cốt lõi: **chỉ `calm` mới bắt được**. Đây là cơ chế "cá chạy" đã chọn — bấm khi cá cảnh giác là mất cá.

## Quyết định kỹ thuật

1. **Hàm mới `alert_fish_v3`, không sửa `alert_fish`.** `alert_fish` hiện chỉ chạy 1 loài (`ca_loc`) với chuỗi `dash`. v2 phải giữ nguyên nhánh đó. v3 gọi hàm mới với `fish_behavior` per-loài.
2. **`moving` lấy từ `inp.move`**, không dùng `self.vel` (ramp còn dư vận tốc khi nhả phím). `moving = any(abs(c) > 0 for c in inp.move)`.
3. **Đứng yên làm `warning_ticks` đứng lại**, cộng dồn `still_ticks` riêng; `still_ticks ≥ calm_ticks` → về `calm`.
4. **`swim` loại cả `flee` khỏi đổi hướng** (hiện chỉ loại `dash`) — vô hại với v2 vì v2 không có `flee`.
5. **`apply_v3` đưa `fish_behavior` và `strike` vào `tuning.gather`** để `gather.py` đọc được. Chỉ v3.

## Việc phải làm

| # | Việc | Tệp |
|---|---|---|
| 3.1 | `apply_v3`: `result["gather"]["fish_behavior"]` + `result["gather"]["strike"]` | `chonoi/rulesets.py` |
| 3.2 | `alert_fish_v3(fish, player, moving, behaviors, strike)` — chuỗi trạng thái per-loài | `chonoi/sim/fish.py` |
| 3.3 | `swim`: loại `flee` khỏi đổi hướng | `chonoi/sim/fish.py` |
| 3.4 | `_try_catch` nhánh v3: chỉ `calm` bắt được; `warning`/`flee`/không cá → `strike_miss` + noise | `chonoi/sim/gather.py` |
| 3.5 | `step`: gọi `alert_fish_v3(..., moving=...)` khi v3 | `chonoi/sim/gather.py` |
| 3.6 | Test #5, #6 + noise + `flee` không nguôi | `tests/test_fish_behavior.py` (mới) |
| 3.7 | Sinh lại golden v3 (hành vi v3 đổi) | `tools/gen_golden.py` |
| 3.8 | Ngày 1: `warning_ticks`/`calm_ticks` × `strike.day1_patience_mult` (US3.8) | `chonoi/sim/fish.py`, `chonoi/sim/gather.py` |

> **Sửa sau review bước 3** (`docs/design/review-step3.md`): 3.4 tách hai nhánh — cá TRÚNG đòn chạy
> `fish_behavior[kind].flee_ticks` của loài, chỉ cá bị xua (hàng xóm trong `noise_radius`) mới dùng
> `strike.noise_flee_ticks` (đúng US3.6; bản plan đầu cho cả hai dùng `noise_flee_ticks`). 3.8 nhận
> US3.8 mà plan đầu bỏ sót: `day1_behaviors` nhân `warning_ticks`/`calm_ticks`, áp trong
> `GatherSim.__init__` khi `day == 1` và v3 (nên `--mode gather` Ngày 1 cũng được dạy), tick cắt
> phần thập phân (45 × 1.5 = 67.5 → 67), dữ liệu gốc trong `tuning` không đổi.

## Chi tiết

**`alert_fish_v3`** — chữ ký và logic:
```python
def alert_fish_v3(fish, player, moving, behaviors, fish_speed):   # `strike` của plan đầu không dùng
    for item in sort_by_id(fish):
        cfg = behaviors.get(item["kind"])
        if cfg is None: continue
        state = item.setdefault("behavior", "calm")
        remaining = max(0, item.get("behavior_ticks", 0) - 1)
        still = int(item.get("still_ticks", 0))
        dist = math.dist(item["pos"], player)
        if state == "calm":
            if moving and dist < cfg["notice_radius"]:
                state, remaining, still = "warning", cfg["warning_ticks"], 0
        elif state == "warning":
            if moving:
                still = 0
                if remaining == 0:
                    state, remaining = "flee", cfg["flee_ticks"]
                    item["heading_deg"] = <hướng ra xa player>
            else:
                still += 1
                if still >= cfg["calm_ticks"]:
                    state, remaining, still = "calm", 0, 0
        elif state == "flee":
            still = 0
            if remaining == 0:
                state, remaining = "calm", 0
        item["behavior"], item["behavior_ticks"], item["still_ticks"] = state, remaining, still
        base = float(item.get("fish_speed", 0)) or <fish_speed từ tuning>
        item["vision_speed"] = base * cfg["flee_speed_mult"] if state == "flee" else base
```

**`_try_catch` nhánh v3:**
```python
if self.ruleset_version == VERSION_V3:
    fish = self._nearest_in_radius(self.fish, self.t["catch_radius"])
    strike = self.t["strike"]
    if fish is None or fish.get("behavior", "calm") != "calm":
        events.append(("strike_miss", {"reason": "not_calm" if fish else "no_target",
                                       "pos": list(self.pos),
                                       **({"fish_id": fish["id"]} if fish else {})}))
        # xua cá: cá trúng chạy flee_ticks của LOÀI; cá trong noise_radius chạy noise_flee_ticks
        for f in self.fish:
            if f is fish:
                cfg = self.t["fish_behavior"].get(f["kind"])
                ticks = cfg["flee_ticks"] if cfg else strike["noise_flee_ticks"]
            elif math.dist(f["pos"], self.pos) <= strike["noise_radius"]:
                ticks = strike["noise_flee_ticks"]
            else:
                continue
            if f.get("behavior") != "flee":
                f["behavior"], f["behavior_ticks"] = "flee", ticks
                events.append(("fish_fled", {"fish_id": f["id"]}))
        return
    # calm → bắt như cũ
```

**Ràng buộc tương thích:**
- v2/contract: `self.ruleset_version != VERSION_V3` → `_try_catch` chạy đúng đường cũ, `alert_fish` cũ chạy, `swim` thêm điều kiện `flee` vô hại. **Golden contract/v2 phải PASS.**
- Không thêm nút input. Không bump `SAVE_VERSION`. Không sửa `runner.py`.

## Kiểm chứng

```bash
python3 -m unittest discover -s tests -p test_golden_baseline.py -v
PYTHONPATH=tests:. python3 -m unittest discover -s tests
bash .agents/skills/pre-push-check/check.sh
```

Thử tay (dựng `GatherSim` v3 với cá fixture):
- Cá `calm` + bấm `catch` trong tầm → `fish_caught`, item fresh = 100.
- Cá `warning` + bấm → `strike_miss`, cá thành `flee`, có `fish_fled`.
- Cá `flee` + bấm → `strike_miss`.
- Di chuyển vào `notice_radius` → `warning`; đứng yên `calm_ticks` tick → `calm`.
- Đứng yên khi `flee` → **không** nguôi.
- v2: cá `ca_loc` vẫn chạy chuỗi `dash` cũ.

## Rủi ro

| # | Rủi ro | Cách né |
|---|---|---|
| R1 | Đụng `alert_fish` cũ làm lệch v2 | Hàm mới riêng; `alert_fish` không sửa một dòng |
| R2 | `moving` sai vì dùng `vel` | Dùng `inp.move` |
| R3 | `strike_miss` phát trùng với `catch_missed` | v3 không phát `catch_missed` |
| R4 | Golden v3 cũ fail | Sinh lại sau khi test #5/#6 xanh |
| R5 | Coder ghim bug vào test | Soi tên test/docstring |
