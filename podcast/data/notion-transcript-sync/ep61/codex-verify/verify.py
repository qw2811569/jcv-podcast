from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import hashlib, json, math, re, socket, subprocess, sys

ROOT=Path('/home/chenkuichen/app/jcv-podcast/podcast')
OUT=ROOT/'data/notion-transcript-sync/ep61/codex-verify'
D=ROOT/'data/notion-transcript-sync/ep61'
checks=[]
tracked={}
def digest(data): return hashlib.sha256(data).hexdigest()
def read(p):
    p=ROOT/p if not Path(p).is_absolute() else Path(p)
    raw=p.read_bytes()
    tracked[str(p.relative_to(ROOT))]={'sha256':digest(raw),'bytes':len(raw)}
    return raw
def doc(p): return json.loads(read(p))
def check(name,condition,detail=None):
    checks.append({'check':name,'status':'PASS' if condition else 'FAIL','detail':detail})
def oid(obj): return json.dumps(obj,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def text(b): return ''.join(x.get('plain_text',x.get('text',{}).get('content','')) for x in b.get(b['type'],{}).get('rich_text',[]))
def stable(b): return {'id':b['id'],'type':b['type'],'has_children':bool(b.get('has_children')),'payload':b[b['type']]}
def project(b): return {**stable(b),'archived':bool(b.get('archived')),'in_trash':bool(b.get('in_trash')),'children':[project(x) for x in b.get('children',[])]}
def flat(bs):
    out=[]
    for b in bs: out.append(b);out.extend(flat(b.get('children',[])))
    return out

canonical=read('ep61/ep61-逐字稿.notion.md').decode()
source=read('ep61/ep61-逐字稿.md').decode()
srt=read('ep61/published-audio/asr-large-v3/ep61-firstory.srt').decode()
audio=doc('ep61/published-audio-source.json')
receipt=doc('ep61/transcript-receipt.json')
authority=doc('ep61/transcript-authority.json')
selection=doc('ep61/transcript-selection.g1.json')
timing=doc('ep61/transcript-timing.json')
collapsed=doc('ep61/collapsed-cues.json')
fixes=doc('tools/asr-fixes.json')
plan=doc(D/'notion-append-only-check-summary.json')
prefix=doc(D/'notion-append-prefix.json')
before=doc(D/'notion-append-before-blocks.json')
trees=doc(D/'notion-append-before-prefix-trees.json')
page=doc(D/'notion-append-before-page.json')
ep60=read('ep60/ep60-逐字稿.notion.md').decode()
staged=read('ep61/cowork/staged/broadcast-script.md').decode()
description=read('ep61/cowork/staged/title-and-description.md').decode()
rows=lambda s:[x for x in s.splitlines() if re.match(r'^\[\d{2,}:\d{2}\] ',x)]
canonical_rows=rows(canonical)
source_rows=rows(source)
check('canonical brief SHA',digest(canonical.encode())=='5200a3d63dd7220d53dc27ce10476b4658defe266b493bd2debb7ac277260779')
check('506 reading rows, exact ordered equality to source',len(canonical_rows)==len(source_rows)==506 and canonical_rows==source_rows)
check('heading identity and ASR status',all(x in canonical.splitlines()[0] for x in ['正式上架音檔','非錄音母帶','ASR 初稿未聽校']))
check('EP60 heading format reference',canonical.splitlines()[0]==ep60.splitlines()[0])

def seconds(stamp):
    h,m,s,ms=map(int,re.split('[:,.]',stamp.strip()))
    return h*3600+m*60+s+ms/1000
raw_cues=[]
for block in re.split(r'\n{2,}',srt.replace('\r','').strip()):
    ls=[x for x in block.splitlines() if x.strip()]
    idx=next((i for i,x in enumerate(ls) if '-->' in x),None)
    if idx is None: continue
    a,b=ls[idx].split('-->')
    t=' '.join(ls[idx+1:]).strip()
    if t: raw_cues.append({'start':seconds(a),'end':seconds(b),'text':t})
transformed=[]
fix_hits={}
for cue in raw_cues:
    t=cue['text']
    for key in ['global','ep61']:
        for a,b in sorted([x for x in fixes.get(key,[]) if x[0]!=x[1]],key=lambda x:-len(x[0])):
            if a in t:
                fix_hits[a]={'to':b,'count':fix_hits.get(a,{}).get('count',0)+t.count(a)}
                t=t.replace(a,b)
    transformed.append({**cue,'text':t})
retained=[]
removed=[]
mmss=lambda s:f'{math.floor(s/60):02d}:{math.floor(s%60):02d}'
for i,c in enumerate(transformed):
    if i and transformed[i-1]['text']==c['text']:
        removed.append({'at':mmss(c['start']),'start':round(c['start'],2),'text':c['text']})
    else: retained.append(c)
check('SRT known normalization only',len(raw_cues)==507 and len(retained)==506 and removed==collapsed['collapsed'] and not collapsed['dropped_by_drop_cues'] and not collapsed['kept_by_keep_repeats'],{'raw_srt_cues':len(raw_cues),'normalized_cues':len(retained),'collapsed':removed,'fix_hits':fix_hits})
for name in ['transcript-gap-recovery.json','drop-cues.json','keep-repeats.json','speakers.json','shorts.json']:
    check('no undeclared extra input '+name,not (ROOT/'ep61'/name).exists())
expected_timing=[{'i':i,'at':mmss(c['start']),'start':round(c['start'],2),'end':round(c['end'],2),'dur':round(c['end']-c['start'],2),'text':c['text']} for i,c in enumerate(retained)]
check('all timing cues exact vs normalized SRT',timing['cues']==expected_timing and timing['cue_count']==506 and timing['collapsed_duplicate_cues']==1 and timing['source_srt']==receipt['source_srt']['path'])
ad=audio['pre_roll_ad']
expected_lines=[f"[{mmss(c['start'])}] "+(f"[{ad['label']}] " if ad['start_seconds']<=c['start']<ad['end_seconds'] else '')+c['text'] for c in retained]
check('all 506 words and minute timecodes match normalized SRT',canonical_rows==expected_lines)
ad_indices=[i for i,c in enumerate(retained) if ad['start_seconds']<=c['start']<ad['end_seconds']]
check('pre-roll 0–27.44 seconds separated',ad['start_seconds']==0 and ad['end_seconds']==27.44 and ad_indices==list(range(7)) and retained[7]['start']==27.44 and all('非主持人口播' in canonical_rows[i] for i in ad_indices) and ad['label'] not in canonical_rows[7],{'ad_cues':len(ad_indices),'host_start_seconds':retained[7]['start']})
for role in ['source_srt','source_audio','asr_fixes','producer','outputs','episode_inputs']:
    entries=receipt[role] if isinstance(receipt[role],list) else [receipt[role]]
    for entry in entries:
        raw=read(entry['path'])
        check('receipt exact bytes '+entry['path'],digest(raw)==entry['sha256'] and len(raw)==entry['bytes'])
check('audio-source exact identity',audio['kind']=='official_published_audio_not_recording_master' and audio['sha256']==receipt['source_audio']['sha256'] and audio['path']==receipt['source_audio']['path'] and audio['bytes']==receipt['source_audio']['bytes'])
check('authority generation 1 and exact selection receipt',authority['episode']=='ep61' and authority['generation']==selection['generation']==1 and authority['selection']['path']=='ep61/transcript-selection.g1.json' and authority['selection']['sha256']==digest(read('ep61/transcript-selection.g1.json')) and authority['selection']['bytes']==len(read('ep61/transcript-selection.g1.json')))
check('selection exact source markdown and provenance',selection['selected']['path']=='ep61/ep61-逐字稿.md' and selection['selected']['sha256']==digest(source.encode()) and selection['selected']['bytes']==len(source.encode()) and selection['provenance']['transcript_receipt']['sha256']==digest(read('ep61/transcript-receipt.json')) and selection['provenance']['transcript_receipt']['path']=='ep61/transcript-receipt.json' and selection['review_status']==receipt['review_status']=='asr_draft' and selection['review_evidence'] is None)
forbidden=[r'~~',r'⟵',r'<!--',r'^>',r'辨識疑點與核對紀錄',r'短影音標題與貼文',r'ASR 疑點表',r'SHA(?:-?256)?',r'[a-f0-9]{64}',r'審核紀錄',r'驗收',r'同步回執',r'前3秒字卡',r'REVIEW_SUBJECT']
found=[pat for pat in forbidden if re.search(pat,canonical,re.M)]
check('reading projection excludes internal material',not found and len(canonical.splitlines())==508 and all(x=='' or x.startswith('# 逐字稿（') or re.match(r'^\[\d{2,}:\d{2}\] ',x) for x in canonical.splitlines()),found)
check('plain reading form, no unapproved short markers','##' not in canonical and '含 0 支短影音標記' in canonical.splitlines()[0])
check('before same page exact title',page['id']==prefix['page_id']==plan['page_id'] and prefix['page_title']==plan['page_title'] and any(v.get('type')=='title' and ''.join(x.get('plain_text',x.get('text',{}).get('content','')) for x in v.get('title',[]))==plan['page_title'] for v in page['properties'].values()))
entries=[{'index':i,'id':b['id'],'type':b['type'],'has_children':bool(b.get('has_children')),'payload_sha256':digest(oid(b[b['type']]).encode()),'tree_sha256':digest(oid(project(b)).encode())} for i,b in enumerate(trees)]
check('68 prefix entries with complete child tree hashes',len(before)==len(trees)==len(entries)==prefix['prefix_count']==68 and entries==prefix['blocks'] and all(oid({k:v for k,v in tree.items() if k!='children'})==oid(b) for b,tree in zip(before,trees)))
check('prefix snapshot hash matches supplied plan',digest(read(D/'notion-append-prefix.json'))==plan['prefix_snapshot_sha256']=='c10efbd619ce9b3bee9490d9552d20c9b6900bad677b54b1de4b14c093b4d0d5' and digest(oid(entries).encode())==prefix['prefix_sha256']==plan['prefix_sha256'] and prefix['canonical_sha256']==plan['canonical_sha256']==digest(canonical.encode()))
all_before=flat(trees)
check('68 top-level plus 2 narrative child blocks',len(all_before)==70 and len(trees[40].get('children',[]))==2 and all('逐字稿' not in text(b) and not re.match(r'^\[\d{2,}:\d{2}\]',text(b)) for b in all_before),{'top_level':len(trees),'including_children':len(all_before)})
check('last three blocks are unmodified staged closing, no extra tail',before[-3]['type']=='heading_2' and text(before[-3])=='第三段｜持倉動作' and [text(b) for b in before[-2:]]==[s for s in staged.strip().split('\n\n')[-2:]] and all(not b.get('has_children') for b in before[-3:]),[{'index':i+66,'id':b['id'],'type':b['type'],'text':text(b)} for i,b in enumerate(before[-3:])])
check('page description matches staged reading section',all(text(b).strip() in description for b in before[:9]))
check('before notes field empty',all(not v.get('rich_text',[]) for k,v in page['properties'].items() if '整理' in k and '註記' in k))
para=[]; chunk=[]
for line in canonical.splitlines()[2:]:
    if len('\n'.join(chunk+[line]))>1999: para.append('\n'.join(chunk));chunk=[line]
    else:chunk.append(line)
if chunk:para.append('\n'.join(chunk))
reconstructed=canonical.splitlines()[0]+'\n\n'+'\n'.join(para)+'\n'
check('7 append blocks independently reconstructed without text loss',len(para)==6 and reconstructed==canonical and plan['append_blocks']==7 and plan['append_type_counts']=={'heading_1':1,'paragraph':6},[len(p) for p in para])
check('append-only dry run no deletion/archive',plan['mode']=='append-only' and plan['preserved_blocks']==68 and plan['existing_transcript_blocks']==plan['delete_blocks']==plan['archive_blocks']==0 and plan['live_state']=='append' and plan['mutation_performed'] is False and plan['timecode_validation']['narrationLines']==506 and plan['timecode_validation']['allSourceLinesMatched'] is True)
source_cues=read(D/'ep61-source-cues.txt').decode()
check('dry-run cue source exactly equals canonical body',source_cues.splitlines()==canonical_rows)
cli=[]
for argv in [['node','tools/build-transcript.mjs','ep61','--srt','ep61/published-audio/asr-large-v3/ep61-firstory.srt','--model','large-v3','--check'],['node','tools/build-transcript-reading-projection.mjs','ep61','--check']]:
    r=subprocess.run(argv,cwd=ROOT,capture_output=True,text=True)
    cli.append({'argv':argv,'exit_code':r.returncode,'stdout':r.stdout,'stderr':r.stderr})
    check('read-only CLI '+' '.join(argv),r.returncode==0)
check('all audited evidence bytes unchanged during verification',all((ROOT/p).exists() and digest((ROOT/p).read_bytes())==d['sha256'] for p,d in tracked.items()))
now=datetime.now(ZoneInfo('Asia/Taipei'))
result={'verdict':'PASS' if all(x['status']=='PASS' for x in checks) else 'FAIL','verified_at':now.isoformat(),'verified_date':now.strftime('%Y-%m-%d(%a)'),'reviewer':'Codex (non-author)','physical_root':str(ROOT),'hostname':socket.gethostname(),'scope':'Local exact-byte verification of frozen before snapshots; no live Notion API request, no apply, no listening verification.','checks':checks,'cli_checks':cli,'inputs':tracked,'limitations':['原始 SRT 507 cues，既有 builder 收斂 06:22 重複句 1 筆，套用 3 條專名規則（9 次）；閱讀投影對既有 506 句零增刪改。收斂不代表已聽校確認其為幻覺。','before 全頁有與 staged 原稿不同的既有措辭與 2 個 quote 子區塊；不將其宣稱為全頁從未手改。頁尾最後 3 blocks 與 staged 結尾相符，無額外頁尾；所有 68 blocks 及子區塊原樣保留。','本次只驗既有 before 快照；Claude apply 前由既有工具 fresh-fetch 核對固定前綴及 canonical SHA。']}
(OUT/'verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'verdict':result['verdict'],'checks':len(checks),'failures':[x for x in checks if x['status']=='FAIL'],'raw_srt_cues':len(raw_cues),'reading_cues':len(canonical_rows),'fix_hits':fix_hits,'report':str(OUT/'verification.json')},ensure_ascii=False,indent=2))
sys.exit(0 if result['verdict']=='PASS' else 1)
