# C06 唯一 R1：B1–B5 同點複驗

## 結論

**REJECT。Spec compliance：REJECT；task quality：REJECT。**

原 review thread：`f1b7c9ec-ccff-4a62-9db9-221b0adce723`。這是該 thread 的一次同點複驗，不是新一輪 spec review。**B1 仍 RED，依指示保存即止；沒有修 source、派工或新增自動修正輪。**

## 受核身分

- Native task：`task_e_6adb4bde8b3c83239f8f6aa1309c9dfa`。
- Controller base／本機 candidate HEAD：`fbbc71da1f279805af8006dd4d226eb851748411`。HEAD 是 immutable controller candidate 的基底，不冒充 native 作者 commit。
- Candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-prior-debt-r1-review-20261023`。
- Native full diff：234130 bytes，SHA256 `73def0c96ea88383ba0b1614af402d1e618626f7ccf90169046ac66daa5ed77a`。
- 先讀 R1 `review-package.json`、original/fix spec、完整 native diff 及作者 report/raw。package 的 13 筆 owned pins、5 筆 additional readonly pins 全部符合；作者 report 所列 raw artifact bytes/SHA 也符合。
- Spec、package、source/tests、native 報告／raw 的完整 SHA/bytes：`before-pins.json`；同一批 after 核對：`after-pins.json`。所有 subject pins／HEAD／Git dirty status 保持原樣。
- 實跑 Node：`v24.13.1`；shell cwd：`/home/chenkuichen/app/jcv-podcast`。driver 一律 absolute import candidate，不從 main 取執行 source。
- Host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`；shared context check PASS，revision 84，state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`。

## 每 blocker 的複驗狀態

| 原點 | 結果 | 本次證據／限制 |
|---|---|---|
| B1 | **未解，material RED** | 空 canonical 的 producer 已產五筆＋CASH、formal 未改；但真 packet／真 bound reader 的可讀正例失敗。原 probes 只查 producer 結果，不能證明 consumer 可讀。disclosure 分支也有同樣 gap 重算落差，後者只作 source 證據，不另稱 runtime 已跑。 |
| B2 | **原反例窄範圍已拒絕** | 刪第五筆在 authorContext 與真 builder 內早拒；同一人口／完整性目的未放寬。duplicate、Wednesday parent、name/direction/window 合併改動、空 receipts、raw/manifest 漂移、缺來源、symlink 均通過原拒絕斷言。未把這些提升為全面來源身分矩陣通過。 |
| B3 | **部分驗通，完整 freeze 未簽收** | 原 late-canonical 例在 writing 保同 bytes 通過；已綁 raw 漂移拒絕。尚未完成「正常 research brief 實際綁定→writing 同版＋晚到 actual」全鏈，因 B1 RED 停止。 |
| B4 | **未完成驗證** | 未啟用 writing plan 不再塞 producer，EP52 baseline 使用新明示 `priorDebtRef` 經真 builder/checker 通過。但未跑正常新 research caller→producer→builder→checker→context→writing；不以 plan 或新參數存在宣稱接通。 |
| B5 | **未完成驗證** | 已讀新增 early-return 落盤分支；未執行要求的正常 inspect 漏名→更新舊空 issues durable state 無模型負例。不能把新 JSON 欄位或 source 分支當已驗。B1 RED 後不再開 probe。 |

## 唯一 material blocker：B1 的合法投影被自己的 reader 拒絕

位置：`podcast/tools/prepare-prior-debt.mjs:137–159,185–195`。

R1 `projection()` 在 canonical／historical 人口不同時，合法地把版本差異加進 `historical.gaps`。但 `readBoundPriorDebt()` 只用 `projectSelected()` 重建 `expected`，該函式只產三條基本 gaps；最後 exact JSON 比較包含 gaps，因而把 producer 自己追加的差異說明判為 `generated projection semantic drift`。

這不是 checksum 漂移、壞 fixture、未捕捉產品早拒，也不是要放寬語意斷言。**B1 的要求是合法 contextual 投影應可讀，而不是應拒絕。**

### 同點可重跑反例

Driver：`b1-consumer.mjs`；raw：`b1.stdout`、`b1.stderr`、`b1.exit`；結果：`b1-result.json`。Node 24，exit **1**。

1. 從 candidate 精確讀既有 EP66 **完整原 manifest**，不縮寫、不改 manifest bytes；只在 own `/tmp` 放四份實際選用 raw。逐筆驗 manifest 宣告的 bytes／SHA。
2. 完整 manifest：50073 bytes，SHA256 `56a97617e0c1413f313b732e69386501bcfd430a9a8d90b2d0cf1e2cdb6f4ab8`。parent 是 resolver 解出的 EP64，不用 Wednesday 代親代。
3. packet-only baseline：真 producer→真 bound reader→真 authorContext，五筆可讀、獨立 `FROZEN_CASH`、actual `null`，通過。
4. 新 fixture canonical 三份 call/contract 陣列合法改空；CASH issuance **原 bytes 不變**；packet 四份／manifest 全未變。這是受控反例資料，不是改 candidate formal 原件。
5. 真 producer 成功寫五筆／CASH，`formal_population_changed:false`；逐檔 SHA 確認未改 fixture 的 canonical formal 人口。
6. 新 generated：7022 bytes，SHA256 `d139f9718b03f2515191292b96791a2308a42ee35e668a724672f5ae3ccf8c80`，多出合法 gap：`canonical formal population differs from reviewed historical packet (0 vs 5); formal population was not changed`。
7. 真 `readBoundPriorDebt()` 對該 producer 回傳的正確 SHA/bytes ref 拒絕：`PRIOR_DEBT_BLOCKED generated projection semantic drift`。在 author/builder/fixed consumer 可使用之前即斷鏈。

因此，不能以 producer 的 `calls.length === 5` 或作者「B1 resolved」視為已修。最小尚缺的是**由 frozen 來源可重算且 producer/reader 一致的版本差異語意**；不能直接忽略 gaps、放寬 exact compare，或讀 ambient 晚到來源補判。本次只記缺口，不補 source／不再派修。

## 舊 driver 的早拒與 harness 區分

原 Pi driver／raw 以及作者 R1 指向版全部唯讀。本目錄 `probes.mjs`、`builder-probe.mjs` 由原 final driver 衍生，僅變更：

- candidate absolute root；
- builder baseline 新明示接口 `priorDebtRef: made.path`；
- 把同一 `PRIOR_DEBT_BLOCKED generated projection semantic drift` 的捕捉移到 author／builder 呼叫外層。只接受這個拒絕，其他異常仍拋出；原「缺第五筆不得通過」的斷言保留。

結果：

- `probes.mjs`：**14 pass / 0 fail，exit 0**。這只代表原 driver 的十四個要求，不是 B1–B5 全閉合。
- `builder-probe.mjs`：無本集 forecast 的五筆 baseline 真 builder/checker `ok:true`；刪第五筆後真 builder 早拒，**exit 0**。不需要等 mint receipt 後才算拒絕。
- 作者的 13/14 與 builder exit 1，在上述刪筆位置確實是 **harness 未捕捉產品已早拒**；本次不把它們當產品 RED。
- 與之不同，`b1-consumer.mjs` 是合法 producer 輸出的**正例**，reader 應接受卻拒絕，故保留 exit 1，不改成 expected throw。

## 作者 raw 與 task quality

作者 direct raw 可核，不沿用初票的 377 自述：

- `direct.command` 有七份相關測試 argv；`direct.stdout` 94574 bytes、SHA256 `89b3bd1b092745145a9b5945fbe10e0e77290b4324074e340af83f03fa47caee`。
- raw footer：tests **390**、pass **390**、fail/cancelled/skipped/todo **0**；stderr 空、exit 0，均匹配作者 report pins。這次承認是作者完整 raw 證據，不是僅 matrix 自述。
- 本次獨立實跑是上述三支 bounded drivers，Node 24；**未重跑七 suite／fullCI**。B1 material RED 後按指示保存即止，不為補綠重跑。
- 作者新增 deletion 斷言能抓原 B2；但 canonical-empty/disclosure 原 probes 僅查 producer 人口，未驗該 doc 可被真 reader 消費，造成「B1 resolved」過度宣稱。作者無正常 caller 全鏈與正常 durable 無模型矩陣 raw 可供本次簽收。
- 仍不能用 390/390 推論 B1–B5 全修好或全面系統驗收。Task quality 因此 **REJECT**。

## 命令、fixtures、層級界線

`OUT`＝本報告目錄。三支 driver 各只跑一次，依序：

```bash
node "$OUT/probes.mjs" >"$OUT/probes.stdout" 2>"$OUT/probes.stderr"
printf '%s\n' "$?" >"$OUT/probes.exit"
node "$OUT/builder-probe.mjs" >"$OUT/builder.stdout" 2>"$OUT/builder.stderr"
printf '%s\n' "$?" >"$OUT/builder.exit"
node "$OUT/b1-consumer.mjs" >"$OUT/b1.stdout" 2>"$OUT/b1.stderr"
printf '%s\n' "$?" >"$OUT/b1.exit"
```

`commands.json` 記 exact argv／Node／cwd／streams／exit。`fixture-seed.json` 是原 driver 的小 fixture 原件；B1 額外使用完整真 manifest，保壓縮原件及 raw pins／重建 driver，不複製整樹。own `/tmp` 在 driver 完成清除，不觸其他 workers。

source/test/native 原件、main/integration 全唯讀；沒有 network/provider/model/subagent/credentials/Notion/VM/Git mutation/npm install，也沒有重跑 C03/C08/G1G2。沒有因 B1 再開新 review／自動修正。current source fallback，不從舊 graph absence 判缺。

未完成的正常 research caller→全部真 consumers／writing 同版正例、真 durable 無模型負例，明列 **未驗證**，不拿直接 reader 正例取代。這是停止後的驗收限制，不是假稱完成。

精確 before/after pins 與證據總量見 `evidence-manifest.json`，總上限 196608 bytes。此結論不含 formal 供料、公開 proof、native 實錄、模型互審／採用、部署或系統完工。
