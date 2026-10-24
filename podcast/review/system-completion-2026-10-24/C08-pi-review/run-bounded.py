"""Read-only candidate execution; generated output and HOME live in owned dirs."""
import datetime
import hashlib
import json
import pathlib
import subprocess
import tempfile

ROOT = pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-web-resume-r2-20261024')
OUT = pathlib.Path(__file__).parent
EVIDENCE = ROOT / 'podcast/review/system-completion-2026-10-24/C08'
NODE = '/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
VERSION = subprocess.check_output([NODE, '--version'], text=True).strip()
assert VERSION == 'v24.13.1'
RUNS = [
    ('h1-independent', [NODE, str(EVIDENCE / 'controller-h1-source-receipt-witness.mjs'), str(ROOT)]),
    ('attack-independent', [NODE, str(EVIDENCE / 'c08-b1b3-attack-matrix.mjs'), '--mode', 'new', '--module', str(ROOT / 'podcast/tools/lib/podcast-web-session.mjs')]),
    ('historical-independent', [NODE, str(ROOT / 'podcast/review/system-completion-2026-10-23/cloud/C08-B1-B3-owner-approved-pi-review/historical-resume.mjs'), str(ROOT)]),
]
with tempfile.TemporaryDirectory(prefix='c08-r2-pi-env-') as tmp:
    home = pathlib.Path(tmp) / 'home'
    home.mkdir()
    env = {'HOME': str(home), 'PATH': str(pathlib.Path(NODE).parent) + ':/usr/bin:/bin',
           'PODCAST_DISABLE_DESKTOP_ALERT': '1', 'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}
    for name, argv in RUNS:
        record = {'argv': argv, 'cwd': str(ROOT), 'node': VERSION, 'env': env,
                  'started_at': datetime.datetime.now(datetime.timezone.utc).isoformat()}
        (OUT / f'{name}.argv.json').write_text(json.dumps(record, indent=2) + '\n')
        with (OUT / f'{name}.stdout').open('wb') as out, (OUT / f'{name}.stderr').open('wb') as err:
            result = subprocess.run(argv, cwd=ROOT, env=env, stdout=out, stderr=err, timeout=120)
        (OUT / f'{name}.exit').write_text(str(result.returncode) + '\n')
        record['exit'] = result.returncode
        record['finished_at'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        for stream in ['stdout', 'stderr']:
            data = (OUT / f'{name}.{stream}').read_bytes()
            record[stream] = {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
        (OUT / f'{name}.run.json').write_text(json.dumps(record, indent=2) + '\n')
        print(name, result.returncode, flush=True)
