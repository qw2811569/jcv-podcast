#!/usr/bin/env python3
"""Root metadata-only: exact CI receiver raw exclusion and staged allowlist."""
import argparse,hashlib,importlib.util,json,os,stat
from pathlib import Path
HERE=Path(__file__).resolve().parent
p=argparse.ArgumentParser(allow_abbrev=False)
p.add_argument('--manifest',required=True);p.add_argument('--manifest-sha256',required=True);p.add_argument('--dependency-ref',required=True);p.add_argument('--stage-check',action='store_true')
a=p.parse_args()
spec=importlib.util.spec_from_file_location('capture_metadata_v2',HERE/'node-source-capture-v2.py');c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
assert c.sha((HERE/'node-source-capture-v2.py').read_bytes())=='73c6155703cb592c1be8ffb2ba8ffe983f1857b36a4cf6652cc7d4ece623125a'
raw,_=c.read(a.manifest);assert c.sha(raw)==a.manifest_sha256
v=c.load(raw);assert set(v)=={'unit','source_paths','dev_tests','final_tests','engine'}
assert v['unit']=='podcast/review/system-completion-2026-10-26/desktop-ready/product-results/desktop-ci-proof-consumer-recovery'
assert v['dev_tests']==v['final_tests']==['podcast/tools/test-desktop-ci-contracts.test.mjs']
conf={'unit':v['unit'],'dependency_ref':a.dependency_ref,'source_owner_paths':['podcast/tools/test-desktop-ci-contracts.mjs','podcast/tools/test-desktop-ci-contracts.test.mjs'],'max_dev':4,'outbound_limit_bytes':16000000}
if a.stage_check:
 gate=c.raw_gate(conf);staged=c.staged(conf)
 for path in staged['cached_paths']:
  entry=c.git('ls-files','--stage','-z','--',path).rstrip(b'\0').split(b'\t');mode,blob,slot=entry[0].split();assert slot==b'0'and mode in(b'100644',b'100755');assert c.git('cat-file','blob',blob.decode())==c.read(path)[0]
 print(json.dumps({'status':'CACHED_ALLOWLIST_AND_SIZE_PASS_ONLY','gate':gate,'staged':staged,'source_accepted':False,'suite_executions':0}));raise SystemExit(0)
assert not c.git('ls-files','--cached','-z','--',v['unit']+'/raw/')
assert not c.git('ls-tree','-r','--name-only','-z',a.dependency_ref,'--',v['unit']+'/raw/')
target=Path(c.git('rev-parse','--git-path','info/exclude').decode().strip());assert not target.is_symlink();fd=os.open(target,os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600)
with os.fdopen(fd,'r+b')as f:
 assert stat.S_ISREG(os.fstat(f.fileno()).st_mode);before=f.read();rule=('/'+v['unit']+'/raw/').encode()
 if rule not in before.splitlines():f.write((b''if not before or before.endswith(b'\n')else b'\n')+rule+b'\n');f.flush();os.fsync(f.fileno())
 f.seek(0);after=f.read()
print(json.dumps({'status':'ROOT_CI_V1_RAW_EXCLUDE_READY','gate':c.raw_gate(conf),'before_sha256':c.sha(before),'after_sha256':c.sha(after),'suite_executions':0,'refs_index_written':False}))
