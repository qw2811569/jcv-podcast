"""R065 seat ranking: preserve the frozen pools, history and existing gates."""
import copy
import math
import importlib.util
import unittest
from datetime import date
from pathlib import Path
from test_scan_biaotai_quadrants import SCAN, POLICY, SELECTION_POLICY, evidence_row

ROOT = Path(__file__).resolve().parents[1]


def row(code, distance, *, selling=True, ret=0, excess=0, strength=1000):
    r = evidence_row(code, foreign_lots=-strength if selling else strength,
        trust_lots=-strength if selling else strength, recent2_foreign_lots=-200 if selling else 200,
        recent2_trust_lots=-200 if selling else 200, raw_return_pct=ret,
        excess_pct_points=excess, industry_code='01')
    r['price'] = {'end_close': None if distance is None else 100 + distance, 'ma20': 100}
    return r


class R065Tests(unittest.TestCase):
    def setUp(self):
        self.policy, self.sha = SCAN.load_policy(ROOT / 'data/biaotai-policy-q34-r7-2026-10-11.json')

    def test_effective_episode_and_date_cannot_be_bypassed(self):
        self.assertEqual(SCAN.policy_path_for_episode(62), SCAN.DEFAULT_POLICY_PATH)
        self.assertEqual(SCAN.policy_path_for_episode(64).name, 'biaotai-policy-q34-r7-2026-10-11.json')
        SCAN.validate_seat_policy_adoption(self.policy, 64, date(2026, 10, 16))
        SCAN.validate_seat_policy_adoption({"policy_version":"historical-policy"}, 42, date(2026, 7, 31))
        for ep, day, p in [(62, date(2026,10,9), self.policy), (64,date(2026,10,16), POLICY), (64,date(2026,10,9), self.policy)]:
            with self.assertRaises(SCAN.DataAbort):
                SCAN.validate_seat_policy_adoption(p, ep, day)

    def test_q3_direction_priority_then_distance_and_refill(self):
        pool = [row('1001', 0.1, ret=1, strength=5000), row('1002', 4, ret=-1, excess=-1),
                row('1003', 0.5, ret=-1, excess=0), row('1004', -0.2, ret=-1, excess=-1)]
        selected, _, audit = SCAN.select_quadrants_3_4(pool, policy=self.policy, published_calls=[], selection_week_end=date(2026,10,16))
        self.assertEqual([x['stock_id'] for x in selected['flow_out']], ['1004','1003'])
        self.assertEqual([x['stock_id'] for x in audit['legacy_eligible_rankings']['flow_out']], ['1001','1002','1003','1004'])
        selected, _, _ = SCAN.select_quadrants_3_4(pool[:2], policy=self.policy, published_calls=[], selection_week_end=date(2026,10,16))
        self.assertEqual([x['stock_id'] for x in selected['flow_out']], ['1002','1001'])

    def test_q4_ma20_and_cooldown_do_not_change_eligibility(self):
        pool = [row('1001', 0.01, selling=False), row('1002', 2, selling=False), row('1003', -0.1, selling=False)]
        for r in pool:
            r['metrics']['trust_lots'] = -1000
            r['metrics']['recent2_trust_lots'] = -200
        calls = [{'stock_id':'1001','quadrant':4,'call_id':'EP62-1001','selection_week_end':'2026-10-09'}]
        selected, _, audit = SCAN.select_quadrants_3_4(pool, policy=self.policy, published_calls=calls, selection_week_end=date(2026,10,16))
        self.assertEqual([x['stock_id'] for x in selected['divergence']], ['1003','1002'])
        self.assertEqual(audit['cooldown_exclusions'][0]['stock_id'], '1001')

    def test_q2_full_pool_includes_former_capacity_overflow_q1_unchanged(self):
        pool = []
        for i, distance in enumerate([8,5,0.1,None],1):
            r = row(f'100{i}', distance, selling=False)
            r['status'].update(trigger=True, label='fixture', previous_total_buy_lots=0,trigger_streak_weeks=1)
            r['metrics'].update(display_bucket='expressed',display_score=10-i,raw_lane_score=10-i,q_weaker_side_over_adv=1,persistence=1,weak_ntd=10000000)
            pool.append(r)
        selected, _, audit = SCAN.select_quadrants_1_2(pool, selection_policy=SELECTION_POLICY, public_policy=self.policy)
        self.assertEqual([r['stock_id'] for r in selected['expressed']], ['1003','1002'])
        self.assertEqual([r['stock_id'] for r in audit['legacy_q2_ranked_candidates']], ['1001','1002','1003','1004'])

    def test_missing_invalid_distance_last_and_ties_keep_original_order(self):
        pool=[row('1003',1),row('1002',-1),row('1001',None)]
        pool.append(row('1004',0));pool[-1]['price']['ma20']=0
        pool.append(row('1005',0));pool[-1]['price']['end_close']=math.inf
        self.assertEqual([r['stock_id'] for r in SCAN.rank_public_seats(pool, 4)], ['1003','1002','1001','1004','1005'])

    def test_snapshot_binds_new_ranking_policy_without_rewriting_legacy_shape(self):
        args=dict(selection_slot_date='2026-10-16',market_as_of_date='2026-10-16',selection_policy_sha256='a'*64,provisional_rankings={'q1':[],'q2':[],'q3':[],'q4':[]})
        legacy=SCAN.selection_snapshot_payload(**args)
        self.assertNotIn('q234_policy_sha256',legacy)
        self.assertEqual(SCAN.selection_snapshot_payload(**args,q234_policy_sha256=self.sha)['q234_policy_sha256'],self.sha)

    def test_q2_zero_one_preserves_qualified_pool(self):
        for count in (0, 1):
            pool = [row('6672', 1, selling=False)] if count else []
            for r in pool:
                r['status'].update(trigger=True, label='fixture', previous_total_buy_lots=0, trigger_streak_weeks=1)
                r['metrics'].update(display_bucket='expressed', display_score=1, raw_lane_score=1,
                    q_weaker_side_over_adv=1, persistence=1, weak_ntd=10000000)
            selected, _, audit = SCAN.select_quadrants_1_2(pool, selection_policy=SELECTION_POLICY, public_policy=self.policy)
            self.assertEqual([r['stock_id'] for r in selected['expressed']], ['6672'] if count else [])
            self.assertEqual(len(audit['legacy_q2_ranked_candidates']), count)

    def test_ep62_readonly_demo_has_one_q2_without_capacity_block(self):
        import sys
        sys.path.insert(0, str(ROOT / 'tools'))
        self.addCleanup(sys.path.remove, str(ROOT / 'tools'))
        spec = importlib.util.spec_from_file_location('r065_demo', ROOT / 'tools/demo-biaotai-r065.py')
        demo = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(demo)
        source = ROOT / 'ep62/biaotai-scan.json'
        before = source.read_bytes()
        result = demo.demonstrate(source)
        self.assertEqual(result['quadrants']['q2']['capacity_gate'], 'PASS')
        self.assertEqual([r['stock_id'] for r in result['quadrants']['q2']['new_ranked_seats']], ['6672'])
        self.assertEqual(source.read_bytes(), before)

if __name__ == '__main__': unittest.main()
