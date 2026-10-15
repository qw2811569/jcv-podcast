#!/usr/bin/env python3
"""An index of existing ruling lines, not a replacement ruling authority."""
from pathlib import Path
import hashlib
import json

DIR = Path(__file__).resolve().parent
REPO = DIR.parents[2]
SOURCE = REPO / 'podcast/decisions/owner-rulings.jsonl'
OUT = DIR / 'RULING-COVERAGE.json'
FAMILY = {
    'R005': 'F13', 'R008': 'F06', 'R009': 'F06', 'R010': 'F06',
    'R011': 'F07', 'R012': 'F07', 'R013': 'F06', 'R014': 'F06',
    'R015': 'F07', 'R017': 'F05', 'R019': 'F15', 'R021': 'F05',
    'R024': 'F05', 'R025': 'F05', 'R026': 'F05', 'R029': 'F05',
    'R039': 'F03', 'R040': 'F03', 'R042': 'F03', 'R043': 'F06',
    'R044': 'F06', 'R046': 'F21', 'R047': 'F21', 'R048': 'F01',
    'R050': 'F11', 'R051': 'F01', 'R052': 'F14', 'R053': 'F21',
    'R054': 'F22', 'R055': 'F21', 'R056': 'F23', 'R057': 'F25',
    'R058': 'F25', 'R059': 'F08', 'R060': 'F26', 'R061': 'F26',
    'R062': 'F24',
}
NOTES = {
    'R036': 'Maintenance scope superseded by R045/R049; preserve historical text.',
    'R038': 'Corrections narrowed by R040; statistics are historical, not new quota.',
    'R041': 'Cowork maintenance superseded by R045/R049; no broadcast disclaimer remains.',
    'R043': 'R044 narrows four-beat pattern to permitted, not mandatory; AI example is not owner voice.',
    'R045': 'R049: no every-episode diff mandate, no new binding completion prerequisite.',
    'R047': 'Cowork roles superseded by scoped R053/R054/R055/R057.',
    'R048': 'Time proposal superseded by current R051; do not re-ask fixed time.',
    'R053': 'R055 confirms limited Cowork role; R057/R058 separately handle map.',
    'R062': 'EP62 one-time only; no status field in original, do not fabricate global current.',
}

if __name__ == '__main__':
    if OUT.exists():
        raise SystemExit('Already captured: do not rewrite a frozen index')
    raw = SOURCE.read_bytes()
    rows = []
    for number, line in enumerate(raw.splitlines(), 1):
        item = json.loads(line)
        ident = item['id']
        rows.append({'id': ident, 'topic': item['topic'], 'source_line': number,
            'record_sha256': hashlib.sha256(line).hexdigest(),
            'recorded_status': item.get('status'), 'scope': item.get('scope'),
            'source_type': item.get('source_type'),
            'owner_words_verbatim': item.get('owner_words_verbatim'),
            'supersedes_raw': item.get('supersedes'),
            'family': FAMILY.get(ident, 'F12'),
            'disposition': NOTES.get(ident, 'Map within original scope; do not strengthen editorial review into hard gate.'),
            'implementation_verification': 'B0 must expand clauses and check bound-brief consumer; this index is not PASS'})
    OUT.write_text(json.dumps({'source': str(SOURCE.relative_to(REPO)),
        'source_sha256': hashlib.sha256(raw).hexdigest(),
        'purpose': 'planning pointers only; raw source remains authority',
        'ruling_records': len(rows), 'rows': rows}, ensure_ascii=False, indent=2) + '\n')
    print(f'Indexed {len(rows)} existing records, no source mutation')
