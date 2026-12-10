#!/usr/bin/env python3
"""SSH forced-command entry for drive-batch-receipt.py: n8n asks over SSH, mac-mini answers with one JSON object.

The operator fixes every path and the release pin in the authorized_keys `command=`; the SSH client may only
send `receipt`, or `receipt YYYY-MM-DD` (a Taipei air date, for a check that runs after midnight), through
SSH_ORIGINAL_COMMAND. The n8n SSH node (node-ssh) puts its working directory in front, as `cd / ; receipt` or
`cd / || exit; receipt` by version; that prefix is accepted and ignored, since the client's text never runs. Before any other release code runs, SHA256SUMS must hash to --sums-sha256 and every
file it lists, this one and the receipt tool included, must match it. Stdout is one JSON object holding the
tool's summary, its receipt and the receipt's SHA-256; the exit code is the tool's (0 complete and handed
off, 3 incomplete, 5 not due, 2 error), and any failure here is exit 2. Reads only; writes nothing itself.
"""
import sys
sys.dont_write_bytecode = True
import argparse
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

SCHEMA = 'jcv-podcast-drive-batch-receipt-ssh/v1'
COMMAND = re.compile(r'(?:cd [A-Za-z0-9_./~:=@%+,-]+ (?:;|\|\| exit;) )?receipt(?: ([0-9]{4}-[0-9]{2}-[0-9]{2}))?')
RELEASE = Path(__file__).resolve().parents[2]
SELF = 'podcast/tools/drive-batch-receipt-ssh.py'
TOOL = 'podcast/tools/drive-batch-receipt.py'
TOOL_EXITS = {0, 2, 3, 5}  # a live check never replays, so 6 cannot occur
ERROR = 2
TIMEOUT = 900


def verify_release(root, sums_sha256):
    """Check the pinned release the way its launch agent does: the hash list first, then every listed file."""
    raw = (root / 'SHA256SUMS').read_bytes()
    if hashlib.sha256(raw).hexdigest() != sums_sha256:
        raise ValueError('RELEASE_SUMS_MISMATCH')
    listed = set()
    for line in raw.decode().splitlines():
        digest, relative = line.split('  ', 1)
        if hashlib.sha256((root / relative).read_bytes()).hexdigest() != digest:
            raise ValueError('RELEASE_FILE_MISMATCH ' + relative)
        listed.add(relative)
    if not {SELF, TOOL} <= listed:
        raise ValueError('RELEASE_TOOL_UNLISTED')


def main(argv=None, environ=os.environ, run=subprocess.run, release=RELEASE):
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--sums-sha256', required=True, help='SHA-256 of the pinned release SHA256SUMS')
    parser.add_argument('--podcast-root', required=True)
    parser.add_argument('--feed-state', required=True)
    parser.add_argument('--rclone-remote', required=True)
    parser.add_argument('--out-dir', required=True)
    parser.add_argument('--path', required=True, help='PATH that finds node and rclone')
    args = parser.parse_args(argv)

    # Plain ASCII JSON, so a client-sent LANG/LC_* (sshd AcceptEnv) cannot break the output's encoding.
    def fail(error):
        print(json.dumps({'schema': SCHEMA, 'exit': ERROR, 'error': error, 'drive_writes': 0}))
        return ERROR

    # No command at all (a plain `ssh host`) asks for today's receipt; anything else must match exactly.
    match = COMMAND.fullmatch(environ.get('SSH_ORIGINAL_COMMAND') or 'receipt')
    if not match:
        return fail('COMMAND_REFUSED')
    try:
        verify_release(release, args.sums_sha256)
    except (OSError, ValueError, UnicodeDecodeError) as error:
        return fail('RELEASE_UNVERIFIED ' + str(error))
    command = [sys.executable, '-I', '-B', str(release / TOOL), '--podcast-root', args.podcast_root,
               '--feed-state', args.feed_state, '--rclone-remote', args.rclone_remote, '--out-dir', args.out_dir]
    if match.group(1):
        command += ['--date', match.group(1)]
    env = {'HOME': environ.get('HOME', ''), 'TZ': 'Asia/Taipei', 'PATH': args.path, 'LANG': 'C.UTF-8'}
    try:
        done = run(command, env=env, stdin=subprocess.DEVNULL, capture_output=True, timeout=TIMEOUT)
    except subprocess.TimeoutExpired:
        return fail('TOOL_TIMEOUT')
    except OSError as error:
        return fail('TOOL_NOT_RUN ' + type(error).__name__)
    sys.stderr.buffer.write(done.stderr or b'')
    try:
        summary = json.loads(done.stdout)
    except ValueError:
        return fail('TOOL_OUTPUT_INVALID exit %d' % done.returncode)
    if done.returncode not in TOOL_EXITS or not isinstance(summary, dict) or summary.get('exit') != done.returncode:
        return fail('TOOL_EXIT_MISMATCH exit %d' % done.returncode)
    receipt = digest = None
    if summary.get('receipt'):
        path = Path(summary['receipt']).resolve()
        if Path(args.out_dir).resolve() not in path.parents:
            return fail('RECEIPT_OUTSIDE_OUT_DIR')
        try:
            raw = path.read_bytes()
            receipt, digest = json.loads(raw), hashlib.sha256(raw).hexdigest()
        except (OSError, ValueError):
            return fail('RECEIPT_UNREADABLE')
    if done.returncode == 0 and (receipt is None or receipt.get('batch_key') != summary.get('batch_key')):
        return fail('DISPATCH_WITHOUT_RECEIPT')  # n8n dedupes on batch_key, so a 0 must carry its receipt
    print(json.dumps({'schema': SCHEMA, 'exit': done.returncode, 'summary': summary,
                      'receipt_sha256': digest, 'receipt': receipt}))
    return done.returncode


if __name__ == '__main__':
    sys.exit(main())
