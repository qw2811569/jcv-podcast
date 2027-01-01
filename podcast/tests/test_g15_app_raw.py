"""G15 real scanner main, with synthetic official transport data only.

No network, models, or production state. Source parsers have separate regressions;
this exercises the new raw branch and proves old Q1 / mutation calls stay at zero.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from datetime import date, timedelta
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location('g15_scan', ROOT/'podcast/tools/scan_biaotai.py')
SCAN = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SCAN)
sha = lambda b: hashlib.sha256(b).hexdigest()

class AppRawTest(unittest.TestCase):
    def test_real_main_writes_raw_only_reuses_exact_receipt_and_refuses_calendar_drift(self):
        self.check_raw(prior_published=True)

    def test_no_publication_is_also_unresolved_not_silent_new(self):
        self.check_raw(prior_published=False)

    def check_raw(self, prior_published):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp); root = repo/'podcast'; tools = root/'tools'
            (tools/'lib').mkdir(parents=True); (root/'ep70').mkdir(); (root/'data').mkdir()
            shutil.copy(ROOT/'podcast/tools/scan_biaotai.py', tools/'scan_biaotai.py')
            shutil.copy(ROOT/'podcast/data/official-empty-means-zero-fields.json', root/'data/official-empty-means-zero-fields.json')
            for name in ('friday-release-route.mjs', 'workspace-roots.mjs', 'sha256.mjs'):
                shutil.copy(ROOT/'podcast/tools/lib'/name, tools/'lib'/name)
            config = b'{"recordingNotionWriter":"claude-app"}'
            (repo/'.podcast-local.json').write_bytes(config)
            entry = {'episode':70,'air_date':'2026-11-06','slot_type':'fri','status':'in_production'}
            registry = {'active_episode':'ep70','episodes':{'ep70':entry}}
            (root/'episode-registry.json').write_text(json.dumps(registry))
            route = {'schema':'friday-release-route/v1','episode':'ep70','air_date':'2026-11-06','route':'app-owner-ruled',
                     'adoption':'R075/G15-2026-11-02','producer':'post-close-trigger','declared_at':'2026-11-06T08:30:00Z',
                     'registry_identity':{k:entry[k] for k in ('episode','air_date','slot_type')},
                     'configuration_scope':'route-fields/v1','configuration_sha256':sha(config)}
            (root/'ep70/friday-release-route.json').write_text(json.dumps(route))
            # Calendar parser is tested through real prepareResearchMainlineCalendar
            # in friday-release-route.test.mjs; this seam binds its raw bytes.
            calendar = b'{"synthetic_calendar_bytes":true}'
            calendar_path = root/'ep70/research-mainline-trading-calendar-2026-11-06.json'
            calendar_path.write_bytes(calendar)
            history = tools/'history.json'; history.write_text(json.dumps({'schema_version':1,'weeks':[],'called_in':{}}))
            # A previous R075 publication has no legacy selection scan. The
            # legacy loader really rejects it; raw material must never load it.
            if prior_published:
                (root/'ep68').mkdir()
                (root/'ep68/published-calls.json').write_text(json.dumps({
                    'episode':'EP68','published_at':'2026-10-30T21:00:00+08:00','calls':[]}))
                with self.assertRaisesRegex(SCAN.DataAbort, 'source scan'):
                    SCAN.load_published_call_ledger(root, selection_week_end=date(2026,11,6))
            policy = ROOT/'podcast/data/biaotai-policy-q34-r6-2026-08-09.json'
            args = argparse.Namespace(episode=70, week_start=date(2026,11,2), week_end=date(2026,11,6), price_start=date(2026,10,30),
                company_profile_replay=None, company_profile_replay_intake_sha256=None, output_dir=None, app_raw=True,
                app_calendar_sha256=sha(calendar), selection_preflight=None, policy=policy,
                selection_policy=ROOT/'podcast/data/biaotai-selection-policy-a2-r1-2026-08-15.json',
                episode_registry=root/'episode-registry.json', episode_types=ROOT/'podcast/tools/episode-types.json',
                policy_ledger=tools/'ledger.jsonl', cache_dir=repo/'cache', refresh=False, history=history,
                verified_closure_last_session=None, no_history_write=False, no_policy_ledger_write=False)
            days=[]; d=date(2026,10,1)
            while d<=args.week_end:
                if d.weekday()<5: days.append(d)
                d+=timedelta(days=1)
            prices={d:{'上市':{'2330':{'close':100.0,'high':100.0,'shares':1e7,'turnover':1e9}},'上櫃':{}} for d in days}
            calendar_result={'market_as_of_date':'2026-11-06','snapshot_sha256':'a'*64}
            class Transport:
                def __init__(self,*a,**k): self.sources={'synthetic':{'cache':'synthetic.json','sha256':'a'*64,'url':'https://example.invalid/synthetic'}}
            def forbidden(*a,**k): raise AssertionError('old Q1 / ledger / history writer must never run')
            patches = [patch.object(SCAN,'__file__',str(tools/'scan_biaotai.py')),patch.object(SCAN,'parse_args',return_value=args),
                patch.object(SCAN,'OfficialFetcher',Transport),patch.object(SCAN,'fetch_price_history',return_value=(prices,calendar_result)),
                patch.object(SCAN,'fetch_flow_day',return_value={'上市':{'2330':{'foreign_lots':100,'trust_lots':100}},'上櫃':{}}),
                patch.object(SCAN,'fetch_benchmarks',return_value={m:{'start':1000,'end':1010,'return_pct':1} for m in ('上市','上櫃')}),
                patch.object(SCAN,'fetch_company_maps',return_value={'上市':{'2330':{'name':'synthetic','industry_code':'24','issued_common_shares':1e9}},'上櫃':{}}),
                patch.object(SCAN,'fetch_corporate_actions',return_value=({}, {}, {'tpex_covers_window':True})),
                patch.object(SCAN,'validate_seat_policy_adoption',side_effect=forbidden),
                patch.object(SCAN,'latest_prior_published_q2_baseline',side_effect=forbidden),
                patch.object(SCAN,'q2_entry_baseline_for_ledger_week',side_effect=forbidden),
                patch.object(SCAN,'select_quadrants_1_2',side_effect=forbidden),patch.object(SCAN,'append_policy_week_record',side_effect=forbidden),
                patch.object(SCAN,'atomic_write_json',side_effect=forbidden)]
            from contextlib import ExitStack
            with ExitStack() as stack:
                for p in patches: stack.enter_context(p)
                self.assertEqual(SCAN.main(),0)
                output=root/'ep70/biaotai-raw-scan.json'; raw=output.read_bytes(); payload=json.loads(raw)
                self.assertEqual(payload['authority'],'raw_material_only')
                self.assertEqual(payload['evidence'][0]['source_dates']['week_end'],'2026-11-06(Fri)')
                self.assertNotIn('selection_preflight',payload)
                self.assertFalse((root/'ep70/biaotai-scan.json').exists())
                self.assertFalse(args.policy_ledger.exists())
                self.assertEqual(payload['validation']['published_call_provenance_operation'],'skipped')
                for row in payload['evidence']:
                    self.assertEqual(row['gates']['quadrant_1_2']['entry_class'],'UNRESOLVED_APP_RAW')
                    self.assertIsNone(row['gates']['quadrant_1_2']['trigger'])
                    self.assertIsNone(row['gates']['quadrant_1_2']['q2_entry_gate'])
                    self.assertIsNone(row['gates']['quadrant_1_2']['authoritative_price_stage_gate_pass'])
                    self.assertIsNone(row['gates']['base_trigger'])
                    self.assertIsNone(row['status']['trigger'])
                    self.assertIsNone(row['status']['exit_reasons'])
                self.assertEqual(SCAN.main(),0)
                self.assertEqual(output.read_bytes(),raw)
                output.write_text(json.dumps({**payload, 'evidence': [{'tampered_value': 999}]}))
                with self.assertRaisesRegex(SCAN.DataAbort,'COMPLETION_BINDING_INVALID'): SCAN.main()
                output.write_bytes(raw)
                calendar_path.write_bytes(b'changed')
                with self.assertRaisesRegex(SCAN.DataAbort,'calendar SHA mismatch'): SCAN.main()
