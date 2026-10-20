# EP65 producer → consumer 接線稽核

狀態：**PARTIAL**。以下是本機逐檔核讀的實際 caller；不是正式環境驗收。R2 基底：`6739e7b7adc5bc81db5aba49bb098b9223b3dce5`（含此前正式 `4b143cef85ee19246948a926a0642793f5d43479`）；R2 精確送審原件已提交於 [ep65-flow-r2-subject.json](reviews/ep65-flow-r2-subject.json)，逐檔 SHA 對應歷史 head `742910c417a934580d9646b5c947d84265e905cf`；真 Claude R2 結論為 REJECT：managed projection 與再次 prepare／gate 重試形成死路。R3 修復仍待同版驗收。P2 在獨立 repo 的 [PR4](https://github.com/qw2811569/jcv-agent-bridge/pull/4)，不是本 repo 裡找不到就表示沒有。兩端正式 adapter／proxy 尚未部署驗收。

| 線 | 真實 producer → consumer | 當前界線 |
|---|---|---|
| A | 正常 author → author trigger／production tick → `runDeliveryJob` → EP65 pre-arm → `captureAuthor` | 未有真包時等待；有包且 staged checker 真自審完成才登記A，正常NOOP留原始receipt並冪等，不先採用A。真EP65尚未登錄／未產稿。 |
| 同包 | `ep65-data-operator.py` → native/chunks/final → `ep65-package-proof.py` → flow init/load | [新唯讀原件及 SHA index](reviews/ep65-native-waiting-20261018/receipt-index.json)於2026-10-18(Sun)10:48:56+0800兩端r71一致，WAITING_SOURCE：五CORE缺件、未到日/未登錄。完整native全chunk未驗。 |
| B | app原文 → `ep65-app-intake.py prepare/receive` → `ep65-flow register` | 完整三原件與同包／Skill SHA驗證已有程式；目前仍為operator收件，Drive/app真實取件與自動交稿未接通，不冒稱真B已到。 |
| 手機 | P2固定CLI → `ep65-flow-adapter.mjs` → `handleRequest` | session／Origin／CSRF／actor由P2驗，固定root/script與1MiB input；新版本、同次全文/標題/自審與差異，r0→r1一次。P2白話版與最終整合審待驗。 |
| 名單／圖卡 | 本人兩鍵focus確認 → 凍結sector-board allowlist → 既有gen-sector-card → 同版PNG取圖 | 保留原排名/數字。只開當集sector-board預覽，其他系列明示未接；草稿不變正式卡。 |
| 同gate | 正常delivery comparison tick → 每tick一臂 → exact sandbox → 原三步互審engine → 原style＋完整checkRecordingReady | R1缺caller已由E補。P2 run_checks仍純checker。B僅用原件結構自審、不代簽/不冒平台獲證；原兩輪/一次修訂限制保留。缺真研究仍BLOCK，native三步未驗。 |
| 本人採用 | selection nonce＋gate/peer/plan SHA → consumer → 原adoptDelivery → 正式root同gate | 明配host/consumer才可guarded transaction，整組preSHA、backup與回退；R2 manual/auto共同寫current，回退先撤權威/selection/replay，歷史原件保留、失敗guard不釋；未配置明示NOT_ADOPTED。真本人選稿／採用未驗。 |
| 正式節目頁 | 可信confirm_selection且ADOPTED → flow lock釋放後 `deliverSelectedResponse` → 原`syncNotion`／`syncRecordingNotion` | 選定subject再fence、正式root gate、未知/本人手改頁保護及原始readback保留。缺writer/ref不開client；失敗保留已採用事實，正式頁不冒完成。此caller已有本機合成測試，真Notion未寫。 |
| 候選區／Drive | `notion-sync --target candidates`／distribution configure→prepare→upload | 候選區仍為受控operator入口，未有本人DB。Drive分發僅synthetic/unattested收據、不冒真上傳；provider attestation、固定folder與app實讀皆缺。 |

## 負例與證據

- package/作者置換、sidecar缺漏、舊subject/錯包、只可一次修訂：`ep65-flow.test.mjs`、`ep65-package-proof.test.py`、`ep65-app-intake.test.py`。
- nonce重播/到期、前端冒actor、stale revision、模型提案不是本人確認：P3 flow tests及P2 PR4 auth/HTTP/browser tests。未將合成按鍵稱本人驗收。
- 未選定／錯選定subject不開正式Notion：flow tests與`ep65-selection-delivery.test.mjs`；同版Notion正路只用既有writer，沒有外部PASS捷徑。
- canonical preSHA漂移、未知path、外部鎖、錄完marker、真gate紅燈、回退備份損毀／後續本人修改：`ep65-candidate-consumer.test.mjs`。
- 長稿跨chunk UTF8與尾段差異：C實際HTTP→CLI→D隔離回放已抓RED並修正；該receipt釘canonical D d953，整合樹加正式頁caller後須另驗當版，不挪用舊SHA。
- pending/未來交易日不ready：最新A native為WAITING_SOURCE、profile_aligned=true（歷史drift原件保留），frozen/recording_ready皆false；未用歷史包改名。

原雲端Codex finding [4305300689](https://github.com/qw2811569/jcv-podcast/pull/13#discussion_r4305300689)掛在0a144de；正文卻寫79ce83，兩者不一致，不能拿來簽本版。A3/B3真Claude當版有限ACCEPT及兩P2留在`ep65-ab3-claude-review.md`／`ep65-ab3-reviewed-subject.json`。P3原6739專用CI綠、整體真ClaudeR1 REJECT原件保留；R2新caller/authority/Skill0.4/AB補強正送同版真Claude與專用CI。P2 C首輪有限sourceACCEPT另有F1/F2/F4 Pi修訂中；不借原簽稱新碼或正式已驗。

部署前仍須正式／開發共用頁同revision/SHA、互助板排窗、衝突線ps確認、runtime426pins與十lane verify-only；本輪尚未部署／啟用writer／發IG／mark-published／錄音標記。

上述 native 目錄是歷史不可改取讀原件，含當時非秘密 profile／source／transport；不作現在環境操作依據。現在操作仍讀主機唯一 AI_CONTEXT 並 check。原09:40 r70/r69 drift收據保留，不與10:48新快照互相覆蓋；frozen=false，不是成功全量取包或可錄證明。

R3 精確 source map：[ep65-flow-r3-subject.json](reviews/ep65-flow-r3-subject.json)。central prepare 同版時核所有 frozen/manuscript 與 managed review/support SHA 後保持原件；換版只處理 exact 代管投影並存歷史，原付費輪次不重置。背景已審候選若 gate 未跑或過期，只補原 checker、不再付費。新20案／原flow34PASS與1skip已跑，真Claude R3及專用CI仍待驗；native/正式流程仍PARTIAL。

R4 為 CI 低權限修正：[三檔 subject](reviews/ep65-flow-r4-subject.json)。[R3 原生 CI 失敗原件](https://github.com/qw2811569/jcv-podcast/actions/runs/39093713409)在 distribution ledger 出現7個 PermissionError；protected roots 現於 filesystem probe 前 lexical 拒絕，symlink先查 ancestor，再查 leaf。原 allowlist 未放寬，正向 canonical fixture 改可讀 temporary clone，原真 canonical/formal 負例保留，新37案零skip通過；待同版專用CI與窄工程審。R3核心8檔byte-equal，原P1修正保留；產品仍PARTIAL。
