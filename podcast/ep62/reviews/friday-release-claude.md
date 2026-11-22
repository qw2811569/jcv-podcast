## 結論

這輪我 **ACCEPT**。範圍只有 friday 卡（`下週族群風向`）的升格轉接，也就是根製程收據裡這個 scope 的 `release_transition`。不重開內容案，也不簽整集。

升格後的實際 bytes 和第五版雙方簽過的草稿相比，只差工具允許的 release marker 和 card-data 五個葉欄位。四張 PNG 的像素沒有變動。scope 摘要我用兩種實作分別重算，結果都是 `19e80140…0447`，和候選值完全相同。

正式 gate 對這個 scope 只剩一個錯誤：「缺 `reviews/friday-release-claude.md`」，也就是這份原文還沒存進去。這是正常的待雙簽狀態，原文存檔後才會補上。

---

## A 節 · 獨立檢核（讀 Codex 升格原文之前完成）

**環境**
- 主機 jcv-code-dev，`pwd -P` 是 `/home/chenkuichen/app/jcv-podcast/podcast`。
- `shared-context check` PASS，rev 5。

**四張 PNG 對第五版 `output_sha256`：全部相符**
- 封面 `6b9c49b1…`、上週開獎 `a9632327…`、籌碼矩陣 `8456517f…`、排行 `2cde3ee7…`。
- 另外兩個 scope 和 `card-qa.config.json`：acceptance 綁的每一個 output 現在也都相符（friday HTML 例外，因為它本來就會升格）。
- 我在 scratchpad 用 playwright 打開 canonical 升格後的 HTML（`file://` goto），四張卡重新截圖，結果和存檔的 PNG byte 相同。
- 四張 job 240 縮圖，我從存檔的 1080 PNG 用同一套 canvas 方法重新縮，也是 byte 相同。所以縮圖確實是從這版 1080 產生的。
- 所有請求裡沒有非 `file://` 的遠端資源。
- 時間順序：PNG 和 240 的 mtime 是 2026-10-09 17:10:28–29Z，早於 PREPARING（17:25:23Z）和 FROZEN（17:25:27Z）。所以 root 凍結之後沒有重畫。

**HTML：只改了 release marker**
- `accepted-draft.html` 是 `b60d4449…`，等於 acceptance 和 PREPARING.draft 記的值。
- canonical 版是 `8c765e6d…`。
- `diff` 結果只有 `<html>` 那一行：`data-draft="true" data-release-ready="false"` 改成 `data-draft="false" data-release-ready="true" data-issued-at="2026-10-10"`。
- 我自己用草稿做 `replace`，重算出來的 sha 等於 `8c765e6d…`。
- 三個屬性的出現次數：草稿是 1／1／0，升格後是 1／1／1。
- CSS 和 JS 都沒有讀這三個屬性，所以 marker 不會影響像素。
- `issued_at` 2026-10-10 是發行當下 Asia/Taipei 的日期：17:25:23Z 等於台北 2026-10-10(Sat) 01:25。沒有倒填。

**card-data：只差 prepare 允許的五個葉欄位**
- 我用 Python 自己寫遞迴比對，差異欄位剛好是：`canonical_frozen_calls_sha256`、`dates.issued_at`、`draft`、`generated_from.forecast-contracts.json`、`generated_from.frozen-calls.json`。
- 新值分別是 `fb4d6397…`、`2026-10-10`、`false`、`36ea9041…`、`fb4d6397…`。
- 這些值都對得上實際的 frozen 和 forecast 檔。
- 升格後的 card 是 canonical JSON 格式。

**frozen、forecast、published、issuance 四個檔**
- 我照 `releaseFiles` 的邏輯，從 `draft-roster-projection.json`（`1bd630cf…`，和雙簽綁的值相同）自己重建 frozen-calls 和 forecast-contracts，sha 分別等於 `fb4d6397…` 和 `36ea9041…`。
- frozen、forecast、published 三個檔的 call IDs 都和 projection 完全相同，順序也一樣：`EP62-6672、EP62-4979、EP62-2449、EP62-6805、EP62-8021`。
- **Q1 未發行**：projection 和 card 的 Q1 都是 `MISSED_ISSUANCE`，`release_blocker` 是 null。published 裡沒有 quadrant 1 的 call，卡面寫的是「① 未發行」和「埋伏格 本週未發行」。
- **published-calls 未公開**：`published_at` 是 null，`published_urls` 是 `[]`，`issued_at` 是 `2026-10-10`。`card_html_sha256` 等於當版 HTML，`assets` 綁的四張 PNG SHA 也和當版相同。
- **selection-validation-issuance**：`status` 是 FROZEN，`frozen_at` 是 2026-10-09T17:25:27.245Z，早於預測窗開盤（2026-10-12(Mon) 09:00 台北）。它的 `source_refs_at_freeze` 綁的 scan、published、forecast 都是當版 sha。
- `friday-release.jsonl` 共三筆：PREPARING → PROMOTED → FROZEN。
  - acceptance 的 sha `8e33e6bf…` 和兩份第五版審核原文的 sha 都對得上現檔。
  - inputs 裡的 scan `07792caf…` 和 finalization `5ddc2b57…` 也是現檔的值。

**唯讀 gate 實跑**
- `prepare-friday-release ep62 --check`：PREPARED，5 檔。這條路徑會重新核對 frozen、forecast、card、html 是否等於 FROZEN 和 PREPARING 的 outputs。
- `check-card-qa ep62 --html ep62/下週族群風向/EP62-下週族群風向.html`：PASS，4 張、1080×1080、16 個星期戳。
- 前後各取一次 `git status` 的 hash，結果相同；我審過的檔案收尾時重新 hash，也都沒變。

**FontFace capture receipt**
- `draft-font-capture-receipt.json` 的 method 欄位寫的是 canonical HTML `goto(file://)`。`render-final.mjs` 的 `htmlFile` 也確實指向 `ep62/下週族群風向/EP62-下週族群風向.html`。
- 草稿收據和升格收據的四個 font_integrity hash 完全相同，`remoteResources` 是空的。
- 這只證明本機 canonical 頁面的擷取結果，不代表任何 remote 或平台端驗收。

**根製程收據的 scope 轉接**
- `ep62/card-process-receipt.json` 裡 `下週族群風向` 只有一筆。
- 和 `root-process-before-release.json` 比，只有 `cards`（`b60d4449…` 改成 `8c765e6d…`）和新增的 `release_transition` 兩處不同。items、audited、audience、reviewers、reviewed_at 都和升格前相同。
- 另外兩個 scope 和頂層欄位完全沒動。`root-friday-release-scope.json` 和現在的 scope deep-equal。
- `release_transition` 的內容：
  - schema 是 `friday-release-rebind/v1`。
  - receipt 指向 `data/card-jobs/ep62/friday-release.jsonl`。
  - from `b60d4449…` 等於 PREPARING.draft，to `8c765e6d…` 等於 FROZEN.outputs，兩者都精確相符。
  - `review_evidence` 是 `reviews/friday-release-codex.md`、`reviews/friday-release-claude.md`。
- **audited**：10 條路徑全部真實存在。
  - 三個方法快照 `.bin` 的檔名就是內容 sha，manifest 也把它們登記在 audience_and_tone、voice_profile、card_format_system 三個 role 下。
  - 沒有用 root 的方法文件代替快照。
  - `audience-brief.json` 也在清單裡。
- **摘要**：我用 node（自己寫的遞迴 key sort）和 Python（`sort_keys`）分別序列化，兩邊產出的 bytes 相同，sha256 都是 `19e80140f7ec553546ae136375996f0d2f85cbdd81b9fd661bf4504576dd0447`。scope 裡沒有整數形式的 key，所以不會遇到 JS 物件排序的例外。
- **items 內文和卡面逐一核對**：我用 playwright 抽出四張卡的 innerText 比對，以下都屬實。
  - 主標「下週誰先表態？」。
  - 「6 檔判斷，4 檔失準」，分項是 0 大中、1 中、4 失準、1 平手，6 列逐列加總相符。
  - 計價窗 2026-10-02(Fri) 收盤 → 2026-10-08(Thu) 收盤，觀察週 2026-10-05(Mon)–2026-10-08(Thu)，兩者分開標示。
  - 卡③「上市／上櫃普通股 · 單位：張」。
  - 卡④歷史 24 筆，14 中、3 平手、7 失準。
  - 預測週 2026-10-12(Mon)–2026-10-16(Fri)。
  - 「EP60：本人確認已發布；公開 URL 待補」。
- 正式 `check-card-process ep62`：這個 scope 只報一個錯，就是缺 `reviews/friday-release-claude.md`。drift、items、audited、audience snapshot、reviewers、from/to 和「換回草稿 marker 後等於 from」都過了。Codex 那份原文沒有被報錯。

### 阻擋項
無。

### 非阻擋項
- **N-1**：forecast-contracts 的 `note` 升格後變成空字串。原因是草稿 note 只有「DRAFT：…草稿投影。」這一句，prepare 的 regex 把整句去掉了。契約內容沒有遺失，EP58 的 producer 也是同樣做法。只是看起來空，不是錯。
- **N-2**：字型收據的 platformFonts 裡有系統字型 WenQuanYi Zen Hei（`isCustomFont:false`，236 glyph）。
  - 草稿和升格的 hash 相同，所以不是升格造成的。
  - 四張卡的標題都用嵌入字型。
  - 這代表有一部分字形依賴主機上裝的系統字。已凍結的 PNG 不受影響，但換一台主機重畫可能會不一樣。
  - 我第五版沒有提出這點，這輪也不在範圍內，只做記錄。
- **轉接前提**：digest 已經把檔名 `reviews/friday-release-claude.md` 算進去。主責必須把這份 stdout 原文存到 `ep62/reviews/friday-release-claude.md` 這個路徑；檔名或內容只要改一處，這個 scope 都不會 PASS。

---

## B 節 · 對 Codex 升格原文逐條回應

- **雙方第五版 ACCEPT，subject `271bd89f…`**：Concede。
- **「先 check READY 再 promote」**：Concede，但補充一點：check 模式不會寫收據，所以 jsonl 裡看不到 READY 這一步。不過 promote 內部本來就會重跑 `validateDraftProjection` 和 `verifyDraftAcceptance`，我第五版也獨立跑過 `--check` 得到 READY。
- **真實發行 2026-10-10(Sat)，不倒填**：Concede。17:25:23Z 換算台北時間是 2026-10-10 01:25，我也核過星期。
- **HTML 只差 marker，card 只差五個葉欄位**：Concede，我用自己的 diff、replace 重建和遞迴比對都核過。
- **memory capture、存檔 PNG、雙簽 PNG 三者同 SHA**：Concede。我另外重拍了一次，也從 1080 重新縮了 240，都是 byte 相同。
- **canonical `check-card-qa --html` PASS，formal roster gate 不再靠 scratch 模擬**：Concede。現在有真的 frozen-calls，我實跑也是 PASS。
- **三份 calls 的 ID 和 projection 相同、5 檔、Q1 是 MISSED_ISSUANCE、沒有補股**：Concede。我還從 projection 重建出 frozen 和 forecast 的 exact bytes。
- **published_at 是 null，沒有造 URL**：Concede。
- **Friday scope 保留升格前的 items 和 audited，from/to 正確，digest 獨立重算相同**：Concede。兩種實作都得到 `19e80140…`。
- **不把 event audience BLOCK 寫成 PASS**：Concede。實跑結果是 `上週大小事開獎` 的 CARD-AUD-01 確實是 blocked。
- **EP60 `issued_at` 空值導致揭露 gate FAIL，strict carrier 比對還沒證明，URL 和 date 是兩回事**：Concede。我實跑 `check-biaotai-card-disclosure ep62`，結果是 `FAIL: podcast/ep60/published-calls.json issued_at 不是 YYYY-MM-DD：(空值)`。
- **root QA FAIL 109，包含 40 份 raw HTML 和另外兩個 scope 未涵蓋**：Concede。實跑結果：43 份 HTML，其中 raw 40 份；另外兩個 scope 顯示「scope 未涵蓋」；friday 那份是 ✅。
- **deliverables FAIL 5，包含四份稿件缺件，以及舊的 groups 要求和 generic frozen calls 對不上**：Concede。`check-ep-deliverables ep62 --slot fri` 實跑：缺 draft、title-and-description、research、rundown 四份稿件，外加「frozen_calls groups 必須是非空陣列」。EP60 和 EP62 的 generic frozen-calls 本來就沒有 `groups` 欄位，只有 EP58 有。這是整集和工具層的缺口，不是這個 scope 轉接的缺陷。
- **沒有改 EP60、scanner、selection、原核准的兩組**：Concede，限我核過的部分。scan、finalization 和兩組 output 的 SHA 都沒變。

我在 Codex 的原文裡找不到需要 Refute 的事實。

## 其他說明
- 我的腳本、重拍截圖和 gate 輸出都放在 scratchpad。沒有寫入 repo，也沒有碰 git、Notion、Telegram、發布或再派工。
- 這份 attestation 只簽 `下週族群風向` 這個 scope 的轉接。以下整集缺口仍未解決，這份原文沒有替它們背書：
  - EP60 的 `issued_at` 和 strict carrier。
  - 公開 URL。
  - 另外兩組的 root QA。
  - event audience BLOCK。
  - 四份稿件。

REVIEWER: Claude
CARD_REVIEW_VERDICT: ACCEPT
CARD_PROCESS_RELEASE_SHA256: 19e80140f7ec553546ae136375996f0d2f85cbdd81b9fd661bf4504576dd0447
