"""Second container, same original V R1; one explicit native submit, never apply."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import importlib.util
import datetime
import hashlib
import json
import os
import re
import subprocess
import time

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
OWNER = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/V'
CURRENT = OWNER / 'controller/current-execution'
OUT = CURRENT / 'controller'
FIRST = OWNER / 'controller'
SPEC = importlib.util.spec_from_file_location('readonly_native_receipt_helpers', FIRST / 'submit-v-r1.py')
HELPER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(HELPER)
HELPER.OUT = OUT
sha = lambda raw: hashlib.sha256(raw).hexdigest()
save = HELPER.save
git = HELPER.git


def identity():
    result = HELPER.identity()
    index = Path(git(ROOT, 'rev-parse', '--git-path', 'index').decode().strip())
    if not index.is_absolute():
        index = ROOT / index
    result['Root_index_path'] = str(index)
    result['Root_index_sha256'] = sha(index.read_bytes())
    return result


def main():
    assert Path.cwd().resolve() == ROOT
    assert not (OUT / 'no-third-container-marker.json').exists()
    release_raw = (CURRENT / 'root-submit-release.json').read_bytes()
    assert len(release_raw) == 3768
    assert sha(release_raw) == '29eb042b327a6bd58062578ecf8e3171978cb267b48ca5d903a21b5a9fccb343'
    release = json.loads(release_raw)
    assert release['approved'] and release['decision'] == 'SUBMIT_RELEASE'
    assert release['current_container_number'] == 2 and release['same_original_targeted_fix_number'] == 1
    assert release['no_automatic_third_container'] and not release['automatic_retry'] and not release['budgets_reset']
    prompt_raw = (CURRENT / 'actual-author-prompt.md').read_bytes()
    base = (OWNER / 'author-prompt.md').read_bytes()
    original_release = (OWNER / 'root-submit-release.json').read_bytes()
    assert len(prompt_raw) == release['actual_prompt_bytes'] == 95300
    assert len(prompt_raw) < 131071
    assert sha(prompt_raw) == release['actual_prompt_sha256'] == 'a7333cf10f6db374198ac5a031ad676b58679bd8eb9275afa44e52f8b2fc969d'
    assert len(base) == 91295 and prompt_raw.count(base) == prompt_raw.count(original_release) == 1
    assert sha(base) == '907e4ddb6a1f144357176754d9c3be6b6adb796d633722548641168fb7175422'
    assert sha((CURRENT / 'author-header.md').read_bytes()) == release['actual_header_sha256']
    assert sha((CURRENT / 'author-footer.md').read_bytes()) == release['actual_footer_sha256']
    before = identity()
    assert before['Root_HEAD'] == '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
    assert before['main_HEAD'] == '61be6aef29358dc57aba4f2d418f32c22cb59350'
    assert before['K2_HEAD'] == '8f2a63807e4db6923177219adc2076829678c5a0'
    assert git(HELPER.K2, 'rev-parse', release['seed'] + '^{tree}').decode().strip() == release['tree']
    reads = {
        'codex-version': [HELPER.CLI, '--version'],
        'cloud-list-preflight': [HELPER.CLI, 'cloud', 'list', '--env', release['environment_id'], '--limit', '20', '--json'],
        'context-preflight': ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check'],
        'remote-preflight': ['git', 'ls-remote', 'origin', 'refs/heads/' + release['branch']],
        'index-preflight': ['git', '-C', str(HELPER.K2), 'diff-index', '--cached', '--quiet', release['seed'], '--'],
    }
    with ThreadPoolExecutor(max_workers=5) as pool:
        jobs = {name: pool.submit(HELPER.run, name, argv) for name, argv in reads.items()}
        outputs = {name: job.result() for name, job in jobs.items()}
    context = json.loads(outputs['context-preflight'])
    assert context['status'] == 'PASS' and context['revision'] == 89
    assert context['stateSha256'] == release['shared_context']['stateSha256']
    assert outputs['remote-preflight'].decode().split() == [release['seed'], 'refs/heads/' + release['branch']]
    assert outputs['codex-version'].decode().strip() == 'codex-cli 0.161.0'
    json.loads(outputs['cloud-list-preflight'])
    pins = json.loads((OWNER / 'input-pins.json').read_text())
    owned = pins['owned_source_test_inputs']
    assert len(owned) == 7
    seed_files = {}
    owned_checks = []
    for row in owned:
        raw = git(HELPER.K2, 'show', release['seed'] + ':' + row['path'])
        physical = (HELPER.K2 / row['path']).read_bytes()
        assert raw == physical and len(raw) == row['bytes'] and sha(raw) == row['sha256']
        assert HELPER.blob(raw) == row['git_blob']
        seed_files[row['path']] = raw
        owned_checks.append({**row, 'Git_physical_exact': True})
    for row in pins['legacy_body_boundaries']:
        raw = seed_files[row['path']]
        a, b = row['candidate_function_byte_range_half_open']
        assert sha(raw[a:b]) == row['function_sha256']
        a, b = row['candidate_body_byte_range_half_open']
        assert sha(raw[a:b]) == row['body_sha256']
    assert identity() == before
    first_result = json.loads((FIRST / 'submit-result.json').read_text())
    first_full = json.loads((FIRST / 'native-full.json').read_text())
    assert first_result['task_id'] == release['first_R1_container_task']
    assert first_full['exit'] == 1 and first_full['bytes'] == 0
    save('submit-preflight.json', {
        'at': HELPER.now(), 'decision': 'PASS_ROOT_CURRENT_CONTAINER2_RELEASE',
        'release_sha256': sha(release_raw), 'prompt_bytes': len(prompt_raw), 'prompt_sha256': sha(prompt_raw),
        'seed': release['seed'], 'tree': release['tree'], 'branch': release['branch'],
        'environment_id': release['environment_id'], 'actual_cwd': str(ROOT), 'context': context,
        'owned7_Git_physical': owned_checks, 'legacy4_declaration_bodies_exact': True,
        'full610_prior_exact_evidence': 'Root current release confirms immutable610 and SC fresh verification; no full-repo rescan here',
        'before': before, 'Root_K2_indices_unchanged': True,
        'first_container_task': first_result['task_id'], 'first_container_disposition': release['first_container_disposition'],
        'first_negative_preserved': True, 'current_container_number': 2,
        'same_original_R1_number': 1, 'actual_implementation_limit': 1, 'focused_limit': 1,
        'budgets_reset': False, 'controller_tests_source_apply': 0})
    argv = [HELPER.CLI, 'cloud', 'exec', '--env', release['environment_id'],
            '--branch', release['branch'], '--attempts', '1', prompt_raw.decode('utf-8')]
    save('submit.argv.json', argv)
    save('no-third-container-marker.json', {
        'at': HELPER.now(), 'decision': 'CURRENT_CONTAINER2_RESERVED_BEFORE_POPEN',
        'current_container_number': 2, 'same_original_R1_number': 1,
        'first_container_task': first_result['task_id'], 'attempts': 1,
        'prompt_sha256': sha(prompt_raw), 'automatic_retry': False, 'automatic_third_container': False})
    start = HELPER.now()
    tick = time.monotonic_ns()
    with (OUT / 'submit.stdout').open('xb') as stdout, (OUT / 'submit.stderr').open('xb') as stderr:
        try:
            process = subprocess.Popen(argv, cwd=ROOT, stdout=stdout, stderr=stderr, env=os.environ.copy())
            save('submit-popen.json', {'at': HELPER.now(), 'pid': process.pid, 'actual_full_argv': 'submit.argv.json',
                                      'prompt_bytes': len(prompt_raw), 'cwd': str(ROOT), 'container_number': 2})
            code = process.wait()
        except BaseException as error:
            save('submit-uncertain.json', {'at': HELPER.now(), 'error_name': type(error).__name__,
                                           'error': str(error), 'no_resubmit': True, 'no_third_container': True})
            raise
    out = (OUT / 'submit.stdout').read_bytes()
    err = (OUT / 'submit.stderr').read_bytes()
    ids = sorted(set(re.findall(r'task_e_[0-9a-f]+', out.decode(errors='replace'))))
    result = {
        'schema': 'V-original-R1-container2-native-submit/v1', 'started_at': start, 'finished_at': HELPER.now(),
        'elapsed_ns': str(time.monotonic_ns() - tick), 'exit': code,
        'status': 'SUBMITTED_REAL_ID' if code == 0 and len(ids) == 1 else 'UNCERTAIN_NO_RETRY_NO_THIRD_CONTAINER',
        'task_id': ids[0] if len(ids) == 1 else None, 'observed_ids': ids,
        'stdout_bytes': len(out), 'stdout_sha256': sha(out), 'stderr_bytes': len(err), 'stderr_sha256': sha(err),
        'prompt_bytes': len(prompt_raw), 'prompt_sha256': sha(prompt_raw), 'actual_full_argv': 'submit.argv.json',
        'cwd': str(ROOT), 'seed': release['seed'], 'tree': release['tree'], 'branch': release['branch'],
        'environment_id': release['environment_id'], 'attempts': 1, 'container_number': 2,
        'same_original_R1_number': 1, 'first_container_task': first_result['task_id'],
        'budgets_reset': False, 'automatic_retry': False, 'automatic_third_container': False}
    save('submit-result.json', result)
    save('post-submit-preservation.json', {'at': HELPER.now(), 'before': before, 'after': identity(),
                                         'same': before == identity(), 'product_apply': 0, 'tests': 0})
    print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
