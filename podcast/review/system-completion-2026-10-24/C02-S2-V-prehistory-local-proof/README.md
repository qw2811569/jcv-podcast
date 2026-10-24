# 前八週 LOCAL_SYNTHETIC 真 API 證明

**PASS_LOCAL_SYNTHETIC_PREHISTORY_ONLY**。一次 Node24.13.1 controller harness，真 public `recordMissedIssuance` write seq1→8，於4/8後各組裝全新 synthetic KEEP review/signoff，再經原 `validateResearchMainlineReview`／`validateResearchMainlineSignoff`／`validateResearchMainlineIndex` 與完整 `checkResearchMainlineStrategyState`。沒有手寫 accepted issuance、股價列或新owner金融裁示。

這是本機隔離前歷史前置證明；不是 Cloud/Claude/Pi/native/S2/金融STOCK接受。未執行seq9、STOCK或K API。review雙角色與10/10 LGTM都是明示LOCAL_SYNTHETIC fixture輸出，不是真模型或owner簽章。

## 真原件入口

- `controller/harness.mjs`：唯一實際執行腳本，SHA `7756ed8e48582628e81dab243cdabb519a3abf405f375ffe415ab751c3168e21`。
- `controller/input-seal.json`：起跑前harness／完整argv／Node binary／輸入SHA／41個actual literal import closure／64個protected before pins，SHA `01d241fd6c8cd4818a0b906e9a366633854954d7c7f7160ae5ee781805811a15`。
- `controller/execution.json`：actual PID/start/end/exit、stdout/stderr SHA、64筆after與root HEAD前後。
- `controller/stdout.log`、`controller/stderr.log`：原始輸出；stderr 0 bytes。
- `receipts/producer-01.json`…`producer-08.json`：每筆真now、完整producer return、index ref、實檔bytes/SHA/inode及full checker result。
- `receipts/review-1-4.json`、`review-5-8.json`：完整新review/signoff/census、four-role evidence refs與實檔triple、真checker。
- `receipts/final.json`：最後八個target都 `entries=8,reviews=2,target_terminal_status=MISSED_ISSUANCE`。
- `fixture/`：唯一小型可引用fixture root。每一檔的exact bytes/SHA見 `manifest.json`，沒有node_modules、WT副本或母帶。

## 執行收據

- accepted HEAD：`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`，執行前後與封包時相同。
- 真時間：2026-10-24T05:45:56.139091Z→05:45:56.505221Z；Node PID3972956；exit0；無timeout。
- 原59pins＋V五source＝64 unique，全部before/after SHA不變。原 policy v1/v2/v3、兩P/Q authority、annual原bytes均保持；fixture copy也經SHA recheck。
- 只一個產品harness執行；無產品gate RED，無重跑。起跑前有一次metadata-only seal builder import regex誤抓普通文字，改為只掃import declarations；尚未啟動Node或producer，`input-seal.controller_preseal_correction`如實記錄，沒有把它當產品失敗或略掉產品guard。
- 全部前8筆now是真實當下Date取樣；沒有全域mock Date、未來MISSED或倒填登記。reviewed_at嚴格晚於該組最後settled_at且≤取樣時realnow。
- 在只有8筆時，原cadence的completed_groups只回 `[1,4]`；review5–8仍被正常checker讀取並完整驗證。沒有造第9筆來假啟動next-freeze gate。

## 下一 V 窄票可直接引用的 exact recipe

本文件/manifest與fixture是已封原件，**不要在此目錄原地重跑或改寫**。原命令argv在input-seal，刻意使用JS API傳fixture root，沒有呼叫固定canonical ROOT的writer CLI。

1. 以 `fixture/` 作明示LOCAL_SYNTHETIC、unbound legacy前歷史輸入；若後票在自身隔離root重建，引用 `controller/harness.mjs` 的setup／public API序列，另fresh pin當版source，不改本84ee seal或把K新source冒成舊pins。
2. fixture seed只有原exact五份policy/authority、空index、合成registry。episode/selection按 `ep52 09/04,ep54 09/11,ep56 09/18,ep58 09/25,ep60 10/02,ep62 10/09,ep64 10/16,ep66 10/23`；seq1..8全部由原API自己分配並write。seq4..8各episode calendar拷原annual相同bytes，不產生10/23價格/市場列。
3. 每次sample realnow，原 `recordMissedIssuance({podcastDir:fixtureRoot,episode,reason:LOCAL_SYNTHETIC標示,now,write:true})`；每筆producer return/index ref/file SHA三者相同，真checker當次讀完整root。原current/index/policy/registry/calendar/lock與deadline gates保。
4. seq4後review1–4、seq8後review5–8；各四不同path/SHA的codex/claude/mutual/signoff實物，metrics由4筆MISSED計為missed4/stock0/winrate null，KEEP/null next-policy/null effective/retroactive false。公開Review/Signoff/Index validators用完整maps，不只空context schema綠；fixture assembler掛上review_ref後真file checker。這是fixture metadata組裝，沒有production review writer的宣稱。
5. 下一V票只在root工程接受K後，另以原既有JS clock注入10/30建立seq9的正常STOCK全stage／party own-signatures／原checker與journal COMMITTED，沿原v3 authority與真正K G/B/fullrefs。不得把這裡的MISSED前置當P1 STOCK，也不得全域mock Date以規避原terminal clock gate。

確切index為 `fixture/data/strategy-evaluation/research-mainline-shadow-index.json`；八筆settlement位於各episode的 `research-mainline-shadow-settlement.json`；兩review實物名與SHA均在index.reviews及manifest，不重標原review1–4。此fixture避開canonical原seq6缺檔，不冒恢復原歷史SHA。沒有新增金融policy、future raw或owner簽名。
