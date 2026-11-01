"""Offline producer -> real public evidence fetch/verifier -> manual-read handoff."""
import sys
sys.dont_write_bytecode = True
import base64
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
import json
from pathlib import Path
import shlex
import subprocess
import tempfile
import unittest

TOOLS = Path(__file__).resolve().parents[1] / 'tools'
spec = importlib.util.spec_from_file_location('ig_patrol', TOOLS / 'ig-patrol.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class PatrolTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.coordination = self.root / 'coordination.md'
        self.coordination.write_text('existing unrelated promise\n')
        self.now = datetime.now(timezone.utc)
        self.posted = self.now - timedelta(hours=3)
        self.cutoff = (self.now - timedelta(days=2)).date().isoformat()
        self.snapshot = {'source': 'owner-ruled-card', 'episode': 'EP68',
                         'recorded_at': (self.now - timedelta(days=1)).isoformat(),
                         'selection_week_end': self.cutoff, 'published_versions': [], 'published_at': None,
                         'calls': [{'code': '4979', 'name': '華星光', 'quadrant': 3}]}
        registry = {'episodes': {'ep68': {'slot_type': 'fri', 'air_date': self.cutoff}}}
        self.originals = {'episode-registry.json': json.dumps(registry).encode(),
                          'ep68/published-calls.json': json.dumps(self.snapshot).encode()}
        self.source = {'kind': 'SYNTHETIC_OFFLINE_FIXTURE', 'formal_read_this_run': False}
        self.urls = ['https://www.instagram.com/p/FIXTURE68/']
        self.requests = []

    def page(self, shortcode, caption='EP68 華星光 4979'):
        media = {'code': shortcode, 'taken_at': int(self.posted.timestamp()),
                 'user': {'username': 'jiucaivoice'}, 'carousel_media_count': 1,
                 'carousel_media': [{'image_versions2': {'candidates': [{'url': 'https://fixture.cdninstagram.com/slide.jpg'}]}}]}
        return ('<meta property="og:url" content="https://www.instagram.com/jiucaivoice/p/' + shortcode + '/">'
                '<meta property="og:title" content="韭菜之聲 on Instagram: ' + caption + '">'
                '<script type="application/json">' + json.dumps(media) + '</script>').encode()

    def fetch(self, url):
        self.requests.append(url)
        if url == m.public.IG_PROFILE or 'search' in url or 'duckduckgo' in url:
            body = ''.join('<a href="' + u + '">post</a>' for u in self.urls).encode()
        elif 'cdninstagram.com' in url:
            # A one-pixel JPEG fixture; the real downloader/verifier validates magic + SHA.
            body = b'\xff\xd8SYNTHETIC_OFFLINE_IMAGE\xff\xd9'
        else:
            body = self.page(m.public.ig_post_shortcode(url))
        return {'status': 200, 'final_url': url, 'body': body,
                'fetched_at': datetime.now(timezone.utc).isoformat()}

    def collect(self, fetcher=None):
        return m.collect(self.originals, self.source, self.root / 'evidence', self.coordination,
                         self.now, fetcher or self.fetch)

    def visual_read(self, package):
        fetched = json.loads((package / 'ig-evidence/fetch-receipt.json').read_bytes())
        read = {'schema': 'ig-independent-visual-read/v1', 'visual_read_by': 'codex:OFFLINE_TEST_ONLY',
                'episode': 'ep68', 'episode_label': 'EP68', 'shortcode': fetched['shortcode'],
                'roster': self.snapshot['calls'], 'slides': fetched['slides']}
        (package / 'codex-read.json').write_text(json.dumps(read))
        return read

    def test_single_candidate_uses_real_fetch_and_verifier_then_explicit_read_completion(self):
        before = deepcopy(self.originals)
        report, _ = self.collect()
        self.assertEqual(report['episodes']['ep68']['status'], 'AWAITING_CODEX_VISUAL_READ')
        package = Path(report['episodes']['ep68']['package'])
        self.assertEqual(package.parent.name, 'ep68')
        self.assertEqual(self.originals, before)
        self.assertNotIn('EVIDENCE_READY', self.coordination.read_text())
        self.assertFalse((package / 'codex-read.json').exists())
        pending = json.loads((package / 'claude-read.pending.json').read_bytes())
        self.assertIsNone(pending['visual_read_by'])
        self.assertEqual(pending['roster'], [])
        self.visual_read(package)
        handoff = m.complete_codex_read(package, self.coordination)
        self.assertEqual(handoff['status'], 'EVIDENCE_READY')
        self.assertIsNone(handoff['claude_read'])
        self.assertIn('codex:p3-g4-ig-patrol EVIDENCE_READY ep=ep68', self.coordination.read_text())
        self.assertTrue(self.coordination.read_text().startswith('existing unrelated promise'))
        self.assertEqual(handoff['publication_mutations'], 0)

    def test_no_and_multiple_candidates_never_fetch_slides_or_claim_ready(self):
        for urls, status in [([], 'NOT_FOUND_LIMITED'),
                             (['https://www.instagram.com/p/A/', 'https://www.instagram.com/p/B/'], 'MULTIPLE_CANDIDATES')]:
            self.urls = urls
            self.requests.clear()
            report, _ = self.collect()
            self.assertEqual(report['episodes']['ep68']['status'], status)
            self.assertFalse(any('cdninstagram.com' in u for u in self.requests))
            self.assertNotIn('EVIDENCE_READY ep=', self.coordination.read_text())

    def test_blocked_profile_saves_body_and_can_recover_via_public_search(self):
        def fetch(url):
            if url == m.public.IG_PROFILE:
                return {'status': 429, 'final_url': 'https://www.instagram.com/accounts/login/',
                        'body': b'blocked', 'fetched_at': datetime.now(timezone.utc).isoformat()}
            return self.fetch(url)
        report, _ = self.collect(fetch)
        self.assertEqual(report['resources'][0]['status'], 429)
        self.assertEqual(Path(report['resources'][0]['body']['path']).read_bytes(), b'blocked')
        self.assertEqual(report['episodes']['ep68']['status'], 'AWAITING_CODEX_VISUAL_READ')

    def test_wrong_owner_conflicting_ep_before_cutoff_and_shell_reject(self):
        for mutation in ['owner', 'ep', 'old', 'shell']:
            def fetch(url):
                row = self.fetch(url)
                if '/p/' in url:
                    if mutation == 'owner': row['body'] = row['body'].replace(b'jiucaivoice', b'foreignowner')
                    if mutation == 'ep': row['body'] = row['body'].replace(b'EP68', b'EP66')
                    if mutation == 'old': row['body'] = row['body'].replace(str(int(self.posted.timestamp())).encode(),
                        str(int((self.now - timedelta(days=4)).timestamp())).encode())
                    if mutation == 'shell': row['body'] = b'<html>Login</html>'
                return row
            report, _ = self.collect(fetch)
            self.assertEqual(report['episodes']['ep68']['status'], 'NOT_FOUND_LIMITED', mutation)

    def test_changed_refetch_or_bad_image_never_returns_ready(self):
        counts = {}
        def fetch(url):
            counts[url] = counts.get(url, 0) + 1
            row = self.fetch(url)
            if url in self.urls and counts[url] > 1:
                row['body'] = row['body'].replace(b'EP68', b'EP66')
            return row
        report, _ = self.collect(fetch)
        self.assertEqual(report['episodes']['ep68']['status'], 'BUNDLE_BLOCKED')
        def bad(url):
            row = self.fetch(url)
            if 'cdninstagram.com' in url: row['body'] = b'LOGIN'
            return row
        report, _ = self.collect(bad)
        self.assertEqual(report['episodes']['ep68']['status'], 'BUNDLE_BLOCKED')

    def test_forged_codex_label_roster_or_sha_cannot_complete(self):
        report, _ = self.collect()
        package = Path(report['episodes']['ep68']['package'])
        good = self.visual_read(package)
        for change in ['sha', 'roster', 'family', 'ep']:
            read = deepcopy(good)
            if change == 'sha': read['slides'][0]['sha256'] = '0' * 64
            if change == 'roster': read['roster'][0]['quadrant'] = 4
            if change == 'family': read['visual_read_by'] = 'claude:fake'
            if change == 'ep': read['episode_label'] = 'EP66'
            (package / 'codex-read.json').write_text(json.dumps(read))
            with self.assertRaises(ValueError): m.complete_codex_read(package, self.coordination)
        self.assertNotIn('EVIDENCE_READY ep=', self.coordination.read_text())

    def test_snapshot_sha_age_and_published_filter(self):
        rows = [{'path': p, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                 'base64': base64.b64encode(raw).decode()} for p, raw in self.originals.items()]
        value = {'schema': 'drive-formal-snapshot/v1', 'writes': 0, 'at_utc': self.now.isoformat(),
                 'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'}, 'files': rows}
        source = self.root / 'snapshot.json'
        source.write_text(json.dumps(value))
        originals, _ = m.load_snapshot(source, self.now)
        self.assertEqual(m.pending_episodes(originals, self.now)[0]['ep68'], self.snapshot)
        for key, change in [('at_utc', (self.now - timedelta(days=9)).isoformat()),
                             ('at_utc', (self.now + timedelta(seconds=1)).isoformat()), ('writes', 1)]:
            bad = {**value, key: change}
            source.write_text(json.dumps(bad))
            with self.assertRaises(ValueError): m.load_snapshot(source, self.now)
        value['files'][1]['sha256'] = '0' * 64
        source.write_text(json.dumps(value))
        with self.assertRaises(ValueError): m.load_snapshot(source, self.now)
        self.snapshot['published_versions'] = [{'url': self.urls[0]}]
        self.originals['ep68/published-calls.json'] = json.dumps(self.snapshot).encode()
        self.assertEqual(m.pending_episodes(self.originals, self.now)[0], {})
        del self.originals['ep68/published-calls.json']
        self.assertEqual(m.pending_episodes(self.originals, self.now)[1][0]['status'], 'SNAPSHOT_NOT_COLLECTED')

    def test_actual_feed_naming_selects_latest_and_does_not_scan_fixtures(self):
        rows = [{'path': p, 'bytes': len(raw), 'sha256': m.sha(raw), 'base64': base64.b64encode(raw).decode()}
                for p, raw in self.originals.items()]
        value = {'schema': 'drive-formal-snapshot/v1', 'writes': 0, 'at_utc': self.now.isoformat(),
                 'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'}, 'files': rows}
        feed = self.root / 'runs/2026-10-30-fri/20261030T104000000000Z'; feed.mkdir(parents=True)
        (feed / '01-snapshot.json').write_text(json.dumps(value))
        _, source = m.latest_snapshot(feed.parent.parent, self.now)
        self.assertEqual(source['snapshot']['path'], str(feed / '01-snapshot.json'))
        (feed / '02-snapshot.json').write_text('broken latest')
        with self.assertRaises(ValueError): m.latest_snapshot(feed.parent.parent, self.now)
        with self.assertRaises(ValueError): m.latest_snapshot(self.root / 'missing', self.now)

    def test_more_than_twelve_links_is_not_false_uniqueness(self):
        self.urls = ['https://www.instagram.com/p/C' + str(i) + '/' for i in range(13)]
        report, _ = self.collect()
        self.assertEqual(report['episodes']['ep68']['status'], 'DISCOVERY_TRUNCATED')

    def test_installer_pins_committed_bytes_and_real_systemd_gates(self):
        spec = importlib.util.spec_from_file_location('ig_installer', TOOLS.parents[1] / 'deploy/install-ig-patrol.py')
        installer = importlib.util.module_from_spec(spec); spec.loader.exec_module(installer)
        repo = self.root / 'repo'; repo.mkdir()
        origin = TOOLS.parents[1]
        for relative in installer.FILES:
            target = repo / relative; target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((origin / relative).read_bytes())
        def git(*args):
            return subprocess.check_output(['git', '-C', str(repo), *args], stderr=subprocess.DEVNULL, text=True).strip()
        git('init'); git('add', '.')
        git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'fixture')
        commit = git('rev-parse', 'HEAD')
        target = repo / 'podcast/tools/ig-patrol.py'; original = target.read_bytes(); target.write_text('dirty')
        result = installer.prepare(repo, commit, self.root / 'releases', self.root / 'units',
                                   self.root / 'evidence', self.coordination)
        pinned = Path(result['source_root'])
        self.assertEqual((pinned / 'podcast/tools/ig-patrol.py').read_bytes(), original)
        unit = (self.root / 'units/jcv-podcast-ig-patrol.service').read_text()
        gates = [line.split('=', 1)[1] for line in unit.splitlines() if line.startswith('ExecStartPre=')][1:]
        repo.rename(self.root / 'retired')
        for gate in gates:
            self.assertEqual(subprocess.run(shlex.split(gate), cwd=pinned, capture_output=True).returncode, 0)
        drift = pinned / 'podcast/tools/ig-patrol.py'; drift.chmod(0o644); drift.write_text('drift')
        self.assertNotEqual(subprocess.run(shlex.split(gates[-1]), cwd=pinned, capture_output=True).returncode, 0)
        with self.assertRaises(ValueError):
            installer.prepare(self.root / 'retired', commit, self.root / 'releases', self.root / 'other-units',
                              self.root / 'evidence', self.coordination)
        for p in pinned.rglob('*'):
            if p.is_dir(): p.chmod(0o755)
        pinned.chmod(0o755)


if __name__ == '__main__':
    unittest.main()
