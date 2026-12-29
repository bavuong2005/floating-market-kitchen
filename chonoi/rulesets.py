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
    name = FEATURES_FILES.get(version)
    if name is None:
        raise BadInput("Ruleset không được hỗ trợ: " + str(version))
    return json.loads(Path(__file__).with_name(name).read_text(encoding="utf-8"))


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


def _check_market(market) -> None:
    """Kiểm trường bên trong `market` mà bước 4 đọc (`arrival_ticks`, `departure_ticks`, `price`).

    Chỉ kiểm KIỂU/giá trị hợp lệ, không kiểm số cân bằng (playtest chốt, spec:8): dữ liệu gõ sai phải ra
    `BadInput` lúc nạp thay vì `KeyError` giữa ca (review bước 3, MINOR-3).
    """
    for key in ("arrival_ticks", "departure_ticks"):
        value = market.get(key)
        if type(value) is not int or value < 0:
            raise BadInput(f"market.{key} phải là số nguyên không âm (nhận {value!r})")
    if market["departure_ticks"] <= market["arrival_ticks"]:
        raise BadInput("market: departure_ticks phải sau arrival_ticks")
    price = market.get("price")
    if not isinstance(price, dict) or not price:
        raise BadInput("market.price phải là object không rỗng")
    for kind, value in price.items():
        if type(value) not in (int, float) or not math.isfinite(value) or value <= 0:
            raise BadInput(f"market.price.{kind} phải là số hữu hạn lớn hơn 0 (nhận {value!r})")


def _check_commitments(commitments) -> None:
    """Kiểm trường của `commitments` mà LUẬT đọc (bước 4 là bước đầu tiên đọc `portions`).

    `portions` phải là số nguyên dương: `0`/âm làm giữ chỗ sai (bán khống hàng đã hứa), số thực làm bán
    nửa con, thiếu khóa thì `KeyError` giữa ca (review bước 4, MINOR-2). Lỗi gõ dữ liệu phải ra `BadInput`
    lúc nạp, đúng lời hứa "exit 2 = đầu vào sai kiểm trước khi ghi đầu ra" của `headless.py`.
    """
    catalog = commitments.get("catalog")
    if not isinstance(catalog, list) or not catalog:
        raise BadInput("commitments.catalog phải là mảng không rỗng")
    for card in catalog:
        if not isinstance(card, dict):
            raise BadInput(f"commitments.catalog: thẻ phải là object (nhận {type(card).__name__})")
        portions = card.get("portions")
        if type(portions) is not int or portions < 1:
            raise BadInput(f"commitments.catalog[{card.get('id')!r}]: portions phải là số nguyên dương "
                           f"(nhận {portions!r})")


def apply_v3(tuning, features):
    """Ruleset cho-noi-v3: giữ nguyên vision của v2 rồi chồng dữ liệu v3 (spec 005, US1.1/US1.7).

    Bước 1 chỉ ÁP `tuning_overrides` (gather/quan) và `shop_extra` (catalog nâng cấp) — hai khối này
    CÓ đổi hành vi v3 (nhịp khách ca tối, oxy, uy tín khi khách bỏ đi, catalog shop), nên baseline v3
    khác baseline v2. Bước 2 chép thêm `commitments` vào tuning để `DaySim` dựng bảng đơn. Bước 3 chép
    `fish_behavior` + `strike` vào `tuning.gather` để `GatherSim` chạy `alert_fish_v3`/`_try_catch_v3`.
    Bước 4 chép `market` vào tuning (khối cấp cao nhất, như `commitments`): `DaySim._gather_tuning` đưa
    nó vào `tuning.gather` kèm tham chiếu sổ đơn (`market_commitments`) + menu (`market_menu`) để giữ chỗ
    được tính LÚC BÁN, nên `--mode gather` KHÔNG có chợ (chợ thuộc vòng Ngày).
    `_check_market`/`_check_commitments` kiểm trường bên trong hai khối này để lỗi gõ dữ liệu ra
    `BadInput` lúc nạp thay vì `KeyError` giữa ca (review bước 3 MINOR-3, review bước 4 MINOR-2).
    Các khối còn lại (`customer_types`, `quality_tiers`, `rep_rules`) chỉ kiểm kiểu rồi để đó, chưa luật
    nào đọc.
    """
    result = _apply_vision_checked(tuning, features, VERSION_V3)
    if "vision" not in result:
        # _apply_vision_checked trả sớm khi thiếu vision; với v3 điều đó làm runner.py:32,34 tắt
        # kho cá thể + độ tươi ÂM THẦM, nên phải chặn ở đây thay vì tin vào marker.
        raise BadInput("live-features-v3.json thiếu khối vision (US1.7).")
    for key in _V3_DICT_BLOCKS:
        if not isinstance(features.get(key), dict):
            raise BadInput(f"Thiếu hoặc sai kiểu dữ liệu v3: {key} (nhận {type(features.get(key)).__name__})")
    for key in _V3_LIST_BLOCKS:
        if not isinstance(features.get(key), list):
            raise BadInput(f"Thiếu hoặc sai kiểu dữ liệu v3: {key} (nhận {type(features.get(key)).__name__})")
    _check_market(features["market"])
    _check_commitments(features["commitments"])
    result["commitments"] = copy.deepcopy(features["commitments"])
    result["market"] = copy.deepcopy(features["market"])
    # Bước 3: `gather.py` đọc hai khối này khi v3 (`alert_fish_v3`, `_try_catch_v3`).
    result["gather"]["fish_behavior"] = copy.deepcopy(features["fish_behavior"])
    result["gather"]["strike"] = copy.deepcopy(features["strike"])
    for mode, block in features["tuning_overrides"].items():
        if mode not in ("gather", "quan"):
            raise BadInput(f"tuning_overrides có khóa mode lạ: {mode!r}")
        if not isinstance(block, dict):
            raise BadInput(f"tuning_overrides.{mode} phải là object (nhận {type(block).__name__})")
        result[mode].update(copy.deepcopy(block))
    for uid, catalog in features["shop_extra"].items():
        if uid in result["shop"]["upgrades"]:
            raise BadInput(f"shop_extra trùng id nâng cấp đã có: {uid!r}")
        if not isinstance(catalog, list):
            raise BadInput(f"shop_extra.{uid} phải là mảng cấp (nhận {type(catalog).__name__})")
        result["shop"]["upgrades"][uid] = copy.deepcopy(catalog)
    result["ruleset_version"] = VERSION_V3
    return result


def is_v3(tuning) -> bool:
    return tuning.get("ruleset_version") == VERSION_V3
