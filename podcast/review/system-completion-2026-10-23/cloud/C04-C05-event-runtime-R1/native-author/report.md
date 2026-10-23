# C04/C05 event runtime 唯一定點 R1 實作報告

## 身分與範圍

- exact base：`950e174937b7fc9c432d4218223199c81912a5b2`；本地 ref 已存在且 HEAD 完全相等，未使用網路。
- 分支：`c04-c05-event-runtime-r1`。
- 僅修改三個 owned production/test path；其餘 owned production 與 tests 維持原 bytes。沒有 C06 helper、平台 signer、package/lock/workflow/canon 變更。
- 初 Pi REJECT 報告與 raw 原封不動；controller envelope 指定的 reviewer thread 為 `9d27bfef-e818-4cc8-99b6-2c05c1cd6f55`，本次未呼叫 reviewer/model/subagent。

## 七組修正

1. B1：intake episode 以不分大小寫的既有 EP 身分核對；MOPS path/SHA receipt 讀真 bytes 後產生完整 receipt，若原 receipt 有 bytes 仍逐值核對。
2. B2：parent register 即使 caller 傳空 refs 仍由 registry 親代契約綁定；strict reader 對 canonical news/documents/intakes 獨立重建，不以 target 自述角色決定來源人口；已綁 review 則只重播 target 綁定版本。
3. B3：新增純解析 `resolveActualMarketAsOf`，只接受 producer 的明示 actual date 或非休市的 `dates` 最末日；`as_of_date` 不再當行情日，無證據回 `null`。
4. B4：review row 必須符合十三欄、枚舉、日期、來源及基本型別；延後／待公布保留 matched evidence 且維持 unresolved。
5. B5：reader/writer 在讀寫前逐層 lstat root/ancestor；nested source 限本集或既有 `data/raw` 範圍；重複 ref 拒絕。
6. B6：親代 register 缺件與合法空 events 均投影具名 `event_source` gap，不新增正常供料硬門；漂移仍 fail closed。
7. B7：保留 manual required rechecks/gap labels、document selection coverage、RSS `all_quarantined`、既有 receipt/unread/supplemental/coverage/disclaimer 語意。

## 驗證與已知界線

- Node：見 `node-version.txt`；既有 Ajv 由 repository `node_modules` 載入，未 install/stub/version change。
- direct core/material tests 最終 39/39；五 owned files 最終 251/251。
- 首次五檔 run 250/251，原因是 builder 新 case fixture 沒有自足 parent Friday；逐次限定重驗 raw 全保留。補齊合法 registry parent、canonical intake/news/documents 參數及 source freeze 後，限定 case 1/1，最後整組 251/251。
- 未做 live source/provider/credentials/ASR/Notion/VM/GCP、full CI、shared push/merge/deploy；未聲稱 formal 或 root 採用。
