"""Sent through the existing Bridge operator; reads files only, never runs a lane."""
import sys
sys.dont_write_bytecode = True
import base64, datetime, hashlib, json, re, urllib.request
from pathlib import Path

IDENTITY = {'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319',
            'project/project-id': 'jcv-dev-joyce-20260605'}
ROOT = Path('/home/chenkuichen/app/jcv-podcast/podcast')
EXTENSIONS = {'.json', '.jsonl', '.md', '.csv', '.txt', '.pdf'}
METHOD_FILES = {'editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md',
                'audience-and-tone.md', 'pre-write-transcript-review.md'}
MAX_FILE = 4 * 1024 * 1024
MAX_TOTAL = 24 * 1024 * 1024
MAX_CARD_FILE = 32 * 1024 * 1024
MAX_CARD_TOTAL = 96 * 1024 * 1024
CARD_SERIES = {'wed': ('每週對帳單', '本週族群榜'),
               'fri': ('每週台股大小事', '上週大小事開獎', '大小事後來呢', '下週族群風向')}
CARD_FONTS = ('SOURCE.json', 'NotoSerifTC-VariableFont_wght.ttf', 'NotoSerifTC-OFL.txt',
              'NotoSansTC-VariableFont_wght.ttf', 'NotoSansTC-OFL.txt', 'Gloock-Regular.ttf',
              'Gloock-OFL.txt', 'IBMPlexMono-Regular.ttf', 'IBMPlexMono-Bold.ttf', 'IBMPlexMono-OFL.txt')
CARD_ROOTS = ('deliverables.json', 'recording-binding.json', 'draft.md', 'broadcast-script.md',
              'weekly-scorecard-delivery.json', 'sector-board.json', 'published-calls.json',
              'frozen-calls.json', 'forecast-contracts.json', 'selection-finalization.json',
              'scoring-population.json', 'biaotai-scan.json', 'reveal-scan-contract.json',
              'reveal-daily.json', 'verdicts.computed.json', 'event-forward-register.json',
              'event-review-verdicts.json', 'research-mainline-shadow-settlement.json')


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
    files, gaps, card_gaps, visited = [], [], [], set()
    total = card_total = 0

    def add(relative, card=False, expected=None):
        nonlocal total, card_total
        omissions = card_gaps if card else gaps
        if not isinstance(relative, str) or '\\' in relative or any(ord(c) < 32 for c in relative) \
                or relative.startswith('/') or any(p in ('', '.', '..') for p in relative.split('/')):
            raise ValueError('SOURCE_PATH_ESCAPE')
        if relative in visited:
            row = next((r for r in files if r['path'] == relative), None)
            if row and expected and (row['sha256'] != expected.get('sha256') or
                                      ('bytes' in expected and row['bytes'] != expected['bytes'])):
                raise ValueError('SOURCE_REFERENCE_BINDING_MISMATCH: ' + relative)
            return
        visited.add(relative)
        path = root / relative
        if path.is_absolute() and (path == root or root not in path.parents):
            raise ValueError('SOURCE_PATH_ESCAPE')
        if any(p.is_symlink() for p in [path, *path.parents] if p != root and root in p.parents):
            omissions.append(relative + ':symlink'); return
        if not path.is_file():
            omissions.append(relative + ':missing'); return
        size = path.stat().st_size
        if size > (MAX_CARD_FILE if card else MAX_FILE) or \
                (card_total + size > MAX_CARD_TOTAL if card else total + size > MAX_TOTAL) or len(files) >= 800:
            omissions.append(relative + ':capacity'); return
        # Bounded read even if a producer grows the file between stat and read.
        with path.open('rb') as source:
            raw = source.read(size + 1)
        if len(raw) != size:
            raise ValueError('SOURCE_CHANGED_DURING_READ')
        digest = hashlib.sha256(raw).hexdigest()
        if expected and (digest != expected.get('sha256') or ('bytes' in expected and size != expected['bytes'])):
            raise ValueError('SOURCE_REFERENCE_BINDING_MISMATCH: ' + relative)
        with path.open('rb') as source:
            check = source.read(size + 1)
        if hashlib.sha256(check).hexdigest() != digest:
            raise ValueError('SOURCE_CHANGED_DURING_READ')
        if card: card_total += len(raw)
        else: total += len(raw)
        files.append({'path': relative, 'bytes': len(raw), 'sha256': digest,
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
    # Cards are a separate bounded read allowance, after research and transcripts.
    # Only the immediately previous same-type episode supplies prior materials.
    same_type = sorted([(key, value) for key, value in registry['episodes'].items()
                        if value.get('slot_type') == entry['slot_type'] and value.get('status') != 'cancelled'
                        and type(value.get('episode')) is int and value['episode'] < int(episode[2:])
                        and value['air_date'] < entry['air_date']], key=lambda pair: pair[1]['air_date'])
    if same_type and sum(v['air_date'] == same_type[-1][1]['air_date'] for _, v in same_type) != 1:
        raise ValueError('CARD_PREDECESSOR_AMBIGUOUS')
    card_episodes = [episode] + ([same_type[-1][0]] if same_type else [])
    def allowed_card(relative):
        parts = relative.split('/')
        if len(parts) == 3 and parts[:2] == ['vendor', 'fonts']:
            return parts[2] in CARD_FONTS
        if len(parts) < 2 or parts[0] not in card_episodes:
            return relative == 'holdings-disclosure-ledger.json'
        if Path(relative).suffix in {'.json', '.csv', '.md', '.txt'}:
            return not any(p.startswith('.') for p in parts)
        return len(parts) == 3 and parts[1] in CARD_SERIES[entry['slot_type']] \
            and parts[2].startswith(parts[0].upper() + '-') and Path(relative).suffix in {'.html', '.png', '.jpg', '.jpeg'} \
            and not re.search(r'(?:^|[-_])(?:240|thumb)(?:[-_.]|$)', parts[2])
    card_paths = set()
    for ep in card_episodes:
        for name in CARD_ROOTS:
            if entry['slot_type'] == 'fri' and name == 'sector-board.json': continue
            if entry['slot_type'] == 'wed' and name not in {'deliverables.json', 'recording-binding.json', 'draft.md',
                    'broadcast-script.md', 'weekly-scorecard-delivery.json', 'sector-board.json'}: continue
            if name in {'draft.md', 'broadcast-script.md'} and not (root/ep/name).is_file(): continue
            card_paths.add(f'{ep}/{name}')
        for pattern in ('weekly-scorecard-*-data.json', 'weekly-scorecard-*-data.csv'):
            card_paths.update(str(p.relative_to(root)) for p in (root/ep).glob(pattern))
        for directory in CARD_SERIES[entry['slot_type']]:
            card_paths.update(str(p.relative_to(root)) for p in (root/ep/directory).glob('*') if p.is_file())
    card_paths.update('vendor/fonts/' + name for name in CARD_FONTS)
    card_paths.add('holdings-disclosure-ledger.json')
    for relative in sorted(card_paths):
        if allowed_card(relative): add(relative, card=True)
    followed = set()
    while True:
        rows = [r for r in files if r['path'] not in followed and r['path'].endswith('.json')
                and r['path'].split('/')[0] in card_episodes]
        if not rows: break
        for row in rows:
            followed.add(row['path'])
            def follow_card(value):
                if isinstance(value, dict):
                    relative = value.get('path')
                    if isinstance(relative, str) and isinstance(value.get('sha256'), str) and allowed_card(relative):
                        add(relative, card=True, expected=value)
                    for child in value.values(): follow_card(child)
                elif isinstance(value, list):
                    for child in value: follow_card(child)
            follow_card(json.loads(base64.b64decode(row['base64'])))
    # Font catalog is the authority for binary hashes; planner verifies OFL too.
    catalog = next((r for r in files if r['path'] == 'vendor/fonts/SOURCE.json'), None)
    if catalog:
        pins = json.loads(base64.b64decode(catalog['base64'])).get('files', [])
        for pin in pins:
            if pin.get('file') in CARD_FONTS:
                add('vendor/fonts/' + pin['file'], card=True, expected=pin)
    # Reject a collection whose registry changed while reading; no mixed episode snapshot.
    registry_row = files[0]
    if hashlib.sha256((root / 'episode-registry.json').read_bytes()).hexdigest() != registry_row['sha256']:
        raise ValueError('REGISTRY_CHANGED_DURING_COLLECTION')
    return {'schema': 'drive-formal-snapshot/v1', 'at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'identity': identity, 'active_episode': registry['active_episode'], 'episode': episode,
            'registry_entry': entry, 'files': files, 'gaps': gaps, 'card_gaps': card_gaps, 'writes': 0, 'models': 0}
