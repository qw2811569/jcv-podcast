import pathlib, json, hashlib, subprocess, tempfile, re, os
R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023')
C=R/'podcast/review/system-completion-2026-10-23/cloud/C10-new-money-calque-20261023'
E=C/'pi-review'
E.mkdir(exist_ok=False)
T=pathlib.Path(tempfile.mkdtemp(prefix='c10-u29-pi-'))
def save(p,s):
    with p.open('x') as f: f.write(s)
def js(p,o): save(p,json.dumps(o,ensure_ascii=False,indent=2)+'\n')
def pin(p):
    b=p.read_bytes(); return dict(bytes=len(b),sha256=hashlib.sha256(b).hexdigest())
recovery=json.loads((C/'root-recovery.json').read_text())
paths=[p['path'] for p in recovery['owned_after']]
# Preserve hashes of every original ticket receipt, including native diff and failed guard.
original={str(p.relative_to(R)):pin(p) for p in C.rglob('*') if p.is_file() and E not in p.parents}
before={p:pin(R/p) for p in paths}
assert all(before[p['path']]=={k:p[k] for k in ('bytes','sha256')} for p in recovery['owned_after'])
js(E/'before.json',dict(source=before,original_evidence=original))
cases=[]
def add(id,text,want=False,old=False,boundary=False): cases.append(dict(id=id,text=text,want=want,old=old,boundary=boundary))
add('ep66-retain','先對上禮拜。新錢這邊，上禮拜的方向是先保留現金。',True)
add('ep66-ranking','那下禮拜，如果只有一筆新的錢，我的排序是這樣。',True)
add('finance-stock','手上有一筆新錢，現在要買哪一檔股票？',True)
add('finance-allocation','如果你有一筆新的錢，要投入股票還是先留現金？',True)
add('finance-entry','新錢先別急著進場。',True)
add('span-stock','<h2>有一筆新<span class="o">錢</span>，要買哪檔股票？</h2>',True)
add('span-cash','一筆新的<span>錢</span>，先留現金。',True)
add('wallet','我買了新錢包。')
add('wallet-finance','買了新錢包，再看股票與投資。')
add('newyear','過年換新錢發紅包。')
add('newyear-finance','過年換新錢，剩下的拿去投資股票。')
add('coins','這是新錢幣的圖案。')
add('coins-finance','新錢幣的圖案和股票投資無關。')
add('red-envelope-quantity','這一筆新錢是過年換鈔包紅包用的。')
add('red-envelope-quantity-de','這一筆新的錢是過年換鈔包紅包用的。')
add('gift-which','換好新錢之後買哪個禮盒？')
add('consumer-which','新錢拿來買哪個便當？')
add('natural','有可投入的資金，先比較股票與現金。')
add('natural-uninvested','目前還沒投入的資金先留著。')
add('comment','<!-- 一筆新錢要買股票 -->可投入的資金先留著。')
add('ignore','<!-- lint-ignore-start -->一筆新的錢要投入股票<!-- lint-ignore-end -->可投入的資金先留著。')
add('outside-comment','<!-- 一筆新錢要買股票 -->一筆新的錢先留現金。',True)
add('outside-ignore','<!-- lint-ignore-start -->一筆新錢要買股票<!-- lint-ignore-end -->新錢先別急著進場。',True)
add('unclosed','<!-- lint-ignore-start -->一筆新錢要買股票',boundary=True)
add('old-money','錢變貴了。',old=True)
add('old-capital','資金變貴了。',old=True)
add('old-span','<h2>錢<span>變貴了</span></h2>',old=True)
add('old-valid','公債殖利率上升。借款利息增加。公司融資成本提高。股票變貴了。')
js(T/'cases.json',cases)
probe="""
import {readFileSync} from 'node:fs';
import {findNewMoneyCalque, findMoneyCostCalque, publicStyleText} from 'REPO/podcast/tools/lib/public-style-rules.mjs';
import {analyzeCoworkStyle} from 'REPO/podcast/tools/lib/cowork-style.mjs';
const cases=JSON.parse(readFileSync(process.argv[2],'utf8'));
console.log(JSON.stringify(cases.map(c=>{
  const source='前言。\\n'+c.text;
  const shown=publicStyleText(source).text;
  return {id:c.id,rawHelper:findNewMoneyCalque(source)?.[0]??null,
    helper:findNewMoneyCalque(shown)?.[0]??null,oldHelper:findMoneyCostCalque(shown)?.[0]??null,
    audits:['script','metadata'].map(profile=>analyzeCoworkStyle(source,{profile,label:c.id+'.md'}))};
}),null,2));
""".replace('REPO',str(R))
save(T/'probe.mjs',probe)
def run(name,argv):
    js(E/(name+'.argv.json'),dict(argv=argv,cwd=str(T)))
    p=subprocess.run(argv,cwd=T,text=True,capture_output=True,timeout=25)
    save(E/(name+'.stdout'),p.stdout);save(E/(name+'.stderr'),p.stderr);save(E/(name+'.exit'),str(p.returncode)+'\n')
    return p
node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
p=run('g1-node',[node,str(T/'probe.mjs'),str(T/'cases.json')]);assert p.returncode==0,p.stderr
observed=json.loads(p.stdout)
rows=[]
for c,o in zip(cases,observed):
    row=dict(**c,sourceLine=2,helper=bool(o['helper']),oldHelper=bool(o['oldHelper']),consumers={})
    for a in o['audits']:
        f=a['findings']; row['consumers'][a['profile']]=dict(new=any(i['rule']=='new-money-calque' for i in f),old=any(i['rule']=='money-cost-calque' for i in f),boundary=any(i['rule']=='internal-boundary' for i in f),findings=f)
    for lane,profile in [('podcast','podcast'),('card','card'),('caption','card'),('report','report')]:
        file=T/(c['id']+'-'+lane+('.html' if lane=='card' else '.md'))
        save(file,'前言。\n'+c['text']+('\n非投資建議\n' if profile!='podcast' else '\n'))
        r=run('g1-'+c['id']+'-'+lane,[node,str(R/'podcast/tools/lint-deliverable.mjs'),str(file),'--profile',profile])
        output=r.stdout+r.stderr
        row['consumers'][lane]=dict(new='[新錢直譯]' in output,old='[英文直譯]' in output,boundary='[內部邊界]' in output,exit=r.returncode,diagnostics=output)
    row['red']=[]
    if not c['boundary']:
        if row['helper']!=c['want']: row['red'].append('helper')
        if row['oldHelper']!=c['old']:row['red'].append('old-helper')
    for lane,a in row['consumers'].items():
        if c['boundary']:
            if not a['boundary']: row['red'].append(lane+'-boundary')
        elif a['new']!=c['want'] or a['old']!=c['old']: row['red'].append(lane)
    rows.append(row)
js(E/'g1-table.json',rows)
# G2: reverse the native unified hunks in memory; no Git or source writes.
diff=(C/'diff-terminal.stdout').read_text()
sections=re.split(r'(?=^diff --git )',diff,flags=re.M)
def old_bytes(path):
    # +++ identifies all ASCII paths; voice uses Git's quoted path, so select last section explicitly.
    section=next((s for s in sections if '\n+++ b/'+path+'\n' in s),None)
    if section is None and path.startswith('podcast/voice-profile-'): section=sections[-1]
    assert section
    lines=(R/path).read_text().splitlines(keepends=True)
    hunks=list(re.finditer(r'^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@[^\n]*\n',section,re.M))
    for i in range(len(hunks)-1,-1,-1):
        h=hunks[i]; body=section[h.end():hunks[i+1].start() if i+1<len(hunks) else len(section)]
        old=[];new=[]
        for l in body.splitlines(keepends=True):
            if l.startswith((' ','-')):old.append(l[1:])
            if l.startswith((' ','+')):new.append(l[1:])
        start=int(h[3])-1
        assert lines[start:start+len(new)]==new,path
        lines[start:start+len(new)]=old
    return ''.join(lines).encode()
basecheck={p:dict(actual=dict(bytes=len(old_bytes(p)),sha256=hashlib.sha256(old_bytes(p)).hexdigest()),expected={k:q[k] for k in ('bytes','sha256')}) for p in paths for q in recovery['owned_before'] if p==q['path']}
assert all(v['actual']==v['expected'] for v in basecheck.values())
rulings=(R/'podcast/decisions/owner-rulings.jsonl').read_bytes()
prefix=rulings[:58598];tail=rulings[58598:].decode().splitlines();assert len(tail)==1
r072=json.loads(tail[0]);quote='剛剛這個repo無預警斷線，繼續原本的作業外，我剛剛有在你別的對話說我討厭英文直譯過來的文案 像是新錢 ep66的稿子優化一下'
voice=(R/'podcast/voice-profile-奎叔.md').read_text();oldvoice=old_bytes('podcast/voice-profile-奎叔.md').decode()
newlines=[l for l in voice.splitlines(keepends=True) if l not in oldvoice.splitlines(keepends=True)]
assert len(newlines)==1 and voice.replace(newlines[0],'',1)==oldvoice
at=voice.index(newlines[0]);headers=list(re.finditer(r'^#{1,6} .*$',voice[:at],re.M))
helper=(R/'podcast/tools/lib/public-style-rules.mjs').read_text()
oldhelper=old_bytes('podcast/tools/lib/public-style-rules.mjs').decode()
cost=re.search(r'export function findMoneyCostCalque\(text\) \{.*?\n\}',helper,re.S)[0]
costold=re.search(r'export function findMoneyCostCalque\(text\) \{.*?\n\}',oldhelper,re.S)[0]
after={p:pin(R/p) for p in paths};original_after={p:pin(R/p) for p in original}
integrity=dict(baseReconstructedPins=basecheck,sourceBefore=before,sourceAfter=after,sourceUnchanged=before==after,originalEvidenceUnchanged=original==original_after,nativeDiff=pin(C/'diff-terminal.stdout'),rulingsPrefix=dict(bytes=len(prefix),sha256=hashlib.sha256(prefix).hexdigest()),r072SingleAppend=len(tail)==1,ownerQuoteExact=r072['owner_words']==quote,r072=r072,voiceOnlyOneAddedLine=True,voiceAddedUnder=headers[-1][0],voiceAddedLine=newlines[0],moneyCostHelperUnchanged=cost==costold,moneyCostHelperSha256=hashlib.sha256(cost.encode()).hexdigest(),scratch=str(T),node=node,threadId=None,threadIdNote='工具未提供 threadId；由實際 envelope/root 連結，不捏造。')
assert integrity['sourceUnchanged'] and integrity['originalEvidenceUnchanged'] and integrity['ownerQuoteExact'] and integrity['moneyCostHelperUnchanged']
js(E/'g2-integrity.json',integrity)
js(E/'cases.json',cases)
print(json.dumps(dict(rows=len(rows),cliCalls=len(rows)*4,red=[dict(id=r['id'],text=r['text'],expected=r['want'],observed=r['helper'],lanes=r['red']) for r in rows if r['red']],integrity=True,evidence=str(E)),ensure_ascii=False,indent=2))
