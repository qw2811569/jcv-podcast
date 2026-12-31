"""Select CI work from real Git changes and trusted GitHub event metadata."""
import argparse
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]
DOC_ROOTS = {'README.md', 'INDEX.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'LICENSE'}
METADATA_ACTIONS = {'labeled', 'unlabeled', 'ready_for_review', 'converted_to_draft'}
RELEASE_BRANCH_REFS = {'refs/heads/release/p3-drive-flow-v3', 'refs/heads/base/jp73-drive-feed'}


def documentation_only(path):
    p = PurePosixPath(path)
    if p.is_absolute() or '..' in p.parts or path.startswith('.tmp/'):
        return False
    if path in DOC_ROOTS:
        return True
    # docs/podcast contains engine contracts. Podcast method/skill Markdown is
    # also executable input and is deliberately outside this allowlist.
    return (path.startswith('docs/') and not path.startswith('docs/podcast/')
            and p.suffix in {'.md', '.rst'}) or (
                path.startswith('.github/ISSUE_TEMPLATE/') and p.suffix == '.md')


def changed_paths(event_name, event, root=ROOT):
    if event_name == 'workflow_dispatch':
        return None
    if event_name in {'pull_request', 'pull_request_review'}:
        pr = event['pull_request']
        before, after = pr['base']['sha'], pr['head']['sha']
        separator = '...'
    elif event_name == 'push':
        before, after = event['before'], event['after']
        separator = '..'
    else:
        raise ValueError('unsupported CI event')
    if not all(re.fullmatch('[0-9a-f]{40}', sha or '') and sha != '0' * 40 for sha in [before, after]):
        return None
    result = subprocess.run(['git', 'diff', '--name-only', '--no-renames', '-z',
                             before + separator + after], cwd=root, capture_output=True)
    if result.returncode:
        # A missing ancestor must increase coverage, never turn into docs-only.
        return None
    return [name.decode('utf-8', errors='strict') for name in result.stdout.split(b'\0') if name]


def select(event_name, event, paths):
    if event_name == 'push' and (event or {}).get('ref') in RELEASE_BRANCH_REFS:
        return {'runtime_changed': True, 'full_fast': True, 'run_heavy': True,
                'reason': 'release branch push'}
    runtime = paths is None or not paths or any(not documentation_only(p) for p in paths)
    metadata = event_name == 'pull_request_review' or (
        event_name == 'pull_request' and event.get('action') in METADATA_ACTIONS)
    requested = event_name in {'push', 'workflow_dispatch'}
    if event_name in {'pull_request', 'pull_request_review'}:
        pr = event['pull_request']
        labelled = any(label['name'] == 'ready-to-merge' for label in pr.get('labels', []))
        approved = event_name == 'pull_request_review' and event.get('review', {}).get('state', '').lower() == 'approved'
        requested = not pr.get('draft', False) and (labelled or approved)
    return {'runtime_changed': runtime, 'full_fast': runtime and not metadata,
            'run_heavy': runtime and requested,
            'reason': 'unknown/full scope' if paths is None else 'runtime' if runtime else 'documentation only'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--event-path', default=os.environ.get('GITHUB_EVENT_PATH'))
    parser.add_argument('--event-name', default=os.environ.get('GITHUB_EVENT_NAME'))
    parser.add_argument('--output', default=os.environ.get('GITHUB_OUTPUT'))
    parser.add_argument('--paths-file', required=True)
    args = parser.parse_args()
    event = json.loads(Path(args.event_path).read_text())
    if args.event_name == 'push' and not event.get('ref') and os.environ.get('GITHUB_REF'):
        event['ref'] = os.environ['GITHUB_REF']
    paths = changed_paths(args.event_name, event)
    decision = select(args.event_name, event, paths)
    Path(args.paths_file).write_text(json.dumps(paths) + '\n')
    with open(args.output, 'a') as output:
        for name in ['runtime_changed', 'full_fast', 'run_heavy']:
            output.write(f'{name}={str(decision[name]).lower()}\n')
    print(json.dumps(decision, sort_keys=True))


if __name__ == '__main__':
    main()
