"""Derive JP-99 config without exposing the original settings."""
import json
import sys
from pathlib import Path


def render(raw, mode):
    config = json.loads(raw)
    if (config.get('mode'), config.get('writerHost'), config.get('recordingNotionWriter')) != (
        'production-vm', 'jcv-dev', 'claude-app'
    ):
        raise ValueError('AUTHORING_CONFIG_DRIFT')
    if mode == 'sidecar':
        config = {k: config[k] for k in ('mode', 'writerHost', 'recordingNotionWriter')}
    elif mode != 'formal' or 'postrecord' in config:
        raise ValueError('POSTRECORD_ALREADY_CONFIGURED_OR_BAD_MODE')
    home = '/home/chenkuichen'
    config['postrecord'] = {
        'enabled': True, 'notion_append_enabled': True,
        'first_auto_episode': 70 if mode == 'sidecar' else 73, 'backfill': [],
        'node': home + '/.local/share/node-v24.13.1-linux-x64/bin/node',
        'python': home + '/app/jcv-podcast/.venv/bin/python3',
        'model': home + '/.cache/huggingface/hub/models--Systran--faster-whisper-large-v3/snapshots/edaa852ec7e145841d8ffdb056a99866b5f0a478',
        'model_files': {
            'config.json': 'a9306624f5ec14270a014b647e5c316b6e03a662c369758d1b90697a7b0655b9',
            'model.bin': '69f74147e3334731bc3a76048724833325d2ec74642fb52620eda87352e3d4f1',
            'tokenizer.json': '6d8cbd7cd0d8d5815e478dac67b85a26bbe77c1f5e0c6d76d1ce2abc0e5f21ca',
        },
        'notion_config': home + '/.codex/config.toml',
    }
    return (json.dumps(config, ensure_ascii=False, indent=2) + '\n').encode()


if __name__ == '__main__':
    import hashlib
    mode, source, dest = sys.argv[1:]
    out = render(Path(source).read_bytes(), mode)
    if dest != '-':
        with Path(dest).open('xb') as f:
            f.write(out)
    print(hashlib.sha256(out).hexdigest())
