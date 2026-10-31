#!/usr/bin/env python3
"""One Taipei Wednesday/Friday feed slot; no formal write or Notion access."""
import sys
sys.dont_write_bytecode = True
import argparse
import datetime
import fcntl
import hashlib
import json
import os
import subprocess
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NODE = 'node'
TAIPEI = datetime.timezone(datetime.timedelta(hours=8))


def slot_for(now, completed_slots=()):
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError('AWARE_CLOCK_REQUIRED')
    local = now.astimezone(TAIPEI)
    slot = {2: 'wed', 4: 'fri'}.get(local.weekday())
    if not slot or (local.hour, local.minute) < (15, 35):
        return None
    date = local.date().isoformat()
    return None if f'{date}:{slot}' in completed_slots else (date, slot)


def market_closure(date):
    module = (ROOT / 'podcast/tools/lib/market-closure.mjs').as_uri()
    result = subprocess.run([NODE, '--input-type=module', '-e',
        'import {confirmedDualMarketClosure} from ' + json.dumps(module) + ';'
        'console.log(JSON.stringify(confirmedDualMarketClosure(process.argv[1])))', date],
        capture_output=True, text=True, timeout=10, check=True)
    return json.loads(result.stdout)


def no_slot_receipt(now):
    local = now.astimezone(TAIPEI)
    date = local.date().isoformat()
    reason = 'NON_FEED_DAY' if local.weekday() not in (2, 4) else 'BEFORE_FEED_TIME'
    closure = market_closure(date) if local.weekday() in (2, 4) else None
    if slot_for(now) is not None and closure is None:
        return None
    return {'status': 'MARKET_CLOSED' if closure else 'NO_SLOT', 'reason': closure or reason,
            'date': date, 'date_label': local.strftime('%Y-%m-%d(%a)'), 'external_mutations': 0}


def attempt_models(ready, attempt):
    """Retry only a proved pre-execution capacity refusal; keep one packet identity."""
    history = []
    for model in ('gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-sol'):
        result = attempt(model, ready)
        history.append({'model': model, **result})
        if result.get('status') == 'DONE' and result.get('episode') == ready.get('episode'):
            return {**result, 'model_attempts': history}
        if result.get('status') != 'CAPACITY' or result.get('pre_execution') is not True \
                or result.get('external_mutations') != 0:
            break
    return {'status': 'STOPPED', 'reason': 'model failed or external mutation not proven absent',
            'model_attempts': history}


def pre_execution_capacity(raw):
    """A CLI turn failure before any item began proves the agent made no tool call."""
    try:
        events = [json.loads(line) for line in raw.splitlines() if line.strip()]
    except json.JSONDecodeError:
        return False
    if not events or any(not isinstance(event, dict) or event.get('type') not in {'thread.started', 'turn.started', 'turn.failed', 'error'} for event in events):
        return False
    if any('at capacity' not in str(event.get('message', '')).lower()
           for event in events if event.get('type') == 'error'):
        return False
    failed = [event for event in events if event.get('type') == 'turn.failed']
    return len(failed) == 1 and 'at capacity' in str(failed[0].get('error', {}).get('message', '')).lower()


def validate_destinations(manifest):
    # market-narrative (the third brief folder) is read-only, never a destination.
    for group, folder in (('files', '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'),
                          ('method_candidates', '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW')):
        for row in manifest.get(group, []):
            if row.get('folder_id') != folder:
                raise ValueError('DRIVE_FOLDER_OUTSIDE_SCOPE')


def plan_method_updates(manifest, inventory):
    """Plan existing-ID updates only from a complete, raw-readback inventory.

    The uploader still performs the existing before/update/readback sequence.
    This function has no transport and cannot create missing Drive files.
    """
    validate_destinations(manifest)
    folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
    if inventory.get('folder_id') != folder or inventory.get('complete') is not True \
            or not isinstance(inventory.get('files'), list):
        raise ValueError('METHOD_INVENTORY_INCOMPLETE')
    plan = []
    for expected in manifest.get('method_candidates', []):
        name = expected['file_name']
        found = [row for row in inventory['files'] if row.get('name') == name]
        if len(found) != 1:
            raise ValueError('METHOD_EXISTING_UNIQUE_REQUIRED: ' + name)
        existing = found[0]
        if not existing.get('id') or existing.get('parents') != [folder] \
                or existing.get('mime_type') != expected['mime_type'] \
                or not re.fullmatch(r'[a-f0-9]{64}', existing.get('raw_sha256', '')):
            raise ValueError('METHOD_RAW_INVENTORY_INVALID: ' + name)
        local = Path(expected['local_path'])
        if local.is_symlink() or not local.is_file() or local.stat().st_size != expected['bytes'] \
                or hashlib.sha256(local.read_bytes()).hexdigest() != expected['sha256']:
            raise ValueError('METHOD_LOCAL_BYTES_DRIFT: ' + name)
        plan.append({'file_name': name, 'file_id': existing['id'], 'folder_id': folder,
                     'operation': 'reuse' if existing['raw_sha256'] == expected['sha256'] else 'update',
                     'before_sha256': existing['raw_sha256'], 'sha256': expected['sha256']})
    return {'status': 'PLANNED_EXISTING_IDS_ONLY', 'external_mutations': 0, 'methods': plan}


def verify_upload_receipt(ready, delivered):
    if delivered.get('status') != 'DONE' or delivered.get('episode') != ready['episode'] \
            or delivered.get('source_manifest_sha256') != ready['manifest_sha256'] \
            or delivered.get('packet_id') != '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt':
        raise ValueError('UPLOAD_RECEIPT_IDENTITY_MISMATCH')
    if hashlib.sha256(Path(ready['manifest']).read_bytes()).hexdigest() != ready['manifest_sha256']:
        raise ValueError('SOURCE_MANIFEST_CHANGED')
    original = json.loads(Path(ready['manifest']).read_text())
    validate_destinations(original)
    final_path = Path(delivered['final_manifest_path']).resolve()
    if final_path.name != 'final-upload-manifest.json' or final_path.parent != Path(ready['manifest']).resolve().parent:
        raise ValueError('FINAL_MANIFEST_OUTSIDE_ATTEMPT')
    raw = final_path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != delivered.get('final_manifest_sha256'):
        raise ValueError('FINAL_MANIFEST_SHA_MISMATCH')
    final = json.loads(raw)
    if {key: value for key, value in final.items() if key != 'files'} != {key: value for key, value in original.items() if key != 'files'} \
            or len(final['files']) != len(original['files']):
        raise ValueError('FINAL_MANIFEST_STRUCTURE_CHANGED')
    seen = set()
    verified = delivered.get('verified_files')
    if not isinstance(verified, list) or len(verified) != len(final['files']):
        raise ValueError('DRIVE_READBACK_INCOMPLETE')
    for before, after, witness in zip(original['files'], final['files'], verified):
        if before['source'] == 'generated routing note':
            if any(before.get(key) != after.get(key) for key in before if key not in {'local_path', 'bytes', 'sha256'}):
                raise ValueError('FINAL_NOTE_SCOPE_CHANGED')
        elif before != after:
            raise ValueError('SOURCE_MANIFEST_CHANGED')
        if Path(after['local_path']).is_symlink():
            raise ValueError('LOCAL_FINAL_SYMLINK')
        local = Path(after['local_path']).resolve()
        if before['source'] == 'generated routing note':
            if local.name != 'START-HERE-final.md' or local.parent != final_path.parent:
                raise ValueError('FINAL_NOTE_OUTSIDE_ATTEMPT')
            note = local.read_text()
            if not (('當週最新週評檔名：' in note and '一句主命題：' in note) or '週評缺件：' in note):
                raise ValueError('NARRATIVE_SOURCE_OR_GAP_MISSING')
        if not local.is_file() or hashlib.sha256(local.read_bytes()).hexdigest() != after['sha256'] \
                or local.stat().st_size != after['bytes']:
            raise ValueError('LOCAL_FINAL_BYTES_DRIFT')
        if after['folder_id'] != '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ':
            raise ValueError('DRIVE_FOLDER_OUTSIDE_SCOPE')
        if witness.get('local_path') != after['local_path'] or witness.get('bytes') != after['bytes'] \
                or witness.get('sha256') != after['sha256'] or witness.get('readback_sha256') != after['sha256'] \
                or not witness.get('drive_id') or witness['drive_id'] in seen:
            raise ValueError('DRIVE_READBACK_INCOMPLETE')
        seen.add(witness['drive_id'])
    methods = delivered.get('verified_methods')
    if not isinstance(methods, list) or len(methods) != len(original.get('method_candidates', [])):
        raise ValueError('METHOD_READBACK_INCOMPLETE')
    for expected, witness in zip(original.get('method_candidates', []), methods):
        method_path = Path(expected['local_path'])
        if method_path.is_symlink() or not method_path.is_file() \
                or len(method_path.read_bytes()) != expected['bytes'] \
                or hashlib.sha256(method_path.read_bytes()).hexdigest() != expected['sha256']:
            raise ValueError('METHOD_LOCAL_BYTES_DRIFT')
        if witness.get('file_name') != expected['file_name'] or witness.get('bytes') != expected['bytes'] \
                or witness.get('sha256') != expected['sha256'] or witness.get('readback_sha256') != expected['sha256']:
            raise ValueError('METHOD_READBACK_INCOMPLETE')
    packet = final['files'][-1]
    if not packet.get('publish_last') or packet.get('file_id') != delivered['packet_id'] \
            or delivered.get('packet_raw_sha256') != packet['sha256']:
        raise ValueError('PACKET_LAST_READBACK_MISMATCH')
    if not isinstance(delivered.get('external_mutations'), int) or delivered['external_mutations'] < 0:
        raise ValueError('EXTERNAL_MUTATION_COUNT_MISSING')
    return delivered


def execute_slot(now, state_root, prepare, upload):
    """Persist the slot intent before any uploader can mutate Drive."""
    skipped = no_slot_receipt(now)
    if skipped is not None:
        receipt = Path(state_root) / 'noops' / (skipped['date'] + '.json')
        receipt.parent.mkdir(parents=True, exist_ok=True)
        # Immutable daily receipt; never replace a previous slot outcome or lock.
        try:
            with receipt.open('x') as output:
                output.write(json.dumps(skipped, ensure_ascii=False, indent=2) + '\n')
        except FileExistsError:
            pass
        return {**skipped, 'receipt': str(receipt)}
    slot = slot_for(now)
    date, kind = slot
    return execute_once(state_root, f'{date}-{kind}', {'date': date, 'slot': kind},
                        lambda: prepare(date, kind), upload)


def execute_once(state_root, key, identity, prepare, upload):
    """One persistent intent per natural slot or approved replay, including unknown outcomes."""
    root = Path(state_root)
    root.mkdir(parents=True, exist_ok=True)
    state_file = root / (key + '.json')
    with (root / (key + '.lock')).open('a+b') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'status': 'BUSY', **identity}
        if state_file.exists():
            previous = json.loads(state_file.read_text())
            return {'status': 'ALREADY_DONE' if previous.get('status') == 'DONE' else 'ALREADY_STOPPED',
                    **identity, 'previous': previous}

        def save(value):
            temporary = state_file.with_suffix('.json.tmp')
            temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
            os.replace(temporary, state_file)
            return value

        try:
            ready = prepare()
            if ready.get('status') not in {'READY', 'READY_PARTIAL'}:
                return save({'status': 'STOPPED', **identity,
                             'reason': ready.get('reason', 'preparation did not return a ready packet'), 'preparation': ready})
            save({'status': 'UPLOAD_INTENT_UNKNOWN', **identity, 'preparation': ready})
            delivered = upload(ready)
            if delivered.get('status') != 'DONE' or delivered.get('episode') != ready.get('episode'):
                return save({'status': 'STOPPED', **identity,
                             'reason': 'upload did not prove same-episode DONE; inspect external readback', 'preparation': ready,
                             'upload': delivered})
            return save({'status': 'DONE', **identity,
                         'preparation': ready, 'upload': delivered})
        except Exception as error:
            return save({'status': 'STOPPED', **identity,
                         'reason': f'{type(error).__name__}: {error}'})


def replay_ready(manifest_path, expected_sha):
    """Only the approved EP68 raw manifest; no new collection or changed source bytes."""
    if manifest_path.is_symlink() or hashlib.sha256(manifest_path.read_bytes()).hexdigest() != expected_sha:
        raise ValueError('REPLAY_MANIFEST_PIN_MISMATCH')
    manifest = json.loads(manifest_path.read_bytes())
    if manifest.get('episode') != 'ep68' or manifest.get('ready') is not True or manifest.get('dryrun') is not False \
            or manifest.get('status') not in {'READY', 'READY_PARTIAL'}:
        raise ValueError('REPLAY_EP68_READY_REQUIRED')
    validate_destinations(manifest)
    files = manifest.get('files', [])
    if not files or not files[-1].get('publish_last') or files[-1].get('file_id') != '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt':
        raise ValueError('REPLAY_PACKET_REQUIRED')
    for row in files + manifest.get('method_candidates', []):
        path = Path(row['local_path'])
        if path.is_symlink() or not path.is_file() or path.stat().st_size != row['bytes'] \
                or hashlib.sha256(path.read_bytes()).hexdigest() != row['sha256']:
            raise ValueError('REPLAY_LOCAL_BYTES_DRIFT')
    packet = json.loads(Path(files[-1]['local_path']).read_bytes())
    if set(packet) != {'episode', 'air_date', 'slot', 'data_as_of', 'phase'} or packet['episode'] != 'ep68' \
            or packet['air_date'] != '2026-10-30' or packet['slot'] != 'fri' or packet['phase'] != 'writing' \
            or datetime.date.fromisoformat(packet['data_as_of']) > datetime.date(2026, 10, 30):
        raise ValueError('REPLAY_PACKET_IDENTITY_MISMATCH')
    return {'status': manifest['status'], 'episode': 'ep68', 'manifest': str(manifest_path.resolve()),
            'manifest_sha256': expected_sha}


def execute_replay(now, state_root, ready, upload):
    if ready.get('episode') != 'ep68':
        raise ValueError('REPLAY_EP68_READY_REQUIRED')
    # The key excludes manifest SHA and invocation date: changing either cannot reset quota.
    return execute_once(state_root, 'ep68-2026-10-30-replay',
        {'episode': 'ep68', 'replay': True, 'invoked_at': now.astimezone(TAIPEI).strftime('%Y-%m-%d(%a) %H:%M:%S%z')},
        lambda: ready, upload)


def verify_only(date, registry_path, source_root, expected_episode=None):
    """Offline path inventory only. Never invokes Bridge, Drive, a model, or a lane."""
    day = datetime.date.fromisoformat(date)
    now = datetime.datetime.combine(day, datetime.time(15, 35), TAIPEI)
    registry = json.loads(registry_path.read_text()) if registry_path.is_file() else {}
    matches = [(key, entry) for key, entry in registry.get('episodes', {}).items()
               if entry.get('air_date') == date and entry.get('status') != 'cancelled']
    if len(matches) > 1:
        raise ValueError('REGISTRY_DATE_AMBIGUOUS')
    selected, entry = matches[0] if matches else (None, {})
    episode = selected or expected_episode
    if episode is not None and not re.fullmatch(r'ep[1-9][0-9]*', episode):
        raise ValueError('INVALID_EPISODE')
    if selected and expected_episode and selected != expected_episode:
        raise ValueError('EXPECTED_EPISODE_MISMATCH')
    slot = {2: 'wed', 4: 'fri'}.get(day.weekday())
    blockers = []
    if not selected:
        blockers.append('REGISTRY_TARGET_MISSING')
    elif registry.get('active_episode') != selected or entry.get('status') != 'in_production' or entry.get('slot_type') != slot:
        blockers.append('REGISTRY_NOT_CURRENT_WRITABLE_SLOT')
    paths = [f'{episode}/cowork/brief.research.json', f'{episode}/weekly-scorecard-delivery.json'] if episode else []
    if slot == 'wed' and episode:
        paths.append(f'{episode}/sector-board.json')
    brief = source_root / f'{episode}/cowork/brief.research.json' if episode else None
    if brief and brief.is_file():
        paths += [row['path'] for row in json.loads(brief.read_text()).get('required_inputs', [])]
    inventory = []
    for relative in dict.fromkeys(paths):
        path = Path(relative)
        if path.is_absolute() or '..' in path.parts:
            raise ValueError('SOURCE_PATH_ESCAPE')
        local = source_root / relative
        inventory.append({'path': relative,
                          'formal_path': '/home/chenkuichen/app/jcv-podcast/podcast/' + relative,
                          'local_mirror_path': str(local), 'available_in_local_mirror': local.is_file()})
    skipped = no_slot_receipt(now)
    return {'status': 'VERIFIED_ONLY', 'mode': 'OFFLINE_PATH_INVENTORY', 'date': date,
            'date_label': day.strftime('%Y-%m-%d(%a)'), 'slot': slot,
            'selected_episode': selected, 'expected_episode': expected_episode,
            'registry_path': str(registry_path), 'registry_sha256': hashlib.sha256(registry_path.read_bytes()).hexdigest() if registry_path.is_file() else None,
            'blockers': blockers, 'slot_result': skipped or {'status': 'FEED_SLOT'},
            'inputs': inventory, 'missing_inputs': [row['path'] for row in inventory if not row['available_in_local_mirror']],
            'formal_readback': False, 'external_mutations': 0, 'models': 0}


def require_development_host():
    expected = {'instance/name': 'jcv-code-dev', 'project/project-id': 'serious-courage-498515-g0'}
    for key, value in expected.items():
        request = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/' + key,
                                         headers={'Metadata-Flavor': 'Google'})
        with urllib.request.urlopen(request, timeout=5) as response:
            if response.read().decode() != value:
                raise ValueError('DEVELOPMENT_HOST_REQUIRED')


def main(argv=None):
    repo = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--state-root', type=Path)
    parser.add_argument('--run-root', type=Path)
    parser.add_argument('--verify-only', '--dry-run', action='store_true')
    parser.add_argument('--air-date')
    parser.add_argument('--registry', type=Path)
    parser.add_argument('--source-root', type=Path)
    parser.add_argument('--expected-episode')
    parser.add_argument('--replay-manifest', type=Path)
    parser.add_argument('--replay-manifest-sha256')
    parser.add_argument('--method-update-manifest', type=Path)
    parser.add_argument('--method-inventory', type=Path)
    args = parser.parse_args(argv)
    if args.method_update_manifest or args.method_inventory:
        if not (args.method_update_manifest and args.method_inventory) or any((args.state_root, args.run_root,
                args.verify_only, args.air_date, args.registry, args.source_root, args.expected_episode,
                args.replay_manifest, args.replay_manifest_sha256)):
            parser.error('method plan requires only --method-update-manifest and --method-inventory')
        try:
            result = plan_method_updates(json.loads(args.method_update_manifest.read_bytes()),
                                         json.loads(args.method_inventory.read_bytes()))
        except (ValueError, KeyError, OSError, TypeError) as error:
            print(json.dumps({'status': 'STOPPED', 'reason': str(error), 'external_mutations': 0}))
            return 3
        print(json.dumps(result, ensure_ascii=False))
        return 0
    if bool(args.replay_manifest) != bool(args.replay_manifest_sha256):
        parser.error('replay requires manifest and exact SHA256 together')
    if args.verify_only and args.replay_manifest:
        parser.error('verify-only and replay are mutually exclusive')
    if args.verify_only:
        if not args.air_date:
            parser.error('--verify-only requires --air-date YYYY-MM-DD')
        result = verify_only(args.air_date, args.registry or repo / 'podcast/episode-registry.json',
                             args.source_root or repo / 'podcast', args.expected_episode)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    if args.air_date or args.registry or args.source_root or args.expected_episode:
        parser.error('date/registry/source overrides are verify-only')
    if args.state_root is None or args.run_root is None:
        parser.error('--state-root and --run-root are required for execution')
    require_development_host()
    now = datetime.datetime.now(datetime.timezone.utc)
    if not args.replay_manifest and no_slot_receipt(now) is not None:
        result = execute_slot(now, args.state_root, None, None)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    bridge = repo / 'podcast/tools/lib/drive-session/bridge-exec.mjs'
    template = repo / 'deploy/briefs/podcast-drive-feed.md'
    launcher = Path('/home/chenkuichen/app/test/scripts/launch-codex.sh')
    adapter = Path('/home/chenkuichen/app/test/scripts/lib/provider-identity-from-output.mjs')
    for required in (bridge, template, launcher, adapter):
        if not required.is_file():
            raise SystemExit(f'FIXED_DEPENDENCY_MISSING: {required}')
    replay = replay_ready(args.replay_manifest, args.replay_manifest_sha256) if args.replay_manifest else None
    args.run_root.mkdir(parents=True, exist_ok=True)
    if replay:
        replay_run = args.run_root / 'ep68-2026-10-30-replay'
        # Model attempt directories remain under this fixed root, never reset for new hashes.
        replay_run.mkdir(exist_ok=True)
        replay['run'] = str(replay_run)

    def prepare(date, slot):
        run = args.run_root / f'{date}-{slot}'
        run.mkdir(parents=True, exist_ok=True)
        command = ['python3', str(repo / 'podcast/tools/wait-drive-session.py'),
                   '--bridge-exec', str(bridge), '--root', str(run),
                   '--method-root', str(repo / 'podcast'), '--episode', 'auto', '--air-date', date, '--slot', slot]
        result = subprocess.run(command, capture_output=True, text=True, timeout=5700)
        (run / 'preparation.log').write_text(result.stdout + result.stderr)
        lines = [line for line in result.stdout.splitlines() if line.startswith('{')]
        pointer = json.loads(lines[-1]) if lines else {}
        if result.returncode != 0 or pointer.get('status') not in {'READY', 'READY_PARTIAL'}:
            return {'status': 'STOPPED', 'reason': pointer.get('reason', f'readiness exit={result.returncode}'),
                    'pointer': pointer, 'log': str(run / 'preparation.log')}
        manifest = Path(pointer['manifest'])
        if not manifest.is_file() or pointer.get('episode') != json.loads(manifest.read_text()).get('episode'):
            raise ValueError('READINESS_MANIFEST_IDENTITY_MISMATCH')
        return {**pointer, 'run': str(run), 'manifest_sha256': hashlib.sha256(manifest.read_bytes()).hexdigest()}

    def upload(ready):
        run = Path(ready['run'])
        manifest = Path(ready['manifest'])
        if hashlib.sha256(manifest.read_bytes()).hexdigest() != ready['manifest_sha256']:
            raise ValueError('MANIFEST_CHANGED_BEFORE_MODEL')
        validate_destinations(json.loads(manifest.read_text()))
        source = template.read_text()

        def attempt(model, packet):
            number = ('gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-sol').index(model) + 1
            attempt_dir = run / f'model-{number}'
            attempt_dir.mkdir(exist_ok=False)
            receipt = attempt_dir / 'upload-receipt.json'
            brief = attempt_dir / 'brief.md'
            values = {'{{MANIFEST}}': str(manifest), '{{MANIFEST_SHA256}}': packet['manifest_sha256'],
                      '{{EPISODE}}': packet['episode'], '{{RECEIPT}}': str(receipt)}
            body = source
            for marker, value in values.items():
                if marker not in body:
                    raise ValueError('BRIEF_TEMPLATE_MARKER_MISSING: ' + marker)
                body = body.replace(marker, value)
            brief.write_text(body)
            env = os.environ.copy()
            env.update({'MODEL_HANDOFF_IDENTITY_FD': '3', 'MODEL_HANDOFF_IDENTITY_ADAPTER': str(adapter),
                        'MODEL_HANDOFF_EXPECTED_MODEL': model, 'CODEX_MODEL': model,
                        'MODEL_HANDOFF_EXECUTION_ROOT': str(repo), 'MODEL_HANDOFF_WORKSPACE_ROOT': str(repo),
                        'CODEX_LAST_MESSAGE': str(attempt_dir / 'last-message.md'),
                        'MODEL_IDENTITY_RECEIPT': str(attempt_dir / 'identity-receipt.json')})
            command = ['bash', '-c', 'exec 3>"$MODEL_IDENTITY_RECEIPT"; exec /bin/bash "$MODEL_LAUNCHER" --local "$MODEL_BRIEF"']
            env['MODEL_LAUNCHER'] = str(launcher)
            env['MODEL_BRIEF'] = str(brief)
            result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=5400)
            output = result.stdout + result.stderr
            (attempt_dir / 'launcher.log').write_text(output)
            if receipt.exists():
                delivered = json.loads(receipt.read_text())
                if result.returncode == 0:
                    try:
                        return verify_upload_receipt(packet, delivered)
                    except (KeyError, ValueError, OSError, TypeError) as error:
                        return {'status': 'STOPPED', 'reason': str(error), 'receipt': str(receipt)}
                return {'status': 'STOPPED', 'reason': 'RECEIPT_NOT_SAME_PACKET_DONE', 'receipt': str(receipt)}
            if result.returncode != 0 and not (attempt_dir / 'last-message.md').exists() \
                    and pre_execution_capacity(result.stdout):
                return {'status': 'CAPACITY', 'pre_execution': True, 'external_mutations': 0,
                        'model': model, 'log': str(attempt_dir / 'launcher.log')}
            return {'status': 'STOPPED', 'reason': 'MODEL_OR_DRIVE_RESULT_UNKNOWN', 'model': model,
                    'log': str(attempt_dir / 'launcher.log')}

        return attempt_models(ready, attempt)

    result = (execute_replay(now, args.state_root, replay, upload) if replay else
              execute_slot(now, args.state_root, prepare, upload))
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result['status'] in {'DONE', 'ALREADY_DONE', 'NO_SLOT', 'MARKET_CLOSED'} else 3


if __name__ == '__main__':
    raise SystemExit(main())
