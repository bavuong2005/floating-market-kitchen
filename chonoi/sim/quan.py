"""Buổi tối — Mở Quán. KHUNG: đi lại, chặn biên, đồng hồ, kho nạp từ file/scenario.

TV3 (PRD-0 mục E + F, lát 3): vòng đời khách — đến theo lịch, chọn món nấu được từ nguyên liệu
còn khả dụng, giữ chỗ nguyên liệu, kiên nhẫn, bỏ đi (customer_left), no_dish, đóng cửa (quan_end).
Phase 2 (TICKET-02, T230): `plan_dishes` lọc món khách được gọi theo kế hoạch Ngày (DaySim truyền
qua `_kwargs_for`); None = không hạn chế (chạy quan độc lập giữ nguyên hành vi Phase 1).
Phase 3 (TICKET-03, v1.2): kho cá thể {id, kind, fresh} — hao tươi 1 đơn vị/tick (0.25/s, kẹp 0),
spoiled đúng 1 lần khi vượt ngưỡng; giữ chỗ theo ID cá thể (tươi nhất, hòa id_key); phần giữ ươn
nhả & thử giữ lại đúng 1 lần, thiếu -> unfulfillable. Nội bộ dùng số nguyên fresh_units
(240 đơn vị/điểm) để so ngưỡng 30 không sai số dấu phẩy động.
TV4 (lát 4): interact tại bếp/bàn (cook_started, dish_ready, dish_picked, served),
                  ăn xong trả tiền (paid), boa, uy tín theo sự kiện phục vụ.
"""

import math

from ..errors import BadInput
from ..ids import id_key, sort_by_id
from ..rulesets import VERSION_V3
from .ramp import ramp_velocity

TICK = 60.0


class QuanSim:
    # 1 điểm tươi = 240 đơn vị nguyên: gather -2/tick (0.5/s), quán -1/tick (0.25/s).
    FRESH_SCALE = 240

    mode = "quan"
    phase = "quan"
    # Thuộc tính LỚP: hồ sơ checkpoint cũ (chưa có khóa này) vẫn đọc được, không AttributeError.
    ruleset_version = None

    def __init__(self, tuning, scenario, streams, ids, inventory=None, plan_dishes=None, order_style=None,
                 day=1, active_upgrades=None):
        t = tuning["quan"]
        self.t = t
        self.menu = tuning["menu"]
        self.vision = tuning.get("vision")
        self.ruleset_version = tuning.get("ruleset_version")
        self.day_number = day
        self.active_upgrades = dict(active_upgrades or {})
        self.guests_seen = set()
        self.selected_menu = None
        self.freshness = tuning.get("freshness")
        self.plan_dishes = set(plan_dishes) if plan_dishes is not None else None
        self.fallback_dish_id = t.get("fallback_dish")
        self.fallback_enabled = bool(t.get("allow_fallback", False) and self.fallback_dish_id)
        self.fallback_dish = self.fallback_dish_id if self.fallback_enabled else None
        self.fallback_used = False
        self.no_dish_reported = False
        self.order_style = order_style
        self.manual_cooking = False
        self.table_footprint = None
        self.layout_obstacles = None
        self.require_table_cleanup = False
        self.dirty_tables = set()
        self.counter = None
        if self.vision:
            self.require_table_cleanup = True
            counter = self.vision.get("counter")
            if counter:
                self.counter = {"id": "QUAY", **counter, "slots": [None] * counter["slots"]}
        self.special_order = None
        self.table_patience_bonus = {}
        self.rng = streams
        self.ids = ids
        p = scenario.get("player", {})
        self.pos = list(p.get("pos", t["start_pos"]))
        self.vel = [float(c) for c in p.get("vel", [0.0, 0.0])]
        self._tgt = None
        self._ramp_left = 0
        # kho: --inventory HOẶC scenario.stock (cả hai -> cli đã báo mã 2).
        # v1.2: mảng cá thể {id, kind, fresh}; v1.0/v1.1: object đếm theo loại.
        stock = inventory if inventory is not None else scenario.get("stock", {})
        if self.vision and isinstance(stock, dict):
            stock = [{"id": ids.new("I"), "kind": kind, "fresh": tuning["freshness"]["initial"]}
                     for kind in sorted(stock) for _ in range(stock[kind])]
        self._item_mode = isinstance(stock, list)
        self.stock = [dict(item) for item in stock] if self._item_mode else dict(stock)
        self._units = {}
        # hao tươi quán: quan_decay_per_s / 60 tick/s, quy ra đơn vị nguyên (0.25/s = 1 đơn vị/tick)
        rate = (self.freshness or {}).get("quan_decay_per_s", 0.25)
        self._decay_units = max(0, int(round(rate * self.FRESH_SCALE / 60)))
        if self._item_mode:
            lo, hi = 0, 100 * self.FRESH_SCALE
            for item in self.stock:
                units = int(round(float(item.get("fresh", 0)) * self.FRESH_SCALE))
                self._units[item["id"]] = max(lo, min(units, hi))
                item["fresh"] = self._units[item["id"]] / self.FRESH_SCALE
        self.hand = scenario.get("hand")
        self.time_left_ticks = scenario.get("time_left_ticks", int(round(t["duration_s"] * 60)))
        self.reputation = scenario.get("reputation", t["reputation_initial"])
        self.random_customers = scenario.get("random_customers", True)
        self.phase_tick = 0
        self.stoves = [dict(s, state=s.get("state", "idle"), dish=s.get("dish"),
                            cook_ticks_left=s.get("cook_ticks_left", 0), ready_ticks=s.get("ready_ticks", 0))
                       for s in self._merge(t["stoves"], scenario.get("stoves", []))]
        self.tables = self._merge(t["tables"], scenario.get("tables", []))
        # Khách dựng sẵn: điền mặc định theo PRD-0 mục D, rồi suy ra reserved còn thiếu.
        self.customers = []
        for e in scenario.get("customers", []):
            c = dict(e)
            c.setdefault("state", "waiting")
            c.setdefault("order_tick", 0)
            c.setdefault("order_status", "reserved")
            c.setdefault("patience_ticks_left", int(round(t["patience_s"] * TICK)))
            c.setdefault("eat_ticks_left", 0)
            if self._item_mode:
                c["reserved"] = list(c.get("reserved") or [])  # v1.2: mảng id cá thể
            else:
                c["reserved"] = dict(c.get("reserved") or {})
            c.setdefault("base_price", None)
            c.setdefault("tip", None)
            self.customers.append(c)
        # reserved mà thiếu giữ chỗ -> suy ra, ưu tiên theo (order_tick, table_id).
        if self._item_mode:
            known = {it["id"] for it in self.stock}
            for c in self.customers:
                unknown = [iid for iid in c["reserved"] if iid not in known]
                if unknown:
                    raise BadInput(f"đơn {c['id']}: reserved trỏ cá thể không có trong kho: {unknown}")
            for c in sorted((c for c in self.customers
                             if c["order_status"] == "reserved" and not c["reserved"]),
                            key=lambda c: (c["order_tick"], id_key(c["table_id"]))):
                picked = self._pick_freshest(self.menu[c["dish_id"]].get("recipe", {}),
                                             exclude=self._held_ids(except_order=c))
                if picked is None:
                    raise BadInput(f"không đủ cá thể tươi để giữ chỗ cho đơn {c['id']} ({c['dish_id']})")
                c["reserved"] = picked
        else:
            for c in sorted((c for c in self.customers
                             if c["order_status"] == "reserved" and not c["reserved"]),
                            key=lambda c: (c["order_tick"], id_key(c["table_id"]))):
                c["reserved"] = dict(self.menu[c["dish_id"]]["recipe"])
        for e in self.customers:
            ids.reserve(e["id"])
        self.money = 0
        self.earned = 0
        self.shift_earned = 0
        self.done = False
        self.reason = None

    def can_close_early(self):
        if not self.fallback_enabled or self.customers or any(stove["state"] != "idle" for stove in self.stoves):
            return False
        if self.dirty_tables:
            return False
        if self.counter and (self.hand or any(self.counter["slots"])):
            return False
        if self.special_order and self.special_order["status"] == "waiting":
            return False
        if self.phase_tick < self.t["first_customer_tick"]:
            return False
        available = self._available()
        return not any(
            dish != self.fallback_dish
            and (self.plan_dishes is None or dish in self.plan_dishes)
            and all(available.get(kind, 0) >= count for kind, count in recipe.get("recipe", {}).items())
            for dish, recipe in self.menu.items()
        )

    @staticmethod
    def _merge(defaults, updates):
        by_id = {d["id"]: dict(d) for d in defaults}
        for u in updates:
            if u["id"] not in by_id:
                from ..errors import BadInput
                raise BadInput(f"id bếp/bàn không tồn tại: {u['id']}")
            by_id[u["id"]].update(u)
        return sort_by_id(list(by_id.values()))

    def snapshot(self) -> dict:
        occupied = {c["table_id"]: c["id"] for c in self.customers}
        if self._item_mode:  # v1.2: reserved là mảng id, xuất sắp theo id
            customers = []
            for c in sort_by_id(self.customers):
                c = dict(c)
                if isinstance(c.get("reserved"), list):
                    c["reserved"] = sorted(c["reserved"], key=id_key)
                customers.append(c)
        else:
            customers = sort_by_id(self.customers)
        s = {
            "player": {"pos": self.pos},
            "can_close_early": self.can_close_early(),
            **({"boat": {**self.tide, "delivered": len(self.boat_tray)}} if hasattr(self, "boat_tray") else {}),
            "stock": (sort_by_id(self.stock) if isinstance(self.stock, list)
                      else {k: self.stock[k] for k in sorted(self.stock) if self.stock[k] > 0}),
            "hand": self.hand,
            "stoves": [{k: s.get(k) for k in ("id", "pos", "state", "dish", "cook_ticks_left", "ready_ticks")}
                       for s in self.stoves],
            "tables": [{"id": tb["id"], "pos": tb["pos"], "customer_id": occupied.get(tb["id"]),
                        **({"dirty": tb["id"] in self.dirty_tables} if self.require_table_cleanup else {})}
                       for tb in self.tables],
            "customers": customers,
        }
        if self.ruleset_version == VERSION_V3:
            s.update(self._snapshot_v3())
        return s

    def _snapshot_v3(self) -> dict:
        """Trường snapshot CHỈ của v3 (bước 1: chưa có trường nào; `customer_type` chèn ở bước 5)."""
        return {}

    # Vòng tick chọn bếp/bàn và đơn hợp lệ trước khi gọi các hàm này.
    # Mỗi thao tác trả (tên sự kiện, dữ liệu) hoặc None nếu không thực hiện được.
    def start_cooking(self, stove, customer, *, base_price=None):
        """Nấu đơn reserved do vòng tick chọn theo order_tick rồi ID bàn.

        Bên gọi cập nhật trạng thái đơn và giải phóng phần giữ chỗ sau
        cook_started. Hàm này trừ kho thực đúng lúc món bắt đầu nấu.
        Với kho cá thể, bên gọi tính base_price theo các nguyên liệu đã giữ.
        """
        dish_id = customer["dish_id"]
        recipe = self.menu.get(dish_id)
        if stove["state"] != "idle" or recipe is None:
            return None
        ingredients = recipe["recipe"]
        dish = {"dish_id": dish_id, "order_id": customer["id"],
                "base_price": recipe["price"] if base_price is None else base_price}
        cook_ticks = max(1, round(recipe["cook_s"] * TICK))
        if self.vision:
            stove_upgrade = self.vision["stove"]
            if self.active_upgrades.get("stove") and stove["id"] == stove_upgrade["id"]:
                cook_ticks = max(1, round(cook_ticks * stove_upgrade["time_ratio"]))
            fire = self.vision["fire"]
            if dish_id == fire["dish"]:
                dish["fire_due"] = self.phase_tick + round(cook_ticks * fire["fraction"])
        if isinstance(self.stock, list):
            if self.freshness is None or base_price is None:
                return None
            items = self._reserved_ingredients(customer, ingredients)
            if items is None:
                return None
            used_ids = {item["id"] for item in items}
            self.stock[:] = [item for item in self.stock if item["id"] not in used_ids]
            dish["base_price"] = base_price
            event_items = {"items": [dict(item) for item in items]}
        else:
            if any(self.stock.get(kind, 0) < quantity for kind, quantity in ingredients.items()):
                return None
            for kind, quantity in ingredients.items():
                self.stock[kind] -= quantity
            event_items = {}
        stove.update(state="cooking", dish=dish, cook_ticks_left=cook_ticks, ready_ticks=0)
        return "cook_started", {"stove_id": stove["id"], **dish, **event_items}

    def _reserved_order_for(self, dish_id):
        return min((c for c in self.customers
                    if c["dish_id"] == dish_id and c["order_status"] == "reserved"),
                   key=lambda c: (c["order_tick"], id_key(c["table_id"])), default=None)

    def cooking_menu(self):
        available = self._available()
        waiting_by_dish = {}
        for customer in self.customers:
            if customer["order_status"] == "reserved":
                dish = customer["dish_id"]
                waiting_by_dish[dish] = waiting_by_dish.get(dish, 0) + 1
        menu = {}
        for dish_id, info in self.menu.items():
            if self.selected_menu is not None and dish_id not in self.selected_menu and dish_id != self.fallback_dish_id:
                continue
            waiting = waiting_by_dish.get(dish_id, 0)
            if dish_id == self.fallback_dish_id and not waiting:
                continue
            dish_available = available
            if self.special_order and self.special_order["status"] == "waiting" and self.special_order["dish"] == dish_id:
                dish_available = self._available(include_special=True)
            counts = {k: n if waiting else dish_available.get(k, 0) for k, n in info["recipe"].items()}
            menu[dish_id] = {**info, "can_cook": all(counts[k] >= n for k, n in info["recipe"].items()),
                             "available": counts, "waiting": waiting}
        return menu

    def menu_options(self):
        available = self._available(include_special=True)
        return {dish: {**info, "portions": min(
            (available.get(kind, 0) // count for kind, count in info["recipe"].items()), default=0)}
            for dish, info in self.menu.items() if dish != self.fallback_dish_id}

    def select_menu(self, dishes):
        if not self.vision or not isinstance(dishes, list) or not dishes or any(not isinstance(d, str) for d in dishes):
            raise ValueError("Chọn ít nhất một món có trong kho.")
        if len(dishes) != len(set(dishes)) or len(dishes) > self.vision["menu_slots"]:
            raise ValueError("Thực đơn có món trùng hoặc quá số ô.")
        options = self.menu_options()
        if any(dish not in options or options[dish]["portions"] < 1 for dish in dishes):
            raise ValueError("Một món trong thực đơn chưa đủ nguyên liệu.")
        if self.special_order and self.special_order["status"] == "waiting" and self.special_order["dish"] not in dishes:
            raise ValueError("Hãy giữ món hẹn trong thực đơn hoặc bỏ hẹn trước.")
        self.selected_menu = list(dishes)
        self.plan_dishes = set(dishes)

    def ready_age(self, dish):
        return self.phase_tick - dish.get("ready_at", self.phase_tick)

    def service_action(self):
        if self._at_boat():
            return {"kind": "boat_serve", "target": "Dì Sáu"}
        nearby = self._interaction_target()
        if nearby is None:
            return None
        priority, target = nearby
        ident = target["id"]
        if priority == 2:
            slots = target["slots"]
            if self.hand:
                return {"kind": "counter_put" if None in slots else "counter_full", "target": ident}
            if any(slots):
                return {"kind": "counter_pick", "target": ident}
            return None
        if priority == 0:
            if self.vision and target["state"] == "cooking" and target["dish"].get("fire_due") is not None:
                due = target["dish"]["fire_due"]
                if due <= self.phase_tick <= due + self.vision["fire"]["window_ticks"] and not target["dish"].get("flipped"):
                    return {"kind": "turn_fish", "target": ident}
            if target["state"] == "idle":
                return {"kind": "cook", "target": ident}
            if target["state"] == "ready" and self.hand is None:
                return {"kind": "pick", "target": ident}
        elif ident in self.dirty_tables:
            return {"kind": "clean", "target": ident}
        elif self.hand:
            order = next((c for c in self.customers if c["id"] == self.hand.get("order_id")), None)
            if order:
                return {"kind": "serve" if order["table_id"] == ident else "wrong_table", "target": order["table_id"]}
        return None

    def nearby_idle_stove(self):
        target = self._interaction_target()
        if target and target[0] == 0 and target[1]["state"] == "idle":
            return target[1]["id"]
        return None

    def nearby_dirty_table(self):
        target = self._interaction_target()
        if target and target[0] == 1 and target[1]["id"] in self.dirty_tables:
            return target[1]["id"]
        return None

    def cook_choice(self, stove_id, dish_id):
        if self.nearby_idle_stove() != stove_id:
            raise ValueError("Hãy đứng cạnh bếp trống.")
        info = self.cooking_menu().get(dish_id)
        if not info or not info["can_cook"]:
            raise ValueError("Món này chưa đủ nguyên liệu.")
        customer = self._reserved_order_for(dish_id)
        order = customer
        if order is None:
            recipe = info["recipe"]
            reserved = self._pick_freshest(recipe, exclude=self._held_ids()) if self._item_mode else recipe
            order = {"id": None, "dish_id": dish_id, "reserved": reserved}
        stove = next(s for s in self.stoves if s["id"] == stove_id)
        event = self.start_cooking(stove, order, base_price=info["price"])
        if event is None:
            raise ValueError("Không thể nấu món này.")
        if customer is not None:
            customer.update(order_status="assigned", reserved=[] if self._item_mode else {})
        self.manual_cooking = True
        return event

    def _reserved_ingredients(self, customer, recipe):
        reserved = customer.get("reserved")
        if not isinstance(reserved, list) or len(reserved) != len(set(reserved)):
            return None
        stock_by_id = {item["id"]: item for item in self.stock}
        items = []
        counts = {}
        threshold = self.freshness["spoiled_below"]
        for item_id in reserved:
            item = stock_by_id.get(item_id)
            if item is None or item["fresh"] < threshold:
                return None
            kind = item["kind"]
            counts[kind] = counts.get(kind, 0) + 1
            items.append(item)
        if counts != recipe:
            return None
        return sorted(sort_by_id(items), key=lambda item: item["kind"])

    def finish_cooking(self, stove):
        """Đổi trạng thái khi vòng tick đã đếm thời gian nấu về 0."""
        if stove["state"] != "cooking" or stove["cook_ticks_left"] != 0 or stove["dish"] is None:
            return None
        stove.update(state="ready", ready_ticks=0)
        if self.vision:
            stove["dish"]["ready_at"] = self.phase_tick
        return "dish_ready", {"stove_id": stove["id"], **stove["dish"]}

    def pick_dish(self, stove):
        """Bưng một món chín nếu tay đang trống."""
        if self.hand is not None or stove["state"] != "ready" or stove["dish"] is None:
            return None
        self.hand = stove["dish"]
        stove.update(state="idle", dish=None, cook_ticks_left=0, ready_ticks=0)
        return "dish_picked", {"stove_id": stove["id"], **self.hand}

    def serve_dish(self, table, customer):
        """Giao món cho đúng đơn. Bên gọi chuyển khách sang trạng thái ăn."""
        dish = self.hand
        if not isinstance(dish, dict) or customer["table_id"] != table["id"]:
            return None
        if dish.get("order_id") != customer["id"] or dish.get("dish_id") != customer["dish_id"]:
            return None
        self.hand = None
        return "served", {"table_id": table["id"], **dish}

    def step(self, inp):
        events = []
        self.phase_tick += 1
        self.time_left_ticks = max(0, self.time_left_ticks - 1)
        for c in self.customers:  # (a) đồng hồ và timer: kiên nhẫn chỉ giảm khi còn đang chờ
            if c["state"] == "waiting":
                c["patience_ticks_left"] = max(0, c["patience_ticks_left"] - 1)
            elif c["state"] == "eating":
                c["eat_ticks_left"] = max(0, c["eat_ticks_left"] - 1)
        if self._item_mode:  # (b) hao tươi kho thô, phát hết spoiled theo id rồi (c) giữ chỗ bị ươn
            spoiled = self._decay_stock(events)
            self._re_reserve_spoiled(spoiled)
        for stove in self.stoves:
            if stove["state"] == "ready":
                stove["ready_ticks"] += 1
            elif stove["state"] == "cooking":
                stove["cook_ticks_left"] = max(0, stove["cook_ticks_left"] - 1)
                event = self.finish_cooking(stove)
                if event:
                    events.append(event)
        self._move(inp)
        if inp.pressed("interact"):
            event = self._interact()
            if event:
                events.append(event)
        self._pay_customers(events)
        self._customers_leave(events)  # (e) patience / closing, theo id_key(table_id)
        self._spawn_customer(events)   # (f) còn giờ: khách thường theo lịch
        if self.time_left_ticks <= 0:
            self.done = True
            self.reason = "time"
            events.append(("quan_end", {"reason": "time", "money": self.money, "earned": self.earned,
                                        "shift_earned": self.shift_earned, "reputation": self.reputation}))
        return events

    def _interaction_target(self):
        targets = []
        for priority, entities in enumerate((self.stoves, self.tables)):
            for entity in entities:
                distance = math.dist(self.pos, entity["pos"])
                if distance <= self.t["interact_radius"]:
                    targets.append((distance, priority, entity))
        if self.counter:
            distance = math.dist(self.pos, self.counter["pos"])
            if distance <= self.counter["radius"]:
                targets.append((distance, 2, self.counter))
        if not targets:
            return None
        _, priority, target = min(targets, key=lambda t: (t[0], t[1], id_key(t[2]["id"])))
        return priority, target

    def _at_boat(self):
        return (hasattr(self, "boat_tray") and self.tide["arrival"] <= self.phase_tick < self.tide["departure"]
                and len(self.boat_tray) < self.tide["portions"]
                and sum((a-b)**2 for a,b in zip(self.pos, self.tide["boat_pos"])) <= 1.5**2)

    def _interact(self):
        if self._at_boat():
            if not self.hand or self.hand.get("order_id") or self.hand["dish_id"] != self.tide["dish"]:
                return None
            self.boat_tray.append(self.hand)
            self.hand = None
            if len(self.boat_tray) == self.tide["portions"]:
                amount = self.tide["reward"]
                self.money += amount
                self.earned += amount
                self.shift_earned += amount
                return "boat_paid", {"amount": amount, "dish": self.tide["dish"], "portions": len(self.boat_tray)}
            return "boat_loaded", {"portions": len(self.boat_tray)}
        nearby = self._interaction_target()
        if nearby is None:
            return None
        priority, target = nearby
        if priority == 2:
            slots = target["slots"]
            if self.hand is not None and None in slots:
                slot = slots.index(None)
                dish = self.hand
                slots[slot], self.hand = dish, None
                return "counter_placed", {**dish, "slot": slot}
            occupied = [slot for slot, dish in enumerate(slots) if dish]
            if self.hand is None and len(occupied) == 1:
                return self.take_counter_dish(occupied[0])
            return None
        if priority == 0:
            if self.vision and target["state"] == "cooking" and target["dish"].get("fire_due") is not None:
                due = target["dish"]["fire_due"]
                if due <= self.phase_tick <= due + self.vision["fire"]["window_ticks"] and not target["dish"].get("flipped"):
                    target["dish"]["flipped"] = True
                    return "fish_turned", {"stove_id": target["id"]}
            if target["state"] == "ready":
                return self.pick_dish(target)
            if target["state"] != "idle":
                return None
            if self.manual_cooking:
                return None
            orders = (c for c in self.customers if c["order_status"] == "reserved")
            customer = min(orders, key=lambda c: (c["order_tick"], id_key(c["table_id"])), default=None)
            if customer is None:
                return None
            event = self.start_cooking(target, customer)
            if event:
                customer.update(order_status="assigned", reserved=[] if isinstance(self.stock, list) else {})
            return event
        if target["id"] in self.dirty_tables:
            self.dirty_tables.remove(target["id"])
            return "table_cleaned", {"table_id": target["id"]}
        for customer in self.customers:
            if customer["table_id"] != target["id"] or customer["order_status"] != "assigned":
                continue
            event = self.serve_dish(target, customer)
            if event:
                price = event[1]["base_price"]
                threshold = self.t["patience_s"] * TICK * self.t["tip_min_patience_ratio"]
                tip = math.floor(price * self.t["tip_rate"]) if customer["patience_ticks_left"] >= threshold else 0
                if self.vision:
                    if self.ready_age(event[1]) > self.vision["quality"]["warm_ticks"]:
                        tip = math.floor(tip * self.vision["quality"]["cold_tip_ratio"])
                    if event[1].get("flipped"):
                        tip += self.vision["fire"]["bonus"]
                customer.update(state="eating", order_status="served", base_price=price, tip=tip,
                                eat_ticks_left=round(self.t["eat_s"] * TICK))
            return event
        return None

    def take_counter_dish(self, slot):
        nearby = self._interaction_target()
        if (not nearby or nearby[0] != 2 or self.hand is not None or type(slot) is not int
                or not 0 <= slot < len(self.counter["slots"]) or not self.counter["slots"][slot]):
            raise ValueError("Hãy tới quầy với tay trống và chọn ô có món.")
        self.hand, self.counter["slots"][slot] = self.counter["slots"][slot], None
        return "counter_picked", {**self.hand, "slot": slot}

    def _pay_customers(self, events):
        for customer in sorted(self.customers, key=lambda c: id_key(c["table_id"])):
            if customer["state"] != "eating" or (self.time_left_ticks > 0 and customer["eat_ticks_left"] > 0):
                continue
            price, tip = customer["base_price"], customer["tip"]
            bonus = customer.get("special_bonus", 0)
            amount = price + tip + bonus
            self.money += amount
            self.earned += amount
            self.shift_earned += amount
            if tip > 0:
                self.reputation = min(self.t["reputation_max"], self.reputation + self.t["tip_reputation"])
            events.append(("paid", {"order_id": customer["id"], "table_id": customer["table_id"],
                                    "dish_id": customer["dish_id"], "base_price": price, "tip": tip,
                                    "money": self.money, "reputation": self.reputation,
                                    **({"special_bonus": bonus} if customer.get("special_order") else {}),
                                    **({"guest_id": customer["guest_id"], "guest_name": customer["guest_name"]}
                                       if customer.get("guest_id") else {})}))
            if customer.get("special_order"):
                self.special_order["status"] = "completed"
            if self.require_table_cleanup:
                self.dirty_tables.add(customer["table_id"])
            self.customers.remove(customer)

    def _available(self, include_special=False) -> dict:
        """Nguyên liệu khả dụng mỗi loại: kho trừ phần khách đang giữ (v1.2: chỉ cá thể còn tươi)."""
        if self._item_mode:
            avail, held = {}, self._held_ids()
            threshold = self._threshold_units()
            for item in self.stock:
                if item["id"] in held or self._units[item["id"]] < threshold:
                    continue  # hàng ươn không dùng nấu, không tính là "nấu được"
                avail[item["kind"]] = avail.get(item["kind"], 0) + 1
        else:
            avail = dict(self.stock)
            for c in self.customers:
                for k, n in c.get("reserved", {}).items():
                    avail[k] = avail.get(k, 0) - n
        if self.special_order and self.special_order["status"] == "waiting" and not include_special:
            dish = self.special_order["dish"]
            prepared = [stove["dish"] for stove in self.stoves] + [self.hand]
            if self.counter:
                prepared += self.counter["slots"]
            if not any(isinstance(item, dict) and item["dish_id"] == dish and item.get("order_id") is None for item in prepared):
                for kind, count in self.menu[dish]["recipe"].items():
                    avail[kind] = max(0, avail.get(kind, 0) - count)
        return avail

    # --- freshness v1.2 (đơn vị nguyên: 240 đơn vị = 1 điểm tươi) -----------------
    def _threshold_units(self):
        below = (self.freshness or {}).get("spoiled_below", 30)
        return int(round(below * self.FRESH_SCALE))

    def _decay_stock(self, events):
        """(b) Hao `quan_decay_per_s` (mặc định 0.25/s = 1 đơn vị nguyên/tick) kể cả hàng đang giữ;
        kẹp đáy 0. Cá thể đi từ >= ngưỡng xuống < ngưỡng -> spoiled đúng một lần; nhiều cá thể
        cùng vượt ngưỡng phát theo thứ tự id (id_key)."""
        threshold = self._threshold_units()
        spoiled = []
        cooled = set()
        if self.vision and self.active_upgrades.get("cooler"):
            cooled = {item["id"] for item in sort_by_id(self.stock)[:self.vision["cooler"]["slots"]]}
        for item in self.stock:
            iid = item["id"]
            prev = self._units[iid]
            decay = self._decay_units
            if iid in cooled:
                ratio = self.vision["cooler"]["decay_ratio"]
                # Fixed-point cadence preserves fractional rates without float drift.
                decay = math.floor(self.phase_tick * decay * ratio) - math.floor((self.phase_tick - 1) * decay * ratio)
            units = max(0, prev - decay)
            self._units[iid] = units
            item["fresh"] = units / self.FRESH_SCALE
            if prev >= threshold > units:
                spoiled.append(item)
        spoiled.sort(key=lambda it: id_key(it["id"]))
        for item in spoiled:
            events.append(("spoiled", {"item_id": item["id"], "kind": item["kind"], "location": "stock"}))
        return [item["id"] for item in spoiled]

    def _held_ids(self, except_order=None) -> set:
        """Các id cá thể đang bị đơn khác giữ (v1.2)."""
        held = set()
        for c in self.customers:
            if c is except_order:
                continue
            reserved = c.get("reserved")
            if isinstance(reserved, list):
                held.update(reserved)
        return held

    def _pick_freshest(self, recipe, exclude=()):
        """Chọn cá thể tươi nhất từng loại (hòa id_key) đủ công thức; thiếu -> None. Trả mảng id."""
        threshold = self._threshold_units()
        candidates = sorted((item for item in self.stock
                             if item["id"] not in exclude and self._units[item["id"]] >= threshold),
                            key=lambda item: (-self._units[item["id"]], id_key(item["id"])))
        counts, picked = {}, []
        for item in candidates:
            kind = item["kind"]
            if counts.get(kind, 0) < recipe.get(kind, 0):
                counts[kind] = counts.get(kind, 0) + 1
                picked.append(item["id"])
        if all(counts.get(kind, 0) >= n for kind, n in recipe.items()):
            return picked
        return None

    def _re_reserve_spoiled(self, spoiled_ids):
        """(c) Đơn reserved chứa cá thể vừa ươn: nhả toàn bộ, thử giữ lại đúng một lần
        theo (order_tick, id_key(table_id)); thiếu -> unfulfillable, khách chờ tới hạn."""
        if not spoiled_ids:
            return
        spoiled = set(spoiled_ids)
        affected = sorted((c for c in self.customers
                           if c["order_status"] == "reserved"
                           and isinstance(c.get("reserved"), list) and spoiled & set(c["reserved"])),
                          key=lambda c: (c["order_tick"], id_key(c["table_id"])))
        for c in affected:
            c["reserved"] = []
            picked = self._pick_freshest(self.menu[c["dish_id"]].get("recipe", {}),
                                         exclude=self._held_ids(except_order=c))
            if picked is None:
                c["order_status"] = "unfulfillable"
            else:
                c["reserved"] = picked

    def _release_dishes(self, order_id):
        """Khách bỏ đi: hủy món của đơn đang ở bếp/tay để TV4 không xử lý đơn ma."""
        for s in self.stoves:
            if s.get("dish") and order_id in (s["dish"].get("order_id"), s["dish"].get("customer_id")):
                s["state"], s["dish"], s["cook_ticks_left"], s["ready_ticks"] = "idle", None, 0, 0
        if self.hand and order_id in (self.hand.get("order_id"), self.hand.get("customer_id")):
            self.hand = None
        if self.counter:
            for slot, dish in enumerate(self.counter["slots"]):
                if dish and dish.get("order_id") == order_id:
                    self.counter["slots"][slot] = None

    def _customers_leave(self, events):
        """Còn giờ: khách waiting hết kiên nhẫn rời bàn (trừ uy tín). Hết giờ: cả quán đóng cửa."""
        if self.time_left_ticks > 0:
            leaving = [c for c in self.customers if c["state"] == "waiting" and c["patience_ticks_left"] <= 0]
            reason, penalty = "patience", True
        else:
            leaving = [c for c in self.customers if c["state"] == "waiting"]
            reason, penalty = "closing", False
        leaving.sort(key=lambda c: id_key(c["table_id"]))
        for c in leaving:
            self.customers.remove(c)
            self._release_dishes(c["id"])
            if c.get("special_order"):
                self.special_order["status"] = "missed"
            if penalty:
                self.reputation = max(self.t["reputation_min"],
                                      min(self.t["reputation_max"],
                                          self.reputation + self.t["left_reputation_delta"]))
            events.append(("customer_left", {"order_id": c["id"], "table_id": c["table_id"],
                                             "reason": reason, "reputation": self.reputation}))

    def _spawn_customer(self, events):
        """Khách mới theo lịch: bàn trống có id nhỏ nhất, chọn đều một món đủ nguyên liệu."""
        if self.time_left_ticks <= 0 or not self.random_customers:
            return
        first = self.t["first_customer_tick"]
        interval = int(round(self.t["customer_interval_s"] * TICK))
        due = self.phase_tick == first or (self.phase_tick > first and (self.phase_tick - first) % interval == 0)
        if not due:
            return
        occupied = {c["table_id"] for c in self.customers}
        free = sorted((tb["id"] for tb in self.tables
                       if tb["id"] not in occupied and tb["id"] not in self.dirty_tables), key=id_key)
        if not free:
            return
        avail = self._available(include_special=True)
        prepared = {}
        counter_dishes = self.counter["slots"] if self.counter else []
        boat_portions = 0
        if (hasattr(self, "boat_tray") and self.phase_tick < self.tide["departure"]
                and self.tide["dish"] in (self.selected_menu or [])):
            boat_portions = self.tide["portions"] - len(self.boat_tray)
        for dish in [*(s["dish"] for s in self.stoves), self.hand, *counter_dishes]:
            if self.manual_cooking and isinstance(dish, dict) and dish.get("order_id") is None:
                if boat_portions and dish["dish_id"] == self.tide["dish"]:
                    boat_portions -= 1
                    continue
                prepared.setdefault(dish["dish_id"], dish)
        if boat_portions:
            for kind, n in self.menu[self.tide["dish"]]["recipe"].items():
                avail[kind] = max(0, avail.get(kind, 0) - n * boat_portions)
        dishes = sorted(
            d for d, info in self.menu.items()
            if d != self.fallback_dish_id
            if (self.plan_dishes is None or d in self.plan_dishes)
            and all(avail.get(k, 0) >= n for k, n in info.get("recipe", {}).items()))
        special = self.special_order if self.special_order and self.special_order["status"] == "waiting" else None
        special_dish = special["dish"] if special else None
        if special_dish and special_dish not in dishes and special_dish not in prepared:
            special["status"] = "missing"
            special_dish = None
        if special_dish:
            dishes = [special_dish]
        elif prepared:
            # A prepared portion can be sold even after it used the last ingredients.
            dishes = sorted(prepared)
        guest = None
        if self.vision and not special_dish:
            guest = next((item for item in self.vision["guests"]
                          if item["from_day"] <= self.day_number and item["id"] not in self.guests_seen
                          and item["dish"] in dishes), None)
            if guest:
                dishes = [guest["dish"]]
        if not dishes:
            if self.fallback_dish and not self.fallback_used and self.fallback_dish in self.menu:
                dish_id = self.fallback_dish
                self.fallback_used = True
            else:
                if not self.no_dish_reported:
                    events.append(("no_dish", {}))
                    self.no_dish_reported = True
                return
        else:
            if self.order_style == "quick":
                dish_id = min(dishes, key=lambda dish: (self.menu[dish]["cook_s"], dish))
            elif self.order_style == "profit":
                dish_id = max(dishes, key=lambda dish: (self.menu[dish]["price"], -self.menu[dish]["cook_s"], dish))
            else:
                dish_id = self.rng.get("customer_dish").choice(dishes)
        order_id = self.ids.new("C")
        prepared_dish = prepared.get(dish_id)
        if prepared_dish is not None:
            prepared_dish["order_id"] = order_id
            reserved = [] if self._item_mode else {}
        elif self._item_mode:  # giữ ngay các cá thể tươi nhất (hòa id_key)
            reserved = self._pick_freshest(self.menu[dish_id].get("recipe", {}), exclude=self._held_ids())
            if reserved is None:  # phòng hộ: _available đã lọc tươi nên hiếm khi vào đây
                events.append(("no_dish", {}))
                return
        else:
            reserved = dict(self.menu[dish_id]["recipe"])
        self.customers.append({
            "id": order_id, "table_id": free[0], "dish_id": dish_id, "order_tick": self.phase_tick,
            "state": "waiting", "order_status": "assigned" if prepared_dish is not None else "reserved",
            "patience_ticks_left": round((self.t["patience_s"] + self.table_patience_bonus.get(free[0], 0)) * TICK),
            "eat_ticks_left": 0, "reserved": reserved,
            "base_price": None, "tip": None,
            **({"guest_id": guest["id"], "guest_name": guest["name"], "guest_sprite": guest["sprite"]} if guest else {}),
            **({"special_order": True, "special_bonus": special["bonus"]} if special_dish else {}),
        })
        if special_dish:
            special["status"] = "serving"
        if guest:
            self.guests_seen.add(guest["id"])
            self.customers[-1]["patience_ticks_left"] += round(guest["patience_bonus_s"] * TICK)
        if self.vision:
            self.customers[-1]["patience_max_ticks"] = self.customers[-1]["patience_ticks_left"]
        events.append(("customer_arrived", {"order_id": order_id, "table_id": free[0], "dish_id": dish_id,
                                           **({"special_order": True} if special_dish else {})}))

    def _solid_boxes(self):
        """Danh sách hộp va chạm (center_x, center_z, half_w, half_d) cho chế độ chơi trực tiếp.
        Chỉ kích hoạt khi live.py nạp restaurant-layout.json; headless mặc định không đổi hành vi."""
        boxes = []
        if self.table_footprint:
            hw, hd = self.table_footprint["half_width"], self.table_footprint["half_depth"]
            for table in self.tables:
                boxes.append((table["pos"][0], table["pos"][1], hw, hd))
        layout = self.layout_obstacles
        if not layout:
            return boxes
        stove_fp = layout.get("stove_footprint")
        if stove_fp:
            hw, hd = stove_fp["half_width"], stove_fp["half_depth"]
            for stove in self.stoves:
                boxes.append((stove["pos"][0], stove["pos"][1], hw, hd))
        counter_fp = layout.get("counter_footprint")
        if counter_fp and self.counter:
            boxes.append((self.counter["pos"][0], self.counter["pos"][1],
                          counter_fp["half_width"], counter_fp["half_depth"]))
        for obs in layout.get("static_obstacles", ()):
            req = obs.get("requires_upgrade")
            if req and not self.active_upgrades.get(req):
                continue
            boxes.append((obs["pos"][0], obs["pos"][1], obs["half_width"], obs["half_depth"]))
        return boxes

    def _move(self, inp):
        speed = self.t["walk_speed"]
        mx, mz = inp.move
        self.vel = ramp_velocity(self, (mx * speed, mz * speed), int(self.t.get("ramp_max_ticks", 6)))
        b = self.t["bounds"]
        boxes = self._solid_boxes()
        margin = (self.layout_obstacles or {}).get("wall_margin") or {}
        for i, axis in enumerate(("x", "z")):
            start = self.pos[i]
            end = start + self.vel[i] / TICK
            for bx, bz, hw, hd in boxes:
                center = (bx, bz)
                halves = (hw, hd)
                if abs(self.pos[1 - i] - center[1 - i]) >= halves[1 - i] - 1e-6:
                    continue
                near, far = center[i] - halves[i], center[i] + halves[i]
                if start <= near + 1e-6 and end > near:
                    end = near
                    self.vel[i] = 0.0
                elif start >= far - 1e-6 and end < far:
                    end = far
                    self.vel[i] = 0.0
                elif near + 1e-6 < start < far - 1e-6 and near < end < far:
                    # Phòng chống kẹt khi vô tình lọt hẳn vào trong vật cản: đẩy êm ra cạnh gần nhất
                    end = near if abs(end - near) <= abs(far - end) else far
                    self.vel[i] = 0.0
            self.pos[i] = end
            lo = b[axis][0] + margin.get(f"{axis}_min", 0.0)
            hi = b[axis][1] - margin.get(f"{axis}_max", 0.0)
            if self.pos[i] <= lo:
                self.pos[i], self.vel[i] = lo, max(0.0, self.vel[i])
            elif self.pos[i] >= hi:
                self.pos[i], self.vel[i] = hi, min(0.0, self.vel[i])
