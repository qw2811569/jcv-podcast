# prepared-closure：未執行的機械閉包草案

**NOT EXECUTED / DRAFT。** 這裡沒有執行 controller 的 `preflight` 或 `apply`。本輪只以 `ast.parse`＋記憶體 `compile` 查 Python 語法，另讀 accepted HEAD／C11 root adoption／檔案存在性與 SHA 做 dry metadata 核對。沒有 import 或執行產品碼、測試、CI、Cloud、Pi、VM、網路、archive 或 extract。

目前 accepted HEAD 是 `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`，C11 R4 四檔已採。本草案沿用前一層 preflight 的具體缺口，不重跑研究。S2 還沒有 source／接受封包；兩個 controller commands 都先讀 `accepted_s2()`，沒有真 accepted package 就在建立 out／替換 source 之前 BLOCKED。沒有提供可誤用的假 accepted JSON。

## 兩段介面（以下均未執行）

所有入口都必須明示，沒有舊 WT、branch、507 rows、六個舊 SHA 或輸出目錄預設值：

```bash
python3 closure_controller.py preflight \
  --repo "$C14_FINAL_REPO" \
  --expected-head "$C14_ACCEPTED_S2_FULL_HEAD" \
  --accepted-s2-package "$C14_ROOT_ACCEPTED_S2_PACKAGE" \
  --out "$C14_NEW_REVIEW_OUTPUT"

python3 closure_controller.py apply \
  --repo "$C14_FINAL_REPO" \
  --expected-head "$C14_ACCEPTED_S2_FULL_HEAD" \
  --accepted-s2-package "$C14_ROOT_ACCEPTED_S2_PACKAGE" \
  --out "$C14_NEW_REVIEW_OUTPUT"
```

`--expected-head` 是之後真正採 S2 的 full 40-character root HEAD；不能把現在84ee當成「已有S2」。`--out` 必須是 repo `podcast/review/` 之下的新子目錄，parent 已存在且無 symlink；preflight用 exclusive mkdir。apply只能讀同一個已審 out，不能另造 plan。原 H/E source/evidence 不會作為輸出位置。

目前套件／scan／copy receipt 的 schema 是這份**草案提議的 normalization contract**，尚未宣稱現有 S2 producer 會輸出它；要由 root 依真採用原件接成可核的 metadata，不能把舊設計檔補 status 當接受。這也是草案仍需 review、不能現在 apply 的具體缺項。

## 唯一機械 write allowlist

- `podcast/tools/lib/friday-runtime-resources.mjs`：只在 `FRIDAY_RUNTIME_CODE` 增加真 reachable、必要、尚未列入的 tools modules。entrypoints、schema、font arrays保持原 bytes/值；不補任何產品 hunk。
- `package.json`：保留當版 scripts，僅為 `test:ci` 追加其他 required jobs／isolated core/extras 尚未覆蓋的必要 test paths。原 required selectors是子集、不刪、不換成 glob、不改 test bodies。
- `deploy/vm-runtime-manifest.json`：保留當版所有 rows與其他欄位，從實際 import/CLI/resource closure加必要 rows；沒有把511或507當輸入上限／替換模板。對全部 rows重算 SHA，已有 bytes欄亦同步；virtual list/package/checker及所有原有檔均用最後 bytes。

現在已知的三 helper：event-runtime-scope／podcast-source-freeze／png-rgba-decoder。沒有把這三路寫成完整清單或最終 count；S2實作後仍從 actual source求 closure。default-disabled web helper不會單靠「source accepted／test存在」自動加入 deployed runtime。

原始三檔必須等 expected-head，否則 BLOCKED `MECHANICAL_INPUT_DIFFERS_EXPECTED_HEAD_SAVE_FOREIGN_EDITS`，不蓋掉其他人的未提交 mechanical edits。若後續 accepted HEAD已有額外 manifest rows，草案會讀取並保留；沒有舊511常數。任何其他 product/source/test/assertion變動都不在 write allowlist。

## Root accepted S2 package 的必要欄位

schema 是 `c14-final-accepted-s2-closure/v1`，不是 source作者票或本機自簽完成收據。

| 欄位 | 必須由真原件提供的內容 |
|---|---|
| status | `ROOT_ACCEPTED_S2` |
| acceptedHead | 等 CLI expected-head／當前 HEAD |
| nativeTask | 真 `task_e_...`，格式驗證不取代既有 native receipt |
| rootAdoptionRef | repo-relative `{path,bytes,sha256}`；其 decision須 ADOPT_/ACCEPT_，sourcePostPins逐項等 sourcePins |
| sourcePins | actual accepted S2 delta的 `{path,bytes,sha256}`，包含真正新 binding；全部須 committed於 expected-head |
| testPins | 真 required test files的 current `{path,bytes,sha256}`；可含不曾修改的原 tests，不假冒它們是 source delta |
| requiredTests | 實際 accepted suite的精確 paths、unique、全部存在且逐 byte等 testPins；不硬編「未來應有43」 |
| requiredTestsRef | `c14-actual-test-selection/v1`：tests、testPins與上述同一組，nativeReceiptRef指真命令／終局原件 |
| protectedBaselineHead | root選定的 full accepted ancestor（這輪起點84ee）；native/workflows/runner bytes依此讀 Git核，不抄六SHA |
| sourceScanRef | 下面 actual source scan 的 pinned artifact |
| edgeProofs | 每個 computed import／child／copy／generated module的具名 actual witness，不填布林 PASS代替 |
| runtimeEntrypoints | 如 S2真新增可部署入口，列 actual tracked paths；不是整個 test tree |
| fixtureProducers | actual需核的額外 fixture helper paths；required tests也會自行追其 imports |

所有 ref 都只做 bytes/hash讀回，不會呼叫 Cloud/Pi/native程序；native／root接受身分沿既有採用原件，不由此 controller重新簽。缺 package／設計status／錯 HEAD／缺 binding／未提交 source 或 tests／receipt SHA漂移一律拒絕。現在不存在真 S2 binding與五個 future tests，不能借設計43 paths通過存在性。

## 真 closure 與未知邊的處理

腳本內 lexer只作不一致診斷，**不以 regex/lexer當完整 JS parser**。required sourceScanRef 必須是 `c14-actual-source-scan/v1`，明示 acceptedHead、真正 parser tool/version、method=`syntax-tree-and-call-arguments`、nativeReceiptRef。每一個實際到達的 JS、非 sealed-native Python及 shell檔都要有 byte-pinned row：

- path／bytes／sha256／complete／parseErrors；parseErrors須空。
- literalImports：真語法樹的 module specifiers；script核 source byte，且與保守 lexer診斷一致。
- localTargets：Python／shell／已解析 literal CLI的 repo-local目標。
- computedOrCopyEdges：owner／ownerSha256／kind／offset／line／id；id為 SHA256(owner＋NUL＋kind＋NUL＋offset＋NUL＋ownerSHA)。

沒有該檔scan或完整parser原件就具名 BLOCKED，不從不存在的索引／AST producer推論完整。封住 SOURCE28/native36的固定 Python bootstrap依原 metadata驗證，不重新解讀其 Permit／loader權限。

每個 unresolved edge要有同 id／owner SHA的 edgeProof，指 `c14-actual-source-edge-witness/v1`與 nativeReceiptRef。模式是：

- `local-module-targets`：非空 actual targets，全部 committed／存在；真父子邊才加入 closure。
- `copied-source-files`：逐項 source／destination／bytes／SHA，executedLocalModules、requiredLocalTargets，以及必要時 externalSourceFiles。草案再次追 executed modules的 import/call closure，必須全在 copied/external source map；不會只因 copy目錄存在就判 GREEN。整個 copied tools tree不會自動成為 deployed runtime。
- `data-only-call`：只准有真原件的非 module data-copy／child-call並附理由，不准拿來忽略 computed import或generated module text。

closure分三條求：Friday19現行 entrypoints、當版所有 pinned JS/Python/shell＋實際新入口、required tests/fixture helpers。讀回 current bytes，沒有 production module execution。generated continuation相對基準要由真 witness描述，不能把 producer目錄硬接 `tools/tools/...`；缺目標／receipt漂移／copy child缺件都有具名 blocker。

為保原 assertions，另讀既有 Friday literal closure predicate做相容性檢查。如果新 mandatory runtime僅在動態邊可到達、舊 test contract不認，就拒 `EXISTING_FRIDAY_CLOSURE_CONTRACT_REQUIRES_SOURCE_OWNER`，交 source owner處理，controller不改 consumer或assert湊綠。

## preflight 與 apply 的具體產物／拒絕點

preflight先核 package／HEAD、全 tracked protected bytes/modes、全部 refs、SOURCE28/native36/M1/45+50，再計算 virtual三檔。若有尚未解明的 computed/copy邊，可輸出 **BLOCKED** 的 partial proposal／具體 edge list供review，apply絕不接受該 status；缺基本 actual package／scan／module會直接 exit2並指出缺項。

成功 proposal 的新 out包含：三份 `.before`、三份 `.proposed`、`proposed.patch`、`plan.json`。plan綁 script SHA、accepted package SHA、repo/full head/tree、全 protected digest、refs digest、原件hash、counts、增列paths、具名診斷。沒有 giant raw dump或全 source副本。

apply會重新計算每一項，與 reviewer看到的 proposed bytes／plan逐 byte比對，不只信 plan內的 hash。exclusive `apply-attempt.json`阻同 out重複進入，失敗也不刪 marker。三檔逐檔CAS＋同目錄temp/fsync/replace；前後 protected與refs完整核對。失敗只CAS還原仍等本次 proposed bytes的自己三檔；若別人已改，停止並留下 `apply-refused.json`，不回退外來編輯。任何 Git ref／index／commit／push操作均不存在。

保護範圍：全部非三檔 tracked source/evidence bytes、Git type/executable mode；另以 protectedBaseline核全 Friday operator Python/test、SOURCE/NATIVE metadata、兩個 workflows與runner unit。SOURCE原28、native production6＋metadata2＝36；Permit/Capture保持原 bytes；M1 normalized fast body固定原 SHA；四 required job各45min、runner source50min、required writer skill保留。原H/E路徑不在write scope，全部 refs在前後 fingerprint核。

本草案不跑 tests或H2，不改任何timeout／skip／assertion，不archive/extract。apply成功也只叫 `APPLIED_MECHANICAL_FILES_ONLY_NOT_CI_OR_FREEZE`；root後續先審機械diff並 commit/push成唯一 final head/tree，H2在該同一commit完成必要原 assertions／native import/copy／完整四job；單次 source archive+stream readback依既有 final freeze程序綁同一subject，不拿舊樹結果代替。這支腳本沒有 archive階段。

## 本輪驗證與尚未證成的部分

`draft-validation.json`會記錄純 AST語法／CLI與write-scope靜態核對，以及 fresh84ee／C11四SHA／S2 future檔存在性。這些是 syntax和dry metadata，不是 controller行為測試，也不把「預期拒絕」寫成實跑負例。

尚未執行：整支 controller、preflight、apply、rollback／競態、parser/fixture receipt normalization、任何 tests／H2。真正 source-scan/native witness的 producer尚未在本草案實作或跑過；這個缺口明確阻 apply，不能靠補值成 `complete:true`消除。Root要先review腳本及normalized proof contract，待 actual accepted S2封件齊全，再決定是否執行兩段流程。
