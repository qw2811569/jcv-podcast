Root已FULL讀78913846a791debd43665072bea7a4a8bd2ef14c報告與test_native_trust.py694-753。六block候選退回、原FAIL2/raw保留，不當接受。
授權這個有界工單修訂（原20tests bytefreeze是Root先前工單限制，不是本人裁示；這次只作真workflow格式契約的同步維護，不放寬任何production/驗收條件）：
1 Workflow只有五個必要block：ff_canonical、git_ff、git_undo、restore_canonical、typed_restore_canonical，各直接umask0022後原literalpython。marker_git在0077已5PASS，還原它原一行run，不加入新step/shell/BASH_ENV/wrapper/driver，不改service f604/UMask0077。
2 額外只擁有private after的 `scripts/friday-operator/test_native_trust.py`，嚴限兩個現有F4方法的workflow-format期待。方法1原for-loop對這五個名字精確要求block文字（必含umask0022與原python）；其他名字仍原一行式assert。方法2typed step bytes更新為真block形式，保留assertIn(step)、刪整個typed step後必須CI_WORKFLOW_COMMAND_MISSING，其他drop log/drop required/pythonCounts拒絕全部原字義不改。51案/每一負例都保留，不刪不skip不mock，不新增fake literal comment來哄assert，不改native_trust production的parser/guard。
3 這是一份原20 test的**窄格式對齊例外**，之後收據必須如實寫19份bytes不變、唯此F4檔變更及前後完整SHA，不能再稱all20bytes unchanged。Native6/SOURCE28/36/runtime507（確認不列此test）仍exact，不重pin。Targetbefore6db，所有其他source保持。
4 typed72原PID/既有block-body完全保持執行，禁止重啟/重跑；五body的typed原有body與本修訂相同，marker移出不影響它。你可先在typed背景跑時做兩檔source+51/guard9 checkpoint commit/push；終局再回收原raw、status、start/end、source前後fullSHA。另讓remove umask的原FFcanonical反例保持，以及這兩個CI格式負例在after仍確實拒絕（尤其missingtypedstep）；不需要重跑完整六套。
5 每次checkpoint自行真commit/push既有claude/p3-b3-r2-native-source-0tu08o，報告更新為新two-file candidate並保留789原候選拒絕；交付after兩檔、exact patch、SHA256SUMS、新51/9 raw。只在raw/private after交付，Root凍結6db／CIhost不動，其他worker修改別回退。
此修訂等Root/Pi/獨立Claude exact差分審後才可套用；原6db四job仍須全終局，新tree仍完整CI5四job，不能用focused/跨版結果代驗收。不是修改實際Native模式政策，不准採BASH_ENV或service放寬替代。
