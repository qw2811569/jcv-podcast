# C05／C06 唯一 R1 同點復驗：ACCEPT_NARROW

**只接受 root recovery 所列當版六檔 source 的窄工程範圍。原 R1／R2／R3 三個反例已關閉，必要正向已實跑。** 不代簽整個 C05/C06、EP64 九 refs、prior-debt producer、native/formal 或 system Done。原 Pi REJECT 與全部舊原件保持唯讀，沒有改判／覆寫歷史收據。

完整 pins、判斷條件及證據索引見 [JSON](C05-C06-R1-pi-review.json)；新原件在 [C05-C06-R1-pi-review/](C05-C06-R1-pi-review/)。沒有實作／自修、Git、再派模型、網路、VM 或正式操作，也沒有重跑三份 suite。

## 三個原反例

| 原反例 | 同點復驗結果 |
| --- | --- |
| **R1：raw SHA 漂移，due 假 READY** | 同一合法 W08 fixture，baseline 真 due CLI exit0、真 resolver 接受；改 raw bytes 後，**CLI exit3、resolver 同樣拒絕 source SHA 漂移**。missing raw／bytes 不符也雙拒。 |
| **R2：9 月 relabel／empty refs／錯星期** | 原 9/29 due＋9/30 result＋empty refs，以及單獨 empty refs、`2026-10-27(Fri)`，**真 CLI／resolver 全拒**。另核舊 raw 配新 result、錯 week、自審、2/30、超過 target 的未來結果，均拒。 |
| **R3：outer 合法、inner 跨集舊內容** | 真 author 重新 capture **1 次**；正確 refresh 可用，refresh 又錯集則 unavailable。兩種情況都**不把 foreign sentinel 送進 model spies**；原 cache 檔保留。 |

來源：`G1.result.json`、`G2.result.json`，各自的 `.run.json` 保存實際 argv/cwd/exit，stdout/stderr 完整保留。Probe exit0 只代表完成觀測；上述結論依真 consumer 回傳與提示內容，不依 exit0 猜通過。

**日期 cutoff 的必要區分：** 10/28 結果在 T−1 的 10/27 CLI 被拒；錄音日 resolver 的上限原本就是 10/28，因此允許 target day，這不是同一 cutoff 下的矛盾。超過 target 的 10/29 結果則兩者都拒。

## G1：不是只有 helper／sections 綠

用新 `/tmp` 的 **synthetic ep67／W08／10-28** 完整資料形狀，實跑：

`buildCoworkBrief → writeCoworkBrief → checkCoworkBrief → authorContext`

- **Research：83 inputs，真 checker `ok:true`。Writing：84 inputs，真 checker `ok:true`。** 中間經真方法快照／source-freeze，沒有 mock brief、strategy、materials 或 market checker。
- 兩 phase 的 adoption raw／result／Q4 receipts 相同；採用日為 **2026-10-27(Tue)**，正文語意為 W08 已複審採用，使用本次 synthetic 三尺，不抄 W04 三尺冒新證據。
- authorContext 沿既有設計省略逐筆機器 hash/bytes，**不是新增漏接**：兩 phase 都保留全部 input paths，`derived_from.required_inputs_sha256` 實算等於權威 brief 的完整 receipts digest，raw source path 可達，當週日期與採用語意可見。
- 正常財務 branch 綁定成功；候選由真 `resolveMaterialCandidates` 決定，市場／正式族群榜與雙市場 raw 由真 checker subprocess 驗。財務 raw 明標 synthetic；同 P3 既有持倉 ledger 只複製 exact bytes，沒有捏造本人交易。
- **Provisional research 也真 build/check/context 通過**（81 inputs），沒有 adopted result receipt，語意明示暫定，未造成研究循環門檻。
- IMAP 由真 producer 建 **deferred** edition，兩 phase 都不產排名。原 W04 結果仍被真 resolver 接受；沒有另宣稱本輪重播了所有 frozen W04 brief bytes。
- 最後只改 scratch raw；**兩 phase 真 builder 都拒收，真 checker 都 `ok:false`／source SHA 漂移**。不是只檢查共用 helper。

這些是工程 fixture 正例，不是 native ep67 或真當週採用決議。完整 refs 未刪除，writing 多出的 input 沿既有 research-pack 語義。

## G2：合法 body 仍可用，已錄保護不退步

- 使用符合 `public-release-context.py:build_context` 的 **episode／air_date** body，不強加 producer 沒有的 window／attempt／timestamp：同窗 research＋writing **capture1、model spies2、writing reused=true**。
- 另測有原 captured_at 的合法 body，writing 保留原 timestamp，不把本次檢查時間冒 capture。
- 錯 air_date／cutoff／inner window、未來／不可解析 captured_at 均不把 invalid sentinel 當有效公開內容送模型。
- 跨原既有 window 的成功／失敗刷新都 capture2；失敗明載 unavailable，舊檔 SHA、usage-history 前綴保留。model spies 是原流程的 2＋1，沒有增加額度或更改 attempt/window 規則。
- **EP65 真 `inspectCoworkHandoff`＋真 author**：合法 direct-user-message marker、無 binding，`RECORDED_PROTECTED`，**capture0／model0／fixture 全檔 SHA 不變**。

公開 context 案沿既有測試的 staged lifecycle inspector；只有 EP65 使用真 inspector。被測 `runAuthorJob` 未替換；不把這組 orchestration fixture 冒充「完整 author＋真 brief gate」整合驗收。

## Suite 與環境：精確保留，不湊全綠

作者原 stdout 確為 **330 tests／329 pass／1 fail、exit1**。唯一失敗是 test247，`run-podcast-author-job.test.mjs:902`「本機 Claude launcher 的 opt-in JSON 模式真的傳給 CLI」，在 **line926 `resolveWorkspaceRoot` 報 `PODCAST_WORKSPACE_ROOT_UNSET`**，發生於 launcher spawn 前。

因此這是外部 workspace 未設定的環境阻擋；**不是 330 全綠，也不能據此斷言已呼叫 launcher 後發現檔案不存在**。本輪沒有為湊綠重跑 suite／執行真 launcher。

真 market checker 需要的 Ajv，僅透過新 harness resolution hook 唯讀載入已授權 P3 `node_modules` 的 **Ajv 8.20.0** 與 transitives，未 npm install、未寫 node_modules、未 import 其他 repo code。Ajv package manifest 前後 SHA 相同；真 checker 成功，不是 mock。

## 保全與 fixture 修正紀錄

- 共用 context **PASS／revision84**；cwd／host 為指定開發 worktree／`jcv-code-dev…`。
- 真 full diff **248183 bytes**，SHA **`ea5a4a8a95550509d8927bb4d809e6282beeba36eb7ebdd8c68b50d72132359e`**，核 **21 個 anchored headers**。root exact-base 重建／套完整 diff 的 provenance 沿 recovery；本 reviewer 沒有再 Git/apply，也不拿 docs HEAD 冒六檔 pin。
- **六檔皆吻合使用者／recovery final pins，前後相同。61 個 scope 原檔 before/after 完全相同**，包含原 Pi REJECT／全部原證據、作者 R1 全部原件及相關權威資料。其他人的新增不納入污染判定。
- 兩組 harness；G1 只修 reviewer 自己的 fixture/setup：抽取語法、Markdown receipt、歷史 registry 缺項、10/23 已休市的 baseline→10/22、舊 9/9 scratch deferral→真 producer 的10/28 edition，以及補正常 calendar／財務 closure。初始錯誤另存，**沒有把無效 baseline 當產品回歸，也沒有修 consumer/source**。
- Calendar 使用既有 fixture exact bytes，未改日曆／policy。依賴 hook 初版 URL 對 CJS 的解析錯誤也留原 stderr，最後改為正常實體路徑載入，未改 checker。
- Landlock 只允許新 `/tmp`／本新證據目錄寫入，另允許 `/dev/null`；子程序繼承 connect/sendto/sendmsg/sendmmsg deny。capture/model 僅 I/O spies。真 upstream／FinMind／model／正式 writes 均 0。新證據每檔 ≤1MiB。

## 仍是依賴 GAP，不因三 RED 修復而升格

1. **EP64_NINE_REFS_POSITIVE_UNPROVEN／ENTRYPOINT_NOT_RETAINED／EXACT_BYTES_NOT_RECOVERED**：本輪未擴掃、fetch 或重建 EP64。歷史 native metadata 證 target MARKET **exists=true／1741145 bytes／SHA `0ddf1a36f600b2cd6857cc8f3fe86912e4bc5089f868b0b36988194e94f877c6`**；exact bytes 尚未回收。**不再把舊 packet/local lookup 缺件寫成正式原件不存在**；之前不完整 strategy closure 也不是 EP64 被判不合法。
2. **PRODUCER_NOT_CONNECTED／REMAINING_GLUE**：prior-debt canonical production producer 仍未接。沒有拿 fixture metadata、人工原稿或 reader 存在冒充已接完／本人 PASS；actual／母體／settlement 權威不變。
3. **真 W08 adopted／native ep67 未提供**：本輪只證 synthetic 工程路徑。

**最終：ACCEPT_NARROW，限 JSON 的六個 exact source pins 與已證上述工程行為。到此停止；不開第二輪 fix、不改 budget、不進 integration3，也不代整票完成。**

重跑本輪兩個小 probes（只寫新 review 證據及新 `/tmp`，不動原 Pi／作者 R1）：

```sh
E=podcast/review/system-completion-2026-10-23/cloud/C05-C06-R1-pi-review
python3 "$E/run.py" G1 node --import "./$E/dependencies.mjs" "$E/G1.mjs"
python3 "$E/run.py" G2 node "$E/G2.mjs"
```
