"""Controls for single-upgrade counterfactuals, independent of saved reports."""
import unittest

from chonoi.runner import Session
from tools.balance_v41 import PhysicalPolicy
from tools.evaluate_upgrades_v41 import SingleUpgradePolicy, comparison


class UpgradeEvaluationTests(unittest.TestCase):
    def shop_fixture(self, money, upgrade='basket'):
        bot=SingleUpgradePolicy(1,'idle',upgrade,'B1')
        # Explicit test scenario. The evaluation CLI always uses empty scenario.
        bot.session=Session('day',bot.tuning,{'day':{'money':money,'earned':money}},1,days=5,contract_version='1.2')
        goal=bot.morning();bot.gather(goal);bot.landing();bot.serve()
        self.assertEqual(bot.sim.gate,'shop')
        return bot

    def test_purchase_reserves_next_maintenance_and_activates_only_next_day(self):
        template=SingleUpgradePolicy(1,'idle','basket')
        cfg=template.sim.cfg
        price=cfg['upgrades']['catalog']['basket'][0]['price']
        reserve=cfg['finance']['maintenance'][1]
        for money,expected in [(price+reserve-1,False),(price+reserve,True)]:
            with self.subTest(money=money):
                bot=self.shop_fixture(money)
                self.assertFalse(bot.sim.state.active_upgrades)
                summary,bought=bot.shop()
                self.assertEqual(bought,['basket'] if expected else [])
                self.assertEqual(bot.sim.state.active_upgrades,{'basket':1} if expected else {})
                self.assertEqual(summary['investments'],price if expected else 0)
                self.assertEqual(len(bot.purchase_log),int(expected))
                self.assertGreaterEqual(bot.sim.money,reserve)

    def test_baseline_never_purchases_and_default_stove_is_preserved(self):
        self.assertEqual(PhysicalPolicy(1,'idle','cho-noi-v4.1').preferred_stove,'B2')
        bot=self.shop_fixture(500,None)
        bot.shop()
        self.assertEqual(bot.purchase_log,[])
        self.assertEqual(bot.sim.state.active_upgrades,{})

    def test_observed_benefits_and_wallet_cost_are_separate(self):
        a=dict(seed=1,policy='mixed',stove='B1',summary=dict(investments=0,net_business=100,bank_money=100,rep_u=350),observed={'cook_ticks':1000})
        b={**a,'upgrade':'stove','target_level':1,'achieved_level':1,'purchases':[{'price':115}],
           'summary':dict(investments=115,net_business=150,bank_money=35,rep_u=360),'observed':{'cook_ticks':800}}
        result=comparison(a,b)
        self.assertEqual(result['profit_delta'],50)
        self.assertEqual(result['wallet_delta'],-65)
        self.assertEqual(result['investment'],115)
        self.assertEqual(result['observed_delta']['cook_ticks'],-200)
        with self.assertRaises(AssertionError):comparison(a,{**b,'stove':'B2'})

    def test_invalid_upgrade_stove_and_level_are_rejected(self):
        for kwargs in [dict(upgrade='unknown'),dict(upgrade='basket',level=2),
                       dict(upgrade='hp',level=3),dict(stove='B3')]:
            with self.subTest(kwargs=kwargs):
                with self.assertRaises(ValueError):SingleUpgradePolicy(1,'idle',**kwargs)


if __name__=='__main__':unittest.main()
