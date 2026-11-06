#!/usr/bin/env python3
"""Offline, warning-only fixed-unit evidence. Canonical list: episode-types.json."""
import argparse
import hashlib
import json
from pathlib import Path
import re

VERSION = '1.0.0'


def paragraphs(raw):
    # Comments and reference tables are not spoken content. Keep source line numbers.
    text = re.sub(r'<!--.*?-->', lambda m: '\n' * m[0].count('\n'), raw, flags=re.S)
    rows, heading, body, start = [], '', [], 1
    headings = []
    def flush():
        if body:
            rows.append({'heading': heading, 'line': start, 'text': ' '.join(body)})
            body.clear()
    for number, line in enumerate(text.splitlines(), 1):
        if re.match(r'^#{1,6}\s', line):
            flush()
            level = len(line) - len(line.lstrip('#'))
            headings[:] = [(n, h) for n, h in headings if n < level]
            title = re.sub(r'^#+\s*', '', line).strip()
            if level == 1 and re.search(r'^(?:EP\s*\d+\b|.*口播稿)', title, re.I):
                headings.clear()
                heading = ''
                continue
            headings.append((level, title))
            heading = ' / '.join(h for _, h in headings)
            if re.search(r'來源對照|來源備查|備查.*不念|source references', heading, re.I):
                break
        elif not line.strip():
            flush()
        elif not re.match(r'^\s*(?:\||>|[-*]\s*\[[ xX]\])', line):
            if not body: start = number
            body.append(line.strip())
    flush()
    return rows


def check(slot, raw, contract_raw):
    contract = json.loads(contract_raw)
    units = contract['types'][slot]['fixed_units']
    chunks = paragraphs(raw)
    results = []
    for unit in units:
        evidence = next((p for p in chunks if len(p['text']) >= 12 and
                         any(alias in p['heading'] for alias in unit['heading_any_of']) and
                         not any(alias in p['heading'] for alias in unit.get('heading_none_of', []))), None)
        if evidence is None:
            evidence = next((p for p in chunks if len(p['text']) >= 12 and any(
                all(re.search(pattern, p['text']) for pattern in patterns)
                for patterns in unit['paragraph_all_of'])), None)
        results.append({'id': unit['id'], 'label': unit['label'], 'present': evidence is not None,
                        'evidence': evidence})
    missing = [r['label'] for r in results if not r['present']]
    return {'schema': 'fixed-units-check/v1', 'version': VERSION, 'slot': slot,
            'contract_sha256': hashlib.sha256(contract_raw).hexdigest(),
            'script_sha256': hashlib.sha256(raw.encode()).hexdigest(),
            'units': results, 'missing': missing,
            'warnings': ['這版少了' + label + '段，錄之前要補' for label in missing],
            'scope': '段落存在與原句定位；不證明資料正確、完整回收或可錄，不改 canonical'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--slot', choices=['wed', 'fri'], required=True)
    parser.add_argument('script', type=Path, help='broadcast-script.md')
    parser.add_argument('--contract', type=Path, help='Canonical episode-types.json or exact exported bytes')
    args = parser.parse_args()
    contract = args.contract or Path(__file__).with_name('episode-types.json')
    if args.contract is None and not contract.is_file():
        contract = Path(__file__).resolve().parents[2] / 'tools/episode-types.json'
    try:
        result = check(args.slot, args.script.read_text(encoding='utf-8'), contract.read_bytes())
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.error('INPUT_INVALID: ' + str(error))
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 1 if result['missing'] else 0


if __name__ == '__main__':
    raise SystemExit(main())
