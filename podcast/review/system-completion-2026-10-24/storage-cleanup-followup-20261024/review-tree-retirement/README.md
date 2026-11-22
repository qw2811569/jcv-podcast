# 兩棵已採 review tree 唯讀退場審核

**兩棵均可交 root fresh no-force remove。** 本輪只審核，沒有刪 worktree、改 source/refs/alias；不納其他候選作退休判定。權威終局是 `final-summary.json`，原 `summary.json` 的初始普通 /proc/alias 權限缺口原樣保留，後續窄補只讀快照另存。

| review tree | HEAD | tracked exact | allocated bytes | unique inodes |
| --- | --- | ---: | ---: | ---: |
| p3-event-runtime-r4-review-20261024 | f690c0978cf92c3b2551b7a54842fc52f9210163 | 11,820 | 936,501,248 | 12,930 |
| p3-calendar-fresh-s1-review-20261024 | 3333a607522f625708b7eaf38a8f5399feda29cb | 11,684 | 934,273,024 | 12,788 |

合計 **1,870,774,272 B／25,718 inodes**。兩者 HEAD/branch/commonGit 已核，tracked每個leaf以 `git cat-file --batch` 實際blob bytes串流逐塊比對；共23,504 leaf全相同，非僅信status或mtime。index等HEAD；fresh tracked/untracked/ignored皆0、non-admin unique leaf0、hardlink0。沒有唯一error.log等生成檔。完整branch、commonGit、Git admin pointer、exact/detached復原argv及root no-force remove argv在兩份 `<tree>.json`，未執行其中mutation命令。共用Git保留branch即保留commit/blob復原能力。

初始普通 /proc 快照有權限缺口；已以既有 `sudo -n` **純讀**補查384個PID，cwd/fd/maps/argv/env無permission gap，沒有外部target匹配或live argv文件依賴。只存PID/字段名/env鍵名/分類，無raw argv/env、cookies/token或signedURL。自有audit父程序內的path字樣另外分類，不冒active consumer。native Pi／模型程序沒有被中斷。

alias掃1270條symlink，未指入兩exact prefix／physical target；3個P1 apt partial目錄原權限拒絕已窄補讀，均無symlink、無error。不改任何P1資料或alias。source/launcher/config只查實際working source，以及活程序argv指向的小manifest/brief；79,947檔／1,613,498,170 B，0error/0oversize/0匹配。其他checkout只作兩目標依賴檢索，不作退休或修改對象。歷史review/docs文字不當活依賴；它們用既存Git HEAD＋path恢復locator即可，不要求永久保留935MB整樹。

root已採C04九source與S1三source逐SHA等於review candidate；原Pi native final/envelope/report等原件均在rootR2既有封件，SHA只索引不重抄。C04原Pi manifest86 files全exact；S1原Pi written manifest 16項檢核，差異0（細節 `root-pi-s1-manifest-check.json`，不借舊manifest覆寫final）。所有originals與原root決策位置見 `root-preservation.json`。

可審 `audit.py` 與metadata；逐leaf原始表不落盤，僅aggregate、canonical census SHA與異常smalllist。包內未製造gzip/fullraw巨檔。source/K2/K3與原H/E/main/root未改；root HEAD仍84ee。root移除前再fresh核兩棵無新增unique/active依賴，再用已列無force argv；此包沒有預先移除授權動作。
