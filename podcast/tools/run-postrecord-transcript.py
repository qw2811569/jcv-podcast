#!/usr/bin/env python3
"""Formal-host postrecord worker. Notion remains the app's single-writer task.

No model dispatcher, package installer, registry mutation or Notion write lives here.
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
    'tools/sync-transcript-to-notion.mjs',
)
EPISODE_INPUTS = ('speakers.json', 'drop-cues.json', 'keep-repeats.json',
    'recording-corrections.md', 'transcript-gap-recovery.json')
PAGE_ID = re.compile(r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
MAX_ATTEMPTS = 3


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
    if settings.get('enabled') is not True or not settings.get('episodes'):
        raise ValueError('POSTRECORD_NOT_CONFIGURED')
    for key in ('node', 'python', 'model', 'notion_config'):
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
        result = subprocess.run(argv, cwd=directory, env=env, stdin=subprocess.DEVNULL,
            stdout=stream, stderr=stream, timeout=timeout, pass_fds=(lock_fd,))
    if result.returncode:
        raise RuntimeError('COMMAND_FAILED:' + Path(argv[0]).name)


def run_job(root, episode, settings, *, rss_bytes=None, transcribe=None,
            verify_notion=False, resume_interrupted=False, _test_allow_loopback_http=False):
    if _test_allow_loopback_http and transcribe is None:
        raise ValueError('HTTP_FIXTURE_REQUIRES_TEST_ASR')
    root = Path(root).resolve()
    if not re.fullmatch(r'ep[1-9]\d*', episode):
        raise ValueError('EPISODE_INVALID')
    binding = settings.get('episodes', {}).get(episode, {})
    if not PAGE_ID.fullmatch(binding.get('page_id', '')) or binding.get('title_prefix') != f'EP.{episode[2:]}｜':
        raise ValueError('EXACT_NOTION_PAGE_BINDING_REQUIRED')
    limit = settings.get('max_audio_bytes', 256 * 1024 * 1024)
    if type(limit) is not int or not 0 < limit <= 512 * 1024 * 1024:
        raise ValueError('AUDIO_LIMIT_INVALID')
    ep_root = safe_path(root, episode)
    rss = rss_module(root)
    rss_bytes = rss.load_rss(None) if rss_bytes is None else rss_bytes
    evidence = rss.prove(root, rss_bytes, episode)
    items = rss.rss_items(rss_bytes)
    item = next(i for i in items if (i.findtext('title') or '').strip().startswith(binding['title_prefix']))
    url = item.find('enclosure').get('url').strip()
    parsed = urllib.parse.urlsplit(url)
    if parsed.username or parsed.password:
        raise ValueError('AUDIO_URL_INVALID')
    inputs = {name: identify(safe_path(ep_root, name)) for name in EPISODE_INPUTS if (ep_root / name).exists()}
    sources = {name: identify(root / name) for name in REQUIRED_SOURCES}
    contract = {'episode': episode, 'page': binding, 'rss_proof': evidence['proof'],
        'sources': sources, 'episode_inputs': inputs,
        'settings_sha256': sha(encoded({k: v for k, v in settings.items() if k != 'episodes'}))}
    generation = sha(encoded(contract))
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
        state = json.loads(state_file.read_bytes()) if state_file.exists() else {
            'schema': 'podcast-postrecord/v1', 'episode': episode, 'generation': generation,
            'inputs': contract, 'stages': {}, 'started_at': stamp()}

        def hold(reason):
            state.update(status='BLOCKED', hold_reason=reason, held_at=stamp())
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
                record.update(status='failed', ended_at=stamp(), error=type(error).__name__)
                state['status'] = 'BLOCKED' if attempt >= MAX_ATTEMPTS or str(error).startswith('SOURCE_CHANGED') else 'RETRY_WAIT'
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
            return list(target.iterdir())

        build_dir = stage('build', build)
        target = build_dir / 'podcast' / episode
        transcript = target / f'{episode}-逐字稿.notion.md'
        config = settings.get('notion_config')
        verify_argv = [settings['node'], str((root / 'tools/sync-transcript-to-notion.mjs').resolve()),
            '--append-only', '--page-id', binding['page_id'], '--expect-title-prefix', binding['title_prefix'],
            '--transcript', str(transcript), '--source-transcript', str(target / f'{episode}-逐字稿.md'),
            '--out-dir', str(work / 'notion')]
        if config:
            verify_argv += ['--config', config]
        handoff = {'episode': episode, 'generation': generation, **binding,
            'transcript': str(transcript), **identify(transcript), 'review_status': 'asr_draft',
            'writer': 'claude-app', 'verify_argv': verify_argv,
            'source_audio': {'path': str(audio), **identify(audio)}}
        state.update(status='WAITING_APP_NOTION', handoff=handoff)
        durable_json(state_file, state)
        if verify_notion:
            if not config:
                raise ValueError('NOTION_CONFIG_REQUIRED')
            notion_dir = safe_path(work, 'notion-verify-' + uuid.uuid4().hex)
            notion_dir.mkdir(mode=0o700)
            fresh_argv = list(verify_argv)
            fresh_argv[fresh_argv.index('--out-dir') + 1] = str(notion_dir)
            app_snapshot = work / 'notion/notion-append-prefix.json'
            if app_snapshot.exists():
                fresh_argv += ['--prefix-snapshot', str(app_snapshot)]
            run_command(fresh_argv, root, notion_dir / 'verify.log', fd)
            summary = json.loads((notion_dir / 'notion-append-only-check-summary.json').read_bytes())
            if summary['live_state'] == 'synced' and summary['page_id'] == binding['page_id'] and summary['canonical_sha256'] == handoff['sha256']:
                state.update(status='NOTION_READBACK_VERIFIED', readback={
                    'at': stamp(), 'page_id': binding['page_id'], 'sha256': handoff['sha256'],
                    'prefix_sha256': summary['prefix_sha256'], 'summary': identify(notion_dir / 'notion-append-only-check-summary.json')})
        durable_json(work / 'app-handoff.json', handoff)
        durable_json(state_file, state)
        return state
    finally:
        os.close(fd)


def run_tick(root, settings, rss_bytes, **options):
    results = []
    for episode in sorted(settings['episodes'], key=lambda e: int(e[2:])):
        state_file = safe_path(root, f'data/postrecord-jobs/{episode}/state.json')
        state = json.loads(state_file.read_bytes()) if state_file.exists() else {}
        if state.get('status') in ('WAITING_APP_NOTION', 'NOTION_READBACK_VERIFIED', 'BLOCKED'):
            continue
        try:
            rss_module(root).prove(root, rss_bytes, episode)
        except ValueError:
            results.append({'episode': episode, 'status': 'WAITING_RSS_PROOF'})
            continue
        try:
            result = run_job(root, episode, settings, rss_bytes=rss_bytes, **options)
        except ValueError as error:
            reason = str(error).split(':')[0]
            if reason not in ('SOURCE_CHANGED', 'OUTPUT_CHANGED', 'INTERRUPTED', 'RETRY_EXHAUSTED'):
                raise
            results.append({'episode': episode, 'status': 'POSTRECORD_HELD', 'reason': reason})
            continue
        return results + [result]
    return results + [{'status': 'NO_DUE_POSTRECORD_JOB'}]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--episode')
    parser.add_argument('--tick', action='store_true', help='one finite pass over configured episodes')
    parser.add_argument('--verify-notion', action='store_true', help='read only; never applies a Notion mutation')
    parser.add_argument('--resume-interrupted', action='store_true')
    args = parser.parse_args(argv)
    if bool(args.episode) == bool(args.tick):
        parser.error('choose --episode ep<N> or --tick')
    if args.tick and (args.verify_notion or args.resume_interrupted):
        parser.error('Notion verification and interrupted recovery require --episode')
    settings = verify_runtime(PODCAST_DIR.parent)
    rss_bytes = rss_module(PODCAST_DIR).load_rss(None)
    # One job per invocation bounds CPU work; subsequent ticks move to the next
    # unfinished episode. A completed local generation still waits for the app.
    results = run_tick(PODCAST_DIR, settings, rss_bytes) if args.tick else [
        run_job(PODCAST_DIR, args.episode, settings, rss_bytes=rss_bytes,
            verify_notion=args.verify_notion, resume_interrupted=args.resume_interrupted)]
    for result in results:
        print(json.dumps({key: result.get(key) for key in ('episode', 'status', 'generation')}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as error:
        # Keep URLs, model output and provider/credential exceptions out of stdout.
        print(f'POSTRECORD_BLOCKED:{type(error).__name__}:{str(error).split(":")[0] if isinstance(error, ValueError) else "see retained stage log"}', file=sys.stderr)
        sys.exit(2)
