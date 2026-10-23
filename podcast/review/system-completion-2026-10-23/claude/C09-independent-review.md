# C09 獨立唯讀審查

結論：**REJECT** `303e597c72b380d7cb496824eb9a0e4fd6790b8d`，有兩個 consumer 阻擋缺口。這不是詞庫核可、桌面原生驗收或正式驗收。

Base：`ee1f967dab3a0c369d6616fac52178a30d437eaf`。來源取自 Git blob，未 apply／修改編輯者程式；四組 probe 只在 `/tmp` 物化原件與注入故障。機器回執：[C09-independent-review.json](C09-independent-review.json)。未重跑全 suite、未模型／行情／Notion／正式操作。

## 阻擋發現

### N1：同集舊 READY 沒有驗 current source SHA

定位：`podcast/tools/lib/post-transcript-voice.mjs` 的 exit 0 readback 條件（42–43行附近）。條件只有 schema、episode、status、auto_promote，沒有核對候選所引的 current transcript／script SHA。

真 consumer 實證順序：

1. 用該 commit 的真 Python producer、真 consumer 產生 `ep3` READY，回執含 current transcript SHA。
2. 改 `ep3-逐字稿.md` 的實際 bytes。
3. 故障注入：fixture producer exit 0 且不寫檔，沿編輯者自己的 silent-success 負例類型；仍呼叫原封不動的真 consumer。
4. 結果仍 `{ok:true,exit:0,status:CANDIDATES_READY}`；候選檔完全未變，所引 transcript SHA 與 current bytes 已不同，沒有寫 GAP。

原始輸出與兩個 SHA：[N1 probe](N1_SAME_EPISODE_STALE_READY_AFTER_SOURCE_DRIFT.json)。編輯者新增測試把舊 READY 的 `episode` 改成 `ep9`，只覆蓋錯集，沒有覆蓋同集來源已漂移的 stale READY。

最低修正要求：成功讀回也要驗候選的 current source／方法與相依 bytes，或建立可驗的 invocation 收據契約；正常同輸入重跑可冪等。不得只要求輸出 bytes 或 mtime 一定改變，否則會拒絕合法冪等。來源不符必須 GAP 且不留下可被誤讀的 READY。

### N2：合法 JSON `null` 讓非阻擋 hook 拋例外，真 caller exit 1

定位：同檔 readback 的 `receipt.schema` 條件。JSON.parse 可以成功回 `null`，但條件取 property 前沒有 object guard；例外在既有 try/catch 之外。

故障注入：fixture producer exit 0，寫出合法 JSON `null`。真 consumer 拋 `TypeError: Cannot read properties of null (reading 'schema')`，沒有回 `{ok:false,status:GAP}`，候選檔仍是 `null`。

已對真正的 `build-transcript.mjs` caller 實跑相同故障：逐字稿、timing、shorts 與 `transcript-receipt.json` 先寫出，EOF hook 隨後 TypeError，整支程式 exit 1。將 fixture consumer 換回 base 原 blob、同一 null producer 控制組 exit 0，確認是本差分引入的非阻擋回歸。原始 stdout／stderr／exit code：[N2 probe](N2_NULL_RECEIPT_ESCAPES_NONBLOCKING_HOOK.json)。

最低修正要求：readback 的 JSON value 與整段驗證均安全處理；null／primitive／array／壞 shape 或取值錯誤應覆寫 GAP、回 ok:false，不向 caller 拋出。保留已生成逐字稿，cleanup／receipt 寫入失敗也不能逃出 hook。

## 已通過的有界檢查

| 檢查 | 本輪結果 |
|---|---|
| 精確檔案 scope | 6 檔：2 producer／consumer、2直接測試、2報告；沒有超出允許 scope。 |
| R036 五檔 | 對 base／candidate 的 Git blob 各算 SHA，五檔全相同。作者 receipt 只列四 SHA、稱 pre-write 檔未在 checkout 找到；本輪直接對 Git tree 補齊 `podcast/pre-write-transcript-review.md` 的 SHA `7c5d38b36bdc923979cb8d0d23af7783a67ee3153f49d4ea876497a9046d7d9a`。 |
| 無 binding 的 staged | 真 consumer→真 producer 的三個同集 staged／brief，輸出為 `source_limited=true`、`approval=pending`、`auto_promote=false`、`gate_changes=false`；來源仍稱 current staged unverified，不當作錄音時原稿已證。 |
| 廣告／講者／來源漂移 | 真 producer 同時排除 published-audio-source、speakers 與 binding SHA 不符的 staged；真 consumer 回 GAP／ok:false。 |
| 原件與詞庫 | 正向 probe 的 staged、逐字稿及 fixture 詞庫 bytes 前後相同，未回寫詞庫、未改禁語／gate。 |
| caller 對 ok 變化 | 對 candidate 全樹 `git grep runPostTranscriptVoice`：唯一正式 caller 為 `build-transcript.mjs:489`，沒有讀 ok，也沒有 catch hook 例外。正常 GAP 的新 ok:false 不會改它的退出／重試；N2 的 TypeError 會造成部分產物已寫後 exit 1。其他命中只有定義與測試，未見另一條正式重試 caller。 |

兩個通過 probe 的原始輸出：[P1 staged](P1_REAL_STAGED_CANDIDATE_ONLY.json)、[P2 exclusions](P2_REAL_AD_SPEAKER_BINDING_DRIFT_EXCLUSIONS.json)。這四組 probe 是 local fixture 行為證據，不是原生平台或歷史主持人詞庫核可。

## 完整性與下一步

graph symbol 搜尋為空，coverage 明示五條 tools source 在舊 generation excluded；本輪改用 `git show` 精確 commit、完整 diff、原 helper、caller 全樹 grep 與上述實際 probe，不以空圖譜宣稱 caller 不存在。

退回原 owner 對這兩點做一次有界修正，補上同集來源漂移／silent success 與 null／shape 的回歸；再由 root 核同版差分與必要檢查。修正前不建議整合此 consumer。候選 producer 的 staged-only/pending 方向與 R036 保全可保留，但本報告未對詞語、語感、歷史歸屬或正式可用性簽核。
