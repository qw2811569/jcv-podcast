#!/usr/bin/env python3
"""「誰先表態」常設掃描器。

規則版本：v5 2026-08-14（Q2 新進價格門檻 + Round 6/7 其餘規則）。
①②、標籤與退場的合議出處：`.tmp/shorts-analysis/trio-review.md` 的
「誰先表態機制修正」三節，以及 `.tmp/shorts-analysis/qwen-biaotai-out.md`。
③④由主持人於 2026-08-09 定案。文件只引用本 docstring；規則以本檔實作為
唯一權威。

完整規則：

1. 資料與宇宙
   - 上市法人用 TWSE T86；上櫃法人用 TPEx insti/dailyTrade。外資、投信
     都由股換算為張，逐日保留後再算週合計與最後兩日合計。
   - 價量用 TWSE MI_INDEX、TPEx dailyQuotes；上市對加權 FMTQIK、上櫃
     對櫃買 tradingIndex。只收四碼普通股，收盤至少 5 元、週日均成交額
     至少新台幣 0.5 億元。
   - 除權息用上市 TWT49U/TWT49UDetail、上櫃 tpex_exright_prepost 逐事件還原；
     MI_INDEX 的 X 只是無比價記號，不得把停牌後恢復交易誤當除權息。
     所有日期由 YYYY-MM-DD 經 datetime 轉換，禁止手算時間戳。

2. ①②雙買訊號（節目是否講過不參與 eligibility）
   - ①（event-aware return 絕對值 <=3%；有已驗公司行動用 adjusted，無事件用 raw，
     未驗為 UNKNOWN 並 fail-closed）：弱側股本比 >=0.02%、弱側名目金額
     >=NT$1,000 萬，取代 F/T 各 500 張；q>=0.02 與最後兩個交易日
     recent2_F>0、recent2_T>0 不動。股本比只用 TWSE
     `已發行普通股數或TDR原股發行股數`／TPEx `IssueShares`，缺值 ABORT。
   - ②（raw price stage >3%）用前一個完整、已公開 episode 的公開 Q2 席
     判定 entry class，不讀中文 status label，也不拿 history 的全 trigger pool
     冒充公開席。續訊號沿用 F>=500 張、T>=500 張；新進訊號改為 R_raw>20%，
     取代 F/T 各 500 張。週雙買、q>=0.02、recent2 雙正與 common/regime gates
     全部保留。門檻依 raw price stage 選，不依 building 最後落在哪個
     display bucket 選。
   - 每個市場用自己的基準自動判斷 regime：基準週跌幅 < -3% 是修正週，
     否則是正常週。修正週價格 gate 為 excess > -2pp（上市）或 > -6pp
     （上櫃）；正常週為 raw price return <= +2%（真埋伏）或 excess > +5pp
     （相對強勢）。

3. 四格與分數
   - ①按 weak_share_ratio、q、weak_ntd、persistence、stock_id 排序；A1
     q-first 同週只做 shadow。②仍以 raw return 與 typed entry class 判門檻。
   - 分數沿用合議公式的還原總報酬 R_adj：C=clamp(q/0.25)、
     A=clamp((alpha-2)/8)、U=clamp((8-R_adj)/8)、M=clamp(R_adj/8)；
     latent_score=100*C*A*U，
     expressed_score=100*C*A*M。raw score 不受節目歷史影響。
   - ③「外資投信雙賣＋股價還撐著」：F<0、T<0；最後兩日
     recent2_F<0、recent2_T<0；|excess|<=5pp；弱側股本比 >=0.10%，
     取代 500 張。無敘事均衡 gate。
   - ④「看戲別當佈局」：一買一賣；最後兩日兩邊各自延續本週方向；
     |R_raw|<=3%；弱側股本比 >=0.10%，取代雙側 1,000 張；並要求
     5*min(|F|,|T|)>=max(|F|,|T|)，只收兩側可比的對做。
   - ③④排序 B 純式都是 min(|F|,|T|)*1000/已發行普通股數；不乘均衡度、
     不乘貼近零。
   - display_score=raw_lane_score*0.85^(min(N,3)-1)。四格各最多 2 檔；
     產業集中只揭露，不是 eligibility、rank 或席次 gate。同產業可占兩席，
     未入席者沿用 overflow。④ public capacity 與 shadow top-k
     由 hash-bound policy 控制，預設 public=2、shadow=2；④ 只有在 policy 宣告
     `q4_disclosure=required` 且歷史紀錄 payload 完整時才可發布。另輸出卡面小字
     overflow_display，最多 3 檔且只含代號、status pill 與「席次讓位」。
   - A3 sector-first 是非預設 prospective candidate，只有明確傳入 A3 policy 才啟用。
     它保留 A2 Q1 base trigger 與完整 stock-first shadow，但公開 Q1 先要求實際交易週
     每一天外資、投信皆嚴格正買，再逐候選剔除同 group 全部 A2 Q1 latent
     co-candidates，只收同 benchmark 且通過 common base gates 的至少 3 檔 peers，
     以 micro-pp 定點數要求 leave-candidate-out excess 中位數 >0，最後交回原 A2
     lexicographic rank。任一日 0／賣超、catch-all id／label 任一命中都 fail-closed；
     peers 的法人同步仍只揭露、不當門檻。交集後可留 0–2 席、不補位，同 sector
     仍可占兩席；舊 A2／歷史 episode 不回算。
   - 公開 roster 必須通過 selected-prefix preflight；第一輪只產 PENDING，第二輪
     以 `--selection-preflight <receipt.json>` 機械套用 PASS/HARD_BLOCK prefix。

4. 標籤與開獎連結
   - 上一個歷史週窗未觸發、本週觸發：新訊號。
   - 連續觸發：續訊號・第 N 週，顯示 N 上限為 3；實際
     streak 另存數字。
   - 續訊號本週 F+T 小於上週 F+T 的 50%：續訊號・衰退，並保留前週
     買量供卡面比較。最後一日任一方轉賣另標 last_day_fading，不得寫
     「持續買」。
   - history.json 的 called_in 是編輯／開獎 metadata，不是資格條件。命中時
     產生「EPxx 已點名開獎・本週 +/-x%」連結；已點名且 excess>15pp、仍在
     已發動格，該 label 直接加「已表態完・追高別上」。

5. 退場四條（只要命中即不占榜位，完整 evidence 仍保留）
   1) 外資投信雙買訊號翻轉或失效：任一方週淨賣，或 v2 籌碼確認 gate
      不再成立。
   2) 前週已發動，本週跌回埋伏格且收盤低於前週收盤：表態失敗。
   3) 連續第 3 週未創前週新高：強制衰退；第 4 週仍未創高：退場。
      標籤顯示永遠 N<=3。
   4) 既有訊號收盤跌破 20 個交易日簡單移動平均（月線）：硬退，不等籌碼
      翻轉。新訊號首週只揭露月線位置，不用退場規則倒推取消首次觸發。

6. 歷史與輸出
   - 每次成功執行在 `biaotai-history.json` 以 episode+週窗 upsert 本週完整
     訊號摘要；重跑同一週不製造重複週。called_in 只由人工編輯，不由掃描
     器自行猜測或刪除。
   - ③④在 B 排序後、席次前，會依正式 `ep*/published-calls.json` 的
     (stock_id, quadrant, selection_week_end) 做同股同格 8 個完整交易週
     cooldown；不同格不擋，且不看前次 verdict。原始排序、前次 call_id/verdict
     與完整 evidence 全保留。
   - 每個資料 gate 成功週在 policy ledger append 完整日期星期、policy/input hashes、
     raw pool、cooldown 後 pool與 shadow ranks；ABORT 週不計。
   - 輸出 `ep<N>/biaotai-scan.json`、`biaotai-scan.md`，包含埋伏主榜、
     已發動榜、流出要避榜、看戲別當佈局榜、overflow_display、完整 overflow、
     退場名單、雙市場計數、逐檔 evidence、來源 URL 與完整西元日期／星期。
     官方回應日期不符、任一市場
     缺正式交易日資料，或目標交易日未涵蓋時直接 ABORT，禁止拿錯年份／
     舊日資料補敘事。
R065（EP64／2026-10-16(Fri) 起）：②④合格池依收盤距 MA20 絕對百分比排序；
③先週還原報酬及超額均 <=0，再依同排序補滿。新排序只影響公開席次，資格、
冷卻與 Q1 policy 不變；合格池至少兩檔發滿兩檔，不足則有幾檔發幾檔，零檔沿用空格。
舊排序走同源 prefix 作背景對照，同樣不因合格池不足兩檔阻擋。
"""

from __future__ import annotations

import argparse
import csv
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from enum import Enum
import hashlib
import json
import math
import os
import re
import ssl
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterable, NamedTuple
from zoneinfo import ZoneInfo
sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.tpex_ledger import TpexLedgerError, load_tpex_ledger


RULE_VERSION = "v5.1-a2-provisional-r1-2026-08-15"
A3_RULE_VERSION = "v5.2-a3-sector-first-r1-2026-08-23"
A2_SELECTION_POLICY_VERSION = "a2-provisional-r1-2026-08-15"
A3_SELECTION_POLICY_VERSION = "a3-sector-first-r1-2026-08-23"
MICRO_PP_SCALE = 1_000_000
SELECTION_EXPERIMENT_CONTRACT_VERSION = "selected-prefix-union-preflight-v1"
SELECTION_EXPERIMENT_ID = "q1-a2-live-vs-a1-shadow"
EPISODE_CONTRACT_VERSION = "episode-slot-contract-v1"
MARKET_CALENDAR_CONTRACT_VERSION = "dual-market-session-calendar-v1"
COMPANY_PROFILE_REPLAY_CONTRACT_VERSION = "company-profile-pinned-intake-replay-v1"
# 官方盤後定價交易 14:30 收盤。早於這個時點抓到的公司基本資料是盤中觀測，
# 不能宣稱是「那個交易日收盤後所知」，回放一律只收盤後觀測。
COMPANY_PROFILE_REPLAY_MIN_OBSERVED_HHMM = (14, 30)
# TWSE t187ap03_L 的出表日期實測會落後選股日一個交易日（EP52：as-of 09-04、出表 09-03）。
# 再舊就不是「當時所知的最新」，是拿舊週資料補敘事，一律拒收。
COMPANY_PROFILE_REPLAY_MAX_LAG_SESSIONS = 1
COMPANY_PROFILE_REPLAY_ENDPOINTS = {
    "twse_master": "TWSE t187ap03_L",
    "tpex_master": "TPEx mopsfin_t187ap03_O",
    "twse_recent_listings": "TWSE company/newlisting",
}
COMPANY_PROFILE_REPLAY_URLS = {
    "twse_master": "https://openapi.twse.com.tw/v1/opendata/t187ap03_L",
    "tpex_master": "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O",
    "twse_recent_listings": (
        "https://www.twse.com.tw/rwd/zh/company/newlisting?response=json"
    ),
}
COMPANY_PROFILE_REPLAY_CACHE_NAMES = {
    "twse_master": "twse_ind.replay.json",
    "tpex_master": "tpex_ind.replay.json",
    "twse_recent_listings": "twse_newlisting.replay.json",
}
# One key name shared by the producer (pending source_hashes), the receipt verifier
# and the tests, so a rename cannot silently unbind the two passes.
COMPANY_PROFILE_SOURCE_HASH_KEY = "company_profile_source"
COMPANY_PROFILE_SOURCE_IDENTITY_CONTRACT_VERSION = (
    "company-profile-source-identity-v1"
)
SELECTION_EXPERIMENT_Q1_PROFILE_ID = "quadrants-v2.q1-latent@1"
SELECTION_EXPERIMENT_Q1_PROFILE_SNAPSHOT: dict[str, Any] = {
    "direction": "outperform",
    "threshold": {
        "metric": "excess_return_vs_taiex_total_return_pp",
        "hit": "excess > +2",
        "partial": "-2 <= excess <= +2",
        "miss": "excess < -2",
    },
}
SELECTION_EXPERIMENT_BENCHMARK = (
    "individual_total_return_minus_TAIEX_total_return_index_pp"
)
Q2_ENTRY_POLICY_VERSION = "q2-entry-r1-2026-08-14"
Q2_NEW_ENTRY_RAW_RETURN_THRESHOLD_PCT = 20.0
Q2_CONTINUATION_MIN_LOTS = 500.0
Q2_ENTRY_POLICY_OWNER_OVERRIDE_EPISODE = 46
# EP38 predates the published_at field. It remains valid for the pre-existing Q3/Q4
# cooldown only; a null timestamp is never enough for Q2 continuation provenance.
Q34_LEGACY_NULL_PUBLISHED_AT_EPISODES = frozenset({"EP38"})
# Q2 continuation provenance v2 (Codex R8 §4, signed by Codex R8 and Claude R9,
# 2026-10-03). An owner confirmation proves the card was posted; its recorded_at
# is "when we learned", never a publication timestamp. New weeks carry the
# typed evidence; weeks already preregistered in the old shape replay in the old
# shape, and the 18 historical ledger lines are never rewritten.
Q2_PUBLICATION_PROVENANCE_CONTRACT = "q2-publication-provenance/v2"
Q2_OWNER_EVIDENCE_KINDS = frozenset({
    "owner_confirmed_exact_ledger",
    "owner_confirmed_reviewed_post",
})
Q2_PUBLICATION_EVIDENCE_KINDS = Q2_OWNER_EVIDENCE_KINDS | {"published_at"}
Q2_LEGACY_BASELINE_FIELDS = (
    "source_episode",
    "source_selection_week_end",
    "source_selection_week_end_label",
    "source_published_calls_path",
    "source_published_calls_sha256",
    "source_scan_path",
    "source_scan_sha256",
    "source_published_at",
    "public_q2_stock_ids",
)
Q2_V2_BASELINE_EXTRA_FIELDS = (
    "publication_provenance_contract",
    "source_publication_evidence",
    "source_owner_confirmation_recorded_at",
    "source_publication_proof_refs",
)
Q2_ENTRY_POLICY: dict[str, Any] = {
    "policy_version": Q2_ENTRY_POLICY_VERSION,
    "entry_class_source": "latest_prior_published_episode_public_q2_seats",
    "new": {
        "rule_id": "q2_new_raw_weekly_return_gt_20",
        "raw_return_operator": ">",
        "raw_return_threshold_pct": Q2_NEW_ENTRY_RAW_RETURN_THRESHOLD_PCT,
        "replaces_foreign_and_trust_each_500_lots": True,
    },
    "continuation": {
        "rule_id": "q2_continuation_foreign_and_trust_each_at_least_500_lots",
        "foreign_min_lots": Q2_CONTINUATION_MIN_LOTS,
        "trust_min_lots": Q2_CONTINUATION_MIN_LOTS,
    },
    "shared_gates": [
        "weekly_dual_buy",
        "q_at_least_0_02",
        "recent2_both_positive",
        "common_pass",
        "regime_price_gate",
    ],
    "adoption": {
        "owner_override_episode": Q2_ENTRY_POLICY_OWNER_OVERRIDE_EPISODE,
        "prospective_review_starts_after_episode": (
            Q2_ENTRY_POLICY_OWNER_OVERRIDE_EPISODE
        ),
        "prospective_review_episode_type": "fri_even_episode",
        "owner_override_counts_toward_prospective_review": False,
    },
}
# 所有價格衍生指標中最長的回看窗（交易日）。公司行動的取數範圍必須 ≥ 這個數字。
# 目前最長的是 MA20；加 ma60／布林／RSI／年線時**必須同步調大**，
# 否則會重演 2026-07-26 的上櫃 178 檔漏還原（回看窗 20 天但只抓觀察窗 5 天）。
MAX_LOOKBACK_DAYS = 20
USER_AGENT = {"User-Agent": "Mozilla/5.0 (biaotai-v2; official-market-data)"}
WEEKDAY_EN = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
WEEKDAY_ZH = ("一", "二", "三", "四", "五", "六", "日")
_TAXONOMY_PATH = Path(__file__).resolve().parent.parent / "data" / "sector-taxonomy.json"
DEFAULT_POLICY_PATH = (
    Path(__file__).resolve().parent.parent
    / "data"
    / "biaotai-policy-q34-r6-2026-08-09.json"
)
R065_POLICY_VERSION = "q34-r7-2026-10-11"
R065_POLICY_PATH = DEFAULT_POLICY_PATH.with_name("biaotai-policy-q34-r7-2026-10-11.json")
R065_POLICY_SHA256 = "aecdbf04257605b5f0cbaba23b432c667221c45e8673ee926d2d2f70c8634b48"


def policy_path_for_episode(episode: int) -> Path:
    return R065_POLICY_PATH if episode >= 64 else DEFAULT_POLICY_PATH


def validate_seat_policy_adoption(policy: dict[str, Any], episode: int, slot: date) -> None:
    if episode < 64:
        if policy.get("policy_version") == R065_POLICY_VERSION or "public_seat_selection" in policy:
            raise DataAbort("R065 policy 與生效集數不一致")
        return
    if policy.get("policy_version") != R065_POLICY_VERSION:
        raise DataAbort("R065 policy 與生效集數不一致")
    if episode >= 64 and slot < date(2026, 10, 16):
        raise DataAbort("R065 不得在 2026-10-16(Fri) 前生效")


# 掃描排名以這裡的月線絕對乖離為準，biaotai-seat-policy.mjs 另算一次核對公開席次。
def ma20_distance_pct(row: dict[str, Any]) -> float:
    price = row.get("price", {})
    close, ma20 = price.get("end_close"), price.get("ma20")
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v <= 0 for v in (close, ma20)):
        return float("inf")
    return abs(close / ma20 - 1) * 100


# 第三象限以這裡的排序為準，biaotai-seat-policy.mjs 獨立驗算，包括同分順序。
def rank_public_seats(rows: list[dict[str, Any]], quadrant: int) -> list[dict[str, Any]]:
    def key(item: tuple[int, dict[str, Any]]) -> tuple[Any, ...]:
        index, row = item
        metrics = row.get("metrics", row)
        a, e = metrics.get("adjusted_return_pct"), metrics.get("excess_pct_points")
        preferred = all(not isinstance(v, bool) and isinstance(v, (int, float)) and math.isfinite(v) and v <= 0 for v in (a, e))
        return (0 if quadrant != 3 or preferred else 1, ma20_distance_pct(row), index, str(row["stock_id"]))
    return [row for _, row in sorted(enumerate(rows), key=key)]


DEFAULT_SELECTION_POLICY_PATH = (
    Path(__file__).resolve().parent.parent
    / "data"
    / "biaotai-selection-policy-a2-r1-2026-08-15.json"
)
DEFAULT_EPISODE_REGISTRY_PATH = Path(__file__).resolve().parent.parent / "episode-registry.json"
DEFAULT_EPISODE_TYPES_PATH = Path(__file__).resolve().with_name("episode-types.json")
ISSUED_SHARES_FIELDS = {
    "上市": "已發行普通股數或TDR原股發行股數",
    "上櫃": "IssueShares",
}
REQUIRED_POLICY_FIELDS = {
    "schema_version",
    "policy_version",
    "q1_share_floor",
    "q1_weak_ntd_floor",
    "q3_share_floor",
    "q4_share_floor",
    "q4_narrative_ratio",
    "ranking",
    "q4_public_capacity",
    "q4_shadow_top_k",
    "same_quadrant_cooldown_complete_weeks",
    "review_after_valid_complete_weeks",
    "shares_source",
}
try:
    _TAXONOMY_BYTES = _TAXONOMY_PATH.read_bytes()
    SECTOR_TAXONOMY = json.loads(_TAXONOMY_BYTES)
    INDUSTRY_NAMES = SECTOR_TAXONOMY["official_industry_fallback"]["names"]
    SECTOR_TAXONOMY_SHA256 = hashlib.sha256(_TAXONOMY_BYTES).hexdigest()
except (FileNotFoundError, KeyError, json.JSONDecodeError) as _taxonomy_error:
    raise SystemExit(
        f"找不到官方產業 fallback {_TAXONOMY_PATH}；不得讓 JS/Python 各自維護一份 map"
    ) from _taxonomy_error


class SignalEntryClass(str, Enum):
    """Q2 identity derived from prior published seats, never presentation copy."""

    NEW = "new"
    CONTINUATION = "continuation"


class Q2EntryGate(NamedTuple):
    policy_version: str
    entry_class: SignalEntryClass
    rule_id: str
    passed: bool

    def as_dict(self) -> dict[str, Any]:
        return {
            "policy_version": self.policy_version,
            "entry_class": self.entry_class.value,
            "rule_id": self.rule_id,
            "passed": self.passed,
        }


class DataAbort(RuntimeError):
    """官方資料日期、內容或覆蓋不符合規則時立即中止。"""


class CompanyProfileAsOfMismatch(DataAbort):
    """公司基本資料格式正確，但內嵌日期落後於 selection as-of。"""


def parse_iso_date(value: str) -> date:
    try:
        parsed = date.fromisoformat(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"日期必須是 YYYY-MM-DD：{value}") from exc
    if parsed.year < 2000:
        raise argparse.ArgumentTypeError(f"拒絕可疑年份：{value}")
    return parsed


def parse_episode_ref(value: str) -> int:
    match = re.fullmatch(r"ep([1-9]\d*)", value, flags=re.IGNORECASE)
    if not match:
        raise argparse.ArgumentTypeError(f"集號要寫成 ep<N>（例如 ep44）：{value}")
    return int(match.group(1))


def compact(day: date) -> str:
    return day.strftime("%Y%m%d")


def slash(day: date) -> str:
    return day.strftime("%Y/%m/%d")


def date_label(day: date) -> str:
    return f"{day.isoformat()}({WEEKDAY_EN[day.weekday()]})"


def date_label_zh(day: date) -> str:
    return f"{day.isoformat()}（星期{WEEKDAY_ZH[day.weekday()]}）"


def roc_slash_to_iso(value: Any) -> str | None:
    match = re.fullmatch(r"\s*(\d{3})/(\d{2})/(\d{2})\s*", str(value or ""))
    if not match:
        return None
    return f"{int(match.group(1)) + 1911:04d}-{match.group(2)}-{match.group(3)}"


def roc_compact_to_iso(value: Any) -> str | None:
    digits = re.sub(r"\D", "", str(value or ""))
    if len(digits) != 7:
        return None
    return f"{int(digits[:3]) + 1911:04d}-{digits[3:5]}-{digits[5:7]}"


def roc_chinese_to_iso(value: Any) -> str | None:
    match = re.fullmatch(r"\s*(\d{3})年(\d{2})月(\d{2})日\s*", str(value or ""))
    if not match:
        return None
    return f"{int(match.group(1)) + 1911:04d}-{match.group(2)}-{match.group(3)}"


def strip_html(value: Any) -> str:
    return re.sub(r"<[^>]+>", "", str(value if value is not None else "")).strip()


def number(value: Any) -> float | None:
    raw = strip_html(value).replace(",", "").strip()
    if raw in {"", "--", "---", "X", "+", "-", "尚未公告"}:
        return None
    try:
        parsed = float(raw)
    except ValueError:
        return None
    return parsed if math.isfinite(parsed) else None


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def publication_proof_ref(role: str, file: Path, repo_root: Path) -> dict[str, Any]:
    """Typed proof reference: repo-root relative `podcast/...` path and exact bytes."""
    data = file.read_bytes()
    return {
        "role": role,
        "path": str(file.relative_to(repo_root)),
        "sha256": hashlib.sha256(data).hexdigest(),
        "bytes": len(data),
    }


def canonical_proof_refs(refs: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Sorted, de-duplicated proof refs so the same evidence always hashes alike."""
    unique = {
        (str(ref["path"]), str(ref["role"]), str(ref["sha256"]), int(ref["bytes"])): ref
        for ref in refs
    }
    return [
        {"role": role, "path": path, "sha256": sha256, "bytes": size}
        for path, role, sha256, size in sorted(unique)
    ]


def issued_common_shares(row: dict[str, Any], market: str) -> float:
    """Return the official issued-common-shares field; never derive a denominator.

    This is deliberately one small behavioral seam. The mutation gate replaces the
    marked assignment in a temporary copy with paid-in-capital/par and must turn red.
    """
    field = ISSUED_SHARES_FIELDS.get(market)
    if field is None:
        raise DataAbort(f"未知市場，無法選股數欄位：{market}")
    # ISSUED_SHARES_SOURCE: mutation gate anchors this exact direct-field read.
    value = number(row.get(field))
    if value is None or value <= 0:
        stock_id = str(
            row.get("公司代號") or row.get("SecuritiesCompanyCode") or "unknown"
        ).strip()
        raise DataAbort(
            f"{market} {stock_id} 專屬股數欄位 {field} 缺值／非正數；"
            "不得以實收資本額÷面額或 0 代替"
        )
    return value


def resolve_q4_disclosure(policy: dict[str, Any]) -> dict[str, Any] | None:
    """Return the card payload only when the required disclosure is complete."""
    if policy.get("q4_disclosure") != "required":
        return None
    payload = policy.get("q4_disclosure_payload")
    if not isinstance(payload, dict) or payload.get("requirement") != "required":
        return None

    historical = payload.get("historical_record")
    count_fields = (
        "published_count",
        "opened_count",
        "pending_count",
        "tie_count",
        "effective_denominator",
        "hit_count",
        "miss_count",
    )
    if not isinstance(historical, dict) or any(
        isinstance(historical.get(field), bool)
        or not isinstance(historical.get(field), int)
        or historical[field] < 0
        for field in count_fields
    ):
        return None
    if (
        historical["published_count"]
        != historical["opened_count"] + historical["pending_count"]
        or historical["opened_count"]
        != historical["tie_count"] + historical["effective_denominator"]
        or historical["effective_denominator"]
        != historical["hit_count"] + historical["miss_count"]
    ):
        return None

    if set(payload) != {
        "requirement",
        "record_source",
        "historical_record",
        "opened_pairs",
        "card_copy",
    }:
        return None
    source = payload.get("record_source")
    if (
        not isinstance(source, dict)
        or source.get("quadrant") != 4
        or source.get("join_key") != "call_id"
        or not isinstance(source.get("published_calls"), list)
        or not source["published_calls"]
        or not isinstance(source.get("verdicts"), list)
        or any(not isinstance(item, str) or not item for item in source["published_calls"] + source["verdicts"])
    ):
        return None

    pairs = payload.get("opened_pairs")
    if not isinstance(pairs, list):
        return None
    required_call_fields = {
        "call_id",
        "stock_id",
        "name",
        "excess_pp",
        "verdict",
    }
    calls: list[dict[str, Any]] = []
    for pair in pairs:
        if (
            not isinstance(pair, dict)
            or not str(pair.get("episode") or "").strip()
            or not isinstance(pair.get("calls"), list)
            or not pair["calls"]
        ):
            return None
        calls.extend(pair["calls"])
    if len(calls) != historical["opened_count"]:
        return None
    for call in calls:
        if (
            not isinstance(call, dict)
            or set(call) != required_call_fields
            or not str(call["call_id"]).strip()
            or not str(call["stock_id"]).strip()
            or not str(call["name"]).strip()
            or call["verdict"] not in {"大中", "中", "平手", "失準"}
            or isinstance(call["excess_pp"], bool)
            or not isinstance(call["excess_pp"], (int, float))
            or not math.isfinite(float(call["excess_pp"]))
        ):
            return None
    if len({str(call["call_id"]) for call in calls}) != len(calls):
        return None
    if sum(call["verdict"] in {"大中", "中"} for call in calls) != historical["hit_count"]:
        return None
    if sum(call["verdict"] == "平手" for call in calls) != historical["tie_count"]:
        return None
    if sum(call["verdict"] == "失準" for call in calls) != historical["miss_count"]:
        return None

    expected_copy = (
        f"④ 歷史發布 {historical['published_count']} 筆，其中 "
        f"{historical['pending_count']} 筆尚未開獎；已開獎 "
        f"{historical['opened_count']} 筆為 {historical['hit_count']} 中、"
        f"{historical['tie_count']} 平手、{historical['miss_count']} 失準。"
    )
    if payload.get("card_copy") != expected_copy:
        return None
    return payload


def load_policy(path: Path) -> tuple[dict[str, Any], str]:
    if not path.exists():
        raise DataAbort(f"找不到誰先表態 policy：{path}")
    try:
        policy = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise DataAbort(f"誰先表態 policy 無法解析：{path}：{exc}") from exc
    if not isinstance(policy, dict):
        raise DataAbort(f"誰先表態 policy 必須是 JSON object：{path}")
    missing = sorted(REQUIRED_POLICY_FIELDS - set(policy))
    if missing:
        raise DataAbort(f"誰先表態 policy 缺欄位：{', '.join(missing)}")
    if policy["schema_version"] != 1:
        raise DataAbort(f"不支援的 policy schema：{policy['schema_version']}")
    if policy["shares_source"] != "issued_common_shares_field":
        raise DataAbort("shares_source 只能是 issued_common_shares_field")
    if policy["ranking"] != "weak_share_ratio":
        raise DataAbort("ranking 只能是 weak_share_ratio")
    disclosure_mode = policy.get("q4_disclosure")
    if (
        disclosure_mode is not None
        and disclosure_mode is not False
        and disclosure_mode != "required"
    ):
        raise DataAbort("policy q4_disclosure 只能是 required、false 或未設")
    if disclosure_mode == "required" and resolve_q4_disclosure(policy) is None:
        raise DataAbort("policy q4_disclosure=required 但歷史揭露 payload 不完整")
    for key in ("q1_share_floor", "q3_share_floor", "q4_share_floor"):
        value = policy[key]
        if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
            raise DataAbort(f"policy {key} 必須是正數")
    if (
        isinstance(policy["q1_weak_ntd_floor"], bool)
        or not isinstance(policy["q1_weak_ntd_floor"], (int, float))
        or policy["q1_weak_ntd_floor"] <= 0
    ):
        raise DataAbort("policy q1_weak_ntd_floor 必須是正數")
    if (
        isinstance(policy["q4_narrative_ratio"], bool)
        or not isinstance(policy["q4_narrative_ratio"], (int, float))
        or policy["q4_narrative_ratio"] <= 0
    ):
        raise DataAbort("policy q4_narrative_ratio 必須是正數")
    for key in (
        "q4_public_capacity",
        "q4_shadow_top_k",
        "same_quadrant_cooldown_complete_weeks",
        "review_after_valid_complete_weeks",
    ):
        value = policy[key]
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise DataAbort(f"policy {key} 必須是非負整數")
    if policy.get("policy_version") == R065_POLICY_VERSION:
        if sha256_file(path) != R065_POLICY_SHA256:
            raise DataAbort("R065 policy bytes drift")
        q2_ref = policy["public_seat_selection"]["q2_policy"]
        if sha256_file(R065_POLICY_PATH.parent.parent / q2_ref["path"]) != q2_ref["sha256"]:
            raise DataAbort("R065 Q2 seat policy bytes drift")
    return policy, sha256_file(path)


def _repo_relative_path(path: Path) -> str:
    """把路徑寫成相對 podcast/ 的形式；落在 podcast/ 外就退回檔名。

    2026-08-21：舊版寫 `str(path.resolve())`，於是 ep46/biaotai-scan.json 這種
    tracked artifact 裡存著 `/Users/<人名>/app/test/...`，只在一台機器上有效。
    """
    podcast_root = Path(__file__).resolve().parent.parent
    resolved = Path(path).resolve()
    try:
        return str(resolved.relative_to(podcast_root))
    except ValueError:
        return resolved.name


def validate_curated_taxonomy_structure(
    taxonomy: dict[str, Any], taxonomy_contract: dict[str, Any]
) -> None:
    """Enforce the A3 policy's structural limits on human-curated groups."""
    groups = taxonomy.get("groups")
    if not isinstance(groups, dict):
        raise DataAbort("A3 sector taxonomy groups 必須是 object")
    structure = taxonomy_contract["curated_group_structure"]
    code_pattern = re.compile(structure["stock_id_pattern"])
    reserved_prefix = taxonomy_contract["official_industry_id_prefix"]
    catch_all = taxonomy_contract["catch_all_fail_closed"]
    forbidden_group_ids = {
        *(str(value) for value in catch_all["group_ids"]),
        *(str(value) for value in catch_all["group_labels"]),
    }
    owner_by_stock_id: dict[str, str] = {}
    for group_id, raw_stock_ids in groups.items():
        if (
            not isinstance(group_id, str)
            or not group_id
            or group_id.startswith(reserved_prefix)
            or group_id in forbidden_group_ids
        ):
            raise DataAbort(f"A3 curated group id 不合法／保留：{group_id}")
        if not isinstance(raw_stock_ids, list) or not raw_stock_ids:
            raise DataAbort(f"A3 curated group {group_id} 不得為空")
        stock_ids = [str(value) for value in raw_stock_ids]
        if any(not code_pattern.fullmatch(stock_id) for stock_id in stock_ids):
            raise DataAbort(f"A3 curated group {group_id} 含非四碼普通股代號")
        if len(stock_ids) != len(set(stock_ids)):
            raise DataAbort(f"A3 curated group {group_id} 內 stock_id 重複")
        for stock_id in stock_ids:
            previous = owner_by_stock_id.get(stock_id)
            if previous is not None:
                raise DataAbort(
                    f"A3 curated stock {stock_id} 同時屬於 {previous}／{group_id}"
                )
            owner_by_stock_id[stock_id] = group_id


def load_selection_policy(path: Path) -> tuple[dict[str, Any], str]:
    """Load a supported, separately hash-bound Q1 selection contract."""
    if not path.exists():
        raise DataAbort(f"找不到 selection policy：{path}")
    try:
        policy = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise DataAbort(f"selection policy 無法解析：{path}：{exc}") from exc
    if not isinstance(policy, dict) or policy.get("schema_version") != 1:
        raise DataAbort("selection policy 必須是 schema_version=1 的 JSON object")
    policy_version = policy.get("policy_version")
    if policy_version not in {
        A2_SELECTION_POLICY_VERSION,
        A3_SELECTION_POLICY_VERSION,
    }:
        raise DataAbort("selection policy_version 不支援")
    if policy.get("q1_ranking") != [
        "weak_share_ratio_desc",
        "q_weaker_side_over_adv_desc",
        "weak_ntd_desc",
        "persistence_desc",
        "stock_id_asc",
    ]:
        raise DataAbort("Q1 ranking 必須是 weak_share→q→weak_ntd→persistence→stock_id")
    if policy_version == A2_SELECTION_POLICY_VERSION:
        if policy.get("sector_concentration") != {
            "selection_gate": False,
            "mode": "disclosure_only",
            "capacity_effect": "none",
        }:
            raise DataAbort("A2 產業集中只能揭露，不得影響選股")
    else:
        expected_price_stage = {
            "rule": "abs(event_aware_return_pct) <= 3.0",
            "lower_bound_pct": -3.0,
            "upper_bound_pct": 3.0,
            "corporate_action_present_basis": "adjusted_return_pct",
            "corporate_action_absent_basis": "raw_return_pct",
            "unverified_action_status": "UNKNOWN",
        }
        if policy.get("q1_price_stage") != expected_price_stage:
            raise DataAbort("A3 不得改動 A2 Q1 event-aware price eligibility")
        if policy.get("q1_daily_accumulation") != {
            "contract_version": "q1-daily-one-side-buy-v1",
            "selection_gate": True,
            "scope": "q1_only",
            "rule": (
                "foreign_lots > 0 or trust_lots > 0 on every actual trading day"
            ),
            "weekly_dual_buy_prerequisite": "inherited_from_a2_q1_eligibility",
            "trading_day_basis": "scanner_verified_actual_trading_days",
            "zero_lots": (
                "not_positive_for_that_side; the other side must be > 0"
            ),
            "daily_buy_cap_lots": None,
            "quantity_interpretation": (
                "continuity_only; small-buy size is not mechanically defined"
            ),
        }:
            raise DataAbort(
                "A3 Q1 必須逐交易日至少一方正買；既有 A2 週雙買條件不變"
            )
        sector = policy.get("q1_sector_confirmation")
        expected_sector = {
            "contract_version": "q1-sector-confirmation-v1",
            "mode": "leave_candidate_out_peer_price_confirmation_before_a2_rank",
            "universe_source": "full_frozen_evidence",
            "taxonomy": {
                "path": "data/sector-taxonomy.json",
                "version": "2026-07-29",
                "sha256": (
                    "f4297b2bbf852290aa6f580b262b9b5a"
                    "e82d729ceadd2bd40129cfae2b274a43"
                ),
                "membership_precedence": [
                    "curated_topic_taxonomy",
                    "official_industry_fallback",
                    "catch_all",
                ],
                "official_industry_id_prefix": "industry:",
                "catch_all_fail_closed": {
                    "group_ids": [
                        "其他",
                        "未分類",
                        "industry:20",
                        "industry:31",
                        "industry:19",
                    ],
                    "group_labels": [
                        "其他",
                        "未分類",
                        "其他電子",
                        "綜合",
                    ],
                },
                "curated_group_structure": {
                    "stock_membership_cardinality": "zero_or_one",
                    "stock_id_pattern": r"^[1-9][0-9]{3}$",
                    "empty_groups": "fail_closed",
                    "duplicate_stock_ids_within_group": "fail_closed",
                    "duplicate_stock_ids_across_groups": "fail_closed",
                    "official_industry_prefix_reserved": True,
                    "catch_all_id_or_label": "fail_closed",
                    "benchmark_partition_stage": "after_taxonomy_membership",
                },
            },
            "peer_universe": {
                "ordinary_share_source": (
                    "scanner_evidence_already_filtered_to_ordinary"
                ),
                "common_base_gates": [
                    "liquidity_at_least_50m",
                    "close_at_least_5",
                    "corporate_action_verified",
                ],
                "benchmark_partition": {
                    "match_fields": ["identity", "name"],
                    "candidate_market_benchmarks": {
                        "上市": {
                            "identity": "twse_fmtqik",
                            "name": "加權價指數 FMTQIK",
                        },
                        "上櫃": {
                            "identity": "tpex_trading_index",
                            "name": "櫃買價指數 tradingIndex",
                        },
                    },
                    "mixed_benchmark_group_behavior": (
                        "partition_per_candidate_not_group_abort"
                    ),
                },
            },
            "peer_confirmation": {
                "candidate_exclusion_key": "stock_id",
                "candidate_exclusion_scope": (
                    "all_q1_latent_candidates_in_same_group"
                ),
                "excluded_co_candidate_field": (
                    "excluded_co_candidate_stock_ids"
                ),
                "eligible_peers_min": 3,
                "metric_source": "excess_pct_points",
                "fixed_point": {
                    "scale_micro_pp_per_pp": 1_000_000,
                    "evidence_field": "excess_micro_pp",
                    "quantization": "round_half_away_from_zero",
                    "negative_zero": "normalize_to_zero",
                    "peer_median_field": "peer_median_micro_pp_x2",
                    "median_including_candidate_field": (
                        "median_including_candidate_micro_pp_x2"
                    ),
                    "lco_delta_field": "lco_delta_micro_pp_x2",
                    "lco_delta_definition": (
                        "peer_median_minus_median_including_candidate"
                    ),
                },
                "aggregation": "median",
                "even_count_rule": "sum_two_middle_in_micro_pp_x2",
                "operator": ">",
                "threshold_micro_pp_x2": 0,
            },
            "institutional_sync": {
                "selection_gate": False,
                "mode": "disclosure_only",
                "fields": [
                    "weekly_dual_buy",
                    "recent2_both_positive",
                ],
            },
            "selection_effect": {
                "q1_candidate_intersection_required": True,
                "post_intersection_ranking": "q1_ranking",
                "public_seats_min": 0,
                "public_seats_max": 2,
                "padding": "forbidden",
                "same_sector_multiple_seats": True,
            },
        }
        if sector != expected_sector:
            raise DataAbort("A3 sector confirmation contract 不符")
        if policy.get("q1_shadow") != {
            "policy_version": A2_SELECTION_POLICY_VERSION,
            "mode": "stock_first_without_sector_confirmation",
            "ranking": policy["q1_ranking"],
        }:
            raise DataAbort("A3 shadow 必須是 A2 stock-first ranking")
        if policy.get("status") != "prospective_candidate":
            raise DataAbort("A3 尚未驗證優於 A2，只能是 prospective_candidate")
        if policy.get("known_limitations") != {
            "curated_groups_total": 12,
            "curated_groups_structurally_unconfirmable_under_min_3_peers": 6,
            "structural_reason": (
                "group_size_below_4_before_candidate_and_benchmark_exclusions"
            ),
            "expected_confirmation_basis": "mostly_official_industry_fallback",
            "interpretation": "prospective_structure_not_superiority_evidence",
        }:
            raise DataAbort("A3 known limitations 必須明列 curated taxonomy 結構限制")
        if policy.get("rule_version") != A3_RULE_VERSION:
            raise DataAbort("A3 rule_version 不符")
        if SECTOR_TAXONOMY_SHA256 != sector["taxonomy"]["sha256"]:
            raise DataAbort("A3 policy pin 的 sector taxonomy raw sha256 不符")
        validate_curated_taxonomy_structure(SECTOR_TAXONOMY, sector["taxonomy"])
    if policy.get("q3_semantics", {}).get("machine_key") != (
        "foreign_trust_dual_sell_price_not_materially_lagging_market"
    ):
        raise DataAbort("A2 Q3 machine semantics 不符")
    if policy.get("selected_prefix_preflight", {}).get("contract_version") != (
        "selected-prefix-preflight-v1"
    ):
        raise DataAbort("A2 selected-prefix preflight contract 不符")
    capacities = policy.get("public_capacity")
    if capacities != {"q1": 2, "q2": 2, "q3": 2, "q4": 2}:
        raise DataAbort("A2 每格公開席次必須固定為 0–2")
    return policy, sha256_file(path)


def load_episode_contract_snapshot(
    *,
    episode: int,
    selection_slot_date: date,
    registry_path: Path,
    types_path: Path,
) -> dict[str, Any]:
    """Load the canonical episode registry/type; never infer slot from episode parity."""
    try:
        registry = json.loads(registry_path.read_text(encoding="utf-8"))
        episode_types = json.loads(types_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise DataAbort(f"canonical episode contract 無法解析：{exc}") from exc
    episode_arg = f"ep{episode}"
    entry = registry.get("episodes", {}).get(episode_arg)
    if not isinstance(entry, dict) or entry.get("episode") != episode:
        raise DataAbort(f"episode registry 裡 {episode_arg} 不存在；禁止 parity fallback")
    slot_type = entry.get("slot_type")
    type_snapshot = episode_types.get("types", {}).get(slot_type)
    if (
        slot_type not in {"wed", "fri"}
        or not isinstance(type_snapshot, dict)
        or type_snapshot.get("id") != slot_type
        or type_snapshot.get("expected_weekday") != slot_type
    ):
        raise DataAbort(f"{episode_arg} canonical slot/type contract 不一致")
    if slot_type == "fri":
        exception = entry.get("exception")
        raw_slot = (
            entry.get("air_date")
            if exception is None
            else exception.get("original_slot")
            if isinstance(exception, dict)
            else None
        )
        try:
            canonical_slot = date.fromisoformat(str(raw_slot)[:10])
        except ValueError as exc:
            source = (
                "air_date"
                if exception is None
                else "exception.original_slot"
            )
            raise DataAbort(
                f"{episode_arg} registry {source} 缺有效 YYYY-MM-DD"
            ) from exc
        if canonical_slot.weekday() != 4:
            raise DataAbort(
                f"{episode_arg} canonical Friday selection slot 不是 calendar Friday"
            )
        if canonical_slot != selection_slot_date:
            raise DataAbort(
                f"--week-end {selection_slot_date.isoformat()} 未綁定 "
                f"{episode_arg} canonical selection slot {canonical_slot.isoformat()}"
            )
    payload = {
        "contract_version": EPISODE_CONTRACT_VERSION,
        "episode": episode_arg,
        "slot_type": slot_type,
        "registry_entry": entry,
        "type_snapshot": type_snapshot,
        "source_hashes": {
            "episode_registry": sha256_file(registry_path),
            "episode_types": sha256_file(types_path),
        },
    }
    return {**payload, "snapshot_sha256": canonical_payload_sha256(payload)}


def materialize_selected_prefix_receipt(
    path: Path,
    *,
    ranked_rows: dict[str, list[dict[str, Any]]],
    selection_slot_date: date,
    market_as_of_date: date,
    selection_policy_sha256: str,
    selection_policy_version: str = A2_SELECTION_POLICY_VERSION,
    q234_policy_sha256: str | None = None,
    episode_contract_snapshot_sha256: str | None = None,
    market_calendar_snapshot_sha256: str | None = None,
    owner_override_exclusion: dict[str, Any] | None = None,
    shadow_ranked_rows: list[dict[str, Any]] | None = None,
    experiment_required: bool = False,
    experiment_snapshot_sha256: str | None = None,
    experiment_issuance_contract: dict[str, Any] | None = None,
    taxonomy_sha256: str | None = None,
    sector_context_sha256: str | None = None,
    company_profile_source_sha256: str | None = None,
) -> tuple[dict[str, Any], dict[str, list[dict[str, Any]]]]:
    """Fail closed while materializing a runner receipt into the canonical scan."""
    try:
        episode_root = path.parent.resolve(strict=True)
        receipt_realpath = path.resolve(strict=True)
        receipt_realpath.relative_to(episode_root)
    except (OSError, ValueError) as exc:
        raise DataAbort(
            "selected-prefix receipt realpath 逃出 episode canonical raw root"
        ) from exc
    try:
        receipt = json.loads(receipt_realpath.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise DataAbort(f"selected-prefix receipt 無法解析：{path}：{exc}") from exc
    if not isinstance(receipt, dict):
        raise DataAbort("selected-prefix receipt 必須是 JSON object")
    if (
        receipt.get("contract_version") != "selected-prefix-preflight-v1"
        or receipt.get("gate") != "PASS"
    ):
        raise DataAbort("selected-prefix receipt 未 PASS")
    expected_slot = selection_slot_date.isoformat()
    expected_as_of = market_as_of_date.isoformat()
    expected_exclusive = (market_as_of_date + timedelta(days=1)).isoformat()
    ranked_ids_by_quadrant = {
        quadrant: [str(row["stock_id"]) for row in rows]
        for quadrant, rows in ranked_rows.items()
    }
    expected_selection_snapshot = canonical_payload_sha256(
        selection_snapshot_payload(
            selection_slot_date=expected_slot,
            market_as_of_date=expected_as_of,
            selection_policy_sha256=selection_policy_sha256,
            provisional_rankings=ranked_ids_by_quadrant,
            taxonomy_sha256=taxonomy_sha256,
            sector_context_sha256=sector_context_sha256,
            q234_policy_sha256=q234_policy_sha256,
        )
    )
    if (
        receipt.get("selection_slot_date") != expected_slot
        or receipt.get("market_as_of_date") != expected_as_of
        or receipt.get("as_of_date") != expected_as_of
        or receipt.get("end_date_exclusive") != expected_exclusive
    ):
        raise DataAbort("selected-prefix receipt 日期與 selection week 不一致")
    hashes = receipt.get("source_hashes")
    if (
        not isinstance(hashes, dict)
        or hashes.get("selection_policy") != selection_policy_sha256
        or hashes.get("selection_snapshot") != expected_selection_snapshot
        or not hashes
        or any(not re.fullmatch(r"[0-9a-f]{64}", str(value)) for value in hashes.values())
    ):
        raise DataAbort("selected-prefix receipt source hash 缺失或不一致")

    receipt_company_profile_source = hashes.get(COMPANY_PROFILE_SOURCE_HASH_KEY)
    if company_profile_source_sha256 is None:
        # The first pass always writes this key and preflight-new-call.mjs copies the
        # whole map forward, so a receipt that carries it while this side has nothing
        # to compare against means the caller dropped the wiring.  Refuse rather than
        # let the absence of an expected value turn the check off.
        if receipt_company_profile_source is not None:
            raise DataAbort(
                "selected-prefix receipt 帶 company-profile source identity，"
                "但本次沒有提供比對值；不得略過來源身分比對"
            )
    elif receipt_company_profile_source != company_profile_source_sha256:
        raise DataAbort(
            "selected-prefix receipt company-profile source identity 與本次不一致："
            f"receipt {receipt_company_profile_source or 'missing'}，"
            f"本次 {company_profile_source_sha256}"
        )

    expected_exclusion = owner_override_exclusion
    if (
        not isinstance(expected_exclusion, dict)
        or receipt.get("owner_override_exclusion") != expected_exclusion
    ):
        raise DataAbort("selected-prefix receipt owner override exclusion 不一致")
    if selection_policy_version == "a2-provisional-r1-2026-08-15":
        if (
            receipt.get("ep46_excluded_from_validation")
            is not expected_exclusion.get("excluded")
        ):
            raise DataAbort(
                "A2 selected-prefix receipt legacy EP46 exclusion projection 不一致"
            )
    elif selection_policy_version == "a3-sector-first-r1-2026-08-23":
        if "ep46_excluded_from_validation" in receipt:
            raise DataAbort(
                "A3 selected-prefix receipt 不得夾帶 legacy EP46 exclusion projection"
            )
    else:
        raise DataAbort("selected-prefix receipt selection policy_version 不支援")

    needs_immutable_first_pass = (
        experiment_required
        or selection_policy_version == "a3-sector-first-r1-2026-08-23"
    )
    if needs_immutable_first_pass:
        snapshot_name = receipt.get("first_pass_snapshot_path")
        if (
            not isinstance(snapshot_name, str)
            or not snapshot_name
            or Path(snapshot_name).name != snapshot_name
        ):
            raise DataAbort(
                "A2 prospective／A3 receipt 缺安全 first-pass snapshot path"
            )
        first_pass_candidate = episode_root / snapshot_name
        try:
            first_pass_path = first_pass_candidate.resolve(strict=True)
            first_pass_path.relative_to(episode_root)
            first_pass_raw = first_pass_path.read_bytes()
        except (OSError, ValueError) as exc:
            raise DataAbort(
                "first-pass snapshot realpath 逃出 episode canonical raw root："
                f"{first_pass_candidate}：{exc}"
            ) from exc
        first_pass_sha256 = hashlib.sha256(first_pass_raw).hexdigest()
        if (
            receipt.get("scan_sha256") != first_pass_sha256
            or hashes.get("first_pass_scan") != first_pass_sha256
        ):
            raise DataAbort("receipt.scan_sha256 未綁 immutable first-pass raw bytes")
        verifier = Path(__file__).resolve().with_name("preflight-new-call.mjs")
        node_binary = os.environ.get("PODCAST_NODE_BIN", "node")
        completed = subprocess.run(
            [
                node_binary,
                str(verifier),
                "--scan",
                str(first_pass_path),
                "--verify-receipt",
                str(path),
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            check=False,
        )
        if completed.returncode != 0:
            detail = (completed.stderr or completed.stdout).strip()
            raise DataAbort(f"selected-prefix immutable replay verifier FAIL：{detail}")

    selected: dict[str, list[dict[str, Any]]] = {}
    for quadrant in ("q1", "q2", "q3", "q4"):
        lane = receipt.get("quadrants", {}).get(quadrant)
        rows = ranked_rows[quadrant]
        ranked_ids = ranked_ids_by_quadrant[quadrant]
        if (
            not isinstance(lane, dict)
            or lane.get("capacity") != 2
            or not isinstance(lane.get("resolved_prefix"), list)
            or not isinstance(lane.get("selected_stock_ids"), list)
        ):
            raise DataAbort(f"selected-prefix receipt {quadrant} schema/capacity 不符")
        prefix = lane["resolved_prefix"]
        prefix_ids = [str(row.get("stock_id", "")) for row in prefix]
        if prefix_ids != ranked_ids[: len(prefix_ids)]:
            raise DataAbort(f"selected-prefix receipt {quadrant} 不是 ranked prefix")
        statuses = [row.get("status") for row in prefix]
        if any(status not in {"PASS", "HARD_BLOCK", "UNKNOWN"} for status in statuses):
            raise DataAbort(f"selected-prefix receipt {quadrant} status 非 contract enum")
        if "UNKNOWN" in statuses:
            raise DataAbort(f"selected-prefix receipt {quadrant} 含 UNKNOWN")
        expected_ids = [
            stock_id
            for stock_id, status in zip(prefix_ids, statuses)
            if status == "PASS"
        ][:2]
        if [str(value) for value in lane["selected_stock_ids"]] != expected_ids:
            raise DataAbort(f"selected-prefix receipt {quadrant} selected ids 不一致")
        if len(expected_ids) < 2 and len(prefix_ids) < len(ranked_ids):
            raise DataAbort(f"selected-prefix receipt {quadrant} 未填滿卻提前停止")
        by_id = {str(row["stock_id"]): row for row in rows}
        selected[quadrant] = [by_id[stock_id] for stock_id in expected_ids]

    experiment = receipt.get("selection_experiment")
    if experiment_required and not isinstance(experiment, dict):
        raise DataAbort(
            "prospective issuance 缺 selection_experiment union freeze；不得事後回補"
        )
    if isinstance(experiment, dict):
        shadow_rows = shadow_ranked_rows or []
        shadow_ranked_ids = [str(row["stock_id"]) for row in shadow_rows]
        if (
            len(shadow_ranked_ids) != len(ranked_ids_by_quadrant["q1"])
            or sorted(shadow_ranked_ids)
            != sorted(ranked_ids_by_quadrant["q1"])
        ):
            raise DataAbort(
                "selection_experiment A1/A2 必須凍結同一 Q1 candidate set"
            )
        expected_issuance_contract = experiment_issuance_contract
        if not isinstance(expected_issuance_contract, dict):
            raise DataAbort("selection_experiment 缺 issuance-time outcome contract")
        expected_issuance_contract_sha256 = canonical_payload_sha256(
            expected_issuance_contract
        )
        expected_experiment_snapshot = selection_experiment_snapshot_sha256(
            selection_slot_date=selection_slot_date,
            market_as_of_date=market_as_of_date,
            selection_policy_sha256=selection_policy_sha256,
            episode_contract_snapshot_sha256=str(
                episode_contract_snapshot_sha256 or ""
            ),
            market_calendar_snapshot_sha256=str(
                market_calendar_snapshot_sha256 or ""
            ),
            owner_override_exclusion=expected_exclusion,
            live_ranked_stock_ids=ranked_ids_by_quadrant["q1"],
            shadow_ranked_stock_ids=shadow_ranked_ids,
            issuance_contract=expected_issuance_contract,
        )
        if experiment_snapshot_sha256 not in (
            None,
            expected_experiment_snapshot,
        ):
            raise DataAbort("scanner 計算的 experiment snapshot 發生內部漂移")
        evaluations = receipt.get("evaluations")
        if not isinstance(evaluations, dict):
            raise DataAbort("selection_experiment receipt 缺 shared evaluations")
        if (
            experiment.get("contract_version")
            != SELECTION_EXPERIMENT_CONTRACT_VERSION
            or experiment.get("experiment_id") != SELECTION_EXPERIMENT_ID
            or experiment.get("phase") != "FROZEN"
            or experiment.get("required_for_paired_evaluation")
            is not experiment_required
            or experiment.get("experiment_snapshot_sha256")
            != expected_experiment_snapshot
            or experiment.get("issuance_contract") != expected_issuance_contract
            or experiment.get("issuance_contract_sha256")
            != expected_issuance_contract_sha256
            or hashes.get("experiment_snapshot")
            != expected_experiment_snapshot
            or hashes.get("experiment_issuance_contract")
            != expected_issuance_contract_sha256
        ):
            raise DataAbort("selection_experiment contract/snapshot 與本週 issuance 不一致")

        def validate_experiment_roster(
            roster_key: str,
            expected_ranked_ids: list[str],
            *,
            allow_unknown: bool,
        ) -> tuple[str, list[str], list[str]]:
            roster = experiment.get("rosters", {}).get(roster_key)
            if not isinstance(roster, dict):
                raise DataAbort(f"selection_experiment 缺 roster：{roster_key}")
            ranked_ids = [str(value) for value in roster.get("ranked_stock_ids", [])]
            resolution = roster.get("resolution")
            if ranked_ids != expected_ranked_ids or not isinstance(resolution, dict):
                raise DataAbort(f"selection_experiment {roster_key} ranking/resolution 不一致")
            if resolution.get("capacity") != 2:
                raise DataAbort(f"selection_experiment {roster_key} capacity 不符")
            prefix = resolution.get("resolved_prefix")
            actual = [
                str(value)
                for value in roster.get("actual_selected_stock_ids", [])
            ]
            selected_ids = [
                str(value)
                for value in resolution.get("selected_stock_ids", [])
            ]
            if not isinstance(prefix, list) or actual != selected_ids:
                raise DataAbort(f"selection_experiment {roster_key} actual roster 不一致")
            prefix_ids = [str(row.get("stock_id", "")) for row in prefix]
            statuses = [row.get("status") for row in prefix]
            if prefix_ids != expected_ranked_ids[:len(prefix_ids)]:
                raise DataAbort(f"selection_experiment {roster_key} 不是 ranked prefix")
            if any(
                status not in {"PASS", "HARD_BLOCK", "UNKNOWN"}
                for status in statuses
            ):
                raise DataAbort(f"selection_experiment {roster_key} status 非 enum")
            if any(
                evaluations.get(stock_id, {}).get("status") != status
                for stock_id, status in zip(prefix_ids, statuses)
            ):
                raise DataAbort(
                    f"selection_experiment {roster_key} 未共用 receipt evaluation"
                )
            unknown = "UNKNOWN" in statuses
            if unknown and not allow_unknown:
                raise DataAbort(f"selection_experiment {roster_key} 含 UNKNOWN")
            expected_selected = [
                stock_id
                for stock_id, status in zip(prefix_ids, statuses)
                if status == "PASS"
            ][:2]
            expected_gate = "FAIL" if unknown else "PASS"
            if (
                selected_ids != expected_selected
                or resolution.get("gate") != expected_gate
                or (unknown and statuses[-1] != "UNKNOWN")
                or (
                    not unknown
                    and len(expected_selected) < 2
                    and len(prefix_ids) < len(expected_ranked_ids)
                )
            ):
                raise DataAbort(f"selection_experiment {roster_key} prefix/gate 不一致")
            return expected_gate, prefix_ids, selected_ids

        gate_a2, live_prefix_ids, live_actual = validate_experiment_roster(
            "a2_live",
            ranked_ids_by_quadrant["q1"],
            allow_unknown=False,
        )
        gate_a1, shadow_prefix_ids, _shadow_actual = validate_experiment_roster(
            "a1_shadow",
            shadow_ranked_ids,
            allow_unknown=True,
        )
        expected_live_actual = [
            str(row["stock_id"]) for row in selected["q1"]
        ]
        if live_actual != expected_live_actual:
            raise DataAbort("selection_experiment A2 actual roster 與 live q1 不一致")
        expected_union_ranked = list(dict.fromkeys(
            ranked_ids_by_quadrant["q1"] + shadow_ranked_ids
        ))
        expected_union_resolved = list(dict.fromkeys(
            live_prefix_ids + shadow_prefix_ids
        ))
        if (
            experiment.get("gate_a2") != gate_a2
            or experiment.get("gate_a1") != gate_a1
            or experiment.get("union_ranked_stock_ids") != expected_union_ranked
            or experiment.get("union_resolved_stock_ids") != expected_union_resolved
        ):
            raise DataAbort("selection_experiment per-roster gate／union roster 不一致")
        paired_admissible = (
            gate_a2 == "PASS"
            and gate_a1 == "PASS"
            and expected_exclusion.get("excluded") is False
        )
        expected_reason = None if paired_admissible else (
            "owner_override_excluded"
            if expected_exclusion.get("excluded") is True
            else "a2_prefix_incomplete" if gate_a2 != "PASS" else "a1_prefix_incomplete"
        )
        if (
            experiment.get("paired_admissible") is not paired_admissible
            or experiment.get("paired_inadmissible_reason") != expected_reason
        ):
            raise DataAbort("selection_experiment paired admissibility 不一致")
        shared_proof = str(experiment.get("shared_source_proof_sha256") or "")
        source_hashes = receipt.get("source_hashes")
        request_hashes = receipt.get("request_hashes")
        if (
            not re.fullmatch(r"[0-9a-f]{64}", shared_proof)
            or not isinstance(source_hashes, dict)
            or not isinstance(request_hashes, dict)
        ):
            raise DataAbort("selection_experiment shared source proof 缺失")
        expected_shared_proof = canonical_payload_sha256({
            "scan_sha256": receipt.get("scan_sha256"),
            "selection_slot_date": expected_slot,
            "market_as_of_date": expected_as_of,
            "end_date_exclusive": expected_exclusive,
            "union_resolved_stock_ids": expected_union_resolved,
            "source_hashes": dict(sorted(source_hashes.items())),
            "request_hashes": dict(sorted(request_hashes.items())),
            "source_evidence": receipt.get("source_evidence"),
            "evaluations": receipt.get("evaluations"),
        })
        if shared_proof != expected_shared_proof or any(
            experiment["rosters"][key].get("source_proof_sha256")
            != shared_proof
            for key in ("a2_live", "a1_shadow")
        ):
            raise DataAbort("selection_experiment 兩 roster 未共用同一 source proof")
    return receipt, selected


def first_number(value: Any) -> float | None:
    """取含單位字串中的第一個數字，例如 `0.12 元／股`。"""
    match = re.search(r"-?[\d,]+(?:\.\d+)?", strip_html(value))
    return number(match.group(0)) if match else None


def event_date(event: dict[str, Any]) -> date | None:
    raw = str(event.get("date", ""))[:10]
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return None


def return_window_events(
    events: Iterable[dict[str, Any]], price_start: date, week_end: date
) -> list[dict[str, Any]]:
    """只留基期收盤之後、期末收盤之前（含）的公司行動。

    MA20 需要更長的 action window，但那個長窗不能直接拿來算本段報酬。
    EP41 重現：基期 2026-07-24(Fri)，若把 2026-07-20(Mon) 的配股也算進去，
    青雲 5386 會由 raw -15.91% 被假還原成 +26.72%。
    """
    return sorted(
        (
            event for event in events
            if (day := event_date(event)) is not None and price_start < day <= week_end
        ),
        key=lambda event: str(event["date"]),
    )


_MISSING = object()
_EMPTY_MEANS_ZERO_PATH = (
    Path(__file__).resolve().parent.parent / "data" / "official-empty-means-zero-fields.json"
)
_OFFICIAL_NUMBER_RULES_CACHE: tuple[dict[str, dict[str, Any]], dict[str, re.Pattern[str]]] | None = None


def _load_official_number_rules() -> tuple[dict[str, dict[str, Any]], dict[str, re.Pattern[str]]]:
    """Lazy-load and cache shared empty-means-zero whitelist and number regexes."""
    global _OFFICIAL_NUMBER_RULES_CACHE
    if _OFFICIAL_NUMBER_RULES_CACHE is not None:
        return _OFFICIAL_NUMBER_RULES_CACHE
    try:
        empty_doc = json.loads(_EMPTY_MEANS_ZERO_PATH.read_text(encoding="utf-8"))
        if (
            not isinstance(empty_doc, dict)
            or empty_doc.get("schema_version") != 1
            or not isinstance(empty_doc.get("fields"), dict)
            or not empty_doc["fields"]
        ):
            raise ValueError("schema_version 必須為 1 且 fields 必須是非空物件")
        raw_patterns = empty_doc.get("number_patterns")
        if (
            not isinstance(raw_patterns, dict)
            or not isinstance(raw_patterns.get("plain"), str)
            or not raw_patterns["plain"].strip()
            or not isinstance(raw_patterns.get("with_unit"), str)
            or not raw_patterns["with_unit"].strip()
        ):
            raise ValueError("number_patterns 必須包含非空的 plain 與 with_unit")
        patterns = {
            "plain": re.compile(raw_patterns["plain"]),
            "with_unit": re.compile(raw_patterns["with_unit"]),
        }
        _OFFICIAL_NUMBER_RULES_CACHE = (empty_doc["fields"], patterns)
    except (OSError, ValueError, TypeError, re.error, json.JSONDecodeError) as empty_err:
        raise SystemExit(
            f"找不到或無法解析空白代表 0 與數字規則檔 {_EMPTY_MEANS_ZERO_PATH}；不得用預設值繼續"
        ) from empty_err
    return _OFFICIAL_NUMBER_RULES_CACHE


def get_official_empty_means_zero_fields() -> dict[str, dict[str, Any]]:
    """Lazy-load and cache the shared empty-means-zero whitelist JSON."""
    return _load_official_number_rules()[0]


def get_official_number_patterns() -> dict[str, re.Pattern[str]]:
    """Lazy-load and cache the shared official number regex patterns."""
    return _load_official_number_rules()[1]


def _parse_official_number(
    value: Any,
    *,
    table: str,
    field: str,
    allow_negative: bool = False,
    allow_unit_suffix: bool = False,
    strict_numeric_type: bool = False,
    label: str = "",
) -> float:
    prefix = f"{label}={value!r} " if label else f"表「{table}」欄「{field}」數值無法解析：{value!r}"
    if value is _MISSING:
        spec = get_official_empty_means_zero_fields().get(f"{table}.{field}")
        if spec and spec.get("allowUndefined"):
            return 0.0
        raise DataAbort(f"{prefix}缺欄或少一格" if label else f"表「{table}」缺欄或少一格「{field}」")
    if value is None or isinstance(value, bool):
        raise DataAbort(f"{prefix}不是官方數字" if label else prefix)
    if isinstance(value, (int, float)):
        parsed = float(value)
    elif isinstance(value, str):
        if strict_numeric_type:
            raise DataAbort(f"{prefix}必須是數值型別" if label else prefix)
        trimmed = value.strip()
        if trimmed == "":
            spec = get_official_empty_means_zero_fields().get(f"{table}.{field}")
            if spec and spec.get("allowBlankString"):
                return 0.0
            raise DataAbort(f"{prefix}解析不出官方數字" if label else prefix)
        patterns = get_official_number_patterns()
        pattern = patterns["with_unit"] if allow_unit_suffix else patterns["plain"]
        match = pattern.fullmatch(trimmed)
        if not match:
            raise DataAbort(f"{prefix}解析不出官方數字" if label else prefix)
        num_text = match.group(1)
        parsed = float(num_text.replace(",", ""))
    else:
        raise DataAbort(f"{prefix}解析不出官方數字" if label else prefix)
    if not math.isfinite(parsed) or (not allow_negative and parsed < 0):
        raise DataAbort(
            f"{prefix}必須是 >= 0 的有限數" if label else f"表「{table}」欄「{field}」必須是非負有限數：{value!r}"
        )
    return parsed


def _check_row_width(
    row: Any,
    fields: Any,
    *,
    table: str,
    source_file: str = "",
    day_iso: str = "",
    stock_id: str = "",
    unreadable: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    """Validate that a table row matches its declared fields header width."""
    if not isinstance(row, list):
        actual = type(row).__name__
        expected = len(fields) if isinstance(fields, list) else "list"
    elif isinstance(fields, list) and fields and len(row) != len(fields):
        actual = str(len(row))
        expected = str(len(fields))
    else:
        return None
    entry = {
        "file": source_file or table,
        "date": day_iso,
        "stock_id": stock_id,
        "field": "__row_width__",
        "raw_value": f"len={actual} expected={expected}",
        "reason": f"表「{table}」資料列欄數不符：len={actual} expected={expected}",
    }
    if unreadable is not None:
        unreadable.append(entry)
    return entry


def _validate_corporate_action_event(
    event: dict[str, Any], *, table: str, strict_numeric_type: bool = True,
    allow_missing_keys: bool = True,
    keys: tuple[str, str, str, str] = ("cash_dividend", "stock_dividend_ratio", "subscription_ratio", "subscription_price"),
    field_names: dict[str, str] | None = None,
    raw_values: dict[str, Any] | None = None,
) -> tuple[float, float, float, float]:
    internal_fields = ("cash_dividend", "stock_dividend_ratio", "subscription_ratio", "subscription_price")
    vals: list[float] = []
    for internal, key in zip(internal_fields, keys):
        raw = event.get(key, _MISSING)
        parse_table = "corporate_action_event" if allow_missing_keys else table
        parse_field = internal if allow_missing_keys else key
        try:
            vals.append(_parse_official_number(raw, table=parse_table, field=parse_field, strict_numeric_type=strict_numeric_type))
        except DataAbort as exc:
            out_field = (field_names or {}).get(internal, key)
            err = DataAbort(f"表「{table}」欄「{out_field}」：{exc}")
            err.field = out_field  # type: ignore[attr-defined]
            raise err from exc
    cash, stock_ratio, sub_ratio, sub_price = vals
    if sub_ratio > 0 and not (sub_price > 0):
        out_field = (field_names or {}).get("subscription_price", keys[3])
        shown = raw_values["subscription_price"] if (raw_values and "subscription_price" in raw_values) else event.get(keys[3])
        err = DataAbort(f"表「{table}」欄「{out_field}」認購率 > 0 但認購價無效：{shown!r}")
        err.field = out_field  # type: ignore[attr-defined]
        raise err
    return cash, stock_ratio, sub_ratio, sub_price


def adjusted_total_return_pct(
    start_close: float, end_close: float, events: Iterable[dict[str, Any]]
) -> float:
    """除權息還原總報酬；多事件依日期序累乘持股、累計現金流。

    單一純現金事件退化為 (P1 + cash) / P0 - 1；
    含配股退化為 (P1 * (1 + stock_ratio) + cash) / P0 - 1。
    現增假設按原持股比例參與：認購款列負現金流、取得的新股列入期末持股。
    """
    shares = 1.0
    cashflow = 0.0
    for event in sorted(events, key=lambda item: str(item.get("date", ""))):
        held_before = shares
        cash, stock_ratio, subscription_ratio, subscription_price = (
            _validate_corporate_action_event(
                event, table="corporate_action_event", strict_numeric_type=True
            )
        )
        cashflow += held_before * cash
        cashflow -= held_before * subscription_ratio * subscription_price
        shares = held_before * (1.0 + stock_ratio + subscription_ratio)
    return ((end_close * shares + cashflow) / start_close - 1.0) * 100.0


# 普通股判定規則改讀共享宣告檔（R32 三方定案：規則檔＋parity gate＋canary）。
# 不在這裡手刻，也不被 JS subprocess 呼叫——兩邊各自實作但同讀這份，
# 等價性由 tools/check-predicate-parity.mjs 對當日完整母體機械證明。
_RULE_PATH = Path(__file__).resolve().parent.parent / "data" / "ordinary-share-rule.json"
try:
    with _RULE_PATH.open(encoding="utf-8") as _fh:
        ORDINARY_RULE = json.load(_fh)
except FileNotFoundError as _e:  # 規則檔是硬相依，缺了不得用預設值繼續
    raise SystemExit(f"找不到普通股規則檔 {_RULE_PATH}；不得用寫死的預設值繼續") from _e

ORDINARY_CODE_RE = re.compile(ORDINARY_RULE["conditions"]["code_pattern"])
EXCLUDED_INDUSTRY_CODES = set(ORDINARY_RULE["conditions"]["excluded_industry_codes"])
# 舊名保留給既有引用；值來自規則檔不再寫死
DEPOSITARY_RECEIPT_INDUSTRY = next(iter(EXCLUDED_INDUSTRY_CODES), "91")


def is_common_stock(stock_id: str) -> bool:
    """四碼數字。注意這只是**字形**判斷，擋不掉 TDR——TDR 也是四碼（91xx）。

    真正的證券類型判斷要配 `is_ordinary_share()`（需要官方公司基本資料的產業別）。
    """
    return bool(re.fullmatch(r"[1-9]\d{3}", stock_id))


def is_ordinary_share(stock_id: str, company: dict[str, Any] | None) -> bool:
    """普通股判斷：四碼字形 + 官方產業別不是存託憑證。

    company 來自 fetch_company_maps（TWSE t187ap03_L／TPEx mopsfin_t187ap03_O）。
    查不到公司基本資料就不算普通股——寧可漏收也不要把非普通股放進全市場排名。
    """
    if not ORDINARY_CODE_RE.fullmatch(stock_id):
        return False
    if ORDINARY_RULE["conditions"].get("must_exist_in_official_master") and not company:
        return False
    return str(company.get("industry_code", "")).strip() not in EXCLUDED_INDUSTRY_CODES


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def normal_week_price_gate(
    *,
    raw_return_pct: float,
    adjusted_return_pct: float,
    corporate_action_present: bool,
    excess_pct_points: float,
) -> tuple[bool, str]:
    """Keep the normal-week regime gate aligned with Q1's public +3% ceiling.

    The former +2% pre-gate silently rejected stocks that still satisfied the
    canonical Q1 price stage (<= +3%).  Corporate-action weeks use adjusted
    return, matching the event-aware Q1 eligibility evaluated downstream.
    """
    event_aware_return = (
        adjusted_return_pct if corporate_action_present else raw_return_pct
    )
    passed = event_aware_return <= 3.0 or excess_pct_points > 5.0
    basis = "adjusted" if corporate_action_present else "raw"
    return passed, f"{basis} event-aware R<=+3% or excess>+5pp"


def weak_share_ratio(
    foreign_lots: float, trust_lots: float, issued_shares: float
) -> float:
    if not math.isfinite(issued_shares) or issued_shares <= 0:
        raise DataAbort("已發行普通股數缺值／非正數；股本比不得降級成 0")
    return min(abs(foreign_lots), abs(trust_lots)) * 1000.0 / issued_shares


def evaluate_q2_entry_gate(
    *,
    entry_class: SignalEntryClass,
    foreign_lots: float,
    trust_lots: float,
    raw_return_pct: float,
) -> Q2EntryGate:
    """Evaluate Q2's class-specific gate without consulting presentation labels."""
    if not isinstance(entry_class, SignalEntryClass):
        raise TypeError("entry_class 必須是 SignalEntryClass，不得用 status label 推斷")
    if entry_class is SignalEntryClass.NEW:
        return Q2EntryGate(
            policy_version=Q2_ENTRY_POLICY_VERSION,
            entry_class=entry_class,
            rule_id="q2_new_raw_weekly_return_gt_20",
            passed=raw_return_pct > Q2_NEW_ENTRY_RAW_RETURN_THRESHOLD_PCT,
        )
    return Q2EntryGate(
        policy_version=Q2_ENTRY_POLICY_VERSION,
        entry_class=entry_class,
        rule_id="q2_continuation_foreign_and_trust_each_at_least_500_lots",
        passed=(
            foreign_lots >= Q2_CONTINUATION_MIN_LOTS
            and trust_lots >= Q2_CONTINUATION_MIN_LOTS
        ),
    )


def _has_verified_flows(
    *,
    flow_verified: bool,
    foreign_lots: float | None,
    trust_lots: float | None,
    recent2_foreign_lots: float | None,
    recent2_trust_lots: float | None,
) -> bool:
    return (
        flow_verified
        and foreign_lots is not None
        and trust_lots is not None
        and recent2_foreign_lots is not None
        and recent2_trust_lots is not None
    )


def evaluate_quadrants_1_2(
    *,
    foreign_lots: float | None,
    trust_lots: float | None,
    recent2_foreign_lots: float | None,
    recent2_trust_lots: float | None,
    q: float | None,
    raw_return_pct: float | None,
    end_close: float | None,
    issued_shares: float,
    liquidity_pass: bool,
    price_floor_pass: bool,
    corporate_action_verified: bool,
    regime_price_gate_pass: bool,
    policy: dict[str, Any],
    entry_class: SignalEntryClass,
    adjusted_return_pct: float | None = None,
    corporate_action_present: bool = False,
    selection_policy: dict[str, Any] | None = None,
    flow_verified: bool = True,
) -> dict[str, Any]:
    """Evaluate ①/② with a typed entry class for Q2's class-specific gate.

    Every caller must pass a typed class. Production derives it from prior formally
    published Q2 seats; presentation copy never participates in eligibility.
    """
    flows_ok = _has_verified_flows(
        flow_verified=flow_verified,
        foreign_lots=foreign_lots,
        trust_lots=trust_lots,
        recent2_foreign_lots=recent2_foreign_lots,
        recent2_trust_lots=recent2_trust_lots,
    )
    common_pass = all((
        liquidity_pass,
        price_floor_pass,
        corporate_action_verified,
        flows_ok,
    ))
    weekly_dual_buy = bool(flows_ok and foreign_lots > 0 and trust_lots > 0)
    q_pass = q is not None and q >= 0.02
    recent2_pass = bool(flows_ok and recent2_foreign_lots > 0 and recent2_trust_lots > 0)
    share_ratio = weak_share_ratio(foreign_lots, trust_lots, issued_shares) if flows_ok else None
    weak_ntd = (
        min(abs(foreign_lots), abs(trust_lots)) * 1000.0 * end_close
        if flows_ok and end_close is not None else None
    )
    raw_price_stage = (
        "UNKNOWN" if raw_return_pct is None
        else ("q1" if raw_return_pct <= 3.0 else "q2")
    )
    price_stage_basis = "UNKNOWN" if raw_return_pct is None else "legacy_raw_return_pct"
    price_stage_return_pct: float | None = raw_return_pct
    if selection_policy is not None:
        if raw_return_pct is None or not corporate_action_verified:
            price_stage_basis = "UNKNOWN"
            price_stage_return_pct = None
        elif corporate_action_present:
            price_stage_basis = "adjusted_return_pct"
            price_stage_return_pct = adjusted_return_pct
        else:
            price_stage_basis = "raw_return_pct"
    q1_price_band_pass = (
        price_stage_return_pct is not None
        and abs(price_stage_return_pct) <= 3.0
    )
    if selection_policy is None:
        price_stage = raw_price_stage
    elif q1_price_band_pass:
        price_stage = "q1"
    elif price_stage_return_pct is None or raw_return_pct is None:
        price_stage = "UNKNOWN"
    elif raw_return_pct > 3.0:
        price_stage = "q2"
    else:
        price_stage = "outside"
    q1_scale_pass = (
        share_ratio is not None
        and weak_ntd is not None
        and share_ratio >= float(policy["q1_share_floor"])
        and weak_ntd >= float(policy["q1_weak_ntd_floor"])
    )
    q2_continuation_lots_gate_pass = bool(
        flows_ok
        and foreign_lots >= Q2_CONTINUATION_MIN_LOTS
        and trust_lots >= Q2_CONTINUATION_MIN_LOTS
    )
    q2_entry_gate = (
        evaluate_q2_entry_gate(
            entry_class=entry_class,
            foreign_lots=foreign_lots,
            trust_lots=trust_lots,
            raw_return_pct=raw_return_pct,
        )
        if flows_ok and raw_return_pct is not None else Q2EntryGate(
            policy_version=Q2_ENTRY_POLICY_VERSION,
            entry_class=entry_class,
            rule_id=(
                "q2_new_raw_weekly_return_gt_20"
                if entry_class is SignalEntryClass.NEW
                else "q2_continuation_foreign_and_trust_each_at_least_500_lots"
            ),
            passed=False,
        )
    )
    authoritative_price_stage_gate_pass = (
        q1_scale_pass if price_stage == "q1"
        else q2_entry_gate.passed if price_stage == "q2"
        else False
    )
    trigger = all((
        weekly_dual_buy,
        q_pass,
        recent2_pass,
        authoritative_price_stage_gate_pass,
        common_pass,
        regime_price_gate_pass,
    ))
    return {
        "trigger": trigger,
        "raw_price_stage": raw_price_stage,
        "price_stage": price_stage,
        "price_stage_basis": price_stage_basis,
        # Gate decisions above use the full-precision value. The evidence contract is
        # canonical rounded-6 so q12 and metrics cannot serialize different decimals.
        "price_stage_return_pct": rounded(price_stage_return_pct, 6),
        "q1_price_band_pass": q1_price_band_pass,
        "weekly_dual_buy": weekly_dual_buy,
        "q_at_least_0_02": q_pass,
        "recent2_both_positive": recent2_pass,
        "common_pass": common_pass,
        "regime_price_gate": regime_price_gate_pass,
        "weak_share_ratio": share_ratio,
        "weak_ntd": weak_ntd,
        "q1_share_floor_pass": share_ratio is not None and share_ratio >= float(policy["q1_share_floor"]),
        "q1_weak_ntd_floor_pass": weak_ntd is not None and weak_ntd >= float(policy["q1_weak_ntd_floor"]),
        "q1_scale_pass": q1_scale_pass,
        "q2_foreign_at_least_500": bool(flows_ok and foreign_lots >= Q2_CONTINUATION_MIN_LOTS),
        "q2_trust_at_least_500": bool(flows_ok and trust_lots >= Q2_CONTINUATION_MIN_LOTS),
        "q2_continuation_lots_gate_pass": q2_continuation_lots_gate_pass,
        "entry_class": entry_class.value,
        "q2_new_raw_return_gt_20": bool(
            raw_return_pct is not None
            and raw_return_pct > Q2_NEW_ENTRY_RAW_RETURN_THRESHOLD_PCT
        ),
        "q2_entry_gate": q2_entry_gate.as_dict(),
        "q2_entry_gate_pass": q2_entry_gate.passed,
        "authoritative_price_stage_gate_pass": (
            authoritative_price_stage_gate_pass
        ),
    }


def evaluate_quadrants_3_4(
    *,
    foreign_lots: float | None,
    trust_lots: float | None,
    recent2_foreign_lots: float | None,
    recent2_trust_lots: float | None,
    issued_shares: float,
    raw_return_pct: float | None,
    excess_pct_points: float | None,
    liquidity_pass: bool,
    price_floor_pass: bool,
    corporate_action_verified: bool,
    policy: dict[str, Any],
    flow_verified: bool = True,
) -> dict[str, Any]:
    """Evaluate the Round 6 quadrant ③/④ gates on one stock-week."""
    flows_ok = _has_verified_flows(
        flow_verified=flow_verified,
        foreign_lots=foreign_lots,
        trust_lots=trust_lots,
        recent2_foreign_lots=recent2_foreign_lots,
        recent2_trust_lots=recent2_trust_lots,
    )
    common_pass = all((
        liquidity_pass,
        price_floor_pass,
        corporate_action_verified,
        flows_ok,
    ))
    share_ratio = weak_share_ratio(foreign_lots, trust_lots, issued_shares) if flows_ok else None
    weak_lots = min(abs(foreign_lots), abs(trust_lots)) if flows_ok else None
    strong_lots = max(abs(foreign_lots), abs(trust_lots)) if flows_ok else None
    flow_out = {
        "weekly_dual_sell": bool(flows_ok and foreign_lots < 0 and trust_lots < 0),
        "recent2_dual_sell": bool(
            flows_ok and recent2_foreign_lots < 0 and recent2_trust_lots < 0
        ),
        "near_market_before_drop": bool(
            excess_pct_points is not None and abs(excess_pct_points) <= 5.0
        ),
        "common_pass": common_pass,
        "weak_share_at_least_floor": (
            share_ratio is not None and share_ratio >= float(policy["q3_share_floor"])
        ),
    }
    flow_out["trigger"] = all(flow_out.values())
    divergence = {
        "weekly_opposite_sides": bool(flows_ok and foreign_lots * trust_lots < 0),
        "recent2_preserves_sides": bool(
            flows_ok
            and recent2_foreign_lots * foreign_lots > 0
            and recent2_trust_lots * trust_lots > 0
        ),
        "price_stuck_within_3pct": bool(
            raw_return_pct is not None and abs(raw_return_pct) <= 3.0
        ),
        "common_pass": common_pass,
        "weak_share_at_least_floor": (
            share_ratio is not None and share_ratio >= float(policy["q4_share_floor"])
        ),
        "narrative_weak_side_comparable": (
            weak_lots is not None
            and strong_lots is not None
            and float(policy["q4_narrative_ratio"]) * weak_lots >= strong_lots
        ),
    }
    divergence["trigger"] = all(divergence.values())
    return {
        "bucket": (
            "flow_out" if flow_out["trigger"]
            else "divergence" if divergence["trigger"]
            else None
        ),
        "ranking_score": share_ratio,
        "weak_share_ratio": share_ratio,
        "weak_lots": weak_lots,
        "strong_lots": strong_lots,
        "flow_out": flow_out,
        "divergence": divergence,
    }


def rounded(value: float | None, digits: int = 4) -> float | None:
    return None if value is None else round(value, digits)


def atomic_write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
        temporary = Path(handle.name)
    temporary.chmod(0o644)
    temporary.replace(path)


def atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as handle:
        handle.write(text)
        temporary = Path(handle.name)
    temporary.chmod(0o644)
    temporary.replace(path)


def find_table(body: dict[str, Any], title_fragment: str) -> dict[str, Any] | None:
    return next(
        (table for table in body.get("tables", []) if title_fragment in str(table.get("title", ""))),
        None,
    )


def response_date(body: dict[str, Any]) -> str | None:
    raw = re.sub(r"\D", "", str(body.get("date", "")))
    return raw if len(raw) == 8 else None


def certificate_verification_failed(error: BaseException) -> bool:
    """Recognize certificate verification failures without swallowing other TLS errors."""
    pending: list[BaseException] = [error]
    seen: set[int] = set()
    while pending:
        current = pending.pop()
        if id(current) in seen:
            continue
        seen.add(id(current))
        if isinstance(current, ssl.SSLCertVerificationError):
            return True
        message = str(current).upper()
        if (
            "CERTIFICATE_VERIFY_FAILED" in message
            or "CERTIFICATE VERIFY FAILED" in message
        ):
            return True
        for nested in (
            getattr(current, "reason", None),
            current.__cause__,
            current.__context__,
        ):
            if isinstance(nested, BaseException):
                pending.append(nested)
    return False


class OfficialFetcher:
    def __init__(self, cache_dir: Path, refresh: bool = False) -> None:
        self.cache_dir = cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.refresh = refresh
        self.sources: dict[str, dict[str, Any]] = {}

    def json(
        self,
        source: str,
        url: str,
        cache_name: str,
        validator: Callable[[Any], None] | None = None,
        max_age_seconds: int | None = None,
        frozen_as_of_cache: bool = False,
        bypass_cache: bool = False,
        refetch_invalid_cache: bool = False,
    ) -> Any:
        cache_path = self.cache_dir / cache_name
        cache_is_fresh = bool(
            cache_path.exists()
            and (
                max_age_seconds is None
                or time.time() - cache_path.stat().st_mtime <= max_age_seconds
            )
        )
        cache_hit = cache_is_fresh and not bypass_cache and (not self.refresh or frozen_as_of_cache)
        transport = "cache" if cache_hit else "urllib"
        cache_validation_error: DataAbort | None = None
        if cache_hit:
            try:
                with cache_path.open(encoding="utf-8") as handle:
                    body = json.load(handle)
            except (json.JSONDecodeError, UnicodeDecodeError):
                # Only callers with a validator may opt into replacing corrupt
                # legacy cache bytes. Keep the original until live data passes.
                if not (validator and (frozen_as_of_cache or refetch_invalid_cache)):
                    raise
                cache_hit = False
                transport = "urllib"
            if cache_hit and validator:
                try:
                    validator(body)
                except DataAbort as val_err:
                    # Exact-date company snapshots and flow callers opt in to
                    # re-fetching invalid legacy cache. Validate before replace.
                    if not (frozen_as_of_cache or refetch_invalid_cache):
                        raise
                    cache_validation_error = val_err
                    cache_hit = False
                    transport = "urllib"
        if not cache_hit:
            last_error: Exception | None = None
            for attempt in range(1, 5):
                try:
                    request = urllib.request.Request(url, headers=USER_AGENT)
                    try:
                        with urllib.request.urlopen(request, timeout=90) as response:
                            body = json.load(response)
                        transport = "urllib"
                    except Exception as exc:
                        if not certificate_verification_failed(exc):
                            raise
                        completed = subprocess.run(
                            [
                                "curl",
                                "--fail",
                                "--location",
                                "--silent",
                                "--show-error",
                                "--max-time",
                                "90",
                                "--header",
                                f"User-Agent: {USER_AGENT['User-Agent']}",
                                url,
                            ],
                            check=True,
                            stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE,
                        )
                        body = json.loads(completed.stdout)
                        transport = "curl_tls_verified"
                    if validator:
                        validator(body)
                    atomic_write_json(cache_path, body)
                    break
                except CompanyProfileAsOfMismatch:
                    # The official JSON mirror can lag its CSV sibling.  This is
                    # the only condition fetch_company_maps may route to CSV;
                    # transport, parsing and other schema failures stay fatal.
                    raise
                except Exception as exc:  # urllib has several disjoint error classes
                    last_error = exc
                    if attempt == 4:
                        extra = f"；快取驗證：{cache_validation_error}" if cache_validation_error is not None else ""
                        raise DataAbort(f"{source} 抓取／驗證失敗：{exc}{extra}") from exc
                    time.sleep(attempt * 1.5)
            else:  # pragma: no cover - defensive; loop either breaks or raises
                raise DataAbort(f"{source} 抓取失敗：{last_error}")

        self.sources[cache_name] = {
            "source": source,
            "url": url,
            "cache": str(cache_path),
            "cache_hit": cache_hit,
            "transport": transport,
            "sha256": sha256_file(cache_path),
        }
        return body

    def csv_json(
        self,
        source: str,
        url: str,
        cache_name: str,
        validator: Callable[[Any], None] | None = None,
        fallback_from: str | None = None,
    ) -> list[dict[str, str]]:
        """Fetch an official UTF-8 CSV mirror and cache normalized JSON rows.

        This transport is only used after the corresponding official JSON mirror
        fails its as-of validator.  The same validator runs before the normalized
        rows can replace the canonical cache, so a stale CSV still fails closed.
        """
        cache_path = self.cache_dir / cache_name
        last_error: Exception | None = None
        transport = "urllib_csv"
        for attempt in range(1, 5):
            try:
                request = urllib.request.Request(url, headers=USER_AGENT)
                try:
                    with urllib.request.urlopen(request, timeout=90) as response:
                        raw = response.read()
                    transport = "urllib_csv"
                except Exception as exc:
                    if not certificate_verification_failed(exc):
                        raise
                    completed = subprocess.run(
                        [
                            "curl",
                            "--fail",
                            "--location",
                            "--silent",
                            "--show-error",
                            "--max-time",
                            "90",
                            "--header",
                            f"User-Agent: {USER_AGENT['User-Agent']}",
                            url,
                        ],
                        check=True,
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                    )
                    raw = completed.stdout
                    transport = "curl_tls_verified_csv"
                text = raw.decode("utf-8-sig")
                reader = csv.DictReader(text.splitlines())
                body = [dict(row) for row in reader]
                if not reader.fieldnames or not body:
                    raise DataAbort(f"{source} CSV 為空或缺 header")
                if validator:
                    validator(body)
                atomic_write_json(cache_path, body)
                break
            except CompanyProfileAsOfMismatch:
                raise
            except Exception as exc:
                last_error = exc
                if attempt == 4:
                    raise DataAbort(f"{source} 抓取／驗證失敗：{exc}") from exc
                time.sleep(attempt * 1.5)
        else:  # pragma: no cover - defensive; loop either breaks or raises
            raise DataAbort(f"{source} 抓取失敗：{last_error}")

        self.sources[cache_name] = {
            "source": source,
            "url": url,
            "cache": str(cache_path),
            "cache_hit": False,
            "transport": transport,
            "fallback_from": fallback_from,
            "sha256": sha256_file(cache_path),
        }
        return body


def validate_exact_date(body: dict[str, Any], expected: date, source: str) -> None:
    actual = response_date(body)
    if actual != compact(expected):
        raise DataAbort(
            f"{source} 日期不符：期待 {date_label(expected)}，回傳 {actual or 'missing'}"
        )


# 官方 25 天 18 萬多列裡沒成交一律寫這兩種，空白一次都沒出現；空白就是讀不懂
OFFICIAL_NO_TRADE_MARKERS = frozenset({"--", "---"})

_PRICE_SPECS: dict[str, dict[str, Any]] = {
    "twse": {
        "title": "每日收盤行情",
        "table": "TWSE MI_INDEX",
        "exdiv_idx": 9,
        "cols": (
            ("close", 8, "收盤價", True, True),
            ("open", 5, "開盤價", True, True),
            ("high", 6, "最高價", True, True),
            ("low", 7, "最低價", True, True),
            ("shares", 2, "成交股數", False, False),
            ("turnover", 4, "成交金額", False, False),
        ),
    },
    "tpex": {
        "title": "上櫃股票行情",
        "table": "TPEx dailyQuotes",
        "exdiv_idx": None,
        "cols": (
            ("close", 2, "收盤", True, True),
            ("open", 4, "開盤", True, True),
            ("high", 5, "最高", True, True),
            ("low", 6, "最低", True, True),
            ("shares", 8, "成交股數", False, False),
            ("turnover", 9, "成交金額(元)", False, False),
        ),
    },
}


def has_usable_price(row: dict[str, Any]) -> bool:
    return bool(row.get("price_verified", True) and row.get("close") is not None)


def _classify_price_cell(
    raw: Any, *, table: str, field: str, require_positive: bool, allow_no_trade_marker: bool
) -> tuple[str, float | None, str | None]:
    if allow_no_trade_marker and isinstance(raw, str) and raw.strip() in OFFICIAL_NO_TRADE_MARKERS:
        return ("no_trade", None, None)
    try:
        val = _parse_official_number(raw, table=table, field=field, allow_negative=False)
        if require_positive and not (val > 0):
            raise DataAbort(f"表「{table}」欄「{field}」數值必須為正數：{raw!r}")
        return ("number", val, None)
    except DataAbort as exc:
        return ("unreadable", None, str(exc))


def read_price_row(
    row: list[Any], spec: dict[str, Any], *, stock_id: str, source_file: str = "", day_iso: str = ""
) -> tuple[dict[str, float | None], dict[str, str], list[dict[str, Any]]]:
    """Read all 6 numeric columns before deciding; never return early."""
    table = spec["table"]
    values: dict[str, float | None] = {}
    kinds: dict[str, str] = {}
    errors: list[dict[str, Any]] = []
    for key, idx, field, req_pos, allow_marker in spec["cols"]:
        raw = row[idx] if idx < len(row) else _MISSING
        kind, val, reason = _classify_price_cell(
            raw, table=table, field=field, require_positive=req_pos, allow_no_trade_marker=allow_marker
        )
        values[key] = val
        kinds[key] = kind
        if kind == "unreadable":
            errors.append({
                "file": source_file or table,
                "date": day_iso,
                "stock_id": stock_id,
                "field": field,
                "raw_value": "<missing>" if raw is _MISSING else raw,
                "reason": reason or "",
            })
    return values, kinds, errors


def _parse_price_rows(
    body: dict[str, Any], spec: dict[str, Any], *, unreadable: list[dict[str, Any]] | None = None, source_file: str = "", day_iso: str = ""
) -> dict[str, dict[str, Any]]:
    table = find_table(body, spec["title"])
    fields = (table or {}).get("fields")
    result: dict[str, dict[str, Any]] = {}
    for row in (table or {}).get("data", []):
        if not isinstance(row, list) or not row:
            continue
        stock_id = str(row[0]).strip()
        if not is_common_stock(stock_id):
            continue
        width_err = _check_row_width(
            row, fields, table=spec["table"], source_file=source_file,
            day_iso=day_iso, stock_id=stock_id, unreadable=unreadable,
        )
        if width_err is not None:
            result[stock_id] = {
                "name": str(row[1]).strip() if len(row) > 1 else stock_id,
                "close": None, "high": None, "shares": None, "turnover": None,
                "exdiv_marker": False, "price_verified": False, "unreadable_cells": [width_err],
            }
            continue
        values, kinds, errors = read_price_row(row, spec, stock_id=stock_id, source_file=source_file, day_iso=day_iso)
        if not errors and kinds["close"] == "no_trade":
            continue
        if unreadable is not None and errors:
            unreadable.extend(errors)
        item: dict[str, Any] = {
            "name": str(row[1]).strip(),
            "close": values["close"],
            "high": values["high"],
            "shares": values["shares"],
            "turnover": values["turnover"],
            "exdiv_marker": ("X" in strip_html(row[spec["exdiv_idx"]])) if spec["exdiv_idx"] is not None else False,
            "price_verified": not errors,
        }
        if errors:
            item["unreadable_cells"] = errors
        result[stock_id] = item
    return result


def parse_twse_prices(body: dict[str, Any], *, unreadable: list[dict[str, Any]] | None = None, source_file: str = "", day_iso: str = "") -> dict[str, dict[str, Any]]:
    return _parse_price_rows(body, _PRICE_SPECS["twse"], unreadable=unreadable, source_file=source_file, day_iso=day_iso)


def parse_tpex_prices(body: dict[str, Any], *, unreadable: list[dict[str, Any]] | None = None, source_file: str = "", day_iso: str = "") -> dict[str, dict[str, Any]]:
    return _parse_price_rows(body, _PRICE_SPECS["tpex"], unreadable=unreadable, source_file=source_file, day_iso=day_iso)


def shares_to_lots_exact(shares: float) -> float:
    """精確張數換算（保留小數張）；與選股料 build-ambush-data.py 的整張 shares_to_whole_lots 分名。"""
    return shares / 1000.0


def _parse_flow_rows(
    rows: list[Any],
    specs: tuple[tuple[str, int, str], tuple[str, int, str]],
    *,
    table: str,
    fields: Any = None,
    source_file: str = "",
    day_iso: str = "",
    unreadable: list[dict[str, Any]] | None = None,
) -> dict[str, dict[str, Any]]:
    result: dict[str, dict[str, Any]] = {}
    for row in rows:
        if not isinstance(row, list) or not row:
            continue
        stock_id = str(row[0]).strip()
        if not is_common_stock(stock_id):
            continue
        width_err = _check_row_width(
            row, fields, table=table, source_file=source_file,
            day_iso=day_iso, stock_id=stock_id, unreadable=unreadable,
        )
        if width_err is not None:
            result[stock_id] = {
                "name": str(row[1]).strip() if len(row) > 1 else stock_id,
                "foreign_lots": None,
                "trust_lots": None,
                "flow_verified": False,
                "unreadable_cells": [width_err],
            }
            continue
        parsed: dict[str, float | None] = {}
        row_errors: list[dict[str, Any]] = []
        for out_key, idx, field_name in specs:
            raw_cell = row[idx] if idx < len(row) else _MISSING
            try:
                parsed[out_key] = shares_to_lots_exact(
                    _parse_official_number(
                        raw_cell, table=table, field=field_name, allow_negative=True
                    )
                )
            except DataAbort as exc:
                parsed[out_key] = None
                entry = {
                    "file": source_file or table,
                    "date": day_iso,
                    "stock_id": stock_id,
                    "field": field_name,
                    "raw_value": "<missing>" if raw_cell is _MISSING else raw_cell,
                    "reason": str(exc),
                }
                row_errors.append(entry)
                if unreadable is not None:
                    unreadable.append(entry)
        item: dict[str, Any] = {
            "name": str(row[1]).strip(),
            "foreign_lots": parsed["foreign_lots"],
            "trust_lots": parsed["trust_lots"],
            "flow_verified": not row_errors,
        }
        if row_errors:
            item["unreadable_cells"] = row_errors
        result[stock_id] = item
    return result


# t11 實查（上市 38 天 40,762 筆、上櫃 3 天 2,649 筆）外資自營商欄均為 0，兩種取法答案相同；留正式流程現行欄位，不改行為。
def parse_twse_flows(
    body: dict[str, Any],
    *,
    unreadable: list[dict[str, Any]] | None = None,
    source_file: str = "",
    day_iso: str = "",
) -> dict[str, dict[str, Any]]:
    raw_rows = body.get("data", [])
    if not isinstance(raw_rows, list):
        raise TypeError("TWSE T86 data 必須是 list")
    return _parse_flow_rows(
        raw_rows,
        (
            ("foreign_lots", 4, "外陸資買賣超股數(不含外資自營商)"),
            ("trust_lots", 10, "投信買賣超股數"),
        ),
        table="TWSE T86",
        fields=body.get("fields"),
        source_file=source_file,
        day_iso=day_iso,
        unreadable=unreadable,
    )


def parse_tpex_flows(
    body: dict[str, Any],
    *,
    unreadable: list[dict[str, Any]] | None = None,
    source_file: str = "",
    day_iso: str = "",
) -> dict[str, dict[str, Any]]:
    table = find_table(body, "三大法人買賣明細")
    # TPEx group headings are flattened; old EP38 scanner verified idx4/idx13.
    raw_rows = (table or {}).get("data", [])
    if not isinstance(raw_rows, list):
        raise TypeError("TPEx insti/dailyTrade data 必須是 list")
    return _parse_flow_rows(
        raw_rows,
        (
            ("foreign_lots", 4, "外資及陸資(不含外資自營商)-買賣超股數"),
            ("trust_lots", 13, "投信-買賣超股數"),
        ),
        table="TPEx insti/dailyTrade",
        fields=(table or {}).get("fields"),
        source_file=source_file,
        day_iso=day_iso,
        unreadable=unreadable,
    )


def institutional_flow_observation(
    *,
    day: date,
    market: str,
    stock_id: str,
    market_rows: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Preserve whether the official daily source actually contained the stock.

    Legacy aggregate calculations treat an absent T86 row as zero. A3 must be
    able to distinguish that compatibility fallback from a real zero-lot row,
    otherwise missing source data silently becomes a negative selection signal.
    """
    flow_row = market_rows.get(stock_id)
    source_row_present = isinstance(flow_row, dict)
    if not source_row_present:
        return {
            "date": date_label(day),
            "market": market,
            "official_source_row_present": False,
            "foreign_lots": 0.0,
            "trust_lots": 0.0,
        }
    foreign_val = flow_row["foreign_lots"] if "foreign_lots" in flow_row else None
    trust_val = flow_row["trust_lots"] if "trust_lots" in flow_row else None
    verified = flow_row.get("flow_verified", True) is not False and foreign_val is not None and trust_val is not None
    obs: dict[str, Any] = {
        "date": date_label(day),
        "market": market,
        "official_source_row_present": True,
        "foreign_lots": rounded(float(foreign_val), 3) if foreign_val is not None else None,
        "trust_lots": rounded(float(trust_val), 3) if trust_val is not None else None,
    }
    if not verified:
        obs["flow_verified"] = False
        if flow_row.get("unreadable_cells"):
            obs["unreadable_cells"] = list(flow_row["unreadable_cells"])
    return obs


def fetch_price_day(
    fetcher: OfficialFetcher,
    day: date,
    *,
    require_complete: bool = False,
) -> dict[str, dict[str, dict[str, Any]]] | None:
    compact_day = compact(day)
    twse_url = (
        "https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX"
        f"?date={compact_day}&type=ALLBUT0999&response=json"
    )
    tpex_url = (
        "https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes"
        f"?date={urllib.parse.quote(slash(day))}&response=json"
    )
    def validate_market(body: dict[str, Any], label: str, cache_name: str, parser: Callable[..., dict[str, Any]]) -> None:
        validate_exact_date(body, day, label)
        check_unreadable: list[dict[str, Any]] = []
        rows = parser(body, unreadable=check_unreadable, source_file=cache_name, day_iso=day.isoformat())
        if not any(has_usable_price(r) for r in rows.values()):
            detail = _format_unreadable_summary(check_unreadable)
            raise DataAbort(f"{date_label(day)} {label} 當日行情尚未完整；不得當休市或寫入 cache{detail}")

    twse_cache = f"mi_{compact_day}.json"
    tpex_cache = f"tpexq_{compact_day}.json"
    twse = fetcher.json(
        "TWSE MI_INDEX", twse_url, twse_cache,
        validator=(lambda body: validate_market(body, "TWSE MI_INDEX", twse_cache, parse_twse_prices)) if require_complete else None,
        bypass_cache=require_complete,
    )
    tpex = fetcher.json(
        "TPEx dailyQuotes", tpex_url, tpex_cache,
        validator=(lambda body: validate_market(body, "TPEx dailyQuotes", tpex_cache, parse_tpex_prices)) if require_complete else None,
        bypass_cache=require_complete,
    )
    twse_bad: list[dict[str, Any]] = []
    tpex_bad: list[dict[str, Any]] = []
    twse_rows = parse_twse_prices(twse, unreadable=twse_bad, source_file=twse_cache, day_iso=day.isoformat())
    tpex_rows = parse_tpex_prices(tpex, unreadable=tpex_bad, source_file=tpex_cache, day_iso=day.isoformat())
    for body, label in ((twse, "TWSE MI_INDEX"), (tpex, "TPEx dailyQuotes")):
        actual = response_date(body)
        if actual is not None and actual != compact_day:
            raise DataAbort(
                f"{label} 回傳日期 {actual}，期待 {compact_day}；拒絕把 stale response 當休市"
            )
    if not twse_rows and not tpex_rows:
        return None
    if not twse_rows or not tpex_rows:
        raise DataAbort(f"{date_label(day)} 只有單一市場行情，拒絕不完整雙市場掃描")
    validate_exact_date(twse, day, "TWSE MI_INDEX")
    validate_exact_date(tpex, day, "TPEx dailyQuotes")
    twse_has_valid = any(has_usable_price(r) for r in twse_rows.values())
    tpex_has_valid = any(has_usable_price(r) for r in tpex_rows.values())
    if not twse_has_valid or not tpex_has_valid:
        bad_markets = (["TWSE MI_INDEX"] if not twse_has_valid else []) + (["TPEx dailyQuotes"] if not tpex_has_valid else [])
        bad_cells = (twse_bad if not twse_has_valid else []) + (tpex_bad if not tpex_has_valid else [])
        detail = _format_unreadable_summary(bad_cells)
        raise DataAbort(f"{date_label(day)} {'、'.join(bad_markets)} 行情整張無任何有效列；拒絕繼續掃描{detail}")
    return {"上市": twse_rows, "上櫃": tpex_rows}


def _format_unreadable_summary(cells: list[dict[str, Any]], limit: int = 5) -> str:
    if not cells:
        return ""
    sample = "；".join(
        f"檔名={c.get('file')} 代號={c.get('stock_id')} 欄位={c.get('field')} 原值={c.get('raw_value')!r}"
        for c in cells[:limit]
    )
    return f"（讀不懂共 {len(cells)} 格，前 {min(len(cells), limit)} 格：{sample}）"


def _has_verified_flow_table(rows: dict[str, dict[str, Any]]) -> bool:
    return bool(rows) and any(r.get("flow_verified", True) for r in rows.values())


def fetch_flow_day(
    fetcher: OfficialFetcher,
    day: date,
    *,
    unreadable: list[dict[str, Any]] | None = None,
) -> dict[str, dict[str, dict[str, Any]]]:
    compact_day = compact(day)
    twse_cache = f"t86_{compact_day}.json"
    tpex_cache = f"tpexinsti_{compact_day}.json"
    twse_url = (
        "https://www.twse.com.tw/rwd/zh/fund/T86"
        f"?date={compact_day}&selectType=ALLBUT0999&response=json"
    )
    tpex_url = (
        "https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade"
        f"?date={urllib.parse.quote(slash(day))}&type=Daily&response=json"
    )
    def validate_flow(
        body: dict[str, Any], label: str, cache_name: str,
        parser: Callable[..., dict[str, Any]],
    ) -> None:
        if not isinstance(body, dict):
            raise DataAbort(f"{date_label(day)} {label} 法人回應不是 JSON object；不得寫入 cache")
        validate_exact_date(body, day, label)
        check_unreadable: list[dict[str, Any]] = []
        try:
            rows = parser(body, unreadable=check_unreadable, source_file=cache_name, day_iso=day.isoformat())
        except (TypeError, ValueError, KeyError, IndexError, AttributeError) as exc:
            raise DataAbort(f"{date_label(day)} {label} 法人資料結構不符；不得寫入 cache") from exc
        if not _has_verified_flow_table(rows):
            detail = _format_unreadable_summary(check_unreadable)
            raise DataAbort(f"{date_label(day)} {label} 法人資料尚未完整；不得寫入 cache{detail}")

    twse = fetcher.json(
        "TWSE T86", twse_url, twse_cache,
        validator=lambda body: validate_flow(body, "TWSE T86", twse_cache, parse_twse_flows),
        refetch_invalid_cache=True,
    )
    tpex = fetcher.json(
        "TPEx insti/dailyTrade", tpex_url, tpex_cache,
        validator=lambda body: validate_flow(body, "TPEx insti/dailyTrade", tpex_cache, parse_tpex_flows),
        refetch_invalid_cache=True,
    )
    validate_exact_date(twse, day, "TWSE T86")
    validate_exact_date(tpex, day, "TPEx insti/dailyTrade")
    twse_bad: list[dict[str, Any]] = []
    tpex_bad: list[dict[str, Any]] = []
    twse_rows = parse_twse_flows(twse, unreadable=twse_bad, source_file=twse_cache, day_iso=day.isoformat())
    tpex_rows = parse_tpex_flows(tpex, unreadable=tpex_bad, source_file=tpex_cache, day_iso=day.isoformat())
    if unreadable is not None:
        unreadable.extend(twse_bad)
        unreadable.extend(tpex_bad)
    if not _has_verified_flow_table(twse_rows) or not _has_verified_flow_table(tpex_rows):
        detail = _format_unreadable_summary(twse_bad + tpex_bad)
        raise DataAbort(f"{date_label(day)} 法人資料未完整涵蓋上市與上櫃{detail}")
    return {"上市": twse_rows, "上櫃": tpex_rows}


SAME_DAY_SELECTION_EARLIEST_HOUR = 15


def fetch_price_history(
    fetcher: OfficialFetcher,
    end: date,
    required_dates: Iterable[date],
    minimum_sessions: int = 20,
    now_taipei: datetime | None = None,
    verified_closure_last_session: date | None = None,
) -> tuple[
    dict[date, dict[str, dict[str, dict[str, Any]]]],
    dict[str, Any],
]:
    now = now_taipei or datetime.now(ZoneInfo("Asia/Taipei"))
    if verified_closure_last_session is not None and (
        end.weekday() != 4
        or not verified_closure_last_session < end
        or (end - verified_closure_last_session).days > 4
    ):
        raise DataAbort("已驗休市的最後交易日與週五選股槽不相鄰")
    # 當日行情是否完整由下方 require_complete（雙市場 exact date＋非空解析）與
    # 「當日行情缺失」兩道資料檢查負責；時鐘只擋收盤前（13:30 收盤、行情 14:30 前上架）。
    # 舊版寫死 20:00，但證交所 18:10 前就公布齊全：EP60 在 19:4x 提前跑與 20:01 正式跑
    # 結果逐行相同，週五錄音（19:00 前後）卻因此永遠拿不到「誰先表態」榜單。
    if end > now.date() or (
        end == now.date() and now.hour < SAME_DAY_SELECTION_EARLIEST_HOUR
        and verified_closure_last_session is None
    ):
        raise DataAbort(
            f"selection slot {date_label(end)} 尚未到安全盤後時間；不得把未完成交易日當休市"
        )
    sessions: dict[date, dict[str, dict[str, dict[str, Any]]]] = {}
    observations: list[dict[str, Any]] = []
    cursor = end
    for _ in range(75):
        if cursor.weekday() < 5:
            # Only the caller's independently verified dual-market closure may
            # bypass the same-day complete-quote gate. An empty response alone
            # never proves that the market was closed.
            if cursor == end and end == now.date() and verified_closure_last_session is None:
                data = fetch_price_day(fetcher, cursor, require_complete=True)
            else:
                data = fetch_price_day(fetcher, cursor)
            if cursor == end and verified_closure_last_session is not None and data:
                raise DataAbort(f"{date_label(end)} 已驗休市卻取得完整交易行情；請重驗日曆")
            if cursor == end and end == now.date() and not data and verified_closure_last_session is None:
                raise DataAbort(f"{date_label(end)} 當日行情缺失；不得把出刊日當休市")
            compact_day = compact(cursor)
            twse_source = fetcher.sources.get(f"mi_{compact_day}.json")
            tpex_source = fetcher.sources.get(f"tpexq_{compact_day}.json")
            if not twse_source or not tpex_source:
                raise DataAbort(f"{date_label(cursor)} market calendar 缺雙市場 source proof")
            observations.append({
                "date": cursor.isoformat(),
                "status": "COMPLETE" if data else "CLOSED",
                "twse_source_sha256": twse_source["sha256"],
                "tpex_source_sha256": tpex_source["sha256"],
            })
            if data:
                sessions[cursor] = data
                if len(sessions) >= minimum_sessions and all(day in sessions for day in required_dates):
                    break
        cursor -= timedelta(days=1)
    missing = [date_label(day) for day in required_dates if day not in sessions]
    if missing:
        raise DataAbort(f"價格窗缺目標交易日：{', '.join(missing)}")
    if len(sessions) < minimum_sessions:
        raise DataAbort(f"月線需要 {minimum_sessions} 個交易日，實得 {len(sessions)}")
    market_as_of_date = max(sessions)
    if verified_closure_last_session is not None and market_as_of_date != verified_closure_last_session:
        raise DataAbort(
            f"已驗休市的最後交易日應為 {date_label(verified_closure_last_session)}，"
            f"實抓行情停在 {date_label(market_as_of_date)}"
        )
    calendar_payload = {
        "contract_version": MARKET_CALENDAR_CONTRACT_VERSION,
        "selection_slot_date": end.isoformat(),
        "market_as_of_date": market_as_of_date.isoformat(),
        "observations": sorted(observations, key=lambda row: row["date"]),
    }
    market_calendar = {
        **calendar_payload,
        "snapshot_sha256": canonical_payload_sha256(calendar_payload),
    }
    return dict(sorted(sessions.items())), market_calendar


def index_change_pct(start_value: float, end_value: float) -> float:
    """大盤指數區間漲跌幅百分比（R10 Python 正本，不提前取位）。"""
    if (
        isinstance(start_value, bool)
        or isinstance(end_value, bool)
        or not isinstance(start_value, (int, float))
        or not isinstance(end_value, (int, float))
        or not math.isfinite(start_value)
        or not math.isfinite(end_value)
        or start_value <= 0
        or end_value <= 0
    ):
        raise DataAbort(f"指數起訖點位必須是正數：{start_value!r} -> {end_value!r}")
    return (end_value / start_value - 1.0) * 100.0


def fetch_benchmarks(
    fetcher: OfficialFetcher, price_start: date, week_end: date
) -> dict[str, dict[str, float]]:
    months = sorted({price_start.strftime("%Y%m"), week_end.strftime("%Y%m")})
    twse_points: dict[str, float] = {}
    tpex_points: dict[str, float] = {}
    for month in months:
        query_day = week_end if month == week_end.strftime("%Y%m") else price_start
        fmt_url = (
            "https://www.twse.com.tw/exchangeReport/FMTQIK"
            f"?response=json&date={compact(query_day)}"
        )
        fmt = fetcher.json(
            "TWSE FMTQIK",
            fmt_url,
            f"fmtqik_{month}_asof_{compact(query_day)}.json",
        )
        if (response_date(fmt) or "")[:6] != month:
            raise DataAbort(f"TWSE FMTQIK 月份不符：期待 {month}，回傳 {fmt.get('date')}")
        for row in fmt.get("data", []):
            iso = roc_slash_to_iso(row[0])
            index = number(row[4])
            if iso and index is not None:
                twse_points[iso] = index

        tpex_url = (
            "https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingIndex"
            f"?date={urllib.parse.quote(slash(query_day))}&response=json"
        )
        tpex = fetcher.json(
            "TPEx tradingIndex",
            tpex_url,
            f"tpexindex_{month}_asof_{compact(query_day)}.json",
        )
        if (response_date(tpex) or "")[:6] != month:
            raise DataAbort(f"TPEx tradingIndex 月份不符：期待 {month}，回傳 {tpex.get('date')}")
        table = find_table(tpex, "日成交量值指數")
        for row in (table or {}).get("data", []):
            iso = roc_slash_to_iso(row[0])
            index = number(row[4])
            if iso and index is not None:
                tpex_points[iso] = index

    start_key, end_key = price_start.isoformat(), week_end.isoformat()
    if start_key not in twse_points or end_key not in twse_points:
        raise DataAbort(f"FMTQIK 未同時涵蓋 {date_label(price_start)} 與 {date_label(week_end)}")
    if start_key not in tpex_points or end_key not in tpex_points:
        raise DataAbort(f"TPEx 指數未同時涵蓋 {date_label(price_start)} 與 {date_label(week_end)}")
    return {
        "上市": {
            "start": twse_points[start_key],
            "end": twse_points[end_key],
            "return_pct": index_change_pct(twse_points[start_key], twse_points[end_key]),
        },
        "上櫃": {
            "start": tpex_points[start_key],
            "end": tpex_points[end_key],
            "return_pct": index_change_pct(tpex_points[start_key], tpex_points[end_key]),
        },
    }


def validate_company_profile_as_of(
    rows: Any,
    *,
    expected: date,
    date_field: str,
    source: str,
) -> None:
    """Require every company-profile row to be the frozen selection as-of date."""
    if not isinstance(rows, list) or not rows:
        raise DataAbort(f"{source} 公司基本資料為空或不是 array")
    if any(
        not isinstance(row, dict)
        or date_field not in row
        or not str(row.get(date_field, "")).strip()
        for row in rows
    ):
        raise DataAbort(f"{source} 公司基本資料缺少必要日期欄 {date_field}")
    expected_roc = f"{expected.year - 1911:03d}{expected.month:02d}{expected.day:02d}"
    actual = {
        str(row.get(date_field, "")).strip()
        if isinstance(row, dict) else "non-object-row"
        for row in rows
    }
    if actual != {expected_roc} or len(actual) != 1:
        shown = ", ".join(sorted(value or "missing" for value in actual))
        raise CompanyProfileAsOfMismatch(
            f"{source} {date_field} 不符 selection as-of {date_label(expected)}："
            f"期待 {expected_roc}，實為 {shown or 'missing'}"
        )


class CompanyProfileReplay(NamedTuple):
    """Company master exactly as it was observed at a pinned postclose intake."""

    twse_rows: list[dict[str, Any]]
    tpex_rows: list[dict[str, Any]]
    recent_body: dict[str, Any]
    twse_reporting_date: date
    witness: dict[str, Any]
    source_receipts: dict[str, dict[str, Any]]


def _replay_abort(message: str) -> None:
    raise DataAbort(f"company-profile replay 拒收：{message}")


def _replay_market_close(market_as_of_date: date) -> datetime:
    """Asia/Taipei close of the target session; never hand-compute an epoch."""
    hour, minute = COMPANY_PROFILE_REPLAY_MIN_OBSERVED_HHMM
    return datetime(
        market_as_of_date.year,
        market_as_of_date.month,
        market_as_of_date.day,
        hour,
        minute,
        tzinfo=ZoneInfo("Asia/Taipei"),
    )


def _replay_taipei_datetime(value: Any, label: str) -> datetime:
    """Parse a pinned timestamp as Asia/Taipei; never hand-compute an epoch."""
    text = str(value or "").strip()
    parsed: datetime | None = None
    try:
        parsed = datetime.strptime(text, "%Y-%m-%d %H:%M:%S")
    except ValueError:
        try:
            parsed = datetime.fromisoformat(text)
        except ValueError:
            parsed = None
    if parsed is None:
        _replay_abort(f"{label} 不是可解析的時間戳：{text or 'missing'}")
    assert parsed is not None  # _replay_abort always raises
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=ZoneInfo("Asia/Taipei"))
    return parsed.astimezone(ZoneInfo("Asia/Taipei"))


def _replay_iso_date(value: Any, label: str) -> date:
    text = str(value or "").strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        _replay_abort(f"{label} 不是 YYYY-MM-DD：{text or 'missing'}")
    try:
        return date.fromisoformat(text)
    except ValueError as exc:
        raise DataAbort(f"company-profile replay 拒收：{label} 非法日期 {text}") from exc


def _replay_json(path: Path, label: str) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise DataAbort(f"company-profile replay 拒收：{label} 讀取失敗：{exc}") from exc


def load_company_profile_replay(
    intake_path: Path,
    *,
    episode: int,
    selection_slot_date: date,
    market_as_of_date: date,
    trading_sessions: Iterable[date],
    expected_intake_sha256: str,
    podcast_dir: Path | None = None,
    now_taipei: datetime | None = None,
) -> CompanyProfileReplay:
    """Replay the company master exactly as the pinned postclose intake observed it.

    This is the ONLY path allowed to accept a company-profile 出表日期 older than the
    selection as-of.  An ordinary live run keeps `validate_company_profile_as_of` on
    the exact as-of, because a live fetch can always be re-run and a lagging master
    there means "we do not know today's roster yet".

    A replay is different in kind: the observation already happened, is already bound
    into a pinned intake, and cannot be re-taken. A closed Friday may observe the
    prior trading session's master on Friday, but cannot claim Friday trading data
    or admit a master dated after that prior session. The entry point is unreachable
    unless the caller names the intake digest up front and the whole chain re-hashes
    to the pinned values —
    expected intake sha256 -> intake bytes -> `current_source_receipts` sector-board
    sha256 -> content-addressed raw bodies — and every date is cross-checked against the trading calendar this run
    actually fetched, not against an assumed weekday.

    What it deliberately does NOT do: it never claims same-day live provenance.  The
    witness records reporting_date / observed_at / replayed_at separately so a formal
    downstream gate can tell a replay apart from a live same-day source.
    """
    expected_intake = str(expected_intake_sha256 or "").strip().lower()
    if not re.fullmatch(r"[0-9a-f]{64}", expected_intake):
        _replay_abort(
            "缺少配對的 expected intake sha256（64 位 hex）："
            f"{expected_intake_sha256 or 'missing'}。"
            "鏈內自洽不代表這是原本那份 intake，頂層必須先鎖 bytes"
        )
    now = now_taipei or datetime.now(ZoneInfo("Asia/Taipei"))
    base = (podcast_dir or Path(__file__).resolve().parents[1]).resolve()
    episode_dir = (base / f"ep{episode}").resolve()
    raw_dir = (base / "data" / "raw").resolve()

    sessions = sorted(set(trading_sessions))
    if not sessions:
        _replay_abort("本次執行沒有實抓交易 calendar，無從驗證回放日期")
    if market_as_of_date not in sessions:
        _replay_abort(
            f"market as-of {date_label(market_as_of_date)} 不在本次實抓交易 calendar 內"
        )
    live_sessions = set(sessions)
    session_index = {day: position for position, day in enumerate(sessions)}
    target_position = session_index[market_as_of_date]
    # A Friday market holiday can have its postclose intake on the Friday while
    # the last actual session is Thursday.  The pinned intake must still carry
    # company rows dated no later than that last session, and the verified
    # calendar must contain no intervening trading day.  An ordinary live fetch
    # remains subject to the exact market-as-of gate.
    holiday_slot = selection_slot_date > market_as_of_date
    if holiday_slot and (
        selection_slot_date.weekday() != 4
        or (selection_slot_date - market_as_of_date).days > 4
        or any(market_as_of_date < day <= selection_slot_date for day in sessions)
    ):
        _replay_abort("休市 slot 與最後交易日不相鄰，或期間另有交易 session")
    observation_date = selection_slot_date if holiday_slot else market_as_of_date
    # target close <= observed <= snapshot <= intake built <= replayed now.
    target_close = _replay_market_close(market_as_of_date)

    intake_path = Path(intake_path).resolve()
    if not intake_path.is_relative_to(episode_dir):
        _replay_abort(f"intake 必須位於 ep{episode} 目錄 {episode_dir} 內：{intake_path}")
    if not intake_path.is_file():
        _replay_abort(f"intake 不存在：{intake_path}")
    intake_sha256 = sha256_file(intake_path)
    # Lock the top of the chain BEFORE parsing anything out of it.  An operator who
    # edits the board and re-writes the intake's board sha256 produces a perfectly
    # self-consistent chain; only a caller-supplied digest catches that.
    if intake_sha256 != expected_intake:
        _replay_abort(
            f"intake sha256 不符 caller 指定值：期待 {expected_intake}，"
            f"實檔 {intake_sha256}"
        )
    intake = _replay_json(intake_path, "intake")
    if not isinstance(intake, dict):
        _replay_abort("intake 不是 object")
    if intake.get("schema_version") != "editorial-intake/postclose-delta-v1":
        _replay_abort(f"intake schema_version 不符：{intake.get('schema_version')}")
    if intake.get("phase") != "postclose_delta":
        _replay_abort(f"intake phase 必須是 postclose_delta：{intake.get('phase')}")
    if str(intake.get("episode")) != f"EP{episode}":
        _replay_abort(f"intake episode {intake.get('episode')} 不是 EP{episode}")
    if str(intake.get("air_date")) != date_label(selection_slot_date):
        _replay_abort(
            f"intake air_date {intake.get('air_date')} 不是 selection slot "
            f"{date_label(selection_slot_date)}"
        )
    built_at = _replay_taipei_datetime(intake.get("built_at"), "intake built_at")
    if built_at > now:
        _replay_abort(f"intake built_at {intake.get('built_at')} 在未來")

    receipts = intake.get("current_source_receipts")
    if not isinstance(receipts, list) or not receipts:
        _replay_abort("intake 缺 current_source_receipts")
    board_receipts = [
        row for row in receipts
        if isinstance(row, dict) and row.get("role") == "closing_candidate_delta"
    ]
    if len(board_receipts) != 1:
        _replay_abort(
            f"closing_candidate_delta receipt 必須唯一，實得 {len(board_receipts)}"
        )
    board_receipt = board_receipts[0]
    if board_receipt.get("id") != "current_sector_board":
        _replay_abort(
            f"closing_candidate_delta receipt id 不符：{board_receipt.get('id')}"
        )
    board_rel = str(board_receipt.get("path") or "")
    board_path = (base / board_rel).resolve() if board_rel else base
    if not board_rel or not board_path.is_relative_to(episode_dir):
        _replay_abort(
            f"sector-board 必須位於 ep{episode} 目錄內：{board_rel or 'missing'}"
        )
    if not board_path.is_file():
        _replay_abort(f"sector-board 不存在：{board_path}")
    board_declared = str(board_receipt.get("sha256") or "")
    if not re.fullmatch(r"[0-9a-f]{64}", board_declared):
        _replay_abort(
            f"sector-board sha256 不是 64 位 hex：{board_declared or 'missing'}"
        )
    board_actual = sha256_file(board_path)
    if board_actual != board_declared:
        _replay_abort(
            f"sector-board sha256 不符：intake 記 {board_declared}，實檔 {board_actual}"
        )

    board = _replay_json(board_path, "sector-board")
    if not isinstance(board, dict):
        _replay_abort("sector-board 不是 object")
    if board.get("schema_version") != "sector-board/v1":
        _replay_abort(f"sector-board schema_version 不符：{board.get('schema_version')}")
    if board.get("episode") != episode:
        _replay_abort(f"sector-board episode {board.get('episode')} 不是 {episode}")
    window = board.get("window")
    if not isinstance(window, dict):
        _replay_abort("sector-board 缺 window")
    if not holiday_slot and str(window.get("as_of")) != selection_slot_date.isoformat():
        _replay_abort(
            f"sector-board window.as_of {window.get('as_of')} 不是 selection slot "
            f"{selection_slot_date.isoformat()}"
        )
    if str(window.get("as_of")) != market_as_of_date.isoformat():
        _replay_abort(
            f"sector-board window.as_of {window.get('as_of')} 不是本次 market as_of "
            f"{market_as_of_date.isoformat()}"
        )
    raw_session_dates = window.get("session_dates")
    if not isinstance(raw_session_dates, list) or not raw_session_dates:
        _replay_abort("sector-board window.session_dates 為空")
    board_sessions = [
        _replay_iso_date(value, "sector-board session_dates") for value in raw_session_dates
    ]
    if board_sessions != sorted(set(board_sessions)):
        _replay_abort("sector-board session_dates 重複或未排序")
    if board_sessions[-1] != market_as_of_date:
        _replay_abort(
            f"sector-board session_dates 末日 {board_sessions[-1].isoformat()} "
            f"不是 market as-of {market_as_of_date.isoformat()}"
        )
    outside = [day.isoformat() for day in board_sessions if day not in live_sessions]
    if outside:
        _replay_abort(
            "sector-board session_dates 不在本次實抓交易 calendar 內："
            + "、".join(outside)
        )
    snapshot_at = _replay_taipei_datetime(
        window.get("fetched_at"), "sector-board window.fetched_at"
    )
    if snapshot_at > now:
        _replay_abort(f"sector-board snapshot 時間 {window.get('fetched_at')} 在未來")
    if built_at.date() != observation_date:
        _replay_abort(
            f"intake built_at {intake.get('built_at')} 不在目標 as-of "
            f"{observation_date.isoformat()} 當天（Asia/Taipei）"
        )
    if snapshot_at > built_at:
        _replay_abort(
            f"sector-board snapshot 時間 {window.get('fetched_at')} 晚於 intake built_at "
            f"{intake.get('built_at')}"
        )

    evidence_rows = board.get("source_evidence")
    if not isinstance(evidence_rows, list) or not evidence_rows:
        _replay_abort("sector-board 缺 source_evidence")
    wanted: dict[str, dict[str, Any]] = {}
    for row in evidence_rows:
        if not isinstance(row, dict):
            continue
        source_id = str(row.get("source_id") or "")
        if source_id not in COMPANY_PROFILE_REPLAY_ENDPOINTS:
            continue
        if source_id in wanted:
            _replay_abort(f"source_evidence 有重複的 {source_id}")
        wanted[source_id] = row
    for source_id, endpoint in COMPANY_PROFILE_REPLAY_ENDPOINTS.items():
        row = wanted.get(source_id)
        if row is None:
            _replay_abort(f"source_evidence 缺 {source_id}")
            continue
        if row.get("role") != "master":
            _replay_abort(f"{source_id} role 必須是 master：{row.get('role')}")
        if str(row.get("endpoint")) != endpoint:
            _replay_abort(
                f"{source_id} endpoint 不符：期待 {endpoint}，實為 {row.get('endpoint')}；"
                "不得用別的 endpoint（例如 MI_QFIIS 的發行股數）冒充公司基本資料 master"
            )

    loaded: dict[str, dict[str, Any]] = {}
    for source_id in COMPANY_PROFILE_REPLAY_ENDPOINTS:
        row = wanted[source_id]
        digest = str(row.get("raw_sha256") or "")
        if not re.fullmatch(r"[0-9a-f]{64}", digest):
            _replay_abort(f"{source_id} raw sha256 不是 64 位 hex：{digest or 'missing'}")
        raw_path = (raw_dir / f"{digest}.json").resolve()
        if not raw_path.is_relative_to(raw_dir):
            _replay_abort(f"{source_id} raw 路徑逃出 data/raw：{raw_path}")
        if not raw_path.is_file():
            _replay_abort(f"{source_id} raw 不存在：{raw_path}")
        raw_actual = sha256_file(raw_path)
        if raw_actual != digest:
            _replay_abort(
                f"{source_id} raw sha256 不符：宣告 {digest}，實檔 {raw_actual}"
            )
        observed_at = _replay_taipei_datetime(
            row.get("fetched_at"), f"{source_id} fetched_at"
        )
        if observed_at > now:
            _replay_abort(f"{source_id} 觀測時間 {row.get('fetched_at')} 在未來")
        if observed_at > snapshot_at:
            _replay_abort(
                f"{source_id} 觀測時間 {row.get('fetched_at')} 晚於原 snapshot "
                f"{window.get('fetched_at')}"
            )
        if observed_at.date() != observation_date:
            expected_label = (
                f"intake 日 {observation_date.isoformat()}" if holiday_slot
                else f"目標 as-of {market_as_of_date.isoformat()}"
            )
            _replay_abort(
                f"{source_id} 觀測日 {observed_at.date().isoformat()} 不是{expected_label}；"
                "前一個交易 session 的觀測不是"
                "「當時所知」"
            )
        if observed_at < target_close:
            hour, minute = COMPANY_PROFILE_REPLAY_MIN_OBSERVED_HHMM
            _replay_abort(
                f"{source_id} 觀測時間 {row.get('fetched_at')} 不在收盤後"
                f"（{hour:02d}:{minute:02d} 之後才算）"
            )
        reporting_date = _replay_iso_date(
            row.get("returned_date"), f"{source_id} returned_date"
        )
        if reporting_date > market_as_of_date:
            _replay_abort(
                f"{source_id} returned_date {reporting_date.isoformat()} 晚於 market as-of "
                f"{market_as_of_date.isoformat()}"
            )
        if reporting_date not in session_index:
            _replay_abort(
                f"{source_id} returned_date {reporting_date.isoformat()} 不是實際交易 session"
            )
        lag = target_position - session_index[reporting_date]
        if lag > COMPANY_PROFILE_REPLAY_MAX_LAG_SESSIONS:
            _replay_abort(
                f"{source_id} returned_date {reporting_date.isoformat()} 落後 market as-of "
                f"{lag} 個交易 session，上限 {COMPANY_PROFILE_REPLAY_MAX_LAG_SESSIONS}"
            )
        if reporting_date > observed_at.date():
            _replay_abort(
                f"{source_id} returned_date {reporting_date.isoformat()} 晚於觀測日 "
                f"{observed_at.date().isoformat()}"
            )
        body = _replay_json(raw_path, f"{source_id} raw")
        loaded[source_id] = {
            "body": body,
            "digest": digest,
            "raw_path": raw_path,
            "observed_at": observed_at,
            "observed_at_text": str(row.get("fetched_at")),
            "reporting_date": reporting_date,
            "lag": lag,
        }

    # The declared returned_date must match what the bytes actually say.  Without this
    # an operator could pair any raw body with any as-of and the SHA chain would still
    # verify — the chain proves the file is untouched, not that it is the right file.
    validate_company_profile_as_of(
        loaded["twse_master"]["body"],
        expected=loaded["twse_master"]["reporting_date"],
        date_field="出表日期",
        source="TWSE company profile (replay)",
    )
    validate_company_profile_as_of(
        loaded["tpex_master"]["body"],
        expected=loaded["tpex_master"]["reporting_date"],
        date_field="Date",
        source="TPEx company profile (replay)",
    )
    recent_body = loaded["twse_recent_listings"]["body"]
    if not isinstance(recent_body, dict):
        _replay_abort("twse_recent_listings replay body 不是 object")
    recent_semantics = str(wanted["twse_recent_listings"].get("date_semantics"))
    if recent_semantics != "request_as_of_endpoint_response_date_null":
        _replay_abort(
            f"twse_recent_listings date_semantics 不符：{recent_semantics}"
        )
    if response_date(recent_body) is not None:
        _replay_abort(
            "twse_recent_listings date_semantics 宣告 endpoint 沒有回應日期，"
            f"但 body 帶了 date={recent_body.get('date')}"
        )
    if loaded["twse_recent_listings"]["reporting_date"] != market_as_of_date:
        _replay_abort(
            "twse_recent_listings returned_date 是 request as-of，必須等於 market as-of "
            f"{market_as_of_date.isoformat()}"
        )

    def relative(path: Path) -> str:
        try:
            return str(path.relative_to(base))
        except ValueError:
            return str(path)

    def row_count(source_id: str) -> int:
        body = loaded[source_id]["body"]
        if isinstance(body, list):
            return len(body)
        data = body.get("data") or ((body.get("tables") or [{}])[0].get("data") or [])
        return len(data)

    witness: dict[str, Any] = {
        "contract_version": COMPANY_PROFILE_REPLAY_CONTRACT_VERSION,
        "mode": "replay_pinned_intake",
        # Formal downstream gates must be able to tell this apart from a live
        # same-day fetch.  Never flip this to True.
        "claims_live_same_day_source": False,
        "selection_slot_date": selection_slot_date.isoformat(),
        "market_as_of_date": market_as_of_date.isoformat(),
        "holiday_slot_replay": holiday_slot,
        "replayed_at": now.isoformat(),
        "max_reporting_lag_sessions": COMPANY_PROFILE_REPLAY_MAX_LAG_SESSIONS,
        "trading_calendar_basis": "scanner_verified_actual_trading_days",
        "intake": {
            "path": relative(intake_path),
            "sha256": intake_sha256,
            "episode": str(intake.get("episode")),
            "air_date": str(intake.get("air_date")),
            "built_at": str(intake.get("built_at")),
        },
        "sector_board": {
            "path": relative(board_path),
            "sha256": board_declared,
            "as_of": str(window.get("as_of")),
            "session_dates": [day.isoformat() for day in board_sessions],
            "snapshot_fetched_at": str(window.get("fetched_at")),
        },
        "sources": {
            source_id: {
                "endpoint": COMPANY_PROFILE_REPLAY_ENDPOINTS[source_id],
                "raw_path": relative(entry["raw_path"]),
                "raw_sha256": entry["digest"],
                "reporting_date": entry["reporting_date"].isoformat(),
                "reporting_lag_sessions": entry["lag"],
                "observed_at": entry["observed_at_text"],
                "row_count": row_count(source_id),
            }
            for source_id, entry in sorted(loaded.items())
        },
        "note": (
            "回放的是原 postclose intake 當時真的抓到的 company master。"
            "reporting_date 可能早於 selection as-of；不得對外宣稱為同日 live 取數。"
        ),
    }

    source_receipts = {
        COMPANY_PROFILE_REPLAY_CACHE_NAMES[source_id]: {
            "source": f"{COMPANY_PROFILE_REPLAY_ENDPOINTS[source_id]} (replay)",
            "url": COMPANY_PROFILE_REPLAY_URLS[source_id],
            "cache": str(entry["raw_path"]),
            "cache_hit": False,
            "transport": "replay_pinned_intake",
            "sha256": entry["digest"],
            "reporting_date": entry["reporting_date"].isoformat(),
            "reporting_lag_sessions": entry["lag"],
            "observed_at": entry["observed_at_text"],
            "replayed_at": now.isoformat(),
            "replay_intake_sha256": intake_sha256,
            "replay_sector_board_sha256": board_declared,
            "claims_live_same_day_source": False,
        }
        for source_id, entry in loaded.items()
    }

    return CompanyProfileReplay(
        twse_rows=loaded["twse_master"]["body"],
        tpex_rows=loaded["tpex_master"]["body"],
        recent_body=recent_body,
        twse_reporting_date=loaded["twse_master"]["reporting_date"],
        witness=witness,
        source_receipts=source_receipts,
    )


def company_profile_source_identity(
    *,
    market_as_of_date: date,
    replay: CompanyProfileReplay | None,
) -> dict[str, Any]:
    """Stable identity of where this run read the company master from.

    `replayed_at` is deliberately excluded: a legitimate second pass runs at a
    different wall clock and must still match the first pass.  Everything that could
    change *which bytes were read* is in — mode, the pinned intake and sector-board
    digests, and per-source endpoint / raw digest / reporting date / observation time.

    A live run has no pinned bytes to bind (it re-fetches, and is held to the exact
    as-of gate instead), so its identity is only mode + as-of.  That is the honest
    whole of it, and it still makes a live<->replay switch between the two passes a
    hash mismatch, which is the failure this identity exists to catch.
    """
    if replay is None:
        return {
            "contract_version": COMPANY_PROFILE_SOURCE_IDENTITY_CONTRACT_VERSION,
            "mode": "live_exact_as_of",
            "market_as_of_date": market_as_of_date.isoformat(),
        }
    witness = replay.witness
    return {
        "contract_version": COMPANY_PROFILE_SOURCE_IDENTITY_CONTRACT_VERSION,
        "mode": witness["mode"],
        "market_as_of_date": market_as_of_date.isoformat(),
        "intake_sha256": witness["intake"]["sha256"],
        "sector_board_sha256": witness["sector_board"]["sha256"],
        "sources": {
            source_id: {
                "endpoint": entry["endpoint"],
                "raw_sha256": entry["raw_sha256"],
                "reporting_date": entry["reporting_date"],
                "observed_at": entry["observed_at"],
            }
            for source_id, entry in sorted(witness["sources"].items())
        },
    }


def company_profile_source_identity_sha256(
    *,
    market_as_of_date: date,
    replay: CompanyProfileReplay | None,
) -> str:
    return canonical_payload_sha256(
        company_profile_source_identity(
            market_as_of_date=market_as_of_date, replay=replay
        )
    )


def fetch_company_maps(
    fetcher: OfficialFetcher,
    as_of: date,
    replay: CompanyProfileReplay | None = None,
) -> dict[str, dict[str, dict[str, Any]]]:
    if replay is not None:
        # Historical replay: transport is the pinned intake, not the network.
        # Parsing, ordinary-share filtering and the issued-shares field read below
        # stay byte-identical to the live path.
        twse = replay.twse_rows
        tpex = replay.tpex_rows
        recent = replay.recent_body
        fetcher.sources.update(replay.source_receipts)
        return _build_company_maps(as_of, twse, tpex, recent, replay=replay)
    twse_url = "https://openapi.twse.com.tw/v1/opendata/t187ap03_L"
    twse_csv_url = "https://mopsfin.twse.com.tw/opendata/t187ap03_L.csv"
    tpex_url = "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O"
    recent_url = "https://www.twse.com.tw/rwd/zh/company/newlisting?response=json"
    twse_validator = lambda body: validate_company_profile_as_of(
        body,
        expected=as_of,
        date_field="出表日期",
        source="TWSE company profile",
    )
    try:
        twse = fetcher.json(
            "TWSE company profile",
            twse_url,
            "twse_ind.json",
            validator=twse_validator,
            frozen_as_of_cache=True,
        )
    except CompanyProfileAsOfMismatch as json_error:
        twse = fetcher.csv_json(
            "TWSE company profile CSV fallback",
            twse_csv_url,
            "twse_ind.json",
            validator=twse_validator,
            fallback_from=str(json_error),
        )
    tpex = fetcher.json(
        "TPEx company profile",
        tpex_url,
        "tpex_ind.json",
        validator=lambda body: validate_company_profile_as_of(
            body,
            expected=as_of,
            date_field="Date",
            source="TPEx company profile",
        ),
        frozen_as_of_cache=True,
    )
    recent = fetcher.json(
        "TWSE recent listings", recent_url, "twse_newlisting.json", max_age_seconds=21_600
    )
    return _build_company_maps(as_of, twse, tpex, recent)


def _build_company_maps(
    as_of: date,
    twse: list[dict[str, Any]],
    tpex: list[dict[str, Any]],
    recent: dict[str, Any],
    replay: CompanyProfileReplay | None = None,
) -> dict[str, dict[str, dict[str, Any]]]:
    companies = {
        "上市": {
            str(row.get("公司代號", "")).strip(): {
                "name": str(row.get("公司簡稱", "")).strip(),
                "industry_code": str(row.get("產業別", "")).strip(),
                "issued_common_shares": issued_common_shares(row, "上市"),
                "issued_common_shares_field": ISSUED_SHARES_FIELDS["上市"],
            }
            for row in twse
            if is_common_stock(str(row.get("公司代號", "")).strip())
        },
        "上櫃": {
            str(row.get("SecuritiesCompanyCode", "")).strip(): {
                "name": str(row.get("CompanyAbbreviation") or row.get("CompanyName") or "").strip(),
                "industry_code": str(row.get("SecuritiesIndustryCode", "")).strip(),
                "issued_common_shares": issued_common_shares(row, "上櫃"),
                "issued_common_shares_field": ISSUED_SHARES_FIELDS["上櫃"],
            }
            for row in tpex
            if is_common_stock(str(row.get("SecuritiesCompanyCode", "")).strip())
        },
    }
    fields = recent.get("fields") or ((recent.get("tables") or [{}])[0].get("fields") or [])
    rows = recent.get("data") or ((recent.get("tables") or [{}])[0].get("data") or [])
    try:
        code_idx = fields.index("公司代號")
        name_idx = fields.index("公司簡稱")
        date_idx = fields.index("股票上市買賣日期")
    except ValueError as exc:
        raise DataAbort(f"TWSE recent listings 欄位不完整：{fields}") from exc
    fallback_codes: list[str] = []
    for row in rows:
        stock_id = str(row[code_idx] or "").strip()
        match = re.fullmatch(r"(\d{3})[./](\d{2})[./](\d{2})", str(row[date_idx] or "").strip())
        listed_at = (
            date(int(match.group(1)) + 1911, int(match.group(2)), int(match.group(3)))
            if match else None
        )
        if (
            is_common_stock(stock_id)
            and listed_at
            and listed_at <= as_of
            and stock_id not in companies["上市"]
        ):
            companies["上市"][stock_id] = {
                "name": str(row[name_idx] or "").strip(),
                "industry_code": "",
                "master_source": "TWSE recent listings",
                "listed_at": listed_at.isoformat(),
                "issued_common_shares": None,
                "issued_common_shares_field": ISSUED_SHARES_FIELDS["上市"],
            }
            fallback_codes.append(stock_id)
    if replay is not None:
        # A master that is one session stale cannot describe a company that listed
        # after it was published.  Such a code would reach the universe through the
        # recent-listing fallback with issued_common_shares=None — a denominator gap
        # created by the replay itself, not by the official data.  Fail closed.
        lagged = sorted(
            stock_id for stock_id in fallback_codes
            if date.fromisoformat(companies["上市"][stock_id]["listed_at"])
            > replay.twse_reporting_date
        )
        if lagged:
            _replay_abort(
                f"回放的 TWSE master 出表日 {replay.twse_reporting_date.isoformat()} "
                "早於這些個股的上市日，它們會沒有官方股數欄位就進入母體："
                + "、".join(lagged)
            )
        replay.witness["recent_listing_fallback_codes"] = list(fallback_codes)
    return companies


TPEX_EXDAILYQ_FIELDS = ("除權息日期", "代號", "現金股利", "每仟股無償配股", "現金增資股數", "現金增資認購價", "原股東認購股數", "按持股比例仟股認購")
TPEX_SECURITY_ID_RE = re.compile(r"^(?=.{2,12}$)(?=.*\d)[0-9A-Z]+$")


def _tpex_exdailyq_url(action_start: date, week_end: date) -> str:
    params = urllib.parse.urlencode({"startDate": slash(action_start), "endDate": slash(week_end), "response": "json"})
    return f"https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?{params}"


# 掃描自行讀官方每千股欄位，不依賴 Node。JS 換算正本在 strict-number.mjs。
def _per_thousand_shares_to_ratio(per_thousand_shares: float) -> float:
    return per_thousand_shares / 1000.0


def _strict_official_non_negative(value: Any, label: str) -> float:
    return _parse_official_number(value, table="TPEx exDailyQ", field=label, allow_negative=False, label=label)


def _parse_tpex_exdailyq_date(value: Any) -> date | None:
    m = isinstance(value, str) and re.fullmatch(r"(?:(\d{3})/(\d{2})/(\d{2})|(\d{3})(\d{2})(\d{2}))", value.strip())
    if not m:
        return None
    try:
        return date(int(m.group(1) or m.group(4)) + 1911, int(m.group(2) or m.group(5)), int(m.group(3) or m.group(6)))
    except ValueError:
        return None


def parse_tpex_exdailyq_actions(
    body: Any,
    action_start: date,
    week_end: date,
    *,
    unreadable: list[dict[str, Any]] | None = None,
    bad_stocks: set[str] | None = None,
    source_file: str = "",
) -> tuple[dict[str, list[dict[str, Any]]], list[dict[str, str]]]:
    label, expected_date = "TPEx exDailyQ", f"{compact(action_start)}~{compact(week_end)}"
    if not isinstance(body, dict) or str(body.get("stat") or "").strip() != "ok":
        raise DataAbort(f"{label} stat={body.get('stat') if isinstance(body, dict) else type(body).__name__} 必須是 ok")
    if str(body.get("date") or "").strip() != expected_date:
        raise DataAbort(f"{label} date={body.get('date')!r} 與查詢範圍 {expected_date} 不一致")
    tables = body.get("tables")
    if not isinstance(tables, list) or len(tables) != 1 or not isinstance(tables[0], dict):
        raise DataAbort(f"{label} tables 必須是單一表格")
    fields, data, total = tables[0].get("fields"), tables[0].get("data"), tables[0].get("totalCount")
    if not isinstance(fields, list) or not isinstance(data, list) or any(not isinstance(f, str) or not f.strip() for f in fields) or len(set(fields)) != len(fields):
        raise DataAbort(f"{label} fields/data 格式不合法")
    missing = [f for f in TPEX_EXDAILYQ_FIELDS if f not in fields]
    if missing:
        raise DataAbort(f"{label} 缺必要欄位：{', '.join(missing)}")
    if isinstance(total, bool) or not isinstance(total, int) or total != len(data):
        raise DataAbort(f"{label} totalCount={total!r} 與資料列數 {len(data)} 不一致")
    if not data:
        return {}, []
    isolate_bad_rows = unreadable is not None and bad_stocks is not None
    at, events, skipped = {f: i for i, f in enumerate(fields)}, defaultdict(list), []
    bad_row_count = 0
    for idx, row in enumerate(data):
        if not isinstance(row, list) or len(row) != len(fields):
            row_code = str(row[at["代號"]]).strip() if isinstance(row, list) and at["代號"] < len(row) and row[at["代號"]] is not None else ""
            if isolate_bad_rows and is_common_stock(row_code):
                parsed_day = _parse_tpex_exdailyq_date(row[at["除權息日期"]]) if at["除權息日期"] < len(row) else None
                day_iso = parsed_day.isoformat() if parsed_day is not None else ""
                _check_row_width(row, fields, table=label, source_file=source_file or label, day_iso=day_iso, stock_id=row_code, unreadable=unreadable)
                bad_stocks.add(row_code)
                bad_row_count += 1
                continue
            raise DataAbort(f"{label}[{idx}] 欄數必須 exact 等於 fields")
        code = str(row[at["代號"]] if row[at["代號"]] is not None else "").strip()
        if not TPEX_SECURITY_ID_RE.fullmatch(code):
            raise DataAbort(f"{label}[{idx}] 代號不合法：{code or '空白'}")
        common, event_day = is_common_stock(code), _parse_tpex_exdailyq_date(row[at["除權息日期"]])
        if event_day is None:
            if common:
                if isolate_bad_rows:
                    unreadable.append({
                        "file": source_file or label, "date": "", "stock_id": code,
                        "field": "除權息日期", "raw_value": row[at["除權息日期"]],
                        "reason": f"{label}[{idx}] {code} 日期無法解析：{row[at['除權息日期']]!r}",
                    })
                    bad_stocks.add(code)
                    bad_row_count += 1
                    continue
                raise DataAbort(f"{label}[{idx}] {code} 日期無法解析：{row[at['除權息日期']]!r}")
            skipped.append({"stock_id": code, "reason": "INVALID_TPEX_EXDAILYQ_DATE", "detail": str(row[at["除權息日期"]])})
            continue
        if not (action_start <= event_day <= week_end):
            raise DataAbort(f"{label}[{idx}] {code} 除權息日期 {event_day} 不在 {action_start}~{week_end}")
        try:
            row_field_errors: list[tuple[str, Any, str]] = []
            def _read_num(name: str) -> float:
                try:
                    return _strict_official_non_negative(row[at[name]], f"{label} {code}:{event_day} {name}")
                except DataAbort as num_exc:
                    row_field_errors.append((name, row[at[name]], str(num_exc)))
                    raise
            parsed_nums: dict[str, float] = {}
            for name in ("現金股利", "每仟股無償配股", "現金增資股數", "現金增資認購價", "原股東認購股數", "按持股比例仟股認購"):
                try:
                    parsed_nums[name] = _read_num(name)
                except DataAbort:
                    if not (isolate_bad_rows and common):
                        raise
            if row_field_errors:
                for fname, raw_val, reason in row_field_errors:
                    unreadable.append({
                        "file": source_file or label, "date": event_day.isoformat(),
                        "stock_id": code, "field": fname, "raw_value": raw_val, "reason": reason,
                    })
                bad_stocks.add(code)
                bad_row_count += 1
                continue
            cash = parsed_nums["現金股利"]
            stock_ratio = _per_thousand_shares_to_ratio(parsed_nums["每仟股無償配股"])
            sub_shares = parsed_nums["現金增資股數"]
            sub_price = parsed_nums["現金增資認購價"]
            orig_shares = parsed_nums["原股東認購股數"]
            per_k_sub = parsed_nums["按持股比例仟股認購"]
            if sub_shares > 0 and orig_shares <= 0:
                if isolate_bad_rows and common:
                    unreadable.append({
                        "file": source_file or label, "date": event_day.isoformat(),
                        "stock_id": code, "field": "原股東認購股數", "raw_value": row[at["原股東認購股數"]],
                        "reason": f"{label} {code}:{event_day} 有現金增資股數但原股東認購股數為 0",
                    })
                    bad_stocks.add(code)
                    bad_row_count += 1
                    continue
                raise DataAbort(f"{label} {code}:{event_day} 有現金增資股數但原股東認購股數為 0")
            # 掃描直接解析上櫃 exDailyQ，不依賴 Node。開獎認購率正本在 collect-reveal-scan.mjs。
            sub_ratio = _per_thousand_shares_to_ratio(per_k_sub) * sub_shares / orig_shares if sub_shares > 0 else 0.0
            try:
                cash, stock_ratio, sub_ratio, sub_price = _validate_corporate_action_event(
                    {
                        "cash_dividend": cash,
                        "stock_dividend_ratio": stock_ratio,
                        "subscription_ratio": sub_ratio,
                        "subscription_price": sub_price,
                    },
                    table=label,
                    strict_numeric_type=True,
                    allow_missing_keys=False,
                    field_names={"subscription_price": "現金增資認購價"},
                    raw_values={"subscription_price": row[at["現金增資認購價"]]},
                )
            except DataAbort as val_exc:
                if isolate_bad_rows and common:
                    unreadable.append({
                        "file": source_file or label, "date": event_day.isoformat(),
                        "stock_id": code, "field": getattr(val_exc, "field", "現金增資認購價"),
                        "raw_value": row[at["現金增資認購價"]],
                        "reason": str(val_exc),
                    })
                    bad_stocks.add(code)
                    bad_row_count += 1
                    continue
                raise DataAbort(f"{label} {code}:{event_day} {val_exc}") from val_exc
            if common and cash == 0 and stock_ratio == 0 and sub_ratio == 0:
                if isolate_bad_rows:
                    unreadable.append({
                        "file": source_file or label, "date": event_day.isoformat(),
                        "stock_id": code, "field": "現金股利", "raw_value": row[at["現金股利"]],
                        "reason": f"{label} {code}:{event_day} 官方事件四個數值全為 0，拒絕把空事件當已還原",
                    })
                    bad_stocks.add(code)
                    bad_row_count += 1
                    continue
                raise DataAbort(f"{label} {code}:{event_day} 官方事件四個數值全為 0，拒絕把空事件當已還原")
        except DataAbort as exc:
            if common:
                raise
            skipped.append({"stock_id": code, "reason": "INVALID_TPEX_EXDAILYQ_ROW", "detail": str(exc)})
            continue
        if common:
            label_day = date_label(event_day)
            if any(ev["date"] == label_day for ev in events[code]):
                raise DataAbort(f"{label} 普通股 {code} 在 {event_day} 出現多列事件，視為不可信")
            events[code].append({"date": label_day, "cash_dividend": cash, "stock_dividend_ratio": stock_ratio, "subscription_ratio": sub_ratio, "subscription_price": sub_price, "source": label})
    if len(skipped) + bad_row_count == len(data):
        raise DataAbort(f"{label} 全部 {len(data)} 列都無法解析，不能當成沒有上櫃除權息")
    return dict(events), skipped


def _tpex_iso(v: Any) -> date | None:
    try:
        return date.fromisoformat(v) if isinstance(v, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", v) else None
    except ValueError:
        return None


def read_tpex_ledger(ledger_path: Path, live_path: Path | None = None) -> dict[str, Any] | None:
    try:
        return load_tpex_ledger(ledger_path, live_path)[0]
    except TpexLedgerError as exc:
        raise DataAbort(str(exc)) from exc


def tpex_ledger_events(
    ledger: dict[str, Any], action_start: date, week_end: date, *,
    ignore_keys: set[tuple[str, str]] | None = None,
    record_bad: Callable[..., None] | None = None,
    table: str = "tpex-corporate-actions.json",
) -> tuple[dict[str, list[dict[str, Any]]], list[dict[str, Any]], set[str]]:
    excl_issues: list[dict[str, Any]] = []
    excl_codes: set[str] = set()
    for item in ledger.get("excluded") or []:
        sid = item.get("stock_id") if isinstance(item, dict) else None
        if not isinstance(sid, str) or not is_common_stock(sid):
            continue
        d = _tpex_iso(item.get("date"))
        if d is not None:
            if not (action_start <= d <= week_end) or (ignore_keys and (sid, date_label(d)) in ignore_keys):
                continue
        else:
            d_from, d_to = _tpex_iso(item.get("from")), _tpex_iso(item.get("to"))
            if d_from and d_to and (d_to < action_start or d_from > week_end):
                continue
        excl_issues.append(item)
        excl_codes.add(sid)
        if record_bad is not None:
            record_bad(
                day_iso=d.isoformat() if d else "",
                stock_id=sid, field=str(item.get("field") or "corporate_action"),
                raw_value="<excluded>", reason=str(item.get("reason") or "TPEx ledger excluded"),
            )
    selected: dict[str, list[dict[str, Any]]] = {}
    for sid, ev_list in (ledger.get("events") or {}).items():
        if not is_common_stock(sid) or sid in excl_codes or not isinstance(ev_list, list):
            continue
        picked: list[dict[str, Any]] = []
        for ev in ev_list:
            if not isinstance(ev, dict):
                continue
            d = _tpex_iso(ev.get("date"))
            if d is None or not (action_start <= d <= week_end) or (ignore_keys and (sid, date_label(d)) in ignore_keys):
                continue
            try:
                cash, stock_ratio, sub_ratio, sub_price = _validate_corporate_action_event(
                    ev, table=table, strict_numeric_type=True, allow_missing_keys=False,
                    keys=("cash", "stock_ratio", "sub_ratio", "sub_price"),
                )
            except DataAbort as ev_exc:
                if record_bad is None:
                    raise
                bad_field = getattr(ev_exc, "field", "corporate_action")
                record_bad(
                    day_iso=d.isoformat(), stock_id=sid, field=bad_field,
                    raw_value=ev.get(bad_field, _MISSING) if bad_field in ("cash", "stock_ratio", "sub_ratio", "sub_price") else ev,
                    reason=str(ev_exc),
                )
                continue
            picked.append({
                "date": date_label(d), "cash_dividend": cash, "stock_dividend_ratio": stock_ratio,
                "subscription_ratio": sub_ratio, "subscription_price": sub_price, "source": "TPEx 累積帳本",
            })
        if picked:
            selected[sid] = sorted(picked, key=lambda e: e["date"])
    return selected, excl_issues, excl_codes


_TWSE_DETAIL_SPECS = (
    ("(每股配發現金股利)除息", False),
    ("A. 按普通股股東持股比例每千股無償配股", True),
    ("按股東持股比例每千股認購", True),
    ("每股認購金額", False),
)


def _parse_twse_detail_map(
    detail_map: dict[str, Any],
    *,
    table: str = "TWSE TWT49UDetail",
) -> tuple[tuple[float, float, float, float] | None, list[tuple[str, Any, str]]]:
    """Parse and validate one TWSE TWT49UDetail row map (shared by scanner & parity test)."""
    parsed_detail: list[float] = []
    errors: list[tuple[str, Any, str]] = []
    for fname, is_per_k in _TWSE_DETAIL_SPECS:
        raw_val = detail_map.get(fname, _MISSING)
        try:
            num_val = _parse_official_number(
                raw_val, table=table, field=fname,
                allow_negative=False, allow_unit_suffix=True,
            )
            # 掃描直接解析上市明細，不依賴 Node。JS 認購率正本是 strict-number.mjs 的 parseTwseDetailCorporateAction。
            parsed_detail.append(_per_thousand_shares_to_ratio(num_val) if is_per_k else num_val)
        except DataAbort as exc:
            errors.append((fname, raw_val, str(exc)))
    if errors:
        return None, errors
    cash, stock_ratio, subscription_ratio, subscription_price = parsed_detail
    try:
        validated = _validate_corporate_action_event(
            {
                "cash_dividend": cash,
                "stock_dividend_ratio": stock_ratio,
                "subscription_ratio": subscription_ratio,
                "subscription_price": subscription_price,
            },
            table=table,
            strict_numeric_type=True,
            allow_missing_keys=False,
            field_names={"subscription_price": "每股認購金額"},
            raw_values={"subscription_price": detail_map.get("每股認購金額", _MISSING)},
        )
    except DataAbort as val_exc:
        return None, [(getattr(val_exc, "field", "每股認購金額"), detail_map.get("每股認購金額", _MISSING), str(val_exc))]
    return validated, []


def fetch_corporate_actions(
    fetcher: OfficialFetcher, action_start: date, week_end: date, *, ledger_path: Path | None = None
) -> tuple[dict[str, tuple[float, float]], dict[str, list[dict[str, Any]]], dict[str, Any]]:
    """公司行動取數。

    action_start 必須是**所有下游指標中最長回看窗的起點**，不是觀察窗起點。

    2026-07-26 教訓：這裡原本收 price_start（觀察窗前一日），但 MA20 回看 20 個交易日，
    所以上櫃股在觀察窗之外、回看窗之內的除息全部被濾掉。實測 EP40 有 178 檔上櫃漏還原、
    其中 21 檔「破月線」判定是假的（信驊 5274 月線被高估 517 元），而
    ma20_adjust_verified 因為 all([]) 的 vacuous truth 全部宣稱 true。

    第三個回傳值是來源自身的日期覆蓋範圍：TPEx openapi 只回溯約六週，
    蓋不滿回看窗時下游必須輸出 unknown，不得宣稱 verified。
    """
    twse_url = (
        "https://www.twse.com.tw/rwd/zh/exRight/TWT49U"
        f"?startDate={compact(action_start)}&endDate={compact(week_end)}&response=json"
    )
    tpex_url = "https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost"
    unreadable_cells: list[dict[str, Any]] = []
    unverified_action_stocks: set[str] = set()
    listed_cache = f"twse_exright_{compact(action_start)}_{compact(week_end)}.json"
    listed_body = fetcher.json(
        "TWSE historical ex-right/ex-dividend",
        twse_url,
        listed_cache,
    )
    tpex_rows = fetcher.json(
        "TPEx ex-right/ex-dividend", tpex_url, "tpex_prepost.json", max_age_seconds=21_600
    )
    listed_fields = listed_body.get("fields") or []
    required = (
        "資料日期",
        "股票代號",
        "除權息前收盤價",
        "除權息參考價",
        "權值+息值",
        "權/息",
        "詳細資料",
    )
    try:
        listed_idx = {name: listed_fields.index(name) for name in required}
    except ValueError as exc:
        raise DataAbort(f"TWSE TWT49U 欄位不完整：{listed_fields}") from exc
    listed_events: dict[str, list[dict[str, Any]]] = defaultdict(list)
    listed_source_days: list[date] = []

    def _record_bad_cell(
        bucket: list[dict[str, Any]], bad_stocks: set[str], *,
        file: str, day_iso: str, stock_id: str, field: str, raw_value: Any, reason: str,
    ) -> None:
        bad_stocks.add(stock_id)
        bucket.append({
            "file": file, "date": day_iso, "stock_id": stock_id,
            "field": field, "raw_value": "<missing>" if raw_value is _MISSING else raw_value,
            "reason": reason,
        })

    for row in listed_body.get("data", []):
        if not isinstance(row, list) or len(row) <= listed_idx["股票代號"]:
            continue
        iso = roc_chinese_to_iso(row[listed_idx["資料日期"]])
        if not iso:
            continue
        action_day = date.fromisoformat(iso)
        listed_source_days.append(action_day)
        if not (action_start <= action_day <= week_end):
            continue
        stock_id = str(row[listed_idx["股票代號"]] or "").strip()
        if not is_common_stock(stock_id):
            continue
        if _check_row_width(
            row, listed_fields, table="TWSE TWT49U", source_file=listed_cache,
            day_iso=action_day.isoformat(), stock_id=stock_id, unreadable=unreadable_cells,
        ) is not None:
            unverified_action_stocks.add(stock_id)
            continue
        master_ok = True
        for price_field in ("除權息前收盤價", "除權息參考價"):
            raw_price = row[listed_idx[price_field]]
            try:
                parsed_price = _parse_official_number(
                    raw_price, table="TWSE TWT49U", field=price_field, allow_negative=False
                )
                if not (parsed_price > 0):
                    raise DataAbort(f"TWSE TWT49U {stock_id} {action_day} {price_field} 必須為正數：{raw_price!r}")
            except DataAbort as exc:
                master_ok = False
                _record_bad_cell(
                    unreadable_cells, unverified_action_stocks,
                    file=listed_cache, day_iso=action_day.isoformat(),
                    stock_id=stock_id, field=price_field, raw_value=raw_price, reason=str(exc),
                )
        raw_master_val = row[listed_idx["權值+息值"]]
        master_cash_or_rights = 0.0
        try:
            master_cash_or_rights = _parse_official_number(
                raw_master_val, table="TWSE TWT49U", field="權值+息值", allow_negative=False
            )
        except DataAbort as exc:
            master_ok = False
            _record_bad_cell(
                unreadable_cells, unverified_action_stocks,
                file=listed_cache, day_iso=action_day.isoformat(),
                stock_id=stock_id, field="權值+息值", raw_value=raw_master_val, reason=str(exc),
            )
        raw_kind = row[listed_idx["權/息"]]
        action_kind = raw_kind.strip() if isinstance(raw_kind, str) else ""
        # TWSE TWT49U「權/息」欄只認「權」「息」「權息」（對齊 lib/official-capital-events.mjs:166）。
        if action_kind not in ("權", "息", "權息"):
            master_ok = False
            _record_bad_cell(
                unreadable_cells, unverified_action_stocks,
                file=listed_cache, day_iso=action_day.isoformat(),
                stock_id=stock_id, field="權/息", raw_value=raw_kind,
                reason=f"TWSE TWT49U 權/息 無法辨識：{raw_kind!r}",
            )
        if not master_ok:
            continue
        cash = 0.0
        stock_ratio = 0.0
        subscription_ratio = 0.0
        subscription_price = 0.0
        if "權" in action_kind:
            detail_key = str(row[listed_idx["詳細資料"]] or "")
            detail_parts = re.sub(r"[^\w,.\-]", "", detail_key).split(",")
            if len(detail_parts) != 2:
                raise DataAbort(f"TWSE TWT49U 詳細資料 key 不合法：{detail_key}")
            detail_cache = f"twse_exright_detail_{detail_parts[0]}_{detail_parts[1]}.json"
            detail_url = (
                "https://www.twse.com.tw/rwd/zh/exRight/TWT49UDetail"
                f"?STK_NO={detail_parts[0]}&T1={detail_parts[1]}&response=json"
            )
            detail = fetcher.json(
                f"TWSE ex-right detail {stock_id}",
                detail_url,
                detail_cache,
            )
            detail_fields = detail.get("fields") or []
            detail_row = (detail.get("data") or [None])[0]
            if not detail_row:
                raise DataAbort(f"TWSE TWT49UDetail {stock_id} 無資料")
            if _check_row_width(
                detail_row, detail_fields, table="TWSE TWT49UDetail", source_file=detail_cache,
                day_iso=action_day.isoformat(), stock_id=stock_id, unreadable=unreadable_cells,
            ) is not None:
                unverified_action_stocks.add(stock_id)
                continue
            detail_map = dict(zip(detail_fields, detail_row))
            parsed_action, detail_errors = _parse_twse_detail_map(detail_map, table="TWSE TWT49UDetail")
            if detail_errors:
                for fname, raw_val, reason in detail_errors:
                    _record_bad_cell(
                        unreadable_cells, unverified_action_stocks,
                        file=detail_cache, day_iso=action_day.isoformat(),
                        stock_id=stock_id, field=fname, raw_value=raw_val, reason=reason,
                    )
                continue
            assert parsed_action is not None
            cash, stock_ratio, subscription_ratio, subscription_price = parsed_action
        else:
            cash = master_cash_or_rights
        listed_events[stock_id].append({
            "date": date_label(action_day),
            "cash_dividend": cash,
            "stock_dividend_ratio": stock_ratio,
            "subscription_ratio": subscription_ratio,
            "subscription_price": subscription_price,
            "source": "TWSE TWT49U/TWT49UDetail",
        })

    prepost_unreadable: list[dict[str, Any]] = []
    prepost_bad_stocks: set[str] = set()
    known_prepost_keys: set[tuple[str, str]] = set()

    def _prepost_events() -> dict[str, list[dict[str, Any]]]:
        events: dict[str, list[dict[str, Any]]] = defaultdict(list)
        fields = (
            "CashDividend",
            "StockDividendRatio",
            "SubscriptionRatioToNewSharesIssued",
            "SubscriptionPricePerShare",
        )
        for row in tpex_rows:
            iso = roc_compact_to_iso(row.get("ExRrightsExDividendDate"))
            if not iso:
                continue
            event_day = date.fromisoformat(iso)
            if not (action_start <= event_day <= week_end):
                continue
            stock_id = str(row.get("SecuritiesCompanyCode", "")).strip()
            if not is_common_stock(stock_id):
                continue
            known_prepost_keys.add((stock_id, date_label(event_day)))
            vals: list[float] = []
            row_ok = True
            for fname in fields:
                raw_val = row.get(fname, _MISSING)
                try:
                    vals.append(_parse_official_number(raw_val, table="TPEx tpex_exright_prepost", field=fname, allow_negative=False))
                except DataAbort as exc:
                    row_ok = False
                    _record_bad_cell(
                        prepost_unreadable, prepost_bad_stocks,
                        file="tpex_prepost.json", day_iso=event_day.isoformat(),
                        stock_id=stock_id, field=fname, raw_value=raw_val, reason=str(exc),
                    )
            if not row_ok:
                continue
            cash, stock_ratio, sub_ratio, sub_price = vals
            try:
                cash, stock_ratio, sub_ratio, sub_price = _validate_corporate_action_event(
                    {
                        "cash_dividend": cash,
                        "stock_dividend_ratio": stock_ratio,
                        "subscription_ratio": sub_ratio,
                        "subscription_price": sub_price,
                    },
                    table="TPEx tpex_exright_prepost",
                    strict_numeric_type=True,
                    allow_missing_keys=False,
                    field_names={"subscription_price": "SubscriptionPricePerShare"},
                    raw_values={"subscription_price": row.get("SubscriptionPricePerShare", _MISSING)},
                )
            except DataAbort as val_exc:
                _record_bad_cell(
                    prepost_unreadable, prepost_bad_stocks,
                    file="tpex_prepost.json", day_iso=event_day.isoformat(),
                    stock_id=stock_id, field=getattr(val_exc, "field", "SubscriptionPricePerShare"),
                    raw_value=row.get("SubscriptionPricePerShare", _MISSING),
                    reason=str(val_exc),
                )
                continue
            events[stock_id].append({
                "date": date_label(event_day),
                "cash_dividend": cash,
                "stock_dividend_ratio": stock_ratio,
                "subscription_ratio": sub_ratio,
                "subscription_price": sub_price,
                "source": "TPEx tpex_exright_prepost",
            })
        return events

    source_days = [
        date.fromisoformat(iso)
        for row in tpex_rows
        if (iso := roc_compact_to_iso(row.get("ExRrightsExDividendDate")))
    ]
    live_from = min(source_days).isoformat() if source_days else None
    live_to = max(source_days).isoformat() if source_days else None
    ledger_file = ledger_path or (Path(__file__).resolve().parent.parent / "data" / "tpex-corporate-actions.json")
    live_file = ledger_file.with_name("tpex-corporate-actions.live.json") if ledger_file.name == "tpex-corporate-actions.json" else None
    ledger = read_tpex_ledger(ledger_file, live_file)
    ledger_name = live_file.name if (live_file and live_file.exists()) else ledger_file.name
    ledger_from = ledger.get("covered_from") if ledger else None
    ledger_to = ledger.get("covered_to") if ledger else None

    tpex_exdailyq_skipped: list[dict[str, str]] = []
    tpex_exdailyq_error: str | None = None
    known_prepost = _prepost_events()
    prepost_dup = next(
        (f"{c}（{evs[i]['date']}）" for c, evs in known_prepost.items() for i in range(len(evs)) if any(o["date"] == evs[i]["date"] for o in evs[:i])),
        None,
    )
    # 單一來源：prepost 無同日多列且涵蓋起點就直接用；不夠早改問 exDailyQ；任一不可信或失敗才退回 prepost+帳本且涵蓋寫 false。
    if prepost_dup is None and live_from is not None and live_from <= action_start.isoformat():
        tpex_events = dict(known_prepost)
        unreadable_cells.extend(prepost_unreadable)
        unverified_action_stocks.update(prepost_bad_stocks)
        tpex_source, tpex_covers_window, effective_from = "TPEx tpex_exright_prepost", True, live_from
    else:
        exdailyq_cache = f"tpex_exdailyq_{compact(action_start)}_{compact(week_end)}.json"
        last_ex_unreadable: list[dict[str, Any]] = []
        last_ex_bad_stocks: set[str] = set()

        def _validate_exdailyq(body: Any) -> tuple[dict[str, list[dict[str, Any]]], list[dict[str, str]]]:
            last_ex_unreadable.clear()
            last_ex_bad_stocks.clear()
            parsed, skipped = parse_tpex_exdailyq_actions(
                body, action_start, week_end,
                unreadable=last_ex_unreadable, bad_stocks=last_ex_bad_stocks,
                source_file=exdailyq_cache,
            )
            keys = {(code, ev["date"]) for code, evs in parsed.items() for ev in evs}
            missing = [
                f"{code}（{ev_day}）" for code, ev_day in sorted(known_prepost_keys)
                if (code, ev_day) not in keys and code not in last_ex_bad_stocks
            ]
            if missing:
                raise DataAbort(f"TPEx exDailyQ 缺少滾動快照已知事件 {missing[0]}，可能尚未公布")
            return parsed, skipped

        try:
            if prepost_dup is not None:
                raise DataAbort(f"TPEx tpex_exright_prepost 普通股 {prepost_dup} 同日出現多列事件，視為不可信")
            exdailyq_body = fetcher.json("TPEx exDailyQ", _tpex_exdailyq_url(action_start, week_end), exdailyq_cache, validator=_validate_exdailyq, refetch_invalid_cache=True)
            tpex_events, tpex_exdailyq_skipped = _validate_exdailyq(exdailyq_body)
            unreadable_cells.extend(last_ex_unreadable)
            for cell in prepost_unreadable:
                if cell.get("stock_id") in last_ex_bad_stocks:
                    unreadable_cells.append(cell)
                else:
                    unreadable_cells.append({**cell, "superseded_by": "TPEx exDailyQ"})
            unverified_action_stocks.update(last_ex_bad_stocks)
            tpex_source, tpex_covers_window, effective_from = "TPEx exDailyQ", True, action_start.isoformat()
        except Exception as exc:
            fetcher.sources.pop(exdailyq_cache, None)
            tpex_exdailyq_error = str(exc)
            print(f"[warn] TPEx exDailyQ fallback failed; marking coverage unverified: {exc}", file=sys.stderr)
            unreadable_cells.extend(last_ex_unreadable)
            unverified_action_stocks.update(last_ex_bad_stocks)
            unreadable_cells.extend(prepost_unreadable)
            unverified_action_stocks.update(prepost_bad_stocks)
            merged: dict[str, list[dict[str, Any]]] = defaultdict(list)
            for stock_id, evs in known_prepost.items():
                seen_dates: set[str] = set()
                for ev in evs:
                    if ev["date"] in seen_dates:
                        tpex_exdailyq_skipped.append({
                            "stock_id": stock_id,
                            "reason": "DUPLICATE_TPEX_PREPOST_SAME_DAY",
                            "detail": f"同日多列：{ev['date']}",
                        })
                        continue
                    seen_dates.add(ev["date"])
                    merged[stock_id].append(ev)
            if ledger is not None:
                prepost_keys = {(sid, ev["date"]) for sid, evs in merged.items() for ev in evs if ev.get("date")}
                fb_events, _, _ = tpex_ledger_events(
                    ledger, action_start, week_end, ignore_keys=prepost_keys, table=ledger_name,
                    record_bad=lambda **kw: _record_bad_cell(unreadable_cells, unverified_action_stocks, file=ledger_name, **kw),
                )
                for stock_id, evs in fb_events.items():
                    merged[stock_id].extend(evs)
            tpex_events = dict(merged)
            tpex_source, tpex_covers_window, effective_from = "TPEx tpex_exright_prepost+ledger_unverified", False, live_from

    coverage = {
        "requested_from": action_start.isoformat(),
        "requested_to": week_end.isoformat(),
        "twse_live_from": min(listed_source_days).isoformat() if listed_source_days else None,
        "twse_live_to": max(listed_source_days).isoformat() if listed_source_days else None,
        "tpex_live_from": live_from,
        "tpex_live_to": live_to,
        "tpex_ledger_from": ledger_from,
        "tpex_ledger_to": ledger_to,
        "effective_from": effective_from,
        "tpex_covers_window": tpex_covers_window,
        "tpex_source": tpex_source,
        "tpex_exdailyq_skipped": tpex_exdailyq_skipped,
        "tpex_exdailyq_error": tpex_exdailyq_error,
        "unreadable_cells": unreadable_cells,
        "unverified_stocks": sorted(unverified_action_stocks),
    }
    return dict(listed_events), tpex_events, coverage


def load_history(
    path: Path, *, rule_version: str = RULE_VERSION
) -> dict[str, Any]:
    if not path.exists():
        return {
            "schema_version": 1,
            "rule_version": rule_version,
            "rule_versions": [rule_version],
            "called_in": {},
            "weeks": [],
        }
    with path.open(encoding="utf-8") as handle:
        history = json.load(handle)
    if not isinstance(history.get("called_in", {}), dict) or not isinstance(history.get("weeks", []), list):
        raise DataAbort(f"history schema 不合法：{path}")
    observed_versions = {
        str(week["rule_version"])
        for week in history["weeks"]
        if isinstance(week.get("rule_version"), str)
        and week["rule_version"]
    }
    if not observed_versions and isinstance(history.get("rule_version"), str):
        observed_versions.add(history["rule_version"])
    history["rule_versions"] = sorted(observed_versions)
    return history


def latest_history_week(history: dict[str, Any], week_end: date) -> dict[str, Any] | None:
    prior = [
        week for week in history.get("weeks", [])
        if str(week.get("week_end", "")) < week_end.isoformat()
    ]
    return max(prior, key=lambda week: str(week.get("week_end", "")), default=None)


def called_entries(history: dict[str, Any], stock_id: str) -> list[dict[str, Any]]:
    raw = history.get("called_in", {}).get(stock_id, [])
    if isinstance(raw, dict):
        raw = [raw]
    return [entry for entry in raw if isinstance(entry, dict)]


def owner_publication_confirmation(
    podcast_dir: Path,
    episode_label: str,
    ledger_path: Path,
    ledger_sha256: str,
    ledger: dict[str, Any],
    selection_week_end: date | None,
) -> dict[str, Any] | None:
    """Prospective public-card evidence; never backfill published_at itself.

    A frozen calls file without published_at is not enough. The owner must
    separately confirm the *card* was posted, and that confirmation must be
    tied to this frozen population (exact ledger SHA or a reviewed public URL
    plus current HTML/image hashes). A confirmation made on the selection day
    is excluded: this loader has a date, not an intra-day decision timestamp.

    Returns the typed evidence (kind, recorded_at, proof refs) so the Q2 baseline
    can carry where publication was proven, instead of only input hashes.
    """
    proofs: list[tuple[datetime, str, Path, dict[str, Any]]] = []
    for file in sorted(podcast_dir.glob("ep*/publication-confirmations/*.json")):
        if file.is_symlink() or not file.resolve().is_relative_to(podcast_dir.resolve()):
            raise DataAbort(f"本人公開確認檔不得是 symlink 或指到 podcast 目錄外：{file}")
        try:
            proof = json.loads(file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise DataAbort(f"公開確認檔無法解析：{file}：{exc}") from exc
        if str(proof.get("episode") or "").upper() != episode_label:
            continue
        if proof.get("source_type") != "direct_owner_reply":
            continue
        try:
            recorded = datetime.fromisoformat(str(proof["recorded_at"]).replace("Z", "+00:00"))
            if recorded.tzinfo is None:
                raise ValueError("timezone missing")
        except (KeyError, ValueError) as exc:
            raise DataAbort(f"本人發布確認缺合法 recorded_at：{file}") from exc
        if selection_week_end is not None and recorded.astimezone(timezone(timedelta(hours=8))).date() >= selection_week_end:
            continue
        proofs.append((recorded, str(file.relative_to(podcast_dir.parent)), file, proof))
    if not proofs:
        return None
    recorded, relative, file, proof = max(proofs, key=lambda row: row[0])
    if proof.get("published") is not True:
        return None
    anchor = proof.get("local_population_ref") or {}
    ledger_relative = str(ledger_path.relative_to(podcast_dir))
    if anchor:
        if anchor.get("path") != ledger_relative or anchor.get("sha256") != ledger_sha256:
            raise DataAbort(f"本人公開確認所指母體與當版 published-calls 不符：{file}")
        return {
            "kind": "owner_confirmed_exact_ledger",
            "recorded_at": recorded.isoformat(),
            "hashes": {relative: sha256_file(file)},
            "refs": [publication_proof_ref("owner_confirmation", file, podcast_dir.parent)],
        }

    # Some older owner replies name the public IG post and record a reviewed
    # four-image comparison, but did not store a per-image SHA in that reply.
    # Recheck every image against the already-frozen ledger; this is a lower
    # evidence tier than an exact ledger reference, never a claim that the
    # current IG sidecar was downloaded again in this run.
    url = str(proof.get("published_url") or "")
    review = proof.get("verification") or {}
    if not (proof.get("published_version_verified") is True
        and url.startswith(("https://www.instagram.com/p/", "https://www.instagram.com/jiucaivoice/p/"))
        and isinstance(review.get("verified_at"), str)
        and isinstance(review.get("method"), str)
        and str(review.get("local_source") or "").startswith(f"{episode_label.lower()}/")):
        return None
    html_relative = str(ledger.get("card_source") or "")
    html = podcast_dir / html_relative.removeprefix("podcast/")
    if (not html_relative.startswith(f"{episode_label.lower()}/")
        or not html.resolve().is_relative_to((podcast_dir / episode_label.lower()).resolve())
        or not html.is_file() or html.is_symlink()):
        raise DataAbort(f"本人公開確認的卡 HTML 缺件：{ledger_path}")
    if sha256_file(html) != ledger.get("card_html_sha256"):
        raise DataAbort(f"本人公開確認的卡 HTML 與凍結母體不符：{html}")
    hashes = {relative: sha256_file(file), str(html.relative_to(podcast_dir.parent)): sha256_file(html)}
    refs = [
        publication_proof_ref("owner_confirmation", file, podcast_dir.parent),
        publication_proof_ref("card_html", html, podcast_dir.parent),
    ]
    for asset in ledger.get("assets") or []:
        target = html.parent / str(asset.get("file") or "")
        if (not target.resolve().is_relative_to(html.parent.resolve())
            or not target.is_file() or target.is_symlink()
            or sha256_file(target) != asset.get("sha256")):
            raise DataAbort(f"本人公開確認的卡圖與凍結母體不符：{target}")
        hashes[str(target.relative_to(podcast_dir.parent))] = sha256_file(target)
        refs.append(publication_proof_ref("card_asset", target, podcast_dir.parent))
    if len(ledger.get("assets") or []) < 4:
        raise DataAbort(f"本人公開確認缺四張凍結圖：{ledger_path}")
    return {
        "kind": "owner_confirmed_reviewed_post",
        "recorded_at": recorded.isoformat(),
        "hashes": hashes,
        "refs": canonical_proof_refs(refs),
    }


class PublishedCalls(list):
    """Quadrant call rows plus the identity of every published population.

    A published ledger with zero valid quadrant rows still defines which episode
    is the latest public one. Rows alone lose it, and the Q2 baseline then falls
    back to an older episode's seats (Codex R10 H5).
    """

    def __init__(
        self,
        rows: Iterable[dict[str, Any]] = (),
        populations: list[dict[str, Any]] | None = None,
        owner_ruled_exclusions: list[dict[str, Any]] | None = None,
    ):
        super().__init__(rows)
        self.populations = list(populations or [])
        # R075 owner-ruled cards that passed the canonical verifier and were
        # deliberately kept out of legacy cooldown / Q2 inputs (#211).
        self.owner_ruled_exclusions = list(owner_ruled_exclusions or [])


OWNER_RULED_CARD_SOURCE = "owner-ruled-card"
OWNER_RULED_CARD_RULING = "R075"
OWNER_RULED_CARD_WAIVED_SCAN_GATE = "scan_week_window_validator"


def verify_owner_ruled_card_publication(
    podcast_dir: Path,
    path: Path,
    episode_label: str,
    ledger_sha256: str,
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Re-verify an R075 owner-ruled-card ledger that has no legacy scan (#211).

    R075 cards are frozen by `freeze-published-calls --source owner-ruled-card`
    without a legacy `biaotai-scan.json`; the ledger itself waives
    `scan_week_window_validator` and says `excluded_from_formal_model_alpha`.
    A flag in the JSON proves nothing, so the canonical node verifier
    (`verifyOwnerRuledCard`, the same code as `verify-published-calls --source
    owner-ruled-card`) re-checks source identity, R075, every bound original's
    SHA, the registry/market-closure derived selection window, publication
    metadata and history pins against this podcast root. Any failure aborts;
    there is no fallback to treating the flag as an exemption.
    """
    # The verifier is keyed by episode_label, which comes from the ledger's own
    # `episode` field. Bind it to the file actually loaded first, or ep64's ledger
    # could claim EP66, borrow the real ep66 PASS and inject its own unverified
    # selection week/source refs (#211 R1).
    canonical = podcast_dir / episode_label.lower() / "published-calls.json"
    if (
        path.parent.name != episode_label.lower()
        or path.is_symlink()
        or path.resolve() != canonical.resolve()
    ):
        raise DataAbort(
            f"R075 owner-ruled-card 帳本位置與集數不符或經 symlink，不得借他集原件驗證：{path}（宣稱 {episode_label}）"
        )
    # R075 cards enter the loader only as published cards; an unpublished frozen
    # card that slipped in through an owner confirmation is refused rather than
    # pieced together from the confirmation's hashes (#211 R1).
    published_versions = payload.get("published_versions")
    if not (
        str(payload.get("published_at") or "").strip()
        and isinstance(published_versions, list)
        and published_versions
    ):
        raise DataAbort(
            f"R075 owner-ruled-card 尚未正式發布（published_at／published_versions 為空），不得略過 source scan：{path}"
        )
    waived = payload.get("waived_gates")
    if not (
        payload.get("source") == OWNER_RULED_CARD_SOURCE
        and payload.get("owner_ruling_id") == OWNER_RULED_CARD_RULING
        and payload.get("excluded_from_formal_model_alpha") is True
        and isinstance(waived, list)
        and {"gate": OWNER_RULED_CARD_WAIVED_SCAN_GATE, "waived_by": OWNER_RULED_CARD_RULING} in waived
    ):
        raise DataAbort(
            f"owner-ruled-card ledger 缺 R075／scan 豁免／formal alpha 排除標記，不能略過 source scan：{path}"
        )
    verifier = Path(__file__).resolve().parent / "lib" / "owner-ruled-card.mjs"
    script = (
        f"import {{ verifyOwnerRuledCard }} from {json.dumps(verifier.as_uri())};"
        "try { verifyOwnerRuledCard(process.argv[1], [process.argv[2], '--source', 'owner-ruled-card']) }"
        " catch (error) { console.error(`BLOCK: ${error?.message ?? error}`); process.exit(2) }"
    )
    node = os.environ.get("PODCAST_NODE_BIN", "node")
    try:
        checked = subprocess.run(
            [node, "--input-type=module", "-e", script, str(podcast_dir.resolve()), episode_label.lower()],
            capture_output=True, text=True, timeout=300,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise DataAbort(f"R075 owner-ruled-card verifier 無法執行：{path}：{exc}") from exc
    expected_pass = f"PASS: {episode_label} {OWNER_RULED_CARD_SOURCE} "
    if checked.returncode != 0 or not any(
        line.startswith(expected_pass) for line in checked.stdout.splitlines()
    ):
        detail = (checked.stderr.strip() or checked.stdout.strip()).splitlines()[-1:] or ["(no output)"]
        raise DataAbort(
            f"R075 owner-ruled-card 原件驗證未通過，不得以豁免旗標略過 source scan：{path}：{detail[0]}"
        )
    if sha256_file(path) != ledger_sha256:
        raise DataAbort(f"R075 owner-ruled-card ledger 在驗證期間變動：{path}")
    try:
        selection_end = date.fromisoformat(str(payload.get("selection_week_end") or ""))
    except ValueError as exc:
        raise DataAbort(f"R075 owner-ruled-card selection_week_end 不合法：{path}") from exc
    source_ref_hashes: dict[str, str] = {}
    for ref in payload.get("source_refs") or []:
        target = podcast_dir / str(ref.get("path") or "")
        source_ref_hashes[str(target.relative_to(podcast_dir.parent))] = str(ref.get("sha256") or "")
    return {
        "episode": episode_label,
        "source": OWNER_RULED_CARD_SOURCE,
        "owner_ruling_id": OWNER_RULED_CARD_RULING,
        "selection_week_end": selection_end.isoformat(),
        "ledger_path": str(path.relative_to(podcast_dir.parent)),
        "ledger_sha256": ledger_sha256,
        "source_ref_hashes": source_ref_hashes,
        "verifier": "owner-ruled-card.mjs verifyOwnerRuledCard",
        "legacy_inputs": "excluded: no legacy scan, excluded_from_formal_model_alpha",
    }


def load_published_call_ledger(
    podcast_dir: Path,
    *,
    selection_week_end: date | None = None,
) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """Load frozen calls with their source scan's verified selection window.

    `issued_at` is publication workflow metadata, not the scanner's week end. The
    selection week is therefore read from the hash-recorded source
    `biaotai-scan.json`. Null `published_at` ledgers are ignored except the explicit
    EP38 legacy migration and a later owner-confirmed public card tied to the
    frozen ledger. Q2 separately requires `formally_published=True`.

    R075 owner-ruled-card ledgers (#211) have no legacy scan by design. Only one
    that passes the canonical owner-ruled verifier is accepted without a scan; it
    is then kept out of legacy cooldown and Q2 continuation (it is not a model
    issuance and is excluded from formal model alpha), its ledger and bound
    originals are hashed, and it is listed in `owner_ruled_exclusions`. Every
    other published ledger still needs its source scan.
    """
    # Verdicts annotate cooldown receipts but never affect eligibility/ranking, so
    # they are intentionally not part of preregistration input hashes.
    verdicts: dict[str, str | None] = {}
    for verdict_path in sorted(podcast_dir.glob("ep*/verdicts.computed.json")):
        try:
            verdict_payload = json.loads(
                verdict_path.read_text(encoding="utf-8")
            )
        except (OSError, json.JSONDecodeError) as exc:
            raise DataAbort(
                f"正式 verdict ledger 無法解析：{verdict_path}：{exc}"
            ) from exc
        for verdict_row in verdict_payload.get("results", []):
            verdict_call_id = str(verdict_row.get("call_id") or "").strip()
            if verdict_call_id:
                verdicts[verdict_call_id] = verdict_row.get("verdict")

    input_hashes: dict[str, str] = {}
    calls: list[dict[str, Any]] = []
    populations: list[dict[str, Any]] = []
    owner_ruled_exclusions: list[dict[str, Any]] = []
    for path in sorted(podcast_dir.glob("ep*/published-calls.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise DataAbort(f"正式 published call ledger 無法解析：{path}：{exc}") from exc
        ledger_path = str(path.relative_to(podcast_dir.parent))
        ledger_sha256 = sha256_file(path)
        raw_episode = str(payload.get("episode") or "").strip().upper()
        episode_label = (
            raw_episode
            if raw_episode.startswith("EP")
            else f"EP{raw_episode}"
        )
        if not re.fullmatch(r"EP[1-9]\d*", episode_label):
            raise DataAbort(f"published calls episode 不合法：{path}")
        published_at = str(payload.get("published_at") or "").strip()
        formally_published = bool(published_at)
        owner_proof = None
        if not formally_published:
            owner_proof = owner_publication_confirmation(
                podcast_dir, episode_label, path, ledger_sha256, payload,
                selection_week_end,
            )
            formally_published = owner_proof is not None
        legacy_q34_publication = (
            not formally_published
            and episode_label in Q34_LEGACY_NULL_PUBLISHED_AT_EPISODES
        )
        if not formally_published and not legacy_q34_publication:
            # A prepared local ledger is not a publication. In particular, an
            # unpublished current episode must never feed its own selection.
            continue

        if payload.get("source") == OWNER_RULED_CARD_SOURCE:
            owner_ruled = verify_owner_ruled_card_publication(
                podcast_dir, path, episode_label, ledger_sha256, payload,
            )
            if (
                selection_week_end is not None
                and date.fromisoformat(owner_ruled["selection_week_end"]) >= selection_week_end
            ):
                continue
            input_hashes[ledger_path] = ledger_sha256
            input_hashes.update(owner_ruled["source_ref_hashes"])
            owner_ruled_exclusions.append(owner_ruled)
            print(
                f"[R075] {episode_label} owner-ruled-card 原件已驗；不列入舊 scanner "
                "cooldown／Q2 延續（非模型發行，excluded_from_formal_model_alpha）",
                file=sys.stderr,
            )
            continue

        source_scan = path.with_name("biaotai-scan.json")
        try:
            scan_payload = json.loads(source_scan.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise DataAbort(
                f"published calls 缺可驗 selection window 的 source scan："
                f"{source_scan}：{exc}"
            ) from exc
        source_scan_path = str(source_scan.relative_to(podcast_dir.parent))
        source_scan_sha256 = sha256_file(source_scan)
        scan_episode = str(scan_payload.get("metadata", {}).get("episode") or "")
        scan_episode_label = (
            scan_episode.upper()
            if scan_episode.upper().startswith("EP")
            else f"EP{scan_episode}"
        )
        if episode_label != scan_episode_label:
            raise DataAbort(
                f"published calls 與 source scan episode 不一致："
                f"{episode_label} vs {scan_episode_label}"
            )
        raw_selection_label = str(
            scan_payload.get("metadata", {}).get("week_end") or ""
        )
        try:
            selection_end = date.fromisoformat(raw_selection_label[:10])
        except ValueError as exc:
            raise DataAbort(
                f"source scan 缺合法 metadata.week_end：{source_scan}"
            ) from exc
        if raw_selection_label != date_label(selection_end):
            raise DataAbort(
                f"source scan metadata.week_end 必須是 {date_label(selection_end)}："
                f"{source_scan}"
            )
        if scan_payload.get("validation", {}).get("official_date_gate") != "PASS":
            raise DataAbort(
                f"source scan official_date_gate 非 PASS：{source_scan}"
            )
        explicit_selection_end = payload.get("selection_week_end")
        if (
            explicit_selection_end is not None
            and str(explicit_selection_end)[:10] != selection_end.isoformat()
        ):
            raise DataAbort(
                f"published calls selection_week_end 與 source scan 不一致：{path}"
            )
        if selection_week_end is not None and selection_end >= selection_week_end:
            # Current/future ledgers cannot affect either cooldown or continuation.
            # Their hashes must not make a historical preregistration look changed.
            continue
        input_hashes[ledger_path] = ledger_sha256
        input_hashes[source_scan_path] = source_scan_sha256
        if owner_proof:
            input_hashes.update(owner_proof["hashes"])
        populations.append({
            "episode": payload.get("episode"),
            "selection_week_end": selection_end.isoformat(),
            "formally_published": formally_published,
            "ledger_path": ledger_path,
            "ledger_sha256": ledger_sha256,
            "source_scan_path": source_scan_path,
            "source_scan_sha256": source_scan_sha256,
            "published_at": published_at,
            "publication_evidence": (
                "published_at"
                if published_at
                else owner_proof["kind"] if owner_proof else "legacy_migration_ep38"
            ),
            "owner_confirmation_recorded_at": owner_proof["recorded_at"] if owner_proof else None,
            "publication_proof_refs": owner_proof["refs"] if owner_proof else [],
        })

        for row in payload.get("calls", []):
            quadrant = row.get("quadrant")
            stock_id = str(row.get("code") or row.get("stock_id") or "").strip()
            call_id = str(row.get("call_id") or "").strip()
            if row.get("card_role") != "quadrants" or quadrant not in (1, 2, 3, 4):
                continue
            if not stock_id or not call_id:
                raise DataAbort(f"正式 published call 缺 code/call_id：{path}")
            calls.append({
                "stock_id": stock_id,
                "quadrant": int(quadrant),
                "selection_week_end": selection_end.isoformat(),
                "selection_week_end_label": date_label(selection_end),
                "call_id": call_id,
                "episode": payload.get("episode"),
                "published_at": published_at,
                "formally_published": formally_published,
                "publication_evidence": (
                    "published_at"
                    if published_at
                    else owner_proof["kind"] if owner_proof else "legacy_migration_ep38"
                ),
                "owner_confirmation_recorded_at": (
                    owner_proof["recorded_at"] if owner_proof else None
                ),
                "publication_proof_refs": owner_proof["refs"] if owner_proof else [],
                "verdict": verdicts.get(call_id),
                "ledger_path": ledger_path,
                "ledger_sha256": ledger_sha256,
                "source_scan_path": source_scan_path,
                "source_scan_sha256": source_scan_sha256,
            })
    return PublishedCalls(calls, populations, owner_ruled_exclusions), input_hashes


def latest_prior_published_q2_baseline(
    published_calls: list[dict[str, Any]],
    *,
    selection_week_end: date,
) -> dict[str, Any]:
    """Resolve Q2 continuation identity from the latest prior published episode.

    Current and future selection weeks are intentionally ignored. Only formally
    published calls qualify: a real publication timestamp, or an owner
    confirmation the loader already verified against the frozen ledger. The EP38
    Q3/Q4 legacy migration and an unpublished current episode can never define Q2
    continuation identity. The returned baseline (q2-publication-provenance/v2)
    says which kind of evidence it rests on; source_published_at is set only by a
    real timestamp and is null for owner-confirmed sources.
    """
    # 從已公開母體的身分挑最新一集，再取該集的 Q2 列；最新一集即使沒有任何象限列，也是它（Q2=[]），
    # 不能因為「沒有列」就退回更舊、有 Q2 的那一集（Codex R10 H5）。
    populations = getattr(published_calls, "populations", None)
    if populations is None:
        raise DataAbort("Q2 baseline 需要 load_published_call_ledger 輸出的已公開母體身分（populations）")
    prior: list[tuple[date, dict[str, Any]]] = []
    for population in populations:
        if population.get("formally_published") is not True:
            continue
        try:
            population_week_end = date.fromisoformat(str(population["selection_week_end"])[:10])
        except (KeyError, ValueError) as exc:
            raise DataAbort(f"published population selection_week_end 不合法：{population}") from exc
        if population_week_end >= selection_week_end:
            continue
        prior.append((population_week_end, population))
    if not prior:
        return {
            "publication_provenance_contract": Q2_PUBLICATION_PROVENANCE_CONTRACT,
            "source_episode": None,
            "source_selection_week_end": None,
            "source_selection_week_end_label": None,
            "source_published_calls_path": None,
            "source_published_calls_sha256": None,
            "source_scan_path": None,
            "source_scan_sha256": None,
            "source_publication_evidence": None,
            "source_published_at": None,
            "source_owner_confirmation_recorded_at": None,
            "source_publication_proof_refs": [],
            "public_q2_stock_ids": [],
        }

    latest_week_end = max(day for day, _ in prior)
    latest_calls = [population for day, population in prior if day == latest_week_end]
    provenance_keys = {
        (
            str(call.get("episode") or ""),
            str(call.get("ledger_path") or ""),
            str(call.get("ledger_sha256") or ""),
            str(call.get("source_scan_path") or ""),
            str(call.get("source_scan_sha256") or ""),
            str(call.get("published_at") or ""),
            str(call.get("publication_evidence") or ""),
            str(call.get("owner_confirmation_recorded_at") or ""),
            json.dumps(
                canonical_proof_refs(call.get("publication_proof_refs") or []),
                ensure_ascii=False,
                sort_keys=True,
            ),
        )
        for call in latest_calls
    }
    if len(provenance_keys) != 1:
        raise DataAbort(
            "同一個前期 selection week 有多個已公開 episode，無法判定 Q2 baseline："
            f"{sorted(provenance_keys)}"
        )
    (
        episode,
        ledger_path,
        ledger_sha256,
        source_scan_path,
        source_scan_sha256,
        published_at,
        evidence,
        recorded_at,
        refs_json,
    ) = next(iter(provenance_keys))
    if not re.fullmatch(r"[0-9a-f]{64}", ledger_sha256):
        raise DataAbort("Q2 baseline 的 published ledger 缺有效 sha256")
    if not re.fullmatch(r"[0-9a-f]{64}", source_scan_sha256):
        raise DataAbort("Q2 baseline 的 source scan 缺有效 sha256")
    refs = json.loads(refs_json)
    if evidence == "published_at":
        if not published_at or recorded_at or refs:
            raise DataAbort("Q2 baseline 以 published_at 為證據時不得同時帶本人確認")
    elif evidence in Q2_OWNER_EVIDENCE_KINDS:
        if published_at or not recorded_at or not refs:
            raise DataAbort("Q2 baseline 以本人確認為證據時必須有 recorded_at 與 proof refs，且不得有 published_at")
    else:
        raise DataAbort(f"Q2 baseline 出處種類不合法：{evidence or '(空)'}")
    return {
        "publication_provenance_contract": Q2_PUBLICATION_PROVENANCE_CONTRACT,
        "source_episode": episode,
        "source_selection_week_end": latest_week_end.isoformat(),
        "source_selection_week_end_label": date_label(latest_week_end),
        "source_published_calls_path": ledger_path,
        "source_published_calls_sha256": ledger_sha256,
        "source_scan_path": source_scan_path,
        "source_scan_sha256": source_scan_sha256,
        "source_publication_evidence": evidence,
        "source_published_at": published_at if evidence == "published_at" else None,
        "source_owner_confirmation_recorded_at": recorded_at or None,
        "source_publication_proof_refs": refs,
        "public_q2_stock_ids": sorted({
            str(call["stock_id"])
            for call in published_calls
            if call.get("ledger_path") == ledger_path
            and call.get("formally_published") is True
            and call.get("quadrant") == 2
        }),
    }


def legacy_q2_entry_baseline(baseline: dict[str, Any]) -> dict[str, Any]:
    """Re-emit a v2 baseline in the pre-v2 shape to replay an old-schema week.

    Only a timestamp source (or no source) has an honest old-shape encoding. An
    owner-confirmed source cannot be written as published_at, so replaying such a
    week aborts and has to go through an explicit migration review.
    """
    if baseline.get("source_publication_evidence") not in (None, "published_at"):
        raise DataAbort(
            "舊 schema 週無法表示本人確認出處；不得把確認時間冒充 published_at，"
            "需另走明文 migration review"
        )
    return {field: baseline[field] for field in Q2_LEGACY_BASELINE_FIELDS}


def q2_entry_baseline_for_ledger_week(
    policy_ledger_path: Path, week_end: date, baseline: dict[str, Any]
) -> dict[str, Any]:
    """Keep each week in the shape of its first ledger row.

    A week already preregistered before v2 replays in the old shape, so an exact
    rerun stays idempotent instead of reading as a changed baseline. New weeks get
    the v2 baseline as resolved.
    """
    week_rows = [
        row for row in load_policy_week_records(policy_ledger_path)
        if row.get("selection_week_end") == week_end.isoformat()
    ]
    if week_rows and "publication_provenance_contract" not in (
        week_rows[0].get("q2_entry_baseline") or {}
    ):
        return legacy_q2_entry_baseline(baseline)
    return baseline


def q2_entry_policy_review_eligible(episode: int) -> bool:
    """EP46 is the owner's adoption override, not a prospective review sample."""
    return (
        episode > Q2_ENTRY_POLICY_OWNER_OVERRIDE_EPISODE
        and episode % 2 == 0
    )


def owner_override_exclusion_snapshot(
    *, episode: int, selection_policy: dict[str, Any]
) -> dict[str, Any]:
    adoption = selection_policy.get("adoption", {})
    owner_episode = int(adoption.get("owner_override_episode"))
    counts = adoption.get("owner_override_counts_toward_validation") is True
    return {
        "episode": f"EP{episode}",
        "owner_override_episode": f"EP{owner_episode}",
        "owner_override_counts_toward_validation": counts,
        "excluded": episode == owner_episode and not counts,
    }


def selection_experiment_required(
    *, episode: int, episode_contract: dict[str, Any], selection_policy: dict[str, Any]
) -> bool:
    # The existing experiment contract is specifically A2-live vs A1-shadow.
    # A3 is explicit/prospective and must never be serialized under those roster names.
    if selection_policy.get("policy_version") != A2_SELECTION_POLICY_VERSION:
        return False
    owner_episode = int(selection_policy.get("adoption", {}).get("owner_override_episode"))
    return episode > owner_episode and episode_contract.get("slot_type") == "fri"


def selection_experiment_issuance_contract(
    *,
    episode: int,
    selection_slot_date: date,
    market_as_of_date: date,
    episode_contract_snapshot_sha256: str,
    market_calendar_snapshot_sha256: str,
    owner_override_exclusion: dict[str, Any],
) -> dict[str, Any]:
    """Freeze the outcome ruler at issuance; settlement must not borrow current rules."""
    if selection_slot_date.weekday() != 4:
        raise DataAbort(
            "A1/A2 prospective selection_slot_date 必須是 calendar Friday"
        )
    if market_as_of_date > selection_slot_date:
        raise DataAbort("market_as_of_date 不得晚於 selection_slot_date")
    return {
        "selection_slot_date": selection_slot_date.isoformat(),
        "market_as_of_date": market_as_of_date.isoformat(),
        "episode_contract_snapshot_sha256": episode_contract_snapshot_sha256,
        "market_calendar_snapshot_sha256": market_calendar_snapshot_sha256,
        "owner_override_exclusion": owner_override_exclusion,
        "q1_profile_id": SELECTION_EXPERIMENT_Q1_PROFILE_ID,
        "q1_profile_snapshot": SELECTION_EXPERIMENT_Q1_PROFILE_SNAPSHOT,
        "benchmark": SELECTION_EXPERIMENT_BENCHMARK,
        "evaluation_window": {
            "start": (selection_slot_date + timedelta(days=3)).isoformat(),
            "end": (selection_slot_date + timedelta(days=7)).isoformat(),
            "source": (
                "selection_slot_date_plus_3_to_plus_7_calendar_days"
            ),
        },
        "reveal_episode": f"EP{episode + 2}",
    }


def selection_experiment_snapshot_sha256(
    *,
    selection_slot_date: date,
    market_as_of_date: date,
    selection_policy_sha256: str,
    episode_contract_snapshot_sha256: str,
    market_calendar_snapshot_sha256: str,
    owner_override_exclusion: dict[str, Any],
    live_ranked_stock_ids: list[str],
    shadow_ranked_stock_ids: list[str],
    issuance_contract: dict[str, Any],
) -> str:
    return canonical_payload_sha256({
        "contract_version": SELECTION_EXPERIMENT_CONTRACT_VERSION,
        "experiment_id": SELECTION_EXPERIMENT_ID,
        "selection_slot_date": selection_slot_date.isoformat(),
        "market_as_of_date": market_as_of_date.isoformat(),
        "selection_policy_sha256": selection_policy_sha256,
        "episode_contract_snapshot_sha256": episode_contract_snapshot_sha256,
        "market_calendar_snapshot_sha256": market_calendar_snapshot_sha256,
        "owner_override_exclusion": owner_override_exclusion,
        "rosters": {
            "a2_live": live_ranked_stock_ids,
            "a1_shadow": shadow_ranked_stock_ids,
        },
        "issuance_contract": issuance_contract,
    })


def complete_week_distance(previous: date, current: date) -> int:
    previous_monday = previous - timedelta(days=previous.weekday())
    current_monday = current - timedelta(days=current.weekday())
    return (current_monday - previous_monday).days // 7


def latest_same_quadrant_call_in_cooldown(
    published_calls: list[dict[str, Any]],
    *,
    stock_id: str,
    quadrant: int,
    selection_week_end: date,
    complete_weeks: int,
) -> dict[str, Any] | None:
    prior: list[dict[str, Any]] = []
    for call in published_calls:
        if call.get("stock_id") != stock_id or call.get("quadrant") != quadrant:
            continue
        try:
            call_week_end = date.fromisoformat(str(call["selection_week_end"])[:10])
        except (KeyError, ValueError) as exc:
            raise DataAbort(f"published call selection_week_end 不合法：{call}") from exc
        distance = complete_week_distance(call_week_end, selection_week_end)
        if 1 <= distance <= complete_weeks:
            prior.append({**call, "complete_weeks_ago": distance})
    return max(
        prior,
        key=lambda call: (str(call["selection_week_end"]), str(call["call_id"])),
        default=None,
    )


def sign_streak(values: list[float | None]) -> int | None:
    if any(value is None for value in values):
        return None
    if not values or values[-1] == 0:
        return 0
    positive = values[-1] > 0
    count = 0
    for value in reversed(values):
        if value == 0 or (value > 0) != positive:
            break
        count += 1
    return count if positive else -count


def md_signed(value: float | None, digits: int = 1, suffix: str = "") -> str:
    if value is None:
        return "n/a"
    sign = "+" if value > 0 else ("−" if value < 0 else "")
    return f"{sign}{abs(value):,.{digits}f}{suffix}"


def is_a3_sector_first_policy(selection_policy: dict[str, Any] | None) -> bool:
    return bool(
        selection_policy
        and selection_policy.get("policy_version")
        == A3_SELECTION_POLICY_VERSION
    )


def selection_rule_version(selection_policy: dict[str, Any]) -> str:
    policy_version = selection_policy.get("policy_version")
    if policy_version == A2_SELECTION_POLICY_VERSION:
        return RULE_VERSION
    if policy_version == A3_SELECTION_POLICY_VERSION:
        if selection_policy.get("rule_version") != A3_RULE_VERSION:
            raise DataAbort("A3 selection policy 與 rule_version 不一致")
        return A3_RULE_VERSION
    raise DataAbort(f"無法解析 selection policy rule_version：{policy_version}")


def a2_q1_sort_key(row: dict[str, Any]) -> tuple[Any, ...]:
    """The A2 stock-first lexicographic ranking, reused unchanged by A3."""
    return (
        -float(row["metrics"]["weak_share_ratio"]),
        -float(row["metrics"]["q_weaker_side_over_adv"]),
        -float(row["metrics"]["weak_ntd"]),
        -float(row["metrics"]["persistence"]),
        row["stock_id"],
    )


def excess_pct_points_to_micro_pp(value: Any) -> int:
    """Quantize percentage points to an exact integer, half away from zero."""
    if isinstance(value, bool) or not isinstance(value, (int, float, str, Decimal)):
        raise DataAbort("A3 excess_pct_points 必須是有限數字")
    try:
        decimal_value = Decimal(str(value))
    except InvalidOperation as exc:
        raise DataAbort("A3 excess_pct_points 必須是有限數字") from exc
    if not decimal_value.is_finite():
        raise DataAbort("A3 excess_pct_points 必須是有限數字")
    quantized = (decimal_value * MICRO_PP_SCALE).quantize(
        Decimal("1"), rounding=ROUND_HALF_UP
    )
    # int(Decimal("-0")) is canonical zero, so negative zero cannot leak into JSON.
    return int(quantized)


def median_micro_pp_x2(values: list[int]) -> int:
    """Return two times the exact median; even medians retain half-micro-pp."""
    if not values or any(
        isinstance(value, bool) or not isinstance(value, int)
        for value in values
    ):
        raise DataAbort("A3 median 需要至少一個 micro-pp integer")
    ordered = sorted(values)
    midpoint = len(ordered) // 2
    if len(ordered) % 2:
        return 2 * ordered[midpoint]
    return ordered[midpoint - 1] + ordered[midpoint]


def micro_pp_x2_to_pct_points(value: int | None) -> float | None:
    """Convert an exact twice-micro-pp integer for display only."""
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int):
        raise DataAbort("A3 display median 必須是 micro-pp x2 integer")
    if value == 0:
        return 0.0
    return value / (2 * MICRO_PP_SCALE)


def micro_pp_x2_to_display_pct_points(value: int | None) -> float | None:
    """Render x2 fixed point at six decimals with deterministic half-even ties."""
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int):
        raise DataAbort("A3 display median 必須是 micro-pp x2 integer")
    sign = -1 if value < 0 else 1
    magnitude = abs(value)
    rounded_micro_pp, half_micro_remainder = divmod(magnitude, 2)
    if half_micro_remainder and rounded_micro_pp % 2:
        rounded_micro_pp += 1
    result = sign * rounded_micro_pp / MICRO_PP_SCALE
    return 0.0 if result == 0 else result


def evidence_benchmark(
    evidence: dict[str, Any], selection_policy: dict[str, Any]
) -> dict[str, str]:
    """Resolve the canonical benchmark identity/name used by one frozen row."""
    market = str(evidence.get("market") or "")
    benchmark_partition = selection_policy["q1_sector_confirmation"][
        "peer_universe"
    ]["benchmark_partition"]
    expected = benchmark_partition["candidate_market_benchmarks"].get(market)
    benchmark = evidence.get("benchmark")
    if not isinstance(expected, dict) or not isinstance(benchmark, dict):
        raise DataAbort(
            f"A3 {evidence.get('stock_id', '')} 缺 canonical market benchmark"
        )
    identity = benchmark.get("identity", expected.get("identity"))
    name = benchmark.get("name")
    if (
        not isinstance(identity, str)
        or not identity
        or not isinstance(name, str)
        or not name
        or identity != expected.get("identity")
        or name != expected.get("name")
    ):
        raise DataAbort(
            f"A3 {evidence.get('stock_id', '')} benchmark 與 {market} contract 不符"
        )
    return {"identity": identity, "name": name, "market": market}


def sector_membership(
    evidence: dict[str, Any], selection_policy: dict[str, Any]
) -> dict[str, Any]:
    """Classify one frozen row with the sector-board taxonomy precedence."""
    contract = selection_policy["q1_sector_confirmation"]
    taxonomy_contract = contract["taxonomy"]
    if SECTOR_TAXONOMY.get("version") != taxonomy_contract["version"]:
        raise DataAbort(
            "A3 taxonomy version 與 data/sector-taxonomy.json 不一致；"
            "必須發新 policy revision"
        )

    stock_id = str(evidence.get("stock_id") or "")
    curated_matches = [
        group_id
        for group_id, stock_ids in SECTOR_TAXONOMY.get("groups", {}).items()
        if stock_id in {str(value) for value in stock_ids}
    ]
    if len(curated_matches) > 1:
        raise DataAbort(
            f"sector taxonomy 對 {stock_id} 有多個人工主題：{curated_matches}"
        )
    if curated_matches:
        group_id = curated_matches[0]
        group_label = group_id
        basis = "curated_topic_taxonomy"
    else:
        industry_code = str(evidence.get("industry_code") or "")
        fallback = SECTOR_TAXONOMY.get("official_industry_fallback", {})
        industry_name = (
            fallback.get("names", {}).get(industry_code)
            if fallback.get("enabled") is True
            else None
        )
        if industry_name:
            group_id = (
                f"{taxonomy_contract['official_industry_id_prefix']}"
                f"{industry_code}"
            )
            group_label = str(industry_name)
            basis = "official_industry_fallback"
        else:
            group_id = str(
                (SECTOR_TAXONOMY.get("catch_all_group_ids") or ["其他"])[0]
            )
            group_label = group_id
            basis = "catch_all"

    configured = taxonomy_contract["catch_all_fail_closed"]
    catch_all_ids = {
        *(str(value) for value in SECTOR_TAXONOMY.get("catch_all_group_ids", [])),
        *(str(value) for value in configured["group_ids"]),
    }
    catch_all_labels = {
        *(str(value) for value in SECTOR_TAXONOMY.get("catch_all_group_ids", [])),
        *(str(value) for value in configured["group_labels"]),
    }
    id_match = group_id in catch_all_ids
    label_match = group_label in catch_all_labels
    return {
        "group_id": group_id,
        "group_label": group_label,
        "basis": basis,
        "taxonomy_version": str(SECTOR_TAXONOMY["version"]),
        "taxonomy_sha256": SECTOR_TAXONOMY_SHA256,
        "catch_all_id_match": id_match,
        "catch_all_label_match": label_match,
        "is_catch_all": id_match or label_match,
    }


def validate_q1_trading_day_labels(
    values: Any, *, label: str
) -> list[str]:
    """Return canonical full-year weekday labels or abort on coverage drift."""
    if not isinstance(values, list) or not values:
        raise DataAbort(f"{label} 實際交易日不得為空")
    labels: list[str] = []
    for value in values:
        if not isinstance(value, str):
            raise DataAbort(f"{label} 實際交易日必須是 canonical date label")
        try:
            parsed = date.fromisoformat(value[:10])
        except ValueError as exc:
            raise DataAbort(f"{label} 實際交易日格式不合法：{value}") from exc
        if value != date_label(parsed):
            raise DataAbort(f"{label} 實際交易日格式不合法：{value}")
        labels.append(value)
    if len(labels) != len(set(labels)) or labels != sorted(labels):
        raise DataAbort(f"{label} 實際交易日重複或未排序")
    return labels


def evaluate_q1_daily_accumulation(
    *,
    stock_id: str,
    daily_rows: Any,
    expected_trading_days: list[str],
) -> dict[str, Any]:
    """Prove at least one institution bought on every actual session."""
    if not isinstance(daily_rows, list) or not daily_rows:
        raise DataAbort(f"A3 Q1 {stock_id} 缺完整逐交易日法人資料")
    observed_dates: list[str] = []
    failing_trading_days: list[str] = []
    for daily_row in daily_rows:
        if not isinstance(daily_row, dict):
            raise DataAbort(f"A3 Q1 {stock_id} 逐日法人列不是 object")
        day = daily_row.get("date")
        if daily_row.get("official_source_row_present") is not True:
            raise DataAbort(
                f"A3 Q1 {stock_id} {day or '日期不明'} "
                "法人官方來源缺個股列，資料狀態 UNKNOWN"
            )
        foreign = daily_row.get("foreign_lots")
        trust = daily_row.get("trust_lots")
        if (
            not isinstance(day, str)
            or isinstance(foreign, bool)
            or not isinstance(foreign, (int, float))
            or not math.isfinite(float(foreign))
            or isinstance(trust, bool)
            or not isinstance(trust, (int, float))
            or not math.isfinite(float(trust))
        ):
            raise DataAbort(f"A3 Q1 {stock_id} 逐日法人日期／張數不合法")
        observed_dates.append(day)
        if not (float(foreign) > 0 or float(trust) > 0):
            failing_trading_days.append(day)
    if (
        len(observed_dates) != len(set(observed_dates))
        or observed_dates != sorted(observed_dates)
    ):
        raise DataAbort(f"A3 Q1 {stock_id} 逐日法人日期重複或未排序")
    if observed_dates != expected_trading_days:
        raise DataAbort(
            f"A3 Q1 {stock_id} 逐日法人日期與 scanner 實際交易日不一致"
        )
    return {
        "expected_trading_days": expected_trading_days,
        "every_trading_day_at_least_one_side_positive": (
            not failing_trading_days
        ),
        "failing_trading_days": failing_trading_days,
    }


def build_q1_sector_context(
    evidence: list[dict[str, Any]],
    selection_policy: dict[str, Any],
    *,
    expected_trading_days: list[str] | None = None,
) -> dict[str, Any]:
    """Build candidate-independent peer evidence, then evaluate each Q1 candidate."""
    if not is_a3_sector_first_policy(selection_policy):
        raise DataAbort("sector context 只適用 A3 sector-first policy")
    if not evidence:
        raise DataAbort("A3 full frozen evidence 不得為空")
    contract = selection_policy["q1_sector_confirmation"]
    peer_universe = contract["peer_universe"]
    confirmation = contract["peer_confirmation"]
    daily_contract = selection_policy["q1_daily_accumulation"]
    base_gate_keys = [str(value) for value in peer_universe["common_base_gates"]]

    rows: list[dict[str, Any]] = []
    seen_stock_ids: set[str] = set()
    for frozen_index, row in enumerate(evidence):
        stock_id = str(row.get("stock_id") or "")
        if not stock_id or stock_id in seen_stock_ids:
            raise DataAbort(f"A3 full frozen evidence stock_id 缺失或重複：{stock_id}")
        seen_stock_ids.add(stock_id)
        gates = row.get("gates")
        if not isinstance(gates, dict) or any(
            not isinstance(gates.get(key), bool) for key in base_gate_keys
        ):
            raise DataAbort(f"A3 {stock_id} 缺完整 common base gates")
        common_base_gate_pass = all(gates[key] for key in base_gate_keys)
        raw_excess = row.get("metrics", {}).get("excess_pct_points")
        if raw_excess is None and not common_base_gate_pass:
            excess_micro_pp: int | None = None
        else:
            try:
                excess_micro_pp = excess_pct_points_to_micro_pp(raw_excess)
            except DataAbort as exc:
                raise DataAbort(f"A3 {stock_id} 缺有效 excess_pct_points") from exc
        quadrant_12 = gates.get("quadrant_1_2")
        weekly_dual_buy = (
            quadrant_12.get("weekly_dual_buy")
            if isinstance(quadrant_12, dict)
            else None
        )
        recent2_both_positive = (
            quadrant_12.get("recent2_both_positive")
            if isinstance(quadrant_12, dict)
            else None
        )
        rows.append({
            "frozen_index": frozen_index,
            "stock_id": stock_id,
            "excess_micro_pp": excess_micro_pp,
            "common_base_gate_pass": common_base_gate_pass,
            "common_base_gates": {key: gates[key] for key in base_gate_keys},
            "institutional_sync_disclosure": {
                "weekly_dual_buy": weekly_dual_buy,
                "recent2_both_positive": recent2_both_positive,
            },
            "benchmark": evidence_benchmark(row, selection_policy),
            "membership": sector_membership(row, selection_policy),
        })

    groups_by_id: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        groups_by_id[row["membership"]["group_id"]].append(row)

    groups: list[dict[str, Any]] = []
    for group_id in sorted(groups_by_id):
        members = groups_by_id[group_id]
        labels = {row["membership"]["group_label"] for row in members}
        bases = {row["membership"]["basis"] for row in members}
        if len(labels) != 1 or len(bases) != 1:
            raise DataAbort(f"A3 sector group {group_id} label/basis 不一致")
        is_catch_all = any(
            row["membership"]["is_catch_all"] for row in members
        )
        groups.append({
            "group_id": group_id,
            "group_label": next(iter(labels)),
            "basis": next(iter(bases)),
            "is_catch_all": is_catch_all,
            "members": [
                {
                    "stock_id": row["stock_id"],
                    "frozen_index": row["frozen_index"],
                    "excess_micro_pp": row["excess_micro_pp"],
                    "common_base_gate_pass": row["common_base_gate_pass"],
                    "common_base_gates": row["common_base_gates"],
                    "benchmark": row["benchmark"],
                    "institutional_sync_disclosure": row[
                        "institutional_sync_disclosure"
                    ],
                }
                for row in members
            ],
        })

    group_by_id = {group["group_id"]: group for group in groups}
    q1_candidates = [
        row
        for row in evidence
        if row.get("status", {}).get("trigger") is True
        and row.get("metrics", {}).get("display_bucket") == "latent"
    ]
    q1_candidate_stock_ids = {
        str(row["stock_id"]) for row in q1_candidates
    }
    if expected_trading_days is None:
        inferred_rows = evidence[0].get("daily_institutional")
        inferred_dates = (
            [row.get("date") for row in inferred_rows]
            if isinstance(inferred_rows, list)
            and all(isinstance(row, dict) for row in inferred_rows)
            else None
        )
        required_trading_days = validate_q1_trading_day_labels(
            inferred_dates,
            label="A3 inferred",
        )
    else:
        required_trading_days = validate_q1_trading_day_labels(
            expected_trading_days,
            label="A3 scanner",
        )
    candidate_evaluations: list[dict[str, Any]] = []
    candidate_display: list[dict[str, Any]] = []
    for candidate in sorted(q1_candidates, key=a2_q1_sort_key):
        stock_id = str(candidate["stock_id"])
        daily_accumulation = evaluate_q1_daily_accumulation(
            stock_id=stock_id,
            daily_rows=candidate.get("daily_institutional"),
            expected_trading_days=required_trading_days,
        )
        membership = sector_membership(candidate, selection_policy)
        group = group_by_id[membership["group_id"]]
        candidate_benchmark = evidence_benchmark(candidate, selection_policy)
        co_candidate_ids = sorted(
            row["stock_id"]
            for row in group["members"]
            if row["stock_id"] != stock_id
            and row["stock_id"] in q1_candidate_stock_ids
        )
        benchmark_mismatch_ids = sorted(
            row["stock_id"]
            for row in group["members"]
            if row["stock_id"] not in q1_candidate_stock_ids
            and row["common_base_gate_pass"]
            and (
                row["benchmark"]["identity"] != candidate_benchmark["identity"]
                or row["benchmark"]["name"] != candidate_benchmark["name"]
            )
        )
        peers = [
            row
            for row in group["members"]
            if row["stock_id"] not in q1_candidate_stock_ids
            and row["common_base_gate_pass"]
            and row["benchmark"]["identity"] == candidate_benchmark["identity"]
            and row["benchmark"]["name"] == candidate_benchmark["name"]
        ]
        peer_values = sorted(int(row["excess_micro_pp"]) for row in peers)
        candidate_micro_pp = excess_pct_points_to_micro_pp(
            candidate["metrics"]["excess_pct_points"]
        )
        median_including_candidate_micro_pp_x2 = median_micro_pp_x2(
            [*peer_values, candidate_micro_pp]
        )
        if not peer_values:
            peer_median_micro_pp_x2: int | None = None
            lco_delta_micro_pp_x2: int | None = None
        else:
            peer_median_micro_pp_x2 = median_micro_pp_x2(peer_values)
            lco_delta_micro_pp_x2 = (
                peer_median_micro_pp_x2
                - median_including_candidate_micro_pp_x2
            )
        failures: list[str] = []
        if not daily_accumulation[
            "every_trading_day_at_least_one_side_positive"
        ]:
            failures.append(
                "daily_accumulation_no_positive_side_on_some_trading_days"
            )
        if membership["is_catch_all"]:
            failures.append("catch_all_fail_closed")
        if len(peers) < int(confirmation["eligible_peers_min"]):
            failures.append("eligible_peers_below_3")
        if peer_median_micro_pp_x2 is None or not (
            peer_median_micro_pp_x2
            > int(confirmation["threshold_micro_pp_x2"])
        ):
            failures.append("peer_median_excess_not_positive")
        candidate_evaluations.append({
            "stock_id": stock_id,
            "daily_accumulation": daily_accumulation,
            "membership": membership,
            "benchmark": candidate_benchmark,
            "excluded_candidate_stock_id": stock_id,
            "excluded_co_candidate_stock_ids": co_candidate_ids,
            "excluded_benchmark_mismatch_stock_ids": benchmark_mismatch_ids,
            "eligible_peer_stock_ids": [row["stock_id"] for row in peers],
            "eligible_peer_count": len(peers),
            "peer_excess_micro_pp_sorted": peer_values,
            "peer_median_micro_pp_x2": peer_median_micro_pp_x2,
            "median_including_candidate_micro_pp_x2": (
                median_including_candidate_micro_pp_x2
            ),
            "lco_delta_micro_pp_x2": lco_delta_micro_pp_x2,
            "institutional_sync_disclosure": {
                "weekly_dual_buy_peer_stock_ids": [
                    row["stock_id"] for row in peers
                    if row["institutional_sync_disclosure"]["weekly_dual_buy"]
                    is True
                ],
                "recent2_both_positive_peer_stock_ids": [
                    row["stock_id"] for row in peers
                    if row["institutional_sync_disclosure"][
                        "recent2_both_positive"
                    ] is True
                ],
                "selection_gate": False,
            },
            "confirmed": not failures,
            "failure_reasons": failures,
        })
        candidate_display.append({
            "stock_id": stock_id,
            "peer_excess_pct_points_sorted": [
                value / MICRO_PP_SCALE for value in peer_values
            ],
            "peer_median_excess_pct_points": (
                micro_pp_x2_to_display_pct_points(
                    peer_median_micro_pp_x2
                )
            ),
            "median_including_candidate_excess_pct_points": (
                micro_pp_x2_to_display_pct_points(
                    median_including_candidate_micro_pp_x2
                )
            ),
            "lco_delta_excess_pct_points": (
                micro_pp_x2_to_display_pct_points(lco_delta_micro_pp_x2)
            ),
        })

    payload = {
        "contract_version": contract["contract_version"],
        "policy_version": selection_policy["policy_version"],
        "universe_source": contract["universe_source"],
        "taxonomy": {
            "path": contract["taxonomy"]["path"],
            "version": SECTOR_TAXONOMY["version"],
            "sha256": SECTOR_TAXONOMY_SHA256,
            "membership_precedence": contract["taxonomy"][
                "membership_precedence"
            ],
            "catch_all_fail_closed": contract["taxonomy"][
                "catch_all_fail_closed"
            ],
        },
        "peer_universe": peer_universe,
        "peer_confirmation": confirmation,
        "q1_daily_accumulation": daily_contract,
        "institutional_sync": contract["institutional_sync"],
        "frozen_evidence_count": len(rows),
        "groups": groups,
        "candidate_evaluations": candidate_evaluations,
        "confirmed_candidate_stock_ids": [
            row["stock_id"] for row in candidate_evaluations
            if row["confirmed"]
        ],
        "context_hash_excludes": ["context_sha256", "display"],
    }
    return {
        **payload,
        "display": {"candidate_evaluations": candidate_display},
        "context_sha256": canonical_payload_sha256(payload),
    }


def q1_sector_candidate_view(
    evidence: dict[str, Any],
    sector_context: dict[str, Any],
    selection_policy: dict[str, Any],
) -> dict[str, Any]:
    membership = sector_membership(evidence, selection_policy)
    candidate = next(
        item
        for item in sector_context["candidate_evaluations"]
        if item["stock_id"] == str(evidence["stock_id"])
    )
    display_candidate = next(
        item
        for item in sector_context["display"]["candidate_evaluations"]
        if item["stock_id"] == str(evidence["stock_id"])
    )
    return {
        **ranking_view(evidence),
        "sector_membership": membership,
        "sector_confirmation": {**candidate, **display_candidate},
    }


def ranking_view(evidence: dict[str, Any]) -> dict[str, Any]:
    metrics = evidence["metrics"]
    status = evidence["status"]
    return {
        "stock_id": evidence["stock_id"],
        "name": evidence["name"],
        "market": evidence["market"],
        "industry": evidence["industry"],
        "status": status["label"],
        "called_in_status": status["called_in_status"],
        "called_in_label": status["called_in_label"],
        "price_state": metrics["price_state"],
        "display_bucket": metrics["display_bucket"],
        "foreign_lots": metrics["foreign_lots"],
        "trust_lots": metrics["trust_lots"],
        "weak_share_ratio": metrics.get("weak_share_ratio"),
        "weak_ntd": metrics.get("weak_ntd"),
        "q_weaker_side_over_adv": metrics.get("q_weaker_side_over_adv"),
        "persistence": metrics.get("persistence"),
        "previous_total_buy_lots": status["previous_total_buy_lots"],
        "adjusted_return_pct": metrics["adjusted_return_pct"],
        "excess_pct_points": metrics["excess_pct_points"],
        "raw_lane_score": metrics["raw_lane_score"],
        "display_score": metrics["display_score"],
        "trigger_streak_weeks": status["trigger_streak_weeks"],
        "last_day_fading": status["last_day_fading"],
    }


def evaluate_evidence_quadrants_3_4(
    evidence: dict[str, Any], policy: dict[str, Any]
) -> dict[str, Any]:
    metrics = evidence["metrics"]
    gates = evidence["gates"]
    return evaluate_quadrants_3_4(
        foreign_lots=metrics["foreign_lots"],
        trust_lots=metrics["trust_lots"],
        recent2_foreign_lots=metrics["recent2_foreign_lots"],
        recent2_trust_lots=metrics["recent2_trust_lots"],
        issued_shares=float(metrics["issued_common_shares"]),
        raw_return_pct=(
            None if metrics["raw_return_pct"] is None else float(metrics["raw_return_pct"])
        ),
        excess_pct_points=(
            None if metrics["excess_pct_points"] is None else float(metrics["excess_pct_points"])
        ),
        liquidity_pass=bool(gates["liquidity_at_least_50m"]),
        price_floor_pass=bool(gates["close_at_least_5"]),
        corporate_action_verified=bool(gates["corporate_action_verified"]),
        policy=policy,
        flow_verified=bool(gates.get("flow_verified", True)),
    )


def quadrant_34_ranking_view(
    evidence: dict[str, Any], evaluation: dict[str, Any]
) -> dict[str, Any]:
    metrics = evidence["metrics"]
    status = evidence["status"]
    bucket = evaluation["bucket"]
    labels = {
        "flow_out": (3, "流出要避"),
        "divergence": (4, "看戲別當佈局"),
    }
    quadrant, label = labels[bucket]
    score = rounded(float(evaluation["ranking_score"]), 6)
    return {
        "stock_id": evidence["stock_id"],
        "name": evidence["name"],
        "market": evidence["market"],
        "industry": evidence["industry"],
        "quadrant": quadrant,
        "status": label,
        "called_in_status": status.get("called_in_status"),
        "called_in_label": status.get("called_in_label"),
        "price_state": metrics["price_state"],
        "display_bucket": bucket,
        "foreign_lots": metrics["foreign_lots"],
        "trust_lots": metrics["trust_lots"],
        "previous_total_buy_lots": None,
        "raw_return_pct": metrics["raw_return_pct"],
        "adjusted_return_pct": metrics["adjusted_return_pct"],
        "excess_pct_points": metrics["excess_pct_points"],
        "issued_common_shares": metrics["issued_common_shares"],
        "weak_share_ratio": metrics["weak_share_ratio"],
        "ranking_score": score,
        "raw_lane_score": score,
        "display_score": score,
        "trigger_streak_weeks": 1,
        "last_day_fading": status.get("last_day_fading", False),
    }


def _desc_score_key(value: Any) -> tuple[int, float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(float(value)):
        return (1, 0.0)
    return (0, -float(value))


def select_quadrants_1_2(
    evidence: list[dict[str, Any]],
    *,
    selection_policy: dict[str, Any] | None = None,
    expected_trading_days: list[str] | None = None,
    public_policy: dict[str, Any] | None = None,
) -> tuple[
    dict[str, list[dict[str, Any]]],
    list[dict[str, Any]],
    dict[str, Any],
]:
    """Rank ①/②; A3 intersects daily dual-buy, sector proof, then A2 rank."""
    candidates = [row for row in evidence if row["status"]["trigger"]]
    a3_sector_first = is_a3_sector_first_policy(selection_policy)
    if selection_policy is None:
        latent_sort_key: Callable[[dict[str, Any]], tuple[Any, ...]] = lambda row: (
            _desc_score_key(row["metrics"]["display_score"]),
            _desc_score_key(row["metrics"]["raw_lane_score"]),
            row["stock_id"],
        )
        latent_capacity = 3
    else:
        latent_sort_key = a2_q1_sort_key
        latent_capacity = int(selection_policy["public_capacity"]["q1"])
    stock_first_latent_candidates = sorted(
        (row for row in candidates if row["metrics"]["display_bucket"] == "latent"),
        key=latent_sort_key,
    )
    sector_context = (
        build_q1_sector_context(
            evidence,
            selection_policy,
            expected_trading_days=expected_trading_days,
        )
        if a3_sector_first and selection_policy is not None
        else None
    )
    if sector_context is not None and selection_policy is not None:
        confirmed_ids = set(sector_context["confirmed_candidate_stock_ids"])
        latent_candidates = [
            row for row in stock_first_latent_candidates
            if str(row["stock_id"]) in confirmed_ids
        ]
        q1_shadow_candidates = stock_first_latent_candidates
        q1_shadow_policy_version = "a2-provisional-r1-2026-08-15"
    else:
        latent_candidates = stock_first_latent_candidates
        q1_shadow_candidates = (
            sorted(
                latent_candidates,
                key=lambda row: (
                    -float(row["metrics"]["q_weaker_side_over_adv"]),
                    -float(row["metrics"]["weak_share_ratio"]),
                    -float(row["metrics"]["weak_ntd"]),
                    -float(row["metrics"]["persistence"]),
                    row["stock_id"],
                ),
            )
            if selection_policy is not None
            else []
        )
        q1_shadow_policy_version = (
            "a1-q-first-shadow"
            if selection_policy is not None
            else None
        )
    expressed_candidates = sorted(
        (
            row for row in candidates
            if row["metrics"]["display_bucket"] == "expressed"
        ),
        key=lambda row: (
            _desc_score_key(row["metrics"]["display_score"]),
            _desc_score_key(row["metrics"]["raw_lane_score"]),
            row["stock_id"],
        ),
    )
    legacy_q2_candidates = expressed_candidates
    if (public_policy or {}).get("policy_version") == R065_POLICY_VERSION:
        expressed_candidates = rank_public_seats(expressed_candidates, 2)
    sector_counts: dict[str, int] = defaultdict(int)
    selected: dict[str, list[dict[str, Any]]] = {
        "latent": [],
        "expressed": [],
    }
    overflow: list[dict[str, Any]] = []
    if sector_context is not None and selection_policy is not None:
        live_ids = {str(row["stock_id"]) for row in latent_candidates}
        evaluation_by_stock_id = {
            str(row["stock_id"]): row
            for row in sector_context["candidate_evaluations"]
        }
        for row in stock_first_latent_candidates:
            stock_id = str(row["stock_id"])
            if stock_id in live_ids:
                continue
            projection = q1_sector_candidate_view(
                row, sector_context, selection_policy
            )
            failures = evaluation_by_stock_id[stock_id]["failure_reasons"]
            projection["overflow_reason"] = (
                "daily_accumulation_not_confirmed"
                if (
                    "daily_accumulation_no_positive_side_on_some_trading_days"
                    in failures
                )
                else "sector_not_confirmed"
            )
            overflow.append(projection)
    for bucket, rows, capacity in (
        ("latent", latent_candidates, latent_capacity),
        ("expressed", expressed_candidates, 2),
    ):
        for row in rows:
            projection = (
                q1_sector_candidate_view(row, sector_context, selection_policy)
                if (
                    bucket == "latent"
                    and sector_context is not None
                    and selection_policy is not None
                )
                else ranking_view(row)
            )
            sector_key = row["industry_code"]
            if selection_policy is None and sector_counts[sector_key] >= 2:
                projection["overflow_reason"] = "same_industry_cap"
                overflow.append(projection)
            elif len(selected[bucket]) >= capacity:
                projection["overflow_reason"] = "lane_capacity"
                overflow.append(projection)
            else:
                sector_counts[sector_key] += 1
                selected[bucket].append(projection)
    audit = {
        "ranked_candidates": {
            "q1": [
                q1_sector_candidate_view(row, sector_context, selection_policy)
                if sector_context is not None and selection_policy is not None
                else ranking_view(row)
                for row in latent_candidates
            ],
            "q2": [ranking_view(row) for row in expressed_candidates],
        },
        "q1_shadow_ranked_candidates": [
            {
                **(
                    q1_sector_candidate_view(row, sector_context, selection_policy)
                    if sector_context is not None and selection_policy is not None
                    else ranking_view(row)
                ),
                "shadow_rank": rank,
            }
            for rank, row in enumerate(q1_shadow_candidates, 1)
        ],
        "sector_concentration": dict(sector_counts),
        # Legacy no-selection-policy mode has always enforced its same-industry cap.
        # A2 is disclosure-only; explicit A3 enforces the sector-confirmation gate.
        "sector_selection_gate": selection_policy is None or a3_sector_first,
    }
    if (public_policy or {}).get("policy_version") == R065_POLICY_VERSION:
        audit["legacy_q2_ranked_candidates"] = [ranking_view(row) for row in legacy_q2_candidates]
    if a3_sector_first:
        sector_evaluations = (
            sector_context["candidate_evaluations"]
            if isinstance(sector_context, dict)
            else []
        )
        audit.update({
            "q1_shadow_policy_version": q1_shadow_policy_version,
            "q1_stock_first_candidate_count": len(
                stock_first_latent_candidates
            ),
            "q1_daily_accumulation_candidate_count": sum(
                "daily_accumulation_no_positive_side_on_some_trading_days"
                not in row["failure_reasons"]
                for row in sector_evaluations
            ),
            "q1_confirmed_sector_candidate_count": len(latent_candidates),
            "sector_context": sector_context,
        })
    return selected, overflow, audit


def select_quadrants_3_4(
    evidence: list[dict[str, Any]],
    *,
    policy: dict[str, Any],
    published_calls: list[dict[str, Any]],
    selection_week_end: date,
) -> tuple[
    dict[str, list[dict[str, Any]]],
    list[dict[str, Any]],
    dict[str, Any],
]:
    """Rank ③/④, then apply published-call cooldown before public seats."""
    candidates: dict[str, list[tuple[dict[str, Any], dict[str, Any]]]] = {
        "flow_out": [],
        "divergence": [],
    }
    for row in evidence:
        evaluation = evaluate_evidence_quadrants_3_4(row, policy)
        bucket = evaluation["bucket"]
        if bucket:
            candidates[bucket].append((row, evaluation))

    for rows in candidates.values():
        rows.sort(
            key=lambda item: (
                -float(item[1]["ranking_score"]),
                item[0]["stock_id"],
            )
        )

    raw_rankings: dict[str, list[dict[str, Any]]] = {
        "flow_out": [],
        "divergence": [],
    }
    eligible_rankings: dict[str, list[dict[str, Any]]] = {
        "flow_out": [],
        "divergence": [],
    }
    cooldown_exclusions: list[dict[str, Any]] = []
    for bucket in ("flow_out", "divergence"):
        quadrant = 3 if bucket == "flow_out" else 4
        for raw_rank, (row, evaluation) in enumerate(candidates[bucket], 1):
            projection = quadrant_34_ranking_view(row, evaluation)
            projection["original_rank"] = raw_rank
            raw_rankings[bucket].append(projection)
            previous_call = latest_same_quadrant_call_in_cooldown(
                published_calls,
                stock_id=row["stock_id"],
                quadrant=quadrant,
                selection_week_end=selection_week_end,
                complete_weeks=int(policy["same_quadrant_cooldown_complete_weeks"]),
            )
            if previous_call:
                excluded = {
                    **projection,
                    "public_eligibility": "same_quadrant_cooldown",
                    "overflow_reason": "same_quadrant_cooldown",
                    "previous_published_call": previous_call,
                }
                cooldown_exclusions.append(excluded)
            else:
                projection["public_eligibility"] = "eligible"
                eligible_rankings[bucket].append(projection)

    legacy_eligible_rankings = {bucket: list(rows) for bucket, rows in eligible_rankings.items()}
    if policy.get("policy_version") == R065_POLICY_VERSION:
        evidence_by_id = {str(row["stock_id"]): row for row in evidence}
        for bucket, quadrant in (("flow_out", 3), ("divergence", 4)):
            ranked = rank_public_seats([evidence_by_id[str(row["stock_id"])] for row in eligible_rankings[bucket]], quadrant)
            projection_by_id = {str(row["stock_id"]): row for row in eligible_rankings[bucket]}
            eligible_rankings[bucket] = [projection_by_id[str(row["stock_id"])] for row in ranked]
    q4_disclosure = resolve_q4_disclosure(policy)
    selected: dict[str, list[dict[str, Any]]] = {
        "flow_out": [],
        "divergence": [],
    }
    overflow: list[dict[str, Any]] = []
    for bucket in ("flow_out", "divergence"):
        if bucket == "flow_out":
            capacity = 2
        else:
            capacity = (
                int(policy["q4_public_capacity"])
                if q4_disclosure is not None
                else 0
            )
        for projection in eligible_rankings[bucket]:
            if len(selected[bucket]) >= capacity:
                projection = dict(projection)
                projection["overflow_reason"] = "lane_capacity"
                overflow.append(projection)
            else:
                selected[bucket].append(projection)

    shadow_rankings = {
        "flow_out": [],
        "divergence": [
            {**row, "shadow_rank": rank}
            for rank, row in enumerate(
                eligible_rankings["divergence"][: int(policy["q4_shadow_top_k"])],
                1,
            )
        ],
    }
    audit = {
        "raw_candidate_counts": {
            bucket: len(rows) for bucket, rows in candidates.items()
        },
        "public_eligible_counts": {
            bucket: len(rows) for bucket, rows in eligible_rankings.items()
        },
        "raw_rankings": raw_rankings,
        "eligible_rankings": eligible_rankings,
        "cooldown_exclusions": cooldown_exclusions,
        "shadow_rankings": shadow_rankings,
        "q4_disclosure": q4_disclosure,
    }
    if policy.get("policy_version") == R065_POLICY_VERSION:
        audit["legacy_eligible_rankings"] = legacy_eligible_rankings
    return selected, overflow, audit


def canonical_payload_sha256(payload: Any) -> str:
    encoded = json.dumps(
        payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def selection_snapshot_payload(
    *,
    selection_slot_date: str,
    market_as_of_date: str,
    selection_policy_sha256: str,
    provisional_rankings: dict[str, list[str]],
    taxonomy_sha256: str | None = None,
    sector_context_sha256: str | None = None,
    q234_policy_sha256: str | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "selection_slot_date": selection_slot_date,
        "market_as_of_date": market_as_of_date,
        "selection_policy_sha256": selection_policy_sha256,
        "provisional_rankings": provisional_rankings,
    }
    if taxonomy_sha256 is not None or sector_context_sha256 is not None:
        if not (
            re.fullmatch(r"[0-9a-f]{64}", str(taxonomy_sha256 or ""))
            and re.fullmatch(r"[0-9a-f]{64}", str(sector_context_sha256 or ""))
        ):
            raise DataAbort("A3 selection snapshot 缺 taxonomy/sector context hash")
        payload.update({
            "taxonomy_sha256": taxonomy_sha256,
            "sector_context_sha256": sector_context_sha256,
        })
    if q234_policy_sha256 is not None:
        if not re.fullmatch(r"[0-9a-f]{64}", q234_policy_sha256):
            raise DataAbort("R065 selection snapshot 缺 policy hash")
        payload["q234_policy_sha256"] = q234_policy_sha256
    return payload


Q2_PROOF_REF_ROLES = frozenset({"owner_confirmation", "card_html", "card_asset"})
# 與 tools/lib/q2-publication-provenance.mjs 的 ISO_DATETIME 同一格式（Codex R11 H6）：fromisoformat 另外接受
# 空白分隔、無時區、緊湊寫法等形狀，而且寬鬆程度隨版本變（3.12 起 T24:00 會當隔天零點），所以時分秒與時區的
# 範圍寫進 regex，兩邊先過同一個 regex，fromisoformat 只剩驗「這一天存在」。
Q2_ISO_DATETIME_RE = re.compile(
    r"\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3}|\.\d{6})?"
    r"(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)",
    re.ASCII,
)


def validate_q2_publication_evidence(
    baseline: dict[str, Any], input_hashes: Any, selection_week_end: date
) -> None:
    """Shape check of a v2 baseline's typed publication evidence.

    This only proves the record is self-consistent. Whether the files really say
    so is checked at append time by verify_q2_entry_baseline_provenance.
    """
    evidence = baseline.get("source_publication_evidence")
    published_at = baseline.get("source_published_at")
    recorded_at = baseline.get("source_owner_confirmation_recorded_at")
    refs = baseline.get("source_publication_proof_refs")
    if evidence not in Q2_PUBLICATION_EVIDENCE_KINDS:
        raise DataAbort(f"q2_entry_baseline source_publication_evidence 不合法：{evidence!r}")
    if not isinstance(refs, list):
        raise DataAbort("q2_entry_baseline source_publication_proof_refs 必須是 list")
    if evidence == "published_at":
        if (
            not isinstance(published_at, str)
            or not published_at.strip()
            or recorded_at is not None
            or refs
        ):
            raise DataAbort(
                "q2_entry_baseline published_at 證據須有真發布時間，且不得帶本人確認欄位"
            )
        return
    if published_at is not None:
        raise DataAbort(
            "q2_entry_baseline 本人確認證據不得填 source_published_at（確認時間不是發布時間）"
        )
    if not isinstance(recorded_at, str) or not Q2_ISO_DATETIME_RE.fullmatch(recorded_at):
        raise DataAbort(
            "q2_entry_baseline source_owner_confirmation_recorded_at 不是帶時區的 ISO datetime（缺時區或格式不符）"
        )
    try:
        recorded = datetime.fromisoformat(
            recorded_at[:-1] + "+00:00" if recorded_at.endswith("Z") else recorded_at
        )
    except ValueError as exc:
        raise DataAbort(
            "q2_entry_baseline source_owner_confirmation_recorded_at 不是日曆上存在的 ISO datetime"
        ) from exc
    if recorded.tzinfo is None:
        raise DataAbort("q2_entry_baseline source_owner_confirmation_recorded_at 缺時區")
    if recorded.astimezone(timezone(timedelta(hours=8))).date() >= selection_week_end:
        raise DataAbort("q2_entry_baseline 本人確認必須嚴格早於本期選擇日（Asia/Taipei）")
    for ref in refs:
        if not isinstance(ref, dict) or set(ref) != {"role", "path", "sha256", "bytes"}:
            raise DataAbort("q2_entry_baseline proof ref 必須恰為 role/path/sha256/bytes")
        path = ref["path"]
        if (
            not isinstance(path, str)
            or not path.startswith("podcast/")
            or "\\" in path
            or any(part in {"", ".", ".."} for part in path.split("/"))
        ):
            raise DataAbort(f"q2_entry_baseline proof ref 路徑不合法：{path!r}")
        if ref["role"] not in Q2_PROOF_REF_ROLES:
            raise DataAbort(f"q2_entry_baseline proof ref role 不合法：{ref['role']!r}")
        if not re.fullmatch(r"[0-9a-f]{64}", str(ref["sha256"])):
            raise DataAbort(f"q2_entry_baseline proof ref sha256 不合法：{path}")
        # JSON 數值語義與 JS 相同：8912.0 與 8912 是同一個數，值為整數的 float 也收；bool 不收（Codex R13 H6）。
        size = ref["bytes"]
        if not (type(size) is int or (type(size) is float and size.is_integer())) or not 0 <= size <= 2**53 - 1:
            raise DataAbort(f"q2_entry_baseline proof ref bytes 不合法：{path}")
        if not isinstance(input_hashes, dict) or input_hashes.get(f"published:{path}") != ref["sha256"]:
            raise DataAbort(f"q2_entry_baseline proof ref 未以同一 sha256 進 input_hashes：{path}")
    if refs != canonical_proof_refs(refs):
        raise DataAbort("q2_entry_baseline source_publication_proof_refs 必須排序且去重")
    roles = [ref["role"] for ref in refs]
    if evidence == "owner_confirmed_exact_ledger":
        if roles != ["owner_confirmation"]:
            raise DataAbort("q2_entry_baseline exact-ledger 證據只能有一份本人確認")
    elif (
        roles.count("owner_confirmation") != 1
        or roles.count("card_html") != 1
        or len({ref["path"] for ref in refs if ref["role"] == "card_asset"}) < 4
    ):
        raise DataAbort(
            "q2_entry_baseline reviewed-post 證據須有本人確認、凍結 HTML 與至少四張卡圖（不同路徑）"
        )


def verify_q2_entry_baseline_provenance(
    podcast_dir: Path, record: dict[str, Any]
) -> None:
    """Root-aware check before append: re-run loader and resolver, compare exactly.

    A schema validator cannot prove the caller verified the evidence it filled
    in. This re-derives the baseline from the podcast root at append time,
    requires the record to match it field by field, requires every loader hash
    in input_hashes, and re-hashes each proof ref inside the root (no symlinks).

    Trust boundary (Codex R10): this rejects a baseline that disagrees with the
    current root. It does not independently prove that an owner confirmation
    file in that root came from the owner, or that a card was really posted;
    a forged confirmation committed to the root would pass. Those need a trusted
    ingest or an independent review authority, which this check is not.
    """
    week_end = date.fromisoformat(str(record["selection_week_end"]))
    calls, hashes = load_published_call_ledger(podcast_dir, selection_week_end=week_end)
    expected = latest_prior_published_q2_baseline(calls, selection_week_end=week_end)
    baseline = record["q2_entry_baseline"]
    if "publication_provenance_contract" not in baseline:
        expected = legacy_q2_entry_baseline(expected)
    if baseline != expected:
        drifted = sorted(
            key for key in set(expected) | set(baseline)
            if expected.get(key) != baseline.get(key)
        )
        raise DataAbort(
            "q2_entry_baseline 與 podcast root 重算結果不符，不 append："
            + ", ".join(drifted)
        )
    input_hashes = record.get("input_hashes") or {}
    missing = sorted(
        name for name, digest in hashes.items()
        if input_hashes.get(f"published:{name}") != digest
    )
    if missing:
        raise DataAbort("published calls／公開確認雜湊未完整進 input_hashes：" + ", ".join(missing))
    repo_root = podcast_dir.resolve().parent
    for ref in baseline.get("source_publication_proof_refs") or []:
        target = repo_root
        for part in str(ref["path"]).split("/"):
            target = target / part
            if target.is_symlink():
                raise DataAbort(f"q2_entry_baseline proof ref 不得經過 symlink：{ref['path']}")
        if not target.resolve().is_relative_to(podcast_dir.resolve()) or not target.is_file():
            raise DataAbort(f"q2_entry_baseline proof ref 缺件或越界：{ref['path']}")
        data = target.read_bytes()
        if hashlib.sha256(data).hexdigest() != ref["sha256"] or len(data) != ref["bytes"]:
            raise DataAbort(f"q2_entry_baseline proof ref bytes 已變動：{ref['path']}")


def validate_policy_week_record(record: dict[str, Any]) -> None:
    required = {
        "schema_version",
        "selection_week_start",
        "selection_week_start_label",
        "selection_week_end",
        "selection_week_end_label",
        "price_start",
        "price_start_label",
        "episode",
        "rule_version",
        "q2_entry_policy",
        "q2_entry_baseline",
        "q2_entry_review_eligible",
        "policy_version",
        "policy_sha256",
        "policy",
        "input_hashes",
        "raw_pool",
        "dedup_after_pool",
        "shadow_ranks",
        "public_ranks",
        "data_gate",
    }
    missing = sorted(required - set(record))
    if missing:
        raise DataAbort(f"policy week record 缺欄位：{', '.join(missing)}")
    if type(record["schema_version"]) is not int or record["schema_version"] != 1:
        raise DataAbort("policy week record schema_version 必須是整數 1")
    if record["data_gate"] != "PASS":
        raise DataAbort("資料 gate 非 PASS 的週不得 append policy ledger")
    record_selection_policy = record.get("selection_policy")
    expected_rule_version = (
        selection_rule_version(record_selection_policy)
        if isinstance(record_selection_policy, dict)
        else RULE_VERSION
    )
    if record["rule_version"] != expected_rule_version:
        raise DataAbort(
            "policy week record rule_version 必須與 selection policy 一致："
            f"{expected_rule_version}"
        )
    if record["q2_entry_policy"] != Q2_ENTRY_POLICY:
        raise DataAbort("policy week record q2_entry_policy 未綁定 current policy")
    if not isinstance(record["q2_entry_baseline"], dict):
        raise DataAbort("policy week record q2_entry_baseline 必須是 object")
    baseline = record["q2_entry_baseline"]
    # 有契約欄位就是 v2；版本不明一律拒絕，不能降回 legacy 規則過關。
    is_v2_baseline = "publication_provenance_contract" in baseline
    if (
        is_v2_baseline
        and baseline["publication_provenance_contract"]
        != Q2_PUBLICATION_PROVENANCE_CONTRACT
    ):
        raise DataAbort(
            "policy week record q2_entry_baseline 出處契約版本不明："
            f"{baseline['publication_provenance_contract']!r}"
        )
    baseline_required = set(Q2_LEGACY_BASELINE_FIELDS) | (
        set(Q2_V2_BASELINE_EXTRA_FIELDS) if is_v2_baseline else set()
    )
    baseline_missing = sorted(baseline_required - set(baseline))
    if baseline_missing:
        raise DataAbort(
            "policy week record q2_entry_baseline 缺欄位："
            + ", ".join(baseline_missing)
        )
    if is_v2_baseline and set(baseline) - baseline_required:
        raise DataAbort(
            "policy week record q2_entry_baseline 有未定義欄位："
            + ", ".join(sorted(set(baseline) - baseline_required))
        )
    baseline_stock_ids = baseline.get(
        "public_q2_stock_ids"
    )
    if not isinstance(baseline_stock_ids, list):
        raise DataAbort(
            "policy week record q2_entry_baseline.public_q2_stock_ids 必須是 list"
        )
    if baseline_stock_ids != sorted(set(map(str, baseline_stock_ids))):
        raise DataAbort(
            "policy week record q2_entry_baseline.public_q2_stock_ids "
            "必須是排序後的不重複字串"
        )
    expected_review_eligible = q2_entry_policy_review_eligible(
        int(record["episode"])
    )
    if record["q2_entry_review_eligible"] is not expected_review_eligible:
        raise DataAbort(
            "policy week record q2_entry_review_eligible 與 owner adoption 不一致"
        )
    parsed_dates: dict[str, date] = {}
    for key in ("selection_week_start", "selection_week_end", "price_start"):
        try:
            parsed_dates[key] = date.fromisoformat(str(record[key]))
        except ValueError as exc:
            raise DataAbort(f"policy week record {key} 不是 YYYY-MM-DD") from exc
        expected_label = date_label(parsed_dates[key])
        if record[f"{key}_label"] != expected_label:
            raise DataAbort(
                f"policy week record {key}_label 必須是 {expected_label}"
            )
    if not (
        parsed_dates["price_start"] < parsed_dates["selection_week_start"]
        <= parsed_dates["selection_week_end"]
    ):
        raise DataAbort("policy week record 日期順序不合法")
    episode_contract = record.get("episode_contract")
    selection_policy_for_experiment = record.get("selection_policy")
    if not isinstance(episode_contract, dict) or not isinstance(
        selection_policy_for_experiment, dict
    ):
        # EP46 與更早的已發行 ledger 沒有 episode slot snapshot；它們不屬於
        # prospective A1/A2 experiment，不可為了新 contract 回改歷史 bytes。
        if int(record["episode"]) > Q2_ENTRY_POLICY_OWNER_OVERRIDE_EPISODE:
            raise DataAbort(
                "prospective policy week record 缺 canonical episode/selection contract"
            )
        experiment_is_required = False
    else:
        experiment_is_required = selection_experiment_required(
            episode=int(record["episode"]),
            episode_contract=episode_contract,
            selection_policy=selection_policy_for_experiment,
        )
    if experiment_is_required:
        experiment = record.get("selection_experiment")
        selection_policy_sha256 = str(
            record.get("selection_policy_sha256") or ""
        )
        selection_policy_payload = record.get("selection_policy")
        if (
            not re.fullmatch(r"[0-9a-f]{64}", selection_policy_sha256)
            or not isinstance(selection_policy_payload, dict)
            or selection_policy_payload.get("policy_version")
            != record.get("selection_policy_version")
        ):
            raise DataAbort(
                "prospective policy week record 缺 canonical selection policy hash/payload"
            )
        if not isinstance(experiment, dict):
            raise DataAbort(
                "prospective policy week record 缺 issuance-time selection_experiment"
            )
        expected_issuance_contract = selection_experiment_issuance_contract(
            episode=int(record["episode"]),
            selection_slot_date=parsed_dates["selection_week_end"],
            market_as_of_date=date.fromisoformat(str(record["market_as_of_date"])),
            episode_contract_snapshot_sha256=str(
                episode_contract.get("snapshot_sha256") or ""
            ),
            market_calendar_snapshot_sha256=str(
                record.get("market_calendar", {}).get("snapshot_sha256") or ""
            ),
            owner_override_exclusion=record.get("owner_override_exclusion"),
        )
        expected_contract_hash = canonical_payload_sha256(
            expected_issuance_contract
        )
        rosters = experiment.get("rosters")
        if not isinstance(rosters, dict) or any(
            not isinstance(rosters.get(key), dict)
            for key in ("a2_live", "a1_shadow")
        ):
            raise DataAbort("policy week record selection_experiment rosters 缺失")
        live_ranked = [
            str(value)
            for value in rosters["a2_live"].get("ranked_stock_ids", [])
        ]
        shadow_ranked = [
            str(value)
            for value in rosters["a1_shadow"].get("ranked_stock_ids", [])
        ]
        if (
            len(live_ranked) != len(set(live_ranked))
            or len(shadow_ranked) != len(set(shadow_ranked))
            or sorted(live_ranked) != sorted(shadow_ranked)
        ):
            raise DataAbort(
                "policy week record A1/A2 rosters 不是同一 candidate set"
            )
        expected_experiment_hash = selection_experiment_snapshot_sha256(
            selection_slot_date=parsed_dates["selection_week_end"],
            market_as_of_date=date.fromisoformat(str(record["market_as_of_date"])),
            selection_policy_sha256=selection_policy_sha256,
            episode_contract_snapshot_sha256=str(
                episode_contract.get("snapshot_sha256") or ""
            ),
            market_calendar_snapshot_sha256=str(
                record.get("market_calendar", {}).get("snapshot_sha256") or ""
            ),
            owner_override_exclusion=record.get("owner_override_exclusion"),
            live_ranked_stock_ids=live_ranked,
            shadow_ranked_stock_ids=shadow_ranked,
            issuance_contract=expected_issuance_contract,
        )
        shared_proof = str(experiment.get("shared_source_proof_sha256") or "")
        if (
            experiment.get("contract_version")
            != SELECTION_EXPERIMENT_CONTRACT_VERSION
            or experiment.get("experiment_id") != SELECTION_EXPERIMENT_ID
            or experiment.get("phase") != "FROZEN"
            or experiment.get("required_for_paired_evaluation") is not True
            or experiment.get("issuance_contract") != expected_issuance_contract
            or experiment.get("issuance_contract_sha256")
            != expected_contract_hash
            or experiment.get("experiment_snapshot_sha256")
            != expected_experiment_hash
            or experiment.get("gate_a2") != "PASS"
            or experiment.get("gate_a1") not in {"PASS", "FAIL"}
            or not re.fullmatch(r"[0-9a-f]{64}", shared_proof)
            or any(
                rosters[key].get("source_proof_sha256") != shared_proof
                for key in ("a2_live", "a1_shadow")
            )
        ):
            raise DataAbort(
                "policy week record selection_experiment freeze/hash/gate 不一致"
            )
        expected_paired = (
            experiment["gate_a1"] == "PASS"
            and record.get("owner_override_exclusion", {}).get("excluded") is False
        )
        if experiment.get("paired_admissible") is not expected_paired:
            raise DataAbort(
                "policy week record selection_experiment paired admissibility 不一致"
            )
    baseline_week_end = baseline.get("source_selection_week_end")
    if baseline_week_end is not None:
        # 先過固定格式：date.fromisoformat 隨版本放寬（3.11 起收 20260807、2026-W32-5），JS 不收（Codex R12 H6）。
        if not isinstance(baseline_week_end, str) or not re.fullmatch(
            r"\d{4}-\d{2}-\d{2}", baseline_week_end, re.ASCII
        ):
            raise DataAbort(
                "policy week record q2_entry_baseline.source_selection_week_end "
                "不是 YYYY-MM-DD"
            )
        try:
            parsed_baseline_week_end = date.fromisoformat(baseline_week_end)
        except ValueError as exc:
            raise DataAbort(
                "policy week record q2_entry_baseline.source_selection_week_end "
                "不是 YYYY-MM-DD"
            ) from exc
        if parsed_baseline_week_end >= parsed_dates["selection_week_end"]:
            raise DataAbort(
                "policy week record q2_entry_baseline 必須早於本期 selection week"
            )
        if baseline.get("source_selection_week_end_label") != date_label(
            parsed_baseline_week_end
        ):
            raise DataAbort(
                "policy week record q2_entry_baseline source date label 不一致"
            )
        # 來源欄位要是非空字串，不只是 truthy：數字 5 不是集數名稱（與 JS 共用語義，Codex R12 H6）。
        if not all((
            *(
                isinstance(baseline.get(field), str) and baseline.get(field)
                for field in ("source_episode", "source_published_calls_path", "source_scan_path")
            ),
            True if is_v2_baseline else (
                isinstance(baseline.get("source_published_at"), str) and baseline.get("source_published_at")
            ),
        )):
            raise DataAbort("policy week record q2_entry_baseline 缺 source provenance")
        if is_v2_baseline:
            validate_q2_publication_evidence(
                baseline,
                record.get("input_hashes"),
                parsed_dates["selection_week_end"],
            )
        for hash_field in (
            "source_published_calls_sha256",
            "source_scan_sha256",
        ):
            if not re.fullmatch(
                r"[0-9a-f]{64}", str(baseline.get(hash_field) or "")
            ):
                raise DataAbort(
                    "policy week record q2_entry_baseline "
                    f"{hash_field} 不合法"
                )
    elif baseline_stock_ids or any(
        baseline.get(field) is not None
        for field in baseline_required - {
            "source_selection_week_end",
            "public_q2_stock_ids",
            "publication_provenance_contract",
            "source_publication_proof_refs",
        }
    ) or (is_v2_baseline and baseline.get("source_publication_proof_refs") != []):
        raise DataAbort(
            "policy week record 空 Q2 baseline 不得夾帶 source provenance／席位"
        )
    if not re.fullmatch(r"[0-9a-f]{64}", str(record["policy_sha256"])):
        raise DataAbort("policy week record policy_sha256 不合法")
    if not isinstance(record["policy"], dict):
        raise DataAbort("policy week record policy 必須是 object")
    if record["policy"].get("policy_version") != record["policy_version"]:
        raise DataAbort("policy week record policy_version 未綁定 policy payload")
    input_hashes = record["input_hashes"]
    if not isinstance(input_hashes, dict) or not input_hashes:
        raise DataAbort("policy week record input_hashes 必須是非空 object")
    for name, digest in input_hashes.items():
        if not name or not re.fullmatch(r"[0-9a-f]{64}", str(digest)):
            raise DataAbort(f"policy week record input hash 不合法：{name}")
    for key in ("raw_pool", "dedup_after_pool"):
        pool = record[key]
        if not isinstance(pool, dict) or set(pool) != {"q1", "q2", "q3", "q4"}:
            raise DataAbort(f"policy week record {key} 必須完整列 q1-q4")
        if any(not isinstance(rows, list) for rows in pool.values()):
            raise DataAbort(f"policy week record {key} 各格必須是 list")
    if not isinstance(record["shadow_ranks"].get("q4"), list):
        raise DataAbort("policy week record shadow_ranks.q4 必須是 list")
    finalization_identity = record.get("selection_finalization_identity")
    if int(record["episode"]) > Q2_ENTRY_POLICY_OWNER_OVERRIDE_EPISODE:
        if not isinstance(finalization_identity, dict):
            raise DataAbort(
                "prospective policy week record 缺 selection finalization identity"
            )
        selected = finalization_identity.get("selected_stock_ids")
        if (
            finalization_identity.get("contract_version")
            != "selected-prefix-finalization-identity-v1"
            or not re.fullmatch(
                r"[0-9a-f]{64}",
                str(finalization_identity.get("selection_snapshot_sha256") or ""),
            )
            or finalization_identity.get("preflight_contract_version")
            != "selected-prefix-preflight-v1"
            or finalization_identity.get("preflight_gate") != "PASS"
            or not isinstance(selected, dict)
            or set(selected) != {"q1", "q2", "q3", "q4"}
        ):
            raise DataAbort("selection finalization identity 結構或 gate 不合法")
        for quadrant in ("q1", "q2", "q3", "q4"):
            stock_ids = selected[quadrant]
            if (
                not isinstance(stock_ids, list)
                or len(stock_ids) != len(set(map(str, stock_ids)))
                or any(
                    not re.fullmatch(r"[1-9][0-9]{3}", str(stock_id))
                    for stock_id in stock_ids
                )
            ):
                raise DataAbort(
                    f"selection finalization identity {quadrant} 席位不合法"
                )
        if any(
            list(map(str, selected[quadrant]))
            != list(map(str, record["public_ranks"].get(quadrant, [])))
            for quadrant in ("q3", "q4")
        ):
            raise DataAbort(
                "selection finalization identity Q3/Q4 與 public_ranks 不一致"
            )


def load_policy_week_records(path: Path) -> list[dict[str, Any]]:
    existing: list[dict[str, Any]] = []
    if not path.exists():
        return existing
    for line_number, line in enumerate(
        path.read_text(encoding="utf-8").splitlines(), 1
    ):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise DataAbort(
                f"policy ledger 第 {line_number} 行不是合法 JSON：{path}"
            ) from exc
        if not isinstance(row, dict):
            raise DataAbort(f"policy ledger 第 {line_number} 行不是 object：{path}")
        existing.append(row)
    return existing


def valid_policy_week_records(
    path: Path, policy_sha256: str | None = None
) -> list[dict[str, Any]]:
    """Return prospective v5 Q2-policy samples only.

    EP46 is an owner override and older rule versions are not observations of the
    adopted policy, even when their generic append-only revision is otherwise valid.
    A3 only supersedes Q1 selection, so its weeks remain observations of the same
    Q2 entry policy and must not silently disappear from the review sample.
    """
    latest: dict[str, dict[str, Any]] = {}
    for row in load_policy_week_records(path):
        selection_week_end = str(row.get("selection_week_end") or "")
        if not selection_week_end:
            raise DataAbort(f"policy ledger record 缺 selection_week_end：{path}")
        latest[selection_week_end] = row
    expected_policy_projection = None
    if policy_sha256 is not None:
        current_policy, current_policy_sha256 = load_policy(DEFAULT_POLICY_PATH)
        if current_policy_sha256 == policy_sha256:
            expected_policy_projection = policy_selection_projection(current_policy)
    return [
        latest[week]
        for week in sorted(latest)
        if latest[week].get("valid_for_review") is True
        and latest[week].get("rule_version") in {RULE_VERSION, A3_RULE_VERSION}
        and latest[week].get("q2_entry_policy") == Q2_ENTRY_POLICY
        and latest[week].get("q2_entry_review_eligible") is True
        and (
            policy_sha256 is None
            or latest[week].get("policy_sha256") == policy_sha256
            or (
                expected_policy_projection is not None
                and policy_selection_projection(latest[week].get("policy"))
                == expected_policy_projection
            )
        )
    ]


def materialize_preflight_overflow(
    *,
    initial_overflow: list[dict[str, Any]],
    cooldown_exclusions: list[dict[str, Any]],
    ranked_rows_by_quadrant: dict[str, list[dict[str, Any]]],
    selected_ids: set[str],
    status_by_id: dict[str, str],
) -> list[dict[str, Any]]:
    """Rebuild overflow after selected-prefix resolution without losing A3 rejects.

    Preflight can replace every public lane, so lane-capacity and hard-block rows
    must be recomputed. A3 daily/sector rejects are intentionally absent from the
    live Q1 ranking, though, and therefore have to survive from the stock-first audit.
    """
    materialized = list(cooldown_exclusions)
    materialized.extend(
        row
        for row in initial_overflow
        if row.get("overflow_reason") in {
            "daily_accumulation_not_confirmed",
            "sector_not_confirmed",
        }
    )
    for rows in ranked_rows_by_quadrant.values():
        for row in rows:
            stock_id = str(row["stock_id"])
            if stock_id in selected_ids:
                continue
            materialized.append({
                **row,
                "overflow_reason": (
                    "new_call_hard_block"
                    if status_by_id.get(stock_id) == "HARD_BLOCK"
                    else "lane_capacity"
                ),
            })
    return materialized


POLICY_LEDGER_MANAGED_FIELDS = {
    "content_sha256",
    "invalid_reason",
    "revision",
    "revision_kind",
    "run_id",
    "selection_critical_base_sha256",
    "selection_critical_fingerprint",
    "selection_finalization_identity_sha256",
    "supersedes_run_id",
    "valid_for_review",
}


def policy_selection_projection(policy: Any) -> Any:
    """Return policy bytes that can change eligibility or rank."""
    if not isinstance(policy, dict):
        return policy
    return {
        key: value
        for key, value in policy.items()
        if key != "q4_disclosure_payload"
    }


def episode_selection_projection(contract: Any) -> Any:
    """Keep episode/slot identity without deliverable-only type paths."""
    if not isinstance(contract, dict):
        return contract
    registry = contract.get("registry_entry")
    registry_identity = None
    if isinstance(registry, dict):
        registry_identity = {
            key: registry.get(key)
            for key in ("episode", "air_date", "weekday", "slot_type")
        }
    return {
        "contract_version": contract.get("contract_version"),
        "episode": contract.get("episode"),
        "slot_type": contract.get("slot_type"),
        "registry_identity": registry_identity,
    }


def policy_week_selection_critical_payload(record: dict[str, Any]) -> dict[str, Any]:
    """Project a ledger row to facts that could change the public roster."""
    projected = {
        key: value
        for key, value in record.items()
        if key not in POLICY_LEDGER_MANAGED_FIELDS
        and key not in {
            "episode_contract",
            "policy",
            "policy_sha256",
            "selection_finalization_identity",
        }
    }
    projected["episode_contract"] = episode_selection_projection(
        record.get("episode_contract")
    )
    projected["policy"] = policy_selection_projection(record.get("policy"))
    return projected


def policy_week_finalization_identity(record: dict[str, Any]) -> dict[str, Any] | None:
    identity = record.get("selection_finalization_identity")
    return identity if isinstance(identity, dict) else None


def legacy_finalization_matches(
    legacy: dict[str, Any], current: dict[str, Any]
) -> bool:
    """Allow one append-only migration from the old Q3/Q4-only ledger shape."""
    selected = current.get("selected_stock_ids")
    public = legacy.get("public_ranks")
    if not isinstance(selected, dict) or not isinstance(public, dict):
        return False
    return all(
        list(map(str, selected.get(quadrant, [])))
        == list(map(str, public.get(quadrant, [])))
        for quadrant in ("q3", "q4")
    )


def append_policy_week_record(
    path: Path, record: dict[str, Any], *, podcast_dir: Path | None = None
) -> str:
    """Append one preregistration record; exact reruns are idempotent.

    A changed rerun never replaces prior bytes. Selection-critical changes append a
    week_void revision; disclosure or deliverable-only changes append an explicit,
    still-valid non_selection_revision.

    Q2 provenance v2: a week's first preregistration must use the v2 baseline (a
    missing version is not allowed to fall back to the timestamp-only rule), and a
    week keeps the shape of its first row. A v2 record is appended only after
    verify_q2_entry_baseline_provenance re-derives it from podcast_dir.
    """
    validate_policy_week_record(record)
    existing = load_policy_week_records(path)
    identity = record["selection_week_end"]
    prior = [
        row for row in existing
        if row.get("selection_week_end") == identity
    ]
    is_v2_baseline = "publication_provenance_contract" in record["q2_entry_baseline"]
    if not prior and not is_v2_baseline:
        raise DataAbort(
            "新週首次 preregistration 必須用 q2-publication-provenance/v2；缺版本不得降級成舊規則"
        )
    if prior and (
        "publication_provenance_contract" in (prior[0].get("q2_entry_baseline") or {})
    ) != is_v2_baseline:
        raise DataAbort("同一週的 q2_entry_baseline 形狀必須沿用該週第一筆，不得混用新舊契約")
    if is_v2_baseline and podcast_dir is None:
        raise DataAbort("q2-publication-provenance/v2 append 前必須以 podcast root 重驗出處")
    if podcast_dir is not None:
        verify_q2_entry_baseline_provenance(podcast_dir, record)
    comparable = {
        key: value for key, value in record.items()
        if key not in POLICY_LEDGER_MANAGED_FIELDS
    }
    content_sha = canonical_payload_sha256(comparable)
    if prior and prior[-1].get("content_sha256") == content_sha:
        return "already_recorded"

    critical_base = policy_week_selection_critical_payload(record)
    critical_base_sha = canonical_payload_sha256(critical_base)
    finalization_identity = policy_week_finalization_identity(record)
    finalization_sha = (
        canonical_payload_sha256(finalization_identity)
        if finalization_identity is not None
        else None
    )
    critical_fingerprint = canonical_payload_sha256({
        "critical_base_sha256": critical_base_sha,
        "selection_finalization_identity_sha256": finalization_sha,
    })

    selection_changed = False
    if prior:
        typed_prior = [
            row for row in prior
            if row.get("revision_kind") in {
                "preregistration",
                "non_selection_revision",
                "selection_material_revision",
            }
        ]
        typed_with_identity = [
            row for row in typed_prior
            if policy_week_finalization_identity(row) is not None
        ]
        if typed_prior:
            # Once a typed identity exists it is the permanent baseline. A later
            # record cannot fall back to the pre-migration legacy rev1 shape.
            if len(typed_with_identity) != len(typed_prior):
                selection_changed = True
            else:
                anchor = typed_with_identity[0]
                anchor_base_sha = canonical_payload_sha256(
                    policy_week_selection_critical_payload(anchor)
                )
                selection_changed = (
                    anchor_base_sha != critical_base_sha
                    or policy_week_finalization_identity(anchor)
                    != finalization_identity
                )
        else:
            # Historical rows predate typed identities. Permit exactly one
            # migration only when every legacy revision has the same projected
            # selection facts and the signed current Q3/Q4 roster still matches.
            sealed = prior[0]
            sealed_base_sha = canonical_payload_sha256(
                policy_week_selection_critical_payload(sealed)
            )
            legacy_bases_match = all(
                canonical_payload_sha256(
                    policy_week_selection_critical_payload(row)
                ) == sealed_base_sha
                for row in prior
            )
            selection_changed = (
                not legacy_bases_match
                or sealed_base_sha != critical_base_sha
                or finalization_identity is None
                or not legacy_finalization_matches(sealed, finalization_identity)
            )
        if any(
            row.get("revision_kind") == "selection_material_revision"
            for row in prior
        ):
            selection_changed = True

    revision = len(prior) + 1
    revision_kind = (
        "preregistration"
        if not prior
        else (
            "selection_material_revision"
            if selection_changed
            else "non_selection_revision"
        )
    )
    valid_for_review = not selection_changed
    appended = {
        **record,
        "revision": revision,
        "revision_kind": revision_kind,
        "content_sha256": content_sha,
        "selection_critical_base_sha256": critical_base_sha,
        "selection_finalization_identity_sha256": finalization_sha,
        "selection_critical_fingerprint": critical_fingerprint,
        "valid_for_review": valid_for_review,
        "invalid_reason": (
            "input_or_rank_changed_after_preregistration; week_void"
            if selection_changed
            else None
        ),
        "supersedes_run_id": prior[-1].get("run_id") if prior else None,
    }
    appended["run_id"] = canonical_payload_sha256(appended)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(appended, ensure_ascii=False, sort_keys=True))
        handle.write("\n")
        handle.flush()
        os.fsync(handle.fileno())
    if revision_kind == "non_selection_revision":
        return "appended_non_selection_revision"
    return "appended_valid" if appended["valid_for_review"] else "appended_week_void"


def a3_markdown_policy_disclosure(result: dict[str, Any]) -> list[str]:
    """Disclose A3's provisional identity without changing the legacy A2 markdown."""
    metadata = result["metadata"]
    if metadata.get("selection_policy_version") != (
        "a3-sector-first-r1-2026-08-23"
    ):
        return []
    policy = result.get("selection_policy")
    policy_hash = str(metadata.get("selection_policy_sha256") or "")
    if (
        not isinstance(policy, dict)
        or policy.get("status") != "prospective_candidate"
        or not re.fullmatch(r"[0-9a-f]{64}", policy_hash)
    ):
        raise DataAbort("A3 markdown 缺 selection policy hash/status disclosure")
    return [
        f"> Selection policy：{metadata['selection_policy_version']} · "
        f"sha256 `{policy_hash}` · status `prospective candidate`。"
    ]


def overflow_markdown_reason(row: dict[str, Any]) -> str:
    reasons = {
        "daily_accumulation_not_confirmed": "逐日買盤不連續",
        "sector_not_confirmed": "族群未確認",
    }
    return reasons.get(
        str(row.get("overflow_reason") or ""),
        str(row.get("overflow_reason") or ""),
    )


def build_overflow_display(
    overflow: list[dict[str, Any]], *, limit: int = 3
) -> list[dict[str, Any]]:
    return [
        {
            "stock_id": row["stock_id"],
            "status_pill": row["status"],
            "reason": {
                "daily_accumulation_not_confirmed": "逐日買盤不連續",
                "sector_not_confirmed": "族群未確認",
            }.get(row.get("overflow_reason"), "席次讓位"),
        }
        for row in overflow[:limit]
    ]


def build_markdown(result: dict[str, Any]) -> str:
    metadata = result["metadata"]
    lines = [
        f"# EP{metadata['episode']} 誰先表態 v5 四格掃描",
        "",
        f"> 法人窗：{metadata['week_start_zh']}–{metadata['week_end_zh']}；"
        f"價格窗：{metadata['price_start_zh']}→{metadata['week_end_zh']}。",
        f"> 規則唯一權威：`{metadata['rule_source']}` docstring（{metadata['rule_version']}）。",
        f"> Policy：{metadata['policy_version']} · sha256 `{metadata['policy_sha256']}`。",
        f"> 讀不懂的格子：{metadata.get('unreadable_cells_count', 0)}",
    ]
    lines.extend(a3_markdown_policy_disclosure(result))
    lines.extend([
        "",
        "## 市場 regime",
        "",
        "| 市場 | 基準報酬 | regime | 普通股 evidence | ①②觸發數 |",
        "|---|---:|---|---:|---:|",
    ])
    for market in ("上市", "上櫃"):
        market_result = result["market_summary"][market]
        lines.append(
            f"| {market} | {md_signed(market_result['benchmark_return_pct'], 2, '%')} | "
            f"{market_result['regime']} | {market_result['evidence_count']} | "
            f"{market_result['trigger_count']} |"
        )

    def ranking_section(title: str, entries: list[dict[str, Any]]) -> None:
        lines.extend([
            "", f"## {title}", "",
            "| 股 | 標籤 | 外資／投信（張） | R／excess | 分數 | 開獎連結 |",
            "|---|---|---:|---:|---:|---|",
        ])
        if not entries:
            lines.append("| — | 本格無合格股 | — | — | — | — |")
            return
        for row in entries:
            called = row["called_in_label"] or "—"
            score_txt = "n/a" if row["display_score"] is None else f"{row['display_score']:.2f}"
            lines.append(
                f"| {row['name']} {row['stock_id']} | {row['status']} | "
                f"{md_signed(row['foreign_lots'], 0)}／{md_signed(row['trust_lots'], 0)} | "
                f"{md_signed(row['adjusted_return_pct'], 2, '%')}／"
                f"{md_signed(row['excess_pct_points'], 2, 'pp')} | "
                f"{score_txt} | {called} |"
            )

    ranking_section("埋伏主榜", result["main_ranking"])
    ranking_section("已發動榜", result["expressed_ranking"])
    lines.extend([
        "",
        f"> ③ 全市場候選 {result['quadrant_34_candidate_counts']['flow_out']} 檔；"
        f"④ 全市場候選 {result['quadrant_34_candidate_counts']['divergence']} 檔。",
    ])
    ranking_section("③ 流出要避", result["flow_out_ranking"])
    ranking_section("④ 看戲別當佈局", result["divergence_ranking"])
    ranking_section("④ shadow top-k（不發布）", result["divergence_shadow_ranking"])
    if result["same_quadrant_cooldown"]:
        lines.extend([
            "",
            "## Same-quadrant cooldown",
            "",
            "| 股 | 原始名次 | 前次 call | 前次 verdict |",
            "|---|---:|---|---|",
        ])
        for row in result["same_quadrant_cooldown"]:
            previous = row["previous_published_call"]
            lines.append(
                f"| {row['name']} {row['stock_id']} | {row['original_rank']} | "
                f"{previous['call_id']}（{previous['selection_week_end_label']}） | "
                f"{previous.get('verdict') or '尚未開獎'} |"
            )

    lines.extend([
        "", "## Overflow 卡面小字區", "",
        "| 代號 | status pill | 原因 |",
        "|---|---|---|",
    ])
    if result["overflow_display"]:
        for row in result["overflow_display"]:
            lines.append(
                f"| {row['stock_id']} | {row['status_pill']} | {row['reason']} |"
            )
    else:
        lines.append("| — | — | 無 |")

    lines.extend([
        "", "## Overflow 完整明細", "",
        "| 股 | 原格 | 原因 | display score |",
        "|---|---|---|---:|",
    ])
    if result["overflow"]:
        for row in result["overflow"]:
            score_txt = "n/a" if row["display_score"] is None else f"{row['display_score']:.2f}"
            lines.append(
                f"| {row['name']} {row['stock_id']} | {row['display_bucket']} | "
                f"{overflow_markdown_reason(row)} | {score_txt} |"
            )
    else:
        lines.append("| — | — | 無 | — |")

    lines.extend([
        "", "## 退場名單", "",
        "| 股 | 退場規則 | 本週外資／投信 | 收盤／月線 |",
        "|---|---|---:|---:|",
    ])
    if result["exits"]:
        for row in result["exits"]:
            reason = "；".join(item["label"] for item in row["exit_reasons"])
            lines.append(
                f"| {row['name']} {row['stock_id']} | {reason} | "
                f"{md_signed(row['foreign_lots'], 0)}／{md_signed(row['trust_lots'], 0)} | "
                f"{md_signed(row['end_close'], 2)}／{md_signed(row['ma20'], 2)} |"
            )
    else:
        lines.append("| — | 無退場 | — | — |")

    unreadable_list = metadata.get("unreadable_cells") or []
    if unreadable_list:
        lines.extend([
            "", "## 讀不懂的格子明細", "",
            "| 檔案 | 日期 | 代號 | 欄位 | 原本的字 |",
            "|---|---|---|---|---|",
        ])
        for item in unreadable_list:
            raw_text = f"`{item.get('raw_value', '')}`"
            if item.get("superseded_by"):
                raw_text += f"（已由 {item['superseded_by']} 覆蓋）"
            lines.append(
                f"| {item.get('file', '')} | {item.get('date', '')} | "
                f"{item.get('stock_id', '')} | {item.get('field', '')} | {raw_text} |"
            )

    lines.extend([
        "", "## 誠實邊界", "",
        "- 法人資料只能證明官方淨買賣超，不能識別主動選股、ETF 配置、卡息或避險動機。",
        "- 完整逐檔 gate、日別買量、價量、月線、除權息與來源 URL 均在同目錄 `biaotai-scan.json`。",
        "- `called_in` 只建立開獎連結，不參與 eligibility、raw score 或續週判定。",
        "",
    ])
    return "\n".join(lines)


def parse_args() -> argparse.Namespace:
    repo_root = Path(__file__).resolve().parents[4]
    parser = argparse.ArgumentParser(description="誰先表態 v5 雙市場四格常設掃描器")
    parser.add_argument("--episode", type=parse_episode_ref, required=True, help="輸出 episode ref，例如 ep44")
    parser.add_argument("--week-start", type=parse_iso_date, required=True, help="法人週窗起日 YYYY-MM-DD")
    parser.add_argument("--week-end", type=parse_iso_date, required=True, help="法人週窗末日 YYYY-MM-DD")
    parser.add_argument("--price-start", type=parse_iso_date, required=True, help="週報酬基期交易日 YYYY-MM-DD")
    parser.add_argument(
        "--verified-closure-last-session", type=parse_iso_date,
        help="只由 run-slot 已驗上市與上櫃休市後傳入；選股仍用當週最後交易日收盤",
    )
    parser.add_argument(
        "--history",
        type=Path,
        default=Path(__file__).resolve().with_name("biaotai-history.json"),
        help="歷史榜單 JSON",
    )
    parser.add_argument(
        "--policy",
        type=Path,
        default=None,
        help="versioned/hash-bound 四格 policy JSON",
    )
    parser.add_argument(
        "--selection-policy",
        type=Path,
        default=DEFAULT_SELECTION_POLICY_PATH,
        help="versioned/hash-bound A2 selection/preflight policy JSON",
    )
    parser.add_argument(
        "--episode-registry",
        type=Path,
        default=DEFAULT_EPISODE_REGISTRY_PATH,
        help="canonical episode-registry.json；slot 不得用集數奇偶推測",
    )
    parser.add_argument(
        "--episode-types",
        type=Path,
        default=DEFAULT_EPISODE_TYPES_PATH,
        help="canonical episode-types.json",
    )
    parser.add_argument(
        "--selection-preflight",
        type=Path,
        help="second pass：套用 selected-prefix-preflight-v1 PASS receipt",
    )
    parser.add_argument(
        "--policy-ledger",
        type=Path,
        default=Path(__file__).resolve().with_name("biaotai-policy-ledger.jsonl"),
        help="每週事前 shadow/policy append-only ledger",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        help="預設 docs/self-media/podcast/ep<N>",
    )
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=repo_root / ".tmp" / "biaotai-cache",
        help="官方 JSON cache 目錄",
    )
    parser.add_argument(
        "--company-profile-replay",
        type=Path,
        help=(
            "歷史回放（操作者明選才生效）：綁定原 postclose intake 的 SHA 鏈，"
            "回放當時真的抓到的公司基本資料 master。普通現抓維持 exact-date gate。"
        ),
    )
    parser.add_argument(
        "--company-profile-replay-intake-sha256",
        help=(
            "回放必附：呼叫端事先鎖定的原 postclose intake sha256。"
            "鏈內自洽鎖不住『這是不是原本那份 intake』，頂層一定要先鎖 bytes。"
        ),
    )
    parser.add_argument("--app-calendar-sha256", help="caller-verified official calendar pin for app raw")
    parser.add_argument("--app-raw", action="store_true", help="G15 app raw material; no legacy finalization/history/issuance writes")
    parser.add_argument("--refresh", action="store_true", help="忽略 cache，重抓官方資料")
    parser.add_argument("--no-history-write", action="store_true", help="驗證用：不更新 history")
    parser.add_argument(
        "--no-policy-ledger-write",
        action="store_true",
        help="驗證用：不 append policy ledger",
    )
    return parser.parse_args()


def _compute_avg_daily_volume_lots(week_price_rows: list[tuple[Any, dict[str, Any]]], trading_days_count: int) -> float:
    return sum(shares_to_lots_exact(float(row["shares"])) for _, row in week_price_rows) / trading_days_count


def main() -> int:
    args = parse_args()
    if args.episode <= 0:
        raise DataAbort("episode 必須是正整數")
    if (args.company_profile_replay is None) != (
        args.company_profile_replay_intake_sha256 is None
    ):
        raise DataAbort(
            "--company-profile-replay 與 --company-profile-replay-intake-sha256 "
            "必須成對給定：回放入口不收沒有事先鎖定 bytes 的 intake，"
            "也不收沒有 intake 的孤兒 SHA"
        )
    if not (args.price_start < args.week_start <= args.week_end):
        raise DataAbort("日期必須滿足 price-start < week-start <= week-end")
    if args.week_end.weekday() != 4:
        raise DataAbort("--week-end 是 selection_slot_date，必須是 calendar Friday")
    output_dir = args.output_dir or Path(__file__).resolve().parent.parent / f"ep{args.episode}"
    app_route_ref = None
    app_calendar_ref = None
    if args.app_raw:
        canonical_output = Path(__file__).resolve().parent.parent / f"ep{args.episode}"
        if output_dir.resolve() != canonical_output or canonical_output.is_symlink():
            raise DataAbort("app raw output must be the canonical nonsymlink episode directory")
        if args.selection_preflight is not None:
            raise DataAbort("app raw does not accept legacy selection preflight")
        route_file = Path(__file__).resolve().parent / "lib/friday-release-route.mjs"
        node = os.environ.get("PODCAST_NODE_BIN", "node")
        checked = subprocess.run([node, str(route_file), "--check", f"ep{args.episode}"], capture_output=True, text=True)
        if checked.returncode != 0:
            raise DataAbort("app route rejected: " + checked.stderr.strip())
        route = json.loads(checked.stdout)
        if not route or route.get("route") != "app-owner-ruled" or route.get("air_date") != args.week_end.isoformat():
            raise DataAbort("app route / scan episode or date mismatch")
        route_path = Path(__file__).resolve().parent.parent / f"ep{args.episode}/friday-release-route.json"
        raw = route_path.read_bytes()
        app_route_ref = {"path": f"ep{args.episode}/friday-release-route.json", "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)}
        calendar_rel = f"ep{args.episode}/research-mainline-trading-calendar-{args.week_end.isoformat()}.json"
        calendar_raw = (Path(__file__).resolve().parent.parent / calendar_rel).read_bytes()
        calendar_sha = hashlib.sha256(calendar_raw).hexdigest()
        if calendar_sha != args.app_calendar_sha256:
            raise DataAbort("app official calendar SHA mismatch")
        app_calendar_ref = {"path": calendar_rel, "sha256": calendar_sha, "bytes": len(calendar_raw)}
        args.no_history_write = args.no_policy_ledger_write = True
        if (output_dir / "biaotai-raw-scan.json").exists():
            checked = subprocess.run([node, str(route_file), "--raw-check", f"ep{args.episode}"], capture_output=True, text=True)
            if checked.returncode != 0:
                raise DataAbort("existing app raw rejected: " + checked.stderr.strip())
            print("[REUSED] exact app raw scan; no refetch / no ledger write")
            return 0
    policy_path = (args.policy or policy_path_for_episode(args.episode)).resolve()
    policy, policy_sha256 = load_policy(policy_path)
    if not args.app_raw:
        validate_seat_policy_adoption(policy, args.episode, args.week_end)
    q234_policy_sha256 = policy_sha256 if policy["policy_version"] == R065_POLICY_VERSION else None
    selection_policy_path = args.selection_policy.resolve()
    selection_policy, selection_policy_sha256 = load_selection_policy(
        selection_policy_path
    )
    effective_rule_version = selection_rule_version(selection_policy)
    episode_contract = load_episode_contract_snapshot(
        episode=args.episode,
        selection_slot_date=args.week_end,
        registry_path=args.episode_registry.resolve(),
        types_path=args.episode_types.resolve(),
    )
    validation_exclusion = None if args.app_raw else owner_override_exclusion_snapshot(
        episode=args.episode,
        selection_policy=selection_policy,
    )
    experiment_required = False if args.app_raw else selection_experiment_required(
        episode=args.episode,
        episode_contract=episode_contract,
        selection_policy=selection_policy,
    )
    policy_ledger_path = args.policy_ledger.resolve()
    podcast_dir = Path(__file__).resolve().parent.parent
    if args.app_raw:
        # Raw evidence has no legacy selection/cooldown authority. R075 app
        # publications intentionally do not produce biaotai-scan.json, so they
        # must not pass through its published-call provenance loader.
        q2_continuation_stock_ids = set()
    else:
        published_calls, published_call_input_hashes = load_published_call_ledger(
            podcast_dir,
            selection_week_end=args.week_end,
        )
        q2_entry_baseline = latest_prior_published_q2_baseline(
            published_calls,
            selection_week_end=args.week_end,
        )
        q2_entry_baseline = q2_entry_baseline_for_ledger_week(
            policy_ledger_path, args.week_end, q2_entry_baseline
        )
        q2_continuation_stock_ids = set(q2_entry_baseline["public_q2_stock_ids"])
    q2_review_eligible = q2_entry_policy_review_eligible(args.episode)
    fetcher = OfficialFetcher(args.cache_dir.resolve(), refresh=args.refresh)
    history_path = args.history.resolve()
    history = load_history(history_path, rule_version=effective_rule_version)

    required_price_dates = {args.price_start}
    price_history, market_calendar = fetch_price_history(
        fetcher, args.week_end, required_price_dates,
        verified_closure_last_session=args.verified_closure_last_session,
    )
    market_as_of_date = date.fromisoformat(market_calendar["market_as_of_date"])
    trading_days = [
        day for day in price_history
        if args.week_start <= day <= market_as_of_date
    ]
    if not trading_days or trading_days[-1] != market_as_of_date:
        raise DataAbort(f"法人窗未涵蓋 market as-of {date_label(market_as_of_date)}")

    # 完整交易週驗證（2026-07-26 新增）。原本只驗「起 < 迄」與末日存在，
    # 所以打錯參數餵一個三日窗也能跑完，還會產出自稱「本週」的法人累計與排名——
    # 聽眾看到的「一週雙買」其實只有三天。這裡驗「窗必須蓋滿它所屬那個 ISO 週的所有交易日」。
    iso_week = args.week_end.isocalendar()[:2]
    same_week_days = [d for d in price_history if d.isocalendar()[:2] == iso_week]
    if args.week_start.isocalendar()[:2] != iso_week:
        raise DataAbort(
            f"法人窗跨週：起日 {date_label(args.week_start)} 與末日 {date_label(args.week_end)} 不在同一 ISO 週"
        )
    missing_days = [d for d in same_week_days if not (args.week_start <= d <= args.week_end)]
    if missing_days:
        raise DataAbort(
            "法人窗不是完整交易週："
            f"{date_label(args.week_start)}~{date_label(args.week_end)} 漏掉同週的 "
            + "、".join(date_label(d) for d in missing_days)
            + "。餵不完整的窗會產出自稱「本週」但其實只有部分天數的法人累計。"
        )
    unreadable_cells: list[dict[str, Any]] = []
    for day in sorted(price_history):
        for market in ("上市", "上櫃"):
            for p_row in price_history[day][market].values():
                for cell in p_row.get("unreadable_cells") or ():
                    unreadable_cells.append(cell)
    flow_by_day = {day: fetch_flow_day(fetcher, day, unreadable=unreadable_cells) for day in trading_days}
    benchmarks = fetch_benchmarks(fetcher, args.price_start, market_as_of_date)
    company_profile_replay = None
    if args.company_profile_replay is not None:
        company_profile_replay = load_company_profile_replay(
            args.company_profile_replay,
            episode=args.episode,
            selection_slot_date=args.week_end,
            market_as_of_date=market_as_of_date,
            trading_sessions=list(price_history),
            expected_intake_sha256=args.company_profile_replay_intake_sha256,
        )
    companies = fetch_company_maps(
        fetcher, market_as_of_date, replay=company_profile_replay
    )
    company_profile_source_sha256 = company_profile_source_identity_sha256(
        market_as_of_date=market_as_of_date, replay=company_profile_replay
    )
    # 公司行動的取數範圍必須覆蓋所有下游指標中最長的回看窗，不是觀察窗。
    # MA20 是目前最長的（20 個交易日）；未來加 ma60／布林／RSI 要同步改 MAX_LOOKBACK_DAYS，
    # 否則會重演 2026-07-26 那次上櫃 178 檔漏還原。
    price_days_desc = sorted(price_history)
    action_start = price_days_desc[-MAX_LOOKBACK_DAYS] if len(price_days_desc) >= MAX_LOOKBACK_DAYS else price_days_desc[0]
    listed_events, tpex_events, action_coverage = fetch_corporate_actions(
        fetcher, action_start, market_as_of_date
    )
    unreadable_cells.extend(action_coverage.get("unreadable_cells", []))
    unverified_action_stocks = set(action_coverage.get("unverified_stocks", []))

    previous_week = latest_history_week(history, args.week_end)
    previous_signals = {
        row["stock_id"]: row
        for row in (previous_week or {}).get("signals", [])
        if row.get("trigger") and not row.get("exited")
    }

    end_prices = price_history[market_as_of_date]
    start_prices = price_history[args.price_start]
    evidence: list[dict[str, Any]] = []
    market_summary = {
        market: {
            "benchmark_start": rounded(benchmarks[market]["start"], 2),
            "benchmark_end": rounded(benchmarks[market]["end"], 2),
            "benchmark_return_pct": rounded(benchmarks[market]["return_pct"], 6),
            "regime": "修正週" if benchmarks[market]["return_pct"] < -3 else "正常週",
            "regime_rule": "對應市場基準週跌幅 < -3%",
            "evidence_count": 0,
            "trigger_count": 0,
        }
        for market in ("上市", "上櫃")
    }

    # 被排除的非普通股要留紀錄：靜默剔除等於「我們宣稱掃了全市場」但沒說掃了什麼
    excluded_non_ordinary: list[dict[str, Any]] = []
    for market in ("上市", "上櫃"):
        unreadable_price_stock_ids = {
            sid
            for day in price_history
            for sid, prow in price_history[day][market].items()
            if prow.get("price_verified") is False
        }
        stock_ids = sorted(set(end_prices[market]) | unreadable_price_stock_ids)
        for stock_id in stock_ids:
            end_row = end_prices[market].get(stock_id)
            start_row = start_prices[market].get(stock_id)
            has_unreadable_price = stock_id in unreadable_price_stock_ids
            if not has_unreadable_price and (
                not start_row
                or start_row.get("close") is None
                or not end_row
                or end_row.get("close") is None
            ):
                continue
            company = companies[market].get(stock_id, {})
            # 母體只收普通股。四碼字形擋不掉 TDR（91xx 也是四碼），要看官方產業別。
            if not is_ordinary_share(stock_id, company):
                excluded_non_ordinary.append({
                    "stock_id": stock_id,
                    "market": market,
                    "name": company.get("name", ""),
                    "industry_code": company.get("industry_code", ""),
                    "reason": "存託憑證" if company.get("industry_code") == DEPOSITARY_RECEIPT_INDUSTRY else "查無官方公司基本資料",
                })
                continue
            issued_shares_value = company.get("issued_common_shares")
            if (
                isinstance(issued_shares_value, bool)
                or not isinstance(issued_shares_value, (int, float))
                or not math.isfinite(float(issued_shares_value))
                or float(issued_shares_value) <= 0
            ):
                raise DataAbort(
                    f"{market} {stock_id} 專屬股數欄位缺值／非正數；"
                    "不得以實收資本額÷面額或 0 代替"
                )
            issued_shares_value = float(issued_shares_value)
            industry_code = company.get("industry_code") or "unknown"
            industry = INDUSTRY_NAMES.get(industry_code, f"產業代碼 {industry_code}")

            daily_flows = []
            foreign_values: list[float] = []
            trust_values: list[float] = []
            daily_foreign: list[float | None] = []
            daily_trust: list[float | None] = []
            week_price_rows = []
            stock_flow_verified = True
            for day in trading_days:
                price_row = price_history[day][market].get(stock_id)
                daily_flow = institutional_flow_observation(
                    day=day,
                    market=market,
                    stock_id=stock_id,
                    market_rows=flow_by_day[day][market],
                )
                if daily_flow.get("flow_verified") is False:
                    stock_flow_verified = False
                    daily_foreign.append(None)
                    daily_trust.append(None)
                else:
                    f_val = float(daily_flow["foreign_lots"])
                    t_val = float(daily_flow["trust_lots"])
                    foreign_values.append(f_val)
                    trust_values.append(t_val)
                    daily_foreign.append(f_val)
                    daily_trust.append(t_val)
                daily_flows.append(daily_flow)
                if price_row:
                    week_price_rows.append((day, price_row))

            if stock_flow_verified:
                # 掃描榜以這裡的外資與投信小數張為準，排除外資自營。埋伏週表另含外資自營並取整張。
                foreign_lots: float | None = sum(foreign_values)
                trust_lots: float | None = sum(trust_values)
                total_buy_lots: float | None = foreign_lots + trust_lots
                recent2_foreign: float | None = sum(foreign_values[-2:])
                recent2_trust: float | None = sum(trust_values[-2:])
            else:
                foreign_lots = trust_lots = total_buy_lots = None
                recent2_foreign = recent2_trust = None
            price_window_verified = all(
                price_history[day][market][stock_id].get("price_verified", True)
                for day in price_history
                if stock_id in price_history[day][market]
            )
            volume_verified = bool(week_price_rows) and price_window_verified and all(
                row.get("price_verified", True)
                and row.get("shares") is not None
                and row.get("turnover") is not None
                for _, row in week_price_rows
            )
            if volume_verified:
                avg_daily_volume_lots: float | None = _compute_avg_daily_volume_lots(week_price_rows, len(trading_days))
                avg_daily_turnover: float | None = sum(
                    float(row["turnover"]) for _, row in week_price_rows
                ) / len(trading_days)
            else:
                avg_daily_volume_lots = avg_daily_turnover = None
            q = (
                min(foreign_lots / avg_daily_volume_lots, trust_lots / avg_daily_volume_lots)
                if stock_flow_verified and avg_daily_volume_lots is not None and avg_daily_volume_lots > 0
                else None
            )

            stock_action_data_ok = stock_id not in unverified_action_stocks
            corporate_actions: list[dict[str, Any]] = []
            corporate_action_verified = stock_action_data_ok and (
                market == "上市"
                or bool(action_coverage.get("tpex_covers_window"))
            )
            if market == "上市":
                corporate_actions.extend(return_window_events(
                    listed_events.get(stock_id, []), args.price_start, market_as_of_date
                ))
            else:
                corporate_actions.extend(return_window_events(
                    tpex_events.get(stock_id, []), args.price_start, market_as_of_date
                ))

            start_close: float | None = (
                float(start_row["close"])
                if start_row and start_row.get("close") is not None
                else None
            )
            end_close: float | None = (
                float(end_row["close"])
                if end_row and end_row.get("close") is not None
                else None
            )
            raw_return: float | None = (
                (end_close / start_close - 1) * 100
                if start_close is not None and end_close is not None
                else None
            )
            benchmark_return = float(benchmarks[market]["return_pct"])
            if stock_action_data_ok and start_close is not None and end_close is not None:
                adjusted_return: float | None = adjusted_total_return_pct(
                    start_close, end_close, corporate_actions
                )
                alpha: float | None = adjusted_return - benchmark_return
            else:
                adjusted_return = None
                alpha = None
            regime = market_summary[market]["regime"]

            liquidity_pass = avg_daily_turnover is not None and avg_daily_turnover >= 50_000_000
            price_floor_pass = end_close is not None and end_close >= 5
            if not stock_action_data_ok or alpha is None or adjusted_return is None or raw_return is None:
                price_gate_pass = False
                price_gate_detail = (
                    "price_unreadable" if raw_return is None else "corporate_action_unreadable"
                )
            elif regime == "修正週":
                threshold = -6.0 if market == "上櫃" else -2.0
                price_gate_pass = alpha > threshold
                price_gate_detail = f"excess>{threshold:+.0f}pp"
            else:
                price_gate_pass, price_gate_detail = normal_week_price_gate(
                    raw_return_pct=raw_return,
                    adjusted_return_pct=adjusted_return,
                    corporate_action_present=bool(corporate_actions),
                    excess_pct_points=alpha,
                )

            entry_class = (
                SignalEntryClass.CONTINUATION
                if stock_id in q2_continuation_stock_ids
                else SignalEntryClass.NEW
            )
            quadrant_12 = evaluate_quadrants_1_2(
                foreign_lots=foreign_lots,
                trust_lots=trust_lots,
                recent2_foreign_lots=recent2_foreign,
                recent2_trust_lots=recent2_trust,
                q=q,
                raw_return_pct=raw_return,
                end_close=end_close,
                issued_shares=issued_shares_value,
                liquidity_pass=liquidity_pass,
                price_floor_pass=price_floor_pass,
                corporate_action_verified=corporate_action_verified,
                regime_price_gate_pass=price_gate_pass,
                policy=policy,
                entry_class=entry_class,
                adjusted_return_pct=adjusted_return,
                corporate_action_present=bool(corporate_actions),
                selection_policy=selection_policy,
                flow_verified=stock_flow_verified,
            )
            base_trigger = bool(quadrant_12["trigger"])
            c_score: float | None = None if q is None else clamp(q / 0.25)
            a_score: float | None = None if alpha is None else clamp((alpha - 2.0) / 8.0)
            u_score: float | None = None if adjusted_return is None else clamp((8.0 - adjusted_return) / 8.0)
            m_score: float | None = None if adjusted_return is None else clamp(adjusted_return / 8.0)
            latent_score: float | None = (
                100 * c_score * a_score * u_score
                if c_score is not None and a_score is not None and u_score is not None
                else None
            )
            expressed_score: float | None = (
                100 * c_score * a_score * m_score
                if c_score is not None and a_score is not None and m_score is not None
                else None
            )
            if quadrant_12["price_stage"] == "q1":
                price_state = "latent"
                display_bucket = "latent"
            elif raw_return is None:
                price_state = "unknown"
                display_bucket = "expressed"
            else:
                price_state = "building" if raw_return <= 8 else "expressed"
                display_bucket = "expressed"
            raw_lane_score: float | None = latent_score if display_bucket == "latent" else expressed_score

            previous = previous_signals.get(stock_id)

            closes = [
                (day, price_history[day][market][stock_id]["close"])
                for day in price_history
                if stock_id in price_history[day][market]
                and price_history[day][market][stock_id].get("close") is not None
            ]
            closes = closes[-20:]
            # MA20 必須用除權息還原價（2026-07-25 修）。原本直接平均 raw close，
            # 若窗內有除息，除息前那幾天的價格含股息、月線被墊高 → 假跌破 → exit_4 誤殺。
            # 實證：遠東新 1402（7/14 除息 1.25）raw MA20 27.8625 但還原後 27.175，
            # 收盤 27.35 其實在月線上，卻被判破月線硬退。
            ma20_dividends: list[dict[str, Any]] = []
            window_labels = {date_label(day) for day, _ in closes}
            if market == "上市":
                # MI_INDEX 的 X 是「無比價」記號，不必然是除權息；6988 在停牌後
                # 恢復交易也會出現 X。上市公司行動改以官方 TWT48U 日期與金額為準。
                for ev in listed_events.get(stock_id, []):
                    if ev.get("date") in window_labels:
                        ma20_dividends.append({
                            "date": ev["date"],
                            "cash": float(ev["cash_dividend"]),
                            "stock_ratio": float(ev["stock_dividend_ratio"]),
                            "sub_ratio": float(ev["subscription_ratio"]),
                            "sub_price": float(ev["subscription_price"]),
                        })
            else:
                # 上櫃沒有 X 旗標（exdiv_marker 恆 False），改用 tpex_exright_prepost 的日期比對
                for ev in tpex_events.get(stock_id, []):
                    if ev.get("date") in window_labels:
                        ma20_dividends.append({
                            "date": ev["date"],
                            "cash": float(ev["cash_dividend"]),
                            "stock_ratio": float(ev["stock_dividend_ratio"]),
                            "sub_ratio": float(ev["subscription_ratio"]),
                            "sub_price": float(ev["subscription_price"]),
                        })
            # all([]) 是 vacuous truth：空陣列不等於「查過了沒有事件」。
            # 上櫃在來源覆蓋不到整個回看窗時，空陣列可能只是「沒查到」，必須輸出 unknown。
            # 2026-07-26 實測：EP40 有 178 檔上櫃處於這個狀態，卻全部宣稱 verified=true。
            amounts_known = stock_action_data_ok and all(x["cash"] is not None for x in ma20_dividends)
            if not stock_action_data_ok:
                ma20_adjust_verified: bool | None = None
            elif market == "上市":
                ma20_adjust_verified = amounts_known
            elif action_coverage.get("tpex_covers_window"):
                ma20_adjust_verified = amounts_known
            else:
                # 來源蓋不滿回看窗：有查到事件就照還原但標 unknown（可能還有沒查到的），
                # 完全沒查到更不能宣稱已驗。
                ma20_adjust_verified = None
            if stock_action_data_ok and price_window_verified and closes and len(closes) == 20:
                adjusted_closes = []
                # 台股除權息參考價（三類公司行動同一條公式）：
                #   (前一日收盤 − 現金股利 + 認購率 × 認購價) ÷ (1 + 配股率 + 認購率)
                # 三類都要，缺一類就會漏還原一整群股票（2026-07-26 逐項實證）：
                #   除息   環球晶 6488 現金 5.7
                #   除權   信驊 5274 現金 0、配股率 0.1 —— 只扣現金等於完全沒還原
                #   現金增資 進泰電子 3465 現金 0、配股率 0、認購率 0.198／認購價 30
                #            —— 前兩項都是 0，只看現金與配股會把整列丟掉
                # 多個事件由早到晚依序套用，不可把現金加總後一次扣。
                later_events = sorted(ma20_dividends, key=lambda x: x["date"])
                for day, value in closes:
                    label = date_label(day)
                    adjusted = value
                    for ev in later_events:
                        if ev["date"] <= label:
                            continue
                        cash = float(ev["cash"])
                        stock_ratio = float(ev["stock_ratio"])
                        sub_ratio = float(ev["sub_ratio"])
                        sub_price = float(ev["sub_price"])
                        adjusted = (adjusted - cash + sub_ratio * sub_price) / (
                            1.0 + stock_ratio + sub_ratio
                        )
                    adjusted_closes.append(adjusted)
                ma20 = sum(adjusted_closes) / 20
            else:
                ma20 = None
                # 沒算出 MA20 就不能宣稱「還原驗過」——那是對一個不存在的指標背書。
                # 2026-07-31 實測：欣新網 2949 收盤不足 20 日、ma20=None，
                # 卻仍輸出 ma20_adjust_verified=true，被 check-ma20-coverage 抓到
                # 「月線高估 0.00 元」（因為根本沒有月線）。verified 必須綁到指標真的算出來。
                ma20_adjust_verified = None
            week_high: float | None = (
                max(
                    (val for _, row in week_price_rows if (val := (row.get("high") if row.get("high") is not None else row.get("close"))) is not None),
                    default=end_close,
                )
                if price_window_verified
                else None
            )

            stock_data_incomplete = (
                not stock_flow_verified
                or not stock_action_data_ok
                or not volume_verified
                or not price_window_verified
                or start_close is None
                or end_close is None
            )
            previous_streak = int((previous or {}).get("trigger_streak_weeks", 0))
            attempted_streak = previous_streak + 1 if previous else 1
            no_new_week_high = bool(
                previous
                and week_high is not None
                and previous.get("week_high") is not None
                and week_high <= float(previous["week_high"])
            )
            exit_reasons: list[dict[str, str]] = []
            if previous and not stock_data_incomplete:
                if not (
                    quadrant_12["weekly_dual_buy"]
                    and quadrant_12["authoritative_price_stage_gate_pass"]
                    and quadrant_12["q_at_least_0_02"]
                    and quadrant_12["recent2_both_positive"]
                ):
                    exit_reasons.append({
                        "rule": "exit_1_signal_reversed_or_failed",
                        "label": "外資投信雙買訊號翻轉／失效",
                    })
                if (
                    previous.get("price_state") == "expressed"
                    and price_state == "latent"
                    and previous.get("end_close") is not None
                    and end_close < float(previous["end_close"])
                ):
                    exit_reasons.append({
                        "rule": "exit_2_expressed_back_to_latent",
                        "label": "已發動跌回埋伏格（表態失敗）",
                    })
                if attempted_streak >= 4 and no_new_week_high:
                    exit_reasons.append({
                        "rule": "exit_3_week4_no_new_high",
                        "label": "第4週仍未創高",
                    })
                if ma20 is not None and end_close is not None and end_close < ma20:
                    if ma20_adjust_verified is False or ma20_adjust_verified is None:
                        # 月線的除權息還原沒驗過就不准硬退：未還原的月線偏高，
                        # 「破月線」可能是假的（EP40 實測 21 檔上櫃是這種假跌破，
                        # 信驊 5274 月線被高估 517 元）。改成浮出來讓人判，不靜默誤殺。
                        exit_reasons.append({
                            "rule": "exit_4_below_ma20_unverified",
                            "label": "疑破月線（除權息還原未驗證·需人工確認）",
                            "needs_adjudication": True,
                            "ma20_adjust_verified": ma20_adjust_verified,
                        })
                    else:
                        exit_reasons.append({
                            "rule": "exit_4_below_ma20",
                            "label": "破月線硬退",
                        })
                if not base_trigger and not exit_reasons:
                    exit_reasons.append({
                        "rule": "exit_1_signal_reversed_or_failed",
                        "label": "入榜訊號失效",
                    })

            exited = bool(exit_reasons)
            trigger = base_trigger and not exited
            previous_total_buy = (
                float(previous["total_buy_lots"])
                if previous and previous.get("total_buy_lots") is not None
                else None
            )
            buy_decay = bool(
                previous
                and total_buy_lots is not None
                and previous_total_buy is not None
                and previous_total_buy > 0
                and total_buy_lots < previous_total_buy * 0.5
            )
            week3_no_high_decay = bool(previous and attempted_streak >= 3 and no_new_week_high)
            if stock_data_incomplete:
                status_label = "資料不全"
            elif trigger and previous and (buy_decay or week3_no_high_decay):
                status_label = "續訊號・衰退"
            elif trigger and previous:
                status_label = f"續訊號・第 {min(attempted_streak, 3)} 週"
            elif trigger:
                status_label = "新訊號"
            elif exited:
                status_label = "退場"
            else:
                status_label = "未觸發"

            display_weeks = min(attempted_streak, 3) if previous else 1
            display_score: float | None = (
                raw_lane_score * (0.85 ** (display_weeks - 1))
                if raw_lane_score is not None
                else None
            )
            prior_calls = called_entries(history, stock_id)
            latest_call = max(prior_calls, key=lambda item: int(item.get("episode", 0)), default=None)
            called_in_status = "已點名開獎" if latest_call else None
            chase_warning = bool(
                latest_call and price_state == "expressed" and alpha is not None and alpha > 15
            )
            called_in_label = None
            if latest_call and adjusted_return is not None:
                realized = " 兌現" if chase_warning else ""
                warning = "・已表態完・追高別上" if chase_warning else ""
                called_in_label = (
                    f"EP{latest_call.get('episode')} 已點名開獎・本週 "
                    f"{adjusted_return:+.1f}%{realized}{warning}"
                )
            last_day_fading = bool(
                stock_flow_verified and (foreign_values[-1] < 0 or trust_values[-1] < 0)
            )
            persistence = (
                min(
                    clamp(recent2_foreign / foreign_lots),
                    clamp(recent2_trust / trust_lots),
                )
                if foreign_lots is not None and trust_lots is not None and foreign_lots > 0 and trust_lots > 0
                else 0.0
            ) if stock_flow_verified else None
            quadrant_34 = evaluate_quadrants_3_4(
                foreign_lots=foreign_lots,
                trust_lots=trust_lots,
                recent2_foreign_lots=recent2_foreign,
                recent2_trust_lots=recent2_trust,
                issued_shares=issued_shares_value,
                raw_return_pct=raw_return,
                excess_pct_points=alpha,
                liquidity_pass=liquidity_pass,
                price_floor_pass=price_floor_pass,
                corporate_action_verified=corporate_action_verified,
                policy=policy,
                flow_verified=stock_flow_verified,
            )

            row = {
                "stock_id": stock_id,
                "name": company.get("name") or (end_row.get("name") if end_row else None) or stock_id,
                "market": market,
                "industry_code": industry_code,
                "industry": industry,
                "source_dates": {
                    "price_start": date_label(args.price_start),
                    "week_start": date_label(args.week_start),
                    "week_end": date_label(market_as_of_date),
                    "selection_slot_date": date_label(args.week_end),
                    "market_as_of_date": date_label(market_as_of_date),
                    "trading_days": [date_label(day) for day in trading_days],
                },
                "daily_institutional": daily_flows,
                "price": {
                    "start_close": rounded(start_close, 4),
                    "end_close": rounded(end_close, 4),
                    "week_high": rounded(week_high, 4),
                    "ma20": rounded(ma20, 4),
                    "ma20_basis": "除權息還原",
                    "ma20_dividends_in_window": ma20_dividends,
                    "ma20_adjust_verified": ma20_adjust_verified,
                    "ma20_dates": [date_label(day) for day, _ in closes],
                    "below_ma20": bool(ma20 is not None and end_close is not None and end_close < ma20),
                    "raw_return_pct": rounded(raw_return, 6),
                    "adjusted_return_pct": rounded(adjusted_return, 6),
                    "corporate_actions": corporate_actions,
                    "corporate_action_verified": corporate_action_verified,
                },
                "benchmark": {
                    "name": "加權價指數 FMTQIK" if market == "上市" else "櫃買價指數 tradingIndex",
                    "return_pct": rounded(benchmark_return, 6),
                    "regime": regime,
                },
                "metrics": {
                    "foreign_lots": rounded(foreign_lots, 3),
                    "trust_lots": rounded(trust_lots, 3),
                    "total_buy_lots": rounded(total_buy_lots, 3),
                    "foreign_streak_days": sign_streak(daily_foreign),
                    "trust_streak_days": sign_streak(daily_trust),
                    "recent2_foreign_lots": rounded(recent2_foreign, 3),
                    "recent2_trust_lots": rounded(recent2_trust, 3),
                    "avg_daily_volume_lots": rounded(avg_daily_volume_lots, 3),
                    "avg_daily_turnover_ntd": rounded(avg_daily_turnover, 0),
                    "issued_common_shares": rounded(issued_shares_value, 0),
                    "issued_common_shares_field": company.get(
                        "issued_common_shares_field"
                    ),
                    "weak_share_ratio": rounded(
                        quadrant_34["weak_share_ratio"], 9
                    ),
                    "weak_ntd": rounded(quadrant_12["weak_ntd"], 0),
                    "q_weaker_side_over_adv": rounded(q, 6),
                    "persistence": rounded(persistence, 6),
                    "raw_return_pct": rounded(raw_return, 6),
                    "adjusted_return_pct": rounded(adjusted_return, 6),
                    "excess_pct_points": rounded(alpha, 6),
                    "C": rounded(c_score, 6),
                    "A": rounded(a_score, 6),
                    "U": rounded(u_score, 6),
                    "M": rounded(m_score, 6),
                    "latent_score": rounded(latent_score, 4),
                    "expressed_score": rounded(expressed_score, 4),
                    "raw_lane_score": rounded(raw_lane_score, 4),
                    "display_score": rounded(display_score, 4),
                    "price_state": price_state,
                    "display_bucket": display_bucket,
                    "quadrant_34_ranking_score": rounded(
                        quadrant_34["ranking_score"], 6
                    ),
                    "quadrant_34_bucket": quadrant_34["bucket"],
                },
                "gates": {
                    "foreign_at_least_500": foreign_lots is not None and foreign_lots >= 500,
                    "trust_at_least_500": trust_lots is not None and trust_lots >= 500,
                    "flow_verified": stock_flow_verified,
                    "q_at_least_0_02": quadrant_12["q_at_least_0_02"],
                    "recent2_both_positive": quadrant_12["recent2_both_positive"],
                    "liquidity_at_least_50m": liquidity_pass,
                    "close_at_least_5": price_floor_pass,
                    "corporate_action_verified": corporate_action_verified,
                    "regime_price_gate": price_gate_pass,
                    "regime_price_gate_detail": price_gate_detail,
                    "quadrant_1_2": quadrant_12,
                    "base_trigger": base_trigger,
                    "quadrant_3_flow_out": quadrant_34["flow_out"],
                    "quadrant_4_divergence": quadrant_34["divergence"],
                },
                "history": {
                    "previous_week_end": (previous_week or {}).get("week_end"),
                    "previous_signal": previous,
                    "called_in": prior_calls,
                },
                "status": {
                    "trigger": trigger,
                    "label": status_label,
                    "trigger_streak_weeks": attempted_streak if trigger else 0,
                    "display_week_number": display_weeks if trigger else None,
                    "buy_decay_below_50pct": buy_decay,
                    "week3_no_new_high_decay": week3_no_high_decay,
                    "previous_total_buy_lots": rounded(previous_total_buy, 3),
                    "last_day_fading": last_day_fading,
                    "called_in_status": called_in_status,
                    "called_in_label": called_in_label,
                    "chase_warning": "已表態完・追高別上" if chase_warning else None,
                    "exit_reasons": exit_reasons,
                },
            }
            evidence.append(row)
            market_summary[market]["evidence_count"] += 1
            if trigger:
                market_summary[market]["trigger_count"] += 1

    if args.app_raw:
        # Raw-first stops before selected-prefix/Q1 authority, experiment
        # issuance, finalization and all history/policy-ledger mutations.
        if not evidence:
            raise DataAbort("app raw requires nonempty official evidence")
        for row in evidence:
            # No published-call lineage was loaded. Price/flow facts remain
            # usable, but entry class and every derived trigger are unresolved.
            gate = row["gates"]["quadrant_1_2"]
            gate.update(entry_class="UNRESOLVED_APP_RAW", trigger=None,
                        q2_entry_gate=None, q2_entry_gate_pass=None,
                        authoritative_price_stage_gate_pass=None)
            row["gates"]["base_trigger"] = None
            preserved_label = "資料不全" if row["status"].get("label") == "資料不全" else "UNRESOLVED_APP_RAW"
            row["status"].update(trigger=None, label=preserved_label,
                                 trigger_streak_weeks=None, display_week_number=None,
                                 exit_reasons=None)
        raw_result = {
            "schema": "biaotai-app-raw/v1", "authority": "raw_material_only",
            "episode": args.episode, "selection_slot_date": args.week_end.isoformat(),
            "route_ref": app_route_ref, "calendar_ref": app_calendar_ref,
            "market_calendar": market_calendar, "evidence": evidence,
            "sources": sorted(fetcher.sources.values(), key=lambda item: item["cache"]),
            "metadata": {
                "episode": args.episode, "generated_at_asia_taipei": datetime.now(ZoneInfo("Asia/Taipei")).isoformat(),
                "week_start": date_label(args.week_start), "week_end": date_label(args.week_end),
                "price_start": date_label(args.price_start), "selection_slot_date": args.week_end.isoformat(),
                "market_as_of_date": market_as_of_date.isoformat(), "trading_days": [date_label(day) for day in trading_days],
                "corporate_action_coverage": action_coverage,
                "unreadable_cells_count": len(unreadable_cells),
                "unreadable_cells": unreadable_cells,
                "producer_sha256": sha256_file(Path(__file__).resolve()),
            },
            "policy": policy, "selection_policy": selection_policy,
            "validation": {"official_date_gate": "PASS", "dual_market_price": "PASS", "dual_market_institutional": "PASS",
                "target_year": args.week_end.year, "history_operation": "skipped", "policy_ledger_operation": "skipped",
                "published_call_provenance_operation": "skipped",
                "selection_trigger_authority": "UNRESOLVED_APP_RAW",
                "selected_prefix_preflight_gate": "NOT_APPLICABLE_APP_RAW", "ma20_sessions": 20,
                "unreadable_cells_count": len(unreadable_cells)},
            "company_profile_replay": company_profile_replay.witness if company_profile_replay else None,
        }
        encoded = json.dumps(raw_result, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        output_dir.mkdir(parents=True, exist_ok=True)
        target = output_dir.resolve() / "biaotai-raw-scan.json"
        with target.open("x", encoding="utf-8") as handle:
            handle.write(encoded)
        # Create-only completion receipt independently pins the exact output.
        # A crash between the two writes is held for review, never silently
        # re-fetched or overwritten by the next tick.
        completion = {"schema": "biaotai-app-raw-complete/v1", "episode": f"ep{args.episode}",
            "scan_ref": {"path": f"ep{args.episode}/biaotai-raw-scan.json", "sha256": hashlib.sha256(encoded.encode("utf-8")).hexdigest(), "bytes": len(encoded.encode("utf-8"))},
            "route_ref": app_route_ref, "calendar_ref": app_calendar_ref}
        with (output_dir.resolve() / "biaotai-raw-scan.complete.json").open("x", encoding="utf-8") as handle:
            json.dump(completion, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        print(f"[RAW_MATERIAL_ONLY] {date_label(args.week_end)} {target}")
        print(f"讀不懂的格子：{len(unreadable_cells)}")
        return 0

    selected, overflow, quadrant_12_audit = select_quadrants_1_2(
        evidence,
        selection_policy=selection_policy,
        public_policy=policy,
        expected_trading_days=[date_label(day) for day in trading_days],
    )

    quadrant_34_selected, quadrant_34_overflow, quadrant_34_audit = (
        select_quadrants_3_4(
            evidence,
            policy=policy,
            published_calls=published_calls,
            selection_week_end=args.week_end,
        )
    )
    overflow.extend(quadrant_34_overflow)

    ranked_rows_by_quadrant = {
        "q1": quadrant_12_audit["ranked_candidates"]["q1"],
        "q2": quadrant_12_audit["ranked_candidates"]["q2"],
        "q3": quadrant_34_audit["eligible_rankings"]["flow_out"],
        "q4": quadrant_34_audit["eligible_rankings"]["divergence"],
    }
    shadow_ranked_rows = quadrant_12_audit["q1_shadow_ranked_candidates"]
    provisional_rankings = {
        quadrant: [str(row["stock_id"]) for row in rows]
        for quadrant, rows in ranked_rows_by_quadrant.items()
    }
    shadow_ranked_stock_ids = [
        str(row["stock_id"]) for row in shadow_ranked_rows
    ]
    sector_context = quadrant_12_audit.get("sector_context")
    taxonomy_sha256 = (
        str(sector_context["taxonomy"]["sha256"])
        if isinstance(sector_context, dict)
        else None
    )
    sector_context_sha256 = (
        str(sector_context["context_sha256"])
        if isinstance(sector_context, dict)
        else None
    )
    selection_snapshot_components = selection_snapshot_payload(
        selection_slot_date=args.week_end.isoformat(),
        market_as_of_date=market_as_of_date.isoformat(),
        selection_policy_sha256=selection_policy_sha256,
        provisional_rankings=provisional_rankings,
        taxonomy_sha256=taxonomy_sha256,
        sector_context_sha256=sector_context_sha256,
        q234_policy_sha256=q234_policy_sha256,
    )
    selection_snapshot_sha256 = canonical_payload_sha256(
        selection_snapshot_components
    )
    experiment_issuance_contract = selection_experiment_issuance_contract(
        episode=args.episode,
        selection_slot_date=args.week_end,
        market_as_of_date=market_as_of_date,
        episode_contract_snapshot_sha256=episode_contract["snapshot_sha256"],
        market_calendar_snapshot_sha256=market_calendar["snapshot_sha256"],
        owner_override_exclusion=validation_exclusion,
    )
    experiment_issuance_contract_sha256 = canonical_payload_sha256(
        experiment_issuance_contract
    )
    experiment_snapshot_sha256 = selection_experiment_snapshot_sha256(
        selection_slot_date=args.week_end,
        market_as_of_date=market_as_of_date,
        selection_policy_sha256=selection_policy_sha256,
        episode_contract_snapshot_sha256=episode_contract["snapshot_sha256"],
        market_calendar_snapshot_sha256=market_calendar["snapshot_sha256"],
        owner_override_exclusion=validation_exclusion,
        live_ranked_stock_ids=provisional_rankings["q1"],
        shadow_ranked_stock_ids=shadow_ranked_stock_ids,
        issuance_contract=experiment_issuance_contract,
    )
    legacy_seat_rankings = None
    if q234_policy_sha256 is not None:
        legacy_seat_rankings = {
            "q2": [str(row["stock_id"]) for row in quadrant_12_audit["legacy_q2_ranked_candidates"]],
            "q3": [str(row["stock_id"]) for row in quadrant_34_audit["legacy_eligible_rankings"]["flow_out"]],
            "q4": [str(row["stock_id"]) for row in quadrant_34_audit["legacy_eligible_rankings"]["divergence"]],
        }
    materialized_preflight: dict[str, Any] | None = None
    if args.selection_preflight is not None:
        materialized_preflight, preflight_selected = (
            materialize_selected_prefix_receipt(
                args.selection_preflight.resolve(),
                ranked_rows=ranked_rows_by_quadrant,
                selection_slot_date=args.week_end,
                market_as_of_date=market_as_of_date,
                selection_policy_sha256=selection_policy_sha256,
                selection_policy_version=str(selection_policy["policy_version"]),
                q234_policy_sha256=q234_policy_sha256,
                episode_contract_snapshot_sha256=episode_contract["snapshot_sha256"],
                market_calendar_snapshot_sha256=market_calendar["snapshot_sha256"],
                owner_override_exclusion=validation_exclusion,
                shadow_ranked_rows=shadow_ranked_rows,
                experiment_required=experiment_required,
                experiment_snapshot_sha256=experiment_snapshot_sha256,
                experiment_issuance_contract=experiment_issuance_contract,
                taxonomy_sha256=taxonomy_sha256,
                sector_context_sha256=sector_context_sha256,
                company_profile_source_sha256=company_profile_source_sha256,
            )
        )
        selected = {
            "latent": preflight_selected["q1"],
            "expressed": preflight_selected["q2"],
        }
        quadrant_34_selected = {
            "flow_out": preflight_selected["q3"],
            "divergence": preflight_selected["q4"],
        }
        selected_ids = {
            str(row["stock_id"])
            for rows in preflight_selected.values()
            for row in rows
        }
        status_by_id = {
            str(item["stock_id"]): item["status"]
            for lane in materialized_preflight["quadrants"].values()
            for item in lane["resolved_prefix"]
        }
        overflow = materialize_preflight_overflow(
            initial_overflow=overflow,
            cooldown_exclusions=quadrant_34_audit["cooldown_exclusions"],
            ranked_rows_by_quadrant=ranked_rows_by_quadrant,
            selected_ids=selected_ids,
            status_by_id=status_by_id,
        )

    materialized_experiment = (
        materialized_preflight.get("selection_experiment")
        if materialized_preflight is not None
        else None
    )
    shadow_selected: list[dict[str, Any]] = []
    if isinstance(materialized_experiment, dict):
        shadow_by_id = {str(row["stock_id"]): row for row in shadow_ranked_rows}
        shadow_actual_ids = [
            str(value)
            for value in materialized_experiment["rosters"]["a1_shadow"][
                "actual_selected_stock_ids"
            ]
        ]
        shadow_selected = [shadow_by_id[stock_id] for stock_id in shadow_actual_ids]

    exits = []
    for row in evidence:
        if not row["status"]["exit_reasons"]:
            continue
        exits.append({
            "stock_id": row["stock_id"],
            "name": row["name"],
            "market": row["market"],
            "foreign_lots": row["metrics"]["foreign_lots"],
            "trust_lots": row["metrics"]["trust_lots"],
            "end_close": row["price"]["end_close"],
            "ma20": row["price"]["ma20"],
            "exit_reasons": row["status"]["exit_reasons"],
        })

    overflow_display = build_overflow_display(overflow)

    generated_at = datetime.now(ZoneInfo("Asia/Taipei")).isoformat(timespec="seconds")
    regression_checks: list[dict[str, Any]] = []
    if (
        args.episode == 38
        and args.week_start == date(2026, 7, 13)
        and args.week_end == date(2026, 7, 17)
        and args.price_start == date(2026, 7, 9)
    ):
        by_id = {row["stock_id"]: row for row in evidence}
        fixture_checks = (
            (
                "6505_expressed_called_in",
                "6505 trigger=true、display_bucket=expressed、已點名開獎並顯示追高別上",
                bool(
                    by_id.get("6505", {}).get("status", {}).get("trigger")
                    and by_id.get("6505", {}).get("metrics", {}).get("display_bucket") == "expressed"
                    and by_id.get("6505", {}).get("status", {}).get("called_in_status") == "已點名開獎"
                    and "已表態完・追高別上"
                    in (by_id.get("6505", {}).get("status", {}).get("called_in_label") or "")
                ),
            ),
            (
                "2892_latent_continuation_week2",
                "2892 trigger=true、display_bucket=latent、續訊號第2週",
                bool(
                    by_id.get("2892", {}).get("status", {}).get("trigger")
                    and by_id.get("2892", {}).get("metrics", {}).get("display_bucket") == "latent"
                    and by_id.get("2892", {}).get("status", {}).get("trigger_streak_weeks") == 2
                    and by_id.get("2892", {}).get("status", {}).get("label")
                    == "續訊號・第 2 週"
                ),
            ),
            (
                "2892_overflow_display_visible",
                "2892 位於最多3檔的 overflow_display，且只列代號、status pill、席次讓位",
                bool(
                    len(overflow_display) <= 3
                    and any(
                        row == {
                            "stock_id": "2892",
                            "status_pill": "續訊號・第 2 週",
                            "reason": "席次讓位",
                        }
                        for row in overflow_display
                    )
                ),
            ),
        )
        regression_checks = [
            {"id": check_id, "expected": expected, "result": "PASS" if passed else "FAIL"}
            for check_id, expected, passed in fixture_checks
        ]
        failures = [check["id"] for check in regression_checks if check["result"] != "PASS"]
        if failures:
            raise DataAbort(f"EP38 v2 regression failed：{', '.join(failures)}")

    history_input = {
        "called_in": history.get("called_in", {}),
        "weeks": [
            week for week in history.get("weeks", [])
            if str(week.get("week_end", "")) < args.week_end.isoformat()
        ],
    }
    input_hashes = {
        **{
            f"official:{name}": source["sha256"]
            for name, source in sorted(fetcher.sources.items())
        },
        **{
            f"published:{name}": digest
            for name, digest in sorted(published_call_input_hashes.items())
        },
        "history:prior_semantic_payload": canonical_payload_sha256(history_input),
        # Formal card provenance must bind the producer implementation, not only
        # the policy bytes. Otherwise unchanged policy/version plus changed
        # scanner code can silently publish a different roster.
        "producer:scan_biaotai.py": sha256_file(Path(__file__).resolve()),
    }
    pending_experiment = (
        {
            "contract_version": SELECTION_EXPERIMENT_CONTRACT_VERSION,
            "experiment_id": SELECTION_EXPERIMENT_ID,
            "phase": "PENDING",
            "required_for_paired_evaluation": True,
            "experiment_snapshot_sha256": experiment_snapshot_sha256,
            "issuance_contract": experiment_issuance_contract,
            "issuance_contract_sha256": experiment_issuance_contract_sha256,
            "roster_rankings": {
                "a2_live": provisional_rankings["q1"],
                "a1_shadow": shadow_ranked_stock_ids,
            },
        }
        if experiment_required
        else None
    )
    pending_source_hashes = {
        "selection_policy": selection_policy_sha256,
        "selection_snapshot": selection_snapshot_sha256,
        "episode_contract": episode_contract["snapshot_sha256"],
        "market_calendar": market_calendar["snapshot_sha256"],
        # Written on every run, live or replay, so the second pass always has
        # something to compare against instead of an absent key.
        COMPANY_PROFILE_SOURCE_HASH_KEY: company_profile_source_sha256,
    }
    if taxonomy_sha256 is not None and sector_context_sha256 is not None:
        pending_source_hashes.update({
            "sector_taxonomy": taxonomy_sha256,
            "sector_context": sector_context_sha256,
        })
    if experiment_required:
        pending_source_hashes.update({
            "experiment_snapshot": experiment_snapshot_sha256,
            "experiment_issuance_contract": (
                experiment_issuance_contract_sha256
            ),
        })
    selection_preflight = materialized_preflight or {
        "contract_version": "selected-prefix-preflight-v1",
        "gate": "PENDING",
        "selection_slot_date": args.week_end.isoformat(),
        "market_as_of_date": market_as_of_date.isoformat(),
        "as_of_date": market_as_of_date.isoformat(),
        "end_date_exclusive": (market_as_of_date + timedelta(days=1)).isoformat(),
        "receipt_path": "selection-preflight.json",
        "source_hashes": pending_source_hashes,
        "quadrants": {
            quadrant: {
                "capacity": int(selection_policy["public_capacity"][quadrant]),
                "resolved_prefix": [],
                "selected_stock_ids": [],
            }
            for quadrant in ("q1", "q2", "q3", "q4")
        },
    }
    selection_experiment = materialized_experiment or pending_experiment
    raw_pool_12 = {
        "q1": [
            row["stock_id"] for row in evidence
            if row["status"]["trigger"]
            and row["metrics"]["display_bucket"] == "latent"
        ],
        "q2": [
            row["stock_id"] for row in evidence
            if row["status"]["trigger"]
            and row["metrics"]["display_bucket"] == "expressed"
        ],
    }
    policy_week_record = {
        "schema_version": 1,
        "selection_week_start": args.week_start.isoformat(),
        "selection_week_start_label": date_label(args.week_start),
        "selection_week_end": args.week_end.isoformat(),
        "selection_week_end_label": date_label(args.week_end),
        "selection_slot_date": args.week_end.isoformat(),
        "market_as_of_date": market_as_of_date.isoformat(),
        "episode_contract": episode_contract,
        "market_calendar": market_calendar,
        "owner_override_exclusion": validation_exclusion,
        "price_start": args.price_start.isoformat(),
        "price_start_label": date_label(args.price_start),
        "episode": args.episode,
        "rule_version": effective_rule_version,
        "q2_entry_policy": Q2_ENTRY_POLICY,
        "q2_entry_baseline": q2_entry_baseline,
        "q2_entry_review_eligible": q2_review_eligible,
        "policy_version": policy["policy_version"],
        "policy_sha256": policy_sha256,
        "policy": policy,
        "selection_policy_version": selection_policy["policy_version"],
        "selection_policy_sha256": selection_policy_sha256,
        "selection_policy": selection_policy,
        "input_hashes": input_hashes,
        "raw_pool": {
            **raw_pool_12,
            "q3": [
                row["stock_id"]
                for row in quadrant_34_audit["raw_rankings"]["flow_out"]
            ],
            "q4": [
                row["stock_id"]
                for row in quadrant_34_audit["raw_rankings"]["divergence"]
            ],
        },
        "dedup_after_pool": {
            **raw_pool_12,
            "q3": [
                row["stock_id"]
                for row in quadrant_34_audit["eligible_rankings"]["flow_out"]
            ],
            "q4": [
                row["stock_id"]
                for row in quadrant_34_audit["eligible_rankings"]["divergence"]
            ],
        },
        "same_quadrant_cooldown": [
            {
                "stock_id": row["stock_id"],
                "quadrant": row["quadrant"],
                "original_rank": row["original_rank"],
                "previous_published_call": row["previous_published_call"],
            }
            for row in quadrant_34_audit["cooldown_exclusions"]
        ],
        "shadow_ranks": {
            (
                "q1_a2_stock_first"
                if is_a3_sector_first_policy(selection_policy)
                else "q1_a1_q_first"
            ): [
                {
                    "rank": row["shadow_rank"],
                    "stock_id": row["stock_id"],
                    "q_weaker_side_over_adv": row["q_weaker_side_over_adv"],
                }
                for row in quadrant_12_audit["q1_shadow_ranked_candidates"]
            ],
            "q4": [
                {
                    "rank": row["shadow_rank"],
                    "stock_id": row["stock_id"],
                    "ranking_score": row["ranking_score"],
                }
                for row in quadrant_34_audit["shadow_rankings"]["divergence"]
            ]
        },
        "public_ranks": {
            "q3": [row["stock_id"] for row in quadrant_34_selected["flow_out"]],
            "q4": [row["stock_id"] for row in quadrant_34_selected["divergence"]],
        },
        "selection_finalization_identity": {
            "contract_version": "selected-prefix-finalization-identity-v1",
            "selection_snapshot_sha256": selection_snapshot_sha256,
            "preflight_contract_version": selection_preflight.get(
                "contract_version"
            ),
            "preflight_gate": selection_preflight.get("gate"),
            "selected_stock_ids": {
                quadrant: list(
                    selection_preflight.get("quadrants", {})
                    .get(quadrant, {})
                    .get("selected_stock_ids", [])
                )
                for quadrant in ("q1", "q2", "q3", "q4")
            },
        },
        "data_gate": "PASS",
    }
    if sector_context is not None:
        policy_week_record["sector_context"] = sector_context
    if selection_experiment is not None:
        policy_week_record["selection_experiment"] = selection_experiment
    if q234_policy_sha256 is not None:
        policy_week_record["legacy_seat_rankings"] = legacy_seat_rankings
        policy_week_record["legacy_seat_comparison"] = (materialized_preflight or {}).get("legacy_seat_comparison")
    policy_ledger_operation = (
        "skipped"
        if args.no_policy_ledger_write
        else append_policy_week_record(
            policy_ledger_path, policy_week_record, podcast_dir=podcast_dir
        )
    )

    result = {
        "schema_version": 1,
        "policy": policy,
        "selection_policy": selection_policy,
        "selection_policy_hash": selection_policy_sha256,
        "episode_contract": episode_contract,
        "market_calendar": market_calendar,
        "owner_override_exclusion": validation_exclusion,
        "selection_snapshot_sha256": selection_snapshot_sha256,
        "provisional_rankings": provisional_rankings,
        "selection_preflight": selection_preflight,
        "selection_experiment": selection_experiment,
        "quadrant_semantics": {
            "q3": selection_policy["q3_semantics"],
        },
        "q2_entry_policy": Q2_ENTRY_POLICY,
        "q2_entry_baseline": q2_entry_baseline,
        "metadata": {
            "episode": args.episode,
            "rule_version": effective_rule_version,
            "rule_source": "docs/self-media/podcast/tools/scan_biaotai.py",
            "generated_at_asia_taipei": generated_at,
            "week_start": date_label(args.week_start),
            "week_end": date_label(args.week_end),
            "selection_week_end": args.week_end.isoformat(),
            "selection_slot_date": args.week_end.isoformat(),
            "market_as_of_date": market_as_of_date.isoformat(),
            "price_start": date_label(args.price_start),
            "week_start_zh": date_label_zh(args.week_start),
            "week_end_zh": date_label_zh(args.week_end),
            "market_as_of_date_label": date_label(market_as_of_date),
            "price_start_zh": date_label_zh(args.price_start),
            "trading_days": [date_label(day) for day in trading_days],
            # 母體排除紀錄：宣稱「全市場」就要說清楚排除了什麼、為什麼
            "excluded_non_ordinary_count": len(excluded_non_ordinary),
            "excluded_non_ordinary": excluded_non_ordinary,
            # 公司行動的取數範圍 vs 來源自身的覆蓋範圍。下游 gate（check-ma20-coverage）
            # 要靠這段判斷「空的除息陣列」是真的沒事件、還是來源根本沒蓋到。
            "max_lookback_days": MAX_LOOKBACK_DAYS,
            "corporate_action_coverage": action_coverage,
            "unreadable_cells_count": len(unreadable_cells),
            "unreadable_cells": unreadable_cells,
            "history_path": str(history_path),
            "history_previous_week_end": (previous_week or {}).get("week_end"),
            # repo-relative：寫絕對路徑會讓這份 tracked artifact 只在產生它的那台機器上有效
            # （CI 與 VM 都讀不到，而且沒有 gate 會發現）。身分靠下面的 sha256 保證，不靠路徑。
            "policy_path": _repo_relative_path(policy_path),
            "policy_version": policy["policy_version"],
            "policy_sha256": policy_sha256,
            "selection_policy_path": _repo_relative_path(selection_policy_path),
            "selection_policy_version": selection_policy["policy_version"],
            "selection_policy_sha256": selection_policy_sha256,
            "q2_entry_policy_version": Q2_ENTRY_POLICY_VERSION,
            "q2_entry_review_eligible": q2_review_eligible,
            "policy_ledger_path": str(policy_ledger_path),
        },
        "market_summary": market_summary,
        "main_ranking": selected["latent"],
        "q1_a1_shadow_ranking": quadrant_12_audit[
            "q1_shadow_ranked_candidates"
        ],
        "q1_a1_shadow_selected": shadow_selected,
        "expressed_ranking": selected["expressed"],
        "flow_out_ranking": quadrant_34_selected["flow_out"],
        "divergence_ranking": quadrant_34_selected["divergence"],
        "divergence_shadow_ranking": quadrant_34_audit["shadow_rankings"][
            "divergence"
        ],
        "q4_disclosure": quadrant_34_audit["q4_disclosure"],
        "quadrant_34_candidate_counts": quadrant_34_audit[
            "raw_candidate_counts"
        ],
        "quadrant_34_public_eligible_counts": quadrant_34_audit[
            "public_eligible_counts"
        ],
        "quadrant_34_raw_rankings": quadrant_34_audit["raw_rankings"],
        "same_quadrant_cooldown": quadrant_34_audit["cooldown_exclusions"],
        "overflow_display": overflow_display,
        "overflow": overflow,
        "exits": exits,
        "evidence": evidence,
        "sources": sorted(fetcher.sources.values(), key=lambda item: item["cache"]),
        "company_profile_replay": (
            company_profile_replay.witness if company_profile_replay else None
        ),
        "validation": {
            "official_date_gate": "PASS",
            # official_date_gate covers the price/flow/benchmark endpoints, which are
            # always fetched live on the exact target session.  The company master is
            # a separate axis: state its mode explicitly so a downstream formal gate
            # can refuse to treat a replay as a live same-day source.
            "company_profile_source_mode": (
                "replay_pinned_intake" if company_profile_replay else "live_exact_as_of"
            ),
            "company_profile_source_identity_sha256": company_profile_source_sha256,
            "target_year": args.week_end.year,
            "dual_market_price": "PASS",
            "dual_market_institutional": "PASS",
            "ma20_sessions": 20,
            "history_operation": "skipped" if args.no_history_write else "upsert",
            "policy_ledger_operation": policy_ledger_operation,
            "policy_hash_gate": "PASS",
            "selection_policy_hash_gate": "PASS",
            "selected_prefix_preflight_gate": selection_preflight["gate"],
            "selection_experiment_gate_a2": (
                selection_experiment.get("gate_a2")
                if isinstance(selection_experiment, dict)
                else None
            ),
            "selection_experiment_gate_a1": (
                selection_experiment.get("gate_a1")
                if isinstance(selection_experiment, dict)
                else None
            ),
            "q2_entry_policy_gate": "PASS",
            "q2_entry_baseline_hash_gate": "PASS",
            "issued_common_shares_gate": "PASS",
            "unreadable_cells_count": len(unreadable_cells),
            "regression_fixture": "EP38-v2" if regression_checks else None,
            "regression_checks": regression_checks,
        },
    }
    if q234_policy_sha256 is not None:
        result["selection_snapshot_components"] = selection_snapshot_components
        result["legacy_seat_rankings"] = legacy_seat_rankings
        if materialized_preflight is not None:
            result["legacy_seat_comparison"] = materialized_preflight.get("legacy_seat_comparison")
    if sector_context is not None:
        result.update({
            "selection_snapshot_components": selection_snapshot_components,
            "sector_context": sector_context,
            "q1_shadow_policy_version": quadrant_12_audit[
                "q1_shadow_policy_version"
            ],
            "q1_shadow_ranking": quadrant_12_audit[
                "q1_shadow_ranked_candidates"
            ],
            "q1_a1_shadow_ranking": [],
            "q1_a2_shadow_ranking": quadrant_12_audit[
                "q1_shadow_ranked_candidates"
            ],
        })

    output_json = output_dir.resolve() / "biaotai-scan.json"
    output_markdown = output_dir.resolve() / "biaotai-scan.md"
    atomic_write_json(output_json, result)
    atomic_write_text(output_markdown, build_markdown(result))

    if not args.no_history_write:
        signal_rows = []
        for row in evidence:
            if not row["gates"]["base_trigger"] and not row["status"]["exit_reasons"]:
                continue
            signal_rows.append({
                "stock_id": row["stock_id"],
                "name": row["name"],
                "market": row["market"],
                "industry_code": row["industry_code"],
                "entry_class": row["gates"]["quadrant_1_2"]["entry_class"],
                "trigger": row["status"]["trigger"],
                "exited": bool(row["status"]["exit_reasons"]),
                "exit_reasons": row["status"]["exit_reasons"],
                "foreign_lots": row["metrics"]["foreign_lots"],
                "trust_lots": row["metrics"]["trust_lots"],
                "total_buy_lots": row["metrics"]["total_buy_lots"],
                "adjusted_return_pct": row["metrics"]["adjusted_return_pct"],
                "excess_pct_points": row["metrics"]["excess_pct_points"],
                "price_state": row["metrics"]["price_state"],
                "display_bucket": row["metrics"]["display_bucket"],
                "raw_lane_score": row["metrics"]["raw_lane_score"],
                "display_score": row["metrics"]["display_score"],
                "status_label": row["status"]["label"],
                "trigger_streak_weeks": row["status"]["trigger_streak_weeks"],
                "week_high": row["price"]["week_high"],
                "end_close": row["price"]["end_close"],
                "ma20": row["price"]["ma20"],
                "called_in_status": row["status"]["called_in_status"],
                "called_in_label": row["status"]["called_in_label"],
            })
        week_record = {
            "episode": args.episode,
            "rule_version": effective_rule_version,
            "q2_entry_policy": Q2_ENTRY_POLICY,
            "q2_entry_baseline": q2_entry_baseline,
            "q2_entry_review_eligible": q2_review_eligible,
            "policy_version": policy["policy_version"],
            "policy_sha256": policy_sha256,
            "week_start": args.week_start.isoformat(),
            "week_start_label": date_label(args.week_start),
            "week_end": args.week_end.isoformat(),
            "week_end_label": date_label(args.week_end),
            "price_start": args.price_start.isoformat(),
            "price_start_label": date_label(args.price_start),
            "generated_at_asia_taipei": generated_at,
            "main_ranking": [row["stock_id"] for row in selected["latent"]],
            "expressed_ranking": [row["stock_id"] for row in selected["expressed"]],
            "flow_out_ranking": [
                row["stock_id"] for row in quadrant_34_selected["flow_out"]
            ],
            "divergence_ranking": [
                row["stock_id"] for row in quadrant_34_selected["divergence"]
            ],
            "divergence_shadow_ranking": [
                row["stock_id"]
                for row in quadrant_34_audit["shadow_rankings"]["divergence"]
            ],
            "quadrant_34_raw_rankings": {
                bucket: [row["stock_id"] for row in rows]
                for bucket, rows in quadrant_34_audit["raw_rankings"].items()
            },
            "same_quadrant_cooldown": [
                {
                    "stock_id": row["stock_id"],
                    "quadrant": row["quadrant"],
                    "original_rank": row["original_rank"],
                    "previous_published_call": row["previous_published_call"],
                }
                for row in quadrant_34_audit["cooldown_exclusions"]
            ],
            "overflow": [row["stock_id"] for row in overflow],
            "signals": signal_rows,
            "output_json": str(output_json),
        }
        history["schema_version"] = 1
        # Legacy singular field describes the run that last materialized this
        # file. The aggregate is the truthful authority for mixed A2/A3 history.
        history["rule_version"] = effective_rule_version
        history["q2_entry_policy"] = Q2_ENTRY_POLICY
        history.setdefault("called_in", {})
        weeks = [
            week for week in history.get("weeks", [])
            if not (
                int(week.get("episode", -1)) == args.episode
                and week.get("week_start") == args.week_start.isoformat()
                and week.get("week_end") == args.week_end.isoformat()
            )
        ]
        weeks.append(week_record)
        history["weeks"] = sorted(weeks, key=lambda week: (week.get("week_end", ""), week.get("episode", 0)))
        history["rule_versions"] = sorted({
            str(week["rule_version"])
            for week in history["weeks"]
            if isinstance(week.get("rule_version"), str)
            and week["rule_version"]
        })
        atomic_write_json(history_path, history)

    pass_version = effective_rule_version
    print(f"[PASS] {pass_version} {date_label(args.week_start)}..{date_label(args.week_end)}")
    print(f"讀不懂的格子：{len(unreadable_cells)}")
    print(f"[saved] {output_json}")
    print(f"[saved] {output_markdown}")
    if not args.no_history_write:
        print(f"[history upsert] {history_path}")
    if not args.no_policy_ledger_write:
        print(f"[policy ledger {policy_ledger_operation}] {policy_ledger_path}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except DataAbort as exc:
        print(f"ABORT: {exc}", file=sys.stderr)
        raise SystemExit(2)
