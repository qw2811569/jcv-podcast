"""JP-102 offline model pinning and config rendering. Never print config."""
import hashlib
import json
import sys
from pathlib import Path

REPO = 'deepdml/faster-whisper-large-v3-turbo-ct2'
REV = '4df90f75321148c3a29a9e2351b7ddf8f5b115a8'
OLD_MODEL = ('models--Systran--faster-whisper-large-v3/snapshots/'
             'edaa852ec7e145841d8ffdb056a99866b5f0a478')


def files():
    return [(name, int(size), sha) for name, size, sha in
            (line.split('\t') for line in Path(__file__).with_name('model.tsv').read_text().splitlines())]


def verify(directory):
    directory = Path(directory)
    if directory != directory.resolve() or {p.name for p in directory.iterdir()} != {f[0] for f in files()}:
        raise ValueError('MODEL_DIRECTORY_DRIFT')
    for name, size, sha in files():
        p = directory / name
        digest = hashlib.sha256()
        if p.is_symlink() or not p.is_file() or p.stat().st_size != size:
            raise ValueError('MODEL_FILE_OR_SIZE_MISMATCH:' + name)
        with p.open('rb') as stream:
            while chunk := stream.read(1024 * 1024):
                digest.update(chunk)
        if digest.hexdigest() != sha:
            raise ValueError('MODEL_SHA_MISMATCH:' + name)
        print(f'JP102_MODEL_FILE_OK {name} {size} {sha}', flush=True)


def render(raw, home):
    config = json.loads(raw)
    settings = config['postrecord']
    cache = home / '.cache/huggingface/hub'
    if (settings['model'] != str(cache / OLD_MODEL) or settings['enabled'] is not True
            or settings['notion_append_enabled'] is not True
            or settings['first_auto_episode'] != 73 or settings['backfill'] != []):
        raise ValueError('JP99_POSTRECORD_DRIFT')
    settings.update(model=str(cache / ('models--' + REPO.replace('/', '--')) / 'snapshots' / REV),
                    model_files={name: sha for name, _, sha in files()})
    return (json.dumps(config, ensure_ascii=False, indent=2) + '\n').encode()


def main(argv):
    action, *args = argv
    if action == 'verify':
        verify(args[0])
    elif action == 'render':
        source, dest = map(Path, args)
        data = render(source.read_bytes(), Path.home())
        with dest.open('xb') as stream:
            stream.write(data)
        print(hashlib.sha256(data).hexdigest())
    else:
        raise ValueError('BAD_ACTION')


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
        sys.exit('JP102_MODEL_FAILED ' + type(error).__name__)
