# T 原唯一 R1：完整超長 Pi supplied-text 封件

狀態：PREPARED_NOT_SENT_FULL_OVERSIZE_AUTHORIZED。觀察 UTC：2026-10-24T19:44:31.793573+00:00。原 R1 已用；本封件 0 Pi／Cloud／產品測試／修碼／apply。Root 已移除 122KB 製備目標，由 Root 選擇現有 stdin／same-session／Read 接線；本 agent 不派送。

完整原件 `supplied-text-full-r1-recheck.txt`：424669 UTF8 bytes／399369 Unicode codepoints／399369 UTF16 units；SHA256 `651229d011b95be3fb4075b5dc6daefa045361173e2aeb0cb5a86000f44b4283`。

## 完整 packet 閱讀地圖

以下行號指 sealed supplied-text 原件，byte offset 為 zero-based。各段 bytes／SHA 與完整來源在 `packet-reading-map.json`、`validation-receipt.json`。

| 段 | 內容 | 行 | byte offset／長度 |
|---|---|---|---|
| S1 | REVIEW ROLE AND FACT BOUNDARY | 3–8 | 52／1803 |
| S2 | CURRENT ORIGINAL R1 WORK ORDER FULL | 13–92 | 1963／13780 |
| S3 | ORIGINAL T SCOPE/DONE WORK ORDER FULL | 97–155 | 15859／6073 |
| S4 | ORIGINAL INITIAL PI REPORT FULL | 160–172 | 22044／2407 |
| S5 | ROOT COMMON UNSPENT ORIGINAL R1 RULING FULL | 176–202 | 24569／5127 |
| S6 | ACTUAL R1 CURRENT EXECUTION PREAMBLE FULL | 207–209 | 29824／1470 |
| S7 | ACTUAL R1 ROOT SOURCE TRANSPORT RECEIPT FULL | 214–251 | 31423／2643 |
| S8 | ORIGINAL COMMON CLOSED4/7/LEAF CONTRACT FULL | 256–290 | 34198／6625 |
| S9 | ADOPTED COMPANION WIRE CONTRACT FULL | 295–359 | 40947／3869 |
| S10 | ALL FIVE SOURCE/TEST U3 HUNKS FULL | 364–637 | 44931／22066 |
| S11 | SIX FILE VERSION AND HUNK RECONSTRUCTION FULL | 642–763 | 67122／5888 |
| S12 | NECESSARY NATIVE AND FROZEN SOURCE CONTEXT FULL | 768–2735 | 73148／112259 |
| S13 | SOURCE CONTEXT PINS FULL | 2740–2908 | 185524／5857 |
| S14 | REAL FOUR-RUN VERSION/ARGV/TIMING/TAP LEDGER FULL | 2913–3228 | 191500／12605 |
| S15 | ALL 48 NATIVE AUTHOR EVIDENCE FULL UNIQUE PAYLOADS WITH EXACT ALIASES | 3233–7576 | 204269／219849 |
| S16 | REVIEW END BOUNDARY | 7581–7581 | 424252／376 |

## 需要 Root 複讀的新增部分

S1 是本次 review role／事實界線；S12 補實際 required/error、write/promotion/index/terminal/population、atomic helper、catch/finally、三 test scope 與 frozen callee。B.purpose 真 schema 已存在，不能將欄位存在當 bug；需判每 operation 選值與 actual demand range。S14–S15 是原 R1 真 raw 及版本鏈；不以作者 selfreport 代原件，也不回填首次實作缺件。所有 Root 問題保留為獨立判碼，不預先代 Pi 裁決。

Context 精確行段見 `source-context-pins.json`：record-missed 全檔1–153；settle 57–160／333–555；compute 1–145／570–650／1241–1319；record-missed test 全檔；compute test import closure1–145；未改 settle test 全檔1–585；K2 B/schema/range/PIN/leaf；lineage callee 全檔。三產品及二 changed tests 的所有增刪行在 S10 完整 U3，`hunk-reconstruction-pins.json` 證明 raw +/- 行與 new blob 重建 exact。

## 真執行與未證範圍

| 真命令 | PID | start UTC | end UTC | exit | tests／pass／fail／skip |
|---|---|---|---|---|---|
| dev-1 | 5948 | 2026-10-24T19:01:14.854277193Z | 2026-10-24T19:01:26.559179482Z | 1 | 53／17／36／0 |
| dev-2 | 6376 | 2026-10-24T19:02:27.712492067Z | 2026-10-24T19:02:45.317431147Z | 1 | 53／52／1／0 |
| dev-3 | 6925 | 2026-10-24T19:03:25.276482881Z | 2026-10-24T19:03:42.035680964Z | 0 | 53／53／0／0 |
| final | 7512 | 2026-10-24T19:03:53.142570390Z | 2026-10-24T19:04:10.254120397Z | 0 | 53／53／0／0 |

四輪完整 Node22.22.2 argv.nul（214B）／cwd／runtime／stderr／start/end／PID／exit 都保。dev1 36 FAIL、dev2 1 FAIL、dev3/final 53 PASS。四輪 before/executed/after 各48 pin 相等；final own6 等 native5＋d340 unchanged settle test。snapshots 裸 array 無建立 UTC，相等不能獨立證明建立 chronology。作者 report 明列四 bound normal、每 effect 兩 OS 與 actual effect/readback 等仍 PENDING；既有 53 PASS 不能代全 T Done、43rows／90groups 或 source 接受。

## 原件精確去重索引

48 native evidence 全保存；29 個全 byte 相同 payload 各全文一次，其餘只 alias，沒有 distinct-line 去重或裁 FAIL／footer。NUL argv 以完整 JSON escaped string（含 trailing NUL）可逆呈現，另附完整 argv array。所有 stdout 逐 byte 全文保存，包含所有 PASS、FAIL、footer；不是節錄。

| RAW ID | packet 起行 | 原件 bytes | aliases（native-author-originals 下） |
|---|---|---|---|
| RAW-001 | 3233 | 214 | dev-1/argv.nul, dev-2/argv.nul, dev-3/argv.nul, final/argv.nul |
| RAW-002 | 3239 | 31 | dev-1/end-utc.txt |
| RAW-003 | 3245 | 2 | dev-1/exit.txt, dev-2/exit.txt |
| RAW-004 | 3251 | 5 | dev-1/pid.txt |
| RAW-005 | 3257 | 92 | dev-1/runtime.txt, dev-2/runtime.txt, dev-3/runtime.txt, final/runtime.txt |
| RAW-006 | 3265 | 8098 | dev-1/source-after.json, dev-1/source-before.json, dev-1/source-executed.json |
| RAW-007 | 3512 | 31 | dev-1/start-utc.txt |
| RAW-008 | 3518 | 0 | dev-1/stderr.raw, dev-2/stderr.raw, dev-3/stderr.raw, final/stderr.raw |
| RAW-009 | 3523 | 103253 | dev-1/stdout.raw |
| RAW-010 | 5584 | 31 | dev-2/end-utc.txt |
| RAW-011 | 5590 | 5 | dev-2/pid.txt |
| RAW-012 | 5596 | 8098 | dev-2/source-after.json, dev-2/source-before.json, dev-2/source-executed.json |
| RAW-013 | 5843 | 31 | dev-2/start-utc.txt |
| RAW-014 | 5849 | 14616 | dev-2/stdout.raw |
| RAW-015 | 6205 | 31 | dev-3/end-utc.txt |
| RAW-016 | 6211 | 2 | dev-3/exit.txt, final/exit.txt |
| RAW-017 | 6217 | 5 | dev-3/pid.txt |
| RAW-018 | 6223 | 8098 | dev-3/source-after.json, dev-3/source-before.json, dev-3/source-executed.json |
| RAW-019 | 6470 | 31 | dev-3/start-utc.txt |
| RAW-020 | 6476 | 13765 | dev-3/stdout.raw |
| RAW-021 | 6814 | 31 | final/end-utc.txt |
| RAW-022 | 6820 | 5 | final/pid.txt |
| RAW-023 | 6826 | 5752 | final/post-final-readback.txt |
| RAW-024 | 6880 | 10978 | final/source-after.json, final/source-before.json, final/source-executed.json |
| RAW-025 | 7175 | 31 | final/start-utc.txt |
| RAW-026 | 7181 | 13766 | final/stdout.raw |
| RAW-027 | 7519 | 2417 | input/authority-verification.txt |
| RAW-028 | 7535 | 174 | input/environment.txt |
| RAW-029 | 7545 | 2976 | report.md |

## 37 個真 FAIL 入口

| 輪 | test | packet 行 | 原名 |
|---|---|---|---|
| dev-1 | 1 | 3528 | fixture 靜態依賴閉包完整；漏 transport 或 threshold 必須失敗 |
| dev-1 | 2 | 3580 | EP46 uses source per-call issuance profiles, then auditable target rulings |
| dev-1 | 3 | 3630 | Q4 return-band profile is wired through the runner and disables large-hit upgrade |
| dev-1 | 6 | 3692 | EP49+ missing reveal-adjudication blocks even when target forecast-contracts exists |
| dev-1 | 7 | 3752 | EP49 valid reveal-adjudication computes without target forecast-contracts |
| dev-1 | 8 | 3802 | EP49 reveal-adjudication rejects agent authority |
| dev-1 | 9 | 3862 | EP49 reads owner rulings and target-side profiles only from reveal-adjudication |
| dev-1 | 10 | 3912 | EP49 reveal-adjudication cannot carry current-episode call contracts |
| dev-1 | 11 | 3972 | EP48 keeps explicit legacy combined compatibility |
| dev-1 | 12 | 4022 | quadrant display cannot select a scoring profile |
| dev-1 | 13 | 4072 | --write is byte-for-byte deterministic across repeated runs |
| dev-1 | 14 | 4122 | --write creates missing scoring-population only from frozen card-first authority |
| dev-1 | 15 | 4172 | --sync-scoring-population preserves evidence fields and deterministically aligns verdict fields |
| dev-1 | 16 | 4222 | decay qualifier without its dedicated owner ruling fails closed |
| dev-1 | 17 | 4282 | decay qualifier without its dedicated profile fails closed |
| dev-1 | 18 | 4342 | effect_on_host 與 aggregate favorable disclosure 必須機械重算 |
| dev-1 | 19 | 4402 | aggregate favorable disclosure 單獨漂移也 fail-closed |
| dev-1 | 20 | 4462 | decay qualifier 數值與 source 必須 grounding |
| dev-1 | 21 | 4522 | source 與 target mirror 同改仍被 definition-lock authority pin 擋下 |
| dev-1 | 22 | 4582 | evaluation_order 宣告 runner 沒實作的步驟 → BLOCK，不得靜默跳過 |
| dev-1 | 23 | 4642 | invalidation 觸發 → 該檔判失準，不再走 threshold |
| dev-1 | 24 | 4692 | invalidation 算不出來 → data_pending，且不產出命中率（不得當成沒觸發） |
| dev-1 | 25 | 4718 | 逐日檔整份不見 → BLOCK（那是 producer 沒跑，不是資料還沒到） |
| dev-1 | 26 | 4778 | official_trading_days 被拿掉 → BLOCK，不得 fallback 成「抓到幾天」 |
| dev-1 | 27 | 4838 | threshold 帶修飾語的散文 → BLOCK，不得只截取裸比較 |
| dev-1 | 28 | 4898 | --verify 也要驗對外印的兩個數字：expected_strip 與 hit_rate_pct |
| dev-1 | 29 | 4948 | --verify 反向也要掃：現有母體多出來的列不得被忽略 |
| dev-1 | 30 | 5008 | applies_to.call_ids: [] 的 ruling 不得靜默失效（驗證段與消費段必須同一個 predicate） |
| dev-1 | 31 | 5068 | production 契約缺 verdict_if_fired → BLOCK，runner 不替契約發明觸發後判什麼 |
| dev-1 | 32 | 5128 | invalidation atom 缺 value → 不得當成沒觸發，該檔走 data_pending |
| dev-1 | 33 | 5154 | evaluation_order 少一步（threshold 被刪）也要 BLOCK，不得照跑 |
| dev-1 | 34 | 5214 | evaluation_order 換順序也要 BLOCK |
| dev-1 | 35 | 5274 | evaluation_order 重複步驟也要 BLOCK |
| dev-1 | 36 | 5334 | target 明文作廢 source 的失效線 → 該檔只走期末超額，且作廢有留痕 |
| dev-1 | 37 | 5384 | invalidation_void 缺 authority=owner → BLOCK（作廢不是 runner 能決定的） |
| dev-1 | 38 | 5444 | invalidation_void 的範圍必須互斥且指到真的存在的 call |
| dev-2 | 40 | 6093 | bound MISSED rejects source drift before any settlement effect |

## 保全

`native-full.stdout`340035B／02f1c9a7…、inventory40979B／fcdd1b93…已核；53 native files 的完整 blob／bytes／SHA exact，0 scope negatives；外部 execution、decoder、sealed author prompt 都只讀。沒有再抓 full、git apply、Git write 或測試。3 HEAD／2 index 與 shared revision89 check PASS exact；不主張非 owned refs 全集 freeze。完整 pins 在 `seal-manifest.json`。
