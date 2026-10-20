#!/usr/bin/env python3
"""Offline exact EP65 run verification. Receipt integrity, not a remote signature."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat

MIB = 1024 * 1024
MAX_FILES = 256
MAX_FILE = 16 * MIB
MAX_TOTAL = 128 * MIB
MAX_MANIFEST = 4 * MIB
MAX_NATIVE = MIB
MAX_META = MIB
SHA = re.compile(r'[a-f0-9]{64}')
CORE = ['episode-registry.json', *['ep65/cowork/'+x for x in ['brief.research.json','brief.writing.json','source-freeze.json','method-snapshots/manifest.json','staged/research-pack.md']]]
TEMPLATE = Path(__file__).resolve().parents[1]/'review/claude-app-skills-pilot-2026-10-16/ep65-data-export.py'


def need(ok, code):
    if not ok: raise ValueError(code)


def sha(b): return hashlib.sha256(b).hexdigest()


def load(b):
    def unique(pairs):
        obj = {}
        for k,v in pairs:
            need(k not in obj, 'JSON_DUPLICATE_KEY'); obj[k] = v
        return obj
    try:
        return json.loads(b, object_pairs_hook=unique, parse_constant=lambda _: need(False,'JSON_NONFINITE'))
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        raise ValueError('JSON_INVALID') from None


def relative(name):
    need(isinstance(name,str) and name and not name.startswith('/') and '\\' not in name and '\0' not in name
         and len(name) <= 4096 and all(p not in ('','.','..') for p in name.split('/')), 'PATH_INVALID')
    return name


def safe_root(root):
    path = Path(root).absolute()
    need('..' not in path.parts, 'ROOT_PATH_INVALID')
    for part in [path,*path.parents]: need(not part.is_symlink(), 'SYMLINK_FORBIDDEN')
    need(path.is_dir(), 'ROOT_NOT_DIRECTORY')
    return path


def read(root,name,limit,allow_empty=False):
    path = root/relative(name)
    for p in [path,*path.parents]: need(not p.is_symlink(), 'SYMLINK_FORBIDDEN')
    try:
        fd = os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        with os.fdopen(fd,'rb') as stream:
            info = os.fstat(stream.fileno())
            need(stat.S_ISREG(info.st_mode) and (0 if allow_empty else 1) <= info.st_size <= limit,'FILE_INVALID_OR_TOO_LARGE')
            b = stream.read(limit+1)
        need((0 if allow_empty else 1) <= len(b) <= limit, 'FILE_INVALID_OR_TOO_LARGE')
        return b
    except OSError:
        raise ValueError('FILE_MISSING_OR_UNREADABLE') from None


def source_inventory(root):
    found = set(); count = 0
    for current,dirs,names in os.walk(root,followlinks=False):
        for name in dirs+names:
            p = Path(current)/name; count += 1
            need(count <= MAX_FILES*8 and len(p.relative_to(root).parts) <= 32,'SOURCE_TREE_LIMIT')
            need(not p.is_symlink(),'SYMLINK_FORBIDDEN')
        for name in names: found.add((Path(current)/name).relative_to(root).as_posix())
    return found


def verify_core(files,entries):
    need(set(CORE) <= set(files),'CORE_MISSING')
    reg,research,writing,freeze,methods = [load(files[p]) for p in CORE[:-1]]
    need(all(isinstance(x,dict) for x in [reg,research,writing,freeze,methods]),'CORE_JSON_INVALID')
    try: text=files[CORE[-1]].decode('utf-8')
    except UnicodeError: raise ValueError('RESEARCH_PACK_INVALID') from None
    need(text.strip() and '\0' not in text,'RESEARCH_PACK_INVALID')
    target=reg.get('episodes',{}).get('ep65',{})
    need(reg.get('active_episode')=='ep65' and target.get('air_date')=='2026-10-21'
         and target.get('slot_type')=='wed' and target.get('status')=='in_production','REGISTRY_TARGET_INVALID')
    research_sha=sha(files[CORE[1]])
    need(freeze.get('schema_version')=='podcast-source-freeze/v1' and freeze.get('episode')=='ep65'
         and freeze.get('air_date')=='2026-10-21' and freeze.get('brief_research_sha256')==research_sha,'SOURCE_FREEZE_DRIFT')
    need(methods.get('schema_version')=='podcast-bound-method-snapshots/v1' and methods.get('episode')=='ep65'
         and methods.get('brief_sha256')==research_sha,'METHOD_FREEZE_DRIFT')
    snapshots={}; inputs=methods.get('inputs')
    need(isinstance(inputs,list) and len(inputs)<=MAX_FILES,'METHOD_INPUTS_INVALID')
    for row in inputs:
        source=relative(row['source_path']); path=relative(row['snapshot_path'])
        need(source not in snapshots and SHA.fullmatch(row.get('sha256','')) and path=='ep65/cowork/method-snapshots/'+row['sha256']+'.bin','METHOD_PATH_DRIFT')
        need(path in files and type(row.get('bytes')) is int and len(files[path])==row['bytes'] and sha(files[path])==row['sha256'],'METHOD_SNAPSHOT_DRIFT')
        need(entries[path].get('source_path')==source,'METHOD_SOURCE_PATH_DRIFT')
        snapshots[source]=row
    used=set(CORE)
    def bind(row):
        need(isinstance(row,dict),'BOUND_INPUT_INVALID')
        source=relative(row['path']); path=snapshots.get(source,{}).get('snapshot_path',source)
        need(path in files and type(row.get('bytes')) is int and len(files[path])==row['bytes'] and sha(files[path])==row.get('sha256'),'BOUND_SOURCE_DRIFT')
        need(entries[path].get('source_path')==source,'BOUND_SOURCE_PATH_DRIFT')
        used.add(path)
    for phase,brief in [('research',research),('writing',writing)]:
        need(brief.get('schema_version')=='cowork-brief/v1' and brief.get('episode')=='ep65' and brief.get('phase')==phase
             and brief.get('air_date')=='2026-10-21' and brief.get('slot_type')=='wed','BRIEF_TARGET_DRIFT')
        required=brief.get('required_inputs');dispositions=brief.get('input_dispositions',{})
        need(isinstance(required,list) and isinstance(dispositions,dict) and len(required)<=MAX_FILES,'BRIEF_INPUTS_INVALID')
        seen=set()
        for row in required:
            # Canonical input identities are role+path; the same source can serve multiple roles.
            key=(row.get('role'),row.get('path'));need(key not in seen,'BRIEF_DUPLICATE_INPUT');seen.add(key);bind(row)
        for row in dispositions.values():
            if isinstance(row,dict) and row.get('consumable') is True: bind(row)
    need(any(row.get('path')==CORE[-1] for row in writing['required_inputs']), 'RESEARCH_PACK_NOT_BOUND')
    refs=freeze.get('input_refs',[]);need(isinstance(refs,list),'SOURCE_FREEZE_REFS_INVALID')
    for row in refs: bind(row)
    # Unconsumed method snapshots are valid method metadata, but still exact pinned bytes.
    used.update(r['snapshot_path'] for r in inputs)
    return {'methods':inputs,'bound_source_paths':sorted(used)}


def canonical(value):
    return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()


def chunk_plan(rows):
    plans=[];pieces=[];used=0
    for row in rows:
        size=row['bytes'];offset=0
        while offset<size or (offset==0 and size==0):
            length=min(size-offset,384*1024-used)
            pieces.append({'path':row['path'],'offset':offset,'length':length,'bytes':size,'sha256':row['sha256']})
            offset+=length;used+=length
            if used==384*1024:plans.append(pieces);pieces=[];used=0
            if size==0:break
    if pieces:plans.append(pieces)
    need(len(plans)<=512,'CHUNK_COUNT_LIMIT')
    return plans


def verify_chunks(root,proof,source,native,files):
    need(native.get('payload_transport')=='ep65-bounded-chunks/v1'
         and all('data' not in row for row in native['files']),'PAYLOAD_TRANSPORT_INVALID')
    index=sha(canonical([{k:v for k,v in row.items() if k not in ('data','obtained_at')} for row in native['files']]))
    plans=chunk_plan(native['files']);receipts=proof.get('chunks')
    need(isinstance(receipts,list) and len(receipts)==len(plans),'CHUNK_RECEIPTS_MISSING')
    exact=set();pinned={}
    def receipt(entry,label,request):
        need(isinstance(entry,dict),'CHUNK_RECEIPT_INVALID')
        request_path=label+'-request.py';native_path=label+'.json';transport_path=label+'-transport.json'
        need(entry.get('request_path')==request_path and entry.get('native_path')==native_path
             and entry.get('transport_path')==transport_path,'CHUNK_SIDECAR_PATH_INVALID')
        rb=read(root,request_path,MAX_META);nb=read(root,native_path,MAX_NATIVE);tb=read(root,transport_path,MAX_META)
        need(rb==('EP65_EXPORT_REQUEST='+repr(request)+'\n').encode()+source,'CHUNK_REQUEST_TEMPLATE_DRIFT')
        need(entry.get('request_sha256')==sha(rb) and entry.get('native_sha256')==sha(nb)
             and type(entry.get('native_bytes')) is int and entry['native_bytes']==len(nb)
             and entry.get('transport_sha256')==sha(tb),'CHUNK_SHA_CHAIN_DRIFT')
        transport=load(tb)
        need(type(transport.get('exitCode')) is int and transport['exitCode']==0 and transport.get('closedObserved') is True
             and transport.get('sourceSha256')==sha(rb) and type(transport.get('outputBytes')) is int
             and transport['outputBytes']==len(nb),'CHUNK_TRANSPORT_INVALID')
        exact.update([request_path,native_path,transport_path]);pinned.update({name:(sha(b),len(b)) for name,b in [(request_path,rb),(native_path,nb),(transport_path,tb)]})
        return load(nb)
    for i,(pieces,entry) in enumerate(zip(plans,receipts)):
        request={'mode':'chunk','index_sha256':index,'pieces':pieces}
        doc=receipt(entry,f'chunks/{i:04d}',request)
        need(isinstance(doc,dict) and set(doc)=={'schema_version','index_sha256','pieces'} and doc['schema_version']=='ep65-export-chunk/v1'
             and doc['index_sha256']==index and isinstance(doc['pieces'],list) and len(doc['pieces'])==len(pieces),'CHUNK_INDEX_DRIFT')
        for actual,expected in zip(doc['pieces'],pieces):
            need(isinstance(actual,dict) and {k:v for k,v in actual.items() if k!='data_hex'}==expected,'CHUNK_PLAN_DRIFT')
            encoded=actual.get('data_hex')
            need(isinstance(encoded,list) and len(encoded)<=3072
                 and all(isinstance(v,str) and len(v)<=256 and len(v)%2==0 and re.fullmatch('[a-f0-9]*',v) for v in encoded),'CHUNK_PAYLOAD_INVALID')
            try:b=bytes.fromhex(''.join(encoded))
            except ValueError:raise ValueError('CHUNK_PAYLOAD_INVALID') from None
            offset=expected['offset'];length=expected['length']
            need(len(b)==length and b==files[expected['path']][offset:offset+length],'CHUNK_PAYLOAD_DRIFT')
    request={'mode':'final','index_sha256':index,'pieces':[]}
    final=receipt(proof.get('final'),'final',request)
    need(final=={'schema_version':'ep65-export-final/v1','index_sha256':index,'status':'SOURCE_RECHECKED'},'FINAL_RECHECK_INVALID')
    # The operator may also retain logs for each call; they are never proof inputs.
    chunk_root=safe_root(root/'chunks')
    actual=source_inventory(chunk_root)
    need({name for name in actual if not name.endswith(('-operator-stdout.log','-operator-stderr.log'))}
         =={name.removeprefix('chunks/') for name in exact if name.startswith('chunks/')},'CHUNK_SIDECARS_UNLISTED_OR_MISSING')
    return pinned,index


def verify_frozen_run(root, expected_sha):
    root=safe_root(root)
    mb=read(root,'manifest.json',MAX_MANIFEST)
    need(isinstance(expected_sha,str) and SHA.fullmatch(expected_sha) and sha(mb)==expected_sha,'PACKAGE_SHA_MISMATCH')
    doc=load(mb);need(isinstance(doc,dict) and doc.get('schema_version')=='ep65-frozen-export/v1','PACKAGE_SCHEMA_UNSUPPORTED')
    need(doc.get('episode')=='ep65' and doc.get('air_date')=='2026-10-21(Wed)','PACKAGE_EPISODE_MISMATCH')
    need(doc.get('dry_run') is not True and doc.get('frozen') is True and doc.get('status')=='FROZEN_EXACT_EXPORT'
         and doc.get('missing')==[] and doc.get('blockers')==[],'PACKAGE_NOT_FROZEN')
    native_b=read(root,'native.json',MAX_NATIVE); transport_b=read(root,'native-transport.json',MAX_META)
    proof_b=read(root,'source-manifest.json',MAX_META); source=read(root,'export-source.py',MAX_META)
    native,transport,proof=load(native_b),load(transport_b),load(proof_b)
    need(all(isinstance(x,dict) for x in [native,transport,proof]),'NATIVE_JSON_INVALID')
    template=read(TEMPLATE.parent,TEMPLATE.name,MAX_META)
    need(proof.get('template_sha256')==sha(template),'SOURCE_TEMPLATE_DRIFT')
    shared=doc.get('shared',{}); revision=shared.get('revision'); state=shared.get('stateSha256')
    need(shared.get('status')=='PASS' and type(revision) is int and revision>0 and isinstance(state,str)
         and SHA.fullmatch(state) and state!='0'*64,'SHARED_CONTEXT_INVALID')
    pinned,n=re.subn(rb"STATE_SHA='[a-f0-9]{64}'",b"STATE_SHA='"+state.encode()+b"'",template)
    need(n==1,'SOURCE_TEMPLATE_INVALID')
    pinned,n=re.subn(rb'EXPECTED_REVISION=\d+',b'EXPECTED_REVISION='+str(revision).encode(),pinned)
    need(n==1 and source==pinned,'SOURCE_TEMPLATE_DRIFT')
    need(proof.get('native_sha256')==sha(native_b) and type(proof.get('native_bytes')) is int
         and proof['native_bytes']==len(native_b) and proof.get('source_sha256')==sha(source)
         and proof.get('transport_sha256')==sha(transport_b),'NATIVE_SHA_CHAIN_DRIFT')
    need(type(transport.get('exitCode')) is int and transport['exitCode']==0 and transport.get('closedObserved') is True
         and type(transport.get('outputBytes')) is int and transport['outputBytes']==len(native_b)
         and transport.get('sourceSha256')==sha(source),'NATIVE_TRANSPORT_INVALID')
    need(doc.get('native_transport')==transport and doc.get('exporter_sha256')==sha(source),'MANIFEST_NATIVE_TRANSPORT_DRIFT')
    identity=doc.get('sourceIdentity',{});repo=doc.get('repo',{})
    need(identity.get('instance/name')=='jcv-dev' and identity.get('project/project-id')=='jcv-dev-joyce-20260605'
         and isinstance(identity.get('instance/id'),str) and identity['instance/id'].isdigit(),'SOURCE_IDENTITY_INVALID')
    need(repo.get('physical_path')=='/home/chenkuichen/app/jcv-podcast'
         and repo.get('origin')=='https://github.com/qw2811569/jcv-podcast.git' and re.fullmatch('[a-f0-9]{40}',repo.get('head','')),'SOURCE_REPO_INVALID')
    need(all(type(doc.get('checks',{}).get(phase,{}).get('exit_code')) is int
             and doc['checks'][phase]['exit_code']==0 for phase in ['research','writing']),'PACKAGE_CANONICAL_CHECK_FAILED')
    need(isinstance(native.get('files'),list),'NATIVE_FILES_INVALID')
    stripped={**native,'files':[{k:v for k,v in row.items() if k!='data'} for row in native['files']]}
    need({k:v for k,v in doc.items() if k not in {'native_transport','exporter_sha256','delivery_boundary'}}==stripped,'MANIFEST_NATIVE_DRIFT')
    rows=doc.get('files');need(isinstance(rows,list) and 0<len(rows)<=MAX_FILES,'FILES_INVALID')
    files={};entries={};total=0;sources=safe_root(root/'sources')
    for row,native_row in zip(rows,native['files']):
        name=relative(row['path']);size=row.get('bytes');digest=row.get('sha256')
        need(name not in files and type(size) is int and 0<=size<=MAX_FILE and isinstance(digest,str) and SHA.fullmatch(digest),'FILES_INVALID')
        total+=size;need(total<=MAX_TOTAL,'FILES_TOTAL_TOO_LARGE')
        b=read(sources,name,MAX_FILE,allow_empty=True);need(len(b)==size and sha(b)==digest,'SOURCE_BYTES_DRIFT')
        files[name]=b;entries[name]=row
    need(source_inventory(sources)==set(files),'FILES_UNLISTED_OR_MISSING')
    core=verify_core(files,entries)
    chunk_pins,index=verify_chunks(root,proof,source,native,files)
    # Detect replacement of proof inputs while verifying a large run.
    for name,b,limit in [('manifest.json',mb,MAX_MANIFEST),('native.json',native_b,MAX_NATIVE),('native-transport.json',transport_b,MAX_META),('source-manifest.json',proof_b,MAX_META),('export-source.py',source,MAX_META)]:
        need(read(root,name,limit)==b,'FINAL_PROOF_DRIFT')
    for name,b in files.items():need(read(sources,name,MAX_FILE,allow_empty=True)==b,'FINAL_SOURCE_DRIFT')
    for name,(digest,size) in chunk_pins.items():
        b=read(root,name,MAX_META);need(len(b)==size and sha(b)==digest,'FINAL_CHUNK_DRIFT')
    need(read(TEMPLATE.parent,TEMPLATE.name,MAX_META)==template,'FINAL_TEMPLATE_DRIFT')
    return {'ok':True,'status':'VERIFIED_FROZEN_RUN_RECEIPT_CHAIN','manifest_sha256':expected_sha,'manifest':doc,
            'source_count':len(files),'source_bytes':total,'method_inputs':core['methods'],
            'native_sha256':sha(native_b),'template_sha256':sha(template),'exporter_sha256':sha(source),
            'transport_sha256':sha(transport_b),'source_manifest_sha256':sha(proof_b),
            'helper_sha256':sha(Path(__file__).read_bytes()),'index_sha256':index,'chunk_count':len(proof['chunks']),
            'evidence_boundary':'operator SHA receipt chain integrity; not a cryptographic remote signature or content acceptance'}


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--root',required=True);parser.add_argument('--expected-sha',required=True)
    args=parser.parse_args()
    try:
        result=verify_frozen_run(args.root,args.expected_sha)
        print(json.dumps({k:v for k,v in result.items() if k not in {'manifest','method_inputs'}},ensure_ascii=False,allow_nan=False));return 0
    except (ValueError,OSError,KeyError,TypeError,AttributeError,RecursionError) as error:
        code=str(error) if isinstance(error,ValueError) else 'PROOF_STRUCTURE_INVALID'
        print(json.dumps({'ok':False,'error':code},ensure_ascii=False));return 2

if __name__=='__main__':raise SystemExit(main())
