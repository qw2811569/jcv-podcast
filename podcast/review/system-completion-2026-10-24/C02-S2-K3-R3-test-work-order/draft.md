# K3-R3 TEST_ONLY 草案

DRAFT，未授seed/submit。原05a四案4PASS但裁定INCOMPLETE；無必修helper修正。只續修UNACCEPTED `podcast/tools/lib/run-child.test.mjs`；helper7368B/SHAa129d…整檔唯讀。caller/Python產品/K2/原件不改，不新WT/模型。

僅三hunks（保原inheritedFD、wrapper false/alive、全部case/assert）：

1. 原L4同owned wrapper/descendant PGID：保存emit該PGID、kill後有界reap，最終直接assert processGroupAlive(originalPGID)===false；Zombie非gone，不以另一child替代。參Pi coordinate.py/probe.mjs/C1。必要stdlib Python subreaper須selfcontained嵌newtest，僅自有child；不能runtime讀reviewOUTPUT或新增產品Python檔。所有wait/finally有deadline；環境不能reap就真RED。
2. driftBarrier：spawn即登記同close/error promise與closed狀態；normal、kill後第二close及finally drain各有deadline，超時FAIL，不以exitCode冒close。原ack/hash/clock/log/marker/onSpawn0/assert保。
3. G6 open/spawn兩模式各自350ms bounded race、timer finally清；限內reject===原Error/onSpawn0，ENOENT/sentinel/spy還原保。pending具名FAIL，不能靠outer60s或timeoutMs20。

新作者小件只C02-S2-K3-R3-test-source/。原CloudRED/各版PASS保；本R3作者與controller各只一次完整direct，controller Node24.13.1，0card/rescue/額外probe。保raw/exit/runtime/ownedPGID/reap/三hunk機器對照、manifest、唯一testdiff，helper前後pin不變。

原WT/branch不換；root SEED_RELEASE才封本R3release與全部promptrefs/UNACCEPTED進度並push；root獨立gitshow後SUBMIT_RELEASE才唯一Cloud attempts1。controller不寫產品。原05a窄接受後root才可簽SOURCE_CHILD_START_GUARD_ACCEPTED；fullK/S2不變。越一testpath、弱assert或helper變動拒絕；rollback為不採R3，不回退他人。
