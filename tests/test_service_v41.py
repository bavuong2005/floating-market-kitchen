"""Order/food conservation and physical serving guards for v4.1."""
import copy
import unittest

from chonoi.checkpoint import pack, unpack
from chonoi.contract import load_contract
from chonoi.errors import BadInput
from chonoi.ids import IdAllocator
from chonoi.inputs import InputState
from chonoi.rng import Streams
from chonoi.rulesets import VERSION_V41, apply_ruleset, load_features
from chonoi.sim.campaign_v4 import CampaignV4
from chonoi.sim.depth_v4 import quote_service, select_appointments


class FlexibleServiceTests(unittest.TestCase):
    def setUp(self):
        self.tuning = apply_ruleset(load_contract()["tuning"], load_features(VERSION_V41))

    def service(self, dish="ca_loc_nuong_trui", appointment=False, other=None):
        counts = {dish: 2}
        if other:
            counts[other] = 1
        stock = {}
        for name, count in counts.items():
            for kind, needed in self.tuning["menu"][name]["recipe"].items():
                stock[kind] = stock.get(kind, 0) + count * needed
        owner = CampaignV4("quan", self.tuning, {}, Streams(1), IdAllocator(), inventory=stock)
        if appointment:
            owner.appointments = select_appointments(owner.context, ["safe"], owner.cfg)
        owner.apply_command("landing.commit", {"servings": [{"dish": name, "count": count} for name, count in counts.items()],
                                               "sell": {}, "abandon_appointments": [], "empty_shift": None})
        service = owner.child
        for ticket in service.tickets:
            ticket.update(location="queued", arrival_tick=0, deadline_tick=3600)
            if ticket["kind"] == "appointment":
                ticket["on_time_end"] = 1200
        service.seat()
        return owner, service

    def tick(self, service, count):
        for _ in range(count):
            service.step(InputState([0, 0], {}, set()))

    def cook(self, service, ticket, stove="B1"):
        target = next(item for item in service.stoves if item["id"] == stove)
        service.pos = list(target["pos"])
        service.cook_ticket(stove, ticket["ref"])
        return target

    def hold(self, service, ticket, stove="B1"):
        target = self.cook(service, ticket, stove)
        self.tick(service, target["cook_ticks_left"])
        service.pos = list(target["pos"])
        service.interact_ticket()
        self.assertIsNotNone(service.hand)

    def approach(self, service, ticket):
        table = next(item for item in service.tables if item["id"] == ticket["table_id"])
        service.pos = [table["pos"][0]-1.3, table["pos"][1]]

    def assert_conserved(self, service):
        allocations = [iid for ticket in service.tickets for key in ("reserved_ids", "consumed_ids") for iid in ticket[key]]
        self.assertEqual(len(allocations), len(set(allocations)))
        physical = [dish for dish in [service.hand, *(stove["dish"] for stove in service.stoves), *service.counter["slots"]] if dish]
        self.assertEqual(len({dish["ticket_id"] for dish in physical}), len(physical))
        for dish in physical:
            ticket = next(ticket for ticket in service.tickets if ticket["id"] == dish["ticket_id"])
            self.assertEqual(dish["dish_id"], ticket["dish"])
            self.assertEqual(dish["customer_id"], ticket["customer_id"])
            self.assertEqual(ticket["status"], "pending")

    def test_any_matching_seated_order_can_receive_the_held_plate(self):
        owner, service = self.service()
        target, source = service.tickets
        raw_reserved = list(target["reserved_ids"])
        prepared_ids = list(source["reserved_ids"])
        self.hold(service, source)
        ready_at = service.hand["ready_at"]
        self.approach(service, target)
        self.assertEqual(service.interaction_hint()["kind"], "serve")
        self.assertEqual(service.interaction_hint()["ticket_id"], target["id"])
        self.assertEqual(len(service.snapshot()["serve_targets"]), 2)
        service.interact_ticket()
        self.assertIsNone(service.hand)
        self.assertEqual(target["status"], "served")
        self.assertEqual(target["consumed_ids"], prepared_ids)
        self.assertEqual(target["ready_at"], ready_at)
        self.assertEqual(source["reserved_ids"], raw_reserved)
        self.assertEqual(source["production"], "raw")
        self.assertNotIn("ready_at", source)
        self.assertGreater(owner.money, 0)
        self.assert_conserved(service)

    def test_swap_preserves_another_cooking_dish_for_the_remaining_order(self):
        owner, service = self.service()
        target, source = service.tickets
        self.hold(service, source)
        second = self.cook(service, target, "B2")
        original_ids = list(target["consumed_ids"])
        original_ticks = second["cook_ticks_left"]
        self.approach(service, target)
        service.interact_ticket()
        self.assertEqual(target["status"], "served")
        self.assertEqual(source["production"], "cooking")
        self.assertEqual(second["dish"]["ticket_id"], source["id"])
        self.assertEqual(source["consumed_ids"], original_ids)
        self.assertEqual(second["cook_ticks_left"], original_ticks)
        self.assert_conserved(service)
        self.tick(service, original_ticks)
        service.pos = list(second["pos"])
        service.interact_ticket()
        self.approach(service, source)
        service.interact_ticket()
        self.assertEqual(source["status"], "served")
        self.assertEqual(len([t for t in service.tickets if t["status"] == "served"]), 2)
        self.assert_conserved(service)

    def test_same_dish_order_is_required_and_hint_matches_rejection(self):
        owner, service = self.service(other="goi_bong_sung")
        source = service.tickets[0]
        wrong = next(t for t in service.tickets if t["dish"] != source["dish"])
        self.hold(service, source)
        self.approach(service, wrong)
        before = copy.deepcopy((service.hand, owner.balances(), wrong))
        self.assertEqual(service.interaction_hint()["kind"], "wrong_table")
        service.interact_ticket()
        self.assertEqual((service.hand, owner.balances(), wrong), before)
        self.assert_conserved(service)

    def test_matching_target_priority_prefers_appointment_then_deadline(self):
        owner, service = self.service("goi_bong_sung", appointment=True)
        appointment = next(t for t in service.tickets if t["kind"] == "appointment")
        regular = next(t for t in service.tickets if t["kind"] == "regular")
        regular["deadline_tick"] = 1400
        self.hold(service, regular)
        self.assertEqual(service.matching_tickets()[0], appointment)
        self.assertEqual(service.snapshot()["serve_targets"][0]["ticket_id"], appointment["id"])
        appointment["location"] = "queued"
        self.assertEqual(service.matching_tickets(), [regular])
        regular["deadline_tick"] = service.phase_tick
        self.assertEqual(service.matching_tickets(), [])

    def test_release_rescues_prepared_food_and_releases_raw_reservation(self):
        owner, service = self.service()
        recipient, source = service.tickets
        recipient_raw = list(recipient["reserved_ids"])
        self.hold(service, source)
        ready_at = service.hand["ready_at"]
        service.terminal(source, "released", "released")
        self.assertEqual(source["status"], "released")
        self.assertEqual(source["settlement"]["waste"], [])
        self.assertEqual(recipient["production"], "hand")
        self.assertEqual(service.hand["ticket_id"], recipient["id"])
        self.assertEqual(service.hand["ready_at"], ready_at)
        self.assertTrue(set(recipient_raw) <= {item["id"] for item in service.pool()})
        self.assert_conserved(service)
        self.approach(service, recipient)
        service.interact_ticket()
        self.assertEqual(recipient["status"], "served")
        money = owner.money
        self.tick(service, 480)
        self.assertEqual(owner.money, money)

    def test_expiry_rescues_food_in_each_physical_location_once(self):
        for location in ("cooking", "ready", "hand", "counter"):
            with self.subTest(location=location):
                owner, service = self.service()
                recipient, source = service.tickets
                stove = self.cook(service, source)
                if location != "cooking":
                    self.tick(service, stove["cook_ticks_left"])
                if location in ("hand", "counter"):
                    service.pos = list(stove["pos"])
                    service.interact_ticket()
                if location == "counter":
                    service.pos = list(service.counter["pos"])
                    service.interact_ticket()
                source["deadline_tick"] = service.phase_tick + 1
                self.tick(service, 1)
                self.assertEqual(source["status"], "missed")
                self.assertEqual(recipient["production"], location)
                self.assertEqual(source["settlement"]["waste"], [])
                self.assert_conserved(service)
                before = owner.balances()
                service.terminal(source, "missed", "deadline")
                self.assertEqual(owner.balances(), before)

    def test_last_matching_order_wastes_food_and_never_leaves_an_orphan(self):
        owner, service = self.service()
        first, second = service.tickets
        self.hold(service, second)
        service.terminal(first, "released", "released")
        service.terminal(second, "released", "released")
        self.assertIsNone(service.hand)
        self.assertEqual(second["production"], "wasted")
        self.assertEqual(second["settlement"]["waste"], ["hand"])
        self.assert_conserved(service)

    def test_roundtrip_after_reassignment_retains_shared_owner_and_food_age(self):
        owner, service = self.service()
        recipient, source = service.tickets
        self.hold(service, source)
        service.swap_production(source, recipient, "test")
        restored = unpack(pack(owner))
        self.assertIs(restored.child.owner, restored)
        self.assertEqual(restored.snapshot(), owner.snapshot())
        self.tick(restored.child, 61)
        self.tick(service, 61)
        self.assertEqual(restored.snapshot(), owner.snapshot())
        self.assert_conserved(restored.child)

    def test_delivery_on_wrong_floor_or_after_deadline_cannot_credit(self):
        owner, service = self.service()
        recipient, source = service.tickets
        self.hold(service, source)
        self.approach(service, recipient)
        recipient["deadline_tick"] = service.phase_tick
        before = owner.balances()
        service.interact_ticket()
        self.assertEqual(owner.balances(), before)
        self.assertIsNotNone(service.hand)
        service.pos = [0, 0]
        service.interact_ticket()
        self.assertEqual(owner.balances(), before)

    def test_appointment_late_quote_and_reputation_tips_are_explicit(self):
        cfg = self.tuning["depth_v4"]
        ticket = {"kind": "appointment", "dish": "goi_bong_sung", "day_price": 100,
                  "arrival_tick": 0, "deadline_tick": 2700, "on_time_end": 1200}
        timely = quote_service(cfg, ticket, 1199, 10000, 1199, rep_u=420)
        late = quote_service(cfg, ticket, 1200, 10000, 1200, rep_u=420)
        self.assertEqual(timely["rep_delta"], cfg["settlement"]["rep"]["on_time"])
        self.assertEqual(late["rep_delta"], 0)
        self.assertGreater(timely["credit"], late["credit"])
        ticket["kind"] = "regular"
        baseline = quote_service(cfg, ticket, 100, 10000, 100, rep_u=0)
        improved = quote_service(cfg, ticket, 100, 10000, 100, rep_u=420)
        self.assertGreater(improved["tip"], baseline["tip"])
        untipped = quote_service(cfg, ticket, 2000, 10000, 2000, rep_u=420)
        self.assertEqual(untipped["tip"], 0)


if __name__ == "__main__":
    unittest.main()
