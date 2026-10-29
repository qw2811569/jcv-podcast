#!/usr/bin/env python3
"""Bounded local readiness polling; no Drive writes, model calls or lane execution."""
import sys
sys.dont_write_bytecode = True
import argparse, datetime, json, subprocess, time
from pathlib import Path


def wait_until_ready(attempt, *, now=time.monotonic, sleep=time.sleep, limit=7200, interval=300):
    deadline = now() + limit
    number = 0
    while now() < deadline:
        number += 1
        value = attempt(number, deadline - now())
        if value is not None: return value
        remaining = deadline - now()
        if remaining <= 0: break
        sleep(min(interval, remaining))
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bridge-exec', type=Path, required=True)
    parser.add_argument('--root', type=Path, required=True, help='Local output root; new UTC run directory created beneath it')
    parser.add_argument('--method-root', type=Path, required=True)
    parser.add_argument('--episode', required=True)
    parser.add_argument('--air-date', required=True)
    parser.add_argument('--slot', choices=['wed', 'fri'], required=True)
    args = parser.parse_args()
    if datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date().isoformat() != args.air_date:
        raise SystemExit('NOT_TARGET_TAIPEI_DAY')
    tools = Path(__file__).resolve().parent
    run = args.root.resolve() / datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    run.mkdir(parents=True, exist_ok=False)
    def attempt(number, remaining):
        if remaining < 1: return None
        snapshot = run / f'{number:02d}-snapshot.json'
        output = run / f'{number:02d}-packet'
        commands = [
            ['node', str(tools / 'read-drive-formal-inputs.mjs'), '--bridge-exec', str(args.bridge_exec.resolve()),
             '--out', str(snapshot), '--episode', args.episode, '--air-date', args.air_date, '--slot', args.slot],
            ['node', str(tools / 'prepare-drive-session.mjs'), '--snapshot', str(snapshot), '--out', str(output),
             '--data-as-of', args.air_date, '--method-root', str(args.method_root.resolve())],
        ]
        started = time.monotonic()
        for index, command in enumerate(commands):
            budget = remaining - (time.monotonic() - started)
            if budget < 1: return None
            try:
                result = subprocess.run(command, capture_output=True, timeout=min(195, budget))
            except subprocess.TimeoutExpired:
                raise SystemExit('READINESS_COMMAND_TIMEOUT_STOP_NO_RETRY')
            (run / f'{number:02d}-{index}.log').write_bytes(result.stdout + result.stderr)
            if result.returncode != 0:
                if index == 1 and result.returncode == 3:
                    print(json.dumps({'attempt': number, 'status': 'NOT_READY', 'readiness': str(output / 'readiness.json')}), flush=True)
                    return None
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
        manifest = output / 'upload-manifest.json'
        value = json.loads(manifest.read_text())
        if value.get('episode') != args.episode or value.get('dryrun') or not value.get('ready'):
            raise SystemExit('MANIFEST_NOT_CURRENT_READY')
        pointer = {'status': 'READY', 'episode': args.episode, 'manifest': str(manifest)}
        (run / 'ready.json').write_text(json.dumps(pointer, indent=2) + '\n')
        print(json.dumps(pointer), flush=True)
        return pointer
    result = wait_until_ready(attempt)
    if result is None:
        (run / 'stopped.json').write_text(json.dumps({'status': 'NOT_READY', 'reason': 'two-hour deadline'}) + '\n')
        print(json.dumps({'status': 'NOT_READY', 'reason': 'two-hour deadline', 'run': str(run)}))
        return 3
    return 0


if __name__ == '__main__': raise SystemExit(main())
