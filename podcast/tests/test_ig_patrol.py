"""Offline producer -> real public evidence fetch/verifier -> manual-read handoff."""
import sys
sys.dont_write_bytecode = True
import base64
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import runpy
import shlex
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from contextlib import redirect_stdout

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
                          'ep68/published-calls.json': json.dumps(self.snapshot).encode(),
                          'tools/biaotai-history.json': b'{}'}
        self.source = {'kind': 'SYNTHETIC_OFFLINE_FIXTURE', 'formal_read_this_run': False,
                       'publication_bindings_complete': True}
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
            body = (('<meta property="og:url" content="https://www.instagram.com/jiucaivoice/">'
                     if url == m.public.IG_PROFILE else '') +
                    'Public search results for jiucaivoice, no private authentication. ' +
                    ('No results found. ' if not self.urls else '') +
                    ''.join('<a href="' + u + '">post</a>' for u in self.urls)).encode()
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
                'roster': self.snapshot['calls'], 'slides': fetched['slides'],
                'slide_roles': {'1': 'SYNTHETIC_OFFLINE_TEST quadrant card'},
                'slide_observations': [{'index': 1, 'printed_episode_label': 'EP68',
                                        'printed_rows': self.snapshot['calls']}]}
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

    def test_blocked_profile_saves_body_and_cannot_claim_discovery_complete(self):
        def fetch(url):
            if url == m.public.IG_PROFILE:
                return {'status': 429, 'final_url': 'https://www.instagram.com/accounts/login/',
                        'body': b'blocked', 'fetched_at': datetime.now(timezone.utc).isoformat()}
            return self.fetch(url)
        report, _ = self.collect(fetch)
        self.assertEqual(report['resources'][0]['status'], 429)
        self.assertEqual(Path(report['resources'][0]['body']['path']).read_bytes(), b'blocked')
        self.assertEqual(report['episodes']['ep68']['status'], 'DISCOVERY_INCOMPLETE')
        self.assertFalse(any('cdninstagram.com' in url for url in self.requests))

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
            self.assertEqual(report['episodes']['ep68']['status'],
                             'DISCOVERY_INCOMPLETE' if mutation in ('owner', 'shell') else 'NOT_FOUND_LIMITED', mutation)
            if mutation == 'owner':
                self.assertTrue(any(gap.get('raw_owners') == ['foreignowner'] for gap in report['gaps']))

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

    def test_roster_only_read_without_observations_is_rejected(self):
        report, _ = self.collect()
        package = Path(report['episodes']['ep68']['package'])
        read = self.visual_read(package)
        del read['slide_observations']
        (package / 'codex-read.json').write_text(json.dumps(read))
        with self.assertRaisesRegex(ValueError, 'PER_SLIDE_OBSERVATIONS_REQUIRED'):
            m.complete_codex_read(package, self.coordination)
        # A correctly observed roster is allowed to equal the canonical roster.
        self.visual_read(package)
        self.assertEqual(m.complete_codex_read(package, self.coordination)['status'], 'EVIDENCE_READY')

    def test_each_bad_seed_or_candidate_blocks_all_bundles(self):
        for location in ['search.brave.com', 'duckduckgo.com', 'search.yahoo.com', '/p/']:
            def fetch(url):
                row = self.fetch(url)
                if location in url: row['status'] = 429
                return row
            report, _ = self.collect(fetch)
            self.assertEqual(report['episodes']['ep68']['status'], 'DISCOVERY_INCOMPLETE')
            self.assertNotIn('package', report['episodes']['ep68'])

    def test_original_js_binding_rule_for_versions_history_and_confirmations(self):
        for relative, value in [
            ('ep66/published-calls.json', {'published_versions': [{'url': self.urls[0]}]}),
            ('tools/biaotai-history.json', {'rows': [{'episode': 'EP66', 'url': self.urls[0]}]}),
            ('ep66/publication-confirmations/owner.json', {'episode': 'EP66', 'url': self.urls[0]})]:
            old = dict(self.originals)
            self.originals[relative] = json.dumps(value).encode()
            report, _ = self.collect()
            if relative.endswith('published-calls.json'):
                self.assertEqual(report['episodes']['ep68']['status'], 'BUNDLE_BLOCKED', relative)
                self.assertIn('SHORTCODE_BINDING_REJECTED', report['episodes']['ep68']['reason'])
            else:
                self.assertEqual(report['episodes']['ep68']['status'], 'BINDINGS_INCOMPLETE', relative)
                self.assertTrue(report['episodes']['ep68']['binding_gaps'][0]['shortcode_hit'])
            self.originals = old
        self.source['publication_bindings_complete'] = False
        report, _ = self.collect()
        self.assertEqual(report['episodes']['ep68']['status'], 'BINDINGS_INCOMPLETE')

    def test_same_post_matching_two_pending_episodes_is_ambiguous(self):
        registry = json.loads(self.originals['episode-registry.json'])
        registry['episodes']['ep66'] = registry['episodes']['ep68']
        self.originals['episode-registry.json'] = json.dumps(registry).encode()
        self.originals['ep66/published-calls.json'] = json.dumps({**self.snapshot, 'episode': 'EP66'}).encode()
        def fetch(url):
            row = self.fetch(url)
            if '/p/' in url: row['body'] = row['body'].replace(b'EP68 ', b'')
            return row
        report, _ = self.collect(fetch)
        self.assertEqual([row['status'] for row in report['episodes'].values()], ['AMBIGUOUS', 'AMBIGUOUS'])

    def test_binding_producer_collects_real_named_files_and_rejects_symlink(self):
        root = self.root / 'formal'; root.mkdir()
        for relative, raw in self.originals.items():
            file = root / relative; file.parent.mkdir(parents=True, exist_ok=True); file.write_bytes(raw)
        (root / 'ep66/publication-confirmations').mkdir(parents=True)
        (root / 'ep66/publication-confirmations/owner.json').write_text('{"episode":"EP66"}')
        helper = runpy.run_path(str(TOOLS / 'lib/drive-session/ig-patrol-reader.py'),
            init_globals={'ROOT': root, 'base64': base64, 'hashlib': hashlib, 're': __import__('re')})
        registry_raw = self.originals['episode-registry.json']
        seed = {'schema': 'drive-formal-snapshot/v1', 'writes': 0, 'at_utc': self.now.isoformat(),
                'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'},
                'files': [{'path': 'episode-registry.json', 'bytes': len(registry_raw),
                           'sha256': m.sha(registry_raw), 'base64': base64.b64encode(registry_raw).decode()}]}
        collected = helper['add_ig_publication_bindings'](deepcopy(seed))
        binding = collected['ig_publication_bindings']
        self.assertTrue(binding['complete'])
        self.assertEqual(collected['files'], seed['files'], 'patrol-only history must not enter Drive packet files')
        self.assertIn('ep66/publication-confirmations/owner.json', binding['paths'])
        for row in binding['files']:
            raw = base64.b64decode(row['base64'])
            self.assertEqual(m.sha(raw), row['sha256'])
        cached = self.root / 'snapshot.json'; cached.write_text(json.dumps(collected))
        originals, source = m.load_snapshot(cached, self.now)
        self.assertTrue(source['publication_bindings_complete'])
        self.assertIn('ep68', m.pending_episodes(originals, self.now)[0])
        report, _ = m.collect(originals, source, self.root / 'producer-evidence', self.coordination, self.now, self.fetch)
        self.assertEqual(report['episodes']['ep68']['status'], 'AWAITING_CODEX_VISUAL_READ')
        (root / 'ep66/publication-confirmations/owner.json').unlink()
        (root / 'ep66/publication-confirmations/owner.json').symlink_to(root / 'tools/biaotai-history.json')
        collected = helper['add_ig_publication_bindings'](deepcopy(seed))
        self.assertFalse(collected['ig_publication_bindings']['complete'])

    def test_binding_producer_keeps_non_json_names_and_subdirectory_gaps(self):
        root = self.root / 'formal-all-names'; root.mkdir()
        for relative, raw in self.originals.items():
            file = root / relative; file.parent.mkdir(parents=True, exist_ok=True); file.write_bytes(raw)
        directory = root / 'ep66/publication-confirmations'; directory.mkdir(parents=True)
        helper = runpy.run_path(str(TOOLS / 'lib/drive-session/ig-patrol-reader.py'),
            init_globals={'ROOT': root, 'base64': base64, 'hashlib': hashlib, 're': __import__('re')})
        registry = self.originals['episode-registry.json']
        seed = {'schema': 'drive-formal-snapshot/v1', 'writes': 0, 'at_utc': self.now.isoformat(),
                'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'},
                'files': [{'path': 'episode-registry.json', 'bytes': len(registry),
                           'sha256': m.sha(registry), 'base64': base64.b64encode(registry).decode()}]}
        for filename in ('owner.JSON', 'owner.json.tmp'):
            for hit in (False, True):
                with self.subTest(filename=filename, hit=hit):
                    (directory / filename).write_text(json.dumps({'url': '/p/' + ('FIXTURE68' if hit else 'OtherPost') + '/'}))
                    snapshot = helper['add_ig_publication_bindings'](deepcopy(seed))
                    self.assertTrue(snapshot['ig_publication_bindings']['complete'])
                    cached = self.root / 'snapshot-all-names.json'; cached.write_text(json.dumps(snapshot))
                    originals, source = m.load_snapshot(cached, self.now)
                    self.assertIn('ep66/publication-confirmations/' + filename, originals)
                    with patch.object(m.public, 'fetch_ig_evidence', wraps=m.public.fetch_ig_evidence) as fetch_bundle:
                        report, _ = m.collect(originals, source, self.root / f'{filename}-{hit}', self.coordination, self.now, self.fetch)
                        self.assertEqual(report['episodes']['ep68']['status'], 'BINDINGS_INCOMPLETE' if hit else 'AWAITING_CODEX_VISUAL_READ')
                        if hit: fetch_bundle.assert_not_called()
                        else: fetch_bundle.assert_called_once()
            (directory / filename).unlink()
        (directory / 'nested').mkdir()
        snapshot = helper['add_ig_publication_bindings'](deepcopy(seed))
        self.assertFalse(snapshot['ig_publication_bindings']['complete'])
        self.assertTrue(any('nested:' in gap for gap in snapshot['ig_publication_bindings']['gaps']))
        self.assertEqual(snapshot['files'], seed['files'])
        self.assertFalse(m.binding_path('ep66/publication-confirmations/..'))

    def test_blocked_cli_appends_coordination_without_erasing_other_promises(self):
        argv = ['ig-patrol.py', '--feed-runs-root', str(self.root / 'absent'),
                '--output-root', str(self.root / 'evidence'), '--coordination-file', str(self.coordination)]
        with patch.object(sys, 'argv', argv), patch.object(m, 'assert_development_host', return_value={}), \
                patch.object(m.public, 'fetch_ig_resource', side_effect=self.fetch), redirect_stdout(io.StringIO()):
            self.assertEqual(m.main(), 2)
        self.assertTrue(self.coordination.read_text().startswith('existing unrelated promise'))
        self.assertIn('codex:p3-g4-ig-patrol BLOCKED', self.coordination.read_text())

    def test_bad_coordination_does_not_hide_primary_blocked_receipt(self):
        argv = ['ig-patrol.py', '--feed-runs-root', str(self.root / 'absent'),
                '--output-root', str(self.root / 'evidence'), '--coordination-file', str(self.root)]
        output = io.StringIO()
        with patch.object(sys, 'argv', argv), patch.object(m, 'assert_development_host', return_value={}), \
                patch.object(m.public, 'fetch_ig_resource', side_effect=self.fetch), redirect_stdout(output):
            self.assertEqual(m.main(), 2)
        receipt = json.loads(output.getvalue())
        self.assertEqual(receipt['coordination_error'], 'IsADirectoryError')
        self.assertTrue(Path(receipt['receipt']).is_file())

    def test_search_consent_challenge_and_redirect_links(self):
        for page in ['<h1>Before you continue</h1><a href="https://example.com/privacy">privacy</a>',
                     '<h1>Verify you are human</h1>', '<html><a href="/preferences">Settings</a></html>']:
            self.assertFalse(m.verified_search_results(page))
        self.assertTrue(m.verified_search_results('<p>No results found for this query.</p>'))
        redirected = '<a href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.instagram.com%2Fp%2FFOUND68%2F">post</a>'
        self.assertTrue(m.verified_search_results(redirected))
        self.assertEqual(m.post_urls(redirected), {'https://www.instagram.com/p/FOUND68/'})
        self.assertTrue(m.verified_search_results('<h3><a href="https://example.com/article">result</a></h3>'))
        for challenge in ('Just a moment...', 'Checking your browser', 'Enable JavaScript and cookies',
                          'unusual traffic', 'Security check', 'Select all squares containing a duck',
                          'Please verify', 'CAPTCHA', 'Verify <span>you</span> are human'):
            self.assertFalse(m.verified_search_results(challenge + '<p>No results found</p>'))

    def test_optional_binding_read_errors_and_limits_never_fail_existing_feed(self):
        root = self.root / 'optional'; (root / 'tools').mkdir(parents=True)
        history = root / 'tools/biaotai-history.json'; history.write_text('{}')
        helper = runpy.run_path(str(TOOLS / 'lib/drive-session/ig-patrol-reader.py'),
            init_globals={'ROOT': root, 'base64': base64, 'hashlib': hashlib, 're': __import__('re')})
        seed = {'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'},
                'files': [{'path': 'existing-research.json', 'sha256': 'original'}]}
        original_open = Path.open
        def unreadable(file, *args, **kwargs):
            if file == history: raise PermissionError('SYNTHETIC_PERMISSION_DENIED')
            return original_open(file, *args, **kwargs)
        with patch.object(Path, 'open', unreadable):
            result = helper['add_ig_publication_bindings'](deepcopy(seed))
        self.assertEqual(result['files'], seed['files'])
        self.assertTrue(any('PermissionError' in gap for gap in result['ig_publication_bindings']['gaps']))
        history.write_bytes(b'x' * (512 * 1024 + 1))
        result = helper['add_ig_publication_bindings'](deepcopy(seed))
        self.assertFalse(result['ig_publication_bindings']['complete'])
        for number in range(60, 65):
            ep = root / ('ep' + str(number)); ep.mkdir()
            (ep / 'published-calls.json').write_bytes(b'x' * (350 * 1024))
        result = helper['add_ig_publication_bindings'](deepcopy(seed))
        self.assertLessEqual(len(json.dumps(result['ig_publication_bindings'], ensure_ascii=False).encode()), 1024 * 1024)
        self.assertEqual(result['ig_publication_bindings']['serialized_bytes'],
                         len(json.dumps(result['ig_publication_bindings'], ensure_ascii=False).encode()))
        self.assertEqual(result['files'], seed['files'])
        clock_values = iter((0, 4))
        with patch.object(helper['time'], 'monotonic', side_effect=lambda: next(clock_values, 4)):
            timed = helper['add_ig_publication_bindings'](deepcopy(seed))
        self.assertFalse(timed['ig_publication_bindings']['complete'])
        self.assertTrue(any('time_budget' in gap for gap in timed['ig_publication_bindings']['gaps']))
        self.assertEqual(timed['files'], seed['files'])

    def test_malformed_confirmation_raw_hit_blocks_before_evidence_fetch(self):
        self.originals['ep66/publication-confirmations/bad.json'] = b'{bad'
        report, _ = self.collect()
        self.assertEqual(report['episodes']['ep68']['status'], 'AWAITING_CODEX_VISUAL_READ')
        self.assertEqual(report['episodes']['ep68']['binding_gaps'][0]['episode'], 'ep66')
        self.originals['tools/biaotai-history.json'] = b'{broken without this candidate'
        report, _ = self.collect()
        self.assertEqual(report['episodes']['ep68']['status'], 'AWAITING_CODEX_VISUAL_READ')
        self.assertTrue(any(gap['path'] == 'tools/biaotai-history.json' and not gap['shortcode_hit']
                            for gap in report['episodes']['ep68']['binding_gaps']))
        self.originals['tools/biaotai-history.json'] = b'{}'
        for relative in ('ep66/publication-confirmations/bad.json',
                         'tools/biaotai-history.json'):
            saved = dict(self.originals)
            for url in (self.urls[0], self.urls[0].replace('/p/', '/jiucaivoice/p/')):
                self.originals[relative] = ('{broken "url":"' + url + '"').encode()
                with patch.object(m.public, 'fetch_ig_evidence') as fetch_bundle:
                    report, _ = self.collect()
                    self.assertEqual(report['episodes']['ep68']['status'], 'BINDINGS_INCOMPLETE')
                    self.assertTrue(report['episodes']['ep68']['binding_gaps'][0]['shortcode_hit'])
                    fetch_bundle.assert_not_called()
            self.originals = saved
        self.originals['ep66/publication-confirmations/bad.json'] = b'{bad no hit'
        self.originals['ep68/publication-confirmations/bad.json'] = b'{bad FIXTURE68'
        report, _ = self.collect()
        self.assertEqual(report['episodes']['ep68']['status'], 'AWAITING_CODEX_VISUAL_READ')
        self.assertTrue(any(gap.get('same_episode') for gap in report['episodes']['ep68']['binding_gaps']))
        self.originals['ep68/publication-confirmations/bad.json'] = b'{bad FIXTURE68'.lower()
        report, _ = self.collect()
        self.assertEqual(report['episodes']['ep68']['status'], 'AWAITING_CODEX_VISUAL_READ')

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
        with patch.object(installer.subprocess, 'check_output', return_value='Linger=no\n'):
            with self.assertRaisesRegex(ValueError, 'LINGER_YES_REQUIRED'): installer.require_linger()
        installer.require_linger = lambda: None  # Native Linger is read separately; fixture runner has no user bus.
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
