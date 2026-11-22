"""Read-only identities/metadata audit; this is NOT a product test driver."""
import base64
import hashlib
import json
import subprocess
from review import ROOT, OUT, PKG, identity, load, read, write

BASE = ROOT / 'podcast/review/system-completion-2026-10-24'
scope = load(PKG / 'source-scope-v2.json')
before = load(OUT / 'before.json')
head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
assert head == '971691f800e2b5c4cb8dc481cc950674c3032e4b'
extra = [
 'podcast/tools/promote-draft.mjs', 'podcast/tools/collect-candidate-financials.mjs',
 'podcast/tools/collect-candidate-financials.test.mjs',
 'podcast/tools/build-research-market-history.mjs', 'podcast/tools/collect-research-documents.mjs',
 'podcast/tools/collect-research-news.mjs', 'podcast/tools/lib/notion-recording-delivery.mjs',
 'podcast/tools/lib/notion-stdio-client.mjs', 'podcast/tools/lib/friday-companion-promotion.mjs',
 'podcast/tools/check-research-mainline-strategy.mjs',
 'podcast/data/strategy-evaluation/research-mainline-shadow-policy-v3.json',
 'podcast/data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json',
 'podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json',
 'podcast/review/system-completion-2026-10-24/C04-C05-R4-pi-review/final-source-pins.json',
]
write('additional-read-pins.json', {
 'attribution': 'Additional read identities captured during review, not represented as task-start snapshots.',
 'files': {p: identity(ROOT / p) for p in extra},
})
old = load(BASE / 'C02-remaining-readonly/source-before.json')
historical = []
for path, expected in old['files'].items():
 result = subprocess.run(['git', 'show', old['head'] + ':' + path], cwd=ROOT, capture_output=True)
 historical.append({'path': path, 'historical_expected': expected,
  'historical_git_blob_available': result.returncode == 0,
  'historical_git_blob_exact': result.returncode == 0 and len(result.stdout) == expected['bytes'] and hashlib.sha256(result.stdout).hexdigest() == expected['sha256'],
  'current': identity(ROOT/path), 'current_equals_historical': all(identity(ROOT/path).get(k) == expected[k] for k in ('bytes','sha256'))})
assert len(historical) == 23
c04 = load(BASE / 'C04-C05-R4-pi-review/final-source-pins.json')
c04pins = []
for path, expected in c04['source10'].items():
 actual = identity(ROOT/path)
 exact = all(actual[k] == expected[k] for k in ('bytes','sha256'))
 assert exact, path
 c04pins.append({'path':path, 'current': actual, 'reviewed_current_exact': exact,
  'changed_in_accepted_nine': path != 'podcast/tools/check-cowork-brief.test.mjs'})
c14 = load(BASE / 'C14-R5-root-adoption/root-decision.json')
commit = load(BASE / 'C14-R5-root-adoption/adoption-commit.json')
assert commit['commit'] == head
assert subprocess.check_output(['git','rev-parse',head+'^{tree}'],cwd=ROOT,text=True).strip() == commit['tree']
all12 = []
for pin in c14['sourcePostPins']:
 actual = identity(ROOT/pin['path'])
 assert all(actual[k] == pin[k] for k in ('bytes','sha256'))
 all12.append({'path':pin['path'],**actual})
production = {x['path'] for x in scope['reference_source_pins']}
tests = set(scope['existing_direct_tests'])
c14paths = {x['path'] for x in all12}
execution = load(PKG/'truthful-metadata-boundary.execution.json')
for stream, expected in execution['streams'].items():
 actual = identity(PKG / ('truthful-metadata-boundary.' + stream))
 assert all(actual[k] == expected[k] for k in ('bytes','sha256'))
audit = load(ROOT/'podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json')
originals = []
for raw in audit['originals']:
 name = raw['id']
 if not isinstance(raw,dict) or 'raw_base64' not in raw: continue
 data = base64.b64decode(raw['raw_base64'], validate=True)
 assert len(data) == raw['body_bytes'] and hashlib.sha256(data).hexdigest() == raw['body_sha256']
 item = {'name':name,'decoded_bytes':len(data),'decoded_sha256':hashlib.sha256(data).hexdigest(),
         'metadata':{k:v for k,v in raw.items() if k != 'raw_base64'}}
 originals.append(item)
 if name == 'twse_detail':
  item['publication_date_field'] = json.loads(data)['date']
 if name == 'tpex_detail':
  item['publication_date_field'] = json.loads(data)['data']['date']
write('reference-verification.json', {
 'kind':'READONLY_REFERENCE_AND_METADATA_CHECK_NOT_PRODUCT_COVERAGE',
 'current_head':head, 'package_entry':identity(PKG/'review-package-v2.json'),
 'historical_23':historical,
 'historical_23_exact_git_blobs':sum(x['historical_git_blob_exact'] for x in historical),
 'historical_23_current_equal':sum(x['current_equals_historical'] for x in historical),
 'e498_41_all_original_blob_pins_exact':True,
 'e498_current_drift':[x['path'] for x in before['e498_source_pins'] if not x['exact_to_e498']],
 'C04_reviewed_source10_exact':c04pins,'C04_changed_nine_exact':sum(x['changed_in_accepted_nine'] for x in c04pins),
 'C14_current_12_exact':all12,'C14_adoption_commit':commit,
 'C14_production_intersection':sorted(production & c14paths),
 'C14_full_intersection':sorted((production|tests) & c14paths),
 'existing_direct_tests_count':len(tests),'existing_direct_tests_all_exist':all((ROOT/p).is_file() for p in tests),
 'truthful_boundary_original_execution':execution,'truthful_boundary_rerun':False,
 'decoded_official_audit_originals':originals,
 'graph':{'generation':'2026-10-07T03:37:38Z','root':'/home/chenkuichen/app/jcv-podcast',
          'tools_scope':'excluded; source fallback, no graph absence/completeness claims; no reindex'},
 'product_tests_run':0,'models_or_network_called':False,
 'own_audit_setup_failure':{'first_attempt_exit':1,'error':"AttributeError: 'list' object has no attribute 'items'",'cause':'review helper assumed originals map; corrected to original list; not product evidence'},
})
print(json.dumps({'head':head,'historical_23_blob_exact':sum(x['historical_git_blob_exact'] for x in historical),
 'historical_current_equal':sum(x['current_equals_historical'] for x in historical),
 'C04_nine_exact':True,'C14_12_exact':True,'C14_full_intersection':sorted((production|tests)&c14paths),
 'existing_33_tests_exist':all((ROOT/p).is_file() for p in tests)},ensure_ascii=False))
