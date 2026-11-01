#!/usr/bin/env python3
"""Build a deterministic app Skill ZIP after checking repo/source drift."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import zipfile

spec = importlib.util.spec_from_file_location('skill_sources', Path(__file__).with_name('check-desktop-writer-sources.py'))
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--release-export', action='store_true', help='Allow a release export without Git provenance')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    try:
        verified = checker.verify(args.root, release_export=args.release_export)
        skill = args.root / checker.SKILL
        files = [skill / 'SKILL.md']
        if args.output.resolve().is_relative_to(skill.resolve()):
            raise ValueError('ZIP output must be outside the Skill source tree')
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(args.output, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for path in files:
                relative = str(path.relative_to(skill))
                info = zipfile.ZipInfo(relative, date_time=(1980, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o100644 << 16
                archive.writestr(info, checker.read_inside(skill, relative), compresslevel=9)
        checksum = hashlib.sha256(args.output.read_bytes()).hexdigest()
        args.output.with_suffix(args.output.suffix + '.sha256').write_text(checksum + '  ' + args.output.name + '\n')
        print(json.dumps({**verified, 'zip': str(args.output), 'sha256': checksum}, ensure_ascii=False))
    except (ValueError, KeyError, OSError, TypeError) as error:
        print(json.dumps({'status': 'FAIL', 'error': str(error)}, ensure_ascii=False))
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
