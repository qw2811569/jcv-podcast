# 本輪容量唯讀核對

2026-10-27（以下時間為 2026-10-26 UTC）。先讀 [容量退休流程](../../../../docs/runbooks/podcast-storage-retirement.md)。本輪只做指定範圍的 stat／du、原 controller 路徑常數與程序 cwd/fd/maps 核對；**0 刪除、0 壓縮、0 kill、0 產品／lock／外部 checkout 修改**，只新增本文。

**結論：16:22→16:33 約 1.26 GB 的下降仍是 UNKNOWN，沒有足夠基線可精確歸因。** 指定資料中的近期檔案量級不足以支持「完整 Pi session snapshot 或 raw RPC 副本造成這次下降」的說法。不擴全機掃描；source gate 繼續。下列 bytes 是本機即時量測，非記憶中的舊數值。

## 根碟與指定範圍

host=`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`；`/dev/root`。Root 提供 16:22 約 40.35 GB、16:33 約 39.09 GB，未有這兩時點逐檔 inventory，故不能把現值當成確定增量。

| 時間／方式 | Available bytes | 備註 |
|---|---:|---|
| 16:37:59 statvfs | 39,068,569,600 | `f_frsize=4096`，bavail=9,538,225 |
| 16:42:24 statvfs | 39,064,485,888 | 較本輪首量少 4,083,712 B |
| 16:42:59 df -B1 | 39,059,550,208 | total=258,906,374,144；used=219,830,046,720；85% |

下表 directory 用 `du -B1`（不跟隨 symlink），file allocated 用 `st_blocks*512`；logical size 與 allocated 分列，未假定壓縮後可回收比例。

| 具名目標 | Allocated bytes | Logical bytes／補充 |
|---|---:|---|
| main `podcast/review/system-completion-2026-10-26/desktop-ready/` | 17,543,168 | 519 檔，16:37–16:40 量測 |
| R2 `podcast/review/system-completion-2026-10-24/C02-S2-root-pi-stdin-review/` | 13,533,184 | 145 檔；無 symlink |
| 原 Pi05a native session | 17,461,248 | 17,456,271；inode 8472467，見下方完整路徑 |
| `~/.codex/logs_2.sqlite` | 69,955,584 | 69,951,488；inode 879099 |
| `~/.codex/logs_2.sqlite-wal` | 19,353,600 | 19,347,552；inode 788951 |
| `~/.codex/logs_2.sqlite-shm` | 65,536 | 65,536；inode 788954 |
| main `.git/objects/` | 2,410,106,880 | 27,015 個檔；其中 pack directory=660,815,872 |

`~/.codex/log/codex-tui.log` 與 `.1` 的精確路徑皆不存在；沒有擴掃其他 log roots。上述 sqlite／WAL 在 16:37:59 與 16:39:45 allocated 未增加，但 mtime 持續更新，不能把已用空間當成本窗口新增量。

## 增量線索與重複候選

- desktop-ready 目前 mtime 落 **16:22–16:33** 的 77 檔 allocated 合計 **651,264 B**；主要為 `cloud/ci-native-finalizer` 的 diff/native 原件與 triad 覆核。這是「該窗口有修改之現存檔案量」，不是具有 before inventory 的確定淨增量。
- `.git/objects` 同窗口有 55 檔，allocated **19,738,624 B**。三個 pack 分別為 `pack-bef39578461dd5c4624142c268134a3e67d66f66.pack`=11,087,872、`pack-645bfabd43e1659072fceb281ec0a2c23fe4b999.pack`=7,094,272、`pack-5189d8ec86f54fce44cad92bb5197c0b70cd252d.pack`=1,314,816 B，mtime 均 16:22:44。沒有把整個既有 2.41 GB objects 說成此次新增。
- desktop-ready 最大兩檔是 `cloud/ci-native-corrective/native.diff`（logical 4,893,338 / allocated **4,894,720**）及其 native `.../cloud-results/ci-native-corrective/dev3/stderr.bin`（4,751,713 / **4,755,456**），皆 mtime 15:54；整個該候選 directory **10,182,656 B**。diff 和被納入 patch 的證據可能形成儲存重複，但本輪未讀／比其完整內容，**不是已證 byte-identical 的去重清單**。
- C02 的舊 `actualstdin.txt`／`run/stdin.raw` 有同長度、不同 inode 的成對候選：S-B 每檔 logical 928,149 / allocated **929,792**（合計 1,859,584）；V 每檔 723,748 / 724,992；S-A 705,768 / 708,608；S-C 661,734 / 663,552；M/X/T 亦同型。mtime 均 10/24，不能解釋 10/26 本窗口驟降；未做 SHA，不宣稱完全相同。
- C02 的 `session-public.ndjson` 僅 0–5,476 logical B；例如 CI-NATIVE-FINALIZER 4,259 / allocated 8,192。沒有從檔名 `session` 或 controller 的 `session_snapshot()` 函式名推論存在全 session 磁碟副本。

## 原 Pi session／現用程序與引用

原件精確路徑：

`/home/chenkuichen/.pi/agent/sessions/--home-chenkuichen-app-jcv-podcast--/2026-10-23T05-28-27-509Z_05a23126-0698-47a3-a147-e0cd01493812.jsonl`

16:40:57 與 16:42:24 兩次 stat 均 logical **17,456,271** / allocated **17,461,248**，mtime/ctime=`16:30:44.408358Z`、dev=2049、inode=8472467。這兩次穩定不代證它已退休。Root 明確持續沿原 session 覆核，**active original 保留**。

原 controller 為 R2 `C02-S2-root-pi-stdin-review/once-v3.py`；只讀其路徑常數/指向，`SESSION`／`SESSION_ID` 指上述原件，`CWD` 指 main。controller 自己、各 review 的 completion/report/negative receipts 仍是現用交接依賴，不能整批退休 C02 或 R2。

16:39:45 程序證據（UID 1001；未讀 env）：

- Codex PID **277634、2795513、2796360、2804010、3282704** 各持 `logs_2.sqlite`／WAL fd，並 map shm。這三檔視為 active database，不能直接冷壓／unlink／搬移。
- 已觀測同 UID Pi bridge 程序仍存活，例如 PID **2807477、2869662、2908601、3017970、3133350、3205953**，cwd=main；argv 指既有 `pi-mcp-bridge/.../pi-bridge.mjs`，未含可用來獨立判定該原 session 閒置的 `--session`。沒有把 bridge 個數當作製稿工作數，也沒有停他人程序。
- 可讀程序的 cwd/fd/maps 未看到指向這兩個 review directories 的持續開啟路徑；**這只是本次取樣**，不是無引用證明。PID **919、1553640、1603157** 的 identity 權限拒，另有 2 個競態消失項；保留 UNKNOWN，不繼續碰這些程序。

## 最小可逆退休方案（尚未執行）

1. **只選一組已結束的舊 S-B stdin pair 做第一候選**：`C02.../S-B/actualstdin.txt` 與 `S-B/run/stdin.raw`。其來源 allocated 上限 **1,859,584 B**，不是可保證回收量。Root 先核該 run 已結束、無目前依賴必須保留原 pathname、重新確認 cwd/fd/maps；任一未知就 HOLD。不要退休 controller、原 session、locks 或整棵 R2。
2. 確認可退休後才沿 runbook 做 inventory（原 bytes/mode/inode；SHA 比對 pair）、單次串流冷封、逐 object 驗回、保存 inventory/restore/receipt；禁止先建另一棵完整 backup。若確為同 bytes，archive 可只存一份 object，但兩個還原路徑必產獨立可寫檔，不用 hardlink。刪前再 stat/SHA 比原件；實際回收以刪後 allocated 差額與 df available 分列。**本次沒有算壓縮率，也未執行這些步驟。**
3. `desktop-ready/cloud/ci-native-corrective` 的 10.18 MB materialization 只能在 Root 確認 source／CI 覆核完成且具 Git tree/ref 與完整恢復入口後列下一候選；目前仍屬工程原件，HOLD。不能只留一句 READY 或刪掉唯一 stderr/negative proof。
4. `.git/objects` 保原；不手刪 loose object/pack，不在仍 import candidate 的工作期間為回收小量空間 prune/repack。active sqlite/WAL/shm、Pi05a original、unknown process／owner 都不在這次退休名單。

這組窄退休最多回收 MB 級，不能冒作解決先前約 1.26 GB 下降。下一度量只需 Root 在下一個已知大操作前後，重取本表同 targets 的 allocated/mtime/inode 與 df；若再有異常且這些仍穩定，記 UNKNOWN，另具名取得那個操作的輸出或 active rollout 路徑再擴一個邊界，不掃全機、不複製完整 session。當前已有精確容量回報，source／Cloud ERROR 恢復可繼續，不為本次未歸因再問本人既有清理授權。
