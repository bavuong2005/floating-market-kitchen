"""Vòng tick (Contract B, mô hình tick). KHUNG — sửa cho v1.1 bởi TV6 (T243, T245), xem AGENTS.md.

Thứ tự ghi: [mode day: sự kiện tick 0] -> snapshot tick 0 -> với mỗi bước: sự kiện (theo thứ tự xử lý)
rồi snapshot (nếu tới lượt, đổi pha, hoặc buổi kết thúc) -> dòng 'end'. Mỗi tick tối đa một snapshot.

Ba bộ đếm (v1.1): `tick` bước ngoài (tăng cả khi pause), `sim_tick` bước gameplay, `phase_tick` bước trong
pha hiện tại (0 ở snapshot đổi pha). Gather/quan độc lập: `phase_tick == sim_tick`.

Pause (đề §4.2) là lớp bọc chung ở `Session.step`, dùng cho cả ba mode: xét cạnh `pause` TRƯỚC; vào pause chỉ
tăng `tick`, phát `paused`; còn pause thì bỏ cạnh hành động/`buy`, không gọi sim (lịch, timer kể cả Shop
đứng yên); cạnh kế phát `resumed` rồi chạy gameplay ngay bước đó.

`Session` là API bước tick gọn dùng chung cho headless (`run`) và cửa sổ chơi trực tiếp (`chonoi.live`):
cả hai chạy CÙNG một lớp sim, không nhân đôi logic.
"""

from .rulesets import V4_RULESETS
import math
import copy
import hashlib
import json

from .ids import IdAllocator
from .inputs import BUTTONS_V10, InputPlayer
from .inventory import write_inventory
from .jsonl import JsonlWriter
from .rng import Streams
from .sim.day import DaySim
from .sim.gather import GatherSim
from .sim.quan import QuanSim


def build_sim(mode, tuning, scenario, seed, inventory, days=1):
    streams, ids = Streams(seed), IdAllocator()
    if tuning.get("ruleset_version") in V4_RULESETS and mode != "gather":
        from .sim.campaign_v4 import CampaignV4
        return CampaignV4(mode, tuning, scenario, streams, ids, inventory, days)
    if mode == "gather":
        if tuning.get("ruleset_version") == "cho-noi-v4.1":
            from .sim.river_v41 import prepare_river, forecast
            tuning = prepare_river(tuning,{"river":forecast(tuning,1,streams)})
        sim = GatherSim(tuning, scenario, streams, ids, **({"contract_version": "1.2"} if tuning.get("vision") else {}))
        if tuning.get("ruleset_version") in V4_RULESETS:
            sim.receipts, sim.journal, sim.revision, sim.gate = {}, [], 0, None
        return sim
    if mode == "day":
        return DaySim(tuning, scenario, streams, ids, days=days, version="1.2" if tuning.get("vision") else None)
    return QuanSim(tuning, scenario, streams, ids, inventory=inventory)


def _score(sim, tuning):
    if tuning.get("ruleset_version") in V4_RULESETS and hasattr(sim, "ledger"):
        return max(0, sim.summary()["net_business"]) + sim.cfg["score"]["rep_multiplier"] * (sim.rep_u // sim.cfg["reputation_scale"])
    return sim.earned + tuning["score"]["reputation_multiplier"] * math.floor(sim.reputation)


class Session:
    """Một lượt chơi: dựng sim, bước từng tick, lấy snapshot / dòng end."""

    def __init__(self, mode, tuning, scenario, seed, inventory=None, days=1, contract_version="1.0"):
        self.mode = mode
        self.tuning = tuning
        self.contract_version = contract_version
        self.sim = build_sim(mode, tuning, scenario, seed, inventory, days)
        self.tick = 0
        self.sim_tick = 0
        self.phase_tick = 0
        self.paused = False
        self.phase_changed = False  # đổi pha ở bước vừa chạy → runner ghi snapshot

    @property
    def done(self) -> bool:
        return self.sim.done

    def _state(self):
        if self.sim.done:
            return "finished"
        return "paused" if self.paused else "playing"

    def _row(self, name, data, phase=None, day=None):
        row = {"type": "event", "tick": self.tick, "phase": phase if phase is not None else self.sim.phase}
        if self.mode == "day":
            row["day"] = day if day is not None else self.sim.day
        row["name"] = name
        row["data"] = data
        return row

    def initial_events(self) -> list:
        """Sự kiện tick 0 (mode day: day_start → day_plan → phase_start). Ghi TRƯỚC snapshot tick 0."""
        if not hasattr(self.sim, "initial_events"):
            return []
        return [self._row(*e) for e in self.sim.initial_events()]

    def snapshot(self) -> dict:
        sim = self.sim
        s = {"type": "snapshot", "tick": self.tick, "sim_tick": self.sim_tick, "mode": sim.mode,
             "phase": sim.phase, "phase_tick": self.phase_tick, "state": self._state(),
             "time_left_ticks": sim.time_left_ticks, "money": sim.money, "earned": sim.earned,
             "reputation": sim.reputation, "score": _score(sim, self.tuning)}
        s.update(sim.snapshot())
        return s

    def step(self, inp) -> list:
        """Chạy một bước với `inp` (chonoi.inputs.InputState); trả các dòng event (tick = k + 1)."""
        if getattr(self.sim, "gate", None):
            from .errors import BadInput
            raise BadInput("decision_required")
        self.phase_changed = False
        self.tick += 1
        rows = []
        if inp.pressed("pause"):
            if not self.paused:
                self.paused = True
                return [self._row("paused", {})]
            self.paused = False
            rows.append(self._row("resumed", {}))
        elif self.paused:
            return []
        before_seq = getattr(self.sim, "event_seq", 0)
        events = self.sim.step(inp)
        if getattr(self.sim, "event_seq", 0) != before_seq:
            self.sim.revision += 1
        self.sim_tick += 1
        self.phase_tick += 1
        for e in events:
            rows.append(self._row(*e) if len(e) > 2 else self._row(e[0], e[1]))
        if getattr(self.sim, "phase_changed", False):
            self.phase_changed = True
            self.phase_tick = 0
        return rows

    def command_v4(self, envelope, run_id=0, save=None):
        """Stage a complete graph; persist before publication at decision gates."""
        from .sim.depth_v4 import exact, integer, require, validate_command, CommandSyntax
        modal = envelope.get("modal", False) if isinstance(envelope,dict) else False
        fields = ("action_id", "run_id", "expected_revision", "day", "command", "data")
        if isinstance(envelope,dict) and "modal" in envelope:
            require(self.tuning.get("ruleset_version") == "cho-noi-v4.1" and modal is True and self.paused and self.sim.gate is None, "paused modal required")
            require(envelope.get("command") in ("cook.start","counter.take","ticket.release","walkup.respond","inventory.discard","service.close"), "modal command")
            fields += ("modal",)
        exact(envelope, fields, "envelope")
        if type(envelope["action_id"]) is not str or not envelope["action_id"] or not integer(envelope["day"],1) or not (envelope["expected_revision"] is None or integer(envelope["expected_revision"])):
            raise CommandSyntax("invalid envelope types")
        validate_command(envelope["command"],envelope["data"])
        require(self.tuning.get("ruleset_version") in V4_RULESETS, "unsupported mode")
        require(type(envelope["action_id"]) is str and bool(envelope["action_id"]), "action_id")
        require(type(envelope["run_id"]) is type(run_id) and envelope["run_id"] == run_id, "stale run epoch")
        require(type(envelope["command"]) is str and isinstance(envelope["data"], dict), "command/data")
        logical = {key: envelope[key] for key in ("day", "command", "data")}
        try:
            digest = hashlib.sha256(json.dumps(logical, sort_keys=True, allow_nan=False, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()
        except (ValueError, TypeError) as exc:
            from .errors import BadInput
            raise BadInput("v4: invalid command values") from exc
        previous = self.sim.receipts.get(envelope["action_id"])
        if previous:
            require(previous["payload_hash"] == digest, "action_id conflict")
            return copy.deepcopy(previous["result"])
        require(envelope["day"] == self.sim.day, "day mismatch")
        gate = self.sim.gate
        require(not self.done, "campaign complete")
        revision = envelope["expected_revision"]
        require(integer(revision) and revision == self.sim.revision if gate else revision is None, "stale/invalid revision")
        require(gate is not None or not self.paused or modal, "paused")
        stage = copy.deepcopy(self)
        phase_before, day_before = stage.sim.phase, stage.sim.day
        if self.mode == "gather":
            require(envelope["command"] == "inventory.discard", "unsupported gather command")
            exact(envelope["data"],("item_id",),"discard")
            iid = envelope["data"]["item_id"]
            require(type(iid) is str and any(item["id"] == iid for item in stage.sim.hold), "hold item")
            stage.sim.hold[:] = [item for item in stage.sim.hold if item["id"] != iid]
            result = {"ok":True,"command":envelope["command"]}
        else:
            result = stage.sim.apply_command(envelope["command"], envelope["data"])
        stage.sim.revision += 1
        result["revision"] = stage.sim.revision
        stage.sim.journal.append({"day":day_before, "phase":phase_before, "phase_tick":self.phase_tick,
                                  "command":envelope["command"], "data":copy.deepcopy(envelope["data"]), "action_id":envelope["action_id"]})
        stage.sim.receipts[envelope["action_id"]] = {"payload_hash":digest, "result":copy.deepcopy(result)}
        if (phase_before, day_before) != (stage.sim.phase, stage.sim.day):
            if self.tuning.get("ruleset_version") == "cho-noi-v4.1":
                stage.paused = False
            stage.phase_tick = 0
            stage.phase_changed = True
        if (gate or getattr(stage.sim,"gate",None) == "shop") and save is not None:
            save(stage)
        self.__dict__.update(stage.__dict__)
        return result

    def end_row(self) -> dict:
        sim = self.sim
        row = {"type": "end", "ticks": self.tick, "sim_tick": self.sim_tick, "mode": sim.mode,
               "state": "finished" if sim.done else "playing",
               "reason": sim.reason if sim.done else "tick_limit",
               "money": sim.money, "earned": sim.earned, "reputation": sim.reputation,
               "score": _score(sim, self.tuning)}
        if self.mode == "day":
            row["days_completed"] = sim.days_completed
        return row

    def write_inventory_if_done(self, inventory_out):
        """File kho: ghi MỘT lần khi có gather_end; chưa kết thúc thì giữ nguyên file đích."""
        if self.mode == "gather" and self.sim.done and inventory_out:
            write_inventory(inventory_out, self.sim.inventory_items(), version=self.contract_version)


def run(mode, tuning, scenario, seed, frames, ticks, out_path, snapshot_every, inventory=None, inventory_out=None,
        days=1, buttons=BUTTONS_V10, strings=(), contract_version="1.0", decisions=None):
    sess = Session(mode, tuning, scenario, seed, inventory, days, contract_version)
    player = InputPlayer(frames, buttons, strings)
    w = JsonlWriter(out_path)
    try:
        for row in sess.initial_events():
            w.write(row)
        w.write(sess.snapshot())  # tick 0: sau khi dựng scenario, trước mọi input
        last_snapped = -1 if decisions is not None else 0
        decision_index = 0
        def apply_decisions():
            nonlocal decision_index
            if decisions is None:
                return
            from .decisions_v4 import resolve_gate
            from .errors import BadInput
            try:
                while getattr(sess.sim, "gate", None) and not sess.done:
                    resolve_gate(sess, decisions)
                    for row in sess.initial_events():
                        w.write(row)
                while decision_index < len(decisions["runtime"]):
                    command = decisions["runtime"][decision_index]
                    expected = (command["day"],0 if command["phase"] == "gather" else 1,command["phase_tick"])
                    current = (getattr(sess.sim,"day",1), {"gather":0,"quan":1,"shop":2}[sess.sim.phase],sess.phase_tick)
                    if expected > current:
                        break
                    if expected < current or sess.done:
                        raise BadInput("runtime command phase/time skipped")
                    sess.command_v4({"action_id":command["id"],"run_id":0,"expected_revision":None,"day":command["day"],"command":command["command"],"data":command["data"]})
                    decision_index += 1
                    for row in sess.initial_events():
                        w.write(row)
                if getattr(sess.sim, "gate", None) and not sess.done:
                    apply_decisions()
            except BadInput as exc:
                w.write(sess._row("v4_command_rejected",{"reason":str(exc)}))
                sess.sim.done,sess.sim.reason = True,"invalid_command"
        apply_decisions()
        while sess.tick < ticks and not sess.done:
            inp = player.advance(sess.tick)  # bước k đọc input có tick == k
            for row in sess.step(inp):
                w.write(row)
            apply_decisions()
            if sess.tick % snapshot_every == 0 or sess.done or sess.phase_changed:
                w.write(sess.snapshot())
                last_snapped = sess.tick
        if last_snapped != sess.tick:
            w.write(sess.snapshot())
        w.write(sess.end_row())
    finally:
        w.close()
    sess.write_inventory_if_done(inventory_out)
    return sess.sim
