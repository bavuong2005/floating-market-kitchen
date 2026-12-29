"""Versioned local checkpoints. Only explicitly listed simulation types can load."""

import hashlib
import json
import os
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

CLASSES = {cls.__name__: cls for cls in (
    IdAllocator, Streams, Session, DaySim, DayState, GatherSim, QuanSim, ShopSim, FreshnessConfig)}
SAVE_VERSION = 1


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
    if not isinstance(nodes, list) or len(nodes) > 100000:
        raise ValueError("Hồ sơ có quá nhiều đối tượng.")
    memo = {}

    def decode(value):
        if not isinstance(value, dict):
            return value
        index = value["ref"]
        if not isinstance(index, int) or not 0 <= index < len(nodes):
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

    def read(self):
        failures = []
        for path in (self.path, self.path.with_suffix(".backup")):
            if not path.exists():
                continue
            try:
                if path.stat().st_size > 16000000:
                    raise ValueError("Hồ sơ quá lớn.")
                envelope = json.loads(path.read_text(encoding="utf-8"))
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
                return payload, body["label"], path != self.path
            except (ValueError, KeyError, TypeError, OSError, AttributeError, IndexError, RecursionError) as exc:
                failures.append(str(exc))
        if failures:
            raise ValueError("Không đọc được hồ sơ. " + failures[0])
        return None

    def write(self, payload, label):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        body = {"save_version": SAVE_VERSION, "rules_hash": self.rules_hash,
                "ruleset_version": self.ruleset_version,
                "label": label, "payload": pack(payload)}
        data = canonical({"body": body, "checksum": fingerprint(body)})
        descriptor, temp = tempfile.mkstemp(prefix="checkpoint-", dir=self.path.parent)
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8") as file:
                file.write(data)
                file.flush()
                os.fsync(file.fileno())
            # Preserve a verified last known good file, including after corrupt-file recovery.
            if self.path.exists():
                try:
                    existing = json.loads(self.path.read_text(encoding="utf-8"))
                    if existing["checksum"] == fingerprint(existing["body"]):
                        os.replace(self.path, self.path.with_suffix(".backup"))
                except (ValueError, KeyError):
                    pass
            os.replace(temp, self.path)
        finally:
            if os.path.exists(temp):
                os.unlink(temp)
