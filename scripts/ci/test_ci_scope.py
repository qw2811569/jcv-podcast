import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from ci_scope import changed_paths, documentation_only, select
from check_changed_syntax import check


class Scope(unittest.TestCase):
    def event(self, *, draft=False, labelled=False, action='synchronize'):
        return {'action': action, 'pull_request': {'draft': draft,
                'labels': [{'name': 'ready-to-merge'}] if labelled else []}}

    def test_pr_push_draft_ready_label_and_approval(self):
        for draft in [False, True]:
            for label in [False, True]:
                event = self.event(draft=draft, labelled=label)
                value = select('pull_request', event, ['podcast/tools/example.py'])
                self.assertTrue(value['full_fast'])
                self.assertEqual(value['run_heavy'], label and not draft)
                event['review'] = {'state': 'approved'}
                value = select('pull_request_review', event, ['podcast/tools/example.py'])
                self.assertFalse(value['full_fast'])
                self.assertEqual(value['run_heavy'], not draft)
        self.assertFalse(select('pull_request_review', self.event() | {'review': {'state': 'commented'}}, ['package.json'])['run_heavy'])

    def test_metadata_events_do_not_repeat_full_fast(self):
        for action in ['labeled', 'unlabeled', 'ready_for_review', 'converted_to_draft']:
            value = select('pull_request', self.event(action=action, labelled=True), ['package.json'])
            self.assertFalse(value['full_fast'])
            self.assertTrue(value['run_heavy'])

    def test_docs_only_never_runs_heavy_even_when_approved(self):
        paths = ['README.md', 'docs/runbooks/ci.md', 'docs/notes.rst']
        for event in ['pull_request', 'pull_request_review', 'push']:
            value = select(event, self.event(labelled=True) | {'review': {'state': 'approved'}}, paths)
            self.assertFalse(value['full_fast'])
            self.assertFalse(value['run_heavy'])
        for path in ['podcast/editorial-method.md', 'podcast/method/rules.md', 'podcast/skills/a/SKILL.md',
                     'docs/podcast/tracking-universe.md', '.tmp/notes.md', 'docs/run.py', '.github/workflows/podcast-ci.yml']:
            self.assertFalse(documentation_only(path), path)
            self.assertTrue(select('pull_request', self.event(), [path])['full_fast'])

    def test_restore_alone_requires_full_fast(self):
        for path in ['docs/ops/RESTORE.md', 'docs/ops/nested/new-runbook.rst']:
            with self.subTest(path=path):
                self.assertFalse(documentation_only(path))
                self.assertTrue(select('pull_request', self.event(), [path])['full_fast'])
                self.assertTrue(select('push', {}, [path])['full_fast'])

    def test_push_to_release_branch_always_runs_full_ci(self):
        docs_paths = ['README.md', 'docs/runbooks/ci.md']
        rel = select('push', {'ref': 'refs/heads/release/p3-drive-flow-v3'}, docs_paths)
        self.assertEqual((rel['runtime_changed'], rel['full_fast'], rel['run_heavy']), (True, True, True))
        main_docs = select('push', {'ref': 'refs/heads/main'}, docs_paths)
        self.assertEqual((main_docs['runtime_changed'], main_docs['full_fast'], main_docs['run_heavy']), (False, False, False))

    def test_unknown_and_manual_scope_do_not_reduce_coverage(self):
        for paths in [None, []]:
            for event in ['push', 'workflow_dispatch']:
                value = select(event, {}, paths)
                self.assertTrue(value['full_fast'])
                self.assertTrue(value['run_heavy'])

    def test_real_git_diff_tracks_deletes_renames_and_pr_merge_base(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            def git(*args):
                return subprocess.check_output(['git', *args], cwd=root, text=True).strip()
            git('init', '-q'); git('config', 'user.name', 'Fixture'); git('config', 'user.email', 'fixture@example.invalid')
            (root/'engine.py').write_text('value = 1\n')
            git('add', '.'); git('commit', '-qm', 'base'); before = git('rev-parse', 'HEAD')
            (root/'docs').mkdir(); git('mv', 'engine.py', 'docs/engine.md')
            git('commit', '-qm', 'rename'); after = git('rev-parse', 'HEAD')
            event = {'pull_request': {'base': {'sha': before}, 'head': {'sha': after}}}
            paths = changed_paths('pull_request', event, root)
            self.assertIn('engine.py', paths)
            self.assertIn('docs/engine.md', paths)
            self.assertTrue(select('pull_request', self.event(), paths)['full_fast'])
            (root/'README.md').write_text('# Hello\n'); git('add', '.'); git('commit', '-qm', 'docs')
            event = {'before': after, 'after': git('rev-parse', 'HEAD')}
            self.assertEqual(changed_paths('push', event, root), ['README.md'])
            self.assertIsNone(changed_paths('push', {'before': '0'*40, 'after': after}, root))

    def test_syntax_check_detects_real_errors_and_does_not_import_code(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root/'sample.py').write_text('raise RuntimeError("must not execute")\n')
            check(['sample.py'], root)
            (root/'sample.py').write_text('def broken(\n')
            with self.assertRaises(SyntaxError): check(['sample.py'], root)
            (root/'sample.json').write_text('{bad')
            with self.assertRaises(json.JSONDecodeError): check(['sample.json'], root)
            with self.assertRaises(ValueError): check(['../escape.py'], root)


if __name__ == '__main__':
    unittest.main()
