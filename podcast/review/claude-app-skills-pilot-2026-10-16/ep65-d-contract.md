# D → A/B/C 實作契約 v1

工具已落在 P3 canonical `podcast/tools/ep65-flow.mjs`、`ep65-flow-adapter.mjs`（僅新檔；主責整合到ep65-flow worktree）。`--root`一律指 **podcast/**，不是repo頂層。持久狀態僅 `ROOT/data/ep65-flow/`，不改其他producer/consumer。

## A 同包資料
`init --root ROOT --package-directory DIR --package-sha SHA --skill-sha SKILL_ZIP_SHA` 使用A正式凍結manifest原bytes SHA，與B同值。package manifest要求 `episode:ep65,air_date:2026-10-21,status:FROZEN,consumable:true,gaps:[],files:[{path,bytes,sha256}]`；不接受preview替代。請A讓files中兩份author brief有 `source.path` 或 `canonical_path` 相對ROOT，供capture比對 `author.source_sha256`。Skill ZIP hash用manifest `skill_zip_sha256` 或 `skill.sha256`。沒有已凍結未來資料就如實缺件。

## B importer
直接 `register --root ROOT --candidate /absolute/immutable-generation/manifest.json`；已對齊 `jcv-ep65-app-intake/1`，重算B的sorted-JSON末尾換行subject，三原文exact bytes快照，revision0/1與parent嚴驗。保留provenance宣告，不冒充真app查證。A只可走 `capture-author --root ROOT --revision 0|1`，不收假A manifest。

## C 手機adapter
`node /absolute/podcast/tools/ep65-flow-adapter.mjs --root /absolute/podcast`，stdin/stdout各一JSON。request/response對齊C v1；snapshot在未init時也回明確缺件。
**固定後端child env需設 `EP65_FLOW_TRUSTED_BRIDGE=1`，只能P2既有SSO/Origin/CSRF都驗過後設定；client/body不能設定。** 這是可信本機程序界線，CLI不是人類身份驗證。`actor`由P2server產生字串，不信body自報本人；未設env的mutation回503。請C在adapter spawn固定env加此項，勿由HTTP傳入。

已接 `snapshot/run_checks/propose_selection/confirm_selection`，CAS用candidate revision+完整subject/package SHA。nonce五分鐘、單次消耗、綁actor/當版gate，持久idempotency。選稿須A/B同包且**兩份當版真gate PASS**。只留OWNER_SELECTED_NOT_SYNCED；不自動Notion/正式稿/錄音標記。
未接 `revise_metadata/propose_editorial_choice/confirm_editorial_choice/render_card` **503**。原因：沒有已授權author修稿/選股producer/render backend接線，不能把手機JSON直接寫canonical；改稿需經各自原author/importer revision1交回，重跑gate。

## 真gate與Notion operator
init可加 `--operator-config FILE`：`{gateRoots:{A:ROOT/data/ep65-flow/sandboxes/A,B:...},writer:null}`。sandboxes由主責明確備好現有錄音gate所需研究/來源/真審稿原件；D不造補件。`gate --root ROOT --arm A|B` 真執行現有style及完整recording-ready；sandbox稿件必須exact match候選，原料/整樹/checker-tree/console receipts全部釘SHA，不能外部提交PASS。gate未接回503；真checker紅回422。

`notion-plan --target candidates|selected`只列計畫，`notion-sync`留給未來正式operator。需init時明配writer `{enabled:true,hostname:正式host,candidateDatabaseId:本人指定候選區DB}`，並傳 `--maintenance-reference 真維護窗編號`；沒有部署/排窗/本人候選區ID不得執行。候選頁用既有 `syncRecordingNotion`，標草稿；正式頁必須兩真gate+本人selection，沿既有程式/production-tick lock/完整readback，不覆寫本人現存頁、不改canonical稿。writer仍未啟用，本輪零外部寫入。

## v2 對齊 A真輸出／C nonce wire（實作已更新）

A真 `ep65-frozen-export/v1` 已支援：`FROZEN_EXACT_EXPORT`、air_date帶(Wed)、`sources/<path>`；逐檔驗原bytes，native sourceIdentity/shared/transport/exporter/checks都驗，絕不normalize/re-hash另一個package。A根診斷檔可保留，只有sources內必須exact inventory。WAITING_SOURCE依舊拒絕。
init現在明需 `--skill-sha`；A原包不含Skill時由主責另pin B真ZIP，package SHA原樣不動。capture用config.skillSha，兩brief按A files.path核對author原SHA。
C selection proposal subject現已用 `expectedRevision`、`purpose:'selection'`，保留`gateReceiptSha/peerSubjectSha`；payloadSha釘這份exact subject，不做事後normalization。
本輪17項本地tests已green，包括A schema/原SHA接收、真check-recording-ready紅燈console/receipt、nonce純單元驗證；沒有真內容gate PASS、本人按鍵或Notion寫入。

## 正式同步邊界補充
`notion-sync selected`不自行promotion，必先由既有受控consumer將所選版本exact採用到formal canonical；D在production lock內重驗canonical bytes並真跑正式root recording-ready，未過不開Notion client。writer預設null，這輪零外部寫入。metadata/選股/render仍503，C/main需把未接項目清楚顯示。
