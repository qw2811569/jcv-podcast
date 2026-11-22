**結論：耗時有真實技術原因，但一天估時失準、接縫未封就拆票，以及命令計帳失守，是Root可避免的管理返工，不能全歸因於安全要求太高。下一步應先封正常operation交接契約，不立即再派四owner改碼。**本輪0工具／執行／寫入／派工；以下只裁方向，不接受候選Source或增加額度。

### 一、難點與責任

真正難點不是「多加幾個cap」，而是同一操作穿過W、authority helper、admission、IMAP、A、P：每層原本自行開檔、配置Buffer、包錯與關資源。局部有界，不代表整鏈同帳；前後檢查也不能補讀取前的配置限制。合法intent unlink後，原FD仍須讀回，nlink=0又不能被誤判foreign。這些是合理技術成本。

但producer改了、真callee仍自行讀；ledger有poison欄位卻沒有寫入者；P正常支路另mint帳；own write漏預留，都是接縫契約未先落實所致。這些是靜態拒項，不冒實跑失敗。Root須負責完整呼叫圖、逐項producer→consumer對照與combined command計帳。24 shell加可見child下限74已至少98，超過80；本票停票成立，不能換票或本地續寫洗額度。

### 二、最小下一步

先封一張正常線契約：最早W mint L→permit一次綁定→authority／admission→IMAP／A／P共享→freeze→intent退休→guard archive→子scope關閉→最初owner最後退休L。

其中逐項指定：誰預留、誰以真identity commit、誰charge allocation、誰保存first poison、誰撤銷未成功open的reservation，以及誰關FD。已commit高水位不退款；poison後業務IO停止，但純cleanup仍可完成並保primary。

authority接縫方向成立：由`podcast-web-session.mjs`同檔抽原純bytes驗證，legacy wrapper與native共用規則；DTO只是已解析資料，不授權、不接reader callback。這是必要owner範圍提案，**不是現在授權施工**。

正常成功須同時做到：單一L貫穿真支路、首次配置前受限、合法退休FD按W原證據接受、packet inventory持至最後return、child依原協定完成close／EOF／wait-reap與清場。不能靠略過guard、重建intent或換帳成功。之後仍是完整Source／closure→dev1，門不變。

### 三、兩項接縫裁定

**episode-contract：**現有完成後DTO不能替代registry／types入口驗證。優先在原檔抽最小純bytes入口，吃W已核同generation的兩份Buffer，共用原驗證與組裝，不複製規則；需先列明必要owner。若保留同heldFD重讀，必須由固定內部有限讀入口核原generation及allocation length，不能仍交無界`readFileSync`。

**IMAP schema：**固定pin不等於零資源成本。該16149B schema若被explicit read／解析，應納同operation L並沿原pin驗證；一般Node module loader讀碼不納此工程，維持既有runtime closure。

離線MVP的12素材／34 observations／14case是獨立進展，不代Desktop接受，省時仍UNKNOWN；Claude連兩次拒絕後停用也不補新session。下一份應是可核交接契約，不是更多READY。