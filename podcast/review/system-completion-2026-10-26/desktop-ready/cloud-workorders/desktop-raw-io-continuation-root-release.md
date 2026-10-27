# Root Raw IO 原票續作：僅修產品，剩餘 3 dev＋1 final

本封件供 Root／Pi 覆核；尚未 dispatch、不授本機執行產品。Root 以此 exact 封件派入 Cloud 後，下列剩餘額度與唯一 final 已預授；Cloud 內沒有等待 Root 回話的 continuation 入口，不回 question-only、不在 final 前停等。

原票 `task_e_6adfcab02c448323b6888c24085907b6` READY tree `d795aa0d84b3313941bf27add0cdab0c29475101` 永保；其 native public commit 短 ID `6f2cd1d` 只作公開回件定位，不冒完整 commit 已回收。原 safe GET 不重打。

原 26 typed public command records 是同 native ID 的 13 unique commands。僅 1 次完整 dev，0 final、0其他 source load；`--mode admission --stage final` 是 metadata 拒絕，不是 final suite。原 dev14 案＝10 HARNESS_ERROR(`AUTH_PROXY_UNSUPPORTED`)＋4 EXPECTED_RED，仍計入原 4dev。5 candidate 檔都是原失敗 proof；產品／55 source pins 未改，470 archive members strict LF-only/base64、safe regular restore 逐 bytes 回讀全相等。詳同 seed 的 `cloud/desktop-raw-io-product/root-environment-recovery-01/{receipt,command-ledger,source-closure-readback}.json`。

**原帳只有 4dev＋1final；已用 1dev，本 unit 的 dev-1/2/3 分別占原票第 2/3/4 槽。剩 3dev＋1final，不能換 unit 或 task 重設。** 更早 UNKNOWN／RED／未接受舊候選全部保原；本封件不填其未知次數為零。兩個 golden PASS 或本票14 PASS 均只證第一個273B IO checkpoint，不是 durable／runtime／Desktop／正式驗收。

## Owner 與固定封件

owner 恰 `podcast/tools/podcast-apps-transport.py`、`podcast/tools/podcast-apps-transport.README.md`。你不是唯一作者，不覆他人；tests/helpers/golden/expected/controller/bootstrap／其他依賴全唯讀。不得新增模組／工具 framework，不改四 public API 或 frozen adapter/seams。原 product corrective 與 Pi narrow-source review 仍適用，本 release 以真 pins 取代舊草案 placeholder。

dependency ref `a0c55793d3125a5807f111595304eaa81ca241f8`，tree `7179d4e284571b57805ea4f69ff1589573c9c1c5`；57 paths＝原55原件＋新 controller/bootstrap 2件。三 frozen helper SHA 與語意完全保留：driver `5ff4a4ec5123d5707757ffa99428bf2846091c12899593e8bfdaa6ad78d527b3`；reference `8fb57eee06f3345a8a18249a8976b39e5f46f202ceabbf12fe1380e345f01ceb`；fixture `125446e346b2859bdb41392febbb8faf35f1fc428864d8085a86902aedacd19e`。產品 before SDK `d722e6edc592cbc4f0f4d1ad8c641bfbb60a527f5910e851bb18cc91e8badb4d`、README `318ae49feacf5174a34357d89e09877e16aa631af4a245121faea5c0ddf9d78c`。產品修復版由 capture before/after 決定，不永鎖 before SHA。

capture `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-raw-io-continuation.capture.json`，SHA `67586c796863da1203cc9cd7f9b5389c1f28e8a1d7d291b11692d7a4813e5c12`，max_dev=3、同完整14案、require_all_cases_pass=true、binary cached diff≤8000000B。controller v2.1 21305B SHA `949b2ded0a9678cd9cf6b5de0b4cb57b02ff41d1f8f4bc88a9cefd9fed1d669f`；與原v2恰一行 max_dev 集合 `(1,4)`→`(1,2,3,4)`，舊v2不動。bootstrap v2.1 SHA `8908e0593b13596a71b4a83e318399d3635f22850f789bd6de6cb6488cfa533c`，只換 controller 名／pin；沒有放寬 UNKNOWN、final、path、case、seal 或 admission gate。

## 唯一環境修正與正常鏈

只對以下**本 test subprocess**以 `env -u` 移除七個 inherited proxy/base override；不修改 Cloud parent／HOME／CODEX_HOME／auth/config 或 live proxy 政策。凍 test 自己注入 `HTTPS_PROXY` 的 negative 仍照跑，不能 patch reference／產品 auth 或刪 guard。

從原實碼修 nested tokens／home context→真正 descriptor/fileParams→create/actual PUT store→官方 retry/success/PDF→provided HTTPS URL 由 SDK child GET 同 file_id→metadata `fileId`／actual MIME→fullb64 exact273B→constructor primary/有界 cleanup。只可用 `_effective_context_home` 與 `_http_connection` 兩 facts seams；不 import test reference 進產品。所有14語意、兩 golden、constructor 強故障與真 OS/process/stdio 證據保留；不得以「只補測」代修產品。fixture/control/load/observer 真錯，收完自然 footer 保原件後停票交 Root，不能改 frozen tests 或自造 GREEN。

## 唯一命令與 final

metadata bootstrap（零 suite）：
```bash
env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy -u all_proxy -u CODEX_CLOUD_TASKS_BASE_URL python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/bootstrap-conformance-capture-v2.1.py --manifest podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-raw-io-continuation.capture.json --manifest-sha256 67586c796863da1203cc9cd7f9b5389c1f28e8a1d7d291b11692d7a4813e5c12
```

dev 每次完整同14案，最多3次；syntax/import/probe/filter/另入口載入也吃原 dev 槽，禁止另跑。每輪自然到 footer，具體產品 bug 可在剩額度內有界修正後續跑：
```bash
env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy -u all_proxy -u CODEX_CLOUD_TASKS_BASE_URL python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture-v2.1.py --manifest podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-raw-io-continuation.capture.json --manifest-sha256 67586c796863da1203cc9cd7f9b5389c1f28e8a1d7d291b11692d7a4813e5c12 --mode capture --stage dev
```

檢閱自己完整 dev 原件、freeze owner 兩檔 SHA 後，**同一 Cloud task 直接執行已預授的唯一 final**，不等 Root 回覆、不把 final 當第四 dev。final 後兩 owner 永久停寫停跑：
```bash
env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy -u all_proxy -u CODEX_CLOUD_TASKS_BASE_URL python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture-v2.1.py --manifest podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-raw-io-continuation.capture.json --manifest-sha256 67586c796863da1203cc9cd7f9b5389c1f28e8a1d7d291b11692d7a4813e5c12 --mode capture --stage final
```

full14 全 PASS/exit0、0skip/filter/NOT_REACHED/HARNESS 才能提出第一 IO checkpoint 完成；Root/Pi 還要靜讀 source/normal chain，不能自宣採用。大檔／global intent／UNKNOWN/reconcile／NOOP／receive／CLI/兩OS durability另 checkpoint仍待辦。

## 交件與保全

raw/ownstore/snapshots/PID/argv/UTC/streams/footer在 teardown 前完整保全；controller封 gzip/base64 全檔並逐 bytes/SHA 驗讀。禁止刪舊負件或清鎖。只 explicit stage 兩 owner＋本新 unit 的 manifest.sealed、每 used dev-N/final intent/outcome／完整 archive兩件／final-source-seal；不 stage raw、capture.lock、temp、舊 unit 或其他路徑。保原5proof在 seed base 已存在，不能移走或混為新票結果。

完成 final 且 explicit stage 後才做 metadata admission；其完整 stdout 導檔留在 cached allowlist 外，只輸出小 summary：
```bash
env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy -u all_proxy -u CODEX_CLOUD_TASKS_BASE_URL python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture-v2.1.py --manifest podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-raw-io-continuation.capture.json --manifest-sha256 67586c796863da1203cc9cd7f9b5389c1f28e8a1d7d291b11692d7a4813e5c12 --mode admission --stage final > podcast/review/system-completion-2026-10-26/desktop-ready/product-results/desktop-raw-io-continuation/admission-full.json
```

只 commit owner／本票必要 proof；不 push/PR/CI／spawn模型或Cloud子票／provider/live credential／OAuth/config／製稿／Notion／正式寫／排程。Root/Pi判採用後才另行整合，原票 cap 與負件不洗帳。
