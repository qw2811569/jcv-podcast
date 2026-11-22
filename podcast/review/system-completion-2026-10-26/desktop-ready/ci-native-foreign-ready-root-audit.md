# CI foreign-ready：供原Pi source門

**建議ADOPT_NARROW，待原Pi／Root裁定；本次未見未閉的同scope source阻點。**Task task_e_6adf9cce0d8c83239a32bd943aca4bc6，tree ab8e37d70a2109932b81598cd0c54c978ec09cef。未採source、叫Pi、push或CI，native trial仍0。

原件前綴：cloud/ci-native-foreign-ready/。

- root-archive-readback.json：44 regular files／789,456B，base64/gzip及逐件count/path/type/bytes/SHA全符，已安全還原unpacked，0原件執行。tar mode僅0600/0644、逐件還原讀回同；producer manifest缺mode，沒有假稱獨立mode pin。
- root-case-readback.json：完整四case與source/pins比對。
- native-event-recovery/public-validation-ledger.json：11個public命令、兩patch原時間／SHA鏈、完整command JSON/aggregate及單final計帳。

## 封版與final

test **38,263B／SHA256 37c840ea97ac6646a4e9f8668858963a8ce5a4df86427f3eb46d488b9ef765cd**，與archive executed-test.py逐byte同。對輸入05498e11…，只matrix方法變，其餘18方法的body／AST及方法外全部file bytes相同，無skip／減斷言。

真final：Python3.11.15、PID6059，18:34:24.893711Z→18:37:11.913723Z，exit0／suite1／dev0。完整stderr2699B已全文讀：19具名methods各ok，footer **Ran 19 tests in 166.683s／OK**，stdout0B、無timeout；11件before/after pins同。舊identity四FAIL、handshake dev RED及全部舊cap保原。

## 四case實核

| case | foreign PID/ticks | grand PID/ticks | escape後PGID/SID | grand waited |
|---|---|---|---|---|
|setpgrp normal|6084/1034997|6089/1035483|6089/6086|6089|
|setpgrp fault|6091/1035917|6096/1036311|6096/6093|6096|
|setsid normal|6101/1036706|6106/1037099|6106/6106|6106|
|setsid fault|6109/1037548|6114/1037962|6114/6114|6114|

每case真foreign-ready檔、post-exec child原PID/ticks/PGID/SID對parent獨立/proc；NUL分割argv非空list逐項等spawn，before/after六穩定欄相同、非Z/X、pollNone。helper未signal/reap foreign；fixture finally自己kill/wait，四次均-9。

source wrapper先呼original_discover、取指定grand owned/provenance再原樣return，沒有fake owned。事件真順序：foreign ready→edge/provenance→allow_escape→真setpgrp/setsid ack＋proc→normal才放parent／fault等下一monitor。Popen後立即try/finally，ready期限3秒；清foreign先於落proof，primary優先於cleanup/proof次錯。

四case都有三direct非Z/ticks匹配OS snapshot與全部direct waited；normal三exit0，fault三-15且首OSError保留。指定grand exact waitpid/status15；residual/unknown/cleanup_failures空。七個閉合frame逐offset/length/strict base64/SHA重建receipt＋六streams，逐byte同原件；此24 streams全空流，沒有冒非空案例。

## 真命令帳

Root授權唯一GET：HTTP200、GET1／redirect-refresh-retry0、36 public typed nodes／redactions0。safe原件先durable，1,769,934B；沒有存raw/private/credentials，也未再GET。wrapper／原helper／schema分別pin。

兩turn view相同只計一次，**11個completed commandExecution：可見產品驗證0dev／1final，沒有額外compile/filter/第二suite**。event85／exec-6d283d4f-ee26-48dc-b12c-6c4b3b1b8642是唯一Root capture；e80c1cc6…封定controller只一個Popen及固定suite argv。event25 Python heredoc經AST核只有Path/read_text/index/find/print來源片段，不能因文字含測試名算dev。

fileChange43、55皆final前，機械順序套05498輸入正好還原37c全文，event61亦讀回37c。final後0產品fileChange，僅read/diffcheck、add/commit、make_pr文字artifact及報告。

native command是rendered、aggregate是combined，未冒原OS argv/分離streams；suite argv另由封定capture與receipt核。app_server_events空，21個外層code-mode input由原safe policy留UNKNOWN摘要；本帳核完整public completed execution/fileChange/MCP效果層，不宣稱有JS原稿。界線交Pi判，不追加GET。

## H1原前門source／保護pins

helper d70b741d…、native/退休hosted YAML 0fe603f6…/7924ac3f…實際bytes吻合final；原7 protected pins同凍結baseline。未改7pins補pretrial未知。

原R2 p3-runner-readback.py ce88ce65…只讀systemctl、核jcvp3ci/jcv-ci-1及 **RuntimeMaxUSec=3000000000（50min）**，錯即raise。原YAML在npm/selftests/三群之前已執行它，並show MainPID/ControlGroup/AllowedCPUs/**MemoryHigh/MemoryMax**；後者是輸出供Root核，不冒新增assert。原unit f604009b…為50min／MemoryHigh2G／Max4G／CPUs6-7。

installed guest **6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb**，同final pin及18:44:42Z actualcontrolSHA。原register先clean：stop/active/PID/cgroup/ownership或I/O錯誤會拒，才重建scratch／移憑證並記creds/scratch receipt，之後有30GiB及start檢查。本輪未呼register，不把歷史cleanup代fresh。

以上供Root/Pi決窄採後H1；沒有fresh補讀Runtime/MemoryHigh/creds/scratch。原H1 job具上述讀回，兩版各一次計畫仍須Root裁定。P1獨立CPU0–5不動；本票focused PASS不代真Node三群、native／Desktop／formal。
