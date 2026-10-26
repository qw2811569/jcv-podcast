## 裁定

**SOURCE：REJECT。** 本版不能簽ADOPT_NARROW，也不宜消耗唯一native trial。

- 原首版12PASS保留；corrective為**原12個method＋5個新增method，final 17/17、exit0**。
- dev1 RED／dev2 PASS／dev3 RED保原；corrective 3dev＋final已用，不授修改或重跑。
- **真12檔Node suites未跑；native trial＝NOT_RUN，count 0。**

已讀所供兩產品、兩YAML全文及證據；dev大stream只讀所貼節錄，不冒完整4893338B diff已閱。本次0工具／執行／寫入／派工。

## 已修到的部分

1. **shallow runtime gate已解除**：scope assertion改用自己的真Git fixture，保exact集合及foreign／missing／bad-base反例，不再依作者checkout的14a歷史。
2. **正常路徑receipt出口已接**：streams與完整receipt都有frames，正常三child測試真從capture log重建，比只讀return物件進步。
3. 已追蹤descendant的setpgrp／setsid正常路徑可進TERM/KILL及adopted reap；unknown adopted在正常收尾會非零、不冒自有。
4. readonly YAML仍是單job、固定P3 labels／runtime與三組argv；hosted退休、七pins分帳保留。

但以下兩項仍是本票原契約內的阻斷，不是要求全OS惡意隔離。

## P1：exception分支沒有own-grandchild reap／residual census

`run_supervisor`的`except BaseException`只：

- discover一次；
- 對已知owned發TERM/KILL；
- `Popen.wait()`等待direct children；
- 關handles、輸出receipt。

**沒有對已證own且被收養的孫程序逐PID waitpid，也沒有最後owned／unknown-adopted census。** 真孫程序即使已被KILL，仍可成為supervisor的zombie；`cleanup_failures=[]`不能證gone/reaped。非零退出有保住，但cleanup交付未完成。

同分支也沒收集各run的可得raw／結果；故mkdir或monitor例外後，receipt可只有空`groups`。現測試：

```python
... if receipt.get("groups") else []
```

會在groups空時直接比較`[] == []`，**沒有核任何實際child終態**。故障case只驗exception receipt，不驗完整streams，17綠未覆此根因。

另外，raw／pins／receipt階段再拋錯時，except把既有group／signal／timeout primary換成exception；不能稱原首錯身份完整保留。

## P1：parent-edge只核PID，未核parent當前start_ticks

`discover_owned`條件只有：

```python
item["ppid"] in run["owned"]
```

沒有確認table中的parent仍是已記錄的PID＋start_ticks。owned歷史PID保留後，若PID重用，可把另一程序的child誤認自有；其後`_safe_signal`只會核這個**被錯收child自身**的start_ticks，擋不住錯誤ownership來源。

這是明示foreign不得kill/reap契約的source缺口；**沒有原件證明本次已誤殺**，也不要求真機耗盡PID來證。至少應核同次table中的parent identity，並在provenance記parent start_ticks；失配不收編。

## 最小可採下一方案

僅整合兩檔，不動YAML、controller或資源：

1. 將**已證own清理、direct wait、adopted逐PID reap、最終residual／unknown census**抽成正常與exception共用的有界收尾；每項失敗另記，不跳過其他run。
2. 保存第一個primary；後續I/O／cleanup故障列secondary。逐組收可得raw，缺失明列INCOMPLETE；log仍輸出完整結果，不以空groups代證。
3. parent-edge核parent current start_ticks；unknown保持不殺、不reap並非零。這是ownership核對，不擴張為全OS防護。

**一組真OS正常＋故障測法：** 三child barrier，其中一組產孫程序並以握手等到provenance已記，再令孫程序setpgrp／setsid。正常版完成三exit0、重疊、log重建及own全部gone/reaped；故障版在同一握手後注入monitor I/O exception，核原primary、direct wait、孫程序實際waitpid結果、residual空及foreign仍活／可由fixture自行wait。另以有限process-table身份反例核parent PID相同但start_ticks不同時不收編，不必製造真PID重用。

tracked census只能證始末tracked bytes，非OS唯讀或完整import隔離；這項保窄限制，不另擴成泛化阻斷。

**原REJECT、billing負件及兩票額度全保。17PASS不代真Node平行、runner接入、required4／M1或formal。**