# V/S 初票靜態 gate

**四票均 REJECT／INCOMPLETE，不能只補 first RED 就當 Done。** 本輪只讀已回收 source、原 raw、工單及文件；0 tests／probe／Pi／Cloud／recover／產品修改。完整 pins、18 項 source anchors 與原 owner 索引在 `initial-static-gate.json`。

| 票 | 實變 prod/test | 真 footer tests/pass/fail | 首次失敗分類 |
|---|---:|---:|---|
| V | 4/1 | 22/21/1 | import 時 `PODCAST_WORKSPACE_ROOT_UNSET`，job test file 未載入 |
| S-A | 4/0 | 67/66/1 | copied promote fixture 漏新 readonly helper，`ERR_MODULE_NOT_FOUND` |
| S-B | 4/0 | 77/76/1 | copied reveal fixture 漏 `friday-copy-amendment.mjs` |
| S-C | 2/1 | 117/17/100 | 產品 Node／Bash 語法錯誤 |

四票都是作者 Node v22.22.2、exit1、0 skip；保留各自單份原始執行回執，不相加成 unique coverage。Root 已逐 native blob 恢復 87 檔＝16 個 source/test＋71 個 evidence；HEAD 仍 `8f2a638…`，index tree `d586fca…` 非 commit。539 inputs 按具名 overlay、原72 native、四個 legacy declaration/body 均再核 exact；helper 仍原34204B／4d644e…。

V 有 v4 欄位、startGuard 傳遞及 commit leaf 的窄進展，但 F31 prompt／reservation／state／resume／adoption 多個寫點仍未 final-fresh；F33 catch 仍能把 typed source error 吞成 business rollback／journal／stop。無 flags 時 optional PIN 後直接回 null，owned target 可落 legacy。issuance calendar loader 仍只認 v2/v3，v4 回 null；own-B/G normal checker 未閉合。seq9 ep68 STOCK、COMMITTED／index／journal／完整 checker、F31–33 同 caller 正例與雙 OS drift 全缺。21 PASS 是 strategy 舊例，新增 transport test 也未載入。

S-A 已把 context 驗證移到首 fetch 前，並加 draft／recovery／commit leaf，但 promote 沒在 checker 前固定 payload＋sidecar bytes，最後只驗當下自洽 pair，無法證明是同一 checked pair。owned residue 無 flags 的 legacy fallback 未堵；editorial builder/checker 與四 tests 均未變，bound companion／session 語義及三 phase 的全部實際子 effect 未閉合。沒有真 collector→checker→promote、三 intake normal artifacts 或逐 port 雙 OS 收據。K2 未接受不是免交可用 frozen fixture 正例的理由。

S-B 的 async release/startGuard 與 stage redirect 只是 partial。mutating `runSlotShellGuarded` 固定拋 `BOUND_CHILD_PORT_REQUIRED`，沒有 first/final Python／各 child iteration、scan promote、marker、manifest、registration、restore 全 ports；安全拒絕不是 normal 成功。Python 沒有真 Node verifier／完整 input view／Node canonical promotion。release 解析的 context E/date 未傳入核對，reveal 的 selectionDate 未消費；typed／owned-residue routing 也未閉合。三 tests 未變，正常 Python、合法 V 同 subject issuance／B/G、正常 release、全部雙 OS 證據均缺。

S-C raw 首錯是 checker:373 在普通 `function main()` 內 `for await`，Node `SyntaxError: Unexpected reserved word`；新兩個 bound tests 都 FAIL。shell 新函式插進舊 Python heredoc，重用 `PY` 使 Bash:153 報 unexpected token `)`；第二段 preclose 同樣嵌入 Python 文本。**原 raw 未見 Python SyntaxError，第二段屬靜態缺陷。** 另 stage companion 只驗 closed keys，最後 leaf 不重讀／比對同一 checked raw pair；bound reader、owned residue 與真 children context 未接全。README 的正常 writer 敘述不能當 PASS，`normal/pending.json` 與 raw 才反映未執行結果。C raw failure block 可辨8個 Node syntax、75個 Bash syntax、17個其他 assertion，不能把後17個自行歸因。

共同缺口：effects census 仍是 summary／pending，沒有每 actual phase/attempt/resume/catch/target 的真 before/after bytes/SHA/inode、args、typed cause、callback、兩 PID/barrier 與 nextMutation0。normal 目錄只有 missing/pending，沒有完整 cleanup 前原件。source-after／全部 executed own copies 與交付一致，但 source-before 是編輯前 seed baseline，缺最後執行版 pre-run pin；不以作者聲明補造。

剩餘 M/T/R/X 僅依原 continuation owner 表對照 v3 scope／fence groups，**未派送**。以下省略共同 `podcast/tools/`，groups 不是 cases：

| Owner | 原檔案 | 原依賴／最低 groups |
|---|---|---|
| M | `lib/trading-checkpoint.mjs`、`run-cowork-handoff.mjs`、`prepare-cowork-materials.mjs`、`build-cowork-brief.mjs`、`check-cowork-brief.mjs`、`lib/podcast-source-freeze.mjs`、`run-podcast-author-job.mjs`、`promote-audience-brief.mjs`、`promote-friday-events.mjs`、`lib/audience-brief-revision.mjs`、`collect-candidate-financials.mjs` | K；真 S inputs 同版，P1 normal 需 V 同 subject 合法 issuance。F10–19，21 groups |
| T | `record-research-mainline-missed.mjs`、`settle-research-mainline.mjs`、`compute-verdicts.mjs` | K＋V；各用 own immutable B/G、同 canonical settlement namespace。F34–37，4 groups |
| R | `run-podcast-card-job.mjs`、`prepare-friday-release.mjs`、`freeze-published-calls.mjs`、`selection-validation.mjs` | K；normal chain 依 M/S/V，真 model/browser 後逐 write。F20–22、F38–41，14 groups |
| X | `run-podcast-delivery-job.mjs`、`lib/podcast-web-session.mjs` | K；normal chain 依 M/R，原 pinned stdio initiation／save／最後 journal，測試零外送。F23–30，25 groups |

原92、43 rows／90 minimum groups、same-version fullK2、C14、CI、fullS2/native/formal 仍 held。原實作／獨立審／最多一修不重置；本 gate 不授自修、重跑或新票。
