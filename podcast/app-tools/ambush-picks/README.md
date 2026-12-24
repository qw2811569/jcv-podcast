# 選股工具（ambush-picks）v1.0.0

用途：在寫稿端（claude.ai）與正式機核對「偷偷埋伏」選股料、判斷檔與 `candidate-review.md`。
**工具不選股、不排名、不推薦、不叫任何模型、不連網**，只做查料、檢查、排版。

環境需求：Python 3.9–3.14，`python3 -I` 執行，只用標準函式庫，單一檔案，不依賴執行目錄或旁邊的檔。

## 驗證檔案雜湊

下載整包到同一資料夾後，先核雜湊：

```sh
sha256sum -c SHA256SUMS
```

（macOS 可用 `shasum -a 256 -c SHA256SUMS`。）

## 指令

### 1. 查一檔 / 查下週事件（`查` 或 `lookup`）

```sh
python3 -I ambush-picks-v1.0.0.py 查 --data <料資料夾> 9901 9902
python3 -I ambush-picks-v1.0.0.py 查 --data <料資料夾> 9901 --全部
python3 -I ambush-picks-v1.0.0.py 查 --data <料資料夾> --事件
```

列出四份料裡該檔的所有欄位與同產業公司（照代號排，預設前 40 家，加 `--全部` 看完）。
打名稱也查得到；查不到時會列出相近的代號或名稱。

### 2. 檢查（`檢查` 或 `check`）

```sh
python3 -I ambush-picks-v1.0.0.py 檢查 --data <料資料夾> --picks picks.json [--script broadcast-script.md] [--json]
python3 -I ambush-picks-v1.0.0.py 檢查 --data <料資料夾> --review candidate-review.md [--script broadcast-script.md] [--json]
```

六項固定代碼：`COUNT`、`POOL`、`IDENTITY`、`PRICE`、`CATALYST`、`CONSISTENCY`（另有 `FIELDS` 處理必填欄、時間格式與 Markdown 結構錯誤）。
`--picks` 和 `--review` 會轉成同一個結構、走同一個檢查函式。一次列完所有錯誤，不遇到第一個就停。

### 3. 寫出（`寫出` 或 `write`）

```sh
python3 -I ambush-picks-v1.0.0.py 寫出 --data <料資料夾> --picks picks.json --out <輸出資料夾> [--script broadcast-script.md]
```

先跑檢查；有錯不產任何檔、結束碼 1。通過後寫出兩個新檔（不覆蓋既有檔案）：
- `偷偷埋伏.md`
- `偷偷埋伏-圖卡.json`

## 結束碼

- `0`：全過（有「沒核對」項目仍回傳 0，並在最後一行重複列出）
- `1`：檢查有錯
- `2`：料雜湊/列數不符、缺少必要 CSV、檔案讀寫失敗、輸出檔已存在或參數錯誤

## 已知限制

- `news`（重大公告）可缺，缺了只提醒、不擋檢查。
- 缺值一律保留「沒有」或 `缺件：料裡沒有`，不會補成 `0`。
- 「產業」是官方大分類，不等於同一條供應鏈；「法人買賣超」只能用來剔除，不能當選股理由。
- `CATALYST` 只比對料裡那天是否有該檔事件；沒有時標「料裡沒有、沒核對」，不算錯也不算過。
- 每次改版另開新版本檔名，不覆蓋舊版。
