# Cowork VM 唯讀診斷｜2026-09-16

檢查時間：2026-09-16 18:29–18:32 Asia/Taipei。A 修稿由主線同步進行，本檔僅 B。

## 結論

已定位本機直接阻擋：Claude App 升級後需要新版 VM 映像，下載前空間檢查失敗。2026-09-16 18:26:22 日誌明寫「have 13.0 GB, need 16.1 GB」與 ENOSPC；不是憑磁碟 95% 推測。可用空間約少 3.1 GB，但實際釋放目標應高於這個差額，留下載／解壓／其他工作餘裕，不能保證僅清 3.1 GB 就恢復。

未找到可證實的孤兒 VM；因此使用者第 6 項條件尚未成立，沒有 quit／kill App，沒有重啟 Mac、停 VPN 或改遠端服务。PID 39315 chrome-native-host 的父程序是 Google Chrome 39186；Claude Code 95685 的父程序是 VS Code server 94837，85322 的父程序是 script 85320。這些不是可據以殺掉的孤兒 VM。Claude 主程序 7650 的 Helpers 都掛在它之下，PPID=1 的 crashpad handler 也不足以判孤兒。

當輪可用工具沒有 device_bash，未做 Cowork 內 bash 復測，狀態是「根因已定位、VM 恢復未驗證」。

## 精準日誌證據（安全節錄，未包含 token／cookie／提示詞）

來源：/Users/chenkuichen/Library/Logs/Claude/cowork_vm_node.log

```text
2026-09-16 18:26:22 [info] [VM:start] Beginning startup, bundlePath=/Users/chenkuichen/Library/Application Support/Claude/vm_bundles/claudevm.bundle
2026-09-16 18:26:22 [info] [VM:start] Bundle version: 882518393ed4ce89020bd48d99d5daf114999773
2026-09-16 18:26:22 [info] [VM:steps] download_and_sdk_prepare started
2026-09-16 18:26:22 [info] [Bundle:status] rootfs.img version mismatch: have=2a762adfc2eea13eca0d113a2e6452ff00ae3f62, want=882518393ed4ce89020bd48d99d5daf114999773
2026-09-16 18:26:22 [info] [Bundle:status] vmlinuz version mismatch: have=2a762adfc2eea13eca0d113a2e6452ff00ae3f62, want=882518393ed4ce89020bd48d99d5daf114999773
2026-09-16 18:26:22 [info] [Bundle:status] initrd version mismatch: have=2a762adfc2eea13eca0d113a2e6452ff00ae3f62, want=882518393ed4ce89020bd48d99d5daf114999773
2026-09-16 18:26:22 [warn] [downloadVM] Insufficient disk space: have 13.0 GB, need 16.1 GB
2026-09-16 18:26:22 [error] [VM:start] Startup failed: O0n [VMDownloadError]: Insufficient disk space for Cowork VM install
  code: 'ENOSPC'
2026-09-16 18:26:22 [warn] [VM:start] Startup failed: disk full (ENOSPC). Leaving VM offline.
2026-09-16 18:26:22 [info] Dispatching startup error: VM_DISK_SPACE_INSUFFICIENT
```

main.log 另有 16:34:24、16:34:56、17:09:26、17:21:35、17:21:51、18:21:24、18:21:27、18:26:22 的 remote-bash VM_DISK_SPACE_INSUFFICIENT；故本機記錄可追到 16:34，早於轉述的 17:29 起點。05:17:12 記錄 stealth-update，但不把時間相近直接當作全部因果；真正失敗機制以上述版本不符與空間檢查證明。

vm-support-probe.json 唯讀值：
```json
{"key":"2.110.0|25.6.0|arm64","hardwareKey":"25.6.0|arm64","virtSupport":"supported"}
```
此為 App 現存探測快取，不能取代實際 VM 啟動成功證據。

## 官方規格核對

[Claude Desktop 安裝說明](https://support.claude.com/en/articles/10065433-install-claude-desktop) 列 macOS 11 以上；本機 26.6.2、arm64，App 2.110.0。符合公布的基本 OS 門檻，不代表已證明此 App/OS 組合無 bug。

[官方架構 FAQ](https://support.claude.com/en/articles/14479288-claude-cowork-architecture-overview) 說明本機 session 的檔案及 web 工具與 VM shell 分離；VM 無法啟動時 shell 可回 workspace unavailable，檔案／web 仍可用。與這次現象一致。

## 指令與原始安全輸出

全部 exit 0。程序用 ps -axo pid,ppid,etime,comm 取代 ps aux 的完整 argv，保留程序關係與存活時間，避免把其他 agent 的提示詞或憑證參數印出。目錄只列 metadata，未讀 Cookies、tokens、config 內容。

依序指令：
```sh
df -h /
df -h /Users/chenkuichen
ps -axo pid,ppid,etime,comm | grep -i -E 'Claude|vz|virtio|krun|vmnet|DeskIn|remoting_host|Sunlogin|Tailscale' | grep -v grep
ls -lt /Users/chenkuichen/Library/Logs/ | head -20
ls -lt /Users/chenkuichen/Library/Logs/Claude/ | head -20
ls -la /Users/chenkuichen/Library/Application\\ Support/Claude*/ 2>/dev/null
sw_vers
/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' /Applications/Claude.app/Contents/Info.plist
uname -m
```

```text
Filesystem        Size    Used   Avail Capacity iused ifree %iused  Mounted on
/dev/disk3s1s1   228Gi    12Gi    12Gi    50%    459k  127M    0%   /
Filesystem      Size    Used   Avail Capacity iused ifree %iused  Mounted on
/dev/disk3s5   228Gi   193Gi    12Gi    95%    2.1M  127M    2%   /System/Volumes/Data
  294     1 04-22:48:45 Core Audio Driver (DeskInAudioDriver.driver)
  309     1 04-22:48:44 /Applications/DeskIn.app/Contents/MacOS/DeskIn_Service
  427     1 04-22:48:42 /Applications/DeskIn.app/Contents/MacOS/DeskIn
  452     1 04-22:48:41 /Applications/Tailscale.app/Contents/MacOS/Tailscale
  602     1 04-22:48:37 /Library/SystemExtensions/2F78E0D0-59E4-47EC-AEE2-B425447B6A9C/io.tailscale.ipn.macsys.network-extension.systemextension/Contents/MacOS/io.tailscale.ipn.macsys.network-extension
 1582     1 04-22:48:27 /Applications/DeskIn.app/Contents/MacOS/DeskIn_Session_Proxy
 5473     1 04-22:47:46 /Applications/Tailscale.app/Contents/MacOS/tailscale
 7650     1    01:10:21 /Applications/Claude.app/Contents/MacOS/Claude
 7654     1    01:10:20 /Applications/Claude.app/Contents/Frameworks/Electron Framework.framework/Helpers/chrome_crashpad_handler
 7655  7650    01:10:20 /Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper
 7657  7650    01:10:20 /Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper
 7679  7650    01:10:19 /Applications/Claude.app/Contents/Frameworks/Claude Helper (Renderer).app/Contents/MacOS/Claude Helper (Renderer)
 7757  7650    01:10:19 /Applications/Claude.app/Contents/Frameworks/Claude Helper (Renderer).app/Contents/MacOS/Claude Helper (Renderer)
 8286  7650    01:10:17 /Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper
 8287  7650    01:10:17 /Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper
18194 18192       00:15 claude
39315 39186    02:34:17 /Applications/Claude.app/Contents/Helpers/chrome-native-host
93037  1582    01:22:59 /Applications/DeskIn.app/Contents/Helpers/DeskIn_Session
95685 94837 01-18:24:38 /Users/chenkuichen/.vscode-server/extensions/anthropic.claude-code-2.1.268-darwin-arm64/resources/native-binary/claude
85322 85320    03:38:46 claude
total 8496
-rw-r--r--@   1 chenkuichen  staff            1658045 Sep 16 18:23 PhotosSearch.aapbz
drwxrwx---@  39 chenkuichen  _analyticsusers     1248 Sep 16 16:21 DiagnosticReports
drwxr-xr-x@   6 chenkuichen  staff                192 Sep 15 18:30 jiucai-podcast
drwxr-xr-x    2 chenkuichen  staff                 64 Sep 14 16:28 Assistant
drwx------    3 chenkuichen  staff                 96 Sep 11 19:43 DeskIn
drwx------   14 chenkuichen  staff                448 Sep 11 12:56 Notion
drwx------@  16 chenkuichen  staff                512 Sep  5 05:32 Claude
-rw-r--r--@   1 chenkuichen  staff             100811 Sep  5 02:29 PhotosUpgrade.aapbz
drwxr-xr-x    2 chenkuichen  staff                 64 Aug 20 19:42 Homebrew
drwxr-xr-x    3 chenkuichen  staff                 96 Aug  3 12:18 com.openai.codex
-rw-r--r--    1 chenkuichen  staff             143549 Aug  3 11:48 AtlasUpdateHelper.log
drwx------    4 chenkuichen  staff                128 Mar 20 14:35 Canva
drwx------@   3 chenkuichen  staff                 96 Mar  4  2026 Shure
drwxr-xr-x    2 chenkuichen  staff                 64 Feb  9  2026 PrivacyPreservingMeasurement
drwxr-xr-x    4 chenkuichen  staff                128 Jan 13  2026 CrashReporter
drwxr-xr-x    2 chenkuichen  staff                 64 Jan  8  2026 xlog_logitech
-rw-r--r--    1 chenkuichen  staff               8448 Nov 21  2025 DiscRecording.log
-rw-r--r--    1 chenkuichen  staff              48563 Oct 22  2025 fsck_hfs.log
drwxr-xr-x   18 chenkuichen  staff                576 Sep 12  2025 Adobe
total 67952
-rw-------  1 chenkuichen  staff   7837984 Sep 16 18:31 main.log
-rw-------@ 1 chenkuichen  staff    543348 Sep 16 18:26 cowork_vm_node.log
-rw-r--r--@ 1 chenkuichen  staff     53642 Sep 16 18:24 swift.log
-rw-------@ 1 chenkuichen  staff    778969 Sep 16 17:21 claude.ai-web.log
-rw-------@ 1 chenkuichen  staff     13309 Sep 16 17:21 ssh.log
-rw-r--r--@ 1 chenkuichen  staff     48282 Sep 16 15:57 chrome-native-host.log
-rw-r--r--@ 1 chenkuichen  staff    428110 Sep 16 05:17 cowork_vm_swift.log
-rw-r--r--@ 1 chenkuichen  staff   2994853 Sep 16 05:17 coworkd.log
-rw-r--r--@ 1 chenkuichen  staff       546 Sep 14 10:38 vzgvisor.log
-rw-------@ 1 chenkuichen  staff  10486346 Sep  5 05:32 main1.log
-rw-------@ 1 chenkuichen  staff     62222 Sep  2 02:20 unknown-window.log
-rw-------  1 chenkuichen  staff         0 Aug 19 16:09 main-window.log
-rw-------  1 chenkuichen  staff         0 Aug 19 16:09 mcp.log
-rw-------@ 1 chenkuichen  staff  10486119 May 18 00:15 main2.log
/Users/chenkuichen/Library/Application Support/Claude-3p/:
total 8
drwx------@   3 chenkuichen  staff    96 Apr 16 15:08 .
drwx------+ 185 chenkuichen  staff  5920 Aug 25 19:18 ..
-rw-------@   1 chenkuichen  staff    56 Apr 16 15:08 claude_desktop_config.json

/Users/chenkuichen/Library/Application Support/Claude/:
total 1256
drwx------@  53 chenkuichen  staff    1696 Sep 16 18:28 .
drwx------+ 185 chenkuichen  staff    5920 Aug 25 19:18 ..
drwx------    4 chenkuichen  staff     128 Aug 19 14:23 Cache
drwx------    5 chenkuichen  staff     160 Aug 19 16:09 Code Cache
-rw-------@   1 chenkuichen  staff   36864 Sep 16 18:30 Cookies
-rw-------@   1 chenkuichen  staff       0 Sep 16 18:30 Cookies-journal
drwx------@   7 chenkuichen  staff     224 Feb 24  2026 Crashpad
-rw-------@   1 chenkuichen  staff   36864 Sep 16 17:20 DIPS
-rw-------    1 chenkuichen  staff   16512 Sep 16 18:23 DIPS-wal
drwx------@   7 chenkuichen  staff     224 Feb 24  2026 DawnGraphiteCache
drwx------@   7 chenkuichen  staff     224 Feb 24  2026 DawnWebGPUCache
drwx------@   7 chenkuichen  staff     224 Feb 24  2026 GPUCache
drwx------@   4 chenkuichen  staff     128 Sep  3 06:32 IndexedDB
-rw-------    1 chenkuichen  staff  126976 Aug 19 15:13 InterestGroups
-rw-------@   1 chenkuichen  staff      57 Apr 28 06:59 Local State
drwx------@   3 chenkuichen  staff      96 Feb 24  2026 Local Storage
-rw-------    1 chenkuichen  staff    8850 Sep 16 18:28 Network Persistent State
drwx------@   5 chenkuichen  staff     160 Aug 28 16:05 Partitions
-rw-------    1 chenkuichen  staff     306 Sep 16 17:21 Preferences
drwx------@  11 chenkuichen  staff     352 Sep 16 17:21 Session Storage
drwx------@   5 chenkuichen  staff     160 Feb 24  2026 Shared Dictionary
-rw-------@   1 chenkuichen  staff    4096 Feb 24  2026 SharedStorage
-rw-------    1 chenkuichen  staff    5189 Sep 16 18:21 TransportSecurity
-rw-------@   1 chenkuichen  staff   36864 Feb 24  2026 Trust Tokens
-rw-------@   1 chenkuichen  staff       0 Feb 24  2026 Trust Tokens-journal
drwx------@   4 chenkuichen  staff     128 Mar 17  2026 VideoDecodeStats
drwx------@   5 chenkuichen  staff     160 Sep  9 05:04 WebStorage
-rw-------    1 chenkuichen  staff     148 Sep 16 17:21 ant-device-registry.json
-rw-r--r--@   1 chenkuichen  staff      48 Feb 24  2026 ant-did
drwx------@   3 chenkuichen  staff      96 Sep 16 17:21 blob_storage
-rw-------@   1 chenkuichen  staff     478 May 22 02:56 bridge-state.json
-rw-------@   1 chenkuichen  staff      66 Apr 24 22:57 buddy-tokens.json
-rw-------    1 chenkuichen  staff  194603 Sep 16 17:21 ca-bundle.pem
-rw-------    1 chenkuichen  staff    5434 Aug 28 16:07 chrome-import-sites.json
drwxr-xr-x@   3 chenkuichen  staff      96 Sep 16 05:17 claude-code
drwx------    3 chenkuichen  staff      96 Aug 19 16:09 claude-code-sessions
drwxr-xr-x@   4 chenkuichen  staff     128 Sep 16 05:17 claude-code-vm
-rw-------    1 chenkuichen  staff    2749 Sep 16 17:21 claude_desktop_config.json
-rw-------    1 chenkuichen  staff   11410 Sep 16 17:21 config.json
-rw-------    1 chenkuichen  staff      61 Aug 28 13:57 cowork-enabled-cli-ops.json
-rw-------    1 chenkuichen  staff   32768 Sep  9 03:37 declarative_performance_observer.db
-rw-------    1 chenkuichen  staff       0 Sep  9 03:37 declarative_performance_observer.db-journal
-rw-------    1 chenkuichen  staff     551 Sep 16 17:21 extensions-blocklist.json
-rw-------@   1 chenkuichen  staff   39299 Sep 16 18:21 fcache
-rw-------    1 chenkuichen  staff     113 Sep 16 18:21 git-worktrees.json
drwxr-xr-x@   5 chenkuichen  staff     160 Aug 19 16:08 local-agent-mode-sessions
-rw-------    1 chenkuichen  staff   18840 Sep 16 17:17 plan-usage-history.json
drwxr-xr-x@   5 chenkuichen  staff     160 Sep 16 17:21 sentry
drwx------@   8 chenkuichen  staff     256 Mar 17  2026 shared_proto_db
drwx------    3 chenkuichen  staff      96 Sep 16 05:17 spaces-present
-rw-------    1 chenkuichen  staff      85 Sep 16 05:17 vm-support-probe.json
drwxr-xr-x@   4 chenkuichen  staff     128 Mar 31 07:14 vm_bundles
-rw-------    1 chenkuichen  staff     196 Sep 11 15:25 window-state.json
ProductName:		macOS
ProductVersion:		26.6.2
BuildVersion:		25G83
2.110.0
arm64

```

## 修復停點與保護範圍

1. 根因修復方向是釋放足夠磁碟空间後重試 VM；重開 App 不會增加容量。
2. 本輪未刪檔。不得用刪除 Claude/vm_bundles 或整個 Application Support 作為快捷修復，那裡可能保有 session 磁碟。
3. 若要清理，先盤點可重建且不在使用中的專案暫存／cache，逐一核對 exact path；移到同磁碟垃圾桶不一定立刻釋放可用空間。
4. 最終恢復需 Cowork device_bash 真正成功，以及日誌新版映像安裝／VM 啟動成功，不能用磁碟變多或 App 能開代替。
5. DeskIn 與 Tailscale 在運作；目前未確認使用者究竟透過何者接入，兩者均不動。

