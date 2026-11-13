# CI finalizer 候選唯讀Source核對

**建議：ADOPT_NARROW於共用收尾、identity predicate、結果與raw出口；原Pi若同意此精確範圍，Root可沿原額度做1次受控native trial。** 未見原兩個P1程式缺口仍保留。下述新handshake測試不能證其宣稱的全部時序，明列proof限制，不把19PASS升成嚴格post-escape fault全證；若原Pi判本限制仍違本票必備Done，保原gate，不由本核對代其接受。

本次0測試／Cloud／模型／CI／環境操作，未改source或他人檔。只讀兩產品全文、原件footer／pins與Git seed，做AST/bytes metadata比對；未執行候選或重跑selftests。

## Subject／原件

- task `task_e_6adf7adc91f083238c9e5ec34ccc073a`；唯一full150655B；tree `a25948f0a95de35076bf10cdc8f247cab40cd7f2`；seed `4dc8eac5ee03d689671f40be186834f6f529cc3e`。native根為 `cloud/ci-native-finalizer/native/`。
- helper26096B／SHA `d70b741da527f6e882210bff66aa44945645be03fe0af273dd816d0fec8c7b64`；test26735B／SHA `8dbf405a66f0fccb376b76a5862da87c607d457ea2654a0c87070b28a63360e1`。64candidate檔bytes/SHA讀回全部相符。
- 原corrective17methods全保；逐AST核原assert calls無缺，再讀實際控制流程。新增2methods，final19/19、exit0、無skip footer；Python3.11.15／Node22.22.2；UTC2026-10-26 16:16:17–16:17:18（台北10/27 00:16–00:17）。
- dev1先真跑指定2methods、exit0；dev2完整19tests exit1負件保留；dev3與final各19tests exit0。沒有把dev1工程合成cases叫真Node suites。
- seed中的原7CI/controller檔及兩YAML逐檔SHA核exact；final before/after pins相同。native YAML仍2829B／`0fe603f6...`，retired hosted2472B／`7924ac3f...`。本候選產品delta只有2helper/test，沒有借改YAML/資源過關。

## 已實質閉合的程式路徑

1. **共用finalizer真同路。** helper:233–357是唯一 `finalize_owned`；正常monitor完成、spawn/signal/timeout及monitor例外，都在:457–462同一finally調用一次。舊exception專屬signal/wait副本已除。direct Popen.wait、已證own逐PID adopted waitpid、有界重試、最後residual／unknown-adopted census與complete皆在同函式；raw/receipt之後失敗不需要再起另一套程序收尾。
2. **parent identity已核。** :110–117要求當下table parent存在且start_ticks等於saved parent，provenance保存完整parent/child identity。新test:158–175以有限table核ticks失配不收編、相符可收；沒有對fake PID發signal或製造真PIDreuse。
3. **換PGID/SID後仍按自有identity管理。** `_safe_signal`核PID/start ticks，finalizer不再只掃舊PGID；:303–349收已證own adopted並列unknown，waited0／仍活殘留不能complete。foreign baseline以PID＋ticks排除，未知不冒own；原foreign／unknown負例保留。
4. **raw與第一個已記primary保留。** `fail`:393–401只首次設primary，後錯進secondary；finalizer後逐run形成groups，每stream各自捕錯標missing，不再一個raw錯丟整批。receipt與stream都走完整frames。原group7 case新增raw＋receipt後錯，仍assert primary7／exit7，實際log重建斷言保留。
5. **shallow合法入口未倒退。** scope test仍獨立真Git fixture，不依實際checkout的14a祖先物件／作者untracked狀態。native job原完整selftest命令與helper CLI不需改，原起跑阻點不再存在。

這些支持本版做一次受控原生探針；不是宣稱所有OS故障均已證明，也不新增全OS惡意隔離義務。

## 本票指定handshake的精確proof限制

test:96–156確建立3個真Popen與baseline foreign；normal/fault × setpgrp/setsid共4個subcases，assert共用finalizer complete、direct waited、adopted list、residual/unknown空及log receipt相等。

但:123–130的release只檢「grandchild檔已存在」，未讀該PID是否已在當次provenance；而release寫入後立即拋monitor OSError，沒有等待grandchild完成 `os.setpgrp()/os.setsid()` 的OS identity／ack。:138後的 `any(provenance)`也可能是finalizer後來才補到。因此fault版可能在真正換PGID/SID之前已被TERM/KILL，**不能據這個PASS精確簽「先記provenance→實際escape→再fault」**。adopted_reaps僅assert非空，也未在此method把waited PID逐一對上marker內的指定grandchild。

這是本票原指定case的時序／對證限制，沒有原件證明實際foreign被操作或cleanup失敗；程式的共用identity收尾路徑與既有cross-PGID/SID測試另有實質支持，故我不將此單獨擴成新的runtime故障斷言。

若Root/Pi要求閉完整handshake proof，最小只需該具名case：release前對指定grandchild PID/start ticks查已記provenance；release後以真 `/proc` 核該identity的PGID/SID已變，再觸發同monitor fault；核其實際waitpid結果、三組結果與foreign原identity。保原source／19PASS／dev2 RED，不在已封版上偷改或重跑，亦不補泛化矩陣。

## 若獲窄接受，trial只取這些真原件

Root先核同版source/tree／原Pi裁定與精確queued job，沿原P3 admission；不碰controller/HOLD或提高資源。唯一trial要有實runner/checkout、三固定Node argv的真OS重疊、全部streams及receipt從GitHub log逐byte重建、各exit與finalizer終態、原guest後續cgroup／credentials／scratch清場。遇payment hold／源門拒絕／測試RED原樣保，不重送。

19focused PASS不代真12檔Node suites、同版required4／M1／C14或native產品/手機/formal。真正source採用、是否試跑與最終範圍由Root＋原Pi判；本核對沒有代簽。
