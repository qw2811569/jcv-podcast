import json,hashlib,subprocess
from pathlib import Path
root=Path('..').resolve();out=Path('review/biaotai-r065-2026-10-11')
files=['package.json','podcast/tools/run-slot.test.mjs','podcast/data/biaotai-policy-q34-r7-2026-10-11.json','podcast/data/biaotai-seat-policy-q2-r2-2026-10-11.json','podcast/tools/scan_biaotai.py','podcast/tools/check-biaotai-scan-capability.mjs','podcast/tools/preflight-new-call.mjs','podcast/tools/preflight-new-call.test.mjs','podcast/tools/prepare-friday-release.mjs','podcast/tools/q3-confirmation-shadow.mjs','podcast/tools/run-slot.mjs','podcast/tools/selection-validation.mjs','podcast/tools/lib/biaotai-seat-policy.mjs','podcast/tools/lib/biaotai-seat-policy.test.mjs','podcast/tools/biaotai-legacy-comparison.mjs','podcast/tools/biaotai-legacy-comparison.test.mjs','podcast/tools/demo-biaotai-r065.py','podcast/tests/test_biaotai_r065.py','podcast/tools/lib/biaotai-formal-provenance.mjs','podcast/tools/lib/biaotai-formal-provenance.test.mjs','podcast/tools/lib/biaotai-scanner-history.test.mjs','podcast/data/scanner-sources/scan_biaotai-pre-r065.py']
manifest={f:hashlib.sha256((root/f).read_bytes()).hexdigest() for f in files}
(out/'candidate.sha256').write_text(''.join(f'{h}  {f}\n' for f,h in manifest.items()))
(out/'candidate-files.json').write_text(json.dumps(manifest,indent=2)+'\n')
diff=[]
for f in files:
 tracked=subprocess.run(['git','ls-files','--error-unmatch',f],cwd=root,capture_output=True).returncode==0
 cmd=['git','diff','--',f] if tracked else ['git','diff','--no-index','/dev/null',str(root/f)]
 result=subprocess.run(cmd,cwd=root,capture_output=True,text=True)
 diff.append(result.stdout)
(out/'candidate.diff').write_text(''.join(diff))
vm=json.loads((root/'deploy/vm-runtime-manifest.json').read_text());included={r['path'] for r in vm['files']}
report={'changed_manifest_entries':[f for f in files if f in included],'new_runtime_dependencies_not_in_manifest':[f for f in files if f not in included and ('/data/' in f or ('/tools/' in f and '.test.' not in f))],'manifest_modified':False}
(out/'runtime-manifest-impact.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False,indent=2))
