# C08 owner-extra historical reservation resume

**狀態：IMPLEMENTED_PENDING_ORIGINAL_PI_REVIEW。** 本次只改 helper 與其 test；原 R1／I1／I2、舊 REJECT 與負證不變，未宣稱 source 採用、D1–D3、canonical、native web 或 formal 完成。

## 修正

- revision context 現在把當時 writing brief exact bytes 與 research／merge base 一起存入 content-addressed blobs；續接與 derived preflight 從 winner 綁定的 immutable blob 讀 brief，不再要求 podcast root 的 current brief 倒退。
- 已有同 raw3 digest reservation 時，先按 reservation packet_id 判斷續接；歷史 packet 可在 current packet 換版後完成。未完成 reservation 的 current packet 仍回 `REJECTED_PACKET_MISMATCH`，完成後回 `STALE_PACKET`；新 reservation 仍只接受 current packet。
- test 以真 child `SIGKILL` 留下 r0，之後追加合法 research、真 build/write/check writing brief 與新 review，再由另一 output 的歷史 packet 完成；並核 winner request、reservation bytes、brief blob、單一 r0、無重買與 current packet 拒絕。

## 實測與證據

- RED historical driver：exit 1；控制成功，晚到合法來源案例 old packet=`STALE_PACKET`、new packet=`REJECTED_PACKET_MISMATCH`、completed=false。完整 streams 在 `RED-historical-resume.*`。
- GREEN 同一原 Pi historical driver：exit 0；兩案例 old packet 都完成，晚到案例的新 current packet 不混入（完成後 `STALE_PACKET`），readback completed=true。完整 streams 在 `GREEN-historical-resume.*`。
- helper test 最終 bytes：30/30 pass，exit 0，Node v22.22.2。完整 streams 在 `GREEN-owned-test-final2.*`。
- `GREEN-owned-test.*` 是第一次修改後的實跑，29/30：舊 B4 對完成 revision 的 cross-packet 狀態預期 `STALE_PACKET`，實際為 `REJECTED_PACKET_MISMATCH`。依舊契約把完成 revision 保持 `STALE_PACKET` 後再跑最終 30/30。
- `GREEN-owned-test-final.*` 是一次背景啟動嘗試；非互動 shell 結束時沒有留下測試 stream／exit，未計為行為結果，原樣保留說明。`GREEN-owned-test-final2.*` 才是最後完整 run。
- 六 pins 見 `pins-before.sha256`／`pins-after.sha256`；四 readonly 檔逐 byte 不變。fixture 只有 `/tmp` 自有 git metadata；無 network、provider、credential、ASR、Notion、VM、npm install、full CI、push、merge 或 deploy。

## 限制與交接

這是一次核准實作，等待原 Pi 一次同點複驗；若該複驗 RED，依 owner 決定停止且 0 further fixes。未跑原 123 author suite、source-freeze 合併 suite或完整 attack driver；舊不可變證據不覆寫，也不借其綠燈宣稱本輪結果。
