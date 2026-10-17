# EP65 B 線交付

時間：2026-10-18(Sun) 01:30:55 +0800。結果：Skill ZIP及離線收件工具已交，可進主責整合／跨模型review；尚無真app候選稿，未宣稱可錄／已上傳／已同步。

## 實作與相依

- `podcast/tools/ep65-app-intake.py`：Python標準函式庫，`verify-skill`／`verify-package`／`prepare`／`receive`。獨立於舊EP64 receive、P2、D共同gate及未合併app-build分支；執行不需外部checkout、模型、token、網路、套件安裝或SSH。
- `podcast/tools/ep65-app-intake.test.py`：23項本機測試；fixture均註明synthetic，不能當app回稿／凍結資料／本人實測。
- `app-trial-ep65/jcv-ep65-app-writer.zip`：v0.2.0-ep65，13 members／11 references。SHA256 `ded61da8a2141334af052b5f0334c01f3489c4ab46a8f5889b6c6da21810c217`。完整Skill source及references同目錄`skill-source/jcv-ep65-app-writer/`。
- `app-trial-ep65/先讀我.md`：本人與主責收件操作。ZIP本輪以原`claude-app-build-prep-20261016`工作樹的`podcast/tools/build-app-skill-zip.py`離線產製；其scope只在建置，交付物與新工具沒有該工作樹的runtime相依。可由source及references manifest重建，不需攜帶外部原料。
- `ep65-b-contract.md`：A/D manifest、subject、revision、provenance對接；A真exporter adapter已讀source實作，不只支援自訂fixture格式。

## 行為

收件先驗主責指定A manifest原始bytes SHA、source每檔bytes/SHA及Skill ZIP pin；EP65三原件全留exact bytes，submission原文另保留。初稿r0與一次修訂r1共用同package／Skill，修訂須指向初稿完整subject；錯集、錯包、缺件、preview、dry-run、漂移、重複路徑、symlink、逃逸、多修與重置均拒絕。並行重送透過fcntl lock及原子generation處理；同submission只NOOP，衝突不覆寫。中斷pending與lock保留，不自動刪鎖。

`prepare`依主責提供的真app對話URL、可見模型與交稿時間，計算收到三原件的bytes/SHA；不叫模型或代寫。平台來源只標`CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED`，需本人／主責另核原平台。輸出`RECEIVED_UNREVIEWED`、recording_ready=false、publication_allowed=false；收件不代替雙證／共同gate／本人選稿。

A真輸出使用`ep65-frozen-export/v1`，payload在`sources/<path>`；要求frozen true／FROZEN_EXACT_EXPORT、missing/blockers空、research/writing canonical checks exit0、native transport／sourceIdentity正確。A原manifest不改寫，D須用相同SHA與sources reader，不能normalize換包。

## PR9與Skill來源

已用`gh pr diff 9`讀真diff，再以確切head `dde2e82ab632fe915d984c9cb7cde2637649dc28`取editorial原件。來源：https://github.com/qw2811569/jcv-podcast/pull/9 。收據`ep65-b-pr9-editorial.diff`／`ep65-b-pr9-source.json`。

當前P3工作樹editorial尚無該新節，但含既有dirty本人規範；本線不覆寫canonical。Skill reference保留當前bytes，僅將舊重複段換成PR9 exact〈同集論點重複〉，source-manifest同時釘current source SHA與PR9 head／完整原件／section SHA及轉換。Skill只引用該節，不複製第二套詞表門檻。主體＋論點＋新增用途、一次短引、機械有限覆蓋與內容互審責任均可由ZIP真讀回核對。

其餘10份references是current source exact bytes；包含週三流程、voice／詞庫／稿錄回看、audience與production等。舊平台／Qwen文字只保留歷史原件，Skill明確以本次owner決定的Claude app B臂為準，不啟用舊分工。Skill methods與未來A已綁methods若不一致即停交主責，不由app自行擇寬鬆版。

## Red／green與真證據

- `ep65-b-red.log`：先寫測試，入口未存在時FileNotFoundError（非聲稱語意測試已跑）。
- `ep65-b-adapter-red.log`：A真schema接入前，既有17項基礎測試後新增adapter失敗，PACKAGE_SCHEMA_UNSUPPORTED。
- `ep65-b-prepare-red.log`：prepare未實作前失敗。
- `ep65-b-dry-run-red.log`：新增dry-run反例時出現「ValueError not raised」；修正後拒收。
- `ep65-b-output-path-red.log`：輸出root的`..`逃逸反例先失敗；修正後在任何寫入前拒絕。
- `ep65-b-green.log`：`python3 podcast/tools/ep65-app-intake.test.py`，23 tests OK；含wrong episode/package、漂移／缺件／額度、原文保全、provenance宣告、並行重送、ZIP reference漂移、JSON重複key與路徑安全。
- `ep65-b-skill-build.json`／`ep65-b-skill-verification.json`：原builder真建ZIP；新verify-skill逐member CRC／bytes／SHA／references manifest／Skill links真讀回，13 members／11 refs。builder的DRAFT_PENDING_CLAUDE_REVIEW保留，不冒充已跨模型ACCEPT。
- `ep65-b-cli-smoke.json`：真CLI prepare/receive、交付ZIP、synthetic資料包，兩指令exit0，三原件bytes相同、recording_ready=false。明標test_only=true／app_draft_received=false。
- `ep65-b-actual-package-blocked.json`：實讀A本次正式唯讀缺件export之manifest SHA `20259ca3e91c5954d29890720b244a0c1c7f0c5cc14c949880231fa157559a2e`，本機真CLI verify-package exit2 `PACKAGE_NOT_FROZEN`；沒有產生候選。

## 阻礙與下一步

真依賴：2026-10-21(Wed)未來EP65尚無完整凍結研究；A原export仍missing／AIR_DATE_NOT_REACHED／EP65_NOT_REGISTERED。Drive尚未證明連線與上傳、app尚未實際安裝Skill或回稿、本人尚未選稿。Skill與工具可先交，不造未來資料／交易／選稿。

主責下一步：依`ep65-b-files.json`整合本線；統一真跨模型review與CI。D讀contract，讓共同流程讀A真schema、sources相對路徑與B subject；未來真包到位後用固定SHA走prepare→receive→D register/gate，兩稿同包與本人選定後才經既有P3程式同步。部署時段由主責排，避codex-cards-r6／codex-binding-drift；本線不部署、不發PR。

本線未寫EP64原稿／recording binding／registry／交易／選股／發布狀態，不發IG／Notion／mark-published，不碰P4 nginx／htpasswd，不改D檔或其他checkout。只修改列入本線清單的新檔，並用fcntl append共用progress；不宣稱對既存dirty做過全域保全驗收。
