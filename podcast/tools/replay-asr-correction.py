#!/usr/bin/env python3
"""Offline EP66/69 replay; inputs and transcript-bearing outputs must stay private."""
import json,subprocess
from pathlib import Path
from difflib import SequenceMatcher
import argparse
parser=argparse.ArgumentParser(description='Replay frozen human correction pairs through the real validator; private outputs only.')
parser.add_argument('--repo',type=Path,required=True)
parser.add_argument('--private-root',type=Path,required=True)
parser.add_argument('--run-prefix',default='round2-replay')
args=parser.parse_args()
BASE=args.private_root.resolve()
REPO=args.repo.resolve()
names={x['name'] for x in json.loads((REPO/'podcast/data/stock-names.json').read_text()).values()}|{'奎叔','韭菜之聲'}
MARKER='〔ASR·待確認〕'
def occurrence_count(text, needle):
    return sum(text.startswith(needle,i) for i in range(len(text))) if needle else 0
def spans(raw,out):
    changes=[]
    for tag,a,b,c,d in SequenceMatcher(None,raw,out,autojunk=False).get_opcodes():
        if tag=='equal':continue
        # An insertion/deletion needs a literal, unique source anchor.
        while a==b or c==d or occurrence_count(raw,raw[a:b])!=1:
            if a>0 and c>0: a-=1;c-=1
            elif b<len(raw) and d<len(out):b+=1;d+=1
            else:break
        changes.append((a,b,raw[a:b],out[c:d]))
    # Anchors may overlap; merge by a single raw/output alignment window.
    if any(x[1]>y[0] for x,y in zip(changes,changes[1:])):
        ops=SequenceMatcher(None,raw,out,autojunk=False).get_opcodes()
        merged=[]
        for a,b,_,_ in changes:
            if merged and a<merged[-1][1]:merged[-1][1]=max(b,merged[-1][1])
            else:merged.append([a,b])
        changes=[]
        for a,b in merged:
            c=next((k+(a-i) for tag,i,j,k,l in ops if i<=a<j and tag=='equal'),None)
            if c is None:c=next(k for tag,i,j,k,l in ops if i<=a<=j)
            d=next((k+(b-i) for tag,i,j,k,l in ops if i<b<=j and tag=='equal'),None)
            if d is None:d=next(l for tag,i,j,k,l in ops if i<=b<=j)
            changes.append((a,b,raw[a:b],out[c:d]))
    return changes
for ep in ('ep69','ep66'):
    src=BASE/'round2-inputs'/f'{ep}-audio.srt'
    table=json.loads((BASE/'round2-inputs'/f'{ep}.fixes.json').read_text())
    request=json.loads((BASE/f'round2-{ep}'/'request.json').read_text())
    proposal={'schema':'asr-correction-proposal/v2','episode':ep,'reviewed_cue_count':len(request['cues']),'last_cue_id':request['cues'][-1]['id'],'patches':[],'uncertain':[]}
    hits=[0]*len(table); gold=[]; rates=[]
    for cue in request['cues']:
        raw=cue['text'];out=raw
        for idx,(a,b) in sorted(enumerate(table),key=lambda x:len(x[1][0]),reverse=True):
            hits[idx]+=out.count(a);out=out.replace(a,b)
        # Markers are controller annotations, not edits or distance.
        clean=out.replace(MARKER,'')
        minimal=spans(raw,clean)
        reconstructed=raw
        for a,b,source,target in reversed(minimal):
            assert raw[a:b]==source
            reconstructed=reconstructed[:a]+target+reconstructed[b:]
        assert reconstructed==clean, (ep,cue['id'])
        for a,b,source,target in minimal:
            kind='conversion' if [source,target] in [['裝置','設備'],['指令碼','腳本']] else 'name' if any(n in target for n in names) else 'word'
            patch={'cue_id':cue['id'],'from':source,'to':target,'kind':kind}
            proposal['patches'].append(patch);gold.append(dict(patch,offset=a))
        rates.append({'cue_id':cue['id'],'raw':raw,'expected':clean})
    directory=BASE/f'{args.run_prefix}-{ep}';directory.mkdir(mode=0o700)
    (directory/'request.json').write_text(json.dumps(request,ensure_ascii=False)+'\n')
    (directory/'proposal.json').write_text(json.dumps(proposal,ensure_ascii=False)+'\n')
    (directory/'gold.json').write_text(json.dumps(gold,ensure_ascii=False,indent=2)+'\n')
    (directory/'expected.json').write_text(json.dumps(rates,ensure_ascii=False)+'\n')
    result=subprocess.run(['node',str(REPO/'podcast/tools/lib/asr-correction.mjs'),'accept',str(src),ep,str(directory)],capture_output=True,text=True)
    print(ep,'patches',len(gold),'zero rules',sum(h==0 for h in hits),'exit',result.returncode,result.stderr.strip())
    val=json.loads((directory/'validation.json').read_text());print({k:v for k,v in val.items() if k not in ['rejected_patches','rejected_uncertain']})
    print('rejected',val.get('rejected_patches'))
    (directory/'rule-hits.json').write_text(json.dumps([{'from':p[0],'to':p[1],'hits':h} for p,h in zip(table,hits)],ensure_ascii=False,indent=2)+'\n')
