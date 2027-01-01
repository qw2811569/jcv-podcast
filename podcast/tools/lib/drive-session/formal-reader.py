"""Pinned formal source reader; reads files only, never runs a lane."""
import sys
sys.dont_write_bytecode = True
import base64, datetime, errno, hashlib, json, os, platform, posixpath, pwd, re, stat, subprocess, urllib.request, uuid
from pathlib import Path

IDENTITY = {'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319',
            'project/project-id': 'jcv-dev-joyce-20260605'}
ROOT = Path('/home/chenkuichen/app/jcv-podcast/podcast')
# Mac formal runtime (2026-12-10 SSD cutover candidate). Fixed constants only:
# no CLI, environment, HOME or config override. The old ~/app root is not
# accepted by this release; the previous release keeps the old contract.
MAC_FORMAL_VOLUME = Path('/Volumes/JCV-Projects')
MAC_FORMAL_CLONE = MAC_FORMAL_VOLUME / 'runtime/jcv-podcast'
MAC_FORMAL_ROOT = MAC_FORMAL_CLONE / 'podcast'
EXTENSIONS = {'.json', '.jsonl', '.md', '.csv', '.txt', '.pdf'}
BATCH_EXTENSIONS = EXTENSIONS | {'.html', '.png', '.jpg', '.jpeg', '.ttf', '.woff2'}
MAC_LOCAL = 'mac-local/v1'
METHOD_FILES = {'editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md',
                'audience-and-tone.md', 'pre-write-transcript-review.md'}
MAX_FILE = 32 * 1024 * 1024
MAX_TOTAL = 256 * 1024 * 1024  # research originals per run (JP-40: EP78 carried 159 MiB)
CHUNK_BYTES = 2 * 1024 * 1024
BATCH_BYTES = 12 * 1024 * 1024
MAX_FILES = 800
MAX_CARD_FILE = 32 * 1024 * 1024
MAX_CARD_TOTAL = 96 * 1024 * 1024


def mib(value):
    # Rounded up to 0.1 MiB, so a usage just over its limit never reads as equal to it.
    return f'{-(-value * 10 // 1048576) / 10:.1f}'


def capacity_detail(relative, usage):
    # The stop reason names the path and the actual MiB; a path too long for the bounded
    # local diagnostic (400 characters) is dropped so the MiB always survives.
    detail = f'{relative} ({usage})'
    return detail if len(detail) <= 400 else f'({usage})'


CARD_SERIES = {'wed': ('每週對帳單', '本週族群榜'),
               'fri': ('每週台股大小事', '上週大小事開獎', '大小事後來呢', '下週族群風向')}
CARD_FONTS = ('SOURCE.json', 'NotoSerifTC-VariableFont_wght.ttf', 'NotoSerifTC-OFL.txt',
              'NotoSansTC-VariableFont_wght.ttf', 'NotoSansTC-OFL.txt', 'Gloock-Regular.ttf',
              'Gloock-OFL.txt', 'IBMPlexMono-Regular.ttf', 'IBMPlexMono-Bold.ttf', 'IBMPlexMono-OFL.txt')
MAINLINE_ISSUANCE = 'research-mainline-shadow-issuance.json'
MAINLINE_SETTLEMENT = 'research-mainline-shadow-settlement.json'
CARD_ROOTS = ('deliverables.json', 'recording-binding.json', 'draft.md', 'broadcast-script.md',
              'weekly-scorecard-delivery.json', 'sector-board.json', 'published-calls.json',
              'frozen-calls.json', 'forecast-contracts.json', 'selection-finalization.json',
              'scoring-population.json', 'biaotai-scan.json', 'event-forward-register.json',
              'event-review-verdicts.json', MAINLINE_SETTLEMENT,
              'friday-release-route.json', 'biaotai-raw-scan.json', 'biaotai-raw-scan.complete.json')


def require_mac_host(home):
    """The same native UUID/allowlist check used by the feed controller."""
    config = home / '.config/jcv-podcast/dev-hosts.json'
    try:
        with os.fdopen(os.open(config, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as source:
            info = os.fstat(source.fileno())
            if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.getuid():
                raise ValueError('DEV_HOST_ALLOWLIST_UNSAFE: requires an owned regular file, mode 0600')
            listing = subprocess.check_output(['/bin/ls', '-ledb', str(config)], text=True, timeout=5, stderr=subprocess.DEVNULL)
            if len(listing.splitlines()) != 1 or not listing.split() or '+' in listing.split()[0] or config.lstat() != info:
                raise ValueError('DEV_HOST_ALLOWLIST_UNSAFE: ACL or file changed')
            raw = source.read(65537)
        values = json.loads(raw) if len(raw) <= 65536 else None
        if not isinstance(values, dict) or set(values) != {'mac_io_platform_uuids'} \
                or not isinstance(values['mac_io_platform_uuids'], list):
            raise ValueError('DEV_HOST_ALLOWLIST_INVALID')
        try:
            allowed = {uuid.UUID(value) for value in values['mac_io_platform_uuids']
                       if isinstance(value, str)}
            if any(not isinstance(value, str) for value in values['mac_io_platform_uuids']):
                raise ValueError()
        except ValueError:
            raise ValueError('DEV_HOST_ALLOWLIST_INVALID') from None
    except FileNotFoundError:
        raise ValueError('DEVELOPMENT_HOST_REQUIRED: Mac allowlist missing') from None
    except (OSError, subprocess.SubprocessError):
        raise ValueError('DEV_HOST_ALLOWLIST_UNSAFE: cannot open regular config without following links') from None
    except (json.JSONDecodeError, UnicodeError):
        raise ValueError('DEV_HOST_ALLOWLIST_INVALID') from None
    try:
        raw = subprocess.check_output(['/usr/sbin/ioreg', '-rd1', '-c', 'IOPlatformExpertDevice'],
                                      text=True, timeout=5, stderr=subprocess.DEVNULL)
        matches = re.findall(r'^\s*"IOPlatformUUID"\s*=\s*"([0-9A-Fa-f-]+)"\s*$', raw, re.M)
        if len(matches) != 1 or uuid.UUID(matches[0]) not in allowed:
            raise ValueError()
    except (OSError, subprocess.SubprocessError, ValueError):
        raise ValueError('DEVELOPMENT_HOST_REQUIRED: Mac IOPlatformUUID absent, unreadable or not listed') from None
    return uuid.UUID(matches[0])


# HA card (prod-requests/jcv-podcast-runtime-ssd-migration.md, "HA 裁決（12/5 22:2x）"): SHA-256 of
# the approved APFS volume's 16 UUID bytes. Never derived from the mount being checked. Host trust
# stays the existing allowlist (require_mac_host). Single-account model: only on this volume and
# only for the P3 formal tree, `ownership_enabled=false` is accepted; presented UIDs are not isolation.
MAC_FORMAL_VOLUME_UUID_SHA256 = '583d8c30198c825e2d7a7c2be6e0a70f2add7c44495df5b09b4a0fb1268c5161'
# Directory identity of the formal clone, pinned by the HA-installed plist and handed down by the
# plist-embedded launcher; never generated by this release.
DIRECTORY_PIN_ENV = 'JCV_FEED_FORMAL_DIRECTORY_PIN'
DISKUTIL = '/usr/sbin/diskutil'
GIT = '/usr/bin/git'
_MAC_VERIFIED_DEVICE = None
_MAC_VERIFIED_CLONE_INODE = None


def mac_directory_pin():
    raw = os.environ.get(DIRECTORY_PIN_ENV)
    match = re.fullmatch(r'clone=([1-9][0-9]*)', raw or '')
    if not match:
        raise ValueError('FORMAL_MAC_DIRECTORY_PIN_MISSING')
    return int(match.group(1))


def mac_volume_facts(volume):
    """Non-secret facts of the mounted volume; raw UUID never leaves this function."""
    import plistlib
    try:
        raw = subprocess.check_output([DISKUTIL, 'info', '-plist', str(volume)], timeout=15,
                                      stderr=subprocess.DEVNULL)
        info = plistlib.loads(raw)
        volume_uuid = uuid.UUID(info['VolumeUUID'])
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, AttributeError):
        raise ValueError('FORMAL_MAC_VOLUME_IDENTITY_UNREADABLE') from None
    return {'mount_point': info.get('MountPoint'), 'filesystem': info.get('FilesystemType'),
            'ownership_enabled': info.get('GlobalPermissionsEnabled') is True,
            'volume_uuid_sha256': hashlib.sha256(volume_uuid.bytes).hexdigest()}


def require_mac_formal_binding(host, volume):
    """An allowlisted host and the HA-approved APFS volume at its exact mount point."""
    if host is None:
        raise ValueError('DEVELOPMENT_HOST_REQUIRED')
    facts = mac_volume_facts(volume)
    if facts['mount_point'] != str(volume) or facts['filesystem'] != 'apfs':
        raise ValueError('FORMAL_MAC_VOLUME_MISMATCH')
    if facts['volume_uuid_sha256'] != MAC_FORMAL_VOLUME_UUID_SHA256:
        raise ValueError('FORMAL_MAC_VOLUME_MISMATCH')
    return facts['volume_uuid_sha256']


def _raise(error):
    raise error


def require_independent_git(clone, device):
    """Git itself must resolve top-level, git-dir, common-dir and objects inside this clone."""
    git = clone / '.git'
    try:
        info = git.lstat()
    except FileNotFoundError:
        raise ValueError('FORMAL_MAC_CLONE_NOT_INDEPENDENT') from None
    if not stat.S_ISDIR(info.st_mode) or info.st_dev != device:
        raise ValueError('FORMAL_MAC_CLONE_NOT_INDEPENDENT')
    for pointer in (git / 'commondir', git / 'objects/info/alternates',
                    git / 'objects/info/http-alternates'):
        if os.path.lexists(pointer):
            raise ValueError('FORMAL_MAC_CLONE_NOT_INDEPENDENT')
    objects = git / 'objects'
    if objects.is_symlink() or not objects.is_dir() or objects.lstat().st_dev != device:
        raise ValueError('FORMAL_MAC_CLONE_NOT_INDEPENDENT')
    # Physical boundary below the object store: every fan-out/pack/info entry is a real directory
    # or regular file on the approved volume (no symlink, device, FIFO or mount escaping the clone).
    try:
        for current, directories, files in os.walk(objects, followlinks=False, onerror=_raise):
            for name in (*directories, *files):
                entry = os.lstat(os.path.join(current, name))
                if entry.st_dev != device or not (stat.S_ISDIR(entry.st_mode) or stat.S_ISREG(entry.st_mode)):
                    raise ValueError('FORMAL_MAC_CLONE_NOT_INDEPENDENT')
    except OSError:
        raise ValueError('FORMAL_MAC_CLONE_NOT_INDEPENDENT') from None
    # The formal clone serves no linked worktrees (a development checkout does).
    worktrees = git / 'worktrees'
    if os.path.lexists(worktrees) and (worktrees.is_symlink() or not worktrees.is_dir() or any(worktrees.iterdir())):
        raise ValueError('FORMAL_MAC_CLONE_NOT_INDEPENDENT')
    env = {'PATH': '/usr/bin:/bin', 'LANG': 'C', 'LC_ALL': 'C', 'GIT_CONFIG_NOSYSTEM': '1',
           'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_CEILING_DIRECTORIES': str(clone.parent),
           'GIT_OPTIONAL_LOCKS': '0', 'HOME': '/nonexistent'}
    try:
        lines = subprocess.check_output(
            [GIT, '--no-replace-objects', '-C', str(clone), 'rev-parse', '--path-format=absolute',
             '--show-toplevel', '--git-dir', '--git-common-dir', '--git-path', 'objects'],
            env=env, text=True, timeout=15, stderr=subprocess.DEVNULL).splitlines()
    except (OSError, subprocess.SubprocessError):
        raise ValueError('FORMAL_MAC_CLONE_NOT_INDEPENDENT') from None
    expected = [clone, git, git, objects]
    if len(lines) != 4 or any(Path(os.path.realpath(line)) != want for line, want in zip(lines, expected)):
        raise ValueError('FORMAL_MAC_CLONE_NOT_INDEPENDENT')


def require_mac_formal_root(host=None):
    """The independent formal clone on the approved mounted SSD volume; never a dev tree or the old root."""
    global _MAC_VERIFIED_DEVICE, _MAC_VERIFIED_CLONE_INODE
    _MAC_VERIFIED_DEVICE = _MAC_VERIFIED_CLONE_INODE = None
    pinned_clone = mac_directory_pin()
    volume, clone, root = MAC_FORMAL_VOLUME, MAC_FORMAL_CLONE, MAC_FORMAL_ROOT
    if not all(p.is_absolute() for p in (volume, clone, root)) or root.parent != clone \
            or volume not in clone.parents:
        raise ValueError('FORMAL_MAC_ROOT_UNSAFE')
    try:
        try:
            mounted = volume.lstat()
        except FileNotFoundError:
            raise ValueError('FORMAL_MAC_VOLUME_NOT_MOUNTED') from None
        if stat.S_ISLNK(mounted.st_mode) or not stat.S_ISDIR(mounted.st_mode) or not os.path.ismount(volume):
            # An unmounted /Volumes/<name> directory lives on the boot volume;
            # ismount compares its device with the parent's.
            raise ValueError('FORMAL_MAC_VOLUME_NOT_MOUNTED')
        volume_id = require_mac_formal_binding(host, volume)
        if root.resolve(strict=True) != root:
            raise ValueError('FORMAL_MAC_ROOT_UNSAFE')
        chain = [volume, *reversed([p for p in root.parents if volume in p.parents]), root]
        for directory in chain:
            info = directory.lstat()
            if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o022:
                raise ValueError('FORMAL_MAC_ROOT_UNSAFE')
            if info.st_dev != mounted.st_dev:
                # A nested mount (another volume) is not the pinned SSD clone.
                raise ValueError('FORMAL_MAC_VOLUME_MISMATCH')
        if clone.lstat().st_ino != pinned_clone:
            raise ValueError('FORMAL_MAC_DIRECTORY_PIN_MISMATCH')
    except FileNotFoundError:
        raise ValueError('FORMAL_MAC_ROOT_MISSING') from None
    except PermissionError:
        raise ValueError('FORMAL_MAC_ROOT_UNREADABLE') from None
    require_independent_git(clone, mounted.st_dev)
    _MAC_VERIFIED_DEVICE, _MAC_VERIFIED_CLONE_INODE = mounted.st_dev, pinned_clone
    return root, volume_id


def require_output_outside_formal(target):
    """Mac outputs (runs, snapshots, diagnostics, packets, cards) never land in a formal clone."""
    def physical(value):
        value = Path(os.path.abspath(value))
        parent = value
        while not os.path.lexists(parent) and parent != parent.parent:
            parent = parent.parent
        return Path(os.path.realpath(parent)) / value.relative_to(parent)
    home = Path(pwd.getpwuid(os.getuid()).pw_dir)
    out = physical(target)
    for runtime in (MAC_FORMAL_CLONE, home / 'app/jcv-podcast'):
        try:
            root = physical(runtime)
        except OSError:
            root = Path(os.path.abspath(runtime))
        if out == root or root in out.parents:
            raise ValueError('FORMAL_OUTPUT_INSIDE_RUNTIME')
    return out


def source_context(mac_local):
    if mac_local:
        if platform.system() != 'Darwin':
            raise ValueError('FORMAL_MAC_ONLY')
        # No root override, including HOME. Source is the pinned independent
        # formal clone on the approved SSD volume, not the feed release or a development tree.
        home = Path(pwd.getpwuid(os.getuid()).pw_dir)
        if not home.is_absolute():
            raise ValueError('FORMAL_MAC_ROOT_UNSAFE')
        host = require_mac_host(home)
        root, volume_id = require_mac_formal_root(host)
        return {'kind': MAC_LOCAL, 'host_uuid_sha256': hashlib.sha256(host.bytes).hexdigest(),
                'volume_uuid_sha256': volume_id, 'root': str(root)}, root
    identity = {}
    for key in IDENTITY:
        req = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/' + key,
                                     headers={'Metadata-Flavor': 'Google'})
        with urllib.request.urlopen(req, timeout=6) as response:
            identity[key] = response.read().decode()
    if identity != IDENTITY:
        raise ValueError('FORMAL_IDENTITY_MISMATCH')
    return identity, ROOT.resolve(strict=True)


def open_original(root, path, mac_local):
    if not mac_local:
        return path.open('rb')
    # A publisher may rename files while we read. Do not follow a newly inserted
    # link outside the authorized tree even between path validation and open.
    device, clone_inode = _MAC_VERIFIED_DEVICE, _MAC_VERIFIED_CLONE_INODE
    if device is None or clone_inode is None or root != MAC_FORMAL_ROOT:
        raise ValueError('FORMAL_MAC_ROOT_NOT_VERIFIED')
    clone_index = len(MAC_FORMAL_CLONE.parts) - 2  # loop index of the clone directory itself
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    directory = os.open(root.anchor, flags)
    try:
        parts = path.relative_to(root).parts
        below = len(MAC_FORMAL_VOLUME.parts) - 1  # components from the volume mount down
        for index, part in enumerate((*root.parts[1:], *parts[:-1])):
            child = os.open(part, flags, dir_fd=directory)
            os.close(directory)
            directory = child
            # Every opened directory at/below the mount stays on the verified volume.
            if index + 1 >= below:
                opened = os.fstat(directory)
                if opened.st_dev != device:
                    raise ValueError('FORMAL_MAC_VOLUME_MISMATCH')
                # The opened clone directory is the HA-pinned one, not a same-named replacement.
                if index == clone_index and opened.st_ino != clone_inode:
                    raise ValueError('FORMAL_MAC_DIRECTORY_PIN_MISMATCH')
        source = os.fdopen(os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory), 'rb')
        info = os.fstat(source.fileno())
        if not stat.S_ISREG(info.st_mode):
            source.close()
            raise ValueError('SOURCE_NOT_REGULAR: ' + path.relative_to(root).as_posix())
        if info.st_dev != device:
            source.close()
            raise ValueError('FORMAL_MAC_VOLUME_MISMATCH')
        return source
    finally:
        os.close(directory)


def compatible_friday_registry_publish(raw, episode, expected):
    """Standalone reader counterpart of compatibleFridayPublishOnlyRegistrySha.

    Both implementations run the shared friday-brief-registry-publish contract.
    Reconstruct only the preceding Wednesday status, never a card projection.
    """
    try:
        if not re.fullmatch(r'ep[1-9][0-9]*', episode) or int(episode[2:]) < 60:
            return False
        registry = json.loads(raw)
        own = registry['episodes'][episode]
        previous = registry['episodes'][f'ep{int(episode[2:]) - 1}']
        if registry['active_episode'] != episode or own['slot_type'] != 'fri' \
                or previous['slot_type'] != 'wed' or previous['status'] != 'published':
            return False
        dates = [own['air_date'], previous['air_date']]
        if any(not isinstance(day, str) or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', day) for day in dates):
            return False
        friday, wednesday = map(datetime.date.fromisoformat, dates)
        if friday.weekday() != 4 or wednesday.weekday() != 2 or (friday - wednesday).days != 2:
            return False
        canonical = lambda value: (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
        # Even whitespace/duplicate-key changes must fail, not be normalized away.
        if canonical(registry) != raw:
            return False
        previous['status'] = 'in_production'
        reconstructed = canonical(registry)
        return hashlib.sha256(reconstructed).hexdigest() == expected.get('sha256') \
            and ('bytes' not in expected or len(reconstructed) == expected['bytes'])
    except (KeyError, TypeError, ValueError, UnicodeError):
        return False


def collect(request, *, mac_local=False, on_episode=None, mainline_only=False, on_brief_present=None):
    identity, root = source_context(mac_local)
    files, gaps, card_gaps, visited = [], [], [], set()
    total = card_total = 0
    over_capacity = {}
    over_capacity_pins = {}
    deferred_brief_pdfs = []
    deferred_glob_pdfs = []

    card_only = set()

    def add_raw(relative, card=False, expected=None, required=False, capacity_stop=False, capacity_gap=False):
        nonlocal total, card_total
        omissions = card_gaps if card else gaps
        if not isinstance(relative, str) or '\\' in relative or any(ord(c) < 32 for c in relative) \
                or relative.startswith('/') or any(p in ('', '.', '..') for p in relative.split('/')):
            raise ValueError('SOURCE_PATH_ESCAPE')
        if mac_local and (Path(relative).suffix not in BATCH_EXTENSIONS
                          or any(p.startswith('.') for p in relative.split('/'))):
            raise ValueError('SOURCE_PATH_ESCAPE')
        if required == 'if_present':
            probe = root / relative
            required = probe.exists() or probe.is_symlink()
        if relative in visited:
            row = next((r for r in files if r['path'] == relative), None)
            if required and row is None:
                if relative in over_capacity:
                    if capacity_gap:
                        if expected and relative in over_capacity_pins:
                            pin_bytes, pin_sha = over_capacity_pins[relative]
                            if pin_sha != expected.get('sha256') or ('bytes' in expected and pin_bytes != expected['bytes']):
                                raise ValueError('SOURCE_REFERENCE_BINDING_MISMATCH: ' + relative)
                        return
                    raise ValueError('SOURCE_CAPACITY_EXCEEDED: ' + over_capacity[relative])
                raise ValueError('SOURCE_REQUIRED_NOT_COLLECTED: ' + relative)
            if capacity_stop and row is None and relative in over_capacity:
                raise ValueError('SOURCE_CAPACITY_EXCEEDED: ' + over_capacity[relative])
            if row and expected and (row['sha256'] != expected.get('sha256') or
                                      ('bytes' in expected and row['bytes'] != expected['bytes'])):
                raise ValueError('SOURCE_REFERENCE_BINDING_MISMATCH: ' + relative)
            return
        visited.add(relative)
        path = root / relative
        if path.is_absolute() and (path == root or root not in path.parents):
            raise ValueError('SOURCE_PATH_ESCAPE')
        if any(p.is_symlink() for p in [path, *path.parents] if p != root and root in p.parents):
            if required: raise ValueError('SOURCE_REQUIRED_SYMLINK: ' + relative)
            omissions.append(relative + ':symlink'); return
        if not path.is_file():
            if required: raise ValueError('SOURCE_REQUIRED_MISSING: ' + relative)
            omissions.append(relative + ':missing'); return
        size = path.stat().st_size
        file_limit, total_limit = (MAX_CARD_FILE, MAX_CARD_TOTAL) if card else (MAX_FILE, MAX_TOTAL)
        projected = (card_total if card else total) + size
        if size > file_limit or projected > total_limit or len(files) >= MAX_FILES:
            # Same stop as before; the reason now carries the actual MiB against the limit.
            detail = capacity_detail(relative, f'{mib(size)}/{mib(file_limit)} MiB per file' if size > file_limit else
                                     f'{mib(projected)}/{mib(total_limit)} MiB' if projected > total_limit else
                                     f'files {len(files) + 1}/{MAX_FILES}; {mib(projected)}/{mib(total_limit)} MiB')
            if (required and not capacity_gap) or capacity_stop: raise ValueError('SOURCE_CAPACITY_EXCEEDED: ' + detail)
            if capacity_gap and expected:
                if 'bytes' in expected and size != expected['bytes']:
                    raise ValueError('SOURCE_REFERENCE_BINDING_MISMATCH: ' + relative)
                hasher, seen = hashlib.sha256(), 0
                with open_original(root, path, mac_local) as source:
                    while True:
                        chunk = source.read(min(CHUNK_BYTES, size - seen + 1))
                        if not chunk: break
                        seen += len(chunk)
                        if seen > size: raise ValueError('SOURCE_CHANGED_DURING_READ: ' + relative)
                        hasher.update(chunk)
                if seen != size:
                    raise ValueError('SOURCE_CHANGED_DURING_READ: ' + relative)
                digest = hasher.hexdigest()
                if digest != expected.get('sha256'):
                    raise ValueError('SOURCE_REFERENCE_BINDING_MISMATCH: ' + relative)
                over_capacity_pins[relative] = (size, digest)
            over_capacity[relative] = detail
            omissions.append(relative + ':capacity'); return
        # Bounded read even if a producer grows the file between stat and read.
        with open_original(root, path, mac_local) as source:
            raw = source.read(size + 1)
        if len(raw) != size:
            raise ValueError('SOURCE_CHANGED_DURING_READ: ' + relative)
        digest = hashlib.sha256(raw).hexdigest()
        if expected and (digest != expected.get('sha256') or ('bytes' in expected and size != expected['bytes'])):
            raise ValueError('SOURCE_REFERENCE_BINDING_MISMATCH: ' + relative)
        with open_original(root, path, mac_local) as source:
            check = source.read(size + 1)
        if hashlib.sha256(check).hexdigest() != digest:
            raise ValueError('SOURCE_CHANGED_DURING_READ: ' + relative)
        if card: card_total += len(raw)
        else: total += len(raw)
        if card: card_only.add(relative)
        files.append({'path': relative, 'bytes': len(raw), 'sha256': digest,
                      'base64': base64.b64encode(raw).decode(),
                      'readback': {'host': MAC_LOCAL if mac_local else identity['instance/name'],
                                   'project': 'jcv-podcast' if mac_local else identity['project/project-id'],
                                   'path': str(path) if mac_local else '/home/chenkuichen/app/jcv-podcast/podcast/' + relative,
                                   'sha256': digest, 'validation': 'formal-readonly-original-bytes; no external verification'}})

    def add(relative, card=False, expected=None, required=False):
        if not card:
            return add_raw(relative, expected=expected, required=required)
        try:
            return add_raw(relative, card=True, expected=expected)
        except Exception as error:
            reason = ('escape' if 'SOURCE_PATH_ESCAPE' in str(error) else
                      'sha_mismatch' if 'SOURCE_REFERENCE_BINDING_MISMATCH' in str(error) else 'read_error')
            card_gaps.append(str(relative) + ':' + reason)
            # A later reference can invalidate a card-only raw read, never a research original.
            if relative in card_only:
                files[:] = [row for row in files if row['path'] != relative]
                card_only.discard(relative)

    def collected_raw(relative):
        row = next((row for row in files if row['path'] == relative), None)
        if row is None:
            raise ValueError('TRANSCRIPT_ORIGINAL_NOT_COLLECTED: ' + relative)
        return base64.b64decode(row['base64'])

    add('episode-registry.json', required=True)
    registry = json.loads(base64.b64decode(files[0]['base64']))
    if request.get('episode', 'auto') == 'auto':
        matches = [key for key, value in registry['episodes'].items()
                   if value.get('air_date') == request['air_date'] and value.get('status') != 'cancelled']
        if not matches:
            raise ValueError('REGISTRY_TARGET_MISSING: ' + request['air_date'] +
                             ' ' + request['slot'] + '; waiting for upstream episode initialization')
        if len(matches) != 1:
            raise ValueError('REGISTRY_DATE_AMBIGUOUS')
        episode = matches[0]
    else:
        episode = request['episode']
    if not __import__('re').fullmatch(r'ep[1-9][0-9]*', episode):
        raise ValueError('INVALID_EPISODE')
    if episode not in registry['episodes']:
        raise ValueError('REGISTRY_TARGET_MISSING: ' + request['air_date'] +
                         ' ' + request['slot'] + '; waiting for upstream episode initialization')
    entry = registry['episodes'][episode]
    if request.get('require_active', True) and registry['active_episode'] != episode:
        raise ValueError('ACTIVE_EPISODE_MISMATCH')
    if entry['air_date'] != request['air_date'] or entry['slot_type'] != request['slot']:
        raise ValueError('REGISTRY_DATE_OR_SLOT_MISMATCH')
    if mac_local:
        if type(entry.get('episode')) is not int or entry['episode'] != int(episode[2:]):
            raise ValueError('REGISTRY_EPISODE_NUMBER_MISMATCH')
        if entry.get('status') == 'published':
            if on_episode is not None:
                on_episode(episode)
            raise ValueError('EPISODE_ALREADY_PUBLISHED')
        if entry.get('status') != 'in_production':
            raise ValueError('CURRENT_WRITABLE_FORMAL_EPISODE_REQUIRED')
    if on_episode is not None:
        on_episode(episode)
    research_brief = f'{episode}/cowork/brief.research.json'
    brief_present = (root / research_brief).exists() or (root / research_brief).is_symlink()
    if on_brief_present is not None:
        on_brief_present(brief_present)
    card_plan = set()

    def snapshot():
        # Reject a collection whose registry changed while reading; no mixed episode snapshot.
        registry_row = files[0]
        with open_original(root, root / 'episode-registry.json', mac_local) as source:
            if hashlib.sha256(source.read(registry_row['bytes'] + 1)).hexdigest() != registry_row['sha256']:
                raise ValueError('SOURCE_CHANGED_DURING_READ: episode-registry.json' if mac_local
                                 else 'REGISTRY_CHANGED_DURING_COLLECTION')
        return {'schema': 'drive-formal-snapshot/v1', 'at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                'identity': identity, 'active_episode': registry['active_episode'], 'episode': episode,
                'registry_entry': entry, 'files': files, 'gaps': gaps, 'card_gaps': card_gaps, 'card_plan_paths': sorted(card_plan), 'writes': 0, 'models': 0}

    mainline_paths = (tuple(f'{episode}/{name}' for name in (MAINLINE_ISSUANCE, MAINLINE_SETTLEMENT))
                      if entry['slot_type'] == 'fri' else ())

    def collect_mainline(pins):
        # This is the only route for the decision. Neither a brief nor a card
        # reference may re-add a rejected original or recurse into its research.
        nonlocal card_total
        for relative in mainline_paths:
            try:
                try:
                    (root / relative).lstat()
                except FileNotFoundError:
                    continue
                add_raw(relative, card=True, required=True, expected=pins.get(relative))
                # A FROZEN file can still be rolled back until the journal commits.
                journal = root / 'data/mainline-jobs' / episode / 'commit-journal.json'
                if relative == mainline_paths[0]:
                    if any(p.is_symlink() for p in (journal, *journal.parents) if root in p.parents):
                        raise ValueError('SOURCE_MAINLINE_COMMIT_UNSAFE')
                    try:
                        journal.lstat()
                    except FileNotFoundError:
                        pass  # Older issuances have no journal.
                    else:
                        with open_original(root, journal, mac_local) as handle:
                            commit = json.loads(handle.read(65536))
                        if not isinstance(commit, dict) or commit.get('phase') != 'COMMITTED':
                            raise ValueError('SOURCE_MAINLINE_COMMIT_PENDING')
                        if commit.get('issuance_path') != relative or commit.get('issuance_sha256') != files[-1]['sha256']:
                            raise ValueError('SOURCE_MAINLINE_COMMIT_MISMATCH')
                card_plan.add(relative)
            except (ValueError, OSError, RecursionError):
                if mainline_only:
                    raise
                if relative in card_only:
                    card_total -= files.pop()['bytes']
                    card_only.remove(relative)
                card_gaps.append('研究主線名單未發行（原件讀取或發行驗證未通過）')
            break
        visited.update(mainline_paths)

    if mainline_only:
        if request.get('without_brief') is not None:
            raise ValueError('WITHOUT_BRIEF_NOT_ALLOWED_FOR_MAINLINE')
        if not mainline_paths:
            raise ValueError('FRIDAY_MAINLINE_ONLY')
        collect_mainline({})
        return snapshot()
    # Reserve the research budget for bound core originals and selected transcripts first.
    # Supplement globs and context references may only use the remaining capacity.
    without_brief = request.get('without_brief')
    if without_brief is not None:
        if not isinstance(without_brief, str) or not re.fullmatch(
                r'[A-Z][A-Z0-9_]{3,95}(?:: [^\r\n\x00-\x1f\\]{1,400})?', without_brief):
            raise ValueError('WITHOUT_BRIEF_REASON_INVALID')
        if not brief_present:
            raise ValueError('WITHOUT_BRIEF_REQUIRES_PRESENT_BRIEF')
        brief = {}
        gaps.append(f'{research_brief}: 研究重點核對不過，先不送（{without_brief}）')
    else:
        add(research_brief, required=brief_present)
        brief = json.loads(collected_raw(research_brief)) if any(row['path'] == research_brief for row in files) else {}
    mainline_pins = {}
    for ref in brief.get('required_inputs', []):
        relative = ref.get('path')
        if relative in mainline_paths:
            mainline_pins[relative] = ref
            continue
        if isinstance(relative, str) and relative not in METHOD_FILES and not relative.startswith(('tools/', 'vendor/', '.')) \
                and not (entry['slot_type'] == 'fri' and relative == f'{episode}/sector-board.json'):
            if relative == 'episode-registry.json' and entry['slot_type'] == 'fri' \
                    and compatible_friday_registry_publish(collected_raw(relative), episode, ref):
                # Keep the actual collected registry bytes/SHA for transport and
                # final drift checks; the brief and its original pin stay intact.
                continue
            if Path(relative).suffix == '.pdf':
                deferred_brief_pdfs.append((relative, ref, 'if_present'))
                continue
            add(relative, expected=ref, required=(root / relative).exists() or (root / relative).is_symlink())
    # Only the selected actual transcript may stand for a previous episode.
    previous = entry.get('previous_published_episode')
    for _ in range(2):
        if not previous or previous not in registry['episodes']: break
        if registry['episodes'][previous].get('status') != 'published':
            raise ValueError('PRIOR_TRANSCRIPT_EPISODE_NOT_PUBLISHED')
        pointer_rel = f'{previous}/transcript-authority.json'
        add(pointer_rel, required=(root / pointer_rel).exists())
        if any(row['path'] == pointer_rel for row in files):
            pointer = json.loads(collected_raw(pointer_rel))
            generation = pointer.get('generation')
            if pointer.get('episode') != previous or not isinstance(generation, int) or generation < 1:
                raise ValueError('TRANSCRIPT_POINTER_INVALID')
            selection_rel = f'{previous}/transcript-selection.g{generation}.json'
            if pointer.get('selection', {}).get('path') != selection_rel:
                raise ValueError('TRANSCRIPT_SELECTION_PATH_INVALID')
            add(selection_rel, required=True)
            selection_raw = collected_raw(selection_rel)
            if hashlib.sha256(selection_raw).hexdigest() != pointer['selection'].get('sha256'):
                raise ValueError('TRANSCRIPT_SELECTION_DRIFT')
            selection = json.loads(selection_raw)
            selected = selection.get('selected', {})
            selected_rel = selected.get('path')
            if selection.get('episode') != previous or selection.get('review_status') not in {'human_reviewed', 'asr_draft', 'unknown'} \
                    or not isinstance(selected_rel, str) or not selected_rel.startswith(previous + '/') \
                    or '..' in Path(selected_rel).parts:
                raise ValueError('TRANSCRIPT_SELECTED_INVALID')
            add(selected_rel, required=True)
            selected_raw = collected_raw(selected_rel)
            if hashlib.sha256(selected_raw).hexdigest() != selected.get('sha256') or len(selected_raw) != selected.get('bytes'):
                raise ValueError('TRANSCRIPT_SELECTED_DRIFT')
            # Carry the selected transcript's producer evidence, without audio or ASR execution.
            receipt = selection.get('provenance', {}).get('transcript_receipt')
            if receipt is not None:
                receipt_rel = f'{previous}/transcript-receipt.json'
                if not isinstance(receipt, dict) or receipt.get('path') != receipt_rel:
                    raise ValueError('TRANSCRIPT_RECEIPT_PATH_INVALID')
                add(receipt_rel, expected=receipt, required=True)
                evidence = json.loads(collected_raw(receipt_rel))
                for ref in evidence.get('episode_inputs', []):
                    relative = ref.get('path')
                    if not isinstance(relative, str) or not relative.startswith(previous + '/') \
                            or Path(relative).suffix != '.json':
                        raise ValueError('TRANSCRIPT_RECEIPT_REFERENCE_INVALID')
                    add(relative, expected=ref, required=True)
        previous = registry['episodes'][previous].get('previous_published_episode')
    collect_mainline(mainline_pins)
    # Fixed-unit materials are independent of brief and card-template completeness.
    for name in ('每週台股大小事/calendar-feed.json', '每週台股大小事/calendar.json', 'calendar.json'):
        add(episode + '/' + name)
    same = sorted([(k, v) for k, v in registry['episodes'].items()
                   if v.get('slot_type') == entry['slot_type'] and v.get('status') == 'published'
                   and v['air_date'] < entry['air_date']], key=lambda pair: pair[1]['air_date'])
    if same and sum(v['air_date'] == same[-1][1]['air_date'] for _, v in same) != 1:
        gaps.append('PREVIOUS_SAME_TYPE_AMBIGUOUS: ' + entry['slot_type'])
        same = []
    if same:
        for name in ('event-forward-register.json', '每週台股大小事/card-data.json'):
            add(same[-1][0] + '/' + name)
    # Episode supplements are non-core; overflow remains an explicit omission.
    for relative in ['weekly-scorecard-delivery.json'] + (['sector-board.json'] if entry['slot_type'] == 'wed' else []):
        add(f'{episode}/{relative}')
    for pattern in ['audience-brief.json', 'editorial-intake*.json', 'recording-market-pack.json', 'market-pack.json',
                    'weekly-scorecard-*-data.json', 'weekly-scorecard-*-data.csv',
                    'weekly-scorecard-*-weekly-scan.json', 'weekly-scorecard-*-cumulative-scan.json',
                    'reveal-*.json', 'verdicts.computed.json', 'event-*.json', 'calls*.json',
                    'predictions*.json', 'holdings-source.md', 'calendar*.json', 'calendar*.md', 'weekly-taiwan-watch*.json', 'cowork/shared-research.json', 'cowork/brief.writing.json',
                    'cowork/staged/research-pack.md', 'research.md', 'editorial-thesis.md',
                    'editorial-intake-sources/**/*', 'biaotai-preview/*']:
        for path in sorted((root / episode).glob(pattern)):
            if path.suffix in EXTENSIONS and path.is_file():
                relative = str(path.relative_to(root))
                if path.suffix == '.pdf':
                    deferred_glob_pdfs.append(relative)
                else:
                    add(relative)
    for relative in ['holdings-disclosure-ledger.json', 'predictions.json', 'event-horizon.json',
                     'review/error-ledger.jsonl', 'data/industry-map-series-state.json', 'data/industry-map-curriculum.json', 'industry-map-roadmap.md']:
        add(relative)
    ambush_result = f'data/ambush-results/{episode}.md'
    if (root / ambush_result).exists() or (root / ambush_result).is_symlink():
        add(ambush_result)
    # Brief is the producer's source map. Follow only named, bounded P3 files; no external checkout.
    for row in list(files):
        if row['path'].endswith(('brief.research.json', 'brief.writing.json')):
            brief = json.loads(base64.b64decode(row['base64']))
            def follow(value):
                if isinstance(value, dict):
                    relative = value.get('path')
                    if relative in mainline_paths or (entry['slot_type'] == 'fri' and relative == f'{episode}/sector-board.json'):
                        relative = None
                    if isinstance(relative, str) and not Path(relative).is_absolute() and '..' not in Path(relative).parts:
                        if Path(relative).suffix in EXTENSIONS and relative not in METHOD_FILES and not relative.startswith(('tools/', 'vendor/', '.')):
                            raw_route_input = relative.startswith(episode + '/') and (
                                relative.endswith(('/friday-release-route.json', '/biaotai-raw-scan.json',
                                                   '/biaotai-raw-scan.complete.json'))
                                or '/research-mainline-trading-calendar-' in relative)
                            expected = value if raw_route_input and isinstance(value.get('sha256'), str) else None
                            if Path(relative).suffix == '.pdf':
                                deferred_brief_pdfs.append((relative, expected, False))
                            else:
                                add(relative, expected=expected)
                    for item in value.values(): follow(item)
                elif isinstance(value, list):
                    for item in value: follow(item)
            follow(brief)
    if entry['slot_type'] == 'fri':
        prior = sorted([(k, v) for k, v in registry['episodes'].items()
                        if v.get('slot_type') == 'fri' and v['air_date'] < entry['air_date']
                        and v.get('status') != 'cancelled'], key=lambda item: item[1]['air_date'], reverse=True)
        if prior and sum(v['air_date'] == prior[0][1]['air_date'] for _, v in prior) > 1:
            raise ValueError('PREVIOUS_FRIDAY_AMBIGUOUS')
        elif prior:
            prev = prior[0][0]
            # Previous Friday's published calls: a present original that passes the usual path,
            # symlink and regular-file checks is never dropped for capacity and then read as {};
            # it stops the run. Absent, linked or corrupt: unchanged from before.
            add_raw(prev + '/published-calls.json', capacity_stop=True)
            found = next((r for r in files if r['path'] == prev + '/published-calls.json'), None)
            published = json.loads(base64.b64decode(found['base64'])) if found else {}
            names = ['event-forward-register.json']
            if published.get('source') != 'owner-ruled-card' or published.get('verdict_source') != 'recorded':
                names += ['frozen-calls.json', 'forecast-contracts.json']
            for name in names: add(prev + '/' + name)
            add(prev + '/每週台股大小事/card-data.json')
    # Research PDFs are collected last (brief order first, then remaining episode globs) so
    # oversized PDFs degrade to explicit capacity gaps instead of dropping core originals.
    for relative, expected, required in deferred_brief_pdfs:
        add_raw(relative, expected=expected, required=required, capacity_gap=True)
    for relative in deferred_glob_pdfs:
        add_raw(relative, capacity_gap=True)
    # Card inputs have an exact path plan; no directory enumeration or recursive suffix allowance.
    # Errors in this optional material lane must never discard the research snapshot.
    def card_json(relative):
        row = next((r for r in files if r['path'] == relative), None)
        if not row: return None
        try:
            return json.loads(base64.b64decode(row['base64']))
        except Exception:
            card_gaps.append(relative + ':invalid')
            return None

    def canonical_card(relative):
        if not isinstance(relative, str): return None
        normalized = posixpath.normpath(relative)
        if normalized != relative or relative.startswith('/') or '\\' in relative \
                or any(ord(c) < 32 for c in relative) or any(p in ('', '.', '..') for p in relative.split('/')):
            card_gaps.append(relative + ':escape')
            return None
        return normalized

    def collect_cards():
        same_type = sorted([(key, value) for key, value in registry['episodes'].items()
                            if value.get('slot_type') == entry['slot_type'] and value.get('status') != 'cancelled'
                            and type(value.get('episode')) is int and value['episode'] < int(episode[2:])
                            and value['air_date'] < entry['air_date']], key=lambda pair: pair[1]['air_date'])
        ambiguous = same_type and sum(v['air_date'] == same_type[-1][1]['air_date'] for _, v in same_type) != 1
        if ambiguous: card_gaps.append('CARD_PREDECESSOR:ambiguous')
        card_episodes = [episode] + ([same_type[-1][0]] if same_type and not ambiguous else [])
        series = CARD_SERIES[entry['slot_type']]

        owner_refs = {}

        def named_path(relative):
            relative = canonical_card(relative)
            if relative is None: return None
            parts = relative.split('/')
            if relative == 'holdings-disclosure-ledger.json': return relative
            if parts[0] not in card_episodes or any(p.startswith('.') for p in parts): return None
            if len(parts) == 2 and Path(relative).suffix in {'.json', '.csv', '.md', '.txt'}:
                return relative
            if relative in owner_refs: return relative
            if len(parts) != 3 or parts[1] not in series or any(p.startswith('.') for p in parts): return None
            suffix = Path(relative).suffix
            if suffix in {'.json', '.csv'}: return relative
            if suffix in {'.html', '.png', '.jpg', '.jpeg'} and parts[2].startswith(parts[0].upper() + '-') \
                    and not re.search(r'(?:^|[-_])(?:240|thumb)(?:[-_.]|$)', parts[2]):
                return relative
            return None

        def plan(relative, expected=None):
            relative = named_path(relative)
            if relative is None or relative in mainline_paths: return
            card_plan.add(relative)
            add(relative, card=True, expected=expected)

        def values(value):
            if isinstance(value, str): yield value
            elif isinstance(value, dict):
                for child in value.values(): yield from values(child)
            elif isinstance(value, list):
                for child in value: yield from values(child)

        for ep in card_episodes:
            plan(f'{ep}/published-calls.json') if entry['slot_type'] == 'fri' else None
            published = card_json(f'{ep}/published-calls.json') or {}
            owner = published.get('source') == 'owner-ruled-card'
            if owner:
                refs = published.get('source_refs')
                if published.get('episode') != ep.upper() or published.get('owner_ruling_id') != 'R075' \
                        or published.get('verdict_source') not in {'recorded', 'contract'} or not isinstance(refs, list) or not refs:
                    raise ValueError('OWNER_SNAPSHOT_INVALID')
                seen = set()
                for ref in refs:
                    relative = canonical_card(ref.get('path'))
                    if relative is None or relative in seen or not relative.startswith(ep + '/owner-ruled-card/') \
                            or len(relative.split('/')) != 3 or not re.fullmatch(r'[a-f0-9]{64}', ref.get('sha256', '')) \
                            or Path(relative).suffix not in {'.json', '.md', '.html', '.png'}:
                        raise ValueError('OWNER_REFERENCE_INVALID')
                    seen.add(relative); owner_refs[relative] = ref
                if published.get('card_source') not in seen or owner_refs[published['card_source']]['sha256'] != published.get('card_sha256'):
                    raise ValueError('OWNER_CARD_PIN_INVALID')
                for relative in seen: plan(relative, expected=owner_refs[relative])
                if published['verdict_source'] == 'contract':
                    for name in ('frozen-calls.json', 'forecast-contracts.json'):
                        relative = f'{ep}/owner-ruled-card/{name}'
                        if relative not in seen: raise ValueError('OWNER_CONTRACT_PIN_MISSING')
                        plan(f'{ep}/{name}', expected=owner_refs[relative])
            route_exists = (root/ep/'friday-release-route.json').exists()
            if route_exists: plan(f'{ep}/friday-release-route.json')
            delegated = (card_json(f'{ep}/friday-release-route.json') or {}).get('route') == 'app-owner-ruled'
            for name in CARD_ROOTS:
                if name == MAINLINE_SETTLEMENT and ep == episode: continue
                if name == 'friday-release-route.json' and not route_exists: continue
                if name in {'biaotai-raw-scan.json', 'biaotai-raw-scan.complete.json'} and not delegated: continue
                if delegated and not owner and name in {'frozen-calls.json', 'forecast-contracts.json'}: continue
                if owner and name in {'selection-finalization.json', MAINLINE_SETTLEMENT, 'biaotai-scan.json'}: continue
                if owner and published['verdict_source'] == 'recorded' and name in {'frozen-calls.json', 'forecast-contracts.json'}: continue
                if delegated and name in {'selection-finalization.json', MAINLINE_SETTLEMENT, 'biaotai-scan.json'}: continue
                if entry['slot_type'] == 'fri' and name == 'sector-board.json': continue
                if entry['slot_type'] == 'wed' and name not in {'deliverables.json', 'recording-binding.json', 'draft.md',
                        'broadcast-script.md', 'weekly-scorecard-delivery.json', 'sector-board.json'}: continue
                if name in {'draft.md', 'broadcast-script.md'} and not (root/ep/name).is_file(): continue
                plan(f'{ep}/{name}')
            weekly = card_json(f'{ep}/weekly-scorecard-delivery.json')
            ep_entry = registry['episodes'].get(ep, {})
            nominal_tue = None
            if isinstance(ep_entry.get('air_date'), str) and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', ep_entry['air_date']):
                nominal_tue = (datetime.date.fromisoformat(ep_entry['air_date']) - datetime.timedelta(days=1)).isoformat()
            no_trading = (
                entry['slot_type'] == 'wed'
                and isinstance(weekly, dict)
                and weekly.get('status') == 'NO_TRADING_WEEK'
                and weekly.get('episode') == ep
                and isinstance(weekly.get('window'), dict)
                and (nominal_tue is None or weekly['window'].get('nominal_tuesday') == nominal_tue)
            )
            end = weekly.get('window', {}).get('end') if isinstance(weekly, dict) else None
            if not no_trading and isinstance(end, str) and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', end):
                for suffix in ('json', 'csv'): plan(f'{ep}/weekly-scorecard-{end}-data.{suffix}')
            for directory in series:
                if entry['slot_type'] == 'fri': plan(f'{ep}/{directory}/card-data.json')
            declared = card_json(f'{ep}/deliverables.json')
            artifacts = declared.get('artifacts', {}) if isinstance(declared, dict) else {}
            for role, value in artifacts.items():
                if no_trading and role == 'weekly_scorecard': continue
                for relative in values(value):
                    if '{window_end}' in relative and isinstance(end, str): relative = relative.replace('{window_end}', end)
                    if relative.endswith(('.html', '.png', '.jpg', '.jpeg')):
                        plan(ep + '/' + relative)
        plan('holdings-disclosure-ledger.json')
        followed = set(mainline_paths)
        while True:
            rows = [r for r in files if r['path'] in card_plan - followed and r['path'].endswith('.json')]
            if not rows: break
            for row in rows:
                followed.add(row['path'])
                def follow(value):
                    if isinstance(value, dict):
                        if isinstance(value.get('path'), str) and isinstance(value.get('sha256'), str):
                            plan(value['path'], expected=value)
                        for child in value.values(): follow(child)
                    elif isinstance(value, list):
                        for child in value: follow(child)
                try: follow(card_json(row['path']))
                except Exception: card_gaps.append(row['path'] + ':invalid')
        # Font bytes are accepted only against the producer's SOURCE.json pins.
        catalog_path = 'vendor/fonts/SOURCE.json'
        card_plan.add(catalog_path); add(catalog_path, card=True)
        catalog = card_json(catalog_path)
        if not isinstance(catalog, dict) or not isinstance(catalog.get('files'), list):
            card_gaps.append(catalog_path + ':missing_or_invalid_pin_catalog')
            return
        for name in CARD_FONTS:
            if name == 'SOURCE.json': continue
            relative = 'vendor/fonts/' + name
            pins = [p for p in catalog['files'] if isinstance(p, dict) and p.get('file') == name]
            if len(pins) != 1 or not isinstance(pins[0].get('sha256'), str) \
                    or not re.fullmatch(r'[a-f0-9]{64}', pins[0]['sha256']):
                card_gaps.append(relative + ':missing_or_invalid_pin')
                continue
            card_plan.add(relative); add(relative, card=True, expected=pins[0])

    try: collect_cards()
    except Exception as error:
        card_gaps.append('CARD_PLAN_ERROR:' + type(error).__name__)
    return snapshot()


def transport_plan(snapshot):
    """Keep the established collector and optional bindings, but never send a huge frame."""
    return {**snapshot, 'files': [{k: v for k, v in row.items() if k != 'base64'}
                                 for row in snapshot['files']],
            'transport': {'chunk_bytes': CHUNK_BYTES, 'batch_bytes': BATCH_BYTES,
                          'max_file_bytes': max(MAX_FILE, MAX_CARD_FILE),
                          'max_total_bytes': MAX_TOTAL + MAX_CARD_TOTAL, 'max_files': MAX_FILES}}


def read_source_batch(request, *, mac_local=False):
    """Read pinned chunks only; a final verify-only pass rejects cross-batch drift."""
    identity, root = source_context(mac_local)
    rows = request.get('rows')
    verify = request.get('verify_only') is True
    if not isinstance(rows, list) or not rows or len(rows) > MAX_FILES:
        raise ValueError('SOURCE_BATCH_COUNT_LIMIT')
    if not verify and (len(rows) > 100 or sum(r.get('length', 0) for r in rows) > BATCH_BYTES):
        raise ValueError('SOURCE_BATCH_BYTES_LIMIT')

    def checked_path(row):
        relative = row.get('path')
        if not isinstance(relative, str) or '\\' in relative or relative.startswith('/') \
                or any(ord(c) < 32 for c in relative) \
                or any(p in ('', '.', '..') or p.startswith('.') for p in relative.split('/')) \
                or Path(relative).suffix not in BATCH_EXTENSIONS:
            raise ValueError('SOURCE_PATH_ESCAPE')
        path = root / relative
        if any(p.is_symlink() for p in (path, *path.parents) if p == root or root in p.parents):
            raise ValueError('SOURCE_REQUIRED_SYMLINK: ' + relative)
        if not path.is_file(): raise ValueError('SOURCE_REQUIRED_MISSING: ' + relative)
        if type(row.get('bytes')) is not int or not 0 <= row['bytes'] <= max(MAX_FILE, MAX_CARD_FILE) \
                or path.stat().st_size != row['bytes'] or not re.fullmatch(r'[a-f0-9]{64}', str(row.get('sha256'))):
            raise ValueError('SOURCE_CHANGED_DURING_READ: ' + relative)
        return path

    def check(row):
        path = checked_path(row)
        with open_original(root, path, mac_local) as source:
            raw = source.read(row['bytes'] + 1)
        if len(raw) != row['bytes'] or hashlib.sha256(raw).hexdigest() != row['sha256']:
            raise ValueError('SOURCE_CHANGED_DURING_READ: ' + row['path'])
        return path

    anchors = request.get('anchors', [])
    if not isinstance(anchors, list) or len(anchors) != 2 \
            or anchors[0].get('path') != 'episode-registry.json' \
            or not re.fullmatch(r'ep[1-9][0-9]*/cowork/brief.research.json', str(anchors[1].get('path'))):
        raise ValueError('SOURCE_BATCH_ANCHORS_INVALID')
    def check_anchor(row):
        if row.get('absent') is True:
            if set(row) != {'path', 'absent'} or row is not anchors[1]:
                raise ValueError('SOURCE_BATCH_ANCHORS_INVALID')
            missing = root / row['path']
            if any(p.is_symlink() for p in (missing, *missing.parents) if p == root or root in p.parents) or missing.exists():
                raise ValueError('SOURCE_ABSENT_ANCHOR_CHANGED: ' + row['path'])
        elif row.get('skipped_brief') is True:
            if set(row) != {'path', 'skipped_brief'} or row is not anchors[1]:
                raise ValueError('SOURCE_BATCH_ANCHORS_INVALID')
            present = root / row['path']
            if not (present.exists() or present.is_symlink()):
                raise ValueError('SOURCE_SKIPPED_BRIEF_MISSING: ' + row['path'])
        else: check(row)
    for row in anchors: check_anchor(row)
    unique = {row['path']: row for row in rows}
    batch_total = sum(row['bytes'] for row in unique.values())
    if batch_total > MAX_TOTAL + MAX_CARD_TOTAL:
        raise ValueError(f'SOURCE_CAPACITY_EXCEEDED: batch total ({mib(batch_total)}/{mib(MAX_TOTAL + MAX_CARD_TOTAL)} MiB)')
    for row in unique.values(): check(row)
    chunks = []
    if not verify:
        for row in rows:
            if type(row.get('offset')) is not int or type(row.get('length')) is not int \
                    or not 0 <= row['length'] <= CHUNK_BYTES or row['offset'] < 0 \
                    or row['offset'] + row['length'] > row['bytes']:
                raise ValueError('SOURCE_CHUNK_RANGE_INVALID: ' + row['path'])
            with open_original(root, checked_path(row), mac_local) as source:
                source.seek(row['offset']); raw = source.read(row['length'])
            if len(raw) != row['length']:
                raise ValueError('SOURCE_CHANGED_DURING_READ: ' + row['path'])
            chunks.append({**row, 'chunk_sha256': hashlib.sha256(raw).hexdigest(),
                           'base64': base64.b64encode(raw).decode()})
    for row in unique.values(): check(row)
    for row in anchors: check_anchor(row)
    return {'identity': identity, 'chunks': chunks, 'verified': list(unique),
            'verify_only': verify, 'writes': 0, 'models': 0}


def mac_stage(label, request):
    """Only structured, bounded diagnostics leave a local reader subprocess."""
    episode = None
    brief_present = False
    def bind(value):
        nonlocal episode
        episode = value
    def bind_brief(value):
        nonlocal brief_present
        brief_present = bool(value)
    try:
        if label == 'plan':
            if request.get('require_active') is not True:
                raise ValueError('MAC_HISTORICAL_SOURCE_DENIED')
            value = transport_plan(collect(request, mac_local=True, on_episode=bind, on_brief_present=bind_brief))
        else:
            value = read_source_batch(request, mac_local=True)
        return {'data': value}
    except Exception as error:
        kind = type(error).__name__
        temporary = False
        if isinstance(error, OSError):
            code = errno.errorcode.get(error.errno, 'UNKNOWN')
            reason = 'LOCAL_SOURCE_IO_' + code
            temporary = code in {'EAGAIN', 'EBUSY', 'ESTALE', 'ETIMEDOUT'}
        elif type(error) is ValueError:
            # Do not forward traceback, source bytes, arbitrary paths or envs.
            code, _, detail = str(error).partition(': ')
            reason = code if re.fullmatch(r'[A-Z][A-Z0-9_]{3,95}', code) else 'LOCAL_SOURCE_INVALID'
            if code in {'SOURCE_REQUIRED_MISSING', 'SOURCE_REQUIRED_SYMLINK', 'SOURCE_REQUIRED_NOT_COLLECTED',
                        'SOURCE_REFERENCE_BINDING_MISMATCH', 'SOURCE_CHANGED_DURING_READ',
                        'SOURCE_ABSENT_ANCHOR_CHANGED', 'SOURCE_NOT_REGULAR', 'SOURCE_CAPACITY_EXCEEDED'} \
                    and len(detail) <= 400 and not re.search(r'[\x00-\x1f\\]', detail) \
                    and all(part and not part.startswith('.') for part in detail.split('/')):
                reason += ': ' + detail
        else:
            reason = 'LOCAL_SOURCE_JSON_INVALID' if isinstance(error, (json.JSONDecodeError, UnicodeError)) else 'LOCAL_SOURCE_INVALID'
        err = {'reason': reason, 'episode': episode, 'error_type': kind, 'temporary': temporary}
        if brief_present:
            err['brief_present'] = True
        return {'error': err}
