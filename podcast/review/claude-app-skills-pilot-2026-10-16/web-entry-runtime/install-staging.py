#!/usr/bin/env python3
"""限 staging 的一次性安裝草稿；只由 operator 以 root 執行。

用法：python3 install-staging.py PLAN.json --plan-sha256 SHA256
plan: schemaVersion=1, sharedContext={revision,stateSha256}, target=TARGET,
code/inputs={path,sha256,files:[{path,bytes,sha256}]}, browserPath,
node={path:'/opt/jcv-podcast-web-sandbox/node/<sha256>/node',sha256,version},
site={sha256,p4Snippets:[{path,sha256}]}。所有 pins 必須由主責先凍結。
files 必須列出 archive 全部 regular files；inputs 必含 manifest.json，不接受 links。
archive 路徑各層須 root-owned 且不可 group/other 寫入（不能放 /tmp）。
草稿不啟用開機自動啟動、不移除 lock、不呼叫模型或外部內容服務。
"""

import argparse
import base64
import contextlib
import gzip
import hashlib
import json
import os
import pathlib
import pwd
import re
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request

TARGET = {"instance/name": "jcv-staging", "project/project-id": "jcv-code-dev-20261005", "instance/id": "3948745368206475401"}
ROOT = pathlib.Path("/srv/jcv-podcast-web-sandbox")
RELEASES = pathlib.Path("/opt/jcv-podcast-web-sandbox/releases")
SITE_LINK = pathlib.Path("/etc/nginx/sites-enabled/imap-staging.conf")
SITE = pathlib.Path("/etc/nginx/sites-available/imap-staging.conf")
SNIPPET = pathlib.Path("/etc/nginx/snippets/podcast-web-sandbox.conf")
AUTH = pathlib.Path("/etc/nginx/conf.d/podcast-web-sandbox-auth.conf")
UNIT = pathlib.Path("/etc/systemd/system/jcv-podcast-web-sandbox.service")
SERVICE = "jcv-podcast-web-sandbox.service"
USER = "podcast-web-sandbox"
RECEIPT = pathlib.Path("/var/lib/jcv-podcast-web-sandbox/install-receipt.json")
HTPASSWD = pathlib.Path("/etc/nginx/auth/imap-staging.htpasswd")
INCLUDE = b"\n    include /etc/nginx/snippets/podcast-web-sandbox.conf;\n"
SHA = re.compile(r"[0-9a-f]{64}\Z")
SHARED = "/home/chenkuichen/.config/jcv-development/shared-context.py"
MAX_FILES, MAX_FILE_BYTES, MAX_TOTAL_BYTES = 100000, 256 * 1024**2, 4 * 1024**3


class BoundedTarInfo(tarfile.TarInfo):
    @classmethod
    def frombuf(cls, buf, encoding, errors):
        entry = super().frombuf(buf, encoding, errors)
        allowed = (tarfile.REGTYPE, tarfile.AREGTYPE, tarfile.DIRTYPE, tarfile.XHDTYPE, tarfile.XGLTYPE, tarfile.GNUTYPE_LONGNAME)
        require(entry.type in allowed and 0 <= entry.size <= MAX_FILE_BYTES, "RAW_TAR_TYPE_OR_SIZE_LIMIT")
        if entry.type in (tarfile.XHDTYPE, tarfile.XGLTYPE, tarfile.GNUTYPE_LONGNAME):
            require(entry.size <= 65536, "TAR_METADATA_LIMIT")
        if entry.isdir():
            require(entry.size == 0, "DIRECTORY_PAYLOAD_NOT_ALLOWED")
        return entry


class BoundedReader:
    def __init__(self, source):
        self.source, self.read_bytes = source, 0

    def read(self, size):
        require(0 <= size <= MAX_FILE_BYTES, "TAR_READ_SIZE_LIMIT")
        data = self.source.read(size)
        self.read_bytes += len(data)
        require(self.read_bytes <= MAX_TOTAL_BYTES + 128 * 1024**2, "DECOMPRESSED_ARCHIVE_LIMIT")
        return data


@contextlib.contextmanager
def open_tar(archive):
    trusted_root_path(archive)
    with gzip.open(archive, "rb") as compressed:
        with tarfile.open(fileobj=BoundedReader(compressed), mode="r|", tarinfo=BoundedTarInfo) as tar:
            yield tar


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def command(*args, timeout=30):
    # 不回印 stdout/stderr，避免既有服務輸出憑證；只留下命令名稱與 rc。
    result = subprocess.run(args, capture_output=True, timeout=timeout, env={"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"})
    require(result.returncode == 0, "COMMAND_FAILED:" + args[0] + ":" + str(result.returncode))
    return result.stdout


def no_links(path):
    path = pathlib.Path(path)
    require(path.is_absolute(), "ABSOLUTE_LOCAL_PATH_REQUIRED")
    require(".." not in path.parts, "DOTDOT_LOCAL_PATH")
    for part in [*reversed(path.parents), path]:
        if part.exists() or part.is_symlink():
            require(not part.is_symlink(), "SYMLINK_LOCAL_PATH")
    return path


def regular(path):
    path = no_links(path)
    require(stat.S_ISREG(path.stat().st_mode), "REGULAR_FILE_REQUIRED")
    return path


def trusted_root_path(path):
    path = no_links(path)
    for component in [*reversed(path.parents), path]:
        info = component.stat()
        require(info.st_uid == 0 and not info.st_mode & 0o022, "ROOT_PATH_CHAIN_NOT_TRUSTED")
    return path


def assert_site_link():
    # native receipt 的唯一允許 link；保留 link，只 CAS sites-available 原文。
    require(SITE_LINK.is_symlink() and SITE_LINK.lstat().st_uid == 0 and SITE_LINK.resolve(strict=True) == SITE, "STAGING_SITE_LINK_MISMATCH")
    for path in (SITE_LINK.parent, SITE):
        no_links(path)
        for component in [*path.parents, path]:
            info = component.stat()
            require(info.st_uid == 0 and not info.st_mode & 0o022, "STAGING_SITE_PATH_NOT_TRUSTED")


def trusted_node(spec):
    # 主責先把只讀副本放到獨立 namespace；不採用或修改既有 Node。
    require(isinstance(spec, dict) and isinstance(spec.get("sha256"), str) and SHA.fullmatch(spec["sha256"]), "NODE_SHA_REQUIRED")
    expected_path = "/opt/jcv-podcast-web-sandbox/node/" + spec["sha256"] + "/node"
    require(spec.get("path") == expected_path and spec.get("version") == "v24.13.1", "NODE_PIN_NAMESPACE_OR_VERSION")
    path = regular(trusted_root_path(expected_path))
    info = path.stat()
    require(info.st_mode & 0o111 and 0 < info.st_size <= MAX_FILE_BYTES, "NODE_NOT_EXECUTABLE_OR_SIZE_LIMIT")
    with path.open("rb") as source:
        require(hashlib.file_digest(source, "sha256").hexdigest() == spec["sha256"], "NODE_BYTES_SHA_MISMATCH")
    require(command(str(path), "--version", timeout=5).decode().strip() == spec["version"], "NODE_VERSION_MISMATCH")
    return str(path)


def metadata(key):
    request = urllib.request.Request("http://169.254.169.254/computeMetadata/v1/" + key, headers={"Metadata-Flavor": "Google"})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=5) as response:
        require(response.headers.get("Metadata-Flavor") == "Google", "METADATA_HEADER_REQUIRED")
        return response.read(4096).decode().strip()


def load_plan():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan")
    parser.add_argument("--plan-sha256", required=True)
    args = parser.parse_args()
    require(SHA.fullmatch(args.plan_sha256), "BAD_PLAN_SHA")
    plan_file = regular(args.plan)
    require(plan_file.stat().st_size <= 32 * 1024**2, "PLAN_SIZE_LIMIT")
    data = plan_file.read_bytes()
    require(digest(data) == args.plan_sha256, "PLAN_PIN_MISMATCH")
    plan = json.loads(data)
    require(plan["schemaVersion"] == 1 and plan["target"] == TARGET, "PLAN_TARGET_MISMATCH")
    require(os.geteuid() == 0, "ROOT_REQUIRED")
    require({key: metadata(key) for key in TARGET} == TARGET, "WRONG_TARGET")
    checked = json.loads(command("sudo", "-u", "chenkuichen", "env", "HOME=/home/chenkuichen", "python3", SHARED, "check"))
    require(checked.get("status") == "PASS", "SHARED_CONTEXT_FAILED")
    expected = plan["sharedContext"]
    require(checked.get("revision") == expected["revision"] and checked.get("stateSha256") == expected["stateSha256"], "SHARED_CONTEXT_REVISION_MISMATCH")
    return plan, args.plan_sha256


def relative(name):
    require(isinstance(name, str) and name and "\\" not in name and "\x00" not in name, "BAD_ARCHIVE_NAME")
    p = pathlib.PurePosixPath(name)
    require(not p.is_absolute() and all(x not in ("", ".", "..") for x in name.split("/")), "UNSAFE_ARCHIVE_PATH")
    return p


def validate_archive(spec):
    archive = regular(trusted_root_path(spec["path"]))
    require(SHA.fullmatch(spec["sha256"]), "BAD_ARCHIVE_SHA")
    require(archive.stat().st_size <= 2 * 1024**3, "COMPRESSED_ARCHIVE_LIMIT")
    require(archive.stat().st_uid == 0 and not archive.stat().st_mode & 0o022, "ROOT_OWNED_ARCHIVE_REQUIRED")
    with archive.open("rb") as stream:
        require(hashlib.file_digest(stream, "sha256").hexdigest() == spec["sha256"], "ARCHIVE_SHA_MISMATCH")
    expected = {}
    require(isinstance(spec["files"], list) and 0 < len(spec["files"]) <= MAX_FILES, "MANIFEST_COUNT_LIMIT")
    for item in spec["files"]:
        name = str(relative(item["path"]))
        require(name not in expected and type(item["bytes"]) is int and 0 <= item["bytes"] <= MAX_FILE_BYTES and SHA.fullmatch(item["sha256"]), "BAD_FILE_MANIFEST")
        expected[name] = item
    require(sum(item["bytes"] for item in expected.values()) <= MAX_TOTAL_BYTES, "ARCHIVE_TOTAL_LIMIT")
    seen, seen_entries, count = set(), set(), 0
    with open_tar(archive) as tar:
        for member in tar:
            count += 1
            require(count <= MAX_FILES * 2, "ARCHIVE_ENTRY_LIMIT")
            name = str(relative(member.name.rstrip("/") if member.isdir() else member.name))
            require(name not in seen_entries, "DUPLICATE_ARCHIVE_ENTRY")
            seen_entries.add(name)
            require(not member.sparse and set(member.pax_headers).issubset({"path", "mtime", "atime", "ctime"}), "UNSAFE_PAX_OR_SPARSE")
            if member.isdir():
                require(any(x.startswith(name + "/") for x in expected), "UNEXPECTED_DIRECTORY")
                continue
            require(member.isfile() and name in expected and name not in seen, "ARCHIVE_TYPE_OR_MEMBERSHIP")
            item = expected[name]
            require(member.size == item["bytes"], "ARCHIVE_BYTES_MISMATCH")
            source = tar.extractfile(member)
            require(hashlib.file_digest(source, "sha256").hexdigest() == item["sha256"], "ARCHIVE_FILE_SHA_MISMATCH")
            seen.add(name)
    require(seen == set(expected), "ARCHIVE_FILES_MISSING")
    return archive, expected


def extract_verified(archive, expected, destination):
    # 只建立普通檔，不呼叫 extract/extractall，不採用 tar uid/gid/mode。
    destination.mkdir(mode=0o755, parents=True, exist_ok=False)
    seen = set()
    with open_tar(archive) as tar:
        for member in tar:
            if member.isdir():
                continue
            require(member.isfile() and member.name in expected and member.name not in seen and member.size == expected[member.name]["bytes"], "ARCHIVE_CHANGED_DURING_EXTRACT")
            seen.add(member.name)
            target = destination / member.name
            target.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
            with target.open("xb") as output, tar.extractfile(member) as source:
                h, count = hashlib.sha256(), 0
                while chunk := source.read(1024 * 1024):
                    count += len(chunk)
                    require(count <= expected[member.name]["bytes"], "EXTRACT_BYTES_LIMIT")
                    h.update(chunk)
                    output.write(chunk)
            require(count == expected[member.name]["bytes"] and h.hexdigest() == expected[member.name]["sha256"], "EXTRACT_SHA_MISMATCH")
            target.chmod(0o555 if member.mode & 0o111 else 0o444)
    require(seen == set(expected), "EXTRACT_FILES_MISSING")


def atomic(path, data, mode=0o644):
    no_links(path)
    fd, name = tempfile.mkstemp(prefix=".podcast-sandbox-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(name, mode)
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def status(url, tls=False, method="GET", headers=None):
    # 只記 status；不記 body/header/cookie/token。TLS 是本機 staging 自簽證書。
    import ssl
    handlers = [urllib.request.ProxyHandler({})]
    if tls:
        handlers.append(urllib.request.HTTPSHandler(context=ssl._create_unverified_context()))
    try:
        request_headers = {"Host": "35-206-209-228.sslip.io", **(headers or {})}
        with urllib.request.build_opener(*handlers).open(urllib.request.Request(url, headers=request_headers, method=method), timeout=10) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


def baseline(plan):
    p2 = command("systemctl", "show", "jcv-agent-bridge-test.service", "--property=MainPID,ActiveState,SubState").decode().strip()
    require("ActiveState=active" in p2 and re.search(r"MainPID=[1-9][0-9]*", p2), "P2_NOT_ACTIVE")
    require(status("http://127.0.0.1:9528/api/health") == 200, "P2_HEALTH_FAILED")
    p4 = []
    require(len(plan["site"]["p4Snippets"]) == 2, "P4_TWO_PINS_REQUIRED")
    for pin in plan["site"]["p4Snippets"]:
        path = regular(pin["path"])
        require(path.parent == pathlib.Path("/etc/nginx/snippets") and path not in (SNIPPET, AUTH), "P4_PATH_SCOPE")
        actual = digest(path.read_bytes())
        require(actual == pin["sha256"], "P4_SNIPPET_PIN_MISMATCH")
        p4.append({"path": str(path), "sha256": actual})
    require(len({x["path"] for x in p4}) == 2, "P4_DUPLICATE_PIN")
    require(status("https://127.0.0.1:8443/industry-map/", tls=True) == 401, "P4_ANONYMOUS_NOT_401")
    scheduled = pathlib.Path("/run/systemd/shutdown/scheduled")
    return {"p2": p2, "p2Health": 200, "p4": p4, "p4Anonymous": 401, "shutdownScheduleSha256": digest(scheduled.read_bytes()) if scheduled.exists() else None}


def usernames():
    names = []
    for line in regular(HTPASSWD).read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        name, separator, _ = line.partition(":")
        require(separator and re.fullmatch(r"[A-Za-z0-9_.@+-]{1,128}", name), "HTPASSWD_USERNAME_UNSAFE")
        names.append(name)
    require(names and len(names) == len(set(names)), "HTPASSWD_EMPTY_OR_DUPLICATE")
    return names


def nginx_files():
    proxy = """        proxy_pass http://127.0.0.1:9539;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header Upgrade \"\";
        proxy_set_header Connection \"\";
        proxy_buffering off;
        proxy_read_timeout 90s;
        client_max_body_size 16k;
        access_log off;
        error_log /dev/null crit;
"""
    # 明列頁面與 sandbox API；不得把一般 Bridge /api 或 /dashboard/ 往9539公開。
    snippet = "# podcast sandbox: exact allowlist only\nlocation = /dashboard/ { access_log off; return 302 /podcast-sandbox; }\n"
    for location in ["= /podcast-sandbox", "= /podcast-sandbox/", "= /podcast-sandbox.js", "= /podcast-sandbox.css", "= /podcast-sandbox.html", "= /dashboard/podcast-sandbox.html", "= /dashboard/podcast-sandbox.js", "= /dashboard/podcast-sandbox.css", "= /dashboard/login", "= /dashboard/login.html", "= /api/auth/whoami", "= /api/podcast-sandbox", "^~ /api/podcast-sandbox/"]:
        snippet += "location " + location + " {\n" + proxy + "}\n"
    auth = """# Basic Auth verification stays in this host; no secret copies.
server {
    listen 127.0.0.1:9540;
    server_name localhost;
    access_log off;
    error_log /dev/null crit;
    client_max_body_size 16k;
    location = /verify {
        satisfy all;
        auth_basic "Podcast staging sandbox";
        auth_basic_user_file /etc/nginx/auth/imap-staging.htpasswd;
        alias /srv/jcv-podcast-web-sandbox/config/auth-ok;
        default_type text/plain;
    }
    location / { deny all; }
}
"""
    return snippet.encode(), auth.encode()


def unit_bytes(release, node_target):
    return f"""[Unit]
Description=Podcast phone sandbox (staging only; manually started)
After=network.target nginx.service

[Service]
Type=simple
User={USER}
Group={USER}
WorkingDirectory={release}
EnvironmentFile={ROOT}/config/sandbox.env
ExecStart=/usr/bin/flock --exclusive --nonblock {ROOT}/.service.lock {node_target} {release}/adapter/sandbox-entry.mjs
Restart=no
TimeoutStopSec=30
KillMode=control-group
UMask=0077
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
LockPersonality=yes
CapabilityBoundingSet=
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
IPAccounting=yes
IPAddressDeny=any
IPAddressAllow=127.0.0.0/8
ReadOnlyPaths={ROOT}/inputs {ROOT}/config {ROOT}/config.json {release} {node_target}
ReadWritePaths={ROOT}
CPUQuota=200%
MemoryHigh=1800M
MemoryMax=2500M
TasksMax=256
LimitNOFILE=4096
StandardOutput=null
StandardError=null
""".encode()


def rollback_changes(receipt):
    errors = []
    site_link_ok = True
    try:
        assert_site_link()
    except Exception:
        errors.append("SITE_LINK_CAS_CONFLICT")
        site_link_ok = False
    managed = {str(UNIT), str(SNIPPET), str(AUTH)}
    # CAS 不符即保留該檔，不能覆蓋他人後續修改。
    current_unit = receipt.get("managed", {}).get(str(UNIT))
    stop_failed = False
    if current_unit and UNIT.exists() and digest(regular(UNIT).read_bytes()) == current_unit:
        try:
            command("systemctl", "stop", SERVICE)
        except Exception:
            errors.append("STOP_NEW_UNIT_FAILED")
            stop_failed = True
    elif receipt.get("started"):
        errors.append("UNIT_CAS_CONFLICT")
    if receipt.get("siteAfterSha256") and site_link_ok:
        try:
            assert_site_link()
        except Exception:
            errors.append("SITE_LINK_CAS_CONFLICT")
            site_link_ok = False
        if site_link_ok:
            try:
                site_sha = digest(regular(SITE).read_bytes())
                if site_sha == receipt["siteAfterSha256"]:
                    atomic(SITE, base64.b64decode(receipt["siteBeforeBase64"]))
                elif site_sha != receipt["siteBeforeSha256"]:
                    errors.append("SITE_CAS_CONFLICT")
            except Exception:
                errors.append("SITE_RESTORE_FAILED")
                site_link_ok = False
    # site 漂移或無法讀取時，不能刪掉仍可能被 nginx include 的檔案。
    # 查路徑本身也涵蓋 include 空白被修改的情況；不可信 link 一律保留。
    still_included = not site_link_ok
    try:
        still_included = still_included or str(SNIPPET).encode() in regular(SITE).read_bytes()
    except Exception:
        still_included = True
    for name, pin in receipt.get("managed", {}).items():
        require(name in managed, "ROLLBACK_PATH_OUT_OF_SCOPE")
        if name == str(SNIPPET) and still_included:
            errors.append("SNIPPET_KEPT_SITE_STILL_INCLUDES")
            continue
        if name == str(UNIT) and stop_failed:
            continue
        path = pathlib.Path(name)
        if path.exists():
            if digest(regular(path).read_bytes()) == pin:
                path.unlink()
            else:
                errors.append("MANAGED_FILE_CAS_CONFLICT:" + name)
    try:
        command("systemctl", "daemon-reload")
        command("nginx", "-t")
        command("systemctl", "reload", "nginx")
    except Exception:
        errors.append("ROLLBACK_RELOAD_FAILED")
    return errors


def install(plan, plan_sha):
    require(not any(path.exists() or path.is_symlink() for path in (UNIT, SNIPPET, AUTH, RECEIPT)), "EXISTING_SANDBOX_WIRING")
    for path in (ROOT, RELEASES, UNIT, SNIPPET, AUTH, RECEIPT):
        no_links(path)
        # 待建立的 leaf 之外，每段既有 parent 都不能由其他使用者替換。
        for component in [*reversed(path.parents), path]:
            if component.exists():
                trusted_root_path(component)
    assert_site_link()
    original_site = regular(SITE).read_bytes()
    require(digest(original_site) == plan["site"]["sha256"] and b"podcast-web-sandbox" not in original_site, "SITE_PIN_OR_EXISTING_INCLUDE")
    require(b"8443" in original_site, "STAGING_SITE_REQUIRED")
    before = baseline(plan)
    allowed_users = usernames()
    require(len(allowed_users) == 1, "SINGLE_OWNER_LOGIN_REQUIRED")
    code_archive, code_files = validate_archive(plan["code"])
    input_archive, input_files = validate_archive(plan["inputs"])
    require(not any(pathlib.PurePosixPath(name).name in (".env", ".env.local", "id_rsa", "id_ed25519") for name in code_files), "CREDENTIAL_FILE_IN_CODE_ARCHIVE")
    require("manifest.json" in input_files and "adapter/sandbox-entry.mjs" in code_files and "node_modules/playwright/index.mjs" in code_files, "REQUIRED_PACKAGE_FILES_MISSING")
    browser = no_links(plan["browserPath"])
    require(browser.is_dir() and str(browser).startswith("/opt/") and re.fullmatch(r"/[A-Za-z0-9_./+-]+", str(browser)), "UNSAFE_BROWSER_PATH")
    node_target = trusted_node(plan["node"])
    release = RELEASES / plan["code"]["sha256"][:20]
    require(not release.exists() and not ROOT.exists() and not RECEIPT.parent.exists(), "EXISTING_RELEASE_OR_STATE_PRESERVED")
    try:
        pwd.getpwnam(USER)
        raise RuntimeError("EXISTING_SANDBOX_USER_REQUIRES_REVIEW")
    except KeyError:
        pass
    receipt = {"schemaVersion": 1, "planSha256": plan_sha, "target": TARGET, "sharedContext": plan["sharedContext"], "phase": "installing", "before": before, "managed": {}, "siteBeforeBase64": base64.b64encode(original_site).decode(), "siteBeforeSha256": digest(original_site), "siteLinkTarget": str(SITE), "nodeResolvedPath": node_target, "release": str(release), "statePreserved": True, "started": False}
    # 自此起寫入；任何失敗會關閉本輪 service 並 CAS 撤銷接線，原件與 state 保留。
    command("useradd", "--system", "--user-group", "--home-dir", str(ROOT / "home"), "--no-create-home", "--shell", "/usr/sbin/nologin", USER)
    user = pwd.getpwnam(USER)
    require(user.pw_uid != 0, "NONROOT_REQUIRED")
    ROOT.mkdir(mode=0o755, parents=True)
    RECEIPT.parent.mkdir(mode=0o700, parents=True)
    try:
        atomic(RECEIPT, (json.dumps(receipt) + "\n").encode(), 0o600)
        RELEASES.mkdir(mode=0o755, parents=True, exist_ok=True)
        extract_verified(code_archive, code_files, release)
        extract_verified(input_archive, input_files, ROOT / "inputs")
        manifest = json.loads((ROOT / "inputs/manifest.json").read_bytes())
        listed = {str(relative(item["path"])): item for item in manifest["files"]}
        require(set(listed) == set(input_files) - {"manifest.json"}, "INPUT_MANIFEST_MEMBERSHIP")
        for name, item in listed.items():
            require(item["bytes"] == input_files[name]["bytes"] and item["sha256"] == input_files[name]["sha256"], "INPUT_MANIFEST_PIN")
        for name in ("state", "artifacts", "bridge-data", "tmp", "home"):
            path = ROOT / name
            path.mkdir(mode=0o700)
            os.chown(path, user.pw_uid, user.pw_gid)
        config = ROOT / "config"
        config.mkdir(mode=0o755)
        require(not (release / "empty-env").exists(), "PACKAGE_EMPTY_ENV_MUST_BE_ABSENT")
        (release / "empty-env").mkdir(mode=0o555)
        atomic(config / "auth-ok", b"OK\n", 0o444)
        atomic(ROOT / "config.json", (json.dumps({"environment": "staging_sandbox", "episode": 64, "sandbox_exercise": True}) + "\n").encode(), 0o444)
        # 環境僅含 sandbox 路徑；不載既有 .env.local 或任何 token。
        environment = {
            "BRIDGE_HOST": "127.0.0.1", "BRIDGE_PORT": "9539", "AGENT_BRIDGE_DATA_ROOT": str(ROOT / "bridge-data"),
            "BRIDGE_AUTH_PROFILE": "production", "BRIDGE_PUBLIC_ORIGINS": "https://35-206-209-228.sslip.io:8443",
            "BRIDGE_PODCAST_SANDBOX_ROOT": str(ROOT), "BRIDGE_LOGIN_VERIFY_URL": "http://127.0.0.1:9540/verify",
            "BRIDGE_LOGIN_ALLOWED_USERS": ",".join(allowed_users), "DEPLOY_ENV_DIR": str(release / "empty-env"),
            "PLAYWRIGHT_BROWSERS_PATH": str(browser), "HOME": str(ROOT / "home"), "TMPDIR": str(ROOT / "tmp"),
            "XDG_CACHE_HOME": str(ROOT / "tmp/cache"), "NODE_ENV": "production", "PATH": "/usr/bin:/bin",
        }
        env_bytes = "".join(key + "=" + value + "\n" for key, value in environment.items()).encode()
        atomic(config / "sandbox.env", env_bytes, 0o444)
        # SQLite DB/DELETE journal 位於 root；readonly bind 保護 inputs/config。
        os.chown(ROOT, user.pw_uid, user.pw_gid)
        snippet, auth = nginx_files()
        for path, data in ((UNIT, unit_bytes(release, node_target)), (SNIPPET, snippet), (AUTH, auth)):
            require(not path.exists() and not path.is_symlink(), "MANAGED_PATH_APPEARED")
            receipt["managed"][str(path)] = digest(data)
            atomic(RECEIPT, (json.dumps(receipt) + "\n").encode(), 0o600)
            atomic(path, data)
        assert_site_link()
        require(regular(SITE).read_bytes() == original_site, "SITE_CHANGED_BEFORE_CAS")
        # 只能在原 server 最後一個 } 前插一行 include，其他 bytes 完全保留。
        end = original_site.rfind(b"}")
        require(end >= 0 and original_site[end + 1:].strip() == b"", "SITE_FINAL_BRACE_REQUIRED")
        after_site = original_site[:end] + INCLUDE + original_site[end:]
        receipt["siteAfterSha256"] = digest(after_site)
        atomic(RECEIPT, (json.dumps(receipt) + "\n").encode(), 0o600)
        atomic(SITE, after_site)
        command("nginx", "-t")
        command("systemctl", "daemon-reload")
        command("systemctl", "reload", "nginx")
        require(status("http://127.0.0.1:9540/verify") == 401, "AUTH_VERIFY_ANONYMOUS_NOT_401")
        require(status("http://127.0.0.1:9540/verify", method="HEAD") == 401, "AUTH_VERIFY_HEAD_ANONYMOUS_NOT_401")
        require(status("http://127.0.0.1:9540/verify", method="HEAD", headers={"Authorization": "Basic Og=="}) == 401, "AUTH_VERIFY_EMPTY_BASIC_NOT_401")
        receipt["started"] = True
        atomic(RECEIPT, (json.dumps(receipt) + "\n").encode(), 0o600)
        command("systemctl", "start", SERVICE)
        healthy = False
        for _ in range(20):
            try:
                healthy = status("http://127.0.0.1:9539/api/health") == 200
            except (OSError, urllib.error.URLError):
                pass
            if healthy:
                break
            time.sleep(0.5)
        require(healthy, "SANDBOX_HEALTH_FAILED")
        require(command("systemctl", "is-active", SERVICE).strip() == b"active", "SANDBOX_NOT_ACTIVE")
        listening = command("ss", "-H", "-ltnp", "sport = :9539").decode()
        require(listening.strip() and all("127.0.0.1:9539" in line for line in listening.splitlines()), "SANDBOX_NOT_LOOPBACK_ONLY")
        receipt["after"] = baseline(plan)
        require(receipt["after"] == before, "EXISTING_BASELINE_CHANGED")
        receipt["phase"] = "installed_native_health_only"
        atomic(RECEIPT, (json.dumps(receipt, indent=2) + "\n").encode(), 0o600)
        print(json.dumps({"status": "INSTALLED_NATIVE_HEALTH_ONLY", "planSha256": plan_sha, "receipt": str(RECEIPT), "receiptSha256": digest(RECEIPT.read_bytes()), "before": before, "after": receipt["after"], "enabledAtBoot": False, "phoneBrowserAcceptance": "NOT_PROVEN"}))
    except Exception as error:
        receipt["phase"] = "installation_failed"
        receipt["failure"] = str(error)
        receipt["rollbackErrors"] = rollback_changes(receipt)
        try:
            receipt["afterRollback"] = baseline(plan)
            if receipt["afterRollback"] != before:
                receipt["rollbackErrors"].append("EXISTING_BASELINE_CHANGED")
        except Exception:
            receipt["rollbackErrors"].append("BASELINE_READBACK_FAILED")
        atomic(RECEIPT, (json.dumps(receipt, indent=2) + "\n").encode(), 0o600)
        print(json.dumps({"status": "INSTALL_FAILED", "failure": str(error), "rollbackErrors": receipt["rollbackErrors"], "receipt": str(RECEIPT), "statePreserved": True}))
        raise


if __name__ == "__main__":
    try:
        install(*load_plan())
    except Exception as failure:
        print(json.dumps({"status": "STOPPED", "reason": str(failure)}))
        sys.exit(1)
