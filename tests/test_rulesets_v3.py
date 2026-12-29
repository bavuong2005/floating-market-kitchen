"""Ruleset v3 (spec 005, US1.1/US1.2/US1.7): `apply_v3` riêng, `apply_vision` giữ nguyên cho v2.

Bằng chứng BYTE cho "v2 không đổi" là `tests/test_golden_baseline.py`; ở đây ghim hình dạng tuning
mà refactor `_apply_vision_checked` phải giữ, cùng các khối dữ liệu v3 mà `apply_v3` gắn vào.
"""

import copy
import unittest

from chonoi.contract import load_contract
from chonoi.errors import BadInput
from chonoi.rulesets import VERSION, VERSION_V3, apply_v3, apply_vision, is_v3, load_features


class RulesetV3Tests(unittest.TestCase):
    def setUp(self):
        self.contract = load_contract()
        self.tuning = self.contract["tuning"]
        self.v2_features = load_features(VERSION)
        self.v3_features = load_features(VERSION_V3)

    def test_apply_vision_keeps_v2_shape(self):
        """`apply_vision` vẫn là đường của v2: không thêm `ruleset_version`, giữ đúng các khóa cũ."""
        original = copy.deepcopy(self.tuning)
        result = apply_vision(self.tuning, self.v2_features)
        self.assertEqual(self.tuning, original)  # không sửa đầu vào
        self.assertNotIn("ruleset_version", result)
        self.assertFalse(is_v3(result))
        self.assertEqual(result["vision"]["counter"], self.v2_features["counter"])
        self.assertEqual(result["gather"]["vision_fish"], self.v2_features["vision"]["fish"])
        self.assertEqual(set(result["gather"]["fish_yield"].values()), {self.v2_features["fish_per_catch"]})
        for uid, catalog in self.v2_features["vision"]["upgrades"].items():
            self.assertEqual(result["shop"]["upgrades"][uid], catalog)
        self.assertEqual(apply_vision(self.tuning, self.v2_features), result)

    def test_apply_v3_rejects_v2_features(self):
        with self.assertRaises(BadInput):
            apply_v3(self.tuning, self.v2_features)

    def test_apply_v3_keeps_vision_and_marks_version(self):
        """US1.7: v3 PHẢI giữ khóa `vision` để runner bật kho cá thể + độ tươi."""
        result = apply_v3(self.tuning, self.v3_features)
        self.assertIn("vision", result)
        self.assertEqual(result["vision"]["fish"], self.v3_features["vision"]["fish"])
        self.assertIn("vision_fish", result["gather"])
        self.assertEqual(result["ruleset_version"], VERSION_V3)
        self.assertTrue(is_v3(result))
        self.assertNotIn("ruleset_version", self.tuning)  # không rò vào tuning gốc

    def test_apply_v3_applies_overrides_and_shop_extra(self):
        result = apply_v3(self.tuning, self.v3_features)
        for mode, block in self.v3_features["tuning_overrides"].items():
            for key, value in block.items():
                self.assertEqual(result[mode][key], value, f"{mode}.{key}")
        for uid, catalog in self.v3_features["shop_extra"].items():
            self.assertEqual(result["shop"]["upgrades"][uid], catalog)

    def test_apply_v3_type_checks_new_blocks(self):
        for key in ("commitments", "fish_behavior", "strike", "market", "rep_rules",
                    "tuning_overrides", "shop_extra"):
            broken = copy.deepcopy(self.v3_features)
            broken[key] = []
            with self.subTest(block=key), self.assertRaises(BadInput):
                apply_v3(self.tuning, broken)
        for key in ("customer_types", "quality_tiers"):
            broken = copy.deepcopy(self.v3_features)
            broken[key] = {}
            with self.subTest(block=key), self.assertRaises(BadInput):
                apply_v3(self.tuning, broken)

    def test_apply_v3_rejects_bad_tuning_overrides(self):
        """Typo khóa mode hoặc khối con không phải object phải ra BadInput, không phải KeyError/ValueError."""
        broken = copy.deepcopy(self.v3_features)
        broken["tuning_overrides"]["gathr"] = {"oxygen_refill_per_tick": 3}
        with self.assertRaises(BadInput):
            apply_v3(self.tuning, broken)
        broken = copy.deepcopy(self.v3_features)
        broken["tuning_overrides"]["gather"] = "x"
        with self.assertRaises(BadInput):
            apply_v3(self.tuning, broken)

    def test_apply_v3_rejects_bad_shop_extra(self):
        broken = copy.deepcopy(self.v3_features)
        broken["shop_extra"]["contract_book"] = "x"
        with self.assertRaises(BadInput):
            apply_v3(self.tuning, broken)
        broken = copy.deepcopy(self.v3_features)
        broken["shop_extra"]["basket"] = [{"level": 1, "price": 1}]  # trùng id trong vision.upgrades
        with self.assertRaises(BadInput):
            apply_v3(self.tuning, broken)

    def test_apply_v3_rejects_bad_catalog_portions(self):
        """MINOR-2: `portions` là dependency của bước 4 -> phải là số nguyên dương, lỗi ra `BadInput` lúc nạp.

        `0`/âm làm giữ chỗ sai (bán khống hàng đã hứa), số thực làm bán nửa con, thiếu khóa thì `KeyError`
        giữa ca. Đúng lời hứa "exit 2 = đầu vào sai kiểm trước khi ghi đầu ra" của `headless.py`.
        """
        for bad in (0, -2, 2.5, "2", True, None):
            broken = copy.deepcopy(self.v3_features)
            broken["commitments"]["catalog"][0]["portions"] = bad
            with self.subTest(portions=bad), self.assertRaises(BadInput):
                apply_v3(self.tuning, broken)
        broken = copy.deepcopy(self.v3_features)
        broken["commitments"]["catalog"][0].pop("portions")
        with self.assertRaises(BadInput):
            apply_v3(self.tuning, broken)
        # Đối chứng: dữ liệu thật vẫn nạp được.
        self.assertTrue(apply_v3(self.tuning, self.v3_features)["commitments"]["catalog"])

    def test_apply_v3_rejects_missing_vision(self):
        """US1.7: thiếu `vision` làm runner tắt kho cá thể + độ tươi âm thầm -> phải chặn."""
        broken = copy.deepcopy(self.v3_features)
        broken.pop("vision")
        with self.assertRaises(BadInput):
            apply_v3(self.tuning, broken)

    def test_load_features_unknown_version_is_bad_input(self):
        with self.assertRaises(BadInput):
            load_features("cho-noi-v9")


if __name__ == "__main__":
    unittest.main()
