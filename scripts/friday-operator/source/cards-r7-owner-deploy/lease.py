"""Hold the existing producer flock and a newly owned production marker; never remove an existing lock."""
import fcntl
import os
import pathlib


class DeploymentLease:
    def __init__(self, podcast):
        self.marker = podcast / 'data/.production-tick.lock'
        self.producer = podcast / '.tmp/post-close/producer.lock'
        self.fd = None
        self.marker_fd = None
        self.token = f'{os.getpid()}\n'.encode()
        self.marker_stat = None

    def acquire(self):
        self.fd = os.open(self.producer, os.O_RDONLY | os.O_NOFOLLOW)
        try:
            fcntl.flock(self.fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.producer_stat = os.fstat(self.fd)
            self.marker_fd = os.open(self.marker, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            self.marker_stat = os.fstat(self.marker_fd)
            os.write(self.marker_fd, self.token)
            os.fsync(self.marker_fd)
            self.check()
            return self
        except BaseException:
            if self.marker_fd is not None:
                self.release()
            elif self.fd is not None:
                os.close(self.fd)
                self.fd = None
            raise

    def check(self):
        for path, before in [(self.producer, self.producer_stat), (self.marker, self.marker_stat)]:
            after = path.lstat()
            if path.is_symlink() or (after.st_dev, after.st_ino) != (before.st_dev, before.st_ino):
                raise RuntimeError('deployment lease inode changed')
        if self.marker.read_bytes() != self.token:
            raise RuntimeError('deployment marker changed')

    def release(self):
        try:
            if self.marker_fd is not None:
                self.check()
                # Normal release of exactly our new marker; no stale/existing lock deletion.
                os.unlink(self.marker)
        finally:
            if self.marker_fd is not None:
                os.close(self.marker_fd)
                self.marker_fd = None
            if self.fd is not None:
                os.close(self.fd)
                self.fd = None
