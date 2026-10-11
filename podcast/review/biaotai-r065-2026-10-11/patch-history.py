from pathlib import Path
import subprocess,hashlib,json
root=Path('.')
original=subprocess.check_output(['git','show','HEAD:podcast/tools/scan_biaotai.py'])
expected='7eb53d3ebf1730d990b233fb951db3d5e319a3e1fe07dcd1e8b074cbdae67305'
if hashlib.sha256(original).hexdigest()!=expected:raise RuntimeError('historical scanner bytes drift')
archive=root/'data/scanner-sources/scan_biaotai-pre-r065.py';archive.parent.mkdir(parents=True,exist_ok=True);archive.write_bytes(original)
p=root/'tools/lib/biaotai-formal-provenance.mjs'
s=p.read_text();needle='  const scannerSha = sha256(scannerPath)\n'
replacement='''  // R065 preserves the pre-change source authority for already frozen R6 weeks.
  // Every other path still requires the current source or the original EP50
  // transition. This is an exact immutable source pin, never a wildcard hash.
  const frozenR6Source = path.join(path.dirname(path.dirname(scannerPath)),
    'data', 'scanner-sources', 'scan_biaotai-pre-r065.py')
  const preservedSourceSha = '7eb53d3ebf1730d990b233fb951db3d5e319a3e1fe07dcd1e8b074cbdae67305'
  const usePreservedR6Source = episodeNumber(expectedEpisode) <= 62
    && scan?.policy?.policy_version === 'q34-r6-2026-08-09'
    && scan?.metadata?.policy_version === 'q34-r6-2026-08-09'
  let scannerSha = sha256(scannerPath)
  if (usePreservedR6Source) {
    if (!fs.existsSync(frozenR6Source) || fs.lstatSync(frozenR6Source).isSymbolicLink()
        || sha256(frozenR6Source) !== preservedSourceSha) {
      throw new Error('R065 archived R6 scanner source 缺件／SHA drift')
    }
    scannerSha = preservedSourceSha
  }
'''
if s.count(needle)!=1:raise RuntimeError('patch anchor mismatch')
p.write_text(s.replace(needle,replacement,1))
