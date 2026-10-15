# 交接：每週對帳單抬頭「本週」窗口改印完整日期與星期（EP63 卡面審 B5）

- push 的 branch：`claude/weekly-scorecard-window-dates-xn25dj`
- base：`origin/migration/podcast-standalone-20261007` @ `1fdc753`
- 施工 commit：`3a4d1a7 Print the scorecard week window with full dates and weekdays (EP63 B5)`
- 施工 commit 的 staged tree（`git write-tree`）：`706103665809728c761fff8ea24ea65fd2dc4253`
- 最後一個 commit 只放本目錄兩份交接檔。

## done

抬頭從 `本週 09/22–09/29` 改成 `本週 2026-09-22(Tue)–2026-09-29(Tue)`。
兩端都經同檔既有的 `cardDateLabel()` 從 ISO 算星期（en-US short，Asia/Taipei），不手打。
gen 內 DOM 自檢（「抬頭缺本週窗口」）原本就拿同一個 `weekWindowLabel` 當期望值，自動同步，不需改判斷。

## changed files

- `podcast/tools/lib/scorecard-render.mjs`：`weekWindowLabel` 實際住在這裡（派工單以為在 gen 內），改用 `cardDateLabel` 組兩端；另拒收非 ISO 與起日 ≥ 截止日。新增 `import { cardDateLabel } from './episode-artifacts.mjs'`（該檔已在 `scorecardCodeFiles` 閉包內，閉包測試綠）。
- `podcast/tools/gen-weekly-scorecard.mjs`：只改註解（舊註解「只剩 23px 餘裕、實測 937px」已過時，改寫實測值與「不能另起一行」的理由）。
- `podcast/tools/lib/scorecard-render.test.mjs`：舊的 `07/21–07/28` 測試換成：驗收字串 `2026-10-06(Tue)–2026-10-13(Tue)`、跨年非週二 `2026-12-30(Wed)–2027-01-04(Mon)`（逼星期真的算）、與 `cardDateLabel` 同 formatter；另一支測非 ISO／缺 end／同日／倒置要 throw。
- `verify-weekly-scorecard.mjs` 未改：grep 確認它不比對抬頭窗口字串（只比對 row data-*、checkpoint、card role、公司行動口徑）。

## 驗收指令與實際輸出

### 1. 單元測試（新測試）
```
node --test podcast/tools/lib/scorecard-render.test.mjs
# pass 13  # fail 0      （base 為 12/0；舊 MM/DD 測試被取代，新增 1 支）
```

### 2. mutation（每條都在 `scorecard-render.mjs`，跑完 `cp` 還原；還原後 13/0）
| # | 改了什麼 | 哪支紅 |
|---|---|---|
| M1 手打星期 | `return \`${window.week_start}(Tue)–${window.end}(Tue)\`` | `not ok 1 - 本週窗口兩端印完整 YYYY-MM-DD(Ddd)…`（跨年 Wed/Mon 抓到） |
| M2 缺年份 | `return \`${start.slice(5)}–${end.slice(5)}\`` | `not ok 1`（同上） |
| M3 回到舊 MM/DD | 舊實作 `MM/DD–MM/DD` | `not ok 1`（同上） |
| M4 拿掉倒置檢查 | `if (false) {` | `not ok 2 - 本週窗口拒收非 ISO 或倒置的日期…` |
| M5 gen 抬頭手打（renderer 端） | gen 樣板改成 `本週 ${week_start}(Tue)–${end.slice(5)}(Tue)` 後實渲染 ep59 | gen exit=1：`抬頭缺本週窗口「本週 2026-09-22(Tue)–2026-09-29(Tue)」：…本週 2026-09-22(Tue)–09-29(Tue)` |

還原後 `node --test podcast/tools/lib/scorecard-render.test.mjs` → `# pass 13 # fail 0`；`git diff --stat` 乾淨。

### 3. Chromium 實渲染（寬度反駁點的實測）
環境：`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium`（容器內 chromium-1194；repo 的 playwright 要 1234，所以要指路徑），字型是 repo vendored `podcast/vendor/fonts`。輸出寫在 scratchpad，未碰任何 ep*/ 檔。
```
node podcast/tools/gen-weekly-scorecard.mjs --episode ep59 --out-dir <scratch>
```
| 資料 | base eb_text_width | 新 eb_text_width | available | vertical_slack_px |
|---|---|---|---|---|
| ep55 / ep57 / ep59 | 658 | 872 | 960 | 14.6875（兩版相同） |

餘裕 88px ≥ `HEADER_MIN_SLACK_PX` 15，仍單行；目視 JPG 抬頭第二行完整、不換行、不撞「截至 …」。
ep41 在 base 就 layout fail（footer 進底部安全區，舊資料問題），與本改動無關。

### 4. 既有 scorecard 相關測試（新 vs 乾淨 base，同環境）
```
lib/scorecard-render.test.mjs            new 13/0   base 12/0
run-weekly-scorecard.test.mjs            new 14/0   base 14/0
card-renderers-linux.test.mjs            new 5/0    base 5/0   （含「每週對帳單…照樣出圖」實渲染）
verify-weekly-scorecard.test.mjs         new 4/24   base 4/24  ← 環境限制
verify-weekly-scorecard-version.test.mjs new 1/2    base 1/2   ← 環境限制
collect-weekly-scorecard-prior.test.mjs  new 0/2    base 0/2   ← 環境限制
```
環境限制最短錯誤行：
- verify*：`Error: PODCAST_WORKSPACE_ROOT_UNSET`；設成空目錄後 version 測試 3/0，verify 仍 5/23：`Error: 缺驗證輸入：…/docs/podcast/tracking-universe.md`（P1 檔，雲端沒有）。base 完全相同。
- collect-prior：`Cannot find module '/tmp/weekly-scorecard-prior-*/repo/docs/self-media/podcast/tools/lib/workspace-roots.mjs'`（測試假設舊 monorepo 版面）。base 完全相同。
→ **未通過，不算綠**；但 verify 本次未改，且三支在乾淨 base 同樣紅。

### 5. `check-card-qa.mjs`（未通過／環境限制）
`node podcast/tools/check-card-qa.mjs ep59 --podcast-dir <scratch copy> --html <新卡>`（用 scratch 內 `PLAYWRIGHT_BROWSERS_PATH` symlink 把 1234 指到 1194；不碰 ep59 原檔）：
- 新卡：`星期戳 7 個`（base 5 個，多出的 2 個就是窗口兩端，星期戳檢查通過），但 `FAIL: 3 項`：`字型完整性不符：declarations / localFonts / platformFonts`。
- 用 **base 程式**在雲端重渲染同一張：同樣 `FAIL: 3 項`、同三條字型完整性 → 雲端字型路徑／系統字差異，非本改動。
→ 主責需回開發機補跑 `node podcast/tools/check-card-qa.mjs`。

## risks

1. **已交付卡的 `scorecard:check` 會轉 NEEDS_REVIEW**：`run-weekly-scorecard.mjs` 把 `gen-weekly-scorecard.mjs` 與 `lib/scorecard-render.mjs` 的 SHA 收進收據 `inputs`；本改動後，對已交付那週跑 `--check` 會得到「對帳單來源已變，現有卡保留待複核；禁止自動覆寫已交付版本」。它**不會**重算或覆寫舊卡（歷史卡安全），但若 EP63 那週已 CARD_READY，合併後的 check 會是待複核而不是 EXISTING_VERIFIED。任何改 renderer 的 commit 都有此效應，非本改動特有，但請主責決定合併時機（例如本週卡交付後再合）。
2. 寬度實測用的是 vendored Noto Sans TC + 容器 chromium-1194；開發機若字型 fallback 不同，寬度會有出入。gen 本身有 `assertHeaderFits`（門檻 15px）擋，失敗會 throw 而非靜默裁切。
3. `scorecard-render.test.mjs` 裡 `assertHeaderFits` 測試名稱仍寫「現況 937/960 = 23px」，是門檻邏輯測試的固定數字，未改（不在本題），現況已是 872/960。

## next best step

開發機上：(1) 對最新一週資料跑 `gen-weekly-scorecard.mjs --out-dir <tmp>` 看 `eb_text_width`；(2) 跑 `check-card-qa.mjs` 補字型完整性；(3) 補跑 verify 三支測試（需 P1 workspace）；(4) 依 risk 1 選合併時機。

## 反駁派工單

1. **函式位置**：派工單說改 gen 內的 `buildWeekWindowLabel`；它只是 `lib/scorecard-render.mjs` 的 `weekWindowLabel` 別名。改 gen 會是重複實作，所以改在 lib（純函式、已有測試檔），範圍外但是唯一正確落點。
2. **寬度擔心不成立，且「改放第二行」反而會壞**：舊註解的「只剩 23px（937px）」已過時，實測現況 658px；完整日期 872px，同一行放得下。相反地，垂直餘裕只剩 14.7px，若另起一行（19px × 1.45 ≈ 27.5px）會把 legend 推出卡外、gen throw。所以維持原位置、不改版型。
3. **歷史卡**：verify 不比對抬頭窗口，舊卡 HTML 不會被重算；但「verify 對舊卡行為不變」不等於「run-weekly-scorecard --check 對舊卡行為不變」——後者因 code SHA 綁定會轉待複核（見 risk 1）。派工單沒提到這條。
