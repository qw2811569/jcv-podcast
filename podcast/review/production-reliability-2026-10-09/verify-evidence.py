#!/usr/bin/env python3
"""Verify review artifacts; write only the generated review evidence manifest."""
import collections
import datetime
import hashlib
import json
import pathlib
import re
import socket
import subprocess


directory = pathlib.Path(__file__).resolve().parent
root = directory.parents[2]
output = directory / 'mutual-evidence-manifest.json'


def identity(file):
    data = file.read_bytes()
    return {'path': str(file.relative_to(root)),
            'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data)}


def check(condition, message):
    if not condition:
        raise SystemExit(f'FAIL: {message}')


subject = identity(directory / 'SPEC.md')['sha256']
check(subject == 'cf856843ca95668e68ee3432ab176dd0974db94686a46ec22d4b6c431a8eabb2',
      'final SPEC changed after signoff')
check((directory / 'SPEC.md').read_bytes() == (directory / 'r8/spec-input.md').read_bytes(),
      'final subject differs from review snapshot')

rounds = []
for number in range(2, 9):
    folder = directory / f'r{number}'
    digest = identity(folder / 'spec-input.md')['sha256']
    claude = json.loads((folder / 'claude-output.json').read_text())
    check(claude.get('subtype') == 'success' and claude.get('is_error') is False,
          f'Claude R{number} did not finish successfully')
    check((folder / 'claude-review.md').read_text() == claude['result'] + '\n',
          f'Claude R{number} extraction does not match raw result')
    reviewers = {}
    for name in ('claude', 'codex'):
        text = (folder / f'{name}-review.md').read_text()
        match = re.search(r'SUBJECT_SHA256=([0-9a-f]{64})', text)
        verdict = re.search(r'VERDICT=(ACCEPT|REVISE)', text)
        check(match and match[1] == digest and verdict,
              f'{name} R{number} subject/verdict missing or mismatched')
        reviewers[name] = verdict[1]
    rounds.append({'round': number, 'subject_sha256': digest,
                   'reviewers': reviewers, 'claude_cli_success': True,
                   'claude_num_turns': claude.get('num_turns'),
                   'claude_fast_mode_state': claude.get('fast_mode_state')})

for name in ('pi', 'claude', 'codex'):
    text = (directory / f'r8/{name}-review.md').read_text()
    for value in (f'SUBJECT_SHA256={subject}', 'VERDICT=ACCEPT', 'BLOCKERS=0', 'P2=0'):
        check(value in text, f'final {name} signoff missing {value}')

old = json.loads((directory / 'evidence-manifest.json').read_text())
sources = []
for row in old['files']:
    if not row['path'].startswith('podcast/tools/'):
        continue
    file = root / row['path']
    check(file.resolve().is_relative_to(root / 'podcast/tools'), 'source escaped tools root')
    current = identity(file)
    check(current['sha256'] == row['sha256'], f'source drift: {row["path"]}')
    sources.append(current)

samples = []
for episode in ('ep52', 'ep53', 'ep57', 'ep60', 'ep61'):
    file = root / 'podcast' / episode / 'published-audio-source.json'
    samples.append({**identity(file), 'episode': episode,
                    'transcript_receipt_exists': (file.parent / 'transcript-receipt.json').exists()})

files = []
for file in sorted(directory.rglob('*')):
    if not file.is_file() or file == output:
        continue
    if file.suffix == '.md':
        fences = sum(line.startswith('```') for line in file.read_text().splitlines())
        check(fences % 2 == 0, f'unbalanced code fences: {file}')
    files.append(identity(file))

log = (directory / 'r8/codex-run.log').read_text()
notifications = collections.Counter(re.findall(
    r'^mcp: codebase-memory-mcp/(\w+) \(completed\)$', log, re.MULTILINE))
check({'index_status', 'search_graph', 'trace_path', 'check_index_coverage'} <= notifications.keys(),
      'Codex R8 native MCP completion notifications missing')

manifest = {
    'schema': 'podcast-mutual-design-review-evidence/v1',
    'observed_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'host': socket.gethostname().split('.')[0],
    'git_head_observed': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
    'scope': 'design signoff and document/source verification; no feature or production acceptance',
    'shared_context_revision_observed': 5,
    'graph_generation_observed': '2026-10-07T14:05:35Z',
    'graph_limitations': 'fast mode; 188 excluded; changed metadata checked against current source',
    'final_subject_sha256': subject,
    'final_signoffs': {name: {'verdict': 'ACCEPT', 'blockers': 0, 'p2': 0}
                       for name in ('pi', 'claude', 'codex')},
    'rounds': rounds,
    'codex_r8_native_mcp_completed_notifications': dict(notifications),
    'claude_tool_evidence_scope': 'detailed reviewer MCP report in successful CLI JSON; '
                                  'local launcher uses no-session-persistence, not a raw tool-wire audit',
    'billing_evidence_scope': 'native subscription login observed earlier; extra usage and invoice unverified',
    'runtime_sources_unchanged_from_initial_evidence': sources,
    'public_metadata_samples_not_exhaustive': samples,
    'files': files,
}
output.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
print(f'PASS: final three-party subject/signoffs, {len(rounds)} exchange rounds, '
      f'{len(sources)} unchanged sources, {len(files)} artifact hashes; no runtime tests run')
