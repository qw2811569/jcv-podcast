# EP66 candidate review（Claude 主筆，R1 整合修稿）

> **I2 現況（2026-10-23，追加）**：狀態 **MANUAL_CANDIDATE_PENDING_ROOT_I2_VERIFICATION**，`recording_ready=false`、`formal=false`。R1 原文與原狀態以下保留不改；R1 經 root targeted verification 判定 T17／T18／T21 未閉合，本版是 R1 加 root 既定 integration I2 的三處最小校正，見文末第 9 節。R1 原三處不是早已修完。

狀態：**MANUAL_CANDIDATE_PENDING_ROOT_FIX_VERIFICATION**。沒有正式 EP66 研究主線 issuance、正式 settlement、biaotai scan、recording binding、EP64／EP65 actual 或 `check-recording-ready.mjs` 通過紀錄，**不是 recording-ready**。本檔是主筆對照與欠件清單，不自封 PASS；機械檢查回執見 `author-result.json`，逐項舊句→新句見 `repair-result.json`，來源 bytes／SHA 見 `sources.json`。

- 原稿：commit `1b80c5d9cd9a9d0874cae6436c3eb522144e9022`（session `session_014Egxj4zssdX77ryvjFtrMV`），由 root 回收至本目錄；原稿由 Git 保存，未另挪路徑。
- R1：同一主筆責任的唯一一次整合修正。基底 `8c606df2d1d80d4f9daf259b19a1fc41aa2ba899`（`origin/p3/system-completion-20261023`，已核 full SHA），branch `claude/ep66-main-script-r1-hc52dq`。
- 修正依據只有兩組原指正：Pi `pi-script-review-native.json`（ACCEPT_EDITORIAL_WITH_REQUIRED_FIXES，同版來源／推論反證）與 `voice-advice-application-review.md／json`（CHANGES_REQUESTED，31＋16 逐句反證，獨立文案反證 1／1 已用完），加 root `root-calendar-fact-check.md` 與 `public-ep64-65-rss-readback.json`。未再開研究、未改通過標準、未跑第二輪獨立反證；原 PREPARED 清單是歷史快照，未回寫。
- 本 session 網路：官方網頁未由本 session 實開。官方事實沿 root／Pi 已回收的全文核查（讀取層級見 `sources.json`），不自稱新開全文。
- 未改：研究 memo、packet、code、registry、runtime、共享口吻原件、EP65、任何歷史評分或本人交易。

## 1. 採用的主張與不採的研究

| 來源 | 主筆處理 | 理由 |
|---|---|---|
| Pi `ACCEPT_EDITORIAL_DIRECTION`／`editorial-direction.md` | 骨架照此：第一段擴散下跌＋組裝相對抗跌；第二段回顧後「下週誰先表態」為 800V 既有機房升級，台達電 10/15 整合展示、光寶 SiC 元件 qualification 分屬不同里程碑，10/29、10/30 法說追問交期／營收／毛利影響 | 本人已接受方向；稿中無台達勝光寶排序、無買進結論 |
| Codex 首選（800V，台達主角、光寶同層反證） | 採用；台達作主角只因公開整合資料較完整 | Pi 阻擋點 1、2 |
| Claude 首選 A（組裝升第一） | **不採升級**。組裝維持最接近現金；升級條件是緯創自己的 Q3 營益率 | 美超微是品牌整機、未查核初估，不能外推台灣 ODM 毛利 |
| Claude A 撤回條件「外資上市連兩天賣超緯創且落後加權 3pp」 | 採用為組裝退回條件；窗口釘 10/27–30（備查見 title 內部備查） | 下週窗口內可驗 |
| Claude 候補 B（南亞與大宗塑化分開定價） | **R1 刪除**。第三段只留本人動作確認 | Voice N1-D／N2-C／N2-D：價格差不能識別成因；EP65 已公開 Q3 自結切角，重包會像新發現 |
| Claude 候補 C（賣壓轉向二線） | 第一段一句（台燿、智邦），R1 刪「股價要求比較高」 | 無同期估值底稿 |
| Codex 候補一（光寶 SiC 離整機營收的步驟） | 併入主線光寶段 | 同一比較 |
| Codex 候補二（智邦 1.6T） | 不採 | 只讀到索引 |

## 2. 舊桌面建議應用（R1 只修 voice 反證列為「需修」的項目）

完整 31＋16 逐條處置以 `voice-advice-application-review.md／json` 為準；本節只記 R1 對「部分採用，需修／未採用，需修」各項的處理。R043／R044 只作編輯品味與允許的論證形狀，不當本人語彙；R045／R049／R071 有效鏈不新增每集必提或 binding 先完成門檻。

| 項 | 反證指出 | R1 處理 |
|---|---|---|
| G01／H15 | 「研究正式發行」工序詞進正文 | 改「埋伏那一格，上禮拜放的是現金，零檔股票，所以這格這週記的就是現金。」 |
| G03／N2-A | 「只認／只肯出貨」轉場與 outlook 重述 | 第一段轉場、outlook 前半、結尾的同型句全刪；結尾改成下週兩個更新排序的驗證點（新用途） |
| G06／H05 | 「我排第二的組裝」「放得太保守」沒有公開版支持 | 改用 EP64 公開 description 有的「先保留現金」方向，直接比現金 0／組裝 +1.06%／材料載板 −3.67%；不唸排名歸屬、不演自省 |
| G08 | 幾檔外資張數推出整條 AI 資金換對象 | 改「外資的買賣方向有分歧，組裝這週相對抗跌」＋下一個問題「出貨成長有沒有留下利潤」 |
| G11／N1-C | 無同期歸母淨利反推卻說「股價要求低／低倍數／只有便宜」 | 現行便宜、低倍數、股價要求低的判斷全刪；EP64 的 15 倍原期間算術也不搬來當本週證據。本集不做估值判斷，G11 這次不觸發 |
| G13 | 海外訊號接台廠未附最近一期營收，又下「出貨看得到」因果 | 刪「出貨看得到」因果；只留品牌整機≠代工、毛利不能外推一句，台廠利潤看各自財報。未新增營收數字 |
| G31／H02／N1-A | 「上禮拜我講過／我說」歸屬 | 全刪口述歸屬。公開 description 已列的鴻海 10/20、穩懋三成、台積電 2,550 直接接回事件；其餘 draft 細門檻（3pp、外資一日轉買聯合條件、高倍數反彈反例、Q4 營收季增）只留本檔備查，主稿不冒已口述 |
| H06 | 價格／買超推全市場只認出貨 | 同 G08 |
| H10 | U26 已答 | 第三段「那之後到今天，我沒有再買賣。」不重問、不寫整週零交易；台達舊 EP59 ASR 不推現持股，速查不再列本人必答 |
| N2-B | 三道關→三問→升級規則→outlook 反覆同一張表 | 技術段保留一次三問與一次升級規則；outlook 電源只一句「升不升級就看剛剛那三件事」 |
| N2-C | 南亞抽象指代 | 南亞段刪除 |
| N2-D | EP65 已公開 Q3 自結 | 第三段不再說要等 11 月才知道南亞電子材料答案 |

其餘維持原處置：固定招呼語與收尾、三段結構、不代寫生活開場、無 MUST-SAY／短影片切點／口播免責、數字取整、800V 只留一個電流因果、R069 無「錢變貴」及直譯變體（聯準會句用殖利率與未來獲利折現）。

## 3. 每個口播數字的期間與來源

| 口播 | 精確值 | 期間 | 來源（層級） |
|---|---|---|---|
| 上市櫃一千九百多檔，漲的不到兩成 | 1,922 檔，漲 340（17.7%）；跌 1,526（標題「快八成」） | 10/16 收→10/22 收 | packet `sector-board.preclose.json` |
| 加權跌兩趴多、櫃買跌四趴半 | −2.27%、−4.64% | 同上 | packet `market-pack.provisional.json`（provisional／validation FAIL 標記保留；改約數不等於正式驗證） |
| 正中間那一檔跌快兩趴；上一週不到一趴 | −1.94%；EP64 週 −0.82% | 本週；EP64 週 | sector board；EP64 formal `title-and-description.md` 內部備查（packet）。**非 RSS 公開、非 actual，主稿不說「我講過」** |
| 外資上市四天賣三天、兩千三百多億；投信六百多億 | −2,357.0 億；+645.7 億 | 四日 | market pack（provisional） |
| 禮拜四跌八百多點，跌家數是漲的三倍 | −846.34 點；247 漲／756 跌 | 10/22 | market pack |
| 組裝四家平均漲一趴 | 等權 +1.06% | 四日 | sector board |
| 外資賣台積電三萬八千張；淨買緯創五萬多張、鴻海兩萬多張 | −38,049；+54,631；+20,879 | 10/19–22 | packet raw T86（`packet-metrics.json`） |
| 台燿一成二、智邦一成 | −12.07%、−10.35% | 四日 | sector board |
| 美超微 185–195 億美元（原 145–155）；毛利 12–12.5%（原約一成出頭） | 原 10.4–10.8% | 截至 9/30 季，10/20 美東公告 | Supermicro 官方新聞稿：root 實開、Pi HTTP 200 全文 |
| 外資買緯創從二十號開始，台股收盤時公告未出 | 10/20 外資 +32,813 張 | 10/20 | T86；台股 13:30 收＝美東 10/20 01:30 |
| 穩懋 10/28 14:00 | — | 下週 | 穩懋官方 IR（Pi HTTP 200）＋MOPS otc 一覽；口播「公司現在公告／目前登記」，不寫延期原因、不移原價格窗 |
| 台達電 10/29 15:00 | — | 下週 | 台達官方 IR（root、Pi 實開）＋MOPS sii |
| 光寶 10/30 下午 | MOPS 列 14:00 | 下週 | MOPS sii（SHA `66e69adb…`）；官方活動頁未實開，口播只講「下午」 |
| 聯準會美國 27、28 號開會，台灣 29 號清晨出結果 | FOMC 10/27–28；決策美東 10/28 14:00＝台灣 10/29 02:00 | — | root 實開 Fed 官方會議行事曆與 10 月行事曆全文（`root-calendar-fact-check.md`）。Pi 只讀會議行事曆、未見時刻；以 root 官方時刻頁為據 |
| 十月營收十一月十號前 | 2026-11-10(Tue) | — | 證交法第 36 條（root 實開全文） |
| 第三季財報「接下來各家陸續出來」 | — | — | **R1 刪 11/14 確切期限**：11/14 為星期六，順延適用未完成官方原文確認 |
| 鴻海附檔仍是八月簡報 | `231720260812M001.pdf` | 10/20 會 | packet `editorial-intake.preclose.json`。只說附檔沒有新數字，不推會中沒有新數字 |
| 鴻海比加權多快三個百分點 | +0.41 − (−2.27) = +2.68pp | 10/16→10/22 | sector board。**截至 10/22 觀察**，不作原 10/23 門檻的正式結案 |
| 六家材料載板平均跌將近四趴 | 等權 −3.67% | 四日 | sector board |
| 台積電二十二號收兩千三百八十五，還沒站回 2,550 | 2,385 | 10/22 | sector board；2,550 見 EP64 RSS description |
| 外資二十一號小幅買超、隔天又賣八百多億 | +22.4 億；−816.6 億 | 10/21、10/22 | market pack（provisional） |
| 一百千瓦：五十四伏特一千八百多安培、八百伏特一百二十五安培 | 1,851.9A；125A | 理想直流算例 | `P = V × I`；只說明配電電流，不代表原線材直接適用、總容量或散熱限制消失 |
| 輝達：混合式電源櫃今年下半年、整排集中供電明年；八十多家業者 | 2026H2 hybrid；2027 row power center | 8/11 路線 | NVIDIA 官方：root 實開、Pi HTTP 200 |
| 台達電電源櫃六百六十千瓦 | 660kW | 10/15 公告 | Delta 官方：root、Pi 全文；未列 PO／出貨／產品收入 |
| Wolfspeed：光寶 800V 側櫃與機櫃電源平台 qualification | — | 8/6 公告 | Wolfspeed 官方 URL：Pi 經 Jina 讀官方本文、root 實開 |
| 台達電跌四趴半、光寶跌三趴多 | −4.59%、−3.40% | 四日 | sector board |

## 4. 最強反證與在稿中的位置

1. **規格開放、八十多家參與**：台達的整合展示不能推出獨占或接單領先（第二段「最強的反例，在輝達自己那篇文章裡」）。
2. **價值在層間移動、成熟低壓方案**：舊式分段轉換零件可能被拿掉，客戶也可能續用成熟低壓方案。
3. **量產成本**：整櫃單價高，良率、安裝、保固、售後可能讓毛利落後營收。
4. **美超微不能外推**：品牌整機與代工毛利結構不同；外資 10/20 買超早於公告（第一段）。R1 刪除「可能從代工廠拿走生意」的無證猜想。
5. **排序失效條件**：兩場法說只講願景、電源兩家等權報酬仍贏組裝四家等權（10/22 收→10/30 收）→ 組裝排在電源前面的順序要修（第二段改判點）。

## 5. 同一舊數字的新用途

| 舊數字 | 前次用途 | 本集新用途 |
|---|---|---|
| EP64 週中位數 −0.82% | 賣壓集中 | 對照本週 −1.94%，說明賣壓擴散；不說「我講過」 |
| EP64 鴻海 10/20 投資人會議（RSS 公開） | 下週事件 | 只報附檔仍是八月簡報、截至 10/22 相對加權 +2.68pp；利潤留待鴻海 Q3 財報 |
| EP64 台積電 2,550（RSS 公開） | 高倍數排回條件 | 10/22 收 2,385 未回；高倍數 AI 硬體本週不排回前面。外資一日轉買的聯合條件與高倍數反彈反例屬 draft，不在主稿判中 |
| EP64 穩懋毛利三成（RSS 公開） | 法說驗證條件 | 條件不變，場次依官方 IR 10/28 14:00；Q4 營收季增條件與價格窗只留備查 |
| 美超微毛利率 | Claude 研究：組裝升級證據 | 反例：品牌整機不能外推台灣代工；組裝升級只看緯創自己的 Q3 營益率 |
| 800V／元件合格／整櫃交貨的台達電、光寶比較 | （EP65 DRAFT 未見） | 本集增量 |

## 6. 同集論點重複

- 組裝相對抗跌：第一段一處說明（數字＋外資分歧＋下一個問題）；outlook 只放升級／退回條件；結尾改為下週兩個更新排序的驗證點。
- 三個里程碑與三問：技術段一次；outlook 電源只一句指回。
- 「市場只認出貨」與其換字短引：R1 全刪。
- 機械 `check-script-repetition.mjs` PASS；語意取捨未經新的內容互審（獨立反證 1／1 已用）。

## 7. 未完 formal gate 與欠件（不進口播）

1. **EP65 actual transcript 缺件**：本稿未寫「上一集我說過」；第三段只用本人 10/21 確認交易與 10/23 原話。
2. **EP64 actual transcript 不在 packet**：R1 已刪全部「我講過／我說／我排第二」口述歸屬。公開 description 有的事件直接接回事件；draft 細門檻只在本檔備查。
3. **EP64 五筆 Q2–Q4（台表科、勤誠、弘塑、達發、至上）**：`published_at=null`、`published_urls=[]`，`frozen-calls.json` 寫尚未對外發布。口播不提、不判中或失準。`check-friday-fixed-units.mjs` 因此 BLOCK，為有意保留，不為 checker 放寬原標準。
4. **EP64 研究主線 settlement**：`settlement_ref=null`。口播只說埋伏那一格是現金、零檔股票，未寫正式結算。
5. **穩懋事件價格比較窗口**：EP64 原寫 23 日收→26／27 日收對櫃買；法說改 10/28 後如何比較屬原評分尺，交正式程序。延期原因未核、未口播。
6. **EP66 正式研究主線 issuance、biaotai scan、四象限卡**：不存在；Friday checker BLOCK。
7. **鴻海 10/20 會後內容**：只核到 MOPS 附檔是八月簡報；會中有無新數字未核。原 10/23 收盤門檻因休市未正式結案，主稿只報 10/22 觀察。
8. **除權息**：packet 無預告表，口播只說「下禮拜我不當變數」。
9. **第三季財報申報截止日**：11/14 為星期六，順延適用未經官方原文確認；三份對外文字均已刪確切期限。
10. **台達電持股**：EP59 ASR 有一句「長期持股」，ledger 無登錄；未聽校，不推現持股、不列本人必答、不加揭露句。
11. **南亞 10/23 法說**：未核是否舉行，未口播。
12. **長度**：純文字約 3,000 漢字，只是字數；沒有 EP65 actual 可作字速，不推實測時長，也未為湊長度加段。
13. **market pack provisional**：法人金額只用約數；canonical 落地需重核。
14. `check-recording-ready.mjs`、`check-audience-tone.mjs`、`check-script-focus.mjs`、`cowork-self-review` 未跑或不可跑，原因見 `author-result.json`。

## 8. 主筆四問（自答，不是 PASS）

1. 開場問什麼、正文怎麼答、結尾留下什麼：開場是大部分股票一起退、組裝相對抗跌，提出「出貨成長有沒有留下利潤」；第二段用三個里程碑與三問說明電源下週要聽什麼；結尾留下下週更新排序的兩個驗證點。
2. 每節為何接下一節：第一段市場與美超微反例 → 回顧現金與上週公開事件 → 為何這週講電源 → 一個電流因果 → 兩家不同里程碑 → 反例 → 三問 → 新錢排序與改判點 → 持倉確認。
3. 第一次聽能跟上：800V 只留一個電流因果；台達、光寶各一句做到哪一關；sidecar 譯為「電源側櫃」。
4. 能不能直接錄：固定招呼語、休市 as-of、四類行事曆、上週公開事件、研究主線現金、下週排序、持倉本人確認、固定收尾都在；缺的是第 7 節 formal 項，狀態只能是 MANUAL_CANDIDATE_PENDING_ROOT_FIX_VERIFICATION。

## 9. I2 整合校正（R1 之後，root 既定 integration 第二輪，最後一次有界收尾）

依據：`ep66-R1-root-targeted-verification.md／json`（T17、T18、T21 未閉合）與 `ep66-R1-native-recovery.json`（R1 commit `f0cb4e9fdb34b7678a8cfff66ef787624b1fe8ef`）。基底 `2cfadc6a317d00493f99666c79e416f5e0b96164`（已核 full SHA；R1 八檔 bytes／SHA 與 recovery 相符）。這不是第三稿、不是新的獨立文案互審（1／1 已用），未新增研究、資料、來源或主張，未 reset 任何 r0→r1／attempt／state。

| root 項 | R1 原句（MD 行／TXT 行） | I2 | 理由 |
|---|---|---|---|
| T21 | 「禮拜四一天就跌了八百多點，上市跌的家數是漲的三倍。」（11／7） | 「禮拜四一天就跌了八百多點。」 | 當日家數的 MI_INDEX 原件 body 不在 packet，未核短句刪去；不重抓、不新增來源，不稱原數字錯 |
| T17 | 「下禮拜我用兩件事更新排序」（98／89） | 「接下來我用兩件事更新排序」 | 緯創 Q3 未釘發布日，不把未定日財報綁下週；兩個條件原文不變 |
| T18 | 「…那之後到今天，我沒有再買賣。緯創接下來要對的，就是剛剛講的第三季營益率。」（102／91） | 刪末句 | 第三段只留動作確認：賣奇鋐／英業達、買南亞、緯創留著、10/21 之後無新交易；不重講前段條件 |

正文其餘逐字不變；行數不變（MD 104、TXT 93），只改上列三行。I2 正文 SHA：MD `4831f963d979dedd0262b0f1fae8b1b7fc59d3c4f1c3fd5e1500745f905722e5`（10,678 bytes）；TXT `2a10bc9adaf27e1888e7fe8989b0bcad5a661a3634db8c040498d525609104e1`（10,205 bytes）。MD→TXT 以 `author-result.json` 既有 formatter 重產，byte 相同。diff 與機械檢查原始 argv／stdout／exit 見 `integration-I2-result.json`。

第 3 節「禮拜四跌八百多點，跌家數是漲的三倍」一列為 R1 歷史；I2 口播只剩「八百多點」（−846.34 點，market pack provisional，約數）。`title-and-description.md` 未改（標題、描述與資料日期不含三處文字）；其內部 lint-ignore 備查仍有「上市普通股漲 247／跌 756」一行，屬不唸、不發布的內部備查，本票不改，記為未完見下。

### I2 主筆四問（實讀 I2 版 `EP66-口播稿.txt` 全文後自答，不是 PASS）

1. 開場問什麼、正文怎麼答、結尾留下什麼：開場（TXT 5–11）大部分股票一起退、組裝相對抗跌，問「出貨成長有沒有留下利潤」；第二段（43–75）三個里程碑與三問；結尾（89）「接下來我用兩件事更新排序」：緯創 Q3 營益率、台達電與光寶講到多接近交貨日。I2 後結尾不再把緯創 Q3 綁下禮拜；台達 10/29、光寶 10/30 仍在 TXT 19 有日期。
2. 每節為何接下一節：與 R1 相同。第 7 行刪家數後，「八百多點」仍直接接第 9 行「可是在這種盤裡，有一群相對抗跌」，轉折不斷。
3. 第一次聽能跟上：緯創 Q3 營益率條件只在 81、89 兩處（升級條件、結尾驗證點）；第三段（91）不再第三次出現。
4. 能不能直接錄：不能自稱。三處已按 root 指定落字，但 root 對 I2 小差分的確認仍待；第 7 節 formal 欠件全數照留。狀態只能是 MANUAL_CANDIDATE_PENDING_ROOT_I2_VERIFICATION。

### I2 機械檢查（真跑，非內容互審）

- `check-cowork-style.mjs`（MD＋TXT 一次）exit 0；TXT 被工具判為 `metadata` profile，照實記錄。
- `lint-deliverable.mjs`（MD＋TXT 一次）exit 0。
- `check-humanizer.mjs`（MD＋TXT 一次）exit 0。
- `check-script-repetition.mjs`：兩檔一次呼叫 exit 2（用法只收一檔），照實保留；依用法對 MD 一次 exit 0。TXT 為同一 projection，未另跑。
- 標題未改，沿用 R1 已存標題檢查（含已知 description `[免責]` exit 1），未重跑。
- 未跑：全文研究、新模型、其他 agent、ASR、網路、FinMind、全套 tests、`check-recording-ready.mjs`、Friday checker。

### I2 後仍未完（具名）

- root 對 I2 三處小差分的確認。
- `title-and-description.md` 內部備查「上市普通股漲 247／跌 756」仍未經 MI_INDEX primary 核定（不唸、不發布；本票未授權改該檔）。
- canonical market pack：目前 FAIL 字面是 provisional／盤中禁止 canonical，price_as_of 與法人 asof 為 10/22；不當 manual 內容失敗，也不豁免未核數字。
- system／native／issuance、EP64 五筆公開 calls、EP65 actual、Notion、圖卡、正式 recording gate：照第 7 節保留。

## 10. U29 本人用語指示：去英文直譯／順口修訂（2026-10-23，追加）

依據只有本人原話：「剛剛這個repo無預警斷線，繼續原本的作業外，我剛剛有在你別的對話說我討厭英文直譯過來的文案 像是新錢 ep66的稿子優化一下」。這是 I2 交付後新增的獨立用語指示，不重開工程 integration3、不重設任何 r0→r1／attempt／state，不是新研究，也不是新的獨立文案互審（1／1 已用）。第 1–9 節原文逐字保留；第 8 節與第 9 節「I2 主筆四問」引用的是 I2 舊稿（MD `4831f963…`／TXT `2a10bc9a…`），**不當 current**，current 以本節為準。

- Git base：`4487b6f3322eea55220fef8165021943e3468c04`（`origin/p3/system-completion-20261023`，已核 full SHA；五檔 before bytes／SHA 與 root before pins 全部相符）。
- U29 正文：`broadcast-script.md` 11,069 bytes，SHA `1cd90144639229bdb879ffc116931a345cc626b26b5804f03e5ed644743fef3e`；`EP66-口播稿.txt` 10,596 bytes，SHA `f32cbcf9be333bb9d08b5b1df1b5c834e4b95a5c312a1629641b48b9db43062b`。TXT 由 `author-result.json` 既有 formatter（script SHA `0e4dcab0…`、parser SHA `3da67161…`，皆未改）從 MD 重產，非手改；同一 formatter 對 I2 MD 也重產出 I2 TXT byte 相同。
- `title-and-description.md`：描述第 10 行一字「退→跌」（同類公開用語），5,149 bytes 不變，SHA `7468ab73864d14dd52ac03d3fad0ca7d9af92510916cea746fd7fbf714ee452a`；標題、資料日期與內部備查不動。
- `recording-guide.md`：沒有同類公開文案問題，逐 byte 不變（`2559c52e…`）。
- 改動定位：MD 第 9、13、15、17、19、29、35、45、49、51、53、55、57、63、65、67、71、73、75、77、79、81、83、86、88、90、98 行（行數仍 104）；TXT 對應第 5、9、11、13、15、25、29、37、41、43、45、47、49、55、57、59、63、65、67、69、71、73、75、77、79、81、89 行（行數仍 93）。共 33 處原句→新句與理由，逐條見 `owner-style-changes.md`；argv／stdout／stderr／exit 見 `owner-style-result.json`。
- 不動：固定開場（TXT 1）、固定收尾（TXT 93）、段落順序、三段標題（標題結構由 `voice-edit-verify.py` 鎖住，所以第一段標題「大部分股票一起退」未改，只是不唸的 heading）、兩個 event marker、friday-outlook marker、全部數字、日期、公司、條件與持倉段。持倉段「最後講持倉。上次調整是賣掉奇鋐、英業達，買進南亞，緯創留著。那之後到今天，我沒有再買賣。」逐字未動（TXT 91）。
- 有意保留：TXT 81「跟材料排在同一層」是排序層級，不是供應鏈研究用語；「關卡」「里程碑」「排前面」「改判點」「埋伏那一格」「現金少賺了組裝那一趴」屬自然口語或節目 IP；「除權息，下禮拜我不當變數」「它影響的是美國公債殖利率」原樣保留。

### U29 主筆四問（實讀 U29 版 `EP66-口播稿.txt` 全文 93 行後自答，不是 PASS）

1. **開場問什麼、正文怎麼答、結尾留下什麼。** 開場 TXT 5「這禮拜正中間那一檔跌了快兩趴，是大部分股票一起跌。」接 TXT 11「接下來我想驗的是，組裝廠出貨變多，有沒有真的多賺到錢。」；正文在 TXT 15 用美超微反例說「台灣這幾家的利潤率跟不跟得上，要看它們自己的財報。」，第二段 TXT 69–73 給三問；結尾 TXT 89「一是緯創第三季的營益率，二是台達電跟光寶，講不講得出台上展示的那套東西，什麼時候交到客戶手上。」回到同一組問題。結尾第二點與三問第一項 TXT 69「台上展示的那套東西，有沒有交到客戶手上，講不講得出什麼時候出貨。」現在用同一講法，不再是「講到多接近交貨日」的抽象距離；緯創 Q3 仍未綁下禮拜。
2. **每節為何接下一節。** 結構與 I2 相同：TXT 27 問「為什麼這週才值得拿出來講？」→ TXT 29 回顧「手上還沒放進股市的錢，上禮拜的方向是先留現金。」→ 事件回顧 → TXT 43「前面留了一個問題」（原「第一段留了一個問題」，不唸段落編號）→ TXT 45「這套新架構要解決什麼問題？」→ 電流因果 → 兩家不同里程碑 → TXT 59 反例「客戶付的錢不一定都進電源廠的口袋」→ 三問 → TXT 77 排序 → 持倉。U29 只換句子講法，接續點未移動。
3. **第一次聽能跟上嗎。** 本人點名的「新錢」兩處改成聽得懂的假設：TXT 29「手上還沒放進股市的錢」、TXT 77「如果手上只有一筆還沒進場的錢，要放哪裡，我的排序是這樣。」；沒有改成法人資金流入，也沒有說本人有新資金或新買賣。同類抽象句改成公司生意與成本：TXT 59「原本花在這些零件上的錢，會改花在整櫃的電源系統上，有人多賺，也有人少賺。」；TXT 63「良率、安裝、保固跟售後服務的成本也跟著變高」「我不會拿整個 AI 機房要砸多少錢，去推算電源廠分得到多少營收，要看公司自己報出來，新產品占營收多少。」。代名詞補主詞：TXT 9「外資卻淨買」、TXT 15「台灣這幾家的利潤率」、TXT 81「緯創股價落後加權」。
4. **這份稿能直接錄嗎。** 不自稱。固定招呼語、休市 as-of（TXT 3）、行事曆（TXT 17–25：10/26 休市、穩懋 28 號下午兩點、台達電 29 號下午三點、光寶 30 號下午、聯準會美國 27、28 號開會台灣 29 號清晨）、上週回顧、現金埋伏格、下週排序與改判點（TXT 87）、持倉本人確認與固定收尾都在，數字與條件經 `voice-edit-verify.py` 四項比較不變。仍是 manual 內容供 root 讀稿；第 7 節與第 9 節列出的 formal 欠件全部照留，本次不新增也不消除任何欠件。

### U29 機械檢查（真跑，非內容互審）

- formatter 重產：I2 MD→I2 TXT byte 相同；U29 MD→U29 TXT byte 相同。exit 0。
- `voice-edit-verify.py`（MD、TXT、title 各一次，原稿＝before pin 版）：三次 exit 0，阿拉伯數字、中文數字、標題結構、marker 四項 PASS。工具自己說明 PASS 不代表語意未動，語意由本節通讀與 `owner-style-changes.md` 逐句理由負責。
- `lint-deliverable.mjs`：第一次跑 MD／TXT 各 exit 1，抓到本次新句「展示還不是營收，後面要看的是，東西有沒有…」形成雙重否定形狀；改成獨立兩句後重跑 MD、TXT 各 exit 0。第一次失敗原文保留在 `owner-style-result.json`。title exit 1 為既知 `[免責]`（描述依 2026-09-12 裁示保留免責），與 R1 相同，未放寬。
- `check-cowork-style.mjs`（MD＋title）exit 0；`check-humanizer.mjs`（MD＋title）exit 0；`check-script-repetition.mjs`（MD）exit 0。
- 目前沒有 U29 專用的英文直譯程式 matcher；上列工具不偵測直譯，不能宣稱「去直譯」已自動化驗證。字串掃描只確認 TXT 無「新錢」「新的錢」「錢變貴」等字樣，不證明沒有其他直譯。
- 未跑：full CI、npm install、ASR、音檔、網路、FinMind、新模型或其他 reviewer、Notion、VM、`check-recording-ready.mjs`、Friday checker、`check-audience-tone.mjs`。

### U29 後仍未完（具名）

- 本人尚未讀過、尚未採用 U29 版；尚未錄音、尚未發布；正式錄音 gate 未過，不是 system recording-ready。
- root 對 U29 差分的回收與讀稿確認。
- 第 7 節、第 9 節「I2 後仍未完」各項照留（EP64／65 actual、五筆 calls 公開版本、settlement、issuance／biaotai scan、canonical market pack、穩懋改期後價格窗、audience brief／tone signoff、recording binding、內部備查 MI_INDEX 家數未核）。

## 11. U29-F1／F2 同點修正（2026-10-23，追加；root 逐差分核對後唯一一次）

第 1–10 節原文逐 byte 保留（前綴 28,802 bytes，SHA `735c61bd7e6de00c68e6b8a830e23306927e28341d0df92ccdf5817ac3ac632f`）。**第 10 節描述的是 `835bc4bf56e020302ac608d30225181a14b02fa5` 舊版**（MD `1cd90144…`／TXT `f32cbcf9…`），其中第 3 問引用的 TXT 63「良率、安裝、保固跟售後服務的成本也跟著變高」已被本節取代，第 10 節自審不再是 current；current 以本節為準。這不是新的完整稿、不是新研究、不是新的獨立文案審，不重開工程 I3，不重設 formal r0／r1 或 usage。

- Git base：`835bc4bf56e020302ac608d30225181a14b02fa5`（`origin/claude/ep66-broadcast-script-elthr7`，已 fetch 核 full SHA）；其父為 `4487b6f3322eea55220fef8165021943e3468c04`，原 U29 commit 保留未覆寫。
- 只改兩句，其餘 U29 正文逐字保留（git diff 只有 MD 第 19、71 行，TXT 第 15、63 行；行數仍 104／93）：
  - **F1**（MD 19／TXT 15）：「出貨量變大、毛利率還往上」→「營收預估調高、毛利率也往上修」。已驗的是美超微本季營收初估高於原財測、毛利率初估也提高；營收上修不能推出實際出貨量變多。句子後半「對做伺服器整機的生意是好消息。」以下不動；TXT 13 的區間、日期、未經會計師查核定性不動。
  - **F2**（MD 71／TXT 63）：「整櫃的單價高，良率、安裝、保固跟售後服務的成本也跟著變高，營收先出來，毛利不一定跟著出來。」→「整櫃的單價高，還得顧良率，也要負擔安裝、保固和售後服務的成本。營收先出來，毛利不一定跟著出來。」良率是表現，不是名為良率的成本；新句不斷定這些成本已普遍升高。「就算拿到訂單，量產也有成本。」與後一句「所以我不會拿整個 AI 機房要砸多少錢，去推算電源廠分得到多少營收……」保留。
- 新正文：`broadcast-script.md` 11,081 bytes，SHA `46a5eef915d8669195808f20f930e8202029248970259f666d706967dfa2a540`；`EP66-口播稿.txt` 10,608 bytes，SHA `c094f27be3dd4d8db6bef2abdd312db28bf2bde3179fc2f4aadfcca789da7202`。TXT 由 `author-result.json` 既有 formatter（script `0e4dcab0…`、parser `3da67161…`，皆未改）從 MD 重產，非手改；同一 formatter 對 835bc MD 重產出 835bc TXT byte 相同。

### U29-F1／F2 主筆四問（實讀修正後 `EP66-口播稿.txt` 全文 93 行後自答，不是 PASS）

1. **開場問什麼、正文怎麼答、結尾留下什麼。** 未變：TXT 11「接下來我想驗的是，組裝廠出貨變多，有沒有真的多賺到錢。」是待驗問題；TXT 15 現在講的是已驗事實「營收預估調高、毛利率也往上修」，不再把美超微初估說成出貨量已變大，正好與「台灣這幾家的利潤率跟不跟得上，要看它們自己的財報」的反例方向一致。結尾 TXT 89 兩件事原樣。
2. **每節為何接下一節。** 接續點未動：TXT 61 最強反例→TXT 63「就算拿到訂單，量產也有成本」→同句收在「不會拿整個 AI 機房要砸多少錢去推算電源廠營收」→TXT 65 股價→TXT 67 三問。F2 拆成兩句後，「營收先出來，毛利不一定跟著出來」獨立成句，與 TXT 73「賺不賺得到」的第三問銜接更直接。
3. **第一次聽能跟上嗎。** F1 用「預估調高」「往上修」是台灣財經口語，聽得出是公司預估而非實績，跟前一句 TXT 13「還沒經過會計師查核的初估」一致。F2 把「良率」從成本清單拿出來，講成「還得顧良率」，成本只列安裝、保固和售後服務，且只說「要負擔」，不說「變高」。
4. **這份稿能直接錄嗎。** 不自稱。逐行比對：固定開場 TXT 1、休市 as-of TXT 3、行事曆 TXT 17–25、上週回顧與現金埋伏格、排序與改判點 TXT 77–87、持倉段 TXT 91「最後講持倉。上次調整是賣掉奇鋐、英業達，買進南亞，緯創留著。那之後到今天，我沒有再買賣。」與固定收尾 TXT 93 皆與 835bc 版逐字相同；`voice-edit-verify.py` 數字四項比較 PASS。仍是 manual 內容供本人讀稿；第 7、9、10 節列出的 formal 欠件與具名來源全部照留。

### U29-F1／F2 機械檢查（真跑，非內容互審）

- formatter：835bc MD→835bc TXT byte 相同；新 MD→新 TXT byte 相同，exit 0。
- `voice-edit-verify.py`（MD、TXT，原稿＝835bc 版）：exit 0，四項 PASS；工具自己說明 PASS 不代表語意未動。
- `lint-deliverable.mjs`（MD、TXT）exit 0；`check-cowork-style.mjs`、`check-humanizer.mjs`、`check-script-repetition.mjs`（MD）exit 0。argv／stdout／stderr／exit 見 `owner-style-fix-result.json`。
- 目前新 U29 自動 matcher 不在本票範圍（root 另票處理），本節不宣稱已被自動 matcher 驗過。
- 未跑：full CI、npm install、ASR、音檔、網路、FinMind、模型或子審、Notion、VM、`check-recording-ready.mjs`。

### U29-F1／F2 後仍未完（具名）

- 本人尚未讀過、尚未採用；未錄音、未發布；正式錄音 gate 未過，不是 system recording-ready。
- root 對本修正的回收。
- 第 7、9、10 節「仍未完」各項照留，本次不新增也不消除任何欠件。

## 12. EP66-U30-U35 補稿：柏林 DSX POD、同層比較與瓶頸因果（2026-10-23，追加）

第 1–11 節原文逐 byte 保留（前綴 34,201 bytes，SHA `fb62e9f54e2d1a6470e0e149cc5748fbaef2ddebc1228c04ddd1ed6fcedb16f1`）。**第 8、9、10、11 節的四問都是對舊版正文的自審，屬歷史，不是 current**；其中第 11 節所引 TXT 61、63、89、91、93 等行號已因本節改寫而移位。current 自審以本節為準。這是本人新增 U30／U32／U34／U35 指示的文案票，不是 I3，不重設 R0／R1／I2、formal attempts、usage、nonce、guard 或 state；U33 原因調查由 root 稿後另接，本節不做。

- Git exact base：`2bced0aaf63d1878036e3b07c71ec8411b79af16`（`p3/system-completion-20261023`，full 40 已核）。工單 8 原檔與 22 份 required sources 共 30 個 bytes／SHA 全部相符（收據 `podcast/review/system-completion-2026-10-23/claude/ep66-U30-U35-receipts/`）。
- 本人原話依 `podcast/review/system-completion-2026-10-23/requirements.json`（46,737 bytes，SHA `764bb8e5…1404`）：U30「腳本裡下週誰先表態怎麼沒有對這週的命中」；U32「黃仁勳不是辦完活動了？你們預計是這集還是下一集講解」；U34 緯創轉述；U35「講解一個數字或者公司厲害時，要比較同業比較過往，講解突破時要講解過去跟現在的瓶頸……」。

### 12.1 來源分層（本 session Claude 未開任何網頁）

| 用到的事實 | 事件日／發布日 | 原件與讀取層 |
|---|---|---|
| DSX POD 工廠預整合；運算、網路、配線、機櫃電源、液冷移到工廠；場地準備另行進行 | 2026-10-21(Wed) GTC Berlin | NVIDIA 新聞稿；Pi HTTP 200 全文，衍生可見文字 `cloud/EP66-U32-GTC-pi-research/dsx-official-visible-text.md:59–66`（12,039 bytes，SHA `468404dc…5241f`），不是 raw HTML |
| 「prepared site」現場部署六個月→最快 14 天 | 同上 | 同上 :59、:61 |
| 2027 年初全球交付為目標；合作名單含 Delta、Wistron、Foxconn (Ingrasys)、QCT；本份未列 LITEON | 同上 | 同上 :60、:69 |
| 傳統建置：裝機櫃、拉線、逐步驗證，延誤推遲開機 | 2026-10-21 | NVIDIA 技術文章；root 委派 primary worker 實開，`podcast/review/system-completion-2026-10-23/cloud/EP66-U35-DSX-technical-root-native.json`（17,488 bytes，SHA `72d574ab…f23f`）JSON 字串解析後正文 L33 |
| 核心貨櫃電力輸入採標準 800VDC 設計，從保護、配電、接地到機櫃連接；上游由 partners 依場地設計 | 同上 | 同上 L68–69；Pi `technical-scope-addendum.md`（2,839 bytes，SHA `b2502ff1…9d627`）採用 |
| 到場仍要接外部電、水、網路並完成驗收；工作沒有消失 | 同上 | 同上 L74–76、L83–87 |
| 台達 OCP 660kW、光寶 Wolfspeed SiC 資格、八月路線圖、80+ 業者 | 2026-10-15／08-06／08-11 | 沿 `sources.json` 原 official_web_sources，未重讀 |

推論句（「如果這條路走得通」「可能更值錢」「也可能」「要看」「如果真的交得比較早」）都帶條件；無一句寫成已發生的訂單、毛利或客戶降價。

### 12.2 變更位置（只有第二段電源那一塊）

- MD 51–89（原 51–81）／TXT 43–81（原 43–73）改寫；MD 1–50（標題、第一段全文含開場與收在「為什麼這週才值得拿出來講？」的橋接句、第二段回顧至「誰先表態」引言）與 MD 91 起（「二十九號台達電先講」、`friday-outlook` 排序、改判點、回到開場、第三段持倉、收尾）逐 byte 未動。驗證：第一段正文 SHA `432618e5…20efe`、第三段 SHA `e20372b9…c8a4` 皆與工單相同；三句固定句在 MD／TXT 各出現一次。
- 刪去：54V／100kW／1,852A／125A 重算、「這套新架構要解決什麼問題？」「為什麼要拉到八百伏特？」兩個自問，以及「展示還不是營收。後面要看的是……」重述。800V 機制縮成一句（同功率、電壓拉高、電流變小；仍要 DC 對 DC 降壓與耐壓、安全、散熱）。保留值未變：八月路線（今年下半年混合式電源櫃、明年整排集中供電）、660kW、80+ 業者、四趴半／三趴多。
- 新增：柏林 10/21 DSX POD 新事實（TXT 43、47）、14 天兩個限制與 2027 年初目標（TXT 49）、800VDC 輸入介面的層級與不能推出的事（TXT 51）、台灣合作夥伴名單與光寶未列名的解讀邊界（TXT 53）、交付競爭的改變（TXT 55）、台達本週新增具名（TXT 59）、生意影響與代價（TXT 65）、客戶少等（TXT 71）、第一問加平台目標與公司交期之分（TXT 77）、第三問加整合搬進工廠後成本歸屬（TXT 81）。
- 篇幅：TXT 10,608→13,176 bytes，漢字約 3,125→3,840，行數 93→101；增加約兩分半。取捨：刪掉電流重算與兩段自問、把「營收先出來，毛利不一定跟著出來」與量產成本併入生意影響段，避免在原稿後再堆一堂課。

### 12.3 U35 因果鏈逐環對照（正文原句）

1. **同層與過往對照**：過往＝TXT 47「以前蓋 AI 機房，機櫃運到現場，才一櫃一櫃裝、拉線、接水管，最後整座再驗一次」；同層＝TXT 63「我比的是到目前為止，兩家的公開資料各自證明到哪一步，技術誰強誰弱，這幾份資料比不出來。」台達（TXT 59：OCP 整合展示＋本週具名）對光寶（TXT 61：元件合格；TXT 53：本份未列名，看光寶自己的資料）。緯創、鴻佰、雲達只同列為名單，不比純度（無同期同口徑資料）。
2. **舊瓶頸**：TXT 47「電、冷卻、網路互相牽動，哪一段慢了，整座就晚開機。」電力側的舊瓶頸：TXT 45「很多機房是現成的，要升級，得先把電送得進去」。
3. **新做法**：TXT 47 工廠接好測好、現場同時整地拉電；TXT 51 核心貨櫃 800V 直流輸入介面。
4. **還剩的瓶頸**：TXT 49「場地備妥以後、現場這一段」「明年初開始在全球交付，這是目標」「到了現場，也還要接外面的電、水跟網路，再驗收一次」；TXT 51 誰供應、何時量產未定；TXT 45 仍要降壓、耐壓、安全、散熱。
5. **公司／產業與客戶影響〔條件推論〕**：TXT 55 競爭改看整套交付；TXT 65 能力可能更值錢、代價（備料、庫存、良率、保固售後）；TXT 67 零件被取代、低壓方案；TXT 69 開放生態系、總整合商或客戶不一定讓利；TXT 71 客戶少等、早開機、價格要看成本跟競爭。
6. **收回原三問與失效條件**：TXT 77／79／81 三問；TXT 83 升級條件與只講願景時的處理；TXT 85–95 排序與改判點原樣。

反向必擋自查：TXT 全文 0 次「七台」「504」「四個月」「只為」「純粹」「證實」「新錢」「一筆新的錢」「錢變貴」；無「柏林證實台達 800V 量產」，無「DSX 沒有 800V」；有 prepared site 前提與 2027 年初目標；名單未當訂單；未用本地 PNG 或價格指數做任何命中判斷。

### 12.4 U30：五檔逐筆責任與具名缺口（不進口播）

親代是 EP64（10/16 週五），不是 EP65。CASH 已在口播回收（TXT 29、39），CASH 與五檔不是同一分母，不能吞掉五檔責任。依 `cloud/EP66-U30-prior-call-audit/audit.json`（SHA `41126dca…d89d35`）：

| call | 原方向 | profile | 10/16→10/22 研究價格 | 已核層 | 缺件 |
|---|---|---|---|---|---|
| 台表科 6278 | 已發動 · 追高別上 | q2-no-chase@2（超額 ≤0 中） | 298.5→290.5，−2.680067% | 原凍結方向、call_id、價格 | 公開母體；加權報酬指數；正式窗口結算 |
| 勤誠 8210 | 雙賣，流出要避 | q3-flow-out@1（超額 <−2pp 中，±2 平手） | 834→764，−8.393285% | 同上 | 同上 |
| 弘塑 3131 | 雙賣，流出要避 | q3-flow-out@1 | 2190→1985，−9.360731% | 同上 | 同上 |
| 達發 6526 | 看戲別當佈局 | q4-divergence-avoid@3（還原報酬 <5% 中） | 783→778，−0.638570%（數值 <5%） | 同上 | 公開母體；正式窗口與六位小數 reveal row |
| 至上 8112 | 看戲別當佈局 | q4-divergence-avoid@3 | 84.1→83.8，−0.356718%（數值 <5%） | 同上 | 同上 |

- **`U30_PUBLIC_MOTHER_UNVERIFIED`**：`published_at=null`、URL／版本空；frozen 標「尚未對外發布」；EP64 口播說名單「放在卡片上」；本機 PNG SHA 與 formal assets 不等；IG：開發機程式 HTTP 429 是取得失敗，Cloud 代理 CONNECT 403 未到 IG（`EP66-U30-IG-Claude-readonly/result.md`），Chrome HTTP_FAILURE、OpenCLI 未連線沿 root 原讀回。皆不證明未發布。
- **`U30_Q2_Q3_TAIEX_TOTAL_RETURN_MISSING`**：留存 market pack 只有價格指數；Q2／Q3 不算超額。
- **`U30_FORMAL_WINDOW_SETTLEMENT_MISSING`**：無 EP64→EP66 definition-lock／reveal／settlement；原終點 10/23 遇休市；Q4 雖數值低於 5%，正式 reveal row 與母體仍缺，不宣判。
- 內部草段：`U30-prior-calls-internal-draft.md`，標 `INTERNAL_MANUAL_DRAFT_NOT_PUBLIC_SETTLEMENT`，不串進 MD／TXT／標題。

### 12.5 主筆四問（實讀本版 `EP66-口播稿.txt` 全文 101 行後自答，不是 PASS）

1. **promise：開場問什麼、正文怎麼答、結尾留下什麼。** 第一段收在 TXT 27「那 AI 機房的電源，八月就有消息了，為什麼這週才值得拿出來講？」。本版第二段先用 TXT 43 把柏林 10/21 的 DSX POD 列為本週新增，再在 TXT 55 正面回答：「所以這週值得講的，除了電壓的路線圖，還有整套東西怎麼交。」結尾 TXT 97 兩件事（緯創營益率、台達／光寶講不講得出交期）原樣，正好接 TXT 77「要聽的是公司自己講哪個產品、什麼時候交、客戶驗收了沒有」。本集比原版多了：本週柏林新事實、14 天的前提、2027 年初是目標、800V 輸入介面的層級、客戶端的影響。
2. **sequence：每節為何接下一節。** 800V 機制（TXT 45，電送不送得進去）→柏林交付方法（TXT 47，整套怎麼交）→數字限制（TXT 49）→兩者關聯與不能畫等號（TXT 51）→名單（TXT 53）→所以競爭改看什麼（TXT 55）→兩家各在哪一關（TXT 57–63）→生意與代價（TXT 65–69）→客戶（TXT 71）→股價（TXT 73）→三問（TXT 75–81）→升級條件（TXT 83）→排序（TXT 85–95）。每一段回訪舊題都有新用途：八月路線圖從主角降成背景一句，660kW 換成「這禮拜又出現在 DSX POD 的合作名單上」的新證據層。剩下的重疊：TXT 65 一般性的「保固跟售後也要自己負責」與 TXT 69 台達特定的「驗收、庫存、售後的成本，也可能比較多攬在自己身上」有部分重疊；後者是原反例與排序依據，保留，前者是產業層面的代價，兩者主詞不同。
3. **listener：第一次聽能跟上嗎。** 新名詞只有 DSX POD 與 GTC，TXT 43、47 先說「輝達在柏林的 GTC 大會」「輝達給合作廠商的一套參考設計」再講細節；過去／現在用「機櫃運到現場才一櫃一櫃裝」對「先在工廠裝進模組化的貨櫃裡，接好、測好再出貨」，聽得出差在哪。數字只有「六個月」「十四天」「明年初」三個，緊接兩個限制。同業比較講清楚比的是公開資料證明到哪一步（TXT 63），不比純度、不比功率大小。客戶影響停在少等、早開機，價格只說要看成本跟競爭（TXT 71）。
4. **delivery：這份稿能直接錄嗎。** 不自稱。固定句逐字：TXT 1「大家好，歡迎收聽韭菜之聲，我是奎叔。」、TXT 99「最後講持倉。上次調整是賣掉奇鋐、英業達，買進南亞，緯創留著。那之後到今天，我沒有再買賣。」、TXT 101「韭菜之聲，祝大家買進就漲停，賣出就跌停。我是奎叔，下禮拜三見。」；第一段日曆（10/26 補假、WIN 28 14:00、台達 29 15:00、光寶 30 下午、FOMC 美國 27／28 台灣 29 清晨）與排序、改判點未動。標題不變，描述加一條柏林 bullet 與資料日期 DSX 口徑，免責仍留描述。**仍有 U30 三項具名缺口與第 7、9、10、11 節所列 formal 欠件**；五檔回收不在本版口播。owner_adopted／recorded／published／formal／system_recording_ready 皆 false。

本節綁定（四問所引全部對應此版）：

- `broadcast-script.md` 13,649 bytes，SHA `069cf5a15da2c56ffbedec871a3f941d81441f610d80e8db2e93dabcb0994597`
- `EP66-口播稿.txt` 13,176 bytes，SHA `356557344c97d2d17de2d062a9ef2078711641e26dd8a5da891a2b027e99f314`（既有 formatter `0e4dcab0…`、parser `3da67161…` 皆未改，從 MD 重產，byte 相同；同 formatter 對 base MD 重產出 base TXT `c094f27b…` byte 相同）
- `title-and-description.md` 5,884 bytes，SHA `fccb54a30497af8f93ceb1db228e8e2528e198f399a6fe3b8d1764472638d9cc`
- source：`sources.json` 24,428 bytes，SHA `e11db2bf41dd9bc95108c301704aeb20a660c30e6bdaf8148cd1bbd528f98d6c`（原鍵全保留，只追加 `ticket_EP66_U30_U35`）

### 12.6 機械檢查（真跑，cwd `podcast/`；非內容互審）

- `check-cowork-style.mjs` MD＋TXT exit 0；`lint-deliverable.mjs` MD exit 0、TXT exit 0；`check-humanizer.mjs` MD＋TXT exit 0；`check-script-repetition.mjs` MD exit 0。
- **第一個失敗保留**：第一次 `lint-deliverable.mjs` 對 MD／TXT 各 exit 1，兩項 [雙重否定]（「沒有，文章沒有」「不能因此說它沒有」），改寫兩句正文後重跑通過；checker 未動。第二次 title 的 `check-humanizer.mjs` exit 1（我加的資料日期句含「不等於」），改成「名單只表示合作，未載明訂單、分工或金額」後 exit 0。收據 `checks/iter1/`、`checks/iter2-title/`。
- title 的 `check-cowork-style.mjs` 與 `lint-deliverable.mjs` 仍 exit 1，唯一 finding 是描述裡的免責句（spoken-disclaimer／[免責]）；base 2bced0a 同檔同樣 exit 1（`checks/base-title/`），屬 2026-09-12 裁示保留在描述的已知分類，不刪免責、不放寬 checker。
- 未跑：full CI、npm install、VM、音檔、ASR、新 API／FinMind、網路 refresh、模型或其他 agent、Notion、Artifact、發布、`check-recording-ready.mjs`、Friday checker（五檔仍不念，原 BLOCK 照舊）。

### 12.7 本節後仍未完（具名）

- `U30_PUBLIC_MOTHER_UNVERIFIED`、`U30_Q2_Q3_TAIEX_TOTAL_RETURN_MISSING`、`U30_FORMAL_WINDOW_SETTLEMENT_MISSING`。
- U34 轉述未核：Berlin 影片 `v-NGxyPjcrE`／DSX 段 `R3x_MFzpUTQ` 字幕 200／0 bytes、get_transcript 400 FAILED_PRECONDITION；稱讚原話、only／dedicated 主詞、四個月口徑、一次七台機櫃未核，不代表本人聽錯。
- root 回收與本人讀稿；U33 原因調查（root 另接）。
- 第 7、9、10、11 節「仍未完」各項照留，本節不新增也不消除。狀態：`GTC_CONTENT_UPDATED_U30_SOURCE_GAP_PENDING_ROOT_REVIEW`。

## 13. 本次新 U35 文案票唯一窄 R1（2026-10-23，exact base `8cc62bc4b60d0e2c32ff44ff7253e8012f34ddf0`）

本節只追加；第 1–12 節 49,221 bytes 前綴逐 byte 保留（SHA `97207bd9…94597`）。這不是整稿、不開 I3、不 reset 任何 formal R0／R1／I2／attempt／usage／state，也不替 root 宣告採用。只有這一輪。

### 13.1 root 全文審兩個理由（原文照錄要旨）

- **A**：「明年初開始在全球交付，這是目標，現在還沒有量產出貨」——primary 只證 early 2027 是目標，不證當下全部未量產／未出貨；改成「目標＋實際交付待核」，不作否定實績。
- **B**：「保固跟售後也要自己負責」——整合前移可能增加備料／庫存／良率／保固售後風險，但未揭合約分攤，不能無條件斷言全由某廠自己負責；保留條件風險，責任由合約／公司資料再核。

### 13.2 修正位置與 exact 兩句 diff（其他字、段落、數字、條件原樣）

- **A** MD 57／TXT 49：
  - 前：「第二，輝達講的是明年初開始在全球交付，這是目標，現在還沒有量產出貨。」
  - 後：「第二，輝達講的是明年初開始在全球交付，這是對外公開的目標；實際交貨跟不跟得上，還要再看。」
  - 同段 prepared site、六個月→最快十四天、非空地全案、到場仍接電水網與驗收，逐字未動；不說已量產／已出貨，也不補另一個未知事實。
- **B** MD 73／TXT 65：
  - 前：「可是代價也一起搬過來：要先備料、壓庫存，還得顧良率，保固跟售後也要自己負責。」
  - 後：「可是代價也可能一起搬過來：要先備料、壓庫存，還得顧良率，保固跟售後的責任也可能變多；這些到底誰扛哪一段，要看合約怎麼分，還有公司自己怎麼講。」
  - 前句「如果這條路走得通……可能更值錢。」與後句「整櫃的單價高，營收先出來，毛利不一定跟著出來。」逐字保留。

### 13.3 7 檔同類搜尋（對 8cc 7 份候選產品）

- 搜「量產／出貨／交付／自己負責／售後／保固／攬在／備料／庫存／良率／2027」及英文 not yet／warranty／inventory／responsib 等：A／B 同類無條件斷言只在 MD 57／73、TXT 49／65 兩句，加上本檔第 289 行（§12.5 第 2 問）引用的 B 舊片語。
- `recording-guide.md` 67「不要說成已量產」、`title-and-description.md` 21「未載明個別供應商、訂單或量產」、`sources.json` `early 2027 worldwide delivery target`／`does_not_establish`：皆正確的不外推，不是 A 的否定實績，也無 B 的責任斷言，**原樣不改**。title、U30 內部草段原樣。
- **§12.5（第 286–299 行，第 2 問在第 289 行）是 8cc 舊版四問，已被本 R1 取代**：其第 2 問所引「保固跟售後也要自己負責」已不在現行稿，綁定的 MD `069cf5a1…`／TXT `35655734…` 也已不是 current。歷史內容保留不覆寫，僅以本節 13.5 為現行四問。

### 13.4 本版 pins 與重產

- `broadcast-script.md` 13,775 bytes，SHA `d3ab6503929234193c50a59be87dedbb021ad4164adf5bd9131267045fe98387`
- `EP66-口播稿.txt` 13,302 bytes，SHA `f6a0a1589263c9972e4f05cb185288a14c1a965231b0db359d06963ad6741f67`：既有 formatter（`0e4dcab0…`，parser `3da67161…` 未變）從新 MD 重產，非手改；同 formatter 先對 8cc MD 重產得 8cc TXT 13,176B／`35655734…` byte 相同。
- `title-and-description.md` 5,884 bytes `fccb54a3…cc` 未變；`sources.json` 24,428 bytes `e11db2bf…6c` 未變；`recording-guide.md` `5e4c6cc5…af`、`U30-prior-calls-internal-draft.md` `346a1a59…fe` 未變。
- 機械檢查各一次（cwd `podcast/`，收據 `system-completion-2026-10-23/claude/ep66-U30-U35-receipts/R1/native/checks/`）：check-cowork-style MD＋TXT exit 0；lint-deliverable MD exit 0、TXT exit 0；check-humanizer MD＋TXT exit 0；check-script-repetition MD exit 0。本輪無失敗輪；title 未變不重跑。機械 PASS 不等於內容、錄音或正式通過。

### 13.5 最後全稿通讀後的四問（實讀本版 TXT `f6a0a158…` 全文 101 行）

1. **promise。** 第一段仍收在 TXT 27「那 AI 機房的電源，八月就有消息了，為什麼這週才值得拿出來講？」，TXT 55「所以這週值得講的，除了電壓的路線圖，還有整套東西怎麼交。」作答；結尾 TXT 97 兩件事未動。A 改後，TXT 49「這是對外公開的目標；實際交貨跟不跟得上，還要再看。」正好接 TXT 77「輝達說的明年初是平台的目標，要聽的是公司自己講哪個產品、什麼時候交、客戶驗收了沒有」，承諾從「現在沒出貨」的否定改成下禮拜要驗的待核項，前後一致。
2. **sequence。** 800V 機制（TXT 45）→柏林交付方法（47）→數字兩個限制（49）→介面與時程不能畫等號（51）→名單（53）→競爭改看什麼（55）→兩家各在哪關（57–63）→生意與代價（65–69）→客戶（71）→股價（73）→三問（75–81）→升級條件（83）→排序（85–95）。B 改後，TXT 65「這些到底誰扛哪一段，要看合約怎麼分，還有公司自己怎麼講」成為 TXT 81「測試、安裝、保固的成本落在誰身上」這個法說問題的鋪墊；TXT 69「台達電整合的範圍大，驗收、庫存、售後的成本，也可能比較多攬在自己身上」也是條件句，兩處不再一斷言一條件。殘留觀察：TXT 65 一句內兩個「也可能」、TXT 69 再一個，口語可接受，未為此再改字。
3. **listener。** 新名詞仍只有 DSX POD、GTC，先解釋再講細節；數字仍是「六個月」「十四天」「明年初」三個。A 句沒有內部查找工序字眼，聽眾聽到的是「目標」對「實際交貨」；B 句用「誰扛哪一段」「合約怎麼分」，第一次聽能懂責任要看分工，不必知道資料出處。
4. **delivery。** 不自稱可錄。固定句逐字：TXT 1「大家好，歡迎收聽韭菜之聲，我是奎叔。」、TXT 99 持倉句、TXT 101「韭菜之聲，祝大家買進就漲停，賣出就跌停。我是奎叔，下禮拜三見。」；日曆、排序、改判點、U29、標題未動。五檔不判命中／失準，不拿 PNG 當公開母體，內部草段未串入口播。

### 13.6 本 R1 後仍未完（具名）

- `U30_PUBLIC_MOTHER_UNVERIFIED`、`U30_Q2_Q3_TAIEX_TOTAL_RETURN_MISSING`、`U30_FORMAL_WINDOW_SETTLEMENT_MISSING` 照留。
- §12.7 的 U34 轉述未核、U33 原因調查（root 另接）、第 7、9、10、11 節各項照留，本節不新增也不消除。
- candidate 僅供 root 驗收：owner_adopted／recorded／published／formal／system_recording_ready 皆 false。root 回收後決定是否採用。


## 14. 本人 U36：口播先交，五檔回顧補入（Codex root 人工補段）

這段由 root 直接編寫並核對，沒有冒稱真Claude新增版本或第二次R1。本人明確說每週發布；依既有EP64五檔原方向與已核10/16→10/22價格，補入本週回顧。正式統計及exact公開卡面存證留內部，不再當本次人工口播的前置；未改正式scanner、settlement、nonce／guard或已錄事實。

當版全文保留原GTC／U35、日曆、持倉、開收尾、下週排序及改判點；唯一差分是第二段新增五檔回顧。台表科跌2.7%與大盤接近；勤誠跌8.4%、弘塑跌9.4%，避開提醒有對上；達發跌0.6%、至上跌0.4%，小跌但相對抗跌。沒有報「五中五」或把價格指數代入原正式超額報酬判決。

四問逐項重讀：
1. 本集新增什麼？五檔原提醒與本週已核表現逐項回收，指出強弱差別，不再只講CASH與下週。
2. 有沒有不支持的斷言？沒有把小跌一律算命中，達發／至上明說相對抗跌；不宣稱接單、排他或正式率。
3. 能不能直接念？新增段落為台灣白話，數字四捨五入已核，口播不塞IG／schema／工程審核說明。
4. 全文是否一致？相同段落插入MD與TXT，移除新增段後皆逐byte回到上一版；原GTC範圍、條件、排序、持倉不變。

當版MD SHA256 `e949660ed3601d1b58b794f3edc00b723781105c09c714ddee9de10de6c5f5d6`；TXT SHA256 `643cd4d51b90a8ba8255be5496b8f4b8fab00a69210915f8a0c13416e3460a14`。兩檔既有口吻lint一次exit0，五筆算式與原正文保全通過，見`../U36-manual-checks/check.json`。這是本次人工內容核對，沒有代填採用／錄完／發布或系統gate。
