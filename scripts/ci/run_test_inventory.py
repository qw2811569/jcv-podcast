#!/usr/bin/env python3
"""Check and run the GitHub CI test inventory."""
import argparse
import contextlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile
import time

GROUPS = {'fast', 'rest', 'local', 'excluded'}
ALLOWED_KEYS = {'group', 'reason', 'cwd', 'timeout', 'tmpdir', 'scratch_env'}
EXCLUDED_PREFIXES = ('podcast/review/', 'podcast/data/')
TEST_NAME_RE = re.compile(r'.*\.test\.(mjs|py)|test_.*\.py')
CI_DISCOVER_RE = re.compile(r'scripts/ci/test_[^/]+\.py')
ENV_NAME_RE = re.compile(r'[A-Za-z_][A-Za-z0-9_]*')
FAIL_LINE_RE = re.compile(r'not ok|FAIL:|ERROR:|AssertionError')


def to_text(chunk):
    if chunk is None:
        return ''
    return chunk.decode('utf-8', errors='replace') if isinstance(chunk, bytes) else chunk


def format_failure(output):
    lines = output.splitlines()
    hits = [line for line in lines if FAIL_LINE_RE.search(line)][:40]
    parts = (['[failure lines]', *hits] if hits else []) + ['[tail]', *lines[-20:]]
    return '\n'.join(parts)


def discover_tests(root):
    raw = subprocess.check_output(
        ['git', '-c', 'core.quotepath=off', 'ls-files'],
        cwd=root, text=True, encoding='utf-8',
    )
    return {
        line for line in raw.splitlines()
        if line
        and not line.startswith(EXCLUDED_PREFIXES)
        and TEST_NAME_RE.fullmatch(PurePosixPath(line).name)
        and (root / line).is_file()
    }


def load_inventory(root):
    return json.loads((root / 'scripts/ci/test-inventory.json').read_text(encoding='utf-8'))


def is_fast_referenced(path_str, wf_text, test_ci_cmd):
    if CI_DISCOVER_RE.fullmatch(path_str) or path_str in wf_text or path_str in test_ci_cmd:
        return True
    if path_str.startswith('podcast/tests/') and path_str.endswith('.py'):
        p = PurePosixPath(path_str)
        return p.name in wf_text or re.search(rf'\b{re.escape(p.stem)}\b', wf_text) is not None
    return False


def cmd_check(root):
    discovered = discover_tests(root)
    inv = load_inventory(root)
    wf_text = (root / '.github/workflows/podcast-ci.yml').read_text(encoding='utf-8')
    test_ci_cmd = json.loads((root / 'package.json').read_text(encoding='utf-8')).get('scripts', {}).get('test:ci', '')
    errors = [
        f'UNREGISTERED: {f} -> add to scripts/ci/test-inventory.json (fast/rest/local/excluded)'
        for f in sorted(discovered - set(inv))
    ] + [
        f'MISSING: {f} -> file not tracked on disk; remove from scripts/ci/test-inventory.json'
        for f in sorted(set(inv) - discovered)
    ]
    for f, meta in sorted(inv.items()):
        if f not in discovered:
            continue
        if not isinstance(meta, dict):
            errors.append(f'INVALID_GROUP: {f} -> metadata must be an object')
            continue
        unknown = sorted(set(meta) - ALLOWED_KEYS)
        if unknown:
            errors.append(f'UNKNOWN_KEY: {f} -> unsupported keys {unknown}')
        if 'scratch_env' in meta:
            val = meta['scratch_env']
            if not (isinstance(val, str) and ENV_NAME_RE.fullmatch(val)):
                errors.append(f'INVALID_SCRATCH_ENV: {f} -> scratch_env={val!r}; must be an env var name')
        group = meta.get('group')
        if group not in GROUPS:
            errors.append(f'INVALID_GROUP: {f} -> group={group!r}; use fast/rest/local/excluded')
        elif group == 'excluded' and not (isinstance(meta.get('reason'), str) and meta['reason'].strip()):
            errors.append(f'NO_REASON: {f} -> excluded entry must include a non-empty reason')
        elif group == 'fast' and not is_fast_referenced(f, wf_text, test_ci_cmd):
            errors.append(f'UNRUN_FAST: {f} -> not found in podcast-ci.yml or package.json test:ci')
    if errors:
        print('\n'.join(errors), file=sys.stderr)
        return 1
    print(f'OK: {len(discovered)} test files verified')
    return 0


def parse_result(path_str, rc, stdout, stderr):
    if path_str.endswith('.mjs'):
        def last_int(pat):
            hits = re.findall(pat, stdout, re.M)
            return int(hits[-1]) if hits else 0
        tests = last_int(r'^# tests (\d+)$')
        passed = last_int(r'^# pass (\d+)$')
        skipped = last_int(r'^# skipped (\d+)$')
        if rc != 0:
            return 'FAIL', tests, passed, skipped
        if tests == 0 or (passed == 0 and skipped == 0):
            return 'ZERO_TESTS', 0, 0, 0
        if passed == 0:
            return 'ALL_SKIPPED', tests, 0, skipped
        return 'PASS', tests, passed, skipped
    combined = f'{stderr}\n{stdout}'
    m = re.search(r'^Ran (\d+) tests? in ', combined, re.M)
    tests = int(m.group(1)) if m else 0
    sk = re.search(r'\bskipped=(\d+)', combined)
    skipped = int(sk.group(1)) if sk else 0
    if rc != 0:
        failed_methods = set(re.findall(r'^(?:FAIL|ERROR): ([^\s(]+ \([^)]+\))', combined, re.M))
        bad = len(failed_methods) if failed_methods else sum(
            int(x) for x in re.findall(r'\b(?:failures|errors)=(\d+)', combined)
        )
        return 'FAIL', tests, max(tests - skipped - bad, 0), skipped
    if tests == 0:
        return 'ZERO_TESTS', 0, 0, 0
    return ('ALL_SKIPPED', tests, 0, skipped) if skipped >= tests else ('PASS', tests, tests - skipped, skipped)


def run_one(root, path_str, meta):
    cmd = (
        ['node', '--test-reporter=tap', str(root / path_str)]
        if path_str.endswith('.mjs')
        else [sys.executable, str(root / path_str)]
    )
    cwd = root / meta['cwd'] if meta.get('cwd') else root
    env = os.environ.copy()
    if meta.get('cwd'):
        env['PYTHONPATH'] = f"{cwd}{os.pathsep}{env['PYTHONPATH']}" if env.get('PYTHONPATH') else str(cwd)
    timeout = int(meta.get('timeout', 240))
    start = time.monotonic()
    with contextlib.ExitStack() as stack:
        if meta.get('tmpdir') == 'cache':
            base = Path.home() / '.cache' / 'p3-ci-tmp'
            base.mkdir(parents=True, exist_ok=True)
            env['TMPDIR'] = stack.enter_context(tempfile.TemporaryDirectory(dir=base))
        if meta.get('scratch_env'):
            scratch_dir = stack.enter_context(tempfile.TemporaryDirectory(prefix='p3-scratch-'))
            env[meta['scratch_env']] = str(Path(scratch_dir).resolve())
        try:
            proc = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, timeout=timeout)
            status, tests, passed, skipped = parse_result(path_str, proc.returncode, proc.stdout, proc.stderr)
            output = f'{proc.stdout}\n{proc.stderr}'.strip()
        except subprocess.TimeoutExpired as exc:
            status, tests, passed, skipped = 'TIMEOUT', 0, 0, 0
            output = f'TIMEOUT after {timeout}s\n{to_text(exc.stdout)}\n{to_text(exc.stderr)}'.strip()
    return status, time.monotonic() - start, tests, passed, skipped, output


def cmd_run(root, group, shard, total):
    if group not in {'fast', 'rest', 'local'} or shard < 1 or total < 1 or shard > total:
        print(f'ERROR: invalid group/shard {group!r} {shard}/{total}', file=sys.stderr)
        return 1
    inv = load_inventory(root)
    selected = sorted(
        f for f, m in inv.items() if isinstance(m, dict) and m.get('group') == group
    )[shard - 1 :: total]
    if not selected:
        print(f'ERROR: no tests selected for {group} shard {shard}/{total}', file=sys.stderr)
        return 1
    rows, failures, t0 = [], [], time.monotonic()
    print(f'{"STATUS":<11} {"SEC":>6} {"TESTS":>5} {"PASS":>5} {"SKIP":>5}  FILE')
    for f in selected:
        status, elapsed, tests, passed, skipped, output = run_one(root, f, inv[f])
        rows.append(status)
        print(f'{status:<11} {elapsed:6.1f} {tests:5d} {passed:5d} {skipped:5d}  {f}', flush=True)
        if status != 'PASS':
            failures.append((f, status, output))
    print(f'TOTAL: {rows.count("PASS")}/{len(rows)} passed in {time.monotonic() - t0:.1f}s ({group} shard {shard}/{total})')
    for f, status, output in failures:
        print(f'\n--- {status}: {f} ---\n{format_failure(output)}', file=sys.stderr)
    return 0 if not failures else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    sub = parser.add_subparsers(dest='cmd', required=True)
    sub.add_parser('check')
    run_parser = sub.add_parser('run')
    run_parser.add_argument('group')
    run_parser.add_argument('shard', type=int)
    run_parser.add_argument('total', type=int)
    args = parser.parse_args()
    root = args.root.resolve()
    return cmd_check(root) if args.cmd == 'check' else cmd_run(root, args.group, args.shard, args.total)


if __name__ == '__main__':
    sys.exit(main())
