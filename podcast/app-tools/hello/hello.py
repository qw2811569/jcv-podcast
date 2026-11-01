#!/usr/bin/env python3
"""Minimal trial tool for dev-channel TOOL-20261101-tools-trial.

Standard library only. Prints the Python version and the current Asia/Taipei
time, then writes them together with one command-line argument to an output
file inside the caller's working directory.
"""
import argparse
import datetime
import json
import platform
import sys
from pathlib import Path


def taipei_now():
    try:
        from zoneinfo import ZoneInfo
        return datetime.datetime.now(ZoneInfo('Asia/Taipei'))
    except Exception:
        # Containers without tzdata still get the correct fixed offset (no DST in Taiwan).
        return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))


def main(argv=None):
    parser = argparse.ArgumentParser(description='dev-channel tools-trial hello')
    parser.add_argument('message', help='any text; written into the output file unchanged')
    parser.add_argument('--out', default='hello-output.json', help='output file path (default: hello-output.json)')
    args = parser.parse_args(argv)
    result = {
        'tool': 'hello',
        'version': '1.0.0',
        'python_version': platform.python_version(),
        'now_asia_taipei': taipei_now().isoformat(timespec='seconds'),
        'message': args.message,
    }
    out = Path(args.out)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f"Python {result['python_version']}")
    print(f"Asia/Taipei {result['now_asia_taipei']}")
    print(f"wrote {out.resolve()}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
