# C03-R1 — 唯一一輪定點修正

你是真 Codex Cloud 修正 worker。Repo P3 `qw2811569/jcv-podcast`，environment `6ad1968ccfd48191988f35f28ba7b8a8`，branch `p3/system-completion-20261023`；**開工 HEAD 必須 exact `eb548e9305e87612b87a35d99bec6f0faa5903ea`**。先讀 AGENTS／repo 入口並核 HEAD，缺輸入或 SHA 不等即保存原錯誤／實際值，不改任意 branch 湊。Cloud 缺本機共享 context 路徑時明報，不猜正式 VM。你不是唯一工作者，不 revert 他人 code。controller 本機只 dispatch/recover，不替你實作或簽獨立驗收。

## Owner／dependencies

- owner：本真 Cloud task，只做 C03 已證反例的**唯一一輪 bounded targeted fix**。不再自行派 agent／Cloud、不加輪、best-of-N=1。
- root owns integration、其他已驗部分及後續獨立驗收。不得改 C02b/calendar、voice、cost/C09、C08、Permit、SOURCE28、B3/native、R069、registry、credentials、P1/P2 或正式資料。不得 push／merge／部署／Notion／行情 API／FinMind live。
- 先讀 `podcast/review/system-completion-2026-10-23/cloud/C03-independent-review.md/json`，保留 N1／N2 原 RED 與 stdout，不刪、不降 assertion。
- C03 原 full diff seed：`podcast/review/system-completion-2026-10-23/cloud/C03-diff-20261023T052445Z.stdout`，57205 bytes，SHA `eb16f552ba419c1a9a698c7ca05e541cbacfb55041cc977905f0493a178ab162`。base 可能已含原 C03；先看實際 source，已含不重套。若缺則先 `git apply --check`，只在你的隔離 checkout 套 seed，記錄。這不是原票已接受。
- 來源／consumer 邊界參考 `cloud/finmind-source-audit.md/json`。既有 research guard 是 `podcast/tools/lib/finmind-research-guard.mjs`（先核實際路徑），只使用，不修改；外部 workspace/governor 的真 transport 能力是依賴，不猜 token、不改 P1/P2。

## Exact owned scope

原9檔：

1. `podcast/tools/lib/research-news-sources.mjs`
2. `podcast/tools/lib/research-news-sources.test.mjs`
3. `podcast/tools/collect-research-news.mjs`
4. `podcast/tools/prepare-cowork-materials.mjs`
5. `podcast/tools/build-cowork-brief.mjs`
6. `podcast/tools/build-cowork-brief.test.mjs`
7. `podcast/tools/lib/podcast-author-context.mjs`
8. `podcast/review/system-completion-2026-10-23/cloud/C03-result.md`
9. `podcast/review/system-completion-2026-10-23/cloud/C03-result.json`

只為本輪必要最小 CLI/config 行為，可補／改 `podcast/tools/prepare-cowork-materials.test.mjs`、`podcast/tools/collect-research-news.test.mjs`、`podcast/tools/lib/podcast-author-context.test.mjs`（若原無則直接測試可新建）。不新增平台／transport wrapper／其他 production module，不放寬整個 consumer 的既有來源範圍。超出 owner 就保留具名 gap 給 root，不偷偷擴 scope。

## 已證反例與必修行為

### N1：同 raw 下改事件語意必拒絕

獨立 reviewer 以兩份公司 pin，真 `collectResearchNews → buildCoworkBrief → writeCoworkBrief → authorContext` baseline 成立後，完全不改 raw bytes/SHA，只改 event title、日期為2099、stock為9999、raw_ref指到另一合法已綁公司的 pin；四案 builder／author全接受。壞 ref SHA 對照有拒絕，證明目前只守 ref 完整性。

在真 consumer 邊界由原 raw bytes 重新 parse／重建受控 supplemental source descriptor 及 event row：驗 dataset/code/query window/retrieval/publication fields、row identity/index 與 raw_ref 屬於該 row／公司；比較所有會投影給 author 的語意，不信 manifest 自稱的 title/date/stock/provenance。保留原件、RSS `research-news/v1` envelope、O2 URL variants/event hints、未確認／quarantine 語意、同公司同日多篇。不能用刪除 supplemental event 或消音 author 投影來讓反例綠。

### N2：真 CLI/config 接線與 pre-query fail-closed

- 加一條安全、具 expected SHA 的明確配置入口，經真 CLI → prepare → collect → brief → author；manifest/config 是 bounded regular file、root contained、拒絕 symlink/escape、unknown options／錯 SHA／raw drift。配置 required source 失敗明列 gaps/complete:false；合法空 pins 是合法空結果。default pin-only，不得默開新來源或虛稱來源已擴充。
- 證明真 prepare selection_context refs 與 builder 合法綁定，不能刪 refs 或放寬全域來源名單來繞 `research_news context 越出本集已綁研究範圍`。scope不夠就列該缺口，不能拿直接 JS collector 成功冒真 CLI 完成。
- registry missing/invalid、clock invalid/不可證、Wed/Fri、registry air_date 必須在任何 query 前拒絕；每次 transport／redirect 重驗，沿既有 research guard、noRetry／governor，不寫一個較寬的仿製 guard。
- 獨立 missing-registry Monday fixture 已證真 collector仍呼叫本機 stub `queryFinMindDataset('news',...)` 一次。stub成功 `[]` 之後又一律 `RAW_RESPONSE_BYTES_UNAVAILABLE`，代表可能耗配額卻永遠不可能完成。若此 transport 沒 raw-capable contract，必須 **外請求前**具名拒絕；不能先發 request 再必定丟 gap。可測的 raw-capable injection 要沿既有 guard/governor建request/auth，raw response 可追、headers/token不落 receipt。今天2026-10-23 Fri，本票真 FinMind upstream requests 必須0，所有 external network亦0。

## 正反測試

- 以原 raw 不變的 N1 四案跑真 builder與author，不只 helper；加正常兩公司／同日多篇、合法空pin與壞ref SHA對照。改 stock／window／retrieved/publication／row-ref 同樣不得自洽造 manifest 逃過。
- 真 CLI（child process）expected config SHA → prepare → real collector → real brief／author，來源都為 isolated fixture；配置缺失／壞 SHA／path／required failure／empty 分開。只允許在 RSS、無關 financial I/O、stub governor 的實際 I/O邊界注入，不能替換被測 CLI/parser/producer/consumer。
- 缺／壞 registry、壞 clock、Wed/Fri、air_date、transport raw能力缺失，全是 query spy0、外請求0；redirect、402/429、schema與credential leak沿 noRetry，不新增 retry。不能碰外部 P1 真module做測試。
- O2 v1／逐篇 RSS raw反查／variants/event hints、已消費 brief／recorded保護及普通非configured流程保留。只跑必要直接／integration tests，不全 npm/CI。

## Done／Reject／Rollback

Done是可回收修正 diff或commit（不push/merge），列 exact HEAD／是否seed、changed paths、source bytes/SHA、實際測試 argv／stdout／exit及spy值，更新原 C03 result md/json。source原件與已消費brief bytes保全。Cloud test綠只簽相應fixture，獨立驗收由root另做，不宣稱 live／formal 或來源已擴充。

任一 N1/N2要求仍紅，保留原錯誤與精確 source/function/依賴，明列 partial；不得自動派第二修、刪測試或降 assertion、換 raw 來躲同raw反例。Rollback只撤本票owned修正；不動其他人差異，不刪既有raw／freeze／state／budget／原RED。合法截止22:00／23:59、修訂budget、subject/nonce與已錄保護不變。
