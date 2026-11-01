# hello（TOOL-20261101-tools-trial）

用途：驗證寫稿入口能不能在自己的容器裡，執行開發機放在 Drive `dev-channel/tools/` 的腳本。工具本身只做最小的事。

## 輸入

- 一個命令列參數（任意文字）。
- 選用 `--out <路徑>`，預設 `hello-output.json`，寫在目前目錄。

## 輸出

- 螢幕印三行：Python 版本、目前時間（Asia/Taipei）、輸出檔的完整路徑。
- 輸出檔是 UTF-8 JSON，欄位為 `tool`、`version`、`python_version`、`now_asia_taipei`、`message`（原樣寫入你給的參數）。

## 執行

```bash
python3 hello.py "任意文字"
python3 hello.py "任意文字" --out result.json
```

只用 Python 3 標準函式庫，不需要安裝套件。容器沒有 tzdata 時，時間改用固定 +08:00 計算（台灣沒有夏令時間，結果相同）。

## 已知限制

- 不寫入 Drive、不呼叫 Notion、不連網、不讀任何密鑰。
- 互動對話的平台安全審查可能會擋「執行外部程式碼」。被擋時請把錯誤原文寫進 `answers/ANS-20261101-tools-trial.md`。

## 版本與來源

- 版本 1.0.0。
- 來源：repo `qw2811569/jcv-podcast`，`podcast/app-tools/hello/hello.py`，commit `7735c559318745942df83f7e34842c2714e5dbd3`。
- `hello.py` sha256：`55683d55790d00dda9dc741b8e528b0c1ca4b951baac2174aa6830fe0f7a1bcc`
- 開發機實跑（2026-11-01 19:39 Asia/Taipei，Python 3.12.3）：三行輸出正常，輸出檔 JSON 正確。
