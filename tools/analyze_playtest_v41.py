"""Summarize consented, anonymous human observations for A35 and A36.

CSV columns: participant,seed,new_player,day1_completed,first_catch,first_delivery,
help_count,voluntary_change,change_reason. Boolean values are 0 or 1.
The file is supplied by an observer. No simulated observations are generated.
"""
import argparse
import csv
import json
from pathlib import Path


def analyze(path):
    required = {"participant", "seed", "new_player", "day1_completed", "first_catch",
                "first_delivery", "help_count", "voluntary_change", "change_reason"}
    with Path(path).open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if set(reader.fieldnames or ()) != required:
            raise ValueError("CSV columns must match the documented observation schema")
        rows = list(reader)
    seen = set()
    for row in rows:
        key = row["participant"], int(row["seed"])
        if not key[0] or key in seen:
            raise ValueError("participant must be anonymous and unique within a seed")
        seen.add(key)
        for key in ("new_player", "day1_completed", "first_catch", "first_delivery", "voluntary_change"):
            if row[key] not in ("0", "1"):
                raise ValueError(f"{key} must be 0 or 1")
        if int(row["help_count"]) < 0:
            raise ValueError("help_count cannot be negative")
    # First observed seed per new participant avoids counting the second attempt
    # at the tutorial as another new-player observation. CSV preserves test order.
    first = {}
    for row in rows:
        if row["new_player"] == "1":
            first.setdefault(row["participant"], row)
    a35_success = sum(all(row[key] == "1" for key in ("day1_completed", "first_catch", "first_delivery"))
                      and int(row["help_count"]) == 0 for row in first.values())
    paired = {}
    for row in rows:
        paired.setdefault(row["participant"], {})[int(row["seed"])] = row
    # The seed-7 observation explicitly records a voluntary change and a reason.
    pairs = [p for p in paired.values() if 1 in p and 7 in p]
    a36_success = sum(p[7]["voluntary_change"] == "1" and bool(p[7]["change_reason"].strip()) for p in pairs)
    return {"source": str(path), "human_observations": len(rows),
            "A35": {"participants": len(first), "unaided_successes": a35_success,
                    "rate": a35_success / len(first) if first else None,
                    "target_rate": .8,
                    "status": "unverified" if not first else "met_in_sample" if a35_success / len(first) >= .8 else "below_target"},
            "A36": {"paired_participants": len(pairs), "voluntary_changes_with_reason": a36_success,
                    "first_eight_changes_with_reason": sum(p[7]["voluntary_change"] == "1" and bool(p[7]["change_reason"].strip()) for p in pairs[:8]),
                    "target": "at least 6 of 8 paired participants",
                    "status": "unverified" if len(pairs) < 8 else "met_in_sample" if a36_success / len(pairs) >= .75 else "below_target"}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv")
    parser.add_argument("--out")
    args = parser.parse_args()
    result = json.dumps(analyze(args.csv), ensure_ascii=False, indent=2) + "\n"
    if args.out:
        Path(args.out).write_text(result, encoding="utf-8")
    print(result, end="")


if __name__ == "__main__":
    main()
