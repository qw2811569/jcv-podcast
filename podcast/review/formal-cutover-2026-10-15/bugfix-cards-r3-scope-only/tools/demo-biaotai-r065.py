#!/usr/bin/env python3
"""Offline, read-only counterfactual on a frozen scan; never issues public seats."""
import argparse
import json
from pathlib import Path
import scan_biaotai as scan


def demonstrate(path: Path) -> dict:
    frozen = json.loads(path.read_text(encoding='utf-8'))
    evidence = {str(r['stock_id']): r for r in frozen['evidence']}
    selected_keys = {2: 'expressed_ranking', 3: 'flow_out_ranking', 4: 'divergence_ranking'}
    result = {'source_path': str(path), 'source_sha256': scan.sha256_file(path),
        'selection_date': scan.date_label(scan.parse_iso_date(frozen['metadata']['selection_week_end'])),
        'price_baseline': scan.date_label(scan.parse_iso_date(frozen['metadata'].get('market_as_of_date', frozen['metadata']['week_end'][:10]))),
        'evidence_boundary': 'read-only frozen qualified-pool ranking; new prefixes have not undergone formal preflight; no historical card or ledger writes',
        'quadrants': {}}
    for q in (2, 3, 4):
        ids = [str(x) for x in frozen['provisional_rankings'][f'q{q}']]
        rows = scan.rank_public_seats([evidence[x] for x in ids], q)
        view = lambda r: {'stock_id': r['stock_id'], 'name': r['name']}
        result['quadrants'][f'q{q}'] = {'eligible_pool_count': len(ids),
            'old_public_seats': [view(r) for r in frozen[selected_keys[q]]],
            'new_ranked_seats': [view(r) for r in rows[:2]],
            'capacity_status': 'TWO_RANKED_SEATS' if len(rows) >= 2 else 'AVAILABLE_SEATS_ONLY' if rows else 'EXISTING_EMPTY_DISPLAY',
            'capacity_gate': 'PASS',
            'capacity_note': 'pool size does not block the card; all existing preflight/source gates still apply'}
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scan', type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(demonstrate(args.scan), ensure_ascii=False, indent=2))
