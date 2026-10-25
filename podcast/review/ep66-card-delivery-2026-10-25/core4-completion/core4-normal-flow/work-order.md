# EP66 原四張：單一正常流程修復與真資料交付

Root 依既授 Podcast 施工／EP66製圖工作及本人最新「我就有發，別在那邊拖磨」接續本單。**EP64已發布依本人確認，停止IG查證與重問。** 真確認檔在旁邊 `publication-owner-confirmation/owner-confirmation.json`，保真現在時間與原ledger SHA；不能編網址、倒填發布時間或把確認等同事前已知／正式工程接受。

這是針對本輪已證 normal 接縫的一張完整候選，不把原S-B、Core、R與其他已停票的失敗／UNKNOWN／輪次改成零或綠；舊票原件照舊。Root負責最終採用，不自行修改產品碼。Cloud作者單獨負責下列範圍，Pi獨立覆核；其他代理在準備資料，你不是獨占codebase，保留別人原件，不跨owner改寫。

## 目的與交付

把原EP64凍結五檔與本期官方資料接成**一條真EP66 review正常流程**：原五檔結算→完整雙市場scanner→真CASH Q1及Q2–Q4選位→可供原core4 renderer使用的資料。不是再做純拒絕測試。資料截止10/22，週五slot10/23，下一觀察窗10/27–30，真現在製作日10/25，四個日期分開。

只做本集review實物，不啟正式writer／服務，不發布IG或Notion，不改交易、原shadow issuance、原calls／contracts、forecast閾值或既有15張圖。原native／formal、B3、CI與整體系統驗收仍另帳，不藉本單宣稱已完成。

## 已證問題與基線

- Base：R2 Git `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`，加Root真原件種子。R2 closure helper有10/23→22；main／正式helper僅三筆日期，不能混用。scanner與prepare產品檔則main＝R2 physical＝Git84原件。
- 正式stderr真為TPEx公司表Date1151023與行情asof1151022不符而exit2。原SB有真10/22觀測的歷史master原raw，已全部精確回收；不必把25日新master冒成22。
- 原scanner paired company-profile-replay只接受23日built_at／observed_at，無法容納「原觀測22、真現在重建25」。需顯式歷史review，不能改舊時戳或放寬普通live門。
- 原EP64 contracts無parent_population；prepare卻硬拒。既有adjudication已有有限缺省。原計畫window19→23必保；新有效尾22須由已驗閉市資料導出。真API已拒parent_population，R2 previous-window真找到0。
- 本人已確認EP64發布。既有owner-confirmation分支有cutoff、部分計分consumer只認published_versions；**本集review必接受人類確認的發布事實**，保留proof kind及真recorded_at，不能再卡回「請本人提供IG」。預設live／事前驗證不因review通道而放寬。

## 程式範圍與責任

只允必要改動以下既有模組及對應測試；不必全改，完成後列實際檔案與原因。需要其他caller時先向Root送具體source證據，Root處理同一正常流程的必要接線，不另開一串模型。

- `podcast/tools/scan_biaotai.py`、`podcast/tools/test_scan_biaotai_holiday.py`
- `podcast/tools/prepare-reveal-inputs.mjs`、同名 `.test.mjs`
- `podcast/tools/lib/q2-publication-provenance.mjs`、同名 `.test.mjs`
- `podcast/tools/compute-verdicts.mjs`、同名 `.test.mjs`
- `podcast/tools/check-scoring-population.mjs`、同名 `.test.mjs`
- `podcast/tools/check-definition-lock.mjs`、同名 `.test.mjs`
- `podcast/tools/lib/friday-selection-authority.mjs`、`podcast/tools/friday-selection-authority.test.mjs`

禁止改AGENTS／CLAUDE、原policy／threshold、其他 source票或其cap。不要新做通用writer、測試專用launcher或讓wrapper吞錯回GREEN。沿既有CLI／public API／replay root及資料receipt；marker、root、SHA與時戳護欄必須真驗。

## 真資料與正常執行

Root種子manifest列唯一實際位置；不要猜controller絕對路徑可在Cloud使用。資料至少有：EP64 calls／contracts／原HTML／4PNG（ledger SHA exact）、EP66原preclose、SB與九份原raw、16筆真官方價量／法人、五日TAIEX總報酬、正式registry／types、FROZEN CASH issuance、官方calendar，以及本人發布確認。`normal-replay-inputs/`由獨立資料代理用原R2 producer準備，不是合成行情。

採既有 `.tmp/friday-replay-*/docs/self-media/podcast` 的**有限實體**工具／資料root。只複製必要modules／原件，不能複製全repo、音檔或node_modules。使用原scanner／collectors；缺真正行情可用原官方endpoint取歷史資料，保真取得時間／returned date／wire SHA，不用FinMind或mock替代。cache／output／history／policy／registry／types全部顯式指向此root，`--no-history-write --no-policy-ledger-write`，不污染其他checkout。

原scanner argv模板在 `data-readiness/existing-entries-and-positive-target.json`。week-start19、week-end23、price-start16、verified-closure-last-session22不能換成別集／別週；paired intake SHA由真檔計算，不填placeholder。顯式review模式要保原資料時間與新產物時間、限制隔離root，不能把事後研究作為23日前已知。

保原calls／contracts bytes與SHA，逐ID／profile核對後產新lock，保原計畫窗／閉市依據／有效窗兩種語義。owner proof在本集review記為owner-confirmed，平台獨立SHA或事前取得仍不冒綠。不要把未驗證寫成沒發布，也不要把新確認冒成23日前證據。

## 驗證、完成與停止

先用**這組真原件**重現上述拒絕，接通producer→consumer；不要先花整輪補mock拒絕案例。開發驗證只針對已改動／新失敗，不反覆跑無關suite；無額外Root自設逐命令硬上限。原舊票命令帳另保留，不把它們轉成新票零次。封版後列完整實際commands／版本／stdout／stderr／exit與時間。

必要正向：

1. 真22日觀測／25日重建的profile replay在顯式review下通過，普通live不放寬；全市場與原流動性／法人拆分／排序／股本／公司行動門保留。
2. 真EP64原calls／contracts缺欄且原終點23不改，直接ep64與previous-window都唯一選中同一五檔，新lock有效尾22。
3. 真本人確認在review被消費、原五檔逐檔計算，TAIEX使用發行量加權股價**報酬**指數−2.270825%，不拿價格指數替代。沒有URL時標owner-confirmed，未聲稱url-verified或事前驗證。
4. 實跑真EP66非空雙市場scanner及後續reveal／verdict／selection／card-data／draft projection；不能用typed BLOCK、空榜或另一集fixture當正常成功。Q1為真FROZEN CASH零股票；Q2–Q4從真掃描原序選，不把台達電／光寶口播研究名單填格。

必要反向：raw／intake／owner ledger引用換SHA、錯ID/profile、缺閉市證據、未來master、普通live錯日、canonical root誤用review旗標、確認時間倒填，以及未知publication，均保原拒絕或明確typed未驗狀態；不一律接受未知。

封版測試至少包含原Python holiday suite與上述實際改動Node suites，並保同版真normal原命令證據。只跑必要suite，不把不同版本的綠相加。真renderer可由Root在既有本機Chromium完成；若Cloud缺browser，不下載整套／改測試吞錯，交足真資料與HTML再由Root做視覺段。

最後交完整diff、實際測試與normal receipts、輸入／輸出SHA、真scanner與reveal／verdict／selection，以及能由既有presentation／renderer消費的card-data／projection或精確生成入口。不得只交「READY、82 tests passed」摘要。

Pi看同版source＋原件＋normal，不由作者冒審核者。Root可安排一次具體修正回到同一作者／同一task，修後重新驗受影響的final版；不能無止盡換新task。新增不同風險或真的外部依賴才回Root，不能讓本人再答同一發布問題。

Root最終交付是四張1080、四張240、HTML／更新總覽及ZIP，兩方實看同版。Cloud source與資料通過不代四圖已交；四圖review交付也不代正式系統部署或公開發布。
