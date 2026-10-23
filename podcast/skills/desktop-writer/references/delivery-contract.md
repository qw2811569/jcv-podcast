# 桌面交換區與三原件交付契約

狀態：`PROPOSED_PRODUCER_NOT_IMPLEMENTED`。本檔描述桌面 Skill 期待程式提供的輸入與交件格式；寫 session packet、搬運交換區與收件的程式（施工單 DT1／DT3）尚未實作。缺哪一項就照下方回報「待接線」，不由本人手動補檔。

上游設計契約的路徑與 SHA 釘在 source-manifest 的 `provenance`（不打包，只綁版本）。本檔只是桌面需要知道的部分，不取代該契約或 canonical。

## 交換區

交換區是一個經本人一次授權、專供桌面使用的資料夾，由程式維護。桌面只看得到這裡，看不到正式 canonical、憑證或 writer 目錄。

```
<exchange>/
  inbox/                         程式寫、桌面唯讀
    session-packet.json
    source-manifest.json
    sources/...                  source-manifest 列出的原件
  outbox/
    r<revision>/                 桌面只寫這三個檔
      broadcast-script.md
      title-and-description.md
      candidate-review.md
```

- 桌面不能把本機路徑與程式主機同名路徑當成同一顆磁碟；兩邊之間的搬運由程式以 transport 收據證明。未驗證前狀態一律是「待接線」。
- `outbox/r<revision>/` 已有任何檔案時不覆寫、不補寫；回報已存在的檔名，交程式判斷是重送還是衝突。
- 桌面不寫 `submission.json`、manifest、收據或任何雜湊檔；這些由程式以收到的原 bytes 產生。

## session-packet.json（程式提供）

至少要有下列欄位；任一缺少或為空即回報缺件，不自行推定。

| 欄位 | 意義 |
|---|---|
| `schema` | 契約版本字串 |
| `episode`、`air_date`、`slot` | 程式從正式 registry 讀出的當集身份 |
| `phase` | 例如可寫稿、待收件、已錄保護、已發布；已錄或已發布只准唯讀 |
| `readiness` | 程式真實狀態原值；不可把它改寫成「可錄」 |
| `data_as_of` | 資料截至日 |
| `package_sha256` | 同版研究包身份，須與 inbox/source-manifest.json 相同 |
| `method_refs` | 本集綁定的方法檔 path 與 SHA |
| `revision`、`parent_subject_sha256`、`revisions_remaining` | 本稿目前輪次；初稿 parent 為 null |
| `outbox_path` | 本次可寫的 `outbox/r<revision>/` |

`method_refs` 與本 Skill `references/source-manifest.json` 的 `canonical` 任一同 path 而 SHA 不同時，表示 Skill 與本集方法不同版：停止並回報兩邊 SHA，等程式或 root 換成同版 Skill，不用較寬鬆的一版。

## 三原件

三檔都是 UTF-8 Markdown 原檔，不只貼對話預覽。

- `broadcast-script.md`：口播全文。段落標題依 canonical 與 session packet 的集型；可驗事實附來源標記，文末列來源對照。
- `title-and-description.md`：推薦標題與節目描述，依 canonical。
- `candidate-review.md`：自審原文（見 SKILL.md〈自審與修訂〉），加上 episode、revision、parent subject 的原值、主命題、未雙證項與缺件。不填任何 SHA、bytes 或 PASS；可見模型名稱看不到就寫 unknown。

程式收件後才產生收據；收件前、收件後與過 gate 是不同狀態，桌面回報時分開說。

## 與既有收件程式的落差（如實記錄）

- 既有 `ep65-app-intake.py` 綁定舊版單集 app Skill 的名稱與版本，不接受本 Skill；新集收件須等 DT1 泛化。
- 既有舊版 app 自審契約要求 JSON 內附三原件 SHA；本 Skill 改由程式算，接線時由程式端 adapter 處理，不要求桌面填。
- 平台來源仍標 `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED`；對話網址或可見模型自述不是獨立執行證明。
