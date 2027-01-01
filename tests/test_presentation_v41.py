"""Live text accurately describes results without changing checkpoint data."""
import copy
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest

from chonoi.presentation_v41 import appointment_results, previous_result, result_view
from chonoi.contract import load_contract
from chonoi.live import LiveGame
from chonoi.rulesets import VERSION_V41, load_features

STORY = json.loads((Path(__file__).parents[1] / 'chonoi/presentation-v41.json').read_text(encoding='utf-8'))


class PresentationTests(unittest.TestCase):
    def test_v411_save_fingerprint_remains_compatible_and_state_view_is_read_only(self):
        # Captured from the delivered eedb532 Windows package with five days.
        expected='62b99bb0dc00f3818b52a6e1f0eaab996f67c8ee5affc57597e52f4e2e492e77'
        with tempfile.TemporaryDirectory() as folder:
            contract=load_contract()
            game=LiveGame('day',contract['tuning'],{},1,days=5,contract=contract,
                          features=load_features(VERSION_V41),save_path=Path(folder)/'campaign.json')
            self.assertEqual(game.save_store.rules_hash,expected)
            before=game.session.snapshot()
            state=json.loads(game.state_json())
            self.assertEqual(state['v41_results']['daily']['on_time'],0)
            self.assertEqual(game.session.snapshot(),before)

    def summary(self, profit=0, appointments=(), shortfall=0):
        return dict(daily_net_business=profit, appointments=list(appointments), daily_shortfall=shortfall)

    def sim(self, summary, day=1, history=()):
        return SimpleNamespace(summary=lambda:summary, history=list(history), day=day, days=5, mode='day')

    def test_result_counts_distinguish_timely_late_and_unknown_old_saves(self):
        summary=self.summary(appointments=[{'status':'served','timing':'on_time'},
            {'status':'served','timing':'late'},{'status':'served'},
            {'status':'missed'},{'status':'released'},{'status':'pending'}])
        before=copy.deepcopy(summary)
        self.assertEqual(appointment_results(summary),dict(on_time=1,late=1,unknown=1,missed=1,released=1))
        self.assertEqual(summary,before)

    def test_profit_loss_even_and_shortfall_have_truthful_previous_text(self):
        for profit,word in [(20,'lời 20'),(-20,'lỗ 20'),(0,'vừa đủ bù')]:
            with self.subTest(profit=profit):
                text=previous_result(self.summary(profit),STORY)['words']
                self.assertIn(word,text)
                self.assertNotIn('lời -',text)
        self.assertIn('thiếu tiền',previous_result(self.summary(-20,shortfall=20),STORY)['words'])

    def test_daily_reviews_distinguish_finances_and_appointment_outcomes(self):
        for profit,word in [(10,'lời 10'),(-10,'lỗ 10'),(0,'vừa đủ bù')]:
            _,lines=result_view(self.sim(self.summary(profit)),STORY)
            self.assertIn(word,lines[0]['words'])
            self.assertIn('không nhận lời hẹn',lines[1]['words'])
        for appointment,word in [({'status':'served','timing':'on_time'},'đúng giờ'),
                                 ({'status':'served','timing':'late'},'trễ'),
                                 ({'status':'missed'},'bị lỡ'),
                                 ({'status':'released'},'đã hủy'),
                                 ({'status':'served'},'mốc lưu cũ')]:
            with self.subTest(appointment=appointment):
                _,lines=result_view(self.sim(self.summary(appointments=[appointment])),STORY)
                self.assertIn(word,lines[1]['words'])

    def test_final_review_and_campaign_counts_do_not_duplicate_last_day(self):
        earlier=[self.summary(appointments=[{'status':'served','timing':'on_time'}]) for _ in range(4)]
        final=self.summary(0,[{'status':'served','timing':'late'}])
        before=copy.deepcopy((earlier,final))
        shop,lines=result_view(self.sim(final,5,earlier),STORY)
        finished,finished_lines=result_view(self.sim(final,5,earlier+[final]),STORY)
        self.assertEqual(shop,finished)
        self.assertEqual(shop['campaign']['on_time'],4)
        self.assertEqual(shop['campaign']['late'],1)
        self.assertEqual(shop['daily']['late'],1)
        self.assertEqual(lines,finished_lines)
        self.assertIn('Ngày cuối',lines[0]['words'])
        self.assertNotIn('ngày mai',lines[0]['words'])
        self.assertEqual((earlier,final),before)


if __name__=='__main__':
    unittest.main()
