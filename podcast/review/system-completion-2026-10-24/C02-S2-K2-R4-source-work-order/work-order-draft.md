# K2-R4-SOURCE：helper兩項有限修正

DRAFT，等Root SEED_RELEASE；現在不seed/commit/submit/改產品。沿同WT/branch p3/calendar-normal-k2-20261024，HEAD0cb28e609cd42a850f63243b17bcb0eb0dee9230、R3 index tree15bb826cd85e3125a3cac8f3b830e5ac4ed2956b。R1/R2/R3全未採，原7native/作者5原件保，不從84ee重建/重置額度。你不獨占repo，勿回退他人/K3。

唯一產品allowlist：podcast/tools/lib/calendar-source-binding.mjs（32579B/SHAa3209f1785e0e44a03700cb4b0d0f90fe99bfeee74db58a005b11846e157b56b）。unit/fixture/integration/fence及prepare/closure整檔readonly，exact七pins見manifest。不動oldtests、policy/lineage/parser/annual/官方原件、策略/CLI/shell/runChild或runtime清單。

必讀原R3 controller source-completeness-gate.json、candidate-recovery.json、R3 API-CONTRACT兩份、R3 work-order/root-seed-release、原Pi R2 report H2/H5。原件只ref，不重複raw；原Pi OUTPUT不可執行覆寫。根目錄皆podcast/review/system-completion-2026-10-24/。

## SC01：新payload authority full triple

policyCensus現clone原revision.authority_ref，只有path/SHA。每lineage.authority_ref改為同次已核authority raw的完整{path,bytes,sha256}；保version獨立欄位、原authority原文，BASE authority_ref/authority仍null。bytes必真raw長度，核原lineage/Q及caller已有authority triple，不自行重填caller bytes、不從可改payload自取expected。原P/Q wire不可改、不加新簽章；P3→P2→BASE/effective_ref=B.policy_ref/data其餘形狀語義不變。不是填bytes常數。

## SC02：typed來源邊界與effect隔離

完整覆核5public prepare/read/refresh/consumeLeaf/readPin的來源階段：physical root/path、request/registry/intent/PIN JSON、missing/fs、annual/lineage validator、日期/range/clock、source/receipt/aux/ref及lock取得/sourcefresh。newlayer轉CalendarSourceBindingError、stable code/critical=true，新轉換保原cause；已typed原instance/code直接丟回不重包。raw boundary槽位ROOT_INVALID(realpath)、ANNUAL_INVALID(parser)、POLICY_INVALID(lineage)、JSON_INVALID(sameintent JSON)，invaliddate固定DATE_INVALID；作者封最終exact code table，不改legacy parser/lineage或用globalmock避路徑。

不要把consumeLeaf整體（含effect）包進sourceboundary。原samephysical sourceleaf lock內fresh後，才同步effect(freshHandle)；effect自己的Error/typedError/含code=EEXIST sentinel必原identity向外，不改BUSY/SOURCE錯。EEXIST只有真lock acquire碰已存在foreign lock才BUSY；BUSY保foreign lock原bytes/identity、不搶刪。只清理本次真取得的鎖，不讓catch或cleanup覆蓋effect原identity。保同步initiation/async unsupported，不宣稱撤銷任意callback既有效果。

## 保留與有限Done

原G7/B14/D15/aux、WeakMap/deepfreeze/refresh、5input admission/雙市場/receipt/extraction、微秒/實際Friday、fixedpaths/PIN/partial拒、registry身份/status、sameintentactive/原bytes/bound_at、previousunsupported、選週次週union、normalcreateonly/owncatch全部保。fixture已有10/26–11/06；10/30選擇及11/02entry/11/06exit保。data仍供V已驗G/B/annual含週末例外/PQ/range，不借legacybrand。原16/finiteDone不縮。

此票只兩source修補，後續K2-TEST另owner作完整有限證明；既有tests全readonly。author一次syntax＋一個必要小focused harness，用現有真factory/五inputs/PQ/ownedtemp，不加產品test檔、不跑focused5/fullsuite。小harness只核本票：正常producer/read及兩Q payload真triple/BASE null；source missing/JSON/annual/lineage/date實際typed/cause；已typedidentity；正常leaf callback1；caller sentinel原identity（含EEXIST）；真foreign BUSY callback0且lock不變。逐操作/例外如實記錄、setup另列，不冒覆原16/全finite。

harness/API說明/code table/argv/runtime/start/end/ns/exit/raw只own evidence（暫定C02-S2-K2-R4-source/，以Root release為準）。作者僅Node22如實報，不虛構Node24/未跑案；原R3 runtime/41PASS/缺證不改。API說明只新evidence，簽名/data shape不變。

Root source門通再定controller有界核；此票不跑全focused5掩蓋TEST缺交。不宣稱K2/core接受、V/S/全K/S2/43rows/90groups/STOCK/雙OS/nativeformal完成。完整matrix後續TEST票，API先固定給它。

## 派工／拒收

Root SEED_RELEASE後同WT封R3 exactnative未採起點＋正確R4release/requiredinputs/prompt，seed push/census；Root逐gitshow＋SUBMIT_RELEASE才一真Cloud attempts1。原05a/Root接受另交，不自行Pi/Claude/agent/二Cloud/新WT/外部checkout/網路/Notion/金融API/VM/CI/部署/本機補產品。越allowlist/readonly漂移/fulltriple假bytes/source未typed/effect混包即拒，保raw/0採；rollback只不採候選，不revert他人。
