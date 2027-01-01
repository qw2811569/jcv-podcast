import sys
sys.dont_write_bytecode = True
import base64, hashlib, importlib.util, io, json, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
spec = importlib.util.spec_from_file_location('reader', Path(__file__).with_name('formal-reader.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
sha = lambda raw: hashlib.sha256(raw).hexdigest()

class ReaderTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.addCleanup(patch.stopall)
        patch.object(m, 'ROOT', self.root).start()
        patch.object(m.urllib.request, 'urlopen', side_effect=lambda req, **kw: io.BytesIO(m.IDENTITY[req.full_url.split('/v1/')[1]].encode())).start()
        self.registry = {'active_episode':'ep69','episodes':{'ep69':{'episode':69,'air_date':'2026-11-04','slot_type':'wed','status':'in_production'}}}
        self.write('episode-registry.json', json.dumps(self.registry).encode())
        self.write('ep69/cowork/brief.research.json', b'{}')
        self.anchors = [self.pin('episode-registry.json'), self.pin('ep69/cowork/brief.research.json')]
    def write(self, path, raw):
        p = self.root/path; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(raw)
    def pin(self, path):
        raw = (self.root/path).read_bytes(); return {'path':path,'bytes':len(raw),'sha256':sha(raw)}
    def test_jp54_ep73_wednesday_missing_brief_collects_available_originals(self):
        self.registry = {'active_episode':'ep73','episodes':{'ep73':{'episode':73,'air_date':'2026-11-18','slot_type':'wed','status':'in_production'}}}
        self.write('episode-registry.json', json.dumps(self.registry).encode())
        self.write('ep73/holdings-source.md', '測試原件，不含真交易。'.encode())
        value = m.collect({'episode':'ep73','air_date':'2026-11-18','slot':'wed'})
        self.assertIn('ep73/cowork/brief.research.json:missing', value['gaps'])
        row = next(row for row in value['files'] if row['path']=='ep73/holdings-source.md')
        self.assertEqual(base64.b64decode(row['base64']), (self.root/row['path']).read_bytes())

    def test_wednesday_missing_brief_keeps_other_material(self):
        brief = 'ep69/cowork/brief.research.json'
        (self.root/brief).unlink()
        self.write('ep69/holdings-source.md', '本人持倉原件。'.encode())
        value = m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})
        self.assertIn(brief+':missing', value['gaps'])
        self.assertIn('ep69/holdings-source.md', [r['path'] for r in value['files']])

    def test_friday_missing_brief_remains_an_explicit_material_gap(self):
        self.registry['episodes']['ep69'].update(air_date='2026-11-06',slot_type='fri')
        self.write('episode-registry.json',json.dumps(self.registry).encode())
        (self.root/'ep69/cowork/brief.research.json').unlink()
        value=m.collect({'episode':'ep69','air_date':'2026-11-06','slot':'fri'})
        self.assertIn('ep69/cowork/brief.research.json:missing',value['gaps'])

    def test_jp74_friday_card_plan_omits_retired_roots_but_keeps_real_gaps(self):
        self.registry['episodes']['ep69'].update(air_date='2026-11-06', slot_type='fri')
        self.registry['episodes']['ep67'] = {'episode':67, 'air_date':'2026-10-30', 'slot_type':'fri', 'status':'published'}
        self.write('episode-registry.json', json.dumps(self.registry).encode())
        snapshot = m.collect({'episode':'ep69', 'air_date':'2026-11-06', 'slot':'fri'})
        self.assertIn('ep69/published-calls.json:missing', snapshot['card_gaps'])
        retired = {f'{ep}/{name}' for ep in ('ep69', 'ep67')
                   for name in ('reveal-scan-contract.json', 'reveal-daily.json', 'verdicts.computed.json')}
        self.assertEqual([g for g in snapshot['card_gaps'] + snapshot['gaps'] if g.split(':')[0] in retired], [])
        self.assertFalse(retired.intersection(snapshot['card_plan_paths']))

    def test_present_producer_brief_over_cap_or_unreadable_still_fails(self):
        brief = 'ep69/cowork/brief.research.json'
        self.write(brief, b' '*1025)
        with patch.object(m, 'MAX_FILE', 1024), self.assertRaisesRegex(ValueError, 'SOURCE_CAPACITY_EXCEEDED: '+brief):
            m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})
        self.write(brief, b'{}')
        original = Path.open
        def read(path, *args, **kwargs):
            if path == self.root/brief: raise PermissionError('unreadable '+brief)
            return original(path, *args, **kwargs)
        with patch.object(Path, 'open', read), self.assertRaisesRegex(PermissionError, 'unreadable '+brief):
            m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})
    def test_over_old_limits_and_exact_chunk_reassembly(self):
        raw = b'z'*(5*1024*1024+17)
        for i in range(5): self.write('ep69/editorial-intake-sources/r%d.json'%i, raw)
        snapshot = m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})
        self.assertGreater(sum(r['bytes'] for r in snapshot['files']), 24*1024*1024)
        self.assertFalse(any(':capacity' in gap for gap in snapshot['gaps']))
        plan = m.transport_plan(snapshot); self.assertNotIn('base64', plan['files'][0])
        pin = self.pin('ep69/editorial-intake-sources/r0.json')
        rows = [{**pin,'offset':o,'length':min(m.CHUNK_BYTES,len(raw)-o)} for o in range(0,len(raw),m.CHUNK_BYTES)]
        value = m.read_source_batch({'anchors':self.anchors,'rows':rows})
        self.assertEqual(b''.join(base64.b64decode(r['base64']) for r in value['chunks']),raw)
        self.assertEqual(m.read_source_batch({'anchors':self.anchors,'rows':[pin],'verify_only':True})['verified'],[pin['path']])
    def test_selected_transcript_provenance_originals_are_collected_and_bound(self):
        raw=b'actual transcript'; self.write('ep67/actual.md',raw)
        self.write('ep67/published-audio-source.json',b'{"source":"RSS"}')
        self.write('ep67/transcript-receipt.json',json.dumps({'episode_inputs':[self.pin('ep67/published-audio-source.json')]}).encode())
        selection={'episode':'ep67','review_status':'asr_draft','selected':self.pin('ep67/actual.md'),
                   'provenance':{'transcript_receipt':self.pin('ep67/transcript-receipt.json')}}
        self.write('ep67/transcript-selection.g1.json',json.dumps(selection).encode())
        self.write('ep67/transcript-authority.json',json.dumps({'episode':'ep67','generation':1,'selection':self.pin('ep67/transcript-selection.g1.json')}).encode())
        self.registry['episodes']['ep69']['previous_published_episode']='ep67'
        self.registry['episodes']['ep67']={'episode':67,'air_date':'2026-10-28','slot_type':'wed','status':'published'}
        self.write('episode-registry.json',json.dumps(self.registry).encode())
        snapshot=m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})
        names={r['path'] for r in snapshot['files']}
        self.assertTrue({'ep67/transcript-receipt.json','ep67/published-audio-source.json'}<=names)
        self.write('ep67/published-audio-source.json',b'changed')
        with self.assertRaisesRegex(ValueError,'SOURCE_REFERENCE_BINDING_MISMATCH: ep67/published-audio-source.json'):
            m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})

    def test_drift_after_first_batch_and_anchor_drift_fail(self):
        self.write('ep69/a.json',b'original'); pin=self.pin('ep69/a.json')
        request={'anchors':self.anchors,'rows':[{**pin,'offset':0,'length':pin['bytes']}]}
        m.read_source_batch(request); self.write(pin['path'],b'changed!')
        with self.assertRaisesRegex(ValueError,'SOURCE_CHANGED_DURING_READ: ep69/a.json'): m.read_source_batch(request)
        self.write(pin['path'],b'original'); self.write('episode-registry.json',b'changed')
        with self.assertRaisesRegex(ValueError,'SOURCE_CHANGED_DURING_READ: episode-registry.json'): m.read_source_batch(request)
    def test_missing_required_and_over_limit_are_named_failures(self):
        self.write('ep69/cowork/brief.research.json',json.dumps({'required_inputs':[{'path':'ep69/missing.json','bytes':1,'sha256':sha(b'x')}]}).encode())
        value = m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})
        self.assertIn('ep69/missing.json:missing', value['gaps'])
        self.write('ep69/cowork/brief.research.json',b'{}')
        self.write('ep69/editorial-intake-sources/large.json',b'x'*1025)
        with patch.object(m,'MAX_FILE',1024):
            snapshot=m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})
        self.assertIn('ep69/editorial-intake-sources/large.json:capacity',snapshot['gaps'])
        self.write('ep69/cowork/brief.research.json',json.dumps({'required_inputs':[self.pin('ep69/editorial-intake-sources/large.json')]}).encode())
        with patch.object(m,'MAX_FILE',1024), self.assertRaisesRegex(ValueError,'SOURCE_CAPACITY_EXCEEDED: ep69/editorial-intake-sources/large.json'):
            m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})
    def test_optional_globs_and_brief_context_cannot_starve_required_transcript(self):
        self.write('ep67/actual.md',b't'*400)
        selection={'episode':'ep67','review_status':'asr_draft','selected':self.pin('ep67/actual.md')}
        self.write('ep67/transcript-selection.g1.json',json.dumps(selection).encode())
        self.write('ep67/transcript-authority.json',json.dumps({'episode':'ep67','generation':1,'selection':self.pin('ep67/transcript-selection.g1.json')}).encode())
        self.registry['episodes']['ep69']['previous_published_episode']='ep67'
        self.registry['episodes']['ep67']={'episode':67,'air_date':'2026-10-28','slot_type':'wed','status':'published'}
        self.write('episode-registry.json',json.dumps(self.registry).encode())
        self.write('ep69/editorial-intake-sources/optional.json',b'o'*600)
        self.write('ep69/context.json',b'c'*600)
        self.write('ep69/cowork/brief.research.json',json.dumps({'context':{'path':'ep69/context.json'}}).encode())
        required=['episode-registry.json','ep69/cowork/brief.research.json','ep67/transcript-authority.json',
                  'ep67/transcript-selection.g1.json','ep67/actual.md']
        budget=sum((self.root/p).stat().st_size for p in required)
        with patch.object(m,'MAX_TOTAL',budget),patch.object(m,'MAX_FILES',len(required)):
            snapshot=m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})
        self.assertTrue(set(required)<={r['path'] for r in snapshot['files']})
        for relative in ['ep69/editorial-intake-sources/optional.json','ep69/context.json']:
            self.assertIn(relative+':capacity',snapshot['gaps'])
        for field,bound in [('MAX_TOTAL',budget-1),('MAX_FILES',len(required)-1)]:
            with patch.object(m,field,bound),self.assertRaisesRegex(ValueError,'SOURCE_CAPACITY_EXCEEDED: ep67/actual.md'):
                m.collect({'episode':'ep69','air_date':'2026-11-04','slot':'wed'})

    def test_oversized_batch_escape_and_symlink_rejected(self):
        self.write('ep69/a.json',b'abc'); pin=self.pin('ep69/a.json')
        row={**pin,'offset':0,'length':3}
        for bad in [{**row,'path':'../a.json'},{**row,'offset':-1},{**row,'length':m.CHUNK_BYTES+1}]:
            with self.assertRaises(ValueError): m.read_source_batch({'anchors':self.anchors,'rows':[bad]})
        with self.assertRaisesRegex(ValueError,'SOURCE_BATCH_BYTES_LIMIT'): m.read_source_batch({'anchors':self.anchors,'rows':[row]*101})
        (self.root/'ep69/link.json').symlink_to(self.root/'ep69/a.json')
        with self.assertRaisesRegex(ValueError,'SOURCE_REQUIRED_SYMLINK'): m.read_source_batch({'anchors':self.anchors,'rows':[{**row,'path':'ep69/link.json'}]})

    def test_jp122_mac_local_published_raises_own_code_and_preserves_other_checks(self):
        fake_root = self.root
        with patch.object(m, 'source_context', return_value=({'kind': m.MAC_LOCAL}, fake_root)), \
                patch.object(m, 'open_original', side_effect=lambda root, path, mac_local: path.open('rb')):
            # published -> EPISODE_ALREADY_PUBLISHED and on_episode binds the episode
            reg = {'active_episode': 'ep86', 'episodes': {
                'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'published'}}}
            self.write('episode-registry.json', json.dumps(reg).encode())
            seen = []
            with self.assertRaisesRegex(ValueError, '^EPISODE_ALREADY_PUBLISHED$'):
                m.collect({'episode': 'ep86', 'air_date': '2027-01-01', 'slot': 'fri'},
                          mac_local=True, on_episode=seen.append)
            self.assertEqual(seen, ['ep86'])
            # mac_stage carries the bound episode so feed 2 does not mistake it for SECOND_FEED_EPISODE_CHANGED
            stage = m.mac_stage('plan', {'episode': 'ep86', 'air_date': '2027-01-01', 'slot': 'fri', 'require_active': True})
            self.assertEqual((stage['error']['reason'], stage['error']['episode']), ('EPISODE_ALREADY_PUBLISHED', 'ep86'))
            # other statuses -> CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED
            for bad_status in ('planned', 'cancelled', 'unknown', None):
                reg['episodes']['ep86']['status'] = bad_status
                self.write('episode-registry.json', json.dumps(reg).encode())
                with self.assertRaisesRegex(ValueError, '^CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED$'):
                    m.collect({'episode': 'ep86', 'air_date': '2027-01-01', 'slot': 'fri'}, mac_local=True)
            # published with mismatched episode number -> REGISTRY_EPISODE_NUMBER_MISMATCH
            reg['episodes']['ep86'].update(status='published', episode=9999)
            self.write('episode-registry.json', json.dumps(reg).encode())
            with self.assertRaisesRegex(ValueError, '^REGISTRY_EPISODE_NUMBER_MISMATCH$'):
                m.collect({'episode': 'ep86', 'air_date': '2027-01-01', 'slot': 'fri'}, mac_local=True)
            # wrong air date -> REGISTRY_DATE_OR_SLOT_MISMATCH
            reg['episodes']['ep86'].update(status='published', episode=86)
            self.write('episode-registry.json', json.dumps(reg).encode())
            with self.assertRaisesRegex(ValueError, '^REGISTRY_DATE_OR_SLOT_MISMATCH$'):
                m.collect({'episode': 'ep86', 'air_date': '2027-01-08', 'slot': 'fri'}, mac_local=True)

    def test_jp136_no_trading_week_keeps_receipt_and_skips_scorecard_plan(self):
        self.registry = {'active_episode': 'ep90', 'episodes': {
            'ep90': {'episode': 90, 'air_date': '2027-02-10', 'slot_type': 'wed', 'status': 'in_production'}}}
        self.write('episode-registry.json', json.dumps(self.registry).encode())
        self.write('ep90/cowork/brief.research.json', b'{}')
        receipt = {'episode': 'ep90', 'status': 'NO_TRADING_WEEK',
                   'window': {'nominal_tuesday': '2027-02-09', 'week_start': '2027-02-01', 'end': '2027-02-01'}}
        self.write('ep90/weekly-scorecard-delivery.json', json.dumps(receipt).encode())
        self.write('ep90/deliverables.json', json.dumps({'artifacts': {
            'weekly_scorecard': '每週對帳單/EP90-每週對帳單-{window_end}.jpg',
            'sector_board': '本週族群榜/EP90-本週族群榜-2027-02-01.jpg',
        }}).encode())
        snap = m.collect({'episode': 'ep90', 'air_date': '2027-02-10', 'slot': 'wed'})
        self.assertIn('ep90/weekly-scorecard-delivery.json', snap['card_plan_paths'])
        self.assertNotIn('ep90/weekly-scorecard-2027-02-01-data.json', snap['card_plan_paths'])
        self.assertNotIn('ep90/weekly-scorecard-2027-02-01-data.csv', snap['card_plan_paths'])
        self.assertNotIn('ep90/每週對帳單/EP90-每週對帳單-2027-02-01.jpg', snap['card_plan_paths'])
        self.assertIn('ep90/本週族群榜/EP90-本週族群榜-2027-02-01.jpg', snap['card_plan_paths'])
        # Normal (non-NO_TRADING_WEEK) receipt still plans scorecard data/template;
        # episode and nominal_tuesday validation lives in JS scorecard-window.mjs.
        receipt = {'episode': 'ep90', 'status': 'CARD_READY',
                   'window': {'nominal_tuesday': '2027-02-09', 'week_start': '2027-02-01', 'end': '2027-02-01'}}
        self.write('ep90/weekly-scorecard-delivery.json', json.dumps(receipt).encode())
        snap_normal = m.collect({'episode': 'ep90', 'air_date': '2027-02-10', 'slot': 'wed'})
        self.assertIn('ep90/weekly-scorecard-2027-02-01-data.json', snap_normal['card_plan_paths'])
        self.assertIn('ep90/每週對帳單/EP90-每週對帳單-2027-02-01.jpg', snap_normal['card_plan_paths'])

if __name__=='__main__':unittest.main()
