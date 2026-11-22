**裁定：REJECT；source有實質缺陷，原Done亦INCOMPLETE。** 本次是正式提交後的唯一初審；僅依 supplied text，未使用工具，不授權施工或重跑。

## 一、真raw與窄進展

- Node22 focused真結果：67 tests／66 PASS／1 FAIL。失敗為copied legacy promote fixture缺新增K2 import closure，**不是source guard動態RED**。
- 四個owned tests均未改，沒有新增bound正常鏈或雙process證明。66 PASS不能代這些義務；census的`nextMutation:0`也不是barrier後獨立counter。
- source已把market collector明列的首個official fetch移到context驗證後；draft＋sidecar放進同步K leaf。
- promote保留`process.execPath`，checker等待在leaf外；final companion只改artifact_ref.path的方向正確。
- 三intake phase的recover及最終commit新增leaf接線。

這些是窄source進展，不構成任何group完整接受。

## 二、原owner內一次R1修正map

### 1．F04：`collect-market-pack.mjs`

首fetch前目前只處理「有flags」分支；owned B／sidecar存在但漏flags仍可legacy。

須補：

- 原operation先選E，再辨required branch；flags、新profile或owned residue缺context必critical。
- 四flags完整解析、closed descriptor/full triple及ABS physical root；不能只靠`indexOf`、Boolean及頂層keys。
- 真核operation purpose、actual sessions／baseline等所需range union；目前沒有把own G/B用於session判定，仍只走原`confirmedDualMarketClosure`。
- 所有await後、draft write前lastfresh保留；`--out`及產生的artifact_ref必在合法physical root內，不能生成`../` companion。
- draft已寫而sidecar失敗等partial須明確拒消費／可辨恢復；不能靠下一次`wx`錯誤冒完整transaction。

recording/full、raw provenance、普通股及原資料日期尺不變，readonly helper/schema不改。

### 2．F05：`promote-draft.mjs:52–89`

**尚未證明「checked同pair」。** checker前沒有保存兩份raw；leaf只驗當時的新pair內部一致。checker後換成另一組互相吻合的payload＋sidecar，現比較無法辨識。

修正：

- checker前固定payload＋sidecar原raw pins，真checker驗同pair。
- leaf內重讀兩份exact raw，核own B/fullsource後才promotion。
- companion須完整closed7及nested refs／generations，不以`JSON.stringify`的key順序當ref語義。
- 成功後核final payload／sidecar readback；保payload bytes/hash及其他來源欄不變。
- line86無條件`rename(final,draft)`是blind restore；普通IO失敗也須核本transaction ownership／exact bytes，不能覆掉他人變更；typed source錯不能走business rollback。
- sector-board沿原分工接真checker契約，缺件交原owner，不能由S-A另造替代checker。

### 3．F06：移除ambient globals造成的錯綁

`ACTIVE_CALENDAR_HANDLE/ROOT`未在無flags呼叫時清除，跨次`main()`可沿用舊handle；兩次async呼叫交錯也可能用另一root/E的handle保護本次output。

改為**每次operation自己的lexical context**沿既有phase／transaction參數傳遞，不新增framework。每process真read私有handle；resume使用transaction自己的immutable binding，不以當前ambient PIN收編。

### 4．F06：transaction／recovery不能只包一層leaf

`commitPreparedSnapshot`先publish payload並刪prepared，最後才寫sidecar；但`recoverPreparedCommit`完全不檢companion：

- output已存在可直接回`complete`；
- recover可move／link／unlink後回成功，未完成pair驗證；
- 因此「payload已發布、companion缺失」可在下次被冒為完成。

在既有transaction機制內補prepared pair、own source、checked bytes及各partial狀態；缺companion不得直接成功或無條件補造。

逐列覆蓋prepare、move、hardlink、prepared cleanup、output-existing、orphan/conflict/no-clobber及catch。`mkdir:396/578`、stage creation、snapshot writes／renames等也須依原effect map分類與接線，不能用一次outer guard宣告全部完成。私人stage cleanup與canonical mutation分開採證。

### 5．三phase caller／builder／checker尚未閉合

`runNode`的market collector/checker等child argv未傳context；postclose只讀preclose JSON，未驗其own pair/B。pack draft改名、stage移到finalSources亦須保持相應pair，不可只替最終intake補sidecar。

`lib/editorial-intake.mjs`及`check-editorial-intake.mjs`未改，尚無本票要求的bound接線：

- pure builders承接已驗calendar fact/range，不接JSON authority或新brand。
- checker唯讀核own companion、B/G、actual sessions/fullrefs。
- postclose重驗preclose parent來源；late互斥、15:01及合法sessions保原。
- consumed／已有artifact不能ambient換PIN，partial不能legacy fallback。

### 6．`check-market-pack.mjs`及typed傳遞

現checker沒有驗companion contract或closed nested shape，也缺purpose/range/session與own G的完整關係；無flags可略過bound驗證。補完整required routing及真pair驗證，仍保持checker零寫。

新增context／companion錯誤目前多為普通Error；intake CLI只印message，promote又把checker stderr裁成末六行並統一exit1。須按既有typed契約保實際name/code/critical/cause及child失敗資訊，不能洗成optional、一般business拒絕或再publication。

## 三、必需normal與雙process證據

**正常：**

1. 真collector→真dual-market checker→原promote CLI→canonical pair及readback；不可用舊checker stub。
2. preclose／postclose／late-start各真public caller→實際commit→真checker。
3. prepared-only、move後resume、output-existing cleanup等原路徑真到effect，保no-clobber及legacy assertions。

未授live金融API不等於免正常證明；可用已封合法source-only資料與既有fixture入口。需要V真issuance的部分精確列整合依賴，不手造金融單或companion。

**負例：** 按原五groups展actual phase／resume／catch ports：A持own B/G在leaf外barrier，B另一OS process改bound own ref，A下一實際write／rename／link counter=0；交PID/start、barrier、typed error/cause、callback及target bytes/SHA/inode或missing態。另證checker後pair被替換、partial拒消費及BUSY不搶不刪。較早合法effects不抹除。

## 四、收件邊界

fixture closure缺件可在owned tests補真依賴，不能改stub或assert洗綠；全部靜態缺口修齊後，才由Root在原R1／整合budget具名release。保首次RED；新run首次RED仍停。

原source-before不可回填；須另封真final-before／executed／after／delivered同版及normal/A-B原件。**S-A未接受；K2、92、43rows/90groups、fullK2/C14/CI及fullS2/native/formal全部held。**
