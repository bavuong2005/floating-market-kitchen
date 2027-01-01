"""Capture real physically played states. Fixtures are for UI inspection, not human evidence."""
import json
from pathlib import Path
from chonoi.checkpoint import pack
from tools.balance_v41 import PhysicalPolicy

class CapturePolicy(PhysicalPolicy):
    def capture(self,name):
        path=Path('dist/qa/v41-fixtures')/(name+'.json')
        if not path.exists():
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text(json.dumps(pack(self.session)),encoding='utf-8')
    def command(self,command,data):
        if command=='morning.start':self.capture('morning-'+str(self.sim.day))
        if command=='landing.commit':
            self.capture('landing')
            self.capture('landing-'+str(self.sim.day))
        if command=='cook.start':self.capture('at-stove')
        if command=='shop.finish':self.capture('shop')
        result=super().command(command,data)
        if command=='morning.start':self.capture('river')
        if command=='cook.start':self.capture('cooking')
        if self.session.done:self.capture('finished')
        return result
    def step(self,*args,**kwargs):
        result=super().step(*args,**kwargs)
        if self.sim.phase=='quan' and self.child.hand:self.capture('hand')
        return result

if __name__=='__main__':
    bot=CapturePolicy(1,'mixed','cho-noi-v4.1')
    result=bot.run()
    print(json.dumps(result['summary'],ensure_ascii=False))
