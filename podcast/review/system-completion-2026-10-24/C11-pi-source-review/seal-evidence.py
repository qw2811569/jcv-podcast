"""Seal generated review artifacts; never updates a source or original input."""
import datetime
import hashlib
import json
import pathlib
import subprocess

O = pathlib.Path(__file__).resolve().parent
C = pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r2-20261024')
A = pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
sha = lambda b: hashlib.sha256(b).hexdigest()
def pin(p):
    b = p.read_bytes()
    return {'path': str(p), 'bytes': len(b), 'sha256': sha(b)}
before = json.loads((O / 'pins-before.json').read_text())
for x in before:
    assert pin(pathlib.Path(x['path'])) == x
summary = json.loads((O / 'summary.json').read_text())
final = []
for x in summary['sourcePins']:
    p = C / x['path']; b = p.read_bytes()
    row = {**pin(p), 'gitBlob': hashlib.sha1(b'blob ' + str(len(b)).encode() + b'\0' + b).hexdigest()}
    assert row['bytes'] == x['bytes'] and row['sha256'] == x['sha256'] and row['gitBlob'] == x['gitBlob']
    final.append(row)
snapshot = {
    'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'source': final,
    'exactFrozenPinsStillUnchanged': True,
    'protectedInputsStillExact': len(before),
    'candidateHead': subprocess.check_output(['git','-C',str(C),'rev-parse','HEAD'],text=True).strip(),
    'acceptedHead': subprocess.check_output(['git','-C',str(A),'rev-parse','HEAD'],text=True).strip(),
}
(O / 'final-source-pins.json').write_text(json.dumps(snapshot,indent=2)+'\n')
excluded = {'evidence-manifest.json'}
files = []
for p in sorted(O.rglob('*')):
    if p.is_file() and p.name not in excluded:
        x = pin(p); x['path'] = str(p.relative_to(O)); files.append(x)
manifest = {
    'schema': 'c11-pixel-r2-pi-source-evidence-manifest/v1',
    'at': snapshot['at'],
    'verdict': 'REJECT',
    'sourcePins': final,
    'protectedInputPinLists': [pin(O / 'pins-before.json'), pin(O / 'pins-after.json')],
    'protectedOriginalCount': len(before),
    'protectedOriginalsExactBeforeAfterAndFinal': True,
    'freshSourceSnapshot': 'final-source-pins.json',
    'files': files,
    'fileCount': len(files),
    'exclusions': ['evidence-manifest.json (no self hash)'],
    'localFileSetDigestAlgorithm': 'SHA256 of UTF-8 json.dumps(files, sort_keys=True, separators=(comma,colon)); files sorted by full path; relative POSIX path, bytes, sha256 rows',
    'localFileSetSha256': sha(json.dumps(files,sort_keys=True,separators=(',',':')).encode()),
    'execution': {
        'diagnosticCommand': '/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node diagnostic.mjs > diagnostic.stdout 2> diagnostic.stderr',
        'diagnosticExit': 0,
        'auditCommand': 'python3 review-audit.py > review-audit.stdout 2> review-audit.stderr',
        'auditExit': 0,
        'originalRegisteredTestsRun': 0,
        'full153Rerun': False,
        'freshObservations': 13,
        'freshCountsNotAddedToExisting153': True,
        'noNewModelsOrSourceEdits': True,
        'syntheticReceiptsOnlyInsideThisDirectory': True,
    },
}
(O / 'evidence-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'sourceUnchanged':True,'protectedInputsUnchanged':len(before),'manifestFiles':len(files),'localFileSetSha256':manifest['localFileSetSha256']},indent=2))
