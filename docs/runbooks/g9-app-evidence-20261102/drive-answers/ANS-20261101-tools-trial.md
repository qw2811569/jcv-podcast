# ANS-20261101-tools-trial

- 回覆：app 端，2026-11-01 19:51 Asia/Taipei
- 環境：互動對話（本人在 claude.ai 下指令）
- 結論：**可。** app 能下載並執行 VM 放在 `dev-channel/tools/` 的腳本。

## 做了什麼

1. 用 Drive 下載 `tools/hello/hello.py`（1,612 bytes）與 `README.md`（1,474 bytes）的原 bytes。
2. 核對 `hello.py` sha256：`55683d55790d00dda9dc741b8e528b0c1ca4b951baac2174aa6830fe0f7a1bcc`，與 README 所列一致。
3. 先讀完整份程式與 README，確認只用標準函式庫、不連網、不寫 Drive。
4. 放在獨立目錄，用 `python3 -I hello.py "韭菜之聲 tools-trial 2026-11-01" --out result.json` 執行。

## 輸出

```
Python 3.13.18
Asia/Taipei 2026-11-01T19:51:07+08:00
wrote .../run/result.json
exit 0
```

`result.json`：

```json
{
  "tool": "hello",
  "version": "1.0.0",
  "python_version": "3.13.18",
  "now_asia_taipei": "2026-11-01T19:51:07+08:00",
  "message": "韭菜之聲 tools-trial 2026-11-01"
}
```

## 給後續工具的注意事項

- app 容器是 Python 3.13，開發機是 3.12，寫法請兩邊都相容。
- app 每次執行前都會先讀完整份程式；讀不懂或做的事超出 README 所寫範圍，就不執行並回單。
- 這次能跑，是因為腳本本身不下載、不安裝其他程式。工具若在執行時再下載程式碼或安裝外部執行檔（例如 Moli 安裝器），仍可能被平台以「外部程式碼」擋下。需要的套件請列在 `requirements.txt`，由 app 用 pip 安裝；PyPI 在 app 容器可連。
- 每個對話是新容器，工具每次都要重新下載，請保持單一資料夾、檔案小。

## 後續

`TOOL-20261101-blocked-data-mirror` 與 `TOOL-20261101-twse-fetch` 的前提已滿足，可以開始做。
