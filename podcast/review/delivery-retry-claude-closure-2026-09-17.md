# Claude 最後定點複驗（closure）｜2026-09-17 02:52:01 本機

reviewer：由 `scripts/launch-claude.sh --local --print` 呼叫的 Claude（依 brief）
methodology：`local-source-and-tests`；只讀三檔＋一支純函式探針（`closure-probe.mjs`，只 import `lib/cowork-editorial-review.mjs`，零寫入 repo）；**零 live／Cowork commit／VM／launchd／Notion 證據**
範圍：`closure-review-brief.md` 三檔；不碰 EP55／Notion／registry／raw；未重跑 `test:podcast-runtime`（brief 限 delivery test）；舊報告 `claude-fix-review.md` 未改。
self-media HEAD 仍 `5e9de6e`；runner／test／workflow 三檔皆 `??` 未追蹤，SHA 為工作樹值，無 git blob。

## 0. 結論：**ACCEPT**

| 項目 | 裁決 |
|---|---|
| REVIEW_BUDGET_ACTION 回填 next_action＋note | ACCEPT：cap 路徑 L199-203 與 catch 路徑 L306/L308 皆回填；attempts 上限、`awaiting_revision` 語意未動（diff 對上版 `e555a89c` 只有 L21 常數、L199-203、L305-308 三處） |
| 無重收費 | ACCEPT：cap 路徑在 `attempts++`（L204）與 `release`（L207）之前 return；catch 路徑不呼叫 `exec`；測試斷言三版合計 models=4、技術失敗 3 次 models=2 |
| 無新寫入 | ACCEPT：唯一新增寫入是 review.md 的 note；review.md 不在 input 指紋內（L178/L190 delete），`$cowork_self_review` 只數錨定 fence；cap 路徑持 guard（L146 取、finally 釋）故 note 不走 pending_feedback |
| 不破壞自審 | ACCEPT：REVIEW_BUDGET_ACTION 無反引號，且仍經 L165 `&#96;` 實體化；探針對「合法自審 block＋catch note＋cap note」跑真 `validateCoworkSelfReview` → `ok=true`，fence 數維持 1 |
| 重試不追加相同 note | ACCEPT：L167 `source.includes(message)` 對轉換後（`> ` 前綴）字串去重；探針確認 cap note 對 catch note **不**誤判為已存在（前綴不同，cap 會 append 一次），對自身重複輪詢判已存在（不再 append）；測試 L146-148 `capFeedback` 相等 |
| workflow L133 同步 | ACCEPT：L133 段含「額度用完時 `next_action` 與同集 review 明寫交 Code 檢查，不自動擴大費用」「反引號編碼為 HTML entity」「延後釋鎖的回饋也走相同規則」，與 runner 行為一致 |

## 1. 實跑

```
cwd: docs/self-media
node --test podcast/tools/run-podcast-delivery-job.test.mjs   exit=0
ℹ tests 16  ℹ pass 16  ℹ fail 0  ℹ skipped 0
（原始輸出 closure-runner-tests.log；跑前後 git status --short podcast/ 相同，測試只寫 mkdtemp）
node closure-probe.mjs   exit=0
validator before notes ok= true after catch+cap notes ok= true
cap note deduped against catch note? false   cap note dedup on repeat poll? true   fence count 1
```

## 2. 指紋事實更正

- **現版事實**：`deliveryInputs` 的 Set（現版 **L43**，上版 L42；因 L21 新增常數整檔下移一行）明確含 `${ep}/cowork/recording-completed.json` 與 `${ep}/recording-binding.json`。marker 出現 → 指紋變 → `unchanged()`（L189-192）為 false → L249／L265／L273／L283 四道檢查任一擋下。gate 期間出現走 L273 `DELIVERY_INPUT_CHANGED_AFTER_GATE`，Notion 未開（測試「recording completion during recording gate」：remoteWrites 0、無 receipt）。
- **對 brief 引述的更正**：我上一份 `claude-fix-review.md` §「錄音出現時會否採用？」原文寫的是「`deliveryInputs` 第 42 行的檔案集合**已含** `${ep}/cowork/recording-completed.json` 與 `${ep}/recording-binding.json`，marker 一出現 `unchanged()` 即 false」；`grep -n "不知\|為何\|未加入"` 對該檔與 `claude-review.md` 皆零命中。brief 所述「未加入且不知為何 test 紅」不在我的報告內。要更正的事實本身雙方一致，故本輪只做重申，不改舊檔。
- **同意 brief 的三個否定**：這不是 `check-recording-ready.mjs` 自身檢查（該檔不讀 marker）；不是跨程序原子鎖（unchanged 與緊接的 adopt／Notion 呼叫之間仍有毫秒級窗口）；L283 只擋 receipt 與 DELIVERED，**已開始的 Notion 遠端寫入不會回滾**。

## 3. 觀察（非缺陷，不擋 ACCEPT）

1. 第二版 REJECT 時 catch note 已含 REVIEW_BUDGET_ACTION（L308 尾插），第三版 cap 再 append 一條獨立 cap note；Cowork 面會看到兩次相同文字（不同前綴）。合 brief「第二次立即訊息＋第三版 cap」設計，只是資訊重複。
2. catch 路徑 L306 的條件是 `attempts >= 2` 而非「本輪剛用完」：prior 已 attempts=2、新版又在 L183 因 receipt 錯誤 throw 時也會回填預算文字。語意仍正確（額度確實已盡），提一下讓文案不被誤讀成「這次錯是額度造成」。
3. 預算 note 對 validator 的 witness 在本輪只由探針與程式閱讀證明；正式測試 L141 只 `match` 文字，未在 cap 後呼叫 `validateCoworkSelfReview`。既有「review feedback cannot inject」測試涵蓋同一 note() 通道，且常數無反引號，故不要求補。

## 4. 未驗（明講）

- 未跑 `npm run test:podcast-runtime` 全套（brief 限單檔；上輪 302/302 為 `e555a89c` 版）。
- 零 Cowork device_commit_files／CAS、launchd／VM 自然排程、真 EP55 root、Notion、`launch-claude.sh` wrapper 證據。
- 未做 mutation（brief 要求約 2 分鐘定點複驗）；本輪三處 diff 各有對應正式測試斷言（L140-141、L143-148、L153），可反證性由 diff 對讀確認，非實跑 mutant。
- 上輪 P3 清單其餘項（兩套 fence regex、F8 夾帶 hunk、F3/F4/F6/F9）狀態不變，未重查。

## 最終收據（2026-09-17 02:52:01 本機，報告寫完後重算）

```
50fe634d8a69243e96f43636903d73c530d34cf7a2bcf7edf866a31b5b5e0e85  25163  podcast/tools/run-podcast-delivery-job.mjs
66074b47ad3da2304f7cb68c6e345cf1005ac21fa4d707e7a5d4f8c73f3ee69a  20089  podcast/tools/run-podcast-delivery-job.test.mjs
0ed5fa24ef1e0d653213607dc9b7d7d0a38f266c9f381d15031eaebaf3baba7f  57533  podcast/cowork-workflow.md
git: HEAD 5e9de6e; 三檔皆 untracked (??)
delivery test: ℹ tests 16 ℹ pass 16 ℹ fail 0  exit=0
```
