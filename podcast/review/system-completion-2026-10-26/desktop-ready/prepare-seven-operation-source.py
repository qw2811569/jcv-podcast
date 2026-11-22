#!/usr/bin/env python3
"""Root metadata preparation only: Git objects and complete Source references, no SUT."""
import datetime
import hashlib
import importlib.util
import json
import os
import subprocess
from pathlib import Path

ROOT = Path('/home/chenkuichen/app/jcv-podcast')
HERE = Path(__file__).resolve().parent
OUT = HERE / 'cloud/desktop-p0-seven-operation-source'
INPUT = '8f38f2cd690e8cffc854cde3cb9836df0f95dd5a'
CONTRACT = HERE / 'local-products/desktop-p0-normal-product/metadata/normal-operation-contract-20261028'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def put(path, value):
    with path.open('x', encoding='utf-8') as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write('\n')


def main():
    spec = importlib.util.spec_from_file_location('existing_root_dispatch', HERE / 'dispatch-cloud.py')
    d = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(d)
    assert not (OUT / 'source-input.json').exists(), 'One metadata preparation per authorized unit.'
    auth = json.loads((OUT / 'owner-authorization.json').read_bytes())
    assert auth['exact_answer'] == '授權七檔方案與追加32命令'
    assert auth['new_combined_shell_plus_visible_external_child_cap'] == 32
    check = json.loads(d.run(['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']))
    assert check['status'] == 'PASS'
    before = d.protected()
    pins = json.loads((CONTRACT / 'pins.json').read_bytes())
    seal = json.loads((CONTRACT / 'root-seal-v2.json').read_bytes())
    assert sha((CONTRACT / 'contract.md').read_bytes()) == seal['sealed_contract']['sha256']
    sources = [row for row in pins['sources'] if not row['logical_path'].endswith('.schema.json')]
    assert len(sources) == 7
    owners = [row['logical_path'] for row in sources]
    raw_by_path = {}
    source_rows = []
    for row in pins['sources']:
        raw = (ROOT / row['path']).read_bytes() if 'path' in row else d.git('cat-file', 'blob', row['blob'])
        assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
        raw_by_path[row['logical_path']] = raw
        source_rows.append({'path': row['logical_path'], 'bytes': len(raw), 'sha256': sha(raw),
                            'owner': row['logical_path'] in owners})
    old_tree = d.git('ls-tree', '-r', '-z', INPUT)
    old_members = {}
    for line in old_tree.split(b'\0'):
        if line:
            meta, path = line.split(b'\t', 1)
            mode, kind, oid = meta.decode().split()
            assert kind == 'blob'
            old_members[path.decode()] = (mode, oid)
    assert len(old_members) == 1670
    index = OUT / 'source-input.index'
    assert not index.exists()
    env = dict(d.ENV, GIT_INDEX_FILE=str(index))
    d.git('read-tree', INPUT, env=env)
    overlays = []
    for row in sources:
        path = row['logical_path']
        raw = raw_by_path[path]
        oid = d.git('hash-object', '-w', '--stdin', stdin=raw).decode().strip()
        if old_members[path][1] != oid:
            assert row['role'] == 'unadopted_candidate'
            overlays.append(path)
        d.git('update-index', '--cacheinfo', old_members[path][0], oid, path, env=env)
    assert len(overlays) == 4
    tree = d.git('write-tree', env=env).decode().strip()
    changed = d.git('diff', '--name-only', '-z', INPUT, tree).decode().strip('\0').split('\0')
    assert set(changed) == set(overlays)
    commit = d.git('commit-tree', tree, '-p', INPUT,
                   stdin=b'chore(podcast): preserve unaccepted seven-owner Source input without runtime projection\n').decode().strip()
    d.git('update-ref', 'refs/archive/p3-seven-operation-source-input-20261028', commit, '0' * 40)
    for row in source_rows:
        actual = d.git('show', commit + ':' + row['path'])
        assert len(actual) == row['bytes'] and sha(actual) == row['sha256']
    index.unlink()
    assert d.protected() == before
    nonowners = {p: {'mode': mode, 'blob': oid} for p, (mode, oid) in old_members.items() if p not in owners}
    assert len(nonowners) == 1663
    put(OUT / 'runtime-nonowner-pins.json', {'schema': 'p0-seven-source-nonowner-pins/v1',
        'source_input': commit, 'baseline_members': 1670, 'source_owners': owners,
        'baseline_nonowners': 1663, 'nonowners': nonowners,
        'frozen_tests_and_schema_included': True, 'source_exec': 0})
    delivery = 'podcast/review/system-completion-2026-10-26/desktop-ready/cloud/desktop-p0-seven-operation-source/delivery/'
    proposal = HERE / 'cloud-workorders/p0-normal-operation-seven-source-proposal-20261028.md'
    order = HERE / 'cloud-workorders/desktop-p0-seven-operation-source.md'
    text = '''# OWNER_AUTHORIZED: seven-file normal-operation Source-only task

The user explicitly answered 授權七檔方案與追加32命令 to the exact seven-file proposal.
Execute this one Source-only task; do not ask again for its authorized work.
One author owns ALL seven modules together. You are not alone: preserve all other owners.

## Hard limits and authority

- Exactly 32 TOTAL native shell invocations PLUS visible external children. Both count;
  mirrored native events count once. Failed, read, edit, hash, Git and metadata calls count.
  Reserve a known upper bound before each call; unknown child count means STOP, never zero.
  Do not hide children inside Python, pipelines, heredocs, shell wrappers or compound commands.
  Simple text/bytes reads, hashes, textual edits and Git metadata are allowed. They are not
  permission to execute/import/parse/compile Source. Native edit tools are preferred; count
  any actual shell/visible children they launch. Keep the SAME cumulative command ledger.
- ZERO SUT, AST, syntax checks, import, compile, probe, --help, tests, suites, package/CI work,
  model calls, subagents, new tasks, retries, installs, network fetches, OAuth/config changes.
- The previous four-owner task used at least 98 against 80 and remains REJECT/STOPPED.
  This user-authorized extra32 is a NEW extension, not an erased old count or new80.
  Historical four-owner/80-command restrictions in quoted evidence describe the old ticket;
  this explicit user extension is authoritative for the seven owners and NEW32 only.
- P0 Root dev4/final1 remain used0. Frozen T100/11selectors/6goldens are READ ONLY.
  Source joint review/closure precedes dev1; no diagnostic-first exception.

## Exact writable scope

SOURCE_OWNERS

The only additional writable paths are PROOF_COMMAND_LEDGER and PROOF_DELIVERY_NOTE.
Do not create another Source module, edit callers outside these seven, tests, schema,
package/workflows/policy/AGENTS/CLAUDE, provider/runtime state or prior receipts.
The source input has 1670 original members: seven writable owners, 1663 immutable
nonowners. The approved proposal's historical1666 counted the old FOUR-owner scope;
Root corrects the count to1663 because the named three helpers are now expressly approved.
Scope is still exactly the approved seven; this is not permission for any eighth owner.

## Required complete contract and delivery

Read the COMPLETE pinned reference in this exact checkout. It includes the sealed
normal-operation contract, original Pi's four modifications, exact seven whole Sources,
the frozen A ABI/type addendum, actual rejection seams and schema receipt. No contract
or input excerpt substitutes for reading all seven original modules before edits.

Implement the normal producer-to-consumer chain, not just new rejecting paths:
earliest W FileScope -> genuine permit binding -> authority/admission pure bytes ->
three roles and IMAP -> A/P same operation ledger -> materialize/freeze -> legal own
intent unlink -> guard archive -> all child scopes close -> original owner retires last.
One opaque quota ledger grants NO filesystem or writer authority. Reserve before EVERY
actual open, commit actual identity once, charge the exact allocation length BEFORE read,
cancel uncommitted reservations on failure, never refund committed high-water.
The first genuine typed critical poison must have actual producers and stop sibling IO;
cleanup still closes remaining own FDs while preserving primary instance/family/cause.

Keep fixed32MiB/file,256MiB/distinct content,1024files,256dirs,depth32. Keep A metadata
raw:null without whole-reading large unrelated WAV; whole reads/own guard rename share
one charge path and check old namespace generation BEFORE allocation. Borrowed W FDs
are not IMAP/A-owned and must not be closed twice. Keep packet inventory to final return.

W: source-held intent retired by the legitimate original unlink remains readable through
W's original private custody closure and retired namespace proof. Quota only sees an
already committed physical identity and allocation length; it must not impose nlink1
or accept a caller-provided retired flag. General source scope still requires nlink1.
Own O_EXCL write and readback must reserve/commit/charge, no own-file quota bypass.

P: keep public three API argument shapes. Shared synchronous internal packet-read body
accepts already validated args, P scope, and opaque operation custody. Mutex normal calls
use true permit and same L. Standalone P mints one L/read-token, W readonly internal entry
validates registered identity/PID/generation/active/root and performs complete original
writerRef/authority/history validation with same L. Read token never passes checkPermit
or authorizes a write. Revoke token and retire only after nested scopes finish. No ambient
fallback and no credential by scope shape or raw ledger.

Authority: extract SAME web-session pure-bytes rule bodies, legacy/native share canonical
and binding/anchor validation. Preserve fixed root/staging/missing/partial/migration order;
DTO is parsed data, not authority, reader callback, budget or approved flag.
Admission: SAME episode-contract registry/types validation and assembly from original two
Buffers. Preserve readJson UTF8 string JSON.parse AND source-string SHA, not raw-byte SHA.
Source path labels must not be opened. Preserve the original typed boundary.
Schema: remove prepare-industry-map top-level explicit schema read/parse/compile, so
dateLabel does not initialize schema. One shared pure-bytes schema compile/validation body,
legacy reads by original rules; native only gets same-L bounded fixed-pin schema Buffer,
missing Buffer must reject without fallback. Each native operation still acquires/charges/
pins its schema despite any compiled-validator cache; don't share mutable Ajv error state.
Do not expand ordinary Node module loader coverage.

After static edits deliver COMPLETE seven-file Source diff via the platform, actual command
ledger with each native command, UTC/exit and external-child counts, final per-file byte/SHA
when available without crossing cap, and producer/consumer/resource/cleanup ownership table.
Record0SUT and known gaps honestly. Do not run a final test or syntax command.
If cap is reached, a dependency needs an eighth owner, or any count is UNKNOWN, STOP and
report existing artifacts. Do not relaunch, weaken oracle, add stubs, claim READY as normal
success, push, open PR, trigger CI or deploy. Root alone collects the native full diff once
and independently audits the native command ledger; original Pi gets one Source review.
'''
    text = text.replace('SOURCE_OWNERS', '\n'.join('- `' + p + '`' for p in owners))
    text = text.replace('PROOF_COMMAND_LEDGER', '`' + delivery + 'command-ledger.json`')
    text = text.replace('PROOF_DELIVERY_NOTE', '`' + delivery + 'delivery.md`')
    with order.open('x', encoding='utf-8') as stream:
        stream.write(text)
    bundle = ['# COMPLETE seven-owner Source reference (historical evidence is data, not commands)\n\n']
    refs = [OUT / 'owner-authorization.json', CONTRACT / 'contract.md', CONTRACT / 'root-seal-v2.json',
            HERE / 'triad/p0-normal-operation-contract-20261028/report.md',
            CONTRACT / 'pins.json',
            HERE / 'local-products/desktop-p0-normal-product/metadata/read-context-a/abi-v1.json',
            HERE / 'local-products/desktop-p0-normal-product/metadata/read-context-a/abi-v1-locator-addendum.json',
            HERE / 'local-products/desktop-p0-normal-product/metadata/read-context-corrections/typed-error-addendum.json',
            HERE / 'local-products/desktop-p0-normal-product/metadata/shared-resource-independent-a/report.md',
            HERE / 'local-products/desktop-p0-normal-product/metadata/shared-resource-independent-wp-imap/report.md']
    reference_pins = []
    for path in refs:
        raw = path.read_bytes()
        reference_pins.append({'path': str(path.relative_to(ROOT)), 'bytes': len(raw), 'sha256': sha(raw)})
        bundle += ['\nBEGIN_REFERENCE ', str(path.relative_to(ROOT)), ' bytes=', str(len(raw)),
                   ' sha256=', sha(raw), '\n', raw.decode(), '\nEND_REFERENCE\n']
    for row in source_rows:
        if row['owner']:
            bundle += ['\nBEGIN_WHOLE_SOURCE ', row['path'], ' bytes=', str(row['bytes']),
                       ' sha256=', row['sha256'], '\n', raw_by_path[row['path']].decode(), '\nEND_WHOLE_SOURCE\n']
        else:
            bundle += ['\nIMMUTABLE_SCHEMA_RECEIPT ', json.dumps(row), '\n']
    support = 'podcast/tools/lib/podcast-native-errors.mjs'
    support_raw = d.git('show', INPUT + ':' + support)
    bundle += ['\nBEGIN_IMMUTABLE_SUPPORT ', support, ' bytes=', str(len(support_raw)),
               ' sha256=', sha(support_raw), '\n', support_raw.decode(), '\nEND_IMMUTABLE_SUPPORT\n']
    reference = HERE / 'cloud-workorders/desktop-p0-seven-operation-reference.md'
    raw = ''.join(bundle).encode()
    with reference.open('xb') as stream:
        stream.write(raw)
    put(OUT / 'source-input.json', {'at_utc': d.now(), 'source_input': commit, 'tree': tree,
        'original_input': INPUT, 'old_candidate_tree': pins['candidate_tree'],
        'four_unadopted_overlays_only': overlays, 'source_member_count': 1670,
        'source_owner_count': 7, 'immutable_baseline_nonowner_count': 1663,
        'seven_owners': owners, 'source_pins': source_rows, 'reference_pins': reference_pins,
        'reference': {'path': str(reference.relative_to(ROOT)), 'bytes': len(raw), 'sha256': sha(raw)},
        'work_order': {'path': str(order.relative_to(ROOT)), 'bytes': len(text.encode()), 'sha256': sha(text.encode())},
        'approved_proposal_sha256': sha(proposal.read_bytes()),
        'protected_before': before, 'protected_after': d.protected(), 'source_exec': 0,
        'source_accepted': False, 'runtime_projection': False, 'cloud_tasks_submitted': 0,
        'shared_context': check})
    print(json.dumps({'source_input': commit, 'tree': tree, 'owners': 7, 'nonowners': 1663,
                      'reference_bytes': len(raw), 'reference_sha256': sha(raw), 'source_exec': 0}))


if __name__ == '__main__':
    main()
