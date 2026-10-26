# Desktop-Bootstrap：全新集研究→寫稿，同一native run

狀態：Root/Pi/原Claude先裁定方案才派Codex Cloud。0模型／產品／遠端write。新跨介面施工額度，舊A/M/X票cap與負件不重置；A已派封版契約不改。

## 問題與交付

新Wed沒有research-pack時，原handoff研究prepare只建brief/materials，真研究是原paid runner做；writing-only web inspect永WAITING_RESEARCH，A最多證基礎grant／已有研究。這票要從無研究包實際到可研究的phase0、同run真研究回包經原checker/guard、原writing prepare綁phase1，再由同run續寫。只有writing raw3用原r0/r1。不能用已有study fixture、local付費fallback或人工補study冒新集正常。

## 依賴／owner

A已回件並停在final RED：task `task_e_6adf62bdd6588323879e86577c6e49e9`、一次native diff579350B、候選tree `16faf4d8ae87898cb9ab1b0b002e6548ed449e8e`，final Node22.22.2／210tests／208pass／2fail／0skip／exit1；原4dev＋final已用，不追加本票。**A沒有被採用。** Root可將此未接受delta封為本新兩階段整合的starting input；accepted runtime ancestor仍Git84，整張84→新最終的全部delta重新覆核，不能借A READY或metadata宣稱foundation已接受。先讀本票／phase契約、A候選及其真RED原件，M/X候選不套回。

Root將下列產品hunks ownership從已停A轉給Bootstrap；你不是唯一作業者、不覆他人、不另開模型/Cloud/子作者。write allowlist（`podcast/tools/`前綴）：

- 新`lib/podcast-native-phases.mjs`及`.test.mjs`。
- `lib/podcast-native-writer.mjs`及`.test.mjs`：僅phase0 grant/start、phase chain、當前writing ref／完成驗證hunks。
- `run-cowork-handoff.mjs`及`.test.mjs`：原研究→writing機械步驟共用；不加paid runner、不改legacy日期門。
- `run-podcast-author-job.mjs`及`.test.mjs`：共用原researchStageFiles／mechanical prepare public停點、native route不走local paid fallback。
- `lib/podcast-web-session.mjs`及`.test.mjs`：phase0/phase1 packet來源集合、完整readback與phase ref識別，writer原raw3 cap不改。
- `lib/podcast-source-freeze.mjs`及`.test.mjs`：僅真native research producer provenance／同研究brief凍結重用，舊freeze原bytes保留。
- `lib/podcast-author-policy.mjs`及`.test.mjs`：A未接受的native route全納本次整合覆核，保歷史enum與已選正常入口。
- `podcast-friday-author-trigger.sh`：原persistent worker.lock ownership集中／真fd交接，防shell持fd9與public API第二次取鎖的自己BUSY；同inode不unlink，不能以env boolean假裝持鎖。

原inbox/delivery/tick待B，其他producer與calendar source唯讀。若需共用原inbox的transaction helper，先交具名最小hunk給Root轉owner，不自行改或複製shadow consumer。禁止external checkout、registry/已錄/已發/本人持倉、authority provision/reset、workflow/lockfile/manifest、安裝/憑證/正式write。不複製完整工作樹或歷史集數。證據僅寫 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap/`（commands/pins/完整streams/receipts/final）。

## A真根因與本整合必修前置

- A `flock -n -E 75 3 /bin/sh ...`進入file＋command模式，不能鎖原fd/inode。沿accepted84 author-job:175的真正fd-only `spawnSync('/usr/bin/flock',['-n','-E','75','3'],{stdio:['ignore','ignore','pipe',fd],encoding:'utf8',timeout:5000})`與parent持原open-file-description語義修，原競爭assert保原。新test必有另一獨立OS程序真正持鎖時BUSY／零effect；不能先等holder退出再測success冒BUSY。
- 原opt-in launcher test的Cloud依賴缺漏：Git84已帶 `podcast/tools/fixtures/launcher-snapshot/` 的7份真P1 scripts＋source-pins.json；manifest SHA `b73d666d9350be7b6e7945a1410b3b63a8db457a6ae35fd2ad7f613e5da34056`。只在原author-job.test:926那一案顯式把該fixture的physical ABS放resolver第二參數`{env:{PODCAST_WORKSPACE_ROOT:fixtureWorkspace}}`；保兩次真wrapper／原fakeHOME CLI seam及全部assert，不設整套env、不加preload/stub、不改external checkout。
- A future inspect把`now`換成播出日中午，違反真observed_at／原門。移除此虛擬時間做法；future的明示準備分支獨立驗真現在與future slot，原normal inspector照原真時間，不用Date override放行。
- A prepare只export已有writingpacket，沒有原producer／freeze停點；改由本票phase0真機械準備，不靠已有研究fixture。
- A新test teardown直接刪共同tmp下`.jcv-podcast-state`不安全。每fixture先建自己的獨立parent，authority/root皆在該parent，僅清本fixture精確所有權；不可刪其他測試／owner。
- Writer ref／nested ref合法key重排不可用JSON.stringify次序誤拒。JSON原bytes按每個object拒duplicate／unknown／wrongtype，record/active/events完整same snapshot；讀檔用NOFOLLOW/fstat及相同已驗bytes，不能lstat後重開不同檔。
- COMPLETED／CANCELLED終局須持久讀回後才解除active；同request exact重送可讀自己歷史，不依ambient active pointer重買。consumer-purpose必核own completion對exact原lineage receipt及原件集合，不只信state字串；producer/source drift後下一effect0；cleanup不蓋primary。凡A未完成的契約仍是本整合Done，不能只把2個focused失敗修綠便接受。
- 原Pi公開final `65e2c9bd`（2026-10-26T14:52:42.721Z）已真回SOURCE/NORMAL REJECT；MCP傳輸卡住後Root按原native exact prompt回收、0重送。其餘必修：grant/start每次重核registry／真日期／mode／已錄與transaction；writer effect只限STARTED與正確phase／operation，future仍禁final。私有handle須存不可變own refs；check→effect同一原OS mutex內，sync leaf不能靠async mutex空轉。child error／所有失敗cleanup有限reap，不能await永不結束的holder再關stdin。

測試時間分帳：新增public APIs不收`now` override、真流程不改宿主時鐘。工程unit fixture如需normal日期，可在自己獨立測試程序使用明標synthetic的node:test Date mock，保真clock/context欄位分帳，不當native證據；不得把future writer的真inspector now換成air_date來通過gate。週三當日normal、正式provider/手機/自然事件只接受真當下原件。

## 必做實作

1. 依phase契約交4個public API，從A PREPARING真owner開始，phase0只需原research brief/materials/method/freeze，不先要求研究成品。全source依原manifest真read，身份／來源／錯誤不能靠注入checker或actor。原producer缺合法資料回真WAITING，禁止補假close/金融/產業圖來源。
2. phase0真ready後仍用A grant/start；只有一個provider_ref／request／owner。研究回包先保exact隔離raw再原checker preflight，原guard＋transaction原子staging研究，postcheck/ref讀回後才釋自己per-E guard；global owner不釋。不能自發paid model／新run。原critical/cause、cleanup與partial保留。
3. 原writing prepare在同owner下消費該研究接受receipt／exact staged研究，生成writing brief及完整phase1 packet；父ref必為同request研究receipt。不能事先造writing brief／沿用別集研究。phase1綁原phase0 grant來源鏈，禁止任意rebind，不呼叫第二次start。
4. 機械effects只短持同worker mutex與per-E guard，防對自己重入／nested leaf；child真PID/PGID/listeners/timer/cleanup齊，sync leaf不得收thenable。所有target own before/after/readback、partial恢復與primary錯誤保全。對K calendar義務分帳，不以native handle或任意callback冒source authority。
5. A舊單phase已有研究入口及v1原件保行為；新phase state/events採明示新版本，不覆舊序號/receipt。寫稿raw3/r0/r1仍原同authority/subject，phase0研究不consume、改session/phase/packet不新counter；complete只能phase1合法writing lineage，不認研究receipt。
6. future多允此票的內部研究staging與writing準備，絕不進原inbox/canonical/Notion/通知/final；normal原同日與各時窗不放寬。observed_at每次真UTC，air_date原registry future值。不能為測試改clock或補真registry。

## 真public正例與反例

起始 fixture必實際不存在research-pack、writing brief、raw3和lineage；只具正當原registry/input材料，且保original checker／producer實碼。正例順序：

- request唯一PREPARING→phase0 prepare原research materials/brief/freeze→完整packet readback→A grant/start。
- 一個外部provider fixture進程實讀phase0 manifest所有原bytes，按本fixture來源產研究檔，回實際UTF8 bytes；不可只抄manifest hash或預先放study。程式調原research checker/guard驗回，staged研究與receipt真讀回。
- 同owner/provider原writing prepare→writing brief釘同研究與全source→phase1 packet及parent receipt→同provider取得可寫raw3的全部資料；zero second start／local paid runner，原writing r0/r1此時仍未消耗。
- 同研究exact重送NOOP、同phase1重取不變；controller在研究回包/寫稿準備間exit後按原events續接，不重買不失owner。B再做真phase1 raw3→COMPLETED／原consumer，不能把Bootstrap終點冒全系統完成。

fixture provider只是工程正常可達性，不標真Claude/Drive/製稿E2E；Root另取真native run的同階段read/return bytes與single-run proof。禁止使用mock checker true、inject actor/來源callback、手組accepted receipt或已有study掩蓋缺口。

反例至少：phase0無研究是合法成功、缺required material真WAITING；錯owner/provider/phase/parent/ref、研究file集合/empty/UTF8/type/duplicate、研究接受後改bytes、phase1不綁研究、跳phase1/研究receipt假complete、二次start、換session新writer、舊context/changedpacket、錄音保護、counter不變；兩OS程序競爭與barrier後來源漂移的下一實際effect delta0。partial marker/targets及cleanup錯誤不能丟主因、不盲刪或假成功；忙鎖/foreign release不搶owner。

## 命令／預算

本次Root新票最多4個dev驗證exec；每次列argv/PID/UTC與執行版，不能迴圈/driver藏輪次。freeze後一次focused完整命令，原順序無filter/skip：

```bash
node --test --test-concurrency=1 podcast/tools/lib/podcast-native-phases.test.mjs podcast/tools/lib/podcast-native-writer.test.mjs podcast/tools/run-cowork-handoff.test.mjs podcast/tools/run-podcast-author-job.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/lib/podcast-web-session.test.mjs
```

final第一RED停，封後0改版重跑、0自動新Cloud。完整stdout/stderr/footer/exit、全部dev負件、source/test/import closure before/executed/after SHA、child cleanup保存。Root取真full diff/native後原Pi1次，作者不啟Pi/Claude。需新方案由Root三方裁定，不把新票當重置A/M/X cap。

## Done／拒收／回退

Done=從無research-pack的public正例完整到phase1、單owner/request/provider且零local paid runner、全部phase source/ref/研究checker/guard/transaction/parent讀回與counter原件；交source/API/版本schema差分、完整diff及run ledger。只簽Bootstrap正常來源可達，provider真網路、B consumer、週三normal與正式各分帳。

拒收：仍需預先研究才能phase0、只拒絕合法新集、用fake study或mock checker、phase間釋owner/新run/重買、原raw3 cap提前消耗、source/parent缺綁、future偷final/通知、跨owner、漏raw/closure/children或final非零。回退只不採新candidate；A accepted foundation、authority/locks/lineage/cap/原來源與負件保全，不部署／外送。
