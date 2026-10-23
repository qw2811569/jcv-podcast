# U27 網頁版主要入口：寫稿 Skill 0.4.0

狀態：`BUILT_NOT_INSTALLED`。這是可 review 的安裝包候選，沒有安裝到帳號、沒有改帳號設定或分享。交換區、session packet、transport 與一般收件 adapter 仍是 proposed／pending；本輪只改前端文字，不宣稱已接通。

- 基底：`p3/system-completion-20261023` @ `c7f988c26f8fa74f236c4b48afe6b7ffe1a45df2`（`git fetch` 後 `git rev-parse origin/...` 與 HEAD 相同）
- 工作分支：`claude/web-primary-entry-6os06p`
- 依據：本人原話「claude網頁版」（requirements U27）、[web-primary-entry.md](../web-primary-entry.md)、`progress.md`、`desktop/desktop-skill-acceptance.json`（0.3 ACCEPT_BUILT_ONLY）、`artifact/root-native-publication-review.json`。C08-R1 被拒的 v2 proof 沒有使用，也沒動任何 gate。

## 只改了 3 個 owned 來源

| 檔 | 改動 |
|---|---|
| `podcast/skills/desktop-writer/SKILL.md` | frontmatter `name` 仍是 `jcv-podcast-desktop-writer`；description 改以「韭菜之聲寫稿入口（Claude 網頁版為主，桌面版可攜相容）」開頭，兩句 trigger 原樣保留。新增〈在哪裡用〉：網頁版一次設定（安裝 Skill、啟用 Code execution and file creation、連授權私人交換區），桌面版為未來相容；接線未完成時只回「待接線」。待接線條件補上「不拿對話附件、Project 檔、GitHub 同步檔或任意 repo 副本冒充正式資料」，也不要求填雜湊。自審段補「只寫正文實句與看得到的 metadata 原值」、「換對話／從網頁換到桌面不重置次數或 nonce」，以及比較意圖時兩臂／當版 gate／每稿 0→1／本人 nonce／已錄保護由程式把關、網頁入口不是旁路。主筆權威仍指向 canonical cowork-workflow，換入口不等於主筆切換。R043／R044／R045／R049／R069／R070／R071 段落文字沒動。 |
| `references/delivery-contract.md` | 狀態保留 `PROPOSED_PRODUCER_NOT_IMPLEMENTED`，加註「網頁版 adapter：`PENDING`」。新增〈主要環境與相容環境〉表，明分組織已設定／某對話已啟用／本人網頁對話實際讀寫三層；Project／GitHub 同步不是投稿；Google Docs 轉換後正文不等於原 UTF-8 bytes。新增〈收件路線〉：一般集沿既有 generic Cowork inbox（`cowork-inbox/1`），有比較意圖才走兩臂。交換區結構、session-packet 欄位、三原件規格、落差紀錄沿用。 |
| `references/source-manifest.json` | `skill_version` 0.4.0；`base_commit` c7f988c…；authored 重釘 5386 bytes／`99c2d3b4…00f6`；provenance 追加 `web-primary-entry.md` 3775 bytes／`f27f64fb9f1d28c02137d869cf6911e6730c6234e0b7019f9e878cbf1f1f92ba`（程式實算）。canonical 8 份與摘錄的 pin 不變。 |

Skill 與交付契約都沒有寫進固定集號或日期（builder 的 `FIXED_EPISODE` 檢查通過）。builder 與測試沒動。

## 新 zip

| 項目 | 值 |
|---|---|
| 檔名 | `jcv-podcast-writer-0.4.0.zip` |
| bytes | 157736 |
| SHA256 | `ddcb41eeb22e7ce4993a66c03b182fc5cabd103988af2625ae5ac6bb8225f6c4` |
| 檔數 | 12（逐檔 SHA 見 `build-receipt.json`；zip 內根目錄仍是 `jcv-podcast-desktop-writer/`） |
| SKILL.md SHA | `a203cf7cf330a69c3201e356d25b660d04c0a58668be40f2b5f7e50194c89dca` |
| source-manifest SHA | `2436ec7324d5771537cc10f3713c771d1f1aa107fecee43bb521452eb8bcebbc` |
| toolchain | Python 3.13.16、zlib 1.3；第二次重建 bytes 相同 |

0.1／0.2／0.3 zip 與所有舊報告原 bytes 保留（`git diff c7f988c -- desktop/` 為空）。

## 驗證 console

```
$ python3 -I podcast/tools/build-desktop-writer-skill.test.py -v
...（21 項逐一 ok）
Ran 21 tests in 1.926s
OK
exit=0

$ python3 -I podcast/tools/build-desktop-writer-skill.py --source-root . \
    --output podcast/review/system-completion-2026-10-23/web/jcv-podcast-writer-0.4.0.zip \
    --receipt podcast/review/system-completion-2026-10-23/web/build-receipt.json
exit=0                                  # stdout 與 build-receipt.json 逐 byte 相同
$ python3 -I podcast/tools/build-desktop-writer-skill.py --source-root . --output <scratch>/rebuild/second.zip --receipt <scratch>/rebuild/receipt-2.json
exit=0
$ sha256sum
ddcb41eeb22e7ce4993a66c03b182fc5cabd103988af2625ae5ac6bb8225f6c4  .../web/jcv-podcast-writer-0.4.0.zip
ddcb41eeb22e7ce4993a66c03b182fc5cabd103988af2625ae5ac6bb8225f6c4  <scratch>/rebuild/second.zip
cmp: identical；兩份 receipt 除 zip_name 外相同

$ unzip -l jcv-podcast-writer-0.4.0.zip   → 12 files, 336895 bytes

# 逐 byte 核對（zip 內 vs repo 原檔 vs 0.3 zip）
8 canonical：zip==repo true、zip==0.3 true（每一份）
owner-rulings 摘錄 R043/R044/R045/R049/R069/R070/R071：等於 repo 原行依序、等於 0.3；sha 92679ab6…9fec
git diff --quiet c7f988c -- podcast/tools podcast/*.md podcast/decisions → 無差異

# 負向（exclusive output 與 outbox 邊界）
--output <ex>/exchange/outbox/x.zip            → OUTPUT_IN_EXCHANGE_OUTBOX:<ex>/exchange/outbox  exit=2
--output <ex>/exchange/outbox/r0/x.zip         → OUTPUT_IN_EXCHANGE_OUTBOX  exit=2
--output <ex>/exchange/outbox/r0/deep/x.zip    → OUTPUT_IN_EXCHANGE_OUTBOX  exit=2
--output <ok>/y.zip --receipt <ex>/exchange/outbox/r0/r.json → OUTPUT_IN_EXCHANGE_OUTBOX exit=2；<ok> 仍為空
--output <ex>/handoff/r1/x.zip（該層有 broadcast-script.md） → OUTPUT_IN_EXCHANGE_OUTBOX:<ex>/handoff/r1 exit=2；原件不變
--output web/jcv-podcast-writer-0.4.0.zip（已存在） → OUTPUT_EXISTS exit=2
find <ex> -type f → 只剩原本那一份 broadcast-script.md
```

## 原生能力只讀快照

見 [native-capabilities-readonly.json](native-capabilities-readonly.json)，分三層：

- **組織已設定**：19 個 enabled Skills，沒有 Podcast 寫稿入口（關鍵字 podcast／jcv／韭菜／writer 查無）；Google Drive、Notion 為 connected；沒有 GitHub connector 列出；plugins 0。
- **本 Cloud 對話已啟用**：Drive／Notion 工具未載入（`enabledInChat:false`），沒有呼叫任何 connector；沒有安裝 Skill、改設定的工具，也沒嘗試。
- **本人之後的網頁對話**：Skill 是否已裝、Code execution 是否開、Drive 在那個對話是否啟用、交換區範圍與讀寫來回，全部 **未知／未接線／未測**；不能用本 cloud session 代證。

沒有讀憑證或無關文件、沒有對其他 app 或人送訊息、沒有請本人去找 Allow。

## 尚待

1. root 獨立審 0.4 包與文字。
2. 本人帳號經 Customize → Skills 安裝（審過後另行處理）。
3. 私人交換區 provider／範圍接線與原生讀回；session packet producer、transport、一般 generic Cowork inbox adapter。
4. 比較線重新證明（C08-R1 維持 REJECT）。
5. 本人網頁對話一次真讀包 → 交稿 → 程式收件的正例與錯集／重送等負例。
