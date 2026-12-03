# JP-65 週二對帳單寫進週三節目 Notion 頁底（U2 Notion 版）

程式和離線測試做好了：週二對帳單批次可以寫進本週週三那一集 Notion 節目頁的最底下，自成一段、有起訖標記，每次嘗試都記進 feed-status。**但查到一個會讓這條路幾乎每週都送不到的事實：週三節目頁都是週三當天才建。** 週二 18:30 跑的時候頁還不存在，程式只能記「週三節目頁尚未建立」等之後補寫。要讓寫稿端週三早上就拿到，得由寫稿端（Claude app）在週二 18:00 前先建好週三那一頁；這件事要本人決定，本票不改 app 流程、也不自己建頁。

本票沒有部署、沒有改 systemd unit／timer、沒有連正式機、沒有寫真 Notion／Drive。唯一的對外動作是唯讀查詢 Notion 資料庫的建頁時間（見下節）。

## 週二 18:30 時，週三節目頁在不在

- 找頁方式沿用 JP-58：在「主題與內容」資料庫 `2f241c31-5276-80b9-aacb-dec0a438b0a8` 找標題以 `EP.NN｜` 開頭、恰好一頁（`resolvePostrecordPage`）。集數取自 U1 收據 `tuesday-scorecard-ready.json` 的 `episode`，U1 只產 active 的待製作週三集，資料期末＝週三上架日前一天（`run-weekly-scorecard.mjs` `resolveWindow`），所以收據的集數就是「本週週三那一集」。
- 2026-11-21 唯讀 SQL 查同一資料庫 `createdTime`（UTC 轉台北），最近九個週三集：

| 集數 | 上架（週三） | 節目頁建立時間（台北） | 週二 18:30 時有頁？ | 週三 12:00 前有頁？ |
| --- | --- | --- | --- | --- |
| EP57 | 09/23 | 09/23（三）18:49 | 沒有 | 沒有 |
| EP59 | 09/30 | 09/30（三）19:40 | 沒有 | 沒有 |
| EP61 | 10/07 | 10/07（三）19:21 | 沒有 | 沒有 |
| EP63 | 10/14 | 10/14（三）19:03 | 沒有 | 沒有 |
| EP65 | 10/21 | 10/21（三）17:11 | 沒有 | 沒有 |
| EP67 | 10/28 | 10/28（三）21:06 | 沒有 | 沒有 |
| EP69 | 11/04 | 11/04（三）19:15 | 沒有 | 沒有 |
| EP71 | 11/11 | 11/11（三）16:45 | 沒有 | 沒有 |
| EP73 | 11/18 | 11/18（三）00:49 | 沒有 | 有 |

- repo 內也沒有「週二建頁」的規則：`podcast/cowork-workflow.md:164` 只說同一集同一頁、不另建只有標題的頁；分工改由寫稿端主導後，節目頁由 Claude app 在寫稿時建立。
- 結論：**週二 18:30 頁一定還沒有**；週三 12:00 前有頁的只有 1／9 次。所以照 brief 的「可能還沒有」分支做：週二照跑，找不到頁就記 `result=failed`＋「週三節目頁尚未建立」，同一指令可以之後再跑補寫；不改寫到別集、不自己建頁。實際要能用，需寫稿端先建頁（見最後一節）。

## 程式做什麼

| 檔案 | 作用 |
| --- | --- |
| `podcast/tools/sync-tuesday-scorecard-notion.mjs` | 讀 U1 批次、組區塊、找頁、寫入、讀回、失敗回寫一行；CLI 另有 `--dry-run` 只讀試跑 |
| `podcast/tools/run-tuesday-scorecard-notion.py` | 外層：每次嘗試在 feed-status 記 `STARTED` 與結果（同一個 attempt_id），叫上面那支做事 |

寫進頁底的那一段，從上到下：

1. 開始標記 `〔週二對帳單·程式區塊·開始〕EP75 資料期末 2026-11-24`
2. 標題（heading_2）`週二對帳單（程式自動寫入，資料期末 2026-11-24，未經人工核對）`
3. `九檔：3037 欣興、3711 日月光投控、…`（缺的標「（缺）」）
4. `缺件：無` 或缺件清單
5. 檔案清單：U1 的七個資料檔＋收據共八檔，每檔一行「檔名｜sha256｜bytes」
6. 每檔一個 heading_3 `檔案 <檔名>`，接完整內容的 code block。每段文字不超過 1999 字（不切開 emoji），每個 code block 最多 25 段，每次送 Notion 不超過 100 塊、400KB，超過就分批
7. 結束標記，附整段內容指紋 `content_sha256=…`

「九檔」在 U1 契約裡指九檔股票，不是九個檔案；所以區塊同時列九檔股票名單與八個檔案。

行為：

- **冪等**：頁上已有本程式那段且內容完全相同，就不寫任何東西（`ALREADY_DONE`），只做讀回核對。
- **內容變了只換自己那段**：先把要刪的塊備份到本機 `removed-section-blocks.json`，由下往上刪、開始標記最後刪（中途斷掉會留下「有開始沒結束」，下次可以安全續清），再在頁底追加新的一段。
- **不碰別人**：HTTP 邊界只放行三種動作——讀、在這一頁最底下追加（不准帶 `after` 插隊）、刪除這次判定屬於本程式那段的塊。判定屬於本程式要同時符合：在起訖標記之間、型別是段落／標題／code、沒有子塊、每一塊的建立者都是本程式這把憑證的帳號（`GET /users/me` 取得），而且開始標記寫的是這一集這一週。段裡有別人建的塊（包括從別頁複製來的段）、段是別集別週的、或段後面已有別人的內容（例如逐字稿），一律不替換。
- **和逐字稿互不干擾**：本程式的標題都不含「逐字稿」，所以 JP-58 判斷頁尾狀態時照樣得到 `none`／`unproofread`（測試直接呼叫 JP-58 的 `inspectTranscriptTail` 核過）。順序固定是「app 內容 → 週二對帳單 → 逐字稿」：對帳單週二／週三早上寫，逐字稿上架後才接在最底下。頁上已經有逐字稿而沒有對帳單時，對帳單不插隊（`TRANSCRIPT_ALREADY_ON_PAGE`）。
- **寫後讀回**：整頁重讀，核對前面每一塊的 id 與順序沒變、頁底那段和送出的一模一樣，再把每檔的 code block 拼回來比 sha256。
- **失敗回寫一行**：照本人逐字稿規則，在同一頁最底下追加一個段落「週二對帳單未寫入（EP75 資料期末 2026-11-24）2026-11-24 17:31：<Notion 回的錯誤原文>」，token 一類會遮掉。同一個錯誤再跑一次不重複寫。頁上已有逐字稿時不寫這行（寫了會落在逐字稿後面）；找不到頁時當然也寫不了，只記 feed-status。
- **缺件**（照 JP-53 契約）：缺檔、sha256 與收據不符、收據狀態不是 `TUESDAY_DATA_READY`、收據檔名清單不符、九檔名單缺或多、缺完整 JSON（「CSV 不能單獨當資料齊全」）都列進缺件清單；有的檔照寫，不因缺件整段不寫。沒有收據就不知道是哪一集，不連 Notion，直接記 failed。

## feed-status 選 slot=None＋date，不加 `tue`

- 每次嘗試用 JP-54 `FeedStatus(root, date=<週二日期>, slot=None, episode=<收據集數>)`，phase 用既有的 `upload`，結果記 `WRITTEN`／`REPLACED`／`ALREADY_DONE`，失敗記 `failed`，`error` 是「原因；代碼；錯誤原文」，`missing` 是缺件清單。
- 理由：`validate()` 是每次寫入前對**整本帳**做檢查。若加 `tue`，只要同一本帳還有舊版 `feed-status.py` 在寫（例如開發機 drive-cycle 用的就是同一支模組），它一讀到 `tue` 那筆就整本拒絕（`FEED_STATUS_INVALID_ATTEMPT`），週三／週五的記帳會跟著停。`None` 舊版本來就收，不必改 schema。
- 週三／週五不受影響的證據：讀這份帳的只有 `drive-cycle.py`（記錄、整本附上傳），沒有任何地方依 slot 篩選或計數；測試 `test_wednesday_and_friday_rows_share_the_ledger_unchanged` 把週三、週二、週五三種列寫進同一本帳，舊驗證器照常通過、序號連續。週二列靠 `date` 是週二、`slot` 為 null 區分。

## 先紅後綠與負例

- 修前：`node --test podcast/tools/sync-tuesday-scorecard-notion.test.mjs` 因模組不存在而失敗（`ERR_MODULE_NOT_FOUND`）；Python 測試在外層程式不存在時 `FileNotFoundError`。
- 修後：Node 18 項、Python 8 項全過（含 reviewer 第一輪 minor 修正後補的 3 項）。

| 測試 | 證明什麼 |
| --- | --- |
| 正例 | app 內容逐 byte 不變；頁底那段八檔逐檔拼回 sha256 相同；JP-58 仍判 `none`；只有頁尾追加 |
| 重跑冪等 | 第二次 0 次寫入 |
| 內容變更 | 只刪舊段的塊（刪除清單＝舊段 id）、有備份、新段只有一份 |
| 已有逐字稿段＋app 內容 | 同內容不動；內容變了拒絕、不寫錯誤行、頁面不變；JP-58 判 `unproofread` |
| 已有逐字稿、沒有對帳單 | 不插隊、0 寫入 |
| 超長切段 | 約 56 萬字含中文、引號、反斜線、emoji：每段 ≤1999、不切代理對、多次請求、拼回 sha256 相同 |
| 頁不存在 | `WEDNESDAY_PAGE_NOT_CREATED`＋「週三節目頁尚未建立」、0 寫入、別集頁不動；頁建好後同一指令補寫成功 |
| Notion 回錯 | 頁底寫一行錯誤原文；同錯再跑 `SKIPPED_DUPLICATE`；錯誤行也寫不進去時回 `FAILED`；token 遮掉 |
| 九檔缺件／缺檔／缺 JSON／sha 不符 | 缺件清單照契約列出，現有檔照寫 |
| 沒有收據 | 不連 Notion，記 failed（Python 測試用真的 node CLI 跑這條，不連網） |
| 寫到一半中斷 | 只清自己建的塊後重寫；混進別人的塊就停、0 刪除 |
| 複製來的段／別集別週的段 | 建立者不是本程式帳號就 `SECTION_FOREIGN_BLOCK`、別週就 `SECTION_OTHER_EPISODE`，都 0 刪除 |
| CLI 重用舊結果目錄 | 動 Notion 之前就擋下 |
| 只讀試跑 | 0 寫入 |
| HTTP 邊界 | 刪別人的塊、改塊、帶 `after` 插隊、寫別頁、建頁都被擋 |
| feed-status | 批次目錄名稱不對也記一筆 failed；STARTED 與結果同一 attempt_id；頁不存在記 failed；崩潰也會收尾；週三／週五列共用不受影響；試跑不記帳 |

## 登記與指紋

- `deploy/vm-runtime-manifest.json` 新登記四檔：兩支新程式、它們用到的 `podcast/tools/lib/feed-status.py`，以及 U1 本身 `podcast/tools/prepare-tuesday-scorecard.mjs`（原本沒進 manifest，U1 其他相依早已在）。`deploy/check-runtime-closure.py` 為 `PASS`（無缺件、無未登記、無指紋不符），`--isolated` 只用 manifest 檔案安裝也 `PASS`（474 檔）。
- `podcast/tools/previous-friday-inventory.json` 把兩支新程式與 Python 測試列進 `no_registry_fields`。
- 沒有動 `package.json`（它在 manifest 裡有指紋）；CI 另加一步跑兩個新測試。
- `deploy/install-drive-feed.py` 是開發機 drive-feed 的安裝清單，本票不用它，沒改。

## U3 要接的東西（只寫建議，不寫 unit、不部署）

- 正式機要跑的完整指令（`$REPO` 是正式樹 `/home/chenkuichen/app/jcv-podcast`；兩個資料目錄要在正式樹外，下面是建議路徑）：

```sh
NODE=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node
OUT=/home/chenkuichen/.local/state/jcv-podcast/tuesday-scorecard
cd $REPO/podcast && TZ=Asia/Taipei $NODE tools/prepare-tuesday-scorecard.mjs --episode auto --out-dir $OUT
TZ=Asia/Taipei /usr/bin/python3 tools/run-tuesday-scorecard-notion.py \
  --batch-dir $OUT/$(TZ=Asia/Taipei date +%F) \
  --notion-config /home/chenkuichen/.codex/config.toml \
  --feed-status-root /home/chenkuichen/.local/state/jcv-podcast/tuesday-scorecard-feed \
  --work-root /home/chenkuichen/.local/state/jcv-podcast/tuesday-scorecard-notion-runs \
  --node $NODE
```

  第一次先加 `--dry-run` 只讀試跑，確認找得到頁、計畫是 `append`。補寫輪的 `--batch-dir` 要寫死週二那天的目錄（週三跑時 `date +%F` 會是週三）。
- 憑證名稱（只寫名字）：正式機 `~/.codex/config.toml` 的 `[mcp_servers.notion.env]` `OPENAPI_MCP_HEADERS`（和 JP-58 逐字稿同一把）。外層只把 `HOME`／`PATH`／`LANG`／`TZ` 傳給寫入程式，所以經外層跑時只認 config 這把，不吃環境變數 `NOTION_TOKEN`。U1 沿用正式設定 `.podcast-local.json` 的 workspace，不需新密鑰。正式機這把 Notion 憑證對週三節目頁的寫入權限要另外當次驗證。
- 建議時間：U1 的時間窗是週二 13:30–18:30，建議週二 17:30 跑「U1＋寫 Notion」，18:15 再跑一次寫 Notion；補寫輪週三 08:00、11:30（再晚寫稿端就用不上）。但照上面的建頁時間，不改寫稿端建頁時點的話，這四輪大多會記「週三節目頁尚未建立」。
- timer：建議新開一組週二／週三專用的 service＋timer（不要掛進錄音窗會停的逐字稿 postrecord timer，也不要和 drive-receive 共用）。正式機其他 lane 開跑前會核設定檔與 manifest 的指紋（`PODCAST_VM_CONFIG_SHA256`／`PODCAST_VM_MANIFEST_SHA256`）；本票的外層沒有自己做這個核對，U3 要決定是掛進既有核指紋的入口，還是在外層補上。
- 還要確認：feed-status 根目錄要不要和其他 lane 共用（共用的話本票已證明不會擋週三／週五）。
- 排程不能和逐字稿重疊：JP-58 寫逐字稿分「先檢查、再寫入」兩步，若週二對帳單剛好在兩步之間寫進同一頁，JP-58 那次會因頁尾多了不認得的內容而停（`APPEND_UNKNOWN_TAIL`）。照上面的時程（週三最晚 11:30，逐字稿在上架後才跑）不會撞到，U3 寫排程時要維持這個先後。
- 第一次真寫入後要有人看讀回結果：如果真的 Notion 存 code 內容會改字（例如吃掉檔尾換行），每一輪都會判定內容不同、刪掉重寫、再加一行錯誤；看到 `TUESDAY_READBACK_MISMATCH` 就先停排程。

## 尚未證明

- 真的 Notion API 對大型 code block 的讀回是否逐字保留（例如檔尾換行）：fake 測試只證明程式邏輯；程式在讀回不符時會失敗並寫錯誤行，不會假裝成功。
- 正式機 Notion 憑證對週三節目頁的寫入權限、正式機上的實際寫入與讀回。
- 正式機上 U1 自然產出 11/24 批次（JP-53 已列未證）。
- 寫稿端拿到後實際能用（要先解決建頁時點）。

## 要本人決定的一件事

> 2026-11-21 本人已裁示：改由週二程式自己先建週三那一頁（只有標題）再寫段，見 JP-68 `docs/reviews/jp68-tuesday-precreate-page.md`。下方保留當時的選項作紀錄。

週二 18:30 週三節目頁還沒有，這條路照現在的建頁時點幾乎送不到。選項：

1. **請寫稿端週二 18:00 前先建好週三那一頁**（標題 `EP.NN｜` 開頭，放在「主題與內容」資料庫）：程式不用改，週二就寫得進去。要改的是 Claude app 的流程，交 app 端處理。
2. **接受晚到**：週三頁建好後補寫輪才寫進去；寫稿端那集多半用不上，只當紀錄。
