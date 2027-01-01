"""Desktop entry point for the self-contained Windows release."""

import argparse
import time
import webbrowser

from .contract import load_contract
from .live import LiveGame, LiveServer, default_save_path
from .rulesets import VERSION, VERSION_V3, VERSION_V4, VERSION_V41, load_features


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ruleset', choices=('v2', 'v3', 'v4', 'v4.1'), default='v2')
    args = parser.parse_args(argv)
    contract = load_contract()
    features = load_features({'v3': VERSION_V3, 'v4': VERSION_V4, 'v4.1': VERSION_V41}.get(args.ruleset, VERSION))
    game = LiveGame("day", contract["tuning"], {}, 1, days=5, contract=contract,
                    features=features, save_path=default_save_path(features))
    server = LiveServer(game, port=0)
    server.start()
    print("Cho Noi — " + server.url, flush=True)
    print("Giu cua so nay khi choi. Ctrl+C de dong game.", flush=True)
    webbrowser.open(server.url)
    try:
        while True:
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.stop()


if __name__ == "__main__":
    main()
