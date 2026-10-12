**結論：PASS（有條件）。** 這輪修改沒有阻擋上線的重大問題。下面兩項是部署前要確認的條件，另外三項不影響放行，可以之後再補。

## 部署前要確認

1. **Hardlink 能繞過 dirfd 防線**（`imap-reader-gate.py` 的 `read_file`）
   - dirfd 逐段 `O_NOFOLLOW` 擋得住 symlink，但擋不住 hardlink。hardlink 是同一份檔案多一個名字，開檔時看起來就是普通檔案。
   - 能寫 release 目錄的人，如果在同一個 filesystem 上建 `ln /etc/shadow releases/<id>/packet.json`，`S_ISREG` 和 5 MiB 檢查都會放行，root 就會把內容讀出去。
   - Ubuntu 預設 `fs.protected_hardlinks=1`，不准使用者 hardlink 不屬於自己的檔案，所以實際上擋得住。
   - 部署時要先確認 `sysctl fs.protected_hardlinks` = 1，並寫進 receipt。如果想不靠 sysctl，可以在 `fstat` 後多驗 `st_nlink == 1`，以及 `st_uid` 屬於 publisher 或 root。
2. **FIFO 會讓 helper 卡住**
   - `os.open` 沒加 `O_NONBLOCK`。publisher 如果把 `packet.json` 換成 FIFO（具名管道，開檔會一直等另一端寫入），`open` 會在 `fstat` 檢查之前就卡死。
   - 資料不會外洩，只是 root helper 會掛住，consumer 等 20s timeout 後判成 `network`。
   - 建議加 `O_NONBLOCK`，檢查通過後再當普通檔讀。這項不阻擋上線。

## 不阻擋上線的小問題

- **gate 讀檔大小**：`stream.read()` 不限長度。`fstat` 之後檔案還可以被繼續寫大，可改成 `read(5*1024*1024 + 1)` 再驗長度。
- **installer 部分步驟在 `try` 外面**：`useradd`、`chown home`、`ssh.mkdir` 都在 `try` 之外，所以這幾步失敗時不會 `userdel --remove`。另外 rollback 時如果 `sshd -t` 先失敗，`check=True` 會中斷，`userdel` 也跑不到。比較穩的做法是把 `useradd` 之後的步驟都放進 `try`，cleanup 各步驟各自容錯。
- **installer 邊界檢查失敗不 rollback**：`deploy_after` 不一致時只 raise，已裝好的 reader 留著。這個行為可以接受，但手冊要寫明「這時要人工依 backup 處理」。

## 這輪修改確認沒問題的部分

- **installer**：三個來源檔只讀一次，SHA 驗完後，安裝、公鑰解析、fingerprint 都用同一份 bytes，沒有讀了又重讀的空隙。staging 用 `lstat` 檢查 uid 與 mode。sudoers 限定 `""`，代表 helper 不接受任何參數。sshd 的 `ForceCommand` 加上 `from=` 雙重限制。
- **gate**：路徑固定為 `site → releases → releaseId → 檔名`，全程 `O_DIRECTORY|O_NOFOLLOW`，`ExitStack` 保證 fd 都會關。`status` 也走 site fd。`latest` 用 `resolve` 只拿名字，真正讀檔仍走 fd 鏈；`releases` 被換成 symlink 時，`parent` 比對會擋下。
- **consumer**：加了 `GlobalKnownHostsFile=/dev/null`，避免系統層 known_hosts 混進來。freeze 寫完之後 `readFrozen` 回讀實際 bytes，所以 receipt 記的是磁碟上真正的內容。

## 這次沒涵蓋的範圍

- `imap-reader-command` 的原件不在這次範圍內，我沒審，只靠 SHA 鎖定。
- 我沒有跑 tests、沒有查 live 環境，也沒有驗證新 installer 的完整安裝流程。
