"""Live v3 (bước 7, US7): `--ruleset` nối vào live, `POST /commitment`, snapshot v3 đầy đủ.

v2 vẫn là mặc định: cùng `LiveGame` nhưng `features` v2 -> snapshot KHÔNG có `board`/`commitments`/
`market`/`queue`, và `/commitment` bị từ chối. Golden byte-identical do `test_golden_baseline.py` giữ.
"""

import json
import os
import shutil
import tempfile
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from chonoi.contract import load_contract
from chonoi.live import LiveGame, LiveServer, default_save_path
from chonoi.rulesets import VERSION, VERSION_V3, load_features


def _get(url):
    with urllib.request.urlopen(url, timeout=5) as r:
        return r.status, r.read()


def _post(url, obj):
    req = urllib.request.Request(url, data=json.dumps(obj).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        body = e.read()
        e.close()
        return e.code, json.loads(body)


class LiveV3Test(unittest.TestCase):
    def setUp(self):
        self.contract = load_contract()
        self.v3 = load_features(VERSION_V3)
        self.v2 = load_features(VERSION)

    def game(self, features=None, mode="day", scenario=None):
        return LiveGame(mode, self.contract["tuning"], scenario or {}, 1, days=1,
                        contract=self.contract, features=features or self.v3)

    def state(self, game):
        return json.loads(game.state_json())

    def test_snapshot_has_v3_fields(self):
        st = self.state(self.game())
        self.assertEqual(st["ruleset_version"], VERSION_V3)
        self.assertEqual([card["id"] for card in st["board"]], ["O1", "O2", "O3"])
        self.assertEqual(st["commitments"], [])
        self.assertIn("market", st)  # pha gather -> có cửa sổ chợ tan
        self.assertIn("open", st["market"])
        self.assertIn("ticks_left", st["market"])
        # Bảng thẻ có đúng bộ trường UI cần.
        for key in ("id", "from_day", "tier", "dish", "portions", "buyer", "hint",
                    "payout", "deposit", "penalty", "status"):
            self.assertIn(key, st["board"][0])

    def test_accept_adds_deposit_and_emits_event(self):
        game = self.game()
        before = self.state(game)["money"]
        card = self.state(game)["board"][0]
        game.commitment_action("accept", card["id"])
        st = self.state(game)
        self.assertEqual(st["money"], before + card["deposit"])
        self.assertEqual([(c["id"], c["status"]) for c in st["commitments"]], [(card["id"], "accepted")])
        accepted = [e for e in st["events"] if e["name"] == "commitment_accepted"]
        self.assertEqual(len(accepted), 1)
        self.assertEqual(accepted[0]["data"]["id"], card["id"])
        self.assertEqual(accepted[0]["data"]["deposit"], card["deposit"])

    def test_decline_marks_card_without_money_change(self):
        game = self.game()
        before = self.state(game)["money"]
        game.commitment_action("decline", "O2")
        st = self.state(game)
        self.assertEqual(st["money"], before)
        self.assertEqual([(c["id"], c["status"]) for c in st["board"]], [("O1", "offered"), ("O2", "declined"), ("O3", "offered")])
        self.assertEqual([e["data"]["id"] for e in st["events"] if e["name"] == "commitment_declined"], ["O2"])

    def test_accept_rejects_wrong_phase_and_unknown_card(self):
        game = self.game()
        game.commitment_action("accept", "O1")
        game.begin()
        with self.assertRaises(ValueError):  # đã xuống sông
            game.commitment_action("accept", "O2")
        game.restart()
        with self.assertRaises(ValueError):  # thẻ không có trên bảng
            game.commitment_action("accept", "O99")
        with self.assertRaises(ValueError):  # action lạ
            game.commitment_action("nope", "O1")

    def test_release_breaks_commitment_during_shift(self):
        game = self.game()
        game.commitment_action("accept", "O1")
        game.begin()
        sim = game.session.sim
        sim.phase = "quan"
        sim.child = sim._build_quan({})
        game.waiting_for_start = False
        game.commitment_action("release", "O1")
        st = self.state(game)
        self.assertEqual([c["status"] for c in st["commitments"] if c["id"] == "O1"], ["broken"])
        broken = [e for e in st["events"] if e["name"] == "commitment_broken"]
        self.assertEqual(len(broken), 1)
        self.assertEqual(broken[0]["data"]["id"], "O1")

    def evening(self, game, ticks=620):
        """Đưa game từ màn chờ pha sáng sang ca tối ĐANG CHẠY bằng đường tick thật của live.

        Ca sáng đóng bằng `time_left_ticks = 1` (cùng mẹo `test_high_tide`), rồi `_tick_once` lo đổi pha
        và dựng ca tối từ giỏ thật; sau đó `begin()` mở ca như người chơi bấm bắt đầu.
        """
        game.begin()
        game.session.sim.child.time_left_ticks = 1
        game._tick_once()
        self.assertEqual(game.session.sim.phase, "quan")
        game.waiting_for_start = True  # `_loop` đặt cờ này khi đổi pha; `_tick_once` trực tiếp thì không
        game.begin()
        for _ in range(ticks):
            game._tick_once()
        return game._restaurant()

    def test_release_while_paused_is_rejected(self):
        """Guard `session.paused` của `release` (review bước 7, MINOR-5): pause thì nhả đơn phải lỗi rõ."""
        game = self.game(scenario={"gather": {"hold": ["bong_sung", "bong_sung"], "random_fish": False},
                                   "quan": {"time_left_ticks": 9000, "random_customers": False}})
        game.commitment_action("accept", "O1")
        self.evening(game, ticks=1)
        game.session.paused = True
        with self.assertRaises(ValueError) as ctx:
            game.commitment_action("release", "O1")
        self.assertIn("ca tối đang chạy", str(ctx.exception))
        self.assertEqual([c["status"] for c in self.state(game)["commitments"] if c["id"] == "O1"], ["accepted"])
        game.session.paused = False  # mở lại để nhả được -> chứng minh lỗi là do pause, không phải do khác
        game.commitment_action("release", "O1")

    def test_release_emits_customer_left_for_seated_commitment(self):
        """Nhả đơn khi khách hẹn ĐANG NGỒI: phát `customer_left` reason `released` + `commitment_broken`."""
        game = self.game(scenario={"gather": {"hold": ["bong_sung", "bong_sung"], "random_fish": False},
                                   "quan": {"time_left_ticks": 9000, "random_customers": False}})
        game.commitment_action("accept", "O1")
        quan = self.evening(game)
        seated = [c for c in quan.customers if c.get("commitment_id") == "O1"]
        self.assertEqual(len(seated), 1, "khách hẹn phải vào bàn trước khi nhả")
        game.commitment_action("release", "O1")
        st = self.state(game)
        left = [e["data"] for e in st["events"] if e["name"] == "customer_left"
                and e["data"].get("order_id") == seated[0]["id"]]
        self.assertEqual(len(left), 1)
        self.assertEqual(left[0]["reason"], "released")
        self.assertEqual(left[0]["table_id"], seated[0]["table_id"])
        self.assertEqual([c["status"] for c in st["commitments"] if c["id"] == "O1"], ["broken"])
        self.assertEqual([c for c in quan.customers if c.get("commitment_id")], [], "khách hẹn rời bàn")

    def test_save_paths_are_separated_per_ruleset(self):
        """MAJOR-1: v3 ghi `campaign-v3.json`, v2/contract giữ `campaign.json` -> không đè hồ sơ của nhau."""
        v2_path = default_save_path(self.v2)
        v3_path = default_save_path(self.v3)
        self.assertEqual(Path(v2_path).name, "campaign.json")
        self.assertEqual(Path(v3_path).name, "campaign-v3.json")
        self.assertNotEqual(v2_path, v3_path)
        self.assertEqual(Path(default_save_path({})).name, "campaign.json", "contract (không features) như v2")

    def test_v2_save_survives_v3_saves(self):
        """MAJOR-1 (bằng chứng thật): ghi v3 hai lần không được làm đổi byte hồ sơ v2.

        Dùng `default_save_path` THẬT với `LOCALAPPDATA` trỏ vào thư mục tạm, nên nếu đường dẫn quay lại
        dùng chung một tệp thì ca này đỏ ngay (không chỉ kiểm `CheckpointStore`).
        """
        root = Path(tempfile.mkdtemp(prefix="chonoi-save-"))
        old = os.environ.get("LOCALAPPDATA")
        os.environ["LOCALAPPDATA"] = str(root)
        try:
            v2_path = Path(default_save_path(self.v2))
            v3_path = Path(default_save_path(self.v3))
            self.assertNotEqual(v2_path, v3_path, "v2 và v3 phải dùng hai tệp khác nhau")
            v2 = LiveGame("day", self.contract["tuning"], {}, 1, days=1,
                          contract=self.contract, features=self.v2, save_path=str(v2_path))
            v2.begin()
            self.assertIsNone(v2.save_error)
            before = v2_path.read_bytes()
            for _ in range(2):  # hai lần ghi v3: lần thứ hai mới là lần xoá hồ sơ kia nếu dùng chung tệp
                v3 = LiveGame("day", self.contract["tuning"], {}, 1, days=1,
                              contract=self.contract, features=self.v3, save_path=str(v3_path))
                v3.commitment_action("accept", "O1")
                self.assertIsNone(v3.save_error)
                self.assertTrue(v3_path.exists())
            self.assertEqual(v2_path.read_bytes(), before, "hồ sơ v2 phải còn nguyên byte")
            again = LiveGame("day", self.contract["tuning"], {}, 1, days=1,
                             contract=self.contract, features=self.v2, save_path=str(v2_path))
            self.assertIsNone(again.save_error)
            self.assertIsNotNone(again.saved_campaign, "v2 phải khôi phục được hồ sơ của chính nó")
        finally:
            if old is None:
                os.environ.pop("LOCALAPPDATA", None)
            else:
                os.environ["LOCALAPPDATA"] = old
            shutil.rmtree(root, ignore_errors=True)

    def test_v2_has_no_v3_fields_and_rejects_commitment(self):
        st = self.state(self.game(features=self.v2))
        self.assertEqual(st["ruleset_version"], VERSION)
        for key in ("board", "commitments", "market", "queue"):
            self.assertNotIn(key, st)
        with self.assertRaises(ValueError):
            self.game(features=self.v2).commitment_action("accept", "O1")

    def test_commitment_endpoint_over_http(self):
        server = LiveServer(self.game(), port=0)
        server.start()
        try:
            base = f"http://127.0.0.1:{server.port}"
            code, body = _get(base + "/state")
            self.assertEqual(code, 200)
            card = json.loads(body)["board"][0]
            code, reply = _post(base + "/commitment", {"action": "accept", "id": card["id"]})
            self.assertEqual(code, 200)
            self.assertTrue(reply["ok"])
            code, reply = _post(base + "/commitment", {"action": "accept"})  # thiếu id
            self.assertEqual(code, 400)
            self.assertIn("error", reply)
        finally:
            server.stop()


if __name__ == "__main__":
    unittest.main()
