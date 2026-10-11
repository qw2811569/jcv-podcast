ACCEPT

**結論**：這次程式修改是對的。合格池有兩檔以上就發滿兩檔；不足兩檔就有幾檔發幾檔，零檔沿用原本的空格。不會因為不足兩檔擋掉整張卡，也不會從池外補股。UNKNOWN（資料查不到、無法判定）仍然會擋。另外有一個程式以外的落差，EP64 開集前要補（第一點）。

**環境與原件**
- `shared-context.py check` 結果 PASS（rev 10）。cwd 是 `/home/chenkuichen/app/jcv-podcast/podcast`，主機是 jcv-code-dev。
- 10 檔目前的 SHA 全部符合 `candidate.sha256`。我用 `before/` 自己重做 diff，內容跟 `candidate.diff` 相同，差別只在 diff 分段位置。

**逐項核對**

1. **preflight**（`tools/preflight-new-call.mjs:1061-1067`、`:1425-1431`）
   - builder 和 verify replay 兩處都只刪了「選中不滿兩檔就判 FAIL」那段。
   - `resolveSelectedPrefix`（:798）和 `resolvePrefixFromEvaluationMap`（:932）照舊：遇到 HARD_BLOCK 就往下一檔找，直到選滿兩檔或池用完；遇到 UNKNOWN 就停並判 FAIL。
   - 候選只來自 `provisional_rankings`。`auditPublicSeatPolicy` 會確認它等於「合格且不在冷卻中」的池，所以不可能從池外補股。
   - HEAD 版（R065 之前）本來就沒有這道兩檔門檻，所以 0/1 檔的行為等於回到現行做法。
   - 偽造檢查、union exact 檢查、Q1 cohort 的邏輯都沒有改。

2. **Python scanner**：這次只改了 docstring。
   - 第二輪讀 receipt 的地方（`scan_biaotai.py:1171-1201`）仍然擋「沒選滿卻提前停」和 UNKNOWN。
   - 選中的股票只從池內 `by_id` 取。排序、冷卻、來源規則都沒有放寬。

3. **背景舊規則對照**（`biaotai-legacy-comparison.mjs:86`）
   - 改成新、舊兩邊各「≤2 檔且 gate PASS」就收。
   - live 名單仍然必須跟 scan 完全一致，finalization、roster、profile 的嚴格檢查都還在。
   - 結算只算實際存在的席次，沒有固定六席的分母。我查過 consumer，只有 `run-slot` 和 `prepare-friday-release` 以背景方式呼叫，失敗也不擋正式卡。

4. **renderer**：本身沒改，git 無變動。Q2 零檔時仍輸出 quad-label 和 h3、沒有 q-stock；一檔就只有一檔；四頁 role 都在。

5. **EP62 唯讀示範**：我重跑的結果是 q2 只有 6672、q3 是 4979／6488、q4 是 4763／4915。這只是唯讀示範，不算 EP64 的正式 release 驗收。

**我自己跑的驗證**
- Node 三個測試檔 57/57 通過；R065 的 Python 測試 8/8 通過。
- 完整 Python suite exit 0；`npm run -s test:podcast-runtime` 1496/1496。
- 確認新測試真的抓得到錯：我用 module hook 把程式換回 `before/` 版重跑，3 個新案例都紅，原因正確（`INADMISSIBLE` vs `ISSUED`、`FAIL` vs `PASS`）。同一輪另外紅的 A3 案例全是 `before/podcast/data/sector-taxonomy.json` ENOENT，是我的 hook 讓 data 路徑指錯，跟程式無關。
- 281 檔保護清單在我跑完全部 suite 之後重算，零漂移。
- EP40／EP43 的 mtime 在開工後有變，但 git 對 HEAD 無差異，是負面 fixture 跑完用 cp 還原造成的。

**負面 fixture 失敗跟這次修改無關**
- 這個失敗不能算全域 PASS。原因是 `check-card-source-alignment.mjs:50` 只接受 `ep<N>` 形式的參數，但 `run-negative-fixtures.mjs:46` 傳的是 `.tmp-fixtures/...` 路徑。
- 兩個檔都跟 HEAD 相同，失敗發生在讀參數那一步，還沒碰到任何 R065 程式。我直接執行也重現了一樣的 exit 2。

**剩下的界線與待辦**
1. **EP64 開集前必須補（不在這次 delta 裡）**：`decisions/owner-rulings.jsonl:63` 的 R065 operationalized 仍寫「每格每週固定 2 檔不留空」，而且沒有更正筆。
   - 寫稿 agent 的 brief 會讀這份 ledger（`build-cowork-brief.mjs:1335`，EP≥55 都會帶入），所以 EP64 寫稿時可能把 Q2 只發一檔當成違反裁示。
   - 原始 owner brief（`data/biaotai-review/2026-10-11-r2/brief.md:10`）本來就寫「池不足時照現行規則」，新修正跟原意一致。
   - 最小修法：主責依 supersedes 鏈追加一筆更正，附本人原話，只更正席次不足的處理方式。
2. `demo-biaotai-r065.py` 的 `capacity_gate: 'PASS'` 是寫死的常數，所以 Python 對它的斷言只是確認欄位存在。真正證明「不足兩檔不擋卡」的是 preflight 的測試。
3. 如果 ②③④ 新、舊兩邊全部零檔，issuance 會寫出空母體，結算會在 `collect-reveal-scan.mjs:165` 失敗，最後記成 INADMISSIBLE。結果是不計分、也不造股，但跟「正常結算為零」分不出來。
4. `q3-confirmation-shadow.mjs:121/141`（凍結 v1）在 live Q3 少於兩檔時會失敗。這支只能手動跑，不在週五 gate 裡，而且是既有行為。
5. runtime manifest 裡 `scan_biaotai.py`、`preflight-new-call.mjs` 需要重 pin，comparison 和 demo 也要納入，由既有 owner 處理。這次只是開發交付，不是部署，也不是 EP64 真稿卡驗收。

我沒有改任何檔案；只在 repo 外的 scratchpad 寫了暫存檔。

`candidate.sha256` 檔自身 SHA：`f2044d8a7cf4d09e2d4ede30d368d97602d8b59a33927e86e471905629e014db`
