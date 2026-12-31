"""Opt-in campaign rules. The contract tuning is copied before modification."""

import copy
import json
import math
from pathlib import Path
from .errors import BadInput

VERSION = "cho-noi-v2"
VERSION_V3 = "cho-noi-v3"
VERSION_V4 = "cho-noi-v4"
VERSION_V41 = "cho-noi-v4.1"
V4_RULESETS = (VERSION_V4, VERSION_V41)

FEATURES_FILES = {VERSION: "live-features.json", VERSION_V3: "live-features-v3.json",
                  VERSION_V4: "live-features-v4.json", VERSION_V41: "live-features-v41.json"}


def load_features(version=VERSION):
    name = FEATURES_FILES.get(version)
    if name is None:
        raise BadInput("Ruleset không được hỗ trợ: " + str(version))
    patch = json.loads(Path(__file__).with_name(name).read_text(encoding="utf-8"))
    if version != VERSION_V41:
        return patch
    result = load_features(VERSION_V4)
    def merge(target, overlay):
        for key, value in overlay.items():
            if isinstance(value, dict) and isinstance(target.get(key), dict):
                merge(target[key], value)
            else:
                target[key] = copy.deepcopy(value)
    merge(result, patch)
    result["vision"]["upgrades"] = copy.deepcopy(result["depth_v4"]["upgrades"]["catalog"])
    result["river_tide"] = json.loads(Path(__file__).with_name("high-tide.json").read_text(encoding="utf-8"))
    return result


def apply_vision(tuning, features):
    return _apply_vision_checked(tuning, features, VERSION)


def apply_ruleset(tuning, features):
    """Áp ruleset theo `features["ruleset_version"]` (bước 7): v3 -> `apply_v3`, còn lại -> `apply_vision`.

    Dùng chung cho live và headless để hai cửa vào không lệch nhau. `features` thiếu marker hoặc là v2
    đi đường cũ (`apply_vision`), nên mặc định vẫn là hành vi v2/contract.
    """
    if (features or {}).get("ruleset_version") in V4_RULESETS:
        return apply_v4(tuning, features)
    if (features or {}).get("ruleset_version") == VERSION_V3:
        return apply_v3(tuning, features)
    return apply_vision(tuning, features)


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
                   "tuning_overrides", "shop_extra", "customer_queue")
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


def _check_customer_types(types) -> None:
    """Kiểm `customer_types` mà ca tối (bước 5) đọc: `patience_s`/`eat_s`/`tip_rate`/`dish_pool`.

    Lỗi gõ dữ liệu phải ra `BadInput` lúc nạp thay vì `KeyError` giữa ca (bài học review bước 3/4).
    `id` là khóa tra cứu kiểu khách nên phải duy nhất; `dish_pool` phải thuộc ba nhóm luật biết.
    """
    if not isinstance(types, list) or not types:
        raise BadInput("customer_types phải là mảng không rỗng")
    seen = set()
    for entry in types:
        if not isinstance(entry, dict):
            raise BadInput(f"customer_types: mỗi kiểu phải là object (nhận {type(entry).__name__})")
        tid = entry.get("id")
        if not isinstance(tid, str) or not tid or tid in seen:
            raise BadInput(f"customer_types: id phải là chuỗi khác rỗng, không trùng (nhận {tid!r})")
        seen.add(tid)
        for key in ("patience_s", "eat_s", "tip_rate", "rep_on_served"):
            value = entry.get(key)
            if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
                raise BadInput(f"customer_types[{tid!r}].{key} phải là số hữu hạn không âm (nhận {value!r})")
        if entry["patience_s"] <= 0:
            raise BadInput(f"customer_types[{tid!r}].patience_s phải lớn hơn 0")
        if entry.get("dish_pool") not in ("fast", "favourite", "order"):
            raise BadInput(f"customer_types[{tid!r}].dish_pool phải là fast|favourite|order "
                           f"(nhận {entry.get('dish_pool')!r})")


def _check_quality_tiers(tiers) -> None:
    """Kiểm `quality_tiers` = mảng `[ngưỡng tươi, hệ số giá]` (US5.9), ngưỡng tính bằng điểm tươi."""
    if not isinstance(tiers, list) or not tiers:
        raise BadInput("quality_tiers phải là mảng không rỗng")
    for item in tiers:
        if not (isinstance(item, list) and len(item) == 2):
            raise BadInput(f"quality_tiers: mỗi mục phải là [ngưỡng, hệ số] (nhận {item!r})")
        threshold, mult = item
        if type(threshold) not in (int, float) or not math.isfinite(threshold) or threshold < 0:
            raise BadInput(f"quality_tiers: ngưỡng tươi phải là số hữu hạn không âm (nhận {threshold!r})")
        if type(mult) not in (int, float) or not math.isfinite(mult) or mult < 0:
            raise BadInput(f"quality_tiers: hệ số giá phải là số hữu hạn không âm (nhận {mult!r})")


def _check_customer_queue(queue) -> None:
    """Kiểm `customer_queue` (cap hàng chờ, plan bước 5 R1): `max_waiting` là số nguyên không âm."""
    value = queue.get("max_waiting")
    if type(value) is not int or value < 0:
        raise BadInput(f"customer_queue.max_waiting phải là số nguyên không âm (nhận {value!r})")


def _check_rep_rules(rules, quan) -> None:
    """Kiểm `rep_rules` mà ca tối (bước 6, US6.2/US6.3) đọc: nhịp khách và giá khách lẻ theo uy tín.

    `interval_floor_s` phải LỚN HƠN 0: nhịp khách dùng làm số chia của lịch đến (`% interval`), nên `0`
    làm nổ `ZeroDivisionError` giữa ca. Hai hệ số nhân bị chặn TRÊN vì `price_gain` lớn làm giá khách lẻ
    ÂM ở uy tín thấp (phục vụ khách thành trừ tiền) và `traffic_gain_s` lớn làm nhịp thành 0 tick (chia 0).

    Kiểm thêm HỆ QUẢ của `price_gain` chứ không chỉ dải số (review bước 6, MINOR-3): hệ số giá ở uy tín
    thấp nhất `1 + (reputation_min − reputation_initial) × price_gain` phải DƯƠNG. Đo được `price_gain`
    0.34 (gõ nhầm dễ từ 0.05) vẫn nằm trong `[0, 1]` nhưng cho giá món 40 = −1 ở uy tín 0.
    """
    for key in ("traffic_gain_s", "price_gain"):
        value = rules.get(key)
        if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
            raise BadInput(f"rep_rules.{key} phải là số hữu hạn không âm (nhận {value!r})")
    if rules["traffic_gain_s"] > 60:
        raise BadInput(f"rep_rules.traffic_gain_s phải ≤ 60 (nhận {rules['traffic_gain_s']!r})")
    if rules["price_gain"] > 1:
        raise BadInput(f"rep_rules.price_gain phải ≤ 1 (nhận {rules['price_gain']!r})")
    floor = rules.get("interval_floor_s")
    if type(floor) not in (int, float) or not math.isfinite(floor) or floor <= 0:
        raise BadInput(f"rep_rules.interval_floor_s phải là số hữu hạn lớn hơn 0 (nhận {floor!r})")
    rep_min, rep0 = quan.get("reputation_min"), quan.get("reputation_initial")
    if type(rep_min) not in (int, float) or type(rep0) not in (int, float):
        raise BadInput("tuning.quan thiếu reputation_min/reputation_initial để kiểm rep_rules")
    if 1 + (rep_min - rep0) * rules["price_gain"] <= 0:
        raise BadInput(f"rep_rules.price_gain làm giá khách lẻ âm ở uy tín thấp nhất "
                       f"({rep_min}): 1 + ({rep_min} − {rep0}) × {rules['price_gain']!r} ≤ 0")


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
    Bước 5 chép thêm `customer_types`, `quality_tiers` và `customer_queue` vào tuning: ca tối đọc kiểu
    khách (per-type thắng `tuning.quan` cho `patience_s`/`eat_s`/`tip_rate`), hệ số chất lượng món đã
    phục vụ (`fresh_avg_u`) và cap hàng chờ. Bước 6 chép `rep_rules` vào tuning (khối cấp cao nhất, như
    `commitments`/`market`): ca tối đọc `traffic_gain_s` (nhịp khách), `price_gain` (giá khách lẻ) và
    `interval_floor_s` (sàn nhịp) để uy tín thành tài nguyên thật (US6.2/US6.3). v2/contract không có
    khối này -> nhịp và giá như cũ.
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
    _check_customer_types(features["customer_types"])
    _check_quality_tiers(features["quality_tiers"])
    _check_customer_queue(features["customer_queue"])
    _check_rep_rules(features["rep_rules"], result["quan"])
    result["commitments"] = copy.deepcopy(features["commitments"])
    result["market"] = copy.deepcopy(features["market"])
    # Bước 6: luật uy tín (nhịp khách + giá khách lẻ). v2/contract không có `rep_rules` -> đường cũ.
    result["rep_rules"] = copy.deepcopy(features["rep_rules"])
    # Bước 5: ca tối đọc ba khối này — kiểu khách (per-type thắng tuning.quan), hệ số chất lượng món
    # đã phục vụ, và cap hàng chờ. v2/contract không có chúng nên đường cũ nguyên vẹn.
    result["customer_types"] = copy.deepcopy(features["customer_types"])
    result["quality_tiers"] = copy.deepcopy(features["quality_tiers"])
    result["customer_queue"] = copy.deepcopy(features["customer_queue"])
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


def apply_v4(tuning, features):
    """Load v4 independently: legacy appointments/traffic/market are never enabled."""
    try:
        return _apply_v4(tuning, features)
    except (KeyError, TypeError, ValueError, IndexError, AttributeError) as exc:
        raise BadInput("Malformed v4 features") from exc


def _apply_v4(tuning, features):
    from .sim.depth_v4 import validate_config
    result = _apply_vision_checked(tuning, features, features["ruleset_version"])
    if "vision" not in result:
        raise BadInput("v4 requires vision")
    layout = json.loads(Path(__file__).with_name("restaurant-layout.json").read_text(encoding="utf-8"))
    if features["ruleset_version"] == VERSION_V41:
        from .sim.river_v41 import validate_v41
        validate_v41(features)
        result["freshness"].update(copy.deepcopy(features["freshness_overrides"]))
        for dish, price in features["depth_v4"]["menu_prices"].items():
            result["menu"][dish]["price"] = price
        result["river_tide"] = copy.deepcopy(features["river_tide"])
    validate_config(features, result, layout)
    result["ruleset_version"] = features["ruleset_version"]
    result["depth_v4"] = copy.deepcopy(features["depth_v4"])
    result["restaurant_layout"] = layout
    result["shop"]["upgrades"] = copy.deepcopy(features["depth_v4"]["upgrades"]["catalog"])
    for key in ("fish_behavior", "strike"):
        result["gather"][key] = copy.deepcopy(features[key])
    result["gather"].update(features["gather_overrides"])
    return result
