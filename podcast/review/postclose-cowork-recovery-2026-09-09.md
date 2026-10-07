# 週三供料與 Cowork 跨平台恢復

事件日：2026-09-09(Wed)。本紀錄由 Codex 維護；實際 Cowork 對話與反證在 [EP53 協作紀錄](../ep53/cowork/review.md)。

## 已確認的原因

1. **官方端點當時回空，週三只有一次供料機會。** 15:01:02 已正常觸發；15:01:44 `collect-market-pack.mjs` 因上市／上櫃未成對退出。TPEx highlight 原回覆為 `stat=查無資料，請重新輸入日期查詢。`、`date=20260909`，不是不存在排程。不能由此推定整個 TPEx 都未公布，或推定精確公布時間。
2. **排程與其測試一起漏掉補跑。** 原安裝僅週三 15:01，scheduler checker 也限定舊六格；新增補跑卻會被舊 checker 拒絕。08-26、09-02 的週三日誌已有同類早到失敗。
3. **部分交接失敗被 exit 0 掩蓋。** `prepare_cowork()` 寫了 BLOCKED 交接收據，外層仍退出成功；舊測試也固化這個期待。原料 witness 的成功，與 Cowork 交接失敗必須分開記錄；程序回傳值需要讓排程看見後者。
4. **手動重跑與排程缺少共用排他鎖。** 同一 LaunchAgent 本身不重疊，人工執行同腳本仍可能同時抓料或改 witness。
5. **週三 consumer 偷讀共享資料夾外。** `check-cowork-brief` 重建 expected 時，週三分支讀 `../../podcast/tracking-universe.md`。Mac 具完整 repo，Cowork VM 只掛 podcast，故同份 107 inputs 在 Mac PASS、VM ENOENT。真 Cowork 17:12 手動恢復已重現；增加授權資料夾也不會自動重建 Mac 的父目錄層次。

## 為何上次試跑沒有抓到

- 09-04(Fri) 正式兩轮也曾因連線失敗；09-07(Mon) 成功的是重抓完整歷史資料後的人工、隔離 Cowork 演練。見 [週五重播紀錄](friday-replay-2026-09-04.md)。
- 該演練是真成功，但屬 **Friday**。Friday 不走 Wednesday 的 tracking snapshot 分支，無法證明週三掛載邊界可用。Cowork 起初把原因歸於隔離目錄形狀，經 Codex 指正、自行讀程式後已撤回。
- 09-07 Scheduled 人工 Run now 只驗到非錄音日跳過；09-08 驗的是 T−1 preclose 與對帳單。兩者均未走到週三原料→VM 寫稿的完整路徑。
- 缺少的驗收場景是：**當日資料晚到→後續 timer 重試→既有原料不漂移→只掛 podcast 的真 Cowork 消費→實際交稿**。單項 tests PASS 不代表這條線完成。

## 本次實際恢復時間線（Mac Asia/Taipei）

| 時間 | 動作與結果 |
| --- | --- |
| 15:01:02–15:01:44 | 原排程正常啟動，TPEx highlight 空回覆，兩市配對 gate 正確擋下 |
| 16:56–16:59 | 小量官方讀取確認目標日兩市資料可用；近期資料原本就有 forceRefresh，未改 collector 成假 fallback |
| 16:57:50 | 使用原 installed LaunchAgent 重跑，run_id=`20260909T085750Z-12759` |
| 17:02 | 原料與 research brief 真 check PASS、107 inputs；handoff `RESEARCH_INPUT_READY`、prepare/check exit 0 |
| 17:12 | 解鎖後操作同一正式 Scheduled task 的 Run now；History 新增 Manual run |
| 17:13 起 | 真 Cowork 取得整輪 guard，重現 tracking canonical 不在 VM mount 內；尚未產研究包與稿件 |
| 17:30:56 | 修後 trigger 人工 kickstart：真原料與107份輸入通過，delivered唯讀重驗，不重抓不重綁 |
| 17:39:04 | 掛載修復後，同一真 Cowork session research check PASS inputs=107（Cowork回執；Mac已確認原料未變） |
| 17:46 | 讀完 Claude Round2 GO，安裝同一 LaunchAgent；repo/installed一致、實際loaded八個時段 |
| 17:46:47 | Cowork 第一版研究包落檔；17:46:55 writing prepare PASS inputs=108 |
| 17:46:59 | 新loaded service人工kickstart為RETRY_NOOP，last exit0；仍未改原料/witness/brief |
| 17:49:47 | Cowork 第一版三檔交齊、writing check PASS；內容互審發現需修，尚未當可錄稿 |
| 18:09–18:15 | 同一 Cowork 對話依本人確認與双方反證完成修稿；18:15:28 重綁 writing 後 research／writing check 均 PASS，Codex 再次獨立讀回通過 |
| 最終 Code 讀回 | 三份 staged 與 writing brief 的實算 git hash 與 Artifact 來源一致；Cowork 正常釋放最後一輪 guard，25 週仍保留、EP53 仍為 prepared |

Cowork 修稿及 CLI 的時間由其 VM shell 回執提供，檔案與檢查結果另由 Mac 實際讀回；兩者不混作市場資料取得時間。原 `15:01` 失敗記錄保留，人工恢復不改寫成自然定時成功。

## 修復範圍與驗收方式

- 排程 source：保留週三 15:01，新增 16:00、17:30；分別位於 Cowork 16:30、18:30 之前。週二／四／五既有時段不改。
- 程序退出碼：prepare、brief check、交接收據失敗向外傳遞；保留已成功原料 witness。
- 共用 producer OS lock：不刪鎖檔、不依 PID／超時搶鎖；程序退出自然釋放。獨立真 Darwin shell A/B/C 競爭測試已過，去鎖 mutation 會紅。
- 掛載邊界：producer 仍驗 canonical；consumer 應驗已凍結 folder-local snapshot 與原 brief 的 SHA／bytes。修復不得改動或重建消費中的原料。
- 真 Cowork：沿用 `trig_01MdbaS6jd2FfFLD9NXCPvp5` 與原資料夾、時間，不建立重複任務。研究、廣播稿、標題敘述與原生 Artifact 各自驗收。

## 保留原件

首次供料恢復前後，以下 SHA 未變：

- `ep53/editorial-intake.preclose.json`：`b0911a4894e999e38df8c52f8cf2070b8bd0ad25505f3b927142f154002f6623`
- `ep53/weekly-scorecard-2026-09-08-data.json`：`f469b1f93e0165dcdb8a7bdc4484096c80ea88be467944d89a889777b4ad2415`
- `ep53/holdings-source.md`：`c967c0a24c3d7d24bd5116f480ab0681bf4c4c295059dbf5cec72d3b2632828f`

17:23 逐檔重算 research brief 已綁的 107 份 inputs，全部 SHA／bytes 相符。未更動持倉、calls、歷史計分或已錄節目。

## 收尾狀態

**工程修復已安裝，真 Cowork 完成三份 staged 交付與修稿，正式接稿缺口另列下節。**

- 兩個真 Claude CLI 分工：排程 Round1/2 與 portable consumer。Codex 讀原文逐項 Concede/Refute，独立跑排程／trigger／OS lock 68 tests、portable五套199 tests，合計267/267。另真EP53僅掛podcast形狀的107-input檢查PASS；producer canonical缺失與snapshot重簽污染仍擋。
- installed/source plist SHA同為 `1efdf979e2b619e9d4604d11d4beeefbaf4ca98d4e449ce839d4ac41d4846d92`。同一label已讀回Wed15:01/16:00/17:30與其餘既有五格；只有該服務重新載入，無Mac／網路重啟。
- 真Cowork已採納雙方反證並交付最後三檔，Codex再次獨立跑research/writing check均PASS。已修正上櫃／上市量能、漲跌家數分母、EP51原觀察條件、正式雙市場榜與教材樣本界線；刪除無來源的資金移轉／收款次序與9000億硬門檻。英業達毛利與營業利益成長慢於營收，未泛稱淨利下降；景碩毛利率改善只與日月光比較，未稱全組最多。持倉採本人最新確認：本週零買賣、南電一股觀察。完整採納紀錄在同集Cowork review；機械PASS、內容交付與正式可錄仍分開記。
- 原生Artifact同ID `1c6b1176-c19e-40a8-bb2a-4ac1198bce5c` 已由真Cowork更新並原生讀回，保留25週，最後標籤為25項反證收斂。Codex實算三份staged及writing brief的git hash，與契約來源一致；未把Code本地檢查說成Code獨立原生read。EP53仍prepared、未錄未標covered。
- 自然新增Wed補跑尚待2026-09-16(Wed)驗證；今天17:30與17:46都是人工kickstart，17:12是Desktop Run now，不代稱往後無人值守已完成。
- Claude portable作者另跑全tools有47個FAIL，僅作範圍外問題初分類，未在修前樹核baseline，**不宣称全repo tests全綠**。本次可驗範圍為上述267項與實際EP53供料/consumer。
- 收尾移除本輪 mutation sandbox 內約12MB可重建的工具測試副本；保留五份mutation日誌、正式程式、原料、稿件與音檔。暫存工作目錄約200KB。臨時防休眠程序已到期，未改系統鎖定設定。

最終採用版本（git hash-object，Codex實算）：

| 路徑 | git hash |
| --- | --- |
| `ep53/cowork/staged/research-pack.md` | `ee7c32a76dd8a94952c69a87e0703a4fbcee6dd4` |
| `ep53/cowork/staged/broadcast-script.md` | `0f1a38f489af7a7f19d4b7910130b199f28212b0` |
| `ep53/cowork/staged/title-and-description.md` | `62eab7a1357c3bf3202f75437b0f4f1e6788d4e8` |
| `ep53/cowork/brief.writing.json` | `6f5a4bda11b2f2d9446b4af43f96fd6f57276785` |

## 錄前接稿另有未完成項，與供料修復分開

後續唯讀稽核找到：現行工具尚無Code將已審staged正式採用的機械入口。直接改canonical會觸發原brief的forbidden baseline；錄前刷新series state又會改到已綁的required input。`check-recording-ready.mjs ep53`目前也缺研究双方memo、debate/thesis、audience brief、research/rundown/draft及其focus/state引用。**所以本次供料與Cowork staged交付通過，不宣稱canonical可錄或整條發布流程已闭環。**

本輪保持canonical、原brief與state不動，没有删掉gate求綠。既有handoff可擴為單一明示acceptance收據，保留原brief/raw、逐筆核准採用差異、处理半套寫入；設計反證保存在工作區 `.tmp/podcast-postclose-recovery-20260909/acceptance-plan.md`。目前只是提案，沒有實裝／排程／假收據。正式接稿前須先解此邊界，不能讓18:30補跑把合法Code採用误判成Cowork越權。

## 本人即時補充

使用者確認本週零買賣，南電是一股觀察倉；已另存 [EP53 本人確認](../ep53/owner-confirmation-2026-09-09.md)，並在Cowork前輪正常release後由Code取guard追加同集review，再釋放交Cowork修稿。這不是交易新增，也不回寫17:02原料。Code先前漏接一股語境的退場追問已撤回；研究／稿／標題／Artifact已同步，不外推宏捷科股數或「小部位一律免風控」通則。
