"""Python counterpart of workspace-roots.mjs; same host-local configuration."""
import json
import os
from pathlib import Path


def resolve_workspace_root(podcast_dir, *, env=None):
    env = os.environ if env is None else env
    file = Path(podcast_dir).absolute().parent/'.podcast-local.json'
    config = json.loads(file.read_text()) if file.exists() else {}
    if not isinstance(config, dict):
        raise ValueError('PODCAST_INVALID_LOCAL_CONFIG')
    value = env.get('PODCAST_WORKSPACE_ROOT') or config.get('workspaceRoot')
    if value is None or value is False or value == '' or value == 0:
        raise ValueError('PODCAST_WORKSPACE_ROOT_UNSET')
    if not isinstance(value, str) or not Path(value).is_absolute():
        raise ValueError('PODCAST_INVALID_WORKSPACE_ROOT')
    return Path(os.path.normpath(value))
