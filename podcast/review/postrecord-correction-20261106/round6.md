# PR #117 第六輪：B1、B2、B3

依 [最新 CHANGES](https://github.com/qw2811569/jcv-podcast/pull/117#issuecomment-6708644055)，從 `4fb1afc7c55fa5070e2f3efab8274232d43f5323` 續修。共用環境 PASS，revision 124。結果只代表開發機離線工程驗證，維持 draft／待獨立覆核。

- B1：從 feed 現用 `lib/drive-session/bridge-exec.mjs` 抽出 `bridge-transport.mjs`，feed 與 relay 共用登入、WebSocket、terminal 建立及完成事件處理。snapshot 上限沿 feed 的 1 GiB；各 caller 保留原指令、目標核對、輸出上限與完成 witness。共用核心不讀憑證檔；relay 仍只讀注入的環境變數。無關 snapshot 不留在 pending queue。真本機 WebSocket 傳送 116 MiB payload（JSON frame 超過 115,558,439 bytes）後，relay 成功取得 jobs；既有 feed 101 MiB 正／負件也通過。
- B2：`bridge_poll` 預設 Asia/Taipei、Python weekdays `[2,4]`、18:00 至隔天12:00前、600秒最短間隔。時段外在任何 Bridge I/O 前返回；成功、失敗與中斷 intent 都持久保存 next_read_at，重啟不能提早重讀。timer 候選改同時段每10分鐘。測試明驗時段外與間隔不足時 waiting／deliver 都0次；亦驗 UTC 換算、邊界、客製設定及拒絕低於600秒。
- B3：READ_OK 保存 attempts=0。失敗→成功→失敗→失敗後 attempts=2，仍可續讀；下一次失敗才達連續3次並停 BRIDGE_READ_EXHAUSTED，後續不再呼叫 Bridge。

B1 必要配套：feed installer 明列共用核心，實際從隔離 Git fixture 封裝後、移走原 checkout，核心仍可載入。工具 inventory 只登錄這個新 runtime module；runbook 同步新讀取規則。沒有改其他產品行為或正式 runtime manifest。

## 實跑結果

| 測試 | PASS／總數 |
|---|---:|
| validator、relay Bridge、builder、projection、postrecord boundary、feed Bridge／reader | 108/108 |
| 完整 sync-transcript-to-notion CLI（fake API） | 121/121 |
| Python test_postrecord_*.py（包括新增6個 Bridge polling 測試） | 94/94 |
| 後加的 relay systemd calendar 測試 | 1/1 |
| feed installer 真 Git 物件封包／隔離載入／drift gate | 1/1 |
| runtime 工具登錄 | 1/1 |
| **合計** | **326/326** |

首次 Python discovery 已載入舊 deployment 測試清單，因此新增的 calendar case 另跑計1票；另完整重跑 deployment 檔為5/5，但不重複計入合計。先前 spot runs 亦不重複計算。完整命令、結果、source bytes／SHA 與原始 log SHA 見 [round6-verification.json](round6-verification.json)；console 原件留 `.tmp/round6/`。`git diff --check` 與共用環境 check 均 PASS。未重跑完整 npm test，也未以第五輪或本機測試代稱本 head 的 GitHub CI。

本輪沒有正式主機／SSH、真 Drive／app／Notion、模型呼叫、timer 安裝、合併、rebase、force push；沒有改 P2、availability、帳本或 work-order。測試 inbox 禁寫仍保留。正式部署、live snapshot／自然排程、app 往返與原 Notion 全頁 readback 仍待另案驗收。
