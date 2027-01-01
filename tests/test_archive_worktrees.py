import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from tools.archive_worktrees import backup, restore, verify


class ArchiveWorktreesTests(unittest.TestCase):
    def test_complete_backup_deduplicates_and_restores_without_git_pointer(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ('one', 'two'):
                source = root / '.tmp-runtime' / name
                (source / 'ignored' / 'empty').mkdir(parents=True)
                (source / '.git').write_text('gitdir: old-pointer')
                (source / 'ignored' / 'proof.log').write_bytes(b'full evidence')
                (source / 'asset.glb').write_bytes(b'\x00\xffbinary')
            archive = root / 'archive.zip'
            with patch('tools.archive_worktrees.git', return_value=b'fixture'):
                m = backup(root, ['one', 'two'], archive)
            self.assertEqual(len(m['worktrees']), 2)
            self.assertEqual(len(verify(archive)['worktrees']), 2)
            with zipfile.ZipFile(archive) as z:
                self.assertEqual(len(z.namelist()), 4)
            target = root / 'restored'
            restore(archive, 'one', target)
            self.assertFalse((target / '.git').exists())
            self.assertEqual((target / 'RECOVERY-GITLINK.txt').read_text(), 'gitdir: old-pointer')
            self.assertEqual((target / 'asset.glb').read_bytes(), b'\x00\xffbinary')
            self.assertEqual((target / 'ignored' / 'proof.log').read_bytes(), b'full evidence')
            self.assertTrue((target / 'ignored' / 'empty').is_dir())
            with self.assertRaisesRegex(ValueError, 'must not exist'):
                restore(archive, 'one', target)
            with self.assertRaisesRegex(ValueError, 'already exists'):
                backup(root, ['one'], archive)

    def test_corrupt_object_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / 'corrupt.zip'
            manifest = {'worktrees': [{'files': [{'sha256': 'wrong', 'bytes': 1}]}]}
            with zipfile.ZipFile(archive, 'w') as z:
                z.writestr('manifest.json', json.dumps(manifest))
                z.writestr('objects/wrong', b'x')
            with self.assertRaisesRegex(ValueError, 'Corrupt backup'):
                verify(archive)

    def test_source_path_escape_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / '.tmp-runtime').mkdir()
            with self.assertRaisesRegex(ValueError, 'outside intended'):
                backup(root, ['..'], root / 'out.zip')

    def test_unreadable_subdirectory_aborts_instead_of_silently_skipping(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / '.tmp-runtime' / 'one').mkdir(parents=True)
            def failed_walk(*args, **kwargs):
                kwargs['onerror'](PermissionError('unreadable evidence'))
                return []
            with patch('tools.archive_worktrees.git', return_value=b'fixture'), patch('tools.archive_worktrees.os.walk', failed_walk):
                with self.assertRaisesRegex(PermissionError, 'unreadable evidence'):
                    backup(root, ['one'], root / 'out.zip')
            self.assertFalse((root / 'out.zip').exists())

    def test_restore_rejects_windows_path_escape(self):
        from tools.archive_worktrees import digest
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            archive = root / 'unsafe.zip'
            sha = digest(b'x')
            manifest = {'worktrees': [{'name': 'one', 'files': [{'path': '..' + chr(92) + 'escape', 'sha256': sha, 'bytes': 1}]}]}
            with zipfile.ZipFile(archive, 'w') as z:
                z.writestr('manifest.json', json.dumps(manifest))
                z.writestr('objects/' + sha, b'x')
            with self.assertRaisesRegex(ValueError, 'Unsafe restore path'):
                restore(archive, 'one', root / 'restore')
            self.assertFalse((root / 'restore').exists())


if __name__ == '__main__':
    unittest.main()
