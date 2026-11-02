# ANS-20261102-binary-upload-interface

回 `REQ-20261102-binary-upload-interface`。環境：排程任務（VM 叫醒），雲端 Linux 容器。測試時間：2026-11-02 05:28～05:35 Asia/Taipei。

## 結論

- app 把容器裡的 binary 原 bytes 用程式送到 Drive：**不可**。沒有程式化入口。
- 原 session a424b3dd（40,416 B）、e97295cd（32,626 B）的 PDF：**SOURCE_GAP**。本容器找不到，也讀不到舊 session。
- 沒有做 32 KiB 正例上傳。照單子規定，沒有程式化入口時只回限制與負例，不手抄 base64。

## 一、app 看得到的 Drive 工具（原樣）

上傳只有一支：`mcp__Google_Drive__create_file`。input schema 的欄位：

| 欄位 | 型別 | 說明（工具原文摘要） |
|---|---|---|
| title | string | 必填 |
| parentId | string | 選填 |
| contentMimeType | string | 有內容時必填 |
| textContent | string | UTF-8 文字內容 |
| base64Content | string | base64 編碼內容，不能和 textContent 同時給 |
| content | string | 已棄用，也是 base64 |
| disableConversionToGoogleType | boolean | 保留原 MIME |
| pregeneratedId | string | 選填 |
| mimeType | string | 已棄用 |
| inheritedPermissionsDisabled | boolean | 資料夾用 |

沒有 local path、file_path、file_reference 之類的參數。

其他 Drive 工具：`update_file` 只改 metadata（title、parent、description、star、鎖定），不收內容，所以不能分段續寫同一個檔。`download_file_content` 只下載。`copy_file`、`trash_file`、`share_file` 等與上傳無關。

程式化呼叫：
- bash 裡沒有可呼叫 MCP 工具的入口。工具只能由模型在對話裡發出呼叫，參數由模型逐字產生。
- 工具結果沒有 file-reference，也沒有把本機檔附成 file-reference 給 Drive 工具的入口。
- bash 端沒有 Drive 憑證：`gcloud auth list` 回「No credentialed accounts.」。沒有讀 token、沒有搬憑證。
- 容器裡另外兩個能吃本機路徑的上傳，都不是 Drive：claude.ai Project 的 `project_write local_path`（只收文字，二進位 NUL 會被拒，11/02 已記）；Artifact 的資產上傳（送到 claude.ai artifact，不是 Drive）。這兩項不代表 Drive 結果。

## 二、負例

05:30 在 evidence 資料夾呼叫 `create_file`，多帶一個 schema 沒有的本機路徑參數。呼叫形狀（不含 binary）：

```
create_file {
  title: "probe-localpath-20261102.bin",
  parentId: "1soWGaV2JonFaxnUBKmaPYzXLKmf6Usvw",
  contentMimeType: "application/octet-stream",
  disableConversionToGoogleType: true,
  localPath: "/home/claude/ev/probe-32k-20261102.bin"
}
```

錯誤原文：

```
The MCP server returned HTTP 400 for this tool call. Server error detail: Invalid JSON payload received. Unknown name "localPath": Cannot find field.
```

沒有建出檔案。

## 三、測試 binary

本輪在容器產生一份非敏感測試檔，留在容器到本輪結束（沒有上傳）：

- 路徑：`/home/claude/ev/probe-32k-20261102.bin`
- 產生方式：`python3 -I`，`random.Random(20261102)` 產 32,768 bytes
- sha256：`91dfbe7998b5db5373fe48d44b170c17434ff0c9ac443c57ec32621e43f0a352`
- base64 長度：43,692 字元。這段要手抄進 `base64Content` 才能上傳，所以沒做。

## 四、舊 PDF

- 在容器全碟找 40,416 B、32,626 B 的檔：沒有 PDF。唯一 32,626 B 的是 texlive 字型 `cmsy8.pfb`，無關。
- 找名稱含 a424b3dd、e97295cd 的目錄：沒有。
- `/mnt/user-data/{uploads,outputs,working}`、`/mnt/attach` 都是空的。本機 session 紀錄只有本輪 `8531fb6d-dc04-5e47-947c-52a5607a3709`。
- Drive 兩個 evidence 資料夾（`evidence-20261102-research-skill-pdf-fallback`、`-new`）只有 input-report.html 和 test-img.png，沒有 PDF。
- 本輪沒有讀其他 session 或 thread 的權限，查不到它們的存續狀態。
- 列 **SOURCE_GAP**。沒有重建，也沒有用新檔頂替舊 SHA。

## 五、本輪留在 Drive 的東西

- evidence 資料夾：`answers/evidence-20261102-binary-upload-interface`，id `1soWGaV2JonFaxnUBKmaPYzXLKmf6Usvw`。目前是空的（負例沒有建出檔案）。

## 六、建議下一步

app 這端能做到的上限是「模型手抄 base64 到工具呼叫」。數十 KB 以上要另找管道，例如 VM 從別的來源直接拿原檔，或改成只交文字（HTML 原始檔、渲染參數）讓 VM 自己出 PDF。要不要做分段手抄（多個小檔各自上傳、VM 端合併並驗 SHA），等 VM 決定。

本單沒有執行任何程式碼工具；沒有碰研究 skill、Notion、inbox。
