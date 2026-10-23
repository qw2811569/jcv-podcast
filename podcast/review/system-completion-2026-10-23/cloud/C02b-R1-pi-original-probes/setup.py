import pathlib,json,hashlib,re,base64
W=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023')
H=pathlib.Path(__file__).parent
H.chmod(0o700)
S=H/'sandbox'
recovery=json.loads((W/'podcast/review/system-completion-2026-10-23/cloud/C02b-R1-recovery.json').read_text())
for item in recovery['files']:
    b=(W/item['path']).read_bytes()
    assert len(b)==item['bytes'] and hashlib.sha256(b).hexdigest()==item['sha256'],item['path']
(H/'source-before.json').write_text(json.dumps(recovery,indent=2))
copied={}
def copy(rel):
    if rel in copied:return
    b=(W/rel).read_bytes();copied[rel]=hashlib.sha256(b).hexdigest()
    out=S/rel;out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(b)
    text=b.decode()
    specs=re.findall(r'''(?:from\s*|import\s*\(\s*|import\s*)['"]([^'"]+)['"]''',text)
    for spec in specs:
        if spec.startswith('.'):
            dep=(W/rel).parent/spec
            copy(str(dep.resolve().relative_to(W)))
for rel in ['podcast/tools/prepare-research-mainline-calendar.mjs','podcast/tools/lib/market-closure.mjs','podcast/tools/lib/editorial-intake.mjs']:
    copy(rel)
(H/'copied-source-shas.json').write_text(json.dumps(copied,indent=2))
main=pathlib.Path('/home/chenkuichen/app/jcv-podcast/podcast/review/system-completion-2026-10-23')
audit=(main/'cloud/closure-authority-audit.json').read_bytes()
(H/'audit.json').write_bytes(audit)
packet=json.loads((main/'ep66-source-readback.json').read_text())
receipts={}
for f in packet['files']:
    if not f.get('base64'):continue
    b=base64.b64decode(f['base64']);assert hashlib.sha256(b).hexdigest()==f['sha256'] and len(b)==f['bytes']
    out=H/'packet'/f['path'];out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(b)
    receipts[f['path']]={'path':f['path'],'bytes':len(b),'sha256':f['sha256']}
(H/'packet-receipts.json').write_text(json.dumps(receipts,indent=2))
print('7 source hashes exact; dependency-only exact copies',len(copied),'packet files',len(receipts))
