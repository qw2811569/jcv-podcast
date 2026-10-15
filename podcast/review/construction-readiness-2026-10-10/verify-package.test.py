#!/usr/bin/env python3
"""Real subprocess tests on temporary synthetic bundles, never live runtime."""
from pathlib import Path
import contextlib
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile

SOURCE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('freeze', SOURCE / 'freeze-review.py')
freezer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(freezer)

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def put(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')

@contextlib.contextmanager
def fixture():
    with tempfile.TemporaryDirectory(prefix='p3-package-unit-') as tmp:
        repo = Path(tmp) / 'repo'
        root = repo / 'podcast/review/readiness'
        root.mkdir(parents=True)
        for name in freezer.FILES:
            if name.endswith('.py'):
                shutil.copyfile(SOURCE / name, root / name)
            else:
                (root / name).write_text(f'Synthetic unit fixture: {name}\n')
        ruling = repo / 'podcast/decisions/owner-rulings.jsonl'
        ruling.parent.mkdir(parents=True, exist_ok=True)
        record = json.dumps({'id': 'synthetic-unit', 'source_type': 'synthetic-test',
                             'owner_words_verbatim': False}).encode()
        ruling.write_bytes(record + b'\n')
        put(root / 'RULING-COVERAGE.json', {
            'source': str(ruling.relative_to(repo)), 'source_sha256': digest(ruling),
            'ruling_records': 1, 'rows': [{'id': 'synthetic-unit', 'source_line': 1,
                'record_sha256': hashlib.sha256(record).hexdigest()}]})
        (repo / 'fixture-source.txt').write_text('fixture only\n')
        subject, _ = freezer.bundle(root)
        frozen = root / 'r-fixture'
        frozen.mkdir()
        for name in freezer.FILES:
            shutil.copyfile(root / name, frozen / name)
        review = f'SUBJECT_SHA256={subject}\nVERDICT=ACCEPT\nBLOCKERS=0\nP2=0\n'
        for actor in ['pi', 'claude', 'codex']:
            (frozen / f'{actor}-review.md').write_text(review)
        put(frozen / 'claude-output.json', {'subtype': 'success', 'is_error': False, 'result': review})
        put(root / 'source-baseline.json', {'sources': [{'path': 'fixture-source.txt',
            'sha256': digest(repo / 'fixture-source.txt')}]})
        put(root / 'source-supplement.json', {'sources': []})
        (root / 'proof.txt').write_text('synthetic evidence only\n')
        put(root / 'package-manifest.json', {'fixture_only': True,
            'final_round': 'r-fixture', 'subject_sha256': subject,
            'artifacts': [{'path': 'proof.txt', 'sha256': digest(root / 'proof.txt')}]})
        yield repo, root, frozen

def main():
    rows = []
    cases = ['valid', 'revise', 'blocker', 'p2', 'subject_drift', 'artifact_drift',
             'source_drift', 'ruling_append', 'ruling_rewrite', 'duplicate_marker',
             'claude_error', 'claude_result_drift']
    for optimize in [False, True]:
        for case in cases:
            with fixture() as (repo, root, frozen):
                expected = 0 if case == 'valid' else 2 if case in ['source_drift', 'ruling_append', 'ruling_rewrite'] else 1
                if case in ['revise', 'blocker', 'p2']:
                    path = frozen / 'codex-review.md'
                    old, new = {'revise': ('VERDICT=ACCEPT', 'VERDICT=REVISE'),
                                'blocker': ('BLOCKERS=0', 'BLOCKERS=1'),
                                'p2': ('P2=0', 'P2=1')}[case]
                    path.write_text(path.read_text().replace(old, new))
                elif case == 'subject_drift':
                    with (root / 'PROPOSAL.md').open('a') as stream:
                        stream.write('fixture mutation\n')
                elif case == 'artifact_drift':
                    (root / 'proof.txt').write_text('changed\n')
                elif case == 'source_drift':
                    (repo / 'fixture-source.txt').write_text('changed\n')
                elif case == 'ruling_append':
                    coverage = json.loads((root / 'RULING-COVERAGE.json').read_text())
                    with (repo / coverage['source']).open('a') as stream:
                        stream.write('{"id":"fixture-append"}\n')
                elif case == 'ruling_rewrite':
                    coverage = json.loads((root / 'RULING-COVERAGE.json').read_text())
                    (repo / coverage['source']).write_text('{"id":"fixture-rewrite"}\n')
                elif case == 'duplicate_marker':
                    with (frozen / 'codex-review.md').open('a') as stream:
                        stream.write('VERDICT=ACCEPT\n')
                elif case in ['claude_error', 'claude_result_drift']:
                    path = frozen / 'claude-output.json'
                    data = json.loads(path.read_text())
                    if case == 'claude_error':
                        data['is_error'] = True
                    else:
                        data['result'] += 'fixture drift\n'
                    put(path, data)
                command = [sys.executable] + (['-O'] if optimize else []) + [str(root / 'verify-package.py')]
                result = subprocess.run(command, text=True, capture_output=True, timeout=15)
                if result.returncode != expected:
                    raise RuntimeError(f'{case} optimize={optimize}: {result.returncode} expected {expected}\n{result.stdout}\n{result.stderr}')
                if expected in [0, 2]:
                    status = json.loads(result.stdout)['status']
                    wanted = 'PASS' if expected == 0 else 'PACKAGE_PASS_SOURCE_DRIFT'
                    if status != wanted:
                        raise RuntimeError(f'Unexpected status: {case}: {status}')
                rows.append({'case': case, 'python_optimize': optimize,
                             'exit_code': result.returncode, 'pass': True})
    external = []
    if '--unit-only' not in sys.argv[1:]:
        for variant in ['append', 'rewrite']:
            for optimize in [False, True]:
                with tempfile.TemporaryDirectory(prefix='p3-source-independence-') as tmp:
                    repo = Path(tmp) / 'repo'
                    root = repo / 'podcast/review/readiness'
                    root.mkdir(parents=True)
                    for name in freezer.FILES:
                        if name.endswith('.py'):
                            shutil.copyfile(SOURCE / name, root / name)
                    live = repo / 'podcast/decisions/owner-rulings.jsonl'
                    live.parent.mkdir(parents=True)
                    live.write_text('{"id":"external-old-fixture"}\n')
                    if variant == 'append':
                        with live.open('a') as stream:
                            stream.write('{"id":"external-new-fixture"}\n')
                    else:
                        live.write_text('{"id":"external-rewrite-fixture"}\n')
                    command = [sys.executable] + (['-O'] if optimize else []) + [str(root / 'verify-package.test.py'), '--unit-only']
                    result = subprocess.run(command, text=True, capture_output=True, timeout=60)
                    if result.returncode != 0 or json.loads(result.stdout)['tests'] != len(rows):
                        raise RuntimeError(f'External source dependency: {variant} optimize={optimize}\n{result.stdout}\n{result.stderr}')
                    external.append({'source_mutation': variant, 'python_optimize': optimize,
                                     'nested_tests': len(rows), 'pass': True})
    print(json.dumps({'status': 'PASS', 'tests': len(rows),
        'scope': 'synthetic planning verifier only; no production/model/Notion calls',
        'cases': rows, 'external_source_independence': external}, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    main()
