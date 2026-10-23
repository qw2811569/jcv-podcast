from pathlib import Path
import tempfile, subprocess, hashlib, json, shutil, datetime

TREE=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023')
OUT=TREE/'podcast/review/system-completion-2026-10-23/desktop'
def proof(p):
    b=p.read_bytes()
    return {'path':str(p),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def put(root, rel, value):
    p=root/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(value,ensure_ascii=False))
def cli(root, episode, name):
    argv=['node',str(root/'tools/report-podcast-production-cost.mjs'),episode]
    before=[proof(p) for p in sorted((root/'data').rglob('*.json'))]
    run=subprocess.run(argv,cwd=root,capture_output=True,text=True,timeout=10)
    assert run.returncode==0,run.stderr
    after=[proof(p) for p in sorted((root/'data').rglob('*.json'))]
    assert before==after
    stdout=OUT/f'cost-pi-{name}-cli.json';stderr=OUT/f'cost-pi-{name}-cli.stderr'
    stdout.write_text(run.stdout);stderr.write_text(run.stderr)
    return json.loads(run.stdout),{'argv':argv,'exit':run.returncode,'stdout':proof(stdout),'stderr':proof(stderr),'input_receipts':before,'input_receipts_unchanged':True}
def zero_jobs(root, ep):
    for lane in ['author-jobs','delivery-jobs','card-jobs']:
        put(root,f'data/{lane}/{ep}/latest.json',{'episode':ep,'attempts':0,'model_usage_history':[]})
def make_root(root):
    for f in ['report-podcast-production-cost.mjs','lib/production-cost-evidence.mjs']:
        to=root/'tools'/f;to.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(TREE/'podcast/tools'/f,to)
cases=[]
with tempfile.TemporaryDirectory(prefix='c07-pi-truthful-cli-') as tmp:
    root=Path(tmp);make_root(root)
    zero_jobs(root,'ep66')
    put(root,'episode-registry.json',{'episodes':{'ep66':{'slot_type':'wed'}}})
    put(root,'data/delivery-jobs/ep66/latest.json',{'episode':'ep66','attempts':3,'model_usage_history':[
        {'attempt':1,'label':'claude-review','usage_status':'recorded','usage':{'total_cost_usd':0.1}},
        {'attempt':3,'label':'claude-review','usage_status':'recorded','usage':{'total_cost_usd':0.3}}]})
    result,receipt=cli(root,'ep66','case1')
    assert result['known_cost_usd']==0.4 and result['total_cost_usd'] is None
    assert result['lanes']['delivery']['attempt_coverage']['missing_attempt_ranges']==[{'first':2,'last':2}]
    cases.append({'id':'PI-1-ATTEMPT-MIDDLE-GAP','outcome':'PASS',**receipt,'summary':{k:result[k] for k in ['known_cost_usd','total_cost_usd','incomplete_usage_lanes']},'delivery':result['lanes']['delivery']})
    put(root,'data/ep65-flow/state.json',{'schema':'ep65-flow-state/1','packageSha':'a'*64,'candidates':{}})
    for revision in [0,1]:
        put(root,f'data/ep65-flow/app-intake/received/r{revision}/manifest.json',{
            'schema':'jcv-ep65-app-intake/1','episode':'ep65','candidate':'B','revision':revision,
            'package_sha256':'a'*64,'subject_sha256':'1'*64,'submission_sha256':str(revision+3)*64,
            'received_at':'2026-10-23T08:02:00Z','provenance':{'exported_at':'2026-10-23T08:01:00Z','status':'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED'}})
    result,receipt=cli(root,'ep65','case2')
    app=result['lanes']['app_B']
    assert len(app['submissions'])==1 and len(app['submissions'][0]['observations'])==2
    assert any(i['code']=='APP_SUBJECT_IDENTITY_CONFLICT' for i in app['issues'])
    assert app['known_cost_usd'] is None and result['total_cost_usd'] is None
    cases.append({'id':'PI-2-SAME-SUBJECT-CONFLICTING-REVISIONS','outcome':'PASS',**receipt,'app_B':app})
    zero_jobs(root,'ep66')
    put(root,'data/mainline-jobs/ep66/state.json',{'contract_version':'research-mainline-job-state-v0','window_key':'pi-case3','runs':{},
        'stages':{'codex_memo':{'attempts':[{'started_at':'2026-10-23T08:00:00Z','finished_at':'2026-10-23T08:00:04Z','code':0}]}},'last_status':'MODEL_STAGE_FAILED'})
    result,receipt=cli(root,'ep66','case3')
    lane=result['lanes']['research_mainline']
    assert lane['recorded_model_attempts']==1 and lane['known_parent_model_attempt_duration_ms']==4000
    assert lane['timing']['model_parent_active_union_ms']==4000
    assert any(i['code']=='MAINLINE_RUN_SHAPE_INVALID' for i in lane['issues'])
    assert lane['known_cost_usd'] is None and result['total_cost_usd'] is None
    cases.append({'id':'PI-3-PARTIAL-RUNS-VALID-STAGE','outcome':'PASS',**receipt,'research_mainline':lane})
script_archive=OUT/'cost-pi-correction-probes.py';shutil.copyfile(Path(__file__),script_archive)
receipt={'schema':'c07-pi-correction-cli-probes/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'argv':['python3',str(Path(__file__))],'cwd':str(TREE),'models_called':False,'network_calls':False,
    'formal':False,'native_usage':False,'probe_script':proof(script_archive),'cases':cases}
target=OUT/'cost-pi-correction-cli-receipt.json';target.write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'receipt':proof(target),'cases':[{'id':c['id'],'outcome':c['outcome'],'cli_exit':c['exit'],'stdout':c['stdout']} for c in cases]},ensure_ascii=False,indent=2))
