# CI corrective 唯讀核對（限Root指定兩點）

結論依原Pi實質覆核：**SOURCE REJECT，native trial NOT_RUN/count0。** 先前「可將normal trial與例外cleanup限制分帳」僅是風險分層建議，不作採用或越過原gate；Root已保此gate。本版17PASS不能代本票明定的own-descendant／foreign ownership契約完成。

subject：task `task_e_6adf74c02ae4832389ce7391b38f28cd`；tree `07f3ac22da56e59e83d7ceabd0bee71726899410`。64個candidate檔bytes/SHA只讀核相符；產品僅helper25884B／SHA `22f02b75a3c8114f3d40e0e2e7de92057dbc6cc77033b856b22b59053861757c`及test21196B／SHA `ad23c8a000397c8387a64e42005d3f1c5e7c470eae4cf831b1141cc70d5bd2af`。final raw：17tests、exit0、Python3.11.15／Node22.22.2、15:47:54–15:48:39 UTC，執行版與before/after pins相符。dev3大stderr保原，沒有把全文4.89MB當全部逐字已讀。

本次0測試／模型／Cloud／CI／環境／產品修改。只讀新兩源的相關完整段、原final/footer與Pi原report。

## 已閉合且保留的成果

- shallow gate：test:345–383改獨立真Git fixture，不再對native checkout要求14a歷史或作者workspace差分；exact集合及foreign/missing/bad-base反例還在。
- receipt出口：helper:482–486及exception:523–530真正emit完整receipt frames；test:121–125從capture log重建receipt與六streams，另有corruption反例。不是只讀return物件。
- final的原12methods＋5新增methods皆出現ok，無skip footer；包含已追蹤setpgrp／setsid正常清理、unknown正常收尾非零及foreign保留。這是工程synthetic，非真Node suites或native接受。

## 1. exception收尾沒有adopted reap／最後census（本票實質缺口）

helper:488–531對已知own發TERM/KILL、等待direct Popen、關streams並export exception receipt；此分支**沒有os.waitpid收養孫程序、最後owned residual或unknown adopted census**。正常分支:396–454已有這些步驟，但例外路徑沒有共用。故已證own孫程序被KILL後可仍是supervisor zombie，cleanup_failures空不能證gone/reaped；groups/raw也可能缺。

fault test:220–254確只用單一direct sleeper；mkdir案例 `receipt.get('groups') else []` 可在groups空時變成`[]==[]`，沒有檢任何實際孫程序。該路固定非零，所以沒有聲稱這項目前能把exception洗成GREEN；阻斷的是明定cleanup/proof Done尚未完成，不能借outer cgroup將此條改為接受。

最小真驗方案：同一3child fixture，一組產孫程序；握手等實際provenance已記PID/start ticks，再setpgrp或setsid。正常版與monitor fault版用同一機制，fault後要求direct wait、孫程序實際waitpid、最後residual/unknown、可得raw、首錯與foreign仍活／可wait，不接受空groups的條件式assert。

## 2. discover_owned未核parent當下start ticks（本票ownership缺口）

helper:102–114僅以 `item.ppid in run.owned` 擴展，未要求同次table中的parent start_ticks等於saved parent identity。之後safe_signal核child自己的ticks，無法修正其來源已被錯認。這是純source predicate缺一條；**沒有證據顯示本票已發生PID重用或誤殺**，不要求真機耗盡PID。

最小真驗方案：有限process-table單元case，parent PID相同／saved ticks A／current ticks B時不收編child；匹配ticks的正例仍收編，provenance記parent PID+ticks。只測資料與採用結果，不執行PIDreuse或對fake PID發signal，不擴張成全OS對抗隔離。

## 下一票界線

原Pi report已明示不耗唯一trial。建議只讓正常與exception共用一個bounded finalizer，收direct/adopted與最後census，統一逐組raw/receipt並保第一primary；補parent identity predicate及上述有限正負例。這是具名新方案，不在已封版corrective上補跑或改版。原3dev/final、17PASS及各負件保原；Root決定新票與原Pi覆核，source接受後才談一次真trial。tracked census非OS唯讀這項保窄限制，沒有新增泛化阻點。
