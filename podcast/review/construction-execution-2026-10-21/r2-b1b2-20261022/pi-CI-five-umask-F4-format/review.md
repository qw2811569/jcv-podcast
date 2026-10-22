# Root 兩檔候選窄審

**結論：ACCEPT_NARROW_FIVE_UMASK_F4_FORMAT**

**本候選未發現實際 blocking issue。** 僅接受五個 workflow fixture umask block，加上一份 test 的兩個既有 F4 方法格式對齊；不是 operator-release、Cloud typed 終局、CI5 或 native 接受。未審尚未交付的 Cloud 新版，亦未修改／套用 source。

## 精確 subject

Base：`6dbfd958b15e9caa116cb55dcdbc94f8466c13f2`。

| 路徑 | after 完整 SHA256 |
|---|---|
| `.github/workflows/friday-operator-ci.yml` | `311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94` |
| `scripts/friday-operator/test_native_trust.py` | `2acf7986e87103acc6c9b2432ea9cb4adf1182a940c3ca6e43c6a00777b58339` |

before SHA256 分別為 `813bbd90be5cf48c9df08f4bdb2562d3ffe4a1ddf969fdc3822d7418ecec1618`、`f33f5bd33e3210079286116ce05dab5ab5fdfa3be260f649c36f5b9f2b17ec8e`。以上與 task_read 回傳摘要及 candidate.json 一致；本 worker 沒有執行雜湊命令或測試。

已全文讀取兩檔 before／after、exact-two-file.patch、production native-trust-production.py、source-invariants.json、candidate/root-focused、三份 focused raw、actual FF body、mode reproduction JSON 與前後 raw、scope amendment、舊 Cloud checkpoint 報告。

## 差分與契約判斷

1. **workflow 只有五處變更。** `ff_canonical`、`git_ff`、`git_undo`、`restore_canonical`、`typed_restore_canonical` 均為直接 `run: |`，先 `umask 0022`，下一行保持原 `python3 -I -B scripts/friday-operator/test_native_….py`。`marker_git` 仍原一行。沒有刪 command、改步驟名稱、skip、if、continue-on-error、fake literal comment、BASH_ENV、custom shell 或 wrapper；身份／loaded-budget 見證及 checkout 完整樹見證不變。
2. **第一個 F4 方法是格式契約同步，不是放寬。** 獨立 literal `NATIVE_CI_SUITES`、十五 native commands 集合比對、timeout 45 及完整 `verify_ci(ci_fixture())` 全保留。原九個新增 suite 的迴圈仍全走：上述五個必須匹配含 `umask 0022` 與原 Python 的連續 block 文字；其他四個仍要求原一行式。對這五個，新增了明確 mask 要求；沒有改成任意 substring／正則以接納其他 shell 組合。這不是宣稱整個檔案是通用 YAML 安全證明。
3. **第二個 F4 方法保留真負例。** 只把 typed step 的 bytes 更新為真四行 block；仍先 `assertIn(step, original)`，再刪整個 step（含名稱、run、umask、Python），同步更新 workflow/source row 後要求精確 `CI_WORKFLOW_COMMAND_MISSING`，finally 還原。typed／observer／original-FD lease 的 drop-log 仍要求 `CI_COMMAND_LOG_MISSING`；typed drop-required 仍要求 `CI_REQUIRED_COMMANDS`；少 Python metrics 仍要求 `CI_PYTHON_METRICS`。沒有空操作取代刪除，也沒有跳過拒絕驗證。
4. **其餘 behavior/negative 未被差分省略。** 51 個測試方法保留；相鄰兩次 command、header/echo 去重、錯 owner command、步驟遺漏、timeout/bypass、未知 shell、Git hook、source/tree/raw witness、Cloud/local kind 與 release receiver 負例都還在。FF raw 明列 same-bytes foreign-index inode 拒絕、foreign dirty state 拒絕與完整 canonical replay 三案全部 OK；並非只保留正例。十九份其他原 test byte-exact 是 source-invariants.json 的主責收據，本包未提供其全文讓我獨立重算，故不冒稱逐檔重算過。

## Production parser／log consumer 核對

- 讀取的 production 模組 SHA256 為 `a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d`；候選不改它。
- `_workflow_jobs` 保留完整 step chunk，五個 block 仍有 run 且顯式 name 全相同；因此實際 API step-name 順序期待不變。`_verify_ci` 的 required19 仍是三個 npm、一個 run-checks、十五個 native test commands，四 jobs 與兩 workflows／四 checkout/tree/log 的基數未改。
- 對真多行 echo 形狀 `##[group]Run umask 0022`、`umask 0022`、裸 Python command，`_command_runs` 只在裸 Python 那一行計一次，結果 **1**；timestamp/ANSI 正規化不改此判斷。這是直接依程式逐支分析，並非本 worker 新實跑。原同 command 的 header+echo 配對仍去重；兩個獨立裸 command 仍計兩次。
- **不可替換成一行 `umask 0022 && python3 …`。** 它不是 command 的完整行相等匹配，計數 **0**；在 requiredCommands 不變時會被 `_verify_ci` 拒為 `CI_COMMAND_LOG_MISSING`。舊 Cloud checkpoint 對此寫成 `CI_REQUIRED_COMMANDS` 的錯誤碼不沿用；那是 required list 不相等時的另一道 gate。
- owner job 必須恰一次、其他 job 必須零次的檢查仍在；Python counts、OK/no-skip、Node metrics、完整樹與 M1 pin 未放寬。因此 block 格式相容不是 command/log 權威的豁免。

## 實測證據的有限含義

- mode 前後 raw：同 UID1001/GID1002/groups[]，0077 產生 index0600，FF 三案有兩個 `FF_MODE_POLICY_UNSUPPORTED` ERROR；0022 產生 index0644，同三案全 OK。保留 0077 反例，沒有把 production mode allowlist 放寬。
- Root focused 收據：實際開發 Node24.13.1、真 UID/GID、五 caps0、NNP1、outer0077；guard9 exit0、正常 Git env trust51 exit0、直接新 workflow FF body 的 FF3 exit0。三份 raw 全文與 root-focused 中的 SHA 相符，非我重新執行。
- 初次 Root 注入 Git 診斷環境導致 hook test 先遇 `GIT_ENV_UNSAFE`，屬 root-focused 記載的 harness 修正，未造成 source/test 差分。本 allowlist 沒有初次失敗 raw，故不宣稱已親讀該原件；後續正常環境 51 raw 確有原 hook 案 OK。
- 舊 Cloud 報告的六 block 候選及 FAIL2 **仍為退回原件**，不是本 subject；其 marker 在0077已5 OK、其餘已完成 suite 的 3/9/3/22 只作背景佐證，不相加、不冒稱本新版整體通過。

## 保留 gate／缺件與風險

- **Cloud typed72：仍待原 PID 完整終局 raw、exit/status、start/end、source 前後 fullSHA；不得重啟或以本 review／FF3 代替。** 本包沒有這些終局證據。
- **完整 CI5：仍須新同樹四 jobs 全部終局成功、actual checkout/tree/raw/log/cleanup 完整綁定。** 原6db第四輪四 jobs 的 terminal 收據也應完整收回，不能把其三成功一失敗當新樹通過。本包沒有這些完整終局原件。
- **Native：獨立 gate 保留。** Native6／SOURCE28／closure36／runtime507、service f604（含0077）、M1、19 commands、45+50 不變由主責 invariant 收據支持；本窄 review 不重驗 VM、loaded unit 或正式操作，更不授權部署／release。
- 新版 Cloud 若交付不同 SHA，需另核 exact delta；本接受只綁上述兩份 after。

## 建議主責驗收（本 worker 未執行）

在已批准私有候選及既有真 credential context 內，先核：

```text
sha256sum .github/workflows/friday-operator-ci.yml scripts/friday-operator/test_native_trust.py
python3 -I -B scripts/ci/test_p3_ci.py
python3 -I -B scripts/friday-operator/test_native_trust.py
```

guard/trust 維持 outer0077、正常 Git env；FF 使用已交付 actual-ff-workflow-body.sh 的原兩行（同一 step：`umask 0022` 後原 FF Python），保留 foreign-index 三案及0077兩ERROR反例。之後沿既有受控流程回收原 typed PID 終局，並執行／驗收新同樹完整 CI5 四 jobs；不要重跑 typed 背景程序或把 focused 結果升格為 native 接受。
