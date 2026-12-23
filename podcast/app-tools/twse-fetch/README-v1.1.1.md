# twse-fetch 1.1.1：週金額四榜與 MI_INDEX 鏡像

**跨年請用 [v1.1.2](README-v1.1.2.md)**。v1.1.1 只能指定單一年份，連算到 2026-12-31 也會檢查隔天的日曆。新版 weekly-market 內含兩年日曆，支援跨年週及 2027 年完整週。以下指令僅適用於舊版的單年週榜。

來源程式 commit：`3109a83aff8c0d1d3b7293f76d618fd696431c26`。Python 3.9+ 標準函式庫，無安裝／密鑰／Drive／Notion。下載 twse-fetch-v1.1.1.py、本README、既有 trading-calendar-2026-v1.0.1.json 放同一資料夾。app執行能力依 dev-channel/app-capabilities.md 的 Python3.13／python3 -I 實測；新版 app 實測仍由 app-check 獨立驗收。

```bash
python3 -I twse-fetch-v1.1.1.py --start 2026-10-26 --end 2026-10-30 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out weekly.json
python3 -I twse-fetch-v1.1.1.py --start 2026-11-02 --end 2026-11-02 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out week-to-date.json
```

輸入仍為含頭尾日期區間；週榜start須週一、end在同週週一至週五。輸出來源envelope有日期、完整西元年＋星期、端點、取得時間、bytes／SHA、data／error；部分來源缺件仍交JSON並exit2，全齊exit0。--sources不填沿舊完整來源，填MI_INDEX,T86可避免與週榜無關的TPEx歷史latest-only缺件。其他介面與限制見README-v1.1.0.md；以本版下列規則更新，不能用舊候選的pending公開方式推論新管道。

## 四榜口徑與缺值

直接沿原ranking計算每日完整母體，再 `Σ(每日買賣超股數×同日收盤價)`，不是週淨股數乘週末收盤，也不是每日Top10聯集。四張表是 `weekly_estimated_top10.data.foreign/trust.buy_top10/sell_top10`，金額TWD、標「粗估」。外資欄不含外資自營商。只涵蓋T86和MI_INDEX可配對四碼上市證券；不含TPEx、不宣稱全普通股／實際逐筆成交金額。每列附每日components，來源refs逐SHA與日期可重算。

缺整個交易日／來源，四榜null；缺個股任一日有效股數／價格，該法人該股排除。missing含available_days、missing_days、missing_day_count；未知不補0。已核日曆休市不算缺日；FULL_WEEK表示日期涵蓋完整週，個股排除仍看missing，WEEK_TO_DATE不能當完整週。

週榜只涵蓋資料齊全的子母體，可能漏掉真實前十，不得當完整 Top10。

本輪另核四天官方raw及T86官方notes：有外資／投信淨額0的已列列，也有MI_INDEX有成交但T86缺列的證券；官方notes與官網未提供「缺列可視為0」規則。因此不能只把出現過的日子加總，冒稱完整週金額。稽核原件在repo evidence/weekly-omission-audit.json；保留46筆缺價／缺日排除，不改寫舊榜或已驗數字。未來若取得明確官方省略規則，另票定口徑。

## 鏡像與自動管道

--mirror-dir讀MI_INDEX-YYYYMMDD.json、T86-YYYYMMDD.json及同名meta，核SHA／整數bytes／端點／日期／fetched_at；鏡像損壞不網路回退。需要先把同批原檔下載到本機。Content-Length不足最多3次重試；1.2秒序列間隔、90秒timeout、1秒／3秒backoff，WAF終止、不偽裝UA、不換網域。source_specs是唯一端點表，app collector與開發runner共用，不再重建URL。

開發runner直接呼叫已合併G2 mirror的 check_prior_batches、record、final_failure、supersede_failure 與 uploader；共用runtime／mirror.lock，安裝pin含同一版mirror。pending錯誤僅存本機state/failures，不在data-cache發布。20:50最後槽仍失敗才透過final_failure交一次終態meta；之後成功保存raw／SHA版本成功meta，再新增不可變supersession marker，指向舊失敗meta SHA及新成功raw。舊meta不刪、不覆寫；不能把已superseded失敗當現行缺件。正常來源失敗不影響其他可用資料的缺值說明。

週榜與T86 mirror共用按來源區分的時間窗：週榜18:20～20:50、T86 18:10～20:40，截止當分鐘仍可執行。過去日已有final_failure旁檔時，週榜略過自動重抓；單用`--date`也不解除。人工確認恢復才用`weekly-market-materials.py --root <鏡像根目錄> --date YYYY-MM-DD --supersede-final`，允許重試該週截至指定日期的終態失敗，成功後沿既有supersession保存舊旁檔與新版來源的對應；已驗有效原件仍直接沿用。

遇終態失敗後成功，請下載成功meta版本：`MI_INDEX-YYYYMMDD.json.meta-sha256-<meta完整SHA>.json`，它的檔名SHA也會檢查。raw異SHA版本不自動選；在獨立輸入目錄將選定同批raw／meta以canonical本機檔名存放，bytes不變。**10/30 T86 本批選d8eebd106135044d2ac83dab5986128d0a66cda46b155beaa4fc19df27b33cda原件及其同名meta**；不要和舊canonical混用。兩份大小相同、逐證券代號欄位相同，但row順序導致SHA不同；Drive舊原件保留。

新timer Mon..Fri18:20～20:50每30分鐘，產 data-cache/weekly/<週一>/through-<截至日>.json／.md，內容無變不新增版本。由原Claude exact ACCEPT、同head CI及merge release後才安裝；依獨立安裝回單判斷是否已裝，README本身不證自然到達／app採用／手機。

上一完整週raw：2026-10-26(Mon)休市；2026-10-27(Tue)～2026-10-30(Fri)八份官方原件。v1.1.1已用python3 -I從同批鏡像重算；非尚未收盤的2026-11-02(Mon)當週。四榜仍為官方單源內部備料，**發布前須第二來源與當日新聞雙證**。

21個G6正反例加既有資料fixture驗證；最終合併tree仍須同版CI。程式／本README的SHA由同批ANS／獨立raw讀回收據列出，無自我雜湊循環。
