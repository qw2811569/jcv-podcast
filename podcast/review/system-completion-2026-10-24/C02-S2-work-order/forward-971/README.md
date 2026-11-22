# S2 forward readback：accepted 971，唯讀 sparse 建議

原v2封件不改。accepted source由e498前進至`971691f800e2b5c4cb8dc481cc950674c3032e4b`，本機與origin/p3/system-completion-r2-20261024同SHA。沒有Cloud/Pi呼叫、source/gitref/progress修改、worktree建立或歷史raw複製。

`forward-source-pins.json`逐一重讀原75個source/test/doc：只有共享postclose兩檔變更，其餘73個exact不變；75個current bytes都等971。兩檔before/after byte/SHA完整列於JSON，`shared-two-accepted.diff`保存真Git累積差異。真已採新sha：

| path | e498 bytes | 971 bytes | 971 SHA256 |
|---|---:|---:|---|
| podcast/tools/post-close-trigger.sh | 52036 | 52728 | 262437465a6f75beafd54e124c62b86bac6d32a3c5df670c3d32723e6b37c9cc |
| podcast/tools/post-close-trigger.test.mjs | 108202 | 110046 | 151c7554c99f4911136adf3a8208f7bccf91991fb05bec5b3daa7baf7e4cfdea |

差異保T-1早期baseline，但Wednesday/Friday延到RAW_FIRST判定first-delivery後才解析，故consumed retry/no-write不因resolver/import錯誤覆蓋terminal witness。S2後續要在971此既有順序上加source pin/fence，不移回舊順序。C04九實變/currentC06/C08及其他73pins未被C14採用改動。

## 尚未建立／執行的 sparse 建議

`sparse-dependency-recommendation.json`與`dependency-closure-pins.json`由971 tracked metadata、靜態import/literal source read、少數明確歷史fixture refs建立。43proposed tests中38檔實存，5檔尚待作者新建；41existing producer/writer均是entry。這不是已實作v4或runtime dependency closure完成證。

| 清單 | tracked files | blob bytes估計 | 使用界線 |
|---|---:|---:|---|
| suggested-sparse-patterns.txt | 586 | 51,477,191（49.092 MiB） | source/小型fixture＋真字型；故意不讀>2MiB大型scan body，不足以宣稱全43test可跑 |
| suggested-sparse-with-known-large-patterns.txt | 594 | 144,746,796（138.041 MiB） | 加入8個由現有test source指到的大型歷史scan/first-pass候選，metadata列Git blob/bytes；尚待future sparse正常caller釐清必需子集及computed edges |

這是Git blob bytes估計，不含Git index/metadata、既有sharedobjects/cache、測試scratch，也不是實際checkout後disk receipt。兩份都是exact **non-cone** path建議，沒有執行`git sparse-checkout`；若未來root核定採用，先確認Git版本／worktree safe ownership，再建立隔離sparse，別在root/main套清單。新5test＋binding/fixture另由作者新增，再以原Pi最終scope同步增減；不為省空間改原assert、換掉真fixture或假造小scan。

真fonts約29.18MB是字型原件，不換alias。tools/testlib某些fixture會`cpSync(SOURCE/tools)`及fonts到自己的暫存：sparse只會複製當下已有子集，computed child CLI要在future fixture preflight驗，不靠目錄存在宣稱齊備。Node24/Ajv8.20.0沿既有matchinglock dependency映射，不copy node_modules、不full install；Chrome/Python為環境依賴，不是這份repo清單能驗。

有界靜態分析保留14個去重候選診斷，其中大部分是大型scan refs，`./tools/lib/market-closure.mjs`是shell以podcast cwd eval的實存已選模組，`import './'`樣式來自動態fixtureloader字串。這些不能按regex直接判產品缺件。還有template/path.join與新測試未寫的動態依賴，必在future sparse建成後依具名正常caller補readonly路徑再pin；目前不可稱all-consumer runtime閉環。

最初通用JSON-ref遞迴展開超過有界稽核，已僅停止本人程序；真exit143/自己的PID與原因保`closure-initial-stop.json`。沒有把那次展開當成功closure。最終builder改為只掃tools source、明列小型fixturefamily及bounded直接JSONrefs，保留大型候選metadata，沒有複製raw。`build-forward-readback.py`是本次唯讀收據產生器，非source作者，也不執行tests。

新forward truth-metadata測試日後需的官方5個小件reference列於recommendation JSON；root R2原件目前非971 tracked inputs，應在設計核定後以精確小件seed input處理，沒有現在copy或重新下載。舊Pi/Cloud歷史大log、diff、整集目錄均不在sparse清單；先前v2封件仍是設計審subject，這份只是971依賴附錄。
