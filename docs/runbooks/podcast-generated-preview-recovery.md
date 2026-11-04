# 正常預覽更新造成 source pin 拒絕：EP69 恢復包

本票恢復包位於 `podcast/review/production-data-recovery-2026-11-04/`。這是待審補丁；尚未修改正式來源、設定、pin、排程或內容。

正式基線為 `5ab3e9ff9f8543238bd1729df225ffcca2f6fb37`。2026-11-04 16:21（台北）native 重讀仍為 464 檔，唯一漂移是 `podcast/每週對帳單.html`。正常 `runWeeklyScorecard` 成功與失敗路徑均會更新此預覽頁。來源安裝不應覆寫它；固定 source manifest 也不應 pin 它。

## 精確修復與驗證

`source-manifest.patch` 只有兩個差異：在既有 `deploy/runtime-external-inputs.json` 的 producer-owned 路徑清單加入預覽頁，並從 `deploy/vm-runtime-manifest.json` 刪除該頁的一筆 pin。其餘 463 筆來源 pin 完全保留；不改 producer、兩個 consumer、主機設定、對帳日期或頁面 bytes。policy 本身不在來源 manifest 中。

原 manifest SHA256：`964294ae77a119ecfa307a7cc2a203ab61368f8df5b00dab3b4aef896205a372`。

候選 manifest SHA256：`a12b4285e73795059f69e3236102d9b2d93ad04ad778555edafe181e52f87ca1`。

補丁 SHA256：`edcfbbeaf61a6de9ff0c611cccfdf39143df40fe1ff010ec8dd9d1ac2214b0ad`。

在本恢復包所在 checkout 執行：

```bash
python3 podcast/review/production-data-recovery-2026-11-04/verify-recovery.py
```

測試先以原 464 檔 manifest 重現正常 producer 更新後兩個來源 consumer 拒絕，再在另一份暫樹套用補丁，驗證：

- 真正的 `runWeeklyScorecard` 會更新預覽頁，Node `verifyRuntime` 與 Python `verify_release` 隨後均通過。
- 程式漂移、設定漂移、過期 manifest pin 仍被兩者拒絕；Python 正式 host 身分不符仍拒絕。
- 預覽頁尚不存在也不影響程式來源驗證。
- 靜態閉包及 463 檔 manifest-only 安裝通過，七條 lane 均 `VERIFIED_ONLY`，author／delivery 仍 `SKIPPED`。

市場、圖片與 metadata 為明示的隔離 fixture；producer 及兩個 verifier 使用未修改的正式基線程式。這不證明真實行情、正式部署或 App 交付。原始 producer 來源哈希全部在測試前重算，只有 fixture 的 contract 路徑為臨時根目錄重新綁定；沒有重新計算任何程式 pin 來容忍漂移。前兩次測試的 fixture 設定負件保留於 `verification-attempts.json`。

## 正式操作門與回退

工單工具將 `deploy/` 列為 `protected_write_scope`；必要 Claude 複審目前暫停至 11/5、`autoResume:false`。因此本票僅交付補丁、測試及操作需求，不繞保護套用。必要審查或本人具體緊急裁示未完成，維持 `pending_review`。

取得同版本審查與本次範圍的正式操作授權後，原 production Bridge operator 應以新的恢復收據續作，不能重用 Codex-76 的一次部署額度：

1. 重讀 native identity（`jcv-dev`、instance `6713727124463636319`、project `jcv-dev-joyce-20260605`）、共用頁及 `check`；核對上述基線 manifest、policy 及其餘 463 筆來源 pin。任何新增程式漂移立即停下。保留現有動態 HTML，不用舊頁面蓋回。
2. 核對實際 pin consumers、所有相關單元 bytes、既有 timer 狀態和持鎖程序。沿既有 operator 的 drain／backup／CAS／restore 方法：只暫停相關 timers 並等現有程序自然完成，不殺 writer、不刪鎖。先保存兩份 deploy JSON、兩處 pin consumers、release metadata 與單元狀態；逐檔 hash、mode、owner 及可執行回退必須先驗好。
3. 只安裝補丁後兩份 deploy JSON，兩處有效 consumer 的 `PODCAST_VM_MANIFEST_SHA256` 改為候選值；`PODCAST_VM_CONFIG_SHA256` 不變。兩處原入口為 `~/.config/jcv-podcast/drive-receive-pins.env` 及 `~/.config/systemd/user/jcv-podcast@.service.d/runtime-pin.conf`，操作前仍 native 重查。保留原 release provenance，另記本次補丁與收據，不偽稱 5ab3e9ff 的原 manifest 未改。
4. 實跑 Python receiver `--verify-only` 及七條 Node lane `--mode production-vm --verify-only`。驗全部 source pin、manifest pin 與 config pin；source diff 僅上述兩檔，單元 diff 僅必要 manifest pin。恢復原 timers 並核 bytes／日曆不變。任一步失敗，從本次備份回退並重新讀回，不能用舊 Codex-76 rollback 回到更早版本。
5. 才沿今天既有 postclose producer 補產研究原料；先讀真實持鎖／執行回單與原排程，不重複啟動仍活著的程序。後續以原生 producer、checker、自然 feed 與實際 Drive／App 回單分別驗收。

## 今天資料的處理界線

週三對帳單的正確窗口是週二至週二；EP69 已有 2026-10-27 至 2026-11-03 的 JSON／CSV／圖卡交付。packet 的 `data_as_of=2026-11-04` 對它產生的 same-period 警告是日期口徑差異，不是補造 11/4 對帳單的理由。這些目前列在 `other_gaps`，唯一 `core_gaps` 是缺 producer research brief。

研究 brief 應由原 `run-cowork-handoff.mjs --episode ep69 --phase research --mode prepare` 流程建立；該流程先處理 industry-map freeze、post-close witness、tracking snapshot、industry-map week、material/shared-research，再呼叫 brief builder。industry-map 路徑有 16:45（台北）前的 `IMAP_NOT_YET` 門，不能將過早尚未產 brief 一律判成另一起故障。實際可用性要看當天 producer 回單；不得手寫一份只有幾筆輸入的 brief 來通過 feed。

EP67／68 逐字稿應找真正已發布的音檔／actual transcript，再由既有 `select-prior-transcript.mjs` 綁 exact path／SHA。保留 `unknown`／`asr_draft` 的實際 review_status，不拿已交口播稿或 Notion 稿充當實錄，也不代本人簽 human_reviewed。`predictions.json`、`event-horizon.json` 與完整研究原料仍需各自權威原件；本包不補空 JSON、不搬 synthetic replay。

收件成功、`READY_PARTIAL`、Drive 上傳、App 三稿、本人採用、可錄及發布，各自留證。沒有真正回單就保持未完成。
