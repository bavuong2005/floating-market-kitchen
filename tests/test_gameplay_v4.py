"""V4 contracts. Legacy goldens are deliberately never regenerated here."""
import copy
import unittest

from chonoi.contract import load_contract
from chonoi.errors import BadInput
from chonoi.ids import IdAllocator
from chonoi.rng import Streams
from chonoi.rulesets import VERSION_V4, apply_ruleset, load_features
from chonoi.sim.depth_v4 import (dock_receipt, open_context, plan_landing,
                                  quote_service, raw_quality, select_appointments, strict_json)


class DepthFoundationTests(unittest.TestCase):
    def setUp(self):
        self.base = load_contract()["tuning"]
        self.features = load_features(VERSION_V4)
        self.tuning = apply_ruleset(self.base, self.features)
        self.cfg = self.tuning["depth_v4"]
        self.streams, self.ids = Streams(1), IdAllocator()
        self.context = open_context(self.tuning, 1, None, self.streams, self.ids)

    def stock_receipt(self, counts, tick=3600, reason="docked"):
        items = [{"id": self.ids.new("I"), "kind": kind, "fresh": 100} for kind, n in counts.items() for _ in range(n)]
        return dock_receipt(self.cfg, reason, tick, items, {item["id"]: 24000 for item in items}, self.ids)

    def payload(self, counts=None, sell=None, abandon=None, empty=None):
        return {"servings": [{"dish": dish, "count": n} for dish, n in (counts or {}).items()],
                "sell": sell or {}, "abandon_appointments": abandon or [], "empty_shift": empty}

    def plan(self, receipt, payload, appointments=()):
        return plan_landing(self.tuning, self.context, appointments, receipt, payload, self.streams, self.ids)

    def test_loader_preserves_legacy_input_and_excludes_legacy_mechanics(self):
        self.assertNotIn("depth_v4", self.base)
        self.assertEqual(self.tuning["gather"]["fish_yield"], dict.fromkeys(self.base["gather"]["fish_yield"], 1))
        self.assertEqual(self.tuning["shop"]["upgrades"]["seat"][0]["price"], 90)
        for key in ("commitments", "customer_types", "rep_rules", "market"):
            self.assertNotIn(key, self.tuning)
        self.assertNotIn("contract_book", self.tuning["shop"]["upgrades"])

    def test_featured_sequences_and_caps(self):
        expected = {1: [None, "canh_chua_ca_loc", "lau_ca_linh_dien_dien", "ca_keo_nuong", "lau_mam"],
                    7: [None, "ca_keo_nuong", "ca_loc_nuong_trui", "goi_bong_sung", "canh_chua_ca_loc"]}
        for seed, sequence in expected.items():
            streams, ids, previous, actual = Streams(seed), IdAllocator(), None, []
            for day in range(1, 6):
                context = open_context(self.tuning, day, previous, streams, ids)
                actual.append(context["featured"])
                self.assertEqual(context["budget"], [4, 5, 6, 6, 7][day-1])
                if previous:
                    self.assertNotEqual(previous, context["featured"])
                previous = context["featured"]
            self.assertEqual(actual, sequence)
            self.assertEqual(ids.new("A"), "A11")

    def test_selection_is_free_ordered_and_bounded(self):
        before = copy.deepcopy((self.context, self.streams.__dict__, self.ids.__dict__))
        for _ in range(100):
            chosen = select_appointments(self.context, ["opportunity"], self.cfg)
            self.assertEqual((chosen[0]["arrival_tick"], chosen[0]["table_id"]), (1800, "T1"))
        self.assertEqual(before, (self.context, self.streams.__dict__, self.ids.__dict__))
        for roles in (["safe", "opportunity"], ["safe", "safe"], ["O1"], [True]):
            with self.subTest(roles=roles), self.assertRaises(BadInput):
                select_appointments(self.context, roles, self.cfg)

    def test_market_boundaries_and_reasons(self):
        for tick, state, allowed in ((3599, "not_arrived", False), (3600, "open", True), (8999, "open", True), (9000, "departed", False)):
            for reason in ("docked", "time", "fainted"):
                receipt = self.stock_receipt({}, tick, reason)
                self.assertEqual(receipt["market_state"], state)
                self.assertEqual(receipt["can_sell"], allowed and reason == "docked")

    def test_manifest_f20_72_and_exclusive_ownership(self):
        receipt = self.stock_receipt({"ca_loc": 3, "bong_sung": 6, "ca_keo": 2})
        appointment = select_appointments(self.context, ["opportunity"], self.cfg)
        plan = self.plan(receipt, self.payload({"ca_loc_nuong_trui": 2, "goi_bong_sung": 1}, {"ca_loc": 1, "bong_sung": 4, "ca_keo": 2}), appointment)
        self.assertTrue(plan["ok"])
        self.assertEqual((plan["market_credit"], len(plan["sold_ids"]), len(plan["kept_ids"]), len(plan["tickets"])), (72, 7, 4, 3))
        reserved = [iid for ticket in plan["tickets"] for iid in ticket["reserved_ids"]]
        self.assertEqual(len(reserved), len(set(reserved)))
        self.assertFalse(set(reserved) & set(plan["sold_ids"]))
        self.assertEqual(plan["free_ids"], [])
        self.assertEqual(sorted(ticket["arrival_tick"] for ticket in plan["tickets"]), [600, 1800, 2700])

    def test_preview_100_times_does_not_touch_rng_ids_receipt(self):
        from chonoi.checkpoint import pack
        receipt = self.stock_receipt({"ca_loc": 2, "bong_sung": 4})
        payload = self.payload({"ca_loc_nuong_trui": 2, "goi_bong_sung": 1})
        before = pack((receipt, self.ids, self.streams))
        expected = self.plan(receipt, payload)
        for _ in range(100):
            result = self.plan(receipt, payload)
            self.assertEqual(result["tickets"], expected["tickets"])
        self.assertEqual(pack((receipt, self.ids, self.streams)), before)

    def test_no_automatic_sale_and_oldest_free_sold_first(self):
        receipt = self.stock_receipt({"ca_loc": 3})
        receipt["items"][0]["u"] = 7200
        payload = self.payload({"ca_loc_nuong_trui": 1})
        plan = self.plan(receipt, payload)
        self.assertEqual(len(plan["free_ids"]), 2)
        self.assertEqual(plan["market_credit"], 0)
        payload["sell"] = {"ca_loc": 1}
        plan = self.plan(receipt, payload)
        self.assertEqual(plan["sold_ids"], [receipt["items"][0]["id"]])
        self.assertNotIn(receipt["items"][0]["id"], plan["ownership"])

    def test_spoiled_not_sold_and_no_fractional_allocation(self):
        receipt = self.stock_receipt({"bong_sung": 2})
        receipt["items"][0]["u"] = 7199
        plan = self.plan(receipt, self.payload({"goi_bong_sung": 1}))
        self.assertFalse(plan["ok"])
        self.assertEqual(plan["shortages"], {"menu:goi_bong_sung:1": {"bong_sung": 1}})
        self.assertEqual(plan["ownership"], {})
        self.assertEqual(plan["free_ids"], [receipt["items"][1]["id"]])

    def test_invalid_manifest_does_not_mutate_arguments(self):
        from chonoi.checkpoint import pack
        receipt = self.stock_receipt({"ca_loc": 2})
        before = pack((receipt, self.ids, self.streams))
        for count in (True, 0, -1, 1.5, 3, "1"):
            with self.subTest(count=count), self.assertRaises(BadInput):
                self.plan(receipt, self.payload({"ca_loc_nuong_trui": count}))
        with self.assertRaises(BadInput):
            self.plan(receipt, self.payload({"ca_loc_nuong_trui": 2}, {"ca_loc": 1}))
        self.assertEqual(pack((receipt, self.ids, self.streams)), before)

    def test_empty_requires_explicit_recovery(self):
        receipt = self.stock_receipt({})
        with self.assertRaises(BadInput):
            self.plan(receipt, self.payload())
        plan = self.plan(receipt, self.payload(empty="porridge"))
        self.assertEqual(len(plan["tickets"]), 1)
        self.assertEqual(plan["tickets"][0]["ref"], "fallback:1")
        self.assertEqual(self.plan(receipt, self.payload(empty="close"))["tickets"], [])

    def test_raw_quality_exact_thresholds(self):
        for value, expected in ((21600,10000),(21599,8500),(16800,8500),(16799,7000),(12000,7000),(11999,5000),(7200,5000),(7199,0)):
            self.assertEqual(raw_quality(self.cfg, value), expected)

    def test_f20_integer_payments(self):
        def quote(kind, base, tick, raw, ready, flip=False):
            return quote_service(self.cfg, {"kind":kind,"day_price":base,"arrival_tick":1800,"deadline_tick":4500,"on_time_end":3000}, tick, raw, ready, flip)
        self.assertEqual(quote("regular",75,2000,10000,1900,True)["credit"], 88)
        self.assertEqual(quote("appointment",75,2000,10000,1900)["credit"], 93)
        late = quote("appointment",75,3000,8500,2280)
        self.assertEqual((late["credit"], late["rep_delta"]), (54,0))
        self.assertEqual(quote("walkup",70,2000,8500,1900)["credit"], 71)
        self.assertEqual(quote("regular",70,4000,7000,2200)["credit"], 31)
        with self.assertRaises(BadInput):
            quote("regular",75,4500,10000,4400)

    def test_cooked_boundaries_and_tip_inclusive_half(self):
        ticket = {"kind":"regular","day_price":100,"arrival_tick":0,"deadline_tick":3600}
        for age, bp in ((719,10000),(720,8500),(1799,8500),(1800,6500)):
            self.assertEqual(quote_service(self.cfg,ticket,1800,10000,1800-age)["cooked_bp"], bp)
        self.assertEqual(quote_service(self.cfg,ticket,1800,10000,1800)["tip"],10)
        self.assertEqual(quote_service(self.cfg,ticket,1801,10000,1801)["tip"],0)

    def test_strict_json(self):
        for text in ('{"a":1,"a":2}', '{"n":NaN}', '{"n":Infinity}', '{"n":1e999}', '{'):
            with self.subTest(text=text), self.assertRaises(BadInput):
                strict_json(text)

    def test_bad_config_is_rejected(self):
        mutations = [lambda c: c["campaign"]["days"]["1"]["caps"].update(goi_bong_sung=True),
                     lambda c: c["campaign"]["days"]["1"]["caps"].update(goi_bong_sung=0),
                     lambda c: c["schedule"].update(grid=[600]*7),
                     lambda c: c["schedule"].update(reserved_tables=["T1","T5"]),
                     lambda c: c["market"]["price"].update(ca_loc=float("nan")),
                     lambda c: c["quality"].update(raw=[[24000,10000],[7201,5000]]),
                     lambda c: c["upgrades"]["stove"].update(id="B3")]
        for mutate in mutations:
            f = copy.deepcopy(self.features)
            mutate(f["depth_v4"])
            with self.subTest(config=f["depth_v4"]), self.assertRaises(BadInput):
                apply_ruleset(self.base, f)


class DepthIntegrationTests(unittest.TestCase):
    def setUp(self):
        from chonoi.runner import Session
        from chonoi.inputs import InputState
        self.tuning = apply_ruleset(load_contract()["tuning"], load_features(VERSION_V4))
        self.Session, self.Input = Session, InputState
        self.serial = 0

    def session(self, mode="quan", stock=None, days=1, scenario=None):
        return self.Session(mode,self.tuning,scenario or ({"stock":stock or {}} if mode == "quan" else {}),1,days=days,contract_version="1.2")

    def command(self,sess,name,data,action=None,save=None):
        self.serial += 1
        return sess.command_v4({"action_id":action or f"test:{self.serial}","run_id":0,"expected_revision":sess.sim.revision if sess.sim.gate else None,"day":sess.sim.day,"command":name,"data":data},save=save)

    def land(self,sess,counts=None,empty=None):
        return self.command(sess,"landing.commit",{"servings":[{"dish":dish,"count":n} for dish,n in (counts or {}).items()],"sell":{},"abandon_appointments":[],"empty_shift":empty})

    def tick(self,sess,n=1,edges=()):
        for _ in range(n):
            sess.step(self.Input([0,0],{},set(edges)))

    def test_gate_step_rejected_before_outer_or_child_tick(self):
        from chonoi.checkpoint import pack
        sess = self.session("day")
        before = pack(sess)
        with self.assertRaises(BadInput):
            self.tick(sess)
        self.assertEqual(pack(sess),before)

    def test_gate_save_failure_has_no_publication_and_retry_is_exact(self):
        from chonoi.checkpoint import pack
        sess = self.session(stock={"ca_loc":2})
        payload = {"servings":[{"dish":"ca_loc_nuong_trui","count":2}],"sell":{},"abandon_appointments":[],"empty_shift":None}
        before = pack(sess)
        def fail(stage):
            self.assertIsNone(stage.sim.gate)
            raise OSError("disk failure")
        with self.assertRaises(OSError):
            self.command(sess,"landing.commit",payload,"same",fail)
        self.assertEqual(pack(sess),before)
        result = self.command(sess,"landing.commit",payload,"same")
        after = pack(sess)
        retry = sess.command_v4({"action_id":"same","run_id":0,"expected_revision":0,"day":1,"command":"landing.commit","data":payload})
        self.assertEqual(result,retry)
        self.assertEqual(pack(sess),after)
        with self.assertRaises(BadInput):
            self.command(sess,"landing.commit",{**payload,"empty_shift":"close"},"same")

    def test_checkpoint_shared_graph_and_rng_roundtrip(self):
        from chonoi.checkpoint import pack,unpack
        sess = self.session(stock={"ca_loc":1})
        self.land(sess,{"ca_loc_nuong_trui":1})
        restored = unpack(pack(sess))
        self.assertIs(restored.sim.child.owner,restored.sim)
        self.assertIs(restored.sim.ids,restored.sim.child.ids)
        self.assertIs(restored.sim.streams,restored.sim.child.rng)
        self.assertEqual(restored.snapshot(),sess.snapshot())
        self.tick(sess,10)
        self.tick(restored,10)
        self.assertEqual(restored.snapshot(),sess.snapshot())

    def test_future_ticket_consumes_once_and_arrival_does_not_reserve(self):
        sess = self.session(stock={"ca_loc":1})
        self.land(sess,{"ca_loc_nuong_trui":1})
        sess.sim.child.pos = [2,7]
        self.command(sess,"cook.start",{"stove":"B1","ticket":"menu:ca_loc_nuong_trui:1"})
        self.assertEqual(sess.sim.child.stock,[])
        self.tick(sess,600)
        ticket = sess.sim.child.tickets[0]
        self.assertEqual(ticket["location"],"seated")
        self.assertEqual(len(ticket["consumed_ids"]),1)
        self.assertEqual(ticket["reserved_ids"],[])
        with self.assertRaises(BadInput):
            self.command(sess,"cook.start",{"stove":"B2","ticket":ticket["ref"]})

    def test_cook_wrong_position_is_atomic(self):
        from chonoi.checkpoint import pack
        sess = self.session(stock={"ca_loc":1})
        self.land(sess,{"ca_loc_nuong_trui":1})
        before = pack(sess)
        with self.assertRaises(BadInput):
            self.command(sess,"cook.start",{"stove":"B1","ticket":"menu:ca_loc_nuong_trui:1"})
        self.assertEqual(before,pack(sess))

    def test_serve_credits_immediately_and_eating_never_credits_again(self):
        sess = self.session(stock={"ca_loc":1})
        self.land(sess,{"ca_loc_nuong_trui":1})
        sess.sim.child.pos = [2,7]
        self.command(sess,"cook.start",{"stove":"B1","ticket":"menu:ca_loc_nuong_trui:1"})
        self.tick(sess,600)
        self.tick(sess,edges={"interact"})
        self.assertIsNotNone(sess.sim.child.hand)
        ready = sess.sim.child.hand["ready_at"]
        ticket = sess.sim.child.tickets[0]
        table = next(tb for tb in sess.sim.child.tables if tb["id"] == ticket["table_id"])
        sess.sim.child.pos = [table["pos"][0]-1.3,table["pos"][1]]
        self.tick(sess,edges={"interact"})
        self.assertEqual(ticket["status"],"served")
        self.assertGreater(sess.sim.money,0)
        money = sess.sim.money
        self.tick(sess,480)
        self.assertEqual(sess.sim.money,money)
        self.assertIn(table["id"],sess.sim.child.dirty_tables)
        self.assertEqual(ticket["ready_at"],ready)

    def test_release_consumed_food_cleans_all_locations_once(self):
        sess = self.session(stock={"ca_loc":1})
        self.land(sess,{"ca_loc_nuong_trui":1})
        sess.sim.child.pos = [2,7]
        ref = sess.sim.child.tickets[0]["ref"]
        self.command(sess,"cook.start",{"stove":"B1","ticket":ref})
        self.command(sess,"ticket.release",{"ticket":ref},"release")
        self.assertEqual(sess.sim.child.stoves[0]["state"],"idle")
        self.assertEqual(sess.sim.child.tickets[0]["production"],"wasted")
        self.assertEqual(sess.sim.rep_u,295)
        self.command(sess,"ticket.release",{"ticket":ref},"release")
        self.assertEqual(sess.sim.rep_u,295)

    def test_cooler_cadence_120_ticks_is_60_units(self):
        sess = self.session(stock={"ca_loc":2,"bong_sung":4})
        sess.sim.state.active_upgrades["cooler"] = 1
        sess.sim.child.active_upgrades["cooler"] = 1
        self.land(sess,{"ca_loc_nuong_trui":2})
        before = dict(sess.sim.child._units)
        self.tick(sess,120)
        cooled = sess.sim.child.cooled_ids
        self.assertEqual(len(cooled),4)
        self.assertTrue(set(sess.sim.child.tickets[0]["reserved_ids"]) <= set(cooled))
        for iid,u in before.items():
            self.assertEqual(u-sess.sim.child._units[iid],60 if iid in cooled else 120)

    def test_spoil_replacement_does_not_steal_other_ticket_stock(self):
        sess = self.session(stock={"ca_loc":3})
        self.land(sess,{"ca_loc_nuong_trui":2})
        first,second = sess.sim.child.tickets
        bad, protected = first["reserved_ids"][0],second["reserved_ids"][0]
        sess.sim.child._units[bad] = 7200
        self.tick(sess)
        self.assertEqual(second["reserved_ids"],[protected])
        self.assertNotIn(bad,first["reserved_ids"])
        self.assertNotIn(protected,first["reserved_ids"])
        self.assertEqual(first["production"],"raw")

    def test_close_guard_and_zero_stock_recovery_five_days(self):
        sess = self.session("day",days=5)
        for day in range(1,6):
            self.command(sess,"morning.start",{"route":"shore","appointments":[]})
            self.tick(sess,edges={"interact"})
            self.land(sess,empty="close")
            self.tick(sess)
            self.assertEqual(sess.sim.gate,"shop")
            self.assertEqual(sess.sim.money,0)
            self.command(sess,"shop.finish",{})
        self.assertTrue(sess.done)
        self.assertEqual(sess.sim.days_completed,5)

    def test_close_cannot_skip_future_ticket(self):
        sess = self.session(stock={"ca_loc":1})
        self.land(sess,{"ca_loc_nuong_trui":1})
        with self.assertRaises(BadInput):
            self.command(sess,"service.close",{})
        self.command(sess,"ticket.release",{"ticket":sess.sim.child.tickets[0]["ref"]})
        self.command(sess,"service.close",{})
        self.assertTrue(sess.done)

    def test_pause_freezes_quality_and_production(self):
        sess = self.session(stock={"ca_loc":1})
        self.land(sess,{"ca_loc_nuong_trui":1})
        units = dict(sess.sim.child._units)
        self.tick(sess,edges={"pause"})
        self.tick(sess,120)
        self.assertEqual(sess.sim.child.phase_tick,0)
        self.assertEqual(units,sess.sim.child._units)

    def test_appointment_failure_caps_fee_and_never_reduces_gross(self):
        sess = self.session("day",scenario={"day":{"money":7,"earned":7}})
        self.command(sess,"morning.start",{"route":"shore","appointments":["safe"]})
        self.tick(sess,edges={"interact"})
        payload={"servings":[],"sell":{},"abandon_appointments":["safe"],"empty_shift":"close"}
        self.command(sess,"landing.commit",payload,"abandon")
        self.assertEqual((sess.sim.money,sess.sim.earned,sess.sim.rep_u),(0,7,280))
        self.command(sess,"landing.commit",payload,"abandon")
        self.tick(sess)
        self.assertEqual((sess.sim.money,sess.sim.earned,sess.sim.rep_u),(0,7,280))

    def test_regular_customer_never_uses_reserved_appointment_table(self):
        hold=[{"id":f"I{i}","kind":"bong_sung","fresh":100} for i in range(1,5)]
        sess=self.session("day",scenario={"gather":{"hold":hold}})
        self.command(sess,"morning.start",{"route":"shore","appointments":["safe"]})
        self.tick(sess,edges={"interact"})
        self.land(sess,{"goi_bong_sung":2})
        self.tick(sess,600)
        regular=next(t for t in sess.sim.child.tickets if t["kind"]=="regular")
        self.assertEqual(regular["table_id"],"T2")
        self.assertEqual(sess.sim.child.reserved_tables,["T1"])
        self.tick(sess,1200)
        appointment=next(t for t in sess.sim.child.tickets if t["kind"]=="appointment")
        self.assertEqual(appointment["table_id"],"T1")

    def walkup_fixture(self):
        # Advanced state fixture; not claimed as a supported CLI scenario/playthrough.
        sess=self.session(stock={"bong_sung":6})
        sess.sim.day=2
        sess.sim.context=open_context(self.tuning,2,None,sess.sim.streams,sess.sim.ids)
        self.land(sess,{"goi_bong_sung":1})
        self.tick(sess,4500)
        return sess

    def test_walkup_does_not_reserve_until_accepted_and_5099_boundary(self):
        sess=self.walkup_fixture()
        self.assertEqual(sess.sim.child.offer["status"],"offered")
        self.assertEqual(sess.sim.child.ownership(),{})
        self.tick(sess,599)
        self.command(sess,"walkup.respond",{"accept":True},"accept")
        walkup=sess.sim.child.tickets[-1]
        self.assertEqual((walkup["kind"],walkup["arrival_tick"],walkup["deadline_tick"]),("walkup",5099,7199))
        self.assertEqual(len(walkup["reserved_ids"]),2)
        self.command(sess,"walkup.respond",{"accept":True},"accept")
        self.assertEqual(len([t for t in sess.sim.child.tickets if t["kind"]=="walkup"]),1)

    def test_walkup_expires_at_5100_without_penalty(self):
        sess=self.walkup_fixture()
        before=(sess.sim.money,sess.sim.rep_u)
        self.tick(sess,600)
        with self.assertRaises(BadInput):
            self.command(sess,"walkup.respond",{"accept":True})
        self.assertEqual((sess.sim.money,sess.sim.rep_u),before)
        self.assertEqual(sess.sim.child.offer["status"],"expired")

    def test_walkup_rechecks_stock_without_changing_offer(self):
        sess=self.walkup_fixture()
        sess.sim.child.stock.clear();sess.sim.child._units.clear()
        with self.assertRaises(BadInput):
            self.command(sess,"walkup.respond",{"accept":True})
        self.assertEqual(sess.sim.child.offer["status"],"offered")

    def test_walkup_skip_creates_neither_rng_nor_offer_id(self):
        sess=self.session()
        sess.sim.day=2
        self.land(sess,empty="porridge")
        self.tick(sess,4500)
        self.assertNotIn("v4_walkup",sess.sim.streams._streams)
        self.assertNotIn("O",sess.sim.ids._next)
        self.assertEqual(sess.sim.child.offer["status"],"skipped")

    def test_shop_upgrade_effect_next_day_and_no_last_day_purchase(self):
        sess=self.session("day",days=2,scenario={"day":{"money":600,"earned":600}})
        self.command(sess,"morning.start",{"route":"shore","appointments":[]})
        self.tick(sess,edges={"interact"});self.land(sess,empty="close");self.tick(sess)
        self.command(sess,"shop.buy",{"upgrade":"seat"})
        self.assertEqual((sess.sim.money,sess.sim.earned),(510,600))
        self.assertNotIn("seat",sess.sim.state.active_upgrades)
        self.command(sess,"shop.finish",{})
        self.assertEqual(sess.sim.state.active_upgrades["seat"],1)
        self.command(sess,"morning.start",{"route":"shore","appointments":[]})
        self.tick(sess,edges={"interact"});self.land(sess,empty="close");self.tick(sess)
        with self.assertRaises(BadInput):
            self.command(sess,"shop.buy",{"upgrade":"basket"})

    def test_standalone_gather_discard(self):
        sess=self.session("gather",scenario={"hold":[{"id":"I1","kind":"ca_loc","fresh":100}]})
        self.command(sess,"inventory.discard",{"item_id":"I1"})
        self.assertEqual(sess.sim.hold,[])

    def test_shop_finish_retry_after_day_changes_returns_receipt(self):
        sess=self.session("day",days=2)
        self.command(sess,"morning.start",{"route":"shore","appointments":[]})
        self.tick(sess,edges={"interact"});self.land(sess,empty="close");self.tick(sess)
        envelope={"action_id":"finish","run_id":0,"day":1,"expected_revision":sess.sim.revision,"command":"shop.finish","data":{}}
        result=sess.command_v4(envelope)
        self.assertEqual(sess.sim.day,2)
        self.assertEqual(sess.command_v4(envelope),result)
        self.assertEqual(sess.sim.day,2)

    def test_count_three_is_three_real_tickets_and_recipes(self):
        sess=self.session(stock={"ca_keo":6})
        streams=Streams(7)
        sess.sim.context=open_context(self.tuning,2,None,streams,sess.sim.ids)
        sess.sim.day=2
        self.land(sess,{"ca_keo_nuong":3})
        self.assertEqual(len(sess.sim.child.tickets),3)
        self.assertEqual(len({t["id"] for t in sess.sim.child.tickets}),3)
        self.assertEqual(len({t["customer_id"] for t in sess.sim.child.tickets}),3)
        self.assertEqual(sum(len(t["reserved_ids"]) for t in sess.sim.child.tickets),6)

    def test_counter_transfers_preserve_ready_age_and_odd_tick_cooling_resume(self):
        from chonoi.checkpoint import pack,unpack
        sess=self.session(stock={"ca_loc":1,"bong_sung":4})
        self.land(sess,{"ca_loc_nuong_trui":1})
        sess.sim.child.pos=[2,7]
        self.command(sess,"cook.start",{"stove":"B1","ticket":"menu:ca_loc_nuong_trui:1"})
        self.tick(sess,360);self.tick(sess,edges={"interact"})
        ready=sess.sim.child.hand["ready_at"]
        sess.sim.child.pos=[4,6.2]
        self.tick(sess,edges={"interact"})
        self.assertEqual(sess.sim.child.counter["slots"][0]["ready_at"],ready)
        self.command(sess,"counter.take",{"slot":0})
        self.assertEqual(sess.sim.child.hand["ready_at"],ready)
        sess.sim.child.active_upgrades["cooler"]=1
        self.tick(sess,61)
        restored=unpack(pack(sess))
        self.tick(sess,59);self.tick(restored,59)
        self.assertEqual(sess.snapshot(),restored.snapshot())

    def test_two_appointments_shortage_then_abandon_first_releases_whole_recipe(self):
        from chonoi.sim.depth_v4 import plan_landing
        tuning=self.tuning
        cfg=tuning["depth_v4"]
        # Legal day-four demand context with both dishes competing for ca_loc.
        for seed in range(100):
            streams,ids,previous=Streams(seed),IdAllocator(),None
            for day in range(1,5):
                context=open_context(tuning,day,previous,streams,ids)
                previous=context["featured"]
            if context["featured"]=="canh_chua_ca_loc":
                break
        self.assertEqual(context["featured"],"canh_chua_ca_loc")
        appointments=select_appointments(context,["safe","opportunity"],cfg)
        items=[{"id":"I1","kind":"ca_loc"},{"id":"I2","kind":"bong_dien_dien"}]
        receipt=dock_receipt(cfg,"docked",3600,items,{"I1":24000,"I2":24000},ids)
        payload={"servings":[{"dish":"ca_loc_nuong_trui","count":1},{"dish":"canh_chua_ca_loc","count":1}],"sell":{},"abandon_appointments":[],"empty_shift":None}
        plan=plan_landing(tuning,context,appointments,receipt,payload,streams,ids)
        self.assertFalse(plan["ok"])
        self.assertIn("appointment:opportunity",plan["shortages"])
        payload["servings"]=[{"dish":"canh_chua_ca_loc","count":1}]
        payload["abandon_appointments"]=["safe"]
        plan=plan_landing(tuning,context,appointments,receipt,payload,streams,ids)
        self.assertTrue(plan["ok"])
        self.assertEqual(plan["tickets"][0]["ref"],"appointment:opportunity")
        self.assertEqual(plan["tickets"][0]["reserved_ids"],["I2","I1"])
        self.assertEqual(plan["tickets"][0]["table_id"],"T2")


if __name__ == "__main__":
    unittest.main()
