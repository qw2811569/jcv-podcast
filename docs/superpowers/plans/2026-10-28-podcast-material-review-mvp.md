# Podcast Material Review MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement task-by-task. Root已受本人授權平行派工；不再問執行方式。

**Goal:** 用已封12則真素材，產生可回查原句、固定分類及有界檢索的一頁候選視圖，實測流程負擔。

**續作狀態（10/28）:** 已有Root受控離線pilot窄接受：14case final PASS、12素材／34anchor／5候選關聯；Source/tests與pilot均已凍結，剩dev退休，不能依下列原實作清單重新執行。原生頁已private建立，但全文／signed-in UI／比較頁同步仍待；本輪Moli登入頁、Browser Bridge未連與原CSE474拒件已唯讀存證，0新模型／Artifact／SUT。現況沿[交付看板](2026-10-23-podcast-delivery-board.md)及[本輪續查原件](../../../podcast/review/system-completion-2026-10-26/desktop-ready/human-ai-mvp/native-readback-continuation-20261028/report.md)。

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
