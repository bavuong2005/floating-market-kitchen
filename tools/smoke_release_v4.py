"""Check a v4/v4.1 archive using only its bundled interpreter."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import urllib.request
import zipfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--ruleset', choices=('v4','v4.1'), default='v4')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='chonoi-release-') as directory:
        root = Path(directory)
        with zipfile.ZipFile(args.archive) as archive:
            assert archive.testzip() is None
            archive.extractall(root)
        assert ('--ruleset '+args.ruleset) in (root / 'Choi Cho Noi.cmd').read_text().splitlines()[3]
        env = dict(os.environ, LOCALAPPDATA=str(root / 'profile'), PYTHONUTF8='1')
        # Do not launch a browser during an automated smoke check.
        code = "import webbrowser; webbrowser.open=lambda *a,**k: True; from chonoi.launcher import main; main(['--ruleset',"+repr(args.ruleset)+"])"
        process = subprocess.Popen([str(root / 'runtime/python.exe'), '-u', '-c', code],
                                   cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                   text=True, encoding='utf-8')
        try:
            line = process.stdout.readline().strip()
            assert 'http://' in line, (line, process.stderr.read() if process.poll() is not None else '')
            url = line[line.index('http://'):]
            def read(path):
                with urllib.request.urlopen(url + path, timeout=10) as response:
                    assert response.status == 200
                    return response.read()
            state = json.loads(read('state'))
            assert state['ruleset_version'] == 'cho-noi-'+args.ruleset
            assert state['depth_v4']['gate'] == 'morning'
            for path in ('', 'v4.js', 'v4.css', 'v4-model.js', 'v4-panels.js',
                         'v4-session.js', 'v4-events.js', 'fonts/Nunito.ttf', 'render3d/index.js'):
                assert read(path)
            html = read('').decode('utf-8')
            assert 'world-labels' in html and 'modal-walkup' in html
            assert 'createCommandSender' in read('v4.js').decode('utf-8')
            if args.ruleset=='v4.1':
                assert 'v41_results' in state
            profile='campaign-v41.json' if args.ruleset=='v4.1' else 'campaign-v4.json'
            assert (root / 'profile/ChoNoi' / profile).is_file()
            print(json.dumps({'result': 'PASS', 'ruleset': state['ruleset_version'],
                              'gate': state['depth_v4']['gate'], 'runtime': 'CPython 3.11',
                              'checks': ['zip integrity', 'launcher', 'full-screen UI', 'all UI modules/font',
                                         'state', 'isolated save']}, indent=2))
        finally:
            process.terminate()
            process.communicate(timeout=10)


if __name__ == '__main__':
    main()
