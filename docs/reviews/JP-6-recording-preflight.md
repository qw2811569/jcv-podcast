# JP-6：錄前預檢自動定位當集原件

> 2026-11-25 JP-78 已改：缺本人收據不再問本人、完整候選可回 READY（仍不代表可錄）。現行行為見 [recording-preflight-timing.md](recording-preflight-timing.md)；本文保留為當時紀錄。

EP71 正式預檢的 config 固定指向 ep71/r1，第四輪人工改成 r5 後又跨日選到
EP72，候選與本人依賴一起變成 UNKNOWN。本次只改預檢選路，沒有部署或修改業務資料。
依據為開發機封存的 `.tmp/ep71-1111/prod-fix-result.md` 第三、四輪、
`r4-precheck.json`、`r4-step4-execute.json`，沒有連線正式機。

## 行為與界線

- 目標集／播出日仍由原 registry／日期邏輯決定。自動候選根目錄對齊
  `run-drive-receive-tick.py` 傳給 delivery 的 `candidate_root`；現行 production
  contract 為 `<podcastDir>/data/drive-candidates`，不從其他 checkout 猜根目錄。
- 沒設 `recordingPreflight.candidateStatePath` 時，以 r 的數值順序找最新
  DELIVERED 完整輪。較新 `complete:false` 或非 DELIVERED 不淘汰完整輪；
  DELIVERED 缺 complete 保守阻擋。最新完整輪損壞、跨集、缺自審或 SHA／bytes
  不符，維持 UNKNOWN，不跳回舊完整輪。
- 同集 config 覆寫優先，仍驗 JP-3 的舊輪、跨集、路徑、三稿 SHA／bytes。
  指向別集的覆寫會在 `notes` 列出設定名與「config 指別集已忽略」，改查當集。
  標準路徑可直接辨識集數；相容非標準覆寫路徑時，只讀其受限原件的 episode。
  無法辨識／損壞的覆寫不會被靜默繞過。
- 本人依賴沒有覆寫或覆寫屬別集時，讀 `<podcastDir>/<ep>/owner-dependency.json`。
  EP71 封存原件確認使用這個位置與 `recording-owner-dependency/v1`。仍核同集、
  播出日、CONFIRMED／MISSING 及 source SHA。有效 MISSING 沿用收據問句。
  收據缺檔維持 UNKNOWN，`owner_asks` 加入既有持倉問句；收據損壞或 source
  缺檔／漂移仍交 Code 核對，不把無效原件變成新的本人確認。
- 不生成收據、持倉或 canonical，不修改 config。CANDIDATE_ONLY 仍是候選收件，
  整體不會因此回 READY，`canonical_gate` 仍為 NOT_RUN。

## 驗證

去內容、私有 ID 與 SHA 的 fixture 保留 EP71 r5 的真實欄位結構，來自封存
`r4-precheck.json` 的候選 state。測試在 OS 臨時目錄重建三稿 bytes 與 SHA。
新增套件已加進 JP-3 同一個 CI step，原套件與關卡未移除。

```bash
node --test podcast/tools/podcast-recording-preflight.test.mjs \
  podcast/tools/podcast-recording-preflight.app-candidate.test.mjs \
  podcast/tools/podcast-recording-preflight.auto-inputs.test.mjs \
  podcast/tools/drive-candidate-handoff.test.mjs \
  podcast/tools/drive-candidate-delivery.test.mjs \
  podcast/tools/drive-candidate-diagnostics.test.mjs \
  podcast/tools/ci-workflow-shape.test.mjs
python3 podcast/tools/runtime-manifest.test.py
npm run -s test:ci
```

先以新增測試重現舊程式拒絕自動定位，再驗新程式。runtime 測試也先重現 source
改動導致 closure 拒絕，才同步 manifest 中預檢的單筆 SHA。
`node tools/run-negative-fixtures.mjs` 從 `podcast` 執行會刻意改寫歷史 ep 與
data witness；本次在 `.tmp` 的隔離副本跑，原業務目錄不作負例注入。
本輪測試輸出、正負例與未證明項列於 Herdr proof；本文件不把本機測試當遠端 CI。

## PR 說明：週五 EP72 部署前的選項

本人可以選另案核准部署新版本，或暫留現裝版本，請 release owner 做下列單集
人工替代。**本票兩種都沒有執行**；沒有部署時，週五 2026-11-13 EP72 仍需要
人工改 config，新程式在工作樹通過不會改變現裝行為。

1. release owner 先依現行共用環境與部署 runbook 核對正式主機、release、
   source/config pins、當集 registry／播出日與自然 tick，備存原 config、pins
   與檢查收據；在原有鎖與維護窗口內操作，不刪 lock／intent／state。
2. 核 EP72 實際最新完整 DELIVERED `r<N>`，逐檔驗三稿 SHA／bytes，不預填 r1、
   r3 或沿用 EP71/r5。核同集同日、綁真實 source SHA 的本人依賴收據；若沒有，
   先核既有本人確認，由 owner 按原流程處理，不能補造「沒有新交易」。
3. 僅把正式 config 的 `recordingPreflight.candidateStatePath` 指向該 EP72
   state，`ownerDependencyPath` 指向已核實的 EP72 收據。沿
   `docs/ops/RESTORE.md` 同步所有實際 consumer 的 `PODCAST_VM_CONFIG_SHA256`
   （含既有 service drop-in 與 receiver pins），不輸出 config／憑證內容。
   單改 config 不等於 pins 已同步。
4. 先驗全部適用 lane 與 receiver 的 `--verify-only`；成功才執行
   `node podcast/tools/podcast-recording-preflight.mjs --no-notify`，保留 episode、
   air_date、revision、owner_evidence 與原文。候選驗過仍待同版 canonical 採用、
   原交接／錄前 gate；不能拿預檢或 CANDIDATE_ONLY 當本人實錄／可錄證據。

## 部署後驗收（另案，未執行）

1. 部署核准 commit 的 manifest closure；沿原部署流程同步每個實際使用的
   manifest pin，驗所有 lane／receiver 的 verify-only。這不是只替換一支 mjs。
2. 在隔離驗收根目錄重跑同一套 EP72 r1／r3、EP71 舊 config、較新 partial、
   缺稿、SHA／bytes、跨集與缺本人收據案例。負例不得注入正式收件或歷史資料。
3. 在真實錄音窗口用正式既有預檢入口檢查：目標集與日期正確；舊集覆寫出現在
   notes；候選選中當集最新完整輪；本人 evidence 路徑與 source SHA 對得上。
   核檢前後原件 SHA，確認未採用 canonical、未改 config／持倉。
4. 缺本人收據時須 UNKNOWN＋既有持倉問句；已提供有效 CONFIRMED 收據後不得
   問同一題。較新未完成輪不得淘汰完整輪；同集明示舊輪仍須 STALE_CANDIDATE。
5. 正式通知是否正確送達、去重，另留 native 回執；本票無 Telegram 實送證據。
   可錄仍須原完整 handoff／recording-ready 門，Notion 仍只由 Claude app 寫。
   安裝、CI 綠或候選驗過均不代表節目已可錄、錄完或發布。
