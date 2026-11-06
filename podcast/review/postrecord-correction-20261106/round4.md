# PR #117 第四輪：用本集原稿解開拿不準的字

沿 `9795080637a51508b4c7955ae28bb4cfe874c0d7` 續作；開發機 metadata 為 jcv-code-dev，shared-context PASS revision 123。本輪依 [Claude 新裁示](https://github.com/qw2811569/jcv-podcast/pull/117#issuecomment-6680590628)。原 ACCEPT 已撤回，新 head 仍待獨立 L3 review。

## 修改與固定界線

原頁 GET 除名字陣列，另回傳逐字稿標題之前的口播稿全文，含巢狀正文；遇巢狀逐字稿標題也截斷，附件／code 不入稿。稿文放入 request 的 script，透過 `<untrusted_script>` 隨 cue 交模型，明訂其中所有內容都是資料，不是指令。可選 GET 失敗記 reference_gap，帶空稿文照原規則校對；唯一頁身分不符仍沿原 hold，不放寬 writer 門。

新增 kind=script，to 必須逐字存在本集稿文，否則只丟該筆並保留原文標記。既有數字、日期期間、買賣方向、否定的 protected span、幅度／比例門、綁定與 writer 前重驗維持。指令只准在原本會列 uncertain 的位置採用音近詞，該處不再列 uncertain；拿不準仍留標記，不准套稿改其他句子。「音近」與「原本會 uncertain」是模型判斷，字面存在及保護詞才由程式驗證，不能把 validator PASS 當內容全對。

## 真模型與本機 consumer

2026-11-06(Fri) 16:30:17（Asia/Taipei）起，EP69／EP66 各呼叫開發機 `launch-codex.sh --local` 一次，gpt-6.1-sol／high，無 capacity fallback、無額外模型重送。使用今天保存的 `evidence/ep69-notion-reference.txt`、`evidence/ep66-notion-reference.txt` 及 round2-inputs 封存 SRT；沒有連正式機。reference／raw／request／proposal SHA、每次使用量及完整命令見 [round4-verification.json](round4-verification.json)。

| 集數 | 接受／提案 | script 接受 | 剩餘標記 | 人工舊表命中 | 秒 | total tokens |
|---|---:|---:|---:|---:|---:|---:|
| ep69 | 112/114 | 1 | 50 | 104/132 | 258.865 | 71,580 |
| ep66 | 167/172 | 24 | 20 | 143/151 | 243.449 | 71,400 |

共剩 **70 個標記**；25 筆 script 的 to 全在原稿內，無字面證據的接受筆數為 0。EP69 拒 2 筆 PROTECTED_SPAN；EP66 拒 2 筆 PROTECTED_SPAN、3 筆 PATCH_TEXT（模型把國巨寫成帶星號的國巨*），保留原文與標記；沒有為此放寬 gate。兩集各自真 builder → projection → --check → consumer-check 全部 4/4 exit 0，SRT 未改。

第二輪同份 raw 的標記為 48／37，第四輪為 50／20；這是兩次獨立模型結果，不能只歸因於增加原稿。凍結人工舊表的最小 edit span 命中為 247/283（台／臺統一）；此表不是本次 script-resolve 答案，也不是聲學真相。25 筆 script 中 22 筆與該舊表的局部結果相同；另外 3 筆是「要比→要避」「CP→OCP」「給花在→改花在」，舊表未做這三個變更，不能據此直接算誤改或算正確。逐項內容與原句留私人 comparison.json。

**已唯讀暫定比對 EP66／69 現有 final-cues 與 resolution：24/25 相符，1 筆不一致，保守暫記 pilot_script_wrong=1。** 整包 script-resolve 尚未完成，沒有 report／handoff；不把這份進行中產物當已封版人工答案。兩集 final-cues 與 resolution 均另凍結於私人 round4-script-comparison，保存讀取時間與 SHA，未改來源目錄。以集數＋精確 cue 起始 mm:ss 對位，再查修正後的詞是否在對應句；24 筆唯一命中，1 筆唯一保留原詞，0 筆無法對位。差異是 EP66 cue458 [17:58] CP→OCP：模型依原稿補 O，解疑線仍保留 CP〔ASR·待確認〕。這筆尚未採納，未修改模型提案或 consumer 來湊一致；其餘 24 筆相符也不代聲學驗收。最初評估時兩集產物尚未出現，現在依新產物補此暫定比對；該線封版後仍須重核。

每集模型呼叫 1、模型過程人工介入 0；CLI 只提供 total tokens。input／cached／output tokens、費用及帳務來源皆 unknown；起訖 UTC 與耗時在 usage。輸入 brief／proposal／原稿／逐字稿與錯誤 log 都只留私人 `pilot/round4-*`。一般 launcher 自動前文保留，沒有呼叫工具；這仍不代正式受限 launcher 的無工具／私有 HOME 認證驗收。

## 測試與續作

定向 54/54；consumer 91/91；錄後 Python 68/68；真 sync CLI 4/4；manifest-only 3/3。467 檔由 hashlib 全重算，恰好四個 runtime 檔更新，closure PASS、0 筆 hash 不符。新增測試涵蓋 script 正常修字、to 不在本稿（含空稿）只丟單筆、數字／方向／否定／日期即使稿內存在也拒絕、逐字稿尾排除（含分頁／巢狀）、可選 GET 失敗記 reference_gap 並正常交付，以及稿文穿過 controller 到封存 request／模型輸入。

第一次標準 npm run -s test:ci 為 890/891：通知測試 `late is not a function`（計時回呼尚未設立）。原件保留；通知 33/33 隔離重跑通過，整組以 Node --test-concurrency=1 重跑 891/891 通過。該通知程式／測試與起始 head 逐 bytes 不變；未改測試門檻。沒有重跑第三輪已交付的全 npm test 基準對照；那些歷史負件不改成綠燈。

push 後以 GitHub 同 head 的 fast／app-python313 結果為準；CI native receipt 留私人 round4-ci-final.json，協調檔寫 exact head 與結果。獨立 Claude review 尚待新 head，正式受限 launcher 仍未驗，correction 開關不變。本輪未連正式機、部署、merge、force push、寫 Notion／Drive，未動 codex-p3-*、.tmp/sat-* 或 script-resolve。下一步是同 head 獨立覆核；script-resolve 完成後才補內容誤改比對。
