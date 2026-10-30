#!/usr/bin/env python3
"""One Taipei Wednesday/Friday feed slot; no formal write or Notion access."""
import argparse
import datetime
import fcntl
import hashlib
import json
import os
import subprocess
from pathlib import Path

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
    if not events or any(event.get('type') not in {'thread.started', 'turn.started', 'turn.failed'} for event in events):
        return False
    failed = [event for event in events if event.get('type') == 'turn.failed']
    return len(failed) == 1 and 'at capacity' in str(failed[0].get('error', {}).get('message', '')).lower()


def verify_upload_receipt(ready, delivered):
    if delivered.get('status') != 'DONE' or delivered.get('episode') != ready['episode'] \
            or delivered.get('source_manifest_sha256') != ready['manifest_sha256'] \
            or delivered.get('packet_id') != '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt':
        raise ValueError('UPLOAD_RECEIPT_IDENTITY_MISMATCH')
    if hashlib.sha256(Path(ready['manifest']).read_bytes()).hexdigest() != ready['manifest_sha256']:
        raise ValueError('SOURCE_MANIFEST_CHANGED')
    original = json.loads(Path(ready['manifest']).read_text())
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
    slot = slot_for(now)
    if slot is None:
        return {'status': 'NO_SLOT'}
    date, kind = slot
    root = Path(state_root)
    root.mkdir(parents=True, exist_ok=True)
    state_file = root / f'{date}-{kind}.json'
    with (root / f'{date}-{kind}.lock').open('a+b') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'status': 'BUSY', 'date': date, 'slot': kind}
        if state_file.exists():
            previous = json.loads(state_file.read_text())
            return {'status': 'ALREADY_DONE' if previous.get('status') == 'DONE' else 'ALREADY_STOPPED',
                    'date': date, 'slot': kind, 'previous': previous}

        def save(value):
            temporary = state_file.with_suffix('.json.tmp')
            temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
            os.replace(temporary, state_file)
            return value

        try:
            ready = prepare(date, kind)
            if ready.get('status') not in {'READY', 'READY_PARTIAL'}:
                return save({'status': 'STOPPED', 'date': date, 'slot': kind,
                             'reason': ready.get('reason', 'preparation did not return a ready packet'), 'preparation': ready})
            save({'status': 'UPLOAD_INTENT_UNKNOWN', 'date': date, 'slot': kind, 'preparation': ready})
            delivered = upload(ready)
            if delivered.get('status') != 'DONE' or delivered.get('episode') != ready.get('episode'):
                return save({'status': 'STOPPED', 'date': date, 'slot': kind,
                             'reason': 'upload did not prove same-episode DONE; inspect external readback', 'preparation': ready,
                             'upload': delivered})
            return save({'status': 'DONE', 'date': date, 'slot': kind,
                         'preparation': ready, 'upload': delivered})
        except Exception as error:
            return save({'status': 'STOPPED', 'date': date, 'slot': kind,
                         'reason': f'{type(error).__name__}: {error}'})


def main(argv=None):
    repo = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--state-root', type=Path, required=True)
    parser.add_argument('--run-root', type=Path, required=True)
    args = parser.parse_args(argv)
    bridge = repo / 'podcast/tools/lib/drive-session/bridge-exec.mjs'
    template = repo / 'deploy/briefs/podcast-drive-feed.md'
    launcher = Path('/home/chenkuichen/app/test/scripts/launch-codex.sh')
    adapter = Path('/home/chenkuichen/app/test/scripts/lib/provider-identity-from-output.mjs')
    for required in (bridge, template, launcher, adapter):
        if not required.is_file():
            raise SystemExit(f'FIXED_DEPENDENCY_MISSING: {required}')
    args.run_root.mkdir(parents=True, exist_ok=True)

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

    result = execute_slot(datetime.datetime.now(datetime.timezone.utc), args.state_root, prepare, upload)
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result['status'] in {'DONE', 'ALREADY_DONE', 'NO_SLOT'} else 3


if __name__ == '__main__':
    raise SystemExit(main())
