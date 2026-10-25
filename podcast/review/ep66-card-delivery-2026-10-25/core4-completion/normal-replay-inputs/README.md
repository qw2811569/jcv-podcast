# EP66 normal replay 真輸入封件

狀態：READY供Root封私有seed；僅retrospective review inputs，不是整條normal／formal已接受。原pure producer及既有isolation checker均已真跑通。

- physical root：`/home/chenkuichen/app/jcv-podcast/podcast/review/ep66-card-delivery-2026-10-25/core4-completion/normal-replay-inputs/.tmp/friday-replay-20261025-core4-normal/docs/self-media/podcast`
- 原preclose wrapper：`ep66/editorial-intake.preclose.json`，54243B，SHA `9cd4dd406aa415fcfc53cc33c1aff51d12574fbf5c9bda03b9a5a50b12b16606`，原captured_at10/22 18:32:42+08未改。
- 真postclose：3057B，SHA `3ed42ae27f76ac259ad251b118e7404042cfb63613215c5c4eb487d3c9768414`，built_at `2026-10-25T04:58:52.942Z`；market before／after皆10/22。輸出逐byte由原R2 `buildPostcloseDelta`產生，沒有後改schema。
- 既有`replay-receipt.json`：SHA `4887a95d3fd1659c2e60cfb8950d25aa3cfbda5c2ea30cc90678f16567ac27c5`，用原`isolated-replay-receipt/1`閉合欄位，既有`assertIsolatedReplayRoot` PASS。historical_as_of在此原契約指episode air date23，market asof22由intake明列，取得時間為真現在。
- 本人最新EP64已發布確認已byte-exact複製到`ep66/publication-confirmations/ep64-owner-20261025.json`；真recorded_at保留，不再問／查IG，不因cutoff把人類事實推回未知，也不回填事前日期。

原preclose的五source receipts都有真檔／原SHA：provisional MP、SB、MOPS sii、MOPS otc、tracking snapshot。source paths在pure-builder-input-refs.json。SB 10個原source raw已全閉合（新讀回九份＋packet既有一份）；另有16份真10/25 fetched historical price／flow wire及正常scanner cache名稱、真TAIEX報酬指數五日原wire、原formal company-cache及其原stat/date metadata、原calendar／policy／EP64五檔contracts與native HTML/PNG。

有限copy的產品source只有5個R2 Git84 exact mjs（4個pure producer literal closure＋既有replay checker），nlink1、非symlink/hardlink，沒有node_modules／音檔／完整WT。當前view共83檔，57186861B；逐檔／metadata必要清單在ready-manifest.json。Cloud作者改原票owned產品檔，這些原始copy/inputs/receipts保readonly；執行修改版時另pin真版本，不能偷改舊input來通過。

本次只組review postclose：MP原PENDING_CHECKER沒有改PASS；MOPS仍原22觀測，沒有假稱今天全量IR重抓。生成欄位mops_ir_as_of是原producer本次重建時刻，這個限制已在replay reason與manifest明寫。scanner historical/company/舊calls→有效窗接縫交Root真Cloud修，不由本地改碼，不重置舊cap。

`ready-manifest.json`列的files＋required_metadata_files，以及manifest自身／本README足夠封seed；不要帶IG transports、巨大base64 envelope、controller暫存、node_modules、音檔、憑證或.git。逐一gitshow exact核由seed owner執行。0新模型，0測試suite，0canonical writer，0原15圖變更。
