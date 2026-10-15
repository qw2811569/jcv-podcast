**結論**：八輪 ACCEPT 還不夠開工。SPEC 沒有接上一條已生效的本人裁示 R051（本人原話「最晚五點」），反而把交稿時間列成待裁示；preview 也寫「18:00·未批准」。這正好再犯本人最常罵的「重講、失憶」。

## 一、查了哪些、沒拿到哪些

- 環境：`pwd -P`=/home/chenkuichen/app/jcv-podcast，host jcv-code-dev，shared-context PASS rev5。SPEC 與 preview 的 SHA 和 CHARTER 一致。
- MCP：`podcast-runtime-review` ready，generation 2026-10-07T14:05:35Z，fast 模式排除 188 檔。author-job、delivery-job、build-cowork-brief、check-recording-ready 是 metadata_changed，所以改讀 current source；production-notify、select-prior-transcript、script-vs-delivery 是 metadata_match。
- 讀法：先看檔案大小與 metadata，再串流只抽 user 訊息，沒有整檔輸出。暫存檔已刪，repo 沒有寫入。
- 來源代號（時間都是 Asia/Taipei）：
  - PA、PB：`~/.pi/agent/sessions/--home-chenkuichen-app-jcv-podcast--/` 底下 `…01a11628`、`…01a120af`
  - CV：`~/.claude/projects/-home-chenkuichen-app-jcv-podcast/0f9f8cb5…jsonl`
  - X1、X2、X3：`~/.codex/sessions/2026/09/01/…01a05b64`、`09/12/…01a0951c`、`10/04/…01a102a3`
  - OR：`podcast/decisions/owner-rulings.jsonl`
- 分類：PA、PB、CV、X1–X3 是 `direct_user`；OR 是 `recorded_decision`。Claude 的 history.jsonl（P1，659 筆）大多是 Codex 驅動 TUI 的轉述，Pi `jcv-podcast-podcast` 的 3 個 session 與 self-media 的 sdk-cli session 都是 `delegated_brief`，不算本人原話。
- 沒拿到：claude.ai、手機、Claude Desktop Cowork、ChatGPT（沒有工具可讀）。353 個 Codex 子 session、P1 1.5G 的 session 本體沒有逐檔掃。所以這份不代表已讀完全部歷史。

## 二、需求與抱怨（未註明者都是 direct_user）

- **C01 太晚可錄**：X2 09-18 21:12「九點十一分了…怎麼每一集越做越久」；PB L11「今天連假卻到現在才錄音」。程式證據：主筆最早 16:30 才起跑（`run-podcast-author-job.mjs:62-64`），剛好是本人想開錄的時間。
- **C02 時程本人早已定案**：OR L49 R051「最晚五點」（15:30 資料到手、16:30 開錄、最晚 17:00）；CV L6972「三點半就收集好資料開始錄音」。SPEC 全文沒有接這條。
- **C03 週四／六逐字稿沒自動**：PB L11「說好四跟六會排程…也沒實現」；X2 09-30「ep57、58的逐字稿是不是還沒放到notion」。
- **C04 重講、失憶**：CV L9963「我要給你們幾次，才會記得」；X1 09-10「老早就跟你們講過了，為何還會再犯？」
- **C05 規範卡住程式**：PB L11「程式碼寫了一堆結果被一堆規範卡住」；CV L7226「請問安全機制代表我嗎？」
- **C06 只報告不做事**：X2 09-23「怎麼還是只報告不作業」；X2 09-26「145 項測試通過，也太多」。
- **C07 不會用已有能力**：PB L357「其他repo都可以就你這裡不行」。
- **C08 單家公司推論與價值**：X3 10-04「同產業族群與前瞻性這些都要考慮進去」；X2 09-25「到底那一頁有什麼價值」。「一家公司擴成整個族群」只出現在 EP62 reviewer 退稿，屬 `assistant_summary`。
- **C09 上市／上櫃**：沒找到本人講明規則的原話，只有本人改稿時寫的「上市那一千多檔」。口徑規則只在注入的鐵律裡（`delegated_brief`），算本輪已知，不算證實。
- **C10 週三骨架**：OR L16 R017（一字定調週三固定、週五不用）；X2 09-30「本週族群綁居然沒有講」。
- **C11 前集回看**：OR L44 R046「是要看上一集與上上一集」。但程式只呼叫 `--latest-before`，只挑一集（author-job:328；script-vs-delivery.py:7），疑似沒接上。
- **C12 週三課綱與週五**：X1 09-02「而不是每週三要重撈或者失憶」；X1 09-06「要維持對下週的埋伏股那四象限的預測」。
- **C13 交易真值**：CV L6639「持倉昨天買了雙鴻」。
- **C14／C15 主筆與雙審**：OR L51 R053「週三跟週五你主筆，codex互審」；OR L48 R050 全稿雙審。但有張力：R062「你自審就好，這樣速度快」（只限 EP62）。
- **C16 Notion 唯一版**：OR L50 R052；`cowork-workflow.md:158`。
- **C17 公開與研究分線**：找不到本人原話，是 SPEC 自己的設計。它和 X2 09-30「跟claude一起審核逐字稿的錯字」（本人要逐字稿上 Notion）有衝突。
- **C18 口吻、圖卡、短影音**：X2 09-25「很ai的口吻，不要我每次都要檢查」；X1 09-06「ep52照理來說會有兩份圖卡」。
- **C19 費用**：PB L11「不想要額外花api的錢」。
- **C20 連假**：CV L6781「到現在還沒有配套措施」。
- **C21 已發布的事實**：CV L7226「我提了五次我已經發圖卡」。
- **C22 本人的操作端**：PA L503「不需要再用vscode呼叫你們三個」；PA L537「我對程式碼一竅不通」。

## 三、介面審查（只讀 code，原生頁我沒點過）

- **U1 期限**：preview 寫 18:00，又把「固定交稿期限」列為待批准；SPEC §4／§10 同樣問題。三處都和 R051 衝突。
- **U2 已發布事實**：沒有登記「圖卡已發／IG 已上」的地方。EP60 事故就是卡在這裡。應該用 `public-release-context.py`／RSS 自己查，不去問本人。
- **U3 交易表單**：只有「標的／動作」兩欄，缺股數、價格、日期、截點。而 SPEC 首版的交易入口是 CLI，本人不會用 CLI，所以 preview 等於暗示了一個不存在的入口。
- **U4 新鮮度**：首頁沒有 observed_at、輸入版本、stale、due_at，五條線也沒有時間和連結。
- **U5 例外狀態**：沒有「本人放行但不是雙簽」（R062 那種）、休市改期、訂閱額度用完的畫面。
- **U6 錄後**：只顯示一集，沒反映 R046 要回看兩集。
- **U7 誰把 DEMO 變正式版**：沒有任何工單承接 UI。我的建議是首波不做 web app，本人端用 Telegram 推播（R054 已定），加 Notion 唯讀狀態頁。不能說共同 UI 已簽。
- **U8 通知標錯**：preflight／deadline 的通知仍被標成「圖卡」（`production-notify.mjs:291-292`），本人該回答的交易問題會被包成「圖卡卡關」。

## 四、D0 開工門檻與監督

**開工門檻**（全部做到才開工）：
1. 覆蓋矩陣把 C01–C22 和 OR 裡所有 current 裁示逐列對齊，不能留「沒有程式接、或和 SPEC 衝突」卻沒有處置的列。
2. 用增補檔（不改原 SPEC）接上 R051／R046／R053／R054，加入 R062 例外狀態，然後重簽同一個 SHA。
3. SPEC 寫的「P3 owner」沒有指名。建議：Codex 當工程主責；Claude 負責內容需求矩陣與跨模型複審；Pi 沒有 shell，只能做唯讀語意複核，不能被派去「驗證測試」。
4. 每批工單都附 write allowlist、負例、自然驗收證據、回滾方式。

**矩陣欄位**：ID｜原話或決議｜出處與分類｜集型／lane｜現行 authority｜producer／consumer｜阻擋線｜現況與 source 行、MCP freshness｜工單｜負例｜自然驗收｜owner｜是否需本人裁示｜簽收 SHA。

**只需本人回答三件事**（R050／R051／R052／R053／R054／R056／R060／R046 不再問）：
- (a) 正式部署授權；
- (b) 到 17:00 仍不能錄時怎麼處理（R051 原文寫明這點本人還沒裁示）；
- (c) 工程卡點通知誰、本人交易要從哪裡回覆，順便確認 AI 互審過的 ASR 能不能上 Notion。

**自然監督**：由非實作方對同一個 SHA 實跑驗收；本人每天只收一則 Telegram（能不能錄、卡在哪、誰接手）。停工條件：任何一條 current 裁示退化、寫到 allowlist 以外、只交文件卻沒有程式接、重問已定事項。

**反駁「八輪 ACCEPT 已夠」**：八輪審的是 SPEC 自己前後一致，沒有拿本人裁示表和過往對話比對。證據：R051 漏接還被重問、R046 只接一集、R053／R054 完全沒提、P3 owner 沒指名、Pi 沒有 shell 卻被派測試。而且 Pi 和 Codex 是同一模型側，不算三個獨立模型簽字。

## 五、我仍不接受的風險

- 照 SPEC §10 去問本人幾點交稿，就是再犯 C04。
- 首波只承諾錄後那條鏈。主筆 16:30 才起跑這件事沒改之前，R051 的時程在結構上做不到。
- 工程通知如果沒有真人或真 session 承接，就只是「送出」，沒人接手。
- 歷史沒掃完（Cowork、claude.ai 都缺），矩陣仍可能漏項。
