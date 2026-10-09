#!/usr/bin/python3 -IB
"""Root-owned read-only helper. No shell, writes, or caller-provided paths."""
import hashlib
import contextlib
import json
import os
import re
import stat
import sys
from pathlib import Path

SITE = Path('/srv/jcv-imap/site')
RELEASE = re.compile(r'[0-9]{8}-[0-9]{4}-[0-9a-f]{8}', re.ASCII)


def deny():
    sys.stderr.write('IMAP_READER_DENIED\n')
    raise SystemExit(64)


def read_file(name, directory):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 5 * 1024 * 1024:
            deny()
        data = stream.read(5 * 1024 * 1024 + 1)
        if len(data) > 5 * 1024 * 1024:
            deny()
        return data


def release_file(release_id, name):
    if not RELEASE.fullmatch(release_id):
        deny()
    # Keep directory descriptors open; no path-resolution/open race can redirect
    # the root helper through a publisher-controlled symlink in a parent segment.
    with contextlib.ExitStack() as stack:
        site = os.open(SITE, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        stack.callback(os.close, site)
        releases = os.open('releases', os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=site)
        stack.callback(os.close, releases)
        folder = os.open(release_id, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=releases)
        stack.callback(os.close, folder)
        return read_file(name, folder)


def status_file():
    site = os.open(SITE, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        return read_file('status.json', site)
    finally:
        os.close(site)


def main():
    if len(sys.argv) != 1:
        deny()
    command = sys.stdin.buffer.readline(129)
    if len(command) > 128 or not command.endswith(b'\n') or sys.stdin.buffer.read(1):
        deny()
    command = command[:-1].decode('ascii')
    if command == 'status':
        output = status_file()
    elif command == 'latest':
        folder = (SITE / 'current').resolve(strict=True)
        release_id = folder.name
        if not RELEASE.fullmatch(release_id) or folder.parent != SITE / 'releases':
            deny()
        release = json.loads(release_file(release_id, 'release.json'))
        packet = release_file(release_id, 'packet.json')
        sha = hashlib.sha256(packet).hexdigest()
        if release['releaseId'] != release_id or release['files']['packet.json']['sha256'] != sha:
            deny()
        status = json.loads(status_file())
        output = (json.dumps({'releaseId': release_id, 'packetSha256': sha,
                             'marketTradeDate': release['marketTradeDate'],
                             'status': status['status'], 'statusReleaseId': status['activeReleaseId']}) + '\n').encode()
    else:
        match = re.fullmatch(r'(packet|release) ([0-9]{8}-[0-9]{4}-[0-9a-f]{8})', command, re.ASCII)
        if not match:
            deny()
        output = release_file(match[2], match[1] + '.json')
    sys.stdout.buffer.write(output)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        deny()
