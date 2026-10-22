# F6：修 _RealReader proc FD 列舉生命週期，保原完整 audit

同Cloud作者新增明確窄範圍：native_capture.py＋test_native_capture.py；不改SOURCE28、不改CanonicalCapture／Permit／coverage，不以 NativeBackend type／PID白名單／吞FD_RACE讓綠。與F5同一次最後sourcefreeze/matrix，先小checkpoint／targetedtests，仍由Root/Pi/獨立Claude差分審。

Root 已真實證，而非只推測：`native-proc-self-audit-root-probe.json` euid=0，originalcollector SHA2763e678…未改、capture5a18…、receiver type一直是_RealReader。真Root整機proc_audit拒FD_RACE；隔離僅自己PID的真 /proc/<PID>/fd I/O（PID根列舉為SYNTHETIC）也拒FD_RACE。PythonPath.iterdir先materialize並關自己的列舉FD，清單仍有那個已關FD；原collector在PID仍活時正確把readlink/FileNotFound當FD_RACE。新reader沒有原NativeBackend exacttype的selfskip，所以這是既存接線缺陷，阻擋native採集；F1新差分接受仍是該差分的窄接受，不冒native已過。

Root 的**未寫production原型**可用，完整script在native-proc-self-audit-probe.py：

```python
class StreamingProcPath(type(Path())):
    def iterdir(self):
        with os.scandir(self) as entries:
            for entry in entries:
                yield type(self)(entry.path)
```

只把Reader.proc的固定/proc path改這個局部path receiver；透過Path subclass的 `/` 保持fd子目錄串流迭代。C.proc_audit原演算法仍完整處理每個PID/FD，列舉fd保持活到原loop讀完，沒有排除self／iteratorFD，列舉FD本來O_RDONLY且不在repo。其餘來源、proc root／fdinfo／cgroup／kernel scope不變；不能全域monkeypatch pathlib或傳caller-selectable proc根。

同一Root真self-probe結果：原Path FD_RACE；streamingreceiver idle真讀成功[]；同PID開真private repo O_RDWR FD立刻被原collector觀察到pid/startTicks/writePathSha/cgroupSha，關FD後解除。Root整機原型仍會因其他真進程FD變動FD_RACE，**照常保留拒絕，不冒全host/native綠、不偷偷skip其他PID**。初次owner euid1001整機PROC_PERMISSION_GAP另存owner-diagnostic（最初tier文字誤寫root，euid欄真值1001，以新sudoRoot原件為準）；不要把權限診斷拿成真正root結果。

請實作最小固定path生命週期修正，命名跟codebase；F5原audit也沿修好的同一canonical路徑或同pinnedreceiver，不用type偽裝／自定looserproc scanner。全Source28原bytes不動、沒有新auditor-ownedleaseexclusion或較鬆gaps。

必要consumer測試：真ownPID idle連續掃描不再自造FD_RACE；真ownROrepo FD仍無writer；ownO_RDWR會被原collector抓到，close後無writer；真foreignchild持有private repo可寫FD可被原collector抓到，不只mock一個row；PIDrootenum若限制要標SYNTHETIC且fd/syscalls真；真的foreign FD在PID仍活時消失仍FD_RACE，不能swallow；iteration exception/earlystop無fdleak；正常phase/ownedlease觀察還保正確rootownwriter row，不讓原Guard/Boundary/predictor預期被selfskip破壞。既有capture47／adapter32／原完整typed72等最後一起同version驗。

Root獨佔pins/runtime/CI/docs/VM。新source須Root重pin並三方差分審，原SOURCE/nativeflagsfalse不動。初次原型不是installedbootstrap或NativeSession proof，不能替代真staging。此是同scope真bug最小修根因，不包新wrapper或放寬驗收。

--- F5 design C1-C4 consolidation, root adopted ---
Root 已完整讀獨立 Claude `a871f76` 的 F5設計審：ACCEPT_DESIGN，採其 C1–C4。原8ccPi設計與Root工單保留，此為必要明確化，不加新entry/driver/一般人批准。

C1：既有SSH operator互動TTY以sudo後真root `/usr/bin/python3 -I -B -i` 啟動，cwd `/`（repo/vault外），只fixedabsolute非symlink installed entry的runpy.run_path→同次verified_modules map→同maptrust._CapturePolicy→prep。不能改sys.path/從checkout載入／把另一mappolicy混入；同REPL保持object。中斷/HUP/exit皆LOST，不換tmux/systemd-run/supervisor維生。Root留固定語句/transcript hashes，privateENV/Capture不stdout/Cloud；python_history在外部範圍如實記載。

C2：check() 是「零Ref／Unref／續期／產品寫入」，允許只追加CHECK或INDEX_ADVANCE私有journal。index比較基準為上一次已接受index，acquisition原始raw/witness永久留；舊refs不可刪/重綁、其他HOSTKEYS/stablepolicy exact。新增Ref SAFE_ID/三欄/vaultrootcustody/hashbytes，strict JSON schema friday-native-release/v1、id匹配、scope staging，baselineRef不能在candidates或staging-service-prep。這個index-advance不驗plan/CI/reviews/timewindow、不產Permit；正常gate獨立全驗。新rawSHA/witness/seq/prevhash先durable才成下次比較基準，避免新增後再重綁漏驗。原candidate recheck_capture_policy仍fullraw嚴格。

C3：Root fixture與target三timer bytes只遠未來OnCalendar +Persistent=false，無OnBoot/Startup/Active/UnitActive/UnitInactiveSec。Root初始十timer準備獨立記錄，N保持absent；這只是stagingfixture baseline，不給formal沿用。Ntimer在prep還持有service時的restore gc=true必真證，若不GC留原HELD，不能先closeprep去湊GC。既有writer/unit/sibling衝突就中止，不停別人。

C4：整份same-treeCI先完成才進3600s prep窗口。Root在剩至少300s時不再開始新的apply／review等待，預留正常restore＋close；期限到後不得自動Unref／續期，不能把「blocked後close」解成越過frozendeadline允許Unref。進B3者仍原獨立recoveryPermit；超時／未知partial依原HELD/LOST保存，不宣稱cleanup。_validate_ref全域拒vault第一段staging-service-prep；prep私有reader分離，candidate規則不弱化。

原公開prepare失敗若Ref已送，要可由原opaque本機handle／例外附同handle診斷並留下真stage，不可exception finally關bus/kill卻寫RELEASED。沒有增加caller選unit/path/expected/deadline或可JSON重建authority的介面。

--- Actual sudo-root probe receipt, prototype not production ---
{
  "at": "2026-10-22T05:54:57.752230+00:00",
  "tier": "REAL_ROOT_PROC_FD_COMPONENT_SYNTHETIC_SINGLE_PID_ENUMERATOR_SEPARATE_WHOLE_HOST_READS",
  "euid": 0,
  "readerTypeUnchanged": "_RealReader",
  "originalCollectorUnchangedSha256": "2763e6785bdf6b8efa5721f8e1fd5bc414d64a8b70a7b3ced07bdd9f553bd3c2",
  "captureSha256": "5a18ef90254811e11cd73c63c9bbb657e2f2314af52b136b4ec0a816b0ddf6fa",
  "originalRealSelfFDEnumeration": {
    "accepted": false,
    "errorType": "Refused",
    "code": "FD_RACE"
  },
  "prototypeRealSelfFDIdle": {
    "accepted": true,
    "rows": []
  },
  "prototypeActualOwnWritableFD": {
    "accepted": true,
    "rows": [
      {
        "pid": 2248629,
        "startTicks": "86624722",
        "laneProcess": false,
        "writePathShas": [
          "c2972e4ca5c4fd70e91f391b6f957db593e4f4ecc01d0db73c6065f74417c1e4"
        ],
        "cgroupSha": "dbf07a5149c220cafd47e97182aab70bb68e7041a0deabb4fe44173d647db0f7"
      }
    ]
  },
  "wholeHostOriginal": {
    "accepted": false,
    "errorType": "Refused",
    "code": "FD_RACE"
  },
  "wholeHostPrototype": {
    "accepted": false,
    "errorType": "Refused",
    "code": "FD_RACE"
  },
  "productionFilesEdited": false,
  "sourceClosureOrNativeSessionAccepted": false,
  "scope": "prototype enumeration lifetime only; no PID/FD exclusion, no collector type change, no swallowed race; private temporary file only"
}
