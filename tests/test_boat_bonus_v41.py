"""The forecasted boat bonus matches the authoritative landing quote."""
import copy
import unittest

from chonoi.contract import load_contract
from chonoi.errors import BadInput
from chonoi.ids import IdAllocator
from chonoi.rng import Streams
from chonoi.rulesets import VERSION_V41, apply_ruleset, load_features
from chonoi.sim.depth_v4 import dock_receipt, open_context, plan_landing


class BoatBonusTests(unittest.TestCase):
    def fixture(self, day=2, tick=None, stale=False):
        tuning=apply_ruleset(load_contract()['tuning'],load_features(VERSION_V41))
        cfg=tuning['depth_v4'];streams,ids=Streams(1),IdAllocator()
        context=open_context(tuning,day,None,streams,ids)
        items=[dict(id='I'+str(n),kind='ca_keo') for n in range(1,4)]
        units={i['id']:10000 for i in items}
        if stale:units['I3']=cfg['market']['minimum_raw_u']-1
        receipt=dock_receipt(cfg,'docked',cfg['market']['arrival_ticks'] if tick is None else tick,items,units,ids)
        return tuning,context,receipt,streams,ids

    def plan(self,fixture,count):
        tuning,context,receipt,streams,ids=fixture
        return plan_landing(tuning,context,[],receipt,
                            dict(servings=[],sell={'ca_keo':count},abandon_appointments=[],empty_shift='close'),streams,ids)

    def test_bonus_applies_only_to_sold_fish_and_is_capped_at_two(self):
        for count in range(4):
            fixture=self.fixture()
            tuning,context,receipt,streams,ids=fixture
            before=copy.deepcopy((context,receipt,streams,ids))
            plan=self.plan(fixture,count)
            bonus=min(count,2)*context['river']['boat']['bonus_each']
            self.assertEqual(plan['boat_bonus'],bonus)
            self.assertEqual(plan['market_credit'],count*receipt['prices']['ca_keo']+bonus)
            self.assertEqual((context,receipt),before[:2])
            self.assertEqual(ids.__dict__,before[3].__dict__)
            self.assertEqual(streams.get('v41_river').getstate(),before[2].get('v41_river').getstate())

    def test_absent_boat_and_unavailable_market_never_grant_bonus(self):
        self.assertEqual(self.plan(self.fixture(day=1),3)['boat_bonus'],0)
        tuning=self.fixture()[0]
        market=tuning['depth_v4']['market']
        for tick in (market['arrival_ticks']-1,market['departure_ticks']):
            fixture=self.fixture(tick=tick)
            self.assertEqual(self.plan(fixture,0)['boat_bonus'],0)
            with self.assertRaises(BadInput):self.plan(fixture,1)

    def test_stale_or_retained_fish_cannot_be_sold_for_bonus(self):
        fixture=self.fixture(stale=True)
        self.assertEqual(self.plan(fixture,2)['boat_bonus'],54)
        with self.assertRaises(BadInput):self.plan(fixture,3)
        tuning,context,receipt,streams,ids=self.fixture()
        with self.assertRaises(BadInput):
            plan_landing(tuning,context,[],receipt,
                dict(servings=[dict(dish='ca_keo_nuong',count=1)],sell={'ca_keo':2},abandon_appointments=[],empty_shift=None),streams,ids)


if __name__=='__main__':unittest.main()
