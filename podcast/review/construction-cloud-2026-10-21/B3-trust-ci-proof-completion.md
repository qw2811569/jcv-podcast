# B3 trust / CI proof completion

日期：2026-10-21  
工作樹：`p3/cloud-b3-native-20261021`  
輸入 HEAD：`e2708ca45aeef34fa59abaaa56232052fee8c30c`

## 範圍與證據身分

本輪只修改 `native_trust.py`、其私有測試及本紀錄。測試資料一律明示為
**SYNTHETIC private corpus**；它只走正式 `_verify_ci`／`_verify_reviews` 驗證器，
不會寫成 native receipt、release approval，也不代表 VM、GCP 或 live CI 已執行。

## 完成的拒絕邊界

- source artifact 仍以串流方式核對 raw tar SHA、完整 rows、mode/type/blob；此外把
  `exports` 綁到完整 Git rows 數，把正整數 `pins` 綁到 runtime manifest，並把原始
  28 檔 `SOURCE.json` raw SHA 固定為
  `6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae`。
- 原始 28 檔逐檔以 bytes/SHA 對 artifact/native closure；native closure 另要求
  entry、adapter、trust、capture、transaction、systemd helper。
- workflow 證據仍須來自同一份 source rows。M1 `fast` job definition body（不含
  `fast:` 行，`rstrip` 後補一個換行）固定 SHA-256
  `be1b6a0b50b3d92fcb145db598d2cb4aef7016351f560df3f58f4b286d7f18a0`；
  其餘 required jobs 逐一核對 fixed-dialect source steps 與 API job steps，拒絕
  job/step `if`、`continue-on-error` 與未知 shell。
- required command 為原四條加五條 `test_native_{trust,capture,transaction,adapter,systemd}.py`；
  每條必須在指定 owning job 出現恰好一個執行群組。GitHub `Run` group header 與
  shell echo 可共同構成同一次執行，不能因重複顯示誤拒，也不能跨 job 冒領。
- 同時接受 raw API log 與 `job<TAB>step<TAB>timestamp<TAB>line` 的 `gh` 文字；後者
  的 job/step prefix 必須屬於相應 native job evidence。
- 每個 Node reporter block 必須恰有 tests/pass/fail/cancelled/skipped/todo 六項，
  `tests = pass + skipped > 0`，且 fail/cancelled/todo 全為零。Python 結果陣列須
  依序精確等於 `pythonCounts`，每項緊接純 `OK`，不接受 skipped。
- 唯一歷史 skip case 是「真EP63唯讀143來源/73176335bytes與工具樹可digest，原件SHA前後相同」；
  只有宣告該符號時可有一行同名 `# SKIP` 與一個 skipped metric，且 approved
  source row 必須是含 `!process.env.EP65_FLOW_REAL_EP63_ROOT` 的固定測試 blob。
- review pair 繼續綁定同 round/head/tree/plan、provider/family、raw SHA、report 與
  launcher refs；launcher argv 的最後一項現在也必須是本輪 subject ref path。

## 私有 corpus 覆蓋

正向 corpus 分別走 realistic `gh` prefix + header/echo 與 raw API logs，涵蓋一個
允許 skip 與零 skip 版本；review corpus 走雙 provider、雙 raw report、雙 launcher
的完整正向驗證。反向 corpus 包含 command 缺漏、metrics 算術漂移、額外 Python
結果、非純 OK、attempt pairing 漂移、API step 缺漏，以及 provider 的
report/launcher/rawRef 互換。

## 本地結果

```text
python3 -I -B scripts/friday-operator/test_native_trust.py
Ran 20 tests in 0.095s
OK
```

這是本地、私有、合成驗證結果；不是 native runner 或正式 release 完成證明。
