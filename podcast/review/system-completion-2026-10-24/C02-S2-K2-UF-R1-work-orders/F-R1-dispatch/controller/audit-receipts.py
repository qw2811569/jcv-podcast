"""Read-only native JSON structure/variant audit; no product imports or calls."""
from pathlib import Path
from collections import Counter
import datetime as dt
import hashlib
import json
import math
import re

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
B = Path('podcast/review/system-completion-2026-10-24')
OUT = Path(__file__).resolve().parent
ORIGINALS = OUT / 'native-author-originals'
SCHEMA_PATH = ROOT / B / 'C02-S2-K2-U2-F-readiness/shared-receipt-schema.json'
schema = json.loads(SCHEMA_PATH.read_text())


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def type_ok(name, value):
    return {'null': value is None, 'object': isinstance(value, dict), 'array': isinstance(value, list), 'string': isinstance(value, str), 'boolean': isinstance(value, bool), 'integer': isinstance(value, int) and not isinstance(value, bool), 'number': isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)}.get(name, False)


def check(rule, value, path='$'):
    if rule is True:
        return []
    if rule is False:
        return [path + ': false schema']
    if '$ref' in rule:
        node = schema
        assert rule['$ref'].startswith('#/')
        for part in rule['$ref'][2:].split('/'):
            node = node[part.replace('~1', '/').replace('~0', '~')]
        return check(node, value, path)
    errors = []
    if 'type' in rule:
        types = rule['type'] if isinstance(rule['type'], list) else [rule['type']]
        if not any(type_ok(t, value) for t in types):
            return [path + ': wrong type ' + repr(types)]
    if 'const' in rule and value != rule['const']:
        errors.append(path + ': const mismatch')
    if 'enum' in rule and value not in rule['enum']:
        errors.append(path + ': enum mismatch')
    for key, count in [('anyOf', 1), ('oneOf', 1)]:
        if key in rule:
            successes = sum(not check(r, value, path) for r in rule[key])
            if successes < count or key == 'oneOf' and successes != 1:
                errors.append(path + ': ' + key + ' no valid branch')
    for sub in rule.get('allOf', []):
        errors.extend(check(sub, value, path))
    if 'if' in rule:
        choice = rule.get('then') if not check(rule['if'], value, path) else rule.get('else')
        if choice is not None:
            errors.extend(check(choice, value, path))
    if 'not' in rule and not check(rule['not'], value, path):
        errors.append(path + ': prohibited branch')
    if isinstance(value, dict):
        errors.extend(path + ': missing ' + k for k in rule.get('required', []) if k not in value)
        props = rule.get('properties', {})
        for k, v in value.items():
            if k in props:
                errors.extend(check(props[k], v, path + '.' + k))
            elif rule.get('additionalProperties') is False:
                errors.append(path + ': unknown ' + k)
        for key, op in [('minProperties', lambda a, b: a < b), ('maxProperties', lambda a, b: a > b)]:
            if key in rule and op(len(value), rule[key]):
                errors.append(path + ': ' + key)
    if isinstance(value, list):
        for key, op in [('minItems', lambda a, b: a < b), ('maxItems', lambda a, b: a > b)]:
            if key in rule and op(len(value), rule[key]):
                errors.append(path + ': ' + key)
        if rule.get('uniqueItems') and len({json.dumps(v, sort_keys=True) for v in value}) != len(value):
            errors.append(path + ': duplicate item')
        if 'items' in rule:
            for i, v in enumerate(value):
                errors.extend(check(rule['items'], v, path + '[' + str(i) + ']'))
    if isinstance(value, str):
        if 'pattern' in rule and not re.search(rule['pattern'], value):
            errors.append(path + ': pattern mismatch')
        for key, op in [('minLength', lambda a, b: a < b), ('maxLength', lambda a, b: a > b)]:
            if key in rule and op(len(value), rule[key]):
                errors.append(path + ': ' + key)
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        for key, op in [('minimum', lambda a, b: a < b), ('maximum', lambda a, b: a > b), ('exclusiveMinimum', lambda a, b: a <= b), ('exclusiveMaximum', lambda a, b: a >= b)]:
            if key in rule and op(value, rule[key]):
                errors.append(path + ': ' + key)
    return errors


assert not (OUT / 'receipt-schema-and-variants.json').exists()
inventory = json.loads((OUT / 'native-inventory.json').read_text())
path = ORIGINALS / 'case-receipts.json'
result = {'schema': 'F-R1-native-receipt-structure-and-variant-readback/v1', 'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'task': inventory['task'], 'source_schema_path': str(SCHEMA_PATH), 'source_schema_sha256': sha(SCHEMA_PATH.read_bytes()), 'product_execution': False, 'product_apply': False, 'source_accepted': False}
if not path.exists():
    result.update({'case_receipts_delivered': False, 'negative': 'No native case-receipts.json'})
else:
    value = json.loads(path.read_text())
    errors = check(schema, value)
    expected = json.loads((ROOT / B / 'C02-S2-K2-U2-F-test-work-orders/case-partition.json').read_text())['owners']['F']['finiteIDs']
    cases = value.get('cases', [])
    seen = [c.get('finiteID') for c in cases]
    variants = []
    zero_delta_negatives = []
    for case in cases:
        calls = case.get('invocations', [])
        actuals = []
        for call in calls:
            actual = call.get('actual', {})
            error = actual.get('error')
            actuals.append({'entry': call.get('entry'), 'API_parameters_json': call.get('API_parameters_json'), 'outcome': actual.get('outcome'), 'error': error, 'callback_delta': call.get('callback_delta'), 'clock': call.get('clock'), 'before_capture_point': call.get('before', {}).get('capture_point'), 'after_capture_point': call.get('after', {}).get('capture_point'), 'timing': call.get('timing')})
            delta = call.get('canonical_delta', {})
            if delta.get('expected_zero') and any(delta.get(k) for k in ['created', 'removed', 'bytes_changed', 'sha_changed', 'inode_changed']):
                zero_delta_negatives.append({'finiteID': case.get('finiteID'), 'entry': call.get('entry'), 'delta': delta})
        variants.append({'finiteID': case.get('finiteID'), 'status': case.get('status'), 'invocation_count': len(calls), 'actual_invocations': actuals, 'raw_location': case.get('raw_location'), 'source': case.get('source')})
    result.update({'case_receipts_delivered': True, 'case_receipts_bytes': path.stat().st_size, 'case_receipts_sha256': sha(path.read_bytes()), 'schema_structural_error_count': len(errors), 'schema_structural_errors_first100': errors[:100], 'schema_boundary': 'Read-only checks of referenced required/closed properties, types, enum/const, alternatives/conditionals, items/pattern/limits. Runtime semantic truth is checked separately against raw/source; no green product claim.', 'expected_count': 39, 'actual_case_rows': len(cases), 'case_status_counts': dict(Counter(c.get('status') for c in cases)), 'missing_IDs': sorted(set(expected) - set(seen)), 'unexpected_IDs': sorted(set(seen) - set(expected)), 'duplicate_IDs': [k for k, n in Counter(seen).items() if n > 1], 'empty_invocation_IDs': [c.get('finiteID') for c in cases if not c.get('invocations')], 'expected_zero_actual_delta_negatives': zero_delta_negatives, 'variant_readbacks': variants, 'top_execution': value.get('execution'), 'proof_view': value.get('proof_view'), 'seed': value.get('seed'), 'source_tree': value.get('source_tree')})
(OUT / 'receipt-schema-and-variants.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({k: v for k, v in result.items() if k in ['case_receipts_delivered', 'actual_case_rows', 'case_status_counts', 'schema_structural_error_count', 'schema_structural_errors_first100', 'missing_IDs', 'empty_invocation_IDs', 'expected_zero_actual_delta_negatives']}), flush=True)
