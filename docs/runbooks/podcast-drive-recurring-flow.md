# 週三／週五 Drive 放料候選

本版是開發機 source 與離線測試；尚未安裝或啟用正式 timer，也未在自然 slot 實測 Drive。正式 writer 只讀，不由此流程修改。`drive-cycle.py` 以 Asia/Taipei 週三 15:35、週五 15:35／18:40 的 slot 為入口，同日持久 state 與 lock 保證只啟動一次；漏到隔日不補昨日。它執行 `wait-drive-session.py --episode auto`，第一份正式 registry snapshot 決定 exact 集數，後續重新讀到不同集就停止。週三沿原規則等到 16:30，必須有 bound research input；缺 brief 停止。週五首批核心齊備即交，否則等到 16:00 交現有原件並具名列 partial 缺件；無原件停止。讀取中來源變動只依 closed exact witness 在期限內重讀。

18:40 首批 DONE 且驗證收據後才作 feed 2 補料。首批缺檔或 STOPPED 於 prepare／method_preflight 且沒有 upload evidence，使用第二時段獨立 key／run 交完整 feed 1（`fallback_first`），保留首批負件；窗口至 19:35。UPLOAD_INTENT_UNKNOWN、upload 階段、舊版不明 state 或身份／收據異常都停止，僅允許既有 readback recovery，不盲重送。週五 STOPPED 具名寫入 P1 協調檔，經既有 `sendOpsAlert` 使用開發機已啟用通知；通知失敗／無通道分帳記錄，不改寫放料結果。

固定依賴在 tracked repo：`podcast/tools/lib/drive-session/bridge-exec.mjs` 是從 2026-10-30(Fri) a5 恢復的 `deadf1ff0c3f0d53ea7a1476a287793dfd3e8db6b83f50442c3fe843439a6c8e` 原 bytes；model brief 在 `deploy/briefs/podcast-drive-feed.md`。Bridge operator 仍使用開發機既有 P1 workspace 設定與 `ws` 依賴，運行前由 release owner 核路徑、CLI、權限、正式 metadata 與 pin。此版不讀取或搬運 credential。

`prepare-drive-session.mjs` 允許源 brief 釘住播出日前的 `data_as_of`，不把盤前研究冒作當日收盤。正式 reader 只取 `transcript-authority.json` 選定的前兩集實錄，綁 pointer／selection／原稿 SHA 和審閱狀態；缺指標就列缺件，不用舊 draft。START-HERE 指向 `market-narrative` folder ID；uploader 必讀當週最新週評並把原檔名及一句主命題補進 generated note，或明列 gap。18:10 後官方補數由 Claude app 負責，源 packet 不用未驗行情改寫。

Codex 經既有 `launch-codex.sh` 與結構化事件輸出依序用 `gpt-6.1-sol`、`gpt-6-sol`、`gpt-5.6-sol`。只有 `turn.failed` 顯示 at capacity，且在任何 item 開始前、無 last message／外部收據，才可改下一模型；其他結果一律停止。上傳前 state 寫 `UPLOAD_INTENT_UNKNOWN`，重啟後不盲重送。DONE 必有逐檔 Drive raw SHA readback、方法檔 readback、唯一 packet 最後更新收據；本地校驗通過只證 receipt 形狀，V3-06 仍須 native Drive readback。

建議的受控執行命令（僅候選；本票未執行）：

```bash
PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/drive-cycle.py \
  --state-root /home/chenkuichen/app/jcv-podcast/.tmp/drive-cycle/state \
  --run-root /home/chenkuichen/app/jcv-podcast/.tmp/drive-cycle/runs
```

正式 timer、同版 manifest pin、完整 CI 與週三／週五自然觸發由 release owner 在授權窗口處理；source 測試或此命令範例不代正式驗收。原 EP68 at capacity／BRIDGE_OPERATOR_MISSING／零研究 STOPPED 收據保留在 `.tmp/drive-session/ep68/`，不重送原 packet。

同日缺 research brief 的 prepare STOP 補齊後，只能走[受控續跑入口](podcast-drive-prepare-resume.md)；一般 tick 不自動恢復。必須釘原 intent／錯誤、同日正式快照、原 checker 與 source 剩餘額度；未知結果仍走原 readback，不新增重試權限。
