"""Live-only release rules, stepped without wall-clock delays."""

import json
import unittest
from pathlib import Path

from chonoi.contract import load_contract
from chonoi.live import FEATURES_PATH, LiveGame


class LiveReleaseTest(unittest.TestCase):
    def setUp(self):
        self.contract = load_contract()
        self.features = json.loads(Path(FEATURES_PATH).read_text(encoding="utf-8"))

    def game(self, mode, scenario=None, seed=1, days=1):
        return LiveGame(mode, self.contract["tuning"], scenario or {}, seed, days=days,
                        contract=self.contract, features=self.features)

    @staticmethod
    def pulse(game, button):
        game.set_input({button: True})
        game._tick_once()
        game.set_input({button: False})
        game._tick_once()

    def test_one_fish_per_catch_in_live(self):
        for kind in ("ca_loc", "ca_keo", "ca_linh"):
            with self.subTest(kind=kind):
                game = self.game("gather", {
                    "player": {"pos": [38, 7]},
                    "fish": [{"id": "F1", "kind": kind, "pos": [39, 7]}],
                    "random_fish": False,
                })
                game.begin()
                self.pulse(game, "catch")
                snap = json.loads(game.state_json())
                caught, = [e for e in snap["events"] if e["name"] == "fish_caught"]
                self.assertEqual(caught["data"]["yield"], 1)
                # The v2 live ruleset now carries individual freshness records.
                self.assertEqual([item["kind"] for item in snap["hold"]], [kind])
                self.assertGreater(snap["hold"][0]["fresh"], 99)
                self.assertFalse(any(fish["id"] == "F1" for fish in snap["fish"]))

    def test_parallel_cooking_and_counter_clicks(self):
        game = self.game("quan", {"stock": {"ca_loc": 2, "bong_sung": 2}, "random_customers": False})
        game.begin()
        game._tick_once()
        quan = game._restaurant()
        first, second = quan.stoves
        quan.pos = list(first["pos"])
        game.cook(first["id"], "ca_loc_nuong_trui")
        with self.assertRaises(ValueError):
            game.cook(first["id"], "ca_loc_nuong_trui")
        quan.pos = list(second["pos"])
        game.cook(second["id"], "goi_bong_sung")
        self.assertEqual([stove["state"] for stove in quan.stoves], ["cooking", "cooking"])

        for _ in range(360):
            game._tick_once()
        portions = [first["dish"], second["dish"]]
        for stove in quan.stoves:
            quan.pos = list(stove["pos"])
            self.pulse(game, "interact")
            quan.pos = list(quan.counter["pos"])
            self.pulse(game, "interact")
        self.assertEqual(quan.counter["slots"], portions)

        quan.pos = list(first["pos"])
        game.cook(first["id"], "ca_loc_nuong_trui")
        for _ in range(360):
            game._tick_once()
        self.pulse(game, "interact")
        third = quan.hand
        self.assertIsNotNone(third)
        quan.pos = list(quan.counter["pos"])
        self.pulse(game, "interact")
        self.assertIs(quan.hand, third)
        with self.assertRaises(ValueError):
            game.take_counter_dish(1)
        self.assertEqual(quan.counter["slots"], portions)

    def test_special_waits_until_a_table_is_clean(self):
        game = self.game("quan", {"stock": {"ca_loc": 1}})
        game.begin()
        game._tick_once()
        quan = game._restaurant()
        quan.special_order = {"dish": "ca_loc_nuong_trui", "bonus": 15, "status": "waiting"}
        quan.dirty_tables.update(table["id"] for table in quan.tables)
        first = quan.t["first_customer_tick"]
        interval = round(quan.t["customer_interval_s"] * 60)
        quan.phase_tick = first - 1
        game._tick_once()
        self.assertEqual(quan.customers, [])
        self.assertEqual(quan.special_order["status"], "waiting")
        quan.pos = list(quan.tables[0]["pos"])
        self.pulse(game, "interact")
        quan.phase_tick = first + interval - 1
        game._tick_once()
        customer, = quan.customers
        self.assertEqual(customer["table_id"], quan.tables[0]["id"])
        self.assertTrue(customer["special_order"])
        self.assertEqual(quan.special_order["status"], "serving")

    def test_five_day_empty_shift_campaign_several_seeds(self):
        for seed in (1, 7, 33):
            with self.subTest(seed=seed):
                game = self.game("day", seed=seed, days=5)
                sim = game.session.sim
                for day in range(1, 6):
                    self.assertEqual((sim.day, sim.phase), (day, "gather"))
                    game.begin()
                    sim.child.time_left_ticks = 1
                    game._tick_once()
                    self.assertEqual(sim.phase, "quan")
                    game.begin()
                    sim.child.time_left_ticks = 1
                    game._tick_once()
                    self.assertEqual(sim.phase, "shop")
                    game.begin()
                    self.pulse(game, "shop_done")
                snap = json.loads(game.state_json())
                self.assertEqual(snap["reason"], "days_complete")
                self.assertEqual(snap["days_completed"], 5)
                self.assertEqual(snap["summary"]["money"], sum(
                    row["money"] + row["tip"] + row["bonus"] for row in game.day_results.values()))
