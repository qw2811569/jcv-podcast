# 三產品共用研究：實裝與驗收

日期：2026-09-13(Sun)。整合者：Codex；root consumer／store／publisher：Claude。這是按時間追加的實裝記錄；後段新回執取代前段當時狀態，前段未部署／未授權描述保留為歷史。先前的 `shared-stock-knowledge-audit-2026-09-13.md` 保留為開工前快照。

**目前狀態：正式程式與共用研究包已發布、獨立讀回 PASS；課程固定站同研究 SHA。PR1144 已合併。自然週三／週五排程與真實 LLM 呼叫本轮未執行，沒有宣稱選股命中率已提升。**

## 交付範圍

把已有來源的公司研究、產業主張、歷史選股結果與方法教訓接到既有入口；沿用私有 research store，不新建資料庫、不把 private Podcast 資料放進 public git。這次沒有改交易、策略權重、持倉、EP54 稿件、已凍結 brief、既有行情原件或排程時間。

目前本機已編譯 **97 筆／11 份來源**：22 筆產業主張、25 筆公司研究、6 筆教訓分類、43 筆原選股結果、1 筆原方法說明。

共用版本：`434fa55cf7b7df34b1a5b3b4b9e74cb84d982e2cb7c6cb0c7e8aba71933f8f6a`，整理日 2026-09-13。原研究日、可用日、窗口、原排除理由、來源 path／SHA／bytes 各自保存。97 筆不是 97 個成功案例，也不是全部五十幾集均已整理。

## 真正入口

| 消費端 | 實裝路徑 | 本輪證據 |
| --- | --- | --- |
| 週三／週五 Cowork | EP55 起 research prepare 自動產 `cowork/shared-research.json`；research／writing 都綁 path／SHA／bytes | 四組真實 builder fixture 重建、漂移拒絕；EP54 不追綁 |
| 看板個股研究 | `api/research.js` 的 single、portfolio、local-fast、production compact，含沒有 dossier 的情況 | 最終 `callAiText.user` 斷言與使用 receipt |
| 看板盤後分析 | `generate-daily-analysis.js` → `dailyAnalysisRuntime.js` 獨立共用研究區塊 | 最終 `requestAnalyze.userPrompt`，含長 dossier 不吞掉共用內容的案例 |
| 課程 | 同次 prepare 呼叫產業地圖 builder | 資料包 metadata 與備查來源使用同一 SHA；不自動變更估值日期、選股與買賣條件 |

看板按公司選公司研究、原結算、相關產業，再選方法與教訓。輸出限額以完整一筆為單位，超額記錄 excluded，不截斷半句後仍宣稱全部讀到。預設限額不保證每次送進全部研究。

## 怎麼留下新經驗

1. 程式讀現有來源與新結算，保留原來選它的原因、窗口及排除條件。
2. Cowork 在既有研究包／review 留實際採用或反駁的 record ID、版本與下一驗證點；看板分析保存使用資料的 receipt。
3. Code 檢討後沿用原 error ledger 記錄，下一次 prepare 再收取。原自由文字可能含交易／個資，本輪只跨產品投影教訓分類與經審核的方法提醒。
4. 改判斷或參數仍需原有審核與後續結果驗證。程式串通不等於投資績效已改善，也沒有新增自動追高或小型股加分規則。

### 已修的真實內容錯誤

巨有科技 8227 的靜態資料原混入連接器分類，本輪以公司官網及 Andes 設計服務夥伴資料窄修為 ASIC／SoC 設計服務，移除沒有證據的供應鏈客戶推定；合作關係不推成客戶訂單或 CoWoS 營收。更動沒有碰成交或成本。

只有帶核對日與來源的 root 公司描述才進共用包，不能把「既有資料看起來合理」當作查證。本輪增加了既有光通訊／被動元件研究的投影；聯發科、禾伸堂等仍沒有全部補成具日期公司研究，不把未研究誤記成已掌握。

## 驗收與反例

- Private producer／brief／handoff：200 tests，200 PASS，0 FAIL。
- 真實 97 筆資料經實體 hybrid store 的隔離本機回放 PASS；不是僅用假 marker。2317 可讀到公司研究與原 outcome；8227 可讀到已核對公司分類。
- 同次回放驗舊 SHA pin 保留、缺 pin 失敗、歷史截點排除後來整理的資料、課程來源同版。詳 `shared-research-replay-2026-09-13.json`。
- 週三／週五 × research／writing 四格 receipt 詳 `shared-research-binding-2026-09-13.json`；是隔離 fixture 的 builder 真重建，不是假稱未來 EP55 正式資料已生成。
- 互審抓到的實際反例包括：同公司前三筆全是產業主張導致公司研究／結算讀不到、長 dossier 截斷共用資料卻留成功 receipt、缺失或損壞讀回仍報成功、未來 outcome window、UTC 與台北截點不一致。上述問題已修，另把原觀察窗口起迄日印進研究文字，避免舊案例被整理日遮蔽。
- 早期局部測試數字不作為 Claude 已重現的宣稱。可重現的主分支完整指令為 `npm test -- --run --reporter=dot --silent`：2026-09-13 15:06:30 起、145.02 秒、exit 0；`Test Files 764 passed | 2 skipped (766)`、`Tests 11557 passed | 13 skipped (11570)`。其中 `tests/api/_lib/shared-research-adversarial.test.js` 的 5 條獨立控制驗 latest 缺失／非法 SHA、immutable 損壞、未來窗口及原窗口日期可見；Claude 已另以刪除日期 formatter 的 mutation 確認最後一條會紅，並更正先前漏讀此檔的判斷。
- Frozen episode 重試保留原 snapshot，修復缺失 immutable version；如果 latest 已是新版，不重新發布舊版覆蓋 latest。發布故障不擋已備妥的錄音原料，LOCAL_ONLY 與 PUBLISHED_REMOTE 分開記。

## 線上邊界

2026-09-13T06:22:06Z 唯讀查 VM：實際 release `19f3c495-7fe7-49e4-9e06-b0485195e8a5-da3d5ea3deff`；PM2 api online。依服務實際 `loadDotEnvLocal` 載入後確認 research primary 是 GCS，私有 GCS 與 Blob 設定存在；**該 release 沒有本輪 shared module／consumer**。

本輪沒有 commit、push、部署、重啟、remote research write 或讀取真實用戶持倉。隔離 local store 的成功不能算 VM 成功；readback 的 remote 類別也不能單独證明不同機器寫入同一個 GCS 目標。正式上線仍需同版本部署、發布到正確私有 store、從線上 consumer 讀回同 SHA。自然週三／週五排程尚未發生，不能先宣稱成功。

硬碟查核約剩 15 GiB；只新增小型研究版本與驗收記錄，未重抓全市場行情、未刪使用者檔案。

## 正式整合進度

已 fetch `origin/main`，仍為 `da3d5ea3`。原工作分支 `ec8fc27b` 與它分歧 104／17 commits，不能直接從 health-journal branch 發布。因此新建 `.tmp/shared-research-release-20260913` 隔離 worktree，約 350 MB 版控內容，不複製 node_modules。只移植本輪 9 份既有檔增量與 8 份新檔，沒有帶入 package.json 或私人研究資料。

`api/research.js` 兩個 hunk 與主分支的新帳戶隔離鍵衝突，採窄插入 receipt，保留 main 的 production runtime 判斷、`getResearchScope(s.code, portfolio?.id)` 與 GET 篩選修正；其餘增量直接套用。完整 static／全套回歸仍在驗收，未 commit／PR／部署。

隔離環境沿用已安裝依賴：Node v24.13.1、darwin/arm64；逐項比對 main lock 的 609 個已安裝 package，版本 mismatch 0、缺少 required 0。main lock SHA `1f0d8b6a7f078e60b0d374b882786332fc2a1a75da819a46287fd0b6828aec0f`。完整 `npm ls --all` 名稱／版本凍結見 `shared-research-environment-2026-09-13.json`。

首輪 full static／全套測試因 sandbox `listen EPERM 127.0.0.1` 失敗，不能當作通過；已在允許 localhost 的環境重跑相同程式，結果另記。沒有以關閉測試或更改產品邏輯繞過本機 socket 限制。

### 15:20 本機實際驗收增補

`npm run verify:local:static` exit 0，含 lint（0 errors／144 個既有 warnings）、types、完整性／來源 gates。`npm run build` exit 0。首輪畫面驗收缺瀏覽器及無憑證 research 503，未宣稱通過；只安裝 Chromium headless 1217（下載約 92 MiB）與所需 FFmpeg，無全套瀏覽器。

之後在明確隔離的 `.tmp/ui-fixture-data` 啟動 localhost，`npm run smoke:ui` exit 0（持倉看板／持倉／籌碼三個 marker）；`npm run test:a11y-spectrum-layout` 9 passed（7.7 秒）；`npm run test:e2e:global-tap-targets` 39 passed（33.6 秒），parallel-workers gate 確認 2 workers。這是 fixture／本機 UI 驗收，不是真實持倉或線上研究結果。

私人 prepare 已由本機 publisher 改接 `--vm`；必須收到 `mode=vm`、`ok=true`、相同 SHA、`PUBLISHED_REMOTE` 和 latest readback 才算送達。`LOCAL_ONLY` 留待發布，故障不阻擋已完成的錄音研究包。修改後 private 三檔重跑 200／200，0 skipped。這仍不等於自然週三排程已發生。

### 真 VM 驗證器缺口

唯讀確認 27 個 storage policies 全 GCS（27／0）；runtime PM2 宣告 `/current`，health 回實體 release。v2 deploy 由 seed clone 建新 checkout 並 fetch target，因此 seed HEAD 留在 2026-07-21 不代表 runtime 舊；舊 fullstack verifier 將兩者相等作 gate 是錯誤假設。本輪窄修為 active manifest target SHA／health SHA／build header 對齊與 remote realpath，保留 PM2 宣告路徑檢查，另以7項helper測試驗錯版本／錯實體目錄會紅。

外部 `/api/__diag/storage` 實測仍受 nginx BasicAuth 回 401；沒有為了驗收移除登入保護，也沒有把 401 說成 API 壞掉。正式部署之前，還需採用實際受保護入口或 VM loopback 做環境相符驗收。前次一次 probe 的 expected SHA 輸入抄錯，未用於任何通過宣稱；正式 artifact SHA 必從 `git rev-parse` 取得，不由短 SHA 擴寫。

### 外送審核停點（2026-09-13）

唯讀 VM baseline 已實跑保存 `shared-research-vm-baseline-2026-09-13.json`：active manifest／health／header 三者為 `da3d5ea3deff925c199dea97c34541b57078423d`，身份核對通過；actual DEPLOY_ENV_DIR 是 `/home/chenkuichen/app/portfolio-dashboard`，與 immutable release 路徑不同。這不是新功能 GO-replay。

嘗試把 97 筆投影包與程式送到 jcv-dev 的隔離暫存目錄前，安全審核拒絕 SCP，原因為尚缺針對此內部資料與目的地的明確授權。**SCP 未執行，沒有新研究包或程式送上 VM**；只建立了一個空的 `/tmp/shared-research-replay.dlERLH` 目錄。後續沒有改走其他管道上傳、沒有 push／merge／部署，也沒有正式 store 寫入。

為避免週三排程間接繞過這次拒絕，新增一份小型本機發布設定 `data/shared-research/publication-authorization.json`，目前 enabled=false。producer 實測在未啟用時不呼叫 publisher、保留本機研究與課程資料、記 `AWAITING_UPLOAD_AUTHORIZATION`。本人針對這份研究投影、程式與 jcv-dev 共用目的確認後，才啟用後續跨機發布。這是外送限制，不是 Cowork 作者鎖。

隔離 main 已建立本機分支 `codex/shared-research-20260913`，沒有夾帶原 health-journal 分支的其他改動。發布接線與版本驗證器待最後本機互審結果，實際 VM 端到端與自然排程均仍未驗。

### 本人授權後：實機重播與正式 CI

本人在收到「只上傳共用研究投影與程式到 34.80.207.76，排除私人持倉／音檔／憑證」的範圍說明後，明確回覆「授權」。發布設定已啟用；先前安全審核的缺授權停點解除。另以 GitHub API 查證既有 `qw2811569/portfolio-dashboard` 為 PRIVATE、登入本人 `qw2811569` 權限 ADMIN，再走正常 PR 管道。

最終主分支整合檔案共 27 份，commit `834cb97711ba16700b34a932093f7944bef41471`；每檔 bytes／SHA 見 `shared-research-release-files-2026-09-13.json`。完整 `npm test -- --run --reporter=json --outputFile=.tmp/shared-research-full-tests.json` exit 0：11622 total／11609 passed／0 failed／13 pending；新版 CLI／VM guard 六檔 66 tests PASS。私人三檔在授權設定修改後再跑仍 200／200、0 skipped。

實機 `vm-packet-replay.mjs` 用 Node v20.20.2、Linux UID1001、實際 PM2 環境與 deployed hybrid store 跑 97 筆原包；只寫專用 mkdtemp store，正式 research store 只讀。讀回、未來資料拒絕、缺 pin 拒絕 PASS，詳 `shared-research-vm-replay-2026-09-13.json`。Claude R16 live-ssh 獨立重跑 PASS，且核對已審模組 bytes SHA 與 VM 相同，接受受限部署 charter；尚未把 replay 當 GCS 發布成功。

PR1144 已建立並進行 exact-head required CI，無 bypass。課程另查出線上 22 家與本機 25 家估值不同；本輪僅準備 baseline-derived metadata／方法回看窄更新，保留線上 22 家與全部原教學內容，不帶未驗收 ABF 新估值。其他八個發布白名單檔位元組不變；是否已發布另待正式回執，不從本機檔案存在推論。

### 16:13 課程固定網址窄更新完成

Codex／Claude 分別在真 VM 跑同一已審發布器 replay，七種錯誤輸入與 ERR-trap 回滾皆 PASS；R19／R20 取得雙方明文 GO-mutate 後執行 publish，exit0。十檔 checksum 全 OK，兩份 generated 檔有改動、八檔維持 baseline 原 bytes。release：`industry-map-b2fc81f07a2e1f3169c6ba6a5e97b610ca39bb8738cc9d075a66073d16143de9`，舊 `6376c0cbc...` 保留可回滾。

發布器以外再跑 `verify-course-live.mjs`，2026-09-13T08:13:33Z 獨立讀回 PASS：版次 `434fa55c...`、data SHA `e8d225c5ad67db84ace8c26fc674220b7cdeefd5721d6915918f89678106d0eb`；overview／chains 與 baseline 深度相等，仍 22 家。HTTPS 未登入回 401，與原登入保護一致；沒有宣稱完成登入後瀏覽器渲染驗收。詳 `shared-research-course-live-2026-09-13.json`。這次接入的是研究版本／來源回看，不等於畫面已分析或採用全部 97 筆教訓。

### 16:28 正式看板部署與共用研究讀回完成

- `npm run pr:merge -- --pr 1144 --wait` exit0，required `verify-local`／`pr-scope` 在 exact head `834cb97711ba16700b34a932093f7944bef41471` 成功；visual `daily-waiting` 亦成功。CI verify-local 用時29m45s，並非程式卡死。2026-09-13T08:25:11Z 合併為 `2b091aabe9bfdac776774b1afa5253b7c8299cb8`，未使用 bypass。
- 既有 webhook 自動部署至 `/var/www/app/releases/fa923a05-7d43-4163-9d19-e6dca6367471-2b091aabe9bf`。獨立 `verify-vm-readonly.mjs` exit0：active manifest、health SHA、header SHA 均同 merge；API200／oktrue、PM2 online、50routes、27GCS／0Vercel，research primary=gcs。
- 真正 producer 指令 `node tools/prepare-shared-research.mjs --as-of 2026-09-13 --write --publish` exit0，97筆／11來源；輸出 `mode:vm`、`ok:true`、`publishStatus:PUBLISHED_REMOTE`、immutableBackend／latestBackend 都 remote、`latestPointsHere:true`。這次確實走已部署的 `--runtime-env`／PM2 環境載入／GCS 寫入，不再只是 CLI mock。
- 發布器之外再次執行 `verify-vm-readonly.mjs`，2026-09-13T08:28:27Z 獨立讀回：shared status=ok、source SHA `434fa55cf7b7df34b1a5b3b4b9e74cb84d982e2cb7c6cb0c7e8aba71933f8f6a`。預設限額下2317實際選到 `company:ai-server:2317` 與 `outcome:EP40-2317`；8227選到 `company:directory:8227` 與 `lesson:EP32-記憶體`。
- 跨回執 assert 再核 publication／VM selected version／課程 source version 三者皆同 SHA，输出 `LIVE_SHARED_VERSION_PASS`。機器可讀原件：`data/shared-research/publish-receipt.json`、`shared-research-vm-deployed-2026-09-13.json`、`shared-research-vm-live-2026-09-13.json`、`shared-research-course-live-2026-09-13.json`、`shared-research-live-closure-2026-09-13.json`。

發布 receipt 的 `vm_consumer_verified:false` 表示 producer 自己不代做獨立驗收；本輪独立驗收另在上述 `vm-live`／`live-closure` receipt，兩者責任不混填。這次沒有對真實持倉發起 LLM 分析、沒有代寫 EP55／改 EP54、沒有觀察尚未到來的自然排程。外網驗到既有401登入保護；未把 loopback 驗證稱為登入後 fullstack 瀏覽器驗證。兩個 generated bundle 的 data SHA 因本機25家公司與固定站22家公司教學版本不同而不同，但共享 source SHA 相同；本輪沒有偷偷發布本機新增ABF估值。
