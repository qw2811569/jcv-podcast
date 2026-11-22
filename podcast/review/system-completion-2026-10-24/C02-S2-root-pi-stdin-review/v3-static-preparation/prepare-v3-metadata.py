#!/usr/bin/env python3
"""Root-authorized transport metadata only. Never calls main(), Pi, runtime, or session admission."""
import sys
sys.dont_write_bytecode = True
import ast, copy, datetime, difflib, hashlib, json
from pathlib import Path
from unittest.mock import patch

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
BASE = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-root-pi-stdin-review'
OUT = BASE / 'v3-static-preparation'
V2_SHA = '87990a294eae1b93f0e5d528b6bff1171908e36994d5e5a802712b882c0bd4a2'
PACKET_BASE = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved'
EXPECTED = {
 'V': (722926, 'c6f35f1294f65eefb2d3f63ff9ff82ef0b351ab8687b3478f3804d51706649fa'),
 'S-A': (704942, '8aa735d040ab3ce4d3a76814ef489d3899e491139ac581be9861d3178b94a68f'),
 'S-B': (927323, 'dc2ff7e3df393a1111f4375ac139b0c9fa5703ef44b865a7bd67c9f4c41002a2'),
 'S-C': (660908, '4158698da7c271696c78a2709a1f8e36a8e3503f05e0c48c57bed0f9218659ee'),
}
def sha(b): return hashlib.sha256(b).hexdigest()
def pin(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}
def put(p,b):
 p.parent.mkdir(parents=True,exist_ok=True)
 with p.open('xb') as f:f.write(b)
def js(v):return (json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode()
def replace_once(s,old,new,n=1):
 assert s.count(old)==n,(old,s.count(old),n)
 return s.replace(old,new)

old_paths=[p for p in BASE.rglob('*') if p.is_file() and
           (p.parent==BASE or p.relative_to(BASE).parts[0] in ['M','T','X'])]
before={str(p):pin(p) for p in old_paths}
v2=(BASE/'once-v2.py').read_bytes()
assert sha(v2)==V2_SHA
text=v2.decode()
map_text="""PACKET_ROOTS = MappingProxyType({
    'V': ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/V/actual-dispatch/controller/pi-owner-extra-review',
    'S-A': ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-A/actual-dispatch/controller/pi-owner-extra-review',
    'S-B': ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-B/actual-dispatch/controller/pi-owner-extra-review',
    'S-C': ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-C/actual-dispatch/controller/pi-owner-extra-review',
})"""
old_map="PACKETS = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch'"
replacements=[
 ('from datetime import datetime, timezone','from datetime import datetime, timezone\nfrom types import MappingProxyType',1),
 (old_map,map_text,1),
 ("BASE / 'once-v2.py'","BASE / 'once-v3.py'",2),
 ("def admit(owner):\n    need(Path(__file__).resolve() == BASE / 'once-v3.py', 'HELPER_WRONG_LOCATION')",
  "def admit(owner):\n    need(Path(__file__).resolve() == BASE / 'once-v3.py', 'HELPER_WRONG_LOCATION')\n    need(owner in PACKET_ROOTS, 'PACKET_OWNER_MISMATCH')",1),
 ("need(path.is_absolute() and path.is_relative_to(PACKETS / owner), 'PACKET_OWNER_MISMATCH')",
  "need(path.is_absolute() and path == PACKET_ROOTS[owner] / 'packet.md', 'PACKET_OWNER_MISMATCH')",1),
 ("parser.add_argument('owner', choices=['M', 'T', 'X'])",
  "parser.add_argument('owner', choices=list(PACKET_ROOTS))",1),
]
for old,new,n in replacements:text=replace_once(text,old,new,n)
reverse=text
for old,new,n in reversed(replacements):reverse=replace_once(reverse,new,old,n)
assert reverse.encode()==v2
v3=text.encode()
compile(v3,str(BASE/'once-v3.py'),'exec') # syntax only; no pycache and no module execution
t2,t3=ast.parse(v2),ast.parse(v3)
definitions2={n.name:n for n in t2.body if isinstance(n,(ast.FunctionDef,ast.ClassDef))}
definitions3={n.name:n for n in t3.body if isinstance(n,(ast.FunctionDef,ast.ClassDef))}
assert set(definitions2)==set(definitions3)
unchanged=[]
for name in definitions2:
 if name in ['admit','main']:continue
 a,b=ast.get_source_segment(v2.decode(),definitions2[name]),ast.get_source_segment(text,definitions3[name])
 assert a==b,name
 unchanged.append({'name':name,'bytes':len(a.encode()),'sha256':sha(a.encode()),'exact_v2_bytes':True})
put(BASE/'once-v3.py',v3)
diff=''.join(difflib.unified_diff(v2.decode().splitlines(True),text.splitlines(True),
 fromfile='once-v2.py@'+V2_SHA,tofile='once-v3.py@'+sha(v3),n=3)).encode()
put(OUT/'v2-to-v3-full-u3.diff',diff)

# Load definitions/constants under a non-main name, then execute only AST-cut admission prefix.
# All regular() reads below are a synthetic in-memory release/helper stub. No Root release/stdin is written.
ns={'__name__':'STATIC_TRANSPORT_FIXTURE_NOT_LIVE','__file__':str(BASE/'once-v3.py')}
exec(compile(v3,'<v3-static-definitions>','exec'),ns)
assert list(ns['PACKET_ROOTS'])==list(EXPECTED)
assert ns['BASE']==BASE and ns['SESSION_ID']=='05a23126-0698-47a3-a147-e0cd01493812'
assert ast.get_source_segment(v2.decode(),definitions2['main']).count("BASE / 'same05a-writer.lock'")==3
assert ast.get_source_segment(text,definitions3['main']).count("BASE / 'same05a-writer.lock'")==3
immutability=False
try:ns['PACKET_ROOTS']['V']=Path('/SYNTHETIC_FOREIGN')
except TypeError:immutability=True
assert immutability
prefix=copy.deepcopy(definitions3['admit'])
last=None
for i,node in enumerate(prefix.body):
 if isinstance(node,ast.Expr) and isinstance(node.value,ast.Call):
  call=node.value
  if call.args and 'path.is_absolute()' in ast.unparse(call.args[0]):last=i
assert last is not None
prefix.body=prefix.body[:last+1]+[ast.Return(value=ast.Name(id='path',ctx=ast.Load()))]
prefix.name='fixture_admit_path_prefix'
fixture_module=ast.fix_missing_locations(ast.Module(body=[prefix],type_ignores=[]))
exec(compile(fixture_module,'<AST-cut-v3-admission-prefix-NOT-LIVE>','exec'),ns)
fixture_records=[]
stub_calls=[]
selected={}
empty=sha(b'')
def stub_regular(path):
 stub_calls.append(str(path))
 if path==BASE/selected['owner']/'root-release.json':
  release={'schema':'C02-S2-root-pi-stdin-review-release/v1','decision':'ROOT_NAMED_RUN_ONCE',
           'owner':selected['owner'],'at_utc':'SYNTHETIC_FIXTURE_NOT_LIVE','helper_sha256':sha(v3),
           'packet':{'path':selected['packet'],'bytes':0,'sha256':empty},
           'actualstdin':{'bytes':0,'sha256':empty},'effective':{'bytes':0,'sha256':empty},
           'prefix':'SYNTHETIC','tail_marker':'SYNTHETIC','session_before':{'bytes':0,'sha256':empty},'timeout_seconds':1}
  return js(release),{'synthetic':True}
 if path==BASE/'once-v3.py':return v3,{'synthetic':True}
 raise AssertionError('PATH_FIXTURE_ESCAPED_BEFORE_PACKET_READ')
ns['regular']=stub_regular
def fixture(owner,packet,expected,label):
 selected.update(owner=owner,packet=str(packet));stub_calls.clear()
 outcome='ACCEPT_EXACT_PACKET_PATH'
 with patch.object(Path,'is_dir',return_value=True),patch.object(Path,'resolve',lambda self,strict=False:self):
  try:result=ns['fixture_admit_path_prefix'](owner)
  except ns['Held'] as exc:outcome=str(exc)
 assert outcome==expected,(owner,packet,outcome,expected)
 fixture_records.append({'label':label,'owner':owner,'packet':str(packet),'expected':expected,'observed':outcome,
                         'synthetic':True,'real_root_release_or_stdin_created':False,'Pi_or_session_called':False,
                         'stub_read_paths':list(stub_calls)})
whitelist=[]
for owner,(size,digest) in EXPECTED.items():
 path=PACKET_BASE/owner/'actual-dispatch/controller/pi-owner-extra-review/packet.md'
 assert ns['PACKET_ROOTS'][owner]/'packet.md'==path
 raw=path.read_bytes();assert len(raw)==size and sha(raw)==digest
 assert path.resolve(strict=True)==path and path.is_file() and not path.is_symlink()
 whitelist.append({'owner':owner,**pin(path),'physical_existing_readonly_path':True,'runtime_admission_not_run':True,
                   'namespace':str(BASE/owner)})
 fixture(owner,path,'ACCEPT_EXACT_PACKET_PATH','four-fixed-whitelist-path')
 for foreign in EXPECTED:
  if foreign!=owner:
   fixture(owner,ns['PACKET_ROOTS'][foreign]/'packet.md','PACKET_OWNER_MISMATCH','cross-owner-rejected')
 fixture(owner,path.parent/'other.md','PACKET_OWNER_MISMATCH','same-leaf-other-name-rejected')
 fixture(owner,path.parent/'nested/packet.md','PACKET_OWNER_MISMATCH','same-owner-arbitrary-subpath-rejected')
 fixture(owner,Path('packet.md'),'PACKET_OWNER_MISMATCH','relative-path-rejected')
for owner in ['M','T','X','UNKNOWN','../V','']:
 fixture(owner,ns['PACKET_ROOTS']['V']/'packet.md','PACKET_OWNER_MISMATCH','unknown-owner-rejected-before-release-read')
 assert not fixture_records[-1]['stub_read_paths']

after={str(p):pin(p) for p in old_paths}
assert before==after,'EXISTING_HELPER_OR_NEGATIVE_CHANGED'
facts={'schema':'C02-S2-root-pi-stdin-v3-static-preparation/v1','status':'STATIC_METADATA_ONLY_NOT_LIVE_NOT_RELEASED',
       'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'base_v2':pin(BASE/'once-v2.py'),
       'new_v3':pin(BASE/'once-v3.py'),'full_U3':pin(OUT/'v2-to-v3-full-u3.diff'),
       'syntax_compile_in_memory':True,'reversing_only_declared_substitutions_restores_v2_exactly':True,
       'unchanged_definitions':unchanged,'immutable_MAP_TypeError_observed':immutability,
       'shared_lock_exact_path':str(BASE/'same05a-writer.lock'),'owner_namespace':'BASE/<fixed owner>/',
       'four_packet_readonly_checks':whitelist,'synthetic_admit_prefix_fixtures':fixture_records,
       'fixture_boundary':'AST prefix ends immediately after exact packet-path guard; directory/resolve/release/helper reads are synthetic stubs. No packet/runtime/stdin/session admission or model was run.',
       'argv_flags_session_runtime_release_keys_hash_newuser_stop_retry_event_and_receipt_gates_unchanged':True,
       'Pi_calls':0,'model_calls':0,'Cloud_calls':0,'product_test_commands':0,'live_admit_calls':0,'main_calls':0,
       'Root_release_files_created':0,'actualstdin_files_created':0,'submit_sentinels_created_or_cleared':0,
       'existing_files_before':list(before.values()),'existing_files_after_exact':True}
put(OUT/'static-fixture-receipt.json',js(facts))
readme='''# once-v3 transport metadata — prepared, not released

只從已封 once-v2.py（35014B / 87990a294eae1b93f0e5d528b6bff1171908e36994d5e5a802712b882c0bd4a2）衍生。
變更僅 MappingProxyType immutable PACKET_ROOTS 的四個固定 review leaf、合法 owner V/S-A/S-B/S-C、exact packet.md gate，及兩處 helper filename→once-v3.py。
namespace仍 BASE/<owner>/，全票同用原 BASE/same05a-writer.lock。原 argv/05a session/0tools/noRetry/Root release/schema/SHA/newuser/stop/receipt gates 逐byte保留，沒有新模型/票/額度。

閱讀順序：v2-to-v3-full-u3.diff → once-v3.py → static-fixture-receipt.json → pins.json。
四票 packet 原件只讀核 existing physical path/bytes/SHA；合成案例只跑 AST-cut admit prefix，在 exact path guard 立刻返回。
directory/resolve/regular release/helper 均明示 in-memory stubs；4合法、12跨owner、12同owner任意路徑/相對路徑、6未知owner及map不可變案例不等於live admission、Pi完成、source接受或normal驗收。

0Pi/模型/Cloud/產品測試；未建Root release/actualstdin/owner namespace/submit marker，未碰舊once/v2/M/T/X負件或sentinel。
Root全文核最小diff與self pin後另具名run；本檔不授run，不自動讀session、清鎖或重試。
'''
put(OUT/'README.md',readme.encode())
pins={'schema':'C02-S2-root-pi-stdin-v3-preparation-pins/v1','status':'PREPARED_NOT_RELEASED_NOT_RUN',
      'files':[pin(x) for x in [BASE/'once-v3.py',OUT/'v2-to-v3-full-u3.diff',OUT/'static-fixture-receipt.json',OUT/'README.md',Path(__file__)]],
      'Pi_calls':0,'Root_release_created':False,'actualstdin_created':False}
put(OUT/'pins.json',js(pins))
print(json.dumps({'v3':pin(BASE/'once-v3.py'),'diff':pin(OUT/'v2-to-v3-full-u3.diff'),
                  'fixtures':len(fixture_records),'receipt':pin(OUT/'static-fixture-receipt.json'),
                  'pins':pin(OUT/'pins.json'),'existing_preserved':before==after,'Pi_calls':0},ensure_ascii=False))
