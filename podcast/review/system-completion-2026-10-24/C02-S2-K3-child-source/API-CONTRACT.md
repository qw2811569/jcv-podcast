# K3 child start-guard API contract

`runChild` retains every existing option and result shape. The optional `startGuard(start)` is a synchronous cooperative boundary. `start()` is valid only during the dynamic invocation of the guard and at most once. It synchronously opens the append log, invokes the real detached OS spawn, registers lifecycle listeners, closes the fd, obtains pid/pgid, and completes `onSpawn` bookkeeping. The guard need not return the child.

Before-start guard throws (including `AbortError`) reject with the identical object and create no log or child. Non-functions, declared async functions, missing synchronous starts, returned thenables, reuse, expired thunks, and asynchronous `onSpawn` bookkeeping are rejected with named errors. A violation discovered after a child starts kills only that detached group and awaits group disappearance before rejection; the original thrown error identity is retained. Waiting for exit, timeout, and group disappearance happens after the guard returns.

Without `startGuard`, synchronous log-open/spawn errors remain Promise rejections, asynchronous child errors remain code 127 results, and synchronous `onSpawn` throws retain the legacy kill/code-127 result. No AbortSignal, source-ref, or source-fresh API is introduced.
