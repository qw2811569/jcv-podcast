# EP65 雙候選 operator

`--root` 指本 repo 的 `podcast/`。只寫 `ROOT/data/ep65-flow/`；不取 author guard、不啟動主筆、不改 canonical 稿件／registry／交易／錄音 binding。此輪未部署或啟用 writer。

1. 主責先用 A 的既有唯讀 operator 取得真 frozen run（連同 native、transport、export-source、source-manifest、chunks/final 原始 sidecars）。`WAITING_SOURCE` 不可初始化，不以合成 fixture 代替。從 B 真 ZIP 另 pin `--skill-sha`；資料包身分仍是 A 原 manifest bytes SHA，不正規化重包。
2. 到資料合法齊備後，初始化一次；同一 root 不接受換包重置輪次。`operator.json` 只可含 `gateRoots`、`writer`，預設 writer 為 null。

```bash
node podcast/tools/ep65-flow.mjs init --root /absolute/podcast \
  --package-directory /absolute/A-run --package-sha SHA --skill-sha SKILL_ZIP_SHA \
  --operator-config /absolute/operator.json
node podcast/tools/ep65-flow.mjs capture-author --root /absolute/podcast --revision 0
node podcast/tools/ep65-flow.mjs register --root /absolute/podcast --candidate /absolute/B-intake/r0/manifest.json
```

A 必須由正常 author lane 當日產出、既有 staged checker 仍為 `SELF_REVIEWED_DRAFT`，兩份 brief 與輸出必須吻合 author 原收據及同資料包；不重跑 author。B 收件沿 `ep65-app-intake.py`，D 重算 importer subject 並保留三原文、submission 原文與原 manifest。各線 revision 只可 0、1；修訂必接本線初稿 subject，所有舊版保留。

3. 主責用真研究與原始互審收據備好各自隔離 root `ROOT/data/ep65-flow/sandboxes/A|B`，在 init 的 `gateRoots` 固定配置。不能只複製兩份稿件，不能偽造 mtime、來源、自審或 delivery 接受原文。本文不授權向正式機大包下載。缺正常 consumer 支持檔／真審稿時停在缺件。

```bash
node podcast/tools/ep65-flow.mjs gate --root /absolute/podcast --arm A
node podcast/tools/ep65-flow.mjs gate --root /absolute/podcast --arm B
```

兩線執行同一份現有 style 與完整 `check-recording-ready`；先驗同包原件與候選 exact bytes，釘候選 subject、package、工具樹、隔離資料樹、原始 console、exit 與時間。只接 `recording` profile；card/release backend 未接回 503。程式不收外部 `PASS` JSON。來源／程式／簽名漂移後舊 PASS 無效。

4. P2 配置固定 script/root，以 stdin/stdout 一個 JSON 呼叫 adapter。P2 先用原 SSO cookie、Origin、CSRF、human intent 核對，再在固定 child env 設 `EP65_FLOW_TRUSTED_BRIDGE=1`；不能讓 client 自設 actor/env/path。這是私有程序信任邊界，CLI 不提供人類身份驗證。

`snapshot` 只讀；`run_checks` 跑真 gate；`propose_selection` 要兩候選當版真 gate，回五分鐘 nonce；`confirm_selection` 驗 exact expectedRevision/full subject/package、server actor、payload SHA 及單次 nonce。持久 idempotency 防重送；只記 `OWNER_SELECTED_NOT_SYNCED`，不自動寫 Notion。`revise_metadata`、選股與 render 尚無受控 producer hook，回 503；稿件修訂先回原作者/importer 的 revision1。

5. Notion 只經既有 P3 `syncRecordingNotion`。候選區 DB 必須由本人指定，與正式 DB 不同；候選頁標題為`候選稿B｜EP65 r0 草稿｜…`，避免被正式頁`^EP.65`搜尋誤認；正式標題仍為`EP.65…`。正式同步還需兩真 gate、本人選稿、**現有受控 consumer 已將所選版本採用到正式 canonical**，且程式在 production-tick lock 內重跑正式 root 錄前 gate；本工具不代替 consumer 升格 B。既有頁有任何未知／本人手改就保留並拒絕覆寫。

```bash
node podcast/tools/ep65-flow.mjs notion-plan --root /absolute/podcast --target candidates
node podcast/tools/ep65-flow.mjs notion-plan --root /absolute/podcast --target selected
```

未來主責在已排定、不撞其他正式任務的維護窗，另經審查部署並明配 writer `{enabled:true,hostname:實際正式hostname,candidateDatabaseId:本人指定DB}`，才可使用 `notion-sync --target candidates|selected --maintenance-reference 真維護窗編號`。這不是本輪正式寫入授權。開發／測試 writer 維持 null，憑證由既有本機 Notion client 入口讀取，不搬 token。

驗證：`node --test podcast/tools/ep65-flow.test.mjs`；B/D 真 CLI 合成接線：`PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/ep65-flow-integration.test.py`。fixture 不證明內容接受、本人手機選稿、正式採用或 Notion 完成。

D2 容量與收據契約：A2/B2 source 上限256檔、單檔16MiB、總128MiB、manifest4MiB；D regular讀取16MiB，manifest另限4MiB。gate sandbox樹總512MiB、checker工具/支援樹128MiB，各至多4096檔、8192 entries、深度32；讀檔前先檢size與剩餘budget。超限仍拒絕，不以略過來源解決。

每次init/load/gate都以`spawnSync('python3', [same-repo/ep65-package-proof.py, '--root', RUN, '--expected-sha', 原SHA], {shell:false, timeout:60000, maxBuffer:1MiB})`驗原run。共用helper負責template僅兩pin替換、native/chunks/final全鏈、CORE六檔、brief與method snapshot逐bytes/SHA；缺helper明報503 `PACKAGE_PROOF_HELPER_MISSING`。legacy `jcv-ep65-data-package/1`與manifest自述native不再可初始化。成功config與gate/Notion receipt留helper/template/native/transport/source-manifest/exporter及原manifest exact SHA；scope是operator-pinned receipt integrity，不是遠端簽章、OS隔離或內容ACCEPT。相同包不rewrite/normalize；舊版未含proof pin的flow需另經主責受控處理，本工具不重設原revision/nonce歷史。

D測試的正向初始化使用B2 `ep65-package-proof.test.py:build_run`完整合成native鏈，143檔/>73MB/5MB JSON/160KiB metadata用於容量回歸，仍用真checker得到缺件BLOCKED。Notion兩步測試使用同一mock workspace與既有真syncRecordingNotion，不測網路、不繞D正式root gate、不冒稱正式同步完成。

真EP63唯讀容量驗證需明配`EP65_FLOW_REAL_EP63_ROOT=/absolute/canonical/podcast`再跑D tests；未設時該項明列skip。可另設`EP65_FLOW_TEST_EVIDENCE_DIR=/absolute/local/evidence`存真checker BLOCKED、容量摘要與mock Notion兩步收據；這些不是正式內容PASS。
