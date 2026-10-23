# EP66 前集欠帳盤點（獨立Codex線）

**可核範圍：EP64正式主線原件、凍結calls／contracts、EP65錄前DRAFT及既有RSS metadata。EP65 actual transcript缺件。** 未讀本輪Claude研究結論；以下不代替實錄稽核、正式開獎或publication gate。

## 來源與時間

- 原件根：`packet/sources/formal-native/`。
- EP65稿件根：`packet/sources/local-review/podcast/review/ep65-recording-2026-10-21/ep65/`。讀 `draft.md`及 `owner-confirmed-trades.md`，僅稱DRAFT／本人當時揭露。
- 市場：EP66 preclose的sector與provisional market，基期10/16、結束10/22，四交易日。SHA、數字重算與raw witness有無見 `research-codex-receipt.json`。
- 既有公開metadata見前線 `podcast/review/system-completion-2026-10-23/episode-state-audit.json`：EP65同RSS item的guid／pubDate／enclosure成立。它證明發布，不證明DRAFT逐字照念。RSS description不代actual。

## EP64週五：CASH與五筆四象限分帳

`ep64/research-mainline-shadow-issuance.json` SHA `274f3f134008f32db5940ef84dba8e55cb44656b199645af3d64f7bf11a48f24`，calls僅一筆kind=CASH，股票call=0。這是主動零檔，不是漏發；不憑後來有股票上漲，把它改成「當時沒選到」。本輪未取得settlement，index的settlement_ref仍null。

CASH原件留下的研究追問有穎崴10/19–21 NDR、鴻勁至10/20的NDR尾段、杰力10/21法說，以及原定10/23午後的穩懋事件。這些是原先要驗的新資訊，不能拿股價跌幅代替公司事件結果。本輪新題研究未取得上述事件結果全文，逐筆保留欠帳；10/23事件是否因天候改期也尚未核，不稱已召開或已驗收。

另一條 `ep64/published-calls.json`有五個Q2–Q4 calls，但其 `published_at=null`、`published_urls=[]`、`published_versions=[]`；`frozen-calls.json`還明寫「FROZEN — 尚未對外發布」。**檔名不能代替公開證據。** 它們可供保全原母體，未證明五筆都在原EP64實錄／公開卡面出現。

| 凍結call | 原profile／判定尺 | 10/16→10/22研究價格變化 | EP66要補的證據 |
|---|---|---:|---|
| 台表科6278 | Q2 no-chase：相對報酬指數有無跑贏 | 298.5→290.5，-2.68% | 公開版本＋原profile的benchmark及完整結算 |
| 勤誠8210 | Q3 flow-out：相對報酬指數±2pp帶 | 834→764，-8.39% | 同上，不能只見下跌就判中 |
| 弘塑3131 | Q3同上 | 2190→1985，-9.36% | 同上 |
| 達發6526 | Q4：個股還原報酬<5%／5–10%／>10% | 783→778，-0.64% | 公開版本＋原觀察窗及未四捨五入還原報酬 |
| 至上8112 | Q4同上 | 84.1→83.8，-0.36% | 同上 |

上表只重算研究價格，沒有發「中／失準」判決。兩條線使用各自profile：主線按原v3進場開盤至最後交易日收盤；Q2–Q4另依contracts，不互換分母。本週10/23臨時休市，必須由正式producer對上原交易日證據，不能補10/23收盤或回改歷史issuance。

原 `ep64/definition-lock.json`鎖的是EP62→EP64那次開獎，不能拿來冒充EP64→EP66本次定義鎖。

## EP65 DRAFT：哪些已講深，哪些能增加新用途

| DRAFT內容／承諾 | 本次可驗狀態 | EP66編輯處理 |
|---|---|---|
| 材料與組裝的營收、毛利、營業利益不同；南亞本業與轉投資分拆 | 稿件確有內容；actual未得 | 不再整段重教。改用電源架構、元件合格→整機交付的新公司證據講財務傳導 |
| 兩日市場／族群到10/20；對帳單10/13→20；個股補至10/21 | 這是DRAFT明定窗口 | EP66採10/16→22四日資料，交代窗口，不能把新總額說成修正前集錯字 |
| 組裝擴散、材料同層擴散才提高判斷 | 緯創本窗+4.11%、英業達+2.54%，南亞-1.95%；不代表整條鏈同步 | 用分歧作新研究入口；仍不拿兩檔代表完整產業廣度 |
| 奇鋐短期轉鈍；後續看能否重回動態20日均價 | 10/22收3145、本窗-5.13%；本包沒有更新20日均價底稿 | 不能僅用收盤價說已站回或正式觸發原條件 |
| 南亞回檔轉強、尚未突破350.5前高；後續看承接與營運 | 10/22收301，低於該前高；未取得新營運證據 | 只報當時研究條件的後續價格，不把持倉動作改寫成已實現盈虧 |
| 本人賣奇鋐／英業達、買南亞，仍有緯創 | 10/21直接確認，trade_date仍未知 | 只稱10/21確認；沒有10/21以後新確認，不寫「無交易」「持倉沒變」 |

EP65 DRAFT未見800VDC、power-rack、SiC qualification或102.4T交換機的完整機制段。本次選電源題，有明確新增內容。這是對DRAFT的文字核查，不宣稱這些題目在實錄一定沒說過。

同一數字再出現時應有新用途，例如用100kW下的電流差解釋架構需求，或用舊營收／獲利欄位檢查新品組合。若只是把前集南亞、毛利與均線的同一段改寫，就刪掉。

## 本次交付與保留

- 已交：原母體／profile保全、CASH識別、DRAFT重複內容盤點、四日研究價格重算、新題相對前集的增量。
- 仍缺：EP65 actual、五筆Q2–Q4當時的公開版本、EP66正式reveal／settlement、原事件結果全文與今天本人交易更新。
- 可繼續內容選題與原件研究；上述缺件不靠RSS description、稿件存在或一個JSON檔名補成通過。

