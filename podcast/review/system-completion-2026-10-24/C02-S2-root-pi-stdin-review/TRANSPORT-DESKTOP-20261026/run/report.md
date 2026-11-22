## 裁定

- **SOURCE：REJECT；product adoption＝0。**
- **LOCAL proof：僅接受原focused raw確為4/4 PASS；完整正常／故障證明INCOMPLETE。**
- **Drive／native／formal：NOT_PROVEN。**
- corrective方案：**ADOPT_WITH_MODIFICATIONS，僅方案採用，不授本次施工。**

已讀所供三產品全文、audit、工單與raw；0工具／執行／寫入／派工。EP65全文未供，僅確認新碼確實import並使用原`Rclone`；其base／seed byteexact依Root核件，不冒完整原class覆核。

## Root audit核定

### P1：intent不能防重送——成立

`send_files`只擋`.unknown`；既有exact intent令`write_once`回False，仍往下copy。故**SIGKILL後尚未落unknown＋remote暫不可見**，以及兩process競爭，都可再次mutation。

catch又只包copyto：後續lookup、cat／metadata驗證及mapping落盤失敗未統一保UNKNOWN；`record_unknown`自身失敗還可能遮primary。這不是immutable旗標能補的。

須以persistent mutex＋durable intent決定唯一mutation winner；任何未完成intent均先UNKNOWN。從intent到最終mapping讀回統一保可能write、primary與cleanup；reconcile只讀，不能由absence補傳。

### P1：protected write root漏驗——成立

`roots_distinct`只驗`resolved[1:]`；receive把output放第0位，故本checkout的staged可繞deny。reconcile亦未完整驗journal；其他checkout保護根未閉。receive更先mkdir才查ancestor。

修正必須**read roots／write roots分離**，每個write root逐一驗實體邊界，並以受核dirfd完成操作；不能靠參數位置或單一`HERE.parent`。

### P1：實傳source仍可變——成立

hash／stat完，寫intent後仍把原pathname交rclone重開。最後檢查與外部open之間可換bytes／ancestor；事後remote hash拒收不能撤回外傳。

須傳**同fd驗出的完整bytes所建立之own immutable snapshot**，或可驗fd交接；保source→snapshot→intent→remote全鏈。再加一次stat不算修復。

### P2：其餘audit均成立

- A的六欄closed `writer_ref` object被當非法；目前字串fixture不證互通。
- mapping nested refs、容量／alias、member原序與remote name推導未閉；existing mapping不能只比header。
- download先寫再讀舊receipt，未綁same mapping／output，可能假NOOP。
- reconcile重建時間戳撞write-once；成功核回後send仍先擋unknown，正常重入契約未完成。
- pretty config path會被轉dict後canonical bytes誤判drift；CLI原pin bytes與實際config ref混帳。
- 重複CLI flags可覆前值；`kind=[]`可裸TypeError，provider一般例外亦未安全typed化。

## corrective須補封的細節

方案涵蓋真正常鏈與故障原件，方向合理；採用前補明：

1. **mapping v2**的`manifest_json`須保原UTF8文字，不重序列化；重建bytes同時核manifest_id／ref，再驗所有ordered members。嵌入與JSON escaping後的mapping大小也須預先有界；超量具名拒收，不截檔。
2. **config_id**明定canonical算法及完整欄位，包括credential的「路徑」、不含其內容／hash；`public`固定key集合，與本次配置逐欄對帳。raw_ref只保原格式來源，不能重開UNKNOWN namespace。
3. **A refs**按封定closed shape與型別驗證；跨key重排合法，metadata不授權。A未接受事實不因形狀互通改綠。
4. **single winner／恢復**須真兩OS程序barrier、copy期間SIGKILL、延遲visibility、post-copy及journal失敗；核回後reconcile/send均可exact NOOP，零新增copy。
5. **snapshot／protected roots**須列明Root可信預建範圍及跨checkout保護根；不得由任意caller自報即可放行。信任邊界不宣稱抵抗同UID任意惡意改盤。
6. 正常pretty config＋A ref＋三檔send→v2→receive→雙NOOP必真成功；故障cleanup保primary，安全typed CLI不得洩stderr或裸traceback。每case證據須在tearDown前保全並核SHA。

## 證據與額度

原4PASS確含真subprocess三檔往返、重送counter不增，以及catch-based UNKNOWN／一次reconcile；不是全無正例。但逐PID／argv／UTC原件已刪，缺finish／cleanup及dev版鏈，**不能倒補或簽完整LOCAL_TRANSPORT Done**。

原C dev用量維持UNKNOWN；commands自稱「第四次」不代完整ledger。新票是明列新scope與新額度，不洗舊cap／缺證／UNKNOWN；全部三產品delta仍須同版重新審。保原候選與負件，不自重跑、不派工、不升source／native／formal。