# K3-R4 最終窄覆核：INCOMPLETE（僅一項 test-bootstrap 必修）

## A／B／C 裁定

**A．helper本身可窄接受，沒有必修source缺陷。** 本版與R2四真案4PASS的helper整檔相同，合作guard／可識別owned FD界線不變；本機本版14案亦真通。不是要求產品新增平台支援或重寫資源管理。

**B．本機supported Linux上的14PASS證據成立；兩path最終gate仍INCOMPLETE。** 唯一必修是test Python coordinator的「讀不到own children卻當空集合」分支fail-closed。這不否定本機L4已真strictgone，也不要求Cloud轉綠；但bootstrap不能把不可觀測寫成drained=true。尚不簽兩path整組的 `SOURCE_CHILD_START_GUARD_ACCEPTED_NARROW`。

**C．來源／超run負件只准明確限定，不能洗白。** 兩份Cloud author streams各13PASS/1 L4 FAIL/exit1；第二份雖命名controller，仍Cloud來源。作者兩run違反一次限制，保留。不能宣稱CloudPASS、歸因Node或/proc、fullK/S2/native/formal完成。

## 精確subject與完整性

- ROOT HEAD `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。
- candidate HEAD `38a76f6802bdb19752b7fd422434ef4d33414c1c`；native tree `04a27c1dc0ee136dba7e8c7179ddc262ca797571`不是commit。
- `podcast/tools/lib/run-child.mjs`：7368B，SHA256 `a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000`，Git blob `0512daffe7309f46d5d0166e19d0f0b85ab06880`。
- `podcast/tools/lib/run-child.test.mjs`：23537B，SHA256 `7703cb5085dbb083bdba020784b18b361cecec74dbfb2e7798d7f8d17e0ceb0e`，Git blob `52e10de7f03903a7ae1a9f800c38d211041b8696`。
- 自己全文讀兩source、R2報告、指定controller／local proof；重核原109-entry及本機9-entry manifests全部bytes/SHA、兩path實檔/index/blob。R4 prefix811B與suffix19755B對seed逐byte exact，變更僅Python字串；const node以後包含三test hunks仍R3原樣。
- R4 native diff68015B／SHA `57d670fc42f6741e2e0cf281441e41fac1cad83d4b78bad92bb93f09f2b50d5d`及來源更正原件保留。原R2 report8575B／SHA `57fd82e5462eaeada6a46e3c82624af2f9ee8e53309a758e240662508853b222` exact。

## 三個舊test缺項已真收斂，不再重開

1. **L4**：`:194–195`直接驗原wrapper PGID strictgone；不是只把zombie當stopped，也不是用另一terminal child替代。
2. **writer**：`:397–412,429–433` spawn時登記close/error promise，normal/post-kill/finally各1000ms race，finally確實await；舊第二次無界等待已消除。
3. **G6**：`:370–381` open與spawn每mode有自己350ms race／finally清timer；保原error identity與onSpawn0，不靠controller60秒。

本機唯一direct：2026-10-24T07:45:13.807004Z–07:45:17.083065Z，Node24.13.1、exit0、timeout=false、inner14/14、fail0/skip0；outer file1另列。outer10718／controller10714。原L4 PGID10810／descendant10820；原assert通過、source subreaper真reap10820/status9；worker_exit0、timeout=false、drained=true。不是本輪重跑，不加總unique/native。

必要能力材料確實存在：本機own children可讀，另own sleep child實際可見且wait回收；GET subreaper preflight不設flag。真正direct沒有controller額外subreaper/preload/wrapper幫忙，只有TMPDIR限定。故這份local PASS及strictgone本身可以採信，**不因待修catch而回改成RED**。

## 唯一必修：Python字串內的觀測失敗 latch

位置：`run-child.test.mjs:35–39,56–63,78–94`。

現碼FileNotFoundError→`[]`，與「成功讀到空children表」不可區分，進而`:60/:63`回True或`:81`寫drained=True。這是**靜態確定的報告／cleanup門缺陷**，不是本輪動態RED，也不證Cloud當時走過catch。兩Cloud原L4仍失敗，不能據此宣稱整suite已出現假綠；已知的是drained觀測可能不實。

最小修補只在既有Python字串，維持其餘JS/helper/14斷言不變：

```python
# alongside drained = False
children_error = None

def owned_children():
    global children_error
    try:
        # keep the current exact /proc own-pid read
        return [int(value) for value in open(
            f'/proc/{os.getpid()}/task/{os.getpid()}/children'
        ).read().split()]
    except FileNotFoundError as error:
        children_error = repr(error)  # sticky: later readable cannot erase it
        # Only the recorded Popen worker, if still alive, is known here.
        # Lets EXISTING bounded TERM/KILL drain stop it without foreign scans.
        return [child.pid] if child is not None and child.poll() is None else []

# inside existing try, BEFORE Popen
owned_children()
if children_error is not None:
    raise RuntimeError('OWN_CHILDREN_UNAVAILABLE: ' + children_error)

# at END of existing finally, BEFORE facts / exit selection
if children_error is not None:
    drained = False
    if cause is None:
        cause = 'OWN_CHILDREN_UNAVAILABLE: ' + children_error
# include children_error in emitted facts
```

以上是一個fail-closed hunk的幾個接點，不是新框架。保原45s worker、3s TERM／5s KILL與60s outer期限；已記錄的own worker仍走現有有界清理。未知adopted descendants不能憑不可讀表宣稱已回收，不掃foreign，不添加另一層subreaper。

**預期**：首次能力不可用時不啟動worker，facts明示children_error、drained=false、非零（既有125）；若中途觀測失敗也sticky非零，不以worker_exit0掩蓋。正常可讀空表且worker成功才可drained=true。缺能力是bootstrap FAIL/INCOMPLETE，不冒helper產品RED。只需有限test-only unavailable分支檢核；本輪不追加probe或重跑14/card/rescue。

這個hunk的理由是既有Linux coordinator觀測／退出契約要誠實，**不是要求在不支援的OS成功**，也不要求補Cloud能力材料才能先修。沒有第二個產品必修、沒有S2/API/caller/金融尺變更。

## 執行／保存

本輪 **probe=0、suite=0、production/source/test edits=0**；僅新report與pins/manifest，原root-prompt.txt保持原樣。初次mkdir因既有prompt目錄而拒絕，未覆寫；其後確認只有prompt，才新增自己的檔案。這不是產品setup或動態測試失敗。

核驗計時start `2026-10-24T07:59:38.146524+00:00`；首批只讀檔案在此之前，未捏造首讀時間。實際end見pins-after.json。145個原件（含兩source、兩index、既有review與root prompt）首末bytes/SHA/inode exact，兩HEAD不變；本OUTPUT manifest自身除外。

最終只剩上述 **一項test-bootstrap fail-closed hunk**。helper窄可接受、本機proof可採信、Cloud兩RED／超run仍保留；兩path整組最終接受尚未簽。
