"""Source identity tests only; no generated production review or permission."""
from copy import deepcopy
import unittest
import release_gate as g

CURRENT = '34975bbb20804c9361b7a5755c6038eedb55b50c'
PRE_FIXTURE = '0e84d230bd81b582d5d92df792de42af36d98ff8'
R13_SUBJECT = '4bfa298bb487dfaea8cf682ba75cdc197bf6ef825ac6796cdae6458580f2f161'

def current_expectation():
    policies = [
        ('R11', g.FROZEN_R11_SUBJECT, 'SOURCE_ACCEPT_PEER_ISOLATION_DELTA',
         '2216d36181cb29b64a0fb60bae8b659ef2cad811', '35c27b4017b57b5c6561e19323e5b0dd7c1a3161'),
        ('R12', g.FROZEN_R12_SUBJECT, 'SOURCE_ACCEPT_R12_F2_F3_DELTA_CI_PENDING',
         '35c27b4017b57b5c6561e19323e5b0dd7c1a3161', PRE_FIXTURE),
        ('R13', R13_SUBJECT, 'SOURCE_ACCEPT_R13_F1_AND_CI_FIXTURE_DELTA', PRE_FIXTURE, CURRENT),
    ]
    return {'round': 'R18', 'target': CURRENT,
        'manifest': {'sha256': g.FROZEN_MANIFEST, 'pins': 453},
        'app_sources': [{'path': f'source/{i}.py', 'sha256': 'a'*64, 'bytes': 1} for i in range(468)],
        'app_deltas': [{'id': name, 'subject': {'sha256': sha}, 'accepted_decision': decision,
                        'base': base, 'head': head} for name, sha, decision, base, head in policies],
        'ci': {'run_id': 39135399440, 'job_id': 117698773180, 'attempt': 1,
               'runner_name': 'jcv-ci-1-p3', 'steps': [str(i) for i in range(15)]}}

class CurrentAnchors(unittest.TestCase):
    def test_current_uses_existing_verify_route_before_missing_roots(self):
        with self.assertRaisesRegex(g.GateBlocked, '^EXACT_ROOT_NAMES_REQUIRED$'):
            g.verify_release({},current_expectation(),{'path':'missing-current-reviews.json'})

    def test_current_identity_passes_only_identity_gate(self):
        g.check_native_anchors(current_expectation())

    def test_stale_or_mixed_identity_refused(self):
        for label, mutate in [
            ('head', lambda e: e.update(target=PRE_FIXTURE)),
            ('exports', lambda e: e['app_sources'].pop()),
            ('ci', lambda e: e['ci'].update(run_id=39131557562, job_id=117687607210)),
            ('r12-head', lambda e: e['app_deltas'][1].update(head=CURRENT)),
            ('r13-head', lambda e: e['app_deltas'][2].update(head=PRE_FIXTURE)),
            ('r13-subject', lambda e: e['app_deltas'][2]['subject'].update(sha256='0'*64)),
            ('duplicate-id', lambda e: e['app_deltas'][2].update(id='R12')),
        ]:
            with self.subTest(label=label):
                e=current_expectation();mutate(e)
                with self.assertRaises(g.GateBlocked):g.check_native_anchors(e)

    def test_missing_aggregate_stays_blocked_before_any_root_read(self):
        value=g.inspect_candidate({},current_expectation(),None)
        self.assertFalse(value['gateSatisfied']);self.assertFalse(value['deployAllowed'])
        self.assertIn('NEW_OPERATOR_TWO_SIGNATURES_MISSING',value['missingOrInvalid'])

if __name__=='__main__':unittest.main(verbosity=2)
