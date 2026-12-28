"""Kiểm chứng nhịp vào ca, lựa chọn và fallback ca tối."""

import copy
import unittest

from chonoi.contract import load_contract
from chonoi.ids import IdAllocator
from chonoi.inputs import InputState
from chonoi.live import LiveGame
from chonoi.rng import Streams
from chonoi.scenario import load_scenario
from chonoi.sim.day import DaySim
from chonoi.sim.quan import QuanSim
from chonoi.sim.shop import ShopSim


IDLE = InputState((0, 0), frozenset(), set())


def pressed(name):
    return InputState((0, 0), frozenset(), {name})


class PacingFeaturesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.contract = load_contract()
        cls.tuning = cls.contract["tuning"]

    def test_route_choice_applies_start_position_and_oxygen_cost(self):
        game = LiveGame("day", self.tuning,
                        load_scenario(None, "day", self.tuning), 1, contract=self.contract)
        game.select_route("deep")
        game.begin()
        child = game.session.sim.child
        self.assertEqual(child.pos, [44.0, 10.0])
        self.assertEqual(child.oxygen_ticks, child.oxygen_max - 8 * 60)

    def test_evening_style_is_pickable_only_before_start(self):
        sim = DaySim(self.tuning, load_scenario(None, "day", self.tuning),
                     Streams(1), IdAllocator())
        sim.phase = "quan"
        sim.child = sim._build_quan({})
        game = LiveGame("day", self.tuning,
                        load_scenario(None, "day", self.tuning), 1, contract=self.contract)
        game.session.sim.phase = "quan"
        game.session.sim.child = game.session.sim._build_quan({})
        game.select_service_style("profit")
        self.assertEqual(game.session.sim.child.order_style, "profit")
        game.begin()
        with self.assertRaises(ValueError):
            game.select_service_style("quick")
        self.assertEqual(sim.child.order_style, self.tuning["quan"]["default_service_style"])

    def test_empty_shift_fallback_can_be_cooked_served_and_paid(self):
        tuning = copy.deepcopy(self.tuning)
        tuning["quan"]["first_customer_tick"] = 1
        tuning["quan"]["customer_interval_s"] = 100
        tuning["quan"]["eat_s"] = 0.01
        tuning["menu"]["chao_trang"]["cook_s"] = 0.01
        quan_tuning = dict(tuning)
        quan_tuning["quan"] = dict(tuning["quan"], allow_fallback=True)
        sim = QuanSim(quan_tuning, {"stock": {}, "player": {"pos": [2, 8]}},
                      Streams(1), IdAllocator(), plan_dishes=["ca_loc_nuong_trui"],
                      order_style="quick")
        self.assertFalse(sim.can_close_early(), "ca trống phải đợi đơn cháo đầu tiên")

        arrived = sim.step(IDLE)
        arrivals = [data for name, data in arrived if name == "customer_arrived"]
        self.assertEqual(len(arrivals), 1)
        self.assertEqual(arrivals[0]["dish_id"], "chao_trang")
        self.assertNotIn("no_dish", [name for name, _ in arrived])
        self.assertFalse(sim.can_close_early(), "không thể đóng khi khách dự phòng còn chờ")

        started = sim.step(pressed("interact"))
        self.assertIn("cook_started", [name for name, _ in started])
        ready = sim.step(IDLE)
        self.assertIn("dish_ready", [name for name, _ in ready])
        picked = sim.step(pressed("interact"))
        self.assertIn("dish_picked", [name for name, _ in picked])
        sim.pos = [9, 2]
        served = sim.step(pressed("interact"))
        self.assertIn("served", [name for name, _ in served])
        paid = sim.step(IDLE)
        self.assertIn("paid", [name for name, _ in paid])
        expected = tuning["menu"]["chao_trang"]["price"]
        expected += int(expected * tuning["quan"]["tip_rate"])
        self.assertEqual(sim.money, expected)
        self.assertTrue(sim.can_close_early())

    def test_shop_done_closes_empty_shift_early(self):
        sim = DaySim(self.tuning, load_scenario(None, "day", self.tuning),
                     Streams(1), IdAllocator())
        sim.phase = "quan"
        sim.child = sim._build_quan({})
        sim.child.phase_tick = sim.child.t["first_customer_tick"]
        sim.child.fallback_used = True
        before = sim.child.time_left_ticks
        events = sim.step(pressed("shop_done"))
        self.assertEqual(events[0][0], "quan_end")
        self.assertEqual(events[0][1]["reason"], "early_close")
        self.assertEqual(sim.phase, "shop")
        self.assertEqual(before, self.tuning["quan"]["duration_s"] * 60)

    def test_live_buy_and_shop_done_inputs_reach_shop_sim(self):
        game = LiveGame("day", self.tuning,
                        load_scenario(None, "day", self.tuning), 1, contract=self.contract)
        day = game.session.sim
        day.phase = "shop"
        day.state.money = 1000
        day.child = ShopSim(self.tuning["shop"], day.state, {})
        game.continue_phase()

        game.set_input({"buy": "oxygen"})
        game._tick_once()
        self.assertEqual(day.state.upgrades["oxygen"], 1)
        self.assertIn("bought", [event["name"] for event in game.events])

        game.set_input({"shop_done": True})
        game._tick_once()
        self.assertTrue(day.child.done)
        self.assertIn("shop_end", [event["name"] for event in game.events])


if __name__ == "__main__":
    unittest.main()
