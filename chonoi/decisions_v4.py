"""Strict, deterministic v4 decision-file adapter shared with core commands."""
from functools import cmp_to_key
from pathlib import Path

from .sim.depth_v4 import exact, integer, require, strict_json, validate_command
from .errors import BadInput

RUNTIME = {"gather": {"inventory.discard"}, "quan": {"cook.start","counter.take","ticket.release","walkup.respond","service.close"}}
FIELDS = {"cook.start":("stove","ticket"),"counter.take":("slot",),"ticket.release":("ticket",),
          "walkup.respond":("accept",),"service.close":(),"inventory.discard":("item_id",)}


def load_decisions(path, mode, days, tuning):
    if path is None:
        return {"version":1,"gates":{},"runtime":[]}
    try:
        data = strict_json(Path(path).read_text(encoding="utf-8"))
    except OSError as exc:
        raise BadInput("cannot read decisions") from exc
    exact(data,("version","gates","runtime"),"decisions")
    require(type(data["version"]) is int and data["version"] == 1,"decisions version")
    require(isinstance(data["gates"],dict) and isinstance(data["runtime"],list),"decisions containers")
    for day, gates in data["gates"].items():
        require(mode != "gather","gather standalone gates must be empty")
        require(day in [str(n) for n in range(1,days+1)] and isinstance(gates,dict),"gate day")
        allowed = {"morning","landing","shop"} if mode == "day" else {"landing"} if mode == "quan" else set()
        require(set(gates) <= allowed,"gate mode")
        for gate, payload in gates.items():
            if gate == "morning":
                validate_command("morning.start",payload)
                exact(payload,("route","appointments"),gate)
                require(type(payload["route"]) is str and payload["route"] in tuning["gather"]["route_choices"],"route")
                require(isinstance(payload["appointments"],list) and all(type(role) is str and role in ("safe","opportunity") for role in payload["appointments"]),"appointment roles")
                require(len(payload["appointments"]) == len(set(payload["appointments"])),"duplicate appointments")
                require(len(payload["appointments"]) <= tuning["depth_v4"]["campaign"]["days"][day]["max_appointments"],"appointment limit")
            elif gate == "landing":
                validate_command("landing.commit",payload)
                exact(payload,("servings","sell","abandon_appointments","empty_shift"),gate)
                require(isinstance(payload["servings"],list) and isinstance(payload["sell"],dict),"landing containers")
                dishes = []
                for serving in payload["servings"]:
                    exact(serving,("dish","count"),"serving")
                    require(type(serving["dish"]) is str and serving["dish"] in tuning["depth_v4"]["campaign"]["days"][day]["caps"] and integer(serving["count"],1),"serving dish/count")
                    dishes.append(serving["dish"])
                    require(tuning["depth_v4"]["campaign"]["days"][day]["caps"][serving["dish"]] > 0,"dish not open this day")
                require(len(dishes) == len(set(dishes)),"duplicate serving dish")
                require(all(k in tuning["depth_v4"]["market"]["price"] and integer(n) for k,n in payload["sell"].items()),"sell count")
                require(isinstance(payload["abandon_appointments"],list) and all(type(role) is str and role in ("safe","opportunity") for role in payload["abandon_appointments"]),"abandon roles")
                require(payload["empty_shift"] in (None,"porridge","close"),"empty shift")
            else:
                require(isinstance(payload,list) and all(type(uid) is str and uid in tuning["shop"]["upgrades"] for uid in payload),"shop upgrades")
    seen, previous = set(), None
    for command in data["runtime"]:
        exact(command,("id","day","phase","phase_tick","command","data"),"runtime decision")
        require(type(command["id"]) is str and command["id"] and command["id"] not in seen,"runtime id")
        seen.add(command["id"])
        require(integer(command["day"],1,days) and integer(command["phase_tick"],0,tuning["depth_v4"]["max_ticks"]),"runtime time")
        phase = command["phase"]
        require(type(phase) is str and phase in RUNTIME and (mode == "day" or phase == mode),"runtime phase/mode")
        require(type(command["command"]) is str and command["command"] in RUNTIME[phase],"runtime command")
        validate_command(command["command"],command["data"])
        exact(command["data"],FIELDS[command["command"]],"runtime data")
        body = command["data"]
        if "slot" in body:
            require(integer(body["slot"],0,1),"slot")
        for key in ("ticket","stove","item_id"):
            if key in body:
                require(type(body[key]) is str and bool(body[key]),"runtime ref")
        if "stove" in body:
            require(body["stove"] in {s["id"] for s in tuning["quan"]["stoves"]},"stove ref")
        if "ticket" in body:
            ref = body["ticket"]
            parts = ref.split(":")
            require(ref in ("appointment:safe","appointment:opportunity","walkup:1","fallback:1") or len(parts) == 3 and parts[0] == "menu" and parts[1] in tuning["menu"] and parts[2].isdigit() and str(int(parts[2])) == parts[2] and int(parts[2]) > 0,"ticket ref")
        if "accept" in body:
            require(type(body["accept"]) is bool,"accept boolean")
        current = (command["day"], 0 if phase == "gather" else 1, command["phase_tick"])
        require(previous is None or previous <= current,"runtime order")
        previous = current
    return data


def default_landing(sim):
    """Setup policy only: it never moves, cooks or serves for the player."""
    from .sim.depth_v4 import _allocate
    counts, abandoned = {}, []
    pool = [dict(item) for item in sim.receipt["items"] if item["u"] >= sim.cfg["market"]["minimum_raw_u"]]
    for card in sim.appointments:
        selected, missing = _allocate(sim.tuning["menu"][card["dish"]]["recipe"],pool)
        if missing:
            abandoned.append(card["role"])
        else:
            counts[card["dish"]] = counts.get(card["dish"],0)+1
            pool[:] = [item for item in pool if item["id"] not in selected]
    def compare(a,b):
        menu, prices = sim.tuning["menu"], sim.context["prices"]
        cross = prices[b]*sum(menu[a]["recipe"].values()) - prices[a]*sum(menu[b]["recipe"].values())
        if cross:
            return -1 if cross < 0 else 1
        ka,kb = (menu[a]["cook_s"],a),(menu[b]["cook_s"],b)
        return (ka > kb)-(ka < kb)
    for dish in sorted(sim.context["prices"], key=cmp_to_key(compare)):
        while sum(counts.values()) < sim.context["budget"] and counts.get(dish,0) < sim.context["caps"][dish] and (dish in counts or len(counts) < sim.context["max_dishes"]):
            selected, missing = _allocate(sim.tuning["menu"][dish]["recipe"],pool)
            if missing:
                break
            counts[dish] = counts.get(dish,0)+1
            pool[:] = [item for item in pool if item["id"] not in selected]
    return {"servings":[{"dish":dish,"count":n} for dish,n in sorted(counts.items())],"sell":{},"abandon_appointments":abandoned,"empty_shift":None if counts else "porridge"}


def resolve_gate(session, decisions):
    sim, gate = session.sim, getattr(session.sim,"gate",None)
    if not gate or sim.done:
        return
    selected = decisions["gates"].get(str(sim.day),{})
    if gate == "morning":
        commands = [("morning.start",selected.get(gate,{"route":"shore","appointments":[]}))]
    elif gate == "landing":
        commands = [("landing.commit", selected[gate] if gate in selected else default_landing(sim))]
    else:
        commands = [("shop.buy",{"upgrade":uid}) for uid in selected.get(gate,[])] + [("shop.finish",{})]
    for index,(command,data) in enumerate(commands):
        session.command_v4({"action_id":f"policy:{sim.day}:{gate}:{index}","run_id":0,"expected_revision":session.sim.revision,"day":session.sim.day,"command":command,"data":data})
