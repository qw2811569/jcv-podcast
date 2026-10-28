# 週五真資料重播驗收

執行日：2026-09-07(Mon)。目標交易日：2026-09-04(Fri)。
目的：用實際 API 與 Desktop Cowork 找出交接問題，不是事前選股回測，不取代已發布 EP52。

**結論：人工隔離流程實跑完成。** 程式重抓→真正 Desktop Cowork 研究／廣播稿／標題→Codex／Claude Code 反證與修稿→獨立讀回→guard 正常釋放，於 2026-09-07(Mon) 17:41 驗完。七個工程卡點已處理；正式週三無人值守交付仍須在當日驗證。

## 唯一重播位置

`.tmp/friday-replay-20260904-LgaVuX/docs/self-media/podcast`（相對 podcast root）。原 preclose、真重抓 postclose 的 SHA／bytes 與實際重建時間在 `replay-receipt.json`；初始複製原件在上層 `copy-manifest.json`。tools 為實體副本，不透過 symlink 寫回正式 cache。未複製音檔或整個 repo。

## 已完成的真實執行

- 原料：重抓完整五交易日收盤市場及族群；市場與 sector checker、postclose intake checker 通過。1,968 檔普通股、46 個產業分類，preclose 候選聯集 156 檔。
- 研究原料：11 檔財务、14 份 MOPS 文件項目；文件 raw 與抽取紀錄 28 筆。下載成功不等於歷史發布時間已驗證，manifest 保留 `publication_time_verified:false`。
- 市場歷史：62 檔 × 10 交易日＝620 列，40 份官方 raw 的日期與 SHA 相符；OHLCV、成交額、法人股數零空值，558 筆可計算日報酬重算全相符。PB、部分 PE、法人實際金額仍有缺值；股數不能替代金額，日報酬未還原權息。
- 新聞：中央社／經濟日報實抓共 40 則，均在歷史窗口之後；合格 0 則、明列 2 個 `NO_ELIGIBLE_ARTICLES_IN_WINDOW`。未將連通成功寫成歷史研究充分。
- 交接：research prepare 已真執行，`check-cowork-brief` 獨立讀回 PASS，144 inputs。2026-09-07(Mon) 16:53 更新 RSS 原件後重新綁定一次，再讀回 PASS。
- Desktop Cowork：A 輪已讀原料及四篇當時中央社全文並回覆異議。16:56 經 UI 實際送入 B 輪寫稿指令，17:07／17:12／17:13 分別寫出研究包、廣播稿、標題敘述。B 輪互審抓出實質錯誤，17:15 回交；C／D 輪修資料解讀與口播，E 輪改採市場版標題並修正一筆未量測先填的 review SHA。Codex 17:41 獨立重跑 research 與 writing check，兩者 exit 0、`COWORK_STAGED_PASS`，實讀修改與量測三檔 SHA 相符。research／writing inputs 為144／145。

## 找到並修正的卡點

1. 原 history builder 只讀快取：冷啟動曾有 409 gaps、338 筆價格空值。prepare 現在先呼叫兩週官方 producer，再投影；同時修正 TPEx `tpex_q_` cache key，TWSE 查詢統一 `type=ALL`。
2. EP52 舊分支擋新人設／受眾規範：builder 與 checker 改共用 code-first 判斷。歷史 replay 的 research、writing 均驗到；writing 缺廣播稿或標題仍會擋下。
3. 新聞混合排除漏報：全部未進窗口但夾一則壞日期時也必須列 gap，不能呈現有原件卻零缺口；更新 cache policy 防吃舊結果。
4. 歷史測試誤走正式模式：隔離 layout 或 receipt 存在即要求明示 replay；正式 root 禁止 replay。未來時間、來源漂移、舊 postclose 冒充重抓、symlink、錯集數均有負面測試。
5. Writer guard 原本拒絕 published EP52：新增只對已驗隔離 receipt 生效的 `--replay`，保留正式 registry 狀態；release 仍由 exact episode＋本輪 token 控制。

6. 研究池外持倉行情漏件：current universe 的 11 檔不含所有持倉，投影又只加 taxonomy／reveal，漏 2356、2376、8086。新增唯讀 coverage resolver，沿既有 ledger「截至當時已揭露」軸擴充行情至 65 檔、綁 ledger SHA；financial 仍 11 檔。三檔各 10 日價格／法人原件皆完整，已用真 raw 唯讀驗出，不須重抓。消費中原 62 檔 manifest 及 144 inputs 未熱改，新覆蓋由下一版 prepare 使用；不將這次唯讀覆蓋驗證冒充 Cowork 已讀 65 檔。

### 真實 Cowork 才揭露的第七個卡點

B 輪三份檔案交出後，Cowork 兩次 release 均收到掛載層 `EPERM: operation not permitted, unlink .../.session-lock/owner`，C 輪仍失敗。它另建零位元檔也無法刪除、可以搬移，說明這不是 owner token 不符。此缺陷會影響下一輪取得 writer guard，不能當不重要的清理失敗。

actual Claude Code Opus 改用 atomic rename 封存已驗 token 的 lock，保留 owner、不需刪除，且非空 archive 抵擋同 token 重複 release 移走新鎖；反駁 Codex 原提議的額外永久 claim，避免 rename 失敗後 claim 反而卡死。原24測試與7個mutation通過。Codex 再抓到 already-archived 分支的 parent symlink 假成功，新增兩個 RED→GREEN 測試，合計26／26。

**2026-09-07(Mon) 17:34，Desktop Cowork 真掛載成功釋放原 token 並取得新 token；17:41 已確認後續修稿也全部釋放。** Mac 獨立讀回4份 Cowork 封存，owner 各與目錄一致，沒有 active lock。Codex 另取第5把guard追加最後讀回紀錄後，亦正常封存釋放。這已驗過目錄 rename 在實際掛載可用，不只是本機 EPERM mock。沒有另加排程／daemon，也未從 Mac 強拆正在修稿的鎖。

## 真正的互審與口徑修正

- Claude Code Opus 第一輪找出 checker 分支不一致、隔離路徑缺旗標可走錯模式、RSS 混合排除漏報。Codex 修正後，Opus 第二輪真跑原失敗指令、兩個定向測試與負面探針，3項皆 CLOSED；9支受審工具本機／隔離副本 SHA 相同。兩輪原文在 workspace `.tmp/cowork-collaboration/claude-opus-replay-{review,recheck}-result.md`。第二輪報頭的 `2026-09-07(Sun)` 星期誤植，實際為 `2026-09-07(Mon)`；保留原文，此處明示校正，工程探針未依該字串計算。
- Cowork 指出 9/7 才出現的 MOPS PDF、後补資料不能冒充 9/4 可知，採用：本次示範只用當時可驗原件／價格／新聞，後補資料留研究差異區。
- Codex 反查 Cowork 的「MOPS 多42筆但 delta 空就是漏算」：新增 42 筆全屬 9/7 以後，當週投影仍 sii75／otc38；原差分是當週窗口，空陣列正確。已送回修正，不能把整月表和當週差分當同一分母。
- 原版與重抓版價格／量相同，但 9/4 七檔投信股數變動，其他交易日相同。南電 −408,000→−1,163,000 股、精測 +166,000→+253,000 股。Cowork 比 9/1–9/2 新聞的自營差異屬另一組日期／來源，不能否定 9/4 raw 版本差；修改原因未查明。

### B 輪內容實讀，已回交 Cowork

Codex 主程序與唯讀子代理各讀研究包和廣播稿，並整合 actual Claude Code Sonnet 的獨立反證，確認以下須修而非只通過 headings：

- 欣興 −2.275%、南電 −2.315%，卻說欣興跌較多、投信賣股數與跌幅完全同序；算術與因果皆不成立。法人原始股數也不能跨股直接充當賣壓強度。
- 以申報期限推定 Q2 財報截點前已公開，仍不能取代歷史原件。回填資料沒有發布時點證據時移事後附錄，不用來冒充當時選股排序。
- 旺矽單月營收 −1.50% 同時年增 66.50%，不能解釋為動能停滯，更不能倒推一週股價未達 10% 的原因。
- 上市普通股 762 漲、15 漲停不能寫成全市場；宏捷科一週報酬不能換成 9/1 進場後績效。Q2 判分口播與原契約相符，不恢復已作廢的 stage_a。
- 「這週沒有新成交」「下集交代交易」皆擅補本人事實／承諾，刪除。未確認交易留編輯註記，隔離稿不可標可直接錄音。
- Claude Code 指出緯穎未還原價格失真，Codex 採用警示但反駁其處理：已有官方 corporate-action 證據（stock_dividend_ratio 1.9828、週含權息 +6.26%），不能猜成分割／減資，也不能刪除成員改比較母體。穎崴 Q4 原為避開，失準不等於再買失敗，不據此禁止新研究或事後改判。

反證原文在 workspace `.tmp/cowork-collaboration/{codex-replay-content-countermemo,claude-replay-content-countermemo,cowork-friday-replay-content-review}.md`。採用／反駁與 Codex 最後實讀集中隔離 `ep52/cowork/review.md`，已完成修後讀回。actual Claude Code Sonnet 的工程末輪窄審亦無阻擋；報告的一條test路徑誤植已在review明示，依Codex真跑的正確路徑驗收。

## 成品讀回

以下相對唯一隔離 podcast root；原正式 EP52 沒有被取代。

| 檔案 | bytes | SHA-256 |
|---|---:|---|
| `ep52/cowork/staged/research-pack.md` | 43,167 | `727ff7091ac7b9c1ee946a8fbb953dec84a6a5bfe1081ee9632aef6f45f1d524` |
| `ep52/cowork/staged/broadcast-script.md` | 10,664 | `d6472db3723f7a4ee73742f6343363e5e9865deb8ab18bb463b18214cc88e5b8` |
| `ep52/cowork/staged/title-and-description.md` | 8,784 | `6be5b84a09e679c27661ab3d40f86c6e415f28937f277116cb4cc35b39ab5f66` |

推薦標題採 Cowork 自己的備選「EP.52｜載板三檔外資都在買，為什麼兩檔還是黑的」，描述5行，以市場問題起頭、保留完整開獎，不讓主持人為AI未播草稿道歉。

**這份演練稿不是新錄音定稿**：第三段後續交易未經本人確認、平台欄為示範佔位，未跑正式 recording-ready／publication gate。此次驗的是交接流程與具體修稿，不新發call、不改成績、不假裝已驗未來排程。

## 安全與程式驗證

最終十個定向測試檔 **293／293** 通過（含 post-close trigger 56 個與 guard 26 個）；vendored validator 一致性通過。包含原 production／resume／重試／資料漂移、新 replay 負面案例、持倉行情範圍及不需 unlink 的 release。這些測試結果不替代真實 Cowork 交稿。

112 個受保護正式交付／原件 SHA 於 2026-09-07(Mon) 17:40 重驗，全數不變。磁碟仍有約 15 GiB 可用，保留單一隔離案例供除錯；未刪母帶、正式圖卡、研究原件，未推送、發布、改 Notion 或新增排程。
