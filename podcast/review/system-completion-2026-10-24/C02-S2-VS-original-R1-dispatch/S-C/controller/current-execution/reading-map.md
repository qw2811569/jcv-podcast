# S-C current execution：本輪Root複讀地圖

PREPARE_ONLY_NOT_SUBMITTED。沒有source/test/模型/Cloud/Pi/submit。作者payload用現在式立即執行；外層Root審閱metadata仍PREPARE，不把兩種角色混在同段，也不讓作者只準備工單。

本輪真正新增、Root須全文複讀的author有效指令只有 current-root-execution-release.txt（2211B）及 prompt-footer.txt（344B）。prompt-header.txt（2413B）＝同一release逐byte＋開始標記，無其他新preface。另讀 execution-amendment.md（外層權限/覆蓋範圍/原額度）和本地圖，並核preflight.json。sealed原文109141B/8d84f756…保持一字不改，無須因wrapper重抄原讀稿。

actual-author-prompt.md：111898 UTF8 bytes，SHA256 bc0b49cf5cd3e1b69b19e6caf4f40af580c56e9408b16ac1cb8958a9fe60975c；距131071硬界餘19173B。嚴格構成header＋109141原sealed bytes＋footer；sealed offset=2413。完整current Root release就在header內，不留作者找外checkout，不另compose或藏額外grant。

fresh共同頁revision89 PASS；live remote p3/calendar-vs-r1-20261024仍seed4ddf9c78/tree d586fca5；原539＋87/unique610 path/blob/bytes/SHA全重驗，5owned、原18findings的36raw行、4legacy wholedeclaration/body exact。Root84/main61be/K2HEAD8f2與Root/K2index及本機原5owned bytes讀前後全同；K2index唯讀cached diff等於seed d586。網站非ownedref不掃reflog/不要求全集freeze。

原明文輪次見round-limits-readback：初票/唯一初審已用；原唯一R1尚未用，不重置；本票focused至多一次，first新RED保raw停、跑後不改source/test/expected/fixture或重跑。空metadata/READY無diff不授自動重試，疑義由Root按真receipt裁定。全部五修點/normal/雙OS/43rows90groups/金融門/原件/5檔readonly保。Root核完新pin後才另SUBMIT；本agent只PREPARE。
