# EP65 雙候選 operator

`--root` 是本 repo 的 `podcast/`。本線提供候選編修、本人focus、原renderer預覽、真gate、選稿與受控採用；writer/consumer預設關閉。這是開發交件，不代表真EP65包、雙稿、手機本人確認、Notion或正式可錄。

完整預備/時序/採用指令見`podcast/review/claude-app-skills-pilot-2026-10-16/ep65-d3-authorA-operations.md`。先用`prearm`在T−1記本人比較意圖；不造package/config，不啟author。正常delivery在錄完保護後攔到意圖即WAITING_EP65_COMPARISON，`--check`純讀；其他集與無意圖原路不變。真包初始化後只capture正常author A的同版原件，重送冪等。

1. 真資料齊備，由A既有唯讀operator取得完整native run；`WAITING_SOURCE`不可初始化。D每次init/load/gate呼叫同repo `ep65-package-proof.py --root RUN --expected-sha 原manifest_SHA`，不執行exporter、不重包。缺helper/sidecar/來源/方法/hash拒絕；沒有legacy自證捷徑。
2. `init --root ROOT --package-directory RUN --package-sha SHA --skill-sha SKILL_ZIP_SHA --operator-config CONFIG.json`。config僅`gateRoots`、`writer`、`consumer`；gateRoots固定ROOT/data/ep65-flow/sandboxes/A及B，其他兩項預設null。相同root不能換包重置額度/nonce。
3. `capture-author --revision 0`嚴驗正常author最新收據、current staged、自審、兩份同包brief；接受正常SELF_REVIEWED_DRAFT及NOOP_SELF_REVIEWED_DRAFT，但仍走真staged inspector及逐output SHA。以source_sha256＋output釘穩定author version，每次latest原bytes封存author-receipts，metadata更新不改原A subject。B由既有`ep65-app-intake.py`產三原件及submission，再`register --candidate MANIFEST`；保留來源與exact bytes，不收假A。
4. `prepare-workspace --arm A|B`只複製凍結原料與當版候選，不造review PASS；未知workspace手改保留拒覆蓋。`gate --arm A|B`跑原style及完整checkRecordingReady，含雙審/voice/市場；兩稿都必須當版PASS，不能由外部送入PASS JSON。缺研究或真互審仍BLOCKED。

手機固定adapter stdin/stdout v1沿C契約；P2先驗SSO/Origin/CSRF，server固定env `EP65_FLOW_TRUSTED_BRIDGE=1`及可信actor。CLI不是身份認證，client不能指定actor/env/script/root。input上限1MiB；stdin按Buffer計數，完整concat後一次UTF8解碼；拒非法UTF8，避免中文字跨chunk損毀。snapshot與取圖output上限由P2設9MiB。

- `revise_draft`/`revise_metadata`：全文512KiB、標題1000chars、自審8000chars，各臂只r0→r1一次；同包/parent subject綁定，前版全文保留。snapshot回exact draft/selfReview/previousDraft，diff以線性共同前後綴消去保留尾段變更；超64KiB才明示省略中間差異；未截斷全文，不把本人編修說明當模型自審PASS。
- `propose_editorial_choice`/`confirm_editorial_choice`：保留beforeSymbols/afterSymbols/reason/ownerText，五分鐘、actor/subject/payload綁定單次nonce，確認才記本人focus。allowlist是凍結sector-board原卡可顯示行；保留排名、原方法及原數字，focus不是重算名次。decision/context另換subject，不重置全文一次額度。
- `render_card`：支援 `sector-board` 與 `weekly-scorecard`。族群榜使用既有 gen-sector-card在隔離runtime跑原驗證/Chrome；再對選定原行加focus框，保留所有原行/數字/順序，出1080原圖及240縮圖。標PREVIEW_UNREVIEWED，正式card/release QA仍未通過；對帳單只讀凍結包的 `weekly-scorecard-2026-10-20-data.json`，更正決議也只認凍結包的 exact 路徑／大小／SHA；包內未宣告時 sandbox 不得多出同名檔。使用既有 gen-weekly-scorecard 及原 QA，將原 JPG 轉為 1080×1920 PNG 與 240×427 縮圖，原碼／字型 pins 留 projection receipt。每次重出會把當版已有的系列一起重新產圖並綁同一父版本；全部成功才提交，未知系列仍拒絕。這是本機預覽接線，尚未驗真 EP65、手機或正式圖卡。
- `card_artifact`：只收candidateId/cardId/size/contentSha；依candidate manifest之preview receipt驗SHA/bytes與PNG，只讀本線allowlisted路徑，max6MiB。舊subject、任意路徑、損毀原圖拒絕。
- 所有編修、本人focus或重出卡都使舊gate/nonce/選稿失效；兩稿仍須同包真gate。`propose_selection`/`confirm_selection`沿本人兩鍵，模型不得代按。

只在operator明配consumer `{enabled:true,hostname:EXACT_HOST,autoAdopt:true,maintenanceReference:REAL_REFERENCE}` 時，選稿提案加adoptionPlanSha釘完整preSHA及inventory；本人確認後接真adoptDelivery，在flow lock＋production lock＋Cowork guard下採用canonical/staged/雙審原件，保存backup與plan/receipt。正式root再跑同一完整錄音gate；紅就回退。回退前整組驗所有backup與當前SHA，不覆蓋後續本人修改；恢復失敗保留guard，不偷刪他人鎖。亦有adoption-plan/adopt-selection/rollback-adoption受控CLI；未配回NOT_ADOPTED，不當作完成。

Notion只走既有syncRecordingNotion。候選DB由本人指定且不得等於正式DB，候選標題`候選稿B｜EP65 r0 草稿｜…`避免污染正式EP.65搜尋。正式同步需當版雙gate、本人選稿、canonical exact及root完整gate，啟用consumer時另驗當版採用receipt；既有本人手改頁不覆寫。writer還須enabled/hostname/真maintenance-reference，憑證留既有本機入口；本輪沒有外部寫入。

容量沿D2：source256檔/單檔16MiB/總128MiB、manifest4MiB；sandbox512MiB、checker128MiB、各4096檔/8192entries/depth32，先stat再讀。固定render字型在獨立runtime，每檔32MiB，未放進source或gate workspace，不提高來源gate上限。proof/native/transport/source-manifest/exporter/template/helper原SHA保留，receipt scope只是operator-pinned integrity，不是遠端簽章或內容ACCEPT。

驗證：`node --test podcast/tools/ep65-flow.test.mjs podcast/tools/ep65-candidate-consumer.test.mjs`；真B/D CLI合成接線：`PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/ep65-flow-integration.test.py`。交易正向測試有明示gate替身；另有真完整gate負例及真renderer/adapter全鏈，均非native EP65。真EP63容量驗證需明配EP65_FLOW_REAL_EP63_ROOT，未設明列skip。EP65_FLOW_TEST_EVIDENCE_DIR可存console/PNG與scope receipt。


R7 author 原 r0 重讀：`capture-author --revision 0` 先驗當前 staged/brief/output 與原 author receipt。已註冊的原 capture manifest/三檔必須 exact；context 鏈只能從該 revision 的 history subject 回溯到同一不可變原件。手機 r1 後仍只回讀原 r0，不覆寫 current、卡片預覽、checks、selection、history 或修稿額度；相同 subject 仍沿原 `EXACT_NOOP`。不放行改過的原件、symlink、未知祖先或失敗的 author gate。B context 後的 operator re-import 及 HTTP stale gate 維持原拒絕語意。

`.writer` 界線：直接 `registerCandidate` function 不自行持鎖；operator CLI 與 HTTP adapter 共用 Linux kernel flock（本機 Python3/fcntl），持久保留 mode0700 `.writer` 與只追加的 protocol/owner/done 收據。只有已接線的 register、capture-author、可信 app 收件，在相同 root/inode/owner、request digest、來源與 config/state preimage 下可有限續接；不刪鎖、不靠 PID/age 認死、不追認 legacy 空鎖或 unknown `.tmp`。state 已提交但 done 未完成、協定/收據寫一半仍 fail closed，不是通用 crash 恢復。升級後舊版 mkdir writer 會安全拒絕這個 root，回退須另備相容方案，不能直接換回舊程式或刪持久鎖。這不代表正式 author／手機 native 已驗收。
