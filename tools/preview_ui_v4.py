"""Local UI fixtures. These seeded states are not participant/playtest evidence."""
import argparse
import time

from chonoi.contract import load_contract
from chonoi.live import LiveGame, LiveServer
from chonoi.rulesets import VERSION_V4, load_features


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8772)
    parser.add_argument('--fixture', choices=('kitchen', 'service', 'shop', 'walkup', 'gather', 'counter', 'cooler', 'counter-offer', 'cook-aging'), default='kitchen')
    args = parser.parse_args()
    contract = load_contract()
    scenario = {'day': {'money': 500, 'earned': 500},
                'gather': {'hold': [{'id': 'I1', 'kind': 'bong_sung', 'fresh': 100},
                                    {'id': 'I2', 'kind': 'bong_sung', 'fresh': 100}]},
                'quan': {'player': {'pos': [5, 6.9]}}}
    if args.fixture == 'cook-aging':
        for item in scenario['gather']['hold']:
            item['fresh'] = 37
    if args.fixture in ('walkup', 'counter', 'counter-offer'):
        # Two portions: one reserved, one genuinely free for the walkup quote.
        scenario['gather']['hold'].extend([{'id': 'I3', 'kind': 'bong_sung', 'fresh': 100},
                                          {'id': 'I4', 'kind': 'bong_sung', 'fresh': 100}])
        if args.fixture == 'counter-offer':
            scenario['gather']['hold'].extend([{'id': 'I5', 'kind': 'bong_sung', 'fresh': 100},
                                              {'id': 'I6', 'kind': 'ca_loc', 'fresh': 100}])
    elif args.fixture == 'cooler':
        scenario['day']['upgrades'] = {'basket': 1, 'cooler': 1}
        scenario['gather']['hold'] = [{'id': f'I{i}', 'kind': 'bong_sung', 'fresh': 100}
                                      for i in range(1, 15)]
    game = LiveGame('gather' if args.fixture == 'gather' else 'day', contract['tuning'], scenario, 1, days=5,
                    contract=contract, features=load_features(VERSION_V4))
    if args.fixture in ('walkup', 'counter-offer'):
        game.session.sim.open_day(2)
    serial = 0
    def command(name, data):
        nonlocal serial
        serial += 1
        game.command_v4({'action_id': f'fixture:{serial}:{name}', 'run_id': game.run_id,
                         'expected_revision': game.session.sim.revision if game.session.sim.gate else None,
                         'day': game.session.sim.day, 'command': name, 'data': data})
    if args.fixture != 'gather':
        appointments = [card['role'] for card in game.session.sim.context['board']
                        if args.fixture == 'service' and card['dish'] == 'goi_bong_sung'][:1]
        command('morning.start', {'route': 'shore', 'appointments': appointments})
        game.inputs.set(interact=True)
        game._tick_once()
        game.inputs.set(interact=False)
    if args.fixture == 'shop':
        command('landing.commit', {'servings': [], 'sell': {}, 'abandon_appointments': [], 'empty_shift': 'close'})
        game._tick_once()
    elif args.fixture in ('service', 'walkup', 'cooler', 'cook-aging'):
        # Direct setup is for layout inspection; do not count it as a physical run.
        command('landing.commit', {'servings': [{'dish': 'goi_bong_sung', 'count': 2 if args.fixture == 'cooler' else 1}],
                                   'sell': {}, 'abandon_appointments': [], 'empty_shift': None})
        if args.fixture == 'walkup':
            game.session.sim.child.make_offer()
    elif args.fixture in ('counter', 'counter-offer'):
        servings = [{'dish': 'goi_bong_sung', 'count': 2}]
        if args.fixture == 'counter-offer':
            servings = [{'dish': 'goi_bong_sung', 'count': 1},
                        {'dish': 'ca_loc_nuong_trui', 'count': 1}]
        command('landing.commit', {'servings': servings,
                                   'sell': {}, 'abandon_appointments': [], 'empty_shift': None})
        service = game.session.sim.child
        refs = [ticket['ref'] for ticket in service.tickets]
        for index, ref in enumerate(refs):
            stove_id = service.stoves[index]['id']
            # Fixture positioning only; commands, timers and interactions are real.
            service.pos = [service.stoves[index]['pos'][0], service.stoves[index]['pos'][1] - 1.1]
            command('cook.start', {'stove': stove_id, 'ticket': ref})
            service = game.session.sim.child
        while any(stove['state'] == 'cooking' for stove in service.stoves):
            game._tick_once()
        for index in range(2):
            service.pos = [service.stoves[index]['pos'][0], service.stoves[index]['pos'][1] - 1.1]
            game.inputs.set(interact=True)
            game._tick_once()
            game.inputs.set(interact=False)
            game._tick_once()
            assert service.hand is not None
            service.pos = [service.counter['pos'][0], service.counter['pos'][1] - 1.1]
            game.inputs.set(interact=True)
            game._tick_once()
            game.inputs.set(interact=False)
            game._tick_once()
            assert service.hand is None
        assert all(service.counter['slots'])
        if args.fixture == 'counter-offer':
            service.make_offer()
            assert service.offer['status'] == 'offered'
        print('Counter slots: ' + ', '.join(f'{index}={dish["ticket_id"]}'
                                           for index, dish in enumerate(service.counter['slots'])), flush=True)
    game.session.paused = True
    server = LiveServer(game, port=args.port)
    server.start()
    print('UI FIXTURE (not playtest evidence): ' + server.url, flush=True)
    try:
        while True:
            time.sleep(.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.stop()


if __name__ == '__main__':
    main()
