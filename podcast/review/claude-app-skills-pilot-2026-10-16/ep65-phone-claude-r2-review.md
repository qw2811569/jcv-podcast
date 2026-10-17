# EP65 手機 C2（EP64 練習頁）第二輪複審（Claude，唯讀）

時間：2026-10-18(Sun) 02:12 +0800｜host `jcv-code-dev`｜shared-context revision 68 PASS（state SHA `bfb83cd1…e06`）。
範圍：只審要升級的歷史 EP64 練習頁 C2。沒有改 code、沒有派工、沒有連網、沒有 SSH／systemd、沒有部署。C1 候選頁不在這輪：F5、缺 backend、nginx 都維持 PARTIAL，不算 ready。
這是程式複審，不是本人驗收，也不是內容正式簽字。

## 結論

本人在手機沙盒的三個要求，這輪都 **ACCEPT**：

| 本人原話 | 判定 | 實測依據 |
|---|---|---|
| 「選擇這份稿進行練習」看不懂按鈕在做什麼 | **ACCEPT** | 按鈕改成「正在編輯這份稿／編輯這份稿」。12 張都不能重出時，「選定這版」和「本人確認」會反灰，旁邊直接寫原因；檢查被擋下時也講白話 |
| 按「目前編輯這份練習稿」也不能真的編輯 | **ACCEPT** | 按下後畫面捲到第 2 區，游標停在第 1 段的編輯框（`paragraph-0`）。按這顆不會送出任何東西，也不會替本人選定 |
| 圖卡有三份，怎麼只看到一份 | **ACCEPT** | 3 個系列、12 張卡都看得到；第 5 區下拉 12 個選項都可以選來看原因，重繪鍵仍然反灰 |

整體限制照舊，這輪沒有假裝解決：

- 12 張卡在這版都**不能安全重繪**，所以練習檢查一定回 409，練習選定也做不了。這是伺服器 gate 擋的，介面只是講清楚原因。
- 正式 gate 沒過：12 張卡全部 `formal:false`、`renderable:false`，原退件理由都還在。
- EP65 另一條線（C1）沒接上。

## 實讀 source SHA

source 固定在 `/home/chenkuichen/app/jcv-agent-bridge.worktrees/ep65-phone-integrated-20261018`，HEAD `af414ea63584a9f70b89ede51256c8d376288b5b`（02:07:25 commit）。工作樹除了 `node_modules` 之外是乾淨的。沒有讀舊 C2 tree 來判定。

| 檔 | SHA256 | 跟 R1 比 |
|---|---|---|
| server/podcast-sandbox.mjs | `025360a90ade462b1fbc6628a85946db8b59618c0243548e9c04d080e92abc91` | 相同（正文 store／CAS／server 沒動） |
| server/podcast-sandbox-routes.mjs | `5ffb1d4e4988eb91fbd0316e49b09a55e6344e0fcc22177e8b7b0abe23566ea9` | 不同。這是合入 C1 flow dispatch 造成的，`af414ea` 沒有動這個檔 |
| dashboard/podcast-sandbox.html | `713d61a97adfa9e5788e326231e3c94324bfa2f20da18ad552157a2f63d60bc7` | 改（header 收進 details、加上 `#selection-reason`） |
| dashboard/podcast-sandbox.js | `b123a2ad5d66b67ddf853b600d5f10d438ee2a78fa616a5d2b5a30c28725dea5` | 改（下面逐項說明） |
| dashboard/podcast-sandbox.css | `52d7c917d2bed4deae7e81eb2000fbe0fac82864f1e473a53eabf88c1e3a6784` | 相同 |
| tests/agent-bridge/podcast-sandbox-c2.test.mjs | `032063783086658be7d1f7ce36df61bdc577834f9360f04cfce8e09a855dfa36` | 加了 3 項 `phone review:` |
| tests/agent-bridge/podcast-sandbox-c2-body.test.mjs | `285cf32b8b429a30b5475d17f526a88f062e33b9b9af57ec68ba139a277af302` | 相同 |
| tests/agent-bridge/podcast-phone-language.test.mjs | `ab9c00eb6a6d1b96b546c0d696f40def2633fdb89658c0fa86a89c9ebe3be029` | 這輪才併進 CI 清單 |
| .github/workflows/p2-ci.yml | `856abfc2f2f49af8fd6d0d2a280beafcefe08f01196840b12efc0e8f638a678f` | 多一行 language test |

## 我實際跑過的東西

- `npx vitest run tests/agent-bridge/podcast-sandbox-c2.test.mjs -t 'phone review:'`：**3 passed／33 skipped**。
- `npx vitest run` 跑 language、c2、c2-body 三檔：**53/53 PASS**。
- 全套 4000 項沒跑，照指示沿用主責既有結果。
- RED 紀錄：`ep65-phone-ux-r2-red.log` 裡三項 `phone review:` 在修之前全部是 `×`，確認先紅後綠。
- **獨立 320px 探針**：拿 R1 那支探針，只把 source 路徑和按鈕文字換掉，存成 `ep65-phone-claude-r2-probe.mjs`（SHA `9902951409bc02fe1c51ca4f33bbf75020fae3c0b814c02a020932e0aff0e910`）。因為「選定這版」現在本來就該反灰，所以把原本「點選定」那一步改成讀取反灰狀態。Chromium 320×780，跑在 `web-feedback-inputs` 的暫存複本上，跑完暫存已刪。結果：

  | 項目 | R1 | R2 |
  |---|---|---|
  | header 高度 | 8,883px（main 起點） | 348px |
  | 第一個可編輯段落 y | ≈23,979px | 1,906.56px |
  | 按「正在編輯這份稿」 | 焦點停在 BUTTON，畫面不動 | 捲到 y=1,253（第 2 區），焦點在 `paragraph-0` |
  | 在第 2 段尾插入一段後的差異 | 58 項 | 1 項：「新增：目前段 3」 |
  | 第 5 區下拉 | `value=""`，顯示「沒有匹配卡」（原因講錯） | 有選中第 1 張，12 個選項 0 個反灰，重繪鍵反灰 |
  | 選定／確認 | 可以按，按了 409 | 反灰，`#selection-reason` 寫明原因 |
  | 檢查 409 的訊息 | 原文加「CAS／網路」通用說明 | 「伺服器未通過新圖完整性或原圖對應檢查，這次操作被擋下，不能選定…」，錯誤原文收在 details 裡 |
  | 水平捲動 | 無 | 無 |
  | 系列／卡 | 3／12 | 3／12，第 4 區有 12 篇 |

- 原始資料：`web-feedback-inputs/manifest.json` 的 SHA 還是 `38391d04…`（跟 R1 同）。探針前後各核一次，95 檔逐檔對 manifest，**0 檔不符**。manifest 裡 12 張卡全部 `formal:false`、`renderable:false`，沒有被改成已簽字。
- 主責 replay `feedback-phone-replay.json` 記的 `sourceManifestSha256 98c101…` 不是 `manifest.json` 檔案本身的 SHA，我也沒辦法從 canonical JSON 或檔案清單重算出這個值。我是直接核 95 檔，所以不影響判定。但主責交接時要寫清楚這個 SHA 是怎麼算出來的。

## 逐項核對 F1～F4

- **F1 ACCEPT**：`switchCandidate`（js 約 L362-368）。如果按的是目前那份，就只呼叫 `focusEditor()` 然後 return：不重畫、不清掉未存的字、不送 POST、不選定。換到另一份稿時，保留原本的「未存先確認」流程，之後也會 focus 編輯框。單測鎖住「`activeElement` 是第一個 textarea」和「`posts` 長度 0」。
- **F2 ACCEPT**：header 的 `#blockers` 改成 `<details>`，13 條 gaps 加上來源說明都還在 DOM 裡，展開就能完整看到。兩份全文改用 `details('展開唯讀全文（完整原文）', item.draft)`，預設收合，內容是完整的 `pre`，沒有截斷。
- **F3 ACCEPT**：
  - `noSafeRender()` 只用來決定畫面怎麼顯示，伺服器的 gate 沒動。
  - 下拉選項只有在「全部都不能重繪」時才全部打開；`render.disabled` 仍然跟著 `renderReason` 走，所以打開選項也不會讓重繪鍵變能按。
  - 「執行練習檢查」刻意留著能按，真的會 POST，伺服器照 `verifiedOutputs` 回 409。這是功能限制，不是假成功。
  - `prerequisiteExplanation` 只在收到 4xx 而且訊息符合 render／linkage／checks 時，才換成白話說明。CAS 過期或網路失敗還是走原本保守的那段說明，不會被錯講成前置條件沒過。
- **F4 ACCEPT**：先對齊開頭相同的段落、再對齊結尾相同的段落，只比中間不同的那塊；只做線性掃描，沒有 n×m 的大矩陣。插入一段時只會顯示 1 項「新增」。

## 剩下的反例（不擋這輪 ACCEPT，但本人實測可能卡住；最多 3 個）

1. **圖卡還是在很下面（P2）**：第 2 區有 59 段編輯框，高 19,085px，所以第 4 區「查看全部封存圖卡」從 y=20,981 開始，第 5 區從 y=32,437 開始。在 780px 高的手機上，大約要滑 27 個螢幕高才看得到卡。頁面沒有跳段連結，本人如果只滑一點點，可能又會以為「圖卡只有一份或不見了」。建議下一輪在 header 下面加 4 個錨點連結（看稿／改稿／看卡／檢查），純導覽，不動任何 gate。
2. **在最後一段後面加字，會多出一筆看起來一模一樣的「修改」（P3）**：兩份原稿結尾都是 `下禮拜三見。\n`，最後多一個換行。主責自己的 `feedback-phone-diff-320.png` 就出現「修改：原段 59 → 目前段 59」，可是前後兩段肉眼看一字不差，下面才是真正的「新增：目前段 60」。原因我推測是最後那個換行被吃掉或移位（我只核到兩份原稿最後一個 byte 是 `\n`，沒有逐 byte 比對 replay 存下的版本）。頁面雖然有「空白行有修改…完整前後稿如下」的提示，本人還是會問「我改了第 59 段哪裡？」。建議比較時忽略段尾的空白差異，或在這一項旁邊標「只有段尾換行不同」。
3. **檢查被擋下的白話說明，叫本人做一件做不到的事（P3）**：在 12 張都不能重出的情況下按「執行練習檢查」，畫面寫「請先核對圖卡與目前版本」。可是本人怎麼核對都解不開，因為擋住的原因是這版沒有任何一張卡能安全重出。上方 `#selection-reason` 已經講對了，只是兩段話方向不一致。建議 `noSafeRender()` 為真時，409 的說明直接引用 `NO_SAFE_RENDER`，例如「這是已知限制，不是你操作錯」。

## 保留限制（不因這輪 ACCEPT 而解除）

- 沒有安全重繪入口：12 張都 `renderable:false`，所以練習檢查必定 409、練習選定做不了。介面誠實顯示這件事，**不是**檢查或圖卡 PASS。
- 正式 gate 沒過：12 張 `formal:false`，原退件理由保留，沒有被洗成已簽字。這頁也不會同步 Notion、不會發布、不會標記錄音完成。
- EP65 另一條線（C1 候選頁、D backend、staging nginx 的 `/podcast-flow` 放行和 300 秒逾時）沒接，這輪也沒審，維持 PARTIAL。
- R1 缺項 4～7（snapshot 每存一次就變大、少了 3 行不變量註解、段落不能刪成空白、readBody 上限 256KiB）這輪沒動，仍然有效。
- 主責 replay 和我的探針都只跑在暫存複本上，不算本人驗收。本人要在 staging 沙盒親手試過才算數。
