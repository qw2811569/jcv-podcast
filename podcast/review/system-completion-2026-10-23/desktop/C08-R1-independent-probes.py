import base64
import copy
import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
TREE = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023')
TOOLS = TREE / 'podcast/tools'
OUT = TREE / 'podcast/review/system-completion-2026-10-23/desktop'
BASE_FLOW = Path('/tmp/p3-c08-independent-qqmbx_hf/base-code/podcast/tools/ep65-flow.mjs')
FLOW = TOOLS / 'ep65-flow.mjs'
PROOF = TOOLS / 'ep65-package-proof.py'
EXPORT = TOOLS / 'comparison-data-export.py'
BASE_SHA = 'df24e6081ab7c96b20212c13f702d4dd4ec4161d962ae2e4221ef78e779a2afe'
SCRATCH = Path(tempfile.mkdtemp(prefix='p3-c08-r1-independent-'))
ENV = dict(os.environ, PYTHONDONTWRITEBYTECODE='1')
RESULT = dict(schema='p3-c08-r1-independent-review/v1', at=datetime.datetime.now(datetime.timezone.utc).isoformat(),
              cloud_task='task_e_6adaef7472c083238370490e98734992',
              base='e1de7dc2ded226d73e70e4aea85af819bfd2295f', integration_root=str(TREE),
              scratch=str(SCRATCH), fixture_boundary='SYNTHETIC_TEST_ONLY_NOT_LIVE; real local exporter/parser/flow CLI; no authenticated native capture performed',
              group_count=2, groups=[], commands=[], code_changes_by_reviewer=False,
              full_ci=False, model_calls=0, external_writes=0, formal=False, stage_commit_push=False)


def sha(b): return hashlib.sha256(b).hexdigest()
def enc(v): return json.dumps(v, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode()
def obj(path): return json.loads(path.read_bytes())
def put(root, name, value):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(value if isinstance(value, bytes) else enc(value))
    return path
def pin(path):
    b = path.read_bytes()
    return dict(path=str(path), bytes=len(b), sha256=sha(b))
def run(label, argv, extra_env=None):
    env = dict(ENV)
    env.update(extra_env or {})
    start = datetime.datetime.now(datetime.timezone.utc).isoformat()
    process = subprocess.run([str(a) for a in argv], cwd=TREE, env=env, capture_output=True, timeout=40)
    row = dict(label=label, argv=[str(a) for a in argv], started_at=start,
               exit=process.returncode, stdout=process.stdout.decode(), stderr=process.stderr.decode())
    if extra_env:
        row['fixture_env'] = extra_env
    RESULT['commands'].append(row)
    print(json.dumps(dict(label=label, exit=row['exit'], stdout_bytes=len(process.stdout)), ensure_ascii=False), flush=True)
    return row
def parsed(row):
    try: return json.loads(row['stdout'])
    except ValueError: return None
def inventory(root):
    rows = []
    for p in sorted(root.rglob('*')):
        st = p.lstat()
        row = dict(path=p.relative_to(root).as_posix(), mode=oct(stat.S_IMODE(st.st_mode)), dev=st.st_dev, inode=st.st_ino)
        if stat.S_ISLNK(st.st_mode): row.update(type='symlink', target=os.readlink(p))
        elif stat.S_ISDIR(st.st_mode): row.update(type='directory')
        elif stat.S_ISREG(st.st_mode): row.update(type='file', bytes=st.st_size, sha256=sha(p.read_bytes()))
        else: row.update(type='other')
        rows.append(row)
    return rows
def changes(before, after):
    a, b = [{row['path']: row for row in rows} for rows in (before, after)]
    return [dict(path=k, before=a.get(k), after=b.get(k)) for k in sorted(a.keys() | b.keys()) if a.get(k) != b.get(k)]
def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
def proof_cli(label, root, package_sha):
    return run(label, ['python3', PROOF, '--root', root, '--expected-sha', package_sha])
def flow_cli(label, root, operation='status', flow=FLOW, **opts):
    argv = ['node', flow, operation, '--root', root]
    for name, value in opts.items(): argv.extend(['--' + name.replace('_', '-'), str(value)])
    return run(label, argv)


recovery_path = TREE / 'podcast/review/system-completion-2026-10-23/cloud/C08-R1-recovery.json'
recovery = obj(recovery_path)
sources = [TREE / row['path'] for row in recovery['files']]
sources += [TOOLS / name for name in ['ep65-package-proof.test.py', 'ep65-app-receive.mjs', 'ep65-app-intake.py', 'ep65-candidate-consumer.mjs', 'ep65-writer-lock.mjs']]
sources += [TREE / 'podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-export.py', recovery_path]
sources += [OUT / n for n in ['C08-independent-review.md', 'C08-independent-review.json', 'storage-reclamation-receipt.md', 'storage-reclamation-receipt.json']]
sources += [TOOLS / n for n in ['report-podcast-production-cost.mjs', 'report-podcast-production-cost.test.mjs', 'lib/production-cost-evidence.mjs']]
RESULT['source_before'] = [pin(path) for path in sources]
assert all(pin(TREE / row['path']) == dict(path=str(TREE / row['path']), bytes=row['bytes'], sha256=row['sha256']) for row in recovery['files'])
RESULT['candidate_exact_recovery_hashes_match'] = True
assert sha(BASE_FLOW.read_bytes()) == BASE_SHA
RESULT['baseline_flow'] = dict(path=str(BASE_FLOW), sha256=BASE_SHA, git_base=RESULT['base'], matches_pre_C08_f4592733=True)
v1 = module('c08_r1_v1_fixture', TOOLS / 'ep65-package-proof.test.py')


# Group 1: exact legacy regression plus dangling entry mutation boundary.
group1 = dict(id='G1_LEGACY_READONLY_AND_DANGLING_MARKER', variants=[], marker_cases=[])
RESULT['groups'].append(group1)
seed = SCRATCH / 'v1-frozen-seed'
_, v1sha = v1.build_run(seed, extra={'evidence/source.txt': b'SYNTHETIC_TEST_ONLY_NOT_LIVE'})
group1['original_v1_proof'] = proof_cli('G1-v1-proof-control', seed, v1sha)
assert group1['original_v1_proof']['exit'] == 0
for name, flow in [('base', BASE_FLOW), ('candidate_R1', FLOW)]:
    root = SCRATCH / 'g1-advance' / name
    shutil.copytree(seed, root / 'package')
    registry = obj(root / 'package/sources/episode-registry.json')
    put(root, 'episode-registry.json', registry)
    init = flow_cli('G1-' + name + '-init', root, 'init', flow=flow, package_directory=root / 'package', package_sha=v1sha, skill_sha=sha(b'skill'))
    assert init['exit'] == 0, init
    put(root, 'ep65/recording-binding.json', {'SYNTHETIC_TEST_ONLY_NOT_LIVE': True})
    before_recorded = inventory(root)
    recorded = flow_cli('G1-' + name + '-recorded-status', root, flow=flow)
    recorded_change = changes(before_recorded, inventory(root))
    registry['episodes']['ep65']['status'] = 'published'
    registry['episodes']['ep66'] = dict(air_date='2026-10-23', slot_type='fri', status='in_production')
    registry['active_episode'] = 'ep66'
    put(root, 'episode-registry.json', registry)
    before = inventory(root)
    advanced = flow_cli('G1-' + name + '-advanced-status', root, flow=flow)
    after = inventory(root)
    group1['variants'].append(dict(name=name, root=str(root), init=init, recorded_status=recorded,
        recorded_status_changed_paths=recorded_change, advanced_status=advanced,
        advanced_status_changed_paths=changes(before, after), package_manifest=pin(root / 'package/manifest.json'),
        frozen_registry=pin(root / 'package/sources/episode-registry.json'), live_registry=pin(root / 'episode-registry.json')))

candidate_maker = SCRATCH / 'make-candidate.mjs'
candidate_maker.write_text("""import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { pathToFileURL } from 'node:url';
const [flow,root,packageSha]=process.argv.slice(2);const {candidateSubject}=await import(pathToFileURL(flow));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');const dir=path.join(root,'intake/B/0');fs.mkdirSync(dir,{recursive:true});
const values={'broadcast-script.md':'SYNTHETIC_TEST_ONLY_NOT_LIVE 原稿','title-and-description.md':'## 推薦標題\\nEP.65 合成測試\\n## 節目描述\\n獨立反測','candidate-review.md':'SYNTHETIC_TEST_ONLY_NOT_LIVE 自審'};
const files=Object.entries(values).map(([name,text])=>{fs.writeFileSync(path.join(dir,name),text);return {path:name,bytes:Buffer.byteLength(text),sha256:sha(text)}}).sort((a,b)=>a.path<b.path?-1:1);
const m={schema:'jcv-ep65-app-intake/1',episode:'ep65',candidate:'B',revision:0,package_sha256:packageSha,skill_zip_sha256:sha('skill'),parent_subject_sha256:null,files,provenance:'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED'};
const original=JSON.stringify({...m,schema:'jcv-ep65-app-submission/1',author_platform:'Claude app'});fs.writeFileSync(path.join(dir,'submission.json'),original);
Object.assign(m,{submission_sha256:sha(original),status:'RECEIVED_UNREVIEWED',recording_ready:false,publication_allowed:false});m.subject_sha256=candidateSubject(m);fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(m));console.log(JSON.stringify({manifest:path.join(dir,'manifest.json'),subject:m.subject_sha256}));
""")
http_probe = SCRATCH / 'http-request.mjs'
http_probe.write_text("""import {pathToFileURL} from 'node:url';const [flow,root,ep,operation]=process.argv.slice(2);const {handleRequest}=await import(pathToFileURL(flow));const out=await handleRequest({root,trustedActor:'fixture-owner',request:{version:1,episode:Number(ep),operation,actor:'fixture-owner',input:{idempotencyKey:'SYNTHETIC_TEST_ONLY_NOT_LIVE'}}});console.log(JSON.stringify(out));if(!out.ok)process.exitCode=2;""")
for marker_rel, operation in [
    ('ep65/cowork/recording-completed.json', 'cli_register'),
    ('ep65/recording-binding.json', 'http_receive'),
    ('ep65/cowork/.session-lock', 'http_checks'),
]:
    root = SCRATCH / 'g1-dangling' / operation
    shutil.copytree(seed, root / 'package')
    put(root, 'episode-registry.json', (root / 'package/sources/episode-registry.json').read_bytes())
    init = flow_cli('G1-' + operation + '-init', root, 'init', package_directory=root / 'package', package_sha=v1sha, skill_sha=sha(b'skill'))
    assert init['exit'] == 0, init
    made = run('G1-' + operation + '-make-candidate', ['node', candidate_maker, FLOW, root, v1sha])
    assert made['exit'] == 0
    marker = root / marker_rel
    marker.parent.mkdir(exist_ok=True, parents=True)
    marker.symlink_to(root / 'SYNTHETIC-missing-target')
    before_status = inventory(root)
    readable = flow_cli('G1-' + operation + '-marker-readonly', root)
    status_changes = changes(before_status, inventory(root))
    before = inventory(root)
    if operation == 'cli_register':
        result = flow_cli('G1-' + operation + '-guarded-mutation', root, 'register', candidate=parsed(made)['manifest'])
    else:
        op = 'receive_app_candidate' if operation == 'http_receive' else 'run_checks'
        result = run('G1-' + operation + '-guarded-mutation', ['node', http_probe, FLOW, root, '65', op])
    after = inventory(root)
    state = obj(root / 'data/ep65-flow/state.json')
    group1['marker_cases'].append(dict(operation=operation, root=str(root), marker=marker_rel,
        marker_target=os.readlink(marker), marker_still_dangling=marker.is_symlink() and not marker.exists(),
        readonly=readable, readonly_changed_paths=status_changes, mutation=result,
        changed_paths=changes(before, after), business_state_empty=state['candidates'] == {} and state['histories'] == {'A': [], 'B': []}))


# Group 2: real v2 exporter -> public proof CLI -> real flow and coherent forgery.
group2 = dict(id='G2_REAL_EXPORT_V2_PROOF_FLOW_AND_TRUST', slots=[], raw_tamper_cases=[])
RESULT['groups'].append(group2)
template = EXPORT.read_bytes()
def seal_v2(root, native, source_blobs, exporter=template, native_bytes=None):
    rows=[]
    for name, data in sorted(source_blobs.items()):
        put(root, 'sources/' + name, data)
        rows.append(dict(path=name, bytes=len(data), sha256=sha(data)))
    contract=native['episode_contract'];index=sha(enc(rows))
    mb=enc(dict(schema_version='podcast-comparison-frozen-export/v2', frozen=True, status='FROZEN_EXACT_EXPORT',
                episode=contract['episode'], air_date=contract['air_date'], slot_type=contract['slot'],
                episode_contract=contract, source_identity=native['source_identity'], repo=native['repo'], shared_context=native['shared_context'], files=rows))
    put(root,'manifest.json',mb);put(root,'export-source.py',exporter)
    nb=native_bytes if native_bytes is not None else enc(native)
    assert json.loads(nb)==native
    put(root,'native.json',nb)
    tb=enc(dict(exitCode=0,closedObserved=True,sourceSha256=sha(exporter),outputBytes=len(nb),fixture_scope='SYNTHETIC_TEST_ONLY_NOT_LIVE'))
    put(root,'native-transport.json',tb)
    cb=enc(dict(schema='podcast-comparison-chunk/v2',index_sha256=index,sequence=0,data_hex=b''.join(source_blobs[r['path']] for r in rows).hex()))
    put(root,'chunks/0000.json',cb)
    final=enc(dict(schema='podcast-comparison-final/v2',index_sha256=index,status='SOURCE_RECHECKED'));put(root,'final.json',final)
    proof=dict(schema='podcast-comparison-native-proof/v2',template_sha256=sha(template),exporter_sha256=sha(exporter),native_sha256=sha(nb),transport_sha256=sha(tb),index_sha256=index,
               chunks=[dict(path='chunks/0000.json',bytes=len(cb),sha256=sha(cb))],final=dict(path='final.json',bytes=len(final),sha256=sha(final)))
    put(root,'source-manifest.json',proof)
    return sha(mb)

for ep, date, slot in [('ep67','2026-10-28','wed'),('ep68','2026-10-30','fri')]:
    native_root = SCRATCH / 'g2-native-fixture' / ep
    source_name='evidence/' + ep + '-raw.txt'
    data=b'SYNTHETIC_TEST_ONLY_NOT_LIVE original research source\n'
    research_pack=f'{ep}/cowork/staged/research-pack.md'
    reg=dict(active_episode=ep,episodes={ep:dict(air_date=date,slot_type=slot,status='in_production')})
    put(native_root,'episode-registry.json',reg);put(native_root,source_name,data);put(native_root,research_pack,b'SYNTHETIC_TEST_ONLY_NOT_LIVE research pack\n')
    required=[dict(role='synthetic_source',path=source_name,bytes=len(data),sha256=sha(data))]
    for phase in ('research','writing'):
        put(native_root,f'{ep}/cowork/brief.{phase}.json',dict(schema_version='cowork-brief/v1',episode=ep,air_date=date,slot_type=slot,phase=phase,required_inputs=required,input_dispositions={}))
    research_sha=sha((native_root/f'{ep}/cowork/brief.research.json').read_bytes())
    put(native_root,f'{ep}/cowork/source-freeze.json',dict(schema_version='podcast-source-freeze/v1',episode=ep,air_date=date,brief_research_sha256=research_sha,input_refs=required))
    put(native_root,f'{ep}/cowork/method-snapshots/manifest.json',dict(schema_version='podcast-bound-method-snapshots/v1',episode=ep,brief_sha256=research_sha,inputs=[]))
    request=dict(episode=ep,shared_context=dict(status='PASS',revision=84,state_sha256='a'*64),
                 source_identity=dict(instance='fixture-instance',project='fixture-project',owner='fixture-owner',host='fixture.invalid'),
                 repo=dict(origin='https://github.com/qw2811569/jcv-podcast.git',physical_root=str(native_root),head='1'*40))
    native_tree_before=inventory(native_root)
    capture=run('G2-' + ep + '-actual-exporter', ['python3', EXPORT],dict(PODCAST_NATIVE_ROOT=str(native_root),COMPARISON_EXPORT_REQUEST=enc(request).decode()))
    assert capture['exit']==0,capture
    native=parsed(capture)
    blobs={row['path']:base64.b64decode(row['data'],validate=True) for row in native['files']}
    root=SCRATCH/'g2-flow'/ep
    package=root/'package'
    package_sha=seal_v2(package,native,blobs,native_bytes=capture['stdout'].encode())
    verified=proof_cli('G2-'+ep+'-proof-control',package,package_sha)
    assert verified['exit']==0,verified
    put(root,'episode-registry.json',blobs['episode-registry.json'])
    init=flow_cli('G2-'+ep+'-flow-init',root,'init',package_directory=package,package_sha=package_sha,skill_sha=sha(b'skill'))
    assert init['exit']==0,init
    before=inventory(root)
    status=flow_cli('G2-'+ep+'-flow-status',root)
    generic=run('G2-'+ep+'-generic-app-route',['node',http_probe,FLOW,root,ep[2:],'receive_app_candidate'])
    group2['slots'].append(dict(episode=ep,date=date,slot=slot,native_root=str(native_root),actual_exporter=capture,
        proof=verified,flow_init=init,status=status,generic_app_route=generic,post_query_changes=changes(before,inventory(root)),
        exporter_source_changes=changes(native_tree_before,inventory(native_root)),exact_capture_stdout_pin=pin(package/'native.json'),
        source_request_boundary='Identity/shared/repo fields are passed by local fixture request; not native observed facts.',package_sha256=package_sha))
    if slot=='wed':
        wed=dict(root=root,package=package,sha=package_sha,native=native,blobs=blobs,request=request,source_name=source_name)

for target, relative in [('raw_source','sources/'+wed['source_name']),('chunk','chunks/0000.json'),('final','final.json'),('transport','native-transport.json')]:
    package=SCRATCH/'g2-raw-tamper'/target
    shutil.copytree(wed['package'],package)
    (package/relative).write_bytes(b'{}\n')
    result=proof_cli('G2-raw-'+target+'-tamper',package,wed['sha'])
    group2['raw_tamper_cases'].append(dict(target=target,result=result))

wrong_root=SCRATCH/'g2-cross-episode-root'
shutil.copytree(wed['package'],wrong_root/'package')
put(wrong_root,'episode-registry.json',dict(active_episode='ep68',episodes={'ep68':dict(air_date='2026-10-30',slot_type='fri',status='in_production')}))
before=inventory(wrong_root)
cross=flow_cli('G2-cross-episode-live-registry-init',wrong_root,'init',package_directory=wrong_root/'package',package_sha=wed['sha'],skill_sha=sha(b'skill'))
group2['cross_episode'] = dict(result=cross,changed_paths=changes(before,inventory(wrong_root)))

forgery_root=SCRATCH/'g2-coherent-forgery'
forged_native=copy.deepcopy(wed['native'])
forged_native['source_identity']=dict(instance='unapproved-laptop',project='not-native-project',owner='not-authorized-owner',host='forged.invalid')
forged_native['shared_context']=dict(status='PASS',revision=99999,state_sha256='0'*64)
forged_native['repo']=dict(origin='https://github.com/qw2811569/jcv-podcast.git',physical_root='/not/the/authorized/root',head='f'*40)
forged_native['files']=[]
forged_blobs=dict(wed['blobs'])
forged_blobs[wed['source_name']]=b'FORGED OFFLINE SOURCE; never present in actual exporter capture\n'
fake_exporter=b'print("FORGED EXPORTER: not derived from comparison-data-export.py")\n'
forged_sha=seal_v2(forgery_root/'package',forged_native,forged_blobs,fake_exporter)
put(forgery_root,'episode-registry.json',forged_blobs['episode-registry.json'])
forged_proof=proof_cli('G2-coherent-forgery-public-proof',forgery_root/'package',forged_sha)
forged_init=flow_cli('G2-coherent-forgery-flow-init',forgery_root,'init',package_directory=forgery_root/'package',package_sha=forged_sha,skill_sha=sha(b'skill'))
forged_status=flow_cli('G2-coherent-forgery-flow-status',forgery_root)
original_brief=obj(forgery_root/'package/sources/ep67/cowork/brief.research.json')
bound=next(row for row in original_brief['required_inputs'] if row['path']==wed['source_name'])
group2['coherent_forgery'] = dict(root=str(forgery_root),proof=forged_proof,flow_init=forged_init,status=forged_status,
    package_sha256=forged_sha,template_sha256_unchanged=sha(template),arbitrary_exporter_sha256=sha(fake_exporter),
    native_files=[],actual_source_count=len(forged_blobs),unapproved_identity=forged_native['source_identity'],
    self_declared_shared_context=forged_native['shared_context'],self_declared_repo=forged_native['repo'],
    stale_required_input=bound,actual_bound_source=dict(bytes=len(forged_blobs[wed['source_name']]),sha256=sha(forged_blobs[wed['source_name']])),
    genuine_original_native_pin=pin(wed['package']/'native.json'),forged_native_pin=pin(forgery_root/'package/native.json'),
    authenticated_transport_used=False,exporter_was_executed=False)

v1forged=SCRATCH/'g2-v1-forged-exporter-control'
shutil.copytree(seed,v1forged)
(v1forged/'export-source.py').write_bytes(fake_exporter)
_, v1forged_sha=v1.seal_run(v1forged,obj(v1forged/'native.json'),source=fake_exporter)
group2['v1_template_derivation_control']=proof_cli('G2-v1-arbitrary-exporter-resealed',v1forged,v1forged_sha)
RESULT['source_after']=[pin(path) for path in sources]
RESULT['source_unchanged']=RESULT['source_before']==RESULT['source_after']
RESULT['verdict']='REJECT'
RESULT['findings']=[
    dict(id='R1-F1',group=1,severity='high',summary='Published legacy status still rejects legitimate registry advance: config compares current registrySha to frozen config.',actual=parsed(group1['variants'][1]['advanced_status']),baseline=parsed(group1['variants'][0]['advanced_status'])),
    dict(id='R1-F2',group=1,severity='medium',summary='Dangling guard stops business mutation but mutating entry still writes .writer protocol/owner/done before marker check.',business_state_preserved=all(c['business_state_empty'] for c in group1['marker_cases']),zero_tree_writes=all(not c['changed_paths'] for c in group1['marker_cases'])),
    dict(id='R1-F3',group=2,severity='high',summary='Coherently rewritten untrusted exporter/native/source/transport/final chain passes v2 public parser and flow despite stale required-input SHA and no native.files rows; v1 rejects arbitrary exporter derivation.',actual=parsed(forged_proof),flow_accepted=forged_init['exit']==0,v1_control=parsed(group2['v1_template_derivation_control']))
]
json_path=OUT/'C08-R1-independent-review.json'
with open(json_path,'x',encoding='utf-8') as f:f.write(json.dumps(RESULT,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(dict(verdict=RESULT['verdict'],source_unchanged=RESULT['source_unchanged'],command_count=len(RESULT['commands']),receipt=str(json_path),sha256=sha(json_path.read_bytes())),ensure_ascii=False),flush=True)
