# R3：三處P2修正後重簽，不降低驗收標準

讀CHARTER、双R1、雙R2原件、R2與R3差分。只读，不部署／Notion／交易／憑證／再派工。stdout約700–1000繁體中文字，主責保存原件；不強迫ACCEPT。

本r3共10份凍結件＝7份原治理文件／ruling index，再把freeze-review.py、verify-package.py、verify-package.test.py納入同版subject。用../freeze-review.py bundle重算：`0c1b8c6b03e5c6f7dbb54b5c7c3fab43a0840e13bb5124bdde1466774e8ac7c6`。父層10件與r3須相同；r2旧7件SHA可由subject.json重現，不覆寫旧輪。

R2退回全部採納：
1. 16:20完整gate+Notion ready，工程50分鐘、餘量0；16:20–16:30本人準備。16:25才ready為DELAYED_READY，週三曾16:15–16:17真ready時只3–5分鐘，B0/B4實驗不能以15:30假起算；17仍未ready MISS不降R050雙審。独立時鐘不等600秒tick。
2. checker包完整性失敗exit1；SOURCE_DRIFT且包仍完整exit2，列paths轉D0影響評估，只停受影響batch，不重問已定或覆寫舊證據。coverage source新append也drift而非誤算ARTIFACT錯，原行改寫須B0分辨。START-HERE已區分。
3. 全數assert改explicit require/ValueError；真正subprocess普通＋-O，20項unit案例：有效、REVISE/blocker/P2拒絕、subject/artifact/Claude result錯exit1，source變／ruling append exit2。可唯讀跑`PYTHONDONTWRITEBYTECODE=1 python3 ../verify-package.test.py`（只TemporaryDirectory合成包，不碰runtime、不叫模型），須核查result不能只信主責。subject包含test/helper以避免僅文字同版工具卻不同版。
4. 改HISTORY不實歸因：Codex只提receipt projection、不曾主張Artifact真intake；擬新增tests已明標，不說他偽造既有命令。R049/R044限縮仍保留，資料源所有33份須無未處置drift。

source-baseline＋supplement33份與ruling原件可定點讀；共用context主責重驗已revision6/PASS，rev5僅初查時間快照，host/role不變；新版P4驗收不外推P3。MCP若查結構須coverage＋current，不refresh，不用過期graph說無其他入口。UI原生未click、本人真回覆auth／staging／部署／自然驗收未做，不拿P簽收當那些PASS。

審查四題：對方R2與父層closure是否真修；有效R051/R050/R062/非技術端等需求是否沒丟；新對話可在D0有界開發授權下開工而不跳S/C；有無剩餘設計blocker/P2。無則ACCEPT，有則具體REVISE。不能因沒做future runtime tests而否定計畫，但處置契約不足須退回。

stdout前四行（不加fence/粗體）：
SUBJECT_SHA256=<實算>
VERDICT=ACCEPT|REVISE
BLOCKERS=<數>
P2=<數>
後列真核查／對方closure／尚未驗範圍，只代表本方結論。README／MUTUAL／manifest是此輪真正簽收後生成、且必列artifacts驗，不預填他人ACCEPT。
