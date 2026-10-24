Exact execution seed: 2acae2b73edb8b55108bb75f4cecbfdcf17f102f
# C14 五份重複休市 fixture 窄修 R3

Owner：本 task 真 Codex Cloud source author，controller只派工／收回／驗證；你不是唯一工作者，不回退其他人、不動main或他人branch。本人持續至完成授權經root本輪明示承接，不再問同意。只一task，不再派工／不呼其他模型。
runtime source base=b7b32f9fc72bdb0a3cd9bdd6caec879521761bda；exact execution seed由controller加本工單及負件commit後、附在CLI prompt首行；branch=p3/c14-ci-closure-r3-20261024；ENV=6ad1968ccfd48191988f35f28ba7b8a8。同repo既有native Codex Cloud CLI路徑。此seed含前票7source，父已核focused128/128、Node24、Chrome、native_trust56OK/skill21OK/M1固定。前票7source之中，只准本票明列的兩個shared fixture續修；其餘5source byte-exact readonly。原b7與全部負件永久保留，不在舊樹改寫。

root本輪以30項新負件明示核准一次真Cloud；新source allowlist限以下7paths：
1 podcast/tools/friday-legacy-usage-accounting.test.mjs（sealedFutureResearch:29→buildCoworkBrief:50；3cases：settled/live-child/missing-usage）
2 podcast/tools/friday-recovery-busy.test.mjs（sealedFutureResearch:25→buildCoworkBrief:46；1case：producer busy promotion）
3 podcast/tools/friday-recovery-launcher.test.mjs（同symbol25→46；3cases：first reviewer nonzero/unknown/live）
4 podcast/tools/friday-recovery-render.test.mjs（同symbol25→46；2cases：weekly_taiwan_watch/weekly_event_review deterministic render resume）
5 podcast/tools/lib/friday-runtime-resources.test.mjs（同symbol25→46；1case：scanner history upsert preserves bound authority）
6 podcast/tools/testlib/friday-future-authority-fixture.mjs
7 podcast/tools/testlib/friday-generation-authority-fixture.mjs
只准新增evidence：podcast/review/system-completion-2026-10-24/C14-CI/closure-followup/native-author/，約1MiB內，不能改controllerprompt/dispatch原件。read不限。

真RED：前票Cloud793/754pass/39fail原件保留；更關鍵的b7本機Node24/真Chrome完整Friday＝793 tests、763pass、30fail、0skip、exit1，原stdout SHA0496f108df07256b33eedd49fb3412716a8a9abc2d822bbb78b5ce9faa24d692已以full-friday-r2.stdout原byte放本目錄。10個仍是五duplicated helpers真COWORK_BRIEF_BLOCKED，另20個是真producer下游被不完整fixture擋。不是browser缺失；不能把同環境30fail寫成10，或把20全當獨立產品缺陷。全部30case在30-native-cases.json。

必讀repo AGENTS與INDEX、docs/superpowers/plans/2026-10-24-podcast-system-completion-r2.md、原C14 Friday REPORT/diagnosis。父Verify graph generation2026-10-07T03:37:38Z、tools excluded/workflow not_tracked，依精確read/rg fallback不reindex。

修法：五個helper將10/02普通日只替換成10/23、還留當日market來源與postclose差分。依真collect-editorial-intake.mjs/lib/editorial-intake.mjs/check-editorial-intake.mjs與confirmedDualMarketClosure/requiredClosureRecheck契約，重用seed已有正確scope helper（podcast/tools/friday-card-scope.test.mjs:69後）的同邏輯：preclose cutoff/市場as_of最後完整10/22、completed sessions/current market receipt/market-pack/recording-market-pack均無10/23新行情，before/after10/22，postclose新sessions/rows空，精確requiredClosureRecheck。先重建content才repin SHA/bytes。保持年度calendar bytes不變，不能宣稱它包含臨時休市，不能虛構10/23市場列。

保留每個原target assertion、error/status/call accounting/timeout/normal-day/負例與價格日期語義。不改production source、validator、closure policy、calendar/helper、原asserts、前票其餘5source、package/lock、native trust/SOURCE/M1/歷史API。不能skip/刪tests/改expected為接受錯誤，不stub產品helper、不換fakeprovider邊界。

執行：Node24.13.1沿既有nvm/已裝binary入口、留version/path。禁止全dependencies重裝。若Playwrightbrowser缺失，允許只用既有 npm run install:browsers 入口裝Chromium（不是npm ci或重裝node_modules），留原exit/error；若網路失敗保負件，controller真Chrome另驗，不改tests湊綠。
先跑5files全部原cases，後 npm run -s test:friday-cards（原完整suite，0skip），以及原focused node --test --test-concurrency=1 podcast/tools/post-close-trigger.test.mjs podcast/tools/friday-card-scope.test.mjs podcast/tools/lib/friday-cards-retry.test.mjs 不回歸。長stdout/stderr留檔及exit/counts/SHA，不能只寫摘要。

正例Done：10原cases從真brief/checker通過到原安全targetassertions完成；同finalcandidate fullFriday0fail0skip與原focused全過。負例：同真checker仍擋假10/23行情、stalepreclose、缺精確recheck、receiptSHA/bytesdrift。controller上票已獨立三seams真positive+四負例通；本票不能放寬它。交raw author REPORT.md、source-pins.json五檔精確bytes/SHA、commands.json與原件。

不得GitHub CI/merge/push/deploy/staging/Notion/正式/collector/model/upstream operation；這些controller後續exact-H負責。Rollback未採用只棄candidate，不回寫已封7source/舊原件。若超scope產品failure先留原件與明確原因，不自行加檔或改assert。

## 10 native counterexamples
[
  {
    "test_at": "podcast/tools/friday-legacy-usage-accounting.test.mjs:72:70",
    "case": "✖ legacy call accounting preserves settled metadata and refuses unknown calls: settled (231.668558ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/friday-legacy-usage-accounting.test.mjs:50:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  },
  {
    "test_at": "podcast/tools/friday-legacy-usage-accounting.test.mjs:72:70",
    "case": "✖ legacy call accounting preserves settled metadata and refuses unknown calls: live-child (169.621818ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/friday-legacy-usage-accounting.test.mjs:50:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  },
  {
    "test_at": "podcast/tools/friday-legacy-usage-accounting.test.mjs:72:70",
    "case": "✖ legacy call accounting preserves settled metadata and refuses unknown calls: missing-usage (162.503996ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/friday-legacy-usage-accounting.test.mjs:50:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  },
  {
    "test_at": "podcast/tools/friday-recovery-busy.test.mjs:72:43",
    "case": "✖ REPRO producer busy at promotion: sealed research -> private final candidate -> exactly one review per provider -> weekly_taiwan_watch controlled promotion and real gates (217.671658ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/friday-recovery-busy.test.mjs:46:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  },
  {
    "test_at": "podcast/tools/friday-recovery-launcher.test.mjs:72:93",
    "case": "✖ R4 first reviewer nonzero: sealed research -> private final candidate -> exactly one review per provider -> weekly_taiwan_watch controlled promotion and real gates (233.654312ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/friday-recovery-launcher.test.mjs:46:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  },
  {
    "test_at": "podcast/tools/friday-recovery-launcher.test.mjs:72:93",
    "case": "✖ R4 first reviewer unknown: sealed research -> private final candidate -> exactly one review per provider -> weekly_taiwan_watch controlled promotion and real gates (169.756515ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/friday-recovery-launcher.test.mjs:46:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  },
  {
    "test_at": "podcast/tools/friday-recovery-launcher.test.mjs:72:93",
    "case": "✖ R4 first reviewer live: sealed research -> private final candidate -> exactly one review per provider -> weekly_taiwan_watch controlled promotion and real gates (167.070634ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/friday-recovery-launcher.test.mjs:46:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  },
  {
    "test_at": "podcast/tools/friday-recovery-render.test.mjs:72:65",
    "case": "✖ R4 deterministic render resume: sealed research -> private final candidate -> exactly one review per provider -> weekly_taiwan_watch controlled promotion and real gates (230.437897ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/friday-recovery-render.test.mjs:46:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  },
  {
    "test_at": "podcast/tools/friday-recovery-render.test.mjs:72:65",
    "case": "✖ R4 deterministic render resume: sealed research -> private final candidate -> exactly one review per provider -> weekly_event_review controlled promotion and real gates (184.716889ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/friday-recovery-render.test.mjs:46:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  },
  {
    "test_at": "podcast/tools/lib/friday-runtime-resources.test.mjs:72:43",
    "case": "✖ scanner history upsert preserves verified authority while sealed inputs and fixed resources stay bound: sealed research -> private final candidate -> exactly one review per provider -> weekly_taiwan_watch controlled promotion and real gates (226.147945ms)",
    "directFrames": [
      "Error [CoworkBriefError]: editorial_intake postclose validation BLOCK：休市日 current market pack 必須停在最後完整交易日，且不得含 air_date session；postclose.market_delta.after_as_of 必須是 2026-10-22；休市日 postclose.market_delta.before_as_of 必須是 2026-10-22；休市日 postclose.market_delta.new_sessions 必須為空；休市日 postclose.market_delta.rows 必須為空；休市日 postclose.required_rechecks 必須明示最後完整交易日與無當日行情",
      "at sealedFutureResearch (file:///workspace/jcv-podcast/podcast/tools/lib/friday-runtime-resources.test.mjs:46:14)",
      "code: 'COWORK_BRIEF_BLOCKED'"
    ]
  }
]
## 5 source pins
[
  {
    "path": "podcast/tools/friday-legacy-usage-accounting.test.mjs",
    "failureCount": 3,
    "symbol": "sealedFutureResearch",
    "sourceSha256": "bea80ef53ef66368fa5ac2154bdca416b263e6e1256e2b879062080348f85ab9",
    "helperStart": 29,
    "briefCall": 50
  },
  {
    "path": "podcast/tools/friday-recovery-busy.test.mjs",
    "failureCount": 1,
    "symbol": "sealedFutureResearch",
    "sourceSha256": "4006dcb8da878136c99d5f0c99d7375e7912dc28dadf38cdde86612c719ecd41",
    "helperStart": 25,
    "briefCall": 46
  },
  {
    "path": "podcast/tools/friday-recovery-launcher.test.mjs",
    "failureCount": 3,
    "symbol": "sealedFutureResearch",
    "sourceSha256": "7e6cf8dcd4c3c90c3c775b66a8ee23ed08a6a721ae139980408e767b088f2897",
    "helperStart": 25,
    "briefCall": 46
  },
  {
    "path": "podcast/tools/friday-recovery-render.test.mjs",
    "failureCount": 2,
    "symbol": "sealedFutureResearch",
    "sourceSha256": "c78222bec0f094a85ed40bb84f115c50388e895d9d43fef06df351994c55987f",
    "helperStart": 25,
    "briefCall": 46
  },
  {
    "path": "podcast/tools/lib/friday-runtime-resources.test.mjs",
    "failureCount": 1,
    "symbol": "sealedFutureResearch",
    "sourceSha256": "4da270e44940612c248c0fe57773d68fef8c525cfed621fc6ab72980ee0b7743",
    "helperStart": 25,
    "briefCall": 46
  }
]
## 新根因B：完整重建兩shared closure fixture，不改產品helper
production lib/hybrid-quadrant-selection.mjs408–426本來就支援closure：marketAsOf=scan.metadata.market_as_of_date??slotEnd，非slotEnd需confirmedDualMarketClosure證最後完整session。bothMarketsAdvancingSharePct:61–84嚴查pack.asof、session末日、精確twse/tpex雙rows與ordinary_share breadth。這些guard全部維持原bytes。
目前兩shared fixture只依annual calendar重建scan，未設scan.metadata.market_as_of_date；market_calendar.market_as_of_date也仍由未含臨時休市的annual sessions決定。177/179又先建DAY10/23雙rows，R2closureblock改pack.asof22後把兩rows全filter掉，留下rows=[]。native incomplete-closure-{future,generation}.json與probe原件分別證：asOf23拒asof22；即使asOf22，也真拒沒有twse/tpex兩列。不能只塞metadata遮蔽空rows。
必須明示synthetic重建最後完整10/22市場raw/雙市場breadth、scan metadata／session與market_calendar observation snapshot、選股/finalization/card date／refs／source seals等真producer/consumer閉包，使正式helper原條件全過。使用現有confirmedDualMarketClosure精確語義處理臨時休市；official annual calendar/policy bytes不改、不把臨時休市冒稱年度來源早有；不碰C02 fresh-generation/checkpoint/mainline production接線。合成fixture不得冒稱官方行情或真review原件。
先在未修seed保存具名RED（10closure與兩shared真consumer asof/rows反例），修後用原安全assertions走到20個被遮蔽branches，再整套Friday。新scope只有這7source；若暴露任何其他productbug或要求改production先保負件並交回，不自行擴修。

現在執行source與原件，不只規劃。