# EP65 D 正式候選／Notion控制面交件

本地可執行安全控制面已交付；**正式完整流程未驗收**。17項D測試＋1項真B importer→D CLI合成接線＋13項既有Notion回歸均green（31項）。本輪未部署、開PR、叫模型、選稿或寫正式／Notion。

## 實作與對接

- `podcast/tools/ep65-flow.mjs`：真包SHA／Skill ZIP pin、A正常author收件、B importer exact bytes及submission原文、各0/1版immutable快照、隔離真gate與收據、CAS/nonce/持久idempotency、Notion計畫與未來受控operator。
- `ep65-flow-adapter.mjs`：C固定stdin/stdout façade；P2先驗SSO/Origin/CSRF/human intent，固定child env `EP65_FLOW_TRUSTED_BRIDGE=1`。CLI不冒稱身份認證。C nonce已對齊expectedRevision/purpose:selection；不信前端PASS。
- A原 `ep65-frozen-export/v1`／FROZEN_EXACT_EXPORT／sources/已接，原manifest SHA不normalize換包；校驗native exporter/transport/shared/checks與逐檔bytes。B實際 `jcv-ep65-app-intake/1` subject算法已真接線，修正submission保留排序、subject files排序差異；app provenance仍只是宣告，未聲稱真app起稿。
- A只讀正常author lane當版SELF_REVIEWED_DRAFT、原output/brief SHA與現有staged checker，未到當日或缺原件不造A、不取guard、不叫author。
- `gate`同跑現有style與完整recording-ready；候選稿、包來源、sandbox資料樹、工具程式樹、console/exit/時間皆釘SHA。不能匯入外來PASS；改稿/改來源/改code舊PASS失效。
- Notion仍用既有P3 `syncRecordingNotion`，候選另需本人指定DB、標草稿。正式同步需A/B真gate＋本人selection＋既有受控consumer已exact採用所選canonical，取得production-tick lock後重跑正式root gate，才可同步/完整讀回；D不替consumer升格B、不覆寫作者手改。writer預設null，還需host/維護窗配置，這輪未呼叫。
- 用法：`podcast/tools/ep65-flow-README.md`；跨線wire：`ep65-d-contract.md`。只改新ep65-flow*及D報告／收據，未改B importer/Skill、C P2或任何既有producer。

## Red／green與真證據

- `ep65-d-red.txt`：實作前ERR_MODULE_NOT_FOUND，exit1。
- `ep65-d-red-native-contract.txt`：A真schema及真checker大檔限制回歸red；之後適配A、工具雜湊限程式依賴範圍；並行修改checker時正確DRIFT阻擋，未放寬gate。
- `ep65-d-red-b-integration.txt`：真B producer回件→D消費，因submission/files排序差異exit1；修正後 `ep65-d-b-integration-green.txt` 1 test OK，四原文exact match、B/D subject完全一致，只是合成fixture。
- `ep65-d-green.txt`：17/17；含錯包/錯集/修訂上限/原文漂移/假actor/假gate/nonce過期及單次/未配置backend/保留既有鎖/已錄保護/Notion缺件阻擋。
- `ep65-d-real-checker-fixture/`：真正style及check-recording-ready的原始console、run時間/exit/checker/log SHA與subject收據。使用合成缺研究fixture，錄前gate正確BLOCKED，**不是EP65內容PASS**。
- `ep65-d-notion-regression-green.txt`：既有writer13/13，只用其mock fixture，未連Notion。
- `ep65-d-local-status.json`：真開發root唯讀status回FROZEN_PACKAGE_NOT_INITIALIZED/A_MISSING/B_MISSING；registry前後SHA相同33d91141d65bbcd0a39cd512e49c9b79b433dd2634fd3a9d87fa5cab1e42008e，沒有建立flow production state。
- 環境開工核physical P3/jcv-code-dev、revision67 PASS；後續A報告記錄共享升68及正式native缺件，本線未作VM／正式環境操作。結構查證僅source fallback，無graph proof。

## 真缺件與下一步

1. A真正式資料目前WAITING_SOURCE，EP65未登錄，兩brief／source-freeze／方法manifest／研究包缺席（見ep65-a-report.md native收據）。正常author A、本人Claude app B均未收到；不拿fixture冒充。
2. 真當版雙審／兩份完整錄前PASS、本人手機nonce選稿均無。nonce單元與B/D接線不證明實際手機完成。
3. 手機metadata、選股及render受控producer未接，這些operation明確503；改稿仍須回原author/importer的唯一revision1。card/release profile未接亦503。C已讀此界線；不代改canonical選股。
4. 正式B採用consumer／真sandbox支持檔與語意審查需主責接妥，D不把legacy author policy或缺支持檔繞過。正式Notion同步前必先走既有受控採用且真root gate過；缺即阻擋。
5. 本人候選區DB、正式writer啟用、維護窗尚未提供/啟用；候選Notion與正式同步正向live未測。候選同頁人工修訂一律保留；版本變更生成獨立版本候選供比對。
6. 主責整合可獨立提交清單，完成跨模型review/CI，再排部署時段，避codex-cards-r6/codex-binding-drift。到真凍結資料齊再沿README接入，沒有重置輪次或補造審核捷徑。

可獨立提交：`podcast/tools/ep65-flow.mjs`、`ep65-flow-adapter.mjs`、`ep65-flow.test.mjs`、`ep65-flow-integration.test.py`、`ep65-flow-README.md`。B/D integration test使用B交付的test fixture helper與真receive，整合時須連同B自身交付；不改B檔。D文件/收據按主責既有版控政策處理，精確SHA清單見ep65-d-files.json。

交件時間：2026-10-18(Sun) 01:35:37 +0800。
