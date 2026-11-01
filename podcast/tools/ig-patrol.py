#!/usr/bin/env python3
"""Development-only public IG evidence collection. Never publishes or invokes models."""
import sys
sys.dont_write_bytecode = True
import argparse
import base64
import fcntl
import hashlib
import html
import importlib.util
import json
import re
import tempfile
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote, urlparse

spec = importlib.util.spec_from_file_location('public_release_context', Path(__file__).with_name('public-release-context.py'))
public = importlib.util.module_from_spec(spec)
spec.loader.exec_module(public)
TAIPEI = public.TAIPEI
sha = lambda raw: hashlib.sha256(raw).hexdigest()


def write_json(file, value):
    with file.open('x') as output:
        output.write(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def pin(file):
    raw = file.read_bytes()
    return {'path': str(file), 'bytes': len(raw), 'sha256': sha(raw)}


def instant(value):
    value = public.confirmation_time(value)
    if not value:
        raise ValueError('AWARE_TIMESTAMP_REQUIRED')
    return datetime.fromisoformat(value)


def assert_development_host():
    expected = {'instance/name': 'jcv-code-dev', 'project/project-id': 'serious-courage-498515-g0'}
    actual = {}
    for key in expected:
        request = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/' + key,
                                         headers={'Metadata-Flavor': 'Google'})
        with urllib.request.urlopen(request, timeout=5) as response:
            actual[key] = response.read().decode()
    if actual != expected:
        raise ValueError('DEVELOPMENT_HOST_REQUIRED')
    return actual


def load_snapshot(file, now):
    """Consume the existing feed's originals, without contacting its formal reader."""
    if file.is_symlink() or file.stat().st_size > 128 * 1024 * 1024:
        raise ValueError('UNSAFE_OR_OVERSIZED_SNAPSHOT')
    snapshot = json.loads(file.read_bytes())
    if (snapshot.get('schema') != 'drive-formal-snapshot/v1'
            or snapshot.get('identity', {}).get('instance/name') != 'jcv-dev'
            or snapshot.get('identity', {}).get('project/project-id') != 'jcv-dev-joyce-20260605'
            or snapshot.get('writes') != 0):
        raise ValueError('FEED_SNAPSHOT_IDENTITY_MISMATCH')
    if not timedelta(0) <= now - instant(snapshot.get('at_utc')) <= timedelta(days=8):
        raise ValueError('FEED_SNAPSHOT_STALE_OR_FUTURE')
    originals = {}
    for row in snapshot['files']:
        relative = row.get('path', '')
        if relative != 'episode-registry.json' and not re.fullmatch(r'ep[1-9]\d*/published-calls.json', relative):
            continue
        raw = base64.b64decode(row['base64'], validate=True)
        if relative in originals or len(raw) != row['bytes'] or sha(raw) != row['sha256']:
            raise ValueError('FEED_ORIGINAL_BINDING_MISMATCH')
        originals[relative] = raw
    return originals, {'kind': 'existing-feed-cache', 'snapshot': pin(file), 'at_utc': snapshot['at_utc'],
                       'formal_read_this_run': False}


def latest_snapshot(root, now):
    # drive-cycle.py: date-slot / wait-drive-session.py: UTC run / NN-snapshot.json.
    # Never silently fall back to an older valid snapshot when the newest is broken.
    candidates = sorted(root.glob('*/*/*-snapshot.json'))
    if not candidates:
        raise ValueError('NO_RECENT_FEED_SNAPSHOT: waiting for the existing Wednesday/Friday feed')
    return load_snapshot(candidates[-1], now)


def pending_episodes(originals, now):
    registry = json.loads(originals['episode-registry.json'])
    pending, gaps = {}, []
    for episode, entry in registry['episodes'].items():
        if not re.fullmatch(r'ep[1-9]\d*', episode):
            raise ValueError('INVALID_REGISTRY_EPISODE')
        if entry.get('slot_type') != 'fri' or entry.get('status') == 'cancelled' or entry['air_date'] > now.astimezone(TAIPEI).date().isoformat():
            continue
        relative = episode + '/published-calls.json'
        if relative not in originals:
            gaps.append({'episode': episode, 'status': 'SNAPSHOT_NOT_COLLECTED', 'publication': 'unknown'})
            continue
        snapshot = json.loads(originals[relative])
        if snapshot.get('source') != 'owner-ruled-card':
            continue
        if snapshot.get('episode') != episode.upper() or not isinstance(snapshot.get('published_versions'), list):
            raise ValueError('OWNER_SNAPSHOT_IDENTITY_OR_VERSIONS_INVALID')
        if snapshot['published_versions'] or snapshot.get('published_at'):
            continue
        instant(snapshot.get('recorded_at'))
        calls = snapshot.get('calls')
        if (not isinstance(calls, list) or not calls or len({row['code'] for row in calls}) != len(calls)
                or any(not re.fullmatch(r'\d{4}', row['code']) or not row.get('name')
                       or row.get('quadrant') not in (1, 2, 3, 4) for row in calls)):
            raise ValueError('OWNER_ROSTER_INVALID')
        pending[episode] = snapshot
    return pending, gaps


def post_urls(page):
    """Only extract actual public IG links, never synthesize a guessed shortcode."""
    decoded = html.unescape(page).replace('\\/', '/')
    found = set()
    pattern = r'(?:https://(?:www\.)?instagram\.com)?/(?:jiucaivoice/)?p/([A-Za-z0-9_-]+)(?:/|["\x27?#\s<])'
    for match in re.finditer(pattern, decoded):
        found.add('https://www.instagram.com/p/' + match[1] + '/')
    return found


def caption_matches(page, episode, snapshot):
    meta = public.OG_TITLE.search(page)
    caption = html.unescape(meta.group(1)) if meta else ''
    if ' on Instagram: ' not in caption:
        return False
    caption = caption.split(' on Instagram: ', 1)[1]
    labels = {int(n) for n in re.findall(r'\bEP\.?\s*0*([1-9]\d*)\b', caption, re.I)}
    # A conflicting EP must not be rescued by matching tickers.
    if labels:
        return labels == {int(episode[2:])}
    return all(re.search(r'(?<!\d)' + row['code'] + r'(?!\d)', caption) and row['name'] in caption
               for row in snapshot['calls'])


class Capture:
    def __init__(self, directory, fetcher=public.fetch_ig_resource):
        self.directory, self.fetcher, self.resources = directory, fetcher, []

    def fetch(self, url):
        index = len(self.resources) + 1
        row = {'url': url}
        self.resources.append(row)
        try:
            response = self.fetcher(url)
            body = self.directory / f'resource-{index:02d}.body'
            body.write_bytes(response['body'])
            row.update({k: response[k] for k in ('status', 'final_url', 'fetched_at')})
            row['body'] = pin(body)
            return response
        except Exception as error:
            row.update(status='FETCH_FAILED', error_type=type(error).__name__)
            # Avoid printing transport errors containing headers/session state.
            raise ValueError('PUBLIC_FETCH_FAILED: ' + type(error).__name__) from error
        finally:
            write_json(self.directory / f'resource-{index:02d}.json', row)


def collect(originals, source, output, coordination, now, fetcher=public.fetch_ig_resource):
    output.mkdir(parents=True, exist_ok=True)
    run = Path(tempfile.mkdtemp(prefix=now.astimezone(TAIPEI).strftime('%Y%m%dT%H%M%S-'), dir=output))
    capture = Capture(run, fetcher)
    report = {'schema': 'ig-patrol/v1', 'checked_at': now.isoformat(),
              'checked_at_taipei': now.astimezone(TAIPEI).strftime('%Y-%m-%d(%a) %H:%M:%S %z'),
              'source': source, 'discovery_limited': True, 'publication_mutations': 0,
              'models_invoked': 0, 'episodes': {}, 'gaps': []}
    pending, report['gaps'] = pending_episodes(originals, now)
    urls = set()
    seeds = [public.IG_PROFILE]
    # Searches remain public and bounded to one diversified batch, with Moli.
    if pending:
        terms = ' OR '.join(ep.upper() for ep in pending)
        query = quote('site:instagram.com/jiucaivoice/ (' + terms + ')')
        seeds += ['https://search.brave.com/search?q=' + query,
                  'https://html.duckduckgo.com/html/?q=' + query,
                  'https://search.yahoo.com/search?p=' + query]
    for seed in seeds:
        try:
            response = capture.fetch(seed)
            if response['status'] == 200:
                urls.update(post_urls(response['body'].decode('utf-8', 'replace')))
            else:
                report['gaps'].append({'url': seed, 'status': response['status']})
        except ValueError as error:
            report['gaps'].append({'url': seed, 'status': str(error)})
    # Never select a unique candidate from a truncated set.
    overflow = len(urls) > 12
    matches = {episode: [] for episode in pending}
    for url in sorted(urls)[:12]:
        try:
            response = capture.fetch(url)
            if response['status'] != 200:
                raise ValueError('POST_HTTP_BLOCKED')
            for episode, snapshot in pending.items():
                identity = public.verify_ig_publication(url, snapshot['recorded_at'], lambda _: response['body'])
                cutoff = instant(snapshot['selection_week_end'] + 'T23:59:59+08:00')
                if instant(identity['published_at']) <= cutoff:
                    continue
                if caption_matches(response['body'].decode('utf-8', 'replace'), episode, snapshot):
                    matches[episode].append(url)
        except (ValueError, KeyError) as error:
            report['gaps'].append({'url': url, 'status': type(error).__name__ + ': ' + str(error)[:180]})
    for episode, snapshot in pending.items():
        candidates = matches[episode]
        row = {'candidates': candidates, 'publication': 'unknown'}
        report['episodes'][episode] = row
        if overflow or len(candidates) != 1:
            row['status'] = 'DISCOVERY_TRUNCATED' if overflow else 'MULTIPLE_CANDIDATES' if candidates else 'NOT_FOUND_LIMITED'
            continue
        bundle = output / episode / run.name / 'ig-evidence'
        bundle.mkdir(parents=True)
        try:
            receipt = public.fetch_ig_evidence(candidates[0], snapshot['recorded_at'], bundle, capture.fetch)
            public.verify_ig_evidence_bundle(candidates[0], snapshot['recorded_at'], bundle)
            # Caption must still match the separately refreshed evidence page.
            if not caption_matches((bundle / 'page.html').read_text(), episode, snapshot):
                raise ValueError('CANDIDATE_CHANGED_DURING_FETCH')
            package = bundle.parent
            (package / 'published-calls.json').write_bytes(originals[episode + '/published-calls.json'])
            write_json(package / 'source.json', source)
            write_json(package / 'claude-read.pending.json', {'status': 'PENDING_CLAUDE_VISUAL_READ',
                       'visual_read_by': None, 'episode': None, 'episode_label': None, 'shortcode': receipt['shortcode'],
                       'roster': [], 'slides': []})
            (package / 'README.md').write_text('Codex 須實際逐張看 ig-evidence/slide-N.jpg，另寫 codex-read.json；不要複製凍結名單冒充讀圖。\n'
                '用 --complete-codex-read 核 SHA 與名單，成功才交 EVIDENCE_READY。Claude 另行獨立讀同批圖。\n'
                '本包未蓋章；正式寫入仍需 O02。蓋章前超過六小時須重抓並重新綁兩份讀圖。\n')
            row.update(status='AWAITING_CODEX_VISUAL_READ', package=str(package))
        except Exception as error:
            row.update(status='BUNDLE_BLOCKED', reason=type(error).__name__ + ': ' + str(error)[:180])
    report['resources'] = capture.resources
    report['status'] = 'AWAITING_VISUAL_READ' if any(r['status'] == 'AWAITING_CODEX_VISUAL_READ' for r in report['episodes'].values()) else 'NO_EVIDENCE_READY'
    write_json(run / 'patrol-receipt.json', report)
    # This queue is an instruction for the existing controller, never an automatic model dispatch.
    with coordination.open('a') as output_file:
        fcntl.flock(output_file, fcntl.LOCK_EX)
        output_file.write(f'\ncodex:p3-g4-ig-patrol PATROL_CHECKED at={report["checked_at_taipei"]} status={report["status"]} receipt={run}/patrol-receipt.json\n')
    return report, run


def complete_codex_read(package, coordination):
    """Only called after this Codex actually viewed the images; never called by the timer."""
    snapshot = json.loads((package / 'published-calls.json').read_bytes())
    read = json.loads((package / 'codex-read.json').read_bytes())
    receipt = json.loads((package / 'ig-evidence/fetch-receipt.json').read_bytes())
    public.verify_ig_evidence_bundle(receipt['canonical_url'], snapshot['recorded_at'], package / 'ig-evidence')
    roster = lambda rows: sorted(({k: r[k] for k in ('code', 'name', 'quadrant')} for r in rows), key=lambda r: r['code'])
    pins = lambda rows: [{k: row[k] for k in ('index', 'bytes', 'sha256')} for row in rows]
    if (read.get('schema') != 'ig-independent-visual-read/v1' or not re.fullmatch(r'codex:.+', read.get('visual_read_by', ''))
            or read.get('episode') != snapshot['episode'].lower() or read.get('episode_label') != snapshot['episode']
            or read.get('shortcode') != receipt['shortcode'] or roster(read.get('roster', [])) != roster(snapshot['calls'])
            or pins(read.get('slides', [])) != pins(receipt['slides'])):
        raise ValueError('CODEX_READ_EP_ROSTER_OR_SLIDE_SHA_MISMATCH')
    completed = {'schema': 'ig-patrol-handoff/v1', 'status': 'EVIDENCE_READY', 'episode': read['episode'],
                 'codex_read': pin(package / 'codex-read.json'), 'claude_read': None,
                 'claude_status': 'PENDING_CLAUDE_VISUAL_READ', 'publication_mutations': 0,
                 'at': datetime.now(timezone.utc).isoformat()}
    write_json(package / 'handoff.json', completed)
    with coordination.open('a') as output:
        fcntl.flock(output, fcntl.LOCK_EX)
        output.write(f'\ncodex:p3-g4-ig-patrol EVIDENCE_READY ep={read["episode"]} package={package} claude_read=PENDING publication_mutations=0 at={completed["at"]}\n')
    return completed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--snapshot', type=Path)
    group.add_argument('--feed-runs-root', type=Path)
    group.add_argument('--complete-codex-read', type=Path)
    parser.add_argument('--output-root', type=Path, required=True)
    parser.add_argument('--coordination-file', type=Path, required=True)
    args = parser.parse_args()
    args.output_root.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc)
    try:
        assert_development_host()
        with (args.output_root / '.patrol.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if args.complete_codex_read:
                result = complete_codex_read(args.complete_codex_read.resolve(), args.coordination_file)
            else:
                originals, source = (load_snapshot(args.snapshot, now) if args.snapshot
                                     else latest_snapshot(args.feed_runs_root, now))
                report, run = collect(originals, source, args.output_root, args.coordination_file, now)
                result = {'status': report['status'], 'receipt': str(run / 'patrol-receipt.json'), 'episodes': report['episodes']}
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except Exception as error:
        file = args.output_root / (now.strftime('blocked-%Y%m%dT%H%M%S%f') + '.json')
        write_json(file, {'status': 'BLOCKED', 'at': now.isoformat(), 'reason': str(error), 'publication_mutations': 0})
        print(json.dumps({'status': 'BLOCKED', 'receipt': str(file), 'reason': str(error)}))
        return 2


if __name__ == '__main__':
    sys.exit(main())
