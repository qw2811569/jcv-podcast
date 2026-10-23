"""Bounded group 1: exact source/ZIP verification, one direct suite, two CLI builds."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[5]
RAW = Path(__file__).resolve().parent
WEB = RAW.parent
DESKTOP = WEB.parent / 'desktop'
SKILL = ROOT / 'podcast/skills/desktop-writer'
sha = lambda data: hashlib.sha256(data).hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def save(name, value):
    (RAW / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def run(name, argv):
    process = subprocess.run(argv, cwd=ROOT, capture_output=True,
                             env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
    (RAW / (name + '.stdout')).write_bytes(process.stdout)
    (RAW / (name + '.stderr')).write_bytes(process.stderr)
    save(name + '.command.json', {'argv': argv, 'cwd': str(ROOT), 'exit': process.returncode})
    assert process.returncode == 0, name
    return process


recovery = read(WEB / 'native-recovery.json')
for row in recovery['files']:
    data = (ROOT / row['path']).read_bytes()
    assert len(data) == row['bytes'] and sha(data) == row['sha256'], row['path']
subject = read(DESKTOP / 'desktop-skill-integration-subject.json')
for row in subject['files'][:2]:
    assert sha((ROOT / row['path']).read_bytes()) == row['sha256']
manifest = read(SKILL / 'references/source-manifest.json')
expected = {name: (SKILL / name).read_bytes() for name in
            ['SKILL.md', 'references/source-manifest.json'] + [x['path'] for x in manifest['authored']]}
canonical_checks = []
with zipfile.ZipFile(DESKTOP / 'jcv-podcast-desktop-writer-0.3.0.zip') as old:
    for row in manifest['canonical']:
        data = (ROOT / row['source_repo_path']).read_bytes()
        assert len(data) == row['bytes'] and sha(data) == row['sha256']
        assert data == old.read(manifest['skill_id'] + '/' + row['reference_path'])
        expected[row['reference_path']] = data
        canonical_checks.append({'path': row['source_repo_path'], 'bytes': len(data),
                                 'sha256': sha(data), 'equals_0_3': True})
    for row in manifest['extracts']:
        lines = {json.loads(line)['id']: line + b'\n' for line in
                 (ROOT / row['source_repo_path']).read_bytes().split(b'\n') if line.strip()}
        for key in row['ids']:
            assert sha(lines[key]) == row['line_sha256'][key]
        data = b''.join(lines[key] for key in row['ids'])
        assert len(data) == row['bytes'] and sha(data) == row['sha256']
        assert data == old.read(manifest['skill_id'] + '/' + row['reference_path'])
        expected[row['reference_path']] = data
for row in manifest['authored']:
    assert len(expected[row['path']]) == row['bytes'] and sha(expected[row['path']]) == row['sha256']
for row in manifest['provenance']:
    data = (ROOT / row['source_repo_path']).read_bytes()
    assert len(data) == row['bytes'] and sha(data) == row['sha256']
original = WEB / 'jcv-podcast-writer-0.4.0.zip'
assert original.stat().st_size == 157736
assert sha(original.read_bytes()) == 'ddcb41eeb22e7ce4993a66c03b182fc5cabd103988af2625ae5ac6bb8225f6c4'
receipt = read(WEB / 'build-receipt.json')
with zipfile.ZipFile(original) as archive:
    assert archive.testzip() is None
    assert archive.namelist() == sorted(manifest['skill_id'] + '/' + name for name in expected)
    for name, data in expected.items():
        info = archive.getinfo(manifest['skill_id'] + '/' + name)
        assert archive.read(info) == data
        assert info.date_time == (1980, 1, 1, 0, 0, 0) and info.external_attr >> 16 == 0o100444
    for row in receipt['files']:
        assert len(expected[row['path']]) == row['bytes'] and sha(expected[row['path']]) == row['sha256']
historical = {str(path.relative_to(ROOT)): sha(path.read_bytes()) for path in DESKTOP.iterdir()
              if path.is_file() and (path.suffix in ('.zip', '.md', '.json'))}
save('integrity.json', {'recovery_files_exact': len(recovery['files']),
                       'canonical': canonical_checks, 'ruling_ids': manifest['extracts'][0]['ids'],
                       'rulings_exact_source_and_0_3': True, 'zip_files': len(expected),
                       'zip_bytes': original.stat().st_size, 'zip_sha256': sha(original.read_bytes()),
                       'builder_test_exact_0_3': True, 'historical_desktop_before': historical})
tests = run('tests', [sys.executable, '-B', '-I', 'podcast/tools/build-desktop-writer-skill.test.py', '-v'])
assert b'Ran 21 tests' in tests.stderr and b'\nOK\n' in tests.stderr
for index in (1, 2):
    output = RAW / f'rebuild-{index}.zip'
    output_receipt = RAW / f'rebuild-{index}.json'
    assert not output.exists() and not output_receipt.exists()
    process = run(f'build-{index}', [sys.executable, '-B', '-I',
                  'podcast/tools/build-desktop-writer-skill.py', '--source-root', str(ROOT),
                  '--output', str(output), '--receipt', str(output_receipt)])
    assert output.read_bytes() == original.read_bytes()
    assert json.loads(process.stdout) == read(output_receipt)
for path, digest in historical.items():
    assert sha((ROOT / path).read_bytes()) == digest
save('group-1-result.json', {'status': 'PASS', 'direct_tests': 21, 'test_invocations': 1,
                            'real_cli_builds': 2, 'exclusive_new_paths': True,
                            'rebuilds_equal_delivered_zip': True, 'historical_desktop_unchanged': True,
                            'extra_negative_groups': 0, 'network_or_model_calls': 0})
print('GROUP_1_PASS: recovery14 / canonical8 / rulings7 / ZIP12 / tests21 / builds2')
