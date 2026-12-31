"""Matched integer economy fixtures; no claim about physical feasibility/fun."""
import copy
import json
from pathlib import Path

from chonoi.contract import load_contract
from chonoi.ids import IdAllocator
from chonoi.rng import Streams
from chonoi.rulesets import VERSION_V4,apply_ruleset,load_features
from chonoi.sim.depth_v4 import dock_receipt,open_context,plan_landing,quote_service


def run():
    tuning=apply_ruleset(load_contract()["tuning"],load_features(VERSION_V4))
    cfg=tuning["depth_v4"]
    output={"method":"Exact integer ledger quotes. Assumes timely warm delivery; movement and human effort unmeasured.","recipes":[],"fixtures":[]}
    for dish,recipe in sorted(tuning["menu"].items()):
        if not recipe["recipe"]:
            continue
        raw=sum(cfg["market"]["price"][kind]*n for kind,n in recipe["recipe"].items())
        ticket={"kind":"regular","day_price":recipe["price"],"arrival_tick":600,"deadline_tick":3300}
        warm=quote_service(cfg,ticket,700,10000,650)["credit"]
        aged=quote_service(cfg,ticket,3000,7000,1200)["credit"]
        output["recipes"].append({"dish":dish,"raw_sale":raw,"warm_credit":warm,"raw50_aged_credit":aged,
                                  "cook_ticks":int(recipe["cook_s"]*tuning["tick_hz"]),
                                  "upgraded_B1_ticks":max(1,int(recipe["cook_s"]*tuning["tick_hz"])*cfg["upgrades"]["stove"]["time_bp"]//cfg["precision"])})
    stock={"ca_linh":3,"ca_keo":2,"bong_dien_dien":1,"keo_neo":1}
    for featured in ("canh_chua_ca_loc","lau_ca_linh_dien_dien"):
        streams,ids=Streams(1),IdAllocator()
        context=open_context(tuning,4,None,streams,ids)
        # Controlled demand fixture, separate from the seed-based campaign trace.
        context["featured"]=featured
        context["caps"]=copy.deepcopy(cfg["campaign"]["days"]["4"]["caps"])
        context["caps"][featured]+=cfg["demand"]["extra_cap"]
        context["prices"]={dish:tuning["menu"][dish]["price"]*(cfg["demand"]["featured_bp"] if dish==featured else cfg["precision"])//cfg["precision"] for dish,cap in context["caps"].items() if cap}
        items=[{"id":ids.new("I"),"kind":kind,"fresh":100} for kind,n in stock.items() for _ in range(n)]
        receipt=dock_receipt(cfg,"docked",3600,items,{item["id"]:24000 for item in items},ids)
        fixture={"featured":featured,"plans":{}}
        for label,counts in (("A",{"lau_mam":1}),("B",{"lau_ca_linh_dien_dien":1,"ca_keo_nuong":1})):
            used={kind:sum(tuning["menu"][dish]["recipe"].get(kind,0)*n for dish,n in counts.items()) for kind in stock}
            payload={"servings":[{"dish":dish,"count":n} for dish,n in counts.items()],"sell":{kind:n-used[kind] for kind,n in stock.items()},"abandon_appointments":[],"empty_shift":None}
            plan=plan_landing(tuning,context,[],receipt,payload,streams,ids)
            assert plan["ok"]
            credit=sum(quote_service(cfg,t,t["arrival_tick"]+100,10000,t["arrival_tick"])["credit"] for t in plan["tickets"])
            fixture["plans"][label]={"cash":credit+plan["market_credit"],"market":plan["market_credit"],"servings":sum(counts.values()),"cook_ticks":sum(int(tuning["menu"][dish]["cook_s"]*tuning["tick_hz"])*n for dish,n in counts.items())}
        assert fixture["plans"]["A"]["cash"]==244
        assert fixture["plans"]["B"]["cash"]==(248 if featured=="lau_ca_linh_dien_dien" else 215)
        output["fixtures"].append(fixture)
    path=Path("docs/proof/gameplay-v4/economy.json")
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(output,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(output,ensure_ascii=False))


if __name__=="__main__":
    run()
