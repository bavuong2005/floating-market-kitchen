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


if __name__ == "__main__":
    unittest.main()
