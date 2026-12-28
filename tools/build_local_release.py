"""Build a Windows ZIP with the running CPython runtime and standard library."""

from pathlib import Path
import shutil
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def build(name="ChoNoi-Windows"):
    if sys.platform != "win32":
        raise SystemExit("Build the Windows package using CPython on Windows.")
    if sys.version_info[:2] != (3, 11):
        raise SystemExit("The portable runtime configuration currently targets CPython 3.11.")
    release = ROOT / "dist" / name
    release.mkdir(parents=True, exist_ok=True)
    runtime = release / "runtime"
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
    shutil.copytree(ROOT / "chonoi", release / "chonoi", dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    for name in ("game.contract.json", "CREDITS.md"):
        shutil.copy2(ROOT / name, release / name)
    (release / "Choi Cho Noi.cmd").write_text(
        '@echo off\r\ncd /d "%~dp0"\r\nset PYTHONUTF8=1\r\nruntime\\python.exe -m chonoi.launcher\r\nif errorlevel 1 pause\r\n',
        encoding="ascii", newline="")
    (release / "HUONG-DAN.txt").write_text(
        "QUAN AN CHO NOI\n\nMo Choi Cho Noi.cmd de choi 5 ngay. Khong can cai Python.\n"
        "Giu cua so launcher khi choi, Ctrl+C de dong. Mo lai va chon Tiep de khoi phuc checkpoint.\n"
        "WASD di chuyen, E tuong tac, Space bat ca, Esc tam dung, V am luong.\n"
        "Ho so luu trong %LOCALAPPDATA%\\ChoNoi. Dong giua ca se choi lai tu dau ca da luu.\n",
        encoding="utf-8")
    output = release.with_suffix(".zip")
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(release.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts and path.suffix != ".pyc":
                archive.write(path, str(path.relative_to(release)))
    print(output)


if __name__ == "__main__":
    build()
