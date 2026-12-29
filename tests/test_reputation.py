"""Bước 6 — uy tín thành tài nguyên (spec 005, US6; `docs/design/plan-step6.md`).

Phủ Test #11 (`test_reputation_effects`) của spec ở ba tác dụng mà bước 6 thêm: nhịp khách theo uy tín
(US6.2), giá khách LẺ theo uy tín (US6.3) và `contract_book` mở đơn thứ 3 (US7.2). Hạng đơn theo uy tín
(US6.1) đã có ở `tests/test_commitments.py`.

Mọi số kỳ vọng tính lại từ dữ liệu (`live-features-v3.json`, `tuning.quan`, `tuning.menu`) — không
hard-code số cân bằng. v2/contract không có `rep_rules` nên nhịp và giá phải y như cũ; bằng chứng BYTE
cho phần đó là `tests/test_golden_baseline.py`.
"""

import copy
import math
import unittest

from chonoi.contract import load_contract
from chonoi.errors import BadInput
from chonoi.ids import IdAllocator
from chonoi.inputs import InputState
from chonoi.rng import Streams
from chonoi.rulesets import VERSION, VERSION_V3, apply_v3, apply_vision, load_features
from chonoi.sim.commitments import make_commitment
from chonoi.sim.day import DaySim
from chonoi.sim.quan import TICK, QuanSim

V3 = VERSION_V3
IDLE = InputState((0.0, 0.0), frozenset(), frozenset())
HIT = InputState((0.0, 0.0), frozenset(), frozenset({"interact"}))
FULL_STOCK = {"ca_loc": 6, "ca_linh": 6, "ca_keo": 6, "bong_sung": 6, "bong_dien_dien": 6, "keo_neo": 6}

TUNING = apply_v3(load_contract()["tuning"], load_features(V3))
CFG = TUNING["commitments"]
RULES = TUNING["rep_rules"]
MENU = TUNING["menu"]
Q = TUNING["quan"]
REP0 = Q["reputation_initial"]


def run(sim, n):
    evs = []
    for _ in range(n):
        evs.extend(sim.step(IDLE))
    return evs


def by_name(evs, name):
    return [data for ename, data in evs if ename == name]


def quan_sim(reputation=REP0, tuning=TUNING, commitments=None, **scenario):
    sc = {"stock": dict(FULL_STOCK), "reputation": reputation, **scenario}
    return QuanSim(tuning, sc, Streams(1), IdAllocator(), commitments=commitments)


def accepted_card(card_id):
    """Thẻ đơn đã nhận (như `DaySim.accept_commitment` để lại trong sổ)."""
    card = next(c for c in CFG["catalog"] if c["id"] == card_id)
    return dict(make_commitment(CFG, card, MENU), status="accepted")


def cook_and_serve(quan, customer):
    """Nấu đơn của `customer` (cook_choice -> chín -> bưng -> giao); trả sự kiện của bước giao."""
    stove = next(s for s in quan.stoves if s["state"] == "idle")
    quan.pos = list(stove["pos"])
    quan.cook_choice(stove["id"], customer["dish_id"])
    run(quan, MENU[customer["dish_id"]]["cook_s"] * 60 + 2)
    quan.pos = list(stove["pos"])
    quan.step(HIT)
    table = next(t for t in quan.tables if t["id"] == customer["table_id"])
    quan.pos = list(table["pos"])
    return quan.step(HIT)


def expected_interval_ticks(reputation, rules=RULES, base=Q["customer_interval_s"], rep0=REP0):
    """Công thức US6.2 viết lại độc lập với code: `base − (rep − rep0) × traffic_gain_s`, kẹp sàn."""
    interval_s = max(rules["interval_floor_s"], base - (reputation - rep0) * rules["traffic_gain_s"])
    return int(round(interval_s * TICK))


class IntervalTests(unittest.TestCase):
    """US6.2: uy tín cao -> khách đông hơn; sàn `interval_floor_s` giữ nhịp không âm."""

    def test_interval_follows_reputation_formula(self):
        sim = quan_sim(reputation=REP0)
        base = sim._reputation_interval_ticks()
        sim.reputation = 4.5
        fast = sim._reputation_interval_ticks()
        self.assertEqual(base, expected_interval_ticks(REP0))
        self.assertEqual(fast, expected_interval_ticks(4.5))
        self.assertLess(fast, base, "uy tín cao phải đông hơn")
        self.assertGreater(fast, 0)

    def test_low_reputation_slows_the_clock(self):
        """Uy tín THẤP làm nhịp dài ra (không kẹp sàn): 0.0 -> `base + 3 × traffic_gain_s`."""
        sim = quan_sim(reputation=REP0)
        base = sim._reputation_interval_ticks()
        sim.reputation = 0.0
        slow = sim._reputation_interval_ticks()
        self.assertEqual(slow, expected_interval_ticks(0.0))
        self.assertGreater(slow, base)

    def test_interval_is_clamped_at_floor(self):
        """R1: công thức âm/âm sâu -> kẹp ĐÚNG `interval_floor_s`, không bao giờ <= 0 (0 làm nổ `%`)."""
        tuning = copy.deepcopy(TUNING)
        # Với dữ liệu thật (gain 1.5, base 8 s, rep tối đa 5.0) sàn 4 s CHƯA BAO GIỜ chạm: 8 − 2×1.5 = 5 s.
        # Nên kẹp sàn phải kiểm bằng dữ liệu dựng riêng: gain lớn để công thức chui dưới sàn.
        tuning["rep_rules"]["traffic_gain_s"] = 10.0
        sim = quan_sim(reputation=5.0, tuning=tuning)
        floor_ticks = int(round(tuning["rep_rules"]["interval_floor_s"] * TICK))
        self.assertEqual(sim._reputation_interval_ticks(), floor_ticks)
        self.assertGreater(floor_ticks, 0)
        raw = tuning["quan"]["customer_interval_s"] - (5.0 - REP0) * 10.0
        self.assertLess(raw, tuning["rep_rules"]["interval_floor_s"], "ca này phải thật sự chạm sàn")

    def test_arrivals_use_the_reputation_interval(self):
        """Hành vi: uy tín 4.5 -> khách thứ hai đến sớm hơn nhịp gốc, đúng tick của công thức."""
        sim = quan_sim(reputation=4.5)
        fast = sim._reputation_interval_ticks()
        self.assertLess(fast, int(round(Q["customer_interval_s"] * TICK)))
        evs = run(sim, sim.t["first_customer_tick"] + fast)
        self.assertEqual(len(by_name(evs, "customer_arrived")), 2)
        # Đối chứng: cùng số tick đó, uy tín 3.0 chưa kịp đón khách thứ hai.
        base_sim = quan_sim(reputation=REP0)
        self.assertEqual(len(by_name(run(base_sim, sim.t["first_customer_tick"] + fast),
                                     "customer_arrived")), 1)


class WalkinPriceTests(unittest.TestCase):
    """US6.3: giá khách LẺ theo uy tín; khách hẹn trả theo `payout` của đơn nên không đổi."""

    def _served_walkin(self, reputation):
        sim = quan_sim(reputation=reputation)
        evs = run(sim, sim.t["first_customer_tick"])
        customer = sim.customers[0]
        dish_id = customer["dish_id"]
        cook_and_serve(sim, customer)
        self.assertEqual(customer["order_status"], "served")
        return dish_id, customer["base_price"]

    def test_walkin_price_scales_with_reputation(self):
        dish_id, low = self._served_walkin(REP0)
        _, high = self._served_walkin(4.5)
        price = MENU[dish_id]["price"]
        # Nguyên liệu tươi 100 -> `quality_tiers` nhân 1.0, nên giá = giá menu × hệ số uy tín.
        self.assertEqual(low, math.floor(price * (1 + (REP0 - REP0) * RULES["price_gain"])))
        self.assertEqual(high, math.floor(price * (1 + (4.5 - REP0) * RULES["price_gain"])))
        self.assertGreater(high, low, "uy tín cao phải bán đắt hơn")

    def test_walkin_price_drops_below_par(self):
        dish_id, price_low = self._served_walkin(2.0)
        self.assertEqual(price_low,
                         math.floor(MENU[dish_id]["price"] * (1 + (2.0 - REP0) * RULES["price_gain"])))
        self.assertLess(price_low, MENU[dish_id]["price"])

    def test_served_logs_the_effective_price(self):
        """Review bước 6, MINOR-2: `served.base_price` phải BẰNG `paid.base_price` (giá đã áp uy tín).

        Trước khi vá, `served` mang giá menu gốc (120) còn `paid` mang giá sau uy tín (129) -> log/HUD
        bước 7 thấy hai giá cho cùng một món ở mọi uy tín ≠ 3.0.
        """
        sim = quan_sim(reputation=4.5)
        run(sim, sim.t["first_customer_tick"])
        customer = sim.customers[0]
        dish_id = customer["dish_id"]
        served = by_name(cook_and_serve(sim, customer), "served")[0]
        paid = by_name(run(sim, customer["eat_ticks_left"] + 1), "paid")[0]
        effective = math.floor(MENU[dish_id]["price"] * (1 + (4.5 - REP0) * RULES["price_gain"]))
        self.assertEqual(served["base_price"], effective)
        self.assertEqual(paid["base_price"], effective)
        self.assertEqual(served["base_price"], paid["base_price"], "hai sự kiện phải ghi cùng một giá")
        self.assertEqual(served["base_price"], customer["base_price"])

    def test_commitment_price_ignores_reputation(self):
        """Khách hẹn: `commitment_served.amount = payout − deposit`, y như nhau ở mọi uy tín (R2)."""
        amounts = []
        for reputation in (REP0, 4.5):
            # `random_customers: False`: chỉ có khách hẹn, để `cook_choice` không nấu cho khách lẻ
            # cùng món đến trước (uy tín cao làm khách lẻ đông hơn).
            sim = quan_sim(reputation=reputation, commitments=[accepted_card("O1")],
                           random_customers=False)
            evs = run(sim, CFG["slots"]["early"][0])
            customer = next(c for c in sim.customers if c.get("commitment_id") == "O1")
            served = cook_and_serve(sim, customer)
            settled = by_name(served, "commitment_served")
            self.assertEqual(len(settled), 1, served)
            amounts.append(settled[0]["amount"])
        card = accepted_card("O1")
        self.assertEqual(amounts[0], card["payout"] - card["deposit"])
        self.assertEqual(amounts[1], amounts[0], "uy tín KHÔNG được đổi giá khách hẹn")


class ContractBookTests(unittest.TestCase):
    """US7.2: mua `contract_book` -> nhận được 3 đơn thay vì `max_commitments` mặc định."""

    def _day(self, upgrades=None, accept=("O1", "O2", "O3")):
        day = {"commitments": {"accept": {"1": list(accept)}}}
        if upgrades:
            day["upgrades"] = dict(upgrades)
        return DaySim(TUNING, {"gather": {"hold": ["ca_loc", "ca_loc", "ca_loc"], "random_fish": False},
                               "quan": {"time_left_ticks": 600, "random_customers": False},
                               "day": day}, Streams(1), IdAllocator(), version="1.2")

    def test_contract_book_allows_three_commitments(self):
        book = TUNING["shop"]["upgrades"]["contract_book"][0]["max_commitments"]
        self.assertEqual(CFG["max_commitments"], 2)
        self.assertEqual(book, 3)
        sim = self._day(upgrades={"contract_book": 1})
        self.assertEqual(sim._max_commitments(), book)
        self.assertEqual([c["id"] for c in sim.commitments], ["O1", "O2", "O3"])

    def test_without_contract_book_day_cap_is_refused(self):
        """US7.1: không mua sách, hạn mức = `max_by_day` của Ngày (Ngày 1 = 1) — vượt là BadInput."""
        sim = self._day(accept=("O1",))
        cap = CFG.get("max_by_day", {}).get("1", CFG["max_commitments"])
        self.assertEqual(sim._max_commitments(), cap)
        self.assertEqual([c["id"] for c in sim.commitments], ["O1"])
        with self.assertRaises(BadInput):
            sim.accept_commitment("O2")
        self.assertEqual(len(sim.commitments), cap, "lỗi không đổi trạng thái")

    def test_contract_book_does_not_touch_other_upgrades(self):
        """Chỉ `contract_book` đổi số đơn: nâng cấp khác (vd. `basket`) không mở thêm đơn."""
        sim = self._day(upgrades={"basket": 1}, accept=("O1",))
        cap = CFG.get("max_by_day", {}).get("1", CFG["max_commitments"])
        self.assertEqual(sim._max_commitments(), cap)
        with self.assertRaises(BadInput):
            sim.accept_commitment("O2")


class RepRulesDataTests(unittest.TestCase):
    """`rep_rules` là dependency của luật bước 6 -> lỗi gõ dữ liệu phải ra `BadInput` lúc nạp."""

    def test_bad_rep_rules_are_bad_input(self):
        features = load_features(V3)
        for key, bad in (("traffic_gain_s", -1), ("traffic_gain_s", "1.5"), ("traffic_gain_s", 61),
                         ("price_gain", -0.1), ("price_gain", 1.5),
                         ("interval_floor_s", 0), ("interval_floor_s", -4)):
            broken = copy.deepcopy(features)
            broken["rep_rules"][key] = bad
            with self.subTest(key=key, value=bad), self.assertRaises(BadInput):
                apply_v3(load_contract()["tuning"], broken)
        broken = copy.deepcopy(features)
        broken["rep_rules"].pop("interval_floor_s")
        with self.assertRaises(BadInput):
            apply_v3(load_contract()["tuning"], broken)

    def test_price_gain_that_makes_prices_negative_is_bad_input(self):
        """Review bước 6, MINOR-3: `0.34` (gõ nhầm dễ từ `0.05`) nằm trong `[0, 1]` nhưng cho giá ÂM.

        Hệ số giá ở uy tín thấp nhất `1 + (0 − 3) × gain` phải DƯƠNG; `0.34` cho `−0.02` -> món 40 = −1,
        tức phục vụ khách làm MẤT tiền. Phải chặn ở cửa nạp, không để tới giữa ca.
        """
        features = load_features(V3)
        quan = load_contract()["tuning"]["quan"]
        for gain in (0.34, 0.5, 1.0 / 3):
            broken = copy.deepcopy(features)
            broken["rep_rules"]["price_gain"] = gain
            with self.subTest(price_gain=gain), self.assertRaises(BadInput):
                apply_v3(load_contract()["tuning"], broken)
        # Đối chứng: dữ liệu thật vẫn nạp được và giá ở uy tín thấp nhất vẫn DƯƠNG.
        real = apply_v3(load_contract()["tuning"], features)["rep_rules"]
        lowest = 1 + (quan["reputation_min"] - quan["reputation_initial"]) * real["price_gain"]
        self.assertGreater(lowest, 0)


class V2UnchangedTests(unittest.TestCase):
    """v2/contract không có `rep_rules` -> nhịp và giá y như cũ (bằng chứng byte: golden baseline)."""

    def setUp(self):
        self.v2 = apply_vision(load_contract()["tuning"], load_features(VERSION))

    def test_v2_has_no_rep_rules(self):
        self.assertNotIn("rep_rules", self.v2)
        sim = QuanSim(self.v2, {"stock": dict(FULL_STOCK), "reputation": 4.5},
                      Streams(1), IdAllocator())
        self.assertIsNone(sim.rep_rules)
        self.assertEqual(sim._reputation_interval_ticks(), int(round(sim.t["customer_interval_s"] * TICK)))
        self.assertEqual(sim._reputation_price(60), 60, "v2: giá không đổi theo uy tín")

    def test_v3_at_par_reputation_is_neutral(self):
        """`rep0 = reputation_initial`: ở 3.0 hạng tử uy tín = 0 -> nhịp và giá đúng bằng dữ liệu gốc."""
        v3 = quan_sim(reputation=REP0)
        self.assertEqual(v3._reputation_interval_ticks(), int(round(v3.t["customer_interval_s"] * TICK)))
        for dish, info in MENU.items():
            self.assertEqual(v3._reputation_price(info["price"]), info["price"], dish)


if __name__ == "__main__":
    unittest.main()
