#!/usr/bin/env python3
"""Exercise the real plan checker against the captured user requirements."""
import copy
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
CHECKER = ROOT / 'check-plan.py'
MANIFEST = ROOT / 'requirements.json'


def requirement(data, key):
    return next(row for row in data['requirements'] if row['id'] == key)


def drop_requirement(data, key):
    data['requirements'] = [row for row in data['requirements'] if row['id'] != key]


def lose_exclusion(data):
    requirement(data, 'U12')['work_orders'] = ['C00']
    for row in data['work_orders']:
        row['requirements'] = [key for key in row['requirements'] if key != 'U12']
        if row['id'] == 'C00':
            row['requirements'].append('U12')


def execute(path):
    argv = [sys.executable, str(CHECKER), str(path)]
    completed = subprocess.run(argv, capture_output=True, text=True)
    return dict(argv=argv, exit=completed.returncode,
                stdout=completed.stdout, stderr=completed.stderr)


def main():
    original = json.loads(MANIFEST.read_text())
    positive = execute(MANIFEST)
    assert positive['exit'] == 0 and json.loads(positive['stdout'])['requirements'] == 35
    cases = [
        ('missing_original', lambda data: drop_requirement(data, 'U01'), 'REQUIREMENT_COUNT'),
        ('missing_legacy_id', lambda data: data['legacy_ledger']['entries'].pop(), 'LEGACY_COUNT'),
        ('empty_owner', lambda data: data['work_orders'][0].update(owner=''), 'EMPTY_OWNER'),
        ('done_without_evidence', lambda data: data['work_orders'][0].update(status='done', proof=[]), 'DONE_WITHOUT_PROOF'),
        ('lost_ep66', lambda data: data.update(production_episode='ep65'), 'EP66_CORRECTION_LOST'),
        ('changed_original_quote', lambda data: requirement(data, 'U01').update(quote='changed'), 'QUOTE_CHANGED:U01'),
        ('lost_no_trade_reply', lambda data: drop_requirement(data, 'U26'), 'REQUIREMENT_COUNT'),
        ('changed_no_trade_reply', lambda data: requirement(data, 'U26').update(quote='整週沒有交易'), 'QUOTE_CHANGED:U26'),
        ('lost_web_reply', lambda data: drop_requirement(data, 'U27'), 'REQUIREMENT_COUNT'),
        ('changed_web_reply', lambda data: requirement(data, 'U27').update(quote='Claude桌面版'), 'QUOTE_CHANGED:U27'),
        ('lost_web_primary', lambda data: data.update(primary_claude_entry='claude_desktop'), 'WEB_ENTRY_LOST'),
        ('lost_setup_reply', lambda data: drop_requirement(data, 'U28'), 'REQUIREMENT_COUNT'),
        ('changed_setup_reply', lambda data: requirement(data, 'U28').update(quote='已全部設定'), 'QUOTE_CHANGED:U28'),
        ('false_setup_ready', lambda data: data.update(initial_web_setup_reply_state='enabled'), 'SETUP_REPLY_STATE_LOST'),
        ('lost_other_repo_exclusion', lose_exclusion, 'OTHER_REPO_EXCLUSION_LOST'),
        ('lost_new_copy_request', lambda data: drop_requirement(data, 'U29'), 'REQUIREMENT_COUNT'),
        ('changed_new_copy_request', lambda data: requirement(data, 'U29').update(quote='沿用英文直譯'), 'QUOTE_CHANGED:U29'),
        ('lost_new_copy_pointer', lambda data: data.update(latest_public_copy_preference_requirement='U23'), 'COPY_STYLE_REQUIREMENT_LOST'),
        ('lost_previous_call_review', lambda data: drop_requirement(data, 'U30'), 'REQUIREMENT_COUNT'),
        ('lost_public_ig_request', lambda data: drop_requirement(data, 'U31'), 'REQUIREMENT_COUNT'),
        ('lost_nvidia_event_question', lambda data: drop_requirement(data, 'U32'), 'REQUIREMENT_COUNT'),
        ('lost_postscript_rootcause_request', lambda data: drop_requirement(data, 'U33'), 'REQUIREMENT_COUNT'),
        ('lost_story_depth_and_primary_leads', lambda data: drop_requirement(data, 'U34'), 'REQUIREMENT_COUNT'),
        ('lost_comparison_bottleneck_consequences', lambda data: drop_requirement(data, 'U35'), 'REQUIREMENT_COUNT'),
    ]
    results = []
    with tempfile.TemporaryDirectory(prefix='p3-plan-coverage-r9-') as directory:
        for name, mutate, expected in cases:
            candidate = copy.deepcopy(original)
            mutate(candidate)
            path = Path(directory) / (name + '.json')
            path.write_text(json.dumps(candidate, ensure_ascii=False) + '\n')
            actual = execute(path)
            actual.update(case=name, expected_error=expected)
            results.append(actual)
            assert actual['exit'] != 0 and expected in actual['stdout'], actual
    receipt = dict(
        schema='podcast-plan-coverage-probes/v9',
        at=datetime.datetime.now(datetime.timezone.utc).isoformat(),
        manifest_sha256=hashlib.sha256(MANIFEST.read_bytes()).hexdigest(),
        checker_sha256=hashlib.sha256(CHECKER.read_bytes()).hexdigest(),
        probe_sha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        positive=positive, negatives=results, negative_rejections=len(results),
        requirements=35, work_orders=16, legacy_ids=73,
        product_accepted=False,
        boundary='Requirements coverage only; not product, recording, Cloud, CI, native or formal acceptance')
    (ROOT / 'plan-coverage-r9-receipt.json').write_text(
        json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(dict(status='PLAN_COVERAGE_R9_PASS', requirements=35,
                          work_orders=16, legacy_ids=73,
                          negative_rejections=len(results), product_accepted=False)))


if __name__ == '__main__':
    main()
