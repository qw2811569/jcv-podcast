SCOPE_EXTENSION_REVIEW: v1
REVIEWER: Claude
REVIEW_SUBJECT_SHA256: f0da5c97def11fa0ce8dfbe37cae7696c8b7043adfe76fd76bb17178de4ae898
DECISION: PASS

## 獨立複核方法

不引用 brief 給的結論，自己重算：

1. `shasum -a 256` 逐檔重算 `ep54/上週大小事開獎/sources/*.source.txt`（6 檔），比對 `calendar-feed.json` 記錄的 `raw_sha256`。
2. 逐一核對 `editorial.json` 的 `authored_from` 文字。
3. 實際跑指定的 `check-card-source-alignment.mjs ep54 --record --scope-extend --font-rebaseline ...` 指令，讀它自己印出的 subject 與 exit code，不採信 brief 轉述的執行結果。

## 發現：原本我在 claude-event-review-final-2026-09-11.md 提的問題已真修

之前那份報告指出 5 筆不同來源（holystone / moneydj-holystone / tsmc / cna-tsmc / bls-cpi）共用同一個假 `raw_sha256`。這次獨立重算：

- `holystone-august-2026-revenue.source.txt` → `657cca2c...` = 記錄值，符合
- `moneydj-holystone-august-2026-revenue.source.txt` → `aafba68a...` = 記錄值，符合
- `tsmc-august-2026-revenue.source.txt` → `ce67150b...` = 記錄值，符合
- `cna-tsmc-august-2026-revenue.source.txt` → `589f3759...` = 記錄值，符合
- `bls-cpi-august-2026-schedule.source.txt` → `49dd28fc...` = 記錄值，符合

五筆現在各自獨立、各自真實 hash 對應自己的檔案 bytes，不再共用同一值。原本那個假雜湊值（`c6bd7ea0...`）現在只掛在 `web-verification-20260911.source.txt`（原始 bundle 檔）自己身上，沒有再被冒充成另外 5 個來源各自的雜湊。**Codex 的反駁成立：這不是憑空造假，是原本綁同一份 bundle 檔、現拆分後逐檔重算，且我獨立驗算過確實對得上。** `authored_from` 文字也已改成「raw_sha256綁上述取證檔bytes，不冒稱HTTP原始網頁」，用詞誠實。

## 發現：--record 實際上沒有真的完成

照 brief 給的指令原樣執行：

```
node tools/check-card-source-alignment.mjs ep54 --record --scope-extend --font-rebaseline --reviewed-by Codex --reason '...'
```

exit code 2，印出：

```
SCOPE_EXTENSION_SUBJECT_SHA256=f0da5c97def11fa0ce8dfbe37cae7696c8b7043adfe76fd76bb17178de4ae898
RECORD 中止：--scope-extend 必須提供恰好兩份 --review-evidence（Codex 與 Claude 各一份）。
```

subject 跟 brief 講的 expected 一致，這點沒問題。但工具本身的 gate 是要兩份 `--review-evidence`（指向 Codex 與 Claude 各自的 review 檔），brief 給的指令沒帶這兩個參數，所以**這次跑完 receipt 沒有真的寫進去**，不是我拒寫，是工具自己擋的。

這份檔案（`claude-ep54-three-scope-final.md`）跟 `codex-ep54-three-scope-final.md`現在都已存在，理論上可以補上 `--review-evidence ep54/reviews/codex-ep54-three-scope-final.md --review-evidence ep54/reviews/claude-ep54-three-scope-final.md` 這兩個參數再跑一次讓它真的落地——但那是下一步動作，不是本次複核範圍，也不該由我自己順手加參數重跑（record 是會改動版控產出物的動作，brief 沒授權我執行那個變體指令）。

## 結論

- 卡片內容與雜湊誠實度：**PASS**（五源假雜湊爭議已用獨立重算證實修好，不是文件說說而已）。
- `--record` 交易本身：**尚未真正寫入**，仍缺 `--review-evidence` 參數才能收尾。若要「關閉 provenance」，下一步要帶上這兩份 review 檔重跑一次 `--record`，不能只憑這份文件的存在就當作已經 recorded。
