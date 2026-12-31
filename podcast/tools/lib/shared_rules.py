"""Fail-closed loader for podcast/data/shared-rules.json (Python 3.9+ stdlib only)."""
import json
from pathlib import Path
import re

SHARED_RULES_PATH = Path(__file__).resolve().parents[2] / 'data' / 'shared-rules.json'
_EXPECTED_SCHEMA = 'jcv-podcast-shared-rules/v1'
_SHA256_RE = re.compile(r'^[0-9a-f]{64}$')
_TWSE_STRING_KEYS = (
    'no_data_status',
    'holiday_openapi_url',
    'holiday_year_url_template',
    'holiday_years_schema',
    'holiday_trading_name_pattern',
    'holiday_closed_text_pattern',
)
_ARCHIVED_YEARS = ('2026', '2027')
_VERSION_KEYS = (
    'biaotai_rule_a2',
    'biaotai_rule_a3',
    'selection_policy_a2',
    'selection_policy_a3',
    'selected_prefix_preflight',
    'selected_prefix_union_preflight',
    'episode_slot_contract',
    'market_calendar_contract',
    'q1_latent_profile_id',
    'q2_entry_policy',
    'q2_publication_provenance',
    'r065_policy_version',
    'r065_policy_sha256',
    'q1_daily_one_side_buy',
    'q1_sector_confirmation',
    'editorial_intake_postclose',
    'biaotai_app_raw',
    'biaotai_app_raw_complete',
    'sector_board',
    'ambush_data',
    'drive_candidate_runtime',
    'drive_card_materials',
    'drive_card_receive',
    'ig_independent_visual_read',
    'ig_live_fetch',
    'vm_runtime_manifest',
)


def _require_non_empty_string(obj, key, field_path, file_path):
    if key not in obj:
        raise RuntimeError('%s: 缺欄位 %s' % (file_path, field_path))
    value = obj[key]
    if not isinstance(value, str) or not value.strip():
        raise RuntimeError('%s: 欄位 %s 必須是非空字串' % (file_path, field_path))
    return value


def _require_sha256(obj, key, field_path, file_path):
    value = _require_non_empty_string(obj, key, field_path, file_path)
    if not _SHA256_RE.fullmatch(value):
        raise RuntimeError('%s: 欄位 %s 必須是 64 位小寫 hex SHA-256' % (file_path, field_path))
    return value


def _assert_regex(pattern, field_path, file_path):
    try:
        re.compile(pattern)
    except re.error as err:
        raise RuntimeError('%s: 欄位 %s 不是合法正規表示式（%s）' % (file_path, field_path, err))


def load_shared_rules(path=None):
    file_path = str(SHARED_RULES_PATH if path is None else Path(path))
    try:
        raw = Path(file_path).read_text(encoding='utf-8')
    except OSError as err:
        raise RuntimeError('%s: 無法讀取共用規則檔（%s）' % (file_path, err))
    try:
        parsed = json.loads(raw)
    except ValueError as err:
        raise RuntimeError('%s: 共用規則檔不是合法 JSON（%s）' % (file_path, err))
    if not isinstance(parsed, dict):
        raise RuntimeError('%s: 頂層必須是 JSON 物件' % file_path)
    schema = _require_non_empty_string(parsed, 'schema', 'schema', file_path)
    if schema != _EXPECTED_SCHEMA:
        raise RuntimeError('%s: 欄位 schema 必須是 %s，實為 %s' % (file_path, _EXPECTED_SCHEMA, schema))

    twse_raw = parsed.get('twse')
    if 'twse' not in parsed or not isinstance(twse_raw, dict):
        raise RuntimeError('%s: 欄位 twse 缺失或不是 JSON 物件' % file_path)
    twse = {}
    for key in _TWSE_STRING_KEYS:
        twse[key] = _require_non_empty_string(twse_raw, key, 'twse.%s' % key, file_path)
    if '{year}' not in twse['holiday_year_url_template']:
        raise RuntimeError('%s: 欄位 twse.holiday_year_url_template 必須包含 {year}' % file_path)
    _assert_regex(twse['holiday_trading_name_pattern'], 'twse.holiday_trading_name_pattern', file_path)
    _assert_regex(twse['holiday_closed_text_pattern'], 'twse.holiday_closed_text_pattern', file_path)

    archived_raw = twse_raw.get('archived_holidays')
    if 'archived_holidays' not in twse_raw or not isinstance(archived_raw, dict):
        raise RuntimeError('%s: 欄位 twse.archived_holidays 缺失或不是 JSON 物件' % file_path)
    archived = {}
    for year in _ARCHIVED_YEARS:
        entry_path = 'twse.archived_holidays.%s' % year
        if year not in archived_raw or not isinstance(archived_raw[year], dict):
            raise RuntimeError('%s: 欄位 %s 缺失或不是 JSON 物件' % (file_path, entry_path))
        entry = archived_raw[year]
        archived[year] = {
            'relative_path': _require_non_empty_string(entry, 'relative_path', '%s.relative_path' % entry_path, file_path),
            'sha256': _require_sha256(entry, 'sha256', '%s.sha256' % entry_path, file_path),
        }
    for year, entry in archived_raw.items():
        if year in archived:
            continue
        entry_path = 'twse.archived_holidays.%s' % year
        if not isinstance(entry, dict):
            raise RuntimeError('%s: 欄位 %s 必須是 JSON 物件' % (file_path, entry_path))
        archived[year] = {
            'relative_path': _require_non_empty_string(entry, 'relative_path', '%s.relative_path' % entry_path, file_path),
            'sha256': _require_sha256(entry, 'sha256', '%s.sha256' % entry_path, file_path),
        }
    twse['archived_holidays'] = archived

    versions_raw = parsed.get('versions')
    if 'versions' not in parsed or not isinstance(versions_raw, dict):
        raise RuntimeError('%s: 欄位 versions 缺失或不是 JSON 物件' % file_path)
    versions = {}
    for key in _VERSION_KEYS:
        versions[key] = _require_non_empty_string(versions_raw, key, 'versions.%s' % key, file_path)
    _require_sha256(versions_raw, 'r065_policy_sha256', 'versions.r065_policy_sha256', file_path)

    return {
        'schema': _EXPECTED_SCHEMA,
        'twse': twse,
        'versions': versions,
    }


SHARED_RULES = load_shared_rules()
