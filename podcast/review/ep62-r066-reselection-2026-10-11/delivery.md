# EP62 R066 R3 交付

**狀態：真實升格 `--check` PASS／AWAITING_CLAUDE_PROMOTION。真實 EP62 尚未升格，活檔仍是原版；不是發布／release-ready。**

R066 已由 Claude 在 2026-10-11T05:25:31.499Z 正式登記（台北 2026-10-11(Sun)）。entry SHA256 `72a992f8996e14839e95a60b49d45385e8ee0103531f061cd88c0f682ce202d3`，subject `dbd42785cf4a9a8aaf3b33b18b6f69d0369dcd22182dc8c94282ccda8440cc0b`。新五檔 6672、4979、6488、4763、4915；2449、6805、8021 只留背景。正式 preflight 五檔皆 PASS，來源沿用 sealed source replay，本輪無外部行情請求。

## Claude 執行入口

在 P3 repo root：

```bash
python3 /home/chenkuichen/.config/jcv-development/shared-context.py check
node podcast/tools/promote-ep62-reselection.mjs --check
# 本輪 Codex 未執行下一行；由 Claude 接手。
node podcast/tools/promote-ep62-reselection.mjs
```

`--check` exit 0、status PASS、11 檔，證據 `r3-promotion-check.json`。獨立升格日誌為 `podcast/data/card-jobs/ep62/friday-reselection-promotions.jsonl`，逐行 PREPARED／COMPLETED 綁登記 entry SHA、subject、每檔 old/new SHA、真實時間與前一筆 SHA；另有 `promotion-seals/1.json`／`2.json` 精確原文 seal。登記 entry、`reselection-versions/<subject>/receipt.json`、`originals/`／`after/` 完全不改。

未升格時照原 resolver 行為。完成升格後，FROZEN／R064 對 11 檔的原版驗證讀 `original_files`；R066 新版逐檔驗 live 等於 sealed outputs，`fridayArtifactFile` 指回 live。其他受保護原件仍驗原 SHA，規範／signoff 則照 R2 驗登記時留存副本。

每檔先精確比對 bytes 與舊 original（只有新增 `r066-preflight.json` 可不存在），再在同目錄寫 temporary、fsync、rename、fsync directory。可捕捉的中途失敗會恢復全部原檔、移除本交易新增 preflight，保留 pending journal；重試只能接受各檔 old/new bytes。第三種 bytes 一律 BLOCK，不回滾／覆寫它。完成後第二次升格，包括 `--check`，皆 BLOCK。

多檔不是一個 filesystem transaction：意外 kill／斷電可能留下 pending；resolver 會 BLOCK，須停止讀取該批活檔後重跑此工具恢復。留存孤立 seal、截斷 journal 或殘存 writer lock 會明確 BLOCK，不自刪鎖、不猜成功。升格期間不要並行跑直接 consumer；只有 COMPLETED 且驗證通過才可取 IG 圖。

## 11 檔換版計畫（完整 SHA256）

02 上週開獎 PNG 與 01 封面 PNG 的 SHA 相同仍列入 exact 11 檔交易；01 新舊名單總數同為五檔，因此圖 bytes 可相同。主要變更為 03／04、HTML、card-data、calls／contracts／issuance；preflight 新增。

| 活檔 | 舊 SHA256 | 新 SHA256 |
|---|---|---|
| ep62/forecast-contracts.json | 36ea90416a1643b49f38cf9f4274b61505e00d63f375065a3bb14b0499d6dac2 | fbe369787bf7ba9e9cf7f8dfd45c6c6809152e1cde914137983c469bffc7dc4a |
| ep62/frozen-calls.json | fb4d6397b887ca3ea319deeb9e316fe97a9623089ae96dc218ec3545cf5a3623 | 536a2dc6397de23c507f9a5648bc6eceaf1c8ffc11b891c049d330525a5e5bb7 |
| ep62/published-calls.json | 85fbfc449c184771fdf68df9a9ae09296487c3ee7b73d8a037137d1e40ec0967 | 884c83b91bf18902f9d43bca2d4407d617251756f4604297f80b6fffdb3f0052 |
| ep62/r066-preflight.json | 不存在（新增） | b8190f70e152227ed74b3325ebf32ca00a5a5f6060a839295960b032a32713e3 |
| ep62/selection-validation-issuance.json | 95a8033019c7969d181d82d841191278b90dee8d1591f24dbf5c0aa40b43b066 | 59b8e8759a7cd0bedeacd72b51492d99bdcfc4c1a058ce5be1b2d8bc99c65cf1 |
| ep62/下週族群風向/EP62-下週族群風向-01-封面.png | 5d50d8c68aac858fa58529bf86edb2075c9dd8c678bc03c66bcb15fed7c2cd22 | 5d50d8c68aac858fa58529bf86edb2075c9dd8c678bc03c66bcb15fed7c2cd22 |
| ep62/下週族群風向/EP62-下週族群風向-02-上週開獎.png | a963232787c33cc5d4ecfc6daba51500499adb0ddc820d041c3ceecf97a3be45 | a963232787c33cc5d4ecfc6daba51500499adb0ddc820d041c3ceecf97a3be45 |
| ep62/下週族群風向/EP62-下週族群風向-03-籌碼矩陣.png | 8456517fe2db022eb3de55ed303ca607e4927e0680f85ca161e92f55f1285a8a | 90ba20f4ee1a2bbfe943505b35691f36b941114fb35ae3fdfd79b19fe9f7316d |
| ep62/下週族群風向/EP62-下週族群風向-04-排行.png | 5fd21988aaa01e82de242e27eab59908c7672b51116224140870d2226488498c | 204f8ce5bf730c96b7dd911ee24f3798555b067a3049cbfbe117575dd56fbda4 |
| ep62/下週族群風向/EP62-下週族群風向.html | 43440f44467a17773c9269fe8c46c426097bd0858ea087fffbfa8988672ee170 | 8decf398e300bf7b6c81ee479852a4449bb885c74fe5a6c060f4c8414eb4f631 |
| ep62/下週族群風向/card-data.json | 2d90f3cd278e3d393572580b9291cf4ac52ce358626df1a3b545da1470592aca | 5e16fe89aa061d0b1121423e5176ad0c354fd138c8d20b1933c40d056485e745 |

## 19 支直接讀者升格後狀態

「自動正確」指名單／路徑在升格後會讀新活檔；不是對外操作或整集 release 驗收。四個指定讀取已實跑 synthetic fixture；其餘列源碼稽核範圍。

| 直接讀者 | 狀態 | 升格後行為／必要條件 |
|---|---|---|
| `lib/biaotai-disclosure.mjs` | 自動正確（已修＋實跑） | 新五檔讀取、新 Q4 4763／4915 進發布統計；R066 UTC timestamp 轉台北日期，午夜邊界與壞時間戳有測試。|
| `scan_biaotai.py` | 自動正確（實跑） | promotion 本身 `published_at=null` 不進冷卻；另建 synthetic 已發布 fixture 才讀新五檔並逐檔驗同象限冷卻，背景三檔不存在。沒有假造真實發布。|
| `render-friday-carousel-draft.mjs` | 自動正確（已修＋實跑） | 原 renderer 本身只讀 card-data 的開獎名單；R3 加實際 `readFridayOpeningCalls`，EP64 遇升格日誌時核對 EP62 live SHA 及 score 名單；EP64 definition-lock／card-data 必須由既有 producer 重建，舊 SHA 或舊三檔會 BLOCK。|
| `build-cowork-brief.mjs` | 自動正確（實跑） | 實際 published-calls reader 與 EP64 source validator 讀新五檔；source contracts／frozen／results exact 五檔通過。既有已綁 brief 須在 EP63／64 正常產製時重建，不無聲重寫。|
| `sync-notion-calls-db.mjs` | 自動正確（源碼） | pub／contracts 活檔 join 為新五檔；本輪未執行任何 Notion 寫入。|
| `selection-validation.mjs` | 仍需改 | R066 sealed issuance 是 `ep62-r066-validation-issuance/v1`、status CANDIDATE，原 reader 只接受 warning-confirmation envelope。不能改 sealed after 來偽造 FROZEN；後續須另外辨識 R066 正式登記投影，舊 experiment 與新公開母體分開結算。|
| `biaotai-legacy-comparison.mjs` | 不相關 | 正式入口 n>=64；EP62 不能作 R065 legacy experiment 新發行。|
| `q3-confirmation-shadow.mjs` | 仍需改 | 既有 EP62 experiment 凍結的是 4979／2449；verifyIssuance 重建 projection 會與新 live 4979／6488 漂移。後續用 R066 原件副本重播舊 experiment，再另 append live 更換註記；不得改既有 issuance／population。|
| `open-loops.mjs` | 自動正確（源碼） | frozen／published callIds 都是新五檔，背景不形成公開 open loop。|
| `podcast-recording-deadline.mjs` | 不相關 | 只列原路徑與 exists，不解析名單。|
| `check-biaotai-card-disclosure.mjs` | 自動正確（源碼） | canonical sibling card-data／HTML 皆新 bytes，R066 formal provenance 已走 resolver，修正 EP62 大小寫比對誤擋並實跑 promoted fixture；其 prior-ledger cutoff 排除自己。整集既有 blocker 未因此清除。|
| `check-biaotai-disclosure.mjs` | 不相關（現行 frozen scope） | 既有 policy pins 的歷史前綴不含 EP62；未重寫政策 payload。未來新 scope 透過已修 derive reader 讀新五檔。|
| `check-research-mainline-strategy.mjs` | 自動正確（源碼） | source snapshot 讀新 calls／contracts，EP64 source lock 需按既有 producer 釘新 SHA／名單；舊 lock 正確地 BLOCK。|
| `check-roster-coverage.mjs` | 不相關 | 歷史名冊及 CARD_OF 僅 EP32～EP40，不能當 EP62 coverage 證明。|
| `lint-deliverable.mjs` | 自動正確（源碼） | HTML 與 published HTML 指紋一致；新名單不再被舊 pub SHA 誤判。|
| `lib/card-output-applicability.mjs` | 自動正確（源碼） | 相同 card_source／assets 路徑繼續適用，讀新 pub bytes。|
| `lib/friday-fixed-units.mjs` | 自動正確（源碼） | EP64 prior Friday calls 使用新五檔名稱，背景三檔不再成公開開獎必講母體。|
| `prepare-ep58-friday-release.mjs` | 不相關 | EP58 專用 identity，不能套 EP62。|
| `backtest_biaotai_q34.py` | 不相關（歷史結算） | 正式案例與來源窗口固定 EP40／42（及 EP38 歷史）；全量冷卻來源透過 scanner，若 EP62 日後真的發布會讀新活檔。|

共 11 支自動正確、2 支仍需改、6 支不相關。這次修補三個 consumer runtime 的必要 seam／可測讀取入口，沒有全面改成 resolver。

## 其他原件及後续

- `draft-roster-projection.json`：仍是原草稿資料，受 R064／R066 protected SHA 保護；升格不改、不拿它當新版 roster。新增測試證明升格後竄改仍 BLOCK。
- 原 `render-qa.json`、`render-options.json` 不在 R066 protected set／11 outputs；照現行未改寫，原 render QA 對應舊版，不可拿它證明新版。新圖 QA 看 `data/card-jobs/ep62/r066-candidates/2026-10-11T05-14-10-670Z/render-qa.json` 與同 subject 原始雙 ACCEPT。EP62 不能重跑 draft renderer 把已凍結卡當草稿；它的 draft/canonical gate 擋住是正確行為。
- 既有 raw dir 卡組／deliverables 等 release blockers 保留；本次未跑整集發布流程，也未宣稱全卡檢查綠。
- 可選 Q3 live 註記：**未做**。本輪還沒升格，不 append 假 live 事實；後續 Claude 升格讀回後綁 COMPLETED SHA append 獨立註記，原 experiment 仍算原 arms。
- 可選 EP64 背景結算入口：**未做**。後續只在研究工作區由 R066 `original_files` 取 2449／6805／8021 原 calls 及同一 `forecast-contracts` profile，沿既有 EP64 reveal raw collection／原 evaluation 2026-10-12(Mon)～2026-10-16(Fri) 與原基準窗計算。研究另檔，明列 background_only／scored=false／R066 receipt SHA；若原 EP64 公開 reveal scan 沒收這三檔，須另走既有 research collection 取可驗來源，不能把它們塞進公開 lock／verdict／卡②。
- R066 publication writer 仍 append 在 sealed version 的 publication-versions；日後發布 metadata 若要同步給直接 reader，須有另案明確鏡映契約，不能拿 promotion 冒充發布。本輪沒有 mark-published／verify-publication mutation。

## 驗證與原件讀回

- `npm run -s test:podcast-runtime`：**1538/1538 PASS**，exit 0，164.450 秒；`r3-runtime-accepted.log`／`.exit`。含 R066 42 項（原 29＋R3 新增 13）。
- `cd podcast && python3 -m unittest discover -s tests`：**214/214 PASS**，exit 0，15.619 秒，MUTATION_GATE=PASS；`r3-python-final.log`／`.exit`。
- R064 writer 回歸 **37/37 PASS**；compute／forecast dependency closure＋archive 歷史比較 **60/60 PASS**；promoted formal checker red → **1/1 green**。
- `run-negative-fixtures.mjs --only 7` 在隔離副本執行：**1/1 PASS**（凍結 HTML 多一個空白 BLOCK，復原後綠）；新交易所有負向案例則包含在 R066 42 項內，沒有注入真實 EP62／其他集原件。
- `git diff --check` PASS。兩輪中間失敗 log 保留但不得當 PASS，最終只認 `r3-runtime-accepted.log`，見 `log-labels.md`。

R3 新增 13 項（完整測試名稱）：

- `R3 promotion check is read-only; eleven live outputs become sealed new bytes and route live`
- `R3 every promoted live file, original, after archive, promotion record and registration tamper BLOCK`
- `R3 promotion rejects live drift and newly-created preflight before writing a journal`
- `R3 caught failure rolls back all eleven files; pending journal BLOCKs resolver and safely resumes`
- `R3 pending crash mixture resumes only old/new bytes; third bytes BLOCK without further writes`
- `R3 unpromoted sealed resolver preserves original live files and routes after archives`
- `R3 actual disclosure, scanner cooldown, carousel opening and cowork readers consume new five and exclude background`
- `R3 disclosure timestamp uses Taipei date boundary and rejects malformed timestamps`
- `R3 late failure after all outputs restores absent preflight and every old SHA`
- `R3 promotion journal self-rehash, seal mutation, truncation and deletion remain BLOCKED`
- `R3 protected draft projection remains original and tampering it BLOCKs after promotion`
- `R3 pending --check is read-only even on third bytes; dangling live symlink BLOCKs`
- `R3 promoted formal card checker accepts exact sealed subject and rejects mutated live card`



`r3-tdd-red.log`：初始 6 項中 5 項失敗（升格 API 不存在）、原路徑 1 項 PASS。`r3-consumers-red.log`：實際 reader seam 尚不存在的 red；首次 consumer green run 找到 UTC issued_at 舊 reader 不接受的實質 bug，修後 `r3-consumers-green.log` 2/2 PASS。新負向測試包括每個升格 live、所有留存原件／after、新日誌／seal、原登記 entry、二次升格、原 bytes 漂移、pending、第三種 bytes、全檔換完後失敗、read-only check 與 symlink。

`r3-originals-readback.json`：31 個受保護活檔原 SHA 不變，sealed outputs 逐檔讀回；登記 raw bytes SHA `83a4664b0c0c1397dac4acac6b14db2ac4176b1a21db0d123a89ab927733cbca` 不變，新 live preflight／promotion journal 均不存在。`owner-rulings.jsonl`、FROZEN／R064／R066、已錄資料、留存副本未改。共用環境 revision 11 check PASS，physical P3／jcv-code-dev；native metadata 的 instance／zone／project 與 HEAD 實讀見 `r3-environment-readback.json`。

runtime pin 清單 `runtime-files-for-pin.json` 已更新 32 個 runtime SHA，R3 8 檔（升格 CLI、新 state lib、兩個 resolver、disclosure、carousel、cowork、formal provenance checker）；部署 manifest 仍由主責 pin，本輪未部署。test-only 清單保留原項目，`ep62-reselection.test.mjs` 加 R3 coverage；compute／forecast fixture 補新 module 的閉包依賴，scanner-history 測試在登記後明確讀 archive 原卡。

未 commit／push、Notion／IG／mark-published／部署／刪鎖；未修改 P1／P2，未改門檻、觀察窗、基準、候選池、交易事實。交回 Claude 只執行上方 read-only check 和正式 promotion，完成後確認 COMPLETED／11 live SHA／resolver；兩個研究 reader 的後續限制不可當作公開名單已回退。
