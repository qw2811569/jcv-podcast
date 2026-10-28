# EP59 錄音漏講本週族群榜：錄前交付事故記錄

## 可證事實

- 2026-09-30(Wed) 19:40 台灣時間，`ep59/cowork/staged-notion-sync.json` 記錄首次 Notion 讀回（`readback_at: 2026-09-30T11:40:27Z`）；同集頁面當時有「第一段｜大盤週報＋本週族群榜」與「接著是本週族群榜」，但同步器把所有 Markdown heading 都建成普通 paragraph。
- 19:49 台灣時間，主持人已在同一 Notion 頁手動修改；當輪 live 讀回是 57 blocks，heading 仍全是 paragraph。這是頁面現況的讀回，不能證明錄音時開的是哪個版本。頁面由本人編輯中，本輪不寫入。
- 20 時許主持人明說「已經錄完」且「本週族群榜沒有講」。音檔尚未交付，無逐字稿或聽校，故口述範圍僅以本人陳述為準。
- EP59 staged Notion 回執的 `projection_sha256` 為 `8fb276b43b593843f8d0ab0384f1d532e449fd7cb9fb2d92c655c2fd53d4d1b1`。目前 staged 稿重新投影是 `d011daed627822c0e13560e7e414f8c39f5f747163e7d88bdb1e37654cd34dc1`，內容已不同；頁面舊句把半導體與電子零組件的外資賣超因果混在一起，目前 staged 稿已拆開。舊讀回不可當成新稿已交付。
- `check-recording-ready.mjs` 的週三固定單元檢查只驗第一段含「本週族群榜」文字、第二段含「每週對帳單」文字；它不能驗主持人讀了哪個連結，亦不能證明已唸。
- 補錄段中的晶心科約 +20.8%、雷科約 +20.8%、雙鴻約 −10.5% 與卡面列值一致；兩檔 2026-09-30(Wed) **單日**成交各約 30 億可由 `sector-board.json` 的 `turnover_ntd`（31.50／30.65 億）核對，卡面只寫兩檔合計占前七強成交 86%，沒有逐檔成交額。聯發科約 −6.9% 在研究包及 `sector-board.json` 有值，卡面弱榜 W1–W3 沒列它。上市外資約 −329.5 億、聯發科推算約 −283 億、記憶體五檔推算約 +224 億是已綁研究包數字，不能稱為卡面直接支持。

## 推測與流程責任

普通 paragraph 沒有清楚的視覺分界，加上 staged 頁與後續修訂稿分叉，可能增加錄音時略過或使用舊版的機率。沒有音檔與錄音當下畫面，不能判定實際漏講路徑，也不歸咎主持人。流程原先把「文字存在」「Notion 同步」誤當成足夠的交付體驗驗收，且通知沒有向主持人標清唯一錄音版的來源指紋。

## 修復及驗證邊界

EP60 起新建的錄音頁使用真正的 Notion 標題 block；週三第一、二、三段與「接著是本週族群榜」會在頁面形成明顯分界。當版回執和完成通知串同一頁 URL、稿／標題 SHA、投影 SHA 與 Notion block 型別讀回 SHA。本人改過受管理區塊或改掉標題型別時，程式保留頁面並停止自動交付；舊 EP59 頁不自動重排或覆寫。單元檢查仍只守錄前稿件內容，圖卡不因此升格為錄音 blocker。

本輪測試證實程式投影與模擬 Notion 讀回；尚未有 EP60 真實頁面及錄音當下主持人開啟該唯一連結的證據。未取得後者前，只能稱「錄前交付頁可見且版本可核」，不能稱實錄防漏成功。

### 本輪最小 witness

在 self-media 根目錄跑 `node --test podcast/tools/notion-recording-delivery.test.mjs podcast/tools/run-podcast-delivery-job.test.mjs`，結果 **63 tests / 63 pass / 0 fail**。其中 EP60 mock Notion 實際收 `heading_3`，再把該 block type 改成 `paragraph` 重讀，必拒絕且沒有新增遠端 write；EP55 legacy 新建頁仍全 paragraph，錯集號在遠端查詢前拒絕。這是假的 Notion client round trip，尚非 EP60 live 頁。

EP59 只做本機讀取與雜湊比對，沒有執行同步或錄前 runner。讀取與期末重算四檔 SHA256 相同：staged 稿 `c2d6ac2e686c6b38e982514aef66abfc54e6b8da45241dc6a74b66913dd4d15c`、staged Notion 回執 `082c8e120d427f03fe457afad1b31ac4b73b643c0b69a7f4bd7107e741a492bc`、補錄稿 `85beac27e89fb81b64bb577cd172696ca6ccadacee6d7f8c64e1794c1f9eff81`、族群榜 HTML `6db348f74a3c06763562a113874df78cb13be3fb8100f639d15fc6fc60a3b9f7`。Notion live 頁由本人編輯，這些本機雜湊不證明 live 頁未變。

## 2026-09-30 晚間補記（Opus max 主審整合；原文以上不改）

- 本人最新澄清：主責是錄前完成品沒及時交到，主持人只能拿現有稿先錄；不是主持人拿錯頁。實測時序與 EP55–59 交付紀錄支持這個判斷（五集只有 EP56 走到 DELIVERED，且在 23:53）。
- 上面「`check-recording-ready.mjs` 的週三固定單元檢查只驗第一段含文字」已在工作樹修正：EP60 起 writing check 與錄前 gate 共用 `tools/lib/wednesday-sector-board.mjs`，段落標題不算內容；EP51–59 已錄，不追溯改判。
- 可錄先交、差異重審、同窗一次修訂、補跑 late-start 修正、`--check` 唯讀覆蓋與 F1–F6 的完整收據、測試與 mutation 結果，見 [ep59-opus-max-three-line-closure-2026-09-30.md](ep59-opus-max-three-line-closure-2026-09-30.md)。EP59 本身仍只做唯讀驗證；本補記沒有任何 Notion 寫入或錄前 runner 執行。
