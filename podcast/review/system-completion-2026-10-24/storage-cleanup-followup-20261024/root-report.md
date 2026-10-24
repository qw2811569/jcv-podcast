# 第二批容量清理

已實際回收 669,511,680 B（669.5 MB），不是候選估算：三個舊 browser payload 的 600 個 regular files 與 canonical 逐路徑、大小、SHA 相同；只刪 exact files，再 rmdir 空目錄。另以 rmdir 移除 2,167 個空 Playwright trees。保留 canonical browser、臨時 parent 的 .links、所有工作樹。

450 項原件逐 hash 未變；刪前 fresh 可讀程序 cwd/fd/maps/路徑 argv 無引用，不讀環境秘密。這不聲稱能看到權限受限的所有程序。收據 root-duplicate-cleanup.json 留原件、程序檢查與精確刪除結果。

系統碟 available 30,592,495,616 → 31,261,913,088 B，這是同窗淨變；資料碟 9,001,353,216 B，沒有把 root 清理歸給 data。先前第一批 6,128,201,728 B 不重算，本對話兩批累積已回收 6,797,713,408 B。

若需要舊 browser 路徑，由 c08-worker/inventory.json 的 recovery_candidates 對應 canonical 複製回原 temporary path；600 原 pins 可讀回驗證。空 browser temp 由 producer 重新建立。沒有刪 Git branch、commit、正式稿、母帶、ASR、模型或證據。

後續窄票優先使用 no-checkout + 經實際 dependency closure 核對的 sparse 工作樹；完工且可重建、無活動引用的副本持續退休。必須完整 fixture 的票先核必要性，不把所有歷史單集資產自動複製一輪。


## 本次催清終局

本次催清後實際回收 6,487,638,016 B（6.49 GB）；加前次 6,128,201,728 B，本對話合 12,615,839,744 B（12.62 GB）。四份root工作副本3507929088B、兩份舊WT的254張Git-exact圖片103014400B、三份data工作副本2207182848B另有逐項收據。唯有生成node_modules捷徑按已驗same canonical object原子改直連，再unlink待退WT自己的生成link；依賴target/anchors不變，舊branches/commits都保。兩sparse WT的dirty/untracked/ignored status不變，所有其餘9480筆非圖片leaf逐byte/inode等原件（兩棵各4738與4742）。

自有三份重複盤點raw逐SHA壓成單一tar.gz，淨102285312B另列、不加進12.62GB headline以免把本輪自生膨脹當舊資料回收。容量終局df snapshot為root34742366208B/data11208536064B，只屬全機同窗淨變，不當精確歸因。新C11R4 sparse control只42311680B，沒有再造完整900MB副本。
