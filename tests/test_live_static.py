"""chonoi.live phục vụ file tĩnh 3D trong chonoi/web/ và chặn đọc ra ngoài thư mục web."""
import unittest
import urllib.error
import urllib.request

from chonoi.contract import load_contract
from chonoi.live import LiveGame, LiveServer


def _status(url):
    try:
        with urllib.request.urlopen(url, timeout=5) as r:
            return r.status, r.headers.get("Content-Type", ""), r.read(64)
    except urllib.error.HTTPError as e:
        return e.code, "", b""


class LiveStaticTest(unittest.TestCase):
    def test_static_3d_assets_served_and_traversal_blocked(self):
        tuning = load_contract()["tuning"]
        server = LiveServer(LiveGame("gather", tuning, {}, 1), port=0)
        server.start()
        try:
            base = f"http://127.0.0.1:{server.port}"
            code, ctype, head = _status(base + "/vendor/three.module.min.js")
            self.assertEqual(code, 200)
            self.assertIn("javascript", ctype)
            self.assertGreater(len(head), 0)
            code2, ctype2, head2 = _status(base + "/render3d/index.js")
            self.assertEqual(code2, 200)
            self.assertIn("javascript", ctype2)
            self.assertGreater(len(head2), 0)
            code3, ctype3, head3 = _status(base + "/assets3d/manifest.json")
            self.assertEqual(code3, 200)
            self.assertIn("json", ctype3)
            self.assertGreater(len(head3), 0)
            self.assertEqual(_status(base + "/khong-co.js")[0], 404)
            self.assertEqual(_status(base + "/../live.py")[0], 404)
            self.assertEqual(_status(base + "/%2e%2e/live.py")[0], 404)
        finally:
            server.stop()


if __name__ == "__main__":
    unittest.main()
