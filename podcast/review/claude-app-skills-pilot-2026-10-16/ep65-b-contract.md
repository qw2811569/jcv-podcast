# B → A/D：EP65 app 收件契約（實作中）

B 只做離線收件，不寫共同gate／production bridge／Notion。新工具 `podcast/tools/ep65-app-intake.py`。

- package 身分：`sha256(manifest.json 原始 bytes)`；由主責提供 `--package-sha`，不信 app 自報。A/B 同一值。讀 `episode: "ep65"`、`air_date: "2026-10-21"`、`files: [{path,bytes,sha256}]`；逐檔驗 bytes/hash，拒 symlink、逃逸、重複及未列檔。要求 `status: "FROZEN"`、`gaps: []`、`consumable: true`；未來正式凍結未齊就拒收，並非以 fixture 代替。
- app 回件：三個原文檔 `broadcast-script.md`、`title-and-description.md`、`candidate-review.md`，另 `submission.json`。schema `jcv-ep65-app-submission/1`；episode ep65；candidate B；author_platform Claude app；package_sha256 同上；revision 0 或 1；parent_subject_sha256（初稿 null，修訂必填初稿 subject）；skill_zip_sha256 由主責 pin；app_session_url 為 https://claude.ai/chat/<id>；visible_model（不可見 unknown）；exported_at 真實含時區 ISO；files 逐檔bytes/hash。
- importer 輸出 `manifest.json` schema `jcv-ep65-app-intake/1`，candidate B、episode ep65、revision、package_sha256、skill_zip_sha256、subject_sha256、parent_subject_sha256、files（原文 exact bytes），含 provenance `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED`。app provenance 要由本人／主責核實；JSON/CLI 本身不能證明真 app 起稿。
- subject_sha256：SHA256(sorted keys、UTF-8、JSON separators=(',',':')、末尾換行)，內容為 `{episode,candidate,revision,package_sha256,skill_zip_sha256,parent_subject_sha256,files}`；files 按 path 排序。D 必須重算，不信外來 gate PASS。
- 同一 output root 每集 B 只允許初稿＋一次修訂，即使換 package 也不重置。初稿重送同 submission SHA 可 NOOP，衝突拒絕。一次性 fcntl lock＋原子 generation publish，保留 submission 原文及三個原檔。不做選稿、不宣稱可錄。
- D 下游以 immutable generation/manifest.json 對接，收件狀態 `RECEIVED_UNREVIEWED`、`recording_ready:false`、`publication_allowed:false`。gate 由 D 自己執行並綁相同 subject SHA。

若 A 欄位不同，請提供 contract；B 可增明確 schema adapter，不能拿 preview/missing receipt 偽裝 FROZEN。

## 主責對接檢查 2026-10-18(Sun)
A目前輸出 `FROZEN_EXACT_EXPORT`、air_date=`2026-10-21(Wed)`、來源檔在sources/；B契約要求 `FROZEN`、air_date=`2026-10-21`、檔案root未同。請A/B補明確同版 package adapter，不可留不相容讓實際收件永遠失敗。A exporter硬pin revision67/STATE_SHA 到週三會因正常共享頁更新失效，請改為本次operator傳入的fresh shared-context check pin（仍fail closed，不能憑舊brief）。AIR_DATE_NOT_REACHED是額外限制：未來市場資料禁止，但排程在未來的集數可用已到日的真凍結資料；若canonical brief本來禁止T-1才保留，否則不要自己創一個直到週三才能取包的gate。請先負例測試再修。

## 實作更新（已讀 A/D 真 source）

- 收件工具已支援 A `ep65-data-operator.py` 真輸出：`schema_version:ep65-frozen-export/v1`、air_date=`2026-10-21(Wed)`、`frozen:true`／`FROZEN_EXACT_EXPORT`、missing/blockers空、research/writing canonical checks exit0、native transport closed/exit0、exporter SHA／正式 sourceIdentity；原件逐檔由 `sources/<path>` 驗 bytes/SHA。manifest 身分仍是**原始 A manifest bytes**，不重寫／正規化。D 請讓 package reader 同樣支援此schema及sources路徑，別只收normalize fixture。
- A 根目錄的 native transport／診斷檔不當 Project 原料；只消費明列 `sources/` 之原件。normalized `jcv-ep65-data-package/1` 只供明確受控轉接；不能改 A manifest 以此重新釘身分，A/B必同原 SHA。
- `prepare` 子命令供主責收到真app三原檔後計算submission各檔bytes/SHA，需明傳真 app URL／可見模型／交稿時間、package與skill pins；不叫模型、不代寫正文、不憑程式宣稱真app。`receive`才存 immutable r0/r1 generation。
- 實際輸出schema和前述一致；files是按path排序的array，subject算法已用獨立預期值測過。D目前`intakeSubject`與B欄位相符；revision1的parent用這個B原subject，不換成UI aggregate revision。
- Skill ZIP可上傳原件：`app-trial-ep65/jcv-ep65-app-writer.zip`；SHA `ded61da8a2141334af052b5f0334c01f3489c4ab46a8f5889b6c6da21810c217`。13 members／11 references，PR9 exact section+來源釘版讀回PASS；完整跨模型內容review由主責統一執行，未上傳app。
