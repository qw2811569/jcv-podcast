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
