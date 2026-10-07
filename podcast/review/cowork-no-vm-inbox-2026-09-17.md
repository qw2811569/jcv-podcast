# 免 Cowork VM 收件接線（2026-09-17 Thu）

狀態：2026-09-17 本人改裁定週五由本機 Claude Code 主筆，本方案停止，未啟用。未完成的 inbox consumer 已從正式 tick 移除；不得以本報告指示 Cowork 交正式稿或宣稱自然排程成功。先前正負例保留作工程紀錄。

## 原因與責任

舊流程把 guard、writing prepare、Python 回看及 checker 交給 Cowork 執行，因此它的 `device_bash` 不可用會阻斷寫稿。這是專案執行分工問題；stage／commit 能讀寫，不等於 Cowork 的本機 shell 已恢復。

新線沿用本機 `podcast-card-trigger.sh` → `run-podcast-production-tick.mjs`，不新增排程。Cowork 只讀已驗原料、研究與寫稿、提交單一版本包；Code 收件驗證並採用，之後互審、Notion、圖卡維持各自結果。既有 producer 負責產料及建號，不由 Cowork 接管。

## 能力證據

- Cowork 本人轉交的收據：單檔 v1／v2 寫入與讀回、舊 mtime 提交被拒。這是 Cowork 實測，不是 Code 重演。
- Code 在 Mac 獨立讀回 v2：16 bytes，SHA `b1c25da889dfa5c6e1334dbfa6769ad5e40df16720de8aab5255e4151325c617`；完整紀錄見 `capability-probe-2026-09-16/code-readback.json`。
- 不能由此宣稱多檔原子性、傳輸中完全不會出現半檔、或下次排程已有權限。收件驗證和採用交易保護是另外一層。

## Claude 與 Codex 設計互審

實際 Claude CLI（非 GPT 冒名）讀過既有程式後提出共用 staged 內容驗證、不可變版本包與 journal。Codex 反證：圖卡沒有 writer guard，光有鎖不足以保護讀取；同 token 也不能證明舊程序已停止。Claude 已明確接受兩項，改為 durable transaction marker，v1 不自動搶占／恢复死鎖。原文保留 workspace `.tmp/cowork-no-vm-20260917/design-review.md`、`design-agreement.md`。

採用未完成時，獨立 handoff inspector、圖卡與 tick 都阻擋；正常失敗只在所有目標能精確回復舊 bytes 時撤掉 marker。程序中斷或人工改檔衝突則留現場交 Code，不按 mtime 或年齡搶鎖。

## 已實跑的階段證據

1. 修改前 `npm run test:podcast-runtime`：tests 303 / pass 303 / fail 0，exit 0。這是基準，不涵蓋新線。
2. 新增兩個 marker 負例先跑：tests 2 / pass 0 / fail 2，exit 1。原版 inspector 回 INPUT_BLOCKED、圖卡仍呼叫 checker。
3. 加保護後原命令：tests 2 / pass 2 / fail 0，exit 0。
4. `node --test podcast/tools/run-cowork-handoff.test.mjs podcast/tools/run-podcast-card-job.test.mjs podcast/tools/run-podcast-delivery-job.test.mjs`：tests 83 / pass 83 / fail 0，exit 0。
5. production tick 新增收件順序／錯誤／製卡途中到件負例：修前 tests 6 / pass 3 / fail 3，exit 1；待整合新版收件後再驗。

## 不變更範圍

未修改原生排程、plist、registry、凍結 raw／witness、持倉、已錄作品、Notion。修復前已讀回：

| 檔案 | SHA-256 |
|---|---|
| episode-registry.json | b26a884de227b17daab34c49d90543638f797acf90f726195f1b2f443caa4586 |
| ep55/cowork/staged/broadcast-script.md | 13ef742398413928bb2b70f6f22074ddafe44fbd8b1174abd7dcc657fffbfe22 |
| ep55/cowork/staged/title-and-description.md | 7405e3b8d828a42b5f3066be07e73f4776e761f24274206b1d0a48aebbea5a82 |
| ep55/cowork/recording-completed.json | 0ab28156a0ff0912a8cbafc4af566e3682129ee62a73160446d7838976f7f842 |

`ensure-production-episode.mjs --check --today 2026-09-18` 的真唯讀結果為 WOULD_INITIALIZE ep56、previous_episode ep55、保留 previous_status in_production。未提前建立 EP56。週五事件的 previous published Friday 由 brief/checker 決定，不把這份建號結果的 previous_published_episode 當成週五事件來源。
