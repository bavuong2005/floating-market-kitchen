"""Replay physical traces through CLI and live adapter; compare core snapshots."""
import json
from pathlib import Path
import subprocess
import sys

from chonoi.contract import load_contract
from chonoi.inputs import InputPlayer,buttons_for,load_frames
from chonoi.live import LiveGame
from chonoi.rulesets import VERSION_V4,load_features


def verify(label):
    root=Path("docs/proof/gameplay-v4")
    prefix=root/f"trace-{label}"
    original=[json.loads(line) for line in prefix.with_suffix(".jsonl").read_text(encoding="utf-8").splitlines()]
    end=original[-1]
    seed=1 if label=="recovery" else int(label)
    scenario=json.loads(prefix.with_suffix(".scenario.json").read_text())
    replay=root/f"replay-{label}.jsonl"
    args=[sys.executable,"-m","chonoi.headless","--mode","day","--ruleset",VERSION_V4,"--seed",str(seed),"--days","5","--ticks",str(end["ticks"]),"--inputs",str(prefix.with_suffix(".inputs.json")),"--decisions",str(prefix.with_suffix(".decisions.json")),"--scenario",str(prefix.with_suffix(".scenario.json")),"--snapshot-every","600","--out",str(replay)]
    subprocess.run(args,check=True)
    headless=[json.loads(line) for line in replay.read_text(encoding="utf-8").splitlines()]
    expected=next(row for row in reversed(headless) if row["type"]=="snapshot")
    assert expected==next(row for row in reversed(original) if row["type"]=="snapshot")
    assert headless[-1]==end
    c=load_contract()
    game=LiveGame("day",c["tuning"],scenario,seed,days=5,contract=c,features=load_features(VERSION_V4))
    buttons,strings=buttons_for(c)
    player=InputPlayer(load_frames(str(prefix.with_suffix(".inputs.json")),buttons,strings),buttons,strings)
    decisions=json.loads(prefix.with_suffix(".decisions.json").read_text())
    index=0
    def send(command,data,action):
        sim=game.session.sim
        game.command_v4({"action_id":action,"run_id":game.run_id,"expected_revision":sim.revision if sim.gate else None,"day":sim.day,"command":command,"data":data})
    def apply():
        nonlocal index
        while game.session.sim.gate and not game.session.done:
            sim=game.session.sim
            gate,day=sim.gate,sim.day
            payload=decisions["gates"][str(day)][gate]
            commands=[("morning.start",payload)] if gate=="morning" else [("landing.commit",payload)] if gate=="landing" else [("shop.buy",{"upgrade":uid}) for uid in payload]+[("shop.finish",{})]
            for i,(command,data) in enumerate(commands):
                send(command,data,f"policy:{day}:{gate}:{i}")
        while index<len(decisions["runtime"]):
            cmd=decisions["runtime"][index]
            if (cmd["day"],cmd["phase"],cmd["phase_tick"])!=(game.session.sim.day,game.session.sim.phase,game.session.phase_tick):
                break
            send(cmd["command"],cmd["data"],cmd["id"]);index+=1
        if game.session.sim.gate and not game.session.done:
            apply()
    apply()
    while not game.session.done:
        inp=player.advance(game.session.tick)
        game.inputs.set(list(inp.move),**{button:inp.held.get(button,False) for button in buttons})
        game._tick_once();apply()
        assert game.session.tick<=end["ticks"]
    assert game.session.snapshot()==expected
    assert game.events == [row for row in headless if row["type"] == "event"][-40:]
    result={"trace":label,"ticks":end["ticks"],"money":end["money"],"rep":end["reputation"],"CLI_replay":"equal","live_headless_core":"equal","canonical_recent_events":"equal"}
    print(json.dumps(result))
    return result


if __name__=="__main__":
    results=[verify(label) for label in ("1","7","42","recovery")]
    Path("docs/proof/gameplay-v4/parity.json").write_text(json.dumps(results,indent=2)+"\n")
