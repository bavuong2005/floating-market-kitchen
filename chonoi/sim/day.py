"""Vòng Ngày `--mode day` (Test Contract v1.1, đề §2, §4.3–4.5). TV6, T243; v1.2 T330–T331.

Máy trạng thái pha: gather --gather_end--> quan --quan_end--> shop --shop_end--> (days_completed+1)
--> gather (Ngày kế) | kết thúc (reason `days_complete`).

- Đầu Ngày: `day_start {}` → `day_plan {dishes, ingredients}` → `phase_start {}` (pha gather).
- Sim con kết thúc: event kết thúc mang PHA CŨ; dựng pha mới và phát `phase_start` CÙNG tick
  (kể cả ngất: kho rỗng). Pha mới chạy gameplay từ bước sau. Runner ghi snapshot đổi pha với `phase_tick:0`.
- Kho bàn giao gather → quan trong bộ nhớ (`GatherSim.inventory_items()` — đếm v1.0/v1.1; cá thể v1.2 khi TV2 sẵn).
  Cùng tick chuyển pha: không gọi `child.step` → không hao thêm; quán chạy từ bước sau (T330).
- v1.2 (T331): id tăng xuyên Ngày; Ngày 1 giữ id mẫu `gather.hold`; Ngày kế cấp id mới (kind/fresh ban đầu);
  Shop `stock` cá thể không hao.
- Giữ qua Ngày: money, earned, uy tín, cấp. Mỗi Ngày dựng GatherSim/QuanSim mới từ mẫu scenario;
  oxy/Máu đầy theo `active_upgrades` (áp các trường của mục cấp lên bản sao `tuning.gather`), giỏ mới,
  kho dư bỏ sau Shop.
- v3 (US2): đầu Ngày dựng bảng đơn THUẦN HÀM theo `(ngày, uy tín)` (`sim/commitments.py`); nhận đơn
  cộng cọc vào CẢ `money` và `earned`; đơn không nhận thành `declined` khi xuống sông, không phạt.
  Id chọn tay rơi khỏi bảng vì uy tín runtime tụt -> `commitment_skipped`, KHÔNG ném lỗi giữa lượt.
- Một `Streams` và một `IdAllocator` cho cả lượt chạy (GIẢ ĐỊNH, spec Clarifications).

Gọi GatherSim/QuanSim CHỈ qua giao diện hiện có (tuning, scenario, streams, ids[, inventory]). Nếu sim con
có tham số ngữ cảnh Ngày (T246 của TV2: `day`, `active_upgrades`; T230 của TV3: `plan_dishes`) thì truyền
qua `_kwargs_for`; chưa có thì dùng đường dự phòng bằng dữ liệu (bản sao tuning đã lọc).
"""

import copy
import inspect

from ..errors import BadInput
from ..rulesets import VERSION_V3
from .commitments import build_board, make_commitment
from .gather import GatherSim
from .quan import QuanSim
from .shop import ShopSim, upgrade_entry

UPGRADE_META_KEYS = ("level", "price")


def plan_ingredients(menu, dishes) -> dict:
    """ingredients = Σ công thức × số suất, theo thứ tự món rồi thứ tự công thức (khớp dòng mẫu đề §4.4)."""
    out = {}
    for dish_id, n in dishes.items():
        if dish_id not in menu:
            raise BadInput(f"day_plan: món không có trong menu: {dish_id}")
        for kind, q in menu[dish_id]["recipe"].items():
            out[kind] = out.get(kind, 0) + q * n
    return out


def missing_day_keys(tuning) -> list:
    """Khóa contract v1.1 mà mode day cần (của TV1, T210). Rỗng = đủ."""
    miss = []
    if not isinstance(tuning.get("day_plan"), list):
        miss.append("tuning.day_plan")
    shop = tuning.get("shop")
    if not isinstance(shop, dict):
        miss.append("tuning.shop")
    else:
        if "max_ticks" not in shop:
            miss.append("tuning.shop.max_ticks")
        if not isinstance(shop.get("upgrades"), dict):
            miss.append("tuning.shop.upgrades")
    return miss


def _kwargs_for(cls, **candidates) -> dict:
    params = inspect.signature(cls.__init__).parameters
    return {k: v for k, v in candidates.items() if k in params}


class DayState:
    def __init__(self, tuning, block):
        self.money = block.get("money", 0)
        self.earned = block.get("earned", 0)
        self.reputation = block.get("reputation", tuning["quan"]["reputation_initial"])
        self.upgrades = dict(block.get("upgrades", {}))
        self.active_upgrades = {}
        self.days_completed = 0


class DaySim:
    mode = "day"
    # Thuộc tính LỚP: hồ sơ checkpoint cũ (chưa có khóa này) vẫn đọc được, không AttributeError.
    ruleset_version = None

    def __init__(self, tuning, scenario, streams, ids, days=1, version=None):
        miss = missing_day_keys(tuning)
        if miss:
            raise BadInput(f"contract chưa có khóa {', '.join(miss)} (chờ TV1)")
        self.tuning = tuning
        self.ruleset_version = tuning.get("ruleset_version")
        self.streams = streams
        self.ids = ids
        self.days = days
        self.version = version
        self.tpl_gather = scenario.get("gather", {})
        self.tpl_quan = scenario.get("quan", {})
        block = scenario.get("day", {})
        self.state = DayState(tuning, block)
        self.plan_override = {p["day"]: p for p in block.get("day_plan", [])}
        self.day = 0
        self.day_plan = None
        self.phase = None
        self.child = None
        self.done = False
        self.reason = None
        self.phase_changed = False
        # Sổ đơn (v3, US2): v2/contract không có `tuning.commitments` -> cfg None -> bảng rỗng, không sự kiện.
        self.commitments_cfg = tuning.get("commitments")
        self.board = []
        self.commitments = []
        ov = block.get("commitments")
        # Override theo Ngày: {"1": ["O1"], "2": ["O5"]} (review bước 2, MAJOR-1). Không khai Ngày nào thì
        # Ngày đó rơi xuống `auto_accept`; khai mảng rỗng thì Ngày đó KHÔNG nhận đơn nào.
        self.accept_override = dict(ov.get("accept") or {}) if isinstance(ov, dict) else {}
        self._pending = []
        self._start_day(1, self._pending)  # sự kiện tick 0, runner lấy qua initial_events()

    # --- giao diện cho runner ---------------------------------------------------
    def initial_events(self):
        out, self._pending = self._pending, []
        return out

    @property
    def time_left_ticks(self):
        return self.child.time_left_ticks

    @property
    def money(self):
        return self.state.money + (self.child.money if self.phase == "quan" else 0)

    @property
    def earned(self):
        return self.state.earned + (self.child.earned if self.phase == "quan" else 0)

    @property
    def reputation(self):
        return self.child.reputation if self.phase == "quan" else self.state.reputation

    @property
    def days_completed(self):
        return self.state.days_completed

    def snapshot(self) -> dict:
        s = {"day": self.day, "day_plan": copy.deepcopy(self.day_plan),
             "upgrades": dict(sorted(self.state.upgrades.items())),
             "active_upgrades": dict(sorted(self.state.active_upgrades.items())),
             "days_completed": self.state.days_completed}
        s.update(self.child.snapshot())
        if self.ruleset_version == VERSION_V3:
            s.update(self._snapshot_v3())
        return s

    def _snapshot_v3(self) -> dict:
        """Trường snapshot CHỈ của v3: bảng đơn + sổ đơn (plan bước 2, 2.3).

        `market` (bước 4) do sim con ca sáng chèn qua `GatherSim._snapshot_v3`, nên nó chỉ hiện khi đang
        ở pha gather — đúng chỗ có cửa sổ chợ.
        """
        return {"board": copy.deepcopy(self.board), "commitments": copy.deepcopy(self.commitments)}

    # --- sổ đơn (v3, US2) ------------------------------------------------------
    def _max_commitments(self) -> int:
        """US7.1/US7.2: số đơn tối đa theo NGÀY (`commitments.max_by_day`), `contract_book` mở thêm.

        US7.1 (review toàn nhánh, MAJOR-5): Ngày 1 mở ÍT đơn hơn (bài dạy) rồi tăng dần; `max_by_day`
        giữ mức từng Ngày, thiếu khóa thì rơi xuống `commitments.max_commitments` (v2/contract không có
        khối này -> giữ nguyên số cũ). Mua `contract_book` vẫn NÂNG THÊM: đọc `state.upgrades` (cấp đã
        mua, giữ xuyên Ngày) nên có hiệu lực từ Ngày SAU khi mua, như các nâng cấp khác.
        """
        cfg = self.commitments_cfg
        limit = cfg.get("max_by_day", {}).get(str(self.day), cfg["max_commitments"])
        level = self.state.upgrades.get("contract_book", 0)
        entry = upgrade_entry(self.tuning["shop"], "contract_book", level) if level else None
        if entry and isinstance(entry.get("max_commitments"), int):
            limit = max(limit, entry["max_commitments"])
        return limit

    def accept_commitment(self, card_id):
        """Nhận một thẻ trên bảng; trả `[(tên sự kiện, data)]` để caller ghi (live dùng ở bước 7).

        Cọc cộng vào CẢ `money` và `earned` để `money ≤ earned` và điểm cuối kỳ đúng (plan bước 2,
        quyết định 2). Nhận lại thẻ đã nhận/từ chối, hoặc nhận quá `max_commitments` -> BadInput,
        không đổi trạng thái (US2.2, R3).
        """
        card = self._card(card_id)
        if card["status"] != "offered":
            raise BadInput(f"đơn {card_id} không nhận được (trạng thái {card['status']})")
        limit = self._max_commitments()
        if len(self.commitments) >= limit:
            raise BadInput(f"đã nhận đủ {limit} đơn")
        card["status"] = "accepted"
        self.commitments.append(card)
        self.state.money += card["deposit"]
        self.state.earned += card["deposit"]
        return [("commitment_accepted", {"id": card["id"], "dish": card["dish"],
                                         "payout": card["payout"], "deposit": card["deposit"],
                                         "penalty": card["penalty"]})]

    def decline_commitment(self, card_id):
        """Từ chối một thẻ còn `offered`: không phạt, không đổi tiền (US2.5)."""
        card = self._card(card_id)
        if card["status"] != "offered":
            raise BadInput(f"đơn {card_id} không từ chối được (trạng thái {card['status']})")
        card["status"] = "declined"
        return [("commitment_declined", {"id": card["id"]})]

    def _card(self, card_id):
        for card in self.board:
            if card["id"] == card_id:
                return card
        raise BadInput(f"đơn không có trên bảng: {card_id}")

    def _open_board(self, out):
        """Dựng bảng đầu Ngày rồi nhận theo scenario (theo Ngày) hoặc chính sách headless (US2.7).

        US5.6/US5.7 — hình phạt kép (review toàn nhánh, MAJOR-1): số đơn `missed`/`broken` của Ngày
        TRƯỚC làm bảng hôm nay co `board_shrink_on_miss` thẻ mỗi đơn, kẹp để bảng không bao giờ về 0
        (`board_size − 1` là mức co tối đa). Đọc thẳng `self.commitments` TRƯỚC khi thay bằng sổ mới:
        ở đầu Ngày k, sổ còn là sổ của Ngày k−1 (tham chiếu sống của ca tối hôm trước), nên không cần
        bộ đếm riêng — cũng nhờ vậy checkpoint không phải lưu thêm trạng thái. Ngày 1 sổ rỗng -> co 0.
        """
        cfg = self.commitments_cfg
        shrink = 0
        if cfg:
            misses = sum(1 for card in self.commitments if card.get("status") in ("missed", "broken"))
            shrink = min(cfg.get("board_shrink_on_miss", 0) * misses, cfg["board_size"] - 1)
        self.board, self.commitments = [], []
        if not cfg:
            return
        self.board = [make_commitment(cfg, card, self.tuning["menu"])
                      for card in build_board(cfg, self.day, self.state.reputation, shrink=shrink)]
        self._emit(out, "commitment_offered", {"board": copy.deepcopy(self.board)})
        key = str(self.day)
        if key in self.accept_override:  # scenario chọn tay cho Ngày này (mảng rỗng = không nhận)
            picks = list(self.accept_override[key])
        elif cfg.get("auto_accept"):  # chỉ headless đặt cờ này
            picks = [card["id"] for card in self.board[:self._max_commitments()]]
        else:
            picks = []
        board_ids = [card["id"] for card in self.board]
        for card_id in picks:
            if card_id not in board_ids:
                # Uy tín runtime tụt (khách bỏ đi) làm bảng đổi -> id chọn tay có thể rơi khỏi bảng.
                # Không đoán trước được lúc validate, nên KHÔNG ném lỗi giữa lượt (tệp ra dở dang);
                # bỏ qua id đó và phát sự kiện để người đọc log biết đơn đã mất.
                self._emit(out, "commitment_skipped",
                           {"day": self.day, "id": card_id, "reason": "not_on_board"})
                continue
            for name, data in self.accept_commitment(card_id):
                self._emit(out, name, data)

    def _decline_unaccepted(self, out):
        """Đơn không nhận biến mất khi bắt đầu xuống sông, không phạt (US2.5)."""
        for card in self.board:
            if card["status"] == "offered":
                for name, data in self.decline_commitment(card["id"]):
                    self._emit(out, name, data)

    def step(self, inp):
        """Một bước gameplay; trả [(name, data, phase, day)]."""
        self.phase_changed = False
        if self.phase == "quan" and inp.pressed("shop_done") and self.child.can_close_early():
            self.child.done = True
            self.child.reason = "early_close"
            out = [("quan_end", {"reason": "early_close", "money": self.child.money,
                                  "earned": self.child.earned, "shift_earned": self.child.shift_earned,
                                  "reputation": self.child.reputation}, self.phase, self.day)]
            self._advance(out)
            return out
        out = [(n, d, self.phase, self.day) for n, d in self.child.step(inp)]
        if self.child.done:
            self._advance(out)
        return out

    # --- đổi pha ----------------------------------------------------------------
    def _emit(self, out, name, data=None):
        out.append((name, {} if data is None else data, self.phase, self.day))

    def _plan_for(self, n):
        src = self.plan_override.get(n)
        if src is None:
            # D1–D5 lặp lại từ Ngày 6 (TICKET-04 soak). Ngày 1–5 vẫn trúng đúng mục.
            cycle = ((n - 1) % 5) + 1
            src = next((p for p in self.tuning["day_plan"] if p.get("day") == cycle), None)
        if src is None:
            raise BadInput(f"day_plan không có mục cho Ngày {n}")
        dishes = dict(src["dishes"])
        return {"dishes": dishes, "ingredients": plan_ingredients(self.tuning["menu"], dishes)}

    def _start_day(self, n, out):
        self.day = n
        self.state.active_upgrades = dict(self.state.upgrades)  # chỉ khi dựng Ngày mới
        self.day_plan = self._plan_for(n)
        self.phase = "gather"
        self._emit(out, "day_start")
        self._emit(out, "day_plan", copy.deepcopy(self.day_plan))
        self._open_board(out)
        self.child = self._build_gather()
        self._emit(out, "phase_start")
        self.phase_changed = True

    def _gather_tuning(self):
        """Bản sao tuning cho Ngày: áp cấp hiệu lực (vd. oxygen_max_s, hp_max) lên tuning.gather.

        v3 (plan bước 4, quyết định 1): đưa khối `market` của ruleset vào `tuning.gather` để
        `GatherSim._finish('docked')` bán thặng dư. Chỉ v3 và chỉ khi ruleset thật sự có `market`
        (v2/contract không có -> không bán, golden byte-identical).

        Giữ chỗ KHÔNG đóng băng ở đây (review bước 4, MAJOR-1): `market_commitments` là **tham chiếu
        sống** tới `self.commitments`, và `market_menu` là menu, để `GatherSim._sell_market` tính lại
        `reserved_for(...)` NGAY LÚC BÁN. Nhờ vậy nhận đơn giữa ca sáng (API công khai, bước 7 sẽ nối)
        vẫn không bị chợ bán mất phần đã hứa. Hai khóa này không lộ ra snapshot/output.
        """
        t = dict(self.tuning)
        g = copy.deepcopy(self.tuning["gather"])
        for uid in sorted(self.state.active_upgrades):
            e = upgrade_entry(self.tuning["shop"], uid, self.state.active_upgrades[uid])
            if e:
                for k, v in e.items():
                    if k not in UPGRADE_META_KEYS:
                        g[k] = v
        if self.ruleset_version == VERSION_V3 and isinstance(self.tuning.get("market"), dict):
            g["market"] = copy.deepcopy(self.tuning["market"])
            g["market_commitments"] = self.commitments  # tham chiếu, KHÔNG chép (giữ chỗ tính lúc bán)
            g["market_menu"] = self.tuning["menu"]
        t["gather"] = g
        return t

    def _hold_is_individuals(self, hold) -> bool:
        return isinstance(hold, list) and hold and isinstance(hold[0], dict) and "id" in hold[0]

    def _gather_scenario_for_day(self):
        """Mẫu gather của Ngày hiện tại. v1.2: Ngày 1 giữ id mẫu; Ngày kế cấp id mới (T331).

        `runner` (TV1) chưa truyền `contract_version` vào DaySim → suy từ hình dạng `hold` cá thể
        (cùng tín hiệu `GatherSim.should_use_freshness` khi không có version).
        """
        sc = copy.deepcopy(self.tpl_gather)
        hold = sc.get("hold")
        if not self._hold_is_individuals(hold):
            return sc
        if self.version is not None:
            from ..inventory import uses_individuals
            if not uses_individuals(self.version):
                return sc
        if self.day <= 1:
            for it in hold:
                self.ids.reserve(it["id"])
        else:
            for it in hold:
                it["id"] = self.ids.new("I")  # kind/fresh ban đầu giữ nguyên từ mẫu
        return sc

    def _build_gather(self):
        t = self._gather_tuning()
        # Chỉ truyền contract_version khi có (runner TV1 chưa nối DaySim). Không truyền item_ids —
        # `should_use_freshness(..., item_ids=...)` sẽ ép v1.2 cả khi hold còn dạng đếm.
        cand = {"day": self.day, "active_upgrades": dict(self.state.active_upgrades)}
        if self.version is not None:
            cand["contract_version"] = self.version
        kw = _kwargs_for(GatherSim, **cand)
        mons = t["gather"].get("monsters")
        if "day" not in kw and isinstance(mons, dict) and isinstance(mons.get("spawns"), list):
            # Dự phòng tới khi có T246: sim con coi như Ngày 1 → lọc sẵn spawns theo from_day của Ngày thật.
            mons = dict(mons)
            mons["spawns"] = [dict(sp, from_day=1) for sp in mons["spawns"] if sp.get("from_day", 1) <= self.day]
            t["gather"]["monsters"] = mons
        return GatherSim(t, self._gather_scenario_for_day(), self.streams, self.ids, **kw)

    def _build_quan(self, inventory):
        sc = copy.deepcopy(self.tpl_quan)
        sc["reputation"] = self.state.reputation  # uy tín xuyên Ngày (scenario day cấm quan.reputation)
        dishes = list(self.day_plan["dishes"])
        kw = _kwargs_for(QuanSim, plan_dishes=dishes,
                         order_style=self.tuning["quan"].get("default_service_style"),
                         day=self.day, active_upgrades=dict(self.state.active_upgrades))
        if self.ruleset_version == VERSION_V3:
            # US5: sổ đơn đã nhận đi vào ca tối — THAM CHIẾU, không bản chép, để trạng thái
            # `served`/`missed`/`rejected`/`broken` ghi ngược vào sổ của Ngày (snapshot `commitments`).
            kw["commitments"] = self.commitments
            # Ví Ngày lúc ca tối mở: cọc đã cộng vào `state`, nên phạt phải kẹp theo TỔNG ví
            # (review bước 5, MINOR-1: `0 ≤ money ≤ earned`).
            kw["wallet_money"] = self.state.money
            kw["wallet_earned"] = self.state.earned
        t = dict(self.tuning)
        t["quan"] = dict(self.tuning["quan"], allow_fallback=True)
        if "plan_dishes" not in kw:
            # Dự phòng tới khi có T230: lọc menu theo kế hoạch TRƯỚC khi quán lọc nguyên liệu.
            allowed = set(self.day_plan["dishes"])
            fallback = self.tuning["quan"].get("fallback_dish")
            if fallback:
                allowed.add(fallback)
            t["menu"] = {k: v for k, v in self.tuning["menu"].items() if k in allowed}
        else:
            fallback = self.tuning["quan"].get("fallback_dish")
            if fallback:
                t["menu"] = dict(self.tuning["menu"])
                t["menu"].setdefault(fallback, self.tuning["menu"][fallback])
        return QuanSim(t, sc, self.streams, self.ids, inventory=inventory, **kw)

    def _advance(self, out):
        """Đổi pha CÙNG tick với event kết thúc; không gọi child.step → không hao thêm (T330)."""
        old = self.child
        if self.phase == "gather":
            self._decline_unaccepted(out)  # v3: đơn không nhận biến mất khi xuống sông (US2.5)
            inv = old.inventory_items()  # ngất → giỏ đã xóa → {} hoặc [] (v1.2)
            if isinstance(inv, list):
                inv = [dict(it) for it in inv]
            # US4.5 (plan bước 4, quyết định 3): tiền bán thặng dư ở bến cộng vào CẢ `money` và `earned`
            # để `money ≤ earned` và điểm cuối kỳ đúng. v2/contract: `market_earned` luôn 0 -> không đổi.
            market_earned = getattr(old, "market_earned", 0)
            self.state.money += market_earned
            self.state.earned += market_earned
            self.phase = "quan"
            self.child = self._build_quan(inv)
            self._emit(out, "phase_start")
            self.phase_changed = True
        elif self.phase == "quan":
            st = self.state
            st.money += old.money
            st.earned += old.earned
            st.reputation = old.reputation
            self.phase = "shop"
            stock = getattr(old, "stock", {})
            if isinstance(stock, list):
                stock = [dict(it) for it in stock]  # cá thể dư → Shop không hao (T331)
            self.child = ShopSim(self.tuning["shop"], st, stock)
            self._emit(out, "phase_start")
            self.phase_changed = True
        else:  # shop đóng → Ngày hoàn tất
            self.state.days_completed += 1
            if self.state.days_completed >= self.days:
                self.done = True
                self.reason = "days_complete"
            else:
                self._start_day(self.day + 1, out)
