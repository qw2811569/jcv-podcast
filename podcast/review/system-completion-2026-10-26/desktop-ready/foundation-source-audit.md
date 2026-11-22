# Foundation source／原生執行帳覆核

**SOURCE/NORMAL REJECT、產品採用0**。task=`task_e_6adf8e6adbe48323a0e7aabca4cbd730`，tree=`90304b38036aa552fcc3252b88d3d63adbe401d9`；12檔bytes/SHA/Git blob一致。W/P指native `podcast/tools/lib/podcast-native-{writer,phases}.mjs`。0產品修改/測試/模型/派送。

## 唯一GET／20筆真帳

Root授權的target-only GET已用**1/1**，HTTP200；無redirect/refresh/retry。先durable保存完整safe-native，再離線分析；未知/私有文字只留長度/SHA，未存header/credential/private analysis。

原件在 [native-event-recovery](cloud/desktop-native-foundation/native-event-recovery/)：

- `foundation-detail-01-safe-native.json`：1,641,866B，SHA`57838b535b748d688e5ceee0ac523a2635892a9eabd503a005c79650f8eee9e4`。
- `public-validation-ledger-v2.json`：完整20 command的argv/status/exit/aggregate指向、版本推導；同ID在兩native view只算一次。v1曾把cmd18 heredoc中的Node命令誤列驗證，v2已明確排除，舊原件保留。
- `public-command-01..20.json`與可用的`.aggregate.txt`保完整公開字串；不是作者自填transcription。

| command index | 真實動作／結果 |
|---|---|
| 1–3 | seed/指引/輸入讀回 |
| 4 | `node --test foundation.test`缺檔，exit1、無TAP；驗證attempt不可算0 |
| 5–7 | 讀source、rename舊test |
| 8/9/10/11/12 | dev分別1/1、JSON 2/2、1/1、spawnSync缺import 0/1、core 7/7；皆有TAP footer |
| 13–16 | 讀source；15另有兩次node --check；16處理stray檔`3` |
| 17 | 唯一final、八suite argv，native status failed/exit1/duration96422ms、processId=`94441` |
| 18–20 | 寫失敗transcription/只包三份文件、git commit、讀最終source；沒有再跑final |

**dev node --test有6個命令attempt，其中5筆真的跑出TAP**；不是自報4次。Root已裁舊票cap違反，舊RED/額度保原，不能新票洗白。

final aggregate=`public-command-17.aggregate.txt`，23,295B/SHA`f78dde89e830bfbe822b44cee3b962e35786e3a59d083c20d2899734decd8146`。有test6 cancellation RED，之後仍輸出到web test34；**沒有1..N/tests/pass/fail終場footer**。作者公開自述中斷，但retained native事件未見可確證Ctrl-C/signal；不能猜SIGKILL，也不能證suite自然完整結束。現有是native aggregate，**不是完整stdout/stderr終場證據**；無第二GET可補。首RED停是不得修版重跑，不是殺尚在跑的suite。

### 7/7不是final執行版

core command12在event101；後續event107/118/131/137又改產品，final在event175。逐hunk反推全部context成功，版本完整SHA在ledger：

| source | core7/7反推SHA | final candidate SHA |
|---|---|---|
| W | `1c235ac5ca4b0483f7b034d1e536320cfdec101803c5ef53c74c13f3c7700410` | `29487576730fed3714bc69dc76acb4c6a5fd9fe481a13a69ed6e8369fa71a1bf` |
| P | `0e128328b6df2dce11b647c0510c4843abc463c3ac2f598fee7dcf32eb564bb4` | `31f55683a4ad392485e2739f3c24c9247407e08698b3f3a70f0172072ced1fe1` |

fixture亦有不同SHA；JSON/driver沒變。final後無產品patch。這是**native patch序列＋candidate bytes推導**；沒有直接runtime/import SHA pins，不能把推導改稱作者已交執行pin。

## 三個仍阻斷的P1群

1. **K持久owner未閉。** W:436先存CANCELLED再clear，但clearActive:166仍用active-only loader:141，必拒終局，重送也卡同pointer。replace:103只fsync目錄、沒fsync temp；request:284先request/event/record後active，缺global durable intent。active.record_ref仍string；讀者不驗request_ref/event_ref完整chain/sequence/hash。history自比record.writer_ref，readNativeWriter仍active-only；舊partial/foreign/history及跨程序終局未閉。修cancel一行不能補這些。
2. **R單reader/fresh gate仍未接。** W:411的純validator是新增export，**無任何入口呼叫**。W:189弱validatePacket、P:188另一reader、sync leaf:373第三條路並存；grant/start不fresh registry/date/recording/source，不核exact已綁current/grant P0。regular:69仍lstat後重開；P仍JSON.parse。handle借caller mutable refs；sync leaf忽略input.staging_root、phaseRef完整綁定，只驗permit root/active。parent null比較修好了、copy/SHA改善是真的，不能代整組門。
3. **P0 producer／證據仍缺。** P:156 prepare沒有permit，producer/copy在鎖外，仍寫v1 mutable sidecar；缺brief直接全handoff plan，沒有封住collector/`--publish`。factory雖接受stopAt參數，唯一正例只用research-brief；無raw→brief正例、stable NOOP、真兩OS尚持鎖BUSY、新permit/漂移/crash/歷史原件。factory test:33無IS_ENTRY，import會註冊test。舊mutex test等holder退出才進、兩phase test仍typeof/invalid-root；7/7不能代這些。archive只有commands/API/final三份文件，沒有P0/record與fullraw。

## 最小可交方案：K→R，具名串行

**先K，不再把27KB W/19KB P prototype當執行seed。** accepted84原本無native W/P，author job不import它；舊完整碼/原RED僅reference bundle。K只新建乾淨W/JSON/kernel test，沿同A/native-writer namespace，不另journal。閉public request→PREPARING→持久讀回→prestart cancel→history，以及held fd/private permit、真兩OS與各持久邊界；packet/freeze/grant/start/phase/consumer typed unavailable。不手造packet，不稱完整foundation；保日期/role/route。

K窄接受且API凍結後，**R**才接原raw/material→真brief/freeze→自足P0/common reader→grant→STARTED與NOOP。scope=P0 module/P＋W具名接線hunks、fixture/driver；同一純reader不得依賴W，P/W都呼它，避免循環。用K真factory建owner，不能手寫record。R後才研究採用/writing/consumer；共用檔不平行。

下一票第一dev必是真K正常鏈＋關鍵故障；不要先花輪跑typeof或missing module。final用Root原生capture-to-footer：before/import closure pins、PID/argv/UTC、fullstdout/stderr、exit/after pins，非零仍等suite結束；timeout另記INCOMPLETE，不能宣稱完整final。proof teardown前冷封驗回，不只排除raw再包聲明。新scope/預算由Root/Pi裁定，舊6 attempts/RED不重置。

## 僅三項可用kernel

| 原件／具名入口 | 可重用與限制 |
|---|---|
| 84 `lib/author-resume-authority.mjs:consumeResumeAuthority` | 內部writeOnce有O_EXCL→file fsync→dir fsync、消費前留原bytes。可沿用這個持久順序；**不能直接調整份writing-once本人grant**冒native owner/migration |
| 84 Friday同blob的private `original/parse`；本候選`parseNativeJson/hasExactKeys` | 前者有祖先fd/NOFOLLOW/同inode前後讀驗；後者已沿原strict bytes演算法。可衍生小native讀驗kernel、補closed schema；不是直接可import的通用Friday export，不改Friday產品 |
| 84 `cowork-session-guard.mjs:acquireGuard/releaseGuard` | 真owner token＋rename後核own archive/idempotent可沿；是per-E/role guard，不能當global fd permit或放寬actor，K不另造guard/journal |
