import hashlib,json,re,shutil,subprocess
from pathlib import Path
OUT=Path(__file__).resolve().parent
ROOT=OUT.parents[2]
SANDBOX=OUT/'sandbox'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_text())
def write(n,x):(OUT/n).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
proposal_path=OUT/'proposed-fixes.json'; proposal=read(proposal_path)
if proposal['episode']!='ep63':raise ValueError('episode不符')
checks=[]
def run(label,script,args):
 r=subprocess.run(['node',str(SANDBOX/'tools'/script),*args],cwd=SANDBOX,capture_output=True,text=True)
 (OUT/f'{label}.log').write_text(r.stdout+r.stderr)
 checks.append({'check':label,'exit_code':r.returncode,'log':f'{label}.log'})
 if r.returncode:raise ValueError(f'{label} FAIL:{r.stderr}')
 print(f'{label}: PASS')
table=read(ROOT/'tools/asr-fixes.json')
if table.get('ep63'):raise ValueError('正式ep63段已存在，拒絕覆盖')
table_file=SANDBOX/'tools/asr-fixes.json';write_table=lambda:table_file.write_text(json.dumps(table,ensure_ascii=False,indent=2)+'\n')
args=['ep63','--srt','ep63/published-audio/asr-large-v3/ep63-firstory.srt','--model','large-v3','--audio','ep63/published-audio/ep63-firstory.mp3']
write_table();run('baseline-builder-write','build-transcript.mjs',args)
baseline=read(SANDBOX/'ep63/transcript-timing.json');formal=read(ROOT/'ep63/transcript-timing.json')
if baseline!=formal:raise ValueError('sandbox baseline與正式timing不同')
shutil.copy2(SANDBOX/'ep63/transcript-timing.json',OUT/'baseline-timing.json')
shutil.copy2(SANDBOX/'ep63/ep63-逐字稿.md',OUT/'baseline-transcript.md')
shutil.copy2(ROOT/'ep63/ep63-逐字稿.md',OUT/'formal-transcript.snapshot.md')
# 記錄既有header與current sidecar的差異；正文必須逐字相同。
formal_md=(ROOT/'ep63/ep63-逐字稿.md').read_text(); base_md=(OUT/'baseline-transcript.md').read_text()
def body(md):return [l for l in md.splitlines() if re.match(r'^\[\d{2}:\d{2}\]',l)]
if body(formal_md)!=body(base_md):raise ValueError('正式md正文與baseline不同')
header_drift=[{'formal':a,'sandbox_baseline':b} for a,b in zip(formal_md.splitlines(),base_md.splitlines()) if a!=b]
table['ep63']=proposal['fixes'];write_table()
run('builder-write','build-transcript.mjs',args)
run('builder-check','build-transcript.mjs',args+['--check'])
run('projection-write','build-transcript-reading-projection.mjs',['ep63','--root',str(SANDBOX)])
run('projection-check','build-transcript-reading-projection.mjs',['ep63','--root',str(SANDBOX),'--check'])
after=read(SANDBOX/'ep63/transcript-timing.json')
if len(baseline['cues'])!=len(after['cues']) or baseline['cue_count']!=after['cue_count']:raise ValueError('句數改變')
if {k:v for k,v in baseline.items() if k!='cues'}!={k:v for k,v in after.items() if k!='cues'}:raise ValueError('timing metadata改變')
changes=[];counts={a:0 for a,b in proposal['fixes']}
for before,current in zip(baseline['cues'],after['cues']):
 expected=before['text'];applied=[]
 for source,target in proposal['fixes']:
  if source in expected:
   counts[source]+=expected.count(source);applied.append([source,target]);expected=expected.replace(source,target)
 if current['text']!=expected:raise ValueError(f'非預期文字變更:{before["at"]}')
 if {k:v for k,v in before.items() if k!='text'}!={k:v for k,v in current.items() if k!='text'}:raise ValueError('時間碼／cue身分改變')
 if re.findall(r'[-+]?\d+(?:\.\d+)?%?',before['text'])!=re.findall(r'[-+]?\d+(?:\.\d+)?%?',current['text']):raise ValueError('阿拉伯數字／正負號／百分號變更')
 if before['text']!=current['text']:changes.append({'cue_index':before['i'],'time':before['at'],'before':before['text'],'after':current['text'],'fixes':applied})
write('applied-diff.json',changes)
remaining=[a for a,b in proposal['fixes'] if any(a in c['text'] for c in after['cues'])]
if remaining:raise ValueError(f'提案未完整命中:{remaining}')
evidence=read(OUT/'fix-evidence.json')
if [(h['from'],h['to']) for h in evidence]!=[tuple(x) for x in proposal['fixes']]:raise ValueError('evidence與proposal不一致')
srt=ROOT/'ep63/published-audio/asr-large-v3/ep63-firstory.srt'
raw=[]
for block in re.split(r'\n\s*\n',srt.read_text().strip()):
 ls=block.splitlines();ti=next(i for i,l in enumerate(ls) if '-->' in l)
 raw.append({'cue':int(ls[0]),'time':ls[ti].split(',')[0][3:],'timestamp':ls[ti],'text':' '.join(ls[ti+1:])})
global_fixes=table['global']
def glob(t):
 for a,b in sorted(global_fixes,key=lambda x:-len(x[0])):t=t.replace(a,b)
 return t
for h in evidence:
 expected=[c for c in raw if h['from'] in glob(c['text'])]
 if not all(h['from'] in c['text'] for c in expected):raise ValueError('提案來源必須在raw SRT字面命中')
 if [{k:c[k] for k in ['cue','time','timestamp','text']} for c in h['cues']]!=expected:raise ValueError('逐句來源證據有漏／錯命中')
 if h['occurrences']!=sum(glob(c['text']).count(h['from']) for c in expected) or counts[h['from']]!=h['occurrences']:raise ValueError('來源命中與實際套用數不一致')
 for ref in h['references']:
  if 'code' in ref and read(ROOT/ref['path'])[ref['code']]!=ref['entry']:raise ValueError('專名參照變更')
  if 'line' in ref and (ROOT/ref['path']).read_text().splitlines()[ref['line']-1]!=ref['text']:raise ValueError('稿件參照變更')
for key in ['needs_listening','kept_as_spoken']:
 for e in proposal[key]:
  c=raw[e['cue']-1]
  if c['text']!=e['text'] or c['time']!=e['time']:raise ValueError('疑點未命中原句')
# 兩種投影的正文必須逐句吻合，不能只靠--check的exit code。
proposed_md=(SANDBOX/'ep63/ep63-逐字稿.md').read_text()
projection=(SANDBOX/'ep63/ep63-逐字稿.notion.md').read_text()
expected_lines=[f'[{c["at"]}] {c["text"]}' for c in after['cues']]
if body(proposed_md)!=expected_lines or body(projection)!=expected_lines:raise ValueError('閱讀投影正文不一致')
# 本人明示的判斷窗口：只准替換股名，連臨場措辭與贅詞都不改。
critical=[]
for b,a in zip(baseline['cues'],after['cues']):
 if '25:46'<=b['at']<='26:17':
  if a['text']!=b['text'].replace('聯貿','聯茂'):raise ValueError('受保護判斷窗口變更')
  critical.append({'time':b['at'],'before':b['text'],'after':a['text']})
if len(critical)!=11:raise ValueError('判斷窗口覆蓋不完整')
manifest=read(OUT/'protected-before.json')
changed=[n for n,s in manifest.items() if not (ROOT/n).is_file() or sha(ROOT/n)!=s]
if changed:raise ValueError(f'受保護檔案變更:{changed}')
for scope in ['ep63','tools']:
 original={n for n in manifest if n.startswith(scope+'/')}
 current={str(p.relative_to(ROOT)) for p in (ROOT/scope).rglob('*') if p.is_file()}
 if original!=current:raise ValueError('正式scope新增／刪除檔案')
if sha(SANDBOX/'ep63/published-audio/ep63-firstory.mp3')!=read(ROOT/'ep63/published-audio-source.json')['sha256']:raise ValueError('原音檔SHA不符')
if sha(SANDBOX/'ep63/published-audio/asr-large-v3/ep63-firstory.srt')!=sha(srt):raise ValueError('隔離SRT不是原件')
receipt={'episode':'ep63','status':'PASS','scope':'isolated_proposal_build_and_projection_only',
 'proposal_sha256':sha(proposal_path),'source_srt_sha256':sha(srt),'fix_evidence_sha256':sha(OUT/'fix-evidence.json'),'applied_diff_sha256':sha(OUT/'applied-diff.json'),
 'fixes_count':len(proposal['fixes']),'needs_listening_count':len(proposal['needs_listening']),'kept_as_spoken_count':len(proposal['kept_as_spoken']),
 'checks':checks,'raw_srt_cues':len(raw),'baseline_cues':len(baseline['cues']),'proposed_cues':len(after['cues']),
 'collapsed_duplicates':after['collapsed_duplicate_cues'],'changed_cues':len(changes),'matched_occurrences':sum(counts.values()),
 'timestamps_and_cue_identity_unchanged':True,'arabic_numbers_unchanged':True,'numeric_signs_and_percent_symbols_unchanged':True,
 'only_proposed_replacements':True,'fix_evidence_raw_hits_and_application_counts_verified':True,'projection_body_equals_timing':True,
 'protected_files':len(manifest),'protected_files_unchanged':True,'protected_scope_inventory_unchanged':True,
 'protected_judgment_window':{'from':'25:46','to':'26:17','status':'PASS','only_stock_name_correction':True,'cues':critical},
 'baseline_formal_timing_equal':True,'baseline_formal_markdown_body_equal':True,'existing_formal_header_drift':header_drift,
 'header_drift_note':'正式md引用的來源政策仍含插播廣告待辨識字樣，current sidecar已明示無插播；sandbox依current sidecar重建header，正式md未改。正文baseline一致。',
 'semantic_review':'applied-diff.json逐句檢視，專名按原句角色核對；疑點不照稿猜補，數字與買賣方向保留。',
 'human_audio_listening':False,'notion_written':False,'formal_files_written':False,'git_mutated':False,
 'ancillary_voice_candidates':'隔離副本缺歷史成對稿件，post-transcript voice candidates為GAP；不屬逐字稿或閱讀投影驗收，未操作正式詞庫。',
 'sandbox_outputs_sha256':{str(p.relative_to(SANDBOX)):sha(p) for p in (SANDBOX/'ep63').iterdir() if p.is_file()}}
receipt['raw_source_occurrences']=sum(c['text'].count(h['from']) for h in evidence for c in h['cues'])
receipt['reference_files_sha256']={n:sha(ROOT/n) for n in ['ep63/draft.md','data/stock-names.json']}
receipt['validation_scripts_sha256']={n:sha(OUT/n) for n in ['prepare-proposal.py','verify-proposal.py']}
review_file=OUT/'pi-review-final.json'
if review_file.exists():
 review=read(review_file)
 receipt['pi_semantic_review']={'path':review_file.name,'sha256':sha(review_file),
  'threadId':review['structuredContent']['threadId'],
  'summary':review['structuredContent']['content'],
  'disposition':'採納；本月→本業移至待回聽、1336億補列待回聽；來源改為直接raw命中。',
  'independent_cross_model_signoff':False,'scope':'唯讀文字複核，不證明聽校、建置或正式驗收。'}
write('validation-receipt.json',receipt)
print(json.dumps({k:receipt[k] for k in ['status','fixes_count','needs_listening_count','kept_as_spoken_count','baseline_cues','proposed_cues','changed_cues','protected_files']},ensure_ascii=False))
