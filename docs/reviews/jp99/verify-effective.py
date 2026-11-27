"""Verify only: feed the runtime checks the loaded units' effective pin pairs."""
import json
import re
import shlex
import subprocess
import sys
from pathlib import Path

KEYS = ('PODCAST_VM_CONFIG_SHA256', 'PODCAST_VM_MANIFEST_SHA256')
LANES = ('recording-preflight', 'postclose', 'release', 'biaotai-preview', 'mainline-deadline')


def pins(words, expected):
    labels = [word.partition('=') for word in words]
    values = {key: [val for name, _, val in labels if name == key] for key in KEYS}
    if any(values[k] != [v] or not re.fullmatch('[a-f0-9]{64}', v) for k, v in zip(KEYS, expected)):
        raise ValueError('EFFECTIVE_PIN_MISMATCH')
    return {k: values[k][0] for k in KEYS}


def effective(unit, receiver, envfile, expected):
    keys = ('LoadState', 'NeedDaemonReload', 'Environment', 'EnvironmentFiles', 'UnsetEnvironment')
    raw = subprocess.check_output(['systemctl', '--user', 'show', unit, '--no-pager',
                                   '--property=' + ','.join(keys)], text=True, timeout=3)
    p = dict(line.split('=', 1) for line in raw.splitlines())
    if p.get('LoadState') != 'loaded' or p.get('NeedDaemonReload') != 'no':
        raise ValueError('UNIT_NOT_RELOADED')
    if any(w.partition('=')[0] in KEYS for w in shlex.split(p.get('UnsetEnvironment', ''))):
        raise ValueError('EFFECTIVE_PIN_UNSET')
    words = shlex.split(p.get('Environment', ''))
    if not receiver:
        if p.get('EnvironmentFiles'):
            raise ValueError('LANE_ENVFILE_OVERRIDE')
        return pins(words, expected)
    if any(w.partition('=')[0] in KEYS for w in words):
        raise ValueError('RECEIVER_ENV_OVERRIDE')
    if p.get('EnvironmentFiles') != f'{envfile} (ignore_errors=no)':
        raise ValueError('RECEIVER_ENVFILE_DRIFT')
    # Accept only the two plain SHA assignments v9 installs. Do not source it.
    with envfile.open() as stream:
        raw = stream.read(4097)
    if len(raw) > 4096:
        raise ValueError('RECEIVER_PIN_FILE_FORMAT')
    lines = [s for s in raw.splitlines() if s.strip() and not s.lstrip().startswith(('#', ';'))]
    if len(lines) != len(KEYS) or any(w.partition('=')[0] not in KEYS for w in lines):
        raise ValueError('RECEIVER_PIN_FILE_FORMAT')
    return pins(lines, expected)


def verify(home, root, expected):
    node = str(home / '.local/share/node-v24.13.1-linux-x64/bin/node')
    envfile = home / '.config/jcv-podcast/drive-receive-pins.env'
    env = {'HOME': str(home), 'PATH': str(Path(node).parent) + ':/usr/bin:/bin', 'TZ': 'Asia/Taipei',
           'PYTHONDONTWRITEBYTECODE': '1', 'GIT_OPTIONAL_LOCKS': '0',
           'PODCAST_DISABLE_DESKTOP_ALERT': '1', 'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}
    for lane in (*LANES, 'receiver'):
        receiver = lane == 'receiver'
        unit = 'jcv-podcast-drive-receive.service' if receiver else f'jcv-podcast@{lane}.service'
        try:
            unit_pins = effective(unit, receiver, envfile, expected)
            cmd = (['/usr/bin/python3', '-B', 'podcast/tools/run-drive-receive-tick.py',
                    '--runtime-contract', str(root / 'deploy/drive-candidate-runtime.production.json')]
                   if receiver else [node, 'podcast/tools/run-temporary-vm-lane.mjs', '--mode', 'production-vm'])
            receipt = json.loads(subprocess.check_output(cmd + ['--verify-only'] + ([] if receiver else [lane]),
                                 cwd=root, env={**env, **unit_pins}, timeout=18, stderr=subprocess.PIPE))
            if not (receipt.get('status') == 'VERIFIED_ONLY' if receiver else receipt.get('ok') is True):
                raise ValueError('VERIFY_ONLY_FAILED')
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            print(f'JP99_VERIFY_ONLY_FAILED {lane} {type(exc).__name__}', file=sys.stderr)
            return 2
        print(f'JP99_VERIFY_ONLY_OK {lane}', flush=True)
    print('JP99_EFFECTIVE_PINS_VERIFIED 6', flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(verify(Path.home(), Path(sys.argv[1]), sys.argv[2:]))
