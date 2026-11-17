"""The real release package must reject source and projection drift."""
import hashlib
import importlib.util
import json
import re
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[2]
SKILL = Path('podcast/skills/desktop-writer')
METHOD = Path('podcast/method')
CHECK = ROOT / 'podcast/tools/check-desktop-writer-sources.py'
PACK = ROOT / 'podcast/tools/package-desktop-writer.py'
spec = importlib.util.spec_from_file_location('checker', CHECK)
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class SkillSourcesTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        shutil.copytree(ROOT / SKILL, self.root / SKILL)
        shutil.copytree(ROOT / METHOD, self.root / METHOD)
        (self.root / METHOD / 'first-create-receipt.json').write_text(json.dumps({
            'schema_version': 'desktop-method-first-create/1',
            'status': 'PENDING_CLAUDE_CREATION', 'files': []}))
        manifest = json.loads((self.root / METHOD / 'source-manifest.json').read_text())
        for source in manifest.get('sources', {}):
            target = self.root / source
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / source, target)

    def check(self, release_export=True):
        flags = ['--release-export'] if release_export else []
        return subprocess.run(['python3', str(CHECK), '--root', str(self.root), *flags], capture_output=True, text=True)

    def edit_manifest(self, edit):
        p = self.root / METHOD / 'source-manifest.json'
        manifest = json.loads(p.read_text())
        edit(manifest)
        p.write_text(json.dumps(manifest, ensure_ascii=False))

    def restamp(self, p):
        header, body = p.read_bytes().split(b'\n', 1)
        prefix = '<!-- jcv-method-version: '
        meta = json.loads(header[len(prefix):-4])
        meta['sha256'] = hashlib.sha256(body).hexdigest()
        p.write_bytes((prefix + json.dumps(meta) + ' -->\n').encode() + body)

    def test_shell_only_routes_and_fails_closed_without_remote_rules(self):
        shell = (self.root / SKILL / 'SKILL.md').read_text()
        self.assertIn('## 本人追加', shell)
        self.assertIn('app-writing-rules.md` 讀不到', shell)
        self.assertIn('仍照寫', shell)
        for name in ['app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md']:
            self.assertIn(name, shell)
        for required in ['規則未接線', '停止', 'source_commit', 'sha256', '每次開工重新讀 Drive', '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW']:
            self.assertIn(required, shell)
        for body in ['## 編輯方法', '## Notion 節目頁', '#F4EEE1', 'T86', '140px', '三方分工', 'R075']:
            self.assertNotIn(body, shell)

    def test_optional_writing_rule_missing_header_and_drift_only_warn(self):
        p = self.root / METHOD / 'app-writing-rules.md'
        original = p.read_bytes()
        for raw in [None, original.split(b'\n', 1)[1], b'writer-owned content']:
            with self.subTest(raw=raw is None):
                if raw is None:
                    p.unlink(missing_ok=True)
                else:
                    p.write_bytes(raw)
                result = self.check()
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertIn('app-writing-rules.md', json.loads(result.stdout)['warnings'][0])
                self.assertEqual(json.loads(result.stdout)['methods'], 2)
        p.write_bytes(original)

    def test_contract_and_visual_rules_remain_required(self):
        for name in ['delivery-contract.md', 'app-card-rules.md']:
            p = self.root / METHOD / name
            original = p.read_bytes()
            p.unlink()
            self.assertNotEqual(self.check().returncode, 0)
            p.write_bytes(original)

    def test_all_method_headers_have_machine_generated_metadata(self):
        manifest = json.loads((self.root / METHOD / 'source-manifest.json').read_text())
        for name in ['app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md']:
            raw = (self.root / METHOD / name).read_bytes()
            header, body = raw.split(b'\n', 1)
            meta = json.loads(header[len('<!-- jcv-method-version: '):-4])
            self.assertEqual(meta['version'], manifest['method_version'])
            self.assertRegex(meta['version'], r'^\d+\.\d+\.\d+$')
            self.assertRegex(meta['source_commit'], r'^[a-f0-9]{40}$')
            self.assertEqual(meta['sha256'], hashlib.sha256(body).hexdigest())
            self.assertEqual(meta['sha256_scope'], 'body_utf8_after_header_newline')

    def test_missing_header_rejected_even_after_raw_hash_repin(self):
        p = self.root / METHOD / 'app-card-rules.md'
        p.write_bytes(p.read_bytes().split(b'\n', 1)[1])
        self.edit_manifest(lambda m: m['method_sha256'].__setitem__(p.name, hashlib.sha256(p.read_bytes()).hexdigest()))
        self.assertNotEqual(self.check().returncode, 0)

    def test_rule_revision_does_not_change_shell_zip(self):
        outputs = [self.root / 'before.zip', self.root / 'after.zip']
        for index, output in enumerate(outputs):
            if index:
                p = self.root / METHOD / 'app-writing-rules.md'
                p.write_text(p.read_text() + '\n規則更新測試。\n')
                self.restamp(p)
                self.edit_manifest(lambda m: m['method_sha256'].__setitem__(p.name, hashlib.sha256(p.read_bytes()).hexdigest()))
            result = subprocess.run(['python3', str(PACK), '--root', str(self.root), '--release-export', '--output', str(output)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(outputs[0].read_bytes(), outputs[1].read_bytes())

    def test_create_plan_is_offline_dry_run_only(self):
        command = ['python3', str(ROOT / 'podcast/tools/plan-drive-method-create.py'), '--root', str(self.root), '--release-export']
        self.assertNotEqual(subprocess.run(command, capture_output=True).returncode, 0)
        result = subprocess.run(command + ['--dry-run'], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        plan = json.loads(result.stdout)
        self.assertEqual(plan['external_mutations'], 0)
        self.assertEqual(len(plan['files']), 3)
        for row in plan['files']:
            raw = Path(row['local_path']).read_bytes()
            self.assertEqual(row['bytes'], len(raw))
            self.assertEqual(row['sha256'], hashlib.sha256(raw).hexdigest())
            self.assertEqual(row['folder_id'], '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW')

    def test_stamp_requires_exact_committed_bodies_and_records_real_commit(self):
        def git(*args):
            return subprocess.check_output(['git', '-C', str(self.root), *args], stderr=subprocess.DEVNULL, text=True).strip()
        git('init'); git('add', '.')
        git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'rules')
        commit = git('rev-parse', 'HEAD')
        command = ['python3', str(ROOT / 'podcast/tools/stamp-desktop-writer-methods.py'),
                   '--root', str(self.root), '--write', '--version', '0.8.1', '--source-commit', commit]
        result = subprocess.run(command, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        for name in ['app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md']:
            meta = json.loads((self.root / METHOD / name).read_text().splitlines()[0][len('<!-- jcv-method-version: '):-4])
            self.assertEqual(meta['source_commit'], commit)
            self.assertEqual(meta['version'], '0.8.1')
        changed = self.root / METHOD / 'delivery-contract.md'
        changed.write_text(changed.read_text() + '\nUncommitted rule edit\n')
        before = {p: p.read_bytes() for p in (self.root / METHOD).iterdir()}
        result = subprocess.run(command, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('RULE_BODY_NOT_COMMITTED', result.stdout)
        self.assertEqual({p: p.read_bytes() for p in before}, before)

    def test_stamp_cli_requires_source_commit_and_is_idempotent_across_commits(self):
        def git(*args):
            return subprocess.check_output(['git', '-C', str(self.root), *args], stderr=subprocess.DEVNULL, text=True).strip()
        git('init'); git('add', '.')
        git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'body')
        commit = git('rev-parse', 'HEAD')
        command = ['python3', str(ROOT / 'podcast/tools/stamp-desktop-writer-methods.py'),
                   '--root', str(self.root), '--write', '--version', '0.8.0']
        missing = subprocess.run(command, capture_output=True, text=True)
        self.assertNotEqual(missing.returncode, 0)
        command += ['--source-commit', commit]
        first = subprocess.run(command, capture_output=True, text=True)
        self.assertEqual(first.returncode, 0, first.stdout + first.stderr)
        before = {p.name: p.read_bytes() for p in (self.root / METHOD).iterdir()}
        git('add', '.'); git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'stamp')
        second = subprocess.run(command, capture_output=True, text=True)
        self.assertEqual(second.returncode, 0, second.stdout + second.stderr)
        self.assertEqual(before, {p.name: p.read_bytes() for p in (self.root / METHOD).iterdir()})

    def test_checker_rejects_false_source_commit_even_with_valid_local_hashes(self):
        def git(*args):
            return subprocess.check_output(['git', '-C', str(self.root), *args], stderr=subprocess.DEVNULL, text=True).strip()
        p = self.root / METHOD / 'app-card-rules.md'
        original = p.read_bytes()
        p.write_bytes(b'different committed body\n')
        git('init'); git('add', '.')
        git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'different body')
        wrong_commit = git('rev-parse', 'HEAD')
        header, body = original.split(b'\n', 1)
        prefix = '<!-- jcv-method-version: '
        meta = json.loads(header[len(prefix):-4]); meta['source_commit'] = wrong_commit
        p.write_bytes((prefix + json.dumps(meta) + ' -->\n').encode() + body)
        self.edit_manifest(lambda m: m['method_sha256'].__setitem__(p.name, hashlib.sha256(p.read_bytes()).hexdigest()))
        result = self.check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('METHOD_SOURCE_COMMIT', result.stdout)

    def test_first_create_receipt_pending_shell_and_complete_schema_validation(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('checker', CHECK)
        checker = importlib.util.module_from_spec(spec); spec.loader.exec_module(checker)
        receipt = json.loads((self.root / METHOD / 'first-create-receipt.json').read_text())
        self.assertEqual(receipt['status'], 'PENDING_CLAUDE_CREATION')
        self.assertEqual(receipt['files'], [])
        checker.verify_first_create_receipt(self.root, receipt)
        folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
        rows = [{'file_name': name, 'file_id': 'id-' + str(i), 'folder_id': folder, 'bytes': len((self.root / METHOD / name).read_bytes()),
                 'sha256': hashlib.sha256((self.root / METHOD / name).read_bytes()).hexdigest(), 'created_by': 'Claude / Drive connector', 'created_at': '2026-11-01T02:00:00+08:00'}
                for i, name in enumerate(['app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md'])]
        complete = {'schema_version': receipt['schema_version'], 'status': 'CREATED',
                    'plan_commit': '0' * 40, 'files': rows}
        checker.verify_first_create_receipt(self.root, complete, release_export=True)
        for key in rows[0]:
            bad = json.loads(json.dumps(complete)); del bad['files'][0][key]
            with self.subTest(key=key), self.assertRaises(ValueError): checker.verify_first_create_receipt(self.root, bad, release_export=True)
        for field, value in [('folder_id', 'other'), ('bytes', 0), ('created_at', 'yesterday'), ('sha256', 'bad')]:
            bad = json.loads(json.dumps(complete)); bad['files'][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError): checker.verify_first_create_receipt(self.root, bad, release_export=True)

    def test_export_without_git_requires_explicit_flag(self):
        result = self.check(release_export=False)
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn('METHOD_SOURCE_COMMIT_GIT_UNAVAILABLE', result.stdout)

    def test_explicit_release_export_without_git_passes(self):
        result = self.check(release_export=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_root_inside_outer_repository_is_rejected_even_with_export_flag(self):
        subprocess.run(['git', 'init', '--quiet', str(self.root)], check=True)
        nested = self.root / 'nested'
        shutil.copytree(self.root / 'podcast', nested / 'podcast')
        for flags in [[], ['--release-export']]:
            with self.subTest(flags=flags):
                result = subprocess.run(['python3', str(CHECK), '--root', str(nested), *flags],
                                        capture_output=True, text=True)
                self.assertNotEqual(result.returncode, 0, result.stdout)
                self.assertIn('METHOD_SOURCE_COMMIT_ROOT_MISMATCH', result.stdout)

    def git(self, *args):
        return subprocess.check_output(['git', '-C', str(self.root), *args],
                                       stderr=subprocess.DEVNULL, text=True).strip()

    def commit(self, message):
        self.git('add', '.')
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test',
                 'commit', '-qm', message)
        return self.git('rev-parse', 'HEAD')

    def created_receipt(self):
        self.git('init')
        plan_commit = self.commit('first-create plan bytes')
        rows = checker.create_plan.build_file_plan(self.root, checker.RULE_FILES, commit=plan_commit)
        for i, row in enumerate(rows):
            row.update(file_id='id-' + str(i), created_by='Codex / Drive uploader',
                       created_at='2026-11-01T02:00:00+08:00')
        receipt = {'schema_version': 'desktop-method-first-create/1', 'status': 'CREATED',
                   'plan_commit': plan_commit, 'files': rows}
        (self.root / METHOD / 'first-create-receipt.json').write_text(json.dumps(receipt))
        return receipt

    def test_created_receipt_matches_plan_commit_raw_bytes(self):
        receipt = self.created_receipt()
        checker.verify_first_create_receipt(self.root, receipt)
        rows = receipt['files']
        for field, value in [('file_name', 'unexpected.md'), ('folder_id', 'other'),
                             ('bytes', rows[0]['bytes'] + 1), ('sha256', '0' * 64)]:
            bad = json.loads(json.dumps(receipt)); bad['files'][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                checker.verify_first_create_receipt(self.root, bad)
        for label, replacement in [('missing', rows[:-1]), ('duplicate', [rows[0], rows[0], rows[2]])]:
            with self.subTest(label=label), self.assertRaises(ValueError):
                checker.verify_first_create_receipt(self.root, {**receipt, 'files': replacement})

    def test_created_receipt_survives_body_update_and_real_restamp(self):
        receipt = self.created_receipt()
        changed = self.root / METHOD / 'app-writing-rules.md'
        changed.write_bytes(changed.read_bytes() + b'\nReviewed rule update.\n')
        source_commit = self.commit('update rule body after first creation')
        result = subprocess.run(['python3', str(ROOT / 'podcast/tools/stamp-desktop-writer-methods.py'),
            '--root', str(self.root), '--write', '--version', '0.8.1', '--source-commit', source_commit],
            capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertNotEqual(hashlib.sha256(changed.read_bytes()).hexdigest(), receipt['files'][1]['sha256'])
        self.assertEqual(json.loads((self.root / METHOD / 'first-create-receipt.json').read_text()), receipt)
        result = self.check(release_export=False)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_created_receipt_rejects_different_plan_commit_content(self):
        receipt = self.created_receipt()
        changed = self.root / METHOD / 'delivery-contract.md'
        changed.write_bytes(changed.read_bytes() + b'\nDifferent plan content.\n')
        receipt['plan_commit'] = self.commit('different planned content')
        with self.assertRaises(ValueError):
            checker.verify_first_create_receipt(self.root, receipt)

    def test_created_receipt_rejects_missing_or_noncommit_plan_object(self):
        receipt = self.created_receipt()
        for commit in ['0' * 40, self.git('rev-parse', 'HEAD^{tree}'),
                       self.git('rev-parse', 'HEAD:podcast/method/app-card-rules.md')]:
            with self.subTest(commit=commit), self.assertRaises(ValueError):
                checker.verify_first_create_receipt(self.root, {**receipt, 'plan_commit': commit})

    def test_created_receipt_release_export_checks_schema_without_git_or_raw_comparison(self):
        receipt = self.created_receipt()
        shutil.rmtree(self.root / '.git')
        changed = self.root / METHOD / receipt['files'][0]['file_name']
        changed.write_bytes(changed.read_bytes() + b'\nLater raw bytes.\n')
        receipt['plan_commit'] = '0' * 40
        checker.verify_first_create_receipt(self.root, receipt, release_export=True)
        for field, value in [('bytes', 0), ('bytes', True), ('sha256', 'bad'),
                             ('folder_id', 'other'), ('file_name', 'unexpected.md')]:
            bad = json.loads(json.dumps(receipt)); bad['files'][0][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                checker.verify_first_create_receipt(self.root, bad, release_export=True)

    def test_created_receipt_requires_full_plan_commit_including_release_export(self):
        receipt = self.created_receipt()
        for commit in [None, '', 'HEAD', receipt['plan_commit'][:8], 'g' * 40]:
            for export in [False, True]:
                bad = {**receipt, 'plan_commit': commit}
                if commit is None:
                    del bad['plan_commit']
                with self.subTest(commit=commit, export=export), self.assertRaises(ValueError):
                    checker.verify_first_create_receipt(self.root, bad, release_export=export)

    def test_ci_checkout_retains_exact_body_commit_for_provenance_check(self):
        def git(*args):
            return subprocess.check_output(['git', '-C', str(self.root), *args], stderr=subprocess.DEVNULL, text=True).strip()
        git('init'); git('add', '.')
        git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'body')
        body_commit = git('rev-parse', 'HEAD')
        result = subprocess.run(['python3', str(ROOT / 'podcast/tools/stamp-desktop-writer-methods.py'),
            '--root', str(self.root), '--write', '--version', '0.8.0', '--source-commit', body_commit], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        git('add', '.'); git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'stamp')
        workflow = (ROOT / '.github/workflows/podcast-ci.yml').read_text()
        depth = int(re.search(r'fetch-depth: (\d+)', workflow)[1])
        with tempfile.TemporaryDirectory() as tmp:
            checkout = Path(tmp) / 'ci-checkout'
            command = ['git', 'clone', '--quiet']
            if depth: command += ['--depth', str(depth)]
            command += [self.root.as_uri(), str(checkout)]
            subprocess.run(command, check=True, capture_output=True)
            result = subprocess.run(['python3', str(CHECK), '--root', str(checkout)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_real_sources_pass(self):
        result = self.check()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('PASS', result.stdout)

    def test_new_owner_ruling_requires_projection_review(self):
        p = self.root / 'podcast/decisions/owner-rulings.jsonl'
        with p.open('a') as f:
            f.write('{"id":"R999","operationalized":"new decision"}\n')
        self.assertNotEqual(self.check().returncode, 0)

    def test_changed_ruling_rejected_even_if_whole_ledger_hash_re_pinned(self):
        rel = 'podcast/decisions/owner-rulings.jsonl'
        p = self.root / rel
        p.write_text(p.read_text().replace('R075', 'R999'))
        self.edit_manifest(lambda m: m['sources'].__setitem__(rel, hashlib.sha256(p.read_bytes()).hexdigest()))
        self.assertNotEqual(self.check().returncode, 0)

    def test_changed_reference_rejected(self):
        p = self.root / METHOD / 'app-card-rules.md'
        p.write_text(p.read_text().replace('晚發照計分', '晚發不計分'))
        self.assertNotEqual(self.check().returncode, 0)

    def test_deleted_reference_binding_rejected_after_rehash(self):
        rel = 'app-card-rules.md'
        p = self.root / METHOD / rel
        p.write_text(p.read_text().replace('## 照錄音口徑開獎與入帳（R075）', '## removed'))
        self.restamp(p)
        self.edit_manifest(lambda m: m['method_sha256'].__setitem__(rel, hashlib.sha256(p.read_bytes()).hexdigest()))
        self.assertNotEqual(self.check().returncode, 0)

    def test_unlisted_reference_rejected(self):
        (self.root / SKILL / 'extra.md').write_text('unreviewed instructions')
        self.assertNotEqual(self.check().returncode, 0)

    def test_version_mismatch_rejected_even_after_rehash(self):
        p = self.root / SKILL / 'SKILL.md'
        version = json.loads((self.root / METHOD / 'source-manifest.json').read_text())['version']
        text = p.read_text()
        self.assertIn(f'版本 {version}。', text)
        p.write_text(text.replace(f'版本 {version}。', f'版本 {version}.1。'))
        self.edit_manifest(lambda m: m['sha256'].__setitem__('SKILL.md', hashlib.sha256(p.read_bytes()).hexdigest()))
        self.assertNotEqual(self.check().returncode, 0)

    def test_package_is_reproducible_and_contains_only_shell(self):
        outputs = [self.root / 'a.zip', self.root / 'b.zip']
        for output in outputs:
            result = subprocess.run(['python3', str(PACK), '--root', str(self.root), '--release-export', '--output', str(output)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(outputs[0].read_bytes(), outputs[1].read_bytes())
        with zipfile.ZipFile(outputs[0]) as z:
            self.assertIn('SKILL.md', z.namelist())
            self.assertEqual(z.namelist(), ['SKILL.md'])
            checksum = outputs[0].with_suffix('.zip.sha256').read_text().split()[0]
            self.assertEqual(checksum, hashlib.sha256(outputs[0].read_bytes()).hexdigest())
            self.assertEqual(z.read('SKILL.md'), (self.root / SKILL / 'SKILL.md').read_bytes())

    def test_drift_blocks_packaging(self):
        p = self.root / METHOD / 'app-card-rules.md'
        p.write_text('outdated rules')
        output = self.root / 'bad.zip'
        result = subprocess.run(['python3', str(PACK), '--root', str(self.root), '--release-export', '--output', str(output)], capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(output.exists())


if __name__ == '__main__':
    unittest.main()
