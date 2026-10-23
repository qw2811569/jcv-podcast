# EP65／EP66 狀態與 2026-10-23 休市核查

EP65 已錄完且已公開上架；正式 registry 已接班到 **EP66／2026-10-23／fri／in_production**。本人最新更正為「講錯，是要錄ep66」，因此可準備 EP66，保留 EP65 已錄原件。

本線為本機工作樹協作，未啟動模型、製作 job 或 Codex 原生 Cloud 工單。所有新增檔案均限於本輪folder；已追加供研究的source readback封包、native transport、唯讀payload與Notion讀回。

## 核查環境與時間

physical cwd：`/home/chenkuichen/app/jcv-podcast`；repo：`https://github.com/qw2811569/jcv-podcast.git`；host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。開工及正式唯讀前的 shared-context check 均 PASS，revision 84，state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`。

- 官方 RSS 擷取：2026-10-23 12:38:01.691327 +0800。
- 正式 identity／registry／錄製保護唯讀：12:39:56.533353 +0800。
- 正式 EP66 preclose／日曆／主線 index 定點唯讀：12:40:36.161947 +0800。
- 土地銀行網頁讀取區間：12:38:00–12:38:39 +0800。Web 工具未提供逐頁秒級 request 時間，故保留區間，不補造秒數。
- 正式唯讀沿既有 `podcast/review/formal-cutover-2026-10-15/remote-bridge-exec.mjs`；只在記憶體調整輸出到 stdout 與注入唯讀 Python，未修改 helper。正式 metadata 精確命中 `jcv-dev / jcv-dev-joyce-20260605`；兩筆 transport 均 exit 0、closedObserved=true。原生輸出、transport、payload 與 SHA 全保存在同名 JSON 的 `formal_native.probes`。

## 三種狀態不能混用

| 層級 | 已核對事實 | 證據 |
|---|---|---|
| 正式目前 | EP65=published；EP66 是 active，日期10/23、fri、previous_published_episode=ep65、in_production | 正式 `podcast/episode-registry.json`，SHA `b8d019b3214b32d8739e1607db63b7ab8ef3bb1c905b6c3055b8daf6b167078d`；本 JSON `formal_native.probes[0].data.documents["episode-registry.json"]` |
| 正式錄製保護 | EP65 recording-completed marker 仍存在，SHA與10/21原回執一致；EP65 recording-binding 不存在 | 正式 `podcast/ep65/cowork/recording-completed.json` SHA `2c443fa0082981152d66980473f7579e793daec784184c47617ec0a1cf88398c`；本 JSON native probe 0 |
| 本地開發 | canonical registry active仍ep64，ep64=in_production，無ep65/ep66 entry；`podcast/ep65`不存在 | `podcast/episode-registry.json:3,251–261`；SHA `33d91141d65bbcd0a39cd512e49c9b79b433dd2634fd3a9d87fa5cab1e42008e` |
| 本地人工成品 | EP65人工稿與圖卡已交；本人10/21確認已錄完 | `podcast/review/ep65-recording-2026-10-21/completion-report.md:22–29`；舊正式停止回執 `podcast/review/construction-execution-2026-10-21/resume-20261021/formal-recording-stop-result.json:1` |
| 公開目前 | EP65 同一 RSS item 精確命中 title前綴、guid、pubDate、enclosure；EP66當下未列在此feed | 下列 Firstory 官方 RSS；未下載音訊，未把description當逐字稿 |

10/21 的停止回執當時寫 published=false，該歷史回執不改。本輪公開與正式目前回讀已證明後來發布，不能繼續沿舊記憶稱「尚未發布」。公開上架也不補造錄前 gate、音檔 binding、Notion或正式圖卡驗收。錄後保護契約見 `podcast/cowork-workflow.md:180`。

## 官方公開 EP65

[Firstory 官方 feed](https://feed.firstory.me/rss/user/cmmlxzdca1gpj01y9fau407u4) HTTP 200，524642 bytes，SHA `860d6f63c7d64ba2d22416ddb6be006962574233c977780bc7a8708dfb56103d`。官方 self-link 來自舊原件 `podcast/review/ep65-recording-2026-10-21/firstory-rss-current.xml:1`；該XML只有一長行，本輪以XML parser讀取，避免將description當逐字稿。

- 題名：**EP.65｜美超微狂出 195 億美金拯救反彈！美債高掛下，10/28 FOMC 前必須留意的 3 條界線。**
- guid：`cmvi908l0074h01yd33i745mg`。
- 發布：`Wed, 21 Oct 2026 15:11:49 GMT`，即 **10/21 23:11:49 +0800**。
- [官方單集頁](https://open.firstory.fm/story/cmvi908l0074h01yd33i745mg)，enclosure存在且為audio/mpeg；未請求音檔。
- 本feed當下 EP65 精確item=1，EP66=0。EP66公開題名尚無證據；正式日期已由registry確認為10/23。不能以item總數推集號或發布。

## 10/23 是颱風臨時休市

[土地銀行10/22當次公告](https://stock.landbank.com.tw/Index_CH/Index_Detail.aspx?ct=1&id=P0066&n=P0054&open=5025)標題「115/10/23颱風天休市公告」，網頁擷取行69–84：因薔琵颱風，10/23證券及期貨全日休市，交割與申購相關款項作業順延。[中央社10/22 20:39報導](https://www.cna.com.tw/news/afe/202610220388.aspx)亦報導證交所、櫃買中心宣布兩市場全日休市。

[TWSE天然災害處理規則](https://www.twse.com.tw/zh/clearing/suspended.html)可交叉支持台北市全日停班對集中市場的影響；它是一般規則。[TWSE年度表](https://www.twse.com.tw/zh/trading/holiday.html)的光復節補假為 **10/26**，不能拿來解釋10/23。

**來源缺口：兩輪研究內未取得TWSE／TPEx各自當次臨時公告原件URL。** 這不代表公告不存在。當次銀行官方公告與中央社已足以支持內容上明說今天颱風休市；正式machine calendar／開獎如要求交易所原件，仍須由producer補齊，不能把年度表冒充臨時公告。

本週最後已有完整市場列的交易日為 **10/22(Thu)**：正式 `ep66/editorial-intake-sources/preclose/market-pack.provisional.json`，baseline=10/16，as_of=10/22，10/19–22含兩市列；擷取標記10/22 18:30:03。本線只讀既有原件，未重播全部官方raw或宣告market gate通過。

## 可安全接續與剩餘缺件

- 可立即做EP66 prior-debt盤點、10/22凍結來源研究、上下游比較及事件原文核對；既有preclose須沿同版來源SHA，先看brief可消費狀態。
- prior-debt須用實際公開逐字稿；EP65的RSS題名／description只能作節目metadata，不能代替actual transcript。
- 10/21本人交易確認只可當10/21的歷史揭露；不能因此聲稱10/23無新交易或目前持倉未變。
- 正式EP66只有preclose來源與年度日曆，本輪所查canonical research/writing brief、market-pack、reveal-daily與EP66主線index entry均未具備。現有年度日曆沒有10/23臨時休市；這是正式開獎要先解的具體缺件。
- 後續工序、正確既有CLI與Done／退件邊界見同目錄 `ep66-production-preflight.md`。

codebase-memory查到的圖generation較舊，相關coverage為metadata_changed／not_tracked；本報告改以逐檔現讀及native回讀為證，不作完整圖覆蓋主張。未改registry、binding、Notion、正式檔案、timer、job或外部checkout。


## 12:48原料交付補充

完整原料封包為同目錄 `ep66-source-readback.json`：72檔、raw 5,513,584 bytes，base64封包7,382,080 bytes（低於8MiB），SHA `ddee369ab5f511a92554d5c8ce0bffb6b489a14fd93f7dd8d2f222e938fef356`。逐檔base64解碼、bytes與SHA全部PASS；摘要在 `ep66-source-readback-summary.json`。依root追加裁示，capture單檔上限由1MiB改為4MiB，產品source gate未變。

EP66 `sector-board.preclose.json`真原件1,752,560 bytes、SHA `1f26827b04f69a4a406ccf694698a2fa48bfc2c920c0bfca62bec5026be0c6ed`已取回，與preclose receipt精確一致。封包另含可取得的content-addressed官方raw witnesses；未取到或超過總預算者逐檔列gap，沒有宣告全部source gate通過。兩次capture transport exit0，原生JSON／transport／Python payload均保留。

EP64 `research-mainline-shadow-issuance.json`真原件已讀回，calls只有一筆 `kind=CASH`，股票calls為0；該集是主動零檔，不能改稱漏發。它的歷史年度calendar原預定10/19→10/23，原件不回改；本週實際結算仍須處理10/23臨時休市。

Notion搜尋找到EP65頁 `40041c31-5276-80b6-95f2-cd14d14e6f00`，標題 `EP.65｜`，正文是完整稿件文字；頁面回傳未附ASR／SRT／音檔binding或實錄逐字稿來源。只視為稿件候選，不能稱actual。原生唯讀回執在 `ep65-notion-readonly.json`。本地 `podcast/ep65`、`podcast/data/transcript-proofread/ep65`、`podcast/data/notion-transcript-sync/ep65`均不存在；這是指定scope的缺件，不是全主機沒有ASR的宣稱。review內既有口播txt／draft／research和10/21本人原話已納封包，口播與draft明標DRAFT。未重轉錄、未下載音訊、未改Notion。
