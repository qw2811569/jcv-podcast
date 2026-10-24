# R4 真正本機 controller direct：PASS，待root／原Pi接受

按root新授權，只跑一次原command：Node24.13.1 `--test podcast/tools/lib/run-child.test.mjs`。07:45:13.807004–07:45:17.083065Z，direct outer PID/PGID/OS session10718、controller runner10714，exit0、timeoutfalse，無controllerkill。實際inner14/14、0skip；outerfile1pass另列，不能加成15項。

原L4同wrapper PGID10810、descendant10820實際執行：保留wrapper groupfalse/initialalive後，strict processGroupAlive(originalPGID)false斷言通過；sourcecoordinator原facts記owned_reap[{pid10820,status9}]、worker_exit0、timeoutfalse、drainedtrue。不是另單child替代，也沒用外wrapper幫它reap。事後這三個ownPID的/proc均不存在；ownedTMPDIR已空。

## 必要capability與執行界線

跑前helper/test/index/blob/readonlyregion exact。本機Linux proc掛載，own children檔可讀；只query GET_CHILD_SUBREAPER成功、沒有設subreaper。為核empty children不是不可見，必要capability check起一個0.2s自身sleep child，own children真列出該PID，正常wait回收。此為必要OS能力檢查，不是產品APIprobe或額外test；原件proc-child-visibility.json。它只證這次本機必要能力，**不能倒推Cloud /proc可見性**。

唯一完整direct沿未改sourcecoordinator；runner只執行原Node command、stdout/stderr落盤、TMPDIR限定own output及自有outerjob的未觸發安全timeout。沒有preload/另一subreaper/wrapper助通過，沒有source/test/斷言修改或extraAPIprobe/card/rescue/Pi/重派。

## Cloud負件與未證界線

原R4兩份Cloud author-side run仍各inner13pass/1L4fail、exit1。作者第二份命名controller的原件不是本機run；真正本機證據只本NEW output。原109sealed包完全不覆寫，全部109entries重核SHA/bytes exact。

Cloud owned_reap[]/drainedtrue與source owned_children捕FileNotFoundError回[]可能構成visibility疑點；沒有當次proc能力材料，仍**未證**，不能把這次本機PASS稱為CloudRED已解或歸因Node版本/環境。source安全/最終接受由root沿原Pi集中審；這份PASS只補本版必要本機對照。

source前後helper7368/a129、test23537/7703與三readonlyregions全exact，candidateHEAD仍38a76f6802bdb19752b7fd422434ef4d33414c1c，rootHEAD84ee未改，0source/refs/index變動。raw stdout/stderr、argv/clock/PID、result與pins-after在本目錄。未簽SOURCE_CHILD_START_GUARD_ACCEPTED，不關fullK/S2/native/formal。
