# JP-70 路線 B preflight 被擋修正＋重新封包 v5（目標 d561f472）：交付紀錄

11/21 07:00 路線 B（JP-59 封包 v4）在 preflight 被正式機 `podcast/data/card-jobs/ep62/` 舊施工複本裡 8 個「指向資料夾的捷徑」擋下，正式機沒變更。本票修好控制器判讀並重新封包 v5，目標仍 `d561f472`；開發機測試全綠，正式機沒碰。部署要本人點頭、選窗口。封包只在開發機主 checkout 的 `.tmp/`，不進 Git。

## 在哪裡

- 封包：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-jp58-d561f472-v5/`
- 照抄操作卡：同目錄 `RUNBOOK.md`（preflight → backup → quiesce／observe → install → verify → resume，含 scp、回退、11/23 非慣例窗口差異）
- 報告與證據：同目錄 `REPORT.md`、`evidence/`、`receipts/jp70-full-1/`
- 控制器沒有 repo 內正本；正本就是封包 `controller/`，和 v4 的差異全文在 `evidence/controller-v4-to-v5.diff`。

## 根因（一句話）

v4 控制器前置檢查用會「跟著捷徑走」的 `stat` 去讀業務資料清單，捷徑指到資料夾就判成「不是一般檔」擋下；但部署後面記業務資料指紋時本來就只用 `lstat`＋`readlink`、從不讀捷徑後面的東西。11/13 沒被擋是因為那時跑的是 v3（preflight 不看業務資料）；同一批舊複本 11/13 就已經在正式機（當時讀回只列一般檔，捷徑推定同時存在）；v4 系的這段檢查 11/21 是第一次在正式機跑。

## 修法

業務保護清單裡的捷徑只記「是捷徑、指向哪裡」，不跟進；一般檔讀不到照擋、資料夾列不出來照擋、程式依賴真的要讀的捷徑會跟進再檢查。沒有縮小保護範圍、沒有「讀不到就略過」。不選「排除 card-jobs 目錄」：那會縮小保護範圍，下次別處有捷徑又會擋。

## 身分

| 項目 | 值 |
| --- | --- |
| attempt | `jp58-d561f472-v5` |
| BASE | `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`／manifest `ae2d1ed6…`／config `5db19995…`（不變） |
| TARGET | `d561f472fe049b7b918fdd888c7bd19e2088a7dc`／manifest `07a28ae3…`（不變；runtime 包與 v4 逐 byte 相同） |
| `controller/seal.json` SHA256 | `a71c03ba5c83d69b6aa1027540c4737e8a613411381b36472298d6453d8c30c4` |
| `PACKAGE-SHA256SUMS` SHA256 | `5960edc2249f176b7d27516b5cf017345ed76948e2e5a7dd814948864fa194bd` |
| CONTAINS_JP58 | 通過 |

## 驗證

- 用正式機收據那 8 條路徑在 fixture 重播：舊控制器 `PREFLIGHT_BLOCKED`（8 條 `READ_REQUIRES_REGULAR_FILE`），新控制器 `PREFLIGHT_READY`。
- 新增 5 項反例測試（8 條重播並完整 install→rollback、捷徑迴圈、懸空捷徑、一般檔讀不到仍擋、程式依賴讀穿捷徑仍跟進），舊控制器 5 項全紅、新控制器全綠；完整控制器測試 33 passed、4 subtests passed。

## 目標 SHA

建議維持 `d561f472`（只路線 B）。改用 release 現 head `744f1d22`（路線 B＋週二對帳單 U3）會多 7 新檔、2 改檔、一組要手動安裝的 unit 和本人看 Notion 權限畫面的步驟，失敗時兩件一起退；而 11/27、11/28 兩個慣例窗口兩案都趕不上 11/24 週二。只有本人要 11/24 就有週二對帳單、且批 11/23 非慣例窗口時，才值得另開票做 (ii) 封包。比較表與連帶變更清單在封包 `REPORT.md` 第 3 節。

## 尚未證明

正式機 v5 preflight 結果（依賴閉包那關在正式機還沒跑到過）；verify、resume、rollback 在正式機的行為；4.2、4.3 與 EP73 第一次自動寫 Notion。

## 獨立審查

Claude opus 唯讀 1 輪（審 c4b18950 與封包）：0 blocker、0 major、4 minor；控制器與 seal 不改，4 項說明補進封包 `REPORT.md` 第 7 節（生產鎖若是捷徑改由 `lock()` 擋、manifest 檔是捷徑由 `safe()` 擋但未補測試、11/13 措辭、舊控制器 32／33 紅是回歸護欄）。
