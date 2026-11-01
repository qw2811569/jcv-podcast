"""Packaging must not depend on source mtimes or permissions."""
import contextlib
import io
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import build_zips


class Package(unittest.TestCase):
    def test_zip_bytes_do_not_depend_on_mtime_or_mode(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            source=root/'source'
            for kind in ['common','stock','sector']:
                (source/kind).mkdir(parents=True)
            (source/'common/example.py').write_text('print("fixture")\n')
            for kind in ['stock','sector']:
                (source/kind/'SKILL.md').write_text(kind)
            def build(out):
                with patch.object(build_zips,'HERE',source), patch.object(sys,'argv',['build_zips.py','--out',str(out)]), contextlib.redirect_stdout(io.StringIO()):
                    build_zips.main()
            build(root/'one')
            for f in source.rglob('*'):
                if f.is_file():
                    os.utime(f,(1234567890,1234567890))
                    f.chmod(0o600)
            build(root/'two')
            for name in build_zips.SKILLS:
                a=root/'one'/(name+'.zip');b=root/'two'/(name+'.zip')
                self.assertEqual(a.read_bytes(),b.read_bytes())
                with zipfile.ZipFile(a) as z:
                    self.assertEqual(len(z.infolist()),2)
                    for entry in z.infolist():
                        self.assertEqual(entry.date_time,(2020,1,1,0,0,0))
                        self.assertEqual(entry.external_attr>>16,0o100644)


if __name__=='__main__':
    unittest.main(verbosity=2)
