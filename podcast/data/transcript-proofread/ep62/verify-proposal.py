import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[2]
SANDBOX = OUT / 'sandbox'
proposal_path = OUT / 'proposed-fixes.json'
proposal = json.loads(proposal_path.read_text())
# 排列待回聽時間碼，保持同時間碼原順序。
for key in ['needs_listening', 'kept_as_spoken']:
    proposal[key].sort(key=lambda item: tuple(map(int, item['time'].split(':'))))
proposal_path.write_text(json.dumps(proposal, ensure_ascii=False, indent=2) + '\n')
baseline_path = OUT / 'baseline-timing.json'
baseline = json.loads((baseline_path if baseline_path.exists() else SANDBOX / 'ep62/transcript-timing.json').read_text())
formal = json.loads((ROOT / 'ep62/transcript-timing.json').read_text())
if baseline != formal:
    raise ValueError('隔離baseline與現行正式timing不一致')
if not baseline_path.exists():
    shutil.copy2(SANDBOX / 'ep62/transcript-timing.json', baseline_path)
    shutil.copy2(SANDBOX / 'ep62/ep62-逐字稿.md', OUT / 'baseline-transcript.md')
table_file = SANDBOX / 'tools/asr-fixes.json'
table = json.loads((ROOT / 'tools/asr-fixes.json').read_text())
if table.get('ep62'):
    raise ValueError('ep62段已存在，拒絕覆盖')
table['ep62'] = proposal['fixes']
table_file.write_text(json.dumps(table, ensure_ascii=False, indent=2) + '\n')
checks = []

def run(label, script, args):
    result = subprocess.run(['node', str(SANDBOX / 'tools' / script), *args],
                            cwd=SANDBOX, capture_output=True, text=True)
    (OUT / f'{label}.log').write_text(result.stdout + result.stderr)
    checks.append({'check': label, 'exit_code': result.returncode, 'log': f'{label}.log'})
    if result.returncode != 0:
        raise ValueError(f'{label} FAIL: {result.stderr}')
    print(result.stdout.strip())

args = ['ep62', '--srt', 'ep62/published-audio/asr-large-v3/ep62-firstory.srt',
        '--model', 'large-v3', '--audio', 'ep62/published-audio/ep62-firstory.mp3']
run('builder-write', 'build-transcript.mjs', args)
run('builder-check', 'build-transcript.mjs', [*args, '--check'])
run('projection-write', 'build-transcript-reading-projection.mjs', ['ep62', '--root', str(SANDBOX)])
run('projection-check', 'build-transcript-reading-projection.mjs', ['ep62', '--root', str(SANDBOX), '--check'])
after = json.loads((SANDBOX / 'ep62/transcript-timing.json').read_text())
if len(baseline['cues']) != len(after['cues']) or baseline['cue_count'] != after['cue_count']:
    raise ValueError('句數改變')
changes = []
for before, current in zip(baseline['cues'], after['cues']):
    expected = before['text']
    applied = []
    for source, target in proposal['fixes']:
        if source in expected:
            applied.append([source, target])
            expected = expected.replace(source, target)
    if current['text'] != expected:
        raise ValueError(f'非預期文字變更: {before["at"]}')
    if {k: v for k, v in before.items() if k != 'text'} != {k: v for k, v in current.items() if k != 'text'}:
        raise ValueError('時間碼／cue身分改變')
    if re.findall(r'\d+(?:\.\d+)?', before['text']) != re.findall(r'\d+(?:\.\d+)?', current['text']):
        raise ValueError(f'數字變更: {before["at"]}')
    if current['text'] != before['text']:
        changes.append({'cue_index': before['i'], 'time': before['at'], 'before': before['text'],
                        'after': current['text'], 'fixes': applied})
(OUT / 'applied-diff.json').write_text(json.dumps(changes, ensure_ascii=False, indent=2) + '\n')
remaining = [source for source, _ in proposal['fixes'] if any(source in c['text'] for c in after['cues'])]
if remaining:
    raise ValueError(f'提案未完整命中: {remaining}')
manifest = json.loads((OUT / 'protected-before.json').read_text())
changed_protected = [name for name, sha in manifest.items()
                     if not (ROOT / name).is_file() or hashlib.sha256((ROOT / name).read_bytes()).hexdigest() != sha]
if changed_protected:
    raise ValueError(f'受保護檔案變更: {changed_protected}')
receipt = {
    'episode': 'ep62', 'status': 'PASS', 'scope': 'isolated_proposal_build_and_projection_only',
    'proposal_sha256': hashlib.sha256(proposal_path.read_bytes()).hexdigest(),
    'source_srt_sha256': hashlib.sha256((ROOT / 'ep62/published-audio/asr-large-v3/ep62-firstory.srt').read_bytes()).hexdigest(),
    'fixes_count': len(proposal['fixes']), 'needs_listening_count': len(proposal['needs_listening']),
    'kept_as_spoken_count': len(proposal['kept_as_spoken']), 'checks': checks,
    'raw_srt_cues': 744, 'baseline_cues': len(baseline['cues']), 'proposed_cues': len(after['cues']),
    'collapsed_duplicates': 6, 'changed_cues': len(changes),
    'timestamps_and_cue_identity_unchanged': True, 'arabic_numbers_unchanged': True,
    'only_proposed_replacements': True, 'protected_files': len(manifest), 'protected_files_unchanged': True,
    'semantic_review': 'applied-diff.json逐句檢視；只有原SRT命中詞局部替換，一般詞以限定上下文套用；疑點未猜補。',
    'human_audio_listening': False, 'notion_written': False,
    'ancillary_voice_candidates': '隔離副本缺歷史成對稿件，post-transcript voice candidates為GAP；非逐字稿或閱讀投影gate，不操作正式詞庫。',
}
(OUT / 'validation-receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({k: v for k, v in receipt.items() if k not in ['checks', 'semantic_review', 'ancillary_voice_candidates']}, ensure_ascii=False))
