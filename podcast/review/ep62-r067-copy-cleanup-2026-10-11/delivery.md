# EP62 R067 文案修訂交付（2026-10-11(Sun)）

**待 Claude 簽核。** 最終候選 subject `cc9068ce61a10ac79236990c10e5a74dbe39047915fd248e825df3f60e8b191c`，已由 Codex 對四張 1080 及四張 240 實看 ACCEPT；`--check` 唯一待項為 `Claude ACCEPT missing`。本次未 append 登記，也未升格活檔。

physical P3 `/home/chenkuichen/app/jcv-podcast`、HEAD `7f35a4c1b7aca43db1b62c7a257d4bce8672ed92`、native instance `jcv-code-dev`／project `serious-courage-498515-g0`／zone `asia-east1-b`。shared-context revision 11 PASS；見 `environment-receipt.json`。全程沒有新行情查詢，沿用 R066 已驗原件；不重選、不重算市場資料。

## 每頁前後對照

| 頁／位置 | 修訂前 | 修訂後 | 理由與保留資料 |
|---|---|---|---|
| 01 副標 | 指數四天累計漲，上市三天跌多於漲；下週 5 檔，埋伏格本週未發行。本週研究結論：不選股（未正式發行） | 指數四天累計漲，上市三天跌多於漲；下週 5 檔。 | 原盤勢事實與檔數保留；研究結論移至①格一處，漏發狀態在③頁及 JSON。 |
| 01 頁尾 | 觀念分享 · 非投資建議／四象限看位置，不是買進排序 | 觀念分享 · 非投資建議 | 刪方法句。免責全組只留此處。 |
| 02 頁尾出處 | EP60：本人確認已發布；公開 URL 待補 | 刪除 | 內部記帳留在前版原件、acceptance metadata、opening source SHA 與原來源，不搬上卡。 |
| 02 頁尾計價 | 報酬計價：2026-10-02(Fri) 收盤 → 2026-10-08(Thu) 收盤 | 報酬：2026-10-02(Fri) 收盤 → 2026-10-08(Thu) 收盤 | 基期不是觀察週起點 2026-10-05(Mon)，不能刪掉日期。 |
| 02 頁尾基準 | 還原總報酬 · 基準：加權報酬指數 | 還原總報酬 · 加權報酬指數 | 縮標籤；除權息口徑與對加權基準照留。六檔名稱、代號、漲跌、超額、判定全保留。 |
| 03 副標 | ① 未發行・② 1 檔・③ 2 檔・④ 2 檔｜以下為已發生資料；籌碼／週報酬日期 | 只留原籌碼與週報酬日期 | 象限檔數只留原頁尾一處；五檔、順序、產業／市場、外資／投信張數、週報酬、位置及單位（張）照留。 |
| 04 頁首 | 埋伏格本週未發行＋本週研究結論：不選股（未正式發行） | 下週 5 檔 | 頁首回答哪一週／多少檔。①結論另在①格，不重複。 |
| 04 ①格 | 本週研究結論：不選股（未正式發行） | 本週研究結論：不選股 | 研究判斷保留一次；流程括號移出卡面，MISSED_ISSUANCE 及未發行狀態仍在 card-data／頁③。 |
| 04 觀察窗 | 觀察週 2026-10-12(Mon)–2026-10-16(Fri)，共 5 個交易日｜下集逐檔回看。格內百分比為本週已發生報酬。圖卡名單更新：2026-10-11(Sun)。 | 觀察週 2026-10-12(Mon)–2026-10-16(Fri)，共 5 個交易日 | 保留窗口與日數；報酬期間在③頁。更新日期只移出卡面，原 issued_at 與 metadata_only_update_date 留在 JSON／前版 bytes。 |
| 04 ③④個股旁 | 流出要避／看戲別當佈局徽章 | 刪除重複徽章 | 格標題仍是原判斷；data-source-status、象限、股票順序、股名代號、百分比不變。②新訊號不是格標題的重複，保留。 |
| 04 ④歷史 | ④ 歷史 24 筆：14 中、3 平手、7 失準。 | 原文保留 | 過去準不準是觀眾需要的事實；沒有改數字或算新勝率。 |
| 04 頁尾 | 下週 5 檔 · 四象限觀察／觀念分享 · 非投資建議 | 刪除文字 | 檔數及免責已在前面；外框、留白、字級與 CSS 不變。 |

「只動文字」包括移除承載被刪句子的純文字 span；不重排表格／四象限、不改 CSS、股票 attrs 或資料 JSON。封面橘色短語改為原檔數「下週 5 檔」，沿用原 `.o` 樣式。

## 候選與原件

- 最終 acceptance：`data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/acceptance.json`。
- 四張 1080：`data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/after/ep62/下週族群風向/`；四張 240：`data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/visual-240/`。
- 修訂前六個輸出原 bytes：`data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/before/`。修訂後六個輸出：`data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/after/`。這些路徑簽核及登記後是永久留存原件，不清理。
- `card-data.json` 沒有修訂；checker 逐 byte 比對 R066 sealed after 與活檔，並 pin 原 SHA。
- Codex 真原件：`codex-review-final-original.md`；候選內同 bytes 的 `data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/codex-review.md`，SHA 已列 acceptance.reviews。較早的 `codex-review-original.md` 與其他 r067-candidates 是中間版本，不能拿來簽最終 subject。
- `candidate-generic-qa.json`：當版通用 QA PASS，四頁 1080、沒有裁字／溢出，淺淺淺深；`render-qa.json` 五字型 loaded。Codex 實看為另一份人工證據，沒有用 QA 代替實看。240 主標／股名／歷史成績可辨，小字仍以 1080 閱讀，未改字級。

| 輸出 | 修訂前 SHA256 | 候選 SHA256 |
|---|---|---|
| `ep62/下週族群風向/EP62-下週族群風向.html` | `8decf398e300bf7b6c81ee479852a4449bb885c74fe5a6c060f4c8414eb4f631` | `52de1bfb4f97b4433c2587e6d650222da3072f7892f99c49f95279966348643d` |
| `ep62/下週族群風向/EP62-下週族群風向-01-封面.png` | `5d50d8c68aac858fa58529bf86edb2075c9dd8c678bc03c66bcb15fed7c2cd22` | `90daaa0545a8b9863f58dbfaa10ae9188724ff6bfe68a3994c1246ee48819d45` |
| `ep62/下週族群風向/EP62-下週族群風向-02-上週開獎.png` | `a963232787c33cc5d4ecfc6daba51500499adb0ddc820d041c3ceecf97a3be45` | `80a33e57d96297f0c67e605283c7cad28705a71ce2571596d06a5c1e64c889dd` |
| `ep62/下週族群風向/EP62-下週族群風向-03-籌碼矩陣.png` | `90ba20f4ee1a2bbfe943505b35691f36b941114fb35ae3fdfd79b19fe9f7316d` | `424bc5a5bee7dddd46f35139dbe041d868149472053f221f89a0692dd925bebf` |
| `ep62/下週族群風向/EP62-下週族群風向-04-排行.png` | `204f8ce5bf730c96b7dd911ee24f3798555b067a3049cbfbe117575dd56fbda4` | `8ad1a0cb32f6226ef61d560e87f336ca89429915074b277d9d54c848c992da1b` |
| `ep62/published-calls.json` | `884c83b91bf18902f9d43bca2d4407d617251756f4604297f80b6fffdb3f0052` | `f0e350fc9fac94548aff8723bbfd5212f99d33440d9ec74fcea7b23dca40fd9c` |

## 修訂層、gate 與模板

1. R067 line 65（含 LF）SHA `0648a685cc0b903f0421e3751d7de62e63eb9bc10a95f1717144da6a54b13316`；R066 entry SHA `72a992f8996e14839e95a60b49d45385e8ee0103531f061cd88c0f682ce202d3`，兩者與 R066 登記／COMPLETED promotion raw SHA 都綁入同一 acceptance subject。
2. `friday-copy-cleanup-text.mjs` 是 closed 文字投影；候選 HTML 必須 exact 等於前版經這份投影的輸出。另獨立比較各股票 row 的可見資料、attrs、角色／象限／順序及完整日期／數字 token；card-data 全檔 byte 相同。stock、張數、判定、日期、歷史、CSS、attrs、任意額外文字或 JSON 微小浮點漂移均 BLOCK。被移出的唯一數字日期是更新註記，原值仍 pin 在 token 收據及 issued_at。
3. `ep62-copy-cleanup.mjs` append `data/card-jobs/ep62/friday-copy-cleanups.jsonl` 的 PREPARED／COMPLETED，seal 在 `copy-cleanup-versions/<subject>/`。父節點是 R066 entry；前後六檔 SHA、acceptance SHA、R067 line SHA 均留存。雙方同 subject 四行簽核與 review bytes 必須通過才寫。pending 一律 BLOCK 正常讀者；同 subject 重跑可續寫 old/new 混版；第三種 bytes、journal 刪除／截斷／自重算、seal 漂移、第二個 subject、symlink 或來源漂移都停下。seal/log 邊界本身損壞須先查原件，不自動刪日誌／鎖。
4. 活檔升格只改此組 HTML、四 PNG 與 `ep62/published-calls.json` 的 HTML／asset SHA 及 bytes。published calls 本身、disclosure、issued_at、契約、計分母體不變。R066 登記、promotion 日誌、sealed originals／after、R064 鏈全不重寫。
5. resolver 路徑：R064 原件驗證 → R066 sealed replay → R067 overlay → 既有 append-only publication metadata。`readPromotionState` 能驗新版活檔 SHA；`resolveFridayCopy`、直接 `resolveR066Reselection`、fridayArtifactFile、process／visual 收據 view 都認得 R067。直接讀活檔的讀者取得新版卡及同名單 snapshot；EP64 正常 producer 應 pin 當時 published-calls 新 SHA，已有舊 source lock 不會被本次無聲重寫。未改 Python scanner、Notion consumer、已錄稿或其他集。
6. 原 R066「更新註記／封面方法句／開獎頁不變」的 gate 只重播它自己的 immutable archives；不要求 R067 新卡保留那些字。hybrid gate 對新版版型只要求①格可見研究結論與③頁尾一份檔數，不再要求封面／排行標題／副標重複同一狀態。數量、正式 CASH 對漏發、risk 判斷、判定門檻仍驗。發布來源與更新資訊保留 acceptance metadata／原件；④歷史事實照留，歷史 gate 沒有放寬。
7. 共用 `friday-carousel-presentation.mjs` 出口套同一 closed 刪字投影，沒有集號／日期寫死；有候選但未發行時只寫「本週研究結論：有候選」，未簽核流程留在 JSON、候選名稱不曝光。未來正常／休市、7／8 檔、CASH／漏發都用同套模板。`card-format-system.md` §4.1 依 R067 改成同句一次、免責封面一處、歷史成績保留。HTML parser 只在需要文字解析時載入，舊集計分／delivery 不被新套件強制載入影響。

## 測試與讀回

- 先 red 再 green：`tdd-red.log`（缺投影模組）；`template-red.log`（研究結論重複）；`visual-copy-red.log`（流程括號／多餘問句）；`disclaimer-red.log`（免責兩處）；`publication-red.log`（新指紋被視為 stale）；`named-template-red.log`（有候選時仍洩漏雙方未簽核流程）。`writer-red.log` 保留初輪結果，其中 ruling 反例一度只改尾空白、沒有改裁示行，已更正成實際裁示行 mutation。
- `copy-template-final.log`：**27/27 PASS**（13 個資料／文案負向或正向＋14 個模板）。
- `render-regression-final.log`：**37/37 PASS**，含真 Chromium、五 vendor 字型、離線、故障注入、回滾與 PNG 檢查。
- `dependency-green.log`：**59/59 PASS**，計分／契約依賴閉包及 readers 回歸。
- `npm run -s test:podcast-runtime`：**1568/1568 PASS，exit 0**（`runtime-final.log`／`.exit`）。原 1547 加本輪 21 項；新 R067 writer／resolver／未簽 Claude／混版續寫／逐檔竄改／publication reader 7 項都在全套。
- `cd podcast && python3 -m unittest discover -s tests`：**214/214 PASS，exit 0**（`python-final.log`／`.exit`），MUTATION_GATE=PASS。
- `negative-fixture-final.log`：既有 `run-negative-fixtures.mjs --only 7` 在隔離 P3 副本 **1/1 PASS**；凍結 HTML 多空白 BLOCK，還原後回綠。沒有對真實 EP40 注入錯字。
- `git diff --check` PASS。`invariants-readback.json`：**2504 個既有檔 SHA 全不變**，含 EP62 所有卡組、R066 登記／promotion／留存副本、owner-rulings。R067 log／version index 均不存在。未登記／未升格。
- `check-final.json`：data_tokens／authority／archives／render／base／live 全 PASS；只有 `Claude ACCEPT missing`，狀態 WAITING_CLAUDE_ACCEPT，exit 1 是預期停點。
- `runtime-attempt-1.log` 是中間失敗，原因為 parser 被 eager import、模板刪字後免責兩處碰到通用重複 footer gate；已修。這份及其他 attempt/red 都不是 PASS 證據。只認 final logs。

## Runtime pin 清單

機器可讀 `runtime-files-for-pin.json`，以下 9 個 runtime；不代表已更新部署 manifest 或已部署。

| 檔案 | SHA256 |
|---|---|
| `podcast/tools/prepare-ep62-copy-cleanup.mjs` | `ed7faaebf2a3ea6c33713e4d4e0c3944cf2af2043534f08d5da3e27f889cac18` |
| `podcast/tools/apply-ep62-copy-cleanup.mjs` | `9390ed44d04f5c5968079aecf7f69b06c774b1bdfd30e2c6e4f920d190bb7961` |
| `podcast/tools/lib/ep62-copy-cleanup.mjs` | `a2e74ff114f6a171b7cea5b70007479858e117643daa5fc94b500075597b4e56` |
| `podcast/tools/lib/friday-copy-cleanup-text.mjs` | `1f9b9d278ae2e0427b525f34667d34a1432d8105cd7b0d595f8d3295383a26a6` |
| `podcast/tools/lib/ep62-promotion-state.mjs` | `7365892117f7310d48061d82d28b56ba81fbce226bc206e43fe6c489e9b84547` |
| `podcast/tools/lib/ep62-reselection.mjs` | `cc037c678baf6320f7f6d3283a12117336854ae6ef1e02a3b641f162bba64719` |
| `podcast/tools/lib/friday-copy-amendment.mjs` | `8fa67dafb1a1a148246e768c73c4ae511826a85715126494b0ca72a502767fbc` |
| `podcast/tools/lib/friday-carousel-presentation.mjs` | `bea8c6093ceccdd4cd1e784f32a7bdf3ff56df662728dedeb320bc6f173fdf8d` |
| `podcast/tools/lib/hybrid-quadrant-selection.mjs` | `91eeb4fd14e79bfbcebc91d09da9af912bd4b1826fb7fc4a5c76f44523c2d610` |

Test-only：`ep62-copy-cleanup.test.mjs`、`ep62-reselection.test.mjs`、`lib/friday-carousel-presentation.test.mjs`、`compute-verdicts.test.mjs`、`forecast-contract-qualifiers.test.mjs`、`testlib/r067-copy/{before.html,card-data.json,published-calls.json}`；材料取自 sealed R066 archive 的固定 fixture，不依賴活檔時點。`package.json` 把新測試加進 runtime test 命令；沒有新增 npm 套件。內容規範只改 `card-format-system.md` 對應段落。

## Claude 接手與執行

停止點就是「待 Claude 簽核」。請先讀本交付與 Codex 最終原件，逐張看最終候選四張 1080 及四張 240；不能拿先前 R066 或中間候選 ACCEPT 代簽。若需改字，另建候選並重算 subject、重新雙方實看，不改這份已簽輸出。

Claude 自己的原件放 `data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/claude-review.md`，由 Claude 實看後寫下同 R066 的四行（以下只是格式，尚無 Claude 簽名）：

```text
REVIEWER: Claude
CARD_REVIEW_VERDICT: ACCEPT
CARD_SUBJECT_SHA256: cc9068ce61a10ac79236990c10e5a74dbe39047915fd248e825df3f60e8b191c
COPY_VISUAL_1080_240: PASS
```

附各頁實看判斷，再由 Claude 在 P3 repo root 執行以下「只把真原件列入 acceptance」指令。這不是登記或換卡；review 不是上面範例文字直接複製充數。

```bash
python3 - <<'PY_SIGN'
from pathlib import Path
import json, hashlib
root = Path('podcast')
accepted = root / 'data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/acceptance.json'
a = json.loads(accepted.read_text())
if a['subject'] != 'cc9068ce61a10ac79236990c10e5a74dbe39047915fd248e825df3f60e8b191c':
    raise RuntimeError('subject drift')
rel = 'data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/claude-review.md'
raw = (root / rel).read_bytes()
if any(r['reviewer'] == 'Claude' for r in a['reviews']):
    raise RuntimeError('Claude review already attached; use --check')
a['reviews'].append({'reviewer': 'Claude', 'path': rel,
                     'sha256': hashlib.sha256(raw).hexdigest()})
accepted.write_text(json.dumps(a, ensure_ascii=False, indent=2) + '\n')
PY_SIGN
node podcast/tools/apply-ep62-copy-cleanup.mjs --accepted data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/acceptance.json --check
```

**只有同 subject 雙方 ACCEPT、`--check` 回 PASS 後**，Claude 才執行已授權的登記＋活檔升格：

```bash
node podcast/tools/apply-ep62-copy-cleanup.mjs --accepted data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/acceptance.json
node podcast/tools/apply-ep62-copy-cleanup.mjs --accepted data/card-jobs/ep62/r067-candidates/2026-10-11T14-53-44-296Z/acceptance.json --check
node --input-type=module - <<'JS_READBACK'
import {resolveFridayCopy} from './podcast/tools/lib/friday-copy-amendment.mjs'
import {readCleanupState} from './podcast/tools/lib/ep62-copy-cleanup.mjs'
const root=process.cwd()+'/podcast'
const state=readCleanupState(root)
const view=resolveFridayCopy({podcastDir:root,episodeArg:'ep62'})
if(!state.completed || view.copy_cleanup.subject!=='cc9068ce61a10ac79236990c10e5a74dbe39047915fd248e825df3f60e8b191c')throw Error('R067 readback failed')
console.log(JSON.stringify({stage:state.entry.stage,subject:view.copy_cleanup.subject,
  codes:view.snapshot.calls.map(c=>c.code),outputs:state.acceptance.outputs},null,2))
JS_READBACK
```

升格後收據須 COMPLETED、六個 live SHA 符合 candidate.outputs、resolver codes 仍是 6672／4979／6488／4763／4915；各股所有數字與契約不變。pending 時重跑同 subject 命令續寫，不刪鎖、不改第三種 bytes。其他已存在的整集 release blockers 不由本次文案修訂冒稱消除。

沒有 commit／push、Notion、IG、mark-published、部署、刪鎖；沒有修改 P1／P2，也未改 R066 登記／promotion／留存原件、其他卡組、觀察窗、基準、判定門檻或交易事實。精簡接續只留 P3 本 review，不寫被明令禁止修改的外部 P1 checkout。
