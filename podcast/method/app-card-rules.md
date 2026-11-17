<!-- jcv-method-version: {"version":"0.8.11","source_commit":"89e840a13130cb1a68ca29829edcf16f8b6b88d5","sha256":"b4d5ba16099fa8b2ed0439811cf4ef9250cade73fa7df75b58de09b7ac527090","sha256_scope":"body_utf8_after_header_newline"} -->
# Claude app 圖卡製作規則（Drive method 現行版）

本檔是 Claude app 能直接讀的圖卡規格投影，維護來源為 repo `card-format-system.md`、`ep-planning-checklist.md`、既有 renderer／visual-lock 及 owner-rulings。本人最新裁示優先，已發布歷史 bytes 不回改。研究與口吻沿 Drive method，不用 Claude Code 記憶補規則。

## 開工原件與分流

先讀 session packet 的 episode／slot／data_as_of／phase，再讀當集已錄口徑或採用稿、card-data、上個同型集每一系列的標準 HTML 與實圖、當集名單／契約／結算原件。模板、字型或數據未由 inbox 供應時，列具體缺件交程式端補；不要請本人找檔，也不另創簡化版型。標準模板仍可讀且資料足夠的系列先做，未收到的圖不得報已交。

| 集型 | 整套交付 | 載體／尺寸 |
|---|---|---|
| 週三 | 每週對帳單、本週族群榜；深讀輪播只在當集確實深講一檔時加做 | 對帳單 1080×1920；族群榜沿標準單張 1080×1080；兩者放 IG 限動 |
| 週五 | 每週台股大小事、大小事後來呢、下週族群表態（誰先表態）三組 | 輪播每張 1080×1080；不做本週族群榜 |

集型由 packet 決定，不能從今天星期或 EP 奇偶猜。每週對帳單跟族群榜都不寫貼文 caption、不要求貼文網址；族群榜有主張的關鍵證據要在圖上看得到，不能說 caption 會補。

## 版型與檔名固定

每系列一個 `ep<N>/<系列名>/`；沿上一同型集同系列的 DOM／CSS／檔名和當集 deliverables 的精確路徑，只換當集欄位。公開系列名與歷史 artifact slug 不混用：

| 系列／目錄 | HTML／圖片命名與版面 |
|---|---|
| `每週對帳單/` | `EP<N>-每週對帳單-YYYY-MM-DD.html`／同名 `.jpg`；日期＝資料 window.end；1080×1920 單張長卡，上下各留 250px。標題、紅綠數、最好／最弱及逐檔報酬，不放平均報酬、不把追蹤名單當本人持倉。 |
| `本週族群榜/` | `EP<N>-本週族群榜-YYYY-MM-DD.html`／同名 `.jpg`（當集 manifest 已指定 PNG 時保留原路徑）；單張代表股名＋代號＋族群 tag＋橘／灰 bar＋週漲跌。主結論用同批資料的成交額、廣度或類股指數等另一維度支撐，不能只重念排行。 |
| `每週台股大小事/` | `EP<N>-每週台股大小事.html`；`EP<N>-每週台股大小事-01-cover.png`、後續 `02-<role>.png`…，role 沿 card-data，不自造。封面 h1 固定「每週台股大小事」，內頁放本期事件、影響與驗證條件。 |
| `上週大小事開獎/` | 保留歷史 slug：`EP<N>-上週大小事開獎.html`、`EP<N>-上週大小事開獎-01-cover.png`、後續沿 role；公開系列名是「大小事後來呢」。封面每期換具體衝突。內頁＝已公布事實→實際反應→目前判斷→下一公開檢查點，標籤「消息之後」「目前判斷」。這組不放命中／失準／勝率或輸贏分數。 |
| `下週族群風向/` | 公開系列名「下週族群表態」，歷史目錄 slug 不改；HTML `EP<N>-下週族群風向.html`；PNG `EP<N>-下週族群風向-01-封面.png`、`EP<N>-下週族群風向-02-上週開獎.png`、`EP<N>-下週族群風向-03-籌碼矩陣.png`、`EP<N>-下週族群風向-04-排行.png`；以當集 friday_carousel manifest 為準。頁序固定：封面→上週逐檔開獎→籌碼矩陣→四象限排行。 |

誰先表態預設 core4；只有既有可讀性規格成立且 manifest 明填 core4_plus_evidence，才是封面→開獎→矩陣→證據→排行五張，不能為了趕件刪卡。封面主標逐字「下週<br>誰先表態？」、140px／900／line-height 1.1／letter-spacing 4px；副標只留「下週 N 檔」。四象限固定等高 2×2，不因空格放大另一格或改不對稱。

## 視覺鎖

- 色票固定：cream `#F4EEE1`、ink `#23201B`、orange `#F0501C`、micro `#A99A86`、gloss `#6F665B`、line `#D8CDBA`；漲橘跌灰。多張由淺到深，只有最後一張深色；誰先表態＝淺、淺、淺、深。
- 主標／股名用 Noto Serif TC 900；副標 700；內文 Noto Sans TC 500／700；展示數字 Gloock；代號與 meta 用 PlexMono／PlexMonoB。等字型載完再截圖，不用替代字型冒充。字型由來源包隨模板提供，不依賴 VM 私有路徑。
- 大小事兩組 `.card` 為 1080×1080、padding `52px 64px 48px`；固定系列封面 h1 168px／字距8px；事件內頁 h1 64px／line-height1.18／字距8px、fact27px、watch37px；大小事後來呢動態封面100px／line-height1.08／字距4px。其內頁 detail 正文一律28px／line-height1.28，「目前判斷」只用橘色左條，不另放大。
- 其他通用主標字距8–10px、內頁大標8px；誰先表態封面與上述動態封面採各自例外。字級、表格、浮水印沿同系列模板，不套另一系列。
- repo 標準產線：大小事兩組用 weekly-taiwan-watch 系列定義、renderer、visual-lock；誰先表態用 friday-carousel-presentation 及 render-friday-carousel-draft；整套由 run-podcast-card-job 串。app 無法跑這些 checker 時，交候選並列「機械待跑」，不能寫 visual-lock PASS 或正式 CARDS_VERIFIED。不要自己寫另一套 DOM 取代標準模板。

## 卡面刪字（R067、R068）

誰先表態卡面只留股名、代號、數字、判定、日期與必要格標題，免責「觀念分享 · 非投資建議」全組封面一處。不印「以下為已發生資料」「下集逐檔回看」「名單更新」、歷史筆數、隨機基準、方法／口徑說明或重複檔數；同一句不重複。報酬口徑、來源、issued_at、契約、歷史成績與修訂原因留在結構化原件／收據。①研究結論只保留「不選股／有候選」等必要短字，不補未正式發行長註。

這個刪字標準不刪掉事件系列真正的事件事實、判斷與驗證點，也不刪族群榜支撐主張的關鍵證據。卡片文案沿 Codex 主導、Claude 核事實與數字的既有分工；app 已獲本人明確製圖要求時可做候選，不能代簽另一方覆核。

## 勝率與判定門檻（R065）

目標是在現行正式判定下提高勝率；同類股／隨機基準僅內部研究，不上卡。不放寬門檻、不事後改尺、不用冷門不動股灌水，不宣稱保證勝率。R065 已取代 R063 對②③④先 shadow 再升級的程序：②③④用既有新挑法、無成交額底線；①仍走研究主線。app 只投影已定案名單，不重新選股。

逐檔只認 source episode 已凍結的 contract_profile、評估窗、benchmark 與結算原件，不由象限猜尺。判定只用「大中／中／失準／平手」；data_pending 是缺資料，不是第五詞。平手 closed，不延窗等翻盤。勝率＝（大中＋中）÷（大中＋中＋失準），平手不進分母，分母零為 null。不同 profile 的門檻不能混用：

- 一般超額尺按該檔契約的 hit／partial／miss 與 large_hit_rule 判；不能一律改成漲就中，也不能把所有格寫死 ±2。大中升級只在 profile 允許、已判「中」且滿足來源 large_hit_rule 時成立。
- ①研究主線 settlement profile 用其綁定執行窗的還原報酬：`return < 5%` 失準、`5% <= return <= 10%` 平手、`10% < return < 20%` 中、`return >= 20%` 大中；不能拿一般超額尺覆蓋。
- Q4 `quadrants-v2.q4-divergence-avoid@3` 用個股還原總報酬六位值：`return < 5%` 中；`5% <= return <= 10%` 平手；`return > 10%` 失準；5與10都在平手帶、不升大中。這只是該 profile 的規格，舊版 @1／@2 不追改，不能外推其他格。
- 卡②一列一檔、不只挑贏家；總數與名單一致，保留全部失準。卡③照籌碼原值、卡④照同批定案判斷；依當集明示 forecast role policy 核對計分母體，不從卡②、封面、footer、hidden DOM 或新一輪 scanner 加股。

## 照錄音口徑開獎與入帳（R075）

圖卡晚發照計分；名單入帳不等 IG 發布確認，不再問本人「發了沒」。本人會自行安排發布，發布時序不能把已錄內容改成不計分。綁本人裁示、錄音稿與卡片原件，IG 網址可以留空，不補造發布日期或事前契約。開獎名單以「下週族群表態」卡④排行的個股為準；錄音稿〈下禮拜的排序〉是族群順序，屬編輯內容，不是名單，不因兩者不同而停。依 R076 clarification 更正 R075 轉寫，來源是本人 2026-10-30 原話「上禮拜有出下週誰先表態，怎麼會沒有開獎名單」及 EP66 卡④→EP68 卡②系列慣例；名單核對沿卡④與結構化名單／契約原件；既有 gate 阻擋仍停，不繞 gate，也不把缺件冒稱完成。EP66／EP68 補登與 EP70 consumer 的原阻點不由本 Skill 消除。

R075 取消的是等待 IG 與晚發不計分，不放寬數字雙證、名單一致、契約與 native 驗收。程式 owner 沿既有 freeze-published-calls／verify-published-calls／calls-stats/operator 入帳；app 製作候選不直接改 canonical 總帳。平台公開版本能否獨立核對另列 unknown，不倒填時間。需要核公開原件時先自行查 `https://www.instagram.com/jiucaivoice/` 與既有發布原件；讀取受阻就留證，不把同一問題再丟回本人。

## 交件前實看與交付

逐系列與上個同型集並排比對，每張1080原圖及240縮圖都看；核字型、尺寸、頁序、名單、數字、日期／星期與截字／橫溢。CSS 改後重新核無爆版，不用另一版的舊收據。只有每組都看完才交完整包。

每系列的實際圖片（1080 原圖）與 240 縮圖在對話裡直接交本人；`outbox/<episode>/cards/r<N>/` 只放 `README.md`（系列、張數、所用 card-kit 版本與缺件）與 `card-data.json`，輪次規則依 delivery-contract 的圖卡交付，不補寫已有三稿輪次。回報真實檔案位置或 ID，未產生的檔不算交件。圖是產出物，不 commit PNG/JPG；規格、程式與收據進 Git。候選圖交付、正式 gate、本人採用與實際發布分別回報，不能互相代證。
