#!/usr/bin/env python3
"""Formal-host postrecord worker; program append is restricted to transcripts.

No model dispatcher, package installer, or registry mutation lives here.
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
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from zoneinfo import ZoneInfo


PODCAST_DIR = Path(__file__).resolve().parent.parent
REQUIRED_SOURCES = (
    'tools/run-postrecord-transcript.py', 'tools/sync-published-registry.py',
    'tools/transcribe.py', 'vendor/transcription/transcribe.py',
    'tools/kuishu-prompt.txt', 'tools/asr-fixes.json',
    'tools/build-transcript.mjs', 'tools/lib/shorts-candidates.mjs',
    'tools/lib/post-transcript-voice.mjs',
    'tools/voice-lexicon-candidates.py', 'tools/render-shorts.mjs',
    'tools/build-transcript-reading-projection.mjs',
    'tools/lib/transcript-reading-heading.mjs', 'tools/lib/shorts-audio-timeline.mjs',
    'tools/sync-transcript-to-notion.mjs', 'tools/postrecord-boundary.mjs',
    'tools/send-ops-alert.mjs', 'tools/lib/telegram-transport.mjs',
    'tools/lib/telegram-channel-config.mjs',
    'tools/lib/tls-alert-hint.mjs',
    'tools/lib/pinned-python.json',
)
EPISODE_INPUTS = ('speakers.json', 'drop-cues.json', 'keep-repeats.json',
    'recording-corrections.md', 'transcript-gap-recovery.json')
PAGE_ID = re.compile(r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
MAX_ATTEMPTS = 3
EXCLUDED_EPISODES = {'ep64', 'ep65', 'ep67', 'ep68'}
BACKFILL_EPISODES = {'ep66', 'ep69'}
TAIPEI = ZoneInfo('Asia/Taipei')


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


def verify_runtime(repo, *, hostname=None, env=None, target='notion'):
    if target not in ('notion', 'drive'):
        raise ValueError('POSTRECORD_TARGET_INVALID')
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
    if target == 'drive' and any('podcast/' + p not in pins for p in (
            'tools/run-postrecord-drive.py', 'tools/lib/transcript-drive-adapter.py',
            'tools/lib/drive-native-adapter.py', 'tools/lib/drive-session/readonly-apps-client.py')):
        raise ValueError('POSTRECORD_DRIVE_SOURCE_PINS_REQUIRED')
    settings = config.get('postrecord_drive' if target == 'drive' else 'postrecord', {})
    if settings.get('enabled') is not True or (target == 'notion' and settings.get('notion_append_enabled') is not True):
        raise ValueError('POSTRECORD_NOT_CONFIGURED')
    if target == 'notion':
        validate_selection(settings)
    for key in (('python', 'model') if target == 'drive' else ('node', 'python', 'model', 'notion_config')):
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


TERMINAL_STATUSES = ('NOTION_READBACK_VERIFIED', 'EXISTING_TRANSCRIPT_KEPT')
RESUMABLE_HOLDS = ('INTERRUPTED', 'OUTPUT_CHANGED')
SECRET_PATTERNS = (
    (re.compile(r'Bearer\s+[^\s"\',;]+', re.I), 'Bearer [遮蔽]'),
    (re.compile(r'\b(?:secret|ntn|ya29|ghp|github_pat|sk|xox[abpr])[_.-][A-Za-z0-9_.\-]{6,}'), '[遮蔽]'),
    (re.compile(r'([?&](?:token|key|access_token|signature|sig|X-Goog-Signature|X-Amz-Signature)=)[^&\s"\']+', re.I), r'\1[遮蔽]'),
    (re.compile(r'("?(?:authorization|token|api[_-]?key|password)"?\s*[:=]\s*"?)[^\s"\',}]+', re.I), r'\1[遮蔽]'),
)


def mask_secrets(text):
    value = re.sub(r'[\r\n\t]+', ' ', str(text or '')).strip()
    for pattern, replacement in SECRET_PATTERNS:
        value = pattern.sub(replacement, value)
    return value[:1500]


def raw_error(error):
    """The provider's own message (Notion/Google/HTTP) when a stage kept it; else the local error text."""
    return mask_secrets(getattr(error, 'raw', None) or str(error) or type(error).__name__)


def resolve_page(root, episode, settings, fd, directory=None):
    # Discovery receipts are local; there is no general Notion client in Python.
    if directory is None:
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


def inspect_tail(root, binding, settings, fd, directory):
    """Read-only: does the original page already end with a transcript? (none/unproofread/existing)"""
    output = directory / 'tail.json'
    run_command([settings['node'], str(root / 'tools/postrecord-boundary.mjs'), 'tail', binding['page_id'],
        binding['title_prefix'], settings['notion_config'], str(output)], root, directory / 'tail.log', fd)
    tail = json.loads(output.read_bytes())
    if tail.get('page_id') != binding['page_id'] or tail.get('state') not in ('none', 'unproofread', 'existing', 'unknown'):
        raise ValueError('POSTRECORD_TAIL_INVALID')
    return tail


def ensure_page_error_line(root, settings, episode, *, writer=None):
    """Once a job is held, write exactly one line with the original error at the page bottom.

    The receipt is created exclusively before any network call, so the note is never retried
    or doubled; a failure to write it stays in the local receipt and is reported by name.
    """
    job = safe_path(root, 'data/postrecord-jobs/' + episode)
    state_file, admission_file = safe_path(job, 'state.json'), safe_path(job, 'admission.json')
    state = json.loads(state_file.read_bytes()) if state_file.exists() else {}
    admission = json.loads(admission_file.read_bytes()) if admission_file.exists() else {}
    if 'BLOCKED' not in (state.get('status'), admission.get('status')):
        return None
    source = state if state.get('status') == 'BLOCKED' else admission
    if source.get('hold_reason') in RESUMABLE_HOLDS:
        # A hold that waits for an explicit resume keeps the page untouched: a note after the
        # retained prefix snapshot would contradict the transcript that may still follow.
        return None
    receipt = safe_path(job, 'page-error-line.json')
    try:
        fd = os.open(receipt, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    except FileExistsError:
        return json.loads(receipt.read_bytes() or b'{}')
    os.close(fd)
    message = mask_secrets(source.get('last_error_raw') or source.get('hold_reason') or 'BLOCKED')
    binding = (state.get('inputs') or {}).get('page') or state.get('page') or admission.get('page')
    record = {'episode': episode, 'hold_reason': source.get('hold_reason'), 'error': message, 'at': stamp()}
    if not binding:
        record.update(status='NO_PAGE')
        durable_json(receipt, record)
        print('POSTRECORD_ERROR_LINE_NO_PAGE:' + episode, file=sys.stderr)
        return record
    record.update(status='unknown', page_id=binding['page_id'])
    durable_json(receipt, record)
    try:
        if writer:
            result = writer(binding, message)
        else:
            directory = safe_path(job, 'error-line-' + uuid.uuid4().hex)
            directory.mkdir(mode=0o700)
            (directory / 'error.txt').write_text(message)
            output = directory / 'result.json'
            env = {k: os.environ[k] for k in ('HOME', 'PATH', 'LANG') if k in os.environ}
            subprocess.run([settings['node'], str(root / 'tools/postrecord-boundary.mjs'), 'error-line',
                binding['page_id'], binding['title_prefix'], settings['notion_config'],
                str(directory / 'error.txt'), str(output)], env=env, capture_output=True, text=True, timeout=120)
            result = json.loads(output.read_bytes()) if output.exists() else {'ok': False, 'error': 'POSTRECORD_ERROR_LINE_NO_RESULT'}
    except Exception as error:
        result = {'ok': False, 'error': mask_secrets(f'{type(error).__name__}: {error}')}
    record.update(status='WRITTEN' if result.get('ok') else 'FAILED', result=result, ended_at=stamp())
    durable_json(receipt, record)
    if not result.get('ok'):
        print('POSTRECORD_ERROR_LINE_FAILED:' + episode, file=sys.stderr)
    return record


def notify_event(root, settings, episode, status, reason='', *, sender=None, now=None):
    # Episode receipts are permanent; system incidents get one receipt per Taipei day.
    directory = safe_path(root, 'data/postrecord-notifications')
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    identity = [episode, status]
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
        text = (f'{episode.upper()} 逐字稿已進 Notion' if status == 'NOTION_READBACK_VERIFIED'
            else f'{episode.upper()} 頁尾已有逐字稿，保留不寫' if status == 'EXISTING_TRANSCRIPT_KEPT'
            else f'{episode.upper()} 逐字稿卡住：{reason}')
        # Persist intent before network; an interrupted send is unknown, never blindly doubled.
        durable_json(file, {'episode': episode, 'status': status, 'action': 'unknown', 'at': stamp()})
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
        record = {'episode': episode, 'status': status, 'at': stamp(), 'action': result.get('action', 'send_failed')}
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
        count = 0
        while chunk := response.read(1024 * 1024):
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
            env['PODCAST_PYTHON_BIN'] = str(python)
        result = subprocess.run(argv, cwd=directory, env=env, stdin=subprocess.DEVNULL,
            stdout=stream, stderr=stream, timeout=timeout, pass_fds=(lock_fd,))
    if result.returncode:
        # Retain the full log locally; expose only a known machine error category.
        text = log.read_text(errors='replace')
        errors = re.findall(r'(?:ERROR: |^)(APPEND_[A-Z_]+|POSTRECORD_[A-Z_0-9]+)', text, re.M)
        # The provider's own words (e.g. a Notion/Google HTTP message) ride along for the one-line page note.
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        explicit = [line[len('ERROR: '):] for line in lines if line.startswith('ERROR: ')]
        failure = ValueError(errors[-1]) if errors else RuntimeError('COMMAND_FAILED:' + Path(argv[0]).name)
        failure.raw = mask_secrets(explicit[-1] if explicit else (lines[-1] if lines else ''))
        raise failure


def recognize_audio(root, audio, directory, settings, fd, *, transcribe=None):
    """Shared local ASR stage; neither output lane needs another recognizer."""
    output = directory / (audio.stem + '.srt')
    if transcribe is None:
        run_command([settings['python'], str(root / 'tools/transcribe.py'), str(audio),
            settings['model'], '--out-dir', str(directory)], root,
            directory / 'asr.log', fd, timeout=7200, offline=True)
    else:
        transcribe(audio, output, lock_fd=fd)
    if not output.is_file() or not re.search(r'\d{2}:\d{2}:\d{2},\d{3} --> ', output.read_text()):
        raise ValueError('ASR_EMPTY_OR_INVALID')
    return [output]


def run_job(root, episode, settings, *, rss_bytes=None, transcribe=None,
            verify_notion=False, resume_interrupted=False, _test_allow_loopback_http=False):
    if _test_allow_loopback_http and transcribe is None:
        raise ValueError('HTTP_FIXTURE_REQUIRES_TEST_ASR')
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
        if prior and prior.get('status') in TERMINAL_STATUSES:
            return prior
        if prior and prior.get('status') == 'BLOCKED' and not resume_interrupted:
            raise ValueError('POSTRECORD_HELD')
        admission_file = safe_path(job, 'admission.json')
        admission = json.loads(admission_file.read_bytes()) if admission_file.exists() else {}
        failures = admission.get('attempts', 0)
        if failures >= MAX_ATTEMPTS and admission.get('status') != 'BLOCKED':
            admission.update(status='BLOCKED', hold_reason='RETRY_EXHAUSTED', held_at=stamp())
            durable_json(admission_file, admission)
        if admission.get('status') == 'BLOCKED':
            raise ValueError('POSTRECORD_HELD')
        # Reserve an attempt before network IO: an interrupted resolver consumes it.
        durable_json(admission_file, {'episode': episode, 'status': 'running',
            'attempts': failures + 1, 'started_at': stamp()})
        try:
            binding = resolve_page(root, episode, settings, fd)
        except Exception as error:
            reason = str(error) if isinstance(error, ValueError) else ''
            deterministic = bool(re.fullmatch(
                r'POSTRECORD_(?:PAGE_MATCHES_\d+|PAGE_PARENT_MISMATCH|PAGE_ID_INVALID|DATABASE_[A-Z_]+|TITLE_[A-Z_]+)|EXACT_NOTION_PAGE_BINDING_REQUIRED', reason))
            blocked = {'episode': episode, 'attempts': failures + 1,
                'status': 'BLOCKED' if deterministic or failures + 1 >= MAX_ATTEMPTS else 'RETRY_WAIT',
                'hold_reason': 'PAGE_RESOLUTION_FAILED' if deterministic else ('RETRY_EXHAUSTED' if failures + 1 >= MAX_ATTEMPTS else 'STAGE_FAILED'),
                'last_error_raw': raw_error(error), 'held_at': stamp()}
            durable_json(admission_file, blocked)
            if prior:
                prior.update(status=blocked['status'], hold_reason=blocked['hold_reason'])
                durable_json(state_file, prior)
            raise
        durable_json(admission_file, {'episode': episode, 'status': 'RESOLVED',
            'attempts': failures, 'resolved_at': stamp()})
        # Cheap read-only check before download/ASR: a page that already ends with a transcript
        # without the 未校對 label (e.g. the EP70 proofread version) is kept, never rewritten.
        tail_dir = safe_path(job, 'tail-' + uuid.uuid4().hex)
        tail_dir.mkdir(mode=0o700)
        try:
            tail = inspect_tail(root, binding, settings, fd, tail_dir)
            if tail['state'] == 'unknown':
                raise ValueError('POSTRECORD_TAIL_UNKNOWN_TRANSCRIPT_HEADING')
        except Exception as error:
            # Same budget as the resolver: the attempt counts, never resets; the page is known,
            # so a held job can still get its one-line note with the provider's own words.
            reason = str(error) if isinstance(error, ValueError) else ''
            deterministic = reason == 'POSTRECORD_TAIL_UNKNOWN_TRANSCRIPT_HEADING'
            exhausted = failures + 1 >= MAX_ATTEMPTS
            blocked = {'episode': episode, 'attempts': failures + 1, 'page': binding,
                'status': 'BLOCKED' if deterministic or exhausted else 'RETRY_WAIT',
                'hold_reason': 'TAIL_UNKNOWN_TRANSCRIPT' if deterministic else ('RETRY_EXHAUSTED' if exhausted else 'STAGE_FAILED'),
                'last_error_raw': raw_error(error), 'held_at': stamp()}
            durable_json(admission_file, blocked)
            if prior:
                prior.update(status=blocked['status'], hold_reason=blocked['hold_reason'],
                    last_error_raw=blocked['last_error_raw'])
                durable_json(state_file, prior)
            raise
        # An unproofread transcript with no local job here was placed by another run of this
        # program (e.g. the JP-58 sidecar backfill): it is done; never re-run ASR to compare.
        # With a local job, the normal stages resume/verify (a partial append is never hidden).
        if tail['state'] == 'existing' or (tail['state'] == 'unproofread' and not (prior or {}).get('stages')):
            kept = dict(prior or {'schema': 'podcast-postrecord/v1', 'episode': episode, 'started_at': stamp()})
            kept.update(status='EXISTING_TRANSCRIPT_KEPT', page=binding, tail=tail, kept_reason=tail['state'],
                tail_receipt=str(tail_dir / 'tail.json'), kept_at=stamp())
            durable_json(state_file, kept)
            return kept
        contract = {'episode': episode, 'page': binding, 'rss_proof': evidence['proof'],
            'sources': sources, 'episode_inputs': inputs,
            'settings_sha256': sha(encoded(settings))}
        generation = sha(encoded(contract))
        state = prior or {
            'schema': 'podcast-postrecord/v1', 'episode': episode, 'generation': generation,
            'inputs': contract, 'stages': {}, 'started_at': stamp()}

        def hold(reason):
            state.update(status='BLOCKED', hold_reason=reason, held_at=stamp())
            if reason != 'RETRY_EXHAUSTED':
                state['last_error_raw'] = reason
            durable_json(state_file, state)

        if state['generation'] != generation or state['inputs'] != contract:
            hold('SOURCE_CHANGED')
            raise ValueError('SOURCE_CHANGED: retain prior generation and cumulative attempts')
        work = safe_path(job, generation)
        work.mkdir(exist_ok=True, mode=0o700)

        def check_inputs():
            current = {name: identify(safe_path(ep_root, name)) for name in EPISODE_INPUTS if (ep_root / name).exists()}
            if current != inputs or any(identify(root / name) != expected for name, expected in sources.items()):
                hold('SOURCE_CHANGED')
                raise ValueError('SOURCE_CHANGED: input changed during the retained generation')

        check_inputs()
        for record in state['stages'].values():
            if record['status'] == 'done':
                for name, expected in record['outputs'].items():
                    file = safe_path(work, name)
                    if not file.is_file() or identify(file) != expected:
                        hold('OUTPUT_CHANGED')
                        raise ValueError('OUTPUT_CHANGED:' + name)
        if any(r['status'] == 'running' for r in state['stages'].values()) and not resume_interrupted:
            hold('INTERRUPTED')
            raise ValueError('INTERRUPTED: confirm retained attempt before explicit resume')

        def stage(name, action):
            previous = state['stages'].get(name, {})
            if previous.get('status') == 'done':
                return work / previous['directory']
            attempt = previous.get('attempts', 0) + 1
            if attempt > MAX_ATTEMPTS:
                hold('RETRY_EXHAUSTED')
                raise ValueError('RETRY_EXHAUSTED:' + name)
            directory = safe_path(work, f'{name}-{attempt}')
            record = {'status': 'running', 'attempts': attempt, 'directory': directory.name, 'started_at': stamp()}
            state['stages'][name] = record
            state['status'] = 'running'
            durable_json(state_file, state)
            try:
                directory.mkdir(mode=0o700)
                check_inputs()
                outputs = action(directory)
                check_inputs()
                record.update(status='done', ended_at=stamp(),
                    outputs={str(f.relative_to(work)): identify(f) for f in outputs})
            except Exception as error:
                record.update(status='failed', ended_at=stamp(), error=type(error).__name__,
                    error_raw=raw_error(error))
                state['last_error_raw'] = record['error_raw']
                reason = str(error).split(':')[0]
                state['hold_reason'] = reason if re.fullmatch(r'(?:APPEND_[A-Z_]+|SOURCE_CHANGED)', reason) else ('RETRY_EXHAUSTED' if attempt >= MAX_ATTEMPTS else 'STAGE_FAILED')
                state['status'] = 'BLOCKED' if attempt >= MAX_ATTEMPTS or reason.startswith(('SOURCE_CHANGED', 'APPEND_')) else 'RETRY_WAIT'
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

        audio_dir = stage('download', acquire)
        audio = audio_dir / 'audio.mp3'

        def recognize(directory):
            return recognize_audio(root, audio, directory, settings, fd, transcribe=transcribe)

        asr_dir = stage('asr', recognize)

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
                '--model', settings['model']], root, directory / 'build.log', fd, python=settings['python'])
            run_command([settings['node'], str((root / 'tools/build-transcript-reading-projection.mjs').resolve()),
                episode, '--root', str(workspace)], root, directory / 'projection.log', fd)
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

        build_dir = stage('build', build)
        target = build_dir / 'podcast' / episode
        transcript = target / f'{episode}-逐字稿.notion.md'
        if settings.get('notion_append_enabled') is not True:
            hold('POSTRECORD_APPEND_DISABLED')
            raise ValueError('POSTRECORD_APPEND_DISABLED')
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
            # Reuse the same create-only prefix snapshot across all three attempts.
            # A partial append or an edited prefix fails the existing consumer.
            check_dir = directory / 'check'
            check_dir.mkdir(mode=0o700)
            run_command(verify_argv + ['--out-dir', str(check_dir)], root, directory / 'check.log', fd)
            checked = json.loads((check_dir / 'notion-append-only-check-summary.json').read_bytes())
            if checked.get('page_id') != binding['page_id'] or checked.get('canonical_sha256') != handoff['sha256'] or checked.get('live_state') not in ('append', 'synced', 'existing'):
                raise ValueError('NOTION_CHECK_MISMATCH')
            prefix_sha = identify(snapshot)['sha256']
            if checked.get('prefix_snapshot_sha256') != prefix_sha:
                raise ValueError('NOTION_PREFIX_SNAPSHOT_MISMATCH')
            if checked['live_state'] == 'existing':
                # Someone placed a non-unproofread transcript after the pre-check: keep it, write nothing.
                state['kept_existing'] = True
                durable_json(directory / 'kept-existing.json', {'at': stamp(), 'page_id': binding['page_id'],
                    'check_summary': str(check_dir / 'notion-append-only-check-summary.json')})
                return [directory / 'kept-existing.json', snapshot]
            if verify_notion:
                if checked['live_state'] != 'synced':
                    raise ValueError('NOTION_NOT_SYNCED')
            elif checked['live_state'] == 'append':
                apply_dir = directory / 'apply'
                apply_dir.mkdir(mode=0o700)
                try:
                    run_command(verify_argv + ['--out-dir', str(apply_dir), '--apply',
                        '--expect-prefix-snapshot-sha256', prefix_sha], root, directory / 'apply.log', fd)
                except ValueError as error:
                    if str(error) != 'APPEND_EXISTING_TRANSCRIPT_KEPT':
                        raise
                    # A proofread transcript appeared between check and apply: keep it, write nothing.
                    state['kept_existing'] = True
                    durable_json(directory / 'kept-existing.json', {'at': stamp(), 'page_id': binding['page_id'],
                        'apply_log': str(directory / 'apply.log')})
                    return [directory / 'kept-existing.json', snapshot]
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

        stage('notion', notion)
        state.update(status='EXISTING_TRANSCRIPT_KEPT' if state.get('kept_existing') else 'NOTION_READBACK_VERIFIED')
        durable_json(work / 'transcript-handoff.json', handoff)
        durable_json(state_file, state)
        return state
    finally:
        os.close(fd)


def run_tick(root, settings, rss_bytes, *, now=None, notifier=notify_event, error_line=ensure_page_error_line, **options):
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
        if state.get('status') == 'EXISTING_TRANSCRIPT_KEPT':
            continue
        if state.get('status') == 'BLOCKED' or admission.get('status') == 'BLOCKED':
            error_line(root, settings, episode)
            notifier(root, settings, episode, 'BLOCKED', alert_reason(state or admission))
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
        if int(episode[2:]) >= settings['first_auto_episode'] and ((now or datetime.now(timezone.utc)) - published).total_seconds() > 12 * 3600:
            notifier(root, settings, episode, 'OVERDUE', '上架超過十二小時仍未進 Notion')
        due.append(episode)
    if recording_window(now):
        return results + [{'status': 'RECORDING_WINDOW'}]
    for episode in due:
        admission_file = safe_path(root, f'data/postrecord-jobs/{episode}/admission.json')
        before_admission = admission_file.read_bytes() if admission_file.exists() else None
        try:
            result = run_job(root, episode, settings, rss_bytes=rss_bytes, **options)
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
            if state.get('status') == 'BLOCKED':
                error_line(root, settings, episode)
                notifier(root, settings, episode, 'BLOCKED', alert_reason(state))
            results.append({'episode': episode, 'status': state.get('status', 'BLOCKED')})
            if state.get('hold_reason') in ('SOURCE_CHANGED', 'OUTPUT_CHANGED', 'INTERRUPTED', 'PAGE_RESOLUTION_FAILED'):
                continue
            # One expensive attempt per invocation; preflight holds can continue.
            return results
        results.append(result)
        if result.get('status') in TERMINAL_STATUSES:
            notifier(root, settings, episode, result['status'])
        return results
    return results + [{'status': 'NO_DUE_POSTRECORD_JOB'}]


def dry_run(root, episode, settings, rss_bytes):
    """Read-only plan for one episode: RSS proof, exact page, page tail. No job state or Notion write."""
    if episode not in selected_episodes(root, settings):
        raise ValueError('EPISODE_NOT_SELECTED')
    rss = rss_module(root)
    evidence = rss.prove(root, rss_bytes, episode)
    job = safe_path(root, 'data/postrecord-jobs/' + episode)
    state_file = safe_path(job, 'state.json')
    admission_file = safe_path(job, 'admission.json')
    state = json.loads(state_file.read_bytes()) if state_file.exists() else {}
    admission = json.loads(admission_file.read_bytes()) if admission_file.exists() else {}
    with tempfile.TemporaryDirectory(prefix='postrecord-dry-run-') as temp:
        directory = Path(temp)
        fd = os.open(directory / 'dry-run.lock', os.O_RDWR | os.O_CREAT, 0o600)
        try:
            binding = resolve_page(root, episode, settings, fd, directory=directory)
            tail = inspect_tail(root, binding, settings, fd, directory)
        finally:
            os.close(fd)
    held = 'BLOCKED' in (state.get('status'), admission.get('status')) or admission.get('attempts', 0) >= MAX_ATTEMPTS
    plan = ('already-done' if state.get('status') in TERMINAL_STATUSES else 'held' if held
        else 'block-unknown-heading' if tail['state'] == 'unknown'
        else 'keep-existing' if tail['state'] == 'existing'
        else ('resume-or-verify' if state.get('stages') else 'keep-existing') if tail['state'] == 'unproofread'
        else 'download-asr-append')
    return {'episode': episode, 'mode': 'dry-run', 'plan': plan, 'page_id': binding['page_id'],
        'page_title': binding.get('page_title'), 'tail_state': tail['state'],
        'transcript_headings': tail['transcript_headings'], 'error_lines': tail['error_lines'],
        'rss_pub_date_utc': evidence['proof'].get('pub_date_utc'),
        'job_status': state.get('status') or admission.get('status'), 'attempts': admission.get('attempts', 0),
        'notion_writes': 0}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--episode')
    parser.add_argument('--tick', action='store_true', help='one finite pass over RSS-proven published episodes')
    parser.add_argument('--verify-notion', action='store_true', help='read only; never applies a Notion mutation')
    parser.add_argument('--resume-interrupted', action='store_true')
    parser.add_argument('--dry-run', action='store_true', help='read only plan for one --episode; no job state, no Notion write')
    args = parser.parse_args(argv)
    if bool(args.episode) == bool(args.tick):
        parser.error('choose --episode ep<N> or --tick')
    if args.tick and (args.verify_notion or args.resume_interrupted or args.dry_run):
        parser.error('Notion verification, dry-run and interrupted recovery require --episode')
    if args.dry_run and (args.verify_notion or args.resume_interrupted):
        parser.error('--dry-run cannot be combined')
    if recording_window():
        print(json.dumps({'status': 'RECORDING_WINDOW'}))
        return 0
    settings = verify_runtime(PODCAST_DIR.parent)
    rss_bytes = rss_module(PODCAST_DIR).load_rss(None)
    if args.dry_run:
        print(json.dumps(dry_run(PODCAST_DIR, args.episode, settings, rss_bytes), ensure_ascii=False))
        return 0
    # One job per invocation bounds CPU work; subsequent ticks move to the next
    # unfinished episode. Only the transcript step is allowed to append.
    if args.tick:
        results = run_tick(PODCAST_DIR, settings, rss_bytes)
    else:
        try:
            results = [run_job(PODCAST_DIR, args.episode, settings, rss_bytes=rss_bytes,
                verify_notion=args.verify_notion, resume_interrupted=args.resume_interrupted)]
        except Exception:
            # A held manual backfill gets the same single page note as a timer tick.
            if re.fullmatch(r'ep[1-9]\d*', args.episode or ''):
                ensure_page_error_line(PODCAST_DIR, settings, args.episode)
            raise
    if not args.tick:
        for result in results:
            if result.get('status') in TERMINAL_STATUSES:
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
            node = '/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node'
            if socket.gethostname().split('.')[0] == 'Mac-mini':
                notify_event(PODCAST_DIR, {'node': node}, '系統', 'BLOCKED', '設定、來源檢查或上架資料讀取失敗，請檢查紀錄')
        except Exception:
            print('POSTRECORD_NOTIFICATION_FAILED', file=sys.stderr)
        # Keep URLs, model output and provider/credential exceptions out of stdout.
        print(f'POSTRECORD_BLOCKED:{type(error).__name__}:{str(error).split(":")[0] if isinstance(error, ValueError) else "see retained stage log"}', file=sys.stderr)
        sys.exit(2)
