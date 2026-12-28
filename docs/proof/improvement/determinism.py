import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

proof = Path(__file__).parent
results = []
with tempfile.TemporaryDirectory() as tmp:
    for ruleset in ("contract", "cho-noi-v2"):
        for mode in ("gather", "quan", "day"):
            paths = [Path(tmp) / f"{i}.jsonl" for i in range(2)]
            for out in paths:
                subprocess.run([sys.executable, "-m", "chonoi.headless", "--mode", mode,
                                "--ruleset", ruleset, "--seed", "7", "--ticks", "600",
                                "--out", str(out)], check=True)
            first = paths[0].read_bytes()
            assert first == paths[1].read_bytes()
            results.append({"ruleset": ruleset, "mode": mode, "bytes": len(first),
                            "sha256": hashlib.sha256(first).hexdigest()})
baseline = proof / "baseline/v2-day.jsonl"
current = proof / "phase-5/v2-day.jsonl"
assert baseline.read_bytes() == current.read_bytes()
(proof / "phase-5/determinism.json").write_text(json.dumps(results, indent=2))
print("PASS: six ruleset/mode pairs and v2 campaign baseline")
