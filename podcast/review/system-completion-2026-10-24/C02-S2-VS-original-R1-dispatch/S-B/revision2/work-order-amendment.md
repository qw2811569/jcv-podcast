# S-B 原唯一 R1 revision2：執行前置窄修訂

此檔只更新尚未提交的原B R1作者包，沒有新的source範圍、Cloud/Pi/修正輪次或產品接受。舊S-B八件sealed metadata保原，不覆寫；source seed/branch/tree、原4prod/3tests、原六修點/11groups、七literal/同process/兩個controlflags及Root finite-port ruling完全保留。

新Root共通執行裁示5127B／f5d178e3079522171854124d76c4886262c662d0516cfac4095e960ce033cee5優先於歷史no-install的一小部分：只在此原生Cloud task的原selected tests真需要且本地盤點缺browser時，沿本checkout已安裝、與seed lock匹配的Playwright套件自己declared CLI，用真native Node與固定 `install chromium` **一次**，下載該套件釘定revision到task自己owned temporary browser-cache。先封installed manifest/lock/browsers.json/實際CLI/version pins；不假定LOCAL1.62.1。

只有既有 `PLAYWRIGHT_BROWSERS_PATH` 可把這個binary cache交給本task同次dev/final。這也是舊「環境只TMPDIR」的窄依賴前置例外；TMPDIR仍只管B原ownedstage。browser binary cache不證B7 profile/tmp/download/traces strict-stage，不換browser/channel/launch helper、不新增calleeflags/authority或通用envwrapper。

下載不是產品驗證命令，不計3dev＋1final；保真argv/PID/cwd/UTC/ns/exit/完整stdout/stderr、download revision/path/binary pins及0source/lock diff。0npm/pip/apt/npx-latest/套件升版/OSdeps/VM安裝/借其他checkout或cache/搬Credential。一次下載失敗或仍缺OS libraries就保環境缺件，不重裝、換來源/瀏覽器，不先硬跑已知缺依賴final。缺環境不免可做的原source/tests實作，未跑照實列。

原R1仍一次真Cloud＋一次原Pi複驗，最多3dev命令＋freeze後原三paths unfiltered/concurrency1 final恰一次；first final RED/partial/missing後0edit/rerun/probe/第二Cloud。建議dev用原selected tests暴露真import closure/行為，syntax不抵功能；不是新增命令。每dev各版及失敗原件保原，只有final要求before/executed/after/交付source同bytes。

本prompt全文inline新5127B裁示一次，並保舊author-task全部65495B（內含原工單/初Pi六點/Root finite ruling等七段）逐byte完整。新裁示只覆蓋上述執行前置；原normal/兩OS/typed cause/每群fresh/金融日期、B4逐row整群與B7真residue、原92/43rows90/fullK2/C14/同樹requiredCI/native/formal held全保。本文與Root裁示的製備期NOT_SUBMIT/0source不是已收實際native task作者停等的理由；現在式Root grant明授的原4/3立即施工。

controller現在只製備revision2 metadata，0submit/產品/tests/模型/refs/seed/新WT；Root全文核actual hash及inputs後另具名SUBMIT，本文沒有自行提交權。
