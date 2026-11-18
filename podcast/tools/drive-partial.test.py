"""Synthetic offline collector → wait → builder → controller; never uploads to Drive."""
import sys
sys.dont_write_bytecode = True
import contextlib, datetime, importlib.util, io, json, subprocess, tempfile, unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('route_fixture', Path(__file__).with_name('drive-agent-route.test.py'))
route = importlib.util.module_from_spec(spec); spec.loader.exec_module(route)
cycle, wait = route.cycle, route.wait


def exercise(root, slot, fault):
    episode, date = ('ep73','2026-11-18') if slot == 'wed' else ('ep74','2026-11-20')
    route.source_tree(root, episode, date, slot)
    brief_path = root/f'{episode}/cowork/brief.research.json'
    missing = []
    if fault == 'brief':
        brief_path.unlink(); missing.append(f'{episode}/cowork/brief.research.json')
    elif fault == 'raw':
        brief = json.loads(brief_path.read_text())
        relative = f'{episode}/missing-research.json'
        brief['required_inputs'].append({'path':relative,'bytes':1,'sha256':route.sha(b'x')})
        brief_path.write_text(json.dumps(brief)); missing.append(relative)
    elif fault == 'method':
        (root/'methods/method/app-card-rules.md').unlink(); missing.append('app-card-rules.md')
    clock, reads, seen = [0], [], []
    state = root/'state'
    history = cycle.feed_status.FeedStatus(state, date=date, slot=slot)
    # Identity/network seams are fixtures. The production main environment guard has its own test.
    history.run('environment', lambda: {'status':'OK'})

    def runner(command, **kwargs):
        if command[1].endswith('read-drive-formal-inputs.mjs'):
            reads.append(clock[0])
            snapshot = route.collect_local(root, {'episode':'auto','air_date':date,'slot':slot})
            Path(command[command.index('--out')+1]).write_text(json.dumps(snapshot))
            return subprocess.CompletedProcess(command, 0, b'OFFLINE_METADATA_AND_BRIDGE_FIXTURE', b'')
        return subprocess.run(command, **kwargs)

    def prepare():
        args = ['--bridge-exec', str(root/'unused-bridge'), '--root', str(root/'runs'),
                '--method-root',str(root/'methods'),'--episode','auto','--air-date',date,'--slot',slot,
                '--feed-status-root',str(state)]
        with contextlib.redirect_stdout(io.StringIO()):
            rc = wait.main(args, wall_now=datetime.datetime.fromisoformat(date+'T15:35:00+08:00'),
                           now=lambda:clock[0], sleep=lambda delay:clock.__setitem__(0,clock[0]+delay), runner=runner)
        run = next((root/'runs').glob('*/ready.json' if rc == 0 else '*/stopped.json'))
        pointer = json.loads(run.read_text())
        if rc: raise AssertionError(pointer)
        return pointer

    def upload(ready):
        manifest = json.loads(Path(ready['manifest']).read_text())
        assert manifest['files'][-1]['publish_last']
        note = next(row for row in manifest['files'] if row['source']=='generated routing note')
        text = Path(note['local_path']).read_text()
        first = text.split('## 本集固定單元')[0]
        for gap in missing: assert gap in first, gap
        for gap in manifest['card_materials_gaps']: assert gap in first, gap
        assert manifest['research_ready'] is False
        status = next(row for row in manifest['files'] if row['file_name']=='feed-status.json')
        projected = json.loads(Path(status['local_path']).read_text())
        assert projected['attempts'][-1]['phase']=='upload' and projected['attempts'][-1]['unknown_write']
        seen.append(ready)
        return {'status':'DONE','episode':episode,'external_mutations':0,'proof':'OFFLINE_UPLOADER_FIXTURE_ONLY'}

    # The complete remote method listing/raw download is a fixture; do not call NativeDrive.
    original_preflight = cycle.preflight_upload
    def preflight(ready):
        manifest = json.loads(Path(ready['manifest']).read_text())
        with route.offline_methods(cycle, ready, {row['file_name']:'fixture-'+str(i)
                                    for i,row in enumerate(manifest['method_candidates'])}):
            return original_preflight(ready)
    from unittest.mock import patch
    with patch.object(cycle, 'preflight_upload', preflight):
        result = cycle.execute_once(state, date+'-'+slot, {'date':date,'slot':slot}, prepare, upload)
    assert result['status']=='DONE', result
    assert len(seen)==1
    ledger = json.loads((state/'inbox/feed-status.json').read_text())
    assert {'environment','collect','prepare','method_preflight','upload'} <= {a['phase'] for a in ledger['attempts']}
    assert len([a for a in ledger['attempts'] if a['phase']=='collect' and a['result']=='OK'])==len(reads)
    assert ledger['attempts'][-1]['result']=='DONE'
    expected_cutoff = 3300 if slot=='wed' else 1500
    if fault in {'brief','raw'}:
        assert reads==list(range(0,expected_cutoff,300)), reads
        assert clock[0]==expected_cutoff
    else: assert reads==[0], reads
    return result, ledger, reads


class PartialFlowTest(unittest.TestCase):
    def test_each_slot_delivers_available_originals_and_keeps_every_attempt(self):
        for slot in ('wed','fri'):
            for fault in ('brief','raw','card','method'):
                with self.subTest(slot=slot,fault=fault), tempfile.TemporaryDirectory() as tmp:
                    exercise(Path(tmp), slot, fault)

    def test_registry_identity_and_bound_sha_drift_still_reject(self):
        for slot,date,episode in [('wed','2026-11-18','ep73'),('fri','2026-11-20','ep74')]:
            with tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);route.source_tree(root,episode,date,slot)
                for request in ({'episode':'ep999','air_date':date,'slot':slot},
                                {'episode':episode,'air_date':'2026-11-17','slot':slot}):
                    with self.assertRaisesRegex(ValueError,'REGISTRY_TARGET_MISSING|REGISTRY_DATE_OR_SLOT_MISMATCH'):
                        route.collect_local(root,request)
                (root/f'{episode}/editorial-intake-sources/research/research-news.json').write_bytes(b'changed')
                with self.assertRaisesRegex(ValueError,'SOURCE_REFERENCE_BINDING_MISMATCH'):
                    route.collect_local(root,{'episode':episode,'air_date':date,'slot':slot})


if __name__ == '__main__': unittest.main()
