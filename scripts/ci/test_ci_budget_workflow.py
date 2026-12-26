"""Evaluate actual workflow expressions, including review/fork and cancellation."""
import json
from pathlib import Path
import re
import subprocess
import unittest

from ci_scope import select

ROOT = Path(__file__).resolve().parents[2]


class BudgetWorkflow(unittest.TestCase):
    def test_actual_event_conditions_and_concurrency(self):
        source = (ROOT/'.github/workflows/podcast-ci.yml').read_text()
        fast = source.split('  fast:\n', 1)[1].split('    steps:', 1)[0]
        rest = source.split('  tests-rest:\n', 1)[1].split('    steps:', 1)[0]
        local = source.split('  tests-local:\n', 1)[1].split('    steps:', 1)[0]
        app = source.split('  app-python313:\n', 1)[1].split('    steps:', 1)[0]
        self.assertNotIn('needs:', rest)
        self.assertNotIn('needs:', local)
        expressions = {name: re.search(r'^    '+key+r': \$\{\{ (.+) \}\}$', block, re.M)[1]
                       for name, key, block in [('fast_if', 'if', fast), ('fast_name', 'name', fast),
                                                ('rest_if', 'if', rest), ('rest_name', 'name', rest),
                                                ('local_if', 'if', local), ('local_name', 'name', local), ('app_if', 'if', app)]}
        expressions['cancel'] = re.search(r'^  cancel-in-progress: \$\{\{ (.+) \}\}$', source, re.M)[1]
        group = re.search(r'^  group: (.+)$', source, re.M)[1]
        cases = []
        for event, action in [('push', ''), ('workflow_dispatch', ''), ('pull_request', 'opened'),
                              ('pull_request', 'synchronize'), ('pull_request', 'labeled'),
                              ('pull_request', 'unlabeled'), ('pull_request', 'ready_for_review'), ('pull_request', 'converted_to_draft'),
                              ('pull_request_review', 'submitted')]:
            for draft in [False, True]:
                for labelled in [False, True]:
                    for approved in [False, True]:
                        for docs in [False, True]:
                            payload = {'action': action, 'label': {'name': 'ready-to-merge'},
                                       'review': {'state': 'approved' if approved else 'changes_requested'},
                                       'pull_request': {'number': 134, 'draft': draft,
                                                        'labels': [{'name': 'ready-to-merge'}] if labelled else []}}
                            paths = None if event == 'workflow_dispatch' else ['README.md' if docs else 'package.json']
                            decision = select(event, payload, paths)
                            ctx = {'github': {'event_name': event, 'event': payload, 'workflow': 'podcast-ci',
                                              'ref': 'refs/heads/base', 'run_id': 1},
                                   'needs': {'fast': {'outputs': {'run_heavy': str(decision['run_heavy']).lower()}}}}
                            if event in {'push', 'workflow_dispatch'}:
                                payload['pull_request'] = {}  # Missing GitHub properties evaluate to an empty value.
                            cases.append({'context': ctx, 'expected_heavy': decision['run_heavy'],
                                          'expected_fast': event != 'pull_request_review' or approved,
                                          'expected_name': 'merge-syntax' if event == 'pull_request_review' or action in ['labeled', 'unlabeled', 'ready_for_review', 'converted_to_draft'] else 'fast'})
        script = r"""
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {expressions,group,cases}=JSON.parse(fs.readFileSync(0,'utf8'));
const evaluate=(expr,ctx)=>vm.runInNewContext(expr,{...ctx,contains:(a,b)=>a.includes(b),fromJSON:JSON.parse,format:(s,n)=>s.replace('{0}',n),cancelled:()=>false},{timeout:1000});
const key=ctx=>group.replace(/\$\{\{ (.*?) \}\}/g,(_,expr)=>evaluate(expr,ctx));
for(const row of cases){
 assert.equal(evaluate(expressions.fast_if,row.context),row.expected_fast);
 assert.equal(evaluate(expressions.rest_if,row.context),row.expected_fast);
 assert.equal(evaluate(expressions.local_if,row.context),row.expected_fast);
 assert.equal(evaluate(expressions.fast_name,row.context),row.expected_name);
 const isMeta=row.expected_name==='merge-syntax';
 assert.equal(evaluate(expressions.local_name,row.context),isMeta?'merge-syntax-local':'tests-local');
 for(const shard of [1,2]){
  assert.equal(evaluate(expressions.rest_name,{...row.context,matrix:{shard}}),isMeta?`merge-syntax-rest-${shard}`:`tests-rest (${shard})`);
 }
 assert.equal(evaluate(expressions.app_if,row.context),row.expected_heavy);
 assert.equal(evaluate(expressions.cancel,row.context),row.context.github.event_name!=='push');
}
const pr=structuredClone(cases.find(x=>x.context.github.event_name==='pull_request').context);
const review=structuredClone(pr);review.github.event_name='pull_request_review';review.github.event.action='submitted';review.github.ref='refs/heads/main';
assert.notEqual(key(pr),key(review),'metadata must never replace a full PR fast, running or pending');
const label=structuredClone(pr);label.github.event.action='labeled';
for (const action of ['labeled','unlabeled','ready_for_review','converted_to_draft']) {
 label.github.event.action=action;
 assert.equal(key(label),key(review),'all metadata shares only the metadata queue');
 assert.notEqual(key(label),key(pr),'metadata cannot replace a pending full fast');
}
// Reproduce review finding: A cancels, B is pending full, then C metadata arrives.
const pending=new Map([[key(pr),{id:'B',kind:'full-fast'}]]);
pending.set(key(review),{id:'C',kind:'merge-syntax'});
assert.equal(pending.get(key(pr)).id,'B','C must not replace pending full fast B');
const newer=structuredClone(pr);newer.github.run_id=3;
pending.set(key(newer),{id:'D',kind:'full-fast'});
assert.equal(pending.get(key(pr)).id,'D','a newer push replaces the older full fast');
assert.equal(pending.get(key(review)).id,'C','full and metadata queues stay independent');
console.log('pending sequence A(cancelling) -> B(full pending) -> C(metadata): B retained; new push D replaces B');
const other=structuredClone(pr);other.github.event.action='labeled';other.github.event.label.name='documentation';
assert.equal(evaluate(expressions.fast_if,other),false,'unrelated labels must not consume a runner');
const push=structuredClone(cases[0].context),next=structuredClone(push);next.github.run_id=2;
assert.notEqual(key(push),key(next),'protected push must not replace even a pending run');
console.log(`${cases.length} actual workflow event/name/heavy/concurrency cases passed`);
"""
        result = subprocess.run(['node', '-e', script], input=json.dumps({'expressions': expressions, 'group': group, 'cases': cases}),
                                text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        print(result.stdout.strip())

    def test_paths_filter_keeps_fast_and_original_commands_fail_closed(self):
        source = (ROOT/'.github/workflows/podcast-ci.yml').read_text()
        self.assertNotIn('    paths:', source)
        self.assertNotIn('    paths-ignore:', source)
        self.assertIn('Classify changed paths and merge readiness', source)
        self.assertIn('Lightweight syntax without producers', source)
        # Filtering the whole workflow would leave required fast pending.
        for event in ['pull_request:', 'pull_request_review:', 'workflow_dispatch:']:
            self.assertIn(event, source)
        self.assertIn('steps.scope.outputs.full_fast', source)
        self.assertIn('needs.fast.outputs.run_heavy', source)
        self.assertEqual(source.count('timeout-minutes: 20'), 4)
        self.assertNotIn('continue-on-error:', source)


if __name__ == '__main__':
    unittest.main()
