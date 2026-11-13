import sys
sys.dont_write_bytecode = True
import datetime
import json
import os
from pathlib import Path
import stat
import urllib.request

def metadata(path):
    request = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/' + path,
                                     headers={'Metadata-Flavor': 'Google'})
    with urllib.request.urlopen(request, timeout=8) as response:
        return response.read().decode()

identity = {key: metadata(key) for key in ['instance/name', 'instance/id', 'project/project-id']}
assert identity == {'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319',
                    'project/project-id': 'jcv-dev-joyce-20260605'}

def path_metadata(path):
    result = {'path': str(path)}
    try:
        value = path.lstat()
        result.update(exists=True, is_symlink=stat.S_ISLNK(value.st_mode),
                      regular=stat.S_ISREG(value.st_mode), uid=value.st_uid, gid=value.st_gid,
                      mode=oct(stat.S_IMODE(value.st_mode)), bytes=value.st_size,
                      executable=os.access(path, os.X_OK))
    except FileNotFoundError:
        result['exists'] = False
    return result

home = Path('/home/chenkuichen')
root = home / 'app/jcv-podcast'
paths = [Path('/usr/bin/rclone'), Path('/usr/local/bin/rclone'), home / '.local/bin/rclone',
         home / '.config/rclone/rclone.conf', Path('/root/.config/rclone/rclone.conf'),
         root / '.podcast-local.json']
public_config = {}
config_path = root / '.podcast-local.json'
if config_path.is_file() and not config_path.is_symlink():
    value = json.loads(config_path.read_bytes())
    for key in ['workspaceRoot', 'envFile', 'rclone_binary', 'rclone_config']:
        item = value.get(key)
        if isinstance(item, str) and item.startswith('/'):
            public_config[key] = item
            if key.startswith('rclone_'):
                paths.append(Path(item))
    public_config['transport_config_field_names'] = sorted(key for key in value if
        any(word in key.lower() for word in ['rclone', 'exchange', 'provider', 'drive']))
registry_path = root / 'podcast/episode-registry.json'
registry_metadata = {}
if registry_path.is_file() and not registry_path.is_symlink():
    value = json.loads(registry_path.read_bytes())
    registry_metadata['active_episode'] = value.get('active_episode')
    registry_metadata['upcoming_existing_entries'] = {
        key: {field: entry[field] for field in ['air_date', 'slot_type', 'status', 'recorded', 'published'] if field in entry}
        for key, entry in value.get('episodes', {}).items()
        if isinstance(entry, dict) and isinstance(entry.get('air_date'), str) and entry['air_date'] >= '2026-10-26'
    }
print(json.dumps({'at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                  'identity': identity, 'path_metadata_only': [path_metadata(path) for path in paths],
                  'public_path_config': public_config, 'registry_metadata': registry_metadata,
                  'credential_contents_read': False, 'provider_network_calls': 0,
                  'installation_or_writes': 0, 'models_or_schedules_started': 0}, ensure_ascii=False))
