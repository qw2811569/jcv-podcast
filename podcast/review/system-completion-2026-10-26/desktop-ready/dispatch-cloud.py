#!/usr/bin/env python3
"""Root controller: Git-object seed, one native Cloud submit, bounded status/diff receipts."""
import argparse
import datetime
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

ROOT = Path('/home/chenkuichen/app/jcv-podcast')
HERE = Path(__file__).resolve().parent
CLI = '/home/chenkuichen/.local/bin/codex'
ENV_ID = '6ad1968ccfd48191988f35f28ba7b8a8'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
ENV = dict(os.environ, GIT_OPTIONAL_LOCKS='0', GIT_AUTHOR_NAME='AI Codex',
           GIT_AUTHOR_EMAIL='ai+codex@local.ai', GIT_COMMITTER_NAME='AI Codex',
           GIT_COMMITTER_EMAIL='ai+codex@local.ai')

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def put(path, value):
    with path.open('x', encoding='utf-8') as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write('\n')

def run(argv, stdin=None, env=None):
    proc = subprocess.run(argv, input=stdin, cwd=ROOT, env=env or ENV,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if proc.returncode:
        raise RuntimeError(json.dumps({'argv_prefix': argv[:5], 'exit': proc.returncode,
                                      'stderr': proc.stderr.decode(errors='replace')[:2500]}))
    return proc.stdout

def git(*args, stdin=None, env=None):
    return run(['git', *args], stdin=stdin, env=env)

def protected():
    result = {}
    for name, path in [('main', ROOT), ('R2', Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')),
                       ('K2', Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024'))]:
        head = run(['git', '-C', str(path), 'rev-parse', 'HEAD']).decode().strip()
        ip = Path(run(['git', '-C', str(path), 'rev-parse', '--git-path', 'index']).decode().strip())
        if not ip.is_absolute():
            ip = path / ip
        result[name] = {'head': head, 'index_sha256': sha(ip.read_bytes())}
    return result

def source_author_limits(out):
    """Read this named owner's explicit extension; do not infer a new allowance."""
    auth_path = out / 'owner-authorization.json'
    input_path = out / 'source-input.json'
    if not auth_path.exists():
        return None
    auth = json.loads(auth_path.read_bytes())
    approved_extensions = {
        'podcast-owner-authorized-seven-source-extension/v1': ('授權七檔方案與追加32命令', 32),
        'podcast-owner-authorized-ascii-inline-source-extension/v1': ('授權ASCII方案與追加80命令', 80),
    }
    extension = approved_extensions.get(auth.get('schema'))
    if extension is None:
        return None
    source_input = json.loads(input_path.read_bytes())
    owners = source_input['seven_owners']
    answer, cap = extension
    assert auth['exact_answer'] == answer
    assert auth['new_combined_shell_plus_visible_external_child_cap'] == cap
    assert auth['author_product_exec_cap'] == 0 and len(owners) == 7
    assert len(set(owners)) == 7 and all(isinstance(p, str) and p.startswith('podcast/tools/') for p in owners)
    return {'combined_command_cap': cap, 'author_source_exec_cap': 0,
            'source_owners': owners, 'owner_authorization_sha256': sha(auth_path.read_bytes()),
            'ascii_inline_profile_required': auth['schema'] == 'podcast-owner-authorized-ascii-inline-source-extension/v1',
            'same_task_automatic_retry': False, 'old_ticket_counters_preserved': True}

def validate_ascii_inline_profile(args, out, limits):
    """Fail before sealing/spawn if the approved recovery loses its proven reader plan."""
    if not limits or not limits.get('ascii_inline_profile_required'):
        return
    assert args.inline_provider_brief and args.reference_contract, 'ASCII recovery requires the complete inline brief and pinned ASCII reference.'
    source = json.loads((out / 'source-input.json').read_bytes())
    manifest_path = ROOT / source['ascii_reader_manifest_path']
    proof_path = ROOT / source['ascii_reader_local_proof_path']
    binding_path = ROOT / source['ascii_reader_proof_binding_path']
    manifest = json.loads(manifest_path.read_bytes())
    proof = json.loads(proof_path.read_bytes())
    binding = json.loads(binding_path.read_bytes())
    packet_path = ROOT / manifest['packet']['path']
    packet = packet_path.read_bytes()
    reader = (ROOT / manifest['reader']['path']).read_bytes()
    assert args.contract.resolve() == packet_path.resolve()
    assert packet.isascii() and sha(packet) == manifest['packet']['sha256']
    assert sha(reader) == manifest['reader']['sha256']
    assert binding['reader_sha256'] == sha(reader) and binding['packet_sha256'] == sha(packet)
    assert binding['local_proof_sha256'] == sha(proof_path.read_bytes())
    assert manifest['combined_planned_upper_bound'] <= limits['combined_command_cap']
    assert manifest['planned_read_visible_external_children'] == 0
    assert proof['all50_chunk_bytes_exact'] and proof['all7_original_utf8_sources_roundtrip']
    assert proof['all_local_reader_external_children'] == 0
    assert len(manifest['chunks']) == len(proof['chunks']) == 50
    assert all(row['payload_exact'] and row['begin_end_complete'] for row in proof['chunks'])
    assert {row['path'] for row in manifest['records'] if row['kind'] == 'whole_source'} == set(limits['source_owners'])

def early_source_limits(limits):
    """Constraints must be visible before ANY context/pin/AGENTS command."""
    if limits is None:
        return b''
    assert limits['combined_command_cap'] in (32, 80) and limits['author_source_exec_cap'] == 0
    cap = limits['combined_command_cap']
    owners = limits['source_owners']
    assert len(owners) == 7 and len(set(owners)) == 7
    return (f'''FIRST-COMMAND HARD LIMITS — read before any tool or shell command.
The named user-authorized Source-only extension allows at most{cap} TOTAL native shell
invocations PLUS visible external children, including initial pin, context, repository,
AGENTS, read, edit, hash and Git commands. Reserve each call's known upper bound first.
Unknown usage is not zero. Stop before crossing{cap}; no retry, new task or local replacement.
Author SUT/AST/syntax/import/compile/probe/--help/test/package/CI/model/subagent executions=0.
Do not search the entire filesystem for AGENTS or change branches when the platform's
local branch is work: exact pinned HEAD/tree identify this Cloud checkout. Check only
applicable documented locations. The complete pinned brief remains mandatory, but its
length never postpones these limits. If it cannot be fully read within the cap, stop
without editing; do not spend the allowance first and discover its limit afterwards.
The previous98>80 stopped ticket and all historical use remain charged, not reset.
Only these seven Source paths are writable; proof paths are named in the sealed order:
''' + '\n'.join('- ' + p for p in owners) + '\nEND FIRST-COMMAND HARD LIMITS\n\n').encode()

def prepare(args, out):
    assert not (out / 'seed.json').exists(), 'Named seed already sealed.'
    assert re.fullmatch(r'(?:p3/desktop-|review/(?:desktop-|p3-))[a-z0-9-]+', args.branch)
    check = json.loads(run(['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']))
    assert check['status'] == 'PASS'
    before = protected()
    limits = source_author_limits(out)
    validate_ascii_inline_profile(args, out, limits)
    ref = 'refs/heads/' + args.branch
    assert not git('ls-remote', '--refs', 'origin', ref).strip(), 'Remote branch already exists.'
    paths = [HERE / 'owner-directive.md', args.work_order.resolve()]
    if args.contract:
        paths.append(args.contract.resolve())
    index = out / 'seed.index'
    assert not index.exists()
    env = dict(ENV, GIT_INDEX_FILE=str(index))
    git('read-tree', args.base, env=env)
    inputs = []
    for path in dict.fromkeys(paths):
        relative = str(path.relative_to(ROOT))
        assert relative.startswith('podcast/review/system-completion-2026-10-26/desktop-ready/')
        raw = path.read_bytes()
        oid = git('hash-object', '-w', '--stdin', stdin=raw).decode().strip()
        git('update-index', '--add', '--cacheinfo', '100644', oid, relative, env=env)
        inputs.append({'path': relative, 'bytes': len(raw), 'sha256': sha(raw), 'blob': oid,
                       'reference_only': bool(args.reference_contract and args.contract and
                                              path == args.contract.resolve())})
    # Materialize the full validated provider context before spawn. The native
    # API has a 100000-character limit; a Git pin carries the complete brief.
    preamble = out / 'author-preamble.md'
    if args.inline_provider_brief:
        assert limits is not None, 'Inline Source dispatch requires an explicit named owner authorization.'
        preamble.write_bytes(args.work_order.read_bytes())
    else:
        preamble.write_text('P3 desktop construction: physical Cloud checkout and write allowlist are defined by the exact sealed work order. Shared host facts do not identify the Cloud container.\n')
    body = (f'Root-authorized named construction unit {args.unit}; repository qw2811569/jcv-podcast, '
            f'branch {args.branch}, source input parent {args.base}. '
            'The separate transport prompt identifies the exact metadata seed/tree. '
            'Read and obey all pinned inputs in full before product edits or validation. '
            'Do not launch a model/task or edit outside the named owner scope. You are not alone.\n\n')
    for pin in inputs:
        if args.inline_provider_brief and pin['path'] == str(args.work_order.resolve().relative_to(ROOT)):
            # The complete work order is already the preamble, before shared facts.
            continue
        if pin['reference_only']:
            body += (f'REQUIRED FULL INPUT IN THIS CHECKOUT: {pin["path"]} '
                     f'bytes={pin["bytes"]} sha256={pin["sha256"]}; read entire pinned file to EOF.\n\n')
        else:
            raw_bytes = next(path for path in paths if str(path.relative_to(ROOT)) == pin['path']).read_bytes()
            assert len(raw_bytes) == pin['bytes'] and sha(raw_bytes) == pin['sha256']
            raw = raw_bytes.decode()
            body += f'BEGIN {pin["path"]} sha256={pin["sha256"]}\n{raw}\nEND {pin["path"]}\n\n'
    brief = run(['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py',
                 'compose', '--preamble', str(preamble)], stdin=body.encode())
    brief_path = out / 'complete-provider-brief.md'
    with brief_path.open('xb') as stream:
        stream.write(brief)
    relative = str(brief_path.relative_to(ROOT))
    oid = git('hash-object', '-w', '--stdin', stdin=brief).decode().strip()
    git('update-index', '--add', '--cacheinfo', '100644', oid, relative, env=env)
    provider_brief = {'path': relative, 'bytes': len(brief), 'sha256': sha(brief), 'blob': oid}
    tree = git('write-tree', env=env).decode().strip()
    seed = git('commit-tree', tree, '-p', args.base,
               stdin=f'chore(podcast): seal {args.unit} desktop construction brief\n'.encode()).decode().strip()
    git('update-ref', ref, seed, '0' * 40)
    git('push', 'origin', seed + ':' + ref, '--force-with-lease=' + ref + ':')
    assert git('ls-remote', '--refs', 'origin', ref).decode().strip() == seed + '\t' + ref
    assert protected() == before
    put(out / 'seed.json', {'at_utc': now(), 'unit': args.unit, 'base': args.base,
                           'seed': seed, 'tree': tree, 'branch': args.branch,
                           'inputs': inputs, 'protected': before, 'shared_context': check,
                           'provider_brief': provider_brief,
                           'author_execution_limits': limits,
                           'inline_provider_brief': args.inline_provider_brief,
                           'whole_worktree_copies': 0, 'source_accepted': False})
    index.unlink()
    print(json.dumps({'unit': args.unit, 'seed': seed, 'tree': tree, 'branch': args.branch}, ensure_ascii=False))

def submit(args, out):
    assert not (out / 'started.json').exists(), 'One native submit per unit. No automatic retry.'
    receipt = json.loads((out / 'seed.json').read_bytes())
    if receipt.get('author_execution_limits') is not None:
        assert source_author_limits(out) == receipt['author_execution_limits'], 'Recheck the exact named owner grant; never infer a new cap.'
    before = protected()
    ref = 'refs/heads/' + receipt['branch']
    assert git('ls-remote', '--refs', 'origin', ref).decode().strip() == receipt['seed'] + '\t' + ref
    inputs = []
    for pin in receipt['inputs']:
        raw = git('show', receipt['seed'] + ':' + pin['path'])
        assert sha(raw) == pin['sha256']
        inputs.append((pin, raw.decode()))
    body = (f'EXECUTE NOW. Root has authorized this named Cloud construction unit. '
            f'Use repository qw2811569/jcv-podcast, branch {receipt["branch"]}, '
            f'exact seed {receipt["seed"]}, tree {receipt["tree"]}, source input parent {receipt["base"]}. '
            'The work order identifies accepted and unaccepted inputs; a source input parent is not an adoption decision. '
            'Read and obey every exact sealed document below. Do not change the old capped tickets, '
            'launch any model/task, or edit files outside this work order. You are not alone; preserve other owners.\n\n')
    for pin, text in inputs:
        if pin.get('reference_only'):
            body += (f'REQUIRED SEALED INPUT IN THIS EXACT CHECKOUT: {pin["path"]} '
                     f'bytes={pin["bytes"]} sha256={pin["sha256"]}. '
                     'Read this entire pinned file before product edits or validation. '
                     'It contains the complete referenced source/schema/receipt bundle; '
                     'it is in the seed Git tree, not an external workspace. '
                     'This reference keeps the native Cloud argv bounded without truncating input.\n\n')
        else:
            body += f'BEGIN {pin["path"]} sha256={pin["sha256"]}\n{text}\nEND {pin["path"]}\n\n'
    preamble = out / 'author-preamble.md'
    preamble.write_text('P3 desktop construction: physical Cloud checkout and write allowlist are defined by the exact sealed work order. Shared host facts do not identify the Cloud container.\n')
    prompt = run(['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py',
                  'compose', '--preamble', str(preamble)], stdin=body.encode())
    if 'provider_brief' in receipt:
        pin = receipt['provider_brief']
        brief = git('show', receipt['seed'] + ':' + pin['path'])
        assert len(brief) == pin['bytes'] and sha(brief) == pin['sha256']
        current = json.loads(run(['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']))
        assert current['status'] == 'PASS'
        assert (current['revision'], current['stateSha256']) == (receipt['shared_context']['revision'], receipt['shared_context']['stateSha256']), 'Refresh Root metadata brief before spawn; no source execution.'
        prompt = (f'EXECUTE NOW. Root-authorized unit {args.unit}; repository qw2811569/jcv-podcast, '
                  f'branch {receipt["branch"]}, exact seed {receipt["seed"]}, tree {receipt["tree"]}, '
                  f'source input parent {receipt["base"]}.\n'
                  'The COMPLETE provider brief was materialized and validated with shared-context.py compose '
                  'before spawn and is in THIS exact Git checkout. No context or work order was omitted.\n'
                  f'{pin["path"]}\nbytes={pin["bytes"]} sha256={pin["sha256"]}\n'
                  'Before edits or validation verify this pin and READ THE ENTIRE FILE to EOF in bounded chunks; '
                  'also read every pinned input it names. The brief gives owner scope, exact commands and caps. '
                  'Only the transport prompt binds current seed/tree. Preserve all original budgets and negatives; '
                  'do not create a task/model, change frozen tests, expand ownership or stop to request already '
                  'preauthorized steps. You are not alone; preserve other owners. After final stop source edits '
                  'and validation. No push/PR/CI/production unless this exact sealed order explicitly allows it.\n').encode()
        if receipt.get('inline_provider_brief'):
            limits = receipt['author_execution_limits']
            cap = str(limits['combined_command_cap']).encode()
            cap_at = brief.find(b'<=' + cap)
            context_at = brief.find(b'JCV_SHARED_CONTEXT_BEGIN')
            assert 0 <= cap_at < context_at, 'Approved cap must precede the complete context.'
            envelope = (f'EXECUTE NOW in qw2811569/jcv-podcast; exact seed {receipt["seed"]}, '
                        f'tree {receipt["tree"]}, branch {receipt["branch"]}. '
                        'Complete validated provider brief follows inline; do not reread it with shell commands.\n\n').encode()
            prompt = envelope + brief
            assert prompt.count(brief) == 1
    # The transport envelope is the first material the author sees. Never hide
    # an approved limit after a 100KB shared-context file, even for a read-only preflight.
    if not receipt.get('inline_provider_brief'):
        prompt = early_source_limits(receipt.get('author_execution_limits')) + prompt
    text = prompt.decode()
    (out / 'actual-prompt.md').write_bytes(prompt)
    # Linux limits each argv string by bytes; a character/UTF-16 limit was a
    # controller-only false refusal before any native Cloud call.
    assert len(prompt) < 120000 and len(text) < 100000 and len(text.encode('utf-16-le')) // 2 < 100000 and '\0' not in text, 'Native API/argv prompt preflight.'
    argv = [CLI, 'cloud', 'exec', '--env', ENV_ID, '--branch', receipt['branch'], '--attempts', '1', text]
    started = {'at_utc': now(), 'unit': args.unit, 'seed': receipt['seed'], 'branch': receipt['branch'],
               'environment_id': ENV_ID, 'prompt_bytes': len(prompt), 'prompt_sha256': sha(prompt),
               'attempts': 1, 'automatic_retry': False, 'protected_before': before}
    put(out / 'started.json', started)
    proc = subprocess.run(argv, cwd=ROOT, env=ENV, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    for label, raw in [('stdout', proc.stdout), ('stderr', proc.stderr)]:
        redacted = run(['bash', '/home/chenkuichen/app/test/scripts/redact-secrets-stream.sh'], stdin=raw)
        (out / ('submit.' + label)).write_bytes(redacted)
    ids = sorted(set(re.findall(r'task_e_[a-f0-9]+', proc.stdout.decode(errors='replace'))))
    task = ids[0] if proc.returncode == 0 and len(ids) == 1 else None
    after = protected()
    result = {**started, 'completed_at_utc': now(), 'exit': proc.returncode, 'task_id': task,
              'task_url': 'https://chatgpt.com/codex/tasks/' + task if task else None,
              'stdout_bytes': len(proc.stdout), 'stderr_bytes': len(proc.stderr),
              'protected_after': after, 'protected_same': before == after,
              'state': 'TASK_CREATED_SOURCE_NOT_ACCEPTED' if task else 'FAILED_OR_UNKNOWN_NO_RESUBMIT'}
    put(out / 'submit-receipt.json', result)
    print(json.dumps(result, ensure_ascii=False))
    assert task and before == after

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['prepare', 'submit'])
    parser.add_argument('--unit', required=True)
    parser.add_argument('--base', default=BASE)
    parser.add_argument('--branch')
    parser.add_argument('--work-order', type=Path)
    parser.add_argument('--contract', type=Path)
    parser.add_argument('--reference-contract', action='store_true',
                        help='Seal the complete contract in Git; require source read instead of argv embedding.')
    parser.add_argument('--inline-provider-brief', action='store_true',
                        help='Send the complete validated brief inline; work order is its first preamble.')
    args = parser.parse_args()
    assert re.fullmatch(r'[a-z0-9-]+', args.unit) and re.fullmatch(r'[a-f0-9]{40}', args.base)
    out = HERE / 'cloud' / args.unit
    out.mkdir(parents=True, exist_ok=True)
    if args.action == 'prepare':
        assert args.branch and args.work_order
        prepare(args, out)
    else:
        submit(args, out)

if __name__ == '__main__':
    main()
