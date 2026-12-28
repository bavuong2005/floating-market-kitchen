"""Desktop entry point for the self-contained Windows release."""

import os
from pathlib import Path
import time
import webbrowser

from .contract import load_contract
from .live import LiveGame, LiveServer
from .rulesets import load_features


def main():
    contract = load_contract()
    storage = Path(os.environ.get("LOCALAPPDATA", str(Path.home() / ".local" / "share"))) / "ChoNoi"
    game = LiveGame("day", contract["tuning"], {}, 1, days=5, contract=contract,
                    features=load_features(), save_path=storage / "campaign.json")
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
