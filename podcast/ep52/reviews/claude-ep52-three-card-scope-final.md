# EP52 三組圖卡 scope-extension · Claude 最終獨立簽核

2026-09-06(Sun)。本檔只代表 Claude 自己，不代 Codex、不代主持人簽字。本輪未改任何 code、未派代理、未跑 writer、未 git／VM／Notion／IG 操作。唯一寫入的檔案是本檔。

工作樹：`/Users/chenkuichen/app/test/docs/self-media`（branch `feat/ep50-editorial-workflow`）。`dispatch-work/...` 那份舊 clone 不在本輪 scope，未讀未用。

---

## 0. 簽核標的與 marker

SCOPE_EXTENSION_REVIEW: v1
REVIEWER: Claude Opus
REVIEW_SUBJECT_SHA256: 519f823c06619d65c424e8d535f8b3e60b67c206eb4bb87d9f801a6d73a6548b
DECISION: PASS

上面那串 subject SHA 是我自己這輪真跑 probe 印出來的，不是抄 root 的預填值。

---

## 1. 我自己跑的 probe（不帶任何 review-evidence）

cwd `docs/self-media/podcast`，`PATH` 含 `/opt/homebrew/bin`：

```
node tools/check-card-source-alignment.mjs ep52 --record --scope-extend \
  --refresh-scope 每週台股大小事 --font-rebaseline --reviewed-by Codex \
  --reason '使用者要求週一回收高力等前週觀點，新增大小事後來呢並保留下週誰先表態完整七筆復盤與四象限；本地未發布'
```

實測輸出（跑兩次，結果相同）：

```
SCOPE_EXTENSION_SUBJECT_SHA256=519f823c06619d65c424e8d535f8b3e60b67c206eb4bb87d9f801a6d73a6548b
RECORD 中止：--scope-extend 必須提供恰好兩份 --review-evidence（Codex 與 Claude 各一份）。
exit=2
```

`ep52/card-render-receipt.json` 前後 SHA 皆為 `82d4c39e91f851f5f6f2a1ca56388c0f426f3ee81d47b85ca26ddad69ec7ce44`，**沒有寫入**。工具本體與測試檔在本輪起訖也未變：

| 檔案 | SHA256 |
| --- | --- |
| `tools/check-card-source-alignment.mjs` | `a285a0e2b424cca981d20969313cd3da98a6698530a1cbd733bff5bc611fb54f` |
| `tools/check-card-source-alignment.test.mjs` | `19a42ce02e1091cb8d7f5a220d41744f8449997b18906d5edf825dca9e9e6af3` |

跟 root `codex-snapshot-last-mile-decision.md` 凍結的 SHA 逐字相同，確認我審的是 root 接手後的版本，不是前作者 `42ac915b…` 那版。

---

## 2. 標的組成：原 4 張 → 現 12 張

prior receipt 只綁第一組四張、`source_hashes` 只有 `deliverables.json` 與 `每週台股大小事/card-data.json`。current 是三個 role、三個子夾、12 張，我逐張自己 hash：

`上週大小事開獎`（`weekly_event_review`，新增）
```
1e50ac581cf82976746b8c2134273ccec686a4013a6db541155160adc5cbea91  01-cover.png
7132f0685a22859778cb9862dfdfbd4028bec24dc63ff82d3d4318f92ce045f1  02-review-1.png
e0a3f807934ff9ba53f001e5e6402f490fc4b544f94a1c7b1bd21337b33f2b5e  03-review-2.png
84fd693ed72c55ffd256c970663f33ad46c5c5c78d75f8f53e84b189ab2f8b6f  04-review-3-close.png
```
`每週台股大小事`（`weekly_taiwan_watch`，既有 · 本次 `--refresh-scope`）
```
89a522ab078694338eb571e33aed37726e268616d66bbfc61ae0706a6185afff  01-cover.png
2af668b1e3a4eded6d4bf0a09651105a3338ca423f658b7c0c6cc5eff72fd2e8  02-preview-1.png
b619fd4c81e1ea60677716bcb1379634466cbb5db200f16b1d3c01541d43979b  03-preview-2.png
ab03e3c042a77fb548ef6b8fef15e5b51b01c186e414c1ab7c2a3de551512d1e  04-preview-3.png
```
`下週族群風向`（`friday_carousel`，新增）
```
426d63fc0bfb0209e9129cf328254bba5c42a0aacdbead8f612f9633a4a75152  01-封面.png
e6452862196c9f8f24be7b2a90cb4495aa19d85c8de086d5a07707eb2e15aaae  02-上週開獎.png
0d7fcb8f585598fcd07597f433d411a6f46a7521d710d0845f718bd66547b10c  03-籌碼矩陣.png
f68dc41bdc4ece00702a9f4ac34a81d73b5edffae7fa70483f157c96af56eded  04-排行.png
```

**全部 12 張與我前輪 review 記錄的值逐字相同**（前 8 張比對 `claude-final-content-review.md` §B 的 16 碼前綴，後 4 張比對 `claude-three-card-approval.md` 的 full SHA）。既然沒變，依 root 授權不重產 240 縮圖、不重跑逐張目視；我這輪只為了驗 B1 另外開了兩張封面實圖看（見 §4）。

Gate receipt：`visual-signoff.json` `58a69bf5…d80360`、`card-process-receipt.json` `3ed6f29d…750511`、`deliverables.json` `beca37b6…4fcbbe`、`published-calls.json` `c68aae7b…390cfc`。`deliverables.json` 與 root 補充 B 讀回的值相同。

---

## 3. source 與 snapshot 的分類：接受，並自己驗過分界

工具把兩類分開：

- **render 前輸入（root source）**：`market-pack.json`、`biaotai-scan.json` 走 `ROOT_SOURCE_KEYS_BY_ROLE` 的具名 allow-list。
- **render 後衍生快照（derived snapshot）**：`published-calls.json` 走獨立的 `DERIVED_SNAPSHOT_SOURCE_KEYS`（`:306`）與 `derivedSnapshotDescriptor`（`:1246`），**不進** render-input allow-list、不進 `declaredRootArtifactValues()`。

我讀 `:1246–1322` 原文後自己重驗它宣稱的每一項，用真 EP52 檔案：

| 檢查 | 我的獨立驗證 |
| --- | --- |
| `snap.episode === 'EP52'` | 真檔為 `EP52` |
| 未發布 | `published_at=null`、`published_urls=[]`、`published_versions=[]` |
| `card_source` exact 綁 canonical HTML | `ep52/下週族群風向/EP52-下週族群風向.html`，與 `deliverables.artifacts.friday_carousel.source_html` 相符 |
| `card_html_sha256` 對得上真 HTML | 我自己 hash 該 HTML = `b8b8d95aad110daa78ff2aba9efd47ed4d8e02851650a8ade09a97045186200e`，與 snapshot 欄位逐字相同 |
| assets 恰好 = friday 四張、逐張 sha256／bytes | 四筆 sha256 與我 §2 自己 hash 的四張逐字相同 |
| snapshot 本體進 subject | descriptor 帶 `snapshot_sha256`（`:1318`，record 當下重讀磁碟），再由 `buildScopeExtensionSubject`（`:1592`）綁進 subject |

最後一項是關鍵：**snapshot 是整檔 hash 進 subject 的**，所以它裡面任何欄位（`calls`／`disclosure`／`window`）被動一個 byte，subject 就變，兩份簽名同時作廢。這把「descriptor 只逐欄驗身分、其餘欄位沒人管」這個我原本想提的洞補掉了。

我另外自己確認 `published-calls.json` 本來就在 `SOURCES` 清單（`:176–184`），所以它同時也被 `current_state.source_hashes_sha256` 綁住，record 之後會進 receipt 的 `source_hashes`、之後任何漂移改由既有 source-drift guard 擋。

---

## 4. 反駁 root 的 B1：實圖看過，不成立 P1

root 要我攻的是兩件事：卡面會不會被讀成「週日價格」，以及全週變動會不會被歸因到單一財報。我開了 `上週大小事開獎-01-cover.png` 與 `每週台股大小事-01-cover.png` 兩張 1080 實圖，加上逐檔文字核對：

**(a) 週日價格誤讀 — 不成立。** 事件組封面上，那條 9/6 的線標籤是 `事件窗｜2026-08-31(Mon) 至 2026-09-06(Sun)`，用小字灰色排在**「兩件消息＋一次台股檢查，價格看到 2026-09-04(Fri)」這行大字正下方**。兩條線同框、上大下小，價格截點的字級明顯較大。頁尾另寫 `資料回收 2026-09-06(Sun)`，用的是「資料回收」不是「價格」。`caption.md` 第 7 行再獨立寫一次「價格資料截至 2026-09-04(Fri) 官方收盤」。三個位置都標了，而且沒有任何一個地方把 9/6 掛在價格上。

預告組封面的 `事件窗` 是 `2026-09-07(Mon) 至 2026-09-11(Fri)`（下週），頁尾 `資料截至 2026-09-06(Sun)` 指的是編製收資料日；該卡唯一的價格宣稱自己帶日期（「2026-09-04(Fri) 收盤漲停」）。也不會誤讀。

**(b) 全週歸因單一財報 — 不成立，而且卡面本身有反向保護。** review-3-close 的 `fact` 明寫「比較窗在 2026-08-28(Fri) 就先設定」，`footer_note` 再寫「兩組名單在 2026-08-28(Fri) 就固定，事後沒有換過」。窗口與名單都**早於**博通財報（美國 9/2 盤後／台灣 9/3），所以結構上就不是事後拿財報去解釋全週。`watch` 欄把單日（9/3 等權 −7.88%）與整週（−8.73%）分成兩句，`caption.md` 第 3 行同樣分開列。`audience-brief.json` 的 `上週大小事開獎` scope 甚至把「避免把全週跌幅當成單一財報事件的因果」直接寫成該組的 payoff 條件。

我自己重算過 −8.73%：南電 1220→1055（−13.52%）、欣興 999→902（−9.71%）、景碩 844→819（−2.96%），等權平均 −8.73%，跟卡面逐位相符。

**(c) 高力沒有灌進七筆。** `下週族群風向/card-data.json` 的 `score.counts` 是 `{大中:0, 中:1, 失準:6, 平手:0}`，合計 7 筆、命中率 14.3%，代號不含 8996。`每週台股大小事/caption.md` 第 15 行另外明寫「高力屬事件與動能追蹤；四象限選股的七筆對帳另按原條件完整列出」。單日 9.7% 與 8/28→9/4 的 2.77% 在 caption 第 3、5 行分列，措辭是「有了後續價格的印證」，不是預告漲停。

**B1 我沒有 P1，也不建議把已各自標明的兩個窗口硬併成同一個窗口。**

---

## 5. 反駁 derived snapshot：找到的是邊界，不是負例

root 要我攻「作者的 derived snapshot 是否仍漏了 current artifact identity 的真負例」。我找了四個方向，逐一交代結論：

1. **assets 用 basename 比對**（`:1284` `path.basename`）。看起來是弱點，但 `expectedImages` 來自 `declaredRoleArtifacts('friday_carousel')` 的完整 rel，多／少／重複／跨 role 都各有拒絕分支，而三個子夾的檔名本來就帶 scope 前綴，撞名不可構造。**不是負例。**
2. **`deliverables.json` 在 scope-extend 的新增來源檢查裡被整份豁免**（Codex F3）。它決定 role↔檔案的對應，理論上動它就能換掉 snapshot 的比對基準。但它同時在 `SOURCES` 裡，其 hash 進 `current_state.source_hashes_sha256`，`card_roles_sha256` 也另外綁一次；動它 subject 就變。**不是負例。**
3. **`epArg` 大小寫**：`expectedCardSource` 用 CLI 傳進來的 `epArg` 原字串拼，`snap.episode` 比的是 `epArg.toUpperCase()`。若 writer 打 `EP52`，路徑對不上會直接拒絕。**fail-closed，不是負例。**
4. **snapshot 內容 ↔ 卡面內容一致性**：`derivedSnapshotDescriptor` 只驗身分（episode／HTML／四張圖／未發布），**不驗** `snap.calls` 是否等於卡③④實際點名。這是真的沒驗，但守它的是另一支 gate。我自己跑 `node tools/verify-published-calls.mjs ep52` → exit 0、`PASS: EP52 snapshot 完整（計分 5 檔／回顧 5 筆／PNG 4 張指紋相符）`；並自己把 `published-calls.calls` 與 `card-data.json` 對過：`2455/Q2`、`3211/Q3`、`1714/Q3`、`3491/Q4`、`6831/Q4`，`empty_quadrants=[1]`，完全一致。**我沒有拿「有別的 gate 擋得住」當通過理由，是真的把那支 gate 跑出來看。**

**結論：我接受作者／root 這版 derived snapshot 的邊界，沒有新的 P1，也不另開一般性 schema 專案。**

---

## 6. 我接受但要寫進紀錄的三個殘留（都不是 P1）

1. **`--reason` 不在 subject 裡。** `buildScopeExtensionSubject`（`:1576–1606`）的欄位是 schema／episode／before／after／added_cards／added_roles／added_root_sources／derived_snapshots／refreshed_scopes／current_state／gate_receipts——沒有 reason。所以「授權理由」不受兩份簽名保護，只落在 audit 外層。Codex C2 早已點名，root 選擇不修；我同意這輪不修，但任何文件都不該宣稱 reason 有被 subject 綁住。
2. **`--font-rebaseline` 的 before／after 不在 subject 裡。** `canonicalRendererProjection`（`:390`）只取 `shared` 與 `episode_local`，`font_files` 不在其中；字型 URL／path／sha256／declared_in 只進 audit，而 audit 是簽名通過後才寫的。也就是說：同一個 subject SHA，在字型有變與沒變兩種情況下是一樣的。**這輪沒有實際曝險，我自己驗過**——我把 prior receipt 的四筆 `font_files` 逐筆對真磁碟重算 sha256：

   ```
   Gloock-Regular.ttf            e86b4ce6…fe960  match
   IBMPlexMono-Bold.ttf          dbd2a2fb…f2eea  match
   IBMPlexMono-Regular.ttf       ab08018c…7810cd match
   NotoSansTC-VariableFont_wght.ttf 6ce0f80c…45ac6 match
   ```

   四支 binary 全部與 prior 逐位相同，prior 的 `declared_in` 也確實只有 weekly 那份 HTML。所以本次 `canonicalFontSetChanged=true` 只可能來自 `declared_in` 新增 event／Friday HTML，與 Google remote subset 無關。這是我自己算的，不是核 root 的報告。
3. **`--scope-extend` 在鑄 subject 前只實跑 visual-signoff 與 card-process 兩關**（`:2036–2038`），沒有跑 card QA、weekly release、published-calls 驗證。這輪的補救是我自己把那三關跑出來（見 §7），但這是人跑的，不是 writer 路徑強制的。

---

## 7. 哪些 gate 是我自己跑的、哪些是核原報告

**我自己實跑（本輪、本機、read-only，全部 exit 0）：**

| 指令 | 結果 |
| --- | --- |
| `node tools/check-visual-signoff.mjs ep52` | `✅ 12 張卡圖全部有具名簽核且未再變動` |
| `node tools/check-card-process.mjs ep52` | 三 scope 各 1 份卡面 source，audited 9／14／9 筆 |
| `node tools/check-card-qa.mjs ep52` | 卡 HTML 3 份、三 scope 各 4 張 1080x1080，全過 |
| `node tools/check-weekly-taiwan-watch.mjs ep52 --slot fri --stage release` | 兩組實際 materialized scope、8 張逐張列出 |
| `node tools/check-biaotai-card-disclosure.mjs ep52` | `lane=hybrid_research_q1_scanner_q234`，與 prior-ledger authority 相符 |
| `node tools/check-biaotai-disclosure.mjs ep52` | 歷史配對逐筆列出 |
| `node tools/check-forecast-contracts.mjs ep52` | Q2 1 檔／Q3 2 檔／Q4 2 檔，窗口 2026-09-07→2026-09-11 |
| `node tools/verify-published-calls.mjs ep52` | 計分 5 檔／回顧 5 筆／PNG 4 張指紋相符、`published_at=尚未公開` |
| scope-extend probe ×2 | exit 2、subject 519f823c…、receipt 前後不變 |

跑完後我重新 hash 了 receipt、工具、四份 gate JSON 與 12 張 PNG，全部與跑之前相同——上面這些指令沒有寫任何東西。

**我沒有自己跑、只核原報告（明白標示，不冒認）：**

- `node --test tools/check-card-source-alignment.test.mjs` 全套 126 項：root 的 `codex-snapshot-last-mile-decision.md` 與 `codex-scope-code-review.md` 補充 D 記錄的結果。root 授權本輪不重跑，我沒跑就不宣稱跑過。
- root 的 TDD 三條紅→綠、以及 `derivedSnapshotRole` 恆 null 的 mutation：作者原文記錄，我核了敘述與 source 一致，但沒有自己執行 mutation。
- 前 8 張的逐張 240 目視：`claude-final-content-review.md` §B 前輪已做，本輪 SHA 未變故未重做。

---

## 8. Concede ／ Refute

**Concede（我讓步的）**

- 接受 root 對「同批新增兩個 role」的裁定。前作者 `addedRoles.size === 1` 那條門檻確實與本次真形狀矛盾：本集就是 `weekly_event_review` ＋ `friday_carousel` 同批。改成 `addedRoles.has('friday_carousel')`（`:1422`）之後，snapshot 仍只 exact 綁 Friday 四張，其他新增 role 不參與 snapshot identity——我讀過 `derivedSnapshotDescriptor` 全文，確認它不會因為放寬 size 就去認領 event 的卡。
- 接受前作者把「未帶 `--refresh-scope` 產生的兩項漂移」寫成新發現是誤判。那是既有 CLI 能力的參數問題，root 這次的正確參數組合已經把它收掉——我這輪 probe 帶齊旗標，那兩條錯誤沒有再出現。
- 接受 `snapshot.episode` 檢查是必要補丁。我在當前 source `:1252` 讀到它已存在。
- 接受 B1／B2 是 root 的整合裁定，不是要使用者再選一次的決策；`上週大小事開獎` 只有一份目錄，公開名稱仍是《大小事後來呢》，我這輪讀回一致。
- 接受不為 remote Google subset 的歷史逐檔比對背書：prior receipt 裡沒有 remoteResources 清單，誰都推不出「每個歷史 subset binary 都相同」。本輪只宣稱本地四支字型 binary 未變。

**Refute（我不同意或要修正的說法）**

- 不同意把「subject 已經綁住這次授權的全部條件」講成完整事實。§6.1／§6.2 兩項（reason、font_files）確實不在 subject 內。這不影響本次 PASS，但寫進任何交付敘述時要照實講。
- 不同意 `derivedSnapshotDescriptor` 可以被描述成「驗過 snapshot 內容正確」。它驗的是身分，內容一致性靠 `verify-published-calls.mjs`。兩者不能互相替代，我把後者跑出來才簽。
- 不同意 root 對 B1 的疑慮成立（見 §4）。三處標示 + 預設窗口早於財報，卡面沒有製造誤讀。

---

## 9. 我簽的範圍（與明確不簽的部分）

**簽：** 本地 12 張卡（三組）的 current artifact 身分、來源／像素／role 綁定、derived snapshot 分類與身分、`--refresh-scope 每週台股大小事` 與 `--font-rebaseline`（declared_in only）的正當性，以及上列 subject SHA `519f823c…` 就是我這輪真跑出來、也對得上我逐項獨立驗過的 current 狀態。

**不簽：** IG／Notion 發布（`published_at` 仍為 null、URL 陣列仍為空，本機未發布）、整集音訊或 pipeline READY、Codex 的簽核、`card-process-receipt.json` 裡記的 `Claude Sonnet` 那筆前輪身分（那不是我這輪的簽名，我是 Claude Opus）、以及我 §7 明列沒有自己跑的那幾項。

本檔寫完即交付，正式 writer 由 root 執行；我不跑 writer、不合併、不推送。

Claude Opus · anthropic/claude

---

## 10. 附錄 · 本檔自己通過工具的 evidence parser（我實跑）

為了不交一份「看起來像簽名、機器卻讀不進去」的檔案，我把本檔當成 `--review-evidence` 餵回工具驗一次（故意同一份傳兩次，讓它必然停在成對檢查、不可能寫入）：

```
node tools/check-card-source-alignment.mjs ep52 --record --scope-extend \
  --refresh-scope 每週台股大小事 --font-rebaseline --reviewed-by Codex \
  --review-evidence reviews/claude-ep52-three-card-scope-final.md \
  --review-evidence reviews/claude-ep52-three-card-scope-final.md \
  --reason '...'
```

```
SCOPE_EXTENSION_SUBJECT_SHA256=519f823c06619d65c424e8d535f8b3e60b67c206eb4bb87d9f801a6d73a6548b
RECORD 中止：scope extension review evidence 無效：兩份 --review-evidence 必須是不同檔案、inode 與內容
```

它停在**成對**檢查，代表前面幾關都過了：四個 marker 各恰好一筆、身分字串解析成 `anthropic/claude` family、以及 `rendererReviewEvidence`（`:513–515`）那條「evidence 綁的 subject 必須 exact 等於 current subject」的檢查。receipt 仍為 `82d4c39e…7ce44`，未寫入。

剩下唯一缺的就是 Codex 那份 `openai/codex` family 的對應檔；兩份齊了 root 就能跑正式 writer。
