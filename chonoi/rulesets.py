"""Opt-in campaign rules. The contract tuning is copied before modification."""

import copy
import json
import math
from pathlib import Path
from .errors import BadInput

VERSION = "cho-noi-v2"
VERSION_V3 = "cho-noi-v3"

FEATURES_FILES = {VERSION: "live-features.json", VERSION_V3: "live-features-v3.json"}


def load_features(version=VERSION):
    return json.loads(Path(__file__).with_name(FEATURES_FILES[version]).read_text(encoding="utf-8"))


def apply_vision(tuning, features):
    return _apply_vision_checked(tuning, features, VERSION)


def _apply_vision_checked(tuning, features, expected_version):
    result = copy.deepcopy(tuning)
    config = features.get("vision")
    if not config:
        return result
    if features.get("ruleset_version") != expected_version:
        raise BadInput("ruleset_version không được hỗ trợ.")
    for key in ("menu_slots", "fish", "regions", "upgrades", "guests", "dialogue"):
        if key not in config:
            raise BadInput("Thiếu dữ liệu vision." + key)
    fish = config["fish"]
    for name in ("notice_radius", "warning_ticks", "dash_ticks", "rest_ticks", "calm_speed", "dash_speed"):
        value = fish.get(name)
        if type(value) not in (int, float) or not math.isfinite(value) or value <= 0:
            raise BadInput("Thông số hành vi cá phải lớn hơn 0: " + name)
    if not 1 <= config["menu_slots"] <= len(result["menu"]):
        raise BadInput("Số ô menu không hợp lệ.")
    for catalog in config["upgrades"].values():
        for level in catalog:
            if type(level.get("price")) is not int or level["price"] < 0:
                raise BadInput("Giá nâng cấp phải là số nguyên không âm.")
    for key in ("cooler", "stove", "fire", "quality"):
        if not isinstance(config.get(key), dict):
            raise BadInput("Thiếu dữ liệu vision." + key)
    if not 0 < config["cooler"]["decay_ratio"] <= 1 or config["cooler"]["slots"] < 1:
        raise BadInput("Thông số thùng lạnh không hợp lệ.")
    if not 0 < config["stove"]["time_ratio"] <= 1 or config["stove"]["id"] not in [s["id"] for s in result["quan"]["stoves"]]:
        raise BadInput("Thông số bếp nâng cấp không hợp lệ.")
    if config["fire"]["dish"] not in result["menu"] or not 0 < config["fire"]["fraction"] < 1:
        raise BadInput("Thông số canh lửa không hợp lệ.")
    result["vision"] = copy.deepcopy(config)
    result["vision"]["counter"] = copy.deepcopy(features.get("counter"))
    result["shop"]["upgrades"].update(copy.deepcopy(config["upgrades"]))
    result["gather"]["vision_fish"] = fish
    result["gather"]["fish_yield"] = dict.fromkeys(result["gather"]["fish_yield"], features["fish_per_catch"])
    return result


# Khối dữ liệu v3 mà bước 1 chỉ kiểm KIỂU (số còn tinh chỉnh sau playtest, spec:8).
_V3_DICT_BLOCKS = ("commitments", "fish_behavior", "strike", "market", "rep_rules",
                   "tuning_overrides", "shop_extra")
_V3_LIST_BLOCKS = ("customer_types", "quality_tiers")


def apply_v3(tuning, features):
    """Ruleset cho-noi-v3: giữ nguyên vision của v2 rồi chồng dữ liệu v3 (spec 005, US1.1/US1.7).

    Ở bước 1 các khối mới là dữ liệu trơ: chỉ kiểm kiểu rồi gắn vào tuning, chưa luật nào đọc.
    """
    result = _apply_vision_checked(tuning, features, VERSION_V3)
    for key in _V3_DICT_BLOCKS:
        if not isinstance(features.get(key), dict):
            raise BadInput("Thiếu hoặc sai kiểu dữ liệu v3." + key)
    for key in _V3_LIST_BLOCKS:
        if not isinstance(features.get(key), list):
            raise BadInput("Thiếu hoặc sai kiểu dữ liệu v3." + key)
    for mode, block in features.get("tuning_overrides", {}).items():
        result[mode].update(copy.deepcopy(block))
    result["shop"]["upgrades"].update(copy.deepcopy(features["shop_extra"]))
    result["ruleset_version"] = VERSION_V3
    return result


def is_v3(tuning) -> bool:
    return tuning.get("ruleset_version") == VERSION_V3
