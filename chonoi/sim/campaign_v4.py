"""V4 campaign/gate owner. The wallet has exactly one mutable owner."""
import copy

from .day import DayState
from .river_v41 import prepare_river, finance_view
from .depth_v4 import (dock_receipt, exact, integer, open_context, plan_landing, require, select_appointments)
from .gather import GatherSim
from .service_v4 import ServiceV4
from .shop import ShopSim, upgrade_entry


class CampaignV4:
    v41 = False
    def __init__(self, mode, tuning, scenario, streams, ids, inventory=None, days=1):
        self.mode, self.tuning, self.streams, self.ids = mode, tuning, streams, ids
        self.ruleset_version = tuning["ruleset_version"]
        self.cfg = tuning["depth_v4"]
        self.days = days
        self.v41 = self.ruleset_version == "cho-noi-v4.1"
        self.scenario = copy.deepcopy(scenario)
        block = copy.deepcopy(scenario.get("day", {})) if mode == "day" else {"reputation":scenario.get("reputation",self.cfg["initial_rep_u"]/self.cfg["reputation_scale"])}
        block.setdefault("reputation",self.cfg["initial_rep_u"]/self.cfg["reputation_scale"])
        self.state = DayState(tuning, block)
        self.rep_u = int(round(self.state.reputation * self.cfg["reputation_scale"]))
        self.ledger = {"initial_money":self.state.money, "initial_earned":self.state.earned,
                       "revenue":dict.fromkeys(("market","regular","appointment","walkup","fallback"),0), "purchases":0,
                       "fee_applied":0, **({"maintenance_assessed":0,"maintenance_paid":0,"maintenance_shortfall":0} if self.v41 else {})}
        self.revision, self.event_seq = 0, 0
        self.receipts, self.journal, self._pending = {}, [], []
        self.done, self.reason, self.phase_changed = False, None, False
        self.day, self.featured_previous = 0, None
        self.history = []
        if self.v41:
            self.activity = {"counts":{},"milestones":{}}
        self.open_day(1, inventory)

    @property
    def money(self):
        return self.state.money

    @property
    def earned(self):
        return self.state.earned

    @property
    def reputation(self):
        return self.rep_u / self.cfg["reputation_scale"]

    @property
    def days_completed(self):
        return self.state.days_completed

    @property
    def time_left_ticks(self):
        return self.child.time_left_ticks

    def balances(self):
        return {"money":self.money,"earned":self.earned,"rep_u":self.rep_u}

    def credit(self, source, amount):
        self.state.money += amount
        self.state.earned += amount
        self.ledger["revenue"][source] += amount

    def charge_fee(self, requested):
        applied = min(self.money, requested)
        self.state.money -= applied
        self.ledger["fee_applied"] += applied
        return applied

    def change_rep(self, delta):
        self.rep_u = max(0, min(self.cfg["max_rep_u"], self.rep_u+delta))
        self.state.reputation = self.reputation

    def emit(self, name, **data):
        self.event_seq += 1
        if self.v41:
            counts = self.activity["counts"]
            counts[name] = counts.get(name,0)+1
            if name == "strike_miss":
                key = name+":"+data.get("reason","unknown")
                counts[key] = counts.get(key,0)+1
            if name == "fish_caught" or name == "ticket_settled" and data.get("status") == "served":
                self.activity["milestones"].setdefault(str(self.day)+":"+name,{"phase":self.phase,"tick":self.child.phase_tick,**copy.deepcopy(data)})
        self._pending.append(("v4_"+name, {"event_seq":self.event_seq,"day":self.day,"phase":self.phase,
                                                "phase_tick":self.child.phase_tick if hasattr(self,"child") and hasattr(self.child,"phase_tick") else 0, **data}, self.phase, self.day))

    def initial_events(self):
        result, self._pending = self._pending, []
        return result

    def open_day(self, day, inventory=None):
        self.day = day
        self.state.active_upgrades = dict(self.state.upgrades)
        self.context = open_context(self.tuning,day,self.featured_previous,self.streams,self.ids)
        self.featured_previous = self.context["featured"]
        self.appointments, self.manifest, self.receipt = [], None, None
        self.day_ledger = copy.deepcopy(self.ledger)
        self.day_rep_start = self.rep_u
        self.phase_changed = True
        if self.mode == "day":
            self.phase, self.gate = "gather", "morning"
            tuning = copy.deepcopy(self.tuning)
            for upgrade, level in self.state.active_upgrades.items():
                entry = upgrade_entry(tuning["shop"],upgrade,level) or {}
                tuning["gather"].update({k:v for k,v in entry.items() if k not in ("level","price","desc")})
            if self.v41:
                tuning = prepare_river(tuning, self.context)
            scenario = copy.deepcopy(self.scenario.get("gather",{}))
            if day > 1:
                for item in scenario.get("hold",[]):
                    if isinstance(item,dict):
                        item["id"] = self.ids.new("I")
            self.child = GatherSim(tuning,scenario,self.streams,self.ids,day=day,contract_version="1.2")
        else:
            self.phase, self.gate = "quan", "landing"
            self.child = ServiceV4(self,self.scenario, inventory if inventory is not None else self.scenario.get("stock",{}))
            for item in self.child.stock:
                self.ids.reserve(item["id"])
            self.receipt = dock_receipt(self.cfg,"practice",0,self.child.stock,self.child._units,self.ids)
        self.emit("day_opened", featured=self.context["featured"])

    def snapshot(self):
        snapshot = self.child.snapshot()
        service = self.child if self.phase == "quan" else None
        snapshot.update(day=self.day,days_completed=self.days_completed,upgrades=dict(self.state.upgrades),active_upgrades=dict(self.state.active_upgrades))
        snapshot["depth_v4"] = {"schema":self.cfg["schema"],"revision":self.revision,"gate":self.gate,
                                "demand":copy.deepcopy(self.context),"board":copy.deepcopy(self.context["board"]),
                                "appointments":copy.deepcopy(self.appointments),"dock_receipt":copy.deepcopy(self.receipt),
                                "manifest":copy.deepcopy(self.manifest),"ledger":copy.deepcopy(self.ledger),
                                "rep_u":self.rep_u,"summary":self.summary(),
                                "tickets":copy.deepcopy(service.tickets) if service else [],
                                "ownership":{iid:t["ref"] for iid,t in service.ownership().items()} if service else {},
                                "cooled_ids":list(service.cooled_ids) if service else [],
                                "walkup":copy.deepcopy(service.offer) if service else None}
        if self.v41:
            snapshot["depth_v4"]["finance"] = finance_view(self)
        if service:
            snapshot["counter"] = copy.deepcopy(service.counter)
            snapshot["depth_v4"]["interaction"] = service.interaction_hint()
        return snapshot

    def summary(self):
        revenue = sum(self.ledger["revenue"].values())
        tickets = self.child.tickets if self.phase == "quan" else self.manifest.get("tickets",[]) if self.manifest else []
        outcomes = {kind:{status:sum(t["kind"]==kind and t["status"]==status for t in tickets) for status in ("served","missed","released")} for kind in ("regular","appointment","walkup","fallback")}
        if self.manifest:
            outcomes["appointment"]["released"] += len(self.manifest["abandoned"])
        daily_revenue = {kind:amount-self.day_ledger["revenue"][kind] for kind,amount in self.ledger["revenue"].items()}
        daily_fee = self.ledger["fee_applied"]-self.day_ledger["fee_applied"]
        maintenance = self.ledger.get("maintenance_assessed",0)
        daily_maintenance = maintenance-self.day_ledger.get("maintenance_assessed",0)
        extra = {"daily_maintenance":daily_maintenance,"daily_shortfall":self.ledger.get("maintenance_shortfall",0)-self.day_ledger.get("maintenance_shortfall",0),"daily_rep_delta":self.rep_u-self.day_rep_start} if self.v41 else {}
        return {**extra,"revenue":dict(self.ledger["revenue"]),"fee_applied":self.ledger["fee_applied"],
                "net_business":revenue-self.ledger["fee_applied"]-maintenance,"bank_money":self.money,"investments":self.ledger["purchases"],"rep_u":self.rep_u,
                "outcomes":outcomes,"daily_revenue":daily_revenue,"daily_fee_applied":daily_fee,"daily_net_business":sum(daily_revenue.values())-daily_fee-daily_maintenance,
                "appointments":[{"buyer":t.get("buyer"),"status":t["status"],"dish":t["dish"],**({"timing":t.get("settlement",{}).get("timing")} if self.v41 else {})} for t in tickets if t["kind"]=="appointment"] + ([{"buyer":card["buyer"],"status":"released","dish":card["dish"]} for card in self.manifest["abandoned"]] if self.manifest else []),
                "cooked_dishes":[t["dish"] for t in tickets if t["consumed_ids"] or t.get("ready_at") is not None],
                "featured_served":sum(t["dish"]==self.context["featured"] and t["status"]=="served" for t in tickets)}

    def preview(self, payload):
        require(self.gate == "landing", "landing decision required")
        return plan_landing(self.tuning,self.context,self.appointments,self.receipt,payload,self.streams,self.ids,self.state.active_upgrades)

    def apply_command(self, command, data):
        require(isinstance(data,dict), "command data object")
        if command == "morning.start":
            exact(data,("route","appointments"),command)
            require(self.gate == "morning" and self.mode == "day", "morning gate")
            routes = self.tuning["gather"]["route_choices"]
            require(type(data["route"]) is str and data["route"] in routes, "route")
            self.appointments = select_appointments(self.context,data["appointments"],self.cfg)
            route = routes[data["route"]]
            self.child.pos = list(route["start_pos"])
            self.child.oxygen_ticks = max(0,self.child.oxygen_ticks-int(route["oxygen_cost_s"]*self.tuning["tick_hz"]))
            self.gate = None
            self.emit("morning_started", **data)
        elif command == "landing.commit":
            plan = self.preview(data)
            require(plan["ok"], "appointment/menu shortages")
            for card in plan["abandoned"]:
                fee = self.context["prices"][card["dish"]]*self.cfg["settlement"]["fee_bp"]//self.cfg["precision"]
                before = self.balances()
                applied = self.charge_fee(fee)
                self.change_rep(self.cfg["settlement"]["rep"]["appointment_failed"])
                self.emit("ticket_settled",appointment_role=card["role"],kind="appointment",status="released",reason="landing",fee_requested=fee,fee_applied=applied,before=before,after=self.balances())
            self.streams,self.ids = plan.pop("streams"),plan.pop("ids")
            self.credit("market",plan["market_credit"])
            self.receipt["traded"] = True
            self.manifest = copy.deepcopy(plan)
            self.child.install(plan)
            self.gate = None
            self.emit("manifest_committed", **copy.deepcopy(plan))
        elif command == "shop.buy":
            exact(data,("upgrade",),command)
            require(self.gate == "shop" and self.day < self.days, "shop unavailable/final day")
            uid = data["upgrade"]
            require(type(uid) is str, "upgrade id")
            level = self.state.upgrades.get(uid,0)+1
            entry = upgrade_entry(self.tuning["shop"],uid,level)
            require(entry is not None and self.money >= entry["price"], "upgrade unavailable/funds")
            self.state.money -= entry["price"]
            self.ledger["purchases"] += entry["price"]
            self.state.upgrades[uid] = level
            self.emit("upgrade_bought",upgrade=uid,level=level,price=entry["price"],effective_day=self.day+1)
        elif command == "shop.finish":
            exact(data,(),command)
            require(self.mode == "day" and self.gate == "shop", "shop gate")
            self.state.days_completed += 1
            self.history.append(self.summary())
            self.emit("day_closed",summary=self.summary())
            if self.day == self.days:
                self.done,self.reason,self.gate = True,"days_complete",None
            else:
                self.open_day(self.day+1)
        elif command == "inventory.discard":
            exact(data,("item_id",),command)
            require(self.phase == "gather" and self.gate is None, "gather running")
            require(type(data["item_id"]) is str and any(item["id"] == data["item_id"] for item in self.child.hold), "hold item")
            self.child.hold[:] = [item for item in self.child.hold if item["id"] != data["item_id"]]
            self.emit("inventory_discarded",**data)
        else:
            require(self.phase == "quan" and self.gate is None and not self.child.empty_close and not self.child.done, "service running")
            if command == "cook.start":
                exact(data,("stove","ticket"),command)
                self.child.cook_ticket(data["stove"],data["ticket"])
            elif command == "counter.take":
                exact(data,("slot",),command)
                self.child.take_slot(data["slot"])
            elif command == "ticket.release":
                exact(data,("ticket",),command)
                ticket = self.child.by_ref(data["ticket"])
                require(ticket["status"] == "pending", "pending ticket required")
                self.child.terminal(ticket,"released","released")
            elif command == "walkup.respond":
                exact(data,("accept",),command)
                self.child.respond(data["accept"])
            elif command == "service.close":
                exact(data,(),command)
                require(self.child.can_close_early(), "pending tickets")
                self.child.finish_service("closed")
                self.advance_service()
            else:
                require(False, "unsupported command")
        return {"ok":True,"command":command}

    def advance_service(self):
        if self.manifest is not None:
            self.manifest["tickets"] = copy.deepcopy(self.child.tickets)
            self.manifest["unused_raw"] = list(self.child.unused_raw)
            self.manifest["spoiled_raw"] = list(self.child.spoiled_raw)
        if self.mode == "quan":
            self.done,self.reason = True,self.child.reason
        else:
            if self.v41:
                requested = self.cfg["finance"]["maintenance"][self.day-1]
                paid = min(self.money, requested)
                self.state.money -= paid
                self.ledger["maintenance_assessed"] += requested
                self.ledger["maintenance_paid"] += paid
                self.ledger["maintenance_shortfall"] += requested-paid
                if paid < requested:
                    self.change_rep(self.cfg["finance"]["shortfall_rep"])
                self.emit("maintenance",assessed=requested,paid=paid,shortfall=requested-paid)
            self.phase,self.gate = "shop","shop"
            self.child = ShopSim(self.tuning["shop"],self.state,self.child.stock)
            self.child.phase_tick = 0
            self.phase_changed = True

    def step(self, inp):
        require(self.gate is None, "decision_required")
        self.phase_changed = False
        if inp.buy is not None:
            self.emit("unsupported_input_action",action="buy")
        if self.phase == "quan" and inp.pressed("shop_done"):
            if self.child.can_close_early():
                self.journal.append({"day":self.day,"phase":self.phase,"phase_tick":self.child.phase_tick,
                                     "command":"service.close","data":{},"action_id":f"input:{self.day}:{self.child.phase_tick}:close"})
                self.apply_command("service.close",{})
                return self.initial_events()
            self.emit("command_rejected",command="service.close",reason="pending tickets")
        events = self.child.step(inp)
        if self.phase == "gather":
            for name,data in events:
                self.emit(name,**data)
            if self.child.done:
                items = self.child.inventory_items()
                units = {item["id"]:item["u"] for item in self.child.hold}
                self.receipt = dock_receipt(self.cfg,self.child.reason,self.child.phase_tick,items,units,self.ids)
                self.emit("dock_recorded",receipt=copy.deepcopy(self.receipt))
                self.phase,self.gate = "quan","landing"
                self.child = ServiceV4(self,self.scenario.get("quan",{}),items)
                self.child._units = units
                self.phase_changed = True
        elif self.child.done:
            self.advance_service()
        return self.initial_events()
