# EP55 研究與寫稿協作紀錄

## 2026-09-16(Wed) Codex 例外接手與來源阻擋

本輪因 Cowork VM 不可用，由 Codex 代行主筆。故障依本人本次交辦：Cowork 隔離 Linux 的 device_bash 回 Workspace unavailable，重開 App 無效；Codex 未自行宣稱複驗 Cowork VM。此為本輪例外，不更改長期分工。

2026-09-16(Wed) 17:29:22 CST 在本機以 exact ep55 取得 writer guard；取得後唯讀確認 registry active_episode=ep55、air_date=2026-09-16、slot_type=wed、status=in_production，與交辦一致。

讀取 workflow、editorial-method、42筆 owner-rulings（含 R043/R044）後，讀根詞庫、回看規範、voice-profile 與本輪 brief 的 source_policy。來源檢查未通過，因此沒有開始研究寫作，也未執行 research prepare／重抓行情／修改已綁來源。

### 實際阻擋與定位

`node tools/run-cowork-handoff.mjs --episode ep55 --phase writing --mode status` 在 `2026-09-16T09:29:33.066Z` 回 `INPUT_BLOCKED`、next_action 為「回報來源驗證錯誤；保留原料，交程式修復」。

`node tools/check-cowork-brief.mjs --episode ep55 --phase research --check` 兩次均 exit 1：

```text
COWORK_BRIEF_BLOCKED forbidden path baseline bytes 漂移 path=ep55/deliverables.json baseline=667 current=665
COWORK_BRIEF_BLOCKED forbidden path baseline SHA 漂移 path=ep55/deliverables.json
COWORK_BRIEF_BLOCKED guardrails 與 current registry／canonical brief contract 不一致
```

2026-09-16T09:30:09.927Z 另逐筆唯讀重算 required_inputs：114份，SHA／bytes 不符清單為空。阻擋是受保護 canonical manifest 的 baseline 漂移，並非114份研究原料損毀。

- research brief 修改時間：2026-09-16(Wed) 17:16:59 CST。
- deliverables.json 修改時間：2026-09-16(Wed) 17:27:13 CST。
- 目前665 bytes，SHA `01c5e058f83b4b3369133d50fa16655565841201f95d13ffe0d832cdc8c221fe`。
- 在記憶體中（沒有寫回）將唯一檔名 `EP55-每週對帳單-2026-09-15.jpg` 換回 `EP55-每週對帳單-{window_end}.jpg`，得到667 bytes、SHA `d33659761f199eaaf8dbc264b7cc9ba5943872aa0a0220e870e24a698edfeb1b`，與 brief 的 forbidden_path_baseline 完全一致。
- 因此可精確定位為對帳單圖片路徑由 placeholder 改成真日期。圖卡工作 `data/card-jobs/ep55/latest.json` 顯示17:22:33啟動且允許必要manifest更新；這與時間相符，但本紀錄不僅憑mtime就指定是哪個程序寫入。

### 權限邊界及恢復方案

本人本輪明定不改 canonical、不改已凍結來源、原料只從已驗 brief 讀。故不擅自還原 deliverables，不更新 brief baseline，也不繞過 checker。先保留現況，請本人核准 Code 窄修交接契約：在確認圖卡manifest已穩定後，保留全部114份輸入及SHA，只對帳合法的manifest變更並重新驗證。長期圖卡可寫manifest與研究凍結baseline的衝突另列工程修復，不冒充本輪已修。

### 分項狀態

1. 來源 check：BLOCKED；114份原料各自hash吻合，但整體brief未通過。
2. 自審稿：未產出；未達 SELF_REVIEWED_DRAFT，無 cowork-self-review 區塊。
3. 互審：未進入稿件互審。
4. Notion：待同步，本輪未寫入。
5. 週三 Artifact：pending；來源驗證未過，未更新原生Artifact，也未因舊complete判NOOP。
6. 錄音：未達可錄；未跑writing prepare/check或recording-ready。

結束前僅釋放本輪取得的guard；釋放結果另附於下。

## 2026-09-16(Wed) 錄音急件恢復（取代上節當時的未完成狀態）

前輪 guard 已於17:30:53 CST正常釋放。本輪17:34:31 CST取得新guard，token僅供本輪控制，不搶占其他session。本人催辦授權後，Code只修brief.research.json的deliverables.json baseline兩欄（667→665 bytes，SHA改為已確認的日期檔名版）；114份原料、canonical manifest、registry與raw均未改。重新check實際回 `COWORK_BRIEF_PASS ep55 phase=research inputs=114`。這是manifest合法檔名變更的窄修，非重抓或重建市場資料。

本輪因 Cowork VM 不可用，由 Codex 代行主筆；Claude Code另派唯讀反證，長期分工不改。研究包已通過 `COWORK_STAGED_PASS ep55 phase=research` 與 `COWORK_HANDOFF_CHECK_PASS ep55 phase=research steps=1`。

### 17:57 CST 收尾狀態（以本節為最新，不沿用前文BLOCKED）

1. 來源／研究：research brief 114份通過；加上本人授權Apple查證、無交易直接補件後研究包重驗通過，writing brief綁115份。
2. 自審：`COWORK_STAGED_PASS ep55 phase=writing`、`COWORK_HANDOFF_CHECK_PASS ep55 phase=writing steps=1`；17:57:51 CST狀態為 `SELF_REVIEWED_DRAFT`，errors=[]。口播bold/破折號/禁詞皆0；口吻密度22.5/萬僅review，不是品質得分。
3. 互審：真Claude Code Sonnet兩輪。第一輪核對大盤、對帳、ABF財報；第二輪承認漏讀本人交易確認，收斂反證並檢查Apple四條論證界線，未見重大未解事實問題。第二輪原件位於podcast根目錄 `.tmp/ep55-recording-rescue/claude-final-review.md`；其script/title/research SHA與當版一致。這是實際人工互審，不冒充delivery-job契約已完成。
4. Notion：已新建EP55正式資料庫頁並同步標題、敘述、整稿。17:56:42 CST live readback 96 blocks、has_more=false，逐block類型/順序/文字與本輪來源完全相同；另讀回名稱與集數55。網址 https://app.notion.com/p/EP-55-3dd41c315276818e932bd07af3064940 。只放讀者稿與描述，沒有生產註記。收據見cowork/notion-readback-receipt.json；頁狀態草稿。
5. 週三Artifact：原生TTY Claude實際read成功，同ID、Only you，平台回版本1788948962-40a6；本輪未publish，也未核對EP55全文及來源hash，故 `pending native artifact update`，NOOP不成立。Claude初稿receipt曾把本機Mac時鐘誤稱Cowork VM、以版本較新推測由Codex更新，兩項均不採信且已交回更正；本輪Codex沒有publish。不能拿這份讀回當EP55已更新，也不能把其餘平台能力說成不存在。此項不阻擋錄音，但必須獨立補交。
6. 正式可錄gate：17:57實跑 `node tools/check-recording-ready.mjs ep55` 仍BLOCKED，原因是canonical audience-brief/research/rundown/draft及四份研究論辯文件尚未adopt、industry-map authoring/lint未過；本輪遵守不改canonical的代筆邊界，沒有繞過或假造。本文staged自審與Notion已交，不等於正式recording-ready。後續由Code既有接稿流程處理，勿再重寫稿或要求本人重複交易確認。

收尾已正常釋放本輪token `e9000de1-b8f8-4b5c-980b-b3f03fc94af7`，實際回 `COWORK_SESSION_GUARD_RELEASED ep55`；reconciliation `revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT`。沒有搶占或釋放他人鎖。此段僅補記release輸出，不改三份已簽稿件。

### 本人交易事實補件

本人本輪直接回覆詢問「9/14–9/16有買進、賣出或加減碼嗎」：**這週沒有新交易**。收到後17:38 CST後記錄；訊息未附精確送出秒數，故不虛構其時間。以此補充本輪口播，凍結holdings-source.md維持不動。未確認的股數與損益不自行補。

### 步驟5a：寫稿前稿錄回看

實跑 `python3 tools/script-vs-delivery.py --latest-before ep55`，實際比對EP54，稿5997字、實錄6671字（111%）。
開場判為生活開場，只記本節，不決定EP55寫法；EP55仍用固定招呼語直接進主命題。
稿上有／實錄比對不到72段，实錄新增候選88段；它們是機械候選，不當作本人拒唸與新詞核可。
數字形式不符6項含年份與集號，中文轉寫也會影響，不宣稱唸錯；本次降低反覆方法宣告，補上數據到判斷的自然解釋。
本次計數與過往演算法不同，不混排排名、不宣稱口吻改善；等EP55真實錄音再用同版工具比較。

### 本輪新增盤前閒聊與整稿自審

2026-09-16(Wed) 本人追加蘋果Siri、Freeform/Miro、Notes議題，明示要求查證。Code查Apple官方公告與支援文件、Miro官方及SEC公告後，附入staged/research-pack.md，重新writing prepare綁115份輸入，未動原114份市場原料。新增研究不是私自替換凍結市場資料。Markdown限定為匯入/匯出；筆記互連不推定自動反向連結；Miro成長不能證明Freeform毫無影響，也無因果證據可說它遭Apple打垮。雲端AI區分應用訂閱、底層模型與算力，競爭衝擊為推論。

Claude Code Sonnet已完成真實獨立數字覆核，原件在 `.tmp/ep55-recording-rescue/claude-research-review.md`（workspace root）。其唯一主要反證是「本週沒有新交易缺來源」：該審查自述未讀本review，漏掉較早已落檔的本人直接確認。因此不採納改凍結holdings-source或把口播改成模糊措辭的建議；已把本人確認也寫入研究包，由writing prepare綁定。反證與回應已交同一Claude工具再次收斂；這裡不先宣稱互審完成。

```cowork-self-review
{
  "schema_version": "cowork-self-review/1",
  "episode": "ep55",
  "reviewed_at": "2026-09-16T10:35:59Z",
  "sources": {
    "research": {"sha256": "100d677d13cad577fc5a1bdc49bf31d27406dced6e62021c6ae31377625b3f66"},
    "script": {"sha256": "13ef742398413928bb2b70f6f22074ddafe44fbd8b1174abd7dcc657fffbfe22"},
    "title": {"sha256": "7405e3b8d828a42b5f3066be07e73f4776e761f24274206b1d0a48aebbea5a82"}
  },
  "answers": {
    "promise": {"answer": "本人指定Apple盤前議題，核心回答內建功能如何改變訂閱價值，再用南電對照產業需求與公司利潤並非同一件事。南電優先研究依Q2本業利潤，反證是八月月減及高估值。", "anchor": "產業需求增加，錢也不會平均分給每一家公司。"},
    "sequence": {"answer": "Apple訂閱競爭接需求與利潤，週盤原因與廣度，再族群分歧、截至前日對帳、ABF功能、三家同季獲利、營收反證、估值敏感度及下一份驗證。沒有載板封裝載板反覆跳題。", "anchor": "今天繼續往南電講，是因為它本業的改善，已經可以拿來跟同業比較。"},
    "listener": {"answer": "讓散戶能區分營收/毛利/本業利潤，以及公司變好不保證股東有價差。ABF、Markdown與backlink都用白話，假設倍數明講用途，不當合理價。", "anchor": "也就是，公司真的有進步，股東卻可能沒賺到價差。"},
    "delivery": {"answer": "固定招呼、本人授權Apple閒聊、三固定單元與當期具名強弱皆有；當週交易由本人直接確認並補入研究包。無口播免責、粗體與雙破折號。Apple/Miro因果與模型算力界線保留。這是自審稿，獨立互審與可錄驗收另報。", "anchor": "最後講一下我的動作，這週沒有新交易。"}
  },
  "lessons": {
    "applied": [{"case_id": "EP53-editorial-whole-script-ownership", "change": "單一主筆重讀Apple到ABF整稿，後段沿同一獲利問題深入，不拼接封裝旁支。", "evidence": "Apple結尾以錢不平均分接大盤，第二段固定三家同季比較，所有新增後重簽三檔SHA。"}, {"case_id": "EP54-voice-revision-without-self-review", "change": "本輪全新稿，不聲稱只改口吻；最後研究、口播、標題三檔一起重簽。", "evidence": "本自審sources綁本輪最後三份staged檔，writing check實際重驗，不沿用EP54或前輪收據。"}],
    "next_check": "EP55實錄後用同版稿錄工具看主持人新增內容與斷句；下一份9月營收與Q3財報回看南電營收/營業利益率改善，對比欣興與景碩，不先宣稱命中。"
  },
  "revision_classification": {
    "type": "rule-and-tone-correction-full-review",
    "baseline_path": "ep55/cowork/broadcast-script.pre-cowork-corrections-20260916.md",
    "baseline_sha256": "0ed2d707d87ae0fe2f83a1cfdabde7a90c545885e399fc8411b98b83b56aafb0",
    "voice_edit_verify_exit": 1,
    "reason": "本人要求 H1 與推薦標題統一，標題結構比較如實 FAIL；數字集合與 event marker PASS。此輪含固定收尾及標題規則修正，重新通讀整稿及重簽三檔，不以純口吻 PASS 交付。"
  },
  "blocking_findings": []
}
```


## Code delivery 2026-09-16T10:11:15.510Z

Code交付待修：DELIVERY_SUPPORT_MISSING research-claude.md。看 data/delivery-jobs/ep55 當輪原文反證與log。稿件需改時由Cowork整合、重簽當版自審；同版不重抓原料。

## 2026-09-16(Wed) 18:36 CST｜Cowork 窄修回覆與重新驗收

本輪持有自己取得的 guard 修訂；原稿完整保留於 broadcast-script.pre-cowork-corrections-20260916.md（SHA 0ed2d707d87ae0fe2f83a1cfdabde7a90c545885e399fc8411b98b83b56aafb0）。H1 對齊推薦標題、固定收尾、正文刪段落編號、重複立場句與三处贅語完成。Apple 段落篇幅、全部事實數字／判斷／公司名、持倉段未改，沒有新增第四拍。重新通讀全稿後替換唯一自審區塊，當版 script SHA 為 13ef742398413928bb2b70f6f22074ddafe44fbd8b1174abd7dcc657fffbfe22。研究與 title SHA 均未變；前版自審僅為歷史收據，不沿用。

### 實測與規則衝突
從 check-ep-deliverables.mjs 抽取實際 nextDay 表達式，以當版 writing brief slot_type 執行：
```json
{"slot":"wed","expression":"slot === 'wed' ? '五' : '三'","nextDay":"五"}
```
收尾依本人及詞庫寫「下禮拜五見」。另發現 canonical checker 正規式只接受「星期」，不接受「禮拜」，屬詞庫與程式衝突，未冒稱該條通過。此輪不擴大改 production gate；應以詞庫准用形式修正共享語義檢查並測試 staged/canonical 兩入口，不能各抄一份形成漂移。

修前 style check 亦 exit 0。「第二段」原句確實漏過；但 Cowork 提到的 stage-announcement 實際只匹配「那我就要問了」，internal-boundary 是 HTML／lint-ignore 界線檢查，並非正文提到段號一概會判紅。編輯修正合理，對既有 gate 涵義的描述須以上述實測為準。

voice-edit-verify 的 H1 FAIL 如實保留，本輪含本人要求的標題／收尾規則修正，改採整稿重新自審，而非宣稱「純口吻比較 PASS」：
```text
$ python3 tools/voice-edit-verify.py ep55/cowork/broadcast-script.pre-cowork-corrections-20260916.md ep55/cowork/staged/broadcast-script.md
=== 事實不變檢查（只看這四項）===
  PASS  阿拉伯數字集合
  PASS  中文數字集合
  FAIL  標題結構
        修訂稿少了: {'# EP55｜南電為什麼還值得看？營收衝最快的，未必最會賺': 1}
        修訂稿多了: {'# EP.55｜南電營收月減，股價卻贏欣興？同樣做載板，誰把生意變成利潤': 1}
  PASS  event-review marker

=== 口吻指標變化（參考值，不影響 PASS／FAIL）===
                  原稿        修訂
破折號                0         0
粗體                 0         0
否定式                0         0
口吻層               13        13
口吻/萬            22.5      22.7   （他逐字稿 107–140）
中文字數           5,767     5,739

總結：FAIL，上面標 FAIL 的那項被動到了，不准交
exit=1
```

```text
$ node tools/check-cowork-style.mjs ep55/cowork/staged/broadcast-script.md ep55/cowork/staged/title-and-description.md
{
  "ok": true,
  "audits": [
    {
      "schema_version": "cowork-style-audit/v1",
      "file": "ep55/cowork/staged/broadcast-script.md",
      "profile": "script",
      "scope": "mechanical-style-only",
      "ok": true,
      "metrics": {
        "characters": 6482,
        "em_dash_groups": 0,
        "bold_spans": 0,
        "bold_characters": 0,
        "bold_spans_per_1000_chars": 0,
        "phrase_occurrences": 0,
        "phrases_per_1000_chars": 0,
        "han_characters": 5739,
        "voice_occurrences": 13,
        "voice_per_10000_han_chars": 22.7,
        "voice_density_severity": "review"
      },
      "findings": []
    },
    {
      "schema_version": "cowork-style-audit/v1",
      "file": "ep55/cowork/staged/title-and-description.md",
      "profile": "metadata",
      "scope": "mechanical-style-only",
      "ok": true,
      "metrics": {
        "characters": 375,
        "em_dash_groups": 0,
        "bold_spans": 0,
        "bold_characters": 0,
        "bold_spans_per_1000_chars": 0,
        "phrase_occurrences": 0,
        "phrases_per_1000_chars": 0,
        "han_characters": 281,
        "voice_occurrences": 0,
        "voice_per_10000_han_chars": 0,
        "voice_density_severity": "review"
      },
      "findings": []
    }
  ]
}
exit=0
```

第一次重簽時誤把 reviewed_at 寫成 10:36:00Z（當時系統為10:35:40Z），checker 正確以未來時間擋下。已改用本機 date -u 真實輸出重新簽署，沒有放寬時間斷言，以下為修正後結果：
```text
$ node tools/run-cowork-handoff.mjs --episode ep55 --phase writing --mode check
COWORK_STYLE_AUDIT {"schema_version":"cowork-style-audit/v1","file":"ep55/cowork/staged/broadcast-script.md","profile":"script","scope":"mechanical-style-only","ok":true,"metrics":{"characters":6482,"em_dash_groups":0,"bold_spans":0,"bold_characters":0,"bold_spans_per_1000_chars":0,"phrase_occurrences":0,"phrases_per_1000_chars":0,"han_characters":5739,"voice_occurrences":13,"voice_per_10000_han_chars":22.7,"voice_density_severity":"review"},"findings":[]}
COWORK_STYLE_AUDIT {"schema_version":"cowork-style-audit/v1","file":"ep55/cowork/staged/title-and-description.md","profile":"metadata","scope":"mechanical-style-only","ok":true,"metrics":{"characters":375,"em_dash_groups":0,"bold_spans":0,"bold_characters":0,"bold_spans_per_1000_chars":0,"phrase_occurrences":0,"phrases_per_1000_chars":0,"han_characters":281,"voice_occurrences":0,"voice_per_10000_han_chars":0,"voice_density_severity":"review"},"findings":[]}
COWORK_STAGED_PASS ep55 phase=writing path=ep55/cowork/staged/broadcast-script.md
COWORK_HANDOFF_CHECK_PASS ep55 phase=writing steps=1
exit=0
```

### Notion
同頁 3dd41c31-5276-818e-932b-d07af3064940，窄改8段，保留96 blocks與原順序。更新後再讀回：96/96 類型、文字（含末尾換行）與順序嚴格相等；頁名及集數55亦核對。收據 cowork/notion-readback-receipt.json 已改綁當版13ef7423…，未把製作註記放到讀者正文。頁狀態仍草稿。

### 回覆 DELIVERY_SUPPORT_MISSING（不是 NOOP）
已讀 data/delivery-jobs/ep55 的當輪真實反證。前輪 Claude memo 為2238個非空白字元，超過600–1800限制；Codex 為保留 Claude 原文而 REJECT。另有缺 script-focus markers／counted_set_exemptions 的契約問題，因此未產生正式 support/adoption。表層 missing 訊息不能解讀成 Claude 根本沒審。這輪已請真 Claude Code 重交它自己的合長度短稿並覆核新 SHA；不把新短稿冒充10:11原輪的成功證據，也不擅改 canonical。後續成果另記。

### 狀態分開
```text
$ node tools/check-recording-ready.mjs ep55
BLOCKED EP55 slot=wed
  BLOCK: 缺 audience-brief.json
  BLOCK: 缺 research.md
  BLOCK: 缺 rundown.md
  BLOCK: 缺 draft.md
  BLOCK: 缺 research-codex.md
  BLOCK: 缺 research-claude.md
  BLOCK: 缺 editorial-debate.md
  BLOCK: 缺 editorial-thesis.md
  BLOCK: Code錄前互審證據：缺當版採用收據
  BLOCK: draft.md 無法讀取：ENOENT: no such file or directory, open '/Users/chenkuichen/app/test/docs/self-media/podcast/ep55/draft.md'
  BLOCK: authoring: prepare-industry-map-week.mjs 未通過（exit 1）：BLOCKED INDUSTRY-MAP ep55 slot=wed
  BLOCK: authoring: lint-deliverable.mjs 未通過（exit 1）：Node.js v24.13.1
exit=1
```
因此自審稿與 Notion 已更新；正式可錄 gate 仍 BLOCKED，不能合併為整集完成。週三原生 Artifact 仍 pending，這次沒有 publish 或用舊 complete 假作 NOOP。VM 故障診斷另見 review/cowork-vm-diagnosis-2026-09-16.md；已定位空間不足，但沒有聲稱恢復。

### 18:38 CST 真 Claude 覆核回收與 Code 逐項裁決
Claude Code 原件：code-revision-review-20260916.md、research-claude-revised-20260916.md。內容窄修確認未改數字、公司名、判斷；研究縮寫為1067非空白字元，符合600–1800，沒有冒充寫稿前研究。

- 接受：詞庫「下禮拜五見」與 canonical regex「星期」不一致；保持本人指定稿，程式衝突仍列待修，不宣稱正式可錄。
- 時序更正：Claude讀的是09:54:33Z舊自審，並行工作期間Code已在10:35後重簽。當版writing check exit0，三檔SHA一致；舊SHA失效指控對它讀取當下成立，對最後交付版已解。下次覆核須重讀當版review。
- 反駁「正文段落編號看不到」：原稿明文「這也會決定第二段為什麼繼續講南電」，新稿為「所以今天才會繼續往南電講」。工單指唸出第二段，不是1./①這類條列；Claude把範圍讀錯。
- 反駁研究短稿把-1.60%約為-2%說成多跳一階：就近整數本來就是-2%；原稿已明說大約，本人本輪要求不動數字，故保留。
- 不採納強填voice_revision：本人已明訂H1規則修正優先且如實報比較FAIL。已用revision_classification保存baseline路徑/SHA/exit與完整重審；不偽造纯口吻PASS。
- 短稿末段寫同目錄claude-review-1.md不精確；原始delivery job memo在data/delivery-jobs/ep55/當輪目錄，而較早獨立原件在workspace .tmp/ep55-recording-rescue/。新短稿目前保留為待正式採用附件，沒有冒充delivery ACCEPT。

### 週三產業地圖定位（本人追問）
課表W02（2026-09-16）是「載板深追①｜獲利來源」，本集第二段ABF三家比較即該單元；W03（9/23）仍載板深追買價與同業，沒有按週硬換產業。稿內有續追及理由轉弱的條件，沒有宣稱本週已該加碼。現有標題未直寫「產業地圖」，容易讓本人以為漏掉；另課表的有效產能回收在稿內只有承接句，不能宣稱完整回收兩分鐘。這兩點先如實交代，不因本輪是窄修就自行新增未查證內容或改已確認篇幅。

