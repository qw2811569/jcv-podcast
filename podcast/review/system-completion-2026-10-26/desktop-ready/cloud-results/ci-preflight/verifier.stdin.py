from pathlib import Path
import hashlib,json,re,subprocess,sys
TARGET = '.github/workflows/podcast-desktop-preflight.yml'
EXPECTED = '2cf7b354cf26db509318425f0a5444d597ccc61e25c832e1a0ed21a45e95d1d5'
SEED = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
raw=Path(TARGET).read_bytes()
assert hashlib.sha256(raw).hexdigest()==EXPECTED, 'WORKFLOW_NOT_EXACT_ROOT_CONTRACT'
text=raw.decode('utf-8')
files=re.findall(r'^              (podcast/[^\s]+\.test\.mjs)$',text,re.M)
assert len(files)==12 and len(set(files))==12, 'NAMED_SUITE_NOT_CLOSED_12'
for name in files:
 assert Path(name).is_file(), 'MISSING_NAMED_TEST:'+name
 changed=subprocess.check_output(['git','show',SEED+':'+name])
 assert changed==Path(name).read_bytes(), 'TEST_CHANGED:'+name
PROTECTED = {'.github/workflows/podcast-ci.yml': 'fec9b0be246b8808be94f8a9ba7f917e09f3fa2f1a9735a205027bf41aa9cda5', '.github/workflows/friday-operator-ci.yml': '311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94', 'scripts/ci/p3-wake.py': 'a7add3d632396e9edfa25eae0f5a1e6288c15201f2afc55a7b3b5f564b681101', 'scripts/ci/p3-guest.py': '6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb', 'scripts/ci/jcv-p3-ci-runner.service': 'f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e', 'scripts/ci/p3-runner-readback.py': 'ce88ce65fec74cffc2364ae0cc4590bc1b9a7184cc958b3303acb859ee153679', 'podcast/tools/friday-ci-contract.test.mjs': '471df5f447347c482c9593e09490d22e754065640e0cae63bff360b84a274c65'}
for name,digest in PROTECTED.items():
 assert hashlib.sha256(Path(name).read_bytes()).hexdigest()==digest, 'PROTECTED_SOURCE_CHANGED:'+name
changed=subprocess.check_output(['git','diff','--name-only',SEED,'--','.github','scripts','podcast/tools','package.json','package-lock.json','deploy'],text=True).splitlines()
assert set(changed)<={TARGET}, 'PRODUCT_DIFF_OUTSIDE_ALLOWLIST:'+repr(changed)
print(json.dumps({'status':'PASS_EXACT_FIXED_WORKFLOW_STATIC_CONTRACT','workflow_sha256':EXPECTED,'named_files':len(files),'protected_files':len(PROTECTED),'python':sys.version,'product_diff_paths':changed,'scope':'STATIC_ONLY_NOT_YAML_PARSER_OR_HOSTED_OR_NATIVE_PROOF'},sort_keys=True))
