import datetime
import hashlib
import json
import pathlib
import re
import urllib.error
import urllib.request

OUTPUT = pathlib.Path(__file__).resolve().parent
CLI_ID = 'session_01F2FuA8tiJ6Ssfsa5Vph4yw'
INFRA_ID = 'cse_' + CLI_ID[8:]
URL = 'https://api.anthropic.com/v1/code/sessions/' + INFRA_ID
credential_file = pathlib.Path('/home/chenkuichen/.claude/.credentials.json')
token = json.loads(credential_file.read_text())['claudeAiOauth']['accessToken']
request = urllib.request.Request(URL, headers={
    'Authorization': 'Bearer ' + token,
    'Content-Type': 'application/json',
    'anthropic-version': '2023-06-01',
    'anthropic-client-platform': 'linux',
    'User-Agent': 'claude-cli/2.1.309',
})
try:
    with urllib.request.urlopen(request, timeout=20) as response:
        status, raw = response.status, response.read()
except urllib.error.HTTPError as error:
    status, raw = error.code, error.read()
envelope = json.loads(raw)
session = envelope.get('response_shape', envelope.get('session', {}))
branches = []

def collect_branch_values(value, field=()):
    if isinstance(value, dict):
        for key, child in value.items():
            collect_branch_values(child, field + (key,))
    elif isinstance(value, list):
        for index, child in enumerate(value):
            collect_branch_values(child, field + (str(index),))
    elif isinstance(value, str) and re.fullmatch(r'claude/[A-Za-z0-9_./-]{1,180}', value):
        branches.append({'field': '.'.join(field), 'value': value})

for field in ('metadata', 'external_metadata'):
    collect_branch_values(session.get(field), (field,))
native = {key: session[key] for key in (
    'id', 'title', 'status', 'worker_status', 'environment_kind',
    'last_event_at', 'updated_at',
) if key in session}
actions = session.get('requires_action_details_list', [])
receipt = {
    'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'requestMethod': 'GET', 'url': URL, 'http': status,
    'cliId': CLI_ID, 'infraId': INFRA_ID,
    'bodyBytes': len(raw), 'bodySha256': hashlib.sha256(raw).hexdigest(),
    'identityMatched': session.get('id') == INFRA_ID,
    'native': native, 'gitBranches': branches,
    'requiresActionCount': len(actions) if isinstance(actions, list) else None,
    'credentialHostEntry': str(credential_file) + ':claudeAiOauth.accessToken',
    'credentialsPersistedOrTransferred': False,
    'source': 'Installed official CLI2.1.309 Wl + EG/Nzt/Bzt/kx source functions; same validated read-only route.',
    'newCloudSession': False, 'localInference': False, 'mutations': 0,
}
if status != 200:
    receipt['errorShape'] = {key: value for key, value in envelope.items() if key in ('type', 'error')}
target = OUTPUT / ('status-' + datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '.json')
with target.open('x') as stream:
    stream.write(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(receipt, ensure_ascii=False, indent=2))
assert status == 200 and receipt['identityMatched'], 'Native existing-session status/identity mismatch; no retries performed.'
