#!/usr/bin/env python3
"""Inventory already-sanitized native author commands; never infer UNKNOWN as zero."""
import argparse
import datetime
import hashlib
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def main():
    parser = argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument('--unit', required=True)
    args = parser.parse_args()
    assert re.fullmatch('[a-z0-9-]+', args.unit)
    directory = HERE / 'cloud' / args.unit
    path = directory / 'native-event-recovery/task-detail-01-ledger-candidates.json'
    raw = path.read_bytes()
    ledger = json.loads(raw)
    rows = ledger['command_event_records']
    commands = {}
    for row in rows:
        item = row['native']
        assert item['type'] == 'commandExecution'
        identity = item['id']
        command = item.get('command')
        assert isinstance(identity, str) and isinstance(command, str)
        if identity not in commands:
            commands[identity] = {'sequence': len(commands) + 1, 'id': identity,
                'command_utf8_bytes': len(command.encode()), 'command_sha256': sha(command.encode()),
                'native_command': command, 'command_actions': item.get('commandActions'),
                'mirrors': [], 'exit_codes_observed': [], 'statuses_observed': [],
                'shell_invocations': 1, 'visible_external_child_count': 'UNKNOWN_PENDING_ROOT_REVIEW',
                'source_execution': 'UNKNOWN_PENDING_ROOT_REVIEW'}
        saved = commands[identity]
        assert saved['native_command'] == command, 'Same ID, differing command; do not deduplicate.'
        saved['mirrors'].append(row['path'])
        if item.get('exitCode') not in saved['exit_codes_observed']:
            saved['exit_codes_observed'].append(item.get('exitCode'))
        if item.get('status') not in saved['statuses_observed']:
            saved['statuses_observed'].append(item.get('status'))
    result = {'schema': 'podcast-root-native-author-command-inventory/v1',
        'at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'task_id': ledger['task_id'], 'ledger_path': str(path), 'ledger_sha256': sha(raw),
        'native_records': len(rows), 'unique_shell_invocations': len(commands),
        'dedup_rule': 'Exact same command id and command bytes; original mirror paths retained',
        'combined_count': 'UNKNOWN_PENDING_EVERY_COMMAND_AND_VISIBLE_CHILD_REVIEW',
        'command_cap': 32, 'author_source_exec_cap': 0, 'commands': list(commands.values()),
        'automatic_full_ledger_attestation': ledger.get('automatic_full_ledger_attestation'),
        'source_accepted': False, 'budget_pass': False, 'product_or_test_executed_by_inventory': False}
    target = directory / 'root-native-command-inventory.json'
    with target.open('x') as stream:
        json.dump(result, stream, ensure_ascii=False, indent=2)
        stream.write('\n')
    print(json.dumps({'task_id': result['task_id'], 'records': len(rows),
                      'unique_shells': len(commands), 'combined_count': result['combined_count']}))


if __name__ == '__main__':
    main()
