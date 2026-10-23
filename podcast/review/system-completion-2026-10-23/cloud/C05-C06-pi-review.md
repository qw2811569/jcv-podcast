# C05／C06 Pi 獨立反證：REJECT

僅審 `task_e_6adafedba91483239d1262b665d5c493` 的當版六檔；未實作、自修、Git、派模型、連網或操作正式。原空 dispatch 不算實作。完整逐檔 pin、argv／stdout／stderr／exit、限制見 [JSON](C05-C06-pi-review.json)；原件在 [C05-C06-pi-review/](C05-C06-pi-review/)。這是一次獨立 review，不代簽 formal/native／全包完工。

## 阻擋反例

### R1：同一原料漂移，T−1 說 READY，brief resolver 卻拒收

來源：`podcast/tools/check-industry-q4-due.mjs:43–48`、`build-cowork-brief.mjs:607–614`。

G1 使用**明標 synthetic** W08／10-28 fixture，先證 baseline 正常；只修改 opportunity raw bytes，保留 result 宣告的舊 SHA：

- 真 CLI `check-industry-q4-due.mjs --episode ep67 --today 2026-10-27 --root <scratch>`：**exit 0／`Q4_RECHECK_READY`**。
- 同一 fixture 的真 `resolveIndustryInputs`：**拒絕 `industry_q4_recheck source SHA 漂移`**。

所以兩個 production consumer 並未共用同一個「已驗來源」判準；新測試綠不能消除此反例。原始輸出：`G1.result.json` 的兩個 `raw SHA drift` cases。

### R2：W08 能採用改標的 9 月結果，空 refs 也可得 current rulers

來源：`podcast/tools/build-cowork-brief.mjs:474–494,607–614`。

同一 G1 fixture 設 W08 adopted、sector=ccl，但 due 改成 `2026-09-29(Tue)`，result.as_of=`2026-09-30(Wed)`，沿用 W04 舊三尺、`source_refs:[]`：

- 真 industry resolver 接受，`currentRulers` 非 null、bound adoption sources 為空。
- 10/27 真 T−1 CLI 仍 exit 0／`Q4_RECHECK_READY`。
- 另把 result 日期寫成錯誤星期 `2026-10-27(Fri)`，真 resolver 也接受。

這證明當週與真日期／來源門檻不足。**沒有聲稱已完成 writing 整合或舊現金已變成本人交易**：`industryWeekSections` 仍把 W08 寫成 provisional、使用 9/30 排程截點；前向 adopted 語意到完整 brief/context 也未證成。

### R3：外層 receipt 身分對，跨集舊 payload 仍可重用（有界防禦負例）

來源：`podcast/tools/run-podcast-author-job.mjs:761–771`。

G2 明確 seed synthetic prior state：外層 ep56／16:30／attempt1 與檔案 SHA 正確，內文卻是 ep54／9-11 的公開 metadata。真 `runAuthorJob` 回 `SELF_REVIEWED_DRAFT`，capture spy=0、model spies=2；模型提示收到舊 description 及 `reused:true`。

這是**不一致 cache 的負例，不是假稱正常 producer 會產生該 state**。此案沿既有測試 fixture 的 staged lifecycle inspector；被測 author consumer 本身未 mock，亦不冒充真 brief/checker 的全鏈驗證。應核 cached body 身分，否則刷新或明示 stale/unavailable。

## 實際守住的邊界

- Provisional research 可讀，`currentRulers:null`；錯 week、研究者自審均拒收。
- G2 同窗兩 phase capture 1 次，writing 提示為 reused、原 captured_at 不改。
- 跨窗刷新失敗為 unavailable，原 capture 檔 SHA 保留，usage history 前綴保留；未增加原額度。
- **EP65 真 `inspectCoworkHandoff`＋真 author**：合法 `recording-completed.json`、沒有 binding，回 `RECORDED_PROTECTED`；capture=0、model=0、fixture 全部檔案 SHA 不變。
- W04 既有 direct tests 通過；但不擴稱歷史完整 brief bytes／C03 整合均已通過。

## 不造資料，具名保留的 GAP

1. **EP64 真 v3 CASH 九 refs → 真 brief/checker/context 尚未證成。** 原 issuance SHA exact，九筆宣告完整記錄，八筆找到 exact bytes；缺 `ep64/editorial-intake-sources/preclose/sector-board.preclose.json`，原 SHA `0ddf1a36f600b2cd6857cc8f3fe86912e4bc5089f868b0b36988194e94f877c6`，在指定 packet／本地 canonical 均不存在。
   - 真 strategy checker 沒有 stub；在組裝的完整 index closure 先停於 `ep50 settlement 官方價格證據未通過回讀：research-mainline price evidence：ep52/definition-lock.json 不存在或不是一般檔案`。
   - **這個第一錯誤包含 harness closure 尚未收集的檔**（本地 `ep52/definition-lock.json` 存在），不能說是 EP64 原件自身被 authority 判錯；另有 exact ep62 settlement 等缺件，詳 G1 missing 清單。未縮 index、改日曆、刪 refs 或製造 metadata 強行過。
2. **Prior-debt canonical producer GAP。** 原稿 SHA `ad45ab…` 不變，只作 contextual historical source review。`currentResearchReceipts` 確有 builder caller（`:2147`），但需 `forecast.previous_review_ref`；本輪未提供 canonical producer／metadata 權威。production `.mjs` 有界 literal 搜尋只找到 reader，不能簽已接線／Done，也未造 owner PASS。EP65 actual 缺件不由 DRAFT／description 補成 actual。
3. **限定三 suites 未全綠／未完整驗證。** 三檔同一次 `node --test --test-concurrency=1 ...`，exit 1，reported tests134／pass95／fail39／skip0：builder suite import 缺 `ajv`；author 另受 reviewer 初版 Landlock 未允許 `/dev/null` 的 EACCES 影響。**這些不是宣判 source regression。** 未安裝、未連網、未重跑 suites；只修 review harness 的 sandbox allowance 後跑 G1/G2。原 argv/stdout/exit 全保留。
4. **完整兩 phase builder/checker/context、C03 runtime regression 未證成。** 未再跑封版 C03 probe，未刪 contextrefs、未把 strategy／brief checker mock 成 `ok:true`。
5. **真 W08 adopted／native ep67 未提供。** synthetic ep67 僅在 `/tmp`；8035-byte native registry 原 pin 保留，未把本地 active 當正式身分。

## 保全與執行界線

- 共用 context：PASS，revision84；physical cwd 為指定 worktree，host 為開發 `jcv-code-dev…`。graph tools coverage excluded/not_tracked，故按實讀 source／bounded rg，沒有用 graph absence 下結論。
- Full diff 原件 **53596 bytes**、SHA **`117a603e946fb4b5030993fd343edaddc28e5ac58607581b00515bfbde6ba72b`** 已核；recovery 六檔 after pins 逐筆前後相同，不用 HEAD 代替。
- 工具／data／權威 docs／registry／既有 EP66 packet 等 **1691 個原檔** 前後均未改或消失。snapshot 後多出三份 EP66 review 文件，位於 reviewer write allowlist 外；只列 concurrent additions，未刪、未接管、未代簽。不能把全集合不同誤寫成全部相同。
- 2 組 harness；初版 fixture 的 registry／marker 缺欄位及原輸出另存 `*.initial.*`，修正的只是 review fixture，不是 consumer/source 或另一輪產品修復。
- capture／model 僅 I/O spies，真 upstream／FinMind／model／正式 writes 均 0。測試子程序受 Landlock 寫入 allowlist 與繼承的 seccomp connect/sendto deny；未操作外部 checkout、VM、timer、通知或正式。

**處置：REJECT。** root 可依 R1／R2 的最小反例決定最多一輪定點修復；R3 及缺原件／producer／整合證據各自處理。本 reviewer 不自修、不再派工。缺正式證據不能由 fixture 或測試 exit0 代簽。

重跑限定 probes（會建立新的 `/tmp` fixture，不會跑 full suite）：

```sh
E=podcast/review/system-completion-2026-10-23/cloud/C05-C06-pi-review
python3 "$E/sandbox.py" G1 node "$E/G1.mjs"
python3 "$E/sandbox.py" G2 node "$E/G2.mjs"
```
