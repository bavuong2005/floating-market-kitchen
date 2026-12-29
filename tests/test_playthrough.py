"""Đường chơi thật qua input: nấu ở bếp, nhấc món, phục vụ, thu tiền (v3).

Vì sao cần: bước 7 từng có lỗi `_interact` ở bếp gọi `start_cooking` thiếu `base_price`,
nên trong v3 (kho cá thể) bấm E ở bếp trả `None` — ca tối mất hẳn đường chơi tay. Không
test nào canh đường đó: mọi test cũ gọi `cook_choice` (có truyền `base_price`) hoặc dùng
scenario dựng sẵn món đã nấu. Tệp này chơi qua `_interact` bằng frame input thật.

Lưu ý về input: `load_frames` KẾ THỪA trường vắng, nên mỗi lần bấm phải gửi thêm một frame
`interact: False`; nếu không, `pressed` không thấy cạnh lên lần thứ hai.
"""

import json
import math
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _headless(*args):
    # Kế thừa TOÀN BỘ môi trường rồi chỉ bỏ `CHONOI_CONTRACT`: cắt còn PATH+SYSTEMROOT làm
    # Windows tạo thư mục rác tên literal `%SystemDrive%` (API cache không expand được biến).
    env = dict(os.environ)
    env.pop("CHONOI_CONTRACT", None)
    return subprocess.run([sys.executable, "-m", "chonoi.headless", *args],
                          cwd=ROOT, capture_output=True, text=True, env=env)


def _events(path):
    return [json.loads(line) for line in Path(path).read_text(encoding="utf-8").splitlines()
            if '"event"' in line]


class CookServeLoop(unittest.TestCase):
    """Một khách `reserved`, người chơi tự nấu bằng E rồi bưng ra bàn."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def _scenario(self):
        return {"quan": {
            "time_left_ticks": 10800,
            "random_customers": False,
            "customers": [{"id": "C1", "table_id": "T1", "dish_id": "chao_trang",
                           "order_status": "reserved", "order_tick": 0}],
            "stoves": [{"id": "B1", "state": "idle"}, {"id": "B2", "state": "idle"}],
        }}

    def _inputs(self):
        """Đi tới bếp B2, nấu, chờ chín, nhấc món, đi tới T1, phục vụ."""
        frames, tick = [], 0

        def press():
            nonlocal tick
            frames.append({"tick": tick, "move": [0.0, 0.0], "interact": True})
            tick += 10
            frames.append({"tick": tick, "move": [0.0, 0.0], "interact": False})
            tick += 10

        # [8,5] -> B2 [5,8]
        dx, dd = 5 - 8, 8 - 5
        n = math.hypot(dx, dd)
        for _ in range(8):
            frames.append({"tick": tick, "move": [dx / n, dd / n]})
            tick += 10
        press()                                    # nấu
        for _ in range(25):                        # chờ chín (chao_trang 3 s)
            frames.append({"tick": tick, "move": [0.0, 0.0]})
            tick += 10
        press()                                    # nhấc món
        # B2 [5,8] -> T1 [9,2]
        dx, dd = 9 - 5, 2 - 8
        n = math.hypot(dx, dd)
        for _ in range(12):
            frames.append({"tick": tick, "move": [dx / n, dd / n]})
            tick += 10
        press()                                    # phục vụ
        return {"frames": frames}

    def _run(self):
        sc = self.tmp / "sc.json"
        ins = self.tmp / "in.json"
        inv = self.tmp / "inv.json"
        out = self.tmp / "out.jsonl"
        sc.write_text(json.dumps(self._scenario()), encoding="utf-8")
        ins.write_text(json.dumps(self._inputs()), encoding="utf-8")
        inv.write_text(json.dumps({"items": {"ca_loc": 4, "bong_sung": 6}}), encoding="utf-8")
        result = _headless("--mode", "quan", "--seed", "1", "--ticks", "3000",
                           "--ruleset", "cho-noi-v3", "--scenario", str(sc),
                           "--inputs", str(ins), "--inventory", str(inv), "--out", str(out))
        self.assertEqual(result.returncode, 0, result.stderr)
        return [e["name"] for e in _events(out)]

    def test_interact_at_stove_cooks_and_serves(self):
        """Nấu bằng E phải chạy trong v3 (kho cá thể), không trả None."""
        names = self._run()
        for expected in ("cook_started", "dish_ready", "dish_picked", "served", "paid"):
            with self.subTest(event=expected):
                self.assertIn(expected, names,
                              f"thiếu {expected}; bấm E ở bếp không đi hết vòng: {names}")

    def test_serve_pays_money(self):
        """Phục vụ xong phải có `paid` — nếu chỉ `served` mà không `paid` thì tiền không vào ví."""
        names = self._run()
        self.assertLess(names.index("served"), names.index("paid"))


if __name__ == "__main__":
    unittest.main()
