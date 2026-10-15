#!/usr/bin/env python3
"""Capture explicit non-secret planning sources; never read local credentials."""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent / 'source-baseline.json'
PATHS = [
    'AGENTS.md', 'INDEX.md', 'podcast/INDEX.md',
    'podcast/cowork-workflow.md', 'podcast/editorial-method.md',
    'podcast/EPISODE-PLAYBOOK.md', 'podcast/episode-workflow.md',
    'podcast/production-guideline.md', 'podcast/voice-lexicon-奎叔.md',
    'podcast/pre-write-transcript-review.md', 'podcast/audience-and-tone.md',
    'podcast/card-format-system.md', 'podcast/short-video-tagging.md',
    'podcast/handoff-gate.md', 'podcast/wednesday-artifact.md',
    'podcast/tools/run-podcast-author-job.mjs',
    'podcast/tools/run-podcast-delivery-job.mjs',
    'podcast/tools/run-podcast-production-tick.mjs',
    'podcast/tools/build-cowork-brief.mjs', 'podcast/tools/build-transcript.mjs',
    'podcast/tools/lib/transcript-authority.mjs',
    'podcast/tools/lib/production-notify.mjs',
    'podcast/review/production-reliability-2026-10-09/SPEC.md',
    'podcast/review/production-interface-preview-2026-10-09/preview.html',
]

def describe():
    rows = []
    for relative in PATHS:
        path = ROOT / relative
        if path.is_symlink() or not path.is_file():
            raise SystemExit(f'Missing/non-regular planning source: {relative}')
        content = path.read_bytes()
        rows.append({'path': relative, 'bytes': len(content),
                     'sha256': hashlib.sha256(content).hexdigest()})
    return rows

if __name__ == '__main__':
    import sys
    rows = describe()
    if '--check' in sys.argv:
        before = json.loads(OUT.read_text())['sources']
        changed = [row['path'] for row, old in zip(rows, before) if row != old]
        if len(rows) != len(before) or changed:
            raise SystemExit(f'SOURCE_DRIFT: {changed}')
        print(f'PASS: {len(rows)} explicit sources unchanged (not whole-repo coverage)')
    else:
        if OUT.exists():
            raise SystemExit('Baseline already exists; do not overwrite historical evidence')
        OUT.write_text(json.dumps({'captured_at': datetime.now(timezone.utc).isoformat(),
                                   'scope': 'explicit planning sources only',
                                   'sources': rows}, ensure_ascii=False, indent=2) + '\n')
        print(f'Captured {len(rows)} explicit sources')
