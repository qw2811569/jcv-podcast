# EP65 app 自審交稿契約

本 reference 是 Skill 0.4 的交稿介面說明，不是新增的 method freeze 來源；不加入 `reference_method_map`。內容責任仍依 [editorial-method.md](editorial-method.md)〈EP54 起：主筆對最後整稿負責〉及〈同集論點重複〉原文。格式依 repo `podcast/tools/lib/cowork-editorial-review.mjs` 的 `validateCoworkSelfReview`；B 收件依 `podcast/tools/ep65-candidate-review.mjs` 的 `inspectCandidateSelfReview`。格式通過不認證內容品質，不是獨立 reviewer 簽字或可錄證明。平台身分仍是 `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED`；importer 驗 exact bytes/proof，不證明 Claude app 真起稿，另待本人核實原平台。

## 原檔與 SHA

交 `broadcast-script.md`、`title-and-description.md`、`candidate-review.md` 三個獨立 UTF-8 原檔。`candidate-review.md` 可保留平台、版本、主命題、重複論點取捨與缺項 prose，但必含唯一 `cowork-self-review` fenced JSON；只交四問 prose 會 BLOCK。後端把這份原自審放入每臂 isolated workspace 的 `ep65/cowork/review.md`，不要求 app 寫 canonical。

三個 `sources` 值各為物件，內含 `sha256` 字串：

| key | 真正要雜湊的完整原件 |
|---|---|
| `research` | 凍結包 `sources/ep65/cowork/staged/research-pack.md`，不是整個 ZIP、manifest、可見摘要或自行改寫研究 |
| `script` | 本次交的 `broadcast-script.md`，將逐 byte 原樣 staged 到 `ep65/cowork/staged/broadcast-script.md` |
| `title` | 本次交的 `title-and-description.md`，將逐 byte 原樣 staged 到 `ep65/cowork/staged/title-and-description.md` |

輸入須是有效 UTF-8，完整原始 bytes 的 SHA256（64 位小寫十六進位）；既有 validator 對完整 UTF-8 字串重編碼後計 SHA。保留 BOM、結尾換行、CRLF/LF 與全部空白；不要先 trim 或 normalize。research 可引用主責已驗原包 manifest 中該 staged research 檔的 SHA（須核 exact path 與完整來源鏈，明記為引用已驗值，不能宣稱自己算過）。script/title 必須綁當次最終原檔，不能拿 package SHA、檔名描述或上一版 hash 代替。

若 app 此次確有 code execution 且讀得到完整原件 bytes，可用實際工具計算，例如 Python `hashlib.sha256(Path(filename).read_bytes()).hexdigest()`；保留實際檔名、bytes 長度與計算結果，並在生成下載原檔後重新核對。是否能讀完整 ZIP／約 80MB 原料、工具可用性及完整 readback 要以本次實讀為準，不能預設一定能或不能。ZIP 解包／upload／下載若轉換行尾，須核收到的 exact 原檔 SHA；主責可核對／回報漂移，不能替 app 改 JSON 或簽四問。需要改檔時由 app 按剩餘 r1 額度重新整稿自審。

若缺工具、只有部分內容、無法核完整 bytes，明說「未驗」及具體缺項，保留 BLOCK 狀態。不要把 `${...}`、unknown、64 個零、隨機 64 位字串或猜測值填成可通過 JSON；可交未完成附件，但不可標成完成自審。不為補格式開新對話、換包、重置修訂額度。描述 `sources.script.sha256` 欄位不等於真的已算 SHA。

## 完整欄位與型別

頂層是 JSON object，標準 JSON（不能註解或尾逗號）。以下欄位皆必須存在：

- `schema_version`：字串，exact `cowork-self-review/1`。
- `episode`：字串，exact `ep65`，不是數字 65。
- `reviewed_at`：本次完整讀稿後的真實 UTC ISO 字串，形狀 `YYYY-MM-DDTHH:mm:ssZ` 或 1–3 位毫秒後接 Z；合法日期且不得晚於收件檢查時間。不能把 air date 當自審時間。
- `sources`：object，含 `research`、`script`、`title` 三個 object，每個都有上表要求的 `sha256`。三份任一變更都使舊自審失效。
- `answers`：object，含 `promise`（開場承諾與正文收尾）、`sequence`（章節順序）、`listener`（新聽眾理解）、`delivery`（固定責任與可錄完整度）四個 object。各含非空字串 `answer` 及 `anchor`。`answer` 是自己通讀後的實答；`anchor` 必須是本次最後 script 中逐字存在的連續原句，不能用摘要、行號、檔名或省略號替代。選能支持該題答案的原句，不能只挑一個字湊 gate。
- `lessons`：object，`applied` 為 array，每個採用項是含非空字串 `case_id`、`change`、`evidence` 的 object；`evidence` 依 editorial-method 留本集真原文，不造歷史 case。沒有實際採用教訓可用 `[]`；`next_check` 必為非空字串，說明未採用原因或下次可反駁驗法。機械 validator 不替內容證明 lessons 深度或真實性。
- `blocking_findings`：array，確實無重大未解問題才填 `[]`。有問題則列具體內容並保持 BLOCK；validator 對任何非空 array 拒絕。不能為過 gate 刪除真問題；原 validator 不訂非空項目的額外 schema。

`candidate-review.md` 的 episode/package SHA/Skill version/revision/parent subject、真 app 對話 URL、可見模型（unknown 可）、真交稿時間、主命題、重複論點與未雙證項等仍照 SKILL 交付，放在這個自審 JSON 外。它們不取代上述必備欄位。主責收件 `submission.json` 是 exact 原檔收據，不能代簽主筆自審。

## 填寫骨架（尚未完成，不可原樣提交）

下例 `${...}` 是待本人這次 app 實填的佔位文字，不是假 hash。只有全部換成真值、來源完整、通讀四問且無重大未解問題後才可送件。`lessons.applied: []` 只是無已採用教訓的分支；有採用時按上節 object 型別實填。

```cowork-self-review
{
  "schema_version": "cowork-self-review/1",
  "episode": "ep65",
  "reviewed_at": "${REVIEWED_AT}",
  "sources": {
    "research": {"sha256": "${RESEARCH_SHA256}"},
    "script": {"sha256": "${SCRIPT_SHA256}"},
    "title": {"sha256": "${TITLE_SHA256}"}
  },
  "answers": {
    "promise": {"answer": "${PROMISE_ANSWER}", "anchor": "${PROMISE_ANCHOR}"},
    "sequence": {"answer": "${SEQUENCE_ANSWER}", "anchor": "${SEQUENCE_ANCHOR}"},
    "listener": {"answer": "${LISTENER_ANSWER}", "anchor": "${LISTENER_ANCHOR}"},
    "delivery": {"answer": "${DELIVERY_ANSWER}", "anchor": "${DELIVERY_ANCHOR}"}
  },
  "lessons": {"applied": [], "next_check": "${NEXT_CHECK}"},
  "blocking_findings": []
}
```

## Transport、互審與修訂

建議用以上唯一 fence 放在 `candidate-review.md`，與四問以外的附件記錄並存。E 的 B 收件入口也接受整檔只含同一完整 schema 的 raw JSON，僅 verbatim 包上 fence，不生成或修改任何答案、時間、SHA、簽字；raw JSON 外不能混 prose。這個相容格式仍須保留主頁要求的平台／修訂資訊於交稿附件；不因此減少三原件責任。唯一 fence 是完整格式，prose 或缺欄不會被主責轉寫成合法答案。

A/B 都用同一凍結 package SHA、同一 gate；同包雙臂盲稿，不讀 A 稿／另一臂 reviewer 結論。每臂初稿 r0（revision=0、parent subject=null）至多修一次 r1（revision=1、綁原 r0 subject、同 package SHA），保留兩版原件。互審 producer 由受控正常 delivery 在隔離 workspace 啟動真 reviewer 與原完整 checker，app 自審不是互審簽字；缺 app 自審就 BLOCK，主責不可代簽。後端機械 PASS 不等於內容 ACCEPT；兩臂過共同檢查後仍由本人選定。不得寫 Notion、發布、造本人交易、改母方法或用補寫 hash 規避 gate。工具實讀及 native app 相容性仍待本人實測；本契約的 synthetic 測試不能代替實測。
