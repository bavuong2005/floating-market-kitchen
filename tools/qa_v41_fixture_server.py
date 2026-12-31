"""Serve one locally generated simulation checkpoint for visual QA only."""
import argparse
import json
import time
from pathlib import Path
from chonoi.checkpoint import unpack
from chonoi.contract import load_contract
from chonoi.live import LiveGame, LiveServer
from chonoi.rulesets import VERSION_V41, load_features

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('fixture')
    a=p.parse_args()
    session=unpack(json.loads(Path(a.fixture).read_text(encoding='utf-8')))
    contract=load_contract()
    game=LiveGame('day',contract['tuning'],{},1,days=5,contract=contract,features=load_features(VERSION_V41))
    game.session=session
    game.events=[]
    game.waiting_for_start=bool(session.sim.gate or session.done)
    server=LiveServer(game,port=0)
    server.start()
    print(server.url,flush=True)
    try:
        while True:time.sleep(.5)
    except KeyboardInterrupt:pass
    finally:server.stop()

if __name__=='__main__':main()
