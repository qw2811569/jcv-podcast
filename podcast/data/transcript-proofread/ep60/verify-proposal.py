#!/usr/bin/env python3
"""驗證 EP60 提案及隔離建置，不寫正式檔、不做音聽或行情查證。"""
from pathlib import Path
import hashlib
import json
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SANDBOX = HERE / 'sandbox'


def read_json(path):
    return json.loads(path.read_text())


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def apply(text, table):
    for key in ('global', 'ep60'):
        for source, target in sorted(table[key], key=lambda item: -len(item[0])):
            text = text.replace(source, target)
    return text


proposal = read_json(HERE / 'proposed-fixes.json')
before = read_json(HERE / 'baseline-transcript-timing.json')
after = read_json(SANDBOX / 'ep60/transcript-timing.json')
original_table = read_json(ROOT / 'tools/asr-fixes.json')
new_table = read_json(SANDBOX / 'tools/asr-fixes.json')
raw_path = ROOT / 'ep60/published-audio/ep60-firstory.mlx-turbo.srt'
raw = raw_path.read_text()
require(proposal['episode'] == 'ep60', '提案集號不符')
require(new_table['ep60'] == original_table['ep60'] + proposal['fixes'], '副本混入非提案修正')
require(new_table['global'] == original_table['global'], 'global 被變更')
require(len({a for a, _ in proposal['fixes']}) == len(proposal['fixes']), '提案來源重複')
lengths = [len(a) for a, _ in proposal['fixes']]
require(lengths == sorted(lengths, reverse=True), '提案未長字串優先')

raw_cues = []
for block in re.split(r'\n{2,}', raw.strip()):
    lines = block.splitlines()
    index = next((i for i, line in enumerate(lines) if '-->' in line), None)
    if index is None:
        continue
    raw_cues.append({'time': lines[index][:12], 'text': ' '.join(lines[index + 1:]).strip()})

reasons = {
    '我們用P值8指去算': '同集04:10、15:20、15:22反覆使用估值三把尺；IP專名另見voice-profile-奎叔.md:59。只改誤聽的8指，不改價格或倍數。',
    '那載版的9月引收也剛好': '載板與9月營收同集多次出現；長串同時涵蓋舊9月引收規則，避免只改半句。',
    '像載版跟被動元件': '同集載板三雄段反覆說明此族群；版／板同音，帶前後文限定。',
    '可是股價值早還0.7': '前後為股價落後大盤及偷偷布局，值早還近音只漲了；0.7保留，不補單位。',
    '外資跟投信都小麥': '法人買賣語境；麥／買同音，保留小買程度。',
    '原版驅動晶片嘛': '緊鄰矽創專名，驅動晶片段辨識為面板；不新增公司或規格。',
    '整個族群起起漲': '前後欣興、南電、景碩同漲；只修起起／一起，保留其他重複語。',
    '928是年假第一天嘛': '下一句教師節休市，同段連假語境；年假／連假近音，928與929均保留。',
    '還六四如神': '前後開心、利多與自稱股神語境，料事如神成語；六四沒有日期或數量角色。',
    '那個招式耳機': '上下文對比有線入耳不適與比較大的Sony耳機；招／罩近音，不增補耳罩式的耳。',
    'Price印到這個股價裡面': '好訊息已反映在股價的語境；只修英文price in的轉寫。',
    '獲利瞭解': '財報公布後賣出的投資用語，瞭解／了結近音；本集兩處均為同語境。',
    '一定都是各股都一定成真': '1900多檔個別股票的語境，各／個同音；都／一定重複保留。',
    '就讓我做錄影儀': '海邊、年紀最大與其他人坐石階的上下文，坐／做同音，錄影儀／露營椅近音。',
    '大盤周報的原因': '節目既有大盤週報單元專名，周／週同音。',
    '漲停四星子': '本集緊接轉缺、漲、財四個因子，course-transfer-current.md:51、166佐證四因子；保留漲停而非改成上漲。',
    '像瑞翼': 'data/stock-names.json:7963與本集biaotai-scan.md:19的瑞昱；緊接螃蟹、網通晶片與法人敘述。',
}

evidence = []
for source, target in proposal['fixes']:
    hits = [cue for cue in raw_cues if source in cue['text']]
    require(bool(hits), f'來源未出現在原始SRT：{source}')
    require(source not in {a for a, _ in original_table['ep60'] + original_table['global']}, f'不是新增規則：{source}')
    require(source in reasons, f'缺改字理由：{source}')
    evidence.append({'from': source, 'to': target, 'raw_occurrences': hits, 'reason': reasons[source]})

require(before['cues'] == read_json(ROOT / 'ep60/transcript-timing.json')['cues'], '基線與正式稿cue不一致')
require(len(before['cues']) == len(after['cues']) == 550, '句數變更')
for key in ('total_seconds', 'recovered_gap_cues', 'recovered_cue_replacements', 'collapsed_duplicate_cues'):
    require(before[key] == after[key], f'非文字欄位變更：{key}')

# 逐cue重現global→集別順序；包含兩個既有replacement與11句補回。
recovery = read_json(ROOT / 'ep60/transcript-gap-recovery.json')
source_texts = []
for block in re.split(r'\n{2,}', raw.strip()):
    lines = block.splitlines()
    index = next((i for i, line in enumerate(lines) if '-->' in line), None)
    if index is None:
        continue
    stamp = lines[index].split(' -->')[0]
    h, m, rest = stamp.split(':')
    start = int(h) * 3600 + int(m) * 60 + float(rest.replace(',', '.'))
    text = ' '.join(lines[index + 1:]).strip()
    replacement = next((entry for entry in recovery['replace_cues'] if abs(entry['start'] - start) < 0.001), None)
    source_texts.append((start, replacement['replacement_text'] if replacement else text))
source_texts.extend((entry['start'], entry['text']) for entry in recovery['inserts'])
source_texts.sort(key=lambda cue: cue[0])
require(len(source_texts) == len(after['cues']), '重現原始cue數失敗')

changed = []
for (_, raw_text), old, new in zip(source_texts, before['cues'], after['cues']):
    require({k: v for k, v in old.items() if k != 'text'} == {k: v for k, v in new.items() if k != 'text'}, '時間或cue身分被改')
    require(old['text'] == apply(raw_text, original_table), '基線未由原始輸入重現')
    require(new['text'] == apply(raw_text, new_table), '提案之外的文字變更')
    if old['text'] == new['text']:
        continue
    hits = [entry['from'] for entry in evidence if entry['from'] in raw_text]
    require(bool(hits), '無提案對應的句子變更')
    old_numbers = re.findall(r'\d+(?:\.\d+)?', old['text'])
    new_numbers = re.findall(r'\d+(?:\.\d+)?', new['text'])
    if old_numbers != new_numbers:
        require('我們用P值8指去算' in hits and old_numbers == ['8'] and new_numbers == [], '真正數字被修改')
    changed.append({'i': old['i'], 'time': old['at'], 'raw': raw_text, 'before': old['text'], 'after': new['text'], 'rules': hits})

require(set(rule for cue in changed for rule in cue['rules']) == {a for a, _ in proposal['fixes']}, '有新增規則未命中')
for item in proposal['needs_listening']:
    matches = [cue for cue in before['cues'] if cue['at'] == item['time'] and cue['text'] == item['text']]
    require(len(matches) == 1, f'待回聽原句／時間不符：{item["time"]}')
    require(after['cues'][matches[0]['i']]['text'] == item['text'], '待回聽句被擅改')

projection = (SANDBOX / 'ep60/ep60-逐字稿.notion.md').read_text()
reading_lines = [line for line in projection.splitlines() if re.match(r'^\[\d{2}:\d{2}\] ', line)]
require(reading_lines == [f'[{cue["at"]}] {cue["text"]}' for cue in after['cues']], '投影正文順序或句數不符')
require(read_json(HERE / 'baseline-collapsed-cues.json') == read_json(SANDBOX / 'ep60/collapsed-cues.json'), '重複句或刪句紀錄變更')
protected = read_json(HERE / 'protected-inputs.json')
drift = [name for name, ident in protected.items() if not (ROOT / name).is_file() or sha(ROOT / name) != ident['sha256']]
require(not drift, f'正式檔案變更：{drift}')

(HERE / 'fix-evidence.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + '\n')
(HERE / 'changed-cues.json').write_text(json.dumps(changed, ensure_ascii=False, indent=2) + '\n')
validation = {
    'status': 'PASS', 'scope': 'isolated_proposal_text_and_build_only_not_human_listening_or_notion',
    'episode': 'ep60', 'proposal_sha256': sha(HERE / 'proposed-fixes.json'),
    'source_srt': str(raw_path.relative_to(ROOT)), 'source_srt_sha256': sha(raw_path),
    'source_audio_sha256': sha(SANDBOX / 'ep60/published-audio/ep60-firstory.mp3'),
    'baseline_exact_canonical_markdown': (HERE / 'baseline-ep60-逐字稿.md').read_bytes() == (ROOT / 'ep60/ep60-逐字稿.md').read_bytes(),
    'baseline_exact_canonical_reading_projection': (HERE / 'baseline-ep60-逐字稿.notion.md').read_bytes() == (ROOT / 'ep60/ep60-逐字稿.notion.md').read_bytes(),
    'existing_episode_rules': len(original_table['ep60']), 'new_rules': len(proposal['fixes']),
    'all_new_rules_in_raw_srt_and_hit': True, 'changed_cues': len(changed),
    'cue_count_before': len(before['cues']), 'cue_count_after': len(after['cues']),
    'timing_and_order_preserved': True, 'all_true_numbers_preserved': True,
    'numeric_glyph_exception': '04:43 P值8指→估值三把尺；IP誤聽，非實際數值',
    'recovered_gap_cues': after['recovered_gap_cues'], 'recovered_cue_replacements': after['recovered_cue_replacements'],
    'needs_listening': len(proposal['needs_listening']), 'needs_listening_all_left_unchanged': True,
    'protected_files_checked': len(protected), 'protected_files_unchanged': True,
    'builder_check_log': 'proposed-build-check.log', 'projection_check_log': 'proposed-projection-check.log',
    'limitations': ['指定large-v3 SRT與播前口播稿缺件，以現行canonical同源mlx-turbo SRT驗證。',
                   '文字改字理由與逐cue差異已核；沒有人工聽校，不代稱音檔原詞已全數確認。',
                   '獨立錄後詞庫候選因缺播前稿留GAP，不屬逐字稿建置／投影PASS。',
                   '沒有已定案shorts.json，投影0支短影音，不新增標記。'],
}
require(validation['baseline_exact_canonical_markdown'] and validation['baseline_exact_canonical_reading_projection'], '基線非正式稿exact bytes')
(HERE / 'validation.json').write_text(json.dumps(validation, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(validation, ensure_ascii=False, indent=2))
