# EP65 producer → consumer 接線稽核

狀態：**PARTIAL**。以下是本機逐檔核讀的實際 caller；不是正式環境驗收。程式 subject：`0947de95a2646a6c52ba02257a0c0881204566b4`（含目前已部署的 `4b143cef85ee19246948a926a0642793f5d43479`）。P2 在獨立 repo 的 [PR4](https://github.com/qw2811569/jcv-agent-bridge/pull/4)，不是本 repo 裡找不到就表示沒有。兩端正式 adapter／proxy 尚未部署驗收。

| 線 | 真實 producer → consumer | 當前界線 |
|---|---|---|
| A | 正常 author → author trigger／production tick → `runDeliveryJob` → EP65 pre-arm → `captureAuthor` | 未有真包時等待；有包且 staged checker 真自審完成才登記A，正常NOOP留原始receipt並冪等，不先採用A。真EP65尚未登錄／未產稿。 |
| 同包 | `ep65-data-operator.py` → native/chunks/final → `ep65-package-proof.py` → flow init/load | 本輪真export因正式r69／開發r70被擋；五CORE缺件。完整native全chunk未驗。 |
| B | app原文 → `ep65-app-intake.py prepare/receive` → `ep65-flow register` | 完整三原件與同包／Skill SHA驗證已有程式；目前仍為operator收件，Drive/app真實取件與自動交稿未接通，不冒稱真B已到。 |
| 手機 | P2固定CLI → `ep65-flow-adapter.mjs` → `handleRequest` | session／Origin／CSRF／actor由P2驗，固定root/script與1MiB input；新版本、同次全文/標題/自審與差異，r0→r1一次。P2白話版與最終整合審待驗。 |
| 名單／圖卡 | 本人兩鍵focus確認 → 凍結sector-board allowlist → 既有gen-sector-card → 同版PNG取圖 | 保留原排名/數字。只開當集sector-board預覽，其他系列明示未接；草稿不變正式卡。 |
| 同gate | prepare-workspace → 現有style＋完整checkRecordingReady | 不收前端PASS；兩臂都要當版真gate，缺真研究/互審仍BLOCKED。新版本、focus與重出卡會撤銷舊gate/選稿。 |
| 本人採用 | selection nonce＋gate/peer/plan SHA → consumer → 原adoptDelivery → 正式root同gate | 明配host/consumer才可guarded transaction，整組preSHA、backup與回退；未配置明示NOT_ADOPTED。真本人選稿／採用未驗。 |
| 正式節目頁 | 可信confirm_selection且ADOPTED → flow lock釋放後 `deliverSelectedResponse` → 原`syncNotion`／`syncRecordingNotion` | 選定subject再fence、正式root gate、未知/本人手改頁保護及原始readback保留。缺writer/ref不開client；失敗保留已採用事實，正式頁不冒完成。此caller已有本機合成測試，真Notion未寫。 |
| 候選區／Drive | `notion-sync --target candidates`／distribution configure→prepare→upload | 候選區仍為受控operator入口，未有本人DB。Drive只驗儲存傳輸，不等於app可讀。固定folder/provider與app實讀皆缺。 |

## 負例與證據

- package/作者置換、sidecar缺漏、舊subject/錯包、只可一次修訂：`ep65-flow.test.mjs`、`ep65-package-proof.test.py`、`ep65-app-intake.test.py`。
- nonce重播/到期、前端冒actor、stale revision、模型提案不是本人確認：P3 flow tests及P2 PR4 auth/HTTP/browser tests。未將合成按鍵稱本人驗收。
- 未選定／錯選定subject不開正式Notion：flow tests與`ep65-selection-delivery.test.mjs`；同版Notion正路只用既有writer，沒有外部PASS捷徑。
- canonical preSHA漂移、未知path、外部鎖、錄完marker、真gate紅燈、回退備份損毀／後續本人修改：`ep65-candidate-consumer.test.mjs`。
- 長稿跨chunk UTF8與尾段差異：C實際HTTP→CLI→D隔離回放已抓RED並修正；該receipt釘canonical D d953，整合樹加正式頁caller後須另驗當版，不挪用舊SHA。
- pending/未來交易日不ready：A3 native為WAITING_SOURCE＋BLOCKED_CONTEXT_DRIFT，frozen/recording_ready皆false；未用歷史包改名。

原雲端Codex finding [4305300689](https://github.com/qw2811569/jcv-podcast/pull/13#discussion_r4305300689)掛在0a144de；正文卻寫79ce83，兩者不一致，不能拿來簽本版。A3/B3真Claude當版有限ACCEPT及兩P2留在`ep65-ab3-claude-review.md`／`ep65-ab3-reviewed-subject.json`。本版新C/D與正式頁caller尚需真Claude、專用CI及原生到端驗收。

部署前仍須正式／開發共用頁同revision/SHA、互助板排窗、衝突線ps確認、runtime425pins與十lane verify-only；本輪尚未部署／啟用writer／發IG／mark-published／錄音標記。
