最終有界收尾複核：上一輪 PASS有條件。依你明列的條件/建議，read_file 加 st_nlink == 1（不依賴protected_hardlinks）、O_NONBLOCK、read(5MiB+1)與長度上限。新增hardlink/FIFO兩個測試，9 gate tests全pass。consumer與70 node tests的原件和上一輪相同。installer只有固化helper SHA更新，TOCTOU sources一次性bytes不變。本輪請只判斷這些條件是否滿足，回 PASS/BLOCK；只列真正能任意讀其他檔/寫環境/shell/破壞既有部署key 的blocking缺陷。不再擴張到非blocking重構。不要用tools、不讀其他檔、不改檔、不連網、不派工；主責负责live native readback，未宣稱你跑過live/test或完整installer流程。

## docs/imap/ops/imap-reader-gate.py
```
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

```

## docs/imap/ops/install-reader.py
```
#!/usr/bin/python3
"""Run as root through the explicitly authorized O1 administrative connection."""
import datetime
import hashlib
import json
import os
import pwd
import shutil
import tempfile
import stat
import subprocess
from pathlib import Path

EXPECTED = {'imap-reader-gate.py': '4bbd543e5818944b65a75c49644ed4111ef821bb0a0438e5b6ba568db8b3edba',
            'imap-reader-command': 'ebd4083dbc9cb186bbe3cfa16a27f12d46d7a1f70ef4460ba4340c4b00f97929',
            'reader.pub': '76bd4fce02427fab0d785ed4c494554dbb606849f9350e7d21d2c754e9df066b'}
incoming = Path('/tmp/jcv-imap-reader-install')
info = incoming.lstat()
operator_uid = int(os.environ.get('SUDO_UID', '0'))
if not stat.S_ISDIR(info.st_mode) or info.st_uid not in {0, operator_uid} or info.st_mode & 0o022:
    raise RuntimeError('Unsafe install staging directory')
sources = {name: (incoming / name).read_bytes() for name in EXPECTED}
for name, expected in EXPECTED.items():
    if hashlib.sha256(sources[name]).hexdigest() != expected:
        raise RuntimeError('Install source SHA mismatch: ' + name)
for name in ['/opt/jcv-imap', '/opt/jcv-imap/bin']:
    info = Path(name).stat()
    if info.st_uid != 0 or info.st_mode & 0o022 or Path(name).is_symlink():
        raise RuntimeError('Unsafe root helper parent: ' + name)

stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
backup = Path('/var/backups/jcv-imap-reader') / stamp
backup.mkdir(parents=True, mode=0o700)
paths = ['/opt/jcv-imap/bin/imap-reader-gate.py', '/opt/jcv-imap/bin/imap-reader-command',
         '/etc/ssh/sshd_config.d/91-jcv-imap-reader.conf', '/etc/sudoers.d/jcv-imap-reader',
         '/home/jcv-imap-reader/.ssh/authorized_keys']
previous = []
for name in paths:
    p = Path(name)
    item = {'path': name, 'existed': p.exists()}
    if p.exists():
        dest = backup / p.relative_to('/')
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, dest)
        item['sha256'] = hashlib.sha256(p.read_bytes()).hexdigest()
    previous.append(item)
deploy_paths = ['/opt/jcv-imap/bin/imap-deploy-gate', '/opt/jcv-imap/bin/imap-admin',
                '/home/jcv-imap-deploy/.ssh/authorized_keys', '/etc/sudoers.d/jcv-imap-deploy',
                '/etc/ssh/sshd_config.d/90-jcv-imap-deploy.conf']
deploy_before = {p: hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in deploy_paths}
try:
    pwd.getpwnam('jcv-imap-reader')
    raise RuntimeError('Reader account already exists; review backup before updating')
except KeyError:
    subprocess.run(['useradd', '--system', '--create-home', '--home-dir', '/home/jcv-imap-reader',
                    '--shell', '/bin/sh', 'jcv-imap-reader'], check=True)
home = Path('/home/jcv-imap-reader')
os.chown(home, 0, 0)
os.chmod(home, 0o755)
ssh = home / '.ssh'
ssh.mkdir(mode=0o755)
os.chown(ssh, 0, 0)
def atomic_install(target, data, mode):
    fd, temporary = tempfile.mkstemp(prefix='.imap-reader-stage-', dir=target.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(data)
        os.chown(temporary, 0, 0)
        os.chmod(temporary, mode)
        if target.parent == Path('/etc/sudoers.d'):
            subprocess.run(['visudo', '-cf', temporary], check=True)
        if target.parent == Path('/etc/ssh/sshd_config.d'):
            subprocess.run(['/usr/sbin/sshd', '-t', '-f', temporary], check=True)
        os.replace(temporary, target)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)

try:
    for name in ['imap-reader-gate.py', 'imap-reader-command']:
        p = Path('/opt/jcv-imap/bin') / name
        atomic_install(p, sources[name], 0o755)
    pub = sources['reader.pub'].decode('ascii').strip()
    if not pub.startswith('ssh-ed25519 ') or '\n' in pub:
        raise RuntimeError('Invalid public key')
    key = ssh / 'authorized_keys'
    atomic_install(key, ('command="/opt/jcv-imap/bin/imap-reader-command",no-pty,no-port-forwarding,'
                         'no-agent-forwarding,no-X11-forwarding,from="34.81.197.227/32" ' + pub + '\n').encode(), 0o644)
    sudo = Path('/etc/sudoers.d/jcv-imap-reader')
    atomic_install(sudo, b'jcv-imap-reader ALL=(root) NOPASSWD: /opt/jcv-imap/bin/imap-reader-gate.py ""\n', 0o440)
    config = Path('/etc/ssh/sshd_config.d/91-jcv-imap-reader.conf')
    atomic_install(config, b'''Match User jcv-imap-reader
    AuthenticationMethods publickey
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    PermitTTY no
    DisableForwarding yes
    PermitTunnel no
    ForceCommand /opt/jcv-imap/bin/imap-reader-command
Match all
''', 0o644)
    subprocess.run(['visudo', '-c'], check=True)
    subprocess.run(['/usr/sbin/sshd', '-t'], check=True)
    subprocess.run(['systemctl', 'reload', 'ssh'], check=True)
except Exception:
    for item in previous:
        target = Path(item['path'])
        source = backup / target.relative_to('/')
        if item['existed']:
            atomic_install(target, source.read_bytes(), source.stat().st_mode & 0o777)
        else:
            target.unlink(missing_ok=True)
    subprocess.run(['/usr/sbin/sshd', '-t'], check=True)
    subprocess.run(['systemctl', 'reload', 'ssh'], check=True)
    subprocess.run(['userdel', '--remove', 'jcv-imap-reader'], check=True)
    raise
deploy_after = {p: hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in deploy_paths}
if deploy_before != deploy_after:
    raise RuntimeError('Deployment key boundary changed')
receipt = {'status': 'READER_INSTALLED', 'backupRoot': str(backup), 'previous': previous,
           'sourceIp': '34.81.197.227/32', 'account': 'jcv-imap-reader',
           'groups': subprocess.check_output(['id', 'jcv-imap-reader'], text=True).strip(),
           'keyFingerprint': subprocess.check_output(['ssh-keygen', '-lf', '-'], input=sources['reader.pub']).decode().strip(),
           'installedHashes': {p: hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in paths},
           'deploymentBoundaryUnchanged': deploy_before == deploy_after, 'deploymentBoundaryHashes': deploy_after}
(backup / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps(receipt))

```
