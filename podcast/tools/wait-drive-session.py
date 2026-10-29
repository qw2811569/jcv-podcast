#!/usr/bin/env python3
"""Poll local readiness from 15:35 through 16:30 Taipei; no Drive/model/lane writes."""
import sys
sys.dont_write_bytecode = True
import argparse, datetime, json, subprocess, time
from pathlib import Path

TAIPEI = datetime.timezone(datetime.timedelta(hours=8))


def wait_until_ready(attempt, *, start, deadline, now=time.monotonic, sleep=time.sleep, interval=300):
    """Use fixed five-minute slots; run a final attempt at the absolute cutoff."""
    number = 0
    tick = max(start, now())
    while True:
        delay = tick - now()
        if delay > 0:
            sleep(delay)
        number += 1
        final = now() >= deadline
        value = attempt(number, final)
        if value is not None:
            return value
        if final or now() >= deadline:
            return None
        tick = min(deadline, max(tick + interval, now()))


def main(argv=None, *, wall_now=None, now=time.monotonic, sleep=time.sleep, runner=subprocess.run):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bridge-exec', type=Path, required=True)
    parser.add_argument('--root', type=Path, required=True, help='New UTC run directory beneath this local root')
    parser.add_argument('--method-root', type=Path, required=True)
    parser.add_argument('--episode', required=True)
    parser.add_argument('--air-date', required=True)
    parser.add_argument('--slot', choices=['wed', 'fri'], required=True)
    args = parser.parse_args(argv)
    current = wall_now or datetime.datetime.now(TAIPEI)
    if current.astimezone(TAIPEI).date().isoformat() != args.air_date:
        raise SystemExit('NOT_TARGET_TAIPEI_DAY')
    start_at = datetime.datetime.fromisoformat(args.air_date + 'T15:35:00').replace(tzinfo=TAIPEI)
    cutoff = datetime.datetime.fromisoformat(args.air_date + 'T16:30:00').replace(tzinfo=TAIPEI)
    clock = now()
    start = clock + (start_at - current).total_seconds()
    deadline = clock + (cutoff - current).total_seconds()
    tools = Path(__file__).resolve().parent
    run = args.root.resolve() / datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    run.mkdir(parents=True, exist_ok=False)
    last = {}

    def attempt(number, final):
        snapshot = run / f'{number:02d}-snapshot.json'
        output = run / f'{number:02d}-packet'
        commands = [
            ['node', str(tools / 'read-drive-formal-inputs.mjs'), '--bridge-exec', str(args.bridge_exec.resolve()),
             '--out', str(snapshot), '--episode', args.episode, '--air-date', args.air_date, '--slot', args.slot],
            ['node', str(tools / 'prepare-drive-session.mjs'), '--snapshot', str(snapshot), '--out', str(output),
             '--data-as-of', args.air_date, '--method-root', str(args.method_root.resolve())],
        ]
        for index, command in enumerate(commands):
            # If collection crosses 16:30, release its available originals immediately.
            if index == 1 and (final or now() >= deadline):
                command.append('--deadline-reached')
            try:
                result = runner(command, capture_output=True, timeout=195 if index == 0 else 30)
            except subprocess.TimeoutExpired:
                raise SystemExit('READINESS_COMMAND_TIMEOUT_STOP_NO_RETRY')
            (run / f'{number:02d}-{index}.log').write_bytes(result.stdout + result.stderr)
            if result.returncode != 0:
                if index == 1 and result.returncode == 3:
                    last.update(json.loads((output / 'readiness.json').read_text()))
                    last['readiness'] = str(output / 'readiness.json')
                    print(json.dumps({'attempt': number, **last}), flush=True)
                    return None
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
        manifest = output / 'upload-manifest.json'
        value = json.loads(manifest.read_text())
        if (value.get('episode') != args.episode or value.get('dryrun') or not value.get('ready')
                or value.get('status') not in {'READY', 'READY_PARTIAL'}):
            raise SystemExit('MANIFEST_NOT_CURRENT_READY')
        pointer = {'status': value['status'], 'episode': args.episode, 'manifest': str(manifest),
                   'core_ready': value['core_ready'], 'gaps': value['gaps'], 'core_gaps': value['core_gaps']}
        (run / 'ready.json').write_text(json.dumps(pointer, indent=2) + '\n')
        print(json.dumps(pointer), flush=True)
        return pointer

    result = wait_until_ready(attempt, start=start, deadline=deadline, now=now, sleep=sleep)
    if result is None:
        stopped = {**last, 'status': 'STOPPED', 'reason': '16:30 Taipei cutoff; no research originals', 'run': str(run)}
        (run / 'stopped.json').write_text(json.dumps(stopped, indent=2) + '\n')
        print(json.dumps(stopped), flush=True)
        return 3
    return 0


if __name__ == '__main__': raise SystemExit(main())
