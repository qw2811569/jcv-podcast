"""Shared TPEx ledger picker and structure validation (Python 3.9+)."""
import json
from pathlib import Path
from typing import Any, Callable, Optional, Tuple


class TpexLedgerError(ValueError):
    pass


def load_tpex_ledger(ledger_path: Path, live_path: Optional[Path] = None, *,
                     exists_fn: Optional[Callable[[Path], bool]] = None,
                     read_fn: Optional[Callable[[Path], str]] = None) -> Tuple[Optional[dict[str, Any]], Optional[Path]]:
    exists, read_text = exists_fn or (lambda p: p.exists()), read_fn or (lambda p: p.read_text(encoding="utf-8"))
    chosen = live_path if (live_path and exists(live_path)) else (ledger_path if exists(ledger_path) else None)
    if chosen is None: return None, None
    try: doc = json.loads(read_text(chosen))
    except Exception as exc: raise TpexLedgerError(f"TPEx ledger JSON 損壞（{chosen}）：{exc}") from exc
    if not isinstance(doc, dict) or not isinstance(doc.get("events"), dict) or ("excluded" in doc and not isinstance(doc["excluded"], list)):
        raise TpexLedgerError(f"TPEx ledger 結構不合法或缺少 events（{chosen}）")
    return doc, chosen
