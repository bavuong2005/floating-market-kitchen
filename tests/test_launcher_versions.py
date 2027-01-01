import contextlib
import io
import unittest
from unittest.mock import patch

from chonoi import launcher


class LauncherVersionsTests(unittest.TestCase):
    def test_all_packaged_modes_select_their_own_rules_and_save(self):
        for version in ('v2', 'v3', 'v4', 'v4.1'):
            with self.subTest(version=version), \
                    patch.object(launcher, 'LiveGame') as game, \
                    patch.object(launcher, 'LiveServer') as server, \
                    patch.object(launcher, 'default_save_path', return_value='isolated-save') as save, \
                    patch.object(launcher.webbrowser, 'open'), \
                    patch.object(launcher.time, 'sleep', side_effect=KeyboardInterrupt), \
                    contextlib.redirect_stdout(io.StringIO()):
                launcher.main(['--ruleset', version])
                features = game.call_args.kwargs['features']
                self.assertEqual(features['ruleset_version'], 'cho-noi-' + version)
                self.assertEqual(game.call_args.kwargs['save_path'], 'isolated-save')
                save.assert_called_once_with(features)
                server.return_value.start.assert_called_once()
                server.return_value.stop.assert_called_once()
