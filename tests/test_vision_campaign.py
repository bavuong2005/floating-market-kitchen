import copy
import json
from pathlib import Path
import tempfile
import unittest
import urllib.request
import urllib.error

from chonoi.checkpoint import CheckpointStore, pack, unpack
from chonoi.contract import load_contract
from chonoi.inputs import InputState
from chonoi.live import LiveGame, LiveServer
from chonoi.rulesets import apply_vision, load_features
from chonoi.runner import Session
from chonoi.sim.fish import alert_fish


class VisionCampaignTests(unittest.TestCase):
    def setUp(self):
        self.contract = load_contract()
        self.features = load_features()

    def game(self, save=None, scenario=None):
        return LiveGame("day", self.contract["tuning"], scenario or {}, 7, days=5,
                        contract=self.contract, features=self.features, save_path=save)

    def test_checkpoint_roundtrip_preserves_rng_and_shared_state(self):
        game = self.game()
        game.begin()
        for _ in range(200):
            game._tick_once()
        original = game.session
        restored = unpack(pack({"session": original}))["session"]
        self.assertIs(restored.sim.streams, restored.sim.child.rng)
        self.assertIs(restored.sim.ids, restored.sim.child.ids)
        for _ in range(500):
            inp = InputState((0.25, 0), {}, set())
            self.assertEqual(original.step(inp), restored.step(inp))
        self.assertEqual(original.snapshot(), restored.snapshot())

    def test_atomic_save_resume_backup_and_incompatible_rules(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = str(Path(tmp) / "campaign.json")
            game = self.game(path)
            game.begin()
            first = game.session.snapshot()
            game.session.sim.child.time_left_ticks = 1
            game._tick_once()
            self.assertEqual(game.session.sim.phase, "quan")
            after = self.game(path)
            self.assertIsNotNone(after.saved_campaign)
            after.resume_campaign()
            self.assertEqual(after.session.snapshot(), game.session.snapshot())
            self.assertTrue(after.waiting_for_start)
            Path(path).write_text("damaged", encoding="utf-8")
            recovered = self.game(path)
            recovered.resume_campaign()
            self.assertEqual(recovered.session.snapshot(), first)
            with self.assertRaises(ValueError):
                CheckpointStore(path, "different-rules").read()

    def test_restore_shop_keeps_shared_wallet_and_applies_upgrade_next_day(self):
        game = self.game()
        sim = game.session.sim
        game.begin()
        sim.child.time_left_ticks = 1
        game._tick_once()
        game.begin()
        sim.child.time_left_ticks = 1
        game._tick_once()
        sim.state.money = 500
        restored = unpack(pack(game.session))
        self.assertIs(restored.sim.state, restored.sim.child.day)
        restored.step(InputState((0, 0), {}, set(), "cooler"))
        self.assertEqual(restored.sim.money, 340)
        restored.step(InputState((0, 0), {}, {"shop_done"}))
        self.assertEqual(restored.sim.state.active_upgrades["cooler"], 1)

    def test_menu_validation_and_shared_ingredients(self):
        tuning = apply_vision(self.contract["tuning"], self.features)
        session = Session("quan", tuning, {"stock": {"ca_loc": 1, "bong_dien_dien": 1}}, 7)
        quan = session.sim
        quan.select_menu(["ca_loc_nuong_trui", "canh_chua_ca_loc"])
        self.assertEqual(len(quan.stock), 2)
        quan.phase_tick = quan.t["first_customer_tick"]
        quan._spawn_customer([])
        self.assertEqual(len(quan.customers), 1)
        quan.phase_tick += round(quan.t["customer_interval_s"] * 60)
        quan._spawn_customer([])
        self.assertEqual(len(quan.customers), 1)
        with self.assertRaises(ValueError):
            quan.select_menu(["lau_mam"])
        with self.assertRaises(ValueError):
            quan.select_menu(["ca_loc_nuong_trui", "ca_loc_nuong_trui"])

    def test_special_order_ingredients_are_protected_before_customer_sits(self):
        tuning = apply_vision(self.contract["tuning"], self.features)
        quan = Session("quan", tuning, {"stock": {"ca_loc": 1, "bong_dien_dien": 1}}, 7).sim
        quan.special_order = {"dish": "ca_loc_nuong_trui", "bonus": 15, "status": "waiting"}
        self.assertFalse(quan.cooking_menu()["canh_chua_ca_loc"]["can_cook"])
        self.assertTrue(quan.cooking_menu()["ca_loc_nuong_trui"]["can_cook"])
        quan.pos = list(quan.stoves[0]["pos"])
        with self.assertRaises(ValueError):
            quan.cook_choice("B1", "canh_chua_ca_loc")
        quan.cook_choice("B1", "ca_loc_nuong_trui")
        quan.phase_tick = quan.t["first_customer_tick"]
        quan._spawn_customer([])
        self.assertEqual(quan.customers[0]["order_status"], "assigned")
        self.assertTrue(quan.customers[0]["special_order"])

    def test_turn_fish_can_only_apply_once_and_never_consumes_second_portion(self):
        tuning = apply_vision(self.contract["tuning"], self.features)
        quan = Session("quan", tuning, {"stock": {"ca_loc": 2}}, 7).sim
        quan.pos = list(quan.stoves[0]["pos"])
        quan.cook_choice("B1", "ca_loc_nuong_trui")
        quan.phase_tick = quan.stoves[0]["dish"]["fire_due"]
        self.assertEqual(quan._interact()[0], "fish_turned")
        self.assertIsNone(quan._interact())
        self.assertEqual(len(quan.stock), 1)

    def test_fish_warning_precedes_dash(self):
        config = self.features["vision"]["fish"]
        fish = [{"id": "F1", "kind": "ca_loc", "pos": [5, 5], "heading_deg": 0}]
        alert_fish(fish, [4, 5], config)
        self.assertEqual(fish[0]["behavior"], "warning")
        for _ in range(config["warning_ticks"] - 1):
            alert_fish(fish, [4, 5], config)
        self.assertEqual(fish[0]["behavior"], "warning")
        alert_fish(fish, [4, 5], config)
        self.assertEqual(fish[0]["behavior"], "dash")
        self.assertEqual(fish[0]["heading_deg"], 0)

    def test_cooler_only_preserves_configured_number_of_individuals(self):
        tuning = apply_vision(self.contract["tuning"], self.features)
        quan = Session("quan", tuning, {"stock": {"ca_loc": 5}}, 1).sim
        quan.active_upgrades["cooler"] = 1
        for tick in range(1, 121):
            quan.phase_tick = tick
            quan._decay_stock([])
        units = list(quan._units.values())
        self.assertEqual(units[:4], [23940] * 4)
        self.assertEqual(units[4], 23880)

    def test_favorite_guest_keeps_identity_and_spawns_once(self):
        tuning = apply_vision(self.contract["tuning"], self.features)
        quan = Session("quan", tuning, {"stock": {"ca_loc": 5}}, 1).sim
        quan.day_number = 2
        quan.select_menu(["ca_loc_nuong_trui"])
        first = quan.t["first_customer_tick"]
        quan.phase_tick = first
        quan._spawn_customer([])
        self.assertEqual(quan.customers[0]["guest_id"], "bay")
        quan.phase_tick = first + round(quan.t["customer_interval_s"] * 60)
        quan._spawn_customer([])
        self.assertNotIn("guest_id", quan.customers[1])

    def test_legacy_ruleset_is_not_modified(self):
        original = copy.deepcopy(self.contract["tuning"])
        apply_vision(original, self.features)
        self.assertEqual(original, self.contract["tuning"])
        self.assertNotIn("vision", Session("gather", original, {}, 1).sim.t)

    def test_live_interact_never_auto_cooks_a_stale_choice(self):
        game = LiveGame("quan", self.contract["tuning"],
                        {"stock": {"ca_loc": 1}, "customers": [
                            {"id": "C1", "table_id": "T1", "dish_id": "ca_loc_nuong_trui"}]},
                        7, contract=self.contract, features=self.features)
        game.begin()
        game._tick_once()
        quan = game.session.sim
        quan.pos = list(quan.stoves[0]["pos"])
        before = copy.deepcopy(quan.stock)
        self.assertIsNone(quan._interact())
        self.assertEqual(quan.stock, before)
        game.cook("B1", "ca_loc_nuong_trui")
        self.assertEqual(quan.stoves[0]["state"], "cooking")

    def test_protocol_retries_do_not_buy_twice_and_other_tab_cannot_control(self):
        game = self.game()
        sim = game.session.sim
        game.begin()
        sim.child.time_left_ticks = 1
        game._tick_once()
        sim.child.time_left_ticks = 1
        game._tick_once()
        game.waiting_for_start = True
        sim.state.money = 1000
        server = LiveServer(game, port=0)
        server.start()

        def post(path, body, client="first", action="request-1"):
            request = urllib.request.Request(server.url + path.lstrip("/"),
                data=json.dumps(body).encode(), headers={"Content-Type": "application/json",
                    "X-Chonoi-Client": client, "X-Chonoi-Action": action})
            with urllib.request.urlopen(request, timeout=5) as response:
                return json.load(response)

        try:
            post("/input", {"buy": "oxygen"})
            with game._lock:
                game._tick_once()
            self.assertEqual(sim.state.upgrades["oxygen"], 1)
            money = sim.money
            self.assertTrue(post("/input", {"buy": "oxygen"})["replayed"])
            with game._lock:
                game._tick_once()
            self.assertEqual(sim.money, money)
            with self.assertRaises(urllib.error.HTTPError):
                post("/input", {"buy": "hp"}, client="second", action="request-2")
            post("/focus", {}, action="request-3")
            post("/heartbeat", {}, client="second", action="request-4")
            self.assertEqual(game.owner, "second")
        finally:
            server.stop()
