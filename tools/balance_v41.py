"""Physical, deterministic campaign policies for balance experiments.

The policies inspect the public game state and map, then use normalized movement,
button edges and canonical commands. They never write player state, inventory,
timers, RNG, orders or balances. Their perfect observation and regular reactions
make them simulation policies, not evidence of human onboarding or enjoyment.
"""
from __future__ import annotations

import argparse
from collections import Counter
import heapq
import itertools
import json
import math
from pathlib import Path
import subprocess
import sys
import time

from chonoi.contract import load_contract
from chonoi.errors import BadInput
from chonoi.inputs import InputState
from chonoi.rulesets import apply_ruleset, load_features
from chonoi.runner import Session

POLICIES = ("shore", "deep", "featured", "appointments", "mixed", "idle")
RULESETS = ("cho-noi-v4", "cho-noi-v4.1")


def recipes(menu, counts):
    result = Counter()
    for dish, count in counts.items():
        result.update({kind: n * count for kind, n in menu[dish]["recipe"].items()})
    return result


class PhysicalPolicy:
    def __init__(self, seed, policy, ruleset, purchases=False, record=False, preferred_stove='B2'):
        if preferred_stove not in ('B1','B2'):
            raise ValueError('preferred_stove must be B1 or B2')
        self.preferred_stove = preferred_stove
        self.tuning = apply_ruleset(load_contract()["tuning"], load_features(ruleset))
        self.session = Session("day", self.tuning, {}, seed, days=5, contract_version="1.2")
        self.seed, self.policy, self.ruleset = seed, policy, ruleset
        self.purchases, self.record = purchases, record
        self.serial = 0
        self.events = self.session.initial_events()
        self.frames, self.runtime, self.gates, self.days, self.errors = [], [], {}, [], []
        self.metrics = Counter()
        self._last_frame = None
        self._path_cache = {}

    @property
    def sim(self):
        return self.session.sim

    @property
    def child(self):
        return self.sim.child

    def command(self, command, data):
        self.serial += 1
        if self.record and self.sim.gate is None:
            self.runtime.append({"id": f"bot:{self.serial}", "day": self.sim.day,
                                 "phase": self.sim.phase, "phase_tick": self.session.phase_tick,
                                 "command": command, "data": data})
        result = self.session.command_v4({"action_id": f"bot:{self.serial}", "run_id": 0,
            "expected_revision": self.sim.revision if self.sim.gate else None,
            "day": self.sim.day, "command": command, "data": data})
        rows = self.session.initial_events()
        self.collect(rows)
        return result

    def collect(self, rows):
        self.events.extend(rows)
        for row in rows:
            if row.get("type") == "event":
                name = row.get("event", row.get("name", ""))
                self.metrics[name.removeprefix("v4_")] += 1

    def step(self, move=(0.0, 0.0), edge=None):
        if self.sim.gate or self.session.done:
            return False
        length = math.hypot(*move)
        if length > 1:
            move = tuple(value / length for value in move)
        frame = {"tick": self.session.tick, "move": list(move),
                 "interact": edge == "interact", "catch": edge == "catch"}
        if self.record and (self._last_frame is None or any(
                frame[key] != self._last_frame[key] for key in ("move", "interact", "catch"))):
            self.frames.append(frame)
            self._last_frame = frame
        self.collect(self.session.step(InputState(move, {}, {edge} if edge else set())))
        return not self.sim.gate

    def wait(self, ticks):
        for _ in range(max(0, int(ticks))):
            if not self.step():
                return

    def go(self, target, tolerance=0.12, limit=1800):
        """Feedback movement with braking. All distances consume game time."""
        for _ in range(limit):
            if self.sim.gate or self.session.done:
                return False
            delta = [target[i] - self.child.pos[i] for i in (0, 1)]
            if math.hypot(*delta) <= tolerance:
                self.wait(6)
                return True
            self.step(tuple(max(-1.0, min(1.0, d * 5)) for d in delta))
        self.errors.append({"day": self.sim.day, "reason": "navigation_timeout",
                            "target": list(target), "pos": list(self.child.pos)})
        return False

    def surface(self):
        if not self.go((self.child.pos[0], 0.0)):
            return False
        while self.child.oxygen_ticks < self.child.oxygen_max and self.child.time_left_ticks > 600:
            self.step()
        return True

    def meal_utility(self, dish, context):
        price = context["prices"][dish]
        recipe = self.tuning["menu"][dish]["recipe"]
        if self.policy == "shore":
            return 100 if set(recipe) <= {"bong_sung", "bong_dien_dien", "keo_neo"} else -10000
        if self.policy == "deep":
            return price + (60 if "ca_keo" in recipe else 15 if any(k.startswith("ca_") for k in recipe) else -50)
        if self.policy == "featured":
            return price + (180 if dish == context["featured"] else 5)
        # Favor sufficient servings and reachable ingredients across a five-day run.
        risk = (55 if context.get("river",{}).get("id") != "ebb" else 25) if "ca_keo" in recipe else 0
        return price / max(1, sum(recipe.values())) + 75 - risk

    def choose_menu(self, context, stock=None, required=None):
        required = Counter(required or {})
        menu = self.tuning["menu"]
        dishes = sorted(context["prices"])
        capacity = self.child.t["hold_capacity"] if self.sim.phase == "gather" else 100
        best, best_score = {}, -math.inf
        for values in itertools.product(*(range(context["caps"][dish] + 1) for dish in dishes)):
            counts = {dish: n for dish, n in zip(dishes, values) if n}
            if not counts or len(counts) > context["max_dishes"] or sum(values) > context["budget"]:
                continue
            if any(counts.get(d, 0) < n for d, n in required.items()):
                continue
            needed = recipes(menu, counts)
            # Shore nodes award two items atomically, so an odd vegetable
            # quantity still occupies two places until one is discarded.
            gather_size = sum(n if kind.startswith("ca_") else ((n + 1) // 2) * 2
                              for kind, n in needed.items())
            if gather_size > capacity or stock is not None and needed - stock:
                continue
            score = sum(self.meal_utility(dish, context) * n for dish, n in counts.items())
            # Quicker menu is a deterministic tie breaker.
            score -= sum(menu[dish]["cook_s"] * n for dish, n in counts.items()) * 0.001
            if score > best_score:
                best, best_score = counts, score
        return best

    def morning(self):
        context = self.sim.context
        roles = []
        if self.policy in ("appointments", "mixed"):
            roles = [card["role"] for card in context["board"][:context["max_appointments"]] if card["role"] == "safe"]
            if self.policy == "mixed":
                roles = [card["role"] for card in context["board"][:context["max_appointments"]]
                         if card["role"] == "safe" or sum(self.tuning["menu"][card["dish"]]["recipe"].values()) <= 2]
        route = "deep" if self.policy == "deep" else "shore"
        required = Counter(card["dish"] for card in context["board"] if card["role"] in roles)
        goal = self.choose_menu(context, required=required) if self.policy != "idle" else {}
        if not goal:
            roles, required = [], Counter()
        payload = {"route": route, "appointments": roles}
        self.gates[str(self.sim.day)] = {"morning": payload, "shop": []}
        self.command("morning.start", payload)
        return goal

    def catch(self, kind):
        """Pursue one visible fish, release swim keys to calm it, then strike."""
        gather = self.child
        candidates = [f for f in gather.fish if f["kind"] == kind]
        if not candidates:
            return False
        fish = min(candidates, key=lambda f: math.dist(gather.pos, f["pos"]))
        ident = fish["id"]
        if gather.oxygen_ticks < 1200 or abs(fish["pos"][0] - gather.pos[0]) > 8:
            if not self.surface():
                return False
            self.go((fish["pos"][0], 0))
        for _ in range(1100):
            if self.sim.gate:
                return False
            fish = next((f for f in gather.fish if f["id"] == ident), None)
            if fish is None:
                return False
            if gather.oxygen_ticks < max(210, int(gather.pos[1] / gather.t["swim_speed"] * 60 + 150)):
                self.surface()
                return False
            threat = min((math.dist(m["pos"], gather.pos) for m in gather.monsters), default=100)
            if threat < 4.5 and gather.pos[1] >= 9:
                self.metrics["policy_danger_retreat"] += 1
                self.surface()
                return False
            dist = math.dist(fish["pos"], gather.pos)
            if dist <= gather.t["catch_radius"] - 0.15:
                if fish.get("behavior", "calm") == "calm" and gather.catch_cd_ticks == 0:
                    before = len(gather.hold)
                    self.step(edge="catch")
                    self.step()
                    return len(gather.hold) > before
                self.step()
            else:
                delta = [fish["pos"][i] - gather.pos[i] for i in (0, 1)]
                self.step(tuple(max(-1, min(1, d * 1.3)) for d in delta))
        self.metrics["policy_fish_timeout"] += 1
        return False

    def gather(self, goal):
        if self.policy == "idle":
            self.step(edge="interact")
            return
        desired = recipes(self.tuning["menu"], goal)
        attempts = Counter()
        gather = self.child
        for _ in range(80):
            if self.sim.gate:
                return
            have = Counter(item["kind"] for item in gather.hold)
            missing = desired - have
            reserve_return = int((gather.pos[1] + abs(gather.pos[0] - 2)) / gather.t["swim_speed"] * 60 + 120)
            if not missing or len(gather.hold) >= gather.t["hold_capacity"] or gather.time_left_ticks < max(reserve_return, 2100):
                break
            vegetables = [node for node in gather.nodes if missing[node["kind"]] and not node["regrow_ticks"]]
            # Secure the known shore ingredients before pursuing moving fish.
            # This is a deliberate, reproducible strategy choice.
            if vegetables:
                self.surface()
                node = min(vegetables, key=lambda n: math.dist(gather.pos, n["pos"]))
                self.go(node["pos"])
                self.step(edge="interact")
                self.step()
                continue
            fish_kinds = [k for k in missing if k.startswith("ca_") and attempts[k] < 10]
            if fish_kinds:
                kind = min(fish_kinds, key=lambda k: min((math.dist(gather.pos, f["pos"]) for f in gather.fish if f["kind"] == k), default=1000))
                attempts[kind] += 1
                self.catch(kind)
                continue
            break
        if not self.sim.gate:
            self.surface()
            self.go(gather.t["dock_pos"])
            if not self.sim.gate:
                self.step(edge="interact")
        if self.sim.gate is None:
            # A route can run out of time en route to the dock.
            while self.sim.gate is None:
                self.step()

    def landing(self):
        receipt = self.sim.receipt
        stock = Counter(item["kind"] for item in receipt["items"] if item["u"] >= self.sim.cfg["market"]["minimum_raw_u"])
        required = Counter(card["dish"] for card in self.sim.appointments)
        counts = self.choose_menu(self.sim.context, stock, required) if stock else {}
        abandoned = []
        if not counts and required:
            counts = self.choose_menu(self.sim.context, stock)
            abandoned = [card["role"] for card in self.sim.appointments]
        used = recipes(self.tuning["menu"], counts)
        spare = stock - used
        # Leave one feasible rumored walk-up recipe available, if it fits the stock.
        if self.policy not in ("shore", "idle"):
            for dish in self.sim.context.get("rumor", []):
                recipe = Counter(self.tuning["menu"][dish]["recipe"])
                if not recipe - spare and counts.get(dish, 0) < self.sim.context["caps"][dish]:
                    spare -= recipe
                    break
        payload = {"servings": [{"dish": d, "count": n} for d, n in sorted(counts.items())],
                   "sell": dict(spare) if receipt["can_sell"] else {},
                   "abandon_appointments": abandoned,
                   "empty_shift": None if counts else "close"}
        self.gates[str(self.sim.day)]["landing"] = payload
        self.command("landing.commit", payload)
        return {"planned": counts, "landed": dict(stock), "landing_tick": receipt["phase_tick"],
                "landing_reason": receipt["reason"], "abandoned": abandoned}

    def restaurant_path(self, target):
        """A* on the same fixed obstacles shown in the restaurant."""
        scale = 4
        start = tuple(round(x * scale) for x in self.child.pos)
        end = tuple(round(x * scale) for x in target)
        boxes = tuple(self.child._solid_boxes())
        key = start, end, boxes
        if key in self._path_cache:
            return self._path_cache[key]
        def clear(p):
            x, z = p[0] / scale, p[1] / scale
            return .5 <= x <= 15.5 and .5 <= z <= 9.25 and all(
                abs(x - bx) >= hw + .015 or abs(z - bz) >= hd + .015 for bx, bz, hw, hd in boxes)
        queue, cost, parent = [(0, start)], {start: 0}, {}
        while queue:
            _, p = heapq.heappop(queue)
            if p == end:
                result = [p]
                while result[-1] != start:
                    result.append(parent[result[-1]])
                result.reverse()
                # Only retain corners of straight grid lines.
                corners = [result[0]]
                previous = None
                for a, b in zip(result, result[1:]):
                    direction = b[0] - a[0], b[1] - a[1]
                    if previous is not None and direction != previous:
                        corners.append(a)
                    previous = direction
                corners.append(end)
                path = [(x / scale, z / scale) for x, z in corners[1:]]
                self._path_cache[key] = path
                return path
            for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                n = p[0] + dx, p[1] + dz
                if clear(n) and cost[p] + 1 < cost.get(n, math.inf):
                    cost[n], parent[n] = cost[p] + 1, p
                    heapq.heappush(queue, (cost[n] + abs(n[0] - end[0]) + abs(n[1] - end[1]), n))
        raise AssertionError(("no restaurant route", self.child.pos, target))

    def walk(self, target):
        for corner in self.restaurant_path(target):
            if not self.go(corner, .025, 400):
                return False
        return True

    def table_point(self, table_id):
        table = next(tb for tb in self.child.tables if tb["id"] == table_id)
        return table["pos"][0] - 1.375, table["pos"][1]

    def serve(self):
        if self.child.empty_close:
            self.step()
            return
        while not self.sim.gate and not self.session.done:
            service = self.child
            if self.policy not in ("idle", "shore") and service.offer and service.offer["status"] == "offered":
                self.command("walkup.respond", {"accept": True})
                continue
            pending = service.pending()
            if not pending:
                self.command("service.close", {})
                break
            ticket = min(pending, key=lambda t: (t["arrival_tick"], t["kind"] != "appointment", t["deadline_tick"], t["id"]))
            ready = next((s for s in service.stoves if s["state"] == "ready"),None)
            if ready and not service.hand:
                if self.walk((ready["pos"][0],ready["pos"][1]-1)):
                    self.step(edge="interact")
                continue
            if ticket["production"] == "blocked":
                self.command("ticket.release", {"ticket": ticket["ref"]})
                continue
            if service.hand:
                ticket = next((t for t in pending if t["id"] == service.hand["ticket_id"]), ticket)
            if ticket["production"] == "raw":
                stove = next((s for s in service.stoves if s["id"] == self.preferred_stove), service.stoves[0])
                if not self.walk((stove["pos"][0], stove["pos"][1] - 1)):
                    continue
                cook_ticks = int(self.tuning["menu"][ticket["dish"]]["cook_s"] * 60)
                while service.phase_tick < ticket["arrival_tick"] - cook_ticks - 180:
                    self.step()
                    if self.sim.gate:
                        return
                if ticket["status"] != "pending" or ticket["production"] != "raw" or stove["state"] != "idle":
                    continue
                stove_id, ticket_ref = stove["id"], ticket["ref"]
                self.command("cook.start", {"stove": stove_id, "ticket": ticket_ref})
                # Canonical commands atomically replace the Session graph. Refresh
                # all references, including dishes, after a successful command.
                service = self.child
                ticket = service.by_ref(ticket_ref)
                stove = next(s for s in service.stoves if s["id"] == stove_id)
                while not self.sim.gate and stove["state"] == "cooking":
                    dish = stove["dish"]
                    if dish and "fire_due" in dish and not dish["flipped"] and service.phase_tick >= dish["fire_due"]:
                        self.step(edge="interact")
                    else:
                        self.step()
                if self.sim.gate:
                    return
                if stove["state"] == "ready":
                    self.step(edge="interact")
            if service.hand:
                while ticket["location"] == "not_arrived" and ticket["status"] == "pending":
                    self.step()
                if ticket["location"] == "queued":
                    for table_id in sorted(service.dirty_tables):
                        self.walk(self.table_point(table_id))
                        self.step(edge="interact")
                        self.step()
                    if ticket["location"] == "queued":
                        self.wait(30)
                        continue
                if ticket["status"] != "pending":
                    continue
                if ticket.get("table_id"):
                    self.walk(self.table_point(ticket["table_id"]))
                    self.step(edge="interact")
                    self.step()
            elif ticket["production"] not in ("raw", "blocked"):
                self.wait(30)
            if self.session.tick > 200000:
                raise AssertionError("policy failed to terminate")

    def shop(self):
        bought = []
        if self.purchases and self.sim.day < 5:
            priorities = ("oxygen", "hp", "cooler", "stove", "basket", "seat") if self.policy == "deep" else ("cooler", "stove", "oxygen", "basket", "seat", "hp")
            for upgrade in priorities:
                level = self.sim.state.upgrades.get(upgrade, 0) + 1
                entry = next((e for e in self.sim.cfg["upgrades"]["catalog"][upgrade] if e["level"] == level), None)
                # Keep the following day's maintenance in the wallet when buying.
                costs = self.sim.cfg.get("finance", {}).get("maintenance", [0] * 5)
                if entry and self.sim.money >= entry["price"] + costs[self.sim.day]:
                    self.command("shop.buy", {"upgrade": upgrade})
                    bought.append(upgrade)
                    break
        self.gates[str(self.sim.day)]["shop"] = bought
        summary = self.sim.summary()
        self.command("shop.finish", {})
        return summary, bought

    def run(self):
        for day in range(1, 6):
            context = json.loads(json.dumps(self.sim.context))
            goal = self.morning()
            self.gather(goal)
            landing = self.landing()
            self.serve()
            summary, bought = self.shop()
            self.days.append({"day": day, "featured": context["featured"], "river": context.get("river"),
                              "gather_goal": goal, **landing, "purchases": bought, "summary": summary})
        assert self.session.done and self.sim.days_completed == 5
        return {"seed": self.seed, "policy": self.policy, "ruleset": self.ruleset,
                "equipment": self.purchases, "ticks": self.session.tick, "days": self.days,
                "summary": self.sim.summary(), "metrics": dict(self.metrics), "errors": self.errors}

    def write_trace(self, prefix):
        path = Path(prefix)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.with_suffix(".inputs.json").write_text(json.dumps({"frames": self.frames}), encoding="utf-8")
        path.with_suffix(".decisions.json").write_text(json.dumps({"version": 1, "gates": self.gates, "runtime": self.runtime}), encoding="utf-8")
        path.with_suffix(".events.jsonl").write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in self.events), encoding="utf-8")
        path.with_suffix(".snapshot.json").write_text(json.dumps(self.session.snapshot(), ensure_ascii=False, sort_keys=True), encoding="utf-8")
        path.with_suffix(".end.json").write_text(json.dumps(self.session.end_row(), ensure_ascii=False, sort_keys=True), encoding="utf-8")

    def verify_trace(self, prefix):
        path = Path(prefix)
        replay = path.with_suffix(".replay.jsonl")
        subprocess.run([sys.executable, "-m", "chonoi.headless", "--mode", "day",
            "--ruleset", self.ruleset, "--days", "5", "--seed", str(self.seed),
            "--ticks", str(self.session.tick), "--snapshot-every", "600",
            "--inputs", str(path.with_suffix(".inputs.json")),
            "--decisions", str(path.with_suffix(".decisions.json")),
            "--out", str(replay)], check=True, capture_output=True, text=True)
        rows = [json.loads(line) for line in replay.read_text(encoding="utf-8").splitlines()]
        snapshot = next(row for row in reversed(rows) if row["type"] == "snapshot")
        assert snapshot == self.session.snapshot(), "headless replay snapshot differs"
        assert rows[-1] == self.session.end_row(), "headless replay ending differs"
        return {"snapshot": "equal", "end": "equal", "ticks": self.session.tick}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", default="1,7,42")
    parser.add_argument("--policies", default=",".join(POLICIES))
    parser.add_argument("--rulesets", default="cho-noi-v4.1")
    parser.add_argument("--equipment", action="store_true")
    parser.add_argument("--trace", help="Trace prefix, accepted only for one policy and seed")
    parser.add_argument("--verify-trace", action="store_true", help="Replay the recorded inputs through the headless CLI")
    parser.add_argument("--out", required=True)
    args = parser.parse_args(argv)
    seeds = [int(seed) for seed in args.seeds.split(",")]
    policies, rulesets = args.policies.split(","), args.rulesets.split(",")
    if set(policies) - set(POLICIES) or set(rulesets) - set(RULESETS):
        parser.error("unknown policy or ruleset")
    if args.trace and len(seeds) * len(policies) * len(rulesets) != 1:
        parser.error("--trace requires one seed, policy and ruleset")
    if args.verify_trace and not args.trace:
        parser.error("--verify-trace requires --trace")
    started = time.monotonic()
    results = []
    output = Path(args.out)
    output.parent.mkdir(parents=True, exist_ok=True)
    for ruleset, seed, policy in itertools.product(rulesets, seeds, policies):
        bot = PhysicalPolicy(seed, policy, ruleset, args.equipment, bool(args.trace))
        try:
            result = bot.run()
            if args.trace:
                bot.write_trace(args.trace)
                if args.verify_trace:
                    result["replay"] = bot.verify_trace(args.trace)
        except (AssertionError, BadInput) as exc:
            result = {"seed": seed, "policy": policy, "ruleset": ruleset,
                      "error": repr(exc), "day": bot.sim.day, "phase": bot.sim.phase,
                      "phase_tick": bot.session.phase_tick, "pos": list(bot.child.pos) if hasattr(bot.child, "pos") else None,
                      "metrics": dict(bot.metrics), "summary": bot.sim.summary()}
        results.append(result)
        output.write_text(json.dumps({"version": 1, "human_results": None, "elapsed_s": round(time.monotonic() - started, 2), "runs": results}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({key: result[key] for key in ("seed", "policy", "ruleset", "error", "summary") if key in result}, ensure_ascii=False), flush=True)
    return 1 if any("error" in run for run in results) else 0


if __name__ == "__main__":
    raise SystemExit(main())
