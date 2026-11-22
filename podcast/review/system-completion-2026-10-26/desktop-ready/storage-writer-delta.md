# 當下磁碟 writer：own-UID 47秒增量定位

結論：當下最高I/O增量為 `MainThread` PID3513996（617,537,536B），但查時只有2個regular FD且沒有≥64MiB開檔，實際寫入落點／程序職責仍UNKNOWN。觀測窗root可用量只下降8,437,760B，不能用PID累積寫入量冒作新增容量，也無法回溯歸因先前約2GB減少。已依本票界線停止擴搜；0刪壓／0kill／0sudo／0檔案內容／0argv/env。

## 雙快照與界線

- Own UID=1001；before=2026-10-26T17:20:45.928550+00:00，after=2026-10-26T17:21:33.162207+00:00，monotonic間隔=47.233660s。期間只整理snapshot metadata，沒有blocking long sleep。
- Root available：37,067,698,176B → 37,059,260,416B；delta=-8,437,760B（約-8.047MiB）。
- 成功own-UID程序：219→213；相同PID/startticks可比=192。新出現21、已退出27個，其窗內增量UNKNOWN，不填零。
- IO denied/vanished：before 3、after 4；非本UID完全未讀。權限不足、短命程序及其他UID都是涵蓋缺口，不由此排除其他writer。
- 每PID以startticks核身再比write_bytes/cancelled_write_bytes；不把不同PID增量加總成unique實體磁碟寫入，也不把write-cancel當成目錄占用成長。

## 當下top增量（bytes）

| comm | PID | startticks | Δwrite_bytes | Δcancelled_write_bytes | 差額（非容量增長） |
|---|---:|---:|---:|---:|---:|
| MainThread | 3513996 | 125017816 | 617,537,536 | 0 | 617,537,536 |
| MainThread | 3985603 | 125298562 | 59,879,424 | 208,896 | 59,670,528 |
| codex | 3282704 | 124871143 | 49,688,576 | 46,239,744 | 3,448,832 |
| sh | 3966546 | 125290953 | 15,937,536 | 9,961,472 | 5,976,064 |
| codex | 2804010 | 123748544 | 5,074,944 | 864,256 | 4,210,688 |
| bash | 3912010 | 125264385 | 1,540,096 | 1,179,648 | 360,448 |
| codex | 277634 | 105042232 | 598,016 | 69,632 | 528,384 |
| codex | 3303782 | 124895506 | 425,984 | 0 | 425,984 |

`MainThread`3513996/3985603皆只讀comm/startticks/IO；沒有讀exe、cwd、argv或env，不能猜是模型、indexer或其他工作。兩者查時各2個regular FD，無≥64MiB檔案可列。

## Top writer的≥64MiB開啟regular FD

只對上述top8、重驗UID/PID startticks後stat FD，regular且≥64MiB才readlink。以下按dev/inode去重；重複FD不是多份容量。OPEN只證當下現用，不證此窗是寫它，per-FD write delta為UNKNOWN。

| path | size bytes | allocated bytes | inode | 開啟此檔的PID:FD | 現用性 |
|---|---:|---:|---:|---|---|
| `/home/chenkuichen/.codex/logs_2.sqlite` | 69,951,488 | 69,955,584 | 879099 | 3282704:11, 3282704:14, 2804010:15, 2804010:32, 277634:13, 277634:14, 277634:17, 3303782:10, 3303782:13 | open；nlink=1；deleted=false |
| `/home/chenkuichen/.codex/state_5.sqlite` | 149,241,856 | 149,245,952 | 875734 | 2804010:10, 2804010:13, 2804010:51, 2804010:56, 2804010:57 | open；nlink=1；deleted=false |
| `/home/chenkuichen/.codex/sessions/2026/10/23/rollout-2026-10-23T19-00-44-01a1686b-9753-79d2-b48e-cba7b3111690.jsonl` | 89,889,935 | 89,894,912 | 2929433 | 2804010:59 | open；nlink=1；deleted=false |

三個distinct大檔均已開啟且未deleted；本輪沒有其before/after allocation差，也沒有證據可把它們叫作這次2GB流失來源。此表不授清理active DB／rollout。

## 下一個最小唯讀範圍（尚未執行）

只鎖PID3513996/start125017816與3985603/start125298562：核exe/cwd symlink與PPID，以及已知2個regular FD的path/size/allocated（放寬此兩PID的64MiB顯示門檻）；若檔案開關太快，可再封一個短窗、僅取這兩PID的FD metadata時序。仍不讀cmdline/environ/內容、不遞迴home、不碰其他UID、不kill/壓縮/刪除。這能先辨程序與小檔／短命temp落點；若仍無法對到歷史2GB，就需具名目錄的allocation時序，而非全機掃描。

## 原件

- `storage-writer-delta/before.json`、`after.json`：原own-UID I/O及statvfs快照。
- `storage-writer-delta/delta-and-fds.json`：same-startticks增量、permission/new/exited缺口、selected FD metadata。
- `storage-writer-delta/read-own-proc.py`：本輪只讀collector；沒有讀argv/env或regular-file內容。
- 本輪沒有做home du或其他擴搜；先前Apps ERROR/source回收件保留原狀。
