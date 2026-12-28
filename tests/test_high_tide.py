import unittest

from chonoi.checkpoint import pack, unpack
from chonoi.contract import load_contract
from chonoi.live import LiveGame
from chonoi.rulesets import load_features


class HighTideTests(unittest.TestCase):
    def test_second_day_channel_and_boat(self):
        contract = load_contract()
        game = LiveGame("day", contract["tuning"], {}, 1, days=5,
                        contract=contract, features=load_features())
        sim = game.session.sim
        sim._start_day(2, [])
        game._prepare_features()
        river = sim.child
        river.pos = [24, 7]
        game._tick_once()
        self.assertGreater(river.pos[0], 24)
        river.time_left_ticks = 1
        game._tick_once()
        quan = sim.child
        quan.pos = list(quan.tide["boat_pos"])
        quan.phase_tick = quan.tide["arrival"]
        quan.hand = {"dish_id": quan.tide["dish"], "order_id": "C1"}
        self.assertIsNone(quan._interact())
        quan.hand["order_id"] = None
        self.assertEqual(quan._interact()[0], "boat_loaded")
        quan = unpack(pack(quan))
        before = quan.money
        quan.hand = {"dish_id": quan.tide["dish"], "order_id": None}
        self.assertEqual(quan._interact()[0], "boat_paid")
        self.assertEqual(quan.money - before, 180)
        self.assertFalse(quan._at_boat())
