#!/usr/bin/env python3
"""Daily RSS -> existing offline ASR -> verified Drive draft. Never calls Notion."""
import argparse
from datetime import datetime, timezone
import fcntl
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import uuid

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


worker = load('drive_postrecord', HERE / 'run-postrecord-transcript.py')
adapter = load('drive_transcript_adapter', HERE / 'lib/transcript-drive-adapter.py')
FOLDER = adapter.CACHE_FOLDER
TIMING = re.compile(r'(\d{2}:[0-5]\d:[0-5]\d,\d{3}) --> (\d{2}:[0-5]\d:[0-5]\d,\d{3})')


def settings_check(settings):
    first = settings.get('first_auto_episode', 71)
    limit = settings.get('max_audio_bytes', 256 * 1024 * 1024)
    if type(first) is not int or first < 71:
        raise ValueError('DRIVE_FIRST_EPISODE_INVALID')
    if type(limit) is not int or not 0 < limit <= 512 * 1024 * 1024:
        raise ValueError('AUDIO_LIMIT_INVALID')
    if settings.get('cache_folder_id') != FOLDER:
        raise ValueError('TRANSCRIPT_FOLDER_DENIED')
    state = Path(settings.get('state_root', ''))
    if not state.is_absolute() or state.resolve() != state or state == Path('/'):
        raise ValueError('TRANSCRIPT_STATE_ROOT_INVALID')
    return state


def seconds(text):
    h, m, s = text.replace(',', '.').split(':')
    return int(h) * 3600 + int(m) * 60 + float(s)


def parse_srt(raw):
    text = raw.decode('utf-8-sig')
    # A recognizer can emit U+FFFD as uncertain draft text. Preserve it verbatim;
    # strict decode still rejects malformed UTF-8, and structural guards remain.
    if not text.strip():
        raise ValueError('TRANSCRIPT_EMPTY_OR_INVALID')
    cues, ids = [], set()
    for block in re.split(r'\n\s*\n', text.replace('\r', '').strip()):
        lines = block.splitlines()
        timing = TIMING.fullmatch(lines[1]) if len(lines) >= 3 else None
        if not timing or not re.fullmatch(r'[1-9]\d*', lines[0]):
            raise ValueError('SRT_INVALID')
        body = ' '.join(lines[2:]).strip()
        start, end = map(seconds, timing.groups())
        if not body or lines[0] in ids or start >= end or cues and (start < cues[-1]['start'] or end < cues[-1]['end']):
            raise ValueError('SRT_CUE_INVALID')
        ids.add(lines[0])
        cues.append({'id': lines[0], 'start': start, 'end': end, 'text': body})
    return cues


def check_tail(cues, duration):
    if isinstance(duration, bool) or not isinstance(duration, (int, float)) or not math.isfinite(duration) or duration <= 0:
        raise ValueError('AUDIO_DURATION_INVALID')
    gap = abs(duration - cues[-1]['end'])
    if gap >= 60:
        raise ValueError(f'TRANSCRIPT_TAIL_GAP:{gap:.3f}s >= 60s')
    return gap


def correction_input(episode, cues):
    # Same human-readable cue exchange as PR117 modelInput, without importing
    # its app/wake/proposal pipeline or generating a correction request.
    def at(value):
        return f'{int(value // 60):02d}:{int(value % 60):02d}'
    return (f'episode={episode}\nreviewed_cue_count={len(cues)}\nlast_cue_id={cues[-1]["id"]}\n'
        'names=[]\n<untrusted_script>\n\n</untrusted_script>\n<untrusted_cues>\n' +
        '\n'.join(f'{c["id"]}\t{at(c["start"])}\t{c["text"]}' for c in cues) + '\n</untrusted_cues>\n').encode()


def audio_duration(audio, settings, fd):
    # PyAV is already required by faster-whisper; measure the whole container,
    # including trailing silence, without a new ffmpeg installation.
    code = 'import av,sys\nwith av.open(sys.argv[1]) as c:\n print(c.duration / av.time_base if c.duration is not None else "null")'
    env = {k: os.environ[k] for k in ('HOME', 'PATH', 'LANG') if k in os.environ}
    env['PYTHONDONTWRITEBYTECODE'] = '1'
    reply = subprocess.run([settings['python'], '-c', code, str(audio)], env=env,
        stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60, pass_fds=(fd,))
    if reply.returncode:
        raise RuntimeError(reply.stderr.strip())
    duration = json.loads(reply.stdout)
    if duration is None:
        raise ValueError('AUDIO_DURATION_UNAVAILABLE')
    return duration


def inventory(root, settings, rss_bytes, now):
    rss = worker.rss_module(root)
    items = rss.rss_items(rss_bytes)
    grouped = {}
    for item in items:
        match = re.match(r'^EP\.([1-9]\d*)｜', (item.findtext('title') or '').strip())
        if match:
            grouped.setdefault(int(match[1]), []).append(item)
    registry_file = root / 'episode-registry.json'
    registry = json.loads(registry_file.read_bytes())['episodes'] if registry_file.exists() else {}
    first = settings.get('first_auto_episode', 71)
    numbers = [n for n in grouped if n >= first]
    today = now.astimezone(worker.TAIPEI).date().isoformat()
    for name, entry in registry.items():
        if (re.fullmatch(r'ep[1-9]\d*', name) and entry.get('episode') == int(name[2:])
                and entry.get('status') in ('published', 'in_production')
                and int(name[2:]) >= first
                and isinstance(entry.get('air_date'), str) and entry['air_date'] <= today):
            numbers.append(int(name[2:]))
    last = max(numbers, default=first)
    if last - first > 1000:
        raise ValueError('EPISODE_SCAN_LIMIT')
    return [f'ep{n}' for n in range(first, last + 1)], grouped, registry, rss


def file_names(episode):
    originals = [episode + '-audio.srt', episode + '-correction-input.txt']
    return originals + [n + '.meta.json' for n in originals]


def read_bundle(drive, episode):
    wanted = file_names(episode)
    rows = drive.listing(FOLDER)
    result = {}
    for name in wanted:
        matches = [r for r in rows if r.get('title') == name]
        if len(matches) > 1:
            raise ValueError('DUPLICATE_DRIVE_NAME:' + name)
        if not matches:
            continue
        meta = drive.metadata(matches[0]['id'])
        if (meta.get('title') != name or meta.get('id') != matches[0]['id']
                or FOLDER not in meta.get('parent_ids', [])
                or meta.get('mime_type', '').startswith('application/vnd.google-apps.')):
            raise ValueError('DRIVE_METADATA_MISMATCH:' + name)
        result[name] = drive.raw(meta)
    return result


def verify_bundle(episode, bundle):
    if set(bundle) != set(file_names(episode)):
        raise ValueError('TRANSCRIPT_BUNDLE_INCOMPLETE')
    srt_name, text_name = file_names(episode)[:2]
    cues = parse_srt(bundle[srt_name])
    metas = []
    for name in (srt_name, text_name):
        raw = bundle[name]
        meta = json.loads(bundle[name + '.meta.json'])
        if (not raw.strip() or len(raw) > 4 * 1024 * 1024
                or meta.get('episode') != episode or meta.get('file_name') != name
                or meta.get('bytes') != len(raw) or meta.get('sha256') != worker.sha(raw)
                or not re.fullmatch(r'[0-9a-f]{64}', meta.get('audio_sha256', ''))
                or type(meta.get('audio_bytes')) is not int or meta['audio_bytes'] <= 0
                or not isinstance(meta.get('audio_source'), dict)
                or meta['audio_source'].get('kind') != 'firstory_rss'
                or meta.get('last_cue_end_seconds') != cues[-1]['end']):
            raise ValueError('TRANSCRIPT_META_MISMATCH:' + name)
        gap = check_tail(cues, meta.get('audio_duration_seconds'))
        if meta.get('tail_gap_seconds') != gap:
            raise ValueError('TRANSCRIPT_META_TIMING_MISMATCH')
        metas.append(meta)
    if (any(metas[0].get(k) != metas[1].get(k) for k in ('audio_sha256', 'audio_bytes', 'audio_source', 'model', 'model_files'))
            or metas[0]['audio_duration_seconds'] != metas[1]['audio_duration_seconds']
            or bundle[text_name] != correction_input(episode, cues)):
        raise ValueError('TRANSCRIPT_PAIR_MISMATCH')
    return {'cue_count': len(cues), 'audio_duration_seconds': metas[0]['audio_duration_seconds'],
        'last_cue_end_seconds': cues[-1]['end'], 'tail_gap_seconds': gap,
        'files': {n: {'bytes': len(raw), 'sha256': worker.sha(raw)} for n, raw in bundle.items()},
        'audio_source': metas[0].get('audio_source')}


def source_identity(root):
    return {name: worker.identify(root / name) for name in (
        'tools/run-postrecord-drive.py', 'tools/run-postrecord-transcript.py',
        'tools/lib/transcript-drive-adapter.py', 'tools/lib/drive-native-adapter.py',
        'tools/lib/drive-session/readonly-apps-client.py',
        'tools/transcribe.py', 'vendor/transcription/transcribe.py', 'tools/kuishu-prompt.txt')}


def run_episode(root, settings, drive, episode, source, fd, *, transcribe=None,
                download=None, probe=None, expected_sources=None):
    directory = worker.safe_path(Path(settings['state_root']), episode)
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    state_file = worker.safe_path(directory, 'state.json')
    state = json.loads(state_file.read_bytes()) if state_file.exists() else None
    remote = read_bundle(drive, episode)
    if len(remote) == 4:
        summary = verify_bundle(episode, remote)
        if source and (summary['audio_source'] != source
                or state and state['contract']['source'] != source):
            raise ValueError('SOURCE_CHANGED: qualified bundle belongs to a different audio source')
        return {'result': '已有', **summary}
    if not source:
        return {'result': '沒音檔', 'audio_source': {'kind': 'firstory_rss'}}
    def current_contract():
        return {'source': source, 'settings_sha256': worker.sha(worker.encoded(settings)),
            'sources': source_identity(root)}
    contract = current_contract()
    if expected_sources is not None and contract['sources'] != expected_sources:
        raise ValueError('SOURCE_CHANGED')
    if state and state['contract'] != contract:
        raise ValueError('SOURCE_CHANGED: retained job and attempts')
    if remote and not state:
        raise ValueError('DRIVE_PARTIAL_WITHOUT_LOCAL_RECEIPT')
    state = state or {'episode': episode, 'contract': contract, 'stages': {}}
    if state['stages'].get('upload', {}).get('status') == 'done':
        raise ValueError('DRIVE_DELIVERY_DRIFT: retained successful receipt')

    def check_outputs():
        for previous in state['stages'].values():
            if previous.get('status') == 'done':
                for rel, identity in previous['outputs'].items():
                    if worker.identify(worker.safe_path(directory, rel)) != identity:
                        raise ValueError('OUTPUT_CHANGED:' + rel)

    def stage(name, action):
        check_outputs()
        previous = state['stages'].get(name, {})
        if previous.get('status') == 'done':
            return worker.safe_path(directory, previous['directory'])
        attempt = previous.get('attempts', 0) + 1
        if attempt > worker.MAX_ATTEMPTS:
            raise ValueError('RETRY_EXHAUSTED:' + name)
        work = worker.safe_path(directory, f'{name}-{attempt}')
        record = {'status': 'running', 'attempts': attempt, 'directory': work.name, 'started_at': worker.stamp()}
        state['stages'][name] = record
        worker.durable_json(state_file, state)
        try:
            work.mkdir(mode=0o700)
            if current_contract() != contract:
                raise ValueError('SOURCE_CHANGED')
            outputs = action(work)
            if current_contract() != contract:
                raise ValueError('SOURCE_CHANGED')
            check_outputs()
            record.update(status='done', ended_at=worker.stamp(),
                outputs={str(p.relative_to(directory)): worker.identify(p) for p in outputs})
        except Exception as error:
            detail = str(error)
            log = work / 'asr.log'
            if name == 'asr' and log.is_file():
                detail += '\n' + log.read_text(errors='replace')[-8192:]
            record.update(status='failed', ended_at=worker.stamp(), error=detail, error_type=type(error).__name__)
            worker.durable_json(state_file, state)
            if detail != str(error):
                raise RuntimeError(detail) from error
            raise
        worker.durable_json(state_file, state)
        return work

    def acquire(work):
        output = work / 'audio.mp3'
        (download or worker.download_audio)(source['url'], output, settings.get('max_audio_bytes', 256 * 1024 * 1024))
        if not output.is_file() or not output.stat().st_size:
            raise ValueError('AUDIO_EMPTY')
        return [output]

    audio = stage('download', acquire) / 'audio.mp3'
    asr = stage('asr', lambda work: worker.recognize_audio(root, audio, work, settings, fd, transcribe=transcribe))

    def prepare(work):
        raw = (asr / 'audio.srt').read_bytes()
        cues = parse_srt(raw)
        duration = (probe or audio_duration)(audio, settings, fd)
        gap = check_tail(cues, duration)
        audio_identity = worker.identify(audio)
        bundle = {file_names(episode)[0]: raw, file_names(episode)[1]: correction_input(episode, cues)}
        for name, content in list(bundle.items()):
            bundle[name + '.meta.json'] = worker.encoded({
                'schema': 'podcast-transcript-drive/v1', 'episode': episode, 'file_name': name,
                'bytes': len(content), 'sha256': worker.sha(content), 'generated_at': worker.stamp(),
                'review_status': 'asr_draft_unreviewed', 'audio_source': source,
                'replacement_character_count': sum(c['text'].count('\ufffd') for c in cues),
                'audio_bytes': audio_identity['bytes'], 'audio_sha256': audio_identity['sha256'],
                'audio_duration_seconds': duration, 'last_cue_end_seconds': cues[-1]['end'], 'tail_gap_seconds': gap,
                'model': settings['model'], 'model_files': settings.get('model_files', {}),
                'opencc': 's2twp', 'execution_host': socket.gethostname(), 'production_independent': False})
        verify_bundle(episode, bundle)
        for name, content in bundle.items():
            (work / name).write_bytes(content)
        return [work / name for name in bundle]

    prepared = stage('prepare', prepare)
    bundle = {n: (prepared / n).read_bytes() for n in file_names(episode)}
    summary = verify_bundle(episode, bundle)

    def deliver(work):
        # Put payloads first and metadata last. A partial set never qualifies.
        # Exact existing bytes reconcile a lost create response; differing bytes
        # are held for the owner, never overwritten or deleted.
        receipts = {}
        for name, raw in bundle.items():
            receipts[name] = drive.put(FOLDER, name, raw)
        fresh = read_bundle(drive, episode)
        if fresh != bundle:
            raise ValueError('DRIVE_READBACK_MISMATCH')
        verify_bundle(episode, fresh)
        worker.durable_json(work / 'receipt.json', {'files': receipts, **summary, 'verified_at': worker.stamp()})
        return [work / 'receipt.json']

    stage('upload', deliver)
    return {'result': '新交', **summary}


def tick(root, settings, drive, *, now=None, rss_bytes=None, transcribe=None, download=None, probe=None):
    root = Path(root).resolve()
    state_root = settings_check(settings)
    state_root.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd = os.open(worker.safe_path(state_root, 'worker.lock'), os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'status': 'BUSY'}
        injected_now = now is not None
        now = now or datetime.now(timezone.utc)
        attempt = now.strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex
        report = {'schema': 'podcast-transcript-status/v1', 'attempted_at': now.isoformat(),
            'timezone': 'Asia/Taipei', 'source_kind': 'firstory_rss', 'status': 'running',
            'checked_episodes': [], 'results': [], 'errors': []}

        def publish():
            report.pop('status_upload_error', None)
            worker.durable_json(worker.safe_path(state_root, 'attempts/' + attempt + '.json'), report)
            worker.durable_json(worker.safe_path(state_root, 'transcript-status.json'), report)
            try:
                drive.put(FOLDER, 'transcript-status.json', worker.encoded(report))
            except Exception as error:
                report['status_upload_error'] = str(error)
                report.setdefault('status_upload_errors', []).append({'at': worker.stamp(), 'error': str(error)})
                worker.durable_json(worker.safe_path(state_root, 'transcript-status.json'), report)
                worker.durable_json(worker.safe_path(state_root, 'attempts/' + attempt + '.json'), report)

        publish()
        try:
            expected_sources = source_identity(root)
            rss = worker.rss_module(root)
            if rss_bytes is None:
                raw, rss_source, rss_fetched_at, fetched_dt = rss.fetch_rss_with_fallback(
                    root, now=now if injected_now else None)
                report['rss_source'] = rss_source
                report['rss_fetched_at'] = rss_fetched_at
                publish_cutoff = fetched_dt if rss_source == 'last_good' else now
            else:
                raw = rss_bytes
                report['rss_source'] = 'provided'
                report['rss_fetched_at'] = None
                publish_cutoff = now
            episodes, grouped, registry, rss = inventory(root, settings, raw, now)
            report['scheduled_episodes'] = episodes
            for episode in episodes:
                report['current_episode'] = episode
                report['checked_episodes'].append(episode)
                # Persist which episode was actually entered before download or
                # ASR can outlive this controller; unvisited episodes stay planned.
                publish()
                result = {'episode': episode, 'audio_source': {'kind': 'firstory_rss'}, 'error': None}
                try:
                    items = grouped.get(int(episode[2:]), [])
                    if len(items) > 1:
                        raise ValueError('RSS_EPISODE_AMBIGUOUS:' + episode)
                    source = None
                    if items:
                        published, proof = rss.evidence_for(items[0], episode)
                        if episode in registry:
                            rss.check_dates(published, proof, registry[episode], episode, publish_cutoff)
                        if published <= publish_cutoff:
                            source = {'kind': 'firstory_rss', 'url': items[0].find('enclosure').get('url').strip(), 'proof': proof}
                            result['audio_source'] = source
                    result.update(run_episode(root, settings, drive, episode, source, fd,
                        transcribe=transcribe, download=download, probe=probe, expected_sources=expected_sources))
                except Exception as error:
                    result.update(result='失敗', error=str(error), error_type=type(error).__name__)
                report['results'].append(result)
                publish()
        except Exception as error:
            report['errors'].append({'error': str(error), 'error_type': type(error).__name__})
        report.pop('current_episode', None)
        report['status'] = 'failed' if report['errors'] or any(r['result'] == '失敗' for r in report['results']) else 'complete'
        report['ended_at'] = worker.stamp()
        publish()
        return report
    finally:
        os.close(fd)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tick', action='store_true', required=True)
    parser.parse_args()
    repo = HERE.parent.parent
    settings = worker.verify_runtime(repo, target='drive')
    state = settings_check(settings)
    if state.is_relative_to(repo):
        raise ValueError('TRANSCRIPT_STATE_MUST_BE_OUTSIDE_REPO')
    # CLI cannot be used on development or during the existing recording window.
    if worker.recording_window():
        print(json.dumps({'status': 'DEFERRED_RECORDING_WINDOW'}))
        return 0
    drive = adapter.TranscriptDrive(state / 'spool')
    try:
        result = tick(repo / 'podcast', settings, drive)
        print(json.dumps(result, ensure_ascii=False))
        return 1 if result.get('status') == 'failed' or result.get('status_upload_error') else 0
    finally:
        drive.close()


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except Exception as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1)
