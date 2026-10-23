# C06：canonical 前集欠帳的真錄前供料

狀態：`PREPARED / NOT_DISPATCHED`。沿原 C06/U33/U36 施工；原 C05/C06 六檔 R1 的窄接受及未包含 producer 的缺口不改，不稱另一輪該 R1。這張票只補從未接通的 canonical producer→真錄前 caller→brief/checker→author context→既有內容 issues。不是第17包，不提前產出 release forecast、不改 formal 分母或擋已交人工稿。

## 真 Cloud 與基底

一位 Codex Cloud 實作者，既有 `jcv-p3-review` 環境，controller 封定當版 exact base／origin ref後派送一次。不得以本機模型代 Cloud。實作一輪、Pi 獨立覆核一輪，最多一次定點修正；不得越權更改 C08/C14或舊已錄事實。你不是唯一工作者，不回退其他人的變更。禁止子代理／自行派 reviewer。

## 已查明的斷點

- `build-cowork-brief.mjs:959–1009` 只有已有 receipts 包含本集 forecast 才讀 previous_review_ref；真 forecast writer `prepare-friday-release.mjs` 於卡面接受後才產出，正常錄前可能完全沒有。
- 真 caller 是 `run-cowork-handoff.mjs` 的 prepare step序列；現有 checker會重建同一builder，authorContext已有root及bound file reader。
- `lib/friday-fixed-units.mjs` 是 staged及recording共用的正文檢查。deliveryInputs已遍歷同版brief所有required_inputs，可沿用新context原件SHA；不能只加 reader fixture 或 prompt冒供料。
- 已證 manual交接把「不判」擴成「不念」；未證 runtime有known_blocks吞錯邏輯，不發明同名機制。

## 檔案所有權

Production僅以下六檔；如實作發現必須超出，停下回具體dependency，不偷偷擴scope：

1. 新 `podcast/tools/prepare-prior-debt.mjs`：確定性唯一writer及共用bound-reader／parser。
2. `podcast/tools/run-cowork-handoff.mjs`：真prepare caller接線、錄後保護。
3. `podcast/tools/build-cowork-brief.mjs`：獨立於本集forecast的canonical ref／source receipts binding，保留舊ref相容。
4. `podcast/tools/lib/podcast-author-context.mjs`：同版typed prior-review index。
5. `podcast/tools/lib/friday-fixed-units.mjs`：從同版bound context讀義務，保留原issues出口。
6. `podcast/tools/run-podcast-delivery-job.mjs`：把deterministic欠帳issues及其稿版依據落既有state／review context，不改review輪次、採用或Notion行為。

Tests僅新 `prepare-prior-debt.test.mjs`、新 `lib/prior-debt-context.test.mjs`，及既有 `run-cowork-handoff.test.mjs`、`build-cowork-brief.test.mjs`、`lib/friday-fixed-units.test.mjs`、`run-podcast-delivery-job.test.mjs`。不得改run-podcast-author-job／test、兩個C08 helper／test、C14 workflow/package/pins、任何其他source／policy／已錄稿或歷史raw。

新增報告只在 `podcast/review/system-completion-2026-10-23/cloud/C06-prior-debt-runtime/`，new evidence合計<=262144bytes。不得放大archive、node_modules或來源全複本；原stdout/stderr/exit與matrix／pins保留。不要修改requirements／原plan／progress，root統一更新。

## 確切來源及輸出契約

1. 不覆寫本輪人工 `review/<ep>-recording-<air_date>/prior-debt.md`。機械投影固定同目錄 `prior-debt.generated.md`；一個具名版本的JSON fence加可讀摘要，沿現有review位置，不新建debt service／平行ledger。輸出要標 `contextual_historical_source_review`，不冒actual、公開卡面或正式率。
2. target與date只認既有episode contract。親代Friday只認既有resolvePriorFriday，保留ambiguous；上一週三actual不得代親代Friday。逐call_id從親代published-calls／frozen-calls／forecast-contracts的受核原始bytes join原name/code、方向／原句、profile、window、source path/SHA/bytes與未解狀態。CASH自原research issuance另列，不吞股票calls。程式不推造原來沒寫的主張或結果。
3. published_at=null／URLs空不是未發布證據，不刪已知calls。保留發布標記、URL/caption／卡面／本人確認各自證據級別，不能用單一confirmed布林折疊。無exact公開proof／正式settlement或必要benchmark時，仍交原提醒／義務及具名待驗，不報命中率。
4. 來源優先既有canonical parent bytes；若本集既有核過的packet/source-manifest.json包含親代舊版原件，可作contextual歷史來源：只准 `review/<target>-recording-<air_date>/packet/sources/<declared origin>/<declared parent path>`，逐項核manifest的path／bytes／SHA／episode／target date。不可任意掃目錄／檔名猜版本／fallback網頁／跨集讀取。現EP66既有manifest schema的files每筆有origin、path、exists、bytes、sha256、packet_path；親代五筆raw在formal-native/ep64/{published-calls,frozen-calls,forecast-contracts}.json。新generated doc須綁該manifest本身及實際選用raw，不把packet冒live。
5. 若canonical後來為空／disclosure-only而已核歷史有原call_id，保留contextual歷史義務及版本差異，不回改formal人口或將disclosure機械視為承諾。沒有可核原call_id時明列缺口，不能發明call ID或宣稱零檔／NOT_APPLICABLE。選用的來源身分、原因及每一筆call_id可重算，刪一筆或重複ID須被checker抓到。
6. optional actual缺件仍optional；DRAFT／description／RSS只作背景並標kind，永不升actual。不新增owner-ruling ID／receipt或每週新上傳人工硬門。不查網路、不拉音訊、不改published state。
7. producer於research prepare在builder前執行。writing只重驗研究已綁的同版generated doc／source，不重抓、不偷換晚到actual／call版本。重跑同bytes不重寫；已消費source freeze、已錄marker、未知現存generated內容或source漂移時fail closed並保全。缺optional文稿／外部proof要寫gaps，不能因此一律禁止產context或卡住人工稿。
8. builder從此機械原件獨立於本集forecast綁 `previous_review_context` 及其來源receipts；同集metadata／kind／date／SHAs／完整call投影必驗。舊人工forecast.previous_review_ref仍依既有reader合法，不能要求所有舊brief補新來源。若兩ref同時存在，核其各自身分及語意版本，不讓舊ref蓋新義務。用既有brief結構，不新增頂層schema欄位／硬前置；新producer只對本次明示啟用的新製作ref生效，歷史brief相容。

## 末端義務及當版issues

authorContext新增typed index，含每個原call_id／name／原提醒與窗口、CASH分帳、來源級別、未解項；傳到真author caller，不只列檔名。既有friday-fixed-units沿同一reader作逐筆正文缺漏檢查，缺少誰就進既有issues，未結算不等於禁止點名。不要用keyword／數值漲跌直接裁命中；不改市場/strategy/profile門檻。當版checker錯誤與正文真漏各保原訊息與版本，不以舊稿SHA或knownblocks代當版診斷。

delivery沿既有state/source digest保存deterministic欠帳issues及當版稿／brief來源，使最新五檔缺漏不被前次空issues遮掉；不發明新approval／exitcode／人工表。只缺formal proof不應轉成「不得人工念」。原review輪次、真self-review、本人採用、guard與Notion寫入界線不動。

## 必跑正負例與Done

先看到缺口的RED再修，保留命令／stdout／stderr／exit；fixture需走真producer、真builder/checker/context及固定單元consumer，不能用注入被測helper或強塞本集forecast的stub當全鏈證明。周邊fixture可沿既有工具，不另平台。direct tests只跑改動範圍及必要guard回歸一次；不要fullCI／網路／VM／模型製稿。

- 真research handoff prepare→producer→builder→check-cowork-brief→authorContext，**無本集forecast／selection issuance**仍有五筆親代義務；writing同版保留。已錄保護在producer前及step間擋寫。
- 五calls＋獨立CASH＋缺actual／公開proof／結算：全部call_id仍在、各gap可辨、actual仍optional，無假命中率／READY；canonical空但受核歷史五筆仍保contextual義務，不變formal人口。
- 刪一call、重複ID、跨集／改親代Wednesday、未來日期、manifest／raw SHA漂移、來源symlink／traversal、DRAFT冒actual均拒絕；原人工MD不改，generated doc重跑冪等。
- 正文漏任一已知call於staged與recording共用core報具名issue，完整回顧正例通；delivery同版保存，舊版receipt／空issues不可冒新稿通過。literal matcher只驗應說的名字，不冒語意深度已驗。
- 原W04／actual optional／同窗public context／EP65已錄／author額度不回歸；不重跑或修改C08原矩陣。

完成限這條C06接線的source窄接受及可重跑的真consumer-shaped local fixture；不是真EP66 formal供料、帳號往返、原生實錄、正式部署或系統完工。錯誤／依賴回具體receipt，root採用前由Pi獨立反證，不改測試期待湊綠。若來源／範圍真不足，列BLOCKED具體檔與契約，保留已做工作與exactdiff，不擴檔猜做。
