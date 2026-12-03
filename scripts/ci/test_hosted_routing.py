"""Static routing proof using the workflow's actual expressions and event contexts."""
import json
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / '.github/workflows/podcast-ci.yml'


class HostedRouting(unittest.TestCase):
    def test_actual_runner_expressions_for_trusted_and_fork_events(self):
        source = SOURCE.read_text()
        expressions = re.findall(r"^    runs-on: \$\{\{ (.+) \}\}$", source, re.M)
        self.assertEqual(len(expressions), 2)
        contexts = []
        for event in ['push', 'workflow_dispatch', 'pull_request', 'pull_request_review']:
            for fork in [False, True]:
                for variable in ['', 'false', 'true']:
                    for force in [False, True]:
                        repo = 'owner/podcast'
                        github = {'event_name': event, 'repository': repo, 'event': {}}
                        if event in {'pull_request', 'pull_request_review'}:
                            github['event']['pull_request'] = {'head': {'repo': {'full_name': 'outsider/podcast' if fork else repo}}}
                        hosted = variable == 'true' or force or (event in {'pull_request', 'pull_request_review'} and fork)
                        contexts.append({'vars': {'CI_HOSTED_AVAILABLE': variable},
                                         'inputs': {'force_hosted': force}, 'github': github,
                                         'expected': 'ubuntu-latest' if hosted else ['self-hosted', 'jcv-ci-1', 'jcv-podcast']})
        # GitHub's boolean/equality/short-circuit subset here has JS semantics.
        # Evaluate the YAML scalar itself; do not test a duplicated router.
        script = """
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const {expressions, contexts} = JSON.parse(fs.readFileSync(0, 'utf8'));
for (const expression of expressions) for (const context of contexts) {
  const result = vm.runInNewContext(expression, {...context, fromJSON: JSON.parse, contains: (list, value) => list.includes(value)}, {timeout: 1000});
  assert.deepEqual(JSON.parse(JSON.stringify(result)), context.expected, JSON.stringify(context));
}
console.log(`${expressions.length * contexts.length} actual workflow routing cases passed`);
"""
        result = subprocess.run(['node', '-e', script], input=json.dumps({'expressions': expressions, 'contexts': contexts}), text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        print(result.stdout.strip())

    def test_dispatch_is_opt_in_and_hosted_setup_is_conditional(self):
        source = SOURCE.read_text()
        self.assertRegex(source, r'workflow_dispatch:\n    inputs:\n      force_hosted:\n        description: [^\n]+\n        type: boolean\n        default: false')
        self.assertIn("if: ${{ !cancelled() && runner.environment == 'github-hosted' && steps.scope.outputs.full_fast == 'true' }}\n        run: npx --no-install playwright install-deps chromium", source)
        self.assertIn("if: ${{ !cancelled() && runner.environment == 'github-hosted' && steps.scope.outputs.full_fast == 'true' }}\n        run: echo 'TZ=Asia/Taipei' >> \"$GITHUB_ENV\"", source)
        self.assertEqual(source.count('timeout-minutes: 20'), 2)
        self.assertNotIn('pull_request_target:', source)
        self.assertNotIn('continue-on-error:', source)


if __name__ == '__main__':
    unittest.main()
