## 本票裁定

- **SOURCE：REJECT，產品採用0。**
- **正常／故障proof整票：REJECT。**
- **目前native試跑：不准；NOT_RUN，count0。**

已讀所供helper、test、兩YAML全文及final stderr／receipt／Root派生讀回。40檔還原及SHA核驗是Root已核事實，不冒本人獨立解包重算。

### 已成立與仍阻斷之處

本版已實作**確切grandchild PID/ticks入provenance後才release，escape ACK＋真/proc核回後才正常放行或下一monitor注fault**。不能再沿用舊「只見檔案即release」指控。

所供四case讀回也支持：normal exit0、fault非零且primary exception；三direct wait、指定grandchild實際adopted waitpid、residual／unknown空，以及receipt＋六streams重建。這些改善保留。

**剩餘實際RED是foreign身份baseline未等post-exec ready。**  
source在`Popen`後立即取`foreign_before`；四case均before argv空、after完整，其他五身份欄位相同。這支持fixture起跑時序歸因，**不是已證helper誤殺foreign**；但六欄不變斷言確實失敗，不能刪argv、改判綠或把整票接受。

final為**19 methods、4 subcase FAIL、完整footer、exit1**。0dev＋final1用畢，原票停線不變。

## readiness窄修：ADOPT_WITH_MODIFICATIONS

限`script/ci`實際路徑 **`scripts/ci/podcast-desktop-preflight.test.py`** 的指定method；helper、其他18methods、兩YAML及七pins不動。兩項必要封定：

1. **ready與baseline必須是真同一process。**  
   child atomic發布ready後持續存活；parent在3秒單調deadline內核PID/ticks、PPID、PGID/SID、非Z/X及exact spawn argv，再採baseline、啟supervisor。argv應按真cmdline的NUL參數邊界核對保存的argv list，不能以模糊字串包含判斷。ready缺失／child死亡／身份不符直接FAIL，不用sleep猜測或接受空baseline。

2. **從spawn成功起即進finally保護，失敗也留證。**  
   readiness讀驗、assert及supervisor操作全部受保護；失敗路徑亦保存ready／proc／錯誤與cleanup原件。fixture只清自己foreign child，有界kill/wait/reap並記結果；不得因保存proof失敗跳過cleanup，也不得以cleanup錯遮原primary。原六欄比較與既有握手／reap／frame assertions完整保留。

新票**0dev＋final1＋Pi1**可按此另封；本次不是派工或執行授權。唯一final全19methods跑至終場，RED後不改版、不重跑。

## H1／H2排程：可條件採用，現在不觸發

同意不必等所有產品整合才首次揭露runner問題。**H1／H2方案ADOPT_WITH_MODIFICATIONS**，條件如下：

- **H1前門：**新readiness同版final全綠、完整case原件及source再次覆核接受；Root封accepted84＋exact四CI產品的SHA/tree。不能只憑19PASS直接push允試。
- **每次觸發前：**Root fresh核原controller admission／job allowlist、queue、HOLD／月額、磁碟、loaded profile與原2CPU／4GiB總額。labels、runner API為0或GitHub權限不代允入。不得為讓run起來改VM／metadata／七pins或資源。
- **H1一次feature push，H2一次Draft PR自然事件；總native至多2、每版1。** setup／RED／partial／missing均記該次負件，不能另dispatch／rerun補票；H1失敗先停，由Root/Pi重裁，不自動推H2。
- **H2核實際PR merge checkout。** head H2不等於`GITHUB_SHA` merge tree；required4與native須對同一實際受測整合tree核帳，不能拼H1或PR32舊收據。多個job仍受原單P3 lane admission串行約束。
- joblog需可重建helper完整receipt及六streams；focused19的case目錄未由YAML輸出，就明列未取得，不能冒已回收。helper內reap與外層guest/cgroup／credential／scratch清場分別驗收。

**H1只簽既定十二Node檔與CI執行鏈，不代writer/phases／Apps／mailbox／required4／Desktop或formal。** Root兩次排程上限不是本人hardcap變更，也不重置任何作者舊cap、RED或UNKNOWN。