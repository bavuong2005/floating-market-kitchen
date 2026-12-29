"""Checkpoint + ruleset (spec 005, US1.6): `ruleset_version` là lớp phòng thủ thứ hai bên cạnh `rules_hash`.

Giữ `SAVE_VERSION = 1`; kiểm ruleset phải CÓ ĐIỀU KIỆN (`is not None`) để hồ sơ v2 do code cũ ghi ra
(không có khóa này) vẫn đọc được — người chơi không mất chiến dịch đang dở.
"""

import tempfile
import unittest
from pathlib import Path

from chonoi.checkpoint import SAVE_VERSION, CheckpointStore, canonical, fingerprint, pack
from chonoi.contract import load_contract
from chonoi.rulesets import VERSION, VERSION_V3, apply_vision, load_features
from chonoi.runner import Session


class CheckpointRulesetTests(unittest.TestCase):
    def setUp(self):
        self.contract = load_contract()
        self.tuning = apply_vision(self.contract["tuning"], load_features(VERSION))

    def _payload(self):
        return {"session": Session("day", self.tuning, {}, 1)}

    def test_checkpoint_ruleset_mismatch(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = str(Path(tmp) / "campaign.json")
            CheckpointStore(path, "same-rules", VERSION_V3).write(self._payload(), "Ngày 1")
            with self.assertRaises(ValueError) as ctx:
                CheckpointStore(path, "same-rules", VERSION).read()
            self.assertIn("ruleset", str(ctx.exception))

    def test_checkpoint_same_ruleset_roundtrips(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = str(Path(tmp) / "campaign.json")
            CheckpointStore(path, "same-rules", VERSION).write(self._payload(), "Ngày 1")
            payload, label, from_backup = CheckpointStore(path, "same-rules", VERSION).read()
            self.assertEqual(label, "Ngày 1")
            self.assertFalse(from_backup)
            self.assertEqual(payload["session"].snapshot(), Session("day", self.tuning, {}, 1).snapshot())

    def test_legacy_checkpoint_without_ruleset_key_still_loads(self):
        """Hồ sơ do code CŨ ghi ra không có `ruleset_version` -> đọc được bằng store có ruleset."""
        with tempfile.TemporaryDirectory() as tmp:
            path = str(Path(tmp) / "campaign.json")
            CheckpointStore(path, "same-rules").write(self._payload(), "Ngày 1")  # ruleset_version=None
            payload, label, _ = CheckpointStore(path, "same-rules", VERSION).read()
            self.assertEqual(label, "Ngày 1")
            self.assertIn("session", payload)

    def test_checkpoint_body_without_ruleset_key_still_loads(self):
        """Hình dạng legacy THẬT: body không có khóa `ruleset_version` (write() hiện luôn ghi khóa null)."""
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "campaign.json"
            body = {"save_version": SAVE_VERSION, "rules_hash": "same-rules", "label": "Ngày 1",
                    "payload": pack(self._payload())}
            self.assertNotIn("ruleset_version", body)
            path.write_text(canonical({"body": body, "checksum": fingerprint(body)}), encoding="utf-8")
            payload, label, _ = CheckpointStore(path, "same-rules", VERSION).read()
            self.assertEqual(label, "Ngày 1")
            self.assertIn("session", payload)


if __name__ == "__main__":
    unittest.main()
