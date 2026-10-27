#!/usr/bin/env python3
"""Actual private Git marker classification; synthetic approval edges only."""
import copy
import hashlib
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import types
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('marker_git_transaction', HERE/'native_transaction.py')
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)

class Refused(RuntimeError):
    pass

class MarkerGitTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='p3-marker-git-')
        self.addCleanup(self.tmp.cleanup)
        self.repo = Path(self.tmp.name)
        self.marker = self.repo/'podcast/data/.production-tick.lock'
        self.marker.parent.mkdir(parents=True)
        (self.repo/'tracked').write_text('original\n')
        self.git('init', '--quiet')
        self.git('add', 'tracked')
        self.git('-c', 'user.name=Private Fixture', '-c', 'user.email=fixture@invalid',
                 'commit', '--quiet', '-m', 'private before')
        uid, gid = os.getuid(), os.getgid()
        if not uid or not gid:
            self.fail('Run this integration as a real nonzero owner')
        config = {'repo':str(self.repo), 'home':str(self.repo), 'markerPath':str(self.marker),
                  'owner':{'name':'private-fixture', 'uid':uid, 'gid':gid}}
        guard = types.SimpleNamespace(_capture=lambda value:copy.deepcopy(value))
        self.backend = native.NativeBackend(config, types.SimpleNamespace(Refused=Refused,guard=guard), {}, None)
        self.capture = {'private_catalog':{'git:index':self.index_row()},
                        'snapshot':{'dirty':{'status':{},'untracked':[],'ignoredCollisions':[]}}}

    def index_row(self):
        path=self.repo/'.git/index'
        return {**self.backend._path_row(path),
                'pathSha256':hashlib.sha256(str(path).encode()).hexdigest()}

    def git(self, *args):
        return subprocess.run(['/usr/bin/git','--no-optional-locks',*args],cwd=self.repo,
             env={'HOME':str(self.repo),'PATH':'/usr/bin:/bin','LC_ALL':'C',
                  'GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null','GIT_OPTIONAL_LOCKS':'0'},
             check=True, capture_output=True).stdout

    def test_normal_marker_is_untracked_and_queries_keep_original_index(self):
        index = self.repo/'.git/index'
        before = (index.stat().st_ino, index.read_bytes())
        self.assertEqual(self.backend._marker_git_preflight(self.capture), 'untracked')
        self.marker.write_text(f'{os.getpid()}\n')
        self.assertEqual(self.git('status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching'),
                         b'?? podcast/data/.production-tick.lock\0')
        self.assertEqual(self.git('ls-files','--others','--exclude-standard','-z'),
                         b'podcast/data/.production-tick.lock\0')
        self.assertEqual(self.git('ls-files','--others','--ignored','--exclude-standard','-z'),b'')
        self.assertEqual((index.stat().st_ino,index.read_bytes()),before)

    def test_gitignore_marker_refuses_before_intent_or_publish(self):
        (self.repo/'.gitignore').write_text('podcast/data/.production-tick.lock\n')
        self.git('add','.gitignore')
        self.git('-c','user.name=Private Fixture','-c','user.email=fixture@invalid',
                 'commit','--quiet','-m','private ignore rule')
        self.capture['private_catalog']['git:index']=self.index_row()
        with self.assertRaisesRegex(Refused,'MARKER_GIT_IGNORED'):
            self.backend._marker_git_preflight(self.capture)
        self.assertFalse(self.marker.exists())

    def test_info_exclude_and_ignored_parent_are_also_refused(self):
        (self.repo/'.git/info/exclude').write_text('/podcast/\n')
        with self.assertRaisesRegex(Refused,'MARKER_GIT_IGNORED'):
            self.backend._marker_git_preflight(self.capture)
        self.assertFalse(self.marker.exists())

    def test_tracked_absent_marker_is_refused_without_recreation(self):
        self.marker.write_text('old\n')
        self.git('add','podcast/data/.production-tick.lock')
        self.marker.unlink()
        self.capture['private_catalog']['git:index']=self.index_row()
        with self.assertRaisesRegex(Refused,'MARKER_GIT_TRACKED'):
            self.backend._marker_git_preflight(self.capture)
        self.assertFalse(self.marker.exists())

    def test_foreign_raw_index_replacement_refuses_before_git(self):
        index=self.repo/'.git/index'; replacement=index.with_name('replacement')
        replacement.write_bytes(index.read_bytes()); replacement.replace(index)
        with self.assertRaisesRegex(Refused,'MARKER_GIT_INDEX_DRIFT'):
            self.backend._marker_git_preflight(self.capture)
        self.assertFalse(self.marker.exists())

if __name__ == '__main__':
    unittest.main(verbosity=2)
