#!/usr/bin/env python3
"""在 MacBook 執行：把逐字稿排程的目的地從 mac-mini 內碟舊樹改成 SSD 正式根。
用法：python3 -I repoint.py check|apply|rollback [--dir ~/jcv-jobs/transcripts]
只改 --dir 第一層 *.sh／*.py 裡的舊路徑。看不懂的寫法一律停下、什麼都不寫；寫到一半失敗會還原。"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys
from pathlib import Path

NEW = '/Volumes/JCV-Projects/runtime/jcv-podcast'
BACKUP = '.repoint-ssd-backup'
LABEL = 'local.jcv.auto-transcript'
TAIL = r'app/jcv-podcast(?![\w.-])'
# ~、$HOME、${HOME}（含 ssh 指令裡跳脫過的 \$HOME）、/Users/<名稱>。開發庫 /Volumes/…/app/jcv-podcast 不會命中。
OLD = re.compile(r'(?<![\w./~}-])(?:~|\\*\$HOME|\\*\$\{HOME\}|/Users/[A-Za-z0-9._-]+)/' + TAIL)
# 換完後，除了這三種，任何 jcv-podcast 或家目錄下的 app 都算看不懂（拆開寫的路徑會漏改）。
ALLOWED = re.compile('|'.join((re.escape(NEW) + r'(?![\w.-])', r'/Volumes/JCV-Projects/app/jcv-podcast(?![\w.-])',
                               r'/prod-requests/jcv-podcast[\w.-]*')))
SUSPECT = re.compile(r'''jcv-podcast|(?:~|HOME\}?|/Users/[A-Za-z0-9._-]+|home\(\))["']?\s*/\s*["']?app(?![\w.-])''')
sha = lambda data: hashlib.sha256(data).hexdigest()


class Stop(Exception):
    pass


class RestoreFailed(Exception):
    pass


def replace(path, data, mode):
    tmp = path.with_name(path.name + '.tmp-repoint')
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'wb') as out:
        out.write(data); out.flush(); os.fsync(out.fileno())
    os.chmod(tmp, mode); os.replace(tmp, path)


def idle(unloaded_ok=False):
    run = subprocess.run(['launchctl', 'print', f'gui/{os.getuid()}/{LABEL}'], capture_output=True, text=True)
    if run.returncode:
        if unloaded_ok:
            return
        raise Stop(f'查不到排程 {LABEL}；確定已卸載才加 --job-unloaded')
    state = re.search(r'^\s*state = (.+?)\s*$', run.stdout, re.M)
    if not state or state[1] != 'not running':
        raise Stop(f'排程 {LABEL} 執行中或狀態不明，等它跑完再來')


def plan(folder):
    changes = []
    for path in sorted([*folder.glob('*.sh'), *folder.glob('*.py')]):
        if path.is_symlink() or not path.is_file():
            raise Stop(f'不是一般檔案 {path.name}')
        before = path.read_bytes(); text = before.decode('utf-8')
        # 整行都是註解的不檢查也不改；行尾註解照樣檢查。
        lines = [line if line.lstrip().startswith('#') else OLD.sub(lambda _: NEW, line) for line in text.splitlines(True)]
        after = ''.join(lines)
        left = [n for n, line in enumerate(lines, 1)
                if not line.lstrip().startswith('#') and SUSPECT.search(ALLOWED.sub('', line))]
        if left:
            raise Stop(f'{path.name} 第 {left} 行有看不懂的舊路徑寫法，請人工看')
        if after != text:
            changes.append((path, before, after.encode(), path.stat().st_mode & 0o777))
    if not changes:
        raise Stop('找不到舊路徑，可能已改過或位置不對')
    return changes


def syntax(path):
    cmd = ['/bin/zsh', '-n', str(path)] if path.suffix == '.sh' else \
        [sys.executable, '-I', '-c', 'import sys;compile(open(sys.argv[1],"rb").read(),sys.argv[1],"exec")', str(path)]
    if subprocess.run(cmd, capture_output=True).returncode:
        raise RuntimeError(f'改後語法錯誤 {path.name}')


def show(changes):
    mask = lambda line: re.sub(r'[A-Za-z0-9_+=-]{24,}', '<遮蔽>', line.strip())[:300]
    for path, before, after, _ in changes:
        print(f'{path.name} {sha(before)[:12]} -> {sha(after)[:12]}')
        for n, (a, b) in enumerate(zip(before.decode().splitlines(), after.decode().splitlines()), 1):
            if a != b:
                print(f'  第 {n} 行\n    改前 {mask(a)}\n    改後 {mask(b)}')


def restore(folder):
    store = folder / BACKUP; rows = json.loads((store / 'receipt.json').read_text())
    for row in rows:
        if sha((store / row['name']).read_bytes()) != row['before']:
            raise Stop(f'備份 SHA 不符 {row["name"]}')
        if sha((folder / row['name']).read_bytes()) not in (row['before'], row['after']):
            raise Stop(f'{row["name"]} 改完後又被改過，不覆寫')
    try:
        for row in rows:
            (folder / (row['name'] + '.tmp-repoint')).unlink(missing_ok=True)
            replace(folder / row['name'], (store / row['name']).read_bytes(), row['mode'])
        store.rename(folder / f'{BACKUP}.rolled-back-{os.getpid()}')
    except OSError as error:
        raise RestoreFailed(f'{error}。備份在 {store}') from error


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('action', choices=['check', 'apply', 'rollback'])
    parser.add_argument('--job-unloaded', action='store_true', help='排程已卸載時才用')
    parser.add_argument('--dir', type=Path, default=Path.home() / 'jcv-jobs/transcripts')
    args = parser.parse_args(argv); folder = args.dir.expanduser()
    try:
        if args.action == 'rollback':
            idle(args.job_unloaded); restore(folder); print('ROLLED_BACK'); return 0
        changes = plan(folder); show(changes)
        if args.action == 'check':
            print('CHECK_OK 尚未寫入'); return 0
        idle(args.job_unloaded); store = folder / BACKUP; draft = folder / (BACKUP + '.draft')
        if store.exists():
            raise Stop(f'備份已存在 {store}，不覆寫')
        draft.mkdir(mode=0o700)
        try:
            for path, before, _, mode in changes:
                replace(draft / path.name, before, mode)
            replace(draft / 'receipt.json', json.dumps([{'name': p.name, 'before': sha(b), 'after': sha(a), 'mode': m}
                                                        for p, b, a, m in changes]).encode(), 0o600)
            draft.rename(store)
        except BaseException:
            shutil.rmtree(draft); raise
        try:
            for path, _, after, mode in changes:
                replace(path, after, mode)
            for path, _, after, _ in changes:
                if path.read_bytes() != after:
                    raise RuntimeError(f'讀回不符 {path.name}')
                syntax(path)
        except BaseException as error:
            try:
                restore(folder)
            except BaseException as failed:
                raise RestoreFailed(f'{error}；還原也失敗：{failed}。備份在 {store}') from failed
            raise Stop(f'寫入失敗，已還原：{error}')
        print(f'APPLIED 備份 {store}'); return 0
    except RestoreFailed as error:
        print(f'RESTORE_FAILED 檔案可能只改一半，先停排程再人工處理：{error}', file=sys.stderr); return 3
    except (Stop, OSError, ValueError) as error:
        print(f'STOP {error}', file=sys.stderr); return 1


if __name__ == '__main__':
    sys.exit(main())
