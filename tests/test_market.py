"""Chợ tan và thặng dư — bước 4 (spec 005, US4; `docs/design/plan-step4.md`).

Phủ Test #7 (`test_market_surplus`: cập bến trong cửa sổ -> `market_sold` + tiền) và Test #8 (ngoài cửa
sổ không bán), phần GIỮ CHỖ của đơn đã nhận (`reserved_for`, không bán phần đã hứa), kho cá thể bán
cá thể `id` nhỏ nhất trước (R4), snapshot `market {open, ticks_left}`, và đường ghi tiền gather→quan
cộng CẢ `money` lẫn `earned` (US4.5). Số kỳ vọng tính lại từ dữ liệu (`market.price`, `commitments`,
`menu`), không phải hằng số rời.
"""

import copy
import os
import subprocess
import unittest

from chonoi.contract import load_contract
from chonoi.ids import IdAllocator
from chonoi.inputs import InputState
from chonoi.rng import Streams
from chonoi.rulesets import VERSION, VERSION_V3, apply_v3, apply_vision, load_features
from chonoi.sim.commitments import make_commitment
from chonoi.sim.day import DaySim
from chonoi.sim.gather import GatherSim
from chonoi.sim.market import market_open, remove_sold, reserved_for, sell_surplus
from helpers import ROOT, Workdir, events, headless_cmd, read_jsonl, snapshots, write_json

V3 = VERSION_V3


def v3_tuning():
    return apply_v3(load_contract()["tuning"], load_features(V3))


def v2_tuning():
    return apply_vision(load_contract()["tuning"], load_features(VERSION))


def accepted(tuning, *card_ids):
    """Sổ đơn đã nhận: thẻ catalog của chính dữ liệu, `status: accepted` (như `accept_commitment`)."""
    cards = {c["id"]: c for c in tuning["commitments"]["catalog"]}
    return [dict(cards[cid], status="accepted") for cid in card_ids]


def with_market(tuning, commitments=None):
    """`tuning.gather` mang `market` + tham chiếu sổ đơn + menu, như `DaySim._gather_tuning` dựng cho v3.

    Giữ chỗ KHÔNG được tính sẵn ở đây: `_sell_market` gọi `reserved_for(market_commitments, market_menu)`
    ngay lúc bán, nên truyền **sổ đơn** chứ không truyền dict giữ chỗ (review bước 4, MAJOR-1).
    """
    t = copy.deepcopy(tuning)
    t["gather"]["market"] = copy.deepcopy(tuning["market"])
    t["gather"]["market_commitments"] = list(commitments or [])
    t["gather"]["market_menu"] = tuning["menu"]
    return t


def make_sim(tuning, hold, dock_tick=4000, contract_version="1.2"):
    """GatherSim đứng sẵn ở bến (`start_pos == dock_pos`) chờ bước `interact`.

    `dock_tick` là `phase_tick` LÚC cập bến; `step` tự cộng 1 nên đặt trước `dock_tick - 1`.
    """
    scenario = {"player": {"pos": [2.0, 0.0]}, "hold": list(hold), "nodes": [], "fish": [], "monsters": []}
    sim = GatherSim(tuning, scenario, Streams(1), IdAllocator(), contract_version=contract_version)
    sim.phase_tick = dock_tick - 1
    return sim


def dock(sim):
    return sim.step(InputState((0.0, 0.0), {}, {"interact"}))


def names(rows):
    return [row[0] for row in rows]


def _run(w, name, args):
    """Headless với môi trường sạch `CHONOI_CONTRACT` (như `tests/test_commitments.py`)."""
    out = w.path(name + ".jsonl")
    env = {k: v for k, v in os.environ.items() if k != "CHONOI_CONTRACT"}
    env["PYTHONIOENCODING"] = "utf-8"
    proc = subprocess.run([*headless_cmd(), *args, "--out", out], cwd=ROOT, env=env,
                          capture_output=True, text=True, encoding="utf-8", errors="replace")
    return proc.returncode, proc.stderr, out


class PureMarketTests(unittest.TestCase):
    """`reserved_for` / `sell_surplus` / `remove_sold` là hàm thuần: kiểm thẳng, không qua sim."""

    def setUp(self):
        self.tuning = v3_tuning()
        self.menu = self.tuning["menu"]
        self.price = self.tuning["market"]["price"]

    def _card(self, card_id, status="accepted"):
        card = next(c for c in self.tuning["commitments"]["catalog"] if c["id"] == card_id)
        return dict(card, status=status)

    def test_reserved_for_counts_accepted_only(self):
        """US4.3: giữ chỗ = Σ recipe[dish][kind] của đơn `accepted`; offered/declined không giữ."""
        cards = [self._card("O3"), self._card("O1", "offered"), self._card("O2", "declined")]
        reserved = reserved_for(cards, self.menu)
        self.assertEqual(reserved, self.menu["ca_loc_nuong_trui"]["recipe"])

    def test_reserved_for_ignores_portions(self):
        """MAJOR-3 (review bước 5): ca tối chỉ tiêu MỘT công thức mỗi đơn -> giữ chỗ không nhân `portions`.

        Giữ `recipe × portions` làm chợ không bán được phần thừa và hàng bị treo qua ca tối.
        """
        card = next(c for c in self.tuning["commitments"]["catalog"] if c["id"] == "O1")
        self.assertGreater(card["portions"], 1, "catalog phải có đơn nhiều suất để ca này có nghĩa")
        reserved = reserved_for([dict(card, status="accepted")], self.menu)
        self.assertEqual(reserved, self.menu[card["dish"]]["recipe"])
        hold = [kind for kind, n in reserved.items() for _ in range(n * 3)]
        sold, _ = sell_surplus(hold, self.price, reserved)
        self.assertEqual(sold, {kind: n * 2 for kind, n in reserved.items()})

    def test_sell_surplus_subtracts_reserved_and_sorts_kinds(self):
        """Chỉ bán `hold − reserved`, theo loại; thứ tự `sorted(kind)` để tất định."""
        hold = ["ca_loc", "ca_loc", "ca_loc", "bong_sung", "bong_sung"]
        sold, earned = sell_surplus(hold, self.price, {"ca_loc": 2})
        self.assertEqual(list(sold), sorted(sold))  # thứ tự khóa tất định
        self.assertEqual(sold, {"bong_sung": 2, "ca_loc": 1})
        self.assertEqual(earned, 2 * self.price["bong_sung"] + self.price["ca_loc"])

    def test_sell_surplus_keeps_kind_without_price(self):
        hold = ["ca_loc", "khong_co_gia"]
        sold, earned = sell_surplus(hold, self.price, {})
        self.assertEqual(sold, {"ca_loc": 1})
        self.assertEqual(earned, self.price["ca_loc"])

    def test_market_open_boundaries(self):
        """MINOR-1: `market_open` là chỗ DUY NHẤT định nghĩa cửa sổ, biên nửa mở `[arrival, departure)`."""
        m = self.tuning["market"]
        for tick, expected in ((0, False), (m["arrival_ticks"] - 1, False), (m["arrival_ticks"], True),
                               (m["departure_ticks"] - 1, True), (m["departure_ticks"], False)):
            with self.subTest(tick=tick):
                self.assertEqual(market_open(tick, m), expected)

    def test_remove_sold_count_mode_keeps_rest(self):
        hold = ["ca_loc", "bong_sung", "ca_loc"]
        self.assertEqual(remove_sold(hold, {"ca_loc": 1}), ["bong_sung", "ca_loc"])
        self.assertEqual(remove_sold(hold, {}), hold)

    def test_remove_sold_individual_mode_drops_lowest_ids(self):
        """R4: kho cá thể bán cá thể `id` nhỏ nhất trước; giữ thứ tự còn lại của giỏ."""
        hold = [{"id": "I10", "kind": "ca_loc", "u": 24000},
                {"id": "I2", "kind": "ca_loc", "u": 24000},
                {"id": "I7", "kind": "ca_loc", "u": 24000}]
        kept = remove_sold(hold, {"ca_loc": 2})
        self.assertEqual([it["id"] for it in kept], ["I10"])  # I2, I7 nhỏ hơn bị bán trước


class GatherMarketTests(unittest.TestCase):
    """Test #7/#8 trên `GatherSim._finish('docked')`: cửa sổ `[arrival, departure)` quyết định."""

    def setUp(self):
        self.tuning = v3_tuning()
        self.market = self.tuning["market"]
        self.price = self.market["price"]
        self.arrival = self.market["arrival_ticks"]
        self.departure = self.market["departure_ticks"]
        self.commitments = accepted(self.tuning, "O3")
        self.reserved = reserved_for(self.commitments, self.tuning["menu"])
        self.hold = ["ca_loc", "ca_loc", "ca_loc"]
        self.surplus = len(self.hold) - self.reserved["ca_loc"]

    def test_dock_inside_window_sells_surplus(self):
        """Test #7: cập bến trong cửa sổ -> bán phần giỏ KHÔNG bị đơn giữ chỗ."""
        sim = make_sim(with_market(self.tuning, self.commitments), self.hold, dock_tick=self.arrival + 400)
        rows = dock(sim)
        self.assertIn("market_sold", names(rows))
        sold = next(row[1] for row in rows if row[0] == "market_sold")
        self.assertEqual(sold, {"items": {"ca_loc": self.surplus},
                                "earned": self.surplus * self.price["ca_loc"]})
        self.assertEqual(sim.market_earned, self.surplus * self.price["ca_loc"])
        self.assertEqual(len(sim.hold), self.reserved["ca_loc"])  # phần đã bán rời giỏ
        self.assertEqual([it["kind"] for it in sim.hold], ["ca_loc"] * self.reserved["ca_loc"])

    def test_dock_after_departure_sells_nothing(self):
        """Test #8: cập bến sau `departure_ticks` -> không bán, không `market_sold`, hàng còn nguyên."""
        sim = make_sim(with_market(self.tuning, self.commitments), self.hold,
                       dock_tick=self.departure + 500)
        rows = dock(sim)
        self.assertNotIn("market_sold", names(rows))
        self.assertEqual(names(rows)[-1], "gather_end")
        self.assertEqual(sim.market_earned, 0)
        self.assertEqual(len(sim.hold), len(self.hold))

    def test_dock_before_arrival_sells_nothing(self):
        sim = make_sim(with_market(self.tuning, self.commitments), self.hold,
                       dock_tick=self.arrival - 600)
        rows = dock(sim)
        self.assertNotIn("market_sold", names(rows))
        self.assertEqual(sim.market_earned, 0)
        self.assertEqual(len(sim.hold), len(self.hold))

    def test_window_boundaries(self):
        """MINOR-1: cửa sổ NỬA MỞ — 3599 đóng, 3600 mở, 8999 mở, 9000 đóng (đường BÁN)."""
        cases = ((self.arrival - 1, False), (self.arrival, True),
                 (self.departure - 1, True), (self.departure, False))
        for tick, sells in cases:
            with self.subTest(tick=tick):
                sim = make_sim(with_market(self.tuning, self.commitments), self.hold, dock_tick=tick)
                rows = dock(sim)
                self.assertEqual("market_sold" in names(rows), sells)
                self.assertEqual(len(sim.hold), self.reserved["ca_loc"] if sells else len(self.hold))

    def test_all_hold_reserved_sells_nothing(self):
        """R2: giỏ toàn hàng giữ chỗ -> bán 0, KHÔNG phát `market_sold`."""
        hold = ["ca_loc"] * self.reserved["ca_loc"]
        sim = make_sim(with_market(self.tuning, self.commitments), hold, dock_tick=self.arrival + 400)
        rows = dock(sim)
        self.assertNotIn("market_sold", names(rows))
        self.assertEqual(sim.market_earned, 0)
        self.assertEqual(len(sim.hold), len(hold))

    def test_v2_has_no_market_and_sells_nothing(self):
        """v2/contract không có khối `market` -> không bán dù cập bến trong giờ chợ."""
        sim = make_sim(v2_tuning(), ["ca_loc", "ca_loc", "ca_loc"], dock_tick=self.arrival + 400,
                       contract_version=None)
        rows = dock(sim)
        self.assertNotIn("market_sold", names(rows))
        self.assertEqual(sim.market_earned, 0)
        self.assertEqual(len(sim.hold), 3)

    def test_gather_mode_v3_has_no_market_key(self):
        """Chợ thuộc vòng Ngày: `--mode gather` v3 (tuning không có `market`) không bán và không lộ `market`."""
        sim = make_sim(self.tuning, ["ca_loc", "ca_loc", "ca_loc"], dock_tick=self.arrival + 400)
        self.assertNotIn("market", sim.snapshot())
        rows = dock(sim)
        self.assertNotIn("market_sold", names(rows))

    def test_snapshot_market_window(self):
        """US4.1 + Snapshot: `market {open, ticks_left}` mở đúng `[arrival, departure)`."""
        sim = make_sim(with_market(self.tuning), [])
        cases = ((0, False, 0), (self.arrival, True, self.departure - self.arrival),
                 (self.departure - 1, True, 1), (self.departure, False, 0))
        for tick, open_, ticks_left in cases:
            with self.subTest(tick=tick):
                sim.phase_tick = tick
                self.assertEqual(sim.snapshot()["market"], {"open": open_, "ticks_left": ticks_left})

    def test_v2_snapshot_has_no_market(self):
        sim = make_sim(v2_tuning(), [], contract_version=None)
        self.assertNotIn("market", sim.snapshot())


class DayMarketHandoffTests(unittest.TestCase):
    """US4.5: tiền bán cộng CẢ `money` và `earned` qua đường bàn giao gather→quan."""

    def setUp(self):
        self.tuning = v3_tuning()
        self.market = self.tuning["market"]
        self.price = self.market["price"]

    def _scenario(self):
        # Giỏ 3 ca_loc; nhận O3 (ca_loc_nuong_trui) -> giữ chỗ MỘT công thức (1 ca_loc) -> bán 2.
        return {"gather": {"hold": ["ca_loc", "ca_loc", "ca_loc"], "random_fish": False},
                "quan": {"time_left_ticks": 1},
                "day": {"commitments": {"accept": {"1": ["O3"]}}}}

    def test_day_handoff_adds_to_money_and_earned(self):
        # `version="1.2"` như `runner.build_sim`: giỏ cá thể + độ tươi, đúng đường production.
        sim = DaySim(self.tuning, self._scenario(), Streams(1), IdAllocator(), version="1.2")
        card = next(c for c in sim.commitments if c["id"] == "O3")
        reserved = reserved_for(sim.commitments, self.tuning["menu"])
        surplus = 3 - reserved["ca_loc"]
        sim.child.phase_tick = 4000 - 1  # bước interact -> cập bến đúng tick 4000 (trong cửa sổ)
        rows = sim.step(InputState((0.0, 0.0), {}, {"interact"}))
        self.assertEqual((sim.phase, sim.day), ("quan", 1))
        sold = next(row[1] for row in rows if row[0] == "market_sold")
        self.assertEqual(sold, {"items": {"ca_loc": surplus}, "earned": surplus * self.price["ca_loc"]})
        self.assertEqual(sim.money, card["deposit"] + surplus * self.price["ca_loc"])
        self.assertEqual(sim.earned, sim.money)  # money ≤ earned nhờ cộng cả hai (R1)
        # Hàng giữ chỗ vẫn sang ca tối; chỉ phần đã bán rời giỏ.
        gather_end = next(row[1] for row in rows if row[0] == "gather_end")
        self.assertEqual([it["kind"] for it in gather_end["inventory"]["items"]],
                         ["ca_loc"] * reserved["ca_loc"])

    def test_commitment_accepted_mid_shift_is_respected(self):
        """MAJOR-1: nhận đơn SAU khi `GatherSim` đã dựng -> chợ vẫn giữ chỗ phần đã hứa.

        Trước khi vá, giữ chỗ đóng băng lúc dựng ca sáng (rỗng), nên chợ bán cả 3 `ca_loc` và ca tối
        nhận giỏ rỗng cho đơn O3. Giờ `market_commitments` là tham chiếu sống.
        """
        sc = self._scenario()
        sc["day"] = {"commitments": {"accept": {"1": []}}}  # không nhận đơn lúc mở bảng
        sim = DaySim(self.tuning, sc, Streams(1), IdAllocator(), version="1.2")
        self.assertEqual(sim.commitments, [])
        self.assertIs(sim.child.t["market_commitments"], sim.commitments)  # tham chiếu, không bản chép
        sim.child.phase_tick = 4000 - 1
        sim.accept_commitment("O3")  # nhận đơn GIỮA ca sáng
        reserved = reserved_for(sim.commitments, self.tuning["menu"])
        surplus = 3 - reserved["ca_loc"]
        rows = sim.step(InputState((0.0, 0.0), {}, {"interact"}))
        sold = next(row[1] for row in rows if row[0] == "market_sold")
        self.assertEqual(sold, {"items": {"ca_loc": surplus}, "earned": surplus * self.price["ca_loc"]})
        gather_end = next(row[1] for row in rows if row[0] == "gather_end")
        self.assertEqual([it["kind"] for it in gather_end["inventory"]["items"]],
                         ["ca_loc"] * reserved["ca_loc"])

    def test_headless_day_sells_surplus_and_ledger_matches(self):
        """Test #7 end-to-end: `--mode day --ruleset cho-noi-v3`, cập bến tick 4000 (trong cửa sổ)."""
        arrival = self.market["arrival_ticks"]
        dock_tick = 4000  # trong `[arrival, departure)`; frame tick N -> bước kết thúc ở tick N + 1
        card = next(c for c in self.tuning["commitments"]["catalog"] if c["id"] == "O3")
        made = make_commitment(self.tuning["commitments"], card, self.tuning["menu"])
        reserved = reserved_for([dict(made, status="accepted")], self.tuning["menu"])
        surplus = 3 - reserved["ca_loc"]
        earned = surplus * self.price["ca_loc"]
        with Workdir() as w:
            sc = write_json(w.path("s.json"), self._scenario())
            inp = write_json(w.path("i.json"), {"frames": [{"tick": dock_tick - 1, "interact": True}]})
            rc, err, out = _run(w, "market", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                              "--days", "1", "--ticks", str(dock_tick + 2000),
                                              "--scenario", sc, "--inputs", inp])
            self.assertEqual(rc, 0, err)
            rows = read_jsonl(out)
        sold = events(rows, "market_sold")
        self.assertEqual([(e["tick"], e["data"]) for e in sold],
                         [(dock_tick, {"items": {"ca_loc": surplus}, "earned": earned})])
        deposit = made["deposit"]
        after = [s for s in snapshots(rows) if s["tick"] == dock_tick][0]
        self.assertEqual((after["phase"], after["money"], after["earned"]),
                         ("quan", deposit + earned, deposit + earned))
        # Snapshot pha gather lộ cửa sổ chợ: tick 3600 mở, còn 5400 tick tới `departure_ticks`.
        window = [s for s in snapshots(rows) if s["phase"] == "gather" and s["tick"] == arrival]
        self.assertEqual(window[0]["market"],
                         {"open": True, "ticks_left": self.market["departure_ticks"] - arrival})
        end = rows[-1]
        # Bước 5: ca tối chỉ `time_left_ticks: 1` nên đơn O3 trượt lúc đóng ca -> trừ `penalty`,
        # KẸP ví về 0 (review bước 5, MINOR-1: `0 ≤ money ≤ earned`).
        expected = max(0, deposit + earned - made["penalty"])
        self.assertEqual((end["reason"], end["money"], end["earned"]),
                         ("days_complete", expected, expected))
        missed = events(rows, "commitment_missed")
        self.assertEqual([e["data"]["id"] for e in missed], ["O3"])
        self.assertEqual(missed[0]["data"]["penalty_applied"], made["penalty"], "ví đủ trả phạt")


if __name__ == "__main__":
    unittest.main()
