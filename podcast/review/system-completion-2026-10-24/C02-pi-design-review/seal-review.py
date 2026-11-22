#!/usr/bin/env python3
"""Seal this read-only design review. No product import, probe or mutation."""
import datetime
import hashlib
import json
import pathlib
import re
import socket
import subprocess

OUT = pathlib.Path(__file__).resolve().parent
ROOT = OUT.parents[3]
assert ROOT.name == 'p3-system-completion-r2-20261024'
NOW = datetime.datetime.now(datetime.timezone.utc).isoformat()


def identity(path):
    b = pathlib.Path(path).read_bytes()
    return {'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}


def write(name, obj):
    target = OUT / name
    assert target.parent == OUT
    target.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + '\n')


fresh = json.loads((OUT / 'fresh-subject.json').read_text())
observation = json.loads((OUT / 'subject-observation.json').read_text())
head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
pins, evidence = [], []
for item in fresh['source_pins']:
    actual = identity(ROOT / item['path'])
    pins.append({'path': item['path'], 'expected': item['expected'], 'actual': actual,
                 'exact': actual == item['expected']})
for item in fresh['old_evidence']:
    actual = identity(ROOT / item['path'])
    expected = {key: item[key] for key in ['bytes', 'sha256']}
    evidence.append({'path': item['path'], 'expected': expected, 'actual': actual,
                     'exact': actual == expected})
assert len(pins) == 23 and all(x['exact'] for x in pins)
assert len(evidence) == 34 and all(x['exact'] for x in evidence)
invocation = json.loads((OUT / 'invocation.json').read_text())
assert identity(OUT / 'prompt.md') == {
    'bytes': invocation['prompt_bytes'], 'sha256': invocation['prompt_sha256']}
assert not (OUT / 'tmp').exists()

md = (OUT / 'report.md').read_text()
S1 = ['podcast/tools/lib/closure-witness.mjs', 'podcast/tools/lib/market-closure.mjs']
S1_TEST = ['podcast/tools/lib/closure-witness.test.mjs',
           'podcast/tools/lib/market-closure.test.mjs']
s2_section = md.split('**必需 production hunk allowlist')[1].split('production allowlist是上限')[0]
S2 = list(dict.fromkeys(re.findall(r'`(podcast/tools/[^`]+\.(?:mjs|sh|py))`', s2_section)))
assert len(S2) == 24, (len(S2), S2)
assert all((ROOT / p).is_file() for p in S1 + S2)
S2_NEW = ['podcast/tools/lib/calendar-source-binding.mjs',
          'podcast/tools/lib/calendar-source-binding.test.mjs',
          'podcast/tools/calendar-source-binding.integration.test.mjs',
          'podcast/tools/testlib/calendar-source-binding-fixture.mjs']
S2_DOC = ['docs/contracts/trading-calendar-sources-v2.md']
DIRECT_TESTS = []
for p in S2:
    candidate = str(pathlib.PurePosixPath(p).with_suffix('.test.mjs'))
    if (ROOT / candidate).is_file():
        DIRECT_TESTS.append(candidate)
DIRECT_TESTS += [
    'podcast/tools/run-research-mainline-job.test.mjs',
    'podcast/tools/lib/trading-checkpoint.test.mjs',
    'podcast/tools/lib/podcast-author-context.test.mjs',
    'podcast/tools/lib/podcast-source-freeze.test.mjs',
    'podcast/tools/post-close-producer-lock.test.mjs',
    'podcast/tools/recording-market-pack.test.mjs',
]
DIRECT_TESTS = sorted(set(DIRECT_TESTS))
PLANNED_DIRECT_TESTS = [p for p in DIRECT_TESTS if not (ROOT / p).is_file()]
assert PLANNED_DIRECT_TESTS == ['podcast/tools/lib/podcast-author-context.test.mjs']
DIRECT_TESTS = [p for p in DIRECT_TESTS if (ROOT / p).is_file()]

case_specs = [
    ('POS01', 'true CLI append/read(expectedGeneration)/adapter',
     'ACCEPT', 'historical audit source bytes; not normal carrier or formal adoption'),
    ('PIN01', 'checkpoint normalizer/calendar reader',
     'accepted 2026-10-23 close observation with annual-only pin, G=null',
     'not audience gate, promotion or model execution'),
    ('PIN02', 'execution resolver actually used by mainline job',
     'selection=2026-10-16 entry=2026-10-19 exit=2026-10-23',
     'not issuance; legacy pure resolver must remain unchanged'),
    ('FENCE01', 'fresh reader versus reused frozen branded snapshot/adapter',
     'reader rejects SOURCE_RAW_HASH_OR_SIZE_MISMATCH; old adapter accepts stale snapshot',
     'not immutable-memory regression or all production writers race proof'),
]
readonly = 'podcast/review/system-completion-2026-10-24/C02-remaining-readonly/'
cases = [{'id': name, 'proof_layer': layer, 'observed': result, 'limit': limit,
          'artifacts': [readonly + ('producer.json' if name == 'POS01' else 'counterexamples.json'),
                        readonly + ('producer.stdout' if name == 'POS01' else 'counterexamples.stdout')],
          'rerun_in_this_review': False}
         for name, layer, result, limit in case_specs]
new_tests = re.findall(r'\| `([^`]+)` \|', md.split('### S2 integration tests')[1].split('```sh')[0])
assert len(new_tests) == 9, new_tests
report = {
    'schema': 'c02-r2-pi-design-review/v1', 'at': NOW,
    'thread': invocation['thread'], 'review_only': True,
    'verdict': 'MODIFY_S1_AND_S2_DESIGN',
    'S1': {'decision': 'ADOPT_WITH_MODIFICATIONS',
           'independent_primitive_deliverable': True,
           'not_all_consumer_completion': True,
           'production_allowlist': S1, 'test_allowlist': S1_TEST,
           'new_test_paths': [S1_TEST[1]],
           'contract': ['private reader provenance physical root/path/expected G',
                        'original opt-in adapter also performs fresh full-ref reread',
                        'S2 always supplies explicit expected reference from durable binding',
                        'preserve deep freeze, brand, source trust and legacy static API',
                        'fresh snapshot is not a lock lease'],
           'dod': 'SOURCE_FRESH_PRIMITIVE_ACCEPTED only; exact positive and stale/ref/root/path/G negatives',
           'suggested_command': "/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --test --test-concurrency=1 --test-name-pattern='^C02-S1-' podcast/tools/lib/closure-witness.test.mjs podcast/tools/lib/market-closure.test.mjs"},
    'S2': {'decision': 'ADOPT_WITH_MODIFICATIONS',
           'recommended_dispatch': 'one exclusive integrated C02 Cloud source work-order AFTER root adopts C04/C06 on a fresh repinned base; not dispatched here',
           'production_hunk_allowlist': S2,
           'new_paths': S2_NEW, 'doc_paths': S2_DOC,
           'existing_direct_test_allowlist': DIRECT_TESTS,
           'proposed_direct_test_allowlist': PLANNED_DIRECT_TESTS,
           'test_allowlist_rule': 'run only modified seam direct tests plus named new binding integration; no C14 duplicated fixtures/tests or renderer changes',
           'dependency_edges': [
               {'from': 'S1 accepted source primitive', 'to': 'S2 integrated source ticket'},
               {'from': 'root adoption of C04 seal 109fe585be7a80605f8aa537b350d1049d518ad1',
                'to': 'fresh-base port of materials/builder/checker/author-context necessary hunks'},
               {'from': 'root adoption of actual C06 prior-debt/source-freeze seam',
                'to': 'fresh-base port of freeze/author prespawn necessary hunks'},
               {'from': 'S2 integrated source acceptance', 'to': 'C14 same-tree manifest/closure/selectors/CI'},
               {'from': 'legal forward financial source-contract adoption',
                'to': 'new mainline issuance positive, never rewrite old issuance'},
           ],
           'binding_fields': ['schema_version', 'source_contract_profile', 'episode',
                              'registry_air_date', 'selection_date_if_applicable',
                              'registry_ref(path,sha256,bytes)', 'required_date_range(start,end,purpose)',
                              'annual_ref(path,sha256,bytes,year)',
                              'exceptions(affected_date,bundle_path,expected_generation)',
                              'previous_binding_ref'],
           'binding_semantics': 'create-only content-addressed episode source pin; NOT authority, signer, mutable latest or financial policy amendment',
           'closed_schema_strategy': 'companion artifact receipts; typed required_inputs receipt in existing brief schema; explicit forward profile/version or CONTRACT_AUTHORITY_REQUIRED for unsupported financial contract',
           'lock_contract': 'retain existing outer writer/guard locks and job->settlement; common source leaf last; fresh full refs before next protected mutation; never source->outer acquisition, await/model/other CLI while holding source lock',
           'fence_limit': 'cooperating writers and pre-use drift detection, not arbitrary noncooperating OS writer atomicity',
           'legacy': 'old annual bytes, exact v2/v3 parser/resolver, policy/issuance/consumed freeze unchanged',
           'integration_test_names': ['C02-S2-' + x for x in new_tests],
           'suggested_command': "/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --test --test-concurrency=1 --test-name-pattern='^C02-S2-' podcast/tools/lib/calendar-source-binding.test.mjs podcast/tools/calendar-source-binding.integration.test.mjs",
           'tests_exist_or_executed_now': False,
           'source_dod': 'all matrix boundaries read same B/G or fail before protected writes/model; true normal producer-to-consumer/freeze positive; cross-process nextMutationStopped; original SHA preservation',
           'full_functional_dod': 'also legal forward financial profile positive; authority-required safe refusal alone is partial, not all S2 or C02 Done'},
    'root_design_corrections': re.findall(r'\*\*(D[1-8]：[^*]+)\*\*', md),
    'subject': {'root': str(ROOT), 'sealed_head': fresh['head'],
                'observed_head_during_read': observation['observed_head'],
                'head_at_seal': head, 'extra_interface_reads_are_observed_revision_only': True,
                'source_pins': pins, 'all_23_pins_exact': True,
                'old_evidence_count': len(evidence), 'all_34_old_evidence_exact': True,
                'not_acceptance_of_C04_C06_or_new_HEAD': True},
    'cases': cases,
    'sealed_probe_process_results': {'node': 'v24.13.1', 'probe_exit': 1,
                                    'probe_stderr_bytes': 0, 'positive_count': 1,
                                    'counterexample_count': 3, 'producer_cli_child_exit': 0,
                                    'generation': 'cb86cf12378be54f405abe62502fcdb2dd1d8a9a39a1a38d4dc617ed9fa65c1f'},
    'prototype_limits': ['missing auditPath exit2 is setup error',
                         'metadata path error made that intermediate Node exit indeterminate',
                         'early raw overwritten: no retrospective endorsement',
                         'final probe and producer raw/argv/exits retained and hash verified'],
    'C14': {'scope': 'same-tree source manifest repin/closure/selectors/required CI; separate 5 duplicated tests and 2 shared fixtures repair',
            'renderer_production_defect_proven': False,
            'fixtures_not_native_market_evidence': True},
    'N1_remaining': ['true dual-market official raw/metadata and normal producer readback; TPEx direct notice absent, TAIFEX no substitute',
                     'legal forward source/financial contract adoption through original authority, not new arbitrary signer',
                     'actual deployment/normal scheduling/all-consumer prespawn and write-time source fencing readback',
                     'controlled writer/lock/recovery and existing budget/issuance protections'],
    'done_formula': 'S1 accepted + S2 all carriers including legally supported forward mainline positive + C14 same-tree required CI/pins + N1 official/adoption/native readback',
    'rollback': 'revert only unadopted delta/new entry activation; never delete or replace G/B/consumed brief/freeze/issuance/locks/budget, never silently fall back to unbound annual; preserve C04/C06 and original evidence',
    'historical_verdicts': {'R1': 'REJECT preserved',
                           'I1': 'ACCEPT_NARROW_IMMUTABLE_SNAPSHOT preserved'},
    'executed_here': {'source_design_reading': True, 'hash_verification': True,
                      'product_probes': False, 'tests': False, 'CI': False,
                      'network': False, 'subagents_or_additional_models': False,
                      'Cloud_dispatch': False, 'VM_GCP_Notion_operations': False,
                      'product_source_mutations': False},
    'formal': False, 'native': False, 'C02_done': False,
    'report_md_identity': identity(OUT / 'report.md'),
}
assert len(report['root_design_corrections']) == 8
write('report.json', report)
write('final-preservation.json', {
    'schema': 'c02-design-review-final-preservation/v1', 'at': NOW,
    'sealed_head': fresh['head'], 'head_at_seal': head,
    'head_changed_externally_source_pins_unchanged': head != fresh['head'],
    'source_pins': pins, 'old_evidence': evidence,
    'all_23_pins_exact': True, 'all_34_evidence_exact': True,
    'prompt_original_exact': True, 'own_scratch_absent': True,
    'limit': 'bounded hash preservation, not a claim about all concurrent worker files or whole repo history',
})
write('design-review-trace.json', {
    'schema': 'c02-design-review-trace/v1', 'at': NOW,
    'cwd': str(ROOT), 'hostname': socket.gethostname(),
    'review_only': True, 'new_product_probe_reason': 'none needed; sealed raw counterexamples sufficient for design review',
    'shared_context_check': json.loads((OUT / 'shared-context-check.stdout').read_text()),
    'source_read_receipts': 'read-receipts.jsonl',
    'graph_tool_result_summary_not_raw': {
        'tools': ['list_projects', 'check_index_coverage'],
        'project': 'jcv-podcast-temp-review', 'tier': 'Verify with source fallback',
        'generation': '2026-10-07T03:37:38Z',
        'requested_paths': [
            'podcast/tools/lib/closure-witness.mjs',
            'podcast/tools/lib/market-closure.mjs',
            'podcast/tools/lib/trading-checkpoint.mjs',
            'podcast/tools/lib/research-mainline-job.mjs',
            'podcast/tools/lib/research-mainline-strategy.mjs',
            'podcast/tools/prepare-research-mainline-calendar.mjs',
            'podcast/tools/podcast-mainline-preflight-trigger.sh',
            'podcast/tools/collect-market-pack.mjs',
            'podcast/tools/check-market-pack.mjs',
            'podcast/tools/collect-editorial-intake.mjs',
            'podcast/tools/lib/editorial-intake.mjs',
            'podcast/tools/check-editorial-intake.mjs',
            'podcast/tools/run-slot.mjs', 'podcast/tools/scan_biaotai.py',
            'podcast/tools/prepare-reveal-inputs.mjs',
            'podcast/tools/check-research-mainline-strategy.mjs',
            'podcast/tools/build-cowork-brief.mjs',
            'podcast/tools/check-cowork-brief.mjs',
            'podcast/tools/lib/podcast-author-context.mjs',
            'podcast/tools/run-podcast-author-job.mjs',
            'podcast/tools/lib/podcast-source-freeze.mjs',
            'podcast/tools/post-close-trigger.sh',
            'podcast/tools/lib/production-lock.mjs'],
        'coverage_request_paths_count': 23,
        'coverage_request_scope': 'podcast/tools',
        'all_requested_paths_excluded': True, 'graph_used_for_product_conclusions': False,
        'reindexed': False, 'exhaustive_dynamic_consumer_claim': False},
    'commands_that_executed_product_code': [],
    'seal_command': ['python3', str(OUT / 'seal-review.py')],
    'historical_audit_integrity_check': 'Base64-decoded original raw bodies SHA verified; TWSE extraction text SHA verified; not new native official readback',
    'discovery_failures_are_not_product_results': ['mistaken nonexistent source lookup during reading; no product probe or conclusion based on it'],
    'suggested_test_commands_executed': False,
    'own_seal_validation_failure_not_product_result': 'first sealing attempt stopped before outputs because proposed author-context test did not yet exist; corrected classification to proposed test, no product code or probe ran',
})

# Consolidate actual read identities without losing ranges, time or observed revisions.
reads = {}
for line in (OUT / 'read-receipts.jsonl').read_text().splitlines():
    item = json.loads(line)
    key = (item['path'], item['sha256'], item['bytes'])
    entry = reads.setdefault(key, {'path': item['path'], 'sha256': item['sha256'],
                                   'bytes': item['bytes'], 'ranges': [], 'first_at': item['at']})
    if item['displayed_ranges'] not in entry['ranges']:
        entry['ranges'].append(item['displayed_ranges'])
    entry['last_at'] = item['at']
# These context/skill reads were direct tool reads, not reader CLI displays.
for name in ['/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md',
             '/home/chenkuichen/.pi/agent/skills/codebase-memory/SKILL.md']:
    item = {'path': name, **identity(name), 'ranges': ['direct tool read'],
            'first_at': NOW, 'last_at': NOW}
    reads[(name, item['sha256'], item['bytes'])] = item
for item in pins:
    p = str(ROOT / item['path'])
    key = (p, item['actual']['sha256'], item['actual']['bytes'])
    if key not in reads:
        reads[key] = {'path': p, **item['actual'], 'ranges': [],
                      'read_use': 'full-byte preservation hash only, not semantic whole-file claim',
                      'first_at': NOW, 'last_at': NOW}
outputs = ['report.md', 'report.json', 'read-evidence.py', 'read-receipts.jsonl',
           'subject-observation.json', 'shared-context-check.stdout',
           'shared-context-check.stderr', 'shared-context-check.exit',
           'seal-review.py', 'final-preservation.json', 'design-review-trace.json']
manifest = {
    'schema': 'c02-design-review-evidence-manifest/v1', 'at': NOW,
    'root': str(ROOT), 'output': str(OUT),
    'read_identity_semantics': 'whole-file bytes hashed even when semantic reading is only displayed ranges, parsed JSON or bounded integrity verification; full label from reader does not assert every byte displayed when display=False',
    'reads': sorted(reads.values(), key=lambda x: (x['path'], x['first_at'])),
    'written_by_this_review': [{'path': str(OUT / p), **identity(OUT / p)} for p in outputs],
    'preexisting_output_inputs_not_overwritten': ['fresh-subject.json', 'prompt.md', 'invocation.json',
                                               'native-observation.json', 'native-progress-latest.json',
                                               'native-session-metadata.json', 'process-observation-011727.json'],
    'self_hash_note': 'manifest excludes its own recursive SHA; final CLI receipt prints its actual bytes/SHA after atomic write',
    'no_source_or_old_evidence_writes': True, 'own_scratch_absent': True,
}
write('evidence-manifest.json', manifest)
assert (OUT / 'evidence-manifest.json').stat().st_size <= 262144
print(json.dumps({'status': 'DESIGN_REVIEW_SEALED', 'source_pins_exact': 23,
                  'old_evidence_exact': 34, 'head_at_seal': head,
                  'reads': len(reads), 'own_output_files': len(outputs),
                  'manifest': identity(OUT / 'evidence-manifest.json'),
                  'report_md': identity(OUT / 'report.md'),
                  'report_json': identity(OUT / 'report.json'),
                  'formal': False, 'native': False, 'C02_done': False}, ensure_ascii=False))
