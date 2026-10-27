# Apps raw：Root dispatch addendum

Root封seed後才派工；本檔不自授Cloud/模型/Drive操作。accepted84乾淨起點，owner仍只有原三產品，不覆他人。優先序：本addendum／capture/input-manifest → 原Pi `triad/apps-raw-protocol-review/report.md` → 主工單／原57件bundle。只覆明列矛盾，其餘正常鏈、三P1、全部mandatory cases與4dev/final1/Root Pi1保留。舊Apps SOURCE REJECT/adoption0、ERROR/diff_too_large、final RED已用1/1、dev UNKNOWN不洗。

原Pi裁定ADOPT_WITH_MODIFICATIONS；formal own273B亦真PASS，原件SHA在input-manifest。兩者不代新source/大packet/桌面caller/製稿或正式完成。原57件tar、manifest、bundle完全不改、不再複製。

## 1. 唯一auth isolation seam

唯一私有`_effective_context_home`正常回本端原effective home事實；test bootstrap只替換它為own synthetic physical home。不得patch auth/config parser、store/profile/base/proxy判定或驗證結果，不加CLI/env trusted/test-success旗標。config.codex_home仍須等effective context；沿同一真regular auth/config讀取/closed解析/原proxy檢查，錯home/store/profile/base正常拒。

測試用自有synthetic auth/config files及synthetic token，明標LOCAL_SYNTHETIC；絕不讀Cloud live auth，不改parent/live HOME/home/CODEX_HOME。故障由own fixture檔／child環境呈現，解析器不patch。HTTP僅connection factory導local HTTP server；fake app-server executable的physical path、bytes/SHA、version回應`codex-cli 0.161.0`固定封實，仍真子程序檢查，不能patch binary/identity檢查讓fixture假過。

inspect與完成NOOP在auth內容read、SDK spawn、HTTP之前完成，計數全0；以禁止auth讀取的fixture證明。真HTTP PUT→持久store→provided-file→真fake-SDK upload→metadata/fetch的完整bytes鏈不變，storepath嵌程式／argv pin，不靠FAKE_APPS_STORE。

## 2. mapping raw MIME與跨端身份

每個remote（含manifest_remote index0）在原closed shape**增加且必有**`mime_type`，值為真metadata MIME；upload參數固定application/octet-stream。metadata／mapping只允closed raw集合`{application/octet-stream,application/json}`：前者為明示SDK參數，後者已有真JSON canary。拒Docs、shortcut及其他type；path副檔名不改類型。

receive核remote真MIME在allowlist且等mapping、真ID/title/size/parent/exchange與完整raw bytes/SHA，index0原manifest亦真fetch核回。沒有Docs轉碼、envelope/slice或shortcut解參照。

sender config_ref只純shape／canonical digest驗證，**不呼本端loader**要求sender binary/home/roots存在。receiver共同核protocol/base/exchange，授寫只依自己的配置，另pin本端receipt；必有cross-host不同本地路徑成功正例。

固定journal身份不隨config_id換namespace。PENDING是同次執行內8次已知retry耗盡；第二次send的create/PUT/finalize/upload全0。任何未完成intent UNKNOWN-first；只讀reconcile僅用已知Drive IDs，缺任一wire/ID仍UNKNOWN，不同名搜尋補傳。完整NOOP重核全mapping與本地snapshot/output、保首次verified_at，不啟SDK/auth/HTTP。

## 3. framing與安全原件

`MAX_RPC_FRAME=512*1024*1024=536870912` bytes。N=32MiB，上界`2*(4*ceil(N/3))+2*(6*N)+1MiB = 493180248` bytes，涵蓋兩份b64、兩份最壞JSON escaped preview及其他欄位，餘43690664B；不沿46MiB或diagnostic 2MiB上限拒合法來源。

逐件以bytearray有界drain、newline framing/pending/stderr/constructor全真deadline；不blocking readline後才檢時間。記最大frame、buffer與memory估算：json解析另有frame copy、UTF8解碼字串、parsed preview/b64及snapshot/raw，**512MiB不是RSS上限**；最壞Unicode內部字寬可令暫存達數GiB，須記實測峰值及配置，不同時保多件frame。至少驗32MiB合法雙b64／escaped preview與超界typed停，不能只靠小fixture。

完整raw b64 strict decode是bytes權威，preview不比較，可空/截短。signed URL/token/auth/provider秘密只RAM，**不得存原body或其秘密內容hash**；保完整安全投影、完整raw payload、必要公開error code/message正文，遮秘密後才落盤。無法安全投影則typed缺件，不原樣存、不只存SHA冒正文。source payload SHA與safe projection SHA分帳。

## 4. 強制capture與交件停點

Root metadata controller=`podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture.py`，SHA `5d21e60b614e0396d514d2f1fde98f4ca8182f1154d2de976a5cc3d8a7e02dc8`。capture為同目錄`cloud-workorders/desktop-apps-raw.capture.json`，SHA `f2031a453dc9e09c7c7d7765ce1389c30f9e5313570056021f6e880cc6fd812e`。Root seed會帶controller/manifest且強制此入口；不可改兩者或旁路手跑suite/compile/filter/probe。

```bash
python3 podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture.py --manifest podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-apps-raw.capture.json --manifest-sha256 f2031a453dc9e09c7c7d7765ce1389c30f9e5313570056021f6e880cc6fd812e --stage dev --timeout-seconds 900
```

dev最多4次；freeze三檔後同命令只把`--stage dev`換成`--stage final`，唯一1次。engine=python-script；dev/final都只跑原.test.py，三產品全pin，無filter/skip。此入口取代舊主工單直接python final，不能兩者都跑。完整suite到footer/exit才停；900秒timeout=INCOMPLETE，沒有footer不造、不改碼重跑；final RED立即封版停。只Root續Pi1。

controller保存before/after三產品、原argv/PID/UTC/streams/exit/intent、cases與lossless archive/readback；own child pipes/TERM/KILL/wait/reap及全部normal/fault原件仍是產品必交。只stage小archive/outcome/seal及三產品，不git add大raw/snapshot。Root據native full diff＋壓縮原件回收核同版；make_pr文字不代PR URL。完成停改，等待Root封seed/dispatch，不加source票或補測。
