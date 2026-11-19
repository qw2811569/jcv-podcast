# JP-59 部署工具 v4 重新封包（目標 d561f472）：交付紀錄

操作單 `jp58-prod-transcript-notion-runbook.md` 4.0 第 2 點要的封包已做好，週六 11/21 07:00–09:30 可照封包內 `RUNBOOK.md` 做 4.1。部署後沒有新排程會自己開始跑。封包只在開發機主 checkout 的 `.tmp/`，不進 Git。

## 在哪裡

- 封包：`/home/chenkuichen/app/jcv-podcast/.tmp/deploy-jp58-d561f472-v4/`
- 照抄操作卡：同目錄 `RUNBOOK.md`（preflight → backup → quiesce／observe → install → verify → resume，含 scp 與回退）
- 報告與證據：同目錄 `REPORT.md`、`evidence/`、`receipts/jp59-full-1/`

## 身分

| 項目 | 值 |
| --- | --- |
| attempt | `jp58-d561f472-v4` |
| BASE | `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`／manifest `ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4`／config `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5`（不變） |
| TARGET | `d561f472fe049b7b918fdd888c7bd19e2088a7dc`／manifest `07a28ae3ec3b27efe7ff141d637ff2181171ce2b84aac8711790e7788e033c0d` |
| `controller/seal.json` SHA256 | `67f650feed7099a005ff332c6698da01f2bbd4a3d560469bd8a9c975cbc5ab74` |
| `PACKAGE-SHA256SUMS` SHA256 | `d0aa55fb3efbee804856f6912ea5e3db7e9954aa763ccae73c56e5451fabf81f`（審查後修 RUNBOOK 重算；seal 不變） |
| CONTAINS_JP58 | 通過（操作單 3.1 五支程式指紋） |

## 控制器為什麼改、改了什麼

目標比正式機多 5 個全新檔（JP-34 逐字稿交 Drive 的程式與一組 unit 範本），v4 控制器原本只會換掉已存在的檔，開發機實測 preflight 會在這 5 檔上擋下。P3 Assistant 11/20 授權最小改動：只准建立 seal 裡寫死的這 5 檔（必須剛好等於 TARGET manifest 減 BASE manifest）；preflight 核它們不存在、上層資料夾可寫、不是 symlink，已存在就擋；install 照封包權限建立並逐檔核 SHA256；rollback 只在內容等於封包版時才刪，否則保留並具名停止；unit 範本只放進程式樹，不複製、不 enable。其他控制器行為不變。

控制器測試（fixture backend）：原 24 項＋新 4 項全過（`28 passed, 4 subtests passed`）；新 4 項在改前的控制器上全數失敗。

## 會一起帶上正式機的其他變更

manifest 內新增 5、修改 19、刪除 0。沒有新排程、沒有新 unit 被安裝、沒有讀新的設定鍵（`postrecord_drive` 只在逐字稿交 Drive 那支，正式設定沒有，程式拒跑）。既有排程會改用新程式：drive-receive（Drive 分頁搜尋修正）、postclose／release（JP-53 週二對帳單 JSON 多兩欄、JP-38 IG 綁定檢查更嚴、JP-35 少一種誤停）、recording-preflight（JP-3 認得 app 交件候選稿）。逐檔清單在封包 `evidence/change-list.md`。

## 尚未證明

正式機 preflight 結果；EP70 兩檔 chown 後是否讀得到；verify 的五 lane 與 receiver 在正式機的結果；resume 後 timer 讀回與 release 第一次自然觸發；4.2、4.3 與 EP73 第一次自動寫 Notion。
