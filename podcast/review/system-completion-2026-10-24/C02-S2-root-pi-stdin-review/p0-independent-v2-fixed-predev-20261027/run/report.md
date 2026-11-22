本輪僅文靜讀，**0工具／執行／寫入／派工**。

## 裁定：ADOPT_MODS；尚非PREDEV_READY

前輪七項主要修正已承認：合法mode／request ID、permission先於grant/start、真instanceof、合法inherited-property正例、完整SOURCE_FROZEN recovery必成功，以及新版11 selectors均已接入。**不復活舊finding。**

但供示source仍有以下具體驗收缺口，不能僅待accepted K／closure便launch。

### 1. 獨立正常包oracle缺owner／phase身份核對

位置：`podcast/tools/testlib/native-p0-contract-fixture.mjs` → `verifyPacket()`。

目前未斷言：

- `manifest.owner_ref`等於本次真`f.writerRef`；
- phaseRef的owner／request身份等於本次writer；
- `core.observed_at`合法且綁原prepare intent時間。

`P0-PARENT-NULL`的變造負例不能補正常包身份正例：**自洽但綁錯owner的產品，仍可能正常包通過、變造包拒收。**

須由tester以真reservation／原intent原件獨立核對，不拿SUT reader回傳互相比較充數。permission golden維持synthetic例外、不得冒P0身份接受。

### 2. `nextMutation()`把非效果的open當mutation，可能false RED

位置：`podcast/tools/lib/podcast-native-p0.contract.test.mjs` → `nextMutation()`；worker → `beforeOpen()`。

worker對任何O_RDWR／O_WRONLY open發`BEFORE-OPEN`，parent一律算下一mutation。但**不帶O_CREAT／O_TRUNC的既有檔O_RDWR open本身不改bytes**；合法實作可能開fd後核身份並拒收，仍被判產品RED。

須區分：

- 真create／truncate或write等材料效果；
- 非mutation的descriptor取得／驗證。

不能為讓框架綠而逼產品改用pathname或放棄原fd策略。

### 3. fsync與fdatasync被同一必達boundary接受

位置：`podcast/tools/testlib/native-p0-contract-worker.mjs` → `syncComplete()`。

`fsyncSync`、`fdatasyncSync`、`FileHandle.sync/datasync`均發同一`FILE-FSYNC`；handlers未核`via`。因此**要求真fsync的案例可由datasync觸發並通過**。

須保留實際syscall區別；若Root另准等價durability，需明封契約，不能靠同名boundary默認等價。

### 4. source-inode fault尚有namespace污染風險

位置：`podcast/tools/lib/podcast-native-p0.contract.test.mjs` → `inject()`。

`source-inode`把原件留在來源同目錄的`.p0-old-inode`，沒有像已接受KINO那樣核「除目標leaf外無新增」。原producer／原料inventory若會讀該目錄，拒收可能來自backup，而非held-source inode drift。

須保留原inode於被驗來源namespace外的私有retention，並記替換身份及非目標inventory不變；FIFO案例亦須明分backup影響。**這是待封的因果缺口，不宣稱已實跑假綠。**

## 其他帳目

- `Child.finish()`的exit／signal／stdio／唯一RESULT及最後footer核驗已有實質改善。
- 完整SOURCE_FROZEN成功恢復、partial UNKNOWN與零重建已分開，方向採。
- goldens仍未執行；不能預稱真producer／permission已PASS。
- 新selector v2優先；plan內舊「10 selectors／68」文字須Root同步封件，不能成為漏跑依據。

**五檔目前維持Source修改待審，0dev／0final；原4dev＋final1不變。** 凍框架、accepted K停owner及完整closure／期限／capture具名GO仍全部必要。本答覆不授baseline或產品launch，不轉W ownership，也不授P0／Desktop接受。