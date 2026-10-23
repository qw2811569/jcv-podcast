# ACCEPT_NARROW_IMMUTABLE_SNAPSHOT

僅複核 integration I1 的 immutable snapshot 小差分與原同點，不重開探索、不跑 full CI／作者 suite、不執行正式操作。原 R1 整份 REJECT 與原 probe/results 保留。

## Exact subject

Source root：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`。

- `podcast/tools/lib/closure-witness.mjs` SHA256：`aec70c85ed89c5c0480b65fa7e22ee026fc35581a078b4a283c22bcefc3e7932`。
- `podcast/tools/lib/closure-witness.test.mjs` SHA256：`03776c8f377c46c06d5213b22d7db4e86883ccac7659e692f73aae762e2b08c6`。
- 與原 R1 封存 helper 的 diff 僅新增遞迴 `freezeVerifiedSnapshot`，並在加入 WeakSet 前凍結 reader result。原 R1 test 從 full diff 精確還原、核 SHA `ccfedb9fc7f5891f3aac5f5d468389fdca246a14aee61a0c63eeeaf6309a18fa` 後比對，僅新增一個 snapshot mutation test。
- 其餘五個原 R1 固定檔 SHA 逐一與 `/tmp/C02b-R1-pi-review-xvLiLC6w/source-before.json` 比對，全部未變；詳本輪 JSON。
- root RED/GREEN receipts 已讀取，只作 root 證據，不拿其自述 19 tests 代替獨立實測。

## 獨立原同點重驗

命令：

```sh
node /home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/review/system-completion-2026-10-23/cloud/C02-I1-pi-review.mjs
```

真 native exit **0**；36 條 assertions 全符合預期。檢查的是實際值、Reflect return、adapter return/error、hash/inode，不是只看程序 exit。

直接 import 當版 integration helper/adapter，只讀原隔離官方 fixture 的合法 bundle。generation：`7d2f5601921ea72f85141575cc55dc781ab0841bb685fe77616f57e203d82eed`；reader snapshot JSON SHA：`4149bb1a2db40aad26741169e1065a7e8454dc500b1a84b64dafce13d5da9579`。

- 原 date→10/26、full_day→false、sources.length→0、delete annual、generation→64個0：所有 Reflect 修改均回 **false**，snapshot 實值完全不變。
- nested TWSE raw hash、TPEx market、替換 sources[0]、annual path/hash 及 nested property 刪除均被拒。root、annual、sources array、兩個 source descriptor 五個物件皆 `Object.isFrozen=true`。
- strict assignment 真拋 `TypeError`，捕捉後再次核 snapshot 不變；沒有把 TypeError 誤當舊穿透。
- 真 adapter 對請求日期 10/26 回 `CLOSURE_SOURCE_BUNDLE_INVALID`；合法原日期 10/23 仍接受原 generation。
- structuredClone、spread、thin object 仍被拒。
- static 預設 10/23→10/22 保留。
- 原 `/tmp/C02b-R1-pi-review-xvLiLC6w/` 整棵 562 entries（含 source/fixture/原 REJECT/原結果）前後 inode/hash tree digest 完全相同：`f7cd86914d35f8c5e5aba0898e7ae79dc145717c4896c4eb7a7684cc6d374c1d`。被測呼叫檔案 mutation=false，未改任何 fixture/source。

完整 input refs/hash、Reflect 實值、adapter 結果與 source 前後 hash：`C02-I1-pi-review.json`，SHA256 `aa4570b8b44c79f98d0f49730e3349d4ee74f0f6d6d2580ea19b4236b8c9b272`；stderr 空；exit 原件在 `C02-I1-pi-review.exit`。

## 邊界

只窄接受「已驗記憶體 snapshot 不可變」及原同點封閉；不改寫原 R1 REJECT 歷史，不重簽整包 C02。這不是磁碟後續永不漂移的保證；native/formal、正式 authority 採用、全 consumer generation pin 與跨 consumer fresh fencing 缺口照留。不可 signednative，不宣稱 EP66/formal 已完成。
