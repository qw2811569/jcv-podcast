#!/usr/bin/env python3
"""One released native submission; metadata/readbacks only, never apply a diff."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import datetime
import hashlib
import json
import os
import re
import socket
import stat
import subprocess
import time
import urllib.parse

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
MAIN = Path('/home/chenkuichen/app/jcv-podcast')
K2 = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
REVIEW = ROOT / 'podcast/review/system-completion-2026-10-24'
OWNER = REVIEW / 'C02-S2-VS-original-R1-dispatch/V'
OUT = OWNER / 'controller'
OLD = REVIEW / 'C02-S2-VS-candidate-dispatch/controller'
CLI = '/home/chenkuichen/.local/bin/codex'
GIT_ENV = {**os.environ, 'GIT_OPTIONAL_LOCKS': '0'}


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def save(name, data):
    raw = (json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode()
    with (OUT / name).open('xb') as stream:
        stream.write(raw)
    return {'path': str((OUT / name).relative_to(ROOT)), 'bytes': len(raw), 'sha256': sha(raw)}


def git(cwd, *args):
    return subprocess.check_output(['git', '-C', str(cwd), *args], env=GIT_ENV)


def run(name, argv, cwd=ROOT, timeout=50):
    started = now()
    tick = time.monotonic_ns()
    result = subprocess.run(argv, cwd=cwd, env=GIT_ENV, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=timeout)
    for suffix, raw in [('stdout', result.stdout), ('stderr', result.stderr)]:
        with (OUT / (name + '.' + suffix)).open('xb') as stream:
            stream.write(raw)
    save(name + '.json', {'started_at': started, 'finished_at': now(),
                         'elapsed_ns': str(time.monotonic_ns() - tick),
                         'argv': argv, 'cwd': str(cwd), 'exit': result.returncode,
                         'stdout_path': name + '.stdout', 'stdout_bytes': len(result.stdout),
                         'stdout_sha256': sha(result.stdout), 'stderr_path': name + '.stderr',
                         'stderr_bytes': len(result.stderr), 'stderr_sha256': sha(result.stderr)})
    assert result.returncode == 0, (name, result.returncode)
    return result.stdout


def identity():
    index = Path(git(K2, 'rev-parse', '--git-path', 'index').decode().strip())
    if not index.is_absolute():
        index = K2 / index
    return {'physical_cwd': str(ROOT.resolve()), 'host': socket.getfqdn(),
            'Root_HEAD': git(ROOT, 'rev-parse', 'HEAD').decode().strip(),
            'main_HEAD': git(MAIN, 'rev-parse', 'HEAD').decode().strip(),
            'K2_HEAD': git(K2, 'rev-parse', 'HEAD').decode().strip(),
            'Root_repo': git(ROOT, 'rev-parse', '--show-toplevel').decode().strip(),
            'K2_index_path': str(index), 'K2_index_sha256': sha(index.read_bytes()),
            'K2_index_entries_sha256': sha(git(K2, 'ls-files', '--stage', '-z'))}


def main():
    assert Path.cwd().resolve() == ROOT
    assert not (OUT / 'no-resubmit-marker.json').exists()
    release_raw = (OWNER / 'root-submit-release.json').read_bytes()
    assert len(release_raw) == 2367
    assert sha(release_raw) == '3f4a9724779bab7d0ac5ae7b3ea7ebf9d2b0c693a663c53c5a9f54a5030ce1e4'
    release = json.loads(release_raw)
    assert release['decision'] == 'SUBMIT_RELEASE' and release['approved']
    assert release['Cloud_attempts'] == 1 and not release['automatic_retry']
    prompt_raw = (OWNER / 'author-prompt.md').read_bytes()
    task_raw = (OWNER / 'author-task.md').read_bytes()
    assert len(prompt_raw) == release['actual_prompt_bytes'] == 91295
    assert sha(prompt_raw) == release['actual_prompt_sha256']
    assert sha(task_raw) == release['actual_task_sha256']
    assert prompt_raw.count(task_raw) == 1
    assert b'<!-- BEGIN FULL V R1 AUTHOR TASK -->\n' + task_raw in prompt_raw
    assert prompt_raw.endswith(b'\n<!-- END FULL V R1 AUTHOR TASK -->\n')
    seed, tree, branch = release['seed'], release['tree'], release['branch']
    assert git(K2, 'rev-parse', seed + '^{tree}').decode().strip() == tree
    before = identity()
    assert before['Root_HEAD'] == '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
    assert before['main_HEAD'] == '61be6aef29358dc57aba4f2d418f32c22cb59350'
    assert before['K2_HEAD'] == '8f2a63807e4db6923177219adc2076829678c5a0'
    assert before['Root_repo'] == str(ROOT)

    origin = git(ROOT, 'remote', 'get-url', 'origin').decode().strip()
    if origin.startswith('git@github.com:'):
        repository = origin.split(':', 1)[1].removesuffix('.git')
        safe_origin = origin
    else:
        parsed = urllib.parse.urlsplit(origin)
        assert parsed.hostname == 'github.com'
        repository = parsed.path.strip('/').removesuffix('.git')
        safe_origin = urllib.parse.urlunsplit((parsed.scheme, parsed.hostname, parsed.path, '', ''))
    assert repository == 'qw2811569/jcv-podcast'
    save('repo-identity.json', {**before, 'repository': repository, 'origin': safe_origin})

    reads = {
        'codex-version': [CLI, '--version'],
        'cloud-list-preflight': [CLI, 'cloud', 'list', '--env', release['environment_id'], '--limit', '20', '--json'],
        'shared-context-preflight': ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check'],
        'remote-preflight': ['git', 'ls-remote', 'origin', 'refs/heads/' + branch],
        'index-vs-seed-preflight': ['git', '-C', str(K2), 'diff-index', '--cached', '--quiet', seed, '--'],
    }
    with ThreadPoolExecutor(max_workers=5) as pool:
        jobs = {name: pool.submit(run, name, argv) for name, argv in reads.items()}
        outputs = {name: job.result() for name, job in jobs.items()}
    assert outputs['codex-version'].decode().strip() == 'codex-cli 0.161.0'
    context = json.loads(outputs['shared-context-preflight'])
    assert context['status'] == 'PASS' and context['revision'] == 89
    assert context['stateSha256'] == release['shared_context']['stateSha256']
    assert outputs['remote-preflight'].decode().split() == [seed, 'refs/heads/' + branch]
    cloud_list = json.loads(outputs['cloud-list-preflight'])

    # 539 original required paths, updated with the four delivered native owners.
    old_required = json.loads((OLD / 'prompt-referenced-seed-files.json').read_text())['required_seed_files']
    native87 = json.loads((OLD / 'candidate-recovery-ledger.json').read_text())['combined_native_files']
    expected = {row['path']: row for row in old_required}
    expected.update({row['path']: row for row in native87})
    assert len(old_required) == 539 and len(native87) == 87 and len(expected) == release['source_input_count'] == 610
    paths = sorted(expected)
    queries = ''.join(seed + ':' + path + '\n' for path in paths).encode()
    batch = subprocess.run(['git', '-C', str(K2), 'cat-file', '--batch'], env=GIT_ENV,
                           input=queries, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    assert batch.returncode == 0 and not batch.stderr
    cursor = 0
    actual = []
    data_by_path = {}
    for path in paths:
        end = batch.stdout.index(b'\n', cursor)
        object_id, kind, length_raw = batch.stdout[cursor:end].decode().split()
        assert kind == 'blob'
        length = int(length_raw)
        raw = batch.stdout[end + 1:end + 1 + length]
        cursor = end + 1 + length + 1
        assert batch.stdout[cursor - 1:cursor] == b'\n'
        row = expected[path]
        assert length == row['bytes'] and sha(raw) == row['sha256'], path
        assert object_id == row['git_blob'] == blob(raw), path
        physical = K2 / path
        st = physical.lstat()
        assert stat.S_ISREG(st.st_mode), path
        physical_raw = physical.read_bytes()
        assert physical_raw == raw, path
        actual.append({'path': path, 'bytes': length, 'sha256': sha(raw), 'git_blob': object_id,
                       'physical_device': str(st.st_dev), 'physical_inode': str(st.st_ino),
                       'physical_nlink': st.st_nlink, 'Git_blob_SHA_physical_exact': True})
        data_by_path[path] = raw
    assert cursor == len(batch.stdout)
    boundaries = json.loads((OWNER / 'input-pins.json').read_text())['legacy_body_boundaries']
    for row in boundaries:
        raw = data_by_path[row['path']]
        a, b = row['candidate_function_byte_range_half_open']
        assert sha(raw[a:b]) == row['function_sha256']
        a, b = row['candidate_body_byte_range_half_open']
        assert sha(raw[a:b]) == row['body_sha256']
    source_pin_ref = save('source610-preflight.json', {
        'schema': 'V-original-R1-native-610-input-preflight/v1', 'at': now(),
        'seed': seed, 'tree': tree, 'old_required': 539, 'delivered_native': 87,
        'union_count': 610, 'all_exact': True, 'files': actual,
        'four_legacy_declarations_and_bodies_exact_accepted84': True,
        'product_execution': 0, 'product_or_index_edits': 0})
    assert identity() == before
    preflight = {'schema': 'V-original-R1-native-submit-preflight/v1', 'at': now(),
                 'decision': 'PASS_RELEASED_ONCE', 'release_bytes': len(release_raw),
                 'release_sha256': sha(release_raw), 'prompt_bytes': len(prompt_raw),
                 'prompt_sha256': sha(prompt_raw), 'task_sha256': sha(task_raw),
                 'seed': seed, 'tree': tree, 'branch': branch, 'environment_id': release['environment_id'],
                 'context': context, 'identity': before, 'source610': source_pin_ref,
                 'native_cloud_list_success': True, 'cloud_list_top_keys': list(cloud_list) if isinstance(cloud_list, dict) else None,
                 'index_exact_seed_tree_without_write': True, 'controller_tests': 0,
                 'product_apply': 0, 'new_refs': 0, 'actual_prompt_argument_not_pointer': True}
    save('submit-preflight.json', preflight)
    argv = [CLI, 'cloud', 'exec', '--env', release['environment_id'], '--branch', branch,
            '--attempts', '1', prompt_raw.decode('utf-8')]
    save('submit.argv.json', argv)
    # An existing marker is an absolute no-resubmit gate, even after an uncertain CLI result.
    marker = {'schema': 'V-original-R1-no-resubmit/v1', 'at': now(), 'attempts': 1,
              'seed': seed, 'tree': tree, 'branch': branch, 'prompt_sha256': sha(prompt_raw),
              'status': 'DISPATCH_RESERVED_BEFORE_POPEN', 'automatic_retry': False}
    save('no-resubmit-marker.json', marker)
    started = now()
    tick = time.monotonic_ns()
    with (OUT / 'submit.stdout').open('xb') as stdout, (OUT / 'submit.stderr').open('xb') as stderr:
        try:
            process = subprocess.Popen(argv, cwd=ROOT, stdout=stdout, stderr=stderr, env=os.environ.copy())
            save('submit-popen.json', {'at': now(), 'pid': process.pid, 'cwd': str(ROOT),
                                      'actual_full_argv_file': 'submit.argv.json',
                                      'actual_prompt_bytes': len(prompt_raw), 'automatic_retry': False})
            code = process.wait()
        except BaseException as error:
            save('submit-uncertain.json', {'at': now(), 'name': type(error).__name__,
                                           'message': str(error), 'no_resubmit': True})
            raise
    stdout_raw = (OUT / 'submit.stdout').read_bytes()
    stderr_raw = (OUT / 'submit.stderr').read_bytes()
    ids = sorted(set(re.findall(r'task_e_[0-9a-f]+', stdout_raw.decode(errors='replace'))))
    result = {'schema': 'V-original-R1-native-submit-result/v1', 'started_at': started,
              'finished_at': now(), 'elapsed_ns': str(time.monotonic_ns() - tick), 'exit': code,
              'status': 'SUBMITTED_REAL_ID' if code == 0 and len(ids) == 1 else 'UNCERTAIN_NO_RESUBMIT',
              'task_id': ids[0] if len(ids) == 1 else None, 'observed_ids': ids,
              'stdout_bytes': len(stdout_raw), 'stdout_sha256': sha(stdout_raw),
              'stderr_bytes': len(stderr_raw), 'stderr_sha256': sha(stderr_raw),
              'actual_full_argv_file': 'submit.argv.json', 'prompt_bytes': len(prompt_raw),
              'prompt_sha256': sha(prompt_raw), 'cwd': str(ROOT), 'seed': seed, 'tree': tree,
              'branch': branch, 'attempts': 1, 'automatic_retry': False, 'no_resubmit': True}
    save('submit-result.json', result)
    save('submit-after-preservation.json', {'at': now(), 'before': before, 'after': identity(),
                                          'same': before == identity(), 'product_apply': 0, 'tests': 0})
    print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
