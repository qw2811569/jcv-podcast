# Podcast 真正未完工作（2026-11-02）

核對：2026-11-02(Mon)，Asia/Taipei。Owner：Codex-74 盤點、原 Claude 主控續派；本票只交文件與 draft PR。

現在可以繼續的是誤報窄修、#79／#83 後續、圖卡資料收件、IG 巡檢與測試缺口；沒有必要等下一次錄音日才派這些工作。正式部署、EP66 補章、feed 安裝和工具交付已完成，不能再當阻點。自然時段驗收與本人授權另列，各自不阻擋可獨立施工的票。

## 現況基準與讀法

- 共用環境 revision121／state SHA `f4318ee6929ea3a81a3614a1694a2fd1a1ea9bfdb82727a36407b25174c8e106`，本輪 `shared-context.py check` PASS；physical cwd `/home/chenkuichen/app/jcv-podcast`，host 為開發機 jcv-code-dev。
- 本輪 GitHub 查詢：release=`9e78380049d2d0d3a46f5a05f774d016362c3717`，default=`migration/podcast-standalone-20261007@778366f6542e4f759d7a29353ae8c9b2c064d5d7`。#75／#76／#77／#79／#80／#83 均 MERGED，六個 merge commit 均是目前 release 祖先。
- 正式機最後完成收據是 `b31af620e6fd1c458fff7be47de4dc270bb64a3e`，不是後來只改開發工具的 release head。本票沒有重新操作正式機；正式事實取自 `.tmp/codex69/r2/deployment-receipt.json` 與該次 native 收據。
- 本輪開發機 native readback：feed service 使用 `cd141797` pin，timer active，next=`2026-11-04(Wed)15:35 Asia/Taipei`；mirror timer active，next=`2026-11-02(Mon)08:10 Asia/Taipei`，兩者 LastTriggerUSec 皆空。第一次 systemctl 因無 user bus 環境讀取失敗，補既有 `/run/user/<uid>/bus` 後讀回成功，沒有重啟或修改 unit。
- `READY`＝可立即派明確的開發／唯讀工作，所列 Done 不包含未授權的正式 mutation；`OWNER`＝仍需本人決定／授權或親自提供的動作；`WAIT_TIME`＝等待具名自然事件；`IN_PROGRESS`＝已有具名工作正在執行。READY 不是本票已做完，也不是重置原票命令／CI／部署額度。
- 下列 `.tmp/` 與主機絕對路徑為保留的本機原件位置，不是 GitHub 可下載附件；PR／issue 連結為遠端可讀原件。主看板有本機修改，本票只讀，未更新它。

## READY：先派這些，不用等本人再准一次

| ID | 一句白話與實際下一步／Done | 現況證據 | 分類 | 建議分組／Owner | 規模 |
|---|---|---|---|---|---|
| R01 | 修正 claude-app 下 recording 18:30 潛在誤報；只調整這段完成證據判斷，保留資料異常告警，驗合法 app 路徑與真缺件兩側。 | [#79 最終覆審](https://github.com/qw2811569/jcv-podcast/pull/79#issuecomment-6557792598)；`podcast/tools/lib/lane-health-watch.mjs`；`docs/runbooks/podcast-writer-led-codex70.md` r3 表。Codex-73最新summary指出正式未安裝lane-health unit，這是source缺口，不宣稱目前已在告警。 | READY | G1／告警 owner；與 Codex-73 共用盤點，獨立改碼票 | 小 |
| R02 | 把 EP66 封面 PNG SHA、ZIP entry、大小及核驗方式補成 tracked runbook 收據；原 PNG 不進 git。 | 同 #79 覆審；`podcast/card-kit/friday-cover-ep66.json` 已有 SHA `31a81861…1cac8`、81,419B，且 `reproducible_from_repo=false`；缺的是文件收據，不是重做封面。 | READY | G1／文件 owner；可與 R03 同票 | 小 |
| R03 | 補 verify_only 週五 slot_result 的實際斷言；分類時刻雖已修，不能只驗程式可跑。 | 同 #79 覆審；`docs/runbooks/podcast-writer-led-codex70.md` r3 已記依週五18:40／其他15:35分類，覆審仍留下 assertion nit。 | READY | G1／feed 測試 owner | 小 |
| R04 | 把正式機 list-timers 唯讀原件整理進 runbook；直接接 Codex-73 盤點，缺欄才由既有 operator 唯讀補查。 | 同 #79 覆審；`.tmp/codex73/summary.md` 已在本票核對期間產出，列11支已安裝timer；`native-final.json`／`verification.json`為最新盤點原件。尚缺的是tracked runbook收據。 | READY | G1／文件 owner，消費 I01 原件；不重複開正式 writer | 小 |
| R05 | 把舊格式鏡像收據的放行條件收窄為 status==DONE，失敗／未完成不能沿用成功。 | [#83 round4 後續](https://github.com/qw2811569/jcv-podcast/pull/83#issuecomment-6559599631)；`.tmp/codex72/r7/handoff.md`。 | READY | G2／mirror owner；R05–R09 同一作者依序做 | 小 |
| R06 | 補新批次 readback 缺 mime_type 的明確錯誤與恢復行為；保持 READBACK_INCOMPLETE，不能替未知 MIME 補成功值。 | 同 #83 round4；新批次缺欄仍 raise，尚無後續恢復收據。 | READY | G2／mirror owner | 小 |
| R07 | 處理碰撞狀態被標 final 後永不再抓的情況；區分真正終態與可恢復失敗，驗重試不覆寫舊原件。 | 同 #83 round4；`.tmp/codex72/r7/handoff.md` 明列未修。 | READY | G2／mirror owner | 小 |
| R08 | 讓 mirror 從顯式 workspace 設定取得 launcher／協調檔，停止硬寫外部 checkout 路徑。 | [#83 P1 finding](https://github.com/qw2811569/jcv-podcast/pull/83#discussion_r4436155589)；目前 release 的 `podcast/tools/blocked-data-mirror.py` 仍硬寫兩個 `/home/chenkuichen/app/test` 路徑。 | READY | G2／mirror＋workspace owner；只改 P3 | 中 |
| R09 | 讓 mirror service 明確讀真正當集內容根目錄，避免只讀九檔 pin 而漏掉不在追蹤池的主題公司。 | [#83 P2 finding](https://github.com/qw2811569/jcv-podcast/pull/83#discussion_r4436155591)；release service ExecStart 未傳 `--content-root`。 | READY | G2／mirror installer owner；驗實際當集公司集合 | 中 |
| R10 | 核對並更新 feed 的 method 安裝來源，避免下次自然刷新仍送0.8.3而漏掉已合併的0.8.4規則。 | 本輪 native ExecStart 仍 pin `cd141797`；該 pin 的 `podcast/method/delivery-contract.md` 版頭0.8.3，release 同檔為0.8.4；`.tmp/codex70/r3/feed/receipt.json`。差異已實讀，Drive 現況未另查，不宣稱已發生降版。 | READY | G3／feed owner；先封來源與八份 method 差異，再沿原安裝流程窄票 | 中 |
| R11 | 做每週 IG 公開貼文巡檢與待登記證據包，唯一候選核圖／名單後才交正式蓋章入口。 | `.tmp/codex66/automation-proposal.md` 明寫只提案、未實作；[#76](https://github.com/qw2811569/jcv-podcast/pull/76) 完成的是人工證據包核對與蓋章能力。 | READY | G4／IG 工具 owner；先開發與離線驗證，正式啟用見 O02 | 中 |
| R12 | 自動收回 cards/rN 的 README 與 card-data，留下 EP／r／ID／SHA 收據；不要求 PNG 才能收三稿。 | `docs/runbooks/podcast-writer-led-codex70.md` 項4明記尚未新增自動圖卡收件；#79 的無PNG fixture 只證三稿可收。 | READY | G5／收件 owner | 中 |
| R13 | 用收回的 card-data 接既有 renderer 做可重出的圖卡工具，交 HTML／PNG／縮圖／總覽／ZIP 與同批收據。 | #79 已交23檔 card-kit；`.tmp/codex70/r3/completion-receipt.json` 證模板字型已齊，未證 card-data→成品自動往返。寫稿端仍是設計／文案 owner，不能把 VM 變第二位內容作者。 | READY | G5／模板 owner；與 R12 同組不同檔可並行，端到端接線最後串行 | 中 |
| R14 | 補當週外資／投信買賣超金額四張 Top10 的正式備料產物，先交可重算口徑與來源。 | `.tmp/codex70/r3/completion-receipt.json` 為 `T86_auto_amount_top10=NOT_DONE_AUDITED`；#83 twse-fetch 單日「粗估」工具不等於每週自動產物。 | READY | G6／資料 owner；與 G4/G5 可並行，數字另走雙證 | 中 |
| R15 | 補 MI_INDEX 的 app 工具／鏡像，沿工具單介面交可用結果與缺值說明。 | `.tmp/codex72/r7/handoff.md` 明列 MI_INDEX 另單；[#83](https://github.com/qw2811569/jcv-podcast/pull/83) 不包含它的完成回單。 | READY | G6／app-tool owner；避免與 G2 同檔衝突 | 中 |
| R16 | 查清 EP64 舊路線如何合法登記，先交原件對照與相容方案；不重問本人是否發過。 | `.tmp/codex69/r2/deployment-receipt.json` 為 `EP64=LEGACY_ROUTE_NOT_STAMPED`；owner-IG runbook 仍不能以新 owner 路線直接代舊流程。 | READY | G4／IG＋舊schema owner；正式寫入見 O02 | 中 |
| R17 | 繼續自行找 EP68 公開貼文並比對實際卡面，找不到就保留有限查找與未知。 | 同部署收據 `EP68=POST_NOT_FOUND` 且 `ep64_ep68_basis=brief dispositions`：Codex-69 沒有重新搜尋，不能當成11月新一輪獨立查驗。EP68 v4 本機卡包不代公開版本。 | READY | G4／IG 證據 owner；與 R11 共用來源 | 小 |
| R18 | 審 #70 設計稿，分清 legacy／A3-A2／公開 calls 各自結算與後續 implementation 邊界。 | [#70](https://github.com/qw2811569/jcv-podcast/pull/70) 仍 draft，head `70a4a32a`，只交八份唯讀稽核／設計，策略 patch 未套用產品。 | READY | G7／原 Claude／Pi＋策略 owner；先同票覆審再發產品窄票 | 中 |
| R19 | 沿現存原件與冷封尋 EP60 缺的歷史資料，交可恢復或明確缺件清單；不能抓新行情補歷史。 | #70 `ep60-history-restore.patch` 為 WITHHELD／無可套 hunks；72個舊raw路徑不可讀，argv/stdout/week_record仍缺。 | READY | G7／歷史原件 owner；與 L6-HISTORICAL-INPUT、L6-ISSUED-AT 共一位 owner | 中 |
| R20 | 把新個股／族群研究 skill 的未驗路徑審完，優先核離線 env_check 與 PDF fallback 可驗方式。 | [#82](https://github.com/qw2811569/jcv-podcast/pull/82) OPEN、base default；Release `skills-research-reports-20261101` 已交包。Claude project 記憶 `research-report-skills.md` 列 App Chromium／網路權限未知、WeasyPrint 降級未測。程式審查先行，App 安裝見 O04。 | READY | G8／研究 skill owner；不混進 podcast 主製稿工作 | 中 |
| R21 | 修 issue #11 的歷史尺比對，保留原凍結檔並清楚分出新舊尺口徑。 | [issue #11](https://github.com/qw2811569/jcv-podcast/issues/11) 仍 OPEN；凍結判定與現行 `--verify` 不同，不可刪 assertion 求綠。 | READY | G7／verdict owner；若碰 L6 aggregate 測試要串行 | 中 |
| R22 | 逐支核舊 PR 是否已被 release 取代，交可關單／仍需／擱置對照，不再因 OPEN 就重做。 | 本輪 open PR 快照仍有 #52/#54/#55、#43/#46/#47/#48/#50 等堆疊；#48 的程式寫 Notion 已被 R074 新分工取代。尚未完成逐diff退休判定，本票不關單。 | READY | G9／Root 文件與 Git owner | 中 |
| R23 | 把舊73項、P0／H2與今日 V3 流程逐條對映，保留負件但指出哪些已被新路徑履行、哪些凍結或仍欠證。 | `desktop-ready/work-plan.md` 停在舊架構研究期；新收稿／正式部署原件見 Codex-68/69。不能把舊 P0 REJECT 改綠，也不能一概拿舊門阻擋已授權的新流程。 | READY | G9／Root 驗收 owner；先整理映射，不重送舊 cap 用盡的票 | 中 |
| R24 | 核對原 Claude 原生報告頁缺的完整服務本文／登入viewer讀回，交已驗範圍或具體受阻收據。 | 主看板架構V4、素材首批頁與進度頁均有 POST／version讀回，但仍缺完整服務本文或登入viewer驗收；`desktop-ready/human-ai-mvp/native-readback-continuation-20261028/report.md`。 | READY | G9／既有 viewer／原生頁 owner；唯讀，不新開模型或重做頁面 | 小 |
| R25 | 對 App 已有交件與安裝回單補證據索引，分清三稿同r、Notion保留區與真正裝入的Skill版本。 | `.tmp/codex55/work/lane-6/app-obligations.md` T14／T27–32／T36 仍是舊 UNKNOWN/PARTIAL；#75 method上陸不代 App 安裝。先核既有真回單，不重做三步設定。 | READY | G8／原 Claude app owner；與 W07 的未來事件分帳 | 中 |
| R26 | 找回「盤後分析教訓庫A」原件並核工具差異，找不到就記精確來源缺口。 | 協調檔 `codex:p3-devch-tools SOURCE_GAP`；`.tmp/codex72` 摘要／#83 保留來源A缺口，twse-fetch可用回單未證已完成A區差異核對。 | READY | G8／原 Claude 與資料來源 owner；先查既有交換區／回單 | 小 |
| R27 | 重整 #39 雙slot的重試前置：P2 boot卡點、v2真job與原生樣本，不先改CI機。 | [#39](https://github.com/qw2811569/jcv-podcast/pull/39) 仍 draft；共用 `CI_ACCEPTANCE.md` 保留回退v0、native REJECT／C3 provisional。`p3-ci-parallel-20261029.md` 的舊200h限制已被Codex-61撤銷，不能再列為阻點。 | READY | G10／CI＋P2 owner；source與前置核對可直接做，native操作見 O03 | 中 |

## READY：lane-6 的12組 P1 子票仍要做

原提案：`.tmp/codex55/work/lane-6/subtickets.md`、`node-triage.json`、`python-triage.json`。這些是 P3 專案的 P1 優先級，不是交給 P1 repo 改碼。

本輪用 `.tmp/codex69/r2/final3/candidate-npm-test.log` 逐 `(file, exact test name)` 比對舊清單：完整解析294筆fail，其中292筆仍對上舊lane-6；另2筆未在舊表，不推論根因。Python5件的部署比較收據仍紅。這是 `b31af620` 的保存原件核對，不是本票重跑，也不是最新 `9e783800` 全套測試。既有負件不能用「新增0」當作全綠。

| ID／一句白話與下一步 | 現況證據／仍相符的舊 Node fail 數 | 分類 | 建議分組／Owner | 規模 |
|---|---|---|---|---|
| L6-HISTORICAL-INPUT：逐SHA找EP52/58 raw與EP62 scan／forecast原件，缺件就保未知，不造歷史。 | 舊24→目前對上24，Python5 error亦仍在；同組原件缺漏提案。 | READY | G7／歷史raw owner，與R19共票先做唯讀尋件 | 中 |
| L6-FIXTURE-CLOSURE：補測試真正import閉包，讓正負例到達目標分支。 | 舊134→目前對上129；5個舊測名未再失敗，不能再派134筆。`mark-published`、`check-scoring-population` 已經後續PR修改，先只派仍對上的案例。 | READY | G11／圖卡gate測試owner；與下兩列同檔串行 | 中 |
| L6-AUDIENCE-INIT：先排除 init 前置錯誤，再驗前瞻底稿分支。 | 舊1→目前對上1，`check-card-process-audience.test.mjs`。 | READY | G11／同上，與fixture closure同票 | 小 |
| L6-CARD-BOOTSTRAP：保留69例stderr，先證根因再決定是否與閉包票合併。 | 舊69→目前對上69；`check-card-source-alignment`／`check-visual-signoff`，原因仍未知。 | READY | G11／同上；先診斷，禁止把同檔其他根因套過來 | 中 |
| L6-FONT：提供Linux可攜字型fixture，保留binary/hash及browser正負例。 | 舊19→目前對上19；`check-card-qa-population.test.mjs`；#79交模板字型不代這組測試修復。 | READY | G12／圖卡QA字型owner | 中 |
| L6-CI-CONTRACT：核對分repo後真正required gates與workflow，保留fast/full區別。 | 舊9→目前對上9；`ci-workflow-shape.test.mjs`。 | READY | G13／CI測試owner | 中 |
| L6-WORKSPACE：用顯式最小workspace配置驗真consumer，不硬寫正式root或讀憑證。 | 舊30→目前對上30；六個具名test仍在原子票。 | READY | G14／workspace測試owner；G2若改共用解析契約要先交介面 | 中 |
| L6-DEPENDENCY：透過套件公開介面驗parse5版本，不catch略過exports錯誤。 | 舊1→目前對上1；`dependency-contract.test.mjs`。 | READY | G13／dependency owner，可與CI票分檔並行 | 小 |
| L6-DELIVERABLES：追aggregate為何出空child／缺gate，先保真stderr再窄修。 | 舊2→目前對上2；兩個aggregate tests，根因仍未知。 | READY | G11／aggregate owner；與fixture票同檔串行 | 中 |
| L6-ISSUED-AT：只追EP60真發行時間與歷史schema，不補造issued_at。 | 舊4→目前對上4；`biaotai-disclosure.test.mjs`。 | READY | G7／歷史發行owner，與R18/R19共用原件 | 中 |
| L6-PRIOR-INVENTORY：分類export-scorecard-source／lane-health合法caller，補具名inventory witness。 | 舊2→目前對上2；`previous-friday.test.mjs`，不能全域ignore。 | READY | G13／calendar契約owner | 小 |
| L6-ISOLATED：核exact core membership與workspace分組，讓每個新成員真正執行。 | 舊2→目前對上2；`test-isolated-runtime.test.mjs`；目前成員數要重新從當版取，不硬沿舊62。 | READY | G13／runtime測試owner | 中 |

目前保存全套為 Node4938項／4644 pass／294 fail、Python5 error；與該輪baseline比新增0。完整數字出自 `.tmp/codex69/r2/final3/failure-comparison.json`，不能抄舊表297/5或baseline299/5當目前值。後續最終tree仍要跑適當required檢查；本文件票不開產品CI。

## OWNER：只把真正要本人決定的事放這裡

| ID | 一句白話／真正缺的決定 | 現況證據 | 分類 | 分組／Owner | 規模 |
|---|---|---|---|---|---|
| O01 | 將目前 release 合進 default；由本人決定正式合併範圍與時點，先完成精確diff／衝突和覆審。 | #63 只把當時 `2931452a` 整合進default；現在default=`778366f6`，release=`9e783800`，不能說完全未合過，也不能說已追上。 | OWNER | G9／本人＋release owner；不另猜main分支 | 中 |
| O02 | 核准 R11/R16 後續的正式IG排程啟用／EP64歷史登記寫入範圍；前置唯讀與開發票先做。 | #76既有蓋章入口及Codex-69只授EP66的完成收據，不代新的正式寫入。 | OWNER | G4／本人＋正式operator | 中 |
| O03 | #39 兩slot原生再試涉及CI VM變更；先有P2前置與保留的原額度帳，再交本人具體可review操作。 | 共用 `CI_ACCEPTANCE.md` 仍native REJECT／已回v0；不能把歷史額度未知當0。R27先行，不能只因缺這一步整條不動。 | OWNER | G10／本人＋CI/P2 owner | 中 |
| O04 | 新研究報告skill需在App人工安裝／選用與第一次沙盒能力實測；不重問已做完的Podcast三步設定。 | #82包已交Release／Drive，`research-report-skills.md`未提供App已安裝與env_check成功原件；現有管道要求本人手動上傳skill。 | OWNER | G8／本人＋原App內容owner；R20先完成可獨立驗證部分 | 小 |

## WAIT_TIME：要等實際時段，現在就保留觀察責任

| ID | 一句白話／觀察與Done | 現況證據 | 分類 | 分組／Owner | 規模 |
|---|---|---|---|---|---|
| W01 | 看mirror第一次自然首跑是否真的交檔；時間為2026-11-02(Mon)08:10台北，核觸發／source／upload／raw讀回。 | `.tmp/codex72/r7/completion.json` 的natural_run_proven=false；本輪native timer下一槽相同、尚無LastTrigger。 | WAIT_TIME | G2／既有timer＋原Claude觀察 | 小 |
| W02 | 在真法說新事件發生後驗「兩小時內」自動交到App；不能以安裝後過兩小時算通過。 | 同completion的two_hour_delivery_proven=false；要事件發布／第一次看見／交付／App回單四個真時點。 | WAIT_TIME | G2／mirror＋App owner | 中 |
| W03 | 驗下一次自然feed送對method、market-narrative及最近兩集原件，2026-11-04(Wed)15:35後讀回。 | `.tmp/codex70/r3/completion-receipt.json`；Codex-71只交過0.8.2 method真讀回；R10先解0.8.3 pin與release0.8.4差異。 | WAIT_TIME | G3／feed＋App owner | 中 |
| W04 | 驗正式收件2026-11-04(Wed)13:35起的自然slot與當集同r原件，與15:35放料分帳。 | `.tmp/codex69/r2/deployment-receipt.json` receive_next；既有三檔smoke成功不代新slot完成。 | WAIT_TIME | 正式receive owner；唯讀收據回收，非新部署 | 中 |
| W05 | 等正常rollover建立EP70，再驗EP68→EP70名單／契約鏈；不手補registry。 | EP68已凍結三檔與contract `ef50ac3c…efd7`；看板原預期2026-11-03(Tue)前後rollover，actual identity仍須真registry。 | WAIT_TIME | registry／scoring原owner | 小 |
| W06 | 等2026-11-02(Mon)～2026-11-06(Fri)觀察窗走滿，再驗EP70真開獎與週五三組卡。 | `.tmp/codex70/summary.md` EP68觀察窗；lane-6 `friday-natural.md`仍NOT_RUN；入帳已完成，未來報酬不可提前造。 | WAIT_TIME | scoring＋原App圖卡owner | 中 |
| W07 | 在下一次真製作與叫醒事件保留稿／Notion／實圖包／手機可讀與本人採用證據。 | #83 App已回twse-fetch可用，但completion的phone_proven=false；lane-6 `app-obligations.md`各項不能由工程CI代證。先由R25核舊回單，缺的才觀察新事件。 | WAIT_TIME | 原Claude App＋通知owner／本人實際使用 | 中 |

## IN_PROGRESS：現有作者續作，不加第二位作者

| ID | 一句白話／下一步 | 現況證據 | 分類 | 分組／Owner | 規模 |
|---|---|---|---|---|---|
| I01 | 正式機舊流程停用線由Codex-73接手；盤點summary剛交，停用尚未做，主控接STOP清單與兩項UNSURE依賴再續。 | `.tmp/codex73-old-flow-inventory-brief.md`、`.tmp/codex73/summary.md`：11支timer，STOP3／KEEP6／UNSURE2，mutations為空；`.tmp/codex73/native-final.json`。盤點完成與正式停用分帳。 | IN_PROGRESS | G1／Codex-73＋原Claude；R04沿用其原件 | 中 |

Codex-73最新盤點的STOP提案為author、recording-refresh、recording-deadline；cards／mainline-preflight仍UNSURE。舊 research-mainline 週五16:30仍可叫模型，author/delivery則在claude-app回SKIPPED；三者不能一起視為沒用。postclose、scan、上集卡④與收件等資料producer／consumer仍要保留。停用操作不在本票，沿該票brief的可review名單與本人逐項確認後續作；recording18:30潛在誤報以R01窄修，正式未安裝lane-health unit也不代source已修。

## 已完成、舊看板段落仍可能留下待辦字樣

| 舊說法／項目 | 核對後結論與完成原件 |
|---|---|
| #75還在合併／method上陸門 | #75已merge `78773084`；`.tmp/codex65/summary.md`、`feed-r6/receipt.json`。Codex-71另有8份method raw一致回單，但只代表當時0.8.2，不代未來刷新。 |
| #77 adapter listing／正式v3c仍回退 | #77已merge `f3dbf503`；Codex-68第3次核准嘗試DONE，`.tmp/codex68/r5/summary.md`，正式真receive三檔同SHA。舊r3/r4回退永久保留。 |
| #76／v3d還在manifest門、EP66沒章 | #76已merge `e4df485b`、整合後正式 `b31af620`；`.tmp/codex69/r2/deployment-receipt.json`、`ep66-native-final.json`：2026-11-01(Sun)21:20:08補v1 url_verified，verify-publication／verify-published-calls／scoring均exit0。EP64/EP68另列未完。 |
| EP66／EP68入帳一直卡住 | `.tmp/codex60/r10-deployment-receipt.json`：EP66已recorded／settled，EP68凍結原bytes匯入；contract `ef50ac3c4f4c631b9f7c34f997ce8e44ca0a906a4fe41e8eeb9872a004abefd7`。EP70未來開獎另驗，不重派入帳。 |
| #79／#80與card-kit還在等覆審 | #80 merge `33701630`、#79 merge `cd141797`，同headCI成功；`.tmp/codex70/r3/completion-receipt.json`：23個Drive素材raw SHA一致、29,260,705B。模板完成不代圖卡自動收件／重出圖。 |
| feed還沒重釘／週五仍15:35 | `.tmp/codex70/r3/feed/receipt.json`：60份來源pin cd141797、Wed15:35／Fri18:40與timer重裝DONE；本輪native讀回一致。R10是後續method版本差異，不把已完成安裝改成沒做。 |
| #83工具／鏡像timer仍NOT_INSTALLED | #83 squash `9e783800`；`.tmp/codex72/r7/completion.json`：CI第7次成功、seed10檔pending0、timer已裝、next2026-11-02(Mon)08:10；twse-fetch1.0.2有App可用回單。舊PDF MIME依原Claude保留原檔註記結案，不再列修MIME重傳。 |
| DT1／DT3還要本人重新確認／再做三步設定 | #75/#77、正式v3d與真Drive往返已超過舊work-plan的待確認階段；沿R074／R075與現有原生排程、唯一App製稿工作續行。#48程式寫Notion擱置，App是節目頁writer，不恢復舊writer。 |
| EP66審稿卡包、EP68 v4圖卡都還沒交 | 主看板與 `podcast/review/ep66-recording-2026-10-23/ep66/`、`podcast/review/ep68-recording-2026-10-30/ep68/drive-readback-v4.json` 已有19張／14張候選包交付。交候選包不等同公開發布，EP68公開貼文仍R17。 |
| #63未合default／200h讓CI不能做 | #63已merge default=`778366f6`，只含當時release；`.tmp/codex61/summary.md`及共用CI_ACCEPTANCE確認200h額外cold-wake限制撤銷，236.5h月告警保留。最新release再合default仍O01，雙slot仍O03。 |
| 每做一輪都要清同一批施工副本 | Codex-69已退休763,305,984B，Codex-70為167,612,416B，Codex-72為33,484,800B，原各退休收據／restore refs保留。這是各票數字，不能當當前free disk或相加宣稱本輪回收；尚在用的原件保留。 |

## 施工分組、交付順序與接手條件

1. **立即派G1、G2、G3**：告警與小收據、mirror五項、feed method版本三線互不搶檔，可並行；G1文件消費Codex-73原件，不自行停正式timer。G2同一個mirror作者，避免三張小票互相踩state契約。
2. **同批可派G4、G5、G6**：IG巡檢、card-data收件／既有renderer、週金額／MI_INDEX。每票先列既有對應物、producer→consumer、精確write scope、正負例、同版Done與rollback；G4先只交證據包，不自動寫正式IG章。
3. **G7／G11–G14補測試與策略帳**：12組P1先按仍失敗測名封範圍，G11同檔串行；G7歷史raw與EP60同owner，不開第二位canonical作者；G13只一位release／CI配置owner統合manifest／required gates。R21與aggregate測試同檔時排串行。
4. **G8／G9／G10可獨立做只讀與設計**：新研究skill、App證據、舊PR／73項映射與CI前置。沒有新可驗方案時保留來源缺口與下一步，不用換票清額度；App仍只一個製稿工作，Claude沿原對話覆審。
5. **自然觀察已具名排責任**：W01/W02由既有mirror與原Claude；W03/W04分開放料及收稿；W05/W06等真rollover與收盤；W07補本人使用證據。不能把launcher EXITED或timer active當作持續監看已完成。

本輪清點：**READY 39項（R01–R27＋12組L6）、OWNER 4項、WAIT_TIME 7項、IN_PROGRESS 1項**。不是51個產品bug；含文件收據、證據補查與自然驗收，組內按檔案ownership合票。前10項READY即R01–R10。

## 來源與限制

- 只讀主工作樹 `docs/superpowers/plans/2026-10-23-podcast-delivery-board.md`、`podcast/review/system-completion-2026-10-26/desktop-ready/work-plan.md`、協調檔最近兩日P3行及其當日前置，並核 `.tmp/codex6*/`／`.tmp/codex7*/` summaries與handoff；早輪STOPPED以最終receipt取代目前狀態，歷史不抹除。
- 本輪執行 `gh pr list --state open`、`gh issue list`，另讀#70/#75/#76/#77/#79/#80/#82/#83/#39及review comments；未關PR／issue、未合release/default。
- Claude記憶目錄的project檔只讀；其中 `writer-led-division.md`、`notion-writer-is-claude-app.md`、`research-report-skills.md`、`p3-ci-parallel-20261029.md`用作找原件線索。記憶的舊VM／排程／200h與待上陸說法均以本輪共用頁、Git、native或完成收據校正，不把記憶本身當最新驗收。
- 沒有查行情、抓IG新頁、寫Drive／Notion、部署或改任何產品程式。未定稿任何新的市場數字。圖卡與發布的未知保留，不因工程DONE代驗。
- 本票完成draft PR後，在既有協調檔追加 `codex:p3-backlog READY pr=… ready_items=39 owner_items=4`，供原Claude立即接手派已授權的開發／唯讀工作；這是本人本票明示的交接，不代後續施工已啟動或完成。
