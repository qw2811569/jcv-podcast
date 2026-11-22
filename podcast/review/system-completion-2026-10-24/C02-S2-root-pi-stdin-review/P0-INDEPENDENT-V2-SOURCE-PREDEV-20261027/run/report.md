本輪僅供文靜讀，**0工具／執行／寫入／派工**。

## 裁定：暫不GO；框架方向採，但有確定always-RED與驗收缺口

新版確實已改為26個具體handler、真API／OS／syscall案例；兩golden也不再依賴未存在的P API。**但目前五source尚不能封作baseline／after oracle。**

### 1. 確定always-RED：所有fixture request使用非法mode

位置：`podcast/tools/testlib/native-p0-contract-fixture.mjs` → `fixture()`：

```js
mode: 'today'
```

K原契約只有`normal|future-prepare`。因此`reserved()`及正常鏈會在原K request就被拒，尚未抵達P0。

須依fixture真synthetic日期選合法mode，並同步core預期；**不能改K接受`today`救框架**。

### 2. 確定always-RED：新owner ID不合原grammar

`P0-PRESTART-CANCEL`與`P0-STARTED-NO-CANCEL`用：

```js
f.request.request_id + '-next'
f.request.request_id + '-other'
```

suffix只允許`[a-z0-9]{6,32}`，額外`-`非法。這兩處不能分別證明新owner成功或STARTED下真BUSY。

須產生新的合法request ID，保原日期／其他request欄位。

### 3. 正常鏈實際次序與expected不一致

`P0-NORMAL-OS-CHAIN`目前先OS B grant/start，**之後才跑permission provider**；metadata描述則是完整packet permission讀驗後，另一OS grant/start。

須先完成P3真denial及全packet讀回，再grant/start，讓consumer接縫真成立。仍明記permission provider是synthetic；STARTED不證provider invocation。

## 其餘必修驗收缺口

### 4. typed拒收只驗code，不能證typed identity／critical／cause

`requireTyped()`只要求`event.error`和code匹配；worker亦未回傳`instanceof NativeWriterError/NativePhaseError`事實。因此plain Error掛code即可通過。

須補真class identity、critical適用語意及cause原件，cleanup案例保原primary身份；不能只驗字串。

### 5. prototype案例可能錯拒合法closed-own輸入

`invalidArgs('prototype')`只加inherited property，own keys仍完整合法。原K的closed-own檢查並不禁止這種prototype。

**若Root未另封plain-prototype規則，不能預設必拒。** 刪除此錯誤expected或具名演進ABI；不得逼產品放棄既有own-property語意。

### 6. crash完整after-state恢復可被永久UNKNOWN實作假綠

`P0-CRASH-PREPARE`即使`completeBefore===true`，仍接受retry回UNKNOWN。這不足以驗收已封的完整SOURCE_FROZEN recovery-only成功路。

完整且已獨立驗真的after-state案例應要求成功退休own intent、零producer／record追加；partial案例才要求UNKNOWN。`P0-EXACT-NOOP`已有正向恢復，但應讓兩處expected一致。

### 7. selector gate硬鎖舊十項，缺inode六案

`P0-REGRESSION-K68-FULL`把parent argv精確比對`META.selectors`舊十項，與Root此次要求包含inode六案衝突。

須由Root另版封完整selector manifest／總ID集合；保舊metadata與exports單hunk原件，不私改原expected。不能為通過此斷言漏跑inode suite。

## observer／proof限制

- `recordRead()`用自建`readCursor=0`，未觀察實際fd offset；原O_RDWR寫後offset、混合positional／implicit讀可能被錯標完整readback。須核實際offset及read generation，不能只拼coverage。
- pathname write內部open／copy及未覆蓋IO不能靜默缺`IO_WRITE_CHUNK`後被`noReconstruction()`當零效果；不支援時須明HARNESS。
- `barrier()`缺boundary目前可直接ProductViolation；若是合法IO觀察缺口，須分HARNESS，不冒產品RED。
- `Child.finish()`未核exit code／signal與`WORKER_FINISHED`，有RESULT便可過；須補正常終場協定。UNKNOWN停launch設計可保。
- fixture在加入`this.fixtures`前失敗，已建立的workspace／cleanup可能失去追蹤；須先登記資源，再做後續fallible setup，保存失敗原件。

## 兩golden及permission判斷

- **raw golden方向成立**：真原build/write/check/freeze，不呼P0；尚未實跑，不能稱已PASS。
- **permission golden方向成立**：parent預建returnDir、Node permission限制、先真P3 `ERR_ACCESS_DENIED/FileSystemRead`、再逐member讀完整bytes並寫回，由parent逐byte比較。
- golden自造owner的`subject_id`不是SHA，故只能明標**permission結構control**，不能冒合法P0 identity golden；也不能用它替代產品正常包驗證。

**結論：ADOPT_WITH_MODIFICATIONS，先修上述source／Root selector版本，再封完整runtime與期限。K仍未接受，本次不授baseline或產品launch；原4dev＋baseline-final1帳不變，Cloud／LOCAL目前皆0。**