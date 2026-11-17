# JP-44 上傳路調查與停工原因

現有 drive-feed 上傳入口不能直接用在正式機，所以本票依 brief 的停工條款保留調查結果，尚未修改 #139 上傳程式。本人只需決定下一步走 agent 上傳，或等待可由固定程式使用的檔案轉換入口；目前不需操作正式機。

## 兩條路的差別

RPC 是程式呼叫工具的訊息；agent 是由模型執行一輪任務、再呼叫工具的 Codex 工作。兩條路的工具名稱與 `file_uri` 表面相同，但執行入口不同。

| 對照 | 開發機 drive-feed | #139 逐字稿 |
| --- | --- | --- |
| 入口 | `drive-cycle.py` 的 `main()` 內部 `upload()`／`attempt()` | `TranscriptDrive.put()` |
| 執行方式 | 既有 `launch-codex.sh --local` 啟動 Codex agent，agent 呼叫 `codex_apps` | `readonly-apps-client.py` 啟動 `codex app-server --stdio`，Python 直接呼叫工具 RPC |
| 寫入工具 | `google_drive.upload_file`／`google_drive.update_file` | 相同工具 |
| 呼叫參數 | `file_uri` 是本機絕對路徑；agent 工具流程負責檔案轉換 | Python 只把路徑字串放進 `mcpServer/tool/call` 的 `arguments`，沒有讀取並轉送 bytes 或取得 connector 檔案參照的步驟 |
| 內容如何送出 | 既有 runbook 指出 agent tool handler 會執行 OpenAI file upload rewrite，即讀取本機檔案並轉成 connector 可用的檔案參照；本輪成功原件可證明該入口工作，未檢查 CLI 內部網路封包或重驗轉換實作 | 原始碼可直接確認只送 JSON 路徑字串；不等於已把檔案交給遠端 connector |
| 可重用部分 | manifest 驗證、launcher、上傳 brief、frozen event verifier；上傳動作由 agent 完成 | `NativeDrive` 的 listing／metadata／raw 可以沿用；它本身是唯讀 adapter |
| 執行環境限制 | 主程式先要求 `jcv-code-dev`／`serious-courage-498515-g0`；依賴開發機 P1 launcher 與 identity adapter | 正式逐字稿 worker，現行設定為無模型 Drive 交換 |

來源：[drive-cycle.py](../../podcast/tools/drive-cycle.py)、[上傳 brief](../../deploy/briefs/podcast-drive-feed.md)、[TranscriptDrive](../../podcast/tools/lib/transcript-drive-adapter.py)、[Apps client](../../podcast/tools/lib/drive-session/readonly-apps-client.py)、[既有 transport 調查](../runbooks/dev-channel-vm-wakeup.md)。`lib/drive-session/` 的 `card-materials.mjs` 負責準備本機原件；`formal-reader.py`、`readonly-apps-client.py` 與 `bridge-exec.mjs` 是讀取／傳回正式原料的工具，沒有另一個可直接 import 的固定程式 uploader。11/13 的 `uploader-local.py` 是該輪 agent 產生的收據／本地核對輔助程式，實際 mutation 仍在原生 `mcp_tool_call` 中。

## 本輪核對的實證

開工 HEAD／base 都是 `5867e8c7bfda8cdf7405630ab5cc1be7bfb08c84`。physical cwd 是本票工作樹，host 是開發機。共用頁 revision 139／state SHA 與 brief 相符；本輪 `shared-context.py check` 因沙箱無法建立鎖檔 exit 3，沿用 brief 中 Assistant 的 PASS 收據，沒有宣稱親跑 PASS。

`codebase-memory` 的 tools 獨立索引生成於 2026-10-30、root 是其他 release 工作樹；coverage 對本票三個具名來源回 `freshness: missing`，因此本輪以目前工作樹原始碼核對，不以舊圖索引證明呼叫關係。

1. 本輪唯讀核對 11/13 `fri-1/model-1/upload-receipt.json`、`launcher.log` 與其 `drive-events.json`。事件檔 SHA 是 `71025ed9600a16e8f15eb1c7134326e4e9ca3557ddec582399d6727cee2ff42c`，與收據一致。70 筆檔案核回列的預期 SHA 與 readback SHA 全相同，另有 10 筆目錄。420 個 frozen 事件中的 74 次 mutation，逐筆與原生 agent log 的工具名、參數及成功結果相同：61 次 upload、4 次 update、9 次 create folder。這是本輪重核舊原件，沒有重新連 Drive；70 筆檔案不等於 70 次新增上傳。
2. JP-42 `11-drive-write-probe.json` 只保留一次 `google_drive.upload_file` 嘗試、`file_uri` 片段與 error SHA，沒有完整 provider 錯誤。`12-drive-probe-readonly-reconcile.json` 記固定資料夾仍為六個既有檔，測試檔未找到。這兩件是提供的正式收據，本輪只讀回，沒有再連正式機。
3. repo 已有 11/11 的另一份原生負件，明列同類直接 RPC 錯誤 `INVALID_ARGUMENT: file_uri [type]: Expected type ['object'], got str`，並將缺項記為 model-free local-file conversion。[原件](vm-wakeup-20261111/native-result.json) 保存當時結果。
4. 本輪以假的 metadata 回覆 `jcv-dev` 呼叫真 `require_development_host()`，得到 `DEVELOPMENT_HOST_REQUIRED`。這證明既有 feed 主程式會拒絕正式機，不是本輪連正式機測出的錯誤。
5. 本輪以假的 transport 呼叫真 `TranscriptDrive.put()`，確認只發一次 direct RPC、不重試；當 `structuredContent.error` 與 `content[].text` 同時存在時，只留下前者，`error_code` 與額外診斷被丟掉。完整錯誤保存也仍待修。

## 根因判斷與信心界線

**已實證**：drive-feed 成功走 agent 工具流程；#139 直接送 RPC；目前 feed 主程式只允許開發機；11/11 同類直接 RPC 留有型別錯誤；#139 的錯誤擷取會遺漏同份 envelope 的其他欄位。

**有來源支持的推論**：JP-42 很可能也缺少 agent 的本機檔案轉換步驟，所以路徑字串未被改成 connector 預期的物件。因 JP-42 完整錯誤已遺失，不能斷言它一定就是 11/11 的同一錯誤，也不能只說「遠端讀不到本機路徑」就當作正式確診。

**尚未證明**：正式機能否經既有 launcher 使用 agent 上傳。現有 feed 主程式一定拒絕正式 host，但這不等於 Codex agent 上傳技術在正式機永遠不可用；本輪沒有查正式機 launcher、認證或模型能力。現有文件未提供已驗可用的無模型 file-reference RPC，本輪亦未證明所有 API 方案都不可行。

## 為什麼停下與可行選項

brief 明定「若查下來發現 drive-feed 那條路在正式機也一定用不了（例如需要只有開發機有的東西），停下，寫清楚原因和可行選項，不要硬改」。目前能直接呼叫的 feed 主程式確實受上述 host guard 限制，且上傳是 agent 工作，沒有可直接換入 `TranscriptDrive` 的 Python 傳 bytes 函式。

因此沒有移除 host guard、複製開發機依賴、改用新的 Drive REST client，或把 agent 成功當作無模型程式已可用。這份停工結論限於**無法直接重用現有入口**，不宣稱正式機上的 agent 路線必然失敗。

- **沿既有 agent 路線續作**：重用現有 launcher 與 agent 工具處理器，把逐字稿寫入限制為指定資料夾、同 ID 更新、單次 mutation、獨立 raw 核回，補完整去秘密錯誤收據。需明確納入模型用量、正式機 launcher 接線與套件依賴；不得直接呼叫會準備其他 feed 原料的整個 `drive-cycle.main()`。本輪未實作或啟動模型。
- **保留無模型路線**：先取得受支援且實測可用的「本機 bytes → connector 檔案參照」入口，再讓 #139 沿原 `NativeDrive` 讀回。這是缺少的實際依賴，不能再靠 `file_uri` schema 的文字放行；本輪沒有另寫轉換或認證實作。

目前只有本調查文件進 commit；產品程式、runtime manifest、deploy package、unit、state、鎖、Drive、Notion、`podcast/data`、`podcast/ep*` 與 registry 均未修改。未完成上傳替換、修正版正反例測試、CI、review 或 Ready；不以報告提交代稱 JP-44 修復完成。

## 本輪離線檢查

檢查程式與逐來源 bytes／SHA 留在本票 `.tmp/jp44/check-upload-evidence.py`、`.tmp/jp44/evidence.json`，不進 commit。命令使用 `TMPDIR=/var/tmp/jp44`，不在 `/tmp` 建檔，也未建立或變動開發 runtime。

```text
TMPDIR=/var/tmp/jp44 PYTHONDONTWRITEBYTECODE=1 python3 .tmp/jp44/check-upload-evidence.py
exit 0
feed_native_mutations_match_frozen_receipt: PASS
drive_cycle_rejects_formal_host_before_uploader: PASS
transcript_direct_rpc_repro_and_partial_error_loss: REPRODUCED
production_commands=0, live_drive_calls=0, model_launches=0
```

這些是調查核對與現況重現，沒有「修前失敗、修後通過」的修復正例。後續實作必須另補 fake transport 的 create→同 ID update→raw bytes 比對，以及錯誤不重試、不改檔名、完整去秘密 envelope 留存的反例。

## 重新部署驗證清單

即使後續離線修復通過，JP-42 操作卡第 5 項仍須以**新的上傳程式**重新執行，不能沿用本報告、11/13 開發機成功或舊 schema 放行。

- 由另案授權的部署 owner 核正式 host、程式提交／每檔 SHA、實際依賴、認證入口與設定；不把 Git HEAD 當現裝版本，不搬憑證。
- 保留 JP-42 原失敗與未知結果，唯讀重新核固定逐字稿資料夾及原測試檔名稱，確認沒有未知的同名新增；不重設舊 mutation 額度。
- 以新程式在固定逐字稿資料夾 create 一個無秘密測試檔，保存寫入前 intent、真工具參數、完整去秘密結果與回傳 ID。任何錯誤／timeout 就停，不重送、不換檔名。
- 以回傳 ID 讀 metadata，核名稱／parent／MIME，再下載 raw 比較原 bytes／SHA；不能只靠同名或成功字樣。
- 換第二份已釘 bytes，update **同一 ID**，再 metadata／raw 讀回，核 ID 不變且新 bytes／SHA 相同；保留測試檔與原 ID，不改分享。
- 只有 create、同 ID update、raw 核回全通過，才可接續原操作卡的安裝／timer gates；之後的自然日逐字稿、Notion、本人採用仍各自驗收。

## 尚未證明

- #139 的修正版上傳、完整錯誤收據及所要求的正反例測試。
- 正式機真寫入、同 ID 更新與 raw bytes 核回。
- 正式機 agent／launcher 依賴與模型使用可行性。
- 新版部署、排程、自然日逐字稿、Notion、通知或本人採用。
- 最終 head 的 hosted CI；目前沒有修正版最終 head，不啟動 CI。
