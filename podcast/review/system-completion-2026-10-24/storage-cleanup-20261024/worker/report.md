# 2026-10-24 開發機有界 cache 清理

已依本人「開發機容量不夠，順便清一下」及 root 的精確界線，完成八個可重建 cache／依賴目錄清理。沒有刪工作樹、source、錄音、歷史證據、鎖、憑證，也沒有改掛載／GCP／timer／全域清理 policy。Host 為 jcv-code-dev；shared-context revision86、check PASS。

## 真正回收量

- 清前逐檔 lstat 共 7,414 entries；保留 dev/inode/mode/uid/nlink/size/allocated/mtime_ns/ctime_ns 及 symlink target。regular 檔全部單 link。
- 清掉 6,676 regular files、12 symlinks、726 directories。消失的 allocated blocks 合計 **834,031,616 bytes（約 0.777 GiB）**，其中 regular files 831,008,768 bytes；其餘為目錄等配置。
- 清除同窗 `os.sync` 後，statvfs available 增量：`/` **828,276,736B**；`/mnt/data` **5,754,880B**。這次恰等於各 filesystem 的 manifest allocated 消失量。available delta 仍是同窗觀察值，不能把其他 worker 之後的寫入歸入清理效果。
- 清後同窗 available：`/` 17,552,318,464B；`/mnt/data` 12,074,930,176B。後續 final-readback 再讀 root 有少量並行寫入；兩碟仍分別 94%／95%，inode 仍僅約10%。清掉 cache 不等於已解決長期容量大頭。

## 精確刪除範圍

只刪下列六個舊工作樹的 `node_modules`，保留其 source、`package.json`、`package-lock.json` 和所有 data/review：

- `/home/chenkuichen/app/jcv-podcast.worktrees/binding-accept/node_modules`
- `/home/chenkuichen/app/jcv-podcast.worktrees/bug45-20261018/node_modules`
- `/home/chenkuichen/app/jcv-podcast.worktrees/p3-ci-dedicated/node_modules`
- `/home/chenkuichen/app/jcv-podcast.worktrees/p3-ep65-completion-20261020/node_modules`
- `/home/chenkuichen/app/jcv-podcast.worktrees/p3-friday-completion-20261020/node_modules`
- `/home/chenkuichen/app/jcv-podcast.worktrees/p3-friday-integration-20261021/node_modules`

另刪 `/mnt/data/tmp/node-compile-cache` 及 `/mnt/data/tmp/p4-orchestrator-20261018/node-compile-cache`。不是清空其 parent 或 `/tmp`。

六份依賴均有原 lockfile，`git ls-files -- node_modules` 為空；可在原工作樹 `npm ci --ignore-scripts` 重建。舊 EP65 dependency 內含 `playwright-core/.local-browsers`（chromium revision1234、headless1234、ffmpeg1011；約688MB），由其 lockfile／browsers.json 與 `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium` 重建。未碰全域 `~/.cache/ms-playwright`。兩處 compile cache 是 Node 24 自動重建的 bytecode cache。

兩次以既有 dev-cache-clean scanner 檢查活動 FD／maps／cwd／exe／root，加上程序 argv、NODE_COMPILE_CACHE／PLAYWRIGHT_BROWSERS_PATH 指向核對，targetMatches 都為空。另檢查 P3 與 `/mnt/data/worktrees` 第一層 node_modules aliases，沒有指入八個 target。保留有固定 alias 的舊 bug-ledger-integration 與 ep65-flow 依賴。刪前再次核每一 entry 身份；刪後八路徑全 absent、12個 source package/lock hash全不變。

## 指定 cache 的保留理由

`~/.cache/jcv-podcast` 原配置2,553,458,688B，內部不是全為 disposable cache：`cards-r7-r6-five-gates` 含 .git、dirty/untracked單集／data／offline工作區；其 node_modules 只是指向 main 的 symlink。`cards-r4-chrome155` 是歷史實錄／checker固定引用的155 executable（SHA9bfb3812…），下載deb與extracted都保留，避免破壞原可重播依賴。

`~/.cache/p3-phase2b-c-20261015-on5p0ov2` 配置894,808,064B，為10/15資料預搬的state.tar.gz及expected.json.gz原始快照；producer `phase2b-c-prepare.py`、封包identity與正式staging逐檔readback均有歷史原件。這不是可從今日source重造同bytes的cache。未做新的正式機readback，不將舊正式預搬成功或目錄cache名稱當今天可刪依據。

huggingface、ms-playwright、codebase-memory索引、main與目前R2/C04/C08/C14/C02及其他活動依賴均保留。小型npm/pip/gh/apt cache不另折騰。

## /mnt/data 大頭與 C13 界線

直接使用 root 已完成 inventory，未重跑全home掃描。`/mnt/data/cold`56.25GB、worktrees28.03GB、P3 archive23.44GB、mac-archives19.98GB、P1 quarantine16.48GB、archive12.02GB目前都是保留候選；詳細理由及入口在 `preserved-candidates-and-c13.json`。P3 archive內五棵原review樹都有今日main canonical review path的symlink指入；它們是實際consumer的原件，不能當無主duplicate刪。

C13既有 private draft release421481666的完整遠端下載hash核對只涵蓋五個舊prepared source.tar.gz；後續 root-reclamation 已在10/23精確刪掉，共1,407,329,988B（歷史數字，本輪不再計入）。本次fresh本機讀回五檔仍absent、parents仍在；最新ee1f967 archive保留。此收據不涵蓋P3 archive23.44GB或phase2b state spool，因此沒有新的remote-verified可刪候選。沒有重新下載／上傳或修改任何遠端資料。

下一個有容量意義的動作是由對應資料owner為大頭指定精確archive/canonical副本，完整byte/hash驗回、確認live引用可保留及唯一證據不會消失後，才列逐檔duplicate回收；本輪不擴做搬遷、格式化或resize。

## 收據

`cleanup-plan.json`、`cleanup-scoped.py`、`before-files.json.gz`、`prepared.json`、`cleanup-result.json`、`dependency-alias-check.json`、`final-readback.json`、`preserved-candidates-and-c13.json`。活動程序原始引用另存兩份0600讀回；沒有把其他程序環境全量輸出。所有變更／原件都在此worker資料夾。
