#!/usr/bin/env python3
"""Verify genuine public native reader frames, without loading any product Source."""
import argparse
import hashlib
import json
import re
import shlex
from pathlib import Path

HERE = Path(__file__).resolve().parent


def verify_frames(commands, manifest, packet):
    expected = manifest['chunks']
    reader = manifest['reader']['path']
    by_id, frames, seen = {}, [], set()
    for item in commands:
        identity = item['id']
        group = by_id.setdefault(identity, [])
        if group and group[0]['command'] != item['command']:
            raise ValueError('NATIVE_MIRROR_COMMAND_MISMATCH')
        group.append(item)
    for group in by_id.values():
        completed = [row for row in group if row.get('status') == 'completed']
        if completed:
            if len({(row.get('aggregatedOutput'), row.get('exitCode')) for row in completed}) != 1:
                raise ValueError('NATIVE_COMPLETED_MIRROR_MISMATCH')
            item = completed[-1]
        else:
            item = group[-1]
        output = item.get('aggregatedOutput', '')
        if not output.startswith('BEGIN_JCV_ASCII_'):
            continue
        if item.get('status') != 'completed' or item.get('exitCode') != 0:
            raise ValueError('READER_NOT_COMPLETE')
        if not output.isascii():
            raise ValueError('NON_ASCII_NATIVE_OUTPUT')
        header, separator, rest = output.partition('\n')
        match = re.fullmatch(r'BEGIN_JCV_ASCII_(\d+) bytes=(\d+) sha256=([0-9a-f]{64})', header)
        if not separator or match is None:
            raise ValueError('FRAME_HEADER_INVALID')
        index, size = int(match[1]), int(match[2])
        if index >= len(expected) or index in seen or index != len(frames):
            raise ValueError('FRAME_MISSING_DUPLICATE_OR_OUT_OF_ORDER')
        end = f'\nEND_JCV_ASCII_{index}\n'
        if not rest.endswith(end):
            raise ValueError('FRAME_END_MISSING')
        raw = rest[:-len(end)].encode('ascii')
        row = expected[index]
        if size != row['bytes'] or len(raw) != size or match[3] != row['sha256'] or hashlib.sha256(raw).hexdigest() != row['sha256']:
            raise ValueError('FRAME_BYTES_OR_SHA_MISMATCH')
        actions = item.get('commandActions', [])
        script = actions[0].get('command') if len(actions) == 1 else None
        if not isinstance(script, str):
            raise ValueError('ACTUAL_READER_COMMAND_MISSING')
        tokens = shlex.split(script)
        if tokens not in (['.', reader, str(index)], ['source', reader, str(index)]):
            raise ValueError('ACTUAL_READER_COMMAND_NOT_APPROVED_BUILTIN')
        seen.add(index)
        frames.append(raw)
    if len(frames) != len(expected):
        raise ValueError('NOT_ALL_FRAMES_READ')
    combined = b''.join(frames)
    if combined != packet or hashlib.sha256(combined).hexdigest() != manifest['packet']['sha256']:
        raise ValueError('PACKET_NOT_EXACT')
    sources = []
    for line in combined.splitlines():
        record = json.loads(line)
        original = record['text'].encode('utf-8')
        if len(original) != record['utf8_bytes'] or hashlib.sha256(original).hexdigest() != record['sha256']:
            raise ValueError('ORIGINAL_UTF8_NOT_EXACT')
        if record['kind'] == 'whole_source':
            sources.append(record['path'])
    if len(sources) != 7 or len(set(sources)) != 7:
        raise ValueError('SEVEN_WHOLE_SOURCES_REQUIRED')
    return {'frames': len(frames), 'packet_bytes': len(combined), 'packet_sha256': hashlib.sha256(combined).hexdigest(),
            'seven_original_utf8_sources_exact': sources, 'native_public_stdout_verified': True,
            'model_private_context_attested': False, 'product_source_loaded': False}


def main():
    parser = argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument('--unit', required=True)
    parser.add_argument('--manifest', type=Path, required=True)
    parser.add_argument('--packet', type=Path, required=True)
    args = parser.parse_args()
    assert re.fullmatch('[a-z0-9-]+', args.unit)
    directory = HERE / 'cloud' / args.unit
    submit = json.loads((directory / 'submit-receipt.json').read_bytes())
    ledger = json.loads((directory / 'native-event-recovery/task-detail-01-ledger-candidates.json').read_bytes())
    assert submit['task_id'] == ledger['task_id']
    result = verify_frames([row['native'] for row in ledger['command_event_records']],
                           json.loads(args.manifest.read_bytes()), args.packet.read_bytes())
    result['task_id'] = submit['task_id']
    result['source_accepted'] = False
    with (directory / 'root-native-ascii-readback.json').open('x') as stream:
        json.dump(result, stream, ensure_ascii=False, indent=2)
        stream.write('\n')
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
