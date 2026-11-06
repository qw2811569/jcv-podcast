#!/usr/bin/env python3
"""Read historical SRT/rules, never run their writers or modify episode outputs."""
import argparse
from pathlib import Path
import hashlib
import json
import re
from difflib import SequenceMatcher


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        nxt = [i]
        for j, y in enumerate(b, 1):
            nxt.append(min(nxt[-1] + 1, row[j] + 1, row[j-1] + (x != y)))
        row = nxt
    return row[-1]


def measure(repo, today_root=None):
    table_path = repo / 'podcast/tools/asr-fixes.json'
    table = json.loads(table_path.read_text())
    results, identities, patches = [], [], []
    def read(file):
        raw = file.read_bytes()
        identities.append({'path': str(file.relative_to(repo)) if file.is_relative_to(repo) else str(file), 'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw)})
        return raw.decode()
    read(table_path)
    for ep in ('ep60', 'ep61', 'ep62', 'ep63', 'ep66', 'ep69'):
        historical = repo / 'podcast/data/transcript-proofread' / ep / 'proposed-fixes.json'
        today = (today_root or repo / '.tmp/transcript-correction') / f'{ep}.fixes.json'
        proposal = historical if historical.exists() else today
        srt_candidates = sorted((repo / 'podcast' / ep).rglob('*.srt'))
        if ep in ('ep66', 'ep69'):
            srt_candidates = ([today_root / f'{ep}-audio.srt'] if today_root else sorted((repo / '.tmp/transcript-correction' / ep).rglob('*.srt'))) or srt_candidates
        # Historical scripts record the exact original SRT filename.
        receipt = repo / 'podcast/data/transcript-proofread' / ep / 'sandbox' / ep / 'transcript-receipt.json'
        if receipt.exists():
            declared = json.loads(receipt.read_text()).get('source_srt', {}).get('path')
            if declared and (repo / 'podcast' / declared).exists():
                srt_candidates = [repo / 'podcast' / declared]
        if not srt_candidates or not proposal.exists():
            results.append({'episode': ep, 'status': 'missing', 'srt_candidates': [str(p) for p in srt_candidates]})
            continue
        # The selected path and digest are retained so ambiguity is reviewable.
        srt = srt_candidates[0]
        cues = []
        for block in re.split(r'\n\s*\n', read(srt).replace('\r', '').strip()):
            lines = block.splitlines()
            idx = next((i for i, l in enumerate(lines) if '-->' in l), None)
            if idx is not None:
                cues.append(' '.join(lines[idx+1:]).strip())
        p = json.loads(read(proposal))
        pairs = p['fixes'] if isinstance(p, dict) else p
        rules = []
        for pair in table.get('global', []) + table.get(ep, []) + pairs:
            if pair[0] != pair[1] and pair not in rules:
                rules.append(pair)
        rules.sort(key=lambda p: len(p[0]), reverse=True)
        changed, total_d, denominator = [], 0, 0
        hits = {a: 0 for a, _ in rules}
        for i, raw in enumerate(cues):
            out = raw
            for a, b in rules:
                hits[a] += out.count(a)
                out = out.replace(a, b.replace('〔ASR·待確認〕',''))
            d = distance(raw, out)
            total_d += d
            denominator += max(len(raw), len(out))
            if not d:
                continue
            changed.append({'cue': i + 1, 'distance': d, 'ratio': d / max(len(raw), len(out))})
            for tag, a, b, c, e in SequenceMatcher(None, raw, out, autojunk=False).get_opcodes():
                if tag != 'equal':
                    patches.append({'episode': ep, 'cue': i+1, 'length': max(b-a, e-c), 'distance': distance(raw[a:b], out[c:e])})
        results.append({'episode': ep, 'status': 'measured', 'srt': str(srt.relative_to(repo)) if srt.is_relative_to(repo) else str(srt),
            'cues': len(cues), 'changed_cues': len(changed), 'distance': total_d,
            'denominator': denominator, 'rate': total_d / denominator,
            'max_cue_distance': max((c['distance'] for c in changed), default=0),
            'max_cue_ratio': max((c['ratio'] for c in changed), default=0),
            'zero_hit_rules': [a for a, n in hits.items() if not n],
            'max_rule_length': max(max(len(a), len(b)) for a,b in rules)})
    report = repo / '.tmp/transcript-correction/report.md'
    if report.exists(): read(report)
    return {'schema': 'asr-correction-calibration/v1', 'method': 'Unicode codepoint Levenshtein; raw SRT plus historical global/episode/proposed rules, longest first; markers excluded; zero hits explicit; SequenceMatcher minimal spans',
        'caveat': 'Historical corrections include numeric/semantic changes forbidden in automatic mode; limits are anomaly gates, not quality proof.',
        'episodes': results, 'max_span_length': max(p['length'] for p in patches),
        'max_span_distance': max(p['distance'] for p in patches), 'inputs': identities}

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, required=True)
    parser.add_argument('--today-root', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = measure(args.repo, args.today_root)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({k:v for k,v in result.items() if k != 'inputs'}, ensure_ascii=False))
