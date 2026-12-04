"""Offline synthetic normal-route and Apps replay tests; no production or Drive access."""
import sys
sys.dont_write_bytecode = True
import base64, contextlib, datetime, hashlib, importlib.util, io, json, os, subprocess, tempfile, time, unittest
from pathlib import Path
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parent
FIXTURES = TOOLS.parent / 'tests/fixtures/codex55-lane2'

def load(name, relative):
    spec = importlib.util.spec_from_file_location(name, TOOLS / relative)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module

reader = load('lane2_reader', 'lib/drive-session/formal-reader.py')
wait = load('lane2_wait', 'wait-drive-session.py')
cycle = load('lane2_cycle', 'drive-cycle.py')
offline_methods = load('lane2_method_fixture', '../tests/fixtures/codex55-lane2/method-preflight.py').offline_methods
sha = lambda raw: hashlib.sha256(raw).hexdigest()
METHOD_SOURCES = json.loads(subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import { METHOD_SOURCES } from './podcast/tools/prepare-drive-session.mjs'; "
    'console.log(JSON.stringify(METHOD_SOURCES))',
], cwd=TOOLS.parents[1], text=True))


def source_tree(root, episode='ep69', date='2026-11-04', slot='wed'):
    """Synthetic authority-shaped files; no financial values or publication claims."""
    def put(relative, value):
        target = root / relative; target.parent.mkdir(parents=True, exist_ok=True)
        raw = value if isinstance(value, bytes) else json.dumps(value, ensure_ascii=False).encode()
        target.write_bytes(raw)
        return {'path': relative, 'bytes': len(raw), 'sha256': sha(raw)}
    entry = {'episode': int(episode[2:]), 'air_date': date, 'slot_type': slot, 'status': 'in_production'}
    put('episode-registry.json', {'active_episode': episode, 'episodes': {
        episode: entry, 'ep68': {'episode': 68, 'air_date': '2026-10-30', 'slot_type': 'fri', 'status': 'published'}}})
    ref = put(f'{episode}/editorial-intake-sources/research/research-news.json',
              {'episode': episode, 'as_of_date': date, 'provenance': 'SYNTHETIC_OFFLINE_NO_MARKET_VALUES'})
    put(f'{episode}/cowork/brief.research.json', {'episode': episode, 'air_date': date,
        'slot_type': slot, 'phase': 'research', 'required_inputs': [dict(ref, role='research_news')]})
    put(f'{episode}/weekly-scorecard-delivery.json', {'episode': episode, 'window': {'end': date}})
    put(f'{episode}/weekly-scorecard-{date}-data.csv', b'provenance\nSYNTHETIC_OFFLINE\n')
    if slot == 'wed': put(f'{episode}/sector-board.json', {'episode': episode, 'window': {'as_of': date}})
    else:
        for name in ['reveal-scan-contract.json', 'reveal-daily.json', 'verdicts.computed.json']:
            put(f'{episode}/{name}', {'episode': episode})
        for name in ['event-forward-register.json', 'published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']:
            put(f'ep68/{name}', {'episode': 'ep68', 'provenance': 'SYNTHETIC'})
    for relative in METHOD_SOURCES:
        # Reuse the stamped app inputs, as drive-session.test.mjs does.
        raw = ((TOOLS.parent / relative).read_bytes() if relative.startswith('method/')
               else b'SYNTHETIC offline method\n')
        put('methods/' + relative, raw)
    return entry


def collect_local(root, request):
    class Metadata:
        def __init__(self, value): self.value = value
        def __enter__(self): return self
        def __exit__(self, *_): pass
        def read(self): return self.value.encode()
    with patch.object(reader, 'ROOT', root), patch.object(reader.urllib.request, 'urlopen',
            side_effect=lambda request, timeout: Metadata(reader.IDENTITY[request.full_url.split('/computeMetadata/v1/')[1]])):
        return reader.collect(request)


def run_wait(root, episode='ep69', date='2026-11-04', slot='wed', timeout=False, upstream=False,
             initialize_on_retry=False):
    clock = [0]; trace = []
    def runner(command, **kwargs):
        if command[1].endswith('read-drive-formal-inputs.mjs'):
            trace.append('collector')
            if initialize_on_retry and len(trace) == 2:
                source_tree(root, episode, date, slot)
            if timeout:
                # Exercise a real OS child timeout at the external Bridge seam.
                subprocess.run([sys.executable, '-c', 'import time; time.sleep(2)'],
                               capture_output=True, timeout=0.03)
            try:
                snapshot = collect_local(root, {'episode': command[command.index('--episode') + 1], 'air_date': date, 'slot': slot})
            except ValueError as error:
                if not upstream: raise
                if upstream == 'transport':
                    # Frozen shape produced by the existing Bridge + Node reader.
                    snapshot = Path(command[command.index('--out') + 1])
                    snapshot.with_name(snapshot.stem + '-plan.json').write_text('Traceback (most recent call last):\nValueError: ' + str(error) + '\n')
                    snapshot.with_name(snapshot.stem + '-error.json').write_text(json.dumps(
                        {'stage':'plan','closedObserved':True,'exitCode':1,'upstream_gap':str(error)}))
                    snapshot.with_name(snapshot.stem + '-transport.json').write_text(json.dumps(
                        {'closedObserved': True, 'exitCode': 1}))
                    return subprocess.CompletedProcess(command, 1, b'', b'FORMAL_READER_FAILED')
                return subprocess.CompletedProcess(command, 3, b'', str(error).encode())
            Path(command[command.index('--out') + 1]).write_text(json.dumps(snapshot))
            return subprocess.CompletedProcess(command, 0, b'OFFLINE_BRIDGE_SEAM\n', b'')
        trace.append('builder')
        result = subprocess.run(command, **kwargs)
        if result.returncode:
            # Retain the actual child failure before TemporaryDirectory removes it.
            evidence = Path(os.environ.get('JCV_TEST_FAILURE_DIR', TOOLS.parents[1] / '.tmp/test-failures'))
            evidence.mkdir(parents=True, exist_ok=True)
            prefix = evidence / str(time.time_ns())
            prefix.with_suffix('.stdout').write_bytes(result.stdout)
            prefix.with_suffix('.stderr').write_bytes(result.stderr)
        return result
    args = ['--bridge-exec', str(root / 'unused-bridge'), '--root', str(root / 'runs'),
            '--method-root', str(root / 'methods'), '--episode', 'auto', '--air-date', date, '--slot', slot]
    with contextlib.redirect_stdout(io.StringIO()):
        rc = wait.main(args, wall_now=datetime.datetime.fromisoformat(date + 'T15:35:00').replace(tzinfo=wait.TAIPEI),
                       now=lambda: clock[0], sleep=lambda delay: clock.__setitem__(0, clock[0] + delay), runner=runner)
    run = sorted(p for p in (root / 'runs').iterdir() if p.is_dir())[-1]
    pointer = json.loads((run / ('ready.json' if rc == 0 else 'stopped.json')).read_text())
    return rc, pointer, trace


class NormalRoute(unittest.TestCase):
    def test_existing_raw_and_negative_receipt_provenance_are_not_promoted_to_success(self):
        provenance = json.loads((FIXTURES / 'provenance.json').read_text())
        for row in provenance['originals']:
            raw = (FIXTURES / row['fixture']).read_bytes()
            self.assertEqual((len(raw), sha(raw)), (row['bytes'], row['sha256']))
        stopped = json.loads((FIXTURES / 'ep68-stopped.original.json').read_text())
        self.assertEqual((stopped['status'], stopped['packet_remains_episode'], stopped['drive_mutations']), ('STOPPED', 'ep67', 0))


    def test_card_faults_keep_collector_wait_builder_research_ready(self):
        for fault in ('identity', 'ambiguous', 'sha_mismatch', 'escape'):
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);source_tree(root)
                registry_path=root/'episode-registry.json';registry=json.loads(registry_path.read_bytes())
                if fault=='identity': registry['episodes']['ep69']['episode']=999
                elif fault=='ambiguous':
                    for ep,n in [('ep65',65),('ep63',63)]:
                        registry['episodes'][ep]={'episode':n,'slot_type':'wed','air_date':'2026-10-21','status':'published'}
                else:
                    (root/'ep69/named.json').write_bytes(b'{}')
                    relative='ep69//named.json' if fault=='escape' else 'ep69/named.json'
                    (root/'ep69/deliverables.json').write_text(json.dumps({'refs':[{'path':relative,'sha256':sha(b'wrong')}]}))
                registry_path.write_text(json.dumps(registry))
                rc,pointer,trace=run_wait(root)
                self.assertEqual((rc,pointer['status'],trace),(0,'READY_PARTIAL',['collector','builder']))
                final=json.loads(Path(pointer['manifest']).read_bytes())
                self.assertTrue(final['core_ready'])
                self.assertTrue(any(('CARD_PLAN_ERROR' if fault in ('identity','ambiguous') else ':'+fault) in gap
                                    for gap in final['card_materials_gaps']))
                if fault in ('identity','ambiguous'): self.assertNotIn('card_materials',final)
                self.assertEqual(json.loads(Path(final['files'][-1]['local_path']).read_bytes())['episode'],'ep69')

    def test_real_collector_wait_builder_wednesday_then_new_friday(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for episode, date, slot in [('ep69', '2026-11-04', 'wed'), ('ep70', '2026-11-06', 'fri')]:
                source_tree(root, episode, date, slot)
                registry = (root / 'episode-registry.json').read_bytes()
                rc, pointer, trace = run_wait(root, episode, date, slot)
                self.assertEqual((rc, pointer['status'], trace), (0, 'READY_PARTIAL', ['collector', 'builder']))
                manifest = json.loads(Path(pointer['manifest']).read_text())
                packet = json.loads(Path(manifest['files'][-1]['local_path']).read_text())
                self.assertEqual(packet, {'episode': episode, 'air_date': date, 'slot': slot, 'data_as_of': date, 'phase': 'writing', **({'feed_number':1} if slot=='fri' else {})})
                names = {row['file_name'] for row in manifest['method_candidates']}
                self.assertEqual(names, {Path(relative).name for relative in METHOD_SOURCES})
                self.assertTrue({'app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md'} <= names)
                self.assertEqual((root / 'episode-registry.json').read_bytes(), registry)
                note = Path(manifest['files'][-2]['local_path']).read_text()
                if slot == 'fri':
                    for unit in ['下週族群表態', '每週台股大小事', '大小事後來呢']: self.assertIn(unit, note)
                    self.assertNotIn('sector-board.json', '\n'.join(manifest['gaps']))

    def test_uninitialized_target_is_named_upstream_wait_and_registry_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); source_tree(root)
            original = (root / 'episode-registry.json').read_bytes()
            with self.assertRaisesRegex(ValueError, 'REGISTRY_TARGET_MISSING: 2026-11-06.*upstream'):
                collect_local(root, {'episode': 'auto', 'air_date': '2026-11-06', 'slot': 'fri'})
            self.assertEqual((root / 'episode-registry.json').read_bytes(), original)
            self.assertFalse((root / 'ep70').exists())

    def test_timeout_persists_stopped_and_cannot_reuse_previous_ready(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); source_tree(root); run_wait(root)
            source_tree(root, 'ep70', '2026-11-06', 'fri')
            with self.assertRaisesRegex(SystemExit, 'READINESS_COMMAND_TIMEOUT_STOP_NO_RETRY'):
                run_wait(root, 'ep70', '2026-11-06', 'fri', timeout=True)
            latest = sorted(p for p in (root / 'runs').iterdir() if p.is_dir())[-1]
            receipt = json.loads((latest / 'stopped.json').read_text())
            self.assertEqual((receipt['status'], receipt['air_date'], receipt['slot']), ('STOPPED', '2026-11-06', 'fri'))
            self.assertFalse((latest / 'ready.json').exists())
            self.assertFalse(list(latest.glob('*-packet/upload-manifest.json')))

    def test_timeout_second_run_stops_before_collection_for_same_date_and_slot(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); source_tree(root)
            with self.assertRaisesRegex(SystemExit, 'READINESS_COMMAND_TIMEOUT_STOP_NO_RETRY'):
                run_wait(root, timeout=True)
            before = sorted(p.name for p in (root / 'runs').iterdir())
            with self.assertRaisesRegex(SystemExit, 'READINESS_SLOT_ALREADY_STOPPED'):
                run_wait(root)
            self.assertEqual(sorted(p.name for p in (root / 'runs').iterdir()), before)
            # A different date/slot remains eligible.
            source_tree(root, 'ep70', '2026-11-06', 'fri')
            self.assertEqual(run_wait(root, 'ep70', '2026-11-06', 'fri')[0], 0)

    def test_wait_layer_missing_upstream_retries_rc3_until_absolute_cutoff(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); source_tree(root)
            registry = (root / 'episode-registry.json').read_bytes()
            rc, stopped, trace = run_wait(root, 'ep70', '2026-11-06', 'fri', upstream=True)
            self.assertEqual((rc, stopped['status'], trace), (3, 'STOPPED', ['collector'] * 5))
            self.assertIn('16:00 Taipei cutoff', stopped['reason'])
            self.assertIn('REGISTRY_TARGET_MISSING: 2026-11-06 fri', stopped['upstream_gap'])
            self.assertEqual((root / 'episode-registry.json').read_bytes(), registry)
            self.assertFalse(list((root / 'runs').glob('*/*-packet')))

    def test_wait_layer_remote_missing_upstream_then_initialized_target_becomes_ready(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); source_tree(root)
            rc, pointer, trace = run_wait(root, 'ep70', '2026-11-06', 'fri',
                                          upstream='transport', initialize_on_retry=True)
            self.assertEqual((rc, pointer['episode'], trace), (0, 'ep70', ['collector', 'collector', 'builder']))



# Imported by the lane-1 tracer through runpy/importlib; all Apps events below are synthetic.
PACKET = '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'
INBOX = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
METHOD = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'


def upload_events(ready, rows, ids, folders=(), card_rows=(), before_packet=None):
    """Shared offline Apps event fixture; records no external calls."""
    events = []
    def event(tool, arguments, content):
        events.append({'tool': 'google_drive.' + tool, 'arguments': arguments, 'result': {'isError': False, 'structuredContent': content}})
    for folder in [INBOX, METHOD]:
        event('list_folder', {'url': 'https://drive.google.com/drive/folders/' + folder, 'top_k': 100},
              {'files': [{'id': ids[r['local_path']], 'name': r['file_name']} for r in rows if r['folder_id'] == folder]
               + [{'id': f['drive_id'], 'name': f['name']} for f in folders if f['parent_id'] == folder]})
    for folder in folders:
        event('get_file_metadata', {'fileId': folder['drive_id']}, dict(id=folder['drive_id'],
              name=folder['name'], parent_ids=[folder['parent_id']], mime_type=cycle.FOLDER_MIME))
        event('list_folder', {'url': 'https://drive.google.com/drive/folders/' + folder['drive_id'], 'top_k': 100},
              {'files': [{'id': ids[r['local_path']], 'name': r['file_name']} for r in card_rows if r['folder_id'] == folder['drive_id']]
               + [{'id': f['drive_id'], 'name': f['name']} for f in folders if f['parent_id'] == folder['drive_id']]})
    for row in rows:
        ident = ids[row['local_path']]
        meta = {'id': ident, 'title': row['file_name'], 'parent_ids': [row['folder_id']],
                'mime_type': row['mime_type'], 'size': str(row['bytes'])}
        event('get_file_metadata', {'fileId': ident}, meta)
        if ident == PACKET:
            before = before_packet if before_packet is not None else (FIXTURES / 'ep67-packet.raw.json').read_bytes()
            event('get_file_metadata', {'fileId': ident}, dict(meta, size=str(len(before))))
            event('fetch', {'url': 'https://drive.google.com/file/d/' + ident + '/view',
                           'download_raw_file': True, 'include_base64': True},
                  {'b64_string': base64.b64encode(before).decode(), 'file_size_bytes': len(before)})
            # #208 R1: a write is only verified with a returned same-ID reply plus readback;
            # an unknown/lost reply stays STOPPED (see drive-cycle Issue208 negatives).
            event('update_file', {'fileId': ident, 'file_uri': row['local_path'], 'mime_type': row['mime_type']},
                  {'id': ident})
            event('get_file_metadata', {'fileId': ident}, meta)
        event('fetch', {'url': 'https://drive.google.com/file/d/' + ident + '/view',
                       'download_raw_file': True, 'include_base64': True},
              {'b64_string': base64.b64encode(Path(row['local_path']).read_bytes()).decode(), 'file_size_bytes': row['bytes']})
    return {'schema': 'drive-upload-events/v1', 'episode': ready['episode'],
             'source_manifest_sha256': ready['manifest_sha256'], 'events': events}


def external_replay(root, with_cards=False, episode='ep69', date='2026-11-04', slot='wed', missing_local_method=None):
    """Real local builder bytes, SDK-shaped event envelopes; this is not an uploader."""
    source_tree(root, episode, date, slot)
    if missing_local_method:
        (root/'methods'/missing_local_method).unlink()
    _, ready, _ = run_wait(root, episode, date, slot)
    return replay_prepared(ready, with_cards)


def replay_prepared(ready, with_cards=False):
    """Replay the exact manifest received by upload, including controller status."""
    source = Path(ready['manifest'])
    final = json.loads(source.read_text())
    prepared = 'method_plan' in ready
    if prepared: with_cards = 'card_materials' in final
    if not with_cards and not prepared:
        final.pop('card_materials', None); final.pop('card_materials_gaps', None)
        source.write_text(json.dumps(final))
    note = next(row for row in final['files'] if row['source'] == 'generated routing note')
    note_path = source.parent / 'START-HERE-final.md'
    note_path.write_bytes(Path(note['local_path']).read_bytes() + '週評缺件：offline synthetic replay\n'.encode())
    note.update(local_path=str(note_path), bytes=note_path.stat().st_size, sha256=sha(note_path.read_bytes()))
    final_path = source.parent / 'final-upload-manifest.json'; final_path.write_text(json.dumps(final))
    ready.update(manifest_sha256=sha(source.read_bytes()))
    card_rows, folder_paths, _ = cycle.card_material_rows(final)
    folder_ids = {p: 'card-folder-' + str(i) for i, p in enumerate(folder_paths)}
    folders = [dict(folder_path=p, drive_id=folder_ids[p], name=Path(p).name,
                    parent_id=folder_ids[str(Path(p).parent)] if '/' in p else INBOX,
                    mime_type=cycle.FOLDER_MIME) for p in folder_paths]
    card_rows = [dict(r, folder_id=folder_ids[r['folder_path']]) for r in card_rows]
    rows = final['files'][:-1] + final['method_candidates'] + card_rows + final['files'][-1:]
    ids = {row['local_path']: row.get('file_id') or (f'projection-{i}' if prepared else f'fixture-{i}') for i, row in enumerate(rows)}
    if 'method_plan' not in ready:
        with offline_methods(cycle, ready, {row['file_name']: ids[row['local_path']] for row in final['method_candidates']}):
            ready = cycle.preflight_upload(ready)
    else:
        for row in ready['method_plan']['methods']:
            candidate=next(r for r in final['method_candidates'] if r['file_name']==row['file_name'])
            ids[candidate['local_path']]=row['file_id']
    methods = {row['file_name']: row for row in ready['method_plan']['methods']}
    trace = upload_events(ready, rows, ids, folders, card_rows)
    trace_path = source.parent / 'drive-events.json'; trace_path.write_text(json.dumps(trace))
    verified_files = [dict(local_path=r['local_path'], drive_id=ids[r['local_path']], bytes=r['bytes'],
                           sha256=r['sha256'], readback_sha256=r['sha256']) for r in final['files']]
    verified_methods = [dict(file_name=r['file_name'], drive_id=ids[r['local_path']],
                             file_id=methods[r['file_name']]['file_id'],
                             before_sha256=methods[r['file_name']]['before_sha256'], bytes=r['bytes'],
                             sha256=r['sha256'], readback_sha256=r['sha256']) for r in final['method_candidates']]
    receipt = {'status': 'DONE', 'episode': ready['episode'], 'source_manifest_sha256': ready['manifest_sha256'],
               'final_manifest_path': str(final_path), 'final_manifest_sha256': sha(final_path.read_bytes()),
               'packet_id': PACKET, 'packet_raw_sha256': final['files'][-1]['sha256'],
               'verified_files': verified_files, 'verified_methods': verified_methods, 'external_mutations': 1,
               'event_log_path': str(trace_path), 'event_log_sha256': sha(trace_path.read_bytes())}
    if ready['method_plan']['method_gaps']:
        receipt['method_gaps'] = ready['method_plan']['method_gaps']
    if with_cards:
        receipt.update(card_materials_manifest_sha256=final['card_materials']['sha256'],
                       card_materials_gaps=final['card_materials_gaps'], card_material_folders=folders,
                       verified_card_materials=[dict(source=r['source'], local_path=r['local_path'],
                           drive_id=ids[r['local_path']], parent_id=r['folder_id'], mime_type=r['mime_type'],
                           bytes=r['bytes'], sha256=r['sha256'], readback_sha256=r['sha256']) for r in card_rows])
    return ready, receipt, trace


def change_trace(receipt, trace):
    p = Path(receipt['event_log_path']); p.write_text(json.dumps(trace)); receipt['event_log_sha256'] = sha(p.read_bytes())


class ExternalEvents(unittest.TestCase):
    def test_card_tree_raw_readbacks_are_packet_dependencies_and_legacy_receipts_still_work(self):
        for with_cards in (False, True):
            with self.subTest(with_cards=with_cards), tempfile.TemporaryDirectory() as tmp:
                ready, receipt, _ = external_replay(Path(tmp), with_cards=with_cards)
                self.assertEqual(cycle.verify_upload_receipt(ready, receipt)['status'], 'DONE')
                if with_cards:
                    self.assertTrue(receipt['verified_card_materials'])
                    self.assertTrue(receipt['card_material_folders'])
                    self.assertTrue(receipt['card_materials_gaps'])

    def test_card_create_folders_then_upload_files_with_metadata_and_raw_readback(self):
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = external_replay(Path(tmp), with_cards=True)
            folders = receipt['card_material_folders']
            # A fresh tree: complete absence, one create, re-list, metadata.
            for folder in reversed(folders):
                at = next(i for i, e in enumerate(trace['events']) if e['tool'] == 'google_drive.get_file_metadata'
                          and e['arguments']['fileId'] == folder['drive_id'])
                listing = next(e for e in trace['events'][:at] if e['tool'] == 'google_drive.list_folder'
                               and e['arguments']['url'].endswith('/' + folder['parent_id']))
                after = json.loads(json.dumps(listing))
                listing['result']['structuredContent']['files'] = [r for r in listing['result']['structuredContent']['files']
                                                                  if r['id'] != folder['drive_id']]
                trace['events'][at:at] = [{'tool': 'google_drive.create_folder', 'arguments': {
                    'name': folder['name'], 'parent_folder': folder['parent_id']},
                    'result': {'isError': False, 'structuredContent': {'id': folder['drive_id']}}}, after]
            # Upload one material into a validated subtree, preserving its raw bytes.
            material = receipt['verified_card_materials'][0]
            final = json.loads(Path(receipt['final_manifest_path']).read_text())
            rows, _, _ = cycle.card_material_rows(final)
            row = rows[0]
            at = next(i for i, e in enumerate(trace['events']) if e['tool'] == 'google_drive.get_file_metadata'
                      and e['arguments']['fileId'] == material['drive_id'])
            listing = next(e for e in trace['events'][:at] if e['tool'] == 'google_drive.list_folder'
                           and e['arguments']['url'].endswith('/' + material['parent_id']))
            after = json.loads(json.dumps(listing))
            listing['result']['structuredContent']['files'] = [r for r in listing['result']['structuredContent']['files']
                                                              if r['id'] != material['drive_id']]
            trace['events'][at:at] = [{'tool': 'google_drive.upload_file', 'arguments': {
                'file_uri': row['local_path'], 'file_name': row['file_name'], 'parent_folder_id': material['parent_id'],
                'mime_type': row['mime_type']}, 'result': {'isError': False, 'structuredContent': {'id': material['drive_id']}}}, after]
            receipt['external_mutations'] += len(folders) + 1
            change_trace(receipt, trace)
            self.assertEqual(cycle.verify_upload_receipt(ready, receipt)['status'], 'DONE')

    def test_card_tree_rejects_ancestry_duplicates_partial_raw_early_packet_and_manifest_drift(self):
        for fault in ('ancestry', 'duplicate', 'partial', 'early_packet', 'inventory_sha', 'mime', 'folder_unknown'):
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as tmp:
                ready, receipt, trace = external_replay(Path(tmp), with_cards=True)
                folder = receipt['card_material_folders'][0]
                if fault == 'ancestry': folder['parent_id'] = METHOD
                elif fault == 'duplicate':
                    listing = next(e for e in trace['events'] if e['tool'] == 'google_drive.list_folder')
                    listing['result']['structuredContent']['files'].append({'id': 'foreign', 'name': folder['name']})
                elif fault == 'partial':
                    ident = receipt['verified_card_materials'][0]['drive_id']
                    event = next(e for e in trace['events'] if e['tool'] == 'google_drive.fetch' and ident in e['arguments']['url'])
                    event['result']['structuredContent']['b64_string'] = ''
                elif fault == 'early_packet':
                    event = next(e for e in trace['events'] if e['tool'] == 'google_drive.update_file')
                    trace['events'].remove(event); trace['events'].insert(2, event)
                elif fault == 'inventory_sha':
                    manifest = json.loads(Path(ready['manifest']).read_text())
                    Path(manifest['card_materials']['local_path']).write_text('{}')
                elif fault == 'mime': receipt['verified_card_materials'][0]['mime_type'] = 'text/plain'
                else:
                    trace['events'] = [e for e in trace['events'] if not (e['tool'] == 'google_drive.get_file_metadata'
                                      and e['arguments']['fileId'] == folder['drive_id'])]
                change_trace(receipt, trace)
                with self.assertRaises(ValueError): cycle.verify_upload_receipt(ready, receipt)

    def test_card_readonly_recovery_uses_same_intent_and_packet_completion_stays_latched(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);ready,receipt,trace=external_replay(root,with_cards=True)
            path=root/'receipt.json';path.write_text(json.dumps(receipt))
            stale=root/'pre-status-receipt.json';stale.write_bytes(path.read_bytes())
            uploaded={}
            def lost(packet):
                # Build card and status readbacks for the exact upload intent,
                # rather than the producer manifest from before status was added.
                uploaded.update(packet)
                _,current,events=replay_prepared(packet,with_cards=True)
                receipt.clear();receipt.update(current)
                trace.clear();trace.update(events)
                path.write_text(json.dumps(receipt))
                return {'status':'STOPPED','receipt':str(path)}
            with offline_methods(cycle, ready):
                cycle.execute_once(root/'state','2026-11-04-wed',{'date':'2026-11-04','slot':'wed'},
                    lambda:ready,lost)
            state=root/'state/2026-11-04-wed.json';before=state.read_bytes()
            lock=root/'state/2026-11-04-wed.lock';inode=lock.stat().st_ino
            rejected=cycle.recover_readback(root/'state','2026-11-04-wed',stale,sha(stale.read_bytes()))
            self.assertEqual(rejected['status'],'STOPPED')
            self.assertIn('UPLOAD_RECEIPT_IDENTITY_MISMATCH',rejected['reason'])
            self.assertEqual(state.read_bytes(),before)
            recovered=cycle.recover_readback(root/'state','2026-11-04-wed',path,sha(path.read_bytes()))
            self.assertEqual((recovered['status'],recovered['new_external_mutations'],recovered['models']),('DONE',0,0),recovered.get('reason'))
            self.assertEqual(lock.stat().st_ino,inode)
            final=json.loads(Path(uploaded['manifest']).read_bytes())
            status=next(row for row in final['files'] if row.get('source')=='generated feed status')
            self.assertTrue(any(row['local_path']==status['local_path'] and row['readback_sha256']==status['sha256']
                                for row in receipt['verified_files']))
            self.assertTrue(receipt['verified_card_materials'])
            meta=next(e for e in trace['events'] if e['tool']=='google_drive.get_file_metadata' and e['arguments']['fileId']==PACKET)
            trace['events'].append(meta)
            trace['events'].append({'tool':'google_drive.update_file','arguments':{'fileId':receipt['verified_methods'][0]['drive_id']},
                                    'result':{'isError':False,'structuredContent':{}}})
            change_trace(receipt,trace)
            # #208 R1: the packet's final readback must be last; a later write is refused either way.
            with self.assertRaisesRegex(ValueError,'MUTATION_AFTER_PACKET_READBACK|PACKET_FINAL_READBACK_NOT_LAST'):
                cycle.verify_upload_receipt(uploaded,receipt)
            del trace['events'][-2]  # drop the appended metadata, keep the write
            change_trace(receipt,trace)
            with self.assertRaisesRegex(ValueError,'MUTATION_AFTER_PACKET_READBACK'):
                cycle.verify_upload_receipt(uploaded,receipt)

    def test_card_inventory_destination_and_local_path_must_be_in_originals(self):
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, _ = external_replay(Path(tmp), with_cards=True)
            final = json.loads(Path(ready['manifest']).read_text())
            binding=final['card_materials']
            self.assertEqual(binding['folder_path'], 'card-materials/ep69/originals')
            self.assertEqual(Path(binding['local_path']).parts[-4:],
                             ('card-materials','ep69','originals','card-materials-manifest.json'))
            for key, value in [('folder_path','card-materials/ep69'),('file_name','other.json'),
                               ('local_path',str(Path(binding['local_path']).parent.parent/'card-materials-manifest.json'))]:
                changed=json.loads(json.dumps(final));changed['card_materials'][key]=value
                with self.subTest(key=key), self.assertRaisesRegex(ValueError,'CARD_MANIFEST_'):
                    cycle.card_material_rows(changed)

    def test_packet_mutation_latches_before_raw_readback_for_all_mutation_tools(self):
        for tool in ('update_file', 'upload_file', 'create_folder'):
            with self.subTest(tool=tool), tempfile.TemporaryDirectory() as tmp:
                ready, receipt, trace = external_replay(Path(tmp), with_cards=True)
                at = next(i for i,e in enumerate(trace['events']) if e['tool']=='google_drive.update_file'
                          and e['arguments']['fileId']==PACKET)
                trace['events'].insert(at+1, {'tool':'google_drive.'+tool, 'arguments':{}, 'result':{}})
                change_trace(receipt, trace)
                with self.assertRaisesRegex(ValueError, 'MUTATION_AFTER_PACKET'):
                    cycle.verify_upload_receipt(ready, receipt)

    def create_event(self, ready, receipt, trace):
        final = json.loads(Path(receipt['final_manifest_path']).read_text())
        row = final['files'][0]; ident = receipt['verified_files'][0]['drive_id']
        listing = json.loads(json.dumps(trace['events'][0]))
        trace['events'][0]['result']['structuredContent']['files'] = [
            x for x in listing['result']['structuredContent']['files'] if x['id'] != ident]
        upload = {'tool': 'google_drive.upload_file', 'arguments': {
            'file_uri': row['local_path'], 'file_name': row['file_name'], 'parent_folder_id': row['folder_id'],
            'mime_type': row['mime_type']}, 'result': {'isError': False, 'structuredContent': {'id': ident}}}
        trace['events'][2:2] = [upload, listing]
        receipt['external_mutations'] = 2
        return upload

    def test_upload_returned_id_must_match_exact_readback_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = external_replay(Path(tmp))
            upload = self.create_event(ready, receipt, trace)
            upload['result']['structuredContent']['id'] = 'foreign-upload-id'
            change_trace(receipt, trace)
            with self.assertRaisesRegex(ValueError, 'EVENT_UPLOAD_ID_MISMATCH'):
                cycle.verify_upload_receipt(ready, receipt)

    def test_created_id_requires_matching_name_parent_and_sha_readback(self):
        for fault in ['name', 'parent', 'sha', 'missing_id']:
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as tmp:
                ready, receipt, trace = external_replay(Path(tmp))
                upload = self.create_event(ready, receipt, trace)
                ident = upload['result']['structuredContent']['id']
                meta = next(e['result']['structuredContent'] for e in trace['events']
                            if e['tool'] == 'google_drive.get_file_metadata' and e['arguments']['fileId'] == ident)
                if fault == 'name': meta['title'] = 'other-name'
                if fault == 'parent': meta['parent_ids'] = ['foreign-folder']
                if fault == 'sha':
                    raw = next(e['result']['structuredContent'] for e in trace['events']
                               if e['tool'] == 'google_drive.fetch' and ident in e['arguments']['url'])
                    content = base64.b64decode(raw['b64_string'])
                    raw['b64_string'] = base64.b64encode(b'X' * len(content)).decode()
                if fault == 'missing_id': upload['result']['structuredContent'] = {}
                change_trace(receipt, trace)
                with self.assertRaises(ValueError): cycle.verify_upload_receipt(ready, receipt)

    def test_event_verifier_denies_test_inbox_even_when_manifest_is_supplied_directly(self):
        denied = '1VU0wOKFfaPaPNpw1IZ3250recfAehnoV'
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = external_replay(Path(tmp))
            final = json.loads(Path(receipt['final_manifest_path']).read_text())
            for row in final['files']: row['folder_id'] = denied
            with self.assertRaisesRegex(ValueError, 'DRIVE_FOLDER_DENIED'):
                cycle.verify_upload_events(ready, receipt, final)
            with self.assertRaisesRegex(ValueError, 'DRIVE_FOLDER_DENIED'):
                cycle.validate_destinations(final)

    def test_sdk_raw_replay_proves_dependencies_before_single_packet_and_lost_response(self):
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, _ = external_replay(Path(tmp))
            self.assertEqual(cycle.verify_upload_receipt(ready, receipt)['status'], 'DONE')

    def test_early_packet_write_is_rejected_even_when_final_receipt_claims_done(self):
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = external_replay(Path(tmp))
            update = next(e for e in trace['events'] if e['tool'] == 'google_drive.update_file')
            trace['events'].remove(update); trace['events'].insert(2, update); change_trace(receipt, trace)
            with self.assertRaisesRegex(ValueError, 'PACKET_PUBLISHED_BEFORE_RAW_READBACK'):
                cycle.verify_upload_receipt(ready, receipt)

    def test_partial_raw_wrong_parent_duplicate_name_and_unknown_result_stop(self):
        for fault in ['partial', 'parent', 'duplicate', 'unknown', 'wrong_episode']:
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as tmp:
                ready, receipt, trace = external_replay(Path(tmp))
                if fault == 'partial': trace['events'][3]['result']['structuredContent']['b64_string'] = ''
                if fault == 'parent': trace['events'][2]['result']['structuredContent']['parent_ids'] = ['foreign']
                if fault == 'duplicate': trace['events'][0]['result']['structuredContent']['files'].append(dict(trace['events'][0]['result']['structuredContent']['files'][0], id='duplicate'))
                if fault == 'unknown': trace['events'].pop()
                if fault == 'wrong_episode': trace['episode'] = 'ep68'
                change_trace(receipt, trace)
                with self.assertRaises(ValueError): cycle.verify_upload_receipt(ready, receipt)

    def test_new_source_upload_and_existing_method_update_replay_reach_packet_last(self):
        for mode in ['create', 'method_update']:
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as tmp:
                ready, receipt, trace = external_replay(Path(tmp))
                final = json.loads(Path(receipt['final_manifest_path']).read_text())
                if mode == 'create':
                    row = final['files'][0]; ident = receipt['verified_files'][0]['drive_id']
                    listing = json.loads(json.dumps(trace['events'][0]))
                    trace['events'][0]['result']['structuredContent']['files'] = [x for x in listing['result']['structuredContent']['files'] if x['id'] != ident]
                    trace['events'][2:2] = [{'tool': 'google_drive.upload_file', 'arguments': {
                        'file_uri': row['local_path'], 'file_name': row['file_name'], 'parent_folder_id': row['folder_id'],
                        'mime_type': row['mime_type']}, 'result': {'isError': False, 'structuredContent': {'id': ident}}}, listing]
                else:
                    row = final['method_candidates'][0]; ident = receipt['verified_methods'][0]['drive_id']
                    at = next(i for i, e in enumerate(trace['events']) if e['tool'] == 'google_drive.get_file_metadata' and e['arguments']['fileId'] == ident)
                    meta = json.loads(json.dumps(trace['events'][at])); meta['result']['structuredContent']['size'] = '3'
                    before = {'tool': 'google_drive.fetch', 'arguments': {'url': 'https://drive.google.com/file/d/' + ident + '/view',
                        'download_raw_file': True, 'include_base64': True}, 'result': {'isError': False, 'structuredContent': {
                        'b64_string': base64.b64encode(b'old').decode(), 'file_size_bytes': 3}}}
                    update = {'tool': 'google_drive.update_file', 'arguments': {'fileId': ident,
                        'file_uri': row['local_path'], 'mime_type': row['mime_type']}, 'result': {'isError': False, 'structuredContent': {'id': ident}}}
                    trace['events'][at:at] = [meta, before, update]
                    # #208 R2: with a `reuse` plan this write is refused; it is valid only when
                    # preflight planned `update` from exactly this before raw SHA.
                    receipt['external_mutations'] = 2; change_trace(receipt, trace)
                    with self.assertRaisesRegex(ValueError, 'EVENT_METHOD_BEFORE_RAW_NOT_PLANNED'):
                        cycle.verify_upload_receipt(ready, receipt)
                    plan = next(r for r in ready['method_plan']['methods'] if r['file_id'] == ident)
                    plan.update(operation='update', before_sha256=sha(b'old'))
                    receipt['verified_methods'][0]['before_sha256'] = sha(b'old')
                receipt['external_mutations'] = 2; change_trace(receipt, trace)
                self.assertEqual(cycle.verify_upload_receipt(ready, receipt)['status'], 'DONE')

    def test_recorded_arguments_match_existing_apps_input_schemas(self):
        schemas = json.loads((FIXTURES / 'apps-input-schemas.json').read_text())
        with tempfile.TemporaryDirectory() as tmp:
            _, _, trace = external_replay(Path(tmp))
            for event in trace['events']:
                schema = schemas[event['tool']]; args = event['arguments']
                self.assertTrue(set(args) <= set(schema['properties']))
                self.assertTrue(set(schema.get('required', [])) <= set(args))

    def test_upload_exception_keeps_preparation_and_original_packet_for_readonly_recovery(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready, receipt, _ = external_replay(root)
            before = Path(ready['manifest']).read_bytes()
            def lost(_): raise TimeoutError('lost response')
            with offline_methods(cycle, ready):
                result = cycle.execute_once(root / 'state', '2026-11-04-wed', {'date': '2026-11-04', 'slot': 'wed'}, lambda: ready, lost)
            self.assertEqual(result['status'], 'STOPPED')
            prepared=result['preparation']
            self.assertEqual(prepared['episode'], ready['episode'])
            manifest=json.loads(Path(prepared['manifest']).read_text())
            self.assertTrue(any(r['file_name']=='feed-status.json' and not r['publish_last'] for r in manifest['files']))
            self.assertEqual(manifest['files'][-1],json.loads(before)['files'][-1])
            self.assertEqual(Path(ready['manifest']).read_bytes(), before)



class RecoveryAndProcesses(unittest.TestCase):
    def setup_replay(self, root):
        ready, receipt, trace = external_replay(root)
        (root / 'ready.json').write_text(json.dumps(ready))
        path = root / 'upload-receipt.json'; path.write_text(json.dumps(receipt))
        return ready, receipt, trace, path

    def recover(self, root, path):
        command = [sys.executable, str(TOOLS / 'drive-cycle.py'), '--state-root', str(root / 'state'),
                   '--recover-key', '2026-11-04-wed', '--readback-receipt', str(path),
                   '--readback-receipt-sha256', sha(path.read_bytes())]
        result = subprocess.run(command, capture_output=True, text=True, timeout=10)
        self.assertIn(result.returncode, [0, 3], result.stderr)
        return json.loads(result.stdout)

    def test_explicit_readonly_recovery_unknown_then_confirmed_same_intent_and_packet(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready, receipt, trace, path = self.setup_replay(root)
            def lost(packet):
                _,current,_=replay_prepared(packet)
                receipt.clear();receipt.update(current);path.write_text(json.dumps(receipt))
                return {'status': 'STOPPED', 'receipt': str(path)}
            with offline_methods(cycle, ready):
                cycle.execute_once(root / 'state', '2026-11-04-wed', {'date': '2026-11-04', 'slot': 'wed'}, lambda: ready, lost)
            state = root / 'state/2026-11-04-wed.json'; before = state.read_bytes()
            source_before = Path(ready['manifest']).read_bytes()
            partial = dict(receipt, status='STOPPED'); path.write_text(json.dumps(partial))
            self.assertEqual(self.recover(root, path)['status'], 'STOPPED')
            self.assertEqual(state.read_bytes(), before)
            path.write_text(json.dumps(receipt))
            result = self.recover(root, path)
            self.assertEqual((result['status'], result['new_external_mutations'], result['models']), ('DONE', 0, 0), result.get('reason'))
            self.assertEqual((root / 'state/2026-11-04-wed.before-readback.json').read_bytes(), before)
            self.assertEqual(Path(ready['manifest']).read_bytes(), source_before)
            self.assertEqual(self.recover(root, path)['status'], 'ALREADY_DONE')
            self.assertEqual(len(list((root / 'state').glob('*.readback-*.json'))), 2)
            audit = json.loads((root / 'state/2026-11-04-wed.readback-2.json').read_text())
            self.assertEqual(audit['readback_source']['kind'], 'OPERATOR_SHA_PINNED_LOCAL_RECEIPT')
            self.assertEqual(audit['readback_source']['path'], str(path.resolve()))
            self.assertEqual(audit['readback_source']['actual_sha256'], sha(path.read_bytes()))
            self.assertEqual(audit['readback_source']['expected_sha256'], sha(path.read_bytes()))

    def test_prepare_stopped_cannot_be_recovered_even_with_valid_delivered_receipt(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready, _, _, path = self.setup_replay(root)
            cycle.execute_once(root / 'state', '2026-11-04-wed', {}, lambda: dict(ready, status='STOPPED'), None)
            state = root / 'state/2026-11-04-wed.json'; before = state.read_bytes()
            with self.assertRaisesRegex(ValueError, 'RECOVERY_UPLOAD_STAGE_REQUIRED'):
                cycle.recover_readback(root / 'state', '2026-11-04-wed', path, sha(path.read_bytes()))
            self.assertEqual(state.read_bytes(), before)

    def test_timeout_stopped_cannot_be_recovered_even_with_ready_preparation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready, _, _, path = self.setup_replay(root)
            def timeout(_): raise TimeoutError('timeout is terminal')
            with offline_methods(cycle, ready):
                cycle.execute_once(root / 'state', '2026-11-04-wed', {}, lambda: ready, timeout)
            state = root / 'state/2026-11-04-wed.json'; before = state.read_bytes()
            with self.assertRaisesRegex(ValueError, 'RECOVERY_UPLOAD_STAGE_REQUIRED'):
                cycle.recover_readback(root / 'state', '2026-11-04-wed', path, sha(path.read_bytes()))
            self.assertEqual(state.read_bytes(), before)

    def test_upload_stopped_without_delivered_receipt_cannot_be_recovered(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready, _, _, path = self.setup_replay(root)
            with offline_methods(cycle, ready):
                cycle.execute_once(root / 'state', '2026-11-04-wed', {}, lambda: ready,
                                   lambda _: {'status': 'STOPPED', 'reason': 'no delivered receipt'})
            state = root / 'state/2026-11-04-wed.json'; before = state.read_bytes()
            with self.assertRaisesRegex(ValueError, 'RECOVERY_UPLOAD_STAGE_REQUIRED'):
                cycle.recover_readback(root / 'state', '2026-11-04-wed', path, sha(path.read_bytes()))
            self.assertEqual(state.read_bytes(), before)

    def test_receipt_sha_pin_mismatch_preserves_unknown_intent_and_audits_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); ready, _, _, path = self.setup_replay(root)
            (root / 'state').mkdir()
            state = root / 'state/2026-11-04-wed.json'
            state.write_text(json.dumps({'status': 'UPLOAD_INTENT_UNKNOWN', 'preparation': ready}))
            before = state.read_bytes()
            result = cycle.recover_readback(root / 'state', '2026-11-04-wed', path, '0' * 64)
            self.assertEqual(result['status'], 'STOPPED')
            self.assertIn('RECOVERY_RECEIPT_PIN_MISMATCH', result['reason'])
            self.assertEqual(state.read_bytes(), before)
            self.assertEqual(result['readback_source']['actual_sha256'], sha(path.read_bytes()))

    def test_recovery_arguments_cannot_mix_with_execution_or_replay(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            base = ['--state-root', str(root), '--recover-key', '2026-11-04-wed',
                    '--readback-receipt', str(root / 'receipt.json'), '--readback-receipt-sha256', '0' * 64]
            for extra in [['--run-root', str(root)], ['--verify-only'], ['--air-date', '2026-11-04'],
                          ['--replay-manifest', str(root / 'manifest.json'), '--replay-manifest-sha256', '0' * 64]]:
                with self.subTest(extra=extra), contextlib.redirect_stderr(io.StringIO()), patch.object(cycle, 'recover_readback') as recover:
                    with self.assertRaises(SystemExit) as error: cycle.main(base + extra)
                    self.assertEqual(error.exception.code, 2); recover.assert_not_called()

    def test_same_name_same_sha_and_packet_reuse_need_no_new_mutations(self):
        with tempfile.TemporaryDirectory() as tmp:
            ready, receipt, trace = external_replay(Path(tmp))
            packet_at = next(i for i, e in enumerate(trace['events']) if e['tool'] == 'google_drive.get_file_metadata' and e['arguments']['fileId'] == PACKET)
            trace['events'] = trace['events'][:packet_at] + trace['events'][-2:]
            receipt['external_mutations'] = 0; change_trace(receipt, trace)
            self.assertEqual(cycle.verify_upload_receipt(ready, receipt)['external_mutations'], 0)

    def worker(self, root):
        return subprocess.Popen([sys.executable, str(TOOLS.parent / 'tests/fixtures/codex55-lane2/process-worker.py'),
                                 str(TOOLS / 'drive-cycle.py'), str(root)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def test_two_different_keys_share_global_writer_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); self.setup_replay(root)
            first = self.worker(root)
            try:
                self.wait_entered(root, first)
                code = ('import importlib.util,json,sys; from pathlib import Path; '
                        's=importlib.util.spec_from_file_location("cycle",sys.argv[1]); '
                        'm=importlib.util.module_from_spec(s); s.loader.exec_module(m); '
                        'print(json.dumps(m.execute_once(Path(sys.argv[2])/"state",'
                        '"ep68-2026-10-30-replay",{},lambda: {"status":"STOPPED"},None)))')
                second = subprocess.run([sys.executable, '-B', '-c', code, str(TOOLS / 'drive-cycle.py'), str(root)],
                                        capture_output=True, text=True, timeout=10)
                self.assertEqual(second.returncode, 0, second.stderr)
                self.assertEqual(json.loads(second.stdout)['status'], 'BUSY')
                self.assertFalse((root / 'state/ep68-2026-10-30-replay.json').exists())
                sibling = root / 'state/ep68-2026-10-30-replay.json'
                sibling.write_text(json.dumps({'status': 'UPLOAD_INTENT_UNKNOWN', 'preparation': {}}))
                recovery = cycle.recover_readback(root / 'state', 'ep68-2026-10-30-replay',
                                                  root / 'upload-receipt.json', '0' * 64)
                self.assertEqual(recovery['status'], 'BUSY')
                self.assertFalse(list((root / 'state').glob('*.readback-*.json')))
                (root / 'release').touch(); output, errors = first.communicate(timeout=10)
                self.assertEqual(first.returncode, 0, errors)
                self.assertEqual(json.loads(output)['status'], 'DONE', json.loads(output).get('reason'))
            finally:
                if first.poll() is None: first.kill(); first.communicate(timeout=10)

    def wait_entered(self, root, process):
        cutoff = time.monotonic() + 10
        while not (root / 'entered').exists():
            if process.poll() is not None: self.fail(process.communicate())
            if time.monotonic() >= cutoff: self.fail('worker did not enter external seam')
            time.sleep(0.01)

    def test_two_real_processes_compete_one_external_intent_then_done_reuse(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); self.setup_replay(root)
            first = self.worker(root)
            try:
                self.wait_entered(root, first)
                inode = (root / 'state/2026-11-04-wed.lock').stat().st_ino
                second = self.worker(root); output, errors = second.communicate(timeout=10)
                self.assertEqual(second.returncode, 0, errors)
                self.assertEqual(json.loads(output)['status'], 'BUSY')
                (root / 'release').touch()
                output, errors = first.communicate(timeout=10)
                self.assertEqual(first.returncode, 0, errors)
                self.assertEqual(json.loads(output)['status'], 'DONE', json.loads(output).get('reason'))
                third = self.worker(root); output, errors = third.communicate(timeout=10)
                self.assertEqual(third.returncode, 0, errors)
                self.assertEqual(json.loads(output)['status'], 'ALREADY_DONE')
                self.assertEqual((root / 'state/2026-11-04-wed.lock').stat().st_ino, inode)
                events = [json.loads(line)['event'] for line in (root / 'external-intents.jsonl').read_text().splitlines()]
                self.assertEqual(events, ['prepare', 'model-start-intent-and-external-replay'])
                print('PROCESS_RECEIPT ' + json.dumps({'scope': 'SYNTHETIC_EXTERNAL_REPLAY',
                    'pids': [first.pid, second.pid, third.pid], 'statuses': ['DONE', 'BUSY', 'ALREADY_DONE'],
                    'lock_inode': inode, 'prepare_intents': 1, 'model_start_intents': 1}), flush=True)
            finally:
                if first.poll() is None: first.kill(); first.communicate(timeout=10)

    def test_killed_process_keeps_unknown_intent_restart_never_reuploads_then_readback(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); _, _, _, path = self.setup_replay(root)
            first = self.worker(root)
            try:
                self.wait_entered(root, first)
                inode = (root / 'state/2026-11-04-wed.lock').stat().st_ino
                first.kill(); first.communicate(timeout=10)
                state = root / 'state/2026-11-04-wed.json'; unknown = state.read_bytes()
                self.assertEqual(json.loads(unknown)['status'], 'UPLOAD_INTENT_UNKNOWN')
                second = self.worker(root); output, errors = second.communicate(timeout=10)
                self.assertEqual(second.returncode, 0, errors)
                self.assertEqual(json.loads(output)['status'], 'ALREADY_STOPPED')
                self.assertEqual(state.read_bytes(), unknown)
                self.assertEqual(self.recover(root, path)['status'], 'DONE')
                self.assertEqual((root / 'state/2026-11-04-wed.lock').stat().st_ino, inode)
                self.assertEqual(len((root / 'external-intents.jsonl').read_text().splitlines()), 2)
                print('PROCESS_RECEIPT ' + json.dumps({'scope': 'SYNTHETIC_EXTERNAL_REPLAY',
                    'pids': [first.pid, second.pid], 'killed_returncode': first.returncode,
                    'restart_status': 'ALREADY_STOPPED', 'readback_status': 'DONE', 'lock_inode': inode,
                    'prepare_intents': 1, 'model_start_intents': 1, 'new_readback_mutations': 0}), flush=True)
            finally:
                if first.poll() is None: first.kill(); first.communicate(timeout=10)


if __name__ == '__main__': unittest.main(verbosity=2)
