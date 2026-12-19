import sys
sys.dont_write_bytecode = True
import contextlib, hashlib, importlib.util, io, json, subprocess, tempfile, unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('drive_batch_receipt_ssh', Path(__file__).with_name('drive-batch-receipt-ssh.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

FIXED = ['--podcast-root', '/p/podcast', '--feed-state', '/s/state', '--rclone-remote', 'gdrive:']
PATH = '/n/bin:/usr/bin:/bin'


def sha(raw): return hashlib.sha256(raw).hexdigest()


class Release:
    """A pinned release laid out like the installer's: listed files plus SHA256SUMS."""
    def __init__(self, root):
        self.root = Path(root) / 'release'
        self.out = Path(root) / 'receipts'
        listed = (m.SELF, m.TOOL, 'podcast/tools/drive-batch-plan.mjs', 'podcast/voice-profile-奎叔.md')
        for relative in listed:
            path = self.root / relative; path.parent.mkdir(parents=True, exist_ok=True); path.write_text(relative)
        self.sums = ''.join(sha((self.root / r).read_bytes()) + '  ' + r + '\n' for r in sorted(listed)).encode()
        (self.root / 'SHA256SUMS').write_bytes(self.sums)

    def tool(self, code, receipt=None, summary=None, stdout=None):
        """A stand-in for the receipt tool: writes its receipt under out-dir and prints its summary."""
        calls = []
        def run(command, **kw):
            calls.append((command, kw))
            path = None
            if receipt is not None:
                path = self.out / 'ep60' / 'r.json'; path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps(receipt))
            body = summary if summary is not None else {'status': 'X', 'batch_key': (receipt or {}).get('batch_key'),
                                                         'receipt': str(path) if path else None, 'exit': code}
            return subprocess.CompletedProcess(command, code, stdout if stdout is not None else json.dumps(body).encode(), b'')
        run.calls = calls
        return run

    def main(self, run, command='receipt', sums=None):
        out = io.StringIO()
        argv = ['--sums-sha256', sums or sha(self.sums), *FIXED, '--out-dir', str(self.out), '--path', PATH]
        environ = {'HOME': '/Users/x', 'SSH_ORIGINAL_COMMAND': command, 'SECRET_TOKEN': 'never passed on'}
        if command is None: del environ['SSH_ORIGINAL_COMMAND']
        with contextlib.redirect_stdout(out):
            code = m.main(argv, environ=environ, run=run, release=self.root)
        return code, json.loads(out.getvalue())


class ReceiptSshTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.r = Release(self.tmp.name)
    def tearDown(self): self.tmp.cleanup()

    def test_only_receipt_and_a_date_pass_from_the_client(self):
        for command in ('rm -rf /', 'receipt; id', 'receipt 2026-12-09 x', 'receipt --date 2026-12-09',
                        'receipt  2026-12-09', 'receipt 2026-12-9', ' receipt', 'receipt\n', 'bash',
                        'cd / ; id', 'cd /;receipt', 'cd / ; receipt; id', 'id ; receipt', 'cd $(id) ; receipt',
                        'cd a;b ; receipt', 'cd / && receipt', 'cd / || exit; receipt x', 'cd ; receipt'):
            with self.subTest(command):
                run = self.r.tool(0, {'batch_key': 'k'})
                self.assertEqual(self.r.main(run, command), (2, {'schema': m.SCHEMA, 'exit': 2, 'error': 'COMMAND_REFUSED',
                                                                 'drive_writes': 0}))
                self.assertEqual(run.calls, [])

    def test_fixed_arguments_minimal_environment_and_the_optional_date(self):
        for command, extra in (('receipt', []), (None, []), ('', []), ('receipt 2026-12-09', ['--date', '2026-12-09']),
                               # the n8n SSH node's working-directory prefix, older and newer node-ssh
                               ('cd / ; receipt', []), ("cd '/tmp/x y' ; receipt", None),
                               ('cd / || exit; receipt 2026-12-09', ['--date', '2026-12-09'])):
            with self.subTest(command):
                run = self.r.tool(3, {'batch_key': 'k'})
                code, out = self.r.main(run, command)
                if extra is None:  # a quoted path with a space is not a working directory n8n is told to use
                    self.assertEqual((code, out['error'], run.calls), (2, 'COMMAND_REFUSED', [])); continue
                (argv, kw), = run.calls
                self.assertEqual(argv, [sys.executable, '-I', '-B', str(self.r.root / m.TOOL), *FIXED,
                                        '--out-dir', str(self.r.out), *extra])
                self.assertEqual(kw['env'], {'HOME': '/Users/x', 'TZ': 'Asia/Taipei', 'PATH': PATH, 'LANG': 'C.UTF-8'})
                self.assertEqual((kw['stdin'], kw['timeout']), (subprocess.DEVNULL, m.TIMEOUT))

    def test_no_release_code_runs_unless_the_pin_and_every_file_match(self):
        cases = {
            'hash list differs from the pin': lambda: '0' * 64,
            'a listed file was changed': lambda: (self.r.root / m.TOOL).write_text('changed') and None,
            'a listed file is gone': lambda: (self.r.root / m.TOOL).unlink(),
        }
        for label, change in cases.items():
            with self.subTest(label):
                self.tearDown(); self.setUp()
                sums = change(); run = self.r.tool(0, {'batch_key': 'k'})
                code, out = self.r.main(run, sums=sums)
                self.assertEqual(code, 2); self.assertTrue(out['error'].startswith('RELEASE_UNVERIFIED'), out)
                self.assertEqual(run.calls, [])
        for name, relative in (('the tool', m.TOOL), ('this entry', m.SELF)):
            with self.subTest(name + ' is not part of the pinned release'):
                self.tearDown(); self.setUp()
                self.r.sums = b''.join(line + b'\n' for line in self.r.sums.splitlines() if not line.endswith(relative.encode()))
                (self.r.root / 'SHA256SUMS').write_bytes(self.r.sums)
                run = self.r.tool(0, {'batch_key': 'k'})
                self.assertEqual(self.r.main(run)[1]['error'], 'RELEASE_UNVERIFIED RELEASE_TOOL_UNLISTED')
                self.assertEqual(run.calls, [])

    def test_the_tools_exit_and_receipt_pass_through(self):
        for code in (0, 3, 2):
            with self.subTest(code):
                receipt = {'batch_key': 'k%d' % code, 'status': 'S'}
                got, out = self.r.main(self.r.tool(code, receipt))
                raw = (self.r.out / 'ep60/r.json').read_bytes()
                self.assertEqual((got, out['exit'], out['receipt'], out['receipt_sha256'], out['summary']['batch_key']),
                                 (code, code, receipt, sha(raw), 'k%d' % code))
        with self.subTest('not due leaves no receipt'):
            got, out = self.r.main(self.r.tool(5, summary={'status': 'NOT_DUE', 'exit': 5}))
            self.assertEqual((got, out['receipt'], out['receipt_sha256']), (5, None, None))

    def test_output_is_ascii_whatever_the_clients_locale(self):
        def latin1(run):
            raw = io.BytesIO()
            with contextlib.redirect_stdout(io.TextIOWrapper(raw, encoding='latin-1')) as stream:
                code = m.main(['--sums-sha256', sha(self.r.sums), *FIXED, '--out-dir', str(self.r.out), '--path', PATH],
                              environ={'SSH_ORIGINAL_COMMAND': 'receipt', 'LC_ALL': 'en_US.ISO8859-1'},
                              run=run, release=self.r.root)
                stream.flush()
            return code, json.loads(raw.getvalue().decode('ascii'))
        receipt = {'batch_key': 'k', 'missing': ['EP79-法說會-逐字稿.json']}
        with self.subTest('a receipt'):
            code, out = latin1(self.r.tool(0, receipt))
            self.assertEqual((code, out['receipt']), (0, receipt))
        with self.subTest('a refusal naming a changed file'):
            (self.r.root / 'podcast/voice-profile-奎叔.md').write_text('changed')
            self.assertEqual(latin1(self.r.tool(0, receipt)),
                             (2, {'schema': m.SCHEMA, 'exit': 2, 'drive_writes': 0,
                                  'error': 'RELEASE_UNVERIFIED RELEASE_FILE_MISMATCH podcast/voice-profile-奎叔.md'}))

    def test_anything_doubtful_closes_dispatch(self):
        cases = {
            'output is not JSON': (self.r.tool(0, stdout=b'oops'), 'TOOL_OUTPUT_INVALID exit 0'),
            'exit and summary disagree': (self.r.tool(0, summary={'exit': 3}), 'TOOL_EXIT_MISMATCH exit 0'),
            'an exit the live tool never gives': (self.r.tool(6, summary={'exit': 6}), 'TOOL_EXIT_MISMATCH exit 6'),
            'a receipt outside out-dir': (self.r.tool(3, summary={'exit': 3, 'receipt': '/etc/hosts'}), 'RECEIPT_OUTSIDE_OUT_DIR'),
            'a receipt that cannot be read': (self.r.tool(3, summary={'exit': 3, 'receipt': str(self.r.out / 'gone.json')}),
                                              'RECEIPT_UNREADABLE'),
            'a 0 without its receipt': (self.r.tool(0, summary={'exit': 0, 'batch_key': 'k'}), 'DISPATCH_WITHOUT_RECEIPT'),
            'a 0 whose receipt is another batch': (self.r.tool(0, {'batch_key': 'other'},
                                                   summary={'exit': 0, 'batch_key': 'k',
                                                            'receipt': str(self.r.out / 'ep60/r.json')}),
                                                   'DISPATCH_WITHOUT_RECEIPT'),
        }
        for label, (run, error) in cases.items():
            with self.subTest(label):
                self.assertEqual(self.r.main(run), (2, {'schema': m.SCHEMA, 'exit': 2, 'error': error, 'drive_writes': 0}))
        def slow(command, **kw): raise subprocess.TimeoutExpired(command, kw['timeout'])
        self.assertEqual(self.r.main(slow)[1]['error'], 'TOOL_TIMEOUT')


if __name__ == '__main__':
    unittest.main()
