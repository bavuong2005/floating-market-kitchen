"""Sinh fixture golden cho `contract`, `cho-noi-v2` và `cho-noi-v3`.

Golden là bằng chứng "contract/v2 không đổi một byte" (spec 005, US1). Fixture sinh từ
`git archive <commit>` chứ KHÔNG từ working tree, nên baseline là bằng chứng chứ không phải giả định.

Chạy từ thư mục gốc repo (chỉ dùng thư viện chuẩn):
    python3 tools/gen_golden.py                  # baseline mặc định f15bf94 (contract + v2)
    python3 tools/gen_golden.py --only day       # sinh lại riêng các ca mode day
    python3 tools/gen_golden.py --commit <hash>  # đổi baseline: commit riêng, message nêu rõ baseline mới
    python3 tools/gen_golden.py --v3             # golden cho-noi-v3 từ commit chứa code v3 (mặc định HEAD)

Golden v3 khoá hành vi v3 SAU KHI hành vi đó đã chốt (plan bước 2, R5): sinh nó từ commit có code v3
(ghi hash đầy đủ vào `v3/manifest.json`, không ghi "HEAD") để tái lập được. Bước sau đổi hành vi v3 thì
sinh lại với commit mới — đó là mục đích của nó, không phải "sửa test cho xanh".

Không bao giờ sinh lại golden để "làm test xanh": sửa luật, không sửa test.
"""

import argparse
import datetime
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_COMMIT = "f15bf94"
DEFAULT_OUT = "tests/fixtures/golden"
V2 = "cho-noi-v2"
V3 = "cho-noi-v3"

# Fixture phụ: đủ cho ca tối (quan có kho -> có khách) và ca day trọn Ngày.
DAY_STOCK = {"gather": {"hold": ["ca_loc", "ca_loc", "bong_sung", "bong_dien_dien"], "random_fish": False}}
QUAN_STOCK = {"items": {"ca_loc": 2, "bong_sung": 2, "bong_dien_dien": 2}}

# Ca golden v3 ĐƯỜNG THÀNH CÔNG (review toàn nhánh, MAJOR-4): lưới cũ chỉ phủ đường thất bại
# (0 `commitment_served`/`market_sold`/`fish_caught`/`paid`), nên hồi quy ở đường thành công không
# làm golden đỏ. Ca này đi qua CLI thật với `--scenario` + `--inputs`, phủ ĐỦ 5 sự kiện thành công:
#   - `fish_caught`: bắt cá `calm` ở tick 0 (cá fixture đứng yên, `random_fish: false`);
#   - `market_sold`: cập bến trong cửa sổ chợ `[arrival_ticks, departure_ticks)` bán thặng dư
#     (O1 giữ 2 bông súng, chợ bán 1 bông súng + 1 cá lóc dư — chợ tôn trọng phần giữ chỗ);
#   - `paid` + `served` (khách lẻ): C9 dựng sẵn `assigned` với món chín dựng sẵn -> bưng + giao -> trả tiền;
#   - `commitment_served` (đơn hẹn): nấu TRƯỚC `goi_bong_sung` cho O1 ở bếp bằng `interact` (auto-cook
#     nay truyền `base_price`), bưng, giao ở T1 -> phục vụ đúng hạn (`late: false`).
V3_DAY_SUCCESS_SCENARIO = {
    "gather": {
        "hold": ["bong_sung", "bong_sung", "bong_sung"],
        "fish": [{"id": "F1", "kind": "ca_loc", "pos": [2, 2.5]}],
        "random_fish": False,
        "player": {"pos": [2, 2.5]},
    },
    "quan": {
        "time_left_ticks": 10800,
        "random_customers": False,
        "customers": [
            {"id": "C9", "table_id": "T2", "dish_id": "chao_trang", "order_status": "assigned",
             "order_tick": 0},
        ],
        "stoves": [
            {"id": "B1", "state": "ready",
             "dish": {"order_id": "C9", "dish_id": "chao_trang", "base_price": 10}},
        ],
    },
    "day": {"commitments": {"accept": {"1": ["O1"]}}},
}
V3_DAY_SUCCESS_INPUTS = {
    "frames": [
        {"tick": 0, "catch": True},
        {"tick": 1, "catch": False, "move": [0.0, -1.0]},
        {"tick": 36, "move": [0.0, 0.0]},
        {"tick": 3630, "interact": True},
        {"tick": 3631, "interact": False, "move": [-0.894, 0.447]},
        {"tick": 3732, "move": [0.0, 0.0]},
        {"tick": 3733, "interact": True},
        {"tick": 3734, "interact": False, "move": [0.878, -0.479]},
        {"tick": 3923, "move": [0.0, 0.0]},
        {"tick": 3924, "interact": True},
        {"tick": 3925, "interact": False},
        {"tick": 4825, "move": [-0.878, 0.479]},
        {"tick": 5011, "move": [0.0, 0.0]},
        {"tick": 5012, "interact": True},
        {"tick": 5013, "interact": False},
        {"tick": 5284, "interact": True},
        {"tick": 5285, "interact": False, "move": [0.757, -0.653]},
        {"tick": 5421, "move": [0.0, 0.0]},
        {"tick": 5422, "interact": True},
        {"tick": 5423, "interact": False},
    ],
}

# (nhãn ruleset, mode, nhãn tệp, đối số headless KHÔNG gồm --out). Seed và snapshot-every ghim tường minh.
# `mode` là `--mode` thật; `nhãn tệp` cho phép nhiều ca cùng mode (vd. thêm ca `day` đường thành công).
CASES = [
    ("contract", "gather", "gather", ["--mode", "gather", "--seed", "1", "--ticks", "600", "--snapshot-every", "10"]),
    ("contract", "quan", "quan", ["--mode", "quan", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                                  "--inventory", "quan-stock.json"]),
    ("contract", "day", "day", ["--mode", "day", "--seed", "1", "--days", "1", "--ticks", "30000",
                                "--snapshot-every", "10", "--scenario", "day-stock.json"]),
    ("v2", "gather", "gather", ["--mode", "gather", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                                "--ruleset", V2]),
    ("v2", "quan", "quan", ["--mode", "quan", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                            "--ruleset", V2, "--inventory", "quan-stock.json"]),
    ("v2", "day", "day", ["--mode", "day", "--seed", "1", "--days", "1", "--ticks", "30000",
                          "--snapshot-every", "10", "--ruleset", V2, "--scenario", "day-stock.json"]),
]

# Golden v3: cùng bộ ca như v2 để khoá hành vi v3 của cả ba mode (bước 2 mở sổ đơn ở mode day),
# cộng MỘT ca `day` đường thành công (MAJOR-4) để lưới chống drift phủ cả đường thắng.
V3_CASES = [
    ("v3", "gather", "gather", ["--mode", "gather", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                                "--ruleset", V3]),
    ("v3", "quan", "quan", ["--mode", "quan", "--seed", "1", "--ticks", "600", "--snapshot-every", "10",
                            "--ruleset", V3, "--inventory", "quan-stock.json"]),
    ("v3", "day", "day", ["--mode", "day", "--seed", "1", "--days", "1", "--ticks", "30000",
                          "--snapshot-every", "10", "--ruleset", V3, "--scenario", "day-stock.json"]),
    ("v3", "day", "day-success", ["--mode", "day", "--seed", "1", "--days", "1", "--ticks", "30000",
                                  "--snapshot-every", "10", "--ruleset", V3,
                                  "--scenario", "v3-day-success-scenario.json",
                                  "--inputs", "v3-day-success-inputs.json"]),
]


def _write_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write("\n")


def _sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _extract_baseline(commit, work):
    """`git archive` -> zip -> giải nén: bản sao baseline đúng như commit, không kéo `.git`."""
    archive = work / "baseline.zip"
    subprocess.run(["git", "archive", "--format=zip", "-o", str(archive), commit],
                   cwd=str(ROOT), check=True)
    baseline = work / "baseline"
    with zipfile.ZipFile(archive) as zf:
        zf.extractall(baseline)
    if not (baseline / "game.contract.json").is_file():
        raise SystemExit(f"baseline {commit} thiếu game.contract.json")
    return baseline


def _run_case(baseline, out_dir, work, env, ruleset, mode, label, args):
    """Chạy một ca trong bản baseline rồi chép kết quả sang fixture bằng chế độ NHỊ PHÂN."""
    raw = work / f"{ruleset}-{label}.jsonl"
    cmd = [sys.executable, "-m", "chonoi.headless", *args, "--out", str(raw)]
    proc = subprocess.run(cmd, cwd=str(baseline), env=env, capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit(f"{ruleset}/{label}: headless exit {proc.returncode}\n{proc.stderr}")
    target = out_dir / ruleset / f"{label}.jsonl"
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(raw, target)  # copyfile: giữ nguyên newline/BOM trên Windows
    return {"file": f"{ruleset}/{label}.jsonl", "mode": mode, "ruleset": ruleset,
            "args": list(args), "sha256": _sha256(target), "bytes": target.stat().st_size}


def _head_commit() -> str:
    """Hash đầy đủ của HEAD — golden v3 ghi hash thật, không ghi 'HEAD' (phải tái lập được)."""
    proc = subprocess.run(["git", "rev-parse", "HEAD"], cwd=str(ROOT), check=True,
                          capture_output=True, text=True)
    return proc.stdout.strip()


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="gen_golden", description="Sinh fixture golden từ một commit nền.")
    p.add_argument("--commit", default=None,
                   help=f"commit nền (mặc định {DEFAULT_COMMIT}; với --v3 là HEAD)")
    p.add_argument("--out", default=DEFAULT_OUT)
    p.add_argument("--only", choices=("gather", "quan", "day"))
    p.add_argument("--v3", action="store_true", help="sinh golden cho-noi-v3 vào <out>/v3/manifest.json")
    a = p.parse_args(argv)
    commit = a.commit or (_head_commit() if a.v3 else DEFAULT_COMMIT)
    case_defs = V3_CASES if a.v3 else CASES
    out_dir = Path(a.out) if os.path.isabs(a.out) else ROOT / a.out
    manifest_path = out_dir / ("v3/manifest.json" if a.v3 else "manifest.json")
    selected = [c for c in case_defs if a.only is None or c[1] == a.only]
    # Không để CHONOI_CONTRACT lọt vào tiến trình con: nếu không, golden sinh bằng contract khác.
    env = {k: v for k, v in os.environ.items() if k != "CHONOI_CONTRACT"}
    work = Path(tempfile.mkdtemp(prefix="gen-golden-"))
    try:
        baseline = _extract_baseline(commit, work)
        _write_json(out_dir / "day-stock.json", DAY_STOCK)
        _write_json(out_dir / "quan-stock.json", QUAN_STOCK)
        _write_json(out_dir / "v3-day-success-scenario.json", V3_DAY_SUCCESS_SCENARIO)
        _write_json(out_dir / "v3-day-success-inputs.json", V3_DAY_SUCCESS_INPUTS)
        for name in ("day-stock.json", "quan-stock.json",
                     "v3-day-success-scenario.json", "v3-day-success-inputs.json"):
            shutil.copyfile(out_dir / name, baseline / name)
        entries = [_run_case(baseline, out_dir, work, env, *case) for case in selected]
        cases = entries
        if a.only and manifest_path.is_file():
            old = json.loads(manifest_path.read_text(encoding="utf-8"))
            if old.get("commit") == commit:
                cases = [c for c in old.get("cases", []) if c["mode"] != a.only] + entries
        cases.sort(key=lambda c: (c["ruleset"], c["mode"]))
        manifest = {"commit": commit,
                    "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
                    "cases": cases}
        _write_json(manifest_path, manifest)
        for c in cases:
            print(f"{c['file']:<24} {c['bytes']:>9} byte  {c['sha256']}")
        print(f"manifest: {manifest_path}  (commit {commit}, {len(cases)} ca)")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
