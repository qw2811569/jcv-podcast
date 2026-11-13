#!/usr/bin/env python3
"""Run the affected suites with empty HOME and absent external dependencies."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
CHECKS = [
    ['node', '--test', 'podcast/tools/lib/workspace-roots.test.mjs',
     'podcast/tools/lib/drive-session/bridge-local-config.test.mjs',
     'podcast/tools/finmind-research-guard.test.mjs',
     'podcast/tools/research-mainline-v3-last-trading-day.test.mjs'],
    *[[sys.executable, 'podcast/tools/'+name] for name in (
        'workspace-routing.test.py', 'dev-channel-tools.test.py', 'drive-cycle.test.py',
        'install-drive-feed.test.py', 'runtime-manifest.test.py')],
]


def main():
    with tempfile.TemporaryDirectory(prefix='p3-without-p1-') as temp:
        base = Path(temp)
        home = base/'home'; home.mkdir()
        workspace = base/'absent-workspace'
        env_file = base/'absent.env'
        assert not workspace.exists() and not env_file.exists()
        env = {**os.environ, 'HOME':str(home), 'PODCAST_WORKSPACE_ROOT':str(workspace),
               'PODCAST_ENV_FILE':str(env_file), 'PYTHONDONTWRITEBYTECODE':'1'}
        print('P1-independent: empty HOME; workspace and envFile do not exist', flush=True)
        for command in CHECKS:
            print('+ '+' '.join(command), flush=True)
            result = subprocess.run(command, cwd=ROOT, env=env)
            if result.returncode:
                return result.returncode
        print('P1-independent: PASS', flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
