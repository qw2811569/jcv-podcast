**設計裁定：七個固定operation可作原scope內的有限資料轉運候選，但尚未閉合，也不是既有port或source接受。** 不消耗或重置B原R1；不授施工、執行或新flags。

## A．owned caller同步包真正write：**原scope可容**

依原句「S-B可在owned caller包住其同步effects」，`freezeRaw`、`writeProductionReceipt`可優先沿此路接線，條件是：

- 確為同步effects，沒有await、child等待、既持outer lock或鎖反序。
- 全部真targets、immutable/no-op、partial、cleanup及typed語義保留；不能只守最後rename。
- helper的module-level root與本次primary root確實一致；傳入`podcastDir`不能被假定可重導所有內部路徑。
- parent仍負marker／manifest／register／catch責任。

`fetchOfficial`自身含cache寫入、await及最後`freezeRaw`，**不能whole-wrapper包leaf**。

## B．七literal的pinned view：**可，但須Root明確封有限轉運解釋及接口**

原prompt的「必要pinned input view」及「computed readonly child完整必要inputs先定位」容許此方向；但author-task同時明禁：

> 「未接profile的readonly child不可盲塞flags，更不可省context跑mutating legacy」

因此合法條件不是「改cwd後照跑舊Node」：

1. 真正執行callee的**同一Node process**，先由原`run-slot.mjs`有限入口核primary context、取自己的K private handle。
2. 此後才執行固定byte-exact callee/view；不能再spawn未核K的Node借父token。
3. 舊callee只寫ownedstage；view、JSON、companion均不取得primary authority。
4. 父K3實start與child primary K是兩個獨立義務；最後primary採用再fresh。
5. 僅七literal、原selectors／step predicate／業務argv；不變成任意module runner。

**尚缺Root裁定：** 明確確認上述「同process先真K、後執行隔離callee」符合禁省context原句，並封有限入口如何接收既定context與原argv。不能由本判讀自行增加內部CLI、通用dispatcher或授權欄位。

### 七項接口阻點

| operation | 判讀及未閉接口 |
|---|---|
| **B1 collect-reveal-scan** | 有export `main`／collector，可作候選。須保`isMain`與顯式呼叫恰一次、原exit/stdout/stderr；`main`使用default root，fetch imports亦有module-level raw/cache root，不能只傳collector的`podcastDir`便稱全隔離。 |
| **B2 collect-reveal-daily** | 頂層讀argv、執行並`process.exit`；普通import不等於保CLI語義。須具名封原argv交付、一次執行及exit處理；所有imports的raw/cache落點亦須封。 |
| **B3 preflight-new-call** | 有`runCli`，但first-pass與receipt都是async寫，不能整段入leaf。view內原scan／policy／first-pass關係、token入口及原checker須完整；verify-receipt與compute/write兩分支不能混為同一寫入案。 |
| **B4 comparison settle-due** | **條件最嚴，未閉。** 必保整份index及原逐row處理，不能filter成當前E。每受影響row須有own B/G、purpose/range；缺任何row來源即不能封整群採用。 |
| **B5 collect-sector-board** | 頂層argv／await／draft寫入；須保baseline/end與實際market-pack session關係、master/raw/cache closure及draft→真checker→promote同pair。`--out`不能代全隔離。 |
| **B6 collect-weekly-scorecard** | 七個outputs與module-init workspace/env依賴須逐項封。`tracking-universe.md`、實際env/token入口尚須具名；不得copy credentials或偷借LOCAL依賴。內嵌raw archive不等於另外寫`data/raw`。 |
| **B7 gen-weekly-scorecard** | HTML/JPEG可依原output path落view，但browser profile/tmp/download等殘件尚未證受控；目前只能**PENDING strict-stage閉合**。 |

## B4．多row／整份index與ledger：**原scope可容，不能借單E授權**

原`settle-due`遍歷完整index；background catch還會生成disposition及append。故需包含：

- outcome、raw manifest、settlement、ledger及terminal disposition各真effects。
- 不同row各核own immutable B/G；共同bank核五input與必要issuer／receipt語義，**不要求不同E的B/G raw相同**。
- 整份canonical index／ledger寫前，對實際受影響rows全部最後fresh，保append-once、foreign changes及原locks。
- 不能以逐row較早驗證冒整群最後驗證；不能nested leaf，也不能新造batch authority。
- 若現有K／checker不能完成此同步群核驗，須交精確缺口，不能補新validator。
- source拒絕不能被背景catch轉成primary `INADMISSIBLE`／disposition／append。

## B7．K3 `env`僅傳owned `TMPDIR`：**接口存在；禁令解釋須Root明確裁定**

`runChild`已有`env`參數，因此**不必然需要新flag或envwrapper**。

但須區分：

- **不是envwrapper的窄候選：** 原owned caller直接用既有`runChild(...,{env})`，僅在原環境上設定固定、contained、owned TMPDIR；不用shell wrapper、preload、loader，不重導authority／workspace／credentials。
- **原禁令仍禁止：** 用env注入替代callee、改module解析、偷換root/context，或以環境重導繞過缺port。

本包明列「0…envwrapper」，不能自行推成上述TMPDIR條件已獲准；**Root須明確封此窄解釋**。即使封定，也只證參數可傳：

- 不證Node／Playwright／browser全部遵守TMPDIR。
- 不證profile、downloads、traces及子程序殘件全在stage。
- LOCAL 1.62.1型別不是Cloud runtime證據。
- 原`playwrightLaunchOptions`只選executable；不得據此新增browser接口或宣稱tmp隔離完成。

## 證據與接受界線

Root的24files／50段exact及17個candidate source同bytes，只支持輸入身分；不證完整transitive closure、normal或兩OS。

仍須分驗：**start前漂移→spawn0**、合法start後await期漂移→下一primary採用0，以及B4全row／整群、B7真residue。SSH relay原句只證fetch回stdout，不授本輪網路，也不免primary adoption guard。

**本次僅有限設計判讀。B初票REJECT保留；V/A/C R1亦不因候選同版而轉接受。原R1／selected依Root原ledger，92、43rows/90、fullK2/C14/CI及S2/native/formal全部held。**