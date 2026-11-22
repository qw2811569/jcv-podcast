# K3-R2 最後窄修草案

DRAFT_PENDING_ROOT_REVIEW。只準備；不改source/refs/index、不派Cloud/Pi、不開WT/安裝。與他人並行不得revert。沿原WT/branch `p3-calendar-child-k3-20261024`／`p3/calendar-child-k3-20261024`，目前HEAD900a37f；accepted仍84ee。

唯一source：`podcast/tools/lib/run-child.mjs`、`podcast/tools/lib/run-child.test.mjs`。從本R1 native兩source5866B/SHA281569ba…及15796B/SHAb0fd7162…續修（完整pins另檔），明示UNACCEPTED，不重寫/覆回舊基礎。caller/Python/K2/shell/manifest/CI/正式資料全唯讀。新作者小原件僅 `podcast/review/system-completion-2026-10-24/C02-S2-K3-R2-child-source/`。

依據 `C02-S2-K3-R1-child-root-dispatch/controller/REPORT.md` 與 `validation/closure.json` 的既有缺項；原K3/R1 Cloud RED、environment INCOMPLETE與各版本Node24PASS分層保，不解釋成Node22因果、不洗原件。

## 僅此產品缺口

guarded start已擁有logfd但closeSync拋錯時，產品須安全有界完成該fd清理，不能靠testfinally代關。保存原close error；只有自有fd已真關且childgroupgone才reject原error identity。bounded childdrain不能證gone仍沿既定ChildStartCleanupError/code CHILD_START_CLEANUP_INCOMPLETE/cause===原error/pid/pgid/group_gone:false，不resolve127。若fd不能安全關閉，也須明示cleanup未完成、保cause規則，不能冒完成或關未知fd；groupgone事實不得造假。

嚴守自有fd所有權及生命週期；不關inheritedFd／foreign／已被close後重用的fd。不以無限close重試解決；不跨await盲重用整數fd，不因closethrow便假定fd仍指同open。原noguard Promise/rejection/result/onSpawn舊contract保，S1/S2既有assert與同步guard合作界線保，無新helperAPI或額外corner功能。

## 必要驗收（只補原缺項）

- close-before-actual-close故障＋真OSchild：在reject觀察時原logfd已真關（EBADF等實測）、childgone、error===原sentinel；testteardown不得代產品關該fd。原inheritedFd仍可用。close已完成才throw、fd重用時不得誤關foreign，故障注入只觸自己fd且finally恢復；清理失敗沿上列critical例外，不改正常identity。
- L4保存真正ownedPGID，最終必 `processGroupAlive(pgid)===false`；Zombie不算gone。Cloud無法reap就真RED，不降assert。必要subreaper協調僅new direct test內、只管自己的child，不改production/Pythoncaller。保原wrapperexit但group活的false負例。
- AsyncFunction與prethenable明assert0onSpawn／log0；L1先置existinglog後核append原bytes＋兩streams。
- B2 actual fresh bytes/hash讀取就在同步guard→potentialstart內，transcript含該hash及monotonic順序；writerclose等待也有deadline與finally真回收，保B1/B2原marker/log/callback0與有界ack。不冒5refs/fences證據。

不刪舊assert、不skip、不testwrapper造GREEN。真OS normal/cleanup與故障注入分列，不以mock代全部child。作者新REPORT/API-CONTRACT/machine matrix/raw/stdout/stderr/exit/barriertranscript/manifest誠實列差額；source完整後controller僅一次Node24完整direct＋原card/rescue namedfocused，各自原件。真RED先保，不本機補碼/重派/加大suite。

## 兩階段門與Done

root review後SEED_RELEASE才可在原WT把此native UNACCEPTED starting state及本R2正確release/全部promptrefs exact seed、commit/push。交sourceblob/remote/census給root獨立gitshow；收到SUBMIT_RELEASE才freshnative preflight＋唯一Cloud attempts1，不能循環引用seed外本機權威。實際授權submit後作者立即有兩檔修碼權，不因seed階段標題再停。controller不寫產品，原R1與R2nativechain及最終vs84兩pathcombineddiff分列。

SOURCE_CHILD_START_GUARD_ACCEPTED仍需root沿原05a審採；fullK/S2/V/M/CI/native/formal不變。未證fd已關／strictgroupgone、失敗洗127、誤關foreign、越scope或弱assert均拒。Rollback為root不採R2delta，保R1負件與其他worker，不force/reset整樹。
