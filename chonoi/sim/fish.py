"""Đàn cá buổi sáng (TICKET-02 §1.1, lát 1 của TV1).

Số liệu chỉ đọc từ `tuning.gather`. Ngẫu nhiên qua `Streams`:
`fish_init` chọn 8 điểm đầu ca, `fish_turn:<id>` đổi hướng, `fish_spawn` sinh theo lịch.
"""

import math

from ..ids import sort_by_id

_KINDS = ("ca_linh", "ca_loc", "ca_keo")


def _pairs(g):
    """36 cặp loài–vị trí, thứ tự cố định."""
    out = []
    for kind in _KINDS:
        for x in g["fish_spawn_x"]:
            for d in g["fish_spawn_depths"][kind]:
                out.append((kind, float(x), float(d)))
    return out


def initial_schools(g, streams, ids, count):
    """Đầu ca: `count` đàn ở các điểm hình học khác nhau."""
    pairs = _pairs(g)
    streams.get("fish_init").shuffle(pairs)
    seen = set()
    schools = []
    for kind, x, d in pairs:
        if (x, d) in seen:
            continue
        seen.add((x, d))
        fid = ids.new("F")
        schools.append({
            "id": fid,
            "kind": kind,
            "pos": [x, d],
            "heading_deg": streams.get(f"fish_turn:{fid}").random() * 360.0,
            "age_ticks": 0,
        })
        if len(schools) == count:
            break
    return schools


def swim(fish, g, streams):
    """Một bước bơi. Đổi hướng khi `age_ticks` đã là bội của 120 (age > 0), rồi mới di chuyển."""
    turn = int(g["fish_turn_ticks"])
    x_lo, x_hi = g["fish_x"]
    for f in sort_by_id(fish):
        step_speed = float(f.get("vision_speed", g["fish_speed"])) / 60.0
        age = int(f.get("age_ticks", 0))
        if age > 0 and age % turn == 0 and f.get("behavior") not in ("dash", "flee"):
            f["heading_deg"] = streams.get(f"fish_turn:{f['id']}").random() * 360.0
        rad = math.radians(f["heading_deg"])
        dx = step_speed * math.cos(rad)
        dd = step_speed * math.sin(rad)
        d_lo, d_hi = g["fish_depths"][f["kind"]]
        nx = f["pos"][0] + dx
        nd = f["pos"][1] + dd
        flipped = False
        if nx > x_hi:
            nx = x_hi - (nx - x_hi)
            dx = -dx
            flipped = True
        elif nx < x_lo:
            nx = x_lo + (x_lo - nx)
            dx = -dx
            flipped = True
        if nd > d_hi:
            nd = d_hi - (nd - d_hi)
            dd = -dd
            flipped = True
        elif nd < d_lo:
            nd = d_lo + (d_lo - nd)
            dd = -dd
            flipped = True
        f["pos"][0] = nx
        f["pos"][1] = nd
        if flipped and (dx != 0.0 or dd != 0.0):
            f["heading_deg"] = math.degrees(math.atan2(dd, dx)) % 360.0
        f["age_ticks"] = age + 1


def spawn_if_due(fish, g, streams, ids, phase_tick, events, player=None):
    """Tại phase_tick = 360·k (k ≥ 1), sau khi cá đã bơi: tối đa một đàn."""
    every = int(g["fish_spawn_ticks"])
    if phase_tick <= 0 or phase_tick % every != 0 or len(fish) >= int(g["fish_max"]):
        return
    clearance = float(g["fish_spawn_clearance"])
    living = [tuple(f["pos"]) for f in fish]

    def free(x, d):
        return (player is None or math.dist((x, d), player) > clearance) and all(math.dist((x, d), p) > clearance for p in living)

    available = {}
    for kind in _KINDS:
        pts = [(float(x), float(d)) for x in g["fish_spawn_x"] for d in g["fish_spawn_depths"][kind] if free(x, d)]
        if pts:
            available[kind] = sorted(pts)
    if not available:
        return
    weights = {k: float(g["fish_weights"][k]) for k in available}
    total = sum(weights.values())
    rng = streams.get("fish_spawn")
    roll = rng.random() * total
    acc = 0.0
    kind = sorted(available)[-1]
    for k in sorted(available):
        acc += weights[k]
        if roll < acc:
            kind = k
            break
    pts = available[kind]
    x, d = pts[rng.randrange(len(pts))]
    fid = ids.new("F")
    fish.append({
        "id": fid,
        "kind": kind,
        "pos": [x, d],
        "heading_deg": streams.get(f"fish_turn:{fid}").random() * 360.0,
        "age_ticks": 0,
    })
    events.append(("fish_spawned", {"id": fid, "kind": kind, "pos": [x, d]}))


def alert_fish(fish, player, config):
    """One opt-in prototype species. All timers advance in simulation ticks."""
    for item in sort_by_id(fish):
        if item["kind"] != config["kind"]:
            continue
        state = item.setdefault("behavior", "calm")
        remaining = max(0, item.get("behavior_ticks", 0) - 1)
        distance = math.dist(item["pos"], player)
        if state == "calm" and remaining == 0 and distance < config["notice_radius"]:
            state, remaining = "warning", config["warning_ticks"]
        elif state == "warning" and remaining == 0:
            state, remaining = "dash", config["dash_ticks"]
            item["heading_deg"] = math.degrees(math.atan2(
                item["pos"][1] - player[1], item["pos"][0] - player[0]))
        elif state == "dash" and remaining == 0:
            state, remaining = "calm", config["rest_ticks"]
        item["behavior"], item["behavior_ticks"] = state, remaining
        item["vision_speed"] = config["dash_speed"] if state == "dash" else config["calm_speed"]


def day1_behaviors(behaviors, mult):
    """Bộ tham số hành vi cho Ngày 1 (spec 005, US3.8): `warning_ticks`/`calm_ticks` nhân `mult`.

    Ngày 1 dạy vòng lặp nên cá kiên nhẫn hơn. Trả dict MỚI — dữ liệu gốc trong `tuning` không đổi.
    Tick là số nguyên nên cắt phần thập phân: `ca_loc.calm_ticks` 45 × 1.5 = 67.5 → 67.
    """
    m = float(mult)
    out = {}
    for kind, cfg in behaviors.items():
        scaled = dict(cfg)
        for key in ("warning_ticks", "calm_ticks"):
            scaled[key] = int(cfg[key] * m)
        out[kind] = scaled
    return out


def alert_fish_v3(fish, player, moving, behaviors, fish_speed):
    """Chuỗi `calm → warning → flee → calm` của cho-noi-v3 (spec 005, US3.1–US3.4, US3.9).

    Chỉ v3 gọi hàm này; `alert_fish` (nhánh `dash` của v2) giữ nguyên từng dòng. Tham số mỗi loài đọc
    từ `fish_behavior[kind]`, loài không khai thì bỏ qua (giữ `calm`). `moving` lấy từ `inp.move`
    (KHÔNG dùng `self.vel`: `ramp_velocity` còn dư vận tốc khi nhả phím). Đứng yên trong `warning`
    làm đồng hồ `warning_ticks` ĐỨNG LẠI và cộng `still_ticks`; đủ `calm_ticks` thì cá nguôi. `flee`
    KHÔNG nguôi dù đứng yên, hết `flee_ticks` mới về `calm`, và bơi nhanh `flee_speed_mult` lần.
    """
    for item in sort_by_id(fish):
        cfg = behaviors.get(item["kind"])
        if cfg is None:
            continue
        state = item.setdefault("behavior", "calm")
        remaining = max(0, int(item.get("behavior_ticks", 0)) - 1)
        still = int(item.get("still_ticks", 0))
        distance = math.dist(item["pos"], player)
        if state == "calm":
            if moving and distance < cfg["notice_radius"]:
                state, remaining, still = "warning", int(cfg["warning_ticks"]), 0
        elif state == "warning":
            if moving:
                still = 0
                if remaining == 0:
                    state, remaining = "flee", int(cfg["flee_ticks"])
                    item["heading_deg"] = math.degrees(math.atan2(
                        item["pos"][1] - player[1], item["pos"][0] - player[0]))
            else:
                remaining = int(item.get("behavior_ticks", 0))  # đồng hồ warning đứng lại
                still += 1
                if still >= int(cfg["calm_ticks"]):
                    state, remaining, still = "calm", 0, 0
        elif state == "flee":
            still = 0
            if remaining == 0:
                state, remaining = "calm", 0
        item["behavior"], item["behavior_ticks"], item["still_ticks"] = state, remaining, still
        base = float(item.get("fish_speed", 0)) or float(fish_speed)
        item["vision_speed"] = base * float(cfg["flee_speed_mult"]) if state == "flee" else base
