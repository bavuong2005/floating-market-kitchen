"""Cá chạy và rình — bước 3 (spec 005, US3; `docs/design/plan-step3.md`).

Phủ Test #5 (`calm` bắt được tươi 100; `warning`/`flee` -> `strike_miss`), Test #6 (đứng yên làm cá
nguôi), xua cá theo `noise_radius`, `flee` KHÔNG nguôi dù đứng yên, cá trúng đòn chạy `flee_ticks`
của loài còn cá bị xua chạy `noise_flee_ticks` (US3.6), Ngày 1 kiên nhẫn hơn (US3.8), `swim` không đổi
hướng cá `dash`/`flee` (US3.9), và v2 giữ nguyên chuỗi `dash` cũ.
"""

import unittest

from chonoi.contract import load_contract
from chonoi.ids import IdAllocator
from chonoi.inputs import BUTTONS_V11, STRINGS_V11, InputPlayer
from chonoi.rng import Streams
from chonoi.rulesets import VERSION, VERSION_V3, apply_v3, apply_vision, load_features
from chonoi.sim.fish import alert_fish_v3, day1_behaviors, swim
from chonoi.sim.gather import GatherSim


def v3_tuning():
    return apply_v3(load_contract()["tuning"], load_features(VERSION_V3))


def v2_tuning():
    return apply_vision(load_contract()["tuning"], load_features(VERSION))


def make_sim(tuning, fish, player_pos=(12.0, 9.0), frames=(), day=1):
    """GatherSim với cá fixture; `contract_version="1.2"` để giỏ dùng cá thể + độ tươi."""
    scenario = {
        "player": {"pos": list(player_pos)},
        "hold": [],
        "nodes": [],
        "fish": fish,
        "monsters": [],
    }
    sim = GatherSim(tuning, scenario, Streams(1), IdAllocator(), day=day, contract_version="1.2")
    return sim, InputPlayer(list(frames), BUTTONS_V11, STRINGS_V11)


def names(events):
    return [name for name, _ in events]


def fish_by_id(sim, fid):
    return next(f for f in sim.fish if f["id"] == fid)


class FishBehaviorUnitTests(unittest.TestCase):
    """Chuỗi trạng thái thuần: gọi thẳng `alert_fish_v3`, không để `swim` làm nhiễu."""

    def setUp(self):
        self.behaviors = load_features(VERSION_V3)["fish_behavior"]
        self.cfg = self.behaviors["ca_loc"]
        self.speed = 1.5

    def _fish(self, state="calm", ticks=0, pos=(5.0, 5.0)):
        return {"id": "F1", "kind": "ca_loc", "pos": list(pos), "heading_deg": 0.0,
                "behavior": state, "behavior_ticks": ticks}

    def _alert(self, fish, moving):
        alert_fish_v3(fish, [4.0, 5.0], moving, self.behaviors, self.speed)

    def test_standing_still_near_fish_keeps_it_calm(self):
        """US3.2: chỉ ĐANG DI CHUYỂN mới làm cá cảnh giác."""
        fish = [self._fish()]
        for _ in range(5):
            self._alert(fish, False)
        self.assertEqual(fish[0]["behavior"], "calm")

    def test_moving_into_notice_radius_warns(self):
        fish = [self._fish()]
        self._alert(fish, True)
        self.assertEqual(fish[0]["behavior"], "warning")
        self.assertEqual(fish[0]["behavior_ticks"], self.cfg["warning_ticks"])
        self.assertEqual(fish[0]["vision_speed"], self.speed)

    def test_warning_clock_freezes_while_standing_still(self):
        """US3.3: đứng yên làm `warning_ticks` ĐỨNG LẠI, `still_ticks` cộng dồn riêng."""
        fish = [self._fish("warning", self.cfg["warning_ticks"])]
        for _ in range(10):
            self._alert(fish, False)
        self.assertEqual(fish[0]["behavior"], "warning")
        self.assertEqual(fish[0]["behavior_ticks"], self.cfg["warning_ticks"])
        self.assertEqual(fish[0]["still_ticks"], 10)
        # Đi lại: đồng hồ chạy tiếp từ chỗ cũ, `still_ticks` về 0.
        self._alert(fish, True)
        self.assertEqual(fish[0]["still_ticks"], 0)
        self.assertEqual(fish[0]["behavior_ticks"], self.cfg["warning_ticks"] - 1)

    def test_warning_flees_after_warning_ticks_heading_away(self):
        fish = [self._fish("warning", self.cfg["warning_ticks"])]
        for _ in range(self.cfg["warning_ticks"] - 1):
            self._alert(fish, True)
        self.assertEqual(fish[0]["behavior"], "warning")
        self._alert(fish, True)
        self.assertEqual(fish[0]["behavior"], "flee")
        self.assertEqual(fish[0]["behavior_ticks"], self.cfg["flee_ticks"])
        self.assertEqual(fish[0]["heading_deg"], 0.0)  # cá ở (5,5), người chơi ở (4,5) -> hướng +x
        self.assertEqual(fish[0]["vision_speed"], self.speed * self.cfg["flee_speed_mult"])

    def test_standing_still_for_calm_ticks_calms_warning(self):
        fish = [self._fish("warning", self.cfg["warning_ticks"])]
        for _ in range(self.cfg["calm_ticks"] - 1):
            self._alert(fish, False)
        self.assertEqual(fish[0]["behavior"], "warning")
        self.assertEqual(fish[0]["still_ticks"], self.cfg["calm_ticks"] - 1)
        self._alert(fish, False)
        self.assertEqual(fish[0]["behavior"], "calm")
        self.assertEqual(fish[0]["behavior_ticks"], 0)
        self.assertEqual(fish[0]["still_ticks"], 0)
        self.assertEqual(fish[0]["vision_speed"], self.speed)

    def test_flee_never_calms_while_standing_still(self):
        """US3.4: `flee` không nguôi dù đứng yên; hết `flee_ticks` mới về `calm`."""
        fish = [self._fish("flee", self.cfg["flee_ticks"])]
        for _ in range(self.cfg["flee_ticks"] - 1):
            self._alert(fish, False)
        self.assertEqual(fish[0]["behavior"], "flee")
        self.assertEqual(fish[0]["still_ticks"], 0)
        self.assertEqual(fish[0]["vision_speed"], self.speed * self.cfg["flee_speed_mult"])
        self._alert(fish, False)
        self.assertEqual(fish[0]["behavior"], "calm")
        self.assertEqual(fish[0]["vision_speed"], self.speed)


class FishBehaviorGatherV3Tests(unittest.TestCase):
    """Đường thật trong `GatherSim` v3: `catch` -> `fish_caught` / `strike_miss` / `fish_fled`."""

    def setUp(self):
        self.tuning = v3_tuning()
        self.t = self.tuning["gather"]
        self.strike = self.t["strike"]

    def test_calm_catch_gives_fish_with_fresh_100(self):
        """Test #5a: bấm khi cá `calm` trong tầm -> `fish_caught`, cá thể tươi 100."""
        fish = [{"id": "F1", "kind": "ca_loc", "pos": [12.0, 10.0]}]
        sim, player = make_sim(self.tuning, fish, frames=[{"tick": 0, "catch": True}])
        events = sim.step(player.advance(0))
        self.assertEqual(names(events), ["fish_caught"])
        self.assertEqual(events[0][1]["fish_id"], "F1")
        self.assertEqual(sim.fish, [])
        hold = sim.snapshot()["hold"]
        self.assertEqual(len(hold), 1)
        self.assertEqual(hold[0]["kind"], "ca_loc")
        self.assertEqual(hold[0]["fresh"], 100)

    def test_warning_catch_strike_misses_and_fish_flees(self):
        """Test #5b: bấm khi cá `warning` -> `strike_miss` + `fish_fled`, KHÔNG bắt được."""
        fish = [{"id": "F1", "kind": "ca_loc", "pos": [12.0, 10.0]}]
        sim, player = make_sim(self.tuning, fish, frames=[
            {"tick": 0, "move": [0, 1]},
            {"tick": 1, "catch": True},
        ])
        self.assertEqual(sim.step(player.advance(0)), [])
        self.assertEqual(fish_by_id(sim, "F1")["behavior"], "warning")
        events = sim.step(player.advance(1))
        self.assertEqual(names(events), ["strike_miss", "fish_fled"])
        self.assertEqual(events[0][1]["reason"], "not_calm")
        self.assertEqual(events[0][1]["fish_id"], "F1")
        self.assertEqual(events[1][1]["fish_id"], "F1")
        self.assertEqual(sim.snapshot()["hold"], [])  # không mất hàng đã có
        self.assertEqual(fish_by_id(sim, "F1")["behavior"], "flee")

    def test_flee_catch_strike_misses(self):
        """Test #5c: bấm khi cá `flee` -> `strike_miss` (không thêm `fish_fled` cho cá đã chạy)."""
        fish = [{"id": "F1", "kind": "ca_loc", "pos": [12.0, 10.0]}]
        sim, player = make_sim(self.tuning, fish, frames=[
            {"tick": 0, "move": [0, 1]},
            {"tick": 1, "catch": True},
            {"tick": 2, "catch": False},  # nhả nút để tick 3 có cạnh lên mới
            {"tick": 3, "catch": True},
        ])
        sim.step(player.advance(0))
        sim.step(player.advance(1))
        sim.step(player.advance(2))
        events = sim.step(player.advance(3))
        self.assertEqual(names(events), ["strike_miss"])
        self.assertEqual(events[0][1]["reason"], "not_calm")
        self.assertEqual(fish_by_id(sim, "F1")["behavior"], "flee")

    def test_no_target_strike_miss_does_not_emit_catch_missed(self):
        """Test #5d + R3: không có cá -> `strike_miss`; v3 KHÔNG phát `catch_missed` cũ."""
        sim, player = make_sim(self.tuning, [], frames=[{"tick": 0, "catch": True}])
        events = sim.step(player.advance(0))
        self.assertEqual(names(events), ["strike_miss"])
        self.assertEqual(events[0][1]["reason"], "no_target")
        self.assertNotIn("fish_id", events[0][1])

    def test_noise_radius_scares_nearby_fish_only(self):
        """US3.6: cá trúng + mọi cá trong `noise_radius` vào `flee`; cá ngoài tầm ồn không đổi."""
        fish = [
            {"id": "F1", "kind": "ca_loc", "pos": [12.0, 10.0]},
            {"id": "F2", "kind": "ca_linh", "pos": [13.0, 10.0]},
            {"id": "F3", "kind": "ca_keo", "pos": [20.0, 24.0]},
        ]
        sim, player = make_sim(self.tuning, fish, frames=[
            {"tick": 0, "move": [0, 1]},
            {"tick": 1, "catch": True},
        ])
        sim.step(player.advance(0))
        events = sim.step(player.advance(1))
        self.assertEqual(names(events), ["strike_miss", "fish_fled", "fish_fled"])
        self.assertEqual(sorted(e[1]["fish_id"] for e in events[1:]), ["F1", "F2"])
        self.assertEqual(fish_by_id(sim, "F1")["behavior"], "flee")
        self.assertEqual(fish_by_id(sim, "F2")["behavior"], "flee")
        self.assertNotEqual(fish_by_id(sim, "F3")["behavior"], "flee")

    def test_struck_fish_flees_with_species_flee_ticks(self):
        """US3.6: cá TRÚNG đòn chạy `flee_ticks` của LOÀI (ca_loc 90, ca_keo 75), không phải 45."""
        for kind, pos, player_pos, expected in (
            ("ca_loc", [12.0, 10.0], (12.0, 9.0), 90),
            ("ca_keo", [12.0, 24.0], (12.0, 23.0), 75),
        ):
            with self.subTest(kind=kind):
                self.assertNotEqual(expected, int(self.strike["noise_flee_ticks"]))
                self.assertEqual(self.t["fish_behavior"][kind]["flee_ticks"], expected)
                sim, player = make_sim(self.tuning, [{"id": "F1", "kind": kind, "pos": pos}],
                                       player_pos=player_pos, frames=[
                                           {"tick": 0, "move": [0, 1]},
                                           {"tick": 1, "catch": True},
                                       ])
                sim.step(player.advance(0))
                self.assertEqual(fish_by_id(sim, "F1")["behavior"], "warning")
                sim.step(player.advance(1))
                f = fish_by_id(sim, "F1")
                self.assertEqual(f["behavior"], "flee")
                # `alert_fish_v3` chạy SAU `_try_catch` trong cùng tick nên đồng hồ flee đã trừ 1.
                self.assertEqual(f["behavior_ticks"], expected - 1)

    def test_scared_neighbour_flees_with_noise_ticks(self):
        """US3.6: cá bị XUA (hàng xóm trong `noise_radius`) chạy `noise_flee_ticks` (45), không phải 90."""
        fish = [
            {"id": "F1", "kind": "ca_loc", "pos": [12.0, 10.0]},
            {"id": "F2", "kind": "ca_linh", "pos": [13.0, 10.0]},
        ]
        sim, player = make_sim(self.tuning, fish, frames=[
            {"tick": 0, "move": [0, 1]},
            {"tick": 1, "catch": True},
        ])
        sim.step(player.advance(0))
        events = sim.step(player.advance(1))
        self.assertEqual(names(events), ["strike_miss", "fish_fled", "fish_fled"])
        noise = int(self.strike["noise_flee_ticks"])
        self.assertEqual(fish_by_id(sim, "F1")["behavior_ticks"], 90 - 1)   # cá trúng: flee_ticks loài
        self.assertEqual(fish_by_id(sim, "F2")["behavior_ticks"], noise - 1)  # cá bị xua: noise_flee_ticks
        self.assertNotEqual(noise, self.t["fish_behavior"]["ca_linh"]["flee_ticks"])

    def test_stand_still_calms_warning_fish_in_sim(self):
        """Test #6: di chuyển vào `notice_radius` -> `warning`; đứng yên đủ `calm_ticks` -> `calm`."""
        fish = [{"id": "F1", "kind": "ca_loc", "pos": [12.0, 10.0]}]
        frames = [{"tick": 0, "move": [0, 1]}, {"tick": 1, "move": [0, 0]}]
        sim, player = make_sim(self.tuning, fish, frames=frames)
        cfg = sim.t["fish_behavior"]["ca_loc"]  # tham số HIỆU LỰC (Ngày 1 đã nhân `day1_patience_mult`)
        sim.step(player.advance(0))
        self.assertEqual(fish_by_id(sim, "F1")["behavior"], "warning")
        for tick in range(1, cfg["calm_ticks"]):
            sim.step(player.advance(tick))
        f = fish_by_id(sim, "F1")
        self.assertEqual(f["behavior"], "warning")
        self.assertEqual(f["behavior_ticks"], cfg["warning_ticks"])  # đồng hồ warning đứng lại
        self.assertEqual(f["still_ticks"], cfg["calm_ticks"] - 1)
        sim.step(player.advance(cfg["calm_ticks"]))
        f = fish_by_id(sim, "F1")
        self.assertEqual(f["behavior"], "calm")
        self.assertEqual(f["still_ticks"], 0)

    def test_standing_still_keeps_v3_fish_calm(self):
        """US3.2: v3 không dùng `alert_fish` cũ — đứng yên trong `notice_radius` vẫn `calm`."""
        fish = [{"id": "F1", "kind": "ca_loc", "pos": [12.0, 10.0]}]
        sim, player = make_sim(self.tuning, fish, frames=[])
        for tick in range(5):
            sim.step(player.advance(tick))
        self.assertEqual(fish_by_id(sim, "F1")["behavior"], "calm")


class FishBehaviorV2RegressionTests(unittest.TestCase):
    """v2 giữ nguyên nhánh `dash` cũ (plan bước 3, R1): `alert_fish` không đổi một dòng."""

    def test_v2_keeps_dash_chain(self):
        tuning = v2_tuning()
        cfg = tuning["gather"]["vision_fish"]
        fish = [{"id": "F1", "kind": "ca_loc", "pos": [12.0, 10.0]}]
        sim, player = make_sim(tuning, fish, frames=[])
        sim.step(player.advance(0))  # v2 cảnh báo cả khi đứng yên
        self.assertEqual(fish_by_id(sim, "F1")["behavior"], "warning")
        for tick in range(1, cfg["warning_ticks"]):
            sim.step(player.advance(tick))
        self.assertEqual(fish_by_id(sim, "F1")["behavior"], "warning")
        sim.step(player.advance(cfg["warning_ticks"]))
        f = fish_by_id(sim, "F1")
        self.assertEqual(f["behavior"], "dash")
        self.assertEqual(f["vision_speed"], cfg["dash_speed"])


class Day1PatienceTests(unittest.TestCase):
    """US3.8: Ngày 1 nhân `warning_ticks`/`calm_ticks` với `day1_patience_mult`; Ngày 2+ giữ gốc."""

    def test_day1_scales_warning_and_calm_and_leaves_tuning_untouched(self):
        tuning = v3_tuning()
        base = tuning["gather"]["fish_behavior"]
        mult = tuning["gather"]["strike"]["day1_patience_mult"]
        self.assertEqual(mult, 1.5)
        day1 = make_sim(tuning, [], day=1)[0].t["fish_behavior"]
        day2 = make_sim(tuning, [], day=2)[0].t["fish_behavior"]
        for kind in ("ca_linh", "ca_loc", "ca_keo"):
            with self.subTest(kind=kind):
                # Tick cắt phần thập phân: 45 × 1.5 = 67.5 -> 67.
                self.assertEqual(day1[kind]["warning_ticks"], int(base[kind]["warning_ticks"] * mult))
                self.assertEqual(day1[kind]["calm_ticks"], int(base[kind]["calm_ticks"] * mult))
                self.assertEqual(day2[kind]["warning_ticks"], base[kind]["warning_ticks"])
                self.assertEqual(day2[kind]["calm_ticks"], base[kind]["calm_ticks"])
                self.assertEqual(day1[kind]["flee_ticks"], base[kind]["flee_ticks"])  # flee không nhân
        self.assertEqual((day1["ca_loc"]["warning_ticks"], day1["ca_loc"]["calm_ticks"]), (60, 67))
        # Dữ liệu gốc trong `tuning` không bị sửa (bản Ngày 1 là dict mới).
        self.assertEqual((base["ca_loc"]["warning_ticks"], base["ca_loc"]["calm_ticks"]), (40, 45))

    def test_day1_sim_uses_the_longer_clock(self):
        """Đường thật: Ngày 1 cá cảnh giác 60 tick, đứng yên 67 tick mới nguôi."""
        tuning = v3_tuning()
        fish = [{"id": "F1", "kind": "ca_loc", "pos": [12.0, 10.0]}]
        frames = [{"tick": 0, "move": [0, 1]}, {"tick": 1, "move": [0, 0]}]
        sim, player = make_sim(tuning, fish, frames=frames, day=1)
        sim.step(player.advance(0))
        self.assertEqual(fish_by_id(sim, "F1")["behavior_ticks"], 60)
        for tick in range(1, 67):
            sim.step(player.advance(tick))
        f = fish_by_id(sim, "F1")
        self.assertEqual((f["behavior"], f["still_ticks"]), ("warning", 66))
        sim.step(player.advance(67))
        self.assertEqual(fish_by_id(sim, "F1")["behavior"], "calm")


class SwimTurnTests(unittest.TestCase):
    """US3.9: `swim` không đổi hướng ngẫu nhiên cá `dash`/`flee`; cá `calm` thì vẫn đổi."""

    def test_swim_does_not_turn_fleeing_fish(self):
        g = v3_tuning()["gather"]
        turn = int(g["fish_turn_ticks"])

        def one(behavior, speed):
            return [{"id": "F1", "kind": "ca_loc", "pos": [30.0, 15.0], "heading_deg": 0.0,
                     "age_ticks": turn, "behavior": behavior, "vision_speed": speed}]

        flee = one("flee", 2.4)
        swim(flee, g, Streams(1))
        self.assertEqual(flee[0]["heading_deg"], 0.0)                  # không đổi hướng
        self.assertAlmostEqual(flee[0]["pos"][0], 30.0 + 2.4 / 60.0)   # bơi đúng tốc độ flee
        calm = one("calm", 1.5)
        swim(calm, g, Streams(1))
        self.assertNotEqual(calm[0]["heading_deg"], 0.0)               # đối chứng: calm VẪN đổi hướng


if __name__ == "__main__":
    unittest.main()
