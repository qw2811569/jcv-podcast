SUBJECT_SHA256=c5a388c1e47c83dcc2e786561d3ae4faf1c7452663b41d769b37f2f3d6b9a223（實算相符；shared-context check PASS rev5；host jcv-code-dev）

VERDICT=REVISE（只審設計，不是部署驗收）

主架構方向對：正式 VM 單一 writer、訂閱 CLI、離線 ASR、release 隔離。但有兩個 P0 違反現有程式契約。照現在的規格做，週四／六 runner 會毀掉已選定的實錄，T−1 預寫一跑就會卡住當天的錄音日流程。

## P0／P1 重大未解項

**P0-A（§5.2 第3、8項；R03）：沒有版本化的輸出位置**
- 缺陷：`build-transcript.mjs:432-437,484-486` 每次都直接覆寫 `ep<N>/ep<N>-逐字稿.md`、timing 和 receipt，沒有輸出目錄參數。authority 候選只認集資料夾第一層（`transcript-tiers.mjs:27`、`transcript-authority.mjs:122`），receipt 也只有一份（`:58`）。
- 後果：已選定之後只要重跑（換音檔、改 `asr-fixes.json` 任一集、改 builder），原本被選定的檔案就被蓋掉。`readTranscriptAuthority` 會丟出 `SELECTED_DRIFT`（`:170`），下一集 brief 就判紅（`build-cowork-brief.mjs:707-713`），而且原本那份已經不在磁碟上了。
- 另一個坑：selection 的欄位是封閉集合（`:111`，用 `sameKeys` 比對）。直接加 producer／run identity 欄位，連 EP61 現有的選定紀錄都會讀不過。
- 可直接寫入的段落：「該集 authority pointer 存在時，R03 對該集只准跑 builder `--check`。新音檔或新模型的產物一律寫到 `data/transcript-jobs/<ep>/v<k>/`，不進集資料夾第一層，也不成為候選，直到 rebind 工單（g2 選擇收據＋consumer 接受子目錄）完成。ASR identity＝ep＋audio SHA＋engine／model／transcribe 參數；builder 程式或修正表改動屬於 rebuild，不算新 ASR job，選定後也不准回寫。身份欄位走 selection schema v2，v1 照舊可讀。」
- 負例驗收：pointer 已存在時換音檔或改修正表，集資料夾第一層寫入次數＝0，authority 仍讀得過。

**P0-B（§4；R04）：「T−1 preparation phase」接不上現有契約**
- 缺陷一：author 只在播出日當天跑（`run-podcast-author-job.mjs:443`），`formal-vm-runtime` 分支 624412f 的時窗也還是 16:30／18:30。
- 缺陷二：`source-freeze.json` 只能寫一次，之後 brief SHA 一變就回 `AUTHOR_SOURCE_FREEZE_DRIFT`（`:676`）。EP≥53 和週五走 preclose 時，brief 必須有 postclose-delta，缺檔直接判紅（`build-cowork-brief.mjs:875`）。所以 T−1 要嘛建不出 brief，要嘛提早凍結、擋死錄音日的差分。
- 缺陷三：週五事件裁決升格成 canonical 之後只能寫一次，要改只能人工刪檔（`promote-friday-events.mjs:180-193`）。
- 替代段落：「T−1 只產出 `ep<N>/cowork/prep/` 的研究預備包＋receipt（綁 preclose、前集 authority、截點），**不寫** source-freeze、method snapshot、事件裁決，也不寫任何播出日當天的行情句。錄音日的 research brief 把預備包當成有 SHA 的宣告輸入；預備包綁的來源跟當天不一樣時就標 stale，忽略它，不判錯。R059 只在投影 READY 時才進 brief（`:1813`）；週五事件只在收盤後的 writing prepare 才升格。」
- 負例驗收：T−1 跑完，`source-freeze.json` 不存在；錄音日 delta 就緒後可以正常凍結。

**P1-C（§4）：開始時間仍被時窗卡住**
「來源就緒後 90 分鐘」預設 author 一就緒就開跑，但目前時窗是開始門檻，加上每窗只准一次修訂（`SAME_WINDOW_REVISION_LIMIT=1`），EP62 白等了 44 分鐘。修法：時窗改成截止點，來源就緒後的下一個 tick 就開跑；修訂上限改成每集總數，總數不增加。負例：15:10 就緒，不准等到 16:30 才開始。

**P1-D（§3 圖、§5.2）：研究線與公開線拆開（Pi 第1題）**
拆成兩條狀態機：`research_authority`（到 AUTHORITY_SELECTED 為止）和 `public_transcript`（NOT_REQUESTED 預設／PENDING_REVIEW／SYNCED／READBACK_VERIFIED）。圖改成「選定 → 下集 brief」，Notion 另外分支出去。

**P1-E（§8）：首波承諾要分開寫（Pi 第4題）**
R08 拆成兩段：R08a＝錄後鏈＋窗口內 0 次 `SOURCE_CHANGED`＋通知；R08b＝T−1＋整集不靠聊天。成功定義第1條只能在 R08b 宣稱。

**P1-F（§0 第1條、§7）：持倉回覆和值班責任（Pi 第6題）**
現在只能發通知、收不到回覆，所以持倉確認必經聊天，跟「沒有開發聊天」的成功定義直接衝突。二選一：
- 首波照實寫「持倉回覆經 Code 轉錄，在 R08 算一次人工介入」；
- 或 R09 做 Telegram 回覆：綁問題 id、ep 和 nonce，程式只寫 answer receipt。

我建議先用前者。另外，工程升級要有 outbox，狀態走 OPEN→DELIVERED→ACKED→RESOLVED；到期還沒 ACKED 就重送，並把摘要給本人。

**P1-G（§2.2）：額外付費改成三態（Pi 第5題）**
`billing_guard` 分三態：VERIFIED_OFF、OWNER_ATTESTED（附讀回路徑和日期）、UNKNOWN。UNKNOWN 就零模型呼叫並通知。拒收清單要列明：`ANTHROPIC_API_KEY`／`ANTHROPIC_AUTH_TOKEN`／`ANTHROPIC_BASE_URL`／`CLAUDE_CODE_USE_BEDROCK`／`CLAUDE_CODE_USE_VERTEX`／各層 settings 的 `apiKeyHelper`。Codex 端的設定名以官方當版文件為準，我沒逐項核過。本輪 review session 沒有機械防護，要照實寫。

**P1-H（§10）：參數和架構分開（Pi 第7、8題）**
時刻、重試間隔、SLA 分鐘數當成設定預設值，本人之後改值不影響設計成立。P0-A、P0-B、P1-C 是實作缺口，不能歸成「待本人批准」。最終交付要在對話內附摘要，不能只交 README。

## Concede／Refute

- **Concede Codex**（最強反證：已有來源凍結與 guard，不該重寫）：成立，而且比 Codex 當時講的更硬。凍結只能寫一次（`:676`），所以 T−1 不能靠「把凍結提早」做到。我第一輪提的「T−1 21:00 用 preclose brief 跑 research」**撤回**：照現行程式，它不是判紅，就是凍死錄音日的差分。
- **Refute Codex**：「事件 canonical 已升格要受控 revision」不該排進首波。升格只能寫一次（`:191`），最小的解法是禁止收盤前升格；revision 另開工單。
- **Concede Pi 第2、3題**：source 證實，而且比 Pi 寫的更嚴重，會毀掉已選定的檔案（`:432`）。
- **部分 Refute Pi 第7題**：時刻值可以留給本人定，不擋設計被接受；但觸發模型（時窗還是就緒）是架構問題，不能列入待批。

## 自己第一輪主張的狀態

已解決：
- release 隔離（R07）
- 通知標錯成「圖卡」（R01）
- Mac 不當即時備援（只列替代方案）

撤回：
- 「程式成為唯一權威」：改採投影，不覆蓋本人裁示
- ASR 重試 3 次：接受首次加一次重試，共 2 次

未解決：
- T−1 契約（P0-B）
- 逐字稿版本（P0-A）
- 時窗空等（P1-C）
- 回覆管道（P1-F）
- 選定者身份：已列 R03，但需要 schema v2，併入 P0-A

## MCP 使用證據

- project `podcast-runtime-review`，generation 2026-10-07T14:05:35Z，fast 模式。`index_status`：8127 nodes，188 檔未索引。
- `search_graph`：transcript-authority 30 個符號、build-transcript。
- `trace_path`：
  - `selectTranscript` both：21 callees／1 caller（CLI）
  - `listTranscriptCandidates` both：5 callers
  - `readTranscriptAuthority` inbound：5 callers，含 brief 的 `episodeActualTranscript`、`resolvePriorActualTranscript`
- `check_index_coverage`（9 個路徑）：author、build-cowork-brief 是 `metadata_changed`，改讀當版 source；其他是 `metadata_match`，引用的行號仍逐一讀過 source。
- 沒有刷新 index。用 `git show` 唯讀看了 formal 分支，沒有切分支。
- 沒讀 `wednesday-market-projection.mjs`、`post-transcript-voice.mjs`（不在允許清單內）。builder 尾端 voice 副作用要列進 R03 的寫入清單。
