# Desktop-A：持久單writer＋原producer凍結交接＋future準備

owner：本次具名Codex Cloud作者；Root派工與驗收，Pi原件覆核，Claude只關鍵方案/差分。你不是唯一作業者，不覆其他owner修改、不另開模型/Cloud/子作者。這是新desktop跨介面整合，舊M/X/Core等票cap與負件不變，不能重開舊票。

## 基底／依賴

唯一accepted base `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；只在Root已push並native讀回的本票seed工作。先完整讀同seed `shared-desktop-contract.md`，其精確exports/schema/state/time是本票Done，不自己換API。若Root seed沒有完整契約／列明依賴，停止交具體缺件。M/X R1未接受source只讀參照，不整檔套用。

產品改動恰以下（前綴`podcast/tools/`）：

- 新`lib/podcast-native-writer.mjs`與`.test.mjs`。
- `run-podcast-author-job.mjs`與`.test.mjs`。
- `run-cowork-handoff.mjs`與`.test.mjs`。
- `lib/podcast-source-freeze.mjs`與`.test.mjs`。
- `lib/podcast-author-policy.mjs`；新增`lib/podcast-author-policy.test.mjs`。
- `podcast-friday-author-trigger.sh`；shell行為驗證放author-job原test與new helper test，不改其他scheduler。
- `lib/podcast-web-session.mjs`與`.test.mjs`：僅future-prepare唯讀inspect/export/packet mode時間與來源證明hunks；raw3/lineage/cutover留B。

證據限 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-a/`，只放commands/pins/完整streams/receipts/final，不複製產品整樹。其他產品/manifest/lockfile/workflow、external checkout、registry、本人持倉、已錄/已發布、既有authority/provision、原鎖與歷史證據全唯讀。不裝套件、不建完整工作樹、不搬憑證、不執行外部provider或paid模型。

## 實作範圍

1. 依共用契約交所有新helper public API與closed schema，先真request durable PREPARING owner，再原準備/freeze/完整packet，SOURCE_FROZEN→GRANTED→原生實啟前STARTED。先writer ownership後準備，packet未生不能循環要求先packet grant。狀態跨controller exit保留；request重送同ref，不認caller自製ref或booleans。
2. 原worker.lock同persistent inode集中到helper。trigger原外層flock與JS雙鎖不得自我BUSY；direct author、trigger、resume全部先同mutex與persistent owner核對。原author功能及resume authority單次消耗保持，busy零模型／零授權消耗；不持production tick lock等待native。
3. 正常主筆政策顯式接本人已選native route：`podcastAuthorRole`保原enum相容性，加入可測route判斷，2026-10-28起新Wed/Fri製稿選native；原日期前行為保留。guard由正常policy允合法consumer；不以actor override冒接線。native subject完成後local不能再買第二份稿；換session/請求不重置原固定cap。
4. 新prepare只走原producer public plan/checker/freeze，真per-E guard短持，釋自己guard後export/read；原producer無法合法準備時回真WAITING，不私造brief/research/freeze或弱化closure/金融/產業圖門。native mode不啟`launch-claude.sh`，不執行完整author job再稱只供料。
5. freeze新來源明記真producer provenance；舊`created_by:claude-code-author`與合法既有freeze仍驗原bytes，不重寫／「修」歷史。新receipt需保存本request、mode、observed_at及air_date關係，不能把caller直呼標成本機主筆已做。
6. future public模式依共用契約，只準備實際已可得資料／方法及隔離候選；不可讓normal同日gate放寬，不改now。future時不進inbox/canonical/Notion/通知。packet完整集合及原required source bytes仍經原checker真驗，不能只拷manifest或boolean。當日normal全部原門保原。

## 必須成立的正例與反例

正例至少逐件真public呼叫：

- 真now所對未來合法active fixture、真原checker/producer/freeze→原packet完整readback→GRANTED→STARTED；另驗未STARTED時的合法owner取消與下一request取得。fixture與真正provider分帳，不能叫native E2E。`completeNativeWriter`須實作真lineage驗回，無合法receipt保拒絕；其同raw3完成→COMPLETED正例是B接上future candidate lineage後的整合Done，A不得假造receipt／改raw3繞過依賴，也不得宣稱complete已獨立正常驗收。
- request同內容/key重排重送同owner；prepare/grant同packet重送不重寫freeze、不重開writer。normal legacy入口仍過原套件。
- 兩獨立OS程序跨集競爭及local trigger/native競爭，唯一owner，loser busy model_counter=0；原inode同一、退出仍不unlink。
- controller在PREPARING、GRANTED、STARTED退出後read/resume維持原owner；STARTED永不因PID不存在而自釋；same native run接續不重啟provider。

反例：相對/alias root、wrongtype/duplicate/unknown fields、偽ref、同ID不同body、不同packet/run、foreign cancel、future來源日期冒當日、已錄/guard busy、checker真拒絕、source驗後換bytes、ancestor symlink交換、partial event/active、cleanup覆primary、取消後重買r0/r1，逐件具名typed/WAITING/BUSY且下一實際效果delta0。lock／mutex busy不留第二owner。

沿M原報告檢核而非冒已修：sourceEffect不能是任意callback；freeze critical不可轉AuthorJobError後刪別人freeze；spawn bookkeeping拋錯需先保child並cleanup，onSpawn不得nested leaf；prepare source/root、typed cause/cleanup與原gate不弱化。若本票沒有合法private K handle，明確保calendar相關門held，不能用本helper冒替calendar authority。

## 命令／預算／封版

最多4個dev驗證命令，作者開始先列實際argv；只用node/python既有依賴。每個shell/node/python實際測試執行算一命令，不用迴圈/自建driver藏多輪；read/靜態查核不算測試。任何命令缺raw照UNKNOWN，不填零。測試可先紅後修但總dev不超4；不得新增付費模型。

freeze執行版後只一次focused完整命令（原順序，不filter/skip，使用native Node24或實際可得版本誠實分帳）：

```bash
node --test --test-concurrency=1 podcast/tools/lib/podcast-native-writer.test.mjs podcast/tools/lib/podcast-author-policy.test.mjs podcast/tools/run-podcast-author-job.test.mjs podcast/tools/run-cowork-handoff.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/lib/podcast-web-session.test.mjs
```

final前後source/test/完整executed import closure SHA保存；每run保存argv、PID、UTC始末、原stdout/stderr/footer/exit及children cleanup，source版本與該run不能只用after hash補造before。final第一RED即停，0封後改版重跑、0自動新Cloud；把根因和新方案交Root三方裁定。原Pi1次由Root回收完整diff/native後發，不由作者呼叫。

## Done／拒收／rollback

交完整diff、全部新增API/參數/回值doc、state/packet schema、每個public正例/負例receipt路徑、所有run ledger；只把當版真raw的focused通過列窄接受，不能代真provider／週三normal／正式門。Root與Pi核完才採，B以該exact版本接。

拒收：只有拒絕測試、prep永遠WAITING卻叫正常接通、借checker/actor/clock注入、無完整真public正例、遺留child、owner按age/PID搶占、packet grant循環、弱化legacy gate/錯改其他owner、少closure/raw或final非零。不要以focused footer替代normal證據。

rollback=不採本候選；不部署、不碰舊runtime、原lock/authority/lineage及r0/r1/負件全部保留。若作者測試曾造自身fixture，先核child已退出再只退休自己有原件的fixture；保錯誤現場與還原資料，不清Root或其他owner副本。
