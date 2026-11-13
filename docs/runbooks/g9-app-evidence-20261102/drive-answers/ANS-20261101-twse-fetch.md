# ANS-20261101-twse-fetch

版本1.0.0；來源commit 985b5777a074b173c11a635651e0d437a9e17bb7；draft PR https://github.com/qw2811569/jcv-podcast/pull/83 ，head 72842dbe699f6aeecbe14edb942bb1323c168170。
工具位置：`dev-channel/tools/twse-fetch/twse-fetch-v1.0.0.py` 與 `README.md`（本批上傳後逐檔核raw SHA；實際ID見交付收據）。Python標準庫、無依賴、無密鑰、無Drive/Notion寫入。

```bash
python3 -I twse-fetch-v1.0.0.py --start 2026-10-27 --end 2026-10-30 --stocks 2330 --out result.json
python3 -I twse-fetch-v1.0.0.py --start 2026-10-30 --end 2026-10-30 --mirror-dir /PATH/TO/twse --out result.json
```

鏡像目錄放T86-YYYYMMDD.json及同名.meta.json，SHA／來源驗過才讀；工具不自行下載Drive。七類資料與每個數字的來源、日期、取得時間見README；金額前十為單日股數×收盤「粗估」，不是法人真實買賣金額。櫃買openapi只回最新交易日，區間舊日null與DATE_MISMATCH是缺件；部分資料仍產JSON，exit2，不補值。發布前仍需第二來源與當日新聞。

| 檔名 | bytes | sha256 |
|---|---:|---|
| twse-fetch-v1.0.0.py | 16961 | 737c607c7d1fad06f157ff5a466744b79e72628751b0a9d3f4d0350a6439b37e |
| README.md | 5992 | 16650d90659c8a76a97311465a2d7f024e66eaad9656e77ac6707e072c93f9c1 |

離線18個資料fixture與28個method回歸PASS；四日真transport原件已附PR evidence，最終MI正規化依同bytes離線重播。盤後教訓庫A原件尚未找到，已請Claude補來源，不假稱完成該原件差異核對。app請讀完整程式、核SHA後獨立目錄執行，回 `answers/ANS-20261101-twse-fetch-app-check.md`。
