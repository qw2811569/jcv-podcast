#!/usr/bin/env python3
"""Read a JP-37 package; exercise only isolated files, never a live worker tick."""
import sys
sys.dont_write_bytecode = True
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tarfile
import tempfile


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def strict_python(code):
    # TMPDIR alone lets a fresh interpreter silently choose /tmp. Pin the
    # module's directory inside each child too; an unusable directory must fail.
    bootstrap = "import os,tempfile; tempfile.tempdir=os.environ['TMPDIR']; "
    return [sys.executable, '-B', '-c', bootstrap + code]


def check(package, scratch):
    repo = Path(__file__).resolve().parents[1]
    prep = load('jp37_prepare', repo / 'deploy/prepare-transcript-feed.py')
    closure = load('jp37_closure', repo / 'deploy/check-runtime-closure.py')
    seal = json.loads((package / 'seal.json').read_bytes())
    for name, expected in seal['artifacts'].items():
        if hashlib.sha256((package / name).read_bytes()).hexdigest() != expected:
            raise ValueError('PACKAGE_DRIFT:' + name)
    # Caller supplies a disposable directory in the task folder or /var/tmp,
    # never the development machine's /tmp Git checkout.
    scratch = scratch.absolute()
    if scratch == Path('/tmp') or Path('/tmp') in scratch.parents:
        raise ValueError('TMP_GIT_REPO_DENIED')
    scratch.mkdir(parents=True, exist_ok=False)
    runtime = scratch / 'runtime'
    runtime.mkdir()
    with tarfile.open(package / 'runtime.tar.gz') as archive:
        members = archive.getmembers()
        for member in members:
            if (not member.isfile() or Path(member.name).is_absolute()
                    or '..' in Path(member.name).parts):
                raise ValueError('ARCHIVE_MEMBER_DENIED')
            target = runtime / member.name
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(member) as stream:
                target.write_bytes(stream.read())
    manifest = json.loads((runtime / prep.MANIFEST).read_bytes())
    shipped = {row['path'] for row in manifest['files']}
    if len(shipped) != len(manifest['files']) or len(members) != len(shipped) + 1:
        raise ValueError('MANIFEST_ONLY_MEMBERS_REQUIRED')
    for row in manifest['files']:
        if prep.sha((runtime / row['path']).read_bytes()) != row['sha256']:
            raise ValueError('SOURCE_DRIFT:' + row['path'])
    policy = json.loads((repo / 'deploy/runtime-external-inputs.json').read_bytes())
    # The existing resolver classifies managed inputs by their real path only
    # when present. Synthetic placeholders exercise that classification; their
    # content/readiness must be checked against real inputs before deployment.
    external_inputs = {'podcast/episode-registry.json': b'{"episodes":{}}\n',
        'podcast/產業地圖/assets/industry-data.generated.js': b'// isolated placeholder\n'}
    for name, raw in external_inputs.items():
        if name not in policy['paths']:
            raise ValueError('EXTERNAL_POLICY_DRIFT:' + name)
        target = runtime / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
    # Same production policy/checker, stored as verification support rather than
    # adding it to the installable manifest. dependency_closure accepts root only.
    support = runtime / 'deploy/runtime-external-inputs.json'
    support.write_bytes(prep.encoded(policy))
    try:
        dependencies = closure.dependency_closure(runtime, sorted(shipped))
    finally:
        support.unlink()
    unexpected = sorted(set(dependencies['files']) - shipped)
    if dependencies['missing'] or dependencies['unresolved_code'] or unexpected:
        raise ValueError(json.dumps({'closure_missing': dependencies['missing'],
            'unresolved': dependencies['unresolved_code'], 'unshipped': unexpected}))
    for name in shipped:
        if name.endswith('.py'):
            compile((runtime / name).read_bytes(), name, 'exec')
    home = scratch / 'home'
    home.mkdir()
    temp = Path(os.environ.get('TMPDIR', '/var/tmp/jp37-20261114')).resolve()
    permitted = (Path('/var/tmp'), Path.home() / '.cache')
    if not any(temp.is_relative_to(base) and temp != base for base in permitted):
        raise ValueError('TASK_TMPDIR_MUST_BE_VAR_TMP_OR_USER_CACHE')
    if not temp.is_dir():
        raise ValueError('CREATE_TASK_TMPDIR_FIRST')
    os.environ['TMPDIR'] = str(temp)
    tempfile.tempdir = str(temp)
    env = {'PATH': str(Path(shutil.which('node')).parent) + ':/usr/bin:/bin',
           'HOME': str(home), 'TMPDIR': str(temp), 'TZ': 'Asia/Taipei',
           'PYTHONDONTWRITEBYTECODE': '1', 'PODCAST_DISABLE_DESKTOP_ALERT': '1',
           'PODCAST_DISABLE_TELEGRAM_ALERT': '1', 'PODCAST_ENV_FILE': str(home / 'absent.env')}

    def run(argv):
        result = subprocess.run(argv, cwd=runtime, env=env, capture_output=True, text=True, timeout=120)
        if result.returncode:
            raise ValueError(json.dumps({'command': argv, 'exit': result.returncode,
                                        'stdout': result.stdout, 'stderr': result.stderr}))
        return result.stdout

    node = shutil.which('node')
    lanes = json.loads(run([node, '--input-type=module', '-e',
        "const {lanes}=await import('./podcast/tools/run-temporary-vm-lane.mjs');console.log(JSON.stringify(lanes))"]))
    config = {'mode': 'production-vm', 'writerHost': socket.gethostname().split('.')[0],
              'recordingNotionWriter': 'claude-app', 'enabledLanes': list(lanes)}
    config_raw = prep.encoded(config)
    (runtime / '.podcast-local.json').write_bytes(config_raw)
    (runtime / 'podcast/episode-registry.json').write_text('{"episodes":{}}')
    env.update(PODCAST_VM_MANIFEST_SHA256=seal['manifest_sha256'],
               PODCAST_VM_CONFIG_SHA256=prep.sha(config_raw))
    verified = {}
    for lane, command in lanes.items():
        output = json.loads(run([node, 'podcast/tools/run-temporary-vm-lane.mjs',
                                '--mode', 'production-vm', '--verify-only', lane]))
        if output.get('ok') is not True:
            raise ValueError('LANE_NOT_VERIFIED:' + lane)
        entry = 'podcast/tools/' + command[0]
        run(['/bin/bash', '-n', entry] if entry.endswith('.sh') else
            [node, '--input-type=module', '-e', "await import('./" + entry + "')"])
        verified[lane] = 'VERIFIED_ONLY'
    # Real Python module loads from this manifest tree, including the unchanged
    # baseline NativeDrive/client. No AppServer instance, model, Drive, or tick.
    for name in ('run-postrecord-drive.py', 'lib/drive-native-adapter.py',
                 'lib/drive-session/readonly-apps-client.py'):
        load('jp37_' + Path(name).stem.replace('-', '_'), runtime / 'podcast/tools' / name)
    forbidden = [runtime / 'podcast/data', runtime / 'podcast/ep71', runtime / 'podcast/ep72']
    # Some manifest source data is historical; assert no job/state/lock writes.
    before_outputs = {str(p): prep.sha(p.read_bytes()) for base in forbidden if base.exists()
                      for p in base.rglob('*') if p.is_file()}
    # Tests are added only AFTER manifest-only validation and actual imports.
    # This separate harness is not presented as the installable tree.
    for name in ('postrecord-drive.test.py', 'formal-reader.test.py',
                 'lib/fixtures/friday-brief-registry-publish.json'):
        dest = runtime / 'podcast/tools' / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(prep.blob(repo, prep.SOURCE, 'podcast/tools/' + name))
    # The packet builder is a development-feed tool, absent from the formal
    # manifest. For this integration harness transplant #137 onto BASE too;
    # copying release HEAD would pull in #118's fixed-unit dependencies.
    packet_path = 'podcast/tools/prepare-drive-session.mjs'
    packet_raw = prep.apply_hunks(prep.blob(repo, prep.BASE, packet_path),
        prep.git(repo, 'diff', prep.FEED + '^', prep.FEED, '--', packet_path))
    (runtime / packet_path).write_bytes(packet_raw)
    test_code = "import importlib.util,unittest; s=importlib.util.spec_from_file_location('friday','podcast/tools/formal-reader.test.py'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); r=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(m.FridayBriefRegistryPublishTest)); raise SystemExit(not r.wasSuccessful())"
    tests = {}
    for label, argv in (
        ('daily_transcript', strict_python("import runpy; runpy.run_path('podcast/tools/postrecord-drive.test.py', run_name='__main__')")),
        ('friday_binding', strict_python(test_code))):
        result = subprocess.run(argv, cwd=runtime, env=env, capture_output=True, text=True, timeout=120)
        (scratch / (label + '.log')).write_text(result.stdout + result.stderr)
        tests[label] = {'exit': result.returncode, 'log': str(scratch / (label + '.log'))}
        if result.returncode:
            raise ValueError(json.dumps(tests[label]))
    after_outputs = {str(p): prep.sha(p.read_bytes()) for base in forbidden if base.exists()
                     for p in base.rglob('*') if p.is_file()}
    if before_outputs != after_outputs:
        raise ValueError('VERIFY_CREATED_BUSINESS_OUTPUT')
    return {'status': 'PASS', 'manifest_entries': len(shipped), 'archive_entries': len(members),
            'manifest_only_before_test_harness': True, 'lanes': verified,
            'synthetic_external_inputs': sorted(external_inputs),
            'closure': {'missing': [], 'unresolved_code': [], 'unshipped': []},
            'tests': tests, 'not_proven': ['native systemd/host/model/Drive', 'natural transcript tick',
                'development feed activation and Friday natural run', 'Notion, recording, publication']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--scratch', type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(check(args.package, args.scratch), ensure_ascii=False, indent=2))
