# 原 S-C author task：同一 frozen candidate，單次原實作

只有當你實際收到 Root 具名放行的真 native Codex Cloud task 才執行。controller 的 SEED_RELEASE 不自行當 SUBMIT_RELEASE。這份完整 task 在真正派送時，覆蓋下方原稿「DRAFT／NOT_SEED／尚未給seed／必須等K接受才開發」的歷史時序；原 scope、Done、normal、guard、金融／日期門、一次獨立審與最多一輪原定點修正全保，不重置 budget。

先核本 task physical checkout/repo，讀本票全部原工單及下列 authority；所有 path 都相對此 checkout。原 references 的 a3209f 僅歷史，不替換當前 K2 API。實際 input commit/tree 用 task 啟動當下 Git HEAD/tree 讀回，不能填前代 observed 74749/a4 或 PENDING 代實值。

- `podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/common-input-pins.json`
- `podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/candidate-input-amendment.json`
- `podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/command-amendment.json`
- `podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/legacy-body-pins.json`
- `podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/author-delivery.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/root-ruling.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-S-cli-transport-proposal/root-choice-clarification.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-companion-wire-review/report.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-pi-design-v2/report.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-pi-design-v2/fence-review.json`
- `podcast/review/system-completion-2026-10-24/C02-S2-root-dispatch/controller/continuation-boundary.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-S-split-work-orders/S-C-prompt.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-S-split-work-orders/dispatch-plan.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-S-split-work-orders/pins.json`
- `podcast/review/system-completion-2026-10-24/C02-S2-S-preflight/primer.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/S-C-fixed-writer-proposal.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/semantic-report.md`
- `podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/root-design-decision.json`

你不是唯一作業者，保留他人／dirty／untracked，不 revert。唯一產品／測試 write allowlist：

- `podcast/tools/post-close-trigger.sh`
- `podcast/tools/check-post-close-witness.mjs`
- `podcast/tools/post-close-trigger.test.mjs`
- `podcast/tools/post-close-producer-lock.test.mjs`
- `podcast/tools/check-post-close-witness.test.mjs`

唯一額外 evidence prefix：`podcast/review/system-completion-2026-10-24/C02-S2-VS-S-C-source/`。不加第三模組、共享 recorder/framework 或其他 test path。其他 K2/K3／另一票／原 P/Q／readonly helpers 與所有原證唯讀；V 的四個 legacy declaration/body 依 legacy-body-pins 逐 byte 保留，不在共用 validator 或 module 初始化加 K gate，不造成 fresh→V底層→fresh 遞迴。

K2 fixture 仍是 UNACCEPTED_FROZEN_READONLY_CANDIDATE、actual8 exports，沒有 record/save 公開 API。U1 原16有真 TAP PASS但原 assertion/receipt仍 INCOMPLETE；U2 37 IDs 真33PASS/4FAIL，F39真PASS但契約缺件；兩個新 test 只按 candidate-input-amendment 凍結，不准修或執行它們，也不能把這些數字當原92接受。K3 只有 Root exact 窄採 helper/test readonly input；必要 API 缺件交 Root／原 K owner，不 fork/helper 迎合 consumer。

先靜態完成本票全部 source、原每個 actual phase/effect 正反義務與採證。允許執行前純讀本 native checkout package/lock、實際 repo-local 已裝 node_modules manifests/path/version 及 runtime path/version；不 import/probe、不 shim/新 loader、不借 controller／其他 checkout、不暗裝或升級。實際所需依賴若缺，交 exact missing dependency、source 候選與 0 run；不換 mock 冒綠。不得先跑 syntax／舊 harness／額外 normal command；本票原真正常 API／OS 證據須在自有 focused tests 中實際收集，未達照列。

Root command-amendment 明確 override 舊 common／S pins 的 --import dependencies.mjs：V 原 direct不變，S-A/B/C 都移除該 controller-only loader。source 完整封版後唯一 focused argv 如下（只把第一個 `$ACTUAL_NODE_BIN` 換成本 native 環境實際 Node 絕對執行檔；其餘每個 argument 不改）：

```json
["$ACTUAL_NODE_BIN", "--test", "--test-concurrency=1", "podcast/tools/post-close-trigger.test.mjs", "podcast/tools/post-close-producer-lock.test.mjs", "podcast/tools/check-post-close-witness.test.mjs"]
```

每票至多單次此 focused；第一次 RED 保完整真 raw／partial receipts／missing 清單並停交 Root，不再改 source、expected、fixture/helper 或重跑。若成功也不擴大 suite。actual executed bytes 必等於 source-before/source-after/executed/及交付 native source；原 baseline/source pins 與實際執行版分帳，不能用 post-call 假 before、合成 timing 或空 invocation 充證。所有等待在 leaf 外；完整 runtime/argv/cwd/PIDs/UTC/ns/exit/footer、逐 actual effects/cause/nextMutation0、normal cleanup前 payload/B/G/companion/checker/journal/index 與實檔 triples，全按下列 Root author-delivery 原件交出。

下列是 Root 已核的本票 overlay 原文；僅其歷史時序由本 task 首段及 command/input amendments 覆蓋：

# S-C 候選開發 final overlay

`FINAL_CANDIDATE_DEVELOPMENT_DRAFT_NOT_SEED_NOT_SUBMIT`

先讀 `../C02-S2-candidate-development-release/root-ruling.md` 及本目錄 `common-input-pins.json`、`legacy-body-pins.json`。本文只覆蓋下述舊前置／input；原工單其餘scope、Done、normal、負例及first-RED停點全保，不重開92／43rows。

Root已准source候選開發與最終接受分開：K2 34204B／4d644e…是 **UNACCEPTED_CANDIDATE**；K3 child7368B／a129d1…、test24006B／d792f7…是 **ACCEPT_NARROW待exact整合**。Root84本身沒有這些API/delta，不能直接作已整合seed。共同pins列的K2 source/prepare-calendar/fixture/現存tests/官方與policy依賴、K3兩檔都唯讀；舊a3209f不是本次API pin。

Root尚未給actual frozen seed／SEED_RELEASE／SUBMIT_RELEASE。四票只在Root核同一seed的Git show/tree/remote後各走原owner/launcher一次真Cloud；本文不授任何執行權。Calendar owner先處理既有K2 WT的U2/F；勿碰該WT/index/branch、不新WT或copy整樹。你不是單獨作業，勿revert他人。

共用四flags／CLI JSON及closed7 companion只認已採 `root-choice-clarification.md`／`C02-S2-companion-wire-review/report.md`；原operation先選E再比context E，不改scheduled/日期或P1 launcher。每process真K私有handle，companion/JSON非authority或lease；任何必要API缺件交原K owner，不fork helper。

全文繼承 `../C02-S2-S-split-work-orders/S-C-prompt.md`、dispatch-plan／pins及原S primer。舊「writer契約未定／只能--check／等K接受才施工」依Root ruling及 `../C02-S2-candidate-development-release/S-C-fixed-writer-proposal.md`、semantic-report／root-design-decision覆蓋；**兩必要更正已exact採定，不再設計審或擴API**。

Ownership只原post-close-trigger.sh、check-post-close-witness.mjs及三tests；不用第三writer模組。唯一新branch沿定稿：`--write-witness post-close|preclose`、`--alert 0|1`、共同四flags，payload完整stdin raw；讀stdin/await/真stage validation都在final leaf外，各fixedtarget own pair，lastfresh重讀checked pair/B/fullrefs才同步promotion/readback。

保 **post-close closed15／writer closed8含REVIEW_REQUIRED；preclose closed11**。mode-specific stage validator與只收兩種ready的原current reader分開；不放寬reader、不以ready-only checker拒合法RUNNING/terminal，不統一要求exit0。preclose ran_on不強制等B.selection_date，payload.artifact_path仍intake，companion.artifact_ref必是實際receipt target。每run/latest/alert/preclose target各自sidecar，不宣稱兩rename原子。

原F42每phase/target/catch/resume全展開；bound writer任何nonzero直接上拋，不能block_run/||true/Python fallback再寫。原producer OS ownership、RAW_FIRST／consumed delivered/retry先分類及no-write/collector0/model0全保，不為B/context提前import/resolver/write。A/B/V真port/data是後續normal全鏈依賴，不是互等source；fake-node只舊transport證，不冒真Node writer或雙OS drift正常證。

每票原一次實作、一次獨立審、最多一輪定點修正及原整合額度不重置。source完整後只跑common pins本票既定focused argv，記真runtime/argv/cwd/PID/start/end/exit/完整stdout/stderr/footer；**第一次RED保原並停交Root**，不擴scope、弱assert、自動補碼重跑或大suite洗綠。交本票完整native delta、逐path pins、真normal/A-B原件及未完依賴。最終source接受／整合仍Root＋原Pi；K2／原92／43rows/90／same-version fullK2/C14/CI／fullS2/native/formal全held。


以下共同交付規則全文適用；不以 selected 局部、fixture、WAITING 或 source candidate 冒最終接受：

# 四票共同交付與實際派送規則（Root）

只有實際native task收到本票author prompt時才執行；controller另經SEED_RELEASE／SUBMIT_RELEASE。final overlay中的NOT_SEED／Root尚未給seed是封稿時歷史狀態，不是叫已收到真task的作者停等。原scope／budgets及首次RED保存不變，K2/S2接受仍held。

每票只改common pins自有prod/tests；各只跑該票focused argv一次，不多跑syntax／probe／另一harness／大suite。先靜態寫齊所有既定正反義務及採證，再封完整執行版本，最後跑。執行後不再修改source；缺normal資料不捏造/改expected，實際失敗或未驗照列。不要為source候選開發的合法前置尚未accepted就自行追加修K2/K3或重開設計。

evidence唯一具名前綴：
- V：podcast/review/system-completion-2026-10-24/C02-S2-VS-V-source/
- S-A：podcast/review/system-completion-2026-10-24/C02-S2-VS-S-A-source/
- S-B：podcast/review/system-completion-2026-10-24/C02-S2-VS-S-B-source/
- S-C：podcast/review/system-completion-2026-10-24/C02-S2-VS-S-C-source/

只在自己的前綴收實際小檔原件，至少：
1 README.md：真完成／未完scope，actual-effects與normal依賴，不能fixture/WAITING冒正常。
2 execution.json＋focused.stdout／focused.stderr：實際Popen/exec argv、execPath/version/cwd、runner與實際test/child PIDs、UTC/ns、exit、timeout/cleanup動作與完整真footer。空stderr也交原空檔。分清作者與controller。
3 source-before.json／source-after.json＋executed/：每個自有prod/test完整執行版一次副本及其before/after SHA，包含K2/K3/legacybody與原P/Q共同輸入pins；執行版＝交付native source，不用只有hash替跑後改版補背書。
4 effects-census.json＋receipts/：逐自有實際phase/loop/resume/catch/target/leaf前邊界列source位置、真baseline／mutation／call／guard/error/cause/callback／前後bytes/SHA/inode或missing、實際source freshness與nextMutation0。兩OS-process原PIDs/argv/barrier/流保，case沒有跑不填PASS；較早合法writes與注入後零額外effects分開。
5 normal/：cleanup前直接保存正常原payload／B/G／companion／checker／transaction／index／journal及完整raw refs。依原具體Done交同一subject真正常API證據；跨票資料未到如實列pending，不造owner金融簽字或把舊prehistory8當seq9STOCK。
6 delivery-manifest.json：排除自身，逐實檔path/bytes/SHA；作者所有原件與source delta須在native完整diff可取，不只說存在本機。若run失敗仍交原stdout/stderr、已得partial receipt與missing清單即停。

精確 `git add --` 自有source與上述具名evidence，只有check-ignore命中的自有小證據才 `git add -f --`；無add-A、整review、secret、模型思考或大媒體。readonly原件/別票輸出不重寫，source/測試不得因此新增第三模組／共享recorder框架。

最終pipeline只由Root單writer回收四個完整diff並核權責；每票真taskID、獨立審及一次原定點修正額度各別保，沒有新Claude/作者自派Cloud/Pi/agent/VM/CI/部署/通知/金融網路API權。對candidate input的測試/接受與實際正式部署仍分帳。

