C08 Desktop Skill 唯一定點修正。Repo qw2811569/jcv-podcast，先checkout branch p3/system-completion-20261023 exact base 084246953f12948cff387ddf87c154f6bad22ed2。原Cloud安裝包commit 7edd4851b4068a014f6e2398795be4b54ca7b98c（branch claude/desktop-writer-skill-ofntij）已回收，但未被接受/安裝。root原分支還未收這9檔；你可fetch該已知branch，只將原commit的9個own files精確recover成當票seed，不能merge掉其他新提交、不能改其他檔。保留原desktop-skill-result.md/json/native-capabilities-cloud.json/原zip不回寫，在fix報告用新zip檔名留新證據。

先讀本base podcast/review/system-completion-2026-10-23/pi-desktop-skill-native.json：Pi thread 85097975-3309-46f1-902e-d11291bb655e REJECT。唯一阻擋是build-desktop-writer-skill.py check_output只看直接parent內有原件檔名，空outbox/r0以及更深子目錄仍可寫zip，違反作者交換區不能寫builder產物。請實際修而非文件自保：zip與receipt兩個output都不得指向outbox根及其任何後代（空目錄也擋），以同一安全path檢查、no symlink等原規則；仍可輸出正常artifact目錄，不把所有臨時目錄禁光。沿既有固定格式與exclusive create，不能動原件；不要只是禁止測試字串。

另外base已有R070正確更正R069末尾誤引用R036，責任從R045取代R036已定。此為原有裁示引用補正，不是新本人裁示。請在可重建manifest的owner-rulings選行摘錄加入真R070原行（bytes/SHA程式算）、Skill references明確依R045/R070；其他8canonical真原件若未變不亂重pin。skill_version升一版，provenance採實際base git版本；root不動R036五檔原件，此票也不能動。R069禁英文直譯規則維持。

Allowed owned：原9檔作seed，code只改 builder.py/test.py，Skill的SKILL.md/reference source-manifest必要小更動；新增 desktop/desktop-skill-fix-result.md/json與新版本zip。原結果/zip不覆回。不可改ep65 flow/intake/router、canonical/owner-rulings、其他code、正式或帳號Skill；不安裝/發Artifact/碰credential。你不單獨作業，不revert別人。

測試必有真CLI（不只check_output helper）：
1 空outbox root、r0/深層路徑 zip拒絕且no-write；
2 正常artifact zip但receipt在空outbox/深層也拒絕、連zip也不提前寫；
3 outbox祖先原件bytes不動、既有source/method drift/symlink/output exists仍拒絕；
4 正常新artifact正向兩次重建同bytes、內容逐SHA/bytes核canonical/五行ruling。
一次修正後交完整diff/真console/zip及精確hash、新Skill引用版本、原19skill/51artifact清單只是Cloud快照、nativeDesktop仍unknown。不能擴成另一平台或以局部tests稱桌面已通。
