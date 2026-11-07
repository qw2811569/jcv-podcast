#!/usr/bin/env python3
"""Formal-host postrecord worker; program append is restricted to transcripts.

The default app route only exports closed inputs and accepts an inbox proposal.
No model is called on the formal host. No installer or registry mutation lives here.
The CLI always checks the formal runtime before creating a job; run_job is also
used by the offline consumer tests with only the costly ASR operation replaced.
"""
import argparse
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import socket
import signal
import time
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo


PODCAST_DIR = Path(__file__).resolve().parent.parent
REQUIRED_SOURCES = (
    'tools/run-postrecord-transcript.py', 'tools/sync-published-registry.py',
    'tools/transcribe.py', 'vendor/transcription/transcribe.py',
    'tools/kuishu-prompt.txt', 'tools/asr-fixes.json', 'tools/asr-correction-instructions.txt',
    'tools/build-transcript.mjs', 'tools/lib/shorts-candidates.mjs',
    'tools/lib/post-transcript-voice.mjs', 'tools/lib/asr-correction.mjs', 'data/stock-names.json',
    'data/transcript-proper-names.json', 'tools/postrecord-correction-inbox.py',
    'tools/voice-lexicon-candidates.py', 'tools/render-shorts.mjs',
    'tools/build-transcript-reading-projection.mjs',
    'tools/lib/transcript-reading-heading.mjs', 'tools/lib/shorts-audio-timeline.mjs',
    'tools/sync-transcript-to-notion.mjs', 'tools/postrecord-boundary.mjs',
    'tools/send-ops-alert.mjs', 'tools/lib/telegram-transport.mjs',
    'tools/lib/telegram-channel-config.mjs',
)
EPISODE_INPUTS = ('speakers.json', 'drop-cues.json', 'keep-repeats.json',
    'recording-corrections.md', 'transcript-gap-recovery.json')
PAGE_ID = re.compile(r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
MAX_ATTEMPTS = 3
EXCLUDED_EPISODES = {'ep64', 'ep65', 'ep67', 'ep68'}
BACKFILL_EPISODES = {'ep66', 'ep69'}
TAIPEI = ZoneInfo('Asia/Taipei')


class CorrectionProposalError(RuntimeError):
    """A structurally unusable model response consumes the existing retry budget."""


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode()


def stamp():
    return datetime.now(timezone.utc).isoformat()


def safe_path(root, relative):
    rel = Path(relative)
    if rel.is_absolute() or not rel.parts or any(p in ('.', '..') for p in rel.parts):
        raise ValueError('UNSAFE_PATH')
    current = root
    for part in rel.parts:
        current = current / part
        if current.is_symlink():
            raise ValueError('SYMLINK_PATH')
    return current


def durable_json(file, value):
    file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    temp = file.with_name(file.name + '.tmp')
    # All state paths are checked before use, including leftovers after a crash.
    if file.is_symlink() or temp.is_symlink():
        raise ValueError('SYMLINK_STATE')
    with temp.open('wb') as stream:
        os.chmod(temp, 0o600)
        stream.write(encoded(value))
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temp, file)
    fd = os.open(file.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def identify(file):
    digest = hashlib.sha256()
    count = 0
    with file.open('rb') as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
            count += len(chunk)
    return {'sha256': digest.hexdigest(), 'bytes': count}


def rss_module(root):
    spec = importlib.util.spec_from_file_location('postrecord_rss', root / 'tools/sync-published-registry.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def verify_runtime(repo, *, hostname=None, env=None):
    env = os.environ if env is None else env
    config_file = repo / '.podcast-local.json'
    config_bytes = config_file.read_bytes()
    config = json.loads(config_bytes)
    if config.get('mode') != 'production-vm':
        raise ValueError('MODE_MISMATCH')
    if not config.get('writerHost') or (hostname or socket.gethostname()).split('.')[0] != config['writerHost']:
        raise ValueError('WRITER_HOST_MISMATCH')
    if config.get('recordingNotionWriter') != 'claude-app':
        raise ValueError('APP_NOTION_WRITER_REQUIRED')
    if sha(config_bytes) != env.get('PODCAST_VM_CONFIG_SHA256'):
        raise ValueError('CONFIG_PIN_MISMATCH')
    manifest_bytes = (repo / 'deploy/vm-runtime-manifest.json').read_bytes()
    if sha(manifest_bytes) != env.get('PODCAST_VM_MANIFEST_SHA256'):
        raise ValueError('MANIFEST_PIN_MISMATCH')
    manifest = json.loads(manifest_bytes)
    if manifest.get('schema') != 'podcast-vm-runtime/v1' or not manifest.get('files'):
        raise ValueError('MANIFEST_INVALID')
    pins = {}
    for item in manifest['files']:
        file = safe_path(repo, item['path'])
        if item['path'] in pins or not file.is_file() or identify(file)['sha256'] != item['sha256']:
            raise ValueError('SOURCE_PIN_MISMATCH')
        pins[item['path']] = item['sha256']
    if any('podcast/' + p not in pins for p in REQUIRED_SOURCES):
        raise ValueError('POSTRECORD_SOURCE_PINS_REQUIRED')
    settings = config.get('postrecord', {})
    validate_switches(settings)
    if settings.get('enabled') is not True:
        return settings
    if settings.get('correction', {}).get('enabled') and settings['correction'].get('route', 'app') != 'app':
        raise ValueError('FORMAL_MODEL_DISPATCH_DISABLED')
    validate_selection(settings)
    for key in ('node', 'python', 'model') + (('notion_config',) if settings.get('notion_append_enabled') else ()):
        if not Path(settings.get(key, '')).is_absolute() or not Path(settings[key]).exists():
            raise ValueError('LOCAL_RUNTIME_PATH_REQUIRED:' + key)
    model = Path(settings['model'])
    files = settings.get('model_files', {})
    if not {'config.json', 'model.bin', 'tokenizer.json'} <= files.keys():
        raise ValueError('LOCAL_MODEL_PINS_REQUIRED')
    for name, expected in files.items():
        # HF cached snapshots may contain links into its local blob store;
        # the exact weight bytes, never a model name/network fallback, are pinned.
        if Path(name).is_absolute() or '..' in Path(name).parts or identify(model / name)['sha256'] != expected:
            raise ValueError('LOCAL_MODEL_PIN_MISMATCH')
    return settings


def validate_switches(settings):
    if settings.get('enabled') is not True:
        return
    correction = settings.get('correction', {})
    if type(settings.get('notion_append_enabled', False)) is not bool or type(correction.get('enabled', False)) is not bool:
        raise ValueError('POSTRECORD_SWITCH_INVALID')
    if settings.get('notion_append_enabled') and not correction.get('enabled'):
        raise ValueError('POSTRECORD_CORRECTION_REQUIRED')
    if correction.get('enabled'):
        route = correction.get('route', 'app')
        if route not in ('app', 'launcher'):
            raise ValueError('CORRECTION_ROUTE_INVALID')
        if route == 'launcher':
            argv = correction.get('launcher_argv')
            if not isinstance(argv, list) or not argv or any(not isinstance(a, str) or not a or '\x00' in a for a in argv) or not Path(argv[0]).is_absolute() or not os.access(argv[0], os.X_OK):
                raise ValueError('CORRECTION_LAUNCHER_REQUIRED')
            if not isinstance(correction.get('model'), str) or not correction['model']:
                raise ValueError('CORRECTION_MODEL_REQUIRED')
        wait = correction.get('wait_timeout_seconds', 3600)
        if type(wait) is not int or not 60 <= wait <= 86400:
            raise ValueError('CORRECTION_WAIT_BUDGET_INVALID')
        budget = correction.get('budget', {})
        for key, maximum in (('timeout_seconds', 900), ('max_input_bytes', 1024*1024), ('max_output_bytes', 1024*1024)):
            if type(budget.get(key)) is not int or not 0 < budget[key] <= maximum:
                raise ValueError('CORRECTION_BUDGET_REQUIRED')


def material_settings(settings):
    # Execution permissions are not producer/material identity. Changing a real
    # ASR path/model/pin still stops; enabling later never resets an attempt.
    return {k: settings[k] for k in ('node','python','model','model_files','max_audio_bytes') if k in settings}


def correction_policy(settings):
    return {k:v for k,v in settings.get('correction', {}).items() if k != 'enabled'}


def stage_fits(seconds, now=None):
    local = (now or datetime.now(timezone.utc)).astimezone(TAIPEI)
    if recording_window(local):
        return False
    if local.weekday() in (2,4) and local.hour < 13:
        return (local.replace(hour=13,minute=0,second=0,microsecond=0)-local).total_seconds() >= seconds
    return True


class WaitingCorrection(Exception):
    pass


class DeferredRecordingWindow(Exception):
    pass


def run_correction_launcher(argv, scratch, output, log, fd, policy):
    # env -i semantics. HOME/cwd are private; no inherited token, writer config,
    # MCP settings, PYTHONPATH or NODE_OPTIONS. The supplied wrapper MUST enforce
    # no tools/read-only at the CLI and keep its redaction. No sandbox is built here.
    env = {'HOME': str(scratch), 'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8',
        'CORRECTION_MODEL': policy['model'],
        'CORRECTION_BUDGET': json.dumps(policy['budget'])}
    with log.open('ab') as errors, output.open('xb') as stream:
        child = subprocess.Popen(argv, cwd=scratch, env=env, stdin=subprocess.DEVNULL,
            stdout=stream, stderr=errors, start_new_session=True, pass_fds=(fd,))
        try:
            # Bounded files avoid unbounded stdout in controller memory. A known
            # provider failure may retry; timeout/output overflow is uncertain.
            started = time.monotonic()
            while child.poll() is None:
                if time.monotonic()-started >= policy['budget']['timeout_seconds'] or output.stat().st_size > policy['budget']['max_output_bytes']:
                    raise TimeoutError('CORRECTION_RESULT_UNKNOWN')
                time.sleep(0.05)
        except BaseException:
            os.killpg(child.pid, signal.SIGKILL)
            child.wait()
            raise
        # A wrapper must not leave background descendants with writer material.
        try:
            os.killpg(child.pid, 0)
        except ProcessLookupError:
            pass
        else:
            os.killpg(child.pid, signal.SIGKILL)
            raise TimeoutError('CORRECTION_GROUP_UNKNOWN')
        if child.returncode:
            raise RuntimeError('CORRECTION_PROVIDER_FAILED')
        if output.stat().st_size > policy['budget']['max_output_bytes']:
            raise ValueError('CORRECTION_OUTPUT_TOO_LARGE')
        stream.flush()
        os.fsync(stream.fileno())


def validate_selection(settings):
    first = settings.get('first_auto_episode')
    backfill = settings.get('backfill', [])
    if type(first) is not int or first < 70 or not isinstance(backfill, list) or any(e not in BACKFILL_EPISODES for e in backfill) or len(set(backfill)) != len(backfill):
        raise ValueError('POSTRECORD_SELECTION_INVALID')


def selected_episodes(root, settings):
    validate_selection(settings)
    registry = json.loads((root / 'episode-registry.json').read_bytes())['episodes']
    return sorted((ep for ep, entry in registry.items()
        if re.fullmatch(r'ep[1-9]\d*', ep) and ep not in EXCLUDED_EPISODES
        and entry.get('episode') == int(ep[2:])
        and ((int(ep[2:]) >= settings['first_auto_episode'] and entry.get('status') in ('published', 'in_production'))
            or (ep in settings.get('backfill', []) and entry.get('status') == 'published'))),
        key=lambda ep: int(ep[2:]))


def recording_window(now=None):
    local = (now or datetime.now(timezone.utc)).astimezone(TAIPEI)
    return local.weekday() in (2, 4) and 13 * 60 <= local.hour * 60 + local.minute < 22 * 60


def resolve_page(root, episode, settings, fd):
    # Discovery receipts are local; there is no general Notion client in Python.
    job = safe_path(root, 'data/postrecord-jobs/' + episode)
    directory = job / ('resolve-' + uuid.uuid4().hex)
    directory.mkdir(mode=0o700)
    output = directory / 'page.json'
    run_command([settings['node'], str(root / 'tools/postrecord-boundary.mjs'), 'resolve', episode,
        settings['notion_config'], str(output)], root, directory / 'resolve.log', fd)
    binding = json.loads(output.read_bytes())
    if not PAGE_ID.fullmatch(binding.get('page_id', '')) or binding.get('title_prefix') != f'EP.{episode[2:]}｜' or binding.get('database_id') != '2f241c31-5276-80b9-aacb-dec0a438b0a8':
        raise ValueError('EXACT_NOTION_PAGE_BINDING_REQUIRED')
    return binding


def notify_event(root, settings, episode, status, reason='', *, sender=None, now=None):
    # Episode receipts are permanent; system incidents get one receipt per Taipei day.
    directory = safe_path(root, 'data/postrecord-notifications')
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    identity = [episode, 'POSTRECORD_FAILED' if status in ('CORRECTION_FAILED','BLOCKED','OVERDUE') else status]
    if episode == '系統':
        identity.append((now or datetime.now(timezone.utc)).astimezone(TAIPEI).date().isoformat())
    key = sha(encoded(identity))
    fd = os.open(safe_path(directory, key + '.lock'), os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        file = safe_path(directory, key + '.json')
        prior = json.loads(file.read_bytes()) if file.exists() else {}
        if prior.get('action') == 'unknown':
            print('POSTRECORD_NOTIFICATION_UNKNOWN:' + episode, file=sys.stderr)
            return prior
        if prior.get('action') in ('notified', 'deduped'):
            return prior
        if prior.get('attempts',0) >= MAX_ATTEMPTS:
            return prior
        attempts = prior.get('attempts',0)+1
        text = f'{episode.upper()} 逐字稿已進 Notion' if status == 'NOTION_READBACK_VERIFIED' else f'{episode.upper()} 逐字稿卡住：{reason}'
        # Persist intent before network; an interrupted send is unknown, never blindly doubled.
        durable_json(file, {'episode': episode, 'status': status, 'action': 'unknown', 'at': stamp(), 'attempts':attempts})
        if sender:
            result = sender(text)
        else:
            env = {k: os.environ[k] for k in ('HOME', 'PATH', 'LANG') if k in os.environ}
            reply = subprocess.run([settings['node'], str(root / 'tools/postrecord-boundary.mjs'),
                'notify', str(root), text, ''], env=env, capture_output=True, text=True, timeout=30)
            try:
                result = json.loads(reply.stdout) if reply.returncode == 0 else {'action': 'send_failed'}
            except ValueError:
                result = {'action': 'send_failed'}
        record = {'episode': episode, 'status': status, 'at': stamp(), 'action': result.get('action', 'send_failed'), 'attempts':attempts}
        durable_json(file, record)
        if record['action'] not in ('notified', 'deduped'):
            print('POSTRECORD_NOTIFICATION_UNDELIVERED:' + episode, file=sys.stderr)
        return record
    finally:
        os.close(fd)


def alert_reason(state):
    reason = state.get('hold_reason', '')
    if reason.startswith('APPEND_'):
        return 'Notion 頁尾或原稿已變動，已停止追加並保留原頁'
    return {'PAGE_RESOLUTION_FAILED': '找不到唯一的節目原頁，請檢查「主題與內容」',
        'RSS_PROOF_FAILED': '上架資料與節目登記不一致',
        'SOURCE_CHANGED': '來源或設定有變動，已保留原稿並停止',
        'OUTPUT_CHANGED': '逐字稿檔案已被修改，已保留修改',
        'INTERRUPTED': '上次工作中斷，需核對保留的紀錄',
        'RETRY_EXHAUSTED': '重試三次仍未完成，請檢查保留的紀錄',
        'CORRECTION_APP_TIMEOUT': 'app 校對逾時，已停止等候，未寫逐字稿',
        'CORRECTION_REJECTED': 'app 校對提案驗證失敗，未寫逐字稿',
        'STAGE_FAILED': '處理失敗，請檢查保留的紀錄'}.get(reason, '頁尾不符或處理失敗，已保留原頁，請檢查紀錄')


def download_audio(url, output, limit, *, allow_loopback_http=False):
    def validate(candidate):
        parsed = urllib.parse.urlsplit(candidate)
        fixture = (allow_loopback_http and parsed.scheme == 'http'
            and parsed.hostname in ('127.0.0.1', '::1', 'localhost'))
        if parsed.username or parsed.password or not parsed.hostname or (parsed.scheme != 'https' and not fixture):
            raise ValueError('AUDIO_URL_INVALID')

    class AudioRedirectHandler(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            validate(newurl)
            return super().redirect_request(req, fp, code, msg, headers, newurl)

    validate(url)
    request = urllib.request.Request(url, headers={'User-Agent': 'JcvPostrecord/1.0'})
    opener = urllib.request.build_opener(AudioRedirectHandler())
    with opener.open(request, timeout=30) as response, output.open('xb') as stream:
        started = time.monotonic()
        count = 0
        while chunk := response.read(1024 * 1024):
            if time.monotonic()-started > 270:
                raise TimeoutError('AUDIO_DOWNLOAD_TIMEOUT')
            count += len(chunk)
            if count > limit:
                raise ValueError('AUDIO_TOO_LARGE')
            stream.write(chunk)
        expected = response.headers.get('Content-Length')
        if not count or (expected and int(expected) != count):
            raise ValueError('AUDIO_INCOMPLETE')
        stream.flush()
        os.fsync(stream.fileno())


def run_command(argv, directory, log, lock_fd, timeout=300, offline=False, python=None):
    env = {k: os.environ[k] for k in ('HOME', 'PATH', 'LANG', 'XDG_CACHE_HOME') if k in os.environ}
    env['PYTHONDONTWRITEBYTECODE'] = '1'
    if offline:
        env.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', OMP_NUM_THREADS='4', MKL_NUM_THREADS='4')
    # The direct Python/Node child retains the lock if this controller dies.
    with tempfile.TemporaryDirectory(prefix='python-', dir=log.parent) as bin_dir, log.open('ab') as stream:
        if python is not None:
            # The existing Node voice consumer calls bare python3. A private PATH
            # shim execs the configured venv path verbatim, preserving pyvenv.cfg.
            shim = Path(bin_dir) / 'python3'
            shim.write_text('#!/bin/sh\nexec ' + shlex.quote(python) + ' "$@"\n')
            shim.chmod(0o700)
            env['PATH'] = bin_dir + os.pathsep + env.get('PATH', os.defpath)
        child = subprocess.Popen(argv,cwd=directory,env=env,stdin=subprocess.DEVNULL,
            stdout=stream,stderr=stream,start_new_session=True,pass_fds=(lock_fd,))
        try:
            child.wait(timeout=timeout)
        except BaseException:
            try:
                os.killpg(child.pid,signal.SIGKILL)
            except ProcessLookupError:
                pass
            child.wait()
            raise
        result = child
    if result.returncode:
        # Retain the full log locally; expose only a known machine error category.
        errors = re.findall(r'(?:ERROR: |^)(APPEND_[A-Z_]+|POSTRECORD_[A-Z_0-9]+|CORRECTION_[A-Z_]+)', log.read_text(errors='replace'), re.M)
        if errors:
            raise ValueError(errors[-1])
        raise RuntimeError('COMMAND_FAILED:' + Path(argv[0]).name)


def run_job(root, episode, settings, *, rss_bytes=None, transcribe=None, now=None,
            verify_notion=False, resume_interrupted=False, _test_allow_loopback_http=False):
    validate_switches(settings)
    if settings.get('enabled') is not True:
        return {'episode': episode, 'status': 'DISABLED'}
    if _test_allow_loopback_http and transcribe is None:
        raise ValueError('HTTP_FIXTURE_REQUIRES_TEST_ASR')
    invocation_started = time.monotonic()
    root = Path(root).resolve()
    if not re.fullmatch(r'ep[1-9]\d*', episode):
        raise ValueError('EPISODE_INVALID')
    if episode not in selected_episodes(root, settings):
        raise ValueError('EPISODE_NOT_SELECTED')
    limit = settings.get('max_audio_bytes', 256 * 1024 * 1024)
    if type(limit) is not int or not 0 < limit <= 512 * 1024 * 1024:
        raise ValueError('AUDIO_LIMIT_INVALID')
    ep_root = safe_path(root, episode)
    rss = rss_module(root)
    rss_bytes = rss.load_rss(None) if rss_bytes is None else rss_bytes
    evidence = rss.prove(root, rss_bytes, episode)
    items = rss.rss_items(rss_bytes)
    item = next(i for i in items if (i.findtext('title') or '').strip().startswith(f'EP.{episode[2:]}｜'))
    url = item.find('enclosure').get('url').strip()
    parsed = urllib.parse.urlsplit(url)
    if parsed.username or parsed.password:
        raise ValueError('AUDIO_URL_INVALID')
    inputs = {name: identify(safe_path(ep_root, name)) for name in EPISODE_INPUTS if (ep_root / name).exists()}
    sources = {name: identify(root / name) for name in REQUIRED_SOURCES}
    job = safe_path(root, 'data/postrecord-jobs/' + episode)
    job.mkdir(parents=True, exist_ok=True, mode=0o700)
    lock_path = safe_path(job, 'worker.lock')
    fd = os.open(lock_path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'episode': episode, 'status': 'POSTRECORD_BUSY'}
        state_file = safe_path(job, 'state.json')
        prior = json.loads(state_file.read_bytes()) if state_file.exists() else None
        if prior and prior.get('status') == 'NOTION_READBACK_VERIFIED':
            return prior
        if prior and prior.get('status') in ('CORRECTION_APP_TIMEOUT','CORRECTION_INVALID_PROPOSAL'):
            return prior
        if prior and prior.get('status') == 'BLOCKED' and not resume_interrupted:
            raise ValueError('POSTRECORD_HELD')
        contract = {'episode': episode, 'rss_proof': evidence['proof'],
            'sources': sources, 'episode_inputs': inputs,
            'settings_sha256': sha(encoded(material_settings(settings)))}
        generation = sha(encoded(contract))
        state = prior or {
            'schema': 'podcast-postrecord/v2', 'episode': episode, 'generation': generation,
            'inputs': contract, 'stages': {}, 'started_at': stamp()}

        def hold(reason):
            state.update(status='BLOCKED', hold_reason=reason, held_at=stamp())
            durable_json(state_file, state)

        if prior and prior.get('schema') != 'podcast-postrecord/v2':
            hold('LEGACY_GENERATION_REQUIRES_REVIEW')
            raise ValueError('LEGACY_GENERATION_REQUIRES_REVIEW')
        if state['generation'] != generation or state['inputs'] != contract:
            hold('SOURCE_CHANGED')
            raise ValueError('SOURCE_CHANGED: retain prior generation and cumulative attempts')
        switches = {'enabled': settings.get('enabled'), 'correction': settings.get('correction', {}).get('enabled',False), 'append': settings.get('notion_append_enabled',False)}
        if state.get('switches') != switches:
            state.setdefault('switch_history', []).append({'at':stamp(), 'switches':switches})
            state['switches'] = switches
        work = safe_path(job, generation)
        work.mkdir(exist_ok=True, mode=0o700)

        def check_inputs():
            current = {name: identify(safe_path(ep_root, name)) for name in EPISODE_INPUTS if (ep_root / name).exists()}
            if current != inputs or any(identify(root / name) != expected for name, expected in sources.items()):
                hold('SOURCE_CHANGED')
                raise ValueError('SOURCE_CHANGED: input changed during the retained generation')

        check_inputs()
        for record in state['stages'].values():
            if record['status'] in ('done', 'waiting'):
                for name, expected in record['outputs'].items():
                    file = safe_path(work, name)
                    if not file.is_file() or identify(file) != expected:
                        hold('OUTPUT_CHANGED')
                        raise ValueError('OUTPUT_CHANGED:' + name)
        if state['stages'].get('correct', {}).get('status') in ('running','unknown'):
            hold('INTERRUPTED')
            raise ValueError('INTERRUPTED: correction dispatch outcome must be reconciled, never resent')
        if any(r['status'] == 'running' for r in state['stages'].values()) and not resume_interrupted:
            hold('INTERRUPTED')
            raise ValueError('INTERRUPTED: confirm retained attempt before explicit resume')

        def stage(name, action, timeout=300):
            previous = state['stages'].get(name, {})
            if previous.get('status') == 'done':
                return work / previous['directory']
            if not stage_fits(timeout, now):
                state.update(status='DEFERRED_RECORDING_WINDOW')
                durable_json(state_file,state)
                raise DeferredRecordingWindow()
            retry_at = previous.get('next_retry_at')
            if retry_at and datetime.fromisoformat(retry_at) > (now or datetime.now(timezone.utc)):
                return None
            if time.monotonic()-invocation_started + timeout > 7440:
                state.update(status='DEFERRED_RUNTIME_BUDGET')
                durable_json(state_file,state)
                raise DeferredRecordingWindow()
            waiting = name == 'correct' and previous.get('status') == 'waiting'
            attempt = previous.get('attempts',0) + (0 if waiting else 1)
            if attempt > MAX_ATTEMPTS:
                hold('RETRY_EXHAUSTED')
                raise ValueError('RETRY_EXHAUSTED:' + name)
            suffix = '-' + uuid.uuid4().hex if previous.get('status') == 'deferred' else ''
            directory = safe_path(work, previous['directory'] if waiting else f'{name}-{attempt}{suffix}')
            record = {'status': 'running', 'attempts': attempt, 'directory': directory.name, 'started_at': stamp()}
            state['stages'][name] = record
            state['status'] = 'running'
            durable_json(state_file, state)
            try:
                if not waiting:
                    directory.mkdir(mode=0o700)
                check_inputs()
                outputs = action(directory)
                check_inputs()
                record.update(status='done', ended_at=stamp(),
                    outputs={str(f.relative_to(work)): identify(f) for f in outputs})
            except WaitingCorrection:
                record.update(status='waiting', outputs={str(f.relative_to(work)):identify(f)
                    for f in directory.iterdir() if f.is_file()})
                state.update(status='WAITING_CORRECTION')
                durable_json(state_file,state)
                raise
            except DeferredRecordingWindow:
                record.update(status='deferred',attempts=previous.get('attempts',0),ended_at=stamp())
                state.update(status='DEFERRED_RECORDING_WINDOW')
                durable_json(state_file,state)
                raise
            except Exception as error:
                record.update(status='failed', ended_at=stamp(), error=type(error).__name__)
                reason = str(error).split(':')[0]
                if name == 'correct' and settings['correction'].get('route', 'app') == 'app':
                    state.update(status='CORRECTION_APP_TIMEOUT' if str(error) == 'CORRECTION_APP_TIMEOUT' else 'CORRECTION_INVALID_PROPOSAL', hold_reason=str(error).split(':')[0], failure_incident='CORRECTION_FAILED')
                    durable_json(state_file,state)
                    raise
                if name == 'correct':
                    proposal_error = isinstance(error, CorrectionProposalError)
                    if not proposal_error or state.get('correction_dispatches',0) >= MAX_ATTEMPTS:
                        state['failure_incident'] = 'CORRECTION_FAILED'
                    unknown = isinstance(error, (TimeoutError,subprocess.TimeoutExpired))
                    deterministic = isinstance(error, ValueError)
                    record['status'] = 'unknown' if unknown else 'failed'
                    state['hold_reason'] = 'INTERRUPTED' if unknown else ('PAGE_RESOLUTION_FAILED' if reason == 'POSTRECORD_REFERENCE_BINDING' else ('CORRECTION_REJECTED' if deterministic or proposal_error else 'STAGE_FAILED'))
                    state['status'] = 'BLOCKED' if unknown or deterministic or state.get('correction_dispatches',0) >= MAX_ATTEMPTS else 'RETRY_WAIT'
                    record['next_retry_at'] = ((now or datetime.now(timezone.utc))+timedelta(minutes=10 if attempt==1 else 30)).isoformat()
                    durable_json(state_file,state)
                    raise
                state['hold_reason'] = reason if re.fullmatch(r'(?:APPEND_[A-Z_]+|CORRECTION_[A-Z_]+|SOURCE_CHANGED|OUTPUT_CHANGED)', reason) else ('RETRY_EXHAUSTED' if attempt >= MAX_ATTEMPTS else 'STAGE_FAILED')
                state['status'] = 'BLOCKED' if attempt >= MAX_ATTEMPTS or reason.startswith(('SOURCE_CHANGED','OUTPUT_CHANGED','APPEND_','CORRECTION_')) else 'RETRY_WAIT'
                durable_json(state_file, state)
                raise
            durable_json(state_file, state)
            return directory

        def acquire(directory):
            durable_json(directory / 'source.json', {'proof': evidence, 'review_status': 'asr_draft'})
            (directory / 'source.rss').write_bytes(rss_bytes)
            download_audio(url, directory / 'audio.mp3', limit,
                allow_loopback_http=_test_allow_loopback_http)
            return [directory / n for n in ('audio.mp3', 'source.json', 'source.rss')]

        audio_dir = stage('download', acquire, 300)
        audio = audio_dir / 'audio.mp3'

        def recognize(directory):
            output = directory / 'audio.srt'
            if transcribe is None:
                run_command([settings['python'], str(root / 'tools/transcribe.py'), str(audio),
                    settings['model'], '--out-dir', str(directory)], root,
                    directory / 'asr.log', fd, timeout=7200, offline=True)
            else:
                transcribe(audio, output, lock_fd=fd)
            if not output.is_file() or not re.search(r'\d{2}:\d{2}:\d{2},\d{3} --> ', output.read_text()):
                raise ValueError('ASR_EMPTY_OR_INVALID')
            return [output]

        asr_dir = stage('asr', recognize, 7200)
        if not settings.get('correction', {}).get('enabled'):
            state.update(status='ASR_READY')
            durable_json(state_file,state)
            return state

        policy = correction_policy(settings)
        if 'correction_policy_sha256' in state and state['correction_policy_sha256'] != sha(encoded(policy)):
            hold('SOURCE_CHANGED')
            raise ValueError('SOURCE_CHANGED: correction policy changed')
        state['correction_policy_sha256'] = sha(encoded(policy))
        helper = str((root / 'tools/lib/asr-correction.mjs').resolve())

        resolution_checked = False
        resolution_status = None

        def discover_page(force=False):
            nonlocal resolution_checked, resolution_status
            if resolution_checked and not (force and resolution_status is None):
                if resolution_status:
                    state['status'] = resolution_status
                    durable_json(state_file,state)
                    return None
                return state.get('page')
            resolution_checked = True
            admission_file = safe_path(job,'admission.json')
            admission = json.loads(admission_file.read_bytes()) if admission_file.exists() else {}
            failures = admission.get('attempts',0)
            if admission.get('status') == 'BLOCKED' or failures >= MAX_ATTEMPTS:
                hold('PAGE_RESOLUTION_FAILED')
                raise ValueError('POSTRECORD_HELD')
            durable_json(admission_file,{'episode':episode,'status':'running',
                'attempts':failures+1,'started_at':stamp()})
            try:
                current = resolve_page(root,episode,settings,fd)
                if state.get('page') and state['page'] != current:
                    hold('SOURCE_CHANGED')
                    raise ValueError('SOURCE_CHANGED: page binding changed')
                state['page'] = current
                durable_json(admission_file,{'episode':episode,'status':'RESOLVED','attempts':failures})
                durable_json(state_file,state)
                return current
            except Exception as error:
                reason = str(error) if isinstance(error,ValueError) else ''
                if reason == 'POSTRECORD_PAGE_MATCHES_0':
                    # A missing app-created page is waiting, never a consumed
                    # failure budget. It can appear after RSS with no operator reset.
                    resolution_status = 'WAITING_NOTION_PAGE'
                    admission = {'episode':episode,'status':resolution_status,'attempts':failures}
                else:
                    deterministic = reason.startswith(('POSTRECORD_PAGE_', 'POSTRECORD_DATABASE_', 'POSTRECORD_TITLE_', 'EXACT_NOTION_PAGE_', 'SOURCE_CHANGED'))
                    resolution_status = 'BLOCKED' if deterministic or failures+1 >= MAX_ATTEMPTS else 'RETRY_WAIT'
                    admission = {'episode':episode,'status':resolution_status,'attempts':failures+1,
                        'hold_reason':'PAGE_RESOLUTION_FAILED' if deterministic else ('RETRY_EXHAUSTED' if failures+1>=MAX_ATTEMPTS else 'STAGE_FAILED')}
                durable_json(admission_file,admission)
                state.update(status=resolution_status)
                if admission.get('hold_reason'):
                    state['hold_reason'] = admission['hold_reason']
                durable_json(state_file,state)
                if resolution_status == 'BLOCKED':
                    raise
                return None

        # References are optional, but deterministic page identity failures are
        # held before any model dispatch. ASR has already been retained.
        page = discover_page() if settings.get('notion_config') else None

        def prepare_correction(directory):
            raw_file = asr_dir / 'audio.srt'
            words = sorted(set(item['name'] for item in json.loads((root / 'data/stock-names.json').read_bytes()).values()))
            references = words+json.loads((root/'data/transcript-proper-names.json').read_bytes())['names']
            gap = None
            script = ''
            # The optional GET supplies untrusted script prose before the transcript.
            # Unavailable references retain the existing correction behavior.
            try:
                binding = page
                if binding:
                    durable_json(directory/'page-binding.json',binding)
                    durable_json(directory/'vocabulary.json',references)
                    run_command([settings['node'], str(root/'tools/postrecord-boundary.mjs'),'names-reference',
                        str(directory/'page-binding.json'),settings['notion_config'],str(directory/'vocabulary.json'),
                        str(directory/'names-reference.json'),episode],root,directory/'reference.log',fd,timeout=30)
                    names = json.loads((directory/'names-reference.json').read_bytes())
                    if not isinstance(names.get('script'), str):
                        raise ValueError('POSTRECORD_REFERENCE_SCRIPT')
                    references += names['words']
                    script = names['script']
                else:
                    gap = 'reference_gap'
            except Exception as error:
                if str(error).startswith('POSTRECORD_REFERENCE_BINDING'):
                    hold('PAGE_RESOLUTION_FAILED')
                    raise
                if state.get('status') == 'BLOCKED':
                    raise
                gap = 'reference_gap'
            table = json.loads((root/'tools/asr-fixes.json').read_bytes())
            context = {'rss_proof':evidence['proof'],'audio':identify(audio),'raw_srt':identify(raw_file),
                'episode_inputs':inputs,'sources':sources,'page':state.get('page'), 'reference_gap':gap,
                'air_date':json.loads((root/'episode-registry.json').read_bytes())['episodes'][episode]['air_date']}
            durable_json(directory/'context.json',{'context':context,'references':references,'script':script,
                'candidates':table.get('global',[])+table.get(episode,[]),'budget':policy['budget']})
            run_command([settings['node'],helper,'prepare',str(raw_file),episode,str(directory),str(directory/'context.json')],root,directory/'prepare.log',fd,timeout=30)
            request = directory/'request.json'
            model_input = directory/'input.txt'
            instructions = root/'tools/asr-correction-instructions.txt'
            if model_input.stat().st_size + instructions.stat().st_size > policy['budget']['max_input_bytes']:
                raise ValueError('CORRECTION_MATERIAL_TOO_LARGE')
            shutil.copyfile(instructions, directory/'instructions.txt')

        def correct(directory):
            raw_file = asr_dir / 'audio.srt'
            if not (directory/'request.json').exists():
                prepare_correction(directory)
            model_input = directory/'input.txt'
            instructions = directory/'instructions.txt'
            if policy.get('route', 'app') == 'app':
                exchange = state.get('correction_exchange')
                if exchange is None:
                    exchange = {'schema':'postrecord-correction-exchange/v1', 'episode':episode,
                        'generation':generation, 'directory':str(directory.relative_to(job)),
                        'files':{name:identify(directory/name) for name in ('request.json','input.txt','instructions.txt')},
                        'inbox':f'{generation}/correction-inbox',
                        'deadline':((now or datetime.now(timezone.utc))+timedelta(seconds=policy.get('wait_timeout_seconds',3600))).isoformat()}
                    exchange['request_id'] = sha(encoded(exchange))
                    state['correction_exchange'] = exchange
                    durable_json(state_file,state)
                inbox = safe_path(job,exchange['inbox'])
                receipt_file = safe_path(inbox,'receipt.json')
                if not receipt_file.exists():
                    if (now or datetime.now(timezone.utc)) >= datetime.fromisoformat(exchange['deadline']):
                        state.update(status='CORRECTION_APP_TIMEOUT',hold_reason='CORRECTION_APP_TIMEOUT',failure_incident='CORRECTION_FAILED')
                        durable_json(state_file,state)
                        raise TimeoutError('CORRECTION_APP_TIMEOUT')
                    raise WaitingCorrection()
                receipt = json.loads(receipt_file.read_bytes())
                received = datetime.fromisoformat(receipt.get('received_at',''))
                if received >= datetime.fromisoformat(exchange['deadline']):
                    raise TimeoutError('CORRECTION_APP_TIMEOUT')
                proposal = safe_path(inbox,'proposal.json')
                if receipt.get('request_id') != exchange['request_id'] or receipt.get('proposal') != identify(proposal):
                    raise ValueError('CORRECTION_INBOX_BINDING')
                shutil.copyfile(proposal,safe_path(directory,'proposal.json'))
                durable_json(directory/'transport-receipt.json',receipt)
                accept_proposal(directory,raw_file)
                return [f for f in directory.iterdir() if f.is_file()]
            # Backup launcher is only available to offline/manual callers;
            # verify_runtime rejects model dispatch on the formal host.
            if not stage_fits(policy['budget']['timeout_seconds'],now):
                raise DeferredRecordingWindow()
            calls = state.get('correction_dispatches',0)
            if calls >= MAX_ATTEMPTS:
                raise ValueError('CORRECTION_DISPATCH_EXHAUSTED')
            state['correction_dispatches'] = calls+1
            durable_json(state_file,state)
            # Only copies of closed material and instructions enter the private cwd.
            scratch = directory/'scratch'
            scratch.mkdir(mode=0o700)
            shutil.copyfile(model_input,scratch/'input.txt')
            shutil.copyfile(instructions,scratch/'instructions.txt')
            (scratch/'input.txt').chmod(0o400)
            (scratch/'instructions.txt').chmod(0o400)
            started = stamp()
            clock_start = time.monotonic()
            try:
                run_correction_launcher(policy['launcher_argv']+['instructions.txt','input.txt'],scratch,
                    directory/'proposal.json',directory/'launcher.log',fd,policy)
            finally:
                durable_json(directory/'usage.json',{'model':policy['model'],'started_at':started,'ended_at':stamp(),
                    'elapsed_seconds':round(time.monotonic()-clock_start,3),
                    'input_tokens':'unknown','cached_tokens':'unknown','output_tokens':'unknown',
                    'cost':'unknown','source':'launcher seam; no provider usage receipt','human_interventions':0})
            if identify(model_input) != identify(scratch/'input.txt') or identify(instructions) != identify(scratch/'instructions.txt'):
                raise ValueError('CORRECTION_REQUEST_CHANGED')
            accept_proposal(directory,raw_file)
            return [f for f in directory.iterdir() if f.is_file()]

        def accept_proposal(directory,raw_file):
            try:
                run_command([settings['node'],helper,'accept',str(raw_file),episode,str(directory)],root,directory/'validation.log',fd,timeout=30)
            except Exception as error:
                if (directory/'validation.log').read_text().strip().startswith('CORRECTION_PROPOSAL_'):
                    raise CorrectionProposalError('CORRECTION_REJECTED') from error
                raise ValueError('CORRECTION_REJECTED') from error


        correct_dir = stage('correct',correct,policy['budget']['timeout_seconds']+120)
        if correct_dir is None:
            return state
        bundle = correct_dir/'accepted-corrections.json'
        run_command([settings['node'],helper,'verify',str(asr_dir/'audio.srt'),episode,str(correct_dir)],root,work/'correction-verify.log',fd)

        def build(directory):
            workspace = directory / 'podcast'
            target = workspace / episode
            target.mkdir(parents=True)
            (workspace / 'tools').symlink_to(root / 'tools', target_is_directory=True)
            shutil.copyfile(audio, target / 'audio.mp3')
            shutil.copyfile(asr_dir / 'audio.srt', target / 'audio.srt')
            for name in inputs:
                shutil.copyfile(ep_root / name, target / name)
            durable_json(target / 'published-audio-source.json', {
                'episode': episode, 'kind': 'official_published_audio_not_recording_master',
                'path': f'{episode}/audio.mp3', **identify(audio),
                'transcript_policy': '正式 RSS 音檔，非錄音母帶；ASR 初稿未人工聽校。',
                'proof': evidence['proof']})
            run_command([settings['node'], str((root / 'tools/build-transcript.mjs').resolve()), episode,
                '--root', str(workspace), '--srt', f'{episode}/audio.srt', '--audio', f'{episode}/audio.mp3',
                '--model', settings['model'], '--correction-bundle',str(bundle)], root, directory / 'build.log', fd, python=settings['python'])
            run_command([settings['node'], str((root / 'tools/build-transcript-reading-projection.mjs').resolve()),
                episode, '--root', str(workspace)], root, directory / 'projection.log', fd,timeout=30)
            run_command([settings['node'],helper,'consumer-check',str(asr_dir/'audio.srt'),episode,str(correct_dir),
                str(target/'transcript-timing.json')],root,directory/'consumer-check.log',fd,timeout=30)
            run_command([settings['node'],str((root/'tools/build-transcript-reading-projection.mjs').resolve()),
                episode,'--root',str(workspace),'--check'],root,directory/'projection-check.log',fd,timeout=30)
            for name in (f'{episode}-逐字稿.md', f'{episode}-逐字稿.notion.md', 'transcript-receipt.json', 'transcript-timing.json'):
                if not (target / name).is_file():
                    raise ValueError('BUILD_OUTPUT_MISSING')
            # Same boundary as the EP67/68 delivery: the sync client's source is
            # timecoded narration, not builder headings/ASR provenance metadata.
            source = target / f'{episode}-逐字稿.md'
            narration, kept, metadata = [], [], []
            for index, line in enumerate(source.read_text().splitlines()):
                if re.fullmatch(r'\[\d{2}:[0-5]\d\] .+', line):
                    narration.append(line)
                    kept.append(index + 1)
                elif not line.strip() or line.startswith('>') or (index == 0 and line.startswith(f'# {episode.upper()} 逐字稿')):
                    metadata.append(index + 1)
                else:
                    raise ValueError('SOURCE_NARRATION_UNCLASSIFIED')
            if not narration:
                raise ValueError('SOURCE_NARRATION_EMPTY')
            timed = target / 'source-narration.txt'
            timed.write_text('\n'.join(narration) + '\n')
            durable_json(target / 'source-narration-audit.json', {'source': identify(source),
                'narration': identify(timed), 'kept_line_numbers': kept,
                'metadata_line_numbers': metadata, 'all_narration_preserved_exactly': True})
            return list(target.iterdir())

        build_dir = stage('build', build,420)
        target = build_dir / 'podcast' / episode
        transcript = target / f'{episode}-逐字稿.notion.md'
        if settings.get('notion_append_enabled') is not True:
            state.update(status='CORRECTED_LOCAL_READY')
            durable_json(state_file,state)
            return state
        if not stage_fits(1020,now):
            state.update(status='DEFERRED_RECORDING_WINDOW')
            durable_json(state_file,state)
            return state
        binding = discover_page(force=True)
        if binding is None:
            return state
        snapshot = safe_path(work, 'notion-prefix.json')
        verify_argv = [settings['node'], str((root / 'tools/sync-transcript-to-notion.mjs').resolve()),
            '--append-only', '--page-id', binding['page_id'], '--expect-title-prefix', binding['title_prefix'],
            '--transcript', str(transcript), '--source-transcript', str(target / 'source-narration.txt'),
            '--prefix-snapshot', str(snapshot), '--config', settings['notion_config']]
        handoff = {'episode': episode, 'generation': generation, **binding,
            'transcript': str(transcript), **identify(transcript), 'review_status': 'asr_draft',
            'writer': 'postrecord-transcript-append', 'verify_argv': verify_argv,
            'source_audio': {'path': str(audio), **identify(audio)}}
        state['handoff'] = handoff

        def notion(directory):
            check_inputs()
            for record in state['stages'].values():
                if record['status'] == 'done':
                    for name,expected in record['outputs'].items():
                        if identify(safe_path(work,name)) != expected:
                            hold('OUTPUT_CHANGED')
                            raise ValueError('OUTPUT_CHANGED')
            run_command([settings['node'],helper,'consumer-check',str(asr_dir/'audio.srt'),episode,str(correct_dir),
                str(target/'transcript-timing.json')],root,directory/'consumer-verify.log',fd,timeout=30)
            # Reuse the same create-only prefix snapshot across all three attempts.
            # A partial append or an edited prefix fails the existing consumer.
            check_dir = directory / 'check'
            check_dir.mkdir(mode=0o700)
            run_command(verify_argv + ['--out-dir', str(check_dir)], root, directory / 'check.log', fd)
            checked = json.loads((check_dir / 'notion-append-only-check-summary.json').read_bytes())
            if checked.get('page_id') != binding['page_id'] or checked.get('canonical_sha256') != handoff['sha256'] or checked.get('live_state') not in ('append', 'synced'):
                raise ValueError('NOTION_CHECK_MISMATCH')
            prefix_sha = identify(snapshot)['sha256']
            if checked.get('prefix_snapshot_sha256') != prefix_sha:
                raise ValueError('NOTION_PREFIX_SNAPSHOT_MISMATCH')
            if verify_notion:
                if checked['live_state'] != 'synced':
                    raise ValueError('NOTION_NOT_SYNCED')
            elif checked['live_state'] == 'append':
                if not stage_fits(630,now):
                    raise DeferredRecordingWindow()
                check_inputs()
                for record in state['stages'].values():
                    if record['status'] == 'done':
                        for name,expected in record['outputs'].items():
                            if identify(safe_path(work,name)) != expected:
                                raise ValueError('OUTPUT_CHANGED')
                run_command([settings['node'],helper,'consumer-check',str(asr_dir/'audio.srt'),episode,str(correct_dir),
                    str(target/'transcript-timing.json')],root,directory/'pre-apply-verify.log',fd,timeout=30)
                apply_dir = directory / 'apply'
                apply_dir.mkdir(mode=0o700)
                run_command(verify_argv + ['--out-dir', str(apply_dir), '--apply',
                    '--expect-prefix-snapshot-sha256', prefix_sha], root, directory / 'apply.log', fd)
            # A separate new invocation traverses all blocks again, never the apply summary.
            fresh_dir = directory / ('readback-' + uuid.uuid4().hex)
            fresh_dir.mkdir(mode=0o700)
            run_command(verify_argv + ['--out-dir', str(fresh_dir),
                '--expect-prefix-snapshot-sha256', prefix_sha], root, directory / 'readback.log', fd)
            summary_file = fresh_dir / 'notion-append-only-check-summary.json'
            summary = json.loads(summary_file.read_bytes())
            if summary.get('live_state') != 'synced' or summary.get('page_id') != binding['page_id'] or summary.get('canonical_sha256') != handoff['sha256'] or summary.get('prefix_sha256') != checked['prefix_sha256']:
                raise ValueError('NOTION_READBACK_MISMATCH')
            state['readback'] = {'at': stamp(), 'page_id': binding['page_id'], 'sha256': handoff['sha256'],
                'prefix_sha256': summary['prefix_sha256'], 'summary_path': str(summary_file), 'summary': identify(summary_file)}
            durable_json(directory / 'readback.json', state['readback'])
            return [directory / 'readback.json', snapshot, summary_file]

        stage('notion', notion,1020)
        state.update(status='NOTION_READBACK_VERIFIED')
        durable_json(work / 'transcript-handoff.json', handoff)
        durable_json(state_file, state)
        return state
    except (DeferredRecordingWindow, WaitingCorrection):
        return state
    finally:
        os.close(fd)


def run_tick(root, settings, rss_bytes, *, now=None, notifier=notify_event, **options):
    validate_switches(settings)
    if settings.get('enabled') is not True:
        return [{'status':'DISABLED'}]
    results = []
    due = []
    registry = json.loads((root / 'episode-registry.json').read_bytes())['episodes']
    for episode in selected_episodes(root, settings):
        job = safe_path(root, f'data/postrecord-jobs/{episode}')
        state_file = safe_path(job, 'state.json')
        state = json.loads(state_file.read_bytes()) if state_file.exists() else {}
        admission_file = safe_path(job, 'admission.json')
        admission = json.loads(admission_file.read_bytes()) if admission_file.exists() else {}
        if state.get('status') == 'NOTION_READBACK_VERIFIED':
            notifier(root, settings, episode, state['status'])
            continue
        if state.get('status') in ('BLOCKED','CORRECTION_APP_TIMEOUT','CORRECTION_INVALID_PROPOSAL') or admission.get('status') == 'BLOCKED':
            notifier(root, settings, episode, (state or admission).get('failure_incident','BLOCKED'), alert_reason(state or admission))
            continue
        try:
            rss = rss_module(root)
            if registry[episode]['status'] == 'in_production':
                items = [item for item in rss.rss_items(rss_bytes)
                    if (item.findtext('title') or '').strip().startswith(f'EP.{episode[2:]}｜')]
                if not items:
                    results.append({'episode': episode, 'status': 'WAITING_RSS_PROOF'})
                    continue
                if len(items) == 1:
                    published, evidence = rss.evidence_for(items[0], episode)
                    rss.check_dates(published, evidence, registry[episode], episode, now or datetime.now(timezone.utc))
                    if published > (now or datetime.now(timezone.utc)):
                        results.append({'episode': episode, 'status': 'WAITING_RSS_PROOF'})
                        continue
            proof = rss.prove(root, rss_bytes, episode, now=now)
        except ValueError:
            # Missing RSS remains pending; a published registry still needs exact RSS.
            notifier(root, settings, episode, 'RSS_PROOF_FAILED', '上架資料與節目登記不一致')
            results.append({'episode': episode, 'status': 'WAITING_RSS_PROOF'})
            continue
        published = datetime.fromisoformat(proof['proof']['pub_date_utc'])
        if settings.get('notion_append_enabled') and int(episode[2:]) >= settings['first_auto_episode'] and ((now or datetime.now(timezone.utc)) - published).total_seconds() > 12 * 3600:
            notifier(root, settings, episode, state.get('failure_incident','OVERDUE'), '上架超過十二小時仍未進 Notion')
        due.append(episode)
    if recording_window(now):
        return results + [{'status': 'RECORDING_WINDOW'}]
    for episode in due:
        admission_file = safe_path(root, f'data/postrecord-jobs/{episode}/admission.json')
        before_admission = admission_file.read_bytes() if admission_file.exists() else None
        try:
            result = run_job(root, episode, settings, rss_bytes=rss_bytes, now=now, **options)
        except Exception:
            job = safe_path(root, f'data/postrecord-jobs/{episode}')
            state_file = safe_path(job, 'state.json')
            state = json.loads(state_file.read_bytes()) if state_file.exists() else {}
            if not state:
                admission_file = safe_path(job, 'admission.json')
                state = json.loads(admission_file.read_bytes()) if admission_file.exists() else {}
                if not state or state.get('status') == 'RESOLVED' or admission_file.read_bytes() == before_admission:
                    # Unknown preflight failures are retryable, with a durable budget.
                    attempts = state.get('attempts', 0) + 1
                    state = {'episode': episode, 'attempts': attempts,
                        'status': 'BLOCKED' if attempts >= MAX_ATTEMPTS else 'RETRY_WAIT',
                        'hold_reason': 'RETRY_EXHAUSTED' if attempts >= MAX_ATTEMPTS else 'STAGE_FAILED'}
                    durable_json(admission_file, state)
            if state.get('status') == 'BLOCKED' or state.get('failure_incident'):
                notifier(root, settings, episode, state.get('failure_incident','BLOCKED'), alert_reason(state))
            results.append({'episode': episode, 'status': state.get('status', 'BLOCKED')})
            if state.get('hold_reason') in ('SOURCE_CHANGED', 'OUTPUT_CHANGED', 'INTERRUPTED', 'PAGE_RESOLUTION_FAILED'):
                continue
            # One expensive attempt per invocation; preflight holds can continue.
            return results
        results.append(result)
        if result.get('status') == 'NOTION_READBACK_VERIFIED':
            notifier(root, settings, episode, result['status'])
        elif result.get('failure_incident'):
            notifier(root, settings, episode, result['failure_incident'],alert_reason(result))
        return results
    return results + [{'status': 'NO_DUE_POSTRECORD_JOB'}]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--episode')
    parser.add_argument('--tick', action='store_true', help='one finite pass over RSS-proven published episodes')
    parser.add_argument('--verify-notion', action='store_true', help='read only; never applies a Notion mutation')
    parser.add_argument('--resume-interrupted', action='store_true')
    args = parser.parse_args(argv)
    if bool(args.episode) == bool(args.tick):
        parser.error('choose --episode ep<N> or --tick')
    if args.tick and (args.verify_notion or args.resume_interrupted):
        parser.error('Notion verification and interrupted recovery require --episode')
    if recording_window():
        print(json.dumps({'status': 'RECORDING_WINDOW'}))
        return 0
    settings = verify_runtime(PODCAST_DIR.parent)
    if settings.get('enabled') is not True:
        print(json.dumps({'status':'DISABLED'}))
        return 0
    rss_bytes = rss_module(PODCAST_DIR).load_rss(None)
    # One job per invocation bounds CPU work; subsequent ticks move to the next
    # unfinished episode. Only the transcript step is allowed to append.
    results = run_tick(PODCAST_DIR, settings, rss_bytes) if args.tick else [
        run_job(PODCAST_DIR, args.episode, settings, rss_bytes=rss_bytes,
            verify_notion=args.verify_notion, resume_interrupted=args.resume_interrupted)]
    if not args.tick:
        for result in results:
            if result.get('status') == 'NOTION_READBACK_VERIFIED':
                notify_event(PODCAST_DIR, settings, result['episode'], result['status'])
    for result in results:
        print(json.dumps({key: result.get(key) for key in ('episode', 'status', 'generation')}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as error:
        # A pin/config/RSS failure must be visible too, even before a job exists.
        try:
            node = '/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
            if socket.gethostname().split('.')[0] == 'jcv-dev':
                notify_event(PODCAST_DIR, {'node': node}, '系統', 'BLOCKED', '設定、來源檢查或上架資料讀取失敗，請檢查紀錄')
        except Exception:
            print('POSTRECORD_NOTIFICATION_FAILED', file=sys.stderr)
        # Keep URLs, model output and provider/credential exceptions out of stdout.
        print(f'POSTRECORD_BLOCKED:{type(error).__name__}:{str(error).split(":")[0] if isinstance(error, ValueError) else "see retained stage log"}', file=sys.stderr)
        sys.exit(2)
