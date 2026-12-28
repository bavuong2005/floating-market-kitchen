"""Read-only menu forecasts must preserve stock, reservations and simulation state."""
import json
import unittest

from chonoi.contract import load_contract
from chonoi.live import LiveGame
from chonoi.rulesets import load_features


class MenuForecastTests(unittest.TestCase):
    def test_partial_stock_still_offers_fallback_when_no_recipe_is_possible(self):
        contract = load_contract()
        game = LiveGame("day", contract["tuning"], {}, 1, days=5,
                        contract=contract, features=load_features())
        game.begin()
        game.session.sim.child.time_left_ticks = 1
        game._tick_once()
        game.waiting_for_start = True
        quan = game._restaurant()
        quan.stock.append({"id": "I999", "kind": "bong_sung", "fresh": 100})
        quan._units["I999"] = 100 * quan.FRESH_SCALE
        snapshot = json.loads(game.state_json())
        self.assertTrue(snapshot["can_skip_empty_shift"])
        self.assertTrue(snapshot["has_fallback_meal"])
        game.continue_phase("porridge")
        self.assertFalse(game.waiting_for_start)
        self.assertEqual(len(quan.stock), 1)

    def test_snapshot_stock_excludes_reservations_without_advancing_simulation(self):
        contract = load_contract()
        game = LiveGame("quan", contract["tuning"],
                        {"stock": {"ca_loc": 3, "bong_sung": 4}, "random_customers": False},
                        7, contract=contract, features=load_features())
        quan = game.session.sim
        item = quan.stock[0]
        quan.customers.append({"id": "C99", "table_id": "T1", "dish_id": "ca_loc_nuong_trui",
                               "state": "waiting", "order_status": "reserved",
                               "reserved": [item["id"]]})
        before = game.session.snapshot()
        for _ in range(5):
            snapshot = json.loads(game.state_json())
            self.assertEqual(snapshot["menu_stock"], quan._available())
            self.assertEqual(snapshot["menu_stock"].get(item["kind"], 0),
                             sum(it["kind"] == item["kind"] for it in quan.stock) - 1)
        self.assertEqual(before, game.session.snapshot())
