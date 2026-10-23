# C08 桌面主筆 Skill：outbox 邊界定點修正

狀態：`BUILT_NOT_INSTALLED`。Claude 桌面原生能力仍是 **unknown**；本輪未安裝帳號 Skill、未發 Artifact、未讀憑證。局部 tests 通過不代表桌面已接通。

- 基底：`p3/system-completion-20261023` @ `084246953f12948cff387ddf87c154f6bad22ed2`
- Seed：`7edd4851b4068a014f6e2398795be4b54ca7b98c`（`claude/desktop-writer-skill-ofntij`）的 9 個檔，原 bytes 取回（commit `6c2f278`），沒有 merge 該分支，也沒帶入其他檔。
- 退件依據：[pi-desktop-skill-native.json](../pi-desktop-skill-native.json)，thread `85097975-3309-46f1-902e-d11291bb655e` REJECT。唯一阻擋：`check_output` 只看直接上層目錄有沒有原件檔名，所以空的 `outbox/`、`outbox/r0/` 或更深的子目錄都還能寫入 zip。

原本的 [desktop-skill-result.md](desktop-skill-result.md)／[.json](desktop-skill-result.json)、[native-capabilities-cloud.json](native-capabilities-cloud.json) 與 `jcv-podcast-desktop-writer.zip`（`0b7da908…78c1`）都保留原 bytes，沒有改寫。新證據在本檔、[desktop-skill-fix-result.json](desktop-skill-fix-result.json) 與新 zip `jcv-podcast-desktop-writer-0.2.0.zip`。

## 修正內容

`podcast/tools/build-desktop-writer-skill.py` 新增 `outside_exchange_outbox()`。zip 與 receipt 都走同一個 `check_output`，檢查順序如下：

1. 路徑沒有 `..`，副檔名正確。
2. 輸出路徑上的每一層都不能是 symlink（沿用原規則）。
3. 交換區邊界：輸出路徑的任一上層（字面路徑與 resolve 後都查）只要名稱是 `outbox`（不分大小寫），或含有四個原件固定檔名中的任一個，就回 `OUTPUT_IN_EXCHANGE_OUTBOX:<該層>`。所以空的 outbox 根目錄、`r0` 與任意深的子目錄都會擋下。
4. 原有的 `OUTPUT_EXISTS`、`OUTPUT_PARENT_MISSING`、`OUTPUT_INSIDE_SKILL_SOURCE`、`OUTPUT_OVERWRITES_SOURCE` 不變。

`build()` 會先把 zip 與 receipt 兩個輸出都檢查完，才開始寫入；寫入仍用 exclusive create（`xb`）。一般的 artifact 目錄照樣可用，連 outbox 之外名為 `r0` 的目錄也能輸出。

## Skill 引用（0.1.0 → 0.2.0）

- `source-manifest.json`：`skill_version` 改為 `0.2.0`，`base_commit` 改為實際基底 `0842469…`。owner-rulings 摘錄新增 R070 原行（1049 bytes，line SHA `b5f2f5410e8dfe5ab1e7a65262ff258d9f2bcf482ac740a21c1932865f9ba10d`）。整份摘錄 R043/R044/R045/R069/R070 共 7345 bytes，SHA `a8f58aff0e475ff06bb6d10aeb9045a28a28fc05687eb16eb544c4dfe8fd5328`。以上 bytes 與 SHA 都是程式從 `podcast/decisions/owner-rulings.jsonl` 算出。
- 8 份 canonical 在此基底與 0.1.0 的釘版逐 byte 相同，所以沒有重新釘版。`delivery-contract.md` 與 provenance 也沒動。
- `SKILL.md`：維護責任明寫為依 R045（取代 R036）；R069 末尾引用 R036 的部分已由 R070 更正為依 R045。R070 是對既有裁示的引用更正，不是新的本人裁示。R069 禁用英文直譯的規則保留原文。
- R036 五檔、owner-rulings、canonical 都沒動。

## 新 zip

| 項目 | 值 |
|---|---|
| 檔名 | `jcv-podcast-desktop-writer-0.2.0.zip` |
| bytes | 155531 |
| SHA256 | `3524bdea811d1d26ca64d5e2148b522a50af82f3663675fcf018ad715a9561cb` |
| 檔數 | 12（逐檔 SHA 見 fix-result.json 的 `build_receipt.files`） |
| SKILL.md SHA | `5c1ec9dd4c9ab8ddee3f8e01a266087ae15f5d49a652ac990f0e1e3561c6521d` |
| source-manifest SHA | `9989f012909debffd7f9b24cafa763c2ec6a6827346521ce22c42f1441f26448` |
| toolchain | Python 3.13.16、zlib 1.3；重建第二次 bytes 相同 |

## 測試

原有 17 項加上新的 4 項真 CLI 測試（以 subprocess 跑 `python3 -I build-desktop-writer-skill.py`，核對 exit code、stderr 錯誤碼與執行後的檔案樹）：

1. zip 輸出到空的 `outbox`、`outbox/r0`、`outbox/r0/drafts`、更深一層，以及 `OUTBOX`：全部拒絕，檔案樹前後相同。
2. zip 輸出到一般目錄、receipt 指向上述各層：全部拒絕，zip 也沒有先寫出。
3. 上層有原件時（`outbox/r1/`，以及不叫 outbox 但含原件的 `handoff/r0/`），往該層或子層輸出 zip 或 receipt 都拒絕，原件 bytes 不變。symlink 別名指向 outbox 時回 `SYMLINK_FORBIDDEN`。輸出已存在、voice-lexicon／editorial-method 漂移、R070 原行被改，也都照樣拒絕。
4. 一般 artifact 目錄（含 outbox 外的 `r0`）用暫存 root 與真 repo root 各 build 一次：bytes 相同；stdout 與 receipt 一致；8 份 canonical 逐 SHA／bytes 與原件一致；五行裁示摘錄等於原檔對應行，順序也相同。

變異測試：新測試跑在被退件的 7edd485 builder 上，4 項 CLI 測試有 3 項 FAIL，都是 outbox 案例；第 4 項正常 build 在新舊 builder 上都通過。

### Console

```
$ python3 -I podcast/tools/build-desktop-writer-skill.test.py -v
test_cli_normal_artifact_dir_builds_twice_same_bytes_against_canonical ... ok
test_cli_outbox_ancestor_originals_untouched_and_old_refusals_hold ... ok
test_cli_receipt_into_outbox_refuses_before_zip_is_written ... ok
test_cli_zip_into_empty_outbox_root_revision_or_deeper_refuses_without_writing ... ok
Ran 21 tests in 2.029s
OK
exit=0

$ python3 -I podcast/tools/build-desktop-writer-skill.py --source-root . --output podcast/review/system-completion-2026-10-23/desktop/jcv-podcast-desktop-writer-0.2.0.zip --receipt scratch/rebuild/receipt-1.json
exit=0
$ python3 -I podcast/tools/build-desktop-writer-skill.py --source-root . --output scratch/rebuild/second.zip --receipt scratch/rebuild/receipt-2.json
exit=0
$ sha256sum
3524bdea811d1d26ca64d5e2148b522a50af82f3663675fcf018ad715a9561cb  podcast/review/system-completion-2026-10-23/desktop/jcv-podcast-desktop-writer-0.2.0.zip
3524bdea811d1d26ca64d5e2148b522a50af82f3663675fcf018ad715a9561cb  scratch/rebuild/second.zip
155531 podcast/review/system-completion-2026-10-23/desktop/jcv-podcast-desktop-writer-0.2.0.zip
cmp: identical
$ builder --output <exchange>/outbox/x.zip ; r0/x.zip ; r0/deep/x.zip ; receipt into r0 (empty dirs)
OUTPUT_IN_EXCHANGE_OUTBOX:scratch/ex/exchange/outbox
exit=2
OUTPUT_IN_EXCHANGE_OUTBOX:scratch/ex/exchange/outbox
exit=2
OUTPUT_IN_EXCHANGE_OUTBOX:scratch/ex/exchange/outbox
exit=2
OUTPUT_IN_EXCHANGE_OUTBOX:scratch/ex/exchange/outbox
exit=2
$ find exchange ok.zip
.
./exchange
./exchange/outbox
./exchange/outbox/r0
./exchange/outbox/r0/deep
```

`scratch/` 指本 session 的暫存區，不在 repo 內。

## 仍未完成（不因本輪修正改變）

- 帳號安裝與 `ListSkills` 讀回、桌面原生觸發與授權 folder 讀寫：**unknown**。
- session packet／交換區 producer 與 transport（DT1／DT3）尚未實作；`ep65-app-intake.py` 仍不接受本 Skill，程式端的 SHA adapter 也還沒有。
- 原結果中「19 個帳號 Skill／51 份 Artifact」只是 cloud session 當時的列表快照，不能當桌面安裝證據。
- 本測試尚未接進 CI（root 範圍）。
- 觀察，未處理：`owner-rulings.jsonl` 的 R049 以 `supersedes: R045` 收窄了 R045 的 operationalized。本票依指示只引用 R045／R070，是否把 R049 一併納入摘錄，請 root 判斷。
