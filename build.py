"""Build Quiver from the player's copy of Dying Light 2. Run with --help for usage."""

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
FILES = (
    "gui/hud_pc/quick_select_group_pc.gui",
    "gui/hud_pc/quick_select_wheel_pc.gui",
    "scripts/inputs/inputs_gui.scr",
)


def build(stock, stage):
    with ZipFile(stock) as archive:
        for name in FILES:
            local = stage / "original" / name
            local.parent.mkdir(exist_ok=True, parents=True)
            local.write_bytes(archive.read(name))
    # build.cjs validates each original file's SHA-256 before applying changes.
    env = dict(os.environ, QUIVER_KEY="4", QUIVER_RELEASE="1")
    for script in ("build.cjs", "test.cjs"):
        shutil.copyfile(ROOT / "src" / script, stage / script)
        subprocess.run(["node", script], cwd=stage, env=env, check=True)
    target = stage / "data2.pak"
    with ZipFile(target, "w") as archive:
        for name in FILES:
            info = ZipInfo(name, date_time=(2026, 12, 14, 0, 0, 0))
            info.create_system = 0
            info.external_attr = 0x20
            archive.writestr(info, (stage / "public-mod" / name).read_bytes(),
                             compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(target) as archive:
        if tuple(archive.namelist()) != FILES or archive.testzip() is not None:
            raise RuntimeError("The generated archive failed validation.")
    return target


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data0", type=Path, help="Path to ph/source/data0.pak from the game")
    args = parser.parse_args()
    if not shutil.which("node"):
        parser.error("Install Node.js and add node to PATH.")
    if not args.data0.is_file() or args.data0.name.lower() != "data0.pak":
        parser.error("Choose the original data0.pak file.")
    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=out) as folder:
        pak = build(args.data0, Path(folder))
        digest = hashlib.sha256(pak.read_bytes()).hexdigest()
        pak.replace(out / "data2.pak")
    print(f"{digest}  dist/data2.pak")


if __name__ == "__main__":
    main()
