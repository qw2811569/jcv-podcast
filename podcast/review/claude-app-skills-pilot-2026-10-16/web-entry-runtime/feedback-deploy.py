#!/usr/bin/env python3
"""Staging-only feedback upgrade. Import has no host operations.

CLI: feedback-deploy.py PLAN --plan-sha256 SHA [--execute | --rollback]
Without --execute/--rollback: validate plan syntax only, no network/system writes.
The operator must seal this script, install-staging.py, plan and archives as root.
No installer invocation, nginx reload, timer change, SSH, or VM operation.
"""
import argparse
import base64
import datetime
import fcntl
import importlib.util
import json
import os
import pathlib
import pwd
import re
import stat
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
# Verify trust BEFORE importing executable helper code in privileged CLI mode.
if __name__ == '__main__' and any(flag in sys.argv for flag in ('--execute', '--rollback')):
    try:
        if os.geteuid() != 0:
            raise PermissionError()
        for leaf in (pathlib.Path(__file__).absolute(), HERE / 'install-staging.py'):
            for path in [*reversed(leaf.parents), leaf]:
                info = path.lstat()
                if stat.S_ISLNK(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
                    raise PermissionError()
    except OSError:
        print(json.dumps({'status': 'STOPPED', 'reason': 'ROOT_TOOL_SEAL_REQUIRED'}))
        sys.exit(2)
spec = importlib.util.spec_from_file_location('feedback_archive_helpers', HERE / 'install-staging.py')
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)  # Its __main__ is not executed.
require, digest = h.require, h.digest
ROOT, UNIT, SERVICE, RELEASES = h.ROOT, h.UNIT, h.SERVICE, h.RELEASES
ENV = ROOT / 'config/sandbox.env'
LOCK = ROOT / '.service.lock'
OLD = str(RELEASES / '1212f864951f501de225')
RECEIPTS = pathlib.Path('/var/lib/jcv-podcast-web-sandbox')
TIMER = 'p3-phone-guest-close-20261018.timer'
DEADLINE = '2026-10-18T04:00:00+08:00'
IDENTITY_PROPERTIES = '--property=MainPID,ActiveState,ExecMainStartTimestamp,UnitFileState'
TIMER_PROPERTIES = '--property=ActiveState,NextElapseUSecRealtime'
PROTECTED = {str(h.SITE), str(h.HTPASSWD), str(h.SNIPPET), str(h.AUTH), str(h.RECEIPT),
             '/etc/nginx/snippets/industry-map-staging-location.conf',
             '/etc/nginx/snippets/imap-staging-fixtures.conf'}
CONFIG = b'{"environment":"staging_sandbox","episode":64,"sandbox_exercise":true}\n'


def sha(value):
    return isinstance(value, str) and h.SHA.fullmatch(value) is not None


def rebind_unit(data, old_release, new_release, new_root):
    """Exact directive replacement; never replace root/lock/env globally."""
    require(re.fullmatch(str(RELEASES) + r'/[0-9a-f]{20}', old_release), 'OLD_RELEASE_SCOPE')
    require(re.fullmatch(str(RELEASES) + r'/feedback-[0-9a-f]{20}', new_release), 'NEW_RELEASE_SCOPE')
    require(re.fullmatch(str(ROOT) + r'/feedback-[0-9a-f]{20}', new_root), 'NEW_ROOT_SCOPE')
    text = data.decode('utf-8')
    require('\\\n' not in text and '\r' not in text, 'UNIT_CONTINUATION_UNSUPPORTED')
    keys = ('WorkingDirectory', 'ExecStart', 'ReadOnlyPaths', 'ReadWritePaths', 'EnvironmentFile')
    lines = text.splitlines(keepends=True)
    values = {}
    for key in keys:
        found = [line for line in lines if line.startswith(key + '=')]
        require(len(found) == 1 and found[0].endswith('\n'), 'UNIT_DIRECTIVE_COUNT')
        values[key] = found[0][len(key) + 1:-1]
    require(values['WorkingDirectory'] == old_release, 'UNIT_OLD_RELEASE_DRIFT')
    require(values['EnvironmentFile'] == str(ENV), 'UNIT_ENV_DRIFT')
    require(values['ReadWritePaths'] == str(ROOT), 'UNIT_WRITE_SCOPE_DRIFT')
    node = re.escape('/opt/jcv-podcast-web-sandbox/node/') + r'[0-9a-f]{64}/node'
    require(re.fullmatch(re.escape('/usr/bin/flock --exclusive --nonblock ' + str(LOCK) + ' ') + node + re.escape(' ' + old_release + '/adapter/sandbox-entry.mjs'), values['ExecStart']), 'UNIT_EXEC_DRIFT')
    expected_ro = [str(ROOT / 'inputs'), str(ROOT / 'config'), str(ROOT / 'config.json'), old_release, values['ExecStart'].split()[-2]]
    require(values['ReadOnlyPaths'].split() == expected_ro, 'UNIT_READ_SCOPE_DRIFT')
    new_ro = [new_root + '/inputs', str(ROOT / 'config'), new_root + '/config.json', new_release, expected_ro[-1], str(ROOT / 'inputs'), str(ROOT / 'config.json'), str(ROOT / 'state.sqlite')]
    new_values = {'WorkingDirectory': new_release,
                  'ExecStart': values['ExecStart'].replace(old_release + '/', new_release + '/'),
                  'ReadOnlyPaths': ' '.join(new_ro),
                  'ReadWritePaths': ' '.join([new_root, str(LOCK), str(ROOT / 'bridge-data'), str(ROOT / 'home'), str(ROOT / 'tmp')])}
    return ''.join(key + '=' + new_values[key] + '\n' if (key := line.partition('=')[0]) in new_values else line for line in lines).encode()


def rebind_env(data, new_root):
    require(re.fullmatch(str(ROOT) + r'/feedback-[0-9a-f]{20}', new_root), 'NEW_ROOT_SCOPE')
    # Match bytes, preserve all other bytes (including any host-private values).
    old = b'BRIDGE_PODCAST_SANDBOX_ROOT=' + str(ROOT).encode()
    lines = data.splitlines(keepends=True)
    candidates = [i for i, line in enumerate(lines) if line.startswith(b'BRIDGE_PODCAST_SANDBOX_ROOT=')]
    require(len(candidates) == 1, 'ENV_ROOT_COUNT')
    i = candidates[0]
    require(lines[i] == old + b'\n', 'ENV_ROOT_DRIFT')
    lines[i] = b'BRIDGE_PODCAST_SANDBOX_ROOT=' + new_root.encode() + b'\n'
    return b''.join(lines)


def validate_pins(plan, observed):
    require(observed['identity'] == plan['target'] == h.TARGET, 'TARGET_DRIFT')
    shared = observed['shared']
    require(shared.get('status') == 'PASS' and all(shared.get(k) == plan['sharedContext'][k] for k in ('revision', 'stateSha256')), 'SHARED_DRIFT')
    require(observed['before'] == plan['before'], 'BEFORE_PIN_DRIFT')


def validate_plan(plan):
    require(plan['schemaVersion'] == 1 and plan['target'] == h.TARGET, 'PLAN_TARGET')
    require(plan['deadline'] == DEADLINE, 'DEADLINE_NOT_EXTENDABLE')
    require(type(plan['sharedContext']['revision']) is int and plan['sharedContext']['revision'] > 0 and sha(plan['sharedContext']['stateSha256']), 'SHARED_PIN_REQUIRED')
    require(sha(plan['manifestSha256']) and sha(plan['installerSha256']), 'PACKAGE_PIN_REQUIRED')
    before = plan['before']
    for key in ('unitSha256', 'envSha256'):
        require(sha(before[key]), 'BEFORE_SHA_REQUIRED')
    require(PROTECTED <= set(before['protected']) and all(sha(v) for v in before['protected'].values()), 'PROTECTED_PINS_REQUIRED')
    require(all(pathlib.Path(p).is_absolute() and '..' not in pathlib.Path(p).parts for p in before['protected']), 'PROTECTED_PATH')
    require(type(before['lockInode']) is int and before['lockInode'] > 0 and type(before['lockDevice']) is int, 'LOCK_PIN_REQUIRED')
    require(all(isinstance(before[k], str) and 'ActiveState=active\n' in before[k] and re.search(r'MainPID=[1-9][0-9]*\n', before[k]) for k in ('p2', 'nginx')), 'IDENTITY_PINS_REQUIRED')
    require('ActiveState=active\n' in before['shutdownTimer'] and '04:00:00' in before['shutdownTimer'], 'SHUTDOWN_TIMER_REQUIRED')
    require(isinstance(before['publicFiles'], dict) and all(sha(v) for v in before['publicFiles'].values()), 'PUBLIC_PINS_REQUIRED')
    require({'inputs/manifest.json', 'config.json', 'state.sqlite'} <= set(before['publicFiles']), 'PUBLIC_PINS_INCOMPLETE')
    for name in before['publicFiles']:
        h.relative(name)
        require(name.startswith('inputs/') or name in ('config.json', 'state.sqlite'), 'PUBLIC_PIN_SCOPE')
    require(sha(before['shutdownScheduleSha256']) or before['shutdownScheduleSha256'] is None, 'SHUTDOWN_SCHEDULE_PIN')
    for key in ('code', 'inputs'):
        archive = plan[key]
        require(sha(archive['sha256']) and archive['files'], 'ARCHIVE_PIN_REQUIRED')
        h.no_links(archive['path'])
    return plan


def validate_package(code_files, input_files, manifest_bytes, receipt_bytes, manifest_sha):
    require(digest(manifest_bytes) == manifest_sha, 'MANIFEST_PIN_DRIFT')
    manifest, receipt = json.loads(manifest_bytes), json.loads(receipt_bytes)
    require(manifest.get('schemaVersion') == 1 and manifest.get('environment') == 'staging_sandbox' and manifest.get('episode') == 64 and manifest.get('sandbox_exercise') is True, 'INPUT_SCOPE')
    require(manifest.get('formal') is False, 'INPUT_FORMAL_FORBIDDEN')
    require(receipt.get('manifestSha256') == manifest_sha, 'CODE_RECEIPT_MANIFEST_DRIFT')
    listed = {str(h.relative(f['path'])): f for f in manifest['files']}
    require(len(listed) == len(manifest['files']) and set(listed) == set(input_files) - {'manifest.json'}, 'INPUT_MEMBERSHIP')
    for name, item in listed.items():
        require(all(item[k] == input_files[name][k] for k in ('bytes', 'sha256')), 'INPUT_PIN_DRIFT')
    cards = manifest['cards']
    require(len(cards) == 12 and len({c['id'] for c in cards}) == 12 and len({c['series'] for c in cards}) == 3 and any(c['id'] == 'quadrants' for c in cards), 'TWELVE_CARDS_THREE_SERIES_REQUIRED')
    for card in cards:
        require(card.get('formal') is False, 'CARD_FORMAL_FORBIDDEN')
        refs = card.get('sourceReviewReceipts')
        require(isinstance(refs, list) and refs, 'CARD_REVIEW_RECEIPTS_REQUIRED')
        reviewers = set()
        for ref in refs:
            require(isinstance(ref, dict) and ref.get('file') in listed, 'CARD_REVIEW_FILE_REQUIRED')
            item = listed[ref['file']]
            # C3 references carry file/SHA; byte length is pinned by files inventory.
            require(ref.get('sha256') == item['sha256'] and ref.get('bytes', item['bytes']) == item['bytes'], 'CARD_REVIEW_PIN_DRIFT')
            name = pathlib.PurePosixPath(ref['file']).name.lower()
            reviewers.update(model for model in ('claude', 'codex') if re.search(r'(^|[-_.])' + model + r'([-_.]|$)', name))
        require(reviewers == {'claude', 'codex'}, 'CARD_DUAL_SOURCE_REVIEW_REQUIRED')
        require(card.get('label') and card.get('sourceReview') and isinstance(card.get('sourceRejectionReasons'), list), 'CARD_SOURCE_REQUIRED')
        require(type(card.get('renderable')) is bool and (card['id'] == 'quadrants' or card['renderable'] is False), 'CARD_RENDER_SCOPE')
        require(card['renderable'] or card.get('renderUnavailableReason'), 'CARD_REASON_REQUIRED')
        for key in ('original', 'thumbnail'):
            ref = card[key]
            require(ref['file'] in listed and all(ref[k] == listed[ref['file']][k] for k in ('bytes', 'sha256')), 'CARD_LINK_PIN')
    require({'adapter/sandbox-entry.mjs', 'adapter/package-receipt.json', 'node_modules/playwright/index.mjs'} <= set(code_files), 'CODE_REQUIRED_FILES')
    for name in [*code_files, *input_files]:
        require(not any(x in ('.git', '.env', '.env.local', 'sandbox.env', 'id_rsa', 'id_ed25519', 'state.sqlite') or x.endswith(('.pem', '.key')) for x in pathlib.PurePosixPath(name).parts), 'SECRET_OR_STATE_IN_PACKAGE')


def read_member(archive, name, limit=2 * 1024**2):
    with h.open_tar(archive) as tar:
        for item in tar:
            if item.name == name:
                require(item.isfile() and item.size <= limit, 'PACKAGE_JSON_SIZE')
                return tar.extractfile(item).read(limit + 1)
    raise RuntimeError('PACKAGE_JSON_MISSING')


def deadline_open(now=None, reserve=True):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    # Leave a bounded rollback budget; never start after the owner window closes.
    require(now < datetime.datetime.fromisoformat(DEADLINE) - datetime.timedelta(minutes=3 if reserve else 0), 'WINDOW_CLOSED')


def window_remaining():
    return (datetime.datetime.fromisoformat(DEADLINE) - datetime.datetime.now(datetime.timezone.utc)).total_seconds()


def wait_health(*, status, active, sleep, clock, remaining, record, timeout=10.0):
    """At most ten seconds, clipped to the original window; injectable host probes."""
    started = clock()
    end = started + min(timeout, max(0.0, remaining()))
    try:
        while True:
            budget = min(end - clock(), remaining())
            require(budget > 0, 'P3_HEALTH_FAILED')
            try:
                healthy = status(budget) == 200
            except OSError:
                healthy = False
            if healthy and clock() < end and remaining() > 0:
                require(active(min(end - clock(), remaining())), 'P3_NOT_ACTIVE')
                require(clock() < end and remaining() > 0, 'P3_HEALTH_FAILED')
                return
            delay = min(0.5, end - clock(), remaining())
            require(delay > 0, 'P3_HEALTH_FAILED')
            sleep(delay)
    finally:
        record(round(clock() - started, 6))


def health_status(timeout):
    # h.status has a fixed socket timeout; clip this request to the deadline.
    import urllib.error
    import urllib.request
    try:
        with urllib.request.urlopen('http://127.0.0.1:9539/api/health', timeout=timeout) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


FAILURE_CODES = frozenset({
    'ABSOLUTE_LOCAL_PATH_REQUIRED', 'ARCHIVE_BYTES_MISMATCH', 'ARCHIVE_CHANGED_DURING_EXTRACT',
    'ARCHIVE_ENTRY_LIMIT', 'ARCHIVE_FILES_MISSING', 'ARCHIVE_FILE_SHA_MISMATCH',
    'ARCHIVE_PIN_REQUIRED', 'ARCHIVE_SHA_MISMATCH', 'ARCHIVE_TOTAL_LIMIT',
    'ARCHIVE_TYPE_OR_MEMBERSHIP', 'AUTH_VERIFY_ANONYMOUS_NOT_401', 'AUTH_VERIFY_EMPTY_BASIC_NOT_401',
    'AUTH_VERIFY_HEAD_ANONYMOUS_NOT_401', 'BAD_ARCHIVE_NAME', 'BAD_ARCHIVE_SHA',
    'BAD_FILE_MANIFEST', 'BAD_PLAN_SHA', 'BEFORE_PIN_DRIFT',
    'BEFORE_SHA_REQUIRED', 'CARD_DUAL_SOURCE_REVIEW_REQUIRED', 'CARD_FORMAL_FORBIDDEN',
    'CARD_LINK_PIN', 'CARD_REASON_REQUIRED', 'CARD_RENDER_SCOPE',
    'CARD_REVIEW_FILE_REQUIRED', 'CARD_REVIEW_PIN_DRIFT', 'CARD_REVIEW_RECEIPTS_REQUIRED',
    'CARD_SOURCE_REQUIRED', 'CODE_RECEIPT_MANIFEST_DRIFT', 'CODE_REQUIRED_FILES',
    'COMPRESSED_ARCHIVE_LIMIT', 'CREDENTIAL_FILE_IN_CODE_ARCHIVE', 'DEADLINE_NOT_EXTENDABLE',
    'DECOMPRESSED_ARCHIVE_LIMIT', 'DIRECTORY_PAYLOAD_NOT_ALLOWED', 'DOTDOT_LOCAL_PATH',
    'DUPLICATE_ARCHIVE_ENTRY', 'EMPTY_ENV_MUST_BE_ABSENT', 'ENV_NOT_ROOT_SEALED',
    'ENV_ROOT_COUNT', 'ENV_ROOT_DRIFT', 'EXISTING_BASELINE_CHANGED',
    'EXISTING_NODE_PIN_REQUIRED', 'EXISTING_RELEASE_OR_STATE_PRESERVED', 'EXISTING_SANDBOX_USER_REQUIRES_REVIEW',
    'EXISTING_SANDBOX_WIRING', 'EXTRACT_BYTES_LIMIT', 'EXTRACT_FILES_MISSING',
    'EXTRACT_SHA_MISMATCH', 'HTPASSWD_EMPTY_OR_DUPLICATE', 'HTPASSWD_USERNAME_UNSAFE',
    'IDENTITY_PINS_REQUIRED', 'IMMUTABLE_DESTINATION_EXISTS', 'INPUT_FORMAL_FORBIDDEN',
    'INPUT_MANIFEST_MEMBERSHIP', 'INPUT_MANIFEST_PIN', 'INPUT_MEMBERSHIP',
    'INPUT_PIN_DRIFT', 'INPUT_SCOPE', 'INSTALLER_HELPER_DRIFT',
    'LOCK_PIN_REQUIRED', 'MANAGED_PATH_APPEARED', 'MANIFEST_COUNT_LIMIT',
    'MANIFEST_PIN_DRIFT', 'METADATA_HEADER_REQUIRED', 'NEW_RELEASE_SCOPE',
    'NEW_ROOT_SCOPE', 'NODE_BYTES_SHA_MISMATCH', 'NODE_NOT_EXECUTABLE_OR_SIZE_LIMIT',
    'NODE_PIN_NAMESPACE_OR_VERSION', 'NODE_SHA_REQUIRED', 'NODE_VERSION_MISMATCH',
    'NONROOT_REQUIRED', 'NONROOT_SERVICE_REQUIRED', 'OLD_RELEASE_SCOPE',
    'P2_HEALTH_FAILED', 'P2_NOT_ACTIVE', 'P3_HEALTH_FAILED',
    'P3_NOT_ACTIVE', 'P3_UNIT_OVERRIDE', 'P4_ANONYMOUS_NOT_401',
    'P4_DUPLICATE_PIN', 'P4_PATH_SCOPE', 'P4_SNIPPET_PIN_MISMATCH',
    'P4_TWO_PINS_REQUIRED', 'PACKAGE_EMPTY_ENV_MUST_BE_ABSENT', 'PACKAGE_JSON_MISSING',
    'PACKAGE_JSON_SIZE', 'PACKAGE_PIN_REQUIRED', 'PLAN_PIN_MISMATCH',
    'PLAN_SHA_DRIFT', 'PLAN_SHA_REQUIRED', 'PLAN_SIZE',
    'PLAN_SIZE_LIMIT', 'PLAN_TARGET', 'PLAN_TARGET_MISMATCH',
    'PRIOR_P3_MUST_BE_ACTIVE', 'PRIVATE_RECEIPT_REQUIRED', 'PROTECTED_OR_IDENTITY_DRIFT',
    'PROTECTED_PATH', 'PROTECTED_PINS_REQUIRED', 'PUBLIC_DB_HAS_SIDECAR',
    'PUBLIC_FILE_TYPE', 'PUBLIC_PINS_INCOMPLETE', 'PUBLIC_PINS_REQUIRED',
    'PUBLIC_PIN_SCOPE', 'RAW_TAR_TYPE_OR_SIZE_LIMIT', 'RECEIPT_OWNER',
    'REGULAR_FILE_REQUIRED', 'REQUIRED_PACKAGE_FILES_MISSING', 'ROLLBACK_AFTER_PIN_DRIFT',
    'ROLLBACK_BEFORE_PIN_DRIFT', 'ROLLBACK_CAS_DRIFT', 'ROLLBACK_INCOMPLETE',
    'ROLLBACK_PATH_OUT_OF_SCOPE', 'ROLLBACK_RECEIPT_PLAN', 'ROLLBACK_RECEIPT_SHAPE',
    'ROLLBACK_STOP_REQUIRED', 'ROLLED_BACK', 'ROOT_OWNED_ARCHIVE_REQUIRED',
    'ROOT_PATH_CHAIN_NOT_TRUSTED', 'ROOT_REQUIRED', 'SANDBOX_HEALTH_FAILED',
    'SANDBOX_NOT_ACTIVE', 'SANDBOX_NOT_LOOPBACK_ONLY', 'SECRET_OR_STATE_IN_PACKAGE',
    'SHARED_CONTEXT_FAILED', 'SHARED_CONTEXT_REVISION_MISMATCH', 'SHARED_DRIFT',
    'SHARED_PIN_REQUIRED', 'SHUTDOWN_SCHEDULE_PIN', 'SHUTDOWN_TIMER_REQUIRED',
    'SINGLE_OWNER_LOGIN_REQUIRED', 'SITE_CHANGED_BEFORE_CAS', 'SITE_FINAL_BRACE_REQUIRED',
    'SITE_PIN_OR_EXISTING_INCLUDE', 'STAGING_SITE_LINK_MISMATCH', 'STAGING_SITE_PATH_NOT_TRUSTED',
    'STAGING_SITE_REQUIRED', 'SYMLINK_LOCAL_PATH', 'TARGET_DRIFT',
    'TARGET_OR_SHARED_CHECK_FAILED', 'TAR_METADATA_LIMIT', 'TAR_READ_SIZE_LIMIT',
    'TWELVE_CARDS_THREE_SERIES_REQUIRED', 'UNEXPECTED_DIRECTORY', 'UNIT_CONTINUATION_UNSUPPORTED',
    'UNIT_DIRECTIVE_COUNT', 'UNIT_ENV_CAS_DRIFT', 'UNIT_ENV_DRIFT',
    'UNIT_ENV_SYMLINK', 'UNIT_EXEC_DRIFT', 'UNIT_OLD_RELEASE_DRIFT',
    'UNIT_READ_SCOPE_DRIFT', 'UNIT_WRITE_SCOPE_DRIFT', 'UNSAFE_ARCHIVE_PATH',
    'UNSAFE_BROWSER_PATH', 'UNSAFE_PAX_OR_SPARSE', 'VALIDATION_OR_RUNTIME_ERROR',
    'WINDOW_CLOSED', 'WRONG_TARGET',
})


def failure_code(error):
    # Fixed allowlist also rejects uppercase secrets that merely look like codes.
    code = str(error) if type(error) is RuntimeError else ''
    return code if re.fullmatch(r'[A-Z0-9_]+', code) and code in FAILURE_CODES else 'VALIDATION_OR_RUNTIME_ERROR'


def file_sha(path, trusted=False):
    path = h.regular(h.trusted_root_path(path) if trusted else path)
    with path.open('rb') as stream:
        return h.hashlib.file_digest(stream, 'sha256').hexdigest()


def public_files():
    files = [ROOT / 'config.json', ROOT / 'state.sqlite']
    for path in sorted((ROOT / 'inputs').rglob('*')):
        h.no_links(path)
        require(path.is_dir() or path.is_file(), 'PUBLIC_FILE_TYPE')
        if path.is_file():
            files.append(path)
    require(not any((ROOT / ('state.sqlite' + suffix)).exists() for suffix in ('-wal', '-shm', '-journal')), 'PUBLIC_DB_HAS_SIDECAR')
    return {str(path.relative_to(ROOT)): file_sha(path) for path in files}


def show(service, properties=IDENTITY_PROPERTIES):
    return h.command('systemctl', 'show', service, properties).decode()


def observe():
    identity = {key: h.metadata(key) for key in h.TARGET}
    require(identity == h.TARGET, 'WRONG_TARGET')  # Fail before reading host state.
    shared = json.loads(h.command('sudo', '-u', 'chenkuichen', 'env', 'HOME=/home/chenkuichen', 'python3', h.SHARED, 'check'))
    return identity, shared


def baseline(plan):
    h.assert_site_link()
    info = h.regular(LOCK).stat()
    schedule = pathlib.Path('/run/systemd/shutdown/scheduled')
    return {'unitSha256': file_sha(UNIT, True), 'envSha256': file_sha(ENV),
            'protected': {p: file_sha(p) for p in plan['before']['protected']},
            'publicFiles': public_files(), 'lockInode': info.st_ino, 'lockDevice': info.st_dev,
            'p2': show('jcv-agent-bridge-test.service'), 'nginx': show('nginx.service'),
            'shutdownTimer': show(TIMER, TIMER_PROPERTIES),
            'shutdownScheduleSha256': file_sha(schedule) if schedule.exists() else None}


def check_unchanged(plan, before, *, rebound=None):
    actual = baseline(plan)
    expected = dict(before)
    if rebound:
        expected.update(unitSha256=digest(rebound[0]), envSha256=digest(rebound[1]))
    require(actual == expected, 'PROTECTED_OR_IDENTITY_DRIFT')


def transaction(before_bytes, after_bytes, *, read, write, stop, reload, start, verify, save, rollback_start=None):
    """Injectable CAS transaction; receipt stores bytes privately, never logs them."""
    require(read() == before_bytes, 'UNIT_ENV_CAS_DRIFT')
    receipt = {'phase': 'PREPARED', 'before': [base64.b64encode(x).decode() for x in before_bytes],
               'afterSha256': [digest(x) for x in after_bytes]}
    save(receipt)  # Durable 0600 receipt BEFORE stopping or writing anything.
    try:
        stop()
        require(read() == before_bytes, 'UNIT_ENV_CAS_DRIFT')
        verify(False)
        for i, data in enumerate(after_bytes):
            require(read()[i] == before_bytes[i], 'UNIT_ENV_CAS_DRIFT')
            write(i, data)
        reload()
        start()
        verify(True)
        receipt['phase'] = 'RUNTIME_HEALTH_ONLY'
        save(receipt)
        return receipt
    except Exception as error:
        receipt.update(phase='FAILED', failureCode=failure_code(error))
        try:
            state = restore(receipt, read=read, write=write, stop=stop, reload=reload, start=rollback_start or start)
            receipt['restoredState'] = state or 'active'
            verify(False)
            receipt['phase'] = 'ROLLED_BACK'
        except Exception as error:
            receipt.update(phase='ROLLBACK_INCOMPLETE', rollbackFailureCode=failure_code(error))
        save(receipt)
        raise RuntimeError(receipt['phase']) from None


def restore(receipt, *, read, write, stop, reload, start):
    old = tuple(base64.b64decode(x, validate=True) for x in receipt['before'])
    current = read()
    require(len(old) == len(current) == len(receipt['afterSha256']) == 2, 'ROLLBACK_RECEIPT_SHAPE')
    require(all(now == prev or digest(now) == after for now, prev, after in zip(current, old, receipt['afterSha256'])), 'ROLLBACK_CAS_DRIFT')
    stop()
    require(read() == current, 'ROLLBACK_CAS_DRIFT')
    for i, data in enumerate(old):
        require(read()[i] == current[i], 'ROLLBACK_CAS_DRIFT')
        write(i, data)
    reload()
    return start()


def receipt_binding(plan, receipt):
    old = tuple(base64.b64decode(x, validate=True) for x in receipt['before'])
    require(len(old) == 2 and [digest(x) for x in old] == [plan['before']['unitSha256'], plan['before']['envSha256']], 'ROLLBACK_BEFORE_PIN_DRIFT')
    release = str(RELEASES / ('feedback-' + plan['code']['sha256'][:20]))
    root = str(ROOT / ('feedback-' + plan['manifestSha256'][:20]))
    rebound = (rebind_unit(old[0], OLD, release, root), rebind_env(old[1], root))
    require([digest(x) for x in rebound] == receipt['afterSha256'], 'ROLLBACK_AFTER_PIN_DRIFT')


def sealed_directory(path):
    h.trusted_root_path(path.parent)
    h.no_links(path)
    path.mkdir(mode=0o700, exist_ok=False)
    require(path.stat().st_uid == 0, 'RECEIPT_OWNER')


def freeze_tree(path):
    for entry in sorted(path.rglob('*'), reverse=True):
        if entry.is_dir():
            entry.chmod(0o555)
    path.chmod(0o555)


def execute(plan, plan_sha, rollback=False):
    require(os.geteuid() == 0, 'ROOT_REQUIRED')
    if not rollback:
        deadline_open()
    h.trusted_root_path(pathlib.Path(__file__).absolute())
    h.trusted_root_path(HERE / 'install-staging.py')
    require(file_sha(HERE / 'install-staging.py', True) == plan['installerSha256'], 'INSTALLER_HELPER_DRIFT')
    identity, shared = observe()
    require(identity == plan['target'] == h.TARGET and shared.get('status') == 'PASS', 'TARGET_OR_SHARED_CHECK_FAILED')
    if not rollback:
        require(all(shared.get(k) == plan['sharedContext'][k] for k in ('revision', 'stateSha256')), 'SHARED_DRIFT')
    # A separate operator mutex; never flock/unlink the existing service lock.
    h.trusted_root_path(RECEIPTS)
    mutex = RECEIPTS / 'feedback-operator.lock'
    h.no_links(mutex)
    with mutex.open('a+b') as guard:
        os.chmod(mutex, 0o600)
        fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return execute_locked(plan, plan_sha, identity, shared, rollback)


def execute_locked(plan, plan_sha, identity, shared, rollback):
    require(identity == plan['target'] == h.TARGET and shared.get('status') == 'PASS', 'TARGET_OR_SHARED_CHECK_FAILED')
    require(sha(plan_sha), 'PLAN_SHA_REQUIRED')
    receipt_dir = RECEIPTS / ('feedback-' + plan_sha)
    unit_mode, env_mode = stat.S_IMODE(UNIT.stat().st_mode), stat.S_IMODE(ENV.stat().st_mode)
    require(not UNIT.is_symlink() and not ENV.is_symlink(), 'UNIT_ENV_SYMLINK')
    require(ENV.stat().st_uid == 0 and not ENV.stat().st_mode & 0o022, 'ENV_NOT_ROOT_SEALED')
    read = lambda: (h.regular(UNIT).read_bytes(), h.regular(ENV).read_bytes())
    write = lambda i, data: h.atomic((UNIT, ENV)[i], data, (unit_mode, env_mode)[i])
    stop = lambda: h.command('systemctl', 'stop', SERVICE, timeout=60)
    reload = lambda: h.command('systemctl', 'daemon-reload')
    health = {}
    def start():
        deadline_open(reserve=False)
        h.command('systemctl', 'start', SERVICE, timeout=min(45, window_remaining()))
        wait_health(status=health_status,
                    active=lambda budget: b'ActiveState=active\n' in h.command('systemctl', 'show', SERVICE, '--property=ActiveState', timeout=budget),
                    sleep=time.sleep, clock=time.monotonic, remaining=window_remaining,
                    record=lambda seconds: health.update(healthWaitSeconds=seconds))
        return 'active'
    def rollback_start():
        if window_remaining() > 0:
            try:
                return start()
            except Exception:
                if window_remaining() > 0:
                    raise
                # Window closed during start/health: leave P3 stopped.
                stop()
        require(b'ActiveState=inactive\n' in h.command('systemctl', 'show', SERVICE, '--property=ActiveState'), 'ROLLBACK_STOP_REQUIRED')
        return 'stopped'
    receipt_path = receipt_dir / 'rollback.json'
    def save(receipt):
        receipt.update(health)
        h.atomic(receipt_path, (json.dumps(receipt) + '\n').encode(), 0o600)
    if rollback:
        h.trusted_root_path(receipt_path)
        require(stat.S_IMODE(receipt_path.stat().st_mode) == 0o600, 'PRIVATE_RECEIPT_REQUIRED')
        receipt = json.loads(receipt_path.read_bytes())
        require(receipt['planSha256'] == plan_sha and receipt['target'] == h.TARGET and receipt['phase'] in ('PREPARED', 'FAILED', 'ROLLBACK_INCOMPLETE', 'RUNTIME_HEALTH_ONLY'), 'ROLLBACK_RECEIPT_PLAN')
        receipt_binding(plan, receipt)
        before = baseline(plan)  # Fresh protected/public/peer/timer baseline.
        old = tuple(base64.b64decode(x, validate=True) for x in receipt['before'])
        try:
            receipt['restoredState'] = restore(receipt, read=read, write=write, stop=stop, reload=reload, start=rollback_start)
            check_unchanged(plan, dict(before, unitSha256=digest(old[0]), envSha256=digest(old[1])))
            receipt['phase'] = 'ROLLED_BACK'
        except Exception as error:
            receipt.update(phase='ROLLBACK_INCOMPLETE', rollbackFailureCode=failure_code(error))
            save(receipt)
            raise RuntimeError(failure_code(error)) from None
        save(receipt)
        return {'status': 'ROLLED_BACK', 'restoredState': receipt['restoredState'], 'receipt': str(receipt_path)}
    before = baseline(plan)
    validate_pins(plan, {'identity': identity, 'shared': shared, 'before': before})
    require('ActiveState=active\n' in show(SERVICE), 'PRIOR_P3_MUST_BE_ACTIVE')
    # Refuse drop-ins or alternate loaded fragments that could defeat the rebind.
    effective = h.command('systemctl', 'show', SERVICE, '--property=FragmentPath,DropInPaths').decode().splitlines()
    require(set(effective) == {'FragmentPath=' + str(UNIT), 'DropInPaths='}, 'P3_UNIT_OVERRIDE')
    old_bytes = read()
    node_path = re.search(rb'/opt/jcv-podcast-web-sandbox/node/([0-9a-f]{64})/node', old_bytes[0])
    require(node_path and before['protected'].get(node_path[0].decode()) == node_path[1].decode(), 'EXISTING_NODE_PIN_REQUIRED')
    code_tar, code_files = h.validate_archive(plan['code'])
    input_tar, input_files = h.validate_archive(plan['inputs'])
    validate_package(code_files, input_files, read_member(input_tar, 'manifest.json'), read_member(code_tar, 'adapter/package-receipt.json'), plan['manifestSha256'])
    new_root = ROOT / ('feedback-' + plan['manifestSha256'][:20])
    release = RELEASES / ('feedback-' + plan['code']['sha256'][:20])
    new_bytes = (rebind_unit(old_bytes[0], OLD, str(release), str(new_root)), rebind_env(old_bytes[1], str(new_root)))
    require(not release.exists() and not new_root.exists(), 'IMMUTABLE_DESTINATION_EXISTS')
    h.trusted_root_path(RELEASES)
    h.no_links(new_root)
    sealed_directory(receipt_dir)
    def private_save(receipt):
        receipt.update(planSha256=plan_sha, target=h.TARGET)
        save(receipt)
    # Stage failures happen before stop/rebind; old service continues unchanged.
    h.extract_verified(code_tar, code_files, release)
    require(not (release / 'empty-env').exists(), 'EMPTY_ENV_MUST_BE_ABSENT')
    (release / 'empty-env').mkdir(mode=0o555)
    freeze_tree(release)
    new_root.mkdir(mode=0o755)
    h.extract_verified(input_tar, input_files, new_root / 'inputs')
    freeze_tree(new_root / 'inputs')
    h.atomic(new_root / 'config.json', CONFIG, 0o444)
    user = pwd.getpwnam(h.USER)
    require(user.pw_uid != 0, 'NONROOT_SERVICE_REQUIRED')
    for name in ('state', 'artifacts'):
        path = new_root / name
        path.mkdir(mode=0o700)
        os.chown(path, user.pw_uid, user.pw_gid)
    os.chown(new_root, user.pw_uid, user.pw_gid)
    def verify(rebound):
        if rebound:
            deadline_open(reserve=False)
        check_unchanged(plan, before, rebound=new_bytes if rebound else None)
    deadline_open()
    check_unchanged(plan, before)
    transaction(old_bytes, new_bytes, read=read, write=write, stop=stop, reload=reload, start=start, verify=verify, save=private_save, rollback_start=rollback_start)
    return {'status': 'RUNTIME_HEALTH_ONLY', 'receipt': str(receipt_path), 'manifestSha256': plan['manifestSha256'], 'phoneAcceptance': 'NOT_PROVEN'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan')
    parser.add_argument('--plan-sha256', required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--execute', action='store_true')
    mode.add_argument('--rollback', action='store_true')
    args = parser.parse_args()
    require(sha(args.plan_sha256), 'PLAN_SHA_REQUIRED')
    path = h.regular(args.plan)
    require(path.stat().st_size <= 32 * 1024**2, 'PLAN_SIZE')
    if args.execute or args.rollback:
        h.trusted_root_path(path)
    data = path.read_bytes()
    require(digest(data) == args.plan_sha256, 'PLAN_SHA_DRIFT')
    plan = validate_plan(json.loads(data))
    if args.execute or args.rollback:
        result = execute(plan, args.plan_sha256, args.rollback)
    else:
        result = {'status': 'PLAN_SYNTAX_ONLY', 'planSha256': args.plan_sha256, 'deploy': False}
    print(json.dumps(result))


def cli():
    try:
        main()
        return 0
    except Exception as error:
        # Only fixed, reviewed codes may reach stdout; private receipts stay local.
        print(json.dumps({'status': 'STOPPED', 'reason': failure_code(error)}))
        return 2


if __name__ == '__main__':
    sys.exit(cli())
