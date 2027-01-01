"""Back up complete worktree directories locally, with content deduplication.

Never removes or changes a source directory. Restore creates a new plain folder.
Git metadata is recorded but its original .git pointer is not activated on restore.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import stat
import subprocess
import zipfile


def git(root, *args):
    # Trust only the explicitly requested local worktree for this subprocess.
    return subprocess.check_output(['git', '-c', 'safe.directory=' + root.as_posix(), '-C', str(root), *args])


def digest(data):
    return hashlib.sha256(data).hexdigest()


def verify(archive):
    with zipfile.ZipFile(archive) as z:
        manifest = json.loads(z.read('manifest.json'))
        required = {f['sha256']: f['bytes'] for w in manifest['worktrees'] for f in w['files']}
        for sha, size in required.items():
            h = hashlib.sha256()
            count = 0
            with z.open('objects/' + sha) as stream:
                for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                    h.update(chunk)
                    count += len(chunk)
            if count != size or h.hexdigest() != sha:
                raise ValueError('Corrupt backup object ' + sha)
        expected = {'manifest.json'} | {'objects/' + sha for sha in required}
        if len(z.namelist()) != len(expected) or set(z.namelist()) != expected:
            raise ValueError('Unexpected or duplicate backup member')
    return manifest


def backup(root, names, archive):
    root = root.resolve(strict=True)
    archive = archive.resolve()
    if archive.exists() or archive.with_suffix('.partial').exists():
        raise ValueError('Output already exists')
    sources = [(root / '.tmp-runtime' / name).resolve(strict=True) for name in names]
    for source, name in zip(sources, names):
        if source.parent != root / '.tmp-runtime' or source.name != name:
            raise ValueError('Source outside intended worktree directory')
    archive.parent.mkdir(parents=True, exist_ok=True)
    manifest = {'version': 1, 'root': str(root), 'worktrees': []}
    seen = set()
    partial = archive.with_suffix('.partial')
    with zipfile.ZipFile(partial, 'w', zipfile.ZIP_DEFLATED, compresslevel=3) as z:
        for source, name in zip(sources, names):
            record = {'name': name, 'original_path': str(source),
                      'head': git(source, 'rev-parse', 'HEAD').decode().strip(),
                      'branch': git(source, 'symbolic-ref', '--short', 'HEAD').decode().strip(),
                      'status': git(source, 'status', '--porcelain=v1', '-uall').decode('utf-8'),
                      'files': [], 'empty_directories': []}
            def walk_error(error):
                raise error

            for directory, folders, files in os.walk(source, followlinks=False, onerror=walk_error):
                base = Path(directory)
                for item in folders + files:
                    path = base / item
                    reparse = getattr(path.lstat(), 'st_file_attributes', 0) & getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 0x400)
                    if path.is_symlink() or reparse:
                        raise ValueError('Linked filesystem entry requires separate handling ' + str(base / item))
                if not folders and not files:
                    record['empty_directories'].append(base.relative_to(source).as_posix())
                for file in sorted(files):
                    path = base / file
                    before = path.stat()
                    data = path.read_bytes()
                    after = path.stat()
                    if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
                        raise ValueError('Source changed during backup ' + str(path))
                    sha = digest(data)
                    if sha not in seen:
                        z.writestr('objects/' + sha, data)
                        seen.add(sha)
                    record['files'].append({'path': path.relative_to(source).as_posix(),
                                            'bytes': len(data), 'sha256': sha,
                                            'mtime_ns': before.st_mtime_ns,
                                            'mode': stat.S_IMODE(before.st_mode)})
            manifest['worktrees'].append(record)
            print(name, len(record['files']), 'files backed up', flush=True)
        z.writestr('manifest.json', json.dumps(manifest, ensure_ascii=False, indent=2).encode('utf-8'))
    verify(partial)
    os.replace(partial, archive)
    archive.with_suffix('.manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print('PASS verified all', len(seen), 'unique objects', flush=True)
    return manifest


def restore(archive, name, destination):
    manifest = verify(archive)
    record = next(w for w in manifest['worktrees'] if w['name'] == name)
    destination = destination.resolve()
    if destination.exists():
        raise ValueError('Restore destination must not exist')
    paths = [f['path'] for f in record['files']] + record.get('empty_directories', [])
    for path in paths:
        parts = PurePosixPath(path)
        if parts.is_absolute() or '..' in parts.parts or chr(92) in path or ':' in path:
            raise ValueError('Unsafe restore path')
    destination.mkdir(parents=True)
    with zipfile.ZipFile(archive) as z:
        for item in record['files']:
            relative = 'RECOVERY-GITLINK.txt' if item['path'] == '.git' else item['path']
            path = destination / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(z.read('objects/' + item['sha256']))
            os.utime(path, ns=(item['mtime_ns'], item['mtime_ns']))
        for relative in record.get('empty_directories', []):
            (destination / relative).mkdir(parents=True, exist_ok=True)
    return record


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest='command', required=True)
    b = sub.add_parser('backup')
    b.add_argument('--root', type=Path, required=True)
    b.add_argument('--out', type=Path, required=True)
    b.add_argument('names', nargs='+')
    v = sub.add_parser('verify')
    v.add_argument('archive', type=Path)
    r = sub.add_parser('restore')
    r.add_argument('archive', type=Path)
    r.add_argument('name')
    r.add_argument('destination', type=Path)
    args = p.parse_args()
    if args.command == 'backup':
        backup(args.root, args.names, args.out)
    elif args.command == 'verify':
        m = verify(args.archive)
        print('PASS', len(m['worktrees']), 'worktrees')
    else:
        r = restore(args.archive, args.name, args.destination)
        print('Restored', r['name'], 'to', args.destination)
