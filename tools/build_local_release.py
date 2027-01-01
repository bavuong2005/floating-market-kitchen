"""Build a Windows ZIP with the running CPython runtime and standard library."""

from pathlib import Path
import argparse
import json
import subprocess
import shutil
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def build(name="ChoNoi-Windows", runtime_dir=None, ruleset='v2', release_notes=None):
    if sys.platform != "win32":
        raise SystemExit("Build the Windows package using CPython on Windows.")
    if runtime_dir is None and sys.version_info[:2] != (3, 11):
        raise SystemExit("The portable runtime configuration currently targets CPython 3.11.")
    release = ROOT / "dist" / name
    release.mkdir(parents=True, exist_ok=True)
    runtime = release / "runtime"
    if runtime_dir is not None:
        source = Path(runtime_dir).resolve()
        if source == runtime.resolve():
            raise SystemExit('Source runtime must differ from output runtime.')
        for required in ('python.exe', 'python311.dll', 'python311.zip', 'python311._pth', 'LICENSE.txt'):
            if not (source / required).is_file():
                raise SystemExit('Missing runtime file: ' + required)
        version = subprocess.check_output([str(source / 'python.exe'), '-I', '-c',
                                           'import sys; print(sys.version_info[:2])'], text=True).strip()
        if version != '(3, 11)':
            raise SystemExit('Supplied runtime must be CPython 3.11.')
        shutil.copytree(source, runtime, dirs_exist_ok=True)
    else:
        _build_runtime(runtime)
    _package(release, ruleset, release_notes)


def _build_runtime(runtime):
    runtime.mkdir(exist_ok=True)
    base = Path(sys.base_prefix)
    for name in ("python.exe", "python3.dll", "python311.dll", "vcruntime140.dll", "vcruntime140_1.dll"):
        path = base / name
        if path.exists():
            shutil.copy2(path, runtime / name)
    if not (runtime / "python.exe").exists():
        shutil.copy2(sys.executable, runtime / "python.exe")
    for extension in ("*.pyd", "*.dll"):
        for path in (base / "DLLs").glob(extension):
            shutil.copy2(path, runtime / path.name)
    with zipfile.ZipFile(runtime / "python311.zip", "w", zipfile.ZIP_DEFLATED) as archive:
        for path in (base / "Lib").rglob("*.py"):
            relative = path.relative_to(base / "Lib")
            if any(part in ("site-packages", "__pycache__", "test", "tests", "idlelib", "tkinter", "ensurepip") for part in relative.parts):
                continue
            archive.write(path, str(relative))
    (runtime / "python311._pth").write_text("python311.zip\n.\n..\n", encoding="utf-8")
    for path in base.glob("LICENSE*"):
        shutil.copy2(path, runtime / path.name)


def _package(release, ruleset, release_notes=None):
    shutil.copytree(ROOT / "chonoi", release / "chonoi", dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    for name in ("game.contract.json", "CREDITS.md"):
        shutil.copy2(ROOT / name, release / name)
    (release / 'BUILD-INFO.json').write_text(json.dumps(
        {'name': release.name, 'ruleset': ruleset}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    if release_notes is not None:
        shutil.copy2(release_notes, release / 'BAN-GIAO.txt')
    (release / "Choi Cho Noi.cmd").write_text(
        '@echo off\r\ncd /d "%~dp0"\r\nset PYTHONUTF8=1\r\nruntime\\python.exe -m chonoi.launcher --ruleset ' + ruleset + '\r\nif errorlevel 1 pause\r\n',
        encoding="ascii", newline="")
    for version in ('v2', 'v3', 'v4'):
        (release / ('Choi Cho Noi ' + version + '.cmd')).write_text(
            '@echo off\r\ncd /d "%~dp0"\r\nset PYTHONUTF8=1\r\nruntime\\python.exe -m chonoi.launcher --ruleset ' + version + '\r\nif errorlevel 1 pause\r\n',
            encoding='ascii', newline='')
    album = ROOT / 'docs' / 'evolution'
    if album.is_dir():
        shutil.copytree(album, release / 'docs' / 'evolution', dirs_exist_ok=True)
        (release / 'Xem hanh trinh do hoa.cmd').write_text(
            '@echo off\r\nstart "" "%~dp0docs\\evolution\\index.html"\r\n',
            encoding='ascii', newline='')
    (release / "HUONG-DAN.txt").write_text(
        "QUAN AN CHO NOI — " + release.name + " — " + ruleset + "\n\nGiai nen toan bo ZIP, mo Choi Cho Noi.cmd de choi 5 ngay. Khong can cai Python.\n"
        "Giu cua so launcher khi choi, Ctrl+C de dong. Mo lai va chon Tiep de khoi phuc checkpoint.\n"
        "WASD di chuyen, E tuong tac, Space bat ca. Xem nut va huong dan tren man hinh.\n"
        "Cac tep Choi Cho Noi v2/v3/v4.cmd mo luat choi cu voi ho so rieng. Xem hanh trinh do hoa.cmd mo album ngoai tuyen.\n"
        "Ban Windows cho chien dich 5 ngay. Moi may co ho so rieng; khong choi nhieu nguoi chung mot server.\n"
        "Gui nguyen file ZIP cho nguoi thu Windows. Dia chi 127.0.0.1 chi mo tren may dang chay game.\n"
        "Ho so luu trong %LOCALAPPDATA%\\ChoNoi. Dong giua ca se choi lai tu dau ca da luu.\n",
        encoding="utf-8")
    output = release.parent / (release.name + ".zip")
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(release.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts and path.suffix != ".pyc":
                archive.write(path, str(path.relative_to(release)))
    print(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--name', default='ChoNoi-Windows')
    parser.add_argument('--runtime-dir', type=Path)
    parser.add_argument('--ruleset', choices=('v2', 'v4', 'v4.1'), default='v2')
    parser.add_argument('--release-notes', type=Path)
    args = parser.parse_args()
    if Path(args.name).name != args.name or args.name in ('.', '..'):
        parser.error('--name must be a directory name')
    if args.release_notes is not None and not args.release_notes.is_file():
        parser.error('--release-notes must be an existing file')
    build(args.name, args.runtime_dir, args.ruleset, args.release_notes)
