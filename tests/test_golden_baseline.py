"""Golden baseline f15bf94: contract và cho-noi-v2 phải giống hệt TỪNG BYTE (spec 005, US1.3/US1.5).

Fixture sinh bằng `tools/gen_golden.py` từ `git archive f15bf94` (xem `tests/fixtures/golden/manifest.json`).
Test tự gọi `subprocess.run` thay vì `helpers.run_headless` để xoá `CHONOI_CONTRACT` khỏi môi trường:
biến đó đổi contract, và golden chỉ có nghĩa với `game.contract.json` thật.

Golden v3 (`tests/fixtures/golden/v3/`) là lưới CHỐNG DRIFT của cho-noi-v3 (plan bước 2, 2.8): baseline
là commit chứa code v3, không phải f15bf94, nên khi bước sau cố ý đổi hành vi v3 thì sinh lại bằng
`python3 tools/gen_golden.py --v3 --commit <hash>` — không bao giờ nới test contract/v2.
"""

import hashlib
import json
import os
import re
import subprocess
import unittest

from helpers import ROOT, Workdir, headless_cmd

GOLDEN = os.path.join(ROOT, "tests", "fixtures", "golden")
DAY_STOCK = os.path.join(GOLDEN, "day-stock.json")
QUAN_STOCK = os.path.join(GOLDEN, "quan-stock.json")
V3_DAY_SUCCESS_SCENARIO = os.path.join(GOLDEN, "v3-day-success-scenario.json")
V3_DAY_SUCCESS_INPUTS = os.path.join(GOLDEN, "v3-day-success-inputs.json")
V2 = "cho-noi-v2"
V3 = "cho-noi-v3"

# (nhãn ruleset, mode, nhãn tệp, đối số headless không gồm --out). Seed/snapshot-every ghim tường minh.
CASES = [
    ("contract", "gather", "gather", ["--mode", "gather", "--seed", "1", "--ticks", "600", "--snapshot-every", "10"]),
    ("contract", "quan", "quan", ["--mode", "quan", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                                  "--inventory", QUAN_STOCK]),
    ("contract", "day", "day", ["--mode", "day", "--seed", "1", "--days", "1", "--ticks", "30000",
                                "--snapshot-every", "10", "--scenario", DAY_STOCK]),
    ("v2", "gather", "gather", ["--mode", "gather", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                                "--ruleset", V2]),
    ("v2", "quan", "quan", ["--mode", "quan", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                            "--ruleset", V2, "--inventory", QUAN_STOCK]),
    ("v2", "day", "day", ["--mode", "day", "--seed", "1", "--days", "1", "--ticks", "30000",
                          "--snapshot-every", "10", "--ruleset", V2, "--scenario", DAY_STOCK]),
]

# Ca `day-success` (review toàn nhánh, MAJOR-4): lưới phủ ĐƯỜNG THÀNH CÔNG (`fish_caught`,
# `market_sold`, `paid`/`served`) mà ba ca cũ chỉ phủ đường thất bại. `commitment_served` chưa phủ
# được qua CLI (auto-cook ở bếp trả None trong kho cá thể v3) — xem `tools/gen_golden.py`.
V3_CASES = [
    ("v3", "gather", "gather", ["--mode", "gather", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                                "--ruleset", V3]),
    ("v3", "quan", "quan", ["--mode", "quan", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                            "--ruleset", V3, "--inventory", QUAN_STOCK]),
    ("v3", "day", "day", ["--mode", "day", "--seed", "1", "--days", "1", "--ticks", "30000",
                          "--snapshot-every", "10", "--ruleset", V3, "--scenario", DAY_STOCK]),
    ("v3", "day", "day-success", ["--mode", "day", "--seed", "1", "--days", "1", "--ticks", "30000",
                                  "--snapshot-every", "10", "--ruleset", V3,
                                  "--scenario", V3_DAY_SUCCESS_SCENARIO,
                                  "--inputs", V3_DAY_SUCCESS_INPUTS]),
]


def _clean_env():
    return {k: v for k, v in os.environ.items() if k != "CHONOI_CONTRACT"}


def _mismatch(actual: bytes, expected: bytes) -> str:
    """Chỉ ra dòng đầu tiên khác nhau thay vì đổ cả file vài MB vào thông điệp lỗi."""
    got, want = actual.splitlines(), expected.splitlines()
    for i in range(min(len(got), len(want))):
        if got[i] != want[i]:
            return (f"dòng {i + 1} khác nhau:\n"
                    f"  golden:   {want[i][:200]!r}\n"
                    f"  hiện tại: {got[i][:200]!r}")
    if len(got) != len(want):
        return f"số dòng khác nhau: golden {len(want)}, hiện tại {len(got)}"
    return "nội dung giống nhau tới từng dòng nhưng khác byte (newline/BOM?)"


class GoldenBaselineTests(unittest.TestCase):
    def test_cases_match_golden(self):
        with Workdir() as w:
            for ruleset, mode, label, args in CASES:
                with self.subTest(ruleset=ruleset, mode=mode):
                    out = w.path(f"{ruleset}-{label}.jsonl")
                    proc = subprocess.run([*headless_cmd(), *args, "--out", out],
                                          cwd=ROOT, env=_clean_env(), capture_output=True, text=True)
                    self.assertEqual(proc.returncode, 0, f"{ruleset}/{label}: {proc.stderr}")
                    with open(out, "rb") as f:
                        actual = f.read()
                    with open(os.path.join(GOLDEN, ruleset, f"{label}.jsonl"), "rb") as f:
                        expected = f.read()
                    if actual != expected:
                        self.fail(f"{ruleset}/{label} lệch golden f15bf94 — {_mismatch(actual, expected)}")

    def test_manifest_matches_files(self):
        with open(os.path.join(GOLDEN, "manifest.json"), encoding="utf-8") as f:
            manifest = json.load(f)
        self.assertEqual(manifest["commit"], "f15bf94")
        self.assertEqual(len(manifest["cases"]), 6)
        for case in manifest["cases"]:
            with self.subTest(file=case["file"]):
                with open(os.path.join(GOLDEN, case["file"]), "rb") as f:
                    data = f.read()
                self.assertEqual(case["sha256"], hashlib.sha256(data).hexdigest())
                self.assertEqual(case["bytes"], len(data))


class GoldenV3Tests(unittest.TestCase):
    """Golden cho-noi-v3 (plan bước 2, 2.8): khoá hành vi v3 sau khi chốt, chống drift giữa các bước."""

    def test_v3_cases_match_golden(self):
        with Workdir() as w:
            for ruleset, mode, label, args in V3_CASES:
                with self.subTest(ruleset=ruleset, mode=mode):
                    out = w.path(f"{ruleset}-{label}.jsonl")
                    proc = subprocess.run([*headless_cmd(), *args, "--out", out],
                                          cwd=ROOT, env=_clean_env(), capture_output=True, text=True)
                    self.assertEqual(proc.returncode, 0, f"{ruleset}/{label}: {proc.stderr}")
                    with open(out, "rb") as f:
                        actual = f.read()
                    with open(os.path.join(GOLDEN, "v3", f"{label}.jsonl"), "rb") as f:
                        expected = f.read()
                    if actual != expected:
                        self.fail(f"{ruleset}/{label} lệch golden v3 — {_mismatch(actual, expected)}")

    def test_v3_manifest_matches_files(self):
        with open(os.path.join(GOLDEN, "v3", "manifest.json"), encoding="utf-8") as f:
            manifest = json.load(f)
        self.assertRegex(manifest["commit"], r"^[0-9a-f]{40}$")  # hash thật, không phải "HEAD"
        self.assertEqual(len(manifest["cases"]), len(V3_CASES))
        self.assertEqual(sorted(c["file"] for c in manifest["cases"]),
                         sorted(f"v3/{label}.jsonl" for _, _, label, _ in V3_CASES))
        for case in manifest["cases"]:
            with self.subTest(file=case["file"]):
                with open(os.path.join(GOLDEN, case["file"]), "rb") as f:
                    data = f.read()
                self.assertEqual(case["sha256"], hashlib.sha256(data).hexdigest())
                self.assertEqual(case["bytes"], len(data))


if __name__ == "__main__":
    unittest.main()
