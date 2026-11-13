# twse-fetch 1.1.0：週金額四榜與 MI_INDEX 鏡像

Python 3.9+ 標準函式庫；app 的 Python3.13／python3 -I 能力依 dev-channel/app-capabilities.md（2026-11-01(Sun)22:39）。下載本檔、twse-fetch-v1.1.0.py 及既有 trading-calendar-2026-v1.0.1.json 放同一資料夾。舊版及舊 README 不覆蓋。程式不寫 Drive／Notion、不讀密鑰、不安裝外部套件。

來源程式 commit：`5e8f80fb3e05f76e14738db6ae3e29021abc7ecc`。此 commit 包含 v1.1.0、資料 producer 與正反例；README／ANS 的最終交付 SHA 另列於同批上傳收據，避免自我雜湊循環。

```bash
# 日期區間沿用舊介面；增加 MI_INDEX 本機鏡像支援。
python3 -I twse-fetch-v1.1.0.py --start 2026-10-30 --end 2026-10-30 --mirror-dir ./twse --raw-dir ./raw --out daily.json
# 週榜：start 必須是週一，end 必須在同週週一至週五；週一休市仍保留週一作起點。
python3 -I twse-fetch-v1.1.0.py --start 2026-10-26 --end 2026-10-30 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out weekly.json
# 當週截至已收盤日；尚無當日原件時回 null，不借上週冒充本週。
python3 -I twse-fetch-v1.1.0.py --start 2026-11-02 --end 2026-11-02 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out week-to-date.json
```

`--sources` 可選 MI_INDEX、T86、BFI82U、futContractsDate、TPEx、STOCK_DAY:<代號>；不指定就沿用舊版所有來源。週榜必須包含 MI_INDEX 與 T86。不要求 TPEx 歷史 latest-only 端點成功才產 TWSE 週榜。非交易日依既有 canonical calendar profile 跳過，不發請求；未知年份／日曆不可讀則 null。日曆目前僅2026年，更新沿 canonical JS 投影另開版本。

## 四張週榜的口徑

`weekly_estimated_top10.data.foreign/trust.buy_top10/sell_top10` 是外資／投信 × 買超／賣超的四張 Top10。先沿原 `ranking()` 配對每天**完整** T86 與 MI_INDEX，再加總 `Σ(每日買賣超股數×同日收盤價)`；不是週淨股數乘週末價格，也不是每日 Top10 聯集。淨額正數進買超，負數進賣超；金額相同按證券代號排序，零不入榜。每列都附完整西元年＋星期、每日 components 與該日股數／收盤／金額；每個 source ref 保留來源端點、資料日期、抓取時間、bytes、SHA。

金額單位 TWD，明確標「粗估」；外資欄為「外陸資買賣超股數(不含外資自營商)」。範圍是兩表可配對的 TWSE 四碼證券，不含 TPEx、不保證普通股全母體，也不是真實法人逐筆成交金額。這份週榜不能取代節目族群榜的雙市場 coverage。

缺整個交易日／來源時四榜 `data=null`，列 INCOMPLETE_TRADING_DAYS。某股票缺任一交易日、股數或有效收盤價時，該股票該法人整週不採部分加總，列入 missing；不補0、不前填。重複日期／證券代號或空母體會拒絕。FULL_WEEK 表示範圍含整週全部交易日；個股排除仍須另看 missing。WEEK_TO_DATE 表示尚未完整週，不能當週五完整榜。每榜不足10筆就照實輸出。

## MI_INDEX 原件讀取

`--mirror-dir` 直接放 `MI_INDEX-YYYYMMDD.json`、`T86-YYYYMMDD.json` 及各自同名 `.meta.json`，需 app 先從 data-cache/twse/ 下載。核 bytes（整數）、SHA、source_endpoint、fetched_at、data_date 與官方回傳 date；壞meta、SHA、日期與 WAF 都 null，鏡像損壞不改抓網路掩蓋。沒有任何鏡像時才走原官方端點。只有失敗meta、缺raw時保留 MIRROR_UNAVAILABLE。

沿既有不可變上傳規則，若同名舊meta是失敗而後來取得原件，成功meta會是 `MI_INDEX-YYYYMMDD.json.meta-sha256-<完整SHA>.json`。新版同時核meta檔名本身SHA，選與原件bytes／SHA／端點相符的最新 fetched_at；舊meta保留，不覆寫。請將該原件的meta及版本meta一同下載。raw本身遇異SHA版本不自動猜哪份，需明確使用同一批已核版本；本機已存在損壞raw時保留原件並回錯誤。

原 MI_INDEX parser／價格指數、股票欄廣度、成交分類、T86欄名、單日 ranking 與 Transport 都沿 v1.0.2。全介面與端點說明見同目錄 README-v1.0.2.md。請求序列間隔≥1.2秒、90秒timeout、最多3 attempts；網路／408／425／429／5xx重試1秒／3秒。Content-Length不足按同上限重試，仍失敗回null；WAF／robots終止，不偽裝UA、不換網域。UA仍jcv-podcast-twse-fetch/1.0。部分來源缺件寫完整JSON後exit2，全齊exit0；週末／已核休市不算缺件。

## 自動備料與驗證界線

開發端 `weekly-market-materials.py` 與既有mirror共用 runtime root、mirror.lock、record／pending_uploads／upload，不另寫Drive client。新增 timer 在交易日18:20～20:50每30分鐘執行：補當週 MI_INDEX／必要缺漏T86、保留原bytes與meta，產 `data-cache/weekly/<週一>/through-<截至日>.json` 和 `.md`（內有四張表），沿既有上傳與單批WAKE流程交付。沒有變化時不新增raw／週榜版本。新timer安裝／自然首跑／app回單各自驗收；工具交付不等於自然更新已通過。

實跑：2026-10-26(Mon)休市，2026-10-27(Tue)～2026-10-30(Fri)四個交易日八份官方原件齊，四榜各10筆、46筆缺值／缺日排除，app形式 `python3 -I` 從鏡像重算成功。這是上一完整週，非尚未收盤的2026-11-02(Mon)當週。raw約每份MI_INDEX 5.5MB，低於app已驗10MB下載上限；週榜JSON約80KB，沒有把完整quotes塞進週榜。

數字僅官方單源的內部備料；發布前仍須官方／第二來源與當日新聞雙證，程式不宣稱雙證完成。離線正反例：`python3 podcast/tools/dev-channel-weekly.test.py`，另跑既有 `dev-channel-tools.test.py`；CI 在Python3.12及3.13執行兩套。

檔案SHA256由同批ANS列出；原始來源與實跑收據見 repo `podcast/app-tools/twse-fetch/evidence/weekly-live-summary.json`。
