你是 Codex。任務：以「非產出方」身分核對並選定 EP63 前集實錄，供明天 EP64（2026-10-16 週五）研究交接使用。工作目錄 /home/chenkuichen/app/jcv-podcast/podcast。逐字稿由 Claude Code 產出，所以必須由你核對後選定（cowork-workflow.md〈2026-10-03 前集逐字稿權威〉）。

步驟：
1. node tools/select-prior-transcript.mjs ep63 --list，列出候選 path／SHA／bytes／provenance／review_status。
2. 核對候選 ep63/ep63-逐字稿.md 的 exact bytes 與 ep63/transcript-receipt.json：receipt 的 source_srt、source_audio（ep63/published-audio-source.json、mp3 SHA c75f3bfc…）、asr_fixes（tools/asr-fixes.json 已含 ep63 段 49 條，來源為你剛交的 data/transcript-proofread/ep63/proposed-fixes.json，Claude 已逐條審過採用）、outputs SHA 是否一致；句數 574、末句 27:45。
3. 核對 tools/asr-fixes.json 的 ep63 段與 data/transcript-proofread/ep63/proposed-fixes.json 的 fixes 逐條相同。
4. 都對上才執行：node tools/select-prior-transcript.mjs ep63 --path ep63/ep63-逐字稿.md --sha256 <你實算的 SHA> --reason "<一句話：來源、修正、review_status=asr_draft 未人工聽校、待回聽句數>" --by Codex，然後讀回 authority pointer（selected path／SHA／bytes／review_status）。
5. 任一不一致就不要選定，把具體不一致寫在 data/transcript-proofread/ep63/codex-select-report.md。

不要改逐字稿、asr-fixes、receipt、registry、Notion、git；不要刪鎖。最後在 data/transcript-proofread/ep63/codex-select-report.md 留結果（選定或未選定、實算 SHA、讀回結果）。
