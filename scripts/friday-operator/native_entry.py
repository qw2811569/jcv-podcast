"""Closed B3 diagnostic CLI. All modes exit RED; native execution is unfinished."""
import argparse
import json
from pathlib import Path
import sys

# Isolated Python omits script directory. Only the adjacent fixed module loads.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from native_adapter import NativeSession, Refused


def main(argv=None):
    parser = argparse.ArgumentParser(description='B3 blocked native boundary; source inspection only')
    parser.add_argument('mode', choices=('inspect', 'apply', 'restore'))
    parser.add_argument('--plan', required=True)
    parser.add_argument('--plan-sha256', required=True)
    parser.add_argument('--release', required=True)
    args = parser.parse_args(argv)
    try:
        session = NativeSession(args.plan, args.plan_sha256, args.release)
        if args.mode == 'inspect':
            result = session.inspect()
        elif args.mode == 'apply':
            result = session.execute()
        else:
            # No transaction locator contract exists. Never treat --release as
            # a transaction ref or invent another CLI field to bypass the gate.
            result = session.restore(None)
    except Refused as error:
        result = {'status': 'REFUSED', 'reason': str(error), 'evidence': 'NO_NATIVE_EXECUTION',
                  'nativeAllowed': False, 'deployAllowed': False, 'formal': False}
    except (OSError, ValueError, TypeError, KeyError):
        result = {'status': 'REFUSED', 'reason': 'NATIVE_INPUT_OR_SOURCE_GAP',
                  'evidence': 'NO_NATIVE_EXECUTION', 'nativeAllowed': False,
                  'deployAllowed': False, 'formal': False}
    print(json.dumps(result, sort_keys=True))
    return 2


if __name__ == '__main__':
    raise SystemExit(main())
