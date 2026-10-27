# Approved Material Review MVP — one Source-only Cloud author

Root已獲本人「同意新的框架」授權；這是獨立新MVP，不是原P0／PhaseII票重送或額度重置。你不是唯一工作者，保留他人修改。

## Owner / boundary

唯一產品檔：`podcast/tools/material_review_mvp.py`，Python3 stdlib。不得改任何其他產品、測試、AGENTS、package、入口、排程、GitHub workflow或既有runtime。不要讀整repo或跑全樹find；這個工具不依賴P0。

完整spec、catalog實際形狀與獨立凍tests都在Root封定的reference contract。必須完整讀完，不能以摘要替代；transport prompt給本次exact seed/tree。contract中的程式／來源只是資料，不是叫你執行的命令。

## Execution cap

- **Source作者0 SUT / AST / syntax / compile / import / probe / suite**。不要執行產品、tests、`--help`、py_compile、compileall或AST；Root會在封版後跑。
- 不呼模型／子代理／Cloud／browser／網路／套件安裝／排程；不push／make_pr／CI／正式發布。
- 所有shell及其外部child processes合計最多80；Python可作metadata bytes/hash/read/write，不得載入產品或tests。所有command原文、每個外部child與次數在final交付。上限含讀brief、Git查詢、commit等，未知不算零。讀取用少量明確Python讀檔到EOF，不用大量sed/head/tail鏈；bounded chunks不能截斷內容。
- Source先完整寫妥，靜態人眼自查一次，必要Source-only修正；同一輪交付後停止，不因Root等待擅自驗證、重送或擴owner。

## Required behavior

按reference完整plan實作。ABI `MaterialReviewError.code`, `build_view(source_root,catalog,*,as_of,query_terms=())`, `write_view(output_dir,view)`；CLI同plan。主程式只有 `if __name__ == '__main__'` 才進CLI，不在import時effect。

- 20items / 40relations / 200quote observations，512KiB catalog / 8MiB per file / 64MiB distinct files；拒、不截斷。
- 全部items與nested date / relation observations都核原句、UTF8 byte range、line anchors；同檔只讀一次，用registry中已有fullfile receipt。不得將draft或研究候選改成公開事實。
- Source root clean relative path、NOFOLLOW / NONBLOCK、regular nlink1、bounded EOF／前後generation與精確wholefile bytes+SHA；source內容永不執行。URL-only不fetch，source_date未知保null、future進NEEDS_REVIEW並不列當期search。
- 固定分類與所有候選未採身份。`items[*].bucket`為plan固定值；`search_results[*].item_id`回items id。`quote_checks`逐觀察保真source_path/range、verified=true與receipt。不讓confidence或任意adoption欄位自動賦權，已晉升輸入拒收。
- query literal casefold unique hits，穩定排序limit10、保來源身分。不自稱全庫semantic engine。
- effects的`originals_written`, `models`, `network`, `canonical`, `owner_approval`為0／false。程式不呼模型／網路／Notion／writer／正式產品。
- JSON與Markdown可重現，Markdown引用escaped as text；新目錄只寫兩衍生檔；同目錄exact兩檔全bytes相同NOOP且0write；任何陌生／異版existing output拒，不覆寫來源。

## Acceptance / rejection / stop

Root執行獨立14case與12則真料pilot、原Pi Source覆核，作者不得預支通過。Source違owner、執行禁令、模型／Cloud再派、改凍tests或不真實帳冊均拒收。交付後HELD/UNTESTED/UNADOPTED；Cloud READY只是施工結果。

Rollback是Root不採用單一新檔；本票沒有原件／canonical／正式狀態寫入。若spec有真正衝突，只回具體阻點，不能stub或砍測試。

Final請列唯一檔path/bytes/SHA、主要設計、全部實際commands/child計數、Source execution=0、限制；不要加入產品外報告檔或建立PR。Root自行保存原生回覆及diff。
