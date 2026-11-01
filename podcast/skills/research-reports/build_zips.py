#!/usr/bin/env python3
"""把 common/ 與各自的 SKILL.md 組成兩個可上傳 Claude App 的 skill zip。

用法：python3 build_zips.py [--out dist]
zip 內最上層是 skill 資料夾（jcv-stock-report/、jcv-sector-report/），SKILL.md 在資料夾根目錄。
"""
import argparse
import hashlib
import shutil
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILLS = {"jcv-stock-report": "stock", "jcv-sector-report": "sector"}
SKIP = {"__pycache__", ".DS_Store"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(HERE / "dist"))
    out = Path(ap.parse_args().out)
    out.mkdir(parents=True, exist_ok=True)
    for name, sub in SKILLS.items():
        stage = out / name
        if stage.exists():
            shutil.rmtree(stage)
        shutil.copytree(HERE / "common", stage, ignore=shutil.ignore_patterns(*SKIP))
        shutil.copy2(HERE / sub / "SKILL.md", stage / "SKILL.md")
        zp = out / f"{name}.zip"
        with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
            for f in sorted(stage.rglob("*")):
                if f.is_file() and not (SKIP & set(f.parts)):
                    info = zipfile.ZipInfo(f.relative_to(out).as_posix(), date_time=(2020, 1, 1, 0, 0, 0))
                    info.create_system = 3
                    info.external_attr = 0o100644 << 16
                    info.compress_type = zipfile.ZIP_DEFLATED
                    z.writestr(info, f.read_bytes(), compresslevel=9)
        h = hashlib.sha256(zp.read_bytes()).hexdigest()
        print(f"{zp}  {zp.stat().st_size/1e6:.2f} MB  sha256 {h}")


if __name__ == "__main__":
    main()
