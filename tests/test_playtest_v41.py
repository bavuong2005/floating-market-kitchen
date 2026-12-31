"""Human-observation analysis must not turn missing data into acceptance."""
import csv
import tempfile
import unittest
from pathlib import Path

from tools.analyze_playtest_v41 import analyze


class HumanAcceptanceTests(unittest.TestCase):
    def summarize(self, records):
        columns = ("participant", "seed", "new_player", "day1_completed", "first_catch",
                   "first_delivery", "help_count", "voluntary_change", "change_reason")
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "observations.csv"
            with path.open("w", encoding="utf-8", newline="") as source:
                writer = csv.DictWriter(source, fieldnames=columns)
                writer.writeheader()
                writer.writerows(records)
            return analyze(path)

    def row(self, participant, seed=1, **changes):
        return dict(participant=participant, seed=seed, new_player=1, day1_completed=1,
                    first_catch=1, first_delivery=1, help_count=0, voluntary_change=0,
                    change_reason="", **changes)

    def test_empty_observations_are_unverified(self):
        result = self.summarize([])
        self.assertIsNone(result["A35"]["rate"])
        self.assertEqual(result["A35"]["status"], "unverified")
        self.assertEqual(result["A36"]["status"], "unverified")

    def test_assisted_or_incomplete_players_stay_in_denominator(self):
        rows = [self.row(str(i)) for i in range(10)]
        rows[0]["help_count"] = 1
        rows[1]["day1_completed"] = 0
        rows[2]["first_catch"] = 0
        result = self.summarize(rows)
        self.assertEqual(result["A35"]["participants"], 10)
        self.assertEqual(result["A35"]["rate"], .7)
        self.assertEqual(result["A35"]["status"], "below_target")

    def test_second_run_does_not_count_as_new_player(self):
        result = self.summarize([self.row("P1"), self.row("P1", 7)])
        self.assertEqual(result["A35"]["participants"], 1)
        self.assertEqual(result["A36"]["status"], "unverified")

    def test_eight_pairs_require_six_changes_with_reason(self):
        rows = []
        for i in range(8):
            rows.append(self.row(str(i)))
            second = self.row(str(i), 7)
            second.update(voluntary_change=int(i < 6), change_reason="Con nước đã đổi" if i < 6 else "")
            rows.append(second)
        result = self.summarize(rows)
        self.assertEqual(result["A36"]["paired_participants"], 8)
        self.assertEqual(result["A36"]["status"], "met_in_sample")
        rows[1]["change_reason"] = ""
        self.assertEqual(self.summarize(rows)["A36"]["status"], "below_target")

    def test_duplicate_observation_rejected(self):
        with self.assertRaisesRegex(ValueError, "unique"):
            self.summarize([self.row("P1"), self.row("P1")])
