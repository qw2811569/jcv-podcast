# EP56 未發布版修正：Claude 最終覆核

RENDERER_REBASELINE_REVIEW: v1
REVIEWER: Claude
REVIEW_SUBJECT_SHA256: 423bcaf4fec1de68bac4e8a112020374b64becce124836ccf392eec72c33c9c9
DECISION: PASS

寫於 2026-09-19(Sat)，工作根 `docs/self-media/podcast`，`PATH=/opt/homebrew/bin:$PATH`（ffmpeg 8.1.1，與 Codex 同解碼環境）。只判這組四張卡的 renderer/來源 rebaseline，不判全 EP 後製、不宣稱研究策略成功、不宣稱社群已發布。沒跑任何 `--record` 以外的寫檔指令，沒 commit、沒 push、沒委派。

## 本輪實算 subject

`node tools/check-card-source-alignment.mjs ep56` 乾跑輸出：
```
RENDERER_REBASELINE_SUBJECT_SHA256=423bcaf4fec1de68bac4e8a112020374b64becce124836ccf392eec72c33c9c9
```
與 Codex 交付、與本輪 dispatch brief 給的值三者 exact 相等。之前另一位 Claude 在缺 ffmpeg 的 PATH 下算出不同 subject，是環境差異（換成 pixel-decode fallback），不是 Codex 未重算——這點我自己重跑驗過，Concede Codex 的 Refute。

## §3-A（issued_at 假日期）復查

- `published-calls.json` `issued_at`: `"2026-09-19"`（已從 `2026-09-21` 改回真實凍結日）
- HTML `<html>` tag：`data-issued-at="2026-09-19"`（原本缺這個屬性，才退到卡①的 `data-date` 造成假日期）
- `shot.mjs:315`：`data-issued-at="${canonicalFrozen.issued.slice(0, 10)}"`，源頭已接回 `frozen-calls.json` 的 `issued` 欄，不是寫死字串
判定：A 修好，三處一致。

## §3-C（卡④ 揭露句缺）復查

- `card-data.json` `q4_disclosure.historical_record`：`published 18 / opened 18 / tie 1 / hit 11 / miss 6`（11+6+1=18，算術對）
- `card_copy`: `"④ 歷史 18 筆：11 中、1 平手、6 失準。"`
- HTML 卡④區塊：`<div class="q-disclosure">④ 歷史 18 筆：11 中、1 平手、6 失準。</div>`（grep 命中，不是空字串）
- `node tools/check-biaotai-card-disclosure.mjs ep56` → `PASS`（rc=0）
- `node tools/check-forecast-contracts.mjs ep56` → `PASS: EP56 契約覆蓋完整（6 檔 === 計分母體 6 檔）`（rc=0）
判定：C 修好，gate 綠。

## 圖像檢查（04 排行 1080 原圖 + workspace 240 縮圖實看；01/02/03 只實算 hash，與前輪一致）

`ep56/下週族群風向/EP56-下週族群風向-04-排行.png`（1080）與 `.tmp/ep56-card-repair/stock-review/EP56-下週族群風向-04-排行-240.png`（240）都用 Read 工具實看，非只信 hash：兩張畫面一致，埋伏格「0 檔」、②③④ 六檔名稱／代碼／百分比與前審一致，④ 新增揭露句 `④ 歷史 18 筆：11 中、1 平手、6 失準。` 清楚可讀、沒有截字或版位擠壓。無 lazy-load 塌陷或空白區。

01/02/03 sha256 本輪實算：
```
01-封面      0b31b0084c766460b5e41debb65164aa62c23e90601f4ffb531d161b953cd164
02-上週開獎  2e32688ceb322647c6ae77e3cc8fb1751586b874b58ec6a0f444be9a4a6e3910
03-籌碼矩陣  9a149045c2fa05c9016efd5e0f1de90f4ed9e97a7e89c502708b4eca79c241b3
```
與 `release-final-claude.md` §1 前輪記錄值 exact 相等（01/03 render 對 issued_at／disclosure 改動無感，符合預期：這兩項改動只影響卡①的隱藏屬性與卡④區塊）。四張 PNG＋HTML sha 與 `published-calls.json` 的 `card_html_sha256`／`assets[].sha256` 逐項 exact 相等，freeze snapshot 綁定當版。

## Concede / Refute（對 `card-rebaseline-codex-20260919.md`）

**Concede**：
- Q1 空格版式、五檔完整復盤、process terminal 分類（MISSED_ISSUANCE 不等於研究判定 CASH）——同意，`ep56/` 目錄沒有 `research-mainline-shadow-issuance.json`，沒有把「沒研究」寫成「研究完決定空手」。
- 「原 8 檔 scanner Q1 不能因已有 frozen 就沿用」——同意，`correction.previous_sha256` 有留舊檔指紋，沒被覆寫。
- 三支 gate（card-qa／forecast-contracts／research-mainline-strategy）＋selection-validation 本輪重跑同樣 PASS，數字與 Codex 交付一致。

**Refute 我自己查到的**：
- 沒有可反駁項。Codex 交付裡「另一 Claude 缺 ffmpeg 算出不同 subject」那句，我本輪用同樣 `/opt/homebrew/bin` PATH 重算後 subject 完全相等，是獨立驗證出的一致結論，不是照抄。

## 結論

A（issued_at）、C（卡④揭露句）兩項修正在 canonical（`published-calls.json`／`card-data.json`）、renderer 源頭（`shot.mjs`）與當版 HTML／PNG 三層都一致落地；`check-biaotai-card-disclosure`、`check-forecast-contracts` 兩支 gate 本輪重跑皆 PASS；subject sha256 與 Codex、與 dispatch brief 三方 exact 相等。`DECISION: PASS`。

發布仍需使用者當次明示；本簽核只覆蓋這組四張卡的 renderer/來源對齊，不代表全 EP release-preflight 已收乾淨（§4 那 12/28 FAIL 不在本輪範圍）。
