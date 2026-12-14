import contextlib, importlib.util, io, os, tempfile, unittest
from pathlib import Path
from unittest import mock
spec = importlib.util.spec_from_file_location('repoint', Path(__file__).with_name('repoint.py'))
r = importlib.util.module_from_spec(spec); spec.loader.exec_module(r)
NEW = r.NEW
SH = '''#!/bin/zsh
set -e
rsync -a out/ mac-mini:/Volumes/JCV-Projects/tools/prod-requests/out/transcripts-backfill/
ssh mac-mini "cd ~/app/jcv-podcast/podcast && ls"
ssh mac-mini "cd \\"\\$HOME/app/jcv-podcast/podcast\\" && ls"
P="${HOME}/app/jcv-podcast/podcast"; Q=/Users/someone/app/jcv-podcast/podcast
DEV=/Volumes/JCV-Projects/app/jcv-podcast
'''


class Repoint(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.d = Path(self.tmp.name)
        self.f = self.d / 'auto.sh'; self.f.write_text(SH); self.f.chmod(0o755)
        (self.d / 'backfill.py').write_text('print("no path")\n')
        p = mock.patch.object(r, 'idle'); p.start(); self.addCleanup(p.stop); self.addCleanup(self.tmp.cleanup)

    def run_(self, action):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            return r.main([action, '--dir', str(self.d)]), out.getvalue()

    def test_check_writes_nothing(self):
        self.assertEqual(self.run_('check')[0], 0)
        self.assertEqual(self.f.read_text(), SH); self.assertEqual(len(list(self.d.iterdir())), 2)

    def test_apply_then_rollback_is_byte_identical(self):
        self.assertEqual(self.run_('apply')[0], 0); text = self.f.read_text()
        self.assertEqual(text.count(NEW), 4)
        self.assertIn('DEV=/Volumes/JCV-Projects/app/jcv-podcast\n', text)
        self.assertNotIn('$' + NEW, text); self.assertNotIn('\\' + NEW, text)
        self.assertIn(f'cd \\"{NEW}/podcast\\"', text)
        self.assertEqual(self.f.stat().st_mode & 0o777, 0o755)
        self.assertEqual(self.run_('apply')[0], 1)
        self.assertEqual(self.run_('rollback')[0], 0)
        self.assertEqual(self.f.read_text(), SH); self.assertEqual(self.f.stat().st_mode & 0o777, 0o755)

    def test_unknown_form_stops(self):
        for line in ('ssh mac-mini "cd app/jcv-podcast/podcast"\n', 'P=$R/app/jcv-podcast\n', 'P=$HOME/"app/jcv-podcast"\n',
                     'BASE=~/app\nP=$BASE/jcv-podcast\n', 'cd ~/app && cd jcv-podcast\n', 'P=~/app/"jcv-podcast"\n',
                     'BASE=$HOME/app\n', 'ssh mac-mini "cd \\$HOME/app"\n', 'P=$HOME"/app"\n', 'P="$HOME"/app\n',
                     "P=Path.home()/'app'/'jcv-podcast'\n", "P=Path.home() / 'app'\n", '~/app/jcv-podcast-lane.sh release\n'):
            self.f.write_text(SH + line)
            self.assertEqual(self.run_('apply')[0], 1, line); self.assertEqual(self.f.read_text(), SH + line)

    def test_known_and_unknown_on_one_line_stops(self):
        self.f.write_text('a=~/app/jcv-podcast; b=app/jcv-podcast\n'); self.assertEqual(self.run_('apply')[0], 1)

    def test_unrelated_names_allowed(self):
        line = 'Q=/Volumes/JCV-Projects/tools/prod-requests/jcv-podcast-transcript/x\nA=~/apple\n'
        self.f.write_text(SH + line)
        self.assertEqual(self.run_('apply')[0], 0); self.assertTrue(self.f.read_text().endswith(line))

    def test_check_shows_context_and_masks_long_tokens(self):
        self.f.write_text('ssh mac-mini "K=' + 'a1' * 20 + ' cd ~/app/jcv-podcast/podcast"\n')
        code, out = self.run_('check'); self.assertEqual(code, 0)
        self.assertIn('ssh mac-mini', out); self.assertIn(NEW + '/podcast', out); self.assertNotIn('a1' * 20, out)

    def test_backup_failure_leaves_no_trace(self):
        real = r.replace
        def boom(path, data, mode):
            if path.name == 'receipt.json': raise OSError('disk full')
            return real(path, data, mode)
        with mock.patch.object(r, 'replace', side_effect=boom):
            self.assertEqual(self.run_('apply')[0], 1)
        self.assertEqual(self.f.read_text(), SH); self.assertEqual(len(list(self.d.iterdir())), 2)
        self.assertEqual(self.run_('apply')[0], 0)

    def test_failed_restore_is_loud(self):
        with mock.patch.object(r, 'syntax', side_effect=RuntimeError('x')), \
                mock.patch.object(r, 'restore', side_effect=OSError('y')):
            code, out = self.run_('apply')
        self.assertEqual(code, 3); self.assertIn('RESTORE_FAILED', out); self.assertNotIn('STOP', out)

    def test_manual_rollback_write_failure_is_loud(self):
        self.run_('apply')
        with mock.patch.object(r, 'replace', side_effect=OSError('disk full')):
            code, out = self.run_('rollback')
        self.assertEqual(code, 3); self.assertIn('RESTORE_FAILED', out)
        self.assertEqual(self.run_('rollback')[0], 0); self.assertEqual(self.f.read_text(), SH)

    def test_comment_lines_ignored_and_untouched(self):
        note = '# Auto transcript for new jcv-podcast episodes\n   # old: ~/app/jcv-podcast\n'
        self.f.write_text('#!/bin/zsh\n' + note + 'ssh mac-mini zsh <<EOF\ncd "$HOME/app/jcv-podcast/podcast"\nEOF\n')
        code, out = self.run_('apply'); self.assertEqual(code, 0, out)
        self.assertEqual(self.f.read_text(), '#!/bin/zsh\n' + note + f'ssh mac-mini zsh <<EOF\ncd "{NEW}/podcast"\nEOF\n')
        self.assertEqual(out.count('改前'), 1)

    def test_trailing_comment_does_not_hide_code(self):
        self.f.write_text(SH + 'cd ~/app && cd jcv-podcast # note\n'); self.assertEqual(self.run_('apply')[0], 1)

    def test_only_comment_mentions_stops(self):
        self.f.write_text('# ~/app/jcv-podcast\necho ok\n'); self.assertEqual(self.run_('apply')[0], 1)

    def test_real_syntax_check(self):
        for name, good, bad in (('a.sh', 'echo ok\n', 'if then fi (\n'), ('a.py', 'x = 1\n', 'def x(:\n')):
            f = self.d / name
            f.write_text(good); r.syntax(f)
            f.write_text(bad)
            with self.assertRaises(RuntimeError): r.syntax(f)

    def test_nothing_to_change_stops(self):
        self.f.write_text('echo ok\n'); self.assertEqual(self.run_('apply')[0], 1)

    def test_failed_syntax_restores(self):
        with mock.patch.object(r, 'syntax', side_effect=RuntimeError('x')):
            self.assertEqual(self.run_('apply')[0], 1)
        self.assertEqual(self.f.read_text(), SH)

    def test_rollback_refuses_later_edit(self):
        self.run_('apply'); self.f.write_text('someone edited\n')
        self.assertEqual(self.run_('rollback')[0], 1); self.assertEqual(self.f.read_text(), 'someone edited\n')


class Idle(unittest.TestCase):
    def check(self, code, text, **kw):
        with mock.patch.object(r.subprocess, 'run', return_value=mock.Mock(returncode=code, stdout=text)): r.idle(**kw)

    def test_states(self):
        for code, text in ((0, '\tstate = running\n'), (113, ''), (0, 'garbage\n')):
            with self.assertRaises(r.Stop): self.check(code, text)
        self.check(0, '\tstate = not running\n'); self.check(113, '', unloaded_ok=True)
        with self.assertRaises(r.Stop): self.check(0, '\tstate = running\n', unloaded_ok=True)


if __name__ == '__main__':
    unittest.main()
