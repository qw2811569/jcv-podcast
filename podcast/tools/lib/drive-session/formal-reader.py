"""Sent through the existing Bridge operator; reads files only, never runs a lane."""
import sys
sys.dont_write_bytecode = True
import base64, datetime, hashlib, json, posixpath, re, socket
from pathlib import Path

IDENTITY = {'host': 'Mac-mini'}
ROOT = Path('/Volumes/JCV-Projects/runtime/jcv-podcast/podcast')
EXTENSIONS = {'.json', '.jsonl', '.md', '.csv', '.txt', '.pdf'}
METHOD_FILES = {'editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md',
                'audience-and-tone.md', 'pre-write-transcript-review.md'}
MAX_FILE = 32 * 1024 * 1024
MAX_TOTAL = 128 * 1024 * 1024
CHUNK_BYTES = 2 * 1024 * 1024
BATCH_BYTES = 12 * 1024 * 1024
MAX_FILES = 800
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
              'event-review-verdicts.json', 'research-mainline-shadow-settlement.json',
              'friday-release-route.json', 'biaotai-raw-scan.json', 'biaotai-raw-scan.complete.json')


def compatible_friday_registry_publish(raw, episode, expected):
    """Standalone reader counterpart of compatibleFridayPublishOnlyRegistrySha.

    Both implementations run the shared friday-brief-registry-publish contract.
    Reconstruct only the preceding Wednesday status, never a card projection.
    """
    try:
        if not re.fullmatch(r'ep[1-9][0-9]*', episode) or int(episode[2:]) < 60:
            return False
        registry = json.loads(raw)
        own = registry['episodes'][episode]
        previous = registry['episodes'][f'ep{int(episode[2:]) - 1}']
        if registry['active_episode'] != episode or own['slot_type'] != 'fri' \
                or previous['slot_type'] != 'wed' or previous['status'] != 'published':
            return False
        dates = [own['air_date'], previous['air_date']]
        if any(not isinstance(day, str) or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', day) for day in dates):
            return False
        friday, wednesday = map(datetime.date.fromisoformat, dates)
        if friday.weekday() != 4 or wednesday.weekday() != 2 or (friday - wednesday).days != 2:
            return False
        canonical = lambda value: (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
        # Even whitespace/duplicate-key changes must fail, not be normalized away.
        if canonical(registry) != raw:
            return False
        previous['status'] = 'in_production'
        reconstructed = canonical(registry)
        return hashlib.sha256(reconstructed).hexdigest() == expected.get('sha256') \
            and ('bytes' not in expected or len(reconstructed) == expected['bytes'])
    except (KeyError, TypeError, ValueError, UnicodeError):
        return False


def collect(request):
    identity = {'host': socket.gethostname().split('.')[0]}
    if identity != IDENTITY:
        raise ValueError('FORMAL_IDENTITY_MISMATCH')
    root = ROOT.resolve(strict=True)
    files, gaps, card_gaps, visited = [], [], [], set()
    total = card_total = 0

    card_only = set()

    def add_raw(relative, card=False, expected=None, required=False):
        nonlocal total, card_total
        omissions = card_gaps if card else gaps
        if not isinstance(relative, str) or '\\' in relative or any(ord(c) < 32 for c in relative) \
                or relative.startswith('/') or any(p in ('', '.', '..') for p in relative.split('/')):
            raise ValueError('SOURCE_PATH_ESCAPE')
        if relative in visited:
            row = next((r for r in files if r['path'] == relative), None)
            if required and row is None:
                raise ValueError('SOURCE_REQUIRED_NOT_COLLECTED: ' + relative)
            if row and expected and (row['sha256'] != expected.get('sha256') or
                                      ('bytes' in expected and row['bytes'] != expected['bytes'])):
                raise ValueError('SOURCE_REFERENCE_BINDING_MISMATCH: ' + relative)
            return
        visited.add(relative)
        path = root / relative
        if path.is_absolute() and (path == root or root not in path.parents):
            raise ValueError('SOURCE_PATH_ESCAPE')
        if any(p.is_symlink() for p in [path, *path.parents] if p != root and root in p.parents):
            if required: raise ValueError('SOURCE_REQUIRED_SYMLINK: ' + relative)
            omissions.append(relative + ':symlink'); return
        if not path.is_file():
            if required: raise ValueError('SOURCE_REQUIRED_MISSING: ' + relative)
            omissions.append(relative + ':missing'); return
        size = path.stat().st_size
        if size > (MAX_CARD_FILE if card else MAX_FILE) or \
                (card_total + size > MAX_CARD_TOTAL if card else total + size > MAX_TOTAL) or len(files) >= MAX_FILES:
            if required: raise ValueError('SOURCE_CAPACITY_EXCEEDED: ' + relative)
            omissions.append(relative + ':capacity'); return
        # Bounded read even if a producer grows the file between stat and read.
        with path.open('rb') as source:
            raw = source.read(size + 1)
        if len(raw) != size:
            raise ValueError('SOURCE_CHANGED_DURING_READ: ' + relative)
        digest = hashlib.sha256(raw).hexdigest()
        if expected and (digest != expected.get('sha256') or ('bytes' in expected and size != expected['bytes'])):
            raise ValueError('SOURCE_REFERENCE_BINDING_MISMATCH: ' + relative)
        with path.open('rb') as source:
            check = source.read(size + 1)
        if hashlib.sha256(check).hexdigest() != digest:
            raise ValueError('SOURCE_CHANGED_DURING_READ: ' + relative)
        if card: card_total += len(raw)
        else: total += len(raw)
        if card: card_only.add(relative)
        files.append({'path': relative, 'bytes': len(raw), 'sha256': digest,
                      'base64': base64.b64encode(raw).decode(),
                      'readback': {'host': identity['host'],
                                   'path': '/Volumes/JCV-Projects/runtime/jcv-podcast/podcast/' + relative,
                                   'sha256': digest, 'validation': 'formal-readonly-original-bytes; no external verification'}})

    def add(relative, card=False, expected=None, required=False):
        if not card:
            return add_raw(relative, expected=expected, required=required)
        try:
            return add_raw(relative, card=True, expected=expected)
        except Exception as error:
            reason = ('escape' if 'SOURCE_PATH_ESCAPE' in str(error) else
                      'sha_mismatch' if 'SOURCE_REFERENCE_BINDING_MISMATCH' in str(error) else 'read_error')
            card_gaps.append(str(relative) + ':' + reason)
            # A later reference can invalidate a card-only raw read, never a research original.
            if relative in card_only:
                files[:] = [row for row in files if row['path'] != relative]
                card_only.discard(relative)

    def collected_raw(relative):
        row = next((row for row in files if row['path'] == relative), None)
        if row is None:
            raise ValueError('TRANSCRIPT_ORIGINAL_NOT_COLLECTED: ' + relative)
        return base64.b64decode(row['base64'])

    add('episode-registry.json', required=True)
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
    if episode not in registry['episodes']:
        raise ValueError('REGISTRY_TARGET_MISSING: ' + request['air_date'] +
                         ' ' + request['slot'] + '; waiting for upstream episode initialization')
    entry = registry['episodes'][episode]
    if request.get('require_active', True) and registry['active_episode'] != episode:
        raise ValueError('ACTIVE_EPISODE_MISMATCH')
    if entry['air_date'] != request['air_date'] or entry['slot_type'] != request['slot']:
        raise ValueError('REGISTRY_DATE_OR_SLOT_MISMATCH')
    # Reserve the research budget for bound core originals and selected transcripts first.
    # Supplement globs and context references may only use the remaining capacity.
    research_brief = f'{episode}/cowork/brief.research.json'
    add(research_brief, required=(root / research_brief).exists() or (root / research_brief).is_symlink())
    brief = json.loads(collected_raw(research_brief)) if any(row['path'] == research_brief for row in files) else {}
    for ref in brief.get('required_inputs', []):
        relative = ref.get('path')
        if isinstance(relative, str) and Path(relative).suffix.lower() in {'.ppt', '.pptx'}:
            gaps.append(f'{relative}:unsupported_format')
            continue
        if isinstance(relative, str) and relative not in METHOD_FILES and not relative.startswith(('tools/', 'vendor/', '.')) \
                and not (entry['slot_type'] == 'fri' and relative == f'{episode}/sector-board.json'):
            if relative == 'episode-registry.json' and entry['slot_type'] == 'fri' \
                    and compatible_friday_registry_publish(collected_raw(relative), episode, ref):
                # Keep the actual collected registry bytes/SHA for transport and
                # final drift checks; the brief and its original pin stay intact.
                continue
            add(relative, expected=ref, required=(root / relative).exists() or (root / relative).is_symlink())
    # Only the selected actual transcript may stand for a previous episode.
    previous = entry.get('previous_published_episode')
    for _ in range(2):
        if not previous or previous not in registry['episodes']: break
        if registry['episodes'][previous].get('status') != 'published':
            raise ValueError('PRIOR_TRANSCRIPT_EPISODE_NOT_PUBLISHED')
        pointer_rel = f'{previous}/transcript-authority.json'
        add(pointer_rel, required=(root / pointer_rel).exists())
        if any(row['path'] == pointer_rel for row in files):
            pointer = json.loads(collected_raw(pointer_rel))
            generation = pointer.get('generation')
            if pointer.get('episode') != previous or not isinstance(generation, int) or generation < 1:
                raise ValueError('TRANSCRIPT_POINTER_INVALID')
            selection_rel = f'{previous}/transcript-selection.g{generation}.json'
            selection_ref = pointer.get('selection')
            if not isinstance(selection_ref, dict) or selection_ref.get('path') != selection_rel:
                raise ValueError('TRANSCRIPT_SELECTION_PATH_INVALID')
            add(selection_rel, required=True)
            selection_raw = collected_raw(selection_rel)
            if hashlib.sha256(selection_raw).hexdigest() != selection_ref.get('sha256'):
                raise ValueError('TRANSCRIPT_SELECTION_DRIFT')
            selection = json.loads(selection_raw)
            selected = selection.get('selected')
            if not isinstance(selected, dict):
                raise ValueError('TRANSCRIPT_SELECTED_INVALID')
            selected_rel = selected.get('path')
            if selection.get('episode') != previous or selection.get('review_status') not in {'human_reviewed', 'asr_draft', 'unknown'} \
                    or not isinstance(selected_rel, str) or not selected_rel.startswith(previous + '/') \
                    or '..' in Path(selected_rel).parts:
                raise ValueError('TRANSCRIPT_SELECTED_INVALID')
            add(selected_rel, required=True)
            selected_raw = collected_raw(selected_rel)
            if hashlib.sha256(selected_raw).hexdigest() != selected.get('sha256') or len(selected_raw) != selected.get('bytes'):
                raise ValueError('TRANSCRIPT_SELECTED_DRIFT')
            # Carry the selected transcript's producer evidence, without audio or ASR execution.
            prov = selection.get('provenance')
            receipt = prov.get('transcript_receipt') if isinstance(prov, dict) else None
            if receipt is not None:
                receipt_rel = f'{previous}/transcript-receipt.json'
                if not isinstance(receipt, dict) or receipt.get('path') != receipt_rel:
                    raise ValueError('TRANSCRIPT_RECEIPT_PATH_INVALID')
                add(receipt_rel, expected=receipt, required=True)
                evidence = json.loads(collected_raw(receipt_rel))
                for ref in evidence.get('episode_inputs', []):
                    relative = ref.get('path')
                    if not isinstance(relative, str) or not relative.startswith(previous + '/') \
                            or Path(relative).suffix.lower() != '.json':
                        raise ValueError('TRANSCRIPT_RECEIPT_REFERENCE_INVALID')
                    add(relative, expected=ref, required=True)
        previous = registry['episodes'][previous].get('previous_published_episode')
    # Fixed-unit materials are independent of brief and card-template completeness.
    for name in ('每週台股大小事/calendar-feed.json', '每週台股大小事/calendar.json', 'calendar.json'):
        add(episode + '/' + name)
    same = sorted([(k, v) for k, v in registry['episodes'].items()
                   if v.get('slot_type') == entry['slot_type'] and v.get('status') == 'published'
                   and v['air_date'] < entry['air_date']], key=lambda pair: pair[1]['air_date'])
    if same and sum(v['air_date'] == same[-1][1]['air_date'] for _, v in same) != 1:
        gaps.append('PREVIOUS_SAME_TYPE_AMBIGUOUS: ' + entry['slot_type'])
        same = []
    if same:
        for name in ('event-forward-register.json', '每週台股大小事/card-data.json'):
            add(same[-1][0] + '/' + name)
    # Episode supplements are non-core; overflow remains an explicit omission.
    for relative in ['weekly-scorecard-delivery.json'] + (['sector-board.json'] if entry['slot_type'] == 'wed' else []):
        add(f'{episode}/{relative}')
    for pattern in ['audience-brief.json', 'editorial-intake*.json', 'recording-market-pack.json', 'market-pack.json',
                    'weekly-scorecard-*-data.json', 'weekly-scorecard-*-data.csv',
                    'weekly-scorecard-*-weekly-scan.json', 'weekly-scorecard-*-cumulative-scan.json',
                    'reveal-*.json', 'verdicts.computed.json', 'event-*.json', 'calls*.json',
                    'predictions*.json', 'holdings-source.md', 'calendar*.json', 'calendar*.md', 'weekly-taiwan-watch*.json', 'cowork/shared-research.json', 'cowork/brief.writing.json',
                    'cowork/staged/research-pack.md', 'research.md', 'editorial-thesis.md',
                    'editorial-intake-sources/**/*', 'biaotai-preview/*']:
        for path in sorted((root / episode).glob(pattern)):
            rel = path.relative_to(root)
            if any(part.startswith('.') for part in rel.parts):
                continue
            if path.suffix.lower() in EXTENSIONS and path.is_file():
                add(str(rel))
    for relative in ['holdings-disclosure-ledger.json', 'predictions.json', 'event-horizon.json',
                     'review/error-ledger.jsonl', 'data/industry-map-series-state.json', 'data/industry-map-curriculum.json', 'industry-map-roadmap.md']:
        add(relative)
    # Brief is the producer's source map. Follow only named, bounded P3 files; no external checkout.
    for row in list(files):
        if row['path'].endswith(('brief.research.json', 'brief.writing.json')):
            if row['path'].endswith('brief.writing.json'):
                try:
                    brief = json.loads(base64.b64decode(row['base64']))
                except Exception:
                    gaps.append(row['path'] + ':invalid')
                    continue
            else:
                brief = json.loads(base64.b64decode(row['base64']))
            def follow(value):
                if isinstance(value, dict):
                    relative = value.get('path')
                    if entry['slot_type'] == 'fri' and relative == f'{episode}/sector-board.json': relative = None
                    if isinstance(relative, str):
                        if ('\\' in relative or any(ord(c) < 32 for c in relative)
                                or Path(relative).is_absolute()
                                or any(p in ('', '..', '.') for p in relative.split('/'))):
                            gaps.append(f'{row["path"]}:invalid_follow_path')
                        elif relative in METHOD_FILES or relative.startswith(('tools/', 'vendor/')) or any(p.startswith('.') for p in relative.split('/')):
                            if any(p.startswith('.') for p in relative.split('/')) and not relative.startswith('.'):
                                gaps.append(f'{row["path"]}:invalid_follow_path')
                        else:
                            suffix = Path(relative).suffix.lower()
                            if suffix in {'.ppt', '.pptx'}:
                                gaps.append(f'{relative}:unsupported_format')
                            elif suffix in EXTENSIONS:
                                raw_route_input = relative.startswith(episode + '/') and (relative.endswith('/friday-release-route.json') or relative.endswith(('/biaotai-raw-scan.json', '/biaotai-raw-scan.complete.json')) or '/research-mainline-trading-calendar-' in relative)
                                add(relative, expected=value if raw_route_input and isinstance(value.get('sha256'), str) else None)
                    for item in value.values(): follow(item)
                elif isinstance(value, list):
                    for item in value: follow(item)
            follow(brief)
    if entry['slot_type'] == 'fri':
        prior = sorted([(k, v) for k, v in registry['episodes'].items()
                        if v.get('slot_type') == 'fri' and v['air_date'] < entry['air_date']
                        and v.get('status') != 'cancelled'], key=lambda item: item[1]['air_date'], reverse=True)
        if prior and sum(v['air_date'] == prior[0][1]['air_date'] for _, v in prior) > 1:
            raise ValueError('PREVIOUS_FRIDAY_AMBIGUOUS')
        elif prior:
            prev = prior[0][0]
            add(prev + '/published-calls.json')
            found = next((r for r in files if r['path'] == prev + '/published-calls.json'), None)
            published = json.loads(base64.b64decode(found['base64'])) if found else {}
            names = ['event-forward-register.json']
            if published.get('source') != 'owner-ruled-card' or published.get('verdict_source') != 'recorded':
                names += ['frozen-calls.json', 'forecast-contracts.json']
            for name in names: add(prev + '/' + name)
            add(prev + '/每週台股大小事/card-data.json')
    # Card inputs have an exact path plan; no directory enumeration or recursive suffix allowance.
    # Errors in this optional material lane must never discard the research snapshot.
    card_plan = set()
    def card_json(relative):
        row = next((r for r in files if r['path'] == relative), None)
        if not row: return None
        try:
            return json.loads(base64.b64decode(row['base64']))
        except Exception:
            card_gaps.append(relative + ':invalid')
            return None

    def canonical_card(relative):
        if not isinstance(relative, str): return None
        normalized = posixpath.normpath(relative)
        if normalized != relative or relative.startswith('/') or '\\' in relative \
                or any(ord(c) < 32 for c in relative) or any(p in ('', '.', '..') for p in relative.split('/')):
            card_gaps.append(relative + ':escape')
            return None
        return normalized

    def collect_cards():
        same_type = sorted([(key, value) for key, value in registry['episodes'].items()
                            if value.get('slot_type') == entry['slot_type'] and value.get('status') != 'cancelled'
                            and type(value.get('episode')) is int and value['episode'] < int(episode[2:])
                            and value['air_date'] < entry['air_date']], key=lambda pair: pair[1]['air_date'])
        ambiguous = same_type and sum(v['air_date'] == same_type[-1][1]['air_date'] for _, v in same_type) != 1
        if ambiguous: card_gaps.append('CARD_PREDECESSOR:ambiguous')
        card_episodes = [episode] + ([same_type[-1][0]] if same_type and not ambiguous else [])
        series = CARD_SERIES[entry['slot_type']]

        owner_refs = {}

        def named_path(relative):
            relative = canonical_card(relative)
            if relative is None: return None
            parts = relative.split('/')
            if relative == 'holdings-disclosure-ledger.json': return relative
            if parts[0] not in card_episodes or any(p.startswith('.') for p in parts): return None
            if len(parts) == 2 and Path(relative).suffix.lower() in {'.json', '.csv', '.md', '.txt'}:
                return relative
            if relative in owner_refs: return relative
            if len(parts) != 3 or parts[1] not in series or any(p.startswith('.') for p in parts): return None
            suffix = Path(relative).suffix.lower()
            if suffix in {'.json', '.csv'}: return relative
            if suffix in {'.html', '.png', '.jpg', '.jpeg'} and parts[2].upper().startswith(parts[0].upper() + '-') \
                    and not re.search(r'(?:^|[-_])(?:240|thumb)(?:[-_.]|$)', parts[2], re.IGNORECASE):
                return relative
            return None

        def plan(relative, expected=None):
            relative = named_path(relative)
            if relative is None: return
            card_plan.add(relative)
            add(relative, card=True, expected=expected)

        def values(value):
            if isinstance(value, str): yield value
            elif isinstance(value, dict):
                for child in value.values(): yield from values(child)
            elif isinstance(value, list):
                for child in value: yield from values(child)

        for ep in card_episodes:
            plan(f'{ep}/published-calls.json') if entry['slot_type'] == 'fri' else None
            published = card_json(f'{ep}/published-calls.json') or {}
            owner = published.get('source') == 'owner-ruled-card'
            if owner:
                refs = published.get('source_refs')
                if published.get('episode') != ep.upper() or published.get('owner_ruling_id') != 'R075' \
                        or published.get('verdict_source') not in {'recorded', 'contract'} or not isinstance(refs, list) or not refs:
                    raise ValueError('OWNER_SNAPSHOT_INVALID')
                seen = set()
                for ref in refs:
                    relative = canonical_card(ref.get('path'))
                    if relative is None or relative in seen or not relative.startswith(ep + '/owner-ruled-card/') \
                            or len(relative.split('/')) != 3 or not re.fullmatch(r'[a-f0-9]{64}', ref.get('sha256', '')) \
                            or Path(relative).suffix.lower() not in {'.json', '.md', '.html', '.png'}:
                        raise ValueError('OWNER_REFERENCE_INVALID')
                    seen.add(relative); owner_refs[relative] = ref
                if published.get('card_source') not in seen or owner_refs[published['card_source']]['sha256'] != published.get('card_sha256'):
                    raise ValueError('OWNER_CARD_PIN_INVALID')
                for relative in seen: plan(relative, expected=owner_refs[relative])
                if published['verdict_source'] == 'contract':
                    for name in ('frozen-calls.json', 'forecast-contracts.json'):
                        relative = f'{ep}/owner-ruled-card/{name}'
                        if relative not in seen: raise ValueError('OWNER_CONTRACT_PIN_MISSING')
                        plan(f'{ep}/{name}', expected=owner_refs[relative])
            route_exists = (root/ep/'friday-release-route.json').exists()
            if route_exists: plan(f'{ep}/friday-release-route.json')
            delegated = (card_json(f'{ep}/friday-release-route.json') or {}).get('route') == 'app-owner-ruled'
            for name in CARD_ROOTS:
                if name == 'friday-release-route.json' and not route_exists: continue
                if name in {'biaotai-raw-scan.json', 'biaotai-raw-scan.complete.json'} and not delegated: continue
                if delegated and not owner and name in {'frozen-calls.json', 'forecast-contracts.json'}: continue
                if owner and name in {'selection-finalization.json', 'research-mainline-shadow-settlement.json', 'biaotai-scan.json'}: continue
                if owner and published['verdict_source'] == 'recorded' and name in {'frozen-calls.json', 'forecast-contracts.json'}: continue
                if delegated and name in {'selection-finalization.json', 'research-mainline-shadow-settlement.json', 'biaotai-scan.json'}: continue
                if entry['slot_type'] == 'fri' and name == 'sector-board.json': continue
                if entry['slot_type'] == 'wed' and name not in {'deliverables.json', 'recording-binding.json', 'draft.md',
                        'broadcast-script.md', 'weekly-scorecard-delivery.json', 'sector-board.json'}: continue
                if name in {'draft.md', 'broadcast-script.md'} and not (root/ep/name).is_file(): continue
                plan(f'{ep}/{name}')
            weekly = card_json(f'{ep}/weekly-scorecard-delivery.json')
            weekly_window = weekly.get('window') if isinstance(weekly, dict) else None
            end = weekly_window.get('end') if isinstance(weekly_window, dict) else None
            if isinstance(end, str) and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', end):
                for suffix in ('json', 'csv'): plan(f'{ep}/weekly-scorecard-{end}-data.{suffix}')
            for directory in series:
                if entry['slot_type'] == 'fri': plan(f'{ep}/{directory}/card-data.json')
            declared = card_json(f'{ep}/deliverables.json')
            artifacts = declared.get('artifacts', {}) if isinstance(declared, dict) else {}
            for relative in values(artifacts):
                if '{window_end}' in relative and isinstance(end, str): relative = relative.replace('{window_end}', end)
                if relative.lower().endswith(('.html', '.png', '.jpg', '.jpeg')):
                    plan(ep + '/' + relative)
        plan('holdings-disclosure-ledger.json')
        followed = set()
        while True:
            rows = [r for r in files if r['path'] in card_plan - followed and r['path'].lower().endswith('.json')]
            if not rows: break
            for row in rows:
                followed.add(row['path'])
                def follow(value):
                    if isinstance(value, dict):
                        if isinstance(value.get('path'), str) and isinstance(value.get('sha256'), str):
                            plan(value['path'], expected=value)
                        for child in value.values(): follow(child)
                    elif isinstance(value, list):
                        for child in value: follow(child)
                try: follow(card_json(row['path']))
                except Exception: card_gaps.append(row['path'] + ':invalid')
        # Font bytes are accepted only against the producer's SOURCE.json pins.
        catalog_path = 'vendor/fonts/SOURCE.json'
        card_plan.add(catalog_path); add(catalog_path, card=True)
        catalog = card_json(catalog_path)
        if not isinstance(catalog, dict) or not isinstance(catalog.get('files'), list):
            card_gaps.append(catalog_path + ':missing_or_invalid_pin_catalog')
            return
        for name in CARD_FONTS:
            if name == 'SOURCE.json': continue
            relative = 'vendor/fonts/' + name
            pins = [p for p in catalog['files'] if isinstance(p, dict) and p.get('file') == name]
            if len(pins) != 1 or not isinstance(pins[0].get('sha256'), str) \
                    or not re.fullmatch(r'[a-f0-9]{64}', pins[0]['sha256']):
                card_gaps.append(relative + ':missing_or_invalid_pin')
                continue
            card_plan.add(relative); add(relative, card=True, expected=pins[0])

    try: collect_cards()
    except Exception as error:
        card_gaps.append('CARD_PLAN_ERROR:' + type(error).__name__)
    # Reject a collection whose registry changed while reading; no mixed episode snapshot.
    registry_row = files[0]
    if hashlib.sha256((root / 'episode-registry.json').read_bytes()).hexdigest() != registry_row['sha256']:
        raise ValueError('REGISTRY_CHANGED_DURING_COLLECTION')
    return {'schema': 'drive-formal-snapshot/v1', 'at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'identity': identity, 'active_episode': registry['active_episode'], 'episode': episode,
            'registry_entry': entry, 'files': files, 'gaps': gaps, 'card_gaps': card_gaps, 'card_plan_paths': sorted(card_plan), 'writes': 0, 'models': 0}


def transport_plan(snapshot):
    """Keep the established collector and optional bindings, but never send a huge frame."""
    return {**snapshot, 'files': [{k: v for k, v in row.items() if k != 'base64'}
                                 for row in snapshot['files']],
            'transport': {'chunk_bytes': CHUNK_BYTES, 'batch_bytes': BATCH_BYTES,
                          'max_file_bytes': max(MAX_FILE, MAX_CARD_FILE),
                          'max_total_bytes': MAX_TOTAL + MAX_CARD_TOTAL, 'max_files': MAX_FILES}}


def read_source_batch(request):
    """Read pinned chunks only; a final verify-only pass rejects cross-batch drift."""
    identity = {'host': socket.gethostname().split('.')[0]}
    if identity != IDENTITY:
        raise ValueError('FORMAL_IDENTITY_MISMATCH')
    root = ROOT.resolve(strict=True)
    rows = request.get('rows')
    verify = request.get('verify_only') is True
    if not isinstance(rows, list) or not rows or len(rows) > MAX_FILES:
        raise ValueError('SOURCE_BATCH_COUNT_LIMIT')
    if not verify and (len(rows) > 100 or sum(r.get('length', 0) for r in rows) > BATCH_BYTES):
        raise ValueError('SOURCE_BATCH_BYTES_LIMIT')

    def checked_path(row):
        relative = row.get('path')
        if not isinstance(relative, str) or '\\' in relative or relative.startswith('/') \
                or any(ord(c) < 32 for c in relative) \
                or any(p in ('', '.', '..') or p.startswith('.') for p in relative.split('/')) \
                or Path(relative).suffix.lower() not in EXTENSIONS | {'.html', '.png', '.jpg', '.jpeg', '.ttf', '.woff2'}:
            raise ValueError('SOURCE_PATH_ESCAPE')
        path = root / relative
        if any(p.is_symlink() for p in (path, *path.parents) if p == root or root in p.parents):
            raise ValueError('SOURCE_REQUIRED_SYMLINK: ' + relative)
        if not path.is_file(): raise ValueError('SOURCE_REQUIRED_MISSING: ' + relative)
        if type(row.get('bytes')) is not int or not 0 <= row['bytes'] <= max(MAX_FILE, MAX_CARD_FILE) \
                or path.stat().st_size != row['bytes'] or not re.fullmatch(r'[a-f0-9]{64}', str(row.get('sha256'))):
            raise ValueError('SOURCE_CHANGED_DURING_READ: ' + relative)
        return path

    def check(row):
        path = checked_path(row)
        with path.open('rb') as source:
            raw = source.read(row['bytes'] + 1)
        if len(raw) != row['bytes'] or hashlib.sha256(raw).hexdigest() != row['sha256']:
            raise ValueError('SOURCE_CHANGED_DURING_READ: ' + row['path'])
        return path

    anchors = request.get('anchors', [])
    if not isinstance(anchors, list) or len(anchors) != 2 \
            or anchors[0].get('path') != 'episode-registry.json' \
            or not re.fullmatch(r'ep[1-9][0-9]*/cowork/brief.research.json', str(anchors[1].get('path'))):
        raise ValueError('SOURCE_BATCH_ANCHORS_INVALID')
    def check_anchor(row):
        if row.get('absent') is True:
            if set(row) != {'path', 'absent'} or row is not anchors[1]:
                raise ValueError('SOURCE_BATCH_ANCHORS_INVALID')
            missing = root / row['path']
            if any(p.is_symlink() for p in (missing, *missing.parents) if p == root or root in p.parents) or missing.exists():
                raise ValueError('SOURCE_ABSENT_ANCHOR_CHANGED: ' + row['path'])
        else: check(row)
    for row in anchors: check_anchor(row)
    unique = {row['path']: row for row in rows}
    if sum(row['bytes'] for row in unique.values()) > MAX_TOTAL + MAX_CARD_TOTAL:
        raise ValueError('SOURCE_BATCH_TOTAL_LIMIT')
    for row in unique.values(): check(row)
    chunks = []
    if not verify:
        for row in rows:
            if type(row.get('offset')) is not int or type(row.get('length')) is not int \
                    or not 0 <= row['length'] <= CHUNK_BYTES or row['offset'] < 0 \
                    or row['offset'] + row['length'] > row['bytes']:
                raise ValueError('SOURCE_CHUNK_RANGE_INVALID: ' + row['path'])
            with checked_path(row).open('rb') as source:
                source.seek(row['offset']); raw = source.read(row['length'])
            if len(raw) != row['length']:
                raise ValueError('SOURCE_CHANGED_DURING_READ: ' + row['path'])
            chunks.append({**row, 'chunk_sha256': hashlib.sha256(raw).hexdigest(),
                           'base64': base64.b64encode(raw).decode()})
    for row in unique.values(): check(row)
    for row in anchors: check_anchor(row)
    return {'identity': identity, 'chunks': chunks, 'verified': list(unique),
            'verify_only': verify, 'writes': 0, 'models': 0}
