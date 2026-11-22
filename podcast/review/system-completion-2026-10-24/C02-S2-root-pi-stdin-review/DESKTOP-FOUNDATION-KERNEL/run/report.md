## ① 本票裁定

- **FOUNDATION_SOURCE：REJECT，產品採用0。**
- **正常checkpoint：REJECT。**

依所供完整候選source、ledger及final aggregate裁定；未獨立重算SHA，也未讀未供imports全文。全程0工具／執行／寫入／派工。

### 最要緊的P1

**1. owner終局與partial不能可靠辨識。**  
`podcast/tools/lib/podcast-native-writer.mjs`的cancel先存CANCELLED，再由`clearActive→loadActive`要求record仍為active state，必然拒絕；source與final test6相符。

問題不只這一行：

- request／event／record已落盤而active尚未建立時，缺全域durable intent；另一request_id可能被當作新空窗接受。
- `replace`只fsync目錄，未fsync暫存檔；event建立後亦缺完整目錄持久確認。
- loader只驗部分shape，不驗request原bytes、event鏈／sequence／transition／hash與record一致性。
- public read仍active-only；歷史request分支也未完整驗證終局鏈。不能靠自比`record.writer_ref`證own history。

**2. 同一授權仍有三條不同讀驗路徑。**  
新增`validateNativeResearchPacket`沒有caller；freeze／grant／start與handle仍走舊弱validator，public phase reader又另走一套。grant/start未核exact frozen P0，也未fresh重核registry／日期／已錄／交易及原source。handle借caller refs，leaf忽略`staging_root`、未完整核phaseRef；`regular`仍lstat後重新開pathname。

**3. prepare效果與正常proof未閉。**  
`podcast-native-phases.mjs`的producer／copy／sidecar寫入仍在worker mutex外；缺brief會執行整handoff plan，沒有封成所需機械producer範圍。唯一正例只從research-brief起步，無raw→brief、真並行BUSY、持久中斷／history全證；factory import還會註冊test。

承認局部改善：**parent null比較已修、public reader確有被測試呼叫、provider已算SHA、returnDir已預建、下游主要mutator已typed unavailable**。不沿用已消除的舊指控。

### 真帳

**6個dev `node --test` attempt，其中5個有TAP footer**；另有syntax checks。7/7後尚有四次patch，不能當final同版。final exit1且缺終場footer；中止機制UNKNOWN，不能斷言Ctrl-C／SIGKILL。原cap違反與負件保留。

## ② K→R方案：ADOPT_WITH_MODIFICATIONS

從accepted84乾淨建立K合理；不再疊整個unsafe prototype。最小封定三項：

### 1. K只封owner API，不預造R能力

K公共面限：

- `withNativeWriterMutex(..., action(permit))`
- `requestNativeWriter`
- `readNativeWriter`
- `cancelNativeWriter`

mutator可收同module私有permit，驗root／held fd identity／有效期，nested不重取flock；callback退出即失效。permit不是writer授權。packet／grant／start／handle／complete／consumer不export或先typed unavailable，零效果。

沿原worker.lock inode，不unlink、不PID／age回收；不改author-job、route或既有authority。

### 2. 持久順序與取消／history語義先封清

**新request：**持鎖→辨識既有intent／owner／history→新效果admission→durable global intent→request／PREPARING event／record→active發布；各檔file fsync、發布後dir fsync及同bytes讀回。任何中途缺件保UNKNOWN，不得換request_id重買。

**取消：**核own PREPARING→取消intent／terminal event／record持久讀回→核active pointer仍屬exact自己→unlink＋dir fsync。不能透過active-only loader排斥剛完成的合法terminal。terminal已成而pointer未釋的crash，須能按exact自己終局安全收尾；不清foreign pointer。

**日期：**新reservation照真當日normal／真未來future admission；歷史read與exact request/cancel NOOP不重跑當日admission。own PREPARING的取消可跨日，因只終止reservation、不授製稿；仍核身份與完整鏈。歷史重送不可續grant、刷新時間或影響別人的active。

### 3. 只衍生必要既有kernel，證據由controller封存

可復用具名原件的**機制**，不借其業務授權：

- `author-resume-authority.mjs`的O_EXCL→file fsync→dir fsync順序。
- Friday private strict bytes／同fd讀驗演算法，衍生native utility，不改Friday、不冒已有generic export。
- `cowork-session-guard.mjs`的own-token釋放概念；不是把per-E guard當global mutex。

新4dev＋final＋Pi1須另封。缺檔／load／syntax都記帳；final非零仍收至自然終場，若有界timeout則記INCOMPLETE及真kill/wait，不補造footer。teardown前保全case原件，不只包聲明文件。

## ③ K的驗收上限

K必交真public：

**request→PREPARING→跨程序讀回→own cancel→durable terminal→active釋放→歷史exact NOOP→另一owner合法reservation**，並核：

- 真兩OS尚持鎖BUSY、零效果；
- nested真permit成功，偽／過期／跨root拒絕；
- 各持久邊界真中斷，partial不重買、foreign不改；
- 跨日取消／history與新request日期門分帳。

通過也只可簽 **writer durable kernel窄接受**。K沒有P0、研究或製稿正例，**不得稱foundation P0／Desktop完成**。

R須待K同版source／API／正常proof接受後，另證raw→原brief/freeze/method→完整copies→共用validator/public reader→exact grant／STARTED及next-effect fresh gate。再後續研究採用／writing／consumer串行；各層PASS不加總成整鏈接受。

**本輪不授施工、重跑或新source額度；原票REJECT與全部歷史帳不變。**