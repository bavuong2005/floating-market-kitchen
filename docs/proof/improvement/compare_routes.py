"""Replay recorded control commands at default tick durations through LiveGame."""
import json
import math
from pathlib import Path
from collections import Counter

from chonoi.contract import load_contract
from chonoi.live import LiveGame
from chonoi.rulesets import load_features


def distance(a, b):
    return math.dist(a, b)


def run(seed, route):
    contract = load_contract()
    game = LiveGame("day", contract["tuning"], {}, seed, days=1,
                    contract=contract, features=load_features())
    game.select_route(route)
    game.begin()
    commands = []
    first_catch = None
    oxygen_min = float("inf")
    chosen = []
    while not game.session.done and game.session.tick < 24000:
        state = json.loads(game.state_json())
        if state["phase"] == "shop":
            break
        pos = state["player"]["pos"]
        body = {"move": [0, 0]}
        if state["phase"] == "gather":
            oxygen_min = min(oxygen_min, state["player"]["oxygen_ticks"])
            counts = Counter(item["kind"] for item in state["hold"])
            if state["hold"] and first_catch is None:
                first_catch = game.session.tick / 60
            if (counts["ca_loc"] >= 2 and (route == "deep" or counts["bong_sung"] >= 2)) or state["time_left_ticks"] < (pos[0] / 4 + 8) * 60:
                target = [2, 0]
                if distance(pos, target) < 2:
                    body["interact"] = True
            elif state["player"]["oxygen_ticks"] < (pos[1] / 4 + 6) * 60:
                target = [pos[0], 0]
            elif state["player"]["at_surface"] and state["player"]["oxygen_ticks"] < state["player"]["oxygen_max_ticks"] * .85:
                target = pos
            else:
                candidates = [f for f in state["fish"] if f["kind"] == "ca_loc"]
                if route == "shore" and counts["bong_sung"] < 2:
                    candidates = [n for n in state["nodes"] if n["kind"] == "bong_sung" and n["ready"]]
                nearest = min(candidates, key=lambda item: distance(pos, item["pos"]), default=None)
                target = nearest["pos"] if nearest else [pos[0], 0]
                if nearest and distance(pos, target) < 1.6:
                    body["catch" if nearest in state["fish"] else "interact"] = True
        else:
            quan = game._restaurant()
            if game.waiting_for_start:
                options = quan.menu_options()
                chosen = sorted((id for id, info in options.items() if info["portions"]),
                                key=lambda id: options[id]["cook_s"] * (1 if route == "shore" else -1))[:3]
                if chosen:
                    game.choose_menu(chosen)
                game.continue_phase()
            hand = state.get("hand")
            if hand:
                customer = next((c for c in state["customers"] if c["id"] == hand.get("order_id")), None)
                table = next((t for t in state["tables"] if customer and t["id"] == customer["table_id"]), None)
                target = table["pos"] if table else state["counter"]["pos"]
            else:
                ready = next((s for s in state["stoves"] if s["state"] == "ready"), None)
                waiting = next((c for c in state["customers"] if c["order_status"] == "reserved"), None)
                idle = next((s for s in state["stoves"] if s["state"] == "idle"), None)
                dirty = next((t for t in state["tables"] if t.get("dirty")), None)
                entity = ready or (idle if waiting else None) or dirty
                target = entity["pos"] if entity else pos
                if idle and waiting and not ready and distance(pos, idle["pos"]) < 1:
                    try:
                        game.cook(idle["id"], waiting["dish_id"])
                        commands.append({"tick": game.session.tick, "cook": [idle["id"], waiting["dish_id"]]})
                    except ValueError:
                        pass
            if distance(pos, target) < 1:
                body["interact"] = True
        if distance(pos, target) > .6:
            delta = [target[i] - pos[i] for i in range(2)]
            norm = math.hypot(*delta)
            body["move"] = [v / norm for v in delta]
        commands.append({"tick": game.session.tick, "input": body})
        game.set_input(body)
        for _ in range(6):
            if game.waiting_for_start or game.session.done:
                break
            phase = game.session.sim.phase
            game._tick_once()
            if game.session.sim.phase != phase:
                game.waiting_for_start = True
                break
        game.set_input({"move": [0, 0], "catch": False, "interact": False})
        if game.waiting_for_start and game.session.sim.phase == "quan":
            continue
    label = f"{seed}-{route}"
    folder = Path(__file__).parent / "phase-3"
    folder.mkdir(exist_ok=True)
    (folder / f"inputs-{label}.json").write_text(json.dumps(commands), encoding="utf-8")
    return {"seed": seed, "route": route, "first_item_s": first_catch,
            "oxygen_min_s": oxygen_min / 60, "menu": chosen,
            "result": game.day_results, "telemetry": game.telemetry}


if __name__ == "__main__":
    results = [run(seed, route) for seed in (1, 7, 19) for route in ("shore", "deep")]
    (Path(__file__).parent / "phase-3/routes.json").write_text(
        json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(results, ensure_ascii=False))
