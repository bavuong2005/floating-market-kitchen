"""Verify packaged game files byte-for-byte against this checkout."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def verify(path):
    files = [p for p in (ROOT / 'chonoi').rglob('*')
             if p.is_file() and '__pycache__' not in p.parts and p.suffix != '.pyc']
    files += [ROOT / name for name in ('game.contract.json', 'CREDITS.md')]
    album = ROOT / 'docs' / 'evolution'
    if album.is_dir():
        files += [p for p in album.rglob('*') if p.is_file()]
    with zipfile.ZipFile(path) as archive:
        assert len(archive.namelist()) == len(set(archive.namelist())), 'duplicate members'
        assert archive.testzip() is None, 'archive CRC failure'
        checked = {}
        for source in sorted(files):
            name = source.relative_to(ROOT).as_posix()
            data = source.read_bytes()
            assert archive.read(name) == data, 'source mismatch ' + name
            checked[name] = hashlib.sha256(data).hexdigest()
        info = json.loads(archive.read('BUILD-INFO.json'))
        assert '--ruleset ' + info['ruleset'] in archive.read('Choi Cho Noi.cmd').decode('ascii')
        assert archive.read('runtime/python.exe') and archive.read('runtime/python311.zip')
        assert archive.read('BAN-GIAO.txt')
    return {'result': 'PASS', 'build': info, 'source_files': len(checked),
            'archive_bytes': path.stat().st_size,
            'archive_sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'files': checked}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    result = verify(args.archive)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({key: value for key, value in result.items() if key != 'files'}, indent=2))
