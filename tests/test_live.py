"""Test cửa sổ chơi trực tiếp (chonoi.live). Chỉ dành cho starter Python: nhóm đổi ngôn ngữ thì xóa file này."""

import json
import time
import unittest
import urllib.error
import urllib.request

from chonoi.contract import load_contract
from chonoi.live import LiveGame, LiveServer


def _get(url):
    with urllib.request.urlopen(url, timeout=5) as r:
        return r.status, r.read()


def _post(url, obj):
    req = urllib.request.Request(url, data=json.dumps(obj).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status
    except urllib.error.HTTPError as e:
        e.close()
        return e.code


class LiveServerTest(unittest.TestCase):
    def test_table_stops_movement_and_remains_in_reach(self):
        game = LiveGame("quan", load_contract()["tuning"], {}, 1)
        quan = game._restaurant()
        table = quan.tables[0]
        x, z = table["pos"]
        quan.pos[:] = [x - 2, z]
        game.set_input({"move": [1, 0]})
        for _ in range(120):
            game._tick_once()
        edge = x - quan.table_footprint["half_width"]
        self.assertAlmostEqual(quan.pos[0], edge)
        self.assertEqual(quan._interaction_target()[1]["id"], table["id"])
        game.set_input({"move": [1, 1]})
        for _ in range(10):
            game._tick_once()
        self.assertAlmostEqual(quan.pos[0], edge)
        self.assertGreater(quan.pos[1], z)

    def test_stoves_counter_and_walls_block_clipping_while_staying_in_reach(self):
        game = LiveGame("quan", load_contract()["tuning"], {}, 1)
        quan = game._restaurant()
        # Đứng phía dưới bếp B1 [2, 8] và đi thẳng lên -> phải bị chặn ngoài bếp & vẫn tương tác được B1
        stove = quan.stoves[0]
        sx, sz = stove["pos"]
        quan.pos[:] = [sx, sz - 2.0]
        game.set_input({"move": [0, 1]})
        for _ in range(120):
            game._tick_once()
        self.assertAlmostEqual(quan.pos[1], sz - quan.layout_obstacles["stove_footprint"]["half_depth"])
        self.assertEqual(quan._interaction_target()[1]["id"], stove["id"])

        # Đi thẳng vào quầy giữ món QUAY [4, 5] -> phải dừng trước quầy & vẫn đặt/lấy được món
        quan.counter = {"id": "QUAY", "pos": [4, 5], "radius": 1.25, "slots": [None, None]}
        quan.pos[:] = [4.0, 2.5]
        game.set_input({"move": [0, 1]})
        for _ in range(120):
            game._tick_once()
        self.assertAlmostEqual(quan.pos[1], 5.0 - quan.layout_obstacles["counter_footprint"]["half_depth"])
        self.assertEqual(quan._interaction_target()[1]["id"], "QUAY")

        # Đi sát vách tre sau & lan can phải -> giữ khoảng an toàn wall_margin
        quan.pos[:] = [8.0, 8.0]
        game.set_input({"move": [0, 1]})
        for _ in range(120):
            game._tick_once()
        self.assertLessEqual(quan.pos[1], 10.0 - quan.layout_obstacles["wall_margin"]["z_max"] + 1e-6)
        self.assertGreaterEqual(15.0, 16.0 - quan.layout_obstacles["wall_margin"]["x_max"] - 1.0)

    def test_state_input_and_clean_stop(self):
        tuning = load_contract()["tuning"]
        server = LiveServer(LiveGame("gather", tuning, {}, 1), port=0)  # cổng ngẫu nhiên
        server.start()
        try:
            base = f"http://127.0.0.1:{server.port}"
            code, body = _get(base + "/state")
            self.assertEqual(code, 200)
            st = json.loads(body)
            self.assertIn("tick", st)
            self.assertEqual(st["mode"], "gather")
            self.assertFalse(st["started"], "đồng hồ chờ người chơi bấm bắt đầu")
            self.assertEqual(st["player"]["pos"], [2, 0])
            self.assertEqual(_post(base + "/input", {"move": [1, 0], "interact": False, "catch": False}), 200)
            self.assertEqual(_post(base + "/input", {"move": [5, 0]}), 400)
            code, html = _get(base + "/")
            self.assertEqual(code, 200)
            self.assertIn(b"<canvas", html)
            time.sleep(0.12)
            waiting = json.loads(_get(base + "/state")[1])
            self.assertEqual(waiting["tick"], st["tick"], "menu không làm trôi thời gian")
            self.assertEqual(_post(base + "/start", {}), 200)
            deadline = time.time() + 3
            while time.time() < deadline:
                st2 = json.loads(_get(base + "/state")[1])
                if st2["tick"] > st["tick"] + 3 and st2["player"]["pos"][0] > st["player"]["pos"][0]:
                    break
                time.sleep(0.05)
            self.assertGreater(st2["tick"], st["tick"], "mô phỏng phải chạy nền")
            self.assertGreater(st2["player"]["pos"][0], st["player"]["pos"][0], "input phải tác động tới sim")
            self.assertEqual(_post(base + "/restart", {}), 200)
            restarted = json.loads(_get(base + "/state")[1])
            self.assertFalse(restarted["started"], "chơi lại cũng phải chờ bấm bắt đầu")
            self.assertEqual(restarted["tick"], 0)
        finally:
            server.stop()
        self.assertFalse(server.game._thread.is_alive())
        self.assertFalse(server._thread.is_alive())


if __name__ == "__main__":
    unittest.main()
