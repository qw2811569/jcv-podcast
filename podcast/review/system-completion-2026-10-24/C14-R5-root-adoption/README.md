# C14 R5 root 採用準備完成（尚未 apply）

完整十二個 source paths 的受審 diff 已備妥；root 現行 e498 的十二 preimages 與 accepted base f709 逐 byte 相同。candidate disk、seal 5a1407 的 Git blobs 與十二項 source pins 全吻合。原 Pi 已 ACCEPT_NARROW，本準備工作沒有採碼、commit、push 或派 CI。

- `accepted-source-only.diff`：原樣 41,886 B，SHA256 `f91bb2ac0adf60a0fc35f9482775f46bfbe5b86c77d046b22ac527df15a33869`。`git apply --check` exit 0；只有受審十二 paths。
- 原 191 件小原件共 1,931,908 B，已照原 relative path 複製到本 root 的 `C14-CI/session-alignment-r5/`；另附原 `evidence-manifest.json`，不計入191。來源及目的逐 pin exact，未覆寫不同 bytes，未搬大歷史 assets。
- Pi manifest 的 **857 個 readReceipts entries** 與 **8 個 reviewerOutputs entries** 分別全核 exact；兩數有重複檔，不稱865個unique files，也未將它們全量複製。清單見 `review-manifest-verification.json`。
- Root 落盤 `C14-R5-pi-source-review/native-pi-envelope.json` 真原件：1,390 B，SHA256 `b5b8bc0374d8b7a7581b9589b0f2d7e3134d400137e3b4d0ed5d3a151ccccbb1`；`isError:false`、原 thread `f689ba75-f693-47c3-b2ff-f1aa9e46657c`、`ACCEPT_NARROW` 已核。Root 在 03:25–03:26 UTC 觀察 wait543 正常 completed；provider 沒給 native final timestamp，未推造。`native-envelope-verification.json` 更新了早期 `verification.json` 的 pending 狀態，舊狀態保留。

`adopt-exact-cloud-delta.py` 已作 AST 語法檢查，**沒有執行過此 apply 腳本，連預設 verify mode 也未執行**。它預設只驗證；root 要採用時才加明確參數：

```sh
python3 podcast/review/system-completion-2026-10-24/C14-R5-root-adoption/adopt-exact-cloud-delta.py --apply-reviewed-source
```

腳本固定 root HEAD e498，要求 index 無 staged delta、十二 preimages／candidate seal／原受審 diff／原191件／Pi review files與native envelope 全 exact。套用前先 exclusive 建立 `apply-attempt.json`，防重用；採後驗十二 postimages、C04九source、17 protected 的正確預期狀態及所有 Git refs 在執行前後不變，再落 `root-decision.json`。沒有 staging／commit／push／CI／其他工作樹操作。17 protected 中6項屬於本次已接受十二檔，這6項從指定base轉到指定candidate；其餘11項逐 byte 不變，並非聲稱17項都不得改。

若 root HEAD 或任一 preimage 漂移，腳本會停止，不能調低 pin 或覆蓋他人。本封包不授權 checkout/reset 整棵 candidate，也不授權只取本輪六檔。若採碼中途停止，保留 attempt 與現場，不自動 rollback。必要回退僅在十二項仍 exact candidate 時對本 patch 執行 `git apply --reverse --check`，並由 root 檢查後執行 reverse；若已有後續修改，先人工協調該 path，不能 reset f709/e498。

原 R4 REJECT、Node22 17pass/13fail、完整 Friday 806/805/1、舊 H 紅與原 controller 30/30、integrated6/6 分層保留，不改簽、不相加成 unique native coverage。recording 分支只核 source，沒有另造實際 recording case。同版最終 CI／native／staging／formal／full C14 仍未通過；此封包只備妥 source-only 窄採用。

容量清理由 root 處理，本輪未刪任何檔案或移除工作樹。`refs-before.txt` 為準備時全 refs 快照；套用腳本另在執行時 fresh 比對全 refs 前後，包含 main 與歷史 H/E，不執行任何 ref mutation。
