# EP65 D3 本機可審查交付

狀態：**LOCAL_IMPLEMENTED_REVIEW_REQUIRED；EP65_FLOW_PARTIAL**。最終原始碼以`ep65-d3-source-seal-r2.json`八檔SHA為準；本線停止施工，不commit/push。開工及收尾shared check revision70/SHA7e608b3b… PASS，metadata實核jcv-code-dev／serious-courage；沒有操作其他VM或正式writer。

## 已接上的實際路徑

1. P2固定adapter → `revise_draft/revise_metadata` → 同包immutable候選r0→r1：保留完整前版、parent subject、exact自審原文與一次額度，清舊gate/nonce/選稿。input1MiB、draft512KiB；stdin用Buffer累計後一次UTF8 decode，拒非法UTF8，真跨chunk中文字RED→GREEN。snapshot有完整draft/selfReview/previousDraft、可見尾段變更的有界diff及能力欄位。
2. 本人focus提案/確認 → 凍結sector-board顯示allowlist → 新decision/context subject：只在可信P2 actor＋五分鐘單次nonce確認後生效。保留原排名、數字與原方法，不重算選股。focus不改全文、不重置全文修訂額度；舊檢查/卡/選稿失效。另修checker已有receipt後focus nonce被錯套selection gateReceipt比較的真反例，selection仍嚴驗兩稿當版真gate。
3. `prepare-workspace` → 同包原料/當版稿 → 既有style＋完整checkRecordingReady。不是外部PASS JSON；缺研究、真雙審、voice、當日市場或產業資料仍BLOCKED，未放寬gate。未知workspace手改拒覆蓋。
4. `render_card` → 真既有`gen-sector-card.mjs`及四檔固定程式閉包 → Chrome → 1080/240 PNG。在獨立runtime用五個既有字型，原producer驗證照跑；僅為原行加本人focus框，逐行文字/數字/順序前後相同，原凍結板bytes不變。`card_artifact`依candidate manifest之preview receipt驗SHA/bytes/PNG與subject，拒舊subject及任意path；max6MiB。狀態固定PREVIEW_UNREVIEWED。
5. 原手機兩鍵選稿 → optional adoptionPlanSha（整組preSHA/inventory）→ 明配consumer時真`adoptDelivery`：flow lock＋production lock＋Cowork guard、完整前置SHA、backup/plan/receipt，root再跑同一完整錄音gate；紅就還原。回退先整組驗所有backup及current SHA，不蓋後續本人修改；恢復失敗保留guard。未配consumer回NOT_ADOPTED。也有明確operator adoption-plan/adopt-selection/rollback-adoption入口。
6. `run-podcast-delivery-job.mjs`真caller → `inspectEp65ComparisonIntent`：T−1只pre-arm意圖，不造package/config。錄完停止優先；無意圖/其他集原路，check純讀。真到SELF_REVIEWED且flow已有真包，才capture A，不叫author；否則WAITING_EP65_COMPARISON，先攔住自動A採用/Notion的subprocess時序缺口。
7. `captureAuthor`現在容正常producer的SELF_REVIEWED_DRAFT／NOOP_SELF_REVIEWED_DRAFT，但仍真staged inspector、兩brief同包及逐output SHA。source_sha256＋output綁穩定version；每次latest原bytes封author-receipts，metadata更新不改原A manifest/subject。不同output/brief仍拒。Notion仍只用既有syncRecordingNotion；consumer啟用時正式同步另要求當版採用receipt。

## RED → GREEN 與驗證界線

| 封包/檢查 | 實際結果 | 收據 |
| --- | --- | --- |
| R1相關四檔（D/consumer/既有delivery/Notion） | 134項，133 PASS／1明列真EP63 opt-in skip，0 fail | ep65-d3-final-green.log |
| R1完整D/consumer | 38項，37 PASS／同一opt-in skip，0 fail | ep65-d3-sealed-green.log、ep65-d3-sealed-test-receipt.json |
| R1本機npm run test:ci | 608/608、0 skip、exit0；不是GitHub CI | ep65-d3-local-ci.log／ep65-d3-local-ci-receipt.json |
| **最終R2定點**（含NOOP原receipt／長稿尾段／UTF8／真renderer／guarded consumer／原nonce） | **18/18、0 skip、exit0** | ep65-d3-final-focused-green.log／ep65-d3-final-focused-receipt.json |
| **最終R2真B importer→D CLI** | **1/1、exit0** | ep65-d3-b-integration-r2.log／ep65-d3-b-integration-r2-receipt.json |
| 最終8檔SHA、Node/Python syntax、shared check | 全部exact／PASS／revision70 | ep65-d3-final-validation.json |

R2相對R1只補NOOP穩定author receipt、raw archive與有界尾段diff及對應測試/說明；依主責要求只跑受影響定點，**不把較早608項當R2 exact CI**。原初失敗、過程失敗皆保留於files.json；沒有把檔名green當通過。

具體RED：revision操作503、snapshot無欄位、workspace無入口、consumer無實作、真完整gate拒未審稿並還原、backup後段損壞造成前段先還原、stdin split UTF8毀損、checked後focus nonce錯拒、長稿尾段diff消失、正常NOOP receipt錯拒。每個對應GREEN都有原log。固定字型NotoSerif為16,851,596 bytes，首次被16MiB source reader正確拒；改為**獨立render runtime字型32MiB上限**，未調高source/gate上限。

`ep65-d3-evidence/flow-preview-original.png`是真瀏覽器產出的**合成資料fixture**，已實開圖：測試代碼/數字、原順位、底部「本人焦點預覽／原排名不變／未審」可見；不是native EP65圖卡。第一次測試put把Buffer序列化成JSON的錯誤原件保留為flow-preview-serialized-buffer-first.json，已修為真正PNG bytes。真完整checker console與scope、mock Notion兩步、scale摘要亦保留；不將它們冒充內容ACCEPT。

正向採用交易測試有明示gate替身，證真adoptDelivery/lock/guard/preSHA/備份/回退；另外用**真完整checkRecordingReady**驗缺件BLOCKED→全數還原。NOOP receipt測試為明示staged inspector替身，專驗穩定版本與原bytes；另負例確認production預設真inspector仍拒不完整fixture。沒有偽造真互審或本人nonce。

## 尚未完成／主責整合邊界

- 沒有真EP65凍結包、正常A/app B、真同版雙審或本人選稿；開發真root status仍FROZEN_PACKAGE_NOT_INITIALIZED/A_MISSING/B_MISSING，registry前後SHA相同。A3正式唯讀與context漂移另以A3原收據/主責新native為準，本線未重取正式。
- 本輪只接**sector-board焦點預覽**；其餘圖卡系列、完整card/release profile仍明列缺producer。PREVIEW_UNREVIEWED不等於正式卡或整集可錄；未調整排名/母方法躲gate。
- 當版真雙審原件仍須沿既有受控review producer進各自隔離workspace；prepare-workspace只準備輸入，不生成審查簽字。沒有live reviewer/本人/Drive/Notion或完整正向formal採用驗收。
- 手機optional autoAdopt已接consumer；最終P2顯示/認證/代理/長工作/實際本人操作由C-flow3與主責整合驗收，本線18綠不代替該證據。C須保留原signed subject/adoptionPlanSha，snapshot/artifact stdout9MiB、input1MiB。
- Notion候選DB沿B3純設定patch；writer/consumer預設null。正式需另有明確hostname、維護參考與授權，不能把local配置當正式啟用。採用成功不代表Notion讀回完成。
- 沒啟CI/VM、沒有部署/正式寫入、沒動EP64原件/錄音事實/P4/鎖/token；測試只使用本線temp合成root。沒有模型派工/P2 source修改，不需另造Pi工程包。主責再做整合、真跨模型複審、exact HEAD CI與部署排窗。

## 交付與接手

八個程式/測試/README（含主責09:56板授權的delivery最小hook）逐檔SHA見source-seal-r2及files.json；`ep65-d3-source.diff`只含本線相對開工exact baseline的差分，新consumer兩檔亦列入。其他dirty／其他線來源未revert。

新增靜態閉包：delivery → ep65-candidate-consumer → 原checkRecordingReady/adoptDelivery；dynamic EP65 capture → ep65-flow。root須將新consumer與flow/adapter及既有proof/A template等完整相依納入自己的manifest/CI；本線不改他線部署manifest。render固定四檔及字型pins留projection，未把EP64 sandbox renderer借作EP65。

author A準備、pre-arm時序、gate與採用/回退operator設定見`ep65-d3-authorA-operations.md`；手機wire見`ep65-d3-contract.md`及C-flow3 contract。圖譜jcv-podcast-temp-review generation2026-10-07T03:37:38Z、tools excluded/not_tracked，結論來自實際source/caller，不宣稱圖譜完整。完成交件後停止，不續開功能。
