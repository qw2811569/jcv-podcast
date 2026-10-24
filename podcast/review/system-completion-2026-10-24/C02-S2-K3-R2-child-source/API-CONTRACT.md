# K3-R2 API contract delta

`runChild` keeps the unguarded API and result shapes unchanged. For guarded starts only, every synchronous `start()` failure is sticky even when the guard catches it.

A failed synchronous log close is checked without crossing an asynchronous boundary. `EBADF` proves closure. A descriptor still matching the owned log's device/inode is handed immediately to one bounded asynchronous close. A descriptor whose identity changed is foreign and is never closed. There is no unbounded retry.

Guarded rejection preserves the exact original error only after the owned log descriptor is closed and the owned child process group is actually gone. Otherwise it rejects `ChildStartCleanupError` with `code === 'CHILD_START_CLEANUP_INCOMPLETE'`, `cause === original`, actual `group_gone`, and `log_fd_closed:false` when applicable. It never converts these failures to exit 127.
