# 錄前交付重試修復｜2026-09-17

範圍：修正 Claude 覆核指出的 F1／F2，接回既有測試入口並補錄完後 producer 保護。EP55 已錄稿、標題、Notion、registry、raw、原生排程與歷史交付回執未改。不回補 EP55「可錄」成功。

## 本輪變更

1. Code 回饋寫入 review 前逐行加引用前綴，含 CR／LF／CRLF／Unicode 行分隔符，並將反引號編碼為 HTML entity；完整 issues 仍存工作 JSON。正常與 BUSY 延後回填相同。單純引用前綴仍會被真正的自審解析器抓到，因此第二次負例直接呼叫 `validateCoworkSelfReview`，確保有效自審在回饋追加後仍有效。
2. Codex 或 Claude 最終明確退稿設 `awaiting_revision:true`；同版只等待、不再呼叫模型，保留原次數與執行證據。真正新版通過原有來源／自審檢查後使用剩餘輪次。每集兩輪上限不變；不採用「每版重置次數」以免擴大原契約費用。技術失敗仍有界重試。額度耗盡時 `next_action` 與同集 review 均明寫交 Code、不等第三輪；相同通知再次輪詢不重複追加。
3. recording-completed 納入 delivery 指紋，執行中出現聲明會使來源驗證失敗，不能在檢查後再同步 Notion。research／writing prepare 的寫入計畫在入口及每步前也查聲明／音檔 binding 存在；壞 JSON／dangling symlink 同樣停。唯讀 check 保留。
4. delivery 測試加入 self-media `npm run test:podcast-runtime`，不用每次手挑測試。
5. 固定收尾旁引用根詞庫 G4，錯誤提示對齊「下禮拜」；不新增其他口語變體。workflow 寫清新版等待、費用上限與錄完標記的信任邊界，供下一集讀取；不重綁 EP55 frozen brief。

INVARIANT：模型回饋不能生成機械自審；同版明確退稿不能重付費；已錄訊號不能觸發新錄前寫入。
DISCOVERY：run-podcast-delivery-job 的 note／pending_feedback／Codex REJECT／Claude final REJECT／attempts 與 executeCoworkHandoffPlan 的每步 writer。
SURFACES：既有十分鐘 production tick → delivery；prepare producer；例行 runtime tests。
BOUNDARY_MATRIX：退稿正常字串／多行 fence／CRLF／Unicode 行分隔／延後回填；同版多次輪詢／新版剩餘一次／兩個不同版本耗盡／技術錯誤；正常與壞錄音聲明／symlink／步驟間出現／錄音 gate 中出現。
MUTATION_EVIDENCE：先加測未修版，兩個核心反例真紅；修後綠。Claude 的隔離反證及後續複驗另列，不把模型自評當 live 證據。

## Codex 實跑

修前：
`node --test --test-name-pattern='review feedback|same rejected|two distinct' tools/run-podcast-delivery-job.test.mjs`

```text
tests 3 / pass 1 / fail 2 / exit 1
review feedback: self-review digest b39c12... != 1e35fc...
same rejected version: 2 !== 1
```

修後最終核心入口（self-media 根目錄 `npm run test:podcast-runtime`）：

```text
ℹ tests 302
ℹ pass 302
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 14738.445542
exit 0
```

F1 第二次負例（Claude 的解析器反證成立）：僅逐行引用時，
`node --test --test-name-pattern='review feedback' tools/run-podcast-delivery-job.test.mjs`
實跑 `tests 1 / pass 0 / fail 1 / exit 1`，原因是 `review.md 出現 3 個 cowork-self-review fenced block`。
加入反引號編碼後，`node --test tools/run-podcast-delivery-job.test.mjs` 為 `tests 16 / pass 16 / fail 0 / exit 0`；上列 302 項核心回歸亦已於此修正後重跑。

排程整合與交接收據回歸：
`node --test tools/run-podcast-production-tick.test.mjs tools/lib/cowork-handoff-receipt.test.mjs`

```text
ℹ tests 29
ℹ pass 29
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4583.799709
exit 0
```

讀回已安裝 plist：`com.jiucai.podcast.cards` 的 `StartInterval=600`，指向本機 `podcast/tools/podcast-card-trigger.sh`，再跑 `run-podcast-production-tick.mjs`，其 import 是本次 delivery 程式。未改 plist、未 kickstart、不冒稱自然排程已跑成功。

## 受審檔案

|檔案|bytes|SHA256|
|---|---:|---|
|tools/run-cowork-handoff.mjs|20850|ec190eba059e2258389921d4c3caf5224164307e2e051cb383caa41f2168ded5|
|tools/run-cowork-handoff.test.mjs|34143|eef5c760c53a4a743906291c5bd3713c069775ae523c59eca775db7f798417ee|
|tools/run-podcast-delivery-job.mjs|25163|50fe634d8a69243e96f43636903d73c530d34cf7a2bcf7edf866a31b5b5e0e85|
|tools/run-podcast-delivery-job.test.mjs|20089|66074b47ad3da2304f7cb68c6e345cf1005ac21fa4d707e7a5d4f8c73f3ee69a|
|tools/check-ep-deliverables.mjs|26881|aa0f50339a83619082d23d4a2ba5dd311481177e56dd16057e26e3852efd79b0|
|cowork-workflow.md|57533|0ed5fa24ef1e0d653213607dc9b7d7d0a38f266c9f381d15031eaebaf3baba7f|
|../package.json|4224|3bd85cf93b2fbd05a3d96172e33b051c9a7988e9e63764c49467ce978ebd2aa7|

檔案原本已有其他未提交變更；SHA 是整檔版本，不稱所有 diff 皆由本輪新增。不 commit／push／部署。

EP55 原稿 SHA `13ef742398413928bb2b70f6f22074ddafe44fbd8b1174abd7dcc657fffbfe22`；標題 `7405e3b8d828a42b5f3066be07e73f4776e761f24274206b1d0a48aebbea5a82`，本輪讀回未變。

## 互審與外部邊界

Claude Code 透過正式 wrapper `launch-claude.sh --local` 執行 fix-review-brief，已回覆 F1／F2／F5／F7／F10 全 ACCEPT。其原件為 workspace `.tmp/cowork-shell-boundary-20260917/claude-fix-review.md`，獨立 93／93、核心 302／302；隔離 mutation 8 項被測試擋住，另 1 項只移除人讀引用前綴，實體化仍生效，沒有破壞不變式。隔離基準有 4 項因未複製根目錄語料而紅，逐項比較新增失敗，未把該基準冒稱全綠。

實質交鋒：Claude 的 fence 解析器反證成立，Code 修正；Claude 撤回「每版重置輪次」建議，保留每集兩輪費用上限。雙方最終均確認 `deliveryInputs` 已列 `cowork/recording-completed.json`，錄音 gate 期間新增 marker 會在 Notion 前被擋下；不誇稱跨程序原子性或已開始的遠端寫入可回滾。

Claude 提出的 P3「額度耗盡沒有通知」也已補上，最後定點複驗 **ACCEPT**，當版 runner／test／workflow SHA 與上表一致，獨立 delivery test **16／16、exit 0**，合法自審＋兩類預算通知的真 validator 探針仍 `ok=true`、fence 數 1。Codex 在此當版另跑完整核心 **302／302** 與排程／交接 **29／29**，均 exit 0；未把前版 ACCEPT 沿用成當版收據。

兩份 Claude 原文已封存至同目錄 [首輪修復複驗](delivery-retry-claude-review-2026-09-17.md) 與 [最後定點複驗](delivery-retry-claude-closure-2026-09-17.md)。先前讀到尚在產出的 marker 說明草稿，不作最終結論；以封存完成版為準。

`git diff --check` 針對本輪七檔 exit 0。磁碟唯讀檢查可用約 10 GiB；未下載映像或大型原料。互審用完後移除 `.tmp/cowork-shell-boundary-20260917/fixprobe/` 內本輪建立的 13 份 `tools-*`／`tools2-*` 程式拷貝（逐名驗證，無通配刪除）；目錄由 180 MB 降至 220 KB。探針、mutation 腳本與原始輸出都保留，可重建測試副本；沒有刪除來源稿件、原料或審查收據。

本輪沒有 Cowork 的 device_commit_files／CAS 工具。Claude Code 登入恢復不代表已驗證 Cowork 本機 VM 或上行寫入恢復。免 VM inbox 接線仍未啟用；它仍需 Cowork 執行 `review/capability-probe-2026-09-16/README.md` 並交真實工具收據，不能用本機寫檔或 fixture 冒充。此項是外部能力驗證，不需要重寫 EP55。既有排程指向本次修復的檔案，但下一次自然排程與遠端 Notion 寫入仍需實際回執，不能由本輪測試宣稱成功。
