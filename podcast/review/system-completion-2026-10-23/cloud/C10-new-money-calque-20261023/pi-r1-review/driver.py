import pathlib,json,hashlib,subprocess,re,os
E=pathlib.Path(__file__).resolve().parent
C=E.parent
R=C.parents[4]
assert (R/'podcast/tools/lib/public-style-rules.mjs').is_file()
def put(p,b):
    with p.open('xb') as f:f.write(b)
def js(p,o):put(p,(json.dumps(o,ensure_ascii=False,indent=2)+'\n').encode())
def pin(p):
    b=p.read_bytes();return dict(bytes=len(b),sha256=hashlib.sha256(b).hexdigest())
receipt=json.loads((C/'r1-root-recovery.json').read_text())
v1=json.loads((C/'root-recovery.json').read_text())
prior=json.loads((C/'pi-review.json').read_text())
sources={p['path']:pin(R/p['path']) for p in receipt['final_source_pins']}
assert all(sources[p['path']]=={k:p[k] for k in ('bytes','sha256')} for p in receipt['final_source_pins'])
original={str(p.relative_to(R)):pin(p) for p in C.rglob('*') if p.is_file() and E not in p.parents}
assert pin(C/'r1-diff-terminal.stdout')==dict(bytes=215496,sha256='a10e1676d0c6ce86476042ae5f1b055a943f7445182a72fc4492c3bf5c907c22')
assert all(pin(R/p['path'])=={k:p[k] for k in ('bytes','sha256')} for p in v1['new_evidence'])
assert all(pin(C/'pi-review'/p)==value for p,value in prior['rawEvidenceManifest'].items())
assert pin(C/'pi-review.md')=={k:prior['report'][k] for k in ('bytes','sha256')}
js(E/'before.json',dict(source=sources,ticketOriginal=original))
cases=json.loads((C/'pi-review/cases.json').read_text())
oldrows=json.loads((C/'pi-review/g1-table.json').read_text())
assert len(cases)==28 and all(all(c[k]==o[k] for k in c) for c,o in zip(cases,oldrows))
put(E/'cases.json',(C/'pi-review/cases.json').read_bytes())
put(E/'probe.mjs',(C/'pi-review/probe.mjs').read_bytes())
F=E/'fixtures';F.mkdir()
node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
env=dict(os.environ);env['PATH']=str(pathlib.Path(node).parent)+':'+env.get('PATH','')
# Owned suites' temporary I/O is also confined to this new review directory.
tmp=E/'suite-tmp';tmp.mkdir();env['TMPDIR']=str(tmp)
def run(name,argv,cwd=F,timeout=60):
    js(E/(name+'.argv.json'),dict(argv=argv,cwd=str(cwd),envOverrides={'PATH':env['PATH'],'TMPDIR':env['TMPDIR']}))
    try:
        p=subprocess.run(argv,cwd=cwd,env=env,capture_output=True,timeout=timeout)
        code=p.returncode;out=p.stdout;err=p.stderr
    except subprocess.TimeoutExpired as x:
        code=124;out=x.stdout or b'';err=(x.stderr or b'')+b'\nREVIEW TIMEOUT; NO RETRY\n'
    put(E/(name+'.stdout'),out);put(E/(name+'.stderr'),err);put(E/(name+'.exit'),str(code).encode()+b'\n')
    return code,(out+err).decode()
code,out=run('g1-node',[node,str(E/'probe.mjs'),str(E/'cases.json')]);assert code==0,out
observed=json.loads((E/'g1-node.stdout').read_text());rows=[]
for c,o in zip(cases,observed):
    row=dict(**c,sourceLine=2,helper=bool(o['helper']),oldHelper=bool(o['oldHelper']),consumers={})
    for a in o['audits']:
        f=a['findings'];row['consumers'][a['profile']]=dict(new=any(i['rule']=='new-money-calque' for i in f),old=any(i['rule']=='money-cost-calque' for i in f),boundary=any(i['rule']=='internal-boundary' for i in f),findings=f)
    for lane,profile in [('podcast','podcast'),('card','card'),('caption','card'),('report','report')]:
        file=F/(c['id']+'-'+lane+('.html' if lane=='card' else '.md'))
        put(file,('前言。\n'+c['text']+('\n非投資建議\n' if profile!='podcast' else '\n')).encode())
        status,output=run('g1-'+c['id']+'-'+lane,[node,str(R/'podcast/tools/lint-deliverable.mjs'),str(file),'--profile',profile])
        row['consumers'][lane]=dict(new='[新錢直譯]' in output,old='[英文直譯]' in output,boundary='[內部邊界]' in output,exit=status,diagnostics=output)
    row['red']=[]
    if not c['boundary']:
        if row['helper']!=c['want']:row['red'].append('helper')
        if row['oldHelper']!=c['old']:row['red'].append('old-helper')
    for lane,a in row['consumers'].items():
        if c['boundary']:
            if not a['boundary']:row['red'].append(lane+'-boundary')
        else:
            if a['new']!=c['want'] or a['old']!=c['old']:row['red'].append(lane)
            if lane in ('script','metadata'):
                for f in a['findings']:
                    if f['rule'] in ('new-money-calque','money-cost-calque') and (f['line']!=2 or f['severity']!='error' or f['file']!=c['id']+'.md'):row['red'].append(lane+'-location')
            else:
                if (c['want'] or c['old']) and (a['exit']!=1 or ':2: [' not in a['diagnostics']):row['red'].append(lane+'-location-exit')
                if not c['want'] and not c['old'] and c['id']!='consumer-which' and a['exit']!=0:row['red'].append(lane+'-unexpected-exit')
                if c['id']=='consumer-which' and '[舊比喻] 便當' not in a['diagnostics']:row['red'].append(lane+'-existing-rule')
    rows.append(row)
js(E/'g1-table.json',rows)
# Exactly one current owned-suite invocation; never fix or retry.
suitecode,suiteout=run('g1-owned-tests',[node,'--test','podcast/tools/cowork-style.test.mjs','podcast/tools/lint-deliverable.test.mjs'],cwd=R,timeout=180)
counts={k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|cancelled|skipped) (\d+)\s*$',suiteout,re.M)}
# G2: compare protected exports to initial native bytes, not to Cloud claims.
diff=(C/'diff-terminal.stdout').read_text()
sec=next(s for s in re.split(r'(?=^diff --git )',diff,flags=re.M) if '\n+++ b/podcast/tools/lib/public-style-rules.mjs\n' in s)
body=sec[sec.index('\n@@ '):].split('\n',2)[2]
oldhelper=''.join(l[1:] for l in body.splitlines(keepends=True) if l.startswith((' ','+')))
current=(R/'podcast/tools/lib/public-style-rules.mjs').read_text()
def export(s,name):return s[s.index('export function '+name):s.index('\n}',s.index('export function '+name))+2]
protected={name:dict(unchanged=export(current,name)==export(oldhelper,name),sha256=hashlib.sha256(export(current,name).encode()).hexdigest()) for name in ('hasForbiddenDash','findMoneyCostCalque','publicStyleText')}
rulings=(R/'podcast/decisions/owner-rulings.jsonl').read_bytes();prefix=rulings[:58598]
tail=rulings[58598:].decode().splitlines();r072=json.loads(tail[0])
quote='剛剛這個repo無預警斷線，繼續原本的作業外，我剛剛有在你別的對話說我討厭英文直譯過來的文案 像是新錢 ep66的稿子優化一下'
nonfix=[p['path'] for p in v1['owned_after'] if p['path'] not in receipt['source_replacements_only']]
oldpins={p['path']:{k:p[k] for k in ('bytes','sha256')} for p in v1['owned_after']}
historyPrefix=hashlib.sha256(prefix).hexdigest()=='6fa389932d1f580c59d16cb07f09cc81f407c500844652c113de85402b4461c8'
checks=dict(sourceUnchanged=sources=={p:pin(R/p) for p in sources},ticketOriginalUnchanged=original=={p:pin(R/p) for p in original},originalPiManifestMatches=True,originalSixEvidenceMatches=True,nonfixFourUnchanged=all(sources[p]==oldpins[p] for p in nonfix),protectedExports=protected,historyPrefixUnchanged=historyPrefix,r072SingleAppend=len(tail)==1,ownerQuoteExact=r072['owner_words']==quote,r072Unchanged=sources['podcast/decisions/owner-rulings.jsonl']==oldpins['podcast/decisions/owner-rulings.jsonl'],voiceUnchanged=sources['podcast/voice-profile-奎叔.md']==oldpins['podcast/voice-profile-奎叔.md'])
good=all(v for k,v in checks.items() if isinstance(v,bool)) and all(v['unchanged'] for v in protected.values())
js(E/'g2-integrity.json',dict(checks=checks,sourceBefore=sources,sourceAfter={p:pin(R/p) for p in sources},originalAfter={p:pin(R/p) for p in original}))
red=[r['id'] for r in rows if r['red']]
oldred=[r['id'] for r in oldrows if r['red']]
decision='ACCEPT_NARROW' if not red and suitecode==0 and counts.get('tests')==81 and counts.get('fail')==0 and good else 'REJECT'
result=dict(decision=decision,contexts=28,cliCalls=112,redCases=red,originalFive={r['id']:not bool(r['red']) for r in rows if r['id'] in oldred},original23NoRegression=all(not r['red'] for r in rows if r['id'] not in oldred),currentOwnedSuite=dict(exit=suitecode,counts=counts,invocations=1),integrityPass=good,furtherFixAllowed=False,integrationI3=False,threadIdToolProvided=None,threadIdUserProvided='68f88c43-2582-4641-9531-f960715c7998',sourcePins=sources)
js(E/'result.json',result)
print(json.dumps(result,ensure_ascii=False,indent=2))
