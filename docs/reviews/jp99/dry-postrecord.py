"""Call the pinned read-only functions without the worker CLI's alert handler."""
import hashlib
import importlib.util
import json
import sys
from datetime import datetime, timezone
from pathlib import Path


def load_worker(root):
    for name, expected in (
        ('run-postrecord-transcript.py', '8314b3e2d7c97b06c470371536c513fd7677576970a4ac97341eb995f4bbeed3'),
        ('sync-published-registry.py', '3ebd205abad2ced6486136e5968074e4f3041cfb2c407466b8daf14d390a3cb2'),
    ):
        if hashlib.sha256((root / 'tools' / name).read_bytes()).hexdigest() != expected:
            raise ValueError('SOURCE_PIN_MISMATCH')
    spec = importlib.util.spec_from_file_location('jp99_worker', root / 'tools/run-postrecord-transcript.py')
    worker = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(worker)
    return worker


def registry_entry(root, episode):
    entry = json.loads((root / 'episode-registry.json').read_bytes())['episodes'].get(episode)
    if not isinstance(entry, dict):
        raise ValueError('EP76_NOT_IN_REGISTRY')
    return entry


def plan(root, episode, worker):
    if episode not in ('ep73', 'ep74', 'ep75', 'ep76') or worker.recording_window():
        raise ValueError('EPISODE_OR_TIME_WINDOW_STOP')
    rss = worker.rss_module(root)
    snapshot = rss.load_rss(None)
    if episode == 'ep76':
        items = [i for i in rss.rss_items(snapshot) if (i.findtext('title') or '').strip().startswith('EP.76｜')]
        if len(items) > 1:
            raise ValueError('DUPLICATE_EP76')
        if not items:
            return {'episode': episode, 'status': 'JP99_EP76_WAITING_RSS', 'notion_writes': 0}
        # An item exists: apply TARGET's registry/date checks before calling it "not yet due".
        entry = registry_entry(root, episode)
        if entry.get('episode') != 76 or not isinstance(entry.get('air_date'), str):
            raise ValueError('EP76_REGISTRY_DRIFT')
        now = datetime.now(timezone.utc)
        published_at, proof = rss.evidence_for(items[0], episode)  # guid/pubDate/enclosure/timezone
        rss.check_dates(published_at, proof, entry, episode, now)  # earlier than air_date or >1 day ahead stops
        if published_at > now:
            return {'episode': episode, 'status': 'JP99_EP76_WAITING_RSS', 'notion_writes': 0}
    # Same RSS snapshot for proof and plan, with no second fetch or alert path.
    rss.prove(root, snapshot, episode)
    settings = worker.verify_runtime(root.parent)
    result = worker.dry_run(root, episode, settings, snapshot)
    if result.get('notion_writes') != 0:
        raise ValueError('DRY_RUN_CONTRACT_CHANGED')
    return result


if __name__ == '__main__':
    try:
        root, episode = Path(sys.argv[1]).resolve(), sys.argv[2]
        print(json.dumps(plan(root, episode, load_worker(root)), ensure_ascii=False))
    except Exception as exc:
        # Never run worker.main(), notify_event(), or print provider responses.
        print(f'JP99_DRY_RUN_FAILED:{type(exc).__name__}', file=sys.stderr)
        sys.exit(2)
