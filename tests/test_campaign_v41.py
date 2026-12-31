"""Campaign integration, compatibility and deterministic river checks for v4.1."""
import copy
import json
import unittest
from collections import Counter
from chonoi.checkpoint import pack, unpack
from chonoi.contract import load_contract
from chonoi.errors import BadInput
from chonoi.inputs import InputState
from chonoi.rulesets import VERSION_V4, VERSION_V41, apply_ruleset, load_features
from chonoi.runner import Session
from chonoi.sim.river_v41 import finance_view
from chonoi.live import LiveGame

NEUTRAL = InputState((0,0),{},set())

class Campaign41Tests(unittest.TestCase):
    def setUp(self):
        self.features = load_features(VERSION_V41)
        self.tuning = apply_ruleset(load_contract()['tuning'], self.features)

    def session(self, seed=1, scenario=None):
        return Session('day',self.tuning,scenario or {},seed,days=5,contract_version='1.2')

    def command(self,s,command,data=None,**extra):
        return s.command_v4(dict(action_id='test:'+str(len(s.sim.journal)),run_id=0,expected_revision=s.sim.revision if s.sim.gate else None,day=s.sim.day,command=command,data=data or {},**extra))

    def empty_day(self,s):
        self.command(s,'morning.start',dict(route='shore',appointments=[]))
        s.step(InputState((0,0),{},{'interact'}))
        self.command(s,'landing.commit',dict(servings=[],sell={},abandon_appointments=[],empty_shift='close'))
        s.step(NEUTRAL)
        self.assertEqual(s.sim.gate,'shop')
        self.command(s,'shop.finish')

    def test_idle_cannot_earn_an_ending_and_never_enters_debt(self):
        s=self.session()
        for _ in range(5):
            self.empty_day(s)
            self.assertGreaterEqual(s.sim.money,0)
        self.assertTrue(s.done)
        self.assertEqual(s.sim.summary()['net_business'],-sum(self.tuning['depth_v4']['finance']['maintenance']))
        self.assertEqual(finance_view(s.sim)['ending'],'retry')
        self.assertEqual(s.sim.ledger['maintenance_assessed'],300)
        self.assertEqual(s.sim.ledger['maintenance_paid'],0)
        self.assertEqual(s.sim.rep_u,276)

    def test_all_species_guaranteed_across_many_seeds(self):
        for seed in range(100):
            s=self.session(seed)
            counts=Counter(f['kind'] for f in s.sim.child.fish)
            self.assertTrue(all(counts[k]>=n for k,n in self.tuning['depth_v4']['river']['schools'].items()),(seed,counts))
            self.assertTrue(any(f['kind']=='ca_loc' and f['pos']==[15.,10.] for f in s.sim.child.fish))

    def test_day_five_budget_is_reachable_for_every_featured_choice(self):
        for seed in range(100):
            s=self.session(seed)
            s.sim.open_day(5)
            c=s.sim.context
            self.assertGreaterEqual(sum(sorted(c['caps'].values(),reverse=True)[:c['max_dishes']]),c['budget'])

    def test_river_forecast_applies_actual_depth_and_current(self):
        s=self.session()
        s.sim.open_day(2)
        self.assertEqual(s.sim.context['river']['id'],'flood')
        g=s.sim.child
        self.assertEqual(g.tide['fish_kind'],'ca_loc')
        self.assertIn('hint',s.sim.context['river']['boat'])
        for seed in range(20):
            s=self.session(seed)
            s.sim.open_day(3)
            g=s.sim.child
            event=s.sim.context['river']
            self.assertEqual(g.t['fish_depths'][event['species']],event['depths'])
            for m in g.t['monsters']['species'].values():
                self.assertGreater(m['exit_radius'],m['detect_radius'])

    def test_calm_ring_uses_authoritative_still_ticks(self):
        s=self.session(scenario={'gather':{'fish':[{'id':'F99','kind':'ca_loc','pos':[15,10]}],'monsters':[]}})
        self.command(s,'morning.start',dict(route='shore',appointments=[]))
        g=s.sim.child
        g.pos=[14,10]
        f=g.fish[0]
        f.update(behavior='warning',behavior_ticks=70,still_ticks=0)
        self.assertEqual(g.t['fish_behavior']['ca_loc']['calm_ticks'],27)
        for _ in range(26):s.step(NEUTRAL)
        v=s.snapshot()
        self.assertFalse(v['fishing']['can_catch'])
        self.assertEqual(v['fish'][0]['still_ticks'],26)
        s.step(NEUTRAL)
        self.assertTrue(s.snapshot()['fishing']['can_catch'])
        rows=s.step(InputState((0,0),{},{'catch'}))
        self.assertTrue(any(r['name']=='v4_fish_caught' for r in rows))

    def test_move_and_catch_cannot_bypass_warning(self):
        s=self.session(scenario={'gather':{'fish':[{'id':'F99','kind':'ca_loc','pos':[15,10]}],'monsters':[]}})
        self.command(s,'morning.start',dict(route='shore',appointments=[]))
        s.sim.child.pos=[14,10]
        rows=s.step(InputState((1,0),{},{'catch'}))
        self.assertEqual(len(s.sim.child.hold),0)
        self.assertTrue(any(r['name']=='v4_strike_miss' and r['data']['reason']=='not_calm' for r in rows))

    def test_failed_surface_strike_has_feedback(self):
        s=self.session()
        self.command(s,'morning.start',dict(route='shore',appointments=[]))
        rows=s.step(InputState((0,0),{},{'catch'}))
        self.assertTrue(any(r['name']=='v4_strike_miss' and r['data']['reason']=='surface' for r in rows))

    def test_paused_modal_command_does_not_consume_time(self):
        scenario={'gather':{'hold':[{'id':'I999','kind':'ca_loc','fresh':100}]}}
        s=self.session(scenario=scenario)
        self.command(s,'morning.start',dict(route='shore',appointments=[]))
        s.step(InputState((0,0),{},{'pause'}))
        before=(s.sim_tick,s.sim.child.time_left_ticks,s.sim.child.oxygen_ticks)
        self.command(s,'inventory.discard',dict(item_id='I999'),modal=True)
        self.assertTrue(s.paused)
        self.assertEqual(before,(s.sim_tick,s.sim.child.time_left_ticks,s.sim.child.oxygen_ticks))
        self.assertEqual(s.sim.child.hold,[])

    def test_modal_requires_actual_pause_and_safe_command(self):
        s=self.session()
        self.command(s,'morning.start',dict(route='shore',appointments=[]))
        with self.assertRaises(BadInput):self.command(s,'inventory.discard',dict(item_id='missing'),modal=True)
        s.step(InputState((0,0),{},{'pause'}))
        with self.assertRaises(BadInput):self.command(s,'morning.start',dict(route='shore',appointments=[]),modal=True)

    def test_legacy_parameters_are_unchanged(self):
        old=apply_ruleset(load_contract()['tuning'],load_features(VERSION_V4))
        self.assertNotIn('finance',old['depth_v4'])
        self.assertEqual(old['depth_v4']['demand']['featured_bp'],12500)
        self.assertEqual(old['freshness']['gather_decay_per_s'],.5)
        self.assertEqual(self.tuning['freshness']['gather_decay_per_s'],.25)

    def test_live_story_and_ending_match_financial_outcome(self):
        game=LiveGame('day',load_contract()['tuning'],{},1,days=5,contract=load_contract(),features=self.features)
        snap=json.loads(game.state_json())
        self.assertIn('dialogue',snap)
        self.assertIsInstance(snap['v41_review'],list)
        for _ in range(5):self.empty_day(game.session)
        snap=json.loads(game.state_json())
        self.assertEqual(snap['ending'],'Mai mình thử lại')
        game.restart(7)
        self.assertEqual(game._args[3],7)
        self.assertEqual(game.session.sim.day,1)
        with self.assertRaises(ValueError):game.restart(1)

    def test_financial_ending_requires_both_profit_and_reputation(self):
        s=self.session()
        s.sim.rep_u=500
        self.assertEqual(finance_view(s.sim)['ending'],'retry')
        s.sim.credit('regular',600)
        self.assertEqual(finance_view(s.sim)['ending'],'beloved')
        s.sim.rep_u=350
        self.assertEqual(finance_view(s.sim)['ending'],'open')

    def test_crocodile_drops_cheapest_then_stalest_and_preserves_order(self):
        scenario={'gather':{'hold':[{'id':'I91','kind':'ca_keo','fresh':100},{'id':'I92','kind':'bong_sung','fresh':90},{'id':'I93','kind':'bong_sung','fresh':50},{'id':'I94','kind':'ca_loc','fresh':100}],'fish':[],'monsters':[{'id':'M91','kind':'ca_sau','pos':[14,10],'waypoints':[[14,10],[16,10]]}]}}
        s=self.session(scenario=scenario)
        self.command(s,'morning.start',dict(route='shore',appointments=[]))
        s.sim.child.pos=[14,10]
        s.sim.child.t['protected_items']=1
        rows=s.step(NEUTRAL)
        hit=next(r for r in rows if r['name']=='v4_monster_hit')
        self.assertEqual([i['id'] for i in hit['data']['lost']],['I93'])
        self.assertEqual([i['id'] for i in s.sim.child.hold],['I91','I92','I94'])

    def test_checkpoint_continuation_retains_shared_streams_and_finances(self):
        s=self.session()
        self.empty_day(s)
        restored=unpack(pack(s))
        self.assertIs(restored.sim.streams,restored.sim.child.rng)
        self.assertIs(restored.sim.ids,restored.sim.child.ids)
        self.assertEqual(s.snapshot(),restored.snapshot())
        self.empty_day(s)
        self.empty_day(restored)
        self.assertEqual(s.snapshot(),restored.snapshot())

    def test_held_pause_input_toggles_only_once_and_clears_movement(self):
        game=LiveGame('day',load_contract()['tuning'],{},1,days=5,contract=load_contract(),features=self.features)
        self.command(game.session,'morning.start',dict(route='shore',appointments=[]))
        game.inputs.set([1,0],pause=True)
        game._tick_once()
        self.assertTrue(game.session.paused)
        tick=game.session.sim_tick
        for _ in range(5):
            game.inputs.set([0,0],pause=True)
            game._tick_once()
        self.assertTrue(game.session.paused)
        self.assertEqual(game.session.sim_tick,tick)
        game.inputs.set(pause=False)
        game._tick_once()
        game.inputs.set(pause=True)
        game._tick_once()
        self.assertFalse(game.session.paused)

    def test_phase_transition_from_paused_modal_starts_next_day_unpaused(self):
        s=self.session()
        self.command(s,'morning.start',dict(route='shore',appointments=[]))
        s.step(InputState((0,0),{},{'interact'}))
        self.command(s,'landing.commit',dict(servings=[],sell={},abandon_appointments=[],empty_shift='close'))
        s.sim.child.empty_close=False
        s.step(InputState((0,0),{},{'pause'}))
        self.assertTrue(s.paused)
        self.command(s,'service.close',modal=True)
        self.assertEqual(s.sim.gate,'shop')
        self.assertFalse(s.paused)
        self.command(s,'shop.finish')
        self.command(s,'morning.start',dict(route='shore',appointments=[]))
        before=s.sim_tick
        s.step(NEUTRAL)
        self.assertEqual(s.sim_tick,before+1)

    def test_invalid_calendar_is_rejected_without_mutation(self):
        bad=copy.deepcopy(self.features)
        bad['depth_v4']['finance']['maintenance']=[0,20,10,30,40]
        with self.assertRaises(BadInput):apply_ruleset(load_contract()['tuning'],bad)

if __name__=='__main__':unittest.main()
