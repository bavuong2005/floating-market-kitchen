"""Chợ tan và thặng dư (spec 005, US4): bán nguyên liệu DƯ khi thuyền chợ ghé bến.

Thuần hàm: không RNG, không đọc giờ hệ thống. Cửa sổ và giá đọc từ khối `market` của
`chonoi/live-features-v3.json` (AGENTS.md: số cân bằng nằm trong dữ liệu, không hard-code trong luật).

- `market_open`: cửa sổ nửa mở `[arrival_ticks, departure_ticks)` — MỘT chỗ duy nhất định nghĩa vị từ
  này, dùng chung cho đường bán và snapshot (review bước 4, MINOR-1).
- `reserved_for`: phần giỏ bị đơn ĐÃ NHẬN giữ chỗ (`Σ recipe[dish][kind] × portions`).
- `sell_surplus`: chỉ bán `hold[kind] − reserved[kind]`, theo loại, thứ tự `sorted(kind)` (US4.3).
- `remove_sold`: bỏ phần đã bán khỏi giỏ; kho cá thể bỏ cá thể `id` nhỏ nhất trước (plan bước 4, R4).
"""

from ..ids import id_key


def market_open(phase_tick, market) -> bool:
    """Thuyền chợ đang ghé bến? Cửa sổ NỬA MỞ `[arrival_ticks, departure_ticks)` (US4.1/US4.4).

    Một chỗ duy nhất: `GatherSim._sell_market` (được bán) và `GatherSim._snapshot_v3` (`market.open`)
    cùng gọi hàm này, nên hai đường không thể lệch biên (review bước 4, MINOR-1).
    """
    return market["arrival_ticks"] <= phase_tick < market["departure_ticks"]


def reserved_for(commitments, menu) -> dict:
    """Giữ chỗ theo loại cho các đơn `accepted`; đơn `offered`/`declined` không giữ chỗ (US4.3).

    MỘT công thức cho mỗi đơn, KHÔNG nhân `portions` (review bước 5, MAJOR-3): ca tối chỉ tiêu một
    công thức nguyên liệu cho mỗi đơn hẹn (một khách đại diện cả đơn), nên giữ `recipe × portions`
    làm chợ không bán được phần thừa và hàng bị treo qua ca tối.
    """
    out = {}
    for c in commitments:
        if c.get("status") != "accepted":
            continue
        for kind, n in menu[c["dish"]]["recipe"].items():
            out[kind] = out.get(kind, 0) + n
    return out


def sell_surplus(hold, price, reserved) -> tuple:
    """Trả `(items_bán, tiền)`. Bán theo loại, thứ tự `sorted(kind)`; loại không có giá thì GIỮ lại."""
    counts = {}
    for item in hold:
        kind = item["kind"] if isinstance(item, dict) else item
        counts[kind] = counts.get(kind, 0) + 1
    sold, earned = {}, 0
    for kind in sorted(counts):
        n = max(0, counts[kind] - reserved.get(kind, 0))
        if n and kind in price:
            sold[kind] = n
            earned += n * price[kind]
    return sold, earned


def remove_sold(hold, sold) -> list:
    """Giỏ mới sau khi bỏ phần đã bán, GIỮ thứ tự của các món còn lại.

    Kho cá thể (v1.2): bỏ cá thể `id` nhỏ nhất của mỗi loại trước (`id_key`) để tất định (R4).
    Kho đếm (v1.0/v1.1): các món cùng loại như nhau, bỏ các lần xuất hiện đầu tiên.
    """
    if not sold:
        return list(hold)
    if hold and isinstance(hold[0], dict):
        drop = set()
        for kind, n in sorted(sold.items()):
            candidates = sorted((it for it in hold if it["kind"] == kind), key=lambda it: id_key(it["id"]))
            drop.update(it["id"] for it in candidates[:n])
        return [it for it in hold if it["id"] not in drop]
    remaining = dict(sold)
    kept = []
    for kind in hold:
        if remaining.get(kind, 0) > 0:
            remaining[kind] -= 1
        else:
            kept.append(kind)
    return kept
