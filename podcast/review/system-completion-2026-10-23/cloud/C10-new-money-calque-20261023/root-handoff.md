# C10 U29 native 回收交接

狀態：**RECOVERED_WITH_EVIDENCE_PATH_DEVIATION_APPLIED_NOT_ACCEPTED**。只回收候選，尚未 Pi／source acceptance／Git commit。root 是唯一 stager/committer/pusher、Pi 與 Skill owner。

真 native task：`task_e_6adb14a7ff5c8323a0d5d7f5977f09b0`；base `4487b6f3322eea55220fef8165021943e3468c04`。status READY 與 full diff 均 exit0。full diff 88,618bytes，SHA256 `31e95b97d3228ec38c9f0ceba632721658cf165d9bf79258a7ffeccf4420425a`；原件 `diff-terminal.stdout` 保留13原生paths。

原生違約：6證據寫在repo根 implementation/。原 recovery guard exit1拒絕且未套source，`recovery-guard-failed.*`保留。root 隨後明示同意可逆、僅證據的 recovery relocation。新/tmp exact base reconstruction 保留原 native layout；6原件逐byte複製到本票 recovery-evidence/，不改報告／stdout／stderr，沒有把根implementation/帶入產品樹。完整 native→recovered path／bytes／SHA見 root-recovery.json 與 root-recovery-audit.json。這不是宣稱Cloud完全遵守原工單。

## 七檔 after pins

| path | bytes | SHA256 |
|---|---:|---|
| `podcast/decisions/owner-rulings.jsonl` | 60120 | `3a36f505c53fdd655ab7a35f75811c79fb0fe3c4a2f1fa1c650ea72e1acdab45` |
| `podcast/tools/cowork-style.test.mjs` | 13276 | `e5d95ca3852751d5e399fd97313fc25e1dfae9f4c5e8bfb1956bd46ded8d84aa` |
| `podcast/tools/lib/cowork-style.mjs` | 7638 | `d71ded61d99d97f600a55fc8a0839b348b9e1f0e624aebf3a03a489e45037f5d` |
| `podcast/tools/lib/public-style-rules.mjs` | 1579 | `23d307306bf612188eb05ac6dc79e19f969bc8c9f7a6d4c790b89f88066f54d1` |
| `podcast/tools/lint-deliverable.mjs` | 29308 | `a3d76f31e53fdf16b5e09130089a2610225e2381701d2fd48ad5d8728fc0192f` |
| `podcast/tools/lint-deliverable.test.mjs` | 19192 | `30cfe0c7da2dc435e0eea638bb4f74238655e62a25ea787e868c1ec41fa64b88` |
| `podcast/voice-profile-奎叔.md` | 31134 | `254c26fa561f0188d2f1bac69aeec68a73845b3faac111e0e7438175095eda41` |

## 核對範圍

- 7 before pins 與 exact base Git blobs 一致才套入；目前7檔逐byte等於/tmp full native diff reconstruction。
- ruling舊prefix58,598bytes SHA256`6fa389932d1f580c59d16cb07f09cc81f407c500844652c113de85402b4461c8`全保留；只append一行R072，U29完整原話逐字相同。
- voice僅§8.5變動；原R069 findMoneyCostCalque函式bytes不變。
- 原生test.argv/stdout/stderr/exit完整；從stdout真解析81 tests／81 pass／0 fail／0 skipped／0 cancelled，exit0。沒有本機重跑或把自報當獨立驗收。
- 6原生證據20,133bytes；回收票當前總156,226bytes，低於1MiB。沒有Git stage/commit/push、安裝、VM、FinMind、實際行情或EP66source寫入。

## 唯一 Pi 需注意的語意邊界

候選helper把「一筆新錢／一筆新的錢」本身無條件當資金語境，裸新錢lookahead又包含「買哪」等非股票專用動作。這是靜態程式讀取觀察，沒有冒充已跑新反證。請root在唯一Pi同輪獨立核對是否有日常換鈔／新收入／消費的false-positive，以及同句、HTML split、內部mask與原R069regression。若需修，只沿本票一次同點R1；不開I3。

Skill候選更新與Pi由root統一處理；本worker不碰Skill、EP66、C05/C08、package/workflow，不自行再開第二review。
