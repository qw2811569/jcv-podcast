#!/usr/bin/env python3
"""Poll Wednesday 15:35–16:30 / Friday 15:35 first / 18:40 supplement Taipei; no Drive/model/lane writes."""
import sys
sys.dont_write_bytecode = True
import argparse, base64, datetime, hashlib, importlib.util, json, os, re, subprocess, time
from pathlib import Path

status_spec = importlib.util.spec_from_file_location('feed_status', Path(__file__).parent/'lib/feed-status.py')
feed_status = importlib.util.module_from_spec(status_spec); status_spec.loader.exec_module(feed_status)

TAIPEI = datetime.timezone(datetime.timedelta(hours=8))


def collector_error(snapshot, wrapper_output):
    """Keep remote diagnostics without giving an error receipt retry authority."""
    text = wrapper_output.decode(errors='replace')
    witness = snapshot.with_name(snapshot.stem + '-error.json')
    if not witness.exists(): return text
    try:
        if witness.is_symlink(): raise ValueError('COLLECTOR_ERROR_RECEIPT_SYMLINK')
        receipt = json.loads(witness.read_bytes())
        stage = receipt.get('stage')
        if not isinstance(stage, str) or not re.fullmatch(r'(?:plan|batch-[1-9][0-9]*|verify)', stage):
            raise ValueError('COLLECTOR_ERROR_STAGE_INVALID')
        suffix = '-bridge-error.txt' if receipt.get('failure_kind') == 'bridge_process' else '.json'
        original = snapshot.with_name(snapshot.stem + '-' + stage + suffix)
        if receipt.get('isolated_output') != str(original) or original.is_symlink():
            raise ValueError('COLLECTOR_ERROR_OUTPUT_OUTSIDE_ATTEMPT')
        with original.open('rb') as source:
            raw = source.read(18 * 1024 * 1024 + 1)
        if len(raw) > 18 * 1024 * 1024: raise ValueError('COLLECTOR_ERROR_OUTPUT_CAPACITY')
        return text + '\n' + raw.decode(errors='replace')
    except (OSError, ValueError, TypeError, AttributeError) as error:
        return text + '\nCOLLECTOR_ORIGINAL_ERROR_UNAVAILABLE: ' + str(error)


def slot_window(air_date, slot, feed_number=1):
    if slot not in ('wed', 'fri') or feed_number not in (1, 2) or (slot == 'wed' and feed_number != 1):
        raise ValueError('INVALID_FEED_SLOT')
    start, cutoff = ('18:40:00', '19:35:00') if feed_number == 2 else (('15:35:00', '16:30:00') if slot == 'wed' else ('15:35:00', '16:00:00'))
    return tuple(datetime.datetime.fromisoformat(air_date + 'T' + value).replace(tzinfo=TAIPEI) for value in (start, cutoff))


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
    parser.add_argument('--feed-number', type=int, choices=[1, 2], default=1)
    parser.add_argument('--previous-manifest', type=Path)
    parser.add_argument('--feed-status-root', type=Path)
    parser.add_argument('--notification-root', type=Path, default=Path('/home/chenkuichen/app/jcv-podcast/podcast'))
    parser.add_argument('--late-first', action='store_true', help='18:40 recovery before any first upload intent')
    args = parser.parse_args(argv)
    if (args.feed_number == 2) != bool(args.previous_manifest) or (args.slot == 'wed' and args.feed_number != 1):
        parser.error('second Friday feed requires first manifest; Wednesday has one feed')
    current = wall_now or datetime.datetime.now(TAIPEI)
    if current.astimezone(TAIPEI).date().isoformat() != args.air_date:
        raise SystemExit('NOT_TARGET_TAIPEI_DAY')
    if args.late_first and (args.slot != 'fri' or args.feed_number != 1):
        parser.error('late first is Friday feed 1 only')
    start_at, cutoff = slot_window(args.air_date, args.slot, 2 if args.late_first else args.feed_number)
    cutoff_time = cutoff.strftime('%H:%M:%S')
    clock = now()
    start = clock + (start_at - current).total_seconds()
    deadline = clock + (cutoff - current).total_seconds()
    tools = Path(__file__).resolve().parent
    root = args.root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    stop_marker = root / (f'{args.air_date}-{args.slot}' + (f'-{args.feed_number}' if args.slot == 'fri' else '') + '.STOPPED.json')
    if stop_marker.exists() or stop_marker.is_symlink():
        raise SystemExit('READINESS_SLOT_ALREADY_STOPPED: ' + str(stop_marker))
    run = args.root.resolve() / datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    run.mkdir(parents=True, exist_ok=False)
    history = feed_status.FeedStatus(args.feed_status_root or run, date=args.air_date, slot=args.slot,
                                    episode=None if args.episode == 'auto' else args.episode,
                                    notification_root=args.notification_root)
    last = {}
    pinned_episode = None
    last_snapshot = None

    def save_stop(stopped):
        stopped.update(air_date=args.air_date, slot=args.slot,
                       date_label=start_at.strftime('%Y-%m-%d(%a)'), feed_number=args.feed_number)
        raw = (json.dumps(stopped, indent=2) + '\n').encode()
        (run / 'stopped.json').write_bytes(raw)
        # The first terminal result is immutable across all later UTC run directories.
        try:
            with stop_marker.open('xb') as output:
                output.write(raw); output.flush(); os.fsync(output.fileno())
        except FileExistsError:
            pass
        directory = os.open(root, os.O_RDONLY)
        try: os.fsync(directory)
        finally: os.close(directory)

    def attempt(number, final):
        nonlocal pinned_episode, last_snapshot
        snapshot = run / f'{number:02d}-snapshot.json'
        reuse_snapshot = now() >= deadline
        if reuse_snapshot:
            if last_snapshot is None: return None
            snapshot = last_snapshot
        output = run / f'{number:02d}-packet'
        commands = [
            ['node', str(tools / 'read-drive-formal-inputs.mjs'), '--bridge-exec', str(args.bridge_exec.resolve()),
             '--out', str(snapshot), '--episode', pinned_episode or args.episode, '--air-date', args.air_date, '--slot', args.slot],
            ['node', str(tools / 'prepare-drive-session.mjs'), '--snapshot', str(snapshot), '--out', str(output),
             '--data-as-of', args.air_date, '--method-root', str(args.method_root.resolve()), '--feed-number', str(args.feed_number)],
        ]
        if args.previous_manifest:
            commands[1] += ['--previous-manifest', str(args.previous_manifest.resolve())]
        for index, command in enumerate(commands):
            if index == 0 and reuse_snapshot: continue
            if index == 1:
                current = json.loads(snapshot.read_text())
                if pinned_episode is None:
                    pinned_episode = current['episode']
                elif current['episode'] != pinned_episode:
                    raise SystemExit('PINNED_EPISODE_CHANGED')
                history.episode = pinned_episode
                data_date = args.air_date
                for row in current.get('files', []):
                    if row.get('path') == f'{pinned_episode}/cowork/brief.research.json':
                        brief = json.loads(base64.b64decode(row['base64']))
                        data_date = brief.get('data_as_of') or data_date
                        break
                command[command.index('--data-as-of') + 1] = data_date
            # At cutoff only reuse the last completed snapshot for local partial preparation; no new remote read.
            if index == 1 and (final or now() >= deadline):
                command.append('--deadline-reached')
            phase = 'collect' if index == 0 else 'prepare'
            intent = history.record(phase, 'STARTED', missing=last.get('gaps', []))
            try:
                timeout = 30
                if index == 0:
                    timeout = min(915, deadline - now())
                    if timeout <= 0: return None
                    command += ['--timeout-ms', str(min(900000, max(1, int(timeout * 1000))))]
                result = runner(command, capture_output=True, timeout=timeout)
            except subprocess.TimeoutExpired as error:
                raw_error = str(error).encode() + b'\n' + (error.stdout or b'') + (error.stderr or b'')
                history.record(phase, 'ERROR', error=collector_error(snapshot, raw_error) if index == 0 else raw_error.decode(errors='replace'),
                               missing=last.get('gaps', []), attempt_id=intent['attempt_id'])
                raise SystemExit('READINESS_COMMAND_TIMEOUT_STOP_NO_RETRY')
            except BaseException as error:
                history.record(phase, 'ERROR', error=str(error), attempt_id=intent['attempt_id'])
                raise
            (run / f'{number:02d}-{index}.log').write_bytes(result.stdout + result.stderr)
            details = {}
            if index == 0 and result.returncode == 0:
                details = json.loads(snapshot.read_text())
                history.episode = details['episode']
            elif index == 1 and (output/'readiness.json').is_file():
                details = json.loads((output/'readiness.json').read_text())
            history.record(phase, details.get('status', 'OK' if result.returncode == 0 else 'ERROR'),
                error=(collector_error(snapshot, result.stdout+result.stderr) if index == 0 else
                       (result.stdout+result.stderr).decode(errors='replace')) if result.returncode else '',
                missing=(details.get('gaps') or []) + ((details.get('card_gaps') or []) if index == 0 else []),
                attempt_id=intent['attempt_id'])
            if result.returncode != 0:
                if index == 0:
                    gap = f'REGISTRY_TARGET_MISSING: {args.air_date} {args.slot}; waiting for upstream episode initialization'
                    # The existing Node reader wraps a remote ValueError as exit 1.
                    # Non-transport upstream/source drift errors and N2 read-only transport
                    # failures (bridge_process / closedObserved=False on plan/batch-*/verify)
                    # retry within the slot window; upload or UNKNOWN never retry.
                    direct = result.returncode == 3 and gap in (result.stdout + result.stderr).decode(errors='replace')
                    error_file = snapshot.with_name(snapshot.stem + '-error.json')
                    remote = False
                    if error_file.is_file() and not snapshot.exists():
                        receipt = json.loads(error_file.read_text())
                        remote = (receipt.get('closedObserved') is True and receipt.get('exitCode') == 1
                                  and receipt.get('stage') == 'plan' and receipt.get('upstream_gap') == gap)
                    drift = receipt.get('transient_source_drift') if error_file.is_file() and not snapshot.exists() else None
                    drift_path = drift.removeprefix('SOURCE_ABSENT_ANCHOR_CHANGED: ') if isinstance(drift,str) else ''
                    expected = pinned_episode or args.episode
                    if (error_file.is_file() and not snapshot.exists() and receipt.get('closedObserved') is True
                            and receipt.get('exitCode') == 1 and re.fullmatch(r'(?:batch-[1-9][0-9]*|verify)',str(receipt.get('stage')))
                            and drift == 'SOURCE_ABSENT_ANCHOR_CHANGED: '+drift_path
                            and re.fullmatch(r'ep[1-9][0-9]*/cowork/brief\.research\.json',drift_path)
                            and (expected=='auto' or drift_path.startswith(expected+'/'))):
                        last.update(status='WAITING_SOURCE_STABLE',source_gap=drift,collector_exit=1)
                        print(json.dumps({'attempt':number,**last}),flush=True)
                        return None
                    if (error_file.is_file() and not snapshot.exists()
                            and receipt.get('closedObserved') is True and receipt.get('exitCode') == 1
                            and re.fullmatch(r'(?:plan|batch-[1-9][0-9]*|verify)', str(receipt.get('stage')))
                            and isinstance(drift, str) and re.fullmatch(r'SOURCE_CHANGED_DURING_READ: [^\r\n]+', drift)):
                        last.update(status='WAITING_SOURCE_STABLE', source_gap=drift, collector_exit=1)
                        print(json.dumps({'attempt': number, **last}), flush=True)
                        return None
                    if (error_file.is_file() and not snapshot.exists()
                            and re.fullmatch(r'(?:plan|batch-[1-9][0-9]*|verify)', str(receipt.get('stage')))
                            and (receipt.get('failure_kind') == 'bridge_process' or receipt.get('closedObserved') is False)):
                        last.update(
                            status='WAITING_TRANSPORT',
                            transport_error=receipt.get('failure_kind') or 'closed_not_observed',
                            stage=receipt.get('stage'),
                            collector_exit=result.returncode,
                        )
                        print(json.dumps({'attempt': number, **last}), flush=True)
                        return None
                    if direct or remote:
                        last.update(status='WAITING_UPSTREAM', upstream_gap=gap, collector_exit=3)
                        print(json.dumps({'attempt': number, **last}), flush=True)
                        return None
                if index == 1 and result.returncode == 3:
                    last.update(json.loads((output / 'readiness.json').read_text()))
                    last['readiness'] = str(output / 'readiness.json')
                    print(json.dumps({'attempt': number, **last}), flush=True)
                    return None
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
            if index == 0: last_snapshot = snapshot
        manifest = output / 'upload-manifest.json'
        value = json.loads(manifest.read_text())
        if (value.get('episode') != pinned_episode or value.get('dryrun') or not value.get('ready')
                or value.get('status') not in {'READY', 'READY_PARTIAL'}):
            raise SystemExit('MANIFEST_NOT_CURRENT_READY')
        pointer = {'status': value['status'], 'episode': pinned_episode, 'feed_number': args.feed_number, 'manifest': str(manifest),
                   'file_count': len(value.get('files', [])) if isinstance(value.get('files'), list) else 0,
                   'core_ready': value['core_ready'], 'gaps': value['gaps'], 'core_gaps': value['core_gaps'],
                   'captured_at':current['at_utc'],'formal_snapshot':str(snapshot),'formal_snapshot_sha256':hashlib.sha256(snapshot.read_bytes()).hexdigest(),
                   'manifest_sha256':hashlib.sha256(manifest.read_bytes()).hexdigest()}
        temporary=run/'.ready.json.tmp'
        temporary.write_text(json.dumps(pointer, indent=2)+'\n')
        os.replace(temporary,run/'ready.json')
        print(json.dumps(pointer), flush=True)
        return pointer

    try:
        result = wait_until_ready(attempt, start=start, deadline=deadline, now=now, sleep=sleep)
    except (Exception, SystemExit) as error:
        stopped = {**last, 'status': 'STOPPED', 'reason': str(error), 'run': str(run),
                   'episode': pinned_episode, 'air_date': args.air_date, 'slot': args.slot,
                   'date_label': start_at.strftime('%Y-%m-%d(%a)'), 'models': 0, 'external_mutations': 0}
        save_stop(stopped)
        print(json.dumps(stopped), flush=True)
        raise
    if result is None:
        if last.get('status') == 'WAITING_TRANSPORT':
            reason = (f"{cutoff_time[:5]} Taipei cutoff; transport failed at "
                      f"stage={last.get('stage') or 'unknown'} ({last.get('transport_error') or 'bridge_process'})")
        else:
            reason = cutoff_time[:5] + ' Taipei cutoff; no research originals'
        stopped = {**last, 'status': 'STOPPED', 'reason': reason, 'run': str(run)}
        save_stop(stopped)
        print(json.dumps(stopped), flush=True)
        return 3
    return 0


if __name__ == '__main__': raise SystemExit(main())
