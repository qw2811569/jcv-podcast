# compute-verdicts 測試依賴修復（2026-09-15）

## 結論與範圍

Cowork 的直接根因可重現：fixture 少複製 `tools/lib/official-vm-transport.mjs`，`market-fetch.mjs` 第18行匯入失敗。只修測試與回歸入口，未修改 compute-verdicts 產品碼、排程、registry、raw／witness、持倉、已錄稿或裁決檔，未提前建立 EP55；C 排期不變。

不能由本次測試紅燈推論產品結算失效；「自9/11持續沒有測試護欄」的時間跨度也未由本次查驗證明。本次只確認修前獨立跑失敗、修後恢復。週五正式開獎會經 `run-slot.mjs` 的 compute-verdicts 步驟；週三每週對帳單的 `run-weekly-scorecard.mjs` 則呼叫獨立 collect／verify／gen 工具，不能把兩者當同一直接呼叫路徑或宣稱兩輪都曾停工。

## 修改

- `tools/compute-verdicts.test.mjs:26`：fixtureFiles 只補 `tools/lib/official-vm-transport.mjs` 一列，既有 threshold-grammar 保留。
- 同檔第53行起：Node ESM parser 只 parse、不 evaluate，遞迴檢查全部13個 fixture 模組的靜態 import／re-export。無其他漏掉的靜態傳遞依賴；非相對、非內建依賴明報錯，不靜默略過。動態 import 不在這個檢查宣稱範圍。
- 同檔第81行起：新增一項閉包檢查，並在隔離 fixture 真正刪除 transport、threshold 分別驗非零、恢復後驗零；不刪正式檔、不改舊37項斷言、不 skip。
- self-media `package.json:17`：新增固定 `test:podcast-runtime` 清單，原242項加本次38項，共280項。
- `cowork-workflow.md:145`：Code 流程修改後採此固定核心回歸，免去每輪手挑檔案；不把測試插入 Cowork 寫稿排程。

完整 `npm test` 的 `podcast/tools/*.test.mjs` 原本就包含 compute-verdicts，現行 `.github/workflows/ci.yml` 也呼叫 npm test。先前163／242是手選的局部回歸，沒有涵蓋這個檔；不是有意從完整 CI 排除。新增指令是固定的較小核心集合，並未在本輪執行全部 npm test，也沒有部署／改遠端 CI。

## 原始輸出

修前：

```text
node --test docs/self-media/podcast/tools/compute-verdicts.test.mjs
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '<temp>/podcast/tools/lib/official-vm-transport.mjs'
imported from <temp>/podcast/tools/lib/market-fetch.mjs
ℹ tests 37
ℹ pass 2
ℹ fail 35
exit=1
```

修後同指令：

```text
FIXTURE_IMPORT_CLOSURE ["tools/collect-reveal-scan.mjs","tools/compute-verdicts.mjs","tools/init-reveal-adjudication.mjs","tools/lib/evaluation-plan.mjs","tools/lib/market-fetch.mjs","tools/lib/official-vm-transport.mjs","tools/lib/q4-return-band.mjs","tools/lib/research-mainline-price-evidence.mjs","tools/lib/research-mainline-settlement-profile.mjs","tools/lib/research-mainline-strategy.mjs","tools/lib/reveal-daily-contract.mjs","tools/lib/strict-number.mjs","tools/lib/threshold-grammar.mjs"]
FIXTURE_MISSING_DEPENDENCY_BLOCKED tools/lib/official-vm-transport.mjs
FIXTURE_MISSING_DEPENDENCY_BLOCKED tools/lib/threshold-grammar.mjs
ℹ tests 38
ℹ pass 38
ℹ fail 0
exit=0
```

本輪開工工作樹的原37項全過，另有1項新檢查；不是把期望37改成38來掩蓋失敗。此工作樹包含先前 WIP（card-first 測試等）；git HEAD 是另一版本、有36項，不能混當本次基線。本輪未修改既有37項斷言，也未修改 compute-verdicts.mjs；未提交整包 dirty tree。

核心回歸：

```text
npm --prefix docs/self-media run test:podcast-runtime
ℹ tests 280
ℹ pass 280
ℹ fail 0
exit=0
```

本機 Node v24.13.1；CI 宣告 Node22，本輪未在實際 hosted CI 執行。沒有把隔離測試當成9/16／9/18自然排程成功。

## 檔案回執

| 檔案（相對 self-media） | bytes | SHA-256 |
|---|---:|---|
| podcast/tools/compute-verdicts.test.mjs | 45943 | 709468495a6794827a113870fbd5214aeb47b0934bbe46b85e5fe71c235d7beb |
| package.json | 4176 | b4bc0bab5eddcb23ddd1be6aab06d23c694eeca8ffa14bbc0751e564258778bc |
| podcast/cowork-workflow.md | 55805 | 11aade4a5da0984bd1f32c792de059456a044b90f596acced079d68b098893b1 |

裁決檔仍為24365 bytes、SHA `512a5aa19bf1d10c58a6722376161de1d054409e60334750beb9a9013b5614bc`；讀回 `ep55_exists false`。`git diff --check` 對本輪來源檔 exit0。

## Claude 獨立覆核與 Code 回覆

原文在 `/Users/chenkuichen/app/test/.tmp/verdict-fixture-20260915/claude-review.md`，兩輪皆由 Code 讀回再追加回應。

- Claude 核心修法 **ACCEPT**：另查實際 import 鏈無其他靜態漏項，沒有模組 evaluate／行情副作用，也不依賴新增 npm 套件。
- Claude 實跑 Node24與Node20均38/38，核心入口280/280；Node22無本機實跑，不能以兩端通過冒充CI實跑。
- Claude 初次把38項標成「HEAD＋修法」，第二輪已更正為「開工工作樹37項＋本輪1項」。HEAD36項是另一基準。
- 整包工作樹包含既有 parse5、card-first 等其他改動，未在本輪撤回或提交；核心修復的 ACCEPT 不放行整包 dirty tree。
- Claude 仍對相對 HEAD 的舊斷言 diff 保留意見；Code 明確反駁：本輪 patch 未觸碰那個舊測試，不能混同歷史 diff 與本輪新增。此項歸屬分歧原文保留，不宣稱全歷史差異已有共識；本次測試修復及原37項恢復的實跑結果一致。
