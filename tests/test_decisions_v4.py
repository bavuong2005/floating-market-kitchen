import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest

from chonoi.headless import main
from chonoi.decisions_v4 import load_decisions
from chonoi.contract import load_contract
from chonoi.rulesets import VERSION_V4,apply_ruleset,load_features
from chonoi.errors import BadInput


class DecisionsV4Tests(unittest.TestCase):
    def invoke(self,*args):
        with contextlib.redirect_stderr(io.StringIO()):
            return main(list(args))

    def test_all_modes_deterministic(self):
        with tempfile.TemporaryDirectory() as directory:
            for mode in ("gather","quan","day"):
                a,b=Path(directory)/"a.jsonl",Path(directory)/"b.jsonl"
                for path in (a,b):
                    self.assertEqual(self.invoke("--mode",mode,"--ruleset",VERSION_V4,"--seed","7","--ticks","600","--out",str(path)),0)
                self.assertEqual(a.read_bytes(),b.read_bytes())

    def test_gate_resolves_after_last_budget_tick(self):
        with tempfile.TemporaryDirectory() as directory:
            out=Path(directory)/"out.jsonl";inp=Path(directory)/"input.json";dec=Path(directory)/"dec.json"
            inp.write_text(json.dumps({"frames":[{"tick":0,"interact":True}]}))
            dec.write_text(json.dumps({"version":1,"gates":{"1":{"landing":{"servings":[],"sell":{},"abandon_appointments":[],"empty_shift":"close"}}},"runtime":[]}))
            self.assertEqual(self.invoke("--mode","day","--ruleset",VERSION_V4,"--seed","1","--ticks","1","--out",str(out),"--inputs",str(inp),"--decisions",str(dec)),0)
            rows=[json.loads(line) for line in out.read_text(encoding="utf-8").splitlines()]
            snap=next(row for row in reversed(rows) if row["type"]=="snapshot")
            self.assertIsNone(snap["depth_v4"]["gate"])
            self.assertTrue(snap["depth_v4"]["manifest"]["empty_shift"]=="close")
            self.assertEqual((snap["phase_tick"],snap["sim_tick"]),(0,1))

    def test_explicit_invalid_gate_is_exit2_without_fallback(self):
        with tempfile.TemporaryDirectory() as directory:
            out=Path(directory)/"out.jsonl";dec=Path(directory)/"dec.json"
            dec.write_text(json.dumps({"version":1,"gates":{"1":{"landing":{"servings":[{"dish":"ca_loc_nuong_trui","count":1}],"sell":{},"abandon_appointments":[],"empty_shift":None}}},"runtime":[]}))
            self.assertEqual(self.invoke("--mode","quan","--ruleset",VERSION_V4,"--seed","1","--ticks","0","--out",str(out),"--decisions",str(dec)),2)
            rows=[json.loads(line) for line in out.read_text(encoding="utf-8").splitlines()]
            self.assertEqual(rows[-1]["reason"],"invalid_command")
            self.assertTrue(any(row.get("name")=="v4_command_rejected" for row in rows))

    def test_structural_errors_rejected_before_output(self):
        with tempfile.TemporaryDirectory() as directory:
            out=Path(directory)/"out.jsonl";dec=Path(directory)/"dec.json"
            dec.write_text('{"version":1,"version":1,"gates":{},"runtime":[]}')
            self.assertEqual(self.invoke("--mode","quan","--ruleset",VERSION_V4,"--seed","1","--ticks","1","--out",str(out),"--decisions",str(dec)),2)
            self.assertFalse(out.exists())
            self.assertEqual(self.invoke("--mode","quan","--seed","1","--ticks","1","--out",str(out),"--decisions",str(dec)),2)
            self.assertFalse(out.exists())

    def test_skipped_phase_runtime_is_invalid_but_future_tick_limit_is_valid(self):
        with tempfile.TemporaryDirectory() as directory:
            out=Path(directory)/"out.jsonl";dec=Path(directory)/"dec.json";inp=Path(directory)/"input.json"
            inp.write_text(json.dumps({"frames":[{"tick":0,"interact":True}]}))
            data={"version":1,"gates":{},"runtime":[{"id":"future","day":1,"phase":"gather","phase_tick":10,"command":"inventory.discard","data":{"item_id":"I1"}}]}
            dec.write_text(json.dumps(data))
            common=["--mode","day","--ruleset",VERSION_V4,"--seed","1","--ticks","1","--out",str(out),"--decisions",str(dec)]
            self.assertEqual(self.invoke(*common),0)
            self.assertEqual(self.invoke(*common,"--inputs",str(inp)),2)

    def test_v4_scenario_cannot_inject_legacy_orders_or_precision(self):
        with tempfile.TemporaryDirectory() as directory:
            out=Path(directory)/"out.jsonl";scenario=Path(directory)/"scenario.json"
            for block in ({"quan":{"random_customers":False}},{"quan":{"hand":{"dish_id":"chao_trang"}}},{"day":{"day_plan":[]}},{"day":{"reputation":3.001}}):
                scenario.write_text(json.dumps(block))
                self.assertEqual(self.invoke("--mode","day","--ruleset",VERSION_V4,"--seed","1","--ticks","1","--out",str(out),"--scenario",str(scenario)),2)
                self.assertFalse(out.exists())


if __name__=="__main__":
    unittest.main()
