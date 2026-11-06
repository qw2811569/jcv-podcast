# 正式端錄後逐字稿

2026-11-06(Fri) 本人裁示：錄後 ASR 必須先通過自動校對，才可由既有程式追加原 Notion 頁尾。其他 Notion 內容仍由 Claude app 寫；`recordingNotionWriter: claude-app` 保留。本分支是 L3 候選，須同 head CI、Claude 獨立 review 與另案部署；fixture 綠燈不代正式原音、provider、Notion 或通知驗收。

## 流程與開關

`run-postrecord-transcript.py --tick` 是有限 oneshot：Firstory RSS → 下載 → offline large-v3 → correct → 真 builder → 閱讀 projection/check → 原 append-only check/apply → 獨立 fresh 全頁 readback。不新增 queue、daemon、Notion 客戶端或寫頁方式，不改 registry、錄音／發布事實，不建立 Notion 節目頁。

| enabled | correction.enabled | notion_append_enabled | 結果 |
|---|---|---|---|
| false | 任意 | 任意 | DISABLED |
| true | false | false | ASR_READY |
| true | true | false | CORRECTED_LOCAL_READY |
| true | true | true | NOTION_READBACK_VERIFIED（成功時） |
| true | false | true | 設定錯誤，零寫入 |

範例設定見 `deploy/podcast-local.production.example.json`，預設 ASR-only。三個開關分開；後開校對／append 沿同 generation 接續，不重跑已驗 ASR、不歸零任何次數。material identity 綁 ASR runtime/model pins、RSS proof、source closure 與 episode sidecars，執行開關另存 switch history。已進校對後的 launcher/model/budget 改變仍是 SOURCE_CHANGED。v1 舊 generation 不自動遷移或升格，保留原件交 owner 具名核對。

ASR-only 不需要 `notion_config`、Notion token、page resolver 或 launcher。共同 runtime 仍先驗 production-vm、writerHost、config／manifest pins、所有 source bytes、local model pins；ASR offline，OMP/MKL threads=4。正式不得為本票安裝套件／模型。音檔與 redirect 只收 HTTPS、拒絕 URL 帳密；測試 loopback 必須明確替代 ASR，CLI／設定無開口。

新集從 `first_auto_episode: 70` 起，registry 可 published 或 in_production，仍需原 RSS prove() 唯一 `EP.<N>｜`、guid/pubDate/enclosure/air_date 證據。backfill 只准 ep66/ep69；EXCLUDED_EPISODES（ep64/65/67/68）未改。上架前 WAITING_RSS_PROOF。本流程不是上架前母帶入口。

## 校對產物與驗證

原件在 `podcast/data/postrecord-jobs/ep<N>/<generation>/`：

- `asr-*/audio.srt` 保留原 bytes。
- `correct-*/request.json` 綁集號、air_date、RSS、audio/raw SHA/bytes、cue inventory、references、candidate tables、版本／budget。
- `proposal.json` 是不可信模型輸出；`accepted-corrections.json` 由固定 validator 封存，綁 request/proposal/unresolved SHA。
- `unresolved.json` 私存時間碼、原句、候選及理由；`validation.json` 記修改量，`usage.json` 記起訖與可得用量。
- `build-*/podcast/ep<N>/` 放 builder/projection/receipt/timing/source-narration 與 audit；不覆蓋原集 transcript/authority/本人修改。

以上是 runtime outputs，不進 source manifest，每集不用部署。自動模式必須帶 `--correction-bundle`，只套通過的 cue patches；global 和 ep 表僅提供候選。手動 builder 維持既有 global→ep 行為，asr-fixes.json 與舊集成品均不修改。

模型每次完整看一集，只回閉合 schema：episode/request SHA、reviewed_cue_count、last_cue_id、patches、uncertain。完整材料超過固定 bytes budget 即 BLOCKED，不 chunk、不補叫。patch 綁 cue ID／原句 SHA／Unicode codepoint offset／非空 from/to／evidence；拒絕跨集、零命中、重疊、改時間碼、漏尾及額外欄位。歷史表不是獨立證據；允許已綁公司／頁面專名，或同集其他 raw cue 已出現的字詞。這些機械證據不證明聲音一定聽對。

數字、小數、千分位、正負／百分號、中文數字與數量、買賣／否定／多空／期間詞均保守保護，patch 不得碰原數量 span，cue 前後的 literal 序列亦須相同；不依稿件修正本人數字或口誤。固定門檻由 EP60–63、EP66/69 校準：max patch length=16 codepoints、patch distance≤10、cue distance≤12、全集 Σdistance/Σmax(length)≤8%。校準腳本及全部輸入身份在 `podcast/review/postrecord-correction-20261106/calibration.json`，歷史數字修正只參與分布，不能取得自動修數字的許可。

uncertain 保留原 ASR，僅由程式插入 `〔ASR·待確認〕`；候選、理由、SHA、logs、疑點清單不寫 Notion，不另請本人回聽。receipt 永遠 `asr_draft`，不冒稱人工聽校。

真 builder 與 consumer-check 逐 cue 核正文／start/end，projection 再跑 --check。原有 exact ASR 重複可依原邏輯收斂並留 collapsed audit；校對造成的新收斂整批拒絕。keep-repeats 可明確保留。第一版遇 speakers/drop-cues/gap-recovery sidecar 會停止，須另案具名核對其轉換，不能靜默漏句／補字；原手動模式維持原功能。

## 原頁及可選 names-reference

原 resolver 只查「主題與內容」database `2f241c31-5276-80b9-aacb-dec0a438b0a8`，讀完分頁，核 `EP.<N>｜`、UUID、parent。不以 RSS 全標題、全 workspace search 或 IG 同名頁替代。

**0 筆是 WAITING_NOTION_PAGE**：ASR 和校對可保留完成，不耗 resolver 失敗額度；後續 tick 會重新 GET/query，頁建好即續原 generation，不需解除 BLOCKED。新集超過上架12小時沿 OVERDUE 通知一次；backfill 不報 OVERDUE。多筆、parent、title/database 結構錯誤仍立即 BLOCKED。

names-reference 透過同一 sync auth 邊界 GET 原頁及所有 children 分頁，只從正文抽既有 vocabulary 命中的詞，不把整份稿、附件、code 或逐字稿 tail 交模型。保存 page/time/source SHA。拿不到記 reference_gap，ASR 不受影響，校對僅收其他已綁證據。寫入前重查唯一原頁且 binding 不變。

## 受限 launcher：目前未具備正式啟用條件

`correction.launcher_argv` 無預設值；缺值不能 enabled=true。`model` 與 `budget.timeout_seconds/max_input_bytes/max_output_bytes` 必填，timeout≤900秒、input/output各≤1MiB。P3 只提供 seam，不繞 wrapper、不改 P1/P2 checkout、不建立 OS sandbox 或 systemd 隔離。

協定：controller 在私有 scratch/cwd 建 `instructions.txt`、0400 `request.json`，執行 `launcher_argv + ['instructions.txt','request.json']`。stdout 必須只有 proposal JSON，stderr 留 redacted log。環境使用 env -i 語意，僅傳 private HOME、固定 PATH/LANG、CORRECTION_MODEL、CORRECTION_BUDGET；不繼承 writer token、Notion config、NODE_OPTIONS、MCP 或 provider 環境秘密。wrapper 須由 CLI 強制 no-tools 或 read-only，並提供經驗證的 provider-only 本機認證入口；現有一般 launcher 的環境／單 brief argv 不能直接當此協定。沒有外部已驗 restricted entry 時，維持 correction=false／append=false。

`run-podcast-author-job.mjs:908–1007` 的實際既有方法是：workspaceRoot 來自 PODCAST_WORKSPACE_ROOT 或 host-local 設定，呼叫 `/bin/bash <workspaceRoot>/scripts/launch-claude.sh --local <brief>`，並展開 process.env；不能原樣當本票的限制邊界。

`podcast/tools/fixtures/launcher-snapshot/source-pins.json` 只是 readonly 測試 fixture，七檔 bytes/SHA 可以比對，**不是正式供應 manifest**。下次部署由 launcher owner 交受限入口及完整依賴閉包，建議不可變目的根為 `/home/chenkuichen/.local/share/jcv-podcast-launcher/<approved-manifest-sha>/`，相對路徑保留：

- `scripts/launch-claude.sh`、`scripts/launch-preflight.sh`、`scripts/redact-secrets-stream.sh`、`scripts/ai-git-identity.sh`。
- `scripts/lib/compose-agent-brief.sh`、`scripts/lib/model-handoff-identity.sh`、`scripts/lib/agent-data-integrity-preamble.md`。
- owner 提供的受限 entry 及其所有新增依賴；shared-context loader/profile、CLI、provider-only OAuth 仍是 host-local 前提，不打包憑證。

owner 先用 fake CLI 驗 no-tools/read-only argv、衝突旗標拒絕、config/MCP 與 env 邊界、redaction、上述兩檔輸入／stdout 協定；交逐檔 bytes/SHA、manifest SHA 與獨立 review。部署者逐項重驗 0 不符，才將 launcher_argv 指到該 immutable root。不可指開發 checkout、舊 portfolio launcher 或 fixture snapshot。P3 source manifest 只 pin P3 程式，不能代 launcher pin。

本人／主控需另安排正式部署授權、同 head Claude L3 review／CI、host-local 認證的有界預檢及一集正式全流程驗收。本票不連正式機、不呼叫真模型，認證活性仍 unknown。

## 次數、通知、時段與恢復

同集 native flock，直接 child 保留 lock fd，lock inode 不刪。stage running-before-exec／outputs 皆持久化，重啟先核 source/output SHA。成功 stage 不重跑。來源／output 漂移、舊 generation、未知中斷停原 generation，不能換票／開關重設額度。

校對每集累計最多3次實際 dispatch（所有 provider/fallback共用）；已知 provider 非零退避10、30分鐘，原有限 tick 到期才接，不 sleep 重試。schema／非法 patch／材料錯誤立即 BLOCKED。timeout、未知結果、仍有 child group 或 running correction 均 hold；即使 --resume-interrupted 也不重送校對，須 owner 核原 logs／子程序與既有結果，另案具名恢復。不得清 state、鎖、dispatch count 或重新 generation。其他 stage 原最多3次保留。

CORRECTION_FAILED／BLOCKED／OVERDUE 共用同集 persistent incident 身分，成功另帳。首次 send 前寫 unknown；unknown 不重送。明確 send_failed 最多3次 transport 嘗試；accepted 才 notified，不代本人已讀。uncertain 無通知。原 ops/Telegram transport 沿用，本票不發真通知。

週三／週五 Asia/Taipei [13:00,22:00) 不啟動；每階段與 apply 前檢查剩餘時間是否足該階段上限，不足記 DEFERRED_RECORDING_WINDOW、不啟動或扣模型次數，22:00沿原 tick 接續。不做執行中 deadline clamp。ASR timeout7200、correct stage保守預留模型timeout+120、build420、Notion stage1020/apply及讀回630；單次剩餘不足階段上限加60秒緩衝時記 DEFERRED_RUNTIME_BUDGET，不啟動該階段、下個 tick 續作；原 unit 7500秒總上限、KillMode=control-group、CPUQuota=400%、MemoryMax=8G/Nice=10 不變。timer 每10分鐘/Persistent=false 不變；不動 codex-p3-*。

## Writer 與正式驗收

Notion 前再驗 raw/bundle/output hashes、原頁 binding、真 timing/projection/source narration。既有 `--append-only` check 產 create-only prefix snapshot；apply 帶 snapshot SHA，另開 fresh readback 目錄重抓全頁。只有 page/canonical/prefix 全相同且 synced 才記 NOTION_READBACK_VERIFIED。部分追加／作者修改／不明頁尾保留原現場，不刪除或 archive。Notion API 無原子 CAS，仍須同頁單 writer；不能把讀回倒稱原子交易。

另案部署沿既有 backup→stage→pin→verify→rollback；所有有效 config/manifest pin consumer 同代更新、兩個 postrecord units 納入具名 inventory。未經原 review／部署門不得合併／安裝。本地 fake CLI、fake Notion API 與真 builder/projection/sync 綠燈僅證工程接線。正式收據須證：正式 RSS 原音→正式 ASR→受限 launcher 真校對→bundle→builder/projection→原頁追加→獨立完整 readback；開發不可提供 SRT。另驗失敗／重放／通知／錄音時段與回退，不拿安裝成功或 timer active 代證。
