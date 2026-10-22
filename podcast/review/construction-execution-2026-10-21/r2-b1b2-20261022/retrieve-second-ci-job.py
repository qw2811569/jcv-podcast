"""Read one authorized second-round PR29 job and audit its actual log with the accepted consumer."""
from pathlib import Path
import datetime
import hashlib
import importlib.util
import json
import re
import subprocess
import sys

OUT = Path(__file__).resolve().parent
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
JOBS = {119770521160: ('fast', 39762701434),
        119770521840: ('bug45', 39762701434),
        119770521694: ('friday-cards', 39762701434),
        119770520984: ('friday-operator', 39762701380)}
job_id = int(sys.argv[1])
name, run_id = JOBS[job_id]
freeze = json.loads((OUT/'second-source-freeze.json').read_bytes())
source = json.loads((OUT/'source-export-a20f9a95e7e1/tree-rows.json').read_bytes())
assert source['head'] == freeze['head'] and source['tree'] == freeze['tree']


def api(relative):
    cmd = ['gh', 'api', 'repos/qw2811569/jcv-podcast/'+relative]
    result = subprocess.run(cmd, capture_output=True, timeout=60)
    if result.returncode:
        raise RuntimeError(result.stderr.decode('utf-8', 'replace')[:1000])
    return result.stdout


job_raw = api('actions/jobs/'+str(job_id))
job = json.loads(job_raw)
assert (job['id'], job['name'], job['run_id'], job['head_sha']) == (
    job_id, name, run_id, freeze['head'])
if job['status'] != 'completed':
    print(json.dumps({'job':job_id, 'name':name, 'status':job['status'], 'audit':'WAITING_CI'}))
    raise SystemExit(0)

out = OUT/'CI-second-a20f9a9'/str(job_id)/datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S.%fZ')
out.mkdir(parents=True, exist_ok=False)
(out/'job.json').write_bytes(job_raw)
run_raw = api('actions/runs/'+str(run_id))
run = json.loads(run_raw)
(out/'run.json').write_bytes(run_raw)
assert job['runner_name'] == 'jcv-ci-1-p3' and type(job['runner_id']) is int and job['runner_id'] > 0
assert run['head_sha'] == freeze['head'] and run['id'] == run_id
assert type(run['run_attempt']) is int and run['run_attempt'] == job['run_attempt'] > 0
log_raw = api('actions/jobs/'+str(job_id)+'/logs')
(out/'job.log').write_bytes(log_raw)
log = log_raw.decode('utf-8', 'strict')
if job['conclusion'] != 'success':
    receipt = {'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
               'status':'ACTUAL_CI_JOB_FAILED', 'jobId':job_id, 'runId':run_id,
               'name':name, 'conclusion':job['conclusion'], 'head':job['head_sha'],
               'runnerId':job['runner_id'], 'runnerName':job['runner_name'],
               'failedSteps':[step for step in job['steps'] if step['conclusion']=='failure'],
               'rawLogSha256':hashlib.sha256(log_raw).hexdigest(),
               'scope':'preserved actual negative; no checkout witness or CI acceptance inferred'}
    (out/'root-negative.json').write_text(json.dumps(receipt,indent=2)+'\n')
    print(json.dumps(receipt | {'directory':str(out)}))
    raise SystemExit(1)
headers, rows = [], []
for raw in log.splitlines():
    parts = raw.split('\t', 3)
    tagged = len(parts) == 4 and re.fullmatch(r'\d{4}-\d\d-\d\dT[^\t]+', parts[2]) is not None
    text = parts[3] if tagged else raw
    text = re.sub(r'^\d{4}-\d\d-\d\dT\S+\s+', '', text.lstrip('\ufeff'))
    text = re.sub(r'\x1b\[[0-9;]*m', '', text)
    if text.startswith('P3_TREE_ROW '):
        rows.append(json.loads(text[len('P3_TREE_ROW '):]))
    elif re.search(r'"schema"\s*:\s*"p3-ci-checkout/v1"', text):
        headers.append(json.loads(text))
assert len(headers) == 1
header = headers[0]
checkout = {'job_id':job_id, 'run_id':run_id, 'attempt':job['run_attempt'],
            'head':header['checkoutHead'], 'sourceHead':header['sourceHead'],
            'parents':header['parents'], 'tree':header['tree']}
tree = {**checkout, 'rows':rows}


def load(name):
    path = WT/'scripts/friday-operator'/('native_'+name+'.py')
    assert hashlib.sha256(path.read_bytes()).hexdigest() == freeze['source'][path.name]
    spec = importlib.util.spec_from_file_location('root_final_ci_'+name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


adapter, trust = load('adapter'), load('trust')
trust._ci_checkout_witness(log, job, checkout, tree, source, adapter._contracts())
for filename, doc in [('checkout.json',checkout),('tree.json',tree)]:
    (out/filename).write_text(json.dumps(doc,indent=2)+'\n')
receipt = {'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
           'status':'PASS_ACTUAL_JOB_CHECKOUT_TREE_CONSUMER',
           'jobId':job_id, 'runId':run_id, 'attempt':job['run_attempt'], 'name':name,
           'head':source['head'], 'tree':source['tree'], 'checkoutHead':header['checkoutHead'],
           'runnerId':job['runner_id'], 'runnerName':job['runner_name'],
           'rows':len(rows), 'bytes':sum(row['bytes'] for row in rows),
           'rawLogSha256':hashlib.sha256(log_raw).hexdigest(),
           'files':{p.name:{'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
                    for p in sorted(out.iterdir()) if p.is_file()},
           'scope':'one actual CI job and accepted G1 raw-log consumer; whole four-job CI and native release pending'}
(out/'root-audit.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({k:v for k,v in receipt.items() if k!='files'} | {'directory':str(out)}))
