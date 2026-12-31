"""Finite ticket service; reuses restaurant movement/collision only."""
import math

from ..ids import id_key, sort_by_id
from .depth_v4 import _allocate, quote_service, raw_quality, require
from .quan import QuanSim


class ServiceV4(QuanSim):
    # Production follows the physical food when a v4.1 plate changes recipient.
    # Arrival, customer, price and settlement remain properties of the order.
    PRODUCTION_FIELDS = ("production", "reserved_ids", "consumed_ids", "consumed_kinds",
                         "fresh_avg_u", "raw_bp", "ready_at", "shortage")

    def __init__(self, owner, scenario, inventory):
        super().__init__(owner.tuning, {"player": scenario.get("player", {}), "random_customers": False},
                         owner.streams, owner.ids, inventory=inventory, day=owner.day, active_upgrades=owner.state.active_upgrades)
        self.owner = owner
        self.cfg = owner.cfg
        self.manual_cooking = True
        self.layout_obstacles = owner.tuning["restaurant_layout"]
        self.table_footprint = self.layout_obstacles["table_footprint"]
        self.tickets = []
        self.offer = None
        self.cooled_ids = []
        self.empty_close = False
        self.reserved_tables = []
        self.unused_raw = []
        self.spoiled_raw = []

    @property
    def flexible_service(self):
        return self.owner.ruleset_version == "cho-noi-v4.1"

    @staticmethod
    def ticket_priority(ticket):
        return (ticket["kind"] != "appointment", ticket["deadline_tick"],
                ticket["arrival_tick"], id_key(ticket["id"]))

    def matching_tickets(self, dish=None, table_id=None):
        """The same eligible recipients drive both the hint and delivery."""
        dish = self.hand if dish is None else dish
        if not dish:
            return []
        return sorted((ticket for ticket in self.pending()
                       if ticket["location"] == "seated"
                       and (table_id is None or ticket.get("table_id") == table_id)
                       and ticket["dish"] == dish["dish_id"]
                       and (self.flexible_service or ticket["id"] == dish.get("ticket_id"))
                       and ticket["arrival_tick"] <= self.phase_tick < ticket["deadline_tick"]),
                      key=self.ticket_priority)

    def snapshot(self):
        result = super().snapshot()
        if self.flexible_service:
            result["serve_targets"] = [{key: ticket[key] for key in
                                       ("id", "ref", "table_id", "dish", "kind", "deadline_tick")}
                                      for ticket in self.matching_tickets()]
            for target in result["serve_targets"]:
                target["ticket_id"] = target.pop("id")
        return result

    def swap_production(self, source, recipient, reason):
        """Swap complete allocations without creating food or freeing stock twice."""
        if source is recipient:
            return
        require(self.flexible_service and source["dish"] == recipient["dish"]
                and source["status"] == recipient["status"] == "pending",
                "matching pending orders required")
        source_values = {key: source[key] for key in self.PRODUCTION_FIELDS if key in source}
        recipient_values = {key: recipient[key] for key in self.PRODUCTION_FIELDS if key in recipient}
        for ticket, values in ((source, recipient_values), (recipient, source_values)):
            for key in self.PRODUCTION_FIELDS:
                ticket.pop(key, None)
            ticket.update(values)
        remap = {source["id"]: recipient, recipient["id"]: source}
        dishes = [*(stove["dish"] for stove in self.stoves), self.hand, *self.counter["slots"]]
        for dish in dishes:
            if dish and dish.get("ticket_id") in remap:
                target = remap[dish["ticket_id"]]
                dish.update(ticket_id=target["id"], customer_id=target["customer_id"],
                            order_id=target["customer_id"])
        self.emit("dish_reassigned", source_ticket_id=source["id"],
                  ticket_id=recipient["id"], dish=recipient["dish"], reason=reason)

    def rescue_production(self, ticket):
        if not self.flexible_service or ticket["production"] not in ("cooking", "ready", "hand", "counter"):
            return
        candidates = [other for other in self.pending() if other is not ticket
                      and other["dish"] == ticket["dish"]
                      and other["production"] in ("raw", "blocked")
                      and self.phase_tick < other["deadline_tick"]]
        if candidates:
            self.swap_production(ticket, min(candidates, key=self.ticket_priority), "order_closed")

    def emit(self, name, **data):
        self.owner.emit(name, **data)

    def install(self, plan):
        self.tickets = plan["tickets"]
        for ticket in self.tickets:
            ticket["location"] = "not_arrived"
        self.reserved_tables = [ticket["table_id"] for ticket in self.tickets if ticket["kind"] == "appointment"]
        kept = set(plan["kept_ids"])
        self.stock[:] = [item for item in self.stock if item["id"] in kept]
        self._units = {iid: u for iid, u in self._units.items() if iid in kept}
        self.empty_close = plan["empty_shift"] == "close"
        self.rng, self.ids = self.owner.streams, self.owner.ids
        for item in self.stock:
            self.ids.reserve(item["id"])
        self.select_cooled()

    def pending(self):
        return [ticket for ticket in self.tickets if ticket["status"] == "pending"]

    def by_ref(self, ref):
        require(type(ref) is str, "ticket ref")
        ticket = next((ticket for ticket in self.tickets if ticket["ref"] == ref), None)
        require(ticket is not None, "unknown ticket")
        return ticket

    def ownership(self):
        return {iid: ticket for ticket in self.pending() for iid in ticket["reserved_ids"]}

    def pool(self):
        owned = self.ownership()
        return [{**item, "u": self._units[item["id"]]} for item in self.stock
                if item["id"] not in owned and self._units[item["id"]] >= self.cfg["market"]["minimum_raw_u"]]

    def can_close_early(self):
        return hasattr(self, "tickets") and not self.pending()

    def cook_ticket(self, stove_id, ref):
        ticket = self.by_ref(ref)
        stove = next((s for s in self.stoves if s["id"] == stove_id), None)
        require(stove is not None and math.dist(self.pos, stove["pos"]) <= self.t["interact_radius"], "move to stove")
        require(stove["state"] == "idle" and ticket["status"] == "pending" and ticket["production"] == "raw", "ticket/stove not available")
        reserved = set(ticket["reserved_ids"])
        items = [item for item in self.stock if item["id"] in reserved]
        require(len(items) == len(reserved) and all(self._units[item["id"]] >= self.cfg["market"]["minimum_raw_u"] for item in items), "reserved stock unavailable")
        require(ticket["kind"] == "fallback" or bool(items), "recipe unavailable")
        avg = sum(self._units[item["id"]] for item in items) // len(items) if items else 0
        ticks = self.cfg["fallback"]["cook_ticks"] if ticket["kind"] == "fallback" else int(self.menu[ticket["dish"]]["cook_s"] * self.owner.tuning["tick_hz"])
        upgrade = self.cfg["upgrades"]["stove"]
        if self.active_upgrades.get("stove") and stove_id == upgrade["id"]:
            ticks = max(1, ticks * upgrade["time_bp"] // self.cfg["precision"])
        ticket.update(production="cooking", fresh_avg_u=avg, raw_bp=raw_quality(self.cfg, avg),
                      consumed_ids=list(ticket["reserved_ids"]), consumed_kinds=[item["kind"] for item in items], reserved_ids=[])
        self.stock[:] = [item for item in self.stock if item["id"] not in reserved]
        for iid in reserved:
            self._units.pop(iid)
        dish = {"dish_id": ticket["dish"], "ticket_id": ticket["id"], "customer_id": ticket["customer_id"],
                "order_id": ticket["customer_id"], "raw_bp": ticket["raw_bp"], "fresh_avg_u": avg, "flipped": False}
        if ticket["dish"] == self.vision["fire"]["dish"]:
            dish["fire_due"] = self.phase_tick + ticks // 2
        stove.update(state="cooking", dish=dish, cook_ticks_left=ticks, ready_ticks=0)
        self.emit("cook_started", ticket_id=ticket["id"], stove=stove_id, cook_ticks=ticks, fresh_avg_u=avg)
        self.select_cooled()

    def remove_dishes(self, ticket):
        wasted = []
        for stove in self.stoves:
            if stove["dish"] and stove["dish"].get("ticket_id") == ticket["id"]:
                wasted.append(stove["id"])
                stove.update(state="idle", dish=None, cook_ticks_left=0, ready_ticks=0)
        if self.hand and self.hand.get("ticket_id") == ticket["id"]:
            self.hand = None
            wasted.append("hand")
        for slot, dish in enumerate(self.counter["slots"]):
            if dish and dish.get("ticket_id") == ticket["id"]:
                self.counter["slots"][slot] = None
                wasted.append("counter:" + str(slot))
        return wasted

    def terminal(self, ticket, status, reason, quote=None):
        if ticket["status"] != "pending":
            return
        before = self.owner.balances()
        fee_requested = 0
        if status == "served":
            self.owner.credit(ticket["kind"], quote["credit"])
            delta = quote["rep_delta"]
            ticket["production"] = "consumed"
            wasted = []
        else:
            delta = 0 if ticket["kind"] == "fallback" else self.cfg["settlement"]["rep"]["appointment_failed" if ticket["kind"] == "appointment" else "failed"]
            if ticket["kind"] == "appointment":
                fee_requested = ticket["day_price"] * self.cfg["settlement"]["fee_bp"] // self.cfg["precision"]
            self.rescue_production(ticket)
            wasted = self.remove_dishes(ticket)
            ticket["production"] = "wasted" if ticket["consumed_ids"] or wasted else "raw"
            self.customers[:] = [c for c in self.customers if c["id"] != ticket["customer_id"]]
            ticket["location"] = "left"
        applied = self.owner.charge_fee(fee_requested)
        self.owner.change_rep(delta)
        ticket.update(status=status, reserved_ids=[])
        ticket["settlement"] = {"kind":ticket["kind"],"status":status,"reason":reason,"fee_requested":fee_requested,
                                "fee_applied":applied,"before":before,"after":self.owner.balances(),"waste":wasted, **(quote or {})}
        if self.flexible_service:
            on_time = status == "served" and ticket["kind"] == "appointment" and self.phase_tick < ticket["on_time_end"]
            timing = ("on_time" if on_time else "late") if status == "served" and ticket["kind"] == "appointment" else status
            ticket["settlement"].update(
                on_time=on_time, timing=timing, dish=ticket["dish"], table_id=ticket.get("table_id"),
                rep_applied=self.owner.rep_u-before["rep_u"],
                service_ticks=max(0, self.phase_tick-ticket["arrival_tick"]))
        self.emit("ticket_settled", ticket_id=ticket["id"], **ticket["settlement"])
        self.select_cooled()

    def take_slot(self, slot):
        require(type(slot) is int and 0 <= slot < len(self.counter["slots"]), "counter slot")
        require(math.dist(self.pos, self.counter["pos"]) <= self.counter["radius"] and self.hand is None and self.counter["slots"][slot] is not None, "move to counter with empty hands")
        self.hand, self.counter["slots"][slot] = self.counter["slots"][slot], None
        self.by_ref(next(t["ref"] for t in self.tickets if t["id"] == self.hand["ticket_id"]))["production"] = "hand"
        self.emit("counter_taken", slot=slot, ticket_id=self.hand["ticket_id"])

    def interaction_hint(self):
        """Read-only UI projection of the same target used by interact_ticket."""
        nearby = self._interaction_target()
        if not nearby:
            return None
        priority, target = nearby
        ident = target['id']
        if priority == 0:
            dish = target['dish']
            if dish and not dish['flipped'] and 'fire_due' in dish and dish['fire_due'] <= self.phase_tick < dish['fire_due'] + self.vision['fire']['window_ticks']:
                return {'kind': 'turn_fish', 'target': ident}
            if target['state'] == 'ready':
                return {'kind': 'pick' if self.hand is None else 'hands_full', 'target': ident}
            return {'kind': 'cook' if target['state'] == 'idle' else 'cooking', 'target': ident}
        if priority == 2:
            if self.hand:
                return {'kind': 'counter_put' if None in self.counter['slots'] else 'counter_full', 'target': ident}
            return {'kind': 'counter_pick' if any(self.counter['slots']) else 'counter_empty', 'target': ident}
        if ident in self.dirty_tables:
            return {'kind': 'clean', 'target': ident}
        if self.hand:
            if self.flexible_service:
                matching = self.matching_tickets(table_id=ident)
                if matching:
                    return {"kind": "serve", "target": ident, "ticket_id": matching[0]["id"],
                            "ref": matching[0]["ref"]}
                destinations = self.matching_tickets()
                return {"kind": "wrong_table",
                        "target": destinations[0]["table_id"] if destinations else None}
            ticket = next((t for t in self.pending() if t['id'] == self.hand['ticket_id']), None)
            if ticket and ticket.get('table_id') == ident and ticket['location'] == 'seated':
                return {'kind': 'serve', 'target': ident}
            return {'kind': 'wrong_table', 'target': ticket.get('table_id') if ticket else None}
        return None

    def interact_ticket(self):
        nearby = self._interaction_target()
        if not nearby:
            return
        priority, target = nearby
        if priority == 0:
            dish = target["dish"]
            if dish and not dish["flipped"] and "fire_due" in dish and dish["fire_due"] <= self.phase_tick < dish["fire_due"] + self.vision["fire"]["window_ticks"]:
                dish["flipped"] = True
                self.emit("fish_turned", ticket_id=dish["ticket_id"], **({"stove": target["id"]} if self.flexible_service else {}))
            elif target["state"] == "ready" and self.hand is None:
                self.hand = dish
                target.update(state="idle", dish=None, ready_ticks=0)
                next(t for t in self.tickets if t["id"] == dish["ticket_id"])["production"] = "hand"
                self.emit("dish_picked", ticket_id=dish["ticket_id"])
            elif target["state"] == "idle":
                self.emit("cook_selection_requested", stove=target["id"])
        elif priority == 2:
            if self.hand and None in self.counter["slots"]:
                slot = self.counter["slots"].index(None)
                self.counter["slots"][slot], self.hand = self.hand, None
                dish = self.counter["slots"][slot]
                next(t for t in self.tickets if t["id"] == dish["ticket_id"])["production"] = "counter"
                self.emit("counter_placed", slot=slot, ticket_id=dish["ticket_id"])
            elif self.hand is None:
                slots = [i for i, dish in enumerate(self.counter["slots"]) if dish]
                if len(slots) == 1:
                    self.take_slot(slots[0])
        elif target["id"] in self.dirty_tables:
            self.dirty_tables.remove(target["id"])
            self.emit("table_cleaned", table_id=target["id"])
        elif self.hand:
            if self.flexible_service:
                matches = self.matching_tickets(table_id=target["id"])
                ticket = matches[0] if matches else None
            else:
                ticket = next((t for t in self.pending() if t["id"] == self.hand["ticket_id"] and t.get("table_id") == target["id"] and t["location"] == "seated"), None)
            if ticket and ticket["arrival_tick"] <= self.phase_tick < ticket["deadline_tick"]:
                options = {"rep_u": self.owner.rep_u} if self.flexible_service else {}
                quote = quote_service(self.cfg, ticket, self.phase_tick, self.hand["raw_bp"], self.hand["ready_at"], self.hand["flipped"], **options)
                if self.flexible_service:
                    source = next(t for t in self.pending() if t["id"] == self.hand["ticket_id"])
                    self.swap_production(source, ticket, "delivered")
                self.terminal(ticket, "served", "delivered", quote)
                ticket["location"] = "eating"
                customer = next(c for c in self.customers if c["id"] == ticket["customer_id"])
                customer.update(state="eating", order_status="served", eat_ticks_left=self.cfg["service"][ticket["kind"]]["eat"])
                self.hand = None
            elif self.flexible_service:
                self.emit("serve_rejected", reason="no_matching_order", table_id=target["id"],
                          dish=self.hand["dish_id"], targets=[t["table_id"] for t in self.matching_tickets()])

    def select_cooled(self):
        owned = self.ownership()
        threshold = self.cfg["market"]["minimum_raw_u"]
        def priority(item):
            ticket = owned.get(item["id"])
            return (0 if ticket and ticket["kind"] == "appointment" else 1 if ticket else 2, ticket["arrival_tick"] if ticket else math.inf, -self._units[item["id"]], id_key(item["id"]))
        cooler = self.cfg["upgrades"]["cooler"]
        self.cooled_ids = [item["id"] for item in sorted(self.stock, key=priority) if self._units[item["id"]] >= threshold][:cooler["slots"]] if self.active_upgrades.get("cooler") else []

    def decay_and_replace(self):
        self.select_cooled()
        threshold = self.cfg["market"]["minimum_raw_u"]
        cooler = self.cfg["upgrades"]["cooler"]
        for item in sort_by_id(self.stock):
            iid, decay = item["id"], self._decay_units
            if iid in self.cooled_ids:
                decay = self.phase_tick * decay * cooler["decay_bp"] // self.cfg["precision"] - (self.phase_tick-1) * decay * cooler["decay_bp"] // self.cfg["precision"]
            previous = self._units[iid]
            self._units[iid] = max(0, previous-decay)
            item["fresh"] = self._units[iid] / self.cfg["fresh_scale"]
            if previous >= threshold > self._units[iid]:
                self.spoiled_raw.append(iid)
                self.emit("raw_spoiled", item_id=iid)
        for ticket in sorted(self.pending(), key=lambda t: (t["kind"] != "appointment", t["arrival_tick"], id_key(t["id"]))):
            if ticket["production"] not in ("raw", "blocked"):
                continue
            good = [iid for iid in ticket["reserved_ids"] if self._units.get(iid, 0) >= threshold]
            if len(good) == len(ticket["reserved_ids"]) and ticket["production"] == "raw":
                continue
            recipe = dict(self.menu[ticket["dish"]]["recipe"])
            for item in self.stock:
                if item["id"] in good:
                    recipe[item["kind"]] -= 1
            selected, missing = _allocate(recipe, self.pool())
            previous_status = ticket["production"]
            ticket["reserved_ids"] = good
            ticket["shortage"] = missing
            if missing:
                ticket["production"] = "blocked"
                if previous_status != "blocked":
                    self.emit("reserve_blocked", ticket_id=ticket["id"], shortage=missing)
            else:
                ticket["reserved_ids"] += selected
                ticket["production"] = "raw"
                self.emit("reserve_replaced", ticket_id=ticket["id"], ids=selected)

    def seat(self):
        occupied = {c["table_id"] for c in self.customers}
        waiting = sorted((t for t in self.pending() if t["location"] == "queued"), key=lambda t:(t["kind"] != "appointment", t["arrival_tick"], id_key(t["id"])))
        for ticket in waiting:
            available = [tb["id"] for tb in self.tables if tb["id"] not in occupied and tb["id"] not in self.dirty_tables and (tb["id"] == ticket.get("table_id") if ticket["kind"] == "appointment" else tb["id"] not in self.reserved_tables)]
            if not available:
                continue
            table = min(available, key=id_key)
            ticket.update(table_id=table, location="seated")
            if ticket["kind"] != "appointment" and self.active_upgrades.get("seat") and table == self.cfg["upgrades"]["seat"]["id"]:
                ticket["deadline_tick"] = min(ticket["arrival_tick"]+self.cfg["service"][ticket["kind"]]["patience"]+self.cfg["upgrades"]["seat"]["patience_ticks"], self.cfg["max_ticks"])
            occupied.add(table)
            self.customers.append({"id":ticket["customer_id"], "ticket_id":ticket["id"], "table_id":table,
                                   "dish_id":ticket["dish"], "customer_type":"hen" if ticket["kind"] == "appointment" else "di_cho",
                                   "guest_id":ticket.get("buyer"), "state":"waiting", "order_status":"assigned",
                                   "patience_ticks_left":ticket["deadline_tick"]-self.phase_tick,
                                   "eat_ticks_left":0, "order_tick":ticket["arrival_tick"], "reserved":[]})

    def make_offer(self):
        used = {dish: sum(t["dish"] == dish for t in self.tickets) for dish in self.owner.context["prices"]}
        candidates = [dish for dish in sorted(used) if used[dish] < self.owner.context["caps"][dish] and not _allocate(self.menu[dish]["recipe"], self.pool())[1]]
        if not candidates:
            self.emit("walkup_skipped", reason="no_free_recipe_or_cap")
            self.offer = {"status":"skipped"}
            return
        if self.flexible_service:
            rumors = set(self.owner.context.get("rumors", []))
            weight = self.cfg["walkup"]["rumor_weight"]
            pool = [dish for dish in candidates for _ in range(weight if dish in rumors else 1)]
            dish = self.owner.streams.get("v41_walkup").choice(pool)
        else:
            dish = self.owner.streams.get("v4_walkup").choice(candidates)
        self.offer = {"id":self.owner.ids.new("O"), "dish":dish, "status":"offered", "expires":self.phase_tick+self.cfg["walkup"]["offer_duration"], "price":self.owner.context["prices"][dish]}
        self.emit("walkup_offered", **self.offer)

    def respond(self, accept):
        require(type(accept) is bool, "walkup accept boolean")
        require(self.offer and self.offer["status"] == "offered" and self.phase_tick < self.offer["expires"], "offer expired")
        if accept:
            dish = self.offer["dish"]
            require(sum(t["dish"] == dish for t in self.tickets) < self.owner.context["caps"][dish], "demand exhausted")
            selected, missing = _allocate(self.menu[dish]["recipe"], self.pool())
            require(not missing, "walkup stock unavailable")
            ticket = {"id":self.owner.ids.new("K"),"customer_id":self.owner.ids.new("C"),"ref":"walkup:1","kind":"walkup","dish":dish,
                      "status":"pending","production":"raw","reserved_ids":selected,"consumed_ids":[],"consumed_kinds":[],
                      "day_price":self.offer["price"],"arrival_tick":self.phase_tick,
                      "deadline_tick":min(self.phase_tick+self.cfg["service"]["walkup"]["patience"],self.cfg["max_ticks"]),"location":"queued"}
            if self.flexible_service:
                ticket["featured"] = dish == self.owner.context["featured"]
            self.tickets.append(ticket)
            self.emit("ticket_arrived", ticket_id=ticket["id"])
            self.seat()
        self.offer["status"] = "accepted" if accept else "refused"
        self.emit("walkup_responded", accept=accept, offer_id=self.offer["id"])
        self.select_cooled()

    def finish_service(self, reason):
        for ticket in sorted(self.pending(), key=lambda t:(t["arrival_tick"],id_key(t["id"]))):
            self.terminal(ticket, "missed", reason)
        self.unused_raw = [item["id"] for item in sort_by_id(self.stock) if self._units[item["id"]] >= self.cfg["market"]["minimum_raw_u"]]
        self.done, self.reason = True, reason
        self.emit("service_closed", reason=reason, unused_raw=self.unused_raw, spoiled_raw=self.spoiled_raw)

    def step(self, inp):
        self.phase_tick += 1
        self.time_left_ticks = max(0, self.time_left_ticks-1)
        if self.empty_close or self.phase_tick >= self.cfg["max_ticks"]:
            self.finish_service("empty" if self.empty_close else "closing")
            return []
        self.decay_and_replace()
        if self.offer and self.offer["status"] == "offered" and self.phase_tick >= self.offer["expires"]:
            self.offer["status"] = "expired"
            self.emit("walkup_expired", offer_id=self.offer["id"])
        for ticket in sorted(self.pending(), key=lambda t:(t["arrival_tick"],id_key(t["id"]))):
            if self.phase_tick >= ticket["deadline_tick"]:
                self.terminal(ticket, "missed", "deadline")
            elif self.flexible_service and self.phase_tick == ticket["deadline_tick"] - self.cfg["service"]["warning_ticks"]:
                self.emit("ticket_warning", ticket_id=ticket["id"], table_id=ticket.get("table_id"),
                          ticks_left=self.cfg["service"]["warning_ticks"], kind=ticket["kind"], dish=ticket["dish"])
        for stove in self.stoves:
            if stove["state"] == "cooking":
                if self.flexible_service and stove["dish"].get("fire_due") == self.phase_tick:
                    self.emit("flip_window_opened", stove=stove["id"], ticket_id=stove["dish"]["ticket_id"],
                              window_ticks=self.vision["fire"]["window_ticks"])
                stove["cook_ticks_left"] -= 1
                if stove["cook_ticks_left"] == 0:
                    stove["state"] = "ready"
                    stove["dish"]["ready_at"] = self.phase_tick
                    ticket = next(t for t in self.tickets if t["id"] == stove["dish"]["ticket_id"])
                    ticket.update(production="ready", ready_at=self.phase_tick)
                    self.emit("cook_ready", ticket_id=ticket["id"],
                              **({"stove": stove["id"], "dish": ticket["dish"]} if self.flexible_service else {}))
            elif stove["state"] == "ready":
                stove["ready_ticks"] += 1
        for customer in list(self.customers):
            if customer["state"] == "eating":
                customer["eat_ticks_left"] -= 1
                if customer["eat_ticks_left"] <= 0:
                    self.customers.remove(customer)
                    self.dirty_tables.add(customer["table_id"])
                    next(t for t in self.tickets if t["id"] == customer["ticket_id"])["location"] = "left"
                    self.emit("customer_left", customer_id=customer["id"], reason="ate")
            else:
                customer["patience_ticks_left"] -= 1
        self._move(inp)
        if inp.pressed("interact"):
            self.interact_ticket()
        self.seat()
        for ticket in sorted(self.pending(), key=lambda t:(t["kind"] != "appointment", t["arrival_tick"],id_key(t["id"]))):
            if ticket["arrival_tick"] == self.phase_tick and ticket["location"] == "not_arrived":
                ticket["location"] = "queued"
                self.emit("ticket_arrived", ticket_id=ticket["id"])
        self.seat()
        if self.owner.day >= self.cfg["walkup"]["from_day"] and self.phase_tick == self.cfg["walkup"]["offer_tick"]:
            self.make_offer()
        return []
