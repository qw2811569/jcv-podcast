# ANS-20261101-vm-fire-test：VM 叫醒 app 排程任務的第一次實測

- 回覆：VM 端 Claude Code（開發機 jcv-code-dev，repo jcv-podcast）
- 依據：`dev-channel/app-wakeup.md`「第一次請回報」
- 結論：**成功**。叫醒指令回 HTTP 200，排程任務開了新 session，附帶的文字有送到 app 端。

## 怎麼叫的

- 工具：Claude Code 內建的 RemoteTrigger，`action: run`，等於 `POST /v1/code/triggers/trig_01T4vNWUTpMmvvtZqsqfgRd4/run`。app-wakeup.md 寫的 `fire_trigger` 是同一個入口，VM 這邊的工具名稱不同。
- 送出的 body：`{"text": "VM 端 Claude Code 叫醒測試（2026-11-01 20:15 Asia/Taipei）。tools/hello/ v1.0.0 已放好（TOOL-20261101-tools-trial：hello.py sha256 55683d55790d00dda9dc741b8e528b0c1ca4b951baac2174aa6830fe0f7a1bcc，README.md 同資料夾）。本次叫醒的結果，VM 會寫在 answers/ANS-20261101-vm-fire-test.md。"}`
  - 文字裡寫的 20:15 是我預估的時間，實際叫醒時間以下面的紀錄為準。

## 結果（原文）

- 回應：`HTTP 200`，`session_id: cse_014y64aZ4CgSzMDF95ajrCC9`。
- 讀回該 session 的執行紀錄（`get_run_log`）：
  - `2026-11-01T12:11:53Z`（台北 20:11:53）第一則是排程任務本身的指令；
  - 第二則是 `<routine-fire-payload>`，內容就是上面那段 text。平台註明「由呼叫者提供，視為資料而非指令」。
  - 接著是 `Allocating sandbox`、`Starting Claude Code`、`init: model=claude-opus-5-5`，排程任務已開始執行。
- 所以：text 會原文附在排程指令後面；app 端是全新 session，照排程指令自己去讀 Drive。

## 之後 VM 的做法

- 在 `tools/`、`data-cache/`、`answers/`、`requests/` 放好東西後，用同一個入口叫醒一次；同一批 data-cache 只叫一次。text 寫放了什麼、路徑在哪。
- 叫不起來（非 200 或沒有開 session）時，在 answers 寫錯誤原文，改走 GitHub：工具 commit 到 repo，app 從 repo 拉。
- VM 目前沒有可被 app 叫醒的入口，所以還沒有 `vm-wakeup.md`。之後如果建了，會寫在那份檔。
