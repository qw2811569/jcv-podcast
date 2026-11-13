# Native CI：H1 smoke＋H2 整合，兩版各一次

2026-10-26 UTC只讀準備，零觸發／產品／環境操作。Root調整：**H1 smoke＋H2整合自動native，共2 job、每版1**，待原Pi source/plan覆核，非作者cap／本人硬限重置。identity仍0dev＋final1；seed `0d97daf80ed47cc0a0b8f1c38e6f62d2b4462d86`未接受，不能先跑。

## 現行 GitHub facts

原件：`ci-readback/native-trial-plan-20261026T180925Z/`；plugin優先，runner／policy缺API以gh REST補，保argv／全streams／UTC／exit。

| 項目 | 這次讀回 |
|---|---|
| repo | private `qw2811569/jcv-podcast`；plugin permission admin/push=true；未封存 |
| default | `migration/podcast-standalone-20261007`，`61be6aef29358dc57aba4f2d418f32c22cb59350`，branch protected=false |
| PR32 | open Draft，head `p3/system-completion-20261023`=`f121923dbff2d12d067d3d3b47c8538159008307`；base `p3/b3-r2-completion-20261022`=`ee1f967dab3a0c369d6616fac52178a30d437eaf`；updated_at仍10/23 16:26:13Z，未變 |
| R2 remote/local | `p3/system-completion-r2-20261024`=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；merge-base(PR32,R2)=f121923d |
| existing preflight ref | `p3/desktop-ci-preflight-20261026`仍`14a933e76e84c4115870e50f22d35fdccfac7fb5` |
| PR inventory | REST完整首頁20個open PR，無R2／native新PR；#29仍Draft、head ee1f967、base default。PR記錄的base_sha不當成default當前tip |
| runner／run | repo runners=0，queued=0、in_progress=0；只證本次API範圍，非VM已停／可接新job |
| workflows | registered active原podcast-ci、friday-operator-ci、hosted preflight共3；native尚未registered，不推論所有Cloud seed ref都沒有native YAML |
| Actions policy | enabled=true／allowed_actions=all／sha_pinning_required=false；預設workflow read、不可approve PR review |
| hosted selector | CI_HOSTED_AVAILABLE回404，未核到true；原required三job按現YAML走self-hosted分支 |
| protection/rulesets | default與PR32 source protection及rulesets皆403「Upgrade…Pro…public」；不能叫GitHub已強制required4，本案仍依交付契約守門 |

PR32同head最新fast已10/24 02:11Z **failure**，舊body queued過時；Friday/operator failure、bug45 success。14a僅push run40340522808／attempt1 failure，三hosted jobs無steps；付款／spending負件保原，不預證self-hosted能起。

開發root可用36,691,324,928B、/mnt/data 23,661,596,672B，未建副本。CI磁碟／HOLD／月額／admission／loaded資源由Root觸發前沿原owner fresh核；本次未讀VM。

## 採exact source與父鏈

84→`ac83dd3f9994a027f4509121e7aeac0136496230`（封工單）→14a。14a含proof，**不整棵cherry-pick**；0d97對14a在.github/scripts/ci只差四產品，仍非接受。

Root/Pi接受後封**僅四產品的H1、單parent=84**；機械採exact blobs或product-only commit，核bytes/mode/patch，證據另ref。H1 SHA/tree及新test SHA待真結果：

| path | 必核來源／SHA256 |
|---|---|
| `.github/workflows/podcast-desktop-preflight-native.yml` | 2829B／`0fe603f6ad64abadc865b4747ce1a92f6a04c13b8443168200cfaa81ca72e6e3` |
| `.github/workflows/podcast-desktop-preflight.yml` | 2472B／`7924ac3fcb666b275bceeef3d39bbc963d165063e5f17f6fb3cfa452b1be72f7`；僅manual，退休原自動hosted |
| `scripts/ci/podcast-desktop-preflight.py` | 26096B／`d70b741da527f6e882210bff66aa44945645be03fe0af273dd816d0fec8c7b64` |
| `scripts/ci/podcast-desktop-preflight.test.py` | 真identity final受審全文；3f60是舊RED執行版，不能當新final |

required兩workflow／7pins原封，不重查wake source。H2從84串行採H1及Phase I→II→B、C/mailbox、selectors/manifest closure，各commit列真parent／來源SHA／products/tree。CI產品若異H1，先source覆核，不借舊收據。

## H1：一次feature push smoke

final＋原Pi允許後，Root推新 `p3/desktop-native-smoke-20261027`=H1；推前查分支未存在，不移14a／force／建H1 PR。

push符合native `p3/desktop-*`及paths，產 **1個native-supplemental／attempt1**。hosted manual-only；required push只main/default。核精確head/event自然run/job，再原admission/bootstrap允入，零另dispatch/rerun。runner0／payment／setup／fixture失敗保負件、停H1，不抬綠H2。

labels `[self-hosted,jcv-ci-1,jcv-podcast]`；job40min／loaded50min／helper900s，Node24.13.1／Python3.12，npm ci一次、focused19後三群。兩CPU／4GiB為總量，不加VM／label／metadata。

## 三群在84的範圍

`84-suite-census.json`核12檔在84存在、同0d97 bytes；7件launcher-snapshot吻合manifest `b73d666d9350be7b6e7945a1410b3b63a8db457a6ae35fd2ad7f613e5da34056`。repo cwd、各組TMP/output。203字串參照無缺，不當完整dynamic IO／runtime證明。

- calendar3：prepare-research-mainline-calendar、record-research-mainline-missed、lib/prior-debt-context。
- desktop5：lib/podcast-source-freeze、lib/author-resume-authority、ep65-writer-cap／stream／recovery。
- receipts4：run-cowork-handoff、run-podcast-inbox-job、cowork-receipt-freshness、lib/cowork-handoff-receipt。

皆原 `podcast/tools/*.test.mjs`（含lib），固定argv／`--test-concurrency=1`，不skip／縮測。**H1不覆蓋84沒有的新writer/phases/consumer／Apps/mailbox**。保真launcher/workspace，不造stub；runtime可達性由H1揭露。

## H2：一個Draft PR event，四required＋第二次native

H2 source gates齊後更新R2；名稱不match native／required push，先核無意外run。只建一次Draft PR：**head=`p3/system-completion-r2-20261024`，base=`p3/system-completion-20261023`（PR32，現f121923d）**。保R2→#32→#29→default；Root用結構化工具／`--body-file`交真H2/tree及待驗，不假造review。

PR自然觸發原 **fast／friday-cards／bug45／friday-operator**＋**native第2次、H2一次**；hosted不跑。原commands完整保留：fast全steps、Friday/bug45全suite、operator19commands/M1及checkout witness。整合owner把新增Node/Python tests真接原selectors／入口，H1十二檔不能代證。

PR後不push／reopen／dispatch／rerun生第3個native；改版或失敗先停，由Root/Pi重裁。concurrency取消不是額度控制；H1 PR或feature push兼PR會多跑，禁止。required4只簽同H2／實際merge同tree，不能拼H1／PR32。

## 真收件與清場

每版取run/attempt/job/check ID、event/head、runner身份、全steps/annotations、source與checkout tree。plugin `fetch_workflow_run_jobs`／`fetch_workflow_job_logs`，不足用REST全log ZIP落檔，保bytes/SHA、安全解包，不tail。僅剝已知GitHub timestamp，再嚴解析JCV_FRAME_BEGIN/CHUNK/END，核offset/length/base64/SHA，重建6 streams＋完整receipt（含空流），不依賴artifact action。

核Node argv/PID/ticks/PGID/SID、非Z OS重疊、各exit、source/census/pins、首primary、own waited／residual/unknown/cleanup。原門至少2真Node重疊，三組同刻須三PID snapshot。保focused19全job output；YAML未另上傳其case raw，不假稱GitHub可重建全目錄。

Root另從原owner核guest MainPID0／cgroup空／credentialsRemoved／scratchEmpty／ephemeral runner移除；不能借helper清場代證。scratch原件沒出口就列缺件，不拼Cloud／舊run或重跑。frame缺／unknown exit／殘留／清場缺不簽native；runner0只負件。以上均不代Desktop／human／手機／formal。
