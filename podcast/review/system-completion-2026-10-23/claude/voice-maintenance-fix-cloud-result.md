# P3 C09 定點修正：post-transcript-voice consumer（2026-10-23）

- 基底：`303e597c72b380d7cb496824eb9a0e4fd6790b8d`（原分支 `claude/voice-lexicon-staged-source-kr4nun`），在隔離 Cloud container 內 fetch 後以此 commit 建本修正分支 `claude/post-transcript-voice-consumer-ggfh3a`。未動任何本機開發樹、main，未 merge／deploy。
- Scope：**只有 Cloud container 本地元件測試**（Node v22.22.0、Python 3.13.16、tmpdir fixture）。不是 native／Desktop／formal，也不代表正式機已接線、今日稿可錄或通知已送達。
- 改動檔（只有兩個）：`podcast/tools/lib/post-transcript-voice.mjs`、`podcast/tools/post-transcript-voice.consumer.test.mjs`；本報告與 `voice-maintenance-fix-result.json`。
- **未改**：producer `voice-lexicon-candidates.py`（不需要增加欄位：receipt 本來就有 `corpus.sources[]` 與 `methods[]` 指紋）、`build-transcript.mjs` caller、R036 五檔、詞庫、gate。原報告 `voice-maintenance-result.md`／receipt 不回寫。

## 1. 兩個阻擋：原 303e 重現 → 修正

### 1.1 舊 READY 未驗來源指紋

303e 在 producer exit 0 後只核 schema／集號／status／auto_promote。修正後，READY 必須通過 `verifyReady` 才回 `ok:true`：

- 每個 `corpus.sources[]`（含 excluded 集）：`script` 必須是 `epN/<script_kind>`，`transcript` 必須是 `epN/epN-逐字稿.md`；依 receipt 寫的路徑重讀檔案，比對 bytes 與 sha256。
- metadata（`speakers.json`／`published-audio-source.json`／`recording-binding.json`／`recording-corrections.md`／`cowork/brief.writing.json`／`cowork/recording-completed.json`）：receipt 有記錄的要重算；**receipt 沒記錄的，現在也必須不存在**（否則就是 receipt 之後新增的來源，例如補上廣告或 binding 資料）。
- 選稿：`script_kind=staged` 的集若現在冒出 `draft.md`，表示 build_corpus 的選稿已改變 → GAP。
- 母體：本集以前（≤N）的 `epK` 目錄，若沒有列在 receipt sources 但現在已經稿與逐字稿成對 → GAP。
- `methods[]`：三支工具（`tools/voice-lexicon-attribution.py`、`tools/script-vs-delivery.py`、`tools/voice-lexicon-candidates.py`）按順序重算；有 `terms_source` 也重算。
- 路徑必須合法：不能是絕對路徑、不能含 `..` 或空段；`realpath` 必須等於 `realpath(root)/rel`（symlink 指到 root 外就是 GAP）。
- source 上若有其他未知的指紋欄位 → GAP（不讓沒驗過的指紋被當作已驗）。`eligible` 必須與 `eligible_episodes` 一致；本集必須有來源指紋；`through_episode` 必須等於 N。
- 候選必須全部是 `approval=pending`、`auto_promote=false`，且 `gate_changes=false`。
- 不符時只覆寫本集衍生候選檔為 GAP（`error` 寫明哪一個檔不符）。不重綁、不重跑音訊、不動逐字稿。

### 1.2 JSON null 等錯形拋 TypeError

讀回與驗證整段包在 try 內，非物件（null／array／字串／數字）、壞 JSON、空檔與任何驗證例外，都受控寫成本集 GAP，回傳 `{ok:false, exit:0, status:'GAP'}`，不再拋出。`build-transcript.mjs` 未改，hook 不再讓 caller 變成 exit 1。

## 2. 原 303e 負例 console（同一份新測試檔，lib 換回 303e 版本）

`node --test tools/post-transcript-voice.consumer.test.mjs` → exit=1，pass 15／fail 29。重點節錄：

```
not ok 1 - 本集逐字稿改了            # 實際 { ok: true, status: 'CANDIDATES_READY' }，預期 GAP
not ok 2 - 別集 staged 稿改了 … not ok 8 - method 改了
not ok 5 - consumer：receipt 後才成對的新集，母體已變即 GAP
not ok 1 - null / not ok 2 - array / not ok 3 - 字串 / not ok 4 - 數字
not ok 7 - consumer：symlink 指向 root 外即使內容相同也 GAP
真 caller「null」：build-transcript 已寫出 ep99-逐字稿.md、transcript-receipt.json 後
  file:///tmp/voice-caller-…/tools/lib/post-transcript-voice.mjs:43
  TypeError: Cannot read properties of null (reading 'schema')   # caller exit 1
真 caller「exit0 不寫」：逐字稿已變，stderr 沒有 VOICE_CANDIDATES_GAP（舊 READY 仍留）
```

303e 下仍通過的項目：壞 JSON／空檔／錯集／錯 status／auto_promote（原本的 schema 檢查就能擋），以及廣告／講者／binding 規則與真 caller 的 array／錯集兩例。

## 3. 修正後正反 console

```
node --test tools/voice-lexicon-candidates.test.mjs tools/post-transcript-voice.test.mjs \
  tools/post-transcript-voice.consumer.test.mjs tools/build-transcript.test.mjs
# tests 70
# pass 70
# fail 0
```

新增的 consumer 測試（全部使用真 `runPostTranscriptVoice`＋真 producer；「exit0 不寫」與錯形 producer 用 PATH 上的假 `python3` 注入，`tools/*.py` 不動，因此 method 指紋不受干擾）：

| 測試 | 正／反 | 結果 |
|---|---|---|
| 真 producer 同 bytes 重跑逐 byte 相同；exit0 不寫但所有指紋相符 → 保留 READY | 正 | ok |
| 同集 READY 後：本集逐字稿／別集 staged／brief 改、新增廣告 metadata／binding、來源缺檔、staged 集冒出 draft、method 改 → exit0 不寫 → GAP（error 指名該檔），逐字稿 bytes 不動 | 反 ×8 | ok |
| receipt 後才成對的新集 → GAP | 反 | ok |
| producer 寫 null／[]／字串／數字／壞 JSON／空檔／錯集／錯 status／auto_promote=true／候選被標 approved／壞 sha／bytes 錯／sources=null／缺 corpus／本集不在 sources／路徑 `../`／未驗指紋欄位／methods 空／through_episode 錯 → 不拋、受控 GAP | 反 ×19 | ok |
| 本集逐字稿換成指向 root 外的 symlink（內容相同） → GAP | 反 | ok |
| 廣告／講者／binding drift／binding 原件缺：真 producer 照原規則 GAP | 規則保持 ×4 | ok |
| **真 caller**（未改的 `build-transcript.mjs`）：真 producer 先產 READY；之後改 SRT 重建，搭配 exit0 不寫／null／array／錯集 producer → caller exit 0、新逐字稿與 transcript-receipt 保留、stderr 有 `VOICE_CANDIDATES_GAP ep99`、候選檔是本集 GAP | 反 ×4＋正 ×1 | ok |

既有 `build-transcript.test.mjs` 15 條、`voice-lexicon-candidates.test.mjs`、原 consumer 兩條全部仍通過。

## 4. 原報告更正（不回寫原檔）

原 `voice-maintenance-result.md` §4 與 receipt `protected_files_absent_in_checkout` 寫「`pre-write-transcript-review.md` 本 checkout 不存在」，**這是錯的**。本輪以 `git rev-parse <commit>:<path>` 核對：`podcast/pre-write-transcript-review.md` 在 ee1f967、303e597、本修正 HEAD 都存在，blob 為 `23d73d91…`，sha256 為 `7c5d38b3…`，6861 bytes，三者相同（另有兩份 review 目錄內的同名副本，不屬受保護原件）。原報告當時很可能只在 repo root 找，沒有找 `podcast/` 下。本輪真正讀過的來源：上述 Git tree 物件與 sha256（只核存在與 SHA，**沒有**依該檔內容做任何判斷），以及 303e 的 lib、consumer 測試、producer、`build-transcript.mjs` 呼叫點、`build-transcript.test.mjs`、`voice-lexicon-attribution.build_corpus`、原報告與原 receipt。

## 5. 受保護五檔（git tree 逐檔：ee1f967 ＝ 303e597 ＝ 修正 HEAD ＝ 工作樹）

| 檔 | git blob | sha256 | bytes |
|---|---|---|---|
| podcast/tools/voice-lexicon-attribution.py | 40a51e8a | f836f0300a59178f66e0dbcd34dc046532a29ba921f8cc79effb116d92faa005 | 9135 |
| podcast/tools/script-vs-delivery.py | f20508f0 | 2669d19e0da63faa396ab55dd3337dd4d44888871a90f7cfe1d967a3c1d5cda2 | 18155 |
| podcast/tools/voice-edit-verify.py | 62575cbe | c64ad0ccacfd303e496a90d57fbbe2ba6cb4b27d37a52a65be9b9b81cc3aff5c | 7748 |
| podcast/voice-lexicon-奎叔.md | 66e7327e | b116635df541a57e2bcc8c981258b6ff8b9064a55475772b6ffc73c2c5913942 | 13744 |
| podcast/pre-write-transcript-review.md | 23d73d91 | 7c5d38b36bdc923979cb8d0d23af7783a67ee3153f49d4ea876497a9046d7d9a | 6861 |

## 6. 界線與仍存缺口

- 候選仍然 `CANDIDATE_ONLY`、`pending_cowork_review`，不自動入庫，也不以詞密度認證「自然」。
- 驗證範圍以 producer 現有 receipt 能證明的為準：工具 import 的其他 Python 標準庫或系統 python 版本，不在指紋內；`--terms-file` 只在 receipt 有記錄時才驗（錄後 hook 不傳此參數）。
- repo 內 `data/voice-lexicon-candidates/ep55–60.json` 仍是舊 GAP 版本，本輪未重產（不在 ownership 內）。
- 只在 Cloud 本地驗證，正式 VM／Mac 接線另案處理。
