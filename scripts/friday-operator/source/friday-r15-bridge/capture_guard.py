"""SYNTHETIC Capture -> current R14 R3 adapter seam; no import I/O.

No transaction engine, deployment permit, implicit baseline or scope projection.
Only independently predicted complete captures can release a pinned binding.
"""
from __future__ import annotations

import hashlib
import json
import re

RESERVE = 4 * 1024**3
SNAPSHOT_KEYS = frozenset(('identity', 'shared', 'repo', 'source', 'config',
    'pins', 'dirty', 'runtime', 'protected', 'units', 'timers', 'services',
    'writers', 'lease', 'coverage', 'freeBytes', 'filesystem'))
COVERAGE_KEYS = frozenset(('metadataFresh', 'sharedBothHosts',
    'allDirtyStagedUnstagedUntrackedIgnoredCollisions', 'allAliases',
    'allRuntime', 'allEpisodes', 'sixProtected', 'allInstalledUnitsAndDropins',
    'rootProcFdCgroupFresh', 'allLocksAndLeases', 'allSourceLiveCommittedClosure',
    'capacitySameFilesystem', 'deadlineAbsenceRecorded', 'allLoadedPins'))
CAPTURE_KEYS = frozenset(('snapshot', 'private_catalog', 'contract_gaps',
                          'receipt', 'private_observations'))
OBSERVATION_KEYS = frozenset(('aliases', 'unitProperties', 'cgroups', 'kernelLocks'))
RECEIPT_KEYS = frozenset(('schema', 'evidence', 'at', 'policySha256',
    'snapshotSha256', 'catalogSha256', 'entries', 'contractGaps', 'formal',
    'deployAllowed', 'rootAuditSamples', 'target'))


class Refused(RuntimeError):
    """Static public reason only. Private source values never enter messages."""


def _need(ok, reason):
    if not ok:
        raise Refused(reason)


def _encode(value):
    # Exact JSON types avoid bool == int and lossy dict key/tuple coercions.
    def valid(item):
        if type(item) is dict:
            return all(type(k) is str and valid(v) for k, v in item.items())
        if type(item) is list:
            return all(valid(v) for v in item)
        return item is None or type(item) in (str, int, bool, float)
    try:
        _need(valid(value), 'INVALID_JSON_SCOPE')
        return json.dumps(value, sort_keys=True, separators=(',', ':'),
                          ensure_ascii=True, allow_nan=False)
    except (TypeError, ValueError, OverflowError, RecursionError):
        raise Refused('INVALID_JSON_SCOPE') from None


def _digest(value):
    return hashlib.sha256(_encode(value).encode()).hexdigest()


def _copy(value):
    return json.loads(_encode(value))


def _capture(value):
    try:
        document = vars(value)
    except TypeError:
        raise Refused('FULL_CAPTURE_REQUIRED') from None
    _need(set(document) == CAPTURE_KEYS, 'FULL_CAPTURE_REQUIRED')
    return _copy(document)


def _validate(document):
    snapshot = document['snapshot']
    catalog = document['private_catalog']
    observations = document['private_observations']
    gaps = document['contract_gaps']
    receipt = document['receipt']
    _need(type(snapshot) is dict and set(snapshot) == SNAPSHOT_KEYS,
          'SNAPSHOT_SCOPE_REQUIRED')
    for key in ('identity', 'shared', 'repo', 'source', 'pins', 'dirty', 'runtime',
                'protected', 'units', 'services', 'writers', 'coverage'):
        _need(type(snapshot[key]) is dict and bool(snapshot[key]),
              'NONEMPTY_SNAPSHOT_SCOPE_REQUIRED')
    # Timers may be absent only for the declared deadline; current collector
    # always observes the ten original lanes. Never accept an empty timer scope.
    _need(type(snapshot['timers']) is dict and bool(snapshot['timers']),
          'NONEMPTY_SNAPSHOT_SCOPE_REQUIRED')
    _need(type(snapshot['config']) is str and
          re.fullmatch('[a-f0-9]{64}', snapshot['config']) is not None,
          'CONFIG_DIGEST_REQUIRED')
    _need(set(snapshot['coverage']) == COVERAGE_KEYS and
          all(type(v) is bool for v in snapshot['coverage'].values()),
          'COVERAGE_SCOPE_REQUIRED')
    _need(type(catalog) is dict and bool(catalog) and 'git:index' in catalog and
          'repo:' in catalog, 'PRIVATE_CATALOG_REQUIRED')
    _need(type(observations) is dict and set(observations) == OBSERVATION_KEYS and
          type(observations['unitProperties']) is dict and
          bool(observations['unitProperties']) and
          type(observations['aliases']) is dict and
          type(observations['cgroups']) is dict and
          type(observations['kernelLocks']) is list,
          'PRIVATE_OBSERVATIONS_REQUIRED')
    _need(type(gaps) is list and all(type(g) is str and g for g in gaps),
          'CONTRACT_GAPS_REQUIRED')
    _need(type(receipt) is dict and RECEIPT_KEYS <= set(receipt),
          'RECEIPT_SCOPE_REQUIRED')
    _need(receipt['schema'] == 'friday-r14-collector/v1' and
          receipt['evidence'] in ('SYNTHETIC', 'NATIVE_READ_ONLY_UNREVIEWED') and
          receipt['formal'] is False and receipt['deployAllowed'] is False and
          type(receipt['at']) is str and bool(receipt['at']) and
          type(receipt['rootAuditSamples']) is int and receipt['rootAuditSamples'] == 4,
          'RECEIPT_MODE_INVALID')
    _need(type(receipt['policySha256']) is str and
          re.fullmatch('[a-f0-9]{64}', receipt['policySha256']) is not None and
          type(receipt['target']) is str and
          re.fullmatch('[a-f0-9]{40}', receipt['target']) is not None,
          'RECEIPT_BINDING_INVALID')
    _need(receipt['snapshotSha256'] == _digest(snapshot), 'SNAPSHOT_DIGEST_MISMATCH')
    _need(receipt['catalogSha256'] == _digest({'catalog': catalog, **observations}),
          'CATALOG_DIGEST_MISMATCH')
    _need(type(receipt['entries']) is int and receipt['entries'] == len(catalog) and
          receipt['contractGaps'] == gaps, 'RECEIPT_SCOPE_MISMATCH')
    _need(type(snapshot['filesystem']) is int and snapshot['filesystem'] >= 0,
          'FILESYSTEM_REQUIRED')
    _need(type(snapshot['freeBytes']) is int and snapshot['freeBytes'] > RESERVE,
          'RESERVE')


def _semantic(document):
    # Work only on a private copy. All unknown receipt fields remain compared.
    value = _copy(document)
    value['snapshot'].pop('freeBytes')
    value['receipt'].pop('at')
    # Verified against each complete snapshot above; freeBytes affects this hash.
    value['receipt'].pop('snapshotSha256')
    return _encode(value)


class CaptureGuard:
    """Fresh complete comparison, returning only the independently pinned binding.

    A callable expected supplier is a trusted predictor with no actual argument;
    it runs before fresh collection. It owns journal/phase prediction, never a
    whitelist of patches. The bridge does not confer native execution authority.
    """
    def __init__(self, read_capture, expected_capture, *, binding):
        _need(callable(read_capture), 'FRESH_SUPPLIER_REQUIRED')
        _need(type(binding) is dict and bool(binding), 'NONEMPTY_BINDING_REQUIRED')
        self._binding = _encode(binding)
        self._read = read_capture
        self._predictor = expected_capture if callable(expected_capture) else None
        self._fixed_source = None if self._predictor else expected_capture
        self._fixed = None
        if self._predictor is None:
            self._fixed = _capture(expected_capture)
            _validate(self._fixed)
        self._sequence = 0
        self._receipt = self._public('NOT_SAMPLED')

    def _public(self, status, *, reason=None, expected=None):
        result = {'schema': 'friday-r15-capture-guard/v1', 'evidence': 'SYNTHETIC',
                  'status': status, 'sequence': self._sequence, 'formal': False,
                  'deployAllowed': False, 'runAllowed': False,
                  'nativeAuthorityAvailable': False}
        if reason is not None:
            result['reason'] = reason
        if expected is not None:
            result.update(contractGapCount=len(expected['contract_gaps']),
                          contractGapsSha256=_digest(expected['contract_gaps']),
                          nativeContractGapsUnresolved=True)
        return result

    @property
    def receipt(self):
        return _copy(self._receipt)

    def _fixed_unchanged(self):
        _need(_encode(_capture(self._fixed_source)) == _encode(self._fixed),
              'EXPECTED_MUTATED')

    def __call__(self):
        self._sequence += 1
        self._receipt = self._public('CHECKING')
        expected = None
        try:
            if self._predictor is not None:
                try:
                    prediction = self._predictor()
                except Exception:
                    raise Refused('EXPECTED_PREDICTOR_FAILED') from None
                candidate = _capture(prediction)
                _validate(candidate)
                expected = candidate
            else:
                self._fixed_unchanged()
                expected = _copy(self._fixed)
            try:
                fresh = self._read()
            except Exception:
                raise Refused('CAPTURE_READ_FAILED') from None
            actual = _capture(fresh)
            if self._predictor is None:
                self._fixed_unchanged()
            _validate(actual)
            _need(_semantic(actual) == _semantic(expected), 'FULL_CAPTURE_DRIFT')
            _need(actual['receipt']['evidence'] == 'SYNTHETIC',
                  'NATIVE_AUTHORITY_UNAVAILABLE')
            result = {'stable': json.loads(self._binding),
                      'freeBytes': actual['snapshot']['freeBytes'],
                      'filesystem': actual['snapshot']['filesystem']}
        except Refused as error:
            self._receipt = self._public('REFUSED', reason=str(error), expected=expected)
            raise
        except Exception:
            self._receipt = self._public('REFUSED', reason='INVALID_CAPTURE_INPUT')
            raise Refused('INVALID_CAPTURE_INPUT') from None
        self._receipt = self._public('MATCHED_SYNTHETIC', expected=expected)
        return result
