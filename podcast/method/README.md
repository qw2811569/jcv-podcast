# Claude app 動態規則

三份 `.md` 是 app 規則的唯一正本；Skill ZIP 只含固定路由，不帶正文或此目錄。
放料從這裡把原 bytes 放入既有 `method_candidates`，只更新既有唯一同名 ID。

首次建立前，執行 `python3 podcast/tools/plan-drive-method-create.py --dry-run`，交 Claude
審閱列出的檔名、bytes、完整 SHA256 與目標資料夾。首次建立由審過後手動處理；此工具
沒有 Drive 存取或上傳模式。三檔未齊之前，週期放料 STOP，app 回報「規則未接線」。

之後修改正文時，先提交三份規則的正文，再執行：

```
python3 podcast/tools/stamp-desktop-writer-methods.py --write --version <規則版本>
python3 podcast/tools/check-desktop-writer-sources.py
```

stamp 以目前 HEAD 的 exact body 驗證來源，程式產生標頭的版本、來源 commit、正文
SHA256，並更新 `source-manifest.json` 的投影 hash。來源權威與裁示行的 pin 不會自動
放寬，變動時仍須人工審核語意與綁定。標頭 SHA 只計第一行換行後的 UTF-8 bytes；
放料清單的 SHA 計含標頭的整份原檔。兩者用途不同，app 只回報標頭原值。

把標頭與 manifest 提交後，沿既有 feed release 安裝流程交審；本機修改本身不會更新
正在執行的 immutable feed release。獲准切換後每輪沿既有放料更新 Drive，app 每次
重新讀三份規則。規則更新不用重新打包或上傳 Skill；本線沒有部署或操作 timer。
