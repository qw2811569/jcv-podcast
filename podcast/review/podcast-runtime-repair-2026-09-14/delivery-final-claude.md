# Round4 Claude 最終反證（聚焦分歧，只讀）

範圍：`check-recording-ready.mjs:98-124,690-728`、`run-podcast-delivery-job.mjs:1-220`、對應 test。未編輯 production 檔。

## 1. 這個修法有沒有真的解掉「偽造先研究順序」

**解了，方向正確。** 原 bug 根因是 `adoptDelivery` 同一個同步迴圈批次寫檔，讓 `inspectEditorialOrder`（`check-recording-ready.mjs:472-544`）靠 mtime 前後順序判斷——這個順序其實是陣列宣告順序，跟真實研究有沒有發生無關。

新路徑（EP55+）不再問 mtime。`inspectDeliveryEvidence`（`run-podcast-delivery-job.mjs:98-124`）的證據來源換成：
- `model_steps` 的 `started_at`/`finished_at` 是 `exec()`（line 174-178）在**真的 await 完子行程**後才 `persist()` 記下去的 wall-clock 時間，不是檔案系統側寫，結構上不會被批次寫檔污染。
- `subject = digest({inputs, proposal})`（line 200）綁死當輪 inputs＋proposal 的實際 bytes，`inspectDeliveryEvidence` 在讀取時重算同一份 digest 去比對（line 106），不是信任 JSON 自報的數字。

Root 的定位「這條 gate 驗的是『寫稿後雙方真的互審過』，不是『研究早於寫稿』」站得住——因為 Cowork 寫稿在前、Code 三階段互審在後，這是架構事實，不是話術包裝。

## 2. 新門檻是不是「看到 ACCEPT 就跳過所有品質檢查」

**不是，查過 code 確認。** `checkRecordingReady`（line 692-728）裡：
- `inspectDraftSegments`／`inspectWednesdayFixedUnits`／`inspectLateStartVisibleAsOf`／`inspectEditorialIntakePresence`／`inspectScriptFocus`，以及後面 line 730 起的 `commandsForAuthoring`、line 743 起的 recording producer checker，全部**無條件執行**，跟 `deliveryEvidence` 結果無關。
- `deliveryEvidence` 只取代 `inspectEditorialOrder` 這一項（line 721-723），而且是 fail-closed：`ok===false` 時把 issues 塞回去擋，不是「有收據就放行」。
- pre-EP55 走 `Number(ep.slice(2)) < 55` 分支，`inspectDeliveryEvidence` 回 `null`，照舊吃 legacy mtime 檢查（line 722），沒有動到 EP54 舊路徑。

Root「其餘全部仍跑」的說法**屬實**。

## 3. 新發現的殘餘洞（非阻斷，建議記錄）

`accepted.model_steps`（三階段的 `started_at`/`finished_at`/`code`）**沒被綁進 `subject` 這個 hash**——`subject` 只吃 `inputs` 和 `proposal`（line 80-83, 106）。這代表：

一輪真跑完、`accepted` 定案之後，任何人／任何後續 bug 直接手改 `data/delivery-jobs/<ep>/latest.json` 裡的 `model_steps`，只要改出來的三組時間戳自己內部單調遞增（line 110-115 的 `start < previous` 只驗**這份 JSON 內部自洽**，不驗它是不是真跑出來的），`subject`／`accepted.subject` 完全不受影響，因為那欄位根本沒進 hash。而兩份 review 檔的 `signed()`（line 53-57）也只比對 `subject_sha256` 是否等於**可公開算出來**的 digest（inputs+proposal 都是可讀檔案，任何人都能自己重算），不需要真的跑過 `launch-claude.sh`/`launch-codex.sh`。

也就是說：理論上可以整套用文字編輯器手刻 `latest.json` ＋兩份 review JSON，完全繞過三個真實子行程，通過 `inspectDeliveryEvidence`。這跟原本 mtime 洞是**同一類問題**（偽造流程證據），只是搬了位置——從「檔案系統側寫」搬到「JSON 裡一個沒被 hash 綁住的欄位」。

**測試沒罩到這個洞**：`run-podcast-delivery-job.test.mjs:145-157` 的 `'steps'` mutation 只改 `model_steps[0].code = 1`（測 exit code 分支），沒有任何 mutation 去改時間戳順序或重放偽造整份 receipt，所以「時序自洽檢查能不能真的擋住偽造」這件事目前零 mutation 證據，兩邊都沒驗過。

**建議**：把 `model_steps` 一併納入 `subject` 的 digest 範圍（或對 `accepted` 整包簽一個獨立 hash），並補一支 mutation 測試證明「手改 model_steps 時間戳」會被擋。這不是要擋這輪 ship，是把「偽造流程證據」這個 class 徹底關掉——不然下一輪同 class 洞又要重開一輪 round。

## 結論

修法本身**成立**，可以換這條 EP55+ 路徑，新門檻**不是**見 ACCEPT 就放行。唯一補充：`model_steps` 未 hash 綁定是同一 class 的殘餘洞，建議記進 decision doc 或下一輪補，不建議現在為此擋 ship。
