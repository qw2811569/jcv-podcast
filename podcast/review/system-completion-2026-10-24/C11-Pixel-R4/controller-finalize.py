#!/usr/bin/env python3
from pathlib import Path
import hashlib,json,re,subprocess,datetime
O=Path(__file__).resolve().parent;R=O.parents[3]
assert not (O/'evidence-manifest.json').exists(),'final package one-use; do not overwrite'
sha=lambda b:hashlib.sha256(b).hexdigest()
def put(n,d):
 with (O/n).open('x') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def record(p):
 b=p.read_bytes();return {'path':str(p.relative_to(O)),'bytes':len(b),'sha256':sha(b)}
s=json.loads((O/'source-seal.json').read_text());full=json.loads((O/'controller-direct-suite.json').read_text());obs=json.loads((O/'controller-observations-final.json').read_text());native=json.loads((O/'controller-native-verification.json').read_text())
text=(O/'controller-direct-suite.stdout').read_text()
counts={key:int(re.findall(r'^(?:#|ℹ) '+key+r' (\d+)$',text,re.M)[-1]) for key in ['tests','pass','fail','skipped','cancelled']}
assert counts=={'tests':169,'pass':169,'fail':0,'skipped':0,'cancelled':0} and full['exit']==0 and full['source_unchanged']
assert 'Pillow capability: available (10.2.0)' in text and 'Observed current route: rgba_pixels; prior route: ffmpeg_rgba_pixels' in text
for x in s['source']:
 b=(R/x['path']).read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256']
for x in native['paths']:
 b=(R/x['path']).read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256']
protected=json.loads((O/'protected-legacy-before.json').read_text())
for x in protected['files']:
 b=Path(x['path']).read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256'],x['path']
base=s['accepted_base'];root=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
for x in s['source']:
 p=subprocess.run(['git','show',base+':'+x['path']],cwd=R,capture_output=True)
 if p.returncode==0:assert (root/x['path']).read_bytes()==p.stdout
 else:assert not (root/x['path']).exists()
# Original author diff uses seven-character index identities; this repo uses eight.
author=(O/'author/test-only.diff').read_bytes();fresh=subprocess.check_output(['git','diff',s['seed'],'--','podcast/tools/check-card-source-alignment.test.mjs'],cwd=R)
normalize=lambda b:re.sub(rb'^index [0-9a-f]+\.\.[0-9a-f]+',b'index <blob identities independently checked>',b,flags=re.M)
assert normalize(author)==normalize(fresh)
route={'node':'v24.13.1','counts':counts,'exit':0,'normalFfmpegAvailable':True,'normalPythonPillowAvailable':True,'globalDecoderShim':False,'caseLocalFfmpegFfprobeShims':True,'PillowActuallyExercised':True,'currentMethod':'rgba_pixels','priorMethod':'ffmpeg_rgba_pixels','requiredRejection':'跨解碼方式只允許 current portable supported-static PNG','expectedStatus1Preserved':True,'receiptExactAssertionPreservedAndPassed':True,'caseOutsideBytesExact':True,'controllerFullRuns':1,'stdout':record(O/'controller-direct-suite.stdout'),'stderr':record(O/'controller-direct-suite.stderr')}
put('controller-route-verification.json',route)
put('controller-final-integrity.json',{'state':'FROZEN_READY_FOR_ROOT_PI','source4Exact':True,'threeOtherSourcesUnchangedFromR3':True,'testOutsideCallbackExact':True,'native52PostimagesExact':True,'authorOriginals51Exact':True,'originalR3Artifacts421Exact':True,'originalR3Sources4Exact':True,'protectedLegacySnapshotEntries':len(protected['files']),'snapshotCountsMayRepeatSamePath':True,'rootC11PreimagesStillAcceptedBase':True,'newDecoderAbsentFromRoot':True,'authorDiff3250BytesPreserved':True,'authorAndControllerDiffBodiesEqualExceptIndexAbbreviation':True,'authorDiffIndexAbbreviation':7,'controllerIndexAbbreviation':8,'controllerSourceAuthorship':False,'sourceAdopted':False})
package={'schema':'c11-pixel-r4-review-package/v1','state':'READY_FOR_ROOT_SAME_THREAD_PI_SOURCE_REVIEW','candidateRoot':str(R),'evidenceRoot':str(O),'acceptedBase':base,'seed':s['seed'],'startingpoint':'UNACCEPTED_R3_REJECT_T1','nativeTask':s['task_id'],'piThread':'5100e09c-1137-4974-871a-387a868e7cc5','source':s['source'],'changedSourceThisRound':['podcast/tools/check-card-source-alignment.test.mjs'],'changedScope':'single named test callback; outside exact','diffs':s['diffs'],'controllerFullSuite':route,'observations':obs,'authorFullAttempts':[{'name':'008-postchange-full-two-suite','exit':1,'total':169,'pass':168,'fail':1,'skip':0},{'name':'010-corrected-full-two-suite','exit':0,'total':169,'pass':169,'fail':0,'skip':0}],'authorCapability':'PILLOW_NOT_EXERCISED; ffmpeg/ffprobe missing; Python exists, PIL absent','authorRepeatFullRunBeyondRequestedOnce':True,'authorIntermediateFailurePreserved':True,'priorR3ControllerRedPreserved':True,'coverageCountsNotSummedAsUnique':True,'providerNativeStatus':'READY','providerFullDiffRetrievedOnce':True,'sourceDoneGranted':False,'nativeAccepted':False,'stagingAccepted':False,'formalAccepted':False,'fullC11Accepted':False,'legacyR6Accepted':False,'ep64BudgetReopened':False,'newModelsOrPiCalledByController':0,'CIOrVMDispatched':False,'candidateWholeTreeNotEquivalentToCurrentRoot':True,'currentRootC14DeltaNotInCandidateBase':True,'rootC11PreimagesStillExact':True}
put('review-package.json',package)
sourceRows='\n'.join('| `'+x['path']+'` | '+str(x['bytes'])+' | `'+x['sha256']+'` |' for x in s['source'])
report=f'''# C11 Pixel R4：已封件，待原5100 Pi獨立接受

**真 Cloud 單test callback修正已回收；controller唯一完整Node24兩suite169/169、0fail、0skip、exit0，真Pillow路由已跑，13觀測與4正consumer全符合契約。** 目前只交review，沒有Pi接受、root採碼或SOURCE_PIXEL_DECODER_ACCEPTED；fullC11/native/staging/formal皆false。

## Subject與source來源

- Physical candidate：`{R}`；branch `p3/pixel-source-c11-r4-20261024`；seed `{s['seed']}`。
- Accepted base：`{base}`；seed中原R3四檔45468B/SHA `7b90a6b656320487d97533ba21fc83a3244bc972f4c1a5b801ebd0558a8fd0be`是**UNACCEPTED startingpoint**。原R3 REJECT只剩T1，本票不改簽它。
- 唯一native Cloud task：`{s['task_id']}`；ENV `6ad1968ccfd48191988f35f28ba7b8a8`由既有dispatch原件、fresh list核。Shared revision88 PASS；remote seed exact；submit exit0，原CLI streams/exit全在本目錄。
- READY 03:48:20Z後只取一次完整native diff：126744B/SHA `a4129e688657ce0682c8610e873599d8ad8d5379d6c08ef78883ff75c200b20d`；52paths＝1test＋51author原件，逐path native前後Git blob exact。
- Native相對seed test-only diff6322B/SHA `fa860267ecdd05a4901eaa5ef553d1d8b015a93f66f633c69f5d01c5deece6c9`；完整四path對accepted base47232B/SHA `1c6cc697c5011ff3b9765d9b9b38590284c23b2b817f2c022ea9653448105352`。完整四檔不可只取本輪一檔當全交付。
- 作者原test-only.diff3250B/SHA `9bcbaa813b1036b21cd90b4ed3e65475725910ffc7ad2b569a20a6b0b5b93e96`；作者index縮7碼、controller縮8碼，fresh普通diff多2B，只有該行格式差，hunk bodies exact，未改原件或把它當產品反例。

| 完整source path | bytes | SHA256 |
|---|---:|---|
{sourceRows}

## 唯一修正與T1閉合

只變原1935起 `ordinary verify：unsupported palette 經 Pillow 不得取得新跨 method 權限` callback。callback前綴／後綴逐byte相同，三個其它source pins完整相同；未改global fixture、scope helper、skip、合法unsupported同method正例或production。

此case在自己child PATH前置只有ffmpeg/ffprobe回127的兩shim，保留真python3；同env真PIL probe、以同fixture copied CLI／ep44／cwd／30s／NODE_OPTIONS spawn。prior 2x2／16B knownRGBA hash驗證、任填supported_static=true、原expected1與receipt byteexact都保留。Pillow可用分支必match真CLI `record 用 ffmpeg_rgba_pixels／這台是 rgba_pixels`與supported-static拒因；缺Pillow分支必match明示file_bytes_fallback不同family拒，不skip、不假裝像素已驗。

Controller正常ffmpeg與預設PATH python3/PIL10.2.0能力exit0。唯一完整suite原stdout診斷：`Pillow capability: available (10.2.0)`、`Observed current route: rgba_pixels; prior route: ffmpeg_rgba_pixels`。這兩行後有精確實際CLI method/reason assert及receipt exact assert；不是僅相信自填diagnostic字串。global PATH/ffmpeg未關掉，也沒有重跑舊R3套綠。

## 真原件與驗證分帳

| 層次 | 真結果 | 原件／界線 |
|---|---|---|
| Controller完整兩suite唯一輪 | Node24.13.1，03:48:43.010756–03:50:46.233376Z，169tests/169pass/0fail/0skip/exit0 | controller-direct-suite.json/stdout/stderr；stdout16376B/SHA4005fc6b7dbda6da2831d44059d6e89a40017f0709093f91bd0a4646bc8b311f；四source前後exact。Node24是ℹ spec footer，早期只找#的顯示查詢回空，不是產品紅；最終逐footer真核。 |
| 原13觀測fresh | 2helper分類＋11最終consumer全符合，負consumer全exit1/receipt exact | controller-regression.json、diagnostic-results.json與每case原CLI/stdout/stderr/receipt；F1兩入口同opaque RGBA真ffmpeg/Pillow原raw exact，F2 02x2兩拒、F3 malformed terminal兩拒及shape/raw-length/unknown/CRC/pixel五控制仍拒。 |
| 四真正consumer fresh | supported legacy→portable普通/scope兩exit0；合法unsupported same-ffmpeg普通/scope兩exit0 | supported／legacy子目錄各raw與receipts；supported含alpha0隱藏RGB真外部oracle，scope原protected fields/history onlyappend及4→6；ordinary receipt exact。 |
| Cloud作者能力 | Node22.22.2，ffmpeg/ffprobe127、Python存在、PIL import1 | author/raw/001–005；**PILLOW_NOT_EXERCISED**，不拿作者fallback代controller真Pillow。 |
| Cloud中途負件 | 原target6 exit0是缺PIL碰巧fallback；target7 exit1、full8 169/168/1/0skip exit1為新route regex行序錯；同callback修regex後target9與full10 exit0/169綠 | 原12次command/stdout/stderr/exit全部保，author/report如實列；作者多跑了一輪full超過工單的單次要求，明示偏差，不把最後綠抹掉原紅。仍只有一Cloud task，controller只一完整輪。 |
| 原R3／R2參考 | R3唯一Node24 RED169/168/1原樣保；421原件＋四source前後exact，R2參考未動 | protected-legacy-before.json／controller-final-integrity.json；原R3 REJECT不改簽、不把harness setup誤判當新產品反例。 |

169／13／4分開，不相加為186 unique native coverage。診斷module只把原test registration改no-op、固定import.meta.dirname到candidate tools、export原helpers；production/原test assertions未改。F1 opaque合成fixture保原13題目的opaque輸入，其它case沿當版alpha0；所有fixture/模擬review markers均synthetic，不代表真人模型review、正式EP64或real recording。

## 封件、資源與下一步

所有author原件96844B、source四pins與callback邊界、原R3保護及root C11 preimages終局exact。新local WT以no-checkout+sparse建立，包含整個podcast/tools必要closure，初始allocated42311680B，沒有full900MB副本；沒安裝或複製node_modules/browser/model/audio，未刪任何source/原件。這棵base是e498，root後來C14接受delta未硬塞進候選，不能宣稱候選整樹等同current root；四C11 preimages仍fresh相同。

第一次status輪詢在提交約41.5s時即取到PENDING（原status script只限制重複輪詢間隔）；原件保於status-cadence-note。其後真provider輪詢間隔>=120s，過早本機guard不呼provider；沒有空diff請求／重送。READY後一次full diff，無第二task。

Root接著沿**原5100e09c-1137-4974-871a-387a868e7cc5**作一次同版source接受覆核；controller沒有call Pi/Claude/其它模型。若Pi接受，root再只採完整四path delta，保C04/C14/其它accepted source與原件；本工作沒有apply到root、commit source採用或CI/VM/formal操作。Rollback只撤未接受test hunk或四path自有delta，不reset整樹、不回退他人dirty、保所有負件。
'''
with (O/'REPORT.md').open('x') as f:f.write(report)
put('review-package.md.json',{'report':record(O/'REPORT.md'),'package':record(O/'review-package.json'),'allStreamsTerminalBeforeFixed':True,'fixedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()})
files=[]
for p in sorted(O.rglob('*')):
 if p.is_file() and not p.is_symlink() and p.name!='evidence-manifest.json':files.append(record(p))
put('evidence-manifest.json',{'schema':'c11-r4-controller-final-evidence/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'root':str(O),'files':files,'total_bytes':sum(x['bytes'] for x in files),'sourceDoneGranted':False,'sourceAdopted':False})
print(json.dumps({'state':'READY_FOR_ROOT_PI','artifacts':len(files),'artifactBytes':sum(x['bytes'] for x in files),'reportSha256':sha((O/'REPORT.md').read_bytes()),'manifestSha256':sha((O/'evidence-manifest.json').read_bytes()),'counts':counts,'rootPreimagesStillExact':True}))
