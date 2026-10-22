"""Submit an existing-session official Claude Cloud message, redact before save."""
import datetime
import json
from pathlib import Path
import subprocess
import sys

brief, session, output_stem = sys.argv[1:]
assert session.startswith('session_')
output = Path(output_stem)
result = subprocess.run(['/home/chenkuichen/.local/bin/claude', '-p', Path(brief).read_text(), '--cloud', session, '--output-format', 'json'], capture_output=True, timeout=90)
redactor = ['bash', '/home/chenkuichen/app/test/scripts/redact-secrets-stream.sh']
stdout = subprocess.run(redactor, input=result.stdout, capture_output=True, check=True).stdout
stderr = subprocess.run(redactor, input=result.stderr, capture_output=True, check=True).stdout
output.with_suffix('.stdout').write_bytes(stdout)
output.with_suffix('.stderr').write_bytes(stderr)
try:
    native = json.loads(stdout)
except ValueError:
    native = {'unparsed': True}
receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'exit': result.returncode, 'nativeResponse': native, 'noLocalInference': True}
output.with_suffix('.json').write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps(receipt))
raise SystemExit(result.returncode)
