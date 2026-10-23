# C03 unsafe-root 原生檔案矩陣（有界補驗）

## 結論與界線

**SOURCE 範圍：PASS / REJECT 如下；不是整包 C03、native upstream、formal、final CI 或 production 接受。** 本票只對 exact base `88941b309ff3161d41cd8e31b8104f0bc083a9fa` 已含之 accepted transport 四個 source pins，使用 local synthetic feed/`Response`、真 `collectResearchNews`／`collectSupplementalSources`、真 P1 snapshot、原 content-addressed writer 與 native local filesystem 做缺漏 path 邊界。沒有 live FinMind、憑證、外網、ASR、Notion、VM、deploy、package install、full CI、G1/G2 舊矩陣或 43 suites。

12 cases 全部符合本票預期：合法首次／同 bytes 重跑與合法 legacy descriptor-only pin 為 `PASS`；不安全 root／ancestor／target、foreign bytes 與 frozen drift 均為 `REJECT`，未出現 `ENVIRONMENT_GAP`。`matrix.exit=0`；stderr 只有 Node 對精確 `--allow-child-process` 的 security warning。這不是把 warning 或 partial manifest 當作整體新聞成功。

## Base、runtime 與實際命令

- 起始 `HEAD` 與 controller exact base：`88941b309ff3161d41cd8e31b8104f0bc083a9fa`；accepted transport commit `4487b6f3322eea55220fef8165021943e3468c04` 是其 ancestor。
- 自有 branch：`codex/c03-unsafe-root-acceptance-20261023`。
- 本次實跑 Node：`v22.22.2`（actual `node --version` 及 child stdout）。只讀既有 Pi evidence 所載 Node 24 actual：`v24.13.1`；本票沒有假稱重跑 Node 24。
- 實際入口：`python3 podcast/review/system-completion-2026-10-23/cloud/C03-unsafe-root-acceptance/run.py`，exit `0`。
- 最終 child argv 完整保存在 `matrix.argv`；fixture root 是 `/tmp/c03-unsafe-root-hi6ngszk`，完整 stdout/stderr/exit 分別在 `matrix.stdout`、`matrix.stderr`、`matrix.exit`。
- child 以 Node permission 僅讀 repo/fixture、僅寫自有 fixture；因 Node 22 的 `fs.symlink` 在 path-scoped permission 下會於 setup 拒絕，driver 只准固定 argv `/bin/ln -s TARGET LINK`，且兩 path 先證明 lexically 位於本 process-owned tmp。這沒有授予 Node whole-host fs write。
- Linux x86_64 seccomp 對 `socket`／`connect`／`socketpair` 回 `EPERM`，child 先以 loopback socket 自證；`globalThis.fetch` tripwire 最終為 `0`。所有上游回應是受控 local synthetic fixture，非 upstream identity。

## Case matrix

| case | source 範圍狀態 | 到 consumer | RSS / provider | 實際結果與不變性 |
|---|---|---:|---:|---|
| `legal_first_write_and_same_bytes_rerun` | PASS | 是 | 4 / 2 | 兩輪故意 invalid RSS 各有 2 bounded attempts，因此 manifest `complete=false`；兩輪仍均走真 supplemental/provider/writer。body SHA `311f9723e75c517c54d4516d439f239d3a42f561740938f828cc9c93751a725a`，118 bytes；driver 保存首次 state、第二次 state 並斷言 inode 相等，最終 inode `795765`。這只簽 raw writer NOOP，不把 partial manifest 說成成功。 |
| `podcast_root_is_symlink` | REJECT | 是 | 0 / 0 | `UNSAFE_OUTPUT_ROOT`，在任何 fetch 前拒絕，real root／`data/raw` 沒有寫入。 |
| `data_ancestor_is_symlink` | REJECT | 是 | 1 / 0 | RSS response 已在本地取得，`safeOutput` parent walk 回 `UNSAFE_OUTPUT_PARENT`；symlink 外目錄與兩個候選 target 均仍 absent，provider 0。 |
| `data_raw_ancestor_is_symlink` | REJECT | 是 | 1 / 0 | 同上；真實入口不存在 `rawRoot` option，實際 root 是 `podcastRoot/data/raw`。沒有換 fixture root 避開攻擊。 |
| `raw_ancestor_is_regular_file` | REJECT | 是 | 1 / 0 | `UNSAFE_OUTPUT_PARENT`；原 16-byte regular ancestor 的 SHA/inode before=after，target absent，provider 0。 |
| `existing_body_target_symlink` | REJECT | 是 | 1 / 1 | 到真 supplemental writer；manifest required gap `RAW_EVIDENCE_RAW_EVIDENCE_DRIFT`，`complete=false`。link 與 decoy SHA/inode before=after，未覆寫。 |
| `existing_body_target_dangling_symlink` | REJECT | 是 | 1 / 1 | 到真 writer；同一 required gap，dangling link before=after、target 仍 absent。這是 source 拒絕，不是 setup failure。 |
| `existing_body_target_foreign_bytes` | REJECT | 是 | 1 / 1 | required gap `RAW_EVIDENCE_RAW_EVIDENCE_DRIFT`；13-byte foreign bytes SHA/inode before=after，未覆寫或追加。 |
| `frozen_body_drift_no_refetch` | REJECT | 是 | 0 / 0 | seed 為 RSS/provider 1/1；brief 已 pin manifest 後 body 加一 byte。重入回 `RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT: SUPPLEMENTAL_RAW_DRIFT`；call 前後 manifest、descriptor、drifted body、brief、registry SHA/bytes/inode 全相同。 |
| `frozen_body_target_symlink_no_refetch` | REJECT | 是 | 0 / 0 | seed 1/1；已 consumed body leaf 換成指向自有 saved inode 的 link。重入回 `...SUPPLEMENTAL_SYMLINK_REF`；manifest/descriptor/body link+saved body/brief/registry before=after。 |
| `frozen_raw_ancestor_symlink_no_refetch` | REJECT | 是 | 0 / 0 | seed 1/1；已 consumed `data/raw` 換成指向完整 saved raw tree 的 link。重入在 cache decision/fetch 前回 `...SUPPLEMENTAL_SYMLINK_REF`；manifest/descriptor/body/brief/authority 與 link/tree call 前後不變。 |
| `legacy_descriptor_only_pin_offline` | PASS | 是 | 0 / 0 | 真 `collectSupplementalSources` pin-only reader offline 完成，`complete=true`、upstream/base fetch 0；240-byte descriptor SHA/inode before=after，沒有把新 raw 邊界擴成 legacy 全拒。 |

每案的**實際 fixture 絕對路徑、call chain、counts、observed error/complete/cacheHit，以及 watched paths 的 before/after type/link target/bytes/SHA/inode**都在 `matrix.stdout` 的 JSON，不以本表摘要取代原始結果。

## 原件與 source preservation

`readonly-before.json` 與 `readonly-after.json` 逐 byte 相同，共核 9 件：四個 production/test source、root acceptance、Pi markdown/JSON、原 `run.py` 與 `probe.mjs`。四 source pins仍是：

- `research-news-sources.mjs`: 16361 bytes / `8a5ca116595054a8be3d76fc34dfdc3cef729b59fd4b8878e9768d11355a1d2d`
- `collect-research-news.mjs`: 28537 bytes / `877051c2aced3df0b34e18363bd7edb70ec995930a3b5307ea5d481556e6b0e4`
- `research-news-sources.test.mjs`: 10544 bytes / `8442a690c12e9b9e016d85fba1055b7300b41009fcb96bd72f86337424b1faf5`
- `collect-research-news.test.mjs`: 36851 bytes / `a489e7ee252261cac98784be9491280452192a1c85db7793d1c8077b755f4e09`

本目錄以外沒有修改。前六次 harness/assertion/setup failure 均原樣留在 `attempt1` 至 `attempt6` 的 argv/stdout/stderr/exit；它們不是 source RED，也没有被改名成 PASS。依序為：預期 RSS retry count 寫錯、Node path-scoped symlink permission、seccomp socketpair 阻擋 pipe 型 spawn、inventory 未處理 `ENOTDIR`、symlink error code 預期過窄、legacy fixture start date 寫錯。最終有界矩陣成功後即停止，沒有換平台或重跑舊矩陣湊綠。

## 不聲明

不聲明 source code 修改、formal/root acceptance、整包 C03、native/live upstream identity、TLS/compressed wire bytes、web wiring、43 suites、full CI、production readiness、deploy 或 EP66 recording-ready。root 仍須依 immutable raw evidence 自行核證；本報告不是作者自測直接簽正式。
