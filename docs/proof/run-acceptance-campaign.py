"""Serve a five-day browser fixture with a shortened morning clock."""

import json
import time
from pathlib import Path

from chonoi.contract import load_contract
from chonoi.live import FEATURES_PATH, LiveGame, LiveServer


def main():
    contract = load_contract()
    tuning = contract["tuning"]
    tuning["gather"]["duration_s"] = 1.5
    features = json.loads(Path(FEATURES_PATH).read_text(encoding="utf-8"))
    game = LiveGame("day", tuning, {}, 7, days=5, contract=contract, features=features)
    server = LiveServer(game, port=8883)
    server.start()
    try:
        print(server.url, flush=True)
        while True:
            time.sleep(1)
    finally:
        server.stop()


if __name__ == "__main__":
    main()
