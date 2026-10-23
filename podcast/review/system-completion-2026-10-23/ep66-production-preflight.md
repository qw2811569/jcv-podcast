# EP66 錄前 producer 工單（2026-10-23，唯讀盤點）

**結論：今天要錄的是EP66；正式已建立正確集號，不再重寫EP65或再rollover。** 研究可立即啟動。今天因薔琵颱風休市，市場截至10/22；正式開獎的臨時交易日曆證據仍缺，不能造出10/23收盤。本工單沒有執行任何製作、模型或狀態寫入。

核查時間：2026-10-23 12:39:56及12:40:36 +0800。完整native回執、payload、transport、SHA及公告URL見同目錄 `episode-state-audit.json`。source flags依本工作樹現行CLI parser核對，以下命令未在正式機執行；正式工具版本本輪未逐檔hash回讀。

## Owner、相依與範圍

- 內容owner：root安排的Claude真Cloud EP66線，依既有launcher與現行 `cowork-workflow.md` 主筆契約；本線只交原件及可執行工單。
- Code producer owner：接續本線者負責當版原料／來源日期、EP64舊calls結算、機械錄前驗收。主線正式issuance仍是獨立lane，不以一份節目稿代替。
- 寫作啟動前要讀 `podcast/INDEX.md`、`cowork-workflow.md`、`editorial-method.md`；選主張後才建audience brief。EP66為fri，不套Wednesday產業地圖gate。
- 操作位置須精確區分：開發是jcv-code-dev；正式writer是jcv-dev。下面正式狀態命令在既有授權remote helper內以 `/home/chenkuichen/app/jcv-podcast/podcast` 為cwd；不SSH自己。Cloud內容副本若只有開發registry，不得沿它的ep64直接跳號，先由owner提供當前正式registry與必要原件。

## 已有原件／缺件

| 項目 | 12:40正式快照 |
|---|---|
| registry | active=ep66；air_date=2026-10-23；weekday/slot=fri；previous_published_episode=ep65；in_production。SHA `b8d019b3214b32d8739e1607db63b7ab8ef3bb1c905b6c3055b8daf6b167078d` |
| EP65 | registry=published；官方RSS同item title/guid/pubDate/enclosure已核；錄完marker保留；recording-binding不存在 |
| EP66錄後保護 | 所查 `ep66/recording-binding.json`、`ep66/cowork/recording-completed.json`均不存在 |
| preclose | `ep66/editorial-intake.preclose.json`，SHA `9cd4dd406aa415fcfc53cc33c1aff51d12574fbf5c9bda03b9a5a50b12b16606`，captured10/22 18:32:42，market_as_of10/22 |
| 市場來源 | `ep66/editorial-intake-sources/preclose/market-pack.provisional.json`，SHA `f58880f5bdb04bf40ab0f7af83f4030508bdca27aef26bc9269a8565450f8bdf`，baseline10/16、as_of10/22、兩市10/19–22列；來源未在本線重播驗收 |
| 其餘preclose來源 | 同資料夾有tracking-universe snapshot、sector-board及上市櫃MOPS conferences原件；這些仍須依SHA／bytes核可消費性 |
| 研究／寫作交接 | canonical `ep66/cowork/brief.research.json`、`brief.writing.json`均不存在；所查job latest與`ep66/market-pack.json`、`reveal-daily.json`不存在。ep66遞迴唯讀列表共9個檔，未觸及100檔上限 |
| 主線index | `data/strategy-evaluation/research-mainline-shadow-index.json` SHA `9b26b46573a139a731700d4cb1cdeb58c7bfe15df1485c79a0c698e302a6d4bc`，active policy=v3；最後entry是ep64／WEEKLY sequence7，issuance_ref存在、settlement_ref=null；無ep66 entry |
| 日曆 | `ep66/research-mainline-trading-calendar-2026-10-23.json` SHA `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117`，10/22 19:04:24保存的年度27列，含10/26補假，缺10/23臨時休市 |

公開EP66題名尚無證據；本線不替新集選題。formal registry的EP66日期與slot已確定，非從目錄或RSS總數推測。

## 現在可做的既有唯讀命令

在正確內容root確認current registry後執行，保持實際日期，不把10/22偽裝為今天：

```bash
python3 /home/chenkuichen/.config/jcv-development/shared-context.py check
cd /home/chenkuichen/app/jcv-podcast/podcast
python3 tools/sync-published-registry.py --proof ep65
node tools/ensure-production-episode.mjs --check --today 2026-10-23
node tools/check-active-episode-date.mjs --today 2026-10-23
node tools/check-editorial-intake.mjs ep66 --phase preclose
node tools/run-cowork-handoff.mjs --episode ep66 --phase writing --mode status
node tools/run-slot.mjs --episode ep66 --lane recording --status --week 2026-10-19 --baseline 2026-10-16 --end 2026-10-22
node tools/run-research-mainline-job.mjs --check --episode ep66
```

這些命令是診斷入口。缺brief／raw時可以紅，不能將status或日期檢查通過稱為RECORDING READY。handoff的status只接受 `--phase writing`，不是research status；見 `tools/run-cowork-handoff.mjs:403–406`。主線 `--check`／`--dry-run`只inspect、不叫模型；見 `tools/run-research-mainline-job.mjs:27–65`。不拿會通知的 `run-research-mainline-preflight.mjs` 當純唯讀檢查。

研究線可先做：對照EP64上個Friday與EP65最近集實際逐字稿，盤點尚未驗收的公開主張；讀preclose列出的真實原件，再廣搜下週公司事件、上下游和同層peer。不用RSS description充當逐字稿，不先用audience brief限制研究答案。

## 合法接班入口

`EPISODE-PLAYBOOK.md:54`的正常鏈是：同item公開證據 → 只對帳當集status為published並前後核SHA／active／air_date → 正常next slot dry-run → 真rollover。既有工具為 `sync-published-registry.py --check/--write` 與 `rollover-episode-registry.mjs --target ep66 --air-date 2026-10-23 --slot fri --previous-published ep65 --dry-run`；write只能在exact來源和目標未漂移時由owner執行。

**此鏈在正式快照已完成到EP66，這次不再執行write或rollover。** `ensure-production-episode.mjs:29`對同日目標回CURRENT；它不核臨時休市，也不代表可錄。本地開發registry仍到EP64，不能對它執行跳號或把正式日期硬塞成例外。

## 休市日與正式開獎的具體處理

1. 口播市場窗口採10/16基期至10/22(Thu)最後完整交易日；明說今天颱風休市。10/26是另一個年度補假，兩者分清。銀行當次公告與中央社交叉證據見audit；TWSE/TPEx當次公告原件仍是具名缺口。
2. `episode-workflow.md:165`明文：v3以當週最後TWSE交易日收盤開獎；週五休市不取消週五選股。EP66正式結算應對上10/22收盤及原指定進場日，不能補10/23盤中或收盤。
3. 現有calendar raw不含10/23；`prepare-research-mainline-calendar.mjs:60–62,73–75`只在既有窗口處理，遇既有檔直接READY，不會刷新它。**不能刪檔、手加假期列，或只重跑--write就宣稱臨時休市已納管。** 由Code owner找現有原始交易日證據／canonical intake路徑並真驗；若現有contract不接受臨時公告，保留VOID_CALENDAR／具體阻擋，交窄工單處理，不改日期或降門檻。
4. EP64 sequence7在index已有issuance_ref，先讀該原件 `ep64/research-mainline-shadow-issuance.json`及原公開calls；追加source readback已讀到真原件：calls僅一筆kind=CASH、股票calls為0；這是主動零檔，沿原理由及reentry checkpoint回顧，不捏造股票績效。EP66 reveal-daily、definition-lock、pinned raw及交易日齊後，先preview：
   `node tools/settle-research-mainline.mjs ep66`。
   producer正式寫入才用既有 `node tools/settle-research-mainline.mjs ep66 --write`，再跑checker/verdict；缺來源不可跳過。主線index未列ep66不等於主動CASH。
5. 來源齊並核可後，既有recording producer計畫為：
   `node tools/run-slot.mjs --episode ep66 --lane recording --week 2026-10-19 --baseline 2026-10-16 --end 2026-10-22`。
   此處列的是後續寫入命令，本線沒有執行。`--end`只表達窗口，不能保證其他producer已接受臨時休市日曆。完整T86、圖卡、release contracts不得倒灌成錄音blocker；正式舊calls開獎的證據仍須成立。

## 原料交接到可錄的下一步

來源與witness齊備後由Code owner走既有入口：

```bash
node tools/run-cowork-handoff.mjs --episode ep66 --phase research --mode prepare
node tools/run-cowork-handoff.mjs --episode ep66 --phase research --mode check
# 現行主筆依brief exact path/SHA/bytes研究、自審並交週五事件兩檔
node tools/run-cowork-handoff.mjs --episode ep66 --phase writing --mode prepare
node tools/run-cowork-handoff.mjs --episode ep66 --phase writing --mode check
# 真正同版主筆、Codex反證、另一Claude第二讀與採用完成後
node tools/check-recording-ready.mjs ep66
```

prepare會寫原料／brief，依 `cowork-workflow.md:7–14,125,141–143`沿既有writer guard及預算執行；本線不啟動。consumable=false就留缺口，不能重抓其他latest來冒充。主線正式issuance另守原policy的候選池、深挖、獨立研究與凍結審查；不因今天休市跳過。

## 本人交易事實

本地 `holdings-disclosure-ledger.json:195–255` SHA `7f400b63377f83c405b52addae00f428faa9626357e3af85bc465e5868edf193`，最後三筆是10/21確認賣英業達／奇鋐、買南亞，均trade_date=null。原話與仍有緯創見 `review/ep65-recording-2026-10-21/ep65/owner-confirmed-trades.md:3–13`。

正式ledger SHA `dcfccdcb84482cb3358ef7087b1159d2180f9ea4341f86b3ba257e0cbe61022d`，mtime10/09；兩處資料不同，未同步也未覆寫。EP66目前交易狀態未知；只可說「上次10/21確認」，不得把今天休市或未見新事件改寫成「本週沒有交易／持倉不變」。未提供的成交價、張數、比重與損益繼續留空。

## Done、退件與保全

- 本工單Done：正式EP66身份／日期已核、EP65公開與保護證據保留、10/22資料窗口已列、臨時日曆與tradefacts缺口具名、正確既有commands已核source parser。
- 錄前Done另計：同版必要資料及真互審成立，`check-recording-ready ep66`完整stdout與exit=0、current稿件SHA保留後，才能宣告RECORDING READY。
- 退件：誤用開發EP64 registry、以RSS description代逐字稿、造10/23收盤、年度表缺列即稱開市、把舊交易確認當今日無交易、主線漏發冒稱CASH、拿圖卡或本地schema PASS補造正式完成。
- 本線只寫三份報告，未改canonical／正式／Notion／binding／registry／timer／job，無需回復其他人的修改。接續若需更動狀態，由同任務owner保留before/after receipt；不重綁、不刪鎖、不回寫EP65錄前成功。


## 補交的研究原料

直接讀同folder `ep66-source-readback.json` 的 `files[]`：每筆保留origin、原path、bytes、SHA、base64。完整10/22 provisional market及sector、EP64正式CASH issuance／forecast-contracts／published與frozen calls／definition-lock／研究與互審／index、MOPS資料及可取raw witnesses已收錄。完整sector 1.75MiB已依root更新的4MiB capture上限取得，未瘦身、未分拆冒原件；8MiB總封包限制仍通過。此上限調整只用於本輪唯讀擷取，不改產品gate。

Notion EP65頁已讀回完整文字，但未取得actual／ASR provenance；連同本地review內口播txt與draft，一律標稿件來源。可用它們盤點原打算說的內容，actual transcript缺口繼續保留。沒有音訊下載或重新轉錄。源碼與製作狀態判準保持上述工單，raw witness不齊處不得產正式排名或發布。
