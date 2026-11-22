固定七棵已全部 private 保存並以 git worktree remove（無 --force）退休，R3 真 exit 0，stderr 0 bytes。刪前 allocated 合計 6,546,735,104 B／90,057 inodes；private 保留 323,584 B／55 inodes（16 payload，90,913 B）。兩數分列；未以 df 變動歸因。

執行原件：execution-r1、execution-r2 為不可覆寫的 controller 負件；R1 缺 .tmp parent，0 archive／0 unlink／0 remove。R2 完成七棵保存及第一棵退休後，空 ignored __pycache__ 目錄被誤當 unique content，停於 clean gate；當棵兩 payload 已按原 SHA／mode／mtime 復原，inode／ctime 改變如實記於 R3 controller-restored-identities.json。R3 僅修此判斷，實際 walk 只接受零 leaf 的 ignored 目錄，tracked 0／unique 0／全部原守門及 Git no-force 不變，完成其餘六棵。沒有重新複製或覆寫私存。

R3 protected-before.json 與 protected-after.json bytes exact：64 unique source（含 root accepted 25）、root/main/H/tree/E、main EP66 原稿、C09 母帶／ASR、canonical node_modules inode 與三 anchors、第八棵 BLOCK web 的 source／107 unique identity 均保持。每棵前與終局都有 privileged process／alias／live launcher 檢查；沒有全 main 20GB hash 掃描。

execution-completion/recovery-index.json 留每棵 branch／exact HEAD、detach 與原 branch 的 Git restore argv、private manifest locator。各 private manifest 的 originals[] 保留原 inode/device/mode/uid/gid/time/bytes/hash，以及每 leaf 還原命令。私存只保 symlink 文字，不複製 node_modules target；private 0700／raw 0600、Gitignored，未 stage 或 upload。恢復操作僅提供，未執行。

原 sealed manifest、archive-plan 與全部原負件不改。此目錄 manifest.json 另封執行終局與 reference hashes，供 root 獨立終驗。沒有動 BLOCK web、第八棵以外的樹、production、refs、原母帶或外部 checkout。
