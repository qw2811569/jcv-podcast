# EP56 下週族群風向修復：Codex 反證

檢查時間：2026-09-19T08:24:36Z。這份紀錄取代 `codex-friday-carousel.md` 對旧版的內容 PASS；舊紀錄保留作事故證據，不再作發布依據。

## 已證缺失

1. 產生器把 `biaotai-scan.main_ranking` 前兩筆當研究埋伏股，錯放聯詠、大成鋼。`card-format-system.md` §4.1 和 `editorial-method.md` 都規定研究主線才可提名 Q1；籌碼僅作風險。
2. 舊版強制四格各兩檔、公開舊 Q1 的精確門檻。這不是目前選股規則。
3. 第二張用方法介紹充當上週開獎。EP54 缺公開卡面存證，只能說無法核對公開開獎母體，不能推定沒有發布。
4. `shot.mjs` 混入改寫 `frozen-calls.json` 的副作用，渲染不可變更凍結名單。
5. `check-card-qa.mjs` 只有 index 存在 active issuance 才套新版契約；缺紀錄反而退回舊版，讓錯卡過關。

## 本輪程式修復與實測

新增 `tools/lib/friday-selection-authority.mjs`，並接入真正卡面 QA 入口：EP52 起缺正式研究 issuance 必須判紅，不把缺紀錄當 CASH，也不退回 scanner Q1。歷史 EP50 路徑保留。

`node --test tools/friday-selection-authority.test.mjs`

```text
tests 6 / pass 6 / fail 0
```

`node --test --test-name-pattern='EP56 legacy Q1' tools/check-card-qa-population.test.mjs`

```text
✔ EP56 legacy Q1 cannot pass the real carousel gate when research issuance is missing
tests 1 / pass 1 / fail 0
```

`node tools/check-card-qa.mjs ep56 --html ep56/下週族群風向/EP56-下週族群風向.html`

```text
❌ 固定系列 formal roster gate 跑不起來：ep56 缺正式 research-mainline issuance：未發行不等於已驗證空手，禁止退回 scanner Q1
FAIL: 1 項視覺 QA 不合格
exit 1
```

## 不能為了完成而補造

EP56 既有稿件只把奇鋐放在觀察中的主線候選，沒有正式研究發行紀錄，不能將它擅自升格埋伏股。研究 issuance 契約要求真實發行時間與星期五 selection_date 同日；今天是星期六，不倒填時間或放寬檢查。

Claude 正在修復四張圖卡的內容與圖面。修正預覽、正式發布驗收是兩件事；本紀錄不代簽 Claude 的視覺檢查。

### 第一次 Claude 實作被反證退回

Codex 檢查新 renderer 時發現 `records` 將 `frozen-calls.json` 和 `forecast-contracts.json` promote 到集根目錄，違反本輪禁改凍結紀錄；且卡②在公開存證 absent 時仍以「開獎」及中／失準數作正式呈現。已停止該 Claude 程序，確認 `ep56/frozen-calls.json` 仍為 `e6bd4669b0ed262cf7166b7731e29c7f968df6c60868ef6ba8a50e96c815eec0`，交 Claude 新一輪窄修：禁止 canonical promotion，卡②必須明示凍結名單試算、不列正式開獎，並交實際修正圖面。現場可確認的是停止後原 bytes 未變；目錄有 stage／rollback 痕跡，不據此宣稱整個過程從未嘗試寫入。原報告未被當 ACCEPT。

### 生產入口一起修復

`run-podcast-card-job.mjs` 的 shared brief 加入正式 Q1 權威、禁止回填舊排行、禁止每格硬湊、前週公開母體與休市日的要求；snapshot 保護加入 frozen-calls／published-calls／研究 issuance，卡模型變更即回 `PROTECTED_SOURCE_CHANGED`。這是事後偵測加寫入契約，不冒稱 OS 層寫入隔離或自動復原。

`node --test tools/run-podcast-card-job.test.mjs tools/friday-selection-authority.test.mjs`

```text
tests 34 / pass 34 / fail 0 / exit 0
```

新增 mutation 證明兩個模型都拿到新指令，且渲染器改凍結名單即拒絕交付。

### 第二版實圖覆核

Codex 已實看四張 1080px 及四張 240px 圖。六檔與 scanner Q2–Q4 相同，錯放 Q1 兩檔移除；原尺寸無截字，日期改成四個交易日；卡②明顯標為試算，不再以方法卡頂替。手機縮圖標題可辨，細部表格仍需點開原圖讀。

仍需修正：卡④「歷史18筆：11中、1平手、6失準（含EP54試算2筆）」雖註明含試算，仍混合不同證據級別。不能把試算加進歷史正式統計。請移除預覽中的混合總數，寫「④ 本期2筆為試算，不併入正式成績」或將正式歷史與本期試算分開且各有來源；不更動 canonical 績效紀錄。另 caption 的66.8%加明2026-09-18(Fri)單日，避免讀成整週。

截至本次實看 HTML SHA：`f41faa6f6d43db4571ec2b694ac598d04a76a61348749b46fd82ca0a9efd820b`。此版可作修復預覽，但不是公開發行 ACCEPT。

### Codex 最後採用與驗證（2026-09-19T08:46:43Z）

採用 Claude 對六項反證的回覆：草稿不須冒充等於錯誤 canonical 八檔名單；正式驗收仍須 formal authority。Claude 撤去試算判定 pills，以及尚未正式發行卻預告開獎的文字，Codex 同意。依 Claude 提請裁決的 Q4 問題，Codex 只修改預覽呈現：不印混入 EP54 試算的歷史總計，改註本期2筆只作試算；不改任何歷史成績。貼文另明標66.8%是2026-09-18(Fri)單日。

重新 render exit 0，render-qa.errors 為空。Codex 實看最後卡②與④原尺寸，確認判定 pills 及混合總計已去除；卡①及③版面未變。最終 HTML SHA `a2abf1df469d1033d64778289bccfa0577a8b75ba490ed5a8ac13cbe9a1e72e2`。

只更新 `card-qa.config.json` 的 friday_carousel scope：新六檔名稱、9/24觀察日、標題實際換行及重新量得的字型指紋。已檢視最終圖面才更新指紋，不動另外兩個 scope，不解除任何全球檢查。新卡實跑 QA 現在僅剩正式研究 issuance 缺件一條紅燈，exit 1；**不是發布完成**。

凍結名單 SHA `e6bd4669b0ed262cf7166b7731e29c7f968df6c60868ef6ba8a50e96c815eec0`、口播稿 SHA `109716a6120a7bf8ab20e0e4e0c6ab9e22bfe9d745421ad409afbeff9f2d6465`、標題 SHA `98ab7ead6b7b174f3173aa806a1d5e1d4d0a673a97f73adcf7702037c19bb4d9` 均與修復前實算一致。

剩餘的正式發布決策不能由渲染器代做：EP56 星期五研究 issuance 漏發且凍結 roster 錯用舊Q1；若補发須真實日期的新版本與相應批准，不能倒填星期五。EP54 原公開名單尚待存證核對。預覽不是正式開獎或績效紀錄。

### Claude 最後覆核已收到

Claude 對最終預覽回覆 ACCEPT AS PREVIEW／DRAFT ONLY，獨立驗了實圖與上述 SHA；同意只在預覽移除混合總數，不改 canonical。另指出「本期2筆」在 EP56 Q4 下易誤讀為立隆電／台燿，Codex 接受，依其提議改成「EP54 ④ 的 2 筆只作試算，不併入正式成績。」再 render exit 0，實看縮圖無截字。這是採用 Claude 具體修辭反證，不代替它簽新 SHA。

最後落檔 HTML SHA：`af8a9f6500c8e79af1dac23a41409d1530e2721f77d9ebea69f2249d7923035a`；原 frozen SHA 仍未變。雙方一致結論：修復預覽可看，正式發布不通過。不宣稱10/10或已全數完成。

## 額外回歸結果（未冒稱全綠）

### 本組四張圖卡修復完成（2026-09-19，最後驗收）

Claude 最終原文已落 `reviews/card-rebaseline-claude-final-20260919.md`，實看修正後卡④原圖與縮圖，獨立實算前三張未变、日期與六檔契約一致；同PATH實算subject與Codex一致，雙方對423bcaf4fec1de68bac4e8a112020374b64becce124836ccf392eec72c33c9c9簽PASS。Claude完成正常rebaseline record後，Codex再次唯讀重跑確認：

```text
check-card-source-alignment ep56: PASS（7份資料源、3份HTML、renderer、12張像素一致）
check-card-process ep56: PASS
check-visual-signoff ep56: PASS（12張當版指紋一致）
check-forecast-contracts ep56: PASS（本組6檔）
check-biaotai-card-disclosure ep56: PASS
```

本組可交付成品為 `下週族群風向/EP56-下週族群風向.html` 與同夾四張PNG、caption.md。原8檔保留封存；六檔snapshot尚未實際社群發布（published_at=null）。本組修復完成不代表整集錄後音檔／Notion／其他release-preflight全部完成，也不代表漏交的研究Q1已補成成功選股；研究程序狀態仍為MISSED_ISSUANCE，未造假。

### Claude 最後反證 A/C 已修（2026-09-19）

實際讀取 `.tmp/ep56-card-repair/release-final-claude.md` 後接受兩點：HTML 缺 `data-issued-at` 使 freeze 錯拿觀察窗起點9/21當發卡日；EP54已確認發布後，Q4歷史揭露不得再以未確認為由刪除。已補真實9/19與ledger一致的「④ 歷史18筆：11中、1平手、6失準」，重出四圖、--force重封尚未發布snapshot，未改既有selection-validation決策。`published_at`仍null，不冒稱已上架。

實跑：check-card-qa PASS；check-forecast-contracts PASS；check-biaotai-card-disclosure PASS；check-research-mainline-strategy PASS；check-visual-signoff PASS；check-card-process PASS。額外回歸 `node --test tools/lib/hybrid-quadrant-selection.test.mjs tools/friday-selection-authority.test.mjs tools/freeze-published-calls.test.mjs tools/lib/biaotai-formal-provenance.test.mjs`：tests145/pass145/fail0/exit0。

另一Claude的subject不符反證部分接受、部分反駁：不能簽不一致的subject是對的；但4b1e8004確實是本機工具當場输出，不能推定是未重算。另一執行環境缺ffmpeg/fc-scan、可能產生不同decoder指紋；本輪明確要求PATH含/opt/homebrew/bin，修正後以實算423bcaf4fec1de68bac4e8a112020374b64becce124836ccf392eec72c33c9c9重簽。收據尚待實際雙方匹配後落地，不採舊PASS。

### 本人確認 EP56 未發布後的正式修正（2026-09-19）

本人原話：「還沒發佈啊，不然幹嘛叫你改好」。已單獨存發布確認檔。據此保留原八檔 `reviews/card-repair-original-20260919/frozen-calls.json`（SHA `e6bd4669b0ed262cf7166b7731e29c7f968df6c60868ef6ba8a50e96c815eec0`），修正未發布的 frozen-calls 為 Q2–Q4 六檔。Q1 正式狀態仍 MISSED_ISSUANCE，不補造研究選股或 CASH。

修正後 frozen SHA `e8115451035e6cdc79bf1257ef6f38ad75438b9024ea80a0384b2600682764af`；forecast-contracts SHA `3aefcc0e4d426ab9bfb8f7247a3b4ef3c5571beb727f96ebbfc09c27d8ba756a`。發行／封存時間使用真實當下，沒有倒填星期五。移除 HTML 不必要的 data-q1-state 屬性以符合既有四格解析器，不改像素或放寬解析器。重新出圖後依正常 freeze-published-calls 入口產生六檔公開用快照與 selection-validation issuance；published_at 仍 null，尚未代為上架。

實跑輸出：check-card-qa 三組全 PASS（exit 0）；check-forecast-contracts PASS（6檔同序，2026-09-21→2026-09-24）；check-research-mainline-strategy PASS；check-visual-signoff 12張全PASS；check-card-process PASS；selection-validation --check PASS DO_NOT_PROMOTE（未累積策略績效，非研究驗證成功）。audience brief 中舊八檔及9/25交易日同步修正，不再讓下次製卡讀到矛盾指令。其餘兩組的scope內容未改，只更新shared brief SHA，不代簽新成品。

最後來源收據採 renderer/font rebaseline 正規路徑，須雙方對 subject `4b1e80040c945161c7629d8b9474a8fc6229d1216b905f4dbd9cf8ff16dc15bc` 分別簽核；未刪舊receipt、未繞過 gate。

### 最新進度：EP54 本人確認已發布，EP56 發布事實仍待確認

本人直接回答 EP54「有，已發布」，已存 `ep56/publication-confirmations/ep54-owner-20260919.json`，不冒稱平台讀回，不補造網址或發布時間。卡②現已恢復五檔完整開獎：0 大中、1 中、1 失準、3 平手；原 EP54 原件不改。四張修正版已重出，Q1 不放 scanner 舊名單，Q2–Q4 保留六檔；休市日不當交易日。

本輪依原 policy v1、以真實時間記錄 EP56 `MISSED_ISSUANCE`，不是 STOCK/CASH 補發：`settled_at=2026-09-19T09:17:35.286Z`，無 issuance、無價格窗、無報酬。`node tools/check-research-mainline-strategy.mjs ep56` PASS。Claude 已完成 process settlement 的 hybrid／gate 接線覆核；gate 必須回讀 index 與 settlement，不能只信 card-data。

實跑 `node --test tools/record-research-mainline-missed.test.mjs tools/run-podcast-card-job.test.mjs tools/friday-selection-authority.test.mjs`：tests 47 / pass 47 / fail 0 / exit 0。新的 snapshot 同時綁本人發布確認檔，確認來源變更即失效舊審核。

實際 EP56 card QA 仍為 exit 1：唯一剩餘錯誤是卡④六檔與原 frozen 八檔不一致。這條未放寬。正在向本人確認 EP56 錯誤版是否已發布：未發布才可保留修前副本後正式更正；已發布則必須保留公開原名單，另出更正版，不能直接抹去承諾。缺發布紀錄不等於未發布。

再次實算，原 frozen、已錄口播稿與標題 SHA 仍分別為 `e6bd4669b0ed262cf7166b7731e29c7f968df6c60868ef6ba8a50e96c815eec0`、`109716a6120a7bf8ab20e0e4e0c6ab9e22bfe9d745421ad409afbeff9f2d6465`、`98ab7ead6b7b174f3173aa806a1d5e1d4d0a673a97f73adcf7702037c19bb4d9`。Claude 最終實圖與 producer 覆核仍在進行，未代簽 ACCEPT；本段不宣稱正式圖卡已完成。

### 使用者要求完成後的持續修復（2026-09-19）

不再把上面的「預覽 ACCEPT」當成使用者可用的交付。公開卡的未發行、試算、待核對文字仍屬內部缺件外漏，尚未完成。已另呼叫實際 Claude CLI 重新核對 Q1 研究結論及真實週末補發的契約界線，不自動把奇鋐觀察候選升格，不倒填週五日期。

圖卡 worker 的 `cardSourceSnapshot` 原只綁研究入口，漏綁正式選股及開獎原件。本輪已補入 research issuance、策略 index／policy、finalized scanner、frozen roster、definition／population／verdict／adjudication，以及 definition 指向的前集 published 與 forecast 原件；規範 `card-format-system.md` 也納入。任一原件變動，或缺件變成存在，舊審核不得沿用。口播稿仍不是圖卡相依輸入。

實跑：`node --test tools/run-podcast-card-job.test.mjs tools/friday-selection-authority.test.mjs`，exit 0，tests 35 / pass 35 / fail 0。新增測試涵蓋 missing-to-present issuance 與 prior published 原件改動。

實跑：`node --test --test-name-pattern='EP56|retired|研究|authority' tools/check-card-qa-population.test.mjs`，exit 0，tests 2 / pass 2 / fail 0，包含真正瀏覽器執行的 EP56 舊 Q1 缺研究 issuance 負例。

本段是工程接線驗證，**不是四張成品完成或全部測試通過**。本次驗證時 recorded script 與 frozen calls SHA 均與前段保護基準一致。

Claude 補查的交易日曆由 Codex 再向證交所官方表核對：2026-09-25(Fri) 中秋節休市，2026-09-28(Mon) 教師節休市。因此下週實際交易窗為 2026-09-21(Mon) 至 2026-09-24(Thu)。原卡週曆可以涵蓋星期五，但不可把 9/25 說成交易日或收盤結算日。來源：https://www.twse.com.tw/holidaySchedule/holidaySchedule?response=html 。不更動既有 frozen calls 的日期。

`node --test tools/check-card-qa-population.test.mjs tools/friday-selection-authority.test.mjs` 完整組合 exit 1。EP50 多個既有正例遇到字型完整性不符，例如 expected `PingFangTC-Regular,PingFangTC-Semibold,STSongti-TC-Regular`，actual `PingFangTC-Regular,PingFangTC-Semibold`；另有長測項失敗。未放寬字型斷言，未把整組測試報為通過。本次新 authority 六項及實際 EP56 缺件負例已單獨通過；完整回歸的環境／字型問題仍須另行釐清。
