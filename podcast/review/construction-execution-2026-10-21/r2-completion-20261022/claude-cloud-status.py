"""Read only this authorized Cloud session via the installed CLI's exact route.

This is API metadata readback, not the gated interactive CLI attach feature.
Credentials stay in the existing host-local store and are never printed/saved.
"""
from pathlib import Path
import datetime
import json
import os
import pwd
import sys
import urllib.error
import urllib.request

out = Path(__file__).resolve().parent
label = sys.argv[1]
assert label.replace('-', '').replace('_', '').isalnum()
home = Path(os.environ.get('HOME', pwd.getpwuid(os.geteuid()).pw_dir))
config = Path(os.environ.get('CLAUDE_CONFIG_DIR', str(home / '.claude')))
token = json.loads((config / '.credentials.json').read_text())['claudeAiOauth']['accessToken']
session = 'session_014ssXXWA8Muu1wDgc3uyMPS'
url = 'https://api.anthropic.com/v1/code/sessions/' + session
request = urllib.request.Request(url, method='GET', headers={
    'Authorization': 'Bearer ' + token,
    'Content-Type': 'application/json',
    'anthropic-version': '2023-06-01',
    'User-Agent': 'claude-code/2.1.306',
    'anthropic-client-platform': 'claude_code_cli',
})
record = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'tier': 'READONLY_API_METADATA_FROM_OFFICIAL_CLI_2.1.306_y$_ROUTE',
          'cliId': session, 'noLocalInference': True,
          'credentialsPersistedOrTransferredBetweenHosts': False}
try:
    with urllib.request.urlopen(request, timeout=15) as response:
        data = json.load(response)
        record['http'] = response.status
    value = data.get('response_shape', data)
    assert value['id'].split('_', 1)[1] == session.split('_', 1)[1]
    extra = value.get('external_metadata', {})
    record.update({
        'id': value['id'], 'status': value.get('status'),
        'workerStatus': value.get('worker_status'),
        'environmentKind': value.get('environment_kind'),
        'lastEventAt': value.get('last_event_at'),
        'requiresActionCount': len(value.get('requires_action_details_list', [])),
        'rateLimitStatus': extra.get('rate_limit_info', {}).get('status'),
        'currentBranches': extra.get('current_branches'),
        'taskSummary': value.get('task_summary'),
        'contextUsage': extra.get('context_usage'),
    })
except urllib.error.HTTPError as exc:
    record.update(http=exc.code, errorType='HTTPError')
except Exception as exc:
    record['errorType'] = type(exc).__name__
(out / ('claude-cloud-' + label + '.json')).write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(record, ensure_ascii=False))
