"""Read-only evidence fingerprints; writes derived receipts only beside this file."""
import datetime
import hashlib
import json
import pathlib
import subprocess

root = pathlib.Path.cwd()
out = pathlib.Path(__file__).resolve().parent
E = 'podcast/review/ep66-recording-2026-10-23/'
S = 'podcast/review/system-completion-2026-10-23/'
T = 'podcast/tools/'
paths = ['AGENTS.md', 'INDEX.md', 'podcast/INDEX.md',
         'docs/superpowers/plans/2026-10-23-podcast-desktop-completion.md',
         'podcast/cowork-workflow.md', 'podcast/editorial-method.md',
         'podcast/EPISODE-PLAYBOOK.md', 'podcast/industry-map-roadmap.md',
         'podcast/data/industry-map-curriculum.json', 'podcast/data/industry-map-series-state.json']
paths += [S+x for x in ['requirements.md','requirements.json',
    'requirements-U33-U35-new-owner-instructions.json','requirements-U33-deferred.json',
    'ep66-source-readback-probe.py','ep66-source-readback-probe-r2.py',
    'claude/ep66-dispatch.json','claude/ep66-author-work-order.md','claude/ep66-author-R1-work-order.md',
    'cloud/C05-C06-consumer-bridges-work-order.md','cloud/C05-C06-R1-work-order.md',
    'cloud/C05-C06-R1-root-source-acceptance.json',
    'cloud/EP66-U30-prior-call-audit/audit.md','cloud/EP66-U30-prior-call-audit/audit.json',
    'cloud/EP66-U30-IG-Claude-readonly/result.md','cloud/EP66-U30-IG-Claude-readonly/result.json',
    'cloud/EP66-U30-public-readback/instagram-profile-chrome-interpretation-cleanup.json',
    'cloud/EP66-U35-DSX-technical-root-native.json']]
paths += [E+x for x in ['editorial-direction.md','research-codex.md','research-claude.md','prior-debt.md',
    'packet/source-manifest.json','sources/source-receipt.json','ep66-U35-root-content-acceptance.json',
    'recording-status.md','ep66/broadcast-script.md','ep66/EP66-口播稿.txt','ep66/candidate-review.md','ep66/sources.json',
    'packet/sources/formal-native/episode-registry.json','packet/sources/formal-native/ep64/published-calls.json',
    'packet/sources/formal-native/ep64/frozen-calls.json','packet/sources/formal-native/ep64/forecast-contracts.json']]
paths += [T+x for x in ['collect-research-news.mjs','lib/research-news-sources.mjs','prepare-cowork-materials.mjs',
    'build-cowork-brief.mjs','run-cowork-handoff.mjs','run-podcast-author-job.mjs','public-release-context.py',
    'check-recording-ready.mjs','lib/recording-ready-check.mjs','lib/recording-authoring-commands.mjs',
    'lib/friday-fixed-units.mjs','lib/podcast-author-context.mjs','lib/episode-contract.mjs',
    'episode-types.json','check-cowork-staged.mjs','check-editorial-intake.mjs','run-podcast-delivery-job.mjs','scan_biaotai.py']]
now = datetime.datetime.now(datetime.timezone.utc).isoformat()
def pin(data):
    return {'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
rows=[]
for p in paths:
    f=root/p
    if f.is_file():
        b=f.read_bytes()
        rows.append({'path':p,**pin(b),'lines':len(b.splitlines()),'read_at':now})
    else:
        rows.append({'path':p,'available':False,'scope':'exact path only; no global absence claim'})
old='92401742b1d5d83d8e74c8238ddb2988935ffa56'
oldpath=E+'ep66/broadcast-script.md'
b=subprocess.check_output(['git','show',old+':'+oldpath])
manifest=json.loads((root/E/'packet/source-manifest.json').read_text())
filepaths=[r.get('path') for r in manifest['files']]
selected=[]
for i,r in enumerate(manifest['files']):
    if r.get('path') in ['episode-registry.json','ep64/published-calls.json','ep64/frozen-calls.json',
                         'ep64/forecast-contracts.json','ep64/research-mainline-shadow-issuance.json']:
        selected.append({'pointer':f'/files/{i}',**{k:r[k] for k in ['origin','path','packet_path','bytes','sha256'] if k in r}})
receipt={
 'schema':'p3-u33-pi-readonly-evidence/v1','captured_at':now,
 'head':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
 'physical_cwd':str(root.resolve()),'thread_id':None,
 'graph':{'project':'jcv-podcast-temp-review','generation':'2026-10-07T03:37:38Z',
          'scope':'podcast/tools','status':'excluded/not_tracked','fallback':'targeted source reads; no heavy index'},
 'shared_context':{'status':'PASS','revision':84,'state_sha256':'a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0',
                   'boundary':'original CLI observation in this thread; no new VM operations'},
 'source_pins':rows,
 'git_source':{'commit':old,'path':oldpath,**pin(b),'lines':len(b.splitlines()),'read_at':now},
 'packet_projection':{'manifest_path':E+'packet/source-manifest.json','file_count':len(manifest['files']),
    'gap_count':len(manifest['gaps']),'selected_source_pointers':selected,
    'scope':'Only /files names checked for omissions; raw payloads not copied or rescanned',
    'research_news_paths':[p for p in filepaths if 'research-news' in p],
    'curriculum_paths':[p for p in filepaths if any(s in p for s in ['industry-map-roadmap','industry-map-curriculum','industry-map-series-state'])],
    'brief_or_freeze_paths':[p for p in filepaths if any(s in p for s in ['brief.research','brief.writing','source-freeze'])],
    'publication_confirmation_paths':[p for p in filepaths if 'publication-confirmations' in p]},
 'not_retained_exact_path':[S+'cloud/EP66-U32-GTC-pi-research/dsx-official-visible-text.md'],
 'probe':{'argv':['node',str(out.relative_to(root)/'probe.mjs')],'cwd':str(root),'exit':int((out/'probe.exit').read_text()),
          'stdout':pin((out/'probe.stdout').read_bytes()),'stderr':pin((out/'probe.stderr').read_bytes()),
          'boundary':'true Friday helper only; synthetic board/events; no full brief or gate claim'},
 'product_modified_by_this_investigation':False,
 'preservation_limit':'No repository-wide before snapshot; do not attribute concurrent owner writes to this Pi.'}
(out/'source-receipts.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
artifacts=[]
for f in sorted(out.iterdir()):
    if f.is_file() and f.name!='artifact-manifest.json': artifacts.append({'path':str(f.relative_to(root)),**pin(f.read_bytes())})
total=sum(x['bytes'] for x in artifacts)
result={'schema':'p3-u33-pi-artifacts/v1','at':now,'files':artifacts,'bytes_excluding_this_manifest':total,
        'cap_bytes':98304,'note':'Manifest itself excluded from self hash; entire directory must remain <=96KiB.'}
encoded=json.dumps(result,ensure_ascii=False,indent=2)+'\n'
assert total+len(encoded.encode())<=98304
(out/'artifact-manifest.json').write_text(encoded)
print(json.dumps({'report':next(r for r in artifacts if r['path'].endswith('/report.md')),
                  'total_bytes':total+len(encoded.encode()),'thread_id':None},ensure_ascii=False))
