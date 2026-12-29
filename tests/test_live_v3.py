"""Live v3 (bước 7, US7): `--ruleset` nối vào live, `POST /commitment`, snapshot v3 đầy đủ.

v2 vẫn là mặc định: cùng `LiveGame` nhưng `features` v2 -> snapshot KHÔNG có `board`/`commitments`/
`market`/`queue`, và `/commitment` bị từ chối. Golden byte-identical do `test_golden_baseline.py` giữ.
"""

import json
import unittest
import urllib.error
import urllib.request

from chonoi.contract import load_contract
from chonoi.live import LiveGame, LiveServer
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

    def game(self, features=None, mode="day"):
        return LiveGame(mode, self.contract["tuning"], {}, 1, days=1,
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
