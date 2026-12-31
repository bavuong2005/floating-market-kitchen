"""Versioned local checkpoints. Only explicitly listed simulation types can load."""

import hashlib
import json
import os
import ntpath
from pathlib import Path
import random
import tempfile

from .ids import IdAllocator
from .rng import Streams
from .runner import Session
from .sim.day import DaySim, DayState
from .sim.gather import GatherSim
from .sim.quan import QuanSim
from .sim.shop import ShopSim
from .sim.freshness import FreshnessConfig
from .sim.campaign_v4 import CampaignV4
from .sim.service_v4 import ServiceV4

CLASSES = {cls.__name__: cls for cls in (
    IdAllocator, Streams, Session, DaySim, DayState, GatherSim, QuanSim, ShopSim, FreshnessConfig,
    CampaignV4, ServiceV4)}
SAVE_VERSION = 1
MAX_NODES = 100000
MAX_BYTES = 16000000


class CheckpointError(ValueError):
    """Expected checkpoint validation failure, distinct from command/rule errors."""


def backup_path(path):
    """Keep the established name unless it aliases P under Windows path semantics."""
    path = Path(path)
    backup = path.with_suffix(".backup")
    normalize = lambda p: ntpath.normcase(ntpath.normpath(os.path.abspath(p)))
    return Path(str(path) + ".backup") if normalize(path) == normalize(backup) else backup


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def fingerprint(value):
    return hashlib.sha256(canonical(value).encode("utf-8")).hexdigest()


def pack(root):
    nodes, memo, keepalive = [], {}, []

    def encode(value):
        if value is None or type(value) in (str, int, float, bool):
            return value
        key = id(value)
        if key in memo:
            return {"ref": memo[key]}
        index = len(nodes)
        if index >= MAX_NODES:
            raise CheckpointError("Hồ sơ có quá nhiều đối tượng.")
        keepalive.append(value)
        memo[key] = index
        node = {}
        nodes.append(node)
        if isinstance(value, random.Random):
            node.update(kind="rng", data=encode(value.getstate()))
        elif type(value) in (list, tuple, set):
            node.update(kind=type(value).__name__, data=[encode(v) for v in value])
        elif isinstance(value, dict):
            node.update(kind="dict", data=[[encode(k), encode(v)] for k, v in value.items()])
        elif type(value).__name__ in CLASSES and type(value) is CLASSES[type(value).__name__]:
            node.update(kind=type(value).__name__, data=encode(vars(value)))
        else:
            raise ValueError(f"Không lưu được kiểu {type(value).__name__}")
        return {"ref": index}

    return {"root": encode(root), "nodes": nodes}


def unpack(graph):
    nodes = graph["nodes"]
    if not isinstance(nodes, list) or len(nodes) > MAX_NODES:
        raise ValueError("Hồ sơ có quá nhiều đối tượng.")
    # Check every entry, including unreachable nodes, before constructing any objects.
    def reference(value):
        if value is None or type(value) in (str, int, float, bool):
            return
        if (type(value) is not dict or set(value) != {"ref"}
                or type(value["ref"]) is not int or not 0 <= value["ref"] < len(nodes)):
            raise ValueError("Tham chiếu trong hồ sơ không hợp lệ.")

    reference(graph["root"])
    for node in nodes:
        kind, data = node["kind"], node["data"]
        if kind in CLASSES or kind == "rng":
            reference(data)
        elif kind in ("list", "tuple", "set"):
            if type(data) is not list:
                raise ValueError("Dãy trong hồ sơ không hợp lệ.")
            for value in data:
                reference(value)
        elif kind == "dict":
            if type(data) is not list:
                raise ValueError("Bảng trong hồ sơ không hợp lệ.")
            for pair in data:
                if type(pair) is not list or len(pair) != 2:
                    raise ValueError("Bảng trong hồ sơ không hợp lệ.")
                for value in pair:
                    reference(value)
        else:
            raise ValueError("Kiểu đối tượng trong hồ sơ không được hỗ trợ.")
    memo = {}

    def decode(value):
        if not isinstance(value, dict):
            return value
        index = value["ref"]
        if type(index) is not int or not 0 <= index < len(nodes):
            raise ValueError("Tham chiếu trong hồ sơ không hợp lệ.")
        if index in memo:
            return memo[index]
        node = nodes[index]
        kind = node["kind"]
        if kind in CLASSES:
            obj = CLASSES[kind].__new__(CLASSES[kind])
            memo[index] = obj
            obj.__dict__.update(decode(node["data"]))
        elif kind == "rng":
            obj = random.Random()
            memo[index] = obj
            obj.setstate(decode(node["data"]))
        elif kind == "dict":
            obj = {}
            memo[index] = obj
            obj.update((decode(k), decode(v)) for k, v in node["data"])
        elif kind in ("list", "tuple", "set"):
            obj = []
            memo[index] = obj
            obj.extend(decode(v) for v in node["data"])
            if kind != "list":
                obj = tuple(obj) if kind == "tuple" else set(obj)
                memo[index] = obj
        else:
            raise ValueError("Kiểu đối tượng trong hồ sơ không được hỗ trợ.")
        return obj

    return decode(graph["root"])


class CheckpointStore:
    def __init__(self, path, rules_hash, ruleset_version=None):
        self.path = Path(path)
        self.rules_hash = rules_hash
        self.ruleset_version = ruleset_version

    def validate(self, data):
        """The exact UTF-8 envelope reader, candidate and backup promotion all accept."""
        try:
            if len(data) > MAX_BYTES:
                raise ValueError("Hồ sơ quá lớn.")
            envelope = json.loads(data.decode("utf-8"))
            body = envelope["body"]
            if envelope["checksum"] != fingerprint(body):
                raise ValueError("Hồ sơ bị hỏng.")
            if body["save_version"] != SAVE_VERSION or body["rules_hash"] != self.rules_hash:
                raise ValueError("Hồ sơ khác phiên bản luật. Giữ lại tệp để khôi phục bằng phiên bản cũ.")
            saved_ruleset = body.get("ruleset_version")
            if saved_ruleset is not None and saved_ruleset != self.ruleset_version:
                raise ValueError("Hồ sơ thuộc ruleset khác (" + str(saved_ruleset)
                                 + "). Giữ lại tệp để khôi phục bằng phiên bản cũ.")
            payload = unpack(body["payload"])
            session = payload["session"]
            if type(session) is not Session or session.mode != "day":
                raise ValueError("Hồ sơ chiến dịch không hợp lệ.")
            session.snapshot()
            return payload, body["label"], False
        except (ValueError, KeyError, TypeError, AttributeError, IndexError, RecursionError, OverflowError) as exc:
            raise CheckpointError(str(exc)) from exc

    def _read_bytes(self, path):
        with path.open("rb") as file:
            return file.read(MAX_BYTES + 1)

    def read(self):
        failures = []
        for path in (self.path, backup_path(self.path)):
            try:
                payload, label, _ = self.validate(self._read_bytes(path))
                return payload, label, path != self.path
            except FileNotFoundError:
                continue
            except (CheckpointError, OSError) as exc:
                failures.append(str(exc))
        if failures:
            raise CheckpointError("Không đọc được hồ sơ. " + failures[0])
        return None

    def _stage(self, data, temps):
        descriptor, temp = tempfile.mkstemp(prefix="checkpoint-", dir=self.path.parent)
        temps.append(temp)
        with os.fdopen(descriptor, "wb") as file:
            if file.write(data) != len(data):
                raise OSError("Ghi hồ sơ không đủ byte.")
            file.flush()
            os.fsync(file.fileno())
        return temp

    def write(self, payload, label):
        try:
            body = {"save_version": SAVE_VERSION, "rules_hash": self.rules_hash,
                    "ruleset_version": self.ruleset_version,
                    "label": label, "payload": pack(payload)}
            data = canonical({"body": body, "checksum": fingerprint(body)}).encode("utf-8")
            frozen = self.validate(data)
        except (ValueError, TypeError, RecursionError, OverflowError) as exc:
            raise CheckpointError(str(exc)) from exc
        # Everything above is preflight: neither destination nor temp files touched.
        temps = []
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            temp = self._stage(data, temps)
            try:
                existing = self._read_bytes(self.path)
                self.validate(existing)
            except (FileNotFoundError, CheckpointError):
                existing = None
            # Unknown read I/O propagates. Never certify P via reader fallback to B.
            if existing is not None:
                backup_temp = self._stage(existing, temps)
                os.replace(backup_temp, backup_path(self.path))
            # Commit point: P stayed in place throughout backup publication.
            os.replace(temp, self.path)
            return frozen
        finally:
            for temp in temps:
                try:
                    os.unlink(temp)
                except OSError:
                    # Best effort, especially after commit: cannot turn success into rollback.
                    pass
