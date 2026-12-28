"""Restaurant art/interaction sample with explicit day-three starting context."""

import argparse
import time

from chonoi.contract import load_contract
from chonoi.live import LiveGame, LiveServer
from chonoi.rulesets import load_features


class SampleGame(LiveGame):
    def _reset(self):
        super()._reset()
        quan = self.session.sim
        quan.day_number = 3
        quan.active_upgrades = {"cooler": 1, "stove": 1, "seat": 1}
        quan.table_patience_bonus["T1"] = self.features["seat_upgrade"]["patience_bonus_s"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8897)
    args = parser.parse_args()
    contract = load_contract()
    features = load_features()
    scenario = {"player": {"pos": [2, 8]}, "stock": {"ca_loc": 3, "bong_sung": 6}}
    game = SampleGame("quan", contract["tuning"], scenario, 7, contract=contract, features=features)
    server = LiveServer(game, port=args.port)
    server.start()
    print(server.url, flush=True)
    try:
        while True:
            time.sleep(0.5)
    finally:
        server.stop()


if __name__ == "__main__":
    main()
