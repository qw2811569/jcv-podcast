# EP59 錄前交付可見性窄改：Claude 獨立反證（2026-09-30）

- Reviewer：Claude Code（claude-opus-5-5），唯讀；未寫 Notion、未跑錄前 runner、未讀密鑰、未 commit／push。
- 審查當版（2026-09-30 20:43 釘 SHA256，20:45 再驗 repo 與副本一致）：
  - `tools/lib/notion-recording-delivery.mjs` `aad27e8ec1d4…`（基準：分支 `fix/podcast-friday-card-release-20260926` 的 `8cd4943`；此檔在本分支 untracked）
  - `tools/notion-recording-delivery.test.mjs` `e0e595fbaa91…`（審查中途被改過一次：9 支增為 11 支，已按新版重審）
  - `tools/run-podcast-delivery-job.mjs` `6065420fc482…`、`tools/run-podcast-delivery-job.test.mjs` `f810ee4c1bb1…`、`tools/lib/production-notify.mjs` `fb71746d64e4…`
- 方法：讀 diff；基準線 `node --test` 11/11、52/52 皆綠；在 `/tmp/nrd-mut` 副本逐一注入 14 支 mutant，每支先確認 anchor 只命中 1 次、檔案確實改變才跑；另用 EP59 staged 稿做投影探針（純函式，不連網）。

## Verdict

**方向對，EP59 舊頁安全，但目前還不能 10/10。** 程式本身的 heading 投影與型別比對是對的；問題在於測試綁不住三個核心宣稱，而且 EP59 真正出事的那條路（staged 頁建好後稿子又改）只加了「完成」訊號，沒有加「舊頁勿錄」訊號。

分數（我方）：correctness 8／regression-safety 9／coverage 6。

## 確認成立的部分

1. **EP59 舊頁不會被重寫。** 探針：目前 staged 稿投影 `d011daed…`，基準版 lib 與當版 lib 算出的 v1 SHA 完全相同；staged 回執是 `8fb276b4…`。任何重試都會在碰 Notion 前停下：`sync-staged-recording-notion.mjs:22`、`run-podcast-delivery-job.mjs:743` `NOTION_STAGED_RECEIPT_MISMATCH`、lib `:68` `NOTION_SOURCE_CHANGED_REVIEW_REQUIRED`。legacy 新增 block 仍只建 paragraph（lib `:106-108`；測試斷言 `blocks[3].type === 'paragraph'`）。
2. **真實的型別翻轉會被擋。** 探針把 heading_3 改成 Notion 真實的「轉成文字」形狀（payload 搬到 `paragraph` 鍵，文字不變）：當版 → `NOTION_OWNER_EDIT_PRESERVED`，寫入 0 次。
3. **沒有新增錄前內容 blocker（僅限上列檔案）。** 新的失敗點只有 `NOTION_PROJECTION_TITLE_EP_INVALID`／`EPISODE_MISMATCH`，觸發時間在 `check-recording-ready` 通過之後，只擋 Notion 交付；ep50/51/52/54/56 canonical 標題與 ep59 staged 標題都是 `EP.NN｜` 格式。圖卡不影響錄音交付。
4. **正式 MCP 路徑大概率能建 heading，但尚未實測。** 本機 `@notionhq/notion-mcp-server` 2.5.2 的 `blockObjectRequest` 只列 paragraph／bulleted_list_item；不過 EP59 回執第 9 格 divider 已確實讀回，代表 server 會轉送 spec 外的型別。heading 目前只有 mock 證據；API 若拒絕，會停在 `NOTION_API_ERROR`／`READBACK_MISMATCH`，不會誤發 DONE。

## Findings（嚴重度由高到低）

**F1（P1，測試沒牙齒）型別比對拿掉，測試照樣全綠。**
M1 移除 lib `:98-99` 的 `block.type === projection.blocks[i].type`，結果 11/11 綠。原因是 `notion-recording-delivery.test.mjs:61` 只把 `.type` 改成 paragraph，資料仍掛在 `heading_3` 鍵下，`blockText` 讀到空字串，所以被擋的理由是「文字不同」，不是「型別不同」。換成真實形狀後，M1 會接受翻轉並回 DELIVERED，照發「唯一錄音版」。
修法：測試改成 `b.paragraph = b.heading_3; delete b.heading_3; b.type = 'paragraph'`，再補 paragraph→heading 的反向案例，兩者都斷言 `OWNER_EDIT` 且寫入 0 次。

**F2（P1，EP59 真實路徑未關）staged 頁過期時，主持人不會收到「勿用舊頁」。**
staged 建頁（投影 A）後稿子修訂成投影 B，會走 `run-podcast-delivery-job.mjs:743` → `DELIVERY_REPAIR_REQUIRED` → `production-notify.mjs` 的 `DELIVERY_CODE` 分支 → 通知寫「負責：Code｜下一步：Code 讀 latest.json」。主持人手上那個 Notion 頁仍是 A，頁面上沒有任何版本標記（SHA 依規不上頁；`cowork-workflow.md`「可見與可錄分開」要求 staged 頁標「草稿」，但程式從未寫狀態欄，回執 limits 也明寫不宣稱狀態欄已改）。EP59 正好是 `8fb2…`→`d011…` 這條路。
修法（不寫 Notion）：`NOTION_STAGED_RECEIPT_MISMATCH`／`NOTION_SOURCE_CHANGED_REVIEW_REQUIRED` 給專屬 `next_action`，owner 標「本人（勿用此頁錄音）」，附新舊投影前 12 碼與 staged 頁 URL。狀態欄寫「草稿」屬 Notion 寫入，要另外裁決。

**F3（P2，數值沒綁）recording_version 與通知只驗格式。**
下列 mutant 全部存活（52/52 綠）：D1 把 `projection_sha256` 換成 readback SHA、D5 把 `title_sha256` 換成 script SHA、D2 把 `layout_version` 寫死為 1、P1 通知前綴改取 readback SHA、P2 通知 URL 不讀 `recording_version`。`run-podcast-delivery-job.test.mjs:1037-1038` 兩邊資料來源相同（同為 `state.notion.page_url`、同為 `sha(script)`），等於自己比自己；`:1039-1040` 只驗 64 位 hex。
修法：從 fixture 的 canonical `draft.md`／`title-and-description.md` 獨立重算 `recordingProjection(...).sha256` 與 `sha(title)` 做比對；斷言通知前綴等於 `recording_version.projection_sha256.slice(0,12)`、URL 等於 `recording_version.url`；另補 ep60 fixture 跑到 DELIVERED，斷言 `layout_version === 2`。

**F4（P2，新碼零覆蓋）staged 回收區塊沒有任何測試。**
D3 把整段 `:739-750` 拿掉仍全綠。D4 拿掉投影比對也全綠，但它被 lib `:68` 支配，屬於冗餘、不危險。D3 退化後會變成 `EXISTING_PAGE` 永遠卡住，雖然是 fail-closed，但「staged 與當版相同 → 沿用同一頁」這個宣稱沒有證據。
修法：補兩支測試。(a) staged 相同 → DELIVERED，`recording_version.url` 等於 staged URL，`API_post_page` 0 次；(b) staged 不同 → `DELIVERY_REPAIR_REQUIRED`，remote writes 0，並驗 F2 的通知文案。

**F5（P3）「型別讀回 SHA」沒有證據。** M5（readback SHA 不含 type）與 M6（v2 投影 SHA 不含 type）都存活。實際擋下改動的是 `matches`，不是這兩個 SHA，所以風險低；但事故記錄寫了「Notion block 型別讀回 SHA」。要嘛補一支「只改型別時 SHA 會變」的單元測試，要嘛刪掉這句宣稱。

**F6（P3）通知的後備路徑。** `production-notify.mjs:95` 的 `version?.url ?? result.notion?.page_url` 會讓沒有 `recording_version` 的 DELIVERED 照樣顯示「完成」。現行程式每條 DELIVERED 路徑都會寫這個欄位，所以只有舊 state 會踩到。建議 EP60 起缺欄位就判 blocked。

## 範圍與措辭提醒（不是 blocker）

- **EP60 是週五（2026-10-02，見 `review/ep60-mainline-omission-repair-2026-09-27.md:57`）。** 第一個真正需要族群榜 heading 的週三頁是 EP61（2026-10-07）。測試用 `EP.60` 配週三結構做單元測試沒問題，但「EP60 起防漏」的第一個實錄 witness 是 EP61。
- **過場 heading 能不能出現，取決於用字。** 規則是 `/^.{0,12}本週族群榜[。！!？?]?$/u`，所以「接著看本週的族群榜。」「本週族群榜：」都會靜默變成 paragraph。`check-recording-ready.mjs` 的第一段檢查會把段落標題本身算進去（`:238-245` slice 從標題行開始，`:255` 用 includes），光靠「## 第一段｜大盤週報＋本週族群榜」就能過，內文有沒有族群榜它看不出來。**不要升成 blocker**；建議在回執與 DONE 通知加非阻擋欄位 `wednesday_fixed_unit_heading: present|absent`。
- 通知本體只帶投影前 12 碼與 URL；稿／標題 SHA 只在 review note 與回執裡。主持人無法在頁面上核對 SHA，所以「版本可核」指的是 Code 端可核，不是主持人端可核。
- 工作樹的 `check-recording-ready.mjs` 相對 HEAD 另有未提交改動：新增週三固定單元檢查與 EP59+ 交付雙簽要求，刪除第一段長度檢查。它不在本輪清單，我沒有審；「不增加錄前 blocker」的結論只涵蓋上列檔案。同一棵樹混了多件改動，提交前應拆開（鐵律 2）。
- 以上全部是 mock 與探針證據。EP59 實錄漏講的原因沒有音檔無法判定；本改動不能宣稱 EP59 防漏成功，也不能把「頁面有字」說成「已唸」。

## 交件

- **done**：唯讀審查 5 檔＋staged 同步工具；14 支 mutation（5 支殺死、9 支存活）；EP59 投影探針；真實型別翻轉探針；MCP server spec 核對。
- **changed files**：只有本檔。`/tmp/nrd-mut` 是 repo 外的副本（約 19 MB），可刪。
- **risks**：EP59 delivery job `data/delivery-jobs/ep59/latest.json` 目前是 `REVIEWING`（mtime 20:15，晚於主持人約 20 時說已錄完），而且沒有 `ep59/cowork/recording-completed.json`。依 cowork-workflow〈本人已錄完、音檔尚未交付〉，下一個 tick 可能繼續互審，並在錄後採用 canonical（這是推論，未實跑）。最後停在 Notion mismatch，不會寫頁，但會多花模型費用、多發一則「卡關」通知。
- **next best step**：(1) Code 依契約補 `ep59/cowork/recording-completed.json`，停掉 EP59 錄前 lane；(2) 修 F1–F4 的測試與 F2 的通知文案，再請我複驗 mutation；(3) EP60 首次實際同步時，把 live readback 的 block 型別存證，作為 heading 路徑的第一份 live witness。
- **我反駁 Codex 的地方**：
  1. 「本人改掉標題型別時 fail-closed」：程式確實做到，但測試沒有證明（F1，M1 存活）。
  2. 「回執／通知有當版 SHA 與單一連結」：欄位有，但測試只驗格式，數值換成別的 SHA 也全綠（F3）。
  3. 「EP60 起」：EP60 是週五，族群榜 heading 的第一個實錄 witness 是 EP61，而且要用字剛好命中 regex 才會變成 heading。
  4. 「修的是 EP59 事故」：EP59 的分叉路徑（staged 頁過期）目前仍只收到泛用的 Code 卡關通知，主持人不會被告知「這頁是舊版」（F2）。
