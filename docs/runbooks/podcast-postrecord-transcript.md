# 正式端錄後逐字稿

本票是工程候選。原未完成來源：`.tmp/ep69-cards-completion-20261104/transcript-production-independence-status.md`（2026-11-04 21:05 台北查核）。EP67／68 的人工補交仍保留；沒有把開發機 ASR 算成正式獨立性。本工具未正式部署、未安裝模型或 units，也沒有啟動 Claude。

`run-postrecord-transcript.py` 接既有 Firstory RSS 證明、正式主機本機 ASR、`build-transcript.mjs` 與閱讀投影。`build-transcript --root <隔離 podcast 目錄>` 只把產物寫入任務目錄；修正表仍讀原工具旁的版本。原集正文、authority、錄音／發布狀態及 Notion 都不由這個 worker 改寫。這一版只處理已上架 RSS 音檔，標為「正式上架音檔，非錄音母帶」，不宣稱含發布前母帶入口、人工聽校或已定案短影音。

依 2026-11-01 裁示，Notion 節目頁仍由 Claude app 單一寫入。本工具產出 exact page／title prefix／閱讀版 SHA／來源音檔 SHA 與 `app-handoff.json`；狀態停在 `WAITING_APP_NOTION`。app 必須沿原工具或自身 connector 更新原頁，保留既有三稿與本人編輯。沒有自動啟動 app／模型、沒有恢復 VM 的舊 writer，也沒有新建 Notion 頁。

## 正式設定與啟動條件

正式 `.podcast-local.json` 保留 `mode: production-vm`、原 `writerHost`、`recordingNotionWriter: claude-app`，由部署 owner 在原保護下加入 `postrecord`：

```json
{
  "enabled": true,
  "python": "/absolute/local/asr-venv/bin/python",
  "node": "/absolute/local/node",
  "model": "/absolute/local/model-snapshot",
  "model_files": {
    "config.json": "<exact SHA256>",
    "model.bin": "<exact SHA256>",
    "tokenizer.json": "<exact SHA256>"
  },
  "notion_config": "/absolute/host-local/notion-config.toml",
  "max_audio_bytes": 268435456,
  "episodes": {
    "ep69": {"page_id": "<原頁 UUID>", "title_prefix": "EP.69｜"}
  }
}
```

這是欄位範本，不能直接執行。路徑、模型檔全集與 SHA 必須由正式端讀回，不能搬開發端 credentials 或假設 system Python 有 ASR。ASR 子程序固定 `HF_HUB_OFFLINE=1`、`TRANSFORMERS_OFFLINE=1`，使用本機絕對 snapshot；不以模型名稱連網下載、不安裝套件。venv 依既有 `requirements-transcription.lock` 另驗；正式主機不能拿來做開發／安裝試驗。上線前模型與依賴的供應方式由部署 owner 沿原環境政策處理。

原 runtime manifest／config 的環境 pin 均必填。worker 先驗正式模式、writer host、app writer、config SHA、完整 manifest 的全部來源 bytes，及 `REQUIRED_SOURCES` 全數已入 manifest，再驗本機模型 SHA。新增 runner／prompt 等未被 manifest 收錄時會拒絕；候選本身不能以傳旗標跳過。整合時把 `intake.json` 的 pin delta 及完整 import closure 納入當版 manifest，更新 host-local config 與 unit pin，重新完成同版 CI／必要審查。這些保護檔不在普通工單 write scope，本票不直接改它們。

來源、音檔與模型一律以 1 MiB 區塊計算 SHA256，不整檔載入記憶體。執行鏈 pins 包含 `render-shorts.mjs` 與 `voice-lexicon-candidates.py`。既有 Node 詞庫 consumer 的 `python3` 由 runner 建立私有、暫存 PATH shim，直接 `exec` 設定中的 `postrecord.python` 原路徑，保留 venv 身分；不修改共用 consumer。子程序設 `PYTHONDONTWRITEBYTECODE=1`。

正式音檔 URL 與每次 redirect 都只接受 HTTPS，拒絕 URL 帳密。loopback HTTP 只供 Python 測試 API 的明確旗標，且需替代 ASR；CLI、RSS 或設定檔均無開啟入口，測試旗標也不允許非 loopback HTTP。測試未下載真實音檔。

## 執行與同版恢復

```bash
python3 podcast/tools/run-postrecord-transcript.py --episode ep69
python3 podcast/tools/run-postrecord-transcript.py --tick
```

`--tick` 是一次性、有界掃描：僅取已配置且有 exact RSS 證明的集數，每次最多施工一集；local 完成待 app、已驗 Notion及耗盡的票不占後續集數。沒有常駐模型。音檔串流上限可調但不能超過 512 MiB。RSS 原件、集號／guid／pubDate／enclosure hash、下載音檔與各成功 stage SHA 都留在：

`podcast/data/postrecord-jobs/<ep>/<generation>/`

同集以 native `flock` 排他，lock inode 不刪；ASR／Node 子程序繼承 lock fd，controller 消失時不能重複施工。`state.json` 在 stage 開始及結束 fsync；每 stage 最多三次，失敗留 `download-N`／`asr-N`／`build-N`，成功的階段不重跑。耗盡是 `BLOCKED`。來源／設定改變就 `SOURCE_CHANGED`，不另開 generation 歸零，也不覆蓋原產物；須由 owner 釐清變更後另沿原工單處理。

若取得鎖後發現前次 stage 仍為 `running`，回 `INTERRUPTED`。確認沒有仍在執行的原子程序、讀過保留的 attempt／log 後，沿同票及累計次數明確續接：

```bash
python3 podcast/tools/run-postrecord-transcript.py --episode ep69 --resume-interrupted
```

續跑建立下一個 attempt 目錄，保留未知／部分產物。已成功階段若 bytes 被本人修改，回 `OUTPUT_CHANGED`，不覆寫。原集 corrections／speakers 等也綁 SHA，ASR 前後再次檢查；本人中途新增編輯會停下，不拿舊來源建稿。不同來源音檔的手動 gap recovery 不會被靜默套用：既有 build 的 source-SRT／audio binding 不符就拒絕，須重審該校正。

## app 交件與唯讀驗收

app 讀正式任務的 `app-handoff.json`，核原頁 UUID、exact EP 標題前綴及閱讀版 SHA。若用既有 `sync-transcript-to-notion.mjs` 追加，先跑 handoff 的 `verify_argv` 建立前綴快照，核 `notion-append-only-check-summary.json`，再由 app 沿原同步程序的 `--apply --expect-prefix-snapshot-sha256 <exact SHA>` 執行。不同逐字稿／未知頁尾／前綴漂移仍拒絕；禁止加 `--accept-live-drift` 或改為覆蓋。本人已編輯的逐字稿不得由本工具強換成機器稿。

app 已交件後，由同一正式端執行：

```bash
python3 podcast/tools/run-postrecord-transcript.py --episode ep69 --verify-notion
```

這只跑既有同步工具的 `--append-only` check，沒有 `--apply`。每次建立全新 `notion-verify-<UUID>` 目錄，舊 summary 不能滿足新查核；app 已建立的前綴快照仍以固定路徑供原 consumer 核對。該 consumer 會抓完整頁與子區塊，核原頁標題、固定前綴、全部正文 bytes／block type/order。只有當次 `live_state=synced`、page UUID／canonical SHA 都相符才記 `NOTION_READBACK_VERIFIED` 與查核時間；缺 transcript 仍為待 app。機器本機建稿成功、handoff 存在或外部聲稱已寫入均不代證。這個回執只代表該次查核，後續本人編輯須重新讀回。

## 整合、正式驗收與回退

工程來源先送 draft PR，必要 Claude 複審仍 `pending_review`，依 availability 不自行喚醒。之後由原部署 owner 在同 head 完成 source pins／import closure、完整 required CI、既有正式保護與授權，才整合 host-local config 及新的獨立 unit。不能借先前兩檔 source-pin 緊急授權擴大部署，也不改原七 lane 的 writer 行為。

2026-11-05 修訂：PR #109 的 closure 紅燈源於受保護 manifest 尚未更新 builder pin，屬預期待整合項。精確 patch 存於 `.tmp/postrecord-revision-20261105/runtime-manifest.patch`，並附 PR body；包含重算 builder pin、runner 與 prompt 新增 pins。`intake.json` 記錄候選 manifest SHA。僅在測試讀取覆層驗證套用結果，不修改 repo 的 `deploy/`；closure PASS 不能代正式整合、CI 或 Claude 複審。

候選 unit 的具體接線：`jcv-podcast-postrecord.service`，`Type=oneshot`，原正式使用者及工作目錄，`ExecStart=/usr/bin/python3 /home/chenkuichen/app/jcv-podcast/podcast/tools/run-postrecord-transcript.py --tick`，讀該版原 runtime pin EnvironmentFile，`TimeoutStartSec=7500`、`KillMode=control-group`。候選 timer 每十分鐘一次、`Persistent=false`、不補跑停機時所有事件。這是待審接線資料，不是已安裝或已啟用 units；不在開發機安裝測試以冒充正式。

正式完成須以一集真正音檔留下同版收據：正式 host 自行下載、載入當地模型並 ASR、建閱讀投影、app 更新原頁、正式唯讀全文核對；執行不得向開發機索取 SRT、等待開發 AI 或人工搬檔。還須一次失敗／續跑證明，並核原稿／本人編輯保留。必要 app 入口未接或 Claude 仍暫停時，維持未完成，列出缺件，不把本機 HTTP fixture 與替代 ASR 算成正式到端。

失敗回退只停／disable 新 unit、把本次 host-local config 與 pin 恢復到已備份同版；保留 `data/postrecord-jobs` 全部原件。不刪 lock／重設 retry，不回退已錄／已發布狀態，不動本人 Notion 編輯。

本機測試：新 Python suite 實跑 loopback 音檔下載與真 build／閱讀投影，昂貴 ASR 以固定 SRT 邊界替代；Notion 邊界測試只驗回執判定，真同步 consumer 沿原 suite 驗。native child 測試實跑 Python `execv` 接續，關閉 controller fd 後仍拒絕第二個 flock，child 結束後才可取得鎖；不由此宣稱所有孫程序或正式 ASR 已驗。這些都不代正式模型與真 Notion 收據。
