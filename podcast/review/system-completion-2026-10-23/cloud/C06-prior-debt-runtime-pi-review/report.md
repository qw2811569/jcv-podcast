# C06 獨立 spec compliance + task quality review

## 結論

**REJECT。Spec compliance：REJECT；task quality：REJECT。**

不是因為缺 optional actual／formal proof 而退件。確實存在「五筆變四筆仍通過真 builder/checker 和固定單元 consumer」、「canonical 空時丟掉受核 packet 五筆責任」、writing 重選晚到來源及未明示啟用的新硬門。delivery 的 deterministic issues 又放在正常漏稿已先被退回之後，不能算 durable delivery issues 已接通。

不執行修正、不耗 Cloud 修正輪；交 root 決定是否派原 ticket 唯一一次定點修正。

## 身分、pins 與操作限制

- 唯一 spec：`../C06-prior-debt-runtime-work-order.md`，SHA256 `daa2124a1c6326abca44f6b9d86fe9a7eeae9b932d8706f97ec7f46fe1accc92`。
- input package：`../C06-prior-debt-runtime/review-package.json`，SHA256 `f39a510039a83a83d9e94d09703aa4d7367d4657d09758b77b456b77a71b03b6`，其中所有 17 筆 files 的 bytes/SHA 均吻合；完整值在 `before-pins.json`。
- Native task：`task_e_6adb43c77434832394debeae5abcfdfa`。
- Base / candidate HEAD：`bb4c4a2af25ed6fa352061a7b7375dab823acf2b`。
- Native full diff：69229 bytes，SHA256 `3e78af7733b87e38a3bf31d2f3be7087c7b8853bd4aa80e2185a91a61f676784`。完整讀 diff，不用 graph 缺節點判缺；新 producer 用當前 source fallback 核對。
- Candidate physical root：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-prior-debt-review-20261023`。
- Host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`；Node `v24.13.1`。
- shared-context check：PASS，revision 84，state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`。只確認環境，不做 VM 操作。
- 所有 candidate source/test、native evidence 唯讀；candidate Git status 與受核 pins before/after 相同，見 `after-pins.json`。未 stage/commit/push，未回退 dirty，未改 main/integration source。未用 network、credential、外部 facts、Cloud、model、子代理或 P1 寫入。
- 持久寫入僅本報告目錄；fixture 操作僅新建自己的 `/tmp`。probes 每例覆用並清除自己的 current fixture；保留 seed/driver 供重建，不留多份來源樹。

## Material blockers（去重後）

### B1 — canonical 空／disclosure-only 會失去 contextual 責任（高）

位置：`podcast/tools/prepare-prior-debt.mjs:52–55,93–99`。

`canonicalSources` 只看三檔存在，`??` 令 packet 永不參與版本差異與原 call 義務合併。`canonical-empty` fixture 保留受核 packet 五筆，canonical 三份合法陣列改空，CASH issuance 原 bytes 不變：producer 寫出 `calls:[]`、`source_level:canonical_parent_bytes`，而不是五筆 contextual 歷史義務。該 doc 之後更會被自身 reader 的非空檢查拒絕。`canonical-disclosure` 則直接報 `published call population differs from frozen calls`，同樣沒有交出歷史五筆 context。

可重跑：`probes.mjs` 的 `canonical-empty` / `canonical-disclosure`；raw `probes.stdout/stderr`，exit 1。這裡要求的是保留歷史 context，不是改 formal 人口，也不是把 disclosure 變成承諾。

最小必要修法：核 canonical 與允許的受核 manifest/raw；分離 formal 人口與 contextual 歷史義務，保留差異原因、選用版本、原 call_id 和 CASH。來源真壞仍 fail closed，不用任意掃描代替。

### B2 — reader 只驗外殼／雜湊，沒有完整投影重算（高）

位置：`prepare-prior-debt.mjs:146–156`；`build-cowork-brief.mjs:1018–1034`；`lib/podcast-author-context.mjs:223–243`。

receipt SHA 只能證明被綁 bytes 沒漂，不能證明 generated 的語意來自它宣稱的 raw。reader 沒有按受核 source 重算完整 ID 集合／逐筆欄位，也不要求來源 receipts 的完整角色集合。

**實跑兩層反例：**

1. `builder-probe.mjs`：沿既有 EP52 fixture constructors，真 producer 產五筆；無本集 forecast，真 builder→writeCoworkBrief→checkCoworkBrief baseline `ok:true`。刪 generated 的第五筆、保留原 source bytes，再讓**真 builder**建新 receipt／brief，真 checker 仍 `ok:true, errors:[]`。斷言要求拒絕，實際 exit 1。這不是手改 brief 來繞過 checksum，也沒有注入被測 helper。
2. `probes.mjs`：EP66 packet 真 producer 五筆，刪 `EP64-8112` 後新 doc receipt；真 authorContext 只輸出台表科、勤誠、弘塑、達發。正文只講四檔，真 `inspectFridayFixedUnits` 回 `issues:[], inputIssues:[], calls:4`，漏至上未報。原 raw 五筆完全沒改。

另三例：generated parent 改成 Wednesday `ep65`、改原 name/direction/window（2099）、清空 `source_receipts`，真 authorContext 均未拒絕。對照 duplicate ID、已綁 raw/manifest 漂移、缺 source、source symlink 均能拒絕；不是所有安全檢查都壞。

最小必要修法：同一 bound reader 對具名 frozen 來源完整驗 identity、parent resolver、來源角色／manifest/raw binding，重算完整 call population 與所有語意欄位並 exact compare；consumer 不重選 live 最新來源。builder/checker/context/fixed units 均用該 reader。保留刪一筆、重複 ID、metadata／來源缺失的真正負例；不要只用 self-hash 充語意驗證。

### B3 — writing 重選晚到 canonical，而非只驗研究同版（高）

位置：`prepare-prior-debt.mjs:159–175`。

`projection(root, episode)` 在判斷 phase／讀現存 generated 之前執行。`late-canonical`：研究已綁 packet generated，之後只新增與 packet **相同原 bytes** 的 canonical 三件與 CASH issuance；writing 重新選 canonical，得到 `existing generated content/source differs`，不能保留研究同版續行。這不是已消費來源漂移：研究已綁的 packet、manifest、doc 都未改。

最小必要修法：writing 由研究 brief 指定的 generated ref 及其 source receipts 起讀，只驗那些 frozen bytes／語意；不得呼叫 live 選源去比較新版本。缺／壞已綁來源仍拒絕；晚到 canonical/actual 不能替換或阻斷同版 context。

### B4 — EP>=66 無條件開新 gate，不符合明示 ref 啟用／歷史相容（中高）

位置：`run-cowork-handoff.mjs:236–240`；`build-cowork-brief.mjs:1018–1021`。

`historical-opt-in` 直接呼叫真 plan，不給任何新製作 ref，writing prepare 仍加入 `prepare-prior-debt --phase writing`。producer 在無 generated 時必拒絕；不是歷史 brief 可自行保留舊人工 ref 的路徑。builder 則以 generated 檔案存在決定加入新 receipts，未核「本次明示啟用」。不能以 `ep>=66` 或檔名存在取代 spec §8 的啟用邊界。

最小必要修法：沿既有 ref／契約明示開啟，writing 依研究同版啟用狀態；未啟用的合法舊 brief／人工 previous_review_ref 維持舊 reader，不追補新硬門。不需擴檔發明新頂層 schema。

### B5 — 正常已知漏稿在 durable debt issues 落盤前已 return（高；source-path 證明，未跑模型）

位置：`run-cowork-handoff.mjs:158–159`、`check-cowork-staged.mjs:195`、`run-podcast-delivery-job.mjs:324–340,539–541,804–820`；reviewer context 形狀見同檔 `112–140`。

真 staged checker 已把 Friday 固定單元缺名列為 errors；正常 inspect 因此回 `WRITING_REVIEW_REQUIRED`。delivery 在 `observed.state !== SELF_REVIEWED_DRAFT` 時，**建立／更新 durable state 之前**直接回傳 errors。新增 `prior_debt_check` 卻在互審接受、採用 draft 之後才執行；所以正常同版已知 missingcall 的路徑不會抵達這段，也沒有將 deterministic issues 加到當輪 reviewer context。現有舊空 issues state 可仍留在磁碟，只有本次 returned errors 是新的。

這是實際 source 執行順序的反證，不宣稱跑過 durable delivery 模型／採用流程。最低修法：在正常 inspect 退回前，以當版 staged script／brief／source digest 持久記錄 deterministic issues，且可供既有 review context 使用；不新開互審、不繞過 staged gate、不改 adoption/Notion。補真 consumer-shaped 無模型負例驗「舊空 issues + 新漏稿」會更新 durable 診斷且不耗額度。

## 已驗通／尚未驗通的層級

| 層級 | 本次證據與限制 |
|---|---|
| Producer + packet | 五筆原 ID、獨立 FROZEN_CASH、未綁 actual、無 hit rate/READY；manual 保全及同 bytes mtime 冪等通過。canonical 空／disclosure 反例失敗。 |
| 正常 handoff | source 可見 research producer 在 builder 前、writing 不加 --write，原 executor 在 producer 前及每 step 前檢 recording markers；未跑完整 EP66 research/writing handoff。plan 無 ref 仍啟 gate 已反證。 |
| Builder/checker | EP52 consumer-shaped fixture 無本集 forecast、不注入 selection/helper，baseline 通過；刪 projection 一筆仍通過，反證完整人口驗證。不是 EP66 正常整鏈完成。 |
| Author caller/context | 真 author caller `run-podcast-author-job.mjs:946` 會取得 authorContext；實跑 typed context 五筆／CASH，以及上述不完整投影反例。未啟模型，未稱模型已實際使用。 |
| Fixed units | 不傳 inputs stub，真 consumer 自讀 brief、raw、registry、board、events；完整五名正文零 issues、逐一漏名均被抓。污染 projection 後四名正文也零 issues，是 B2。 |
| Staged / recording | exact source 可見共享 core（`check-cowork-staged.mjs:195`、`check-recording-ready.mjs:120`）；未執行兩支完整 gate，不能稱兩個 gate 全 PASS。 |
| Delivery durable | B5 是 source-path blocker；未模型互審／採用／Notion、未實跑 durable 狀態矩陣，不以欄位存在當已通。 |
| 其他守衛 | missing/壞 raw、manifest SHA 漂移、duplicate ID、symlink 有 bounded 反例。DRAFT 冒 actual、來源 traversal、跨集 raw、future source metadata、原 W04／EP65已錄／author 額度等完整矩陣未重跑，列未獨立證明；不從現有命名推通過。 |

## Task quality 與作者證據

- Production 改動限 spec 六檔；tests 改動亦在 allowlist，未見越權改 C08/C14 或其他 production 檔。這點通過。
- 作者 `focused.stdout/stderr/exit` 有 5/5 raw，bytes/SHA 對 package；只能核該 focused raw。`matrix.md` 的 377/377 沒相對應完整 raw stdout/stderr/argv/exit，不認為 377 已驗；本次未為此跑 full suite。
- 作者未交 report.md/json。原 RED 只剩摘要 `pass 1/fail 4` 與 path mismatch，沒有逐 case raw／argv；它不能證明 work order 主要 runtime 缺口先 RED 後 GREEN。
- 作者 context tests 直接手造簡化 brief，handoff 新 test 只檢 plan；無正常 handoff→builder→checker→context 全鏈證據。delivery 未新增本票專屬負例。
- 作者「deletion/duplication」測試只改成 duplicate ID，沒有刪一筆；「future target and traversal/symlink」實際只把 target air_date 改到 parent 之前，沒操作 traversal/symlink，也不是未來來源日期。測試名稱不能冒充覆蓋。

## 可重跑命令、raw 與 fixture

設 `OUT` 為本報告目錄；實跑 shell cwd 為 `/home/chenkuichen/app/jcv-podcast`，Node 24。兩支 driver 內使用 absolute candidate imports，不依 cwd 讀寫專案資料，所有資料 writes 僅 own `/tmp` 或 OUT。

```bash
node "$OUT/probes.mjs" >"$OUT/probes.stdout" 2>"$OUT/probes.stderr"
printf '%s\n' "$?" >"$OUT/probes.exit"
node "$OUT/builder-probe.mjs" >"$OUT/builder.stdout" 2>"$OUT/builder.stderr"
printf '%s\n' "$?" >"$OUT/builder.exit"
```

- Final probes：14 個 requirement probes，6 pass / 8 fail，exit **1**。八個失敗按 B1/B2/B3/B4 去重，不冒八個獨立 bugs。`probe-results.json` 留精確 argv／fixture SHA／assertion。
- Builder：baseline `ok:true`；刪一筆後 checker 仍 `ok:true`，拒絕斷言失敗，exit **1**。
- `fixture-seed.json.gz`：只保留所選四份來源及縮小 manifest／registry／manual；來源四筆 raw 原 bytes，manifest 保留原頂層 metadata、files 限所選四筆。不是原 EP66 packet 全量重播。builder fixture 則由 driver 具名擷取既有 fixture constructors，source/test 版本另釘在 `after-pins.json`；五個合成公司只作 population/checksum 反證，並非市場 facts。
- 初次 driver 的 fixture 建構錯誤（CASH issuance 被重序列化／清空；builder 擷取函數與 registry predecessor）都保留在 `.v1.gz` / `.v2.gz`。修正 fixture 而未放寬斷言；**不把那些建構失敗當產品缺陷**。本報告 B1/B3 只引用 final raw，該 CASH issuance bytes 未變。
- `evidence-manifest.json` 記持久 artifacts 的 SHA/bytes、總量（<=131072 bytes）；`before-pins.json` / `after-pins.json` 記 exact 受核 pins、HEAD、dirty status。

接受範圍即使修後也只可能是 C06 source 窄接受＋bounded local fixture；目前是 REJECT。沒有真 EP66 formal 供料、公開 proof、正式實錄、部署或系統全面驗收宣告。
