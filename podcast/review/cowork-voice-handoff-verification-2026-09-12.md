# Cowork 口吻校準接線驗收｜2026-09-12(Sat)

> **版本註記：下文 B+C 的 SHA／bytes 是開工時證據。** Cowork 後續加入 G 區的交接版本已實驗為 10886 bytes／`91445a2470f555602845dc530b2f1c00fde79e35ce7c4a8fb7cdcac3d0b5f021`，不是下表 6287 bytes 的版本。Code 本輪另核對原始裁示並修正摘要擴大授權；現行版本、重建與 EP54 音檔驗證另見 [本輪報告](ep54-transcript-lexicon-g-2026-09-12.md)。歷史 receipt 保留原值，不假裝當時已驗新版。

> **後續本人裁示：E 已結案。** 本人已明確要求口播不放免責聲明，免責已放於 Podcast 敘述。已同步現行 workflow、製作規範、詞庫、brief 讀序與 EP55+ 檢查；下文「待裁示」是本次回覆之前的歷史驗收狀態，不再是現行指令。原機器證據保留當時 SHA，不追改歷史收據或 EP54。

E 補驗（2026-09-12）：

```text
node --test tools/cowork-style.test.mjs tools/lint-deliverable.test.mjs tools/check-cowork-staged.test.mjs tools/build-cowork-brief.test.mjs
tests 228 / pass 228 / fail 0 / skipped 0 / exit 0

node --test --test-name-pattern='EP55 免責只留描述' tools/check-ep-deliverables.test.mjs
tests 1 / pass 1 / fail 0 / skipped 0 / exit 0

保護檔 checked=131 / changed=[]
```

新增正反例驗證：EP55／EP56 口播無免責通過；口播加免責則擋；描述仍可留免責且交付 checker 仍拒絕描述缺免責。Cowork 獨立 CLI 與 writing consumer 使用相同載體規則，EP54 不追套。詞庫 C1 的歷史統計保留，待裁示文字改為本人已裁示；新 brief 取新 SHA，旧 brief 不重綁。

此補驗沒有宣稱所有 release 規則全綠：另跑整套 `check-ep-deliverables.test.mjs` 時遇到歷史 fixture 的 `segment_contract 與 canonical episode type 漂移` 失敗；本次不改市場／圖卡／歷史契約。新增免責 consumer 案例只驗文案責任，沒有冒充完整 EP55 可發布。

結論：B1、B2、C1、C2、C3、D1、D2 已在本機既有入口實作並驗證，適用 EP55 起。相關八套測試 **317 pass / 0 fail / 0 skipped，exit 0**。E 收尾免責仍待本人裁示，規則與合規句均未自行增刪。

本報告回應工單 `review/cowork-voice-handoff-workorder-2026-09-12.md`；開工 SHA-256 已核對為 `03bcd0a3aaa8f1870f9c628b089bf80c9e5b1238d536564360085cfec1b46fe0`。完整原始 stdout、exit、brief receipt、來源檔案清單與 131 檔保護基線保存在 [機器證據](cowork-voice-handoff-evidence-2026-09-12.json)。

**驗證界線：** 本機程式／consumer 已驗；沒有改排程，也沒有宣稱 2026-09-16(Wed) 16:33 那輪自然 Scheduled 已發生。沒有生成 EP55 虛構行情、追綁 EP54 brief，或把測試資料當成正式研究交付。

## 開工先驗，不採信轉述

在修改前執行四入口 grep，結果確實是：

```text
cowork-workflow.md:0
editorial-method.md:0
voice-profile-奎叔.md:0
audience-and-tone.md:0
```

當時 builder 的 literal review/ 綁定只見 error-ledger。判定原回饋成立：口吻资产不可從指定入口可靠找到，單有 replay 歷史檔不算交付。

## B1｜兩份規範真的綁進 required_inputs

修改 `tools/build-cowork-brief.mjs`、其測試、`tools/check-cowork-brief.mjs`。EP55+ 的 research/writing、wed/fri 都加入兩份角色與 path/SHA/bytes；缺檔或建 brief 後來源改一個 byte 都報錯。共用研究角色白名單同步修正，避免新增 voice 角色反而被既有研究規則擋住。原七份規範與新兩份採分組清單、相同 receipt 機制。

**原件未改：**

| path | bytes | SHA-256 |
|---|---:|---|
| voice-lexicon-奎叔.md | 6287 | `7151ccd7d79cbc1ab95440b71d7b9a0b1271a8b4362cc6e1166f1d9183cb05f6` |
| pre-write-transcript-review.md | 5068 | `8e0832b142553c649e79b26223574fa0a4c9772450a9510e25f42d73c9d47f53` |

真實重建命令：

```bash
BINDING_RECEIPT_OUT=/Users/chenkuichen/app/test/.tmp/cowork-voice-handoff-20260912/binding-rebuild-receipt.json node --test --test-name-pattern='EP55 口吻校準任一份|隔離 rebuild' tools/build-cowork-brief.test.mjs
```

測試從本機根目錄讀這兩份原件，byte-copy 到隔離 fixture；執行真 `buildCoworkBrief → writeCoworkBrief → 讀回 → checkCoworkBrief`。行情與 registry 是測試 fixture，**不是正式 EP55 行情**。四組 fixture 都用 ep55 作 EP55+ 分支驗證，不能解讀成真週五集號。臨時 fixture 已由測試清除，receipt 留存。

```text
BINDING_REBUILD_PASS wed/research ep55 required_inputs=46 voice_inputs=2 checker_ok=true
BINDING_REBUILD_PASS wed/writing ep55 required_inputs=47 voice_inputs=2 checker_ok=true
BINDING_REBUILD_PASS fri/research ep55 required_inputs=39 voice_inputs=2 checker_ok=true
BINDING_REBUILD_PASS fri/writing ep55 required_inputs=42 voice_inputs=2 checker_ok=true
✔ EP55 口吻校準任一份改一個 byte，checker 就報該 role 的 SHA 漂移 (248.985ms)
✔ 隔離 rebuild：兩份真 root 原件 byte-copy 進 fixture，真 builder 的 required_inputs 逐份對得上 (133.355292ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 428.33275
exit=0
```

以下為同一輪已寫入／讀回 brief 的 receipt：

| slot / phase | required_inputs 總數 | 新口吻文件數 | brief bytes | brief SHA-256 | checker_ok |
|---|---:|---:|---:|---|---|
| wed / research | 46 | 2 | 35613 | `4b7a36d31465a598dcfd3b768fb058c53c400bd6f6b14c610b790021968ce12e` | true |
| wed / writing | 47 | 2 | 28009 | `dcd0bcfd0c084aad3f203f1bef88e447de082307e911c0531ae1cfc9b7383463` | true |
| fri / research | 39 | 2 | 25691 | `322fee65f15f837e2e50d71f94df3ae281543b149aa60ff3c3e11e1c7c9044f1` | true |
| fri / writing | 42 | 2 | 24947 | `14c878d6848aac645487ee772f9fc3d171df2277f740cafe758d43611f066c36` | true |

四組 receipt 各自包含上表兩份原件完整 path／bytes／SHA，不是只有政策文字引用。EP54 無新增綁定另有測試。

## B2｜新 session 的實際入口與讀序

修改 `cowork-workflow.md`、`editorial-method.md`、`voice-profile-奎叔.md`、`audience-and-tone.md`。

- 現行分工直接指根目錄詞庫與回看文件；明寫「新 session 沒有先前對話，一律以這些檔為準，不得宣稱依原對話口吻」。
- research 與 writing 都列文件讀序；31 項裁決指到 replay review §13.13、§13.18；同目錄同名歷史副本不當 current。
- 本人裁示優先於詞頻歸屬。舊回看文件的「更新詞庫／D 區」不照做：v2 E 區才是候選，D 區為歸屬備查；新詞先記本集 review，不能中途改已綁 SHA。
- 免責／標語列為待裁示，不能把 C 區整段變成禁用清單。回看規範的開場秒數不升格為第一段硬上限。

修改後實跑：

```bash
grep -c -E 'voice-lexicon|pre-write-transcript|script-vs-delivery|voice-edit-verify' cowork-workflow.md editorial-method.md voice-profile-奎叔.md audience-and-tone.md
```
```text
cowork-workflow.md:4
editorial-method.md:1
voice-profile-奎叔.md:1
audience-and-tone.md:1
exit=0
```

grep 只證明可找到，B1 的 consumer 重建才證明交接內容可驗。

## C1｜寫稿前回看最近已有逐字稿的一集

修改 workflow 步驟 5a、`run-cowork-handoff.mjs` 及其測試、`script-vs-delivery.py`。

真正 writing prepare 在研究檢查後、綁 writing brief 前跑唯讀 Python，週三／週五均適用。成功印 READY；缺件、timeout 或壞檔印 GAP 及實際 exit，繼續後段，不新增錄音 blocker。

Cowork 必須把實際比對 EP、兩來源路徑、四項結果濃縮三到五行放本集 review，再依開場結果讀實錄確認並決定寫法。程式不代編生活故事、本人反應或自審摘要。

```bash
python3 tools/script-vs-delivery.py --latest-before ep55
```
實際 stdout 節錄（完整在機器證據）：

```text
=== EP53 稿 vs 實錄 ===
比對集號 EP53（--latest-before 55）  稿源 ep53/cowork/staged/broadcast-script.md  實錄 ep53/ep53-逐字稿.md
  ↑ 跳過 ep54：缺 逐字稿（ep54/ep54-逐字稿.md）
稿 3,357 字 / 實錄 4,858 字 → 實錄是稿的 145%

--- 1) 開場（前 400 字）---
  盤面詞 7 / 生活詞 3 → 直接進盤
  大家好歡迎收聽韭菜之聲主持人奎叔這週的盤面其實是非常有趣的群創跟華旁店為什麼特別講群創跟華旁店華旁店昨天在買超冠軍有個萬多張今天他剛好是賣超冠軍多張群創他從賣超萬多張到今天是買超萬多張然後金融股啊其實…

--- 2) 稿上有、實錄比對不到（他跳過的候選，非拒唸判定）：43 段 ---
--- 3) 實錄有、稿上沒有（他自己加的候選 — 最該學的）：98 段 ---
--- 4) 稿內數字 23 個，實錄對不上 14 個（候選，非唸錯判定）---
exit=0
```

正確跳過缺逐字稿的 EP54，選 EP53。這是回看實跑，不是替尚未開始的 EP55 假造本集 review。

**工具界線：** 數字中文／阿拉伯寫法、ASR 錯字、稿件內部備查都可能造成候選差異。候選數不是拒唸／唸錯率；Cowork 必須看原文才下結論。無法判定開場就人工讀，不硬猜。

## C2｜口吻修訂在真正交付檢查重新跑四項比較

修改 workflow、`check-cowork-staged.mjs`、`voice-revision-gate.test.mjs`、Python 工具。

任何宣稱只改口吻的版本，必須保留同集 cowork 內原稿，並在現有唯一 self-review 附 `voice_revision: {baseline_path, baseline_sha256}`。現行 writing check 重跑 Python，任一硬比較不符／來源變動／工具失敗均擋。沒有另建作者鎖或額外審核表。

原稿 SHA 對原始 bytes 計算、UTF-8 嚴格解碼；路徑越界、symlink、父目錄別名、自比 hardlink、驗證期間檔案改動有負例測試。

```bash
python3 tools/voice-edit-verify.py ep54/draft.pre-voice-edit.bak.md ep54/draft.md
```
```text
=== 事實不變檢查（只看這四項）===
  PASS  阿拉伯數字集合
  PASS  中文數字集合
  PASS  標題結構
  PASS  event-review marker

=== 口吻指標變化（參考值，不影響 PASS／FAIL）===
                  原稿        修訂
破折號                0         0
粗體                65         0
否定式                2         0
口吻層                4        30
口吻/萬             6.8      50.0   （他逐字稿 107–140）
中文字數           5,884     5,997

總結：PASS — 四項硬比較都相同。**不代表公司名／語意／事實沒被動到**，那四項以外要人眼複核。
exit=0
```

這次只讀 EP54 既有兩版，沒有修稿。四項通過不能代表公司名稱、數字指涉、正負方向或整體事實完全相同，仍需通讀。第一版沒有 voice_revision 時不觸發此比較；程式無法偵測未申報的口吻修訂，不能冒稱所有改稿自動已驗。

## C3｜Code 接管三支 Python 的維護與測試

三支均標準函式庫，無新套件、無 OCR／音訊拷貝。新增 `tools/voice-tools.test.mjs`，用 Node test runner 呼叫真 Python；相關 consumer 也同步測試。

主要修復：

- 集號／路徑解析不依賴啟動 cwd；latest-before 尋找有稿與實錄的最近前集。
- 開場取最早招呼語位置，避免把前段盤勢截掉；無足夠訊號不強行判定。
- 中文數字、重複數字、完整標題與 HTML marker 比較；缺件／非法 UTF-8 有明確 exit。
- `--metrics-json` 僅 stdout，禁止把原稿當輸出檔蓋掉；三支工具沒有寫檔分支。
- 歸屬統計保留實際 EP 清單；「老實說」有自發也有未唸案例，不能標成一律拒唸。

## D1｜誤判修正與 15 組成對驗證

移出「老實說／坦白講」hard error，保留三個本人裁定禁詞，新增「各位好／我手上」。同步語氣文件與最終 `lint-deliverable.mjs` 的 EP55+ 分支，避免 Cowork checker 放行後又被最終 linter 擋下；歷史 EP54 評估不追改。

實跑 attribution 的 build_corpus/tally（命令與 JSON 原文完整在機器證據 `commands.d1`），exit=0、paired=15：

| 詞 | 稿錄都有的 EP | 自發 EP | 稿有實錄無 EP | 處理 |
|---|---|---|---|---|
| 先講清楚 | 35 | — | 36、39 | 依本人裁示 error |
| 醜話講在前面 | — | — | 36、39 | error |
| 一句話版本 | — | — | 39 | error |
| 老實說 | — | 31、42 | 39 | 移出 error，自然使用 |
| 坦白講 | — | 36 | — | 移出 error，自然使用 |
| 各位好 | — | — | 13 集 | error |
| 我手上 | — | — | 7 集 | error |

「稿有實錄無」是比對結果，不單靠缺字推論本人心理；本次禁用有本人明確裁示。

## D2｜本人指定負例、正例實際退出碼

```bash
node tools/check-cowork-style.mjs ep54/draft.pre-voice-edit.bak.md
```
stdout JSON 原始欄位節錄：

```json
{
  "ok": false,
  "metrics": {
    "bold_spans": 65,
    "voice_occurrences": 4,
    "voice_per_10000_han_chars": 6.8,
    "voice_density_severity": "review"
  }
}
```
**實際 exit=1**。完整 JSON 包含逐條 error、行號，見證據檔 `commands.d2_negative.output`。

```bash
node tools/check-cowork-style.mjs ep54/draft.md
```
stdout JSON 原始欄位節錄：

```json
{
  "ok": true,
  "metrics": {
    "bold_spans": 0,
    "voice_occurrences": 30,
    "voice_per_10000_han_chars": 50,
    "voice_density_severity": "review"
  },
  "findings": []
}
```
**實際 exit=0**。無修改任一稿件。

公開口播稿的 Markdown 粗體（含跨行、巢狀）與 HTML strong/b 都是 error；標題／敘述 metadata 的粗體仍列 review，不能因檔名不同就混用 profile。口吻密度與原 Python 算法交叉對帳，只印數值供 review，不以達到某個密度冒充像本人。

## 測試指令與原始結尾

環境 Node v24.13.1、Python 3.9.6。於 podcast 根目錄：

```bash
node --test tools/build-cowork-brief.test.mjs tools/check-cowork-brief.test.mjs tools/check-cowork-staged.test.mjs tools/run-cowork-handoff.test.mjs tools/voice-tools.test.mjs tools/voice-revision-gate.test.mjs tools/cowork-style.test.mjs tools/lint-deliverable.test.mjs
```
```text
ℹ tests 317
ℹ suites 0
ℹ pass 317
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 13081.798958
exit=0
```

缺檔、兩份各一 byte 漂移的四種 brief 組合、EP54 不追套、真 Python 四項反例、C1 缺件／timeout 不擋、錯誤UTF-8、唯讀、別名自比、bold 繞法、最終 linter 可用詞均有測試。

**另行檢查並非全綠：** `node --test tools/gate-inventory.test.mjs` 是 8 pass／2 fail，exit 1；指出 `tools/check-industry-map-curriculum.mjs`、`tools/lib/weekly-scorecard-dividend.mjs` 存在但未進版控。本任務未修改它們，也未擅自 commit。Claude 先前廣度掃描 2416 支有 95 紅，沒有修改前 A/B 基線，不能說 95 個全是舊問題。這份驗收只對上述 317 個相干測試負責，不宣称全 repo 全綠。

## Claude／Codex 實際互審與取捨

沿專案 Podcast 與 dispatch-agents 流程，實際由 Claude Code Opus 處理 B1 和 Python、Codex 接入 consumer／workflow／D1D2，另有唯讀獨立 agent 反例審查。不是把 Codex sub-agent 稱作 Claude。

- Codex 反駁「C 區一律禁用」會誤刪未裁定免責、统计可蓋過本人裁定、D/E 候選區錯置；Claude 接受並修正與補測。
- Claude 曾把 untracked 當作新 session 一定讀不到；核對本機資料夾掛載與 tracked 中文檔案後撤回。沒有擅自 git add／clean／stash。
- 原生獨立審查找到父目錄 symlink 自比與巢狀粗體；Codex 已修。
- Codex 找到 JSON 輸出可覆寫原稿、ignore UTF-8 造成錯誤 PASS、開場找詞順序錯誤；Claude 修好並提供反例。
- Claude R3 找到原稿 SHA 對解碼文字而非 bytes、HTML 粗體漏查；Codex 接受並補測。R3 簽核屬修前 bytes／建議，最後修正後 317 測試由 Codex 重驗，沒有冒稱 Claude 已替最新 SHA 再簽一次。

詳細互審留於 workspace `.tmp/cowork-voice-handoff-20260912/` 的 `codex-cross-review.md`、`claude-final-review.md.result.md`、`root-r3-disposition.md`。主要結論及所有驗收輸出已落本報告／證據 JSON，不依賴暫存目錄作未來入口。

## E｜收尾免責待本人裁示

工單提供 15 組成對資料，其中 11 集可確認完整收尾：祝福句多有實錄，固定免責／標語未被唸出。這反映現行「文件留一次」與實際口播有落差，不能由 Code 或 Cowork 偷改規範處理。

請本人選擇：

1. **保留一次口播，另擬自然的一句給本人確認。**
2. 保留现行免責原句。
3. 希望改由節目描述／平台欄位承載，再確認所需揭露與實作。

本人尚未裁示，現行 DISCLAIMER-ONCE 與文案均保持原狀；以上選項不代表已判定各種方式具有相同合規效果。

## 修改檔案 bytes／SHA-256

下列 20 檔是本輪修改清單；兩份原始規範保持原 SHA，另列 B1。SHA 取最後測試後版本（workflow 最後僅修「來源」繁體字）。

| path（相對 podcast） | bytes | SHA-256 |
|---|---:|---|
| `cowork-workflow.md` | 43121 | `300640539ce28236e3b1c951c7fd278dd68931d0ebd8ca229848189de47d375d` |
| `editorial-method.md` | 20204 | `fab346bf2eb8e8de023fd429f548ac92be33ddf0649d098ef5acbabdd0456850` |
| `voice-profile-奎叔.md` | 29730 | `d715e7bb70350baa043545eea53c3b6f772a488bdf6295ed08faf7ead12744d3` |
| `audience-and-tone.md` | 33758 | `6d6a1ae672238c758ff476b3d89cbe9f1eda90e83869027fe78b7f0209067ecd` |
| `tools/build-cowork-brief.mjs` | 104936 | `3c18063b3f23af053a2b1cbb6794831aac6640b338f6c8848feb53de81f7b530` |
| `tools/build-cowork-brief.test.mjs` | 180222 | `97d4ebcbbf914111adfa56d3b96743f3b33e865e9aefc9d540b566fb37bccd01` |
| `tools/check-cowork-brief.mjs` | 11696 | `70475b4bade05512250ed08f146287ed36d5760bb9d196b82c312d82836f9218` |
| `tools/script-vs-delivery.py` | 12049 | `08d2036318fdfc96606abd6c1cff331316267614a179fe86b8200661ea690e04` |
| `tools/voice-edit-verify.py` | 7748 | `c64ad0ccacfd303e496a90d57fbbe2ba6cb4b27d37a52a65be9b9b81cc3aff5c` |
| `tools/voice-lexicon-attribution.py` | 9135 | `f836f0300a59178f66e0dbcd34dc046532a29ba921f8cc79effb116d92faa005` |
| `tools/voice-tools.test.mjs` | 22304 | `847c100ac667c6e598903528511a349426694b650f2878de57d5ca23e91bd1a1` |
| `tools/lib/cowork-style.mjs` | 5993 | `3d9621db9959225e87ff4b6781f8e09b239cad7064a10aef09f85a5d5d9d458a` |
| `tools/check-cowork-style.mjs` | 1182 | `3008bf0577bbea6aedb2a5fb9e9ce44cc76a34597ac2c6ce07c8f37c0e052e67` |
| `tools/cowork-style.test.mjs` | 8347 | `27d7ad741135fd798723fa97d0ffa4e27966b95337d69eb52127de120695bebd` |
| `tools/check-cowork-staged.mjs` | 15745 | `2524ec793db9356886353c13b048be3da7205a50160e48d075bd0e4cca84a83b` |
| `tools/voice-revision-gate.test.mjs` | 5925 | `2d56458682ad1b668635381a41e6f1d84366f98fe6dccf44cab9ae7756d90a72` |
| `tools/run-cowork-handoff.mjs` | 18338 | `a6905dcd80762827d5ef18f1c541c6e964b7f1834cdc527477c087d98585452b` |
| `tools/run-cowork-handoff.test.mjs` | 30105 | `530c8bfcc72307bef1d8395c239d60207f7f95115bd3e5b01eddacdbbdbb5c12` |
| `tools/lint-deliverable.mjs` | 27190 | `2f15b582e93a80584cfd8232a0123803d958efcc77b224b7b9e619b91d1fc4b4` |
| `tools/lint-deliverable.test.mjs` | 13200 | `0ba4d677220588f5ce2ecff1893f905bdfbc6a4b95e87eb596cf7b5e8fabd06e` |

另新增本驗收報告與同名 evidence JSON；報告不自列雜湊造成循環。

## 保護範圍與容量

開始記錄後再讀回驗證：**131 files checked，changed=[]**，含 EP54、registry、現有 post-close witness／handoff 收據與 plist、工單。未操作 Notion、修改排程、重抓 raw、改持倉／calls／成績或覆寫歷史 replay；新根規範原件不改。沒有 commit、push、git clean／stash。

最後磁碟讀數尚餘約 **22 GiB**；本輪只加程式、測試與小型文字證據，沒有拷貝音檔／PDF／行情大檔。

下次實際排程的驗證必須看當輪 required_inputs、READY/GAP、review 的實際 EP 與三到五行摘要、writing 檢查結果。入口改好與當日無人介入交付是兩件事，本報告不把前者冒充後者。
