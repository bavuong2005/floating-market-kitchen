"""UI projection contract: hints describe the reducer without changing state."""
import unittest
import json
import tempfile
from pathlib import Path
from unittest.mock import patch

from chonoi.checkpoint import pack
from chonoi.contract import load_contract
from chonoi.inputs import InputState
from chonoi.rulesets import VERSION_V4, apply_ruleset, load_features
from chonoi.runner import Session
from chonoi.live import LiveGame
from chonoi import checkpoint as cp


class GameplayV4UiTests(unittest.TestCase):
    def test_save_status_is_read_only_presentation_outside_canonical_sim(self):
        c=load_contract()
        with tempfile.TemporaryDirectory() as directory:
            g=LiveGame('day',c['tuning'],{},1,days=1,contract=c,
                       features=load_features(VERSION_V4),save_path=str(Path(directory)/'p.json'))
            before=pack(g.session)
            good=json.loads(g.state_json())
            self.assertEqual(good['save_status']['kind'],'ok')
            self.assertNotIn('save_status',g.session.snapshot())
            with patch.object(cp.os,'fsync',side_effect=OSError('disk')):
                g._save_checkpoint()
            for _ in range(3):
                state=json.loads(g.state_json())
                self.assertEqual(state['save_status']['kind'],'write_failed')
                self.assertEqual(state['save_status']['context'],'autosave')
                self.assertEqual(state['save_status']['checkpoint'],good['saved_campaign'])
                self.assertTrue(state['save_status']['can_resume'])
                self.assertEqual(state['depth_v4']['revision'],good['depth_v4']['revision'])
            self.assertEqual(pack(g.session),before)
    def setUp(self):
        tuning = apply_ruleset(load_contract()['tuning'], load_features(VERSION_V4))
        self.session = Session('quan', tuning, {'stock': {'ca_loc': 2}}, 1, contract_version='1.2')
        self.serial = 0
        self.command('landing.commit', {'servings': [{'dish': 'ca_loc_nuong_trui', 'count': 2}],
                                        'sell': {}, 'abandon_appointments': [], 'empty_shift': None})

    @property
    def service(self):
        return self.session.sim.child

    def command(self, name, data):
        self.serial += 1
        return self.session.command_v4({'action_id': 'ui:' + str(self.serial), 'run_id': 0,
                                       'expected_revision': self.session.sim.revision if self.session.sim.gate else None,
                                       'day': self.session.sim.day, 'command': name, 'data': data})

    def tick(self, count):
        for _ in range(count):
            self.session.step(InputState([0, 0], {}, set()))

    def at(self, entity):
        # Unit fixture placement; physical traversal is covered by existing traces.
        self.service.pos = list(entity['pos'])

    def cook_both(self):
        refs = [ticket['ref'] for ticket in self.service.tickets]
        for index, ref in enumerate(refs):
            stove_id = self.service.stoves[index]['id']
            self.at(self.service.stoves[index])
            self.command('cook.start', {'stove': stove_id, 'ticket': ref})
        self.tick(max(stove['cook_ticks_left'] for stove in self.service.stoves))

    def test_snapshot_hint_is_read_only_and_matches_current_nearest_target(self):
        self.at(self.service.stoves[0])
        before = pack(self.session)
        for _ in range(100):
            self.assertEqual(self.service.interaction_hint(), {'kind': 'cook', 'target': 'B1'})
            self.assertEqual(self.session.snapshot()['depth_v4']['interaction'], {'kind': 'cook', 'target': 'B1'})
        self.assertEqual(pack(self.session), before)
        self.at(self.service.tables[0])
        self.assertIsNone(self.service.interaction_hint())

    def test_stove_ready_and_hands_full_describe_real_pickup_guard(self):
        self.cook_both()
        self.at(self.service.stoves[0])
        self.assertEqual(self.service.interaction_hint()['kind'], 'pick')
        self.service.interact_ticket()
        held_ticket = self.service.hand['ticket_id']
        self.at(self.service.stoves[1])
        self.assertEqual(self.service.interaction_hint()['kind'], 'hands_full')
        self.service.interact_ticket()
        self.assertEqual(self.service.hand['ticket_id'], held_ticket)
        self.assertEqual(self.service.stoves[1]['state'], 'ready')

    def test_two_counter_dishes_require_explicit_slot_selection(self):
        self.cook_both()
        ticket_ids = []
        for index in range(2):
            self.at(self.service.stoves[index])
            self.service.interact_ticket()
            ticket_ids.append(self.service.hand['ticket_id'])
            self.at(self.service.counter)
            self.assertEqual(self.service.interaction_hint()['kind'], 'counter_put')
            self.service.interact_ticket()
        self.assertIsNone(self.service.hand)
        self.assertEqual(self.service.interaction_hint()['kind'], 'counter_pick')
        before = pack(self.session)
        self.service.interact_ticket()
        self.assertEqual(pack(self.session), before)
        self.command('counter.take', {'slot': 1})
        self.assertEqual(self.service.hand['ticket_id'], ticket_ids[1])
        self.assertEqual(self.service.counter['slots'][0]['ticket_id'], ticket_ids[0])

    def test_dirty_table_takes_priority_over_held_delivery(self):
        self.cook_both()
        self.tick(max(0, 600 - self.service.phase_tick))
        first_ticket = min(self.service.tickets, key=lambda ticket: ticket['arrival_tick'])
        self.at(next(stove for stove in self.service.stoves if stove['dish']['ticket_id'] == first_ticket['id']))
        self.service.interact_ticket()
        ticket_id = self.service.hand['ticket_id']
        ticket = next(ticket for ticket in self.service.tickets if ticket['id'] == ticket_id)
        table = next(table for table in self.service.tables if table['id'] == ticket['table_id'])
        self.at(table)
        self.service.dirty_tables.add(table['id'])
        self.assertEqual(self.service.interaction_hint(), {'kind': 'clean', 'target': table['id']})
        self.service.interact_ticket()
        self.assertIsNotNone(self.service.hand)
        self.assertEqual(self.service.interaction_hint(), {'kind': 'serve', 'target': table['id']})
        self.service.interact_ticket()
        self.assertIsNone(self.service.hand)
        self.assertEqual(ticket['status'], 'served')

    def test_future_ticket_without_assigned_table_has_no_delivery_target(self):
        self.cook_both()
        # Pick the ticket whose arrival is still in the future.
        index = next(i for i, stove in enumerate(self.service.stoves)
                     if next(t for t in self.service.tickets if t['id'] == stove['dish']['ticket_id'])['arrival_tick'] > self.service.phase_tick)
        self.at(self.service.stoves[index])
        self.service.interact_ticket()
        self.at(self.service.tables[0])
        self.assertEqual(self.service.interaction_hint(), {'kind': 'wrong_table', 'target': None})
        before = pack(self.session)
        self.service.interact_ticket()
        self.assertEqual(pack(self.session), before)


if __name__ == '__main__':
    unittest.main()
