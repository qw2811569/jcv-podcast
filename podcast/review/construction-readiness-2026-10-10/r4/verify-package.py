#!/usr/bin/env python3
"""Verify same-byte planning signatures; not runtime/natural acceptance."""
import hashlib
import importlib.util
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[2]

def load_module(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def require(condition, message):
    if not condition:
        raise ValueError(message)

def main():
    manifest = json.loads((ROOT / 'package-manifest.json').read_text())
    freezer = load_module('freezer', 'freeze-review.py')
    current, _ = freezer.bundle(ROOT)
    frozen, _ = freezer.bundle(ROOT / manifest['final_round'])
    require(current == frozen == manifest['subject_sha256'], 'SUBJECT_DRIFT')
    round_dir = ROOT / manifest['final_round']
    for actor, filename in [('Pi', 'pi-review.md'), ('Claude', 'claude-review.md'),
                            ('Codex', 'codex-review.md')]:
        text = (round_dir / filename).read_text()
        for key, value in [('SUBJECT_SHA256', current), ('VERDICT', 'ACCEPT'),
                           ('BLOCKERS', '0'), ('P2', '0')]:
            found = re.findall(r'^' + key + r'=([^\r\n]+)$', text, re.M)
            require(found == [value], f'{actor} {key}: {found}')
    claude = json.loads((round_dir / 'claude-output.json').read_text())
    require(claude.get('subtype') == 'success' and not claude.get('is_error'), 'CLAUDE_FAILED')
    require(claude['result'].strip() == (round_dir / 'claude-review.md').read_text().strip(), 'CLAUDE_RESULT_DRIFT')
    for row in manifest['artifacts']:
        require(sha(ROOT / row['path']) == row['sha256'], f'ARTIFACT_DRIFT: {row["path"]}')
    drift = []
    for source_manifest in ['source-baseline.json', 'source-supplement.json']:
        for row in json.loads((ROOT / source_manifest).read_text())['sources']:
            path = REPO / row['path']
            if not path.is_file() or sha(path) != row['sha256']:
                drift.append(row['path'])
    coverage = json.loads((ROOT / 'RULING-COVERAGE.json').read_text())
    require(coverage['ruling_records'] == len(coverage['rows']), 'COVERAGE_INDEX_DRIFT')
    path = REPO / coverage['source']
    if not path.is_file() or sha(path) != coverage['source_sha256']:
        drift.append(coverage['source'])
    else:
        lines = path.read_bytes().splitlines()
        require(len(lines) == len(coverage['rows']), 'COVERAGE_INDEX_DRIFT')
        for row in coverage['rows']:
            line = lines[row['source_line'] - 1]
            require(hashlib.sha256(line).hexdigest() == row['record_sha256'], 'COVERAGE_LINE_DRIFT')
            require(json.loads(line)['id'] == row['id'], 'COVERAGE_ID_DRIFT')
    print(json.dumps({'status': 'PACKAGE_PASS_SOURCE_DRIFT' if drift else 'PASS', 'subject_sha256': current,
        'same_byte_accepts': 3, 'independent_model_sides': 2,
        'ruling_records_indexed': coverage['ruling_records'],
        'source_drift': sorted(set(drift)),
        'scope': 'planning evidence only; D0 ACK / implementation / native click / staging / cutover / natural delivery not verified'},
        ensure_ascii=False, indent=2))
    return 2 if drift else 0

if __name__ == '__main__':
    import sys
    try:
        sys.exit(main())
    except (ValueError, KeyError, OSError, json.JSONDecodeError) as error:
        print(f'PACKAGE_INVALID: {error}', file=sys.stderr)
        sys.exit(1)
