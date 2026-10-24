# C04/C05 event runtime R3 Cloud 修正證據

## 結論與界線

本輪只提交 allowlist 內 source/tests 與本目錄的新證據。R2 的 **54 個不同 logical cases（49 PASS／5 assertion RED）** 在同一 sealed starting point 重播五個 RED；修正後同一 drivers 為 **54 PASS／0 FAIL**。這是 Cloud source 候選，不自稱 root accepted、formal、部署或整體完成；root 仍須以 Node 24.13.1 與同 lock Ajv 8.20.0 回收 focused union，並交原 Pi thread 覆核。

Cloud 僅有 **Node v22.22.2**。未跑 full CI、外網內容、provider／付費 API、VM／GCP／native、Notion、push／merge／deploy，未 install／stub 依賴。

## 五個具名 RED → GREEN

| case | before | after | 修正／proof layer |
|---|---:|---:|---|
| B2-late-valid-documents-checker-and-all-context | RED | PASS | research brief `required_inputs` 成為完整 consumer population authority；首次 research bind 仍納入當時存在的合法 documents，後續 checker／writing rebuild 不收編 late unbound documents。真 materials→research write/check/context→writing write/check/context 的兩 phase、typed context、原 bound receipts 都由 `after-normal.stdout` 驗證。 |
| B3-true-materials-research-writing-invalid-target-price | RED | PASS | effective day 要求真 producer row 具有 finite positive numeric `price.close`；OHLC 全 `--` 解析成 null 後回 `market_as_of:null` 與 gap。四個 offline official market branches 及完整 consumer chain 同 run 驗證。 |
| B3-empty-invalid-price-resolver | RED | PASS | `{}`、`[]`、null／0／負值／字串／NaN 全回 null；NaN 是 JS 實值 assertion，不靠 JSON 顯示。合法 numeric close 保持 target。 |
| B4-two-kind-labels-without-source-identities | RED | PASS | event helper 對齊 Friday validator 的 current evidence 基本身分：kind、title、http(s) URL、不同 URL/domain、as_of；缺 URL/title 的兩 labels 拒絕，合法 resolved/pending/deferred 保留。 |
| B5-data-raw-prefix-with-staged-md-not-governed-raw | RED | PASS | official documents 僅接受 `data/raw/<sha256>.pdf`；RSS 僅接受 content-addressed json/html/txt。strict helper 拒絕 staged Markdown，未冒稱 normal builder 曾被穿透。 |

## 原 49 PASS 與 normal-chain 層

`after-matrix.stdout` 為原 R1/R2 44-case matrix **44 PASS／0 FAIL**；`after-normal.stdout` 為 **7 PASS／0 FAIL**（四 market branches、invalid helper、late documents、B7 真 RSS collector offline fetch→materials→research/writing）；`after-consumers.stdout` 為 **3 PASS／0 FAIL**（B4、B5、C06 five-calls+CASH typed context）。合併為 54 個不同 logical cases，未把 setup failure 或 suite 摘要當 case。

保留的層包括 B1 uppercase/SHA-only MOPS/late-start，B2 target-only rehash/bound drift/legacy null/late review，B3 valid/missing/confirmed dual-market closed and three dates，B4 prior/date/status/source negatives與 resolved/pending，B5 cross-root/ancestor/SHA/bytes/duplicate/dangling/foreign/ambiguous guards，B6 missing/empty named responsibility，B7 quality/manual/document/disclaimer，以及 marker/freeze before-port calls=0、same-byte inode/mtime。

## 執行與 raw

每次 run 均有獨立 `.stdout`、`.stderr`、`.exit` 與 `.invocation.json`；invocation 記錄 actual argv、cwd、Node、env、exit 及兩 stream 的 SHA256/bytes。逐 byte raw 未摘要替代、未覆寫 reference/R1/R2 原件。`evidence-manifest.json` pin 本輪 drivers/raw。

- before normal：exit 1，3 assertion RED；before consumers：exit 1，2 assertion RED。
- after normal：exit 0，7/7；after consumers：exit 0，3/3；after matrix：exit 0，44/44。
- owned 5 files direct tests：256/256；focused 10-file union：442/442。

## Pins、changed paths 與未驗事項

`summary.json` 列出 allowlist 10 paths 的 before/after SHA256/bytes；本輪實際修改 5 paths：`build-cowork-brief.mjs`、`event-runtime-scope.test.mjs`、`lib/event-runtime-scope.mjs`、`prepare-cowork-materials.mjs`、`prepare-cowork-materials.test.mjs`。其餘 allowlist 5 paths unchanged。seed-provenance 的 protected 9 pins 全 exact；reference、seed-provenance、allowlist、work-order、dispatch 未修改。

Spec/quality 本輪五個具名 RED 均已由同版 assertion 關閉；Node 24.13.1 focused、原 Pi thread、formal/staging/full CI/production 均**未驗**，不得由本報告外推。
