# EP62 R068：待 Claude 簽核

狀態：`WAITING_CLAUDE_ACCEPT`，只差 Claude 真實原件；未登記、未升格。Codex 文案與 1080／240 實看 ACCEPT。HEAD `a7471f0775acc0d5bda64bf7e543c339afece032`；共用頁 revision 13 check PASS，native metadata 確認 jcv-code-dev／serious-courage-498515-g0（environment-receipt.json）。

待審 subject：`2292594520fb94eddee06828ea526e8e42a4f2c0c3b08e7c7d4c15044dc18a98`。
候選：`podcast/data/card-jobs/ep62/r068-candidates/2026-10-12T15-00-44-112Z/acceptance.json`。
父 R067 COMPLETED entry：`330cb04a17252abd6a156661ed34ce16b0491ee70accf868df6838edc7218d3d`；原 journal bytes prefix SHA：`913b23a6e3c0b0cf97313cfdf8af03115b2644061e1d590eccf35d6ecb3dbcb4`。
本人 R068 第 66 行（含 LF）SHA：`20b4950e8b47cf8ec1b42e296fa88bd9372084daf84960bd8eeb3a6875d2d163`。

## 每頁前後對照

### 01 封面

| R067 前 | R068 後 |
|---|---|
| 週四兩市僅 40% 上漲之後 | 刪字；保留空 kicker 容器與 CSS |
| 指數四天累計漲，上市三天跌多於漲；下週 5 檔。 | 下週 5 檔 |
| 下週誰先表態？、下週完整日期、期數頁碼、封面免責 | 原文保留；免責全組仍只有一處 |

### 02 上週開獎

| R067 前 | R068 後 |
|---|---|
| 報酬：2026-10-02(Fri) 收盤 → 2026-10-08(Thu) 收盤 | 2026-10-02(Fri) → 2026-10-08(Thu) |
| 還原總報酬 · 加權報酬指數 | 刪字，口徑保留 JSON／收據 |
| 觀察週 2026-10-05(Mon)–2026-10-08(Thu) | 原文保留 |
| 六檔原判斷／實際報酬／超額／判定、0 大中／1 中／4 失準／1 平手 | 原數字、判定、順序保留 |

### 03 籌碼矩陣

| R067 前 | R068 後 |
|---|---|
| 週報酬：2026-10-02(Fri)收盤–2026-10-08(Thu)收盤 | 週報酬：2026-10-02(Fri)–2026-10-08(Thu) |
| 籌碼：2026-10-05(Mon)–2026-10-08(Thu) | 原文保留 |
| 五列產業／上市櫃註記（電子零組件・上市、通信網路・上櫃、半導體・上櫃、化學・上市、電子零組件・上市） | 全刪；未改 JSON 行業／市場欄位 |
| 上市／上櫃普通股 · 單位：張 | 單位：張 |
| ① 未發行 · ② 1 · ③ 2 · ④ 2 | 刪字，與頁首 5 檔及逐列位置重複；真實 issuance 狀態與 counts 留 JSON |
| 五檔股名／代號、外資／投信張數、週報酬、位置 | 原數字、判定、順序保留 |

### 04 四象限

| R067 前 | R068 後 |
|---|---|
| ④ 歷史 24 筆：14 中、3 平手、7 失準。 | 整句刪除；historical_record 不改，仍在 card-data 與 acceptance.metadata |
| 觀察週 2026-10-12(Mon)–2026-10-16(Fri)，共 5 個交易日 | 觀察週 2026-10-12(Mon)–2026-10-16(Fri) |
| 本週研究結論：不選股 | 不選股 |
| 必要格標題、已發動／追高別上、雙賣／流出要避、看戲別當佈局、新訊號、五檔股名／代號／報酬 | 原判定、資料、順序與象限保留 |

刪去的唯一可見 numeric tokens 集合差是 `14 / 24 / 40% / 7`，均來自已明定移出的歷史／kicker 說明；原 bytes、歷史欄位、copy_bindings 與 before/after token 收據仍完整留存。其餘資料列、完整日期、順序與象限獨立比對；禁止用這個說明豁免改股票數字。card-data 整檔 bytes 不改，calls／issued／published 事實、契約、計分母體、觀察窗與基準不改。published-calls 只更新 HTML／四張 PNG 的指紋及 PNG bytes 欄位來綁候選；候選還未成為活檔。

## Gate、模板與鏈路

- 沿用 R067 `verifyCopyDataTokens`，新增明確 `ruling: R068` 的 closed 文字投影。CSS／attrs／roles／順序／象限不動；股票資料列獨立比對，只扣掉明定產業註記與時計說明。任意新增文字、代號／張數／報酬／判定／日期／CSS 改動 BLOCK。
- `ep62-copy-cleanup.mjs` 改為連續 PREPARED／COMPLETED 修訂鏈。首筆仍是 R067；下一筆 R068 綁父 COMPLETED、R068 LF line SHA、前版 journal prefix、acceptance／兩份 reviews／QA／before／after／seals。逐筆重驗既有封存；journal 每一列也必須符合原 canonical bytes，不能靠重新解析 JSON 洗過空白改動。pending 一律 BLOCK，僅同 subject 可續寫；刪 journal／截短鏈／改 seal／第三種活檔 bytes 均 BLOCK。
- `prepare-ep62-copy-cleanup.mjs --r068` 只產新 candidate 與完整 before bytes；共用 writer lock 沿用 `.r067-copy-writer` 以互斥不同修訂。`apply --check` 唯讀，review 缺 Claude 仍不得 append 或換活檔。模型名字、四行格式、subject、SHA、1080／240 全部驗證。
- `readCleanupState` 回傳最新層；R064 → R066 → 最新 copy overlay → append-only publication 的既有 resolver、promotion live fingerprint 驗證、`fridayArtifactFile`、直接 HTML／PNG／published-calls 讀者全部沿同一路徑認新版。process／visual receipt note 改為使用當筆 `ruling`，R068 不再誤標 R067。
- 歷史 consumer gate：EP62 起 `check-biaotai-card-disclosure` 仍 exact 驗 authoritative historical_record、來源 fingerprint 與唯一 JSON carrier，但不再要求 HTML 歷史成績句。舊集依原 sealed 卡面契約驗。底層 gate 的 JSON disclosure 缺失仍紅，其他真實來源／計數漂移仍紅。
- `check-card-qa`：EP62 起允許移出的 kicker、重複象限數字帶、行業／市場註記與時計文字；如果仍印出舊數字帶／kicker／行業註記，仍核對原值。股票資料與 roster/count bindings、return_basis 白名單、日期窗口不放寬，資料仍驗 JSON。
- 未來共用模板通過 R068 投影，欄標只留「本週實際報酬」，頁名刪「這週對答案」，休市只留完整日期與「休市」判定，節日名稱留官方 JSON；不再產盤勢說明、歷史句、市場母體／產業註記、重複檔數、交易日數、收盤／開盤口徑、原卡判定／除權息說明或更正小作文。clock／更正事實仍在輸入 JSON／原件。`card-format-system.md §4.1` 同步 R068，舊 kicker 公式與 Q4 歷史結果保留句同步改；不改其他卡組規範。

## 驗證與實看

- `npm run -s test:podcast-runtime`：**1584／1584 PASS，fail 0、cancelled 0、skipped 0，exit 0**（`runtime-all-green.log`／`.exit`）。原 1568 加 16 個 R068 用例。
- `cd podcast && python3 -m unittest discover -s tests`：**214／214 PASS，exit 0**（`python-verified.log`／`.exit`）。
- 文字／模板／真 Chromium renderer 合併回歸：**74／74 PASS**（`copy-template-render-final.log`）；R068 六項鏈路測試獨立 **6／6 PASS**（`chain-final.log`）；三個 whole-suite 失敗用例修正後 **3／3 PASS**（`full-regression-fixes.log`）。
- `lib/biaotai-disclosure.test.mjs` 的 R068 fixture **1／1 PASS**（`disclosure-green.log`）。

- red：`tdd-red.log`（新 projector／第二筆原先不存在）；`template-gate-red.log`（模板仍有說明）；`clock-red.log`（時計／更正說明仍上卡）；`template-final-words-red.log`（其他模板說明殘字）。部分初次 red 也曝露舊 R066 fixture 依 wall time 越過登記窗；現改 test-only 固定授權時間，正式截止不變。`runtime-final.log`／`runtime-verified.log` 曾 1581 PASS、3 FAIL（候選固定時間撞路徑與模板期望／負例未更新），已逐一留 focused green；prototype／attempt logs 只供診斷，不能當 PASS。
- fixture 來自 R066 sealed originals／testlib/r067-copy 與合成資料；新 R068 自重建 R067 fixture 接續，沒有取 EP62 活檔某一時點來作測試期望。另驗第三筆可續接、父 prefix／authority／metadata 重新雜湊仍不能繞過。
- `candidate-generic-qa-final.json`：四頁 1080×1080、weekday／safe area／clipping／color rhythm PASS。四張原圖與四張 240 縮圖已逐張實看（Codex 原件逐頁記錄），最終候選 output bytes 與實看圖全同，四張 240 縮圖另有 `visual-readback.json` 逐 byte SHA 證明。240 的細數字較小，完整閱讀看 1080；未改 CSS／字級，也未宣稱縮圖小字全清楚。
- `check-final.json`：資料、授權、archives、render、父版、live PASS；唯一未滿足項為 `Claude ACCEPT missing`，因此 CLI exit 1 是預定待審結果。
- `invariants-readback.json`：163 個捕獲的 live／R066／R067／裁示檔案逐 byte SHA unchanged。新 R068 未出現在 `friday-copy-cleanups.jsonl` 或 `copy-cleanup-versions`。
- 額外 `run-negative-fixtures.mjs` 已執行，但現行共用 CLI 拒絕舊 `.tmp-fixtures/alignment-source-drift` 路徑（要求 canonical lowercase episode basename），工具在 setup 中止；#25 EP40 restore 亦未回綠。`negative-final.log` 是失敗診斷，不宣稱整套負例 PASS。本次 R068 有明確的資料／CSS／判定／來源／父鏈／封存／review 負例測試，結果列於上方。獨立 `lib/biaotai-disclosure.test.mjs` 的舊 whole-root 用例亦會碰到 EP60 issued_at 空值，未改其他集來洗綠；本次 R068 用固定 fixture。

## Runtime pin 清單

以下十個 runtime 的實際 SHA（機器可讀 `runtime-files-for-pin.json`）；沒有更新部署 manifest，也沒有部署。

| 檔案 | SHA256 |
|---|---|
| `podcast/tools/prepare-ep62-copy-cleanup.mjs` | `ede06c89ee0063d4b7fc597fb009af0aaf0e1260436043e5306308a5f7d21d17` |
| `podcast/tools/apply-ep62-copy-cleanup.mjs` | `3d8386728415ed97a0ba9cace662f9667361d69f67d65116a54fc3de3240b1ba` |
| `podcast/tools/lib/ep62-copy-cleanup.mjs` | `5a0bb90cf9b670bca1b8b75693b29eec457e36e22319474e8efcb9b6ef74be7b` |
| `podcast/tools/lib/friday-copy-cleanup-text.mjs` | `06441e9bb3937131da4b44ab70e008acd47eea0b18bfe22ae5fb696ebfef468c` |
| `podcast/tools/lib/friday-copy-amendment.mjs` | `8254a793e6894a64a9436c087226c7abe40e627e945e80424727cd2d307b5ad2` |
| `podcast/tools/lib/friday-carousel-presentation.mjs` | `0927d4ef8e64eb9ed1d55e934662b559222c4794d51b8a6dbf54f321b650e8d2` |
| `podcast/tools/lib/hybrid-quadrant-selection.mjs` | `c8b006fd80d4894522faa76550f33594de6c33f4d6efe2236ca1e80613f78eef` |
| `podcast/tools/lib/biaotai-disclosure.mjs` | `2e15d5d2afca18991fcd162d48b7f79831ec96d6d56b9070365e1d1f37b033bf` |
| `podcast/tools/check-biaotai-card-disclosure.mjs` | `c51eb2df47b724f030eeb0733e8641fe8eff1389389721aef938abb1d5d2c92a` |
| `podcast/tools/check-card-qa.mjs` | `125e500db21b641587386aa13fc102594b7f2d9a4dd5905d905774694a28faac` |

Test-only：`ep62-copy-cleanup.test.mjs`、`ep62-reselection.test.mjs`、`lib/friday-carousel-presentation.test.mjs`、`lib/biaotai-disclosure.test.mjs`、`render-friday-carousel-draft.test.mjs`。沒有加套件、沒有碰 P1／P2。規範只改 `card-format-system.md` 對應系列。

## Claude 簽核與後續執行指令

Claude 由既有 launcher 使用本目錄 `claude-review-brief.md`；本輪不啟動、不代簽。先讀本交付與 candidate acceptance，獨立實看同 subject 的八張圖，核對 token proof、runtime pins 與鏈路，再互讀 Codex 原件；真正 ACCEPT 原件放 `podcast/data/card-jobs/ep62/r068-candidates/2026-10-12T15-00-44-112Z/Claude.md`，前四行：

```text
REVIEWER: Claude
CARD_REVIEW_VERDICT: ACCEPT
CARD_SUBJECT_SHA256: 2292594520fb94eddee06828ea526e8e42a4f2c0c3b08e7c7d4c15044dc18a98
COPY_VISUAL_1080_240: PASS
```

只有原件實際 ACCEPT 才加引用（在 repo root 執行；若 REJECT 不執行）：

```bash
node --input-type=module - <<'JS_SIGN'
import fs from 'node:fs'
import {cleanupSubject,digest,json} from './podcast/tools/lib/ep62-copy-cleanup.mjs'
const root=process.cwd()+'/podcast',rel='data/card-jobs/ep62/r068-candidates/2026-10-12T15-00-44-112Z/acceptance.json',file=root+'/'+rel
const a=JSON.parse(fs.readFileSync(file)),r=a.directory+'/Claude.md',text=fs.readFileSync(root+'/'+r,'utf8')
if(a.subject!=='2292594520fb94eddee06828ea526e8e42a4f2c0c3b08e7c7d4c15044dc18a98' || cleanupSubject(a)!==a.subject || a.reviews.some(x=>x.reviewer==='Claude'))throw Error('wrong subject or Claude already referenced')
const expected=['REVIEWER: Claude','CARD_REVIEW_VERDICT: ACCEPT','CARD_SUBJECT_SHA256: '+a.subject,'COPY_VISUAL_1080_240: PASS']
if(text.split('\n').slice(0,4).join('\n')!==expected.join('\n'))throw Error('Claude signature mismatch')
a.reviews.push({reviewer:'Claude',path:r,sha256:digest(text)})
fs.writeFileSync(file,json(a))
JS_SIGN
node podcast/tools/apply-ep62-copy-cleanup.mjs --accepted 'data/card-jobs/ep62/r068-candidates/2026-10-12T15-00-44-112Z/acceptance.json' --check
```

雙簽後 `--check` 必須 PASS。登記與升格仍留給下一輪明示執行，本輪禁止；真正執行用同一候選：

```bash
node podcast/tools/apply-ep62-copy-cleanup.mjs --accepted 'data/card-jobs/ep62/r068-candidates/2026-10-12T15-00-44-112Z/acceptance.json'
node --input-type=module - <<'JS_READBACK'
import {readCleanupState} from './podcast/tools/lib/ep62-copy-cleanup.mjs'
import {resolveFridayCopy} from './podcast/tools/lib/friday-copy-amendment.mjs'
const root=process.cwd()+'/podcast',s=readCleanupState(root),v=resolveFridayCopy({podcastDir:root,episodeArg:'ep62'})
if(!s.completed || s.entry.ruling!=='R068' || s.entry.subject!=='2292594520fb94eddee06828ea526e8e42a4f2c0c3b08e7c7d4c15044dc18a98' || v.copy_cleanup.subject!==s.entry.subject)throw Error('R068 readback failed')
console.log(JSON.stringify({stage:s.entry.stage,subject:s.entry.subject,parent:s.entries.at(-2).parent_sha256,codes:v.snapshot.calls.map(c=>c.code),outputs:s.acceptance.outputs},null,2))
JS_READBACK
```

後續 readback 必須 COMPLETED、六個 live SHA 全匹配，calls 仍 6672／4979／6488／4763／4915，R066／R067 prefix、seals 與留存 bytes 不變。若中斷，只可同 subject 重跑；不刪鎖、不改第三種 bytes。沒有消除其他整集 release blockers，也沒有宣稱已發布。
