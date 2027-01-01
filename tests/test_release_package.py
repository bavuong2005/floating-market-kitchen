import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from tools import build_local_release, verify_release_files


class ReleasePackageTests(unittest.TestCase):
    def test_version_notes_and_source_files_are_packaged_without_cache(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'chonoi' / '__pycache__').mkdir(parents=True)
            (root / 'chonoi' / '__init__.py').write_bytes(b'# game\n')
            (root / 'chonoi' / '__pycache__' / 'ignored.pyc').write_bytes(b'cache')
            for name in ('game.contract.json', 'CREDITS.md'):
                (root / name).write_text(name, encoding='utf-8')
            notes = root / 'release.txt'
            notes.write_text('Bản bàn giao năm ngày', encoding='utf-8')
            album = root / 'docs' / 'evolution'
            album.mkdir(parents=True)
            (album / 'index.html').write_text('<h1>Evolution</h1>', encoding='utf-8')
            release = root / 'dist' / 'ChoNoi-v4.1.3'
            release.mkdir(parents=True)
            (release / 'runtime').mkdir()
            for name in ('python.exe', 'python311.zip'):
                (release / 'runtime' / name).write_bytes(b'fake runtime for packaging test')
            with patch.object(build_local_release, 'ROOT', root), contextlib.redirect_stdout(io.StringIO()):
                build_local_release._package(release, 'v4.1', notes)
            path = release.parent / (release.name + '.zip')
            with zipfile.ZipFile(path) as archive:
                self.assertIsNone(archive.testzip())
                self.assertEqual(archive.read('BAN-GIAO.txt').decode('utf-8'), notes.read_text(encoding='utf-8'))
                self.assertEqual(json.loads(archive.read('BUILD-INFO.json')), {'name': release.name, 'ruleset': 'v4.1'})
                self.assertEqual(archive.read('chonoi/__init__.py'), b'# game\n')
                self.assertIn('--ruleset v4.1', archive.read('Choi Cho Noi.cmd').decode('ascii'))
                for version in ('v2', 'v3', 'v4'):
                    self.assertIn('--ruleset ' + version, archive.read('Choi Cho Noi ' + version + '.cmd').decode('ascii'))
                self.assertEqual(archive.read('docs/evolution/index.html'), b'<h1>Evolution</h1>')
                self.assertIn('evolution', archive.read('Xem hanh trinh do hoa.cmd').decode('ascii'))
                self.assertIn(release.name, archive.read('HUONG-DAN.txt').decode('utf-8'))
                self.assertFalse(any('__pycache__' in name or name.endswith('.pyc') for name in archive.namelist()))
            with patch.object(verify_release_files, 'ROOT', root):
                self.assertEqual(verify_release_files.verify(path)['source_files'], 4)
                (root / 'chonoi' / '__init__.py').write_bytes(b'# changed after packaging')
                with self.assertRaisesRegex(AssertionError, 'source mismatch'):
                    verify_release_files.verify(path)
