"""Sổ đơn buổi sáng (spec 005, US2): bảng hẹn THUẦN HÀM theo (ngày, uy tín) và sổ cọc–phạt.

Bảng đơn KHÔNG dùng RNG: cùng `(day, reputation)` cho cùng bảng bất kể seed (US2.1, Clarifications
"nội dung đơn sinh bằng catalog"). Vì vậy tệp này không import `Streams` và không đọc giờ hệ thống.

Mọi số cân bằng (kích thước bảng, tỉ lệ cọc/phạt, hạng theo uy tín, catalog) đọc từ khối
`commitments` của `chonoi/live-features-v3.json` — không hard-code trong luật (AGENTS.md).

Cọc cộng vào ví ở `DaySim.accept_commitment` (bước 2); công/trượt là việc của ca tối (bước 5).

GHI CHÚ DỮ LIỆU (review bước 2, MINOR-2): với `board_size` 3 và thứ tự hạng cao trước, catalog hiện tại
chỉ để lộ `O1,O2,O3` ở Ngày 1 và `O4` không bao giờ lên bảng (bị các thẻ hạng 2 cùng Ngày 2 đẩy ra).
Đây là vấn đề CÂN BẰNG DỮ LIỆU cần playtest (`board_size`/catalog), KHÔNG phải lỗi luật — đừng sửa
thứ tự sắp xếp trong code để "chữa".
"""

import math

from ..errors import BadInput


def _tier(config, tier) -> dict:
    """Mục `commitments.tiers[tier-1]`; `tier` ngoài 1..len(tiers) là dữ liệu sai -> BadInput."""
    tiers = config["tiers"]
    if isinstance(tier, bool) or not isinstance(tier, int) or not 1 <= tier <= len(tiers):
        raise BadInput(f"commitments.catalog: tier không hợp lệ: {tier!r}")
    return tiers[tier - 1]


def tier_min_rep(config, tier) -> float:
    """Uy tín tối thiểu để thấy đơn hạng `tier` (1-based, khớp `commitments.tiers[tier-1]`)."""
    return _tier(config, tier)["min_reputation"]


def build_board(config, day, reputation, shrink=0) -> list:
    """Thẻ hợp lệ của Ngày, sắp theo `(-tier, id)` (hạng cao trước), cắt còn `board_size − shrink` (US2.1).

    Hợp lệ = `from_day ≤ day` VÀ uy tín đủ `tiers[tier-1].min_reputation`. Sắp hạng CAO trước để uy
    tín cao thật sự mở đơn tốt hơn (US6.1, AC#3); sắp tăng dần thì ba thẻ hạng 1 đầu catalog luôn chiếm
    hết bảng và uy tín không đổi được gì (plan bước 2, sửa ở `0fb9e84`).

    Thuần hàm: trả thẻ mới (dict chép), không sửa `config`, không RNG. Bảng có ít thẻ hợp lệ hơn
    `board_size` thì hiện ít hơn, không lỗi (US2.6).
    """
    cards = [dict(card) for card in config["catalog"]
             if card["from_day"] <= day and reputation >= tier_min_rep(config, card["tier"])]
    cards.sort(key=lambda card: (-card["tier"], card["id"]))
    return cards[:max(0, config["board_size"] - shrink)]


def make_commitment(config, card, menu) -> dict:
    """Thẻ đơn kèm sổ cọc–phạt (plan bước 2, quyết định 2).

    `payout = floor(giá món × tiers[tier].payout_mult)`, `deposit = floor(payout × deposit_ratio)`,
    `penalty = floor(payout × penalty_ratio)`; `status` khởi đầu `offered`.
    """
    dish = menu.get(card["dish"])
    if dish is None:
        raise BadInput(f"commitments.catalog: món không có trong menu: {card['dish']}")
    tier = _tier(config, card["tier"])
    payout = math.floor(dish["price"] * tier["payout_mult"])
    return {**card,
            "payout": payout,
            "deposit": math.floor(payout * config["deposit_ratio"]),
            "penalty": math.floor(payout * config["penalty_ratio"]),
            "status": "offered"}
