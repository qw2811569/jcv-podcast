"""Sent through the existing Bridge operator; reads files only, never runs a lane."""
import sys
sys.dont_write_bytecode = True
import base64, datetime, hashlib, json, urllib.request
from pathlib import Path

IDENTITY = {'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319',
            'project/project-id': 'jcv-dev-joyce-20260605'}
ROOT = Path('/home/chenkuichen/app/jcv-podcast/podcast')
EXTENSIONS = {'.json', '.jsonl', '.md', '.csv', '.txt', '.pdf'}
METHOD_FILES = {'editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md',
                'audience-and-tone.md', 'pre-write-transcript-review.md'}
MAX_FILE = 4 * 1024 * 1024
MAX_TOTAL = 24 * 1024 * 1024


def collect(request):
    identity = {}
    for key in IDENTITY:
        req = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/' + key,
                                     headers={'Metadata-Flavor': 'Google'})
        with urllib.request.urlopen(req, timeout=6) as response:
            identity[key] = response.read().decode()
    if identity != IDENTITY:
        raise ValueError('FORMAL_IDENTITY_MISMATCH')
    root = ROOT.resolve(strict=True)
    files, gaps, visited = [], [], set()
    total = 0

    def add(relative):
        nonlocal total
        if relative in visited:
            return
        visited.add(relative)
        path = root / relative
        if path.is_absolute() and (path == root or root not in path.parents):
            raise ValueError('SOURCE_PATH_ESCAPE')
        if any(p.is_symlink() for p in [path, *path.parents] if p != root and root in p.parents):
            gaps.append(relative + ':symlink'); return
        if not path.is_file():
            gaps.append(relative + ':missing'); return
        size = path.stat().st_size
        if size > MAX_FILE or total + size > MAX_TOTAL or len(files) >= 800:
            gaps.append(relative + ':capacity'); return
        raw = path.read_bytes()
        if len(raw) != size:
            raise ValueError('SOURCE_CHANGED_DURING_READ')
        total += len(raw)
        files.append({'path': relative, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                      'base64': base64.b64encode(raw).decode()})

    def collected_raw(relative):
        row = next((row for row in files if row['path'] == relative), None)
        if row is None:
            raise ValueError('TRANSCRIPT_ORIGINAL_NOT_COLLECTED: ' + relative)
        return base64.b64decode(row['base64'])

    add('episode-registry.json')
    registry = json.loads(base64.b64decode(files[0]['base64']))
    if request.get('episode', 'auto') == 'auto':
        matches = [key for key, value in registry['episodes'].items()
                   if value.get('air_date') == request['air_date'] and value.get('status') != 'cancelled']
        if not matches:
            raise ValueError('REGISTRY_TARGET_MISSING: ' + request['air_date'] +
                             ' ' + request['slot'] + '; waiting for upstream episode initialization')
        if len(matches) != 1:
            raise ValueError('REGISTRY_DATE_AMBIGUOUS')
        episode = matches[0]
    else:
        episode = request['episode']
    if not __import__('re').fullmatch(r'ep[1-9][0-9]*', episode):
        raise ValueError('INVALID_EPISODE')
    entry = registry['episodes'][episode]
    if request.get('require_active', True) and registry['active_episode'] != episode:
        raise ValueError('ACTIVE_EPISODE_MISMATCH')
    if entry['air_date'] != request['air_date'] or entry['slot_type'] != request['slot']:
        raise ValueError('REGISTRY_DATE_OR_SLOT_MISMATCH')
    # Episode inputs only; omit audio, rendered products, scripts and old candidate drafts.
    required = ['cowork/brief.research.json', 'weekly-scorecard-delivery.json']
    if entry['slot_type'] == 'wed': required.append('sector-board.json')
    for relative in required:
        add(f'{episode}/{relative}')
    for pattern in ['editorial-intake*.json', 'recording-market-pack.json', 'market-pack.json',
                    'weekly-scorecard-*-data.json', 'weekly-scorecard-*-data.csv',
                    'weekly-scorecard-*-weekly-scan.json', 'weekly-scorecard-*-cumulative-scan.json',
                    'reveal-*.json', 'verdicts.computed.json', 'event-*.json', 'calls*.json',
                    'predictions*.json', 'cowork/shared-research.json', 'cowork/brief.writing.json',
                    'cowork/staged/research-pack.md', 'research.md', 'editorial-thesis.md',
                    'editorial-intake-sources/**/*', 'biaotai-preview/*']:
        for path in sorted((root / episode).glob(pattern)):
            if path.suffix in EXTENSIONS and path.is_file():
                add(str(path.relative_to(root)))
    for relative in ['holdings-disclosure-ledger.json', 'predictions.json', 'event-horizon.json',
                     'review/error-ledger.jsonl', 'data/industry-map-curriculum.json', 'industry-map-roadmap.md']:
        add(relative)
    # Brief is the producer's source map. Follow only named, bounded P3 files; no external checkout.
    for row in list(files):
        if row['path'].endswith(('brief.research.json', 'brief.writing.json')):
            brief = json.loads(base64.b64decode(row['base64']))
            def follow(value):
                if isinstance(value, dict):
                    relative = value.get('path')
                    if entry['slot_type'] == 'fri' and relative == f'{episode}/sector-board.json': relative = None
                    if isinstance(relative, str) and not Path(relative).is_absolute() and '..' not in Path(relative).parts:
                        if Path(relative).suffix in EXTENSIONS and relative not in METHOD_FILES and not relative.startswith(('tools/', 'vendor/', '.')):
                            add(relative)
                    for item in value.values(): follow(item)
                elif isinstance(value, list):
                    for item in value: follow(item)
            follow(brief)
    if entry['slot_type'] == 'fri':
        prior = sorted([(k, v) for k, v in registry['episodes'].items()
                        if v.get('slot_type') == 'fri' and v['air_date'] < entry['air_date']
                        and v.get('status') != 'cancelled'], key=lambda item: item[1]['air_date'], reverse=True)
        if prior:
            for name in ['event-forward-register.json', 'published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']:
                add(prior[0][0] + '/' + name)
    # Only the selected actual transcript may stand for a previous episode.
    previous = entry.get('previous_published_episode')
    for _ in range(2):
        if not previous or previous not in registry['episodes']: break
        if registry['episodes'][previous].get('status') != 'published':
            raise ValueError('PRIOR_TRANSCRIPT_EPISODE_NOT_PUBLISHED')
        pointer_rel = f'{previous}/transcript-authority.json'
        add(pointer_rel)
        if any(row['path'] == pointer_rel for row in files):
            pointer = json.loads(collected_raw(pointer_rel))
            generation = pointer.get('generation')
            if pointer.get('episode') != previous or not isinstance(generation, int) or generation < 1:
                raise ValueError('TRANSCRIPT_POINTER_INVALID')
            selection_rel = f'{previous}/transcript-selection.g{generation}.json'
            if pointer.get('selection', {}).get('path') != selection_rel:
                raise ValueError('TRANSCRIPT_SELECTION_PATH_INVALID')
            add(selection_rel)
            selection_raw = collected_raw(selection_rel)
            if hashlib.sha256(selection_raw).hexdigest() != pointer['selection'].get('sha256'):
                raise ValueError('TRANSCRIPT_SELECTION_DRIFT')
            selection = json.loads(selection_raw)
            selected = selection.get('selected', {})
            selected_rel = selected.get('path')
            if selection.get('episode') != previous or selection.get('review_status') not in {'human_reviewed', 'asr_draft', 'unknown'} \
                    or not isinstance(selected_rel, str) or not selected_rel.startswith(previous + '/') \
                    or '..' in Path(selected_rel).parts:
                raise ValueError('TRANSCRIPT_SELECTED_INVALID')
            add(selected_rel)
            selected_raw = collected_raw(selected_rel)
            if hashlib.sha256(selected_raw).hexdigest() != selected.get('sha256') or len(selected_raw) != selected.get('bytes'):
                raise ValueError('TRANSCRIPT_SELECTED_DRIFT')
        previous = registry['episodes'][previous].get('previous_published_episode')
    # Reject a collection whose registry changed while reading; no mixed episode snapshot.
    registry_row = files[0]
    if hashlib.sha256((root / 'episode-registry.json').read_bytes()).hexdigest() != registry_row['sha256']:
        raise ValueError('REGISTRY_CHANGED_DURING_COLLECTION')
    return {'schema': 'drive-formal-snapshot/v1', 'at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'identity': identity, 'active_episode': registry['active_episode'], 'episode': episode,
            'registry_entry': entry, 'files': files, 'gaps': gaps, 'writes': 0, 'models': 0}
