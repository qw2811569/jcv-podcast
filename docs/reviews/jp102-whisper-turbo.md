# JP-102 faster-whisper large-v3-turbo

[Home Assistant 操作卡](../../prod-requests/jcv-podcast-whisper-turbo/RUNBOOK.md)。依 11/27 本人裁決換模型，不再等模型比較。這張票不改正式 runtime、套件、systemd unit、Drive 收件或 Notion 流程，也不直接上線。

## 選型與檔案

選 [deepdml/faster-whisper-large-v3-turbo-ct2](https://huggingface.co/deepdml/faster-whisper-large-v3-turbo-ct2/tree/4df90f75321148c3a29a9e2351b7ddf8f5b115a8) 的 `4df90f75321148c3a29a9e2351b7ddf8f5b115a8`。公開、無使用限制，模型卡標示 MIT。發布者從 large-v3-turbo 轉成 CTranslate2 FP16 權重；**儲存格式是 FP16，現有 worker 仍以 CPU int8 載入**，不更動推論參數。選這個 revision 因為可匿名取得完整五檔與來源資訊，並能把 128 mel 設定、tokenizer、詞彙檔一併固定。faster-whisper 的 `turbo` 別名原先指向 Mobius Labs 的模型，該 repo 查詢會轉到 `dropbox-dash`；不透過別名或 `main` 取檔，不依賴重導後的 repo 名稱。

| 檔案 | Bytes | SHA256 |
| --- | ---: | --- |
| `config.json` | 2,263 | `b0253ea6c0d3bea6b1e19e91a02acfd3b53f4467362efcb5a3e6b16c9b3a9b7e` |
| `model.bin` | 1,617,884,929 | `e76620f83d5f5b69efd3d87e3dc180c1bd21df9fbebacfd4335e5e1efcc018da` |
| `preprocessor_config.json` | 340 | `7ccc62c6f2765af1f3b46c00c9b5894426835a05021c8b9c01eecb6dfb542711` |
| `tokenizer.json` | 2,710,337 | `297b13372ac43916285644fb9687add3cc62ee2a1adb60da3dc25cc94c1871fd` |
| `vocabulary.json` | 1,068,114 | `c69260f2ab26d659b7c398f9a2b2b48ed0df16c3b47d7326782fd9cba71690c1` |

共 1,621,665,983 bytes（約 1.51 GiB）。11/27 用 [HF API](https://huggingface.co/api/models/deepdml/faster-whisper-large-v3-turbo-ct2?blobs=true) 與固定 revision 比對。四個 JSON 匿名下載到串流取 SHA；`model.bin` 的 SHA 取自 LFS `sha256`，固定版 HEAD 為 200，**未下載整檔**。正式機收到 bytes 後才做整檔核對。README 與 Git 的 `.gitattributes` 不是載入依賴，不下載。

## 現行程式與相容性

- [正式 worker](../../podcast/tools/run-postrecord-transcript.py) `verify_runtime` 檢查 config/manifest SHA、絕對模型路徑，以及 `model_files` 中每檔 SHA。最低三件為 `config.json`、`model.bin`、`tokenizer.json`，可多加 preprocessor 和 vocabulary；沒有指定 repo 名、snapshot revision 或檔案總數。ASR 直接傳本機路徑給 wrapper，保留離線、CPU int8、beam 5、VAD。wrapper 注入原本的 [台股 initial_prompt](../../podcast/tools/kuishu-prompt.txt)；[vendored engine](../../podcast/vendor/transcription/transcribe.py) 固定 `language="zh"`，逐段 OpenCC `s2twp`。不改以上程式。
- v9 TARGET `120da3cd7ae0771099fe41a37d108ab40c14403a` 的 manifest SHA `9914ccf31bfeb255fbc5e2d9f24411b2db1e68f0c0e15a255f2adfbd0adc3665`。固定的是 repo 的 wrapper、引擎與提示詞等檔案，外部權重由 config 另外驗。錄前和其他 lane 依共用 config/manifest SHA 啟動，closure 不固定外部權重路徑；所以要換兩個 config pin、核五條 lane 和 receiver 生效值，不重建 manifest。JP-99 的 large-v3 寫在它的 4.2 產生器，刻意保留給 JP-99 及回退，不改其程式或範例。未啟用的 `postrecord_drive` 另讀自己設定。
- repo 裡既有的 `whisper-large-v3-turbo` 是 [Mac 的 MLX CLI 預設](../../podcast/tools/transcribe-mlx.py) 及 EP53 起的歷史逐字稿、收據與作業紀錄。它不會選到 Linux 的 CT2 模型，也不能直接拿 MLX 權重給 faster-whisper。
- [faster-whisper 1.2.1](https://github.com/SYSTRAN/faster-whisper/blob/v1.2.1/faster_whisper/transcribe.py) 以本機資料夾直接建立 `ctranslate2.models.Whisper`，讀取隨附的 `preprocessor_config.json`；其 [模型別名表](https://github.com/SYSTRAN/faster-whisper/blob/v1.2.1/faster_whisper/utils.py) 也明列 turbo。[CTranslate2 量化文件](https://opennmt.net/CTranslate2/quantization.html) 說明載入時可轉成 int8。這是相容性的原始碼與格式證據，不代替在正式 venv 載入該固定 snapshot。
- [JP-42 盤點](../../deploy/transcript-feed-20261114/JP-42-RESULT.md) 讀到正式 venv Python 3.12.15、faster-whisper 1.2.1、av 16.1.0。repo [鎖檔](../../requirements-transcription.lock) 的 ctranslate2 4.8.2 是建置意圖，**不是正式版本收據**。本輪 mac-mini 缺共用環境頁，且週五 15:00–19:30 禁讀正式機；目前沒有新的正式 venv 讀回。操作卡進場先用 `importlib.metadata` 列版本、驗 CPU int8，然後以原 wrapper 離線試轉。兩者缺一不換。此票 `READ_ONLY writes 0`，未改正式機或 Notion，mac-mini 未取整份權重。

## 時間與風險

- 正式 large-v3 基線：[JP-99](jp99-after-v9-runbook.md#到底要多久) EP71 32:35、EP72 25:37，均為 ASR 牆鐘時間。OpenAI [官方模型卡](https://huggingface.co/openai/whisper-large-v3-turbo) 說 decoder 由 32 層減為 4 層，[Whisper README](https://github.com/openai/whisper#available-models-and-languages) 的約 8× 是 A100 英文相對速度。[faster-whisper 1.2.1 CPU 表](https://github.com/SYSTRAN/faster-whisper/tree/v1.2.1#small-model-on-cpu) 是 i7-12700K 八執行緒跑 small，不是本機 Turbo；不引用作速度乘數。未採用硬體或音源不明的社群秒數。
- 預期 CPU 轉稿比原版短，encoder 並未同幅減少，VAD、模型冷啟動和解碼都占時間。若實際快 1.5×，兩集基線換算約 17–22 分鐘／集；這只是排程情境，不是實測或下限。首輪仍按原 26–33 分鐘保留資源，拿 2 分鐘的冷啟動用時作開機檢查，不能線性外推。第一集收據才填正式 ASR 秒數；RSS 等候和 Notion 讀回另記。
- 07:14 起下載限約四分鐘，單模型平均至少約 53 Mbps，還沒含握手與驗檔。正式機出口未量，不保證在窗口內跑完；下載失敗保持 large-v3，禁止挪到 4.3 前硬換。舊 cache 保留，保證可把路徑與 pin 一起退回。
- 中文長音檔較容易漏股名、數字或否定詞。試轉只驗可載入、繁體輸出與耗時；4.3 後以第一集同音源三段 CER 和人工核詞決定是否繼續。改模型會改 worker 的 settings SHA、使舊 generation 無法自動接另一模型；不可清工作狀態。已追加的 Notion 頁尾不隨設定回退，交原寫稿端處理。

## 驗證

- 全 worktree 的 codebase-memory 快速索引超出記憶體預算，改用 `podcast/tools` 的 `jp102-tools` 快速索引，查 `verify_runtime`、`recognize_audio`，公司用詞提示與 closure 落在索引外者直接核對 v9 Git 原件。
- mac-mini 公開 EP75 enclosure HEAD 200，下載 26,892,739 bytes，SHA256 `2ccb4cc761badcc9b4b4c71436e389c4e20fa1d4c1c14fea5a7fcf1ae4ee04e6`，成功裁成 120.000 秒。只驗音源與裁切，未實跑 Turbo、未寫正式機或 Notion。
- 本機三項 helper 測試通過：只改模型設定、驗檔拒絕錯雜湊／大小／連結／檔案集合、CER 計數。Linux 測試機模擬換檔、缺 timer 的回退、驗證失敗後回退和拒絕未知 drift；現有 `pinned_runtime`、`dry_run` 兩個逐字稿測試通過。模擬不代替正式 systemd 與真模型載入。

## 第 1 輪審查修正（11/28 週六版）

依[週六計畫](/Volumes/JCV-Projects/tools/briefs/plans/jcv-podcast-JP-102-plan.md)修 R1 的 1 blocker、1 major、1 minor，並接上 JP-99 週六版 `359ba31e`。

- **Blocker：同 shell 重複載入。** `switch.sh` 拿掉 `readonly`，可在同一個 `set -euo pipefail` Bash `source` 多次。每次入口先核本封包 `PACKAGE-SHA256SUMS` 與 `JP99-SHA256SUMS`，才載入 JP-99 helper。JP-99 4.2 基線存 `JP99_CONFIG`／`JP102_BASELINE`，Turbo 指紋只存 `TURBO_NEW`；每次載入清空 `TURBO_NEW`，要重跑 `check_turbo` 才有值。同 shell 前後兩次 JP-99 基線不同視為混版，拒絕。
- **Major：首集 CER 出來前不得有第二輪。** 新增 `switch.sh first-run-arm`，07:44–07:46 在 enable 前執行。它以 `setsid` 脫離終端，啟動守衛 `first-run-watch`，用 `flock` 防止重複。守衛每秒讀 postrecord service：一看到新的 `InvocationID` 或 active 類狀態，就 `disable --now` timer；07:55:30 前都沒起跑也照停。守衛只停 timer，不 stop service。停完核對 `disabled`／`inactive`、無 NEXT、無 timer job，postrecord 的 start job 最多一個，才印 `JP102_FIRST_RUN_HELD`。enable 前改用的五行要求 `first_run_watching`，守衛不在就不開表。操作卡 §4 補上 07:56 前的人工讀回與手動停表；§5 補上恢復門：首輪自然退出、抽查全過（含人工聽核），才由 owner 另約空窗重開。
- **Minor：CER 路徑。** 改用 `$Q/cer.py` 絕對路徑，六份樣本固定放在 `$Q/work/cer/{ref,turbo}-{1,2,3}.txt`，可在任何工作目錄執行。
- **JP-99 新版接線。** `JP99-SHA256SUMS` 釘住 `359ba31e` 三支 helper：`after-v9.sh` `d56ddbc6…`、`verify-effective.py` `fbc5a8a1…`（未變）、`dry-postrecord.py` `75a8352b…`。內容與候選包 `/Volumes/JCV-Projects/tools/prod-requests/jcv-podcast-after-v9-sat-candidate/` 逐檔相同。4.2 生效 pin 仍是 `c0b3087b…`，錄前 timer 仍是 `f66a127e…`。JP-102 回退沿用新版 `restore`：三檔都未換時走 `resume_untouched`，不再停第二次表。**若 #192 再改 head，三行 SHA 與封包要重封。**

### 本輪驗證（mac-mini，離線）

- `simulate.sh` 共 12 項通過：
  - 同 shell 載入三次；
  - 拒絕舊版 `768c0064` 的 after-v9、任一 helper 被改、混版基線、封包被改；
  - 換檔＋回退、驗證失敗回退、未換檔走 `resume_untouched`、拒絕未知 drift；
  - 在 `$R/podcast` 用絕對路徑跑 CER；
  - 首輪守衛：快速退出、長跑、未起跑、第二個 start job／timer job 拒絕、啟動終端收到 SIGHUP 後守衛仍完成停表。
- 變異檢查：把 `readonly JP99_CONFIG` 放回去，第二次載入就報 `readonly variable` 而失敗。
- `test_helpers.py` 3 項通過，所有 `.sh` 都過 `bash -n`，`git diff --check` 乾淨。
- **限制：** mac-mini 沒有 Linux 測試機（Lima 尚未建立，也不連外網下載映像）。模擬是在 macOS bash 3.2 上跑，`sha256sum`／`stat -c`／`date -d`／`timeout`／`setsid` 等 GNU 指令由測試用 Python 墊片代替；墊片放在 repo 外的 `~/.cache/jp102s/bin`，不進封包。正式 Linux bash 5、真 systemd、`setsid -f` 與 logind 的行為，仍待當班驗收。若 logind 設了 `KillUserProcesses=yes`，斷線時守衛仍可能被收掉，所以 §4 保留 07:56 前人工讀回與手動停表。
- `READ_ONLY writes 0`：未連正式機或 Notion，未讀憑證，也未下載模型。
