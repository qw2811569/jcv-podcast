# C03 raw transport 唯一 R1：獨立同點復驗

## ACCEPT_NARROW

**僅接受這四個 exact source pins 的 governed raw transport 窄工程候選；原三 RED 已在真 producer/consumer 路徑關閉。** 不替 live/native、web、formal 或 EP66 可錄簽字。不要求第二 fix／第三 integration。

threadId：`3ccec60f-e62c-4073-ac9b-380da162b48f`（已讀回 controller native envelope）。R1 task：`task_e_6adb0be42490832383c8701f437259e4`；controller base：`76026be4726ac58bdd4a6f00c6f8341ed375c5b0`。原 review 的 `REJECT`／`threadId:null`、原 self-report、原 RED、作者 R1 報告與 raw 均唯讀保留，沒有改成事後 ACCEPT。

## 三個原 RED 的實測結論

| 原反例 | 本機 Node24 真實結果 | 來源位置 |
|---|---|---|
| R1 刪 `transport_ref`，只機械重綁 descriptor content-address/source/row refs，保留 governed identity/date/rows/origin | validator 與 offline pin reader 都 `SUPPLEMENTAL_TRANSPORT_REF_INVALID`；不降格 legacy | `podcast/tools/lib/research-news-sources.mjs:128–134,169–174,194–213` |
| R2 只於 raw body 尾加 1 byte，manifest/descriptor/pins 完全不動 | cacheHit 完整成功前即 `RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT: SUPPLEMENTAL_RAW_DRIFT`；追加 RSS 0、FinMind 0；body/descriptor/manifest bytes、inode 不變 | `podcast/tools/collect-research-news.mjs:447–455` |
| R3 original native Response/json 與真 governor 成功，clone 無 reader、`arrayBuffer()` 永不 settle | 約 **8.06ms** 回 `RAW_CAPTURE_CAPTURE_READER_UNAVAILABLE`、`complete=false`；arrayBuffer 呼叫 **0**；query attempt 1、base fetch 1 | `podcast/tools/lib/research-news-sources.mjs:43–51,151–156` |

R1 的 `transport_binding: finmind-governed-response/v1` 確實從 governed producer 到 manifest source；offline pin fixture 由該 source 攜帶 binding 至 `finmind_news_pin`，再回到輸出 source，與既有 validator 的 expected metadata 全等。反例保留此獨立型別，不靠 descriptor optional 欄位決定是否驗 transport。合法沒有 governed binding 的 descriptor-only legacy fixture 仍 `complete=true`，checker 回一份 descriptor receipt，未冒 raw 證據。這不是「任意刪光所有自述 metadata／重算所有外層 pins」的外部身份認證，也不宣稱突破既有 immutable pin／consumed brief hash。

R2 另做**已 consumed/frozen** 同點復驗：在 `/tmp` 建 `brief.research.json`，required_inputs 綁真 manifest SHA/bytes。未漂移時同參數仍 `cacheHit=true,complete=true`，零 RSS/FinMind，所有 bytes/inode NOOP。之後 body 增 1 byte，立即拒絕；body、descriptor、manifest、brief pins 的 bytes/inode 及原 request receipt 全不變，零追加請求。未凍結與已凍結兩條均實跑，不只看 timer／schema。

## 必要正證據與計數

- G1：15 cases，exit **0**，stderr 空。真 P1 snapshot query、原 Response/native json；BOM/whitespace/Unicode exact body **119 bytes**，SHA `dc71a14c42711b39e042c283a2a0f8aed5b211aad594fbe148388d32556f8f6d`，不是 rows stringify。data 與 query rows 相等；[]/null/omitted data 合法成功。
- 真 baseline query 對照 HTTP402、429、payload402、invalid JSON、schema：capture 路徑的 sanitized silentDrop error code/status/message 全等，原錯優先。三個 cooldown cached-block probes 各 attempt1/fetch0；already-aborted 直接 query 保留同一 error object、token1600/fetch0。沒有改 governor/registry/classifier。
- stream 超 2MiB 約77ms回 P3 gap；clone throw／stream failure 各自回 raw gap；真 8 秒 stream timeout 約 **8024.40ms** settle。無 refetch/HEAD、無 tee hang、兩組 `unhandled=[]`。
- G1 transport：query attempts **17**（14 次 injected base fetch、3 次 cached block）；另 baseline direct query5/fetch5、direct abort query1/fetch0。總 query23/base fetch19。raw summary `baseCalls=13` 只計 runCase，另 fallback local1及 baseline5，不把它冒全域／wire counter。silentDrop sanitized spy14次。
- G2：15 cases，exit **0**，stderr 空。真 collector 保存 body→descriptor→manifest，再真 offline pin reader/checker，source/event 同語意，offline governor import/query/fetch 全0；body 漂移 reader/checker 拒絕；typed 降格拒絕；正常/frozen cache 以上述結果成立。
- G2 governed query4/base fetch4、RSS fixture fetch4（初次 collector 與三個 writer cases）；silentDrop0。samebytes writer inode NOOP；existing drift不修復；descriptor path故障保留orphan body、partial manifest `complete=false`、不追加上游。
- 週三／週五／任一registry今日airdate／missing/bad JSON/no episodes 均 import/query/capture 前拒；budget0 query/fetch0。所有成功日期是明標週一 fake fixture，不是今天週五 live 授權。

## Runtime／harness 界線

作者 R1 `G1.argv` 與 `G1.stdout` 第一行都證實 **Node v22.22.2**，G2相同；不能以 root Node24 或報告措辭代替。作者 G1exit0、G2exit1 的真 raw 保留；G2唯一 failure 是 `fs.symlinkSync` setup 的 Node permission error、發生在 collector前，非 source failure。Node22 的 hook 在作者 raw 有實際結果；本審另以本機 **v24.13.1** 實跑，不以版本名稱推定可用。

本次從**原 reviewer**（不是作者 R1）複製 `probe.mjs/run.py` 到全新 `C03-raw-transport-R1-pi-review/` 後，僅改 reviewer harness：

1. 核 R1 exact pins、six original receipts 與 full native diff；用純記憶體 unified-hunk reverse 核四 code 回 before-seed pins，逐byte核18個新增 evidence，含巢狀 `full-diff.patch`；未 Git／apply／寫 tools。
2. 原 pending-arrayBuffer 故障保持，新增 elapsed與arrayBuffer呼叫數；不靠看 source 有 timeout 簽無 hang。fault 是 clone-only boundary，不是 native clone 一般行為。
3. 原兩個 RED 改成要求真正拒絕，傳遞新 source binding至pin；補合法legacy與正常/frozen cache bytes/inode／追加請求斷言。
4. **沒有重跑 symlink case**，從本次 writer cases移除而非將失敗改 PASS；原與作者 permission gap仍是未驗，不放寬read/write權限、不第三組補綠。

入口：`python3 podcast/review/system-completion-2026-10-23/cloud/C03-raw-transport-R1-pi-review/run.py`；G1/G2 exact argv/stdout/stderr/exit 均存新目錄。child乾淨env、不繼承credentials，Node permission只准寫新 `/tmp`，六份snapshot依原路徑逐byte複製；只替代 silentDrop I/O sink與unused throwing datetime export，其餘core不改。Linux seccomp socket/connect/socketpair EPERM；每組一次故意loopback socket自檢證實blocked，零network traffic，global fetch tripwire0。沒有改 `/dev/null`。runner 的 unshare說明沿舊已知不可用紀錄，本次未再試unshare。

## 原件／source 完整性

shared-context再check：PASS revision84，state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`。physical cwd是指定worktree，host `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。

full native diff **203373 bytes**，SHA `d9e62705c3037adc2b53935d3f3e4285d1395f77cbe0d28d3d824107e5398a6c`，4code＋18evidence（144768 bytes）完整核對。四個 code 以目前bytes反向核native hunks後，等於receipt的精確before；18新增evidence逐byte等於native additions。這是本審無Git的內容核對，不冒稱重新驗遠端base Git物件。

| code（podcast/tools 下） | 本次 before = after SHA256 |
|---|---|
| lib/research-news-sources.mjs | 8a5ca116595054a8be3d76fc34dfdc3cef729b59fd4b8878e9768d11355a1d2d |
| collect-research-news.mjs | 877051c2aced3df0b34e18363bd7edb70ec995930a3b5307ea5d481556e6b0e4 |
| lib/research-news-sources.test.mjs | 8442a690c12e9b9e016d85fba1055b7300b41009fcb96bd72f86337424b1faf5 |
| collect-research-news.test.mjs | a489e7ee252261cac98784be9491280452192a1c85db7793d1c8077b755f4e09 |

`before.json`／`after.json` 核132個來源／snapshot／原C03證據／舊Pi review／作者R1原件，全部相同，SHA均 `bd1d4f0717f913fb3b68956262acbb575864010613edd8bdf17ac1a1b27f183c`。原six evidence依R1receipt各bytes/SHA核對無誤，原null threadId未修改。C05/C06/CI他人新增或修改不在本次污染判準。

## 未驗與不得升格

symlink/unsafe-root/ancestor完整runtime矩陣仍未驗；原43 owned suites本次未重跑（作者43/43不冒獨立證據）；沒有重跑舊N1/R1/CLI／v1/RSS/O2全封版。未另擴充所有identity/date/body-mismatch變體、一般network-error矩陣或integration3。以上gap獨立列示，不算 source failure，也不宣稱已通過；三個指定RED與必要真consumer正例有本次直接證據。

live FinMind／真upstream／模型／VM/GCP／credentials／Git操作／production自修均0。窄ACCEPT只涵蓋本報告四pins、指定fixture producer-consumer與三RED閉合，不等於新聞全來源擴充、TLS wire identity、web接線、formal或EP66 recording-ready。
