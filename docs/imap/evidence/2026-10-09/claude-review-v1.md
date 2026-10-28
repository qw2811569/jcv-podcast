## 結論：BLOCK，問題都在 freeze 路徑

正式機 reader／gate 這一側，跟這次已經實跑的 prefetch preview-only，**沒有找到**以下幾類重大缺陷：讀到秘密、能跑任意 shell 或寫檔、SHA 錯的資料落地。

問題集中在 consumer 的 **freeze 路徑**。現在的寫法，會讓「已消費的集數被換版」或「收據跟實際落地的檔案對不上」成為可能，所以接 runtime 或對真實集數跑 freeze 之前要先修。

依指示，我沒讀 `planImport` 原件，也沒跑任何東西。所以第 1、2 條有一部分取決於 planner 內部怎麼判斷；不過修法跟 planner 怎麼判斷無關，在 caller 這層補上就能成立。

## BLOCK 項（`podcast/tools/prepare-industry-map.mjs`）

**1. `prepareIndustryMap()`：freeze 會直接蓋掉已凍結的 packet**

- `write(root, \`${episode}/cowork/industry-map-packet.json\`, remote.bytes)` 沒帶 `immutable`，走的是 `renameSync`，舊檔會被直接覆蓋。
- 「consumed 優先」只靠 `isConsumed()` 去看 consumer 的**產出檔**（brief、research、draft）。但 consumer 的順序是先讀 packet、跑幾分鐘 LLM，最後才寫產出檔。這段時間 `isConsumed` 一直是 false。
- `.import-lock` 只讓 importer 之間互斥，consumer 不會去拿這把鎖。
- 後果：只要 planner 在「已凍結、還沒消費、遠端出了新版」時回 `freeze-new`，就會發生：consumer 讀了 R1，檔案被換成 R2，brief 是用 R1 寫的，但 frozen 檔是 R2。等 consumed 成立之後就鎖死，改不回來。
- 修法：freeze 改成 `write(..., remote.bytes, true)`。這會用 hard link 建檔，檔案已存在而且內容不同就丟 `IMAP_IMMUTABLE_CONFLICT`，這樣「一集只凍結一次」在寫入層就成立。
  - 如果真的要允許「還沒消費可以改版」，另外開一條明確的 refreeze 路徑。
  - 接 runtime 時，consumer 要先在同一把 lock 底下寫 `cowork/industry-map-consumed.json`（含 `packetSha256`），之後才讀 packet。

**2. `prepareIndustryMap()` 的 `selected`：沿用 frozen 時，收據卻記遠端版本**

- `reuse-frozen` + `already-frozen` 時，`selected` 取的是 `remote.packet`，不是磁碟上的 frozen。
- 情況 A：frozen 是 R1、遠端是 R2，planner 回 `already-frozen`（字面意思就是「已凍結、沿用」）。收據會記 R2 的 `releaseId`／`packetSha256`，但集數目錄裡實際是 R1。
- 情況 B：frozen 存在、還沒消費、遠端抓取失敗（`candidate=null`），planner 回 `already-frozen`。這時 `remote.packet` 直接 TypeError，整次變成 `IMAP_IMPORT_FAILED`，也不會留收據。錄音日網路抖一下就中招。
- 修法：`reuse-frozen` 一律 `selected = frozen`。`remote` 存在時，assert `remote.candidate.packetSha256 === frozen.ref.packetSha256`，不一致就寫進收據或直接擋。
- 補兩個測試：
  - 還沒消費、frozen 是 R1、遠端是 R2，跑 freeze：frozen 位元組不變，`receipt.packetSha256` 等於 sha(R1)。
  - frozen 存在加上 401，跑 freeze：不炸，收據取自 frozen。

**3. `main()` 的 `--reader`：測試用的假 reader 可以把資料寫進真實集數，收據還分不出來**

- 任何本機執行檔都能當 reader，而且可以搭配 `ep63`、預設 `podcastDir`（也就是 repo 本身）、`--mode freeze` 一起用。
- 四個 checks 只驗「內部自洽」，不驗資料來源。所以自洽的 fixture 會全部通過，落進 versions、`latest.json`，以及真實集數的 frozen。
- receipt 沒有任何欄位記錄 reader 是 ssh 還是本機檔，事後無法分辨。
- 多 agent 環境裡，只要有人 debug 時誤跑一次，該集就被假資料凍結；消費之後也換不掉。
- 修法：
  - `--reader` 只准用在 `-imap-dryrun` 集數，或要求 `--podcast-dir` 不在 repo 內。
  - receipt 加上 `reader: {kind:'ssh', destination, hostKeyAlias} | {kind:'local', path, sha256}`，並記錄 consumer 自己的 SHA。

## 建議同批補（多一層保險，成本低）

**4. caller 端的驗證只守了一個寫入點。** `IMAP_UNVERIFIED_WRITE` 只包住 `writeVersion`。`updateLatest`，以及最敏感的 `freeze-new`（寫進集數），完全相信 planner 的判斷。程式註解自己寫了 "Never bypass I/O checks"，但這兩個寫入沒守。
- 修法：抽一個 `assertVerified(remote)`，條件是：`remote` 不是 null、四個 checks 全 true、`candidate.status === 'ok'`。三種寫入前都呼叫。
- 另外，`updateLatest` 之前先確認 `versions/<sha>.json` 存在，避免 latest 指到不存在的版本。

## reader 側：不擋，但有兩個條件式風險

**5. `imap-reader-gate.py` 的 shebang 沒加 `-I`。**
- 沒加的話，Python 會把 script 所在目錄 `/opt/jcv-imap/bin` 放在 `sys.path` 第一位。以 root 身分 `import json` 時，會先去那個目錄找。
- 只要 `/opt/jcv-imap` 或 `/opt/jcv-imap/bin` 有非 root 可寫（例如 deploy 帳號），在裡面放一個 `json.py`，就等於拿到 root 執行權。
- `install-reader.py` 沒檢查這兩層目錄的 owner 和權限。我無法確認現況，請在正式機看一次 `stat /opt/jcv-imap /opt/jcv-imap/bin`。
- 修法：
  - shebang 改成 `#!/usr/bin/python3 -IB`。`-I` 會移除 script 目錄並忽略 `PYTHON*` 環境變數；`-B` 不寫 `.pyc`，讓「helper 不寫資料」嚴格成立。
  - installer 加 assert：兩層目錄 `uid==0`，且 group／other 都不可寫。

**6. `install-reader.py` 安裝前沒驗來源 SHA，也不能安全回退。**
- 它從 `/tmp/jcv-imap-reader-install/` 直接複製成 root helper，複製前沒比對預期的 SHA。
- sudoers 和 sshd 設定是先寫到正式位置才驗證。如果 `visudo -cf` 或 `sshd -t` 失敗，壞檔會留在原地：sudo 全機失效，下次重開機 sshd 起不來。也沒有 rollback。
- 這支已經跑完，所以現在要補的是一件事：拿 receipt 裡的 `installedHashes`，對照本次審查版本的 `imap-reader-gate.py`、`imap-reader-command` 的 SHA256。對得上，才算正式機跑的是審過的版本。
- 下次改版：installer 內嵌預期 SHA，流程改成「寫到暫存檔、驗證、再 rename」。

## 小問題（不擋）

- `sshReader` 沒用 `-F /dev/null`。`ClearAllForwardings` 只清 port forwarding，不管 agent forwarding；伺服器端已經 `DisableForwarding`，所以不算漏洞。另外，使用者 config 裡如果有 `ControlPersist`，`spawnSync` 會卡到 timeout。
- `fetch()` 把 `Host key verification failed` 歸類成 `network`，可能是 MITM（中間人攔截）的訊號就被淹沒了。
- `--required-scenario` 少了 `:` 時，`indexOf` 回 -1，`10001` 會被拆成 code `1000`、id `10001` 並通過驗證。效果是條件變嚴，不會放水。
- gate 的 `except` 沒接 `RecursionError`。巢狀很深的 JSON 會讓 traceback 經 SSH 回傳給 client，內容只有 gate 的路徑、沒有秘密。改成 `except Exception` 即可。
- `podcast/data/industry-map/` 是 untracked 狀態：cache 和收據（含 hostname、路徑）在 repo 樹裡卻沒被 ignore，容易被誤 commit。

## 確認沒問題的部分

- **gate 和 SSH 設定**：
  - client 只能送四種命令。`SSH_ORIGINAL_COMMAND` 經 `printf '%s\n'` 進 stdin，不會被 shell 解析。
  - gate 限制單行、128 bytes 以內、ASCII，並用 regex fullmatch 比對。讀檔路徑固定、加了 `O_NOFOLLOW`，release 目錄會做 resolve 比對。
  - sudoers 的 `""` 禁止帶參數。authorized_keys 跟 `Match` 兩邊都有 ForceCommand，`from=/32`，也有 `no-pty`／`DisableForwarding`。
  - home、`.ssh`、`authorized_keys` 都是 root 擁有，reader 改不了自己的 key，也寫不了 `~/.ssh/rc`。
- **consumer 抓取與寫檔**：
  - `releaseId` 先過 regex 才拼進命令。寫檔用的檔名是本地算出的 sha，而且要 `shaMatch` 成立才寫。
  - `contained()` 會擋 symlink；versions 和收據用 hard link 建檔，不會覆蓋舊檔。
  - status 放在最後才抓，`activeReleaseId` 不符就判 stale。這正好擋住抓取途中 `current` 被切換的競態。
