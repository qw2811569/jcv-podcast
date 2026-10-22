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
