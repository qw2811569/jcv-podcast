# C03 Node24 目標 runtime 有界補驗

結果：`TARGET_RUNTIME_MATRIX_PASS_NARROW`。只跑一次原完整12個path案例；runner與matrix皆exit0，無重跑／source修補。這份結果補Node版本差異，不是新integration輪或正式部署驗收。

實際 physical repo：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`；branch `p3/system-completion-20261023`；base、執行前HEAD及執行後HEAD均為`cfb7210d8f267a3bae36fba7ee050c1998826a33`。實際Node為`v24.13.1`，binary `/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node`。沒有沿用舊889作為本次HEAD。

`probe.mjs`與Cloud原件逐byte相同，SHA`a862922ccc3d77c1f2b30313d0aba5515bba55a840ffff72e9a1577e969027fb`。`run.py`只改base、檢查當前HEAD／Node24.13.1及runtime欄位；12cases、assert、計數、tripwire、seccomp、permission policy、own-tmp及固定/bin/ln helper未變。精確差異列於`harness-provenance.json`。

四個C03 production/test pins先核為接受版，原9件readonly before/after逐byte相同。12個case assertions全部完成：2個預期正例、10個安全拒絕；具體錯誤／required gap與請求數在`matrix.stdout`和`root-runtime-result.json`。

合法raw writer兩輪：RSS4／provider2，RSS刻意invalid，因此complete=false；只證body的118bytes／SHA及同inodeNOOP assertion，不稱完整collector成功。一般target symlink的實際gap是`RAW_EVIDENCE_UNSAFE_RAW_EVIDENCE`，dangling／foreign為`RAW_EVIDENCE_RAW_EVIDENCE_DRIFT`。三個frozen drift案例均0RSS／0provider且全部watched state不變；legacy descriptor-only仍complete=true、0／0請求且descriptor不變。

seccomp loopback probe為EPERM，global fetch tripwire=0；所有Responses都是local synthetic。matrix stderr只有原`--allow-child-process` warning；固定helper的兩個path都先檢查在process自己的tmp內。原Cloud Node22的attempt1至6及原報告未改。

限制沿原核對：legal兩個中間state只在process內assert，未同時保存在matrix JSON；summary.reject_cases=11包含partial legal case，不能當11個安全拒絕。call_chain／reached_consumer為driver欄位，並非完整動態trace；frozen tree只驗具名watched paths。

未跑舊G1／G2／43suites或fullCI；沒有live upstream、credentials、外網、VM、Notion、deploy或錄音驗收。此結果不重簽原Pi接受，也不由執行者決定整包C03採用。raw argv/stdout/stderr/exit、readonly pins與artifact hashes均留在本目錄。
