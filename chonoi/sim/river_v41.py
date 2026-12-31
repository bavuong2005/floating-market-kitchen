"""Deterministic v4.1 river forecasts and integer finance helpers."""
import copy
from .depth_v4 import require, integer


def validate_v41(features):
    cfg = features["depth_v4"]
    finance = cfg["finance"]
    costs = finance["maintenance"]
    require(len(costs) == 5 and all(integer(c) for c in costs) and costs == sorted(costs), "maintenance calendar")
    steps = finance["tip_steps"]
    require(steps and steps[0] == [0, 0] and all(len(s) == 2 and integer(s[0]) and integer(s[1], 0, 10000) for s in steps), "tip thresholds")
    require([s[0] for s in steps] == sorted(set(s[0] for s in steps)), "ordered tip thresholds")
    goals = finance["endings"]
    require(len(goals) == 3 and goals[-1]["min_profit"] is None, "ending coverage")
    require(all(integer(g["min_rep_u"], 0, cfg["max_rep_u"]) and (g["min_profit"] is None or integer(g["min_profit"])) for g in goals), "ending thresholds")
    river = cfg["river"]
    require(integer(river["day1_calm_ticks"], 1, 60), "tutorial calm ticks")
    require(len(river["calendar"]) == 5 and all(c and set(c) <= set(river["conditions"]) for c in river["calendar"]), "river calendar")
    require(set(river["schools"]) == set(features["fish_behavior"]) and all(integer(n, 1) for n in river["schools"].values()), "guaranteed schools")
    require(set(cfg["challenge_seeds"]) == {1, 7}, "challenge seeds")


def forecast(tuning, day, streams):
    cfg = tuning["depth_v4"]
    river = cfg["river"]
    key = streams.get("v41_river").choice(river["calendar"][day-1])
    result = {"id":key, **copy.deepcopy(river["conditions"][key])}
    result["boat"] = copy.deepcopy(river["boat"]) if day in river["boat"]["days"] else None
    return result


def prepare_river(tuning, context):
    result = copy.deepcopy(tuning)
    cfg = result["depth_v4"]["river"]
    event = context["river"]
    g = result["gather"]
    g["river_v41"] = copy.deepcopy(cfg)
    g["river_v41"]["item_prices"] = copy.deepcopy(result["depth_v4"]["market"]["price"])
    if "species" in event:
        g["fish_depths"][event["species"]] = event["depths"]
        g["fish_spawn_depths"][event["species"]] = event["spawns"]
    g["river_v41"]["condition"] = copy.deepcopy(event)
    monsters = g.get("monsters", {}).get("species", {})
    for m in monsters.values():
        m["detect_radius"] = event.get("detect_radius", m["detect_radius"])
        m["exit_radius"] = max(cfg["exit_radius"], m["detect_radius"]+1)
        m["chase_speed"] *= event.get("chase_speed_bp", 10000)/10000
    if event["id"] == "flood":
        g["tide"] = copy.deepcopy(result["river_tide"])
        g["tide"]["fish_kind"] = event["tide_kind"]
    return result


def guaranteed_schools(g, streams, ids, day):
    cfg = g["river_v41"]
    counts = dict(cfg["schools"])
    condition = cfg["condition"]
    if condition.get("extra_schools"):
        counts[condition["species"]] += condition["extra_schools"]
    fish, used = [], set()
    def add(kind, x, d):
        fid = ids.new("F")
        fish.append({"id":fid, "kind":kind, "pos":[float(x),float(d)], "heading_deg":streams.get("fish_turn:"+fid).random()*360, "age_ticks":0})
        used.add((x,d))
    if day == 1:
        starter = cfg["starter"]
        add(starter["kind"], starter["x"], starter["depth"])
        counts[starter["kind"]] -= 1
    for kind, count in sorted(counts.items()):
        xs = list(cfg["spawn_x"][kind])
        streams.get("v41_fish_init").shuffle(xs)
        for index in range(count):
            x = xs[index % len(xs)]
            choices = [d for d in g["fish_spawn_depths"][kind] if (x,d) not in used]
            if choices:
                add(kind,x,streams.get("v41_fish_init").choice(choices))
    return fish


def finance_view(owner):
    cfg = owner.cfg["finance"]
    summary = owner.summary()
    steps = cfg["tip_steps"]
    tip = next(bp for threshold,bp in reversed(steps) if owner.rep_u >= threshold)
    ending = next(g for g in cfg["endings"] if owner.rep_u >= g["min_rep_u"] and (g["min_profit"] is None or summary["net_business"] >= g["min_profit"]))
    return {"maintenance_today":cfg["maintenance"][owner.day-1], "maintenance_assessed":owner.ledger.get("maintenance_assessed",0),
            "maintenance_paid":owner.ledger.get("maintenance_paid",0), "shortfall":owner.ledger.get("maintenance_shortfall",0),
            "net_business":summary["net_business"], "tip_bonus_bp":tip,
            "next_tip_step":next(([threshold,bp] for threshold,bp in steps if threshold > owner.rep_u),None),
            "ending":ending["id"], "ending_goals":copy.deepcopy(cfg["endings"])}
