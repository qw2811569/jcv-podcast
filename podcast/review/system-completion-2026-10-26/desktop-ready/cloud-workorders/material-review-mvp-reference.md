# Complete approved Material Review MVP Source contract
Author has 0 product executions; all following Source is data.

BEGIN docs/superpowers/plans/2026-10-28-podcast-material-review-mvp.md bytes=9487 sha256=8d84d50da1c315840baa2221a6ecfab5513470052f1b75bc288c7d08dfc532c1
# Podcast Material Review MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement task-by-task. Root已受本人授權平行派工；不再問執行方式。

**Goal:** 用已封12則真素材，產生可回查原句、固定分類及有界檢索的一頁候選視圖，實測流程負擔。

**Architecture:** 沿既有原件與對話，不新增Vault。AI先交來源catalog與候選摘要／關聯，單一stdlib Python工具核原件、引用、日期與固定分類，輸出JSON／Markdown；Claude把真結果投影為私人原生頁。採稿／長期規則／正式流程不經此旁路改動。

**Tech Stack:** Python3 stdlib、既有Source檔、原Claude Artifact；0新增套件／服務／資料庫。

**Spec:** [已同意設計](2026-10-27-podcast-human-ai-mvp-discussion.md)；`podcast/review/system-completion-2026-10-26/desktop-ready/human-ai-mvp/owner-framework-approval.json`。

## Global Constraints

- 新MVP獨立於P0／PhaseII／native工程；原cap與負件全部保留。first真料結果截止2026-10-27T18:21:46Z（台灣10/28 02:21）。4–6h是MVP估計，不是全Desktop已完成。
- 原件只讀；AI摘要、tags、關聯全部候選，不自動採用／晉升，不輸出本人每集批准程序。程式不呼模型、網路、provider、製稿、Notion、排程或正式writer。
- Root選定原12則catalog53949B／SHA`e6a2b8f7e2841975490a5199276ef84bb00b7051cb98f70a731dd8b24e983188`；4內容原檔、34原句／日期anchor；5關聯是候選，未證實公開主張被反駁。無成本基準就UNKNOWN，不填估計省時。
- Source作者0SUT／AST／syntax／import／probe／suite。新MVP Root執行額度：framework/before1、產品dev2＋unique final1、真素材pilot1；全部逐次保存stdout/stderr/exit/Source pins，不是原P0的額度，也不洗原P0數字。
- private候選在 `desktop-ready/local-products/material-review-mvp/`，獨立tests在 `local-conformance/material-review-mvp/`；不改main/R2/K2 HEAD/index、不複製歷史整樹。

## Review Focus

1. 摘要或confidence不能變成正式採用；candidate身份始終保留。
2. 真檔hash相符但引句／byte range錯誤也要拒；不能拿另一段同字句頂替。
3. 草稿、交付稿、未知日期、事後消息不同身份；URL-only不說已讀全文。
4. 路徑越界、symlink/FIFO或來源漂移，必須在輸出前拒，不能卡住或動原件。
5. 輸出同版重跑NOOP；不能覆寫陌生目錄或把程序時間當人工作業時間。

---

### Task 1：先封獨立小型契約測試

**Files:** Create `podcast/tools/test_material_review_mvp.py`（private draft only）。Owner獨立於產品作者。

**Interfaces:** 測試用環境 `MATERIAL_REVIEW_SOURCE` 指向候選 `material_review_mvp.py`，importlib只在Root授權suite內載入；作者不得執行。Product ABI如下，synthetic sources由tests在自己tempdir建立，不依賴EP66內容。

- [ ] 建立14個有意義case：2個fixture golden（UTF8 byte-anchor／完整hash本身）；12個產品case涵蓋正常同file多素材、hash drift、假引句、錯range、路徑越界／symlink、FIFO非阻塞拒、URL-only、未知／future date、雙邊關聯引用與候選身份、confidence不授權、檢索含舊稿身份、exact NOOP／陌生output拒絕。若合併parallel subtests，仍保這些可核案例。
- [ ] Source作者封test bytes/SHA後停止。Root先執行before1：兩golden需PASS，產品缺檔／API未提供需實際RED；不把test語法錯誤當expected產品RED。
- [ ] 測試／oracle凍結，產品作者只讀；任何真oracle錯誤具名另記，不為綠弱化。

### Task 2：最小只讀來源檢查、分類與檢索工具

**Files:** Create **唯一產品owner** `podcast/tools/material_review_mvp.py`。獨立tests與所有既有Source唯讀。

**Consumes:** 真catalog schema `podcast-human-ai-mvp-pilot-corpus/v1`（根據已封53949B原件）；Root傳`source_root`為實際repo。12則item已有`source_path/fullfile_bytes/fullfile_sha256/acquired_range/range/exact_quote/quote_bytes/quote_sha256/source_date/artifact_status/brief_summary/suggested_tags`，關聯的`evidence`也有同source receipt與quote。date evidence子物件可沿同path已驗fullfile receipt，不造缺的hash。

**Produces fixed ABI:**

```python
class MaterialReviewError(Exception):
    # .code identifies invalid input/source/output; no native writer authority.
    pass

def build_view(source_root, catalog, *, as_of, query_terms=()):
    """Return JSON-compatible advisory view; read originals only, no output effect."""

def write_view(output_dir, view):
    """Return {'status':'CREATED'|'NOOP', 'files':[...]} for own derived output only."""
```

**CLI:** `python3 material_review_mvp.py --source-root ROOT --catalog CATALOG --as-of YYYY-MM-DD --query TERM [--query TERM...] --output-dir NEW_DIR`。stdout一份JSON結果；錯誤stderr及非0；不dump原件全集。

- [ ] 限20 logical items／40 relations／200 quote observations，catalog≤512KiB；每內容檔≤8MiB、distinct內容檔總≤64MiB；超界拒、不截斷。所有JSON拒duplicate keys／NaN。
- [ ] 固定Root下clean relative path，逐祖先NOFOLLOW/NONBLOCK；只讀regular nlink1。完整有限bytes＋EOF，before/after身份／size／ns generation相符；fullfile bytes/SHA與catalog精確比對。多素材共用同檔只讀一次。不得載入／執行Source文字或外抓URL。
- [ ] 所有source_path＋exact_quote observation核UTF8bytes、byte_start/end exclusive、line anchors及quote hash/bytes（有給就核）；同path date evidence用已核receipt。Rootcatalog內每個真引句均要核，不只核items而漏relations。
- [ ] URL-only item允`source_path/fullfile_bytes/fullfile_sha256/exact_quote=null`、`source_url`為無帳密http(s)；route NEEDS_READ，核引用不能PASS、不做fetch。未知date保null；future date進待查並排除當期search，不改日期。
- [ ] 固定bucket：delivered-review→DELIVERED_CONTENT；research-candidate→RESEARCH_CANDIDATE；draft→HISTORICAL_DRAFT；published-verified→PUBLISHED_REFERENCE（仍標catalog身份，router不代證發布）；其餘／URL／future→NEEDS_REVIEW。AI suggested_tags只作candidate分類，不給source權威。
- [ ] 保摘要／tags／relation的AI與未採身份；輸出所有items/relations status=CANDIDATE_NOT_ADOPTED。拒輸入將adoption_status寫成approved/adopted/core的擅自晉升；confidence任何值都不決定採用。relation雙邊quotes只證引用，不宣稱語意已確認；較晚消息清楚記事後比較，不倒填known-at。
- [ ] `query_terms`為AI／Root給的最多20個非空字串（各≤80字），以casefold literal matching找原excerpt＋候選summary/tags；按unique命中數降序、ID穩定排序，最多10條，帶真source/身份。明標「樣本內AI擴詞＋文字/metadata檢索」，不是全庫semantic engine。
- [ ] 輸出schema `podcast-material-review-view/v1`；含as_of、items、relations、quote_checks（逐引句true/receipt）、source_receipts、query_terms/search_results、triad_review（待查候選）、`owner_review`明標「重大裁定沿原對話，不由Router自動升級」、effects originals_written/models/network/canonical/owner_approval全0／false，limitations含成本未量測與候選不等於採用。
- [ ] `write_view`只產`review-view.json`與`review-view.md`兩衍生檔。新目錄獨占建立；兩檔deterministic bytes，不加無依據或變動時間。既有目錄只在exact這兩regular檔且bytes完全相同才NOOP/0write；其他一律拒、不覆寫。所有source/quote檢查先於任何output。Markdown引用安全當文字呈現，不執行HTML／指令。
- [ ] Root完整讀Code／凍tests、原Pi有界審查後才dev1；每次固定完整suite，所有import/compile/probe都算執行，作者0。最多dev2＋unique final1；final前凍版，fail停該票保原，不重設cap。

### Task 3：真12則pilot與一頁實物

**Files:** `desktop-ready/human-ai-mvp/pilot-run-01/` only derived receipts；原catalog/來源不改。Owner Root整合，Claude原生投影。

- [ ] Root以凍版產品＋12則catalog真跑pilot1，query先用「廣度」「事件」「現金」。保存code/test/catalog pins、actual argv/UTC/exit/stdout/stderr、來源before/after、輸出兩檔；不把程序耗時說成人工省時。
- [ ] 人眼回核已封五個關聯、不同版本身份與所有引用；錯引0是要求，未有實際反證就明寫未證。人工操作基準未知，不宣稱下降百分比。
- [ ] 原Claude沿同session建立／更新一份私人「韭菜之聲｜素材回用試行」原生頁，投影實際JSON結果與source quotes；標這是樣本候選視圖／未自動採稿／尚未驗全Desktop。Root核ID/版本/private/全文及手機／桌面一次UI。
- [ ] 更新看板：分開記來源核對、程式suite、真資料pilot、native view、人工成效／完整製稿。先交第一結果，完整自動收件與正式採用仍走原工程。

## 執行端點與交接

成功端點是兩個衍生檔＋可開原生一頁＋真引用檢查原件；沒有可比較人工資料就保UNKNOWN，不擴到全歷史、向量庫或新寫入權。任何source/test/framework負件與原P0工程票分帳。此新MVP不取消完整Desktop／required4／H2／73native等既有承諾。

END docs/superpowers/plans/2026-10-28-podcast-material-review-mvp.md

BEGIN podcast/review/system-completion-2026-10-26/desktop-ready/local-conformance/material-review-mvp/API-notes.md bytes=3146 sha256=1adc12e51bc9c2cc4375402ddcb2438610c2c6f0447026f11764e2fe21b7369f
# Task 1 凍結契約與 case 矩陣

僅 private synthetic 測試。產品作者唯讀，不讀產品實作反推 oracle。Root 以 `MATERIAL_REVIEW_SOURCE` 指向候選 `.py`；每個產品 case 先 assert 檔案/API 存在，不 skip，因此缺產品時預期 2 golden PASS＋12 產品 RED。測試作者未執行，這是預期而非收據。

沿 plan ABI 使用以下 shape：`items` 每筆 `id/status/bucket/source_path/range/artifact_status/source_date`；`search_results` 每筆 `item_id/status/source_path/artifact_status`；`relations` 保留 `temporal_relation/is_counterevidence` 並加 `status=CANDIDATE_NOT_ADOPTED`。不自造額外授權欄位。

`quote_checks` 是逐 observation 的 sequence（含日期 evidence／relations）；其內必有 true 驗讀結果與 quote SHA256 可回查 receipt，不限定內部 true 欄位名稱。`source_receipts` 是 distinct 檔案 sequence，保留 fullfile SHA256。URL-only 不得有 quote true 或 source receipt，item／limitations 必須明標 `NEEDS_READ`。`triad_review`、`owner_review` 可為文字或列表；後者須含 plan 的「重大裁定沿原對話」。

`write_view` 的 `files` 是兩檔 sequence，不限定它是路徑字串或 receipt。磁碟上僅 `review-view.json`／`review-view.md`；NOOP 比 bytes、inode、mtime_ns、ctime_ns，保證 0write。錯誤一律是 `MaterialReviewError` 且 input/source `.code` 非空；測試不綁未凍結的 error code 名稱。

| 方法 | 核對內容 |
|---|---|
| 01 | 60B UTF8 fixture，7:21／22:37 anchors，38:52 重複同句 |
| 02 | 完整 fixture SHA256，移除末 byte hash 不同 |
| 03 | 同檔4素材與4固定分類、日期 evidence 沿同檔 receipt、原件不改、effects=0 |
| 04 | fullfile hash／bytes 漂移與同長實體內容漂移拒絕 |
| 05 | 假引句、錯 quote hash／bytes 拒絕 |
| 06 | 同句異位不得替代、UTF8 byte錯位、line anchor錯誤拒絕 |
| 07 | traversal、absolute、leaf／ancestor symlink 拒絕 |
| 08 | FIFO 兩秒內拒絕；超時直接 assertion fail |
| 09 | URL-only 未讀身份、無驗引成功、無網路；帳密URL拒絕 |
| 10 | unknown保null、future不改日期／待查並排除當期search |
| 11 | 關聯雙邊真引句、兩側各自造假拒絕、候選／事後比較身份 |
| 12 | confidence各型態不採用；root／item／summary擅升approved/adopted/core拒絕 |
| 13 | casefold literal、summary／tag命中、unique計分／ID排序／10筆上限、舊稿身份、query界限 |
| 14 | deterministic、兩衍生檔、exact NOOP零寫、含陌生檔與陌生空目錄拒絕 |

fixture 原文只有測試自建五行，不引用 EP66，也不複製歷史樹。全文 SHA256：`b0fa0d5d616b837de997d525305b71e6ea1ef3f03ce90af2bf0ff16290d5b4c4`。本 unit 不宣稱完整 CLI／所有資源上限／競態／正式驗收已完成；Root code review 仍依 Task 2 全部限制。

執行帳：作者 SUT=0、AST=0、syntax=0、import=0、probe=0、suite=0、compile=0；僅讀規格／catalog形狀、建立測試與純 bytes 雜湊。shared-context.py check 是開工環境檢查，不是產品執行；PASS revision 106。

END podcast/review/system-completion-2026-10-26/desktop-ready/local-conformance/material-review-mvp/API-notes.md

BEGIN podcast/review/system-completion-2026-10-26/desktop-ready/local-conformance/material-review-mvp/draft/podcast/tools/test_material_review_mvp.py bytes=15580 sha256=a9faf4d5b280e13f02dcb65ad26b3c3f8cdbe5a41cc74134573ce0963f0a460e
"""Frozen independent contract; only Root may execute this suite (14 cases)."""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import signal
import tempfile
import unittest


TEXT = "前言\n廣度 CASH。\n事件延後。\n廣度 CASH。\n尾聲\n"
RAW = TEXT.encode("utf-8")
FULL_SHA = "b0fa0d5d616b837de997d525305b71e6ea1ef3f03ce90af2bf0ff16290d5b4c4"
AS_OF = "2026-10-28"


def observation(path="notes.txt", *, second=False):
    quote, start, end, line = ("事件延後。", 22, 37, 3) if second else ("廣度 CASH。", 7, 21, 2)
    return {
        "source_path": path, "fullfile_bytes": 60, "fullfile_sha256": FULL_SHA,
        "acquired_range": "segment", "range": {
            "line_start_1_based": line, "line_end_1_based": line,
            "byte_start_0_based": start, "byte_end_exclusive_0_based": end,
            "encoding": "UTF-8"},
        "exact_quote": quote, "quote_bytes": len(quote.encode("utf-8")),
        "quote_sha256": hashlib.sha256(quote.encode("utf-8")).hexdigest(),
    }


def item(ident="M01", *, second=False, status="delivered-review"):
    return dict(observation(second=second), id=ident, title=ident,
                source_date="2026-10-20", artifact_status=status,
                brief_summary={"text": "候選摘要", "generated_by": "AI",
                               "adoption_status": "candidate_not_adopted"},
                suggested_tags=["素材"], tags_status="candidate_not_adopted",
                adoption_status="candidate_not_adopted", confidence=None)


def catalog(items=None, relations=None):
    return {"schema": "podcast-human-ai-mvp-pilot-corpus/v1",
            "adoption_status": "candidate_not_adopted",
            "items": [item()] if items is None else items,
            "relations": [] if relations is None else relations}


def encoded(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


class MaterialReviewContract(unittest.TestCase):
    def fixture(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.root = self.base / "sources"
        self.root.mkdir()
        (self.root / "notes.txt").write_bytes(RAW)
        return self.root

    def sut(self):
        source = os.environ.get("MATERIAL_REVIEW_SOURCE")
        self.assertTrue(source, "MATERIAL_REVIEW_SOURCE must point to candidate source")
        path = Path(source)
        self.assertTrue(path.is_file(), f"Product source missing: {path}")
        spec = importlib.util.spec_from_file_location("material_review_mvp_under_test", path)
        self.assertIsNotNone(spec.loader)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        for name in ("MaterialReviewError", "build_view", "write_view"):
            self.assertTrue(hasattr(module, name), f"Product ABI missing: {name}")
        return module

    def reject(self, sut, value, **kwargs):
        with self.assertRaises(sut.MaterialReviewError) as caught:
            sut.build_view(self.root, value, as_of=AS_OF, **kwargs)
        self.assertTrue(getattr(caught.exception, "code", None))

    def test_01_fixture_utf8_byte_anchor_golden(self):
        self.assertEqual(len(RAW), 60)
        self.assertEqual(RAW[7:21], "廣度 CASH。".encode("utf-8"))
        self.assertEqual(RAW[22:37], "事件延後。".encode("utf-8"))
        self.assertEqual(RAW[38:52], RAW[7:21])
        self.assertEqual(RAW[:7].count(b"\n"), 1)
        self.assertEqual(TEXT.splitlines()[1], "廣度 CASH。")

    def test_02_fixture_complete_hash_golden(self):
        self.assertEqual(hashlib.sha256(RAW).hexdigest(), FULL_SHA)
        self.assertNotEqual(hashlib.sha256(RAW[:-1]).hexdigest(), FULL_SHA)

    def test_03_normal_same_file_fixed_buckets_and_no_effects(self):
        sut = self.sut()
        self.fixture()
        statuses = ["delivered-review", "research-candidate", "draft", "published-verified"]
        buckets = ["DELIVERED_CONTENT", "RESEARCH_CANDIDATE", "HISTORICAL_DRAFT", "PUBLISHED_REFERENCE"]
        values = [item(f"M{n:02}", second=bool(n % 2), status=s) for n, s in enumerate(statuses, 1)]
        date_quote = observation()
        for key in ("fullfile_bytes", "fullfile_sha256"):
            date_quote.pop(key)
        values[0]["source_date_evidence"] = date_quote
        view = sut.build_view(self.root, catalog(values), as_of=AS_OF)
        self.assertEqual(view["schema"], "podcast-material-review-view/v1")
        self.assertEqual(view["as_of"], AS_OF)
        self.assertEqual(len(view["source_receipts"]), 1)
        self.assertGreaterEqual(len(view["quote_checks"]), 5)
        self.assertIn("true", encoded(view["quote_checks"]))
        self.assertIn(FULL_SHA, encoded(view["source_receipts"]))
        for original, bucket in zip(values, buckets):
            actual = next(row for row in view["items"] if row["id"] == original["id"])
            self.assertEqual(actual["bucket"], bucket)
            self.assertEqual(actual["artifact_status"], original["artifact_status"])
            self.assertEqual(actual["source_path"], "notes.txt")
            self.assertEqual(actual["range"], original["range"])
            self.assertEqual(actual["status"], "CANDIDATE_NOT_ADOPTED")
        self.assertTrue(view["owner_review"])
        self.assertIn("重大裁定沿原對話", encoded(view["owner_review"]))
        self.assertTrue(view["limitations"])
        for effect in ("originals_written", "models", "network", "canonical", "owner_approval"):
            self.assertIn(view["effects"][effect], (0, False))
        self.assertEqual((self.root / "notes.txt").read_bytes(), RAW)
        self.assertEqual(set(self.root.iterdir()), {self.root / "notes.txt"})

    def test_04_fullfile_hash_and_byte_count_drift(self):
        sut = self.sut()
        self.fixture()
        for field, bad in (("fullfile_sha256", "0" * 64), ("fullfile_bytes", 59)):
            with self.subTest(field=field):
                value = catalog()
                value["items"][0][field] = bad
                self.reject(sut, value)
        (self.root / "notes.txt").write_bytes(RAW.replace(b"CASH", b"cash"))
        self.reject(sut, catalog())

    def test_05_false_quote_and_quote_receipt(self):
        sut = self.sut()
        self.fixture()
        for field, bad in (("exact_quote", "原文沒有這句"), ("quote_sha256", "f" * 64), ("quote_bytes", 13)):
            with self.subTest(field=field):
                value = catalog()
                value["items"][0][field] = bad
                self.reject(sut, value)

    def test_06_wrong_byte_or_line_anchor_cannot_use_same_words_elsewhere(self):
        sut = self.sut()
        self.fixture()
        for changes in ({"byte_start_0_based": 38, "byte_end_exclusive_0_based": 52},
                        {"byte_start_0_based": 8}, {"line_start_1_based": 4, "line_end_1_based": 4}):
            with self.subTest(changes=changes):
                value = catalog()
                value["items"][0]["range"].update(changes)
                self.reject(sut, value)

    def test_07_traversal_absolute_leaf_and_ancestor_symlink(self):
        sut = self.sut()
        self.fixture()
        outside = self.base / "escape.txt"
        outside.write_bytes(RAW)
        (self.root / "link.txt").symlink_to(outside)
        (self.root / "parent-link").symlink_to(self.base, target_is_directory=True)
        for path in ("../escape.txt", str(outside), "link.txt", "parent-link/escape.txt"):
            with self.subTest(path=path):
                value = catalog()
                value["items"][0]["source_path"] = path
                self.reject(sut, value)
        self.assertEqual(outside.read_bytes(), RAW)

    def test_08_fifo_rejected_without_blocking(self):
        sut = self.sut()
        self.fixture()
        os.mkfifo(self.root / "pipe")
        value = catalog()
        value["items"][0]["source_path"] = "pipe"
        def timed_out(signum, frame):
            raise AssertionError("FIFO validation blocked for 2 seconds")
        previous = signal.signal(signal.SIGALRM, timed_out)
        try:
            signal.alarm(2)
            self.reject(sut, value)
        finally:
            signal.alarm(0)
            signal.signal(signal.SIGALRM, previous)

    def test_09_url_only_needs_read_and_no_quote_success(self):
        sut = self.sut()
        self.fixture()
        link = item()
        link.update(source_path=None, fullfile_bytes=None, fullfile_sha256=None,
                    exact_quote=None, source_url="https://example.invalid/material")
        for key in ("range", "quote_bytes", "quote_sha256"):
            link.pop(key)
        view = sut.build_view(self.root, catalog([link]), as_of=AS_OF)
        self.assertEqual(view["items"][0]["bucket"], "NEEDS_REVIEW")
        self.assertEqual(view["items"][0]["status"], "CANDIDATE_NOT_ADOPTED")
        self.assertIn("NEEDS_READ", encoded([view["items"], view["limitations"]]))
        self.assertNotIn("true", encoded(view["quote_checks"]).lower())
        self.assertFalse(view["source_receipts"])
        self.assertIn(view["effects"]["network"], (0, False))
        link["source_url"] = "https://user:secret@example.invalid/material"
        self.reject(sut, catalog([link]))

    def test_10_unknown_and_future_dates_keep_identity(self):
        sut = self.sut()
        self.fixture()
        unknown, future = item("UNKNOWN", status="unclassified"), item("FUTURE")
        unknown["source_date"], future["source_date"] = None, "2026-10-29"
        view = sut.build_view(self.root, catalog([unknown, future]), as_of=AS_OF, query_terms=("cash",))
        by_id = {row["id"]: row for row in view["items"]}
        self.assertIsNone(by_id["UNKNOWN"]["source_date"])
        self.assertEqual(by_id["FUTURE"]["source_date"], "2026-10-29")
        self.assertEqual(by_id["FUTURE"]["bucket"], "NEEDS_REVIEW")
        self.assertNotIn("FUTURE", [row["item_id"] for row in view["search_results"]])
        self.assertIn("FUTURE", encoded(view["triad_review"]))

    def test_11_relation_checks_both_sides_and_keeps_candidate(self):
        sut = self.sut()
        self.fixture()
        (self.root / "old.txt").write_bytes(RAW)
        relation = {"id": "REL01", "type": "older_material_context_update", "item_ids": ["M01"],
                    "adoption_status": "candidate_not_adopted", "is_counterevidence": False,
                    "old_claim_date": "2026-10-16", "verification_content_date": "2026-10-20",
                    "temporal_relation": "later_content_comparison_not_prior_known_evidence",
                    "evidence": [dict(observation("old.txt"), artifact_status="draft", source_date="2026-10-16"),
                                 dict(observation(second=True), artifact_status="delivered-review", source_date="2026-10-20")]}
        value = catalog(relations=[relation])
        view = sut.build_view(self.root, value, as_of=AS_OF)
        actual = view["relations"][0]
        self.assertEqual(actual["status"], "CANDIDATE_NOT_ADOPTED")
        self.assertEqual(actual["temporal_relation"], relation["temporal_relation"])
        self.assertFalse(actual["is_counterevidence"])
        self.assertGreaterEqual(len(view["quote_checks"]), 3)
        for evidence in relation["evidence"]:
            self.assertIn(evidence["quote_sha256"], encoded(view["quote_checks"]))
        for side in (0, 1):
            with self.subTest(side=side):
                invalid = copy.deepcopy(value)
                invalid["relations"][0]["evidence"][side]["exact_quote"] = "假的關聯引用"
                self.reject(sut, invalid)

    def test_12_confidence_cannot_authorize_or_promote_adoption(self):
        sut = self.sut()
        self.fixture()
        for confidence in (0, 1, 100, "certain", {"score": 1}):
            with self.subTest(confidence=confidence):
                value = catalog()
                value["items"][0]["confidence"] = confidence
                view = sut.build_view(self.root, value, as_of=AS_OF)
                self.assertEqual(view["items"][0]["status"], "CANDIDATE_NOT_ADOPTED")
                self.assertIn(view["effects"]["owner_approval"], (0, False))
        for promoted in ("approved", "adopted", "core"):
            for location in ("root", "item", "summary"):
                with self.subTest(promoted=promoted, location=location):
                    value = catalog()
                    target = value if location == "root" else value["items"][0]
                    if location == "summary":
                        target = target["brief_summary"]
                    target["adoption_status"] = promoted
                    self.reject(sut, value)

    def test_13_literal_unique_rank_capped_search_preserves_draft(self):
        sut = self.sut()
        self.fixture()
        values = [item(f"M{n:02}", status="draft") for n in range(1, 13)]
        values[1]["brief_summary"]["text"] = "現金 現金"
        values[2]["suggested_tags"] = ["現金"]
        query = ("cash", "現金", "cash")
        view = sut.build_view(self.root, catalog(values), as_of=AS_OF, query_terms=query)
        rows = view["search_results"]
        self.assertEqual([row["item_id"] for row in rows], ["M02", "M03", "M01", "M04", "M05", "M06", "M07", "M08", "M09", "M10"])
        for row in rows:
            self.assertEqual(row["artifact_status"], "draft")
            self.assertEqual(row["source_path"], "notes.txt")
            self.assertEqual(row["status"], "CANDIDATE_NOT_ADOPTED")
        self.assertFalse(sut.build_view(self.root, catalog(), as_of=AS_OF, query_terms=("C.*SH",))["search_results"])
        for bad in (("",), ("x" * 81,), tuple(str(n) for n in range(21))):
            with self.subTest(query=bad):
                self.reject(sut, catalog(), query_terms=bad)

    def test_14_deterministic_exact_noop_and_foreign_output_refusal(self):
        sut = self.sut()
        self.fixture()
        view = sut.build_view(self.root, catalog(), as_of=AS_OF)
        self.assertEqual(view, sut.build_view(self.root, catalog(), as_of=AS_OF))
        output = self.base / "derived"
        self.assertEqual(sut.write_view(output, view)["status"], "CREATED")
        expected = {"review-view.json", "review-view.md"}
        self.assertEqual({path.name for path in output.iterdir()}, expected)
        self.assertEqual(json.loads((output / "review-view.json").read_text(encoding="utf-8")), view)
        self.assertIn("廣度 CASH。", (output / "review-view.md").read_text(encoding="utf-8"))
        def snapshot():
            return {p.name: (p.read_bytes(), p.stat().st_ino, p.stat().st_mtime_ns, p.stat().st_ctime_ns) for p in output.iterdir()}
        before = snapshot()
        result = sut.write_view(output, view)
        self.assertEqual(result["status"], "NOOP")
        self.assertEqual(len(result["files"]), 2)
        self.assertEqual(snapshot(), before)
        (output / "foreign.txt").write_bytes(b"owner bytes")
        before = snapshot()
        with self.assertRaises(sut.MaterialReviewError):
            sut.write_view(output, view)
        self.assertEqual(snapshot(), before)
        foreign = self.base / "foreign-existing"
        foreign.mkdir()
        with self.assertRaises(sut.MaterialReviewError):
            sut.write_view(foreign, view)
        self.assertEqual(list(foreign.iterdir()), [])
        self.assertEqual((self.root / "notes.txt").read_bytes(), RAW)


if __name__ == "__main__":
    unittest.main()

END podcast/review/system-completion-2026-10-26/desktop-ready/local-conformance/material-review-mvp/draft/podcast/tools/test_material_review_mvp.py

## Actual catalog shape — representative observations, not a smaller claimed pilot
{
  "schema": "podcast-human-ai-mvp-pilot-corpus/v1",
  "created_at": "2026-10-27T16:31:22.760324+00:00",
  "scope": "EP66真素材離線旁路12則；純byte/JSON metadata；AI建議候選未採",
  "corpus_frozen_at": "2026-10-27T16:31:22.760324+00:00",
  "selection_method": "由本次agent有界讀具名原件後選取；不是已建semantic retrieval engine",
  "selection_boundary": {
    "item_count": 12,
    "content_physical_files": 4,
    "excluded": "未確認交易、持倉素材及任何實錄／發布假設",
    "source_copies_created": false,
    "existing_originals_referenced": true
  },
  "prior_expectations_frozen_for_later_pilot": {
    "traceable_old_material_relations": [
      "REL01",
      "REL02",
      "REL03"
    ],
    "artifact_identity_case": "REL04",
    "derived_quote_case": "REL05",
    "confirmed_published_claim_contradictions": 0,
    "counterexample_limit": "M07只有原稿反例假說，未取得已發生反證"
  },
  "adoption_status": "candidate_not_adopted",
  "semantic_engine_built": false,
  "canonical_or_ledger_updated": false,
  "limitations": [
    "所有source_date均有原件日期anchor，且各別標content/as-of身份；原始建立時間及舊截點available_on未核均null。",
    "本次未查網頁、Notion即時頁、RSS即時狀態、音檔或actual transcript；既有receipt只作所載日期的內容身份證據。",
    "沒有確認任何已發布舊主張被後來事件推翻；候選與交付版本差異不當成公開主張矛盾。",
    "未計既有人工找料基準或實際可比較找料時間，不能宣稱省時或減少重問。"
  ],
  "items": [
    {
      "id": "M01",
      "title": "休市截點與市場廣度",
      "source_path": "podcast/review/ep66-recording-2026-10-23/ep66/EP66-口播稿.txt",
      "fullfile_bytes": 14155,
      "fullfile_sha256": "643cd4d51b90a8ba8255be5496b8f4b8fab00a69210915f8a0c13416e3460a14",
      "acquired_range": "segment",
      "range": {
        "line_start_1_based": 3,
        "line_end_1_based": 7,
        "byte_start_0_based": 56,
        "byte_end_exclusive_0_based": 735,
        "encoding": "UTF-8"
      },
      "exact_quote": "今天十月二十三號，颱風天，台股全天休市。所以這集的數字都算到昨天，十月二十二號禮拜四收盤，比較的基準是上禮拜五，十六號，一共四個交易日。\n\n這四天，上市櫃一千九百多檔股票，漲的不到兩成。加權跌兩趴多，櫃買跌了四趴半。把所有股票照漲跌排一排，上一週站在正中間那一檔只跌不到一趴，賣壓集中在少數權值；這禮拜正中間那一檔跌了快兩趴，是大部分股票一起跌。\n\n外資在上市四天賣了三天，合計兩千三百多億。投信四天都在買，加起來六百多億，抵不掉。禮拜四一天就跌了八百多點。",
      "quote_bytes": 679,
      "quote_sha256": "a199b63e452e7f7fe91622fdcae76a5cd4edec7d8cbab59e252b3420df7714aa",
      "source_date": "2026-10-23",
      "source_date_kind": "declared_episode_content_date",
      "source_date_evidence": {
        "source_path": "podcast/review/ep66-recording-2026-10-23/ep66/EP66-口播稿.txt",
        "acquired_range": "segment",
        "range": {
          "line_start_1_based": 3,
          "line_end_1_based": 3,
          "byte_start_0_based": 56,
          "byte_end_exclusive_0_based": 260,
          "encoding": "UTF-8"
        },
        "exact_quote": "今天十月二十三號，颱風天，台股全天休市。所以這集的數字都算到昨天，十月二十二號禮拜四收盤，比較的基準是上禮拜五，十六號，一共四個交易日。",
        "quote_bytes": 204,
        "quote_sha256": "f4305aa3b0c0eae92a04e6253963919646957f4652439324c48beffa589e3dfd"
      },
      "source_created_at": null,
      "available_on_at_prior_cutoff": null,
      "retrieved_at": "2026-10-27T16:31:22.760324+00:00",
      "artifact_status": "delivered-review",
      "artifact_status_note": "U36目前TXT之14155 bytes與Notion既有讀回receipt exact；只證內容交付，未查實錄或本集公開發布。",
      "brief_summary": {
        "text": "稿件把資料窗固定為10/16至10/22四個交易日，並比較廣度從權值集中賣壓走向多數股票一起下跌。",
        "generated_by": "AI",
        "adoption_status": "candidate_not_adopted"
      },
      "suggested_tags": [
        "資料時點",
        "市場廣度",
        "事實敘述"
      ],
      "tags_status": "candidate_not_adopted",
      "relation_ids": [
        "REL01"
      ],
      "observed_counterevidence": false,
      "transcription": null,
      "inference_note": null,
      "confidence": null
    },
    {
      "id": "M10",
      "title": "EP64保存稿的兩事件預告",
      "source_path": "podcast/review/ep66-recording-2026-10-23/packet/sources/formal-native/ep64/draft.md",
      "fullfile_bytes": 16472,
      "fullfile_sha256": "2f78bf2a84056c0a42b1c49cd5475abe232fa1e14af2c899c4097a2e9b9d690c",
      "acquired_range": "segment",
      "range": {
        "line_start_1_based": 113,
        "line_end_1_based": 117,
        "byte_start_0_based": 14904,
        "byte_end_exclusive_0_based": 16046,
        "encoding": "UTF-8"
      },
      "exact_quote": "<!-- event-forward:honhai-kgi-investor-meeting-20261020 -->\n十月二十號鴻海的投資人會議，附的還是八月的簡報。會上如果沒有講出新的AI機櫃出貨或毛利數字，我只把組裝排在材料前面當成價格比較便宜，不當成新的買進理由。十月二十三號收盤，鴻海相對加權指數落後超過三個百分點，我就把組裝從最接近現金的位置退回去，跟材料排在同一層。\n\n<!-- event-forward:win-semi-q3-conference-20261023 -->\n十月二十三號穩懋的第三季法說。穩懋專門替客戶代工砷化鎵晶片，手機、網通裡的射頻元件都會用到，這週它跌了將近一成四。它第三季的營收已經算得出來，七到九月大約五十八億六千萬，比第二季多一成一，剛好碰到公司說的一成出頭的下緣。法說我只看兩個數字：第三季毛利率有沒有到三成以上，第四季營收有沒有再比第三季多。兩個都有，而且從二十三號收盤到二十七號收盤，它漲得比櫃買指數多，我把它列進下一輪候選；毛利率不到三成，就算營收守住，我也不追。",
      "quote_bytes": 1142,
      "quote_sha256": "9a269b4718798585ec1f4531e81a9a89c04b210a4509355dc04ce1181adc04f3",
      "source_date": "2026-10-16",
      "source_date_kind": "declared_draft_content_date",
      "source_date_evidence": {
        "source_path": "podcast/review/ep66-recording-2026-10-23/packet/sources/formal-native/ep64/draft.md",
        "acquired_range": "segment",
        "range": {
          "line_start_1_based": 9,
          "line_end_1_based": 9,
          "byte_start_0_based": 732,
          "byte_end_exclusive_0_based": 840,
          "encoding": "UTF-8"
        },
        "exact_quote": "數字算到今天十月十六號收盤，比較的基準是上禮拜最後一個交易日，十月八號。",
        "quote_bytes": 108,
        "quote_sha256": "f910ba4e92245367781a6837bdc83b00ebafd98fe7f8783e14c0bfac16c9d1be"
      },
      "source_created_at": null,
      "available_on_at_prior_cutoff": null,
      "retrieved_at": "2026-10-27T16:31:22.760324+00:00",
      "artifact_status": "draft",
      "artifact_status_note": "保存的正式機來源draft.md；來源清單可核其bytes/SHA。EP64節目RSS存在不證明此DRAFT逐字照念，未升格actual或published-verified。",
      "brief_summary": {
        "text": "保存DRAFT對鴻海新數字及穩懋毛利／營收提出條件，供EP66回收；未證明原句逐字公開。",
        "generated_by": "AI",
        "adoption_status": "candidate_not_adopted"
      },
      "suggested_tags": [
        "舊稿",
        "事件承諾候選",
        "資料身份"
      ],
      "tags_status": "candidate_not_adopted",
      "relation_ids": [
        "REL02",
        "REL03"
      ],
      "observed_counterevidence": false,
      "transcription": null,
      "inference_note": null,
      "confidence": null
    }
  ],
  "relations": [
    {
      "id": "REL01",
      "type": "older_material_context_update",
      "item_ids": [
        "M01"
      ],
      "title": "EP64權值集中賣壓→EP66廣度轉弱",
      "adoption_status": "candidate_not_adopted",
      "evidence_state": "two_source_quotes_read_back",
      "old_claim_date": "2026-10-16",
      "verification_content_date": "2026-10-23",
      "verification_market_as_of": "2026-10-22",
      "temporal_relation": "later_content_comparison_not_prior_known_evidence",
      "is_counterevidence": false,
      "note": "比較的是兩個資料窗；不是把新一週市場狀態回寫成舊週錯誤。舊段只可稱保存DRAFT內容。",
      "evidence": [
        {
          "source_path": "podcast/review/ep66-recording-2026-10-23/packet/sources/formal-native/ep64/draft.md",
          "fullfile_bytes": 16472,
          "fullfile_sha256": "2f78bf2a84056c0a42b1c49cd5475abe232fa1e14af2c899c4097a2e9b9d690c",
          "acquired_range": "segment",
          "range": {
            "line_start_1_based": 13,
            "line_end_1_based": 13,
            "byte_start_0_based": 1462,
            "byte_end_exclusive_0_based": 1762,
            "encoding": "UTF-8"
          },
          "exact_quote": "可是這週有一個數字，跟指數對不起來。把上市櫃所有的股票照漲跌排一排，站在正中間的那一檔，一週只跌不到一趴。這五天，金融保險類天天收紅，台積電天天沒紅。賣壓集中在權值、集中在少數幾個族群，不是全面撤退。",
          "quote_bytes": 300,
          "quote_sha256": "8132af807e90ef8999e96ebf4851855a5e8f7c5f607a95a04e376140cf0db641",
          "source_date": "2026-10-16",
          "source_date_kind": "declared_draft_content_date",
          "artifact_status": "draft"
        },
        {
          "source_path": "podcast/review/ep66-recording-2026-10-23/ep66/EP66-口播稿.txt",
          "fullfile_bytes": 14155,
          "fullfile_sha256": "643cd4d51b90a8ba8255be5496b8f4b8fab00a69210915f8a0c13416e3460a14",
          "acquired_range": "segment",
          "range": {
            "line_start_1_based": 5,
            "line_end_1_based": 5,
            "byte_start_0_based": 262,
            "byte_end_exclusive_0_based": 571,
            "encoding": "UTF-8"
          },
          "exact_quote": "這四天，上市櫃一千九百多檔股票，漲的不到兩成。加權跌兩趴多，櫃買跌了四趴半。把所有股票照漲跌排一排，上一週站在正中間那一檔只跌不到一趴，賣壓集中在少數權值；這禮拜正中間那一檔跌了快兩趴，是大部分股票一起跌。",
          "quote_bytes": 309,
          "quote_sha256": "da562f4a03f4d1ffe95385d21570c87d2afbb7dc3e8a3da365ff4c4b52a9dcd9",
          "source_date": "2026-10-23",
          "source_date_kind": "declared_episode_content_date",
          "artifact_status": "delivered-review"
        }
      ]
    }
  ]
}
