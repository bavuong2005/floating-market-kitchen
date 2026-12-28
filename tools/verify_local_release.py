"""Exercise the packaged runtime in a path with spaces and a minimal PATH."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def request(port, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as response:
        return response.read()


def main():
    results = {}
    with tempfile.TemporaryDirectory(prefix="Cho Noi portable ") as tmp:
        release = Path(tmp)
        with zipfile.ZipFile(ROOT / "dist/ChoNoi-Windows.zip") as archive:
            archive.extractall(release)
        env = {**os.environ, "PATH": os.environ.get("SystemRoot", "C:/Windows") + "/System32",
               "PYTHONUTF8": "1"}
        runtime = str(release / "runtime/python.exe")
        scenario = release / "sample.json"
        scenario.write_text(json.dumps({"gather": {
            "player": {"pos": [38, 7]}, "random_fish": False,
            "fish": [{"id": "F1", "kind": "ca_loc", "pos": [39, 7]}]}}))
        for mode in ("gather", "day"):
            with socket.socket() as reserve:
                reserve.bind(("127.0.0.1", 0))
                port = reserve.getsockname()[1]
            args = [runtime, "-m", "chonoi.live", "--mode", mode, "--port", str(port)]
            if mode == "gather":
                args += ["--scenario", str(scenario)]
            else:
                args += ["--days", "5", "--save", str(release / "save.json")]
            with (release / "server.log").open("w", encoding="utf-8") as log:
                process = subprocess.Popen(args, cwd=release, env=env, stdout=log, stderr=log)
                try:
                    for attempt in range(100):
                        try:
                            state = json.loads(request(port, "/state"))
                            break
                        except OSError:
                            if process.poll() is not None:
                                raise RuntimeError((release / "server.log").read_text())
                            time.sleep(0.05)
                    else:
                        raise RuntimeError("Packaged server failed to start")
                    for asset in ("/", "/app.js", "/hud.js", "/feedback.js", "/ui-layout.js",
                                  "/meal-planner.js", "/acoustic-audio.js", "/presentation.json",
                                  "/vendor/three.module.min.js", "/vendor/GLTFLoader.js",
                                  "/render3d/index.js", "/assets3d/manifest.json"):
                        assert request(port, asset), asset
                    request(port, "/start", {})
                    if mode == "gather":
                        request(port, "/input", {"catch": True})
                        time.sleep(0.15)
                        request(port, "/input", {"catch": False})
                        state = json.loads(request(port, "/state"))
                        assert len(state["hold"]) == 1, state
                        results[mode] = {"caught": state["hold"][0]["kind"], "assets": "pass"}
                    else:
                        assert (release / "save.json").is_file()
                        request(port, "/focus", {})
                        request(port, "/resume", {})
                        state = json.loads(request(port, "/state"))
                        assert state["day"] == 1 and not state["started"]
                        results[mode] = {"checkpoint": "created and resumed", "assets": "pass"}
                finally:
                    process.terminate()
                    process.wait(timeout=10)
    proof = ROOT / "docs/proof/improvement/phase-5/portable.json"
    proof.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results))


if __name__ == "__main__":
    main()
