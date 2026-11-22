本輪 **0工具／執行／寫入／派工**。全文靜態審閱，不冒稱已核磁碟原件、hash或34個引用。

## 裁定：REJECT；暫不授此版Root dev／final／pilot GO

產品 `podcast/tools/material_review_mvp.py` 有以下具體P1；凍結tests不改，額度不重設。

### 1. 路徑入口尚未逐祖先NOFOLLOW

**行段：**
- `build_view()`：直接 `os.open(source_root, …O_NOFOLLOW)`。
- `_load_catalog()`：直接對完整pathname stat/open。
- `write_view()`：直接 `os.open(target.parent, …O_NOFOLLOW)`。

`O_NOFOLLOW`只約束最後一段；更上層symlink仍被kernel跟隨。例：`--source-root /trusted/link/repo`，其中 `link` 指向外部目錄，所有相對來源仍可成功讀取；output parent同理可能在非預期位置建立衍生檔。現有test07只測root**以下**的symlink，不能證此入口安全。

**最小修正：**三個入口由可信起點逐段以held directory FD開啟，逐段NOFOLLOW／NONBLOCK並核named-held identity；不要先用`resolve()`跟隨symlink再當安全證明。

### 2. 新output目錄存在首次身份採樣窗口

**行段：**`write_view()`的 `mkdir(target.name)` → `stat(target.name)` → 捕獲`identity` → open。

**觸發：**mkdir成功後、第一次stat前，另一程序把新目錄移走並換入空的foreign directory。目前會把替換目錄當作自己建立的目錄，隨後寫入兩檔。後續identity檢查只證明「替換後一直沒變」，不能證own creation。

**最小修正：**建立到首次held identity之間須有具名排他／安全發布協定；例如先取得私有staging目錄的held ownership，再以不覆寫方式發布並核精確before/effect/after。不能只增加一次stat或把陌生空目錄視為own。失敗保留真後態，不清foreign。

### 3. Markdown並未交付所要求的旁路一頁

**行段：**`_markdown()`只輸出item標題、分類、路徑、引句及limitations。

實際遺漏：
- 候選摘要／tags；
- 五項關聯及其雙邊身份、日期、限制；
- 查詢詞與search results；
- URL-only的URL及逐項NEEDS_READ；
- 待查候選。

因此即使JSON正確，指定的一頁仍無法完成「舊主張／關聯／候選建議／待查」用途。test14只要求Markdown含一句原文，不足覆蓋此交付義務。

**最小修正：**以相同安全文字區塊，投影上述既有JSON欄位；不增加分析器、模型或批准流程。item另保留catalog的`artifact_status_note`、`source_date_kind`及必要`inference_note`，避免輸出時丟掉來源身份限制。

### 4. 關聯契約目前可空證據通過

**行段：**`build_view()`的relations loop只要求`evidence`是list，之後原樣copy。

**觸發：**`evidence=[]`仍可輸出帶`evidence_state="two_source_quotes_read_back"`的relation；重複relation ID、未知item引用、非法nested dates也沒有被拒。`semantic_claim_verified=False`不補「雙邊引用已核」的結構缺口。

**最小修正：**對本MVP既定雙邊關聯要求兩份有效observation，核relation ID唯一、item引用存在、具名日期格式；驗讀狀態由實際checks推導，不直接信任輸入的「read_back／confirmed」標籤。日期核合法性不等於程式判定語意或known-at。

## 已成立的窄項

- `_read_source()`對root以下祖先及leaf使用FD相對開啟、NOFOLLOW／NONBLOCK；regular／nlink1、有限read＋EOF、before/after named-held generation及fullfile receipt方向成立。
- recursive observation收集涵蓋items、日期evidence及relations；同path共用receipt與bytes。引句核指定byte range、UTF8、line anchors及所供quote receipts，不另找同句替代。
- URL-only不fetch、不製造quote成功；future item排除當期search；confidence不授權，候選身份不升格。
- exact既有兩檔NOOP分支不主動寫檔；但不能因此補新目錄ownership窗口。
- tests是實質獨立契約；Root所報before **2 golden PASS／12產品缺檔RED**另帳接受為報告，不冒本輪重驗。

## 五關聯與內容限制

catalog所述語意界線可保留：

- **REL01**：不同資料窗的內容比較，不證舊週判斷錯。
- **REL02／03**：保存draft與後續交付稿的追問／排程描述，不證公開承諾、事件已發生或條件已驗。
- **REL04**：研究candidate與交付版本不同；同日先後未知，不是已發布反證。
- **REL05**：文字前提的衍生對照；不證PNG呈現、發布或實際生成因果。
- **M07**只是假說；**EP64 draft**不等於實錄。EP64節目既有發布接受不受影響。

修版Source窄覆核後，才可由Root進既定完整14case及後續pilot門。pilot須真核4原件／34 observations、來源前後與兩衍生檔；原生頁、UI及人工成效另驗。無人工baseline，省時仍 **UNKNOWN**，不新增逐筆本人批准。