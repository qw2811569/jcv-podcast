#!/usr/bin/env python3
"""Metadata-only U24->U3 context trim; preserve ordered +/- bytes, reconstruct in RAM."""
from pathlib import Path
import datetime
import hashlib
import json
import re
import subprocess

R=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
E=R/'podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/T/revision2/controller/execution'
P=E.parent/'pi-r1-recheck'
sha=lambda b:hashlib.sha256(b).hexdigest()
blob=lambda b:hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()

def trim(raw):
    ls=raw.splitlines(True);out=[];i=0
    while i<len(ls):
        line=ls[i]
        if not line.startswith(b'@@ '):out.append(line);i+=1;continue
        m=re.match(rb'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@',line);assert m
        old=int(m[1]);new=int(m[3]);i+=1;rows=[]
        while i<len(ls) and not ls[i].startswith((b'@@ ',b'diff --git ')):
            line=ls[i];assert line[:1] in (b' ',b'+',b'-'),repr(line)
            rows.append((line,old,new));old+=line[:1] in (b' ',b'-');new+=line[:1] in (b' ',b'+');i+=1
        spans=[]
        for n,(line,_,__) in enumerate(rows):
            if line.startswith(b' '):continue
            a=n;count=0
            while a>0 and count<3:a-=1;count+=rows[a][0].startswith(b' ')
            z=n+1;count=0
            while z<len(rows) and count<3:count+=rows[z][0].startswith(b' ');z+=1
            if spans and a<=spans[-1][1]:spans[-1]=(spans[-1][0],max(z,spans[-1][1]))
            else:spans.append((a,z))
        for a,z in spans:
            rows2=rows[a:z];oc=sum(x[:1] in (b' ',b'-') for x,_,__ in rows2);nc=sum(x[:1] in (b' ',b'+') for x,_,__ in rows2)
            out.append(f'@@ -{rows2[0][1]},{oc} +{rows2[0][2]},{nc} @@\n'.encode());out.extend(x for x,_,__ in rows2)
    return b''.join(out)

def rebuild(old,patch,new):
    old=old.splitlines(True);newls=new.splitlines(True);out=[];cursor=0;newpos=None;ls=patch.splitlines(True);i=0
    while i<len(ls):
        line=ls[i]
        if not line.startswith(b'@@ '):i+=1;continue
        m=re.match(rb'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@',line);start=int(m[1])-1;newpos=int(m[3])-1
        assert start>=cursor;out.extend(old[cursor:start]);cursor=start;i+=1
        while i<len(ls) and not ls[i].startswith(b'@@ '):
            x=ls[i];assert x[:1] in (b' ',b'+',b'-')
            if x[:1] in (b' ',b'-'):assert old[cursor]==x[1:];cursor+=1
            if x[:1] in (b' ',b'+'):assert newls[newpos]==x[1:];newpos+=1;out.append(x[1:])
            i+=1
    out.extend(old[cursor:]);return b''.join(out)

def changes(raw):return [x for x in raw.splitlines(True) if x[:1] in (b'+',b'-') and not x.startswith((b'+++ ',b'--- '))]

def main():
    invraw=(E/'native-inventory.json').read_bytes();assert sha(invraw)=='fcdd1b93aace1ba61d3fcb6d569ed2c1a511409fd6124ef3ea3c4e7e2f4e9202';inv=json.loads(invraw)
    raw=(E/'native-full.stdout').read_bytes();assert len(raw)==340035 and sha(raw)=='02f1c9a717f530dc0bf06bccd8f7362ca8bb814c13ea573d6e3019eeb374f4ce'
    sections=[p for p in re.split(rb'(?=^diff --git )',raw,flags=re.M) if p.startswith(b'diff --git ')]
    prod=[];test=[];rows=[]
    for item in inv['native_files']:
        path=item['path']
        if not path.startswith('podcast/tools/'):continue
        native=next(s for s in sections if s.splitlines()[0]==f'diff --git a/{path} b/{path}'.encode())
        old=subprocess.check_output(['git','show',inv['source_seed']+':'+path],cwd=R);new=(R/item['readonly_review_copy']).read_bytes()
        assert blob(old)==item['native_old_blob'] and blob(new)==item['native_new_blob'] and sha(new)==item['sha256']
        patch=trim(native);assert rebuild(old,patch,new)==new and changes(patch)==changes(native)
        (test if path.endswith('.test.mjs') else prod).append(patch)
        rows.append({'path':path,'seed_blob':blob(old),'seed_bytes':len(old),'seed_sha256':sha(old),'native_blob':blob(new),'native_bytes':len(new),'native_sha256':sha(new),'U3_bytes':len(patch),'U3_sha256':sha(patch),'ordered_changed_lines':len(changes(patch)),'ordered_changed_bytes_sha256':sha(b''.join(changes(patch))),'ordered_plus_minus_exact':True,'full_candidate_reconstructed_exact':True,'all_U3_new_positions_exact':True})
    assert len(rows)==5
    artifacts={}
    for name,data in [('product-hunks-U3.diff',b''.join(prod)),('test-hunks-U3.diff',b''.join(test)),('all-five-hunks-U3.diff',b''.join(prod+test))]:
        with (P/name).open('xb') as f:f.write(data)
        artifacts[name]={'bytes':len(data),'sha256':sha(data)}
    unchanged=inv['unchanged_or_undelivered_owned_paths'];assert len(unchanged)==1
    for row in unchanged:
        data=subprocess.check_output(['git','show',inv['source_seed']+':'+row['path']],cwd=R);assert blob(data)==row['git_blob'] and len(data)==row['bytes'] and sha(data)==row['sha256']
    doc={'schema':'T-R1-recheck-U3-reconstruction/v1','at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'task_id':inv['task_id'],'source_seed':inv['source_seed'],'native_inventory_sha256':sha(invraw),'native_full':inv['native_full'],'changed_source_tests':rows,'sixth_test_unchanged_no_hunks':unchanged,'original_three_prod_three_test_scope_kept':True,'artifacts':artifacts,'method':'Only trim native unchanged hunk context to U3; preserve exact native ordered +/- byte lines and reconstruct each full new candidate in memory. No git apply/decoder rerun/product command.','Cloud_Pi_tests_apply':0}
    with (P/'hunk-reconstruction-pins.json').open('x') as f:json.dump(doc,f,ensure_ascii=False,indent=2);f.write('\n')
    print(json.dumps({'artifacts':artifacts,'changed':len(rows),'unchanged':unchanged},ensure_ascii=False))

if __name__=='__main__':main()
