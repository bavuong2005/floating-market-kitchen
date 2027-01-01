"""Paired five-day campaigns buying a single upgrade through canonical commands.

The bot has perfect observation. Results measure this policy, not human utility.
No inventory, money, clock, scenario, tuning or player state is modified.
"""
import argparse
from collections import Counter
import json
from pathlib import Path

from chonoi.errors import BadInput
from tools.balance_v41 import PhysicalPolicy, POLICIES

UPGRADES = ('basket','cooler','stove','seat','oxygen','hp')


class SingleUpgradePolicy(PhysicalPolicy):
    def __init__(self, seed, policy, upgrade=None, stove='B2', level=1):
        if upgrade is not None and upgrade not in UPGRADES:
            raise ValueError('unknown upgrade')
        if type(level) is not int or level not in (1,2) or level==2 and upgrade not in ('oxygen','hp'):
            raise ValueError('invalid target level')
        self.upgrade, self.target_level = upgrade, level
        self.observed, self.purchase_log = Counter(), []
        super().__init__(seed,policy,'cho-noi-v4.1',preferred_stove=stove)

    def collect(self, rows):
        super().collect(rows)
        for row in rows:
            name=row.get('name',row.get('event','')).removeprefix('v4_')
            data=row.get('data',{})
            if name=='cook_started':
                self.observed['cook_ticks']+=data['cook_ticks']
                self.observed['cooks']+=1
            if name=='monster_hit':
                self.observed['lost_items']+=len(data.get('lost',[]))
            if name=='ticket_settled':
                self.observed['served' if data['status']=='served' else 'unserved']+=1
                if data['status']=='served':
                    self.observed['raw_bp_sum']+=data.get('raw_bp',0)
                    if data.get('timing')=='late':self.observed['late']+=1

    def shop(self):
        bought=[]
        if self.upgrade and self.sim.day<self.sim.days:
            uid=self.upgrade
            current=self.sim.state.upgrades.get(uid,0)
            entry=next((e for e in self.sim.cfg['upgrades']['catalog'][uid] if e['level']==current+1),None)
            reserve=self.sim.cfg['finance']['maintenance'][self.sim.day]
            if current<self.target_level and entry and self.sim.money>=entry['price']+reserve:
                self.command('shop.buy',{'upgrade':uid})
                bought.append(uid)
                self.purchase_log.append(dict(day=self.sim.day,upgrade=uid,level=current+1,price=entry['price']))
        self.gates[str(self.sim.day)]['shop']=bought
        summary=self.sim.summary()
        self.command('shop.finish',{})
        return summary,bought


def run_one(seed,policy,upgrade,stove,level=1):
    bot=SingleUpgradePolicy(seed,policy,upgrade,stove,level)
    result=bot.run()
    assert not bot.errors
    return dict(seed=seed,policy=policy,stove=stove,upgrade=upgrade,target_level=level,
                achieved_level=bot.sim.state.upgrades.get(upgrade,0),purchases=bot.purchase_log,
                summary=result['summary'],ticks=result['ticks'],observed=dict(bot.observed),
                metrics=result['metrics'],errors=result['errors'])


def comparison(baseline,result):
    assert all(baseline[k]==result[k] for k in ('seed','policy','stove'))
    a,b=baseline['summary'],result['summary']
    return dict(seed=result['seed'],policy=result['policy'],stove=result['stove'],upgrade=result['upgrade'],
                target_level=result['target_level'],achieved_level=result['achieved_level'],
                purchased=bool(result['purchases']),investment=b['investments']-a['investments'],
                profit_delta=b['net_business']-a['net_business'],wallet_delta=b['bank_money']-a['bank_money'],
                rep_delta_u=b['rep_u']-a['rep_u'],
                observed_delta={k:result['observed'].get(k,0)-baseline['observed'].get(k,0)
                                for k in set(baseline['observed'])|set(result['observed'])})


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--seeds',default='1,7,42')
    p.add_argument('--policies',default='mixed')
    p.add_argument('--stoves',default='B1,B2')
    p.add_argument('--upgrades',default=','.join(UPGRADES))
    p.add_argument('--level',type=int,choices=(1,2),default=1)
    p.add_argument('--out',type=Path,required=True)
    args=p.parse_args()
    try:seeds=[int(seed) for seed in args.seeds.split(',')]
    except ValueError:p.error('seeds must be integers')
    policies,stoves,upgrades=(getattr(args,k).split(',') for k in ('policies','stoves','upgrades'))
    if set(policies)-set(POLICIES) or set(stoves)-{'B1','B2'} or set(upgrades)-set(UPGRADES):
        p.error('unknown policy, stove or upgrade')
    if args.level==2 and set(upgrades)-{'oxygen','hp'}:p.error('level 2 requires oxygen/hp only')
    data=dict(human_results=None,method='one upgrade type, earliest affordable purchase, next maintenance reserved',runs=[],pairs=[])
    args.out.parent.mkdir(parents=True,exist_ok=True)
    def save():args.out.write_text(json.dumps(data,ensure_ascii=False,indent=2,sort_keys=True)+'\n',encoding='utf-8')
    for seed in seeds:
        for policy in policies:
            for stove in stoves:
                try:
                    baseline=run_one(seed,policy,None,stove)
                    data['runs'].append(baseline);save()
                    for upgrade in upgrades:
                        result=run_one(seed,policy,upgrade,stove,args.level)
                        data['runs'].append(result)
                        pair=comparison(baseline,result);data['pairs'].append(pair)
                        save();print(json.dumps(pair,ensure_ascii=False),flush=True)
                except (AssertionError,BadInput) as exc:
                    data['error']=dict(seed=seed,policy=policy,stove=stove,message=repr(exc));save();raise


if __name__=='__main__':main()
