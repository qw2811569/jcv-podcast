"""驗證提案命中、隔離建置、原句保留與正式原件未變。"""
from pathlib import Path
import hashlib
import json
import re

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[2]
def read(path): return json.loads(path.read_text())
def require(condition, message):
    if not condition: raise RuntimeError(message)
def sha(path): return hashlib.sha256(path.read_bytes()).hexdigest()
proposal = read(OUT/'proposed-fixes.json')
fixes = proposal['fixes']
evidence = read(OUT/'fix-evidence.json')
require(len(evidence)==len(fixes)==59,'提案數量不符')
require([e['source'] for e in evidence]==[a for a,b in fixes],'命中證據與提案次序不符')
require([len(a) for a,b in fixes]==sorted([len(a) for a,b in fixes],reverse=True),'非長字串優先')
require(all(e['hits'] for e in evidence),'有未出現於原始SRT的修正')
table = read(ROOT/'tools/asr-fixes.json')
candidate_table = read(OUT/'sandbox/candidate/tools/asr-fixes.json')
require('ep61' not in table,'正式表出現ep61，需停下重新核對')
require(candidate_table==dict(table,ep61=fixes),'副本表還有非提案改動')
stages = [sorted(table['global'],key=lambda p:-len(p[0])),fixes]
def apply(text, stage):
    for a,b in stage: text=text.replace(a,b)
    return text
raw=(ROOT/'ep61/published-audio/asr-large-v3/ep61-firstory.srt').read_text()
blocks=[b.splitlines() for b in raw.strip().split('\n\n')]
original=[dict(time=b[1][3:8],text=' '.join(b[2:])) for b in blocks]
hit_counts={a:0 for a,b in fixes}
for cue in original:
    text=apply(cue['text'],stages[0])
    for a,b in fixes:
        hit_counts[a]+=text.count(a)
        text=text.replace(a,b)
require(all(n>0 for n in hit_counts.values()),'有修正被其他規則吃掉而未命中')

baseline=read(OUT/'sandbox/baseline/ep61/transcript-timing.json')
candidate=read(OUT/'sandbox/candidate/ep61/transcript-timing.json')
require(len(baseline['cues'])==len(candidate['cues'])==506,'句數變動')
changed=[]
for before,after in zip(baseline['cues'],candidate['cues']):
    require({k:v for k,v in before.items() if k!='text'}=={k:v for k,v in after.items() if k!='text'},'時間碼或cue序號變動')
    expected=apply(before['text'],fixes)
    require(after['text']==expected,'有提案以外改動')
    require(re.findall(r'\d+(?:\.\d+)?',before['text'])==re.findall(r'\d+(?:\.\d+)?',after['text']),'數字變動')
    if before['text']!=after['text']:
        changed.append(dict(time=before['at'],before=before['text'],after=after['text']))
require(read(OUT/'sandbox/baseline/ep61/collapsed-cues.json')==read(OUT/'sandbox/candidate/ep61/collapsed-cues.json'),'收斂或刪句變動')
for name in ('baseline','candidate'):
    root=OUT/'sandbox'/name
    for number in range(1,5):
        log=(root/f'validation-{number}.log').read_text()
        require('\nEXIT: 0\n' in log,f'{name} command {number} 失敗')
        require('連鎖撞車' not in log,'替換表連鎖撞車')
    source_lines=[l for l in (root/'ep61/ep61-逐字稿.md').read_text().splitlines() if re.match(r'^\[\d+:\d+\] ',l)]
    projection_lines=[l for l in (root/'ep61/ep61-逐字稿.notion.md').read_text().splitlines() if re.match(r'^\[\d+:\d+\] ',l)]
    require(source_lines==projection_lines and len(source_lines)==506,'閱讀投影正文漏句或變動')
    receipt=read(root/'ep61/transcript-receipt.json')
    require(receipt['source_audio']['verified_against_file'] is True,'隔離驗證未核對音檔SHA')
    require(receipt['review_status']=='asr_draft','冒稱完成聽校')
    for output in receipt['outputs']:
        require(sha(root/output['path'])==output['sha256'],'建置收據output SHA不符')

for group in ('needs_listening','kept_as_spoken'):
    require(all(any(e['time']==c['time'] and e['text']==c['text'] for c in original) for e in proposal[group]),'原句清單對不上SRT')
protected=read(OUT/'protected-before.json')
drift=[p for p,digest in protected.items() if not (ROOT/p).is_file() or sha(ROOT/p)!=digest]
require(not drift,f'正式原件有變動：{drift}')
require(all((ROOT/path).is_file() for path in ('ep61/draft.md','data/stock-names.json')),'專名證據不存在')
(OUT/'applied-diff.json').write_text(json.dumps(changed,ensure_ascii=False,indent=2)+'\n')
result=dict(status='PASS',scope='local_isolated_proposal_validation_only',episode='ep61',
    fixes=len(fixes),needs_listening=len(proposal['needs_listening']),kept_as_spoken=len(proposal['kept_as_spoken']),
    source_srt_cues=len(original),baseline_transcript_cues=len(baseline['cues']),candidate_transcript_cues=len(candidate['cues']),
    baseline_collapsed_duplicates=baseline['collapsed_duplicate_cues'],candidate_collapsed_duplicates=candidate['collapsed_duplicate_cues'],
    changed_cues=len(changed),replacement_occurrences=sum(hit_counts.values()),per_fix_hit_counts=hit_counts,
    builder_check='PASS',reading_projection_check='PASS',arabic_numbers_unchanged=True,
    cue_times_and_order_unchanged=True,drop_and_collapse_unchanged=True,projection_body_matches=True,
    every_fix_present_in_raw_srt=True,every_fix_effectively_applied=True,unexpected_text_changes=0,
    protected_files_checked=len(protected),protected_files_changed=drift,proposal_sha256=sha(OUT/'proposed-fixes.json'),
    source_sha256=dict(srt=sha(ROOT/'ep61/published-audio/asr-large-v3/ep61-firstory.srt'),draft=sha(ROOT/'ep61/draft.md'),
        stock_names=sha(ROOT/'data/stock-names.json'),asr_fixes=sha(ROOT/'tools/asr-fixes.json')),
    semantic_review='逐項通讀全部命中差異；普通詞有上下文限定，股名的每次命中均為同一專名；無額外機械替換誤傷。未播放音檔，不保證每項已獲聽校。',
    limitations=['未人工聽校；49句疑點保留原樣或僅修其可辨識局部。','建置器既有收斂策略保留，前三個月的相鄰重複cue被收斂1句；本提案未新增刪句。',
        '隔離複本只有本集，詞庫歸屬副產物顯示VOICE_CANDIDATES_GAP；上架廣告未分離，不參與詞庫歸屬，非逐字稿建置／投影失敗。',
        'Notion未寫入；正式修正表、EP61正式檔未改；無commit、未刪鎖。'])
(OUT/'validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k in ('status','fixes','needs_listening','kept_as_spoken','source_srt_cues','baseline_transcript_cues','candidate_transcript_cues','changed_cues','replacement_occurrences','protected_files_checked','protected_files_changed')},ensure_ascii=False))
