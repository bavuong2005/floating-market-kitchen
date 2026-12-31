"""007-r2 S01–S07/S11/S14: real limits and publication faults, synthetic temp only."""
import copy
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from chonoi import checkpoint as cp
from chonoi.contract import load_contract
from chonoi.inputs import InputState
from chonoi.runner import Session


class CheckpointReliabilityTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'profile.json'
        self.store = cp.CheckpointStore(self.path, 'rules')
        self.payload = {'session': Session('day', load_contract()['tuning'], {}, 1)}
        self.store.write(self.payload, 'B')
        self.store.write(self.payload, 'A')

    def pair(self):
        return self.path.read_bytes(), cp.backup_path(self.path).read_bytes()

    def envelope(self, payload=None, label='Ngày 1 · Bếp nhà nổi — 🛶'):
        body = {'save_version': cp.SAVE_VERSION, 'rules_hash': 'rules',
                'ruleset_version': None, 'payload': cp.pack(payload or self.payload), 'label': label}
        return {'body': body, 'checksum': cp.fingerprint(body)}

    def raw(self, envelope):
        envelope['checksum'] = cp.fingerprint(envelope['body'])
        return cp.canonical(envelope).encode('utf8')

    def node_payload(self, count):
        payload = {**self.payload, 'synthetic': []}
        base = len(cp.pack(payload)['nodes'])
        payload['synthetic'] = [{} for _ in range(count - base)]
        return payload

    def byte_payload(self, size, label):
        payload = {**self.payload, 'text': 'Cá lóc 🛶 '}
        base = len(self.raw(self.envelope(payload, label)))
        payload['text'] += 'x' * (size - base)
        return payload

    def test_s01_production_node_boundaries(self):
        for count in (99999, 100000, 100001):
            with self.subTest(nodes=count):
                payload = self.node_payload(count)
                before = self.pair()
                if count > cp.MAX_NODES:
                    with self.assertRaises(cp.CheckpointError):
                        self.store.write(payload, 'nodes')
                    self.assertEqual(self.pair(), before)
                else:
                    graph = cp.pack(payload)
                    self.assertEqual(len(graph['nodes']), count)
                    self.store.write(payload, 'nodes')
                    self.assertLess(self.path.stat().st_size, cp.MAX_BYTES)
                    loaded = self.store.read()[0]
                    self.assertEqual(len(cp.pack(loaded)['nodes']), count)

    def test_s02_production_exact_utf8_envelope_boundaries(self):
        label = 'Ngày 1 · Cá lóc 🛶'
        for size in (15999999, 16000000, 16000001):
            with self.subTest(bytes=size):
                payload = self.byte_payload(size, label)
                data = self.raw(self.envelope(payload, label))
                self.assertEqual(len(data), size)
                self.assertGreater(len(data), len(data.decode('utf8')))
                self.assertLess(len(cp.pack(payload)['nodes']), 1000)
                before = self.pair()
                if size > cp.MAX_BYTES:
                    with self.assertRaises(cp.CheckpointError):
                        self.store.write(payload, label)
                    self.assertEqual(self.pair(), before)
                else:
                    self.store.write(payload, label)
                    self.assertEqual(self.path.read_bytes(), data)
                    self.assertEqual(self.store.read()[0]['text'], payload['text'])

    def test_s03_two_rejected_large_writes_preserve_both_generations(self):
        for payload in (self.node_payload(100001), self.byte_payload(16000001, 'large')):
            before = self.pair()
            for _ in range(2):
                with self.assertRaises(cp.CheckpointError):
                    self.store.write(payload, 'large')
                self.assertEqual(self.pair(), before)
                self.assertEqual(self.store.read()[1:], ('A', False))
            self.assertFalse(list(self.path.parent.glob('checkpoint-*')))

    def test_s04_reader_candidate_primary_share_full_validation(self):
        invalid = []
        for key, value in [('save_version', 2), ('rules_hash', 'other'), ('ruleset_version', 'other')]:
            e = self.envelope(); e['body'][key] = value; invalid.append(e)
        for graph in ({'root': {'ref': -1}, 'nodes': []},
                      {'root': {'ref': True}, 'nodes': [{'kind': 'dict', 'data': []}]},
                      {'root': None, 'nodes': [{'kind': 'untrusted', 'data': []}]}):
            e = self.envelope(); e['body']['payload'] = graph; invalid.append(e)
        wrong = copy.deepcopy(self.payload); wrong['session'].mode = 'gather'
        broken = copy.deepcopy(self.payload); del broken['session'].sim
        for payload in ({'session': {}}, wrong, broken):
            with self.assertRaises(cp.CheckpointError):
                self.store.write(payload, 'invalid')
            invalid.append(self.envelope(payload))
        e = self.envelope(); e['body']['payload']['nodes'] += [{'kind': 'dict', 'data': []}] * 100001
        invalid.append(e)
        invalid.append(self.envelope({**self.payload, 'text': 'x' * 16000001}))
        backup = cp.backup_path(self.path).read_bytes()
        for e in invalid:
            with self.subTest(case=str(e['body'].keys())):
                raw = self.raw(e)
                with self.assertRaises(cp.CheckpointError):
                    self.store.validate(raw)
                self.path.write_bytes(raw)
                self.assertEqual(self.store.read()[1:], ('B', True))
                # A checksum-valid but unusable P must never replace the good B.
                self.store.write(self.payload, 'C')
                self.assertEqual(cp.backup_path(self.path).read_bytes(), backup)
                self.assertEqual(self.store.read()[1:], ('C', False))

    def test_s05_corrupt_primary_preserves_backup_on_failure_and_success(self):
        self.path.write_bytes(b'corrupt')
        before = self.pair()
        with patch.object(cp.os, 'fsync', side_effect=OSError('fsync')):
            with self.assertRaises(OSError):
                self.store.write(self.payload, 'C')
        self.assertEqual(before, self.pair())
        self.assertEqual(self.store.read()[1:], ('B', True))
        self.store.write(self.payload, 'C')
        self.assertEqual(cp.backup_path(self.path).read_bytes(), before[1])
        self.assertEqual(self.store.read()[1:], ('C', False))

    def test_s05_bad_or_absent_backup_and_valid_primary_remains_until_commit(self):
        for backup in (b'bad', None):
            b = cp.backup_path(self.path)
            if backup is None:
                b.unlink(missing_ok=True)
            else:
                b.write_bytes(backup)
            primary = self.path.read_bytes()
            with patch.object(cp.os, 'fsync', side_effect=OSError('candidate')):
                with self.assertRaises(OSError):
                    self.store.write(self.payload, 'C')
            self.assertEqual(self.path.read_bytes(), primary)
            self.assertEqual(b.read_bytes() if b.exists() else None, backup)
            self.assertEqual(self.store.read()[1:], ('A', False))

    def test_s06_mkdir_temp_create_and_unknown_primary_io_fail_closed(self):
        for target in ('mkdir', 'mkstemp', 'primary_io'):
            before = self.pair()
            if target == 'mkdir':
                fault = patch.object(Path, 'mkdir', side_effect=OSError(target))
            elif target == 'mkstemp':
                fault = patch.object(cp.tempfile, 'mkstemp', side_effect=OSError(target))
            else:
                fault = patch.object(self.store, '_read_bytes', side_effect=PermissionError(target))
            with fault, self.assertRaises(OSError):
                self.store.write(self.payload, 'C')
            self.assertEqual(before, self.pair())
            self.assertFalse(list(self.path.parent.glob('checkpoint-*')))

    def test_s06_candidate_and_backup_write_short_write_flush_fsync(self):
        real_fdopen, real_fsync, real_mkstemp = cp.os.fdopen, cp.os.fsync, cp.tempfile.mkstemp
        for destination in (1, 2):
            for operation in ('create', 'write', 'short', 'flush', 'fsync'):
                with self.subTest(destination=destination, operation=operation):
                    before = self.pair(); calls = [0]
                    class FaultFile:
                        def __init__(self, file): self.file = file
                        def __enter__(self): return self
                        def __exit__(self, *args): return self.file.__exit__(*args)
                        def write(self, data):
                            if operation == 'write': raise OSError('write')
                            if operation == 'short': return self.file.write(data[:7])
                            return self.file.write(data)
                        def flush(self):
                            if operation == 'flush': raise OSError('flush')
                            return self.file.flush()
                        def fileno(self): return self.file.fileno()
                    def fdopen(*args, **kwargs):
                        calls[0] += 1
                        file = real_fdopen(*args, **kwargs)
                        return FaultFile(file) if calls[0] == destination else file
                    def fsync(fd):
                        if operation == 'fsync' and calls[0] == destination: raise OSError('fsync')
                        return real_fsync(fd)
                    def create(*args, **kwargs):
                        if operation == 'create' and calls[0] + 1 == destination: raise OSError('create')
                        return real_mkstemp(*args, **kwargs)
                    with patch.object(cp.os, 'fdopen', fdopen), patch.object(cp.os, 'fsync', fsync), patch.object(cp.tempfile, 'mkstemp', create):
                        with self.assertRaises(OSError): self.store.write(self.payload, 'C')
                    self.assertEqual(before, self.pair())
                    self.assertEqual(self.store.read()[1:], ('A', False))
                    self.assertFalse(list(self.path.parent.glob('checkpoint-*')))

    def test_s06_s07_replace_failures_leave_primary_at_a(self):
        real_replace = cp.os.replace
        for fail_at in ('backup', 'primary'):
            with self.subTest(fail_at=fail_at):
                self.store.write(self.payload, 'B'); self.store.write(self.payload, 'A')
                before = self.pair()
                def replace(src, dst):
                    self.assertEqual(self.path.read_bytes(), before[0], 'P must remain present')
                    if Path(dst) == (cp.backup_path(self.path) if fail_at == 'backup' else self.path):
                        raise OSError('replace ' + fail_at)
                    return real_replace(src, dst)
                with patch.object(cp.os, 'replace', replace), self.assertRaises(OSError):
                    self.store.write(self.payload, 'C')
                self.assertEqual(self.path.read_bytes(), before[0])
                self.assertEqual(cp.backup_path(self.path).read_bytes(), before[1] if fail_at == 'backup' else before[0])
                self.assertEqual(self.store.read()[1:], ('A', False))

    def test_s07_post_commit_cleanup_failure_is_success(self):
        with patch.object(cp.os, 'unlink', side_effect=PermissionError('cleanup')):
            frozen = self.store.write(self.payload, 'C')
        self.assertEqual(frozen[1:], ('C', False))
        self.assertEqual(self.store.read()[1:], ('C', False))

    def test_s06_no_known_good_copy_does_not_claim_recovery(self):
        self.path.unlink(); cp.backup_path(self.path).unlink()
        with patch.object(cp.os, 'fsync', side_effect=OSError('disk')):
            with self.assertRaises(OSError): self.store.write(self.payload, 'C')
        self.assertIsNone(self.store.read())

    def test_reader_caps_actual_content_without_stat(self):
        # A stat-before-read implementation would trust the stale size here.
        self.path.write_bytes(b' ' * (cp.MAX_BYTES + 1))
        with patch.object(Path, 'stat', side_effect=AssertionError('must inspect bytes')):
            self.assertEqual(self.store.read()[1:], ('B', True))

    def test_s11_shared_graph_identity_and_deterministic_continuation(self):
        s = self.payload['session']; sim = s.sim
        payload = {**self.payload, 'child': sim.child, 'ids': sim.ids, 'streams': sim.streams, 'wallet': sim.state}
        frozen = self.store.write(payload, 'graph')[0]
        loaded = self.store.read()[0]
        for graph in (frozen, loaded):
            self.assertIs(graph['child'], graph['session'].sim.child)
            self.assertIs(graph['ids'], graph['session'].sim.ids)
            self.assertIs(graph['streams'], graph['session'].sim.streams)
            self.assertIs(graph['wallet'], graph['session'].sim.state)
            self.assertIs(graph['child'].ids, graph['ids'])
        for _ in range(60):
            inp = InputState([1, 0], {}, set())
            self.assertEqual(frozen['session'].step(inp), loaded['session'].step(inp))
        self.assertEqual(frozen['session'].snapshot(), loaded['session'].snapshot())

    def test_s14_windows_path_convention_and_two_generation_recovery(self):
        for name in ('profile.json', 'profile', 'profile.backup', 'profile.BACKUP'):
            with self.subTest(name=name):
                path = self.path.parent / name; backup = cp.backup_path(path)
                self.assertNotEqual(str(path.absolute()).lower(), str(backup.absolute()).lower())
                self.assertEqual(backup.name, name + '.backup' if name.lower().endswith('.backup') else 'profile.backup')
                store = cp.CheckpointStore(path, 'rules')
                store.write(self.payload, 'A')  # Also reads old .backup primaries directly.
                self.assertEqual(store.read()[1:], ('A', False))
                store.write(self.payload, 'B')
                before = path.read_bytes(), backup.read_bytes()
                with patch.object(cp, 'MAX_NODES', 1), self.assertRaises(cp.CheckpointError):
                    store.write(self.payload, 'over')
                self.assertEqual((path.read_bytes(), backup.read_bytes()), before)
                real_replace = cp.os.replace
                def replace(src, dst):
                    if Path(dst) == path: raise OSError('P')
                    return real_replace(src, dst)
                with patch.object(cp.os, 'replace', replace), self.assertRaises(OSError):
                    store.write(self.payload, 'C')
                self.assertEqual(path.read_bytes(), before[0])
                self.assertEqual(store.read()[1:], ('B', False))
                # Reestablish two generations after the allowed B=A publication window.
                store.write(self.payload, 'A'); store.write(self.payload, 'B')
                path.write_bytes(b'corrupt')
                self.assertEqual(store.read()[1:], ('A', True))


if __name__ == '__main__':
    unittest.main()
