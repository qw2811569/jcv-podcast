#!/usr/bin/env python3
"""JP-106 reference model for legacy deploy-entry exclusion. FIXTURE ONLY, NOT A DEPLOY TOOL.

It encodes the candidate contracts from docs/reviews/jp106-legacy-controller-exclusion.md so they can be checked
offline against isolated fixtures:
  * GlobalDeployLock   - one host-wide deploy lock every retained write entry must take before its first write.
  * Fence              - global lock plus every known legacy lock, held across archive, switch-over and rollback.
  * verify_retirement  - preservation, attested copy inventory and restore evidence for one retired entry.
  * classify           - turns an evidence inventory into GO / NO-GO with the exact missing items.

I/O boundary (one layer, no side paths, descriptor-relative): every file-system access of this module goes through
`Box`. Box finds and opens the fixture root in ONE descriptor walk from '/' (openat O_DIRECTORY|O_NOFOLLOW per
component, marker checked through each opened descriptor, the one carrying it kept as the root descriptor, nested
markers refused) and reaches every path below it with openat(..., O_NOFOLLOW) one component at a time, so no link anywhere on a
path is followed and nothing is re-resolved after a check. Content opens must give ONE regular file with a single link;
mode changes are fchmod on directory descriptors only; temp files are O_EXCL; walks are os.fwalk without following
links, entries acted on through the walk's directory descriptor; trees are copied through these same calls.
One fixture root = one registry (<root>/registry.json) = one backups directory (<root>/deploy-backups) = one lock and
one operation record.
Fixture identity is the opened root descriptor (marker inside it, no marker above it through '..', (dev, ino)); one
flow shares one Box. Work writes stay in the holder's own entry directory, auxiliary output under <root>/aux, control
files (registry, trust anchor, lock, operation record, retirement receipts) are written only by the lock holder's
operation itself.

Normal flow (one path for every caller): the current registry lives at <fixture root>/registry.json and is read only
after the global lock is taken; it must be attested by the owner (trust anchor, by digest); the running entry file is
then checked against it. A switch-over writes the next (pre-attested) registry there and verifies it with the very same
load_current_registry() + check_identity() the next job uses. The only other reader is _fdinfo(), which reads the kernel's
/proc/self/fdinfo for lock ownership. test_45 parses this file and fails if any other function performs file I/O.

Trust anchor: owner attestations are looked up by content digest under <fixture root>/trusted/, never at a location
named by the registry or the record being attested. The anchor directory and files must be non-symlinks, not group- or
other-writable, owned by the trusted uid (production: root; the fixture can only use its own uid, see design §8).
Nothing here reads credentials.
"""
import sys
sys.dont_write_bytecode = True
import argparse, fcntl, hashlib, json, os, pathlib, re, stat, time

P = pathlib.Path
FIXTURE_MARKER = '.jp106-fixture'
TRUST_DIR = 'trusted'
LOCK_NAME = '.jcv-deploy-global.lock'
# One fixture root = one current registry = one backups directory = one lock and one operation record.
BACKUPS_NAME = 'deploy-backups'
# Job auxiliary output (event log, ready file) lives only under <root>/aux, apart from every control file.
AUX_DIR = 'aux'
# Retirement success receipt, a control file written by retire_under_fence inside its operation (never by a job).
RECEIPT = '.retired-%s.json'
# Append-only completion history of lock-holder operations (control file): every operation record is also appended
# here, so a later switch can find the DONE line of the exact retirement operation that wrote a receipt.
HISTORY = '.jcv-deploy-history.jsonl'
# Host-level operation record: the first write of every lock holder, the last write before release.
OPERATION = '.jcv-deploy-operation.json'
# States after which nothing is still in flight. DRAINED / ROLLBACK_FAILED / INSTALLING / STARTED are not.
TERMINAL = frozenset({'DEPLOYED_VERIFIED', 'ROLLED_BACK', 'RESUMED_UNCHANGED', 'DONE'})
NAME_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]*\Z')
CLASSES = ('RETAINED_GLOBAL_LOCK', 'RETIRED', 'KEPT_ARTIFACT', 'LEGACY_PENDING_RETIREMENT')
HEX64 = re.compile(r'[0-9a-f]{64}\Z')


class Refused(RuntimeError):
    """Raised before the refused write. args[0] is a stable code."""


def need(ok, code):
    if not ok:
        raise Refused(code)


def plain_name(name, code):
    need(isinstance(name, str) and NAME_RE.match(name) is not None, code + ' ' + repr(name))
    return name


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()


def err(e):
    return e.args[0] if isinstance(e, Refused) else type(e).__name__


# ---------------------------------------------------------------- the only I/O layer

class Box:
    """All file I/O of the model, descriptor-relative. The fixture root is opened once (O_DIRECTORY|O_NOFOLLOW) and its
    marker checked through that descriptor; every later path is split lexically into components below the root and
    reached with openat(..., O_NOFOLLOW) one directory at a time from the root descriptor, so no symlink anywhere in the
    path is ever followed and nothing is re-resolved after a check. The final object is acted on through the parent
    directory descriptor (or its own descriptor): content opens must give ONE regular file with a single link, mode
    changes go through fchmod on a directory descriptor, walks use os.fwalk without following links."""

    def __init__(self, anchor, trusted_uid=None):
        self.trusted_uid = os.geteuid() if trusted_uid is None else trusted_uid
        self.root, fd = self._locate(anchor)  # self.root is only the NAME used for lexical paths
        try:
            self._verify_root(fd)
        except BaseException:
            os.close(fd)
            raise
        self.root_fd = fd
        st = os.fstat(fd)
        self.identity = (st.st_dev, st.st_ino)

    @staticmethod
    def _locate(anchor):
        """ONE descriptor walk: open '/' and each component of the anchor path with openat(O_DIRECTORY|O_NOFOLLOW);
        at every opened directory check the marker through THAT descriptor; the directory carrying the marker is kept
        as the root descriptor itself (dup of the very fd the marker was found in). No path is looked up twice, no
        link on the way is followed, a second marker on the chain is a nested fixture."""
        p = P(os.path.abspath(anchor))
        cur = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
        root = root_path = None
        here = P('/')
        try:
            for name in ('',) + p.parts[1:]:
                if name:
                    try:
                        nxt = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=cur)
                    except (FileNotFoundError, NotADirectoryError):
                        st = None
                        try:
                            st = os.stat(name, dir_fd=cur, follow_symlinks=False)
                        except FileNotFoundError:
                            pass
                        need(st is None or not stat.S_ISLNK(st.st_mode), 'NOT_A_FIXTURE link on path ' + str(here / name))
                        break  # anchor (or its tail) is a file or does not exist yet
                    except OSError:
                        raise Refused('NOT_A_FIXTURE link on path ' + str(here / name))
                    os.close(cur)
                    cur, here = nxt, here / name
                try:
                    ms = os.stat(FIXTURE_MARKER, dir_fd=cur, follow_symlinks=False)
                except FileNotFoundError:
                    continue
                if not stat.S_ISREG(ms.st_mode):
                    continue
                need(root is None, 'NESTED_FIXTURE ' + str(here))
                root, root_path = os.dup(cur), here
            need(root is not None, 'NOT_A_FIXTURE ' + str(p))
            return root_path, root
        except BaseException:
            if root is not None:
                os.close(root)
            raise
        finally:
            os.close(cur)

    @staticmethod
    def _verify_root(fd):
        """Fixture identity from the opened root itself: the marker is a regular file inside THIS directory, and no
        ancestor reached through '..' from this descriptor carries a marker (no nesting), up to the filesystem root."""
        try:
            st = os.stat(FIXTURE_MARKER, dir_fd=fd, follow_symlinks=False)
        except OSError:
            raise Refused('NOT_A_FIXTURE opened root has no marker')
        need(stat.S_ISREG(st.st_mode), 'NOT_A_FIXTURE opened root marker type')
        cur = os.open('..', os.O_RDONLY | os.O_DIRECTORY, dir_fd=fd)
        prev = os.fstat(fd)
        try:
            while True:
                here = os.fstat(cur)
                if (here.st_dev, here.st_ino) == (prev.st_dev, prev.st_ino):
                    return  # '/' reached
                try:
                    os.stat(FIXTURE_MARKER, dir_fd=cur, follow_symlinks=False)
                    raise Refused('NESTED_FIXTURE above opened root')
                except FileNotFoundError:
                    pass
                nxt = os.open('..', os.O_RDONLY | os.O_DIRECTORY, dir_fd=cur)
                os.close(cur)
                cur, prev = nxt, here
        finally:
            os.close(cur)

    def same(self, other):
        return isinstance(other, Box) and other.identity == self.identity and other.root == self.root

    def __del__(self):
        fd = getattr(self, 'root_fd', None)
        if fd is not None:
            os.close(fd)
            self.root_fd = None

    # -- path handling: lexical only, never resolved after the root
    def at(self, path):
        p = P(os.path.abspath(path))
        need(p == self.root or self.root in p.parents, 'NOT_A_FIXTURE ' + str(p))
        return p

    def parts(self, path):
        return self.at(path).relative_to(self.root).parts

    def within(self, base, path):
        b, q = self.at(base), self.at(path)
        need(q == b or b in q.parents, 'PATH_ESCAPES ' + str(path))
        return q

    def _dir(self, parts):
        """Descriptor of the directory reached by `parts` from the root, never following a link."""
        fd = os.dup(self.root_fd)
        try:
            for name in parts:
                nxt = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
                os.close(fd)
                fd = nxt
        except BaseException:
            os.close(fd)
            raise
        return fd

    def _parent(self, path):
        parts = self.parts(path)
        need(len(parts) > 0, 'ROOT_NOT_A_TARGET')
        return self._dir(parts[:-1]), parts[-1]

    # -- metadata
    def lstat(self, path):
        parts = self.parts(path)
        if not parts:
            return os.fstat(self.root_fd)
        pfd, name = self._parent(path)
        try:
            return os.stat(name, dir_fd=pfd, follow_symlinks=False)
        finally:
            os.close(pfd)

    def lexists(self, path):
        """False only when the object is certainly absent; a link or non-directory on the way counts as present
        (every caller treats presence as the stricter outcome)."""
        try:
            self.lstat(path)
            return True
        except FileNotFoundError:
            return False
        except OSError:
            return True

    def is_dir(self, path):
        try:
            return stat.S_ISDIR(self.lstat(path).st_mode)
        except OSError:
            return False

    def is_link(self, path):
        try:
            return stat.S_ISLNK(self.lstat(path).st_mode)
        except OSError:
            return False

    # -- content
    @staticmethod
    def _checked(fd, code):
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
            os.close(fd)
            raise Refused(code + (' LINKED' if stat.S_ISREG(st.st_mode) else ' TYPE'))
        return fd

    def _open_at(self, dfd, name, flags, code, perm=0o600):
        try:
            fd = os.open(name, flags | os.O_NOFOLLOW, perm, dir_fd=dfd)
        except OSError:
            raise Refused(code)
        return self._checked(fd, code)

    def _open(self, path, flags, code, perm=0o600):
        try:
            pfd, name = self._parent(path)
        except OSError:
            raise Refused(code)
        try:
            return self._open_at(pfd, name, flags, code, perm)
        finally:
            os.close(pfd)

    @staticmethod
    def _slurp(fd):
        try:
            chunks = []
            while True:
                b = os.read(fd, 1 << 20)
                if not b:
                    return b''.join(chunks)
                chunks.append(b)
        finally:
            os.close(fd)

    def read(self, path, code='READ_REFUSED'):
        return self._slurp(self._open(path, os.O_RDONLY, code))

    def read_at(self, dfd, name, code='READ_REFUSED'):
        return self._slurp(self._open_at(dfd, name, os.O_RDONLY, code))

    def sha256(self, path, code='READ_REFUSED'):
        return hashlib.sha256(self.read(path, code)).hexdigest()

    def lstat_at(self, dfd, name):
        return os.stat(name, dir_fd=dfd, follow_symlinks=False)

    def readlink_at(self, dfd, name):
        return os.readlink(name, dir_fd=dfd)

    def listdir(self, path):
        fd = self._dir(self.parts(path))
        try:
            return os.listdir(fd)
        finally:
            os.close(fd)

    @staticmethod
    def _write_all(fd, raw):
        """Write every byte or raise: a short write is continued, a zero-length write is an error."""
        view = memoryview(raw)
        while view:
            n = os.write(fd, view)
            if n <= 0:
                raise OSError(5, 'short write')
            view = view[n:]

    def write_new(self, path, raw, mode=0o600, on_identity=None):
        """Atomic replace through a temp file created O_EXCL|O_NOFOLLOW in the same directory descriptor:
        complete write, fsync, replace, fsync of the directory. `on_identity` receives the (dev, ino) of the temp file
        right after it is created - the same inode that becomes the published file - so a caller can later remove
        exactly its own product. On any failure the temp file is removed here if it is still that inode; if even that
        fails the caller still knows the identity. Returns the published identity."""
        pfd, name = self._parent(path)
        try:
            tmp = '.' + name + '.tmp'
            try:
                fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=pfd)
            except FileExistsError:
                raise Refused('TMP_EXISTS ' + tmp)
            st = os.fstat(fd)
            ident = (st.st_dev, st.st_ino)
            if on_identity is not None:
                on_identity(ident)
            published = False
            try:
                try:
                    os.fchmod(fd, mode)
                    self._write_all(fd, raw)
                    os.fsync(fd)
                finally:
                    os.close(fd)
                os.replace(tmp, name, src_dir_fd=pfd, dst_dir_fd=pfd)
                published = True
                os.fsync(pfd)
            except BaseException:
                if not published:
                    try:
                        cur = os.stat(tmp, dir_fd=pfd, follow_symlinks=False)
                        if (cur.st_dev, cur.st_ino) == ident:
                            os.unlink(tmp, dir_fd=pfd)
                    except OSError:
                        pass  # left for the caller, which knows `ident`
                raise
            return ident
        finally:
            os.close(pfd)

    def append(self, path, raw, durable=False):
        """Append the whole record (no short write). durable=True (control history, single writer under the lock):
        fsync, then read back the tail - the file must end with exactly these bytes, otherwise raise, so nothing that
        depends on this record is published after a failed or short append."""
        fd = self._open(path, os.O_RDWR | os.O_CREAT | os.O_APPEND, 'HARNESS_PATH ' + P(path).name)
        try:
            if not durable:
                self._write_all(fd, raw)
                return
            before = os.fstat(fd).st_size
            try:
                self._write_all(fd, raw)
                os.fsync(fd)
                end = os.lseek(fd, 0, os.SEEK_END)
                need(end == before + len(raw) and os.pread(fd, len(raw), before) == raw,
                     'APPEND_NOT_DURABLE ' + P(path).name)
            except BaseException:
                # Only this record's own bytes are cut back (single writer under the lock): the history stays a
                # sequence of complete lines and the failure is raised before anything depending on it is published.
                try:
                    os.ftruncate(fd, before)
                    os.fsync(fd)
                except OSError:
                    pass  # history then ends without a newline: read_history() refuses it (fail closed)
                raise
        finally:
            os.close(fd)

    def create(self, path, raw):
        fd = self._open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 'HARNESS_PATH ' + P(path).name)
        try:
            self._write_all(fd, raw)
        finally:
            os.close(fd)

    def mkdir(self, path, mode=0o700):
        pfd, name = self._parent(path)
        try:
            os.mkdir(name, mode, dir_fd=pfd)
        finally:
            os.close(pfd)

    def symlink(self, target, path):
        pfd, name = self._parent(path)
        try:
            os.symlink(target, name, dir_fd=pfd)
        finally:
            os.close(pfd)

    def rename(self, src, dst):
        sfd, sname = self._parent(src)
        try:
            dfd, dname = self._parent(dst)
            try:
                os.rename(sname, dname, src_dir_fd=sfd, dst_dir_fd=dfd)
            finally:
                os.close(dfd)
        finally:
            os.close(sfd)

    def chmod(self, path, mode):
        """Directories only, through their own descriptor (fchmod): no link followed, no shared inode possible."""
        try:
            fd = self._dir(self.parts(path))
        except OSError:
            raise Refused('CHMOD_NOT_A_DIRECTORY ' + str(path))
        try:
            os.fchmod(fd, mode)
        finally:
            os.close(fd)

    def open_lock(self, path, create=False, code='LOCK_UNAVAILABLE'):
        return self._open(path, os.O_RDONLY | (os.O_CREAT if create else 0), code, 0o644)

    def walk(self, top, skip=None, errors=None):
        """os.fwalk from a real directory (a link start is an error), never following links. Yields
        (dirpath, dirnames, filenames, dir_fd); act on entries only through dir_fd (lstat_at / read_at / readlink_at)."""
        errors = errors if errors is not None else []
        t = self.at(top)
        try:
            st = self.lstat(t)
        except OSError as e:
            errors.append(e)
            return
        if not stat.S_ISDIR(st.st_mode):
            errors.append(OSError('not a real directory: ' + str(t)))
            return
        if t == self.root:
            base_fd, name, base = os.dup(self.root_fd), '.', self.root
        else:
            base_fd, name = self._parent(t)
            base = t.parent
        try:
            def sink(e):  # fwalk reports names relative to base_fd: record the fixture path
                errors.append(OSError(e.errno, e.strerror, os.path.normpath(str(base / e.filename)))
                              if isinstance(e.filename, str) else e)
            for dirpath, dirnames, filenames, dfd in os.fwalk(name, follow_symlinks=False, onerror=sink,
                                                              dir_fd=base_fd):
                d = P(os.path.normpath(base / dirpath))
                if skip is not None and (d == skip or skip in d.parents):
                    dirnames[:] = []
                    continue
                for sub in list(dirnames):  # an unlistable subdirectory is recorded with its full fixture path here
                    try:
                        os.close(os.open(sub, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=dfd))
                    except OSError as e:
                        errors.append(OSError(e.errno, e.strerror, str(d / sub)))
                        dirnames.remove(sub)
                dirnames.sort()
                yield d, list(dirnames), sorted(filenames), dfd
        finally:
            os.close(base_fd)

    def identity_of(self, path):
        st = self.lstat(path)
        return (st.st_dev, st.st_ino)

    def unlink(self, path, expect):
        """Remove one regular file only if it is still the inode `expect` (the one this operation wrote)."""
        pfd, name = self._parent(path)
        try:
            st = os.stat(name, dir_fd=pfd, follow_symlinks=False)
            need(stat.S_ISREG(st.st_mode) and (st.st_dev, st.st_ino) == expect, 'UNLINK_NOT_OWNED ' + str(path))
            os.unlink(name, dir_fd=pfd)
        finally:
            os.close(pfd)

    def rmtree(self, path, expect):
        """Remove a tree this operation created: the directory is opened (O_DIRECTORY|O_NOFOLLOW) from its parent
        descriptor and must BE the inode `expect`; everything below is removed through that very descriptor (os.fwalk
        on '.', no link followed, links unlinked); finally the name is removed only if it still names `expect`."""
        t = self.at(path)
        pfd, name = self._parent(t)
        try:
            dfd0 = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=pfd)
            try:
                st = os.fstat(dfd0)
                need((st.st_dev, st.st_ino) == expect, 'RMTREE_NOT_OWNED ' + str(t))
                for _, dirnames, filenames, dfd in os.fwalk('.', topdown=False, follow_symlinks=False, dir_fd=dfd0):
                    for n in filenames:
                        os.unlink(n, dir_fd=dfd)
                    for n in dirnames:
                        if stat.S_ISLNK(os.stat(n, dir_fd=dfd, follow_symlinks=False).st_mode):
                            os.unlink(n, dir_fd=dfd)
                        else:
                            os.rmdir(n, dir_fd=dfd)
            finally:
                os.close(dfd0)
            cur = os.stat(name, dir_fd=pfd, follow_symlinks=False)
            need((cur.st_dev, cur.st_ino) == expect, 'RMTREE_NOT_OWNED ' + str(t))
            os.rmdir(name, dir_fd=pfd)
        finally:
            os.close(pfd)

    def copytree(self, src, dst, errors, created=None):
        """Copy through this Box only (descriptor-relative reads, O_EXCL writes), keeping modes and link targets.
        `created` receives (path, (dev, ino)) of the top directory once THIS call has created it (mkdir succeeded)."""
        s, d = self.at(src), self.at(dst)
        self.mkdir(d)  # fails if anything already exists there: never copies into a tree it did not create
        if created is not None:
            st = self.lstat(d)
            created.append((d, (st.st_dev, st.st_ino)))
        modes = [(d, stat.S_IMODE(self.lstat(s).st_mode))]
        for cur, dirnames, filenames, dfd in self.walk(s, errors=errors):
            out = d / cur.relative_to(s)
            for name in dirnames + filenames:
                q = out / name
                st = self.lstat_at(dfd, name)
                if stat.S_ISLNK(st.st_mode):
                    self.symlink(self.readlink_at(dfd, name), q)
                elif stat.S_ISDIR(st.st_mode):
                    self.mkdir(q)
                    modes.append((q, stat.S_IMODE(st.st_mode)))
                elif stat.S_ISREG(st.st_mode):
                    self.write_new(q, self.read_at(dfd, name, 'RESTORE_READ'), stat.S_IMODE(st.st_mode))
                else:
                    errors.append(OSError('unsupported type: ' + str(cur / name)))
        for q, mode in reversed(modes):
            self.chmod(q, mode)

    def trusted(self, name):
        """Owner attestation by name under <root>/trusted, through descriptors: the anchor directory and the file must
        be a real directory / single-link regular file, not group- or other-writable, owned by the trusted uid."""
        plain_name(name, 'TRUST_NAME')
        try:
            st = os.stat(TRUST_DIR, dir_fd=self.root_fd, follow_symlinks=False)
        except FileNotFoundError:
            return None
        need(stat.S_ISDIR(st.st_mode), 'TRUST_ANCHOR_TYPE ' + TRUST_DIR)
        try:
            dfd = self._dir([TRUST_DIR])
        except OSError:
            raise Refused('TRUST_ANCHOR_TYPE ' + TRUST_DIR)
        try:
            for x, label in ((dfd, TRUST_DIR),):
                st = os.fstat(x)
                need(not st.st_mode & 0o022 and st.st_uid == self.trusted_uid, 'TRUST_ANCHOR_UNTRUSTED ' + label)
            try:
                fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=dfd)
            except FileNotFoundError:
                return None
            except OSError:
                raise Refused('TRUST_ANCHOR_TYPE ' + name)
            st = os.fstat(fd)
            if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
                os.close(fd)
                raise Refused('TRUST_ANCHOR_TYPE ' + name)
            if st.st_mode & 0o022 or st.st_uid != self.trusted_uid:
                os.close(fd)
                raise Refused('TRUST_ANCHOR_UNTRUSTED ' + name)
            raw = self._slurp(fd)
        finally:
            os.close(dfd)
        try:
            return json.loads(raw)
        except ValueError:
            raise Refused('TRUST_ANCHOR_UNREADABLE')


def _fdinfo(fd):
    """Kernel view of the locks owned by this open file description (Linux); None when unavailable."""
    try:
        with open('/proc/self/fdinfo/%d' % fd) as f:
            return f.read()
    except OSError:
        return None


# ---------------------------------------------------------------- registry, attestation, caller identity

REGISTRY_NAME = 'registry.json'  # the one current registry: <fixture root>/registry.json, read only under the lock


def validate_registry(box, reg):
    """Shape and names, then the owner attestation found BY DIGEST in the trust anchor (not via the registry)."""
    need(isinstance(reg, dict) and set(reg) == {'entries'} and isinstance(reg['entries'], dict), 'REGISTRY_INVALID')
    for name, row in reg['entries'].items():
        plain_name(name, 'REGISTRY_INVALID name')
        need(isinstance(row, dict) and row.get('class') in CLASSES, 'REGISTRY_INVALID class ' + name)
        if row['class'] == 'LEGACY_PENDING_RETIREMENT' and row.get('lock') is not None:
            plain_name(row['lock'], 'REGISTRY_INVALID lock')
    reserved = [box.root / AUX_DIR, box.root / BACKUPS_NAME, box.root / TRUST_DIR]
    for name, row in reg['entries'].items():
        if row['class'] == 'RETAINED_GLOBAL_LOCK' and isinstance(row.get('entry_path'), str):
            e = box.at(row['entry_path'])  # registered entries live apart from output and control areas
            need(e != box.root / REGISTRY_NAME and not any(r == e or r in e.parents for r in reserved),
                 'REGISTRY_INVALID entry_path ' + name)
    d = digest(reg['entries'])
    att = box.trusted('registry-' + d + '.json')
    need(att is not None, 'ENTRY_SET_NOT_ATTESTED')
    need(isinstance(att, dict) and att.get('entry_set_closed') is True and att.get('registry_sha256') == d,
         'ENTRY_SET_NOT_CLOSED')
    return d


def load_current_registry(box):
    """The current registry is the file at the fixed location, read now (callers hold the global lock), and attested.
    No caller passes a registry: a stale copy held by a caller can never be used."""
    try:
        reg = json.loads(box.read(box.root / REGISTRY_NAME, 'REGISTRY_UNREADABLE'))
    except ValueError:
        raise Refused('REGISTRY_UNREADABLE')
    return reg, validate_registry(box, reg)


def check_identity(box, reg, owner, entry):
    """The running entry file must be the registered entry of `owner`: same path, regular, same SHA, executable mode."""
    row = reg['entries'].get(owner)
    need(isinstance(row, dict) and row.get('class') == 'RETAINED_GLOBAL_LOCK', 'CALLER_NOT_RETAINED ' + str(owner))
    want, path = row.get('controller_sha256'), row.get('entry_path')
    need(isinstance(want, str) and HEX64.match(want) is not None and isinstance(path, str), 'CALLER_IDENTITY_MISSING ' + owner)
    need(box.at(path) == box.at(entry), 'CALLER_ENTRY_MISMATCH ' + owner)
    st = box.lstat(entry)
    need(stat.S_ISREG(st.st_mode) and st.st_mode & 0o100, 'CALLER_ENTRY_UNUSABLE ' + owner)
    if 'entry_mode' in row:
        need(stat.S_IMODE(st.st_mode) == row['entry_mode'], 'CALLER_ENTRY_UNUSABLE ' + owner)
    need(box.sha256(entry, 'CALLER_IDENTITY_UNREADABLE ' + owner) == want, 'CALLER_IDENTITY_MISMATCH ' + owner)


def running_entry():
    """The file actually executing this code (identity is never a caller-supplied path)."""
    return os.path.abspath(__file__)


# ---------------------------------------------------------------- global lock

def _take(box, path, busy_code):
    """Open an existing regular single-link file read-only (no create, no write) and flock it LOCK_EX|LOCK_NB."""
    try:
        st = box.lstat(path)
    except FileNotFoundError:
        raise Refused('LOCK_UNAVAILABLE missing ' + P(path).name)
    need(stat.S_ISREG(st.st_mode), 'LOCK_UNAVAILABLE type ' + P(path).name)
    need(st.st_nlink == 1, 'LOCK_UNAVAILABLE nlink ' + P(path).name)
    try:
        fd = box.open_lock(path)
    except OSError as e:
        raise Refused('LOCK_UNAVAILABLE ' + type(e).__name__ + ' ' + P(path).name)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        os.close(fd)
        raise Refused(busy_code)
    if os.fstat(fd).st_ino != st.st_ino:
        os.close(fd)
        raise Refused('LOCK_REPLACED ' + P(path).name)
    return fd


def _still_held(box, path, fd, ino):
    """Prove, without ever (re)acquiring, that OUR open file description holds the exclusive flock on the inode the path
    names: the kernel lists the description's own locks in /proc/self/fdinfo (Linux, the deploy target). Without that
    proof (fdinfo unreadable, other platforms) the holder is refused: 'someone holds it' is not ownership."""
    name = P(path).name
    if fd is None:
        raise Refused('LOCK_NOT_HELD closed ' + name)
    try:
        need(os.fstat(fd).st_ino == ino, 'LOCK_NOT_HELD fd ' + name)
    except OSError:
        raise Refused('LOCK_NOT_HELD fd ' + name)
    try:
        st = box.lstat(path)
    except FileNotFoundError:
        raise Refused('LOCK_REPLACED missing ' + name)
    need(stat.S_ISREG(st.st_mode) and st.st_ino == ino and st.st_nlink == 1, 'LOCK_REPLACED ' + name)
    info = _fdinfo(fd)
    need(info is not None, 'LOCK_OWNERSHIP_UNPROVEN ' + name)  # cannot show it is OUR description: refuse
    if any(l.startswith('lock:') and ' FLOCK ' in l and ' WRITE ' in l for l in info.splitlines()):
        return
    probe = box.open_lock(path)
    try:
        need(os.fstat(probe).st_ino == ino, 'LOCK_REPLACED ' + name)
        try:
            fcntl.flock(probe, fcntl.LOCK_EX | fcntl.LOCK_NB)
            free = True
        except BlockingIOError:
            free = False
    finally:
        os.close(probe)
    need(not free, 'LOCK_NOT_HELD free ' + name)
    raise Refused('LOCK_NOT_HELD other ' + name)


class GlobalDeployLock:
    """Candidate contract (design §3.1-3.2):
    - registry attested closed by the owner (trust anchor, by digest) and the RUNNING entry is the caller's registered
      entry (path, SHA, executable mode);
    - lock file provisioned once; opened read-only without create/follow; flock LOCK_EX|LOCK_NB, busy = refuse;
    - after acquiring and before every write: our description really holds the lock on the inode the path names;
    - preconditions: registry covers every name in backups, no in-flight operation record, every started retained
      entry has a terminal state (a directory without state counts as started), no legacy entry present (except Fence);
    - phase IDLE -> begin() -> ACTIVE -> finish()/fail_closed() -> CLOSED. Work writes only in ACTIVE: the operation
      record is the first write and its final status the last; after it nothing else is accepted.
    """

    def __init__(self, backups, owner, allow_legacy=False, entry=None, trusted_uid=None, box=None):
        # One verified root per flow: callers that already opened the fixture pass their Box.
        self.box = box if box is not None else Box(backups, trusted_uid)
        self.backups = self.box.at(backups)
        # The registry lives at <root>/registry.json, so its lock and operation record live at <root>/deploy-backups.
        need(self.backups == self.box.root / BACKUPS_NAME, 'BACKUPS_NOT_CANONICAL ' + str(self.backups))
        self.path = self.backups / LOCK_NAME
        self.registry = self.registry_digest = None
        self.owner = owner
        self.entry = running_entry() if entry is None else entry
        self.allow_legacy = allow_legacy
        self.fd = self.ino = None
        self.phase = 'IDLE'
        self._op_tmps = []  # inodes of operation-record temp files this holder created

    def __enter__(self):
        need(os.path.abspath(self.entry) == running_entry(), 'CALLER_NOT_RUNNING_ENTRY')
        self.fd = _take(self.box, self.path, 'LOCK_BUSY')
        self.ino = os.fstat(self.fd).st_ino
        try:
            self.check()
            # Read and verify the CURRENT registry only now, under the lock, then the caller against it.
            self.registry, self.registry_digest = load_current_registry(self.box)
            check_identity(self.box, self.registry, self.owner, self.entry)
            self.preconditions()
        except BaseException:
            self.close()
            raise
        return self

    def check(self):
        _still_held(self.box, self.path, self.fd, self.ino)

    def preconditions(self, registry=None, allow_legacy=None, own_operation=False):
        """Start rules for the next holder. switch_under_fence() calls this with the handed-over registry, as a plain
        holder (allow_legacy=False), only skipping its own still-ACTIVE operation record."""
        registry = self.registry if registry is None else registry
        allow_legacy = self.allow_legacy if allow_legacy is None else allow_legacy
        b, ents = self.backups, registry['entries']
        legacy = [n for n, r in ents.items() if r['class'] == 'LEGACY_PENDING_RETIREMENT']
        legacy_locks = {ents[n]['lock'] for n in legacy if ents[n].get('lock')}
        receipts = {RECEIPT % n for n in legacy}
        known = set(ents) | legacy_locks | receipts | {LOCK_NAME, FIXTURE_MARKER, OPERATION, HISTORY}
        unknown = sorted(n for n in self.box.listdir(b) if n not in known)
        need(not unknown, 'UNKNOWN_ENTRY ' + ' '.join(unknown))
        if self.box.lexists(b / OPERATION) and not own_operation:
            status = self.read_status(b / OPERATION, 'OPERATION_RECORD_UNREADABLE')
            need(status in TERMINAL, 'PRIOR_OPERATION_INCOMPLETE operation ' + str(status))
            # A terminal current record is only accepted with the complete history line it was published from.
            need(read_history(self.box, b) and read_history(self.box, b)[-1] ==
                 json.loads(self.box.read(b / OPERATION, 'OPERATION_RECORD_UNREADABLE')),
                 'OPERATION_HISTORY_MISMATCH')
        for name, row in sorted(ents.items()):
            p = b / name
            cls = row['class']
            if cls == 'RETIRED':
                need(not self.box.lexists(p), 'RETIRED_ENTRY_PRESENT ' + name)
            elif cls == 'LEGACY_PENDING_RETIREMENT':
                need(allow_legacy or not self.box.lexists(p), 'LEGACY_ENTRY_PRESENT ' + name)
            elif cls == 'KEPT_ARTIFACT':
                need(not self.box.lexists(p) or stat.S_ISREG(self.box.lstat(p).st_mode), 'KEPT_ARTIFACT_TYPE ' + name)
            elif self.box.lexists(p):
                need(self.box.is_dir(p), 'ENTRY_TYPE ' + name)
                need(self.box.lexists(p / 'state.json'), 'STATE_MISSING ' + name)
                status = self.read_status(p / 'state.json', 'STATE_UNREADABLE ' + name)
                need(status in TERMINAL, 'PRIOR_OPERATION_INCOMPLETE ' + name + ' ' + str(status))

    def read_status(self, path, code):
        self.box.within(self.backups, path)
        try:
            return json.loads(self.box.read(path, code))['status']
        except (ValueError, KeyError, TypeError):
            raise Refused(code)

    def _record(self, status, findings=None, evidence=None):
        """History FIRST (complete, fsynced, read back), then the current state: if the history append fails or is
        short, the current record keeps its previous non-terminal status, so no DONE is ever published without its
        complete history line. `evidence` is only ever built by _commit_fence_completion() below."""
        self.check()
        line = {'owner': self.owner, 'status': status, 'operation_id': getattr(self, 'operation_id', None),
                'registry_sha256': self.registry_digest}
        if findings is not None:
            line['findings'] = findings
        if evidence is not None:
            line['fence_evidence'] = evidence
        self.clear_own_tmp()
        self.box.append(self.backups / HISTORY, (json.dumps(line, sort_keys=True) + '\n').encode(), durable=True)
        self.box.write_new(self.backups / OPERATION, json.dumps(line, sort_keys=True).encode(),
                           on_identity=self._op_tmps.append)

    def clear_own_tmp(self):
        """Remove a temp file of the operation record left by an earlier failed write of THIS holder (same inode)."""
        tmp = self.backups / ('.' + OPERATION + '.tmp')
        if self.box.lexists(tmp):
            ident = self.box.identity_of(tmp)
            need(ident in self._op_tmps, 'TMP_EXISTS ' + tmp.name)
            self.box.unlink(tmp, ident)

    def _commit_fence_completion(self, fence, kind, **facts):
        """Completion evidence can only come from the Fence that holds THIS lock: the fence object is required, it
        must wrap this very lock, and the evidence is computed here from its live check() - never passed in."""
        need(isinstance(fence, Fence) and fence.lock is self and self.phase == 'ACTIVE', 'FENCE_COMPLETION_INVALID')
        ev = dict(fence.evidence(), kind=kind, **facts)
        self._record('DONE', evidence=ev)
        self.phase = 'CLOSED'

    def control_write(self, name, raw, on_identity=None):
        """Control files other than the operation record (retirement receipts): only inside the ACTIVE operation of
        the lock holder, at reserved dot-names that no work write can reach."""
        self.active()
        need(name.startswith('.retired-'), 'CONTROL_NAME ' + name)
        return self.box.write_new(self.backups / name, raw, on_identity=on_identity)

    def begin(self):
        need(self.phase == 'IDLE', 'PHASE ' + self.phase)
        self.operation_id = os.urandom(8).hex()
        self._record('STARTED')
        self.phase = 'ACTIVE'

    def finish(self, status='DONE'):
        need(self.phase == 'ACTIVE' and status in TERMINAL, 'FINISH_INVALID')
        self._record(status)
        self.phase = 'CLOSED'

    def fail_closed(self, findings):
        """Non-terminal final record: every later holder refuses until the owner reviews."""
        need(self.phase == 'ACTIVE', 'PHASE ' + self.phase)
        self._record('ROLLBACK_FAILED', findings=list(findings))
        self.phase = 'CLOSED'
        return 'ROLLBACK_FAILED', findings

    def active(self):
        """Gate for every work write: lock really ours and the operation recorded and not yet closed."""
        self.check()
        need(self.phase == 'ACTIVE', 'OPERATION_NOT_ACTIVE ' + self.phase)

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
        self.fd = None

    def __exit__(self, *exc):
        self.close()


def _own_area(lock, path):
    """Work writes of a holder stay inside its own entry directory <backups>/<owner>: never the registry, trust anchor,
    lock, operation record, receipts or another entry."""
    own = lock.backups / plain_name(lock.owner, 'PATH_NAME')
    p = lock.box.at(path)
    need(p == own or own in p.parents, 'WORK_PATH_RESERVED ' + str(p))
    plain_name(p.name, 'PATH_NAME')
    return p


def guarded_write(lock, path, raw, mode=0o600):
    lock.active()
    lock.box.write_new(_own_area(lock, path), raw, mode)


def guarded_mkdir(lock, path):
    lock.active()
    p = _own_area(lock, path)
    if not lock.box.lexists(p):
        lock.box.mkdir(p)
    need(lock.box.is_dir(p), 'ENTRY_TYPE ' + p.name)


def guarded_aux(lock, path, raw, append=False):
    """Auxiliary output (event log, ready file) of a lock holder: same gate, and only under <root>/aux, apart from the
    registry, trust anchor, lock, operation record and entry state."""
    lock.active()
    p = lock.box.at(path)
    aux = lock.box.root / AUX_DIR
    need(aux in p.parents, 'AUX_PATH_RESERVED ' + str(p))
    entries = {lock.box.at(r['entry_path']) for r in lock.registry['entries'].values() if r.get('entry_path')}
    need(p not in entries, 'AUX_PATH_RESERVED ' + str(p))  # never a registered entry (also refused at registration)
    (lock.box.append if append else lock.box.create)(p, raw)


def legacy_attempt_lock(backups, attempt, box=None):
    """The current command.lock family (v3/v5/v9 and #196): one lock per attempt name, created on open.
    Kept only to show that two different attempts never exclude each other. Opened through Box (no link follow)."""
    box = box if box is not None else Box(backups)
    path = box.at(backups) / (plain_name(attempt, 'PATH_NAME') + '.command.lock')
    fd = box.open_lock(path, create=True, code='LEGACY_LOCK_PATH')
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        os.close(fd)
        raise Refused('ATTEMPT_LOCK_BUSY ' + attempt)
    return fd


# ---------------------------------------------------------------- fence for archive / switch-over / rollback

class Fence:
    """Held across every archive, switch-over and rollback step (design §6): the global lock AND the lock of every
    LEGACY_PENDING_RETIREMENT entry whose lock contract is known (read-only, no create, no link follow). A legacy entry
    without a known lock needs OWNER evidence from the trust anchor, bound to that entry and to the current registry:
    trusted/legacy-<entry>-<registry digest>.json with start_control and in_flight_exited true. Nothing the caller
    passes counts; without that file the fence refuses."""

    def __init__(self, backups, owner, entry=None, trusted_uid=None, box=None):
        self.lock = GlobalDeployLock(backups, owner, allow_legacy=True, entry=entry, trusted_uid=trusted_uid, box=box)
        self.fds = {}

    @property
    def registry(self):
        return self.lock.registry

    def __enter__(self):
        self.lock.__enter__()  # current registry is read under the lock
        try:
            legacy = {n: r for n, r in sorted(self.registry['entries'].items()) if r['class'] == 'LEGACY_PENDING_RETIREMENT'}
            for name, row in legacy.items():
                if not row.get('lock'):
                    ev = self.lock.box.trusted('legacy-%s-%s.json' % (name, self.lock.registry_digest)) or {}
                    bound = ev.get('entry') == name and ev.get('registry_sha256') == self.lock.registry_digest
                    need(bound and ev.get('start_control') is True, 'START_CONTROL_UNPROVEN ' + name)
                    need(ev.get('in_flight_exited') is True, 'IN_FLIGHT_UNPROVEN ' + name)
            for name, row in legacy.items():
                if row.get('lock'):
                    p = self.lock.backups / row['lock']
                    self.lock.box.within(self.lock.backups, p)
                    if self.lock.box.is_link(p):  # a link is refused, never resolved or opened
                        raise Refused('PATH_ESCAPES ' + str(p))
                    fd = _take(self.lock.box, p, 'LEGACY_LOCK_BUSY ' + row['lock'])
                    self.fds[p] = (fd, os.fstat(fd).st_ino)
            self.check()
        except BaseException:
            self.close()
            raise
        return self

    def check(self):
        self.lock.check()
        for p, (fd, ino) in self.fds.items():
            _still_held(self.lock.box, p, fd, ino)

    def evidence(self):
        """Completion evidence produced by THIS fence from what it really holds right now: after check() proves every
        lock (global + each known legacy lock) is held by its own descriptor, record their names and inodes."""
        self.check()
        held = sorted([[LOCK_NAME, self.lock.ino]] + [[p.name, ino] for p, (fd, ino) in self.fds.items()])
        return {'by': 'Fence', 'locks': held, 'root_identity': list(self.lock.box.identity)}

    def finish_retirement(self, entry, receipt_name, receipt_sha256):
        """The only way to write a retirement completion: DONE + evidence computed from this held fence."""
        self.lock._commit_fence_completion(self, 'retire', entry=entry, receipt=receipt_name,
                                           receipt_sha256=receipt_sha256)

    def active(self):
        self.check()
        self.lock.active()

    def close(self):
        for fd, _ in self.fds.values():
            os.close(fd)
        self.fds = {}
        self.lock.close()

    def __exit__(self, *exc):
        self.close()


def retire_under_fence(fence, record, container, restore_dir, fault=None):
    """Move one entry into the retirement container inside a held fence, verify, write the receipt and the fence's
    completion. ANY failure after the move - verification, receipt write, completion write - goes to the same rollback
    under the same fence. The rollback removes only products THIS operation created and still identifies: the
    'restored' tree whose (dev, ino) was recorded when this operation's mkdir succeeded, and the receipt inode this
    operation wrote. Anything else is reported, never deleted. ROLLED_BACK only when the original equals the pre-move
    manifest and the restore directory and receipt are back to their pre-operation state; otherwise ROLLBACK_FAILED
    (non-terminal). `fault`: fixture-only test hooks."""
    fault = fault or {}
    box = fence.lock.box  # the root the fence verified; verification below uses the same Box, not the archive path
    src = box.at(record['original'])
    dst = box.at(container) / src.name
    name = plain_name(src.name, 'PATH_NAME')
    receipt = fence.lock.backups / (RECEIPT % name)
    row = fence.registry['entries'].get(name)
    need(isinstance(row, dict) and row['class'] == 'LEGACY_PENDING_RETIREMENT' and src.parent == fence.lock.backups,
         'RETIRE_NOT_LEGACY ' + name)
    fence.check()
    errors = []
    need(diff(record['manifest'], manifest(box, src, errors)) == [] and not errors, 'PRE_MOVE_MANIFEST_DRIFT')
    need(restore_dir is None or (box.is_dir(restore_dir) and not box.listdir(restore_dir)), 'RESTORE_DIR_NOT_EMPTY')
    need(not box.lexists(receipt), 'RECEIPT_ALREADY_PRESENT ' + name)
    restore_id = box.identity_of(restore_dir) if restore_dir is not None else None
    created, written = [], []  # products of THIS operation: [(path, identity)]
    fence.lock.begin()
    fence.active()
    box.rename(src, dst)
    findings = []
    stage = 'VERIFY_ERROR'
    try:
        if fault.get('before_verify'):
            fault['before_verify'](box.at(restore_dir) if restore_dir else None)
        fence.active()
        ok, findings = (fault.get('verify') or verify_retirement)(box, record, dst, restore_dir=restore_dir,
                                                                  created=created)
        if ok:
            stage = 'COMPLETION_ERROR'
            fence.active()
            # Success evidence for the switch: same root, same registry, this entry, this record, this operation.
            raw = json.dumps({
                'status': 'RETIRED', 'entry': name, 'root_identity': list(box.identity),
                'registry_sha256': fence.lock.registry_digest, 'record': record, 'record_sha256': digest(record),
                'archive': str(dst), 'restored': str(box.at(restore_dir) / 'restored') if restore_dir else None,
                'operation_id': fence.lock.operation_id}, sort_keys=True).encode()
            if fault.get('receipt'):
                fault['receipt']()
            # The receipt's inode is recorded the moment its temp file exists, so a failure at any later point
            # (write, fsync, replace, directory fsync) still lets the rollback remove exactly this product.
            fence.lock.control_write(RECEIPT % name, raw, on_identity=lambda ident: written.append(ident))
            if fault.get('completion'):
                fault['completion']()
            fence.finish_retirement(name, RECEIPT % name, hashlib.sha256(raw).hexdigest())
            return 'RETIRED', findings
    except Exception as e:
        ok, findings = False, findings + [stage + ' ' + err(e)]
    return _retire_rollback(fence, box, record, src, dst, restore_dir, restore_id, created, written, findings, fault)


def _retire_rollback(fence, box, record, src, dst, restore_dir, restore_id, created, written, findings, fault):
    try:
        fence.active()
        back = []
        receipt = fence.lock.backups / (RECEIPT % src.name)
        tmp = receipt.with_name('.' + receipt.name + '.tmp')
        for ident in written:  # the receipt this operation wrote - published or still a temp file - same inode only
            for path in (receipt, tmp):
                if box.lexists(path) and box.identity_of(path) == ident:
                    box.unlink(path, ident)
        box.rename(dst, src)
        if restore_dir is not None:
            r = box.at(restore_dir)
            if box.identity_of(r) != restore_id:
                back.append('RESTORE_DIR_REPLACED ' + str(r))
            for path, ident in created:  # only the tree this operation's mkdir created, deleted through that inode
                if box.lexists(path) and box.identity_of(path) == ident:
                    box.rmtree(path, ident)
        if fault.get('after_rollback'):
            fault['after_rollback'](src)
        fence.active()
        errors = []
        back += diff(record['manifest'], manifest(box, src, errors)) + ['UNLISTABLE ' + err(e) for e in errors]
        if restore_dir is not None and box.listdir(restore_dir):
            back.append('RESTORE_LEFT ' + str(box.at(restore_dir)))  # something not created by us stays: reported
        for path in (receipt, tmp):
            if box.lexists(path):
                back.append('RECEIPT_LEFT ' + path.name)
    except Exception as e:
        return fence.lock.fail_closed(findings + ['ROLLBACK_ERROR ' + err(e)])
    if back:
        return fence.lock.fail_closed(findings + ['ROLLBACK_' + x for x in back])
    fence.lock.finish('ROLLED_BACK')
    return 'ROLLED_BACK', findings


def read_history(box, backups):
    """All history lines; the file must be complete (ends with a newline, every line JSON), else refused."""
    try:
        raw = box.read(backups / HISTORY, 'OPERATION_HISTORY_MISSING')
    except Refused:
        if not box.lexists(backups / HISTORY):
            return []
        raise
    need(raw == b'' or raw.endswith(b'\n'), 'OPERATION_HISTORY_CORRUPT')
    try:
        return [json.loads(x) for x in raw.decode('utf-8').splitlines()]
    except (ValueError, UnicodeDecodeError):
        raise Refused('OPERATION_HISTORY_CORRUPT')


def check_retirement_receipt(box, backups, name, registry_digest):
    """Receipt written by retire_under_fence: RETIRED, this entry, this root (descriptor identity), this registry, and
    a record whose digest matches and is still owner-attested; its archive must exist and the original must be gone."""
    code = 'SWITCH_RETIREMENT_UNPROVEN ' + name
    raw = box.read(backups / (RECEIPT % name), code)
    try:
        rec = json.loads(raw)
    except ValueError:
        raise Refused(code)
    need(isinstance(rec, dict) and rec.get('status') == 'RETIRED' and rec.get('entry') == name, code)
    need(rec.get('root_identity') == list(box.identity), code + ' other root')
    need(rec.get('registry_sha256') == registry_digest, code + ' other registry')
    record = rec.get('record')
    need(isinstance(record, dict) and digest(record) == rec.get('record_sha256'), code + ' record')
    att = box.trusted('retirement-' + rec['record_sha256'] + '.json')
    need(isinstance(att, dict) and att.get('record_sha256') == rec['record_sha256']
         and att.get('copy_inventory_complete') is True, code + ' record not attested')
    need(box.at(record.get('original', '/')) == backups / name and not box.lexists(backups / name), code + ' original')
    need(isinstance(rec.get('archive'), str) and isinstance(rec.get('restored'), str), code + ' archive')
    # Completion of THAT retirement: the append-only history must hold, for the receipt's operation_id, a STARTED and
    # then a DONE line written under a fence for this registry, naming this receipt with this exact SHA.
    try:
        lines = read_history(box, backups)
    except Refused:
        raise Refused(code + ' no completion')
    mine = [x for x in lines if isinstance(x, dict) and x.get('operation_id') == rec.get('operation_id')]
    sha = hashlib.sha256(raw).hexdigest()
    def fenced_done(x):
        ev = x.get('fence_evidence')
        return (x.get('status') == 'DONE' and x.get('registry_sha256') == registry_digest and isinstance(ev, dict)
                and ev.get('by') == 'Fence' and ev.get('kind') == 'retire' and ev.get('entry') == name
                and ev.get('receipt') == RECEIPT % name and ev.get('receipt_sha256') == sha
                and ev.get('root_identity') == list(box.identity))
    done = [x for x in mine if fenced_done(x)]
    need(rec.get('operation_id') and len(done) == 1 and mine and mine[0].get('status') == 'STARTED'
         and mine[-1] is done[0], code + ' no completion')
    # The fence evidence must show the locks that fence really held: the global lock and every known legacy lock of
    # this registry, by name and by the inode still in place now (locks are never replaced).
    reg = load_current_registry(box)[0]
    want = {LOCK_NAME} | {r['lock'] for r in reg['entries'].values()
                          if r['class'] == 'LEGACY_PENDING_RETIREMENT' and r.get('lock')}
    held = {n: ino for n, ino in done[0]['fence_evidence'].get('locks', [])}
    need(set(held) == want and all(box.identity_of(backups / n)[1] == held[n] for n in want), code + ' fence evidence')
    # The receipt is not taken on trust: the retirement is re-verified NOW, on the same root, exactly as at retirement
    # (archive identical to the pre-move manifest, container protected, original absent, attested copy inventory with
    # no unchecked file, restored tree identical). Any finding refuses the switch.
    ok, findings = verify_retirement(box, record, rec['archive'], restored=rec['restored'])
    need(ok, code + ' now: ' + ' | '.join(findings))


def switch_under_fence(fence, owner, new_raw, next_registry, fault=None):
    """Switch-over of one retained entry (design step 4) inside a held fence, against the CURRENT registry the fence read
    under the lock. The owner pre-attests the complete post-switch registry (trust anchor). Steps: re-read the current
    registry (must still be the fence's), check the entry, record, replace the entry bytes keeping its mode, store the
    next registry at the fixed location, then verify exactly as the next job will start: load_current_registry() must
    return the full attested next registry, and check_identity() must accept the SAME entry under it. Only then DONE.
    On any failure restore bytes, mode and registry under the same fence; ROLLED_BACK only when load_current_registry()
    returns the old registry again and the entry passes check_identity() under it, else ROLLBACK_FAILED.
    After DONE the fence's registry is no longer current: release the fence."""
    fault = fault or {}
    box = fence.lock.box
    reg_path = box.root / REGISTRY_NAME
    fence.check()
    old_reg, old_d = load_current_registry(box)
    need(old_d == fence.lock.registry_digest and old_reg == fence.registry, 'REGISTRY_DRIFT')
    row = old_reg['entries'].get(owner)
    need(isinstance(row, dict) and row.get('class') == 'RETAINED_GLOBAL_LOCK' and row.get('entry_path'),
         'SWITCH_NOT_RETAINED ' + str(owner))
    target = box.at(row['entry_path'])
    st = box.lstat(target)
    need(stat.S_ISREG(st.st_mode), 'SWITCH_TARGET_TYPE')
    old_raw, old_mode = box.read(target), stat.S_IMODE(st.st_mode)
    need(hashlib.sha256(old_raw).hexdigest() == row['controller_sha256'], 'PRE_SWITCH_DRIFT')
    old_reg_raw = box.read(reg_path, 'REGISTRY_UNREADABLE')
    next_d = validate_registry(box, next_registry)
    nrow = next_registry['entries'].get(owner, {})
    need(nrow.get('controller_sha256') == hashlib.sha256(new_raw).hexdigest(), 'SWITCH_REGISTRY_MISMATCH')
    expected = {'entries': {**old_reg['entries'], owner: {**row, 'controller_sha256': nrow.get('controller_sha256')}}}
    need(next_registry == expected, 'SWITCH_SCOPE')  # the whole registry: only this entry's SHA may change
    # The handover must be usable: the next plain job refuses while any legacy entry is still in place, so does the
    # switch (retire first, then switch).
    legacy = sorted(n for n, r in old_reg['entries'].items() if r['class'] == 'LEGACY_PENDING_RETIREMENT')
    present = [n for n in legacy if box.lexists(fence.lock.backups / n)]
    need(not present, 'SWITCH_LEGACY_PRESENT ' + ' '.join(present))
    for n in legacy:  # an absent path is not retirement: each legacy entry needs its success receipt
        check_retirement_receipt(box, fence.lock.backups, n, old_d)
    fence.lock.begin()
    findings = []
    try:
        fence.active()
        box.write_new(target, new_raw, old_mode)
        box.write_new(reg_path, json.dumps(next_registry).encode())
        if fault.get('after_write'):
            fault['after_write'](target)
        fence.active()
        now, now_d = load_current_registry(box)  # the same calls the next GlobalDeployLock makes ...
        need(now_d == next_d and now == next_registry, 'SWITCH_REGISTRY_NOT_CURRENT')
        check_identity(box, now, owner, target)
        fence.lock.preconditions(now, allow_legacy=False, own_operation=True)  # ... including its start rules
        need(stat.S_IMODE(box.lstat(target).st_mode) == old_mode, 'SWITCH_MODE_CHANGED')
        ok = True
    except Exception as e:
        ok = False
        findings.append('SWITCH_VERIFY_FAILED ' + err(e))
    if ok:
        fence.active()
        fence.lock.finish('DONE')
        return 'SWITCHED', findings
    try:
        fence.active()
        box.write_new(target, old_raw, old_mode)
        box.write_new(reg_path, old_reg_raw)
        if fault.get('after_rollback'):
            fault['after_rollback'](target)
        fence.active()
        st = box.lstat(target)
        problems = [x for x, bad in (
            ('ROLLBACK_SHA_MISMATCH', box.sha256(target) != row['controller_sha256']),
            ('ROLLBACK_MODE_MISMATCH', not stat.S_ISREG(st.st_mode) or stat.S_IMODE(st.st_mode) != old_mode)) if bad]
        back, back_d = load_current_registry(box)
        if back_d != old_d or back != old_reg:
            problems.append('ROLLBACK_REGISTRY_MISMATCH')
        if not problems:
            check_identity(box, back, owner, target)
    except Exception as e:
        return fence.lock.fail_closed(findings + ['ROLLBACK_ERROR ' + err(e)])
    if problems:
        return fence.lock.fail_closed(findings + problems)
    fence.lock.finish('ROLLED_BACK')
    return 'ROLLED_BACK', findings


# ---------------------------------------------------------------- retirement evidence

def manifest(box, root, errors=None):
    """Path, type, mode, uid, gid, size and SHA256 (files) / target (symlinks) for a tree, descriptor-relative, no link
    following. Unlistable directories and unreadable files go to `errors` (an unreadable file gets type 'unreadable'),
    so an empty directory and a subtree that could not be listed are never the same. Without an `errors` list any such
    gap raises MANIFEST_INCOMPLETE."""
    strict = errors is None
    errors = [] if strict else errors
    root = box.at(root)
    rows = {}
    for d, dirnames, filenames, dfd in box.walk(root, errors=errors):
        for name in dirnames + filenames:
            p = d / name
            st = box.lstat_at(dfd, name)
            row = {'mode': stat.S_IMODE(st.st_mode), 'uid': st.st_uid, 'gid': st.st_gid}
            if stat.S_ISLNK(st.st_mode):
                row.update(type='symlink', target=box.readlink_at(dfd, name))
            elif stat.S_ISDIR(st.st_mode):
                row.update(type='dir')
            elif stat.S_ISREG(st.st_mode):
                try:
                    row.update(type='file', size=st.st_size,
                               sha256=hashlib.sha256(box.read_at(dfd, name, 'MANIFEST_READ')).hexdigest())
                except Refused as e:
                    row.update(type='unreadable')
                    errors.append(OSError(err(e) + ' ' + str(p)))
            else:
                row.update(type='other')
            rows[p.relative_to(root).as_posix()] = row
    st = box.lstat(root)
    rows['.'] = {'type': 'dir', 'mode': stat.S_IMODE(st.st_mode), 'uid': st.st_uid, 'gid': st.st_gid}
    need(not (strict and errors), 'MANIFEST_INCOMPLETE')
    return rows


def gap(e):
    return str(getattr(e, 'filename', None) or e)


def diff(want, got):
    out = []
    for k in sorted(set(want) | set(got)):
        if k not in got:
            out.append('MISSING ' + k)
        elif k not in want:
            out.append('EXTRA ' + k)
        else:
            for f in sorted(set(want[k]) | set(got[k])):
                if want[k].get(f) != got[k].get(f):
                    out.append('MISMATCH %s %s' % (k, f))
    return out


def verify_retirement(box, record, archive, restore_dir=None, restored=None, created=None):
    """`box` is the already verified fixture root (the fence's Box in retire_under_fence); nothing here opens a new
    root from the archive path. record = {'original', 'manifest' (taken BEFORE the move), 'controller_paths',
    'controllers', 'container_uid', 'copy_roots', 'copy_files'}; the owner attests the whole record
    (trusted/retirement-<digest>.json with copy_inventory_complete), so the copy inventory is exactly the attested one.
    Every attested copy root must be a real directory and be walked. Conclusions are drawn only from explicit evidence:
    a file whose SHA is a known controller is a remaining copy; a file is cleared only when the owner listed it in
    copy_files with the same SHA. Everything else (unlisted files whatever their format, links, other types, unlistable
    subtrees) stays unverified - no format guessing. Missing evidence is a finding, never a pass.
    Restore runs BEFORE the copy scan and only inside the retirement container (next to the archive, same protection),
    so the restored copy is never left in an already-scanned area. `restored` re-checks an existing restored tree in the
    container instead of creating one (used by the switch to re-verify the current state)."""
    need(isinstance(box, Box), 'VERIFY_NEEDS_VERIFIED_ROOT')
    findings = []
    archive = box.at(archive)
    d = digest(record)
    att = box.trusted('retirement-' + d + '.json')
    if att is None:
        findings.append('RETIREMENT_NOT_ATTESTED')
    elif not (isinstance(att, dict) and att.get('record_sha256') == d and att.get('copy_inventory_complete') is True):
        findings.append('RETIREMENT_ATTESTATION_INCOMPLETE')
    original = box.at(record['original'])
    if box.lexists(original):
        findings.append('ORIGINAL_STILL_PRESENT ' + str(original))
    # The archive keeps the entry's own modes (faithful restore), so the container must be what stops execution.
    cst = box.lstat(archive.parent)
    protected = not (stat.S_IMODE(cst.st_mode) & 0o077 or cst.st_uid != record.get('container_uid'))
    if not protected:
        findings.append('CONTAINER_ACCESSIBLE mode=%o uid=%d' % (stat.S_IMODE(cst.st_mode), cst.st_uid))
    errors = []
    findings += ['ARCHIVE_' + x for x in diff(record['manifest'], manifest(box, archive, errors))]
    findings += ['ARCHIVE_UNLISTABLE ' + gap(e) for e in errors]
    wanted = set(record.get('controllers') or ())
    paths = record.get('controller_paths') or ()
    from_manifest = {record['manifest'].get(x, {}).get('sha256') for x in paths}
    if not wanted or not paths:
        findings.append('CONTROLLER_IDENTITY_MISSING')
    elif None in from_manifest or from_manifest != wanted:
        findings.append('CONTROLLER_IDENTITY_MISMATCH')
    container = archive.parent
    in_container = lambda x: container in x.parents and x != archive and archive not in x.parents
    need(restore_dir is None or restored is None, 'RESTORE_MODE')
    if restored is not None:
        rt = box.at(restored)
        if not in_container(rt):
            findings.append('RESTORE_OUTSIDE_CONTAINER ' + str(rt))
        else:
            errors = []
            findings += ['RESTORE_' + x for x in diff(record['manifest'], manifest(box, rt, errors))]
            findings += ['RESTORE_UNLISTABLE ' + gap(e) for e in errors]
    elif restore_dir is None:
        findings.append('RESTORE_NOT_VERIFIED')
    else:
        r = box.at(restore_dir)
        if not in_container(r):
            findings.append('RESTORE_OUTSIDE_CONTAINER ' + str(r))
        elif not protected:
            findings.append('RESTORE_SKIPPED_CONTAINER_UNPROTECTED')  # never create a copy in an open container
        else:
            need(box.is_dir(r) and not box.listdir(r), 'RESTORE_DIR_NOT_EMPTY')
            errors = []
            try:
                box.copytree(archive, r / 'restored', errors, created)
                box.chmod(r / 'restored', record['manifest']['.']['mode'])
                findings += ['RESTORE_' + x for x in diff(record['manifest'], manifest(box, r / 'restored', errors))]
            except (OSError, Refused) as e:
                findings.append('RESTORE_FAILED ' + err(e))
            findings += ['RESTORE_UNLISTABLE ' + gap(e) for e in errors]
    # Copy scan after any restore: a copy created above cannot sit unchecked in a scanned area.
    roots = record.get('copy_roots') or []
    cleared = record.get('copy_files') or {}
    if not roots:
        findings.append('COPY_INVENTORY_MISSING')
    for top in roots:
        top = box.at(top)
        if top == archive or archive in top.parents:
            findings.append('COPY_ROOT_IS_ARCHIVE ' + str(top))
            continue
        if not box.is_dir(top):
            findings.append('COPY_ROOT_UNREADABLE ' + str(top))
            continue
        errors = []
        for dpath, dirnames, filenames, dfd in box.walk(top, skip=archive, errors=errors):
            for name in dirnames + filenames:
                p = dpath / name
                try:
                    st = box.lstat_at(dfd, name)
                    if stat.S_ISDIR(st.st_mode):
                        continue  # walked itself
                    if stat.S_ISLNK(st.st_mode):
                        findings.append('COPY_SCAN_LINK_UNVERIFIED ' + str(p))  # never followed, so not verified
                    elif not stat.S_ISREG(st.st_mode):
                        findings.append('COPY_SCAN_TYPE_UNVERIFIED ' + str(p))
                    else:
                        h = hashlib.sha256(box.read_at(dfd, name, 'COPY_SCAN_READ')).hexdigest()
                        if h in wanted:
                            findings.append('KNOWN_COPY_REMAINS ' + str(p))
                        elif str(p) not in cleared:
                            findings.append('COPY_SCAN_UNVERIFIED ' + str(p))  # no owner evidence for this file
                        elif cleared[str(p)] != h:
                            findings.append('COPY_SCAN_DRIFT ' + str(p))  # changed since the owner listed it
                except (OSError, Refused):
                    findings.append('COPY_SCAN_UNREADABLE ' + str(p))
        findings += ['COPY_SCAN_UNREADABLE ' + gap(e) for e in errors]
    return (not findings, findings)


# ---------------------------------------------------------------- evidence classifier

NON_EVIDENCE = ('schedule_refs', 'process_snapshot', 'file_owner')


def classify_entry(row):
    """row fields (None = not evidenced): decision 'retain'|'retire', readable, lock_contract, global_lock_verified,
    operator_authority ('known'|'revoked'|None), executable_paths_remaining, retirement_verified,
    current_service_dependency, status, start_control, in_flight_exited. schedule_refs / process_snapshot / file_owner
    are recorded but never clear anything."""
    r = []
    if row.get('readable') is not True:
        r.append('UNREADABLE_OR_UNVERIFIED')
    d = row.get('decision')
    if d == 'retain':
        if row.get('global_lock_verified') is not True:
            r.append('NOT_UNDER_GLOBAL_LOCK lock=' + str(row.get('lock_contract')))
        if row.get('operator_authority') != 'known':
            r.append('OPERATOR_AUTHORITY_UNKNOWN')
        if row.get('status') is not None and row['status'] not in TERMINAL:
            r.append('NON_TERMINAL_STATE ' + row['status'])
    elif d == 'retire':
        dep = row.get('current_service_dependency')
        if dep is True:
            r.append('CURRENT_SERVICE_DEPENDS')
        elif dep is not False:
            r.append('DEPENDENCY_UNKNOWN')
        if row.get('start_control') is not True:
            r.append('START_CONTROL_UNPROVEN')
        if row.get('in_flight_exited') is not True:
            r.append('IN_FLIGHT_UNPROVEN')
        if row.get('retirement_verified') is not True:
            r.append('RETIREMENT_NOT_VERIFIED')
        if row.get('executable_paths_remaining') is not False:
            r.append('EXECUTABLE_PATH_NOT_EXCLUDED')
        if row.get('operator_authority') != 'revoked':
            r.append('OPERATOR_AUTHORITY_NOT_REVOKED')
    else:
        r.append('UNCLASSIFIED')
    return r


def classify(inventory, anchor=None, trusted_uid=None):
    """inventory = {'entries': {name: row}}. The closure statement is NOT taken from the caller: it is looked up by the
    inventory digest in the owner trust anchor of the fixture `anchor` (trusted/inventory-<digest>.json with
    entry_set_closed true). No anchor, no attestation, or an open statement keeps the set unclosed."""
    blockers = {}
    if anchor is None:
        blockers['*'] = ['ENTRY_SET_NOT_CLOSED']
    else:
        d = digest(inventory['entries'])
        att = Box(anchor, trusted_uid).trusted('inventory-' + d + '.json')
        if att is None:
            blockers['*'] = ['ENTRY_SET_NOT_ATTESTED']
        elif not (isinstance(att, dict) and att.get('entry_set_closed') is True and att.get('inventory_sha256') == d):
            blockers['*'] = ['ENTRY_SET_NOT_CLOSED']
    for name, row in sorted(inventory['entries'].items()):
        r = classify_entry(row)
        if r:
            blockers[name] = r
    retained = [n for n, x in inventory['entries'].items() if x.get('decision') == 'retain']
    return {'verdict': 'NO-GO' if blockers else 'GO-CANDIDATE', 'retained': sorted(retained), 'blockers': blockers}


# ---------------------------------------------------------------- fixture job (used by the tests as a subprocess)

def job(a):
    # Every path is bound to the fixture root of --backups before the first read or write of any of them.
    box = Box(a.backups)  # the one verified root of this job: lock, registry and all writes go through it
    backups = box.at(a.backups)
    log = box.at(a.log)
    ready = box.at(a.ready) if a.ready else None
    aux = box.root / AUX_DIR
    for x in (log, ready):  # auxiliary output only under <root>/aux, apart from every control file
        need(x is None or aux in x.parents, 'AUX_PATH_RESERVED ' + str(x))
    name = plain_name(a.name, 'PATH_NAME')
    event = lambda e: (json.dumps({'job': name, 'event': e, 't': time.monotonic_ns()}) + '\n').encode()
    if a.mode == 'legacy':
        # Model of the legacy defect: its own per-attempt lock only, unguarded writes (still through Box).
        fd = legacy_attempt_lock(backups, name, box=box)
        try:
            entry = box.within(backups, backups / name)
            if not box.lexists(entry):
                box.mkdir(entry)
            box.append(log, event('first_write'))
            box.write_new(entry / 'state.json', b'{"status":"INSTALLING"}')
            if ready:
                box.create(ready, b'held')
            time.sleep(a.hold)
            box.write_new(entry / 'state.json', b'{"status":"DONE"}')
            box.append(log, event('last_write'))
        finally:
            os.close(fd)
        return
    lock = GlobalDeployLock(backups, name, box=box).__enter__()  # reads the current registry itself, under the lock
    try:
        lock.begin()  # first write: the host operation record
        if a.crash == 'started':
            os.kill(os.getpid(), 9)
        guarded_aux(lock, log, event('first_write'), append=True)
        guarded_mkdir(lock, backups / name)
        state = backups / name / 'state.json'
        guarded_write(lock, state, b'{"status":"INSTALLING"}')
        if ready:
            guarded_aux(lock, ready, b'held')
        time.sleep(a.hold)
        if a.crash == 'installing':
            os.kill(os.getpid(), 9)
        guarded_write(lock, state, b'{"status":"DONE"}')
        guarded_aux(lock, log, event('last_write'), append=True)
        lock.finish('DONE')  # last write; afterwards every guarded write is refused (OPERATION_NOT_ACTIVE)
    finally:
        lock.close()


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument('action', choices=['job'])
    for k in ('backups', 'name', 'log'):
        p.add_argument('--' + k, required=True)
    p.add_argument('--mode', choices=['global', 'legacy'], default='global')
    p.add_argument('--hold', type=float, default=0.0)
    p.add_argument('--ready')
    p.add_argument('--crash', choices=['started', 'installing'])
    a = p.parse_args(argv)
    try:
        job(a)
    except Refused as e:
        print(json.dumps({'status': 'REFUSED', 'reason': e.args[0], 'job': a.name}))
        return 3
    print(json.dumps({'status': 'DONE', 'job': a.name}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
