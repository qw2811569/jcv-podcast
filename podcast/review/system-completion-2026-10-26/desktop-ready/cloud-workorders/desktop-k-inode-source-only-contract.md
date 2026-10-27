# Accepted independent inode T and current immutable nextproduct input

## triad/k-inode-independent-final-source-review/report.md
本輪僅供文靜讀，**0工具／執行／寫入／派工**。

## 裁定：ACCEPT_NARROW—獨立inode測試框架限定

接受供示凍結兩檔作此P1的baseline／after驗收補充：

- `podcast/tools/lib/podcast-native-writer-inode.acceptance.test.mjs`
- `podcast/tools/testlib/native-writer-inode-worker.mjs`

**不接受W產品，不把107測試稱全綠。** Root核定的dev1＋final1各為102PASS／5FAIL；74 IDs＝69PASS／5EXPECTED_RED、四goldens PASS，與before用途一致。792pins及archive完整還原屬Root實核，本人未重算／解包。

### 前輪阻點已實質修復

1. **namespace假綠已修：**原inode移至journal外同filesystem retention；目標目錄名稱與其他entries前後相同，backup不再觸發closed inventory拒收。
2. **P1重現門已修：**成功分支須同時有真`WRITER_RESERVED`與exact foreign inode產品讀回，才判adoption RED；其他成功／錯誤不冒P1結論。
3. **deadline聲明已修：**blocking控制pipe明列由parent watchdog監督；介入記HARNESS／INCOMPLETE／UNKNOWN，不再冒產品timeout RED。
4. **same-fd witness已加強：**原O_EXCL open identity、產品實際回傳bytes、generation穩定、file／dir fsync、最後fd／named identity及close順序均有具體斷言；cold observer讀與產品讀明確分離。

未見足以推翻此次窄框架接受的新確定always-RED或namespace falsePASS。

## 接受限制

- 兩個SAMEFD案的before RED證明目前W缺原fd讀回，**不是已證after正例成功**；after仍須真跑同版。
- swap拒收要求觀察到identity drift，但**觀察到stat不證產品比較了stat**；最終W source必須另核。
- 六案未窮盡EVENT／ACTIVE、所有IO形式與全process-tree清場。unsupported IO維持HARNESS，不要求產品改用不安全pathname。
- swap案未獨立逐項斷言「拒收前所有後續mutation delta0」；故不能單靠六PASS簽完整fresh-effect契約，仍由原完整回歸、逐效果原件及W source共同驗。
- 本packet的ACTUAL_CASE主要是evidence refs，不是所指檔案全文；逐檔內容／失敗原因的離線核定仍歸Root實核帳。

final後兩tests保持凍結；任何修版須Root另裁，退休額度不返。

## 下一單檔產品方案：ADOPT_WITH_MODIFICATIONS

採供示`desktop-k-inode-product-root-scope.md`，owner僅：

`podcast/tools/lib/podcast-native-writer.mjs`

必要邊界保持：

- O_RDWR原O_EXCL fd保留；explicit position 0完整讀回並核EOF。
- file＋parent-dir fsync後，原fd bytes／generation、named leaf及anchored ancestors一致，才構造snapshot並關fd。
- samebytes換inode仍UNKNOWN，foreign原件保留，下一效果停止。
- primary／cause保原；cleanup secondary另帳，不擴成repair／rollback／namespace變更。
- 每輪同完整107／74 IDs／四goldens；全PASS後仍須唯一final與單檔source覆核。

**W `5c7f…`仍SOURCE REJECT；本答覆僅接受獨立T並採窄修設計，不授launch、不交棒P0，也不返還原unused3。**
## local-conformance/desktop-k-writer-inode/metadata-runtime2/final-offline-readback.json
{
  "status": "ROOT_FULL_FINAL_BASELINE_READBACK_INDEPENDENT_T_ONLY",
  "utc": "2026-10-27T10:27:28.180108+00:00",
  "actual_Node24_spec_footer": {
    "tests": 107,
    "suites": 0,
    "pass": 102,
    "fail": 5,
    "cancelled": 0,
    "skipped": 0,
    "todo": 0
  },
  "required_case_count": 74,
  "counts": {
    "PASS": 69,
    "EXPECTED_RED": 5
  },
  "kino": [
    {
      "case_id": "KINO-GOLDEN-PUBLIC",
      "status": "PASS"
    },
    {
      "case_id": "KINO-INTENT-SWAP",
      "status": "EXPECTED_RED"
    },
    {
      "case_id": "KINO-REQUEST-SWAP",
      "status": "EXPECTED_RED"
    },
    {
      "case_id": "KINO-RECORD-SWAP",
      "status": "EXPECTED_RED"
    },
    {
      "case_id": "KINO-INTENT-SAMEFD",
      "status": "EXPECTED_RED"
    },
    {
      "case_id": "KINO-REQUEST-RECORD-SAMEFD",
      "status": "EXPECTED_RED"
    }
  ],
  "4_goldens": "PASS",
  "source_pins_exact": 792,
  "source_seal_exact": true,
  "source_bytes_after_final_changed": 0,
  "archive_members_all_regular_name_mode_bytes_sha_exact": 3255,
  "gzip_bytes": 4533763,
  "gzip_sha256": "a8f280273d35e7565615d7ac74c9f72903ff52392cf0f3fee7abdffd13b0a774",
  "all_case_evidence_exact": true,
  "direct_reaped": true,
  "execution_unknown": false,
  "suite_caps_consumed": {
    "dev": 1,
    "final": 1,
    "unused_dev_retired": 1
  },
  "product_source_go": false,
  "source_executions_in_this_audit": 0
}

## cloud-workorders/desktop-k-inode-product-root-scope.md
# K writeOnce inode continuity: new named P1 scope

PREPARED_NOT_LAUNCHED. Root/originalPi triad/k-inode-test-source-predev/report.md ADOPT_WITH_MODIFICATIONS only; independent six-case framework must first be accepted/frozen and author stopped. Original K product remains dev1+unique final1 both101PASS plus W Source REJECT; originalunused3 permanently retired. No re-run or edit of that final. JSON3d4f/Web24ce were Source ACCEPT_NARROW independently.

Owner ONLY podcast/tools/lib/podcast-native-writer.mjs, before41788B SHA5c7f5c3c3121fa1f670a793749f52dfc2368a2454eb775be0ca4f72633036a3d. You are not alone, preserve others. Restrict changes to writeOnce and strictly necessary private helper for own descriptor readback. No new public exports/ABI/schema/repair/rollback/namespace/authority/producer/P0 mechanism. JSON/Web/frozen59+9+FULL/newinode6/Root expected/controllers/data remain READONLY.

O_EXCL original fd must be O_RDWR, kept until full readback/durability and final identity checks complete. Write exact body -> file fsync -> descriptor-relative parent directory fsync -> same original fd full read using explicit positional reads starting0 (write left offsetEOF; do not reopen pathname/read empty) -> verify complete bytes/size/EOF -> actual before/after same-generation fstat+named leaf+anchored ancestors -> return snapshot constructed from that original fd bytes/stat, only then close originalfd. Keep originalcreated dev/ino continuity, written-to-readback identity/regular/nlink1/mode/mtime/ctime stability; ctx.guard before every material effect and final readback. Descriptor-safe known Linux /proc helpers consistent with original FileScope. If path replaced even same bytes regular/nlink1, typed NATIVE_WRITER_OWNERSHIP_UNKNOWN and foreign bytes/inode preserved; no own final adoption, next mutation stops. Strong primary/cause unchanged if close fails; cleanup secondary separately. No weakening originalstrict namespace or foreign-history checks; no blind retries/clearlocks/rebuild intent.

After Root supplies exact accepted test version/full runtime/manifest/commands, this NEW one-P1 product scope at most4whole dev+unique final1. Full original5selectors+new1 every round,74caseIDs+FULL33 expected107actualtests,4goldens, allPASS/0HARNESS/skip/NOT/RED/unknown. ActualTAPregistration determines totals, no counts fabricated. No hidden import/compile/syntax/probe/filter. Each consumeddev preserved fullstdIO/archive/pins/cleanup. Once concrete dev succeeds and Root confirms full proof, unique final from frozen Source; after final permanent code/execution stop and originalPi Source review. Originalunused3 not transfer. Source Done only after Root/Pi accepts one-file diff+full raw evidence; not P0/grant/Desktop/CI/native/formal. No model/task/network/auth/push/PR/CI/deploy.

## local-products/desktop-k-inode-product/metadata/root-source-only-go.json
{
  "status": "ROOT_ACCEPT_NARROW_INDEPENDENT_T_AND_GO_ONEFILE_CLOUD_SOURCE_ONLY",
  "utc": "2026-10-27T10:35:39.180589+00:00",
  "test_framework_Pi": "podcast/review/system-completion-2026-10-26/desktop-ready/triad/k-inode-independent-final-source-review/report.md",
  "test_final_Root": "podcast/review/system-completion-2026-10-26/desktop-ready/local-conformance/desktop-k-writer-inode/metadata-runtime2/final-offline-readback.json",
  "Source_owner": "podcast/tools/lib/podcast-native-writer.mjs",
  "Cloud_author_Source_executions": 0,
  "Root_local_future_aggregate_cap": {
    "max_dev": 4,
    "unique_final": 1,
    "used_dev": 0,
    "used_final": 0
  },
  "old_unused3_retired": true,
  "new_source_acceptance": false
}
