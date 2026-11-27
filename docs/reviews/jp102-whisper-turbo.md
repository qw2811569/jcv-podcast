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
