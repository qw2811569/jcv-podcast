# NP-NATIVE-CORRECTIVE：原候選四根因整合修復

**僅草案待Root全文讀／封版／派送；本檔不代封版或source接受。** 原Pi先審原候選，Root據原件接此票。Owner為新具名Codex Cloud作者；你不是唯一作業者，不回退其他owner修改，不再派模型／Cloud，不碰外部checkout、GitHub、VM、metadata、controller、資源、provider或發布writer。

## 來源、範圍、額度

Root將以未接受候選tree `a02aef8dc5a332e3d4987e6892a0f3b6ebd415b2` 封新seed；其餘runtime沿原accepted `14a933e76e84c4115870e50f22d35fdccfac7fb5`。候選保「未接受」來源，不因作新起點變成已採碼。先讀Root實際seed／manifest／原Pi原文，核產品bytes；不得從main dirty樹補料。

**產品只改2檔：** `scripts/ci/podcast-desktop-preflight.py`、`scripts/ci/podcast-desktop-preflight.test.py`。本方案不需要改native YAML：其現有 `python3 -I -B scripts/ci/podcast-desktop-preflight.test.py` 和helper CLI應保可用。`.github/workflows/podcast-desktop-preflight-native.yml` 2829B／SHA `0fe603f6ad64abadc865b4747ce1a92f6a04c13b8443168200cfaa81ca72e6e3`只讀；若發現確需YAML hunk，先交具名原因給Root，不自行擴scope。舊hosted退休2472B／SHA `7924ac3fcb666b275bceeef3d39bbc963d165063e5f17f6fb3cfa452b1be72f7`、原required4／M1／7CI pins全部只讀。

新票**最多3次dev驗證＋封版1次focused final＋原Pi1次（Root執行）**。final固定 `python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`；允有限synthetic子程序及真正Git fixture，不跑原12檔Node suites／完整CI／真GitHub／VM／付費provider。保原票4dev／final／12PASS與dev1 RED，本票不覆寫或歸零。

每次dev/final保完整argv/stdin、UTC／monotonic起迄、PID、Python/Node版本、執行版2檔及全部readonly pins、stdout/stderr原bytes／SHA／真exit。construction raw另存 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-corrective/` 及原生tool transcript，僅commands/pins/streams/receipts/final、含實碼diff，不放產品整樹；不把作者workspace scope塞進runtime通過條件。final前封版，之後0產品修改；final失敗停，不重驗、不偷偷買第4dev。不複製整樹／歷史集數，不自行加stub、依賴或wrapper。

## 四個根因全部閉合

### 1. 提交scope與runtime分開，但原assertions完整保留

原test `test_product_diff_allowlist` 對作者真repo執行 `git diff 14a...`，要求4產品＋工單精確差分；native checkout卻只有depth1。這是Cloud workspace驗證，不是每次合法native runtime的依賴。

將此case改為**獨立、真正的暫存Git fixture**：建base commit，再產生original allowed paths的tracked/untracked變更，保原exact changed-set assertion；新增foreign path／少path／錯base物件都須真拒絕。所有git命令指向fixture，不能再讀實際checkout的14a歷史／untracked狀態。原method與12tests的實質斷言保留，所有runtime cases真跑；不skip、不移除整段、不continue-on-error、不把錯誤變PASS。作者自己的真2檔allowlist／readonly保全仍以construction raw另核，不能用fixture代它。

證明fresh/shallow風格checkout沒有14a物件、合版多其他合法檔案時，runtime selftests不再依作者狀態；fixture對超scope仍拒絕。不要只補fetch-depth掩蓋綁錯層。

Git fixture須在自身repo顯式設定fixture author/committer（local git config或單次-c），不可依Cloud/global Git user已配置；不改HOME或主機Git設定。作者只交本地diff／原件，0remote push，避免未審source自觸發CI；Root用不符合workflow自動前綴的review/p3-*封author seed，接受後另推p3/desktop-*才做真trial。

### 2. 完整receipt自己也要從真job log逐byte重建

原helper只印receipt path/bytes/SHA，正文在guest會清掉的scratch。修為與streams同樣閉合、可重建的receipt chunks：版本／kind／offset／chunk長度／總bytes／SHA／END完整；包含PID/PGID/SID/start ticks、OS snapshots、每組exit/signal、primary/cleanup、pins及最終結果。保stdout/stderr完整binary與空stream，不只tail。Root不需SSH搶讀暫存檔、不新增artifact action或付費依賴。

selftests必須從**實際capture的log**解析frames，重建六streams及receipt，逐byte核SHA和exit／overlap／cleanup；不能只拿函式return物件或assert有CHUNK字串。測空stream、跨chunk binary、缺／重／亂序／截斷chunk、錯長度／SHA／END；錯frame不得被當有效proof。成功與失敗／signal／exception都保可得原件；raw缺失如實標INCOMPLETE且非零，不補造。

### 3. own descendant變PGID／SID與foreign邊界

原residual只掃最初PGID，adopted waitpid(WNOHANG)回0仍可能overall0。修為有明確provenance的own process樹／身份紀錄：PID+start ticks、父關係、初始session/group及後續已證轉換。啟動前記baseline foreign children；不能把「同帳號／PPID=self／新adopted」直接當自有。

對**已證own**且setpgrp換PGID、或setsid換SID的descendants，有界TERM→必要KILL→wait/reap；direct Popen逐一wait。必要Linux subreaper只收已證own身份／PGID，不用waitpid(-1)吞foreign。任何仍活waited0、未完成reap、不可分類身份或無法確證owner，均INCOMPLETE／非零，不能GREEN；unknown不殺，foreign不殺不reap。不能用放寬own範圍換通過。

保既有同PGID孫程序／foreign測試；新增同SID新PGID、已追蹤own的setsid、立即orphan使provenance不明、baseline foreign及foreign descendants案例。正例真清已證own，未知例真fail closed，foreign原PID/start ticks與生存／可wait狀態保。不能只靠原guest最後清cgroup冒內部reap完成。

### 4. 任意監督例外都走finally清理，primary不丟

目前finally只還signal handlers。將已啟Popen／owned descendants的cleanup置於可靠finally：mkdir/open/proc/snapshot/raw讀取／receipt輸出／pin讀回或監督迴圈任一例外，都對已啟自有程序有界停／wait/reap，再保已取得streams、primary exception及secondary cleanup failures。不可只catch Popen失敗。

primary非零不能被cleanup/序列化錯誤洗掉；primary0但cleanup或proof不完整也非零。signal／timeout保原身份，逐組結果仍收齊；normal一組失敗不取消另兩組。輸出本身失敗要誠實非零／缺件，不能以空receipt代成功。finally不得因一個cleanup error跳過其餘own children。

新增具名I/O fault injection：第二組mkdir/open在第一組真child存活後失敗、proc/監督中失敗、raw/receipt階段失敗、cleanup再失敗。可注入窄I/O錯誤，但Popen／signal／wait與actual processes必須真執行；核首錯、全部可證own終態及foreign保留，不以mock cleanup成功代證。

## 正常路徑與native適用性不能犧牲

保受控3組正常positive：隔離work/tmp/output、原固定argv契約、真OS活躍重疊snapshot、三exit0、log重建、own children全gone/reaped、pins不漂移；另保一組exit7其他兩組成功的原assertion。synthetic positive不能冒真Node suites已跑。

runtime仍保shared檔／port／鎖／tmp的具名census；checkout shared read-only不能只口頭宣稱。若focused/selected suite實際需要workspace，沿Root manifest中的**既有byte-exact launcher-snapshot／native workspace設定**完整讀入、核SHA，不造最小stub、不默默fallback或skip。缺必要原件就交具名dependency，不能把fixture真正常態改假。此項不授權外部checkout寫入或provider啟動。

## Done與Root後續

交2產品完整diff／sealed SHA、3dev內全部正負原件、唯一final完整footer與執行版、四根因逐項來源行號與case對證、readonly/pins證。所有原12tests實質assertions仍在且真跑；新增cases不能只列ID。未跑真suite/GitHub/native須明列。

Root等原Pi實際覆核與修復source接受後，才決定單次真native trial；作者0trial。原hosted付款／spending負件保原，不猜哪一項、不重送或問本人付款。新source即使接受仍不證self-hosted能過account hold、不代required4／M1／C14、手機或formal。

退件：任一根因未閉、繞開runtime合法流程、吞exit／丟原assertion、foreign kill/reap、缺原raw、超scope或final後改版。回退限本票2檔自有delta；原候選及所有負件、退休hosted、自有上限均保原。
