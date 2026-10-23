"""Real-bytes builds of the desktop-writer Skill; route checks are structural, never semantic quality."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
import zipfile

P = Path(__file__).parent
REPO = P.parent.parent
spec = importlib.util.spec_from_file_location('desktop_builder', P/'build-desktop-writer-skill.py')
builder = importlib.util.module_from_spec(spec); spec.loader.exec_module(builder)
SKILL = REPO/builder.SKILL_DIR
MANIFEST = json.loads((SKILL/'references/source-manifest.json').read_bytes())
SKILL_ID = MANIFEST['skill_id']
RULINGS = ['R043', 'R044', 'R045', 'R049', 'R069', 'R070', 'R071', 'R072', 'R073']
CLI = P/'build-desktop-writer-skill.py'


def sha(data):
    return hashlib.sha256(data).hexdigest()


class DesktopSkill(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup)
        self.tmp = Path(temp.name)
        self.root = self.tmp/'root'
        # Authorized source root holds only what the manifest names, copied from real repo bytes.
        shutil.copytree(SKILL, self.root/builder.SKILL_DIR)
        sources = [e['source_repo_path'] for key in ('canonical', 'extracts', 'provenance') for e in MANIFEST[key]]
        for source in sources:
            (self.root/source).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(REPO/source, self.root/source)
        self.out = self.tmp/'dist'; self.out.mkdir()
        self.zip = self.out/(SKILL_ID + '.zip')

    def build(self, output=None, receipt=None):
        return builder.build(self.root, output or self.zip, receipt)

    def refuse(self, code, **kwargs):
        with self.assertRaises(ValueError) as caught:
            self.build(**kwargs)
        self.assertTrue(str(caught.exception).startswith(code), str(caught.exception))
        return str(caught.exception)

    def manifest(self, change):
        path = self.root/builder.SKILL_DIR/'references/source-manifest.json'
        value = json.loads(path.read_bytes()); change(value)
        path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    # --- real build, inspection and reproducibility -------------------------------------------

    def test_real_build_inspect_rehash_and_rebuild_same_bytes(self):
        receipt_path = self.out/'receipt.json'
        result = self.build(receipt=receipt_path)
        data = self.zip.read_bytes()
        self.assertEqual(result['status'], 'BUILT_NOT_INSTALLED')
        self.assertFalse(result['account_install_performed']); self.assertFalse(result['native_desktop_verified'])
        self.assertEqual(result['zip_sha256'], sha(data)); self.assertEqual(result['zip_bytes'], len(data))
        self.assertEqual(json.loads(receipt_path.read_bytes()), result)
        with zipfile.ZipFile(self.zip) as archive:
            self.assertIsNone(archive.testzip())
            infos = archive.infolist()
            names = [i.filename for i in infos]
            self.assertEqual(names, sorted(names))
            self.assertTrue(all(n.startswith(SKILL_ID + '/') for n in names))
            for info in infos:
                self.assertEqual(info.date_time, (1980, 1, 1, 0, 0, 0))
                self.assertEqual(info.external_attr >> 16, 0o100444)
                self.assertFalse(stat.S_ISLNK(info.external_attr >> 16))
            # Every packaged byte recomputes against the real repo source, not the receipt alone.
            rows = {row['path']: row for row in result['files']}
            self.assertEqual(set(rows), {n[len(SKILL_ID)+1:] for n in names})
            for name in names:
                rel = name[len(SKILL_ID)+1:]; raw = archive.read(name); row = rows[rel]
                self.assertEqual(sha(raw), row['sha256'])
                if 'source_repo_path' in row and row['origin'] == 'canonical':
                    self.assertEqual(raw, (REPO/row['source_repo_path']).read_bytes())
                elif row['origin'] == 'authored':
                    self.assertEqual(raw, (SKILL/rel).read_bytes())
            excerpt = archive.read(SKILL_ID + '/references/canonical/owner-rulings-excerpt.jsonl').decode()
            self.assertEqual([json.loads(line)['id'] for line in excerpt.splitlines()], RULINGS)
            for line in excerpt.splitlines(keepends=True):
                self.assertIn(line.encode(), (REPO/'podcast/decisions/owner-rulings.jsonl').read_bytes())
        again = self.out/'again'; again.mkdir()
        second = self.build(output=again/(SKILL_ID + '.zip'))
        self.assertEqual((again/(SKILL_ID + '.zip')).read_bytes(), data)
        self.assertEqual(second, {**result, 'zip_name': second['zip_name']})

    def test_temp_root_and_real_repo_root_yield_identical_zip(self):
        self.build()
        other = self.out/'repo'; other.mkdir()
        builder.build(REPO, other/(SKILL_ID + '.zip'))
        self.assertEqual((other/(SKILL_ID + '.zip')).read_bytes(), self.zip.read_bytes())

    def test_package_holds_only_listed_files_no_repo_tree_or_credentials(self):
        (self.root/'podcast/.env').write_text('TOKEN=x\n')
        (self.root/'podcast/tools').mkdir(); (self.root/'podcast/tools/x.mjs').write_text('//\n')
        self.build()
        with zipfile.ZipFile(self.zip) as archive:
            names = archive.namelist()
        expected = {'SKILL.md', 'references/source-manifest.json'} | {e['path'] for e in MANIFEST['authored']}
        expected |= {e['reference_path'] for key in ('canonical', 'extracts') for e in MANIFEST[key]}
        self.assertEqual({n[len(SKILL_ID)+1:] for n in names}, expected)
        self.assertLessEqual(len(names), builder.MAX_FILES)

    # --- install format and route content (structure only) -----------------------------------

    def test_install_format_frontmatter_and_links(self):
        text = (SKILL/'SKILL.md').read_text(encoding='utf-8')
        fields = builder.frontmatter(text, SKILL_ID)
        self.assertLessEqual(len(fields['description']), 1024)
        for link in __import__('re').findall(r'\]\((references/[^)#]+)\)', text):
            self.assertTrue(link == 'references/source-manifest.json' or link in
                            {e['path'] for e in MANIFEST['authored']} |
                            {e['reference_path'] for k in ('canonical', 'extracts') for e in MANIFEST[k]}, link)

    def test_route_content_structure_not_quality(self):
        text = (SKILL/'SKILL.md').read_text(encoding='utf-8')
        contract = (SKILL/'references/delivery-contract.md').read_text(encoding='utf-8')
        for phrase in ('現在開始做Podcast', '錄完了該收尾', 'session packet', '待接線', 'BLOCKED',
                       'broadcast-script.md', 'title-and-description.md', 'candidate-review.md',
                       'R043', 'R044', 'R045', 'R049', 'R069', 'R070', 'R071', '錢變貴', 'revision 0→1', 'CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED'):
            self.assertIn(phrase, text + contract, phrase)
        for phrase in ('session-packet.json', 'outbox/', 'PROPOSED_PRODUCER_NOT_IMPLEMENTED', 'method_refs'):
            self.assertIn(phrase, contract, phrase)
        self.assertIsNone(builder.FIXED_EPISODE.search(text)); self.assertIsNone(builder.FIXED_EPISODE.search(contract))
        self.assertNotIn('可錄音', text)

    def test_frontmatter_rejects_bad_name_description_or_missing_trigger(self):
        path = self.root/builder.SKILL_DIR/'SKILL.md'; text = path.read_text(encoding='utf-8')
        for broken, code in [(text.replace('name: ' + SKILL_ID, 'name: other-skill'), 'SKILL_NAME_INVALID'),
                             (text.replace('description: ', 'description: <b>', 1), 'SKILL_DESCRIPTION_INVALID'),
                             (text.replace('錄完了該收尾', '收工', 1), 'SKILL_TRIGGER_MISSING'),
                             (text[4:], 'SKILL_FRONTMATTER_MISSING')]:
            path.write_text(broken, encoding='utf-8')
            self.refuse(code); self.assertFalse(self.zip.exists())
        path.write_text(text, encoding='utf-8')

    # --- source refusals ---------------------------------------------------------------------

    def test_missing_canonical_refuses(self):
        (self.root/'podcast/editorial-method.md').unlink()
        self.refuse('CANONICAL_MISSING:podcast/editorial-method.md'); self.assertFalse(self.zip.exists())

    def test_drifted_canonical_and_stale_ref_hash_refuse(self):
        target = self.root/'podcast/voice-profile-奎叔.md'; original = target.read_bytes()
        target.write_bytes(original + b'\n')
        self.refuse('CANONICAL_DRIFT:podcast/voice-profile-奎叔.md')
        target.write_bytes(original)
        self.manifest(lambda m: m['canonical'][0].update(sha256='0' * 64))
        self.refuse('CANONICAL_DRIFT:'); self.assertFalse(self.zip.exists())

    def test_extract_missing_id_or_edited_line_refuses(self):
        rulings = self.root/'podcast/decisions/owner-rulings.jsonl'; original = rulings.read_bytes()
        rulings.write_bytes(b'\n'.join(l for l in original.split(b'\n') if b'"R044"' not in l))
        self.refuse('EXTRACT_ID_MISSING:R044')
        rulings.write_bytes(original.replace(b'"R069", "date": "2026-10-23"', b'"R069", "date": "2026-10-24"'))
        self.refuse('EXTRACT_DRIFT:R069')
        rulings.write_bytes(original + b'{"id": "R999", "topic": "new ruling appended"}\n')
        self.build()  # appending unrelated rulings does not invalidate the pinned lines

    def test_wrong_episode_contract_refuses(self):
        self.manifest(lambda m: m.update(episode='ep66'))
        self.refuse('EPISODE_CONTRACT_INVALID')
        self.manifest(lambda m: (m.pop('episode'), m.pop('episode_binding')))
        self.refuse('EPISODE_CONTRACT_INVALID')
        self.manifest(lambda m: m.update(episode_binding=builder.BINDING))
        path = self.root/builder.SKILL_DIR/'SKILL.md'; text = path.read_text(encoding='utf-8')
        for fixed in ('本集是 EP.66', '播出日 2026-10-23', '今天做 ep65 收尾'):
            path.write_text(text + '\n' + fixed + '\n', encoding='utf-8')
            self.refuse('EPISODE_CONTRACT_INVALID:SKILL.md')
        self.assertFalse(self.zip.exists())

    def test_unsafe_paths_and_symlinks_refuse(self):
        self.manifest(lambda m: m['canonical'][0].update(source_repo_path='podcast/../../etc/passwd'))
        self.refuse('PATH_INVALID')
        self.manifest(lambda m: m['canonical'][0].update(source_repo_path=MANIFEST['canonical'][0]['source_repo_path']))
        target = self.root/'podcast/editorial-method.md'; real = self.tmp/'outside.md'
        shutil.move(target, real); os.symlink(real, target)
        self.refuse('SYMLINK_FORBIDDEN'); target.unlink(); shutil.move(real, target)
        os.symlink(self.root/'podcast/editorial-method.md', self.root/builder.SKILL_DIR/'references/link.md')
        self.refuse('SYMLINK_FORBIDDEN'); (self.root/builder.SKILL_DIR/'references/link.md').unlink()
        linked = self.tmp/'linked-root'; os.symlink(self.root, linked)
        with self.assertRaises(ValueError) as caught:
            builder.build(linked, self.zip)
        self.assertTrue(str(caught.exception).startswith('SYMLINK_FORBIDDEN'))
        # A symlinked directory inside the root cannot be used to escape it.
        decisions = self.root/'podcast/decisions'; moved = self.tmp/'decisions'
        shutil.move(decisions, moved); os.symlink(moved, decisions)
        self.refuse('SYMLINK_FORBIDDEN'); self.assertFalse(self.zip.exists())

    def test_sensitive_files_and_content_refuse(self):
        env = self.root/builder.SKILL_DIR/'.env'; env.write_text('KEY=1\n')
        self.refuse('SENSITIVE_PATH'); env.unlink()
        self.manifest(lambda m: m['provenance'].append(dict(source_repo_path='podcast/.env', bytes=1, sha256='0'*64)))
        self.refuse('SENSITIVE_PATH:podcast/.env')
        self.manifest(lambda m: m['provenance'].pop())
        target = self.root/'podcast/pre-write-transcript-review.md'
        data = target.read_bytes() + b'\nsk-ant-api03-' + b'A' * 40 + b'\n'; target.write_bytes(data)
        self.manifest(lambda m: next(e for e in m['canonical'] if e['source_repo_path'] == 'podcast/pre-write-transcript-review.md')
                      .update(bytes=len(data), sha256=sha(data)))
        self.refuse('SENSITIVE_CONTENT:references/canonical/pre-write-transcript-review.md'); self.assertFalse(self.zip.exists())

    def test_oversize_file_refuses_before_pin_check(self):
        target = self.root/'podcast/production-guideline.md'
        target.write_bytes(b'x' * (builder.MAX_FILE + 1))
        self.refuse('FILE_TOO_LARGE:podcast/production-guideline.md')

    def test_unlisted_files_in_skill_source_refuse(self):
        stale = self.root/builder.SKILL_DIR/'references/canonical'; stale.mkdir()
        (stale/'editorial-method.md').write_bytes((REPO/'podcast/editorial-method.md').read_bytes())
        self.refuse('SKILL_UNLISTED_FILE:references/canonical/editorial-method.md')
        shutil.rmtree(stale)
        outbox = self.root/builder.SKILL_DIR/'outbox/r0'; outbox.mkdir(parents=True)
        (outbox/'broadcast-script.md').write_text('# draft\n', encoding='utf-8')
        self.refuse('SKILL_UNLISTED_FILE:outbox/r0/broadcast-script.md')

    # --- output refusals never touch originals -----------------------------------------------

    def test_existing_output_or_receipt_never_replaced(self):
        self.zip.write_bytes(b'previous delivery')
        self.refuse('OUTPUT_EXISTS'); self.assertEqual(self.zip.read_bytes(), b'previous delivery')
        self.zip.unlink()
        receipt = self.out/'receipt.json'; receipt.write_bytes(b'{}\n')
        self.refuse('OUTPUT_EXISTS', receipt=receipt)
        self.assertFalse(self.zip.exists()); self.assertEqual(receipt.read_bytes(), b'{}\n')

    def test_output_inside_skill_source_or_bad_suffix_refuses(self):
        self.refuse('OUTPUT_INSIDE_SKILL_SOURCE', output=self.root/builder.SKILL_DIR/'references/x.zip')
        self.refuse('OUTPUT_PATH_INVALID', output=self.out/'skill.tar')
        self.refuse('OUTPUT_PARENT_MISSING', output=self.out/'missing/skill.zip')
        canonical = self.root/'podcast/editorial-method.md'; before = canonical.read_bytes()
        self.refuse('OUTPUT_PATH_INVALID', output=canonical)
        self.assertEqual(canonical.read_bytes(), before)

    def test_output_into_exchange_outbox_with_originals_refuses(self):
        outbox = self.tmp/'exchange/outbox/r0'; outbox.mkdir(parents=True)
        originals = {name: ('original ' + name + '\n').encode() for name in
                     ('broadcast-script.md', 'title-and-description.md', 'candidate-review.md')}
        for name, data in originals.items():
            (outbox/name).write_bytes(data)
        self.refuse('OUTPUT_IN_EXCHANGE_OUTBOX', output=outbox/'skill.zip')
        self.assertEqual({p.name: p.read_bytes() for p in outbox.iterdir()}, originals)


def tree(path):
    """Every directory and file byte under path, so a refused run can be shown to have written nothing."""
    return {p.relative_to(path).as_posix(): (None if p.is_dir() else p.read_bytes()) for p in sorted(path.rglob('*'))}


class DesktopSkillCli(unittest.TestCase):
    """The real command line, as root runs it: exit status, stderr code and the filesystem afterwards."""

    setUp = DesktopSkill.setUp

    def cli(self, output, receipt=None, root=None):
        args = [sys.executable, '-I', str(CLI), '--source-root', str(root or self.root), '--output', str(output)]
        if receipt is not None:
            args += ['--receipt', str(receipt)]
        return subprocess.run(args, capture_output=True, text=True, timeout=120)

    def refused(self, code, output, receipt=None):
        run = self.cli(output, receipt)
        self.assertEqual(run.returncode, 2, run.stdout + run.stderr)
        self.assertTrue(run.stderr.startswith(code), run.stderr)
        self.assertEqual(run.stdout, '')
        return run

    def exchange(self):
        outbox = self.tmp/'exchange/outbox'; deep = outbox/'r0/drafts/nested'; deep.mkdir(parents=True)
        (self.tmp/'exchange/inbox').mkdir()
        return outbox, [outbox, outbox/'r0', outbox/'r0/drafts', deep]

    def test_cli_zip_into_empty_outbox_root_revision_or_deeper_refuses_without_writing(self):
        outbox, targets = self.exchange()
        targets.append(self.tmp/'exchange/OUTBOX'); targets[-1].mkdir()
        before = tree(self.tmp/'exchange')
        for target in targets:
            self.refused('OUTPUT_IN_EXCHANGE_OUTBOX', target/(SKILL_ID + '.zip'))
            self.assertEqual(tree(self.tmp/'exchange'), before, target)
        self.assertEqual(tree(self.out), {})

    def test_cli_receipt_into_outbox_refuses_before_zip_is_written(self):
        outbox, targets = self.exchange()
        before = tree(self.tmp/'exchange')
        for target in targets:
            self.refused('OUTPUT_IN_EXCHANGE_OUTBOX', self.zip, receipt=target/'receipt.json')
            self.assertFalse(os.path.lexists(self.zip), target)
            self.assertEqual(tree(self.tmp/'exchange'), before, target)
        self.assertEqual(tree(self.out), {})

    def test_cli_outbox_ancestor_originals_untouched_and_old_refusals_hold(self):
        outbox, _ = self.exchange()
        revision = outbox/'r1'; (revision/'sub').mkdir(parents=True)
        originals = {name: ('original ' + name + '\n').encode() for name in sorted(builder.ORIGINALS)}
        for name, data in originals.items():
            (revision/name).write_bytes(data)
        # Originals under their fixed names mark an exchange area even when the folder is not called outbox.
        renamed = self.tmp/'handoff/r0'; (renamed/'deep').mkdir(parents=True)
        for name, data in originals.items():
            (renamed/name).write_bytes(data)
        before = {path: tree(path) for path in (self.tmp/'exchange', self.tmp/'handoff')}
        for target in (revision/'skill.zip', revision/'sub/skill.zip', renamed/'skill.zip', renamed/'deep/skill.zip'):
            self.refused('OUTPUT_IN_EXCHANGE_OUTBOX', target)
            self.refused('OUTPUT_IN_EXCHANGE_OUTBOX', self.zip, receipt=target.with_suffix('.json'))
            self.assertFalse(os.path.lexists(self.zip))
        self.assertEqual({path: tree(path) for path in before}, before)
        # A symlinked alias cannot smuggle the outbox past the name check.
        alias = self.tmp/'alias'; os.symlink(outbox/'r0', alias)
        self.refused('SYMLINK_FORBIDDEN', alias/'skill.zip')
        self.refused('SYMLINK_FORBIDDEN', self.zip, receipt=alias/'receipt.json'); self.assertFalse(os.path.lexists(self.zip))
        self.assertEqual({path: tree(path) for path in before}, before)
        # Existing output, canonical source drift and method drift still refuse through the CLI.
        self.zip.write_bytes(b'previous delivery')
        self.refused('OUTPUT_EXISTS', self.zip); self.assertEqual(self.zip.read_bytes(), b'previous delivery')
        self.zip.unlink()
        for source in ('podcast/voice-lexicon-奎叔.md', 'podcast/editorial-method.md'):
            target = self.root/source; original = target.read_bytes()
            target.write_bytes(original + b'\n')
            self.refused('CANONICAL_DRIFT:' + source, self.zip); self.assertFalse(os.path.lexists(self.zip))
            target.write_bytes(original)
        rulings = self.root/'podcast/decisions/owner-rulings.jsonl'; original = rulings.read_bytes()
        rulings.write_bytes(original.replace(b'"corrects": "R069-maintenance-reference-only"', b'"corrects": "R036"'))
        self.refused('EXTRACT_DRIFT:R070', self.zip); self.assertFalse(os.path.lexists(self.zip))
        rulings.write_bytes(original)

    def test_cli_normal_artifact_dir_builds_twice_same_bytes_against_canonical(self):
        # Ordinary artifact folders, including one named like a revision, stay usable.
        first, second = self.tmp/'artifacts/c08/r0', self.tmp/'artifacts/rebuild'
        first.mkdir(parents=True); second.mkdir(parents=True)
        runs = [self.cli(first/(SKILL_ID + '.zip'), first/'receipt.json'),
                self.cli(second/(SKILL_ID + '.zip'), second/'receipt.json', root=REPO)]
        for run, folder in zip(runs, (first, second)):
            self.assertEqual(run.returncode, 0, run.stderr)
            self.assertEqual(json.loads(run.stdout), json.loads((folder/'receipt.json').read_bytes()))
        data = (first/(SKILL_ID + '.zip')).read_bytes()
        self.assertEqual((second/(SKILL_ID + '.zip')).read_bytes(), data)
        result = json.loads(runs[0].stdout)
        self.assertEqual((result['zip_bytes'], result['zip_sha256'], result['skill_version']),
                         (len(data), sha(data), MANIFEST['skill_version']))
        rows = {row['path']: row for row in result['files']}
        with zipfile.ZipFile(first/(SKILL_ID + '.zip')) as archive:
            self.assertEqual(sorted(archive.namelist()), sorted(SKILL_ID + '/' + name for name in rows))
            for entry in MANIFEST['canonical']:
                raw = archive.read(SKILL_ID + '/' + entry['reference_path'])
                source = (REPO/entry['source_repo_path']).read_bytes()
                self.assertEqual(raw, source)
                self.assertEqual((len(raw), sha(raw)), (entry['bytes'], entry['sha256']))
                self.assertEqual((rows[entry['reference_path']]['bytes'], rows[entry['reference_path']]['sha256']),
                                 (len(source), sha(source)))
            excerpt = archive.read(SKILL_ID + '/references/canonical/owner-rulings-excerpt.jsonl')
        real = {json.loads(line)['id']: line for line in (REPO/'podcast/decisions/owner-rulings.jsonl').read_bytes().splitlines(keepends=True) if line.strip()}
        self.assertEqual(excerpt, b''.join(real[value] for value in RULINGS))
        entry = MANIFEST['extracts'][0]
        self.assertEqual(entry['ids'], RULINGS)
        self.assertEqual((len(excerpt), sha(excerpt)), (entry['bytes'], entry['sha256']))
        for value in RULINGS:
            self.assertEqual(sha(real[value]), entry['line_sha256'][value], value)
        self.assertEqual(json.loads(real['R070'])['corrects'], 'R069-maintenance-reference-only')
        self.assertEqual(json.loads(real['R049'])['supersedes'], 'R045')
        self.assertEqual(json.loads(real['R071'])['supersedes'], 'R070')


if __name__ == '__main__':
    unittest.main()
