"""Offline Friday native operator candidate. Import has no I/O or metadata effects.

The production adapter is deliberately unwired. Only explicitly synthetic adapters
can execute this candidate. No release evidence parser lives in this module.
"""
from __future__ import annotations

import argparse
import copy
from dataclasses import dataclass
import hashlib
import json
import math
import re
import time
from typing import Any, Protocol

TARGET = '0e84d230bd81b582d5d92df792de42af36d98ff8'
MANIFEST = '38b9b0abf750c46d47ed4d152b674286fd8679bd3033dee47f8c629f532be52a'
ORIGIN = 'https://github.com/qw2811569/jcv-podcast.git'
REPO = '/home/chenkuichen/app/jcv-podcast'
RESERVE = 4 * 1024**3
DEADLINE = 'friday-cards-deadline'
OLD_LANES = ('recording-preflight', 'postclose', 'biaotai-preview', 'recording-refresh',
             'recording-deadline', 'mainline-deadline', 'author', 'cards', 'mainline-preflight', 'release')
LANES = OLD_LANES + (DEADLINE,)
INSTALL_UNITS = tuple('jcv-podcast-' + lane + '.timer' for lane in (DEADLINE, 'biaotai-preview', 'postclose'))
COVERAGE = ('metadataFresh', 'sharedBothHosts', 'allDirtyStagedUnstagedUntrackedIgnoredCollisions',
            'allAliases', 'allRuntime', 'allEpisodes', 'sixProtected', 'allInstalledUnitsAndDropins',
            'rootProcFdCgroupFresh', 'allLocksAndLeases', 'allSourceLiveCommittedClosure',
            'capacitySameFilesystem', 'deadlineAbsenceRecorded', 'allLoadedPins')
SNAPSHOT_KEYS = {'identity', 'shared', 'repo', 'source', 'config', 'pins', 'dirty', 'runtime',
                 'protected', 'units', 'timers', 'services', 'writers', 'lease', 'coverage',
                 'freeBytes', 'filesystem'}


class Refused(RuntimeError):
    """Public reason codes only; adapters must not include private data in errors."""


def need(ok, code):
    if not ok:
        raise Refused(code)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'),
                                     ensure_ascii=False, allow_nan=False).encode()).hexdigest()


def sha(value):
    return isinstance(value, str) and re.fullmatch('[0-9a-f]{64}', value) is not None


@dataclass
class Plan:
    before: dict
    target: str
    package_sha: str
    operator_sha: str
    reviewed_plan_sha: str
    target_config: str
    unit_shas: dict
    changed_paths: tuple[str, ...]
    backup_upper_bytes: int
    lease_token: str
    deadline_enabled: bool
    deadline_active: bool


@dataclass(frozen=True)
class Permit:
    bindings: dict
    expires_monotonic: float


class GateAdapter(Protocol):
    def authorize(self, request: dict) -> Permit:
        """Verify actual signed exact plan, engineering releases and full CI.

        Must independently load trusted source/evidence, reject missing/stale
        approval, and bind ALL request fields. A boolean releaseGatesSatisfied
        is not this interface. Parser ownership is friday-r13-gates.
        """
        ...


class NativeAdapter(Protocol):
    synthetic: bool
    def capture(self) -> dict:
        """Fresh complete snapshot on EVERY call, no cached /proc/cgroup/units.

        Must collect identity via live metadata; shared check on both hosts;
        Git HEAD/origin/status incl staged-delta hashes/untracked/ignored collisions;
        dirty.stagedDeltaSha hashes staged diff vs HEAD, NOT the raw Git index
        (ff-only changes that index). Preserve raw index privately in backup;
        aliases, all EP/runtime entries incl directories/mode/uid/symlink target;
        six supplied protected paths; every installed unit/template/dropin and
        loaded 11 lane pins; root /proc write FDs, cgroups, locks and owned lease.
        Config raw/credentials remain private: only hashes enter this snapshot.
        All missing permissions, races or omitted scope must raise, never empty.
        """
        ...
    def backup(self, expected: dict, upper: int) -> dict:
        """Exclusive private lossless gzip backup incl dirty/index/config/pin/units
        and all runtime/EP entries. Verify full catalog/content/type/mode/uid/
        symlink, before+after free and stream budget on same filesystem. Return
        receipt only after readback; never copy credentials to development.
        """
        ...
    def verify_backup(self, receipt: dict, expected: dict) -> bool: ...
    def mutate(self, action: 'Action') -> None:
        """CAS expected-before per action, exact own effects only; never runtime
        restore, unlink old lock, stop a service, clean or reset --hard. A
        partial failure must raise; engine then captures fresh state.
        """
        ...
    def verify_lane(self, lane: str) -> dict: ...


class ProductionAdapter:
    """No metadata, cloud, subprocess, environment, file or systemd access."""
    synthetic = False

    def capture(self):
        raise Refused('NEEDS_STAGE_PRODUCTION_ADAPTER_NOT_IMPLEMENTED')

    def backup(self, *args):
        raise Refused('NEEDS_STAGE_PRODUCTION_ADAPTER_NOT_IMPLEMENTED')

    verify_backup = backup
    mutate = backup
    verify_lane = backup


@dataclass(frozen=True)
class Action:
    label: str
    kind: str
    value: Any = None
    lane: str | None = None


def command(kind, *, lane=None, target=None):
    """Build argv only; never runs anything. Closed action set, no shell."""
    if kind == 'ff-only':
        need(target == TARGET, 'TARGET_NOT_FROZEN')
        return ('git', 'merge', '--ff-only', target)
    if kind in ('stop-timer', 'start-timer', 'enable-timer', 'disable-timer', 'verify'):
        need(lane in LANES, 'LANE_NOT_ALLOWED')
        if kind == 'verify':
            return ('node', 'podcast/tools/run-temporary-vm-lane.mjs', '--mode', 'production-vm', '--verify-only', lane)
        return ('systemctl', '--user', kind.split('-')[0], 'jcv-podcast-' + lane + '.timer')
    if kind == 'daemon-reload':
        return ('systemctl', '--user', 'daemon-reload')
    raise Refused('COMMAND_NOT_ALLOWED')


def _unique(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result, 'DUPLICATE_CONFIG_KEY')
        result[key] = value
    return result


def append_deadline_config(raw):
    try:
        value = json.loads(raw, object_pairs_hook=_unique,
                           parse_constant=lambda _: (_ for _ in ()).throw(Refused('NONFINITE_CONFIG')))
    except (ValueError, TypeError, UnicodeDecodeError) as error:
        raise Refused('INVALID_CONFIG_JSON') from error
    need(isinstance(value, dict), 'CONFIG_NOT_OBJECT')
    lanes = value.get('enabledLanes')
    need(isinstance(lanes, list) and all(isinstance(x, str) for x in lanes) and len(lanes) == len(set(lanes)), 'CONFIG_LANES_INVALID')
    if DEADLINE in lanes:
        return raw
    value['enabledLanes'] = lanes + [DEADLINE]
    return (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode()


def replace_pins(raw, old, new):
    result = raw
    for key, env in (('manifest', 'PODCAST_VM_MANIFEST_SHA256'), ('config', 'PODCAST_VM_CONFIG_SHA256')):
        need(sha(old.get(key)) and sha(new.get(key)), 'PIN_SHA_INVALID')
        pattern = rb'^Environment=' + env.encode() + rb'=([a-f0-9]{64})$'
        matches = list(re.finditer(pattern, result, re.M))
        need(len(matches) == 1 and matches[0].group(1).decode() == old[key], 'PIN_AMBIGUOUS_OR_DRIFT')
        start, end = matches[0].span(1)
        result = result[:start] + new[key].encode() + result[end:]
    return result


def project_effect(state, action):
    """Pure expected transitions, never adopt arbitrary post-mutation snapshot."""
    out = copy.deepcopy(state)
    if action.kind == 'lease':
        out['lease'] = action.value
        out['writers']['excludedOwnLease'] = action.value
    elif action.kind == 'timer':
        need(action.lane in LANES and action.lane in out['timers'], 'TIMER_NOT_PRESENT')
        out['timers'][action.lane].update(action.value)
    elif action.kind == 'ff':
        out['repo']['head'] = TARGET
        out['source'] = {'manifest': MANIFEST, 'pins': 453, 'exports': 466, 'liveCommittedExact': True, 'closureExact': True}
    elif action.kind == 'unit':
        name, value = action.value
        need(name in INSTALL_UNITS, 'UNIT_NOT_ALLOWED')
        out['units'][name] = value
        if name == INSTALL_UNITS[0] and DEADLINE not in out['timers']:
            out['timers'][DEADLINE] = {'enabled': False, 'active': False, 'lastTrigger': 'unchanged'}
    elif action.kind == 'config':
        out['config'] = action.value
    elif action.kind == 'pins':
        out['pins']['disk'] = {'manifest': MANIFEST, 'config': out['config']}
    elif action.kind == 'reload':
        out['pins']['loaded'] = {lane: copy.deepcopy(out['pins']['disk']) for lane in LANES}
    else:
        raise Refused('EFFECT_NOT_ALLOWED')
    return out


def _validate_plan(plan):
    need(isinstance(plan, Plan) and plan.target == TARGET, 'PLAN_TARGET_NOT_FROZEN')
    need(all(sha(x) for x in (plan.package_sha, plan.operator_sha, plan.reviewed_plan_sha, plan.target_config)), 'PLAN_BINDING_INVALID')
    need(set(plan.unit_shas) == set(INSTALL_UNITS) and all(sha(x) for x in plan.unit_shas.values()), 'INSTALL_SCOPE_INVALID')
    need(type(plan.backup_upper_bytes) is int and plan.backup_upper_bytes > 0, 'BACKUP_BOUND_INVALID')
    need(bool(plan.lease_token) and isinstance(plan.lease_token, str), 'LEASE_TOKEN_REQUIRED')
    need(type(plan.deadline_enabled) is bool and type(plan.deadline_active) is bool, 'DEADLINE_STATE_INVALID')
    need(plan.deadline_enabled and plan.deadline_active, 'DEADLINE_SUCCESS_PLAN_REQUIRED')
    need(isinstance(plan.changed_paths, tuple) and len(plan.changed_paths) > 0, 'DELTA_EMPTY')
    for path in plan.changed_paths:
        need(isinstance(path, str) and path and not path.startswith('/') and
             all(p not in ('', '.', '..') for p in path.split('/')), 'DELTA_UNSAFE')
    s = plan.before
    need(set(s) == SNAPSHOT_KEYS, 'BASELINE_SCOPE_INVALID')
    need(s['identity'] == {'name': 'jcv-dev', 'project': 'jcv-dev-joyce-20260605', 'instanceId': '6713727124463636319'}, 'BASELINE_IDENTITY_INVALID')
    need(s['shared']['check'] == 'PASS' and type(s['shared']['revision']) is int and sha(s['shared']['stateSha256']), 'BASELINE_SHARED_INVALID')
    need(s['repo']['origin'] == ORIGIN and s['repo']['root'] == REPO and type(s['repo']['uid']) is int and
         re.fullmatch('[a-f0-9]{40}', s['repo']['head']) is not None and s['repo']['targetIsDescendant'] is True and
         s['repo']['head'] != TARGET, 'NEWER_OR_UNINTEGRATED_HEAD_REQUIRES_ROOT')
    need(set(s['coverage']) == set(COVERAGE) and all(s['coverage'][x] is True for x in COVERAGE), 'BASELINE_COVERAGE_INCOMPLETE')
    need(len(s['protected']) == 6 and all(sha(x) for x in s['protected'].values()), 'SIX_PROTECTED_REQUIRED')
    need(not s['dirty']['aliases'], 'DIRTY_ALIAS_NEEDS_STAGE')
    need(not set(plan.changed_paths).intersection(s['dirty']['entries']), 'DIRTY_OVERLAP_NEEDS_REVIEWED_OVERLAY_ADAPTER')
    need(set(s['services']) == set(LANES), 'SERVICE_SCOPE_INVALID')
    need(set(s['timers']) in (set(OLD_LANES), set(LANES)), 'TIMER_SCOPE_INVALID')
    need((DEADLINE in s['timers']) == (INSTALL_UNITS[0] in s['units']), 'DEADLINE_ABSENCE_NOT_RECORDED')
    for timer in s['timers'].values():
        need(set(timer) == {'enabled', 'active', 'lastTrigger'} and type(timer['enabled']) is bool and type(timer['active']) is bool, 'TIMER_STATE_UNSUPPORTED')
    need(sha(s['config']) and sha(s['source']['manifest']) and s['source']['liveCommittedExact'] is True and
         s['source']['closureExact'] is True, 'BASELINE_SOURCE_INVALID')
    pins = {'manifest': s['source']['manifest'], 'config': s['config']}
    need(s['pins']['disk'] == pins and set(s['pins']['loaded']) == set(LANES) and
         all(x == pins for x in s['pins']['loaded'].values()), 'BASELINE_PINS_INVALID')
    need(s['lease'] is None, 'EXISTING_LEASE')
    _idle(s)


def _idle(s):
    for row in s['services'].values():
        need(row['active'] is False and row['pid'] == 0 and row['cgroupPids'] == [], 'WAIT_FOR_NATURAL_IDLE')
    need(all(s['writers'][key] == [] for key in ('proc', 'cgroup', 'gaps', 'locks')), 'WRITER_OR_AUDIT_GAP')
    need(s['writers']['excludedOwnLease'] == s['lease'], 'LEASE_EXCLUSION_MISMATCH')


def _same(actual, expected):
    need(set(actual) == SNAPSHOT_KEYS, 'FRESH_SCOPE_INVALID')
    for key in sorted(SNAPSHOT_KEYS - {'freeBytes'}):
        need(actual[key] == expected[key], 'FRESH_DRIFT_' + key)
    need(type(actual['freeBytes']) is int and actual['freeBytes'] > RESERVE, 'FRESH_CAPACITY_BELOW_RESERVE')
    _idle(actual)


def apply(plan, adapter: NativeAdapter, gates: GateAdapter | None, *, clock=time.monotonic):
    """Execute synthetic transaction. Every mutation is preceded by fresh audit.

    No finally restores timers. Unknown drift stops the transaction. After an
    owned code advance, automatic rollback is deliberately NEEDS_STAGE; no
    blanket runtime restore or guessed reverse checkout is performed.
    """
    expected = None
    baseline = None
    backup = None
    permit = None
    mutations = []
    verified = []
    resumed = []
    code_advanced = False
    unsafe = False

    def audit():
        nonlocal unsafe
        try:
            need(permit is not None and clock() < permit.expires_monotonic, 'RELEASE_PERMIT_EXPIRED')
            current = adapter.capture()
            _same(current, expected)
            if backup is not None:
                need(adapter.verify_backup(backup, baseline) is True, 'BACKUP_READBACK_FAILED')
            return current
        except BaseException:
            unsafe = True
            raise

    def mutate(action):
        nonlocal expected
        audit()
        adapter.mutate(action)
        mutations.append(action.label)
        expected = project_effect(expected, action)

    def restore_old(*, failure=False):
        # Full audit + backup readback immediately before EACH timer mutation.
        lanes = tuple(baseline['timers']) if failure else OLD_LANES
        for lane in lanes:
            for key in ('enabled', 'active'):
                want = baseline['timers'][lane][key]
                if expected['timers'][lane][key] != want:
                    mutate(Action('restore:' + lane + ':' + key, 'timer', {key: want}, lane))
                    if key == 'active' and want:
                        resumed.append(lane)
        audit()

    def result(status, error=None, blockers=()):
        return {'status': status, 'formal': False, 'productionReady': False,
                'evidence': 'SYNTHETIC' if getattr(adapter, 'synthetic', False) else 'NO_NATIVE_EXECUTION',
                'primaryError': error, 'blockers': list(blockers), 'mutations': mutations,
                'verifiedLanes': verified, 'resumedTimers': resumed,
                'timerStateAuthority': 'UNKNOWN_AFTER_DRIFT' if unsafe else 'EXPECTED_LEDGER_ONLY',
                'knownHeldOriginalTimers': [] if baseline is None or expected is None else [
                    lane for lane in baseline['timers'] if baseline['timers'][lane]['active'] and
                    lane in expected['timers'] and not expected['timers'][lane]['active']],
                'deadlineBefore': 'ABSENT' if baseline is None or DEADLINE not in baseline['timers'] else baseline['timers'][DEADLINE]}

    try:
        need(getattr(adapter, 'synthetic', False) is True, 'NEEDS_STAGE_PRODUCTION_ADAPTER_NOT_IMPLEMENTED')
        _validate_plan(plan)
        baseline = copy.deepcopy(plan.before)
        expected = copy.deepcopy(baseline)
        request = {'target': TARGET, 'manifest': MANIFEST, 'runtimePins': 453, 'exports': 466,
                   'packageSha256': plan.package_sha, 'operatorSha256': plan.operator_sha,
                   'reviewedPlanSha256': plan.reviewed_plan_sha, 'baselineSha256': digest(baseline),
                   'planSha256': digest(vars(plan))}
        need(gates is not None, 'RELEASE_GATES_MISSING')
        permit = gates.authorize(copy.deepcopy(request))
        need(isinstance(permit, Permit) and permit.bindings == request and
             type(permit.expires_monotonic) in (int, float) and math.isfinite(permit.expires_monotonic) and clock() < permit.expires_monotonic, 'RELEASE_PERMIT_INVALID')
        current = audit()
        need(current['freeBytes'] > RESERVE + plan.backup_upper_bytes, 'CAPACITY_BEFORE_BACKUP')
        mutations.append('backup')
        backup = adapter.backup(copy.deepcopy(baseline), plan.backup_upper_bytes)
        need(isinstance(backup, dict) and backup.get('verified') is True and
             backup.get('catalogSha256') == digest(baseline) and sha(backup.get('archiveSha256')) and
             backup.get('filesystem') == baseline['filesystem'] and
             type(backup.get('compressedBytes')) is int and 0 < backup['compressedBytes'] <= plan.backup_upper_bytes, 'BACKUP_RECEIPT_INVALID')
        audit()  # must precede lease or timer hold
        mutate(Action('lease-acquire', 'lease', plan.lease_token))
        for lane, row in baseline['timers'].items():
            if row['active']:
                mutate(Action('hold:' + lane, 'timer', {'active': False}, lane))
        audit()
        mutate(Action('ff-only', 'ff'))
        code_advanced = True
        for name in INSTALL_UNITS:
            mutate(Action('install:' + name, 'unit', (name, plan.unit_shas[name])))
        mutate(Action('config-append-deadline', 'config', plan.target_config))
        mutate(Action('two-runtime-pins', 'pins'))
        mutate(Action('daemon-reload', 'reload'))
        for lane in LANES:
            audit()
            response = adapter.verify_lane(lane)
            need(isinstance(response, dict) and response.get('exit') == 0 and response.get('ok') is True and response.get('lane') == lane, 'VERIFY_ONLY_FAILED_' + lane)
            verified.append(lane)
        audit()
        restore_old()
        for key, value in (('enabled', plan.deadline_enabled), ('active', plan.deadline_active)):
            if expected['timers'][DEADLINE][key] != value:
                mutate(Action('deadline:' + key, 'timer', {key: value}, DEADLINE))
        mutate(Action('lease-release', 'lease', None))
        audit()
        return result('SYNTHETIC_TRANSACTION_VERIFIED')
    except BaseException as error:
        # Do not echo arbitrary adapter exception text (may contain local secrets).
        primary = str(error) if isinstance(error, Refused) else 'ADAPTER_EXCEPTION_' + type(error).__name__
        if not mutations:
            return result('REFUSED_BEFORE_MUTATION', primary)
        if unsafe:
            return result('HELD_REQUIRES_OWNER', primary, ('FRESH_DRIFT_NO_FURTHER_MUTATION',))
        try:
            audit()  # error branch must recheck every field + backup + permit
            if code_advanced:
                return result('HELD_REQUIRES_OWNER', primary, ('NEEDS_STAGE_CODE_ROLLBACK',))
            restore_old(failure=True)
            if expected['lease'] == plan.lease_token:
                mutate(Action('lease-release', 'lease', None))
            audit()
            return result('FAILED_RESTORED_BEFORE_CODE', primary)
        except BaseException as recovery_error:
            code = str(recovery_error) if isinstance(recovery_error, Refused) else type(recovery_error).__name__
            return result('HELD_REQUIRES_OWNER', primary, ('RECOVERY_BLOCKED_' + code,))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--action', choices=('inspect', 'apply', 'restore'), default='inspect')
    args = parser.parse_args(argv)
    if args.action != 'inspect':
        print(json.dumps({'status': 'REFUSED_BEFORE_MUTATION', 'reason': 'NEEDS_STAGE_EXACT_PLAN_GATES_FRESH_BASELINE_AND_PRODUCTION_ADAPTER', 'formal': False, 'evidence': 'SYNTHETIC_OFFLINE_CLI_REFUSAL'}))
        return 2
    print(json.dumps({'status': 'OFFLINE_CANDIDATE', 'target': TARGET, 'runtimePins': 453, 'exports': 466,
                      'applyAllowed': False, 'formal': False, 'productionAdapter': 'NEEDS_STAGE', 'evidence': 'SYNTHETIC_OFFLINE_INSPECT'}))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
