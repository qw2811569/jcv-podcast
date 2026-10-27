"""Read the effective P3 unit inside its own CI job; never change a unit."""
import datetime
import json
import os
import pwd
import re
import socket
import subprocess


def validate(raw, *, user, host):
    if user != 'jcvp3ci' or host.split('.')[0] != 'jcv-ci-1':
        raise ValueError('P3_NATIVE_RUNNER_IDENTITY')
    fields = dict(line.split('=', 1) for line in raw.splitlines() if '=' in line)
    if set(fields) != {'RuntimeMaxUSec', 'FragmentPath', 'DropInPaths'} or not fields['FragmentPath'].startswith('/'):
        raise ValueError('P3_NATIVE_UNIT_FIELDS')
    units = {'h': 3600000000, 'min': 60000000, 's': 1000000, 'ms': 1000, 'us': 1}
    duration = fields['RuntimeMaxUSec']
    parts = re.findall(r'(\d+)(min|ms|us|h|s)', duration)
    if not parts or ''.join(n + u for n, u in parts) != duration.replace(' ', ''):
        raise ValueError('P3_NATIVE_UNIT_DURATION')
    usec = sum(int(n) * units[u] for n, u in parts)
    if usec != 3000000000:
        raise ValueError('P3_NATIVE_UNIT_BUDGET')
    return {'runtime_max_usec': usec, 'fragment_path': fields['FragmentPath'], 'drop_in_paths': fields['DropInPaths']}


def main():
    environment = os.environ.get('P3_RUNNER_ENVIRONMENT')
    if environment == 'github-hosted':
        print(json.dumps({'status': 'not_applicable', 'reason': 'GitHub-hosted runner; no CI VM unit proof'}))
        return
    if environment != 'self-hosted':
        raise ValueError('P3_RUNNER_ENVIRONMENT_REQUIRED')
    command = ['systemctl', 'show', 'jcv-p3-ci-runner.service', '-p', 'RuntimeMaxUSec', '-p', 'FragmentPath', '-p', 'DropInPaths']
    result = subprocess.run(command, check=True, capture_output=True, text=True, timeout=10)
    user, host = pwd.getpwuid(os.geteuid()).pw_name, socket.gethostname()
    record = validate(result.stdout, user=user, host=host)
    print(json.dumps({'schema': 'p3-ci-unit-readback/v1', 'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                      'status': 'PASS', 'user': user, 'host': host, 'command': command, **record}))


if __name__ == '__main__':
    main()
