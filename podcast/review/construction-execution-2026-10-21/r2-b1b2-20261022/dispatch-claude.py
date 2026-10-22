"""Send the authorized continuation to the existing official Cloud session."""
from pathlib import Path
import datetime
import hashlib
import json
import subprocess

out = Path(__file__).resolve().parent
brief = (out / 'work-order.md').read_text()
session = 'session_014ssXXWA8Muu1wDgc3uyMPS'
message = ('User explicitly continues the same task. Implement the concrete B1/B2 '
           'remediation below on the named new Cloud branch. Read the exact '
           'prior Pi findings and raw counterexamples from base. Commit/push '
           'one early checkpoint and final report; no local fallback.\n\n' + brief)
started = datetime.datetime.now(datetime.timezone.utc).isoformat()
cp = subprocess.run(
    ['/home/chenkuichen/.local/bin/claude', '-p', message,
     '--cloud', session, '--output-format', 'json'],
    cwd='/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022',
    stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    timeout=55)
for suffix, raw in [('stdout', cp.stdout), ('stderr', cp.stderr)]:
    clean = subprocess.run(
        ['bash', '/home/chenkuichen/app/test/scripts/redact-secrets-stream.sh'],
        input=raw, stdout=subprocess.PIPE, check=True).stdout
    (out / ('claude-submit.' + suffix)).write_bytes(clean)
reply = (out / 'claude-submit.stdout').read_text()
record = {'startedAt': started, 'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'sessionId': session, 'base': '0c7d58c07ea75bfc1a77426a7c0bba9a8ca55200',
          'branch': 'claude/p3-r2-b1b2-uz7ct5', 'exit': cp.returncode,
          'briefSha256': hashlib.sha256(brief.encode()).hexdigest(),
          'transport': 'official CLI follow-up to actual Anthropic Cloud; no local inference',
          'nativeReply': reply}
(out / 'claude-dispatch.json').write_text(json.dumps(record, indent=2) + '\n')
print(json.dumps(record))
raise SystemExit(cp.returncode)
