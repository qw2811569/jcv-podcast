#!/usr/bin/env python3
"""Append-only EP65 export -> existing proofs -> exact local reading receipt.

No producer, market fetch, author, upload or recording gate is run here.
--run is offline receipt replay. --collect performs ONE existing readonly native
collection, only on/after the air date; it never retries missing sources.
"""
import sys
sys.dont_write_bytecode = True
import argparse
from datetime import datetime, date
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import urllib.request
from zoneinfo import ZoneInfo

PILOT = Path('podcast/review/claude-app-skills-pilot-2026-10-16')
BRIDGE = Path('/home/chenkuichen/app/jcv-podcast/podcast/review/formal-cutover-2026-10-15/remote-bridge-exec.mjs')
TOOLS = [PILOT/'ep65-data-operator.py', PILOT/'ep65-data-export.py', PILOT/'ep65-a3-verify.py',
         Path('podcast/tools/ep65-package-proof.py'), Path('podcast/tools/ep65-app-reading.py'),
         Path('podcast/tools/ep65-distribution.py')]
TZ = ZoneInfo('Asia/Taipei')
READING_ATTACHMENT_LIMIT = 16 * 1024 * 1024

def need(ok, code):
    if not ok: raise ValueError(code)

def sha(b): return hashlib.sha256(b).hexdigest()
def raw(v): return (json.dumps(v, ensure_ascii=False, indent=2, allow_nan=False)+'\n').encode()
def stamp(): return datetime.now(TZ).strftime('%Y-%m-%d(%a) %H:%M:%S %z')

def safe(value):
    p = Path(value).absolute()
    need('..' not in p.parts, 'UNSAFE_PATH')
    for part in [*reversed(p.parents), p]: need(not part.is_symlink(), 'SYMLINK_FORBIDDEN')
    need(p.resolve() == p, 'UNSAFE_PATH')
    return p

def read(path, limit=4*1024*1024):
    path = safe(path)
    with os.fdopen(os.open(path, os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK), 'rb') as f:
        s = os.fstat(f.fileno())
        need(stat.S_ISREG(s.st_mode) and s.st_size <= limit, 'FILE_INVALID_OR_TOO_LARGE')
        b = f.read(limit+1); after = os.fstat(f.fileno())
        need(len(b) <= limit and (s.st_size,s.st_mtime_ns,s.st_ctime_ns) ==
             (after.st_size,after.st_mtime_ns,after.st_ctime_ns), 'READ_DRIFT')
    return b

def write(path, value):
    with safe(path).open('xb') as f:
        f.write(value); f.flush(); os.fsync(f.fileno())

def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

def source_pins(root):
    root = safe(root)
    return {'schema':'ep65-r7-a-orchestration-source/1',
            'orchestrator_sha256':sha(read(Path(__file__))),
            'files':{str(p):sha(read(root/p)) for p in TOOLS},
            'bridge':{'path':str(BRIDGE),'sha256':sha(read(BRIDGE))}}

def output_path(root, output, run=None):
    output = safe(output)
    # No local production, source-tree or canonical episode writes.
    for protected in [Path('/home/chenkuichen/app/jcv-podcast'),
                      Path('/home/chenkuichen/app/jcv-podcast-formal'), root]:
        need(not output.is_relative_to(protected), 'SOURCE_TREE_OUTPUT_FORBIDDEN')
    if run is not None:
        need(not output.is_relative_to(run) and not run.is_relative_to(output), 'OUTPUT_OVERLAP')
    need(not output.exists(), 'OUTPUT_EXISTS')
    need(output.parent.is_dir(), 'OUTPUT_PARENT_MISSING')
    return output

def collect_native(root, run, today):
    need(today >= date.fromisoformat('2026-10-21'), 'AIR_DATE_NOT_REACHED')
    # Local identity is live; this never substitutes for remote export identity.
    for key, expected in [('instance/name','jcv-code-dev'),('project/project-id','serious-courage-498515-g0')]:
        req = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+key,
                                     headers={'Metadata-Flavor':'Google'})
        with urllib.request.urlopen(req, timeout=5) as response:
            need(response.read().decode() == expected, 'WRONG_OPERATOR_HOST')
    profile = Path('/home/chenkuichen/.config/jcv-development')
    checked = subprocess.run(['python3',str(profile/'shared-context.py'),'check'], capture_output=True,check=True)
    shared = json.loads(checked.stdout); context = read(profile/'AI_CONTEXT.md')
    match = re.search(rb'revision (\d+)\xef\xbc\x9bstate SHA256\xef\xbc\x9a([a-f0-9]{64})',context)
    need(shared.get('status') == 'PASS' and match and int(match[1]) == shared['revision'] and
         match[2].decode() == shared['stateSha256'], 'LOCAL_CONTEXT_DRIFT')
    op = module('ep65_r7_existing_operator',root/TOOLS[0])
    source = read(root/TOOLS[1])
    source,n = re.subn(rb"STATE_SHA='[a-f0-9]{64}'",b"STATE_SHA='"+shared['stateSha256'].encode()+b"'",source)
    need(n == 1, 'SOURCE_TEMPLATE_DRIFT')
    source,n = re.subn(rb'EXPECTED_REVISION=\d+',b'EXPECTED_REVISION='+str(shared['revision']).encode(),source)
    need(n == 1, 'SOURCE_TEMPLATE_DRIFT')
    run.mkdir(mode=0o700)
    write(run/'local-check.json',checked.stdout); write(run/'local-context.md',context)
    def invoke(source_path, label):
        # The original Bridge operator resolves both paths relative to its own
        # directory; only its existing credential entrance is used, unchanged.
        call = subprocess.run(['node',str(BRIDGE),os.path.relpath(run/label,BRIDGE.parent),
                               os.path.relpath(source_path,BRIDGE.parent)],cwd=BRIDGE.parent,
                              capture_output=True,timeout=210)
        write(run/(label+'-operator-stdout.log'),call.stdout)
        write(run/(label+'-operator-stderr.log'),call.stderr)
        need(call.returncode == 0, 'EXISTING_OPERATOR_FAILED_NO_RETRY')
    op.collect_run(run,source,invoke)
    return run

def execute(root, pins_path, output, run=None, expected_sha=None, collect=False):
    root = safe(root); pins_path = safe(pins_path)
    pins_bytes = read(pins_path); expected_tools = json.loads(pins_bytes)
    need(expected_tools == source_pins(root), 'TOOL_SOURCE_PIN_DRIFT')
    need((run is None) == collect, 'CHOOSE_RUN_OR_COLLECT')
    if run is not None: run = safe(run)
    output = output_path(root,output,run)
    if collect: need(datetime.now(TZ).date() >= date.fromisoformat('2026-10-21'), 'AIR_DATE_NOT_REACHED')
    output.mkdir(mode=0o700)
    evidence = []
    def step(name, args):
        need(expected_tools == source_pins(root), 'TOOL_SOURCE_PIN_DRIFT')
        call = subprocess.run([sys.executable,*map(str,args)],capture_output=True,
                              env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'},timeout=300)
        write(output/(name+'.stdout.log'),call.stdout); write(output/(name+'.stderr.log'),call.stderr)
        write(output/(name+'.exit.json'),raw({'exit_code':call.returncode,'at':stamp()}))
        need(call.returncode == 0, 'STEP_FAILED:'+name)
        return json.loads(call.stdout)
    def pin(path, limit=4*1024*1024):
        b = read(path,limit); evidence.append({'path':str(path),'sha256':sha(b),'bytes':len(b)})
    try:
        mode = 'READONLY_NATIVE_COLLECTION' if collect else 'OFFLINE_RECEIPT_REPLAY'
        if collect:
            run = collect_native(root,output/'native-run',datetime.now(TZ).date())
            expected_sha = sha(read(run/'manifest.json'))
        need(isinstance(expected_sha,str) and re.fullmatch('[a-f0-9]{64}',expected_sha), 'MANIFEST_SHA_REQUIRED')
        need(sha(read(run/'manifest.json')) == expected_sha, 'MANIFEST_SHA_DRIFT')
        a3 = step('a3',[root/TOOLS[2],run,'--output',output/'a3.json'])
        need(a3.get('native_read_verified') is True and a3.get('frozen_package_verified') is True and
             a3.get('status') == 'FROZEN_EXACT_EXPORT' and a3.get('profile_aligned') is True and
             a3.get('manifest_sha256') == expected_sha and a3.get('missing') == [] and a3.get('blockers') == [],
             'PACKAGE_NOT_FROZEN:'+str(a3.get('status')))
        proof = step('proof',[root/TOOLS[3],'--root',run,'--expected-sha',expected_sha])
        need(proof.get('ok') is True and proof.get('manifest_sha256') == expected_sha, 'PROOF_NOT_OK')
        prepared = step('reading-prepare',[root/TOOLS[4],'prepare','--package-dir',run,'--package-sha',expected_sha,
                                          '--output-root',output/'reading'])
        verified = step('reading-verify',[root/TOOLS[4],'verify','--package-dir',run,'--package-sha',expected_sha,
                                         '--output-root',output/'reading'])
        need(prepared.get('ok') is True and verified.get('ok') is True and
             prepared.get('package_sha256') == expected_sha and verified.get('package_sha256') == expected_sha,
             'READING_NOT_OK')
        # Final proof rechecks all chunks, final transport, core and source bytes.
        final = step('final-proof',[root/TOOLS[3],'--root',run,'--expected-sha',expected_sha])
        need(final == proof and expected_tools == source_pins(root) and read(pins_path) == pins_bytes,
             'FINAL_PROOF_OR_TOOL_DRIFT')
        reading_final = step('reading-final-verify',[root/TOOLS[4],'verify','--package-dir',run,
                             '--package-sha',expected_sha,'--output-root',output/'reading'])
        need(reading_final == verified, 'FINAL_READING_DRIFT')
        for row in a3['evidence']:
            b = read(row['path']); need(sha(b) == row['sha256'] and len(b) == row['bytes'], 'FINAL_A3_EVIDENCE_DRIFT')
            pin(Path(row['path']))
        for path in sorted((output/'reading').iterdir()):
            pin(path,READING_ATTACHMENT_LIMIT if path.suffix.lower() == '.pdf' else 4*1024*1024)
        for path in sorted(output.iterdir()):
            if path.is_file(): pin(path)
        pin(pins_path)
        reading_sha = sha(read(output/'reading/reading-manifest.json'))
        need(reading_sha == prepared.get('reading_manifest_sha256'), 'READING_SHA_DRIFT')
        ready = {'schema':'ep65-r7-a-local-ready/1','at':stamp(),'status':'LOCAL_PACKAGE_READING_READY',
                 'evidence_mode':mode,'run':str(run),'manifest_sha256':expected_sha,
                 'source_manifest_sha256':proof['source_manifest_sha256'],'index_sha256':proof['index_sha256'],
                 'chunk_count':proof['chunk_count'],'source_count':proof['source_count'],
                 'reading_manifest_sha256':reading_sha,'source_pins_sha256':sha(pins_bytes),
                 'recording_ready':False,'app_read_verified':False,'uploaded':False,'evidence':evidence,
                 'boundary':'Receipt SHA chain and local reading only; no cryptographic native signature, Drive/app acceptance, A/B drafts or recording readiness.'}
        write(output/'ready.json',raw(ready)); return ready
    except (ValueError,OSError,KeyError,TypeError,subprocess.SubprocessError) as error:
        write(output/'blocked.json',raw({'status':'BLOCKED','error':str(error),'at':stamp(),
                                       'recording_ready':False,'app_read_verified':False,'uploaded':False}))
        raise

def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ['source-root','source-pins','output-root']: p.add_argument('--'+name,required=True)
    choice = p.add_mutually_exclusive_group(required=True)
    choice.add_argument('--run'); choice.add_argument('--collect',action='store_true')
    p.add_argument('--expected-sha')
    args = p.parse_args()
    try:
        result = execute(args.source_root,args.source_pins,args.output_root,args.run,args.expected_sha,args.collect)
        print(json.dumps(result,ensure_ascii=False)); return 0
    except (ValueError,OSError,KeyError,TypeError,subprocess.SubprocessError) as e:
        print(json.dumps({'status':'BLOCKED','error':str(e),'recording_ready':False},ensure_ascii=False)); return 2

if __name__ == '__main__': raise SystemExit(main())
