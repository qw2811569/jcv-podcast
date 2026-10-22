"""Synthetic documents through the real old/new review consumers; no authority."""
import datetime
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess

OUT = Path(__file__).resolve().parent
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
P = WT / 'scripts/friday-operator'
base = '066f92a94ce612acd79ced5db23e404276804f0d'
old_raw = subprocess.run(['git', 'show', base + ':scripts/friday-operator/native_trust.py'], cwd=WT, check=True, capture_output=True).stdout
old_path = OUT / 'local-launch-schema-old-trust.py'
if old_path.exists():
    assert old_path.read_bytes() == old_raw
else:
    old_path.write_bytes(old_raw)
spec = importlib.util.spec_from_file_location('root_probe_native_trust_fixtures', P / 'test_native_trust.py')
fixtures = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixtures)
old = fixtures.load('root_probe_old_native_trust', old_path)
rows = []
for schema_providers in ((), ('codex',), ('claude',), ('codex', 'claude')):
    for label, module in [('before-066f92a', old), ('after-R1-F4', fixtures.trust)]:
        case = fixtures.CompleteValidatorTests()
        case.setUp()
        try:
            reviews, digest = case.review_fixture()
            aggregate = json.loads(case.memory[reviews['aggregateRef']['path']])
            for i, pair in enumerate(aggregate['reviews']):
                if pair['provider'] in schema_providers:
                    launch = json.loads(case.memory[pair['launcher']['path']])
                    launch['schema'] = 'friday-operator-launcher/v1'
                    updated = case.ref(pair['provider'] + '.launcher', launch)
                    reviews['launcherRefs'][i] = updated
                    pair['launcher'] = updated
            reviews['aggregateRef'] = case.ref('aggregate', aggregate)
            saved = module._read_ref
            module._read_ref = fixtures.trust._read_ref
            try:
                module._verify_reviews(reviews, Path('/SYNTHETIC'), fixtures.contracts, {}, case.source, digest)
                result = {'accepted': True}
            except fixtures.operator.Refused as error:
                result = {'accepted': False, 'code': str(error)}
            finally:
                module._read_ref = saved
            rows.append({'source': label, 'legacySchemaProviders': list(schema_providers), **result})
        finally:
            case.tearDown()
receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'tier': 'SYNTHETIC_DOCUMENTS_REAL_VERIFY_REVIEWS_CONSUMER', 'beforeSourceSha256': hashlib.sha256(old_raw).hexdigest(), 'afterSourceSha256': hashlib.sha256((P / 'native_trust.py').read_bytes()).hexdigest(), 'legacySchema': 'friday-operator-launcher/v1', 'sourceOnly': True, 'nativeReleaseAuthority': False, 'rows': rows}
(OUT / 'local-launch-schema-after-R1-F4.json').write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps(receipt))
