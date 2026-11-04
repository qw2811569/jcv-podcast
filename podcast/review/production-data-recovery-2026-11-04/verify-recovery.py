#!/usr/bin/env python3
"""Exercise the exact deployment patch without changing this checkout or a host.

All output changes occur under TemporaryDirectory. Both source verifiers are real;
only metadata, market data and rendering I/O use explicitly synthetic fixtures.
"""
import sys
sys.dont_write_bytecode = True
import copy
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
MANIFEST = 'deploy/vm-runtime-manifest.json'
POLICY = 'deploy/runtime-external-inputs.json'
PREVIEW = 'podcast/每週對帳單.html'
CONTRACT = 'deploy/drive-candidate-runtime.production.json'


def require(ok, message):
    if not ok:
        raise AssertionError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def write_json(file, value):
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def load_module(name, source):
    spec = importlib.util.spec_from_file_location(name, source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def copy_sources(target, manifest):
    installer = load_module('recovery_feed_installer', ROOT/'deploy/install-drive-feed.py')
    sources = {row['path'] for row in manifest['files']}
    sources.update(installer.FILES)
    sources.update([MANIFEST, POLICY, 'deploy/install-drive-feed.py', 'deploy/check-runtime-closure.py'])
    # The static resolver recognizes these pre-existing generated resources by
    # their existing path before classifying them as external. Preserve exact
    # baseline bytes; the manifest-only install below still excludes them.
    policy = json.loads((ROOT/POLICY).read_text())
    sources.update(relative for relative in policy['paths']
                   if Path(relative).suffix == '.js' and (ROOT/relative).is_file())
    for relative in sources:
        require(not Path(relative).is_absolute() and '..' not in Path(relative).parts, 'unsafe source path')
        source, dest = ROOT/relative, target/relative
        require(source.is_file() and not source.is_symlink(), 'missing/nonregular source: ' + relative)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, dest)


def apply_bundle(target, bundle):
    require(sha((HERE/'source-manifest.patch').read_bytes()) == bundle['patch_sha256'], 'patch drift')
    require({row['path'] for row in bundle['files']} == {MANIFEST, POLICY}, 'unexpected patch scope')
    for row in bundle['files']:
        require(sha((target/row['path']).read_bytes()) == row['before_sha256'], 'patch base drift: ' + row['path'])
    result = subprocess.run(['patch', '--batch', '--fuzz=0', '-p1', '-i', str(HERE/'source-manifest.patch')],
                            cwd=target, text=True, capture_output=True, timeout=20)
    require(result.returncode == 0, result.stdout + result.stderr)
    for row in bundle['files']:
        require(sha((target/row['path']).read_bytes()) == row['after_sha256'], 'patch result drift: ' + row['path'])


def fixture(target):
    workspace = target/'fixture-workspace'
    workspace.mkdir()
    (workspace/'docs/podcast').mkdir(parents=True)
    (workspace/'docs/podcast/tracking-universe.md').write_text('SYNTHETIC_OFFLINE_REGRESSION_ONLY\n')
    write_json(target/'.podcast-local.json', {'mode': 'production-vm', 'writerHost': 'jcv-dev', 'workspaceRoot': str(workspace)})
    entries = {}
    for episode, date, slot, status in [(67, '2026-10-28', 'wed', 'published'), (68, '2026-10-30', 'fri', 'published'), (69, '2026-11-04', 'wed', 'in_production')]:
        entries['ep'+str(episode)] = {'episode': episode, 'air_date': date, 'weekday': slot, 'slot_type': slot,
            'previous_published_episode': 'ep'+str(episode-1), 'status': status, 'exception': None}
    write_json(target/'podcast/episode-registry.json', {'schema_version': 1, 'active_episode': 'ep69', 'episodes': entries})
    write_json(target/'podcast/holdings-disclosure-ledger.json', {})
    write_json(target/'podcast/ep67/weekly-scorecard-2026-10-27-data.json', {'episode': 'EP67',
        'window': {'week_start': '2026-10-20', 'end': '2026-10-27', 'completeness': 'full'}})
    for suffix in ['data.csv', 'cumulative-scan.json', 'weekly-scan.json', 'cumulative-events.json', 'weekly-events.json', 'capital-events.json', 'data.json']:
        file = target/'podcast/ep69'/('weekly-scorecard-2026-11-03-'+suffix)
        value = {'episode': 'EP69', 'window': {'week_start': '2026-10-27', 'end': '2026-11-03', 'completeness': 'full'}} if suffix == 'data.json' else {}
        write_json(file, value)
    # Local environment binding only. No program-source hash is recomputed.
    contract = json.loads((target/CONTRACT).read_text())
    contract.update(podcast_dir=str(target/'podcast'), candidate_root=str(target/'candidate-data'),
        received_root=str(target/'received-data'), state_root=str(target/'receive-state'), lock_path=str(target/'receive.lock'))
    write_json(target/CONTRACT, contract)
    manifest = json.loads((target/MANIFEST).read_text())
    for row in manifest['files']:
        if row['path'] == CONTRACT:
            row['sha256'] = sha((target/CONTRACT).read_bytes())
    write_json(target/MANIFEST, manifest)
    home = target/'fixture-home'
    home.mkdir()
    empty_env = target/'empty.env'
    empty_env.write_text('')
    env = {'PATH': str(Path(shutil.which('node')).parent)+':/usr/bin:/bin', 'HOME': str(home), 'TZ': 'Asia/Taipei',
        'PODCAST_WORKSPACE_ROOT': str(workspace), 'PODCAST_ENV_FILE': str(empty_env),
        'PODCAST_DISABLE_DESKTOP_ALERT': '1', 'PODCAST_DISABLE_TELEGRAM_ALERT': '1',
        'PODCAST_VM_CONFIG_SHA256': sha((target/'.podcast-local.json').read_bytes()),
        'PODCAST_VM_MANIFEST_SHA256': sha((target/MANIFEST).read_bytes())}
    return env


def node_verify(target, env):
    code = "const {verifyRuntime}=await import('./podcast/tools/run-temporary-vm-lane.mjs');try{verifyRuntime(process.cwd());console.log('PASS')}catch(e){console.log(e.message);process.exitCode=2}"
    child = subprocess.run([shutil.which('node'), '--input-type=module', '-e', code], cwd=target, env=env,
                           text=True, capture_output=True, timeout=30)
    require(child.returncode in [0, 2], 'Node verifier could not execute: '+child.stderr)
    return child.stdout.strip()


def python_verify(target, env, foreign_host=False):
    module = load_module('recovery_receive_tick', target/'podcast/tools/run-drive-receive-tick.py')
    def metadata(request, timeout):
        key = request.full_url.split('/computeMetadata/v1/')[1]
        value = 'foreign-host' if foreign_host and key == 'instance/name' else module.IDENTITY[key]
        return io.BytesIO(value.encode())
    with patch.object(module.urllib.request, 'urlopen', metadata):
        try:
            module.verify_release(target/CONTRACT, env)
            return 'PASS'
        except ValueError as error:
            return str(error)


def run_case(target, original, bundle, corrected):
    copy_sources(target, original)
    if corrected:
        apply_bundle(target, bundle)
        current = json.loads((target/MANIFEST).read_text())
        require(current['files'] == [row for row in original['files'] if row['path'] != PREVIEW], 'unrelated source pins changed')
        before_policy = json.loads((ROOT/POLICY).read_text())
        after_policy = json.loads((target/POLICY).read_text())
        expected_policy = copy.deepcopy(before_policy)
        expected_policy['paths'].append(PREVIEW)
        require(after_policy == expected_policy, 'unrelated policy changes')
    env = fixture(target)
    require(node_verify(target, env) == 'PASS', 'Node baseline is not valid')
    require(python_verify(target, env) == 'PASS', 'Python baseline is not valid')
    before = sha((target/PREVIEW).read_bytes())
    child = subprocess.run([shutil.which('node'), str(HERE/'scorecard-fixture.mjs'), str(target)],
        cwd=target, env=env, text=True, capture_output=True, timeout=30)
    require(child.returncode == 0, 'producer failed: '+child.stderr)
    producer = json.loads(child.stdout)
    require(sha((target/PREVIEW).read_bytes()) != before, 'producer did not update preview')
    readers = {'node': node_verify(target, env), 'python': python_verify(target, env)}
    if not corrected:
        require(readers == {'node': 'VM_RUNTIME_SOURCE_CHANGED '+PREVIEW, 'python': 'RUNTIME_SOURCE_PIN_MISMATCH'}, 'original failure not reproduced: '+str(readers))
        return {'producer': producer, 'after_normal_preview_write': readers, 'expected_failure_reproduced': True}
    require(set(readers.values()) == {'PASS'}, 'patch did not restore both readers: '+str(readers))
    negative = {}
    source = target/'podcast/tools/discover-drive-deliveries.py'
    saved = source.read_bytes()
    source.write_bytes(saved+b'\n# injected program drift\n')
    negative['program_drift'] = {'node': node_verify(target, env), 'python': python_verify(target, env)}
    require(negative['program_drift'] == {'node': 'VM_RUNTIME_SOURCE_CHANGED podcast/tools/discover-drive-deliveries.py', 'python': 'RUNTIME_SOURCE_PIN_MISMATCH'}, 'program drift was accepted')
    source.write_bytes(saved)
    config = target/'.podcast-local.json'
    saved = config.read_bytes()
    config.write_bytes(saved+b' ')
    negative['config_drift'] = {'node': node_verify(target, env), 'python': python_verify(target, env)}
    require(negative['config_drift'] == {'node': 'VM_RUNTIME_CONFIG_PIN_MISMATCH', 'python': 'RUNTIME_CONFIG_PIN_MISMATCH'}, 'config drift was accepted')
    config.write_bytes(saved)
    stale = {**env, 'PODCAST_VM_MANIFEST_SHA256': '0'*64}
    negative['stale_manifest_pin'] = {'node': node_verify(target, stale), 'python': python_verify(target, stale)}
    require(negative['stale_manifest_pin'] == {'node': 'VM_RUNTIME_MANIFEST_PIN_MISMATCH', 'python': 'RUNTIME_MANIFEST_PIN_MISMATCH'}, 'stale manifest pin was accepted')
    negative['foreign_host'] = python_verify(target, env, foreign_host=True)
    require(negative['foreign_host'] == 'RUNTIME_FORMAL_HOST_REQUIRED', 'foreign host was accepted')
    (target/PREVIEW).unlink()
    absent = {'node': node_verify(target, env), 'python': python_verify(target, env)}
    require(set(absent.values()) == {'PASS'}, 'missing generated output blocked source verification')
    # The closure check is a source-install check. Remove the fixture-only host
    # config before inspecting that tree, as the real manifest-only test does.
    config.unlink()
    closure = load_module('recovery_closure', target/'deploy/check-runtime-closure.py')
    inspected = closure.inspect(target)
    gaps = {kind: {key: inspected[kind][key] for key in ['missing', 'unresolved_code', 'unshipped']}
            for kind in ['formal', 'feed']}
    require(inspected['status'] == 'PASS', json.dumps({**gaps, 'hash_mismatches': inspected['hash_mismatches']}, ensure_ascii=False))
    isolated = closure.verify_manifest_install(target)
    require(isolated['status'] == 'PASS', 'manifest-only install failed')
    return {'producer': producer, 'after_normal_preview_write': readers, 'negative_cases': negative,
        'preview_absent': absent, 'closure': inspected['status'], 'isolated_manifest_install': isolated}


def main():
    bundle = json.loads((HERE/'bundle.json').read_text())
    original = json.loads((ROOT/MANIFEST).read_text())
    require(len(original['files']) == 464, 'unexpected baseline manifest')
    for row in original['files']:
        require(sha((ROOT/row['path']).read_bytes()) == row['sha256'], 'baseline source drift: '+row['path'])
    with tempfile.TemporaryDirectory(prefix='p3-preview-recovery-') as temp:
        base = Path(temp)
        baseline = run_case(base/'original', original, bundle, corrected=False)
        corrected = run_case(base/'corrected', original, bundle, corrected=True)
    print(json.dumps({'status': 'PASS', 'base_sha': bundle['base_sha'], 'patch_sha256': bundle['patch_sha256'],
        'original': baseline, 'corrected': corrected,
        'scope': 'isolated source/producer/consumer regression; synthetic content and metadata; no native deployment, market validation, App, Drive, Notion or publication proof'}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
