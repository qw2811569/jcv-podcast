# K3-R5：SOURCE_CHILD_START_GUARD_ACCEPTED_NARROW

**簽兩path窄source接受。R4唯一test-bootstrap必修已完成，無剩餘必修。** 不重開S2、產品API、其他caller或既採合作guard／owned FD界線。

## 精確接受subject

Candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024`。

| path（相對candidate） | bytes | SHA256 | Git blob |
|---|---:|---|---|
| `podcast/tools/lib/run-child.mjs` | 7368 | `a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000` | `0512daffe7309f46d5d0166e19d0f0b85ab06880` |
| `podcast/tools/lib/run-child.test.mjs` | 24006 | `d792f7c1062c66f66fd0dce4ad674931d21b342852262df40fefca4e9ca3a38a` | `d5cfd5491d56b28c98f592774cb285bcf2d18a84` |

ROOT HEAD `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；candidate metadata seed HEAD `1e49669171d37363134aa791ba254d9f03fb34f3`。Native tree `c70c1ad39ffc9a7160a191b8a65542d132b3c0d5`不是commit。task `task_e_6adc6a0d111c83238ae1d005ff626925`。

helper與R2四真案／R4窄可接受版本整檔exact。本輪只核最後Python hunk；prefix811B、suffix19755B、const node至EOF19500B及14斷言均exact，唯一變更span為[811,4251)。

## 唯一hunk：已滿足

- `children_error`由None開始，FileNotFoundError後保持非空，後續讀表成功不清除；不再把不可觀測當成成功空表。
- Popen前真呼owned_children；不可用即OWN_CHILDREN_UNAVAILABLE，不啟worker。
- 失去觀測時，最多回報已記錄且仍活的Popen worker供原有有界清理；不新增foreign掃描。原45s/3s/5s/60s期限不變。
- finally遇觀測錯誤強制drained=false，cause明示，facts帶children_error；沿原非零125分支，不能被worker_exit0掩蓋。
- 正常可讀空表不設error，worker成功後仍可drained=true。這與下列真正常流一致。

## 採信兩份既有controller proof，本輪不執行

**正常direct**：Node24.13.1，08:32:32.923432Z–08:32:36.160082Z，唯一一輪exit0／timeout=false；inner14PASS、0fail、0skip，outer file1另列不加總。runner226681／outer226741；原L4 PGID226805、descendant226812，原strict processGroupAlive=false真PASS。Source coordinator自己reap226812/status9，worker_exit0、children_error=null、drained=true。無controller subreaper/preload/wrapper/reapassist；TMPDIR空及已知PID不存在有原件支持。

**unavailable**：真最終Python字串抽出，僅exact own-proc-children open注入FileNotFoundError及Popen計數。內226913 exit125，外226912 assert exit0；Popen0、worker_exit=null、children_error非空、drained=false、OWN_CHILDREN_UNAVAILABLE，5s inner／10s outer均未timeout。inner完整stdout/stderr先保存再assert，不是只保存解析後facts。

直接讀原raw，並核saved extracted-coordinator與目前source字串exact、派生注入僅上述兩處、inner argv攜帶的字串與派生檔exact；**未import或執行proof scripts**。正常空表與不可讀表已由兩流區分，不再需要新probe。

來源：`C02-S2-K3-R5-controller-proof/`的direct-invocation.stdout/json、unavailable-inner.stdout/stderr/json、unavailable-outer.json、unavailable-proof.py及其抽出／派生字串。原result的空footer欄位不改；metadata-parser-note／summary從同一spec「ℹ」原流分出14/1，非重跑。

## 完整性與未證界線

重核controller原37封件與新25封件manifest全bytes/SHA；18 native原件的WT/index/blob及controller/author/raw copies exact，兩source亦實檔/index/blob exact。Native full.diff59120B／SHA `98f727331f4ede98f85e940bf6b03ef03f314802ac52f3287e0dd8b78b8a052b` exact。author_original依package所指candidate路徑核，不猜ROOT canonical copy。

R5作者僅一次unavailable、full14=0；作者只供parsed inner facts、未另保完整inner raw的界線仍保留。本機新完整raw不倒稱作者原已提供。

原R4兩份Cloud L4 RED、作者超run、誤名controller來源不變，原因未證；本次接受不把它們改成CloudPASS。原R2/R4報告是當時結論，不覆寫；本報告僅關閉R4唯一待修。**不代表fullK/S2、所有consumer fence、雙OS、部署或native/formal完成。**

本輪0probe／0suite／0產品source或test edits。核驗start `2026-10-24T08:37:22.922920+00:00`（初次只讀package在此前）；end與heads/source/index首末exact見pins-after.json。僅新增本OUTPUT報告及pins/manifest，未複製舊封包或修改舊原件。
