# IMAP packet consumer 交接給 jcv-podcast-17

本分支只交 consumer 工具與正式機唯讀 reader；未接入 P3 製作流程。獨立 worktree：`/home/chenkuichen/app/jcv-podcast.worktrees/imap-packet-consumer`，branch `feat/imap-packet-consumer`，base `0e8df7ecbda3d96897ae75f151b519395d62d570`。P3 主工作樹、P3 timer、`run-cowork-handoff.mjs` 未由本包修改。

## 操作

在本 worktree 執行 `npm ci --ignore-scripts`，再執行：

```sh
node podcast/tools/prepare-industry-map.mjs --episode ep00-imap-dryrun --mode prefetch --expected-date 2026-10-08
node --test podcast/tools/lib/industry-map-import-plan.test.mjs podcast/tools/prepare-industry-map.test.mjs
python3 docs/imap/ops/test_reader_gate.py
```

正式節目由 P3 owner 先在 registry 確認目標 EP，再用實際 EP 取代 dry-run ID。`prefetch` 只更新 `podcast/data/industry-map/versions/<sha>.json` 和 `latest.json`（後者是版本指標）；`freeze` 另寫 `podcast/<episode>/cowork/industry-map-packet.json`。版本和當集副本都保留 packet 原始 bytes，不重算分數。CLI 成功為 exit 0；延後／拒收／blocked 為 exit 2。收據在 `podcast/data/industry-map/receipts/`，每次保留獨立檔。

可加 `--expected-judgment-sha <64hex>`、`--expected-rubric-sha <64hex>`、重複的 `--required-direction <code>`、`--required-scenario <code>:<scenarioId>`。當集研究要採用的方向／情境由 P3 owner 明列，未指定情境表示沒有額外情境要求，不能宣稱特定情境已驗。coverage 必須完整重價 20 方向，各收盤日一致；manifest 的判斷包、規則與 coverage 必須和 packet 一致。schema 為正式 producer 的 byte-identical 副本；原始 P4 主工作樹未提供該檔，來源及 native SHA 見 `evidence/2026-10-09/source-hashes.json`，更換 producer schema 時需同步重新驗收。

SSH 預設使用開發 VM 的 `~/.ssh/jcv-imap-reader`，固定 `jcv-imap-reader@34.80.207.76`，pin `compute.6713727124463636319` 與既有 `google_compute_known_hosts`；忽略個人 ssh_config、驗證 host key、只用指定 identity、禁 forwarding。沒有 HTTPS 密碼或一般 shell。`--reader <executable>` 只供本機假 reader 測試，必須搭配任何 Git repo 之外的隔離 `--podcast-dir`；API 注入 reader 也同樣限制，不能把 fixture 寫進本分支或 P3 主工作樹。argv 是單一命令、stdout 必須為 bytes，沒有 shell evaluation。收據記 reader kind／path／SHA 和 consumer SHA。正式 timer 不使用這個選項。

`planImport` 的 Pi 原件未改，全部寫版本、更新 latest、換 frozen 的決策由它產生；I/O 層再確認所有 checks、status、版本 bytes，避免未驗資料落地。研究／寫稿 brief、staged research、source-freeze、研究稿、draft 或 `cowork/industry-map-consumed.json` 任一存在即視為已消費；已消費當集沿用 frozen，不抓新版本。已消費但缺 frozen 會 block，須由 P3 owner 建立明確新 revision，不能移除消費標記來補一份新版。frozen 檔使用 immutable hard link，即使尚無 consumed 檔，也不提供原地換版；若 planner 要換成不同 SHA，I/O 在任何資料寫入前回 `IMAP_FROZEN_REVISION_REQUIRED`。這層是保守的原件保護，不宣稱已有消費事實；新 revision 的流程由 P3 owner 另行定案。`ready` 僅是匯入狀態機判斷，收據明列 `recordingReadyVerified: false`；SHA 不代替行情雙證或 editorial recheck。

## 正式機 reader

獨立帳號 `jcv-imap-reader` 只屬自己的群組，不加入 nginx／publisher／deploy 群組；home、`.ssh`、key、gate 與 sshd Match 都 root-owned。authorized_keys：forced command、`from=34.81.197.227/32`、no-pty、no-port-forwarding、no-agent-forwarding、no-X11-forwarding；sshd Match 再禁 Password／TTY／forwarding／tunnel。sudoers 只允許 `/opt/jcv-imap/bin/imap-reader-gate.py` **無 argv**。

forced command 不 eval `SSH_ORIGINAL_COMMAND`；以 stdin 交 root helper。helper 限單行、長度、精確 releaseId，固定 `/srv/jcv-imap/site` 下檔案，拒 symlink／非 regular file／不存在 release。只接受：

| 命令 | 輸出 |
|---|---|
| `latest` | releaseId、packet SHA、市場日、status／statusReleaseId；已核 packet bytes SHA |
| `packet <releaseId>` | 該版 packet 原始 bytes |
| `release <releaseId>` | 該版公開 release.json 原始 bytes |
| `status` | site status.json 原始 bytes |

helper 使用 Python `-IB` 隔離 import／不寫 bytecode，沒有寫入、subprocess、shell 或外部資料路徑。檔案須為單一 hardlink 的 regular file，nonblocking open 拒 FIFO，讀取上限 5 MiB；native `fs.protected_hardlinks=1` 也已記入收據。讀 release 時逐段用 dirfd／`O_DIRECTORY|O_NOFOLLOW` 固定 site／releases／releaseId，拒絕父目錄 symlink 與切換竞態；`/srv`、`/srv/jcv-imap`、`/opt/jcv-imap` 與 `bin` 原生讀回均 root:root 0755。部署帳號／key／sudoers／gate 前後 SHA 不變，見 `reader-install.json` 與 `deploy-boundary-final.json`。拒絕 `bash`、`cat /etc/passwd`、`packet ../x`、不存在 release、命令串接、其他 release 路徑、direct／reverse forwarding，見 `reader-rejections.json`。當前 helper SHA 與備份在 `reader-gate-final.json`；`install-reader.py` 是加固後的一次性安裝程序（讀入記憶體後固化來源 SHA、staging owner／mode 檢查、staged syntax validation、失敗回復），未宣稱新版 installer 在正式機再次完整安裝。

改前備份／缺檔清單：`/var/backups/jcv-imap-reader/20261009T101420Z`；最終 helper 升級前版備份：`/var/backups/jcv-imap-reader/20261009T104711Z`（先前版本各有獨立收據）。撤銷由既有 O1 管理入口刪 reader 的 authorized_keys 行，即停止該 key 的新連線；若退役帳號，再撤 `91-jcv-imap-reader.conf`、`/etc/sudoers.d/jcv-imap-reader` 和兩個 reader gate 檔，`sshd -t` 後 reload ssh，再 `userdel jcv-imap-reader`。開發 VM 刪本 key 與 `.pub`。不改 site/state、部署帳號或其他 SSH key。gcloud 自動產生的各次臨時管理 key 另有撤銷收據，不作常態 reader 路徑。

## jcv-podcast-17 的具體接線

1. 核對本分支 commit／收據後，由 P3 owner 合併或 cherry-pick。本包不在有他人 dirty changes 的主工作樹執行這一步。
2. `podcast/tools/run-cowork-handoff.mjs` 的 `buildCoworkHandoffPlan()`：在週三 `phase === 'research'` 的步驟區，現有 `prepare-shared-research.mjs` 之後、`build-cowork-brief.mjs --write` 之前，插入 `prepare-industry-map.mjs --episode <EP> --mode freeze --expected-date <registry.air_date>`。只用已通過收盤／本日身分驗證的日期；保留 resumeRecording／replay 的既有邊界，replay 必須用隔離 fixture，不連正式機。exit 2 時阻止 IMAP 排名主張進入研究／主筆，依既有方式明報延後；不能改用 latest cache 補缺。
3. `podcast/tools/build-cowork-brief.mjs`：在 `canonicalInputPaths()` 的 shared_research 區旁，按新啟用的週三集加入 role `industry_map_packet`、path `${episodeArg}/cowork/industry-map-packet.json`，兩個 phase 都綁同一副本；在 `buildCoworkBrief()` 現有 `validatePacket(shared-research)` 旁驗 IMAP schema、市場日及 freeze receipt SHA，沿用 `makeReceipt()` 生成 path／bytes／sha256。
4. `makeBriefPayload()` 加用途說明：只用 packet 的 IMAP 機械評分，不解析 HTML、不讀 mutable latest；editorial recheck 保留選題、現金判斷、三把尺、市場脈絡；當集所用情境要在 freeze 的 requiredScenarios 明列。研究與寫稿的 `required_inputs`／下游 `input_refs`／交付 receipt 都必須出現相同 packet SHA。同步更新 brief／staged checker 的相同 binding 契約與對應測試，禁止用新 research receipt 默默替換 writing 已綁版本。
5. 現有 `check-cowork-brief.mjs` 會重新呼叫 builder 驗綁定；驗收須包括兩 phase 相同 SHA、packet 變動拒絕、已有 brief 缺 frozen 拒絕、publisher status 競態拒絕、已錄／已發布當集受保護。新工具額外識別 `industry-map-consumed.json`；正式 consumer 消費前需與 importer 協調同一把 lock，先寫具 SHA 的標記，再讀該 immutable frozen packet；該 consumer 必須驗標記 SHA，不能等 LLM 完成才留下消費證據。

本次讀回主工作樹 registry 尚未列 `2026-10-14(Wed)` 的 entry，因此未假設 EP 號；由 jcv-podcast-17 在自身流程定案。

排程建議（Asia/Taipei，由 jcv-podcast-17 決定／安裝）：`2026-10-13(Tue)` 20:00 預取預覽，20:15／20:30／20:45 有界重試，21:00 未讀回即明報；`2026-10-14(Wed)` 在 producer 19:30 全閘門更新後，20:05 起有界重試取得當日版並 freeze，成功才 research prepare。現有 P3 recording-refresh timer 顯示 17:15，早於 IMAP producer 19:30；需 owner 決定把 IMAP-dependent lane 接在後段或延後該排名主張，不能靠 17:15 的舊版完成。08:00／09:00 的週三檢查只回報預覽可用或延期。這是排程建議，尚未安裝／驗收，不修改現有 timer。

## 實際證據與驗收界線

`evidence/2026-10-09/prefetch.json`：host=`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`，physicalRoot 為本 worktree，release=`20261008-0000-d5024cee`，packet SHA=`6be166798e40a95300cb2120da29e4d7ce2c932f5988349fb78e2e0b0a4db2bb`，市場日 `2026-10-08(Thu)`，判斷包 SHA=`52f78cfe2105177691e7e1c4b1fed60dd1893e2ed7bcca95fd253ca0ef6c4c9c`。plan=`cache-only`／`preview-only`；未 freeze 真實 EP。

驗收僅限 reader 安全邊界、consumer local tests、這個 release 的實際收件。未證明 P3 runtime 接線、常態 timer、行情双證、recording-ready、2026-10-14(Wed) 的新 packet 或 10 交易日試跑。

本包最終測試：70 Node tests、9 gate tests、8 項 live 拒絕測試 PASS。Claude 原始複審及逐項修正證據留在 evidence。新 installer 若任何步驟失敗，O1 要依 backup 清單檢查帳號／config 殘留；若 deployment boundary 檢查失敗，先人工核對其他操作者的變更，不直接覆寫部署帳號設定。
