import importlib.util
from pathlib import Path
import os
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch, MagicMock

spec = importlib.util.spec_from_file_location('cleanup', '/home/chenkuichen/.config/jcv-development/tools/dev-cache-clean.py')
cleanup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cleanup)


class Boundary(unittest.TestCase):
    def test_low_destination_space_prevents_cold_mover_start(self):
        with patch.object(cleanup, 'snapshot', return_value={'/mnt/data': {'availableBytes': 10 * cleanup.GIB}}), patch.object(cleanup.subprocess, 'run') as run:
            self.assertEqual(cleanup.cold_move(), 75)
            run.assert_not_called()

    def test_each_cold_copy_keeps_the_reserved_space(self):
        planned = SimpleNamespace(stdout='WOULD-MOVE 100h /home/chenkuichen/app/test/.tmp/old-fixture -> /mnt/data/cold/home/chenkuichen/app/test/.tmp/old-fixture\n')
        size = SimpleNamespace(stdout=f'{11 * cleanup.GIB}\tunused\n')
        with patch.object(cleanup, 'snapshot', return_value={'/mnt/data': {'availableBytes': 25 * cleanup.GIB}}), patch.object(cleanup.subprocess, 'run', side_effect=[planned, size]), patch.object(cleanup.subprocess, 'Popen') as copy:
            self.assertEqual(cleanup.cold_move(), 75)
            copy.assert_not_called()

    def test_copy_failure_cannot_be_hidden_by_zero_exit(self):
        planned = SimpleNamespace(stdout='WOULD-MOVE 100h /home/chenkuichen/app/test/.tmp/old-fixture -> /mnt/data/cold/home/chenkuichen/app/test/.tmp/old-fixture\n')
        size = SimpleNamespace(stdout='4096\tunused\n')
        process = MagicMock()
        process.__enter__.return_value = process
        process.stdout = ['FAIL copy old-fixture\n']
        process.wait.return_value = 0
        with patch.object(cleanup, 'snapshot', return_value={'/mnt/data': {'availableBytes': 30 * cleanup.GIB}}), patch.object(cleanup.subprocess, 'run', side_effect=[planned, size]), patch.object(cleanup.subprocess, 'Popen', return_value=process):
            self.assertEqual(cleanup.cold_move(), 1)

    def test_package_is_retained_as_a_whole_if_one_file_is_recent(self):
        with tempfile.TemporaryDirectory() as tmp:
            version = Path(tmp) / 'library' / '1.0'
            version.mkdir(parents=True)
            marker = version / '.nupkg.metadata'
            marker.write_text('{}')
            dll = version / 'library.dll'
            dll.write_bytes(b'installed dependency')
            now = dll.stat().st_ctime + 172800
            os.utime(dll, (now, now))
            result = cleanup.expire_nuget(tmp, 1, True, (set(), set()), now)
            self.assertEqual(result['removedPackages'], 0)
            self.assertTrue(marker.exists())
            self.assertTrue(dll.exists())
            result = cleanup.expire_nuget(tmp, 1, True, (set(), set()), now + 172800)
            self.assertEqual(result['removedPackages'], 1)
            self.assertFalse(version.exists())

    def test_only_expired_cache_deleted_and_dry_run_retains(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'cache'
            root.mkdir()
            old = root / 'download.dat'
            old.write_bytes(b'rebuildable')
            now = old.stat().st_ctime + 172800
            # This one is still new according to the policy's newest timestamp.
            new = root / 'new.dat'
            new.write_bytes(b'active download')
            os.utime(new, (now, now))
            self.assertEqual(cleanup.expire(root, 1, False, (set(), set()), now)['eligibleFiles'], 1)
            self.assertTrue(old.exists())
            result = cleanup.expire(root, 1, True, (set(), set()), now)
            self.assertEqual(result['removedFiles'], 1)
            self.assertTrue(new.exists())

    def test_open_file_prevents_cache_cleanup(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / 'old.dat'
            file.write_bytes(b'in use')
            with file.open('rb'):
                result = cleanup.expire(Path(tmp), 1, True, cleanup.open_files(), file.stat().st_ctime + 172800)
            self.assertEqual(result['removedFiles'], 0)
            self.assertTrue(file.exists())

    def test_symlink_and_hardlink_do_not_delete_project_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp) / 'protected.txt'
            project.write_bytes(b'unique source/evidence')
            cache = Path(tmp) / 'cache'
            cache.mkdir()
            (cache / 'shortcut').symlink_to(project)
            os.link(project, cache / 'hardlink')
            result = cleanup.expire(cache, 1, True, (set(), set()), project.stat().st_ctime + 172800)
            self.assertEqual(result['removedFiles'], 0)
            self.assertEqual(project.read_bytes(), b'unique source/evidence')

    def test_symlink_cache_root_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / 'project'
            target.mkdir()
            cache = Path(tmp) / 'cache'
            cache.symlink_to(target, target_is_directory=True)
            with self.assertRaises(ValueError):
                cleanup.expire(cache, 1, True, (set(), set()), 0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
