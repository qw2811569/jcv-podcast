"""Capture bounded native Cloud status; never persist credentials or system prompts."""
import datetime
import json
from pathlib import Path
import subprocess
import sys
import urllib.request


session, output_path = sys.argv[1:]
assert session.startswith('session_')
credentials = json.loads((Path.home() / '.claude/.credentials.json').read_text())
request = urllib.request.Request(
    'https://api.anthropic.com/v1/code/sessions/' + session,
    headers={
        'Authorization': 'Bearer ' + credentials['claudeAiOauth']['accessToken'],
        'anthropic-version': '2023-06-01',
        'User-Agent': 'claude-code/2.1.309',
        'x-client-platform': 'claude_code_cli',
    },
)
with urllib.request.urlopen(request, timeout=30) as response:
    payload = json.load(response)
native = payload.get('response_shape', payload)
metadata = native.get('external_metadata', {})
receipt = {
    'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'session': session,
    'status': native.get('status'),
    'worker': native.get('worker_status'),
    'connection': native.get('connection_status'),
    'lastEvent': native.get('last_event_at'),
    'summary': native.get('post_turn_summary'),
    'branches': metadata.get('current_branches'),
    'containerVersion': metadata.get('container_cc_version'),
    'lastServedModel': metadata.get('last_served_model'),
    'actions': native.get('requires_action_details_list', []),
}
raw = (json.dumps(receipt, ensure_ascii=False, indent=2) + '\n').encode()
clean = subprocess.run(
    ['bash', '/home/chenkuichen/app/test/scripts/redact-secrets-stream.sh'],
    input=raw, capture_output=True, check=True,
).stdout
Path(output_path).write_bytes(clean)
print(clean.decode(), end='')
