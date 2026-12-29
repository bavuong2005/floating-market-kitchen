"""Gate snapshot (spec 005, US1.4): trường mới CHỈ chèn khi `ruleset_version == cho-noi-v3`.

Bước 2 mở `board` + `commitments` cho mode day (sổ đơn); bước 4 mở `market` cho mode day (chợ tan —
chợ thuộc vòng Ngày nên `--mode gather` không có). Test kiểm CƠ CHẾ: v2 không bao giờ thấy trường mới,
v3 chỉ thấy đúng trường đã mở, và stub `_snapshot_v3` trên instance chứng minh gate thật sự chạy. Gate
nằm trong từng `sim.snapshot()` nên `runner.py` không phải sửa dòng nào.
"""

import unittest

from chonoi.contract import load_contract
from chonoi.rulesets import VERSION, VERSION_V3, apply_v3, apply_vision, load_features
from chonoi.runner import Session

NEW_KEYS = ("board", "commitments", "market")


class SnapshotGateTests(unittest.TestCase):
    def setUp(self):
        self.contract = load_contract()
        self.v2 = apply_vision(self.contract["tuning"], load_features(VERSION))
        self.v3 = apply_v3(self.contract["tuning"], load_features(VERSION_V3))

    def _gate(self, mode, scenario=None, v3_keys=()):
        """v2 không có trường mới; v3 chỉ có đúng trường đã mở ở bước hiện tại; stub chứng minh gate."""
        scenario = scenario or {}
        plain = Session(mode, self.v2, scenario, 1)
        gated = Session(mode, self.v3, scenario, 1)
        for key in NEW_KEYS:
            self.assertNotIn(key, plain.snapshot(), f"{mode}: v2 lộ {key}")
            if key in v3_keys:
                self.assertIn(key, gated.snapshot(), f"{mode}: v3 thiếu {key}")
            else:
                self.assertNotIn(key, gated.snapshot(), f"{mode}: v3 chưa có {key}")
        plain.sim._snapshot_v3 = lambda: {"board": ["stub"]}
        gated.sim._snapshot_v3 = lambda: {"board": ["stub"]}
        self.assertNotIn("board", plain.snapshot(), f"{mode}: gate hở cho v2")
        self.assertEqual(gated.snapshot()["board"], ["stub"], f"{mode}: hook v3 không được gọi")

    def test_gather_gate(self):
        # `--mode gather` không có sổ đơn nên không có chợ: `market` chỉ mở ở mode day (bước 4).
        self._gate("gather")

    def test_quan_gate(self):
        self._gate("quan", {"stock": {"ca_loc": 2, "bong_sung": 2, "bong_dien_dien": 2}})

    def test_day_gate(self):
        self._gate("day", v3_keys=("board", "commitments", "market"))  # bước 2: sổ đơn; bước 4: chợ

    def test_quan_customer_has_no_customer_type_in_v2(self):
        """US1.4: `customer_type` là trường lồng trong `customers[]` — phải vắng ở v2/contract."""
        for tuning in (self.contract["tuning"], self.v2):
            quan = Session("quan", tuning, {"stock": {"ca_loc": 2, "bong_sung": 2}}, 1).sim
            quan.phase_tick = quan.t["first_customer_tick"]
            quan._spawn_customer([])
            customers = quan.snapshot()["customers"]
            self.assertTrue(customers, "ca tối cần ít nhất một khách để kiểm trường lồng")
            for customer in customers:
                self.assertNotIn("customer_type", customer)

    def test_marker_travels_to_child_sims_of_day(self):
        """Marker `tuning["ruleset_version"]` tự lan xuống sim con vì tuning được chép bằng `dict(...)`."""
        day = Session("day", self.v3, {}, 1).sim
        self.assertEqual(day.ruleset_version, VERSION_V3)
        self.assertEqual(day.child.ruleset_version, VERSION_V3)
        plain = Session("day", self.v2, {}, 1).sim
        self.assertIsNone(plain.ruleset_version)
        self.assertIsNone(plain.child.ruleset_version)


if __name__ == "__main__":
    unittest.main()
