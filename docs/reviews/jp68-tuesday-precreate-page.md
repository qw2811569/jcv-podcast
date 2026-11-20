# JP-68 週二對帳單：找不到週三節目頁就先建一頁空白頁，再寫頁底段

接續 JP-65（`docs/reviews/jp65-tuesday-scorecard-notion.md`）。JP-65 只寫既有頁，但週三節目頁都週三才建，週二寫不進去。本人 2026-11-21 裁示：週二 17:30 正式機程式先建好週三那一頁（只有標題，放「主題與內容」資料庫 `2f241c31-5276-80b9-aacb-dec0a438b0a8`），寫對帳單段；週三 Claude app 找到這頁接著寫（app 端 skill 由 JP-67 改）。本人已知道程式寫 Notion 的範圍從「頁底一段」擴大到「建頁」。

本票只改程式＋離線測試：沒有部署、沒有改 systemd unit／timer、沒有連正式機、沒有寫真 Notion／Drive、沒有新增密鑰。

## 集數怎麼定

- **唯一來源沿用 JP-65**：U1 收據 `tuesday-scorecard-ready.json` 的 `episode`。U1（`prepare-tuesday-scorecard.mjs` → `run-weekly-scorecard.mjs` `resolveWindow`，`productionMode: 'tuesday-data'`）從 registry 取 active 的待製作週三集，所以這就是「本週週三那一集」。程式不自己用「資料庫最近一集＋1」推算。
- **交叉核對**：
  - 完整 JSON（`weekly-scorecard-<日期>-data.json`）的 `episode` 和收據不同 ＝ **互相矛盾**：完全不連 Notion，不建頁也不寫（`TUESDAY_EPISODE_CONFLICT`）。
  - 收據狀態不是 `TUESDAY_DATA_READY`、收據期末日和目錄日期不同、完整 JSON 缺檔或指紋和收據不符、完整 JSON 沒有集數 ＝ **確認不了**：頁已經存在就照 JP-65 寫入並列出缺件；沒有頁就**不建**（`TUESDAY_EPISODE_UNCONFIRMED`）。
  - 要建頁之前再查一次：資料庫裡已經有比 NN 更新的 EP 頁（例如收據說 EP.75，庫裡已有 EP.76）＝ 收據可能過期，算矛盾，**不建**（`TUESDAY_EPISODE_CONFLICT`，錯誤原文寫出是哪一集）。這一條只在要建頁時才檢查，頁已經存在時不檢查。
- 收據缺、不是合法 JSON、集數格式不對（例如 `EP74` 大寫或 `ep0`）：和 JP-65 一樣直接停，不連 Notion。

## 「已經有這集的頁」怎麼判斷

程式會從頭到尾掃一遍整個資料庫（會翻頁，已進垃圾桶或封存的頁不算），每頁的標題分成三種：

| 類別 | 規則 | 例子（NN＝74） |
| --- | --- | --- |
| 精確 | 開頭是 `EP.NN｜`：半形點、全形直線、集數不補零 | `EP.74｜一週跌掉一成七`、`EP.74｜（週二程式預建，待寫稿）` |
| 近似 | 先做 NFKC 正規化（全形英數和標點轉成半形）。開頭可以有空白或括號 `【「〔[(`，`EP` 大小寫都算，後面最多接一個分隔符（`.` `:` `#` `-` `_` `。` `・` `·` 或空白），集數可以補零，集數後面不能緊接數字 | `EP.74\|`、`EP 74`、`ep74｜`、`ＥＰ．７４｜`、`EP.074｜`、`【EP.74】`、`EP#74`、`EP：74｜` |
| 不算 | 其他 | `EP.741｜`、`EP.7｜`、`EP.73｜`、`談 EP74 的想法`、`EPISODE 74` |

把精確和近似加起來算：

- **恰好一頁**：沿用這一頁，不建新頁。近似標題也一樣沿用，結果會記 `title_match=near`（feed-status 的 prepare 列也會寫），讓人看得到這頁標題不標準。要注意：JP-58 逐字稿用的是嚴格規則，只認 `EP.NN｜` 開頭，近似標題的頁它找不到，這點維持原樣。
- **零頁**：建一頁（見下一節）。
- **兩頁以上**（包括一頁精確加一頁近似）：停下來，`result=failed`，原因是 `WEDNESDAY_PAGE_AMBIGUOUS`，錯誤原文列出每一頁的標題和 id。不建也不寫。

## 建頁

- 送出的 body 只有兩樣東西：`parent: { database_id: 2f241c31-… }`，以及標題屬性 `EP.NN｜（週二程式預建，待寫稿）`。不帶其他屬性、icon，也不寫正文；正文之後只會追加 JP-65 那段對帳單。
- 為什麼標題後面加「（週二程式預建，待寫稿）」：標題只寫 `EP.NN｜` 的話，在 Notion 列表上看起來像壞掉的頁。加上這幾個字，人一眼就知道這頁是程式先佔位、還沒寫稿；週三 app 改成推薦標題時，`EP.NN｜` 開頭會保留，所以之後還是找得到。萬一 app 沒有改名，列表上看到的就是這個暫名，一看就知道，也沒有害處。
- **建完立刻讀回**：用 `GET /pages/{id}` 確認這頁的 parent 是該資料庫、標題逐字吻合、沒有被封存。不吻合就停（`WEDNESDAY_PAGE_CREATE_READBACK_MISMATCH`），也不寫對帳單段。
- **本機預建紀錄**（`<work-root>/precreated-pages/<集數>.json`）：**送出建頁請求之前**，先寫一筆「建頁中」（`state=pending`），寫法是檔案已存在就失敗，所以它同時是兩輪之間的互斥鎖：另一輪要建時會撞到這個檔，直接停下。這份紀錄的用途是防止建第二頁：
  - Notion 回 4xx：代表確定沒建成，刪掉「建頁中」，下一輪可以重試。
  - 網路錯誤、5xx、回應裡沒有合法的頁 id：不確定到底建了沒有，「建頁中」留著。之後查詢只要看不到這集的頁，程式就停在 `PRECREATED_CREATE_UNRESOLVED`，不再送建頁，等人確認。這一條不依賴下一輪的查詢來判斷。這是 GitHub 上 Codex 在 PR #164 抓到的情況：回應丟了、查詢又慢的話，舊做法會建出兩頁。
  - 建成功：把紀錄原子換成「已建」（`state=created`），附上頁 id，然後才讀回。如果這一步寫檔失敗，會記成 `PRECREATED_RECORD_FAILED`，並帶上頁 id；「建頁中」那筆還留著，所以下一輪查詢找到這頁就沿用，找不到也不會再建。
  - 為什麼需要它：Notion 的資料庫查詢偶爾會慢半拍，剛建的頁可能還查不到。如果只靠查詢，馬上重跑就可能再建一頁。有了紀錄，查詢看不到任何頁、但紀錄說建過時，程式會改用 `GET` 讀紀錄裡那一頁。
  - 那頁還在、還在該資料庫、標題還是這一集：沿用它（`via=precreated_record`）。
  - 那頁被刪掉或丟進垃圾桶：停（`PRECREATED_PAGE_GONE`），不重建，因為那是有人刻意刪的。
  - 那頁不在該資料庫了，或標題已經不是這一集：停（`PRECREATED_PAGE_MISMATCH`），不重建。
  - 遇到上面這些「停」，要由人判斷。先到 Notion 確認沒有這一頁，再刪掉那份紀錄檔、重跑一次。
- **重跑不會重複建**：18:15 那輪和週三補寫輪重跑時，查詢找得到上次建的頁，就沿用它。上次建頁成功但寫段失敗的話，失敗那次已經在新頁頁底寫了一行錯誤；這次會找到同一頁，把對帳單段接在後面補寫（測試有證明）。
- **建頁本身失敗**：頁不存在，就沒有地方寫錯誤行，所以錯誤原文只記在結果檔和 feed-status。Notion 有回 4xx，代表確定沒建成。如果是網路錯誤或 5xx，不確定到底建了沒有，feed-status 那一列會標 `unknown_write=true`，下一輪查詢會看出實際有沒有建成。

## HTTP 邊界

JP-65 原本只放行三種：讀、在本頁最底下追加、刪除本程式那段的塊。這次只多放行兩種：

1. `POST /databases/2f241c31-…/query`：只是查詢這個資料庫，不會改任何東西。JP-65 以前查詢不經過邊界，現在改成也經過，查別的資料庫一樣會被擋。
2. `POST /pages`：只有在 body 和 `precreateBody(標題屬性, 本集)` **逐字相同**時才放行，也就是只能在這個資料庫、建這一集、用這一個標題。

下面這些仍然全部擋掉（測試逐一核過）：多帶正文或 icon、建到別的資料庫、換一集的標題、多帶其他屬性、`PATCH /pages/{id}`（改標題、改屬性、封存）、刪頁、寫段階段建頁。

## feed-status 怎麼記兩步

phase 沿用 JP-54 白名單 `{environment, collect, prepare, method_preflight, upload}`，不改 schema：

| 步驟 | phase | result |
| --- | --- | --- |
| 找頁／建頁 | `prepare` | `PAGE_CREATED`、`PAGE_EXISTS`（error 欄寫 `title_match=exact\|near`，經由預建紀錄找到時加 `via=precreated_record`），或 `failed`（error 欄寫「原因；代碼；錯誤原文」，建頁結果不確定時 `unknown_write=true`） |
| 寫頁底段 | `upload` | 照 JP-65：`WRITTEN`、`REPLACED`、`ALREADY_DONE` 或 `failed` |

- 同一次嘗試的順序是：`upload STARTED` → `prepare …` → `upload <結果>`，三列共用同一個 `attempt_id`。
- 收據缺或集數矛盾時，程式根本還沒走到找頁那一步，所以不會有 prepare 列。
- 為什麼用 `prepare`：建頁是寫段之前的準備步驟，而且 `prepare` 本來就在白名單裡，舊版驗證器照樣會收。測試直接拿 `FeedStatus.validate` 驗過整本帳。

## 先紅後綠與負例

- 修前：新測試接在 JP-65 原程式上跑（只補一個空的 `precreateBody` 匯出，讓模組載得進來），Node **16 過、12 不過**，不過的正好是 JP-68 的 11 項，加上補了「零頁時試跑」斷言的那 1 項。Python 新的 5 項不過（4 FAIL、1 ERROR）。
- 修後：Node 31 項全過，Python 13 項全過（JP-65 原有測試都還在，也都過）。其中 3 項是處理 Codex 意見時新增的。

| 測試 | 證明什麼 |
| --- | --- |
| 零頁 → 建＋寫 | 只建一次；body 只有 parent＋title；建完有讀回；新頁正文只有對帳單段；別集的頁不動；寫入動作只有「建頁」和「追加到新頁」兩種；預建紀錄已寫 |
| 重跑三次 | 結果依序是 `WRITTEN`、`ALREADY_DONE`、`ALREADY_DONE`；只建一頁 |
| 查詢慢半拍 | 查不到剛建的頁時，靠預建紀錄沿用，不建第二頁；預建頁被丟進垃圾桶就停在 `PRECREATED_PAGE_GONE`，0 寫入 |
| 一頁／兩頁 | 一頁時沿用（`EXISTING`、`exact`）；兩頁時停在 `WEDNESDAY_PAGE_AMBIGUOUS`，0 寫入 |
| 近似標題 | 8 種近似寫法都沿用、不建頁；精確加近似共兩頁時停；`EP.7`、`EP.73`、文中提到 EP74 的頁都不算，照常建頁；`EP.741` 不算這一集，但它比 74 新，所以觸發矛盾、不建 |
| 建成功、寫失敗 | 第一次留一行錯誤；重跑時沿用同一頁、補寫成功，全程只建過一次 |
| 建頁 API 回錯（HTTP 403） | 錯誤原文逐字放進結果；不寫錯誤行（`SKIPPED_NO_PAGE`）；沒有寫預建紀錄；之後重跑會建 |
| 建頁讀回不符 | 不寫段；重跑時停在 `PRECREATED_PAGE_MISMATCH`，不建第二頁 |
| Codex 重現（建頁回應遺失＋查詢慢） | 第一次記 `unknown_write`，留下 `state=pending`；重跑時 0 次建頁，停在 `PRECREATED_CREATE_UNRESOLVED`；等頁查得到後沿用並補寫；全程只有一頁。修正前這 3 項（含下兩列）在舊程式上都不過 |
| 兩輪重疊 | 另一輪的「建頁中」紀錄還在、又查不到頁：不建也不寫 |
| 頁建好但本機紀錄寫不進去 | 記成 `PRECREATED_RECORD_FAILED`，帶上頁 id；重跑時查到這頁就沿用，不建第二頁 |
| 集數 | 收據集數不合法、和完整 JSON 矛盾：都不連 Notion；完整 JSON 缺而且沒有頁：不建；完整 JSON 缺但有頁：照 JP-65 寫入；庫裡有更新的一集：不建 |
| 分頁 | 同集頁在查詢第 3 頁也找得到 |
| 試跑 | 沒有頁時計畫是 `create_page_then_append`，0 寫入 |
| HTTP 邊界 | 只多放行查詢這個資料庫、建「這一頁」；其他 10 種寫法都擋 |
| Python 外層 | prepare／upload 兩列共用同一個 attempt；建頁錯誤原文進 feed-status；結果不確定時標 `unknown_write`；外層會把持久的 precreated-pages 目錄傳給寫入程式 |

## 動到的檔案

- `podcast/tools/sync-tuesday-scorecard-notion.mjs`：找頁、建頁、讀回、預建紀錄、邊界、集數交叉核對；CLI 新增必填參數 `--precreated-dir`。
- `podcast/tools/run-tuesday-scorecard-notion.py`：傳 `<work-root>/precreated-pages`，記 prepare 列。
- `podcast/tools/sync-transcript-to-notion.mjs`：只把 `loadNotionHeaders`、`pageTitle` 改成匯出，行為不變（JP-58 測試全過）。
- `deploy/vm-runtime-manifest.json`：上面三檔重算指紋。`check-runtime-closure.py` 一般模式和 `--isolated`（474 檔）都是 `PASS`。
- `podcast/tools/previous-friday-inventory.json`：沒改，因為沒有新增程式檔，三支既有檔都已經分好類（previous-friday 測試過）。

## U3（JP-66）部署時要補的事

- 指令照 JP-65 報告那段，**不用多加參數**：預建紀錄放在外層自動算出的 `<--work-root>/precreated-pages`，所以 `--work-root` 一定要是持久目錄（JP-65 建議的路徑 `~/.local/state/jcv-podcast/tuesday-scorecard-notion-runs` 就是）。
- **要當次驗證：正式機那把 Notion 憑證（`~/.codex/config.toml` 的 `[mcp_servers.notion.env]` `OPENAPI_MCP_HEADERS`）對「主題與內容」資料庫有建頁權限**。fake 測試證明不了這件事。建議第一次先用 `--dry-run`，確認計畫是 `create_page_then_append`；真跑之後，到 Notion 看那頁的位置和標題。沒有權限的話，程式會記 `WEDNESDAY_PAGE_CREATE_FAILED`，錯誤原文裡會有 HTTP 403。
- JP-66 同時也在改 `deploy/vm-runtime-manifest.json`。誰比較晚合併，誰就 rebase 並重算指紋，不要蓋掉對方的條目。

## 尚未證明

- 正式機憑證對資料庫的建頁權限、真的 Notion 建頁和讀回（例如真實 API 回來的 title 會不會被改字）。
- 真的 Notion 資料庫查詢「慢半拍」的實際情況：程式已經用預建紀錄擋住重建，但沒有實際測過延遲多久。
- 週三 Claude app 真的會找到這頁接著寫（JP-67 的範圍）。
- 實際的資料庫有多少頁：程式每次都掃整庫，頁數多的時候會多花幾次查詢，沒有實際量過。
