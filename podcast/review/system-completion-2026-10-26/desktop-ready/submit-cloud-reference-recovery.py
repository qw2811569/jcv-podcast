#!/usr/bin/env python3
"""Root-only recovery of a proven pre-create 413; full composed brief stays pinned in Git."""
import argparse, importlib.util, json, re, subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('root_dispatch', HERE / 'dispatch-cloud.py')
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)
p = argparse.ArgumentParser(allow_abbrev=False)
p.add_argument('--unit', required=True)
a = p.parse_args()
assert re.fullmatch(r'[a-z0-9-]+', a.unit)
out = HERE / 'cloud' / a.unit
prior = json.loads((out / 'submit-receipt.json').read_bytes())
seed = json.loads((out / 'seed.json').read_bytes())
error = (out / 'submit.stderr').read_text()
assert prior['task_id'] is None and prior['exit'] != 0
assert '413 Payload Too Large' in error and 'Prompt exceeds 100000 characters' in error
recovery = out / 'reference-recovery-01'
recovery.mkdir()
before = d.protected()
check = json.loads(d.run(['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']))
assert check['status'] == 'PASS'
d.put(recovery / 'intent.json', {
    'at_utc': d.now(), 'authorization': 'ROOT_CONTROLLER_TRANSPORT_RECOVERY_NO_SOURCE_CAP_RESET',
    'old_seed': seed['seed'], 'old_task_id': None, 'original_submit_attempts': 1,
    'old_failure': 'ACTUAL_NATIVE_API_413_PRECREATE_PROMPT_VALIDATION',
    'recovery_native_submit_limit': 1, 'same_product_dev_remaining': 3, 'same_product_final_remaining': 1,
    'full_context_materialized_before_spawn': True, 'protected_before': before, 'shared_context': check})
old = (out / 'actual-prompt.md').read_bytes()
assert d.sha(old) == prior['prompt_sha256']
marker = b'EXECUTE NOW. Root has authorized this named Cloud construction unit.'
assert old.count(marker) == 1
body = old[old.index(marker):]
brief = d.run(['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py',
               'compose', '--preamble', str(out / 'author-preamble.md')], stdin=body)
brief_path = recovery / 'complete-provider-brief.md'
brief_path.write_bytes(brief)
relative = str(brief_path.relative_to(d.ROOT))
ref = 'refs/heads/' + seed['branch']
assert d.git('ls-remote', '--refs', 'origin', ref).decode().strip() == seed['seed'] + '\t' + ref
index = recovery / 'metadata.index'
env = dict(d.ENV, GIT_INDEX_FILE=str(index))
d.git('read-tree', seed['seed'], env=env)
oid = d.git('hash-object', '-w', '--stdin', stdin=brief).decode().strip()
d.git('update-index', '--add', '--cacheinfo', '100644', oid, relative, env=env)
tree = d.git('write-tree', env=env).decode().strip()
commit = d.git('commit-tree', tree, '-p', seed['seed'],
               stdin=b'chore(podcast): pin full provider brief for bounded Cloud transport\n').decode().strip()
assert d.git('show', commit + ':' + relative) == brief
d.git('push', 'origin', commit + ':' + ref, '--force-with-lease=' + ref + ':' + seed['seed'])
assert d.git('ls-remote', '--refs', 'origin', ref).decode().strip() == commit + '\t' + ref
index.unlink()
assert d.protected() == before
prompt = f'''EXECUTE NOW in existing repository qw2811569/jcv-podcast, branch {seed['branch']}.
Root transport-only recovery: exact current seed {commit}, tree {tree}; parent {seed['seed']}.
The prior native create was REJECTED before task creation with HTTP413 Prompt exceeds100000characters.
NO prior continuation task exists; do not create another task or model. Original product dev1 remains
charged and this continuation has ONLY remaining3dev plus1final, not a reset.

The COMPLETE provider brief was materialized and verified by shared-context.py compose before spawn.
It is in THIS EXACT Git checkout, with no omitted context or work order:
{relative}
bytes={len(brief)} sha256={d.sha(brief)}
Before edits or validation, verify this pin and READ THE ENTIRE FILE to EOF in bounded chunks.
Do not truncate the brief, use only a header, or fetch an external checkout. It contains all
environment facts, owner directive and the full sealed release. The inner brief references the parent
seed {seed['seed']}; THIS transport extension is authoritative for current HEAD {commit}.
Only one extra Root metadata file changed; product/test/capture/remaining budget all remain exact.
Read the pinned input bundle named in that brief in full as well.

Own ONLY podcast/tools/podcast-apps-transport.py and podcast/tools/podcast-apps-transport.README.md.
You are not alone. Tests, golden, helpers, controllers and all other paths are READ ONLY.
Use ONLY the release's literal env -u subprocess commands, not a parent environment/config change.
Implement real IO defects; no importing test reference or changing auth policy to fit the fixture.
Every dev and final is the complete same14-case suite to natural footer, no extra load/probe/compile.
The sole final is preauthorized within THIS task after bounded concrete product fixes; do not stop
to ask Root for a continuation. If real harness error, collect footer and stop with complete proof.
After final no edits or launches. Stage only exact owner/proof allowlist and preserve all old negatives.
No push, PR, CI, production, model/task dispatch, OAuth/config changes or credential movement.
'''
raw = prompt.encode()
assert len(prompt) < 100000 and len(prompt.encode('utf-16-le')) // 2 < 100000
assert len(raw) < 120000 and '\0' not in prompt
(recovery / 'actual-short-prompt.md').write_bytes(raw)
argv = [d.CLI, 'cloud', 'exec', '--env', d.ENV_ID, '--branch', seed['branch'], '--attempts', '1', prompt]
d.put(recovery / 'started.json', {'at_utc': d.now(), 'seed': commit, 'tree': tree,
      'prompt_bytes': len(raw), 'prompt_sha256': d.sha(raw), 'brief_bytes': len(brief),
      'brief_sha256': d.sha(brief), 'attempts': 1, 'automatic_retry': False})
proc = subprocess.run(argv, cwd=d.ROOT, env=d.ENV, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
for label, data in [('stdout', proc.stdout), ('stderr', proc.stderr)]:
    (recovery / ('submit.' + label)).write_bytes(d.run(
        ['bash', '/home/chenkuichen/app/test/scripts/redact-secrets-stream.sh'], stdin=data))
ids = sorted(set(re.findall(r'task_e_[a-f0-9]+', proc.stdout.decode(errors='replace'))))
task = ids[0] if proc.returncode == 0 and len(ids) == 1 else None
after = d.protected()
receipt = {'at_utc': d.now(), 'exit': proc.returncode, 'task_id': task,
    'task_url': 'https://chatgpt.com/codex/tasks/' + task if task else None,
    'seed': commit, 'tree': tree, 'branch': seed['branch'], 'brief_path': relative,
    'brief_bytes': len(brief), 'brief_sha256': d.sha(brief), 'remaining_dev': 3,
    'remaining_final': 1, 'source_cap_reset': False, 'protected_same': before == after,
    'state': 'TASK_CREATED_SOURCE_NOT_ACCEPTED' if task else 'RECOVERY_FAILED_STOP_NO_AUTORETRY'}
d.put(recovery / 'submit-receipt.json', receipt)
print(json.dumps(receipt))
assert task and before == after
