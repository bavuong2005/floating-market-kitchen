"""Ca tối v3 — bước 5 (spec 005, US5; `docs/design/plan-step5.md`).

Phủ Test #9 (`test_commitment_night`), #10 (`test_fresh_min_tier3`), #13 (`test_snapshot_gate` phần
`customer_type`) và #14 (`test_can_close_early_commitments`) của spec, cộng #8 (`test_night_scarcity`):
hàng chờ, ba kiểu khách, khách hẹn từ đơn đã nhận, giao/trượt/nhả, `fresh_avg_u` + `quality_tiers`.

Mọi số kỳ vọng tính lại từ dữ liệu (`live-features-v3.json`, `tuning.menu`, `tuning.quan`) — không
hard-code số cân bằng. Các ca dựng thẳng `QuanSim`/`DaySim` để chạy tất định, không phụ thuộc input.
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


def v3_tuning():
    return apply_v3(load_contract()["tuning"], load_features(V3))


TUNING = v3_tuning()
CFG = TUNING["commitments"]
MENU = TUNING["menu"]
Q = TUNING["quan"]


def ledger(card_id, cfg=CFG, menu=MENU):
    """(payout, deposit, penalty) tính lại từ dữ liệu — công thức `make_commitment`."""
    card = next(c for c in cfg["catalog"] if c["id"] == card_id)
    tier = cfg["tiers"][card["tier"] - 1]
    payout = math.floor(menu[card["dish"]]["price"] * tier["payout_mult"])
    return payout, math.floor(payout * cfg["deposit_ratio"]), math.floor(payout * cfg["penalty_ratio"])


def accepted_card(card_id, cfg=CFG, menu=MENU):
    """Thẻ đơn đã nhận (như `DaySim.accept_commitment` để lại trong sổ)."""
    card = next(c for c in cfg["catalog"] if c["id"] == card_id)
    return dict(make_commitment(cfg, card, menu), status="accepted")


def run(sim, n):
    evs = []
    for _ in range(n):
        evs.extend(sim.step(IDLE))
    return evs


def by_name(evs, name):
    return [data for ename, data in evs if ename == name]


def wallet(sim):
    """Tổng ví của Ngày khi dựng `QuanSim` trực tiếp: ví Ngày lúc mở ca + phần ca này kiếm/trừ."""
    return sim.wallet_money + sim.money, sim.wallet_earned + sim.earned


def one_table(tuning=TUNING, types=None):
    """Fixture đúng MỘT bàn (T1) — để ép hàng chờ; không sửa contract thật."""
    t = copy.deepcopy(tuning)
    t["quan"]["tables"] = [t["quan"]["tables"][0]]
    if types is not None:
        t["customer_types"] = [entry for entry in t["customer_types"] if entry["id"] in types]
    return t


def day_sim(accept=(), hold=("ca_loc", "ca_loc", "ca_loc"), ticks=8000, reputation=None,
            random_customers=False):
    """DaySim v3: ca sáng đóng ngay bằng `interact` ở bến, ca tối `ticks` tick."""
    day = {"commitments": {"accept": {"1": list(accept)}}}
    if reputation is not None:
        day["reputation"] = reputation
    return DaySim(TUNING, {"gather": {"hold": list(hold), "random_fish": False},
                           "quan": {"time_left_ticks": ticks, "random_customers": random_customers},
                           "day": day}, Streams(1), IdAllocator(), version="1.2")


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


class QueueTests(unittest.TestCase):
    """Test #8: hết bàn trống -> khách vào HÀNG CHỜ (không bị bỏ), vào bàn khi có bàn trống."""

    def setUp(self):
        tuning = one_table()
        # Bước 6 (US6.2): nhịp khách phụ thuộc uy tín, mà khách hết kiên nhẫn làm uy tín tụt
        # (`left_reputation_delta`) -> lịch đến KHÔNG còn là bội số của một interval cố định. Ca này đo
        # CAP hàng chờ, nên ghim uy tín đứng yên để phép đếm theo lịch còn đúng; nhịp theo uy tín có
        # test riêng ở `tests/test_reputation.py`.
        tuning["quan"]["left_reputation_delta"] = 0
        self.sim = QuanSim(tuning, {"stock": dict(FULL_STOCK)}, Streams(1), IdAllocator())
        self.first = Q["first_customer_tick"]
        self.interval = int(round(Q["customer_interval_s"] * TICK))

    def test_second_arrival_waits_instead_of_leaving(self):
        evs = run(self.sim, self.first + self.interval)
        arrived = by_name(evs, "customer_arrived")
        self.assertEqual(len(arrived), 1, "một bàn thì chỉ một khách ngồi")
        self.assertEqual(len(self.sim.queue), 1)
        queued = self.sim.queue[0]
        self.assertNotEqual(queued["id"], arrived[0]["order_id"], "khách thứ hai là người đang chờ")
        self.assertEqual(by_name(evs, "customer_left"), [], "khách thứ hai KHÔNG bị bỏ")
        snap = self.sim.snapshot()
        self.assertEqual([p["id"] for p in snap["queue"]], [queued["id"]])
        self.assertEqual(snap["queue"][0]["customer_type"], queued["customer_type"])

    def test_queued_customer_is_seated_when_table_frees(self):
        run(self.sim, self.first + self.interval)
        queued_id = self.sim.queue[0]["id"]
        seated_first = self.sim.customers[0]
        evs = run(self.sim, seated_first["patience_ticks_left"] + 1)  # khách đầu hết kiên nhẫn
        left = [(d["order_id"], d["reason"]) for d in by_name(evs, "customer_left")]
        self.assertIn((seated_first["id"], "patience"), left)
        seated = [d for d in by_name(evs, "customer_arrived") if d["order_id"] == queued_id]
        self.assertEqual(len(seated), 1, "khách chờ lâu nhất vào bàn trước")
        self.assertEqual(seated[0]["table_id"], "T1")
        self.assertNotIn(queued_id, [p["id"] for p in self.sim.queue])

    def test_queue_does_not_lose_patience(self):
        """Plan 5.1/R1: khách CHỜ không mất kiên nhẫn (tránh ngõ cụt)."""
        run(self.sim, self.first + self.interval)
        queued = self.sim.queue[0]
        self.assertNotIn("patience_ticks_left", queued)
        run(self.sim, 3000)
        self.assertIn(queued, self.sim.queue, "khách chờ vẫn ở hàng sau 50 s")

    def test_queue_is_capped_by_data(self):
        """R1: cap độ dài hàng chờ đọc từ dữ liệu; khách vượt cap rời đi và VẪN được ghi log."""
        cap = TUNING["customer_queue"]["max_waiting"]
        extra = 3
        ticks = self.first + self.interval * (cap + extra)
        evs = run(self.sim, ticks)
        scheduled = (ticks - self.first) // self.interval + 1
        queue_full = [d for d in by_name(evs, "customer_left") if d["reason"] == "queue_full"]
        self.assertTrue(queue_full, "cầu vượt cap -> có khách phải rời đi")
        self.assertLessEqual(len(self.sim.queue), cap)
        # Không khách nào mất tích: mỗi lượt khách hoặc đã vào bàn, hoặc đang chờ, hoặc bị trả về.
        self.assertEqual(len(by_name(evs, "customer_arrived")) + len(self.sim.queue) + len(queue_full),
                         scheduled)

    def test_v2_has_no_queue_and_drops_extra_customers(self):
        """v2/contract: đường cũ — hết bàn là bỏ lượt, không hàng chờ, snapshot không có `queue`."""
        v2 = apply_vision(load_contract()["tuning"], load_features(VERSION))
        sim = QuanSim(one_table(v2), {"stock": dict(FULL_STOCK)}, Streams(1), IdAllocator())
        evs = run(sim, sim.t["first_customer_tick"] + int(round(sim.t["customer_interval_s"] * TICK)))
        self.assertEqual(len(by_name(evs, "customer_arrived")), 1)
        self.assertEqual(by_name(evs, "customer_left"), [])
        self.assertNotIn("queue", sim.snapshot())
        self.assertEqual([c for c in sim.snapshot()["customers"] if "customer_type" in c], [])


class CustomerTypeTests(unittest.TestCase):
    """US5.1/US5.2: ba kiểu khách đọc `patience_s`/`eat_s`/`tip_rate`/`dish_pool` từ dữ liệu."""

    def _first(self, type_id):
        sim = QuanSim(one_table(types=(type_id,)), {"stock": dict(FULL_STOCK)}, Streams(1), IdAllocator())
        evs = run(sim, sim.t["first_customer_tick"])
        return sim, by_name(evs, "customer_arrived")[0]

    def test_types_differ_in_patience_and_dish_pool(self):
        entries = {entry["id"]: entry for entry in TUNING["customer_types"]}
        self.assertGreater(len(entries), 1)
        seen = {}
        for type_id, entry in entries.items():
            with self.subTest(type=type_id):
                sim, arrived = self._first(type_id)
                customer = sim.customers[0]
                self.assertEqual(customer["customer_type"], type_id)
                self.assertEqual(arrived["customer_type"], type_id)
                self.assertEqual(customer["patience_ticks_left"],
                                 round((entry["patience_s"] + sim.table_patience_bonus.get("T1", 0)) * TICK))
                if entry["dish_pool"] == "fast":
                    # `fast` = món `cook_s` nhỏ nhất trong menu NẤU ĐƯỢC (món dự phòng `chao_trang`
                    # không bao giờ được chọn làm món gọi thường).
                    pool = [d for d in MENU if d != sim.fallback_dish_id]
                    self.assertEqual(customer["dish_id"], min(pool, key=lambda d: (MENU[d]["cook_s"], d)))
                seen[type_id] = customer["patience_ticks_left"]
        self.assertGreater(len(set(seen.values())), 1, "ba kiểu phải khác nhau về kiên nhẫn")

    def test_type_choice_uses_its_own_stream(self):
        """R2: chọn kiểu qua luồng MỚI `customer_type`; luồng cũ `customer_dish` không bị tiêu thụ."""
        sim = QuanSim(one_table(types=("di_cho",)), {"stock": dict(FULL_STOCK)}, Streams(1), IdAllocator())
        before = sim.rng.get("customer_dish").getstate()
        run(sim, sim.t["first_customer_tick"])
        self.assertEqual(sim.rng.get("customer_dish").getstate(), before)
        self.assertIn("customer_type", sim.rng._streams, "kiểu khách phải lấy từ luồng riêng")

    def test_tip_and_eat_follow_type(self):
        """Per-type thắng `tuning.quan`: boa theo `tip_rate`, thời gian ăn theo `eat_s`."""
        entry = next(e for e in TUNING["customer_types"] if e["dish_pool"] == "fast")
        dish = "goi_bong_sung"
        recipe = MENU[dish]["recipe"]
        stock = [{"id": f"I{index}", "kind": kind, "fresh": 100}
                 for kind, count in sorted(recipe.items()) for index in range(1, count + 1)]
        sim = QuanSim(one_table(), {"stock": stock, "random_customers": False, "time_left_ticks": 8000},
                      Streams(1), IdAllocator())
        customer = {"id": "C9", "table_id": "T1", "dish_id": dish, "order_tick": 0,
                    "state": "waiting", "order_status": "reserved",
                    "patience_ticks_left": round(entry["patience_s"] * TICK), "eat_ticks_left": 0,
                    "reserved": [item["id"] for item in stock], "customer_type": entry["id"]}
        sim.customers.append(customer)
        sim.ids.reserve("C9")
        evs = cook_and_serve(sim, customer)
        self.assertIn("served", [name for name, _ in evs])
        price = customer["base_price"]
        self.assertEqual(price, math.floor(MENU[dish]["price"] * TUNING["quality_tiers"][0][1]))
        self.assertEqual(customer["tip"], math.floor(price * entry["tip_rate"]))
        self.assertEqual(customer["eat_ticks_left"], round(entry["eat_s"] * TICK))


class CommitmentNightTests(unittest.TestCase):
    """Test #9: đơn đã nhận -> khách hẹn đúng món/slot; giao -> `commitment_served`; trượt/nhả."""

    def test_commitment_customer_arrives_at_slot_with_fixed_dish(self):
        card = accepted_card("O3")
        slot = CFG["slots"]["early"][0]
        sim = day_sim(["O3"])
        sim.step(HIT)  # cập bến -> ca tối
        quan = sim.child
        self.assertEqual([(s["slot"], s["arrival"]) for s in quan.commitment_spawns], [("early", slot)])
        self.assertEqual(by_name(run(quan, slot - 1), "customer_arrived"), [], "chưa tới slot chưa đến")
        evs = run(quan, 1)
        arrived = by_name(evs, "customer_arrived")
        self.assertEqual(len(arrived), 1)
        self.assertEqual(arrived[0]["commitment_id"], "O3")
        customer = next(c for c in quan.customers if c.get("commitment_id") == "O3")
        self.assertEqual(customer["dish_id"], card["dish"])
        self.assertEqual(customer["patience_ticks_left"],
                         round(CFG["commitment_patience_s"] * TICK))
        order_type = next(e for e in TUNING["customer_types"] if e["dish_pool"] == "order")
        self.assertEqual(customer["customer_type"], order_type["id"])
        # Giữ nguyên liệu TRƯỚC: phần đã giữ không còn trong kho khả dụng cho khách khác.
        recipe = MENU[card["dish"]]["recipe"]
        self.assertEqual(len(customer["reserved"]), sum(recipe.values()))
        available = quan._available()
        for kind, count in recipe.items():
            total = sum(1 for item in quan.stock if item["kind"] == kind)
            self.assertEqual(available.get(kind, 0), total - count)

    def test_serve_inside_window_pays_payout_minus_deposit(self):
        """MAJOR-1: nấu TẠI CHỖ rồi giao luôn vẫn ĐÚNG HẠN với `window_ticks` trong dữ liệu.

        Ca này KHÔNG dời `commitment_arrival`: khách tới slot, người chơi nấu đúng món của đơn ngay
        khi khách tới, giao ngay khi chín — phải `late=False`. Trước khi nới `window_ticks`, ca này
        luôn trễ vì cửa sổ 5 s ngắn hơn `cook_s`.
        """
        payout, deposit, _ = ledger("O3")
        sim = day_sim(["O3"])
        sim.step(HIT)
        quan = sim.child
        run(quan, CFG["slots"]["early"][0])
        customer = next(c for c in quan.customers if c.get("commitment_id") == "O3")
        self.assertEqual(customer["commitment_arrival"], CFG["slots"]["early"][0])
        stove = next(s for s in quan.stoves if s["state"] == "idle")
        quan.pos = list(stove["pos"])
        quan.cook_choice(stove["id"], customer["dish_id"])
        run(quan, MENU[customer["dish_id"]]["cook_s"] * 60 + 2)
        quan.pos = list(stove["pos"])
        quan.step(HIT)
        table = next(t for t in quan.tables if t["id"] == customer["table_id"])
        quan.pos = list(table["pos"])
        evs = quan.step(HIT)
        self.assertEqual([name for name, _ in evs], ["served", "commitment_served"])
        served = evs[1][1]
        self.assertFalse(served["late"], "nấu tại chỗ món chậm nhất vẫn phải trong cửa sổ giao")
        self.assertEqual(served["amount"], payout - deposit)
        # Cọc đã cộng lúc nhận -> ví chỉ tăng thêm `payout − deposit` (không cộng cọc hai lần).
        self.assertEqual(sim.money, deposit + payout - deposit)
        self.assertEqual(sim.money, sim.earned)
        self.assertEqual([c["status"] for c in sim.commitments], ["served"])
        self.assertEqual(sim.snapshot()["commitments"][0]["status"], "served")
        self.assertEqual([c for c in quan.customers if c.get("commitment_id")], [],
                         "khách hẹn không đi tiếp chu trình ăn/paid")

    def test_window_fits_slowest_dish(self):
        """MAJOR-1: `window_ticks` phải đủ cho món CHẬM NHẤT trong menu nấu tại chỗ."""
        slowest = max(MENU[dish]["cook_s"] for dish in MENU if MENU[dish]["recipe"])
        self.assertGreaterEqual(CFG["window_ticks"], round(slowest * TICK),
                                "cửa sổ giao phải phủ được `cook_s` của món chậm nhất")

    def test_precooked_dish_is_attached_to_commitment(self):
        """MAJOR-1: nấu TRƯỚC món của đơn -> khách hẹn tới nhận món đã nấu, không bắt nấu lại."""
        payout, deposit, _ = ledger("O3")
        sim = day_sim(["O3"])
        sim.step(HIT)
        quan = sim.child
        dish_id = next(c for c in CFG["catalog"] if c["id"] == "O3")["dish"]
        # Nấu trước NGAY đầu ca, khi khách hẹn chưa tới.
        stove = next(s for s in quan.stoves if s["state"] == "idle")
        quan.pos = list(stove["pos"])
        started = quan.cook_choice(stove["id"], dish_id)
        self.assertEqual(started[1]["order_id"], None, "nấu trước chưa gắn khách")
        self.assertEqual(started[1]["commitment_id"], "O3", "món nấu trước phải mang mã đơn")
        run(quan, MENU[dish_id]["cook_s"] * 60 + 2)  # chín trước khi khách hẹn tới
        evs = run(quan, CFG["slots"]["early"][0])
        arrived = by_name(evs, "customer_arrived")
        self.assertEqual([(d["commitment_id"], d["prepared"]) for d in arrived], [("O3", True)])
        customer = next(c for c in quan.customers if c.get("commitment_id") == "O3")
        self.assertEqual(customer["order_status"], "assigned")
        self.assertEqual(customer["reserved"], [], "món đã nấu rồi thì không giữ nguyên liệu lần hai")
        # Bưng món đã nấu rồi giao: không nấu lại.
        quan.pos = list(stove["pos"])
        picked = quan.step(HIT)
        self.assertEqual(picked[0][0], "dish_picked")
        table = next(t for t in quan.tables if t["id"] == customer["table_id"])
        quan.pos = list(table["pos"])
        served = quan.step(HIT)
        self.assertEqual([name for name, _ in served], ["served", "commitment_served"])
        self.assertFalse(served[1][1]["late"])
        self.assertEqual(served[1][1]["amount"], payout - deposit)
        self.assertEqual(sim.money, deposit + payout - deposit)

    def test_precooked_dish_is_released_when_commitment_misses(self):
        """Món nấu trước cho đơn trượt/nhả không bị treo: bỏ `commitment_id` để bán được cho khách lẻ."""
        card = accepted_card("O3")
        dish_id = card["dish"]
        recipe = MENU[dish_id]["recipe"]
        kinds = [kind for kind, n in sorted(recipe.items()) for _ in range(n)]
        stock = [{"id": f"I{index}", "kind": kind, "fresh": 100} for index, kind in enumerate(kinds, 1)]
        sim = QuanSim(TUNING, {"stock": stock, "time_left_ticks": 8000, "random_customers": False},
                      Streams(1), IdAllocator(), commitments=[card],
                      wallet_money=card["deposit"], wallet_earned=card["deposit"])
        stove = next(s for s in sim.stoves if s["state"] == "idle")
        sim.pos = list(stove["pos"])
        sim.cook_choice(stove["id"], dish_id)  # nấu trước
        self.assertEqual(stove["dish"]["commitment_id"], "O3")
        sim.release_commitment("O3")  # nhả đơn -> món thành món thường
        self.assertNotIn("commitment_id", stove["dish"])

    def test_commitment_ingredients_are_protected_from_walkins(self):
        """MAJOR-2: giỏ đúng mức tối thiểu cho đơn -> khách lẻ tới trước slot KHÔNG lấy mất."""
        card = accepted_card("O3")
        recipe = MENU[card["dish"]]["recipe"]
        stock = [{"id": f"I{index}", "kind": kind, "fresh": 100}
                 for kind, count in sorted(recipe.items()) for index in range(1, count + 1)]
        sim = QuanSim(TUNING, {"stock": stock, "time_left_ticks": 8000}, Streams(1), IdAllocator(),
                      commitments=[card], wallet_money=card["deposit"], wallet_earned=card["deposit"])
        self.assertEqual(sim.commitment_reserves, {"O3": [item["id"] for item in stock]})
        self.assertEqual(sim._available(), {}, "nguyên liệu của đơn không còn cho khách lẻ")
        evs = run(sim, CFG["slots"]["early"][0])
        self.assertEqual(by_name(evs, "commitment_missed"), [], "khách lẻ không được làm đơn trượt")
        customer = next(c for c in sim.customers if c.get("commitment_id") == "O3")
        self.assertEqual(sorted(customer["reserved"]), sorted(item["id"] for item in stock))
        self.assertEqual(customer["order_status"], "reserved")

    def test_serve_after_window_pays_late_ratio(self):
        payout, deposit, _ = ledger("O3")
        sim = day_sim(["O3"])
        sim.step(HIT)
        quan = sim.child
        run(quan, CFG["slots"]["early"][0])
        customer = next(c for c in quan.customers if c.get("commitment_id") == "O3")
        customer["commitment_arrival"] = quan.phase_tick - CFG["window_ticks"] - 1  # cửa sổ đã đóng
        evs = cook_and_serve(quan, customer)
        served = next(data for name, data in evs if name == "commitment_served")
        self.assertTrue(served["late"])
        self.assertEqual(served["amount"], math.floor(payout * CFG["late_ratio"]) - deposit)
        self.assertEqual(sim.money, deposit + served["amount"])

    def test_miss_by_patience_applies_penalty_once(self):
        _, deposit, penalty = ledger("O3")
        sim = day_sim(["O3"])
        sim.step(HIT)
        quan = sim.child
        rep0 = quan.reputation
        run(quan, CFG["slots"]["early"][0])
        evs = run(quan, round(CFG["commitment_patience_s"] * TICK) + 2)
        missed = by_name(evs, "commitment_missed")
        self.assertEqual([(d["id"], d["reason"]) for d in missed], [("O3", "patience")])
        self.assertEqual(missed[0]["penalty"], penalty)
        # Ví chỉ có cọc -> phạt KẸP về 0, `penalty_applied` = phần thực sự trừ (review bước 5, MINOR-1).
        self.assertEqual(missed[0]["penalty_applied"], deposit)
        self.assertEqual((sim.money, sim.earned), (0, 0))
        self.assertAlmostEqual(quan.reputation, rep0 + CFG["miss_reputation_delta"], places=6)
        self.assertEqual([c["status"] for c in sim.commitments], ["missed"])

    def test_commitment_without_ingredients_misses(self):
        """US5.4/Test #9: không đủ nguyên liệu để giữ chỗ -> khách hẹn không tới, đơn trượt."""
        _, deposit, penalty = ledger("O3")
        sim = day_sim(["O3"], hold=())
        sim.step(HIT)
        quan = sim.child
        evs = run(quan, CFG["slots"]["early"][0])
        self.assertEqual([(d["id"], d["reason"]) for d in by_name(evs, "commitment_missed")],
                         [("O3", "no_ingredients")])
        self.assertEqual(sim.money, max(0, deposit - penalty))
        self.assertEqual([c for c in quan.customers if c.get("commitment_id")], [])

    def test_closing_misses_unserved_commitment(self):
        _, deposit, penalty = ledger("O3")
        sim = day_sim(["O3"], ticks=1)  # ca tối 1 tick: đơn không kịp giao
        sim.step(HIT)  # cập bến -> ca tối mở
        evs = [(name, data) for name, data, *_ in sim.step(IDLE)]  # tick duy nhất của ca tối
        self.assertEqual([d["id"] for d in by_name(evs, "commitment_missed")], ["O3"])
        self.assertEqual(sim.money, max(0, deposit - penalty))

    def test_release_breaks_commitment_and_returns_ingredients(self):
        _, deposit, penalty = ledger("O3")
        sim = day_sim(["O3"])
        sim.step(HIT)
        quan = sim.child
        run(quan, CFG["slots"]["early"][0])
        rep = quan.reputation
        evs = quan.release_commitment("O3")
        self.assertEqual([name for name, _ in evs], ["customer_left", "commitment_broken"])
        self.assertEqual(evs[0][1]["reason"], "released")
        self.assertEqual(sim.money, max(0, deposit - penalty))  # ví kẹp 0 (MINOR-1)
        self.assertAlmostEqual(quan.reputation, rep + CFG["break_reputation_delta"], places=6)
        self.assertEqual([c["status"] for c in sim.commitments], ["broken"])
        self.assertEqual([c for c in quan.customers if c.get("commitment_id")], [])
        self.assertEqual(sum(quan._available().values()), len(quan.stock), "nguyên liệu về kho chung")
        self.assertEqual(quan._available().get("ca_loc", 0), 3)
        with self.assertRaises(BadInput):
            quan.release_commitment("O3")  # nhả lần hai không đổi trạng thái
        self.assertEqual([c["status"] for c in sim.commitments], ["broken"])

    def test_release_after_closing_is_bad_input(self):
        sim = day_sim(["O3"], ticks=1)
        sim.step(HIT)
        quan = sim.child
        quan.time_left_ticks = 0
        with self.assertRaises(BadInput):
            quan.release_commitment("O3")


class FreshAndQualityTests(unittest.TestCase):
    """Test #10: `fresh_min` chỉ tier 3; `fresh_avg_u` đơn vị nguyên; `quality_tiers` vào giá."""

    def _commitment_sim(self, card_id):
        card = accepted_card(card_id)
        stock = {"ca_linh": 3, "ca_keo": 2, "keo_neo": 2, "bong_dien_dien": 2, "ca_loc": 3,
                 "bong_sung": 2}
        # Ví Ngày đã có cọc lúc nhận đơn (như `DaySim.accept_commitment`) -> phạt kẹp theo TỔNG ví.
        sim = QuanSim(TUNING, {"stock": stock, "random_customers": False, "time_left_ticks": 8000},
                      Streams(1), IdAllocator(), commitments=[card],
                      wallet_money=card["deposit"], wallet_earned=card["deposit"])
        run(sim, CFG["slots"]["early"][0])
        customer = next(c for c in sim.customers if c.get("commitment_id") == card_id)
        return card, sim, customer

    def _make_stale(self, sim, customer, fresh_points):
        for iid in customer["reserved"]:
            sim._units[iid] = int(fresh_points * sim.FRESH_SCALE)
            next(item for item in sim.stock if item["id"] == iid)["fresh"] = fresh_points

    def test_fresh_avg_u_is_integer_units(self):
        card, sim, customer = self._commitment_sim("O3")
        reserved = list(customer["reserved"])
        stove = next(s for s in sim.stoves if s["state"] == "idle")
        sim.pos = list(stove["pos"])
        event = sim.cook_choice(stove["id"], customer["dish_id"])
        dish = event[1]
        used = [sim._units[iid] for iid in reserved]
        self.assertIs(type(dish["fresh_avg_u"]), int, "trung bình phải là đơn vị NGUYÊN `u`")
        self.assertEqual(dish["fresh_avg_u"], sum(used) // len(used))

    def test_tier3_rejects_stale_dish(self):
        card, sim, customer = self._commitment_sim("O8")
        self.assertEqual(card["tier"], 3)
        fresh_min = CFG["tiers"][2]["fresh_min"]
        self.assertGreater(fresh_min, 0)
        self._make_stale(sim, customer, fresh_min - 5)
        evs = cook_and_serve(sim, customer)
        rejected = by_name(evs, "commitment_rejected")
        self.assertEqual([d["id"] for d in rejected], ["O8"])
        self.assertEqual(rejected[0]["penalty"], math.floor(card["penalty"] * CFG["stale_penalty_ratio"]))
        self.assertEqual(wallet(sim), (0, 0))  # ví kẹp 0 (review bước 5, MINOR-1)
        self.assertEqual(rejected[0]["penalty_applied"], card["deposit"])
        self.assertAlmostEqual(sim.reputation, 3.0 + CFG["stale_reputation_delta"], places=6)
        self.assertEqual(card["status"], "rejected")

    def test_tier1_does_not_check_freshness(self):
        """US5.8: chỉ tier 3 có `fresh_min` > 0 — tier 1 giao món cùng độ tươi vẫn được nhận."""
        self.assertEqual(CFG["tiers"][0]["fresh_min"], 0)
        card, sim, customer = self._commitment_sim("O3")
        self._make_stale(sim, customer, CFG["tiers"][2]["fresh_min"] - 5)
        evs = cook_and_serve(sim, customer)
        self.assertEqual(by_name(evs, "commitment_rejected"), [])
        self.assertEqual([d["id"] for d in by_name(evs, "commitment_served")], ["O3"])

    def test_quality_tier_scales_served_price(self):
        """US5.9: giá món phục vụ nhân hệ số `quality_tiers` theo `fresh_avg_u`."""
        fresh = 80  # 80 điểm = 19200 đơn vị nguyên
        entry = next(e for e in TUNING["customer_types"] if e["dish_pool"] == "fast")
        sim = QuanSim(TUNING, {"stock": [{"id": "I1", "kind": "bong_sung", "fresh": fresh},
                                         {"id": "I2", "kind": "bong_sung", "fresh": fresh}],
                               "random_customers": False, "time_left_ticks": 8000},
                      Streams(1), IdAllocator())
        customer = {"id": "C9", "table_id": "T1", "dish_id": "goi_bong_sung", "order_tick": 0,
                    "state": "waiting", "order_status": "reserved",
                    "patience_ticks_left": round(entry["patience_s"] * TICK), "eat_ticks_left": 0,
                    "reserved": ["I1", "I2"], "customer_type": entry["id"]}
        sim.customers.append(customer)
        sim.ids.reserve("C9")
        cook_and_serve(sim, customer)
        mult = next(m for threshold, m in TUNING["quality_tiers"] if fresh * sim.FRESH_SCALE >= threshold * sim.FRESH_SCALE)
        self.assertEqual(customer["base_price"], math.floor(MENU["goi_bong_sung"]["price"] * mult))


class CloseAndGateTests(unittest.TestCase):
    """Test #14 (`can_close_early`) và Test #13 phần `customer_type`/`queue` chỉ có ở v3."""

    def test_can_close_early_false_while_commitment_open(self):
        sim = day_sim(["O3"], hold=())
        sim.step(HIT)
        quan = sim.child
        quan.phase_tick = quan.t["first_customer_tick"] + 1
        self.assertFalse(quan.can_close_early(), "còn đơn đã nhận chưa giao thì chưa đóng ca được")
        self.assertFalse(sim.snapshot()["can_close_early"])
        sim.commitments[0]["status"] = "served"
        self.assertTrue(quan.can_close_early(), "hết đơn, kho rỗng, không khách -> đóng sớm được")

    def test_snapshot_gate_v3_only(self):
        v2 = apply_vision(load_contract()["tuning"], load_features(VERSION))
        plain = QuanSim(v2, {"stock": dict(FULL_STOCK)}, Streams(1), IdAllocator())
        gated = QuanSim(TUNING, {"stock": dict(FULL_STOCK)}, Streams(1), IdAllocator())
        for sim in (plain, gated):
            run(sim, sim.t["first_customer_tick"])
        self.assertNotIn("queue", plain.snapshot())
        self.assertIn("queue", gated.snapshot())
        self.assertNotIn("customer_type", plain.snapshot()["customers"][0])
        self.assertIn("customer_type", gated.snapshot()["customers"][0])

    def test_night_scarcity_crowd_exceeds_capacity(self):
        """Test #8: cầu lớn hơn công suất -> có hàng chờ và ít nhất một khách bị bỏ."""
        sim = QuanSim(TUNING, {"stock": dict(FULL_STOCK)}, Streams(1), IdAllocator())
        evs = run(sim, round(Q["duration_s"] * TICK))
        self.assertTrue(by_name(evs, "customer_arrived"))
        left = by_name(evs, "customer_left")
        self.assertTrue(left, "không phục vụ ai -> khách phải bỏ đi")
        self.assertLessEqual({d["reason"] for d in left}, {"patience", "closing", "queue_full"})
        self.assertEqual(sim.snapshot()["queue"], [], "hết ca thì hàng chờ phải được giải phóng")


class FallbackDishTests(unittest.TestCase):
    """BLOCKER-1 (review bước 5): nấu món dự phòng `chao_trang` (công thức RỖNG) dưới v3 không nổ."""

    def test_cook_fallback_dish_does_not_crash(self):
        """`POST /cook` -> `cook_choice('chao_trang')` với giỏ rỗng: `fresh_avg_u` là `None`, không chia 0.

        Đường thật: mất giỏ dưới nước -> ca tối chỉ còn món dự phòng. v2 không có nhánh này nên không
        nổ; đây là hồi quy của bước 5.
        """
        fallback = TUNING["quan"]["fallback_dish"]
        self.assertEqual(MENU[fallback]["recipe"], {}, "ca này chỉ có nghĩa khi món dự phòng rỗng công thức")
        sim = QuanSim(TUNING, {"stock": [], "time_left_ticks": 8000}, Streams(1), IdAllocator())
        customer = {"id": "C9", "table_id": "T1", "dish_id": fallback, "order_tick": 0,
                    "state": "waiting", "order_status": "reserved", "patience_ticks_left": 900,
                    "eat_ticks_left": 0, "reserved": [], "customer_type": None}
        sim.customers.append(customer)
        sim.ids.reserve("C9")
        stove = next(s for s in sim.stoves if s["state"] == "idle")
        sim.pos = list(stove["pos"])
        event = sim.cook_choice(stove["id"], fallback)  # trước khi vá: ZeroDivisionError
        self.assertEqual(event[0], "cook_started")
        self.assertIsNone(event[1]["fresh_avg_u"], "món không có nguyên liệu thì không có độ tươi trung bình")
        # Giao món dự phòng cũng không nổ (`fresh_avg_u` None -> bỏ kiểm `fresh_min`, giá gốc).
        run(sim, MENU[fallback]["cook_s"] * 60 + 2)
        sim.pos = list(stove["pos"])
        sim.step(HIT)
        sim.pos = list(next(t for t in sim.tables if t["id"] == "T1")["pos"])
        self.assertIn("served", [name for name, _ in sim.step(HIT)])


class WalletClampTests(unittest.TestCase):
    """MINOR-1 (review bước 5): ví không âm — phạt kẹp về 0, event ghi `penalty_applied` thực tế."""

    def test_penalty_clamped_to_empty_wallet(self):
        card = accepted_card("O3")
        sim = QuanSim(TUNING, {"stock": [], "time_left_ticks": 8000}, Streams(1), IdAllocator(),
                      commitments=[card])  # ví Ngày = 0 (không có cọc) -> không còn gì để phạt
        evs = run(sim, CFG["slots"]["early"][0])
        missed = by_name(evs, "commitment_missed")
        self.assertEqual([d["id"] for d in missed], ["O3"])
        self.assertEqual(missed[0]["penalty"], card["penalty"], "phạt danh nghĩa vẫn ghi đủ")
        self.assertEqual(missed[0]["penalty_applied"], 0, "ví rỗng -> không trừ được đồng nào")
        self.assertEqual(wallet(sim), (0, 0), "ví không âm")

    def test_penalty_partially_applied_with_small_wallet(self):
        card = accepted_card("O3")
        sim = QuanSim(TUNING, {"stock": [], "time_left_ticks": 8000}, Streams(1), IdAllocator(),
                      commitments=[card], wallet_money=5, wallet_earned=5)
        evs = run(sim, CFG["slots"]["early"][0])
        missed = by_name(evs, "commitment_missed")
        self.assertEqual(missed[0]["penalty_applied"], 5)
        self.assertEqual(wallet(sim), (0, 0))


if __name__ == "__main__":
    unittest.main()
