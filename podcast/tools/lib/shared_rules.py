"""Fail-closed loader for podcast/tools/lib/shared-rules.json (Python 3.9+ stdlib only)."""
import json
from pathlib import Path

SHARED_RULES_PATH = Path(__file__).resolve().with_name('shared-rules.json')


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
    return parsed


def rule(key_path, rules=None, file_path=None):
    src = str(SHARED_RULES_PATH if file_path is None else Path(file_path))
    cur = SHARED_RULES if rules is None else rules
    for part in key_path.split('.'):
        if not isinstance(cur, dict) or part not in cur:
            raise RuntimeError('%s: 缺欄位 %s' % (src, key_path))
        cur = cur[part]
    if not isinstance(cur, str) or not cur.strip():
        raise RuntimeError('%s: 欄位 %s 必須是非空字串' % (src, key_path))
    return cur


SHARED_RULES = load_shared_rules()
