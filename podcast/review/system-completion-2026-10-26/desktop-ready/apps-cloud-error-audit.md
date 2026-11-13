# Apps Cloud ERROR：原 task 唯一 detail 讀回

現行結論：原 task `task_e_6adf7df7cac083238cdd9fbfcfd9877d` 的平台錯誤是 **`diff_too_large`**；作者其實已交真正 **FINAL RED**。Root後續具名 `READONLY-DETAIL-RECOVERY-02` 的再1次唯讀GET，已安全回收110筆原thread events，並離線按5個成功fileChange重建原3產品及final.md。這是 **recovered_native_file_changes，不是完整codex-cloud-diff**。唯一frozen focused已用1/1、exit1、4tests/5errors；dev used/remaining仍UNKNOWN，source adoption=0。兩次detail GET各依Root具名授權，沒有新task／模型／refresh／redirect／產品重測或主樹產品修改；原ERROR與首輪capture缺口保原。

## 首次GET的可核原件（當時狀態保留）

以下位於 `cloud/desktop-apps-transport/`：

- `submit-receipt.json`：2026-10-26T16:21:13Z 真 task ID、seed `ac43624f982929f830311ea3ac69d3c85614307e`、attempts1／automatic_retry=false，當時 protected_same=true。
- `status-20261026T163304853717Z.json`：CLI exit1，ERROR/no diff。
- `error-list-readback.json`：Root 唯一 list 篩出本 task，status=error、updated_at=2026-10-26T16:25:26.618402004Z、attempt_total=1、files_changed=0。這是狀態摘要，不是命令用量或全文 diff 證據。
- `error-detail-request-intent.json`：先落 task/授權/GET1上限/script SHA；`error-detail-request-sent.json`：O_EXCL/fsync 唯一送出預留，禁止重送。
- `error-detail-once.py`：14,071B，SHA `5eccd10c5853fd6480d0d1a7450ddaa2684a8842b730505e004b815b9587205f`；只有此 script 執行一次。不是產品，不作為新 transport 實作。
- `error-detail-public-native-metadata.json`：決策前保存的 target-only safe metadata，沒有 raw全文／analysis／thinking／憑證／header values。
- `error-detail-readback.json`：16:49:12.779759–16:49:13.259817Z，GET1／HTTP200、965,084B、response SHA `d1821da52834289dd1465107810d5062c461eb1fc524b5d88aa641632c2aa0fc`；精確安全 error code/message、turn 身份/狀態及未知用量均在原件。

assistant turn `task_e_6adf7df7cac083238cdd9fbfcfd9877d~assttrn_e_6adf7df8ce988323880696da69c0b7fe` 為 failed、output_items=0、current_diff_task_turn=null；worklog只有1個 user message。沒有從這些欄位回收 public final/diff。錯誤正文表示產生的 diff 超過服務端可提取大小；它列出 binaries/minified assets/大型 refactor 為可能例子，**不能由此確定本票就是 proof/binary，也不能斷言作者未開工或沒有測試**。

採證缺口：原 turn 另有 `app_server_events`、`thread_events`、`logs`、`internal_only_rollouts`、`debug_metadata` 等 key；此次安全 capture 只保這些 key，沒有其 entries／命令參數／branch 或 commit 值。故不能說原 response 沒有 ledger，也不能從這份 metadata 重建完整 executed commands。原 raw 未落檔且程式已結束；不為此缺口補 GET。舊原件保留，不倒補 PID/UTC/command／不改成 source用量0。

## 方法的現用根據

本機 `/home/chenkuichen/.local/bin/codex --version` 真為 `codex-cli 0.161.0`。`cloud --help` 只有 exec/status/list/apply/diff；status無詳細error/log flag。installed app-server `generate-json-schema` 的 ClientRequest=208,251B、SHA `1535135c00a69226d476a143cb2fa6fa1569a1273dec3fad529df75b599ff209`，沒有 cloud/task/remote 命名方法；本輪公開schema暫存已刪。

先讀本 repo [主控傳輸恢復](../../../../docs/runbooks/podcast-controller-transport-recovery.md) 與 `desktop-ready/read-cloud.py`。後者 status 僅包官方 CLI；diff 分支會在檢查 exit/unified-diff 前先寫 native.diff，因此 ERROR 時直接跑會留下空／無效 diff 並卡住既有檔檢查。不要以此 collector 直接代真 final/diff 回收，也不要刪負件重送。該 helper 本輪未修改／未執行。

同版官方 primary source（GitHub connector讀公開原件，非猜 backend）：

- [cloud-tasks/src/lib.rs](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/cloud-tasks/src/lib.rs#L515)：515–527只 get_task_summary，非Ready即exit1；318–359/598–604的diff只採可用diff，沒有就泛稱可能還在running。status/list缺error不證error不存在。
- [cloud-tasks-client/src/http.rs](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/cloud-tasks-client/src/http.rs#L277)：277–300的 get_task_messages 會讀 assistant_error_message；303–329 task_text 不帶error；395–400沿原 get_task_details_with_body。blob `d2edcdbe63f9dc1e18f5beae39fc7815474d0934`。
- [backend-client/src/client.rs](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/backend-client/src/client.rs#L490)：490–501精確 GET task details；ChatGptApi為原base `/wham/tasks/<task_id>`。blob `54bf0ff48dfbba4f6059a38bef312eb2ef84478c`。
- [backend-client/src/types.rs](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/backend-client/src/types.rs#L230)：230–256是 current_assistant_turn.error；321–326的error恰code/message；354–375/482–514定義原diff與error讀法。blob `925716d67e389ddce6360b1253e532725bb3b99f`。
- [cloud-tasks/src/util.rs](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/cloud-tasks/src/util.rs#L79)：79–109沿原Config/AuthManager；[lib.rs:54](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/cloud-tasks/src/lib.rs#L54) 定義 base env override／官方default。
- [login/src/auth/storage.rs](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/login/src/auth/storage.rs#L47)、[token_data.rs](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/login/src/token_data.rs#L10)、[config/src/types.rs](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/config/src/types.rs#L113) 核 file-store原格式／default File；沒有靠猜token欄位。

## 本輪有界方案已執行的範圍

沿同版 CLI 已核路由，只對原 ID GET 一次。先核 CODEX_HOME override 仍指原 `/home/chenkuichen/.codex`、base override不存在、既有配置為default File且無profile；原auth.json只在RAM使用，不輸出header／token／account值，無refresh。只存安全error、原生ID/時間/shape與用量未知，沒有存user prompt或私有思考全文。獨立正式端／Drive probe與本案無關。

Root現在能依真正 `diff_too_large` 審查本票seed／輸出打包邊界；proof/binary為待核假說。原task仍ERROR／候選未取得／source未接受。當前已用完本次detail GET1，後續只讀現存safe原件；沒有可驗的原final/diff或完整command ledger，就維持缺證與UNKNOWN，不能盲派新task、以換票洗命令額度，或把controller的capture缺口轉成要求本人重授。

## READONLY-DETAIL-RECOVERY-02：原final/source已回收

前節為首次GET當時範圍。Root已裁定GET1是controller自設上限，不能把我們只保keys的採證缺漏轉成本人授權失效；另具名授權再1次同task只讀GET，並禁止第3GET。未更改原source額度。

先封installed0.161 `ThreadItem`／ServerNotification schema與官方legacy EventMsg型別；`error-detail-recovery-02-schema.json` SHA `d38d7435c44581c4eb85e7be10f7813adf19431229390ef9d185756025bd503e`。capture script 17,113B、SHA `5a2bf27efb36242def54c080b73be4833206c4e8e97133f3f361c61cee3370e9`；intent先落。再次GET HTTP200，同965,084B回應；先write-once/fsync `error-detail-recovery-02-safe-native.json`（338,947B），再離線分析。typed public節點17、secret redactions0；所有container遞迴保結構，私有思考及未知文字僅bytes/SHA，不落原文。沒有第3GET。

`cloud/desktop-apps-transport/recovery/`已交：

- `command-ledger.json`：原110-event序列含thread/started→turn/completed；9個已終局commandExecution，原rendered command、native process ID、exit/duration、原aggregatedOutput分檔全保。API沒有獨立原argv array／每command UTC，不捏造。可見compile/named dev缺席不算dev0；dev cap4、used/remaining UNKNOWN。event62原focused唯一1次，exit1，4tests/5errors；final used1/1，remaining0，RED後停止，沒有續作者權。
- `patches/`＋`recovery-receipt.json`：原fileChange事件38/43/49三個add、55的py update、74的final.md add。嚴格核原hunk offset/context/count後重建；最後產品修改55在focused62之前，RED後只有report／inventory／git commit／public final。每patch原bytes/SHA、event ID/order及重建檔SHA齊。
- `native/podcast/tools/`原產品：py=34,351B/SHA `94a6c653a442d4dfab8ae9415d0ea25ce1bebea6f74fb87088a49388d216365d`；test=9,064B/SHA `aa09cae40143408b0a94d9eac7a9a24c62e1644dab94e4ad295eaa1e7cb04f86`；README=5,732B/SHA `fdc19d6fbed8489ce88924f3f7e949122c461c9767b49e6b9830dac2600a9ba3`。final.md=3,468B/SHA `c65ebc680819dfa874c8913d176e393a8b7403200be57c431518f2ff9b3ac850`。不冒獨立runner.json的executed-SHA回執已回收。
- `public-final.txt`保真正final_answer原文2,734B；作者明記 `SOURCE_REJECT_FINAL_RED/product_adoption=0/LOCAL_TRANSPORT=NOT_PROVEN`。primary為finite child env漏fixture的FAKE_APPS_STORE→APP_PROTOCOL_EOF；native輸出另有未reap child／未close pipe warnings。此為原件負件，不因平台ERROR丟掉。
- `proof-visible-inventory.json`／commands08：原git add把3產品及整個proof目錄一併commit成`448b10d60940bf8159340c2c8a2271efcc2430da`（18files）；可見source/snapshot成對1,752,560B與14,813,560B，du=32M。這些尺寸及原git命令已保，不稱完整32MB raw已下載，亦不把尺寸關聯冒平台error唯一根因。
- `recovered-products.diff`只含原3產品的本機正規化delta；`recovered-source-and-red-evidence.tar.gz`僅壓縮已恢復source／public final／原命令輸出／負件，不含未取得的大raw。不是服務端完整native diff，也沒有改碼／重測。

本機offline reader首輪遇私有type已替成digest object而TypeError；`local-parser-attempt1.json`／原script保負件，修reader後只重parse同safeJSON，沒有GET／模型／作者測試。這種controller恢復不重置source cap。

## 原task resume／只取原封件的API判定

依本輪已讀installed CLI與同版官方source，沒有可證的原task follow-up/resume／environment snapshot／指定三檔artifact export命令。`cloud-tasks-client/src/http.rs:332–392`的exec明確送`new_task`；`backend-client/src/client.rs:504`的sibling_turns只是既有attempt讀取；580的create_task是POST新任務入口，不因request body是Value就代表可猜existing-task follow-up。app-server ClientRequest也沒有Cloud task方法。此為已查介面範圍，非宣稱整個平台永無其他能力；本輪未執行follow-up／新task／snapshot或artifact endpoint。

可直接做的有界方案已完成：只在本機從原事件回收三產品，壓縮已取得的精簡RED證據，交Root作原scope覆核。若仍要求完整原32MB proof，缺的是可驗的原sealed workspace/snapshot或檔案artifact讀取介面；不能以重造fixture、再跑suite或新模型來補原件。GitHub `make_pr`原回件只有title/body，沒有真PR URL，不能當GitHub PR已建立。Root先沿此回收件裁原final RED；不重送原票、不把ERROR當未施工。
