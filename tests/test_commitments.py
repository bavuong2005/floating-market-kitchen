"""Sổ đơn buổi sáng (spec 005, US2): bảng thuần hàm bất kể seed, sổ cọc–phạt, chính sách headless.

Phủ Test #3 (`test_commitment_board_deterministic`) và nửa "nhận đơn" của Test #4
(`test_commitment_ledger`) của spec, cộng phần chính sách headless + scenario override THEO NGÀY của
plan bước 2 (2.7). Nửa "giao/trượt" của Test #4 thuộc ca tối (bước 5) nên chưa có ở đây.

Số kỳ vọng về tiền tính lại từ dữ liệu (`commitments` trong `live-features-v3.json` + `tuning.menu`);
id thẻ lấy từ catalog của chính dữ liệu đó (fixture), không phải hằng số rời.
"""

import copy
import math
import os
import subprocess
import unittest

from chonoi.contract import load_contract
from chonoi.errors import BadInput
from chonoi.ids import IdAllocator
from chonoi.inputs import InputState
from chonoi.rng import Streams
from chonoi.rulesets import VERSION, VERSION_V3, apply_v3, apply_vision, load_features
from chonoi.sim.commitments import build_board, make_commitment, tier_min_rep
from chonoi.sim.day import DaySim
from helpers import ROOT, Workdir, events, headless_cmd, read_jsonl, snapshots, write_json

V3 = VERSION_V3
# Ca sáng đóng ngay ở tick 0 bằng `interact` tại bến (mẫu của tests/test_day_mode.py).
FAST = {"gather": {"hold": ["ca_loc", "bong_sung", "bong_sung"], "random_fish": False},
        "quan": {"time_left_ticks": 1}}


def fast_scenario(**day):
    """FAST + khối `day` (uy tín, override nhận đơn): ca sáng đóng tick 0, ca tối 1 tick."""
    sc = copy.deepcopy(FAST)
    if day:
        sc["day"] = day
    return sc


def fast_frames(days):
    """Frame chạy nhanh `days` Ngày: `interact` đóng ca sáng, `shop_done` đóng Shop (mỗi Ngày 3 tick).

    Nút là CẠNH LÊN nên phải nhả nút giữa hai Ngày, nếu không Ngày sau không có cạnh và lượt chạy
    dừng ở `tick_limit`.
    """
    fr, tick = [], 0
    for _ in range(days):
        fr.append({"tick": tick, "interact": True, "shop_done": False})
        fr.append({"tick": tick + 1, "interact": False})
        fr.append({"tick": tick + 2, "shop_done": True})
        tick += 3
    return {"frames": fr}


def ledger(config, menu, card_id):
    """(payout, deposit, penalty) tính lại từ dữ liệu — công thức plan bước 2, quyết định 2."""
    card = next(c for c in config["catalog"] if c["id"] == card_id)
    tier = config["tiers"][card["tier"] - 1]
    payout = math.floor(menu[card["dish"]]["price"] * tier["payout_mult"])
    return (payout, math.floor(payout * config["deposit_ratio"]),
            math.floor(payout * config["penalty_ratio"]))


def _run(w, name, args):
    """Chạy headless với môi trường sạch `CHONOI_CONTRACT`; trả (mã thoát, stderr, đường ra).

    Ghim `PYTHONIOENCODING=utf-8` cho tiến trình con và giải mã `errors="replace"` để stderr tiếng Việt
    không làm vỡ reader thread trên Windows (code page mặc định là cp1258).
    """
    out = w.path(name + ".jsonl")
    env = {k: v for k, v in os.environ.items() if k != "CHONOI_CONTRACT"}
    env["PYTHONIOENCODING"] = "utf-8"
    proc = subprocess.run([*headless_cmd(), *args, "--out", out], cwd=ROOT, env=env,
                          capture_output=True, text=True, encoding="utf-8", errors="replace")
    return proc.returncode, proc.stderr, out


class BoardTests(unittest.TestCase):
    """Test #3: bảng là hàm thuần theo (ngày, uy tín), không phụ thuộc seed."""

    def setUp(self):
        contract = load_contract()
        self.tuning = apply_v3(contract["tuning"], load_features(V3))
        self.cfg = self.tuning["commitments"]
        self.menu = self.tuning["menu"]

    def test_board_is_pure_function_of_day_and_reputation(self):
        first = build_board(self.cfg, 1, 3.0)
        second = build_board(self.cfg, 1, 3.0)
        self.assertEqual(first, second)
        self.assertEqual([c["id"] for c in first], ["O1", "O2", "O3"])
        self.assertEqual(len(first), self.cfg["board_size"])
        self.assertNotIn("payout", first[0])  # thẻ thô: sổ cọc–phạt do make_commitment thêm

    def test_board_does_not_mutate_config(self):
        before = copy.deepcopy(self.cfg)
        build_board(self.cfg, 3, 4.2)
        self.assertEqual(self.cfg, before)

    def test_board_filters_by_day_and_reputation(self):
        """Lọc `from_day ≤ ngày` và uy tín đủ hạng; thứ tự `(-tier, id)`. Bảng rộng để thấy rõ tập hợp lệ."""
        wide = copy.deepcopy(self.cfg)
        wide["board_size"] = len(wide["catalog"])

        def ids(day, reputation):
            return [c["id"] for c in build_board(wide, day, reputation)]

        self.assertEqual(ids(1, 3.0), ["O1", "O2", "O3"])
        self.assertEqual(ids(2, 3.0), ["O1", "O2", "O3", "O4"])
        # uy tín 3.5 mở hạng 2 (O5–O7) từ Ngày 3; 4.2 mở hạng 3 (O8 từ Ngày 4, O9 từ Ngày 5).
        self.assertEqual(ids(3, 3.5), ["O5", "O6", "O7", "O1", "O2", "O3", "O4"])
        self.assertEqual(ids(4, 4.2), ["O8", "O5", "O6", "O7", "O1", "O2", "O3", "O4"])
        self.assertEqual(ids(5, 4.2), ["O8", "O9", "O5", "O6", "O7", "O1", "O2", "O3", "O4"])
        # Ngày 1 uy tín cao vẫn chỉ thấy hạng 1: catalog chưa có thẻ hạng 2/3 từ Ngày 1 (hạn chế dữ liệu).
        self.assertEqual({c["tier"] for c in build_board(wide, 1, 5.0)}, {1})
        for tier in (1, 2, 3):
            self.assertEqual(tier_min_rep(self.cfg, tier), self.cfg["tiers"][tier - 1]["min_reputation"])

    def test_board_shrinks(self):
        self.assertEqual(len(build_board(self.cfg, 1, 3.0, shrink=1)), self.cfg["board_size"] - 1)
        self.assertEqual(build_board(self.cfg, 1, 3.0, shrink=99), [])
        # shrink âm không làm bảng dài thêm: vẫn cắt theo số thẻ hợp lệ.
        self.assertEqual(build_board(self.cfg, 1, 3.0, shrink=-1), build_board(self.cfg, 1, 3.0))

    def test_reputation_unlocks_higher_tiers(self):
        """US6.1/AC#3: uy tín cao phải mở đơn hạng cao hơn trong bảng THẬT (`board_size` 3).

        Ngày 1 chỉ kiểm TÍNH CHẤT (thẻ trả về hợp lệ), không ghim danh sách: catalog có thể thêm thẻ
        hạng cao `from_day: 1` mà hành vi vẫn đúng (review bước 2, MINOR-3).
        """
        def board(day, reputation):
            return [c["id"] for c in build_board(self.cfg, day, reputation)]

        # Ngày 2, uy tín dưới ngưỡng hạng 2 (3.5): chỉ hạng 1.
        low = build_board(self.cfg, 2, 3.0)
        self.assertEqual([c["id"] for c in low], ["O1", "O2", "O3"])
        self.assertEqual({c["tier"] for c in low}, {1})
        # Ngày 2, uy tín 3.6: O5 (hạng 2) vào bảng, hạng cao đứng trước.
        high = build_board(self.cfg, 2, 3.6)
        self.assertIn("O5", [c["id"] for c in high])
        self.assertEqual(high[0]["tier"], 2)
        self.assertGreater(high[0]["tier"], low[0]["tier"])
        # Ngày 4, uy tín 4.3: O8 (hạng 3, fresh_min > 0) vào bảng.
        top = build_board(self.cfg, 4, 4.3)
        self.assertIn("O8", [c["id"] for c in top])
        self.assertEqual(top[0]["tier"], 3)
        # Cùng Ngày 4 nhưng uy tín 4.0 (dưới ngưỡng 4.2): chưa có hạng 3.
        self.assertNotIn("O8", board(4, 4.0))
        # Ngày 1: chỉ kiểm tính chất — mọi thẻ hợp lệ và bảng dài đúng luật US2.1/US2.6.
        for reputation in (0.0, 3.0, 4.2, 5.0):
            with self.subTest(day=1, reputation=reputation):
                cards = build_board(self.cfg, 1, reputation)
                eligible = [c for c in self.cfg["catalog"]
                            if c["from_day"] <= 1 and reputation >= tier_min_rep(self.cfg, c["tier"])]
                self.assertEqual(len(cards), min(self.cfg["board_size"], len(eligible)))
                for card in cards:
                    self.assertLessEqual(card["from_day"], 1)
                    self.assertGreaterEqual(reputation, tier_min_rep(self.cfg, card["tier"]))

    def test_make_commitment_ledger_fields(self):
        card = next(c for c in self.cfg["catalog"] if c["id"] == "O2")
        made = make_commitment(self.cfg, card, self.menu)
        payout, deposit, penalty = ledger(self.cfg, self.menu, "O2")
        self.assertEqual((made["payout"], made["deposit"], made["penalty"]), (payout, deposit, penalty))
        self.assertEqual(made["status"], "offered")
        self.assertEqual(made["id"], "O2")

    def test_make_commitment_rejects_dish_not_in_menu(self):
        card = dict(self.cfg["catalog"][0], dish="khong_co_mon_nay")
        with self.assertRaises(BadInput):
            make_commitment(self.cfg, card, self.menu)


class LedgerTests(unittest.TestCase):
    """Test #4 (nửa nhận đơn): cọc vào CẢ money và earned, không cộng hai lần, quá hạn mức -> BadInput."""

    def setUp(self):
        contract = load_contract()
        self.tuning = apply_v3(contract["tuning"], load_features(V3))
        self.cfg = self.tuning["commitments"]

    def _sim(self, scenario=None, days=1):
        return DaySim(self.tuning, scenario or {}, Streams(1), IdAllocator(), days=days)

    def test_accept_adds_deposit_to_money_and_earned(self):
        sim = self._sim()
        card = sim.board[0]
        _, deposit, _ = ledger(self.cfg, self.tuning["menu"], card["id"])
        self.assertEqual(sim.accept_commitment(card["id"])[0][0], "commitment_accepted")
        self.assertEqual(sim.money, deposit)
        self.assertEqual(sim.earned, deposit)  # money ≤ earned nhờ cộng cả hai
        snap = sim.snapshot()
        self.assertEqual([c["id"] for c in snap["commitments"]], [card["id"]])
        self.assertEqual(snap["commitments"][0]["status"], "accepted")

    def test_accept_twice_raises_and_does_not_double_count(self):
        sim = self._sim()
        sim.accept_commitment("O1")
        money, earned = sim.money, sim.earned
        with self.assertRaises(BadInput):
            sim.accept_commitment("O1")
        self.assertEqual((sim.money, sim.earned), (money, earned))
        self.assertEqual(len(sim.commitments), 1)

    def test_accept_beyond_max_commitments_is_bad_input(self):
        sim = self._sim()
        # US7.1: hạn mức theo NGÀY (`max_by_day`), Ngày 1 mở ít đơn hơn `max_commitments`.
        limit = sim._max_commitments()
        self.assertLess(limit, len(sim.board))
        for card in sim.board[:limit]:
            sim.accept_commitment(card["id"])
        money = sim.money
        with self.assertRaises(BadInput):
            sim.accept_commitment(sim.board[limit]["id"])
        self.assertEqual(sim.money, money)
        self.assertEqual(sim.board[limit]["status"], "offered")

    def test_decline_keeps_money_and_marks_status(self):
        sim = self._sim()
        self.assertEqual(sim.decline_commitment("O1"), [("commitment_declined", {"id": "O1"})])
        self.assertEqual((sim.money, sim.earned), (0, 0))
        self.assertEqual(sim.board[0]["status"], "declined")
        with self.assertRaises(BadInput):
            sim.accept_commitment("O1")  # đã từ chối thì không nhận được nữa

    def test_unknown_card_is_bad_input(self):
        sim = self._sim()
        with self.assertRaises(BadInput):
            sim.accept_commitment("O99")

    def test_offered_cards_decline_when_leaving_gather(self):
        """US2.5: đơn không nhận biến mất khi bắt đầu xuống sông, không phạt."""
        sim = self._sim()
        _, deposit, _ = ledger(self.cfg, self.tuning["menu"], "O1")
        sim.accept_commitment("O1")
        rows = sim.step(InputState((0.0, 0.0), {}, {"interact"}))  # interact tại bến -> gather_end
        names = [row[0] for row in rows]
        self.assertIn("gather_end", names)
        self.assertEqual(names[-1], "phase_start")
        self.assertEqual(sim.phase, "quan")
        self.assertEqual([c["id"] for c in sim.board if c["status"] == "declined"], ["O2", "O3"])
        self.assertEqual([row[1]["id"] for row in rows if row[0] == "commitment_declined"], ["O2", "O3"])
        self.assertEqual((sim.money, sim.earned), (deposit, deposit))

    def test_runtime_skips_accept_id_missing_from_board(self):
        """Unit: id chọn tay rơi khỏi bảng vì uy tín tụt -> `commitment_skipped`, không ném BadInput."""
        sim = self._sim({"gather": dict(FAST["gather"]), "quan": {"time_left_ticks": 1},
                         "day": {"reputation": 3.6, "commitments": {"accept": {"2": ["O5"]}}}}, days=2)
        self.assertEqual(sim.commitments, [])  # Ngày 1 không khai khóa -> không nhận
        sim.step(InputState((0.0, 0.0), {}, {"interact"}))
        sim.child.reputation = 3.0  # khách bỏ đi -> tụt dưới ngưỡng hạng 2
        sim.step(InputState((0.0, 0.0), {}, set()))
        rows = sim.step(InputState((0.0, 0.0), {}, {"shop_done"}))
        self.assertEqual((sim.day, sim.phase), (2, "gather"))
        self.assertNotIn("O5", [c["id"] for c in sim.board])
        self.assertEqual([(row[0], row[1]) for row in rows if row[0] == "commitment_skipped"],
                         [("commitment_skipped", {"day": 2, "id": "O5", "reason": "not_on_board"})])
        self.assertEqual(sim.commitments, [])
        self.assertEqual((sim.money, sim.earned), (0, 0))

    def test_no_flag_means_no_auto_accept(self):
        """R4: `auto_accept` chỉ có ở headless; tuning v3 (đường live) không tự nhận."""
        self.assertNotIn("auto_accept", self.cfg)
        sim = self._sim()
        self.assertEqual(sim.commitments, [])
        names = [row[0] for row in sim.initial_events()]
        self.assertIn("commitment_offered", names)
        self.assertNotIn("commitment_accepted", names)

    def test_scenario_accept_keyed_by_day(self):
        """US2.7: `accept` khóa theo Ngày — Ngày 1 nhận theo khóa "1" (US7.1: hạn mức Ngày 1 = 1)."""
        sim = self._sim({"day": {"commitments": {"accept": {"1": ["O3"]}}}})
        self.assertEqual([c["id"] for c in sim.commitments], ["O3"])
        _, d3, _ = ledger(self.cfg, self.tuning["menu"], "O3")
        self.assertEqual(sim.money, d3)

    def test_scenario_accept_for_other_day_does_not_apply(self):
        """Khóa của Ngày khác không được dùng cho Ngày 1 (đúng lỗi MAJOR-1 của review bước 2)."""
        sim = self._sim({"day": {"commitments": {"accept": {"2": ["O5"]}}}})
        self.assertEqual(sim.commitments, [])
        self.assertEqual((sim.money, sim.earned), (0, 0))

    def test_multi_day_board_follows_reputation_and_deposits_accumulate(self):
        """MINOR-4: đường `_start_day` Ngày 2+ (nơi chứa MAJOR-1) — bảng đổi theo uy tín, cọc cộng dồn.

        Bước 5: ca tối chỉ 1 tick nên đóng cửa ngay, đơn đã nhận không kịp giao -> `commitment_missed`
        (phạt, giữ cọc, uy tín `miss_reputation_delta`). Uy tín đặt trước lúc đóng ca là
        `3.6 − miss_reputation_delta` để sau khi trượt còn đúng 3.6 (ngưỡng hạng 2) — test vẫn kiểm
        đúng điều nó muốn kiểm: uy tín kế thừa mở hạng 2 ở Ngày 2 và cọc cộng dồn.
        """
        sim = self._sim({"gather": dict(FAST["gather"]), "quan": {"time_left_ticks": 1},
                         "day": {"reputation": 3.0}}, days=2)
        day1 = [c["id"] for c in sim.board]
        self.assertEqual(day1, ["O1", "O2", "O3"])
        sim.accept_commitment("O1")
        _, d1, penalty1 = ledger(self.cfg, self.tuning["menu"], "O1")
        self.assertEqual((sim.money, sim.earned), (d1, d1))
        sim.step(InputState((0.0, 0.0), {}, {"interact"}))  # ca sáng đóng -> quan
        self.assertEqual(sim.phase, "quan")
        sim.child.reputation = 3.6 - self.cfg["miss_reputation_delta"]
        sim.step(InputState((0.0, 0.0), {}, set()))  # quan_end -> shop (đơn O1 trượt vì đóng ca)
        self.assertEqual(sim.phase, "shop")
        self.assertAlmostEqual(sim.state.reputation, 3.6, places=6)
        self.assertEqual([c["status"] for c in sim.commitments], ["missed"])
        # Ví KẸP về 0 khi phạt vượt ví (review bước 5, MINOR-1: `0 ≤ money ≤ earned`).
        self.assertEqual((sim.money, sim.earned), (max(0, d1 - penalty1), max(0, d1 - penalty1)))
        rows = sim.step(InputState((0.0, 0.0), {}, {"shop_done"}))  # shop_end -> Ngày 2
        self.assertEqual((sim.day, sim.phase), (2, "gather"))
        self.assertEqual([row[0] for row in rows if row[0] == "commitment_offered"], ["commitment_offered"])
        day2 = [c["id"] for c in sim.board]
        self.assertNotEqual(day2, day1)
        self.assertEqual(day2[0], "O5")  # uy tín 3.6 mở hạng 2
        self.assertEqual(sim.commitments, [])  # sổ đơn reset mỗi Ngày
        sim.accept_commitment("O5")
        _, d5, _ = ledger(self.cfg, self.tuning["menu"], "O5")
        # Ví Ngày 1 đã kẹp 0 -> Ngày 2 chỉ cộng cọc mới (review bước 5, MINOR-1).
        self.assertEqual((sim.money, sim.earned),
                         (max(0, d1 - penalty1) + d5, max(0, d1 - penalty1) + d5))

    def test_v2_tuning_has_empty_board(self):
        v2 = apply_vision(load_contract()["tuning"], load_features(VERSION))
        sim = DaySim(v2, {}, Streams(1), IdAllocator())
        self.assertEqual((sim.board, sim.commitments), ([], []))
        self.assertNotIn("board", sim.snapshot())
        self.assertEqual([row[0] for row in sim.initial_events()],
                         ["day_start", "day_plan", "phase_start"])


class HeadlessPolicyTests(unittest.TestCase):
    """US2.7: headless v3 nhận `min(max_commitments, số thẻ)` thẻ đầu; scenario chọn tay thì thay."""

    def setUp(self):
        contract = load_contract()
        self.tuning = apply_v3(contract["tuning"], load_features(V3))
        self.cfg = self.tuning["commitments"]
        self.menu = self.tuning["menu"]

    def test_headless_auto_accepts_first_cards(self):
        with Workdir() as w:
            rc, err, out = _run(w, "auto", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                            "--days", "1", "--ticks", "1"])
            self.assertEqual(rc, 0, err)
            rows = read_jsonl(out)
        offered = events(rows, "commitment_offered")
        self.assertEqual(len(offered), 1)
        board = offered[0]["data"]["board"]
        # US7.1: headless Ngày 1 nhận `min(max_by_day["1"], số thẻ)` thẻ đầu (Ngày 1 = 1).
        limit = self.cfg.get("max_by_day", {}).get("1", self.cfg["max_commitments"])
        accepted = [e["data"]["id"] for e in events(rows, "commitment_accepted")]
        self.assertEqual(accepted, [c["id"] for c in board[:limit]])
        expected = sum(ledger(self.cfg, self.menu, cid)[1] for cid in accepted)
        snap = snapshots(rows)[0]
        self.assertEqual((snap["money"], snap["earned"]), (expected, expected))
        self.assertEqual([c["status"] for c in snap["commitments"]], ["accepted"] * limit)

    def test_board_is_identical_for_any_seed(self):
        """Test #3 phía headless: seed khác vẫn ra cùng bảng (hàm thuần, không RNG)."""
        boards = []
        with Workdir() as w:
            for seed in (1, 7, 12345):
                rc, err, out = _run(w, f"seed{seed}", ["--mode", "day", "--ruleset", V3,
                                                       "--seed", str(seed), "--days", "1", "--ticks", "1"])
                self.assertEqual(rc, 0, err)
                rows = read_jsonl(out)
                boards.append((events(rows, "commitment_offered")[0]["data"]["board"],
                               snapshots(rows)[0]["board"]))
        self.assertEqual(boards[0], boards[1])
        self.assertEqual(boards[0], boards[2])

    def test_scenario_accept_overrides_policy(self):
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), {"day": {"commitments": {"accept": {"1": ["O3"]}}}})
            rc, err, out = _run(w, "override", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                                "--days", "1", "--ticks", "1", "--scenario", sc])
            self.assertEqual(rc, 0, err)
            rows = read_jsonl(out)
        self.assertEqual([e["data"]["id"] for e in events(rows, "commitment_accepted")], ["O3"])
        self.assertEqual(snapshots(rows)[0]["money"], ledger(self.cfg, self.menu, "O3")[1])

    def test_scenario_accept_empty_list_means_no_accept(self):
        """MINOR-1: `{"1": []}` là "Ngày 1 không nhận đơn nào", KHÔNG được rơi xuống auto_accept."""
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), {"day": {"commitments": {"accept": {"1": []}}}})
            rc, err, out = _run(w, "empty", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                             "--days", "1", "--ticks", "1", "--scenario", sc])
            self.assertEqual(rc, 0, err)
            rows = read_jsonl(out)
        self.assertEqual(events(rows, "commitment_accepted"), [])
        self.assertEqual(snapshots(rows)[0]["money"], 0)
        self.assertTrue(events(rows, "commitment_offered"), "bảng vẫn phải được phát")

    def test_scenario_accept_flat_list_exits_2_with_hint(self):
        """MAJOR-1: danh sách phẳng dùng chung mọi Ngày bị từ chối, thông điệp chỉ cách khai theo Ngày."""
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), {"day": {"commitments": {"accept": ["O1"]}}})
            rc, err, out = _run(w, "flat", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                            "--days", "1", "--ticks", "1", "--scenario", sc])
            self.assertEqual(rc, 2, err)
            self.assertIn("theo Ngày", err)
            self.assertFalse(os.path.exists(out), "lỗi đầu vào phải chặn TRƯỚC khi ghi đầu ra")

    def test_scenario_accept_over_max_commitments_exits_2(self):
        """MINOR-1: vượt `max_commitments` là lỗi đầu vào, chặn ở validate chứ không chết lúc chạy."""
        limit = self.cfg["max_commitments"]
        ids = [c["id"] for c in self.cfg["catalog"][:limit + 1]]
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), {"day": {"commitments": {"accept": {"1": ids}}}})
            rc, err, out = _run(w, "over", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                            "--days", "1", "--ticks", "1", "--scenario", sc])
            self.assertEqual(rc, 2, err)
            self.assertIn("max_commitments", err)
            self.assertFalse(os.path.exists(out))

    def test_scenario_accept_unknown_id_exits_2(self):
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), {"day": {"commitments": {"accept": {"1": ["O99"]}}}})
            rc, err, _ = _run(w, "bad", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                         "--days", "1", "--ticks", "1", "--scenario", sc])
        self.assertEqual(rc, 2, err)
        self.assertIn("catalog", err)

    def test_scenario_accept_from_day_after_the_day_exits_2_before_writing(self):
        """MINOR-A: id có trong catalog nhưng `from_day` sau Ngày khai phải chặn ở validate.

        Ca thật: `accept {"3": ["O8"]}` (O8 `from_day: 4`) từng exit 2 GIỮA lượt và để lại tệp ra dở
        dang; giờ phải exit 2 trước khi ghi byte nào.
        """
        late = next(c for c in self.cfg["catalog"] if c["from_day"] > 1)
        day = late["from_day"] - 1
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), {"day": {"commitments": {"accept": {str(day): [late["id"]]}}}})
            rc, err, out = _run(w, "early", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                             "--days", "3", "--ticks", "10", "--scenario", sc])
            self.assertEqual(rc, 2, err)
            self.assertIn(late["id"], err)
            self.assertIn("from_day", err)
            self.assertFalse(os.path.exists(out), "lỗi đầu vào phải chặn TRƯỚC khi ghi đầu ra")

    def test_commitments_scenario_rejected_without_v3(self):
        """`day.commitments` chỉ có nghĩa ở v3: contract và v2 đều từ chối, thông điệp nêu ruleset."""
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), {"day": {"commitments": {"accept": {"1": ["O1"]}}}})
            for label, extra in (("contract", []), ("v2", ["--ruleset", VERSION])):
                with self.subTest(ruleset=label):
                    rc, err, out = _run(w, label, ["--mode", "day", "--seed", "1", "--days", "1",
                                                   "--ticks", "1", "--scenario", sc, *extra])
                    self.assertEqual(rc, 2, err)
                    self.assertIn(V3, err)
                    self.assertFalse(os.path.exists(out))

    def test_runtime_reputation_drop_skips_accept_id_instead_of_failing(self):
        """Uy tín RUNTIME tụt (khách bỏ đi) làm id chọn tay rơi khỏi bảng: bỏ qua + `commitment_skipped`.

        Ca thật: `accept {"4": ["O8"]}` + uy tín 4.3 + `--days 4 --ticks 120000`. Uy tín tụt
        4.3 → 4.2 → 4.1 → 4.0, O8 (hạng 3, ngưỡng 4.2) rơi khỏi bảng Ngày 4. Trước đây lượt chạy chết
        giữa đường (exit 2, tệp ra dở dang); giờ phải exit 0, đủ 4 Ngày, và có `commitment_skipped`.
        """
        late = next(c for c in self.cfg["catalog"] if c["from_day"] > 1 and c["tier"] > 1)
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), {"day": {
                "reputation": self.cfg["tiers"][late["tier"] - 1]["min_reputation"],
                "commitments": {"accept": {str(late["from_day"]): [late["id"]]}}}})
            rc, err, out = _run(w, "drop", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                            "--days", str(late["from_day"]), "--ticks", "120000",
                                            "--scenario", sc])
            self.assertEqual(rc, 0, err)
            rows = read_jsonl(out)
        skipped = [(e["day"], e["data"]["id"], e["data"]["reason"]) for e in events(rows, "commitment_skipped")]
        self.assertEqual(skipped, [(late["from_day"], late["id"], "not_on_board")])
        self.assertNotIn(late["id"], [e["data"]["id"] for e in events(rows, "commitment_accepted")])
        # Uy tín thật sự tụt qua các Ngày — đây là nguyên nhân, không phải validate tĩnh.
        per_day = [(s["day"], s["reputation"]) for s in snapshots(rows)
                   if s["phase"] == "gather" and s["phase_tick"] == 0]
        self.assertEqual([d for d, _ in per_day], list(range(1, late["from_day"] + 1)))
        self.assertLess(per_day[-1][1], self.cfg["tiers"][late["tier"] - 1]["min_reputation"])
        end = rows[-1]
        self.assertEqual((end["reason"], end["days_completed"]), ("days_complete", late["from_day"]))

    def test_multi_day_accept_by_day_and_high_reputation(self):
        """MAJOR-1 repro: `--days 3`, uy tín 4.3, accept theo Ngày -> exit 0, đủ 3 Ngày, không vỡ giữa lượt.

        Ngày 1 chỉ có thẻ hạng 1 trong catalog nên nhận O1; Ngày 2 uy tín 4.3 mở hạng 2 nên nhận O5;
        Ngày 3 không khai khóa -> rơi xuống chính sách `auto_accept` của headless. Không id nào bị bỏ
        qua (không có `commitment_skipped`).
        """
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), fast_scenario(
                reputation=4.3, commitments={"accept": {"1": ["O1"], "2": ["O5"]}}))
            inp = write_json(w.path("i.json"), fast_frames(3))
            rc, err, out = _run(w, "days3", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                             "--days", "3", "--ticks", "10", "--scenario", sc,
                                             "--inputs", inp])
            self.assertEqual(rc, 0, err)
            rows = read_jsonl(out)
        self.assertEqual([e["day"] for e in events(rows, "commitment_offered")], [1, 2, 3])
        accepted = [(e["day"], e["data"]["id"]) for e in events(rows, "commitment_accepted")]
        self.assertEqual(accepted[:2], [(1, "O1"), (2, "O5")])
        self.assertEqual(len([a for a in accepted if a[0] == 3]), self.cfg["max_commitments"])
        self.assertEqual(events(rows, "commitment_skipped"), [])
        end = rows[-1]
        self.assertEqual((end["reason"], end["days_completed"]), ("days_complete", 3))

    def test_multi_day_accept_by_day_two_days(self):
        """MINOR-4: `--days 2` với `accept` theo Ngày — Ngày 2 dùng khóa "2", không lặp khóa "1".

        Bước 5: ca tối 1 tick -> mỗi Ngày đơn đã nhận trượt lúc đóng ca (phạt, giữ cọc). Uy tín đầu
        kỳ đặt là `3.6 − miss_reputation_delta` để sau Ngày 1 (một lần trượt) còn đúng 3.6 và O5
        (hạng 2, ngưỡng 3.5) vẫn lên bảng Ngày 2.
        """
        with Workdir() as w:
            sc = write_json(w.path("sc.json"), fast_scenario(
                reputation=3.6 - self.cfg["miss_reputation_delta"],
                commitments={"accept": {"1": ["O1"], "2": ["O5"]}}))
            inp = write_json(w.path("i.json"), fast_frames(2))
            rc, err, out = _run(w, "days2", ["--mode", "day", "--ruleset", V3, "--seed", "1",
                                             "--days", "2", "--ticks", "8", "--scenario", sc,
                                             "--inputs", inp])
            self.assertEqual(rc, 0, err)
            rows = read_jsonl(out)
        accepted = [(e["day"], e["data"]["id"]) for e in events(rows, "commitment_accepted")]
        self.assertEqual(accepted, [(1, "O1"), (2, "O5")])
        deposits = sum(ledger(self.cfg, self.menu, cid)[1] for cid in ("O1", "O5"))
        penalties = sum(ledger(self.cfg, self.menu, cid)[2] for cid in ("O1", "O5"))
        end = rows[-1]
        self.assertEqual((end["reason"], end["days_completed"]), ("days_complete", 2))
        # Ví KẸP về 0 khi phạt vượt ví (review bước 5, MINOR-1).
        expected = max(0, deposits - penalties)
        self.assertEqual((end["money"], end["earned"]), (expected, expected))
        self.assertEqual(sorted(e["data"]["id"] for e in events(rows, "commitment_missed")), ["O1", "O5"])

    def test_v2_day_has_no_commitment_events_or_fields(self):
        with Workdir() as w:
            rc, err, out = _run(w, "v2day", ["--mode", "day", "--seed", "1", "--days", "1", "--ticks", "1"])
            self.assertEqual(rc, 0, err)
            rows = read_jsonl(out)
        names = [r["name"] for r in events(rows)]
        self.assertFalse([n for n in names if n.startswith("commitment_")], names)
        snap = snapshots(rows)[0]
        self.assertNotIn("board", snap)
        self.assertNotIn("commitments", snap)
        self.assertEqual((snap["money"], snap["earned"]), (0, 0))


if __name__ == "__main__":
    unittest.main()
