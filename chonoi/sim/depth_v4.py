"""V4 data, day context and pure landing transaction planning.

No live clock, UI state or legacy market/commitment helpers participate here.
Preview owns private copies of Streams/IdAllocator and returns staged state.
"""

import copy
import json
import math

from ..errors import BadInput
from ..ids import id_key


class CommandSyntax(BadInput):
    status = 400


def require(condition, message):
    if not condition:
        raise BadInput("v4: " + message)


def integer(value, low=0, high=None):
    return type(value) is int and value >= low and (high is None or value <= high)


def exact(value, fields, label):
    if not isinstance(value, dict) or set(value) != set(fields):
        raise CommandSyntax(label + ": invalid fields")


def validate_command(command, data):
    fields = {"morning.start":("route","appointments"),"landing.commit":("servings","sell","abandon_appointments","empty_shift"),
              "cook.start":("stove","ticket"),"counter.take":("slot",),"inventory.discard":("item_id",),
              "ticket.release":("ticket",),"walkup.respond":("accept",),"service.close":(),
              "shop.buy":("upgrade",),"shop.finish":()}
    if type(command) is not str or command not in fields:
        raise CommandSyntax("unknown command")
    exact(data,fields[command],command)
    for key in ("route","stove","ticket","item_id","upgrade"):
        if key in data and (type(data[key]) is not str or not data[key]):
            raise CommandSyntax(key + " must be a nonempty string")
    if "slot" in data and not integer(data["slot"],0,1):
        raise CommandSyntax("slot must be integer 0 or 1")
    if "accept" in data and type(data["accept"]) is not bool:
        raise CommandSyntax("accept must be boolean")
    for key in ("appointments","abandon_appointments"):
        if key in data and (not isinstance(data[key],list) or not all(type(role) is str for role in data[key]) or len(data[key]) != len(set(data[key]))):
            raise CommandSyntax(key + " must contain unique role strings")
    if command == "landing.commit":
        if not isinstance(data["servings"],list) or not isinstance(data["sell"],dict):
            raise CommandSyntax("servings/sell containers")
        dishes = []
        for entry in data["servings"]:
            exact(entry,("dish","count"),"serving")
            if type(entry["dish"]) is not str or not integer(entry["count"],1):
                raise CommandSyntax("serving dish/count")
            dishes.append(entry["dish"])
        if len(dishes) != len(set(dishes)) or not all(type(kind) is str and integer(count) for kind,count in data["sell"].items()):
            raise CommandSyntax("duplicate dish or invalid sell quantities")
        if data["empty_shift"] not in (None,"porridge","close"):
            raise CommandSyntax("empty_shift")


def strict_json(text):
    def pairs(entries):
        result = {}
        for key, value in entries:
            require(key not in result, "duplicate JSON key: " + key)
            result[key] = value
        return result

    def constant(value):
        raise BadInput("v4: nonfinite JSON number: " + value)

    try:
        result = json.loads(text, object_pairs_hook=pairs, parse_constant=constant)
        def finite(value):
            if isinstance(value, float):
                require(math.isfinite(value), "nonfinite JSON number")
            elif isinstance(value, dict):
                for child in value.values():
                    finite(child)
            elif isinstance(value, list):
                for child in value:
                    finite(child)
        finite(result)
        return result
    except (ValueError, TypeError) as exc:
        raise BadInput("v4: invalid JSON") from exc


def validate_config(features, tuning, layout):
    """Reject malformed v4 tuning before a simulation or output is created."""
    try:
        json.dumps(features, allow_nan=False)
        cfg = features["depth_v4"]
        def integers(value):
            if isinstance(value,dict):
                for key,child in value.items():
                    if key in ("no_deposit","no_rep"):
                        require(type(child) is bool,"boolean flag")
                    else:
                        integers(child)
            elif isinstance(value,list):
                for child in value:
                    integers(child)
            elif isinstance(value,(int,float)):
                require(type(value) is int,"v4 numeric data must be integer")
        integers(cfg)
        require(features["fish_per_catch"] == 1 and type(features["fish_per_catch"]) is int, "fish_per_catch")
        require(cfg["schema"] == 1 and type(cfg["schema"]) is int, "schema")
        for name in ("precision", "fresh_scale", "max_ticks", "max_rep_u", "reputation_scale"):
            require(integer(cfg[name], 1), name)
        require(integer(cfg["initial_rep_u"], 0, cfg["max_rep_u"]), "initial reputation")
        menu = tuning["menu"]
        kinds = {kind for dish in menu.values() for kind in dish["recipe"]}
        tables = {table["id"] for table in tuning["quan"]["tables"]}
        stoves = {stove["id"] for stove in tuning["quan"]["stoves"]}
        days = cfg["campaign"]["days"]
        require(set(days) == set(map(str, range(1, 6))), "five campaign days required")
        demand = cfg["demand"]
        require(demand["board_roles"] == ["safe", "opportunity"], "board roles")
        require(integer(demand["featured_from_day"], 2, 5), "featured day")
        require(integer(demand["extra_cap"]), "extra cap")
        require(integer(demand["featured_bp"], 1), "featured bp")
        require(len(set(demand["fallback_order"])) == len(demand["fallback_order"]), "board order duplicates")
        require(set(demand["fallback_order"]) <= set(menu), "board dish")
        for day, block in days.items():
            budget = block["budget"]
            require(integer(budget, 1, 7), "budget")
            require(integer(block["max_dishes"], 1, min(4 if cfg.get("edition") == "4.1" else 3, budget)), "max dishes")
            require(integer(block["max_appointments"], 0, min(2, budget)), "max appointments")
            caps = block["caps"]
            require(isinstance(caps, dict) and caps and set(caps) <= set(menu), "caps dishes")
            require(all(integer(cap) for cap in caps.values()), "caps integers")
            opened = {dish for dish, cap in caps.items() if cap}
            safe = demand["safe_odd"] if int(day) % 2 else demand["safe_even"]
            require(safe in opened and safe in demand["buyers"], "safe dish missing")
            require(any(dish in opened - {safe} for dish in demand["fallback_order"]), "two board dishes required")
            for dish in opened:
                require(menu[dish]["recipe"] and all(integer(n, 1) for n in menu[dish]["recipe"].values()), "opened recipe")
                require(integer(menu[dish]["price"], 1), "dish price")
        schedule = cfg["schedule"]
        grid = schedule["grid"]
        require(isinstance(grid, list) and len(grid) == 7 and all(integer(t, 1, cfg["max_ticks"]-1) for t in grid), "schedule grid")
        require(grid == sorted(set(grid)), "schedule must increase")
        appt = schedule["appointment_ticks"]
        require(len(appt) == 2 and len(set(appt)) == 2 and all(type(t) is int and t in grid for t in appt), "appointment slots")
        reserved = schedule["reserved_tables"]
        require(len(reserved) == 2 and len(set(reserved)) == 2 and set(reserved) <= tables, "reserved tables")
        require(integer(schedule["max_total_tickets"], 8, 8), "queue capacity")
        market = cfg["market"]
        require(integer(market["arrival_ticks"], 0) and integer(market["departure_ticks"], 1, cfg["max_ticks"]), "market ticks")
        require(market["arrival_ticks"] < market["departure_ticks"], "market window")
        require(integer(market["minimum_raw_u"], 1, tuning["freshness"]["initial"] * cfg["fresh_scale"]), "freshness minimum")
        require(set(market["price"]) == kinds and all(integer(p, 1) for p in market["price"].values()), "market prices")
        for kind in ("regular", "appointment", "walkup", "fallback"):
            profile = cfg["service"][kind]
            require(integer(profile["patience"], 1, cfg["max_ticks"]) and integer(profile["eat"], 1), "service timers")
            require(integer(profile["tip_bp"]), "tip bp")
        require(integer(cfg["service"]["on_time_ticks"], 1, cfg["service"]["appointment"]["patience"]), "on time window")
        raw, cooked = cfg["quality"]["raw"], cfg["quality"]["cooked"]
        for rows, descending in ((raw, True), (cooked, False)):
            require(isinstance(rows, list) and len(rows) >= 2, "quality rows")
            require(all(isinstance(row, list) and len(row) == 2 and integer(row[0]) and integer(row[1], 1) for row in rows), "quality values")
            thresholds = [row[0] for row in rows]
            require(thresholds == sorted(set(thresholds), reverse=descending), "quality thresholds")
            require(all(rows[i][1] >= rows[i+1][1] for i in range(len(rows)-1)), "quality multipliers")
        require(raw[-1][0] == market["minimum_raw_u"] and cooked[0][0] == 0, "quality coverage")
        settlement = cfg["settlement"]
        require(all(integer(n, 1) for n in settlement["service_bp"].values()), "service bp")
        require(integer(settlement["fee_bp"]) and integer(settlement["flip_bonus"]), "settlement amounts")
        require(all(type(n) is int for n in settlement["rep"].values()), "rep deltas")
        require(settlement["no_deposit"] is True, "no deposit")
        walkup = cfg["walkup"]
        require(integer(walkup["from_day"], 2, 5) and integer(walkup["offer_tick"], 1) and integer(walkup["offer_duration"], 1), "walkup window")
        require(walkup["offer_tick"] + walkup["offer_duration"] < cfg["max_ticks"] and type(walkup["max_offers"]) is int and walkup["max_offers"] == 1, "one walkup before closing")
        upgrades = cfg["upgrades"]
        require(upgrades["seat"]["id"] in tables and integer(upgrades["seat"]["patience_ticks"]), "seat upgrade")
        require(upgrades["stove"]["id"] in stoves and integer(upgrades["stove"]["time_bp"], 1, cfg["precision"]), "stove upgrade")
        require(integer(upgrades["cooler"]["slots"], 1) and integer(upgrades["cooler"]["decay_bp"], 1, cfg["precision"]), "cooler upgrade")
        require(set(upgrades["catalog"]) == {"basket", "cooler", "stove", "seat", "oxygen", "hp"}, "upgrade catalog")
        for catalog in upgrades["catalog"].values():
            require(isinstance(catalog, list) and catalog, "upgrade levels")
            require([entry["level"] for entry in catalog] == list(range(1, len(catalog)+1)), "upgrade order")
            require(all(integer(entry["price"], 1) and type(entry["level"]) is int for entry in catalog), "upgrade prices")
        fallback = cfg["fallback"]
        require(fallback["dish"] in menu and not menu[fallback["dish"]]["recipe"], "fallback recipe")
        require(integer(fallback["count"],1,1) and fallback["no_rep"] is True,"one fallback without rep")
        require(integer(cfg["score"]["rep_multiplier"],1),"score multiplier")
        require(integer(fallback["arrival"], 1, cfg["max_ticks"]-1) and integer(fallback["cook_ticks"], 1) and integer(fallback["price"], 1), "fallback values")
        require(layout["table_footprint"] and layout["stove_footprint"] and layout["static_obstacles"], "restaurant layout")
        exact(features["gather_overrides"],("oxygen_refill_per_tick",),"gather overrides")
        require(integer(features["gather_overrides"]["oxygen_refill_per_tick"],1),"oxygen refill")
        require(set(features["fish_behavior"]) == set(tuning["gather"]["fish_yield"]),"fish behavior coverage")
        for kind, behavior in features["fish_behavior"].items():
            exact(behavior,("notice_radius","warning_ticks","calm_ticks","flee_ticks","flee_speed_mult"),"fish behavior")
            require(kind in tuning["gather"]["fish_yield"], "fish kind")
            require(all(type(v) in (int, float) and math.isfinite(v) and v > 0 for v in behavior.values()), "fish tuning")
        exact(features["strike"],("noise_radius","noise_flee_ticks","day1_patience_mult","fresh_calm"),"strike")
        require(all(type(v) in (int,float) and math.isfinite(v) and v>0 for v in features["strike"].values()),"strike values")
        require(features["vision"]["dialogue"] == cfg["persistence"]["dialogue"], "story mapping")
    except (KeyError, TypeError, IndexError, AttributeError, ValueError) as exc:
        raise BadInput("v4: missing or malformed configuration") from exc


def open_context(tuning, day, previous_featured, streams, ids):
    cfg = tuning["depth_v4"]
    require(integer(day, 1, 5), "invalid day")
    context = copy.deepcopy(cfg["campaign"]["days"][str(day)])
    demand = cfg["demand"]
    opened = sorted(dish for dish, cap in context["caps"].items() if cap)
    featured = None
    if day >= demand["featured_from_day"]:
        featured = streams.get("v4_demand").choice([dish for dish in opened if dish != previous_featured])
        context["caps"][featured] += demand["extra_cap"]
    context.update(day=day, featured=featured)
    context["prices"] = {dish: tuning["menu"][dish]["price"] * (demand["featured_bp"] if dish == featured else cfg["precision"]) // cfg["precision"] for dish in opened}
    safe = demand["safe_odd"] if day % 2 else demand["safe_even"]
    opportunity = featured if featured and featured != safe else next(dish for dish in demand["fallback_order"] if dish in opened and dish != safe)
    buyer = demand["buyers"][safe]
    other = next(value for value in demand["buyers"].values() if value != buyer)
    context["board"] = [{"id": ids.new("A"), "role": role, "dish": dish, "buyer": person} for role, dish, person in (("safe", safe, buyer), ("opportunity", opportunity, other))]
    context["menu"] = {dish: copy.deepcopy(tuning["menu"][dish]) for dish in opened}
    gather = tuning["gather"]
    context["ingredient_hints"] = {kind:({"spawn_x":list(gather["fish_spawn_x"]),"spawn_depths":list(depths),"guaranteed":False}) for kind,depths in gather["fish_spawn_depths"].items()}
    for node in gather["nodes"]:
        context["ingredient_hints"].setdefault(node["kind"],{"nodes":[]})["nodes"].append({"id":node["id"],"pos":list(node["pos"])})
    if cfg.get("edition") == "4.1":
        from .river_v41 import forecast
        context["river"] = forecast(tuning, day, streams)
        choices = list(opened)
        streams.get("v41_rumor").shuffle(choices)
        context["rumors"] = choices[:cfg["walkup"]["rumor_size"]] if day >= cfg["walkup"]["from_day"] else []
        context["rumor"] = list(context["rumors"])
        for kind, hint in context["ingredient_hints"].items():
            if "spawn_depths" in hint:
                hint["guaranteed"] = True
        event = context["river"]
        if "species" in event:
            context["ingredient_hints"][event["species"]]["spawn_depths"] = list(event["spawns"])
        if day == 1:
            context["ingredient_hints"][cfg["river"]["starter"]["kind"]]["starter"] = copy.deepcopy(cfg["river"]["starter"])
        if event["boat"]:
            b = event["boat"]
            b["hint"] = f"Dì Sáu mua thêm {b['bonus_each']} tiền mỗi cá kèo, tối đa {b['count']} con bán dư trong giờ ghe ghé."
    return context


def select_appointments(context, roles, cfg):
    require(isinstance(roles, list) and all(type(role) is str for role in roles), "appointment list")
    require(len(roles) == len(set(roles)) and len(roles) <= context["max_appointments"], "appointment limit")
    board = {card["role"]: card for card in context["board"]}
    require(all(role in board for role in roles), "unknown appointment role")
    return [{**copy.deepcopy(board[role]), "arrival_tick": cfg["schedule"]["appointment_ticks"][i], "table_id": cfg["schedule"]["reserved_tables"][i]} for i, role in enumerate(roles)]


def dock_receipt(cfg, reason, tick, items, units, ids):
    market = cfg["market"]
    state = "not_arrived" if tick < market["arrival_ticks"] else "open" if tick < market["departure_ticks"] else "departed"
    return {"id": ids.new("D"), "reason": reason, "phase_tick": tick, "market_state": state,
            "can_sell": reason == "docked" and state == "open", "prices": dict(market["price"]),
            "items": [{"id": item["id"], "kind": item["kind"], "u": units[item["id"]]} for item in sorted(items, key=lambda item: id_key(item["id"]))], "traded": False}


def _allocate(recipe, pool):
    selected, shortage = [], {}
    for kind, count in sorted(recipe.items()):
        candidates = sorted((item for item in pool if item["kind"] == kind), key=lambda item: (-item["u"], id_key(item["id"])))
        if len(candidates) < count:
            shortage[kind] = count - len(candidates)
        selected.extend(item["id"] for item in candidates[:count])
    return ([], shortage) if shortage else (selected, {})


def plan_landing(tuning, context, appointments, receipt, payload, streams, ids, active_upgrades=None):
    """Return a complete staged manifest without mutating any argument.

    Validation errors raise BadInput. A valid but infeasible recipe returns
    shortages with ok=False and publishes nothing.
    """
    cfg = tuning["depth_v4"]
    exact(payload, ("servings", "sell", "abandon_appointments", "empty_shift"), "landing")
    servings, sell, abandoned = payload["servings"], payload["sell"], payload["abandon_appointments"]
    require(isinstance(servings, list), "servings array")
    counts = {}
    for entry in servings:
        exact(entry, ("dish", "count"), "serving")
        dish, count = entry["dish"], entry["count"]
        require(type(dish) is str and dish in context["prices"] and dish not in counts, "unknown/duplicate dish")
        require(integer(count, 1, context["caps"][dish]), "serving count/cap")
        counts[dish] = count
    require(len(counts) <= context["max_dishes"] and sum(counts.values()) <= context["budget"], "batch budget")
    require(isinstance(sell, dict) and all(kind in cfg["market"]["price"] and integer(n) for kind, n in sell.items()), "sell quantities")
    require(receipt["can_sell"] or not any(sell.values()), "market unavailable")
    require(isinstance(abandoned, list) and all(type(role) is str for role in abandoned), "abandon array")
    require(len(abandoned) == len(set(abandoned)) and set(abandoned) <= {card["role"] for card in appointments}, "unknown/duplicate abandonment")
    require(payload["empty_shift"] in (None, "porridge", "close"), "empty shift")
    require((payload["empty_shift"] is None) == bool(counts), "choose porridge or close only for empty batch")
    require(not receipt["traded"], "manifest already committed")
    private_streams, private_ids = copy.deepcopy((streams, ids))
    minimum = cfg["market"]["minimum_raw_u"]
    pool = [copy.deepcopy(item) for item in receipt["items"] if item["u"] >= minimum]
    wasted = [item["id"] for item in receipt["items"] if item["u"] < minimum]
    tickets, shortages = [], {}
    remaining = dict(counts)
    schedule = cfg["schedule"]

    def ticket(ref, kind, dish, **extra):
        reserved, missing = _allocate(tuning["menu"][dish]["recipe"], pool) if kind != "fallback" else ([], {})
        if missing:
            shortages[ref] = missing
            return
        pool[:] = [item for item in pool if item["id"] not in reserved]
        tickets.append({"id": private_ids.new("K"), "customer_id": private_ids.new("C"), "ref": ref,
                        "kind": kind, "dish": dish, "status": "pending", "production": "raw",
                        "reserved_ids": reserved, "consumed_ids": [], "consumed_kinds": [],
                        "day_price": context["prices"].get(dish, cfg["fallback"]["price"]), **({"featured":dish == context["featured"]} if cfg.get("edition") == "4.1" else {}), **extra})

    retained = [card for card in appointments if card["role"] not in abandoned]
    for card in retained:
        dish = card["dish"]
        require(remaining.get(dish, 0) >= 1, "servings must include retained appointments")
        remaining[dish] -= 1
        ticket("appointment:" + card["role"], "appointment", dish, arrival_tick=card["arrival_tick"], table_id=card["table_id"], appointment_role=card["role"], buyer=card["buyer"])
    for dish in sorted(remaining):
        for ordinal in range(1, remaining[dish]+1):
            ticket(f"menu:{dish}:{ordinal}", "regular", dish)
    if payload["empty_shift"] == "porridge":
        ticket("fallback:1", "fallback", cfg["fallback"]["dish"], arrival_tick=cfg["fallback"]["arrival"])
    regular = [entry for entry in tickets if entry["kind"] == "regular"]
    if regular:
        private_streams.get("v4_tickets").shuffle(regular)
    occupied = {entry["arrival_tick"] for entry in tickets if "arrival_tick" in entry}
    for entry, tick in zip(regular, (tick for tick in schedule["grid"] if tick not in occupied)):
        entry["arrival_tick"] = tick
    for entry in tickets:
        bonus = cfg["upgrades"]["seat"]["patience_ticks"] if (active_upgrades or {}).get("seat") and entry.get("table_id") == cfg["upgrades"]["seat"]["id"] else 0
        entry["deadline_tick"] = min(entry["arrival_tick"] + cfg["service"][entry["kind"]]["patience"] + bonus, cfg["max_ticks"])
        if entry["kind"] == "appointment":
            entry["on_time_end"] = min(entry["arrival_tick"] + cfg["service"]["on_time_ticks"], entry["deadline_tick"])
    sold = []
    for kind, count in sorted(sell.items()):
        candidates = sorted((item for item in pool if item["kind"] == kind), key=lambda item: (item["u"], id_key(item["id"])))
        require(len(candidates) >= count, "insufficient free stock for sale: " + kind)
        selected = candidates[:count]
        sold.extend(item["id"] for item in selected)
        pool[:] = [item for item in pool if item["id"] not in sold]
    revenue = sum(receipt["prices"][item["kind"]] for item in receipt["items"] if item["id"] in sold)
    boat_bonus = 0
    boat = context.get("river", {}).get("boat")
    if boat and receipt["can_sell"]:
        boat_bonus = min(boat["count"], sum(item["kind"] == boat["kind"] and item["id"] in sold for item in receipt["items"])) * boat["bonus_each"]
        revenue += boat_bonus
    sold.sort(key=id_key)
    ownership = {iid: entry["ref"] for entry in tickets for iid in entry["reserved_ids"]}
    kept = sorted([*ownership, *(item["id"] for item in pool)], key=id_key)
    return {"ok": not shortages, "shortages": shortages, "tickets": tickets, "ownership": ownership,
            "sold_ids": sold, "kept_ids": kept, "free_ids": sorted((item["id"] for item in pool), key=id_key),
            "wasted_ids": wasted, "market_credit": revenue, **({"boat_bonus":boat_bonus} if cfg.get("edition") == "4.1" else {}),
            "abandoned": [copy.deepcopy(card) for card in appointments if card["role"] in abandoned],
            "fee_requested": sum(context["prices"][card["dish"]] * cfg["settlement"]["fee_bp"] // cfg["precision"] for card in appointments if card["role"] in abandoned),
            "empty_shift": payload["empty_shift"], "streams": private_streams, "ids": private_ids}


def raw_quality(cfg, units):
    return next((bp for threshold, bp in cfg["quality"]["raw"] if units >= threshold), 0)


def quote_service(cfg, ticket, serve_tick, raw_bp, ready_at, flipped=False, rep_u=0):
    """Integer-only food/tip/flip quote; callers enforce physical delivery guards."""
    require(ticket["arrival_tick"] <= serve_tick < ticket["deadline_tick"], "delivery window")
    require(ready_at <= serve_tick, "dish not ready")
    if ticket["kind"] == "fallback":
        return {"base": cfg["fallback"]["price"], "food_payment": cfg["fallback"]["price"], "tip": 0, "flip_bonus": 0, "credit": cfg["fallback"]["price"], "rep_delta": 0}
    age = serve_tick - ready_at
    cooked_bp = next(bp for threshold, bp in reversed(cfg["quality"]["cooked"]) if age >= threshold)
    kind = ticket["kind"]
    on_time = kind == "appointment" and serve_tick < ticket["on_time_end"]
    service_bp = cfg["settlement"]["service_bp"]["appointment_on_time" if on_time else kind]
    precision = cfg["precision"]
    food = ticket["day_price"] * raw_bp * cooked_bp * service_bp // precision**3
    tip = food * cfg["service"][kind]["tip_bp"] // precision if 2*(ticket["deadline_tick"]-serve_tick) >= ticket["deadline_tick"]-ticket["arrival_tick"] else 0
    if cfg.get("edition") == "4.1" and kind in ("regular", "walkup") and 2*(ticket["deadline_tick"]-serve_tick) >= ticket["deadline_tick"]-ticket["arrival_tick"]:
        bonus = next(bp for threshold,bp in reversed(cfg["finance"]["tip_steps"]) if rep_u >= threshold)
        tip = food * (cfg["service"][kind]["tip_bp"] + bonus) // precision
    flip = cfg["settlement"]["flip_bonus"] if flipped else 0
    rep = cfg["settlement"]["rep"]["on_time" if on_time else "late" if kind == "appointment" else "served"]
    if cfg.get("edition") == "4.1":
        if kind == "walkup":
            rep = cfg["settlement"]["rep"]["walkup"]
        if ticket.get("featured") and (kind != "appointment" or on_time):
            rep += cfg["settlement"]["rep"]["featured"]
    return {**({"timing":"on_time" if on_time else "late" if kind == "appointment" else "served"} if cfg.get("edition") == "4.1" else {}), "base": ticket["day_price"], "raw_bp": raw_bp, "cooked_bp": cooked_bp, "service_bp": service_bp, "food_payment": food, "tip": tip, "flip_bonus": flip, "credit": food+tip+flip, "rep_delta": rep}
