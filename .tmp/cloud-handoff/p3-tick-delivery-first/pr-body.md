## 問題

2026-10-14 EP63：`run-podcast-production-tick.mjs` 持鎖後先逐集跑前集欠卡巡查（每集 `runCardJob({ check: true })`，含 check-card-qa 開 Chromium、forecast gate，部分走 `spawnSync`），每輪約 10 分鐘，巡完才 `productionTick()`。主筆交稿後要等巡完才開始錄前交付。

## 修改

- `productionTick()` 新增 `onDeliverySettled`：delivery lane 收手（含 WAITING／互審重試迴圈結束）時叫一次，丟錯被吞。
- 新增 `reportPriorCardDebts()`（巡查＋逐集通知，巡查崩潰只記 `DEBT_AUDIT_FAILED`）與 `runLockedTick()`（原 CLI 持鎖主體，可注入）。
- 順序改為：當集 `productionTick` 先跑；delivery 收手時起跑巡查，可與仍在跑的當集圖卡重疊；inbox 擋下或 tick 崩潰時在收尾補跑。巡查仍在 production lock 內（巡完才放鎖），出口碼只看當集 `tickExitCode`。
- 修 `-notify` log 行的 `lane` 被通知紀錄自帶 `lane` 蓋掉的問題（先展開再設 lane）。

不動 card job／delivery job／production-lock／notify 文案／timer／deploy。`deploy/vm-runtime-manifest.json` 需於合併時重封。

## 為什麼不是「放 tick 後面」或「從頭平行」

- 放後面：`productionTick` 等 `Promise.all([cards, delivery])`，當集圖卡跑模型輪時欠卡提醒會被拖數小時。
- 從頭平行：週五 copy-amendment 路徑以 `spawnSync` 跑 gate，會卡住 event loop，delivery 實質仍被擋。
- 搬出鎖外：通知 `state.json` 只有同 process 序列化，會與人工 `delivery --repair` 跨 process lost update。

## 驗證

- `node --test podcast/tools/run-podcast-production-tick.test.mjs`：17/17（新增 4 支：delivery 先於巡查且巡查與長跑圖卡重疊、巡查失敗不改結果與出口碼、inbox 擋下仍巡、巡查通知照舊送出並記 state）。
- Mutation 5 條（還原舊順序、拿掉 delivery 收手 hook、巡查崩潰外溢、通知未注入、不等巡查就放鎖）各自讓對應測試紅，還原後綠。
- `npm run test:podcast-runtime`：1629 pass／39 fail；乾淨 base 為 1625／39，失敗清單完全相同（雲端缺 Chromium headless shell、缺 EP62 runtime 檔、workspace root 未設），本次未新增失敗。`npm run test:ci` 612/612。

## 未解決

- tick 一直占鎖使人工 `--repair` exit 75 的問題未解決（巡查仍在鎖內約 10 分鐘）；建議另案做巡查節流。

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01ATQw2FErzKaYsQKH6ogvGb
