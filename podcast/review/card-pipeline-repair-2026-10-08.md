# EP61 圖卡與錄前流程事故修復紀錄（2026-10-07～09）

本人指示：「你跟codex還有pi全面地把這些問題修復好，記得活用skills」。實作 Claude Code（R1/R2/R4/R5/R6/R7/R8）與 Codex（R3、週五字型），審查 Codex 與 Pi 交叉進行；每項先寫失敗測試、在舊版確認紅燈再修。branch `migration/podcast-standalone-20261007`，base `14b1bbe`。

## 發生了什麼（台北時間）

| 時間 | 事實 |
|---|---|
| 10/07 白天 | Podcast 搬到獨立 repo，在 `jcv-code-dev` 臨時跑一天；只開錄前五條 lane，圖卡 lane 未開。 |
| 16:15–16:17 | 錄音日 10/7 收盤的 `market-pack.json`、`sector-board.json` 已就緒。 |
| 16:30–19:33 | 錯過 preclose 走 late-start，候選底凍結到 10/6；主筆照「明說不含錄音日」寫第一段；送審第 6 輪 Codex 要求修受眾簡報與研究包窗口，修法是把研究包縮成兩日配合稿；19:33 DELIVERED。 |
| 19:44–20:20 | 本人另一 session 改 EP59 承接段落；staged 稿改了但未同步重簽自審，author runner 自動開付費寫稿輪；delivery 改版重建 state 時遺失自家 receipt SHA，判成本人手改並清掉上一版採用證據。 |
| 19:52 | 依本人「以後再vm這裡做圖卡」加開 cards lane（R060）。 |
| 19:52–23:00 | 圖卡每 10 分鐘檢查，都因受眾簡報送審修訂沒有圖卡認可的證據而等待；事後補寫證明被安全分類器拒絕。 |
| 23:03–23:14 | 手動出族群榜：78 字驗證點溢出、無 card-verdict 掉回內建觀點句（本人：「這很ai」），補 verdict 後出圖。 |
| 23:36 | 開發中改了 manifest 綁定程式而未即時重 pin，author lane 啟動失敗並發出一則警示（與節目內容無關）。 |
| 10/08–09 | 本修復；期間主責兩次結束回合等背景完成通知而閒置（已記入 memory：不再閒置等待）。 |

## 根因與修復

| # | 根因 | 修復 commit | 驗證 |
|---|---|---|---|
| 1 | 臨時 VM 只搬錄前 lane，圖卡 lane 未開 | `c95b9af`（expire 一併停 cards、README、manifest 重 pin；之後每輪修正都重 pin） | R060；manifest `verifyRuntime` 通過 |
| 2 | 週三兩支 renderer 寫死 `~/Library/Fonts` | `76fca8d`、`3ee8698`（對帳單收據補綁字型模組） | `card-renderers-linux.test.mjs`：舊版紅、新版綠 |
| 3 | 系統瀏覽器 fallback 只列 macOS | `ad06b20` | 平台選路與可執行檢查 |
| 4 | 週五模板殘留 Google Fonts import 與 vendor 字型同名衝突 | `6b4c49d`（Codex） | 週五 renderer 舊版 11 fail → 全過 |
| 5 | delivery 改版重建 state 不繼承自家 receipt SHA，採用證據消失 | `5250559`、`6c03650`、`6bd7e55`、`51e4205`、`f86b67a`、`5cad5e1` | 重現 EP61 錯誤；跨集／壞 state／falsy state／遺失收據／pending 反例 |
| 6 | 受眾簡報送審修訂沒有採用當下證據 | `05fbe97`、`aef7967`、`58b1e0e`、`fd09492`、`f86b67a`、`5cad5e1`、`3ce9eb7`、`b6d0385`、`5f6f0f7`、`19cd9ac`、`ebcd993`、`b5fc246` | `lib/audience-brief-revision.test.mjs` 29 項：完整 acceptance 形狀、三件快照綁採用版本、本集作者身分、context 由封存 brief／方法快照逐 byte 重建、diff 由真基準輪次重建、孤兒收據、symlink、來源鏈；`lib/revision-baseline.test.mjs` 6 項與 delivery 4 項：退稿原文須照抄被退版本的快照指紋，換基準重算全部 hash 仍被擋，混入壞審查原文項目被擋，沒照抄就回全稿；EP62 起兩份簽收原文須照抄審查範圍指紋，把差異重審改標成全稿並重算收據仍被擋 |
| 7 | 無 verdict 時族群榜自動下「領／散」與內建觀點句；presentation 驗證點不換行且 gate 只量元素框 | `edf766b`、`956a0a7`、`58b1e0e` | renderer 與 card 測試；EP61 重出 JPG byte-identical |
| 8 | late-start 規則把週三第一段限制在前一天，且是可選投影 | `dbe9041`、`e3b562d`、`42fd37a`（Codex）、`ad7b7a1`、`fd09492`、`f86b67a`（接線）、R059 `d4a41ea` | R3 受影響測試、`r059-delivery-card-integration.test.mjs` 12 項真來源整合（Codex，mutation 12/12 紅） |
| 9 | EP62 起單位更正無法限制夾帶 | `fd09492` | EP62 Friday 反例 |
| 10 | 遷移未帶 `data/raw` 原件 | `d60c024` 清單、`53ba274` 自 `.retired` 逐檔 SHA 驗證恢復 206 檔 | 恢復收據 |
| 11 | rollover 測試沒有 workspace root | `aa6056a` | 測試轉綠 |
| 12 | 資料模式族群榜卡沒有任何 gate 擋，`card-verdict.json` 也沒有程式會產生（本人 R061 裁定：正式卡一律要有本集定調） | `b909f6b`、`1d56b73`、`74b75ce`、`dd5b669`、`98a815e`、`18a3145` | 圖卡 inventory 與交付 gate 擋資料／presentation 模式（只認 renderer 原樣文法裡唯一的卡片根節點，Linux 實畫測試確認 gate 讀到的模式＝renderer 自報）；同名 HTML 進雙方簽收；EP62 起只認綁已採用 draft.md 的本集定調，由產製者寫、雙方一起簽；每個已驗收出口在最後一次 await 後重新盤點；card job、EP62 整合（含驗收中換稿）、交付 gate 回歸 |

全套 `node --test`（3845 項）：修復前 54 fail，修復後 38 fail；剩下 38 項逐檔對照修復前都已存在，本修復沒有新增失敗。`npm run test:podcast-runtime` 1344/1344 全過；vendored validator PASS；runtime manifest 每輪重 pin（最後 `9176539`）並 `verifyRuntime` 通過。

## 仍未解決（如實列出）

- **EP61 不倒改**：已錄第一段只到 10/6；受眾簡報沒有採用當下的修訂收據，依規不補造；兩張卡（每週對帳單收據因字型模組補綁而需複核、族群榜為人工出圖並綁 verdict）都還沒經 Claude＋Codex 互審，需走人工補驗後 `run-podcast-card-job.mjs --verify-reviewed ep61`。族群榜卡為 10/2→10/7，與錄音數字不同。
- **EP58/59 舊卡**：raw 已恢復，但 post-close witness、registry projection、研究主線 index、產業地圖進度、EP59 研究包為後續合法更新，不回改；舊卡 HTML 寫死 Mac 字型路徑，Linux 無法重驗。
- **全 repo 測試既有紅燈 38 項**（base 同樣紅）：`check-card-qa-population` 19（Mac 字型 fixture）、`ci-workflow-shape` 9（新 repo 尚無 CI 設定）、`research-mainline-raw-manifest` 4、`collect-weekly-scorecard-prior` 2、`collect-reveal-scan`／`dependency-contract`／`lib/previous-friday`／`check-card-source-alignment` 各 1，與本修復無關，需另案。
- **diff 基準與審查範圍錨定的界線**：快照與範圍指紋由審查模型照抄進原文；有檔案系統寫權的人仍可連審查原文一起改寫。本修復保證的是「偽造必須改動審查者原文」，不是密碼學不可偽造。EP61 以前的簽收原文沒有範圍指紋，不追溯。
- **EP62 起新增的模型義務**：ACCEPT 漏抄範圍指紋會判審查輸出無效，走既有重試路徑（與漏抄 subject 同等），可能多花一次同版重跑。
- **單位更正**（`SOURCE_UNIT_CONVERSION_ERROR`）仍未做欄位級 diff 限制；已要求原升格完整。
- 正式 VM／Mac 接線另案；臨時 runtime 已於 2026-10-08 00:00 停用。

## 最終審查

Codex 與 Pi 各自獨立審六輪（final1–final6），原文在 `.tmp/card-repair-20261007/`（未進 repo）。每輪只修雙方指出、且能先寫成紅燈測試的缺口：

- final1–final3：補 acceptance 形狀、角色與輪次、context 逐 byte 重建、diff 由真基準重建、孤兒收據、方法快照閉包。
- final4（`19cd9ac` 後）：兩方共同指出 diff 基準只靠自算指紋。保留真退稿原文、換掉基準快照並重算全部 hash，reader 仍會收；witness 用 `.some()`，混入壞項目也會過。`ebcd993` 改成退稿原文必須照抄被退版本的快照指紋，且逐筆驗證封存的審查原文。
- final5（`ebcd993` 後）：Pi 判可收尾。Codex 另找到「把差異重審改標成全稿」的降級攻擊，不必動審查原文。`b5fc246` 改成 EP62 起兩份簽收原文都要照抄審查範圍指紋。
- final6（`b5fc246` 後）：Codex 用 EP62 真 producer 實跑降級攻擊，reader 回 `ok=false`，四個 probe 全過；Pi 靜態複核。兩方結論都是「已修、無新必修、可收尾」。

主責自驗：相關七檔全綠，`npm run test:podcast-runtime` 1344/1344，全套 38 fail 與修復前同一批，vendored validator PASS，`verifyRuntime` 通過（manifest `9176539`）。

R061（本人裁定資料模式族群榜卡不能當正式卡）另審六輪（r061、r061b–f）：
- r061（`b909f6b` 後）：兩方共同三項 P1，分別是 EP62 editorial 不綁稿、判模式的 HTML 不在簽收內且可被任意字串冒充、gate await 期間換稿仍寫已驗收。`1d56b73` 修正。
- r061b–e：模式判定一路被找到新繞法，依序是註解／script 字串、假結束標籤、plaintext／巢狀 template、結束標籤屬性、NBSP／VT 當空白、未完成標籤、class 值內 NBSP。中途試過 parse5，但它讓 delivery／tick 的 import 圖多出 npm 依賴，tools 被複製到 /tmp 執行時會失敗，因此退回。最後改成「只接受 renderer 原樣文法」（`98a815e`）與「class 字面比對」（`18a3145`）。
- r061f：兩方都判「已修、無新必修、可收尾」。主責自驗：runtime 1352/1352，全套 38 fail 同一批，真實 EP61 族群榜判 episode-verdict（manifest `07f0ef5`）。
