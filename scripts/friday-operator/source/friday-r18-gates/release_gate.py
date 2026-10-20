"""Read-only evidence verifier. No native authority, model calls or subprocesses.

Trust anchors (expected and roots) must come from the integrating owner, not the
candidate under inspection. A pinned receipt proves bytes, not its provenance.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import stat


FROZEN_TARGET = '34975bbb20804c9361b7a5755c6038eedb55b50c'
FROZEN_R12_TARGET = '0e84d230bd81b582d5d92df792de42af36d98ff8'
FROZEN_R13_SUBJECT = '4bfa298bb487dfaea8cf682ba75cdc197bf6ef825ac6796cdae6458580f2f161'
FIXTURE_PATH = 'podcast/tools/compute-verdicts.test.mjs'
REVIEWED_FIXTURE_PATH = '/home/chenkuichen/app/jcv-podcast.worktrees/friday-r13-ci-fixture/' + FIXTURE_PATH
FROZEN_MANIFEST = '38b9b0abf750c46d47ed4d152b674286fd8679bd3033dee47f8c629f532be52a'
FROZEN_R11_SUBJECT = '69af666a2df6fe7d840a708d722621fe8c9d6220931454bbd5b9a61785899f6b'
FROZEN_R12_SUBJECT = 'ad155afca00a0bb470171e31e5836e8a20ac3cedc1b06212382df78f25fd6348'


class GateBlocked(ValueError):
    pass


def need(ok, message):
    if not ok:
        raise GateBlocked(message)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result, 'DUPLICATE_JSON_KEY ' + key)
        result[key] = value
    return result


def strict_json(raw):
    try:
        return json.loads(raw, object_pairs_hook=unique_object,
                          parse_constant=lambda x: (_ for _ in ()).throw(GateBlocked('NONFINITE_JSON')))
    except (ValueError, UnicodeError, TypeError, RecursionError) as exc:
        raise GateBlocked('INVALID_JSON ' + str(exc)) from exc


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def safe_path(value):
    need(isinstance(value, str) and value and not value.startswith('/')
         and '\\' not in value and not any(ord(c) < 32 for c in value), 'UNSAFE_PATH')
    parts = value.split('/')
    need(all(p not in ('', '.', '..', '.git', 'node_modules', '.podcast-local.json', 'runtime.env')
             and not p.startswith('.env') for p in parts), 'UNSAFE_PATH')
    return value


def physical(path):
    path = Path(path)
    need(path.is_absolute() and str(path) == str(path.absolute()), 'ABSOLUTE_ROOT_REQUIRED')
    for part in [path, *path.parents]:
        need(not part.is_symlink(), 'SYMLINK ' + str(part))
    need(path.resolve() == path, 'ROOT_ALIAS')
    return path


def source_rows(rows):
    need(isinstance(rows, list) and rows, 'EMPTY_SOURCE_SET')
    result = {}
    for row in rows:
        need(isinstance(row, dict) and set(row) == {'path', 'sha256', 'bytes'}, 'SOURCE_ROW_FIELDS')
        name = safe_path(row['path'])
        need(name not in result, 'DUPLICATE_SOURCE ' + name)
        need(isinstance(row['sha256'], str) and re.fullmatch('[a-f0-9]{64}', row['sha256']), 'SOURCE_SHA')
        need(type(row['bytes']) is int and row['bytes'] >= 0, 'SOURCE_BYTES')
        result[name] = row
    return result


def read_regular(path):
    """Open every path component without following aliases, including races."""
    directory = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
    try:
        for component in path.parts[1:-1]:
            successor = os.open(component, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW,
                                dir_fd=directory)
            os.close(directory)
            directory = successor
        file_fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                          dir_fd=directory)
        with os.fdopen(file_fd, 'rb') as stream:
            before = os.fstat(stream.fileno())
            need(stat.S_ISREG(before.st_mode), 'NONREGULAR_FILE')
            need(before.st_size <= 64 * 1024 * 1024, 'OVERSIZED_RECEIPT')
            raw = stream.read(64 * 1024 * 1024 + 1)
            after = os.fstat(stream.fileno())
            need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) ==
                 (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns), 'FILE_MOVED_DURING_READ')
            return raw
    finally:
        os.close(directory)


class Reader:
    def __init__(self, roots):
        need(set(roots) == {'evidence', 'operator', 'app'}, 'EXACT_ROOT_NAMES_REQUIRED')
        self.roots = {k: physical(v) for k, v in roots.items()}
        need(self.roots['operator'] != self.roots['evidence']
             and self.roots['operator'].is_relative_to(self.roots['evidence']), 'OPERATOR_NAMESPACE')
        self.observed = {}

    def raw(self, namespace, ref):
        source_rows([ref])
        p = self.roots[namespace] / ref['path']
        physical(p)
        need(p.is_relative_to(self.roots[namespace]), 'OUT_OF_SCOPE')
        try:
            raw = read_regular(p)
        except OSError as exc:
            raise GateBlocked('MISSING_FILE ' + ref['path']) from exc
        need(len(raw) == ref['bytes'] and digest(raw) == ref['sha256'], 'REF_DRIFT ' + ref['path'])
        key = (namespace, ref['path'])
        need(key not in self.observed or self.observed[key] == ref, 'REF_SUBSTITUTION')
        self.observed[key] = dict(ref)
        return raw

    def document(self, ref):
        value = strict_json(self.raw('evidence', ref))
        need(isinstance(value, dict), 'JSON_OBJECT_REQUIRED')
        return value

    def sources(self, namespace, rows):
        for row in source_rows(rows).values():
            self.raw(namespace, row)

    def recheck(self):
        # Detect source/receipt changes during inspection. No writable handle is retained.
        for (namespace, _), ref in list(self.observed.items()):
            self.raw(namespace, ref)


def fields(doc, required):
    need(set(doc) == set(required.split()), 'AMBIGUOUS_OR_MISSING_FIELDS')


def identity(doc, expected, origin):
    need(doc.get('round') == expected['round'], 'ROUND_MISMATCH')
    need(doc.get('runAllowed') is True, 'RUN_NOT_ALLOWED')
    need(doc.get('status') == 'ACCEPT', 'CURRENT_VERDICT_NOT_ACCEPT')
    need(doc.get('scope') == 'operator-release', 'WRONG_REVIEW_SCOPE')
    need(doc.get('origin') == origin, 'EVIDENCE_ORIGIN_MISMATCH')
    need(doc.get('target') == expected['target'], 'TARGET_MISMATCH')
    need(doc.get('manifestSha256') == expected['manifest']['sha256'], 'MANIFEST_MISMATCH')
    need(doc.get('subject') == expected['subject'], 'SUBJECT_SUBSTITUTION')


def check_operator(reader, expected, aggregate_ref, origin):
    subject = reader.document(expected['subject'])
    fields(subject, 'schema scope round target manifest operator_sources app_sources app_changed_paths app_deltas ci origin')
    need(subject['schema'] == 'friday-operator-subject/v1' and subject['scope'] == 'operator-release'
         and subject['round'] == expected['round'] and subject['target'] == expected['target']
         and subject['origin'] == origin, 'OPERATOR_SUBJECT_IDENTITY')
    for key in ['manifest', 'operator_sources', 'app_sources', 'app_changed_paths', 'app_deltas', 'ci']:
        need(subject[key] == expected[key], 'SUBJECT_SOURCE_SET_OR_REF_MISMATCH ' + key)
    aggregate = reader.document(aggregate_ref)
    fields(aggregate, 'schema scope status round runAllowed target manifestSha256 subject reviews origin')
    need(aggregate['schema'] == 'friday-operator-aggregate/v1', 'AGGREGATE_SCHEMA')
    identity(aggregate, expected, origin)
    reviews = aggregate['reviews']
    need(isinstance(reviews, list) and len(reviews) == 2, 'EXACT_TWO_CURRENT_REVIEWS_REQUIRED')
    providers = set()
    families = set()
    reports = set()
    launches = set()
    for row in reviews:
        fields(row, 'provider report launcher')
        who = row['provider']
        need(who in {'codex', 'claude'} and who not in providers, 'DISTINCT_PROVIDERS_REQUIRED')
        providers.add(who)
        report = reader.document(row['report'])
        fields(report, 'schema scope status round runAllowed target manifestSha256 subject provider model_family origin')
        need(report['schema'] == 'friday-operator-review/v1' and report['provider'] == who, 'REVIEW_SCHEMA_PROVIDER')
        identity(report, expected, origin)
        family = {'codex': 'openai', 'claude': 'anthropic'}[who]
        need(report['model_family'] == family and family not in families, 'DIFFERENT_MODELS_REQUIRED')
        families.add(family)
        launch = reader.document(row['launcher'])
        fields(launch, 'schema provider model_family argv exit report subject round runAllowed origin')
        need(launch['schema'] == 'friday-operator-launcher/v1' and launch['provider'] == who
             and launch['model_family'] == family and launch['origin'] == origin, 'LAUNCHER_IDENTITY')
        need(type(launch['exit']) is int and launch['exit'] == 0, 'LAUNCHER_NONZERO')
        need(launch['round'] == expected['round'] and launch['runAllowed'] is True, 'LAUNCHER_ROUND_PERMISSION')
        need(launch['report'] == row['report'] and launch['subject'] == expected['subject'], 'LAUNCHER_REF_SUBSTITUTION')
        argv = launch['argv']
        need(isinstance(argv, list) and all(isinstance(a, str) for a in argv)
             and argv[:2] == ['bash', '/home/chenkuichen/app/jcv-agent-bridge/scripts/launch-' + who + '.sh']
             and '--local' in argv, 'EXISTING_LAUNCHER_REQUIRED')
        reports.add(row['report']['path'])
        launches.add(row['launcher']['path'])
    need(len(reports) == len(launches) == 2 and reports.isdisjoint(launches), 'DUPLICATE_REVIEW_RECEIPTS')


def check_app(reader, expected):
    rows = source_rows(expected['app_sources'])
    manifest_ref = {k: expected['manifest'][k] for k in ['path', 'sha256', 'bytes']}
    need(rows.get(manifest_ref['path']) == manifest_ref, 'MANIFEST_NOT_IN_SOURCE_SET')
    manifest = strict_json(reader.raw('app', manifest_ref))
    need(type(expected['manifest']['pins']) is int and expected['manifest']['pins'] > 0, 'MANIFEST_PIN_COUNT')
    need(manifest.get('schema') == 'podcast-vm-runtime/v1' and isinstance(manifest.get('files'), list)
         and len(manifest['files']) == expected['manifest']['pins'], 'RUNTIME_MANIFEST_IDENTITY')
    seen = set()
    for pin in manifest['files']:
        path = safe_path(pin.get('path'))
        need(path not in seen and path in rows, 'MANIFEST_DUPLICATE_OR_MISSING_SOURCE')
        seen.add(path)
        need(pin.get('sha256') == rows[path]['sha256'], 'MANIFEST_PIN_DRIFT')
        if 'bytes' in pin:
            need(pin['bytes'] == rows[path]['bytes'], 'MANIFEST_SIZE_DRIFT')
    reader.sources('app', expected['app_sources'])
    changed = expected['app_changed_paths']
    need(isinstance(changed, list) and changed and len(set(changed)) == len(changed), 'CHANGED_PATHS_MISSING_OR_DUPLICATE')
    covered = set()
    subject_paths = set()
    parts = expected['app_deltas']
    need(isinstance(parts, list) and parts, 'APP_DELTA_ACCEPTANCE_MISSING')
    ids = set()
    for part in parts:
        need(part['id'] not in ids, 'DUPLICATE_DELTA')
        ids.add(part['id'])
        subject = reader.document(part['subject'])
        verdict = reader.document(part['verdict'])
        launch = reader.document(part['launcher'])
        reader.raw('evidence', part['report'])
        # These are app engineering deltas, never deployment permission. Each
        # exact decision is an independent owner policy, not substring ACCEPT.
        decision = part['accepted_decision']
        need(decision in {'SOURCE_ACCEPT_PEER_ISOLATION_DELTA', 'SOURCE_ACCEPT_R12_F2_F3_DELTA_CI_PENDING',
                          'SOURCE_ACCEPT_R13_F1_AND_CI_FIXTURE_DELTA'}, 'UNKNOWN_APP_DELTA_DECISION')
        need(verdict.get('verdict') == decision, 'CURRENT_APP_DELTA_REJECT')
        need(all(key not in verdict or verdict[key] == decision
                 for key in ['status', 'decision', 'overall', 'current_verdict', 'currentVerdict']),
             'AMBIGUOUS_APP_DELTA_DECISION')
        need(verdict.get('subject_sha256') == part['subject']['sha256'], 'APP_SUBJECT_DRIFT')
        need(verdict.get('report_sha256') == part['report']['sha256'], 'APP_REPORT_DRIFT')
        report_path = verdict.get('report_path')
        need(report_path in {part['report']['path'], str(reader.roots['evidence'] / part['report']['path'])}, 'APP_REPORT_PATH_SUBSTITUTION')
        need(type(launch.get('exit')) is int and launch['exit'] == 0, 'APP_LAUNCHER_NONZERO')
        if decision == 'SOURCE_ACCEPT_R13_F1_AND_CI_FIXTURE_DELTA':
            # The R13 subject contains absolute original review paths plus two
            # unrelated operator files. Only this exact test file is app scope;
            # never read a candidate-supplied absolute pathname or promote the
            # accompanying operator acceptance to release authority.
            need(part['id'] == 'R13' and part['final_paths'] == [FIXTURE_PATH], 'R13_FIXTURE_SCOPE')
            need(subject.get('schema') == 'friday-r13-reviewed-defect-delta/v1'
                 and subject.get('scope') == verdict.get('scope') == 'F1_PATH_NORMALIZATION_AND_CI_FIXTURE_ONLY'
                 and subject.get('baseAppHead') == part['base'] == FROZEN_R12_TARGET
                 and part['head'] == FROZEN_TARGET, 'R13_FIXTURE_IDENTITY')
            need(all(subject.get(k) is False and verdict.get(k) is False
                     for k in ('runAllowed', 'deployAllowed', 'formal')),
                 'R13_NOT_RELEASE_AUTHORITY')
            need(isinstance(subject.get('files'), list), 'R13_FIXTURE_FILES')
            matched = [row for row in subject['files'] if type(row) is dict
                       and row.get('path') == REVIEWED_FIXTURE_PATH]
            need(len(matched) == 1 and set(matched[0]) == {'path', 'sha256', 'bytes'}, 'R13_FIXTURE_FILES')
            mapped = dict(matched[0], path=FIXTURE_PATH)
            subject_files = source_rows([mapped])
        else:
            subject_files = source_rows(subject.get('files'))
            need(subject.get('base') == part['base'] and verdict.get('base') == part['base'], 'APP_DELTA_BASE_MISMATCH')
            observed = verdict.get('observed_head', verdict.get('observed_commit', {}).get('sha'))
            need(observed == part['head'], 'APP_DELTA_HEAD_MISMATCH')
        subject_paths.update(subject_files)
        final = part['final_paths']
        need(isinstance(final, list) and final and len(set(final)) == len(final), 'EMPTY_OR_DUPLICATE_DELTA_PATHS')
        for path in final:
            need(path not in covered and path in rows and subject_files.get(path) == rows[path], 'APP_COMPOSITION_NOT_EXACT')
            covered.add(path)
    need(covered == subject_paths == set(changed), 'APP_COMPOSITION_COVERAGE')


def tree_rows(tree):
    need(tree.get('truncated') is False and isinstance(tree.get('tree'), list) and tree['tree'], 'TREE_TRUNCATED_OR_EMPTY')
    result = {}
    for row in tree['tree']:
        path = safe_path(row['path'])
        need(path not in result, 'DUPLICATE_TREE_PATH')
        need(row.get('mode') in {'100644', '100755', '040000'}
             and row.get('type') == ('tree' if row['mode'] == '040000' else 'blob')
             and re.fullmatch('[a-f0-9]{40}', row.get('sha', '')), 'TREE_MODE_TYPE_SHA')
        result[path] = (row['mode'], row['type'], row['sha'])
    return result


def check_ci(reader, expected):
    cfg = expected['ci']
    docs = {key: reader.document(cfg[key]) for key in [
        'run', 'job', 'head_commit', 'checkout_commit', 'head_tree', 'checkout_tree', 'local_tree']}
    run, job = docs['run'], docs['job']
    need(all(type(cfg[k]) is int and cfg[k] > 0 for k in ['run_id', 'job_id', 'attempt'])
         and all(type(d.get(k)) is int for d, k in [(run, 'id'), (job, 'id'), (job, 'run_id'),
                                                   (run, 'run_attempt'), (job, 'run_attempt')]), 'CI_INTEGER_IDENTITIES')
    need(run.get('id') == cfg['run_id'] and job.get('id') == cfg['job_id']
         and job.get('run_id') == cfg['run_id'], 'CI_RUN_JOB_ID')
    need(run.get('head_sha') == job.get('head_sha') == expected['target'], 'CI_DIFFERENT_HEAD')
    need(run.get('run_attempt') == job.get('run_attempt') == cfg['attempt'], 'CI_ATTEMPT')
    need(all(d.get('status') == 'completed' and d.get('conclusion') == 'success' for d in [run, job]), 'CI_NOT_COMPLETE_SUCCESS')
    need(type(job.get('runner_id')) is int and job['runner_id'] > 0
         and job.get('runner_name') == cfg['runner_name'], 'CI_RUNNER')
    steps = job.get('steps')
    need(isinstance(steps, list) and steps and [s.get('name') for s in steps] == cfg['steps']
         and all(s.get('status') == 'completed' and s.get('conclusion') == 'success' for s in steps), 'CI_STEPS_INCOMPLETE')
    head, checkout = docs['head_commit'], docs['checkout_commit']
    need(head.get('sha') == expected['target'] and checkout.get('sha') == cfg['checkout_sha'], 'CI_CHECKOUT_COMMIT')
    need(head.get('tree', {}).get('sha') == checkout.get('tree', {}).get('sha') == cfg['tree_sha'], 'CI_CHECKOUT_TREE')
    trees = [docs[k] for k in ['head_tree', 'checkout_tree', 'local_tree']]
    need(all(t.get('sha') == cfg['tree_sha'] for t in trees), 'CI_TREE_ID')
    normalized = [tree_rows(t) for t in trees]
    need(normalized[0] == normalized[1] == normalized[2], 'CI_FULL_TREE_NOT_EXACT')
    # Owner supplies this independent complete local tree. Also bind every app
    # export byte to its Git blob, preventing a pinned tree of a different app.
    for path, row in source_rows(expected['app_sources']).items():
        raw = reader.raw('app', row)
        blob = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()
        need(path in normalized[0] and normalized[0][path][1:] == ('blob', blob), 'APP_GIT_TREE_BYTES ' + path)
    log = reader.raw('evidence', cfg['log']).decode('utf-8')
    need(cfg['checkout_sha'] in log and 'git log -1 --format=%H' in log, 'CI_CHECKOUT_LOG_BINDING')
    groups = re.split(r'(?m)^.*?##\[group\]', log)
    for suite in ['test:ci', 'test:friday-cards', 'test:bug45']:
        marker = 'Run npm run -s ' + suite
        segments = [g for g in groups if g.splitlines() and marker == g.splitlines()[0].strip()]
        need(len(segments) == 1, 'CI_SUITE_MISSING_OR_AMBIGUOUS ' + suite)
        metrics = re.findall(r'ℹ (tests|pass|fail|cancelled|skipped|todo) (\d+)', segments[0])
        need(len(metrics) == 6 and len(dict(metrics)) == 6, 'CI_METRICS_AMBIGUOUS')
        values = {k: int(v) for k, v in metrics}
        need(values['tests'] == values['pass'] > 0
             and all(values[k] == 0 for k in ['fail', 'cancelled', 'skipped', 'todo']), 'CI_SUITE_FAILED_OR_SKIPPED')
    need([int(n) for n in re.findall(r'Ran (\d+) tests in [\d.]+s', log)] == cfg['python_counts'], 'CI_PYTHON_COUNTS')
    need(len(re.findall(r'(?m)^.*Z OK\r?$', log)) == len(cfg['python_counts']), 'CI_PYTHON_OK_MISSING')


def check_native_anchors(expected):
    """Current app/CI identity only. This is never a release permission check."""
    need(expected['target'] == FROZEN_TARGET
         and expected['manifest']['sha256'] == FROZEN_MANIFEST
         and type(expected['manifest']['pins']) is int and expected['manifest']['pins'] == 453
         and len(source_rows(expected['app_sources'])) == 468, 'FROZEN_FRIDAY_SOURCE_IDENTITY')
    parts = expected['app_deltas']
    need(len(parts) == 3 and {p['id'] for p in parts} == {'R11', 'R12', 'R13'}, 'FROZEN_DELTA_COMPOSITION_REQUIRED')
    policies = {
        'R11': (FROZEN_R11_SUBJECT, 'SOURCE_ACCEPT_PEER_ISOLATION_DELTA',
                '2216d36181cb29b64a0fb60bae8b659ef2cad811', '35c27b4017b57b5c6561e19323e5b0dd7c1a3161'),
        'R12': (FROZEN_R12_SUBJECT, 'SOURCE_ACCEPT_R12_F2_F3_DELTA_CI_PENDING',
                '35c27b4017b57b5c6561e19323e5b0dd7c1a3161', FROZEN_R12_TARGET),
        'R13': (FROZEN_R13_SUBJECT, 'SOURCE_ACCEPT_R13_F1_AND_CI_FIXTURE_DELTA',
                FROZEN_R12_TARGET, FROZEN_TARGET)}
    for part in parts:
        need((part['subject']['sha256'], part['accepted_decision'], part['base'], part['head'])
             == policies[part['id']], 'FROZEN_APP_DELTA_DRIFT')
    ci = expected['ci']
    need(type(ci['run_id']) is int and type(ci['job_id']) is int and type(ci['attempt']) is int
         and ci['run_id'] == 39135399440 and ci['job_id'] == 117698773180
         and ci['attempt'] == 1 and ci['runner_name'] == 'jcv-ci-1-p3'
         and len(ci['steps']) == 15, 'FROZEN_NATIVE_CI_IDENTITY')


def verify_release(roots, expected, aggregate_ref, *, allow_synthetic=False):
    """Return evidence result or raise GateBlocked; never grants native authority."""
    try:
        need(isinstance(expected, dict) and expected.get('round') not in {None, '', 'R6', 'R5'}, 'NEW_OPERATOR_ROUND_REQUIRED')
        need(re.fullmatch(r'R[1-9][0-9]*', expected['round']), 'EXPLICIT_OPERATOR_ROUND_REQUIRED')
        need(re.fullmatch('[a-f0-9]{40}', expected.get('target', '')), 'FULL_TARGET_REQUIRED')
        need(aggregate_ref is not None, 'NEW_OPERATOR_TWO_SIGNATURES_MISSING')
        if not allow_synthetic:
            check_native_anchors(expected)
        reader = Reader(roots)
        origin = 'SYNTHETIC' if allow_synthetic else 'NATIVE'
        reader.sources('operator', expected['operator_sources'])
        check_operator(reader, expected, aggregate_ref, origin)
        check_app(reader, expected)
        check_ci(reader, expected)
        reader.recheck()
        return {'status': 'SYNTHETIC_PASS' if allow_synthetic else 'EVIDENCE_ACCEPTED',
                'gateSatisfied': True, 'deployAllowed': False, 'needsNativePreflight': True,
                'round': expected['round'], 'target': expected['target'],
                'subject': expected['subject'], 'appAcceptance': 'COMPOSED_SCOPED_DELTAS_ONLY',
                'origin': origin}
    except GateBlocked:
        raise
    except (KeyError, TypeError, AttributeError, OSError, UnicodeError, ValueError) as exc:
        raise GateBlocked('MALFORMED_OR_MISSING_INPUT ' + str(exc)) from exc


def inspect_candidate(roots, expected, aggregate_ref=None, *, allow_synthetic=False):
    """Read-only candidate inspector; blocked inputs never produce authorization."""
    try:
        return verify_release(roots, expected, aggregate_ref, allow_synthetic=allow_synthetic)
    except GateBlocked as exc:
        return {'status': 'BLOCKED', 'gateSatisfied': False, 'deployAllowed': False,
                'missingOrInvalid': [str(exc)]}
