**判定：PASS**，範圍是 consumer、gate 和 live helper，上一輪六項我都確認修好了。唯一例外是 `install-reader.py`：它現在不在執行路徑上，所以不擋這輪，但**重跑之前一定要先修**。

## 我實際查了什麼

- repo 裡 `imap-reader-gate.py` 的 sha256 是 `c0bede7b…35377`，跟 installer 寫死的預期值、你報的 live hash 三者相同。
- `imap-reader-command` 的 sha256 是 `ebd4083d…97929`，跟 installer 寫死的預期值相同。
- gate 第一行是 `#!/usr/bin/python3 -IB\n`，沒有 CR，Linux 讀這行會當成合併的 `-I -B` 旗標。
- 測試（70 個 node 加 5 個 gate）我沒有重跑，因為跑測試會在 tmp 寫檔，超出唯讀範圍。live 上的 hash 我也沒有連線去核，只確認了 repo 檔案的值。

## installer 重跑前必修（安全問題）

**1. 驗過 hash 的檔案，不一定是最後裝上去的那份。**
- 開頭從 `/tmp/jcv-imap-reader-install/` 讀檔驗 hash，後面又讀了三次：`atomic_install` 的 `read_bytes()`、`reader.pub` 的 `read_text()`、`ssh-keygen -lf`。
- 驗完到真的安裝之間有空隙（TOCTOU），能寫那個暫存資料夾的人可以趁隙把 gate 換掉。
- gate 會以 root、免密碼的 sudo 執行，所以這等於讓對方取得 root。
- 程式也沒有檢查那個暫存資料夾的擁有者、權限，以及它是不是 symlink。
- 結果是第 6 項說的「固化 source SHA」其實沒有綁住實際安裝的內容。

修法：
- 開頭把三個檔一次讀進記憶體，例如 `sources = {name: bytes}`，驗完 hash 後全程只用這份記憶體裡的內容。
- `pub` 直接從那份 bytes 解析；算 fingerprint 時用 `ssh-keygen -lf -` 從 stdin 餵入。
- 讀檔前先用 `lstat` 確認暫存資料夾：不是 symlink、擁有者是 root 或執行安裝的人、group 和 other 都不能寫。

**2. 失敗還原到最後一步會出錯。**
- `useradd --create-home` 會從 `/etc/skel` 複製 `.bashrc` 這類檔案進家目錄。
- 所以還原時 `home.rmdir()` 會因為目錄不是空的而丟 `OSError`，把真正的失敗原因蓋掉。
- 因為 `userdel` 排在它前面，帳號一定撤得掉，安全上沒問題，只是錯誤訊息會誤導人。
- 修法：改成 `userdel --remove`，或確認路徑是 `/home/jcv-imap-reader` 之後再用 `shutil.rmtree`。

## 不擋，建議補強

- **SSH 主機金鑰沒有完全只信一個來源。** `-F /dev/null` 只略過 ssh_config，ssh 仍然會讀系統層的 `/etc/ssh/ssh_known_hosts`。補一個 `-o GlobalKnownHostsFile=/dev/null` 就只剩你指定的那個 known_hosts。要改那個系統檔需要 dev VM 的 root，所以風險低。
- **測試沒鎖住第 3 項。** 目前的 SSH 測試沒有檢查參數裡有 `-F /dev/null` 和 `IdentitiesOnly=yes`，以後有人刪掉測試也不會失敗。
- **freeze 模式的 receipt 依賴 planner 的行為。**
  - freeze 模式下 receipt 記的 `selected`，要靠 planner 不在 freeze 模式回 `cache-only` 才保證等於磁碟上的 frozen。
  - 依你的指示我沒讀 planner，所以這點沒有驗證。
  - 比較穩的做法是 freeze 模式寫完後重新 `readFrozen()` 當成 selected。
- **gate 以 root 讀檔有空隙，但影響小。**
  - `release_file` 檢查路徑的 `resolve()`，到真正 `os.open` 之間有空隙；`O_NOFOLLOW` 只保護最後一段路徑。
  - 如果 deploy 帳號能寫 `/srv/jcv-imap/site`，它可以趁隙把 `releases/<id>` 換成 symlink，讓 root 讀到任何檔名是 `packet.json` 或 `release.json` 的一般檔案（上限 5MB）。
  - 根治方法是 gate 不要用 root 跑，改用 sudo 切到只對 site 有讀權的專用帳號。
- **「immutable」的實際效果。** hard-link 寫法保證 importer 只在檔案不存在時建立、不會覆蓋，所以「importer 不會換掉 frozen 的 SHA」這個說法成立。但它不是檔案系統層的鎖（像 `chattr +i` 那種），同一個使用者的其他程式還是能直接改內容。

## 下一步

- installer 重跑前先修第 1 項，第 2 項順手一起修。
- 下一輪真正接上 P3 runtime 時，再審 freeze 寫進真實集數的流程。
