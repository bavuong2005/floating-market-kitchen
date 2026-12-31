"""Reproducible physical v4 smoke trace, not evidence of human enjoyment.

Uses only Session.step(InputState) movement/E and canonical commands. No
teleports, synthetic inventory, timer changes or direct settlement calls.
"""
import argparse
import json
import math
from pathlib import Path

from chonoi.contract import load_contract
from chonoi.inputs import InputState
from chonoi.rulesets import VERSION_V4, apply_ruleset, load_features
from chonoi.runner import Session


def trace(seed, output, recovery=False):
    tuning = apply_ruleset(load_contract()["tuning"],load_features(VERSION_V4))
    session = Session("day",tuning,{"day":{"reputation":0}} if recovery else {},seed,days=5,contract_version="1.2")
    rows, inputs, runtime, gates = session.initial_events(), [], [], {}
    rows.append(session.snapshot())
    serial = 0

    def step(move=(0,0), edge=None):
        assert session.sim.gate is None and not session.done
        frame = {"tick":session.tick,"move":list(move),"interact":edge=="interact"}
        if not inputs or any(frame[key] != inputs[-1][key] for key in ("move","interact")):
            inputs.append(frame)
        rows.extend(session.step(InputState(move,{}, {edge} if edge else set())))
        if session.tick % 600 == 0 or session.phase_changed:
            rows.append(session.snapshot())

    def command(name,data):
        nonlocal serial
        serial += 1
        if session.sim.gate is None:
            runtime.append({"id":f"trace:{serial}","day":session.sim.day,"phase":session.sim.phase,"phase_tick":session.phase_tick,"command":name,"data":data})
        result = session.command_v4({"action_id":f"trace:{serial}","run_id":0,"expected_revision":session.sim.revision if session.sim.gate else None,"day":session.sim.day,"command":name,"data":data})
        rows.extend(session.initial_events())
        return result

    def move_to(target):
        for axis in (0,1):
            for _ in range(3000):
                delta = target[axis]-session.sim.child.pos[axis]
                if abs(delta)<0.08:
                    break
                direction = [0,0]
                direction[axis] = max(-1,min(1,delta*5))
                step(direction)
            else:
                raise AssertionError(("unreachable",target,session.sim.child.pos))
            for _ in range(10):
                step()
        assert math.dist(target,session.sim.child.pos)<0.4

    for day in range(1,6):
        gates[str(day)] = {"morning":{"route":"shore","appointments":[]},"shop":[]}
        command("morning.start",gates[str(day)]["morning"])
        if recovery and day == 1:
            # Real oxygen/crocodile failure, using the original map and timers.
            while session.sim.phase == "gather":
                step((0,1))
            assert session.sim.receipt["reason"] not in ("docked","time")
            payload = {"servings":[],"sell":{},"abandon_appointments":[],"empty_shift":"porridge"}
        else:
            node = next(node for node in session.sim.child.nodes if node["kind"] == "bong_sung")
            move_to(node["pos"])
            step(edge="interact")
            assert len(session.sim.child.hold) >= 2
            move_to(tuning["gather"]["dock_pos"])
            step(edge="interact")
            assert session.sim.gate == "landing"
            payload = {"servings":[{"dish":"goi_bong_sung","count":1}],"sell":{},"abandon_appointments":[],"empty_shift":None}
        gates[str(day)]["landing"] = payload
        command("landing.commit",payload)
        move_to([7,5]); move_to([7,7]); move_to([5,7])
        ref = session.sim.child.tickets[0]["ref"]
        command("cook.start",{"stove":"B2","ticket":ref})
        while session.sim.child.stoves[1]["state"] != "ready":
            step()
        step(edge="interact")
        assert session.sim.child.hand
        move_to([7,7]); move_to([7,2]); move_to([7.6,2])
        while session.sim.child.tickets[0]["location"] != "seated":
            step()
        step(edge="interact")
        assert session.sim.child.tickets[0]["status"] == "served"
        command("service.close",{})
        command("shop.finish",{})
    assert session.done and session.sim.days_completed == 5
    rows.append(session.snapshot()); rows.append(session.end_row())
    path = Path(output)
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text("".join(json.dumps(row,ensure_ascii=False,sort_keys=True)+"\n" for row in rows),encoding="utf-8")
    path.with_suffix(".inputs.json").write_text(json.dumps({"frames":inputs}),encoding="utf-8")
    path.with_suffix(".decisions.json").write_text(json.dumps({"version":1,"gates":gates,"runtime":runtime}),encoding="utf-8")
    path.with_suffix(".scenario.json").write_text(json.dumps({"day":{"reputation":0}} if recovery else {}),encoding="utf-8")
    print(json.dumps({"seed":seed,"recovery":recovery,"ticks":session.tick,**session.sim.summary()},ensure_ascii=False))


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--seed",type=int,default=1)
    parser.add_argument("--out",required=True)
    parser.add_argument("--recovery",action="store_true")
    args=parser.parse_args()
    trace(args.seed,args.out,args.recovery)
