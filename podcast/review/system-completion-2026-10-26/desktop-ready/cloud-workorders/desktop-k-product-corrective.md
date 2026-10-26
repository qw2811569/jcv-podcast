# K product corrective：只改 W／JSON

**待 Root／原Pi凍獨立tests後才可派。** 本文件不代表source接受或新增執行。新票最多 **4dev＋final1**，同完整59 cases；舊K4dev/final37／36／1 RED、foundation6dev/RED、獨立tester1dev＋1baseline各自保帳。你不是唯一作者，不覆他人、不啟模型／Cloud／子作者、不自行重送。

## Input與派工前硬檢查

已知before：commit `381ff3e9be96c07ea98ce0d62d77a32580b517a3`／tree `d18e4d64045af70ba9d77a8eb777ecce96c22f27`；accepted84僅overlay未接受兩產品：

| Path（podcast/tools/lib/） | before bytes／SHA256 |
|---|---|
| podcast-native-writer.mjs | 22361／79ed7d88766a5bbde0e3288a1ef7a911c004b5d9092dff3e97fb8f40927a67b5 |
| podcast-native-json.mjs | 2713／33f2029c4af69fe37d834053308f73a301cd401409ef391dd19f1218b6fef044 |

獨立tester真task `task_e_6adfb518f4248323aa75f8b906f5c797`；其READY／baseline RED不等tests接受。Root派本票前必填並核原件；以下 **PLACEHOLDER_ROOT_FREEZE，未填禁止dispatch**：

- 四test/fixture之Root/Pi窄接受receipt、exact source commit/tree、各bytes／SHA：`podcast/tools/lib/podcast-native-{writer,json}.contract.test.mjs`；`podcast/tools/testlib/native-writer-contract-{fixture,worker}.mjs`。
- baseline每case原件／golden PASS／無HARNESS_ERROR；缺的後段明列NOT_REACHED，不冒已驗。59項保完整語意與原wire；有test bug由Root具名修訂版本及重新凍結，產品作者不能改。
- **SUT版本適用性**：W79ed…／JSON33f…只識別before-baseline，不得hardcode成所有未來產品必須相同的hash。合法修復版由Root當輪sealed capture的owner/source before-after pins界定。test可讀Root sealed manifest辨baseline/product，不能讀caller success flag；語意／golden／expected不變。若tests會把真改版判HARNESS_ERROR，先交Root修test版本，不能授產品作者解鎖。
- 本票實際input commit/tree／dependency_ref（含已凍tests/expected/golden）、controller／bootstrap／capture manifest SHA與literal argv。dependency_ref不能只指沒有tests的before。現expected59來源 `desktop-k-contract-tests-expected-cases.json` 115343B／SHA `32bf8af910c9191877f82e0d7e3f495e0defe9445f99e96286d442ef2fcfcb0c`；若Root依法修test/metadata，用新版本全套，保此舊版原件。

完整讀 `desktop-k-contract-tests.md`、input bundle、Root tester release及凍tests。原六檔只reference，舊kernel-* fixture／舊37不進entry。Root最後只overlay已接受四tests及必要metadata，不能帶其他未接受產品。

## Ownership與不變部分

**恰兩owner：**`podcast/tools/lib/podcast-native-writer.mjs`、`podcast/tools/lib/podcast-native-json.mjs`。可在兩檔內重整私有機械函式；不新增helper路徑／exports／通用平台。四tests／fixtures／expected／golden／accepted dependencies／controller／bootstrap／package／workflow唯讀。不得以改test、skip/filter/todo、改預期code或移除case救綠。

保四入口/Error及兩JSON exports、原request/ref wire、同A namespace、原OS mutex inode。**不接P0／phase／grant/start/complete／producer route／日期政策切換**；不改原web/lineage/r0-r1、registry／已錄已發、Notion／通知／排程／外部checkout／憑證。只施工source，無provider／正式write。

## 這兩檔必須一次閉合的P1

1. **global intent與admission。** A為原`resolveLineageAuthority.root`，唯一`A/native-writer/intent.json`，intent/v3恰schema/operation/writer_ref/request/observed_at/previous_record_ref/cancel。先持鎖辨intent/owner/完整history，再新reservation的fresh authority／active E/date/slot/status／recording／author/inbox lexists gate；拒絕時零journal目錄／檔效果，mutex另列。通過才bootstrap；global intent O_EXCL、file＋dir fsync、同bytes讀回後才owner/request/event/record/active。bootstrap空dir邊界crash仍UNKNOWN，不換ID重買；old/partial/unknown全域HOLD，不自動migration／PID-age回收。
2. **完整closed chain與terminal。** request／writer_ref／metadata／intent／event／record／active所有keys/types/原bytes/SHA、role-derived path、subject／authority／owner／request／sequence／previous／transition互綁；active也驗完整鏈，不能只驗單record。PREPARING1→CANCELLED2；歷史read為sync零寫。取消先驗完整own intent/before，再terminal event/record durable讀回，最後核exact own active／previous_record_ref→unlink＋dir fsync。terminal已成未釋可exact重試收尾，壞intent先拒而不是先unlink，foreign active保原。own歷史request/cancel NOOP與跨日／錄後收尾不重admission、不改bytes/time、不續權。
3. **private permit與physical same-fd。** 同原`data/author-jobs/worker.lock`，NOFOLLOW逐祖先／末件、fd-only kernel flock，close不unlink。私有WeakMap綁root/PID/fd/dev/ino/generation/lifetime；nested只接受真live permit，每public mutation／機械leaf核held fd與named inode仍同。換named lock／alias／symlink／hardlink不得形成第二writer。所有regular讀沿已驗祖先fd，NOFOLLOW/NONBLOCK，核fd/named dev/ino/size/mtime/ctime/nlink與讀前後identity；SHA/parse同已驗Buffer，不reopen mutable pathname、FIFO不阻塞。建立各祖先亦dir-fsync/readback；unsupported平台typed拒，不靜默退回pathname。
4. **strict JSON與typed失敗。** 沿accepted Friday機制取同raw UTF8／JSON.parse grammar＋decoded duplicate detection，不改Friday。BOM不能先被decoder吞掉；JSON外只允SP/HT/LF/CR；拒壞UTF8、nested/escaped duplicate、非finite，保合法pretty/key重排／escaped backslash與Unicode字串。合法`__proto__`保own-key／不污染prototype；K closed schema拒未知own key。`hasExactKeys`不靠繼承值過關。原request_id恰`/^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u`，不能沿before放寬。所有public critical按凍wire保name/code/critical/cause；cleanup保primary，無布林checker或clock/effect override。

原resume O_EXCL/fsync、Friday同fd/parser、cowork own-token只供機械參考，不借其業務授權、不另journal。必須修真public producer→state/history consumer，不用新增拒絕分支遮合法正例。

## 驗證／封版／交件

Root封controller v2 **21301B／SHA73c6155703cb592c1be8ffb2ba8ffe983f1857b36a4cf6652cc7d4ece623125a**。本票獨立proof unit由Root填：**PLACEHOLDER_ROOT_UNIT**，不能沿tester unit洗輪。manifest max_dev4、dev_tests=final_tests兩新contract suite、required59／golden2、**require_all_cases_pass=true**；source_owner_paths/snapshot_paths恰W/JSON，tests/expected/accepted依賴由新dependency_ref Git pins凍結，不複製595份。

- 每dev都跑同完整59，第一輪即真跨OS A reserve退出→B read/NOOP/cancel→C新owner→A history保C；同時涵蓋全部golden／durable barrier SIGKILL／terminal／drift／physical／JSON。不能只挑BOM或拒絕case，也不另跑compile/check/filter／舊37藏輪。所有suite指令只走Root固定capture；`node --version`是Root metadata，不增suite。
- dev非零正常收至footer/exit，限剩明定額度修**產品**；HARNESS_ERROR／test bug交Root，不改tests、不自行加輪。EXECUTION_UNKNOWN／未reap／前intent無outcome先停launch，由Root核原件；metadata恢復不重跑source。超4dev或final後改版拒收。
- freeze產品SHA後final只一次完整59。須全部PASS、0skip/filter/todo，EXPECTED_RED／NOT_REACHED／HARNESS_ERROR均不能Done。final前後產品pins一致，tests/fixture/expected自始至終同凍版。
- 用既有test try/finally在teardown前留非空inventory／實際檔refs、PID/start/argv/真UTC/exit/cleanup、全部raw及59-case index。完整gzip/base64 payload／逐檔SHA與mode真還原，不只報archive hash。Root bootstrap先封精確raw exclude並核無tracked raw；只按v2 stage allowlist git add，跑metadata admission核cached bytes／outbound上限，禁止整proof樹或刪原件縮包。

Done＝兩產品完整diff/API不變、所有59真PASS、同版final/case/raw/archive與source pins、Root／原Pi source窄接受；**只K checkpoint**，不簽P0／Desktop／同樹H2／native／正式。失敗保本票RED與具體斷點，無自動下一票；rollback只不採兩檔，已存在history／locks／原件不動。最後交Root，停改封版。
