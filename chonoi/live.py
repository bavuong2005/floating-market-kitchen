"""Cửa sổ chơi trực tiếp bằng TRÌNH DUYỆT, chỉ dùng thư viện chuẩn Python.

    python3 -m chonoi.live --mode gather|quan|day [--days N] [--seed N] [--port 8000]

Máy chủ HTTP nhỏ (ThreadingHTTPServer) phục vụ `chonoi/web/index.html` và hai API:
    GET  /state  -> snapshot JSON hiện tại (cùng trường như dòng snapshot của headless) + `meta` + `events`
    POST /input  -> {"move": [a, b], "interact": bool, "catch": bool}   (trạng thái phím đang giữ)
                    v1.1: + "pause", "shop_done" (bool, cạnh lên), "buy": "oxygen"|"hp" (lệnh một lần)
    POST /restart -> chơi lại từ đầu (cùng seed, cùng scenario)
POST /start   -> bắt đầu lượt từ menu; /continue mở pha kế trong mode day
POST /route   -> chọn tuyến đầu ngày; /service-style chọn ưu tiên món trước ca tối

Mô phỏng chạy 60 tick/s trong một luồng nền sau khi bắt đầu, dùng CÙNG lớp sim như headless (qua `runner.Session`).
Client chỉ ĐỌC snapshot và tự bỏ qua trường chưa có, nên luật do nhóm viết thêm trường nào cũng không vỡ.
Ngẫu nhiên vẫn đi qua `Streams` (seed); chỉ nhịp chạy theo đồng hồ thật, không đi vào luật.

v1.1 (TV6, T248): `--mode day [--days N]`; `meta` = tuning của PHA hiện tại + `phase`, `menu`, `day_plan`
(của Ngày), `shop` (catalog nâng cấp), `upgrades`, `active_upgrades`, `day`, `days_completed`; snapshot thêm
`paused` (bool) — để UI (chonoi/web) dựng DayIntro/EveningIntro/Shop/pause chỉ từ /state.
"""

import argparse
import copy
import json
import os
import sys
import threading
import time
import traceback
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .contract import DEFAULT_PATH, load_contract
from .errors import BadInput
from .inputs import BUTTONS_V10, LiveInputs, buttons_for
from .inventory import menu_kinds, read_inventory
from .runner import Session
from .scenario import load_scenario
from .sim.day import missing_day_keys
from .checkpoint import CheckpointError, CheckpointStore, fingerprint
from .rulesets import VERSION, VERSION_V3, VERSION_V4, VERSION_V41, V4_RULESETS, apply_ruleset, load_features

WEB_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")
FEATURES_PATH = os.path.join(os.path.dirname(WEB_DIR), "live-features.json")
TICK_S = 1.0 / 60.0
MAX_BODY = 4096
RECENT_EVENTS = 40


def default_save_path(features) -> str:
    """Hồ sơ chiến dịch mặc định, TÁCH theo ruleset (review bước 7, MAJOR-1).

    Chung một tệp thì lần ghi v3 thứ hai dời chính tệp v3 cũ đè lên `.backup`, xoá hẳn hồ sơ v2 — trong
    khi thông báo lỗi hứa "giữ lại tệp để khôi phục bằng phiên bản cũ". v2/contract giữ `campaign.json`
    như cũ; v3 dùng `campaign-v3.json`, nên người chơi hai ruleset không đè nhau.
    """
    name = "campaign-v3.json" if (features or {}).get("ruleset_version") == VERSION_V3 else "campaign.json"
    if (features or {}).get("ruleset_version") in V4_RULESETS:
        name = "campaign-v41.json" if features["ruleset_version"] == VERSION_V41 else "campaign-v4.json"
    base = Path(os.environ.get("LOCALAPPDATA", str(Path.home() / ".local" / "share")))
    return str(base / "ChoNoi" / name)


class LiveGame:
    """Một lượt chơi + luồng nền bước 60 tick/s. Mọi truy cập trạng thái đi qua khóa."""

    def __init__(self, mode, tuning, scenario, seed, inventory=None, inventory_out=None, days=1, contract=None, features=None, save_path=None):
        version = (contract or {}).get("contract_version", "1.0")
        if (features or {}).get("vision"):
            tuning = apply_ruleset(tuning, features)
        if tuning.get("ruleset_version") in V4_RULESETS:
            version = "1.2"
        fish_per_catch = (features or {}).get("fish_per_catch")
        if mode in ("gather", "day") and fish_per_catch is not None:
            gather = tuning["gather"]
            fish_yield = dict.fromkeys(gather["fish_yield"], fish_per_catch)
            tuning = {**tuning, "gather": {**gather, "fish_yield": fish_yield}}
        seat = (features or {}).get("seat_upgrade")
        if mode == "day" and seat and tuning.get("ruleset_version") not in V4_RULESETS and tuning["shop"]["upgrades"].get("oxygen"):
            upgrades = dict(tuning["shop"]["upgrades"])
            upgrades["seat"] = [{"level": 1, "price": upgrades["oxygen"][0]["price"],
                                "desc": f'{seat["table_id"]} +{seat["patience_bonus_s"]} giây kiên nhẫn'}]
            tuning = {**tuning, "shop": {**tuning["shop"], "upgrades": upgrades}}
        self._args = (mode, tuning, scenario, seed, inventory, days, version)
        self.buttons, self.strings = buttons_for(contract) if contract is not None else (BUTTONS_V10, ())
        self.mode = mode
        self.features = features or {}
        self.restaurant_layout = json.loads(Path(__file__).with_name("restaurant-layout.json").read_text(encoding="utf-8"))
        self.table_footprint = self.restaurant_layout["table_footprint"]
        self.high_tide = None
        if mode == "day" and self.features.get("vision") and tuning.get("ruleset_version") not in V4_RULESETS:
            self.high_tide = json.loads(Path(__file__).with_name("high-tide.json").read_text(encoding="utf-8"))
        self.tuning = tuning
        self.story = None
        if self.features.get("vision"):
            story_path = Path(__file__).with_name(self.features["vision"]["dialogue"])
            self.story = json.loads(story_path.read_text(encoding="utf-8"))
        self.inventory_out = inventory_out
        self._lock = threading.Lock()
        self._request_lock = threading.Lock()
        self._stop = threading.Event()
        self._thread = None
        self.waiting_for_start = True
        self.run_id = 0
        self.selected_route = "shore" if mode == "day" and "shore" in tuning.get("gather", {}).get("route_choices", {}) else None
        hash_material = [tuning, features, days, version]
        if tuning.get("ruleset_version") in V4_RULESETS:
            hash_material += [self.story, self.restaurant_layout]
        self.save_store = CheckpointStore(save_path, fingerprint(hash_material),
                                          self.features.get("ruleset_version", "contract")) if save_path and mode == "day" else None
        self.save_error = None
        self.saved_campaign = None
        self._profile_blocked = False
        self._save_context = None
        self._save_recovered = False
        self.owner = None
        self.owner_seen = 0
        if self.save_store:
            try:
                self.saved_campaign = self.save_store.read()
                self._save_recovered = bool(self.saved_campaign and self.saved_campaign[2])
                if self._save_recovered:
                    self._save_context = "load"
            except (CheckpointError, OSError) as exc:
                self.save_error = str(exc)
                self._profile_blocked = True
                self._save_context = "load"
        self._reset()
        if self.tuning.get("ruleset_version") in V4_RULESETS and not self.saved_campaign and not self.save_error:
            self._save_checkpoint(context="initial")

    def _reset(self):
        self.run_id += 1
        self.special_order = None
        self.day_results = {}
        self.telemetry = {"caught": 0, "missed": 0, "hits": 0, "released": 0, "purchases": [], "menus": []}
        self.actions = {}
        self._served_money = {}
        self.session = Session(*self._args)
        self.inputs = LiveInputs(self.buttons)
        self.events = self.session.initial_events()
        self._saved = False
        self.error = None
        self.waiting_for_start = True

    # --- luồng nền ----------------------------------------------------------------
    def start(self):
        self._thread = threading.Thread(target=self._loop, name="chonoi-sim", daemon=True)
        self._thread.start()

    def stop(self):
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=2)

    def _loop(self):
        nxt = time.perf_counter()
        while not self._stop.is_set():
            if self.waiting_for_start:
                self._stop.wait(0.05)
                nxt = time.perf_counter()
                continue
            nxt += TICK_S
            with self._lock:
                try:
                    if self.owner and time.monotonic() - self.owner_seen > 4:
                        self.inputs = LiveInputs(self.buttons)
                        self.session.paused = True
                        self.owner = None
                    old_phase = getattr(self.session.sim, "phase", self.session.sim.mode)
                    self._tick_once()
                    new_phase = getattr(self.session.sim, "phase", self.session.sim.mode)
                    if self.mode == "day" and old_phase != new_phase:
                        self.waiting_for_start = True
                except Exception:  # luật của nhóm lỗi: báo ra terminal + client, dừng bước (restart để chơi lại)
                    self.error = traceback.format_exc()
                    sys.stderr.write(self.error)
                    self.session.sim.done = True
                    self.session.sim.reason = "error"
            delay = nxt - time.perf_counter()
            if delay > 0:
                self._stop.wait(delay)
            elif delay < -0.25:  # chạy chậm quá thì bỏ bù, tránh chạy dồn
                nxt = time.perf_counter()

    def _tick_once(self):
        s = self.session
        if s.done:
            return
        if getattr(s.sim, "gate", None):
            self.waiting_for_start = True
            return
        old_phase = s.sim.phase
        if s.sim.phase == "quan":
            self._restaurant().require_table_cleanup = True
        self._prepare_features()
        was_paused = s.paused
        rows = s.step(self.inputs.advance())
        if not was_paused and s.paused and self.tuning.get("ruleset_version") == VERSION_V41:
            self.inputs.set([0,0],interact=False,catch=False)
        for row in rows:
            self.events.append(row)
            self._record_day_event(row)
            counter = {"fish_caught": "caught", "catch_missed": "missed", "strike_miss":"missed", "monster_hit": "hits"}.get(row["name"].removeprefix("v4_"))
            if counter:
                self.telemetry[counter] += 1
            if row["name"] == "bought":
                self.telemetry["purchases"].append(row["data"])
        self._prepare_features()
        if old_phase != s.sim.phase or any(row["name"] in ("bought", "boat_loaded", "boat_paid") for row in rows) or s.done:
            self._save_checkpoint()
        del self.events[:-RECENT_EVENTS]
        if s.done and not self._saved:
            self._saved = True
            if self.inventory_out:
                try:
                    s.write_inventory_if_done(self.inventory_out)
                except OSError as e:
                    sys.stderr.write(f"lỗi ghi kho: {e}\n")

    # --- API cho handler -----------------------------------------------------------
    def state_json(self) -> bytes:
        with self._lock:
            snap = self.session.snapshot()
            snap["paused"] = self.session.paused
            snap["run_id"] = self.run_id
            if self.features.get("practice"):
                snap["practice"] = True
            snap["meta"] = self._meta(snap)
            snap["events"] = list(self.events)
            snap["finished"] = self.session.done
            snap["started"] = not self.waiting_for_start
            snap["route"] = self.selected_route
            snap["reason"] = self.session.sim.reason if self.session.done else None
            snap["error"] = self.error
            snap["save_error"] = self.save_error
            snap["saved_campaign"] = self.saved_campaign[1] if self.saved_campaign else None
            snap["ruleset_version"] = self.features.get("ruleset_version", "contract")
            if self.tuning.get("ruleset_version") in V4_RULESETS:
                snap["save_status"] = self._save_status()
                snap["meta"].pop("day_plan", None)
                snap["meta"]["depth_v4"] = self.tuning["depth_v4"]
                snap["meta"]["routes"] = self.tuning["gather"]["route_choices"]
                snap["meta"]["layout"] = self.restaurant_layout
                snap["meta"]["tick_hz"] = self.tuning["tick_hz"]
                snap["checkpoint_notice"] = self.story["checkpoint"]
                if hasattr(self.session.sim,"summary"):
                    snap["v4_story"] = [{"buyer":self.story["buyers"].get(item["buyer"],item["buyer"]),"words":self.story["appointment"].get(item.get("timing") or item["status"],self.story["appointment"].get(item["status"],"")),"dish":item["dish"]} for item in self.session.sim.summary()["appointments"] if item["status"] != "pending"]
                    snap["ending"] = next(ending["title"] for ending in self.story["endings"] if self.session.sim.rep_u >= ending["min_rep_u"])
                if self.tuning.get("ruleset_version") == "cho-noi-v4.1":
                    sim = self.session.sim
                    snap["dialogue"] = copy.deepcopy(self.story["days"].get(str(sim.day),[]))
                    if getattr(sim,"history",None):
                        previous = sim.history[-1]
                        snap["dialogue"].insert(0,{"speaker":"Út Vy","words":("Hôm qua còn thiếu tiền duy trì. Hôm nay mình chọn mẻ vừa sức, giao cho kịp giờ." if previous.get("daily_shortfall",0) else "Hôm qua lời "+str(previous["daily_net_business"])+" tiền sau chi phí. Hôm nay mình xem con nước rồi tính tiếp.")})
                    if hasattr(sim,"summary"):
                        ending_id = snap["depth_v4"]["finance"]["ending"]
                        snap["ending"] = dict(zip(("beloved","open","retry"),(e["title"] for e in self.story["endings"])))[ending_id]
                        summary = sim.summary()
                        snap["v41_review"] = [{"speaker":"Bà Tư","words":("Hôm nay có lãi, mình dành dụm cho ngày mai." if summary["daily_net_business"] > 0 else "Hôm nay chi nhiều hơn thu. Mai mình chọn mẻ vừa sức nghen.")}, {"speaker":"Chú Bảy","words":("Có lời hẹn chưa trọn. Mai con chừa thời gian giao món." if any(a["status"] != "served" for a in summary["appointments"]) else "Sổ hẹn hôm nay đã khép lại. Con xem thu chi rồi nghỉ tay.")}]
                snap["seed"] = self.session.sim.streams._seed if hasattr(self.session.sim, "streams") else self.session.sim.rng._seed
                return json.dumps(snap, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            snap["seed"] = (self.session.sim.streams if self.mode == "day" else self.session.sim.rng)._seed
            if self.story and self.mode == "day":
                day = self.session.sim.day
                previous = self.day_results.get(day - 1)
                dialogue = list(self.story["days"].get(str(day), []))
                if previous:
                    key = "previous_success" if previous["served"] else "previous_empty"
                    dialogue.insert(0, self.story[key])
                    if previous.get("guests"):
                        line = dict(self.story["guest_success"])
                        line["words"] = line["words"].replace("{guest}", previous["guests"][0])
                        dialogue.insert(0, line)
                snap["dialogue"] = dialogue
                snap["ending"] = self.story["ending"]
            if self.special_order:
                snap["special_order"] = self.special_order
            if self.mode == "day":
                snap["day_result"] = self.day_results.get(snap["day"])
                if self.session.done:
                    totals = {}
                    for result in self.day_results.values():
                        for dish, count in result["dishes"].items():
                            totals[dish] = totals.get(dish, 0) + count
                    snap["summary"] = {"money": snap["money"], "score": snap["score"], "reputation": snap["reputation"],
                                       "top_dish": min(totals, key=lambda dish: (-totals[dish], dish), default=None)}
            if snap["phase"] == "quan" and not self.session.done:
                quan = self._restaurant()
                if quan.vision:
                    snap["menu_options"] = quan.menu_options()
                    snap["menu_stock"] = quan._available()
                    prepared = [stove["dish"] for stove in quan.stoves if stove["state"] == "ready"] + [quan.hand]
                    if quan.counter:
                        prepared += quan.counter["slots"]
                    snap["menu_prepared"] = [dish["dish_id"] for dish in prepared if isinstance(dish, dict)]
                    snap["selected_menu"] = quan.selected_menu
                    snap["menu_slots"] = quan.vision["menu_slots"]
                    snap["active_upgrades"] = quan.active_upgrades
                snap["counter"] = quan.counter
                snap["service_action"] = quan.service_action()
                if self.waiting_for_start:
                    snap["cookable"] = [dish for dish, info in quan.cooking_menu().items() if info["can_cook"]]
                    snap["can_skip_empty_shift"] = (self.mode == "day" and not any(info["portions"] for info in quan.menu_options().values())
                                                    and not quan.customers and not quan.hand
                                                    and all(b["state"] == "idle" for b in quan.stoves))
                    snap["has_fallback_meal"] = bool(quan.fallback_dish and not quan.fallback_used)
                snap["nearby_idle_stove"] = quan.nearby_idle_stove()
                snap["nearby_dirty_table"] = quan.nearby_dirty_table()
                if snap["nearby_idle_stove"] is not None:
                    snap["cooking_menu"] = quan.cooking_menu()
            return json.dumps(snap, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    def _restaurant(self):
        sim = self.session.sim
        if self.tuning.get("ruleset_version") in V4_RULESETS and self.mode == "quan":
            return sim.child
        return sim.child if self.mode == "day" else sim

    def preview_v4(self, body):
        from .sim.depth_v4 import exact, integer, require
        exact(body,("day","expected_revision","data"),"preview")
        with self._lock:
            sim = self.session.sim
            require(hasattr(sim,"preview"),"preview unsupported mode")
            require(integer(body["day"],1) and body["day"] == sim.day and integer(body["expected_revision"]) and body["expected_revision"] == sim.revision,"stale preview revision/day")
            result = sim.preview(body["data"])
            result["fee_applied"] = min(sim.money,result["fee_requested"])
            result["bank_after_commit"] = sim.money-result["fee_applied"]+result["market_credit"]
            return {key:value for key,value in result.items() if key not in ("streams","ids")}

    def command_v4(self, body):
        with self._lock:
            checkpoint = None
            def save(stage):
                nonlocal checkpoint
                if not self.save_store:
                    return
                if self._profile_blocked:
                    raise CheckpointError(self.save_error)
                payload = {key:getattr(self,key) for key in ("special_order","day_results","selected_route","events","telemetry","actions")}
                payload["session"] = stage
                label = {"day":stage.sim.day,"phase":stage.sim.phase,"money":stage.sim.money,"finished":stage.done}
                # Freeze the cached checkpoint too; runtime steps mutate stage.
                checkpoint = self._write_checkpoint(payload, label, "gate")
            result = self.session.command_v4(body,run_id=self.run_id,save=save)
            if checkpoint is not None:
                self.saved_campaign = checkpoint
                self._save_succeeded()
            rows = self.session.initial_events()
            self.events.extend(rows)
            for row in rows:
                self._record_day_event(row)
            del self.events[:-RECENT_EVENTS]
            self.waiting_for_start = bool(getattr(self.session.sim,"gate",None))
            return result

    def _save_status(self):
        kind = ("profile_blocked" if self._profile_blocked else "write_failed" if self.save_error
                else "recovered" if self._save_recovered else "ok")
        message = None
        if kind == "profile_blocked":
            message = "Hồ sơ chưa xác thực được. Game không tự ghi đè. Hãy khôi phục hồ sơ hoặc chủ động chơi lại từ ngày 1."
        elif kind == "write_failed":
            if self._save_context == "autosave":
                message = "Tiến độ hiện tại chưa được lưu. Đóng game sẽ trở về checkpoint gần nhất."
            elif self._save_context == "restart":
                message = "Chưa lưu được. Chiến dịch mới chưa được bắt đầu; hãy thử lại."
            elif self._save_context == "initial":
                message = "Chưa lưu được checkpoint đầu tiên. Hãy thử lại lựa chọn khi có thể lưu."
            else:
                message = "Chưa lưu được. Lựa chọn chưa được xác nhận; hãy thử lại."
        elif kind == "recovered":
            message = "Đã khôi phục bản dự phòng."
        return {"kind": kind, "context": self._save_context, "message": message,
                "checkpoint": self.saved_campaign[1] if self.saved_campaign else None,
                "can_resume": bool(self.saved_campaign)}

    def _save_succeeded(self):
        self.save_error = None
        self._profile_blocked = False
        self._save_context = None
        self._save_recovered = False

    def _write_checkpoint(self, payload, label, context):
        try:
            return self.save_store.write(payload, label)
        except (OSError, CheckpointError) as exc:
            self.save_error = str(exc)
            self._save_context = context
            raise

    def _save_checkpoint(self, context="autosave"):
        if not self.save_store:
            return
        if self._profile_blocked:
            return
        payload = {key: getattr(self, key) for key in (
            "session", "special_order", "day_results", "selected_route", "events", "telemetry", "actions")}
        label = {"day": self.session.sim.day, "phase": self.session.sim.phase,
                 "money": self.session.sim.money, "finished": self.session.done}
        try:
            self.saved_campaign = self._write_checkpoint(payload, label, context)
            self._save_succeeded()
        except (OSError, CheckpointError):
            # Tick already advanced RAM. Keep its phase and the last committed cache.
            pass

    def resume_campaign(self):
        with self._lock:
            if not (self.waiting_for_start or self.session.paused) or not self.save_store:
                raise ValueError("Chỉ tiếp tục hồ sơ khi đang ở màn chờ.")
            try:
                saved = self.save_store.read()
            except (CheckpointError, OSError) as exc:
                self._profile_blocked = True
                self.save_error = str(exc)
                self._save_context = "load"
                raise
            if saved is None:
                raise ValueError("Chưa có hồ sơ để tiếp tục.")
            payload, _, recovered = saved
            payload = copy.deepcopy(payload)
            for key in ("session", "special_order", "day_results", "selected_route", "events"):
                setattr(self, key, payload[key])
            self.telemetry = payload.get("telemetry", self.telemetry)
            self.actions = payload.get("actions", {})
            self.inputs = LiveInputs(self.buttons)
            self.session.paused = False
            self.waiting_for_start = True
            self.run_id += 1
            self.error = None
            self._saved = self.session.done
            self.saved_campaign = saved
            self._save_succeeded()
            self._save_recovered = recovered
            self._save_context = "load" if recovered else None

    def claim_control(self, client):
        if not client:
            return
        with self._lock:
            now = time.monotonic()
            if self.owner and self.owner != client and now - self.owner_seen < 3:
                raise ValueError("Một cửa sổ khác đang điều khiển. Chuyển về cửa sổ đó hoặc chờ 3 giây.")
            self.owner, self.owner_seen = client, now

    def lose_focus(self):
        with self._lock:
            self.inputs = LiveInputs(self.buttons)
            if not self.waiting_for_start and not self.session.done:
                self.session.paused = True
            self.owner = None

    def _prepare_features(self):
        if self.tuning.get("ruleset_version") in V4_RULESETS:
            return
        sim = self.session.sim
        if (self.high_tide and sim.day == self.high_tide["day"]
                and sim.phase in ("gather", "quan") and not hasattr(sim.child, "tide")):
            sim.child.tide = self.high_tide
            if sim.phase == "quan":
                sim.child.boat_tray = []
        if self.mode == "day" and sim.phase == "gather":
            if self.special_order and self.special_order["day"] != sim.day:
                self.special_order = None
            cfg = self.features.get("special_order", {})
            dish = cfg.get("dishes", {}).get(str(sim.day))
            if (dish and sim.day >= cfg["first_day"] and dish in self.tuning["menu"]
                    and dish in sim.day_plan["dishes"]
                    and (not self.special_order or self.special_order["day"] != sim.day)):
                recipe = self.tuning["menu"][dish]
                self.special_order = {"day": sim.day, "dish": dish, "recipe": recipe["recipe"],
                                      "bonus": int(recipe["price"] * cfg["bonus_ratio"]), "status": "offered"}
        if sim.phase == "quan":
            quan = self._restaurant()
            quan.manual_cooking = True
            quan.table_footprint = self.table_footprint
            quan.layout_obstacles = self.restaurant_layout
            seat = self.features.get("seat_upgrade")
            if self.mode == "day" and seat and sim.state.active_upgrades.get("seat"):
                quan.table_patience_bonus[seat["table_id"]] = seat["patience_bonus_s"]
            config = self.features.get("counter")
            if config and quan.counter is None:
                quan.counter = {"id": "QUAY", **config, "slots": [None] * config["slots"]}
            order = self.special_order
            if order and order["status"] == "accepted":
                available = quan._available()
                order["status"] = "waiting" if all(available.get(k, 0) >= n for k, n in order["recipe"].items()) else "missing"
                quan.special_order = order
        elif sim.phase == "shop" and self.special_order and self.special_order["status"] in ("waiting", "serving"):
            self.special_order["status"] = "missed"

    def _record_day_event(self, event):
        if self.mode != "day":
            return
        day, name, data = event["day"], event["name"].removeprefix("v4_"), event["data"]
        if day not in self.day_results:
            self.day_results[day] = {"served": 0, "left": 0, "money": 0, "tip": 0, "bonus": 0,
                                     "stock_in": {}, "dishes": {}, "reputation": self.session.sim.reputation}
        result = self.day_results[day]
        if name == "ticket_settled":
            result["served" if data["status"] == "served" else "left"] += 1
            result["money"] += data.get("credit",0)
            result["tip"] += data.get("tip",0)
        elif name == "gather_end":
            result["stock_in"] = data["inventory"]["items"]
        elif name == "boat_paid":
            result["money"] += data["amount"]
            result["served"] += data["portions"]
            result["dishes"][data["dish"]] = result["dishes"].get(data["dish"], 0) + data["portions"]
        elif name == "served":
            result["served"] += 1
            dish = data["dish_id"]
            result["dishes"][dish] = result["dishes"].get(dish, 0) + 1
        elif name == "customer_left" and data.get("reason") == "patience":
            result["left"] += 1
        elif name == "boat_paid":
            result["money"] += data["amount"]
            result["served"] += data["portions"]
            dish = data["dish"]
            result["dishes"][dish] = result["dishes"].get(dish, 0) + data["portions"]
        elif name == "paid":
            result["money"] += data["base_price"]
            result["tip"] += data["tip"]
            result["bonus"] += data.get("special_bonus", 0)
            if data.get("guest_name"):
                result.setdefault("guests", [])
                if data["guest_name"] not in result["guests"]:
                    result["guests"].append(data["guest_name"])
        elif name == "quan_end":
            result["rep_delta"] = round(data["reputation"] - result["reputation"], 2)
            result["reputation"] = data["reputation"]

    def choose_special_order(self, choice):
        with self._lock:
            order = self.special_order
            if (choice not in ("accept", "decline") or self.session.sim.phase != "gather"
                    or not self.waiting_for_start or not order or order["status"] != "offered"):
                raise ValueError("Món hẹn chỉ chọn được trước khi xuống sông.")
            order["status"] = "accepted" if choice == "accept" else "declined"

    def choose_menu(self, dishes):
        with self._lock:
            if self.session.sim.phase != "quan" or not self.waiting_for_start:
                raise ValueError("Chọn thực đơn trước khi mở ca.")
            self._restaurant().select_menu(dishes)
            self.telemetry["menus"].append({"day": getattr(self.session.sim, "day", 1), "dishes": list(dishes)})

    def commitment_action(self, action, card_id):
        """Nhận/bỏ đơn hẹn (pha sáng, trước khi xuống sông) hoặc nhả đơn (ca tối đang chạy) — v3 (US2/US5.7).

        Chỉ chế độ day + ruleset cho-noi-v3 mới có sổ đơn. `accept`/`decline` gọi `DaySim` (chỉ khi
        `phase == "gather"` và đang chờ bắt đầu); `release` gọi `QuanSim.release_commitment` (chỉ khi ca
        tối đang chạy). `BadInput` của luật đổi thành `ValueError` để handler trả 400 rõ ràng.
        """
        if not isinstance(action, str) or action not in ("accept", "decline", "release"):
            raise ValueError("action phải là accept, decline hoặc release.")
        if not isinstance(card_id, str) or not card_id:
            raise ValueError("id phải là chuỗi khác rỗng.")
        with self._lock:
            session = self.session
            if self.mode != "day" or self.features.get("ruleset_version") != VERSION_V3:
                raise ValueError("Đơn hẹn chỉ có ở chế độ day với ruleset cho-noi-v3.")
            if action in ("accept", "decline"):
                if session.sim.phase != "gather" or not self.waiting_for_start or session.done:
                    raise ValueError("Chỉ nhận hoặc bỏ đơn trước khi xuống sông.")
                sim = session.sim
                try:
                    rows = sim.accept_commitment(card_id) if action == "accept" else sim.decline_commitment(card_id)
                except BadInput as exc:
                    raise ValueError(str(exc))
            else:
                if session.sim.phase != "quan" or self.waiting_for_start or session.paused or session.done:
                    raise ValueError("Chỉ nhả đơn khi ca tối đang chạy.")
                try:
                    rows = self._restaurant().release_commitment(card_id)
                except BadInput as exc:
                    raise ValueError(str(exc))
            for name, data in rows:
                self.events.append(session._row(name, data))
            del self.events[:-RECENT_EVENTS]
            self._save_checkpoint()

    def discard_item(self, item_id):
        with self._lock:
            if self.session.sim.phase != "gather" or self.session.paused or self.waiting_for_start or self.session.done:
                raise ValueError("Chỉ thả đồ khi đang thu thập.")
            gather = self.session.sim.child if self.mode == "day" else self.session.sim
            item = next((item for item in gather.hold if isinstance(item, dict) and item["id"] == item_id), None)
            if item is None:
                raise ValueError("Đồ đã được thay đổi, hãy chọn lại.")
            gather.hold.remove(item)
            self.telemetry["released"] += 1
            self.events.append(self.session._row("item_released", {"item_id": item_id, "kind": item["kind"]}))

    def take_counter_dish(self, slot):
        with self._lock:
            session = self.session
            if session.sim.phase != "quan" or session.paused or session.done or self.waiting_for_start:
                raise ValueError("Chỉ lấy món ở quầy trong ca tối đang chạy.")
            self.events.append(session._row(*self._restaurant().take_counter_dish(slot)))
            del self.events[:-RECENT_EVENTS]

    def cook(self, stove_id, dish_id):
        if not isinstance(stove_id, str) or not isinstance(dish_id, str):
            raise ValueError("Bếp và món phải là chuỗi.")
        with self._lock:
            session = self.session
            if session.sim.phase != "quan" or session.paused or session.done or self.waiting_for_start:
                raise ValueError("Chỉ nấu được trong ca tối đang chạy.")
            event = self._restaurant().cook_choice(stove_id, dish_id)
            self.events.append(session._row(*event))
            del self.events[:-RECENT_EVENTS]
            if hasattr(self._restaurant(), "boat_tray"):
                self._save_checkpoint()

    def _meta(self, snap) -> dict:
        """Tuning của pha hiện tại (gather/quan) + dữ liệu cho UI. Gather/quan độc lập giữ như v1.0."""
        if self.mode == "quan":
            return {**self.tuning["quan"], "menu": self.tuning["menu"], "vision": self.tuning.get("vision")}
        if self.mode != "day":
            return {**self.tuning[self.mode], "vision": self.tuning.get("vision")}
        phase = snap["phase"]
        meta = dict(self.tuning.get(phase, {})) if phase in ("gather", "quan") else {}
        if self.tuning.get("vision"):
            meta["vision"] = self.tuning["vision"]
        sim = self.session.sim
        meta.update({"phase": phase, "menu": self.tuning["menu"], "day_plan": snap.get("day_plan"),
                     "shop": self.tuning["shop"], "upgrades": snap.get("upgrades"),
                     "active_upgrades": snap.get("active_upgrades"), "day": snap.get("day"),
                     "days": sim.days, "days_completed": sim.days_completed})
        return meta

    def set_input(self, body: dict):
        move = body.get("move")
        if move is not None:
            ok = (isinstance(move, list) and len(move) == 2 and
                  all(isinstance(c, (int, float)) and not isinstance(c, bool) and abs(c) <= 1 for c in move))
            if not ok:
                raise ValueError("move phải là [a, b] trong [-1, 1]")
        buttons = {}
        for b in self.buttons:
            if b in body:
                if not isinstance(body[b], bool):
                    raise ValueError(f"{b} phải là boolean")
                buttons[b] = body[b]
        buy = None
        if "buy" in self.strings and "buy" in body:
            buy = body["buy"]
            if not (isinstance(buy, str) and buy):
                raise ValueError("buy phải là chuỗi khác rỗng")
        with self._lock:
            self.inputs.set(move, buy=buy, **buttons)

    def restart(self, seed=None):
        with self._lock:
            args = self._args
            if seed is not None:
                if self.tuning.get("ruleset_version") != "cho-noi-v4.1" or type(seed) is not int or seed not in self.tuning["depth_v4"]["challenge_seeds"] or not self.session.done:
                    raise ValueError("challenge seed requires a completed campaign")
                args = (*self._args[:3],seed,*self._args[4:])
            if self.tuning.get("ruleset_version") not in V4_RULESETS or not self.save_store:
                self._args = args
                self._reset()
                return
            # The confirmed new campaign replaces even an incompatible profile.
            # Prepare separately so a failed write leaves the current run intact.
            stage = copy.copy(self)
            stage._args = args
            stage._reset()
            payload = copy.deepcopy({key: getattr(stage, key) for key in (
                "session", "special_order", "day_results", "selected_route",
                "events", "telemetry", "actions")})
            label = {"day": stage.session.sim.day, "phase": stage.session.sim.phase,
                     "money": stage.session.sim.money, "finished": stage.session.done}
            stage.saved_campaign = self._write_checkpoint(payload, label, "restart")
            stage._save_succeeded()
            self.__dict__.update(stage.__dict__)

    def select_route(self, route):
        choices = self.tuning.get("gather", {}).get("route_choices", {})
        if not isinstance(route, str) or route not in choices:
            raise ValueError("tuyến thu hoạch không hợp lệ")
        with self._lock:
            if not self.waiting_for_start or self.mode != "day" or self.session.sim.phase != "gather":
                raise ValueError("chỉ chọn tuyến trước khi bắt đầu Ngày")
            self.selected_route = route

    def begin(self):
        with self._lock:
            if not self.waiting_for_start:
                return
            if self.session.tick == 0:
                self._prepare_features()
                self._save_checkpoint()
            if (self.mode == "day" and self.session.sim.phase == "gather"
                    and self.selected_route):
                choice = self.tuning["gather"]["route_choices"][self.selected_route]
                child = self.session.sim.child
                child.pos = [float(value) for value in choice["start_pos"]]
                child.oxygen_ticks = max(0, child.oxygen_ticks - int(round(choice["oxygen_cost_s"] * 60)))
            if self.session.sim.phase == "gather" and self.special_order and self.special_order["status"] == "offered":
                self.special_order["status"] = "declined"
            self.waiting_for_start = False

    def continue_phase(self, empty_choice=None):
        with self._lock:
            if empty_choice is not None:
                if (empty_choice not in ("porridge", "close") or self.mode != "day"
                        or self.session.sim.phase != "quan" or not self.waiting_for_start):
                    raise ValueError("Lựa chọn ca tối không hợp lệ.")
                quan = self._restaurant()
                if any(info["portions"] for info in quan.menu_options().values()) or quan.customers or quan.hand or any(b["state"] != "idle" for b in quan.stoves):
                    raise ValueError("Chỉ áp dụng khi quán chưa có khách và nguyên liệu chưa đủ một món.")
                if empty_choice == "close":
                    quan.time_left_ticks = 1  # Chốt qua vòng tick bình thường để bàn giao đúng một lần.
                elif not quan.fallback_dish or quan.fallback_used:
                    raise ValueError("Ca này không có món dự phòng.")
            if self.mode == "day":
                quan = self._restaurant()
                if self.session.sim.phase == "quan" and quan.vision and not empty_choice and quan.selected_menu is None:
                    options = quan.menu_options()
                    if any(info["portions"] for info in options.values()):
                        raise ValueError("Hãy chọn thực đơn trước khi mở quán.")
                self.waiting_for_start = False

    def select_service_style(self, style):
        styles = self.tuning.get("quan", {}).get("service_styles", {})
        if not isinstance(style, str) or style not in styles:
            raise ValueError("kiểu phục vụ không hợp lệ")
        with self._lock:
            if (self.mode != "day" or self.session.sim.phase != "quan"
                    or not self.waiting_for_start):
                raise ValueError("chỉ chọn kiểu phục vụ trong ca tối")
            self.session.sim.child.order_style = style


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    game: LiveGame = None  # gán trên lớp con trong make_server

    def log_message(self, fmt, *args):  # yên lặng
        pass

    def _send(self, code, body: bytes, ctype="application/json; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (ConnectionResetError, BrokenPipeError):
            pass

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/state":
            self._send(200, self.game.state_json())
        elif path == "/report":
            with self.game._lock:
                report = {"ruleset": self.game.features.get("ruleset_version", "contract"),
                          "seed": self.game._args[3], "telemetry": self.game.telemetry, "days": self.game.day_results}
                if self.game.tuning.get("ruleset_version") == VERSION_V41 and hasattr(self.game.session.sim,"history"):
                    sim = self.game.session.sim
                    report.update(campaign=sim.history,decisions=sim.journal,metrics=sim.activity,summary=sim.summary(),human_results=None)
                self._send(200, json.dumps(report, ensure_ascii=False).encode("utf-8"))
        elif path in ("/", "/index.html"):
            try:
                page = "v4.html" if self.game.tuning.get("ruleset_version") in V4_RULESETS else "index.html"
                with open(os.path.join(WEB_DIR, page), "rb") as f:
                    self._send(200, f.read(), "text/html; charset=utf-8")
            except OSError:
                self._send(404, b'{"error":"thieu index.html"}')
        else:
            # file tĩnh trong chonoi/web/ (vd. pixi.min.js); chặn thoát khỏi thư mục web
            rel = path.lstrip("/")
            file_path = os.path.abspath(os.path.join(WEB_DIR, rel))
            if file_path.startswith(os.path.abspath(WEB_DIR) + os.sep) and os.path.isfile(file_path):
                ctype = {".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
                         ".json": "application/json; charset=utf-8", ".png": "image/png",
                         ".svg": "image/svg+xml", ".ico": "image/x-icon",
                         ".mjs": "application/javascript; charset=utf-8", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".bin": "application/octet-stream", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8"}.get(os.path.splitext(file_path)[1].lower(), "application/octet-stream")
                try:
                    with open(file_path, "rb") as f:
                        self._send(200, f.read(), ctype)
                    return
                except OSError:
                    pass
            self._send(404, b'{"error":"khong co"}')

    def do_POST(self):
        with self.game._request_lock:
            self._post()

    def _post_v4(self, path, raw):
        from .sim.depth_v4 import strict_json, require
        legacy = {"/start","/continue","/commitment","/menu","/cook","/route","/service-style","/special-order","/counter","/discard"}
        if path in legacy:
            self._send(409,b'{"error":"Use /v4/command"}')
            return True
        if path not in {"/v4/preview","/v4/command","/input","/focus","/heartbeat","/resume","/restart"}:
            self._send(404,b'{"error":"unknown endpoint"}')
            return True
        try:
            body = strict_json(raw.decode("utf-8") or "{}")
            require(isinstance(body,dict),"body object")
            client = self.headers.get("X-Chonoi-Client")
            require(type(client) is str and bool(client),"owner required")
            if path != "/focus":
                self.game.claim_control(client)
            result = {"ok":True}
            if path == "/v4/preview":
                result = self.game.preview_v4(body)
            elif path == "/v4/command":
                result = self.game.command_v4(body)
            elif path == "/input":
                require(self.headers.get("X-Chonoi-Run") == str(self.game.run_id),"stale run epoch")
                if not getattr(self.game.session.sim,"gate",None):
                    self.game.set_input(body)
                    if self.game.mode == "gather":
                        self.game.waiting_for_start = False
            elif path == "/focus":
                if client == self.game.owner:
                    self.game.lose_focus()
            elif path == "/restart":
                require(set(body) <= {"seed"},"restart fields")
                self.game.restart(body.get("seed"))
            elif path == "/resume":
                self.game.resume_campaign()
                self.game.waiting_for_start = bool(getattr(self.game.session.sim,"gate",None))
            self._send(200,json.dumps(result,ensure_ascii=False).encode("utf-8"))
        except CheckpointError:
            self._send(409,b'{"error":"save_error"}')
        except (BadInput,ValueError,UnicodeDecodeError) as exc:
            message = str(exc)
            syntax = any(word in message for word in ("invalid JSON","duplicate JSON","nonfinite","body object"))
            self._send(400 if syntax else getattr(exc,"status",409),json.dumps({"error":message}).encode())
        except OSError as exc:
            self.game.save_error = str(exc)
            self._send(409,b'{"error":"save_error"}')
        return True

    def _post(self):
        path = self.path.split("?", 1)[0]
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = -1
        if n < 0 or n > MAX_BODY:
            self._send(400, b'{"error":"body sai"}')
            return
        raw = self.rfile.read(n) if n else b""
        if self.game.tuning.get("ruleset_version") in V4_RULESETS:
            if self._post_v4(path,raw):
                return
        request_id = self.headers.get("X-Chonoi-Action")
        request_key = (self.headers.get("X-Chonoi-Client", ""), request_id)
        digest = fingerprint([path, raw.decode("utf-8", errors="replace")])
        try:
            if request_id:
                with self.game._lock:
                    previous = self.game.actions.get(request_key)
                if previous:
                    if previous != digest:
                        raise ValueError("Mã thao tác đã được dùng cho yêu cầu khác.")
                    self._send(200, b'{"ok":true,"replayed":true}')
                    return
            if path not in ("/focus",):
                self.game.claim_control(self.headers.get("X-Chonoi-Client"))
            if path == "/input":
                body = json.loads(raw.decode("utf-8") or "{}")
                if not isinstance(body, dict):
                    raise ValueError("body phải là object")
                self.game.set_input(body)
            elif path == "/restart":
                self.game.restart()
            elif path == "/start":
                self.game.begin()
            elif path == "/resume":
                self.game.resume_campaign()
            elif path == "/focus":
                if self.headers.get("X-Chonoi-Client") == self.game.owner:
                    self.game.lose_focus()
            elif path == "/heartbeat":
                pass
            elif path == "/continue":
                body = json.loads(raw.decode("utf-8") or "{}")
                if not isinstance(body, dict) or set(body) - {"empty_choice"}:
                    raise ValueError("Lựa chọn ca tối không hợp lệ.")
                self.game.continue_phase(body.get("empty_choice"))
            elif path == "/route":
                body = json.loads(raw.decode("utf-8") or "{}")
                if not isinstance(body, dict) or set(body) != {"route"}:
                    raise ValueError("route phải là object chỉ có trường route")
                self.game.select_route(body["route"])
            elif path == "/service-style":
                body = json.loads(raw.decode("utf-8") or "{}")
                if not isinstance(body, dict) or set(body) != {"style"}:
                    raise ValueError("style phải là object chỉ có trường style")
                self.game.select_service_style(body["style"])
            elif path == "/commitment":
                body = json.loads(raw.decode("utf-8") or "{}")
                if not isinstance(body, dict) or set(body) != {"action", "id"}:
                    raise ValueError("Cần action và id.")
                self.game.commitment_action(body["action"], body["id"])
            elif path == "/cook":
                body = json.loads(raw.decode("utf-8") or "{}")
                if not isinstance(body, dict) or set(body) != {"stove", "dish"}:
                    raise ValueError("Cần chọn một bếp và một món.")
                self.game.cook(body["stove"], body["dish"])
            elif path == "/menu":
                body = json.loads(raw.decode("utf-8") or "{}")
                self.game.choose_menu(body.get("dishes"))
            elif path == "/discard":
                body = json.loads(raw.decode("utf-8") or "{}")
                self.game.discard_item(body.get("item_id"))
            elif path in ("/counter", "/special-order"):
                body = json.loads(raw.decode("utf-8") or "{}")
                field = "slot" if path == "/counter" else "choice"
                if not isinstance(body, dict) or set(body) != {field}:
                    raise ValueError("Lựa chọn không hợp lệ.")
                if field == "slot":
                    self.game.take_counter_dish(body[field])
                else:
                    self.game.choose_special_order(body[field])
            else:
                self._send(404, b'{"error":"khong co"}')
                return
        except (ValueError, UnicodeDecodeError) as e:
            self._send(400, json.dumps({"error": str(e)}).encode("utf-8"))
            return
        if request_id:
            with self.game._lock:
                self.game.actions[request_key] = digest
                if len(self.game.actions) > 512:
                    self.game.actions.pop(next(iter(self.game.actions)))
        self._send(200, b'{"ok":true}')


class LiveServer:
    """Máy chủ + mô phỏng. port=0 -> cổng ngẫu nhiên (đọc `.port`)."""

    def __init__(self, game: LiveGame, host="127.0.0.1", port=8000):
        handler = type("Handler", (_Handler,), {"game": game})
        self.game = game
        server_type = type("LocalHTTPServer", (ThreadingHTTPServer,), {"allow_reuse_address": os.name != "nt"})
        self.httpd = server_type((host, port), handler)
        self.httpd.daemon_threads = True
        self.host = host
        self.port = self.httpd.server_address[1]
        self._thread = None

    @property
    def url(self):
        return f"http://{self.host}:{self.port}/"

    def start(self):
        self.game.start()
        self._thread = threading.Thread(target=self.httpd.serve_forever, name="chonoi-http", daemon=True)
        self._thread.start()

    def stop(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        if self._thread:
            self._thread.join(timeout=2)
        self.game.stop()


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="chonoi.live", description="Chơi trực tiếp trên trình duyệt (starter).")
    p.add_argument("--mode", required=True, choices=["gather", "quan", "day"])
    p.add_argument("--days", type=int, default=None, help="chỉ với day: số Ngày 1–5 (mặc định 1)")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--port", type=int, default=8000, help="0 = cổng ngẫu nhiên")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--scenario")
    p.add_argument("--save", help="đường dẫn hồ sơ chiến dịch")
    p.add_argument("--ruleset", choices=("v2", "v3", "v4", "v4.1", VERSION, VERSION_V3, *V4_RULESETS), default="v2",
                   help="v2 (mặc định) hoặc v3; nhận cả tên đầy đủ cho-noi-v2/cho-noi-v3")
    p.add_argument("--practice", action="store_true", help="luyện gather hoặc quan")
    p.add_argument("--inventory", help="chỉ với quan: nạp kho từ file")
    p.add_argument("--inventory-out", dest="inventory_out", help="chỉ với gather: ghi kho khi kết thúc buổi")
    a = p.parse_args(argv)
    try:
        if a.inventory and a.mode != "quan":
            raise BadInput("--inventory chỉ dùng với quan")
        if a.inventory_out and a.mode != "gather":
            raise BadInput("--inventory-out chỉ dùng với gather")
        if a.days is not None and a.mode != "day":
            raise BadInput("--days chỉ dùng với --mode day")
        days = 1 if a.days is None else a.days
        if not (1 <= days <= 5):
            raise BadInput("--days phải là số nguyên từ 1 đến 5")
        if a.mode == "day" and (a.inventory or a.inventory_out):
            raise BadInput("--inventory/--inventory-out không dùng với day")
        contract = load_contract(os.environ.get("CHONOI_CONTRACT") or DEFAULT_PATH)
        tuning = contract["tuning"]
        if a.mode == "day" and missing_day_keys(tuning):
            raise BadInput(f"--mode day: contract chưa có khóa {', '.join(missing_day_keys(tuning))} (chờ TV1)")
        ruleset = {"v2": VERSION, "v3": VERSION_V3, "v4": VERSION_V4, "v4.1": VERSION_V41}.get(a.ruleset, a.ruleset)
        features = load_features(ruleset)
        if a.days is None and a.mode == "day" and ruleset == VERSION_V41:
            days = 5
        validation_tuning = apply_ruleset(tuning,features) if ruleset in V4_RULESETS else tuning
        scenario = load_scenario(a.scenario, a.mode, validation_tuning)
        inventory = read_inventory(a.inventory, version="1.2" if ruleset in V4_RULESETS else contract["contract_version"]) if a.inventory else None
        if inventory is not None and "stock" in scenario:
            raise BadInput("vừa có quan.stock vừa có --inventory")
        if a.practice:
            if a.mode == "day" or a.scenario or a.inventory:
                raise BadInput("--practice dùng gather hoặc quan với dữ liệu mẫu")
            if a.mode == "quan":
                scenario["stock"] = features["practice_stock"]
            features["practice"] = True
        save_path = a.save
        if a.mode == "day" and not a.scenario and save_path is None:
            save_path = default_save_path(features)
        game = LiveGame(a.mode, tuning, scenario, a.seed, inventory, a.inventory_out, days=days, contract=contract, features=features, save_path=save_path)
        server = LiveServer(game, a.host, a.port)
    except BadInput as e:
        sys.stderr.write(f"đầu vào sai: {e}\n")
        return 2
    except OSError as e:
        sys.stderr.write(f"không mở được cổng {a.port}: {e}\n")
        return 1
    server.start()
    print(f"Mở trình duyệt tại {server.url}  (chế độ {a.mode}, seed {a.seed}). Ctrl+C để dừng.", flush=True)
    try:
        while True:
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main())
