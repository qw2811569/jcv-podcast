# Notion 候選區與本地採用契約

本輪完成候選資料設計與純函式，未建立 database、未連 connector、未讀寫 Notion，也未接正式 consumer。owner 已選定私人 Drive 資料入口、Notion 候選區及 EP65 同包雙稿；原始裁示見主工作樹同目錄 `OWNER-DECISIONS.md`，檢查與回流依 `PLAN.md §7`。本文件不改 EP64 或現行主筆政策。

## 候選區欄位與狀態

未來由本人首次連線後，建立獨立候選 database；app 的寫入範圍僅候選區，正式節目頁只由既有 podcast 同步程式寫入。以下是待建立的欄位設計，不是已存在 database ID。

| 欄位 | 用途／權威 |
| --- | --- |
| Title | 顯示集號與候選版；不能靠標題搜尋決定要讀哪頁 |
| Episode / Slot | exact `ep65` / `wed`，對照受控 registry |
| Package ID / Revision | 原始 canonical manifest bytes 的 SHA256 / `String(generation)` |
| Manifest SHA256 | 同一份 manifest 原始 bytes SHA；不得重組 JSON 再算 |
| Package Consumable / Dry Run | 從 manifest 取得；`false` / `true` 的乾跑包不能採用 |
| Skill ID / Version / SHA256 | exact Skill 原件版本與 bytes SHA |
| Source SHA256 | 來源清單 path／bytes／SHA 的集合 digest；原件仍須逐檔重算 |
| Candidate Revision / Subject SHA256 | 同一 content-addressed 候選識別；不手填流水號代替 |
| Status | 下列流程狀態的顯示值，不能代替本地 gate |
| Formal Page Reference | 唯讀參照既有正式頁；不是 app 寫入目標 |
| Owner Decision | 本人留言／核可原件的參照，綁 exact candidate revision |
| Readback / Review Reference | 完整 raw snapshot、投影、原文互審與 gate 回執的保留位置 |

顯示狀態建議：`DRAFT` → `SUBMITTED` → `FROZEN` → `CHECKING` → `OWNER_REVIEW` → `PLAN_READY_NOT_APPLIED`。來源缺件為 `BLOCKED_SOURCE`；當版未通過為 `CHANGES_REQUIRED`；兩次讀取不同或 freeze 後變動為 `CONFLICT`；已被新版取代為 `SUPERSEDED`。本輪只計算 `BLOCKED` 或 `PLAN_READY_NOT_APPLIED`，沒有已採用／可錄／已發布狀態。

`DRAFT` 可由 app 改。提交後讀到的原件不可覆蓋，所有修改都另凍結 revision；舊自審、review、owner approval 不繼承。日後 candidate database 的單 writer 管理與正式 `production-tick` lock 分別記錄；不能把 Notion 的 Status 欄位當鎖。

## 原件、投影與兩次讀回

`app-candidate-contract.mjs` 不連網。未來 reader 須先由已核可設定選 exact page ID，再把完整 API bytes 交給純函式。每一次讀取的資料形狀：

```js
{
  page_id, read_started_at, read_completed_at,
  page_before_raw_json, page_after_raw_json,
  children: [{ parent_id, start_cursor: null, raw_json },
             { parent_id, start_cursor: 'returned-next-cursor', raw_json }]
}
```

`page_before_raw_json` 與 `page_after_raw_json` 必須是同次讀取前後的原始 page response JSON，不是重建摘要。`children` 保存每頁 list response 原始字串，依 `next_cursor` 完成每一 parent 的分頁；對每個 `has_children:true` block 遞迴取完。完整性驗證會核 page ID、頁面前後完整物件、時間範圍、cursor 鏈、block parent、唯一 IDs、DFS 順序及全部 nested reads；缺頁、重複頁、孤兒讀取、重複 block、無法展開的 synced block／子頁都拒絕。

再用 `validateNotionDoubleRead([first, second], exactPageId)` 驗兩次不重疊、完整 snapshot 的 page＋block digest 一致。`content_sha256` 綁 page metadata、所有 block 內容、IDs、parent 與順序；`raw_sha256` 另綁原始 response 字串，兩者不混用。Notion 無一致 snapshot 能力的限制仍存在：兩次相同只能證明觀察結果相同，不能證明兩次之間沒有改後又改回。採用計畫要求真正執行前再做完整雙讀，亦不宣稱這能提供 Notion CAS／交易鎖。

本輪提供受限的確定性文字投影 `projectNotionCandidate`，版本 `podcast-notion-candidate-text/1`。正文必須有兩個頂層 `heading_1`，文字依序分別對應 `broadcast-script.md` 與 `title-and-description.md`（兩檔皆必須出現且不得重複）；其餘僅接受文字 paragraph、heading_2/3、list item 與 quote。Nesting 依 DFS 順序保留為文字行，list 使用固定 Markdown prefix，block 間固定兩個換行。正文使用明確的 UTF-8 原始 bytes；不做 NFC／空白折疊，避免吞掉改字。粗體／連結／非文字 rich text／不支援 block 明確拒絕，不默默漏內容。這不是通用 Notion Markdown importer，將來要擴充格式須升投影版、補測並重新簽認。

`freezeAppCandidate` 會驗投影的兩份稿件與送入 bytes 完全一致，再同時綁投影版、Notion content SHA、兩次 raw SHA。app 在 nested block 改一個字、改頁面 metadata 或搬 block 都會使完整 digest 改變；凍結後重讀不同即 `CONFLICT`，只產拒絕結果，不覆蓋 canonical。

## 本地介面與受控 runner 邊界

| Export | 本輪行為 |
| --- | --- |
| `appPackageCandidateIdentity` | 接 `jcv-app-package/1` manifest＋原始 bytes＋package_id，重算來源與 manifest 身分 |
| `validateNotionSnapshot` | 驗一次完整分頁／nested snapshot，回 raw 及 content digest |
| `validateNotionDoubleRead` | 驗兩次讀回一致，拒絕編輯競爭 |
| `projectNotionCandidate` | 將支援的 Notion 文字 block 確定性投影成兩檔 |
| `freezeAppCandidate` | 綁 identity、兩稿 bytes、原始 author、最後修改者與可選 Notion provenance；回 subject SHA＝candidate revision |
| `planAppCandidatePromotion` | 驗同版證據與受控 runtime facts，回採用計畫；永遠 `operations: []` |

檔名白名單只有 `broadcast-script.md`、`title-and-description.md`，每檔最多 2 MiB，拒絕空白稿、無效 UTF-8、NUL 與其他檔名；來源相對路徑拒絕絕對路徑、反斜線與 traversal。來源須重算實際 bytes，不只驗 manifest 自述。

候選 `identity` 由 exporter adapter 產生，包含 episode、slot、package_id、package_revision、manifest_sha256、package_consumable、dry_run、skill、sources。受控 caller 另供 `expected.identity`，不能從待驗候選自己回填。`expected` 同時提供核可 owner ID、registry SHA、canonical base SHA、package consumable 及核可的 exact Notion page ID。

`planAppCandidatePromotion` 要求全部 gate 都有當版原文回執：來源、引用 ledger、固定單元、口吻、字數、事件窗口、估值、所有可播事實／數字、author policy、隔離候選的 recording-ready；另須最後修改者當版自審、跨模型獨立反證及另一 session 第二讀。原文回顯 subject SHA／source SHA／role／verdict／actor ID／provider／session ID，並保留全文、SHA、exit、receipt ID 與完成時間。缺原文、變更原文、只交摘要或換名代簽都拒絕。owner 核可須另綁本人身分、原話 bytes 與 exact revision，不能代替模型自審。

這個模組驗的是回執的資料完整性，**不驗證模型有無真的執行，也不會自行驗算可播數字或證明誰說了那句核可**。未來 runner 必須從既有 launcher、真正 checker stdout 與經認證的 owner 操作取得原件，不接受 app 自產 ACCEPT 表當真實檢查。本輪測試明示 fixture；`sources` 等 gate 退件測試驗拒絕傳遞，不是來源／單位／新數字的語意判斷測試。真實來源漏檔與實際 bytes 漂移由本地函式驗；單位錯誤、虛構新數字仍須真 checker／reviewer 交 REJECT，真實整合驗收未完成。

執行環境 gate 另外要求 registry 同集同 slot 同 SHA、`recording_binding` 明確為 null（缺欄位即未知，不算不存在）、canonical base SHA 沒變、`production-tick` lock 的同集唯一 writer 回執，以及 consumer 支援此 schema／app provenance／author policy 的 implementation SHA。這些欄位不是這個純函式自己取得的 OS／production 證據。真 consumer 必須在同把鎖內重新驗證、保留 canonical 原件及受控 rollback，再執行原有互審與 promote；本輪沒有這項接線。

現行 `podcast-author-policy.mjs` 對正常週三／五仍指向 `claude-code`，未加入 app author。不能複製候選到 staged、假造 launch receipt 或手填 consumer 支援來繞過它。本輪真實包 `consumable:false`，既有 consumer 又沒有 app provenance 接線，因此只能回 `PACKAGE_NOT_CONSUMABLE`／`CONSUMER_UNSUPPORTED`。完整 fixture 的 `PLAN_READY_NOT_APPLIED` 僅用來證明 plan 形狀，不能宣稱現行系統可採用。

真正採用後還須 current research／rundown／draft 重跑 recording-ready，保存 stdout／exit／SHA／時間，再由既有同步程式寫正式 Notion，完整讀回全文與 block 順序；可錄、Notion、圖卡、release 分開回報。單純取得本地 plan 不跨過任何完成線。

## 本輪驗證

```bash
node --test podcast/tools/lib/app-candidate-contract.test.mjs
```

15 個測試通過。包含錯集／舊包／Skill、乾跑不可採用、改一字使舊簽認失效、來源漏檔、原文變更／缺失、自審 actor／第二讀、錄音 binding、registry／canonical／單 writer／consumer、Notion 分頁與 nested 完整性、競爭編輯及投影失配。另驗畸形 intake/null evidence/runtime 回 BLOCKED 而不使 runner 例外退出。全為本地純函式驗證；未執行真模型、正式 check、Notion 操作、部署或 EP65 製作。
