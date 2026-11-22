#!/usr/bin/env python3
"""Root metadata controller: one exact final suite, no product edits or retries."""
import base64
import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tarfile
import time

sys.dont_write_bytecode = True
ROOT = Path.cwd().resolve()
PREFIX = Path('podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-identity-assertion')
OUT = ROOT / PREFIX
ARGV = ['python3', '-I', '-B', 'scripts/ci/podcast-desktop-preflight.test.py']
HELPER = ROOT / 'scripts/ci/podcast-desktop-preflight.py'
EXPECTED_HELPER = 'd70b741da527f6e882210bff66aa44945645be03fe0af273dd816d0fec8c7b64'
PIN_PATHS = ['scripts/ci/podcast-desktop-preflight.py', 'scripts/ci/podcast-desktop-preflight.test.py',
             '.github/workflows/podcast-desktop-preflight-native.yml', '.github/workflows/podcast-desktop-preflight.yml',
             '.github/workflows/podcast-ci.yml', '.github/workflows/friday-operator-ci.yml',
             'scripts/ci/p3-wake.py', 'scripts/ci/p3-guest.py', 'scripts/ci/jcv-p3-ci-runner.service',
             'scripts/ci/p3-runner-readback.py', 'podcast/tools/friday-ci-contract.test.mjs']

def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def write_new(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as stream:
        os.chmod(path, 0o600)
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())

def json_new(path, value):
    write_new(path, (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode())

def pins():
    return {path: {'bytes': (ROOT/path).stat().st_size, 'sha256': sha((ROOT/path).read_bytes())}
            for path in PIN_PATHS}

def main():
    assert (ROOT/'.git').exists() and sha(HELPER.read_bytes()) == EXPECTED_HELPER
    before = pins()
    # All input checks precede reservation. No test engine runs for missing input.
    OUT.mkdir(parents=True, exist_ok=True)
    intent = {'schema': 'root-single-final-capture/v1', 'argv': ARGV, 'cwd': str(ROOT),
              'started_at_utc': utc(), 'started_monotonic': time.monotonic(), 'pins': before,
              'controller_sha256': sha(Path(__file__).read_bytes()), 'final_cap': 1, 'dev_cap': 0}
    json_new(OUT/'final-intent.json', intent)
    raw_root = OUT/'raw'; raw_root.mkdir(exist_ok=True)
    final_root = raw_root/'controller-final'; final_root.mkdir(exist_ok=False)
    write_new(final_root/'executed-test.py', (ROOT/ARGV[-1]).read_bytes())
    meta = {**intent, 'python_version': sys.version, 'suite_invocations': 0, 'timed_out': False}
    env = dict(os.environ, PODCAST_CI_NATIVE_PROOF_ROOT=str(raw_root/'cases'))
    process = None
    with (final_root/'stdout.bin').open('xb') as stdout, (final_root/'stderr.bin').open('xb') as stderr:
        try:
            process = subprocess.Popen(ARGV, cwd=ROOT, env=env, stdin=subprocess.DEVNULL,
                                       stdout=stdout, stderr=stderr, start_new_session=True)
            meta.update(pid=process.pid, parent_pid=os.getpid(), suite_invocations=1)
            try:
                meta['exit'] = process.wait(timeout=900)
            except subprocess.TimeoutExpired:
                meta['timed_out'] = True
                os.killpg(process.pid, signal.SIGTERM)
                try: process.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    os.killpg(process.pid, signal.SIGKILL); process.wait(timeout=3)
                meta['exit'] = 124
                meta['cleanup_boundary'] = 'TIMEOUT_INCOMPLETE_NOT_CLEANUP_ACCEPTANCE'
        except BaseException as error:
            meta.update(exit=1, controller_error_type=type(error).__name__)
        finally:
            if process is not None and process.poll() is None:
                meta['cleanup_boundary'] = 'INTERRUPTED_INCOMPLETE_NOT_CLEANUP_ACCEPTANCE'
                try:
                    os.killpg(process.pid, signal.SIGTERM)
                    try: process.wait(timeout=3)
                    except subprocess.TimeoutExpired:
                        os.killpg(process.pid, signal.SIGKILL); process.wait(timeout=3)
                except (OSError, subprocess.TimeoutExpired) as error:
                    meta['cleanup_error_type'] = type(error).__name__
                meta['exit'] = meta.get('exit') or 1
            stdout.flush(); stderr.flush()
    meta.update(finished_at_utc=utc(), finished_monotonic=time.monotonic(), pins_after=pins())
    meta['pins_unchanged'] = before == meta['pins_after']
    if not meta['pins_unchanged']: meta['exit'] = meta.get('exit') or 1
    meta['streams'] = {name: {'bytes': (final_root/name).stat().st_size,
                             'sha256': sha((final_root/name).read_bytes())}
                       for name in ('stdout.bin', 'stderr.bin')}
    json_new(final_root/'receipt.json', meta)
    files = sorted(path for path in raw_root.rglob('*') if path.is_file())
    inventory = []
    packed = io.BytesIO()
    with tarfile.open(fileobj=packed, mode='w:gz') as archive:
        for path in files:
            assert not path.is_symlink()
            relative = path.relative_to(OUT).as_posix(); data = path.read_bytes()
            inventory.append({'path': relative, 'bytes': len(data), 'sha256': sha(data)})
            archive.add(path, arcname=relative, recursive=False)
    blob = packed.getvalue()
    with tarfile.open(fileobj=io.BytesIO(blob), mode='r:gz') as archive:
        assert len(archive.getmembers()) == len(inventory)
        for entry, expected in zip(archive.getmembers(), inventory):
            assert entry.isfile() and entry.name == expected['path']
            data = archive.extractfile(entry).read()
            assert len(data) == expected['bytes'] and sha(data) == expected['sha256']
    encoded = base64.b64encode(blob)
    encoded = b'\n'.join(encoded[i:i+76] for i in range(0, len(encoded), 76)) + b'\n'
    write_new(OUT/'archive/raw-final.tar.gz.base64', encoded)
    json_new(OUT/'archive/manifest.json', {'schema': 'root-full-final-archive/v1', 'files': inventory,
                                        'tar_gz_bytes': len(blob), 'tar_gz_sha256': sha(blob),
                                        'base64_bytes': len(encoded), 'base64_sha256': sha(encoded),
                                        'decoded_readback': True})
    json_new(OUT/'final-summary.json', meta)
    print(json.dumps({'status': 'FINAL_COMPLETE' if meta['exit'] == 0 else 'FINAL_RED_OR_INCOMPLETE',
                      'exit': meta['exit'], 'suite_invocations': meta['suite_invocations'],
                      'pins_unchanged': meta['pins_unchanged'], 'archive_bytes': len(encoded)}))
    return meta['exit']

if __name__ == '__main__':
    raise SystemExit(main())
