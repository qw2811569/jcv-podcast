# C03 獨立 readonly 反證

結果：**REJECT／未接受**。只做 N1、N2 兩組，未改 production code、未 stage／commit，未另派修正；C02b diff 保持 held，未套。真外部／FinMind requests 均 0，所有被攔截的外部連線嘗試也是 0。

對象為 integration tree `/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023` 已套 C03 Cloud diff：task `task_e_6adaec8e4e248323b8a174fbb656188c`，原基底 `67f95b2ab7f4fff30b12a3a1e7ad0ee08b64b76e`，原完整 diff SHA `eb16f552ba419c1a9a698c7ca05e541cbacfb55041cc977905f0493a178ab162`。我非 C03 作者。本次測試前後六個受測 source/test SHA 相同，且符合 Cloud 報告。

## N1：raw 不變，manifest 事件內容被改

先用作者既有 fixture constructor 建隔離根目錄，但不跑作者 suite；我自行寫兩家公司、兩份不同的 synthetic pin 及 RSS bytes，再跑真 `collectResearchNews → buildCoworkBrief → writeCoworkBrief → authorContext`。baseline 為兩個 event，兩份 raw 都綁入 brief，上游 requests 0。

每案均從原 producer manifest 重設，只改一類事件欄位；兩份原 raw bytes／SHA 全程相同：

| 變異 | 真 builder | 真 author context | 判定 |
|---|---|---|---|
| title 改為原件沒有的公司正式保證獲利說法 | 接受 | 原樣投影 | RED |
| publication raw／parsed、event date 改為 `2099-12-31` | 接受 | 原樣投影 | RED |
| stock_id 改為 `9999` | 接受 | 原樣投影 | RED |
| raw_ref 切到另一公司、合法且已綁的第二份 raw | 接受 | 原樣投影 | RED |
| 對照：raw_ref SHA 改壞 | 拒絕 `SUPPLEMENTAL_ROW_MISSING_RAW` | 未到達 | 預期拒絕成立 |

這證明 validator 有執行，也會驗 ref 完整性；但是沒有把事件語意反查回 raw。來源定位：`lib/research-news-sources.mjs:91–103` 只驗原件 hash／ref 與 URL，沒有重新 decode raw row、驗 code/window/日期並重建事件；`build-cowork-brief.mjs:1095` 採其 refs；`lib/podcast-author-context.mjs:212–219` 直接投影 manifest 的 event candidates。不能用「raw SHA 有綁」簽事件內容已受原件約束。

## N2：required failure、真 CLI／config 與 registry 缺檔

這一組保留真新聞 producer／brief／author consumer。RSS 回應為記憶體 fixture；真 CLI 子程序只替換無關的財務 I/O module，沒有替換 CLI parser、prepare、news collector 或 supplemental validator。

| 案例 | 實際結果 | 可簽範圍 |
|---|---|---|
| 真 prepare 顯式傳 `supplementalNews`、required pins 缺失 | producer 對 2317／3037／6669 產 `PIN_MISSING, required:true`、`complete:false`、upstream 0；接 builder 時停在 `research_news context 越出本集已綁研究範圍` | JS option 真有傳到 producer；此 fixture 的完整 prepare→brief 閉環未完成，不能拿它簽上層整合 |
| 真 collector 直接 configured missing pins → brief → author 對照 | producer 與 author 都 `complete:false`，兩個 required `PIN_MISSING` 可見 | 缺 pin 不會假 complete，投影可用 |
| 合法 empty pins 對照 | producer／author `complete:true`、0 events、無 gap | 空結果與 required failure 有區別 |
| 真 CLI 加 `--supplemental-news` | exit 1，`COWORK_MATERIALS_BLOCKED 未知參數 --supplemental-news`，尚未 producer | 旗標安全拒絕；沒有這條供入入口 |
| 真 CLI 原有 `--episode --podcast-dir --write` | exit 0；RSS collector 真跑，manifest `supplemental_request_receipt:null`、sources 空、`complete:true` | 現有 CLI 沿預設 null，未配置新來源 |
| registry 不存在，真 collector 用隔離 stub governor | 仍呼叫 stub `queryFinMindDataset('news', {code:'2330'})` 一次，receipt 宣告 upstream 1；成功回傳仍轉成 required `RAW_RESPONSE_BYTES_UNAVAILABLE`、complete false | 缺 registry 未 fail closed；成功 query 可能花一次請求卻沒有可完成原件路徑。這是 stub 反證，真 FinMind 0 |

最後一案明示注入 **2026-10-26 Monday fixture clock**，以單獨隔離 missing registry 問題；不是聲稱今天 Friday 有做 live query。fake governor 完全建立在暫存目錄，沒有載入外部 P1 module；callback 只寫本機呼叫紀錄並回 `[]`。

CLI/config 的來源證據：`prepare-cowork-materials.mjs:264,308` 只支援 JS 參數；`:337–350` 的 CLI parser 只收 replay/episode/podcast-dir/write，呼叫 prepare 時沒有 supplementalNews。限縮搜尋 production `podcast/tools` 與 `scripts`，除定義／上述轉傳外沒有找到新配置 caller。這不是保證所有外部系統不存在配置，而是此 repo 目前沒有可驗的供入鏈。

prepare→brief 的 context 錯誤發生在既有 bound-source 範圍檢查，可能包含原有 Wednesday fixture／來源契約不相容；本次不把它誤稱由 supplemental 缺 pin 引起，也不擅自刪 selection_context 讓它通過。直接 collector 對照才是 required failure 投影成立的證據。真 prepare 鏈仍需 owner 核準精確 refs 與 consumer 契約。

## 證據、限制與修正範圍

同名 JSON 保存完整 probe source、raw stdout／exit、每案投影、raw before/after SHA、兩次 fixture 前置失敗與 dependency 缺失回執、來源前後 SHA、所有 native CLI argv／stdout／stderr 及 network guard 紀錄。最終 Node exit 1 是獨立反例 RED；不是用 shell 成功代表測試綠。N1 已完成後只重用其原結果，沒有反覆重跑或擴第三組；N2 僅補齊 fixture 必須的非空 disclosure ledger 後完成。

環境缺 `ajv` 時，以 in-memory resolve hook 唯讀使用同 P3 既有 `/home/chenkuichen/app/jcv-podcast/node_modules/ajv` 8.20.0，未 install、未建 symlink、未改 checkout。既有圖譜的本輪 exact coverage 顯示 podcast/tools excluded；另一 runtime 圖仍為 10/7 代次，因此本次以 exact source／bounded rg 與真函式行為為證，沒有拿空圖說不存在。

最多一次 targeted fix 由 root 決定，不在本票自行實作或重派。必要收斂範圍：

1. `lib/research-news-sources.mjs` 及直接測試：由 pin 原 bytes 重建受控 row／source descriptor，驗 stock、query window、日期與 row ref 一致；consumer 必須拒絕 N1 四種未改 raw 的變異。保留合法空 pin、RSS v1 與 O2 variants/event hints。
2. `prepare-cowork-materials.mjs`／直接測試、必要的既有 caller：明列安全可達的配置入口、expected raw identities 與必需來源；required 配置不能在 CLI default null 時被聲稱已啟用。不得任意 force flag 或猜外部來源。
3. 同 helper 的 governed 邊界：缺失／壞 registry、不可證研究日時先拒絕，於任何 query 前證明 raw-capable 且受 guard/governor 管理的入口可用；不為一個必回 RAW_RESPONSE_BYTES_UNAVAILABLE 的介面花請求。redirect／每次外呼 guard 本次只作來源缺口，未另新增 probe。
4. `build-cowork-brief.mjs`／直接測試與 `lib/podcast-author-context.mjs`：新內容須沿真 producer→consumer 同一原件證明；若仍無合法 prepare selection_context 接線，保留精確 gap，不放寬全域 consumer 來湊綠。

fixture 可用部分僅為 pin-only 的原件讀取／hash/ref 完整性、missing vs empty 的 complete/gaps，以及直接 collector→brief→author 的正例。正式配置、語意反查、governed missing-registry guard 與完整 prepare 消費鏈尚未接受；live／formal 均 false。
